<?php
/**
 * Bingo Party — shared server config, database and game rules.
 * PHP 8.1+ with PDO SQLite. Every API file includes this first.
 *
 * The server is authoritative: it deals the cards, shuffles the balls,
 * decides when each ball is called (from a clock, no background process
 * needed), runs the computer players and checks every BINGO claim.
 */
declare(strict_types=1);

// ---------- Error handling: never leak PHP errors to the kids' screens ----------
ini_set('display_errors', '0');
error_reporting(E_ALL);
set_error_handler(function (int $no, string $str, string $file, int $line): bool {
    throw new ErrorException($str, 0, $no, $file, $line);
});
set_exception_handler(function (Throwable $e): void {
    error_log('[Bingo] ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    if (!headers_sent()) {
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
    }
    echo json_encode(['ok' => false, 'error' => 'server']);
    exit;
});

// ---------- Headers (CORS allowed so a future Capacitor/APK build can talk to this server) ----------
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') { http_response_code(204); exit; }

// ---------- Tunables ----------
const ROOM_MAX_AGE_SEC   = 6 * 3600;   // rooms auto-deleted after 6 hours
const MAX_PLAYERS        = 9999;          // humans + computer players per room
const IDLE_AUTO_SEC      = 40;         // during a game: idle human -> computer helps
const IDLE_LOBBY_SEC     = 120;        // in the lobby: idle human is removed
const COUNTDOWN_MS       = 3500;       // "3, 2, 1, Go!" before the first ball
const NO_WINNER_GRACE_MS = 30000;      // after the last ball, wait this long then end
const FALSE_CLAIM_COOLDOWN_MS = 3000;  // gentle pause after a "not yet!" claim
const CODE_LETTERS       = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O (no 0/1 used either)
const AVATAR_COUNT       = 16;

const SPEEDS = ['slow' => 8000, 'normal' => 5500, 'fast' => 3500];
const PATTERNS = ['line', 'corners', 'full'];
const CARD_TYPES = [
    // size = cells per side, span = numbers per column, letters shown on the card header
    'classic' => ['size' => 5, 'span' => 15, 'letters' => ['B', 'I', 'N', 'G', 'O']],
    'mini'    => ['size' => 3, 'span' => 10, 'letters' => ['F', 'U', 'N']],
];
// Computer players: reaction time (ms) after they could shout BINGO, and the chance
// they "miss" a ball (each miss = they notice one ball later). Easy is visibly slow.
const BOT_LEVELS = [
    'easy'     => ['react' => [5000, 8000], 'miss' => 0.40],
    'normal'   => ['react' => [2500, 4000], 'miss' => 0.15],
    'hard'     => ['react' => [1200, 2000], 'miss' => 0.05],
    'champion' => ['react' => [500, 900],   'miss' => 0.0],
];
const BOT_NAMES = ['Robo Rex', 'Beep Boop', 'Captain Chip', 'Sir Bolt', 'Pixel Pip', 'Turbo Tin',
                   'Gizmo Gus', 'Sparky', 'Professor Bits', 'Lady Gear', 'Nano Nell', 'Widget'];

