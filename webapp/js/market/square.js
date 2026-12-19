import { THREE, V, mat, outline, bake, smooth, roundedBox, canvasTex, blob } from '../trip/three-stage.js?v=5';
import { strand, wreath } from '../holiday/decor3d.js?v=1';
import { KIT, kitMesh, puffTex, glow } from './kit.js?v=3';

export const TREE = V(0, 0, -7);
export const RINK = { x: 0, z: 3, rx: 7, rz: 4.2 };

const SNOW = '#e8eef8';
const MOON = new THREE.Vector3(-0.46, 0.44, -0.77).normalize();
const tr = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
const rotY = (a) => new THREE.Matrix4().makeRotationY(a);

function nightSkyMat() {
  return new THREE.ShaderMaterial({
    uniforms: {
      top: { value: new THREE.Color('#050814') },
      mid: { value: new THREE.Color('#101936') },
      low: { value: new THREE.Color('#25243f') },
      moon: { value: MOON },
    },
    vertexShader: 'varying vec3 v; void main() { v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform vec3 top, mid, low, moon; varying vec3 v;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        vec3 d = normalize(v);
        float h = clamp(d.y, 0., 1.);
        vec3 c = mix(low, mid, smoothstep(0., .24, h));
        c = mix(c, top, pow(smoothstep(.16, .88, h), .75));
        float m = max(dot(d, moon), 0.);
        c += vec3(.88, .93, 1.) * (smoothstep(.9991, .99955, m) * 1.15 + pow(m, 26.) * .24 + pow(m, 5.) * .06);
        vec2 uv = vec2(atan(d.z, d.x) * 85., asin(clamp(d.y, -.99, .99)) * 85.);
        vec2 sg = floor(uv), sf = fract(uv) - .5;
        float st = hash(sg);
        if (st > .986 && h > .08) {
          float rad = smoothstep(.24, .03, length(sf));
          c += vec3(.88, .92, 1.) * rad * smoothstep(.986, .999, st) * smoothstep(.08, .28, h);
        }
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
  });
}

const PANO = { r: 190, eye: 26, lat: [-24, 36] };
function panorama(halves) {
  const g = new THREE.Group();
  const [lo, hi] = PANO.lat.map((d) => d * Math.PI / 180);
  halves.forEach((map, i) => {
    const geo = new THREE.CylinderGeometry(PANO.r, PANO.r, 1, 80, 24, true, i ? 0 : Math.PI, Math.PI);
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let k = 0; k < pos.count; k++) {
      pos.setY(k, PANO.eye + PANO.r * Math.tan(lo + (hi - lo) * uv.getY(k)));
      uv.setX(k, 1 - uv.getX(k));
    }
    g.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      map, color: '#2b3963', transparent: true, opacity: 0.85, depthWrite: false, fog: false, side: THREE.BackSide,
    })));
  });
  return g;
}

function fallbackPeaks() {
  const parts = [];
  for (let i = 0; i < 18; i++) {
    const a = i / 18 * Math.PI * 2;
    const h = 34 + (i * 19 % 26), r = 30 + (i * 13 % 20);
    const geo = new THREE.ConeGeometry(r, h, 7, 3);
    const p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const y = p.getY(k);
      const j = y > h / 2 - 1 ? 1 : 0.72 + Math.abs(Math.sin(p.getX(k) * 0.12 + i)) * 0.45;
      p.setXYZ(k, p.getX(k) * j, y, p.getZ(k) * j);
    }
    parts.push({
      geo, m: tr(Math.sin(a) * 145, h / 2 - 4, Math.cos(a) * 145),
      color: (n, y) => (y / h > 0.52 && n.y > 0.2 ? '#2c3d6b' : '#161e38'),
    });
  }
  return new THREE.Mesh(bake(parts), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
}

let plazaMap = null;
function plazaTex() {
  return plazaMap ||= canvasTex(256, 256, (g) => {
    g.fillStyle = '#cfd8e8';
    g.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 16; row++) {
      const y = row * 16;
      const off = (row % 2) * 10;
      for (let col = -1; col < 14; col++) {
        const x = col * 20 + off;
        const v = ((row * 31 + col * 17) & 15) - 7;
        g.fillStyle = `rgb(${176 + v} ${184 + v} ${202 + v})`;
        g.fillRect(x + 1.5, y + 1.5, 17, 13);
        if (((row * 7 + col * 13) & 3) === 0) {
          g.fillStyle = '#e7eef9bb';
          g.fillRect(x + 2, y + 2, 16, 4);
        }
      }
    }
  }, 22, 22);
}

let iceMap = null;
function iceTex() {
  return iceMap ||= canvasTex(512, 512, (g) => {
    const rad = g.createRadialGradient(256, 256, 24, 256, 256, 256);
    rad.addColorStop(0, '#c8e4f8');
    rad.addColorStop(0.68, '#b4d6ef');
    rad.addColorStop(0.9, '#cce2f4');
    rad.addColorStop(1, '#e8f1fa');
    g.fillStyle = rad;
    g.fillRect(0, 0, 512, 512);
    g.strokeStyle = '#ffffff44';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(256, 256, 62, 0, Math.PI * 2);
    g.arc(256, 256, 52, 0, Math.PI * 2);
    g.stroke();
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 6;
      g.beginPath();
      g.moveTo(256 - Math.cos(a) * 58, 256 - Math.sin(a) * 58);
      g.lineTo(256 + Math.cos(a) * 58, 256 + Math.sin(a) * 58);
      g.stroke();
    }
    for (let i = 0; i < 42; i++) {
      g.strokeStyle = i % 2 ? '#e9f5ff55' : '#96bddc44';
      g.lineWidth = 1 + (i % 2);
      g.beginPath();
      const r = 70 + (i * 29 % 165), a0 = (i * 1.37) % 6.28;
      g.arc(256 + ((i % 5) - 2) * 8, 256 + ((i % 3) - 1) * 8, r, a0, a0 + 0.55 + (i % 4) * 0.2);
      g.stroke();
    }
  });
}

