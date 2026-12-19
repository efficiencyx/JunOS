import { THREE, V, mat, outline, smooth, roundedBox, canvasTex, blob } from '../trip/three-stage.js?v=5';
import { figure, puffTex, glow } from './kit.js?v=3';
import { square, stall, TREE } from './square.js?v=4';

export const NAME = 'gift stall';
export const title = (t) => t('market.gifts', 'Gift stall');
export const rule = (t) => t('market.giftsRule', 'One present each, opened under the tree');

const M = (c, x) => mat(c, x);
const mesh = (geo, c, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geo, typeof c === 'string' ? M(c) : c);
  m.position.set(x, y, z);
  return m;
};
const group = (...parts) => {
  const g = new THREE.Group();
  g.add(...parts);
  return g;
};
const lathe = (pts, seg = 24) => smooth(new THREE.LatheGeometry(
  new THREE.SplineCurve(pts.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(pts.length * 5).map((v) => new THREE.Vector2(Math.max(0, v.x), v.y)),
  seg,
), 1.1);

function starGeo(r = 0.045, depth = 0.014) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2 - Math.PI / 2;
    const rad = i % 2 ? r * 0.44 : r;
    if (i === 0) s.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else s.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
  g.translate(0, 0, -depth / 2);
  return g;
}

function knitTex(a, b) {
  return canvasTex(128, 64, (g) => {
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? a : b;
      g.fillRect(i * 16, 0, 16, 64);
    }
    g.strokeStyle = '#00000022';
    g.lineWidth = 2;
    for (let y = 4; y < 64; y += 8) {
      g.beginPath();
      for (let x = 0; x <= 128; x += 8) g.lineTo(x, y + (x % 16 ? 2 : -2));
      g.stroke();
    }
  }, 2, 1);
}

function atlasCoverTex() {
  return canvasTex(128, 160, (g) => {
    g.fillStyle = '#18234d';
    g.fillRect(0, 0, 128, 160);
    g.strokeStyle = '#e8be52';
    g.lineWidth = 3;
    g.strokeRect(10, 10, 108, 140);
    g.lineWidth = 1.5;
    g.strokeRect(16, 16, 96, 128);
    g.beginPath();
    g.arc(64, 78, 30, 0, Math.PI * 2);
    g.stroke();
    const pts = [[38, 42], [52, 34], [66, 44], [82, 36], [92, 48]];
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
    g.fillStyle = '#ffe58a';
    for (const [x, y] of [...pts, [46, 114], [64, 104], [82, 118], [64, 78]]) {
      g.beginPath(); g.arc(x, y, 2.6, 0, Math.PI * 2); g.fill();
    }
  });
}

