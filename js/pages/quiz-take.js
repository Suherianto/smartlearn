import { sb, unwrap, uid, rpc, isTeacher } from '../supabase.js';
import { esc, icon, empty, md, fmtDateTime, pctBadge, toast, showError, modal } from '../ui.js';
import { navigate, setCleanup } from '../app.js';

export async function quizTakePage(el, [id]) {
  const quiz = unwrap(await sb.from('quizzes').select('*, classes(id, name, teacher_id)').eq('id', id).maybeSingle());
  if (!quiz) { el.innerHTML = `<div class="card">${empty('quiz', 'Kuis tidak tersedia')}</div>`; return; }
  if (isTeacher() && quiz.classes.teacher_id === uid()) return navigate(`/quiz/${id}/edit`);

  const attempts = unwrap(await sb.from('quiz_attempts').select('id, started_at, submitted_at, score, max_score, percentage').eq('quiz_id', id).eq('student_id', uid()).order('started_at'));
  const done = attempts.filter((a) => a.submitted_at);
  const inProgress = attempts.find((a) => !a.submitted_at);
  const now = Date.now();
  const notOpen = quiz.opens_at && new Date(quiz.opens_at) > now;
  const closed = quiz.closes_at && new Date(quiz.closes_at) < now;
  const left = quiz.max_attempts ? quiz.max_attempts - attempts.length : Infinity;
  const canStart = inProgress || (!notOpen && !closed && left > 0);
  const best = done.length ? Math.max(...done.map((a) => Number(a.percentage))) : null;

  el.innerHTML = `
    <a href="#/class/${quiz.class_id}?tab=quizzes" class="small">${icon('back', 'width=14 height=14')} ${esc(quiz.classes.name)}</a>
    <div class="card" style="max-width:720px;margin:12px auto 0;text-align:center;padding:32px 24px">
      <div class="li-icon" style="width:64px;height:64px;margin:0 auto 12px">${icon('quiz', 'style="width:32px;height:32px"')}</div>
      <h1>${esc(quiz.title)}</h1>
      ${quiz.description ? `<div class="prose muted" style="max-width:520px;margin:0 auto 10px">${md(quiz.description)}</div>` : ''}
      <div class="row" style="justify-content:center;margin:16px 0">
        <span class="badge">${icon('clock', 'width=13 height=13')} ${quiz.time_limit_minutes ? quiz.time_limit_minutes + ' menit' : 'Tanpa batas waktu'}</span>
        <span class="badge">Percobaan: ${attempts.length}${quiz.max_attempts ? '/' + quiz.max_attempts : ''}</span>
        ${quiz.closes_at ? `<span class="badge">Ditutup ${fmtDateTime(quiz.closes_at)}</span>` : ''}
        ${best !== null ? `<span class="badge badge-good">Nilai terbaik ${best}%</span>` : ''}
      </div>
      ${notOpen ? `<p class="muted">Kuis dibuka pada <b>${fmtDateTime(quiz.opens_at)}</b></p>` : ''}
      ${closed && !inProgress ? '<p class="muted">Kuis sudah ditutup.</p>' : ''}
      ${!inProgress && left <= 0 ? '<p class="muted">Batas percobaan sudah tercapai.</p>' : ''}
      ${canStart ? `<button class="btn" id="start" style="padding:12px 28px;font-size:1rem">${icon('play')} ${inProgress ? 'Lanjutkan Kuis' : done.length ? 'Coba Lagi' : 'Mulai Kuis'}</button>` : ''}
      ${quiz.time_limit_minutes && canStart && !inProgress ? '<p class="small muted" style="margin-top:10px">Timer berjalan begitu Anda menekan Mulai. Jawaban tersimpan otomatis.</p>' : ''}
    </div>
    ${done.length ? `<div class="card" style="max-width:720px;margin:16px auto 0">
      <h3>Riwayat percobaan</h3>
      <div class="list">${done.map((a, i) => `
        <div class="list-item"><div class="grow"><a class="title" href="#/attempt/${a.id}">Percobaan ${i + 1}</a><div class="meta">${fmtDateTime(a.submitted_at)} · ${Number(a.score)}/${Number(a.max_score)} poin</div></div>${pctBadge(a.percentage)}</div>`).join('')}
      </div></div>` : ''}`;

  el.querySelector('#start')?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    try {
      const data = await rpc('start_quiz', { p_quiz: id });
      runQuiz(el, quiz, data);
    } catch (err) { showError(err); e.target.disabled = false; }
  });
}

