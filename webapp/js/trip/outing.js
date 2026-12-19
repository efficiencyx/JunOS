// what the arcade, the slopes and the kitchen share with the date
// page: the trip gate, the walk over, her ephemeral turns and the
// recap note on the way home. the minigame is the page's own.
// her lines NEVER block the game, a phone runs her at ~3 tok/s

import * as Auth from '../core/auth.js?v=1';
import { api, apiJson } from '../core/api.js?v=1';
import * as ChatAPI from '../core/chat-api.js?v=9';
import { applyI18n, t } from '../core/i18n.js?v=3';
import * as Names from '../core/names.js?v=1';
import * as Prefs from '../core/prefs.js?v=13';
import { configureTts, hide as hideCard, say } from '../core/speech-card.js?v=32';
import { localTimeString } from '../core/util.js?v=1';
import { holidayFields, ready as holidayReady } from '../core/holiday.js?v=1';
import * as Actions from '../live2d/actions.js?v=122';
import * as Live2D from '../live2d/live2d.js?v=96';
import { app } from '../live2d/state.js?v=75';
import * as Outfit from '../outfit/outfit.js?v=122';
import * as TTS from '../voice/tts.js?v=159';
import { startSkybox } from './skybox.js?v=3';
import * as TripLoader from './trip-loader.js?v=77';

export const OOC = '(OOC stage direction, not spoken by Anon: ';

export async function open({ where, walking, arrived, talkNote, fallback }) {
  applyI18n();
  startSkybox();
  const status = document.getElementById('stageStatus');
  const input = document.getElementById('sayInput');
  const sendBtn = document.getElementById('sendBtn');
  const lastLine = document.getElementById('lastLine');

  const me = await Auth.me().catch(() => null);
  await holidayReady;
  if (!me) { location.replace('index.html'); return null; }
  // she has to have agreed in chat. a dead endpoint counts as
  // open, this is a story rule not a security one
  const trip = await api('trip.php').then(r => r.ok ? r.json() : null).catch(() => null);
  if (trip && trip.gated && trip.where !== where) { location.replace('index.html'); return null; }
  TripLoader.mount();
  TripLoader.setStage(walking);
  const conversationId = trip ? Number(trip.conversation_id) || 0 : 0;

  await Prefs.pullFromServer();
  Names.load();
  Names.decorate();

  let history = [];
  if (conversationId) {
    try {
      const rows = await api(`conversations.php?action=messages&id=${conversationId}`).then(r => r.ok ? r.json() : []);
      history = rows.filter(r => r.content !== '<audio>').slice(-20).map(r => ({ role: r.role, content: r.content }));
    } catch (e) {}
  }

  const table = [];
  let busy = false;
  let leaving = false;
  let ready = false;
  let shown = true;

  function turn(content) {
    return new Promise((resolve) => {
      if (!conversationId) return resolve('');
      let text = '';
      history.push({ role: 'user', content });
      ChatAPI.chat(
        { messages: [...history], conversation_id: conversationId, ephemeral: true,
          client_time: localTimeString(), ...holidayFields(), outfit_context: Outfit.describe() },
        {
          onToken: (tok) => { text += tok; },
          onRestart: () => { text = ''; },
          onDone: () => {
            if (text.trim()) history.push({ role: 'assistant', content: text });
            resolve(text);
          },
          onError: (err) => resolve(err.message === 'looping' ? '' : text),
        },
      );
    });
  }

  function lock() {
    sendBtn.disabled = busy || !ready || leaving;
    input.disabled = !ready;
  }

  async function ask(content, fall) {
    busy = true;
    lock();
    const raw = await turn(content);
    // outfit stays put, an ephemeral turn can't save what she changed
    for (const a of Actions.parseActions(raw)) {
      if (a.name !== 'outfit' && a.name !== 'wear_look') try { Actions.applyAction(a); } catch (e) {}
    }
    const spoken = raw.replace(/\[\s*A(?:CTIONS?)?\s*:[^\]]*\]/gi, '').replace(/\s+/g, ' ').trim();
    if (spoken) table.push({ role: 'assistant', text: spoken });
    const line = Names.apply(spoken) || fall;
    busy = false;
    lock();
    return line;
  }

  // the speech card hangs off her face, so while she's off screen
  // the line goes to the caption and straight to TTS
  let captionTimer = 0;
  function voice(line) {
    if (shown) return say(line);
    clearTimeout(captionTimer);
    lastLine.textContent = line;
    return new Promise((resolve) => {
      const done = (ms) => { captionTimer = setTimeout(() => { lastLine.textContent = ''; resolve(); }, ms); };
      const linger = () => done(1800 + 40 * line.length);
      if (configureTts()) TTS.speak(line, { onDone: () => done(450), onError: linger });
      else linger();
    });
  }

  // game events while she's still talking get dropped, not queued.
  // three claw drops in a row are one reaction, not three
  function react(content, fall) {
    if (busy || leaving || !ready) return;
    ask(content, fall).then(voice);
  }

  function show() {
    if (shown) return;
    shown = true;
    clearTimeout(captionTimer);
    lastLine.textContent = '';
    document.body.classList.remove('playing');
    app?.ticker.start();
  }

  function hide() {
    if (!shown) return;
    shown = false;
    hideCard();
    document.body.classList.add('playing');
    app?.ticker.stop();
  }

  const composer = document.getElementById('composer');
  const tuck = (on) => {
    composer.classList.toggle('tucked', on);
    if (on) input.blur(); else input.focus();
  };
  const opener = Object.assign(document.createElement('button'), { type: 'button', className: 'say-open', textContent: t('page.sayBtn', 'Say') });
  opener.addEventListener('click', () => tuck(false));
  composer.append(opener);
  tuck(true);
  window.addEventListener('keydown', (e) => {
    if (e.target === input) { if (e.key === 'Escape') tuck(true); return; }
    if (ready && !e.repeat && (e.key === 'Enter' || e.key === 't' || e.key === 'T') && e.target.tagName !== 'BUTTON') { e.preventDefault(); tuck(false); }
  });

  composer.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || busy || !ready || leaving) return;
    input.value = '';
    tuck(true);
    const spoken = Names.canonicalize(text);
    table.push({ role: 'user', text: spoken });
    voice(await ask(`${spoken}\n\n${talkNote()}`, fallback.talk));
  });

  async function home(body, leaveNote) {
    if (leaving) return;
    leaving = true;
    lock();
    show();
    while (busy) await new Promise(r => setTimeout(r, 200));
    const line = await ask(leaveNote, fallback.leave);
    const sent = apiJson('trip.php?action=home', { ...body, table }).catch(() => null);
    await say(line);
    await sent;
    location.href = 'index.html?from=' + where;
  }

  const bump = (stat) => apiJson('achievements.php?action=bump', { stat }).catch(() => {});

  try {
    Actions.load('action_map.json').catch(() => {});
    await Live2D.init({
      stageEl: document.getElementById('stage'),
      onStatus: (s) => { status.textContent = s; TripLoader.setStage(s); },
      ignoreSavedPos: true,
    });
    await Outfit.load();
    Outfit.applyAll();
    Live2D.startIdle();
    Live2D.setCameraPreset('face');
    TripLoader.setStage(arrived);
    await TripLoader.finish();
    status.textContent = '';
  } catch (e) {
    console.error(e);
    status.textContent = t('stage.loadError', 'Load error: {err}', { err: e.message });
    TripLoader.fail(status.textContent);
    return null;
  }
  ready = true;
  lock();
  return { trip, ask, react, say: voice, show, hide, home, bump, her: () => Names.getBot(), busy: () => busy };
}
