import { THREE, V, mat, outline } from '../trip/three-stage.js?v=5';
import { activeHoliday } from '../core/holiday.js?v=1';

const BULBS = ['#ffd27a', '#ff6a5a', '#8ad8ff', '#fff2c4', '#9be07a'];

export function strand(a, b, sag, { r = 0.05, bulbs = 12, bulbR = r * 0.6 } = {}) {
  const g = new THREE.Group();
  const mid = a.clone().lerp(b, 0.5);
  mid.y -= sag;
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 48, r, 7), mat('#2a5e34')));
  const ball = new THREE.SphereGeometry(bulbR, 10, 8);
  for (let i = 1; i < bulbs; i++) {
    const c = BULBS[i % BULBS.length];
    const m = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ color: c }));
    m.position.copy(curve.getPoint(i / bulbs)).add(V(0, -r, 0));
    g.add(m);
  }
  return g;
}

export function wreath(size) {
  const g = new THREE.Group();
  g.add(outline(new THREE.Mesh(new THREE.TorusGeometry(size, size * 0.28, 10, 32), mat('#2a5e34')), size * 0.04));
  const bow = new THREE.Mesh(new THREE.SphereGeometry(size * 0.22, 12, 8), mat('#c81e2a'));
  bow.scale.set(1.6, 0.8, 0.6);
  bow.position.y = -size;
  g.add(bow);
  for (let i = 0; i < 6; i++) {
    const berry = new THREE.Mesh(new THREE.SphereGeometry(size * 0.08, 8, 6), mat('#d8202c'));
    berry.position.set(Math.cos(i * 1.05) * size, Math.sin(i * 1.05) * size, size * 0.25);
    g.add(berry);
  }
  return g;
}

function tin(r) {
  const g = new THREE.Group();
  g.add(outline(new THREE.Mesh(new THREE.CylinderGeometry(r, r, r * 0.9, 24), mat('#b8202c')), 0.003));
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.04, r * 1.04, r * 0.18, 24), mat('#2a6a3a'));
  lid.position.y = r * 0.5;
  const band = new THREE.Mesh(new THREE.TorusGeometry(r * 1.01, r * 0.05, 6, 24), mat('#f0c040'));
  band.rotation.x = Math.PI / 2;
  g.add(lid, band);
  g.position.y = r * 0.45;
  return g;
}

const XMAS = {
  arcade(w) {
    w.add(strand(V(-9, 2.6, -5.9), V(0, 2.6, -5.9), 0.45, { bulbs: 16 }), strand(V(0, 2.6, -5.9), V(9, 2.6, -5.9), 0.45, { bulbs: 16 }));
    for (const x of [-3.6, 3.6]) {
      const wr = wreath(0.34);
      wr.position.set(x, 1.55, -5.9);
      w.add(wr);
    }
  },
  ski(arch) {
    arch.add(strand(V(-4.7, 3.1, 0.1), V(4.7, 3.1, 0.1), 0.35, { r: 0.07, bulbs: 18 }));
    for (const x of [-4.6, 4.6]) {
      const wr = wreath(0.3);
      wr.position.set(x, 2.1, 0.2);
      arch.add(wr);
    }
  },
  cook(w) {
    w.add(strand(V(-0.95, 1.44, -0.56), V(0.25, 1.44, -0.56), 0.08, { r: 0.018, bulbs: 10 }));
    const t = tin(0.07);
    t.position.set(-1.42, t.position.y, -0.42);
    w.add(t);
  },
};

const DRESS = { xmas: XMAS };

export function dress(where, parent) {
  DRESS[activeHoliday()?.id]?.[where]?.(parent);
}
