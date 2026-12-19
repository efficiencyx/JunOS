import { THREE, mat, outline, bake, smooth, roundedBox, canvasTex } from '../trip/three-stage.js?v=5';

const RIDERS = {
  me: { jacket: '#4f86e0', trim: '#2f5aa8', beanie: '#24324a', pants: '#3a3f52', boots: '#3a3048', skin: '#f8dcc4', hair: '#4a3020', skis: '#e0303a' },
  her: { jacket: '#d23440', trim: '#231e29', beanie: '#f2eff6', pants: '#2c2833', boots: '#f2eff6', skin: '#f4cbb0', hair: '#24202a', skis: '#231e29' },
};

const GLB_V = { her: 2, him: 3 };
const glb = (name) => new URL(`../../scene/3d/ski/${name}.glb?v=${GLB_V[name] || 1}`, import.meta.url).href;
const PEAKS = [0, 1].map((i) => new URL(`../../scene/3d/ski/peaks_${i}.png?v=1`, import.meta.url).href);
const SNOW = new THREE.Color('#eef4fc');
const GEAR = { poles: '#c8ccd4', ink: '#2a1d33', lens: '#f0a030' };

const hash = (x, y, z, k) => {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + k * 4.581) * 43758.5453;
  return s - Math.floor(s);
};
const tr = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);

function rough(geo, amt, k) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const j = 1 + (hash(x, y, z, k) - 0.5) * amt;
    p.setXYZ(i, x * j, y + (hash(z, x, y, k) - 0.5) * amt * 0.3, z * j);
  }
  return geo;
}

function fallbackPine(k) {
  const parts = [{ geo: new THREE.CylinderGeometry(0.1, 0.16, 0.9, 7), color: '#4a3020', m: tr(0, 0.45, 0) }];
  for (let i = 0; i < 5; i++) {
    const r = 1.25 - i * 0.21, h = 1.25 - i * 0.1, y = 0.65 + i * 0.58;
    parts.push({ geo: rough(new THREE.ConeGeometry(r, h, 11, 1, true), 0.32, k + i), color: i % 2 ? '#23563a' : '#1b452e', m: tr(0, y + h / 2, 0) });
    parts.push({ geo: rough(new THREE.ConeGeometry(r * 0.62, h * 0.48, 11, 1, true), 0.28, k + i + 9), color: '#e8eef8', m: tr(0, y + h * 0.75 + 0.02, 0) });
  }
  return [{ geo: bake(parts), material: mat('#ffffff', { vertexColors: true }) }];
}

function fallbackRock(k) {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const j = 0.75 + hash(x, y, z, k) * 0.5;
    p.setXYZ(i, x * j * 1.25, Math.max(-0.2, y * j) * 0.75, z * j);
  }
  const geo = bake([{ geo: g, color: (n, y) => n.y > 0.48 ? '#e8eef8' : y > 0.32 ? '#b8c4d8' : '#586070' }]);
  return [{ geo, material: mat('#ffffff', { vertexColors: true }) }];
}

export const KIT = {
  pines: [1, 2, 3].map(fallbackPine),
  forest: [1, 2, 3].map(fallbackPine),
  rocks: [1, 2].map(fallbackRock),
  peaks: null,
  riders: {},
};

export function kitMesh(parts) {
  if (parts.length === 1) return new THREE.Mesh(parts[0].geo, parts[0].material);
  const g = new THREE.Group();
  for (const p of parts) g.add(new THREE.Mesh(p.geo, p.material));
  return g;
}

