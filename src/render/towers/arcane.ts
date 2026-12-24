import * as THREE from 'three/webgpu';
import type { Shape } from '../characters';
import { COLORS } from '../fx';
import { around, cyl, hoop, put, shadowless } from './forms';
import type { Model, ShotLook, TowerLook } from './look';
import type { Workshop } from './workshop';

type RGB = [number, number, number];
const STONE = 0x33478f;
const DARK = 0x232f66;
const RUNE = 0xff2f9e;
const DIM: RGB = [0.75, 0.015, 0.34];
const HOT: RGB = [2.3, 0.22, 1.25];
/** duller than COLORS.arcane, so that a tail stays pink where many sparks lie on top of each other */
const PINK = new THREE.Color(2.2, 0.16, 1.15);
const PLUM = new THREE.Color(0.7, 0.05, 0.75);
const ORBS = ['orb0', 'orb1', 'orb2', 'orb3', 'orb4', 'orb5'];

const stone = (geometry: THREE.BufferGeometry, color = STONE): Shape => ({ geometry, color, rough: 0.7, glow: 0.1 });
const rune = (geometry: THREE.BufferGeometry, glow = 1.5): Shape => ({ geometry, color: RUNE, rough: 0.5, glow });

/** A standing stone with a rune on its outer side. */
const menhir = (h: number, w: number): Shape[] => [
  stone(put(cyl(w * 0.5, w * 0.72, h, 4), 0, 0, 0, 0, Math.PI / 4)),
  stone(put(new THREE.ConeGeometry(w * 0.5, w * 0.5, 4), 0, h / 2 + w * 0.25, 0, 0, Math.PI / 4)),
  stone(put(new THREE.ConeGeometry(w * 0.72, w * 0.8, 4), 0, -h / 2 - w * 0.4, 0, Math.PI, Math.PI / 4), DARK),
  // a bolt between two dots
  rune(put(new THREE.BoxGeometry(0.075, h * 0.3, 0.05), 0.03, h * 0.12, w * 0.43, -0.08, 0, 0.55)), rune(put(new THREE.BoxGeometry(0.075, h * 0.3, 0.05), -0.03, -h * 0.1, w * 0.46, -0.08, 0, 0.55)),
  rune(put(new THREE.OctahedronGeometry(0.06), 0, h * 0.36, w * 0.4)), rune(put(new THREE.OctahedronGeometry(0.06), 0, -h * 0.34, w * 0.5)),
];

/** An open book, seen from the front and above; k = size. */
function book(w: Workshop, k: number): THREE.Mesh {
  const lines = (s: number): Shape[] => [-0.3, -0.1, 0.1, 0.3].map((z, i) => rune(put(new THREE.BoxGeometry(i % 2 ? 0.36 : 0.46, 0.03, 0.065), s * 0.42, 0.175, z, 0, 0, s * 0.2), 0.9));
  const m = w.solid(...[-1, 1].flatMap((s): Shape[] => [
    { geometry: put(new THREE.BoxGeometry(0.86, 0.08, 1.12), s * 0.42, 0, 0, 0, 0, s * 0.2), color: 0xa81c62, rough: 0.6, glow: 0.16 },
    { geometry: put(new THREE.BoxGeometry(0.76, 0.14, 1.0), s * 0.4, 0.09, 0, 0, 0, s * 0.2), color: 0xf0dfd0, rough: 0.8, glow: 0.3 },
    ...lines(s),
  ]));
  m.scale.setScalar(k);
  m.rotation.x = 0.62;
  return m;
}

/** An unstable charge: broken plates around a burning core. */
function bomb(w: Workshop, r: number): THREE.Object3D[] {
  const g = new THREE.IcosahedronGeometry(r, 0);
  const p = g.attributes.position;
  const [a, b, c, mid] = Array.from({ length: 4 }, () => new THREE.Vector3());
  for (let i = 0; i < p.count; i += 3) { // every face shrinks a little towards its middle: the gaps are the cracks
    [a, b, c].forEach((q, k) => q.fromBufferAttribute(p, i + k));
    mid.copy(a).add(b).add(c).divideScalar(3);
    [a, b, c].forEach((q, k) => { q.lerp(mid, 0.2 + 0.12 * ((i / 3) % 3)); p.setXYZ(i + k, q.x, q.y, q.z); });
  }
  return [w.energy(new THREE.IcosahedronGeometry(r * 0.84, 1), [1.1, 0.03, 0.5], [3.2, 0.5, 1.7]), w.solid({ geometry: g, color: 0x3a2a6a, rough: 0.5, glow: 0.12 })];
}

