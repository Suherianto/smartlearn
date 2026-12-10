<?php
declare(strict_types=1);

const Q_TYPES = ['mcq', 'multi', 'tf', 'short'];
const Q_DIFF = ['mudah', 'sedang', 'sulit'];

function questions_list() {
    return rows('SELECT * FROM questions WHERE teacher_id = ? ORDER BY created_at DESC, id DESC', [require_teacher()]);
}

/** Validasi & normalisasi satu soal. Mengembalikan array kolom siap simpan. */
function normalize_question(array $q): array {
    $type = $q['type'] ?? '';
    if (!in_array($type, Q_TYPES, true)) fail('Tipe soal tidak valid');
    $text = trim((string) ($q['question_text'] ?? ''));
    if ($text === '') fail('Pertanyaan wajib diisi');
    $options = [];
    $answer = $q['answer'] ?? null;
    if ($type === 'mcq' || $type === 'multi') {
        $keys = 'abcdefghij';
        foreach (array_values((array) ($q['options'] ?? [])) as $i => $o) {
            $t = trim((string) (is_array($o) ? ($o['text'] ?? '') : $o));
            if ($t === '') fail('Semua pilihan harus diisi');
            if ($i >= 10) fail('Maksimal 10 pilihan');
            $options[] = ['id' => is_array($o) && isset($o['id']) ? (string) $o['id'] : $keys[$i], 'text' => $t];
        }
        if (count($options) < 2) fail('Minimal 2 pilihan');
        $ids = array_column($options, 'id');
        if ($type === 'mcq') {
            if (!is_string($answer) || !in_array($answer, $ids, true)) fail('Tandai satu jawaban benar');
        } else {
            $answer = array_values(array_unique(array_map('strval', (array) $answer)));
            if (!$answer || array_diff($answer, $ids)) fail('Tandai minimal satu jawaban benar');
        }
    } elseif ($type === 'tf') {
        $answer = $answer === true || $answer === 'true' || $answer === 1 || $answer === '1';
    } else {
        $answer = array_values(array_filter(array_map(fn($s) => trim((string) $s), (array) $answer), fn($s) => $s !== ''));
        if (!$answer) fail('Isi minimal satu jawaban yang diterima');
    }
    $diff = in_array($q['difficulty'] ?? '', Q_DIFF, true) ? $q['difficulty'] : 'sedang';
    $points = (float) ($q['points'] ?? 1);
    if ($points <= 0) $points = 1;
    return [
        'subject' => mb_substr(trim((string) ($q['subject'] ?? '')) ?: 'Umum', 0, 60),
        'topic' => mb_substr(trim((string) ($q['topic'] ?? '')) ?: 'Umum', 0, 80),
        'difficulty' => $diff, 'type' => $type, 'question_text' => $text,
        'options_json' => json_encode($options, JSON_UNESCAPED_UNICODE),
        'answer_json' => json_encode($answer, JSON_UNESCAPED_UNICODE),
        'explanation' => trim((string) ($q['explanation'] ?? '')) ?: null,
        'points' => $points,
    ];
}

function question_save() {
    $t = require_teacher();
    $f = normalize_question(input());
    if ($id = arg('id')) {
        if (!val('SELECT 1 FROM questions WHERE id = ? AND teacher_id = ?', [(int) $id, $t])) fail('Soal tidak ditemukan', 404);
        $set = implode(', ', array_map(fn($k) => "$k = ?", array_keys($f)));
        q("UPDATE questions SET $set WHERE id = ?", [...array_values($f), (int) $id]);
    } else {
        $id = insert('INSERT INTO questions (' . implode(', ', array_keys($f)) . ', teacher_id) VALUES (' . str_repeat('?, ', count($f)) . '?)', [...array_values($f), $t]);
    }
    return row('SELECT * FROM questions WHERE id = ?', [(int) $id]);
}

function question_delete() {
    q('DELETE FROM questions WHERE id = ? AND teacher_id = ?', [arg_int('id'), require_teacher()]);
    return true;
}

function questions_import() {
    $t = require_teacher();
    $items = arg('items');
    if (!is_array($items) || !$items) fail('Tidak ada soal untuk diimpor');
    if (count($items) > 1000) fail('Maksimal 1000 soal per impor');
    $norm = [];
    foreach ($items as $i => $q) {
        try { $norm[] = normalize_question((array) $q); }
        catch (ApiError $e) { fail('Soal ke-' . ($i + 1) . ': ' . $e->getMessage()); }
    }
    db()->beginTransaction();
    foreach ($norm as $f) q('INSERT INTO questions (' . implode(', ', array_keys($f)) . ', teacher_id) VALUES (' . str_repeat('?, ', count($f)) . '?)', [...array_values($f), $t]);
    db()->commit();
    return ['count' => count($norm)];
}
