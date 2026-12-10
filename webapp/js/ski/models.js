// models + the peaks panorama out of tools/art/make_ski_*.py. load()
// fills run.js's KIT and RIDER, a failed load keeps the procedural ones

import { THREE, mat, outline } from '../trip/three-stage.js?v=5';
import { KIT, RIDER } from './run.js?v=9';
import { RIDERS } from './skier.js?v=5';

const glb = (name) => new URL(`../../scene/3d/ski/${name}.glb?v=1`, import.meta.url).href;
const NATURE_GLB = glb('nature');
const PEAKS = [0, 1].map((i) => new URL(`../../scene/3d/ski/peaks_${i}.png?v=1`, import.meta.url).href);
const SNOW = new THREE.Color('#f2f6fb');

// COLOR_0 from blender: rgb is the kit's own shading (inner branches
// darker), alpha is how much snow sits there
function snowy(m) {
  const cutout = m.alphaTest > 0 ? m.map.image.width : 0;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.snowColor = { value: SNOW };
    sh.vertexShader = 'attribute float snow;\nvarying float vSnow;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSnow = snow;');
    let frag = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, snowColor, smoothstep(.12, .55, vSnow));');
    // small mips average the cutout's alpha under alphaTest and far
    // pines go bald. scale alpha back up one step per mip level
    if (cutout) frag = frag.replace('#include <alphatest_fragment>', `vec2 texel = vMapUv * ${cutout}.;
diffuseColor.a *= 1. + .3 * max(0., log2(max(length(dFdx(texel)), length(dFdy(texel)))));
#include <alphatest_fragment>`);
    sh.fragmentShader = 'uniform vec3 snowColor;\nvarying float vSnow;\n' + frag;
  };
  m.customProgramCacheKey = () => 'snow' + cutout;
  return m;
}

function parts(node, looks) {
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

// smooth lambert, not the 3-band toon: the kit is painted for soft
// light and banding turns the needles into flat green paper
function look(src) {
  const cut = src.alphaMode === 'MASK' || src.alphaTest > 0;
  return snowy(new THREE.MeshLambertMaterial({
    map: src.map, color: src.map ? '#ffffff' : '#4a3020', vertexColors: true,
    alphaTest: cut ? 0.5 : 0, side: cut ? THREE.DoubleSide : THREE.FrontSide,
  }));
}

const GEAR = { poles: '#c8ccd4', ink: '#2a1d33', lens: '#f0a030' };

// Object3D.clone() keeps the skin pointing at the source's bones,
// so every copy rebinds to its own bones by name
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

// skier.js's {root, pose} on a glb. the clip 'ride' is the crouch
// scrubbed by time, 0 standing to 1 the full tuck
function rider(gltf, c) {
  const looks = new Map();
  const look = (name) => looks.get(name) || looks.set(name, mat(c[name] || GEAR[name] || GEAR.ink)).get(name);
  const model = cloneRigged(gltf.scene);
  const hulls = [];
  model.traverse((n) => {
    if (!n.isSkinnedMesh) return;
    n.material = look(n.material.name);
    n.frustumCulled = false;
    // thin shells (hats, hair, poles) drown in a hull, ink only the solids
    if (!/^(Human|boot)/.test(n.name)) return;
    const ink = new THREE.SkinnedMesh(n.geometry, outline(n, 0.008).material);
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
  const clip = gltf.animations.find((a) => a.name === 'ride');
  const mixer = new THREE.AnimationMixer(model);
  const ride = mixer.clipAction(clip);
  ride.play();
  ride.paused = true;
  function pose(k, lean) {
    ride.time = Math.min(Math.max(k, 0), 1) * clip.duration * 0.999;
    mixer.update(0);
    body.rotation.z = -lean;
  }
  pose(0, 0);
  return { root, pose };
}

let loading = null;
export function load() {
  if (loading) return loading;
  const loader = new THREE.GLTFLoader();
  const riders = [['her', 'her'], ['me', 'him']].map(([who, file]) => loader.loadAsync(glb(file))
    .then((gltf) => { RIDER[who] = () => rider(gltf, RIDERS[who]); })
    .catch((e) => console.warn('ski rider', who, e)));
  const peaks = Promise.all(PEAKS.map((url) => new THREE.TextureLoader().loadAsync(url))).then((halves) => {
    for (const t of halves) t.colorSpace = THREE.SRGBColorSpace;
    KIT.peaks = halves;
  }).catch((e) => console.warn('ski peaks', e));
  loading = Promise.all([...riders, peaks, loader.loadAsync(NATURE_GLB).then((gltf) => {
    const mats = new Map();
    const looks = (src) => mats.get(src.name) || mats.set(src.name, look(src)).get(src.name);
    const by = (name) => parts(gltf.scene.getObjectByName(name), looks);
    KIT.pines = [1, 2, 3].map((i) => by(`pine_${i}`));
    KIT.forest = [1, 2, 3].map((i) => by(`pine_${i}_far`));
    KIT.rocks = [1, 2, 3].map((i) => by(`rock_${i}`));
  }).catch((e) => console.warn('ski models', e))]);
  return loading;
}