function teaLabelTex() {
  return canvasTex(256, 128, (g) => {
    g.fillStyle = '#245d34';
    g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#f6eedc';
    g.fillRect(28, 22, 200, 84);
    g.strokeStyle = '#d8a63e';
    g.lineWidth = 4;
    g.strokeRect(32, 26, 192, 76);
    g.fillStyle = '#ea7e1e';
    g.beginPath(); g.arc(104, 64, 18, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffd074';
    g.beginPath(); g.arc(104, 64, 13, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#7a3e18';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(132, 80); g.lineTo(166, 46);
    g.moveTo(140, 84); g.lineTo(176, 52);
    g.stroke();
  });
}

function cardTex(rank, suit, col) {
  return canvasTex(96, 128, (g) => {
    g.fillStyle = '#fbf8f0';
    g.fillRect(0, 0, 96, 128);
    g.strokeStyle = '#d0c6b4';
    g.lineWidth = 4;
    g.strokeRect(3, 3, 90, 122);
    g.fillStyle = col;
    g.font = '800 24px system-ui, sans-serif';
    g.fillText(rank, 10, 28);
    g.font = '700 46px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(suit, 48, 68);
  });
}

const paperCache = new Map();
function paperTex(hex) {
  if (paperCache.has(hex)) return paperCache.get(hex);
  const t = canvasTex(128, 128, (g) => {
    g.fillStyle = hex;
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#ffffff24';
    g.fillStyle = '#ffffff2a';
    g.lineWidth = 2;
    for (let y = 16; y < 128; y += 32) {
      for (let x = 16 + ((y / 32) % 2) * 16; x < 128; x += 32) {
        for (let k = 0; k < 3; k++) {
          const a = k * Math.PI / 3;
          g.beginPath();
          g.moveTo(x - Math.cos(a) * 6, y - Math.sin(a) * 6);
          g.lineTo(x + Math.cos(a) * 6, y + Math.sin(a) * 6);
          g.stroke();
        }
        g.beginPath(); g.arc(x, y, 2, 0, Math.PI * 2); g.fill();
      }
    }
  }, 2, 2);
  paperCache.set(hex, t);
  return t;
}

// every build sits on y=0 and is about 0.3 across
const BUILD = {
  musicBox: () => {
    const wood = '#734224', brass = '#dfb44b', velvet = '#9e1c2b';
    const base = outline(mesh(smooth(roundedBox(0.27, 0.1, 0.19, 0.018)), wood, 0, 0.056), 0.004);
    const well = mesh(new THREE.BoxGeometry(0.23, 0.02, 0.15), velvet, 0, 0.102);
    const drum = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.09, 14), brass, -0.03, 0.12, 0.01);
    drum.rotation.z = Math.PI / 2;
    const comb = mesh(new THREE.BoxGeometry(0.09, 0.008, 0.035), '#c4cad4', -0.03, 0.112, -0.035);
    const lid = new THREE.Group();
    lid.position.set(0, 0.106, -0.09);
    lid.rotation.x = -1.05;
    lid.add(
      outline(mesh(smooth(roundedBox(0.27, 0.03, 0.19, 0.012)), wood, 0, 0.015, 0.09), 0.004),
      mesh(new THREE.BoxGeometry(0.23, 0.008, 0.15), velvet, 0, 0.002, 0.09),
    );
    const clasp = mesh(new THREE.BoxGeometry(0.036, 0.026, 0.012), brass, 0, 0.08, 0.096);
    const spindle = mesh(new THREE.CylinderGeometry(0.012, 0.022, 0.075, 12), brass, 0.055, 0.145, 0);
    const star = outline(mesh(starGeo(0.048, 0.014), new THREE.MeshBasicMaterial({ color: '#ffe066' }), 0.055, 0.215, 0), 0.003);
    const key = group(
      mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.04, 8), brass, 0.15, 0.056, 0),
      mesh(new THREE.TorusGeometry(0.016, 0.005, 6, 12), brass, 0.172, 0.066, 0),
      mesh(new THREE.TorusGeometry(0.016, 0.005, 6, 12), brass, 0.172, 0.046, 0),
    );
    key.children[0].rotation.z = Math.PI / 2;
    const g = group(base, well, drum, comb, lid, clasp, spindle, star, key);
    for (const sx of [-0.11, 0.11]) for (const sz of [-0.07, 0.07]) g.add(mesh(new THREE.SphereGeometry(0.013, 8, 6), brass, sx, 0.01, sz));
    return g;
  },
  scarf: (main = '#c81e2a', stripe = '#f4efe4') => {
    const g = new THREE.Group();
    const knit = M('#ffffff', { map: knitTex(main, stripe) });
    for (let i = 0; i < 5; i++) {
      const fold = outline(mesh(new THREE.TorusGeometry(0.105 - i * 0.004, 0.032, 12, 26, Math.PI * 1.45), knit, 0, 0.034 + i * 0.034, 0), 0.0035);
      fold.rotation.set(Math.PI / 2 + (i % 2 ? 0.08 : -0.08), 0, i * 0.55);
      g.add(fold);
    }
    for (const [s, rx, rz] of [[-1, 0.07, 0.11], [1, 0.11, 0.07]]) {
      const tail = outline(mesh(smooth(roundedBox(0.075, 0.024, 0.13, 0.01)), knit, s * rx, 0.016, rz), 0.003);
      tail.rotation.y = s * 0.35;
      g.add(tail);
      for (let t = -2; t <= 2; t++) {
        const fr = mesh(new THREE.CylinderGeometry(0.004, 0.003, 0.032, 6), stripe, s * rx + t * 0.013, 0.01, rz + 0.075);
        fr.rotation.x = Math.PI / 2;
        g.add(fr);
      }
    }
    return g;
  },
  catCharm: () => {
    const cord = mesh(new THREE.TorusGeometry(0.095, 0.011, 8, 32), '#b81d2a', 0, 0.115, -0.01);
    cord.rotation.x = 0.55;
    const ring = mesh(new THREE.TorusGeometry(0.022, 0.005, 6, 18), '#d6dce6', 0, 0.155, 0.04);
    const head = outline(mesh(new THREE.SphereGeometry(0.062, 22, 16), '#eef1f7', 0, 0.095, 0.045), 0.004);
    head.scale.set(1.08, 0.96, 0.92);
    const nose = mesh(new THREE.ConeGeometry(0.007, 0.008, 3), '#e86882', 0, 0.088, 0.104);
    nose.rotation.x = Math.PI;
    const g = group(cord, ring, head, nose);
    for (const s of [-1, 1]) {
      const ear = outline(mesh(new THREE.ConeGeometry(0.026, 0.048, 10), '#eef1f7', s * 0.042, 0.152, 0.045), 0.003);
      ear.rotation.z = -s * 0.32;
      const inner = mesh(new THREE.ConeGeometry(0.014, 0.028, 8), '#f29cb0', s * 0.042, 0.15, 0.056);
      inner.rotation.z = -s * 0.32;
      const eye = mesh(new THREE.TorusGeometry(0.011, 0.0028, 6, 12, Math.PI), '#241c2c', s * 0.024, 0.098, 0.098);
      const blush = mesh(new THREE.SphereGeometry(0.008, 8, 6), '#f49cb2', s * 0.036, 0.084, 0.094);
      blush.scale.z = 0.4;
      g.add(ear, inner, eye, blush);
    }
    const bell = outline(mesh(new THREE.SphereGeometry(0.026, 14, 12), '#f2c244', 0, 0.028, 0.055), 0.003);
    const slot = mesh(new THREE.BoxGeometry(0.032, 0.006, 0.018), '#3a2810', 0, 0.014, 0.068);
    g.add(bell, slot);
    return g;
  },
  starAtlas: () => {
    const navy = '#18234d', pages = '#f5eedc', gold = '#e8be52';
    const book = new THREE.Group();
    const back = outline(mesh(smooth(roundedBox(0.22, 0.012, 0.28, 0.005)), navy, 0, 0.006), 0.0035);
    const block = mesh(smooth(roundedBox(0.205, 0.036, 0.264, 0.004)), pages, 0.006, 0.03);
    const gild = mesh(new THREE.BoxGeometry(0.004, 0.034, 0.26), gold, 0.108, 0.03);
    const spine = outline(mesh(smooth(roundedBox(0.022, 0.058, 0.28, 0.008)), navy, -0.104, 0.029), 0.0035);
    const front = outline(mesh(new THREE.BoxGeometry(0.22, 0.012, 0.28), [M(navy), M(navy), M('#ffffff', { map: atlasCoverTex() }), M(navy), M(navy), M(navy)], 0, 0.054), 0.0035);
    const mark = mesh(new THREE.BoxGeometry(0.02, 0.003, 0.07), '#c81e2a', 0.035, 0.004, 0.155);
    mark.rotation.y = 0.25;
    const emblem = mesh(starGeo(0.026, 0.006), gold, 0.005, 0.062, 0.005);
    emblem.rotation.x = -Math.PI / 2;
    book.add(back, block, gild, spine, front, mark, emblem);
    for (const z of [-0.09, -0.03, 0.03, 0.09]) book.add(mesh(new THREE.BoxGeometry(0.026, 0.061, 0.008), gold, -0.105, 0.029, z));
    book.position.set(0, 0.085, 0);
    book.rotation.x = 0.48;
    const stand = mesh(new THREE.BoxGeometry(0.14, 0.08, 0.12), '#5a3820', 0, 0.04, -0.04);
    return group(stand, book);
  },
  teaTin: () => {
    const body = outline(mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.18, 24), M('#ffffff', { map: teaLabelTex() }), 0, 0.095), 0.004);
    const baseRim = mesh(new THREE.TorusGeometry(0.088, 0.007, 8, 24), '#dfb44b', 0, 0.008);
    baseRim.rotation.x = Math.PI / 2;
    const topRim = mesh(new THREE.TorusGeometry(0.089, 0.007, 8, 24), '#dfb44b', 0, 0.185);
    topRim.rotation.x = Math.PI / 2;
    const lid = outline(mesh(new THREE.CylinderGeometry(0.092, 0.094, 0.032, 24), '#dfb44b', 0, 0.2), 0.0035);
    const dome = mesh(new THREE.CylinderGeometry(0.062, 0.082, 0.018, 24), '#245d34', 0, 0.222);
    const finial = mesh(new THREE.SphereGeometry(0.016, 12, 10), '#dfb44b', 0, 0.24);
    return group(body, baseRim, topRim, lid, dome, finial);
  },
  mugs: () => {
    const g = new THREE.Group();
    const specs = [
      [-0.088, 0.015, -0.18, '#f4efe4', false],
      [0.088, -0.01, 0.18, '#d4526a', true],
    ];
    for (const [x, z, ry, col, ears] of specs) {
      const m = new THREE.Group();
      m.position.set(x, 0, z);
      m.rotation.y = ry;
      const cup = outline(mesh(lathe([[0, 0], [0.052, 0], [0.062, 0.04], [0.064, 0.13], [0.056, 0.13], [0.052, 0.02], [0, 0.02]]), col), 0.004);
      const cocoa = mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.01, 18), '#4a2616', 0, 0.116);
      const handle = outline(mesh(new THREE.TorusGeometry(0.032, 0.0095, 8, 16, Math.PI * 1.15), col, Math.sign(x) * 0.062, 0.072), 0.003);
      handle.rotation.z = -Math.sign(x) * Math.PI / 2;
      m.add(cup, cocoa, handle);
      for (const [mx, mz] of [[-0.016, 0.01], [0.018, 0.008], [0.002, -0.018]]) {
        m.add(mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.012, 8), '#fff8f0', mx, 0.123, mz));
      }
      if (ears) {
        const nose = mesh(new THREE.SphereGeometry(0.005, 8, 6), '#2a1822', 0, 0.068, 0.063);
        m.add(nose);
        for (const s of [-1, 1]) {
          const ear = outline(mesh(new THREE.ConeGeometry(0.02, 0.036, 8), col, s * 0.038, 0.146, 0), 0.003);
          const eye = mesh(new THREE.TorusGeometry(0.009, 0.0025, 6, 12, Math.PI), '#2a1822', s * 0.02, 0.082, 0.061);
          eye.rotation.z = Math.PI;
          m.add(ear, eye);
        }
      }
      g.add(m);
    }
    return g;
  },
  penguin: () => {
    const body = outline(mesh(lathe([[0, 0], [0.072, 0.005], [0.104, 0.065], [0.098, 0.14], [0.084, 0.21], [0.052, 0.255], [0, 0.265]], 28), '#26293a'), 0.0045);
    const belly = mesh(new THREE.SphereGeometry(0.078, 18, 14), '#f6f7fb', 0, 0.096, 0.034);
    belly.scale.set(0.92, 1.12, 0.72);
    const face = mesh(new THREE.SphereGeometry(0.06, 18, 14), '#f6f7fb', 0, 0.196, 0.03);
    const beak = outline(mesh(new THREE.ConeGeometry(0.018, 0.038, 10), '#f29d22', 0, 0.188, 0.096), 0.0025);
    beak.rotation.x = Math.PI / 2;
    const scarfLoop = outline(mesh(new THREE.TorusGeometry(0.076, 0.02, 10, 22), '#c81e2a', 0, 0.155, 0.004), 0.003);
    scarfLoop.rotation.x = Math.PI / 2;
    const scarfTail = outline(mesh(smooth(roundedBox(0.032, 0.075, 0.016, 0.006)), '#c81e2a', 0.042, 0.115, 0.076), 0.0025);
    scarfTail.rotation.z = 0.22;
    const g = group(body, belly, face, beak, scarfLoop, scarfTail);
    for (const s of [-1, 1]) {
      const wing = outline(mesh(new THREE.SphereGeometry(0.036, 12, 10), '#26293a', s * 0.102, 0.115, 0), 0.003);
      wing.scale.set(0.38, 1.35, 0.68);
      wing.rotation.z = -s * 0.28;
      const foot = mesh(smooth(roundedBox(0.044, 0.018, 0.062, 0.007)), '#f29d22', s * 0.045, 0.009, 0.048);
      const eye = mesh(new THREE.SphereGeometry(0.01, 10, 8), '#1c1826', s * 0.024, 0.206, 0.084);
      const shine = mesh(new THREE.SphereGeometry(0.0038, 6, 6), new THREE.MeshBasicMaterial({ color: '#ffffff' }), s * 0.022, 0.209, 0.092);
      const blush = mesh(new THREE.SphereGeometry(0.009, 8, 6), '#f496ad', s * 0.038, 0.19, 0.078);
      blush.scale.z = 0.4;
      g.add(wing, foot, eye, shine, blush);
    }
    return g;
  },
  robot: () => {
    const dial = canvasTex(96, 96, (g) => {
      g.fillStyle = '#7e8fa6';
      g.fillRect(0, 0, 96, 96);
      g.fillStyle = '#f6eedc';
      g.beginPath(); g.arc(48, 46, 28, Math.PI, 0); g.fill();
      g.strokeStyle = '#c81e2a';
      g.lineWidth = 4;
      g.beginPath(); g.moveTo(48, 46); g.lineTo(64, 26); g.stroke();
      for (const [i, c] of [[0, '#c81e2a'], [1, '#f0c040'], [2, '#3a9c58']]) {
        g.fillStyle = c;
        g.fillRect(22 + i * 20, 62, 12, 12);
      }
    });
    const tin = '#8d9cb2', lightTin = '#b4c0d2', red = '#c82430', brass = '#dfb44b';
    const torso = outline(mesh(smooth(roundedBox(0.135, 0.135, 0.096, 0.014)), tin, 0, 0.132), 0.004);
    const plate = mesh(new THREE.PlaneGeometry(0.095, 0.095), new THREE.MeshBasicMaterial({ map: dial }), 0, 0.134, 0.05);
    const head = outline(mesh(smooth(roundedBox(0.102, 0.082, 0.084, 0.014)), lightTin, 0, 0.244), 0.004);
    const ant = mesh(new THREE.CylinderGeometry(0.005, 0.006, 0.04, 8), brass, 0, 0.302);
    const bulb = mesh(new THREE.SphereGeometry(0.013, 10, 8), red, 0, 0.326);
    const grille = mesh(new THREE.BoxGeometry(0.052, 0.014, 0.008), '#2c3240', 0, 0.224, 0.042);
    const stem = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 8), brass, 0, 0.135, -0.068);
    stem.rotation.x = Math.PI / 2;
    const g = group(torso, plate, head, ant, bulb, grille, stem);
    for (const s of [-1, 1]) {
      const loop = mesh(new THREE.TorusGeometry(0.018, 0.005, 6, 12), brass, s * 0.018, 0.135, -0.092);
      const leg = outline(mesh(new THREE.BoxGeometry(0.04, 0.054, 0.044), '#657286', s * 0.038, 0.045), 0.003);
      const boot = outline(mesh(smooth(roundedBox(0.048, 0.026, 0.066, 0.008)), red, s * 0.038, 0.013, 0.01), 0.003);
      const eye = mesh(new THREE.SphereGeometry(0.013, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffe068' }), s * 0.024, 0.252, 0.042);
      const ear = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.016, 10), red, s * 0.056, 0.244);
      ear.rotation.z = Math.PI / 2;
      const arm = outline(mesh(new THREE.CylinderGeometry(0.015, 0.014, 0.088, 10), lightTin, s * 0.086, 0.132, 0.015), 0.003);
      arm.rotation.x = -0.45;
      const claw = mesh(new THREE.TorusGeometry(0.016, 0.005, 6, 12, Math.PI * 1.3), red, s * 0.086, 0.096, 0.042);
      g.add(loop, leg, boot, eye, ear, arm, claw);
    }
    return g;
  },
  notebook: () => {
    const coverMap = canvasTex(128, 160, (g) => {
      g.fillStyle = '#8e3b2c';
      g.fillRect(0, 0, 128, 160);
      g.fillStyle = '#f6eedc';
      g.fillRect(26, 28, 76, 46);
      g.strokeStyle = '#d8a63e';
      g.lineWidth = 3;
      g.strokeRect(30, 32, 68, 38);
      g.fillStyle = '#8e3b2c';
      g.fillRect(42, 46, 44, 3);
      g.fillRect(48, 54, 32, 3);
    });
    const rust = '#8e3b2c';
    const back = outline(mesh(smooth(roundedBox(0.21, 0.01, 0.28, 0.005)), rust, -0.015, 0.005), 0.0035);
    const pages = mesh(smooth(roundedBox(0.196, 0.032, 0.266, 0.004)), '#f5ead2', -0.01, 0.026);
    const spine = outline(mesh(smooth(roundedBox(0.02, 0.05, 0.28, 0.007)), '#6b281c', -0.112, 0.025), 0.0035);
    const front = outline(mesh(new THREE.BoxGeometry(0.21, 0.01, 0.28), [M(rust), M(rust), M('#ffffff', { map: coverMap }), M(rust), M(rust), M(rust)], -0.015, 0.046), 0.0035);
    const strap = mesh(new THREE.BoxGeometry(0.016, 0.054, 0.284), '#28222a', 0.058, 0.026);
    const pen = group(
      outline(mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.19, 10), '#24304a'), 0.002),
      mesh(new THREE.ConeGeometry(0.0075, 0.026, 10), '#dfb44b', 0, -0.108),
      mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.016, 10), '#dfb44b', 0, 0.04),
    );
    pen.rotation.set(Math.PI / 2, 0, -0.14);
    pen.position.set(0.122, 0.009, 0.01);
    return group(back, pages, spine, front, strap, pen);
  },
  gloves: () => {
    const g = new THREE.Group();
    for (const s of [-1, 1]) {
      const m = new THREE.Group();
      m.position.set(s * 0.068, 0.026, s * 0.012);
      m.rotation.set(0, s * 0.26, 0);
      const palm = outline(mesh(smooth(roundedBox(0.088, 0.042, 0.125, 0.02)), '#264b8a', 0, 0, 0.02), 0.004);
      const patch = mesh(smooth(roundedBox(0.064, 0.008, 0.072, 0.004)), '#1b263b', 0, 0.02, 0.024);
      const thumb = outline(mesh(new THREE.CapsuleGeometry(0.018, 0.036, 6, 10), '#264b8a', -s * 0.048, 0, 0.018), 0.003);
      thumb.rotation.set(Math.PI / 2, 0, s * 0.55);
      const cuff = outline(mesh(new THREE.CylinderGeometry(0.048, 0.045, 0.052, 16), '#f4efe4', 0, 0.002, -0.062), 0.0035);
      cuff.rotation.x = Math.PI / 2;
      const strap = mesh(new THREE.BoxGeometry(0.092, 0.046, 0.014), '#c81e2a', 0, 0.001, -0.028);
      m.add(palm, patch, thumb, cuff, strap);
      g.add(m);
    }
    return g;
  },
  deck: () => {
    const boxMap = canvasTex(96, 128, (g) => {
      g.fillStyle = '#b81d2a';
      g.fillRect(0, 0, 96, 128);
      g.strokeStyle = '#ecc04b';
      g.lineWidth = 4;
      g.strokeRect(8, 8, 80, 112);
      g.fillStyle = '#ecc04b';
      g.beginPath(); g.arc(48, 64, 22, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#b81d2a';
      g.font = '700 28px system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('♠', 48, 65);
    });
    const red = '#b81d2a';
    const box = outline(mesh(new THREE.BoxGeometry(0.13, 0.046, 0.18), [M(red), M(red), M('#ffffff', { map: boxMap }), M(red), M(red), M(red)], -0.045, 0.023, -0.01), 0.004);
    box.rotation.y = -0.14;
    const c1 = outline(mesh(new THREE.BoxGeometry(0.118, 0.004, 0.166), M('#ffffff', { map: cardTex('A', '♠', '#1d1d28') }), 0.058, 0.003, 0.018), 0.0025);
    c1.rotation.y = 0.22;
    const c2 = outline(mesh(new THREE.BoxGeometry(0.118, 0.004, 0.166), M('#ffffff', { map: cardTex('Q', '♥', '#c81e2a') }), 0.082, 0.008, -0.005), 0.0025);
    c2.rotation.y = 0.48;
    return group(box, c1, c2);
  },
  keychain: () => {
    const pink = '#f6b3d0';
    const body = outline(mesh(lathe([[0, 0], [0.052, 0.004], [0.076, 0.045], [0.068, 0.1], [0.042, 0.132], [0, 0.14]], 24), pink), 0.004);
    const nose = mesh(new THREE.SphereGeometry(0.0055, 8, 6), '#d95d88', 0, 0.076, 0.072);
    const tail = mesh(new THREE.SphereGeometry(0.022, 10, 8), '#fff7fb', 0, 0.036, -0.072);
    const ring = mesh(new THREE.TorusGeometry(0.034, 0.006, 8, 22), '#cfd6e2', 0, 0.225, 0);
    const link1 = mesh(new THREE.TorusGeometry(0.014, 0.004, 6, 14), '#cfd6e2', 0, 0.182, 0);
    link1.rotation.y = Math.PI / 2;
    const link2 = mesh(new THREE.TorusGeometry(0.014, 0.004, 6, 14), '#cfd6e2', 0, 0.156, 0);
    const g = group(body, nose, tail, ring, link1, link2);
    for (const s of [-1, 1]) {
      const ear = outline(mesh(new THREE.CapsuleGeometry(0.018, 0.058, 6, 10), pink, s * 0.034, 0.162, -0.008), 0.003);
      ear.rotation.set(-0.22, 0, -s * 0.28);
      const paw = mesh(new THREE.SphereGeometry(0.018, 10, 8), '#fff2f7', s * 0.038, 0.018, 0.058);
      const eye = mesh(new THREE.SphereGeometry(0.008, 8, 8), '#221828', s * 0.024, 0.088, 0.068);
      const blush = mesh(new THREE.SphereGeometry(0.008, 8, 6), '#eb729b', s * 0.038, 0.074, 0.062);
      blush.scale.z = 0.4;
      g.add(ear, paw, eye, blush);
    }
    return g;
  },
  mug: () => {
    const coaster = outline(mesh(new THREE.CylinderGeometry(0.088, 0.09, 0.012, 22), '#9c683c', 0, 0.006), 0.003);
    const cup = outline(mesh(lathe([[0, 0.012], [0.062, 0.012], [0.074, 0.055], [0.076, 0.165], [0.067, 0.165], [0.062, 0.03], [0, 0.03]]), '#f4efe4'), 0.004);
    const latte = canvasTex(128, 128, (g) => {
      g.fillStyle = '#5a321c';
      g.fillRect(0, 0, 128, 128);
      g.fillStyle = '#f6ead8';
      g.beginPath();
      g.arc(54, 56, 15, 0, Math.PI * 2);
      g.arc(74, 56, 15, 0, Math.PI * 2);
      g.moveTo(40, 62); g.lineTo(64, 92); g.lineTo(88, 62);
      g.fill();
    });
    const coffee = mesh(new THREE.CylinderGeometry(0.066, 0.066, 0.008, 20), M('#ffffff', { map: latte }), 0, 0.15);
    const handle = outline(mesh(new THREE.TorusGeometry(0.038, 0.011, 8, 18, Math.PI * 1.15), '#f4efe4', 0.073, 0.092), 0.0035);
    handle.rotation.z = -Math.PI / 2;
    const band = mesh(new THREE.CylinderGeometry(0.076, 0.0725, 0.034, 22), '#c89b6e', 0, 0.04);
    return group(coaster, cup, band, coffee, handle);
  },
};