let bladeGeo = null;
export function skateBlade() {
  const g = new THREE.Group();
  const mount = mat('#231e29');
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.006, 0.22), mount);
  plate.position.y = -0.003;
  g.add(plate);
  for (const z of [-0.06, 0.058]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.011, 0.018, 8), mount);
    post.position.set(0, -0.013, z);
    g.add(post);
  }
  if (!bladeGeo) {
    const s = new THREE.Shape();
    s.moveTo(-0.125, -0.02);
    s.lineTo(-0.12, -0.031);
    s.quadraticCurveTo(0, -0.033, 0.105, -0.031);
    s.quadraticCurveTo(0.146, -0.028, 0.15, -0.011);
    s.lineTo(0.135, -0.011);
    s.quadraticCurveTo(0.13, -0.021, 0.1, -0.021);
    s.lineTo(-0.125, -0.02);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.0044, bevelEnabled: false, curveSegments: 10 });
    geo.translate(0, 0, -0.0022);
    geo.rotateY(Math.PI / 2);
    bladeGeo = smooth(geo);
  }
  g.add(outline(new THREE.Mesh(bladeGeo, mat('#dfe7f2')), 0.002));
  return g;
}

function snowy(m) {
  const cutout = m.alphaTest > 0 && m.map ? m.map.image.width : 0;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.snowColor = { value: SNOW };
    sh.vertexShader = 'attribute float snow;\nvarying float vSnow;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSnow = snow;');
    let frag = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, snowColor, smoothstep(.12, .55, vSnow));');
    if (cutout) frag = frag.replace('#include <alphatest_fragment>', `vec2 texel = vMapUv * ${cutout}.;
diffuseColor.a *= 1. + .3 * max(0., log2(max(length(dFdx(texel)), length(dFdy(texel)))));
#include <alphatest_fragment>`);
    sh.fragmentShader = 'uniform vec3 snowColor;\nvarying float vSnow;\n' + frag;
  };
  m.customProgramCacheKey = () => 'snow' + cutout;
  return m;
}

