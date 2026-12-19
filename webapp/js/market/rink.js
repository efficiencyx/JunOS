import { THREE, V, clamp, mat, canvasTex, blob } from '../trip/three-stage.js?v=5';
import { figure, puffTex, glow, floatText } from './kit.js?v=3';
import { square, RINK } from './square.js?v=4';

export const NAME = 'ice rink';
export const TIME = 75;
export const title = (t) => t('market.rink', 'Ice rink');
export const rule = (t) => t('market.rinkRule', '{n} seconds, through the lanterns together', { n: TIME });

const OMEGA = 0.3;
const LANE_W = 1.3;
const HIT = 0.34;
const RING_EVERY = 1.4;
const SPIN_EVERY = 10;
const ZONE = 0.52;
const AHEAD = 1.25;
// her odds per lantern, a person who skates every winter
const HER_HIT = 0.82;
const BODY = 0.62;
const RAM = 1.5;

export const at = (theta, lane) => V(RINK.x + Math.cos(theta) * (RINK.rx + lane * LANE_W), 0, RINK.z + Math.sin(theta) * (RINK.rz + lane * LANE_W));
const tangent = (theta) => V(-Math.sin(theta) * RINK.rx, 0, Math.cos(theta) * RINK.rz).normalize();
const mult = (streak) => Math.min(5, 1 + Math.floor(streak / 3));

let lanternGobo = null;
function lanternPoolTex() {
  return lanternGobo ||= canvasTex(256, 256, (g) => {
    const rad = g.createRadialGradient(128, 128, 8, 128, 128, 124);
    rad.addColorStop(0, '#fff4c8ee');
    rad.addColorStop(0.42, '#ffd47899');
    rad.addColorStop(0.76, '#ffb84d38');
    rad.addColorStop(1, '#ffb84d00');
    g.fillStyle = rad;
    g.fillRect(0, 0, 256, 256);

    g.strokeStyle = '#fff3c4cc';
    g.lineWidth = 5;
    g.beginPath();
    g.arc(128, 128, 92, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(128, 128, 74, 0, Math.PI * 2);
    g.stroke();

    g.strokeStyle = '#ffe69eaa';
    g.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      g.beginPath();
      g.moveTo(128 + Math.cos(a) * 26, 128 + Math.sin(a) * 26);
      g.lineTo(128 + Math.cos(a) * 70, 128 + Math.sin(a) * 70);
      g.stroke();
    }
  });
}

let snowGobo = null;
function snowflakeTex() {
  return snowGobo ||= canvasTex(128, 128, (g) => {
    const rad = g.createRadialGradient(64, 64, 4, 64, 64, 60);
    rad.addColorStop(0, '#d8f6ffcc');
    rad.addColorStop(0.55, '#6cd0ff66');
    rad.addColorStop(1, '#4eb8ff00');
    g.fillStyle = rad;
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#e8fbffdd';
    g.lineWidth = 3.5;
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI;
      g.beginPath();
      g.moveTo(64 - Math.cos(a) * 42, 64 - Math.sin(a) * 42);
      g.lineTo(64 + Math.cos(a) * 42, 64 + Math.sin(a) * 42);
      g.stroke();
    }
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(64, 64, 22, 0, Math.PI * 2);
    g.stroke();
  });
}

const poolGeo = new THREE.CircleGeometry(0.62, 32);
const rippleGeo = new THREE.RingGeometry(0.48, 0.58, 32);

