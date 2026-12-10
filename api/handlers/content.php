<?php
declare(strict_types=1);

/* ---------------- File ---------------- */
const BLOCKED_EXT = ['php', 'phtml', 'php3', 'php4', 'php5', 'phar', 'cgi', 'pl', 'py', 'sh', 'exe', 'bat', 'htaccess', 'js', 'html', 'htm', 'svg'];

function file_upload() {
    $u = uid();
    $f = $_FILES['file'] ?? null;
    if (!$f || !is_uploaded_file($f['tmp_name'] ?? '')) {
        $err = $f['error'] ?? null;
        fail($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE ? 'File terlalu besar untuk server' : 'File tidak diterima');
    }
    $max = (int) cfg('max_upload_mb', 20) * 1024 * 1024;
    if ($f['size'] > $max) fail('Ukuran file maksimal ' . cfg('max_upload_mb', 20) . ' MB');
    $name = preg_replace('/[^\w.\- ()]+/u', '_', basename((string) $f['name'])) ?: 'file';
    $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
    if (in_array($ext, BLOCKED_EXT, true)) fail('Jenis file ini tidak diizinkan');
    $stored = bin2hex(random_bytes(16));
    if (!move_uploaded_file($f['tmp_name'], data_dir() . '/uploads/' . $stored)) fail('Gagal menyimpan file', 500);
    $mime = (function_exists('mime_content_type') ? @mime_content_type(data_dir() . '/uploads/' . $stored) : null) ?: 'application/octet-stream';
    $id = insert('INSERT INTO files (owner_id, original_name, stored_name, mime, size) VALUES (?, ?, ?, ?, ?)', [$u, mb_substr($name, 0, 255), $stored, $mime, (int) $f['size']]);
    return ['id' => $id, 'name' => $name];
}