// [build, name, what it is]. name((k, en) => en) and what go to her in english
export const FOR_HER = [
  ['musicBox', (t) => t('market.gift.musicBox', 'Starlight music box'), 'a clockwork music box with a little brass star that turns while it plays'],
  ['scarf', (t) => t('market.gift.scarf', 'Crimson knit scarf'), 'a soft hand-knitted winter scarf, red and cream'],
  ['catCharm', (t) => t('market.gift.catCharm', 'Cat bell charm'), 'a silver cat charm with a tiny bell, on a braided cord'],
  ['starAtlas', (t) => t('market.gift.starAtlas', 'Pocket star atlas'), 'a pocket book of constellations with a gold foil star on the cover'],
  ['teaTin', (t) => t('market.gift.teaTin', 'Winter spice tea'), 'a tin of cinnamon and orange winter tea'],
  ['mugs', (t) => t('market.gift.mugs', 'Odd pair of mugs'), 'two mismatched cocoa mugs, one of them has cat ears'],
  ['penguin', (t) => t('market.gift.penguin', 'Penguin plush'), 'a round penguin plush wearing a red scarf'],
  ['robot', (t) => t('market.gift.robot', 'Wind-up tin robot'), 'a clattering wind-up tin robot with a key in its back, a joke present'],
];

