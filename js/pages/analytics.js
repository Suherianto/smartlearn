import { sb, unwrap, uid, rpc, isTeacher } from '../supabase.js';
import { esc, icon, empty, fmtDate, timeAgo, pctBadge, barInline, downloadCSV } from '../ui.js';
import { navigate, setCleanup } from '../app.js';

/* ---------- Chart helpers (Chart.js, satu seri → tanpa legend, tooltip aktif) ---------- */
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
let charts = [];
function chartDefaults() {
  Chart.defaults.font.family = "'Plus Jakarta Sans', system-ui, sans-serif";
  Chart.defaults.color = css('--text-2');
}
function destroyCharts() { chartDefaults(); charts.forEach((c) => c.destroy()); charts = []; }
function baseOpts(yMax = 100) {
  const text2 = css('--text-2'), grid = css('--border');
  return {
    responsive: true, maintainAspectRatio: false, animation: { duration: 400 },
    plugins: {
      legend: { display: false },
      tooltip: { backgroundColor: css('--text'), titleColor: css('--bg'), bodyColor: css('--bg'), padding: 10, cornerRadius: 8, displayColors: false },
    },
    scales: {
      x: { grid: { display: false }, ticks: { color: text2, font: { family: 'Plus Jakarta Sans' }, maxRotation: 0, autoSkip: true }, border: { color: grid } },
      y: { min: 0, max: yMax, grid: { color: grid }, border: { display: false }, ticks: { color: text2, stepSize: 20, callback: (v) => v + '%' } },
    },
  };
}
function lineChart(canvas, labels, values, titles) {
  const color = css('--series-1');
  const opts = baseOpts();
  opts.interaction = { mode: 'index', intersect: false };
  opts.plugins.tooltip.callbacks = { title: (it) => titles[it[0].dataIndex], label: (it) => `Nilai: ${it.parsed.y}%  ·  ${labels[it.dataIndex]}` };
  charts.push(new Chart(canvas, {
    type: 'line',
    data: { labels, datasets: [{ data: values, borderColor: color, backgroundColor: color + '22', fill: true, borderWidth: 2, tension: .3, pointRadius: 4, pointHoverRadius: 6, pointBackgroundColor: color, pointBorderColor: css('--surface'), pointBorderWidth: 2 }] },
    options: opts,
  }));
}
function barChart(canvas, labels, values, horizontal = false, extra = []) {
  const opts = baseOpts();
  if (horizontal) {
    opts.indexAxis = 'y';
    [opts.scales.x, opts.scales.y] = [{ ...opts.scales.y, grid: { color: css('--border') } }, { ...opts.scales.x }];
  }
  opts.plugins.tooltip.callbacks = { label: (it) => `${it.parsed[horizontal ? 'x' : 'y']}%${extra[it.dataIndex] ? '  ·  ' + extra[it.dataIndex] : ''}` };
  charts.push(new Chart(canvas, {
    type: 'bar',
    data: { labels, datasets: [{ data: values, backgroundColor: css('--series-1'), borderRadius: 4, borderSkipped: 'start', maxBarThickness: 36 }] },
    options: opts,
  }));
}
const stat = (label, value, hint = '') => `<div class="card stat"><span class="label">${label}</span><span class="value">${value ?? '—'}</span>${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;
const fmtPct = (v) => (v === null || v === undefined ? '—' : Number(v).toFixed(Number(v) % 1 ? 1 : 0) + '%');

/* ---------- Router ---------- */
export async function analyticsPage(el, _p, query) {
  setCleanup(destroyCharts);
  if (isTeacher()) return teacherAnalytics(el, query.class);
  const classes = unwrap(await sb.from('class_members').select('class_id, classes(id, name)').eq('student_id', uid()));
  return renderStudent(el, { studentId: null, classId: query.class || '', classes: classes.map((c) => c.classes), self: true });
}

export async function studentAnalyticsPage(el, [sid], query) {
  setCleanup(destroyCharts);
  return renderStudent(el, { studentId: sid, classId: query.class || '', classes: [], self: false });
}

/* ---------- Analitik siswa ---------- */
async function renderStudent(el, { studentId, classId, classes, self }) {
  destroyCharts();
  const d = await rpc('student_analytics', { p_student: studentId, p_class: classId || null });
  const s = d.summary;
  const topics = d.topics || [];
  const weak = topics.filter((t) => t.pct < 60);
  const strong = topics.filter((t) => t.pct >= 80);
  const tl = d.timeline || [];
  let trend = null;
  if (tl.length >= 2) {
    const half = Math.ceil(tl.length / 2);
    const a = tl.slice(0, half).reduce((t, x) => t + +x.pct, 0) / half;
    const b = tl.slice(half).reduce((t, x) => t + +x.pct, 0) / (tl.length - half);
    trend = b - a;
  }

  el.innerHTML = `
    ${!self ? `<a href="${classId ? `#/analytics?class=${classId}` : '#/analytics'}" class="small">${icon('back', 'width=14 height=14')} Analitik kelas</a>` : ''}
    <div class="page-head" style="margin-top:${self ? 0 : 10}px">
      <div><h1>${self ? 'Perkembangan Belajar Saya' : 'Perkembangan: ' + esc(d.student_name)}</h1><p class="muted">Dianalisis dari hasil kuis dan tugas</p></div>
      ${self && classes.length ? `<select id="cls" style="width:auto"><option value="">Semua kelas</option>${classes.map((c) => `<option value="${c.id}" ${c.id === classId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>` : ''}
    </div>
    <div class="grid grid-4">
      ${stat('Rata-rata kuis', fmtPct(s.avg_quiz_pct), `${s.quizzes_taken} kuis dikerjakan`)}
      ${stat('Akurasi jawaban', fmtPct(s.accuracy), `${s.questions_answered} soal dijawab`)}
      ${stat('Tugas dikumpulkan', `${s.assignments_done}/${s.assignments_total}`, s.assignments_late ? `${s.assignments_late} terlambat` : 'tepat waktu')}
      ${stat('Rata-rata tugas', fmtPct(s.avg_assignment_pct), 'dari tugas yang dinilai')}
    </div>

    <div class="card" style="margin-top:16px">
      <div class="card-head"><h3>Tren nilai kuis</h3>
        ${trend !== null ? `<span class="badge ${trend >= 0 ? 'badge-good' : 'badge-bad'}">${trend >= 0 ? '▲ Naik' : '▼ Turun'} ${Math.abs(trend).toFixed(1)} poin</span>` : ''}
      </div>
      ${tl.length ? '<div class="chart-box"><canvas id="cTrend" role="img" aria-label="Grafik tren nilai kuis"></canvas></div>' : empty('chart', 'Belum ada kuis yang dikerjakan')}
    </div>

    <div class="grid grid-2" style="margin-top:16px;align-items:start">
      <div class="card">
        <h3>Penguasaan per topik</h3>
        ${topics.length ? `<div class="chart-box" style="height:${Math.max(180, topics.length * 38)}px"><canvas id="cTopic" role="img" aria-label="Grafik penguasaan topik"></canvas></div>` : empty('chart', 'Belum ada data')}
      </div>
      <div class="card">
        <h3>Rekomendasi belajar</h3>
        ${topics.length ? `
          ${weak.length ? `<p><b>📌 Perlu diperkuat:</b></p><div class="list">${weak.map((t) => `
            <div class="list-item"><div class="grow"><div class="title">${esc(t.topic)}</div><div class="meta">${esc(t.subject)} · ${t.correct}/${t.total} benar</div></div><div style="width:90px">${barInline(t.pct)}</div>${pctBadge(t.pct)}</div>`).join('')}</div>`
          : '<p>🎉 Tidak ada topik yang lemah. Pertahankan!</p>'}
          ${strong.length ? `<p style="margin-top:14px"><b>⭐ Sudah dikuasai:</b> ${strong.map((t) => esc(t.topic)).join(', ')}</p>` : ''}
          <p class="small muted" style="margin-top:14px">${weak.length ? 'Pelajari ulang materi pada topik di atas, lalu kerjakan kuis kembali untuk mengukur kemajuan.' : 'Coba tantang dirimu dengan soal tingkat sulit.'}</p>`
        : empty('chart', 'Kerjakan kuis untuk mendapat rekomendasi')}
        ${(d.difficulty || []).length ? `<h3 style="margin-top:18px">Akurasi per tingkat kesulitan</h3>
          <div class="list">${['mudah', 'sedang', 'sulit'].map((lv) => d.difficulty.find((x) => x.level === lv)).filter(Boolean).map((x) => `
            <div class="list-item"><div class="grow" style="text-transform:capitalize"><b>${x.level}</b> <span class="meta">(${x.total} soal)</span></div><div style="width:120px">${barInline(x.pct)}</div><b class="small" style="width:44px;text-align:right">${fmtPct(x.pct)}</b></div>`).join('')}</div>` : ''}
      </div>
    </div>

    ${tl.length ? `<div class="card" style="margin-top:16px"><h3>Riwayat kuis</h3><div class="table-wrap"><table>
      <thead><tr><th>Tanggal</th><th>Kuis</th><th class="num">Nilai</th></tr></thead>
      <tbody>${[...tl].reverse().map((t) => `<tr><td class="small muted nowrap">${fmtDate(t.date)}</td><td>${esc(t.title)}</td><td class="num">${pctBadge(t.pct)}</td></tr>`).join('')}</tbody>
    </table></div></div>` : ''}`;

  el.querySelector('#cls')?.addEventListener('change', (e) => navigate('/analytics' + (e.target.value ? '?class=' + e.target.value : '')));
  if (tl.length) lineChart(el.querySelector('#cTrend'), tl.map((t) => fmtDate(t.date)), tl.map((t) => +t.pct), tl.map((t) => t.title));
  if (topics.length) {
    const sorted = [...topics].sort((a, b) => b.pct - a.pct);
    barChart(el.querySelector('#cTopic'), sorted.map((t) => t.topic), sorted.map((t) => +t.pct), true, sorted.map((t) => `${t.correct}/${t.total} benar`));
  }
}

/* ---------- Analitik kelas (guru) ---------- */
async function teacherAnalytics(el, classId) {
  destroyCharts();
  const classes = unwrap(await sb.from('classes').select('id, name').eq('teacher_id', uid()).order('created_at'));
  if (!classes.length) { el.innerHTML = `<h1>Analitik</h1><div class="card">${empty('chart', 'Buat kelas terlebih dahulu', '<a class="btn" href="#/classes">Ke halaman kelas</a>')}</div>`; return; }
  const cid = classes.some((c) => c.id === classId) ? classId : classes[0].id;
  const d = await rpc('class_analytics', { p_class: cid });
  const s = d.summary;
  let sortKey = 'full_name', sortDir = 1;

  el.innerHTML = `
    <div class="page-head">
      <div><h1>Analisis Perkembangan Kelas</h1><p class="muted">Pantau capaian siswa dan temukan materi yang perlu diperkuat</p></div>
      <select id="cls" style="width:auto">${classes.map((c) => `<option value="${c.id}" ${c.id === cid ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
    </div>
    <div class="grid grid-4">
      ${stat('Siswa', s.students)}
      ${stat('Rata-rata kuis', fmtPct(s.avg_quiz_pct), `${s.attempts} percobaan · ${s.quizzes} kuis`)}
      ${stat('Pengumpulan tugas', fmtPct(s.submission_rate), `${s.assignments} tugas`)}
      ${stat('Belum dinilai', s.ungraded, 'jawaban tugas')}
    </div>
    <div class="grid grid-2" style="margin-top:16px;align-items:start">
      <div class="card"><h3>Rata-rata nilai per kuis</h3>
        ${d.quizzes.some((q) => q.attempts) ? '<div class="chart-box"><canvas id="cQuiz" role="img" aria-label="Rata-rata nilai per kuis"></canvas></div>' : empty('chart', 'Belum ada hasil kuis')}</div>
      <div class="card"><h3>Penguasaan topik (kelas)</h3>
        ${d.topics.length ? `<div class="chart-box" style="height:${Math.max(200, d.topics.length * 36)}px"><canvas id="cTopic" role="img" aria-label="Penguasaan topik kelas"></canvas></div>` : empty('chart', 'Belum ada data')}</div>
    </div>
    <div class="card" style="margin-top:16px">
      <div class="card-head"><h3>Daftar siswa</h3>
        <div class="row"><span class="small muted">⚠️ = perlu perhatian (rata-rata &lt; 60% atau jarang mengumpulkan)</span><button class="btn btn-ghost btn-sm" id="csv">${icon('download')} CSV</button></div></div>
      <div class="table-wrap" id="stTable"></div>
    </div>
    <div class="card" style="margin-top:16px">
      <h3>10 soal tersulit</h3>
      ${d.hardest.length ? `<div class="table-wrap"><table><thead><tr><th>Soal</th><th>Topik</th><th class="num">Dijawab</th><th class="num">Benar</th></tr></thead><tbody>
        ${d.hardest.map((h) => `<tr><td>${esc(h.question_text.length > 120 ? h.question_text.slice(0, 120) + '…' : h.question_text)}</td><td><span class="badge">${esc(h.topic)}</span></td><td class="num">${h.total}</td><td class="num">${pctBadge(h.pct)}</td></tr>`).join('')}
      </tbody></table></div>` : empty('chart', 'Belum ada data')}
    </div>`;

  const rows = d.students.map((st) => ({
    ...st,
    risk: (st.avg_quiz_pct !== null && st.avg_quiz_pct < 60) || (s.assignments > 0 && st.submitted / s.assignments < 0.5),
  }));
  const drawTable = () => {
    const sorted = [...rows].sort((a, b) => {
      const x = a[sortKey], y = b[sortKey];
      if (x === null || x === undefined) return 1; if (y === null || y === undefined) return -1;
      return (typeof x === 'string' ? x.localeCompare(y) : x - y) * sortDir;
    });
    const th = (k, l, cls = '') => `<th class="sortable ${cls}" data-k="${k}">${l}${sortKey === k ? (sortDir > 0 ? ' ▲' : ' ▼') : ''}</th>`;
    el.querySelector('#stTable').innerHTML = rows.length ? `<table>
      <thead><tr>${th('full_name', 'Nama')}${th('avg_quiz_pct', 'Rata-rata kuis', 'num')}${th('attempts', 'Percobaan', 'num')}${th('submitted', 'Tugas', 'num')}${th('avg_assignment_pct', 'Nilai tugas', 'num')}${th('last_activity', 'Aktivitas terakhir')}<th></th></tr></thead>
      <tbody>${sorted.map((r) => `<tr>
        <td><b>${r.risk ? '⚠️ ' : ''}${esc(r.full_name)}</b></td>
        <td class="num">${pctBadge(r.avg_quiz_pct)}</td><td class="num">${r.attempts}</td>
        <td class="num">${r.submitted}/${s.assignments}</td><td class="num">${pctBadge(r.avg_assignment_pct)}</td>
        <td class="small muted">${timeAgo(r.last_activity)}</td>
        <td><a class="btn btn-ghost btn-sm" href="#/analytics/student/${r.id}?class=${cid}">Detail</a></td></tr>`).join('')}</tbody></table>`
      : empty('users', 'Belum ada siswa');
    el.querySelectorAll('#stTable th.sortable').forEach((t) => t.addEventListener('click', () => {
      if (sortKey === t.dataset.k) sortDir *= -1; else { sortKey = t.dataset.k; sortDir = t.dataset.k === 'full_name' ? 1 : -1; }
      drawTable();
    }));
  };
  drawTable();

  el.querySelector('#cls').addEventListener('change', (e) => navigate('/analytics?class=' + e.target.value));
  el.querySelector('#csv').addEventListener('click', () => downloadCSV(`analitik-${classes.find((c) => c.id === cid).name}.csv`, [
    ['Nama', 'Rata-rata kuis (%)', 'Percobaan', 'Tugas dikumpulkan', 'Total tugas', 'Rata-rata tugas (%)', 'Perlu perhatian'],
    ...rows.map((r) => [r.full_name, r.avg_quiz_pct ?? '', r.attempts, r.submitted, s.assignments, r.avg_assignment_pct ?? '', r.risk ? 'Ya' : '']),
  ]));
  const qd = d.quizzes.filter((q) => q.attempts);
  if (qd.length) barChart(el.querySelector('#cQuiz'), qd.map((q) => q.title.length > 18 ? q.title.slice(0, 17) + '…' : q.title), qd.map((q) => +q.avg_pct), false, qd.map((q) => `${q.participants} peserta · min ${q.min_pct}% · maks ${q.max_pct}%`));
  if (d.topics.length) {
    const t = [...d.topics].sort((a, b) => b.pct - a.pct);
    barChart(el.querySelector('#cTopic'), t.map((x) => x.topic), t.map((x) => +x.pct), true, t.map((x) => `${x.total} jawaban`));
  }
}
