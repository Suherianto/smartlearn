<?php
declare(strict_types=1);

/* ---------------- Dashboard ---------------- */
function dashboard_teacher() {
    $t = require_teacher();
    return [
        'classes' => rows('SELECT c.id, c.name, (SELECT COUNT(*) FROM class_members m WHERE m.class_id = c.id) AS students
                           FROM classes c WHERE c.teacher_id = ? ORDER BY c.created_at DESC', [$t]),
        'question_count' => (int) val('SELECT COUNT(*) FROM questions WHERE teacher_id = ?', [$t]),
        'quizzes' => rows('SELECT q.id, q.title, q.is_published, c.name AS class_name FROM quizzes q JOIN classes c ON c.id = q.class_id
                           WHERE c.teacher_id = ? ORDER BY q.created_at DESC LIMIT 5', [$t]),
        'pending' => rows('SELECT s.id, s.submitted_at, s.is_late, a.id AS assignment_id, a.title AS assignment_title, c.name AS class_name, u.full_name AS student_name
                           FROM submissions s JOIN assignments a ON a.id = s.assignment_id JOIN classes c ON c.id = a.class_id JOIN users u ON u.id = s.student_id
                           WHERE c.teacher_id = ? AND s.score IS NULL ORDER BY s.submitted_at DESC LIMIT 8', [$t]),
    ];
}

function dashboard_student() {
    $s = uid();
    $now = now_db();
    $classes = (int) val('SELECT COUNT(*) FROM class_members WHERE student_id = ?', [$s]);
    $todo = rows('SELECT a.id, a.title, a.due_at, c.name AS class_name FROM assignments a
                  JOIN class_members m ON m.class_id = a.class_id AND m.student_id = ? JOIN classes c ON c.id = a.class_id
                  WHERE a.is_published = 1 AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.assignment_id = a.id AND s.student_id = ?)
                  ORDER BY a.due_at IS NULL, a.due_at', [$s, $s]);
    $quizzes = rows('SELECT q.id, q.title, q.closes_at, c.name AS class_name FROM quizzes q
                     JOIN class_members m ON m.class_id = q.class_id AND m.student_id = ? JOIN classes c ON c.id = q.class_id
                     WHERE q.is_published = 1 AND (q.opens_at IS NULL OR q.opens_at <= ?) AND (q.closes_at IS NULL OR q.closes_at > ?)
                       AND (q.max_attempts = 0 OR (SELECT COUNT(*) FROM quiz_attempts t WHERE t.quiz_id = q.id AND t.student_id = ?) < q.max_attempts)
                     ORDER BY q.created_at DESC', [$s, $now, $now, $s]);
    $recent = rows('SELECT t.id, t.percentage, t.submitted_at, q.title AS quiz_title FROM quiz_attempts t JOIN quizzes q ON q.id = t.quiz_id
                    WHERE t.student_id = ? AND t.submitted_at IS NOT NULL ORDER BY t.submitted_at DESC', [$s]);
    $avg = $recent ? round(array_sum(array_column($recent, 'percentage')) / count($recent), 1) : null;
    return ['classes_count' => $classes, 'todo' => $todo, 'quizzes' => $quizzes, 'recent' => array_slice($recent, 0, 6),
            'quizzes_taken' => count($recent), 'avg' => $avg];
}

/* ---------------- Kelas ---------------- */
function classes_list() {
    $u = me(); $id = uid();
    if ($u['role'] === 'teacher') {
        return rows('SELECT c.*, (SELECT COUNT(*) FROM class_members m WHERE m.class_id = c.id) AS students, ? AS teacher_name
                     FROM classes c WHERE c.teacher_id = ? ORDER BY c.created_at DESC', [$u['full_name'], $id]);
    }
    return rows('SELECT c.id, c.name, c.subject, c.description, c.teacher_id, c.created_at, u.full_name AS teacher_name
                 FROM classes c JOIN class_members m ON m.class_id = c.id AND m.student_id = ? JOIN users u ON u.id = c.teacher_id
                 ORDER BY m.joined_at DESC', [$id]);
}

function class_get() {
    $cid = arg_int('id');
    $own = must_access($cid);
    $c = row('SELECT c.*, u.full_name AS teacher_name FROM classes c JOIN users u ON u.id = c.teacher_id WHERE c.id = ?', [$cid]);
    if (!$own) unset($c['join_code']);
    $c['is_owner'] = $own;
    return $c;
}

function class_save() {
    $t = require_teacher();
    $name = arg_str('name', 100, true); $subject = arg_str('subject', 60); $desc = arg_str('description', 500);
    if ($id = arg('id')) {
        must_teach((int) $id);
        q('UPDATE classes SET name = ?, subject = ?, description = ? WHERE id = ?', [$name, $subject, $desc, (int) $id]);
        return ['id' => (int) $id];
    }
    for ($i = 0; $i < 5; $i++) {
        $code = random_code();
        if (!val('SELECT 1 FROM classes WHERE join_code = ?', [$code])) break;
    }
    return ['id' => insert('INSERT INTO classes (name, subject, description, teacher_id, join_code) VALUES (?, ?, ?, ?, ?)', [$name, $subject, $desc, $t, $code])];
}

function class_delete() { $cid = arg_int('id'); must_teach($cid); q('DELETE FROM classes WHERE id = ?', [$cid]); return true; }

function class_join() {
    $s = uid();
    if (me()['role'] !== 'student') fail('Hanya siswa yang dapat bergabung ke kelas');
    $code = strtoupper(trim((string) arg('code', '')));
    $cid = val('SELECT id FROM classes WHERE join_code = ?', [$code]);
    if (!$cid) fail('Kode kelas tidak ditemukan', 404);
    q('INSERT IGNORE INTO class_members (class_id, student_id) VALUES (?, ?)', [$cid, $s]);
    return ['id' => (int) $cid];
}

function class_leave() { q('DELETE FROM class_members WHERE class_id = ? AND student_id = ?', [arg_int('id'), uid()]); return true; }

function members_list() {
    $cid = arg_int('class_id'); must_teach($cid);
    return rows('SELECT m.student_id, m.joined_at, u.full_name, u.email FROM class_members m JOIN users u ON u.id = m.student_id
                 WHERE m.class_id = ? ORDER BY u.full_name', [$cid]);
}

function member_remove() {
    $cid = arg_int('class_id'); must_teach($cid);
    q('DELETE FROM class_members WHERE class_id = ? AND student_id = ?', [$cid, arg_int('student_id')]);
    return true;
}

/** Guru mengatur ulang kata sandi siswa di kelasnya (pengganti reset via email) */
function member_reset_password() {
    $cid = arg_int('class_id'); must_teach($cid);
    $sid = arg_int('student_id');
    if (!val('SELECT 1 FROM class_members WHERE class_id = ? AND student_id = ?', [$cid, $sid])) fail('Siswa tidak ada di kelas ini', 404);
    $pass = strtolower(random_code(4)) . random_int(1000, 9999);
    q('UPDATE users SET password_hash = ? WHERE id = ? AND role = ?', [password_hash($pass, PASSWORD_DEFAULT), $sid, 'student']);
    return ['password' => $pass];
}
