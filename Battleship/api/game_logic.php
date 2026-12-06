<?php
// game_logic.php — authoritative Battleship rules on the server (mirrors js/game.js).
declare(strict_types=1);

const BS_SIZE = 10;
const BS_SHIPS = ['carrier' => 5, 'battleship' => 4, 'cruiser' => 3, 'submarine' => 3, 'destroyer' => 2];
const AI_NAMES = ['Captain Bolt', 'Admiral Pickles', 'Robo Skipper', 'Commander Byte', 'Sir Splash'];

function ship_cells(array $s): array {
    $n = BS_SHIPS[$s['type']] ?? 0;
    $out = [];
    for ($i = 0; $i < $n; $i++) $out[] = $s['dir'] === 'H' ? [$s['r'], $s['c'] + $i] : [$s['r'] + $i, $s['c']];
    return $out;
}

/** Validates and normalises a fleet from the client. Returns null when invalid. */
function clean_fleet($fleet): ?array {
    if (!is_array($fleet) || count($fleet) !== count(BS_SHIPS)) return null;
    $seen = []; $taken = []; $out = [];
    foreach ($fleet as $s) {
        if (!is_array($s)) return null;
        $type = $s['type'] ?? '';
        $dir = $s['dir'] ?? '';
        if (!is_string($type) || !isset(BS_SHIPS[$type]) || isset($seen[$type])) return null;
        if ($dir !== 'H' && $dir !== 'V') return null;
        if (!is_int($s['r'] ?? null) || !is_int($s['c'] ?? null)) return null;
        $ship = ['type' => $type, 'r' => $s['r'], 'c' => $s['c'], 'dir' => $dir];
        foreach (ship_cells($ship) as [$r, $c]) {
            if ($r < 0 || $c < 0 || $r >= BS_SIZE || $c >= BS_SIZE) return null;
            $k = $r * BS_SIZE + $c;
            if (isset($taken[$k])) return null;
            $taken[$k] = true;
        }
        $seen[$type] = true;
        $out[] = $ship;
    }
    return $out;
}

function random_fleet(): array {
    while (true) {
        $fleet = []; $taken = []; $ok = true;
        foreach (BS_SHIPS as $type => $size) {
            $placed = false;
            for ($t = 0; $t < 200 && !$placed; $t++) {
                $dir = random_int(0, 1) ? 'H' : 'V';
                $r = random_int(0, $dir === 'V' ? BS_SIZE - $size : BS_SIZE - 1);
                $c = random_int(0, $dir === 'H' ? BS_SIZE - $size : BS_SIZE - 1);
                $ship = ['type' => $type, 'r' => $r, 'c' => $c, 'dir' => $dir];
                $cells = ship_cells($ship);
                $free = true;
                foreach ($cells as [$rr, $cc]) if (isset($taken[$rr * BS_SIZE + $cc])) { $free = false; break; }
                if ($free) {
                    foreach ($cells as [$rr, $cc]) $taken[$rr * BS_SIZE + $cc] = true;
                    $fleet[] = $ship; $placed = true;
                }
            }
            if (!$placed) { $ok = false; break; }
        }
        if ($ok) return $fleet;
    }
}

function ship_at(?array $fleet, int $r, int $c): ?array {
    if (!$fleet) return null;
    foreach ($fleet as $s) foreach (ship_cells($s) as [$sr, $sc]) if ($sr === $r && $sc === $c) return $s;
    return null;
}

/** Shots fired AT seat $seat. */
function shots_on(array $state, int $seat): array {
    return array_values(array_filter($state['shots'], fn($s) => $s['by'] !== $seat));
}

function sunk_ships(?array $fleet, array $shots): array {
    if (!$fleet) return [];
    $hits = [];
    foreach ($shots as $s) if ($s['hit']) $hits[$s['r'] * BS_SIZE + $s['c']] = true;
    $out = [];
    foreach ($fleet as $ship) {
        $all = true;
        foreach (ship_cells($ship) as [$r, $c]) if (!isset($hits[$r * BS_SIZE + $c])) { $all = false; break; }
        if ($all) $out[] = $ship;
    }
    return $out;
}

