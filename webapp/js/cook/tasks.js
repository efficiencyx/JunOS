// his jobs. each takes press / release / move from mouse, touch
// or Space, and tick() returns a 0-1 score once it's done

import { THREE, mat } from '../trip/three-stage.js?v=5';
import { SPOTS, lathe, pot } from './kitchen.js?v=7';

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const V = (x, y, z) => new THREE.Vector3(x, y, z);

let audio = null;
export function sfx(kind) {
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    audio.resume();
  } catch (e) { return; }
  const now = audio.currentTime;
  const noise = (at, len, freq, vol) => {
    const buf = audio.createBuffer(1, Math.ceil(audio.sampleRate * len), audio.sampleRate);
    buf.getChannelData(0).forEach((_, i, d) => { d[i] = Math.random() * 2 - 1; });
    const src = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain();
    src.buffer = buf;
    f.type = 'bandpass';
    f.frequency.value = freq;
    g.gain.setValueAtTime(vol, now + at);
    g.gain.exponentialRampToValueAtTime(0.001, now + at + len);
    src.connect(f).connect(g).connect(audio.destination);
    src.start(now + at);
  };
  const tone = (at, from, to, len, vol) => {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.setValueAtTime(from, now + at);
    o.frequency.exponentialRampToValueAtTime(to, now + at + len);
    g.gain.setValueAtTime(vol, now + at);
    g.gain.exponentialRampToValueAtTime(0.001, now + at + len);
    o.connect(g).connect(audio.destination);
    o.start(now + at);
    o.stop(now + at + len);
  };
  if (kind === 'chop') { noise(0, 0.05, 1800, 0.5); tone(0, 160, 70, 0.08, 0.3); }
  if (kind === 'tap') noise(0, 0.03, 2600, 0.25);
  if (kind === 'crack') { noise(0, 0.03, 3200, 0.6); noise(0.035, 0.05, 2000, 0.4); }
  if (kind === 'flip') tone(0, 220, 90, 0.18, 0.35);
  if (kind === 'ding') { tone(0, 880, 870, 0.5, 0.12); tone(0.08, 1320, 1310, 0.45, 0.08); }
}

function scrap(world, g) {
  world.remove(g);
  g.traverse((n) => { n.geometry?.dispose(); });
}

const FOODS = {
  onion: { len: 0.15, r: (t) => 0.068 * Math.sqrt(Math.max(0.03, 1 - (2 * t - 1) ** 2)), color: '#ecdab0' },
  carrot: { len: 0.24, r: (t) => 0.028 * (1 - 0.7 * t) + 0.005, color: '#f0821e' },
  strawberry: { len: 0.075, r: (t) => 0.033 * Math.sin(Math.PI * Math.min(0.97, 0.1 + t)), color: '#d8202c' },
  guanciale: { len: 0.2, box: [0.06, 0.035], color: '#d99484' },
  cucumber: { len: 0.22, r: (t) => 0.022 * Math.sqrt(Math.max(0.15, 1 - (2 * t - 1) ** 8)), color: '#4f8a34' },
  cabbage: { len: 0.17, r: (t) => 0.08 * Math.sqrt(Math.max(0.03, 1 - (2 * t - 1) ** 2)), color: '#bcd894' },
  mushroom: { len: 0.075, r: (t) => t < 0.5 ? 0.012 : 0.034 * Math.sqrt(Math.max(0.05, 1 - ((t - 0.5) / 0.5) ** 2)), color: '#d8c0a0' },
  tomato: { len: 0.09, r: (t) => 0.045 * Math.sqrt(Math.max(0.03, 1 - (2 * t - 1) ** 2)), color: '#e0402a' },
  leek: { len: 0.26, r: () => 0.011, color: '#7cb85a' },
  pork: { len: 0.16, box: [0.075, 0.05], color: '#c8806a' },
};

