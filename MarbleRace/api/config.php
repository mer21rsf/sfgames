<?php
// =====================================================================
//  Marble Race — shared server helpers (PHP 8.1+, SQLite via PDO)
//  Works on Linux Apache and Windows IIS: no hard-coded paths or IPs.
// =====================================================================
declare(strict_types=1);
ini_set('display_errors', '0');
error_reporting(E_ALL);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
// The APK loads the game from inside the app, so allow cross-origin JSON calls.
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') { http_response_code(204); exit; }

set_exception_handler(function (Throwable $e) {
    error_log('MarbleRace: ' . $e->getMessage());
    http_response_code(500);
    echo json_encode(['error' => 'server']);
    exit;
});

const DATA_DIR = __DIR__ . DIRECTORY_SEPARATOR . '..' . DIRECTORY_SEPARATOR . 'data';
const ROOM_MAX_AGE_MS = 6 * 3600 * 1000;
const MAX_RACERS = 16;
const PIECES = ['straight', 'left', 'right', 'uleft', 'uright', 'zigzag', 'drop', 'helixL', 'helixR', 'pegs', 'spinners', 'whirlpool'];
const THEMES = ['rainbow', 'jungle', 'ice', 'candy'];
const DESIGNS = ['swirl', 'cateye', 'galaxy', 'candy', 'rainbow', 'pearl', 'chrome'];
const WIDTHS = ['normal', 'wide', 'xwide'];
const LEVELS = ['easy', 'normal', 'hard', 'champion'];
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function db(): PDO {
    static $pdo = null;
    if ($pdo) return $pdo;
    if (!is_dir(DATA_DIR)) @mkdir(DATA_DIR, 0775, true);
    $pdo = new PDO('sqlite:' . DATA_DIR . DIRECTORY_SEPARATOR . 'marblerace.sqlite', null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $pdo->exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=4000;');
    $pdo->exec('CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, created INTEGER, updated INTEGER, ver INTEGER, status TEXT,
        host_seat INTEGER, settings TEXT, race TEXT, results TEXT)');
    $pdo->exec('CREATE TABLE IF NOT EXISTS players (code TEXT, seat INTEGER, name TEXT, token TEXT, marble TEXT, ready INTEGER, seen INTEGER,
        PRIMARY KEY (code, seat))');
    $pdo->exec('CREATE INDEX IF NOT EXISTS players_token ON players(token)');
    $pdo->exec('CREATE TABLE IF NOT EXISTS snaps (code TEXT PRIMARY KEY, sv INTEGER, snap TEXT)');
    $pdo->exec('CREATE TABLE IF NOT EXISTS scores (id INTEGER PRIMARY KEY AUTOINCREMENT, track TEXT, track_name TEXT, name TEXT, time REAL,
        racers INTEGER, created INTEGER, day TEXT)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS scores_track ON scores(track, time)');
    $pdo->exec('CREATE TABLE IF NOT EXISTS lb_tokens (token TEXT PRIMARY KEY, created INTEGER, ip TEXT)');
    $pdo->exec('CREATE TABLE IF NOT EXISTS tracks (id TEXT PRIMARY KEY, name TEXT, theme TEXT, pieces TEXT, author TEXT, created INTEGER)');
    $pdo->exec('CREATE TABLE IF NOT EXISTS rate (ip TEXT, bucket TEXT, ts INTEGER)');
    return $pdo;
}

function now_ms(): int { return (int) floor(microtime(true) * 1000); }
function out(array $data, int $code = 200): never { http_response_code($code); $data['now'] = $data['now'] ?? now_ms(); echo json_encode($data, JSON_UNESCAPED_UNICODE); exit; }
function fail(string $err, int $code = 400): never { out(['error' => $err], $code); }
function no_change(): never { http_response_code(204); exit; }

/** GET parameters merged with a JSON body. */
function input(): array {
    $in = $_GET;
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
        $raw = file_get_contents('php://input', false, null, 0, 300000);
        if ($raw !== false && $raw !== '') {
            $j = json_decode($raw, true);
            if (!is_array($j)) fail('bad_json');
            $in = array_merge($in, $j);
        }
    }
    return $in;
}
function client_ip(): string { return (string) ($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'); }
/** True for private / local network addresses (LAN). */
function is_lan_ip(string $ip): bool {
    if ($ip === '::1' || str_starts_with($ip, '127.')) return true;
    if (str_starts_with($ip, '::ffff:')) $ip = substr($ip, 7);
    if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)) {
        return !filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) || str_starts_with($ip, '169.254.');
    }
    $l = strtolower($ip);
    return str_starts_with($l, 'fe80:') || str_starts_with($l, 'fc') || str_starts_with($l, 'fd');
}
function rate_limit(string $bucket, int $max, int $windowSec): void {
    $db = db(); $ip = client_ip(); $now = time();
    $st = $db->prepare('SELECT COUNT(*) FROM rate WHERE ip = ? AND bucket = ? AND ts > ?');
    $st->execute([$ip, $bucket, $now - $windowSec]);
    if ((int) $st->fetchColumn() >= $max) fail('rate', 429);
    $db->prepare('INSERT INTO rate (ip, bucket, ts) VALUES (?, ?, ?)')->execute([$ip, $bucket, $now]);
}
function clean_name($s): string {
    $s = preg_replace('/[^\p{L}\p{N} ]/u', '', (string) $s) ?? '';
    $s = trim(preg_replace('/\s+/u', ' ', $s) ?? '');
    $s = mb_substr($s, 0, 16);
    return $s === '' ? 'Marble' : $s;
}
function clean_code($s): string { return substr(preg_replace('/[^A-HJ-NP-Z2-9]/', '', strtoupper((string) $s)) ?? '', 0, 4); }
function clean_color($c): string { return preg_match('/^#[0-9a-fA-F]{6}$/', (string) $c) ? strtolower((string) $c) : '#2f8bff'; }
function clean_marble($m): array {
    $m = is_array($m) ? $m : [];
    return ['color' => clean_color($m['color'] ?? ''), 'design' => in_array($m['design'] ?? '', DESIGNS, true) ? $m['design'] : 'swirl'];
}
function clean_pieces($p): array {
    $out = [];
    if (is_array($p)) foreach (array_slice($p, 0, 80) as $x) { $t = is_array($x) ? ($x['t'] ?? '') : ''; if (in_array($t, PIECES, true)) $out[] = ['t' => $t]; }
    return $out;
}
function clean_track_name($s): string { $s = preg_replace("/[^\p{L}\p{N} '!.\-]/u", '', (string) $s) ?? ''; $s = trim(mb_substr($s, 0, 24)); return $s === '' ? 'My Track' : $s; }
function clean_settings($s): array {
    $s = is_array($s) ? $s : [];
    $def = is_array($s['trackDef'] ?? null) ? $s['trackDef'] : [];
    return [
        'trackId' => substr(preg_replace('/[^a-zA-Z0-9_]/', '', (string) ($s['trackId'] ?? 'map01')) ?? 'map01', 0, 24),
        'trackName' => clean_track_name($s['trackName'] ?? ''),
        'trackDef' => ['name' => clean_track_name($def['name'] ?? ''), 'theme' => in_array($def['theme'] ?? '', THEMES, true) ? $def['theme'] : 'rainbow', 'pieces' => clean_pieces($def['pieces'] ?? [])],
        'width' => in_array($s['width'] ?? '', WIDTHS, true) ? $s['width'] : 'wide',
        'bots' => max(0, min(10, (int) ($s['bots'] ?? 3))),
        'level' => in_array($s['level'] ?? '', LEVELS, true) ? $s['level'] : 'normal',
        'max' => max(2, min(MAX_RACERS, (int) ($s['max'] ?? MAX_RACERS))),
    ];
}
function token(): string { return bin2hex(random_bytes(16)); }
