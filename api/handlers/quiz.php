<?php
declare(strict_types=1);

/* ---------------- Penilaian otomatis ---------------- */
function norm_text($s): string { return mb_strtolower(preg_replace('/\s+/u', ' ', trim((string) $s))); }

function grade_answer(string $type, $key, $ans): bool {
    if ($ans === null || $ans === '' || $ans === []) return false;
    switch ($type) {
        case 'mcq': return is_scalar($ans) && (string) $ans === (string) $key;
        case 'tf':
            $a = $ans === true || $ans === 'true' ? true : ($ans === false || $ans === 'false' ? false : null);
            return $a !== null && $a === (bool) $key;
        case 'multi':
            if (!is_array($ans) || !is_array($key)) return false;
            $a = array_unique(array_map('strval', $ans)); $k = array_unique(array_map('strval', $key));
            sort($a); sort($k);
            return $k && $a === $k;
        case 'short':
            if (!is_scalar($ans)) return false;
            foreach ((array) $key as $k) if (norm_text($k) === norm_text($ans)) return true;
            return false;
    }
    return false;
}

/* ---------------- Guru: kelola kuis ---------------- */
function quiz_for_teacher(int $id): array {
    $q = row('SELECT q.*, c.name AS class_name FROM quizzes q JOIN classes c ON c.id = q.class_id WHERE q.id = ?', [$id]) ?? fail('Kuis tidak ditemukan', 404);
    must_teach((int) $q['class_id']);
    return $q;
}

