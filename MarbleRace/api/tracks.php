<?php
// =====================================================================
//  Shared custom tracks (from the Track Builder) for everyone on the LAN.
//   POST action=save {name, theme, pieces[], author} → {id}
//   GET  action=list → newest 50   ·   GET action=get&id=… → {track}
// =====================================================================
declare(strict_types=1);
require_once __DIR__ . DIRECTORY_SEPARATOR . 'config.php';

$in = input(); $db = db(); $action = (string) ($in['action'] ?? '');

if ($action === 'save') {
    rate_limit('trsave', 10, 60);
    $pieces = clean_pieces($in['pieces'] ?? []);
    if (!$pieces) fail('empty');
    $id = 's' . substr(bin2hex(random_bytes(6)), 0, 10);
    $db->prepare('INSERT INTO tracks (id, name, theme, pieces, author, created) VALUES (?, ?, ?, ?, ?, ?)')->execute([
        $id, clean_track_name($in['name'] ?? ''), in_array($in['theme'] ?? '', THEMES, true) ? $in['theme'] : 'rainbow',
        json_encode($pieces), clean_name($in['author'] ?? ''), now_ms()]);
    // keep the newest 300
    $db->exec('DELETE FROM tracks WHERE id NOT IN (SELECT id FROM tracks ORDER BY created DESC LIMIT 300)');
    out(['id' => $id]);
}
if ($action === 'list') {
    $rows = $db->query('SELECT id, name, author, pieces FROM tracks ORDER BY created DESC LIMIT 50')->fetchAll();
    out(['tracks' => array_map(fn($r) => ['id' => $r['id'], 'name' => $r['name'], 'author' => $r['author'], 'n' => count(json_decode($r['pieces'], true) ?: [])], $rows)]);
}
if ($action === 'get') {
    $st = $db->prepare('SELECT id, name, theme, pieces FROM tracks WHERE id = ?'); $st->execute([substr((string) ($in['id'] ?? ''), 0, 16)]);
    $r = $st->fetch(); if (!$r) fail('not_found', 404);
    out(['track' => ['id' => $r['id'], 'name' => $r['name'], 'theme' => $r['theme'], 'pieces' => json_decode($r['pieces'], true)]]);
}
fail('bad_action');