const stripesCache = new Map();
function stripes(a, b) {
  const key = a + b;
  if (stripesCache.has(key)) return stripesCache.get(key);
  const t = canvasTex(128, 64, (g) => {
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? a : b;
      g.fillRect(i * 16, 0, 16, 64);
    }
    g.fillStyle = '#00000018';
    g.fillRect(0, 54, 128, 10);
  });
  stripesCache.set(key, t);
  return t;
}

const facadeCache = new Map();
function facadeTex(wall, timber, floors, seed) {
  const key = `${wall}|${timber}|${floors}|${seed}`;
  if (facadeCache.has(key)) return facadeCache.get(key);
  const H = 256, W = 192;
  const t = canvasTex(W, H, (g) => {
    g.fillStyle = wall;
    g.fillRect(0, 0, W, H);
    g.fillStyle = timber;
    const fh = H / floors;
    for (let x of [0, W - 8, W / 2 - 3]) g.fillRect(x, 0, 7, H);
    for (let f = 0; f <= floors; f++) g.fillRect(0, f * fh - 3, W, 7);
    g.lineWidth = 5;
    g.strokeStyle = timber;
    for (let f = 0; f < floors - 1; f++) {
      const y0 = f * fh + 4, y1 = (f + 1) * fh - 4;
      g.beginPath();
      g.moveTo(7, y1); g.lineTo(34, y0);
      g.moveTo(W - 7, y1); g.lineTo(W - 34, y0);
      g.stroke();
    }
    for (let f = 0; f < floors; f++) {
      const ground = f === floors - 1;
      for (let col = 0; col < 2; col++) {
        const wx = col ? W * 0.58 : W * 0.15, wy = f * fh + fh * 0.22;
        const ww = W * 0.27, wh = ground && col === 1 ? fh * 0.72 : fh * 0.48;
        const lit = ((seed + f * 3 + col * 5) % 5) !== 0;
        g.fillStyle = timber;
        g.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
        if (ground && col === 1) {
          g.fillStyle = '#3a2418';
          g.fillRect(wx, wy, ww, wh);
          g.fillStyle = lit ? '#ffd384' : '#24304a';
          g.fillRect(wx + 5, wy + 6, ww - 10, wh * 0.38);
          continue;
        }
        const grd = g.createLinearGradient(wx, wy, wx, wy + wh);
        grd.addColorStop(0, lit ? '#ffe6a3' : '#222d48');
        grd.addColorStop(1, lit ? '#f29d4b' : '#171f33');
        g.fillStyle = grd;
        g.fillRect(wx, wy, ww, wh);
        g.fillStyle = timber;
        g.fillRect(wx + ww / 2 - 1.5, wy, 3, wh);
        g.fillRect(wx, wy + wh / 2 - 1.5, ww, 3);
        g.fillStyle = SNOW;
        g.fillRect(wx - 5, wy + wh + 2, ww + 10, 5);
      }
    }
  });
  facadeCache.set(key, t);
  return t;
}

function starTopper(r = 0.46) {
  const g = new THREE.Group();
  const gold = new THREE.MeshBasicMaterial({ color: '#ffe37a' });
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2 - Math.PI / 2;
    const rad = i % 2 ? r * 0.42 : r;
    if (i === 0) s.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else s.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 1 });
  geo.translate(0, 0, -0.05);
  g.add(outline(new THREE.Mesh(geo, gold), 0.015));
  const cross = new THREE.Mesh(geo, gold);
  cross.rotation.y = Math.PI / 2;
  cross.scale.setScalar(0.72);
  g.add(cross);
  const halo = glow('#ffd978', r * 5.2, 0.85);
  g.add(halo);
  return g;
}

function miniBox(w, h, d, paper, ribbon) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(paper));
  b.position.y = h / 2;
  const r1 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.01, h + 0.01, d * 0.18), mat(ribbon));
  const r2 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.18, h + 0.01, d + 0.01), mat(ribbon));
  r1.position.y = r2.position.y = h / 2;
  g.add(b, r1, r2);
  return g;
}