/** Fires a shot from $seat. Throws GameError on illegal moves. */
function do_fire(array &$state, int $seat, int $r, int $c): void {
    if ($state['status'] !== 'playing') throw new GameError('not_playing');
    if ($state['turn'] !== $seat) throw new GameError('not_your_turn');
    if ($r < 0 || $c < 0 || $r >= BS_SIZE || $c >= BS_SIZE) throw new GameError('bad_cell');
    $target = 1 - $seat;
    foreach ($state['shots'] as $s) if ($s['by'] === $seat && $s['r'] === $r && $s['c'] === $c) throw new GameError('already_shot');
    $ship = ship_at($state['seats'][$target]['fleet'], $r, $c);
    $shot = ['seq' => $state['seq'] + 1, 'by' => $seat, 'r' => $r, 'c' => $c, 'hit' => $ship !== null, 'sunk' => null];
    $state['shots'][] = $shot;
    $state['seq']++;
    $on = shots_on($state, $target);
    if ($ship && count(sunk_ships([$ship], $on)) === 1) {
        $state['shots'][count($state['shots']) - 1]['sunk'] = $ship;
    }
    $state['lastShotAt'] = now_f();
    if (count(sunk_ships($state['seats'][$target]['fleet'], $on)) === count(BS_SHIPS)) {
        $state['status'] = 'over';
        $state['winner'] = $seat;
    } else {
        $state['turn'] = $target;
    }
}

/** Server-side computer captain (used for "Add Computer" and for idle players). */
function ai_choose(array $state, int $seat, string $level): array {
    $target = 1 - $seat;
    $on = shots_on($state, $target);
    $grid = array_fill(0, BS_SIZE * BS_SIZE, 0); // 0 unknown, 1 miss, 2 hit, 3 sunk
    foreach ($on as $s) $grid[$s['r'] * BS_SIZE + $s['c']] = $s['hit'] ? 2 : 1;
    foreach (sunk_ships($state['seats'][$target]['fleet'], $on) as $ship)
        foreach (ship_cells($ship) as [$r, $c]) $grid[$r * BS_SIZE + $c] = 3;
    $g = fn($r, $c) => ($r < 0 || $c < 0 || $r >= BS_SIZE || $c >= BS_SIZE) ? -1 : $grid[$r * BS_SIZE + $c];

    $unknown = []; $strong = []; $weak = [];
    for ($i = 0; $i < BS_SIZE * BS_SIZE; $i++) if ($grid[$i] === 0) $unknown[] = [intdiv($i, BS_SIZE), $i % BS_SIZE];
    if (!$unknown) return [0, 0];
    for ($i = 0; $i < BS_SIZE * BS_SIZE; $i++) {
        if ($grid[$i] !== 2) continue;
        $r = intdiv($i, BS_SIZE); $c = $i % BS_SIZE;
        foreach ([[0, 1], [1, 0]] as [$dr, $dc]) {
            if ($g($r + $dr, $c + $dc) === 2 || $g($r - $dr, $c - $dc) === 2) {
                $a = 0; while ($g($r - $dr * ($a + 1), $c - $dc * ($a + 1)) === 2) $a++;
                $b = 0; while ($g($r + $dr * ($b + 1), $c + $dc * ($b + 1)) === 2) $b++;
                foreach ([[$r - $dr * ($a + 1), $c - $dc * ($a + 1)], [$r + $dr * ($b + 1), $c + $dc * ($b + 1)]] as [$rr, $cc])
                    if ($g($rr, $cc) === 0) $strong[] = [$rr, $cc];
            }
        }
        foreach ([[0, 1], [1, 0], [0, -1], [-1, 0]] as [$dr, $dc])
            if ($g($r + $dr, $c + $dc) === 0) $weak[] = [$r + $dr, $c + $dc];
    }
    $pick = fn(array $a) => $a[random_int(0, count($a) - 1)];
    if ($level === 'easy') {
        if (random_int(0, 99) < 62) return $pick($unknown);
        if ($strong && random_int(0, 99) < 50) return $pick($strong);
        if ($weak && random_int(0, 99) < 50) return $pick($weak);
        return $pick($unknown);
    }
    if ($strong) return $pick($strong);
    if ($weak) return $pick($weak);
    if ($level === 'normal') return $pick($unknown);
    $parity = array_values(array_filter($unknown, fn($p) => ($p[0] + $p[1]) % 2 === 0));
    return $pick($parity ?: $unknown);
}

function new_seat(string $name, string $avatar, string $color, bool $ai = false, string $level = 'normal'): array {
    return [
        'name' => $name, 'avatar' => $avatar, 'color' => $color,
        'token' => new_token(), 'ai' => $ai, 'human' => !$ai, 'level' => $level,
        'idle' => false, 'left' => false, 'lastSeen' => now_f(), 'fleet' => null, 'rematch' => $ai,
    ];
}

