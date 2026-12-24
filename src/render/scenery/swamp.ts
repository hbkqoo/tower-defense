import * as THREE from 'three/webgpu';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import type { Shape } from '../characters';
import type { Palette } from '../stage';
import { Craft, bar, box, cylinder, lump, place, shade, slab, smooth, strew, tube } from './carpentry';
import type { Scenery, Site } from './site';
import { water } from './water';

/** Height of the water. */
const WATER = -0.34;
const perlin = new ImprovedNoise();

const SICK: Palette = {
  moon: [0xa8e6cc, 0xff6a52], moonPower: 3.1, sky: [0x3d7a6e, 0x6c3a4a], ground: 0x14231c, ambient: 1,
  night: [0x04110f, 0x150507], horizon: [0x0a211d, 0x280809], zenith: [0x020807, 0x0a0204],
  disc: [[2.3, 3.1, 2.6], [4, 0.5, 0.3]], halo: [[0.24, 0.6, 0.44], [0.8, 0.12, 0.08]],
  haze: [[0.014, 0.05, 0.038], [0.052, 0.02, 0.018]], fog: 1.45, shadow: [[0.84, 1.07, 1], [1.05, 0.92, 0.93]],
};

const BARK = 0x4d4c3d;
const LEAF = 0x2d5b49;
const MOSS = 0x5a7a58;
const WOOD = 0x9d977c;
const GLOW = 0x0fae90;

/** 2 腐水沼澤: a drowned forest. Everything beside the road and the build sites lies under water. */
export const swamp: Scenery = {
  palette: SICK,
  ground: { road: 'brown_mud', wild: 'forest_ground_04', roadTint: [1.5, 1.55, 1.25], wildDark: [0.16, 0.24, 0.17], wildLight: [0.27, 0.37, 0.22], roadScale: 0.16, wet: 1.2, padTint: [1.05, 1.15, 1.05] },
  lanterns: {
    prop: 'Halloween/post_lantern', part: '_lantern', scale: 0.95, color: 0x9df0c4, power: 21, kind: 'soul', lean: 0.13,
    at: [[-12, 7.4, 0], [-1, -11.6, 1], [-19.6, -5.2, 1.2], [3.4, 6, 3.1], [16.8, 11, 2.2], [5, -9.6, 4.4]],
  },
  gate: { color: 0x4cff5a, power: 85 },
  relief(x, z, free) {
    const outside = Math.hypot(x * 0.82, z * 1.06);
    const rim = Math.max(0, outside - 25) * 0.16 * (1 + 0.5 * perlin.noise(x * 0.09, z * 0.09, 8));
    const island = perlin.noise(x * 0.1 + 3.3, z * 0.1, 2.2) - smooth(24, 15, outside) * 0.12;
    // banks fall off steeply beside the road
    return (-1.05 * smooth(0.01, 0.16, free)) / Math.max(0.01, free) + 1.5 * smooth(0.2, 0.45, island) - 0.18 - rim;
  },
  aging: (atlas) => (atlas === 'HalloweenBits' ? { saturation: 0.35, tint: 0x8fb0a0, moss: 0.8 } : { saturation: 0.5, tint: 0x6c8f80, moss: 0.8 }),
  build(s) {
    const c = new Craft(s);
    water(s, {
      level: WATER, deep: [0.004, 0.016, 0.015], shallow: [0.03, 0.055, 0.028], weed: [0.06, 0.13, 0.045], weedy: 0.42, sky: 0.075,
      moon: new THREE.Vector3(-0.22, 0.72, -0.66).normalize(), moonSize: 0.05, moonGlow: [2.4, 2.4, 2.4], swell: 1, rough: 0.6,
    });
    causeway(s, c);
    hollow(s, c);
    forest(s, c);
    pier(s, c);
    drowned(s);
    plants(s, c);
    c.finish();
    fireflies(s);
  },
};

