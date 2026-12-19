// front is -z (downhill), built standing at the ankles. pose() bends
// the knees, leans into the turn and tucks the arms the faster it goes

import { THREE, mat, outline, smooth, roundedBox, canvasTex } from '../trip/three-stage.js?v=5';

const LEG = 0.36;
const INK = '#2a1d33';

const looks = {};
const look = (c, extra) => (looks[c + (extra ? JSON.stringify(extra) : '')] ||= mat(c, extra));
// skin gets a warm glow, or the toon's shadow band turns faces grey
const skin = (c) => look(c, { emissive: '#5a3a30' });
const hairLook = (c) => look(c, { side: THREE.DoubleSide });
const profile = (pts) => new THREE.SplineCurve(pts.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(pts.length * 6).map(v => new THREE.Vector2(Math.max(0, v.x), v.y));
const capsule = (r, len) => new THREE.CapsuleGeometry(r, len, 8, 16);
const vec = (p) => new THREE.Vector3(...p);

// the streak goes on HER right, that's +x (she faces -z)
export const RIDERS = {
  me: { build: 'his', jacket: '#4f86e0', trim: '#2f5aa8', beanie: '#24324a', pants: '#3a3f52', boots: '#3a3048', buckles: '#c8ccd4', gloves: '#3a3048', skin: '#f8dcc4', hair: '#4a3020', helmet: '#f4f4f6', skis: '#e0303a', eyes: '#2f4f8a' },
  her: { build: 'hers', jacket: '#d23440', trim: '#231e29', pants: '#2c2833', boots: '#f2eff6', buckles: '#d23440', gloves: '#231e29', skin: '#f4cbb0', hair: '#24202a', streak: '#d0202e', glasses: '#e8404c', eyes: '#e8941e', bell: '#f0c040', beanie: '#f2eff6', pom: '#d23440', skis: '#231e29' },
};

const FRAMES = {
  his: { hip: 0.1, shoulder: 0.175, thigh: 0.07, calf: 0.06, arm: 0.05, neck: 0.046, depth: 0.76, bust: 0, head: 0.125, boot: 0.92,
    torso: [[0, -0.03], [0.15, -0.03], [0.155, 0.04], [0.145, 0.15], [0.15, 0.26], [0.16, 0.34], [0.15, 0.4], [0.1, 0.44], [0.06, 0.46], [0, 0.462]] },
  hers: { hip: 0.08, shoulder: 0.15, thigh: 0.06, calf: 0.05, arm: 0.042, neck: 0.038, depth: 0.72, bust: 0.018, head: 0.122, boot: 0.82,
    torso: [[0, -0.03], [0.138, -0.03], [0.14, 0.03], [0.12, 0.12], [0.104, 0.185], [0.115, 0.26], [0.126, 0.32], [0.125, 0.37], [0.1, 0.42], [0.058, 0.45], [0, 0.455]] },
};

function grid(cols, rows, f) {
  const pos = [], idx = [], v = new THREE.Vector3();
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { f(i / cols, j / rows, v); pos.push(v.x, v.y, v.z); }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i, c = a + cols + 1;
    idx.push(a, c, a + 1, a + 1, c, c + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// a lock of hair along pts, w(t) is half its width, the flat
// side faces away from the head's centre
function strand(pts, w, thick, seg = 28, sides = 10) {
  const curve = new THREE.CatmullRomCurve3(pts.map(vec));
  const pos = [], idx = [];
  const P = new THREE.Vector3(), T = new THREE.Vector3(), out = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    curve.getPointAt(t, P);
    curve.getTangentAt(t, T);
    out.copy(P).addScaledVector(T, -P.dot(T)).normalize();
    A.crossVectors(T, out).normalize();
    B.crossVectors(A, T).normalize();
    const r = w(t);
    for (let k = 0; k < sides; k++) {
      const a = k / sides * Math.PI * 2;
      pos.push(...P.clone().addScaledVector(A, Math.cos(a) * r).addScaledVector(B, Math.sin(a) * r * thick).toArray());
    }
  }
  for (let i = 0; i < seg; i++) for (let k = 0; k < sides; k++) {
    const a = i * sides + k, b = i * sides + (k + 1) % sides;
    idx.push(a, a + sides, b, b, a + sides, b + sides);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// anime head: a sphere with the jaw pulled in to a chin. everything
// that sits on the face runs through this too, or it floats off
function jaw(v, r) {
  const k = Math.max(0, -v.y / r) ** 1.3;
  v.x *= 1 - 0.42 * k;
  v.z *= v.z < 0 ? 0.93 - 0.12 * k : 1 - 0.3 * k;
  v.y *= 1 - 0.08 * k;
  return v;
}
const onHead = (r, a, th, v = new THREE.Vector3()) => jaw(v.set(-Math.cos(a) * Math.sin(th) * r, Math.cos(th) * r, Math.sin(a) * Math.sin(th) * r), r);
const shaped = (geo, r) => {
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...jaw(v.fromBufferAttribute(p, i), r).toArray());
  geo.computeVertexNormals();
  return geo;
};

// the face decal is a patch of the head sphere: x runs FW radians
// left to right as the viewer sees her, y polar angle from F0
const FRONT = Math.PI * 1.5, FW = 1.7, F0 = 0.95, FH = 1.55, PX = 360;
const EYE = { x: 0.35, th: 1.72 };
const fx = (a) => (FW / 2 + a) * PX, fy = (th) => (th - F0) * PX;

function junEye(g, cx, cy, s, iris) {
  g.save();
  g.translate(cx, cy);
  g.scale(s * 1.22, 1.22);
  g.save();
  g.beginPath();
  g.moveTo(-42, 2);
  g.quadraticCurveTo(0, -46, 46, -10);
  g.quadraticCurveTo(34, 50, 0, 50);
  g.quadraticCurveTo(-36, 46, -42, 2);
  g.fillStyle = '#f1eef3';
  g.fill();
  g.clip();
  g.fillStyle = '#c4bccb';
  g.fillRect(-60, -60, 120, 40);
  const grad = g.createRadialGradient(0, 10, 4, 0, 10, 34);
  grad.addColorStop(0, '#ffd66b');
  grad.addColorStop(0.6, iris);
  grad.addColorStop(1, '#7a3a08');
  g.fillStyle = grad;
  g.beginPath(); g.ellipse(0, 10, 30, 38, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#2a1406';
  g.beginPath(); g.ellipse(0, 10, 6, 27, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath(); g.arc(-12, -4, 8, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(11, 28, 4, 0, Math.PI * 2); g.fill();
  g.restore();
  g.strokeStyle = INK;
  g.lineCap = 'round';
  g.lineWidth = 9;
  g.beginPath(); g.moveTo(-44, 4); g.quadraticCurveTo(0, -48, 52, -12); g.stroke();
  g.lineWidth = 3;
  g.beginPath(); g.moveTo(-18, 50); g.quadraticCurveTo(12, 55, 32, 44); g.stroke();
  g.lineWidth = 9;
  g.beginPath(); g.moveTo(-31, -75); g.quadraticCurveTo(0, -87, 39, -79); g.stroke();
  g.restore();
}

function hisEye(g, cx, cy, s, iris) {
  g.fillStyle = '#ffffff';
  g.beginPath(); g.ellipse(cx, cy, 34, 42, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = iris;
  g.beginPath(); g.ellipse(cx, cy + 6, 26, 34, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = INK;
  g.beginPath(); g.ellipse(cx, cy + 9, 13, 18, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath(); g.arc(cx - 10, cy - 10, 9, 0, Math.PI * 2); g.fill();
  g.strokeStyle = INK;
  g.lineCap = 'round';
  g.lineWidth = 7;
  g.beginPath(); g.ellipse(cx, cy, 36, 44, 0, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
  g.strokeStyle = '#4a3020';
  g.lineWidth = 8;
  g.beginPath(); g.moveTo(cx - s * 30, cy - 66); g.quadraticCurveTo(cx, cy - 80, cx + s * 34, cy - 70); g.stroke();
}

const faces = {};
function faceTex(c) {
  return faces[c.build + c.eyes] ||= canvasTex(Math.round(FW * PX), Math.round(FH * PX), (g) => {
    const y = fy(EYE.th);
    for (const s of [-1, 1]) (c.build === 'hers' ? junEye : hisEye)(g, fx(s * EYE.x), y, s, c.eyes);
    const mid = fx(0);
    g.strokeStyle = '#c98a74';
    g.lineWidth = 4;
    g.beginPath(); g.moveTo(mid + 2, fy(1.96)); g.lineTo(mid - 4, fy(2.0)); g.stroke();
    g.strokeStyle = '#6a3434';
    g.lineWidth = 6;
    g.beginPath();
    if (c.build === 'hers') { g.moveTo(mid - 20, fy(2.2)); g.quadraticCurveTo(mid, fy(2.19), mid + 20, fy(2.205)); }
    else { g.moveTo(mid - 16, fy(2.17)); g.quadraticCurveTo(mid, fy(2.22), mid + 16, fy(2.17)); }
    g.stroke();
  });
}

function glasses(c, r) {
  const g = new THREE.Group();
  const frame = look(c.glasses, { emissive: '#401014' });
  const R = 0.024, eye = [], Z = new THREE.Vector3(0, 0, -1);
  for (const s of [-1, 1]) {
    const at = onHead(r, FRONT + s * EYE.x, EYE.th);
    const dir = at.clone().multiply(new THREE.Vector3(0.4, 0.3, 1)).normalize();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.0028, 8, 40), frame);
    ring.position.copy(at).addScaledVector(dir, 0.011);
    ring.quaternion.setFromUnitVectors(Z, dir);
    const side = new THREE.Vector3(1, 0, 0).applyQuaternion(ring.quaternion);
    eye.push({ c: ring.position, side });
    g.add(ring);
  }
  const inner = (e, s) => e.c.clone().addScaledVector(e.side, s * R);
  const [a, b] = eye;
  const bridge = new THREE.CatmullRomCurve3([inner(a, -1), a.c.clone().lerp(b.c, 0.5).add(new THREE.Vector3(0, 0.006, -0.004)), inner(b, 1)]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(bridge, 8, 0.0026, 6), frame));
  return g;
}

// polar angle of the fringe tips, left to right as you look at her.
// long over her right eye, parted and swept up on her left
const FRINGE = [[0, 1.75], [0.06, 1.5], [0.12, 1.78], [0.2, 1.45], [0.28, 1.62], [0.35, 1.4], [0.42, 1.58], [0.48, 1.42], [0.55, 1.74], [0.6, 1.25], [0.66, 1.38], [0.72, 1.12], [0.8, 1.25], [0.86, 1.05], [0.93, 1.35], [1, 1.6]];
const edge = (u) => {
  let i = 1;
  while (i < FRINGE.length - 1 && FRINGE[i][0] < u) i++;
  const [u0, a] = FRINGE[i - 1], [u1, b] = FRINGE[i];
  return a + (b - a) * (u - u0) / (u1 - u0);
};

function beanie(c, r) {
  const g = new THREE.Group();
  const dome = new THREE.SphereGeometry(0.196, 48, 20, 0, Math.PI * 2, 0, Math.PI * 0.44);
  const p = dome.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const k = 1 + 0.025 * Math.cos(Math.atan2(z, x) * 24);
    p.setX(i, x * k);
    p.setZ(i, z * k);
  }
  dome.computeVertexNormals();
  g.add(outline(new THREE.Mesh(dome, look(c.beanie)), 0.01));
  const cuff = outline(new THREE.Mesh(new THREE.TorusGeometry(0.182, 0.028, 14, 48), look(c.beanie)), 0.008);
  cuff.rotation.x = Math.PI / 2;
  cuff.position.y = 0.04;
  const pom = outline(new THREE.Mesh(new THREE.SphereGeometry(0.062, 24, 18), look(c.pom)), 0.006);
  pom.position.y = 0.22;
  g.add(cuff, pom);
  // modelled for a 0.17 head like his helmet
  g.scale.setScalar(r / 0.17);
  g.position.y = 0.03;
  g.rotation.x = 0.18;
  return g;
}

function junHair(c, r, sway) {
  const g = new THREE.Group();
  const hair = look(c.hair), sheet = hairLook(c.hair);
  const H = r * 1.045;
  g.add(outline(new THREE.Mesh(shaped(new THREE.SphereGeometry(H, 48, 14, 0, Math.PI * 2, 0, 1.0), H), hair), 0.006));
  g.add(outline(new THREE.Mesh(shaped(new THREE.SphereGeometry(H, 40, 20, Math.PI / 2 - 2, 4, 0.95, 1.1), H), hair), 0.006));
  const fringeAt = (u, v, out, lift = 0) => {
    const R = r * 1.05 + 0.006 * v * v + lift;
    return onHead(R, FRONT + (u - 0.5) * 2.7, 0.3 + v * (edge(u) - 0.3), out);
  };
  g.add(new THREE.Mesh(grid(120, 10, fringeAt), sheet));
  g.add(beanie(c, r));

  const mane = new THREE.Group();
  mane.position.set(0, 0.06, 0.02);
  mane.add(new THREE.Mesh(grid(99, 14, (u, v, out) => {
    const a = Math.PI / 2 + (u - 0.5) * 3.6;
    const tooth = 1 - Math.abs(2 * ((u * 9) % 1) - 1);
    const len = 0.4 * (0.84 + 0.16 * tooth ** 0.5);
    const R = (0.103 + 0.067 * Math.sin(Math.min(1, v * 1.5) * Math.PI / 2)) * (1 + 0.03 * Math.sin(u * Math.PI * 22) * Math.min(1, v * 3));
    const side = (2 * Math.abs(u - 0.5)) ** 2;
    return out.set(-Math.cos(a) * R, -v * len, Math.sin(a) * R + 0.12 * v * side - 0.02);
  }), sheet));
  g.add(mane);
  sway.push((k, t) => { mane.rotation.x = -0.5 * k - 0.04 * Math.sin(t * 7) * k; });

  const lockW = (w) => (t) => w * Math.min(1, 0.6 + 2 * t) * (1 - t) ** 0.7;
  for (const s of [-1, 1]) {
    const lock = new THREE.Mesh(strand([[s * 0.108, 0.03, -0.035], [s * 0.122, -0.07, -0.05], [s * 0.12, -0.18, -0.075], [s * 0.11, -0.3, -0.115]], lockW(0.03), 0.4), hair);
    g.add(outline(lock, 0.004));
    sway.push((k, t) => { lock.rotation.x = 0.06 * Math.sin(t * 5 + s) * k; });
  }
  const streak = strand([[0.03, 0.11, -0.05], [0.082, 0.088, -0.088], [0.118, 0, -0.078], [0.125, -0.1, -0.06], [0.118, -0.2, -0.065]], lockW(0.024), 0.5);
  g.add(outline(new THREE.Mesh(streak, look(c.streak)), 0.004));
  return g;
}

function hisHair(c) {
  const g = new THREE.Group();
  const hair = look(c.hair);
  for (const s of [-1, 1]) {
    const side = outline(new THREE.Mesh(capsule(0.035, 0.07), hair), 0.006);
    side.position.set(s * 0.162, 0.01, 0.01);
    g.add(side);
  }
  const shell = outline(new THREE.Mesh(new THREE.LatheGeometry(profile([[0.2, -0.04], [0.205, 0], [0.19, 0.09], [0.12, 0.18], [0, 0.205]]), 48), look(c.helmet)), 0.01);
  shell.position.y = 0.02;
  shell.rotation.x = 0.1;
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.018, 10, 48), look(INK));
  band.rotation.x = Math.PI / 2 + 0.35;
  band.position.y = 0.1;
  const lens = outline(new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.07, 48, 1, true, Math.PI - 0.95, 1.9), look('#ff9a3a', { side: THREE.DoubleSide })), 0.006);
  lens.rotation.x = 0.35;
  lens.position.y = 0.105;
  g.add(shell, band, lens);
  // modelled for a 0.17 head
  g.scale.setScalar(0.125 / 0.17);
  g.position.y = 0.022;
  return g;
}

// plan view outline, extruded, then the front bent up into the tip
function skiGeo() {
  const s = new THREE.Shape();
  s.moveTo(-0.04, -0.6);
  s.lineTo(0.04, -0.6);
  s.lineTo(0.045, 0.62);
  s.quadraticCurveTo(0.05, 0.84, 0, 0.86);
  s.quadraticCurveTo(-0.05, 0.84, -0.045, 0.62);
  s.lineTo(-0.04, -0.6);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.016, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 12, steps: 1 });
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    if (z < -0.55) p.setY(i, p.getY(i) + 1.1 * (-0.55 - z) ** 2);
  }
  return smooth(g);
}

