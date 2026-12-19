<?php

require_once __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/lore.php';
require_once __DIR__ . '/lib/wardrobe.php';
require_once __DIR__ . '/lib/chat/sse.php';
require_once __DIR__ . '/lib/chat/request.php';
require_once __DIR__ . '/lib/chat/context.php';
require_once __DIR__ . '/lib/chat/prompt.php';
require_once __DIR__ . '/lib/chat/tools.php';
require_once __DIR__ . '/lib/chat/recall.php';
require_once __DIR__ . '/lib/chat/websearch.php';
require_once __DIR__ . '/lib/chat/flee.php';
require_once __DIR__ . '/lib/chat/gate.php';
require_once __DIR__ . '/lib/chat/tags.php';
require_once __DIR__ . '/lib/chat/persist.php';
require_once __DIR__ . '/lib/bridge/apply.php';

sse_open();
$PROVIDER = ai_provider();

$user = require_user();
// 90 not 30. the card table is one chat turn per move and a fast
// hand is 5-8 of them, three hands in a minute tripped 30.
rate_limit('chat', 90, 60);
if (consolidation_locked((int)$user['id'])) fail(418, 'consolidating');

$ban = ban_active((int)$user['id']);
if ($ban !== null) {
    sse_send(['error' => 'user_fled', 'until' => $ban['until'], 'blocked' => $ban['blocked'],
              'seconds_left' => $ban['seconds_left'], 'reason' => $ban['reason']]);
    sse_done();
    exit;
}

require_post();
require_content_type('application/json');

$req = chat_parse_request($PROVIDER);
$model = $req['model'];
if (!$req['idle']) {
    consolidation_touch((int)$user['id']);
    bridge_signed_in((int)$user['id']);
}
$convId = chat_require_conversation($user, $req['body']);

$lastUserMsg = chat_last_user_message($req);
$approvedWebSearchQuery = chat_approved_search($lastUserMsg);
if ($req['invite'] === '' && !$req['idle'] && !$req['ephemeral']) {
    $req['invite'] = trip_guess_invite($lastUserMsg, chat_last_reply($req));
    // no card table in the game
    if ($req['game'] && !isset(GAME_TRIPS[$req['invite']])) $req['invite'] = '';
    if ($req['invite'] === 'holiday' && holiday_outing($req['holiday'] ?? '') === '') $req['invite'] = '';
}
$toolsOffered = provider_tools_enabled();

[$convSummary, $summaryCoveredCount] = chat_conversation_summary($convId, (int)$user['id']);
$rel = relationship_get((int)$user['id']);
$liveContext = chat_live_context($req, $user, $lastUserMsg, $convSummary, $rel, $toolsOffered, $approvedWebSearchQuery);
$systemContent = chat_system_content($toolsOffered, (int)$user['id']);
$messages = chat_build_messages($req, $systemContent, $liveContext, $summaryCoveredCount);

$reasoning = $req['reasoning'];
$think = isset($req['body']['think']) ? (bool)$req['body']['think'] : false;
$route = 'manual';
if ($reasoning === 'auto') {
    [$reasoning, $think, $route] = route_reasoning($lastUserMsg, $req['idle']);
}
// ephemeral turns are the card table and touch reactions. a hit
// or stand behind 20 s of thinking kills the game, so no
// thinking there whatever the picker says
if ($req['ephemeral']) {
    [$reasoning, $think, $route] = ['low', false, 'ephemeral'];
}

// the budget token goes dead last, after the live context. v7
// rows end user turns with "\n\n<think:LEVEL>" and the level
// names are low/med/high there, not medium.
$messages[count($messages) - 1]['content'] .= "\n\n<think:" . ($reasoning === 'medium' ? 'med' : $reasoning) . '>';

// this frame carries the WHOLE assembled prompt, so it stays
// behind the admin role. same for the raw tool frames below
$isAdmin = is_admin($user);
if ($isAdmin) {
    $userTurn = $messages[count($messages) - 1];
    sse_send(['debug' => [
        'system_prompt' => $systemContent, 'live_context' => $liveContext,
        'user_turn' => $userTurn['content'], 'audio_attached' => !empty($userTurn['media']['audio']),
        'frames_attached' => count($userTurn['media']['images'] ?? []),
        'reasoning' => $reasoning, 'think' => $think, 'route' => $route,
    ]]);
}

$userRowId = chat_save_user_message($convId, $req, $lastUserMsg);
memory_request_source(['kind' => 'chat', 'conv' => $convId, 'msg' => $userRowId]);
if ($userRowId && !$req['regenerate']) ach_on_user_message((int)$user['id'], $req, $lastUserMsg);

