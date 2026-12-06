<?php
// Card Hall — rooms: create / join / list / info / update / leave
declare(strict_types=1);
require __DIR__ . '/config.php';

$in = input();
$a = $in['a'] ?? '';
$pdo = db();
$games = ['pusoy' => 4, 'tongits' => 3, 'crazy8' => 6, 'gofish' => 6, 'pares' => 6, 'poker' => 8, 'hearts' => 4];   // Solitaire is one-player only

switch ($a) {
    case 'create': {
        $game = is_string($in['game'] ?? null) ? $in['game'] : '';
        if (!isset($games[$game])) fail('Unknown game.');
        $name = clean_name($in['name'] ?? '') ?: 'Host';
        $code = new_code($pdo);
        $token = new_token();
        $now = time();
        $opts = json_encode(['bots' => 0, 'diff' => 1, 'extra' => new stdClass()]);
        $pdo->prepare('INSERT INTO rooms (code, game, status, host_token, opts, created, updated) VALUES (?,?,?,?,?,?,?)')
            ->execute([$code, $game, 'lobby', $token, $opts, $now, $now]);
        $pdo->prepare('INSERT INTO players (code, seat, name, avatar, color, token, last_seen) VALUES (?,?,?,?,?,?,?)')
            ->execute([$code, 0, $name, clean_name($in['avatar'] ?? '', 8), clean_color($in['color'] ?? ''), $token, $now]);
        out(['ok' => true, 'code' => $code, 'token' => $token, 'seat' => 0, 'host' => true]);
    }

    case 'join': {
        $code = clean_code($in['code'] ?? '');
        if ($code === '') fail('Room codes are 4 letters.');
        $r = room($pdo, $code);
        $name = clean_name($in['name'] ?? '') ?: 'Player';
        $q = $pdo->prepare('SELECT * FROM players WHERE code = ? AND lower(name) = lower(?)');
        $q->execute([$code, $name]);
        $old = $q->fetch();
        if ($old) {
            // Same name rejoining (e.g. after a refresh or lost Wi-Fi): give the seat back.
            $pdo->prepare('UPDATE players SET last_seen = ?, avatar = ?, color = ? WHERE code = ? AND seat = ?')
                ->execute([time(), clean_name($in['avatar'] ?? $old['avatar'], 8), clean_color($in['color'] ?? $old['color']), $code, $old['seat']]);
            touch_room($pdo, $code);
            out(['ok' => true, 'code' => $code, 'token' => $old['token'], 'seat' => (int)$old['seat'],
                 'host' => hash_equals($r['host_token'], $old['token']), 'game' => $r['game'], 'status' => $r['status'], 'rejoined' => true]);
        }
        if ($r['status'] !== 'lobby') fail('This game already started. Ask the host to start a new one, or rejoin with the same name.');
        $max = $games[$r['game']];
        $q = $pdo->prepare('SELECT seat FROM players WHERE code = ? ORDER BY seat');
        $q->execute([$code]);
        $taken = array_map('intval', $q->fetchAll(PDO::FETCH_COLUMN));
        $opts = json_decode($r['opts'], true) ?: [];
        if (count($taken) + (int)($opts['bots'] ?? 0) >= $max && count($taken) >= $max) fail('This room is full.');
        if (count($taken) >= $max) fail('This room is full.');
        $seat = 0;
        while (in_array($seat, $taken, true)) $seat++;
        $token = new_token();
        $pdo->prepare('INSERT INTO players (code, seat, name, avatar, color, token, last_seen) VALUES (?,?,?,?,?,?,?)')
            ->execute([$code, $seat, $name, clean_name($in['avatar'] ?? '', 8), clean_color($in['color'] ?? ''), $token, time()]);
        touch_room($pdo, $code);
        out(['ok' => true, 'code' => $code, 'token' => $token, 'seat' => $seat, 'host' => false, 'game' => $r['game'], 'status' => $r['status']]);
    }

    case 'list': {
        $q = $pdo->prepare('SELECT r.code, r.game, r.status, (SELECT name FROM players p WHERE p.code = r.code AND p.token = r.host_token) AS host,
                                   (SELECT COUNT(*) FROM players p WHERE p.code = r.code) AS players
                            FROM rooms r WHERE r.status = \'lobby\' AND r.updated > ? ORDER BY r.updated DESC LIMIT 30');
        $q->execute([time() - 120]);
        out(['ok' => true, 'rooms' => array_map(fn($x) => [
            'code' => $x['code'], 'game' => $x['game'], 'host' => $x['host'] ?? '?', 'players' => (int)$x['players'],
            'max' => $games[$x['game']] ?? 4,
        ], $q->fetchAll())]);
    }

    case 'info': {
        $code = clean_code($in['code'] ?? '');
        $r = room($pdo, $code);
        $token = clean_token($in['token'] ?? '');
        if ($token !== '') me($pdo, $code, $token);
        if ($token !== '' && hash_equals($r['host_token'], $token)) touch_room($pdo, $code);
        out(['ok' => true, 'code' => $code, 'game' => $r['game'], 'status' => $r['status'], 'version' => (int)$r['version'],
             'opts' => json_decode($r['opts'], true) ?: new stdClass(), 'players' => players_list($pdo, $code)]);
    }

    case 'update': {
        // Host changes lobby options, starts the game (status=playing) or goes back to the lobby.
        $code = clean_code($in['code'] ?? '');
        $r = room($pdo, $code);
        $token = clean_token($in['token'] ?? '');
        require_host($r, $token);
        me($pdo, $code, $token);
        $opts = json_decode($r['opts'], true) ?: [];
        if (isset($in['opts']) && is_array($in['opts'])) {
            $o = $in['opts'];
            $opts['bots'] = max(0, min(7, (int)($o['bots'] ?? 0)));
            $opts['diff'] = max(0, min(3, (int)($o['diff'] ?? 1)));
            $extra = [];
            foreach ((array)($o['extra'] ?? []) as $k => $v) {
                if (is_string($k) && preg_match('/^[a-z]{1,12}$/', $k) && (is_int($v) || is_numeric($v))) $extra[$k] = (int)$v;
            }
            $opts['extra'] = $extra ?: new stdClass();
        }
        $status = $r['status'];
        if (isset($in['status']) && in_array($in['status'], ['lobby', 'playing', 'done'], true)) $status = $in['status'];
        if ($status === 'lobby' && $r['status'] !== 'lobby') {
            $pdo->prepare('DELETE FROM views WHERE code = ?')->execute([$code]);
            $pdo->prepare('DELETE FROM actions WHERE code = ?')->execute([$code]);
            $pdo->prepare('UPDATE rooms SET hoststate = NULL WHERE code = ?')->execute([$code]);
        }
        $pdo->prepare('UPDATE rooms SET opts = ?, status = ?, updated = ? WHERE code = ?')
            ->execute([json_encode($opts), $status, time(), $code]);
        out(['ok' => true, 'status' => $status, 'opts' => $opts]);
    }

    case 'leave': {
        $code = clean_code($in['code'] ?? '');
        $r = room($pdo, $code);
        $token = clean_token($in['token'] ?? '');
        $p = me($pdo, $code, $token);
        if (hash_equals($r['host_token'], $token)) {
            foreach (['actions', 'views', 'players', 'rooms', 'chat', 'signals', 'voice'] as $t) $pdo->prepare("DELETE FROM $t WHERE code = ?")->execute([$code]);
            out(['ok' => true, 'closed' => true]);
        }
        if ($r['status'] === 'lobby') $pdo->prepare('DELETE FROM players WHERE code = ? AND seat = ?')->execute([$code, $p['seat']]);
        out(['ok' => true]);
    }
}
fail('Unknown request.');
