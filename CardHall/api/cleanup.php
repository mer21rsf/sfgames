<?php
// Card Hall — remove rooms older than 6 hours. Runs automatically now and then;
// you can also call it from cron:  */30 * * * * php /var/www/html/CardHall/api/cleanup.php
declare(strict_types=1);
require __DIR__ . '/config.php';
$removed = cleanup(db());
out(['ok' => true, 'removed' => $removed]);