// ---------- Database ----------
function db(): PDO
{
    static $pdo = null;
    if ($pdo) return $pdo;
    $dir = dirname(__DIR__) . '/data';
    if (!is_dir($dir)) @mkdir($dir, 0775, true);
    if (!file_exists($dir . '/.htaccess')) @file_put_contents($dir . '/.htaccess', "Require all denied\n");
    if (!is_writable($dir)) fail('storage', 500);

    $pdo = new PDO('sqlite:' . $dir . '/bingo.sqlite', null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_TIMEOUT => 5,
    ]);
    $pdo->exec('PRAGMA journal_mode = WAL');
    $pdo->exec('PRAGMA busy_timeout = 5000');
    $pdo->exec('PRAGMA foreign_keys = ON');
    $pdo->exec('CREATE TABLE IF NOT EXISTS rooms (
        code TEXT PRIMARY KEY,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT "lobby",
        host_id TEXT NOT NULL DEFAULT "",
        settings TEXT NOT NULL,
        seq TEXT NOT NULL DEFAULT "[]",
        started_at REAL NOT NULL DEFAULT 0,
        paused_at REAL,
        paused_total REAL NOT NULL DEFAULT 0,
        end_ms REAL,
        winner_id TEXT,
        winner_cells TEXT,
        round INTEGER NOT NULL DEFAULT 0
    )');
    $pdo->exec('CREATE TABLE IF NOT EXISTS players (
        id TEXT PRIMARY KEY,
        room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
        seat INTEGER NOT NULL DEFAULT 0,
        name TEXT NOT NULL,
        avatar INTEGER NOT NULL DEFAULT 0,
        color TEXT NOT NULL DEFAULT "#ff6b9d",
        is_bot INTEGER NOT NULL DEFAULT 0,
        difficulty TEXT NOT NULL DEFAULT "normal",
        token TEXT NOT NULL DEFAULT "",
        card TEXT NOT NULL DEFAULT "[]",
        marks TEXT NOT NULL DEFAULT "[]",
        ready INTEGER NOT NULL DEFAULT 0,
        auto INTEGER NOT NULL DEFAULT 0,
        bot_plan TEXT,
        cooldown_until REAL NOT NULL DEFAULT 0,
        wins INTEGER NOT NULL DEFAULT 0,
        joined_at INTEGER NOT NULL,
        last_seen INTEGER NOT NULL
    )');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_players_room ON players(room_code)');

    // Housekeeping now and then (also available as cleanup.php for cron).
    if (random_int(1, 25) === 1) cleanup_old_rooms($pdo);
    return $pdo;
}

function cleanup_old_rooms(PDO $pdo): int
{
    $cut = time() - ROOM_MAX_AGE_SEC;
    $st = $pdo->prepare('DELETE FROM rooms WHERE created_at < ? OR updated_at < ?');
    $st->execute([$cut, $cut]);
    $n = $st->rowCount();
    $pdo->exec('DELETE FROM players WHERE room_code NOT IN (SELECT code FROM rooms)');
    return $n;
}

// ---------- Request helpers ----------
function now_ms(): float { return round(microtime(true) * 1000); }

function input(): array
{
    static $in = null;
    if ($in !== null) return $in;
    $in = $_GET;
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
        $raw = file_get_contents('php://input', false, null, 0, 20000) ?: '';
        $json = json_decode($raw, true);
        if (is_array($json)) $in = array_merge($in, $json);
        else $in = array_merge($in, $_POST);
    }
    return $in;
}

function ok(array $data = []): never
{
    echo json_encode(['ok' => true] + $data, JSON_UNESCAPED_UNICODE);
    exit;
}

function fail(string $code, int $http = 400): never
{
    http_response_code($http);
    echo json_encode(['ok' => false, 'error' => $code]);
    exit;
}

function clean_name($s): string
{
    $s = is_string($s) ? $s : '';
    $s = strip_tags($s);
    $s = preg_replace('/[^\p{L}\p{N} _\'\.\-]/u', '', $s) ?? '';
    $s = trim(preg_replace('/\s+/u', ' ', $s) ?? '');
    $s = mb_substr($s, 0, 16);
    return $s === '' ? 'Player' : $s;
}

function clean_code($s): string
{
    $s = strtoupper(is_string($s) ? $s : '');
    $s = preg_replace('/[^A-Z]/', '', $s) ?? '';
    return substr($s, 0, 4);
}

function clean_color($s): string
{
    return (is_string($s) && preg_match('/^#[0-9a-fA-F]{6}$/', $s)) ? strtolower($s) : '#ff6b9d';
}

function clean_avatar($v): int
{
    $n = (int)$v;
    return ($n >= 0 && $n < AVATAR_COUNT) ? $n : 0;
}

