import { armFollowup, armIdleAfterReply, cancelActiveIdleNudge, cancelAutoReset, cancelIdleNudge, composerPlaceholder, consolidating, fleeActive, reportActivity, resetIdleNudge, scheduleAutoReset, setCancelActiveIdleNudge, setConsolidating, showConsolidatingBubble, startFleeLock, syncConsolidationStatus } from './consolidation.js?v=167';
import { chatInput, messagesEl, modelSelect, reasoningSelect, sendBtn, sendButtonIdleMarkup, sendButtonStopMarkup, thinkChk } from './dom.js?v=77';
import { announceMobileReply, hideFaceBubble, scheduleFaceBubbleHide, setLatestAssistantReply, showFaceBubble } from './face-bubble.js?v=106';
import { appendDebugReply, appendDebugThinking, beginDebugTurn, logToolStatus, setDebugPrompt } from './logging.js?v=78';
import { loadMood } from './mood.js?v=98';
import { refreshSidebar } from './sidebar.js?v=167';
import { applyActions, makeNameFilter, makeStreamBuffer } from './stream-filters.js?v=126';
import { localTimeString, phoneMode } from '../core/util.js?v=1';
import * as Names from '../core/names.js?v=1';
import * as ui from '../core/ui.js?v=13';
import { apiJson } from '../core/api.js?v=1';
import * as ChatAPI from '../core/chat-api.js?v=9';
import * as Mods from '../mods/mods.js?v=123';
import * as Outfit from '../outfit/outfit.js?v=122';
import * as Cards from './cards.js?v=57';
import * as Achievements from '../achievements/achievements.js?v=11';
import * as History from './history.js?v=2';
import * as TTS from '../voice/tts.js?v=159';
import * as Voice from '../voice/voice.js?v=160';
import * as VoiceMode from '../voice/voicemode.js?v=107';
import { DevHud, abortFn, currentConversationId, messages, setAbortFn, setRenderVoiceDraft, setStopActiveStream, stopActiveStream } from './session.js?v=1';
import { appendMsg, followLatest, renderMarkdown, updateEmptyState } from './messages.js?v=35';
import { setComposerText } from './composer.js?v=3';
import { t } from '../core/i18n.js?v=3';
import { holidayFields, holidayOuting } from '../core/holiday.js?v=1';

const THUMBS_UP_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/></svg>';
const THUMBS_DOWN_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3zm7-13h2.67A2.31 2.31 0 0 1 22 4v7a2.31 2.31 0 0 1-2.33 2H17"/></svg>';
const SPOKEN_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="msg-spoken-icon"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>';

let chatGeneration = 0;
let activeBubbleStream = null;

function setSpokenText(bubble, text) {
  bubble.innerHTML = SPOKEN_ICON;
  bubble.append(text);
}

const REGENERATE_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>';

function actionButton(icon, label, cls) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.innerHTML = icon;
  b.title = label;
  b.setAttribute('aria-label', label);
  return b;
}

// only her latest reply gets these, regenerate and the rating
// both act on the newest assistant row server side
// a reply loaded from history doesn't know its model or its trace,
// the export says null then rather than whatever the picker shows now
export function addReplyActions(message, model = null, thinking = '') {
  document.querySelectorAll('.msg-actions').forEach(el => el.remove());
  const row = document.createElement('div');
  row.className = 'msg-actions';
  const regen = actionButton(REGENERATE_ICON, t('chat.regenerate', 'Regenerate'), 'msg-regen');
  const up = actionButton(THUMBS_UP_ICON, t('chat.goodReply', 'Good reply'), 'msg-rate-btn');
  const down = actionButton(THUMBS_DOWN_ICON, t('chat.badReply', 'Bad reply'), 'msg-rate-btn');
  row.append(regen, up, down);
  message.appendChild(row);

  const rate = async (value, btn) => {
    if (abortFn || currentConversationId == null) return;
    const next = btn.classList.contains('selected') ? 0 : value;
    up.classList.toggle('selected', next === 1);
    down.classList.toggle('selected', next === -1);
    try {
      const r = await apiJson('ratings.php?action=rate', { conversation_id: currentConversationId, rating: next, model, thinking });
      if (!r.ok) throw new Error('http ' + r.status);
    } catch (e) {
      up.classList.remove('selected');
      down.classList.remove('selected');
      ui.toast(t('chat.ratingFailed', '⚠ Rating not saved.'), 'error');
    }
  };
  if (model == null && currentConversationId != null) {
    const id = currentConversationId;
    fetch(`api/ratings.php?action=get&conversation_id=${encodeURIComponent(id)}`, { credentials: 'same-origin' })
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!d || id !== currentConversationId || !row.isConnected) return;
        up.classList.toggle('selected', d.rating === 1);
        down.classList.toggle('selected', d.rating === -1);
      })
      .catch(() => {});
  }
  up.addEventListener('click', () => rate(1, up));
  down.addEventListener('click', () => rate(-1, down));
  regen.addEventListener('click', () => regenerate(message));
}