export const arcane: TowerLook = {
  accent: 0xc02a8c,
  assemble(w, level, branch) {
    const { root, top } = w.base(level);
    const model: Model = { root, parts: {}, spin: [], muzzles: [], muzzleParts: [], crew: [] };
    const part = (name: string, parent: THREE.Object3D, x: number, y: number, z: number, ...content: THREE.Object3D[]): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      for (const o of content) g.add(shadowless(o));
      parent.add(g);
      model.parts[name] = g;
      return g;
    };
    const orb = (i: number, parent: THREE.Object3D, x: number, y: number, z: number, ...content: THREE.Object3D[]) => { part(ORBS[i], parent, x, y, z, ...content); model.muzzles.push(new THREE.Vector3(x, y, z)); model.muzzleParts!.push(ORBS[i]); };
    const small = (r: number) => w.energy(new THREE.IcosahedronGeometry(r, 1), DIM, HOT);

    // a dais of dark blue stone with runes around its edge
    root.add(w.solid(
      stone(cyl(0.8, 0.8, 0.5, 6).translate(0, top + 0.2, 0), DARK), stone(cyl(1.02, 1.28, 0.28, 6).translate(0, top + 0.56, 0)), stone(cyl(0.6, 0.78, 0.24, 6).translate(0, top + 0.82, 0), DARK),
      ...around(6, 1.0, (x, z, a) => rune(put(new THREE.BoxGeometry(0.42, 0.13, 0.05), x, top + 0.57, z, -0.76, a), 1.1), Math.PI / 6),
    ));

    if (branch === 'a') { // three rings that whirl through each other, with two charges on each
      root.add(w.solid(
        stone(put(cyl(0.1, 0.34, 2.1, 4), 0, top + 1.85, 0, 0, Math.PI / 4)), stone(put(new THREE.ConeGeometry(0.1, 0.24, 4), 0, top + 3.0, 0, 0, Math.PI / 4)),
        ...around(4, 0.19, (x, z, a) => rune(put(new THREE.BoxGeometry(0.08, 1.2, 0.05), x, top + 1.7, z, -0.11, a))),
      ));
      for (let r = 0; r < 3; r++) {
        const frame = new THREE.Group();
        frame.position.y = top + 2.15;
        frame.rotation.y = (r / 3) * Math.PI * 2;
        root.add(frame);
        const radius = 1.5 - r * 0.17;
        const ring = part(`ring${r}`, frame, 0, 0, 0, w.solid(
          { geometry: hoop(radius, 0.055, 24, 1.7), color: 0x5a6fd0, rough: 0.4, metal: 0.2, glow: 0.16 },
          ...around(8, radius, (x, z, a) => rune(put(new THREE.BoxGeometry(0.18, 0.07, 0.15), x, 0, z, 0, a), 1), 0.4),
        ));
        ring.rotation.x = 0.62;
        for (const s of [0, 1]) orb(r + s * 3, ring, 0, 0, s ? -radius : radius, small(0.25));
        model.spin.push({ part: `ring${r}`, speed: [2.6, -2.1, 3.1][r] });
      }
      return model;
    }

    if (branch === 'b') { // claws of stone hold three charges that are about to burst
      const claw = (x: number, z: number, a: number): Shape[] => [[0, 0.42, 0.34, 1.35, 0.42], [0.95, 0.72, 0.24, 1.15, 0.12], [1.75, 0.66, 0.12, 0.85, -0.38]].map(([y, out, r, h, lean]) => stone(put(cyl(r * 0.55, r, h, 5), x * out * 1.75, top + 0.75 + y, z * out * 1.75, lean, a), y ? STONE : DARK));
      root.add(w.solid(
        ...around(3, 1, claw, Math.PI).flat(),
        stone(put(cyl(0.16, 0.4, 1.5, 6), 0, top + 1.5, 0)),
        ...around(3, 0.33, (x, z, a) => rune(put(new THREE.BoxGeometry(0.1, 0.9, 0.05), x, top + 1.45, z, -0.16, a)), 0),
      ));
      for (const [i, at] of around(3, 1.02, (x, z) => [x, z]).entries()) orb(i, root, at[0], top + 1.95, at[1], ...bomb(w, 0.62));
      return model;
    }

    // a book of spells, stones that circle around it, and the charges above
    part('book', root, 0, top + 1.45 + level * 0.05, 0.05, book(w, level === 1 ? 1.12 : 1.3));
    model.spin.push({ part: 'book', speed: 0, bob: 0.07 });
    root.add(w.solid(stone(put(cyl(0.2, 0.34, 0.5, 6), 0, top + 1.05, 0))));
    const n = level === 1 ? 3 : 5;
    part('stones', root, 0, top + 1.15, 0, ...around(n, 1.42, (x, z, a) => { const m = w.solid(...menhir(level === 1 ? 0.85 : 1.15, 0.34)); m.position.set(x, 0, z); m.rotation.y = a; return m; }));
    model.spin.push({ part: 'stones', speed: -0.35, bob: 0.1 });
    const circle = part('circle', root, 0, top + 2.35 + level * 0.12, 0);
    around(3, 0.78 + level * 0.1, (x, z, _a, i) => orb(i, circle, x, 0, z, small(0.2 + level * 0.035)));
    model.spin.push({ part: 'circle', speed: 1.3, bob: 0.12 });
    if (level === 2) {
      const ring = part('ring0', root, 0, circle.position.y, 0, w.solid({ geometry: hoop(0.98, 0.05, 20, 1.6), color: 0x5a6fd0, rough: 0.4, metal: 0.2, glow: 0.16 }, ...around(6, 0.98, (x, z, a) => rune(put(new THREE.BoxGeometry(0.16, 0.07, 0.13), x, 0, z, 0, a), 1))));
      ring.rotation.x = 0.35;
      model.spin.push({ part: 'ring0', speed: -0.9 });
    }
    return model;
  },
  live({ fx }, v, dt, now) {
    const { tower: t, parts } = v;
    // the charges have gone with the volley; they come back one after the other while the tower reloads
    const ready = 1 - Math.max(0, t.cooldown) / t.stats.cooldown;
    const n = t.stats.volley ?? 1;
    const restless = t.branch === 'b';
    for (let i = 0; i < n; i++) {
      const o = parts[ORBS[i]];
      const k = Math.min(1, Math.max(0, (ready - 0.12 - (i / n) * 0.42) / 0.38));
      o.scale.setScalar(Math.max(0.001, k * k * (3 - 2 * k) * (restless ? 1 + 0.07 * Math.sin(now * 11 + i * 2.1) * k : 1)));
      if (restless) { o.rotation.y += dt * (0.8 + i * 0.35); o.rotation.x += dt * 0.6; }
      if (k > 0.15 && Math.random() < dt * (restless ? 7 : t.branch === 'a' ? 16 : 5)) {
        const at = v.muzzle(i);
        const r = restless ? 0.6 : 0.15;
        fx.glow.spawn({ x: at.x + (Math.random() - 0.5) * r * 2, y: at.y + (Math.random() - 0.5) * r * 2, z: at.z + (Math.random() - 0.5) * r * 2, vy: restless ? 0.8 : 0.1, life: restless ? 0.7 : 0.4, size: restless ? 0.16 : 0.24, endSize: 0.02, color: PINK, endColor: PLUM, alpha: 0.7 });
      }
    }
  },
};

