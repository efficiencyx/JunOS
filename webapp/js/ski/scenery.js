// the mountain around the run: sky, far peaks, forest, piste poles,
// the chairlift, falling snow. everything that repeats wraps around
// whoever the camera follows, so the slope never ends

import { THREE, mat, bake, canvasTex } from '../trip/three-stage.js?v=5';
import { SLOPE, HALF, NATURE, KIT } from './run.js?v=20';
import { dress } from '../holiday/decor3d.js?v=1';

const HORIZON = '#dfe9f5', ZENITH = '#3d7dd8';
const SUN = new THREE.Vector3(-0.6, 0.5, -0.62).normalize();
const SNAP = 40;

const tex = canvasTex;

function skyMat() {
  return new THREE.ShaderMaterial({
    uniforms: { top: { value: new THREE.Color(ZENITH) }, low: { value: new THREE.Color(HORIZON) }, sun: { value: SUN } },
    vertexShader: 'varying vec3 v; void main() { v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform vec3 top, low, sun; varying vec3 v;
      void main() {
        vec3 c = mix(low, top, pow(max(v.y, 0.), .55));
        float s = max(dot(normalize(v), sun), 0.);
        c += vec3(1., .92, .78) * (pow(s, 900.) * 6. + pow(s, 12.) * .35);
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
  });
}


// groomed piste, corduroy running downhill. one tile is 2.6 x 5 m
function corduroy(rand) {
  return tex(128, 128, (g) => {
    g.fillStyle = '#f3f7fc';
    g.fillRect(0, 0, 128, 128);
    for (let x = 0; x < 128; x += 4) {
      g.fillStyle = x % 8 ? '#e6edf6' : '#dbe4ef';
      g.fillRect(x, 0, 2, 128);
    }
    for (let i = 0; i < 260; i++) {
      g.fillStyle = rand() < 0.5 ? '#ffffff' : '#d2dcea';
      g.fillRect(rand() * 128, rand() * 128, 1 + rand() * 2, 1 + rand() * 3);
    }
  }, (HALF * 2 + 4) / 2.6, 420 / 5);
}

function powder(rand) {
  return tex(128, 128, (g) => {
    g.fillStyle = '#f6f9fd';
    g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 90; i++) {
      const x = rand() * 128, y = rand() * 128, r = 6 + rand() * 18;
      const s = g.createRadialGradient(x, y, 0, x, y, r);
      s.addColorStop(0, rand() < 0.5 ? '#e4ecf6' : '#ffffff');
      s.addColorStop(1, '#f6f9fd00');
      g.fillStyle = s;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }, 240 / 8, 420 / 8);
}

function peak(rand, k) {
  const h = 70 + rand() * 90, r = 60 + rand() * 60;
  const g = new THREE.ConeGeometry(r, h, 7, 5);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const j = y > h / 2 - 1 ? 1 : 0.7 + Math.abs(Math.sin(p.getX(i) * 0.13 + p.getZ(i) * 0.21 + k)) * 0.6;
    p.setXYZ(i, p.getX(i) * j, y, p.getZ(i) * j);
  }
  const haze = new THREE.Color(HORIZON), rock = new THREE.Color('#7c8aa0'), snow = new THREE.Color('#f4f8ff');
  return bake([{ geo: g, m: new THREE.Matrix4().makeTranslation(0, h / 2, 0), color: (n, y) => {
    const f = y / h;
    return f > 0.55 && n.y > 0.25 ? snow : rock.clone().lerp(haze, Math.max(0, 0.75 - f));
  } }]);
}

// tools/art/make_ski_peaks.py's strip (keep lat in step with its LAT):
// rows even in latitude, so ring heights go R tan(lat), not linear
const PANO = { r: 300, eye: 45, lat: [-24, 36] };
function panorama(halves) {
  const g = new THREE.Group();
  const [lo, hi] = PANO.lat.map((d) => d * Math.PI / 180);
  halves.forEach((map, i) => {
    const geo = new THREE.CylinderGeometry(PANO.r, PANO.r, 1, 96, 32, true, i ? 0 : Math.PI, Math.PI);
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let k = 0; k < pos.count; k++) {
      pos.setY(k, PANO.eye + PANO.r * Math.tan(lo + (hi - lo) * uv.getY(k)));
      uv.setX(k, 1 - uv.getX(k));
    }
    g.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false, side: THREE.BackSide })));
  });
  return g;
}

function lettering(str, bg, fg) {
  return tex(512, 64, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, 512, 64);
    g.font = '800 44px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = fg;
    g.fillText(str, 256, 35);
  });
}

