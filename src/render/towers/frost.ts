import * as THREE from 'three/webgpu';
import type { Shape } from '../characters';
import { COLORS } from '../fx';
import { around, hoop, pipe, put, shadowless, turned } from './forms';
import type { Model, ShotLook, TowerLook } from './look';
import type { Workshop } from './workshop';

type RGB = [number, number, number];
type Ice = [core: RGB, edge: RGB];
const BLUE: Ice = [[0.02, 0.24, 0.64], [0.43, 1.6, 2.9]];
const DEEP: Ice = [[0.02, 0.32, 0.86], [0.57, 2.2, 3.9]];
/** shattered ice: almost black inside, with white edges */
const KEEN: Ice = [[0.01, 0.07, 0.13], [1.1, 2.3, 2.6]];
/** splinters and cracks */
const SPLINTER = new THREE.Color(1.3, 2.9, 3.5);
const TEAL = new THREE.Color(0.15, 0.8, 1);
const MIST = new THREE.Color(0.25, 0.75, 1.2);

const UP = new THREE.Vector3(0, 1, 0);
const shard = (h: number, w: number) => new THREE.OctahedronGeometry(1, 0).scale(w, h, w);
/** A long thin needle that begins at (x, y, z) and points along (dx, dy, dz). */
const needle = (x: number, y: number, z: number, dx: number, dy: number, dz: number, length: number, w: number) =>
  new THREE.OctahedronGeometry(1, 0).scale(w, length / 2, w).translate(0, length / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(dx, dy, dz).normalize())).translate(x, y, z);
const steel = (geometry: THREE.BufferGeometry, color = 0x6f8fae): Shape => ({ geometry, color, rough: 0.45, metal: 0.3, glow: 0.12 });

/** One half of a crystal that has split from top to bottom; s = side. */
function half(h: number, w: number, s: number): THREE.BufferGeometry {
  const [top, low, out, front, back] = [[0, h, 0], [0, -h * 0.8, 0], [s * w, h * 0.12, 0], [0, 0, w], [0, 0, -w]];
  const faces = [[top, front, out], [top, out, back], [low, out, front], [low, back, out], [top, back, front], [low, front, back]];
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(faces.flatMap((f) => (s > 0 ? f : [f[0], f[2], f[1]]).flat()), 3));
  g.computeVertexNormals();
  return g;
}
/** Shards that stand around the middle of the platform and lean outwards. */
const cluster = (w: Workshop, n: number, top: number, level: number, [core, edge]: Ice): THREE.Mesh[] => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * Math.PI * 2;
  const s = w.crystal(shard(0.62 + (i % 2) * 0.22 + level * 0.07, 0.2), core, edge);
  s.position.set(Math.cos(a) * 0.62, top + 0.35, Math.sin(a) * 0.62);
  s.rotation.set(Math.sin(a) * 0.45, a, -Math.cos(a) * 0.45);
  return s;
});

