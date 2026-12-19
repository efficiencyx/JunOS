// plushies are spheres to the physics (one each). whatever lands
// in the chute counts, knocked in by accident too

import { THREE, V, mat, bake, outline, roundedBox, cssColor, canvasTex } from '../trip/three-stage.js?v=5';
import { hall, glow } from './hall.js?v=7';
import { holidayContent } from '../core/holiday.js?v=1';

export const NAME = 'claw machine';
export const title = (t) => t('arcade.claw', 'Claw machine');
export const rule = (t) => t('arcade.clawRule', '{n} tries each', { n: TRIES });

const TRIES = 4;
const AIM_TIME = 15;
const X0 = -0.95, Z0 = 0.5, TOP = 2.1, RAIL = 2.45;
const WALL_X = 1.25, WALL_Z = 0.88, HOLE = 0.27;
const G = 9.8;
// grabbed plush hangs off the claw on this spring. k sets the sag
// (G / K), the damping how long it keeps swinging
const K = 70, DAMP = 7;
const ARM = 0.3, HUB = 0.08;
export const KINDS = [
  { name: 'pink bunny', label: (t) => t('arcade.bunny', 'a pink bunny'), col: '#f6b3d0', alt: '#fff0f6', ears: 'bunny' },
  { name: 'blue cat', label: (t) => t('arcade.cat', 'a blue cat'), col: '#a9d6f2', alt: '#eef8ff', ears: 'cat' },
  { name: 'yellow duck', label: (t) => t('arcade.duck', 'a yellow duck'), col: '#f8e28e', alt: '#f39a4a', ears: 'duck' },
  { name: 'lavender bear', label: (t) => t('arcade.bear', 'a lavender bear'), col: '#d3bdf6', alt: '#f3ecff', ears: 'bear' },
  { name: 'white ghost', label: (t) => t('arcade.ghost', 'a white ghost'), col: '#f6f6fc', alt: '#ffc6dc', ears: 'ghost' },
  { name: 'green frog', label: (t) => t('arcade.frog', 'a green frog'), col: '#bfe49a', alt: '#eef8d8', ears: 'frog' },
  { name: 'orange fox', label: (t) => t('arcade.fox', 'an orange fox'), col: '#f4b884', alt: '#fff6ea', ears: 'fox' },
];

const pool = () => [...KINDS, ...holidayContent().plushies];

const M4 = () => new THREE.Matrix4();
const at = (x, y, z) => M4().makeTranslation(x, y, z);
const place = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  M4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(sx, sy, sz));

// one lathe for body and head, pinched at the neck. r is the
// physics radius, the plush sits roughly r either side of 0
const BODY = [[0, -0.95], [0.5, -0.92], [0.72, -0.66], [0.74, -0.36], [0.6, -0.06], [0.54, 0.1], [0.64, 0.28], [0.68, 0.5], [0.6, 0.78], [0.38, 0.98], [0, 1.04]];
const GHOST = [[0, -0.9], [0.66, -0.88], [0.8, -0.5], [0.76, 0.2], [0.58, 0.74], [0.3, 0.98], [0, 1.03]];
const shape = (pts, r) => new THREE.LatheGeometry(
  new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x * r, y * r))).getPoints(28).map(p => new THREE.Vector2(Math.max(0, p.x), p.y)), 22);

