<?php
require_once __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/consolidation/guided.php';

// the table talk was ephemeral. this call is all that survives of it
function outing_recap(array $table, string $scene, string $notMoment): array {
    $lines = [];
    $anonSpoke = false;
    foreach (array_slice($table, -40) as $row) {
        if (!is_array($row)) continue;
        $text = trim(preg_replace('/\s+/', ' ', mb_substr((string)($row['text'] ?? ''), 0, 400)));
        if ($text === '') continue;
        $role = ($row['role'] ?? '') === 'assistant' ? 'assistant' : 'user';
        $anonSpoke = $anonSpoke || $role === 'user';
        $lines[] = speaker_name($role) . ': ' . str_replace(['{f_playerName}', '{f_botName}'], ['Anon', 'Jun'], $text);
    }
    $none = ['moments' => [], 'plans' => []];
    if (!$anonSpoke) return $none;
    $sys = CONSOLIDATION_VOICE . <<<PROMPT


{$scene} Below is what we said. I write down what I want to keep from it, nothing else of it stays with me.

"moments": at most 2. Something that actually happened that I'd want to bring up again: a joke that landed, something he told me about himself, a fight, something I found out. One sentence each, with the concrete detail (the name, the place, what he actually said). {$notMoment}
"plans": at most 2. Something one of us promised, or we agreed to do later, that hasn't happened yet. One sentence each, with the when if we said one.

Small talk is nothing. Only what's in these lines, never a guess. An empty list is fine.

I answer with a JSON object {"moments": [...], "plans": [...]} and nothing else.
PROMPT;
    $content = provider_complete_once(ai_provider(), default_chat_model(),
        [['role' => 'system', 'content' => $sys], ['role' => 'user', 'content' => implode("\n", $lines)]], 400, false);
    if ($content === null) return $none;
    $json = trim($content);
    if (preg_match('/```(?:json)?\s*(.*?)\s*```/is', $json, $m)) $json = trim($m[1]);
    $start = strpos($json, '{');
    $end = strrpos($json, '}');
    $decoded = $start !== false && $end > $start ? json_decode(substr($json, $start, $end - $start + 1), true) : null;
    if (!is_array($decoded)) return $none;
    foreach ($none as $key => $_) {
        $items = is_array($decoded[$key] ?? null) ? $decoded[$key] : [];
        $items = array_map(fn($t) => is_string($t) ? trim(preg_replace('/\s+/', ' ', mb_substr($t, 0, 240))) : '', $items);
        $none[$key] = array_slice(array_values(array_filter($items, fn($t) => $t !== '')), 0, 2);
    }
    return $none;
}

function outing_line($v, int $max): string {
    return trim(mb_substr(preg_replace('/[\x00-\x1F\x7F]+/u', ' ', is_scalar($v) ? (string)$v : ''), 0, $max));
}

function outing_keep(int $userId, array $trip, string $kind, string $note, array $recap): void {
    if ($recap['moments']) $note .= ' ' . implode(' ', $recap['moments']);
    try {
        $source = ['kind' => $kind, 'conv' => $trip['conversation_id']];
        memory_note_add($userId, 'events', $note, $source);
        foreach ($recap['plans'] as $plan) memory_note_add($userId, 'plans', $plan, $source);
    } catch (Throwable $e) {
        log_event(['msg' => 'trip_note_error', 'err' => $e->getMessage()]);
    }
}

// the first-run tour ends with her begging to go to the shop.
// that one trip needs no grant from the model
function tour_done(int $userId): bool {
    $stmt = db()->prepare('SELECT data FROM preferences WHERE user_id=?');
    $stmt->execute([$userId]);
    $row = $stmt->fetch();
    $prefs = $row ? json_decode((string)dec($row['data']), true) : null;
    return is_array($prefs) && (string)($prefs['tour.done'] ?? '') === '1';
}

$user = require_user();
rate_limit('trip', 30, 60);
$userId = (int)$user['id'];
$canForce = is_admin($user) || free_roam_enabled();

