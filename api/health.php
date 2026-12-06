
<?php
header('Content-Type: application/json');

$dbPath = getenv('DB_PATH') ?: '/var/data/sfgames.sqlite';

try {
    $directory = dirname($dbPath);

    if (!is_dir($directory)) {
        mkdir($directory, 0775, true);
    }

    $db = new PDO('sqlite:' . $dbPath);
    $db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

    $db->exec("
        CREATE TABLE IF NOT EXISTS api_checks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            checked_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    ");

    echo json_encode([
        'application' => 'SF Games API',
        'status' => 'online',
        'php_version' => PHP_VERSION,
        'sqlite' => 'connected'
    ]);

} catch (Throwable $e) {
    http_response_code(500);

    echo json_encode([
        'application' => 'SF Games API',
        'status' => 'error',
        'message' => 'Database connection failed'
    ]);
}
