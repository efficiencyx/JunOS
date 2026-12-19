// the slopes. three runs down a mountain full of trees, rocks and
// fences, side by side with her. whoever gets further before
// wiping out takes the run, flags and landed tricks are a bonus

import { t } from './core/i18n.js?v=3';
import * as Outing from './trip/outing.js?v=7';
import { stage, seeded } from './trip/three-stage.js?v=5';
import { mountain } from './ski/scenery.js?v=21';
import { course } from './ski/run.js?v=20';
import { load as loadModels } from './ski/models.js?v=21';

const { OOC } = Outing;
const RUNS = 3;

async function main() {
  const view = document.getElementById('view');
  const panel = document.getElementById('panel');
  const hudRun = document.getElementById('hudRun');
  const hudDist = document.getElementById('hudDist');
  const results = [];
  const input = { left: false, right: false, up: false, down: false };

  const FALLBACK = {
    arrive: t('jun.ski.arrive', "Three runs. Loser buys the hot chocolate. That's going to be you."),
    talk: t('jun.ski.talk', "Can't hear you over the wind. What?"),
    run: t('jun.ski.run', "Ha. Again. I'm just warming up."),
    leave: t('jun.ski.leave', "My legs are dead. Hot chocolate. Now."),
  };
  const won = () => results.filter(r => r.me > r.her).length;
  const sofar = () => results.map(r => `Anon ${r.me} m vs you ${r.her} m`).join(', ') || 'none yet';

  const models = loadModels();
  const o = await Outing.open({
    where: 'ski',
    walking: t('ski.walking', 'Taking the lift up'),
    arrived: t('ski.arrived', 'Top of the run'),
    talkNote: () => `${OOC}on the ski slopes with Anon, racing down side by side, best of ${RUNS}, whoever gets further before wiping out wins the run, flags and landed jump tricks add metres. Runs so far: ${sofar()}. Answer him out loud, in character, one to three lines. No narration.)`,
    fallback: FALLBACK,
  });
  if (!o) return;
  const s = stage(view, { key: '#fff1dc', sky: '#dfe9f5' });
  const rand = seeded(Number(o.trip?.since) || Date.now());

  const text = (str, cls) => Object.assign(document.createElement('p'), { textContent: str, className: cls || '' });
  function button(label, fn, cls) {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: label, className: cls || 'pick' });
    b.addEventListener('click', fn);
    return b;
  }
  const metres = (m) => `${m} m`;
  const versus = (me, her) => t('ski.result', 'You {me} · {name} {her}', { me: metres(me), her: metres(her), name: o.her() });

  // she stops paying attention around here. near his last run, so
  // it stays a race
  const target = () => {
    const last = results[results.length - 1];
    return last ? Math.max(220, Math.min(2600, last.me * (0.7 + rand() * 0.45))) : 350 + rand() * 400;
  };

  // his first trip snowplows, by about the fourth he skis parallel
  const skill = () => Math.min(1, Math.max(0, ((Number(o.trip?.ski_trips) || 0) * RUNS + results.length - 3) / 9));

  const trickName = (spins, flips) => [
    flips && (Math.abs(flips) > 1 ? Math.abs(flips) + 'x ' : '') + (flips > 0 ? t('ski.frontflip', 'Front flip') : t('ski.backflip', 'Backflip')),
    spins && spins * 360,
  ].filter(Boolean).join(' ');

  let run = null;
  function setup() {
    s.clear();
    const fx = mountain(s, rand);
    let first = true, bragged = false;
    run = course(s, {
      rand, fx, input, target: target(), skill: skill(), tag: fx.text(o.her(), '#ffd1ea', 0.8),
      on(kind, a, b, x, y) {
        if (kind === 'count') panel.replaceChildren(text(a ? String(a) : t('ski.go', 'Go'), 'big'));
        if (kind === 'count' && !a) setTimeout(() => panel.replaceChildren(), 600);
        if (kind === 'dist') hudDist.textContent = versus(a, b);
        if (kind === 'trick' && a === 'me') {
          const name = trickName(x, y);
          const line = text(t('ski.trick', '{trick} +{m}', { trick: name, m: metres(b) }), 'big');
          panel.replaceChildren(line);
          setTimeout(() => line.isConnected && line.remove(), 1400);
          if (!bragged) {
            bragged = true;
            o.react(`${OOC}skiing with Anon, run ${results.length + 1} of ${RUNS}: he just landed a ${name} off a jump. One short line out loud, in character. No narration.)`, FALLBACK.run);
          }
        }
        if (kind !== 'crash') return;
        if (a === 'me') panel.replaceChildren(text(t('ski.down', 'You went down at {m}', { m: metres(b) })), button(t('ski.skip', 'Skip ahead'), () => run.skip()));
        if (!first) return;
        first = false;
        o.react(`${OOC}skiing with Anon, run ${results.length + 1} of ${RUNS}: ${a === 'me' ? `Anon just wiped out at ${b} m and you're still going` : `you just wiped out at ${b} m and Anon is still going`}. One short line out loud, in character. No narration.)`, FALLBACK.run);
      },
    });
  }

  async function go() {
    hudRun.textContent = t('ski.runOf', 'Run {n} of {total}', { n: results.length + 1, total: RUNS });
    panel.replaceChildren();
    o.hide();
    s.resume();
    run.start();
    const r = await run.done;
    o.show();
    s.pause();
    results.push(r);
    if (r.me > r.her) o.bump('ski_wins');
    const mine = won(), hers = results.length - mine;
    const over = results.length >= RUNS || mine > RUNS / 2 || hers > RUNS / 2;
    o.react(`${OOC}ski race, run ${results.length} of ${RUNS}: Anon made it ${r.me} m, you made it ${r.her} m. ${r.me > r.her ? 'Anon beat you' : 'You beat Anon'}. Runs won: Anon ${mine}, you ${hers}.${over ? ' That was the last run.' : ''} One short line out loud, in character. No narration.)`, FALLBACK.run);
    const line = text(versus(r.me, r.her), 'big');
    if (!over) return panel.replaceChildren(line, button(t('ski.next', 'Next run'), () => { setup(); go(); }, 'go'));
    const best = { me: Math.max(...results.map(x => x.me)), her: Math.max(...results.map(x => x.her)) };
    hudRun.textContent = mine > hers ? t('ski.youWin', 'You win {a} to {b}', { a: mine, b: hers }) : t('ski.sheWins', '{name} wins {a} to {b}', { name: o.her(), a: hers, b: mine });
    panel.replaceChildren(line, button(t('ski.leave', 'Hot chocolate'), (e) => {
      e.target.disabled = true;
      o.home({ best, runs: { me: mine, her: hers } }, `${OOC}done skiing, Anon won ${mine} run${mine === 1 ? '' : 's'} and you won ${hers}, the two of you head to the chalet for hot chocolate and then home. Say one or two lines out loud, in character. No narration.)`);
    }, 'go'));
  }

  const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down' };
  window.addEventListener('keydown', (e) => {
    if (!KEYS[e.code] || e.target.tagName === 'INPUT') return;
    e.preventDefault();
    input[KEYS[e.code]] = true;
  });
  window.addEventListener('keyup', (e) => { if (KEYS[e.code]) input[KEYS[e.code]] = false; });
  // a finger on each half steers that way, two at once tucks (a backflip in the air)
  const touches = new Map();
  const sync = () => {
    input.left = [...touches.values()].includes('left');
    input.right = [...touches.values()].includes('right');
  };
  view.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const r = view.getBoundingClientRect();
    touches.set(e.pointerId, e.clientX - r.left < r.width / 2 ? 'left' : 'right');
    sync();
  });
  for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, (e) => { touches.delete(e.pointerId); sync(); });

  await models;
  setup();
  s.pause();
  panel.replaceChildren(text(t('ski.how', 'A/D or the arrows to carve, W to tuck, S to dig the edges in and stop. On a phone hold either side of the screen, both at once to tuck. Hard turns scrub speed and ice slides out. Go as far as you can without hitting anything, flags are +15 m. Off a jump, steer to spin and W/S to flip (two fingers on a phone), and land straight: 360 +20 m, flip +30 m.')), button(t('ski.start', 'First run'), go, 'go'));
  o.say(await o.ask(`${OOC}you and Anon are at the top of the ski run, about to race down side by side, best of ${RUNS}. The slope is full of trees, rocks, fences, ice, powder, moguls and jumps to do tricks off, and it gets faster the further you go, whoever gets further before wiping out wins the run. Say one or two lines out loud, in character, trash talk welcome. No narration.)`, FALLBACK.arrive));
}

main();
