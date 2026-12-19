// every recipe cooks through without a deadlock, and both of them
// get to wait on the other at least once across the menu
//
// run: node --test .github/scripts/js
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { RECIPES: MENU, MINE, HERS, ASKS, LEVELS, kitchen, grade, seasonal } = await import('../../../webapp/js/cook/recipes.js');
const xmas = await import('../../../webapp/js/holiday/xmas.js');
const RECIPES = [...MENU, ...seasonal(xmas.recipes)];

test('recipes finish, and the waiting goes both ways', () => {
  let heWaited = false, sheWaited = false;
  for (const r of RECIPES) {
    assert.ok(LEVELS[r.level], `${r.key}: no level`);
    for (const a of r.asks) assert.ok(ASKS[a], `${r.key}: unknown ask ${a}`);
    for (const [id, ...needs] of [...r.me, ...r.her]) {
      assert.ok(MINE[id] || HERS[id], `${r.key}: unknown task ${id}`);
      for (const n of needs) assert.ok([...r.me, ...r.her].some(([x]) => x === n), `${r.key}: ${id} needs ${n}, not in the recipe`);
    }
    const k = kitchen(r);
    let clock = 0, busy = 0;
    while (!k.over() && clock < 600) {
      const m = k.mine();
      if (m && k.ready(m)) { if ((busy += 0.1) >= 6) { k.finish(); busy = 0; } }
      else if (m) heWaited ||= !!k.waitingOn();
      sheWaited ||= !!k.blocking();
      k.tick(0.1);
      clock += 0.1;
    }
    assert.ok(k.over(), `${r.key} deadlocked at ${clock.toFixed(1)}s`);
  }
  assert.ok(heWaited, 'he never waits on her');
  assert.ok(sheWaited, 'she never waits on him');
});

test('grades', () => {
  assert.equal(grade([1, 1, 0.9, 0.95]), 'S');
  assert.equal(grade([0.8, 0.8]), 'A');
  assert.equal(grade([0.1, 0.2]), 'D');
  assert.equal(grade([]), 'D');
});

const { THREE, seeded } = await import('../../../webapp/js/trip/three-stage.js');
const { begin } = await import('../../../webapp/js/cook/tasks.js');

// sloppy: mashes Space. careful: watches the meter like a person would
function play(task, careful) {
  const k = { world: new THREE.Group(), burner() {}, puff() {}, focus() {}, dish: () => null };
  let v = null, band = null;
  const job = begin(task, { k, rand: seeded(7), meter: (x, b) => { v = x; band = b; }, sfx() {} });
  let held = false;
  for (let f = 0; f < 60 * 60; f++) {
    const t = f / 60;
    const mid = band && (band[0] + band[1]) / 2;
    if (task.kind === 'slice') { if (f % (careful ? 9 : 20) === 0) job.press(null); }
    else if (task.kind === 'roll') { if (careful ? v !== null && v >= 0.9 && f % 6 === 0 : f % 20 === 0) job.press(null); }
    else if (task.kind === 'shape') { if (careful ? v !== null && v >= 0.97 : f % 45 === 0) job.press(null); }
    else if (task.kind === 'fry') { if (careful ? v !== null && v >= band[0] + 0.03 : f % 90 === 0) job.press(null); }
    else if (task.kind === 'drain' || task.kind === 'draw') {
      if (careful ? v === null || v < mid : f % 120 < 90) { if (!held) { job.press(null); held = true; } }
      else if (held) { job.release(null); held = false; }
    }
    else if (task.kind === 'stir') { if (careful ? v !== null && v > (band[0] + band[1]) / 2 && f % 6 === 0 : f % 40 === 0) job.press(null); }
    else if (task.kind === 'flip') { if (careful ? v !== null && v >= band[0] + 0.03 : t % 2 < 1 / 60) job.press(null); }
    else if (!held && (careful ? v === 0 : f % 60 === 0)) { job.press(null); held = true; }
    else if (held && (careful ? v !== null && v >= (task.kind === 'pour' ? band[0] + 0.02 : (band[0] + band[1]) / 2) : f % 60 === 20)) { job.release(null); held = false; }
    const score = job.tick(1 / 60);
    if (score !== null) { job.dispose(); return score; }
  }
  return null;
}

test('every task of his ends with a score, and playing it well scores well', () => {
  for (const [id, task] of Object.entries(MINE)) {
    const sloppy = play(task, false), careful = play(task, true);
    assert.ok(sloppy !== null && sloppy >= 0 && sloppy <= 1, `${id}: sloppy got ${sloppy}`);
    assert.ok(careful !== null && careful >= 0 && careful <= 1, `${id}: careful got ${careful}`);
    if (task.kind !== 'slice') assert.ok(careful >= 0.8, `${id}: careful play only scored ${careful.toFixed(2)}`);
    if (task.kind !== 'slice') assert.ok(careful > sloppy, `${id}: mashing scored ${sloppy.toFixed(2)}, careful ${careful.toFixed(2)}`);
  }
});