function clean_level($s): string
{
    return (is_string($s) && isset(BOT_LEVELS[$s])) ? $s : 'normal';
}

function clean_settings($s, ?array $base = null): array
{
    $base = $base ?? ['cardType' => 'classic', 'pattern' => 'line', 'speed' => 'normal'];
    if (!is_array($s)) return $base;
    if (isset($s['cardType']) && isset(CARD_TYPES[$s['cardType']])) $base['cardType'] = $s['cardType'];
    if (isset($s['pattern']) && in_array($s['pattern'], PATTERNS, true)) $base['pattern'] = $s['pattern'];
    if (isset($s['speed']) && isset(SPEEDS[$s['speed']])) $base['speed'] = $s['speed'];
    return $base;
}

function new_id(): string { return bin2hex(random_bytes(8)); }
function new_token(): string { return bin2hex(random_bytes(16)); }

function new_room_code(PDO $pdo): string
{
    for ($i = 0; $i < 200; $i++) {
        $c = '';
        for ($j = 0; $j < 4; $j++) $c .= CODE_LETTERS[random_int(0, strlen(CODE_LETTERS) - 1)];
        $st = $pdo->prepare('SELECT 1 FROM rooms WHERE code = ?');
        $st->execute([$c]);
        if (!$st->fetchColumn()) return $c;
    }
    fail('busy', 503);
}

// ---------- Loading rows ----------
function load_room(PDO $pdo, string $code): ?array
{
    $st = $pdo->prepare('SELECT * FROM rooms WHERE code = ?');
    $st->execute([$code]);
    $r = $st->fetch();
    if (!$r) return null;
    $r['settings'] = json_decode($r['settings'], true) ?: clean_settings(null);
    $r['seq'] = json_decode($r['seq'], true) ?: [];
    $r['winner_cells'] = $r['winner_cells'] ? (json_decode($r['winner_cells'], true) ?: []) : [];
    return $r;
}

function load_players(PDO $pdo, string $code): array
{
    $st = $pdo->prepare('SELECT * FROM players WHERE room_code = ? ORDER BY seat, joined_at');
    $st->execute([$code]);
    $out = [];
    foreach ($st->fetchAll() as $p) {
        $p['card'] = json_decode($p['card'], true) ?: [];
        $p['marks'] = json_decode($p['marks'], true) ?: [];
        $p['bot_plan'] = $p['bot_plan'] ? json_decode($p['bot_plan'], true) : null;
        $out[] = $p;
    }
    return $out;
}

/** Find the calling player and check their token. */
function auth(PDO $pdo, string $code, $pid, $token): array
{
    $st = $pdo->prepare('SELECT * FROM players WHERE id = ? AND room_code = ? AND is_bot = 0');
    $st->execute([(string)$pid, $code]);
    $p = $st->fetch();
    if (!$p || !hash_equals($p['token'], (string)$token)) fail('auth', 403);
    return $p;
}

function touch_room(PDO $pdo, string $code): void
{
    $pdo->prepare('UPDATE rooms SET updated_at = ? WHERE code = ?')->execute([time(), $code]);
}

// =====================================================================
//                           BINGO RULES
//  (mirrored in js/game.js for solo play — keep both in step)
// =====================================================================

function card_type(array $settings): array { return CARD_TYPES[$settings['cardType']] ?? CARD_TYPES['classic']; }
function max_ball(array $settings): int { $t = card_type($settings); return $t['size'] * $t['span']; }

/** Cells row-major; the centre is FREE (0). Column c holds numbers c*span+1 .. c*span+span. */
function make_card(array $settings): array
{
    $t = card_type($settings);
    $n = $t['size']; $span = $t['span'];
    $cols = [];
    for ($c = 0; $c < $n; $c++) {
        $pool = range($c * $span + 1, $c * $span + $span);
        shuffle_secure($pool);
        $cols[$c] = array_slice($pool, 0, $n);
    }
    $cells = [];
    for ($r = 0; $r < $n; $r++) for ($c = 0; $c < $n; $c++) $cells[] = $cols[$c][$r];
    $cells[intdiv($n * $n, 2)] = 0;
    return $cells;
}

