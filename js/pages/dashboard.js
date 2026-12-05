import { sb, state, isTeacher, unwrap, uid } from '../supabase.js';
import { esc, icon, empty, timeAgo, dueLabel, pctBadge, fmtDateTime } from '../ui.js';

const greet = () => {
  const h = new Date().getHours();
  return h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 18 ? 'Selamat sore' : 'Selamat malam';
};
const stat = (label, value, hint = '') =>
  `<div class="card stat"><span class="label">${label}</span><span class="value">${value ?? '—'}</span>${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;

export async function dashboardPage(el) {
  return isTeacher() ? teacherDash(el) : studentDash(el);
}

async function teacherDash(el) {
  const [classes, qCount, quizzes, pending] = await Promise.all([
    sb.from('classes').select('id, name, class_members(count)').eq('teacher_id', uid()).then(unwrap),
    sb.from('questions').select('id', { count: 'exact', head: true }).then((r) => { if (r.error) throw r.error; return r.count; }),
    sb.from('quizzes').select('id, title, is_published, class_id, created_at, classes(name)').order('created_at', { ascending: false }).limit(5).then(unwrap),
    sb.from('submissions').select('id, submitted_at, is_late, assignment:assignments(id, title, class_id, classes(name)), student:profiles(full_name)')
      .is('score', null).order('submitted_at', { ascending: false }).limit(8).then(unwrap),
  ]);
  const students = classes.reduce((a, c) => a + (c.class_members?.[0]?.count || 0), 0);

  el.innerHTML = `
    <div class="page-head">
      <div><h1>${greet()}, ${esc(state.profile.full_name.split(' ')[0])} 👋</h1><p class="muted">Ringkasan aktivitas mengajar Anda</p></div>
      <div class="row"><a class="btn btn-ghost" href="#/bank">${icon('bank')} Bank Soal</a><a class="btn" href="#/classes">${icon('plus')} Kelas</a></div>
    </div>
    <div class="grid grid-4">
      ${stat('Kelas', classes.length)}
      ${stat('Total siswa', students)}
      ${stat('Soal di bank', qCount)}
      ${stat('Perlu dinilai', pending.length, pending.length ? 'tugas menunggu' : 'semua beres ✨')}
    </div>
    <div class="grid grid-2" style="margin-top:16px">
      <div class="card">
        <div class="card-head"><h3>Tugas menunggu penilaian</h3></div>
        ${pending.length ? `<div class="list">${pending.map((s) => `
          <div class="list-item">
            <div class="li-icon">${icon('task')}</div>
            <div class="grow">
              <a class="title" href="#/assignment/${s.assignment.id}">${esc(s.assignment.title)}</a>
              <div class="meta">${esc(s.student?.full_name)} · ${esc(s.assignment.classes.name)} · ${timeAgo(s.submitted_at)} ${s.is_late ? '<span class="badge badge-warn">Terlambat</span>' : ''}</div>
            </div>
          </div>`).join('')}</div>` : empty('check', 'Tidak ada tugas yang menunggu')}
      </div>
      <div class="card">
        <div class="card-head"><h3>Kuis terbaru</h3></div>
        ${quizzes.length ? `<div class="list">${quizzes.map((q) => `
          <div class="list-item">
            <div class="li-icon">${icon('quiz')}</div>
            <div class="grow">
              <a class="title" href="#/quiz/${q.id}/edit">${esc(q.title)}</a>
              <div class="meta">${esc(q.classes.name)}</div>
            </div>
            ${q.is_published ? '<span class="badge badge-good">Terbit</span>' : '<span class="badge">Draf</span>'}
            <a class="btn btn-ghost btn-sm" href="#/quiz/${q.id}/results">Hasil</a>
          </div>`).join('')}</div>` : empty('quiz', 'Belum ada kuis')}
      </div>
    </div>
    <div class="card" style="margin-top:16px">
      <div class="card-head"><h3>Kelas Anda</h3><a href="#/classes" class="small">Lihat semua →</a></div>
      ${classes.length ? `<div class="list">${classes.map((c) => `
        <div class="list-item"><div class="li-icon">${icon('class')}</div>
          <div class="grow"><a class="title" href="#/class/${c.id}">${esc(c.name)}</a><div class="meta">${c.class_members?.[0]?.count || 0} siswa</div></div>
          <a class="btn btn-ghost btn-sm" href="#/analytics?class=${c.id}">${icon('chart')} Analitik</a>
        </div>`).join('')}</div>` : empty('class', 'Belum ada kelas', '<a class="btn" href="#/classes">Buat kelas pertama</a>')}
    </div>`;
}

async function studentDash(el) {
  const [memberships, assignments, subs, quizzes, attempts] = await Promise.all([
    sb.from('class_members').select('class_id, classes(id, name)').eq('student_id', uid()).then(unwrap),
    sb.from('assignments').select('id, title, due_at, class_id, classes(name)').order('due_at', { ascending: true, nullsFirst: false }).then(unwrap),
    sb.from('submissions').select('assignment_id, score').eq('student_id', uid()).then(unwrap),
    sb.from('quizzes').select('id, title, closes_at, opens_at, max_attempts, classes(name)').order('created_at', { ascending: false }).then(unwrap),
    sb.from('quiz_attempts').select('id, quiz_id, percentage, submitted_at, quizzes(title)').eq('student_id', uid()).order('started_at', { ascending: false }).then(unwrap),
  ]);
  const submitted = new Set(subs.map((s) => s.assignment_id));
  const todo = assignments.filter((a) => !submitted.has(a.id));
  const done = attempts.filter((a) => a.submitted_at);
  const avg = done.length ? (done.reduce((a, b) => a + Number(b.percentage), 0) / done.length).toFixed(1) : null;
  const attemptsBy = attempts.reduce((m, a) => ((m[a.quiz_id] = (m[a.quiz_id] || 0) + 1), m), {});
  const now = Date.now();
  const openQuizzes = quizzes.filter((q) =>
    (!q.closes_at || new Date(q.closes_at) > now) && (!q.opens_at || new Date(q.opens_at) <= now) &&
    (q.max_attempts === 0 || (attemptsBy[q.id] || 0) < q.max_attempts));

  el.innerHTML = `
    <div class="page-head">
      <div><h1>${greet()}, ${esc(state.profile.full_name.split(' ')[0])} 👋</h1><p class="muted">Ayo lanjutkan belajarmu hari ini</p></div>
      <a class="btn" href="#/classes">${icon('plus')} Gabung Kelas</a>
    </div>
    <div class="grid grid-4">
      ${stat('Kelas diikuti', memberships.length)}
      ${stat('Tugas belum dikumpulkan', todo.length)}
      ${stat('Kuis dikerjakan', done.length)}
      ${stat('Rata-rata nilai kuis', avg !== null ? avg + '%' : '—')}
    </div>
    <div class="grid grid-2" style="margin-top:16px">
      <div class="card">
        <div class="card-head"><h3>Tugas yang harus dikerjakan</h3></div>
        ${todo.length ? `<div class="list">${todo.slice(0, 8).map((a) => `
          <div class="list-item"><div class="li-icon">${icon('task')}</div>
            <div class="grow"><a class="title" href="#/assignment/${a.id}">${esc(a.title)}</a><div class="meta">${esc(a.classes?.name)}</div></div>
            ${dueLabel(a.due_at)}
          </div>`).join('')}</div>` : empty('check', 'Semua tugas sudah dikumpulkan 🎉')}
      </div>
      <div class="card">
        <div class="card-head"><h3>Kuis tersedia</h3></div>
        ${openQuizzes.length ? `<div class="list">${openQuizzes.slice(0, 8).map((q) => `
          <div class="list-item"><div class="li-icon">${icon('quiz')}</div>
            <div class="grow"><a class="title" href="#/quiz/${q.id}">${esc(q.title)}</a><div class="meta">${esc(q.classes?.name)}${q.closes_at ? ' · ditutup ' + fmtDateTime(q.closes_at) : ''}</div></div>
            <a class="btn btn-sm" href="#/quiz/${q.id}">${icon('play')} Mulai</a>
          </div>`).join('')}</div>` : empty('quiz', 'Tidak ada kuis yang tersedia')}
      </div>
    </div>
    <div class="card" style="margin-top:16px">
      <div class="card-head"><h3>Nilai kuis terbaru</h3><a href="#/analytics" class="small">Lihat perkembangan →</a></div>
      ${done.length ? `<div class="list">${done.slice(0, 6).map((a) => `
        <div class="list-item">
          <div class="grow"><a class="title" href="#/attempt/${a.id}">${esc(a.quizzes?.title)}</a><div class="meta">${timeAgo(a.submitted_at)}</div></div>
          ${pctBadge(a.percentage)}
        </div>`).join('')}</div>` : empty('chart', 'Belum ada nilai')}
    </div>`;
}
