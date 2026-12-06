<?php
// =====================================================================
//  Solo leaderboard: fastest finish time of YOUR marble per track+width.
//   POST action=start  → token (marks when the race started)
//   POST action=submit → {token, name, time, track, trackName, racers}
//   GET  action=top    → {track, period: today|all} → top 10 (best per name)
//  Anti-cheat: the time must fit the real time since "start"
//  (the game can run at most 3x speed) and be a sensible race length.
// =====================================================================
declare(strict_types=1);
require_once __DIR__ . DIRECTORY_SEPARATOR . 'config.php';

$in = input(); $db = db(); $action = (string) ($in['action'] ?? '');
$track = substr(preg_replace('/[^a-zA-Z0-9_:]/', '', (string) ($in['track'] ?? '')) ?? '', 0, 40);

if ($action === 'start') {
    rate_limit('lbstart', 30, 60);
    $tok = token();
    $db->prepare('INSERT INTO lb_tokens (token, created, ip) VALUES (?, ?, ?)')->execute([$tok, now_ms(), client_ip()]);
    out(['token' => $tok]);
}
if ($action === 'submit') {
    rate_limit('lbsubmit', 20, 60);
    $tok = (string) ($in['token'] ?? '');
    $st = $db->prepare('SELECT created FROM lb_tokens WHERE token = ?'); $st->execute([$tok]);
    $created = $st->fetchColumn();
    if ($created === false) fail('bad_token', 403);
    $db->prepare('DELETE FROM lb_tokens WHERE token = ?')->execute([$tok]);
    $time = (float) ($in['time'] ?? 0);
    $elapsed = (now_ms() - (int) $created) / 1000;
    if ($time < 15 || $time > 1500 || $elapsed < $time / 3.2 - 3 || $track === '') fail('not_plausible');
    $db->prepare('INSERT INTO scores (track, track_name, name, time, racers, created, day) VALUES (?, ?, ?, ?, ?, ?, ?)')
       ->execute([$track, clean_track_name($in['trackName'] ?? ''), clean_name($in['name'] ?? ''), round($time, 2), max(1, min(16, (int) ($in['racers'] ?? 1))), now_ms(), date('Y-m-d')]);
    out(['ok' => true]);
}
if ($action === 'top') {
    $today = ($in['period'] ?? 'today') === 'today';
    $sql = 'SELECT name, MIN(time) AS time FROM scores WHERE track = ?' . ($today ? ' AND day = ?' : '') . ' GROUP BY name ORDER BY time ASC LIMIT 10';
    $st = $db->prepare($sql); $st->execute($today ? [$track, date('Y-m-d')] : [$track]);
    out(['top' => array_map(fn($r) => ['name' => $r['name'], 'time' => (float) $r['time']], $st->fetchAll())]);
}
fail('bad_action');
