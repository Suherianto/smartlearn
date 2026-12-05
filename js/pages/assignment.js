import { sb, unwrap, uid, uploadFile, openFile, removeFile } from '../supabase.js';
import { esc, icon, empty, md, fmtDateTime, dueLabel, modal, toast, showError, initials, downloadCSV } from '../ui.js';
import { assignmentForm } from './class-detail.js';

export async function assignmentPage(el, [id]) {
  const a = unwrap(await sb.from('assignments').select('*, classes(id, name, teacher_id)').eq('id', id).maybeSingle());
  if (!a) { el.innerHTML = `<div class="card">${empty('task', 'Tugas tidak ditemukan')}</div>`; return; }
  const own = a.classes.teacher_id === uid();

  el.innerHTML = `
    <a href="#/class/${a.class_id}?tab=assignments" class="small">${icon('back', 'width=14 height=14')} ${esc(a.classes.name)}</a>
    <div class="page-head" style="margin-top:10px">
      <div><h1>${esc(a.title)}</h1>
        <div class="row small muted">${dueLabel(a.due_at)} <span>Tenggat: ${fmtDateTime(a.due_at)}</span> <span>· Nilai maks: <b>${Number(a.max_score)}</b></span></div>
      </div>
      ${own ? `<button class="btn btn-ghost btn-sm" id="edit">${icon('edit')} Edit</button>` : ''}
    </div>
    <div class="card">
      <h3>Instruksi</h3>
      <div class="prose">${a.description ? md(a.description) : '<p class="muted">Tidak ada instruksi tambahan.</p>'}</div>
      ${a.file_path ? `<button class="btn btn-ghost" id="file">${icon('download')} ${esc(a.file_name || 'Lampiran')}</button>` : ''}
    </div>
    <div id="part" style="margin-top:16px"></div>`;

  el.querySelector('#file')?.addEventListener('click', () => openFile(a.file_path).catch(showError));
  el.querySelector('#edit')?.addEventListener('click', async () => { if (await assignmentForm(a.class_id, a)) assignmentPage(el, [id]); });

  const part = el.querySelector('#part');
  if (own) await teacherView(part, a); else await studentView(part, a);
}

async function studentView(part, a) {
  const sub = unwrap(await sb.from('submissions').select('*').eq('assignment_id', a.id).eq('student_id', uid()).maybeSingle());
  const graded = sub && sub.score !== null;
  const render = (editing) => {
    if (sub && !editing) {
      part.innerHTML = `
        <div class="card">
          <div class="card-head"><h3>Jawaban Anda</h3>
            <div class="row">${sub.is_late ? '<span class="badge badge-warn">Terlambat</span>' : ''}<span class="badge badge-primary">Dikumpulkan ${fmtDateTime(sub.submitted_at)}</span></div>
          </div>
          <div class="prose">${sub.content ? md(sub.content) : '<p class="muted">(tanpa teks)</p>'}</div>
          ${sub.file_path ? `<button class="btn btn-ghost" id="myFile">${icon('clip')} ${esc(sub.file_name)}</button>` : ''}
          ${graded ? `
            <div class="card" style="margin-top:16px;background:var(--good-soft);border-color:transparent;box-shadow:none">
              <div class="stat"><span class="label">Nilai</span><span class="value">${Number(sub.score)} <span class="muted" style="font-size:1rem">/ ${Number(a.max_score)}</span></span></div>
              ${sub.feedback ? `<div style="margin-top:8px"><b>Umpan balik guru:</b><div class="prose">${md(sub.feedback)}</div></div>` : ''}
            </div>` : `<div class="row" style="margin-top:14px"><span class="muted small">Menunggu penilaian guru.</span><span class="spacer"></span><button class="btn btn-ghost btn-sm" id="editSub">${icon('edit')} Ubah jawaban</button></div>`}
        </div>`;
      part.querySelector('#myFile')?.addEventListener('click', () => openFile(sub.file_path).catch(showError));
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
      if (!content && !file && !sub?.file_path) return toast('Isi jawaban atau unggah file terlebih dahulu', 'error');
      btn.disabled = true;
      try {
        const row = { assignment_id: a.id, student_id: uid(), content };
        if (file) {
          const up = await uploadFile(file, 'submissions');
          row.file_path = up.path; row.file_name = up.name;
          if (sub?.file_path) await removeFile(sub.file_path);
        }
        if (sub) unwrap(await sb.from('submissions').update(row).eq('id', sub.id));
        else unwrap(await sb.from('submissions').insert(row));
        toast('Tugas berhasil dikumpulkan ✅', 'success');
        studentView(part, a);
      } catch (err) { showError(err); btn.disabled = false; }
    });
  };
  render(false);
}