function shuffle_secure(array &$a): void
{
    for ($i = count($a) - 1; $i > 0; $i--) {
        $j = random_int(0, $i);
        [$a[$i], $a[$j]] = [$a[$j], $a[$i]];
    }
}

/** All the cell-index groups that count as a win for this pattern. */
function pattern_lines(int $n, string $pattern): array
{
    if ($pattern === 'corners') return [[0, $n - 1, $n * ($n - 1), $n * $n - 1]];
    if ($pattern === 'full') return [range(0, $n * $n - 1)];
    $lines = [];
    for ($r = 0; $r < $n; $r++) { $l = []; for ($c = 0; $c < $n; $c++) $l[] = $r * $n + $c; $lines[] = $l; }
    for ($c = 0; $c < $n; $c++) { $l = []; for ($r = 0; $r < $n; $r++) $l[] = $r * $n + $c; $lines[] = $l; }
    $d1 = []; $d2 = [];
    for ($i = 0; $i < $n; $i++) { $d1[] = $i * $n + $i; $d2[] = $i * $n + ($n - 1 - $i); }
    $lines[] = $d1; $lines[] = $d2;
    return $lines;
}

/** $marked: set (assoc array) of marked cell indexes. Returns winning cells or null. */
function find_win(array $card, array $marked, array $settings): ?array
{
    $n = card_type($settings)['size'];
    foreach (pattern_lines($n, $settings['pattern']) as $line) {
        $all = true;
        foreach ($line as $i) if (!isset($marked[$i]) && $card[$i] !== 0) { $all = false; break; }
        if ($all) return $line;
    }
    return null;
}

/** Fewest cells still needed to win (for the "1 to go!" badges). */
function cells_to_go(array $card, array $marked, array $settings): int
{
    $n = card_type($settings)['size'];
    $best = PHP_INT_MAX;
    foreach (pattern_lines($n, $settings['pattern']) as $line) {
        $miss = 0;
        foreach ($line as $i) if (!isset($marked[$i]) && $card[$i] !== 0) $miss++;
        $best = min($best, $miss);
    }
    return $best;
}

/** Card cells whose numbers have been called (what a perfect dauber would have). */
function called_marks(array $card, array $calledSet): array
{
    $m = [];
    foreach ($card as $i => $num) if ($num !== 0 && isset($calledSet[$num])) $m[$i] = true;
    return $m;
}

/** A player's own daubs, but only those that really were called. */
function valid_marks(array $card, array $marks, array $calledSet): array
{
    $m = [];
    foreach ($marks as $i) {
        $i = (int)$i;
        if (isset($card[$i]) && $card[$i] !== 0 && isset($calledSet[$card[$i]])) $m[$i] = true;
    }
    return $m;
}

// ---------- The clock: which balls have been called? ----------
function interval_ms(array $room): int { return SPEEDS[$room['settings']['speed']] ?? SPEEDS['normal']; }

/** Game time in ms (pauses removed). Negative during the countdown. */
function game_ms(array $room, ?float $now = null): float
{
    if ($room['end_ms'] !== null) return (float)$room['end_ms'];
    $now = $now ?? now_ms();
    $t = ($room['paused_at'] !== null ? (float)$room['paused_at'] : $now);
    return $t - (float)$room['started_at'] - (float)$room['paused_total'];
}

function called_count(array $room, ?float $gm = null): int
{
    if ($room['status'] === 'lobby') return 0;
    $gm = $gm ?? game_ms($room);
    if ($gm < 0) return 0;
    return min(count($room['seq']), intdiv((int)$gm, interval_ms($room)) + 1);
}

