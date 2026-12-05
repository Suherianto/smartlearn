import { sb, unwrap } from '../supabase.js';
import { esc, icon, empty, fmtDateTime, pctBadge, barInline, downloadCSV, confirmDialog, toast, md } from '../ui.js';

export async function quizResultsPage(el, [id]) {
  const quiz = unwrap(await sb.from('quizzes').select('id, title, class_id, classes(name)').eq('id', id).maybeSingle());
  if (!quiz) { el.innerHTML = `<div class="card">${empty('quiz', 'Kuis tidak ditemukan')}</div>`; return; }
  const [attempts, members] = await Promise.all([
    sb.from('quiz_attempts').select('id, student_id, started_at, submitted_at, score, max_score, percentage, student:profiles(full_name)').eq('quiz_id', id).order('submitted_at', { ascending: false }).then(unwrap),
    sb.from('class_members').select('student_id, student:profiles(full_name)').eq('class_id', quiz.class_id).then(unwrap),
  ]);
  const done = attempts.filter((a) => a.submitted_at);
  const ids = done.map((a) => a.id);
  const answers = ids.length ? unwrap(await sb.from('attempt_answers').select('question_id, is_correct, questions(question_text, topic)').in('attempt_id', ids)) : [];

  // nilai terbaik per siswa
  const best = {};
  for (const a of done) if (!best[a.student_id] || Number(a.percentage) > Number(best[a.student_id].percentage)) best[a.student_id] = a;
  const bestList = Object.values(best);
  const avg = bestList.length ? bestList.reduce((t, a) => t + Number(a.percentage), 0) / bestList.length : null;
  const notTaken = members.filter((m) => !best[m.student_id]);

  // analisis butir soal
  const items = {};
  for (const r of answers) {
    const it = (items[r.question_id] ||= { text: r.questions?.question_text, topic: r.questions?.topic, ok: 0, n: 0 });
    it.n++; if (r.is_correct) it.ok++;
  }
  const itemList = Object.values(items).map((x) => ({ ...x, pct: (x.ok / x.n) * 100 })).sort((a, b) => a.pct - b.pct);

  el.innerHTML = `
    <a href="#/class/${quiz.class_id}?tab=quizzes" class="small">${icon('back', 'width=14 height=14')} ${esc(quiz.classes.name)}</a>
    <div class="page-head" style="margin-top:10px">
      <div><h1>Hasil: ${esc(quiz.title)}</h1><p class="muted">Dinilai otomatis oleh sistem</p></div>
      <div class="row"><a class="btn btn-ghost" href="#/quiz/${id}/edit">${icon('edit')} Edit kuis</a><button class="btn" id="csv">${icon('download')} Ekspor nilai</button></div>
    </div>
    <div class="grid grid-4">
      <div class="card stat"><span class="label">Peserta</span><span class="value">${bestList.length}/${members.length}</span></div>
      <div class="card stat"><span class="label">Rata-rata (terbaik)</span><span class="value">${avg !== null ? avg.toFixed(1) + '%' : '—'}</span></div>
      <div class="card stat"><span class="label">Tertinggi</span><span class="value">${bestList.length ? Math.max(...bestList.map((a) => +a.percentage)) + '%' : '—'}</span></div>
      <div class="card stat"><span class="label">Terendah</span><span class="value">${bestList.length ? Math.min(...bestList.map((a) => +a.percentage)) + '%' : '—'}</span></div>
    </div>
    <div class="grid grid-2" style="margin-top:16px;align-items:start">
      <div class="card">
        <h3>Semua percobaan (${attempts.length})</h3>
        ${attempts.length ? `<div class="table-wrap"><table>
          <thead><tr><th>Siswa</th><th>Waktu</th><th class="num">Skor</th><th class="num">Nilai</th><th></th></tr></thead>
          <tbody>${attempts.map((a) => `<tr>
            <td><b>${esc(a.student?.full_name)}</b></td>
            <td class="small muted">${a.submitted_at ? fmtDateTime(a.submitted_at) : '<span class="badge badge-warn">Sedang mengerjakan</span>'}</td>
            <td class="num">${a.submitted_at ? `${Number(a.score)}/${Number(a.max_score)}` : '—'}</td>
            <td class="num">${a.submitted_at ? pctBadge(a.percentage) : ''}</td>
            <td class="nowrap">${a.submitted_at ? `<a class="btn btn-ghost btn-sm" href="#/attempt/${a.id}">Detail</a>` : ''}
              <button class="icon-btn" data-reset="${a.id}" title="Hapus percobaan (siswa dapat mengulang)">${icon('trash')}</button></td>
          </tr>`).join('')}</tbody></table></div>` : empty('quiz', 'Belum ada siswa yang mengerjakan')}
        ${notTaken.length ? `<p class="small muted" style="margin-top:14px"><b>Belum mengerjakan (${notTaken.length}):</b> ${notTaken.map((m) => esc(m.student?.full_name)).join(', ')}</p>` : ''}
      </div>
      <div class="card">
        <h3>Analisis butir soal</h3>
        <p class="small muted" style="margin-top:-4px">Persentase siswa yang menjawab benar. Soal &lt; 40% mungkin terlalu sulit atau perlu ditinjau ulang.</p>
        ${itemList.length ? `<div class="list">${itemList.map((it) => `
          <div class="list-item" style="align-items:flex-start">
            <div class="grow"><div class="prose small">${md(it.text)}</div><div class="meta">${esc(it.topic)} · ${it.ok}/${it.n} benar</div></div>
            <div style="width:110px" class="stack"><b class="small" style="text-align:right">${it.pct.toFixed(0)}%</b>${barInline(it.pct)}</div>
          </div>`).join('')}</div>` : empty('chart', 'Belum ada data')}
      </div>
    </div>`;

  el.querySelector('#csv').addEventListener('click', () => downloadCSV(`nilai-kuis-${quiz.title}.csv`, [
    ['Nama', 'Nilai terbaik (%)', 'Skor', 'Skor maks', 'Jumlah percobaan', 'Waktu'],
    ...members.map((m) => {
      const b = best[m.student_id];
      return [m.student?.full_name, b?.percentage ?? '', b?.score ?? '', b?.max_score ?? '', attempts.filter((a) => a.student_id === m.student_id).length, b ? fmtDateTime(b.submitted_at) : 'Belum mengerjakan'];
    }),
  ]));
  el.querySelectorAll('[data-reset]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmDialog('Hapus percobaan ini? Siswa akan mendapat kesempatan mengerjakan lagi.'))) return;
    unwrap(await sb.from('quiz_attempts').delete().eq('id', b.dataset.reset));
    toast('Percobaan dihapus'); quizResultsPage(el, [id]);
  }));
}
