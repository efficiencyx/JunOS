// one run, two skiers, one field. the slope group is tilted SLOPE
// rad and everything on it sits at (x, 0, -d), d is metres downhill

import { THREE, mat, bake, blob, canvasTex, seeded } from '../trip/three-stage.js?v=5';
import { skier, RIDERS } from './skier.js?v=11';

export const SLOPE = 0.24;
export const HALF = 11;
const V0 = 11, VMAX = 30, PUSH = 7;
const LOOK = 2.2;
const GATE_W = 1.3, BONUS = 15;
const KICK = { w: 3.2, len: 4, h: 1.1 }, CLEAR = 60;
const SPIN = Math.PI * 2 / 0.7, FLIP = Math.PI * 2 / 0.9, TURN = Math.PI * 2;
const SPIN_PTS = 20, FLIP_PTS = 30;
// drag k*v^2: standing tops out ~15 m/s, full tuck ~30. slip past
// CARVE rad is a skid and bleeds speed. ABSORB = m/s^2 the knees eat before a bump throws you
const G = 9.81 * Math.cos(SLOPE), PULL = 9.81 * Math.sin(SLOPE);
// a full pizza (snowplow) brakes like this much extra snow friction
const PIZZA = 0.45;
const DRAG = 0.0085, TUCK_DRAG = 0.0021, EDGE = 12, CARVE = 0.25, SKID = 1.4, MAXH = 0.7, ABSORB = 30;
// grip scales the edge (squared, ice washes out) and the turn rate, mu is snow friction
const GROUND = {
  groomed: { grip: 1, mu: 0.05 },
  ice: { grip: 0.45, mu: 0.025 },
  powder: { grip: 0.8, mu: 0.12 },
  moguls: { grip: 0.85, mu: 0.08 },
};
const solid = (o) => o.kind !== 'gate' && o.kind !== 'kicker';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (k) => 1 - Math.exp(-k);
const hash = (x, y, z, k) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + k * 4.581) * 43758.5453; return s - Math.floor(s); };
const at = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
const off = (a) => Math.abs(a - Math.round(a / TURN) * TURN);

function bumps(z, x, d) {
  const taper = Math.min(1, (d - z.d0) / 6, (z.d1 - d) / 6);
  return taper <= 0 ? 0 : 0.45 * taper * (0.5 + 0.5 * Math.sin(x * 1.15 + d * 0.35) * Math.sin(d * 0.8));
}
const height = (z, x, d) => z?.kind === 'moguls' ? bumps(z, x, d) : 0;

export const NATURE = mat('#ffffff', { vertexColors: true });


// jitter keyed on the vertex position, so the seam copies of a vertex
// move together and the cone doesn't crack open
function rough(geo, amt, k) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const j = 1 + (hash(x, y, z, k) - 0.5) * amt;
    p.setXYZ(i, x * j, y + (hash(z, x, y, k) - 0.5) * amt * 0.3, z * j);
  }
  return geo;
}

function pine(k) {
  const parts = [{ geo: new THREE.CylinderGeometry(0.1, 0.15, 0.9, 6), color: '#4a3020', m: at(0, 0.45, 0) }];
  for (let i = 0; i < 4; i++) {
    const r = 1.15 - i * 0.24, h = 1.25 - i * 0.12, y = 0.7 + i * 0.62;
    parts.push({ geo: rough(new THREE.ConeGeometry(r, h, 9, 1, true), 0.35, k + i), color: i % 2 ? '#24553a' : '#1d4630', m: at(0, y + h / 2, 0) });
    parts.push({ geo: rough(new THREE.ConeGeometry(r * 0.58, h * 0.5, 9, 1, true), 0.3, k + i + 9), color: '#f2f6fb', m: at(0, y + h * 0.75 + 0.02, 0) });
  }
  return bake(parts);
}

function rock(k) {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const j = 0.75 + hash(x, y, z, k) * 0.5;
    p.setXYZ(i, x * j * 1.25, Math.max(-0.2, y * j) * 0.75, z * j);
  }
  return bake([{ geo: g, color: (n, y) => n.y > 0.5 ? '#f2f6fb' : y > 0.35 && n.y > 0.15 ? '#cfd8e3' : '#686d77' }]);
}

