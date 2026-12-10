<?php
// SmartLearn REST API — router
// Semua permintaan: POST api/?a=<aksi> dengan body JSON. Unduhan file: GET api/?a=file&id=<id>
declare(strict_types=1);

require __DIR__ . '/lib.php';
require __DIR__ . '/handlers/auth.php';
require __DIR__ . '/handlers/classes.php';
require __DIR__ . '/handlers/content.php';
require __DIR__ . '/handlers/bank.php';
require __DIR__ . '/handlers/quiz.php';
require __DIR__ . '/handlers/analytics.php';

header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');
header('Cache-Control: no-store');

$action = (string) ($_GET['a'] ?? '');

try {
    if ($action === 'file' && $_SERVER['REQUEST_METHOD'] === 'GET') { file_download(); exit; }
    if ($action === 'health') { db(); respond(['ok' => true, 'php' => PHP_VERSION]); }

    if ($_SERVER['REQUEST_METHOD'] !== 'POST') fail('Metode tidak diizinkan', 405);
    // Proteksi CSRF: header khusus ini tidak dapat dikirim oleh form/situs lain tanpa izin CORS
    if (($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'SmartLearn') fail('Permintaan tidak valid', 403);

    $routes = [
        // auth
        'me' => 'auth_me', 'register' => 'auth_register', 'login' => 'auth_login', 'logout' => 'auth_logout',
        'profile_update' => 'auth_profile_update', 'password_change' => 'auth_password_change',
        // dashboard
        'dashboard_teacher' => 'dashboard_teacher', 'dashboard_student' => 'dashboard_student',
        // kelas
        'classes_list' => 'classes_list', 'class_get' => 'class_get', 'class_save' => 'class_save', 'class_delete' => 'class_delete',
        'class_join' => 'class_join', 'class_leave' => 'class_leave', 'members_list' => 'members_list', 'member_remove' => 'member_remove',
        'member_reset_password' => 'member_reset_password',
        // materi, tugas, file
        'materials_list' => 'materials_list', 'material_get' => 'material_get', 'material_save' => 'material_save', 'material_delete' => 'material_delete',
        'assignments_list' => 'assignments_list', 'assignment_get' => 'assignment_get', 'assignment_save' => 'assignment_save', 'assignment_delete' => 'assignment_delete',
        'submission_save' => 'submission_save', 'submission_grade' => 'submission_grade', 'upload' => 'file_upload',
        // bank soal
        'questions_list' => 'questions_list', 'question_save' => 'question_save', 'question_delete' => 'question_delete', 'questions_import' => 'questions_import',
        // kuis
        'quizzes_list' => 'quizzes_list', 'quiz_create' => 'quiz_create', 'quiz_get_edit' => 'quiz_get_edit', 'quiz_save' => 'quiz_save',
        'quiz_delete' => 'quiz_delete', 'quiz_info' => 'quiz_info', 'quiz_start' => 'quiz_start', 'quiz_save_progress' => 'quiz_save_progress',
        'quiz_submit' => 'quiz_submit', 'attempt_result' => 'attempt_result', 'quiz_results' => 'quiz_results', 'attempt_delete' => 'attempt_delete',
        // analitik
        'analytics_student' => 'analytics_student', 'analytics_class' => 'analytics_class',
    ];
    if (!isset($routes[$action])) fail('Aksi tidak dikenal', 404);
    respond(($routes[$action])());
} catch (ApiError $e) {
    respond_error($e->getMessage(), $e->getCode() ?: 400);
} catch (Throwable $e) {
    error_log('SmartLearn API error: ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    respond_error(cfg_debug() ? $e->getMessage() : 'Terjadi kesalahan pada server', 500);
}

function cfg_debug(): bool { try { return (bool) cfg('debug', false); } catch (Throwable) { return false; } }

function respond($data): never {
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['ok' => true, 'data' => $data], JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION);
    exit;
}
function respond_error(string $msg, int $code): never {
    http_response_code($code >= 400 && $code < 600 ? $code : 400);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['ok' => false, 'error' => $msg], JSON_UNESCAPED_UNICODE);
    exit;
}
