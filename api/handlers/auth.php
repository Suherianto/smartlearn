<?php
declare(strict_types=1);

function auth_me() { return me(); }

function auth_register() {
    $name = arg_str('full_name', 100, true);
    $email = strtolower((string) arg_str('email', 190, true));
    $pass = (string) arg('password', '');
    $role = arg('role') === 'teacher' ? 'teacher' : 'student';
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) fail('Format email tidak valid');
    if (strlen($pass) < 6) fail('Kata sandi minimal 6 karakter');
    if ($role === 'teacher') {
        $code = (string) cfg('teacher_code', '');
        if ($code !== '' && !hash_equals($code, trim((string) arg('teacher_code', '')))) fail('Kode pendaftaran guru salah. Minta kode kepada admin sekolah.', 403);
    }
    if (val('SELECT 1 FROM users WHERE email = ?', [$email])) fail('Email sudah terdaftar');
    $id = insert('INSERT INTO users (email, password_hash, full_name, role) VALUES (?, ?, ?, ?)',
        [$email, password_hash($pass, PASSWORD_DEFAULT), $name, $role]);
    login_user($id);
    return row('SELECT id, email, full_name, role, school, created_at FROM users WHERE id = ?', [$id]);
}

function auth_login() {
    $email = strtolower((string) arg_str('email', 190, true));
    $pass = (string) arg('password', '');
    // pembatasan percobaan: maks 8 gagal per email / 30 per IP dalam 15 menit
    $since = gmdate('Y-m-d H:i:s', time() - 900);
    if ((int) val('SELECT COUNT(*) FROM login_failures WHERE email = ? AND at > ?', [$email, $since]) >= 8
        || (int) val('SELECT COUNT(*) FROM login_failures WHERE ip = ? AND at > ?', [client_ip(), $since]) >= 30) {
        fail('Terlalu banyak percobaan masuk. Coba lagi dalam 15 menit.', 429);
    }
    $u = row('SELECT id, password_hash FROM users WHERE email = ?', [$email]);
    if (!$u || !password_verify($pass, $u['password_hash'])) {
        q('INSERT INTO login_failures (email, ip) VALUES (?, ?)', [$email, client_ip()]);
        if (random_int(1, 50) === 1) q('DELETE FROM login_failures WHERE at < ?', [gmdate('Y-m-d H:i:s', time() - 86400)]);
        fail('Email atau kata sandi salah', 401);
    }
    if (password_needs_rehash($u['password_hash'], PASSWORD_DEFAULT)) {
        q('UPDATE users SET password_hash = ? WHERE id = ?', [password_hash($pass, PASSWORD_DEFAULT), $u['id']]);
    }
    q('DELETE FROM login_failures WHERE email = ?', [$email]);
    login_user((int) $u['id']);
    return row('SELECT id, email, full_name, role, school, created_at FROM users WHERE id = ?', [$u['id']]);
}

function auth_logout() {
    start_session();
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $p = session_get_cookie_params();
        setcookie(session_name(), '', ['expires' => time() - 3600, 'path' => $p['path'], 'secure' => $p['secure'], 'httponly' => true, 'samesite' => 'Lax']);
    }
    session_destroy();
    return true;
}

function auth_profile_update() {
    $id = uid();
    q('UPDATE users SET full_name = ?, school = ? WHERE id = ?', [arg_str('full_name', 100, true), arg_str('school', 150), $id]);
    return row('SELECT id, email, full_name, role, school, created_at FROM users WHERE id = ?', [$id]);
}

function auth_password_change() {
    $id = uid();
    $cur = (string) arg('current_password', '');
    $new = (string) arg('new_password', '');
    if (strlen($new) < 6) fail('Kata sandi baru minimal 6 karakter');
    $hash = (string) val('SELECT password_hash FROM users WHERE id = ?', [$id]);
    if (!password_verify($cur, $hash)) fail('Kata sandi lama salah', 403);
    q('UPDATE users SET password_hash = ? WHERE id = ?', [password_hash($new, PASSWORD_DEFAULT), $id]);
    session_regenerate_id(true);
    return true;
}