export function tree(h = 7.8) {
  const g = new THREE.Group();
  const wood = mat('#5c3b24');
  const kerb = outline(new THREE.Mesh(new THREE.CylinderGeometry(h * 0.25, h * 0.27, 0.34, 8), wood), 0.015);
  kerb.position.y = 0.17;
  const bed = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.235, h * 0.24, 0.38, 12), mat(SNOW));
  bed.position.y = 0.2;
  g.add(kerb, bed);

  if (KIT.pines[0]?.length > 1) {
    const main = kitMesh(KIT.pines[0]);
    main.scale.set(h / 3.9 * 1.08, h / 3.9, h / 3.9 * 1.08);
    const skirt = kitMesh(KIT.pines[2]);
    skirt.scale.set(h / 3.6 * 1.15, h / 3.6 * 0.68, h / 3.6 * 1.15);
    skirt.rotation.y = 2.1;
    g.add(main, skirt);
  } else {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 1.2, 10), wood);
    trunk.position.y = 0.6;
    g.add(trunk);
    const tiers = 6;
    for (let i = 0; i < tiers; i++) {
      const k = i / tiers;
      const r = (h * 0.37) * (1 - k * 0.8), th = h * 0.25, y = 0.85 + k * h * 0.72;
      const cone = new THREE.ConeGeometry(r, th, 16, 1);
      const p = cone.attributes.position;
      for (let v = 0; v < p.count; v++) {
        if (p.getY(v) < 0) {
          const a = Math.atan2(p.getZ(v), p.getX(v));
          const wave = 1 + 0.09 * Math.sin(a * 8 + i);
          p.setXYZ(v, p.getX(v) * wave, p.getY(v) + 0.06 * Math.cos(a * 8), p.getZ(v) * wave);
        }
      }
      cone.computeVertexNormals();
      const bough = outline(new THREE.Mesh(cone, mat(i % 2 ? '#1f5936' : '#286a41')), 0.024);
      bough.position.y = y + th * 0.5;
      const frost = new THREE.Mesh(new THREE.ConeGeometry(r * 0.72, th * 0.42, 16), mat(SNOW));
      frost.position.y = y + th * 0.76;
      g.add(bough, frost);
    }
  }

  const turns = 5.5, pts = [];
  for (let i = 0; i <= 96; i++) {
    const k = i / 96;
    const y = 1.05 + k * (h * 0.8);
    const r = (h * 0.33) * (1 - k * 0.86) + 0.08;
    const a = k * Math.PI * 2 * turns;
    pts.push(V(Math.cos(a) * r, y - 0.07 * Math.abs(Math.sin(k * 26)), Math.sin(a) * r));
  }
  const spiral = new THREE.CatmullRomCurve3(pts);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(spiral, 96, 0.022, 6), mat('#1c4628')));

  const bulbGeo = new THREE.SphereGeometry(0.085, 8, 6);
  const BULBS = ['#ffe29a', '#ff6454', '#86d8ff', '#ffd058', '#9be27c'];
  const bulbMats = BULBS.map((c) => new THREE.MeshBasicMaterial({ color: c }));
  for (let i = 1; i < 68; i++) {
    const k = i / 68;
    const at = spiral.getPoint(k);
    const c = BULBS[i % BULBS.length];
    const bulb = new THREE.Mesh(bulbGeo, bulbMats[i % bulbMats.length]);
    bulb.position.copy(at);
    g.add(bulb);
    if (i % 3 === 0) {
      const hlo = glow(c, 0.58, 0.52);
      hlo.position.copy(at);
      g.add(hlo);
    }
  }

  const baubleGeo = new THREE.SphereGeometry(0.125, 12, 10);
  const COLS = ['#d8202c', '#f2c144', '#3f84dc', '#f6f3ee', '#c83e74'];
  const baubleMats = COLS.map((c) => mat(c));
  for (let i = 0; i < 44; i++) {
    const k = (i + 0.5) / 45;
    const y = 1.15 + k * (h * 0.75);
    const r = (h * 0.31) * (1 - k * 0.86) + 0.05;
    const a = i * 2.39996;
    const m = new THREE.Mesh(baubleGeo, baubleMats[i % baubleMats.length]);
    m.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    g.add(m);
  }

  const star = starTopper(h * 0.062);
  star.position.y = h + 0.24;
  g.add(star);

  const BOXES = [
    [-0.95, 1.35, 0.38, 0.28, 0.36, '#c81e2a', '#f0c040', 0.3],
    [-0.45, 1.58, 0.3, 0.22, 0.3, '#2a6a3a', '#f4efe4', -0.4],
    [0.85, 1.42, 0.42, 0.3, 0.34, '#1e2a5a', '#f0c040', 0.5],
    [1.38, 0.85, 0.28, 0.24, 0.28, '#b8895a', '#c81e2a', -0.2],
    [-1.48, 0.65, 0.34, 0.25, 0.34, '#b8202c', '#f4efe4', 0.8],
  ];
  for (const [x, z, bw, bh, bd, p, rb, ry] of BOXES) {
    const bx = miniBox(bw * (h / 7.8), bh * (h / 7.8), bd * (h / 7.8), p, rb);
    bx.position.set(x * (h / 7.8), 0.34, z * (h / 7.8));
    bx.rotation.y = ry;
    g.add(bx);
  }
  return g;
}

