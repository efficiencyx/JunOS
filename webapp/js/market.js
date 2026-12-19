import { t } from './core/i18n.js?v=3';
import * as Outing from './trip/outing.js?v=7';
import { stage, seeded } from './trip/three-stage.js?v=5';
import { snapshot } from './trip/thumb.js?v=1';
import { load as loadModels } from './market/kit.js?v=3';
import { square, TREE } from './market/square.js?v=4';
import * as Rink from './market/rink.js?v=9';
import * as Gifts from './market/gifts.js?v=4';

const { OOC } = Outing;
const GAMES = { rink: Rink, gifts: Gifts };

async function main() {
  const view = document.getElementById('view');
  const panel = document.getElementById('panel');
  const hudA = document.getElementById('hudTurn');
  const hudB = document.getElementById('hudScore');
  const skate = { me: 0, her: 0, streak: 0, spins: 0 };
  let gifts = null;
  const played = [];
  const thumbs = {};

  const FALLBACK = {
    arrive: t('jun.market.arrive', "Okay, it's pretty. Don't look at me like that, I'm allowed to think it's pretty."),
    talk: t('jun.market.talk', "Sorry, the music. Say that again?"),
    skate: t('jun.market.skate', "Keep up. And don't grab my arm unless you're actually falling."),
    gift: t('jun.market.gift', "...You picked this. For me. Okay. Give me a second."),
    give: t('jun.market.give', "Here. Don't make a big thing of it."),
    leave: t('jun.market.leave', "My nose is frozen. Walk me home, slowly."),
  };
  const recap = () => played.length ? 'So far: ' + played.join('; ') + '.' : 'Nothing yet, he is deciding between the rink and the gift stalls.';

  const models = loadModels();
  const o = await Outing.open({
    where: 'market',
    walking: t('market.walking', 'Walking to the Christmas market'),
    arrived: t('market.arrived', 'Lights on'),
    talkNote: () => `${OOC}at the Christmas market with Anon, snow coming down, a big lit tree, an ice rink and gift stalls. ${recap()} Answer him out loud, in character, one to three lines. No narration.)`,
    fallback: FALLBACK,
  });
  if (!o) return;
  const s = stage(view, { key: '#ffc98a', sky: '#0c1224' });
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
  const el = (tag, className, textContent) => Object.assign(document.createElement(tag), { className, textContent });

  function tally(key) {
    if (key === 'gifts') return gifts ? t('market.swapped', 'Swapped') : '';
    return skate.me + skate.her ? t('market.score', 'You {me} · {name} {her}', { me: skate.me, her: skate.her, name: o.her() }) : '';
  }

  function lobby() {
    s.clear();
    square(s);
    s.camera.position.set(10.6, 3.6, 9.8);
    s.camera.lookAt(TREE.x, 3.1, TREE.z + 0.8);
    s.pause();
    o.show();
    hud();
    const picks = Object.entries(GAMES).map(([key, G]) => {
      thumbs[key] ||= snapshot(s.renderer, G.preview());
      const label = [Object.assign(document.createElement('img'), { src: thumbs[key], alt: '' }), el('span', 'name', G.title(t)), el('small', '', G.rule(t))];
      const score = tally(key);
      if (score) label.push(el('small', 'tally', score));
      const b = button(label, () => play(key), 'pick machine');
      b.disabled = key === 'gifts' && !!gifts;
      return b;
    });
    const grid = el('div', 'picker');
    grid.append(...picks);
    panel.replaceChildren(text(t('market.pick', 'Where to?'), 'big'), grid, button(t('market.leave', 'Head home'), leave, 'go'));
  }

  async function play(key) {
    const G = GAMES[key];
    panel.replaceChildren();
    s.clear();
    o.hide();
    o.react(`${OOC}at the Christmas market, Anon picked the ${G.NAME}. ${recap()} One short line out loud, in character. No narration.)`, FALLBACK.talk);
    const ctl = new AbortController();
    const res = await G.play({ s, o, t, OOC, rand, panel, hud, text, button, view, signal: ctl.signal, FALLBACK, hint: o.trip?.her_gift_hint || '' });
    ctl.abort();
    if (key === 'rink') {
      skate.me = Math.max(skate.me, res.me);
      skate.her = Math.max(skate.her, res.her);
      skate.streak = Math.max(skate.streak, res.streak);
      skate.spins += res.spins;
      if (res.streak >= 12 && !res.falls) o.bump('market_skate');
      o.react(`${OOC}at the Christmas market, ${res.summary}. Off the ice now, back in the square. One short line out loud, in character. No narration.)`, FALLBACK.skate);
    } else gifts = { given: res.given, received: res.received };
    played.push(res.summary);
    await models;
  lobby();
  }

  function leave(e) {
    e.target.disabled = true;
    o.home({ skate, gifts },
      `${OOC}you and Anon are leaving the Christmas market. ${recap()} Say one or two lines out loud, in character. No narration.)`);
  }

  await models;
  lobby();
  o.say(await o.ask(`${OOC}you and Anon just walked into the Christmas market in the town square: snow, a huge lit tree, stalls selling presents and hot drinks, an ice rink. He gets to pick: skating or the gift stalls, and you two each pick a present for the other. Say one or two lines out loud, in character. No narration.)`, FALLBACK.arrive));
}

main();
