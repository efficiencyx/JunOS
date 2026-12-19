// the kitchen at home, the counter seen from where he stands. his
// stations on the left, hers on the right of the hob. counter top
// is y 0, the wall is z -0.6

import { THREE, mat, outline, roundedBox, canvasTex, blob } from '../trip/three-stage.js?v=5';
import { dress } from '../holiday/decor3d.js?v=1';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ease = (k) => 1 - Math.exp(-k);

// floors float a few mm over the counter (y 0) and the burner rings (0.0125).
// flush, the floors z-fight them and flicker
export const SPOTS = {
  board: V(-0.5, 0.025, 0.02), bowl: V(-1.12, 0.003, -0.02), cup: V(0.1, 0.003, -0.06), jug: V(0.3, 0.003, -0.08),
  pan: V(0.68, 0.016, -0.1), herHob: V(1.22, 0.016, -0.1), herBowl: V(1.78, 0.003, 0), plate: V(0.2, 0.003, 0.14),
};
const VIEWS = {
  wide: [V(0.3, 0.95, 1.55), V(0.3, 0.08, -0.3)],
  board: [V(-0.5, 0.58, 0.5), V(-0.5, 0.02, -0.03)],
  bowl: [V(-1.12, 0.5, 0.46), V(-1.12, 0.08, -0.04)],
  cup: [V(0.18, 0.42, 0.5), V(0.18, 0.09, -0.07)],
  drain: [V(0.2, 0.55, 0.66), V(0.2, 0.12, -0.06)],
  pan: [V(0.68, 0.58, 0.46), V(0.7, 0.03, -0.1)],
  fry: [V(0.68, 0.62, 0.62), V(0.68, 0.03, 0.02)],
  her: [V(1.4, 0.75, 0.82), V(1.45, 0.04, -0.1)],
  plate: [V(0.2, 0.45, 0.6), V(0.2, 0.04, 0.12)],
};

const tex = (w, h, paint, rx, ry) => {
  const t = canvasTex(w, h, paint, rx, ry);
  if (rx) t.anisotropy = 8;
  return t;
};

function grain(rand, base, dark, light) {
  return tex(512, 128, (g) => {
    g.fillStyle = base;
    g.fillRect(0, 0, 512, 128);
    for (let i = 0; i < 70; i++) {
      g.strokeStyle = rand() < 0.5 ? dark : light;
      g.globalAlpha = 0.25 + rand() * 0.35;
      g.lineWidth = 0.6 + rand() * 1.6;
      const y = rand() * 128;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= 512; x += 32) g.lineTo(x, y + Math.sin(x * 0.02 + i) * 3 * rand());
      g.stroke();
    }
    g.globalAlpha = 1;
  });
}

export const lathe = (pts, seg = 32) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);


const STEEL = () => mat('#c9ccd2', {  });
const CERAMIC = (c) => mat(c, { side: THREE.DoubleSide });

export function pan() {
  const g = new THREE.Group();
  const body = outline(new THREE.Mesh(lathe([[0, 0], [0.13, 0], [0.15, 0.012], [0.16, 0.045], [0.166, 0.05]]), mat('#34353c', { side: THREE.DoubleSide })), 0.005);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.02, 0.034), mat('#1c1c1e', {  }));
  handle.position.set(0.27, 0.05, 0.08);
  handle.rotation.y = -0.3;
  g.add(body, handle);
  return g;
}

export function pot() {
  const g = new THREE.Group();
  g.add(outline(new THREE.Mesh(lathe([[0, 0], [0.12, 0], [0.126, 0.006], [0.126, 0.15], [0.132, 0.155]]), mat('#e05a5a', { side: THREE.DoubleSide })), 0.005));
  const lid = new THREE.Group();
  lid.add(new THREE.Mesh(lathe([[0, 0.03], [0.06, 0.025], [0.13, 0.004], [0.136, 0]]), mat('#e05a5a', { side: THREE.DoubleSide })));
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 8), mat('#3a2a20'));
  knob.position.y = 0.04;
  lid.add(knob);
  lid.position.set(0.3, 0, 0.08);
  g.add(lid);
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.006, 6, 12, Math.PI), STEEL());
    h.position.set(s * 0.135, 0.12, 0);
    h.rotation.set(Math.PI / 2, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2);
    g.add(h);
  }
  return g;
}

export const bowlGeo = () => lathe([[0, 0], [0.055, 0], [0.095, 0.03], [0.125, 0.075], [0.13, 0.085]]);

function whisk() {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.12, 8), mat('#2a2a30'));
  handle.position.y = 0.16;
  g.add(handle);
  for (let i = 0; i < 4; i++) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.0015, 4, 20), STEEL());
    loop.scale.y = 1.8;
    loop.position.y = 0.06;
    loop.rotation.y = i * Math.PI / 4;
    g.add(loop);
  }
  return g;
}