const faces = new Map();
function faceTex(kind) {
  if (faces.has(kind.ears)) return faces.get(kind.ears);
  const tex = canvasTex(256, 128, (g) => {
    const eye = (x) => {
      g.fillStyle = '#2a1d33';
      g.beginPath(); g.ellipse(x, 60, 13, 17, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(x - 4, 53, 5, 0, Math.PI * 2); g.fill();
    };
    eye(92); eye(164);
    g.fillStyle = '#ff7fa8aa';
    for (const x of [62, 194]) { g.beginPath(); g.ellipse(x, 84, 16, 9, 0, 0, Math.PI * 2); g.fill(); }
    if (kind.ears !== 'duck') {
      g.strokeStyle = '#2a1d33';
      g.lineWidth = 5;
      g.lineCap = 'round';
      g.beginPath(); g.arc(120, 86, 8, 0.15 * Math.PI, 0.85 * Math.PI); g.arc(136, 86, 8, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
    }
  });
  faces.set(kind.ears, tex);
  return tex;
}

const PLUSH = mat('#ffffff', { vertexColors: true });
// a sitting plush, front is +z
export function plush(kind, r) {
  const { col, alt, ears } = kind;
  const ghost = ears === 'ghost';
  const parts = [{ geo: shape(ghost ? GHOST : BODY, r), color: col }];
  const add = (geo, color, m) => parts.push({ geo, color, m });
  const ball = (rad, color, m) => add(new THREE.SphereGeometry(rad, 16, 12), color, m);
  const nub = (rad, len, color, m) => add(new THREE.CapsuleGeometry(rad, len, 4, 10), color, m);
  for (const s of [-1, 1]) {
    if (ghost) nub(r * 0.13, r * 0.22, col, place(s * r * 0.8, -r * 0.1, r * 0.1, 0, 0, -s * 1.2));
    else {
      nub(r * 0.15, r * 0.26, col, place(s * r * 0.62, -r * 0.42, r * 0.28, 0.6, 0, -s * 0.5));
      ball(r * 0.22, ears === 'duck' ? alt : col, place(s * r * 0.34, -r * 0.86, r * 0.44, 0, 0, 0, 1, 0.7, 1.3));
    }
  }
  if (!ghost) ball(r * 0.36, alt, place(0, -r * 0.42, r * 0.42, 0, 0, 0, 1, 1.1, 0.5));
  if (ears === 'bunny') for (const s of [-1, 1]) nub(r * 0.14, r * 0.6, col, place(s * r * 0.24, r * 1.3, -r * 0.05, -0.12, 0, -s * 0.22, 1, 1, 0.55));
  if (ears === 'cat' || ears === 'fox') for (const s of [-1, 1]) add(new THREE.ConeGeometry(r * 0.22, r * 0.36, 12), col, place(s * r * 0.36, r * 1.02, 0, 0, 0, -s * 0.38, 1, 1, 0.7));
  if (ears === 'bear') for (const s of [-1, 1]) ball(r * 0.19, col, place(s * r * 0.44, r * 0.94, 0, 0, 0, 0, 1, 1, 0.6));
  if (ears === 'frog') for (const s of [-1, 1]) {
    ball(r * 0.21, col, at(s * r * 0.3, r * 0.92, r * 0.12));
    ball(r * 0.09, '#2a1d33', at(s * r * 0.3, r * 0.98, r * 0.3));
  }
  if (ears === 'duck') ball(r * 0.2, alt, place(0, r * 0.4, r * 0.66, 0, 0, 0, 1.3, 0.45, 1));
  if (ears === 'cat' || ears === 'fox') nub(r * 0.1, r * 0.7, ears === 'fox' ? alt : col, place(r * 0.32, -r * 0.5, -r * 0.7, 0.9, 0, -0.6));
  if (ears === 'bunny') ball(r * 0.2, alt, at(0, -r * 0.5, -r * 0.72));
  if (ears === 'reindeer') {
    for (const s of [-1, 1]) {
      nub(r * 0.05, r * 0.45, '#6a4428', place(s * r * 0.3, r * 1.2, -r * 0.05, 0, 0, -s * 0.4));
      nub(r * 0.04, r * 0.2, '#6a4428', place(s * r * 0.5, r * 1.32, -r * 0.05, 0, 0, -s * 1.1));
    }
    ball(r * 0.12, '#d8202c', at(0, r * 0.42, r * 0.7));
  }
  if (ears === 'snowman') {
    add(new THREE.ConeGeometry(r * 0.08, r * 0.3, 10), '#f0821e', place(0, r * 0.42, r * 0.8, Math.PI / 2));
    add(new THREE.CylinderGeometry(r * 0.38, r * 0.38, r * 0.4, 20), '#2a1d33', at(0, r * 1.18, 0));
    add(new THREE.CylinderGeometry(r * 0.6, r * 0.6, r * 0.06, 24), '#2a1d33', at(0, r * 0.98, 0));
    add(new THREE.TorusGeometry(r * 0.56, r * 0.09, 8, 24), '#d83848', place(0, r * 0.1, 0, Math.PI / 2));
  }
  const mesh = outline(new THREE.Mesh(bake(parts, { flat: false }), PLUSH), r * 0.05);
  const face = new THREE.Mesh(
    new THREE.SphereGeometry(r * (ghost ? 0.79 : 0.7), 20, 10, Math.PI / 2 - 0.62, 1.24, Math.PI / 2 - (ghost ? 0.3 : 0.42), 0.84),
    new THREE.MeshBasicMaterial({ map: faceTex(kind), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
  face.position.y = ghost ? r * 0.12 : r * 0.47;
  mesh.add(face);
  return mesh;
}

const backdropTex = () => canvasTex(256, 256, (g) => {
  const sky = g.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, '#c9b6ff');
  sky.addColorStop(1, '#bfe6ff');
  g.fillStyle = sky;
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#ffffffb0';
  for (let i = 0; i < 16; i++) {
    const x = (i % 4) * 64 + (Math.floor(i / 4) % 2) * 32 + 16, y = Math.floor(i / 4) * 64 + 24;
    g.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = k * Math.PI / 5 - Math.PI / 2, r = k % 2 ? 4 : 10;
      g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    g.fill();
  }
});

const marqueeTex = () => canvasTex(512, 128, (g) => {
  g.fillStyle = '#1d1640';
  g.fillRect(0, 0, 512, 128);
  g.font = '900 64px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 10;
  g.strokeStyle = '#2a1d33';
  g.strokeText('LUCKY PAWS', 256, 68);
  g.fillStyle = '#ffe36a';
  g.fillText('LUCKY PAWS', 256, 68);
});

// play floor is y 0, hall floor -1.4. jackpot() runs the LEDs like
// a slot machine for 3.5s
function machine() {
  const g = new THREE.Group();
  const shell = mat('#ffb3d4');
  const trim = mat('#7a5cc8');
  const part = (geo, m, x, y, z, ink = 0) => {
    const p = new THREE.Mesh(geo, m);
    p.position.set(x, y, z);
    if (ink) outline(p, ink);
    g.add(p);
    return p;
  };
  const glass = new THREE.MeshBasicMaterial({ color: '#dff4ff', transparent: true, opacity: 0.08, depthWrite: false });
  const acrylic = new THREE.MeshBasicMaterial({ color: '#dff4ff', transparent: true, opacity: 0.22, depthWrite: false });
  part(new THREE.BoxGeometry(2.6, 0.1, 1.8), mat('#fff4fa'), 0, -0.05, 0);
  part(new THREE.BoxGeometry(2.6, 2.6, 0.04), mat('#ffffff', { map: backdropTex() }), 0, 1.3, -0.9);
  part(roundedBox(2.9, 1.24, 2.04, 0.12), shell, 0, -0.62, 0, 0.012);
  part(roundedBox(2.96, 0.24, 2.1, 0.1), trim, 0, 2.7, 0, 0.012);
  for (const x of [-1.3, 1.3]) part(new THREE.BoxGeometry(0.04, 2.6, 1.8), glass, x, 1.3, 0);
  part(new THREE.BoxGeometry(2.6, 2.6, 0.04), glass, 0, 1.3, 0.92);
  for (const x of [-1.38, 1.38]) for (const z of [-0.98, 0.98]) part(roundedBox(0.12, 2.6, 0.12, 0.05, 2), trim, x, 1.3, z);
  for (const z of [-0.85, 0.85]) part(new THREE.BoxGeometry(2.5, 0.04, 0.04), mat('#d8dce6'), 0, RAIL + 0.08, z);
  part(new THREE.BoxGeometry(2.4, 0.04, 0.12), new THREE.MeshBasicMaterial({ color: '#fffaf0' }), 0, 2.57, 0.7);
  part(new THREE.BoxGeometry(0.56, 0.02, 0.56), mat('#1d1640'), X0, 0.01, Z0);
  for (const c of CHUTE) part(new THREE.BoxGeometry(c.h.x * 2, c.h.y * 2, c.h.z * 2), acrylic, c.c.x, c.c.y, c.c.z);
  part(roundedBox(3.0, 0.7, 0.36, 0.1), trim, 0, 3.08, 0.72, 0.012);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.55), new THREE.MeshBasicMaterial({ map: marqueeTex(), toneMapped: false }));
  sign.position.set(0, 3.08, 0.905);
  g.add(sign);
  part(new THREE.BoxGeometry(0.5, 0.42, 0.02), mat('#3a2a80'), -0.85, -0.88, 1.03);

  part(roundedBox(1.3, 0.12, 0.42, 0.05), trim, -0.72, -0.2, 1.2, 0.01);
  const stick = new THREE.Group();
  stick.position.set(-1.08, -0.14, 1.2);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.12, 8), mat('#d8dce6'));
  shaft.position.y = 0.06;
  const knob = outline(new THREE.Mesh(new THREE.SphereGeometry(0.048, 16, 12), mat('#ff5fa8')), 0.008);
  knob.position.y = 0.13;
  stick.add(shaft, knob);
  const push = outline(new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.05, 24), mat('#ff4a3a', { emissive: '#ff4a3a', emissiveIntensity: 0.4 })), 0.008);
  push.position.set(-0.42, -0.115, 1.2);
  g.add(stick, push);

  // every LED segment is one instance, u runs bottom to top so the
  // jackpot chase climbs the cabinet
  const leds = [];
  const line = (a, b, n, u0, u1) => {
    const d = b.clone().sub(a);
    const size = V(0.05, 0.05, 0.05).max(V(Math.abs(d.x), Math.abs(d.y), Math.abs(d.z)).multiplyScalar(0.8 / n));
    for (let k = 0; k < n; k++) leds.push({ pos: a.clone().addScaledVector(d, (k + 0.5) / n), size, u: u0 + (u1 - u0) * (k + 0.5) / n, k });
  };
  const LO = -1.2, HI = 2.74;
  for (const x of [-1.46, 1.46]) line(V(x, LO, 1.0), V(x, HI, 1.0), 20, 0, 0.8);
  line(V(-1.46, LO, 1.06), V(1.46, LO, 1.06), 14, 0, 0);
  line(V(-1.5, 3.46, 0.92), V(1.5, 3.46, 0.92), 14, 1, 1);
  for (const z of [Z0 - 0.3, Z0 + 0.3]) line(V(X0 - 0.3, 0.46, z), V(X0 + 0.3, 0.46, z), 4, 0.4, 0.4);
  const bulbs = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), leds.length);
  const q = new THREE.Quaternion();
  const LED = new THREE.Color('#5ff0ff');
  leds.forEach((l, i) => { bulbs.setMatrixAt(i, M4().compose(l.pos, q, l.size)); bulbs.setColorAt(i, LED); });
  g.add(bulbs);
  const halos = [];
  leds.forEach((l, i) => {
    if (l.k % 4 || l.pos.z < 0.9) return;
    const h = glow(LED, 0.36);
    h.position.copy(l.pos).add(V(0, 0, 0.04));
    h.led = i;
    halos.push(h);
    g.add(h);
  });

  const light = new THREE.PointLight('#fffaf0', 3, 4, 1.5);
  light.position.set(0, 2.45, 0.2);
  g.add(light);

  let time = Math.random() * 10, party = 0;
  const col = new THREE.Color();
  return {
    group: g, stick, push,
    get party() { return party; },
    jackpot() { party = 3.5; },
    tick(dt) {
      time += dt;
      party = Math.max(0, party - dt);
      const wild = party > 0;
      leds.forEach((l, i) => {
        if (wild) col.setHSL(((l.u * 1.5 - time * 0.9) % 1 + 1) % 1, 1, (l.k + Math.floor(time * 14)) % 3 ? 0.2 : 0.62);
        else col.copy(LED).multiplyScalar(0.78 + 0.22 * Math.sin(time * 1.4));
        bulbs.setColorAt(i, col);
      });
      bulbs.instanceColor.needsUpdate = true;
      for (const h of halos) {
        bulbs.getColorAt(h.led, h.material.color);
        h.material.opacity = wild ? 0.95 : 0.5;
      }
      sign.material.color.setScalar(wild && Math.floor(time * 7) % 2 ? 0.45 : 1);
      if (wild) light.color.setHSL(time * 1.7 % 1, 0.9, 0.62);
      else light.color.set('#fffaf0');
      light.intensity = wild ? 8 : 3;
    },
  };
}