function called_set(array $room, int $count): array
{
    $s = [];
    for ($i = 0; $i < $count; $i++) $s[$room['seq'][$i]] = true;
    return $s;
}

// ---------- Computer players ----------
/**
 * Plan when a computer player will shout BINGO: the ball index where its card
 * first wins, plus "missed" balls (easy bots miss more), plus a reaction delay.
 * $fromBall lets an idle human's helper start from the current ball.
 */
function plan_bot(array $card, array $room, string $level, int $fromBall = 0): array
{
    $lv = BOT_LEVELS[$level] ?? BOT_LEVELS['normal'];
    $marked = [];
    $winAt = count($room['seq']) - 1;
    foreach ($room['seq'] as $k => $num) {
        $idx = array_search($num, $card, true);
        if ($idx !== false) $marked[$idx] = true;
        if (find_win($card, $marked, $room['settings'])) { $winAt = $k; break; }
    }
    $misses = 0;
    while ($misses < 3 && (random_int(0, 999) / 1000) < $lv['miss']) $misses++;
    $ball = min(count($room['seq']) - 1, max($winAt, $fromBall) + $misses);
    $react = random_int($lv['react'][0], $lv['react'][1]);
    return ['ball' => $ball, 'at' => $ball * interval_ms($room) + $react, 'level' => $level];
}

/**
 * Advance the room: idle humans get computer help, computers claim BINGO
 * when their planned moment arrives, and a no-winner game ends gracefully.
 * Call inside a write transaction.
 */
function tick(PDO $pdo, array $room, array $players): array
{
    $nowS = time();
    if ($room['status'] === 'lobby') {
        // Remove humans who left the lobby long ago (keeps the list tidy).
        foreach ($players as $p) {
            if (!$p['is_bot'] && $nowS - (int)$p['last_seen'] > IDLE_LOBBY_SEC) {
                $pdo->prepare('DELETE FROM players WHERE id = ?')->execute([$p['id']]);
            }
        }
        $players = load_players($pdo, $room['code']);
        $room = fix_host($pdo, $room, $players);
        return [$room, $players];
    }
    if ($room['status'] !== 'playing' || $room['paused_at'] !== null) return [$room, $players];

    $gm = game_ms($room);
    $count = called_count($room, $gm);

    // Idle humans: a friendly computer keeps their card going.
    foreach ($players as &$p) {
        if ($p['is_bot']) continue;
        $idle = $nowS - (int)$p['last_seen'] > IDLE_AUTO_SEC;
        if ($idle && !$p['auto']) {
            $plan = plan_bot($p['card'], $room, 'normal', max(0, $count - 1));
            $p['auto'] = 1; $p['bot_plan'] = $plan;
            $pdo->prepare('UPDATE players SET auto = 1, bot_plan = ? WHERE id = ?')->execute([json_encode($plan), $p['id']]);
        }
    }
    unset($p);

    // Who is due to shout BINGO? Earliest planned moment wins.
    $due = null;
    foreach ($players as $p) {
        $isComputer = $p['is_bot'] || $p['auto'];
        if (!$isComputer || !$p['bot_plan']) continue;
        if ($p['bot_plan']['at'] <= $gm && ($due === null || $p['bot_plan']['at'] < $due['bot_plan']['at'])) $due = $p;
    }
    if ($due) {
        $ball = $due['bot_plan']['ball'];
        $cells = find_win($due['card'], called_marks($due['card'], called_set($room, $ball + 1)), $room['settings']) ?? [];
        $room = declare_winner($pdo, $room, $due['id'], $cells, (float)$due['bot_plan']['at']);
        return [$room, load_players($pdo, $room['code'])];
    }

    // All balls out and nobody claimed: end kindly after a grace period.
    $lastCall = (count($room['seq']) - 1) * interval_ms($room);
    if ($count >= count($room['seq']) && $gm > $lastCall + NO_WINNER_GRACE_MS) {
        $room = declare_winner($pdo, $room, null, [], $gm);
    }
    return [$room, $players];
}