function stallShelfTex(accent) {
  return canvasTex(512, 320, (g) => {
    const grd = g.createLinearGradient(0, 0, 0, 320);
    grd.addColorStop(0, '#3b2213');
    grd.addColorStop(1, '#26150b');
    g.fillStyle = grd;
    g.fillRect(0, 0, 512, 320);
    g.strokeStyle = '#1d0f07';
    g.lineWidth = 2;
    for (let x = 32; x < 512; x += 32) {
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 320); g.stroke();
    }
    const glowG = g.createRadialGradient(256, 110, 16, 256, 130, 260);
    glowG.addColorStop(0, '#ffd48a5c');
    glowG.addColorStop(1, '#00000000');
    g.fillStyle = glowG;
    g.fillRect(0, 0, 512, 320);

    g.strokeStyle = '#1f5430';
    g.lineWidth = 14;
    g.beginPath();
    g.moveTo(16, 26);
    g.quadraticCurveTo(136, 56, 256, 28);
    g.quadraticCurveTo(376, 56, 496, 26);
    g.stroke();
    const bulbs = ['#ffe396', '#ff6b5a', '#86d8ff', '#ffd058'];
    for (let i = 0; i < 15; i++) {
      const t = (i + 0.5) / 15, x = 20 + t * 472;
      const sag = Math.sin( (t % 0.5) * Math.PI * 2 ) * 16;
      g.fillStyle = bulbs[i % 4];
      g.beginPath(); g.arc(x, 28 + sag, 4.5, 0, Math.PI * 2); g.fill();
    }

    for (const sy of [126, 218]) {
      g.fillStyle = '#6c4123';
      g.fillRect(24, sy, 464, 11);
      g.fillStyle = '#472914';
      g.fillRect(24, sy + 11, 464, 4);
      for (let i = 0; i < 8; i++) {
        const x = 44 + i * 56;
        const h = 28 + (i * 11 % 16), w = 26 + (i % 3) * 4;
        const col = ['#c8222e', '#e6b83e', '#2b6b3c', '#eae3d4', accent][i % 5];
        g.fillStyle = col;
        if (i % 3 === 1) {
          g.beginPath();
          g.roundRect(x, sy - h, w, h, 6);
          g.fill();
          g.fillStyle = '#d8a840';
          g.fillRect(x + 4, sy - h - 5, w - 8, 5);
          g.fillStyle = '#ffffff30';
          g.fillRect(x + 4, sy - h + 4, 4, h - 8);
        } else {
          g.fillRect(x, sy - h, w, h);
          g.fillStyle = i % 2 ? '#f4efe4' : '#f0c040';
          g.fillRect(x + w / 2 - 2.5, sy - h, 5, h);
          g.fillRect(x, sy - h / 2 - 2, w, 4);
        }
      }
    }
  });
}

function stallWares(kind) {
  const g = new THREE.Group();
  if (kind === 'bare') return g;
  if (kind === 'drinks') {
    const urn = outline(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.42, 14), mat('#c87638')), 0.006);
    urn.position.set(-0.75, 0.21, 0.05);
    const lid = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.12, 14), mat('#d89648'));
    lid.position.set(-0.75, 0.48, 0.05);
    g.add(urn, lid);
    for (let i = 0; i < 5; i++) {
      const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.11, 12), mat(i % 2 ? '#c81e2a' : '#f4efe4'));
      mug.position.set(-0.18 + i * 0.16, 0.055, 0.18 + (i % 2) * 0.1);
      g.add(mug);
    }
    const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.22, 12), mat('#d88828'));
    jar.position.set(0.85, 0.11, 0);
    g.add(jar);
  } else if (kind === 'sweets') {
    for (const x of [-0.7, 0.05, 0.75]) {
      const tray = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.04, 0.36), mat('#5a3820'));
      tray.position.set(x, 0.02, 0.12);
      g.add(tray);
      for (let i = 0; i < 4; i++) {
        const bun = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), mat(i % 2 ? '#b86e34' : '#e8c488'));
        bun.scale.y = 0.58;
        bun.position.set(x - 0.14 + (i % 2) * 0.28, 0.065, 0.03 + (i > 1 ? 0.18 : 0));
        g.add(bun);
      }
    }
  } else {
    const cols = ['#c81e2a', '#2a6a3a', '#1e2a5a', '#f0c040'];
    for (let i = 0; i < 5; i++) {
      const b = miniBox(0.24, 0.18 + (i % 2) * 0.06, 0.24, cols[i % 4], cols[(i + 3) % 4]);
      b.position.set(-0.9 + i * 0.45, 0, 0.06 + (i % 2) * 0.14);
      b.rotation.y = (i - 2) * 0.22;
      g.add(b);
    }
  }
  return g;
}