const CHUTE = [
  { c: V(X0, 0.225, Z0 - 0.3), h: V(0.3, 0.225, 0.02) },
  { c: V(X0, 0.225, Z0 + 0.3), h: V(0.3, 0.225, 0.02) },
  { c: V(X0 - 0.3, 0.225, Z0), h: V(0.02, 0.225, 0.3) },
  { c: V(X0 + 0.3, 0.225, Z0), h: V(0.02, 0.225, 0.3) },
];

const angle = (open) => 0.08 + open * 0.55;
const reach = (open) => 0.06 + ARM * Math.cos(angle(open));
const spread = (open) => HUB + ARM * Math.sin(angle(open));
const openFor = (dist) => Math.min(1, Math.max(0, (Math.asin(Math.min(1, Math.max(0, (dist - HUB) / ARM))) - 0.08) / 0.55));

class Coil extends THREE.Curve {
  getPoint(t, out = V()) { return out.set(0.05 + Math.cos(t * 380) * 0.018, -t, Math.sin(t * 380) * 0.018); }
}

function clawRig(world) {
  const steel = mat('#e4e8f0');
  const carriage = outline(new THREE.Mesh(roundedBox(0.32, 0.12, 0.32, 0.04, 2), mat('#7a5cc8')), 0.01);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 1.75), steel);
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 6), steel);
  // the curly cord stretches with the drop, same as the real one
  const cord = new THREE.Mesh(new THREE.TubeGeometry(new Coil(), 360, 0.005, 5), mat('#2a1d33'));
  const head = new THREE.Group();
  head.add(outline(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.15, 24), steel), 0.01));
  const cap = outline(new THREE.Mesh(new THREE.SphereGeometry(0.11, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat('#ff5fa8')), 0.01);
  cap.position.y = 0.07;
  head.add(cap);
  const prong = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 0, 0), V(0, -ARM * 0.45, 0.035), V(0, -ARM * 0.85, 0.01), V(0, -ARM, -0.045)]), 16, 0.016, 8);
  const hinges = [];
  for (let i = 0; i < 3; i++) {
    const yaw = new THREE.Group();
    yaw.rotation.y = i * Math.PI * 2 / 3;
    const hinge = new THREE.Group();
    hinge.position.set(0, -0.06, HUB);
    hinge.add(outline(new THREE.Mesh(prong, steel), 0.008));
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), mat('#ff5fa8'));
    tip.position.set(0, -ARM, -0.045);
    hinge.add(tip);
    yaw.add(hinge);
    head.add(yaw);
    hinges.push(hinge);
  }
  world.add(carriage, bridge, cable, cord, head);
  return {
    set(c) {
      carriage.position.set(c.x, RAIL, c.z);
      bridge.position.set(c.x, RAIL + 0.08, 0);
      cord.scale.y = RAIL - c.y;
      cord.position.set(c.x, RAIL, c.z);
      head.position.set(c.x, c.y, c.z);
      cable.scale.y = RAIL - c.y;
      cable.position.set(c.x, (RAIL + c.y) / 2, c.z);
      for (const h of hinges) h.rotation.x = -angle(c.open);
    },
    tips(c) {
      const out = [];
      for (let i = 0; i < 3; i++) {
        const a = i * Math.PI * 2 / 3;
        out.push(V(c.x + Math.sin(a) * spread(c.open), c.y - reach(c.open), c.z + Math.cos(a) * spread(c.open)));
      }
      return out;
    },
  };
}

