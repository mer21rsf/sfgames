<?php
// =====================================================================
//  Room state polling (version based: 204 = nothing changed) and race
//  snapshots (host pushes ~10/s while racing, guests poll them).
// =====================================================================
declare(strict_types=1);
require_once __DIR__ . DIRECTORY_SEPARATOR . 'config.php';
require_once __DIR__ . DIRECTORY_SEPARATOR . 'room_lib.php';

$in = input();
$db = db();
$code = clean_code($in['code'] ?? '');
$st = $db->prepare('SELECT * FROM rooms WHERE code = ?'); $st->execute([$code]);
$room = $st->fetch();
if (!$room) fail('no_room', 404);
$tok = (string) ($in['token'] ?? '');
$st = $db->prepare('SELECT * FROM players WHERE code = ? AND token = ?'); $st->execute([$code, $tok]);
$me = $st->fetch();
if (!$me || $tok === '') fail('not_in_room', 403);
$now = now_ms();
$db->prepare('UPDATE players SET seen = ? WHERE code = ? AND seat = ?')->execute([$now, $code, $me['seat']]);

// ---- race snapshots
if (isset($in['snap'])) {
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
        if ((int) $me['seat'] !== (int) $room['host_seat']) fail('not_host', 403);
        $snap = json_encode($in['snap']);
        if ($snap === false || strlen($snap) > 65000) fail('too_big');
        $db->prepare('INSERT INTO snaps (code, sv, snap) VALUES (?, 1, ?) ON CONFLICT(code) DO UPDATE SET sv = sv + 1, snap = excluded.snap')->execute([$code, $snap]);
        $st = $db->prepare('SELECT sv FROM snaps WHERE code = ?'); $st->execute([$code]);
        out(['sv' => (int) $st->fetchColumn()]);
    }
    $st = $db->prepare('SELECT sv, snap FROM snaps WHERE code = ?'); $st->execute([$code]);
    $s = $st->fetch();
    if (!$s || (int) $s['sv'] <= (int) ($in['since'] ?? 0)) no_change();
    echo '{"sv":' . (int) $s['sv'] . ',"now":' . $now . ',"snap":' . $s['snap'] . '}';
    exit;
}

// ---- room state
room_host_check($db, $room);
$st = $db->prepare('SELECT * FROM rooms WHERE code = ?'); $st->execute([$code]);
$room = $st->fetch();
if ((int) $room['ver'] <= (int) ($in['since'] ?? 0)) no_change();
out(['ver' => (int) $room['ver'], 'room' => room_public($db, $room)]);