function slice(task, { k, rand, meter }) {
  const f = FOODS[task.food];
  const g = new THREE.Group();
  const flesh = mat(f.color);
  const fat = mat('#f6ece0', {  });
  const step = 1 / (task.cuts + 1);
  const lines = Array.from({ length: task.cuts }, (_, i) => ({ t: (i + 1) * step + (rand() - 0.5) * step * 0.3, cut: false }));
  const bounds = [0, ...lines.map(l => l.t), 1];
  const maxR = f.box ? f.box[1] / 2 : Math.max(...Array.from({ length: 21 }, (_, i) => f.r(i / 20)));
  // lathe pieces sit on their widest point, the thin end would float
  const sink = (t) => f.box ? 0 : f.r(t) - maxR;
  const pieces = bounds.slice(1).map((t1, i) => {
    const t0 = bounds[i];
    const piece = new THREE.Group();
    if (f.box) {
      const body = new THREE.Mesh(new THREE.BoxGeometry((t1 - t0) * f.len - 0.001, f.box[1] * 0.7, f.box[0]), flesh);
      body.position.set((t0 + t1) / 2 * f.len, -f.box[1] * 0.15, 0);
      const rind = new THREE.Mesh(new THREE.BoxGeometry((t1 - t0) * f.len - 0.001, f.box[1] * 0.3, f.box[0]), fat);
      rind.position.set((t0 + t1) / 2 * f.len, f.box[1] * 0.35, 0);
      piece.add(body, rind);
    } else {
      const pts = [[0, t0 * f.len]];
      for (let j = 0; j <= 6; j++) { const t = t0 + (t1 - t0) * j / 6; pts.push([f.r(t), t * f.len]); }
      pts.push([0, t1 * f.len]);
      const geo = lathe(pts, 28);
      geo.rotateZ(-Math.PI / 2);
      piece.add(new THREE.Mesh(geo, flesh));
      piece.position.y = sink((t0 + t1) / 2);
    }
    g.add(piece);
    return piece;
  });
  const dash = new THREE.BoxGeometry(0.0025, 0.0025, 0.008);
  const white = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
  for (const l of lines) {
    l.marks = new THREE.Group();
    const r = f.box ? f.box[0] / 2 : f.r(l.t);
    for (let z = -r; z <= r; z += 0.014) {
      const d = new THREE.Mesh(dash, white);
      d.position.set(l.t * f.len, f.box ? f.box[1] / 2 + 0.002 : Math.sqrt(Math.max(0, r * r - z * z)) + sink(l.t) + 0.003, z);
      l.marks.add(d);
    }
    g.add(l.marks);
  }
  const lift = maxR * 0.9;
  g.position.set(SPOTS.board.x - f.len / 2, SPOTS.board.y + lift, SPOTS.board.z);
  g.scale.y = 0.9;
  k.world.add(g);

  const knife = new THREE.Group();
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.06, 0.2), mat('#d8dbe0', {  }));
  blade.position.y = 0.03;
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.024, 0.1), mat('#2a1a12', {  }));
  grip.position.set(0, 0.045, 0.15);
  knife.add(blade, grip);
  k.world.add(knife);

  let x = f.len / 2, aim = x, swept = 0, steered = -9, chop = 0, time = 0, end = 0;
  const scores = [];
  const top = SPOTS.board.y + lift * 2 + 0.03;
  meter(null);
  return {
    view: 'board',
    move(p) { if (p) { aim = clamp(p.x - g.position.x, -0.02, f.len + 0.02); steered = time; } },
    press(p) {
      if (chop > 0 || end) return;
      this.move(p);
      if (p) x = aim;
      chop = 0.17;
      const open = lines.filter(l => !l.cut);
      const l = open.reduce((a, b) => Math.abs(b.t * f.len - x) < Math.abs(a.t * f.len - x) ? b : a);
      l.cut = true;
      g.remove(l.marks);
      scores.push(clamp(1 - Math.abs(l.t * f.len - x) / (step * f.len * 0.45)));
      const at = lines.indexOf(l) + 1;
      pieces.forEach((pc, i) => { if (i >= at) pc.position.x += 0.008; });
      pieces[at].rotation.x = (rand() - 0.5) * 0.3;
      sfx('chop');
      if (!lines.some(m => !m.cut)) end = time + 0.7;
    },
    release() {},
    tick(dt) {
      time += dt;
      if (time - steered > 1.2) { swept += dt * 1.4; aim = f.len / 2 + Math.sin(swept) * (f.len / 2 + 0.012); }
      x += (aim - x) * (1 - Math.exp(-dt * 18));
      chop = Math.max(0, chop - dt);
      const dip = chop > 0.1 ? (0.17 - chop) / 0.07 : chop / 0.1;
      knife.position.set(g.position.x + x, top - dip * (top - SPOTS.board.y - 0.002), SPOTS.board.z);
      if (end && time >= end) return scores.reduce((a, b) => a + b, 0) / scores.length;
      return null;
    },
    dispose() { scrap(k.world, g); scrap(k.world, knife); },
  };
}

const BAND = { crack: [0.5, 0.75], flip: [0.6, 0.76] };

function crack(task, { k, meter }) {
  const B = SPOTS.bowl;
  const shell = mat('#efe0c6', { side: THREE.DoubleSide });
  const g = new THREE.Group();
  k.world.add(g);
  const scores = [];
  let egg = null, force = 0, state = 'ready', clock = 0, tries = 0, halves = [];
  const fresh = () => {
    egg = new THREE.Mesh(new THREE.SphereGeometry(0.026, 24, 16), shell);
    egg.scale.y = 1.3;
    egg.position.set(B.x + 0.1, 0.17, B.z);
    g.add(egg);
    state = 'ready';
    force = 0;
    tries = 0;
  };
  fresh();
  const [lo, hi] = BAND.crack;

  function open() {
    sfx('crack');
    let score = force >= lo && force <= hi ? 1 : clamp(1 - Math.min(Math.abs(force - lo), Math.abs(force - hi)) / 0.3);
    if (force >= 0.95) {
      score = Math.min(score, 0.2);
      for (let i = 0; i < 4; i++) {
        const bit = new THREE.Mesh(new THREE.TetrahedronGeometry(0.007), shell);
        bit.position.set(B.x + (Math.random() - 0.5) * 0.06, 0.04, B.z + (Math.random() - 0.5) * 0.06);
        g.add(bit);
      }
    }
    scores.push(clamp(score - tries * 0.2));
    g.remove(egg);
    halves = [-1, 1].map((s) => {
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.026, 20, 10, 0, Math.PI * 2, s < 0 ? 0 : Math.PI / 2, Math.PI / 2), shell);
      h.position.copy(egg.position);
      h.scale.y = 1.3;
      h.userData.s = s;
      g.add(h);
      return h;
    });
    const n = scores.length;
    const white = new THREE.Mesh(new THREE.CircleGeometry(0.04, 24), mat('#fbfaf4', { transparent: true, opacity: 0.85 }));
    white.rotation.x = -Math.PI / 2;
    white.position.set(B.x + (n - 1.5) * 0.03, 0.03 + n * 0.001, B.z);
    const yolk = new THREE.Mesh(new THREE.SphereGeometry(0.014, 18, 12), mat('#f6a51a', {  }));
    yolk.scale.y = 0.7;
    yolk.position.set(white.position.x, 0.16, B.z);
    yolk.userData.drop = 0.038 + n * 0.001;
    g.add(white, yolk);
    halves.push(yolk);
    state = 'open';
    clock = 0;
  }

  return {
    view: 'bowl',
    move() {},
    press() { if (state === 'ready') state = 'hold'; },
    release() {
      if (state !== 'hold') return;
      state = 'swing';
      clock = 0;
    },
    tick(dt) {
      clock += dt;
      if (state === 'hold') force = Math.min(1.1, force + dt / 1.1);
      if (state === 'ready' || state === 'hold') {
        egg.position.y = 0.17 + force * 0.07;
        egg.rotation.z = force * 0.6;
      }
      if (state === 'swing') {
        egg.position.y = 0.17 + force * 0.07 - Math.min(1, clock / 0.1) * (0.07 + force * 0.07);
        if (clock >= 0.1) {
          if (force < 0.3) { sfx('tap'); tries++; state = 'ready'; force = 0; }
          else open();
        }
      }
      if (state === 'open') {
        for (const h of halves) {
          if (h.userData.drop) h.position.y = Math.max(h.userData.drop, h.position.y - dt * 0.6);
          else { h.position.x += h.userData.s * dt * 0.08; h.rotation.z += h.userData.s * dt * 3; h.position.y += dt * 0.05; }
        }
        if (clock > 0.7) {
          halves.filter(h => !h.userData.drop).forEach(h => g.remove(h));
          halves = [];
          if (scores.length >= task.eggs) return scores.reduce((a, b) => a + b, 0) / scores.length;
          fresh();
        }
      }
      meter(state === 'open' ? null : force, BAND.crack);
      return null;
    },
    dispose() { scrap(k.world, g); },
  };
}