// keyed by her_gift_hint from trip.php GET, the outing you two do most
export const FOR_HIM = {
  cooked: ['notebook', (t) => t('market.him.notebook', 'Recipe notebook'), 'a notebook for the recipes you two cook together'],
  ski: ['gloves', (t) => t('market.him.gloves', 'Ski gloves'), 'warm wool gloves, since his hands are always frozen on the slopes'],
  cards: ['deck', (t) => t('market.him.deck', 'Deck of cards'), 'a new deck of cards, so he stops losing blackjack with the old one'],
  arcade: ['keychain', (t) => t('market.him.keychain', 'Plush keychain'), 'a little plush keychain, like the claw machine prizes'],
  dates: ['mug', (t) => t('market.him.mug', 'Coffee mug'), 'a big coffee mug, for the mornings after your dates'],
  '': ['scarfHim', (t) => t('market.him.scarf', 'Knitted scarf'), 'a warm scarf, because he never dresses for the cold'],
};
const EN = (k, en) => en;
BUILD.scarfHim = () => BUILD.scarf('#264b8a', '#f4efe4');

export const PAPERS = [['pine', '#2a6a3a', (t) => t('market.color.pine', 'Pine green')], ['berry', '#b8202c', (t) => t('market.color.berry', 'Berry red')],
  ['night', '#1e2a5a', (t) => t('market.color.night', 'Midnight blue')], ['kraft', '#b8895a', (t) => t('market.color.kraft', 'Brown kraft')]];