function boot(color, buckles, k) {
  const g = new THREE.Group();
  const shoe = outline(new THREE.Mesh(smooth(roundedBox(0.13, 0.12, 0.28, 0.035, 4)), look(color)), 0.008);
  shoe.position.set(0, 0.07, -0.01);
  const cuff = outline(new THREE.Mesh(capsule(0.072, 0.06), look(color)), 0.008);
  cuff.position.y = 0.16;
  for (const y of [0.09, 0.14]) {
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.012, 0.03), look(buckles));
    buckle.position.set(0, y, -0.1);
    g.add(buckle);
  }
  g.add(shoe, cuff);
  g.scale.set(k, 0.95, k);
  return g;
}

function mitten(color) {
  const g = new THREE.Group();
  const hand = outline(new THREE.Mesh(new THREE.SphereGeometry(0.048, 20, 14), look(color)), 0.005);
  hand.scale.set(0.9, 1.2, 0.8);
  const thumb = new THREE.Mesh(capsule(0.017, 0.024), look(color));
  thumb.position.set(0.032, 0.01, -0.024);
  thumb.rotation.z = -0.6;
  g.add(hand, thumb);
  return g;
}

function jacket(c, F) {
  const g = new THREE.Group();
  const prof = profile(F.torso);
  const rAt = (y) => Math.max(...prof.map((p, i) => {
    const q = prof[i + 1];
    if (!q || (p.y - y) * (q.y - y) > 0) return 0;
    return p.x + (q.x - p.x) * (y - p.y) / ((q.y - p.y) || 1);
  }));
  const bust = (v) => {
    v.z *= F.depth;
    if (F.bust && v.z < 0 && v.y > 0.22 && v.y < 0.4) v.z -= F.bust * Math.sin(Math.PI * (v.y - 0.22) / 0.18) ** 2 * Math.max(0, Math.cos(Math.atan2(v.x, -v.z))) ** 2;
    return v;
  };
  const geo = new THREE.LatheGeometry(prof, 48);
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...bust(v.fromBufferAttribute(p, i)).toArray());
  g.add(outline(new THREE.Mesh(smooth(geo, 1.2), look(c.jacket)), 0.01));
  const band = (y, tube) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(rAt(y), tube, 8, 48), look(c.trim));
    m.rotation.x = Math.PI / 2;
    m.scale.y = F.depth;
    m.position.y = y;
    return m;
  };
  g.add(band(0, 0.016));
  if (F.bust) g.add(band(0.185, 0.011));
  const zip = new THREE.CatmullRomCurve3(Array.from({ length: 12 }, (_, i) => {
    const y = 0.01 + i * 0.033;
    return bust(new THREE.Vector3(0, y, -rAt(y))).add(new THREE.Vector3(0, 0, -0.004));
  }));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(zip, 24, 0.0045, 6), look(c.trim)));
  // collar left open at the front, the choker shows
  const collar = outline(new THREE.Mesh(new THREE.TorusGeometry(F.neck + 0.03, 0.02, 10, 32, Math.PI * 1.6), look(c.jacket)), 0.006);
  collar.rotation.set(Math.PI / 2, 0, -Math.PI * 0.3);
  collar.scale.y = 0.9;
  collar.position.y = 0.44;
  g.add(collar);
  return g;
}