export const frost: TowerLook = {
  accent: 0x3aa6e8,
  assemble(w, level, branch) {
    const { root, top } = w.base(level);
    const heart = new THREE.Group();
    const model: Model = { root, parts: { heart }, spin: [{ part: 'heart', speed: 0.9, bob: 0.14 }], muzzles: [heart.position], crew: [] };
    const ice = branch === 'b' ? DEEP : branch === 'c' ? KEEN : BLUE;
    /** small shards that circle around the tower */
    const halo = (n: number, radius: number, y: number, size: number): void => {
      const g = new THREE.Group();
      g.position.y = y;
      for (let i = 0; i < n; i++) {
        const s = w.crystal(shard(size, size / 3), ...ice);
        s.position.set(Math.cos((i / n) * Math.PI * 2) * radius, Math.sin(i * 2.4) * size, Math.sin((i / n) * Math.PI * 2) * radius);
        g.add(s);
      }
      root.add(g);
      model.parts.halo = g;
      model.spin.push({ part: 'halo', speed: -1.7, bob: 0.1 });
    };
    root.add(heart);

    if (branch === 'c') { // a crystal cloven in two; then one that has burst into needles
      const big = level === 3;
      const n = big ? 9 : 6;
      for (const [x, z, , i] of around(n, 1, (x, z, a, i) => [x, z, a, i] as const, 0.3)) {
        const cross = i % 2 ? 0.55 : -0.55; // every other one leans the other way: they cross each other
        root.add(w.crystal(needle(x * 0.55, top - 0.1, z * 0.55, x + z * cross, i % 3 ? 1.5 : 2.4, z - x * cross, (big ? 1.6 : 1.25) + (i % 3) * 0.15, big ? 0.17 : 0.14), ...ice));
      }
      heart.position.y = top + (big ? 2.45 : 1.75);
      if (!big) {
        for (const s of [-1, 1]) { const m = w.crystal(half(1.2, 0.58, s), ...ice); m.position.x = s * 0.13; m.rotation.z = -s * 0.17; heart.add(m); }
        heart.add(w.energy(shard(0.85, 0.12).translate(0, 0.1, 0), [0.2, 1, 1.4], [1.8, 3.2, 3.6]));
        return model;
      }
      const rays = 20;
      for (let i = 0; i < rays; i++) { // evenly over the ball, but nothing straight down
        const y = 1 - ((i + 0.5) / rays) * 1.6;
        const r = Math.sqrt(1 - y * y);
        heart.add(w.crystal(needle(0, 0, 0, Math.cos(i * 2.4) * r, y, Math.sin(i * 2.4) * r, [1.55, 0.95, 1.25][i % 3], [0.17, 0.13, 0.15][i % 3]), ...ice));
      }
      heart.add(w.energy(new THREE.IcosahedronGeometry(0.34, 0), [0.2, 1, 1.4], [1.8, 3.2, 3.6]));
      return model;
    }

    if (level === 2 && branch === 'a') { // a basin of cold that runs over
      root.add(
        w.solid(steel(turned([[0.5, 0], [0.55, 0.12], [0.3, 0.3], [0.34, 0.5], [0.95, 0.85], [1.12, 1.15], [1.0, 1.15], [0.8, 0.95]], 10).translate(0, top, 0)), steel(hoop(1.08, 0.07, 10).translate(0, top + 1.15, 0), 0x9cc0dc)),
        w.energy(new THREE.CylinderGeometry(1.0, 0.8, 0.12, 10).translate(0, top + 1.02, 0), [0.05, 0.3, 0.6], [0.5, 1.4, 2.1]),
        ...around(10, 1.08, (x, z, _a, i) => w.crystal(needle(x, top + 1.15, z, x * 0.1, -1, z * 0.1, 0.4 + (i % 3) * 0.16, 0.08), ...ice)),
      );
      heart.position.y = top + 2.0;
      heart.add(w.crystal(shard(0.62, 0.3), ...ice));
      halo(5, 1.3, top + 1.75, 0.24);
      return model;
    }

    if (level === 2) { // three prongs of steel hold a crystal
      heart.position.y = top + 1.75;
      heart.add(w.crystal(shard(1.3, 0.54), ...ice));
      root.add(...cluster(w, 3, top - 0.1, 1, ice), w.solid(
        steel(hoop(0.7, 0.08, 9, 1.6).translate(0, heart.position.y, 0), 0x9cc0dc),
        ...around(3, 1, (_x, _z, a) => [steel(pipe([[0, 0, 0.8], [0, 0.7, 1.12], [0, 1.4, 1.02], [0, 1.78, 0.74]], 0.1).rotateY(a).translate(0, top, 0)), steel(put(new THREE.ConeGeometry(0.1, 0.75, 5), Math.sin(a) * 0.98, top + 1.72, Math.cos(a) * 0.98, 0.25, a), 0x9cc0dc)], Math.PI / 6).flat(),
      ));
      return model;
    }

    root.add(...cluster(w, level === 3 ? 7 : 4, top, level, ice));
    const big = branch === 'b';
    heart.position.y = top + (big ? 2.2 : 1.7);
    heart.add(w.crystal(shard(big ? 1.55 : 0.75 + level * 0.12, big ? 0.62 : 0.36), ...ice));
    if (branch === 'a') halo(9, 1.5, top + 1.6, 0.3);
    return model;
  },
  live({ fx }, v, dt) {
    const t = v.tower;
    const storm = t.stats.attack === 'aura';
    const blizzard = storm && t.level === 3;
    if (storm) v.memo.gust = (v.memo.gust ?? 0) + dt * (blizzard ? 2.6 : 1.7);
    if (storm && dt > 0) for (let i = 0; i < (blizzard ? 3 : 2); i++) { // gusts that race around the tower
      const a = v.memo.gust;
      const b = a + i * (blizzard ? 2.09 : 3.14);
      const d = t.stats.range * (0.55 + 0.35 * Math.sin(a * 0.7 + i * 2));
      fx.trail(-(t.id * 8 + i), t.x + Math.cos(b) * d, 1.1 + 0.6 * Math.sin(a * 1.3 + i), t.z + Math.sin(b) * d, COLORS.iceEnd, blizzard ? 0.5 : 0.32, 0.6, blizzard ? 0.5 : 0.35);
    }
    if (storm && !blizzard && Math.random() < dt * 7) { // mist rolls over the rim and creeps along the ground
      const a = Math.random() * 6.283;
      const r = 1.3 + Math.random() * (t.stats.range - 2.5);
      fx.glow.spawn({ x: t.x + Math.cos(a) * r, y: 0.6, z: t.z + Math.sin(a) * r, vx: Math.cos(a) * 0.7, vy: 0.05, vz: Math.sin(a) * 0.7, life: 2.2, size: 1.5, endSize: 2.8, color: MIST, alpha: 0.11, fadeIn: 0.35, billow: true });
    }
    if (Math.random() >= dt * (blizzard ? 46 : storm ? 18 : 8)) return;
    const r = storm ? t.stats.range * Math.sqrt(Math.random()) : 1.1;
    const a = Math.random() * 6.283;
    fx.glow.spawn({ x: t.x + Math.cos(a) * r, y: storm ? 2.6 : v.muzzle().y + 0.6, z: t.z + Math.sin(a) * r, vx: -Math.sin(a) * 1.6, vy: -0.9, vz: Math.cos(a) * 1.6, life: 1.9, size: 0.13, endSize: 0.04, color: COLORS.ice, alpha: 0.85, fadeIn: 0.15 });
  },
  aura(show, { tower: t }) {
    const big = t.level === 3;
    if (!big && t.shots % 2) return;
    show.fx.ring(t.x, t.z, 1, t.stats.range, big ? 0.5 : 0.9, COLORS.ice, big ? 0.16 : 0.09, 0.3);
    const a = Math.random() * 6.283;
    const d = t.stats.range * (0.4 + Math.random() * 0.5);
    show.fx.spikes(t.x + Math.cos(a) * d, t.z + Math.sin(a) * d, big ? 0.7 : 0.4, big ? 4 : 3, big ? 0.8 : 0.45, COLORS.ice, 0.7);
    show.fx.mark('frost', t.x + Math.cos(a) * d, t.z + Math.sin(a) * d, big ? 1.5 : 1.1, COLORS.ice, { life: 1, end: COLORS.iceEnd, lines: 0.25, body: 0.03, grow: 0.3, minor: true });
    if (t.shots % 3 === 0) show.play('ice', t.x, 0.6);
  },
};

