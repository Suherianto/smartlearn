import { api, state } from '../api.js';
import { esc, icon, toast, showError, initials } from '../ui.js';
import { logout, refreshShell } from '../app.js';

export async function profilePage(el) {
  const p = state.profile;
  const theme = (() => { try { return localStorage.getItem('theme') || ''; } catch { return ''; } })();
  el.innerHTML = `
    <div class="page-head"><div><h1>Profil</h1></div></div>
    <div class="grid grid-2" style="align-items:start">
      <form class="card" id="pf">
        <div class="row" style="margin-bottom:16px">
          <div class="avatar" style="width:56px;height:56px;font-size:1.3rem">${esc(initials(p.full_name))}</div>
          <div><b>${esc(p.full_name)}</b><div class="small muted">${esc(p.email)} · ${p.role === 'teacher' ? 'Guru' : 'Siswa'}</div></div>
        </div>
        <div class="field"><label>Nama lengkap</label><input name="full_name" type="text" required maxlength="80" value="${esc(p.full_name)}"></div>
        <div class="field"><label>Sekolah / instansi</label><input name="school" type="text" maxlength="120" value="${esc(p.school)}"></div>
        <button class="btn" type="submit">Simpan profil</button>
      </form>
      <div class="stack">
        <form class="card" id="pw">
          <h3>Ganti kata sandi</h3>
          <div class="field"><label>Kata sandi lama</label><input name="current" type="password" required autocomplete="current-password"></div>
          <div class="field"><label>Kata sandi baru</label><input name="password" type="password" minlength="6" required autocomplete="new-password"></div>
          <button class="btn btn-ghost" type="submit">Perbarui kata sandi</button>
        </form>
        <div class="card">
          <h3>Tampilan</h3>
          <select id="theme"><option value="">Ikuti sistem</option><option value="light" ${theme === 'light' ? 'selected' : ''}>Terang</option><option value="dark" ${theme === 'dark' ? 'selected' : ''}>Gelap</option></select>
        </div>
        <button class="btn btn-danger" id="out">${icon('logout')} Keluar</button>
      </div>
    </div>`;

  el.querySelector('#pf').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      state.profile = await api('profile_update', { full_name: e.target.full_name.value.trim(), school: e.target.school.value.trim() });
      toast('Profil disimpan', 'success'); refreshShell();
    } catch (err) { showError(err); }
  });
  el.querySelector('#pw').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('password_change', { current_password: e.target.current.value, new_password: e.target.password.value }); }
    catch (err) { return showError(err); }
    e.target.reset(); toast('Kata sandi diperbarui', 'success');
  });
  el.querySelector('#theme').addEventListener('change', (e) => {
    const v = e.target.value;
    try { v ? localStorage.setItem('theme', v) : localStorage.removeItem('theme'); } catch {}
    v ? document.documentElement.setAttribute('data-theme', v) : document.documentElement.removeAttribute('data-theme');
  });
  el.querySelector('#out').addEventListener('click', logout);
}
