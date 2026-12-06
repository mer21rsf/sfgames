<?php
// "I'm a Marble Race server" — the app uses this to find the server on the Wi-Fi.
declare(strict_types=1);
require_once __DIR__ . DIRECTORY_SEPARATOR . 'config.php';
$ok = true;
try { db(); } catch (Throwable $e) { $ok = false; }
out(['app' => 'MarbleRace', 'ok' => $ok, 'version' => '1.0.0', 'db' => $ok ? 'ready' : 'check data/ folder permissions']);
