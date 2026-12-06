<?php
/**
 * Bingo Party — rooms: list, create, join, leave, lobby settings,
 * computer players, ready, new card, start, play again.
 */
declare(strict_types=1);
require __DIR__ . '/config.php';

$in = input();
$action = is_string($in['action'] ?? null) ? $in['action'] : '';
$pdo = db();

// ---------- list: "Rooms on this network" ----------
if ($action === 'list') {
    $st = $pdo->prepare('SELECT r.code, r.status, r.settings, r.host_id,
            (SELECT COUNT(*) FROM players p WHERE p.room_code = r.code) AS n,
            (SELECT name FROM players p WHERE p.id = r.host_id) AS host_name,
            (SELECT avatar FROM players p WHERE p.id = r.host_id) AS host_avatar
        FROM rooms r WHERE r.updated_at > ? AND r.status != "closed" ORDER BY r.updated_at DESC LIMIT 20');
    $st->execute([time() - 900]);
    $rooms = [];
    foreach ($st->fetchAll() as $r) {
        if ((int)$r['n'] === 0) continue;
        $rooms[] = [
            'code' => $r['code'], 'status' => $r['status'], 'players' => (int)$r['n'],
            'full' => (int)$r['n'] >= MAX_PLAYERS,
            'host' => $r['host_name'] ?? '?', 'hostAvatar' => (int)($r['host_avatar'] ?? 0),
            'settings' => json_decode($r['settings'], true),
        ];
    }
    ok(['rooms' => $rooms]);
}

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') fail('method', 405);

// ---------- create ----------
if ($action === 'create') {
    $pdo->exec('BEGIN IMMEDIATE');
    $code = new_room_code($pdo);
    $settings = clean_settings($in['settings'] ?? null);
    $pid = new_id(); $token = new_token(); $t = time();
    $pdo->prepare('INSERT INTO rooms (code, created_at, updated_at, status, host_id, settings) VALUES (?,?,?,?,?,?)')
        ->execute([$code, $t, $t, 'lobby', $pid, json_encode($settings)]);
    $pdo->prepare('INSERT INTO players (id, room_code, seat, name, avatar, color, token, card, ready, joined_at, last_seen)
                   VALUES (?,?,?,?,?,?,?,?,1,?,?)')
        ->execute([$pid, $code, 0, clean_name($in['name'] ?? ''), clean_avatar($in['avatar'] ?? 0),
                   clean_color($in['color'] ?? ''), $token, json_encode(make_card($settings)), $t, $t]);
    $pdo->exec('COMMIT');
    ok(['code' => $code, 'playerId' => $pid, 'token' => $token]);
}

// ---------- join (same name rejoins the same seat) ----------
if ($action === 'join') {
    $code = clean_code($in['code'] ?? '');
    $name = clean_name($in['name'] ?? '');
    $pdo->exec('BEGIN IMMEDIATE');
    $room = load_room($pdo, $code);
    if (!$room || $room['status'] === 'closed') { $pdo->exec('ROLLBACK'); fail('no_room', 404); }
    $players = load_players($pdo, $code);
    $token = new_token(); $t = time();

    // Rejoin: same name (any letter case) gets their seat, card and daubs back.
    // A previous token from this device also counts.
    foreach ($players as $p) {
        if ($p['is_bot']) continue;
        $sameDevice = isset($in['playerId'], $in['token']) && $p['id'] === $in['playerId'] && hash_equals($p['token'], (string)$in['token']);
        if ($sameDevice || mb_strtolower($p['name']) === mb_strtolower($name)) {
            $pdo->prepare('UPDATE players SET token = ?, last_seen = ?, auto = 0, bot_plan = NULL, avatar = ?, color = ? WHERE id = ?')
                ->execute([$token, $t, clean_avatar($in['avatar'] ?? $p['avatar']), clean_color($in['color'] ?? $p['color']), $p['id']]);
            touch_room($pdo, $code);
            $pdo->exec('COMMIT');
            ok(['code' => $code, 'playerId' => $p['id'], 'token' => $token, 'rejoined' => true]);
        }
    }
    if (count($players) >= MAX_PLAYERS) {
        // Make room by letting a human replace a computer player while still in the lobby.
        $bot = null;
        foreach ($players as $p) if ($p['is_bot']) $bot = $p;
        if (!$bot || $room['status'] !== 'lobby') { $pdo->exec('ROLLBACK'); fail('full', 409); }
        $pdo->prepare('DELETE FROM players WHERE id = ?')->execute([$bot['id']]);
        $players = load_players($pdo, $code);
    }
    $pid = new_id();
    $pdo->prepare('INSERT INTO players (id, room_code, seat, name, avatar, color, token, card, ready, joined_at, last_seen)
                   VALUES (?,?,?,?,?,?,?,?,0,?,?)')
        ->execute([$pid, $code, next_seat($players), $name, clean_avatar($in['avatar'] ?? 0),
                   clean_color($in['color'] ?? ''), $token, json_encode(make_card($room['settings'])), $t, $t]);
    touch_room($pdo, $code);
    $pdo->exec('COMMIT');
    ok(['code' => $code, 'playerId' => $pid, 'token' => $token, 'rejoined' => false]);
}

// ---------- everything below needs a signed-in player ----------
$code = clean_code($in['code'] ?? '');
$pdo->exec('BEGIN IMMEDIATE');
$room = load_room($pdo, $code);
if (!$room) { $pdo->exec('ROLLBACK'); fail('no_room', 404); }
$me = auth($pdo, $code, $in['playerId'] ?? '', $in['token'] ?? '');
$pdo->prepare('UPDATE players SET last_seen = ? WHERE id = ?')->execute([time(), $me['id']]);
$isHost = $me['id'] === $room['host_id'];
$players = load_players($pdo, $code);

function host_only(bool $isHost): void { if (!$isHost) { db()->exec('ROLLBACK'); fail('not_host', 403); } }
function lobby_only(array $room): void { if ($room['status'] !== 'lobby') { db()->exec('ROLLBACK'); fail('not_lobby', 409); } }
function done(PDO $pdo, string $code, array $extra = []): never { touch_room($pdo, $code); $pdo->exec('COMMIT'); ok($extra); }

switch ($action) {
    case 'leave':
        $pdo->prepare('DELETE FROM players WHERE id = ?')->execute([$me['id']]);
        $left = load_players($pdo, $code);
        $humans = array_filter($left, fn($p) => !$p['is_bot']);
        if (!$humans) {
            $pdo->prepare('DELETE FROM rooms WHERE code = ?')->execute([$code]);
            $pdo->exec('COMMIT');
            ok();
        }
        fix_host($pdo, $room, $left);
        done($pdo, $code);

    case 'settings':
        host_only($isHost); lobby_only($room);
        $new = clean_settings($in['settings'] ?? null, $room['settings']);
        $pdo->prepare('UPDATE rooms SET settings = ? WHERE code = ?')->execute([json_encode($new), $code]);
        if ($new['cardType'] !== $room['settings']['cardType']) {
            // Card size changed: everyone gets a fresh card of the new size.
            $up = $pdo->prepare('UPDATE players SET card = ?, marks = "[]" WHERE id = ?');
            foreach ($players as $p) $up->execute([json_encode(make_card($new)), $p['id']]);
        }
        done($pdo, $code);

    case 'addBot':
        host_only($isHost); lobby_only($room);
        if (count($players) >= MAX_PLAYERS) { $pdo->exec('ROLLBACK'); fail('full', 409); }
        $used = array_column($players, 'name');
        $names = array_values(array_diff(BOT_NAMES, $used)) ?: BOT_NAMES;
        $level = clean_level($in['level'] ?? 'normal');
        $t = time();
        $pdo->prepare('INSERT INTO players (id, room_code, seat, name, avatar, color, is_bot, difficulty, card, ready, joined_at, last_seen)
                       VALUES (?,?,?,?,?,?,1,?,?,1,?,?)')
            ->execute([new_id(), $code, next_seat($players), $names[random_int(0, count($names) - 1)],
                       random_int(12, AVATAR_COUNT - 1), sprintf('#%02x%02x%02x', random_int(80, 230), random_int(80, 230), random_int(80, 230)),
                       $level, json_encode(make_card($room['settings'])), $t, $t]);
        done($pdo, $code);

    case 'botLevel':
        host_only($isHost); lobby_only($room);
        $pdo->prepare('UPDATE players SET difficulty = ? WHERE id = ? AND room_code = ? AND is_bot = 1')
            ->execute([clean_level($in['level'] ?? 'normal'), (string)($in['botId'] ?? ''), $code]);
        done($pdo, $code);

    case 'removeBot':
        host_only($isHost); lobby_only($room);
        $pdo->prepare('DELETE FROM players WHERE id = ? AND room_code = ? AND is_bot = 1')->execute([(string)($in['botId'] ?? ''), $code]);
        done($pdo, $code);

    case 'ready':
        $pdo->prepare('UPDATE players SET ready = ? WHERE id = ?')->execute([!empty($in['ready']) ? 1 : 0, $me['id']]);
        done($pdo, $code);

    case 'newCard':
        lobby_only($room);
        $pdo->prepare('UPDATE players SET card = ?, marks = "[]" WHERE id = ?')->execute([json_encode(make_card($room['settings'])), $me['id']]);
        done($pdo, $code);

    case 'start':
        host_only($isHost); lobby_only($room);
        if (count($players) < 2) { $pdo->exec('ROLLBACK'); fail('need_players', 409); }
        $seq = range(1, max_ball($room['settings']));
        shuffle_secure($seq);
        $room['seq'] = $seq;
        $room['status'] = 'playing';
        $pdo->prepare('UPDATE rooms SET status = "playing", seq = ?, started_at = ?, paused_at = NULL, paused_total = 0,
                       end_ms = NULL, winner_id = NULL, winner_cells = NULL, round = round + 1 WHERE code = ?')
            ->execute([json_encode($seq), now_ms() + COUNTDOWN_MS, $code]);
        foreach ($players as $p) {
            $plan = $p['is_bot'] ? json_encode(plan_bot($p['card'], $room, $p['difficulty'])) : null;
            $pdo->prepare('UPDATE players SET marks = "[]", auto = 0, bot_plan = ?, cooldown_until = 0 WHERE id = ?')->execute([$plan, $p['id']]);
        }
        done($pdo, $code);

    case 'again':
        host_only($isHost);
        if ($room['status'] !== 'over') { $pdo->exec('ROLLBACK'); fail('not_over', 409); }
        $pdo->prepare('UPDATE rooms SET status = "lobby", seq = "[]", end_ms = NULL, winner_id = NULL, winner_cells = NULL, paused_at = NULL WHERE code = ?')
            ->execute([$code]);
        foreach ($players as $p) {
            $pdo->prepare('UPDATE players SET card = ?, marks = "[]", auto = 0, bot_plan = NULL, ready = ? WHERE id = ?')
                ->execute([json_encode(make_card($room['settings'])), ($p['is_bot'] || $p['id'] === $me['id']) ? 1 : 0, $p['id']]);
        }
        done($pdo, $code);

    default:
        $pdo->exec('ROLLBACK');
        fail('bad_action');
}
