import { api, uploadFile } from '../api.js';
import { esc, icon, empty, modal, toast, confirmDialog, fmtDateTime, dueLabel, pctBadge, timeAgo, bannerFor, toLocalInput, fromLocalInput, initials, showError } from '../ui.js';
import { navigate } from '../app.js';
import { classForm } from './classes.js';

export async function classDetailPage(el, [id], query) {
  const cls = await api('class_get', { id });
  const own = cls.is_owner;
  const tabs = [['materials', 'Materi'], ['assignments', 'Tugas'], ['quizzes', 'Kuis']];
  if (own) tabs.push(['members', 'Anggota']);
  let tab = tabs.some((t) => t[0] === query.tab) ? query.tab : 'materials';

  el.innerHTML = `
    <a href="#/classes" class="small">${icon('back', 'width=14 height=14')} Semua kelas</a>
    <div class="card" style="margin:10px 0 18px;padding:0;overflow:hidden">
      <div style="background:${bannerFor(cls.id)};color:#fff;padding:24px 22px">
        <div class="small" style="opacity:.9;font-weight:700">${esc(cls.subject || 'Kelas')}</div>
        <h1 style="color:#fff;margin:4px 0">${esc(cls.name)}</h1>
        <div style="opacity:.9">${esc(cls.description || '')}</div>
      </div>
      <div class="row" style="padding:14px 22px">
        <span class="muted small">${icon('user', 'width=15 height=15')} ${esc(cls.teacher_name)}</span>
        <span class="spacer"></span>
        ${own ? `
          <span class="small muted">Kode kelas:</span><span class="copy-code">${esc(cls.join_code)}</span>
          <button class="icon-btn" id="copyCode" title="Salin kode">${icon('copy')}</button>
          <a class="btn btn-ghost btn-sm" href="#/analytics?class=${cls.id}">${icon('chart')} Analitik</a>
          <button class="btn btn-ghost btn-sm" id="editClass">${icon('edit')} Edit</button>
          <button class="btn btn-ghost btn-sm" id="delClass" title="Hapus kelas">${icon('trash')}</button>`
        : `<button class="btn btn-ghost btn-sm" id="leaveClass">Keluar kelas</button>`}
      </div>
    </div>
    <div class="tabs">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? 'active' : ''}">${l}</button>`).join('')}</div>
    <div id="tabBody"></div>`;

  const body = el.querySelector('#tabBody');
  const show = async (t) => {
    tab = t;
    el.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
    history.replaceState(null, '', `#/class/${id}?tab=${t}`);
    body.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
    try {
      await ({ materials: materialsTab, assignments: assignmentsTab, quizzes: quizzesTab, members: membersTab })[t](body, cls, own);
    } catch (e) { showError(e); body.innerHTML = `<div class="card">${esc(e.message)}</div>`; }
  };
  el.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => show(b.dataset.tab)));
  el.querySelector('#copyCode')?.addEventListener('click', () => { navigator.clipboard?.writeText(cls.join_code); toast('Kode kelas disalin', 'success'); });
  el.querySelector('#editClass')?.addEventListener('click', () => classForm(cls));
  el.querySelector('#delClass')?.addEventListener('click', async () => {
    if (!(await confirmDialog(`Hapus kelas "${cls.name}" beserta seluruh materi, tugas, dan kuisnya? Tindakan ini tidak dapat dibatalkan.`))) return;
    await api('class_delete', { id });
    toast('Kelas dihapus'); navigate('/classes');
  });
  el.querySelector('#leaveClass')?.addEventListener('click', async () => {
    if (!(await confirmDialog('Keluar dari kelas ini?', 'Keluar'))) return;
    await api('class_leave', { id });
    toast('Anda telah keluar dari kelas'); navigate('/classes');
  });
  show(tab);
}