async function regenerate(message) {
  if (abortFn || fleeActive() || consolidating) return;
  if (messages[messages.length - 1]?.role !== 'assistant') return;
  message.remove();
  messages.pop();
  if (currentConversationId != null) {
    try {
      await fetch(`api/conversations.php?action=delete_last_assistant&id=${encodeURIComponent(currentConversationId)}`, {
        method: 'POST',
        credentials: 'same-origin',
      });
    } catch {}
  }
  updateEmptyState();
  runChat({ idle: false, regenerate: true });
}

// the button handler passes the click event here, so anything
// that isn't {voice:true} is a typed turn
export function sendMessage(opts) {
  const voice = !!(opts && opts.voice === true);
  const invite = opts && typeof opts.invite === 'string' ? opts.invite : '';
  if (fleeActive()) {
    ui.toast('⚠ ' + composerPlaceholder(), 'error');
    return;
  }
  if (consolidating) {
    showConsolidatingBubble();
    return;
  }
  const text = chatInput.value.trim();
  if (!text) return;
  if (abortFn) {
    if (!cancelActiveIdleNudge) return;
    cancelActiveIdleNudge();
  }
  resetIdleNudge();
  reportActivity();
  setComposerText('');
  const bubble = appendMsg('user', text);
  const entry = { role: 'user', content: Names.canonicalize(text) };
  messages.push(entry);
  runChat({ idle: false, voice, invite, onOverheard: voice ? () => dropUserTurn(bubble, entry) : null });
}

// she heard him talk to someone else. the turn never happened,
// on screen or in history, the server already dropped its row
function dropUserTurn(bubble, entry) {
  bubble.remove();
  const i = messages.indexOf(entry);
  if (i !== -1) messages.splice(i, 1);
  updateEmptyState();
}

// onReply gets her visible text once the turn settles (empty on
// error or stop). the card table reads its hit/stand off it
export function sendTouchEvent(text, onReply) {
  if (abortFn || fleeActive()) return false;
  resetIdleNudge();
  reportActivity();
  messages.push({ role: 'user', content: text });
  runChat({ idle: false, ephemeral: true, onReply });
  return true;
}

export function sendFromVoice(text) {
  if (stopActiveStream) stopActiveStream();
  chatInput.value = text;
  sendMessage({ voice: true });
}