ollama_evict_if_partially_offloaded($model);
if ($PROVIDER === 'llamacpp') llamacpp_unload_chat_models($model);

$messages = fit_messages_to_context($messages, provider_window_tokens($PROVIDER, $model));

$upstreamPayload = provider_chat_payload($PROVIDER, $model, $messages, $reasoning, $think);

if ($toolsOffered) $upstreamPayload['tools'] = tool_catalog($approvedWebSearchQuery, $req['watch'] !== null);

// thinking on turns the gate into a full reply (2-4 s, bench 2026-11-21), so no gate there
if ($req['idle']) {
    $fallback = $req['cue'] === 'followup' ? 'wait' : 'speak';
    $pick = $think ? $fallback : chat_gate($PROVIDER, $upstreamPayload, $fallback, $req['cue']);
    if ($pick === 'wait') {
        sse_send(['wait' => true]);
        sse_done();
        exit;
    }
    if ($pick === 'act') {
        $last = count($messages) - 1;
        $messages[$last]['content'] = chat_gate_act($messages[$last]['content']);
        $upstreamPayload['messages'] = provider_messages($PROVIDER, $messages);
    }
}

// a wav would get encoded twice, once for the check and once for real
if ($PROVIDER === 'llamacpp' && isset($upstreamPayload['tools']) && !$think && !$req['idle'] && !$req['ephemeral']
    && $req['audio'] === '' && strtolower(env_str('LLAMACPP_TOOL_CHECK', 'on')) !== 'off'
    && chat_tool_check($PROVIDER, $upstreamPayload) !== '') {
    $upstreamPayload['tool_choice'] = 'required';
}

$prepMs = (int)round((microtime(true) - $_SERVER['REQUEST_TIME_FLOAT']) * 1000);
$sawError = false;
$modelFellBack = false;
$assistantBuffer = '';
$usedTools = false;
$stats = null;
$doneReason = '';
$state = [
    'silenced' => false,
    'silence_reason' => '',
    // only a spoken turn can be for someone else. typed, the flag is
    // just a normal stay_silent, we're not deleting what he wrote
    'overheard' => false,
    'fled' => null,
    'flee_decided' => false,
    'journaled' => false,
    'approved_search' => $approvedWebSearchQuery,
    'lookups' => 0,
    'went' => '',
];

// only llama.cpp takes a half-written thought back. think-off has no
// thought, any provider gets the reply guard and an OOC line instead
$earlierReplies = copy_guard_earlier($messages);
$thoughtGuard = $think && $PROVIDER === 'llamacpp';
$replyGuard = !$think && env_str('REPLY_COPY_CHECK', 'on') !== 'off';

