import { api, uploadFile, openFile } from '../api.js';
import { esc, icon, md, fmtDateTime, dueLabel, modal, toast, showError, initials, downloadCSV, empty } from '../ui.js';
import { assignmentForm } from './class-detail.js';

export async function assignmentPage(el, [id]) {
  const a = await api('assignment_get', { id });
  const own = a.is_owner;

  el.innerHTML = `
    <a href="#/class/${a.class_id}?tab=assignments" class="small">${icon('back', 'width=14 height=14')} ${esc(a.class_name)}</a>
    <div class="page-head" style="margin-top:10px">
      <div><h1>${esc(a.title)}</h1>
        <div class="row small muted">${dueLabel(a.due_at)} <span>Tenggat: ${fmtDateTime(a.due_at)}</span> <span>· Nilai maks: <b>${Number(a.max_score)}</b></span></div>
      </div>
      ${own ? `<button class="btn btn-ghost btn-sm" id="edit">${icon('edit')} Edit</button>` : ''}
    </div>
    <div class="card">
      <h3>Instruksi</h3>
      <div class="prose">${a.description ? md(a.description) : '<p class="muted">Tidak ada instruksi tambahan.</p>'}</div>
      ${a.file_id ? `<button class="btn btn-ghost" id="file">${icon('download')} ${esc(a.file_name || 'Lampiran')}</button>` : ''}
    </div>
    <div id="part" style="margin-top:16px"></div>`;

  el.querySelector('#file')?.addEventListener('click', () => openFile(a.file_id));
  el.querySelector('#edit')?.addEventListener('click', async () => { if (await assignmentForm(a.class_id, a)) assignmentPage(el, [id]); });

  const part = el.querySelector('#part');
  if (own) teacherView(part, a); else studentView(part, a, el, id);
}

function studentView(part, a, el, id) {
  const sub = a.my_submission;
  const graded = sub && sub.score !== null;
  const render = (editing) => {
    if (sub && !editing) {
      part.innerHTML = `
        <div class="card">
          <div class="card-head"><h3>Jawaban Anda</h3>
            <div class="row">${sub.is_late ? '<span class="badge badge-warn">Terlambat</span>' : ''}<span class="badge badge-primary">Dikumpulkan ${fmtDateTime(sub.submitted_at)}</span></div>
          </div>
          <div class="prose">${sub.content ? md(sub.content) : '<p class="muted">(tanpa teks)</p>'}</div>
          ${sub.file_id ? `<button class="btn btn-ghost" id="myFile">${icon('clip')} ${esc(sub.file_name)}</button>` : ''}
          ${graded ? `
            <div class="card" style="margin-top:16px;background:var(--good-soft);border-color:transparent;box-shadow:none">
              <div class="stat"><span class="label">Nilai</span><span class="value">${Number(sub.score)} <span class="muted" style="font-size:1rem">/ ${Number(a.max_score)}</span></span></div>
              ${sub.feedback ? `<div style="margin-top:8px"><b>Umpan balik guru:</b><div class="prose">${md(sub.feedback)}</div></div>` : ''}
            </div>` : `<div class="row" style="margin-top:14px"><span class="muted small">Menunggu penilaian guru.</span><span class="spacer"></span><button class="btn btn-ghost btn-sm" id="editSub">${icon('edit')} Ubah jawaban</button></div>`}
        </div>`;
      part.querySelector('#myFile')?.addEventListener('click', () => openFile(sub.file_id));
      part.querySelector('#editSub')?.addEventListener('click', () => render(true));
      return;
    }
    part.innerHTML = `
      <form class="card" id="subForm">
        <h3>${sub ? 'Ubah jawaban' : 'Kumpulkan tugas'}</h3>
        <div class="field"><label>Jawaban</label><textarea name="content" style="min-height:180px" placeholder="Tulis jawaban Anda di sini...">${esc(sub?.content)}</textarea></div>
        <div class="field"><label>Unggah file (opsional)</label><input type="file" name="file">${sub?.file_name ? `<div class="help">File saat ini: ${esc(sub.file_name)}</div>` : ''}</div>
        <div class="row"><button class="btn" type="submit">${icon('upload')} Kumpulkan</button>${sub ? '<button class="btn btn-ghost" type="button" id="cancel">Batal</button>' : ''}</div>
      </form>`;
    part.querySelector('#cancel')?.addEventListener('click', () => render(false));
    part.querySelector('#subForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target; const btn = f.querySelector('[type=submit]');
      const content = f.content.value.trim(); const file = f.file.files[0];
      if (!content && !file && !sub?.file_id) return toast('Isi jawaban atau unggah file terlebih dahulu', 'error');
      btn.disabled = true;
      try {
        const up = file ? await uploadFile(file) : null;
        await api('submission_save', { assignment_id: a.id, content, file_id: up?.id });
        toast('Tugas berhasil dikumpulkan ✅', 'success');
        assignmentPage(el, [id]);
      } catch (err) { showError(err); btn.disabled = false; }
    });
  };
  render(false);
}

