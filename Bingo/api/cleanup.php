<?php
/**
 * Bingo Party — remove rooms older than 6 hours.
 * Runs automatically now and then, but you can also call it from cron:
 *   0 * * * * php /var/www/html/Bingo/api/cleanup.php >/dev/null 2>&1
 * or visit http://SERVER/Bingo/api/cleanup.php
 */
declare(strict_types=1);
require __DIR__ . '/config.php';

$removed = cleanup_old_rooms(db());
if (PHP_SAPI === 'cli') { echo "Removed $removed old room(s)\n"; exit; }
ok(['removed' => $removed]);
