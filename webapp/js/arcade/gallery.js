// cork gun stall. corks are real projectiles (they drop, aim high)
// and a bottle only goes over if the cork tips it past its balance
// point, which means the neck. a body shot just makes it wobble.
// points count when it falls off the back of the shelf

import { THREE, mat, outline, smooth, roundedBox, canvasTex } from '../trip/three-stage.js?v=5';
import { hall, glow } from './hall.js?v=6';
import { plush, KINDS } from './claw.js?v=8';

export const NAME = 'cork gun shooting gallery';
export const title = (t) => t('arcade.gallery', 'Shooting gallery');
export const rule = (t) => t('arcade.galleryRule', '{n} corks each', { n: CORKS });

const CORKS = 6;
const G = 9.8;
const SPEED = 22;
const CORK_R = 0.025;
const SUB = 8;
const SPAN = 3.1;
const SHELF_Z = -0.3, EDGE_Z = -0.55;
const H = 0.56, BASE_R = 0.1;
// tipping about the back edge of the base. COM at 0.22 up, so it
// goes over once it leans past atan(0.1 / 0.22) = 0.43 rad
const COM = 0.22, LEVER = Math.hypot(COM, BASE_R), BALANCE = Math.atan(BASE_R / COM);
const INERTIA = LEVER * LEVER + 0.01;
const KICK = 0.55;
const SHELVES = [
  { y: 0.55, speed: 0, points: 1, count: 5 },
  { y: 1.3, speed: -0.45, points: 2, count: 5 },
  { y: 2.05, speed: 0.8, points: 3, count: 4 },
];
const GLASS = ['#2f8f4a', '#7a3a12', '#7fc8e0', '#a8203a'];
const LABELS = ['#f4ead2', '#ffe36a', '#f4f4fa', '#ffb0c8'];

const PROFILE = [[0, 0], [0.1, 0], [0.11, 0.02], [0.11, 0.3], [0.1, 0.35], [0.06, 0.41], [0.042, 0.47], [0.042, 0.54], [0.047, 0.55], [0.044, H], [0, H]];
const radiusAt = (y) => {
  for (let i = 1; i < PROFILE.length; i++) {
    const [r0, y0] = PROFILE[i - 1], [r1, y1] = PROFILE[i];
    if (y <= y1 && y1 > y0) return r0 + (r1 - r0) * (y - y0) / (y1 - y0);
  }
  return 0;
};

const stripes = (a, b, n) => canvasTex(256, 8, (g) => {
  for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? b : a; g.fillRect(i * 256 / n, 0, 256 / n + 1, 8); }
});

const wallpaper = () => canvasTex(64, 64, (g) => {
  g.fillStyle = '#3a1830';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#4a2040';
  g.beginPath(); g.moveTo(32, 4); g.lineTo(60, 32); g.lineTo(32, 60); g.lineTo(4, 32); g.fill();
  g.fillStyle = '#e0405a40';
  g.beginPath(); g.arc(32, 32, 4, 0, Math.PI * 2); g.fill();
}, 12, 6);