export const ice: ShotLook = {
  model(w) {
    const g = new THREE.Group();
    const splinters = new THREE.Group();
    splinters.add(...[[0, 0, 1.5], [0.5, 0.25, 0.95], [-0.5, 0.3, 0.95], [0.05, -0.55, 0.9]].map(([x, y, l]) => w.crystal(needle(0, 0, -0.5, x, y, 1, l, 0.13), [0.3, 1, 1.2], KEEN[1])));
    // in the order of dress(): a lump of ice, or a bundle of needles
    g.add(w.crystal(new THREE.OctahedronGeometry(0.24).scale(1, 1, 2.1), [0.35, 1.2, 2.2], [0.6, 2, 3.2]), splinters);
    g.traverse((o) => { o.userData = { fx: new THREE.Vector4(1) }; });
    return shadowless(g);
  },
  dress(mesh, p) { mesh.children[0].visible = !p.stats.brittle; mesh.children[1].visible = !!p.stats.brittle; },
  rate: 70, ribbon: (p) => (p.stats.brittle ? { color: SPLINTER, width: 0.13, life: 0.2 } : { color: COLORS.ice, width: 0.2, life: 0.28 }),
  trail({ fx }, x, y, z, p) {
    if (!p.stats.brittle) fx.glow.spawn({ x, y, z, life: 0.4, size: 0.4, endSize: 0.05, color: COLORS.ice, endColor: COLORS.iceEnd, alpha: 0.6 });
    else fx.glow.spawn({ x, y, z, vx: Math.random() * 3 - 1.5, vy: Math.random() * 2 - 0.5, vz: Math.random() * 3 - 1.5, life: 0.35, size: 0.12, endSize: 0.02, color: SPLINTER, endColor: TEAL, gravity: 6, stretch: 0.04 });
  },
  fire(show, _v, p, m) {
    show.play('ice', m.x);
    show.fx.flash(m.x, m.y, m.z, COLORS.ice, 24, 0.2, 9);
    if (p.stats.brittle) show.fx.spray(m.x, m.y, m.z, p.tx - m.x, 1, p.tz - m.z, 7, 7, 0.6, SPLINTER, { size: 0.13, life: 0.3, end: TEAL });
  },
  land(show, p, x, z) {
    const { fx } = show;
    if (!p.stats.brittle) { fx.frost(x, z, 1.3, false); return; }
    // a sheet of ice bursts: cracks run outwards, plates of it fly off
    const r = p.stats.splash!;
    const big = r > 1.7;
    fx.mark('cracks', x, z, r * 1.1, SPLINTER, { life: big ? 1.1 : 0.8, last: big ? 2 : 1.4, end: TEAL, lines: big ? 0.95 : 0.7, body: 0.04, soot: 0.2, grow: 0.06, minor: !big });
    fx.bones(x, 0.7, z, 0, 0, big ? 7 : 5.5, big ? 0.3 : 0.24, big ? 9 : 5, COLORS.ice, false, true, 0.35);
    fx.burst(x, 0.8, z, big ? 26 : 14, big ? 11 : 8, SPLINTER, { size: 0.15, life: 0.45, end: TEAL, gravity: 16, up: 2, bounce: true });
    fx.ring(x, z, r * 0.3, r * 1.1, 0.2, SPLINTER, big ? 0.5 : 0.35);
    fx.shock(x, 0.7, z, r * 1.3, 0.25, big ? 0.6 : 0.35);
    fx.flash(x, 1.8, z, SPLINTER, big ? 38 : 24, 0.2, 10);
  },
};
