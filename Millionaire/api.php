<?php
/*
 * Block Millionaire 3D - LAN game server
 * Drop this folder (Millionaire/) next to Millionaire.html in your Apache web root.
 * Requires PHP 7.4+ (8.x recommended). No database needed: rooms are JSON files in rooms/.
 * The rooms/ folder must be writable by the web server user (e.g. www-data).
 */
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') { exit; }

const ROOM_TTL   = 12 * 3600;   // delete rooms idle for 12 hours
const MAX_STATE  = 400000;      // bytes
const MAX_LOG    = 60;          // event batches kept for late pollers
const MAX_PLAYERS= 6;

$DIR = __DIR__ . '/rooms';
if (!is_dir($DIR)) { @mkdir($DIR, 0775, true); }
if (!is_writable($DIR)) { fail('Server setup: the Millionaire/rooms folder is not writable by the web server', 500); }

function out($a, $code = 200) { http_response_code($code); echo json_encode($a, JSON_UNESCAPED_UNICODE); exit; }
function fail($msg, $code = 400, $extra = []) { out(['error' => $msg] + $extra, $code); }

$action = $_GET['a'] ?? '';
$raw = file_get_contents('php://input');
$in = json_decode($raw ?: '{}', true);
if (!is_array($in)) { $in = []; }

function room_path($code) {
    global $DIR;
    if (!preg_match('/^[A-Z]{4}$/', (string)$code)) { fail('Bad game code'); }
    return "$DIR/$code.json";
}
/* Open a room with an exclusive lock, run $fn(room) and save if it returns ['save'=>room]. */
function with_room($code, callable $fn) {
    $path = room_path($code);
    if (!file_exists($path)) { fail('Game not found. Check the code.', 404); }
    $fh = fopen($path, 'c+');
    if (!$fh) { fail('Cannot open room file', 500); }
    flock($fh, LOCK_EX);
    $room = json_decode(stream_get_contents($fh), true);
    if (!is_array($room)) { flock($fh, LOCK_UN); fclose($fh); fail('Room data damaged', 500); }
    $res = $fn($room);
    if (isset($res['save'])) {
        $res['save']['updated'] = time();
        ftruncate($fh, 0); rewind($fh);
        fwrite($fh, json_encode($res['save'], JSON_UNESCAPED_UNICODE));
        fflush($fh);
    }
    flock($fh, LOCK_UN); fclose($fh);
    out($res['out']);
}
function player_of($room, $token) {
    if (!is_string($token) || !isset($room['tokens'][$token])) { fail('Not a player in this game', 403); }
    return $room['tokens'][$token];
}
function cleanup() {
    global $DIR;
    foreach (glob("$DIR/*.json") ?: [] as $f) { if (filemtime($f) < time() - ROOM_TTL) { @unlink($f); } }
}
function check_state($s) {
    if (!is_string($s) || strlen($s) > MAX_STATE) { fail('Bad state'); }
    $o = json_decode($s);
    if (!is_object($o) || !isset($o->players) || !is_array($o->players)) { fail('Bad state'); }
    return $o;
}

switch ($action) {
case 'create': {
    cleanup();
    $state = $in['state'] ?? '';
    check_state($state);
    $letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    for ($try = 0; $try < 50; $try++) {
        $code = '';
        for ($i = 0; $i < 4; $i++) { $code .= $letters[random_int(0, strlen($letters) - 1)]; }
        $path = room_path($code);
        $fh = @fopen($path, 'x');
        if ($fh) {
            $token = bin2hex(random_bytes(16));
            $room = ['version' => 1, 'tokens' => [$token => 0], 'log' => [], 'state' => $state, 'updated' => time()];
            fwrite($fh, json_encode($room, JSON_UNESCAPED_UNICODE)); fclose($fh);
            out(['code' => $code, 'token' => $token, 'playerId' => 0, 'version' => 1]);
        }
    }
    fail('Could not create a room, try again', 500);
}
case 'join': {
    $code = strtoupper(trim($in['code'] ?? ''));
    $name = mb_substr(trim((string)($in['name'] ?? 'Player')), 0, 14) ?: 'Player';
    $skin = max(0, min(31, (int)($in['skin'] ?? 0)));
    with_room($code, function ($room) use ($name, $skin) {
        $st = json_decode($room['state']);
        if (($st->phase ?? '') !== 'lobby') { fail('This game has already started'); }
        if (count($st->players) >= MAX_PLAYERS) { fail('This game is full'); }
        $id = 0;
        foreach ($st->players as $p) { $id = max($id, (int)$p->id + 1); }
        foreach ($room['tokens'] as $pid) { $id = max($id, (int)$pid + 1); }
        $used = array_map(function ($p) { return (int)$p->skin; }, $st->players);
        if (in_array($skin, $used, true)) { for ($k = 0; $k < 8; $k++) { if (!in_array($k, $used, true)) { $skin = $k; break; } } }
        $st->players[] = (object)['id' => $id, 'name' => $name, 'skin' => $skin, 'bot' => false];
        $token = bin2hex(random_bytes(16));
        $room['tokens'][$token] = $id;
        $room['version']++;
        $room['state'] = json_encode($st, JSON_UNESCAPED_UNICODE);
        $room['log'][] = ['v' => $room['version'], 'by' => $id, 'events' => [['t' => 'join', 'p' => $id]]];
        $room['log'] = array_slice($room['log'], -MAX_LOG);
        return ['save' => $room, 'out' => ['token' => $token, 'playerId' => $id, 'version' => $room['version'], 'state' => $room['state']]];
    });
}
case 'push': {
    $code = $in['code'] ?? '';
    with_room($code, function ($room) use ($in) {
        $by = player_of($room, $in['token'] ?? '');
        if ((int)($in['base'] ?? -1) !== (int)$room['version']) {
            fail('conflict', 409, ['version' => $room['version'], 'state' => $room['state']]);
        }
        check_state($in['state'] ?? '');
        $events = is_array($in['events'] ?? null) ? $in['events'] : [];
        $room['version']++;
        $room['state'] = $in['state'];
        $room['log'][] = ['v' => $room['version'], 'by' => $by, 'events' => $events];
        $room['log'] = array_slice($room['log'], -MAX_LOG);
        return ['save' => $room, 'out' => ['version' => $room['version']]];
    });
}
case 'poll': {
    $code = $in['code'] ?? '';
    $since = (int)($in['since'] ?? 0);
    with_room($code, function ($room) use ($in, $since) {
        player_of($room, $in['token'] ?? '');
        if ($room['version'] <= $since) { return ['out' => ['version' => $room['version'], 'same' => true]]; }
        $log = array_values(array_filter($room['log'], function ($e) use ($since) { return $e['v'] > $since; }));
        $snap = !$log || $log[0]['v'] > $since + 1;
        return ['out' => ['version' => $room['version'], 'state' => $room['state'], 'log' => $snap ? [] : $log, 'snap' => $snap]];
    });
}
case 'ping':
    out(['ok' => true, 'php' => PHP_VERSION]);
default:
    fail('Unknown action');
}