export const RIBBONS = [['gold', '#f0c040', (t) => t('market.color.gold', 'Gold')], ['cream', '#f4efe4', (t) => t('market.color.cream', 'Cream')],
  ['crimson', '#c81e2a', (t) => t('market.color.crimson', 'Crimson')]];

export const build = (key) => BUILD[key]();
export const herPick = (hint) => FOR_HIM[hint] || FOR_HIM[''];

export function present(paper, ribbon) {
  const g = new THREE.Group();
  const wrapMat = M('#ffffff', { map: paperTex(paper) });
  const body = outline(new THREE.Mesh(smooth(roundedBox(0.4, 0.3, 0.4, 0.016)), wrapMat), 0.006);
  body.position.y = 0.15;
  const lid = new THREE.Group();
  lid.add(outline(new THREE.Mesh(smooth(roundedBox(0.434, 0.082, 0.434, 0.014)), wrapMat), 0.006));
  lid.position.y = 0.32;
  const bow = new THREE.Group();
  const band = M(ribbon);
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.442, 0.388, 0.056), band);
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.388, 0.442), band);
  b1.position.y = b2.position.y = 0.182;
  bow.add(b1, b2);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    const loop = outline(new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.019, 8, 18), band), 0.003);
    loop.position.set(Math.cos(a) * 0.055, 0.4, Math.sin(a) * 0.055);
    loop.rotation.set(0.35, -a + Math.PI / 2, 0);
    bow.add(loop);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), band);
  knot.position.y = 0.39;
  const tag = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.004, 0.044), M('#fbf6ea'));
  tag.position.set(0.09, 0.366, 0.08);
  tag.rotation.y = 0.4;
  bow.add(knot, tag);
  g.add(body, lid, bow);
  return {
    group: g,
    untie(k) { bow.scale.setScalar(1 - k); bow.position.y = k * 0.5; bow.rotation.y = k * 3; bow.visible = k < 1; },
    open(k) { lid.position.set(k * 0.32, 0.32 + k * 0.44, 0); lid.rotation.z = -k * 1.2; },
  };
}

