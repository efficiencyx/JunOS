// the market headless: a rink session with him steering for every
// lantern beats one where he never touches the keys, and the gift
// stall builds every present and picks his off what you two do
//
// run: node --test .github/scripts/js
import { test } from 'node:test';
import assert from 'node:assert/strict';

const ctx = new Proxy({}, { get: (o, k) => k in o ? o[k] : () => ({ addColorStop() {} }), set: (o, k, v) => (o[k] = v, true) });
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };

const { THREE, seeded } = await import('../../../webapp/js/trip/three-stage.js');
const { figure, skateBlade } = await import('../../../webapp/js/market/kit.js');
const { square } = await import('../../../webapp/js/market/square.js');
const Rink = await import('../../../webapp/js/market/rink.js');
const { session, TIME } = Rink;

async function skate(seed, steer) {
  let tick = null, res = null;
  const s = { camera: new THREE.PerspectiveCamera(), world: new THREE.Group(), run(f) { tick = f; } };
  const input = {};
  const run = session(s, { rand: seeded(seed), input });
  run.done.then((r) => { res = r; });
  run.start();
  for (let f = 0; f < 60 * (TIME + 5) && !res; f++) {
    if (steer) {
      const { theta, me, rings, zones } = run.state();
      const next = rings.find(r => !r.meDone);
      input.steer = next ? Math.max(-1, Math.min(1, (next.lane - me.lane) * 5)) : 0;
      input.spin = zones.some(z => theta >= z.th + 0.1 && theta <= z.th + 0.3) && f % 30 < 2;
    }
    tick(1 / 60);
    if (f % 120 === 0) await null;
  }
  return res;
}

test('steering for the lanterns scores, sitting still does not', async () => {
  for (const seed of [11, 23, 57]) {
    const lazy = await skate(seed, false);
    const keen = await skate(seed, true);
    assert.ok(lazy && keen, `seed ${seed} never finished`);
    assert.ok(keen.me > lazy.me * 3, `seed ${seed}: steering ${keen.me} vs idle ${lazy.me}`);
    assert.ok(keen.streak >= 8, `seed ${seed}: best streak ${keen.streak}`);
    assert.ok(keen.spins >= 1 && keen.falls === 0, `seed ${seed}: ${keen.spins} spins, ${keen.falls} falls`);
    assert.ok(keen.her > 0, 'she scored nothing');
  }
});

const Gifts = await import('../../../webapp/js/market/gifts.js');

test('every present builds, and hers for him follows the hint', () => {
  for (const [kind] of Gifts.FOR_HER) assert.ok(Gifts.build(kind).children.length, kind);
  for (const [kind] of Object.values(Gifts.FOR_HIM)) assert.ok(Gifts.build(kind).children.length, kind);
  assert.equal(Gifts.herPick('ski')[0], 'gloves');
  assert.equal(Gifts.herPick('nonsense')[0], 'scarfHim');
  const box = Gifts.present('#b8202c', '#f0c040');
  box.untie(1);
  box.open(1);
  assert.ok(box.group.children[1].position.y > 0.6, 'lid never came off');
});

test('square, previews, skater rigs and left/right keys align with the camera', () => {
  const s = {
    scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), world: new THREE.Group(),
    hemi: new THREE.HemisphereLight(), sun: new THREE.DirectionalLight(),
    run() {},
  };
  const fx = square(s);
  fx.tick(1 / 60);
  assert.ok(s.world.children.length > 40, 'square did not populate');
  assert.ok(Rink.preview().group.children.length >= 4, 'rink preview missing');
  assert.ok(Gifts.preview().group.children.length >= 3, 'gifts preview missing');
  assert.ok(skateBlade().children.length >= 4, 'skate blade missing');
  const sk = figure('her', { skates: true });
  sk.pose(0.2, 0.15, 0.5, { skate: { stride: 0.7, spin: 0.4, wobble: 0 } });

  let tick = null;
  const input = { right: true };
  const run = session({ camera: new THREE.PerspectiveCamera(), world: new THREE.Group(), run(f) { tick = f; } }, { rand: seeded(7), input });
  const startLane = run.state().me.lane;
  run.start();
  for (let i = 0; i < 20; i++) tick(1 / 60);
  assert.ok(run.state().me.lane < startLane, 'right key should steer inward (screen-right)');
});

test('steering into her bumps off instead of skating through her', () => {
  let tick = null, bumps = 0, minGap = Infinity;
  const input = {};
  const run = session({ camera: new THREE.PerspectiveCamera(), world: new THREE.Group(), run(f) { tick = f; } },
    { rand: seeded(3), input, on: (k) => { if (k === 'bump') bumps++; } });
  run.start();
  const { me, her } = run.state();
  me.lane = -1;
  for (let f = 0; f < 60 * 6; f++) {
    her.goal = 0.35;
    input.left = true;
    tick(1 / 60);
    if (f > 30) minGap = Math.min(minGap, me.mesh.root.position.distanceTo(her.mesh.root.position));
  }
  assert.ok(me.lane < her.lane, 'he went through her');
  assert.ok(minGap > 0.45, `bodies overlapped, gap ${minGap.toFixed(2)}`);
  assert.ok(bumps > 0, 'a full-speed ram never wobbled');
});
