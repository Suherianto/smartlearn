import { api, state } from '../api.js';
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
    state.profile = await api('login', { email: email.trim(), password });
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
      <div class="field hidden" id="tcode"><label for="teacher_code">Kode pendaftaran guru</label><input id="teacher_code" name="teacher_code" type="text" autocomplete="off"><div class="help">Diberikan oleh admin sekolah</div></div>
      <div class="field"><label for="full_name">Nama lengkap</label><input id="full_name" name="full_name" type="text" required maxlength="100" autocomplete="name"></div>
      <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" required autocomplete="email"></div>
      <div class="field"><label for="password">Kata sandi</label><input id="password" name="password" type="password" minlength="6" required autocomplete="new-password"><div class="help">Minimal 6 karakter</div></div>
      <button class="btn btn-block" type="submit">Daftar</button>
    </form>
    <p class="small muted" style="text-align:center;margin-top:18px">Sudah punya akun? <a href="#/login">Masuk</a></p>`);
  el.querySelectorAll('[name=role]').forEach((r) => r.addEventListener('change', () => {
    el.querySelector('#tcode').classList.toggle('hidden', el.querySelector('[name=role]:checked').value !== 'teacher');
  }));
  bindSubmit(el, async (f) => {
    state.profile = await api('register', { ...f, email: f.email.trim(), full_name: f.full_name.trim() });
    toast('Akun berhasil dibuat 🎉', 'success');
    navigate('/');
  });
}

export async function forgotPage(el) {
  el.innerHTML = wrap(`
    <h2>Lupa kata sandi</h2>
    <p><b>Siswa:</b> minta guru Anda mengatur ulang kata sandi melalui menu <i>Kelas → Anggota → Reset sandi</i>. Guru akan memberikan kata sandi sementara yang bisa Anda ganti di menu Profil.</p>
    <p><b>Guru:</b> hubungi admin sekolah/pengelola website.</p>
    <a class="btn btn-block" href="#/login">← Kembali ke halaman masuk</a>`);
}
