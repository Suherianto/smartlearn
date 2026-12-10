import { api, state, loadProfile, isTeacher } from './api.js';
import { esc, icon, initials, loading, showError } from './ui.js';
import { APP_NAME } from './config.js';

import * as auth from './pages/auth.js';
import { dashboardPage } from './pages/dashboard.js';
import { classesPage } from './pages/classes.js';
import { classDetailPage } from './pages/class-detail.js';
import { materialPage } from './pages/material.js';
import { assignmentPage } from './pages/assignment.js';
import { bankPage } from './pages/bank.js';
import { quizEditorPage } from './pages/quiz-editor.js';
import { quizTakePage } from './pages/quiz-take.js';
import { quizResultsPage } from './pages/quiz-results.js';
import { attemptPage } from './pages/attempt.js';
import { analyticsPage, studentAnalyticsPage } from './pages/analytics.js';
import { profilePage } from './pages/profile.js';

const routes = [
  { re: /^\/login$/, page: auth.loginPage, public: true, bare: true },
  { re: /^\/register$/, page: auth.registerPage, public: true, bare: true },
  { re: /^\/forgot$/, page: auth.forgotPage, public: true, bare: true },
  { re: /^\/$/, page: dashboardPage, nav: 'home' },
  { re: /^\/classes$/, page: classesPage, nav: 'classes' },
  { re: /^\/class\/([\w-]+)$/, page: classDetailPage, nav: 'classes' },
  { re: /^\/material\/([\w-]+)$/, page: materialPage, nav: 'classes' },
  { re: /^\/assignment\/([\w-]+)$/, page: assignmentPage, nav: 'classes' },
  { re: /^\/bank$/, page: bankPage, nav: 'bank', teacher: true },
  { re: /^\/quiz\/([\w-]+)\/edit$/, page: quizEditorPage, nav: 'classes', teacher: true },
  { re: /^\/quiz\/([\w-]+)\/results$/, page: quizResultsPage, nav: 'classes', teacher: true },
  { re: /^\/quiz\/([\w-]+)$/, page: quizTakePage, nav: 'classes' },
  { re: /^\/attempt\/([\w-]+)$/, page: attemptPage, nav: 'classes' },
  { re: /^\/analytics$/, page: analyticsPage, nav: 'analytics' },
  { re: /^\/analytics\/student\/([\w-]+)$/, page: studentAnalyticsPage, nav: 'analytics', teacher: true },
  { re: /^\/profile$/, page: profilePage, nav: 'profile' },
];

const app = document.getElementById('app');
let cleanup = null; // fungsi pembersih halaman (mis. timer kuis)

export function navigate(path) { location.hash = '#' + path; }
export function setCleanup(fn) { cleanup = fn; }

function parseHash() {
  const raw = location.hash.slice(1) || '/';
  const [path, qs] = raw.split('?');
  return { path: path || '/', query: Object.fromEntries(new URLSearchParams(qs || '')) };
}

function navItems() {
  const items = [
    { id: 'home', href: '#/', label: 'Beranda', ic: 'home' },
    { id: 'classes', href: '#/classes', label: 'Kelas', ic: 'class' },
  ];
  if (isTeacher()) items.push({ id: 'bank', href: '#/bank', label: 'Bank Soal', ic: 'bank' });
  items.push({ id: 'analytics', href: '#/analytics', label: 'Analitik', ic: 'chart' });
  items.push({ id: 'profile', href: '#/profile', label: 'Profil', ic: 'user' });
  return items;
}

function shell(active) {
  const p = state.profile;
  const items = navItems();
  const link = (i) => `<a href="${i.href}" class="${i.id === active ? 'active' : ''}">${icon(i.ic)}<span>${i.label}</span></a>`;
  return `
  <div class="shell">
    <aside class="sidebar">
      <a class="brand" href="#/"><img src="icons/icon.svg" alt="">${esc(APP_NAME)}</a>
      <nav class="nav">${items.map(link).join('')}</nav>
      <div class="me">
        <div class="avatar">${esc(initials(p.full_name))}</div>
        <div style="min-width:0;flex:1">
          <div style="font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.full_name)}</div>
          <div class="small muted">${p.role === 'teacher' ? 'Guru' : 'Siswa'}</div>
        </div>
        <button class="icon-btn" id="logoutBtn" title="Keluar">${icon('logout')}</button>
      </div>
    </aside>
    <div class="main">
      <header class="topbar">
        <a class="brand" style="padding:0" href="#/"><img src="icons/icon.svg" alt="">${esc(APP_NAME)}</a>
        <div class="avatar" style="width:34px;height:34px">${esc(initials(p.full_name))}</div>
      </header>
      <main class="content" id="view"></main>
    </div>
    <nav class="bottomnav">${items.map(link).join('')}</nav>
  </div>`;
}

let shellRole = null;
async function render() {
  if (cleanup) { try { cleanup(); } catch {} cleanup = null; }
  document.querySelectorAll('.modal-backdrop').forEach((m) => m.remove());
  const { path, query } = parseHash();
  const route = routes.find((r) => r.re.test(path));
  if (!route) return navigate('/');

  if (!route.public && !state.profile) return navigate('/login');
  if (route.public && state.profile) return navigate('/');
  if (route.teacher && !isTeacher()) return navigate('/');

  let view;
  if (route.bare) {
    shellRole = null;
    app.innerHTML = '<div id="view"></div>';
    view = app.querySelector('#view');
  } else {
    // render ulang shell hanya bila perlu
    if (shellRole !== state.profile.role + state.profile.full_name || !document.querySelector('.shell')) {
      app.innerHTML = shell(route.nav);
      shellRole = state.profile.role + state.profile.full_name;
      app.querySelector('#logoutBtn').addEventListener('click', logout);
    }
    document.querySelectorAll('.nav a, .bottomnav a').forEach((a) =>
      a.classList.toggle('active', a.getAttribute('href') === navItems().find((i) => i.id === route.nav)?.href));
    view = app.querySelector('#view');
  }
  view.innerHTML = loading();
  window.scrollTo(0, 0);
  const params = path.match(route.re).slice(1);
  try {
    await route.page(view, params, query);
  } catch (e) {
    showError(e);
    view.innerHTML = `<div class="card"><h3>Terjadi kesalahan</h3><p class="muted">${esc(e.message || e)}</p><a class="btn btn-ghost" href="#/">Kembali ke beranda</a></div>`;
  }
}

export async function logout() {
  try { await api('logout'); } catch {}
  state.profile = null; shellRole = null;
  navigate('/login');
}

export function refreshShell() { shellRole = null; render(); }

async function init() {
  try {
    await loadProfile();
  } catch (e) {
    app.innerHTML = `<div class="setup"><div class="card"><h2>⚙️ Server belum siap</h2><p>${esc(e.message)}</p>
      <p class="muted small">Jika Anda admin: pastikan file <code>api/config.php</code> sudah diisi data database Hostinger.</p>
      <button class="btn" onclick="location.reload()">Coba lagi</button></div></div>`;
    return;
  }
  // sesi habis di tengah jalan → kembali ke halaman masuk
  window.addEventListener('sl:unauthorized', () => {
    if (!state.profile) return;
    state.profile = null; shellRole = null;
    showError(new Error('Sesi berakhir, silakan masuk kembali'));
    navigate('/login');
  });
  window.addEventListener('hashchange', render);
  render();
}

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

init();