function computer_seat(string $level): array {
    return new_seat('🤖 ' . AI_NAMES[random_int(0, count(AI_NAMES) - 1)], '🤖', '#e74c3c', true, $level);
}

/** Starts a new round once two seats are filled. */
function start_round(array &$state): void {
    $state['status'] = 'placing';
    $state['shots'] = [];
    $state['seq'] = 0;
    $state['winner'] = -1;
    $state['turn'] = random_int(0, 1);
    foreach ($state['seats'] as &$s) { $s['fleet'] = null; $s['rematch'] = $s['ai']; }
    unset($s);
}

/**
 * Advances everything that happens without a player action:
 * idle takeover, computer placing ships, computer shots, round start.
 * Returns true if anything changed.
 */
function tick(array &$state): bool {
    $now = now_f();
    $changed = false;
    if (in_array($state['status'], ['placing', 'playing'], true)) {
        foreach ($state['seats'] as &$s) {
            if ($s['human'] && !$s['ai'] && $now - $s['lastSeen'] > IDLE_TAKEOVER) {
                $s['ai'] = true; $s['idle'] = true; $s['level'] = 'normal'; $changed = true;
            }
        }
        unset($s);
    }
    if ($state['status'] === 'lobby' && count($state['seats']) === 2) { start_round($state); $changed = true; }
    if ($state['status'] === 'placing') {
        foreach ($state['seats'] as &$s) if ($s['ai'] && !$s['fleet']) { $s['fleet'] = random_fleet(); $changed = true; }
        unset($s);
        if ($state['seats'][0]['fleet'] && $state['seats'][1]['fleet']) {
            $state['status'] = 'playing';
            $state['lastShotAt'] = $now - AI_SHOT_DELAY + 1.5;
            $changed = true;
        }
    }
    if ($state['status'] === 'playing') {
        $seat = $state['turn'];
        $s = $state['seats'][$seat];
        if ($s['ai'] && $now - ($state['lastShotAt'] ?? 0) >= AI_SHOT_DELAY) {
            [$r, $c] = ai_choose($state, $seat, $s['level']);
            do_fire($state, $seat, $r, $c);
            $changed = true;
        }
    }
    if ($state['status'] === 'over') {
        $all = count($state['seats']) === 2;
        foreach ($state['seats'] as $s) if (!$s['rematch'] && !$s['ai']) $all = false;
        if ($all) { $state['round']++; start_round($state); $changed = true; }
    }
    return $changed;
}

function public_player(array $s, bool $me): array {
    $now = now_f();
    return [
        'name' => $s['name'], 'avatar' => $s['avatar'], 'color' => $s['color'],
        'ai' => $s['ai'], 'idle' => $s['idle'], 'placed' => $s['fleet'] !== null,
        'connected' => $s['ai'] || ($now - $s['lastSeen'] < ACTIVE_WINDOW), 'rematch' => $s['rematch'], 'me' => $me,
    ];
}

/** What seat $me is allowed to see. Opponent ship positions are never sent until sunk. */
function build_view(array $state, int $me): array {
    $players = [];
    foreach ($state['seats'] as $i => $s) $players[] = public_player($s, $i === $me);
    $view = [
        'code' => $state['code'], 'status' => $state['status'], 'round' => $state['round'],
        'mySeat' => $me, 'isHost' => $me === $state['host'], 'players' => $players,
        'myTurn' => $state['status'] === 'playing' && $state['turn'] === $me,
        'seq' => $state['seq'], 'winner' => null, 'shots' => [], 'opp' => null,
        'me' => array_merge(public_player($state['seats'][$me], true), ['fleet' => $state['seats'][$me]['fleet']]),
    ];
    if (count($state['seats']) === 2) {
        $o = 1 - $me;
        $view['opp'] = array_merge(public_player($state['seats'][$o], false), [
            'sunkShips' => sunk_ships($state['seats'][$o]['fleet'], shots_on($state, $o)),
        ]);
    }
    foreach ($state['shots'] as $s) {
        $view['shots'][] = ['seq' => $s['seq'], 'by' => $s['by'] === $me ? 'me' : 'opp',
            'r' => $s['r'], 'c' => $s['c'], 'hit' => $s['hit'], 'sunk' => $s['sunk']];
    }
    if ($state['status'] === 'over') $view['winner'] = $state['winner'] === $me ? 'me' : 'opp';
    return $view;
}
