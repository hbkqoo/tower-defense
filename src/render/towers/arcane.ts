import * as THREE from 'three/webgpu';
import type { Projectile } from '../../sim/game';
import type { Shape } from '../characters';
import { COLORS } from '../fx';
import { around, cyl, hoop, pipe, put, shadowless, turned } from './forms';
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
const COPPER = 0xb4662c;
const GILDED = 0xffa01c;
const DULL_GOLD: RGB = [0.8, 0.22, 0.02];
const HOT_GOLD: RGB = [2.7, 1.25, 0.16];
/** redder than the light of the holy tower */
const GILT = new THREE.Color(2.1, 0.62, 0.04);
/** coins that jump off */
const COIN = new THREE.Color(3.2, 1.9, 0.35);
const tint = (p: Projectile): THREE.Color => (p.stats.bounty ? GILT : PINK);
const ORBS = ['orb0', 'orb1', 'orb2', 'orb3', 'orb4', 'orb5'];

const stone = (geometry: THREE.BufferGeometry, color = STONE): Shape => ({ geometry, color, rough: 0.7, glow: 0.1 });
const rune = (geometry: THREE.BufferGeometry, glow = 1.5, color = RUNE): Shape => ({ geometry, color, rough: 0.5, glow });
const copper = (geometry: THREE.BufferGeometry, color = COPPER): Shape => ({ geometry, color, rough: 0.35, metal: 0.4, glow: 0.2 });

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

