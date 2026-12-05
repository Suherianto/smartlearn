import { sb, unwrap } from '../supabase.js';
import { esc, icon, empty, toast, confirmDialog, md, toLocalInput, fromLocalInput, showError } from '../ui.js';
import { navigate, setCleanup } from '../app.js';
import { TYPES, DIFF, questionEditor, answerText } from './bank.js';

export async function quizEditorPage(el, [id]) {
  const quiz = unwrap(await sb.from('quizzes').select('*, classes(id, name)').eq('id', id).maybeSingle());
  if (!quiz) { el.innerHTML = `<div class="card">${empty('quiz', 'Kuis tidak ditemukan')}</div>`; return; }
  const [qq, bank] = await Promise.all([
    sb.from('quiz_questions').select('question_id, position').eq('quiz_id', id).order('position').then(unwrap),
    sb.from('questions').select('*').order('created_at', { ascending: false }).then(unwrap),
  ]);
  const byId = Object.fromEntries(bank.map((q) => [q.id, q]));
  let selected = qq.map((x) => x.question_id).filter((qid) => byId[qid]);
  let dirty = false;
  const f = { q: '', subject: '', topic: '', difficulty: '' };

  el.innerHTML = `
    <a href="#/class/${quiz.class_id}?tab=quizzes" class="small">${icon('back', 'width=14 height=14')} ${esc(quiz.classes.name)}</a>
    <div class="page-head" style="margin-top:10px">
      <div><h1>Editor Kuis</h1><p class="muted">Atur pengaturan kuis dan pilih soal dari bank soal</p></div>
      <div class="row">
        <a class="btn btn-ghost" href="#/quiz/${id}/results">Hasil</a>
        <button class="btn btn-ghost" id="del">${icon('trash')}</button>
        <button class="btn" id="save">${icon('check')} Simpan</button>
      </div>
    </div>
    <div class="grid editor-cols" id="cols">
      <div class="stack">
        <form class="card" id="settings">
          <h3>Pengaturan</h3>
          <div class="field"><label>Judul</label><input name="title" type="text" required value="${esc(quiz.title)}"></div>
          <div class="field"><label>Deskripsi / petunjuk</label><textarea name="description" style="min-height:70px">${esc(quiz.description)}</textarea></div>
          <div class="grid grid-2">
            <div class="field"><label>Batas waktu (menit)</label><input name="time_limit_minutes" type="number" min="0" value="${quiz.time_limit_minutes}"><div class="help">0 = tanpa batas</div></div>
            <div class="field"><label>Maks. percobaan</label><input name="max_attempts" type="number" min="0" value="${quiz.max_attempts}"><div class="help">0 = tak terbatas</div></div>
            <div class="field"><label>Dibuka</label><input name="opens_at" type="datetime-local" value="${toLocalInput(quiz.opens_at)}"></div>
            <div class="field"><label>Ditutup</label><input name="closes_at" type="datetime-local" value="${toLocalInput(quiz.closes_at)}"></div>
          </div>
          <div class="stack">
            <label class="check"><input type="checkbox" name="shuffle_questions" ${quiz.shuffle_questions ? 'checked' : ''}> Acak urutan soal & pilihan</label>
            <label class="check"><input type="checkbox" name="show_answers" ${quiz.show_answers ? 'checked' : ''}> Tampilkan kunci & pembahasan setelah selesai</label>
            <label class="check"><input type="checkbox" name="is_published" ${quiz.is_published ? 'checked' : ''}> <b>Terbitkan</b> (siswa dapat mengerjakan)</label>
          </div>
        </form>
        <div class="card">
          <div class="card-head"><h3>Soal dalam kuis <span class="muted" id="count"></span></h3></div>
          <div id="selList"></div>
        </div>
      </div>
      <div class="card bank-panel">
        <div class="card-head"><h3>Bank Soal</h3><button class="btn btn-ghost btn-sm" id="newQ">${icon('plus')} Soal baru</button></div>
        <div class="grid grid-2" style="margin-bottom:10px">
          <input type="search" id="fq" placeholder="Cari..." style="grid-column:1/-1">
          <select id="fsubject"></select><select id="ftopic"></select>
          <select id="fdifficulty"><option value="">Semua tingkat</option>${Object.entries(DIFF).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
          <div class="row"><input type="number" id="nRand" min="1" value="5" style="width:70px"><button class="btn btn-ghost btn-sm" id="rand" title="Tambah soal acak dari hasil filter">Acak</button></div>
        </div>
        <div id="bankList" style="max-height:60vh;overflow-y:auto"></div>
      </div>
    </div>`;

  const fillSelect = (sel, label, values) => {
    sel.innerHTML = `<option value="">${label}</option>` + values.map((v) => `<option>${esc(v)}</option>`).join('');
  };
  const refreshFilters = () => {
    fillSelect(el.querySelector('#fsubject'), 'Semua mapel', [...new Set(bank.map((q) => q.subject))].sort());
    fillSelect(el.querySelector('#ftopic'), 'Semua topik', [...new Set(bank.map((q) => q.topic))].sort());
  };
  const filtered = () => {
    const s = f.q.toLowerCase();
    return bank.filter((q) => !selected.includes(q.id) && (!s || q.question_text.toLowerCase().includes(s) || q.topic.toLowerCase().includes(s))
      && (!f.subject || q.subject === f.subject) && (!f.topic || q.topic === f.topic) && (!f.difficulty || q.difficulty === f.difficulty));
  };
  const meta = (q) => `<span class="badge badge-primary">${TYPES[q.type]}</span> <span class="badge">${esc(q.topic)}</span> <span class="badge">${DIFF[q.difficulty]}</span> <span class="badge">${Number(q.points)} poin</span>`;

  const renderSel = () => {
    const total = selected.reduce((t, qid) => t + Number(byId[qid].points), 0);
    el.querySelector('#count').textContent = `(${selected.length} soal · ${total} poin)`;
    const box = el.querySelector('#selList');
    box.innerHTML = selected.length ? `<div class="list">${selected.map((qid, i) => {
      const q = byId[qid];
      return `<div class="list-item" style="align-items:flex-start">
        <b class="muted">${i + 1}.</b>
        <div class="grow"><div class="prose small">${md(q.question_text)}</div><div class="small">${meta(q)}</div><div class="small muted">Kunci: ${esc(answerText(q))}</div></div>
        <div style="display:flex;flex-direction:column">
          <button class="icon-btn" data-up="${i}" ${i === 0 ? 'disabled' : ''}>${icon('up')}</button>
          <button class="icon-btn" data-down="${i}" ${i === selected.length - 1 ? 'disabled' : ''}>${icon('down')}</button>
        </div>
        <button class="icon-btn" data-rm="${qid}" title="Keluarkan">${icon('x')}</button>
      </div>`;
    }).join('')}</div>` : empty('quiz', 'Belum ada soal. Pilih dari bank soal →');
    box.querySelectorAll('[data-up]').forEach((b) => b.addEventListener('click', () => { const i = +b.dataset.up; [selected[i - 1], selected[i]] = [selected[i], selected[i - 1]]; dirty = true; renderSel(); }));
    box.querySelectorAll('[data-down]').forEach((b) => b.addEventListener('click', () => { const i = +b.dataset.down; [selected[i + 1], selected[i]] = [selected[i], selected[i + 1]]; dirty = true; renderSel(); }));
    box.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { selected = selected.filter((x) => x !== b.dataset.rm); dirty = true; renderAll(); }));
  };
  const renderBank = () => {
    const items = filtered();
    const box = el.querySelector('#bankList');
    box.innerHTML = items.length ? `<div class="list">${items.map((q) => `
      <div class="list-item" style="align-items:flex-start">
        <div class="grow"><div class="prose small">${md(q.question_text)}</div><div class="small">${meta(q)}</div></div>
        <button class="btn btn-sm" data-add="${q.id}">${icon('plus')}</button>
      </div>`).join('')}</div>` : empty('bank', bank.length ? 'Semua soal yang cocok sudah ditambahkan' : 'Bank soal kosong. Klik "Soal baru".');
    box.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => { selected.push(b.dataset.add); dirty = true; renderAll(); }));
  };
  const renderAll = () => { renderSel(); renderBank(); };

  for (const k of Object.keys(f)) el.querySelector('#f' + k).addEventListener('input', (e) => { f[k] = e.target.value; renderBank(); });
  el.querySelector('#rand').addEventListener('click', () => {
    const pool = filtered(); const n = Math.min(+el.querySelector('#nRand').value || 0, pool.length);
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    selected.push(...pool.slice(0, n).map((q) => q.id)); dirty = true; renderAll();
    toast(`${n} soal acak ditambahkan`);
  });
  el.querySelector('#newQ').addEventListener('click', async () => {
    const q = await questionEditor(null, { subject: f.subject, topic: f.topic });
    if (q) { bank.unshift(q); byId[q.id] = q; selected.push(q.id); dirty = true; refreshFilters(); renderAll(); }
  });
  el.querySelector('#settings').addEventListener('input', () => { dirty = true; });

  el.querySelector('#save').addEventListener('click', async (e) => {
    const form = el.querySelector('#settings');
    if (!form.reportValidity()) return;
    const isPub = form.is_published.checked;
    if (isPub && !selected.length) return toast('Tambahkan minimal satu soal sebelum menerbitkan', 'error');
    const row = {
      title: form.title.value.trim(), description: form.description.value,
      time_limit_minutes: +form.time_limit_minutes.value || 0, max_attempts: +form.max_attempts.value || 0,
      opens_at: fromLocalInput(form.opens_at.value), closes_at: fromLocalInput(form.closes_at.value),
      shuffle_questions: form.shuffle_questions.checked, show_answers: form.show_answers.checked, is_published: isPub,
    };
    if (row.opens_at && row.closes_at && row.closes_at <= row.opens_at) return toast('Waktu ditutup harus setelah waktu dibuka', 'error');
    e.target.disabled = true;
    try {
      unwrap(await sb.from('quizzes').update(row).eq('id', id));
      unwrap(await sb.from('quiz_questions').delete().eq('quiz_id', id));
      if (selected.length) unwrap(await sb.from('quiz_questions').insert(selected.map((qid, i) => ({ quiz_id: id, question_id: qid, position: i }))));
      dirty = false;
      toast(isPub ? 'Kuis disimpan & diterbitkan ✅' : 'Kuis disimpan sebagai draf', 'success');
    } catch (err) { showError(err); }
    finally { e.target.disabled = false; }
  });
  el.querySelector('#del').addEventListener('click', async () => {
    if (!(await confirmDialog('Hapus kuis ini beserta seluruh hasil siswa?'))) return;
    unwrap(await sb.from('quizzes').delete().eq('id', id));
    dirty = false; toast('Kuis dihapus'); navigate(`/class/${quiz.class_id}?tab=quizzes`);
  });

  const warn = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', warn);
  setCleanup(() => window.removeEventListener('beforeunload', warn));

  refreshFilters();
  renderAll();
}