function can_read_file(int $fid): bool {
    $u = uid();
    if (val('SELECT 1 FROM files WHERE id = ? AND owner_id = ?', [$fid, $u])) return true;
    // lampiran materi/tugas di kelas yang bisa diakses
    foreach (['materials', 'assignments'] as $t) {
        foreach (q("SELECT class_id, is_published FROM $t WHERE file_id = ?", [$fid])->fetchAll() as $r) {
            if (is_class_teacher((int) $r['class_id']) || ($r['is_published'] && is_class_member((int) $r['class_id']))) return true;
        }
    }
    // jawaban siswa: siswa itu sendiri atau guru kelasnya
    return (bool) val('SELECT 1 FROM submissions s JOIN assignments a ON a.id = s.assignment_id JOIN classes c ON c.id = a.class_id
                       WHERE s.file_id = ? AND (s.student_id = ? OR c.teacher_id = ?)', [$fid, $u, $u]);
}

function file_download(): void {
    try {
        $fid = (int) ($_GET['id'] ?? 0);
        $f = row('SELECT * FROM files WHERE id = ?', [$fid]);
        if (!$f || !can_read_file($fid)) { http_response_code(404); echo 'File tidak ditemukan'; return; }
        $path = data_dir() . '/uploads/' . $f['stored_name'];
        if (!is_file($path)) { http_response_code(404); echo 'File tidak ditemukan'; return; }
        $inline = preg_match('#^(image/(png|jpe?g|gif|webp)|application/pdf|video/mp4|audio/mpeg)$#', $f['mime']);
        header('Content-Type: ' . ($inline ? $f['mime'] : 'application/octet-stream'));
        header('Content-Length: ' . filesize($path));
        header("Content-Disposition: " . ($inline ? 'inline' : 'attachment') . "; filename*=UTF-8''" . rawurlencode($f['original_name']));
        header('Content-Security-Policy: sandbox');
        header('Cache-Control: private, max-age=3600');
        readfile($path);
    } catch (ApiError $e) {
        http_response_code($e->getCode() ?: 400); echo htmlspecialchars($e->getMessage());
    }
}

function own_file_or_null($fid): ?int {
    if ($fid === null || $fid === '' || $fid === false) return null;
    $fid = (int) $fid;
    if (!val('SELECT 1 FROM files WHERE id = ? AND owner_id = ?', [$fid, uid()])) fail('File tidak valid');
    return $fid;
}
function delete_file_if_unused(?int $fid): void {
    if (!$fid) return;
    foreach (['materials', 'assignments', 'submissions'] as $t) if (val("SELECT 1 FROM $t WHERE file_id = ?", [$fid])) return;
    $name = val('SELECT stored_name FROM files WHERE id = ?', [$fid]);
    if ($name) { @unlink(data_dir() . '/uploads/' . $name); q('DELETE FROM files WHERE id = ?', [$fid]); }
}

/* ---------------- Materi ---------------- */
function materials_list() {
    $cid = arg_int('class_id'); $own = must_access($cid);
    return rows('SELECT m.id, m.title, m.link_url, m.is_published, m.created_at, m.file_id, f.original_name AS file_name
                 FROM materials m LEFT JOIN files f ON f.id = m.file_id WHERE m.class_id = ? ' . ($own ? '' : 'AND m.is_published = 1 ') . 'ORDER BY m.created_at, m.id', [$cid]);
}

function material_get() {
    $m = row('SELECT m.*, f.original_name AS file_name, c.name AS class_name FROM materials m JOIN classes c ON c.id = m.class_id
              LEFT JOIN files f ON f.id = m.file_id WHERE m.id = ?', [arg_int('id')]);
    if (!$m) fail('Materi tidak ditemukan', 404);
    $own = must_access((int) $m['class_id']);
    if (!$own && !$m['is_published']) fail('Materi tidak ditemukan', 404);
    $m['is_owner'] = $own;
    $m['siblings'] = rows('SELECT id, title FROM materials WHERE class_id = ? ' . ($own ? '' : 'AND is_published = 1 ') . 'ORDER BY created_at, id', [$m['class_id']]);
    return $m;
}

function material_save() {
    $cid = arg_int('class_id'); must_teach($cid);
    $fields = [arg_str('title', 200, true), (string) arg('content', ''), arg_str('link_url', 500), arg_bool('is_published', true) ? 1 : 0];
    $newFile = arg('file_id') ? own_file_or_null(arg('file_id')) : null;
    if ($id = arg('id')) {
        $old = row('SELECT * FROM materials WHERE id = ? AND class_id = ?', [(int) $id, $cid]) ?? fail('Materi tidak ditemukan', 404);
        $fid = $newFile ?? $old['file_id'];
        q('UPDATE materials SET title = ?, content = ?, link_url = ?, is_published = ?, file_id = ? WHERE id = ?', [...$fields, $fid, (int) $id]);
        if ($newFile && $old['file_id']) delete_file_if_unused((int) $old['file_id']);
        return ['id' => (int) $id];
    }
    return ['id' => insert('INSERT INTO materials (title, content, link_url, is_published, file_id, class_id) VALUES (?, ?, ?, ?, ?, ?)', [...$fields, $newFile, $cid])];
}

function material_delete() {
    $m = row('SELECT * FROM materials WHERE id = ?', [arg_int('id')]) ?? fail('Materi tidak ditemukan', 404);
    must_teach((int) $m['class_id']);
    q('DELETE FROM materials WHERE id = ?', [$m['id']]);
    delete_file_if_unused($m['file_id'] ? (int) $m['file_id'] : null);
    return ['class_id' => $m['class_id']];
}

/* ---------------- Tugas ---------------- */
function assignments_list() {
    $cid = arg_int('class_id'); $own = must_access($cid);
    if ($own) {
        $members = (int) val('SELECT COUNT(*) FROM class_members WHERE class_id = ?', [$cid]);
        $rows = rows('SELECT a.id, a.title, a.due_at, a.max_score, a.is_published, a.created_at,
                        (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id) AS submitted,
                        (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id AND s.score IS NULL) AS ungraded
                      FROM assignments a WHERE a.class_id = ? ORDER BY a.created_at DESC', [$cid]);
        return ['members' => $members, 'items' => $rows];
    }
    return ['items' => rows('SELECT a.id, a.title, a.due_at, a.max_score, a.created_at, s.id AS submission_id, s.score
                             FROM assignments a LEFT JOIN submissions s ON s.assignment_id = a.id AND s.student_id = ?
                             WHERE a.class_id = ? AND a.is_published = 1 ORDER BY a.created_at DESC', [uid(), $cid])];
}

function assignment_get() {
    $a = row('SELECT a.*, f.original_name AS file_name, c.name AS class_name FROM assignments a JOIN classes c ON c.id = a.class_id
              LEFT JOIN files f ON f.id = a.file_id WHERE a.id = ?', [arg_int('id')]);
    if (!$a) fail('Tugas tidak ditemukan', 404);
    $own = must_access((int) $a['class_id']);
    if (!$own && !$a['is_published']) fail('Tugas tidak ditemukan', 404);
    $a['is_owner'] = $own;
    $subSql = 'SELECT s.*, f.original_name AS file_name FROM submissions s LEFT JOIN files f ON f.id = s.file_id WHERE s.assignment_id = ?';
    if ($own) {
        $subs = [];
        foreach (rows($subSql, [$a['id']]) as $s) $subs[$s['student_id']] = $s;
        $a['students'] = array_map(fn($m) => $m + ['submission' => $subs[$m['student_id']] ?? null],
            rows('SELECT m.student_id, u.full_name FROM class_members m JOIN users u ON u.id = m.student_id WHERE m.class_id = ? ORDER BY u.full_name', [$a['class_id']]));
    } else {
        $a['my_submission'] = row($subSql . ' AND s.student_id = ?', [$a['id'], uid()]);
    }
    return $a;
}

function assignment_save() {
    $cid = arg_int('class_id'); must_teach($cid);
    $max = (float) arg('max_score', 100);
    if ($max <= 0) fail('Nilai maksimal harus lebih dari 0');
    $fields = [arg_str('title', 200, true), (string) arg('description', ''), to_db_dt(arg('due_at')), $max, arg_bool('is_published', true) ? 1 : 0];
    $newFile = arg('file_id') ? own_file_or_null(arg('file_id')) : null;
    if ($id = arg('id')) {
        $old = row('SELECT * FROM assignments WHERE id = ? AND class_id = ?', [(int) $id, $cid]) ?? fail('Tugas tidak ditemukan', 404);
        q('UPDATE assignments SET title = ?, description = ?, due_at = ?, max_score = ?, is_published = ?, file_id = ? WHERE id = ?', [...$fields, $newFile ?? $old['file_id'], (int) $id]);
        if ($newFile && $old['file_id']) delete_file_if_unused((int) $old['file_id']);
        return ['id' => (int) $id];
    }
    return ['id' => insert('INSERT INTO assignments (title, description, due_at, max_score, is_published, file_id, class_id) VALUES (?, ?, ?, ?, ?, ?, ?)', [...$fields, $newFile, $cid])];
}

function assignment_delete() {
    $a = row('SELECT * FROM assignments WHERE id = ?', [arg_int('id')]) ?? fail('Tugas tidak ditemukan', 404);
    must_teach((int) $a['class_id']);
    $files = array_column(q('SELECT file_id FROM submissions WHERE assignment_id = ? AND file_id IS NOT NULL', [$a['id']])->fetchAll(), 'file_id');
    q('DELETE FROM assignments WHERE id = ?', [$a['id']]);
    foreach ([...$files, $a['file_id']] as $f) delete_file_if_unused($f ? (int) $f : null);
    return true;
}

function submission_save() {
    $s = uid();
    $a = row('SELECT * FROM assignments WHERE id = ?', [arg_int('assignment_id')]) ?? fail('Tugas tidak ditemukan', 404);
    if (!$a['is_published'] || !is_class_member((int) $a['class_id'])) fail('Anda tidak dapat mengumpulkan tugas ini', 403);
    $content = (string) arg('content', '');
    if (mb_strlen($content) > 100000) fail('Jawaban terlalu panjang');
    $newFile = arg('file_id') ? own_file_or_null(arg('file_id')) : null;
    $late = $a['due_at'] && time() > strtotime($a['due_at']) ? 1 : 0;
    $old = row('SELECT * FROM submissions WHERE assignment_id = ? AND student_id = ?', [$a['id'], $s]);
    if ($old) {
        if ($old['score'] !== null) fail('Tugas sudah dinilai dan tidak dapat diubah');
        q('UPDATE submissions SET content = ?, file_id = ?, submitted_at = ?, is_late = ? WHERE id = ?', [$content, $newFile ?? $old['file_id'], now_db(), $late, $old['id']]);
        if ($newFile && $old['file_id']) delete_file_if_unused((int) $old['file_id']);
    } else {
        if ($content === '' && !$newFile) fail('Isi jawaban atau unggah file');
        insert('INSERT INTO submissions (assignment_id, student_id, content, file_id, is_late) VALUES (?, ?, ?, ?, ?)', [$a['id'], $s, $content, $newFile, $late]);
    }
    return true;
}

function submission_grade() {
    $sub = row('SELECT s.id, a.class_id, a.max_score FROM submissions s JOIN assignments a ON a.id = s.assignment_id WHERE s.id = ?', [arg_int('id')]) ?? fail('Jawaban tidak ditemukan', 404);
    must_teach((int) $sub['class_id']);
    $score = arg('score');
    if (!is_numeric($score) || $score < 0 || $score > $sub['max_score']) fail('Nilai harus antara 0 dan ' . $sub['max_score']);
    q('UPDATE submissions SET score = ?, feedback = ?, graded_at = ? WHERE id = ?', [(float) $score, arg_str('feedback', 5000), now_db(), $sub['id']]);
    return true;
}
