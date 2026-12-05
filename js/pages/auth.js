import { sb, state, loadProfile } from '../supabase.js';
import { esc, toast, showError } from '../ui.js';
import { APP_NAME } from '../config.js';
import { navigate } from '../app.js';

const hero = `
  <div class="auth-hero">
    <div style="display:flex;align-items:center;gap:10px;font-weight:800;font-size:1.2rem;margin-bottom:28px">
      <img src="icons/icon.svg" width="40" height="40" alt=""> ${esc(APP_NAME)}
    </div>
    <h1>Belajar lebih cerdas, mengajar lebih mudah.</h1>
    <p style="opacity:.9;font-size:1.05rem;max-width:460px">Satu platform untuk materi, tugas, kuis interaktif, dan pemantauan perkembangan belajar — di HP, tablet, maupun laptop.</p>
    <ul>
      <li><span>📚</span> Materi & tugas digital</li>
      <li><span>⚡</span> Kuis interaktif dengan timer</li>
      <li><span>🗂️</span> Bank soal terorganisir</li>
      <li><span>✅</span> Penilaian otomatis & instan</li>
      <li><span>📈</span> Analisis perkembangan belajar</li>
    </ul>
  </div>`;

const wrap = (inner) => `<div class="auth-wrap">${hero}<div class="auth-form"><div class="card">${inner}</div></div></div>`;

function bindSubmit(el, handler) {
  const form = el.querySelector('form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try { await handler(Object.fromEntries(new FormData(form))); }
    catch (err) { showError(err); }
    finally { btn.disabled = false; }
  });
}

const redirectTo = () => location.origin + location.pathname;

export async function loginPage(el) {
  el.innerHTML = wrap(`
    <h2>Masuk</h2>
    <p class="muted" style="margin-top:-4px">Selamat datang kembali 👋</p>
    <form>
      <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" required autocomplete="email"></div>
      <div class="field"><label for="password">Kata sandi</label><input id="password" name="password" type="password" required autocomplete="current-password"></div>
      <div style="text-align:right;margin:-6px 0 14px"><a href="#/forgot" class="small">Lupa kata sandi?</a></div>
      <button class="btn btn-block" type="submit">Masuk</button>
    </form>
    <p class="small muted" style="text-align:center;margin-top:18px">Belum punya akun? <a href="#/register">Daftar gratis</a></p>`);
  bindSubmit(el, async ({ email, password }) => {
    const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw error;
    state.session = data.session;
    await loadProfile();
    navigate('/');
  });
}

export async function registerPage(el) {
  el.innerHTML = wrap(`
    <h2>Buat akun</h2>
    <form>
      <div class="field"><label>Saya adalah</label>
        <div class="role-pick">
          <label><input type="radio" name="role" value="student" checked><span>🎒<br><b>Siswa</b></span></label>
          <label><input type="radio" name="role" value="teacher"><span>👩‍🏫<br><b>Guru</b></span></label>
        </div>
      </div>
      <div class="field"><label for="full_name">Nama lengkap</label><input id="full_name" name="full_name" type="text" required maxlength="80" autocomplete="name"></div>
      <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" required autocomplete="email"></div>
      <div class="field"><label for="password">Kata sandi</label><input id="password" name="password" type="password" minlength="6" required autocomplete="new-password"><div class="help">Minimal 6 karakter</div></div>
      <button class="btn btn-block" type="submit">Daftar</button>
    </form>
    <p class="small muted" style="text-align:center;margin-top:18px">Sudah punya akun? <a href="#/login">Masuk</a></p>`);
  bindSubmit(el, async ({ email, password, full_name, role }) => {
    const { data, error } = await sb.auth.signUp({
      email: email.trim(), password,
      options: { data: { full_name: full_name.trim(), role }, emailRedirectTo: redirectTo() },
    });
    if (error) throw error;
    if (data.session) {
      state.session = data.session;
      await loadProfile();
      toast('Akun berhasil dibuat 🎉', 'success');
      navigate('/');
    } else {
      el.querySelector('.card').innerHTML = `
        <h2>Cek email Anda 📧</h2>
        <p>Kami mengirim tautan konfirmasi ke <b>${esc(email)}</b>. Klik tautan tersebut untuk mengaktifkan akun, lalu masuk.</p>
        <a class="btn btn-block" href="#/login">Ke halaman masuk</a>`;
    }
  });
}

export async function forgotPage(el) {
  el.innerHTML = wrap(`
    <h2>Lupa kata sandi</h2>
    <p class="muted">Masukkan email Anda, kami akan mengirim tautan untuk mengatur ulang kata sandi.</p>
    <form>
      <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" required></div>
      <button class="btn btn-block" type="submit">Kirim tautan</button>
    </form>
    <p class="small" style="text-align:center;margin-top:18px"><a href="#/login">← Kembali</a></p>`);
  bindSubmit(el, async ({ email }) => {
    const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirectTo() });
    if (error) throw error;
    toast('Tautan reset telah dikirim. Cek email Anda.', 'success', 5000);
  });
}

export async function resetPage(el) {
  el.innerHTML = wrap(`
    <h2>Atur kata sandi baru</h2>
    <form>
      <div class="field"><label for="password">Kata sandi baru</label><input id="password" name="password" type="password" minlength="6" required autocomplete="new-password"></div>
      <button class="btn btn-block" type="submit">Simpan</button>
    </form>`);
  bindSubmit(el, async ({ password }) => {
    const { error } = await sb.auth.updateUser({ password });
    if (error) throw error;
    toast('Kata sandi diperbarui', 'success');
    navigate('/');
  });
}