// skates: blades instead of skis and no poles, the market rink
export function skier(c, { skates = false } = {}) {
  const F = FRAMES[c.build];
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const body = new THREE.Group();
  root.add(body);
  const shins = [], knees = [], shoulders = [], poles = [], sway = [], feet = [];
  const ski = skates ? new THREE.BoxGeometry(0.014, 0.035, 0.3) : skiGeo();
  for (const side of [-1, 1]) {
    const x = side * F.hip;
    const s = outline(new THREE.Mesh(ski, look(skates ? '#d8dee8' : c.skis)), 0.006);
    s.position.set(x, skates ? -0.01 : 0.006, skates ? 0 : -0.1);
    const b = boot(c.boots, c.buckles, F.boot);
    b.position.x = x;
    const shin = new THREE.Group();
    shin.position.set(x, 0.14, 0);
    const calf = outline(new THREE.Mesh(capsule(F.calf, LEG - 0.1), look(c.pants)), 0.008);
    calf.position.y = LEG / 2;
    const knee = new THREE.Group();
    knee.position.y = LEG;
    const thigh = outline(new THREE.Mesh(capsule(F.thigh, LEG - 0.1), look(c.pants)), 0.008);
    thigh.position.y = LEG / 2;
    knee.add(thigh);
    shin.add(calf, knee);
    body.add(s, b, shin);
    shins.push(shin);
    knees.push(knee);
    feet.push({ side, x, parts: [s, b, shin] });
  }
  const torso = new THREE.Group();
  const seat = outline(new THREE.Mesh(new THREE.SphereGeometry(F.hip + F.thigh, 32, 16), look(c.pants)), 0.008);
  seat.scale.set(1, 0.55, F.depth * 1.05);
  seat.position.y = -0.02;
  torso.add(seat, jacket(c, F));
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(F.neck, F.neck * 1.1, 0.1, 16), skin(c.skin));
  neck.position.y = 0.48;
  torso.add(neck);
  const r = F.head;
  const head = new THREE.Group();
  head.position.y = 0.6;
  const skull = outline(new THREE.Mesh(shaped(new THREE.SphereGeometry(r, 48, 36), r), skin(c.skin)), 0.007);
  const fr = r * 1.012;
  const face = new THREE.Mesh(
    shaped(new THREE.SphereGeometry(fr, 40, 32, FRONT - FW / 2, FW, F0, FH), fr),
    new THREE.MeshBasicMaterial({ map: faceTex(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
  head.add(skull, face);
  if (c.build === 'hers') {
    head.add(junHair(c, r, sway), glasses(c, r));
    const choker = new THREE.Mesh(new THREE.TorusGeometry(F.neck + 0.004, 0.007, 8, 32), look(INK));
    choker.rotation.x = Math.PI / 2;
    choker.position.y = 0.47;
    const bell = outline(new THREE.Mesh(new THREE.SphereGeometry(0.013, 16, 12), look(c.bell, { emissive: '#5a4010' })), 0.003);
    bell.position.set(0, 0.452, -F.neck - 0.012);
    torso.add(choker, bell);
  } else {
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 10), skin(c.skin));
      ear.position.set(s * r * 0.98, -0.01, 0);
      ear.scale.z = 0.6;
      head.add(ear);
    }
    head.add(hisHair(c));
  }
  torso.add(head);
  for (const side of [-1, 1]) {
    const sh = new THREE.Group();
    sh.position.set(side * F.shoulder, 0.385, 0);
    sh.rotation.z = side * 0.12;
    const pad = outline(new THREE.Mesh(new THREE.SphereGeometry(F.arm * 1.22, 20, 14), look(c.jacket)), 0.008);
    const upper = outline(new THREE.Mesh(capsule(F.arm, 0.11), look(c.jacket)), 0.008);
    upper.position.y = -0.09;
    const elbow = new THREE.Group();
    elbow.position.y = -0.19;
    elbow.rotation.x = 0.5;
    const fore = outline(new THREE.Mesh(capsule(F.arm * 0.9, 0.1), look(c.jacket)), 0.008);
    fore.position.y = -0.08;
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(F.arm * 0.92, 0.012, 8, 20), look(c.trim));
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.15;
    const hand = mitten(c.gloves);
    hand.position.y = -0.19;
    const pole = new THREE.Group();
    pole.position.y = -0.2;
    const grip = new THREE.Mesh(capsule(0.02, 0.08), look(INK));
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.008, 1.1, 10), look('#c8ccd4'));
    stick.position.y = -0.55;
    const basket = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.007, 8, 20), look(INK));
    basket.rotation.x = Math.PI / 2;
    basket.position.y = -1.0;
    pole.add(grip, stick, basket);
    elbow.add(fore, cuff, hand);
    if (!skates) elbow.add(pole);
    sh.add(pad, upper, elbow);
    torso.add(sh);
    shoulders.push(sh);
    poles.push(pole);
  }
  body.add(torso);

  function pose(k, lean, t, more = { twist: 0, plant: null, spread: 0, pizza: 0, narrow: 0 }) {
    const a = 0.35 + 0.55 * k;
    for (const s of shins) s.rotation.x = -a;
    for (const n of knees) n.rotation.x = 2 * a;
    torso.position.y = 0.14 + 2 * LEG * Math.cos(a);
    torso.rotation.x = -(0.2 + 0.6 * k);
    head.rotation.x = (0.2 + 0.6 * k) * 0.8;
    for (const f of feet) {
      for (const p of f.parts) p.position.x = f.x * (1 - 0.3 * (more.narrow || 0)) + f.side * 0.12 * (more.pizza || 0);
      f.parts[0].rotation.y = f.parts[1].rotation.y = f.side * 0.22 * (more.pizza || 0);
    }
    torso.rotation.y = more.twist;
    torso.rotation.z = lean * 0.3;
    shoulders.forEach((s, i) => {
      const side = i ? 1 : -1;
      s.rotation.x = 0.3 + 0.9 * k + (more.plant?.side === side ? 0.15 * Math.sin(Math.PI * more.plant.k) : 0);
      s.rotation.z = side * (0.12 + more.spread);
    });
    poles.forEach((p, i) => { p.rotation.x = -(1.4 + 0.7 * k) + (more.plant?.side === (i ? 1 : -1) ? 0.8 * Math.sin(Math.PI * more.plant.k) : 0); });
    body.rotation.z = -lean;
    for (const f of sway) f(k, t);
  }
  return { root, pose };
}