if (require_method('GET', 'POST') === 'GET') {
    $blocked = ban_blocked($userId);
    $trip = ($blocked ? null : trip_get($userId)) ?? ['where' => '', 'since' => 0, 'conversation_id' => 0];
    $trip['gated'] = $blocked || !free_roam_enabled();
    $trip['can_force'] = $canForce;
    $trip['watch'] = true;
    $trip['frame_every'] = watch_frame_every();
    // what she picks his market present off, the outing you two do most
    $stats = array_intersect_key(ach_stats($userId), array_flip(['cooked', 'ski', 'cards', 'arcade', 'dates']));
    arsort($stats);
    $trip['her_gift_hint'] = $stats && reset($stats) > 0 ? (string)key($stats) : '';
    $trip['ski_trips'] = (int)($stats['ski'] ?? 0);
    json_out($trip);
}

$action = $_GET['action'] ?? '';
$body = ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0 ? read_json_body(48 * 1024) : [];

if ($action === 'go') {
    $where = (string)($body['where'] ?? '');
    $tourTrip = $where === 'shop' && ($body['tour'] ?? false) === true && !tour_done($userId);
    if ((!$canForce && !$tourTrip) || ban_blocked($userId)) fail(403, 'forbidden');
    $seasonal = array_filter(array_column(holiday_registry(), 'outing'));
    if (!in_array($where, ['shop', 'karaoke', 'date', 'watch', 'arcade', 'ski', 'cook', ...$seasonal], true)) fail(400, 'invalid_request');
    trip_set($userId, $where, (int)($body['conversation_id'] ?? 0));
    json_out(['ok' => true]);
}

