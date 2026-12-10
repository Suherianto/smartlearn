import { api, state, isTeacher } from '../api.js';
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
  const d = await api('dashboard_teacher');
  const students = d.classes.reduce((a, c) => a + c.students, 0);
  el.innerHTML = `
    <div class="page-head">
      <div><h1>${greet()}, ${esc(state.profile.full_name.split(' ')[0])} 👋</h1><p class="muted">Ringkasan aktivitas mengajar Anda</p></div>
      <div class="row"><a class="btn btn-ghost" href="#/bank">${icon('bank')} Bank Soal</a><a class="btn" href="#/classes">${icon('plus')} Kelas</a></div>
    </div>
    <div class="grid grid-4">
      ${stat('Kelas', d.classes.length)}
      ${stat('Total siswa', students)}
      ${stat('Soal di bank', d.question_count)}
      ${stat('Perlu dinilai', d.pending.length, d.pending.length ? 'tugas menunggu' : 'semua beres ✨')}
    </div>
    <div class="grid grid-2" style="margin-top:16px">
      <div class="card">
        <div class="card-head"><h3>Tugas menunggu penilaian</h3></div>
        ${d.pending.length ? `<div class="list">${d.pending.map((s) => `
          <div class="list-item">
            <div class="li-icon">${icon('task')}</div>
            <div class="grow">
              <a class="title" href="#/assignment/${s.assignment_id}">${esc(s.assignment_title)}</a>
              <div class="meta">${esc(s.student_name)} · ${esc(s.class_name)} · ${timeAgo(s.submitted_at)} ${s.is_late ? '<span class="badge badge-warn">Terlambat</span>' : ''}</div>
            </div>
          </div>`).join('')}</div>` : empty('check', 'Tidak ada tugas yang menunggu')}
      </div>
      <div class="card">
        <div class="card-head"><h3>Kuis terbaru</h3></div>
        ${d.quizzes.length ? `<div class="list">${d.quizzes.map((q) => `
          <div class="list-item">
            <div class="li-icon">${icon('quiz')}</div>
            <div class="grow"><a class="title" href="#/quiz/${q.id}/edit">${esc(q.title)}</a><div class="meta">${esc(q.class_name)}</div></div>
            ${q.is_published ? '<span class="badge badge-good">Terbit</span>' : '<span class="badge">Draf</span>'}
            <a class="btn btn-ghost btn-sm" href="#/quiz/${q.id}/results">Hasil</a>
          </div>`).join('')}</div>` : empty('quiz', 'Belum ada kuis')}
      </div>
    </div>
    <div class="card" style="margin-top:16px">
      <div class="card-head"><h3>Kelas Anda</h3><a href="#/classes" class="small">Lihat semua →</a></div>
      ${d.classes.length ? `<div class="list">${d.classes.map((c) => `
        <div class="list-item"><div class="li-icon">${icon('class')}</div>
          <div class="grow"><a class="title" href="#/class/${c.id}">${esc(c.name)}</a><div class="meta">${c.students} siswa</div></div>
          <a class="btn btn-ghost btn-sm" href="#/analytics?class=${c.id}">${icon('chart')} Analitik</a>
        </div>`).join('')}</div>` : empty('class', 'Belum ada kelas', '<a class="btn" href="#/classes">Buat kelas pertama</a>')}
    </div>`;
}

async function studentDash(el) {
  const d = await api('dashboard_student');
  el.innerHTML = `
    <div class="page-head">
      <div><h1>${greet()}, ${esc(state.profile.full_name.split(' ')[0])} 👋</h1><p class="muted">Ayo lanjutkan belajarmu hari ini</p></div>
      <a class="btn" href="#/classes">${icon('plus')} Gabung Kelas</a>
    </div>
    <div class="grid grid-4">
      ${stat('Kelas diikuti', d.classes_count)}
      ${stat('Tugas belum dikumpulkan', d.todo.length)}
      ${stat('Kuis dikerjakan', d.quizzes_taken)}
      ${stat('Rata-rata nilai kuis', d.avg !== null ? d.avg + '%' : '—')}
    </div>
    <div class="grid grid-2" style="margin-top:16px">
      <div class="card">
        <div class="card-head"><h3>Tugas yang harus dikerjakan</h3></div>
        ${d.todo.length ? `<div class="list">${d.todo.slice(0, 8).map((a) => `
          <div class="list-item"><div class="li-icon">${icon('task')}</div>
            <div class="grow"><a class="title" href="#/assignment/${a.id}">${esc(a.title)}</a><div class="meta">${esc(a.class_name)}</div></div>
            ${dueLabel(a.due_at)}
          </div>`).join('')}</div>` : empty('check', 'Semua tugas sudah dikumpulkan 🎉')}
      </div>
      <div class="card">
        <div class="card-head"><h3>Kuis tersedia</h3></div>
        ${d.quizzes.length ? `<div class="list">${d.quizzes.slice(0, 8).map((q) => `
          <div class="list-item"><div class="li-icon">${icon('quiz')}</div>
            <div class="grow"><a class="title" href="#/quiz/${q.id}">${esc(q.title)}</a><div class="meta">${esc(q.class_name)}${q.closes_at ? ' · ditutup ' + fmtDateTime(q.closes_at) : ''}</div></div>
            <a class="btn btn-sm" href="#/quiz/${q.id}">${icon('play')} Mulai</a>
          </div>`).join('')}</div>` : empty('quiz', 'Tidak ada kuis yang tersedia')}
      </div>
    </div>
    <div class="card" style="margin-top:16px">
      <div class="card-head"><h3>Nilai kuis terbaru</h3><a href="#/analytics" class="small">Lihat perkembangan →</a></div>
      ${d.recent.length ? `<div class="list">${d.recent.map((a) => `
        <div class="list-item">
          <div class="grow"><a class="title" href="#/attempt/${a.id}">${esc(a.quiz_title)}</a><div class="meta">${timeAgo(a.submitted_at)}</div></div>
          ${pctBadge(a.percentage)}
        </div>`).join('')}</div>` : empty('chart', 'Belum ada nilai')}
    </div>`;
}
