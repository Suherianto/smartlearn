import { sb, unwrap, uid } from '../supabase.js';
import { esc, icon, empty, modal, toast, confirmDialog, md, parseCSV, downloadCSV, showError } from '../ui.js';

export const TYPES = { mcq: 'Pilihan ganda', multi: 'Jawaban ganda', tf: 'Benar / Salah', short: 'Isian singkat' };
export const DIFF = { mudah: 'Mudah', sedang: 'Sedang', sulit: 'Sulit' };
const diffBadge = (d) => `<span class="badge ${d === 'mudah' ? 'badge-good' : d === 'sulit' ? 'badge-bad' : 'badge-warn'}">${DIFF[d] || d}</span>`;
const KEYS = 'abcdefghij';

export function answerText(q, ans = q.answer) {
  if (ans === null || ans === undefined) return '—';
  if (q.type === 'tf') return ans === true || ans === 'true' ? 'Benar' : 'Salah';
  if (q.type === 'short') return Array.isArray(ans) ? ans.join(' / ') : String(ans);
  const ids = Array.isArray(ans) ? ans : [ans];
  return ids.map((id) => {
    const o = (q.options || []).find((x) => x.id === id);
    return o ? `${id.toUpperCase()}. ${o.text}` : id;
  }).join(', ');
}

/* ===================== Halaman Bank Soal ===================== */
export async function bankPage(el) {
  const all = unwrap(await sb.from('questions').select('*').order('created_at', { ascending: false }));
  const subjects = [...new Set(all.map((q) => q.subject))].sort();
  const topics = [...new Set(all.map((q) => q.topic))].sort();
  const f = { q: '', subject: '', topic: '', difficulty: '', type: '' };

  el.innerHTML = `
    <div class="page-head">
      <div><h1>Bank Soal</h1><p class="muted">${all.length} soal tersimpan · gunakan ulang di banyak kuis</p></div>
      <div class="row">
        <button class="btn btn-ghost" id="import">${icon('upload')} Impor CSV</button>
        <button class="btn btn-ghost" id="export">${icon('download')} Ekspor</button>
        <button class="btn" id="add">${icon('plus')} Tambah Soal</button>
      </div>
    </div>
    <div class="card" style="margin-bottom:16px">
      <div class="grid filters">
        <input type="search" id="fq" placeholder="Cari soal...">
        <select id="fsubject"><option value="">Semua mapel</option>${subjects.map((s) => `<option>${esc(s)}</option>`).join('')}</select>
        <select id="ftopic"><option value="">Semua topik</option>${topics.map((s) => `<option>${esc(s)}</option>`).join('')}</select>
        <select id="fdifficulty"><option value="">Semua tingkat</option>${Object.entries(DIFF).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
        <select id="ftype"><option value="">Semua tipe</option>${Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      </div>
    </div>
    <div class="card"><div id="qlist"></div></div>`;

  const list = el.querySelector('#qlist');
  const renderList = () => {
    const s = f.q.toLowerCase();
    const items = all.filter((q) => (!s || q.question_text.toLowerCase().includes(s) || q.topic.toLowerCase().includes(s))
      && (!f.subject || q.subject === f.subject) && (!f.topic || q.topic === f.topic)
      && (!f.difficulty || q.difficulty === f.difficulty) && (!f.type || q.type === f.type));
    list.innerHTML = items.length ? `<div class="small muted" style="margin-bottom:6px">${items.length} soal</div><div class="list">${items.map((q) => `
      <div class="list-item" style="align-items:flex-start">
        <div class="grow">
          <div class="row small" style="margin-bottom:6px">
            <span class="badge badge-primary">${TYPES[q.type]}</span>${diffBadge(q.difficulty)}
            <span class="badge">${esc(q.subject)} · ${esc(q.topic)}</span><span class="badge">${Number(q.points)} poin</span>
          </div>
          <div class="prose">${md(q.question_text)}</div>
          <div class="small muted">Kunci: <b style="color:var(--good)">${esc(answerText(q))}</b></div>
        </div>
        <button class="icon-btn" data-edit="${q.id}" title="Edit">${icon('edit')}</button>
        <button class="icon-btn" data-del="${q.id}" title="Hapus">${icon('trash')}</button>
      </div>`).join('')}</div>`
      : empty('bank', all.length ? 'Tidak ada soal yang cocok dengan filter' : 'Bank soal masih kosong. Tambahkan soal pertama Anda!');
    list.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', async () => {
      const q = all.find((x) => x.id === b.dataset.edit);
      const saved = await questionEditor(q);
      if (saved) { Object.assign(q, saved); renderList(); }
    }));
    list.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      if (!(await confirmDialog('Hapus soal ini? Soal juga akan terhapus dari kuis yang memakainya.'))) return;
      unwrap(await sb.from('questions').delete().eq('id', b.dataset.del));
      all.splice(all.findIndex((x) => x.id === b.dataset.del), 1);
      toast('Soal dihapus'); renderList();
    }));
  };
  for (const k of Object.keys(f)) {
    el.querySelector('#f' + k).addEventListener('input', (e) => { f[k] = e.target.value; renderList(); });
  }
  el.querySelector('#add').addEventListener('click', async () => {
    const saved = await questionEditor(null, { subject: f.subject, topic: f.topic });
    if (saved) { all.unshift(saved); renderList(); }
  });
  el.querySelector('#export').addEventListener('click', () => downloadCSV('bank-soal.csv', [CSV_HEAD, ...all.map(toCSVRow)]));
  el.querySelector('#import').addEventListener('click', async () => { if (await importCSV()) bankPage(el); });
  renderList();
}

