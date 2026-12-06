<?php
// =====================================================================
//  Rooms: create / join / list / me / leave / settings / start / finish / lobby
//  Same rules as LocalRoomServer in js/net.js (used by the host phone).
// =====================================================================
declare(strict_types=1);
require_once __DIR__ . DIRECTORY_SEPARATOR . 'config.php';
require_once __DIR__ . DIRECTORY_SEPARATOR . 'cleanup.php';
require_once __DIR__ . DIRECTORY_SEPARATOR . 'room_lib.php';

$in = input();
$action = (string) ($in['action'] ?? '');
$db = db();
if (random_int(1, 20) === 1) cleanup();

function bump(PDO $db, string $code): void { room_bump($db, $code); }
function auth(PDO $db, string $code, string $tok): array {
    $st = $db->prepare('SELECT * FROM players WHERE code = ? AND token = ?'); $st->execute([$code, $tok]);
    $p = $st->fetch(); if (!$p || $tok === '') fail('not_in_room', 403);
    $db->prepare('UPDATE players SET seen = ? WHERE code = ? AND seat = ?')->execute([now_ms(), $code, $p['seat']]);
    return $p;
}

if ($action === 'list') {
    // Room list only for devices on the local network (never shown online)
    if (!is_lan_ip(client_ip())) out(['rooms' => []]);
    $rooms = [];
    $st = $db->query("SELECT * FROM rooms WHERE status = 'lobby' ORDER BY created DESC LIMIT 30");
    foreach ($st->fetchAll() as $r) {
        $ps = players_of($db, $r['code']); if (!$ps) continue;
        $host = ''; foreach ($ps as $p) if ((int) $p['seat'] === (int) $r['host_seat']) $host = $p['name'];
        $s = json_decode($r['settings'], true) ?: [];
        $rooms[] = ['code' => $r['code'], 'host' => $host, 'players' => count($ps), 'max' => $s['max'] ?? MAX_RACERS, 'track' => $s['trackName'] ?? ''];
    }
    out(['rooms' => $rooms]);
}

if ($action === 'create') {
    rate_limit('create', 10, 60);
    $name = clean_name($in['name'] ?? ''); $marble = clean_marble($in['marble'] ?? []); $settings = clean_settings($in['settings'] ?? []);
    $db->exec('BEGIN IMMEDIATE');
    do { $code = ''; for ($i = 0; $i < 4; $i++) $code .= CODE_CHARS[random_int(0, strlen(CODE_CHARS) - 1)]; } while (room_load($db, $code));
    $now = now_ms(); $tok = token();
    $db->prepare("INSERT INTO rooms (code, created, updated, ver, status, host_seat, settings) VALUES (?, ?, ?, 1, 'lobby', 0, ?)")
       ->execute([$code, $now, $now, json_encode($settings)]);
    $db->prepare('INSERT INTO players (code, seat, name, token, marble, ready, seen) VALUES (?, 0, ?, ?, ?, 1, ?)')
       ->execute([$code, $name, $tok, json_encode($marble), $now]);
    $db->exec('COMMIT');
    out(['code' => $code, 'token' => $tok, 'seat' => 0]);
}

$code = clean_code($in['code'] ?? '');
$room = $code !== '' ? room_load($db, $code) : null;
if (!$room) fail('no_room', 404);

if ($action === 'join') {
    rate_limit('join', 30, 60);
    $name = clean_name($in['name'] ?? ''); $marble = clean_marble($in['marble'] ?? []); $now = now_ms();
    $db->exec('BEGIN IMMEDIATE');
    $players = players_of($db, $code);
    foreach ($players as $p) {
        if ($p['name'] === $name) {
            if ($now - (int) $p['seen'] > 8000) {           // same name came back: restore the seat
                $tok = token();
                $db->prepare('UPDATE players SET token = ?, seen = ?, marble = ? WHERE code = ? AND seat = ?')->execute([$tok, $now, json_encode($marble), $code, $p['seat']]);
                bump($db, $code); $db->exec('COMMIT');
                out(['code' => $code, 'token' => $tok, 'seat' => (int) $p['seat']]);
            }
            $db->exec('ROLLBACK'); fail('name_taken', 409);
        }
    }
    $s = json_decode($room['settings'], true) ?: [];
    if (count($players) >= min(MAX_RACERS, (int) ($s['max'] ?? MAX_RACERS))) { $db->exec('ROLLBACK'); fail('room_full', 409); }
    $seat = 0; foreach ($players as $p) $seat = max($seat, (int) $p['seat'] + 1);
    $tok = token();
    $db->prepare('INSERT INTO players (code, seat, name, token, marble, ready, seen) VALUES (?, ?, ?, ?, ?, 0, ?)')->execute([$code, $seat, $name, $tok, json_encode($marble), $now]);
    bump($db, $code); $db->exec('COMMIT');
    out(['code' => $code, 'token' => $tok, 'seat' => $seat]);
}

