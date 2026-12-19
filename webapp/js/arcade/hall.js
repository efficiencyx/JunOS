// the arcade around whatever machine you're on. carpet, rows of
// cabinets, neon, a lot of little lights. the machine sits at the
// origin, floor is y -1.4. machines are Kenney's Mini Arcade out of
// tools/art/make_arcade_props.py, load() failing keeps the box ones

import { THREE, seeded, mat, outline, canvasTex } from '../trip/three-stage.js?v=5';
import { dress } from '../holiday/decor3d.js?v=1';

const FLOOR = -1.4, CEIL = 3.6;
const NEON = ['#ff4fa3', '#3fe0ff', '#b46bff', '#ffe36a', '#4fff9a'];
const KIT = {};
// [prop, x, z, turn]. back wall z -6, side walls x +/-10, the
// claw machine and the gallery stall need |x| < 2.2 around 0 clear
const L = Math.PI / 2, R = -L;
const BACK = [['dance-machine', -8.2], ['arcade-machine', -6.5], ['arcade-machine', -5.45], ['arcade-machine', -4.4],
  ['basketball-game', -2.6], ['basketball-game', -0.9], ['pinball', 0.75], ['pinball', 2.05],
  ['arcade-machine', 3.6], ['arcade-machine', 4.65], ['arcade-machine', 5.7], ['dance-machine', 7.9]];
const SPOTS = [
  ...BACK.map(([n, x]) => [n, x, -6, 0]),
  ...[-3.4, -2.1, -0.8].map((z) => ['gambling-machine', -10, z, L]),
  ['vending-machine', -10, 0.9, L], ['vending-machine', -10, 2.2, L], ['ticket-machine', -10, 3.5, L],
  ['prizes', 10, -3.3, R], ['prizes', 10, -1.3, R], ['cash-register', 7.6, -2.3, R],
  ['ticket-machine', 10, 1.2, R], ['prize-wheel', 10, 2.6, R],
  ['air-hockey', -5.2, -1.6, 0.25],
  ['arcade-machine', 3.9, -2.3, -0.2], ['arcade-machine', 4.95, -2.1, -0.2], ['arcade-machine', 6, -1.9, -0.2],
];

export function load() {
  return KIT.ready ||= new THREE.GLTFLoader().loadAsync(new URL('../../scene/3d/arcade/props.glb?v=1', import.meta.url).href).then((gltf) => {
    const map = gltf.scene.getObjectByProperty('isMesh', true).material.map;
    KIT.mat = mat('#ffffff', { map });
    for (const m of gltf.scene.children) if (m.isMesh) KIT[m.name] = m.geometry;
  });
}

function prop(name, x, z, ry) {
  const geo = KIT[name];
  geo.computeBoundingBox();
  const b = geo.boundingBox;
  const m = outline(new THREE.Mesh(geo, KIT.mat), 0.01);
  m.rotation.y = ry;
  m.position.set(x, FLOOR, z);
  // x/z is the wall line for the ones against a wall, step out by the depth
  if (Math.abs(x) === 10 || z === -6) m.translateZ((b.max.z - b.min.z) / 2 + 0.1);
  return m;
}

let glowTex = null;
function glow(color, size) {
  glowTex ||= canvasTex(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, '#ffffffff');
    r.addColorStop(0.25, '#ffffff66');
    r.addColorStop(1, '#ffffff00');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  });
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  sp.scale.setScalar(size);
  return sp;
}

function carpet(rand) {
  return canvasTex(256, 256, (g) => {
    g.fillStyle = '#120e26';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = NEON[Math.floor(rand() * NEON.length)];
      g.strokeStyle = g.fillStyle;
      g.lineWidth = 3;
      const x = rand() * 256, y = rand() * 256, k = rand();
      g.beginPath();
      if (k < 0.35) { g.arc(x, y, 3 + rand() * 6, 0, Math.PI * 2); g.stroke(); }
      else if (k < 0.65) { g.moveTo(x, y); g.lineTo(x + 10, y - 12); g.lineTo(x + 20, y); g.closePath(); g.fill(); }
      else { g.moveTo(x, y); for (let j = 1; j < 5; j++) g.lineTo(x + j * 6, y + (j % 2 ? -6 : 6)); g.stroke(); }
    }
  }, 5);
}