/* ------------------------------ MATERI ------------------------------ */
async function materialsTab(body, cls, own) {
  const items = await api('materials_list', { class_id: cls.id });
  body.innerHTML = `
    <div class="card">
      <div class="card-head"><h3>Materi Pembelajaran</h3>${own ? `<button class="btn btn-sm" id="add">${icon('plus')} Tambah Materi</button>` : ''}</div>
      ${items.length ? `<div class="list">${items.map((m, i) => `
        <div class="list-item">
          <div class="li-icon">${icon('doc')}</div>
          <div class="grow">
            <a class="title" href="#/material/${m.id}">${i + 1}. ${esc(m.title)}</a>
            <div class="meta">${timeAgo(m.created_at)} ${m.file_name ? '· 📎 ' + esc(m.file_name) : ''} ${m.link_url ? '· 🔗 tautan' : ''}</div>
          </div>
          ${own && !m.is_published ? '<span class="badge">Draf</span>' : ''}
          ${own ? `<button class="icon-btn" data-edit="${m.id}" title="Edit">${icon('edit')}</button><button class="icon-btn" data-del="${m.id}" title="Hapus">${icon('trash')}</button>` : ''}
        </div>`).join('')}</div>` : empty('doc', 'Belum ada materi')}
    </div>`;
  const reload = () => materialsTab(body, cls, own);
  body.querySelector('#add')?.addEventListener('click', async () => { if (await materialForm(cls.id)) reload(); });
  body.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', async () => {
    const m = await api('material_get', { id: b.dataset.edit });
    if (await materialForm(cls.id, m)) reload();
  }));
  body.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmDialog('Hapus materi ini?'))) return;
    await api('material_delete', { id: b.dataset.del });
    toast('Materi dihapus'); reload();
  }));
}

export function materialForm(classId, m = null) {
  m = m || { is_published: 1 };
  return modal({
    title: m.id ? 'Edit Materi' : 'Tambah Materi', wide: true,
    body: `
      <div class="field"><label>Judul</label><input name="title" type="text" required maxlength="200" value="${esc(m.title)}"></div>
      <div class="field"><label>Isi materi</label><textarea name="content" style="min-height:220px" placeholder="Tulis materi di sini. Mendukung format Markdown: **tebal**, *miring*, # Judul, - daftar, [tautan](https://...), ![gambar](https://...)">${esc(m.content)}</textarea></div>
      <div class="field"><label>Tautan video / sumber (opsional)</label><input name="link_url" type="url" value="${esc(m.link_url)}" placeholder="https://youtube.com/watch?v=..."><div class="help">Tautan YouTube akan otomatis ditampilkan sebagai video</div></div>
      <div class="field"><label>Lampiran (opsional)</label><input name="file" type="file">${m.file_name ? `<div class="help">File saat ini: ${esc(m.file_name)} (pilih file baru untuk mengganti)</div>` : '<div class="help">PDF, PPT, DOC, gambar, dll.</div>'}</div>
      <label class="check"><input type="checkbox" name="is_published" ${m.is_published ? 'checked' : ''}> Terbitkan (terlihat oleh siswa)</label>`,
    onSubmit: async (f) => {
      const file = f.file.files[0];
      const up = file ? await uploadFile(file) : null;
      await api('material_save', {
        id: m.id, class_id: classId, title: f.title.value.trim(), content: f.content.value,
        link_url: f.link_url.value.trim(), is_published: f.is_published.checked, file_id: up?.id,
      });
      toast('Materi disimpan', 'success');
      return true;
    },
  });
}

