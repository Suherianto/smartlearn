-- =====================================================================
--  SMART LEARNING PLATFORM — Skema Database Supabase
--  Jalankan seluruh file ini di: Supabase Dashboard → SQL Editor → New query → Run
--  Aman dijalankan ulang (idempotent) untuk tabel/fungsi/policy.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. TABEL
-- ---------------------------------------------------------------------

create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null default '',
  role        text not null default 'student' check (role in ('teacher','student')),
  school      text,
  created_at  timestamptz not null default now()
);

create table if not exists public.classes (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  subject     text,
  description text,
  teacher_id  uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  join_code   text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 6)),
  created_at  timestamptz not null default now()
);

create table if not exists public.class_members (
  class_id    uuid not null references public.classes(id) on delete cascade,
  student_id  uuid not null references public.profiles(id) on delete cascade,
  joined_at   timestamptz not null default now(),
  primary key (class_id, student_id)
);

-- Materi pembelajaran
create table if not exists public.materials (
  id           uuid primary key default gen_random_uuid(),
  class_id     uuid not null references public.classes(id) on delete cascade,
  title        text not null,
  content      text default '',            -- Markdown
  file_path    text,                       -- path di Storage bucket "files"
  file_name    text,
  link_url     text,                       -- mis. video YouTube
  is_published boolean not null default true,
  created_by   uuid not null default auth.uid() references public.profiles(id),
  created_at   timestamptz not null default now()
);

-- Tugas digital
create table if not exists public.assignments (
  id           uuid primary key default gen_random_uuid(),
  class_id     uuid not null references public.classes(id) on delete cascade,
  title        text not null,
  description  text default '',
  due_at       timestamptz,
  max_score    numeric not null default 100 check (max_score > 0),
  file_path    text,
  file_name    text,
  is_published boolean not null default true,
  created_by   uuid not null default auth.uid() references public.profiles(id),
  created_at   timestamptz not null default now()
);

create table if not exists public.submissions (
  id            uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  content       text default '',
  file_path     text,
  file_name     text,
  submitted_at  timestamptz not null default now(),
  is_late       boolean not null default false,
  score         numeric,
  feedback      text,
  graded_at     timestamptz,
  unique (assignment_id, student_id)
);

-- Bank soal (milik guru)
--   type: mcq (pilihan ganda) | multi (jawaban ganda) | tf (benar/salah) | short (isian singkat)
--   options: [{"id":"a","text":"..."}, ...]   (mcq / multi)
--   answer : mcq → "a" | multi → ["a","c"] | tf → true/false | short → ["jawaban1","jawaban2"]
create table if not exists public.questions (
  id            uuid primary key default gen_random_uuid(),
  teacher_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  subject       text not null default 'Umum',
  topic         text not null default 'Umum',
  difficulty    text not null default 'sedang' check (difficulty in ('mudah','sedang','sulit')),
  type          text not null check (type in ('mcq','multi','tf','short')),
  question_text text not null,
  options       jsonb not null default '[]'::jsonb,
  answer        jsonb not null,
  explanation   text,
  points        numeric not null default 1 check (points > 0),
  created_at    timestamptz not null default now()
);

create table if not exists public.quizzes (
  id                 uuid primary key default gen_random_uuid(),
  class_id           uuid not null references public.classes(id) on delete cascade,
  title              text not null,
  description        text default '',
  time_limit_minutes int not null default 0 check (time_limit_minutes >= 0),  -- 0 = tanpa batas
  max_attempts       int not null default 1 check (max_attempts >= 0),        -- 0 = tak terbatas
  shuffle_questions  boolean not null default true,
  show_answers       boolean not null default true,   -- tampilkan kunci & pembahasan setelah submit
  opens_at           timestamptz,
  closes_at          timestamptz,
  is_published       boolean not null default false,
  created_by         uuid not null default auth.uid() references public.profiles(id),
  created_at         timestamptz not null default now()
);