export function stall(a = '#c81e2a', b = '#f4efe4', kind = 'gifts') {
  const g = new THREE.Group();
  const wood = mat('#7c4d2b');
  const darkWood = mat('#58351c');
  const counter = outline(new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.08, 1.24), wood), 0.018);
  counter.position.y = 0.54;
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(3.28, 0.12, 1.3), darkWood);
  skirt.position.y = 0.06;
  const top = outline(new THREE.Mesh(roundedBox(3.38, 0.09, 1.42, 0.02), mat('#a8723e')), 0.012);
  top.position.y = 1.12;
  g.add(counter, skirt, top);

  for (const x of [-1.52, 1.52]) {
    for (const z of [-0.52, 0.48]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.13, 2.55, 0.13), darkWood);
      post.position.set(x, 1.28, z);
      g.add(post);
    }
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.45, 1.1), wood);
    sideWall.position.set(x, 1.8, -0.04);
    g.add(sideWall);
  }

  const back = new THREE.Mesh(new THREE.BoxGeometry(3.16, 2.5, 0.1), darkWood);
  back.position.set(0, 1.35, -0.58);
  const interior = new THREE.Mesh(new THREE.PlaneGeometry(2.92, 1.36), new THREE.MeshBasicMaterial({ map: stallShelfTex(a) }));
  interior.position.set(0, 1.82, -0.52);
  g.add(back, interior);

  const stripMap = stripes(a, b);
  const slopeF = new THREE.Mesh(new THREE.BoxGeometry(3.62, 0.1, 1.38), mat('#ffffff', { map: stripMap }));
  slopeF.position.set(0, 2.74, 0.42);
  slopeF.rotation.x = 0.34;
  const slopeB = new THREE.Mesh(new THREE.BoxGeometry(3.62, 0.1, 1.05), darkWood);
  slopeB.position.set(0, 2.79, -0.48);
  slopeB.rotation.x = -0.3;
  const snowF = new THREE.Mesh(smooth(roundedBox(3.66, 0.13, 1.34, 0.04)), mat(SNOW));
  snowF.position.set(0, 2.81, 0.42);
  snowF.rotation.x = 0.34;
  const snowB = new THREE.Mesh(smooth(roundedBox(3.66, 0.13, 1.02, 0.04)), mat(SNOW));
  snowB.position.set(0, 2.86, -0.48);
  snowB.rotation.x = -0.3;
  const valance = new THREE.Mesh(new THREE.BoxGeometry(3.62, 0.22, 0.05), mat('#ffffff', { map: stripMap }));
  valance.position.set(0, 2.43, 1.06);
  g.add(outline(slopeF, 0.016), slopeB, snowF, snowB, valance);

  const wr = wreath(0.24);
  wr.position.set(0, 2.58, 0.92);
  g.add(wr);
  g.add(strand(V(-1.72, 2.38, 1.08), V(1.72, 2.38, 1.08), 0.22, { r: 0.028, bulbs: 11 }));

  for (const x of [-1.2, 1.2]) {
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.055, 0.16, 6), new THREE.MeshBasicMaterial({ color: '#ffe09a' }));
    lantern.position.set(x, 2.22, 0.72);
    const halo = glow('#ffc978', 1.15, 0.65);
    halo.position.copy(lantern.position);
    g.add(lantern, halo);
  }

  const wares = stallWares(kind);
  wares.position.y = 1.165;
  g.add(wares);
  return g;
}

function streetLamp(h = 3.2) {
  const g = new THREE.Group();
  const iron = mat('#232530');
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 0.45, 8), iron);
  base.position.y = 0.225;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, h - 0.4, 8), iron);
  pole.position.y = (h - 0.4) / 2 + 0.35;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.025, 6, 12), iron);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = h - 0.12;
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.11, 0.32, 6), new THREE.MeshBasicMaterial({ color: '#ffe29e' }));
  glass.position.y = h + 0.08;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.16, 6), iron);
  cap.position.y = h + 0.31;
  const snowCap = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.09, 6), mat(SNOW));
  snowCap.position.y = h + 0.35;
  const halo = glow('#ffcf84', 1.9, 0.72);
  halo.position.y = h + 0.08;
  g.add(base, pole, collar, glass, cap, snowCap, halo);
  return g;
}

function brazier() {
  const g = new THREE.Group();
  const iron = mat('#25232c');
  const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.18, 0.12, 10), iron);
  pan.position.y = 0.34;
  const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.19, 0.36, 8, 1, true), iron);
  cage.position.y = 0.56;
  const coals = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), new THREE.MeshBasicMaterial({ color: '#ff6e2a' }));
  coals.scale.y = 0.55;
  coals.position.y = 0.45;
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.38, 6), iron);
    leg.position.set(Math.cos(a) * 0.15, 0.18, Math.sin(a) * 0.15);
    g.add(leg);
  }
  const fireGlow = glow('#ff8c42', 1.5, 0.78);
  fireGlow.position.y = 0.56;
  g.add(pan, cage, coals, fireGlow);
  return g;
}

function bench() {
  const g = new THREE.Group();
  const wood = mat('#6e4427');
  const iron = mat('#262834');
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.44), wood);
  seat.position.y = 0.44;
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.34, 0.05), wood);
  back.position.set(0, 0.68, -0.19);
  back.rotation.x = -0.14;
  const frost = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.04, 0.14), mat(SNOW));
  frost.position.set(0, 0.86, -0.21);
  g.add(seat, back, frost);
  for (const x of [-0.62, 0.62]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.44, 0.42), iron);
    leg.position.set(x, 0.22, 0);
    g.add(leg);
  }
  return g;
}

function townHouse(w, h, d, wall, timber, floors, seed) {
  const g = new THREE.Group();
  const face = mat('#ffffff', { map: facadeTex(wall, timber, floors, seed) });
  const side = mat(wall);
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [side, side, side, side, face, face]);
  body.position.y = h / 2;
  g.add(body);

  const rh = 1.6 + (seed % 3) * 0.45;
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-w * 0.54, 0);
  roofShape.lineTo(0, rh);
  roofShape.lineTo(w * 0.54, 0);
  roofShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(roofShape, { depth: d * 1.06, bevelEnabled: false });
  gableGeo.translate(0, 0, -d * 0.53);
  const roof = new THREE.Mesh(gableGeo, mat('#3b3246'));
  roof.position.y = h;
  g.add(roof);

  const pitch = Math.atan2(rh, w * 0.54);
  const slopeLen = Math.hypot(rh, w * 0.54) + 0.12;
  for (const s of [-1, 1]) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.15, d * 1.1), mat(SNOW));
    slab.position.set(s * w * 0.27, h + rh * 0.5 + 0.07, 0);
    slab.rotation.z = -s * pitch;
    g.add(slab);
  }
  const chim = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.1, 0.46), mat('#6a3b34'));
  chim.position.set(w * 0.24, h + rh * 0.65, -d * 0.18);
  const chimSnow = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.12, 0.54), mat(SNOW));
  chimSnow.position.set(chim.position.x, chim.position.y + 0.58, chim.position.z);
  g.add(chim, chimSnow);
  return g;
}