$loops = 0;
for ($round = 0; $round < 3; $round++) {
    $roundContent = '';
    $toolCalls = [];
    $retriedWithoutTools = false;
    $rerolledEmpty = false;
    $copies = 0;
    $prefill = '';

    do {
        $retryRound = false;
        [$emit, $stuck] = stream_loop_guard('sse_send');
        [$copyHit, $flushHeld] = [fn() => null, fn() => null];
        $copying = fn() => '';
        if ($earlierReplies && $copies < COPY_GUARD_RETRIES && ($thoughtGuard || ($replyGuard && $round === 0))) {
            [$emit, $copying, $copyHit, $flushHeld] = ($thoughtGuard ? 'stream_copy_guard' : 'stream_reply_guard')($emit, $earlierReplies);
        }
        $result = provider_stream_round($PROVIDER, $upstreamPayload, $emit, $round, null, fn() => $stuck() ?: $copying());
        // a short reply can end while the reply guard still holds it
        if ($result['aborted'] === '' && $copyHit() !== null) $result['aborted'] = 'copying';
        $flushHeld();
        if ($result['aborted'] === 'copying' && !$thoughtGuard) {
            $hit = $copyHit();
            log_event(['msg' => 'chat_reply_copy_caught', 'model' => $model, 'attempt' => $copies + 1]);
            $resend = $messages;
            $resend[count($resend) - 1]['content'] = chat_before_budget($resend[count($resend) - 1]['content'], reply_guard_line(++$copies, $hit['earlier']));
            $upstreamPayload['messages'] = provider_messages($PROVIDER, $resend);
            $retryRound = true;
            continue;
        }
        if ($result['aborted'] === 'copying') {
            $hit = $copyHit();
            log_event(['msg' => 'chat_copy_caught', 'model' => $model, 'round' => $round, 'attempt' => $copies + 1]);
            $line = copy_guard_line(++$copies, $hit['earlier']);
            sse_send(['thinking' => $line]);
            $prefill .= $hit['thinking'] . $line;
            $upstreamPayload['messages'] = copy_guard_resend($PROVIDER, $messages, $prefill);
            $retryRound = true;
            continue;
        }
        $result['thinking'] = $prefill . $result['thinking'];
        if ($result['aborted'] === 'looping') {
            log_event(['msg' => 'chat_looping', 'model' => $model, 'round' => $round, 'retry' => $loops + 1]);
            if (++$loops <= STREAM_LOOP_RETRIES) {
                // the browser wipes the whole reply, so earlier tool rounds go out again
                sse_send(['restart' => ['retry' => $loops, 'of' => STREAM_LOOP_RETRIES]]);
                if ($assistantBuffer !== '') sse_send(['token' => $assistantBuffer]);
                $upstreamPayload = stream_warmer($upstreamPayload);
                $upstreamPayload['messages'] = provider_messages($PROVIDER, $messages);
                [$prefill, $copies] = ['', COPY_GUARD_RETRIES];
                $retryRound = true;
                continue;
            }
            sse_send(['error' => 'looping']);
            $sawError = true;
            break;
        }
        $roundContent = $result['content'];
        $toolCalls = $result['tool_calls'];
        if ($result['stats'] !== null) $stats = provider_merge_stats($stats, $result['stats']);
        if ($result['done_reason'] !== '') $doneReason = $result['done_reason'];
        if ($result['stream_error']) $sawError = true;

        if ($result['curl_error'] !== '') {
            log_event(['msg' => 'upstream_curl_error', 'provider' => $PROVIDER, 'err' => $result['curl_error']]);
            sse_send(['error' => 'upstream_unavailable']);
            $sawError = true;
        }

        if (!provider_uses_openai_protocol($PROVIDER) && $result['http_status'] >= 400 && !$sawError) {
            log_event(['msg' => 'upstream_http_error', 'provider' => $PROVIDER,
                       'model' => $upstreamPayload['model'], 'status' => $result['http_status'],
                       'body' => mb_substr($result['error_body'], 0, 500)]);
            $fallback = $modelFellBack ? '' : chat_fallback_model((string)$upstreamPayload['model']);
            if ($fallback !== '') {
                $modelFellBack = true;
                $model = $fallback;
                $upstreamPayload['model'] = $fallback;
                $retryRound = true;
                continue;
            }
            $errObj = json_decode($result['error_body'], true);
            sse_send(['error' => is_array($errObj) && is_string($errObj['error'] ?? null)
                ? $errObj['error'] : 'upstream_error']);
            $sawError = true;
        }

        if (provider_uses_openai_protocol($PROVIDER)) {
            if ($result['http_status'] >= 400 && !$sawError) {
                // NEVER log request headers. the API key is in there.
                log_event(['msg' => 'upstream_http_error', 'provider' => $PROVIDER,
                           'status' => $result['http_status'], 'body' => mb_substr($result['error_body'], 0, 500)]);
                $fallback = $modelFellBack || !str_contains($result['error_body'], 'failed to load')
                    ? '' : chat_fallback_model((string)$upstreamPayload['model']);
                if ($fallback !== '') {
                    $modelFellBack = true;
                    $model = $fallback;
                    $upstreamPayload['model'] = $fallback;
                    $retryRound = true;
                    continue;
                }
                if ($round === 0 && !$retriedWithoutTools && isset($upstreamPayload['tools'])) {
                    // one more go, for llama.cpp templates that refuse tools
                    unset($upstreamPayload['tools'], $upstreamPayload['tool_choice']);
                    $toolsOffered = false;
                    $retriedWithoutTools = true;
                    $retryRound = true;
                    continue;
                }
                $errObj = json_decode($result['error_body'], true);
                $msg = is_array($errObj) && isset($errObj['error'])
                    ? (is_array($errObj['error']) ? (string)($errObj['error']['message'] ?? 'upstream_error') : (string)$errObj['error'])
                    : 'upstream_error';
                sse_send(['error' => $msg]);
                $sawError = true;
            }
            if ($stats !== null && ($stats['eval_duration'] ?? 0) === 0) {
                $stats['eval_duration'] = $result['duration_ns'];
                $stats['total_duration'] = $result['duration_ns'];
            }
        }

        // she still writes a trace with thinking off, and every so
        // often she writes the WHOLE reply inside <|channel>thought
        // and stops without ever closing it. the gemma4 parser files
        // all of it as thinking, think:false throws thinking away, so
        // the round comes back empty with done_reason stop. can't
        // rescue it, leaving think out isn't the same prompt (adds
        // <|think|>). nothing reached the browser yet, so roll again
        if (!$retryRound && !$think && !$rerolledEmpty && !$sawError && !$toolCalls
            && trim($roundContent) === '') {
            log_event(['msg' => 'empty_round_reroll', 'model' => $model, 'round' => $round,
                       'done_reason' => $result['done_reason']]);
            $rerolledEmpty = true;
            $retryRound = true;
        }
    } while ($retryRound);

    $assistantBuffer .= $roundContent;
    unset($upstreamPayload['tool_choice']);
    if ($sawError || !$toolCalls) break;

    if ($roundContent !== '') {
        sse_send(['token' => "\n\n"]);
        $assistantBuffer .= "\n\n";
    }

    $callTurn = [
        'role' => 'assistant',
        'content' => $roundContent,
        'tool_calls' => $toolCalls,
    ];
    $callTurn += provider_call_thought($PROVIDER, $result['thinking']);
    $messages[] = $callTurn;
    $retryCall = false;
    foreach (array_slice($toolCalls, 0, 4) as $call) {
        $name = (string)($call['function']['name'] ?? '');
        $args = tool_call_args($call);
        $running = ['name' => $name, 'state' => 'running', 'args' => $args];
        if ($isAdmin) $running['call'] = $call;
        sse_send(['tool_status' => $running]);
        $t0 = microtime(true);
        $toolResult = chat_run_tool($name, $args, [
            'provider' => $PROVIDER, 'model' => $model, 'user' => $user, 'conv_id' => $convId, 'req' => $req,
        ], $state);
        $toolMessage = provider_tool_message($PROVIDER, $name, (string)($call['id'] ?? ''), $toolResult);
        if (tool_result_retryable($toolResult)) $retryCall = true;
        $done = [
            'name' => $name, 'state' => 'done',
            'duration_ms' => (int)round((microtime(true) - $t0) * 1000),
            'result' => mb_substr($toolResult, 0, 2000),
        ];
        if ($isAdmin) $done['message'] = $toolMessage;
        sse_send(['tool_status' => $done]);
        if ($state['silenced'] || $state['fled'] !== null) break;
        $messages[] = $toolMessage;
    }
    if ($state['silenced'] || $state['fled'] !== null) break;
    $usedTools = true;
    // the error note alone: she asks Anon for a hex code half the time.
    // forced call: she fixes it 12/12 (v9 E4B, 2026-11-22). ollama has no tool_choice
    if ($retryCall && $round < 2 && provider_uses_openai_protocol($PROVIDER)) $upstreamPayload['tool_choice'] = 'required';
    $upstreamPayload['messages'] = provider_messages($PROVIDER, $messages);
}