/** The road: logs laid side by side over the mud; where they have sunk, stones help across. */
function causeway(s: Site, c: Craft): void {
  const r = s.random;
  const { path, altar } = s.level;
  const gaps: [number, number][] = [[24, 30.5], [56, 61], [88, 93.5]];
  for (let d = -3.4; d < path.length; d += 0.56) {
    const q = path.at(d);
    const x = q.x + Math.min(0, d) * q.dx;
    const z = q.z + Math.min(0, d) * q.dz;
    if (Math.hypot(x - altar.x, z - altar.z) < 3.3) break;
    const rot = Math.atan2(q.dx, q.dz);
    if (gaps.some(([a, b]) => d > a && d < b)) {
      for (const side of [-1.05, 0.05, 1.1]) {
        const size = 0.42 + r() * 0.16;
        const n = 5 + Math.floor(r() * 3);
        const stone = slab(Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 6.283) * size * (0.85 + r() * 0.3), Math.sin((i / n) * 6.283) * size * (0.85 + r() * 0.3)]), 0.16);
        const off = side + (r() - 0.5) * 0.3;
        c.add(c.model({ geometry: stone, color: shade(0x98a092, (r() - 0.5) * 0.2), rough: 0.7 }), place(x + q.dz * off, -0.13 + r() * 0.03, z - q.dx * off, { rot: rot + r(), tilt: (r() - 0.5) * 0.06 }));
      }
      continue;
    }
    if (r() < 0.05) continue;
    const long = 3.25 + r() * 0.5;
    const plank: Shape = { geometry: box(long, 0.13, 0.47 + r() * 0.05), color: shade(r() < 0.2 ? 0x868c6c : WOOD, (r() - 0.5) * 0.22), rough: 0.72 };
    c.add(c.model(plank), place(x + (r() - 0.5) * 0.16, -0.115 + r() * 0.035, z + (r() - 0.5) * 0.16, { rot: rot + (r() - 0.5) * 0.12, lean: (r() - 0.5) * 0.025 }));
    if (Math.round(d / 0.56) % 7 === 0) { // stakes that once carried a rope
      const side = r() < 0.5 ? -1 : 1;
      const at = 1.95 + r() * 0.12;
      c.add(c.model({ geometry: cylinder(0.09, 0.12, 0.9 + r() * 0.5, 5, 0, -0.3), color: shade(0x6d6a55, (r() - 0.5) * 0.2), rough: 0.9 }), place(x + q.dz * at * side, 0, z - q.dx * at * side, { tilt: (r() - 0.5) * 0.35, lean: (r() - 0.5) * 0.35 }));
    }
  }
}

/** The gate: a dead giant of a tree. Something shines in its hollow trunk. */
function hollow(s: Site, c: Craft): void {
  const r = s.random;
  const { x, z, yaw } = s.level.gate;
  const shapes: Shape[] = [];
  const bark = () => shade(0x57523f, (r() - 0.5) * 0.25);
  for (let i = 0; i <= 11; i++) { // standing in a ring that is open in front
    const a = 0.72 + (i / 11) * (Math.PI * 2 - 1.44);
    const back = (1 - Math.cos(a)) / 2;
    const [sx, sz] = [Math.sin(a) * 2.9, Math.cos(a) * 2.7 - 0.7];
    const top = 3.8 + back * 3 + r() * 2.4;
    shapes.push({ geometry: tube([[sx * 1.35, -0.8, sz * 1.35, 1.15], [sx * 1.04, 1, sz * 1.04, 0.86], [sx * 0.92, 3, sz * 0.92, 0.74], [sx * 0.95, top, sz * 0.95, 0.3]], 5), color: bark(), rough: 0.95 });
  }
  for (const side of [-1, 1]) { // roots as door posts
    shapes.push({ geometry: tube([[side * 4.4, -0.5, 4.2, 0.35], [side * 2.9, 0.7, 3.3, 0.55], [side * 2.15, 2.4, 2.5, 0.55], [side * 0.9, 3.9, 2.2, 0.5], [side * -0.4, 4.5, 1.8, 0.4]], 6), color: bark(), rough: 0.95 });
  }
  for (let i = 0; i < 9; i++) {
    const a = 1 + (i / 8) * (Math.PI * 2 - 2) + (r() - 0.5) * 0.3;
    const far = 5 + r() * 1.8;
    shapes.push({ geometry: tube([[Math.sin(a) * 2.6, 1.4, Math.cos(a) * 2.4 - 0.7, 0.6], [Math.sin(a) * 3.9, 0.7 + r() * 0.5, Math.cos(a) * 3.7 - 0.7, 0.42], [Math.sin(a) * far, -0.7, Math.cos(a) * far - 0.7, 0.2]], 5), color: bark(), rough: 0.95 });
  }
  shapes.push({ geometry: new THREE.CircleGeometry(2.5, 9).translate(0, 1.7, 0.6), color: 0x3cff4a, glow: 1.5 });
  shapes.push({ geometry: new THREE.CircleGeometry(2.2, 9).rotateX(-Math.PI / 2).translate(0, 4.6, -0.9), color: 0x3cff4a, glow: 0.9 });
  for (let i = 0; i < 16; i++) { // moss over the entrance and on the back
    const a = i < 7 ? (i / 6 - 0.5) * 1.5 : r() * 6.28;
    const y = i < 7 ? 4.2 - Math.abs(a) * 1.2 : 3 + r() * 2;
    const [mx, mz] = i < 7 ? [Math.sin(a) * 2.7, 2.45] : [Math.sin(a) * 3.2, Math.cos(a) * 3 - 0.7];
    shapes.push({ geometry: beard(mx, y, mz, 0.7 + r() * 1.1, r), color: shade(MOSS, (r() - 0.5) * 0.3), rough: 1 });
  }
  for (let i = 0; i < 9; i++) {
    const a = 1 + r() * 4.3;
    const [fx, fz, fy] = [Math.sin(a) * 3.6, Math.cos(a) * 3.4 - 0.7, 0.8 + r() * 2.6];
    shapes.push({ geometry: cylinder(0.12, 0.5 + r() * 0.3, 0.22, 7, fx, fy, fz), color: GLOW, glow: 0.9 });
  }
  c.add(c.model(...shapes), place(x, 0, z, { rot: yaw }));
}