const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const zig = (w, y) => Array.from({ length: 7 }, (_, i) => V(-w + i * w / 3, y, i % 2 ? 0.6 * w : -0.6 * w));

function drizzle(g, pts, color, r) {
  const m = mat(color, { emissive: color, emissiveIntensity: 0.2 });
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.2), 160, r, 8), m));
  for (const end of [pts[0], pts[pts.length - 1]]) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 6), m);
    cap.position.copy(end);
    g.add(cap);
  }
}

export function dish(key, rand, bare) {
  const g = new THREE.Group();
  g.add(outline(new THREE.Mesh(lathe([[0, 0], [0.1, 0], [0.11, 0.006], [0.15, 0.018], [0.156, 0.021]], 64), CERAMIC('#f7f4ee')), 0.003));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.147, 0.0022, 6, 72), mat('#7fa8d8'));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.0185;
  g.add(rim);
  const add = (geo, c, x, y, z, extra) => {
    const m = new THREE.Mesh(geo, mat(c, extra));
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  if (key === 'omurice') {
    const geo = new THREE.SphereGeometry(1, 72, 36);
    const p = geo.attributes.position;
    const gold = new THREE.Color('#f6c840'), brown = new THREE.Color('#d08a2c'), c = new THREE.Color();
    const col = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      let y = p.getY(i);
      const taper = 1 - 0.35 * x * x;
      if (y < 0) y *= 0.2;
      y += 0.04 * Math.sin(x * 9 + z * 5) * Math.max(0, y);
      p.setXYZ(i, x * 0.105, y * taper * 0.05, z * taper * 0.066);
      const toast = y > 0.2 ? Math.max(0, Math.sin(x * 7.3 + z * 11.1) * Math.sin(z * 5.7 - x * 3.1)) * 0.7 : 0;
      c.copy(gold).lerp(brown, toast);
      col.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const egg = outline(new THREE.Mesh(geo, mat('#ffffff', { vertexColors: true })), 0.0025);
    egg.position.y = 0.016;
    g.add(egg);
    const top = (x, z) => {
      const t = 1 - 0.35 * (x / 0.105) ** 2;
      return 0.016 + 0.05 * t * Math.sqrt(Math.max(0, 1 - (x / 0.105) ** 2 - (z / (0.066 * t)) ** 2)) + 0.004;
    };
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const x = -0.072 + i * 0.012;
      const z = (i % 2 ? 0.022 : -0.022) * (1 - 0.5 * (x / 0.08) ** 2);
      pts.push(V(x, top(x, z), z));
    }
    if (!bare) drizzle(g, pts, '#d0141e', 0.0055);
    const grains = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.0034, 0.006, 3, 8), mat('#e66a2c'), 80);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = V(1, 1, 1);
    for (let i = 0; i < 80; i++) {
      const a = rand() * Math.PI * 2, k = 0.92 + rand() * 0.16;
      e.set(rand() * 3, rand() * 3, rand() * 3);
      grains.setMatrixAt(i, m.compose(V(Math.cos(a) * 0.104 * k, 0.012 + rand() * 0.006, Math.sin(a) * 0.066 * k), q.setFromEuler(e), one));
    }
    g.add(grains);
    for (let i = 0; i < 4; i++) {
      const leaf = add(new THREE.SphereGeometry(0.009, 12, 8), i % 2 ? '#3e8a3a' : '#56a44a', 0.11 + Math.cos(i * 1.7) * 0.01, 0.024, 0.05 + Math.sin(i * 1.7) * 0.01);
      leaf.scale.set(1, 0.45, 1.3);
      leaf.rotation.y = i;
    }
  } else if (key === 'curry') {
    const rice = add(new THREE.SphereGeometry(0.06, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), '#f6f3ea', -0.045, 0.012, 0, {  });
    rice.scale.y = 0.75;
    const sauce = add(new THREE.CylinderGeometry(0.085, 0.085, 0.01, 32), '#8a4a14', 0.04, 0.018, 0.01, {  });
    sauce.scale.z = 0.8;
    for (let i = 0; i < 9; i++) {
      add(new THREE.BoxGeometry(0.016, 0.014, 0.016), i % 3 ? '#e4781e' : '#6a3a1c', 0.02 + rand() * 0.07, 0.026, -0.04 + rand() * 0.08).rotation.y = rand() * 3;
    }
  } else if (key === 'pancakes') {
    for (let i = 0; i < 3; i++) add(new THREE.CylinderGeometry(0.075, 0.072, 0.016, 32), i === 2 ? '#d38a3c' : '#c97e34', (rand() - 0.5) * 0.008, 0.02 + i * 0.016, (rand() - 0.5) * 0.008, {  });
    add(new THREE.CylinderGeometry(0.06, 0.06, 0.004, 32), '#a85a10', 0, 0.068, 0, { transparent: true, opacity: 0.85 });
    for (let i = 0; i < 4; i++) {
      const b = add(new THREE.ConeGeometry(0.012, 0.022, 10), '#d8222e', Math.cos(i * 1.6) * 0.03, 0.078, Math.sin(i * 1.6) * 0.03, {  });
      b.rotation.set(Math.PI / 2, 0, i);
    }
  } else if (key === 'carbonara') {
    for (let i = 0; i < 26; i++) {
      const pts = [];
      let a = rand() * 6.28, r = 0.01 + rand() * 0.06;
      for (let j = 0; j < 6; j++) { pts.push(V(Math.cos(a) * r, 0.015 + rand() * 0.03, Math.sin(a) * r)); a += 0.7 + rand() * 0.5; r = Math.min(0.085, r + (rand() - 0.4) * 0.02); }
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.0032, 5), '#f1d482', 0, 0, 0, {  });
    }
    for (let i = 0; i < 8; i++) add(new THREE.BoxGeometry(0.014, 0.01, 0.014), '#b8563e', (rand() - 0.5) * 0.1, 0.05, (rand() - 0.5) * 0.1).rotation.y = rand() * 3;
  } else if (key === 'onigiri') {
    const tri = new THREE.Shape();
    const c = [[0, 0.05], [-0.045, -0.03], [0.045, -0.03]];
    tri.moveTo(...mid(c[2], c[0]));
    for (let i = 0; i < 3; i++) tri.quadraticCurveTo(...c[i], ...mid(c[i], c[(i + 1) % 3]));
    const geo = new THREE.ExtrudeGeometry(tri, { depth: 0.022, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 3, curveSegments: 6 });
    geo.translate(0, 0.03, -0.011);
    for (const [x, ry] of [[-0.05, 0.3], [0.05, -0.3]]) {
      const ball = new THREE.Group();
      ball.add(outline(new THREE.Mesh(geo, mat('#f8f6f0')), 0.002));
      const nori = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.036, 0.044), mat('#1e2a1e'));
      nori.position.y = 0.012;
      ball.add(nori);
      ball.position.set(x, 0.012, -0.02);
      ball.rotation.y = ry;
      g.add(ball);
    }
    for (let i = 0; i < 5; i++) {
      const cu = add(new THREE.CylinderGeometry(0.014, 0.014, 0.004, 16), '#e8f0c8', -0.04 + i * 0.02, 0.02 + i * 0.001, 0.08);
      cu.rotation.x = 0.3;
      const skin = add(new THREE.TorusGeometry(0.014, 0.0018, 4, 16), '#4f8a34', cu.position.x, cu.position.y, cu.position.z);
      skin.rotation.x = Math.PI / 2 + 0.3;
    }
  } else if (key === 'gyoza') {
    add(new THREE.BoxGeometry(0.22, 0.004, 0.08), '#c07a38', 0, 0.02, 0);
    for (let i = 0; i < 5; i++) {
      const dumpling = add(new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), i % 2 ? '#f0dcb0' : '#ecd4a4', -0.084 + i * 0.042, 0.022, 0);
      dumpling.scale.set(0.022, 0.022, 0.042);
      dumpling.rotation.y = 0.15;
    }
    const soy = add(bowlGeo(), '#2a2a30', 0.1, 0.02, 0.09, { side: THREE.DoubleSide });
    soy.scale.setScalar(0.25);
    add(new THREE.CircleGeometry(0.026, 20), '#3a1a0a', 0.1, 0.035, 0.09).rotation.x = -Math.PI / 2;
  } else if (key === 'pizza') {
    add(new THREE.CylinderGeometry(0.135, 0.13, 0.014, 48), '#e0a860', 0, 0.025, 0);
    add(new THREE.CylinderGeometry(0.118, 0.118, 0.004, 48), '#c8301e', 0, 0.033, 0);
    for (let i = 0; i < 14; i++) {
      const a = rand() * 6.28, r = Math.sqrt(rand()) * 0.1;
      add(new THREE.SphereGeometry(0.02, 10, 6), '#f6e8b0', Math.cos(a) * r, 0.034, Math.sin(a) * r).scale.set(1, 0.2, 1);
    }
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05 + rand() * 0.4, r = 0.04 + rand() * 0.05;
      const m = add(new THREE.CylinderGeometry(0.016, 0.016, 0.004, 16, 1, false, 0, Math.PI), '#b89878', Math.cos(a) * r, 0.04, Math.sin(a) * r);
      m.rotation.y = rand() * 6;
    }
    for (let i = 0; i < 3; i++) add(new THREE.SphereGeometry(0.012, 10, 6), '#3e8a3a', Math.cos(i * 2.1) * 0.05, 0.04, Math.sin(i * 2.1) * 0.05).scale.set(1, 0.25, 0.6);
  } else if (key === 'tempura') {
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.07, 4, 10), mat('#d8a048'));
      body.rotation.z = Math.PI / 2;
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.024, 6), mat('#e0482a'));
      tail.rotation.z = Math.PI / 2;
      tail.position.x = 0.058;
      s.add(body, tail);
      s.position.set(-0.01 + i * 0.012, 0.034, -0.05 + i * 0.04);
      s.rotation.y = 0.5 - i * 0.15;
      g.add(s);
    }
    for (let i = 0; i < 3; i++) add(new THREE.BoxGeometry(0.06, 0.012, 0.012), '#e09040', -0.08, 0.028 + i * 0.01, 0.03 + i * 0.004).rotation.y = 0.8 + i * 0.2;
    add(new THREE.SphereGeometry(0.02, 12, 8), '#f4f2ea', 0.09, 0.026, 0.06).scale.y = 0.6;
  } else if (key === 'ramen') {
    const b = add(bowlGeo(), '#b8382a', 0, 0.018, 0, { side: THREE.DoubleSide });
    b.scale.set(1.05, 1, 1.05);
    add(new THREE.CircleGeometry(0.125, 40), '#c08a4a', 0, 0.075, 0).rotation.x = -Math.PI / 2;
    for (let i = 0; i < 10; i++) {
      const pts = [];
      for (let j = 0; j < 5; j++) pts.push(V(-0.08 + j * 0.035, 0.077, -0.06 + i * 0.008 + Math.sin(j * 2 + i) * 0.01));
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.0028, 5), '#f0dc90', 0, 0, 0);
    }
    for (const x of [0.03, 0.06]) {
      add(new THREE.CylinderGeometry(0.035, 0.035, 0.006, 24), '#c8806a', x, 0.08, 0.04).rotation.set(0.2, 0, 0.1);
    }
    for (const x of [-0.05, -0.02]) {
      const egg = add(new THREE.SphereGeometry(0.02, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#f8f4ea', x, 0.076, 0.05);
      egg.scale.y = 0.6;
      add(new THREE.SphereGeometry(0.009, 12, 6), '#f0a020', x, 0.084, 0.05).scale.y = 0.5;
    }
    for (let i = 0; i < 10; i++) add(new THREE.TorusGeometry(0.005, 0.002, 4, 10), '#7cb85a', 0.04 + rand() * 0.05, 0.08, -0.04 + rand() * 0.05).rotation.x = Math.PI / 2;
    add(new THREE.BoxGeometry(0.05, 0.06, 0.002), '#1e2a1e', 0.09, 0.1, -0.06).rotation.set(-0.4, 0, 0);
  } else if (key === 'crepes') {
    add(new THREE.CylinderGeometry(0.12, 0.12, 0.01, 40, 1, false, -Math.PI / 2, Math.PI), '#e8c07a', 0, 0.025, -0.06);
    for (let i = 0; i < 3; i++) add(new THREE.ConeGeometry(0.012, 0.022, 10), '#d8222e', 0.09 + i * 0.01, 0.03, 0.06 - i * 0.03).rotation.set(Math.PI / 2, 0, i);
    if (!bare) drizzle(g, zig(0.09, 0.034), '#4a2414', 0.003);
  } else if (key === 'burger') {
    const bun = (y, top) => {
      const m = add(new THREE.SphereGeometry(0.05, 24, 10, 0, Math.PI * 2, top ? 0 : Math.PI / 2, Math.PI / 2), '#d89a50', -0.04, y, 0);
      m.scale.y = top ? 0.6 : 0.25;
      return m;
    };
    bun(0.03, false);
    add(new THREE.CylinderGeometry(0.052, 0.05, 0.018, 28), '#5a3020', -0.04, 0.04, 0);
    add(new THREE.BoxGeometry(0.075, 0.004, 0.075), '#f2c030', -0.04, 0.051, 0).rotation.y = 0.4;
    add(new THREE.CylinderGeometry(0.044, 0.044, 0.006, 24), '#e0402a', -0.04, 0.056, 0);
    add(new THREE.CylinderGeometry(0.056, 0.056, 0.004, 12), '#6aa84a', -0.04, 0.061, 0);
    bun(0.062, true);
    for (let i = 0; i < 8; i++) add(new THREE.SphereGeometry(0.003, 6, 4), '#f6efd8', -0.04 + Math.cos(i * 2.3) * 0.025, 0.09, Math.sin(i * 2.3) * 0.02).scale.set(1, 0.5, 1.6);
    for (let i = 0; i < 12; i++) add(new THREE.BoxGeometry(0.06, 0.008, 0.008), '#e8b850', 0.08 + (rand() - 0.5) * 0.04, 0.024 + (i % 3) * 0.008, (rand() - 0.5) * 0.08).rotation.y = rand() * 3;
  } else if (key === 'okonomiyaki') {
    add(new THREE.CylinderGeometry(0.12, 0.115, 0.024, 40), '#c88a48', 0, 0.03, 0);
    add(new THREE.CylinderGeometry(0.108, 0.108, 0.003, 40), '#5a2a14', 0, 0.043, 0);
    if (!bare) {
      const z = zig(0.08, 0.047);
      drizzle(g, z, '#f6f0dc', 0.0025);
      drizzle(g, z.map(p => V(p.z, p.y, p.x)), '#f6f0dc', 0.0025);
    }
    for (let i = 0; i < 30; i++) add(new THREE.BoxGeometry(0.004, 0.001, 0.004), '#3e7a3a', (rand() - 0.5) * 0.17, 0.047, (rand() - 0.5) * 0.17);
    for (let i = 0; i < 10; i++) add(new THREE.BoxGeometry(0.014, 0.001, 0.01), '#e8b8a0', (rand() - 0.5) * 0.1, 0.05, (rand() - 0.5) * 0.1).rotation.set(rand(), rand() * 3, rand());
  } else if (key === 'gingerbread') {
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1, x = Math.cos(a) * 0.06, z = Math.sin(a) * 0.06;
      const body = add(new THREE.CylinderGeometry(0.035, 0.035, 0.012, 24), '#b8743a', x, 0.026, z);
      body.scale.z = 1.35;
      add(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 20), '#b8743a', x, 0.026, z - 0.052);
      for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.004, 8, 6), '#3a1c0c', x + s * 0.008, 0.034, z - 0.056);
      if (!bare) add(new THREE.TorusGeometry(0.03, 0.0025, 6, 28), '#fbfaf4', x, 0.033, z).rotation.x = Math.PI / 2;
    }
  } else if (key === 'roast') {
    const bird = add(new THREE.SphereGeometry(0.07, 32, 20), '#c07a3a', 0, 0.06, 0);
    bird.scale.set(1.25, 0.75, 1);
    for (const s of [-1, 1]) add(new THREE.CapsuleGeometry(0.018, 0.05, 4, 10), '#a8602a', s * 0.05, 0.05, 0.07).rotation.set(1.2, 0, s * 0.4);
    for (let i = 0; i < 8; i++) add(new THREE.CylinderGeometry(0.008, 0.006, 0.03, 8), '#f0821e', Math.cos(i * 0.8) * 0.12, 0.026, Math.sin(i * 0.8) * 0.11).rotation.set(Math.PI / 2, 0, i);
    if (!bare) add(new THREE.SphereGeometry(0.071, 32, 20, 0, Math.PI * 2, 0, 1.1), '#8a3a10', 0, 0.062, 0, { transparent: true, opacity: 0.55 }).scale.set(1.25, 0.75, 1);
  } else if (key === 'yulelog') {
    const log = add(new THREE.CylinderGeometry(0.045, 0.045, 0.2, 28), '#4a2414', 0, 0.065, 0);
    log.rotation.z = Math.PI / 2;
    for (const s of [-1, 1]) {
      const end = add(new THREE.CircleGeometry(0.044, 28), '#e9c48a', s * 0.101, 0.065, 0, { side: THREE.DoubleSide });
      end.rotation.y = Math.PI / 2;
      add(new THREE.TorusGeometry(0.022, 0.006, 6, 24), '#3a1c0c', s * 0.102, 0.065, 0).rotation.y = Math.PI / 2;
    }
    if (!bare) for (let i = 0; i < 7; i++) add(new THREE.BoxGeometry(0.004, 0.003, 0.09), '#2a1008', -0.08 + i * 0.027, 0.11, 0).rotation.x = 0.2 * (i % 2 ? 1 : -1);
    for (let i = 0; i < 3; i++) add(new THREE.SphereGeometry(0.008, 10, 8), '#c81e2a', -0.02 + i * 0.012, 0.115, 0.02 + (i % 2) * 0.01);
    for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.014, 10, 6), '#2e6a2a', s * 0.02 - 0.005, 0.112, 0.012).scale.set(1.6, 0.3, 0.7);
  }
  return g;
}

