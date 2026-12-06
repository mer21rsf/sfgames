<?php
// Removes rooms older than 6 hours and old rate-limit / leaderboard tokens.
// Runs automatically now and then from room.php; you can also open it directly.
declare(strict_types=1);
require_once __DIR__ . DIRECTORY_SEPARATOR . 'config.php';

function cleanup(): int {
    $db = db(); $cut = now_ms() - ROOM_MAX_AGE_MS;
    $st = $db->prepare('SELECT code FROM rooms WHERE created < ?'); $st->execute([$cut]);
    $codes = $st->fetchAll(PDO::FETCH_COLUMN);
    foreach ($codes as $c) {
        $db->prepare('DELETE FROM players WHERE code = ?')->execute([$c]);
        $db->prepare('DELETE FROM snaps WHERE code = ?')->execute([$c]);
        $db->prepare('DELETE FROM rooms WHERE code = ?')->execute([$c]);
    }
    $db->prepare('DELETE FROM rate WHERE ts < ?')->execute([time() - 600]);
    $db->prepare('DELETE FROM lb_tokens WHERE created < ?')->execute([now_ms() - 2 * 3600 * 1000]);
    return count($codes);
}
if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === realpath(__FILE__)) out(['ok' => true, 'removed' => cleanup()]);