const turn = (pts, seg = 48) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
const glassGeo = turn(new THREE.SplineCurve(PROFILE.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(40).map(v => [Math.max(0, v.x), Math.max(0, v.y)]), 40);
const liquidGeo = turn([[0, 0.012], [0.094, 0.012], [0.102, 0.03], [0.102, 0.29], [0, 0.29]]);
const labelGeo = new THREE.CylinderGeometry(0.113, 0.113, 0.12, 48, 1, true, -Math.PI);
const capGeo = (() => {
  const g = new THREE.CylinderGeometry(0.044, 0.049, 0.022, 42, 2);
  const p = g.attributes.position;
  // crimped skirt, 21 teeth like a real crown cap
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > 0) continue;
    const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.07 * Math.max(0, Math.cos(a * 21));
    p.setX(i, p.getX(i) * k);
    p.setZ(i, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
})();

// emissive, so the streak can be lighter than the glass itself
const shine = canvasTex(256, 8, (g) => {
  g.fillStyle = '#000000';
  g.fillRect(0, 0, 256, 8);
  g.fillStyle = '#ffffff';
  g.fillRect(14, 0, 9, 8);
  g.fillStyle = '#9a9a9a';
  g.fillRect(30, 0, 4, 8);
});
const labels = new Map();
function labelTex(bg) {
  if (labels.has(bg)) return labels.get(bg);
  const tex = canvasTex(512, 128, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, 512, 128);
    g.fillStyle = '#e0405a';
    g.fillRect(0, 10, 512, 10);
    g.fillRect(0, 108, 512, 10);
    g.beginPath();
    g.arc(256, 64, 34, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = bg;
    g.font = '900 30px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('POP', 256, 66);
  });
  labels.set(bg, tex);
  return tex;
}
const glasses = new Map();
const glassMat = (c) => glasses.get(c) || glasses.set(c, mat(c, { transparent: true, opacity: 0.55, emissive: '#ffffff', emissiveMap: shine, depthWrite: false })).get(c);
const fizz = new Map();
const liquidMat = (c) => fizz.get(c) || fizz.set(c, mat(new THREE.Color(c).multiplyScalar(0.7))).get(c);

function bottle(rand) {
  const pivot = new THREE.Group();
  const g = new THREE.Group();
  g.position.z = BASE_R;
  const c = GLASS[Math.floor(rand() * GLASS.length)];
  const liquid = new THREE.Mesh(liquidGeo, liquidMat(c));
  const glass = outline(new THREE.Mesh(glassGeo, glassMat(c)), 0.006);
  glass.renderOrder = 1;
  const label = new THREE.Mesh(labelGeo, mat('#ffffff', { map: labelTex(LABELS[Math.floor(rand() * LABELS.length)]) }));
  label.position.y = 0.17;
  const cap = outline(new THREE.Mesh(capGeo, mat(rand() < 0.5 ? '#e0b84a' : '#d04050')), 0.004);
  cap.position.y = H + 0.008;
  g.add(liquid, glass, label, cap);
  pivot.add(g);
  return pivot;
}

function booth(w) {
  const wood = mat('#8a5428');
  const dark = mat('#4a2c18');
  const add = (geo, m, x, y, z) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    w.add(mesh);
    return mesh;
  };
  add(new THREE.PlaneGeometry(9, 4.5), mat('#ffffff', { map: wallpaper() }), 0, 1.6, -1.3);
  const skirt = stripes('#e0405a', '#f4f0e8', 10);
  skirt.wrapS = THREE.RepeatWrapping;
  skirt.repeat.x = 4;
  add(new THREE.PlaneGeometry(7.2, SHELVES[0].y - 0.15), mat('#ffffff', { map: skirt }), 0, (SHELVES[0].y - 0.15) / 2, -0.03);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    const kind = KINDS[(i * 2 + (s > 0 ? 1 : 0)) % KINDS.length];
    const p = plush(kind, 0.2);
    p.position.set(s * 3.08, 0.75 + i * 0.75, 0.25);
    p.rotation.y = -s * 0.5;
    w.add(p);
  }
  // the stall's own floor, or you look down past the counter at the hall carpet
  add(new THREE.BoxGeometry(7.2, 0.04, 2.7), dark, 0, -0.02, 0.02);
  const awning = stripes('#e0405a', '#f4f0e8', 14);
  const flap = add(new THREE.BoxGeometry(8, 0.5, 0.05), mat('#ffffff', { map: awning }), 0, 3.05, 0.6);
  flap.rotation.x = -0.3;
  add(new THREE.BoxGeometry(8, 0.08, 1.6), mat('#ffffff', { map: awning }), 0, 3.3, -0.2);
  for (const x of [-3.55, 3.55]) add(new THREE.BoxGeometry(0.6, 4.9, 1.8), dark, x, 1.05, -0.3);
  add(new THREE.BoxGeometry(8, 1.4, 0.5), wood, 0, -0.7, 1.6);
  add(new THREE.BoxGeometry(8, 0.06, 0.6), mat('#b07838'), 0, 0.02, 1.6);
  for (const s of SHELVES) {
    add(new THREE.BoxGeometry(7.2, 0.07, 0.5), wood, 0, s.y - 0.035, SHELF_Z);
    add(new THREE.BoxGeometry(7.2, 0.12, 0.04), dark, 0, s.y - 0.09, -0.04);
  }
  const bulb = new THREE.SphereGeometry(0.05, 8, 6);
  for (let i = 0; i < 15; i++) {
    const on = i % 3 === 0 ? '#ffd27a' : '#fff0c0';
    const y = 2.78 - Math.sin(i / 14 * Math.PI) * 0.12;
    add(bulb, new THREE.MeshBasicMaterial({ color: on }), -3.5 + i * 0.5, y, 0.45);
    const halo = glow(on, 0.5);
    halo.position.set(-3.5 + i * 0.5, y, 0.45);
    w.add(halo);
  }
  const lamp = new THREE.PointLight('#ffd8a0', 6, 9, 1.6);
  lamp.position.set(0, 2.7, 1.2);
  w.add(lamp);
}