/* ===================== Editor Soal ===================== */
export function questionEditor(q = null, defaults = {}) {
  const isNew = !q;
  q = q ? structuredClone(q) : {
    type: 'mcq', subject: defaults.subject || 'Umum', topic: defaults.topic || 'Umum', difficulty: 'sedang', points: 1,
    question_text: '', explanation: '',
    options: [{ id: 'a', text: '' }, { id: 'b', text: '' }, { id: 'c', text: '' }, { id: 'd', text: '' }], answer: 'a',
  };
  return modal({
    title: isNew ? 'Tambah Soal' : 'Edit Soal', wide: true,
    body: `
      <div class="grid grid-2">
        <div class="field"><label>Tipe soal</label><select name="type">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${q.type === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="field"><label>Tingkat kesulitan</label><select name="difficulty">${Object.entries(DIFF).map(([k, v]) => `<option value="${k}" ${q.difficulty === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="field"><label>Mata pelajaran</label><input name="subject" type="text" required maxlength="60" value="${esc(q.subject)}"></div>
        <div class="field"><label>Topik / KD</label><input name="topic" type="text" required maxlength="80" value="${esc(q.topic)}"><div class="help">Dipakai untuk analisis penguasaan per topik</div></div>
      </div>
      <div class="field"><label>Pertanyaan</label><textarea name="question_text" required placeholder="Tulis pertanyaan (mendukung Markdown & gambar: ![](https://...))">${esc(q.question_text)}</textarea></div>
      <div id="answerArea"></div>
      <div class="grid grid-2">
        <div class="field"><label>Poin</label><input name="points" type="number" min="0.5" step="0.5" required value="${Number(q.points)}"></div>
      </div>
      <div class="field"><label>Pembahasan (opsional)</label><textarea name="explanation" style="min-height:70px" placeholder="Ditampilkan ke siswa setelah kuis selesai">${esc(q.explanation)}</textarea></div>`,
    onMount: (form) => {
      const area = form.querySelector('#answerArea');
      const typeSel = form.querySelector('[name=type]');
      const draw = () => {
        const t = q.type;
        if (t === 'mcq' || t === 'multi') {
          if (!q.options?.length) q.options = [{ id: 'a', text: '' }, { id: 'b', text: '' }];
          const correct = new Set(Array.isArray(q.answer) ? q.answer : [q.answer]);
          area.innerHTML = `
            <label>Pilihan jawaban <span class="muted small">(${t === 'mcq' ? 'tandai satu jawaban benar' : 'tandai semua jawaban benar'})</span></label>
            ${q.options.map((o, i) => `
              <div class="opt-row">
                <input type="${t === 'mcq' ? 'radio' : 'checkbox'}" name="correct" value="${o.id}" ${correct.has(o.id) ? 'checked' : ''} title="Jawaban benar">
                <span class="key">${o.id.toUpperCase()}</span>
                <input type="text" data-opt="${i}" value="${esc(o.text)}" placeholder="Pilihan ${o.id.toUpperCase()}" required>
                <button type="button" class="icon-btn" data-rm="${i}" ${q.options.length <= 2 ? 'disabled' : ''}>${icon('x')}</button>
              </div>`).join('')}
            ${q.options.length < KEYS.length ? `<button type="button" class="btn btn-ghost btn-sm" id="addOpt">${icon('plus')} Tambah pilihan</button>` : ''}`;
          area.querySelectorAll('[data-opt]').forEach((inp) => inp.addEventListener('input', () => { q.options[+inp.dataset.opt].text = inp.value; }));
          area.querySelectorAll('[name=correct]').forEach((c) => c.addEventListener('change', () => {
            const sel = [...area.querySelectorAll('[name=correct]:checked')].map((x) => x.value);
            q.answer = t === 'mcq' ? sel[0] : sel;
          }));
          area.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => {
            q.options.splice(+b.dataset.rm, 1);
            q.options = q.options.map((o, i) => ({ ...o, id: KEYS[i] }));
            q.answer = t === 'mcq' ? 'a' : [];
            draw();
          }));
          area.querySelector('#addOpt')?.addEventListener('click', () => { q.options.push({ id: KEYS[q.options.length], text: '' }); draw(); });
        } else if (t === 'tf') {
          const v = q.answer === true || q.answer === 'true';
          area.innerHTML = `<div class="field"><label>Jawaban benar</label><div class="row">
            <label class="check"><input type="radio" name="tf" value="true" ${v ? 'checked' : ''}> Benar</label>
            <label class="check"><input type="radio" name="tf" value="false" ${!v ? 'checked' : ''}> Salah</label></div></div>`;
          area.querySelectorAll('[name=tf]').forEach((r) => r.addEventListener('change', () => { q.answer = r.value === 'true'; }));
        } else {
          const list = Array.isArray(q.answer) ? q.answer : [];
          area.innerHTML = `<div class="field"><label>Jawaban yang diterima</label>
            <textarea name="short" style="min-height:70px" required placeholder="Satu jawaban per baris, mis.\nJakarta\nDKI Jakarta">${esc(list.join('\n'))}</textarea>
            <div class="help">Tidak membedakan huruf besar/kecil dan spasi berlebih</div></div>`;
          area.querySelector('[name=short]').addEventListener('input', (e) => { q.answer = e.target.value.split('\n').map((s) => s.trim()).filter(Boolean); });
        }
      };
      typeSel.addEventListener('change', () => {
        const prev = q.type; q.type = typeSel.value;
        if (q.type === 'tf') q.answer = true;
        else if (q.type === 'short') q.answer = [];
        else if (q.type === 'mcq') q.answer = Array.isArray(q.answer) && prev === 'multi' ? (q.answer[0] || 'a') : 'a';
        else q.answer = typeof q.answer === 'string' && prev === 'mcq' ? [q.answer] : [];
        draw();
      });
      draw();
    },
    onSubmit: async (form) => {
      const row = {
        type: q.type, subject: form.subject.value.trim(), topic: form.topic.value.trim(),
        difficulty: form.difficulty.value, points: Number(form.points.value),
        question_text: form.question_text.value.trim(), explanation: form.explanation.value.trim() || null,
        options: q.type === 'mcq' || q.type === 'multi' ? q.options.map((o) => ({ id: o.id, text: o.text.trim() })) : [],
        answer: q.answer,
      };
      const err = validate(row);
      if (err) { toast(err, 'error'); return false; }
      const saved = q.id
        ? unwrap(await sb.from('questions').update(row).eq('id', q.id).select().single())
        : unwrap(await sb.from('questions').insert({ ...row, teacher_id: uid() }).select().single());
      toast('Soal disimpan', 'success');
      return saved;
    },
  });
}

function validate(r) {
  if (!r.question_text) return 'Pertanyaan wajib diisi';
  if (r.type === 'mcq' || r.type === 'multi') {
    if (r.options.length < 2) return 'Minimal 2 pilihan';
    if (r.options.some((o) => !o.text)) return 'Semua pilihan harus diisi';
    if (r.type === 'mcq' && !r.options.some((o) => o.id === r.answer)) return 'Tandai satu jawaban benar';
    if (r.type === 'multi' && (!Array.isArray(r.answer) || !r.answer.length)) return 'Tandai minimal satu jawaban benar';
  }
  if (r.type === 'short' && (!Array.isArray(r.answer) || !r.answer.length)) return 'Isi minimal satu jawaban yang diterima';
  return null;
}

/* ===================== Impor / Ekspor CSV ===================== */
const CSV_HEAD = ['tipe', 'mapel', 'topik', 'kesulitan', 'pertanyaan', 'pilihan_a', 'pilihan_b', 'pilihan_c', 'pilihan_d', 'pilihan_e', 'jawaban', 'poin', 'pembahasan'];
function toCSVRow(q) {
  const opts = KEYS.slice(0, 5).split('').map((k) => q.options?.find((o) => o.id === k)?.text || '');
  let ans = q.answer;
  if (q.type === 'tf') ans = ans === true ? 'benar' : 'salah';
  else if (Array.isArray(ans)) ans = ans.join('|');
  return [q.type, q.subject, q.topic, q.difficulty, q.question_text, ...opts, ans, q.points, q.explanation || ''];
}
function fromCSVRow(r) {
  const [type, subject, topic, difficulty, text, a, b, c, d, e, ans, points, expl] = r.map((x) => (x ?? '').trim());
  const t = ({ pg: 'mcq', pilihan_ganda: 'mcq', bs: 'tf', benar_salah: 'tf', isian: 'short', ganda: 'multi' })[type.toLowerCase()] || type.toLowerCase();
  if (!TYPES[t]) throw new Error(`Tipe "${type}" tidak dikenal`);
  const options = t === 'mcq' || t === 'multi' ? [a, b, c, d, e].map((x, i) => ({ id: KEYS[i], text: x })).filter((o) => o.text) : [];
  let answer;
  if (t === 'mcq') answer = ans.toLowerCase();
  else if (t === 'multi') answer = ans.toLowerCase().split(/[|,\s]+/).filter(Boolean);
  else if (t === 'tf') answer = /^(benar|true|b|ya|1)$/i.test(ans);
  else answer = ans.split('|').map((s) => s.trim()).filter(Boolean);
  const row = {
    type: t, subject: subject || 'Umum', topic: topic || 'Umum',
    difficulty: DIFF[difficulty.toLowerCase()] ? difficulty.toLowerCase() : 'sedang',
    question_text: text, options, answer, points: Number(points) || 1, explanation: expl || null, teacher_id: uid(),
  };
  const err = validate(row);
  if (err) throw new Error(err);
  return row;
}

function importCSV() {
  const example = [CSV_HEAD.join(','), 'mcq,Matematika,Aljabar,mudah,Hasil dari 2 + 3 adalah?,4,5,6,7,,b,1,2 + 3 = 5',
    'tf,IPA,Tata Surya,mudah,Matahari adalah sebuah bintang,,,,,,benar,1,', 'short,IPS,Geografi,sedang,Ibukota Indonesia?,,,,,,Jakarta|DKI Jakarta,2,',
    'multi,Matematika,Bilangan,sedang,Manakah bilangan prima?,2,4,5,9,,a|c,2,'].join('\n');
  return modal({
    title: 'Impor Soal dari CSV', wide: true, submitText: 'Impor',
    body: `
      <p class="small muted">Buat file di Excel/Google Sheets dengan kolom berikut, lalu simpan sebagai CSV. Tipe: <b>mcq</b> (pilihan ganda), <b>multi</b> (jawaban ganda, pisahkan dengan |), <b>tf</b> (benar/salah), <b>short</b> (isian, alternatif jawaban dipisah |).</p>
      <pre style="background:var(--surface-2);padding:10px;border-radius:8px;overflow-x:auto;font-size:.75rem">${esc(example)}</pre>
      <button type="button" class="btn btn-ghost btn-sm" id="tpl">${icon('download')} Unduh template</button>
      <div class="field" style="margin-top:14px"><label>File CSV</label><input type="file" name="file" accept=".csv,text/csv" required></div>
      <div id="preview" class="small"></div>`,
    onMount: (f) => {
      f.querySelector('#tpl').addEventListener('click', () => {
        const blob = new Blob(['﻿' + example], { type: 'text/csv' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'template-bank-soal.csv'; a.click();
      });
    },
    onSubmit: async (f) => {
      const text = await f.file.files[0].text();
      const rows = parseCSV(text);
      if (rows.length && rows[0][0].toLowerCase().trim() === 'tipe') rows.shift();
      const ok = []; const errs = [];
      rows.forEach((r, i) => { try { ok.push(fromCSVRow(r)); } catch (e) { errs.push(`Baris ${i + 2}: ${e.message}`); } });
      if (errs.length) {
        f.querySelector('#preview').innerHTML = `<div style="color:var(--bad)">${errs.slice(0, 10).map(esc).join('<br>')}${errs.length > 10 ? `<br>...dan ${errs.length - 10} lainnya` : ''}</div>`;
        if (!ok.length) return false;
        if (!confirm(`${errs.length} baris bermasalah. Impor ${ok.length} soal yang valid saja?`)) return false;
      }
      try {
        for (let i = 0; i < ok.length; i += 200) unwrap(await sb.from('questions').insert(ok.slice(i, i + 200)));
      } catch (e) { showError(e); return false; }
      toast(`${ok.length} soal berhasil diimpor`, 'success');
      return true;
    },
  });
}
