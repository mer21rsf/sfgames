<?php
// Shared state for the Virtual Office. Requires PHP 7.4+.
declare(strict_types=1);
ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
function respond(int $code, array $body): void {
    http_response_code($code);
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    exit;
}
function checkConfig($config): void {
    if (!is_array($config) || !isset($config['people']) || !is_array($config['people']) || count($config['people']) < 1 || count($config['people']) > 60) {
        respond(400, ['error' => 'Settings must contain 1–60 teammates.']);
    }
    $ids = []; $files = []; $slots = [];
    foreach ($config['people'] as $p) {
        if (!is_array($p) || !is_string($p['id'] ?? null) || !preg_match('/^[a-z0-9-]{1,70}$/D', $p['id']) || isset($ids[$p['id']])) respond(400, ['error' => 'Invalid or duplicate teammate ID.']);
        $ids[$p['id']] = true;
        $file = $p['reportFile'] ?? null;
        if (!is_string($file) || strlen($file) > 80 || !preg_match('/^[a-z0-9-]+\.txt$/D', $file) || isset($files[$file])) respond(400, ['error' => 'Invalid or duplicate report filename.']);
        $files[$file] = true;
        $area = $p['area'] ?? ''; $slot = $p['slot'] ?? null;
        if (!in_array($area, ['server', 'general'], true) || !is_int($slot) || $slot < 0 || $slot > 59 || isset($slots[$area][$slot])) respond(400, ['error' => 'Invalid or duplicate office assignment.']);
        $slots[$area][$slot] = true;
    }
    if (!isset($config['statuses']) || !is_array($config['statuses']) || count($config['statuses']) < 1 || count($config['statuses']) > 30) respond(400, ['error' => 'Invalid availability statuses.']);
    $names = [];
    foreach ($config['statuses'] as $status) {
        if (!is_array($status) || !is_string($status['name'] ?? null) || trim($status['name']) === '' || strlen($status['name']) > 160 || !in_array($status['behavior'] ?? '', ['available', 'busy', 'meeting', 'away', 'break'], true) || !preg_match('/^#[0-9a-f]{6}$/iD', $status['color'] ?? '')) respond(400, ['error' => 'Invalid status.']);
        $name = strtolower(trim($status['name']));
        if (isset($names[$name])) respond(400, ['error' => 'Duplicate status.']);
        $names[$name] = true;
    }
}
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if (!in_array($method, ['GET', 'POST'], true)) {
    header('Allow: GET, POST'); respond(405, ['error' => 'Use GET or POST.']);
}
$incoming = null;
if ($method === 'POST') {
    if (($_SERVER['HTTP_X_COREOFFICE_WRITE'] ?? '') !== '1' || stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) respond(403, ['error' => 'Use the office page to save changes.']);
    if (isset($_SERVER['HTTP_ORIGIN'])) {
        $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
        $expected = $scheme . '://' . ($_SERVER['HTTP_HOST'] ?? '');
        if ($_SERVER['HTTP_ORIGIN'] !== $expected) respond(403, ['error' => 'Cross-site writes are not allowed.']);
    }
    if (($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site') respond(403, ['error' => 'Cross-site writes are not allowed.']);
    $raw = file_get_contents('php://input', false, null, 0, 3100001);
    if ($raw === false || strlen($raw) > 3100000) respond(413, ['error' => 'Settings are too large.']);
    $incoming = json_decode($raw, true);
    if (json_last_error() !== JSON_ERROR_NONE || !is_array($incoming) || !is_int($incoming['revision'] ?? null) || $incoming['revision'] < 1) respond(400, ['error' => 'Invalid save request.']);
    checkConfig($incoming['config'] ?? null);
}
$dir = '/var/lib/coreoffice';
if (!is_dir($dir) || !is_writable($dir)) respond(503, ['error' => 'Create /var/lib/coreoffice and give the Apache user ownership, as described in the installation instructions.']);
$lock = fopen($dir . '/state.lock', 'c');
if (!$lock || !flock($lock, LOCK_EX)) respond(503, ['error' => 'Cannot lock shared office settings.']);
// Every reader and writer holds the same lock; writes replace the JSON only after completion.
try {
    $path = $dir . '/state.json';
    $needsWrite = false;
    if (is_file($path)) {
        $raw = file_get_contents($path);
        $state = json_decode($raw === false ? '' : $raw, true);
        if (!is_array($state) || !is_int($state['revision'] ?? null) || !isset($state['config'])) throw new RuntimeException('Stored settings cannot be read. Restore a backup; the file has not been reset.');
    } else {
        $html = file_get_contents(__DIR__ . '/../../virtual-office.html');
        if ($html === false || !preg_match('/<script\b[^>]*id="initial-team"[^>]*>(.*?)<\/script>/s', $html, $matches)) throw new RuntimeException('Cannot find the initial team in virtual-office.html.');
        $seed = json_decode($matches[1], true);
        checkConfig($seed);
        $state = ['revision' => 1, 'config' => $seed, 'updatedAt' => gmdate('c'), 'updatedBy' => '', 'storage' => 'Raspberry Pi shared office'];
        $needsWrite = true;
    }
    if ($method === 'POST') {
        if ($incoming['revision'] !== $state['revision']) respond(409, ['error' => 'Someone else updated the office. Sync team before applying your changes again.']);
        $state = ['revision' => $state['revision'] + 1, 'config' => $incoming['config'], 'updatedAt' => gmdate('c'), 'updatedBy' => '', 'storage' => 'Raspberry Pi shared office'];
        $needsWrite = true;
    }
    if ($needsWrite) {
        $encoded = json_encode($state, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
        if (strlen($encoded) > 3100000) respond(413, ['error' => 'Settings are too large.']);
        $tmp = tempnam($dir, '.state-');
        if ($tmp === false) throw new RuntimeException('Cannot create a settings file. Check free disk space and permissions.');
        if (file_put_contents($tmp, $encoded) !== strlen($encoded) || !rename($tmp, $path)) {
            @unlink($tmp); throw new RuntimeException('Could not save shared settings. Check free disk space and permissions.');
        }
        chmod($path, 0600);
    }
    // Keep drafts as a JSON object even when empty, matching the browser configuration.
    if (empty($state['config']['drafts'])) $state['config']['drafts'] = new stdClass();
    respond(200, $state);
} catch (Throwable $e) {
    respond(500, ['error' => $e->getMessage()]);
}
