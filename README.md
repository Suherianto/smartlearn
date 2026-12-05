# SmartLearn — Smart Learning Platform

Platform pembelajaran berbasis web untuk **guru dan siswa**. Gratis di-hosting, memakai database **Supabase**, dan bisa dibuka di semua perangkat (HP Android/iOS, tablet, laptop). Aplikasi juga bisa **di-install seperti aplikasi biasa** (PWA).

## Fitur

| # | Fitur | Guru | Siswa |
|---|-------|------|-------|
| 1 | **Materi & tugas digital** | Membuat materi (teks Markdown, video YouTube, lampiran file), membuat tugas dengan tenggat, menilai dan memberi umpan balik, ekspor nilai ke CSV | Membaca materi, mengumpulkan tugas (teks + file), melihat nilai dan umpan balik |
| 2 | **Kuis interaktif** | Menyusun kuis dari bank soal, mengatur timer, jumlah percobaan, jadwal buka/tutup, pengacakan soal | Mengerjakan kuis dengan timer, navigasi soal, jawaban tersimpan otomatis (aman jika koneksi putus atau halaman dimuat ulang) |
| 3 | **Bank soal** | 4 tipe soal (pilihan ganda, jawaban ganda, benar/salah, isian singkat), mapel, topik, tingkat kesulitan, pembahasan, impor/ekspor CSV | — |
| 4 | **Penilaian otomatis** | Nilai langsung tersedia, analisis butir soal | Nilai, kunci jawaban, dan pembahasan langsung setelah kuis dikirim |
| 5 | **Analisis perkembangan belajar** | Dasbor kelas, rata-rata per kuis, penguasaan topik, 10 soal tersulit, daftar siswa yang perlu perhatian, detail per siswa | Grafik tren nilai, penguasaan per topik, rekomendasi topik yang perlu dipelajari ulang |

## Arsitektur

```
Browser (HP / Laptop / Tablet, PWA)
  │  HTML + CSS + JavaScript (tanpa proses build)
  │  Hosting statis gratis: Netlify / Vercel / Cloudflare Pages / GitHub Pages
  ▼
Supabase (paket gratis)
  ├─ Auth        → login email + kata sandi, reset kata sandi
  ├─ PostgreSQL  → data + Row Level Security (izin akses di level database)
  ├─ RPC (fungsi SQL) → mulai/kirim kuis, PENILAIAN OTOMATIS, analitik
  └─ Storage     → file materi, tugas, dan jawaban siswa (bucket "files")
```

**Keamanan penilaian:** kunci jawaban **tidak pernah dikirim ke browser siswa**. Siswa menerima soal lewat fungsi `start_quiz` (tanpa kunci), lalu jawaban dinilai di server oleh `submit_quiz`. Batas waktu juga dicek di server: kalau waktu sudah habis, yang dinilai adalah jawaban terakhir yang tersimpan sebelum waktu habis. Siswa tidak bisa mengubah nilainya sendiri, tidak bisa mengubah role menjadi guru, dan tidak bisa melihat data kelas lain. Semua ini sudah diuji dengan PostgreSQL 16.

## Struktur folder

```
smart-learning/
├── index.html              # halaman utama (SPA)
├── manifest.webmanifest    # konfigurasi PWA
├── sw.js                   # service worker (cache offline)
├── css/style.css           # tampilan responsif + mode gelap
├── icons/                  # ikon aplikasi
├── js/
│   ├── config.js           # ← ISI URL & KEY SUPABASE DI SINI
│   ├── app.js              # router & layout
│   ├── supabase.js         # koneksi Supabase, upload file
│   ├── ui.js               # komponen UI (modal, toast, dll.)
│   └── pages/              # halaman: auth, dashboard, classes, class-detail,
│                           # material, assignment, bank, quiz-editor,
│                           # quiz-take, attempt, quiz-results, analytics, profile
├── supabase/schema.sql     # skema database lengkap (tabel, RLS, fungsi)
└── contoh-bank-soal.csv    # contoh file impor soal
```

---

## Cara menjalankan (± 15 menit)

### Langkah 1 — Siapkan Supabase (gratis)

1. Daftar di **https://supabase.com**, lalu klik **New project**. Pilih region **Southeast Asia (Singapore)** agar aplikasi cepat diakses dari Indonesia.
2. Buka **SQL Editor → New query**, tempel **seluruh isi** `supabase/schema.sql`, lalu klik **Run**. Proses ini membuat semua tabel, aturan keamanan, fungsi, dan bucket penyimpanan file.
3. Buka **Project Settings → API** dan salin dua nilai ini:
   - **Project URL** (contoh: `https://abcdxyz.supabase.co`)
   - **anon public key**
4. Buka **Authentication → URL Configuration**:
   - Isi **Site URL** dengan alamat website Anda setelah di-hosting (contoh: `https://smartlearn-sekolahku.netlify.app`).
   - Tambahkan alamat yang sama di **Redirect URLs**. Untuk uji coba lokal, tambahkan juga `http://localhost:8000`.
5. *(Opsional)* Jika tidak ingin pengguna wajib mengonfirmasi email saat mendaftar, buka **Authentication → Providers → Email** lalu matikan **Confirm email**.

### Langkah 2 — Hubungkan aplikasi