function sparkles(w) {
  const N = 80;
  const pos = new Float32Array(N * 3).fill(-999);
  const vel = new Float32Array(N * 3);
  const life = new Float32Array(N);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 0.12, map: puffTex(), color: '#ffe58f', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  }));
  pts.frustumCulled = false;
  w.add(pts);
  let next = 0;
  return {
    burst(at) {
      for (let i = 0; i < 36; i++) {
        const k = next;
        next = (next + 1) % N;
        const a = i / 36 * Math.PI * 2, sp = 0.5 + (i % 5) * 0.22;
        pos.set([at.x, at.y + 0.28, at.z], k * 3);
        vel.set([Math.cos(a) * sp, 1.1 + (i % 4) * 0.35, Math.sin(a) * sp], k * 3);
        life[k] = 0.7 + (i % 3) * 0.2;
      }
    },
    tick(dt) {
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        const k = i * 3;
        vel[k + 1] -= 1.8 * dt;
        for (let a = 0; a < 3; a++) pos[k + a] += vel[k + a] * dt;
        if (life[i] <= 0) pos[k + 1] = -999;
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}

function tween(secs, fn) {
  let t = 0;
  return (dt) => { t = Math.min(secs, t + dt); fn(t / secs); return t >= secs; };
}
const ease = (k) => k * k * (3 - 2 * k);
// left of the tree, clear of the rink boards
const SPOT = V(TREE.x - 2.7, 0, TREE.z + 2.3);
const PED_H = 0.44;

function pedestal() {
  const g = new THREE.Group();
  const trunk = outline(mesh(new THREE.CylinderGeometry(0.36, 0.42, PED_H, 16), '#6b4326', 0, PED_H / 2), 0.008);
  const rings = mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.012, 16), '#b98b58', 0, PED_H + 0.004);
  const cloth = mesh(new THREE.CylinderGeometry(0.3, 0.32, 0.018, 16), '#c81e2a', 0, PED_H + 0.01);
  const snowRim = mesh(new THREE.TorusGeometry(0.4, 0.06, 8, 18), '#e8eef8', 0, 0.04);
  snowRim.rotation.x = Math.PI / 2;
  g.add(trunk, rings, cloth, snowRim, blob(0.58, 0.28));
  return g;
}