/* ------------------------------ TUGAS ------------------------------ */
async function assignmentsTab(body, cls, own) {
  const { items, members } = await api('assignments_list', { class_id: cls.id });
  body.innerHTML = `
    <div class="card">
      <div class="card-head"><h3>Tugas</h3>${own ? `<button class="btn btn-sm" id="add">${icon('plus')} Buat Tugas</button>` : ''}</div>
      ${items.length ? `<div class="list">${items.map((a) => {
        const status = own
          ? `<span class="badge badge-primary">${a.submitted}/${members} terkumpul</span>${a.ungraded ? ' <span class="badge badge-warn">Perlu dinilai</span>' : ''}`
          : a.submission_id ? (a.score !== null ? `<span class="badge badge-good">Nilai ${Number(a.score)}/${Number(a.max_score)}</span>` : '<span class="badge badge-primary">Terkumpul</span>') : dueLabel(a.due_at);
        return `
        <div class="list-item">
          <div class="li-icon">${icon('task')}</div>
          <div class="grow">
            <a class="title" href="#/assignment/${a.id}">${esc(a.title)}</a>
            <div class="meta">Tenggat: ${a.due_at ? fmtDateTime(a.due_at) : 'tidak ada'} · Nilai maks ${Number(a.max_score)}</div>
          </div>
          ${own && !a.is_published ? '<span class="badge">Draf</span>' : ''}
          <div class="row" style="justify-content:flex-end">${status}</div>
          ${own ? `<button class="icon-btn" data-edit="${a.id}" title="Edit">${icon('edit')}</button><button class="icon-btn" data-del="${a.id}" title="Hapus">${icon('trash')}</button>` : ''}
        </div>`;
      }).join('')}</div>` : empty('task', 'Belum ada tugas')}
    </div>`;
  const reload = () => assignmentsTab(body, cls, own);
  body.querySelector('#add')?.addEventListener('click', async () => { if (await assignmentForm(cls.id)) reload(); });
  body.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', async () => {
    const a = await api('assignment_get', { id: b.dataset.edit });
    if (await assignmentForm(cls.id, a)) reload();
  }));
  body.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmDialog('Hapus tugas ini beserta semua jawaban siswa?'))) return;
    await api('assignment_delete', { id: b.dataset.del });
    toast('Tugas dihapus'); reload();
  }));
}

export function assignmentForm(classId, a = null) {
  a = a || { is_published: 1, max_score: 100 };
  return modal({
    title: a.id ? 'Edit Tugas' : 'Buat Tugas', wide: true,
    body: `
      <div class="field"><label>Judul tugas</label><input name="title" type="text" required maxlength="200" value="${esc(a.title)}"></div>
      <div class="field"><label>Instruksi</label><textarea name="description" style="min-height:160px" placeholder="Jelaskan apa yang harus dikerjakan siswa (mendukung Markdown)">${esc(a.description)}</textarea></div>
      <div class="grid grid-2">
        <div class="field"><label>Tenggat waktu</label><input name="due_at" type="datetime-local" value="${toLocalInput(a.due_at)}"></div>
        <div class="field"><label>Nilai maksimal</label><input name="max_score" type="number" min="1" step="any" required value="${Number(a.max_score)}"></div>
      </div>
      <div class="field"><label>Lampiran soal (opsional)</label><input name="file" type="file">${a.file_name ? `<div class="help">File saat ini: ${esc(a.file_name)}</div>` : ''}</div>
      <label class="check"><input type="checkbox" name="is_published" ${a.is_published ? 'checked' : ''}> Terbitkan (terlihat oleh siswa)</label>`,
    onSubmit: async (f) => {
      const file = f.file.files[0];
      const up = file ? await uploadFile(file) : null;
      await api('assignment_save', {
        id: a.id, class_id: classId, title: f.title.value.trim(), description: f.description.value,
        due_at: fromLocalInput(f.due_at.value), max_score: Number(f.max_score.value), is_published: f.is_published.checked, file_id: up?.id,
      });
      toast('Tugas disimpan', 'success');
      return true;
    },
  });
}

