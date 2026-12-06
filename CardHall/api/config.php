<?php
// Card Hall — shared server setup. PHP 8.1+ with pdo_sqlite.
declare(strict_types=1);

ini_set('display_errors', '0');          // never leak PHP errors to players
error_reporting(E_ALL);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
// Allow the game to be wrapped in an app (APK) that talks to this server.
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type');
header('Access-Control-Allow-Methods: POST, GET, OPTIONS');
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') { http_response_code(204); exit; }

const ROOM_MAX_AGE = 6 * 3600;           // rooms older than 6 hours are removed
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O (and no digits) so codes are easy to read
const MAX_BODY = 600000;

set_exception_handler(function (Throwable $e) {
    error_log('[CardHall] ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    out(['ok' => false, 'error' => 'Server hiccup. Please try again.'], 500);
});

function out(array $data, int $code = 200): never {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}
function fail(string $msg, int $code = 400): never { out(['ok' => false, 'error' => $msg], $code); }

function db(): PDO {
    static $pdo = null;
    if ($pdo) return $pdo;
    $dir = dirname(__DIR__) . '/data';
    if (!is_dir($dir) && !@mkdir($dir, 0775, true)) fail('The data folder is missing. See README (permissions).', 500);
    if (!is_writable($dir)) fail('The server cannot write to CardHall/data. See README (permissions).', 500);
    $pdo = new PDO('sqlite:' . $dir . '/cardhall.sqlite', null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $pdo->exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=4000; PRAGMA synchronous=NORMAL;');
    $pdo->exec('CREATE TABLE IF NOT EXISTS rooms (
        code TEXT PRIMARY KEY, game TEXT NOT NULL, status TEXT NOT NULL DEFAULT \'lobby\',
        host_token TEXT NOT NULL, opts TEXT NOT NULL DEFAULT \'{}\', version INTEGER NOT NULL DEFAULT 0,
        hoststate TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL)');
    $pdo->exec('CREATE TABLE IF NOT EXISTS players (
        code TEXT NOT NULL, seat INTEGER NOT NULL, name TEXT NOT NULL, avatar TEXT NOT NULL DEFAULT \'\',
        color TEXT NOT NULL DEFAULT \'\', token TEXT NOT NULL, last_seen INTEGER NOT NULL,
        PRIMARY KEY (code, seat))');
    $pdo->exec('CREATE TABLE IF NOT EXISTS views (
        code TEXT NOT NULL, seat INTEGER NOT NULL, version INTEGER NOT NULL, json TEXT NOT NULL,
        PRIMARY KEY (code, seat))');
    $pdo->exec('CREATE TABLE IF NOT EXISTS actions (
        id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, seat INTEGER NOT NULL,
        json TEXT NOT NULL, created INTEGER NOT NULL)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS ix_actions ON actions(code, id)');
    // chat + voice (WebRTC signaling)
    $pdo->exec('CREATE TABLE IF NOT EXISTS chat (
        id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, seat INTEGER NOT NULL, name TEXT NOT NULL,
        avatar TEXT NOT NULL, color TEXT NOT NULL, text TEXT NOT NULL, created REAL NOT NULL)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS ix_chat ON chat(code, id)');
    $pdo->exec('CREATE TABLE IF NOT EXISTS signals (
        id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, from_seat INTEGER NOT NULL, to_seat INTEGER NOT NULL,
        kind TEXT NOT NULL, json TEXT NOT NULL, created INTEGER NOT NULL)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS ix_signals ON signals(code, to_seat, id)');
    $pdo->exec('CREATE TABLE IF NOT EXISTS voice (
        code TEXT NOT NULL, seat INTEGER NOT NULL, muted INTEGER NOT NULL DEFAULT 1, last_seen INTEGER NOT NULL,
        PRIMARY KEY (code, seat))');
    $pdo->exec('CREATE INDEX IF NOT EXISTS ix_players_token ON players(token)');
    if (random_int(1, 50) === 1) cleanup($pdo);
    return $pdo;
}

function cleanup(PDO $pdo): int {
    $cut = time() - ROOM_MAX_AGE;
    $old = $pdo->prepare('SELECT code FROM rooms WHERE updated < ?');
    $old->execute([$cut]);
    $codes = $old->fetchAll(PDO::FETCH_COLUMN);
    foreach ($codes as $c) {
        foreach (['actions', 'views', 'players', 'rooms', 'chat', 'signals', 'voice'] as $t) {
            $pdo->prepare("DELETE FROM $t WHERE code = ?")->execute([$c]);
        }
    }
    // keep the action log short
    $pdo->prepare('DELETE FROM actions WHERE created < ?')->execute([time() - 1800]);
    $pdo->prepare('DELETE FROM signals WHERE created < ?')->execute([time() - 120]);
    return count($codes);
}

function input(): array {
    $raw = file_get_contents('php://input', false, null, 0, MAX_BODY + 1);
    if ($raw === false || strlen($raw) > MAX_BODY) fail('Request too big.', 413);
    $data = $raw !== '' ? json_decode($raw, true) : $_GET;
    return is_array($data) ? $data : [];
}

function clean_name(mixed $s, int $max = 16): string {
    $s = is_string($s) ? $s : '';
    $s = preg_replace('/[\x00-\x1F\x7F<>"\'`\\\\]/u', '', $s) ?? '';
    $s = trim($s);
    if (function_exists('mb_substr')) $s = mb_substr($s, 0, $max); else $s = substr($s, 0, $max);
    return $s;
}
function clean_code(mixed $s): string {
    $s = strtoupper(is_string($s) ? $s : '');
    return preg_match('/^[A-Z]{4}$/', $s) ? $s : '';
}
function clean_token(mixed $s): string {
    return (is_string($s) && preg_match('/^[a-f0-9]{32}$/', $s)) ? $s : '';
}
function clean_color(mixed $s): string {
    return (is_string($s) && preg_match('/^#[0-9a-fA-F]{6}$/', $s)) ? $s : '#8a5ae8';
}
function new_token(): string { return bin2hex(random_bytes(16)); }
function new_code(PDO $pdo): string {
    for ($i = 0; $i < 50; $i++) {
        $c = '';
        for ($k = 0; $k < 4; $k++) $c .= CODE_CHARS[random_int(0, strlen(CODE_CHARS) - 1)];
        $q = $pdo->prepare('SELECT 1 FROM rooms WHERE code = ?');
        $q->execute([$c]);
        if (!$q->fetchColumn()) return $c;
    }
    fail('Could not make a room code. Try again.', 500);
}

function room(PDO $pdo, string $code): array {
    $q = $pdo->prepare('SELECT * FROM rooms WHERE code = ?');
    $q->execute([$code]);
    $r = $q->fetch();
    if (!$r) fail('Room not found. Check the code!', 404);
    return $r;
}
/** Find the player that owns a token in a room; also refreshes last_seen. */
function me(PDO $pdo, string $code, string $token): array {
    if ($token === '') fail('Missing player token.', 403);
    $q = $pdo->prepare('SELECT * FROM players WHERE code = ? AND token = ?');
    $q->execute([$code, $token]);
    $p = $q->fetch();
    if (!$p) fail('You are not in this room any more. Please join again.', 403);
    $pdo->prepare('UPDATE players SET last_seen = ? WHERE code = ? AND seat = ?')->execute([time(), $code, $p['seat']]);
    return $p;
}
function require_host(array $room, string $token): void {
    if ($token === '' || !hash_equals($room['host_token'], $token)) fail('Only the host can do that.', 403);
}
function players_list(PDO $pdo, string $code): array {
    $q = $pdo->prepare('SELECT seat, name, avatar, color, last_seen FROM players WHERE code = ? ORDER BY seat');
    $q->execute([$code]);
    $now = time();
    return array_map(fn($p) => [
        'seat' => (int)$p['seat'], 'name' => $p['name'], 'avatar' => $p['avatar'], 'color' => $p['color'],
        'online' => ($now - (int)$p['last_seen']) < 15, 'idle' => $now - (int)$p['last_seen'],
    ], $q->fetchAll());
}
function touch_room(PDO $pdo, string $code): void {
    $pdo->prepare('UPDATE rooms SET updated = ? WHERE code = ?')->execute([time(), $code]);
}
