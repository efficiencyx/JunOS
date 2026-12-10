import { THREE } from './three-stage.js?v=5';

// picker pictures are the real models, drawn once offscreen
export function snapshot(renderer, { group, eye, look }, [w, h] = [480, 360]) {
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight('#fff4f8', 1.6);
  sun.position.set(3, 8, 6);
  scene.add(new THREE.HemisphereLight('#ffffff', '#6a5a80', 1.1), sun, group);
  const cam = new THREE.PerspectiveCamera(40, w / h, 0.1, 60);
  cam.position.copy(eye);
  cam.lookAt(look);
  const rt = new THREE.WebGLRenderTarget(w, h, { samples: 4 });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const color = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(scene, cam);
  const px = new Uint8ClampedArray(w * h * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, w, h, px);
  renderer.setRenderTarget(null);
  renderer.setClearColor(color, alpha);
  rt.dispose();
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const img = new ImageData(w, h);
  // GL rows come bottom up
  for (let y = 0; y < h; y++) img.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
  c.getContext('2d').putImageData(img, 0, 0);
  return c.toDataURL();
}