function declare_winner(PDO $pdo, array $room, ?string $pid, array $cells, float $atGameMs): array
{
    $pdo->prepare('UPDATE rooms SET status = "over", end_ms = ?, winner_id = ?, winner_cells = ?, updated_at = ? WHERE code = ?')
        ->execute([$atGameMs, $pid, json_encode($cells), time(), $room['code']]);
    if ($pid) $pdo->prepare('UPDATE players SET wins = wins + 1 WHERE id = ?')->execute([$pid]);
    return load_room($pdo, $room['code']);
}

/** If the host left, hand the room to the longest-staying human. */
function fix_host(PDO $pdo, array $room, array $players): array
{
    foreach ($players as $p) if ($p['id'] === $room['host_id'] && !$p['is_bot']) return $room;
    foreach ($players as $p) {
        if (!$p['is_bot']) {
            $pdo->prepare('UPDATE rooms SET host_id = ? WHERE code = ?')->execute([$p['id'], $room['code']]);
            $room['host_id'] = $p['id'];
            return $room;
        }
    }
    return $room;
}

function next_seat(array $players): int
{
    $used = array_column($players, 'seat');
    for ($s = 0; $s < MAX_PLAYERS; $s++) if (!in_array($s, $used)) return $s;
    return count($players);
}

/** Everything a client needs to draw the room, from that player's point of view. */
function room_view(array $room, array $players, ?string $meId): array
{
    $count = called_count($room);
    $calledSet = called_set($room, $count);
    $gm = game_ms($room);
    $iv = interval_ms($room);
    $nextIn = null;
    if ($room['status'] === 'playing' && $room['paused_at'] === null && $count < count($room['seq'])) {
        $nextIn = (int)max(0, ($gm < 0 ? -$gm : ($count * $iv - $gm)));
    }
    $list = [];
    $me = null;
    foreach ($players as $p) {
        $marked = ($p['is_bot'] || $p['auto']) ? called_marks($p['card'], $calledSet) : valid_marks($p['card'], $p['marks'], $calledSet);
        $pv = [
            'id' => $p['id'], 'name' => $p['name'], 'avatar' => (int)$p['avatar'], 'color' => $p['color'],
            'isBot' => (bool)$p['is_bot'], 'level' => $p['is_bot'] ? $p['difficulty'] : null,
            'ready' => (bool)$p['ready'] || (bool)$p['is_bot'], 'auto' => (bool)$p['auto'],
            'online' => $p['is_bot'] || (time() - (int)$p['last_seen'] < 12),
            'toGo' => $room['status'] === 'lobby' ? null : cells_to_go($p['card'], $marked, $room['settings']),
            'wins' => (int)$p['wins'],
            'isHost' => $p['id'] === $room['host_id'],
        ];
        if ($room['status'] === 'over' && $room['winner_id'] === $p['id']) $pv['card'] = $p['card'];
        $list[] = $pv;
        if ($p['id'] === $meId) {
            $me = $pv;
            $me['card'] = $p['card'];
            $me['marks'] = array_values(array_map('intval', $p['marks']));
            $me['cooldown'] = (int)max(0, (float)$p['cooldown_until'] - now_ms());
        }
    }
    return [
        'code' => $room['code'],
        'status' => $room['status'],
        'round' => (int)$room['round'],
        'settings' => $room['settings'],
        'hostId' => $room['host_id'],
        'called' => array_slice($room['seq'], 0, $count),
        'total' => count($room['seq']) ?: max_ball($room['settings']),
        'nextIn' => $nextIn,
        'countdown' => ($room['status'] === 'playing' && $gm < 0) ? (int)(-$gm) : 0,
        'paused' => $room['paused_at'] !== null,
        'winnerId' => $room['winner_id'],
        'winnerCells' => $room['winner_cells'],
        'players' => $list,
        'me' => $me,
        'serverTime' => (int)now_ms(),
    ];
}