$me = auth($db, $code, (string) ($in['token'] ?? ''));
$isHost = (int) $me['seat'] === (int) $room['host_seat'];

switch ($action) {
    case 'me':
        if (isset($in['marble'])) $db->prepare('UPDATE players SET marble = ? WHERE code = ? AND seat = ?')->execute([json_encode(clean_marble($in['marble'])), $code, $me['seat']]);
        if (isset($in['ready'])) $db->prepare('UPDATE players SET ready = ? WHERE code = ? AND seat = ?')->execute([$in['ready'] ? 1 : 0, $code, $me['seat']]);
        bump($db, $code); out(['ok' => true]);
    case 'leave':
        $db->prepare('DELETE FROM players WHERE code = ? AND seat = ?')->execute([$code, $me['seat']]);
        if (!players_of($db, $code)) { $db->prepare('DELETE FROM rooms WHERE code = ?')->execute([$code]); $db->prepare('DELETE FROM snaps WHERE code = ?')->execute([$code]); }
        else { bump($db, $code); $room = room_load($db, $code); if ($room) room_host_check($db, $room); }
        out(['ok' => true]);
}
if (!$isHost) fail('not_host', 403);
switch ($action) {
    case 'settings':
        $db->prepare('UPDATE rooms SET settings = ? WHERE code = ?')->execute([json_encode(clean_settings($in['settings'] ?? [])), $code]);
        bump($db, $code); out(['ok' => true]);
    case 'start':
        $racers = [];
        foreach (array_slice(is_array($in['racers'] ?? null) ? $in['racers'] : [], 0, MAX_RACERS) as $r) {
            if (!is_array($r)) continue;
            $m = clean_marble($r);
            $racers[] = ['name' => clean_name($r['name'] ?? ''), 'color' => $m['color'], 'design' => $m['design'], 'seat' => (int) ($r['seat'] ?? -1),
                         'bot' => !empty($r['bot']), 'luck' => max(0.9, min(1.1, (float) ($r['luck'] ?? 1)))];
        }
        if (!$racers) fail('bad_racers');
        $startAt = now_ms() + 4500;
        $race = ['seed' => (int) ($in['seed'] ?? random_int(1, 1000000000)), 'racers' => $racers, 'startAt' => $startAt];
        $db->prepare("UPDATE rooms SET status = 'racing', race = ?, results = NULL WHERE code = ?")->execute([json_encode($race), $code]);
        $db->prepare('DELETE FROM snaps WHERE code = ?')->execute([$code]);
        bump($db, $code); out(['ok' => true, 'startAt' => $startAt]);
    case 'finish':
        $res = [];
        foreach (array_slice(is_array($in['results'] ?? null) ? $in['results'] : [], 0, MAX_RACERS) as $r) {
            if (!is_array($r)) continue;
            $res[] = ['id' => (int) ($r['id'] ?? 0), 'name' => clean_name($r['name'] ?? ''), 'color' => clean_color($r['color'] ?? ''), 'time' => round(max(0, (float) ($r['time'] ?? 0)), 2), 'place' => (int) ($r['place'] ?? 0)];
        }
        $db->prepare("UPDATE rooms SET status = 'results', results = ? WHERE code = ?")->execute([json_encode($res), $code]);
        bump($db, $code); out(['ok' => true]);
    case 'lobby':
        $db->prepare("UPDATE rooms SET status = 'lobby', race = NULL, results = NULL WHERE code = ?")->execute([$code]);
        bump($db, $code); out(['ok' => true]);
}
fail('bad_action');
