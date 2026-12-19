<?php

require_once __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/chat/sse.php';
require_once __DIR__ . '/lib/consolidation/feed.php';
require_once __DIR__ . '/lib/consolidation/cabinet.php';
require_once __DIR__ . '/lib/consolidation/welcome.php';

$user = require_user();
$userId = (int)$user['id'];
$action = $_GET['action'] ?? '';
$method = require_method('GET', 'POST');

if ($method === 'GET' && $action === 'status') {
    $status = consolidation_status($userId);
    $stmt = db()->prepare('SELECT last_run, last_status, last_note_count FROM memory_consolidation WHERE user_id = ?');
    $stmt->execute([$userId]);
    $row = $stmt->fetch();
    if ($row && (int)$row['last_run'] > 0 && (string)$row['last_status'] !== '') {
        $status['last'] = [
            'at'     => (int)$row['last_run'],
            'status' => (string)$row['last_status'],
            'notes'  => (int)$row['last_note_count'],
        ];
    }
    $ban = ban_active($userId);
    if ($ban !== null) $status['ban'] = ['until' => $ban['until'], 'reason' => $ban['reason'], 'blocked' => $ban['blocked']];
    json_out($status);
}

// has to be read BEFORE the client reports activity for this
// session, or the absence it's measuring already got written
// over with "just now".
if ($method === 'GET' && $action === 'welcome') {
    if (!is_admin($user)) {
        foreach (['preview', 'away', 'tier'] as $param) {
            if (isset($_GET[$param])) fail(403, 'forbidden');
        }
    }
    $preview = isset($_GET['preview']) ? [
        'away' => max(0, (int)($_GET['away'] ?? 0)),
        'tier' => trim((string)($_GET['tier'] ?? '')),
    ] : null;
    $hour = isset($_GET['hour']) && $_GET['hour'] !== '' ? (int)$_GET['hour'] : null;
    if ($hour !== null && ($hour < 0 || $hour > 23)) $hour = null;
    json_out(welcome_payload($userId, $preview, $hour));
}

// the texts she wrote for his absence and the ones she planned, read
// WITHOUT draining, so the welcome scene still gets them.
// away-notify.js keeps them and pops each one when it comes due,
// server running or not
if ($method === 'GET' && $action === 'pending') {
    rate_limit('consolidate_pending', 30, 60);
    $after = array_column(welcome_tiers(), 'after', 'tier');
    $tiers = [];
    foreach (welcome_queue_read($userId, false) as $tier => $texts) {
        if (!isset($after[$tier], WELCOME_MILESTONES[$tier])) continue;
        $tiers[] = ['tier' => $tier, 'after' => $after[$tier], 'gap' => WELCOME_MILESTONES[$tier]['gap'], 'texts' => $texts];
    }
    json_out(['idle_since' => welcome_last_activity($userId), 'tiers' => $tiers, 'planned' => planned_waiting($userId)]);
}

if ($method === 'GET' && $action === 'phone') {
    rate_limit('consolidate_phone', 30, 60);
    json_out(['milestones' => phone_log_read($userId)]);
}

if ($method === 'POST' && $action === 'activity') {
    rate_limit('consolidate_activity', 120, 60);
    consolidation_touch($userId, ($_GET['enabled'] ?? '1') !== '0');
    json_out(['ok' => true]);
}

// php -S (windows, colab) serves one request at a time. holding
// the stream there freezes the app, so it answers and EventSource polls
if ($method === 'GET' && $action === 'stream') {
    rate_limit('consolidate_stream', 240, 60);
    $cursor = (string)($_SERVER['HTTP_LAST_EVENT_ID'] ?? $_GET['from'] ?? '');
    $until = time() + (PHP_SAPI === 'cli-server' ? 0 : 25);
    sse_open();
    echo "retry: 1000\n\n";
    @flush();
    do {
        [$events, $cursor] = consolidation_feed_read($userId, $cursor);
        foreach ($events as $event) {
            echo 'id: ' . $event['cursor'] . "\ndata: " . json_encode($event, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n\n";
        }
        if ($events) @flush();
        if (time() >= $until || (!$events && !consolidation_locked($userId))) break;
        usleep(300000);
    } while (!connection_aborted());
    exit;
}

if ($method === 'POST' && $action === 'interrupt') {
    rate_limit('consolidate_interrupt', 30, 60);
    db()->prepare('UPDATE memory_consolidation SET interrupt_at = ? WHERE user_id = ?')->execute([time(), $userId]);
    // he's back. without this last_activity still reads idle and the worker restarts her a second later
    consolidation_touch($userId);
    json_out(['ok' => true]);
}

// the dev terminal's controls, admins only
if ($method === 'GET' && $action === 'history') {
    if (!is_admin($user)) fail(403, 'forbidden');
    rate_limit('consolidate_history', 30, 60);
    $back = max(1, min(CONSOLIDATION_FEEDS_KEPT, (int)($_GET['back'] ?? 1)));
    [$events] = consolidation_feed_read($userId, '', $back);
    json_out(['pass' => consolidation_feed_pass($userId, $back), 'events' => $events]);
}

if ($method === 'POST' && $action === 'control') {
    if (!is_admin($user)) fail(403, 'forbidden');
    rate_limit('consolidate_control', 60, 60);
    $body = read_json_body(1024);
    $op = (string)($body['op'] ?? '');
    $running = consolidation_locked($userId);
    $set = fn(string $sql, array $args) => db()->prepare("UPDATE memory_consolidation SET $sql WHERE user_id = ?")->execute([...$args, $userId]);
    if ($op === 'pause') {
        if (!$running) fail(409, 'not_running');
        $set('pause_at = ?', [time()]);
    } elseif ($op === 'resume' && $running) {
        $set('pause_at = 0', []);
    } elseif ($op === 'resume') {
        // a stopped pass carries on where it stopped, same feed, no idle wait
        $set("force_at = ?, force_mode = 'resume'", [time()]);
        key_push($userId, true);
        json_out(['queued' => true]);
    } elseif ($op === 'skip') {
        $kind = (string)($body['kind'] ?? '');
        if (!in_array($kind, CONSOLIDATION_SKIPS, true)) fail(400, 'bad_kind');
        if (!$running) fail(409, 'not_running');
        $set('skip_kind = ?, skip_at = ?', [$kind, time()]);
    } elseif ($op === 'stop') {
        $set('interrupt_at = ?, pause_at = 0', [time()]);
        consolidation_touch($userId);
    } else {
        fail(400, 'bad_op');
    }
    json_out(['ok' => true]);
}

if ($method === 'GET' && $action === 'deck') {
    rate_limit('consolidate_deck', 30, 600);
    json_out(cabinet_deck($userId));
}

if ($method === 'POST' && $action === 'play') {
    rate_limit('consolidate_play', 240, 600);
    $result = cabinet_play($userId, read_json_body(4096));
    if (isset($result['error'])) fail(409, $result['error']);
    json_out($result);
}

if ($method === 'POST' && $action === 'game') {
    rate_limit('consolidate_game', 30, 600);
    json_out(cabinet_settle($userId, read_json_body(4096)));
}

// admin only, and queued for the worker: a guided pass outlives any fastcgi timeout
require_post();
if (!is_admin($user)) fail(403, 'forbidden');
rate_limit('consolidate', 6, 600);
db()->prepare(
    'INSERT INTO memory_consolidation (user_id, force_at, force_mode) VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET force_at = excluded.force_at, force_mode = excluded.force_mode'
)->execute([$userId, time(), ($_GET['dry'] ?? '') === '1' ? 'dry' : '']);
key_push($userId, true);
json_out(['queued' => true]);