/** A melting pot on three feet, full of gold; r = radius of its rim. The origin is on the ground below it. */
const crucible = (w: Workshop, r: number): THREE.Object3D[] => [
  w.solid(
    copper(turned([[0, 0.24], [r * 0.6, 0.3], [r * 0.98, 0.66], [r * 0.96, 0.95], [r * 0.84, 1.08], [r * 1.1, 1.16], [r * 1.1, 1.26], [r * 0.9, 1.26], [r * 0.84, 1.0]], 12)),
    copper(hoop(r * 1.0, 0.05, 12, 1.8).translate(0, 0.8, 0), 0x5a3a9a),
    ...around(3, r * 0.62, (x, z, a) => copper(put(new THREE.ConeGeometry(0.13, 0.6, 5), x, 0.2, z, Math.PI - 0.35, a), 0x7a4420)),
    ...around(6, r * 1.0, (x, z, a) => rune(put(new THREE.OctahedronGeometry(0.1).scale(1, 1.4, 0.5), x, 0.8, z, 0, a), 1.2, GILDED), 0.3),
  ),
  w.energy(cyl(r * 0.9, r * 0.8, 0.1, 12).translate(0, 1.13, 0), DULL_GOLD, HOT_GOLD),
];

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
    const small = (r: number) => (branch === 'c' ? w.energy(new THREE.IcosahedronGeometry(r, 1), DULL_GOLD, HOT_GOLD) : w.energy(new THREE.IcosahedronGeometry(r, 1), DIM, HOT));

    // a dais of dark blue stone with runes around its edge
    root.add(w.solid(
      stone(cyl(0.8, 0.8, 0.5, 6).translate(0, top + 0.2, 0), DARK), stone(cyl(1.02, 1.28, 0.28, 6).translate(0, top + 0.56, 0)), stone(cyl(0.6, 0.78, 0.24, 6).translate(0, top + 0.82, 0), DARK),
      ...around(6, 1.0, (x, z, a) => rune(put(new THREE.BoxGeometry(0.42, 0.13, 0.05), x, top + 0.57, z, -0.76, a), 1.1, branch === 'c' ? GILDED : RUNE), Math.PI / 6),
    ));

    if (branch === 'a' && level === 3) { // three rings that whirl through each other, with two charges on each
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

    if (branch === 'b' && level === 3) { // claws of stone hold three charges that are about to burst
      const claw = (x: number, z: number, a: number): Shape[] => [[0, 0.42, 0.34, 1.35, 0.42], [0.95, 0.72, 0.24, 1.15, 0.12], [1.75, 0.66, 0.12, 0.85, -0.38]].map(([y, out, r, h, lean]) => stone(put(cyl(r * 0.55, r, h, 5), x * out * 1.75, top + 0.75 + y, z * out * 1.75, lean, a), y ? STONE : DARK));
      root.add(w.solid(
        ...around(3, 1, claw, Math.PI).flat(),
        stone(put(cyl(0.16, 0.4, 1.5, 6), 0, top + 1.5, 0)),
        ...around(3, 0.33, (x, z, a) => rune(put(new THREE.BoxGeometry(0.1, 0.9, 0.05), x, top + 1.45, z, -0.16, a)), 0),
      ));
      for (const [i, at] of around(3, 1.02, (x, z) => [x, z]).entries()) orb(i, root, at[0], top + 1.95, at[1], ...bomb(w, 0.62));
      return model;
    }

    if (branch === 'b') { // a stone cloven by the light inside it, and three small charges around it
      const slab = (s: number, h: number): Shape[] => [
        stone(put(cyl(0.3, 0.46, h, 4).rotateY(Math.PI / 4).scale(0.62, 1, 1), s * 0.3, top + 0.9 + h / 2, 0, 0, 0, -s * 0.13)),
        stone(put(new THREE.ConeGeometry(0.3, 0.5, 4).rotateY(Math.PI / 4).scale(0.62, 1, 1), s * (0.3 + (h / 2 + 0.25) * 0.13), top + 1.15 + h, 0, 0, 0, -s * 0.13)),
        ...[0.25, 0.6].map((k) => rune(put(new THREE.OctahedronGeometry(0.13).scale(0.7, 1.7, 0.5), s * (0.3 + (k - 0.5) * h * 0.13), top + 0.9 + h * k, 0.4 - k * 0.1))),
      ];
      root.add(w.solid(...slab(-1, 2.0), ...slab(1, 1.45)), w.energy(new THREE.OctahedronGeometry(1, 0).scale(0.17, 1.2, 0.3).translate(0, top + 1.95, 0), [1.1, 0.03, 0.5], [3.2, 0.5, 1.7]));
      const circle = part('circle', root, 0, top + 1.75, 0);
      around(3, 1.18, (x, z, _a, i) => orb(i, circle, x, 0, z, ...bomb(w, 0.4)));
      model.spin.push({ part: 'circle', speed: 0.7, bob: 0.12 });
      return model;
    }

    if (branch === 'c') { // gold is made here
      const big = level === 3;
      const r = big ? 0.86 : 0.74;
      const pot = new THREE.Group();
      pot.position.y = top + 0.85;
      pot.add(...crucible(w, r));
      root.add(pot);
      const circle = part('circle', root, 0, top + (big ? 3.0 : 2.75), 0);
      if (!big) {
        around(3, 0.7, (x, z, _a, i) => orb(i, circle, x, 0, z, small(0.25)));
        model.spin.push({ part: 'circle', speed: 1.1, bob: 0.1 });
        return model;
      }
      // the circle of transmutation: a square within a ring, a charge on each corner, the philosopher's stone in the middle
      const side = 1.42 * Math.SQRT2;
      circle.add(shadowless(w.solid(
        rune(hoop(1.42, 0.05, 28, 1.4), 1, GILDED), rune(hoop(0.55, 0.035, 18), 1, GILDED),
        ...around(4, side / 2, (x, z, a) => rune(put(new THREE.BoxGeometry(side, 0.06, 0.08), x, 0, z, 0, a), 1, GILDED), Math.PI / 4),
      )));
      around(4, 1.42, (x, z, _a, i) => orb(i, circle, x, 0, z, small(0.27)));
      model.spin.push({ part: 'circle', speed: 0.8, bob: 0.1 });
      part('stone', root, 0, circle.position.y, 0, w.crystal(new THREE.OctahedronGeometry(1, 0).scale(0.3, 0.55, 0.3), [0.4, 0.02, 0.5], [2.4, 0.4, 1.9]));
      model.spin.push({ part: 'stone', speed: -1.6, bob: 0.1 });
      // the gold it has made so far, and pipes that lead the fumes away
      root.add(w.solid(
        ...around(3, 1.12, (x, z, _a, i) => Array.from({ length: 3 + i }, (_, k) => copper(cyl(0.18, 0.18, 0.07, 10).translate(x + 0.03 * Math.sin(k * 4), top + 0.74 + k * 0.085, z + 0.03 * Math.cos(k * 5)), 0xf0a828)), Math.PI / 3).flat(),
        ...[0, 1, 2].map((i) => copper(pipe([[0, 1.5, 0.78], [0, 1.75, 1.05], [0, 1.4, 1.25], [0, 0.45, 1.2]], 0.075).rotateY((i / 3) * Math.PI * 2).translate(0, top, 0))),
      ));
      return model;
    }

    // a book of spells, stones that circle around it, and the charges above; on level 2 the charges ride on a first ring
    const ringed = level === 2;
    part('book', root, 0, top + 1.45 + level * 0.05, 0.05, book(w, ringed ? 1.3 : 1.12));
    model.spin.push({ part: 'book', speed: 0, bob: 0.07 });
    root.add(w.solid(stone(put(cyl(0.2, 0.34, 0.5, 6), 0, top + 1.05, 0))));
    part('stones', root, 0, top + 1.15, 0, ...around(ringed ? 4 : 3, 1.42, (x, z, a) => { const m = w.solid(...menhir(ringed ? 1.0 : 0.85, 0.34)); m.position.set(x, 0, z); m.rotation.y = a; return m; }));
    model.spin.push({ part: 'stones', speed: -0.35, bob: 0.1 });
    if (ringed) {
      const ring = part('ring0', root, 0, top + 2.75, 0, w.solid({ geometry: hoop(1.2, 0.055, 24, 1.7), color: 0x5a6fd0, rough: 0.4, metal: 0.2, glow: 0.16 }, ...around(8, 1.2, (x, z, a) => rune(put(new THREE.BoxGeometry(0.18, 0.07, 0.15), x, 0, z, 0, a), 1), Math.PI / 8)));
      ring.rotation.x = 0.35;
      around(4, 1.2, (x, z, _a, i) => orb(i, ring, x, 0, z, small(0.25)));
      model.spin.push({ part: 'ring0', speed: 1.6, bob: 0.08 });
      return model;
    }
    const circle = part('circle', root, 0, top + 2.47, 0);
    around(3, 0.88, (x, z, _a, i) => orb(i, circle, x, 0, z, small(0.235)));
    model.spin.push({ part: 'circle', speed: 1.3, bob: 0.12 });
    return model;
  },
  live({ fx }, v, dt, now) {
    const { tower: t, parts } = v;
    // the charges have gone with the volley; they come back one after the other while the tower reloads
    const ready = 1 - Math.max(0, t.cooldown) / t.stats.cooldown;
    const n = t.stats.volley ?? 1;
    const restless = t.branch === 'b';
    const color = t.stats.bounty ? GILT : PINK;
    for (let i = 0; i < n; i++) {
      const o = parts[ORBS[i]];
      const k = Math.min(1, Math.max(0, (ready - 0.12 - (i / n) * 0.42) / 0.38));
      o.scale.setScalar(Math.max(0.001, k * k * (3 - 2 * k) * (restless ? 1 + 0.07 * Math.sin(now * 11 + i * 2.1) * k : 1)));
      if (restless) { o.rotation.y += dt * (0.8 + i * 0.35); o.rotation.x += dt * 0.6; }
      if (k > 0.15 && Math.random() < dt * (restless ? 7 : t.branch === 'a' ? 16 : 5)) {
        const at = v.muzzle(i);
        const r = restless ? 0.6 : 0.15;
        fx.glow.spawn({ x: at.x + (Math.random() - 0.5) * r * 2, y: at.y + (Math.random() - 0.5) * r * 2, z: at.z + (Math.random() - 0.5) * r * 2, vy: restless ? 0.8 : 0.1, life: restless ? 0.7 : 0.4, size: restless ? 0.16 : 0.24, endSize: 0.02, color, endColor: PLUM, alpha: 0.7 });
      }
    }
    if (t.stats.bounty && Math.random() < dt * 5) { // sparks of gold jump out of the pot
      const a = Math.random() * 6.283;
      fx.glow.spawn({ x: t.x + Math.cos(a) * 0.4, y: v.muzzle(0).y - 0.7, z: t.z + Math.sin(a) * 0.4, vx: Math.cos(a), vy: 2.6, vz: Math.sin(a), life: 0.7, size: 0.12, endSize: 0.03, color: GILT, gravity: 7, stretch: 0.04 });
    }
  },
};