// bubble says "spoken", history says <audio>. that string is ALSO
// what the server stores for the turn, both sides have to match
// or the next request replays a different conversation than the
// one on disk. setTranscript swaps both for whisper's text once it
// lands, she heard the wav live, everything after reads words.
export function sendAudioFromVoice(b64, onUnsupported) {
  if (stopActiveStream) stopActiveStream();
  resetIdleNudge();
  reportActivity();
  const bubble = appendMsg('user', '');
  setSpokenText(bubble, t('chat.spokenMessage', 'spoken message'));
  const entry = { role: 'user', content: '<audio>' };
  const convId = currentConversationId;
  messages.push(entry);
  runChat({
    idle: false,
    audio: b64,
    onOverheard: () => dropUserTurn(bubble, entry),
    onAudioUnsupported: () => {
      dropUserTurn(bubble, entry);
      if (onUnsupported) onUnsupported();
    },
  });
  return {
    setTranscript(text) {
      if (!messages.includes(entry)) return;
      entry.content = text;
      setSpokenText(bubble, text);
      if (convId == null) return;
      // chat.php inserts the <audio> row before it starts
      // streaming, and whisper on CPU is almost always slower than
      // that. a 404 here just means the row isn't there yet, one
      // retry covers it.
      const post = () => fetch(`api/conversations.php?action=set_audio_text&id=${encodeURIComponent(convId)}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      post().then(r => { if (r.status === 404) setTimeout(post, 1500); }).catch(() => {});
    },
  };
}

// she called a trip tool (enter_shop, watch_together...). the page
// flips once her line is done playing, so the trip doesn't
// guillotine her mid-sentence. the 1.5s floor is for TTS off, so
// the line is at least readable before it's gone.
function leaveFor(where) {
  const href = ['karaoke', 'date', 'watch', 'arcade', 'ski', 'cook', holidayOuting()].includes(where) ? where + '.html' : 'wardrobe.html';
  const t0 = Date.now();
  const tick = () => {
    if (TTS.isSpeaking() || Date.now() - t0 < 1500) return setTimeout(tick, 250);
    location.href = href;
  };
  tick();
}

export function runChat({ idle, cue = '', ephemeral, audio, voice, invite = '', regenerate = false, onOverheard, onAudioUnsupported, onReply }) {
  if (abortFn) return;
  cancelIdleNudge();
  cancelAutoReset();
  const generation = ++chatGeneration;
  const isCurrent = () => generation === chatGeneration;
  document.querySelectorAll('.msg-actions').forEach(el => el.remove());

  const draft = appendMsg('assistant', '');
  if (ephemeral) {
    draft.remove();
    updateEmptyState();
  }
  const body = document.createElement('div');
  body.className = 'msg-body';
  draft.appendChild(body);
  const typing = document.createElement('span');
  typing.className = 'typing';
  body.appendChild(typing);

  let thinkEl = null, thinkBody = null, thinking = '';
  function pushThinking(chunk) {
    if (!thinkEl) {
      thinkEl = document.createElement('details');
      thinkEl.className = 'msg-think';
      thinkEl.open = true;
      const summary = document.createElement('summary');
      summary.textContent = t('chat.thinking', 'Thinking…');
      thinkBody = document.createElement('div');
      thinkBody.className = 'msg-think-body';
      thinkEl.append(summary, thinkBody);
      draft.insertBefore(thinkEl, body);
    }
    thinking += chunk;
    thinkBody.textContent = Names.apply(thinking);
    followLatest();
  }
  let thinkSettled = false;
  function settleThinking() {
    if (!thinkEl || thinkSettled) return;
    thinkSettled = true;
    thinkEl.open = false;
    thinkEl.querySelector('summary').textContent = t('chat.thoughtProcess', 'Thought process');
  }

  let visible = '';
  let shown = '';
  // tts.sync: text and [A:] tags wait for the chunk of audio that says them
  const synced = TTS.isEnabled() && localStorage.getItem('tts.sync') === '1';
  let displayed = '';
  let heldActs = [];
  let streamDone = false;
  let silenced = false;
  let overheard = false;
  let waited = false;
  let trip = '';
  let replied = false;
  const reply = (text) => {
    if (replied || !onReply) return;
    replied = true;
    onReply(text);
  };
  const bubbleSource = ephemeral ? 'ephemeral' : 'phone';
  const bubbleEnabled = () => !VoiceMode.isActive() && (ephemeral || phoneMode());
  const renderBubble = () => {
    if (!displayed.trim() || !bubbleEnabled()) return;
    showFaceBubble(renderMarkdown(displayed), bubbleSource);
  };
  const bubbleStream = { ephemeral: !!ephemeral, render: renderBubble, text: () => shown };
  activeBubbleStream = bubbleStream;
  const paint = () => {
    if (!VoiceMode.isActive()) {
      const dots = typing.isConnected;
      body.innerHTML = renderMarkdown(displayed);
      if (dots) body.appendChild(typing);
      followLatest();
    }
    renderBubble();
  };
  const reveal = (n) => {
    displayed = shown.slice(0, displayed.length + n);
    const end = displayed.length;
    while (heldActs.length && (heldActs[0].at < end || (streamDone && end >= shown.length))) {
      applyActions(heldActs.shift().acts);
    }
    paint();
  };
  const showText = (sub) => {
    shown += sub;
    if (synced) { TTS.feed(sub, reveal); return; }
    displayed = shown;
    paint();
    TTS.feed(sub);
  };
  let names = makeNameFilter(showText);
  setRenderVoiceDraft(() => {
    body.innerHTML = renderMarkdown(shown);
    if (abortFn) body.appendChild(typing);
    followLatest();
  });
  const keepText = (clean) => {
    visible += clean;
    names.push(clean);
  };
  const holdActs = synced ? (acts) => heldActs.push({ at: shown.length, acts }) : undefined;
  let stream = makeStreamBuffer(keepText, holdActs);

  sendBtn.disabled = false;
  sendBtn.innerHTML = sendButtonStopMarkup;
  sendBtn.setAttribute('aria-label', t('chat.stop', 'Stop response'));

  setStopActiveStream((discard = false) => {
    if (!isCurrent()) return;
    chatGeneration++;
    if (abortFn) abortFn();
    TTS.stop();
    typing.remove();
    if (displayed !== shown) { displayed = shown; paint(); }
    if (!discard && visible.trim()) messages.push({ role: 'assistant', content: visible });
    else draft.remove();
    finalize(!discard);
    reply(discard ? '' : visible);
    ui.setStatus('idle', 'idle');
    updateEmptyState();
    if (!discard) {
      scheduleAutoReset();
      armIdleAfterReply();
    }
  });
  const onClickStop = () => stopActiveStream();
  sendBtn.addEventListener('click', onClickStop, { once: true });

  setCancelActiveIdleNudge(idle ? () => {
    if (!isCurrent()) return;
    chatGeneration++;
    if (abortFn) abortFn();
    TTS.stop();
    typing.remove();
    draft.remove();
    updateEmptyState();
    finalize(false);
  } : null);

  ui.setStatus('streaming', 'streaming');
  if (DevHud) DevHud.beginGen();
  beginDebugTurn();

  // guess the reply's language off Anon's message so the pocket-tts
  // model can warm up while she writes. this ONLY picks the voice,
  // the guess never reaches the model, she works out Anon's
  // language from the conversation herself.
  const lastUser = [...messages].reverse().find(m => m.role === 'user');
  const predicted = TTS.predictLang(lastUser ? lastUser.content : '');
  if (predicted) {
    TTS.setReplyLang(predicted);
    TTS.warmLang(predicted);
  }

  const model = modelSelect.value;
  setAbortFn(ChatAPI.chat(
    { messages: [...messages], model,
      reasoning: reasoningSelect.value, think: thinkChk.checked,
      outfit_context: Outfit.describe(),
      mod_items: Mods.itemNames(),
      conversation_id: currentConversationId,
      idle: !!idle, cue, interrupted: TTS.takeCutOff(), ephemeral: !!ephemeral, client_time: localTimeString(), ...holidayFields(),
      audio, voice: !!voice, invite, regenerate, tts: TTS.isEnabled(),
      hear_all: !!Voice.hearAll() },
    {
      onDebug: (dbg) => {
        if (isCurrent() && dbg) setDebugPrompt(dbg);
      },
      onStats: (s) => {
        if (!isCurrent()) return;
        if (DevHud) DevHud.setGenStats(s);
      },
      onToolStatus: (s) => {
        if (!isCurrent()) return;
        if (s && s.state === 'running') ui.setStatus('streaming', '🔧 ' + s.name + '…');
        else ui.setStatus('streaming', 'streaming');
        logToolStatus(s);
      },
      // deliberately NOT behind isCurrent(). the server has already
      // written this change, so dropping it because the user opened
      // another chat leaves the model wearing one thing and the
      // database saying another.
      onOutfit: (change) => Outfit.applyToolChange(change),
      onRecolor: (change) => Outfit.applyToolRecolor(change),
      onGo: (where) => { trip = where; },
      onSilence: (s) => {
        if (!isCurrent()) return;
        // she decided to say nothing, so whatever leaked into the bubble
        // first never happened. drop it and mark the turn instead.
        silenced = true;
        TTS.stop();
        hideFaceBubble();
        visible = '';
        shown = displayed = '';
        heldActs = [];
        typing.remove();
        // overheard = he wasn't talking to her. no marker either, the
        // whole exchange goes, his bubble included
        if (s && s.overheard && onOverheard) {
          overheard = true;
          draft.remove();
          onOverheard();
          return;
        }
        draft.className = 'msg silence';
        draft.textContent = t('chat.saysNothing', '{name} says nothing.', { name: Names.getBot() });
      },
      onWait: () => {
        if (isCurrent()) waited = true;
      },
      onFled: (info) => {
        if (!isCurrent()) return;
        startFleeLock((info.until || 0) * 1000, info.reason, info.blocked);
      },
      onRestart: (r) => {
        if (!isCurrent()) return;
        TTS.stop();
        hideFaceBubble();
        visible = '';
        shown = '';
        stream = makeStreamBuffer(keepText, holdActs);
        displayed = '';
        heldActs = [];
        names = makeNameFilter(showText);
        thinkEl?.remove();
        thinkEl = thinkBody = null;
        thinking = '';
        thinkSettled = false;
        body.replaceChildren(typing);
        ui.setStatus(`stuck, starting over ${r.retry}/${r.of}`, 'streaming');
      },
      onThinking: (t) => {
        if (!isCurrent()) return;
        if (DevHud) DevHud.tickToken();
        appendDebugThinking(t);
        pushThinking(t);
      },
      onToken: (tok) => {
        if (!isCurrent()) return;
        settleThinking();
        if (DevHud) DevHud.tickToken();
        appendDebugReply(tok);
        stream.push(tok);
      },
      onDone: async () => {
        if (!isCurrent()) return;
        stream.flush();
        names.flush();
        settleThinking();
        streamDone = true;
        TTS.flush();
        typing.remove();
        if (synced) reveal(0);
        if (silenced) {
          // the flushes above can still push held back bytes. none of it
          // exists
          visible = '';
          shown = displayed = '';
          heldActs = [];
          TTS.stop();
          if (!overheard) messages.push({ role: 'assistant', content: '...' });
        } else if (visible.trim()) {
          messages.push({ role: 'assistant', content: visible });
          if (!ephemeral) addReplyActions(draft, model, thinking);
        } else {
          draft.remove();
          // actions only, the row is stored and a reload pushes '' for it too
          if (!waited && !ephemeral) messages.push({ role: 'assistant', content: '' });
        }
        if (!idle && !ephemeral && !silenced) armFollowup();
        finalize();
        ui.setStatus('idle', 'idle');
        updateEmptyState();
        scheduleAutoReset();
        armIdleAfterReply();
        loadMood();
        if (!ephemeral && currentConversationId) {
          History.compact(currentConversationId).catch(() => {});
        }
        reply(silenced ? '' : visible);
        Achievements.check();
        await refreshSidebar();
        if (trip === 'cards') Cards.open();
        else if (trip) leaveFor(trip);
      },
      onError: async (err) => {
        if (!isCurrent()) return;
        stream.flush();
        names.flush();
        streamDone = true;
        TTS.flush();
        typing.remove();
        if (err.message === 'looping') {
          TTS.stop();
          hideFaceBubble();
          visible = shown = displayed = '';
          heldActs = [];
        } else if (synced) reveal(0);
        if (!visible.trim()) draft.remove();
        if (err.message === 'user_fled') {
          const info = err.data || {};
          startFleeLock((info.until || 0) * 1000, info.reason, info.blocked);
        } else if (err.message === 'audio_unsupported') {
          // refused before anything was written, so the turn leaves no trace
          // here either. wire-voice decides what happens to the wav
          if (onAudioUnsupported) onAudioUnsupported();
        } else if (err.status === 418) {
          setConsolidating(true);
          showConsolidatingBubble();
          setTimeout(syncConsolidationStatus, 3000);
        } else if (err.message === 'looping') {
          ui.toast(t('chat.err.looping', '⚠ {name} broke. She got stuck repeating herself, four times in a row.', { name: Names.getBot() }), 'error');
        } else if (err.message === 'upstream_unavailable') {
          ui.toast(t('chat.err.upstream', '⚠ the model server stopped answering. check `./start.sh logs` (JunOS.exe > Logs on Windows)'), 'error');
        } else {
          ui.toast('⚠ ' + err.message, 'error');
        }
        if (err.status === 418) ui.setStatus('idle', 'idle');
        else ui.setStatus('error', 'error');
        finalize();
        reply('');
        updateEmptyState();
        scheduleAutoReset();
        armIdleAfterReply();
        await refreshSidebar();
      },
    }
  ));

  function finalize(present = true) {
    setAbortFn(null);
    if (activeBubbleStream === bubbleStream) activeBubbleStream = null;
    if (present && shown.trim()) {
      if (!ephemeral) setLatestAssistantReply(shown);
      if (bubbleEnabled()) {
        renderBubble();
        if (!ephemeral) announceMobileReply(shown);
        scheduleFaceBubbleHide(shown, bubbleSource);
      }
    }
    if (VoiceMode.isActive()) body.innerHTML = renderMarkdown(shown);
    setRenderVoiceDraft(null);
    setCancelActiveIdleNudge(null);
    setStopActiveStream(null);
    sendBtn.disabled = consolidating || fleeActive();
    sendBtn.innerHTML = sendButtonIdleMarkup;
    sendBtn.setAttribute('aria-label', t('chat.send', 'Send'));
    sendBtn.removeEventListener('click', onClickStop);
  }
}

export function discardActiveResponse() {
  hideFaceBubble();
  if (stopActiveStream) {
    stopActiveStream(true);
    return;
  }
  if (!abortFn) return;
  chatGeneration++;
  abortFn();
  setAbortFn(null);
  TTS.stop();
  activeBubbleStream = null;
  setCancelActiveIdleNudge(null);
  setRenderVoiceDraft(null);
  sendBtn.disabled = consolidating || fleeActive();
  sendBtn.innerHTML = sendButtonIdleMarkup;
  sendBtn.setAttribute('aria-label', t('chat.send', 'Send'));
  ui.setStatus('idle', 'idle');
}

export function rerenderBubbleStream(isPhone) {
  if (activeBubbleStream && (isPhone || activeBubbleStream.ephemeral)) activeBubbleStream.render();
}