export const orb: ShotLook = {
  model(w) {
    const g = new THREE.Group();
    const big = new THREE.Group();
    big.add(...bomb(w, 0.46));
    const dart = new THREE.Group();
    dart.add(w.energy(new THREE.IcosahedronGeometry(0.27, 1).scale(1, 1, 1.4), [1.3, 0.05, 0.6], [3.4, 0.7, 2]), w.energy(put(new THREE.ConeGeometry(0.21, 1.5, 6), 0, 0, -0.85, -Math.PI / 2), [0.7, 0.02, 0.45], [1.7, 0.08, 0.95]));
    // in the order of dress(): a dart like a comet, or a charge that will burst
    g.add(dart, big);
    g.traverse((o) => { o.userData = { fx: new THREE.Vector4(1) }; });
    return g;
  },
  dress(mesh, p) { mesh.children[0].visible = !p.stats.splash; mesh.children[1].visible = !!p.stats.splash; },
  // out to the side first, then ever more sharply towards the target
  drift(p, k) { const s = Math.sin(Math.PI * k) * (1.5 - k); return [s * (p.slot % 2 ? -1 : 1) * (1.1 + (p.slot >> 1) * 0.75), s * (1.5 - (p.slot >> 1) * 0.45)]; },
  rate: 90, ribbon: (p) => (p.stats.splash ? { color: PINK, width: 0.62, life: 0.38 } : { color: PINK, width: 0.34, life: 0.32 }),
  trail({ fx }, x, y, z, p) {
    const big = p.stats.splash ? 1.3 : 1;
    fx.glow.spawn({ x, y, z, life: 0.55, size: 0.42 * big, endSize: 0.05, color: PINK, endColor: PLUM, alpha: 0.4 });
    if (Math.random() < 0.12) fx.glow.spawn({ x, y, z, vx: Math.random() - 0.5, vy: Math.random() * 0.6, vz: Math.random() - 0.5, life: 0.8, size: 0.13, endSize: 0.02, color: COLORS.arcane });
  },
  fire(show, _v, p, m) {
    show.fx.spray(m.x, m.y, m.z, p.tx - m.x, 2, p.tz - m.z, 9, 6, 0.5, PINK, { size: 0.15, life: 0.35, gravity: 0, end: PLUM });
    if (!p.slot) show.fx.ring(m.x, m.z, 0.2, 1.3, 0.25, PINK, 0.35, m.y);
    if (!p.slot) { show.play('arcane', m.x); show.fx.flash(m.x, m.y, m.z, COLORS.arcane, 36, 0.2, 9); }
  },
  land(show, p, x, z) {
    const { fx } = show;
    show.play('arcanehit', x);
    const r = p.stats.splash;
    if (!r) {
      fx.spray(x, 1.1, z, x - p.x0, 3, z - p.z0, 16, 9, 0.6, PINK, { size: 0.17, life: 0.45, end: PLUM, gravity: 12, bounce: true });
      fx.mark('arcane', x, z, 1.05, PINK, { life: 0.5, end: PLUM, lines: 0.6, spin: 4, steady: true, minor: true });
      fx.shock(x, 1, z, 1.5, 0.22, 0.35);
      fx.glow.spawn({ x, y: 1.1, z, life: 0.2, size: 0.6, endSize: 1.5, color: PINK, alpha: 0.6 });
      return;
    }
    // a hard ring runs outwards, and everything between it and the middle glows for a moment
    fx.explosion(x, z, r, false, { hot: PINK, body: PLUM, end: COLORS.arcaneEnd });
    fx.ring(x, z, 0.1, r * 0.8, 0.6, PLUM, 0.6);
    fx.nova(x, z, 0.3, r * 1.15, 1.5, 0.42, PINK, PLUM, 0.5);
    fx.mark('arcane', x, z, r * 1.05, PINK, { life: 1.2, last: 1.8, end: PLUM, lines: 0.75, soot: 0.35, spin: 2.4, grow: 0.12 });
    for (let i = 0; i < 4; i++) { const a = Math.random() * 6.283; fx.lightning(new THREE.Vector3(x, 0.6, z), new THREE.Vector3(x + Math.cos(a) * r * 1.2, 0.25, z + Math.sin(a) * r * 1.2), 0.045, 0.3, 0.22, PINK); }
  },
};
