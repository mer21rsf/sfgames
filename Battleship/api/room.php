<?php
// room.php — create / join / list rooms, plus server info for the LAN link + QR code.
declare(strict_types=1);
require __DIR__ . '/config.php';
require __DIR__ . '/game_logic.php';
require __DIR__ . '/cleanup.php';

$in = input();
$action = is_string($in['action'] ?? null) ? $in['action'] : '';
$pdo = db();
if (random_int(1, 20) === 1) cleanup_rooms($pdo);

$AVATARS = ['🐙','🦈','🐢','🐬','🦀','🐳','🦭','🐧','🦜','🐠','🦑','🐸'];
$avatar = in_array($in['avatar'] ?? '', $AVATARS, true) ? $in['avatar'] : '🐬';
$name = clean_text($in['name'] ?? '', 16, 'Captain');
$color = clean_color($in['color'] ?? '');

switch ($action) {
    case 'info':
        out(['ok' => true, 'serverAddr' => $_SERVER['SERVER_ADDR'] ?? '', 'port' => (int)($_SERVER['SERVER_PORT'] ?? 80)]);

    case 'create': {
        $code = new_code($pdo);
        $seat = new_seat($name, $avatar, $color);
        $state = [
            'code' => $code, 'status' => 'lobby', 'round' => 1, 'host' => 0, 'created' => time(),
            'seats' => [$seat], 'turn' => 0, 'shots' => [], 'seq' => 0, 'winner' => -1, 'lastShotAt' => 0,
        ];
        $q = $pdo->prepare('INSERT INTO rooms (code, created, updated, status, state) VALUES (?, ?, ?, ?, ?)');
        $q->execute([$code, time(), time(), 'lobby', json_encode($state, JSON_UNESCAPED_UNICODE)]);
        out(['ok' => true, 'code' => $code, 'token' => $seat['token'], 'seat' => 0]);
    }

    case 'join': {
        $code = clean_code($in['code'] ?? '');
        if (strlen($code) !== 4) fail('bad_code');
        $result = [];
        with_room($code, function (array &$state) use ($name, $avatar, $color, &$result) {
            $now = now_f();
            // Rejoin with the same name restores the seat (and takes it back from the computer).
            foreach ($state['seats'] as $i => &$s) {
                if ($s['human'] && mb_strtolower($s['name']) === mb_strtolower($name)) {
                    $active = !$s['ai'] && ($now - $s['lastSeen'] < ACTIVE_WINDOW);
                    if ($active) throw new GameError('name_taken');
                    $s['token'] = new_token();
                    $s['ai'] = false; $s['idle'] = false; $s['left'] = false;
                    $s['lastSeen'] = $now; $s['avatar'] = $avatar; $s['color'] = $color;
                    $result = ['seat' => $i, 'token' => $s['token']];
                    return true;
                }
            }
            unset($s);
            if (count($state['seats']) >= 2) throw new GameError('room_full');
            $seat = new_seat($name, $avatar, $color);
            $state['seats'][] = $seat;
            $result = ['seat' => count($state['seats']) - 1, 'token' => $seat['token']];
            tick($state);
            return true;
        });
        out(['ok' => true, 'code' => $code] + $result);
    }

    case 'list': {
        $q = $pdo->prepare("SELECT code, state FROM rooms WHERE status = 'lobby' AND updated > ? ORDER BY updated DESC LIMIT 20");
        $q->execute([time() - LOBBY_LIST_AGE]);
        $rooms = [];
        foreach ($q->fetchAll() as $row) {
            $st = json_decode($row['state'], true);
            if (count($st['seats']) !== 1) continue;
            if (now_f() - $st['seats'][0]['lastSeen'] > ACTIVE_WINDOW * 2) continue;
            $rooms[] = ['code' => $row['code'], 'host' => $st['seats'][0]['name'], 'avatar' => $st['seats'][0]['avatar']];
        }
        out(['ok' => true, 'rooms' => $rooms]);
    }

    default:
        fail('bad_action');
}