// a kind is a list of {geo, material} parts. models.js swaps in the
// modelled ones once nature.glb loads, the cones are the fallback
const kinds = (geos) => geos.map((geo) => [{ geo, material: NATURE }]);
export const KIT = { pines: kinds([pine(1), pine(2), pine(3)]), rocks: kinds([rock(1), rock(2)]) };
KIT.forest = KIT.pines;
// models.js puts a glb rider maker here per who, empty = the procedural one
export const RIDER = {};

function kitMesh(parts) {
  if (parts.length === 1) return new THREE.Mesh(parts[0].geo, parts[0].material);
  const g = new THREE.Group();
  for (const p of parts) g.add(new THREE.Mesh(p.geo, p.material));
  return g;
}

const POST = new THREE.CylinderGeometry(0.035, 0.035, 1.15, 6);
const SLAT = new THREE.BoxGeometry(1, 0.13, 0.025);
const POLE = new THREE.CylinderGeometry(0.025, 0.025, 1.7, 6);
const FLAG = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0, -0.45), new THREE.Vector2(0.6, -0.2)]));
const looks = {};
const look = (c, extra) => (looks[c + (extra ? JSON.stringify(extra) : '')] ||= mat(c, extra));

function obstacle(o, rand) {
  if (o.kind === 'tree') {
    const m = kitMesh(KIT.pines[Math.floor(rand() * KIT.pines.length)]);
    m.scale.setScalar(o.s);
    m.rotation.y = rand() * 6.28;
    return m;
  }
  if (o.kind === 'rock') {
    const m = kitMesh(KIT.rocks[Math.floor(rand() * KIT.rocks.length)]);
    m.scale.setScalar(o.s);
    m.rotation.y = rand() * 6.28;
    return m;
  }
  const g = new THREE.Group();
  if (o.kind === 'kicker') {
    const ramp = new THREE.BoxGeometry(KICK.w, KICK.h, KICK.len);
    const p = ramp.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i), p.getZ(i) > 0 ? 0 : p.getY(i) + KICK.h / 2, p.getZ(i) - KICK.len / 2);
    ramp.computeVertexNormals();
    const lip = new THREE.Mesh(SLAT, look('#ff6a1a'));
    lip.scale.x = KICK.w;
    lip.position.set(0, KICK.h, -KICK.len);
    g.add(new THREE.Mesh(ramp, look('#f4f8fd')), lip);
    return g;
  }
  if (o.kind === 'fence') {
    const posts = Math.max(2, Math.round(o.w / 1.6) + 1);
    for (let i = 0; i < posts; i++) {
      const p = new THREE.Mesh(POST, look('#2a2a30'));
      p.position.set(-o.w / 2 + i * o.w / (posts - 1), 0.575, 0);
      g.add(p);
    }
    for (const y of [0.35, 0.68, 1]) {
      const s = new THREE.Mesh(SLAT, look('#ff6a1a', {  }));
      s.scale.x = o.w;
      s.position.y = y;
      g.add(s);
    }
    return g;
  }
  for (const side of [-1, 1]) {
    const p = new THREE.Mesh(POLE, look('#f4f4f6'));
    p.position.set(side * GATE_W, 0.85, 0);
    const f = new THREE.Mesh(FLAG, look(o.red ? '#e0303a' : '#2f6fd0', { side: THREE.DoubleSide }));
    f.position.set(side * GATE_W, 1.68, 0);
    f.scale.x = -side;
    g.add(p, f);
  }
  return g;
}


const ICE = () => canvasTex(128, 128, (g) => {
  g.fillStyle = '#c4dbf0';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#e8f3fc';
  for (let i = 0; i < 14; i++) {
    g.lineWidth = 1 + (i % 3);
    g.beginPath();
    g.moveTo((i * 37) % 128, 0);
    g.lineTo((i * 37 + 40) % 128, 128);
    g.stroke();
  }
}, 4, 12);
let iceTex;

function patch(z) {
  const len = z.d1 - z.d0, w = HALF * 2 + 2;
  const flat = z.kind === 'ice';
  const geo = new THREE.PlaneGeometry(w, len, flat ? 1 : 48, flat ? 1 : Math.ceil(len * 2));
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), d = z.d0 + len / 2 - p.getZ(i);
    const y = z.kind === 'moguls' ? bumps(z, x, d) : z.kind === 'powder' ? hash(x, d, 0, 3) * 0.06 : 0;
    p.setXYZ(i, x, y + 0.015, -d);
  }
  geo.computeVertexNormals();
  const m = z.kind === 'ice' ? mat('#ffffff', { map: iceTex ||= ICE(), polygonOffset: true, polygonOffsetFactor: -1 })
    : mat(z.kind === 'powder' ? '#ffffff' : '#eef3fa', { polygonOffset: true, polygonOffsetFactor: -1 });
  return new THREE.Mesh(geo, m);
}

