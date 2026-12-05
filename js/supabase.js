import { SUPABASE_URL, SUPABASE_ANON_KEY, MAX_UPLOAD_MB } from './config.js';

export const isConfigured = !SUPABASE_URL.includes('YOUR-PROJECT') && !SUPABASE_ANON_KEY.includes('YOUR-');

export const sb = isConfigured
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;

export const state = { session: null, profile: null };
export const isTeacher = () => state.profile?.role === 'teacher';
export const uid = () => state.session?.user?.id;

/** Lempar error Supabase, kembalikan data */
export function unwrap({ data, error }) {
  if (error) throw error;
  return data;
}

export async function loadProfile() {
  if (!state.session) { state.profile = null; return null; }
  let { data, error } = await sb.from('profiles').select('*').eq('id', uid()).maybeSingle();
  if (error) throw error;
  if (!data) {
    // fallback jika trigger belum membuat profil
    const meta = state.session.user.user_metadata || {};
    data = unwrap(await sb.from('profiles').insert({ id: uid(), full_name: meta.full_name || '', role: meta.role === 'teacher' ? 'teacher' : 'student' }).select().single());
  }
  state.profile = data;
  return data;
}

/** Upload file ke bucket "files" di folder milik user. Kembalikan { path, name } */
export async function uploadFile(file, folder = 'misc') {
  if (!file) return null;
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) throw new Error(`Ukuran file maksimal ${MAX_UPLOAD_MB} MB`);
  const safe = file.name.replace(/[^\w.\-]+/g, '_').slice(-80);
  const path = `${uid()}/${folder}/${Date.now()}_${safe}`;
  unwrap(await sb.storage.from('files').upload(path, file, { upsert: false, contentType: file.type || undefined }));
  return { path, name: file.name };
}

export async function openFile(path) {
  const { signedUrl } = unwrap(await sb.storage.from('files').createSignedUrl(path, 60 * 10));
  window.open(signedUrl, '_blank', 'noopener');
}

export async function removeFile(path) {
  if (path) await sb.storage.from('files').remove([path]);
}

export async function rpc(fn, args) {
  return unwrap(await sb.rpc(fn, args));
}
