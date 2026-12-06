<?php
// Shared room helpers for room.php and state.php.
declare(strict_types=1);
require_once __DIR__ . DIRECTORY_SEPARATOR . 'config.php';

function room_load(PDO $db, string $code): ?array {
    $st = $db->prepare('SELECT * FROM rooms WHERE code = ?'); $st->execute([$code]);
    $r = $st->fetch(); return $r ?: null;
}
function players_of(PDO $db, string $code): array {
    $st = $db->prepare('SELECT * FROM players WHERE code = ? ORDER BY seat'); $st->execute([$code]);
    return $st->fetchAll();
}
function room_bump(PDO $db, string $code): void { $db->prepare('UPDATE rooms SET ver = ver + 1, updated = ? WHERE code = ?')->execute([now_ms(), $code]); }
/** If the host disappeared (20 s), give the room to the next online player; a race without host goes back to the lobby. */
function room_host_check(PDO $db, array $room): void {
    $now = now_ms(); $players = players_of($db, $room['code']); $host = null;
    foreach ($players as $p) if ((int) $p['seat'] === (int) $room['host_seat']) $host = $p;
    if ($host && $now - (int) $host['seen'] <= 20000) return;
    if ($room['status'] === 'racing') { $db->prepare("UPDATE rooms SET status = 'lobby', race = NULL WHERE code = ?")->execute([$room['code']]); room_bump($db, $room['code']); }
    foreach ($players as $p) if ($now - (int) $p['seen'] < 15000) {
        if ((int) $p['seat'] !== (int) $room['host_seat']) { $db->prepare('UPDATE rooms SET host_seat = ? WHERE code = ?')->execute([$p['seat'], $room['code']]); room_bump($db, $room['code']); }
        break;
    }
}
function room_public(PDO $db, array $r): array {
    $now = now_ms(); $ps = [];
    foreach (players_of($db, $r['code']) as $p) $ps[] = ['seat' => (int) $p['seat'], 'name' => $p['name'], 'marble' => json_decode($p['marble'], true), 'ready' => (bool) $p['ready'], 'online' => $now - (int) $p['seen'] < 15000];
    return ['code' => $r['code'], 'status' => $r['status'], 'ver' => (int) $r['ver'], 'hostSeat' => (int) $r['host_seat'],
        'settings' => json_decode($r['settings'], true), 'race' => $r['race'] ? json_decode($r['race'], true) : null,
        'results' => $r['results'] ? json_decode($r['results'], true) : null, 'players' => $ps];
}
