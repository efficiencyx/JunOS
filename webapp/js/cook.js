// cooking at home, side by side. he works his half of the recipe on
// the left of the counter, she works hers at the hob, and some steps
// wait on the other. his scores make the grade, she plates it

import { t } from './core/i18n.js?v=3';
import * as Outing from './trip/outing.js?v=7';
import { stage, seeded, THREE } from './trip/three-stage.js?v=5';
import { snapshot } from './trip/thumb.js?v=1';
import { menuRecipes, ASKS, LEVELS, kitchen as plan, grade } from './cook/recipes.js?v=4';
import { kitchen, dish } from './cook/kitchen.js?v=7';
import { begin, sfx } from './cook/tasks.js?v=7';

const { OOC } = Outing;
const tr = (label) => label(t);
const plain = (label) => label((key, en) => en).toLowerCase();

async function main() {
  const view = document.getElementById('view');
  const panel = document.getElementById('panel');
  const hudStep = document.getElementById('hudStep');
  const hudJudge = document.getElementById('hudJudge');
  const lane = document.getElementById('lane');
  const laneText = document.getElementById('laneText');
  const laneBar = document.getElementById('laneBar');

  const FALLBACK = {
    arrive: t('jun.cook.arrive', "Apron's on. Pick something, I'm not doing the dishes alone after."),
    talk: t('jun.cook.talk', "Hold on, I'm watching the pan. Say that again?"),
    step: t('jun.cook.step', 'Not bad. Keep going.'),
    taste: t('jun.cook.taste', "...Okay. It's good. Don't let it go to your head."),
    leave: t('jun.cook.leave', "You're on dishes. That's how this works."),
    fetch: t('jun.cook.fetch', 'Never mind, I got it myself.'),
  };
  let recipe = null;
  const talkNote = () => recipe
    ? `${OOC}cooking ${recipe.name} with Anon in your kitchen at home, side by side, each of you on your own part. Answer him out loud, in character, one to three lines. No narration.)`
    : `${OOC}in your kitchen at home with Anon, he is picking what you two cook. Answer him out loud, in character, one to three lines. No narration.)`;

  const o = await Outing.open({
    where: 'cook',
    walking: t('cook.walking', 'Heading to the kitchen'),
    arrived: t('cook.arrived', 'Aprons on'),
    talkNote,
    fallback: FALLBACK,
  });
  if (!o) return;
  const s = stage(view, { key: '#ffd9b0', sky: '#1d1612' });
  const rand = seeded(Number(o.trip?.since) || Date.now());
  const k = kitchen(s, rand);

  const text = (str, cls) => Object.assign(document.createElement('p'), { textContent: str, className: cls || '' });
  function button(label, fn, cls) {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: label, className: cls || 'pick' });
    b.addEventListener('click', fn);
    return b;
  }

  const meterEl = Object.assign(document.createElement('div'), { className: 'meter', hidden: true });
  const [zone, needle, clock] = ['zone', 'needle', 'time'].map((c) => meterEl.appendChild(Object.assign(document.createElement('i'), { className: c })));
  const pct = (v) => `${Math.max(0, Math.min(100, v / 1.05 * 100))}%`;
  function meter(v, band, progress) {
    meterEl.hidden = v == null;
    if (v == null) return;
    zone.style.left = pct(band[0]);
    zone.style.width = `calc(${pct(band[1])} - ${pct(band[0])})`;
    needle.style.left = pct(v);
    clock.style.width = `${(progress || 0) * 100}%`;
  }
  const HOW = {
    slice: t('cook.how.slice', 'Click on the dashed lines, or press Space as the knife passes them.'),
    crack: t('cook.how.crack', "Hold, let go in the zone. Too soft won't crack it, too hard gets shell in."),
    pour: t('cook.how.pour', 'Hold to pour, let go at the red line.'),
    stir: t('cook.how.stir', 'Hold and circle the pan, or tap Space. Keep the heat in the zone.'),
    flip: t('cook.how.flip', 'Flip it when it turns golden, click or Space.'),
    draw: t('cook.how.draw', 'Drag along the dotted line. With Space the bottle follows it by itself, keep the squeeze in the zone.'),
    roll: t('cook.how.roll', 'Drag across the dough to roll it out to the ring, or press Space when the needle is in the zone.'),
    shape: t('cook.how.shape', 'Press as the ring closes in, click or Space.'),
    fry: t('cook.how.fry', 'Take each piece out when it turns golden. Click it, or Space for the most cooked one.'),
    drain: t('cook.how.drain', 'Hold to tip the pot. Keep the flow in the zone, too fast and it splashes.'),
  };
  const JUDGE = [[0.9, () => t('cook.perfect', 'Perfect'), 'perfectly'], [0.7, () => t('cook.good', 'Good'), 'well'], [0.4, () => t('cook.ok', 'Okay'), 'just okay'], [0, () => t('cook.miss', 'Miss'), 'badly']];
  const judged = (sc) => JUDGE.find(([min]) => sc >= min);

  let cook = null, active = null, last = null, pause = 0, scores = [], blocked = null, said = '', ended = false, plated = false;
  let asks = [], ask = null, asked = null, sinceAsk = 0;
  const passBtn = button(t('cook.pass', 'Pass it (E)'), () => passIt(), 'pick');
  passBtn.hidden = true;
  lane.append(passBtn);

  function passIt() {
    if (!ask) return;
    k.pass(ask.item);
    sfx('tap');
    scores.push(1);
    ask = null;
    passBtn.hidden = true;
  }

  function askTick(dt, h) {
    sinceAsk += dt;
    if (ask) {
      ask.left -= dt;
      if (ask.left > 0) return true;
      scores.push(0.3);
      h.t = Math.max(0, h.t - 2);
      ask = null;
      passBtn.hidden = true;
      o.react(`${OOC}cooking ${recipe.name} with Anon side by side. You asked him to pass you something and he didn't, so you got it yourself. One short line out loud, in character. No narration.)`, FALLBACK.fetch);
      return false;
    }
    if (h && asks.length && h.id !== 'plate' && h.id !== asked && sinceAsk > 6 && h.t > h.secs * 0.4) {
      ask = { item: asks.shift(), left: 4 };
      asked = h.id;
      sinceAsk = 0;
      passBtn.hidden = false;
      return true;
    }
    return false;
  }

  function show(str, ...rest) {
    if (said === str) return;
    said = str;
    panel.replaceChildren(text(str), ...rest);
  }

  function startTask(m) {
    last?.dispose();
    last = null;
    active = begin(m, { k, rand, meter, sfx });
    k.focus(active.view);
    hudStep.textContent = t('cook.stepOf', 'Step {n} of {total}: {name}', { n: cook.me.indexOf(m) + 1, total: cook.me.length, name: tr(m.label) });
    hudJudge.textContent = '';
    said = '';
    panel.replaceChildren(text(HOW[m.kind]), meterEl);
  }

  function finishTask(m, score) {
    last = active;
    active = null;
    pause = 1;
    meter(null);
    scores.push(score);
    cook.finish();
    const [, word, how] = judged(score);
    hudJudge.textContent = word();
    sfx('ding');
    o.react(`${OOC}cooking ${recipe.name} with Anon side by side, he just did his step "${plain(m.label)}" and did it ${how}. One short line out loud, in character. No narration.)`, FALLBACK.step);
  }

  async function finale() {
    ended = true;
    ask = null;
    passBtn.hidden = true;
    last?.dispose();
    lane.hidden = true;
    k.focus('plate');
    o.show();
    setTimeout(s.pause, 1500);
    const g = grade(scores);
    if (g === 'S') o.bump('cook_perfect');
    hudStep.textContent = tr(recipe.title);
    hudJudge.textContent = '';
    const homeBtn = button(t('cook.done', 'Clean up'), () => {
      homeBtn.disabled = true;
      o.home({ dish: recipe.name, grade: g },
        `${OOC}you and Anon finished eating the ${recipe.name} you cooked together and are cleaning up, the evening goes on at home. Say one line out loud, in character. No narration.)`);
    }, 'go');
    homeBtn.disabled = true;
    panel.replaceChildren(text(t('cook.grade', 'Grade {grade}', { grade: g }), 'big'), homeBtn);
    while (o.busy()) await new Promise(r => setTimeout(r, 200));
    await o.say(await o.ask(`${OOC}the ${recipe.name} you and Anon cooked side by side is plated and you taste it. His part came out a ${g} (S is perfect, D is a mess). React out loud in one or two lines as you eat. No narration.)`, FALLBACK.taste));
    homeBtn.disabled = false;
  }

  function herLane() {
    const h = cook.hers();
    const b = cook.blocking();
    lane.hidden = false;
    const str = ask ? `${o.her()}: ${tr(ASKS[ask.item])}` : h ? `${o.her()}: ${tr(h.label)}` : b ? t('cook.herWaits', '{name} is waiting on you', { name: o.her() }) : `${o.her()}: ${t('cook.herDone', 'done')}`;
    if (laneText.textContent !== str) laneText.textContent = str;
    laneBar.style.width = `${ask ? ask.left / 4 * 100 : h ? h.t / h.secs * 100 : b ? 0 : 100}%`;
    if (b && b.id !== blocked) {
      o.react(`${OOC}cooking ${recipe.name} with Anon side by side. You're done with your part for now and waiting on him to ${plain(b.label)}. One short line out loud, in character, teasing welcome. No narration.)`, FALLBACK.step);
    }
    blocked = b ? b.id : null;
    k.her(h);
    if (h?.id === 'plate' && !plated) { plated = true; k.plate(recipe.key, cook.bare); }
  }

  s.run((dt) => {
    k.tick(dt);
    if (!cook || ended) return;
    cook.tick(askTick(dt, cook.hers()) ? 0 : dt);
    herLane();
    const m = cook.mine();
    if (active) {
      const score = active.tick(dt);
      if (score !== null) finishTask(m, score);
      return;
    }
    if (pause > 0) { pause -= dt; return; }
    if (cook.over()) { finale(); return; }
    if (m && cook.ready(m)) return startTask(m);
    const h = cook.hers();
    if (m) {
      const on = cook.waitingOn();
      k.focus('her');
      show(t('cook.waiting', 'Waiting on {name}: {task}', { name: o.her(), task: on ? tr(on.label) : '' }));
    } else {
      k.focus(h?.id === 'plate' ? 'plate' : 'her');
      show(t('cook.yourDone', "Your part's done. {name} is finishing up.", { name: o.her() }));
    }
  });

  const ray = new THREE.Raycaster();
  const counter = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.03);
  const point = (e) => {
    counter.constant = -(active?.surface ?? 0.03);
    ray.setFromCamera(s.ndc(e), s.camera);
    return ray.ray.intersectPlane(counter, new THREE.Vector3());
  };
  view.addEventListener('pointerdown', (e) => { e.preventDefault(); view.setPointerCapture?.(e.pointerId); active?.press(point(e)); });
  view.addEventListener('pointermove', (e) => active?.move(point(e)));
  for (const ev of ['pointerup', 'pointercancel']) view.addEventListener(ev, (e) => active?.release(point(e)));
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.code === 'KeyE') return passIt();
    if (e.code !== 'Space' || e.target.tagName === 'BUTTON') return;
    e.preventDefault();
    if (!e.repeat) active?.press(null);
  });
  window.addEventListener('keyup', (e) => { if (e.code === 'Space') active?.release(null); });

  function pick(r) {
    recipe = r;
    o.react(`${OOC}in your kitchen, Anon picked ${r.name} for the two of you to cook side by side. React out loud in one line, in character. No narration.)`, FALLBACK.step);
    hudStep.textContent = tr(r.title);
    const p = plan(r);
    const list = (tasks) => tasks.map(x => tr(x.label)).join(', ');
    panel.replaceChildren(
      text(t('cook.split', 'You: {mine}. {name}: {hers}.', { mine: list(p.me), name: o.her(), hers: list(p.her) })),
      button(t('cook.go', 'Start cooking'), () => { cook = p; asks = [...r.asks]; pause = 0.4; o.hide(); s.resume(); }, 'go'),
    );
  }

  const el = (tag, cls, str) => Object.assign(document.createElement(tag), { className: cls, textContent: str || '' });
  const tiles = menuRecipes().map((r) => {
    const b = button('', () => pick(r), 'pick machine dish');
    const img = Object.assign(document.createElement('img'), { alt: '', src: snapshot(s.renderer, { group: dish(r.key, seeded(5)), eye: new THREE.Vector3(0, 0.3, 0.34), look: new THREE.Vector3(0, 0.03, 0) }, [240, 180]) });
    b.append(img, el('span', 'name', tr(r.title)), el('small', '', `${tr(LEVELS[r.level])} · ${t('cook.steps', '{n} steps', { n: r.me.length })}`));
    return b;
  });
  const grid = el('div', 'picker');
  grid.append(...tiles);
  s.pause();
  panel.replaceChildren(text(t('cook.what', 'What are we making?'), 'big'), grid);
  o.say(await o.ask(`${OOC}you and Anon are in your kitchen at home, about to cook together side by side, each doing part of the recipe. He is picking the recipe. Say one or two lines out loud, in character. No narration.)`, FALLBACK.arrive));
}

main();