function pour(task, { k, rand, meter }) {
  const C = SPOTS.cup, J = SPOTS.jug;
  const g = new THREE.Group();
  k.world.add(g);
  const target = 0.5 + rand() * 0.3, H = 0.13, BASE = 0.006;
  const liquidMat = mat(task.liquid, { transparent: true, opacity: 0.92 });
  const geo = new THREE.CylinderGeometry(0.054, 0.054, 1, 28);
  geo.translate(0, 0.5, 0);
  const liquid = new THREE.Mesh(geo, liquidMat);
  liquid.position.set(C.x, BASE, C.z);
  const mark = new THREE.Mesh(new THREE.TorusGeometry(0.061, 0.0018, 4, 48), new THREE.MeshBasicMaterial({ color: '#e0303a', toneMapped: false }));
  mark.rotation.x = Math.PI / 2;
  mark.position.set(C.x, BASE + target * H, C.z);
  const jug = new THREE.Group();
  const body = new THREE.Mesh(lathe([[0, 0], [0.05, 0], [0.056, 0.01], [0.062, 0.1], [0.052, 0.15], [0.047, 0.17]]), mat('#3a6ea8', { side: THREE.DoubleSide }));
  body.position.set(0.05, -0.17, 0);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 8, 16, Math.PI), mat('#3a6ea8', {  }));
  handle.position.set(0.11, -0.08, 0);
  handle.rotation.z = -Math.PI / 2;
  const inJug = new THREE.Mesh(new THREE.CircleGeometry(0.05, 24), liquidMat);
  inJug.rotation.x = -Math.PI / 2;
  inJug.position.set(0.05, -0.03, 0);
  jug.add(body, handle, inJug);
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.007, 1, 10), liquidMat);
  stream.visible = false;
  const spill = new THREE.Mesh(new THREE.CircleGeometry(1, 28), liquidMat);
  spill.rotation.x = -Math.PI / 2;
  spill.position.set(C.x + 0.03, 0.002, C.z + 0.08);
  spill.scale.setScalar(0.0001);
  g.add(liquid, mark, jug, stream, spill);

  const rest = V(J.x - 0.05, J.y + 0.17, J.z), over = V(C.x + 0.03, 0.25, C.z);
  let level = 0, lift = 0, holding = false, poured = false;
  return {
    view: 'cup',
    move() {},
    press() { holding = true; },
    release() { holding = false; },
    tick(dt) {
      lift = clamp(lift + (holding ? dt / 0.45 : -dt / 0.3));
      jug.position.lerpVectors(rest, over, Math.min(1, lift * 1.4));
      jug.rotation.z = lift * 1.3;
      const flow = lift > 0.72 ? (lift - 0.72) / 0.28 * 0.4 : 0;
      level += flow * dt;
      if (flow) poured = true;
      liquid.scale.y = Math.min(1, level) * H + 0.0001;
      inJug.visible = level < 0.95;
      stream.visible = flow > 0;
      if (flow) {
        const spout = jug.position, surface = BASE + Math.min(1, level) * H;
        stream.scale.y = Math.max(0.001, spout.y - surface);
        stream.position.set(spout.x, (spout.y + surface) / 2, C.z);
      }
      if (level > 1) spill.scale.setScalar(Math.min(0.09, (level - 1) * 0.5 + 0.02));
      meter(Math.min(level, 1.05), [target - 0.05, target + 0.05]);
      if (poured && lift === 0) return level > 1 ? 0 : clamp(1 - Math.max(0, Math.abs(level - target) - 0.02) / 0.2);
      return null;
    },
    dispose() { scrap(k.world, g); },
  };
}

