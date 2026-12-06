<?php
// Card Hall — game state relay.
// The host device runs the rules and pushes one private view per seat; each player only ever
// downloads THEIR OWN view, so nobody can peek at other hands. Players send moves (actions);
// the host checks each move with the rules before it counts.
declare(strict_types=1);
require __DIR__ . '/config.php';

$in = input();
$a = $in['a'] ?? '';
$pdo = db();
$code = clean_code($in['code'] ?? '');
if ($code === '') fail('Missing room code.');
$token = clean_token($in['token'] ?? '');
$r = room($pdo, $code);

switch ($a) {
    case 'push': {           // host -> server: new views for every seat
        require_host($r, $token);
        me($pdo, $code, $token);
        $version = (int)($in['version'] ?? 0);
        $views = $in['views'] ?? null;
        if (!is_array($views)) fail('Missing views.');
        $pdo->beginTransaction();
        $ins = $pdo->prepare('INSERT OR REPLACE INTO views (code, seat, version, json) VALUES (?,?,?,?)');
        foreach ($views as $seat => $v) {
            if (!is_numeric($seat) || (int)$seat < -1 || (int)$seat > 9) continue;
            $ins->execute([$code, (int)$seat, $version, json_encode($v, JSON_UNESCAPED_UNICODE)]);
        }
        $hs = isset($in['hoststate']) ? json_encode($in['hoststate'], JSON_UNESCAPED_UNICODE) : null;
        $pdo->prepare('UPDATE rooms SET version = ?, updated = ?, status = ?' . ($hs !== null ? ', hoststate = ?' : '') . ' WHERE code = ?')
            ->execute($hs !== null ? [$version, time(), ($in['done'] ?? false) ? 'done' : 'playing', $hs, $code]
                                   : [$version, time(), ($in['done'] ?? false) ? 'done' : 'playing', $code]);
        $pdo->commit();
        out(['ok' => true, 'version' => $version]);
    }

    case 'get': {            // player -> server: my latest view (if newer than 'since')
        $p = me($pdo, $code, $token);
        $since = (int)($in['since'] ?? -1);
        $res = ['ok' => true, 'status' => $r['status'], 'version' => (int)$r['version'], 'seat' => (int)$p['seat']];
        $hq = $pdo->prepare('SELECT last_seen FROM players WHERE code = ? AND token = ?');
        $hq->execute([$code, $r['host_token']]);
        $hostSeen = (int)$hq->fetchColumn();
        $res['hostOnline'] = (time() - $hostSeen) < 20;
        if ((int)$r['version'] > $since) {
            $q = $pdo->prepare('SELECT version, json FROM views WHERE code = ? AND seat = ?');
            $q->execute([$code, (int)$p['seat']]);
            $v = $q->fetch();
            if ($v) { $res['version'] = (int)$v['version']; $res['view'] = json_decode($v['json'], true); }
        }
        out($res);
    }

    case 'act': {            // player -> server: send a move
        $p = me($pdo, $code, $token);
        $act = $in['action'] ?? null;
        if (!is_array($act)) fail('Missing move.');
        unset($act['sys']);   // only the host can make system moves
        $json = json_encode($act, JSON_UNESCAPED_UNICODE);
        if (strlen($json) > 2000) fail('Move too big.');
        $pdo->prepare('INSERT INTO actions (code, seat, json, created) VALUES (?,?,?,?)')
            ->execute([$code, (int)$p['seat'], $json, time()]);
        out(['ok' => true]);
    }

    case 'actions': {        // host -> server: moves sent since 'after'
        require_host($r, $token);
        me($pdo, $code, $token);
        touch_room($pdo, $code);
        $after = (int)($in['after'] ?? 0);
        $q = $pdo->prepare('SELECT id, seat, json FROM actions WHERE code = ? AND id > ? ORDER BY id LIMIT 50');
        $q->execute([$code, $after]);
        $list = array_map(fn($x) => ['id' => (int)$x['id'], 'seat' => (int)$x['seat'], 'action' => json_decode($x['json'], true)], $q->fetchAll());
        out(['ok' => true, 'actions' => $list, 'players' => players_list($pdo, $code)]);
    }

    case 'hoststate': {      // host reloading the page gets the full game back
        require_host($r, $token);
        me($pdo, $code, $token);
        $m = $pdo->prepare('SELECT COALESCE(MAX(id), 0) FROM actions WHERE code = ?');
        $m->execute([$code]);
        out(['ok' => true, 'state' => $r['hoststate'] ? json_decode($r['hoststate'], true) : null,
             'version' => (int)$r['version'], 'lastAction' => (int)$m->fetchColumn()]);
    }
}
fail('Unknown request.');
