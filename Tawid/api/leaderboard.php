<?php
// GET ?top=1  -> {today:[...], all:[...]}   POST {name,char,score,coins,secs} -> saves, returns the same lists
require __DIR__ . '/config.php';
$CHARS = ['chick', 'duck', 'pig', 'cat', 'carabao', 'frog', 'dragon', 'student'];
function tops() {
  $d = db();
  $q = function ($where, $args) use ($d) { // best score per name
    $s = $d->prepare("SELECT name, char, MAX(score) AS score FROM scores $where GROUP BY name ORDER BY score DESC, MIN(at) ASC LIMIT 10"); $s->execute($args);
    return array_map(fn($r) => ['name' => $r['name'], 'char' => $r['char'], 'score' => (int)$r['score']], $s->fetchAll(PDO::FETCH_ASSOC)); };
  return ['today' => $q('WHERE day = ?', [today()]), 'all' => $q('', [])];
}
try {
  if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $in = json_decode(file_get_contents('php://input'), true) ?: [];
    $name = trim(preg_replace('/[^\p{L}\p{N} _.\-]/u', '', (string)($in['name'] ?? '')));
    $name = mb_substr($name, 0, 16);
    $char = in_array($in['char'] ?? '', $CHARS, true) ? $in['char'] : 'chick';
    $score = (int)($in['score'] ?? 0); $coins = max(0, (int)($in['coins'] ?? 0)); $secs = (int)($in['secs'] ?? 0);
    if ($name === '' || $score < 1) out(['error' => 'bad'], 400);
    if ($secs < 1 || $secs > 7200 || $score > $secs * 6 + 5 || $coins > $score) out(['error' => 'That score looks too fast!'], 400); // simple anti-cheat
    $ip = $_SERVER['REMOTE_ADDR'] ?? '';
    $s = db()->prepare('SELECT MAX(at) FROM scores WHERE ip = ?'); $s->execute([$ip]);
    if (time() - (int)$s->fetchColumn() < 2) out(['error' => 'slow down'], 429);
    db()->prepare('INSERT INTO scores (name, char, score, coins, secs, ip, day, at) VALUES (?,?,?,?,?,?,?,?)')->execute([$name, $char, $score, $coins, $secs, $ip, today(), time()]);
    db()->exec('DELETE FROM scores WHERE at < ' . (time() - 400 * 86400) . ' AND id NOT IN (SELECT id FROM scores ORDER BY score DESC LIMIT 200)');
  }
  out(tops());
} catch (Throwable $e) { out(['error' => 'server'], 500); }