// she sometimes calls a tool and then just. stops. no answer at
// all, and the user gets an error where a reply should be. same
// hole at the other end, if the third round is STILL tool calls
// we run them and never let her speak. both leave the buffer
// empty. so: one more round with the tools taken away, leaving
// her nothing to do except talk.
if ($usedTools && !$sawError && !$state['silenced'] && $state['fled'] === null && trim($assistantBuffer) === '') {
    log_event(['msg' => 'tool_round_silent_retry', 'model' => $model]);
    unset($upstreamPayload['tools']);
    $upstreamPayload['messages'] = provider_messages($PROVIDER, $messages);
    [$emit, $stuck] = stream_loop_guard('sse_send');
    $result = provider_stream_round($PROVIDER, $upstreamPayload, $emit, 3, null, $stuck);
    if ($result['aborted'] === 'looping') sse_send(['error' => 'looping']);
    $assistantBuffer .= $result['content'];
    if ($result['done_reason'] !== '') $doneReason = $result['done_reason'];
    if ($result['stream_error']) $sawError = true;
    if ($result['stats'] !== null) $stats = provider_merge_stats($stats, $result['stats']);
}

$rawReply = $assistantBuffer;
if (!$sawError && $assistantBuffer !== '') {
    $assistantBuffer = chat_parse_action_tags($assistantBuffer, [
        'provider' => $PROVIDER, 'model' => $model, 'user' => $user, 'conv_id' => $convId, 'req' => $req,
    ], $state);
}