function stir(task, { k, rand, meter }) {
  const P = SPOTS.pan;
  const g = new THREE.Group();
  g.position.copy(P);
  k.world.add(g);
  const food = new THREE.Color(task.food), burnt = new THREE.Color('#3a2414');
  const look = mat(task.food, {  });
  const bits = [];
  for (let i = 0; i < 18; i++) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.011 + rand() * 0.006, 0), look);
    g.add(m);
    bits.push({ m, r: Math.sqrt(rand()) * 0.11, a: rand() * 6.28, h: rand() * 6 });
  }
  const spatula = new THREE.Group();
  const wood = mat('#b98a56', {  });
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.007, 0.28, 8), wood);
  stick.position.y = 0.14;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.004, 0.035), wood);
  spatula.add(stick, head);
  g.add(spatula);
  k.burner('me', true);

  let heat = 0.45, speed = 0, spin = 0, last = null, swept = 0, time = 0, good = 0, burn = 0, down = false;
  const zone = [0.35, 0.65];
  return {
    view: 'pan',
    move(p) {
      if (!p || !down) return;
      const a = Math.atan2(p.z - P.z, p.x - P.x);
      if (last !== null) swept += Math.atan2(Math.sin(a - last), Math.cos(a - last));
      last = a;
    },
    press(p) {
      if (p) { down = true; last = null; } else speed = Math.min(1.4, speed + 0.3);
    },
    release() { down = false; },
    tick(dt) {
      time += dt;
      if (swept) speed += (Math.min(1.4, Math.abs(swept) / dt / (Math.PI * 2 * 1.2)) - speed) * (1 - Math.exp(-dt * 8));
      else speed *= Math.exp(-dt * 1.6);
      spin += swept || speed * dt * Math.PI * 2 * 1.2;
      swept = 0;
      heat = clamp(heat + (task.cool ? 0.11 : 0.13) * dt - speed * 0.22 * dt);
      if (heat >= zone[0] && heat <= zone[1]) good += dt;
      if (heat > 0.85) burn += dt;
      look.color.copy(food).lerp(burnt, Math.min(0.85, burn / 3));
      for (const b of bits) {
        b.a += speed * dt * Math.PI * 2 * 0.9 * (1.1 - b.r / 0.11 * 0.5);
        b.m.position.set(Math.cos(b.a) * b.r, 0.022 + Math.abs(Math.sin(time * 9 + b.h)) * 0.004 * (heat + 0.3), Math.sin(b.a) * b.r);
      }
      spatula.position.set(Math.cos(spin) * 0.07, 0.016, Math.sin(spin) * 0.07);
      spatula.rotation.set(0, -spin, -0.45);
      if (Math.random() < dt * heat * 14) k.puff(V(P.x, 0.08, P.z), 0.15, heat > 0.85 ? '#5a5048' : '#ffffff');
      meter(heat, zone, time / task.secs);
      if (time < task.secs) return null;
      k.burner('me', false);
      return clamp(good / task.secs * 1.08);
    },
    dispose() { k.burner('me', false); scrap(k.world, g); },
  };
}

const FLIPS = { omelette: [0.105, 0.014, 0.65], pancake: [0.085, 0.014, 1], crepe: [0.13, 0.005, 1], patty: [0.06, 0.022, 1], okonomiyaki: [0.12, 0.024, 1] };

function flip(task, { k, rand, meter }) {
  const P = SPOTS.pan;
  const g = new THREE.Group();
  g.position.copy(P);
  k.world.add(g);
  const raw = new THREE.Color(task.food), gold = new THREE.Color(task.brown || '#d48a34'), black = new THREE.Color('#3a2010');
  const [r, h, squash] = FLIPS[task.shape];
  let disc = null, d = 0, rate = 0, air = -1, scores = [], time = 0, wait = 0;
  const fresh = () => {
    disc = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 36), mat(task.food, {  }));
    disc.scale.z = squash;
    disc.position.y = 0.02;
    g.add(disc);
    d = 0;
    rate = 1 / (3.4 + rand() * 1.4);
  };
  fresh();
  k.burner('me', true);
  const doneness = (x) => x < 0.68 ? raw.clone().lerp(gold, x / 0.68) : gold.clone().lerp(black, Math.min(1, (x - 0.68) / 0.57));
  const toss = (score) => {
    scores.push(score);
    air = 0;
    sfx('flip');
  };
  return {
    view: 'pan',
    move() {},
    press() { if (air < 0 && !wait) toss(clamp(1 - Math.max(0, Math.abs(d - 0.68) - 0.05) / 0.27)); },
    release() {},
    tick(dt) {
      time += dt;
      if (air >= 0) {
        air += dt / 0.55;
        disc.position.y = 0.02 + Math.sin(Math.min(1, air) * Math.PI) * 0.16;
        disc.rotation.x = Math.min(1, air) * Math.PI;
        if (air >= 1) {
          air = -1;
          wait = 0.6;
          for (let i = 0; i < 6; i++) k.puff(V(P.x, 0.05, P.z), 0.16);
        }
      } else if (wait) {
        wait = Math.max(0, wait - dt);
        if (!wait) {
          if (scores.length >= task.flips) { k.burner('me', false); return scores.reduce((a, b) => a + b, 0) / scores.length; }
          g.remove(disc);
          fresh();
        }
      } else {
        d += rate * dt;
        disc.material.color.copy(doneness(d));
        if (Math.random() < dt * 3) k.puff(V(P.x, 0.05, P.z), 0.14);
        if (d >= 1.25) toss(0);
      }
      meter(air < 0 && !wait ? Math.min(d, 1.05) : null, BAND.flip);
      return null;
    },
    dispose() { k.burner('me', false); scrap(k.world, g); },
  };
}

