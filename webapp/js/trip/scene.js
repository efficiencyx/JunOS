import * as Sky from './skybox.js?v=3';
import { activeHoliday, holidayInfo, ready as holidayReady } from '../core/holiday.js?v=1';
// pixel rooms get blurred by a multiple of one art pixel (--px).
// her model is 2k-4k sharp, a crisp pixel grid behind her looks
// like a bug. blurred it reads as depth of field
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

function paintSky(cv, win, p) {
  const [wx, wy, ww, wh] = win;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(ww, wh);
  const stops = [rgb(p.zenith), rgb(p.mid), rgb(p.horizon)];
  const glow = rgb(p.glow);
  const gx = ww * p.x / 100, gy = wh * p.y / 100, gr = ww * 0.55;
  const bands = 14;
  for (let y = 0; y < wh; y++) {
    for (let x = 0; x < ww; x++) {
      const th = (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
      const b = y / wh * bands;
      const t = (Math.floor(b) + (th < b % 1 ? 1 : 0)) / bands * 2;
      const i = Math.min(Math.floor(t), 1);
      const f = t - i;
      const c = stops[i].map((v, k) => v + (stops[i + 1][k] - v) * f);
      const d = Math.hypot(x - gx, (y - gy) * 1.2) / gr;
      const g = Math.max(0, 1 - d) ** 2 * 0.9;
      const gq = Math.floor(g * 6 + th) / 6;
      const o = (y * ww + x) * 4;
      for (let k = 0; k < 3; k++) img.data[o + k] = c[k] + (glow[k] - c[k]) * gq;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, wx, wy);
}

// pixel snow in the window, one art pixel per flake. it goes in
// right behind the wall layer so the frame covers its edges
function snow(cv, [wx, wy, ww, wh]) {
  const ctx = cv.getContext('2d');
  const flakes = Array.from({ length: Math.round(ww * wh / 260) }, () => ({
    x: Math.random() * ww, y: Math.random() * wh, v: 6 + Math.random() * 10, size: Math.random() < 0.25 ? 2 : 1,
  }));
  let t = 0;
  const draw = (dt) => {
    t += dt;
    ctx.clearRect(wx, wy, ww, wh);
    ctx.fillStyle = '#f4f6ffd0';
    for (const f of flakes) {
      f.y += f.v * dt;
      if (f.y > wh) { f.y -= wh; f.x = Math.random() * ww; }
      const x = (f.x + Math.sin(t * 0.8 + f.v) * 3 + ww) % ww;
      ctx.fillRect(wx + Math.floor(x), wy + Math.floor(f.y), f.size, f.size);
    }
  };
  draw(0);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  setInterval(() => { if (!document.hidden) draw(1 / 12); }, 1000 / 12);
}

function tinted(cv, img, hex) {
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(img, 0, 0);
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(img, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
}

function picture(src) {
  return new Promise((ok, no) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => no(new Error(src));
    img.src = src;
  });
}

function fit(host, room, spec) {
  const s = spec.fit === 'height' ? host.clientHeight / spec.h
    : Math.max(host.clientWidth / spec.w, host.clientHeight / spec.h) * 1.03;
  const fx = (spec.focus ? spec.focus[0] : 50) / 100;
  room.style.setProperty('--px', s.toFixed(3));
  room.style.width = spec.w * s + 'px';
  room.style.height = spec.h * s + 'px';
  room.style.left = (host.clientWidth - spec.w * s) * fx + 'px';
  room.style.top = spec.anchor === 'top' ? '0' : (host.clientHeight - spec.h * s) / 2 + 'px';
}

// a sprite from spec.food into one of the room's slots. ox/oy is
// the spot in the sprite that sits on the slot
export function place(root, slotId, key) {
  const f = root?.spec.food?.[key];
  const slot = root?.querySelector('#' + slotId);
  if (!f || !slot) return;
  const img = new Image();
  img.src = root.pxDir + f.src;
  img.alt = '';
  img.className = 'px-sprite';
  img.style.width = `calc(${f.w}px * var(--px))`;
  img.style.left = `calc(${-f.ox}px * var(--px))`;
  img.style.top = `calc(${-f.oy}px * var(--px))`;
  slot.replaceChildren(img);
}

export function prop(root, host, key) {
  const f = root?.spec.props?.[key];
  const el = typeof host === 'string' ? document.querySelector(host) : host;
  if (!f || !el) return;
  const img = new Image();
  img.src = root.pxDir + f.src;
  img.alt = '';
  img.className = 'px-prop';
  el.replaceChildren(img);
}

// a room that fails to load must not take the page with it. you
// can still shop, eat and sing in an empty one.
export async function room(host, name) {
  const el = typeof host === 'string' ? document.querySelector(host) : host;
  if (!el) return null;
  const dir = 'scene/px/' + name + '/';
  try {
    const spec = await (await fetch(dir + 'scene.json', { cache: 'no-cache' })).json();
    const root = document.createElement('div');
    root.className = 'px-room';
    root.dataset.scene = name;
    const skies = [];
    const tints = [];
    await holidayReady;
    const holiday = activeHoliday()?.id;
    let snowAt = holidayInfo()?.window === 'snow' ? spec.layers.find(l => l.canvas === 'sky')?.window : null;
    for (const layer of spec.layers) {
      if (layer.holiday && layer.holiday !== holiday) continue;
      if (snowAt && (layer.depth || 'mid') !== 'far') {
        const flakes = document.createElement('canvas');
        flakes.width = spec.w;
        flakes.height = spec.h;
        flakes.className = 'px-layer';
        flakes.dataset.depth = 'far';
        snow(flakes, snowAt);
        root.appendChild(flakes);
        snowAt = null;
      }
      let node;
      if (layer.canvas === 'sky') {
        node = document.createElement('canvas');
        node.width = spec.w;
        node.height = spec.h;
        skies.push(() => paintSky(node, layer.window, Sky.sky()));
      } else if (layer.tint) {
        const img = await picture(dir + layer.src);
        node = document.createElement('canvas');
        node.width = spec.w;
        node.height = spec.h;
        tints.push(() => tinted(node, img, Sky.sky()[layer.tint]));
      } else if (layer.fill) {
        node = document.createElement('div');
        node.style.background = layer.fill;
        node.style.maskImage = node.style.webkitMaskImage = `url(${dir + layer.src})`;
        node.style.maskSize = node.style.webkitMaskSize = '100% 100%';
      } else {
        node = await picture(dir + layer.src);
        node.alt = '';
      }
      node.className = 'px-layer' + (layer.class ? ' ' + layer.class : '');
      node.dataset.depth = layer.depth || 'mid';
      if (layer.opacity) node.dataset.opacity = layer.opacity;
      if (layer.blend) node.style.mixBlendMode = layer.blend;
      if (layer.origin) node.style.transformOrigin = layer.origin.map(v => v + '%').join(' ');
      root.appendChild(node);
    }
    for (const [id, slot] of Object.entries(spec.slots || {})) {
      const el = document.createElement('div');
      el.className = 'px-slot' + (slot.class ? ' ' + slot.class : '');
      el.id = id;
      el.style.left = slot.x / spec.w * 100 + '%';
      el.style.top = slot.y / spec.h * 100 + '%';
      root.appendChild(el);
    }
    root.spec = spec;
    root.pxDir = dir;
    if (spec.key) {
      const key = document.createElement('div');
      key.className = 'px-key';
      key.style.setProperty('--key-x', spec.key.x + '%');
      key.style.setProperty('--key-y', spec.key.y + '%');
      key.style.setProperty('--key-r', spec.key.r + '%');
      if (spec.key.color) key.style.setProperty('--key-warm', spec.key.color);
      if (spec.key.level != null) key.style.setProperty('--key-level', spec.key.level);
      root.appendChild(key);
    }
    const repaint = () => [...skies, ...tints].forEach(f => f());
    repaint();
    document.addEventListener('skychange', repaint);
    el.replaceChildren(root);
    fit(el, root, spec);
    new ResizeObserver(() => fit(el, root, spec)).observe(el);
    return root;
  } catch (e) {
    console.warn('scene', name, e);
    return null;
  }
}