const HANDOFF = { salt: ['#f4f4f0', '#9aa0a8'], pepper: ['#3a3430', '#9aa0a8'], soy: ['#2a1a12', '#d82a2a'], oil: ['#e8c050', '#3a6a3a'] };

function handoff(item) {
  const g = new THREE.Group();
  if (item === 'lid') {
    g.add(new THREE.Mesh(lathe([[0, 0.03], [0.06, 0.025], [0.13, 0.004], [0.136, 0]]), mat('#e05a5a', { side: THREE.DoubleSide })));
  } else if (item === 'towel') {
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.08), mat('#f2ece2')));
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.122, 0.022, 0.012), mat('#c84a4a'));
    g.add(stripe);
  } else {
    const [body, cap] = HANDOFF[item];
    const tall = item === 'soy' || item === 'oil';
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, tall ? 0.12 : 0.07, 14), mat(body, tall ? { transparent: true, opacity: 0.9 } : {}));
    b.position.y = tall ? 0.06 : 0.035;
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.025, 12), mat(cap));
    c.position.y = (tall ? 0.12 : 0.07) + 0.012;
    g.add(b, c);
  }
  return g;
}

export function kitchen(s, rand) {
  const { world, camera, sun, hemi } = s;
  hemi.color.set('#fff0dc');
  hemi.groundColor.set('#8a6a50');
  hemi.intensity = 1.0;
  sun.color.set('#ffd9b0');
  sun.intensity = 1.2;
  sun.position.set(-1.6, 2.8, 2.4);
  const lamp = new THREE.PointLight('#ffcf98', 1.6, 4, 1.6);
  lamp.position.set(0.3, 1.3, 0.35);
  world.add(lamp);

  const add = (geo, m, x, y, z, parent = world) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };

  const top = grain(rand, '#c89464', '#8a5a34', '#e0b484');
  top.wrapS = top.wrapT = THREE.RepeatWrapping;
  top.repeat.set(3, 1);
  add(new THREE.BoxGeometry(4.6, 0.05, 1), mat('#ffffff', { map: top,  }), 0.25, -0.025, -0.1);
  add(new THREE.BoxGeometry(4.6, 0.86, 0.94), mat('#4f6b62', {  }), 0.25, -0.48, -0.12);
  for (let x = -1.6; x <= 2.2; x += 0.6) add(new THREE.BoxGeometry(0.14, 0.014, 0.02), STEEL(), x, -0.12, 0.36);

  const tiles = tex(256, 256, (g) => {
    g.fillStyle = '#cfc6b8';
    g.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 8; row++) {
      for (let col = -1; col < 5; col++) {
        const x = col * 64 + (row % 2) * 32, y = row * 32;
        const l = 92 + Math.floor(rand() * 5);
        g.fillStyle = `hsl(38 30% ${l}%)`;
        g.fillRect(x + 2, y + 2, 60, 28);
        g.fillStyle = '#ffffff55';
        g.fillRect(x + 4, y + 4, 56, 4);
      }
    }
  }, 6, 1.4);
  add(new THREE.PlaneGeometry(4.6, 0.72), mat('#ffffff', { map: tiles,  }), 0.25, 0.36, -0.6);
  add(new THREE.PlaneGeometry(4.6, 1.8), mat('#e6d3bd', {  }), 0.25, 1.62, -0.6);

  const sky = tex(256, 160, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 160);
    grad.addColorStop(0, '#5b6fb4');
    grad.addColorStop(0.55, '#e99a86');
    grad.addColorStop(1, '#ffd29a');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 160);
    for (let x = 0; x < 256;) {
      const w = 14 + rand() * 26, h = 20 + rand() * 50;
      g.fillStyle = '#3b3550';
      g.fillRect(x, 160 - h, w, h);
      for (let i = 0; i < 6; i++) if (rand() < 0.6) { g.fillStyle = '#ffd98a'; g.fillRect(x + 2 + rand() * (w - 5), 160 - h + 4 + rand() * (h - 8), 2, 2); }
      x += w + 2;
    }
  });
  add(new THREE.PlaneGeometry(1.1, 0.62), new THREE.MeshBasicMaterial({ map: sky, toneMapped: false }), -0.35, 1.08, -0.595);
  const frame = mat('#f2ece2', {  });
  for (const [w, h, x, y] of [[1.2, 0.05, -0.35, 0.77], [1.2, 0.05, -0.35, 1.39], [0.05, 0.66, -0.93, 1.08], [0.05, 0.66, 0.23, 1.08], [0.03, 0.62, -0.35, 1.08]]) add(new THREE.BoxGeometry(w, h, 0.05), frame, x, y, -0.6);
  add(new THREE.BoxGeometry(1.26, 0.03, 0.12), frame, -0.35, 0.75, -0.56);

  add(new THREE.BoxGeometry(1.1, 0.03, 0.22), mat('#8a5a34', {  }), 1.45, 0.98, -0.49);
  const JARS = ['#d8a24a', '#9c3b2a', '#e8e0cc', '#5a7a3a', '#c86a2a'];
  for (let i = 0; i < 5; i++) {
    const h = 0.1 + rand() * 0.08;
    add(new THREE.CylinderGeometry(0.04, 0.04, h, 18), mat('#ffffff', { transparent: true, opacity: 0.35,  }), 1.0 + i * 0.2, 0.995 + h / 2, -0.48);
    add(new THREE.CylinderGeometry(0.036, 0.036, h * 0.7, 16), mat(JARS[i], {  }), 1.0 + i * 0.2, 0.995 + h * 0.35, -0.48);
    add(new THREE.CylinderGeometry(0.042, 0.042, 0.02, 18), mat('#3a2a20', {  }), 1.0 + i * 0.2, 0.995 + h + 0.01, -0.48);
  }
  const rail = add(new THREE.CylinderGeometry(0.008, 0.008, 1, 8), STEEL(), 1.1, 0.62, -0.57);
  rail.rotation.z = Math.PI / 2;
  const ladle = new THREE.Group();
  add(new THREE.BoxGeometry(0.014, 0.26, 0.006), STEEL(), 0, -0.13, 0, ladle);
  add(new THREE.SphereGeometry(0.04, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), STEEL(), 0, -0.27, 0.01, ladle);
  ladle.position.set(0.8, 0.61, -0.56);
  const turner = new THREE.Group();
  add(new THREE.BoxGeometry(0.014, 0.22, 0.006), mat('#2a2a30'), 0, -0.11, 0, turner);
  add(new THREE.BoxGeometry(0.07, 0.09, 0.004), STEEL(), 0, -0.26, 0, turner);
  turner.position.set(1.05, 0.61, -0.56);
  const hanging = whisk();
  hanging.rotation.z = Math.PI;
  hanging.position.set(1.3, 0.83, -0.55);
  world.add(ladle, turner, hanging);

  const plant = new THREE.Group();
  add(new THREE.CylinderGeometry(0.07, 0.055, 0.12, 18), mat('#b8603a', {  }), 0, 0.06, 0, plant);
  for (let i = 0; i < 9; i++) {
    const leaf = add(new THREE.SphereGeometry(0.05, 10, 6), mat(i % 2 ? '#3e7a3a' : '#4f8f44', {  }), Math.cos(i * 2.4) * 0.04, 0.16 + (i % 3) * 0.03, Math.sin(i * 2.4) * 0.04, plant);
    leaf.scale.set(0.5, 1.4, 0.25);
    leaf.rotation.set(Math.sin(i) * 0.6, i * 2.4, Math.cos(i) * 0.5);
  }
  plant.position.set(-1.75, 0, -0.38);
  dress('cook', world);
  world.add(plant);

  add(new THREE.BoxGeometry(1.15, 0.012, 0.6), mat('#121316', {  }), 0.95, 0.006, -0.1);
  const rings = {};
  for (const [who, x] of [['me', 0.68], ['her', 1.22]]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.13, 40), new THREE.MeshBasicMaterial({ color: '#2a2a2e', toneMapped: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.0125, -0.1);
    world.add(ring);
    rings[who] = { ring, on: 0, want: 0 };
  }
  const glowOff = new THREE.Color('#2a2a2e'), glowOn = new THREE.Color('#ff3a10');

  const board = grain(rand, '#d9b07a', '#a87a48', '#ecc896');
  const boardGeo = roundedBox(0.62, 0.38, 0.025, 0.012, 2);
  boardGeo.rotateX(-Math.PI / 2);
  outline(add(boardGeo, mat('#ffffff', { map: board }), SPOTS.board.x, 0.0125, SPOTS.board.z), 0.004);
  const bowl = outline(add(bowlGeo(), CERAMIC('#f4f1ec'), SPOTS.bowl.x, SPOTS.bowl.y, SPOTS.bowl.z), 0.004);
  for (const [p, r] of [[SPOTS.board, 0.36], [SPOTS.bowl, 0.16], [SPOTS.cup, 0.08], [SPOTS.pan, 0.2], [SPOTS.herHob, 0.18], [SPOTS.herBowl, 0.16]]) {
    const b = blob(r, 0.22);
    b.position.set(p.x, 0.002, p.z);
    world.add(b);
  }
  const cup = add(lathe([[0, 0], [0.055, 0], [0.058, 0.005], [0.06, 0.14], [0.064, 0.145]]), mat('#e8f2ff', { transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }), SPOTS.cup.x, SPOTS.cup.y, SPOTS.cup.z);
  const myPan = pan();
  myPan.position.copy(SPOTS.pan);
  world.add(myPan);

  const herPot = pot(), herPan = pan();
  herPot.position.copy(SPOTS.herHob);
  herPan.position.copy(SPOTS.herHob);
  herPan.rotation.y = 0.4;
  herPan.visible = false;
  const potFill = new THREE.Mesh(new THREE.CircleGeometry(0.12, 32), mat('#bcd8ec', {  }));
  potFill.rotation.x = -Math.PI / 2;
  potFill.position.y = 0.1;
  herPot.add(potFill);
  const chunks = [];
  for (let i = 0; i < 14; i++) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.016, 0.022), mat('#7a4422', {  }));
    c.position.set(Math.cos(i * 2.4) * 0.09 * Math.sqrt(i / 14), 0.02, Math.sin(i * 2.4) * 0.09 * Math.sqrt(i / 14));
    herPan.add(c);
    chunks.push(c);
  }
  const herBowl = add(bowlGeo(), CERAMIC('#e9eef4'), SPOTS.herBowl.x, SPOTS.herBowl.y, SPOTS.herBowl.z);
  const batter = new THREE.Mesh(new THREE.CircleGeometry(0.1, 32), mat('#f0dca0', {  }));
  batter.rotation.x = -Math.PI / 2;
  batter.position.y = 0.05;
  batter.visible = false;
  herBowl.add(batter);
  const herWhisk = whisk();
  herWhisk.rotation.z = 0.35;
  herWhisk.visible = false;
  herBowl.add(herWhisk);
  world.add(herPot, herPan);

  const puff = tex(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, '#ffffffcc');
    r.addColorStop(1, '#ffffff00');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  });
  const steam = [];
  for (let i = 0; i < 50; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, opacity: 0 }));
    sp.visible = false;
    world.add(sp);
    steam.push({ sp, life: 0, v: new THREE.Vector3() });
  }
  let nextPuff = 0;
  function puffAt(p, spread = 0.08, color = '#ffffff') {
    const s = steam[nextPuff];
    nextPuff = (nextPuff + 1) % steam.length;
    s.sp.position.set(p.x + (rand() - 0.5) * spread, p.y, p.z + (rand() - 0.5) * spread);
    s.sp.material.color.set(color);
    s.v.set((rand() - 0.5) * 0.03, 0.12 + rand() * 0.1, (rand() - 0.5) * 0.03);
    s.life = 1;
    s.sp.visible = true;
  }

  let plated = null;
  const passing = [];
  const camPos = VIEWS.wide[0].clone(), camLook = VIEWS.wide[1].clone();
  let view = 'wide', her = null, time = 0;
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  camera.fov = 45;
  camera.updateProjectionMatrix();

  return {
    world,
    focus(name) { view = name; },
    burner(who, on) { rings[who].want = on ? 1 : 0; },
    puff: puffAt,
    her(task) { her = task; },
    dish: () => plated,
    pass(item) {
      const m = handoff(item);
      m.position.set(0.1, 0.02, 0.3);
      world.add(m);
      passing.push({ m, t: 0 });
    },
    plate(key, bare) {
      plated = dish(key, rand, bare);
      plated.position.copy(SPOTS.plate);
      plated.scale.setScalar(0.001);
      world.add(plated);
    },
    tick(dt) {
      time += dt;
      const [p, l] = VIEWS[view];
      camPos.lerp(p, ease(dt * 2.6));
      camLook.lerp(l, ease(dt * 3));
      camera.position.copy(camPos);
      camera.lookAt(camLook);

      const at = her?.at;
      rings.her.want = at === 'pot' || at === 'pan' ? 1 : 0;
      for (const r of Object.values(rings)) {
        r.on += (r.want - r.on) * ease(dt * 2);
        r.ring.material.color.copy(glowOff).lerp(glowOn, r.on);
      }
      if (at === 'pot' || at === 'pan') { herPot.visible = at === 'pot'; herPan.visible = at === 'pan'; }
      if (at === 'pot') {
        potFill.material.color.set(her.food);
        if (rand() < dt * 9) puffAt(V(SPOTS.herHob.x, 0.17, SPOTS.herHob.z));
        potFill.position.y = 0.1 + Math.sin(time * 9) * 0.002;
      }
      if (at === 'pan') {
        chunks.forEach((c, i) => {
          c.visible = !!her.food;
          if (her.food) c.material.color.set(her.food);
          c.position.y = 0.02 + Math.abs(Math.sin(time * 13 + i)) * 0.006;
        });
        herPan.rotation.y = 0.4 + Math.sin(time * 2.2) * 0.12;
        if (rand() < dt * (her.food ? 7 : 2)) puffAt(V(SPOTS.herHob.x, 0.08, SPOTS.herHob.z), 0.14);
      }
      herWhisk.visible = at === 'bowl';
      if (at === 'bowl') {
        batter.visible = true;
        herWhisk.rotation.y = time * 9;
        herWhisk.position.set(Math.cos(time * 9) * 0.025, 0, Math.sin(time * 9) * 0.025);
      }
      if (plated && at === 'plate') plated.scale.setScalar(Math.min(1, 0.05 + her.t / her.secs));
      if (plated && !her) plated.scale.setScalar(1);
      for (const p of passing.slice()) {
        p.t += dt / 0.8;
        const to = SPOTS.herHob;
        p.m.position.set(0.1 + (to.x + 0.15 - 0.1) * p.t, 0.02 + Math.sin(Math.PI * Math.min(1, p.t)) * 0.25, 0.3 + (to.z + 0.2 - 0.3) * p.t);
        p.m.rotation.z = p.t * 2;
        if (p.t >= 1) { world.remove(p.m); passing.splice(passing.indexOf(p), 1); }
      }
      for (const s of steam) {
        if (s.life <= 0) continue;
        s.life -= dt * 0.7;
        s.sp.position.addScaledVector(s.v, dt);
        s.sp.scale.setScalar(0.05 + (1 - s.life) * 0.12);
        s.sp.material.opacity = Math.max(0, s.life) * 0.45;
        if (s.life <= 0) s.sp.visible = false;
      }
    },
  };
}
