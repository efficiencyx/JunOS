import { apiGet, apiJson } from './api.js?v=1';

// Turning the mic on is Never synced across sessions, on purpose.

export const TRACKED = [
  'omega.outfit.v1',
  'omega.outfit.colors.v1',
  'omega.names.player',
  'omega.names.bot',
  'tts.enabled',
  'tts.engine',
  'tts.voice',
  'tts.voices',
  'tts.lang',
  'tts.speed',
  'tts.sync',
  'tts.chunking',
  'audio.volume',
  'voice.bargein',
  'voice.hear_all',
  'voice.silence_ms',
  'model',
  'reasoning_level',
  'think',
  'cabinet.rules_seen',
  'tour.done',
  'ui.lang',
];

function debounce(fn, ms) {
  let t = null;
  return function () {
    if (t) clearTimeout(t);
    t = setTimeout(() => { t = null; fn(); }, ms);
  };
}

export async function pullFromServer() {
  try {
    const data = await apiGet('prefs.php');
    if (!data || typeof data !== 'object') return;
    for (const k of TRACKED) {
      if (Object.prototype.hasOwnProperty.call(data, k) && typeof data[k] === 'string') {
        localStorage.setItem(k, data[k]);
      }
    }
  } catch (e) {
  }
}

async function pushNow() {
  const data = {};
  for (const k of TRACKED) {
    const v = localStorage.getItem(k);
    if (v !== null) data[k] = v;
  }
  try {
    await apiJson('prefs.php', data, { method: 'PUT', keepalive: true });
  } catch (e) {
  }
}

export const pushToServer = debounce(pushNow, 500);

window.addEventListener('pagehide', () => { pushNow(); });
window.addEventListener('online', () => { pushNow(); });

// these outlive an uninstall (browser storage is per address) and
// a fresh account pushes them straight up to the new server
const ACCOUNT_PREFIXES = ['draft.', 'omega.mods.', 'omega.outfit.'];

export function clearLocal({ keep = [] } = {}) {
  try {
    for (const k of Object.keys(localStorage)) {
      if (keep.includes(k)) continue;
      if (TRACKED.includes(k) || ACCOUNT_PREFIXES.some(p => k.startsWith(p))) localStorage.removeItem(k);
    }
  } catch (e) {}
  try { indexedDB.deleteDatabase('omega-mods'); } catch (e) {}
}
