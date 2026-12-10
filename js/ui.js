// Utilitas UI: escaping, ikon, toast, modal, format tanggal, markdown

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const P = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  class: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  bank: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
  chart: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  doc: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
  task: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  quiz: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  up: '<path d="m18 15-6-6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  clip: '<path d="m21 12-8.5 8.5a5 5 0 0 1-7-7L14 5a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 8"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  users: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 9M22 21a7 7 0 0 0-4-6.3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  play: '<path d="M6 4l14 8-14 8z"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
};
export const icon = (name, attrs = '') =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${attrs}>${P[name] || ''}</svg>`;

export function toast(msg, type = 'info', ms = 3200) {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => el.remove(), ms);
}

export function errMsg(e) {
  const m = e?.message || String(e);
  if (/Invalid login credentials/i.test(m)) return 'Email atau kata sandi salah';
  if (/Email not confirmed/i.test(m)) return 'Email belum dikonfirmasi. Cek kotak masuk Anda.';
  if (/User already registered/i.test(m)) return 'Email sudah terdaftar';
  if (/Password should be at least/i.test(m)) return 'Kata sandi minimal 6 karakter';
  if (/Failed to fetch/i.test(m)) return 'Tidak dapat terhubung ke server. Periksa koneksi internet.';
  if (/row-level security/i.test(m)) return 'Anda tidak memiliki izin untuk aksi ini';
  return m;
}
export const showError = (e) => { console.error(e); toast(errMsg(e), 'error', 5000); };

/**
 * Modal generik. `body` = string HTML. `onSubmit(form, modalEl)` boleh async;
 * kembalikan false untuk menahan modal tetap terbuka.
 */
export function modal({ title, body, submitText = 'Simpan', cancelText = 'Batal', wide = false, onSubmit, onMount, danger = false, hideSubmit = false }) {
  return new Promise((resolve) => {
    const bd = document.createElement('div');
    bd.className = 'modal-backdrop';
    bd.innerHTML = `
      <form class="modal ${wide ? 'wide' : ''}" novalidate>
        <div class="modal-head"><h3>${esc(title)}</h3><button type="button" class="icon-btn" data-close aria-label="Tutup">${icon('x')}</button></div>
        <div class="modal-body">${body}</div>
        <div class="modal-foot">
          <button type="button" class="btn btn-ghost" data-close>${esc(cancelText)}</button>
          ${hideSubmit ? '' : `<button type="submit" class="btn ${danger ? 'btn-danger' : ''}">${esc(submitText)}</button>`}
        </div>
      </form>`;
    const form = bd.querySelector('form');
    const close = (v) => { bd.remove(); document.removeEventListener('keydown', onKey); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    bd.addEventListener('mousedown', (e) => { if (e.target === bd) close(null); });
    bd.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => close(null)));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      const btn = form.querySelector('[type=submit]');
      btn.disabled = true;
      try {
        const r = onSubmit ? await onSubmit(form, bd) : true;
        if (r !== false) close(r ?? true);
      } catch (err) { showError(err); }
      finally { btn.disabled = false; }
    });
    document.body.appendChild(bd);
    onMount?.(form, bd);
    form.querySelector('input:not([type=hidden]),textarea,select')?.focus();
  });
}

export const confirmDialog = (text, okText = 'Hapus') =>
  modal({ title: 'Konfirmasi', body: `<p>${esc(text)}</p>`, submitText: okText, danger: true });

const dtf = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const df = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
export const fmtDateTime = (d) => (d ? dtf.format(new Date(d)) : '—');
export const fmtDate = (d) => (d ? df.format(new Date(d)) : '—');
export function timeAgo(d) {
  if (!d) return '—';
  const s = (Date.now() - new Date(d)) / 1000;
  if (s < 60) return 'baru saja';
  if (s < 3600) return `${Math.floor(s / 60)} menit lalu`;
  if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} hari lalu`;
  return fmtDate(d);
}
export function dueLabel(due) {
  if (!due) return '<span class="badge">Tanpa tenggat</span>';
  const diff = new Date(due) - Date.now();
  if (diff < 0) return `<span class="badge badge-bad">Lewat tenggat</span>`;
  if (diff < 86400000 * 2) return `<span class="badge badge-warn">Tenggat ${esc(timeAgoFuture(due))}</span>`;
  return `<span class="badge">Tenggat ${esc(fmtDate(due))}</span>`;
}
function timeAgoFuture(d) {
  const s = (new Date(d) - Date.now()) / 1000;
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))} menit lagi`;
  if (s < 86400) return `${Math.floor(s / 3600)} jam lagi`;
  return `${Math.floor(s / 86400)} hari lagi`;
}
// datetime-local <-> ISO
export const toLocalInput = (d) => {
  if (!d) return '';
  const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset());
  return x.toISOString().slice(0, 16);
};
export const fromLocalInput = (v) => (v ? new Date(v).toISOString() : null);

export function md(text) {
  const html = window.marked ? window.marked.parse(text || '', { breaks: true }) : esc(text);
  return window.DOMPurify ? window.DOMPurify.sanitize(html) : esc(text);
}

export function youtubeEmbed(url) {
  const m = String(url || '').match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
  return m ? `<div class="embed"><iframe src="https://www.youtube-nocookie.com/embed/${m[1]}" allowfullscreen loading="lazy" title="Video"></iframe></div>` : '';
}

export const loading = () => '<div class="loading"><div class="spinner"></div></div>';
export const empty = (ic, text, action = '') => `<div class="empty">${icon(ic)}<div>${esc(text)}</div>${action ? `<div style="margin-top:12px">${action}</div>` : ''}</div>`;
export const initials = (name) => (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

export function pctBadge(p) {
  if (p === null || p === undefined) return '<span class="badge">—</span>';
  const n = Number(p);
  const cls = n >= 80 ? 'badge-good' : n >= 60 ? 'badge-warn' : 'badge-bad';
  return `<span class="badge ${cls}">${n.toFixed(n % 1 ? 1 : 0)}%</span>`;
}
export const pctColor = (n) => (n >= 80 ? 'var(--good)' : n >= 60 ? 'var(--warn)' : 'var(--bad)');
export const barInline = (p) => `<div class="bar-inline"><div style="width:${Math.max(0, Math.min(100, p || 0))}%;background:${pctColor(p || 0)}"></div></div>`;

const BANNERS = ['#2563eb,#0891b2', '#7c3aed,#2563eb', '#059669,#0d9488', '#ea580c,#db2777', '#0f766e,#4f46e5', '#b45309,#dc2626'];
export function bannerFor(id) {
  let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `linear-gradient(135deg, ${BANNERS[h % BANNERS.length]})`;
}

export function downloadCSV(filename, rows) {
  const csv = rows.map((r) => r.map((v) => {
    const s = String(v ?? '');
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',')).join('\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Parser CSV sederhana yang mendukung kutip ganda */
export function parseCSV(text) {
  const rows = []; let row = []; let cur = ''; let q = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',' || c === ';') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((v) => v.trim()));
}