export const orb: ShotLook = {
  model(w) {
    const g = new THREE.Group();
    const big = new THREE.Group();
    big.add(...bomb(w, 0.46));
    const comet = (head: [RGB, RGB], tail: [RGB, RGB]): THREE.Group => new THREE.Group().add(w.energy(new THREE.IcosahedronGeometry(0.27, 1).scale(1, 1, 1.4), ...head), w.energy(put(new THREE.ConeGeometry(0.21, 1.5, 6), 0, 0, -0.85, -Math.PI / 2), ...tail));
    // in the order of dress(): a dart like a comet, a charge that will burst, and a dart of gold
    g.add(comet([[1.3, 0.05, 0.6], [3.4, 0.7, 2]], [[0.7, 0.02, 0.45], [1.7, 0.08, 0.95]]), big, comet([DULL_GOLD, HOT_GOLD], [[0.5, 0.03, 0.55], [1.5, 0.3, 0.35]]));
    g.traverse((o) => { o.userData = { fx: new THREE.Vector4(1) }; });
    return g;
  },
  dress(mesh, p) { const which = p.stats.splash ? 1 : p.stats.bounty ? 2 : 0; mesh.children.forEach((c, i) => { c.visible = i === which; }); },
  // out to the side first, then ever more sharply towards the target
  drift(p, k) { const s = Math.sin(Math.PI * k) * (1.5 - k); return [s * (p.slot % 2 ? -1 : 1) * (1.1 + (p.slot >> 1) * 0.75), s * (1.5 - (p.slot >> 1) * 0.45)]; },
  rate: 90, ribbon: (p) => (p.stats.splash ? { color: PINK, width: p.stats.splash > 1.5 ? 0.62 : 0.48, life: 0.38 } : { color: tint(p), width: 0.34, life: 0.32 }),
  trail({ fx }, x, y, z, p) {
    const big = p.stats.splash ? 1.3 : 1;
    const color = tint(p);
    fx.glow.spawn({ x, y, z, life: 0.55, size: 0.42 * big, endSize: 0.05, color, endColor: PLUM, alpha: 0.4 });
    if (Math.random() < 0.12) fx.glow.spawn({ x, y, z, vx: Math.random() - 0.5, vy: Math.random() * 0.6, vz: Math.random() - 0.5, life: 0.8, size: 0.13, endSize: 0.02, color: p.stats.bounty ? GILT : COLORS.arcane });
  },
  fire(show, _v, p, m) {
    const color = tint(p);
    show.fx.spray(m.x, m.y, m.z, p.tx - m.x, 2, p.tz - m.z, 9, 6, 0.5, color, { size: 0.15, life: 0.35, gravity: 0, end: PLUM });
    if (!p.slot) show.fx.ring(m.x, m.z, 0.2, 1.3, 0.25, color, 0.35, m.y);
    if (!p.slot) { show.play('arcane', m.x); show.fx.flash(m.x, m.y, m.z, p.stats.bounty ? GILT : COLORS.arcane, 36, 0.2, 9); }
  },
  land(show, p, x, z) {
    const { fx } = show;
    show.play('arcanehit', x);
    const r = p.stats.splash;
    if (p.stats.bounty) { // the seal is stamped into the ground, and coins jump off
      const big = p.stats.bounty > 0.2 ? 1 : 0.8;
      fx.mark('arcane', x, z, 1.25 * big, GILT, { life: 1.1, end: PLUM, lines: 0.75 * big, spin: 1.5, grow: 0.08, steady: true, minor: true });
      fx.ring(x, z, 1.5 * big, 0.5, 0.22, GILT, 0.45); // closes in instead of running outwards
      fx.spray(x, 1.1, z, 0, 1, 0, Math.round(16 * big), 7.5, 0.75, COIN, { size: 0.19, life: 0.7, end: GILT, gravity: 17, bounce: true, stretch: 0.015 });
      fx.glow.spawn({ x, y: 1.1, z, life: 0.22, size: 0.5, endSize: 1.3 * big, color: GILT, endColor: PLUM, alpha: 0.6 });
      fx.shock(x, 1, z, 1.4, 0.2, 0.3);
      return;
    }
    if (!r) {
      fx.spray(x, 1.1, z, x - p.x0, 3, z - p.z0, 16, 9, 0.6, PINK, { size: 0.17, life: 0.45, end: PLUM, gravity: 12, bounce: true });
      fx.mark('arcane', x, z, 1.05, PINK, { life: 0.5, end: PLUM, lines: 0.6, spin: 4, steady: true, minor: true });
      fx.shock(x, 1, z, 1.5, 0.22, 0.35);
      fx.glow.spawn({ x, y: 1.1, z, life: 0.2, size: 0.6, endSize: 1.5, color: PINK, alpha: 0.6 });
      return;
    }
    if (r < 1.5) { // the smaller burst: a flash, one ring, splinters of light
      fx.explosion(x, z, r * 0.8, false, { hot: PINK, body: PLUM, end: COLORS.arcaneEnd });
      fx.nova(x, z, 0.2, r, 0.9, 0.32, PINK, PLUM, 0.35);
      fx.mark('arcane', x, z, r, PINK, { life: 0.8, last: 1.2, end: PLUM, lines: 0.6, soot: 0.25, spin: 2.4, grow: 0.12, minor: true });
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