const PATHS = {
  heart: (u) => {
    const a = u * Math.PI * 2;
    return [16 * Math.sin(a) ** 3 / 17, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 17 + 0.15];
  },
  spiral: (u) => { const a = u * Math.PI * 6, r = 0.12 + 0.88 * u; return [Math.cos(a) * r, Math.sin(a) * r]; },
  zigzag: (u) => { const k = (u * 6) % 1, up = Math.floor(u * 6) % 2; return [-0.9 + 1.8 * u, (up ? 1 - 2 * k : 2 * k - 1) * 0.75]; },
  lattice: (u) => {
    const w = u < 0.5 ? u * 2 : u * 2 - 1, k = (w * 5) % 1, up = Math.floor(w * 5) % 2;
    const a = -0.8 + 1.6 * w, b = (up ? 1 - 2 * k : 2 * k - 1) * 0.8;
    return u < 0.5 ? [a, b] : [b, a];
  },
};

function draw(task, { k, meter }) {
  const at = task.at === 'plate' ? SPOTS.plate : SPOTS.board;
  const dish = task.at === 'plate' ? k.dish?.() : null;
  const holder = dish || new THREE.Group();
  if (!dish) { holder.position.set(at.x, 0, at.z); k.world.add(holder); }
  const g = new THREE.Group();
  holder.add(g);
  const size = task.size;
  if (task.base) {
    const dough = new THREE.Mesh(new THREE.CylinderGeometry(size * 1.15, size * 1.18, 0.012, 48), mat(task.base));
    dough.position.y = at.y + 0.006;
    g.add(dough);
  }
  const N = 140;
  const path = Array.from({ length: N }, (_, i) => {
    const [x, y] = PATHS[task.path](i / (N - 1));
    return V(x * size, 0, -y * size);
  });
  const ray = new THREE.Raycaster(), below = V(0, -1, 0);
  const solid = holder.children.filter(c => c !== g).concat(g.children);
  const floor = (x, z) => {
    ray.set(V(x + holder.position.x, 0.4, z + holder.position.z), below);
    const hit = ray.intersectObjects(solid, true).find(h => !h.object.isLine && h.object.visible);
    return hit ? hit.point.y - holder.position.y + 0.003 : task.y;
  };
  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0022, 6, 4), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), Math.ceil(N / 3));
  const m4 = new THREE.Matrix4();
  path.forEach((p, i) => { p.y = floor(p.x, p.z); if (i % 3 === 0) dots.setMatrixAt(i / 3, m4.makeTranslation(p.x, p.y + 0.002, p.z)); });
  g.add(dots);

  const MAX = 900, tol = Math.max(0.006, size * 0.1);
  const sauce = new THREE.InstancedMesh(new THREE.SphereGeometry(Math.max(0.0035, size * 0.06), 10, 6), mat(task.color, { emissive: task.color, emissiveIntensity: 0.15 }), MAX);
  sauce.count = 0;
  sauce.frustumCulled = false;
  g.add(sauce);
  const bottle = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.1, 16), mat(task.color));
  body.position.y = 0.075;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.025, 12), mat('#f4f1ea'));
  tip.rotation.x = Math.PI;
  tip.position.y = 0.0125;
  bottle.add(body, tip);
  k.world.add(bottle);

  const covered = new Array(N).fill(false);
  const nozzle = V(path[0].x, 0, path[0].z);
  const zone = [0.45, 0.8];
  let mode = null, down = false, flow = 0, u = 0, used = 0, stray = 0, drops = 0, idle = 0, time = 0;
  const budget = 9, ride = 6;
  const coverage = () => covered.filter(Boolean).length / N;
  const local = (p) => V(p.x - holder.position.x, 0, p.z - holder.position.z);
  return {
    view: task.at === 'plate' ? 'plate' : 'board',
    surface: task.y,
    move(p) { if (p && mode === 'hand') nozzle.copy(local(p)); },
    press(p) {
      down = true;
      mode ||= p ? 'hand' : 'ride';
      if (p && mode === 'hand') nozzle.copy(local(p));
    },
    release() { down = false; },
    tick(dt) {
      time += dt;
      // Space rides the path on its own, the skill is the squeeze
      if (mode === 'ride') {
        u = Math.min(1, u + dt / ride);
        flow = clamp(flow + (down ? dt * 0.9 : -dt * 1.2), 0, 1.05);
        const i = u * (N - 1), a = path[Math.floor(i)], b = path[Math.min(N - 1, Math.floor(i) + 1)];
        nozzle.lerpVectors(a, b, i % 1);
      } else flow = down ? 0.6 : 0;
      const y = floor(nozzle.x, nozzle.z);
      bottle.position.set(nozzle.x + holder.position.x, y + holder.position.y + 0.03 + (flow ? 0 : 0.03), nozzle.z + holder.position.z);
      if (flow > 0.15 && used < budget) {
        used += dt;
        idle = 0;
        if (sauce.count < MAX) {
          const w = 0.5 + flow;
          sauce.setMatrixAt(sauce.count++, m4.makeScale(w, 0.45, w).setPosition(nozzle.x, y, nozzle.z));
          sauce.instanceMatrix.needsUpdate = true;
        }
        let near = Infinity;
        const neat = flow >= zone[0] && flow <= zone[1];
        path.forEach((p, i) => {
          const d = Math.hypot(p.x - nozzle.x, p.z - nozzle.z);
          near = Math.min(near, d);
          if (d < tol && neat) covered[i] = true;
        });
        drops++;
        if (near > tol * 1.6 || flow > zone[1]) stray++;
      } else if (!down) idle += dt;
      const c = coverage();
      if (mode === 'ride') meter(flow, zone, u);
      else meter(Math.min(1.05, c), [0.9, 1.05], used / budget);
      const done = mode === 'ride' ? u >= 1 : used >= budget || (c >= 0.97 && !down) || (c >= 0.5 && idle > 3) || time > 40;
      if (!done) return null;
      return clamp(c * 1.04 - (drops ? stray / drops : 0) * 0.6);
    },
    dispose() {
      scrap(k.world, bottle);
      g.remove(dots);
      if (!dish) scrap(k.world, holder);
    },
  };
}

