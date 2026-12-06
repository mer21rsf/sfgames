<?php
// cleanup.php — deletes rooms older than 6 hours.
// Runs automatically now and then from room.php; can also be opened directly or run from cron:
//   php /var/www/html/Battleship/api/cleanup.php
declare(strict_types=1);

if (!function_exists('db')) require __DIR__ . '/config.php';

function cleanup_rooms(PDO $pdo): int {
    $q = $pdo->prepare("DELETE FROM rooms WHERE created < ? OR updated < ? OR status = 'closed'");
    $q->execute([time() - ROOM_MAX_AGE, time() - ROOM_MAX_AGE]);
    return $q->rowCount();
}

if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === realpath(__FILE__)) {
    out(['ok' => true, 'deleted' => cleanup_rooms(db())]);
}
