import { sb, isTeacher, unwrap, uid, rpc } from '../supabase.js';
import { esc, icon, empty, modal, toast, bannerFor } from '../ui.js';
import { navigate } from '../app.js';

export async function classesPage(el) {
  const teacher = isTeacher();
  const classes = unwrap(await sb.from('classes')
    .select('id, name, subject, description, join_code, teacher_id, teacher:profiles(full_name), class_members(count)')
    .order('created_at', { ascending: false }));

  el.innerHTML = `
    <div class="page-head">
      <div><h1>Kelas</h1><p class="muted">${teacher ? 'Kelola kelas dan bagikan kode kepada siswa' : 'Kelas yang Anda ikuti'}</p></div>
      ${teacher ? `<button class="btn" id="newClass">${icon('plus')} Buat Kelas</button>`
                : `<button class="btn" id="joinClass">${icon('plus')} Gabung Kelas</button>`}
    </div>
    ${classes.length ? `<div class="grid grid-auto">${classes.map((c) => `
      <a class="card class-card" href="#/class/${c.id}">
        <div class="banner" style="background:${bannerFor(c.id)}">${esc(c.subject || 'Kelas')}</div>
        <h3 style="margin:0">${esc(c.name)}</h3>
        <div class="muted small">${esc(c.description || '')}</div>
        <div class="row small muted" style="margin-top:auto">
          ${teacher ? `${icon('users', 'width=16 height=16')} ${c.class_members?.[0]?.count || 0} siswa <span class="spacer"></span><span class="copy-code" style="font-size:.85rem">${esc(c.join_code)}</span>`
                    : `${icon('user', 'width=16 height=16')} ${esc(c.teacher?.full_name || 'Guru')}`}
        </div>
      </a>`).join('')}</div>`
    : `<div class="card">${empty('class', teacher ? 'Anda belum membuat kelas.' : 'Anda belum bergabung ke kelas mana pun. Minta kode kelas dari guru Anda.')}</div>`}`;

  el.querySelector('#newClass')?.addEventListener('click', () => classForm());
  el.querySelector('#joinClass')?.addEventListener('click', async () => {
    const id = await modal({
      title: 'Gabung Kelas',
      submitText: 'Gabung',
      body: `<div class="field"><label>Kode kelas</label><input name="code" type="text" required maxlength="12" placeholder="mis. A1B2C3" style="text-transform:uppercase;letter-spacing:.15em;font-weight:700"><div class="help">Minta kode 6 karakter dari guru Anda</div></div>`,
      onSubmit: (f) => rpc('join_class', { p_code: f.code.value }),
    });
    if (id) { toast('Berhasil bergabung ke kelas 🎉', 'success'); navigate('/class/' + id); }
  });
}

export async function classForm(existing = null) {
  const c = existing || {};
  const res = await modal({
    title: existing ? 'Edit Kelas' : 'Buat Kelas Baru',
    body: `
      <div class="field"><label>Nama kelas</label><input name="name" type="text" required maxlength="100" value="${esc(c.name)}" placeholder="mis. Matematika X IPA 1"></div>
      <div class="field"><label>Mata pelajaran</label><input name="subject" type="text" maxlength="60" value="${esc(c.subject)}" placeholder="mis. Matematika"></div>
      <div class="field"><label>Deskripsi</label><textarea name="description" maxlength="500" style="min-height:80px">${esc(c.description)}</textarea></div>`,
    onSubmit: async (f) => {
      const row = { name: f.name.value.trim(), subject: f.subject.value.trim() || null, description: f.description.value.trim() || null };
      if (existing) return unwrap(await sb.from('classes').update(row).eq('id', existing.id).select().single());
      return unwrap(await sb.from('classes').insert({ ...row, teacher_id: uid() }).select().single());
    },
  });
  if (res) {
    toast(existing ? 'Kelas diperbarui' : 'Kelas dibuat', 'success');
    if (existing) window.dispatchEvent(new HashChangeEvent('hashchange'));
    else navigate('/class/' + res.id);
  }
}
