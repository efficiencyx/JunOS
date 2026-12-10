// the 3D games on the outings. toon shaded, no shadow or env maps,
// a phone runs this next to her model

import * as THREE from '../../vendor/three-0.187.0/three.min.js?v=2';

export { THREE };

const DT = 1 / 60;

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

export function stage(canvas, { key = '#ffffff', sky = null } = {}) {
  const ratio = Math.min(1.5, devicePixelRatio || 1);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: ratio < 1.5, alpha: !sky });
  renderer.setPixelRatio(ratio);
  const scene = new THREE.Scene();
  if (sky) scene.background = new THREE.Color(sky);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
  const hemi = new THREE.HemisphereLight('#ffffff', '#6a5a80', 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(key, 1.6);
  sun.position.set(3, 8, 6);
  scene.add(sun, sun.target);
  const world = new THREE.Group();
  scene.add(world);

  function fit() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (!raf) renderer.render(scene, camera);
  }
  new ResizeObserver(fit).observe(canvas);

  let tick = null;
  let acc = 0;
  let last = 0;
  let raf = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    // a hidden tab comes back with a huge gap, 0.1s cap keeps the
    // fixed steps from fast-forwarding the whole game
    acc += Math.min(0.1, (now - last) / 1000);
    last = now;
    while (acc >= DT) {
      if (tick) tick(DT);
      acc -= DT;
    }
    renderer.render(scene, camera);
  }
  const resume = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  const pause = () => { cancelAnimationFrame(raf); raf = 0; renderer.render(scene, camera); };
  fit();
  resume();

  return {
    scene, camera, world, renderer, hemi, sun,
    run(fn) { tick = fn; resume(); },
    pause,
    resume,
    clear() {
      tick = null;
      world.traverse((n) => {
        n.geometry?.dispose();
        for (const m of [].concat(n.material || [])) { m.map?.dispose(); m.dispose(); }
        n.dispose?.();
      });
      world.clear();
      camera.clear();
      scene.fog = null;
    },
    // pointer to normalized device coords, what Raycaster wants
    ndc(e) {
      const r = canvas.getBoundingClientRect();
      return new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    },
  };
}

export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

// three light bands, that's the whole toon look
const STEPS = new THREE.DataTexture(new Uint8Array([110, 190, 255]), 3, 1, THREE.RedFormat);
STEPS.minFilter = STEPS.magFilter = THREE.NearestFilter;
STEPS.needsUpdate = true;

export function mat(color, extra = {}) {
  const m = new THREE.MeshToonMaterial({ color, gradientMap: STEPS });
  for (const [k, v] of Object.entries(extra)) {
    if (m[k]?.isColor) m[k].set(v);
    else if (k in m) m[k] = v;
  }
  return m;
}

// inverted hull: back faces pushed out along the normals by w
const INK = new THREE.MeshBasicMaterial({ color: '#2a1d33', side: THREE.BackSide });
export function outline(mesh, w = 0.012) {
  const hull = new THREE.Mesh(mesh.geometry, INK.clone());
  // w goes in as a uniform so every hull shares ONE program, a
  // compile per width was 20+ shaders and killed the GPU process
  hull.material.onBeforeCompile = (sh) => {
    sh.uniforms.ink = { value: w };
    sh.vertexShader = 'uniform float ink;\n' + sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normal * ink;');
  };
  hull.material.customProgramCacheKey = () => 'ink';
  hull.raycast = () => {};
  mesh.add(hull);
  return mesh;
}

// parts into one vertex-coloured geometry, one draw call. flat redoes
// the normals per face (the low-poly look), smooth keeps the parts' own
export function bake(parts, { flat = true } = {}) {
  const pos = [], nor = [], col = [];
  const c = new THREE.Color(), n = new THREE.Vector3();
  for (const { geo, color, m } of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (m) g.applyMatrix4(m);
    if (flat) g.computeVertexNormals();
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      n.fromBufferAttribute(g.attributes.normal, i);
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.x, n.y, n.z);
      c.set(typeof color === 'function' ? color(n, p.getY(i)) : color);
      col.push(c.r, c.g, c.b);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

// extrudes and boxes come out flat shaded. this averages normals of
// faces under `angle` apart: curves go round, real corners stay sharp
export function smooth(geo, angle = 0.6) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal;
  const at = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
    if (!at.has(k)) at.set(k, []);
    at.get(k).push(i);
  }
  const face = new THREE.Vector3(), other = new THREE.Vector3(), sum = new THREE.Vector3();
  const out = new Float32Array(n.count * 3), min = Math.cos(angle);
  for (const list of at.values()) {
    for (const i of list) {
      face.fromBufferAttribute(n, i);
      sum.set(0, 0, 0);
      for (const j of list) if (other.fromBufferAttribute(n, j).dot(face) >= min) sum.add(other);
      sum.normalize().toArray(out, i * 3);
    }
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  return g;
}

export function roundedBox(w, h, d, r, segments = 3) {
  const s = new THREE.Shape();
  const x = w / 2 - r, y = h / 2 - r;
  s.moveTo(-x, -h / 2);
  s.lineTo(x, -h / 2);
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -y);
  s.lineTo(w / 2, y);
  s.quadraticCurveTo(w / 2, h / 2, x, h / 2);
  s.lineTo(-x, h / 2);
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, y);
  s.lineTo(-w / 2, -y);
  s.quadraticCurveTo(-w / 2, -h / 2, -x, -h / 2);
  const geo = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, d - 2 * r), bevelEnabled: true, bevelSize: r * 0.999, bevelThickness: r, bevelSegments: segments, curveSegments: segments * 2 });
  geo.translate(0, 0, -(d - 2 * r) / 2);
  return geo;
}

// the page's own --accent and friends, so the 3D bits match the UI
export function cssColor(name, fallback) {
  const v = globalThis.getComputedStyle?.(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

export function canvasTex(w, h, paint, rx = 0, ry = rx) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (rx) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(rx, ry); }
  return tex;
}

let blobTex = null;
// soft dark disc on the ground, what's left of a shadow
export function blob(r, opacity = 0.35) {
  blobTex ||= canvasTex(64, 64, (g) => {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, '#000000ff');
    grad.addColorStop(1, '#00000000');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 1;
  return m;
}