function teacherView(part, a) {
  const rows = [...a.students].sort((x, y) => (!!y.submission - !!x.submission) || x.full_name.localeCompare(y.full_name));
  const subs = rows.filter((r) => r.submission).map((r) => r.submission);
  const graded = subs.filter((s) => s.score !== null);
  const avg = graded.length ? graded.reduce((t, s) => t + Number(s.score), 0) / graded.length : null;

  part.innerHTML = `
    <div class="grid grid-4" style="margin-bottom:16px">
      <div class="card stat"><span class="label">Terkumpul</span><span class="value">${subs.length}/${rows.length}</span></div>
      <div class="card stat"><span class="label">Sudah dinilai</span><span class="value">${graded.length}</span></div>
      <div class="card stat"><span class="label">Terlambat</span><span class="value">${subs.filter((s) => s.is_late).length}</span></div>
      <div class="card stat"><span class="label">Rata-rata nilai</span><span class="value">${avg !== null ? avg.toFixed(1) : '—'}</span></div>
    </div>
    <div class="card">
      <div class="card-head"><h3>Jawaban Siswa</h3><button class="btn btn-ghost btn-sm" id="csv">${icon('download')} Ekspor CSV</button></div>
      ${rows.length ? `<div class="list">${rows.map((r) => `
        <div class="list-item">
          <div class="avatar">${esc(initials(r.full_name))}</div>
          <div class="grow">
            <div class="title">${esc(r.full_name)}</div>
            <div class="meta">${r.submission ? `Dikumpulkan ${fmtDateTime(r.submission.submitted_at)} ${r.submission.is_late ? '<span class="badge badge-warn">Terlambat</span>' : ''}` : '<span class="badge badge-bad">Belum mengumpulkan</span>'}</div>
          </div>
          ${r.submission ? `${r.submission.score !== null ? `<span class="badge badge-good">${Number(r.submission.score)}/${Number(a.max_score)}</span>` : '<span class="badge badge-warn">Belum dinilai</span>'}
            <button class="btn btn-sm" data-grade="${r.submission.id}">${r.submission.score !== null ? 'Ubah nilai' : 'Nilai'}</button>` : ''}
        </div>`).join('')}</div>` : empty('users', 'Belum ada siswa di kelas ini')}
    </div>`;

  part.querySelector('#csv').addEventListener('click', () => downloadCSV(`nilai-${a.title}.csv`, [
    ['Nama', 'Status', 'Waktu kumpul', 'Terlambat', 'Nilai', 'Nilai maks', 'Umpan balik'],
    ...rows.map((r) => [r.full_name, r.submission ? 'Terkumpul' : 'Belum', r.submission ? fmtDateTime(r.submission.submitted_at) : '', r.submission?.is_late ? 'Ya' : '', r.submission?.score ?? '', a.max_score, r.submission?.feedback ?? '']),
  ]));

  part.querySelectorAll('[data-grade]').forEach((b) => b.addEventListener('click', async () => {
    const r = rows.find((x) => String(x.submission?.id) === b.dataset.grade);
    const s = r.submission;
    const ok = await modal({
      title: `Nilai — ${r.full_name}`, wide: true,
      body: `
        <div class="card" style="box-shadow:none;background:var(--surface-2);border:0;margin-bottom:16px">
          <div class="prose">${s.content ? md(s.content) : '<p class="muted">(tanpa teks)</p>'}</div>
          ${s.file_id ? `<button type="button" class="btn btn-ghost btn-sm" id="sf">${icon('clip')} ${esc(s.file_name)}</button>` : ''}
        </div>
        <div class="field"><label>Nilai (0–${Number(a.max_score)})</label><input name="score" type="number" min="0" max="${Number(a.max_score)}" step="any" required value="${s.score ?? ''}"></div>
        <div class="field"><label>Umpan balik</label><textarea name="feedback" placeholder="Komentar untuk siswa">${esc(s.feedback)}</textarea></div>`,
      onMount: (f) => f.querySelector('#sf')?.addEventListener('click', () => openFile(s.file_id)),
      onSubmit: async (f) => { await api('submission_grade', { id: s.id, score: Number(f.score.value), feedback: f.feedback.value.trim() }); return true; },
    });
    if (ok) { toast('Nilai disimpan', 'success'); assignmentPage(part.parentElement, [a.id]); }
  }));
}