function extractParts(node, looks) {
  const out = [];
  node.traverse((n) => {
    if (!n.isMesh) return;
    const geo = n.geometry;
    const c = geo.attributes.color;
    if (c && c.itemSize === 4) {
      const rgb = new Float32Array(c.count * 3), snow = new Float32Array(c.count);
      for (let i = 0; i < c.count; i++) {
        rgb[i * 3] = c.getX(i); rgb[i * 3 + 1] = c.getY(i); rgb[i * 3 + 2] = c.getZ(i);
        snow[i] = c.getW(i);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
      geo.setAttribute('snow', new THREE.BufferAttribute(snow, 1));
    }
    out.push({ geo, material: looks(n.material) });
  });
  return out;
}

function natureLook(src) {
  const cut = src.alphaMode === 'MASK' || src.alphaTest > 0;
  return snowy(new THREE.MeshLambertMaterial({
    map: src.map, color: src.map ? '#ffffff' : '#4a3020', vertexColors: true,
    alphaTest: cut ? 0.5 : 0, side: cut ? THREE.DoubleSide : THREE.FrontSide,
  }));
}

function cloneRigged(src) {
  const copy = src.clone(true);
  const mine = new Map();
  copy.traverse((n) => { if (n.isBone) mine.set(n.name, n); });
  copy.traverse((n) => {
    if (!n.isSkinnedMesh) return;
    const sk = n.skeleton;
    n.bind(new THREE.Skeleton(sk.bones.map((b) => mine.get(b.name)), sk.boneInverses), n.bindMatrix);
  });
  return copy;
}

function riggedFigure(gltf, c, { skates = false } = {}) {
  const looks = new Map();
  const paint = (src) => (src.map
    ? mat('#ffffff', { map: src.map, alphaTest: src.alphaTest, transparent: src.transparent, side: src.side })
    : mat(c[src.name] || GEAR[src.name] || GEAR.ink));
  const look = (src) => looks.get(src.name) || looks.set(src.name, paint(src)).get(src.name);
  const model = cloneRigged(gltf.scene);
  const hulls = [];
  model.traverse((n) => {
    if (!n.isSkinnedMesh) return;
    if (/^(ski|pole)_/.test(n.name)) { n.visible = false; return; }
    n.material = look(n.material);
    n.frustumCulled = false;
    if (!/^(Human|boot|hoodie|pants|shoes)/.test(n.name)) return;
    const hull = outline(n, 0.008).children.at(-1);
    n.remove(hull);
    const ink = new THREE.SkinnedMesh(n.geometry, hull.material);
    ink.bind(n.skeleton, n.bindMatrix);
    ink.frustumCulled = false;
    hulls.push([n.parent, ink]);
  });
  for (const [parent, ink] of hulls) parent.add(ink);
  model.rotation.y = Math.PI;
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const body = new THREE.Group();
  body.add(model);
  root.add(body);
  body.updateMatrixWorld(true);
  const bone = (n) => model.getObjectByName(n);
  const at = new THREE.Vector3(), at2 = new THREE.Vector3();
  if (skates) {
    for (const s of ['l', 'r']) {
      const foot = bone('foot_' + s), ball = bone('ball_' + s);
      const ankle = body.worldToLocal(foot.getWorldPosition(at));
      const toe = body.worldToLocal(ball.getWorldPosition(at2));
      const blade = skateBlade();
      blade.position.set((ankle.x + toe.x) * 0.5, 0.004, (ankle.z + toe.z) * 0.5 - 0.01);
      body.add(blade);
      body.updateMatrixWorld(true);
      foot.attach(blade);
    }
  }
  const lift = skates ? 0.028 : 0;
  const clip = gltf.animations.find((a) => a.name === 'ride');
  const mixer = new THREE.AnimationMixer(model);
  const ride = mixer.clipAction(clip);
  ride.play();
  ride.paused = true;
  const spine = ['spine_02', 'spine_03'].map(bone), neck = bone('neck_01'), head = bone('head');
  const arms = ['l', 'r'].map((s) => ({
    chain: ['clavicle_', 'upperarm_', 'lowerarm_', 'hand_'].map((n) => bone(n + s)),
    up: bone('upperarm_' + s), low: bone('lowerarm_' + s),
    side: Math.sign(body.worldToLocal(bone('upperarm_' + s).getWorldPosition(at)).x),
  }));
  const legs = ['l', 'r'].map((s) => ({
    thigh: bone('thigh_' + s), calf: bone('calf_' + s), foot: bone('foot_' + s),
    side: Math.sign(body.worldToLocal(bone('thigh_' + s).getWorldPosition(at)).x),
  }));
  const q = new THREE.Quaternion(), qp = new THREE.Quaternion(), axis = new THREE.Vector3();
  function bend(b, x, y, z, angle) {
    if (!b || !angle) return;
    body.getWorldQuaternion(qp);
    axis.set(x, y, z).applyQuaternion(qp);
    b.parent.getWorldQuaternion(qp);
    b.quaternion.premultiply(q.setFromAxisAngle(axis.applyQuaternion(qp.invert()), angle));
  }
  const ankle = () => Math.min(...legs.map((l) => root.worldToLocal(l.foot.getWorldPosition(at)).y));
  const rig = [bone('pelvis'), bone('spine_01'), ...spine, neck, head, ...arms.flatMap((a) => a.chain), ...legs.flatMap((l) => [l.thigh, l.calf, l.foot])].filter(Boolean);
  const armSet = new Set(arms.flatMap((a) => a.chain));
  const rest = rig.map((b) => [b.position.clone(), b.quaternion.clone()]);
  const clipped = rest.map(([p, r]) => [p.clone(), r.clone()]);
  root.updateMatrixWorld(true);
  const restAnkle = ankle();
  function pose(k = 0.08, lean = 0, t = 0, more = {}) {
    // the mixer only rewrites a bone when the clip value moves. hold k
    // still (the gift stall does) and the bends stack every frame
    rig.forEach((b, i) => { b.position.copy(clipped[i][0]); b.quaternion.copy(clipped[i][1]); });
    ride.time = Math.min(Math.max(k, 0), 1) * clip.duration * 0.999;
    mixer.update(0);
    const sk = more.skate;
    const st = more.stand;
    // ride is a ski tuck gripping poles. skating keeps its knees, standing keeps nothing
    rig.forEach((b, i) => {
      clipped[i][0].copy(b.position);
      clipped[i][1].copy(b.quaternion);
      if (!sk || armSet.has(b)) { b.position.copy(rest[i][0]); b.quaternion.copy(rest[i][1]); }
    });
    body.position.set(0, 0, 0);
    body.rotation.z = -lean;
    const spin = sk?.spin > 0 ? Math.sin(Math.PI * Math.min(1, sk.spin * 1.1)) : 0;
    const glide = 1 - spin;
    const wob = sk?.wobble > 0 ? Math.min(1, sk.wobble) : 0;
    const stride = sk ? sk.stride * glide : 0;
    const twist = (more.twist || 0) + stride * 0.15;
    for (const b of spine) {
      bend(b, 0, 1, 0, twist / 2);
      bend(b, 0, 0, 1, lean * 0.22);
      if (wob) bend(b, 1, 0, 0, -0.12 * wob);
      if (st) bend(b, 1, 0, 0, Math.sin(t * 1.8) * 0.015);
    }
    bend(neck, 0, 1, 0, twist * 0.3 + (st?.look || 0) * 0.45);
    bend(head, 1, 0, 0, -(st?.nod || 0));
    for (const a of arms) {
      if (sk) {
        bend(a.up, 0, 0, 1, a.side * (-0.42 * glide + 0.5 * spin + wob * (0.7 + 0.25 * Math.cos(t * 16))));
        bend(a.up, 1, 0, 0, a.side * stride * 0.4 + 0.35 * spin);
        bend(a.low, 1, 0, 0, 0.3 * glide + 1.1 * spin);
      } else {
        const hold = st?.hold || 0;
        bend(a.up, 0, 0, 1, -a.side * (0.78 - hold * 0.12));
        bend(a.up, 1, 0, 0, 0.05 + hold * 0.5);
        bend(a.low, 1, 0, 0, 0.14 + hold * 1.05);
      }
    }
    if (sk) {
      for (const l of legs) {
        const push = Math.max(0, l.side * stride);
        bend(l.thigh, 0, 0, 1, l.side * push * 0.22);
        bend(l.thigh, 1, 0, 0, -push * 0.22);
        bend(l.calf, 1, 0, 0, push * 0.4);
        bend(l.foot, 1, 0, 0, -push * 0.2);
        if (spin > 0 && l.side > 0) {
          bend(l.thigh, 1, 0, 0, 0.45 * spin);
          bend(l.calf, 1, 0, 0, -1.1 * spin);
        }
      }
      body.position.x = -stride * 0.05;
    }
    root.updateMatrixWorld(true);
    body.position.y = lift + restAnkle - ankle();
  }
  pose(0.08, 0, 0, skates ? { skate: { stride: 0, spin: 0, wobble: 0 } } : { stand: {} });
  return { root, pose };
}

function fallbackFigure(c, { skates = false } = {}) {
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const body = new THREE.Group();
  root.add(body);
  const legs = [], arms = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.09, 0.78, 0);
    const limb = outline(new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.56, 6, 12), mat(c.pants)), 0.006);
    limb.position.y = -0.34;
    const shoe = outline(new THREE.Mesh(smooth(roundedBox(0.11, 0.1, 0.24, 0.03)), mat(c.boots)), 0.006);
    shoe.position.set(0, -0.72, -0.02);
    leg.add(limb, shoe);
    if (skates) {
      const bl = skateBlade();
      bl.position.set(0, -0.76, -0.02);
      leg.add(bl);
    }
    body.add(leg);
    legs.push({ leg, side });
  }
  const torso = new THREE.Group();
  torso.position.y = 0.8;
  const coat = outline(new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.34, 8, 14), mat(c.jacket)), 0.008);
  coat.scale.z = 0.76;
  coat.position.y = 0.24;
  const head = outline(new THREE.Mesh(new THREE.SphereGeometry(0.12, 20, 16), mat(c.skin, { emissive: '#5a3a30' })), 0.006);
  head.position.y = 0.58;
  const cap = outline(new THREE.Mesh(new THREE.SphereGeometry(0.126, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), mat(c.beanie)), 0.005);
  cap.position.y = 0.6;
  torso.add(coat, head, cap);
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.17, 0.4, 0);
    const sleeve = outline(new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.34, 6, 10), mat(c.jacket)), 0.006);
    sleeve.position.y = -0.19;
    arm.add(sleeve);
    torso.add(arm);
    arms.push({ arm, side });
  }
  body.add(torso);
  const lift = skates ? 0.022 : 0;
  function pose(k = 0.1, lean = 0, t = 0, more = {}) {
    const sk = more.skate, st = more.stand;
    const spin = sk?.spin > 0 ? Math.sin(Math.PI * Math.min(1, sk.spin * 1.1)) : 0;
    const glide = 1 - spin;
    torso.rotation.x = -(0.12 + k * 0.45);
    torso.rotation.y = (more.twist || 0) + (sk ? sk.stride * 0.14 * glide : 0);
    for (const { leg, side } of legs) {
      const push = sk ? Math.max(0, side * sk.stride) * glide : 0;
      leg.rotation.x = push * 0.38 - (spin > 0 && side > 0 ? 0.45 * spin : 0);
      leg.rotation.z = side * push * 0.14;
    }
    for (const { arm, side } of arms) {
      if (sk) {
        arm.rotation.x = side * sk.stride * 0.3 * glide - 0.5 * spin;
        arm.rotation.z = side * (0.14 * glide - 0.24 * spin + (sk.wobble > 0 ? 0.5 : 0));
      } else {
        const hold = st?.hold || 0;
        arm.rotation.x = -hold * 0.7;
        arm.rotation.z = side * (0.1 - hold * 0.18);
      }
    }
    body.position.set(sk ? -sk.stride * 0.04 * glide : 0, lift - k * 0.06, 0);
    body.rotation.z = -lean;
  }
  pose(0.08, 0, 0);
  return { root, pose };
}

