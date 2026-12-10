<?php
// SmartLearn — pustaka inti: konfigurasi, database, sesi, otorisasi, utilitas
declare(strict_types=1);
date_default_timezone_set('UTC');

const SCHEMA_VERSION = '1';

final class ApiError extends Exception {}

function fail(string $msg, int $code = 400): never { throw new ApiError($msg, $code); }

/* ---------------- Konfigurasi ---------------- */
function cfg(string $key, $default = null) {
    static $c = null;
    if ($c === null) {
        // config.php boleh diletakkan di luar public_html (lebih aman) atau di folder api/
        $candidates = [dirname(__DIR__, 2) . '/smartlearn-config.php', __DIR__ . '/config.php'];
        foreach ($candidates as $f) { if (is_file($f)) { $c = require $f; break; } }
        if (!is_array($c)) fail('Aplikasi belum dikonfigurasi. Salin api/config.sample.php menjadi api/config.php lalu isi data database.', 500);
    }
    return $c[$key] ?? $default;
}

/* ---------------- Database ---------------- */
function db(): PDO {
    static $pdo = null;
    if ($pdo) return $pdo;
    $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', cfg('db_host', 'localhost'), (int) cfg('db_port', 3306), cfg('db_name'));
    try {
        $pdo = new PDO($dsn, cfg('db_user'), cfg('db_pass'), [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::ATTR_STRINGIFY_FETCHES => false,
        ]);
    } catch (PDOException $e) {
        error_log('DB connect: ' . $e->getMessage());
        fail('Tidak dapat terhubung ke database. Periksa pengaturan di config.php.', 500);
    }
    $pdo->exec("SET time_zone = '+00:00'");
    ensure_schema($pdo);
    return $pdo;
}

function ensure_schema(PDO $pdo): void {
    $ok = false;
    try { $ok = $pdo->query("SELECT v FROM app_meta WHERE k = 'schema'")->fetchColumn() === SCHEMA_VERSION; } catch (PDOException) {}
    if ($ok) return;
    $sql = file_get_contents(__DIR__ . '/schema.sql');
    $sql = preg_replace('/^--.*$/m', '', $sql);
    foreach (array_filter(array_map('trim', explode(';', $sql))) as $stmt) $pdo->exec($stmt);
    $pdo->prepare("REPLACE INTO app_meta (k, v) VALUES ('schema', ?)")->execute([SCHEMA_VERSION]);
}

function q(string $sql, array $p = []): PDOStatement { $s = db()->prepare($sql); $s->execute($p); return $s; }
function rows(string $sql, array $p = []): array { return array_map('fix_row', q($sql, $p)->fetchAll()); }
function row(string $sql, array $p = []): ?array { $r = q($sql, $p)->fetch(); return $r ? fix_row($r) : null; }
function val(string $sql, array $p = []) { $v = q($sql, $p)->fetchColumn(); return $v === false ? null : $v; }
function insert(string $sql, array $p = []): int { q($sql, $p); return (int) db()->lastInsertId(); }

/** Ubah kolom *_at menjadi ISO-8601 UTC dan decode kolom *_json */
function fix_row(array $r): array {
    foreach ($r as $k => $v) {
        if ($v !== null && (str_ends_with($k, '_at') || $k === 'last_activity' || $k === 'date')) $r[$k] = iso($v);
        if (str_ends_with($k, '_json')) { $r[substr($k, 0, -5)] = $v === null ? null : json_decode($v, true); unset($r[$k]); }
    }
    return $r;
}
function iso(?string $v): ?string { return $v ? str_replace(' ', 'T', substr($v, 0, 19)) . 'Z' : null; }
/** ISO/datetime dari klien → DATETIME UTC untuk MySQL */
function to_db_dt($v): ?string {
    if ($v === null || $v === '') return null;
    $t = strtotime((string) $v);
    if ($t === false) fail('Format tanggal tidak valid');
    return gmdate('Y-m-d H:i:s', $t);
}
function now_db(): string { return gmdate('Y-m-d H:i:s'); }