function roll(task, { k, rand, meter }) {
  const B = SPOTS.board, target = task.size, S = 24;
  const g = new THREE.Group();
  g.position.set(B.x, B.y, B.z);
  k.world.add(g);
  const R = Array.from({ length: S }, () => target * 0.45 * (0.9 + rand() * 0.2));
  const volume = Math.PI * (target * 0.45) ** 2 * 0.03;
  const geo = new THREE.CylinderGeometry(1, 1, 1, S * 3, 1);
  const base = geo.attributes.position.array.slice();
  const dough = new THREE.Mesh(geo, mat(task.color));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(target, 0.0016, 4, 72), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.004;
  g.add(dough, ring);
  const pin = new THREE.Group();
  const wood = mat('#c89a64');
  const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.34, 18), wood);
  roller.rotation.z = Math.PI / 2;
  pin.add(roller);
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.08, 10), wood);
    h.rotation.z = Math.PI / 2;
    h.position.x = s * 0.21;
    pin.add(h);
  }
  g.add(pin);
  const radius = (a) => {
    const f = ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) / (2 * Math.PI) * S;
    const i = Math.floor(f) % S;
    return R[i] + (R[(i + 1) % S] - R[i]) * (f % 1);
  };
  const mean = () => R.reduce((a, b) => a + b, 0) / S;
  const stroke = (a, amount) => {
    for (let i = 0; i < S; i++) R[i] += amount * Math.cos(i / S * Math.PI * 2 - a) ** 2;
  };
  const reshape = () => {
    const p = geo.attributes.position, h = volume / R.reduce((a, r) => a + Math.PI * r * r / S, 0);
    for (let i = 0; i < p.count; i++) {
      const x = base[i * 3], y = base[i * 3 + 1], z = base[i * 3 + 2];
      const r = Math.hypot(x, z) > 0.01 ? radius(Math.atan2(-z, x)) : 0;
      p.setXYZ(i, x * r, (y + 0.5) * h, z * r);
    }
    p.needsUpdate = true;
    geo.computeVertexNormals();
    return h;
  };
  let spin = rand() * 3, last = null, down = false, push = 0, time = 0, end = 0;
  const along = () => spin + Math.PI / 2;
  const finish = () => clamp(1 - Math.max(0, (Math.max(...R) - Math.min(...R)) / target - 0.06) / 0.4) * (time > 30 ? clamp(mean() / target) : 1);
  reshape();
  return {
    view: 'board',
    move(p) {
      if (!p || !down) return;
      const q = V(p.x - g.position.x, 0, p.z - g.position.z);
      if (last) {
        const d = Math.hypot(q.x - last.x, q.z - last.z);
        if (d > 0.002) { const a = Math.atan2(-(q.z - last.z), q.x - last.x); stroke(a, d * 0.3); spin = a - Math.PI / 2; }
      }
      last = q;
      pin.position.set(q.x, 0, q.z);
    },
    press(p) {
      if (end) return;
      if (p) { down = true; last = null; this.move(p); return; }
      stroke(along(), 0.006);
      push = 1;
    },
    release() { down = false; last = null; },
    tick(dt) {
      time += dt;
      if (!down) spin += dt * 0.9 * (1 + 0.8 * Math.sin(time * 0.7));
      push = Math.max(0, push - dt * 3);
      const h = reshape();
      pin.rotation.y = spin;
      roller.rotation.x += push * dt * 20;
      const off = Math.sin(push * Math.PI) * 0.06;
      if (!down) pin.position.set(Math.cos(along()) * off, 0, -Math.sin(along()) * off);
      pin.position.y = h + 0.024;
      meter(end ? null : clamp(1.05 - (radius(along()) - Math.min(...R)) / target * 4, 0, 1.05), [0.8, 1.05], clamp(mean() / target));
      if (!end && (mean() >= target || time > 30)) end = time + 0.6;
      return end && time >= end ? finish() : null;
    },
    dispose() { scrap(k.world, g); },
  };
}

const SHAPES = {
  onigiri: { color: '#f8f6f0', r: 0.055, to: (x, y, z) => {
    const a = Math.atan2(y, x) - Math.PI / 2, seg = Math.PI * 2 / 3;
    const tri = Math.cos(Math.PI / 3) / Math.cos(((a % seg) + seg) % seg - Math.PI / 3);
    const r = 0.7 * tri + 0.3 * 0.62;
    return [x * r * 1.3, y * r * 1.3 - 0.3, z * 0.6];
  } },
  patty: { color: '#c4655a', r: 0.05, to: (x, y, z) => [x * 1.55, y * 0.35 - 0.6, z * 1.55] },
  gingerbread: { color: '#b8743a', r: 0.05, to: (x, y, z) => [x * (1.2 + 0.25 * Math.cos(z * 9)), y * 0.22 - 0.75, z * 1.35] },
  gyoza: { color: '#f4e6c4', r: 0.045, to: (x, y, z) => [x * 1.3, Math.max(0, y) * 0.7 * (1 + 0.12 * Math.sin(x * 22)) - 0.7, z * 0.45] },
};

