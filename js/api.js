// Klien API PHP (pengganti Supabase)
import { MAX_UPLOAD_MB } from './config.js';

export const state = { profile: null };
export const isTeacher = () => state.profile?.role === 'teacher';
export const uid = () => state.profile?.id;

const BASE = 'api/';

export async function api(action, data = {}) {
  let res;
  try {
    res = await fetch(`${BASE}?a=${encodeURIComponent(action)}`, {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'SmartLearn' },
      body: JSON.stringify(data),
    });
  } catch {
    throw new Error('Tidak dapat terhubung ke server. Periksa koneksi internet.');
  }
  let json;
  try { json = await res.json(); } catch { throw new Error(`Server mengembalikan respons tidak valid (HTTP ${res.status})`); }
  if (!json.ok) {
    const err = new Error(json.error || 'Terjadi kesalahan');
    err.status = res.status;
    if (res.status === 401 && action !== 'login') window.dispatchEvent(new CustomEvent('sl:unauthorized'));
    throw err;
  }
  return json.data;
}

export async function loadProfile() {
  state.profile = await api('me');
  return state.profile;
}

/** Unggah file → { id, name } */
export async function uploadFile(file) {
  if (!file) return null;
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) throw new Error(`Ukuran file maksimal ${MAX_UPLOAD_MB} MB`);
  const fd = new FormData();
  fd.append('file', file);
  let res;
  try {
    res = await fetch(`${BASE}?a=upload`, { method: 'POST', credentials: 'same-origin', headers: { 'X-Requested-With': 'SmartLearn' }, body: fd });
  } catch { throw new Error('Gagal mengunggah file. Periksa koneksi internet.'); }
  let json;
  try { json = await res.json(); } catch { throw new Error(res.status === 413 ? 'File terlalu besar untuk server' : `Gagal mengunggah (HTTP ${res.status})`); }
  if (!json.ok) throw new Error(json.error);
  return json.data;
}

export const fileUrl = (id) => `${BASE}?a=file&id=${encodeURIComponent(id)}`;
export function openFile(id) { window.open(fileUrl(id), '_blank', 'noopener'); }