function clockTower() {
  const g = new THREE.Group();
  const stone = mat('#4e475c');
  const trim = mat('#332c3e');
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(4.4, 12.2, 4.4), stone);
  shaft.position.y = 6.1;
  const belt = new THREE.Mesh(new THREE.BoxGeometry(4.7, 0.35, 4.7), trim);
  belt.position.y = 9.6;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.35, 4.5), trim);
  deck.position.y = 12.3;
  const lanternGlow = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.2, 2.5), new THREE.MeshBasicMaterial({ color: '#ffd484' }));
  lanternGlow.position.y = 13.55;
  const bell = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.8, 12), trim);
  bell.position.y = 13.7;
  g.add(shaft, belt, deck, lanternGlow, bell);
  for (const sx of [-1.55, 1.55]) {
    for (const sz of [-1.55, 1.55]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.62, 2.5, 0.62), stone);
      post.position.set(sx, 13.6, sz);
      g.add(post);
    }
  }
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.32, 4.5), trim);
  cornice.position.y = 14.85;
  const spire = new THREE.Mesh(new THREE.ConeGeometry(3.1, 5.4, 4), mat('#2d3a4e'));
  spire.position.y = 17.7;
  spire.rotation.y = Math.PI / 4;
  const spireSnow = new THREE.Mesh(new THREE.ConeGeometry(3.18, 2.2, 4), mat(SNOW));
  spireSnow.position.y = 16.1;
  spireSnow.rotation.y = Math.PI / 4;
  g.add(cornice, spire, spireSnow);

  const dialTex = canvasTex(128, 128, (ctx) => {
    ctx.fillStyle = '#2a2232';
    ctx.beginPath(); ctx.arc(64, 64, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe9b5';
    ctx.beginPath(); ctx.arc(64, 64, 52, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3b2818';
    ctx.lineWidth = 4;
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(64 + Math.cos(a) * 40, 64 + Math.sin(a) * 40);
      ctx.lineTo(64 + Math.cos(a) * 48, 64 + Math.sin(a) * 48);
      ctx.stroke();
    }
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(64, 64); ctx.lineTo(64, 28); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(64, 64); ctx.lineTo(88, 74); ctx.stroke();
  });
  const dialMat = new THREE.MeshBasicMaterial({ map: dialTex, transparent: true });
  for (const [z, ry] of [[2.24, 0], [-2.24, Math.PI]]) {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.75), dialMat);
    d.position.set(0, 11.1, z);
    d.rotation.y = ry;
    g.add(d);
  }
  const hlo = glow('#ffd284', 4.5, 0.55);
  hlo.position.set(0, 13.5, 0);
  g.add(hlo);
  return g;
}

function townRing(w) {
  const PALETTE = [
    ['#684d44', '#2e1d16'],
    ['#54495e', '#281f30'],
    ['#6e5842', '#332216'],
    ['#465368', '#212836'],
    ['#6c4348', '#2f1a1e'],
  ];
  const rows = [
    { count: 11, span: 42, fixed: -21.5, axis: 'x', ry: 0, skip: [-1] },
    { count: 11, span: 42, fixed: 24.5, axis: 'x', ry: Math.PI, skip: [] },
    { count: 10, span: 40, fixed: -22.5, axis: 'z', ry: Math.PI / 2, skip: [] },
    { count: 10, span: 40, fixed: 22.5, axis: 'z', ry: -Math.PI / 2, skip: [] },
  ];
  let seed = 3;
  for (const r of rows) {
    const step = r.span / r.count;
    for (let i = 0; i < r.count; i++) {
      seed++;
      if (r.skip.includes(i - Math.floor(r.count / 2))) continue;
      const t = -r.span / 2 + (i + 0.5) * step;
      const floors = 2 + (seed % 2);
      const bw = step * 0.96, bh = 3.4 + floors * 1.35 + (seed % 3) * 0.35, bd = 3.6;
      const [wall, timber] = PALETTE[seed % PALETTE.length];
      const house = townHouse(bw, bh, bd, wall, timber, floors, seed);
      if (r.axis === 'x') house.position.set(t, 0, r.fixed + (seed % 2) * 0.4);
      else house.position.set(r.fixed + (seed % 2) * 0.4, 0, 1.5 + t);
      house.rotation.y = r.ry;
      w.add(house);
    }
  }
  const tower = clockTower();
  tower.position.set(-4.2, 0, -22.2);
  w.add(tower);
}