/** Moss hanging down: widest a little below its top. */
const beard = (x: number, y: number, z: number, long: number, r: () => number): THREE.BufferGeometry =>
  tube([[x, y, z, 0.1], [x, y - long * 0.35, z, 0.17 + r() * 0.08], [x + (r() - 0.5) * 0.25, y - long, z + (r() - 0.5) * 0.25, 0.03]], 3);

function cypress(c: Craft, r: () => number, far = false): THREE.BufferGeometry {
  const tall = 6 + r() * 3;
  const [bx, bz] = [(r() - 0.5) * 1.6, (r() - 0.5) * 1.6];
  const shapes: Shape[] = [];
  const bark = shade(BARK, (r() - 0.5) * 0.2);
  shapes.push({ geometry: tube([[0, -1.2, 0, 0.95], [0, 0.6, 0, 0.6], [bx * 0.5, tall * 0.5, bz * 0.5, 0.4], [bx, tall, bz, 0.22]], 6), color: bark, rough: 0.95 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.283 + r();
    const far = 1.7 + r() * 0.9;
    shapes.push({ geometry: tube([[Math.cos(a) * 0.3, 1.3, Math.sin(a) * 0.3, 0.26], [Math.cos(a) * far * 0.6, 0.75, Math.sin(a) * far * 0.6, 0.18], [Math.cos(a) * far, -1.2, Math.sin(a) * far, 0.1]], 4), color: bark, rough: 0.95 });
  }
  const crowns = 4 + Math.floor(r() * 2);
  for (let i = 0; i < crowns; i++) {
    const a = (i / crowns) * 6.283 + r() * 0.8;
    const out = i ? 1.5 + r() * 1.3 : 0.2;
    const y = i ? tall * (0.68 + r() * 0.3) : tall + 0.4;
    const [x, z] = [bx + Math.cos(a) * out, bz + Math.sin(a) * out];
    const size = 1.35 + r() * 0.7;
    if (i) shapes.push({ geometry: tube([[bx * 0.7, y - 1.3, bz * 0.7, 0.2], [x, y, z, 0.08]], 4), color: bark, rough: 0.95 });
    shapes.push({ geometry: lump(size, 0.42, r, far ? 0 : 1).translate(x, y + 0.2, z), color: shade(LEAF, (r() - 0.4) * 0.3), rough: 1 });
    const beards = far ? 3 : 6;
    for (let k = 0; k < beards; k++) {
      const b = (k / beards) * 6.283 + r();
      const [hx, hz, len] = [x + Math.cos(b) * size * 0.8, z + Math.sin(b) * size * 0.8, 0.9 + r() * 1.9];
      shapes.push({ geometry: beard(hx, y + 0.1, hz, len, r), color: shade(MOSS, (r() - 0.6) * 0.35), rough: 1 });
    }
  }
  return c.model(...shapes);
}

/** Living trees around the board, dead ones between the pools; moss hangs from all of them. */
function forest(s: Site, c: Craft): void {
  const r = s.random;
  const near = Array.from({ length: 5 }, () => cypress(c, r));
  const far = Array.from({ length: 4 }, () => cypress(c, r, true));
  const trees: [number, number][] = [];
  const room = (x: number, z: number, d: number) => trees.every(([a, b]) => Math.hypot(a - x, b - z) > d) && (trees.push([x, z]), true);
  // the ones in front are small, so that their crowns are still in the picture
  const landmarks: [number, number, number][] = [[-9.2, -21.6, 5.5], [3, -17, 4], [25, -20.5, 4.5], [9.4, -21, 3.5]];
  strew(s, 800, [-44, 44, -38, 17], (x, z) => s.free(x, z, 3.2) && (z < -17 || Math.abs(x) > 24 + Math.max(0, z) * 0.1) && landmarks.every(([a, b, d]) => Math.hypot(a - x, b - z) > d) && room(x, z, 3.2 + Math.max(0, -z - 20) * 0.09),
    (x, z) => c.add((z < -26 || Math.abs(x) > 33 ? far : near)[Math.floor(r() * 4)], place(x, WATER, z, { rot: r() * 6.28, scale: 0.55 + smooth(17, 34, Math.max(-z, Math.abs(x) - 8)) * 0.65 + r() * 0.2 })));
  // behind the usual view: low ones, seen only when the camera turns
  strew(s, 260, [-42, 42, 26, 42], (x, z) => room(x, z, 6), (x, z) => c.add(far[Math.floor(r() * 4)], place(x, WATER, z, { rot: r() * 6.28, scale: 0.5 + smooth(24, 38, z) * 0.45 })));
  for (const [x, z, scale] of [[-20.4, 1.6, 1.35], [6.2, -14.6, 1.25], [-9.4, -14.9, 1.2], [21.8, 6.4, 1.3], [-2.6, 13.6, 1.1], [22.2, -7.4, 1.35], [11.4, 4.3, 0.85], [-19.6, 13.8, 1.1], [1.8, 17.5, 1.2]]) dead(s, c, x, z, scale);
  // a trunk that fell long ago
  c.add(c.model({ geometry: tube([[-2.6, 0.1, 0, 0.42], [0, 0.12, 0.15, 0.36], [2.4, 0.02, -0.1, 0.24], [3.6, -0.2, -0.2, 0.1]], 6), color: shade(BARK, 0.15), rough: 0.95 }, { geometry: tube([[1, 0.2, 0, 0.14], [1.5, 0.9, 0.5, 0.03]], 4), color: BARK, rough: 0.95 }), place(9.3, WATER, 4.6, { rot: 0.3 }));
  c.add(c.model({ geometry: tube([[-2.6, 0, 0, 0.4], [0.4, 0.15, 0.1, 0.32], [3, 0, -0.1, 0.16]], 6), color: shade(BARK, 0.1), rough: 0.95 }), place(-14.6, WATER, -5.4, { rot: 1.1 }));
}

/** A dead tree from the kit with moss on its branches. */
function dead(s: Site, c: Craft, x: number, z: number, scale: number): void {
  const r = s.random;
  const name = 'Halloween/tree_dead_large';
  const rot = r() * 6.28;
  s.put(name, x, z, { rot, scale });
  const p = s.kit.get(name)[0].geometry.attributes.position;
  const m = place(x, s.terrain.height(x, z), z, { rot, scale });
  const at = new THREE.Vector3();
  for (let i = 0, n = 0; i < 400 && n < 9; i++) {
    at.fromBufferAttribute(p as THREE.BufferAttribute, Math.floor(r() * p.count));
    if (at.y < 3 || Math.hypot(at.x, at.z) < 0.35) continue;
    n++;
    at.applyMatrix4(m);
    c.add(c.model({ geometry: beard(at.x, at.y + 0.1, at.z, 0.8 + r() * 1.2, r), color: shade(MOSS, (r() - 0.5) * 0.3), rough: 1 }), new THREE.Matrix4());
  }
}

function boat(c: Craft, r: () => number): THREE.BufferGeometry {
  const half = [0.06, 0.52, 0.68, 0.62, 0.42];
  const long = [-1.9, -1.1, 0, 1, 1.7];
  const pos: number[] = [];
  const quad = (a: number[], b: number[], d: number[], e: number[]) => pos.push(...a, ...b, ...d, ...a, ...d, ...e);
  for (const inner of [0, 1]) for (let i = 0; i < 4; i++) {
    const [w0, w1, z0, z1] = [half[i] - inner * 0.07 + 0.001, half[i + 1] - inner * 0.07, long[i] + inner * 0.05, long[i + 1] - inner * 0.02];
    const low = inner * 0.07;
    const rows: [number[], number[]][] = [[[-w0, 0.55, z0], [-w1, 0.55, z1]], [[-w0 * 0.6, low, z0], [-w1 * 0.6, low, z1]], [[w0 * 0.6, low, z0], [w1 * 0.6, low, z1]], [[w0, 0.55, z0], [w1, 0.55, z1]]];
    for (let k = 0; k < 3; k++) { const [[a, b], [d, e]] = [rows[k], rows[k + 1]]; if (inner) quad(a, b, e, d); else quad(a, d, e, b); }
  }
  const hull = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const wood = shade(0x8a7f64, (r() - 0.5) * 0.1);
  return c.model(
    { geometry: hull, color: wood, rough: 0.85 }, { geometry: box(0.84, 0.56, 0.07, 0, 0, 1.7), color: wood, rough: 0.85 },
    ...[-0.6, 0.5].map((z): Shape => ({ geometry: box(1.2, 0.07, 0.3, 0, 0.36, z), color: shade(WOOD, 0.1), rough: 0.8 })),
    ...[-1, 1].flatMap((side) => half.slice(1).map((w, i): Shape => ({ geometry: bar([side * half[i], 0.56, long[i]], [side * w, 0.56, long[i + 1]], 0.09, 0.08), color: shade(WOOD, 0.15), rough: 0.8 }))),
  );
}

/** A landing stage in the north that has given way in the middle, and boats nobody came back to. */
function pier(s: Site, c: Craft): void {
  const r = s.random;
  const shapes: Shape[] = [];
  for (let z = 0; z > -7.6; z -= 0.42) {
    if (z < -3.4 && z > -4.4) continue;
    const sag = z < -4.4 ? (z + 4.4) * 0.09 : 0;
    shapes.push({ geometry: box(1.9 + r() * 0.2, 0.1, 0.36).rotateY((r() - 0.5) * 0.12).translate((r() - 0.5) * 0.1, 0.42 + sag + r() * 0.03, z), color: shade(WOOD, (r() - 0.6) * 0.25), rough: 0.8 });
  }
  for (const z of [-0.4, -2.9, -5, -7.3]) for (const side of [-0.98, 0.98]) {
    shapes.push({ geometry: cylinder(0.13, 0.16, 2.6 + r() * 0.5, 6).rotateZ((r() - 0.5) * 0.16).translate(side, -1.4, z), color: shade(0x6a6552, (r() - 0.5) * 0.2), rough: 0.9 });
  }
  c.add(c.model(...shapes), place(3.4, 0, -12.2, { rot: 0.2 }));
  const hull = boat(c, r);
  c.add(hull, place(-0.4, WATER - 0.16, -17.6, { rot: 0.9, scale: 1.15, lean: 0.05 }));
  c.add(hull, place(1.4, WATER - 0.32, 12.6, { rot: -1.1, scale: 1.2, tilt: 0.22, lean: 0.3 }));
  c.add(hull, place(-19.4, WATER - 0.3, 5.2, { rot: 0.5, scale: 1.1, tilt: -0.3, lean: -0.2 }));
}

/** What the water took: a chapel, graves, coffins that came up again. */
function drowned(s: Site): void {
  const r = s.random;
  s.batch.add('Medieval/building_church_yellow', -9.2, -21.6, { rot: 0.35, scale: 6.4, y: -2.7, lean: 0.1, tilt: -0.05 });
  s.batch.add('Medieval/building_home_A_green', 25.5, -20.5, { rot: -0.5, scale: 6, y: -2.6, lean: -0.13 });
  s.batch.add('Medieval/building_destroyed', 9.4, -21, { rot: 0.4, scale: 4.6, y: -1 });
  s.put('Halloween/shrine_candles', -9.6, 20.6, { rot: Math.PI + 0.3, lean: 0.08, y: -0.15 });
  s.fire(-9.6, s.terrain.height(-9.6, 20.6) + 1, 20.6, 0.4, 'soul');
  s.put('Halloween/fence_broken', -12.2, 20.4, { rot: 0.5, scale: 0.85, lean: 0.2, y: -0.2 });
  const stones = ['Halloween/gravestone', 'Halloween/grave_A', 'Halloween/grave_B', 'Halloween/gravemarker_A', 'Halloween/gravemarker_B'];
  const taken: [number, number][] = [];
  strew(s, 260, [-24, 24, -18, 15.5], (x, z, h) => h < WATER - 0.05 && s.free(x, z, 0.9) && taken.length < 34 && taken.every(([a, b]) => Math.hypot(a - x, b - z) > 1.9), (x, z) => {
    taken.push([x, z]);
    s.batch.add(stones[Math.floor(r() * stones.length)], x, z, { rot: (r() - 0.5) * 1.1, scale: 0.8 + r() * 0.3, tilt: (r() - 0.5) * 0.55, lean: (r() - 0.5) * 0.6, y: WATER - 0.35 - r() * 0.35 });
  });
  for (const [x, z, rot, open] of [[-17.2, 2.4, 0.7, 0], [12.9, 3.6, -0.6, 1], [-3.2, 15.4, 1.3, 0], [2.6, -14.4, 2.2, 0], [21.6, 2.4, 0.4, 0], [-7.6, -2.2, 1.9, 0]]) {
    s.batch.add(open ? 'Halloween/coffin_decorated' : 'Halloween/coffin', x, z, { rot, scale: 0.72, y: WATER - 0.42, tilt: 0.12, lean: (r() - 0.5) * 0.35 });
  }
}

/** Reeds along every shore, lilies on the water, and fungus that glows in the dark. */
function plants(s: Site, c: Craft): void {
  const r = s.random;
  const reeds = Array.from({ length: 4 }, () => c.model(...Array.from({ length: 9 }, (_, i): Shape[] => {
    const a = r() * 6.28;
    const [x, z, tall] = [Math.cos(a) * r() * 0.4, Math.sin(a) * r() * 0.4, 0.9 + r() * 0.9];
    const [tx, tz] = [x + Math.cos(a) * tall * 0.3, z + Math.sin(a) * tall * 0.3];
    const blade: Shape = { geometry: tube([[x, -0.4, z, 0.055], [(x + tx) / 2 - (tx - x) * 0.15, tall * 0.6, (z + tz) / 2 - (tz - z) * 0.15, 0.045], [tx, tall, tz, 0]], 3), color: shade(0x77905a, (r() - 0.5) * 0.4), rough: 0.9 };
    return i % 4 ? [blade] : [blade, { geometry: cylinder(0.07, 0.07, 0.34, 5, tx, tall * 0.9, tz), color: 0x7a5a38, rough: 1 }];
  }).flat()));
  strew(s, 2600, [-30, 30, -24, 17], (x, z, h) => h > WATER - 0.4 && h < WATER + 0.06 && s.free(x, z, 0.5) && perlin.noise(x * 0.23, z * 0.23, 5) > -0.12, (x, z, h) => c.add(reeds[Math.floor(r() * 4)], place(x, Math.max(h, WATER - 0.2), z, { rot: r() * 6.28, scale: 0.75 + r() * 0.5 })));
  strew(s, 150, [-28, 28, -24, 17], (x, z, h) => h > WATER - 0.35 && s.free(x, z, 0.35), (x, z) => s.put(`Medieval/waterplant_${r() < 0.7 ? 'A' : 'B'}`, x, z, { rot: r() * 6.28, scale: 4 + r() * 2.5 }));

  const pad = (size: number, color: number): THREE.BufferGeometry => c.model({ geometry: slab([[0, 0], ...Array.from({ length: 8 }, (_, i): [number, number] => [Math.cos(0.35 + (i / 7) * 5.6) * size, Math.sin(0.35 + (i / 7) * 5.6) * size])], 0.03), color, rough: 0.55 });
  const lilies = [pad(0.5, 0x4f8f5c), pad(0.38, 0x5f9d58), pad(0.62, 0x3f8060)];
  const flower = c.model(...Array.from({ length: 6 }, (_, i): Shape => ({ geometry: tube([[0, 0.05, 0, 0.09], [Math.cos(i) * 0.2, 0.26, Math.sin(i) * 0.2, 0]], 3), color: 0xf0d8e4, rough: 0.6, glow: 0.35 })));
  strew(s, 1500, [-26, 26, -22, 16], (x, z, h) => h < WATER - 0.22 && perlin.noise(x * 0.2 + 9, z * 0.2, 1) > 0.12, (x, z) => {
    c.add(lilies[Math.floor(r() * 3)], place(x, WATER + 0.015 + r() * 0.02, z, { rot: r() * 6.28, scale: 0.8 + r() * 0.5 }));
    if (r() < 0.14) c.add(flower, place(x, WATER + 0.05, z, { rot: r() * 6.28, scale: 1.3 }));
  });

  // a wide hat with a shining rim and a dark top, so that it reads as a mushroom from above
  const mushroom = (x: number, z: number, tall: number, wide: number, lean: number): Shape[] => [
    { geometry: tube([[x, -0.3, z, wide * 0.24], [x + lean, tall, z, wide * 0.15]], 5), color: 0x9fbfa8, rough: 0.8, glow: 0.1 },
    { geometry: tube([[x + lean, tall - wide * 0.12, z, wide], [x + lean, tall + wide * 0.1, z, wide * 0.94]], 9), color: GLOW, glow: 1.15 },
    { geometry: tube([[x + lean, tall + wide * 0.1, z, wide * 0.93], [x + lean, tall + wide * 0.42, z, wide * 0.55], [x + lean, tall + wide * 0.56, z, wide * 0.12]], 9), color: 0x1b6f68, rough: 0.6, glow: 0.35 },
    ...[0.4, 2.3, 4.4].map((a): Shape => ({ geometry: lump(wide * 0.16, 0.5, r, 0).translate(x + lean + Math.cos(a) * wide * 0.62, tall + wide * 0.34, z + Math.sin(a) * wide * 0.62), color: 0x7ff0c8, glow: 0.7 })),
  ];
  const caps = Array.from({ length: 4 }, () => c.model(...[0, 1, 2].flatMap((i) => mushroom(Math.cos(i * 2.1) * 0.42, Math.sin(i * 2.1) * 0.42, 0.75 - i * 0.24 + r() * 0.15, 0.5 - i * 0.12 + r() * 0.06, (r() - 0.5) * 0.2))));
  const grown: [number, number][] = [];
  strew(s, 500, [-26, 26, -21, 15], (x, z, h) => h > WATER + 0.05 && s.free(x, z, 0.5) && grown.length < 17 && grown.every(([a, b]) => Math.hypot(a - x, b - z) > 5), (x, z) => { grown.push([x, z]); c.put(caps[Math.floor(r() * 4)], x, z, { rot: r() * 6.28, scale: 0.8 + r() * 0.5 }); });
  for (const [x, z, scale] of [[-17.4, -16.4, 4.2], [22.6, -11.6, 3.8], [-24.5, -9, 4.4], [25.5, 8.5, 3.6]]) c.put(caps[Math.floor(r() * 4)], x, z, { rot: r() * 6.28, scale });
  strew(s, 90, [-22, 22, -14, 14], (x, z, h) => h > WATER && s.free(x, z, 0.1), (x, z) => s.put(['Medieval/rock_single_B', 'Medieval/rock_single_C', 'Halloween/bone_A', 'Halloween/skull'][Math.floor(r() * 4)], x, z, { rot: r() * 6.28, scale: 0.5, tilt: r() * 0.4 }));
}

const SPARK = new THREE.Color(1.9, 3.2, 0.5);
const DARK = new THREE.Color(0.3, 0.9, 0.1);
function fireflies(s: Site): void {
  const homes: [number, number][] = [];
  strew(s, 400, [-24, 24, -18, 14], (_x, _z, h) => h < WATER && homes.length < 26, (x, z) => homes.push([x, z]));
  let due = 0;
  s.everyFrame((dt, _now, glow) => {
    for (due += dt * 9 * s.quality.particles; due >= 1; due--) {
      const [x, z] = homes[Math.floor(Math.random() * homes.length)];
      glow.spawn({
        x: x + (Math.random() - 0.5) * 4, y: 0.4 + Math.random() * 1.8, z: z + (Math.random() - 0.5) * 4, vx: (Math.random() - 0.5) * 0.9, vy: (Math.random() - 0.4) * 0.35, vz: (Math.random() - 0.5) * 0.9,
        life: 1.6 + Math.random() * 1.6, size: 0.26, endSize: 0.12, color: SPARK, endColor: DARK, fadeIn: 0.3,
      });
    }
  });
}