// he asked, she said yes in words and never called the tool, so
// nothing would navigate. send the trip for her. also the only
// way trips work at all with LLAMACPP_TOOLS=off
if ($req['invite'] !== '' && !$sawError && $state['went'] === '' && !$state['silenced'] && $state['fled'] === null
    && trip_reply_accepts($assistantBuffer)) {
    log_event(['msg' => 'trip_inferred', 'where' => $req['invite']]);
    chat_run_tool(array_search($req['invite'], TRIP_TOOLS, true), [], [
        'provider' => $PROVIDER, 'model' => $model, 'user' => $user, 'conv_id' => $convId, 'req' => $req,
    ], $state);
}

if ($req['game'] && !$sawError && $state['went'] === '' && !$state['silenced'] && $state['fled'] === null
    && game_bed_offered($req['game_state']) && game_reply_invites_to_bed($assistantBuffer)) {
    log_event(['msg' => 'bed_inferred']);
    chat_run_tool('invite_to_bed', [], [
        'provider' => $PROVIDER, 'model' => $model, 'user' => $user, 'conv_id' => $convId, 'req' => $req,
    ], $state);
}

if ($state['silenced']) {
    // any lead-in at all and stay_silent is pointless, but the
    // transcript still needs an assistant turn. strict templates
    // reject a dangling user turn on the next request.
    $assistantBuffer = '...';
    sse_send(['silence' => ['reason' => $state['silence_reason'], 'overheard' => $state['overheard']]]);
    if (!$state['overheard'] && $req['watch'] === null) ach_add((int)$user['id'], 'silent');
} elseif ($state['fled'] !== null) {
    if (trim($assistantBuffer) === '') $assistantBuffer = '...';
    sse_send(['fled' => [
        'until' => $state['fled']['until'],
        'minutes' => $state['fled']['minutes'],
        'reason' => $state['fled']['reason'],
        'blocked' => $state['fled']['blocked'] ?? false,
    ]]);
    ach_add((int)$user['id'], 'fled');
}

if ($stats !== null) {
    $stats['num_ctx'] = provider_context_size($PROVIDER, $upstreamPayload);
    $stats['model'] = $model;
    $stats['prep_ms'] = $prepMs;
    sse_send(['stats' => $stats]);
}

if (!$sawError && $assistantBuffer === '') {
    log_event(['msg' => 'empty_reply', 'model' => $model, 'done_reason' => $doneReason, 'think' => $think]);
    sse_send(['error' => $doneReason === 'length' ? 'reply_truncated_in_thinking' : 'empty_reply']);
}

if (!$sawError && $assistantBuffer !== '') {
    // a film is a few hundred ticks, each one a shot at her gauges
    $assistantBuffer = chat_apply_bookkeeping_tags($assistantBuffer, (int)$user['id'], $rel,
        ($req['watch']['turn'] ?? '') !== 'tick');
    if (!empty($req['body']['tts']) && !$state['silenced'] && !$state['overheard']) ach_add((int)$user['id'], 'tts');

    if ($req['ephemeral']) { sse_done(); exit; }

    // not his turn with her, so it never happened. the user row went
    // in before the stream, pull it back out and store no reply.
    // otherwise two people chatting for ten minutes leaves thirty
    // <audio>/... pairs eating context
    if ($state['overheard']) {
        if ($userRowId && !$req['regenerate']) db()->prepare('DELETE FROM messages WHERE id=? AND conversation_id=?')->execute([$userRowId, $convId]);
        log_event(['msg' => 'overheard', 'conversation_id' => $convId, 'audio' => $req['audio'] !== '']);
        sse_done();
        exit;
    }

    chat_save_reply($convId, $assistantBuffer, $req, $lastUserMsg);
}

sse_done();
if (function_exists('fastcgi_finish_request')) fastcgi_finish_request();

if (!$sawError && $assistantBuffer !== '' && !$req['ephemeral'] && !$state['overheard'] && $state['fled'] === null) {
    $cleanReply = $state['silenced'] ? '...' : chat_strip_client_tags($rawReply);
    if (trim($cleanReply) !== '') {
        $warmSystem = $state['journaled'] ? chat_system_content($toolsOffered, (int)$user['id']) : $systemContent;
        $warmUserMsg = chat_warm_user_text($userRowId, $req, $lastUserMsg);
        $warmMessages = chat_build_warm_messages($req, $warmSystem, $summaryCoveredCount, $warmUserMsg, $cleanReply);
        $warmMessages = fit_messages_to_context($warmMessages, provider_window_tokens($PROVIDER, $model));
        $warmTools = $toolsOffered ? tool_catalog(null, false) : [];
        provider_warm_chat($PROVIDER, $model, $warmMessages, $think, $warmTools, $reasoning);
    }
}

exit;
