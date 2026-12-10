import { api } from '../api.js';
import { esc, icon, md, fmtDateTime, pctColor } from '../ui.js';
import { answerText } from './bank.js';

export async function attemptPage(el, [id]) {
  const r = await api('attempt_result', { id });
  const pct = Number(r.percentage || 0);
  const correct = r.details.filter((d) => d.is_correct).length;
  const msg = pct >= 90 ? 'Luar biasa! 🏆' : pct >= 75 ? 'Kerja bagus! 🎉' : pct >= 60 ? 'Cukup baik, terus berlatih! 💪' : 'Jangan menyerah, pelajari lagi materinya 📚';

  // topik yang perlu diperkuat
  const topics = {};
  for (const d of r.details) { const t = (topics[d.topic] ||= { ok: 0, n: 0 }); t.n++; if (d.is_correct) t.ok++; }
  const weak = Object.entries(topics).filter(([, v]) => v.ok / v.n < 0.6).map(([k]) => k);

  el.innerHTML = `
    <a href="#/quiz/${r.quiz_id}${r.is_teacher ? '/results' : ''}" class="small">${icon('back', 'width=14 height=14')} ${esc(r.quiz_title)}</a>
    <div class="card" style="max-width:780px;margin:12px auto 0;text-align:center">
      <div class="small muted">${esc(r.student_name)} · ${fmtDateTime(r.submitted_at)}</div>
      <h2 style="margin:6px 0 16px">${esc(r.quiz_title)}</h2>
      <div class="score-ring" style="background:conic-gradient(${pctColor(pct)} ${pct * 3.6}deg, var(--surface-2) 0)"><div>${pct % 1 ? pct.toFixed(1) : pct}</div></div>
      <h3>${msg}</h3>
      <div class="row" style="justify-content:center">
        <span class="badge badge-good">${correct} benar</span>
        <span class="badge badge-bad">${r.details.length - correct} salah</span>
        <span class="badge">${Number(r.score)}/${Number(r.max_score)} poin</span>
      </div>
      ${weak.length ? `<p class="small" style="margin-top:14px">📌 Topik yang perlu dipelajari lagi: <b>${weak.map(esc).join(', ')}</b></p>` : ''}
    </div>
    <div class="card" style="max-width:780px;margin:16px auto 0">
      <h3>Pembahasan</h3>
      ${!r.revealed ? '<p class="muted">Guru tidak menampilkan kunci jawaban untuk kuis ini. Anda hanya dapat melihat benar/salah.</p>' : ''}
      <div class="stack" style="gap:20px">${r.details.map((d, i) => `
        <div class="review-item ${d.is_correct ? 'ok' : 'no'}">
          <div class="row small" style="margin-bottom:4px"><b>Soal ${i + 1}</b>
            ${d.is_correct ? '<span class="badge badge-good">✓ Benar</span>' : '<span class="badge badge-bad">✗ Salah</span>'}
            <span class="muted">${Number(d.points_awarded)}/${Number(d.points)} poin · ${esc(d.topic)}</span></div>
          <div class="prose">${md(d.question_text)}</div>
          ${renderOptions(d, r.revealed)}
          <div class="small">Jawaban Anda: <b>${esc(d.your_answer === null || d.your_answer === undefined || d.your_answer === '' ? '(tidak dijawab)' : answerText(d, d.your_answer))}</b></div>
          ${r.revealed && !d.is_correct ? `<div class="small">Jawaban benar: <b style="color:var(--good)">${esc(answerText(d, d.correct_answer))}</b></div>` : ''}
          ${r.revealed && d.explanation ? `<div class="small" style="margin-top:6px;padding:10px;background:var(--surface-2);border-radius:8px"><b>Pembahasan:</b> <span class="prose">${md(d.explanation)}</span></div>` : ''}
        </div>`).join('')}</div>
    </div>`;
}

function renderOptions(d, revealed) {
  if (d.type !== 'mcq' && d.type !== 'multi') return '';
  const mine = new Set(Array.isArray(d.your_answer) ? d.your_answer : d.your_answer ? [d.your_answer] : []);
  const key = new Set(Array.isArray(d.correct_answer) ? d.correct_answer : d.correct_answer ? [d.correct_answer] : []);
  return `<div class="options" style="margin:10px 0">${d.options.map((o) => {
    const cls = revealed && key.has(o.id) ? 'correct' : mine.has(o.id) ? (revealed || !d.is_correct ? 'wrong' : 'correct') : '';
    return `<div class="option ${cls}" style="cursor:default;padding:10px 12px"><span class="key">${o.id.toUpperCase()}</span><span class="prose">${md(o.text)}</span></div>`;
  }).join('')}</div>`;
}