/* ---------------- Input & output ---------------- */
function input(): array {
    static $in = null;
    if ($in === null) {
        $raw = file_get_contents('php://input') ?: '';
        $in = $raw !== '' && str_contains($_SERVER['CONTENT_TYPE'] ?? '', 'json') ? (json_decode($raw, true) ?? []) : $_POST;
        if (!is_array($in)) $in = [];
    }
    return $in;
}
function arg(string $k, $default = null) { $in = input(); return array_key_exists($k, $in) ? $in[$k] : $default; }
function arg_int(string $k): int { $v = arg($k); if (!is_numeric($v)) fail("Parameter $k tidak valid"); return (int) $v; }
function arg_str(string $k, int $max = 1000, bool $required = false): ?string {
    $v = arg($k);
    if ($v === null || (is_string($v) && trim($v) === '')) { if ($required) fail("Kolom $k wajib diisi"); return null; }
    if (!is_scalar($v)) fail("Parameter $k tidak valid");
    $v = trim((string) $v);
    if (mb_strlen($v) > $max) fail("Kolom $k terlalu panjang (maks $max karakter)");
    return $v;
}
function arg_bool(string $k, bool $default = false): bool { $v = arg($k, $default); return $v === true || $v === 1 || $v === '1' || $v === 'true'; }

/* ---------------- Sesi & autentikasi ---------------- */
function start_session(): void {
    if (session_status() === PHP_SESSION_ACTIVE) return;
    $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
    session_name('SLSESSID');
    session_set_cookie_params(['lifetime' => 60 * 60 * 24 * 30, 'path' => '/', 'secure' => $secure, 'httponly' => true, 'samesite' => 'Lax']);
    ini_set('session.gc_maxlifetime', (string) (60 * 60 * 24 * 30));
    ini_set('session.use_strict_mode', '1');
    session_start();
}
function me(): ?array {
    static $u = false;
    if ($u !== false) return $u;
    start_session();
    $id = $_SESSION['uid'] ?? null;
    $u = $id ? row('SELECT id, email, full_name, role, school, created_at FROM users WHERE id = ?', [$id]) : null;
    return $u;
}
function uid(): int { $u = me(); if (!$u) fail('Sesi berakhir, silakan masuk kembali', 401); return (int) $u['id']; }
function require_teacher(): int { $id = uid(); if (me()['role'] !== 'teacher') fail('Hanya untuk guru', 403); return $id; }
function login_user(int $id): void { start_session(); session_regenerate_id(true); $_SESSION['uid'] = $id; }

/* ---------------- Otorisasi ---------------- */
function is_class_teacher(int $cid): bool { return (bool) val('SELECT 1 FROM classes WHERE id = ? AND teacher_id = ?', [$cid, uid()]); }
function is_class_member(int $cid): bool { return (bool) val('SELECT 1 FROM class_members WHERE class_id = ? AND student_id = ?', [$cid, uid()]); }
function must_teach(int $cid): void { if (!is_class_teacher($cid)) fail('Anda tidak memiliki akses ke kelas ini', 403); }
function must_access(int $cid): bool {
    if (is_class_teacher($cid)) return true;
    if (is_class_member($cid)) return false;
    fail('Kelas tidak ditemukan atau Anda tidak memiliki akses', 404);
}

/* ---------------- Utilitas ---------------- */
function random_code(int $len = 6): string {
    $chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    $s = ''; for ($i = 0; $i < $len; $i++) $s .= $chars[random_int(0, strlen($chars) - 1)];
    return $s;
}
function client_ip(): string { return substr($_SERVER['REMOTE_ADDR'] ?? '0', 0, 64); }
function data_dir(): string {
    $d = cfg('data_dir') ?: dirname(__DIR__) . '/data';
    if (!is_dir($d . '/uploads') && !@mkdir($d . '/uploads', 0750, true)) fail('Folder penyimpanan file tidak dapat dibuat', 500);
    return $d;
}
