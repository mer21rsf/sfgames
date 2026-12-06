<?php
// config.php — shared setup: settings, SQLite connection, JSON helpers, input cleaning.
declare(strict_types=1);

ini_set('display_errors', '0');
ini_set('log_errors', '1');
error_reporting(E_ALL);

const ROOM_MAX_AGE   = 6 * 3600;  // rooms older than this are deleted
const IDLE_TAKEOVER  = 45;        // seconds without a poll before the computer takes over a seat
const ACTIVE_WINDOW  = 8;         // seconds — a seat polled this recently is "connected"
const AI_SHOT_DELAY  = 3.4;       // seconds the computer waits after the last shot (lets animations finish)
const LOBBY_LIST_AGE = 600;       // open rooms shown in "Rooms on this network" if active in last 10 min
const CODE_LETTERS   = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O (and no digits at all)

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
// Allows the game to be wrapped as an app (APK) that talks to this server on the LAN.
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') { http_response_code(204); exit; }

set_exception_handler(function (Throwable $e) {
    error_log('[Battleship] ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    out(['ok' => false, 'error' => 'server']);
});

function out(array $data): never {
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function fail(string $code): never {
    out(['ok' => false, 'error' => $code]);
}

function db(): PDO {
    static $pdo = null;
    if ($pdo) return $pdo;
    $dir = __DIR__ . '/../data';
    if (!is_dir($dir)) @mkdir($dir, 0775, true);
    if (!is_writable($dir)) fail('data_not_writable');
    $pdo = new PDO('sqlite:' . $dir . '/battleship.sqlite');
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    $pdo->exec('PRAGMA busy_timeout = 5000');
    $pdo->exec('PRAGMA journal_mode = WAL');
    $pdo->exec('CREATE TABLE IF NOT EXISTS rooms (
        code TEXT PRIMARY KEY,
        created INTEGER NOT NULL,
        updated INTEGER NOT NULL,
        status TEXT NOT NULL,
        state TEXT NOT NULL
    )');
    $pdo->exec('CREATE INDEX IF NOT EXISTS rooms_updated ON rooms(updated)');
    return $pdo;
}

function input(): array {
    $raw = file_get_contents('php://input') ?: '';
    $data = [];
    if ($raw !== '') {
        $j = json_decode($raw, true);
        if (is_array($j)) $data = $j;
    }
    return array_merge($_GET, $data);
}

function clean_text($s, int $max = 16, string $fallback = ''): string {
    $s = is_string($s) ? $s : '';
    $s = strip_tags($s);
    $s = preg_replace('/[\x00-\x1F\x7F<>"\'`\\\\]/u', '', $s) ?? '';
    $s = trim(preg_replace('/\s+/u', ' ', $s) ?? '');
    $s = mb_substr($s, 0, $max);
    return $s === '' ? $fallback : $s;
}

function clean_code($s): string {
    $s = strtoupper(is_string($s) ? $s : '');
    $s = preg_replace('/[^A-Z]/', '', $s) ?? '';
    return substr($s, 0, 4);
}

function clean_color($s): string {
    return (is_string($s) && preg_match('/^#[0-9a-fA-F]{6}$/', $s)) ? $s : '#2e86de';
}

function clean_token($s): string {
    return (is_string($s) && preg_match('/^[a-f0-9]{32}$/', $s)) ? $s : '';
}

function new_token(): string { return bin2hex(random_bytes(16)); }

function new_code(PDO $pdo): string {
    $q = $pdo->prepare('SELECT 1 FROM rooms WHERE code = ?');
    for ($i = 0; $i < 200; $i++) {
        $code = '';
        for ($j = 0; $j < 4; $j++) $code .= CODE_LETTERS[random_int(0, strlen(CODE_LETTERS) - 1)];
        $q->execute([$code]);
        if (!$q->fetchColumn()) return $code;
    }
    fail('server');
}

function now_f(): float { return microtime(true); }

/**
 * Runs $fn(&$state) inside a write transaction for room $code.
 * $fn returns true if the state changed (it will be saved).
 */
function with_room(string $code, callable $fn): array {
    $pdo = db();
    $pdo->exec('BEGIN IMMEDIATE');
    try {
        $q = $pdo->prepare('SELECT state FROM rooms WHERE code = ?');
        $q->execute([$code]);
        $row = $q->fetch();
        if (!$row) { $pdo->exec('ROLLBACK'); fail('no_room'); }
        $state = json_decode($row['state'], true);
        $changed = $fn($state);
        if ($changed) {
            $u = $pdo->prepare('UPDATE rooms SET state = ?, status = ?, updated = ? WHERE code = ?');
            $u->execute([json_encode($state, JSON_UNESCAPED_UNICODE), $state['status'], time(), $code]);
        }
        $pdo->exec('COMMIT');
        return $state;
    } catch (GameError $e) {
        try { $pdo->exec('ROLLBACK'); } catch (Throwable $ignored) {}
        fail($e->getMessage());
    } catch (Throwable $e) {
        try { $pdo->exec('ROLLBACK'); } catch (Throwable $ignored) {}
        throw $e;
    }
}

/** Thrown inside with_room() callbacks for friendly, expected errors (message = error code). */
class GameError extends Exception {}

function seat_by_token(array $state, string $token): int {
    if ($token === '') return -1;
    foreach ($state['seats'] as $i => $s) if (hash_equals($s['token'], $token)) return $i;
    return -1;
}