export function mountain(s, rand) {
  const { scene, world, camera, sun, hemi } = s;
  const slope = new THREE.Group();
  slope.rotation.x = -SLOPE;
  world.add(slope);

  scene.fog = new THREE.Fog(HORIZON, 80, 340);
  hemi.color.set('#e4eeff');
  hemi.groundColor.set('#b8c4dc');
  hemi.intensity = 1.0;
  sun.color.set('#fff1dc');
  sun.intensity = 1.3;

  const sky = new THREE.Mesh(new THREE.SphereGeometry(370, 32, 16), skyMat());
  sky.renderOrder = -1;
  const peaks = new THREE.Group();
  const peakMat = mat('#ffffff', { vertexColors: true, fog: false });
  if (KIT.peaks) peaks.add(panorama(KIT.peaks));
  else for (let i = 0; i < 14; i++) {
    const a = i / 14 * Math.PI * 2 + rand() * 0.3;
    const m = new THREE.Mesh(peak(rand, i), peakMat);
    m.position.set(Math.sin(a) * 300, 0, Math.cos(a) * 300);
    peaks.add(m);
  }
  world.add(sky, peaks);

  const flat = (geo, m, x, y) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, 0);
    slope.add(mesh);
    return mesh;
  };
  const cord = corduroy(rand);
  const ground = [
    flat(new THREE.PlaneGeometry(HALF * 2 + 4, 420), mat('#ffffff', { map: cord }), 0, 0),
    flat(new THREE.PlaneGeometry(240, 420), mat('#ffffff', { map: powder(rand) }), 0, -0.03),
  ];
  const bankMat = mat('#f4f8fd');
  for (const side of [-1, 1]) {
    const bank = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 420, 16, 1, true), bankMat);
    bank.rotation.x = Math.PI / 2;
    bank.scale.set(1.6, 1, 0.5);
    bank.position.x = side * (HALF + 1.7);
    slope.add(bank);
    ground.push(bank);
  }

  const cableMat = mat('#3a3f4a');
  const LIFT = HALF + 17;
  for (const dx of [-1.4, 1.4]) {
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 420, 5), cableMat);
    cable.rotation.x = Math.PI / 2;
    cable.position.set(LIFT + dx, 9.8, 0);
    slope.add(cable);
    ground.push(cable);
  }

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const wraps = [];
  function wrap(parts, n, span, spot) {
    const meshes = [].concat(parts).map((p) => {
      const mesh = p.isBufferGeometry ? new THREE.InstancedMesh(p, NATURE, n) : new THREE.InstancedMesh(p.geo, p.material, n);
      mesh.frustumCulled = false;
      return mesh;
    });
    const slots = [];
    for (let i = 0; i < n; i++) slots.push({ i, ...spot(i) });
    const place = (t) => {
      q.setFromAxisAngle(up, t.ry || 0);
      m4.compose(new THREE.Vector3(t.x, 0, -t.d), q, new THREE.Vector3().setScalar(t.s || 1));
      for (const mesh of meshes) mesh.setMatrixAt(t.i, m4);
    };
    slots.forEach(place);
    slope.add(...meshes);
    wraps.push({ meshes, slots, span, place });
  }
  KIT.forest.forEach((parts) => wrap(parts, 90, 330, (i) => ({
    x: (i % 2 ? 1 : -1) * (HALF + 3.6 + Math.pow(rand(), 1.6) * 60), d: -50 + rand() * 330, s: 0.8 + rand() * 0.9, ry: rand() * 6.28,
  })));
  const marker = bake([{ geo: new THREE.CylinderGeometry(0.04, 0.04, 1.4, 6), m: new THREE.Matrix4().makeTranslation(0, 0.7, 0), color: (n, y) => y > 1.1 ? '#1a1a1e' : '#ff7a1a' }]);
  wrap(marker, 40, 400, (i) => ({ x: (i % 2 ? 1 : -1) * (HALF + 0.6), d: -40 + Math.floor(i / 2) * 20 }));
  const tower = bake([
    { geo: new THREE.CylinderGeometry(0.22, 0.32, 10.4, 8), color: '#8e96a3', m: new THREE.Matrix4().makeTranslation(0, 5.2, 0) },
    { geo: new THREE.BoxGeometry(3.4, 0.25, 0.3), color: '#6f7784', m: new THREE.Matrix4().makeTranslation(0, 10.3, 0) },
    { geo: new THREE.CylinderGeometry(0.3, 0.3, 0.12, 12), color: '#2a2e36', m: new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(-1.4, 10.05, 0) },
    { geo: new THREE.CylinderGeometry(0.3, 0.3, 0.12, 12), color: '#2a2e36', m: new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(1.4, 10.05, 0) },
  ]);
  wrap(tower, 8, 400, (i) => ({ x: LIFT, d: -40 + i * 50 }));

  const chairs = [];
  const seatMat = mat('#e0506a');
  const steel = mat('#4a505c');
  for (let i = 0; i < 18; i++) {
    const c = new THREE.Group();
    const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.9, 5), steel);
    hanger.position.y = -0.95;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.5), seatMat);
    seat.position.y = -1.9;
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 0.06), seatMat);
    back.position.set(0, -1.65, 0.24);
    c.add(hanger, seat, back);
    const upHill = i % 2 === 0;
    chairs.push({ c, d: -40 + i * 22, x: LIFT + (upHill ? -1.4 : 1.4), dir: upHill ? -3 : 3 });
    slope.add(c);
  }

  const arch = new THREE.Group();
  const red = mat('#e0405a');
  for (const x of [-4.6, 4.6]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.8, 0.3), red);
    post.position.set(x, 1.4, 0);
    arch.add(post);
  }
  const word = lettering('START', '#e0405a', '#ffffff');
  const face = mat('#ffffff', { map: word });
  const banner = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.7, 0.12), [red, red, red, red, face, face]);
  banner.position.y = 2.7;
  arch.add(banner);
  // far enough down that the camera waiting at the top sits uphill of it
  arch.position.z = -12;
  dress('ski', arch);
  slope.add(arch);

  const puff = tex(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, '#ffffffff');
    r.addColorStop(0.4, '#ffffffaa');
    r.addColorStop(1, '#ffffff00');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  });

  const FLAKES = 900, BOX = 60;
  const flakePos = new Float32Array(FLAKES * 3);
  for (let i = 0; i < flakePos.length; i++) flakePos[i] = (rand() - 0.5) * BOX;
  const flakeGeo = new THREE.BufferGeometry();
  flakeGeo.setAttribute('position', new THREE.BufferAttribute(flakePos, 3));
  const flakes = new THREE.Points(flakeGeo, new THREE.PointsMaterial({ size: 0.09, map: puff, transparent: true, depthWrite: false, opacity: 0.9 }));
  flakes.frustumCulled = false;
  world.add(flakes);

  let snapped = null;
  let drift = 0;
  const focus = new THREE.Vector3();
  function follow(d, x, dt) {
    const snap = Math.floor(d / SNAP) * SNAP;
    if (snap !== snapped) {
      snapped = snap;
      for (const g of ground) g.position.z = -snap - 170;
    }
    for (const w of wraps) {
      let moved = false;
      for (const t of w.slots) if (t.d < d - 50) { t.d += w.span; w.place(t); moved = true; }
      if (moved) for (const mesh of w.meshes) mesh.instanceMatrix.needsUpdate = true;
    }
    for (const ch of chairs) {
      ch.d += ch.dir * dt;
      if (ch.d < d - 40) ch.d += 400;
      if (ch.d > d + 360) ch.d -= 400;
      ch.c.position.set(ch.x, 9.8, -ch.d);
    }
    sky.position.copy(camera.position);
    peaks.position.set(camera.position.x, camera.position.y - 45, camera.position.z);
    slope.localToWorld(focus.set(x, 0, -d));
    sun.position.copy(focus).addScaledVector(SUN, 70);
    sun.target.position.copy(focus);
    drift += dt;
    for (let i = 0; i < FLAKES; i++) {
      const k = i * 3;
      flakePos[k] += (0.5 + Math.sin(drift + i) * 0.4) * dt;
      flakePos[k + 1] -= (1.1 + (i % 5) * 0.12) * dt;
      for (let a = 0; a < 3; a++) {
        const c = camera.position.getComponent(a);
        flakePos[k + a] = c + ((flakePos[k + a] - c + BOX * 1.5) % BOX) - BOX / 2;
      }
    }
    flakeGeo.attributes.position.needsUpdate = true;
  }

  function text(str, color = '#ffffff', size = 1) {
    const map = tex(256, 64, (g) => {
      g.font = '700 40px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineWidth = 8;
      g.strokeStyle = '#1b2333cc';
      g.strokeText(str, 128, 34);
      g.fillStyle = color;
      g.fillText(str, 128, 34);
    });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
    sp.scale.set(1.6 * size, 0.4 * size, 1);
    return sp;
  }

  follow(0, 0, 0);
  return { slope, puff, text, follow };
}