function wallTex() {
  return canvasTex(256, 512, (g) => {
    g.fillStyle = '#1a1230';
    g.fillRect(0, 0, 256, 512);
    g.fillStyle = '#221840';
    g.fillRect(0, 0, 6, 512);
    g.fillStyle = '#100a1e';
    g.fillRect(0, 380, 256, 132);
    g.fillStyle = '#ff4fa3';
    g.fillRect(0, 374, 256, 6);
  }, 10, 1);
}

function ceilTex() {
  return canvasTex(128, 128, (g) => {
    g.fillStyle = '#0c0a16';
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#1c1830';
    g.lineWidth = 6;
    g.strokeRect(0, 0, 128, 128);
  }, 10, 8);
}

const neonText = (text, color, w, h) => canvasTex(w, h, (g) => {
  g.font = `900 ${h * 0.42}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.shadowColor = color;
  g.shadowBlur = h * 0.15;
  g.lineWidth = h * 0.06;
  g.strokeStyle = color;
  for (let i = 0; i < 3; i++) g.strokeText(text, w / 2, h / 2, w * 0.9);
  g.shadowBlur = 0;
  g.fillStyle = '#ffffff';
  g.fillText(text, w / 2, h / 2, w * 0.9);
});

const POSTERS = [['STAR RALLY', '#3fe0ff', '#1d2a6a'], ['NEKO DASH', '#ffe36a', '#5a1d4a'], ['GHOST PARTY', '#b46bff', '#1d1640'], ['TURBO 99', '#ff4fa3', '#2a1030']];
function poster([title, ink, bg], rand) {
  return canvasTex(128, 192, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, 128, 192);
    for (let i = 0; i < 24; i++) {
      g.fillStyle = '#ffffff' + ['30', '60', 'a0'][i % 3];
      g.fillRect(rand() * 128, rand() * 130, 2, 2);
    }
    g.fillStyle = ink;
    g.beginPath(); g.arc(64, 78, 34, 0, Math.PI * 2); g.fill();
    g.fillStyle = bg;
    g.beginPath(); g.arc(78, 66, 26, 0, Math.PI * 2); g.fill();
    g.fillStyle = ink;
    g.font = '900 20px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(title, 64, 158, 116);
    g.strokeStyle = ink;
    g.lineWidth = 6;
    g.strokeRect(3, 3, 122, 186);
  });
}

function screenTex(rand) {
  const hue = Math.floor(rand() * 360);
  return canvasTex(128, 96, (g) => {
    g.fillStyle = `hsl(${hue} 70% 12%)`;
    g.fillRect(0, 0, 128, 96);
    for (let i = 0; i < 14; i++) {
      g.fillStyle = `hsl(${(hue + rand() * 160) % 360} 90% ${50 + rand() * 25}%)`;
      g.fillRect(Math.floor(rand() * 16) * 8, Math.floor(rand() * 12) * 8, 8 * (1 + Math.floor(rand() * 3)), 8);
    }
    g.fillStyle = '#00000040';
    for (let y = 0; y < 96; y += 3) g.fillRect(0, y, 128, 1);
  });
}

function cabinet(rand) {
  const g = new THREE.Group();
  const color = ['#1c1a3a', '#2a0f2a', '#0f2a3a', '#2a2a2a'][Math.floor(rand() * 4)];
  const shell = mat(color);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.9, 0.8), shell);
  body.position.y = FLOOR + 0.95;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.5), new THREE.MeshBasicMaterial({ map: screenTex(rand) }));
  screen.position.set(0, FLOOR + 1.35, 0.41);
  screen.rotation.x = -0.12;
  const neon = NEON[Math.floor(rand() * NEON.length)];
  const marquee = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.22, 0.3), new THREE.MeshBasicMaterial({ color: neon }));
  marquee.position.set(0, FLOOR + 1.98, 0.28);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.32), shell);
  deck.position.set(0, FLOOR + 1.02, 0.52);
  deck.rotation.x = 0.25;
  const halo = glow(neon, 1.1);
  halo.position.set(0, FLOOR + 1.98, 0.5);
  const tv = glow('#9fd8ff', 0.9);
  tv.position.set(0, FLOOR + 1.35, 0.5);
  tv.material.opacity = 0.35;
  for (const x of [-0.18, 0, 0.18]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 10), new THREE.MeshBasicMaterial({ color: NEON[Math.floor(rand() * NEON.length)] }));
    b.position.set(x, FLOOR + 1.07, 0.55);
    b.rotation.x = 0.25;
    g.add(b);
  }
  g.add(body, screen, marquee, deck, halo, tv);
  return g;
}


export function hall(s) {
  const rand = seeded(7);
  const w = s.world;
  s.hemi.intensity = 0.8;
  s.hemi.groundColor.set('#3a2a5a');
  s.sun.intensity = 1.1;
  s.sun.color.set('#fff0e0');

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 16), mat('#ffffff', { map: carpet(rand) }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, FLOOR, 1);
  const wallMat = mat('#ffffff', { map: wallTex() });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(20, CEIL - FLOOR), wallMat);
  back.position.set(0, (CEIL + FLOOR) / 2, -6);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(20, 16), new THREE.MeshBasicMaterial({ map: ceilTex() }));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(0, CEIL, 1);
  w.add(floor, back, ceil);
  for (const x of [-10, 10]) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(16, CEIL - FLOOR), wallMat);
    side.position.set(x, (CEIL + FLOOR) / 2, 1);
    side.rotation.y = -Math.sign(x) * Math.PI / 2;
    w.add(side);
  }

  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.5), new THREE.MeshBasicMaterial({ map: neonText('STARLIGHT ARCADE', '#ff4fa3', 1024, 256), transparent: true, depthWrite: false }));
  sign.position.set(0, 1.55, -5.97);
  const signGlow = glow('#ff4fa3', 5);
  signGlow.scale.y = 1.6;
  signGlow.material.opacity = 0.45;
  signGlow.position.set(0, 1.55, -5.9);
  w.add(sign, signGlow);
  [[-5.6, -5.97, 0], [5.6, -5.97, 0], [-9.97, -2, L], [-9.97, 1.5, L], [9.97, -0.2, R], [9.97, 3.6, R]].forEach(([x, z, ry], i) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.65), new THREE.MeshBasicMaterial({ map: poster(POSTERS[i % POSTERS.length], rand) }));
    p.position.set(x, 1.55, z);
    p.rotation.y = ry;
    w.add(p);
  });

  if (KIT.mat) for (const spot of SPOTS) w.add(prop(...spot));
  else {
    for (let i = 0; i < 8; i++) {
      const c = cabinet(rand);
      c.position.set(-7 + i * 2, 0, -5.4);
      w.add(c);
    }
    for (const x of [-9.4, 9.4]) {
      for (const z of [-3.2, -1.4, 0.4, 2.2]) {
        const c = cabinet(rand);
        c.position.set(x, 0, z);
        c.rotation.y = -Math.sign(x) * Math.PI / 2;
        w.add(c);
      }
    }
  }

  const tubes = [[0, 2.9, -5.95, 18, 0], [-9.95, 2.9, 0, 14, Math.PI / 2], [9.95, 2.9, 0, 14, Math.PI / 2]];
  tubes.forEach(([x, y, z, len, ry], i) => {
    for (const [dy, color] of [[0, NEON[i % 2]], [0.25, NEON[2]]]) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, len, 8), new THREE.MeshBasicMaterial({ color }));
      tube.rotation.set(0, ry, Math.PI / 2);
      tube.position.set(x, y + dy, z);
      w.add(tube);
      for (let k = 0; k < len; k += 1.2) {
        const g = glow(color, 0.9);
        const off = k - len / 2;
        g.position.set(x + (ry ? 0 : off), y + dy, z + (ry ? off : 0));
        w.add(g);
      }
    }
  });

  for (let i = 0; i < 6; i++) {
    const x = -5 + (i % 3) * 5, z = i < 3 ? -3 : 2;
    const panel = new THREE.Mesh(new THREE.CircleGeometry(0.35, 20), new THREE.MeshBasicMaterial({ color: '#fff4dc' }));
    panel.rotation.x = Math.PI / 2;
    panel.position.set(x, CEIL - 0.01, z);
    const g = glow('#fff4dc', 1.6);
    g.position.set(x, CEIL - 0.1, z);
    w.add(panel, g);
  }

  dress('arcade', w);

  for (const [color, x, y, z, power] of [['#ff4fa3', -6, 2.4, -3, 9], ['#3fe0ff', 6, 2.4, -3, 9], ['#b46bff', 0, 3, -5, 7], ['#ffd8a0', 0, 3.2, 3, 6]]) {
    const light = new THREE.PointLight(color, power, 14, 1.4);
    light.position.set(x, y, z);
    w.add(light);
  }
}

export { glow };