create table if not exists public.quiz_questions (
  quiz_id     uuid not null references public.quizzes(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  position    int not null default 0,
  primary key (quiz_id, question_id)
);

create table if not exists public.quiz_attempts (
  id             uuid primary key default gen_random_uuid(),
  quiz_id        uuid not null references public.quizzes(id) on delete cascade,
  student_id     uuid not null references public.profiles(id) on delete cascade,
  question_order uuid[] not null default '{}',
  draft_answers  jsonb not null default '{}'::jsonb,
  started_at     timestamptz not null default now(),
  submitted_at   timestamptz,
  score          numeric,
  max_score      numeric,
  percentage     numeric
);

create table if not exists public.attempt_answers (
  attempt_id     uuid not null references public.quiz_attempts(id) on delete cascade,
  question_id    uuid not null references public.questions(id) on delete cascade,
  answer         jsonb,
  is_correct     boolean not null,
  points_awarded numeric not null default 0,
  primary key (attempt_id, question_id)
);

create index if not exists idx_classes_teacher   on public.classes(teacher_id);
create index if not exists idx_members_student   on public.class_members(student_id);
create index if not exists idx_materials_class   on public.materials(class_id);
create index if not exists idx_assignments_class on public.assignments(class_id);
create index if not exists idx_submissions_asg   on public.submissions(assignment_id);
create index if not exists idx_questions_teacher on public.questions(teacher_id);
create index if not exists idx_quizzes_class     on public.quizzes(class_id);
create index if not exists idx_attempts_quiz     on public.quiz_attempts(quiz_id);
create index if not exists idx_attempts_student  on public.quiz_attempts(student_id);

-- ---------------------------------------------------------------------
-- 2. TRIGGER
-- ---------------------------------------------------------------------

-- Buat profil otomatis saat user mendaftar
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), split_part(new.email, '@', 1)),
    case when new.raw_user_meta_data->>'role' = 'teacher' then 'teacher' else 'student' end
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- User tidak boleh mengubah role-nya sendiri (admin via SQL Editor tetap bisa)
create or replace function public.prevent_role_change()
returns trigger language plpgsql as $$
begin
  if new.role is distinct from old.role and auth.uid() is not null then
    raise exception 'Role tidak dapat diubah';
  end if;
  return new;
end $$;

drop trigger if exists trg_prevent_role_change on public.profiles;
create trigger trg_prevent_role_change
  before update on public.profiles
  for each row execute function public.prevent_role_change();

-- ---------------------------------------------------------------------
-- 3. FUNGSI BANTU (security definer → menghindari rekursi RLS)
-- ---------------------------------------------------------------------

create or replace function public.is_teacher()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'teacher');
$$;

create or replace function public.is_class_teacher(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from classes where id = cid and teacher_id = auth.uid());
$$;

create or replace function public.is_class_member(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from class_members where class_id = cid and student_id = auth.uid());
$$;