if ($action === 'home') {
    $trip = trip_get($userId);
    $where = $trip['where'] ?? '';
    $table = is_array($body['table'] ?? null) ? $body['table'] : [];
    $recap = null;
    // the outing pages only ever send ephemeral turns, so without
    // this note she comes home with no idea she was ever out
    if ($where === 'date') {
        $meal = in_array($body['meal'] ?? '', ['lunch', 'dinner'], true) ? $body['meal'] : 'a meal';
        $venue = outing_line($body['venue'] ?? '', 60);
        $recap = outing_recap($table, 'Anon and I just had ' . $meal . ($venue !== '' ? " at {$venue}" : '') . '.',
            "Not what we ordered, that's already written down.");
        $note = 'Went out for ' . $meal . ($venue !== '' ? ' at ' . $venue : '') . ' with Anon.';
        $dishes = is_array($body['dishes'] ?? null) ? $body['dishes'] : [];
        $me = outing_line($dishes['me'] ?? '', 80);
        $her = outing_line($dishes['her'] ?? '', 80);
        if ($me !== '' && $her !== '') $note .= ' He had ' . $me . ', I picked ' . $her . ' for myself.';
        outing_keep($userId, $trip, 'date', $note, $recap);
        ach_add($userId, 'dates');
    }
    if ($where === 'watch') {
        $title = outing_line($body['title'] ?? '', 120);
        $minutes = max(0, min(600, (int)($body['minutes'] ?? 0)));
        $what = $title !== '' ? $title : 'a video';
        $recap = outing_recap($table, "Anon and I just watched {$what} together on the couch.",
            "Not a summary of what we watched, that's already written down.");
        outing_keep($userId, $trip, 'watch', "Watched {$what} with Anon" . ($minutes > 0 ? " ({$minutes} min)." : '.'), $recap);
        ach_add($userId, 'watched');
    }
    if ($where === 'arcade') {
        $games = is_array($body['games'] ?? null) ? $body['games'] : [];
        $claw = is_array($games['claw'] ?? null) ? $games['claw'] : [];
        $list = fn($k) => array_values(array_filter(array_map(fn($p) => outing_line($p, 40),
            array_slice(is_array($claw[$k] ?? null) ? $claw[$k] : [], 0, 6)), fn($p) => $p !== ''));
        $his = $list('me');
        $mine = $list('her');
        $gallery = is_array($games['gallery'] ?? null) ? $games['gallery'] : [];
        $shots = fn($k) => max(0, min(20, (int)($gallery[$k] ?? 0)));
        $recap = outing_recap($table, 'Anon and I just spent an afternoon at the arcade.',
            "Not who won what, that's already written down.");
        $note = 'Went to the arcade with Anon.';
        if ($his || $mine) {
            $note .= $his ? ' On the claw machine he won me ' . implode(', ', $his) . '.' : ' He won nothing on the claw machine.';
            $note .= $mine ? ' I got ' . implode(', ', $mine) . '.' : ' I got nothing out of it.';
        }
        if ($shots('me') + $shots('her') > 0) {
            $note .= " Shooting gallery: he won {$shots('me')}, I won {$shots('her')}.";
        }
        outing_keep($userId, $trip, 'arcade', $note, $recap);
        ach_add($userId, 'arcade');
    }
    if ($where === 'ski') {
        $best = is_array($body['best'] ?? null) ? $body['best'] : [];
        $far = fn($k) => max(0, min(20000, (int)($best[$k] ?? 0)));
        $his = $far('me');
        $mine = $far('her');
        $runs = is_array($body['runs'] ?? null) ? $body['runs'] : [];
        $won = fn($k) => max(0, min(3, (int)($runs[$k] ?? 0)));
        $recap = outing_recap($table, 'Anon and I just went skiing and raced each other down the mountain.',
            "Not how far we got, that's already written down.");
        $note = 'Went skiing with Anon, we raced down side by side.';
        if ($won('me') + $won('her') > 0) {
            $note .= " He won {$won('me')} run" . ($won('me') === 1 ? '' : 's') . ", I won {$won('her')}.";
        }
        if ($his > 0 && $mine > 0) {
            $note .= " His best run was {$his} m, mine {$mine} m.";
        }
        outing_keep($userId, $trip, 'ski', $note, $recap);
        ach_add($userId, 'ski');
    }
    if ($where === 'cook') {
        $dish = outing_line($body['dish'] ?? '', 60);
        $grade = in_array($body['grade'] ?? '', ['S', 'A', 'B', 'C', 'D'], true) ? $body['grade'] : '';
        $what = $dish !== '' ? $dish : 'dinner';
        $recap = outing_recap($table, "Anon and I just cooked {$what} together in the kitchen.",
            "Not the recipe or how it came out, that's already written down.");
        $note = "Cooked {$what} with Anon at home." . ($grade !== '' ? " It came out a {$grade}." : '');
        outing_keep($userId, $trip, 'cook', $note, $recap);
        ach_add($userId, 'cooked');
    }
    if ($where === 'market') {
        $skate = is_array($body['skate'] ?? null) ? $body['skate'] : [];
        $pts = fn($k) => max(0, min(100000, (int)($skate[$k] ?? 0)));
        $gifts = is_array($body['gifts'] ?? null) ? $body['gifts'] : [];
        $given = outing_line($gifts['given'] ?? '', 60);
        $got = outing_line($gifts['received'] ?? '', 60);
        $recap = outing_recap($table, 'Anon and I just spent the evening at the Christmas market in the town square.',
            "Not the skating score or the presents, that's already written down.");
        $note = 'Went to the Christmas market with Anon.';
        if ($pts('me') + $pts('her') > 0) $note .= " We went ice skating together, he scored {$pts('me')} and I scored {$pts('her')}.";
        if ($given !== '' && $got !== '') $note .= " We swapped presents under the big tree: he gave me {$given}, I gave him {$got}.";
        outing_keep($userId, $trip, 'market', $note, $recap);
        ach_add($userId, 'market');
        if ($given !== '' && $got !== '') ach_add($userId, 'xmas_gifts');
    }
    if ($where === 'shop') ach_add($userId, 'shops');
    trip_clear($userId);
    json_out($recap ? ['ok' => true, 'recap' => $recap] : ['ok' => true]);
}

fail(400, 'invalid_request');
