<?php
declare(strict_types=1);

/**
 * Lists every .html file in the site root (the parent of /data),
 * excluding index.html. Returns a sorted JSON array of filenames.
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

$root  = dirname(__DIR__);
$files = [];

$items = @scandir($root);
if ($items !== false) {
    foreach ($items as $name) {
        if ($name === '' || $name[0] === '.') continue;                       // hidden files
        if (!is_file($root . DIRECTORY_SEPARATOR . $name)) continue;          // subfolders
        if (strtolower(pathinfo($name, PATHINFO_EXTENSION)) !== 'html') continue;
        if (strtolower($name) === 'index.html') continue;
        $files[] = $name;
    }
}

natcasesort($files);
echo json_encode(array_values($files), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
