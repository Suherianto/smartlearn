<?php
declare(strict_types=1);

function pct_avg(array $rows, string $key): ?float {
    $v = array_filter(array_column($rows, $key), fn($x) => $x !== null);
    return $v ? round(array_sum($v) / count($v), 1) : null;
}

function analytics_student() {
    $me = uid();
    $sid = arg('student_id') ? (int) arg('student_id') : $me;
    $cid = arg('class_id') ? (int) arg('class_id') : null;
    $classFilter = $cid ? ' AND c.id = ' . (int) $cid : '';
    if ($sid !== $me) {
        // guru hanya boleh melihat siswa di kelasnya
        if (!val('SELECT 1 FROM classes c JOIN class_members m ON m.class_id = c.id WHERE c.teacher_id = ? AND m.student_id = ?' . $classFilter, [$me, $sid])) fail('Akses ditolak', 403);
        $scope = ' AND c.teacher_id = ' . $me;   // hanya data dari kelas milik guru ini
    } else {
        $scope = '';
    }
    $att = rows("SELECT t.id, t.percentage, t.submitted_at AS date, q.title FROM quiz_attempts t JOIN quizzes q ON q.id = t.quiz_id JOIN classes c ON c.id = q.class_id
                 WHERE t.student_id = ? AND t.submitted_at IS NOT NULL $classFilter $scope ORDER BY t.submitted_at", [$sid]);
    $ans = rows("SELECT s.topic, s.subject, s.difficulty, a.is_correct FROM attempt_answers a JOIN quiz_attempts t ON t.id = a.attempt_id
                 JOIN quizzes q ON q.id = t.quiz_id JOIN classes c ON c.id = q.class_id JOIN questions s ON s.id = a.question_id
                 WHERE t.student_id = ? AND t.submitted_at IS NOT NULL $classFilter $scope", [$sid]);
    $asg = rows("SELECT a.max_score, s.score, s.submitted_at, s.is_late FROM assignments a JOIN classes c ON c.id = a.class_id
                 JOIN class_members m ON m.class_id = a.class_id AND m.student_id = ?
                 LEFT JOIN submissions s ON s.assignment_id = a.id AND s.student_id = ?
                 WHERE a.is_published = 1 $classFilter $scope", [$sid, $sid]);

    $topics = []; $diff = [];
    foreach ($ans as $a) {
        $k = $a['subject'] . "\0" . $a['topic'];
        $topics[$k] ??= ['topic' => $a['topic'], 'subject' => $a['subject'], 'correct' => 0, 'total' => 0];
        $topics[$k]['total']++; if ($a['is_correct']) $topics[$k]['correct']++;
        $diff[$a['difficulty']] ??= ['level' => $a['difficulty'], 'ok' => 0, 'total' => 0];
        $diff[$a['difficulty']]['total']++; if ($a['is_correct']) $diff[$a['difficulty']]['ok']++;
    }
    $topics = array_values(array_map(fn($t) => $t + ['pct' => round($t['correct'] * 100 / $t['total'], 1)], $topics));
    usort($topics, fn($a, $b) => $a['pct'] <=> $b['pct']);
    $diff = array_values(array_map(fn($d) => ['level' => $d['level'], 'total' => $d['total'], 'pct' => round($d['ok'] * 100 / $d['total'], 1)], $diff));
    $graded = array_values(array_filter($asg, fn($r) => $r['score'] !== null));

    return [
        'student_name' => val('SELECT full_name FROM users WHERE id = ?', [$sid]),
        'summary' => [
            'quizzes_taken' => count($att),
            'avg_quiz_pct' => pct_avg($att, 'percentage'),
            'best_quiz_pct' => $att ? max(array_column($att, 'percentage')) : null,
            'assignments_total' => count($asg),
            'assignments_done' => count(array_filter($asg, fn($r) => $r['submitted_at'] !== null)),
            'assignments_late' => count(array_filter($asg, fn($r) => (int) $r['is_late'] === 1)),
            'avg_assignment_pct' => $graded ? round(array_sum(array_map(fn($r) => $r['score'] * 100 / $r['max_score'], $graded)) / count($graded), 1) : null,
            'questions_answered' => count($ans),
            'accuracy' => $ans ? round(count(array_filter($ans, fn($a) => $a['is_correct'])) * 100 / count($ans), 1) : null,
        ],
        'timeline' => array_map(fn($a) => ['date' => $a['date'], 'title' => $a['title'], 'pct' => $a['percentage']], $att),
        'topics' => $topics,
        'difficulty' => $diff,
    ];
}

function analytics_class() {
    $cid = arg_int('class_id'); must_teach($cid);
    $students = rows('SELECT u.id, u.full_name FROM class_members m JOIN users u ON u.id = m.student_id WHERE m.class_id = ? ORDER BY u.full_name', [$cid]);
    $att = rows('SELECT t.student_id, t.quiz_id, t.percentage, t.submitted_at FROM quiz_attempts t JOIN quizzes q ON q.id = t.quiz_id
                 WHERE q.class_id = ? AND t.submitted_at IS NOT NULL', [$cid]);
    $nAsg = (int) val('SELECT COUNT(*) FROM assignments WHERE class_id = ? AND is_published = 1', [$cid]);
    $subs = rows('SELECT s.student_id, s.score, s.submitted_at, a.max_score FROM submissions s JOIN assignments a ON a.id = s.assignment_id
                  WHERE a.class_id = ? AND a.is_published = 1', [$cid]);
    $quizzes = rows('SELECT id, title FROM quizzes WHERE class_id = ? AND is_published = 1 ORDER BY created_at', [$cid]);
    $ans = rows('SELECT a.question_id, a.is_correct, s.topic, s.question_text FROM attempt_answers a JOIN quiz_attempts t ON t.id = a.attempt_id
                 JOIN quizzes q ON q.id = t.quiz_id JOIN questions s ON s.id = a.question_id WHERE q.class_id = ? AND t.submitted_at IS NOT NULL', [$cid]);

    $by = fn(array $rows, string $k, $v) => array_values(array_filter($rows, fn($r) => $r[$k] == $v));
    $studentRows = array_map(function ($s) use ($att, $subs, $by) {
        $a = $by($att, 'student_id', $s['id']); $sb = $by($subs, 'student_id', $s['id']);
        $g = array_values(array_filter($sb, fn($r) => $r['score'] !== null));
        $times = array_filter([...array_column($a, 'submitted_at'), ...array_column($sb, 'submitted_at')]);
        return [
            'id' => $s['id'], 'full_name' => $s['full_name'], 'attempts' => count($a), 'avg_quiz_pct' => pct_avg($a, 'percentage'),
            'submitted' => count($sb),
            'avg_assignment_pct' => $g ? round(array_sum(array_map(fn($r) => $r['score'] * 100 / $r['max_score'], $g)) / count($g), 1) : null,
            'last_activity' => $times ? max($times) : null,
        ];
    }, $students);

    $quizRows = array_map(function ($q) use ($att, $by) {
        $a = $by($att, 'quiz_id', $q['id']); $p = array_column($a, 'percentage');
        return ['id' => $q['id'], 'title' => $q['title'], 'attempts' => count($a), 'participants' => count(array_unique(array_column($a, 'student_id'))),
                'avg_pct' => pct_avg($a, 'percentage'), 'min_pct' => $p ? min($p) : null, 'max_pct' => $p ? max($p) : null];
    }, $quizzes);

    $topics = []; $qs = [];
    foreach ($ans as $a) {
        $topics[$a['topic']] ??= ['topic' => $a['topic'], 'ok' => 0, 'total' => 0];
        $topics[$a['topic']]['total']++; if ($a['is_correct']) $topics[$a['topic']]['ok']++;
        $qs[$a['question_id']] ??= ['question_id' => $a['question_id'], 'question_text' => $a['question_text'], 'topic' => $a['topic'], 'ok' => 0, 'total' => 0];
        $qs[$a['question_id']]['total']++; if ($a['is_correct']) $qs[$a['question_id']]['ok']++;
    }
    $mk = fn($x) => array_diff_key($x, ['ok' => 1]) + ['pct' => round($x['ok'] * 100 / $x['total'], 1)];
    $topics = array_map($mk, array_values($topics)); usort($topics, fn($a, $b) => $a['pct'] <=> $b['pct']);
    $hard = array_map($mk, array_values($qs)); usort($hard, fn($a, $b) => [$a['pct'], -$a['total']] <=> [$b['pct'], -$b['total']]);

    $nSt = count($students);
    return [
        'summary' => [
            'students' => $nSt, 'quizzes' => count($quizzes), 'assignments' => $nAsg, 'attempts' => count($att),
            'avg_quiz_pct' => pct_avg($att, 'percentage'),
            'submission_rate' => $nSt * $nAsg ? round(count($subs) * 100 / ($nSt * $nAsg), 1) : null,
            'ungraded' => count(array_filter($subs, fn($r) => $r['score'] === null)),
        ],
        'students' => $studentRows, 'quizzes' => $quizRows, 'topics' => $topics, 'hardest' => array_slice($hard, 0, 10),
    ];
}
