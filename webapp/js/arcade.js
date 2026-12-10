// the arcade. he picks the machine, she plays it too. claw prizes he
// wins are hers, that's the deal, and every result goes in the recap

import { t } from './core/i18n.js?v=3';
import * as Outing from './trip/outing.js?v=4';
import { stage, seeded } from './trip/three-stage.js?v=5';
import { snapshot } from './trip/thumb.js?v=1';
import { hall, load } from './arcade/hall.js?v=6';
import * as Claw from './arcade/claw.js?v=8';
import * as Gallery from './arcade/gallery.js?v=7';

const { OOC } = Outing;
const GAMES = { claw: Claw, gallery: Gallery };
async function main() {
  const view = document.getElementById('view');
  const panel = document.getElementById('panel');
  const hudA = document.getElementById('hudTurn');
  const hudB = document.getElementById('hudScore');
  const games = { claw: { me: [], her: [] }, gallery: { me: 0, her: 0 } };
  const played = [];
  const thumbs = {};

  const FALLBACK = {
    arrive: t('jun.arcade.arrive', "Okay, pick a machine. Whatever it is, I'm winning."),
    talk: t('jun.arcade.talk', "Shh, I'm aiming. What?"),
    mine: t('jun.arcade.mine', "These things are rigged. Everyone knows they're rigged."),
    his: t('jun.arcade.his', "Hey, that one's mine now. Those are the rules."),
    leave: t('jun.arcade.leave', "Okay. Carry my stuff. Gently."),
  };
  const recap = () => played.length ? 'So far: ' + played.join('; ') + '.' : "Nothing played yet, he's picking a machine.";

  const kit = load().catch(() => {});
  const o = await Outing.open({
    where: 'arcade',
    walking: t('arcade.walking', 'Walking to the arcade'),
    arrived: t('arcade.arrived', 'Insert coin'),
    talkNote: () => `${OOC}at the arcade with Anon. ${recap()} Answer him out loud, in character, one to three lines. No narration.)`,
    fallback: FALLBACK,
  });
  if (!o) return;
  const s = stage(view, { key: '#ff4fa3', sky: '#140c24' });
  const rand = seeded(Number(o.trip?.since) || Date.now());

  const text = (str, cls) => Object.assign(document.createElement('p'), { textContent: str, className: cls || '' });
  function button(label, fn, cls) {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: cls || 'pick' });
    if (Array.isArray(label)) b.append(...label); else b.textContent = label;
    if (fn) b.addEventListener('click', fn);
    return b;
  }
  const put = (el, v) => { if (typeof v === 'string') el.textContent = v; else el.replaceChildren(v); };
  const hud = (a = '', b = '') => { put(hudA, a); put(hudB, b); };

  function tally(key) {
    const g = games[key];
    const [me, her] = key === 'claw' ? [g.me.length, g.her.length] : [g.me, g.her];
    return me + her ? t('arcade.score', 'You {me} · {name} {her}', { me, her, name: o.her() }) : '';
  }

  function lobby() {
    s.clear();
    hall(s);
    s.camera.position.set(0, 1.2, 6.5);
    s.camera.lookAt(0, 0.9, -3);
    s.pause();
    o.show();
    hud();
    const el = (tag, className, textContent) => Object.assign(document.createElement(tag), { className, textContent });
    const picks = Object.entries(GAMES).map(([key, G]) => {
      thumbs[key] ||= snapshot(s.renderer, G.preview(seeded(3)));
      const label = [Object.assign(document.createElement('img'), { src: thumbs[key], alt: '' }), el('span', 'name', G.title(t)), el('small', '', G.rule(t))];
      const score = tally(key);
      if (score) label.push(el('small', 'tally', score));
      return button(label, () => play(key), 'pick machine');
    });
    const grid = Object.assign(document.createElement('div'), { className: 'picker' });
    grid.append(...picks);
    panel.replaceChildren(text(t('arcade.pick', 'Pick a machine'), 'big'), grid, button(t('arcade.leave', 'Head out'), leave, 'go'));
  }

  async function play(key) {
    const G = GAMES[key];
    panel.replaceChildren();
    s.clear();
    o.hide();
    o.react(`${OOC}at the arcade, Anon picked the ${G.NAME} and you're about to play it against him. ${recap()} One short line out loud, in character. No narration.)`, FALLBACK.talk);
    const ctl = new AbortController();
    const res = await G.play({ s, o, t, OOC, rand, panel, hud, text, button, view, signal: ctl.signal, FALLBACK });
    ctl.abort();
    if (key === 'claw') {
      games.claw.me.push(...res.me);
      games.claw.her.push(...res.her);
    } else if (res.won !== 'tie') games[key][res.won]++;
    played.push(res.summary);
    const who = { me: 'Anon won that one', her: 'you won that one', tie: 'a tie' }[res.won];
    o.react(`${OOC}at the arcade, ${res.summary}, ${who}. Back at the machines, he's picking what's next. One short line out loud, in character. No narration.)`,
      key === 'claw' && res.me.length ? FALLBACK.his : FALLBACK.mine);
    lobby();
  }

  function leave(e) {
    e.target.disabled = true;
    o.home({ games },
      `${OOC}you and Anon are leaving the arcade. ${recap()} Say one or two lines out loud, in character. No narration.)`);
  }

  await kit;
  lobby();
  o.say(await o.ask(`${OOC}you and Anon just walked into the arcade: a claw machine and a cork gun shooting gallery. He picks, you play against him. Say one or two lines out loud, in character. No narration.)`, FALLBACK.arrive));
}

main();