export function preview() {
  const g = new THREE.Group();
  g.add(present('#b8202c', '#f0c040').group);
  const p2 = present('#2a6a3a', '#f4efe4').group;
  p2.position.set(0.54, 0, 0.08);
  p2.rotation.y = -0.35;
  p2.scale.setScalar(0.76);
  const toy = build('penguin');
  toy.position.set(-0.42, 0, 0.18);
  toy.rotation.y = 0.35;
  toy.scale.setScalar(1.05);
  g.add(p2, toy);
  return { group: g, eye: V(0.08, 0.78, 1.58), look: V(0.05, 0.22, 0) };
}

export function play({ s, t, OOC, o, panel, hud, text, button, view, signal, FALLBACK, hint }) {
  const fx = square(s);
  const w = s.world, cam = s.camera;
  const spark = sparkles(w);

  const shop = stall('#c81e2a', '#f4efe4', 'bare');
  shop.position.set(0, 0, 12);
  const runner = mesh(new THREE.BoxGeometry(2.86, 0.016, 0.96), '#225834', 0, 1.192, 0.15);
  const trim = mesh(new THREE.BoxGeometry(2.92, 0.012, 1.0), '#e8be52', 0, 1.187, 0.15);
  const riser = outline(mesh(smooth(roundedBox(2.86, 0.18, 0.42, 0.014)), '#6d4325', -0.08, 1.278, -0.12), 0.005);
  const riserCloth = mesh(new THREE.BoxGeometry(2.78, 0.012, 0.38), '#9e1c2b', -0.08, 1.37, -0.12);
  const counterLight = new THREE.PointLight('#ffd596', 6.5, 6, 1.3);
  counterLight.position.set(0, 2.15, 0.85);
  shop.add(runner, trim, riser, riserCloth, counterLight);
  w.add(shop);

  const BACK_X = [-1.2, -0.46, 0.28, 1.02];
  const FRONT_X = [-0.84, -0.1, 0.64, 1.24];
  const slotAt = (i) => (i < 4
    ? V(BACK_X[i], 1.378, 12 - 0.12)
    : V(FRONT_X[i - 4], 1.202, 12 + 0.36));
  const items = FOR_HER.map(([kind], i) => {
    const m = build(kind);
    m.position.copy(slotAt(i));
    m.scale.setScalar(1.38);
    m.userData.i = i;
    w.add(m);
    return m;
  });
  const selRing = new THREE.Mesh(
    new THREE.RingGeometry(0.16, 0.21, 28),
    new THREE.MeshBasicMaterial({ color: '#ffe07d', side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
  );
  selRing.rotation.x = -Math.PI / 2;
  const selGlow = glow('#ffd678', 0.62, 0.55);
  w.add(selRing, selGlow);

  cam.position.set(0, 1.92, 14.32);
  cam.lookAt(0, 1.28, 12.05);
  let pick = 0, beat = null, clock = 0;
  let couple = null;
  const ray = new THREE.Raycaster();
  s.run((dt) => {
    clock += dt;
    fx.tick(dt);
    spark.tick(dt);
    if (items.length) {
      const sp = slotAt(pick);
      selRing.position.set(sp.x, sp.y + 0.004, sp.z);
      selGlow.position.set(sp.x, sp.y + 0.12, sp.z);
      items.forEach((m, i) => {
        const base = slotAt(i);
        m.rotation.y = i === pick ? m.rotation.y + dt * 1.25 : 0;
        m.position.y = base.y + (i === pick ? 0.055 + Math.sin(clock * 3.2) * 0.012 : 0);
      });
    }
    if (couple) {
      couple.her.pose(0.05, 0, clock, { stand: { hold: couple.herHold, look: -0.5, nod: couple.herNod } });
      couple.me.pose(0.05, 0, clock + 1.4, { stand: { hold: couple.meHold, look: 0.5, nod: couple.meNod } });
    }
    if (beat && beat(dt)) beat = null;
  });
  const run = (secs, fn) => new Promise((done) => { beat = tween(secs, (k) => { fn(ease(k)); if (k >= 1) done(); }); });
  const name = (i) => FOR_HER[i][1](t);

  return new Promise((resolve) => {
    let browsing = true;
    function choose() {
      hud(t('market.pickGift', 'Pick something for {name}', { name: o.her() }));
      panel.replaceChildren(text(name(pick), 'big'),
        Object.assign(button('<', () => { pick = (pick + 7) % 8; choose(); }), { ariaLabel: t('market.prev', 'Previous') }),
        Object.assign(button('>', () => { pick = (pick + 1) % 8; choose(); }), { ariaLabel: t('market.next', 'Next') }),
        button(t('market.thisOne', 'This one'), wrap, 'go'));
    }
    view.addEventListener('pointerdown', (e) => {
      if (!browsing || !items.length) return;
      ray.setFromCamera(s.ndc(e), cam);
      const hit = ray.intersectObjects(items, true)[0];
      if (!hit) return;
      let n = hit.object;
      while (n && n.userData.i === undefined) n = n.parent;
      if (!n) return;
      pick = n.userData.i;
      choose();
    }, { signal });
    window.addEventListener('keydown', (e) => {
      if (!browsing || e.target.tagName === 'INPUT') return;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); pick = (pick + 7) % 8; choose(); }
      if (e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); pick = (pick + 1) % 8; choose(); }
    }, { signal });

    let paper = PAPERS[1], ribbon = RIBBONS[0], box = null;
    function wrap() {
      browsing = false;
      shop.remove(riser, riserCloth);
      w.remove(selRing, selGlow);
      for (const m of items) if (m.userData.i !== pick) w.remove(m);
      const gift = items[pick];
      items.length = 0;
      box = present(paper[1], ribbon[1]);
      box.group.position.set(0, 1.202, 12.28);
      box.untie(1);
      box.open(1);
      w.add(box.group);
      gift.position.set(0, 1.305, 12.28);
      const swatch = (list, cur, set) => list.map((row) => {
        const b = button('', () => { set(row); redo(); }, 'pick swatch' + (cur === row ? ' on' : ''));
        b.style.setProperty('--swatch', row[1]);
        b.setAttribute('aria-label', row[2](t));
        return b;
      });
      function redo() {
        w.remove(box.group);
        box = present(paper[1], ribbon[1]);
        box.group.position.set(0, 1.202, 12.28);
        box.untie(1);
        box.open(1);
        w.add(box.group);
        hud(t('market.wrapIt', 'Paper and ribbon'));
        panel.replaceChildren(text(name(pick), 'big'), ...swatch(PAPERS, paper, (v) => { paper = v; }), ...swatch(RIBBONS, ribbon, (v) => { ribbon = v; }),
          button(t('market.wrap', 'Wrap it'), async () => {
            panel.replaceChildren();
            await run(0.6, (k) => { gift.position.y = 1.305 - k * 0.2; gift.scale.setScalar(1.38 * (1 - k * 0.52)); });
            gift.visible = false;
            await run(0.5, (k) => box.open(1 - k));
            await run(0.5, (k) => box.untie(1 - k));
            giveHer(gift);
          }, 'go'));
      }
      redo();
    }

    const stageRoot = new THREE.Group();
    function stageUnderTree() {
      const stump = pedestal();
      stump.position.copy(SPOT);
      const warm = new THREE.PointLight('#ffd28e', 8, 9, 1.3);
      warm.position.set(SPOT.x - 0.4, 2.2, SPOT.z + 1.4);
      const me = figure('me'), her = figure('her');
      me.root.position.set(SPOT.x - 0.72, 0, SPOT.z + 0.46);
      me.root.rotation.y = Math.PI + 2.28;
      her.root.position.set(SPOT.x + 0.78, 0, SPOT.z - 0.36);
      her.root.rotation.y = Math.PI - 0.72;
      const shMe = blob(0.46, 0.28), shHer = blob(0.44, 0.28);
      shMe.position.set(me.root.position.x, 0.02, me.root.position.z);
      shHer.position.set(her.root.position.x, 0.02, her.root.position.z);
      stageRoot.add(stump, warm, me.root, her.root, shMe, shHer);
      w.add(stageRoot);
      couple = { me, her, meHold: 0.35, herHold: 0.45, meNod: 0.08, herNod: 0.14 };
    }

    async function giveHer(gift) {
      w.remove(shop);
      stageUnderTree();
      const top = V(SPOT.x, PED_H + 0.02, SPOT.z);
      cam.position.set(SPOT.x - 0.48, 1.54, SPOT.z + 2.28);
      cam.lookAt(SPOT.x + 0.08, 0.96, SPOT.z - 0.22);
      box.group.position.copy(top);
      w.remove(gift);
      gift.position.set(top.x, top.y + 0.08, top.z);
      gift.scale.setScalar(1.55);
      o.hide();
      hud(t('market.herOpens', '{name} is opening it', { name: o.her() }));
      await run(0.8, (k) => box.untie(k));
      await run(0.8, (k) => box.open(k));
      spark.burst(top);
      gift.visible = true;
      w.add(gift);
      couple.herHold = 0.2;
      await run(1.2, (k) => { gift.position.y = top.y + 0.08 + k * 0.46; gift.rotation.y = k * 4; });
      const [, named, what] = FOR_HER[pick];
      const label = named(EN);
      o.react(`${OOC}under the big tree at the Christmas market you just unwrapped the present Anon picked for you at a stall: ${what} (${label}), wrapped in ${paper[0]} paper with a ${ribbon[0]} ribbon. React out loud in one or two lines, honestly and in character, the way you actually feel about him right now. No narration.)`, FALLBACK.gift);
      panel.replaceChildren(button(t('market.herTurn', 'Her turn'), () => giveHim(gift, label), 'go'));
    }

    async function giveHim(gift, given) {
      const [kind, named, why] = herPick(hint);
      const label = named(EN);
      const top = V(SPOT.x, PED_H + 0.02, SPOT.z);
      w.remove(gift);
      w.remove(box.group);
      const mine = present(PAPERS[(pick + 2) % 4][1], RIBBONS[(pick + 1) % 3][1]);
      mine.group.position.copy(top);
      w.add(mine.group);
      const his = build(kind);
      his.scale.setScalar(1.55);
      his.position.set(top.x, top.y + 0.08, top.z);
      his.visible = false;
      w.add(his);
      couple.herHold = 0.5;
      couple.meHold = 0.45;
      o.react(`${OOC}under the tree at the Christmas market you hand Anon the present you got him. Inside is ${why} (${label}). Say one line out loud as you give it to him, in character, do not say what it is yet. No narration.)`, FALLBACK.give);
      const step = async (k) => {
        panel.replaceChildren();
        if (k === 0) {
          await run(0.8, (x) => mine.untie(x));
          panel.replaceChildren(button(t('market.lid', 'Lift the lid'), () => step(1), 'go'));
          return;
        }
        await run(0.8, (x) => mine.open(x));
        spark.burst(top);
        his.visible = true;
        couple.meHold = 0.2;
        await run(1.2, (x) => { his.position.y = top.y + 0.08 + x * 0.46; his.rotation.y = x * 4; });
        o.react(`${OOC}Anon just opened your present under the tree: ${why} (${label}). Say why you picked it, in one or two lines, in character. If you'd rather not admit you thought about it for long, don't. No narration.)`, FALLBACK.give);
        couple = null;
        w.remove(stageRoot);
        o.show();
        s.pause();
        hud();
        panel.replaceChildren(text(t('market.gotYou', 'You got: {gift}', { gift: named(t) }), 'big'),
          button(t('market.back', 'Back to the square'), () => resolve({
            given, received: label,
            summary: `under the tree you two swapped presents, he gave you ${given} and you gave him ${label}`,
          }), 'go'));
      };
      window.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT' || (e.code !== 'Space' && e.code !== 'Enter')) return;
        panel.querySelector('button.go')?.click();
      }, { signal });
      panel.replaceChildren(button(t('market.ribbon', 'Pull the ribbon'), () => step(0), 'go'));
    }

    choose();
  });
}