function quizzes_list() {
    $cid = arg_int('class_id'); $own = must_access($cid);
    if ($own) {
        return rows('SELECT q.*, (SELECT COUNT(*) FROM quiz_questions x WHERE x.quiz_id = q.id) AS question_count,
                       (SELECT COUNT(*) FROM quiz_attempts t WHERE t.quiz_id = q.id AND t.submitted_at IS NOT NULL) AS attempt_count
                     FROM quizzes q WHERE q.class_id = ? ORDER BY q.created_at DESC', [$cid]);
    }
    return rows('SELECT q.id, q.title, q.description, q.time_limit_minutes, q.max_attempts, q.opens_at, q.closes_at,
                   (SELECT COUNT(*) FROM quiz_attempts t WHERE t.quiz_id = q.id AND t.student_id = ?) AS my_attempts,
                   (SELECT MAX(percentage) FROM quiz_attempts t WHERE t.quiz_id = q.id AND t.student_id = ? AND t.submitted_at IS NOT NULL) AS my_best
                 FROM quizzes q WHERE q.class_id = ? AND q.is_published = 1 ORDER BY q.created_at DESC', [uid(), uid(), $cid]);
}

function quiz_create() {
    $cid = arg_int('class_id'); must_teach($cid);
    return ['id' => insert('INSERT INTO quizzes (class_id, title) VALUES (?, ?)', [$cid, arg_str('title', 200, true)])];
}

function quiz_get_edit() {
    $q = quiz_for_teacher(arg_int('id'));
    $q['question_ids'] = array_map('intval', array_column(q('SELECT question_id FROM quiz_questions WHERE quiz_id = ? ORDER BY position', [$q['id']])->fetchAll(), 'question_id'));
    return $q;
}

function quiz_save() {
    $q = quiz_for_teacher(arg_int('id'));
    $t = uid();
    $ids = array_values(array_unique(array_map('intval', (array) arg('question_ids', []))));
    foreach ($ids as $qid) if (!val('SELECT 1 FROM questions WHERE id = ? AND teacher_id = ?', [$qid, $t])) fail('Soal tidak valid dalam daftar');
    $pub = arg_bool('is_published');
    if ($pub && !$ids) fail('Tambahkan minimal satu soal sebelum menerbitkan');
    $opens = to_db_dt(arg('opens_at')); $closes = to_db_dt(arg('closes_at'));
    if ($opens && $closes && $closes <= $opens) fail('Waktu ditutup harus setelah waktu dibuka');
    db()->beginTransaction();
    q('UPDATE quizzes SET title = ?, description = ?, time_limit_minutes = ?, max_attempts = ?, shuffle_questions = ?, show_answers = ?,
         opens_at = ?, closes_at = ?, is_published = ? WHERE id = ?', [
        arg_str('title', 200, true), (string) arg('description', ''), max(0, (int) arg('time_limit_minutes', 0)), max(0, (int) arg('max_attempts', 0)),
        arg_bool('shuffle_questions') ? 1 : 0, arg_bool('show_answers') ? 1 : 0, $opens, $closes, $pub ? 1 : 0, $q['id']]);
    q('DELETE FROM quiz_questions WHERE quiz_id = ?', [$q['id']]);
    foreach ($ids as $i => $qid) q('INSERT INTO quiz_questions (quiz_id, question_id, position) VALUES (?, ?, ?)', [$q['id'], $qid, $i]);
    db()->commit();
    return true;
}

function quiz_delete() { $q = quiz_for_teacher(arg_int('id')); q('DELETE FROM quizzes WHERE id = ?', [$q['id']]); return ['class_id' => $q['class_id']]; }

function quiz_results() {
    $q = quiz_for_teacher(arg_int('id'));
    $attempts = rows('SELECT t.id, t.student_id, t.started_at, t.submitted_at, t.score, t.max_score, t.percentage, u.full_name AS student_name
                      FROM quiz_attempts t JOIN users u ON u.id = t.student_id WHERE t.quiz_id = ? ORDER BY t.submitted_at IS NULL DESC, t.submitted_at DESC', [$q['id']]);
    $members = rows('SELECT m.student_id, u.full_name FROM class_members m JOIN users u ON u.id = m.student_id WHERE m.class_id = ? ORDER BY u.full_name', [$q['class_id']]);
    $items = rows('SELECT s.id AS question_id, s.question_text, s.topic, SUM(a.is_correct) AS ok, COUNT(*) AS n
                   FROM attempt_answers a JOIN quiz_attempts t ON t.id = a.attempt_id JOIN questions s ON s.id = a.question_id
                   WHERE t.quiz_id = ? AND t.submitted_at IS NOT NULL GROUP BY s.id, s.question_text, s.topic', [$q['id']]);
    foreach ($items as &$it) { $it['ok'] = (int) $it['ok']; $it['pct'] = $it['n'] ? round($it['ok'] * 100 / $it['n'], 1) : 0; }
    usort($items, fn($a, $b) => $a['pct'] <=> $b['pct']);
    return ['quiz' => $q, 'attempts' => $attempts, 'members' => $members, 'items' => $items];
}

function attempt_delete() {
    $t = row('SELECT t.id, q.class_id FROM quiz_attempts t JOIN quizzes q ON q.id = t.quiz_id WHERE t.id = ?', [arg_int('id')]) ?? fail('Percobaan tidak ditemukan', 404);
    must_teach((int) $t['class_id']);
    q('DELETE FROM quiz_attempts WHERE id = ?', [$t['id']]);
    return true;
}

/* ---------------- Siswa: mengerjakan kuis ---------------- */
function quiz_info() {
    $q = row('SELECT q.*, c.name AS class_name FROM quizzes q JOIN classes c ON c.id = q.class_id WHERE q.id = ?', [arg_int('id')]) ?? fail('Kuis tidak ditemukan', 404);
    if (is_class_teacher((int) $q['class_id'])) return ['redirect' => 'edit'];
    if (!$q['is_published'] || !is_class_member((int) $q['class_id'])) fail('Kuis tidak tersedia', 404);
    $q['attempts'] = rows('SELECT id, started_at, submitted_at, score, max_score, percentage FROM quiz_attempts WHERE quiz_id = ? AND student_id = ? ORDER BY started_at', [$q['id'], uid()]);
    $q['server_now'] = iso(now_db());
    return $q;
}

function attempt_expired(array $t, array $quiz): bool {
    return $quiz['time_limit_minutes'] > 0 && time() > strtotime($t['started_at']) + $quiz['time_limit_minutes'] * 60 + 60;
}

/** INTERNAL: nilai & kunci percobaan */
function finalize_attempt(int $attemptId, array $answers): void {
    db()->beginTransaction();
    $t = row('SELECT * FROM quiz_attempts WHERE id = ? FOR UPDATE', [$attemptId]);
    if (!$t || $t['submitted_at']) { db()->commit(); return; }
    $score = 0.0; $max = 0.0;
    foreach (json_decode($t['question_order'], true) as $qid) {
        $s = row('SELECT * FROM questions WHERE id = ?', [$qid]);
        if (!$s) continue;
        $ans = $answers[(string) $qid] ?? null;
        $ok = grade_answer($s['type'], $s['answer'], $ans);
        $max += $s['points'];
        if ($ok) $score += $s['points'];
        q('REPLACE INTO attempt_answers (attempt_id, question_id, answer_json, is_correct, points_awarded) VALUES (?, ?, ?, ?, ?)',
            [$attemptId, $qid, json_encode($ans, JSON_UNESCAPED_UNICODE), $ok ? 1 : 0, $ok ? $s['points'] : 0]);
    }
    q('UPDATE quiz_attempts SET submitted_at = ?, score = ?, max_score = ?, percentage = ?, draft_answers = ? WHERE id = ?',
        [now_db(), $score, $max, $max > 0 ? round($score * 100 / $max, 2) : 0, json_encode($answers, JSON_UNESCAPED_UNICODE), $attemptId]);
    db()->commit();
}

function quiz_start() {
    $s = uid();
    $quiz = row('SELECT * FROM quizzes WHERE id = ?', [arg_int('quiz_id')]);
    if (!$quiz || !$quiz['is_published']) fail('Kuis tidak tersedia', 404);
    if (!is_class_member((int) $quiz['class_id'])) fail('Anda bukan anggota kelas ini', 403);

    $t = row('SELECT * FROM quiz_attempts WHERE quiz_id = ? AND student_id = ? AND submitted_at IS NULL ORDER BY started_at DESC LIMIT 1', [$quiz['id'], $s]);
    if ($t && attempt_expired($t, $quiz)) {   // waktu habis → nilai jawaban tersimpan
        finalize_attempt((int) $t['id'], json_decode($t['draft_answers'] ?: '{}', true) ?: []);
        $t = null;
    }
    if (!$t) {
        $now = time();
        if ($quiz['opens_at'] && $now < strtotime($quiz['opens_at'])) fail('Kuis belum dibuka');
        if ($quiz['closes_at'] && $now > strtotime($quiz['closes_at'])) fail('Kuis sudah ditutup');
        $n = (int) val('SELECT COUNT(*) FROM quiz_attempts WHERE quiz_id = ? AND student_id = ?', [$quiz['id'], $s]);
        if ($quiz['max_attempts'] > 0 && $n >= $quiz['max_attempts']) fail("Batas percobaan ({$quiz['max_attempts']}) sudah tercapai");
        $ids = array_map('intval', array_column(q('SELECT question_id FROM quiz_questions WHERE quiz_id = ? ORDER BY position', [$quiz['id']])->fetchAll(), 'question_id'));
        if (!$ids) fail('Kuis belum memiliki soal');
        if ($quiz['shuffle_questions']) shuffle($ids);
        $id = insert('INSERT INTO quiz_attempts (quiz_id, student_id, question_order, draft_answers) VALUES (?, ?, ?, ?)', [$quiz['id'], $s, json_encode($ids), '{}']);
        $t = row('SELECT * FROM quiz_attempts WHERE id = ?', [$id]);
    }
    $questions = [];
    foreach (json_decode($t['question_order'], true) as $qid) {
        $q = row('SELECT id, type, question_text, options_json, points FROM questions WHERE id = ?', [$qid]);   // TANPA kunci jawaban
        if ($q) $questions[] = $q;
    }
    $draft = json_decode($t['draft_answers'] ?: '{}', true);
    return [
        'attempt_id' => (int) $t['id'], 'started_at' => $t['started_at'], 'server_now' => iso(now_db()),
        'time_limit_minutes' => (int) $quiz['time_limit_minutes'], 'title' => $quiz['title'],
        'shuffle' => (bool) $quiz['shuffle_questions'],
        'draft_answers' => $draft ?: new stdClass(), 'questions' => $questions,
    ];
}

function own_open_attempt(int $id): array {
    $t = row('SELECT t.*, q.time_limit_minutes FROM quiz_attempts t JOIN quizzes q ON q.id = t.quiz_id WHERE t.id = ? AND t.student_id = ?', [$id, uid()]);
    if (!$t) fail('Percobaan tidak ditemukan', 404);
    return $t;
}
function answers_arg(): array {
    $a = arg('answers', []);
    if (!is_array($a)) fail('Format jawaban tidak valid');
    if (strlen(json_encode($a)) > 200000) fail('Jawaban terlalu besar');
    return $a;
}

function quiz_save_progress() {
    $t = own_open_attempt(arg_int('attempt_id'));
    if ($t['submitted_at'] || attempt_expired($t, $t)) return false;
    q('UPDATE quiz_attempts SET draft_answers = ? WHERE id = ?', [json_encode(answers_arg(), JSON_UNESCAPED_UNICODE), $t['id']]);
    return true;
}

function quiz_submit() {
    $t = own_open_attempt(arg_int('attempt_id'));
    if (!$t['submitted_at']) {
        // terlambat melebihi toleransi → yang dinilai adalah jawaban tersimpan terakhir
        $answers = attempt_expired($t, $t) ? (json_decode($t['draft_answers'] ?: '{}', true) ?: []) : answers_arg();
        finalize_attempt((int) $t['id'], $answers);
    }
    return ['attempt_id' => (int) $t['id']];
}

function attempt_result() {
    $t = row('SELECT t.*, u.full_name AS student_name FROM quiz_attempts t JOIN users u ON u.id = t.student_id WHERE t.id = ?', [arg_int('id')]) ?? fail('Percobaan tidak ditemukan', 404);
    $q = row('SELECT * FROM quizzes WHERE id = ?', [$t['quiz_id']]);
    $teacher = is_class_teacher((int) $q['class_id']);
    if ((int) $t['student_id'] !== uid() && !$teacher) fail('Percobaan tidak ditemukan', 404);
    $reveal = $teacher || (bool) $q['show_answers'];
    $details = [];
    if ($t['submitted_at']) {
        foreach (json_decode($t['question_order'], true) as $qid) {
            $s = row('SELECT * FROM questions WHERE id = ?', [$qid]);
            if (!$s) continue;
            $a = row('SELECT * FROM attempt_answers WHERE attempt_id = ? AND question_id = ?', [$t['id'], $qid]);
            $details[] = [
                'question_id' => (int) $s['id'], 'type' => $s['type'], 'question_text' => $s['question_text'], 'options' => $s['options'],
                'points' => $s['points'], 'topic' => $s['topic'], 'your_answer' => $a['answer'] ?? null,
                'is_correct' => (bool) ($a['is_correct'] ?? false), 'points_awarded' => $a['points_awarded'] ?? 0,
                'correct_answer' => $reveal ? $s['answer'] : null, 'explanation' => $reveal ? $s['explanation'] : null,
            ];
        }
    }
    return [
        'attempt_id' => (int) $t['id'], 'quiz_id' => (int) $q['id'], 'quiz_title' => $q['title'], 'class_id' => (int) $q['class_id'],
        'student_name' => $t['student_name'], 'started_at' => $t['started_at'], 'submitted_at' => $t['submitted_at'],
        'score' => $t['score'], 'max_score' => $t['max_score'], 'percentage' => $t['percentage'],
        'revealed' => $reveal, 'is_teacher' => $teacher, 'details' => $details,
    ];
}