create or replace function public.can_access_class(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_class_teacher(cid) or public.is_class_member(cid);
$$;

create or replace function public.shares_class(other uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from classes c
    left join class_members m on m.class_id = c.id
    where (c.teacher_id = auth.uid() and m.student_id = other)          -- guru melihat siswanya
       or (m.student_id = auth.uid() and c.teacher_id = other)          -- siswa melihat gurunya
  );
$$;

-- Guru boleh menilai, siswa tidak boleh mengubah nilai sendiri
create or replace function public.protect_submission()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_class uuid; v_due timestamptz;
begin
  select class_id, due_at into v_class, v_due from assignments where id = new.assignment_id;
  if public.is_class_teacher(v_class) then
    if new.score is distinct from old.score or new.feedback is distinct from old.feedback then
      new.graded_at := now();
    end if;
    return new;
  end if;
  -- siswa
  if tg_op = 'UPDATE' then
    if old.score is not null then raise exception 'Tugas sudah dinilai, tidak dapat diubah'; end if;
    new.score := old.score; new.feedback := old.feedback; new.graded_at := old.graded_at;
  else
    new.score := null; new.feedback := null; new.graded_at := null;
  end if;
  new.student_id := auth.uid();
  new.submitted_at := now();
  new.is_late := v_due is not null and now() > v_due;
  return new;
end $$;

drop trigger if exists trg_protect_submission on public.submissions;
create trigger trg_protect_submission
  before insert or update on public.submissions
  for each row execute function public.protect_submission();

-- ---------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------

alter table public.profiles        enable row level security;
alter table public.classes         enable row level security;
alter table public.class_members   enable row level security;
alter table public.materials       enable row level security;
alter table public.assignments     enable row level security;
alter table public.submissions     enable row level security;
alter table public.questions       enable row level security;
alter table public.quizzes         enable row level security;
alter table public.quiz_questions  enable row level security;
alter table public.quiz_attempts   enable row level security;
alter table public.attempt_answers enable row level security;

do $$ declare r record; begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public' loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.shares_class(id));
create policy profiles_insert on public.profiles for insert to authenticated
  with check (id = auth.uid());
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- classes
create policy classes_select on public.classes for select to authenticated
  using (public.can_access_class(id));
create policy classes_insert on public.classes for insert to authenticated
  with check (public.is_teacher() and teacher_id = auth.uid());
create policy classes_update on public.classes for update to authenticated
  using (teacher_id = auth.uid()) with check (teacher_id = auth.uid());
create policy classes_delete on public.classes for delete to authenticated
  using (teacher_id = auth.uid());

-- class_members (bergabung lewat RPC join_class)
create policy members_select on public.class_members for select to authenticated
  using (student_id = auth.uid() or public.is_class_teacher(class_id));
create policy members_delete on public.class_members for delete to authenticated
  using (student_id = auth.uid() or public.is_class_teacher(class_id));

-- materials
create policy materials_select on public.materials for select to authenticated
  using (public.is_class_teacher(class_id) or (is_published and public.is_class_member(class_id)));
create policy materials_write on public.materials for all to authenticated
  using (public.is_class_teacher(class_id)) with check (public.is_class_teacher(class_id));

-- assignments
create policy assignments_select on public.assignments for select to authenticated
  using (public.is_class_teacher(class_id) or (is_published and public.is_class_member(class_id)));
create policy assignments_write on public.assignments for all to authenticated
  using (public.is_class_teacher(class_id)) with check (public.is_class_teacher(class_id));

-- submissions
create policy submissions_select on public.submissions for select to authenticated
  using (student_id = auth.uid() or exists (
    select 1 from assignments a where a.id = assignment_id and public.is_class_teacher(a.class_id)));
create policy submissions_insert on public.submissions for insert to authenticated
  with check (student_id = auth.uid() and exists (
    select 1 from assignments a where a.id = assignment_id and a.is_published and public.is_class_member(a.class_id)));
create policy submissions_update on public.submissions for update to authenticated
  using (student_id = auth.uid() or exists (
    select 1 from assignments a where a.id = assignment_id and public.is_class_teacher(a.class_id)));
create policy submissions_delete on public.submissions for delete to authenticated
  using (student_id = auth.uid() and score is null);

-- questions: hanya pemilik (siswa TIDAK PERNAH bisa membaca kunci jawaban)
create policy questions_owner on public.questions for all to authenticated
  using (teacher_id = auth.uid()) with check (teacher_id = auth.uid() and public.is_teacher());

-- quizzes
create policy quizzes_select on public.quizzes for select to authenticated
  using (public.is_class_teacher(class_id) or (is_published and public.is_class_member(class_id)));
create policy quizzes_write on public.quizzes for all to authenticated
  using (public.is_class_teacher(class_id)) with check (public.is_class_teacher(class_id));

-- quiz_questions: hanya guru (siswa mengambil soal via RPC start_quiz)
create policy quiz_questions_teacher on public.quiz_questions for all to authenticated
  using (exists (select 1 from quizzes q where q.id = quiz_id and public.is_class_teacher(q.class_id)))
  with check (exists (select 1 from quizzes q where q.id = quiz_id and public.is_class_teacher(q.class_id))
              and exists (select 1 from questions s where s.id = question_id and s.teacher_id = auth.uid()));

-- quiz_attempts & attempt_answers: baca saja (tulis via RPC)
create policy attempts_select on public.quiz_attempts for select to authenticated
  using (student_id = auth.uid() or exists (
    select 1 from quizzes q where q.id = quiz_id and public.is_class_teacher(q.class_id)));
create policy attempts_delete on public.quiz_attempts for delete to authenticated
  using (exists (select 1 from quizzes q where q.id = quiz_id and public.is_class_teacher(q.class_id)));
create policy answers_select on public.attempt_answers for select to authenticated
  using (exists (select 1 from quiz_attempts t join quizzes q on q.id = t.quiz_id
                 where t.id = attempt_id and (t.student_id = auth.uid() or public.is_class_teacher(q.class_id))));

-- ---------------------------------------------------------------------
-- 5. RPC: KELAS
-- ---------------------------------------------------------------------

create or replace function public.join_class(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_teacher uuid;
begin
  if auth.uid() is null then raise exception 'Harus login'; end if;
  select id, teacher_id into v_id, v_teacher from classes where join_code = upper(trim(p_code));
  if v_id is null then raise exception 'Kode kelas tidak ditemukan'; end if;
  if v_teacher = auth.uid() then raise exception 'Anda adalah guru kelas ini'; end if;
  insert into class_members (class_id, student_id) values (v_id, auth.uid()) on conflict do nothing;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- 6. RPC: KUIS & PENILAIAN OTOMATIS
-- ---------------------------------------------------------------------

-- Penilaian satu jawaban
create or replace function public.grade_answer(p_type text, p_key jsonb, p_ans jsonb)
returns boolean language plpgsql immutable as $$
declare a text[]; b text[];
begin
  if p_ans is null or p_ans = 'null'::jsonb then return false; end if;
  case p_type
    when 'mcq', 'tf' then
      return lower(p_key #>> '{}') = lower(p_ans #>> '{}');
    when 'multi' then
      if jsonb_typeof(p_ans) <> 'array' or jsonb_typeof(p_key) <> 'array' then return false; end if;
      select coalesce(array_agg(distinct x order by x), '{}') into a from jsonb_array_elements_text(p_key) x;
      select coalesce(array_agg(distinct x order by x), '{}') into b from jsonb_array_elements_text(p_ans) x;
      return a = b and cardinality(a) > 0;
    when 'short' then
      return exists (
        select 1 from jsonb_array_elements_text(
          case when jsonb_typeof(p_key) = 'array' then p_key else jsonb_build_array(p_key) end) k
        where lower(regexp_replace(trim(k), '\s+', ' ', 'g'))
            = lower(regexp_replace(trim(p_ans #>> '{}'), '\s+', ' ', 'g')));
    else return false;
  end case;
end $$;

-- Mulai / lanjutkan percobaan kuis. Mengembalikan soal TANPA kunci jawaban.
create or replace function public.start_quiz(p_quiz uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  q quizzes%rowtype;
  v_attempt quiz_attempts%rowtype;
  v_count int;
  v_order uuid[];
begin
  select * into q from quizzes where id = p_quiz;
  if not found or not q.is_published then raise exception 'Kuis tidak tersedia'; end if;
  if not public.is_class_member(q.class_id) then raise exception 'Anda bukan anggota kelas ini'; end if;

  -- lanjutkan percobaan yang belum dikirim
  select * into v_attempt from quiz_attempts
   where quiz_id = p_quiz and student_id = auth.uid() and submitted_at is null
   order by started_at desc limit 1;

  -- waktu habis → nilai otomatis memakai jawaban yang sudah tersimpan
  if found and public._attempt_expired(v_attempt.id) then
    perform public._finalize_attempt(v_attempt.id, v_attempt.draft_answers);
    v_attempt := null;
  end if;

  if v_attempt.id is null then
    if q.opens_at is not null and now() < q.opens_at then raise exception 'Kuis belum dibuka'; end if;
    if q.closes_at is not null and now() > q.closes_at then raise exception 'Kuis sudah ditutup'; end if;
    select count(*) into v_count from quiz_attempts where quiz_id = p_quiz and student_id = auth.uid();
    if q.max_attempts > 0 and v_count >= q.max_attempts then
      raise exception 'Batas percobaan (%) sudah tercapai', q.max_attempts;
    end if;
    select array_agg(question_id order by case when q.shuffle_questions then random() else position end)
      into v_order from quiz_questions where quiz_id = p_quiz;
    if v_order is null then raise exception 'Kuis belum memiliki soal'; end if;
    insert into quiz_attempts (quiz_id, student_id, question_order)
    values (p_quiz, auth.uid(), v_order) returning * into v_attempt;
  end if;

  return jsonb_build_object(
    'attempt_id', v_attempt.id,
    'started_at', v_attempt.started_at,
    'server_now', now(),
    'time_limit_minutes', q.time_limit_minutes,
    'title', q.title,
    'draft_answers', v_attempt.draft_answers,
    'questions', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', s.id, 'type', s.type, 'question_text', s.question_text,
               'options', s.options, 'points', s.points) order by o.ord), '[]'::jsonb)
      from unnest(v_attempt.question_order) with ordinality o(qid, ord)
      join questions s on s.id = o.qid)
  );
end $$;

-- Apakah batas waktu (ditambah toleransi 1 menit) sudah lewat?
create or replace function public._attempt_expired(p_attempt uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select q.time_limit_minutes > 0
     and now() > t.started_at + make_interval(mins => q.time_limit_minutes) + interval '1 minute'
  from quiz_attempts t join quizzes q on q.id = t.quiz_id where t.id = p_attempt;
$$;

-- INTERNAL: hitung nilai & kunci percobaan (tidak bisa dipanggil langsung oleh klien)
create or replace function public._finalize_attempt(p_attempt uuid, p_answers jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_attempt quiz_attempts%rowtype; v_score numeric := 0; v_max numeric := 0;
        r record; v_ans jsonb; v_ok boolean;
begin
  select * into v_attempt from quiz_attempts where id = p_attempt for update;
  if v_attempt.submitted_at is not null then return; end if;
  p_answers := coalesce(p_answers, '{}'::jsonb);

  for r in select s.* from unnest(v_attempt.question_order) qid join questions s on s.id = qid loop
    v_ans := p_answers -> r.id::text;
    v_ok := public.grade_answer(r.type, r.answer, v_ans);
    v_max := v_max + r.points;
    if v_ok then v_score := v_score + r.points; end if;
    insert into attempt_answers (attempt_id, question_id, answer, is_correct, points_awarded)
    values (p_attempt, r.id, v_ans, v_ok, case when v_ok then r.points else 0 end)
    on conflict (attempt_id, question_id) do update
      set answer = excluded.answer, is_correct = excluded.is_correct, points_awarded = excluded.points_awarded;
  end loop;

  update quiz_attempts
     set submitted_at = now(), score = v_score, max_score = v_max, draft_answers = p_answers,
         percentage = case when v_max > 0 then round(v_score * 100.0 / v_max, 2) else 0 end
   where id = p_attempt;
end $$;

-- Simpan jawaban sementara (autosave) — ditolak jika waktu sudah habis
create or replace function public.save_quiz_progress(p_attempt uuid, p_answers jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if public._attempt_expired(p_attempt) then return false; end if;
  update quiz_attempts set draft_answers = coalesce(p_answers, '{}'::jsonb)
   where id = p_attempt and student_id = auth.uid() and submitted_at is null;
  return found;
end $$;

-- Kirim jawaban → dinilai otomatis di server
create or replace function public.submit_quiz(p_attempt uuid, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_attempt quiz_attempts%rowtype;
begin
  select * into v_attempt from quiz_attempts where id = p_attempt;
  if not found or v_attempt.student_id <> auth.uid() then raise exception 'Percobaan tidak ditemukan'; end if;
  if v_attempt.submitted_at is null then
    -- terlambat lebih dari toleransi → yang dinilai adalah jawaban tersimpan terakhir
    perform public._finalize_attempt(p_attempt,
      case when public._attempt_expired(p_attempt) then v_attempt.draft_answers else p_answers end);
  end if;
  return public.get_attempt_result(p_attempt);
end $$;

-- Hasil percobaan (kunci & pembahasan hanya jika show_answers aktif, atau untuk guru)
create or replace function public.get_attempt_result(p_attempt uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t quiz_attempts%rowtype; q quizzes%rowtype; v_teacher boolean; v_reveal boolean;
begin
  select * into t from quiz_attempts where id = p_attempt;
  if not found then raise exception 'Percobaan tidak ditemukan'; end if;
  select * into q from quizzes where id = t.quiz_id;
  v_teacher := public.is_class_teacher(q.class_id);
  if t.student_id <> auth.uid() and not v_teacher then raise exception 'Akses ditolak'; end if;
  v_reveal := v_teacher or q.show_answers;

  return jsonb_build_object(
    'attempt_id', t.id, 'quiz_id', q.id, 'quiz_title', q.title, 'class_id', q.class_id,
    'student_name', (select full_name from profiles where id = t.student_id),
    'started_at', t.started_at, 'submitted_at', t.submitted_at,
    'score', t.score, 'max_score', t.max_score, 'percentage', t.percentage,
    'revealed', v_reveal,
    'details', case when t.submitted_at is null then '[]'::jsonb else (
      select coalesce(jsonb_agg(jsonb_build_object(
          'question_id', s.id, 'type', s.type, 'question_text', s.question_text,
          'options', s.options, 'points', s.points, 'topic', s.topic,
          'your_answer', a.answer, 'is_correct', a.is_correct, 'points_awarded', a.points_awarded,
          'correct_answer', case when v_reveal then s.answer end,
          'explanation',    case when v_reveal then s.explanation end
        ) order by o.ord), '[]'::jsonb)
      from unnest(t.question_order) with ordinality o(qid, ord)
      join questions s on s.id = o.qid
      left join attempt_answers a on a.attempt_id = t.id and a.question_id = s.id) end
  );
end $$;

-- ---------------------------------------------------------------------
-- 7. RPC: ANALISIS PERKEMBANGAN BELAJAR
-- ---------------------------------------------------------------------

create or replace function public.student_analytics(p_student uuid default null, p_class uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_sid uuid := coalesce(p_student, auth.uid());
begin
  if v_sid <> auth.uid() then
    -- guru hanya boleh melihat siswa di kelasnya
    if not exists (select 1 from classes c join class_members m on m.class_id = c.id
                   where c.teacher_id = auth.uid() and m.student_id = v_sid
                     and (p_class is null or c.id = p_class)) then
      raise exception 'Akses ditolak';
    end if;
  end if;

  return (
    with att as (
      select t.*, q.title, q.class_id from quiz_attempts t join quizzes q on q.id = t.quiz_id
      where t.student_id = v_sid and t.submitted_at is not null
        and (p_class is null or q.class_id = p_class)
        and (v_sid = auth.uid() or public.is_class_teacher(q.class_id))
    ),
    ans as (
      select s.topic, s.subject, s.difficulty, a.is_correct
      from attempt_answers a join att on att.id = a.attempt_id join questions s on s.id = a.question_id
    ),
    asg as (
      select a.id, a.max_score, a.due_at, s.score, s.submitted_at, s.is_late
      from assignments a
      join class_members m on m.class_id = a.class_id and m.student_id = v_sid
      left join submissions s on s.assignment_id = a.id and s.student_id = v_sid
      where a.is_published and (p_class is null or a.class_id = p_class)
        and (v_sid = auth.uid() or public.is_class_teacher(a.class_id))
    )
    select jsonb_build_object(
      'student_name', (select full_name from profiles where id = v_sid),
      'summary', jsonb_build_object(
        'quizzes_taken',     (select count(*) from att),
        'avg_quiz_pct',      (select round(avg(percentage), 1) from att),
        'best_quiz_pct',     (select max(percentage) from att),
        'assignments_total', (select count(*) from asg),
        'assignments_done',  (select count(*) from asg where submitted_at is not null),
        'assignments_late',  (select count(*) from asg where is_late),
        'avg_assignment_pct',(select round(avg(score * 100.0 / max_score), 1) from asg where score is not null),
        'questions_answered',(select count(*) from ans),
        'accuracy',          (select round(avg(case when is_correct then 100 else 0 end), 1) from ans)
      ),
      'timeline', (select coalesce(jsonb_agg(jsonb_build_object(
                     'date', submitted_at, 'title', title, 'pct', percentage) order by submitted_at), '[]'::jsonb)
                   from att),
      'topics', (select coalesce(jsonb_agg(x order by (x->>'pct')::numeric), '[]'::jsonb) from (
                   select jsonb_build_object('topic', topic, 'subject', subject,
                          'correct', count(*) filter (where is_correct), 'total', count(*),
                          'pct', round(avg(case when is_correct then 100 else 0 end), 1)) x
                   from ans group by topic, subject) t),
      'difficulty', (select coalesce(jsonb_agg(d), '[]'::jsonb) from (
                     select jsonb_build_object('level', difficulty, 'total', count(*),
                            'pct', round(avg(case when is_correct then 100 else 0 end), 1)) d
                     from ans group by difficulty) dd)
    )
  );
end $$;

create or replace function public.class_analytics(p_class uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_class_teacher(p_class) then raise exception 'Akses ditolak'; end if;
  return (
    with st as (
      select p.id, p.full_name from class_members m join profiles p on p.id = m.student_id
      where m.class_id = p_class
    ),
    att as (
      select t.* from quiz_attempts t join quizzes q on q.id = t.quiz_id
      where q.class_id = p_class and t.submitted_at is not null
    ),
    asg as (select * from assignments where class_id = p_class and is_published),
    sub as (select s.*, a.max_score from submissions s join asg a on a.id = s.assignment_id),
    ans as (
      select a.*, s.topic, s.question_text from attempt_answers a
      join att on att.id = a.attempt_id join questions s on s.id = a.question_id
    )
    select jsonb_build_object(
      'summary', jsonb_build_object(
        'students',      (select count(*) from st),
        'quizzes',       (select count(*) from quizzes where class_id = p_class and is_published),
        'assignments',   (select count(*) from asg),
        'attempts',      (select count(*) from att),
        'avg_quiz_pct',  (select round(avg(percentage), 1) from att),
        'submission_rate', (select case when (select count(*) from st) * (select count(*) from asg) = 0 then null
                            else round(count(*) * 100.0 / ((select count(*) from st) * (select count(*) from asg)), 1) end
                            from sub),
        'ungraded',      (select count(*) from sub where score is null)
      ),
      'students', (select coalesce(jsonb_agg(x order by x->>'full_name'), '[]'::jsonb) from (
         select jsonb_build_object(
           'id', st.id, 'full_name', st.full_name,
           'attempts', (select count(*) from att where student_id = st.id),
           'avg_quiz_pct', (select round(avg(percentage), 1) from att where student_id = st.id),
           'submitted', (select count(*) from sub where student_id = st.id),
           'avg_assignment_pct', (select round(avg(score * 100.0 / max_score), 1) from sub where student_id = st.id and score is not null),
           'last_activity', greatest((select max(submitted_at) from att where student_id = st.id),
                                     (select max(submitted_at) from sub where student_id = st.id))
         ) x from st) s),
      'quizzes', (select coalesce(jsonb_agg(jsonb_build_object(
           'id', q.id, 'title', q.title,
           'attempts', (select count(*) from att where quiz_id = q.id),
           'participants', (select count(distinct student_id) from att where quiz_id = q.id),
           'avg_pct', (select round(avg(percentage), 1) from att where quiz_id = q.id),
           'min_pct', (select min(percentage) from att where quiz_id = q.id),
           'max_pct', (select max(percentage) from att where quiz_id = q.id)) order by q.created_at), '[]'::jsonb)
         from quizzes q where q.class_id = p_class and q.is_published),
      'topics', (select coalesce(jsonb_agg(x order by (x->>'pct')::numeric), '[]'::jsonb) from (
         select jsonb_build_object('topic', topic, 'total', count(*),
                'pct', round(avg(case when is_correct then 100 else 0 end), 1)) x
         from ans group by topic) t),
      'hardest', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
         select jsonb_build_object('question_id', question_id, 'question_text', question_text, 'topic', topic,
                'total', count(*), 'pct', round(avg(case when is_correct then 100 else 0 end), 1)) x
         from ans group by question_id, question_text, topic
         order by avg(case when is_correct then 100 else 0 end), count(*) desc limit 10) h)
    )
  );
end $$;

-- Hak akses fungsi
revoke execute on function public._finalize_attempt(uuid, jsonb)  from public, anon, authenticated;
revoke execute on function public.grade_answer(text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.join_class(text)                 to authenticated;
grant execute on function public.start_quiz(uuid)                 to authenticated;
grant execute on function public.save_quiz_progress(uuid, jsonb)  to authenticated;
grant execute on function public.submit_quiz(uuid, jsonb)         to authenticated;
grant execute on function public.get_attempt_result(uuid)         to authenticated;
grant execute on function public.student_analytics(uuid, uuid)    to authenticated;
grant execute on function public.class_analytics(uuid)            to authenticated;

-- ---------------------------------------------------------------------
-- 8. STORAGE (file materi, tugas, & jawaban)
-- ---------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('files', 'files', false)
on conflict (id) do nothing;

drop policy if exists "files_insert_own" on storage.objects;
drop policy if exists "files_read_auth"  on storage.objects;
drop policy if exists "files_update_own" on storage.objects;
drop policy if exists "files_delete_own" on storage.objects;

create policy "files_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'files' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "files_read_auth" on storage.objects for select to authenticated
  using (bucket_id = 'files');
create policy "files_update_own" on storage.objects for update to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "files_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = auth.uid()::text);
