# SmartLearn: versi PHP + MySQL (Hostinger)

SmartLearn adalah platform pembelajaran berbasis web. Versi ini berjalan langsung di hosting PHP biasa (Hostinger, cPanel, dsb.) tanpa Supabase.

## Fitur
1. **Materi & tugas digital**: unggah materi (teks Markdown dan lampiran), tugas dengan tenggat, pengumpulan file, dan penilaian oleh guru.
2. **Kuis interaktif**: timer, acak soal/pilihan, simpan otomatis ke server, dan batas percobaan.
3. **Bank soal**: pilihan ganda, jawaban ganda, benar/salah, dan isian singkat. Bisa impor dari CSV (lihat `contoh-bank-soal.csv`).
4. **Penilaian otomatis**: kuis dinilai di server, sehingga kunci jawaban tidak pernah dikirim ke siswa.
5. **Analisis perkembangan**: grafik nilai per siswa dan per kelas, topik lemah, dan soal tersulit.

## Struktur
- `index.html`, `css/`, `js/`: frontend SPA (tanpa build step) dan PWA.
- `api/`: REST API PHP 8 (`api/?a=<aksi>`). Tabel dibuat otomatis dari `api/schema.sql` saat request pertama.
- `data/`: tempat file unggahan. Akses langsung diblokir; file hanya bisa diunduh lewat API dengan cek izin.

## Instalasi
1. Upload semua file ke `public_html` (atau deploy dari Git).
2. Buat database MySQL beserta user-nya.
3. Salin `api/config.sample.php` menjadi `api/config.php`, lalu isi:
   - `db_name`, `db_user`, `db_pass`, dan `db_host` (`localhost`)
   - `teacher_code`: kode rahasia yang wajib diisi saat mendaftar sebagai **guru**
   - `debug`: `false`

   `api/config.php` tidak ikut di-commit (ada di `.gitignore`). Sebagai alternatif, config bisa ditaruh di luar `public_html` sebagai `smartlearn-config.php`.
4. Buka situs, lalu daftar akun guru dengan kode guru tersebut.

## Catatan
- **Lupa sandi siswa:** guru membuka Kelas → tab Anggota → **Reset sandi**. Sandi sementara akan ditampilkan.
- **Backup:** cadangkan database dan folder `data/uploads/` secara berkala (Hostinger → Backups).
- **Keamanan:**
  - Login dibatasi setelah beberapa kali gagal.
  - Ada proteksi CSRF lewat header.
  - File berbahaya (`.php`, `.html`, `.js`, `.svg`) ditolak saat diunggah.