function shape(task, { k, meter }) {
  const B = SPOTS.board, kind = SHAPES[task.food];
  const g = new THREE.Group();
  g.position.set(B.x, B.y, B.z);
  k.world.add(g);
  const geo = new THREE.SphereGeometry(1, 36, 24);
  const p = geo.attributes.position, morph = [];
  for (let i = 0; i < p.count; i++) morph.push(...kind.to(p.getX(i), p.getY(i), p.getZ(i)));
  geo.morphAttributes.position = [new THREE.Float32BufferAttribute(morph, 3)];
  const look = mat(kind.color);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.03, 6, 48), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false, transparent: true }));
  ring.rotation.x = Math.PI / 2;
  g.add(ring);
  const items = [], scores = [];
  const spot = (i) => (i - (task.count - 1) / 2) * 0.15;
  let item = null, presses = 0, beat = 0, squish = 0, time = 0, end = 0;
  const PERIOD = 1.1;
  const fresh = () => {
    item = new THREE.Mesh(geo, look);
    item.scale.setScalar(kind.r);
    item.position.set(spot(items.length), kind.r, 0.02);
    item.morphTargetInfluences = [0];
    g.add(item);
    items.push(item);
    presses = 0;
    beat = 0;
  };
  fresh();
  const hit = (phase) => {
    scores.push(clamp(1 - Math.max(0, Math.abs(phase - 1) - 0.06) / 0.3));
    presses++;
    squish = 1;
    sfx('tap');
    beat = -0.35;
    if (presses < task.presses) return;
    if (task.food === 'onigiri') {
      const nori = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 1.2), mat('#1e2a1e'));
      nori.position.y = -0.55;
      item.add(nori);
    }
    if (items.length >= task.count) end = time + 0.8;
    else item = null;
  };
  return {
    view: 'board',
    move() {},
    press() { if (!end && item && beat > 0) hit(beat / PERIOD); },
    release() {},
    tick(dt) {
      time += dt;
      squish = Math.max(0, squish - dt * 4);
      if (!item && !end) fresh();
      if (item) {
        const shaped = (presses + 1 - squish) / task.presses;
        item.morphTargetInfluences[0] = clamp(Math.min(presses / task.presses, shaped));
        item.scale.set(kind.r * (1 + squish * 0.15), kind.r * (1 - squish * 0.2), kind.r * (1 + squish * 0.15));
      }
      if (!end && item) {
        beat += dt;
        const phase = beat / PERIOD;
        if (phase > 1.4) hit(phase);
        ring.visible = beat > 0;
        ring.position.set(item.position.x, 0.004, item.position.z);
        ring.scale.setScalar(kind.r * 1.7 * Math.max(0.2, 3 - 2 * phase));
        ring.material.opacity = clamp(1.6 - phase);
      } else ring.visible = false;
      meter(end || !item || beat <= 0 ? null : Math.min(1.05, beat / PERIOD), [0.94, 1.05]);
      if (end && time >= end) return scores.reduce((a, b) => a + b, 0) / scores.length;
      return null;
    },
    dispose() { scrap(k.world, g); },
  };
}

const PIECES = {
  shrimp: (m) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.05, 6, 12), m);
    body.rotation.z = Math.PI / 2;
    body.scale.set(1, 1, 0.8);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.026, 6), mat('#e0482a'));
    tail.rotation.z = Math.PI / 2;
    tail.position.x = 0.05;
    g.add(body, tail);
    return g;
  },
  fries: (m) => {
    const g = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.012, 0.012), m);
      f.position.set((i % 3 - 1) * 0.008, Math.floor(i / 3) * 0.012, (i % 3 - 1) * 0.014);
      f.rotation.y = (i - 2.5) * 0.12;
      g.add(f);
    }
    return g;
  },
};

