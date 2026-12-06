<?php
// state.php — poll the game (GET or POST without action) and send actions (POST with action).
// The server is authoritative: clients send "fire at B7", never "I hit".
declare(strict_types=1);
require __DIR__ . '/config.php';
require __DIR__ . '/game_logic.php';

$in = input();
$code = clean_code($in['code'] ?? '');
$token = clean_token($in['token'] ?? '');
$action = is_string($in['action'] ?? null) ? $in['action'] : 'poll';
if (strlen($code) !== 4 || $token === '') fail('bad_request');

$me = -1;
$deleted = false;
$state = with_room($code, function (array &$state) use ($token, $action, $in, &$me, &$deleted) {
    $me = seat_by_token($state, $token);
    if ($me < 0) throw new GameError('not_in_room');
    $seat = &$state['seats'][$me];
    $now = now_f();
    $wasStale = $now - $seat['lastSeen'] > 2.0;
    $seat['lastSeen'] = $now;
    $changed = $wasStale; // save lastSeen at most every ~2s to keep writes low

    switch ($action) {
        case 'poll':
            break;

        case 'place':
            if ($state['status'] !== 'placing') throw new GameError('not_placing');
            if ($seat['fleet'] !== null) throw new GameError('already_placed');
            $fleet = clean_fleet($in['fleet'] ?? null);
            if (!$fleet) throw new GameError('bad_fleet');
            $seat['fleet'] = $fleet;
            $changed = true;
            break;

        case 'fire':
            $r = $in['r'] ?? null; $c = $in['c'] ?? null;
            if (!is_int($r) || !is_int($c)) throw new GameError('bad_cell');
            unset($seat);
            do_fire($state, $me, $r, $c);
            $changed = true;
            break;

        case 'rematch':
            if ($state['status'] !== 'over') throw new GameError('not_over');
            $seat['rematch'] = true;
            $changed = true;
            break;

        case 'addComputer':
            if ($me !== $state['host'] || $state['status'] !== 'lobby' || count($state['seats']) !== 1) throw new GameError('cannot_add');
            $level = in_array($in['level'] ?? '', ['easy', 'normal', 'hard'], true) ? $in['level'] : 'normal';
            unset($seat);
            $state['seats'][] = computer_seat($level);
            $changed = true;
            break;

        case 'leave':
            if ($state['status'] === 'lobby') {
                if ($me === $state['host']) { $state['status'] = 'closed'; $deleted = true; }
                else { array_splice($state['seats'], $me, 1); }
            } else {
                $seat['left'] = true; $seat['ai'] = true; $seat['idle'] = true; $seat['level'] = 'normal';
            }
            $changed = true;
            break;

        default:
            throw new GameError('bad_action');
    }
    unset($seat);
    if (tick($state)) $changed = true;
    return $changed;
});

if ($deleted) {
    db()->prepare('DELETE FROM rooms WHERE code = ?')->execute([$code]);
    out(['ok' => true, 'closed' => true]);
}
if ($action === 'leave') out(['ok' => true, 'left' => true]);
out(['ok' => true, 'view' => build_view($state, $me)]);