function rink(w) {
  const rx = RINK.rx + 1.85, rz = RINK.rz + 1.85;
  const ice = new THREE.Mesh(new THREE.CircleGeometry(1, 72), mat('#ffffff', { map: iceTex() }));
  ice.rotation.x = -Math.PI / 2;
  ice.scale.set(rx, rz, 1);
  ice.position.set(RINK.x, 0.015, RINK.z);
  w.add(ice);

  const outer = new THREE.Shape();
  const inner = new THREE.Path();
  const N = 72;
  for (let i = 0; i <= N; i++) {
    const a = i / N * Math.PI * 2;
    const ox = Math.cos(a) * (rx + 0.14), oy = Math.sin(a) * (rz + 0.14);
    const ix = Math.cos(a) * (rx - 0.06), iy = Math.sin(a) * (rz - 0.06);
    if (i === 0) { outer.moveTo(ox, oy); inner.moveTo(ix, iy); }
    else { outer.lineTo(ox, oy); inner.lineTo(ix, iy); }
  }
  outer.holes.push(inner);
  const wallGeo = new THREE.ExtrudeGeometry(outer, { depth: 0.52, bevelEnabled: false });
  wallGeo.rotateX(Math.PI / 2);
  const wall = outline(new THREE.Mesh(wallGeo, mat('#f3f5fb')), 0.012);
  wall.position.set(RINK.x, 0.52, RINK.z);

  const railPts = [];
  for (let i = 0; i <= N; i++) {
    const a = i / N * Math.PI * 2;
    railPts.push(V(RINK.x + Math.cos(a) * (rx + 0.04), 0.55, RINK.z + Math.sin(a) * (rz + 0.04)));
  }
  const railCurve = new THREE.CatmullRomCurve3(railPts, true);
  const rail = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 80, 0.075, 8, true), mat('#8c5630'));
  const kick = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 80, 0.055, 6, true), mat('#c8222e'));
  kick.position.y = -0.44;
  const berm = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 64, 0.24, 7, true), mat(SNOW));
  berm.scale.set(1.03, 0.5, 1.03);
  berm.position.set(0, -0.45, 0);
  w.add(wall, rail, kick, berm);

  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2, b = (i + 1) / 12 * Math.PI * 2;
    const p0 = V(RINK.x + Math.cos(a) * (rx + 0.16), 0.46, RINK.z + Math.sin(a) * (rz + 0.16));
    const p1 = V(RINK.x + Math.cos(b) * (rx + 0.16), 0.46, RINK.z + Math.sin(b) * (rz + 0.16));
    w.add(strand(p0, p1, 0.16, { r: 0.032, bulbs: 7 }));
    if (i % 2 === 0) {
      const wr = wreath(0.2);
      wr.position.copy(p0);
      wr.rotation.y = -Math.atan2(Math.sin(a) * rx, Math.cos(a) * rz) + Math.PI / 2;
      w.add(wr);
    }
  }

  const lampSpots = [];
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2 + 0.08;
    const lx = RINK.x + Math.cos(a) * (rx + 1.35), lz = RINK.z + Math.sin(a) * (rz + 1.35);
    const lp = streetLamp(3.6);
    lp.position.set(lx, 0, lz);
    w.add(lp);
    lampSpots.push(V(lx, 3.55, lz));
  }
  for (let i = 0; i < 8; i++) {
    w.add(strand(lampSpots[i], lampSpots[(i + 1) % 8], 0.32, { r: 0.02, bulbs: 11, bulbR: 0.055 }));
  }
}

function driftsAndWoods(w) {
  const driftParts = [];
  const MOUNDS = [
    [-14, -14, 4.2, 0.85], [14, -14, 4.0, 0.8], [-15, 13, 4.5, 0.9], [15, 13, 4.4, 0.85],
    [-16, 1, 3.4, 0.7], [16, 1, 3.4, 0.7], [0, -15.5, 5.2, 0.75], [0, 17.5, 5.0, 0.75],
  ];
  for (const [x, z, r, h] of MOUNDS) {
    const geo = new THREE.SphereGeometry(r, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    geo.scale(1, h / r, 0.82);
    driftParts.push({ geo, color: SNOW, m: tr(x, -0.04, z) });
  }
  w.add(new THREE.Mesh(bake(driftParts, { flat: false }), mat('#ffffff', { vertexColors: true })));

  const TREES = [
    [-13.5, -13.2, 1.35, 0], [-16.2, -9.5, 1.15, 1], [-11.2, -16.2, 1.45, 2],
    [13.5, -13.2, 1.35, 1], [16.2, -9.5, 1.2, 2], [11.2, -16.2, 1.4, 0],
    [-15.5, 11.5, 1.3, 2], [-13.2, 15.5, 1.4, 0], [15.5, 11.5, 1.3, 1], [13.2, 15.5, 1.4, 2],
    [-17.2, -1.5, 1.25, 0], [-17.4, 5.5, 1.15, 1], [17.2, -1.5, 1.25, 2], [17.4, 5.5, 1.18, 0],
    [-2.8, -16.8, 1.28, 1], [3.6, -16.5, 1.32, 2], [-3.5, 18.2, 1.25, 0], [3.8, 18.0, 1.3, 1],
  ];
  TREES.forEach(([x, z, s, k], i) => {
    const p = kitMesh(KIT.pines[k % KIT.pines.length]);
    p.position.set(x, 0, z);
    p.scale.setScalar(s);
    p.rotation.y = i * 1.7;
    w.add(p);
  });
  for (const [x, z, s, k] of [[-12.2, -12.4, 0.7, 0], [12.4, -12.1, 0.65, 1], [-14.2, 10.4, 0.6, 0], [14.1, 10.6, 0.72, 1]]) {
    const rk = kitMesh(KIT.rocks[k % KIT.rocks.length]);
    rk.position.set(x, 0, z);
    rk.scale.setScalar(s);
    rk.rotation.y = x;
    w.add(rk);
  }
}

function snowfall(w, n = 850) {
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pos.set([(Math.random() - 0.5) * 44, Math.random() * 15, (Math.random() - 0.5) * 38], i * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({
    color: '#ffffff', size: 0.14, map: puffTex(), transparent: true, opacity: 0.88, depthWrite: false,
  }));
  w.add(pts);
  const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let drift = 0;
  return (dt) => {
    if (still) return;
    drift += dt;
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      pos[k + 1] -= dt * (0.65 + (i % 7) * 0.09);
      pos[k] += Math.sin(drift * 0.9 + pos[k + 1] * 0.7 + i) * dt * 0.22;
      pos[k + 2] += Math.cos(drift * 0.7 + i) * dt * 0.12;
      if (pos[k + 1] < 0) pos[k + 1] += 15;
    }
    geo.attributes.position.needsUpdate = true;
  };
}