async function teacherView(part, a) {
  const [members, subs] = await Promise.all([
    sb.from('class_members').select('student_id, student:profiles(full_name)').eq('class_id', a.class_id).then(unwrap),
    sb.from('submissions').select('*').eq('assignment_id', a.id).then(unwrap),
  ]);
  const byStudent = Object.fromEntries(subs.map((s) => [s.student_id, s]));
  const rows = members.map((m) => ({ ...m, sub: byStudent[m.student_id] }))
    .sort((x, y) => (!!y.sub - !!x.sub) || (x.student?.full_name || '').localeCompare(y.student?.full_name || ''));
  const graded = subs.filter((s) => s.score !== null);
  const avg = graded.length ? graded.reduce((t, s) => t + Number(s.score), 0) / graded.length : null;

  part.innerHTML = `
    <div class="grid grid-4" style="margin-bottom:16px">
      <div class="card stat"><span class="label">Terkumpul</span><span class="value">${subs.length}/${members.length}</span></div>
      <div class="card stat"><span class="label">Sudah dinilai</span><span class="value">${graded.length}</span></div>
      <div class="card stat"><span class="label">Terlambat</span><span class="value">${subs.filter((s) => s.is_late).length}</span></div>
      <div class="card stat"><span class="label">Rata-rata nilai</span><span class="value">${avg !== null ? avg.toFixed(1) : '—'}</span></div>
    </div>
    <div class="card">
      <div class="card-head"><h3>Jawaban Siswa</h3><button class="btn btn-ghost btn-sm" id="csv">${icon('download')} Ekspor CSV</button></div>
      ${rows.length ? `<div class="list">${rows.map((r) => `
        <div class="list-item">
          <div class="avatar">${esc(initials(r.student?.full_name))}</div>
          <div class="grow">
            <div class="title">${esc(r.student?.full_name)}</div>
            <div class="meta">${r.sub ? `Dikumpulkan ${fmtDateTime(r.sub.submitted_at)} ${r.sub.is_late ? '<span class="badge badge-warn">Terlambat</span>' : ''}` : '<span class="badge badge-bad">Belum mengumpulkan</span>'}</div>
          </div>
          ${r.sub ? `${r.sub.score !== null ? `<span class="badge badge-good">${Number(r.sub.score)}/${Number(a.max_score)}</span>` : '<span class="badge badge-warn">Belum dinilai</span>'}
            <button class="btn btn-sm" data-grade="${r.sub.id}">${r.sub.score !== null ? 'Ubah nilai' : 'Nilai'}</button>` : ''}
        </div>`).join('')}</div>` : empty('users', 'Belum ada siswa di kelas ini')}
    </div>`;

  part.querySelector('#csv').addEventListener('click', () => downloadCSV(`nilai-${a.title}.csv`, [
    ['Nama', 'Status', 'Waktu kumpul', 'Terlambat', 'Nilai', 'Nilai maks', 'Umpan balik'],
    ...rows.map((r) => [r.student?.full_name, r.sub ? 'Terkumpul' : 'Belum', r.sub ? fmtDateTime(r.sub.submitted_at) : '', r.sub?.is_late ? 'Ya' : '', r.sub?.score ?? '', a.max_score, r.sub?.feedback ?? '']),
  ]));

  part.querySelectorAll('[data-grade]').forEach((b) => b.addEventListener('click', async () => {
    const s = subs.find((x) => x.id === b.dataset.grade);
    const name = members.find((m) => m.student_id === s.student_id)?.student?.full_name;
    const ok = await modal({
      title: `Nilai — ${name}`, wide: true,
      body: `
        <div class="card" style="box-shadow:none;background:var(--surface-2);border:0;margin-bottom:16px">
          <div class="prose">${s.content ? md(s.content) : '<p class="muted">(tanpa teks)</p>'}</div>
          ${s.file_path ? `<button type="button" class="btn btn-ghost btn-sm" id="sf">${icon('clip')} ${esc(s.file_name)}</button>` : ''}
        </div>
        <div class="field"><label>Nilai (0–${Number(a.max_score)})</label><input name="score" type="number" min="0" max="${Number(a.max_score)}" step="any" required value="${s.score ?? ''}"></div>
        <div class="field"><label>Umpan balik</label><textarea name="feedback" placeholder="Komentar untuk siswa">${esc(s.feedback)}</textarea></div>`,
      onMount: (f) => f.querySelector('#sf')?.addEventListener('click', () => openFile(s.file_path).catch(showError)),
      onSubmit: async (f) => {
        unwrap(await sb.from('submissions').update({ score: Number(f.score.value), feedback: f.feedback.value.trim() || null }).eq('id', s.id));
        return true;
      },
    });
    if (ok) { toast('Nilai disimpan', 'success'); teacherView(part, a); }
  }));
}