function lanternSpot() {
  const g = new THREE.Group();
  const matPool = new THREE.MeshBasicMaterial({
    map: lanternPoolTex(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const disc = new THREE.Mesh(poolGeo, matPool);
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.025;

  const matRing = new THREE.MeshBasicMaterial({
    color: '#ffe89e', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(rippleGeo, matRing);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.028;

  const shimmer = glow('#ffd27a', 1.1, 0);
  shimmer.position.y = 0.16;
  g.add(disc, ring, shimmer);
  return {
    group: g, matPool, matRing, ring, shimmer,
    dispose() { matPool.dispose(); matRing.dispose(); shimmer.material.dispose(); },
  };
}

function iceTracks(w) {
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
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    color: '#eef7ff', transparent: true, opacity: 0.46, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  }));
  mesh.frustumCulled = false;
  w.add(mesh);
  return function push(x, z, yaw) {
    const last = pts[pts.length - 1];
    if (last && Math.hypot(x - last.x, z - last.z) < 0.22) return;
    pts.push({ x, z, yaw });
    if (pts.length > N) pts.shift();
    for (let s = 0; s < 2; s++) {
      const off = s ? 0.1 : -0.1;
      for (let i = 0; i < N; i++) {
        const p = pts[Math.min(i, pts.length - 1)];
        const cx = Math.cos(p.yaw), cz = -Math.sin(p.yaw);
        for (let e = 0; e < 2; e++) {
          const d = off + (e ? 0.016 : -0.016);
          const v = ((s * N + i) * 2 + e) * 3;
          pos[v] = p.x + cx * d;
          pos[v + 1] = 0.023;
          pos[v + 2] = p.z + cz * d;
        }
      }
    }
    geo.attributes.position.needsUpdate = true;
  };
}

function iceSpray(w, color = '#eef8ff', additive = false) {
  const N = 260;
  const pos = new Float32Array(N * 3).fill(-999);
  const vel = new Float32Array(N * 3);
  const life = new Float32Array(N);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({
    size: additive ? 0.13 : 0.15, map: puffTex(), color,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    transparent: true, opacity: 0.85, depthWrite: false,
  }));
  pts.frustumCulled = false;
  w.add(pts);
  let next = 0;
  return {
    emit(x, y, z, vx, vy, vz, rand, dur = 0.45) {
      const i = next;
      next = (next + 1) % N;
      pos.set([x, y, z], i * 3);
      vel.set([vx + (rand() - 0.5) * 0.9, vy * (0.7 + rand() * 0.6), vz + (rand() - 0.5) * 0.9], i * 3);
      life[i] = dur * (0.75 + rand() * 0.5);
    },
    tick(dt, grav = 5.2) {
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        const k = i * 3;
        vel[k + 1] -= grav * dt;
        for (let a = 0; a < 3; a++) { vel[k + a] *= 1 - 2.1 * dt; pos[k + a] += vel[k + a] * dt; }
        if (life[i] <= 0 || pos[k + 1] < 0.01) { life[i] = 0; pos[k + 1] = -999; }
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}

export function session(s, { rand, input, fx, tag, on = () => {} }) {
  const w = s.world;
  const cam = s.camera;
  const zoneRibbonMat = new THREE.MeshBasicMaterial({
    color: '#3eb8ff', transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const dotGeo = new THREE.CircleGeometry(0.38, 20);
  const dotMat = new THREE.MeshBasicMaterial({
    map: snowflakeTex(), transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const spray = iceSpray(w);
  const sparks = iceSpray(w, '#ffe394', true);
  const floats = [];

  function pop(r, str, color) {
    const sp = floatText(str, color, 0.85);
    sp.position.copy(r.mesh.root.position).setY(2.05);
    w.add(sp);
    floats.push({ sp, r, t: 0 });
  }

  const rider = (who, lane, ahead) => {
    const mesh = figure(who, { skates: true });
    const shade = blob(0.46, 0.26);
    shade.position.y = 0.02;
    w.add(mesh.root, shade);
    return {
      who, lane, head: 0, vl: 0, lean: 0.12, phase: who === 'her' ? 1.7 : 0,
      ahead, baseAhead: ahead, goal: lane, score: 0, streak: 0, best: 0, spin: 0, wobble: 0,
      mesh, shade, track: iceTracks(w),
    };
  };
  const me = rider('me', -0.35, 0), her = rider('her', 0.35, 0.05);
  if (tag) { tag.position.y = 2.02; her.mesh.root.add(tag); }

  const rings = [], zones = [];
  let theta = 0, pace = OMEGA, time = 0, nextRing = 0.7, nextZone = 4, spins = 0, falls = 0, over = false, last = false;
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  let camReady = false;
  let resolve;
  const done = new Promise((r) => { resolve = r; });

  function ring(th) {
    const lane = (rand() * 2 - 1) * 0.8;
    const spot = lanternSpot();
    spot.group.position.copy(at(th, lane));
    w.add(spot.group);
    rings.push({ th, lane, mesh: spot.group, spot, age: 0, hit: 0, missed: false, herHit: false, her: rand() < HER_HIT });
  }

  function zone(th) {
    const g = new THREE.Group();
    const STEPS = 18;
    const pos = [], idx = [];
    for (let k = 0; k <= STEPS; k++) {
      const thK = th + (k / STEPS) * ZONE;
      const pIn = at(thK, -0.9), pOut = at(thK, 0.9);
      pos.push(pIn.x, 0.024, pIn.z, pOut.x, 0.024, pOut.z);
      if (k < STEPS) {
        const a = k * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const ribGeo = new THREE.BufferGeometry();
    ribGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    ribGeo.setIndex(idx);
    g.add(new THREE.Mesh(ribGeo, zoneRibbonMat));
    for (let k = 0; k <= 5; k++) {
      const thK = th + (k / 5) * ZONE;
      const d = new THREE.Mesh(dotGeo, dotMat);
      d.rotation.x = -Math.PI / 2;
      d.rotation.z = k * 0.5;
      d.position.copy(at(thK, (k % 2 ? 0.16 : -0.16))).setY(0.028);
      g.add(d);
    }
    w.add(g);
    zones.push({ th, g, ribGeo });
  }

  function pass(r, hit, entry) {
    if (hit) {
      r.streak++;
      r.best = Math.max(r.best, r.streak);
      const m = mult(r.streak);
      let pts = 10 * m;
      if (r === her) entry.herHit = true;
      if (r === me) {
        entry.hit = 0.001;
        const pair = (entry.herHit || (entry.her && Math.abs(her.lane - entry.lane) < HIT + 0.12)) && Math.abs(me.lane - her.lane) < 0.75;
        if (pair) pts += 5;
        r.score += pts;
        pop(r, m > 1 ? `+${pts} x${m}` : `+${pts}`, pair ? '#fff0a8' : '#ffe28a');
        const p = entry.spot.group.position;
        for (let i = 0; i < 14; i++) {
          const a = i / 14 * Math.PI * 2;
          sparks.emit(p.x + Math.cos(a) * 0.35, 0.06, p.z + Math.sin(a) * 0.35, Math.cos(a) * 0.9, 1.3, Math.sin(a) * 0.9, rand, 0.55);
        }
        return;
      }
      r.score += pts;
    } else {
      r.streak = 0;
      if (r === me) entry.missed = true;
    }
  }

  function spin(r) {
    if (r.spin > 0 || r.wobble > 0) return;
    const th = theta + r.ahead;
    const inZone = zones.some(z => (r === me ? theta >= z.th && theta <= z.th + ZONE : th >= z.th && th <= z.th + ZONE));
    if (inZone) {
      r.spin = 1;
      r.score += 50;
      const p = r.mesh.root.position;
      for (let i = 0; i < 20; i++) {
        const a = i / 20 * Math.PI * 2;
        spray.emit(p.x, 0.08, p.z, Math.cos(a) * 1.9, 1.35, Math.sin(a) * 1.9, rand);
      }
      if (r === me) {
        spins++;
        pop(r, '+50', '#9be6ff');
        on('spin', 'me');
      }
    } else {
      r.wobble = 1.2;
      r.streak = 0;
      const p = r.mesh.root.position;
      for (let i = 0; i < 14; i++) spray.emit(p.x, 0.1, p.z, 0, 1.5, 0, rand);
      if (r === me) { falls++; on('fall', 'me'); }
    }
  }

  function bump() {
    const a = me.mesh.root.position, b = her.mesh.root.position;
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    if (d >= BODY) return;
    const side = Math.sign(me.lane - her.lane) || (me.lane > 0 ? -1 : 1);
    const push = (BODY - d) / LANE_W / 2;
    me.lane = clamp(me.lane + side * push, -1, 1);
    her.lane = clamp(her.lane - side * push, -1, 1);
    const closing = (her.vl - me.vl) * side * LANE_W;
    if (closing <= 0) return;
    const rammed = closing >= RAM && -me.vl * side * LANE_W >= closing / 2;
    const mid = (me.vl + her.vl) / 2, rel = (me.vl - her.vl) / 2;
    me.vl = me.head = mid - rel * 0.6;
    her.vl = her.head = mid + rel * 0.6;
    const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
    for (let i = 0; i < 10; i++) spray.emit(x, 0.5, z, 0, 0.9, 0, rand);
    if (!rammed || me.spin > 0 || her.spin > 0) return;
    for (const r of [me, her]) { r.wobble = 0.7; r.streak = 0; }
    on('bump', 'me');
  }

  function place(r, dt) {
    // +lane is outward, screen-left from the chase cam
    const keySteer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const steer = r === me
      ? clamp(keySteer + (input.steer || 0), -1.25, 1.25)
      : clamp((r.goal - r.lane) * 3.8, -1.05, 1.05);
    const wantHead = r.wobble <= 0 ? steer * 1.72 : 0;
    r.head += (wantHead - r.head) * Math.min(1, dt * 16);
    const slip = r.head - r.vl;
    r.vl += slip * Math.min(1, dt * 11);
    if (r.wobble <= 0) {
      r.lane += r.vl * dt;
      if (Math.abs(r.lane) > 1) {
        r.lane = Math.sign(r.lane);
        r.vl *= 0.25;
        r.head *= 0.4;
      }
    }
    if (r === her) {
      const wantAhead = me.wobble > 0 ? 0.02 : r.baseAhead + Math.sin(time * 0.55) * 0.035;
      r.ahead += (wantAhead - r.ahead) * Math.min(1, dt * 2.5);
    }

    const th = theta + r.ahead;
    const t = tangent(th);
    const p = at(th, r.lane);
    r.mesh.root.position.copy(p);
    r.shade.position.set(p.x, 0.02, p.z);
    let yaw = Math.atan2(-t.x, -t.z) + r.head * 0.15;
    if (r.spin > 0) { yaw += (1 - r.spin) * Math.PI * 4; r.spin = Math.max(0, r.spin - dt * 1.35); }
    r.mesh.root.rotation.set(0, yaw, r.wobble > 0 ? Math.sin(r.wobble * 15) * 0.24 : 0);
    r.wobble = Math.max(0, r.wobble - dt);

    const centripetal = 0.11 * (pace / OMEGA);
    const targetLean = r.spin > 0 ? 0 : clamp(centripetal - r.vl * 0.23 - slip * 0.08, -0.38, 0.48);
    r.lean += (targetLean - r.lean) * Math.min(1, dt * 9);
    r.phase += dt * (2.6 + (pace / OMEGA) * 0.75 + Math.abs(r.vl) * 0.35);
    const stride = Math.sin(r.phase);
    const crouch = r.spin > 0 ? 0.06 : 0.17 + 0.055 * Math.abs(stride) + Math.abs(r.vl) * 0.045;
    const close = Math.abs(me.lane - her.lane) < 0.55 && r.spin <= 0 && r.wobble <= 0;
    const look = close ? clamp((r === her ? me.lane - her.lane : her.lane - me.lane) * 0.8, -0.45, 0.45) : 0;
    r.mesh.pose(crouch, r.lean, time, {
      twist: -r.head * 0.13 + look * 0.35,
      skate: { stride, spin: r.spin, wobble: r.wobble },
    });
    r.track(p.x, p.z, yaw);

    const carve = Math.abs(slip) + Math.abs(r.vl) * 0.45;
    if (carve > 0.48 && rand() < dt * (14 + carve * 14)) {
      const nx = Math.cos(yaw), nz = -Math.sin(yaw);
      const side = r.vl > 0 ? 1 : -1;
      spray.emit(p.x + nx * side * 0.12, 0.04, p.z + nz * side * 0.12, nx * side * (0.8 + carve * 0.6), 0.75 + carve * 0.3, nz * side * (0.8 + carve * 0.6), rand);
    }
  }

  function frame(dt) {
    if (over) return;
    fx?.tick(dt);
    time += dt;
    const flow = me.wobble > 0 ? -0.26 : Math.min(0.18, me.streak * 0.015) + (me.spin > 0 ? 0.05 : 0);
    pace += (OMEGA * (1 + flow) - pace) * Math.min(1, dt * 3.5);
    theta += pace * dt;

    if (time >= nextRing && time < TIME - 2) { ring(theta + AHEAD); nextRing += RING_EVERY; }
    if (time >= nextZone && time < TIME - 4) { zone(theta + AHEAD); nextZone += SPIN_EVERY; }
    if (input.spin && !last) spin(me);
    last = !!input.spin;
    const next = rings.find(r => r.th > theta + her.ahead);
    if (next) her.goal = next.her ? next.lane : clamp(next.lane + (next.lane > 0 ? -0.62 : 0.62), -0.92, 0.92);

    for (const r of [...rings]) {
      r.age += dt;
      const fadeIn = Math.min(1, r.age / 0.45);
      if (theta >= r.th - me.ahead && !r.meDone) {
        r.meDone = true;
        pass(me, Math.abs(me.lane - r.lane) < HIT, r);
        on('ring', me.streak, mult(me.streak));
      }
      if (theta >= r.th - her.ahead && !r.herDone) {
        r.herDone = true;
        pass(her, Math.abs(her.lane - r.lane) < HIT, r);
      }
      if (r.hit > 0) {
        r.hit += dt * 1.9;
        const k = Math.min(1, r.hit);
        r.spot.group.scale.setScalar(1 + k * 0.75);
        r.spot.matPool.opacity = 0.95 * (1 - k);
        r.spot.matRing.opacity = 0.9 * (1 - k);
        r.spot.shimmer.material.opacity = 0.7 * (1 - k);
      } else {
        const tail = clamp((r.th + 0.38 - theta) / 0.38, 0, 1);
        const pulse = 0.9 + 0.1 * Math.sin(time * 5 + r.th * 3);
        const dim = r.missed ? 0.25 : 1;
        r.spot.matPool.opacity = 0.85 * fadeIn * tail * dim * pulse;
        r.spot.matRing.opacity = 0.55 * fadeIn * tail * dim;
        r.spot.shimmer.material.opacity = 0.42 * fadeIn * tail * dim * pulse;
      }
      if (theta > r.th + 0.42 || r.hit >= 1) {
        r.spot.dispose();
        w.remove(r.mesh);
        rings.splice(rings.indexOf(r), 1);
      }
    }
    for (const z of [...zones]) {
      if (her.spin <= 0 && theta + her.ahead >= z.th + 0.1 && !z.her) { z.her = true; spin(her); }
      if (theta > z.th + ZONE + 0.35) { z.ribGeo.dispose(); w.remove(z.g); zones.splice(zones.indexOf(z), 1); }
    }
    for (const r of [me, her]) place(r, dt);
    bump();
    spray.tick(dt);
    sparks.tick(dt, 1.4);

    for (let i = floats.length - 1; i >= 0; i--) {
      const fl = floats[i];
      fl.t += dt;
      const p = fl.r.mesh.root.position;
      fl.sp.position.set(p.x, 2.05 + fl.t * 1.1, p.z);
      fl.sp.material.opacity = Math.max(0, 1 - fl.t * 1.1);
      if (fl.t >= 0.95) {
        w.remove(fl.sp);
        fl.sp.material.map?.dispose();
        fl.sp.material.dispose();
        floats.splice(i, 1);
      }
    }

    const t = tangent(theta);
    const midLane = me.lane * 0.68 + her.lane * 0.32;
    const p = at(theta, midLane);
    const outX = Math.cos(theta), outZ = Math.sin(theta);
    const wantPos = V(p.x - t.x * 4.4 + outX * 0.82, 2.18 + (me.spin > 0 ? 0.18 : 0), p.z - t.z * 4.4 + outZ * 0.82);
    const wantLook = V(p.x + t.x * 3.5 - outX * 0.42, 0.92, p.z + t.z * 3.5 - outZ * 0.42);
    if (!camReady) {
      camPos.copy(wantPos);
      camLook.copy(wantLook);
      camReady = true;
    } else {
      camPos.lerp(wantPos, Math.min(1, dt * 7));
      camLook.lerp(wantLook, Math.min(1, dt * 9));
    }
    cam.position.copy(camPos);
    cam.lookAt(camLook);
    const wantFov = 50 + Math.max(0, pace / OMEGA - 1) * 22;
    if (Math.abs(cam.fov - wantFov) > 0.05) {
      cam.fov += (wantFov - cam.fov) * Math.min(1, dt * 3);
      cam.updateProjectionMatrix();
    }

    on('tick', Math.max(0, TIME - time), me.score, her.score);
    if (time >= TIME) {
      over = true;
      resolve({ me: me.score, her: her.score, streak: me.best, herStreak: her.best, spins, falls });
    }
  }

  return { start: () => s.run(frame), done, state: () => ({ theta, me, her, rings, zones }) };
}

export function preview() {
  const g = new THREE.Group();
  const ice = new THREE.Mesh(new THREE.CircleGeometry(3.4, 48), mat('#b8dcf4'));
  ice.rotation.x = -Math.PI / 2;
  ice.scale.set(1.4, 1, 1);
  g.add(ice);
  for (const [who, x, s] of [['me', -0.48, 0.6], ['her', 0.48, -0.55]]) {
    const k = figure(who, { skates: true });
    k.root.position.set(x, 0, x * 0.22);
    k.root.rotation.y = Math.PI + x * 0.42;
    k.pose(0.18, 0.14, 0, { skate: { stride: s, spin: 0, wobble: 0 } });
    g.add(k.root);
  }
  const spot = lanternSpot();
  spot.matPool.opacity = 0.92;
  spot.matRing.opacity = 0.7;
  spot.shimmer.material.opacity = 0.5;
  spot.group.position.set(0, 0, -1.35);
  g.add(spot.group);
  return { group: g, eye: V(0, 1.55, 3.6), look: V(0, 0.85, -0.25) };
}

export function play({ s, t, OOC, o, rand, panel, hud, text, button, view, signal, FALLBACK }) {
  const fx = square(s);
  const input = { left: false, right: false, spin: false };
  const keys = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'spin', ArrowUp: 'spin', KeyW: 'spin' };
  for (const [ev, on] of [['keydown', true], ['keyup', false]]) {
    window.addEventListener(ev, (e) => {
      if (e.target.tagName === 'INPUT' || !keys[e.code]) return;
      e.preventDefault();
      input[keys[e.code]] = on;
    }, { signal });
  }
  // touch: hold a side to steer, tap the middle third to spin
  const pointer = (e, on) => {
    const r = view.getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
    if (x > 0.33 && x < 0.67) input.spin = on;
    else input[x < 0.5 ? 'left' : 'right'] = on;
  };
  view.addEventListener('pointerdown', (e) => { e.preventDefault(); pointer(e, true); }, { signal });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) view.addEventListener(ev, () => { input.left = input.right = input.spin = false; }, { signal });

  let quip = 0;
  const run = session(s, {
    rand, input, fx, tag: floatText(o.her(), '#ffd1ea', 0.72),
    on(kind, a, b, c) {
      if (kind === 'tick') hud(t('market.left', '{n} s', { n: Math.ceil(a) }), t('market.score', 'You {me} · {name} {her}', { me: b, her: c, name: o.her() }));
      if (kind === 'ring' && a > 0 && a % 6 === 0 && Date.now() - quip > 9000) {
        quip = Date.now();
        o.react(`${OOC}ice skating with Anon at the Christmas market, he just went through ${a} lanterns in a row. One short line out loud, in character. No narration.)`, FALLBACK.skate);
      }
      if (kind === 'spin') o.react(`${OOC}ice skating with Anon, he just pulled off a spin right next to you. One short line out loud, in character. No narration.)`, FALLBACK.skate);
      if (kind === 'bump') o.react(`${OOC}ice skating with Anon, he just crashed right into you and you both wobbled. One short line out loud, in character, teasing allowed. No narration.)`, FALLBACK.skate);
      if (kind === 'fall') o.react(`${OOC}ice skating with Anon, he tried to spin in the wrong spot and nearly went down. One short line out loud, in character, teasing allowed. No narration.)`, FALLBACK.skate);
    },
  });
  panel.replaceChildren(text(t('market.rinkHelp', 'Steer through the lanterns. Spin on the blue dots.')));
  run.start();
  return run.done.then((r) => new Promise((resolve) => {
    hud();
    o.show();
    s.pause();
    const summary = `ice skating together, Anon scored ${r.me} (best streak ${r.streak}, ${r.spins} spins) and you scored ${r.her}`;
    panel.replaceChildren(
      text(t('market.points', '{me} to {her}', { me: r.me, her: r.her }), 'big'),
      button(t('market.back', 'Back to the square'), () => resolve({ ...r, won: r.me > r.her ? 'me' : r.her > r.me ? 'her' : 'tie', summary }), 'go'),
    );
  }));
}