// forward is +z, that's what lookAt() points at the target
function gun() {
  const g = new THREE.Group();
  const wood = mat('#b86e32');
  const metal = mat('#5a6070');
  const brass = mat('#e8b850');
  const s = new THREE.Shape();
  s.moveTo(0, 0.025);
  s.quadraticCurveTo(0.22, 0.045, 0.42, 0.036);
  s.quadraticCurveTo(0.446, 0.034, 0.44, 0);
  s.lineTo(0.43, -0.086);
  s.quadraticCurveTo(0.3, -0.06, 0.16, -0.036);
  s.quadraticCurveTo(0.1, -0.03, 0.086, -0.074);
  s.quadraticCurveTo(0.07, -0.092, 0.046, -0.082);
  s.quadraticCurveTo(0.04, -0.04, 0, -0.026);
  s.lineTo(0, 0.025);
  const side = new THREE.ExtrudeGeometry(s, { depth: 0.042, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 4, curveSegments: 18 });
  side.translate(0, 0, -0.021);
  side.rotateY(Math.PI / 2);
  const stock = outline(new THREE.Mesh(smooth(side), wood), 0.004);
  const pad = new THREE.Mesh(smooth(roundedBox(0.058, 0.122, 0.014, 0.006, 2)), mat('#3a2a24'));
  pad.position.set(0, -0.025, -0.44);
  pad.rotation.x = -0.11;
  const fore = outline(new THREE.Mesh(smooth(roundedBox(0.04, 0.034, 0.24, 0.012, 3)), wood), 0.004);
  fore.position.set(0, -0.012, 0.13);
  const body = outline(new THREE.Mesh(smooth(roundedBox(0.046, 0.056, 0.1, 0.01, 3)), metal), 0.004);
  body.position.set(0, 0.006, 0.0);
  const tube = turn([[0, 0], [0.019, 0], [0.019, 0.02], [0.0162, 0.045], [0.016, 0.38], [0.0188, 0.395], [0.0188, 0.44], [0.0155, 0.446], [0, 0.446]], 32);
  tube.rotateX(Math.PI / 2);
  const barrel = outline(new THREE.Mesh(tube, metal), 0.004);
  barrel.position.y = 0.014;
  g.add(stock, pad, fore, body, barrel);
  for (const z of [0.1, 0.3]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.023, 0.005, 10, 32), brass);
    band.position.set(0, 0.004, z);
    band.scale.y = 1.25;
    g.add(band);
  }
  const front = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.012, 0.01), brass);
  front.position.set(0, 0.038, 0.43);
  g.add(front);
  for (const x of [-0.008, 0.008]) {
    const rear = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.012, 0.008), metal);
    rear.position.set(x, 0.04, 0.06);
    g.add(rear);
  }
  const guard = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.004, 8, 24, Math.PI), metal);
  guard.rotation.set(0, Math.PI / 2, Math.PI);
  guard.position.set(0, -0.028, -0.005);
  const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.026, 0.007), metal);
  trigger.position.set(0, -0.03, -0.002);
  trigger.rotation.x = 0.35;
  g.add(guard, trigger);
  const plug = turn([[0, 0], [0.017, 0], [0.0205, 0.004], [0.0225, 0.034], [0.0205, 0.04], [0, 0.04]], 28);
  plug.rotateX(Math.PI / 2);
  const cork = outline(new THREE.Mesh(plug, mat('#e4c08a')), 0.003);
  cork.position.set(0, 0.014, 0.43);
  g.add(cork);
  g.cork = cork;
  return g;
}