// direction = offset from the stick's centre, or from where the
// finger went down on the view. radius px is full tilt
function pad(el, radius, onDir, signal) {
  let id = null, x0 = 0, y0 = 0;
  const set = (x, y) => {
    const len = Math.hypot(x, y);
    const k = len > 1 ? 1 / len : 1;
    onDir(x * k, y * k);
  };
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    id = e.pointerId;
    el.setPointerCapture?.(id);
    const r = el.getBoundingClientRect();
    [x0, y0] = el.classList.contains('stick') ? [r.left + r.width / 2, r.top + r.height / 2] : [e.clientX, e.clientY];
    set((e.clientX - x0) / radius, (e.clientY - y0) / radius);
  }, { signal });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === id) set((e.clientX - x0) / radius, (e.clientY - y0) / radius); }, { signal });
  for (const ev of ['pointerup', 'pointercancel']) el.addEventListener(ev, (e) => { if (e.pointerId === id) { id = null; onDir(0, 0); } }, { signal });
}

// the machine for the picker, a settled-looking pile and no physics
export function preview(rand) {
  const g = new THREE.Group();
  g.add(machine().group);
  clawRig(g).set({ x: 0.35, y: 1.9, z: 0.1, open: 0.6 });
  for (let i = 0; i < 22; i++) {
    const r = 0.18 + rand() * 0.07, top = i >= 15, k = top ? i - 15 : i;
    const kinds = pool();
    const p = plush(kinds[Math.floor(rand() * kinds.length)], r);
    p.position.set(-0.4 + (k % 5) * 0.36 + (top ? 0.18 : 0) + rand() * 0.08, r + (top ? 0.3 : 0), -0.6 + Math.floor(k / 5) * 0.5 + (top ? 0.25 : 0) + rand() * 0.1);
    p.rotation.set((rand() - 0.5) * 0.6, (rand() - 0.5) * 1.6, (rand() - 0.5) * 0.6);
    g.add(p);
  }
  return { group: g, eye: V(1.1, 1.9, 5.6), look: V(0.15, 1.05, 0) };
}

