// the claw machine's physics, headless. her tries only (he just
// drops at the chute), checks she wins sometimes and not always.
// a tuning change that makes the claw useless or a gift fails here
//
// run: node --test .github/scripts/js
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

// the hall wants a real WebGL renderer for its env map, swap it out
const three = new URL('../../../webapp/vendor/three-0.187.0/three.min.js?v=2', import.meta.url).href;
const stub = 'data:text/javascript,' + encodeURIComponent(
  `import { Sprite } from '${three}'; export function hall() {} export const glow = () => new Sprite();`);
register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(spec, ctx, next) {
    return /\\/hall\\.js(\\?|$)/.test(spec) ? { url: ${JSON.stringify(stub)}, shortCircuit: true } : next(spec, ctx);
  }`));

const handlers = {};
globalThis.window = { addEventListener: (k, f) => (handlers[k] ||= []).push(f) };
const el = (label) => ({ label, append() {}, setAttribute() {}, addEventListener() {}, className: '', style: { setProperty() {} }, classList: { contains: () => false } });
// canvas textures paint through this and nobody ever looks at them
const ctx = new Proxy({}, { get: (o, k) => k in o ? o[k] : () => ({ width: 10, addColorStop() {} }), set: (o, k, v) => (o[k] = v, true) });
globalThis.document = { createElement: () => ({ ...el(), getContext: () => ctx }) };
const timers = [];
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = (f) => timers.push(f);

const { THREE, seeded } = await import('../../../webapp/js/trip/three-stage.js');
const Claw = await import('../../../webapp/js/arcade/claw.js');

function game(seed) {
  for (const k in handlers) delete handlers[k];
  let tick = null, over = false;
  const lines = [];
  const s = { camera: new THREE.PerspectiveCamera(), world: new THREE.Group(), run(f) { tick = f; }, pause() {} };
  const o = { her: () => 'Jun', react: (l) => lines.push(l), bump() {}, show() {}, hide() {} };
  Claw.play({
    s, t: (k, f) => f, OOC: '', o, rand: seeded(seed), hud() {}, text: el, view: null, signal: undefined, FALLBACK: {},
    panel: { replaceChildren() {} },
    button: (label) => { if (label === 'Back to the machines') over = true; return el(label); },
  });
  const space = { target: { tagName: 'BODY' }, code: 'Space', repeat: false, preventDefault() {} };
  for (let f = 0; f < 60 * 300 && !over; f++) {
    if (f % 30 === 0) handlers.keydown.forEach(h => h(space));
    tick(1 / 60);
    while (timers.length) timers.shift()();
  }
  return { over, her: lines.filter(l => l.includes('your own try')) };
}

test('she wins some claw tries and loses most', () => {
  let tries = 0, wins = 0, slips = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const g = game(seed * 7919);
    assert.ok(g.over, `seed ${seed} never reached the end screen`);
    tries += g.her.length;
    wins += g.her.filter(l => l.includes('you won a')).length;
    slips += g.her.filter(l => l.includes('dropped it')).length;
  }
  assert.ok(tries >= 30, `only ${tries} tries`);
  assert.ok(wins / tries > 0.1 && wins / tries < 0.6, `win rate ${wins}/${tries}`);
  assert.ok(slips > 0, 'nothing ever slipped');
  globalThis.setTimeout = realTimeout;
});

test('nobody wins the plushies that tumble into the chute while the pile settles', () => {
  for (let seed = 1; seed <= 60; seed++) {
    let bumps = 0;
    for (const k in handlers) delete handlers[k];
    Claw.play({
      s: { camera: new THREE.PerspectiveCamera(), world: new THREE.Group(), run() {}, pause() {} },
      t: (k, f) => f, OOC: '', o: { her: () => 'Jun', react() {}, bump: () => bumps++, show() {}, hide() {} },
      rand: seeded(seed), hud() {}, text: el, button: el, view: null, signal: undefined, FALLBACK: {}, panel: { replaceChildren() {} },
    });
    assert.equal(bumps, 0, `seed ${seed} handed out a prize before the first try`);
  }
});