export function preview(rand) {
  const g = new THREE.Group();
  booth(g);
  for (const shelf of SHELVES) for (let i = 0; i < shelf.count; i++) {
    const pivot = bottle(rand);
    pivot.position.set(-SPAN + (i + 0.5) * (SPAN * 2 / shelf.count), shelf.y, SHELF_Z - BASE_R);
    g.add(pivot);
  }
  return { group: g, eye: new THREE.Vector3(-0.8, 1.5, 4.9), look: new THREE.Vector3(0, 1.2, 0) };
}

export function play({ s, t, OOC, o, rand, panel, hud, text, button, view, signal, FALLBACK }) {
  const w = s.world;
  const cam = s.camera;
  cam.position.set(0, 1.45, 4.2);
  cam.lookAt(0, 1.3, 0);
  hall(s);
  booth(w);

  const bottles = [];
  function reset() {
    for (const b of bottles) w.remove(b.pivot);
    bottles.length = 0;
    for (const shelf of SHELVES) {
      for (let i = 0; i < shelf.count; i++) {
        const pivot = bottle(rand);
        const x = -SPAN + (i + 0.5) * (SPAN * 2 / shelf.count);
        pivot.position.set(x, shelf.y, SHELF_Z - BASE_R);
        w.add(pivot);
        bottles.push({ shelf, pivot, x, tilt: 0, spin: 0, falling: null, scored: false });
      }
    }
  }
  reset();

  const rifle = gun();
  rifle.position.set(0.26, -0.3, -0.62);
  cam.add(rifle);
  w.add(cam);
  const cross = new THREE.Mesh(new THREE.RingGeometry(0.012, 0.018, 20), new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true, opacity: 0.85 }));
  cross.renderOrder = 9;
  cam.add(cross);

  const aim = new THREE.Vector2(0, 0.1);
  const ray = new THREE.Raycaster();
  const shelfPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -SHELF_Z);
  const corkGeo = new THREE.CylinderGeometry(0.022, 0.018, 0.04, 16);
  const corkMat = mat('#e0bc84');
  const corks = [];
  let kick = 0;

  const score = { me: 0, her: 0 };
  const left = { me: CORKS, her: CORKS };
  let turn = 'me';
  let her = null;
  let busy = false;
  const skill = 0.04 + rand() * 0.05;

  return new Promise((resolve) => {
    function aimPoint(ndc) {
      ray.setFromCamera(ndc, cam);
      return ray.ray.intersectPlane(shelfPlane, new THREE.Vector3()) || ray.ray.at(6, new THREE.Vector3());
    }

    function fire(who) {
      if (busy || !left[who] || turn !== who) return;
      left[who]--;
      busy = true;
      const from = rifle.cork.getWorldPosition(new THREE.Vector3());
      const vel = aimPoint(aim).sub(from).normalize().multiplyScalar(SPEED);
      const mesh = new THREE.Mesh(corkGeo, corkMat);
      mesh.position.copy(from);
      w.add(mesh);
      corks.push({ who, mesh, vel, live: true, age: 0 });
      rifle.cork.visible = false;
      kick = 1;
      render();
    }

    function hitBottles(c) {
      for (const b of bottles) {
        if (b.falling) continue;
        const base = b.pivot.position;
        const y = c.mesh.position.y - base.y;
        if (y < 0 || y > H) continue;
        const dx = c.mesh.position.x - b.x, dz = c.mesh.position.z - (base.z + BASE_R);
        const d = Math.hypot(dx, dz);
        if (d > radiusAt(y) + CORK_R) continue;
        // square on pushes it all, a graze off the side barely does
        const square = Math.max(0, d ? dz / d : 1);
        b.spin += KICK * y * square / INERTIA;
        b.by = c.who;
        c.vel.set(c.vel.x * 0.3 + dx * 6, Math.abs(c.vel.y) * 0.2 + 0.5, Math.abs(c.vel.z) * 0.25);
        c.live = false;
        return;
      }
    }

    function physics(dt) {
      for (const b of bottles) {
        if (b.shelf.speed) {
          b.x += b.shelf.speed * dt;
          if (b.x > SPAN + 0.3) b.x -= SPAN * 2 + 0.6;
          if (b.x < -SPAN - 0.3) b.x += SPAN * 2 + 0.6;
        }
        b.pivot.position.x = b.x;
        if (b.falling) {
          b.falling.vy -= G * dt;
          b.pivot.position.y += b.falling.vy * dt;
          b.pivot.position.z -= 0.9 * dt;
          b.tilt += b.spin * dt;
        } else if (b.tilt > 0 || b.spin) {
          b.spin += G * LEVER * Math.sin(b.tilt - BALANCE) / INERTIA * dt;
          b.spin *= 1 - 1.5 * dt;
          b.tilt += b.spin * dt;
          if (b.tilt <= 0) {
            b.tilt = 0;
            b.spin = Math.abs(b.spin) > 0.3 ? -b.spin * 0.3 : 0;
          }
          if (b.tilt > 1.1) b.falling = { vy: 0 };
        }
        b.pivot.rotation.x = -b.tilt;
        if (b.falling && !b.scored && b.pivot.position.y < b.shelf.y - 0.2) {
          b.scored = true;
          score[b.by] += b.shelf.points;
          render();
        }
        if (b.falling && b.pivot.position.y < b.shelf.y - 2) b.pivot.visible = false;
      }
      for (const c of [...corks]) {
        for (let i = 0; i < SUB; i++) {
          const h = dt / SUB;
          c.vel.y -= G * h;
          c.mesh.position.addScaledVector(c.vel, h);
          if (c.live) hitBottles(c);
          const p = c.mesh.position;
          for (const shelf of SHELVES) {
            if (p.y < shelf.y && p.y > shelf.y - 0.07 && p.z < -0.05 && p.z > EDGE_Z && c.vel.y < 0) { p.y = shelf.y; c.vel.y *= -0.3; c.vel.multiplyScalar(0.6); c.live = false; }
          }
          if (p.z < -1.25) { p.z = -1.25; c.vel.z = Math.abs(c.vel.z) * 0.2; c.live = false; }
        }
        c.mesh.rotation.x += dt * 12;
        c.age += dt;
        if (c.age > 0.8 && busy && c === corks[corks.length - 1]) settle(c.who);
        if (c.age > 2.5 || c.mesh.position.y < -1) { w.remove(c.mesh); corks.splice(corks.indexOf(c), 1); }
      }
    }

    function settle(who) {
      busy = false;
      rifle.cork.visible = true;
      if (left[who]) {
        if (who === 'her') setTimeout(herShot, 500 + rand() * 500);
        return;
      }
      setTimeout(() => (who === 'me' ? switchTurn() : finish()), 1200);
    }

    function switchTurn() {
      turn = 'her';
      reset();
      o.react(`${OOC}at the arcade shooting gallery, Anon is out of corks with ${score.me} points, the attendant set the bottles back up and it's your turn, ${CORKS} corks. One short line out loud, in character. No narration.)`, FALLBACK.mine);
      panel.replaceChildren(text(t('arcade.herGoes', '{name} is lining it up', { name: o.her() })));
      render();
      setTimeout(herShot, 1400);
    }

    // she leads the moving rows and aims over the drop like a person
    // who's done this before. skill is how far off she ends up
    function herShot() {
      const live = bottles.filter(b => !b.falling && b.pivot.visible);
      const b = live.length ? live[Math.floor(rand() * live.length)] : bottles[0];
      const muzzle = rifle.cork.getWorldPosition(new THREE.Vector3());
      const target = new THREE.Vector3(b.x, b.shelf.y + 0.47, SHELF_Z);
      const time = target.distanceTo(muzzle) / SPEED + 1.1;
      target.x += b.shelf.speed * time + (rand() - 0.5) * 2 * skill;
      const flight = target.distanceTo(muzzle) / SPEED;
      target.y += 0.5 * G * flight * flight + (rand() - 0.5) * 2 * skill;
      const p = target.project(cam);
      her = { from: aim.clone(), to: new THREE.Vector2(p.x, p.y), t: 0, dur: 1.1 };
    }

    s.run((dt) => {
      if (her) {
        her.t += dt;
        const k = Math.min(1, her.t / her.dur);
        aim.lerpVectors(her.from, her.to, k * k * (3 - 2 * k));
        if (her.t >= her.dur) { her = null; fire('her'); }
      }
      physics(dt);
      const v = new THREE.Vector3(aim.x, aim.y, 0.5).unproject(cam);
      cam.worldToLocal(v);
      cross.position.copy(v.multiplyScalar(-0.6 / v.z));
      rifle.lookAt(aimPoint(aim));
      kick = Math.max(0, kick - dt * 6);
      rifle.position.set(0.26, -0.3 + kick * 0.03, -0.62 + kick * 0.08);
    });

    function render() {
      hud(turn === 'her' ? t('arcade.herTurn', "{name}'s try", { name: o.her() }) : t('arcade.corks', 'Corks: {n}', { n: left.me }),
        t('arcade.score', 'You {me} · {name} {her}', { me: score.me, her: score.her, name: o.her() }));
    }

    function finish() {
      turn = null;
      const won = score.me > score.her ? 'me' : score.her > score.me ? 'her' : 'tie';
      hud();
      o.show();
      s.pause();
      panel.replaceChildren(
        text(t('arcade.points', '{me} to {her}', { me: score.me, her: score.her }), 'big'),
        button(t('arcade.back', 'Back to the machines'), () => resolve({
          me: score.me, her: score.her, won,
          summary: `at the shooting gallery Anon scored ${score.me} and you scored ${score.her}`,
        }), 'go'),
      );
    }

    const move = (e) => { if (turn === 'me') aim.copy(s.ndc(e)); };
    view.addEventListener('pointermove', move, { signal });
    view.addEventListener('pointerdown', (e) => { e.preventDefault(); move(e); }, { signal });
    // touch aims while the finger is down and shoots on release,
    // a mouse shoots on click. same pointerup either way
    view.addEventListener('pointerup', (e) => { if (turn === 'me') { move(e); fire('me'); } }, { signal });
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || turn !== 'me') return;
      const k = { ArrowLeft: [-0.02, 0], KeyA: [-0.02, 0], ArrowRight: [0.02, 0], KeyD: [0.02, 0], ArrowUp: [0, 0.02], KeyW: [0, 0.02], ArrowDown: [0, -0.02], KeyS: [0, -0.02] }[e.code];
      if (k) { e.preventDefault(); aim.x += k[0]; aim.y += k[1]; }
      if (e.code === 'Space' && !e.repeat) { e.preventDefault(); fire('me'); }
    }, { signal });

    panel.replaceChildren(text(t('arcade.aim', 'Corks drop, aim a little high. Knock them off by the neck.')));
    render();
  });
}
