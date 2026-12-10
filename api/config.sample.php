<?php
// Salin file ini menjadi api/config.php (atau ../smartlearn-config.php di luar public_html), lalu isi.
// Data database: hPanel → Databases → Management.
return [
    'db_host' => 'localhost',
    'db_port' => 3306,
    'db_name' => 'u000000000_smartlearn',
    'db_user' => 'u000000000_smartlearn',
    'db_pass' => 'GANTI-DENGAN-PASSWORD-DATABASE',

    // Kode rahasia untuk mendaftar sebagai GURU. Kosongkan ('') jika siapa pun boleh mendaftar sebagai guru.
    'teacher_code' => 'GANTI-KODE-GURU',

    'max_upload_mb' => 20,
    // Folder penyimpanan file unggahan (default: data/ di samping folder api). Boleh di luar public_html.
    'data_dir' => null,
    'debug' => false,
];