export function square(s) {
  const w = s.world;
  s.hemi.intensity = 0.82;
  s.hemi.color.set('#b8caff');
  s.hemi.groundColor.set('#58445c');
  s.sun.intensity = 0.88;
  s.sun.color.set('#ffd6a0');
  s.sun.position.set(8, 14, 10);
  s.scene.fog = new THREE.Fog('#191b33', 24, 62);

  const sky = new THREE.Mesh(new THREE.SphereGeometry(260, 28, 16), nightSkyMat());
  sky.renderOrder = -2;
  const peaks = KIT.peaks ? panorama(KIT.peaks) : fallbackPeaks();
  w.add(sky, peaks);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(96, 96), mat('#ffffff', { map: plazaTex() }));
  ground.rotation.x = -Math.PI / 2;
  w.add(ground);

  const grandTree = tree(7.8);
  grandTree.position.copy(TREE);
  const treeShade = blob(3.4, 0.28);
  treeShade.position.set(TREE.x, 0.02, TREE.z);
  w.add(grandTree, treeShade);

  for (const [color, x, y, z, power, dist] of [
    ['#ffc982', TREE.x, 4.2, TREE.z + 3.4, 8.5, 22],
    ['#ffd79c', RINK.x, 4.6, RINK.z, 9.5, 22],
    ['#ffb870', -9, 2.8, -5, 6.5, 15],
    ['#ffb870', 9, 2.8, -5, 6.5, 15],
  ]) {
    const light = new THREE.PointLight(color, power, dist, 1.35);
    light.position.set(x, y, z);
    w.add(light);
  }

  const STALLS = [
    [-9.4, -3.4, 0.65, '#c81e2a', '#f4efe4', 'drinks'],
    [-5.6, -11.4, 0.24, '#2a6a3a', '#f4efe4', 'crafts'],
    [5.6, -11.4, -0.24, '#c81e2a', '#f0c040', 'sweets'],
    [9.4, -3.4, -0.65, '#264b8a', '#f4efe4', 'gifts'],
    [-12.4, 4.4, 1.42, '#8a2d4b', '#f4efe4', 'sweets'],
    [12.4, 4.4, -1.42, '#2a6a3a', '#f0c040', 'drinks'],
    [-6.2, 13.0, 2.75, '#c81e2a', '#f4efe4', 'gifts'],
    [6.2, 13.0, -2.75, '#264b8a', '#f0c040', 'crafts'],
  ];
  for (const [x, z, ry, a, b, kind] of STALLS) {
    const st = stall(a, b, kind);
    st.position.set(x, 0, z);
    st.rotation.y = ry;
    w.add(st);
  }
  for (const [x, z] of [[-9.4, -3.4], [-5.6, -11.4], [5.6, -11.4], [9.4, -3.4]]) {
    w.add(strand(V(TREE.x, 6.8, TREE.z), V(x, 2.95, z), 1.15, { r: 0.022, bulbs: 15, bulbR: 0.055 }));
  }

  for (const [x, z, ry] of [[-4.2, -5.0, 0.35], [4.2, -5.0, -0.35], [-10.5, 9.6, 0.9], [10.5, 9.6, -0.9]]) {
    const bn = bench();
    bn.position.set(x, 0, z);
    bn.rotation.y = ry;
    w.add(bn);
  }
  for (const [x, z] of [[-6.8, -6.2], [6.8, -6.2], [-9.2, 9.2], [9.2, 9.2]]) {
    const br = brazier();
    br.position.set(x, 0, z);
    w.add(br);
  }
  for (const [x, z] of [[-4.8, -8.8], [4.8, -8.8], [-12.2, -0.2], [12.2, -0.2], [-10.2, 12.2], [10.2, 12.2]]) {
    const lp = streetLamp(3.4);
    lp.position.set(x, 0, z);
    w.add(lp);
  }

  rink(w);
  driftsAndWoods(w);
  townRing(w);

  const snowTick = snowfall(w);
  return {
    tick(dt) {
      sky.position.copy(s.camera.position);
      peaks.position.set(s.camera.position.x, 0, s.camera.position.z);
      snowTick(dt);
    },
  };
}

export function preview() {
  const g = new THREE.Group();
  g.add(tree(4.4));
  return { group: g, eye: V(0, 2.5, 8.8), look: V(0, 2.3, 0) };
}
