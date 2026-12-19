// a ski run headless with him never steering. he should wipe out
// early, she should ski round everything until about her target
//
// run: node --test .github/scripts/js
import { test } from 'node:test';
import assert from 'node:assert/strict';

// the blob shadows paint a canvas nobody ever looks at
const ctx = new Proxy({}, { get: (o, k) => k in o ? o[k] : () => ({ addColorStop() {} }), set: (o, k, v) => (o[k] = v, true) });
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };

const { THREE, seeded } = await import('../../../webapp/js/trip/three-stage.js');
const { course } = await import('../../../webapp/js/ski/run.js');

async function run(seed, target, on) {
  let tick = null, res = null;
  const world = new THREE.Group();
  const s = { camera: new THREE.PerspectiveCamera(), world, run(f) { tick = f; } };
  const c = course(s, { rand: seeded(seed), fx: { slope: world }, target, input: {}, on });
  c.done.then((r) => { res = r; });
  c.start();
  for (let f = 0; f < 60 * 600 && !res; f++) {
    tick(1 / 60);
    if (f % 60 === 0) await null;
  }
  return res;
}

test('he crashes without steering, she skis to about her target', async () => {
  const ratios = [];
  for (let seed = 1; seed <= 10; seed++) {
    const target = 300 + seed * 80;
    const r = await run(seed * 7919, target);
    assert.ok(r, `seed ${seed} never finished`);
    assert.ok(r.me < 400, `seed ${seed}: he went ${r.me} m without steering`);
    ratios.push(r.her / target);
  }
  ratios.sort((a, b) => a - b);
  const median = ratios[5];
  assert.ok(median > 0.85 && median < 1.4, `her distance / target: ${ratios.map(x => x.toFixed(2)).join(' ')}`);
});

test('she hits kickers and lands her tricks', async () => {
  let tricks = 0, points = 0;
  for (let seed = 1; seed <= 6; seed++) {
    await run(seed * 104729, 1500, (kind, who, pts) => {
      if (kind === 'trick' && who === 'her') { tricks++; points += pts; }
    });
  }
  assert.ok(tricks >= 3, `only ${tricks} tricks landed over 6 runs`);
  assert.ok(points >= tricks * 20, `${points} points for ${tricks} tricks`);
});

test('a beginner coasts in a pizza and goes slower, S stops him', async () => {
  const went = (skill, input) => {
    let tick = null;
    const world = new THREE.Group();
    const c = course({ camera: new THREE.PerspectiveCamera(), world, run(f) { tick = f; } }, { rand: seeded(3), fx: { slope: world }, target: 900, input, skill });
    c.start();
    const me = world.children[2];
    for (let f = 0; f < 60 * 9; f++) tick(1 / 60);
    const z = me.position.z;
    tick(1 / 60);
    return (z - me.position.z) * 60;
  };
  const pro = went(1, {}), novice = went(0, {}), plow = went(0, { down: true });
  assert.ok(novice < pro - 1, `coasting: beginner ${novice.toFixed(1)} m/s vs ${pro.toFixed(1)}`);
  assert.ok(plow < 3, `full pizza still at ${plow.toFixed(1)} m/s after 5 s`);
});
