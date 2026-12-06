<?php
// Card Hall — chat + voice signaling for one room.
// Chat: short kid-safe messages (bad words are starred out, max 120 letters, no links).
// Voice: the server only passes WebRTC "offers/answers" between devices; the sound itself
// goes straight between devices on your Wi-Fi and is never stored.
declare(strict_types=1);
require __DIR__ . '/config.php';

$in = input();
$a = $in['a'] ?? '';
$pdo = db();
$code = clean_code($in['code'] ?? '');
if ($code === '') fail('Missing room code.');
room($pdo, $code);
$me = me($pdo, $code, clean_token($in['token'] ?? ''));
$seat = (int)$me['seat'];

function kid_safe(string $t): string {
    $t = preg_replace('/[\x00-\x1F\x7F]/u', '', $t) ?? '';
    $t = trim(preg_replace('/\s+/u', ' ', $t) ?? '');
    if (function_exists('mb_substr')) $t = mb_substr($t, 0, 120); else $t = substr($t, 0, 120);
    // no links
    $t = preg_replace('~(https?://|www\.)\S+~i', '[link removed]', $t) ?? '';
    // bad words (English + Filipino), matched loosely
    $bad = ['fuck', 'fck', 'shit', 'bitch', 'bastard', 'asshole', 'dick', 'pussy', 'slut', 'whore', 'damn', 'stupid', 'idiot',
            'putang', 'putangina', 'tangina', 'tang ina', 'puta', 'gago', 'gaga', 'ulol', 'tarantado', 'bobo', 'tanga', 'leche',
            'pakyu', 'pakshet', 'hayop ka', 'bwisit', 'buwisit', 'kupal', 'inutil', 'peste'];
    foreach ($bad as $w) {
        $pat = '/' . implode('[\W_]*', array_map(fn($ch) => preg_quote($ch, '/'), preg_split('//u', $w, -1, PREG_SPLIT_NO_EMPTY))) . '/iu';
        $t = preg_replace_callback($pat, fn($m) => str_repeat('★', max(3, (int)(strlen($m[0]) / 2))), $t) ?? $t;
    }
    return $t;
}

switch ($a) {
    case 'send': {
        $text = kid_safe(is_string($in['text'] ?? null) ? $in['text'] : '');
        if ($text === '') fail('Type a message first.');
        $q = $pdo->prepare('SELECT MAX(created) FROM chat WHERE code = ? AND seat = ?');
        $q->execute([$code, $seat]);
        if (microtime(true) - (float)$q->fetchColumn() < 0.8) fail('Slow down a little! 🐢', 429);
        $pdo->prepare('INSERT INTO chat (code, seat, name, avatar, color, text, created) VALUES (?,?,?,?,?,?,?)')
            ->execute([$code, $seat, $me['name'], $me['avatar'], $me['color'], $text, microtime(true)]);
        // keep only the last 200 messages per room
        $pdo->prepare('DELETE FROM chat WHERE code = ? AND id NOT IN (SELECT id FROM chat WHERE code = ? ORDER BY id DESC LIMIT 200)')->execute([$code, $code]);
        out(['ok' => true]);
    }

    case 'poll': {
        $chatAfter = (int)($in['chatAfter'] ?? 0);
        $sigAfter = (int)($in['sigAfter'] ?? 0);
        $now = time();
        $inVoice = !empty($in['voice']);
        if ($inVoice) {
            $pdo->prepare('INSERT OR REPLACE INTO voice (code, seat, muted, last_seen) VALUES (?,?,?,?)')
                ->execute([$code, $seat, !empty($in['muted']) ? 1 : 0, $now]);
        }
        if ($chatAfter <= 0) {   // first poll: last 30 messages
            $q = $pdo->prepare('SELECT * FROM (SELECT id, seat, name, avatar, color, text, created FROM chat WHERE code = ? ORDER BY id DESC LIMIT 30) ORDER BY id');
            $q->execute([$code]);
        } else {
            $q = $pdo->prepare('SELECT id, seat, name, avatar, color, text, created FROM chat WHERE code = ? AND id > ? ORDER BY id LIMIT 60');
            $q->execute([$code, $chatAfter]);
        }
        $chat = array_map(fn($m) => ['id' => (int)$m['id'], 'seat' => (int)$m['seat'], 'name' => $m['name'], 'avatar' => $m['avatar'],
            'color' => $m['color'], 'text' => $m['text'], 't' => (int)$m['created']], $q->fetchAll());
        $signals = [];
        if ($inVoice) {
            $pdo->prepare('DELETE FROM signals WHERE code = ? AND to_seat = ? AND id <= ?')->execute([$code, $seat, $sigAfter]);
            $q = $pdo->prepare('SELECT id, from_seat, kind, json FROM signals WHERE code = ? AND to_seat = ? AND id > ? ORDER BY id LIMIT 40');
            $q->execute([$code, $seat, $sigAfter]);
            $signals = array_map(fn($x) => ['id' => (int)$x['id'], 'from' => (int)$x['from_seat'], 'kind' => $x['kind'], 'data' => json_decode($x['json'], true)], $q->fetchAll());
        }
        $q = $pdo->prepare('SELECT v.seat, v.muted, p.name, p.avatar, p.color FROM voice v JOIN players p ON p.code = v.code AND p.seat = v.seat WHERE v.code = ? AND v.last_seen > ? ORDER BY v.seat');
        $q->execute([$code, $now - 10]);
        $voice = array_map(fn($v) => ['seat' => (int)$v['seat'], 'muted' => (bool)$v['muted'], 'name' => $v['name'], 'avatar' => $v['avatar'], 'color' => $v['color']], $q->fetchAll());
        out(['ok' => true, 'me' => $seat, 'chat' => $chat, 'signals' => $signals, 'voice' => $voice]);
    }

    case 'signal': {
        $to = (int)($in['to'] ?? -1);
        $kind = in_array($in['kind'] ?? '', ['offer', 'answer', 'bye'], true) ? $in['kind'] : '';
        if ($kind === '' || $to < 0 || $to === $seat) fail('Bad signal.');
        $json = json_encode($in['data'] ?? null);
        if (strlen($json) > 40000) fail('Signal too big.');
        $pdo->prepare('INSERT INTO signals (code, from_seat, to_seat, kind, json, created) VALUES (?,?,?,?,?,?)')
            ->execute([$code, $seat, $to, $kind, $json, time()]);
        out(['ok' => true]);
    }

    case 'leave': {
        $pdo->prepare('DELETE FROM voice WHERE code = ? AND seat = ?')->execute([$code, $seat]);
        out(['ok' => true]);
    }
}
fail('Unknown request.');