function shuffle(arr, seed) {
  // pengacakan deterministik per percobaan agar urutan pilihan tetap saat dimuat ulang
  let s = 0; for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function runQuiz(el, quiz, data) {
  const qs = data.questions;
  const LS = `quiz_ans_${data.attempt_id}`;
  let answers = {};
  try { answers = { ...(data.draft_answers || {}), ...JSON.parse(localStorage.getItem(LS) || '{}') }; } catch { answers = data.draft_answers || {}; }
  let cur = 0; let submitting = false; let timerId = null; let saveId = null;

  // selisih jam server-klien agar timer akurat
  const skew = new Date(data.server_now) - Date.now();
  const deadline = data.time_limit_minutes ? new Date(data.started_at).getTime() + data.time_limit_minutes * 60000 : null;

  const isAnswered = (q) => {
    const v = answers[q.id];
    return v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length);
  };
  const persist = () => {
    try { localStorage.setItem(LS, JSON.stringify(answers)); } catch {}
    clearTimeout(saveId);
    saveId = setTimeout(() => rpc('save_quiz_progress', { p_attempt: data.attempt_id, p_answers: answers }).catch(() => {}), 800);
  };

  el.innerHTML = `
    <div style="max-width:780px;margin:0 auto">
      <div class="quiz-top">
        <b style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:40%">${esc(data.title)}</b>
        <div class="progress"><div id="prog"></div></div>
        ${deadline ? '<span class="timer" id="timer">--:--</span>' : ''}
      </div>
      <div class="card" id="qcard"></div>
      <div class="row" style="margin-top:14px">
        <button class="btn btn-ghost" id="prev">← Sebelumnya</button>
        <span class="spacer"></span>
        <button class="btn btn-ghost" id="next">Berikutnya →</button>
        <button class="btn" id="finish">${icon('check')} Selesai</button>
      </div>
      <div class="card" style="margin-top:16px"><div class="small muted" style="margin-bottom:8px">Navigasi soal</div><div class="qnav" id="qnav"></div></div>
    </div>`;

  const draw = () => {
    const q = qs[cur];
    const v = answers[q.id];
    let body = '';
    if (q.type === 'mcq' || q.type === 'multi') {
      const opts = quiz.shuffle_questions ? shuffle(q.options, data.attempt_id + q.id) : q.options;
      const sel = new Set(Array.isArray(v) ? v : v ? [v] : []);
      body = `${q.type === 'multi' ? '<p class="small muted">Pilih semua jawaban yang benar</p>' : ''}<div class="options">${opts.map((o, i) => `
        <label class="option ${sel.has(o.id) ? 'selected' : ''}">
          <input type="${q.type === 'mcq' ? 'radio' : 'checkbox'}" name="opt" value="${esc(o.id)}" ${sel.has(o.id) ? 'checked' : ''}>
          <span class="key">${String.fromCharCode(65 + i)}</span><span class="prose">${md(o.text)}</span>
        </label>`).join('')}</div>`;
    } else if (q.type === 'tf') {
      body = `<div class="options" style="grid-template-columns:1fr 1fr">${[[true, 'Benar', '✓'], [false, 'Salah', '✗']].map(([val, l, k]) => `
        <label class="option ${v === val ? 'selected' : ''}"><input type="radio" name="opt" value="${val}" ${v === val ? 'checked' : ''}><span class="key">${k}</span>${l}</label>`).join('')}</div>`;
    } else {
      body = `<input type="text" id="short" placeholder="Ketik jawaban Anda" value="${esc(v || '')}" autocomplete="off" style="font-size:1.05rem;padding:14px">`;
    }
    el.querySelector('#qcard').innerHTML = `
      <div class="row small muted" style="margin-bottom:10px"><b>Soal ${cur + 1} dari ${qs.length}</b><span class="spacer"></span><span>${Number(q.points)} poin</span></div>
      <div class="q-text prose">${md(q.question_text)}</div>${body}`;

    el.querySelectorAll('[name=opt]').forEach((inp) => inp.addEventListener('change', () => {
      if (q.type === 'mcq') answers[q.id] = inp.value;
      else if (q.type === 'tf') answers[q.id] = inp.value === 'true';
      else answers[q.id] = [...el.querySelectorAll('[name=opt]:checked')].map((x) => x.value);
      el.querySelectorAll('.option').forEach((o) => o.classList.toggle('selected', o.querySelector('input').checked));
      persist(); drawNav();
    }));
    el.querySelector('#short')?.addEventListener('input', (e) => { answers[q.id] = e.target.value; persist(); drawNav(); });
    el.querySelector('#short')?.addEventListener('keydown', (e) => { if (e.key === 'Enter' && cur < qs.length - 1) { cur++; draw(); } });
    el.querySelector('#prev').disabled = cur === 0;
    el.querySelector('#next').classList.toggle('hidden', cur === qs.length - 1);
    drawNav();
  };
  const drawNav = () => {
    const n = qs.filter(isAnswered).length;
    el.querySelector('#prog').style.width = `${(n / qs.length) * 100}%`;
    el.querySelector('#qnav').innerHTML = qs.map((q, i) => `<button class="${isAnswered(q) ? 'answered' : ''} ${i === cur ? 'current' : ''}" data-i="${i}">${i + 1}</button>`).join('');
    el.querySelectorAll('#qnav button').forEach((b) => b.addEventListener('click', () => { cur = +b.dataset.i; draw(); }));
  };

  const submit = async (auto = false) => {
    if (submitting) return;
    if (!auto) {
      const unanswered = qs.filter((q) => !isAnswered(q)).length;
      const ok = await modal({
        title: 'Kumpulkan jawaban?', submitText: 'Ya, kumpulkan',
        body: unanswered ? `<p>Masih ada <b>${unanswered} soal</b> yang belum dijawab. Yakin ingin mengumpulkan?</p>` : '<p>Semua soal sudah dijawab. Kumpulkan sekarang?</p>',
      });
      if (!ok) return;
    }
    submitting = true;
    clearInterval(timerId); clearTimeout(saveId);
    el.querySelector('#finish').disabled = true;
    try {
      const res = await rpc('submit_quiz', { p_attempt: data.attempt_id, p_answers: answers });
      try { localStorage.removeItem(LS); } catch {}
      window.removeEventListener('beforeunload', guard);
      if (auto) toast('Waktu habis — jawaban dikumpulkan otomatis', 'info', 5000);
      navigate(`/attempt/${res.attempt_id}`);
    } catch (err) {
      submitting = false; el.querySelector('#finish').disabled = false; showError(err);
    }
  };

  el.querySelector('#prev').addEventListener('click', () => { if (cur > 0) { cur--; draw(); } });
  el.querySelector('#next').addEventListener('click', () => { if (cur < qs.length - 1) { cur++; draw(); } });
  el.querySelector('#finish').addEventListener('click', () => submit(false));

  if (deadline) {
    const t = el.querySelector('#timer');
    const tick = () => {
      const ms = deadline - (Date.now() + skew);
      if (ms <= 0) { t.textContent = '00:00'; submit(true); return; }
      const s = Math.ceil(ms / 1000);
      const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
      t.textContent = (h ? h + ':' : '') + String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
      t.classList.toggle('low', s <= 60);
    };
    tick(); timerId = setInterval(tick, 1000);
  }
  const guard = (e) => { if (!submitting) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', guard);
  setCleanup(() => {
    clearInterval(timerId); window.removeEventListener('beforeunload', guard);
    if (saveId && !submitting) { clearTimeout(saveId); rpc('save_quiz_progress', { p_attempt: data.attempt_id, p_answers: answers }).catch(() => {}); }
  });

  draw();
}