Edit `js/config.js`:

```js
export const SUPABASE_URL = 'https://abcdxyz.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOi...';
```

> `anon key` memang aman dipasang di frontend. Keamanan data dijaga oleh Row Level Security di database. **Jangan pernah** memasang `service_role key` di frontend.

### Langkah 3 — Coba di komputer sendiri

```bash
cd smart-learning
```

```bash
python3 -m http.server 8000
```

Setelah itu buka http://localhost:8000. Bisa juga memakai `npx serve` atau ekstensi Live Server di VS Code.

### Langkah 4 — Hosting gratis (pilih salah satu)

**A. Netlify (paling mudah, tanpa Git)**
1. Buka https://app.netlify.com/drop
2. Seret (drag & drop) folder `smart-learning` ke halaman tersebut.
3. Website langsung online, contohnya `https://nama-acak.netlify.app`. Nama situs bisa diganti di Site settings.

**B. Vercel**
1. Unggah folder ini ke GitHub.
2. Di https://vercel.com klik **Add New → Project**, lalu pilih repo tersebut. Framework: **Other**, tanpa build command.

**C. Cloudflare Pages**
Buka **Workers & Pages → Create → Pages → Upload assets**, lalu unggah folder ini.

**D. GitHub Pages**
Unggah ke repo GitHub, lalu buka **Settings → Pages → Deploy from branch → main / root**.

Setelah situs online, **perbarui Site URL dan Redirect URLs di Supabase** (Langkah 1.4) agar email konfirmasi dan reset kata sandi mengarah ke situs Anda.

### Langkah 5 — Install di HP

Buka situs di Chrome (Android) lalu pilih menu **⋮ → Tambahkan ke layar utama / Install app**. Di iPhone, buka lewat Safari lalu pilih **Bagikan → Tambah ke Layar Utama**.

---

## Panduan penggunaan singkat

**Guru**
1. Daftar sebagai **Guru**, lalu buka **Kelas → Buat Kelas**. Bagikan **kode kelas** (6 karakter) kepada siswa.
2. Buka **Bank Soal → Tambah Soal**, atau **Impor CSV** (lihat `contoh-bank-soal.csv`). Isi kolom **topik** dengan rapi karena kolom ini dipakai untuk analisis penguasaan.
3. Di dalam kelas, buka tab **Kuis → Buat Kuis**. Pilih soal dari bank (bisa juga memakai tombol **Acak**), atur timer dan percobaan, centang **Terbitkan**, lalu **Simpan**.
4. Buat **Materi** dan **Tugas**, lalu nilai tugas dari halaman tugas.
5. Pantau perkembangan di menu **Analitik**. Siswa bertanda ⚠️ perlu perhatian.

**Siswa**
1. Daftar sebagai **Siswa**, lalu buka **Kelas → Gabung Kelas** dan masukkan kode dari guru.
2. Pelajari materi, kumpulkan tugas, dan kerjakan kuis.
3. Lihat nilai, pembahasan, dan rekomendasi belajar di menu **Analitik**.

### Format CSV bank soal

| kolom | isi |
|-------|-----|
| tipe | `mcq` (pilihan ganda), `multi` (jawaban ganda), `tf` (benar/salah), `short` (isian) |
| mapel, topik | teks bebas |
| kesulitan | `mudah` / `sedang` / `sulit` |
| pertanyaan | teks soal (mendukung Markdown) |
| pilihan_a … pilihan_e | pilihan jawaban (untuk mcq/multi) |
| jawaban | mcq: `b` · multi: `a\|c` · tf: `benar`/`salah` · short: `Jakarta\|DKI Jakarta` |
| poin | angka |
| pembahasan | opsional |

---

## Batas paket gratis Supabase (perlu diketahui)

- Database 500 MB, Storage 1 GB, 50.000 pengguna aktif per bulan. Kapasitas ini cukup untuk satu sekolah.
- **Project yang tidak dipakai selama 7 hari akan di-pause.** Aktifkan lagi dari dashboard Supabase dengan menekan "Restore". Agar tidak ter-pause, pastikan aplikasi dipakai rutin.
- Batas email bawaan Supabase cukup ketat (beberapa email per jam). Untuk banyak pendaftar sekaligus, matikan **Confirm email** (Langkah 1.5) atau pasang SMTP sendiri (Authentication → SMTP Settings).
- Ukuran unggahan dibatasi 20 MB per file di aplikasi. Nilainya bisa diubah di `js/config.js`.

## Catatan & pengembangan lanjutan

- Saat mendaftar, siapa pun bisa memilih role **Guru**. Untuk sekolah yang butuh kontrol lebih ketat, ubah role lewat SQL Editor:
  `update profiles set role = 'teacher' where id = '<uuid>';`
  Kemudian hapus pilihan "Guru" dari form pendaftaran di `js/pages/auth.js`.
- File di bucket `files` dapat dibaca oleh pengguna yang sudah login dan mengetahui path file (path memuat UUID dan timestamp sehingga sulit ditebak). Jika butuh isolasi penuh per kelas, perketat policy `files_read_auth`.
- Ide fitur berikutnya: notifikasi tugas, forum diskusi kelas, soal esai dengan rubrik, dan ekspor rapor PDF.