export function figure(who, opts = {}) {
  if (KIT.riders[who]) return riggedFigure(KIT.riders[who], RIDERS[who], opts);
  return fallbackFigure(RIDERS[who], opts);
}

let puffMap = null;
export function puffTex() {
  return puffMap ||= canvasTex(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, '#ffffffff');
    r.addColorStop(0.35, '#ffffffaa');
    r.addColorStop(1, '#ffffff00');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  });
}

export function glow(color, size, opacity = 0.75) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({
    map: puffTex(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity,
  }));
  sp.scale.setScalar(size);
  return sp;
}

export function floatText(str, color = '#ffffff', size = 1) {
  const map = canvasTex(256, 64, (g) => {
    g.font = '700 38px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 8;
    g.strokeStyle = '#14192bcc';
    g.strokeText(str, 128, 34);
    g.fillStyle = color;
    g.fillText(str, 128, 34);
  });
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
  sp.scale.set(1.6 * size, 0.4 * size, 1);
  return sp;
}

let loading = null;
export function load() {
  if (loading) return loading;
  const loader = new THREE.GLTFLoader();
  const riders = [['her', 'her'], ['me', 'him']].map(([who, file]) => loader.loadAsync(glb(file))
    .then((gltf) => { KIT.riders[who] = gltf; })
    .catch((e) => console.warn('market rider', who, e)));
  const peaks = Promise.all(PEAKS.map((url) => new THREE.TextureLoader().loadAsync(url))).then((halves) => {
    for (const t of halves) t.colorSpace = THREE.SRGBColorSpace;
    KIT.peaks = halves;
  }).catch((e) => console.warn('market peaks', e));
  const nature = loader.loadAsync(glb('nature')).then((gltf) => {
    const mats = new Map();
    const looks = (src) => mats.get(src.name) || mats.set(src.name, natureLook(src)).get(src.name);
    const by = (name) => extractParts(gltf.scene.getObjectByName(name), looks);
    KIT.pines = [1, 2, 3].map((i) => by(`pine_${i}`));
    KIT.forest = [1, 2, 3].map((i) => by(`pine_${i}_far`));
    KIT.rocks = [1, 2, 3].map((i) => by(`rock_${i}`));
  }).catch((e) => console.warn('market nature', e));
  loading = Promise.all([...riders, peaks, nature]);
  return loading;
}
