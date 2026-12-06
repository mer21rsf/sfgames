<?php
/**
 * Bingo Party — game state.
 *   GET  ?code=&playerId=&token=              -> current room view (also advances the game)
 *   POST {code, playerId, token, action, ...} -> daub / claim / pause / resume
 * Clients only send actions; the server checks every claim against the real called balls.
 */
declare(strict_types=1);
require __DIR__ . '/config.php';

$in = input();
$code = clean_code($in['code'] ?? '');
$pdo = db();

$pdo->exec('BEGIN IMMEDIATE');
$room = load_room($pdo, $code);
if (!$room) { $pdo->exec('ROLLBACK'); fail('no_room', 404); }
$me = auth($pdo, $code, $in['playerId'] ?? '', $in['token'] ?? '');

// Seen again: if a computer was helping, the human takes their card back.
$pdo->prepare('UPDATE players SET last_seen = ?, auto = 0, bot_plan = CASE WHEN auto = 1 THEN NULL ELSE bot_plan END WHERE id = ?')
    ->execute([time(), $me['id']]);

$players = load_players($pdo, $code);
[$room, $players] = tick($pdo, $room, $players);

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$result = [];
if ($method === 'POST') {
    $action = is_string($in['action'] ?? null) ? $in['action'] : '';
    $mine = null;
    foreach ($players as $p) if ($p['id'] === $me['id']) $mine = $p;
    if (!$mine) { $pdo->exec('ROLLBACK'); fail('auth', 403); }

    switch ($action) {
        case 'daub': {
            // Toggle a daub on one cell. Daubs on numbers not yet called are kept
            // (kids make mistakes) but never count toward a BINGO.
            if ($room['status'] !== 'playing') break;
            $cell = (int)($in['cell'] ?? -1);
            if (!isset($mine['card'][$cell]) || $mine['card'][$cell] === 0) break;
            $marks = array_map('intval', $mine['marks']);
            $on = !empty($in['on']);
            $marks = array_values(array_diff($marks, [$cell]));
            if ($on) $marks[] = $cell;
            sort($marks);
            $pdo->prepare('UPDATE players SET marks = ? WHERE id = ?')->execute([json_encode($marks), $me['id']]);
            break;
        }
        case 'claim': {
            if ($room['status'] !== 'playing' || $room['paused_at'] !== null) { $result['claim'] = 'not_playing'; break; }
            if ((float)$mine['cooldown_until'] > now_ms()) { $result['claim'] = 'cooldown'; break; }
            $calledSet = called_set($room, called_count($room));
            $cells = find_win($mine['card'], valid_marks($mine['card'], $mine['marks'], $calledSet), $room['settings']);
            if ($cells) {
                $room = declare_winner($pdo, $room, $me['id'], $cells, game_ms($room));
                $result['claim'] = 'win';
            } else {
                // Not yet: was it a missing daub, or not there at all?
                $could = find_win($mine['card'], called_marks($mine['card'], $calledSet), $room['settings']);
                $result['claim'] = $could ? 'daub_more' : 'not_yet';
                $pdo->prepare('UPDATE players SET cooldown_until = ? WHERE id = ?')->execute([now_ms() + FALSE_CLAIM_COOLDOWN_MS, $me['id']]);
            }
            break;
        }
        case 'pause':
            if ($me['id'] === $room['host_id'] && $room['status'] === 'playing' && $room['paused_at'] === null) {
                $pdo->prepare('UPDATE rooms SET paused_at = ? WHERE code = ?')->execute([now_ms(), $code]);
            }
            break;
        case 'resume':
            if ($me['id'] === $room['host_id'] && $room['status'] === 'playing' && $room['paused_at'] !== null) {
                $pdo->prepare('UPDATE rooms SET paused_total = paused_total + (? - paused_at), paused_at = NULL WHERE code = ?')
                    ->execute([now_ms(), $code]);
                // Idle timers restart so nobody is swapped for a computer straight after a pause.
                $pdo->prepare('UPDATE players SET last_seen = ? WHERE room_code = ? AND is_bot = 0 AND auto = 0')->execute([time(), $code]);
            }
            break;
        default:
            $pdo->exec('ROLLBACK');
            fail('bad_action');
    }
    touch_room($pdo, $code);
    $room = load_room($pdo, $code);
    $players = load_players($pdo, $code);
}

$pdo->exec('COMMIT');
ok(['room' => room_view($room, $players, $me['id'])] + $result);