function fry(task, { k, rand, meter }) {
  const P = SPOTS.pan, rack = V(0.64, 0.004, 0.28);
  const g = new THREE.Group();
  k.world.add(g);
  const oil = new THREE.Mesh(new THREE.CircleGeometry(0.15, 40), mat('#e8b040', { transparent: true, opacity: 0.55 }));
  oil.rotation.x = -Math.PI / 2;
  oil.position.set(P.x, 0.034, P.z);
  const towel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.003, 0.1), mat('#f6f2ea'));
  towel.position.copy(rack);
  g.add(oil, towel);
  k.burner('me', true);
  const raw = new THREE.Color(task.food === 'fries' ? '#f2e2a8' : '#f4ead0'), gold = new THREE.Color('#d49434'), black = new THREE.Color('#3a2010');
  const pieces = [];
  let time = 0, drop = 0.2, lifted = 0;
  const color = (x) => x < 0.68 ? raw.clone().lerp(gold, x / 0.68) : gold.clone().lerp(black, Math.min(1, (x - 0.68) / 0.57));
  const lift = (pc, score) => {
    pc.out = true;
    pc.score = score;
    pc.from = pc.g.position.clone();
    pc.to = V(rack.x + (lifted - (task.pieces - 1) / 2) * 0.055, 0.02, rack.z);
    pc.air = 0;
    lifted++;
    sfx('flip');
  };
  const inOil = () => pieces.filter(pc => !pc.out);
  const ripest = () => inOil().reduce((a, b) => (!a || b.d > a.d ? b : a), null);
  const scoreOf = (d) => clamp(1 - Math.max(0, Math.abs(d - 0.68) - 0.05) / 0.27);
  return {
    view: 'fry',
    move() {},
    press(p) {
      let pc = ripest();
      if (p) {
        const near = inOil().map(x => [x, Math.hypot(x.g.position.x - p.x, x.g.position.z - p.z)]).sort((a, b) => a[1] - b[1])[0];
        pc = near && near[1] < 0.07 ? near[0] : null;
      }
      if (pc) lift(pc, scoreOf(pc.d));
    },
    release() {},
    tick(dt) {
      time += dt;
      if (pieces.length < task.pieces && time >= drop) {
        const m = mat(raw.getStyle());
        const pg = PIECES[task.food](m);
        const a = pieces.length / task.pieces * Math.PI * 2 + rand();
        pg.position.set(P.x + Math.cos(a) * 0.075, 0.03, P.z + Math.sin(a) * 0.06);
        pg.rotation.y = rand() * 6;
        g.add(pg);
        pieces.push({ g: pg, m, d: 0, rate: 1 / (3.6 + rand() * 1.8) });
        drop = time + 1.3;
        sfx('tap');
      }
      for (const pc of pieces) {
        if (pc.out) {
          if (pc.air < 1) {
            pc.air = Math.min(1, pc.air + dt / 0.5);
            pc.g.position.lerpVectors(pc.from, pc.to, pc.air);
            pc.g.position.y += Math.sin(pc.air * Math.PI) * 0.1;
          }
          continue;
        }
        pc.d += pc.rate * dt;
        pc.m.color.copy(color(pc.d));
        pc.g.position.y = 0.042 + Math.sin(time * 11 + pc.rate * 40) * 0.002;
        if (Math.random() < dt * 4) k.puff(V(pc.g.position.x, 0.05, pc.g.position.z), 0.05);
        if (pc.d >= 1.25) lift(pc, 0);
      }
      const r = ripest();
      meter(r ? Math.min(1.05, r.d) : null, BAND.flip);
      if (lifted >= task.pieces && pieces.every(pc => pc.air >= 1)) {
        k.burner('me', false);
        return pieces.reduce((a, pc) => a + pc.score, 0) / pieces.length;
      }
      return null;
    },
    dispose() { k.burner('me', false); scrap(k.world, g); },
  };
}

function drain(task, { k, meter }) {
  const C = SPOTS.cup;
  const g = new THREE.Group();
  k.world.add(g);
  const steel = mat('#c9ccd2', { side: THREE.DoubleSide });
  const colander = new THREE.Mesh(lathe([[0, 0.02], [0.05, 0.02], [0.09, 0.05], [0.11, 0.1], [0.115, 0.105]]), steel);
  colander.position.set(C.x, C.y, C.z);
  const feet = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.02, 24, 1, true), steel);
  feet.position.set(C.x, 0.01, C.z);
  const caught = new THREE.Mesh(new THREE.CircleGeometry(0.08, 32), mat(task.food));
  caught.rotation.x = -Math.PI / 2;
  caught.visible = false;
  g.add(colander, feet, caught);
  const holder = new THREE.Group();
  const p = pot();
  p.children.filter(c => c.type === 'Group').forEach(c => { c.visible = false; });
  p.scale.setScalar(0.7);
  p.position.set(0.088, -0.105, 0);
  const inside = new THREE.Mesh(new THREE.CircleGeometry(0.12, 32), mat('#d8e4ea', { transparent: true, opacity: 0.85 }));
  inside.rotation.x = -Math.PI / 2;
  p.add(inside);
  holder.add(p);
  holder.position.set(C.x - 0.03, 0.2, C.z);
  g.add(holder);
  const water = mat('#eef4f6', { transparent: true, opacity: 0.85 });
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 1, 12), water);
  stream.visible = false;
  g.add(stream);
  let tilt = 0, holding = false, left = 1, good = 0, total = 0, splash = 0;
  const zone = [0.4, 0.75];
  return {
    view: 'drain',
    move() {},
    press() { holding = true; },
    release() { holding = false; },
    tick(dt) {
      tilt = clamp(tilt + (holding && left > 0 ? dt * 0.55 : -dt * 0.8));
      holder.rotation.z = tilt * 1.9;
      const flow = left > 0 ? Math.max(0, tilt - 0.3) / 0.55 : 0;
      if (flow > 0) {
        total += dt;
        if (flow >= zone[0] && flow <= zone[1]) good += dt;
        if (flow > 0.9) { splash += dt; k.puff(V(C.x, 0.1, C.z + 0.05), 0.18); }
        left = Math.max(0, left - flow * 0.2 * dt);
        if (Math.random() < dt * 6) k.puff(V(C.x, 0.14, C.z), 0.1);
      }
      inside.position.y = 0.02 + left * 0.1;
      inside.visible = left > 0;
      caught.visible = left < 0.98;
      caught.position.set(C.x, 0.04 + (1 - left) * 0.04, C.z);
      const lip = holder.position;
      stream.visible = flow > 0;
      if (flow > 0) {
        stream.scale.set(0.5 + flow, Math.max(0.01, lip.y - 0.06), 0.5 + flow);
        stream.position.set(lip.x, (lip.y + 0.06) / 2, C.z);
      }
      meter(left > 0 ? Math.min(1.05, flow) : null, zone, 1 - left);
      if (left > 0 || tilt > 0) return null;
      return clamp(good / Math.max(total, 0.001) * 1.1 - splash * 0.15);
    },
    dispose() { scrap(k.world, g); },
  };
}

const KINDS = { slice, crack, pour, stir, flip, draw, roll, shape, fry, drain };
export const begin = (task, ctx) => KINDS[task.kind](task, ctx);
