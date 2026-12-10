import { api, openFile } from '../api.js';
import { esc, icon, md, youtubeEmbed, fmtDateTime, confirmDialog, toast } from '../ui.js';
import { navigate } from '../app.js';
import { materialForm } from './class-detail.js';

export async function materialPage(el, [id]) {
  const m = await api('material_get', { id });
  const own = m.is_owner;
  const idx = m.siblings.findIndex((s) => String(s.id) === String(id));
  const prev = m.siblings[idx - 1], next = m.siblings[idx + 1];

  el.innerHTML = `
    <a href="#/class/${m.class_id}?tab=materials" class="small">${icon('back', 'width=14 height=14')} ${esc(m.class_name)}</a>
    <div class="page-head" style="margin-top:10px">
      <div><h1>${esc(m.title)}</h1><p class="muted small">Diterbitkan ${fmtDateTime(m.created_at)} ${!m.is_published ? '<span class="badge">Draf</span>' : ''}</p></div>
      ${own ? `<div class="row"><button class="btn btn-ghost btn-sm" id="edit">${icon('edit')} Edit</button><button class="btn btn-ghost btn-sm" id="del">${icon('trash')}</button></div>` : ''}
    </div>
    <div class="card">
      ${m.link_url ? (youtubeEmbed(m.link_url) || `<p><a href="${esc(m.link_url)}" target="_blank" rel="noopener">${icon('link', 'width=16 height=16')} ${esc(m.link_url)}</a></p>`) : ''}
      <div class="prose">${m.content ? md(m.content) : '<p class="muted">Tidak ada isi teks.</p>'}</div>
      ${m.file_id ? `<div style="margin-top:16px"><button class="btn btn-ghost" id="file">${icon('download')} ${esc(m.file_name || 'Unduh lampiran')}</button></div>` : ''}
    </div>
    <div class="row" style="margin-top:16px">
      ${prev ? `<a class="btn btn-ghost" href="#/material/${prev.id}">← ${esc(prev.title)}</a>` : ''}
      <span class="spacer"></span>
      ${next ? `<a class="btn" href="#/material/${next.id}">${esc(next.title)} →</a>` : ''}
    </div>`;

  el.querySelector('#file')?.addEventListener('click', () => openFile(m.file_id));
  el.querySelector('#edit')?.addEventListener('click', async () => { if (await materialForm(m.class_id, m)) materialPage(el, [id]); });
  el.querySelector('#del')?.addEventListener('click', async () => {
    if (!(await confirmDialog('Hapus materi ini?'))) return;
    await api('material_delete', { id });
    toast('Materi dihapus'); navigate(`/class/${m.class_id}`);
  });
}