export function play({ s, t, OOC, o, rand, panel, hud, text, button, view, signal, FALLBACK }) {
  const label = (p) => p.kind.label(t);
  const look = V(0, 0.9, 0);
  s.camera.position.set(0, 1.6, 7.4);
  let intro = 1.2;
  hall(s);
  const cab = machine();
  s.world.add(cab.group);
  const rig = clawRig(s.world);
  const accent = cssColor('--accent', '#c4a0f0');
  const spot = new THREE.Group();
  for (const [geo, opacity] of [[new THREE.RingGeometry(0.075, 0.1, 32), 0.95], [new THREE.CircleGeometry(0.075, 32), 0.3]]) {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity, depthTest: false }));
    m.rotation.x = -Math.PI / 2;
    m.renderOrder = 5;
    spot.add(m);
  }
  s.world.add(spot);

  const bodies = [];
  const kinds = pool();
  for (let i = 0; i < 20; i++) {
    const kind = kinds[Math.floor(rand() * kinds.length)];
    const r = 0.18 + rand() * 0.07;
    const mesh = plush(kind, r);
    mesh.rotation.y = (rand() - 0.5) * 1.4;
    // shell takes the squash on world axes, mesh inside it tumbles
    const shell = new THREE.Group();
    shell.position.set(-0.3 + rand() * 1.3, 0.4 + i * 0.3, -0.6 + rand() * 1.2);
    shell.add(mesh);
    s.world.add(shell);
    bodies.push({ kind, r, mesh, shell, pos: shell.position, vel: V(), spin: V(), sq: 0, sqv: 0, load: 0 });
  }

  const won = { me: [], her: [] };
  const left = { me: TRIES, her: TRIES };
  const dir = { x: 0, z: 0 };
  let turn = 'me';
  let claw = null;
  let held = null;
  let settling = true;

  const pips = (name, n, prizes) => {
    const el = Object.assign(document.createElement('span'), { className: 'pips' });
    const b = document.createElement('b');
    b.textContent = name;
    el.append(b);
    for (let i = 0; i < TRIES; i++) el.append(Object.assign(document.createElement('i'), { className: i < n ? 'on' : '' }));
    for (const p of prizes) {
      const chip = Object.assign(document.createElement('i'), { className: 'prize', title: label(p) });
      chip.style.setProperty('--c', p.kind.col);
      el.append(chip);
    }
    return el;
  };
  const showHud = () => hud(pips(t('arcade.you', 'You'), left.me, won.me), pips(o.her(), left.her, won.her));

  const tmp = V();
  function push(b, n, depth, bounce = 0.15) {
    b.pos.addScaledVector(n, depth);
    const vn = b.vel.dot(n);
    if (vn < -0.5) b.sqv -= vn * Math.abs(n.y) * 1.2;
    if (vn < 0) {
      b.vel.addScaledVector(n, -vn * (1 + bounce));
      tmp.copy(b.vel).addScaledVector(n, -b.vel.dot(n));
      if (tmp.length() > 0.3) b.spin.crossVectors(n, tmp).multiplyScalar(1 / b.r);
    }
  }
  function sphere(b, c, rad, kinematic) {
    tmp.subVectors(b.pos, c);
    const d = tmp.length(), min = b.r * 0.92 + rad;
    if (d >= min || d < 1e-6) return false;
    push(b, tmp.divideScalar(d).clone(), min - d, kinematic ? 0.3 : 0.15);
    return true;
  }
  function boxHit(b, c, h) {
    const q = V(
      Math.max(c.x - h.x, Math.min(c.x + h.x, b.pos.x)),
      Math.max(c.y - h.y, Math.min(c.y + h.y, b.pos.y)),
      Math.max(c.z - h.z, Math.min(c.z + h.z, b.pos.z)),
    );
    const n = b.pos.clone().sub(q);
    const d = n.length();
    if (d >= b.r * 0.9) return;
    push(b, d > 1e-6 ? n.divideScalar(d) : V(0, 1, 0), b.r * 0.9 - d, 0.35);
  }
  // squash under whatever sits on top, stretch in the claw's grip,
  // jiggle on landing. a spring so it overshoots like stuffing does
  function squish(b, dt) {
    const goal = b === held || b === claw?.target ? -0.09 : Math.min(0.12, b.load * 0.045);
    b.load = 0;
    b.sqv += ((goal - b.sq) * 180 - b.sqv * 10) * dt;
    b.sq = Math.max(-0.2, Math.min(0.25, b.sq + b.sqv * dt));
    const sy = 1 - b.sq;
    b.shell.scale.set(1 + b.sq * 0.5, sy, 1 + b.sq * 0.5);
    // keep the bottom on the floor when squashed, the top under the prongs when stretched
    b.mesh.position.y = (b.sq > 0 ? -0.95 : 0.9) * b.r * b.sq / sy;
  }
  const overHole = (p) => Math.abs(p.x - X0) < HOLE && Math.abs(p.z - Z0) < HOLE;

  function physics(dt) {
    const tips = claw ? rig.tips(claw) : [];
    for (const b of bodies) {
      if (b === held) {
        const goal = tmp.set(claw.x, claw.y, claw.z).add(held.hang);
        b.vel.addScaledVector(goal.sub(b.pos), K * dt);
        b.vel.addScaledVector(tmp.subVectors(b.vel, claw.v), -DAMP * dt);
      }
      b.vel.y -= G * dt;
      b.pos.addScaledVector(b.vel, dt);
      if (b.pos.y < b.r * 0.95 && !overHole(b.pos)) {
        b.pos.y = b.r * 0.95;
        if (b.vel.y < -0.5) b.sqv -= b.vel.y * 1.2;
        if (b.vel.y < 0) b.vel.y *= -0.15;
        b.vel.x *= 1 - 5 * dt;
        b.vel.z *= 1 - 5 * dt;
      }
      const wx = WALL_X - b.r * 0.9, wz = WALL_Z - b.r * 0.9;
      if (Math.abs(b.pos.x) > wx) { b.pos.x = Math.sign(b.pos.x) * wx; b.vel.x *= -0.2; }
      if (Math.abs(b.pos.z) > wz) { b.pos.z = Math.sign(b.pos.z) * wz; b.vel.z *= -0.2; }
      for (const c of CHUTE) boxHit(b, c.c, c.h);
      if (claw && b !== held && b !== claw.target) {
        sphere(b, V(claw.x, claw.y - 0.02, claw.z), 0.06, true);
        for (const tip of tips) sphere(b, tip, 0.035, true);
      }
    }
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i], b = bodies[j];
        tmp.subVectors(b.pos, a.pos);
        const d = tmp.length(), min = (a.r + b.r) * 0.95;
        if (d >= min || d < 1e-6) continue;
        const n = tmp.divideScalar(d).clone();
        if (n.y > 0.6) a.load++;
        else if (n.y < -0.6) b.load++;
        const over = min - d;
        const wa = a === held ? 0 : b === held ? 1 : 0.5;
        if (wa) push(a, n.clone().negate(), over * wa);
        if (wa < 1) push(b, n, over * (1 - wa));
      }
    }
    for (const b of [...bodies]) {
      squish(b, dt);
      b.spin.multiplyScalar(1 - 4 * dt);
      const w = b.spin.length();
      if (w > 0.05) b.mesh.rotateOnWorldAxis(tmp.copy(b.spin).divideScalar(w), w * dt);
      if (b.pos.y < -0.45) {
        // the pile tumbling in while it settles isn't anybody's prize
        if (settling) { b.pos.set(0.2 + rand() * 0.8, 1.2, (rand() - 0.5) * 0.9); b.vel.set(0, 0, 0); continue; }
        bodies.splice(bodies.indexOf(b), 1);
        s.world.remove(b.shell);
        if (b === held) held = null;
        cab.jackpot();
        const who = claw?.who || turn;
        won[who].push(b);
        claw?.got.push(b);
        if (who === 'me') o.bump('claw_prizes');
        showHud();
      }
    }
  }
  for (let i = 0; i < 300; i++) physics(1 / 60);
  for (const b of bodies) b.vel.set(0, 0, 0);
  settling = false;

  function dropAt(c) {
    let y = 0.012;
    for (const b of bodies) {
      const d = Math.hypot(b.pos.x - c.x, b.pos.z - c.z);
      if (d < b.r) y = Math.max(y, b.pos.y + Math.sqrt(b.r * b.r - d * d) * 0.95);
    }
    return y;
  }

  // pit in the top two thirds whatever the screen's shape, all 2.9 m
  // of it even on a portrait phone. the controls get the rest
  function playView() {
    const half = Math.tan(THREE.MathUtils.degToRad(s.camera.fov / 2));
    const dist = Math.max(1.75 / half, 1.45 / (half * (s.camera.aspect || 1)));
    const aim = V(0, 0.55 - 0.3 * dist * half, 0.1);
    return [aim.clone().add(V(0, dist * 0.6, dist * 0.8)), aim];
  }
  const WIDE = [V(0, 1.4, 7.6), V(0, 1.0, 0)];

  return new Promise((resolve) => {
    let ring = null, stick = null;

    function step(c, dt) {
      if (c.phase === 'aim') {
        const v = c.who === 'me' ? V(dir.x, 0, dir.z) : V(c.aim.x - c.x, 0, c.aim.z - c.z);
        if (c.who === 'her' && v.length() < 0.02) c.phase = 'drop';
        else if (c.who === 'her' || v.length() > 1) v.normalize();
        c.x = Math.max(-1.05, Math.min(1.05, c.x + v.x * 0.6 * dt));
        c.z = Math.max(-0.68, Math.min(0.68, c.z + v.z * 0.6 * dt));
        if ((c.clock -= dt) <= 0) c.phase = 'drop';
        if (c.who === 'her' && stick) stick.style.cssText = `--x:${v.x.toFixed(2)};--y:${v.z.toFixed(2)}`;
        if (ring) ring.style.setProperty('--t', Math.max(0, c.clock / AIM_TIME).toFixed(3));
        if (c.phase === 'drop') panel.replaceChildren();
      } else if (c.phase === 'drop') {
        c.y -= 0.8 * dt;
        const hub = c.y - HUB;
        // the drop stops on the hub sitting on a plush, a tip deep in one, or the floor
        const landed = bodies.some(b => Math.hypot(b.pos.x - c.x, b.pos.z - c.z) < b.r * 0.6 && hub <= b.pos.y + b.r * 0.92 + 0.02)
          || rig.tips(c).some(tip => tip.y <= 0.03 || bodies.some(b => tip.distanceTo(b.pos) < b.r * 0.55 && tip.y > b.pos.y));
        if (landed) { c.phase = 'close'; c.wait = 0.5; }
      } else if (c.phase === 'close') {
        const tipY = c.y - reach(c.open);
        let stop = 0;
        for (const b of bodies) {
          const off = Math.hypot(b.pos.x - c.x, b.pos.z - c.z);
          const dy = tipY - b.pos.y;
          if (off > b.r || Math.abs(dy) > b.r) continue;
          const width = Math.sqrt(b.r * b.r - dy * dy) * 0.85 - off * 0.5;
          if (width > stop) { stop = width; c.target = b; }
        }
        c.open = Math.max(Math.max(0, openFor(stop)), c.open - dt * 1.6);
        const b0 = c.target;
        if (b0) {
          // prongs that got under it drag it to the middle as they close
          const under = Math.min(1, Math.max(0, (b0.pos.y - tipY) / b0.r));
          b0.pos.x += (c.x - b0.pos.x) * under * 2.5 * dt;
          b0.pos.z += (c.z - b0.pos.z) * under * 2.5 * dt;
        }
        if ((c.wait -= dt) > 0) return;
        const b = c.target;
        if (b) {
          const off = Math.hypot(b.pos.x - c.x, b.pos.z - c.z) / b.r;
          const depth = (b.pos.y - (c.y - reach(c.open))) / b.r;
          c.cradle = Math.max(0, Math.min(1, 0.35 + depth * 0.9)) * Math.max(0, 1 - off * 0.7);
          if (c.cradle > 0.15) {
            held = b;
            held.hang = b.pos.clone().sub(V(c.x, c.y, c.z)).add(V(0, G / K, 0));
            c.near = b;
          } else b.vel.add(V((b.pos.x - c.x) * 2, 0.4, (b.pos.z - c.z) * 2));
        }
        c.target = null;
        c.phase = 'lift';
      } else if (c.phase === 'lift' || c.phase === 'carry') {
        if (c.phase === 'lift') {
          c.y = Math.min(TOP, c.y + 0.6 * dt);
          if (c.y >= TOP) c.phase = 'carry';
        } else {
          const dx = X0 - c.x, dz = Z0 - c.z, d = Math.hypot(dx, dz);
          c.speed = Math.min(0.7, (c.speed || 0) + 1.2 * dt);
          const move = Math.min(d, c.speed * dt);
          if (d > 0.001) { c.x += dx / d * move; c.z += dz / d * move; } else { c.phase = 'release'; c.wait = 0.5; }
        }
        if (held) {
          // full power on the grab, then the machine drops the grip
          // once it's up top. that part is real, look it up
          const grip = c.cradle * (c.y >= TOP - 0.01 ? c.weak : 1);
          const swing = Math.hypot(held.pos.x - c.x - held.hang.x, held.pos.z - c.z - held.hang.z);
          if (grip < 0.265 + swing * 2.5) held = null;
        }
        if (!held && c.open < 1) c.open = Math.min(1, c.open + dt * 0.6);
      } else if (c.phase === 'release') {
        held = null;
        c.open = Math.min(1, c.open + dt * 2);
        if ((c.wait -= dt) > -1.2) return;
        claw = null;
        done(c);
      }
    }

    s.run((dt) => {
      if (claw) {
        const was = V(claw.x, claw.y, claw.z);
        const c = claw;
        step(c, dt);
        c.v = V(c.x, c.y, c.z).sub(was).divideScalar(dt);
      }
      physics(dt);
      const c = claw || { x: X0, y: TOP, z: Z0, open: 1, v: V() };
      rig.set(c);
      spot.visible = c.phase === 'aim';
      if (spot.visible) spot.position.set(c.x, dropAt(c), c.z);
      cab.tick(dt);
      cab.stick.rotation.set(Math.max(-1, Math.min(1, c.v.z / 0.6)) * 0.4, 0, -Math.max(-1, Math.min(1, c.v.x / 0.6)) * 0.4);
      cab.push.position.y = c.phase === 'drop' && c.y > TOP - 0.15 ? -0.13 : -0.115;
      intro = Math.max(0, intro - dt);
      const [eye, aim] = intro || cab.party > 0.8 ? WIDE : playView();
      const k = 1 - Math.exp(-2.5 * dt);
      s.camera.position.lerp(eye, k);
      look.lerp(aim, k);
      s.camera.lookAt(look);
    });

    const tally = () => `Anon has won ${won.me.length}, you have won ${won.her.length}, tries left: Anon ${left.me}, you ${left.her}`;

    function controls(who) {
      const row = Object.assign(document.createElement('div'), { className: 'claw-pad' });
      stick = Object.assign(document.createElement('div'), { className: who === 'her' ? 'stick ghost' : 'stick' });
      stick.append(document.createElement('b'));
      const note = who === 'her'
        ? Object.assign(text(t('arcade.herGoes', '{name} is lining it up', { name: o.her() })), { className: 'who' })
        : text(t('arcade.clawKeys', 'WASD, the arrows or drag the view to move. Space drops.'));
      const drop = button(t('arcade.drop', 'Drop'), dropMine, 'go');
      ring = Object.assign(document.createElement('div'), { className: 'drop-ring' });
      ring.append(drop);
      if (who === 'her') drop.disabled = true;
      else {
        stick.setAttribute('aria-hidden', 'true');
        pad(stick, 42, (x, y) => { dir.x = x; dir.z = y; stick.style.cssText = `--x:${x.toFixed(2)};--y:${y.toFixed(2)}`; }, signal);
      }
      row.append(stick, note, ring);
      panel.replaceChildren(row);
    }

    function start(who, aim) {
      claw = { who, x: X0, y: TOP, z: Z0, v: V(), open: 1, phase: 'aim', clock: AIM_TIME, weak: 0.45 + rand() * 0.45, got: [], aim };
      showHud();
      controls(who);
    }

    function dropMine() {
      if (claw?.who === 'me' && claw.phase === 'aim') { claw.phase = 'drop'; panel.replaceChildren(); }
    }

    function done(c) {
      left[c.who]--;
      showHud();
      const mine = c.who === 'me';
      const names = c.got.map(b => b.kind.name).join(' and ');
      const outcome = c.got.length ? `${mine ? 'Anon' : 'you'} won a ${names} plushie${mine ? ", and since he won it, it's yours now" : ''}`
        : c.near ? `the claw picked up a ${c.near.kind.name} plushie and dropped it on the way` : 'the claw came up empty';
      if (!mine || c.got.length || c.near) {
        o.react(`${OOC}at the arcade claw machine, ${mine ? "Anon's" : 'your own'} try: ${outcome}. ${tally()}. One short line out loud, in character. No narration.)`,
          c.got.length && mine ? FALLBACK.his : FALLBACK.mine);
      }
      if ((!left.me && !left.her) || !bodies.length) return finish();
      turn = mine && left.her ? 'her' : left.me ? 'me' : 'her';
      if (turn === 'her') {
        panel.replaceChildren();
        setTimeout(herTry, 900);
      } else start('me');
    }

    function herTry() {
      const pick = [...bodies].filter(b => !overHole(b.pos)).sort((a, b) => b.pos.y - a.pos.y).slice(0, 4);
      const p = pick[Math.floor(rand() * pick.length)];
      const miss = () => (rand() - 0.5) * (0.04 + rand() * 0.2);
      start('her', p ? { x: p.pos.x + miss(), z: p.pos.z + miss() } : { x: rand(), z: 0 });
    }

    function finish() {
      claw = null;
      ring = stick = null;
      const names = (list) => list.map(label).join(', ') || null;
      hud();
      o.show();
      s.pause();
      panel.replaceChildren(
        text(names(won.me) ? t('arcade.youWon', 'You won {list}', { list: names(won.me) }) : t('arcade.youNone', 'You won nothing'), 'big'),
        text(names(won.her) ? t('arcade.sheWon', '{name} won {list}', { name: o.her(), list: names(won.her) }) : t('arcade.sheNone', '{name} won nothing', { name: o.her() })),
        button(t('arcade.back', 'Back to the machines'), () => resolve({
          me: won.me.map(p => p.kind.name), her: won.her.map(p => p.kind.name),
          summary: `on the claw machine Anon won ${won.me.map(p => p.kind.name).join(', ') || 'nothing'} for you, you got ${won.her.map(p => p.kind.name).join(', ') || 'nothing'}`,
          won: won.me.length > won.her.length ? 'me' : won.her.length > won.me.length ? 'her' : 'tie',
        }), 'go'),
      );
    }

    const KEYS = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
    const pressed = new Set();
    const steer = () => {
      dir.x = 0; dir.z = 0;
      for (const k of pressed) { dir.x += KEYS[k][0]; dir.z += KEYS[k][1]; }
    };
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.code in KEYS) { e.preventDefault(); pressed.add(e.code); steer(); }
      if (e.code === 'Space' && !e.repeat) { e.preventDefault(); dropMine(); }
    }, { signal });
    window.addEventListener('keyup', (e) => { if (pressed.delete(e.code)) steer(); }, { signal });
    window.addEventListener('blur', () => { pressed.clear(); dir.x = dir.z = 0; }, { signal });
    if (view) pad(view, 90, (x, y) => { if (claw?.who === 'me') { dir.x = x; dir.z = y; } }, signal);

    start('me');
  });
}