// two ribbons per skier pressed into the snow, last N samples
function tracks(slope) {
  const N = 140;
  const pts = [];
  const pos = new Float32Array(N * 4 * 3);
  const idx = [];
  for (let s = 0; s < 2; s++) {
    for (let i = 0; i < N - 1; i++) {
      const a = (s * N + i) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#b9c8de', transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  mesh.frustumCulled = false;
  slope.add(mesh);
  return function push(x, d, yaw, y) {
    const last = pts[pts.length - 1];
    if (last && d - last.d < 0.5) return;
    pts.push({ x, d, yaw, y });
    if (pts.length > N) pts.shift();
    for (let s = 0; s < 2; s++) {
      for (let i = 0; i < N; i++) {
        const p = pts[Math.min(i, pts.length - 1)];
        const cx = Math.cos(p.yaw), cz = Math.sin(p.yaw);
        const off = (s ? 0.13 : -0.13);
        for (let e = 0; e < 2; e++) {
          const w = off + (e ? 0.04 : -0.04);
          const v = ((s * N + i) * 2 + e) * 3;
          pos[v] = p.x + cx * w;
          pos[v + 1] = p.y + 0.02;
          pos[v + 2] = -p.d + cz * w;
        }
      }
    }
    geo.attributes.position.needsUpdate = true;
  };
}

function spray(slope, map) {
  const N = 500;
  const pos = new Float32Array(N * 3).fill(-999);
  const vel = new Float32Array(N * 3);
  const life = new Float32Array(N);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.22, map: map || null, color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false }));
  pts.frustumCulled = false;
  slope.add(pts);
  let next = 0;
  return {
    emit(x, y, z, vx, vy, vz, rand) {
      const i = next;
      next = (next + 1) % N;
      pos.set([x, y, z], i * 3);
      vel.set([vx + (rand() - 0.5) * 2, vy * (0.6 + rand() * 0.8), vz + (rand() - 0.5) * 2], i * 3);
      life[i] = 0.5 + rand() * 0.6;
    },
    tick(dt) {
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        const k = i * 3;
        vel[k + 1] -= 7 * dt;
        for (let a = 0; a < 3; a++) { vel[k + a] *= 1 - 1.8 * dt; pos[k + a] += vel[k + a] * dt; }
        if (life[i] <= 0 || pos[k + 1] < 0) { life[i] = 0; pos[k + 1] = -999; }
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}

// obstacle rows get closer the further down you are. each row keeps
// a gap a skier fits through, past that it's on you
function field(rand) {
  let next = 70, n = 0, ground = 0;
  const span = (o) => o.kind === 'tree' ? [o.x - 0.7 * o.s, o.x + 0.7 * o.s] : o.kind === 'rock' ? [o.x - 1.1 * o.s, o.x + 1.1 * o.s] : [o.x - o.w / 2, o.x + o.w / 2];
  const kinds = Object.keys(GROUND);
  const roomy = (row) => {
    let edge = -HALF;
    for (const o of [...row].sort((a, b) => a.x0 - b.x0)) {
      if (o.x0 - edge > 2.2) return true;
      edge = Math.max(edge, o.x1);
    }
    return HALF - edge > 2.2;
  };
  return function fill(to, add, zone) {
    while (ground < to + 60) {
      const len = ground ? 50 + rand() * 60 : 120;
      zone({ kind: ground && rand() < 0.65 ? kinds[1 + Math.floor(rand() * 3)] : 'groomed', d0: ground, d1: ground + len });
      ground += len;
    }
    while (next < to) {
      const d = next;
      if (d > 100 && n % 7 !== 6 && rand() < 0.14) {
        add({ kind: 'kicker', d, x: (rand() * 2 - 1) * (HALF - 3), w: KICK.w, got: {}, deep: 0 });
        next += CLEAR;
        continue;
      }
      if (++n % 7 === 0) add({ kind: 'gate', d, x: (rand() * 2 - 1) * (HALF - 2.5), red: n % 14 === 0, got: {}, x0: 0, x1: 0, deep: 0 });
      else {
        const count = 1 + (rand() < Math.min(0.75, 0.3 + d / 1600)) + (rand() < d / 3000);
        const row = [];
        for (let i = 0; i < count; i++) {
          const k = rand();
          const o = k < 0.55 ? { kind: 'tree', s: 0.8 + rand() * 0.5, deep: 0.5 } : k < 0.8 ? { kind: 'rock', s: 0.45 + rand() * 0.35, deep: 0.6 } : { kind: 'fence', w: 3 + rand() * 2, deep: 0.15 };
          o.d = d + (rand() - 0.5) * 2;
          o.x = (rand() * 2 - 1) * (HALF - 1);
          [o.x0, o.x1] = span(o);
          if (roomy([...row, o])) row.push(o);
        }
        row.forEach(add);
      }
      next += Math.max(6.5, 16 - d * 0.008) * (0.8 + rand() * 0.4);
    }
  };
}

// h is where the skis point, dir where she's actually going, both
// rad off the fall line. returns the slip between them
function glide(r, { want, tuck, brake, pizza = 0 }, g, dt) {
  if (brake) r.h += ((r.h < 0 ? -1.35 : 1.35) - r.h) * ease(dt * 5);
  else if (want) r.h += want * (0.7 + Math.min(1.3, r.v / 10)) * g.grip * (1 - 0.4 * tuck) * (1 - 0.5 * pizza) * dt;
  else r.h *= Math.exp(-1.6 * g.grip * dt);
  // past MAXH only after a hockey stop, ease back instead of snapping
  if (!brake && Math.abs(r.h) > MAXH) r.h -= Math.sign(r.h) * Math.min(Math.abs(r.h) - MAXH, 3 * dt);
  const slip = r.h - r.dir;
  r.dir += slip * ease(dt * EDGE * g.grip * g.grip);
  const drag = DRAG + (TUCK_DRAG - DRAG) * tuck;
  r.v = Math.max(0, r.v + (PULL * Math.cos(r.dir) - (g.mu + PIZZA * pizza) * G - drag * r.v * r.v - SKID * Math.max(0, Math.abs(slip) - CARVE) * r.v) * dt);
  r.vx = r.v * Math.sin(r.dir);
  r.x += r.vx * dt;
  if (Math.abs(r.x) > HALF) {
    r.x = Math.sign(r.x) * HALF;
    r.v *= Math.abs(Math.cos(r.dir));
    r.dir = 0;
  }
  r.prev = r.d;
  r.d += r.v * Math.cos(r.dir) * dt;
  return slip;
}

// she tucks more the further she gets, that's her speed-up with distance
function drive(r, goal) {
  const aim = Math.asin(clamp((goal - r.x) * 1.2 / Math.max(r.v, 4), -0.9, 0.9));
  const want = clamp((aim - r.h) * 3, -1, 1);
  return { want, tuck: Math.abs(want) < 0.4 ? clamp((r.d - 40) / 900, 0, 1) : 0, brake: false };
}

// plays her own steering forward to each obstacle's time, so a
// line that sweeps through a tree on the way over costs the same
// as ending on it
function line(h, goal, ahead, ground) {
  const sim = { x: h.x, d: h.d, v: h.v, h: h.h, dir: h.dir, prev: h.d };
  let t = 0, cost = 0;
  const dt = 1 / 30;
  for (const o of ahead) {
    while (sim.d < o.d && t < LOOK + 1) {
      glide(sim, drive(sim, goal), ground(sim.d), dt);
      t += dt;
    }
    const x = sim.x;
    if (o.kind === 'gate') { if (!o.got.her && Math.abs(x - o.x) < GATE_W - 0.4) cost -= 2; }
    else if (o.kind === 'kicker') { if (!o.got.her && Math.abs(x - o.x) < KICK.w / 2 - 0.4) cost -= 3; }
    else if (x > o.x0 - 0.8 && x < o.x1 + 0.8) cost += 40 * (1 + LOOK - t);
  }
  return cost;
}

// fx is the mountain (slope group, puff texture, text sprites),
// target is where she stops paying attention. input is {left, right}
// skill 0 is his first trip (pizza to coast and to stop), 1 parallel + hockey stop
export function course(s, { rand, fx, target, input, tag, skill = 1, on = () => {} }) {
  const slope = fx.slope;
  // spray and shake get their own stream, so a visual tweak never reshuffles the field
  const dust = seeded(7);
  const cam = s.camera;
  const things = [];
  const fill = field(rand);
  const puffs = spray(slope, fx.puff);
  const floats = [];
  const zones = [];
  const zoneAt = (d) => zones.find(z => d >= z.d0 && d < z.d1);
  const ground = (d) => GROUND[zoneAt(d)?.kind || 'groomed'];
  const zone = (z) => {
    if (z.kind !== 'groomed') { z.mesh = patch(z); slope.add(z.mesh); }
    zones.push(z);
  };
  const add = (o) => {
    o.mesh = obstacle(o, rand);
    o.mesh.position.set(o.x, height(zoneAt(o.d), o.x, o.d), -o.d);
    slope.add(o.mesh);
    things.push(o);
  };
  const floorAt = (x, d) => {
    let y = height(zoneAt(d), x, d);
    for (const o of things) if (o.kind === 'kicker' && d >= o.d && d < o.d + KICK.len && Math.abs(x - o.x) < KICK.w / 2) y += KICK.h * (d - o.d) / KICK.len;
    return y;
  };

  function rider(who, x) {
    const r = { who, x, y: 0, vx: 0, vy: 0, d: 0, prev: 0, v: 0, h: 0, dir: 0, goal: x, lean: 0, tuck: 0, comp: 0, side: 0, plant: 0, planted: -9, pizza: 0, tumble: 0, m: null, air: null, down: 0, bonus: 0, roll: 1, mesh: RIDER[who]?.() || skier(RIDERS[who]), track: tracks(slope) };
    r.mesh.root.position.x = x;
    r.mesh.root.rotation.order = 'YXZ';
    r.shade = blob(0.55);
    r.shade.position.y = 0.02;
    slope.add(r.mesh.root, r.shade);
    return r;
  }
  const me = rider('me', -1.6), her = rider('her', 1.6);
  if (tag) { tag.position.y = 2.1; her.mesh.root.add(tag); }

  let phase = 'idle', count = 0, time = 0, frame = 0, shake = 0, ended = false;
  const camPos = new THREE.Vector3(0, 2.6, -7), camLook = new THREE.Vector3(0, 0.9, 0);
  let finish;
  const done = new Promise((r) => { finish = r; });
  const score = (r) => r.m ?? Math.floor(r.d) + r.bonus;

  function plan(h) {
    const ahead = things.filter(o => o.d > h.d - 0.6 && o.d < h.d + h.v * LOOK).sort((a, b) => a.d - b.d);
    if (h.d > target) {
      const o = ahead.find(o => solid(o) && o.d > h.d + 3);
      if (o) h.goal = o.x;
      return;
    }
    const pref = me.m === null ? clamp(me.x + (me.x > HALF - 4 ? -3 : 3), -HALF + 1, HALF - 1) : h.goal;
    let best = h.goal, low = Infinity;
    for (let x = -HALF + 0.5; x <= HALF - 0.5; x += 0.35) {
      const cost = Math.abs(x - pref) * 0.06 + Math.abs(x - h.goal) * 0.1 + line(h, x, ahead, ground);
      if (cost < low) { low = cost; best = x; }
    }
    h.goal = best;
  }

  function crash(r, o) {
    r.m = score(r);
    r.air = null;
    r.down = 0;
    r.roll = rand() < 0.5 ? -1 : 1;
    r.tumble = Math.floor(r.v / 12);
    if (o) o.shake = 1;
    for (let i = 0; i < 80; i++) puffs.emit(r.x, r.y + 0.3, -r.d, r.vx * 0.3, 3, -r.v * 0.4, dust);
    if (r === focus()) shake = 0.5;
    on('crash', r.who, r.m);
  }

  function float(r, str) {
    if (!fx.text) return;
    const sp = fx.text(str, r === me ? '#ffffff' : '#ffd1ea');
    slope.add(sp);
    floats.push({ sp, r, t: 0 });
  }

  // she picks a trick that fits her airtime, so she always lands it.
  // a bump pop is no trick, the keys keep steering nothing till you land
  function launch(r, vy, o) {
    const y = r.y;
    r.air = { y, vy, spin: 0, flip: 0 };
    if (!o) { r.air.want = { spin: 0, flip: 0 }; r.air.pop = true; return; }
    o.got[r.who] = true;
    if (r !== her) return;
    const t = (vy + Math.sqrt(vy * vy + 2 * G * y)) / G - 0.15;
    const spins = Math.floor(rand() * (Math.floor(t * SPIN / TURN) + 1));
    const flips = Math.floor(rand() * (Math.floor(t * FLIP / TURN) + 1));
    r.air.want = { spin: spins * TURN * (rand() < 0.5 ? -1 : 1), flip: flips * TURN * (rand() < 0.5 ? -1 : 1) };
  }

  // hold to rotate, let go to stop. land within ~40 deg of straight
  function fly(r, dt) {
    const a = r.air;
    let spin, flip;
    if (a.want) {
      spin = Math.abs(a.spin) < Math.abs(a.want.spin) ? Math.sign(a.want.spin) : 0;
      flip = Math.abs(a.flip) < Math.abs(a.want.flip) ? Math.sign(a.want.flip) : 0;
    } else if (input.left && input.right) { spin = 0; flip = -1; }
    else {
      spin = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      flip = (input.up ? 1 : 0) - (input.down ? 1 : 0);
    }
    a.spin += spin * SPIN * dt;
    a.flip += flip * FLIP * dt;
    a.vy -= G * dt;
    a.y += a.vy * dt;
    r.v += (PULL * Math.cos(r.dir) - TUCK_DRAG * r.v * r.v) * dt;
    r.vx = r.v * Math.sin(r.dir);
    r.x = clamp(r.x + r.vx * dt, -HALF, HALF);
    r.prev = r.d;
    r.d += r.v * Math.cos(r.dir) * dt;
    const floor = floorAt(r.x, r.d);
    if (a.y > floor) { r.y = a.y; return; }
    r.y = floor;
    r.vy = 0;
    r.air = null;
    r.comp = Math.min(0.6, r.comp - a.vy * 0.06);
    for (let i = 0; i < 24; i++) puffs.emit(r.x, r.y + 0.1, -r.d, r.vx * 0.3, 2, -r.v * 0.2, dust);
    if (off(a.spin) > 0.7 || off(a.flip) > 0.7) return crash(r, null);
    const spins = Math.round(Math.abs(a.spin) / TURN), flips = Math.round(a.flip / TURN);
    const pts = spins * SPIN_PTS + Math.abs(flips) * FLIP_PTS;
    if (!pts) return;
    r.bonus += pts;
    float(r, '+' + pts);
    on('trick', r.who, pts, spins, flips);
  }

  function move(r, dt) {
    if (r.m !== null) {
      r.down += dt;
      r.v *= Math.exp(-(r.tumble ? 1.4 : 2.6) * dt);
      r.vx *= Math.exp(-3 * dt);
      r.x = clamp(r.x + r.vx * dt, -HALF, HALF);
      r.d += r.v * dt;
      r.y = Math.max(floorAt(r.x, r.d), r.y - 6 * dt);
      if (r.v > 4 && dust() < dt * 20) puffs.emit(r.x, r.y + 0.2, -r.d, r.vx * 0.3, 2, -r.v * 0.3, dust);
      return;
    }
    if (r.air) return fly(r, dt);
    if (!r.v && !r.d) r.v = PUSH;
    const both = input.left && input.right;
    const want = both ? 0 : (input.right ? 1 : 0) - (input.left ? 1 : 0), tuck = input.up || both ? 1 : 0;
    const plow = skill < 0.5;
    const ctl = r === her ? (plan(r), drive(r, r.goal)) : {
      want, tuck,
      brake: !!input.down && !plow,
      pizza: input.down && plow ? 1 : !want && !tuck && !input.down ? 0.25 * (1 - skill) : 0,
    };
    const g = ground(r.d);
    const was = r.dir;
    const slip = glide(r, ctl, g, dt);
    const lean = clamp(0.5 * Math.atan(r.v * (r.dir - was) / dt / 9.81), -0.45, 0.45);
    r.lean += (lean - r.lean) * ease(dt * 4);
    r.tuck += (ctl.tuck - r.tuck) * ease(dt * 4);
    r.brake = ctl.brake;
    r.pizza += ((ctl.pizza || 0) - r.pizza) * ease(dt * 5);
    r.comp *= Math.exp(-5 * dt);
    if (Math.abs(ctl.want) > 0.5 && Math.sign(ctl.want) !== r.side) {
      r.side = Math.sign(ctl.want);
      // tapping left/right is no turn, a plant every tap windmills the poles
      if (r.v > 6 && time - r.planted > 1.2) { r.plant = 0.45; r.planted = time; }
    }
    r.plant = Math.max(0, r.plant - dt);
    const floor = floorAt(r.x, r.d), vy = (floor - r.y) / dt;
    for (const o of things) {
      if (o.kind === 'kicker') {
        const lip = o.d + KICK.len;
        if (!o.got[r.who] && r.prev < lip && r.d >= lip && Math.abs(r.x - o.x) < KICK.w / 2) { launch(r, r.vy, o); return; }
      } else if (o.kind === 'gate') {
        if (!o.got[r.who] && r.prev < o.d && r.d >= o.d && Math.abs(r.x - o.x) < GATE_W) {
          o.got[r.who] = true;
          o.shake = 0.6;
          r.bonus += BONUS;
          float(r, '+' + BONUS);
          on('gate', r.who);
        }
      } else if (r.prev < o.d + o.deep && r.d >= o.d - o.deep && r.x > o.x0 - 0.3 && r.x < o.x1 + 0.3) return crash(r, o);
    }
    if (r.vy - (G + ABSORB) * dt > vy) return launch(r, r.vy, null);
    r.comp = Math.min(0.5, r.comp + Math.max(0, vy - r.vy) * 0.01);
    r.vy = vy;
    r.y = floor;
    const carve = Math.min(1, Math.abs(r.lean) + Math.abs(slip)), deep = g === GROUND.powder;
    if (dust() < (0.4 + carve * 2.6) * (deep ? 2.5 : 1) * Math.min(1, r.v / 10) * dt * 30) {
      const side = slip > 0 ? -1 : 1;
      puffs.emit(r.x + side * 0.2, r.y + 0.08, -r.d + 0.4, side * (1 + carve * 4), (deep ? 2.5 : 1.5) + carve * 2.5, r.v * 0.1, dust);
    }
  }

  const mid = new THREE.Vector3();
  function pose(r) {
    const k = r.mesh;
    k.root.position.set(r.x, r.y, -r.d);
    r.shade.position.set(r.x, (r.air ? floorAt(r.x, r.d) : r.y) + 0.02, -r.d);
    if (r.m === null) {
      // upper body keeps facing the fall line while the skis swing under it
      const more = { twist: r.h * 0.3, plant: r.plant ? { side: r.side, k: 1 - r.plant / 0.45 } : null, spread: 0, pizza: r.air ? 0 : r.pizza, narrow: r.tuck };
      if (r.air && !r.air.pop) {
        // turn round the belly, not the ankles
        k.root.rotation.set(-r.air.flip, -(r.h + r.air.spin), 0);
        mid.set(0, 0.9, 0).applyEuler(k.root.rotation);
        k.root.position.add(new THREE.Vector3(-mid.x, 0.9 - mid.y, -mid.z));
        // tight on the way up, legs out to meet the snow on the way down
        const reach = clamp(-r.air.vy / 6, 0, 1);
        more.spread = 0.3;
        k.pose(0.85 - 0.45 * reach, 0, time, more);
        return;
      }
      const pitch = Math.atan((floorAt(r.x, r.d + 0.6) - floorAt(r.x, r.d - 0.6)) / 1.2);
      k.root.rotation.set(pitch, -r.h, 0);
      const c = phase === 'go' ? 0.3 + 0.6 * r.tuck + 0.15 * r.brake + 0.15 * r.pizza + r.comp : 0.08;
      k.pose(Math.min(1, c), r.lean, time, more);
      if (phase === 'go' && !r.air) r.track(r.x, r.d, r.h, r.y);
      return;
    }
    // fast crashes cartwheel a turn or two before they lie still
    const f = Math.min(1, r.down * 2.5 / (1 + r.tumble));
    k.root.rotation.set(-(1.45 + TURN * r.tumble) * ease(f * 3) / ease(3), k.root.rotation.y, r.roll * 0.7 * f);
    k.root.position.y = r.y + Math.abs(Math.sin(f * Math.PI * (1 + r.tumble))) * (0.35 + 0.15 * r.tumble);
    k.pose(0.9, 0, time);
  }

  // he's watched until he's been down a second and a half, then her
  const focus = () => me.m === null || me.down < 1.6 || her.m !== null ? me : her;

  function camera(dt) {
    const f = focus();
    if (phase === 'idle') {
      // wide and never round to her side, she's not built for close-ups
      const a = Math.PI + Math.sin(time * 0.25) * 0.6;
      camPos.lerp(new THREE.Vector3(Math.sin(a) * 8, 2.6, 1 + Math.cos(a) * 8), ease(dt * 2));
      camLook.lerp(new THREE.Vector3(0, 0.9, 0), ease(dt * 2));
    } else {
      const back = f.m === null ? 0 : Math.min(1, f.down) * 3;
      camPos.lerp(new THREE.Vector3(f.x * 0.75, 2.9 + back * 0.4 + f.y * 0.6, -f.d + 6.8 + back), ease(dt * (phase === 'count' ? 2.2 : 6)));
      camLook.lerp(new THREE.Vector3(f.x * 0.9, 0.7 + f.y * 0.5, -f.d - 9), ease(dt * (phase === 'count' ? 2.2 : 8)));
    }
    shake = Math.max(0, shake - dt);
    const speed = f.m === null && phase === 'go' ? clamp((f.v - V0) / (VMAX - V0), 0, 1) : 0;
    const j = shake * 0.3 + speed * 0.025;
    cam.position.copy(slope.localToWorld(camPos.clone())).add(new THREE.Vector3((dust() - 0.5) * j, (dust() - 0.5) * j, 0));
    cam.lookAt(slope.localToWorld(camLook.clone()));
    const fov = 58 + 14 * speed;
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * ease(dt * 3); cam.updateProjectionMatrix(); }
    return f;
  }

  slope.updateMatrixWorld(true);
  cam.position.copy(slope.localToWorld(camPos.clone()));
  cam.lookAt(slope.localToWorld(camLook.clone()));
  s.run((dt) => {
    time += dt;
    if (phase === 'count') {
      const before = Math.ceil(count);
      count -= dt;
      if (Math.ceil(count) !== before) on('count', Math.max(0, Math.ceil(count)));
      if (count <= 0) phase = 'go';
    }
    if (phase === 'go') {
      move(me, dt);
      move(her, dt);
      if (++frame % 6 === 0) on('dist', score(me), score(her));
    }
    pose(me);
    pose(her);
    const f = camera(dt);
    const alive = [me, her].filter(r => r.m === null || r === f);
    const lo = Math.min(...alive.map(r => r.d)), hi = Math.max(...alive.map(r => r.d));
    fill(hi + 190, add, zone);
    while (zones.length && zones[0].d1 < lo - 15) {
      const z = zones.shift();
      if (z.mesh) { slope.remove(z.mesh); z.mesh.geometry.dispose(); z.mesh.material.dispose(); }
    }
    for (let i = things.length - 1; i >= 0; i--) {
      const o = things[i];
      if (o.d < lo - 15) { slope.remove(o.mesh); things.splice(i, 1); continue; }
      if (o.shake) { o.shake = Math.max(0, o.shake - dt * 1.5); o.mesh.rotation.z = Math.sin(time * 32) * 0.08 * o.shake; }
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      const fl = floats[i];
      fl.t += dt;
      fl.sp.position.set(fl.r.x, 2.3 + fl.t * 1.4, -fl.r.d);
      fl.sp.material.opacity = 1 - fl.t;
      if (fl.t >= 1) { slope.remove(fl.sp); fl.sp.material.map?.dispose(); fl.sp.material.dispose(); floats.splice(i, 1); }
    }
    puffs.tick(dt);
    fx.follow?.(f.d, f.x, dt);
    if (!ended && me.m !== null && her.m !== null && me.down > 1.6 && her.down > 1.6) {
      ended = true;
      on('dist', me.m, her.m);
      finish({ me: me.m, her: her.m });
    }
  });

  return {
    done,
    start() { if (phase === 'idle') { phase = 'count'; count = 3; on('count', 3); } },
    // only offered once he's down. she'd have gone at target anyway
    skip() {
      if (her.m === null) { her.m = Math.floor(Math.max(her.d, target)) + her.bonus; her.down = 9; }
      me.down = 9;
    },
  };
}