/* ------------------------------ KUIS ------------------------------ */
async function quizzesTab(body, cls, own) {
  const quizzes = await api('quizzes_list', { class_id: cls.id });
  body.innerHTML = `
    <div class="card">
      <div class="card-head"><h3>Kuis Interaktif</h3>${own ? `<button class="btn btn-sm" id="add">${icon('plus')} Buat Kuis</button>` : ''}</div>
      ${quizzes.length ? `<div class="list">${quizzes.map((q) => {
        const info = [
          own ? `${q.question_count} soal` : null,
          q.time_limit_minutes ? `${q.time_limit_minutes} menit` : 'Tanpa batas waktu',
          q.max_attempts ? `${q.max_attempts}× percobaan` : 'Percobaan tak terbatas',
          q.closes_at ? `ditutup ${fmtDateTime(q.closes_at)}` : null,
        ].filter(Boolean).join(' · ');
        return `
        <div class="list-item">
          <div class="li-icon">${icon('quiz')}</div>
          <div class="grow">
            <a class="title" href="#/quiz/${q.id}${own ? '/edit' : ''}">${esc(q.title)}</a>
            <div class="meta">${info}</div>
          </div>
          ${own ? `${q.is_published ? '<span class="badge badge-good">Terbit</span>' : '<span class="badge">Draf</span>'}
                   <a class="btn btn-ghost btn-sm" href="#/quiz/${q.id}/results">Hasil</a>
                   <a class="btn btn-ghost btn-sm" href="#/quiz/${q.id}/edit">${icon('edit')}</a>`
                : `${q.my_best != null ? pctBadge(q.my_best) : ''} <a class="btn btn-sm" href="#/quiz/${q.id}">${q.my_attempts ? 'Lihat' : 'Mulai'}</a>`}
        </div>`;
      }).join('')}</div>` : empty('quiz', own ? 'Belum ada kuis. Buat kuis dari bank soal Anda.' : 'Belum ada kuis')}
    </div>`;
  body.querySelector('#add')?.addEventListener('click', async () => {
    const q = await modal({
      title: 'Buat Kuis', submitText: 'Lanjut pilih soal',
      body: `<div class="field"><label>Judul kuis</label><input name="title" type="text" required maxlength="200" placeholder="mis. Ulangan Harian Bab 1"></div>`,
      onSubmit: (f) => api('quiz_create', { class_id: cls.id, title: f.title.value.trim() }),
    });
    if (q) navigate(`/quiz/${q.id}/edit`);
  });
}

/* ------------------------------ ANGGOTA ------------------------------ */
async function membersTab(body, cls) {
  const members = await api('members_list', { class_id: cls.id });
  body.innerHTML = `
    <div class="card">
      <div class="card-head"><h3>Siswa (${members.length})</h3><span class="small muted">Bagikan kode <span class="copy-code">${esc(cls.join_code)}</span> agar siswa bergabung</span></div>
      ${members.length ? `<div class="list">${members.map((m) => `
        <div class="list-item">
          <div class="avatar">${esc(initials(m.full_name))}</div>
          <div class="grow"><div class="title">${esc(m.full_name)}</div><div class="meta">${esc(m.email)} · bergabung ${timeAgo(m.joined_at)}</div></div>
          <a class="btn btn-ghost btn-sm" href="#/analytics/student/${m.student_id}?class=${cls.id}">${icon('chart')} Perkembangan</a>
          <button class="btn btn-ghost btn-sm" data-reset="${m.student_id}" data-name="${esc(m.full_name)}" title="Atur ulang kata sandi">Reset sandi</button>
          <button class="icon-btn" data-del="${m.student_id}" title="Keluarkan">${icon('trash')}</button>
        </div>`).join('')}</div>` : empty('users', 'Belum ada siswa yang bergabung')}
    </div>`;
  body.querySelectorAll('[data-reset]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmDialog(`Atur ulang kata sandi ${b.dataset.name}? Kata sandi lama tidak berlaku lagi.`, 'Reset'))) return;
    const r = await api('member_reset_password', { class_id: cls.id, student_id: b.dataset.reset });
    await modal({ title: 'Kata sandi baru', hideSubmit: true, cancelText: 'Tutup',
      body: `<p>Berikan kata sandi sementara ini kepada <b>${esc(b.dataset.name)}</b>:</p><p class="copy-code" style="text-align:center;font-size:1.4rem">${esc(r.password)}</p><p class="small muted">Minta siswa menggantinya di menu Profil setelah masuk.</p>` });
  }));
  body.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmDialog('Keluarkan siswa ini dari kelas?', 'Keluarkan'))) return;
    await api('member_remove', { class_id: cls.id, student_id: b.dataset.del });
    toast('Siswa dikeluarkan'); membersTab(body, cls);
  }));
}
