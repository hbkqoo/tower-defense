import * as THREE from 'three/webgpu';
import type { Shape } from '../characters';
import type { Palette } from '../stage';
import { Craft, box, cloth, rod, set, tube, type RGB } from './masonry';
import type { Scenery, Site } from './site';

const STONES = [0x5b6472, 0x4d5563, 0x687080, 0x565c6b];
const WOOD = { color: 0x4a3426, rough: 0.9 };
const IRON = { color: 0x23262d, rough: 0.45, metal: 0.7 };
const RED = { color: 0x8e1420, rough: 0.95 };
const EMBER: RGB = [0.42, 0.14, 0.025];
const GHOST: RGB = [0.05, 0.3, 0.5];
const LAMPS: [number, number, number][] = [[-16.8, 9.4, 0], [-12.6, -5.2, 1], [-5.6, -9.8, 2], [7.3, -4.7, 1.2], [9.6, 8.3, 0.6], [18.4, 0.8, 2.2]];

const SIEGE: Palette = {
  moon: [0xa9c6ff, 0xff7a58], moonPower: 3.3, sky: [0x5a759f, 0x74505c], ground: 0x20242c, ambient: 1,
  night: [0x0b1422, 0x1c0906], horizon: [0x1a2433, 0x34100a], zenith: [0x03060b, 0x0b0303],
  disc: [[2.4, 2.8, 3.3], [4, 0.5, 0.3]], halo: [[0.3, 0.42, 0.6], [0.8, 0.14, 0.08]],
  haze: [[0.03, 0.042, 0.062], [0.06, 0.02, 0.018]], fog: 0.6, shadow: [[0.88, 0.98, 1.14], [1.05, 0.92, 0.94]],
};

/** What is left of a round tower: a ring of masonry that ends at a different height everywhere. */
function ruin(r: () => number, radius: number, low: number, high: number): Shape[] {
  const s: Shape[] = [];
  const n = Math.round(radius * 4);
  const turn = r() * 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const h = low + (high - low) * Math.max(0, 0.5 + 0.5 * Math.sin(a + turn)) ** 1.3 * (0.75 + r() * 0.35);
    for (let y = 0; y < h; y += 0.9) {
      const top = Math.min(0.9, h - y);
      const out = radius + (r() - 0.5) * 0.12;
      s.push({ geometry: set(box((6.6 * radius) / n, top, 0.95), Math.cos(a) * out, y + top / 2, Math.sin(a) * out, 0, -a + Math.PI / 2 + (r() - 0.5) * 0.05), color: STONES[Math.floor(r() * 4)], rough: 0.9 });
    }
  }
  return s;
}

/** Cut stones that fell out of a wall. */
function rubble(r: () => number, size: number, n: number): Shape[] {
  return Array.from({ length: n }, () => {
    const a = r() * 6.28;
    const d = r() * size;
    const k = 0.35 + r() * 0.75;
    return { geometry: set(box(k * 1.3, k * 0.8, k), Math.cos(a) * d, k * 0.3 + Math.max(0, 1 - d / size) * size * 0.35 * r(), Math.sin(a) * d, (r() - 0.5) * 0.9, r() * 6, (r() - 0.5) * 0.9), color: STONES[Math.floor(r() * 4)], rough: 0.9 };
  });
}

const wheel = (x: number, y: number, z: number, radius: number, rx = 0, rz = 0): Shape[] => [
  { geometry: set(new THREE.TorusGeometry(radius, 0.13, 4, 10), x, y, z, rx, 0, rz), ...WOOD },
  ...[0, 1, 2].map((i): Shape => ({ geometry: set(box(radius * 2, 0.16, 0.1).rotateZ((i * Math.PI) / 3), x, y, z, rx, 0, rz), ...WOOD })),
];

/** A trebuchet, about 7 units tall; the arm points up and back. */
function trebuchet(): Shape[] {
  const s: Shape[] = [];
  const beam = (l: number, x: number, y: number, z: number, rx = 0, rz = 0, w = 0.34) => s.push({ geometry: set(box(w, l, w), x, y, z, rx, 0, rz), ...WOOD });
  for (const side of [-1.3, 1.3]) {
    s.push({ geometry: set(box(0.42, 0.42, 6.4), side, 0.75, 0), ...WOOD });
    beam(5, side, 2.9, 0.95, 0.42);
    beam(5, side, 2.9, -0.95, -0.42);
    s.push(...wheel(side * 1.28, 0.75, 2.4, 0.75), ...wheel(side * 1.28, 0.75, -2.4, 0.75));
  }
  for (const z of [-2.6, 0, 2.6]) s.push({ geometry: set(box(2.9, 0.34, 0.34), 0, 0.75, z), ...WOOD });
  s.push({ geometry: set(rod(0.16, 0.16, 3.4, 6), -1.7, 5, 0, 0, 0, -Math.PI / 2), ...IRON });
  s.push({ geometry: set(box(0.4, 9.4, 0.4).translate(0, 2.2, 0), 0, 5, 0, -0.72), ...WOOD }, { geometry: set(box(1.5, 1.4, 1.5), 0, 2.6, 2.1), ...WOOD }, { geometry: set(box(1.62, 0.2, 1.62), 0, 3, 2.1), ...IRON });
  return s;
}

/** A great banner that came down from the wall. */
function fallenBanner(r: () => number, w: number, l: number): Shape[] {
  const strip = (width: number, mid: number, y: number, look: Omit<Shape, 'geometry'>): Shape => {
    const g = new THREE.PlaneGeometry(width, l, 5, 12).rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const [x, z] = [pos.getX(i), pos.getZ(i)];
      const end = z > l * 0.49 ? Math.abs(mid + x) * 0.9 - 0.7 : 0;
      pos.setXYZ(i, mid + x + 0.16 * Math.sin(z * 1.4), y + 0.12 + 0.11 * Math.sin(z * 2.3 + mid + x) + 0.05 * Math.sin((mid + x) * 4), z + end);
    }
    return { geometry: g, ...look };
  };
  const gold = { color: 0x9a7434, rough: 0.7 };
  const crest = [0, 0.02].map((y, i): Shape => ({ geometry: set(new THREE.CircleGeometry(w * (0.27 - i * 0.07), 4), 0, 0.27 + y, -l * 0.08, -Math.PI / 2, 0, 0, [0.8, 1.25, 1]), ...(i ? { color: 0x24080c, rough: 0.95 } : gold) }));
  return [strip(w, 0, 0, RED), strip(0.13, -w * 0.41, 0.03, gold), strip(0.13, w * 0.41, 0.03, gold), ...crest, { geometry: set(box(w + 0.8, 0.18, 0.18), 0, 0.2, -l / 2, 0, (r() - 0.5) * 0.1), ...WOOD }];
}

/** Torn cloth on a leaning pole. */
function standard(r: () => number): Shape[] {
  const s: Shape[] = [{ geometry: rod(0.09, 0.07, 5.2, 5), ...WOOD }, { geometry: set(new THREE.ConeGeometry(0.16, 0.5, 4), 0, 5.4, 0), ...IRON }];
  return [...s, { geometry: cloth(r, 1.9, 2.7, 0.55, 0.3).translate(0.95, 4.95, 0), ...RED }];
}

/** A stone hit here: scorched floor with cracks that still glow. */
function crater(r: () => number, size: number): Shape[] {
  const s: Shape[] = [{ geometry: set(new THREE.CircleGeometry(size, 9), 0, 0.08, 0, -Math.PI / 2, 0, r()), color: 0x0c0c0f, rough: 1 }];
  for (let i = 0; i < 5; i++) {
    let a = (i / 5) * 6.28 + r() * 0.9;
    let [x, z] = [Math.cos(a) * size * 0.3, Math.sin(a) * size * 0.3];
    for (let k = 0; k < 4; k++) {
      const l = size * (0.12 + r() * 0.14);
      a += (r() - 0.5) * 1.5;
      s.push({ geometry: set(box(l * 1.15, 0.02, 0.085 - k * 0.018), x + Math.cos(a) * l * 0.5, 0.09, z + Math.sin(a) * l * 0.5, 0, -a), color: 0xe0420c, glow: 0.9 - k * 0.2 });
      x += Math.cos(a) * l;
      z += Math.sin(a) * l;
    }
    const b = r() * 6.28;
    const k = 0.4 + r() * 0.7;
    s.push({ geometry: set(box(k * 1.3, k * 0.5, k * 0.9), Math.cos(b) * size * 0.95, 0.12, Math.sin(b) * size * 0.95, r() * 0.6, r() * 6, 0.4), color: STONES[i % 4], rough: 0.9 });
  }
  return s;
}

const brazier = (): Shape[] => {
  const s: Shape[] = [{ geometry: set(rod(0.34, 0.78, 0.7, 7), 0, 1.35, 0), ...IRON }, { geometry: set(new THREE.TorusGeometry(0.79, 0.08, 4, 7), 0, 2.05, 0, Math.PI / 2), ...IRON }, { geometry: set(rod(0.6, 0.66, 0.1, 7), 0, 1.98, 0), color: 0xff8a2a, glow: 0.7 }];
  for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.28; s.push({ geometry: set(box(0.11, 2.1, 0.11), Math.cos(a) * 0.62, 1, Math.sin(a) * 0.62, Math.sin(a) * 0.24, 0, -Math.cos(a) * 0.24), ...IRON }); }
  return s;
};

/** The gate of the dead: one tower stands, the other one is a stump, and the arch between them ends in the air. */
function gatehouse(s: Site, c: Craft): void {
  const r = s.random;
  const { x, z } = s.level.gate;
  s.batch.add('Medieval/building_tower_base_blue', x + 1, z - 5.7, { scale: 5, rot: Math.PI / 2 });
  c.add(ruin(r, 2.3, 0.7, 2.6), x + 1, 0, z + 5.8);
  c.add(rubble(r, 2.6, 11), x + 2.6, 0, z + 6.4);
  const arch: Shape[] = [];
  for (let i = 0; i < 5; i++) {
    const a = Math.PI - i * 0.27;
    arch.push({ geometry: set(box(1.25, 1.05, 2.6), 0, 3 + Math.sin(a) * 3.4, Math.cos(a) * 3.4, -a, 0, 0), color: STONES[i % 4], rough: 0.9 });
  }
  c.add(arch, x + 1.1, 0, z);
  // the portcullis: torn open in the middle, one half on the ground
  const bars: Shape[] = [];
  for (let i = 0; i < 9; i++) {
    const o = -2.8 + i * 0.7;
    const h = i < 3 ? 4.6 : i > 6 ? 2.6 : 0;
    if (h) bars.push({ geometry: set(box(0.16, h, 0.16), 0, h / 2, o, 0, 0, i > 6 ? 0.2 : 0), ...IRON });
    bars.push({ geometry: set(box(3.4, 0.14, 0.14), 4.4, 0.14, o * 0.75 - 4.4, 0, 0.25), ...IRON });
  }
  for (const y of [1, 2.2, 3.4]) bars.push({ geometry: set(box(0.14, 0.14, 1.9), 0, y, -2.1), ...IRON }, { geometry: set(box(0.14, 0.14, 5), 3.2 + y * 0.9, 0.2, -4.4, 0, 0.25), ...IRON });
  c.add(bars, x + 0.8, 0, z);
  c.pool(x - 0.4, 2.4, z + 0.4, 4.2, GHOST, 0.9);
  c.pool(x + 2.5, 0.06, z, 5, [0.03, 0.17, 0.28]);
  s.fire(x + 1.4, 0.3, z - 2.6, 0.9, 'cold');
  s.fire(x + 1.4, 0.3, z + 2.8, 0.9, 'cold');
}

function walls(s: Site, c: Craft): void {
  const r = s.random;
  const wall = (x: number, z: number, rot: number) => s.batch.add('Medieval/wall_straight', x, z, { scale: 4.6, rot, y: -0.1 });
  // the north side, with a breach
  for (const x of [-27.6, -18.6, 1.6, 10.8, 20]) wall(x, -16.8, 0);
  s.batch.add('Medieval/building_tower_base_blue', -14, -16.6, { scale: 5, rot: 0.2 });
  c.add(ruin(r, 2.7, 2.6, 6.4), -4.4, 0, -16.6);
  for (const [x, z, size, n] of [[-9.2, -15.2, 3.4, 26], [-8, -18.6, 4, 22], [-3, -13.6, 2, 9]]) c.add(rubble(r, size, n), x, 0, z);
  c.add(ruin(r, 3.6, 4, 9.5), 27, 0, -15);
  // west and east
  for (const z of [-13, -5.6]) wall(-28.6, z, Math.PI / 2);
  for (const z of [-7, 2.2]) wall(27.6, z, -Math.PI / 2);
  c.add(ruin(r, 2.6, 0.8, 3), 27, 0, 10.4);
  c.add(rubble(r, 3.4, 20), 25.6, 0, 8.4);
  // the south side was shot to pieces: that is where we look over it
  for (let x = -30; x < 32; x += 1.25) {
    const h = 0.5 + r() * r() * 1.8;
    if (r() < 0.2) continue;
    c.add({ geometry: box(1.2, h, 1.3), color: STONES[Math.floor(r() * 4)], rough: 0.9 }, x, h / 2 - 0.05, 18.2 + (r() - 0.5) * 0.3, { rot: (r() - 0.5) * 0.1 });
  }
  for (const x of [-24, -5, 25]) c.add(rubble(r, 2.2, 7), x, 0, 17.4);
  // red cloth on the walls
  for (const [name, x, y, lean] of [['banner_patternA_red', -20.6, 0.1, 0], ['banner_triple_red', 2.2, 0.1, 0.02], ['banner_shield_red', 10.6, 0, -0.03], ['banner_red', 17.6, -0.5, 0.12], ['banner_patternC_red', 22.4, 0.1, 0], ['banner_red', -25, 0.1, 0]] as [string, number, number, number][]) {
    s.batch.add(`Dungeon/${name}`, x, -14.75, { scale: 1.35, y, lean });
  }
  // ladders of the attackers
  for (const [x, lean] of [[-1.9, 0.07], [6.2, -0.05], [14.4, 0.1]]) s.batch.add('Medieval/ladder', x, -12.7, { scale: 8, tilt: -0.36, lean });
}

/** The city behind the walls: roofs, the keep and the glow of the fires. */
function beyond(s: Site, c: Craft): void {
  const r = s.random;
  s.batch.add('Medieval/building_castle_red', 7, -41, { scale: 9, rot: 0.3, y: -1 });
  for (const [name, x, z, scale, rot] of [
    ['building_barracks_red', -15, -35, 7, 0.2], ['building_tower_A_red', -29, -29, 6.5, 0.5], ['building_tower_B_red', 25, -31, 6.5, -0.4], ['building_home_B_yellow', -4, -29, 7, 0.4], ['building_home_A_yellow', 15, -28, 7, -0.6],
    ['building_destroyed', -22, -27, 6, 1], ['building_church_yellow', 35, -24, 8, -0.7], ['building_home_B_yellow', 38, -8, 7, -1.4], ['building_destroyed', 37, 4, 6, 2], ['building_home_A_yellow', -39, -14, 7, 1.2], ['building_destroyed', -38, -1, 6, 0.3], ['building_scaffolding', -39, 11, 6, 1.4], ['building_destroyed', 38, 16, 5, 0.6],
  ] as [string, number, number, number, number][]) s.batch.add(`Medieval/${name}`, x, z, { scale, rot, y: s.terrain.height(x, z) - 0.2 });
  for (const [x, y, z, size] of [[-14, 3, -30, 9], [8, 4, -34, 12], [28, 3, -27, 8], [-32, 3, -25, 7]]) c.pool(x, y, z, size, [0.22, 0.06, 0.012], 0);
  for (const [x, z] of [[-22, -26], [-4, -26], [-13, -30], [25, -27], [36, 2], [-37, -3], [16, -26]]) { s.fire(x, 1.5, z, 1.6); }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + r() * 0.2;
    if (Math.sin(a) > 0.35) continue;
    s.put(`Medieval/mountain_${'ABC'[i % 3]}`, Math.cos(a) * 66, Math.sin(a) * 56, { rot: r() * 6.28, scale: 9 + r() * 7, y: -3 });
  }
}

/** 4 傾頹城堡 */
export const castle: Scenery = {
  palette: SIEGE,
  ground: {
    road: 'large_grey_tiles', wild: 'large_floor_tiles_02', roadTint: [1.02, 1.13, 1.32], wildDark: [0.12, 0.148, 0.2], wildLight: [0.23, 0.275, 0.36],
    roadScale: 0.19, wildScale: 0.15, wet: 0.8, ragged: 0.25, padTint: [0.44, 0.5, 0.64],
  },
  lanterns: { prop: 'Dungeon/torch', y: 0.72, scale: 3, color: 0xffb566, power: 32, kind: 'fire', flame: 0.75, at: LAMPS },
  gate: { color: 0x46c4ff, power: 48 },
  low: [1],
  bumps: 0.3,
  aging: (atlas) => (atlas === 'texture' ? { saturation: 0.72, tint: 0x9aa4b8, moss: 0.1 } : atlas === 'hexagons_medieval' ? { saturation: 0.5, tint: 0x767f90, moss: 0.1 } : { saturation: 0.6, tint: 0xa6abb8, moss: 0 }),
  build(s) {
    const r = s.random;
    const c = new Craft(s);
    const at = (shapes: Shape | Shape[], x: number, z: number, rot = 0, scale = 1) => c.add(shapes, x, s.terrain.height(x, z), z, { rot, scale });
    const blaze = (x: number, z: number, size: number, y = 0.3) => { s.fire(x, y + s.terrain.height(x, z), z, size); c.pool(x, 0.07 + s.terrain.height(x, z), z, size * 3.4, EMBER); };
    walls(s, c);
    gatehouse(s, c);
    beyond(s, c);
    for (const [x, z, rot] of LAMPS) at(brazier(), x, z, rot);

    // what the attackers left behind
    at(trebuchet(), -19.4, -8.6, 0.7, 1.05);
    blaze(-18.6, -7, 1.1);
    blaze(-20.6, -10.2, 0.8, 1.2);
    c.add(trebuchet(), 3.4, 1.35, 12.4, { rot: 1.9, lean: Math.PI / 2 - 0.12 });
    blaze(1.4, 13.2, 1);
    blaze(5.4, 11.6, 0.7);
    at(fallenBanner(r, 3, 6.4), 14.6, 12.2, 1.1);
    at(fallenBanner(r, 2.4, 4.6), -17.8, -4.6, -0.5);
    for (const [x, z, size] of [[-2.8, 7.8, 1.5], [21.6, 7.6, 1.4], [-17.6, 1.2, 1.3], [10.8, -11.4, 1.5], [-8, 13.4, 1.3]]) { at(crater(r, size), x, z); c.pool(x, 0.08, z, size * 2.2, [0.2, 0.05, 0.008]); }
    for (const [name, x, z, scale] of [['projectile_catapult', -2.8, 7.8, 5], ['rock_single_C', 21.6, 7.6, 5], ['projectile_catapult', 10.8, -11.4, 5], ['rock_single_D', -8, 13.4, 5]] as [string, number, number, number][]) s.put(`Medieval/${name}`, x, z, { scale, rot: r() * 6, y: name[0] === 'p' ? 0.5 : 0 });
    for (const [x, z, rot] of [[-12.6, -11.6, 0.3], [23, -10.4, 2.6], [-21.4, 14.2, 0.2], [20.8, 11, 0.4]]) c.add(standard(r), x, 0, z, { rot, lean: (r() - 0.5) * 0.3, tilt: (r() - 0.5) * 0.3 });

    for (const [name, x, z, rot, scale] of [
      ['Dungeon/crates_stacked', 21.8, -3.4, 0.4, 1], ['Dungeon/box_stacked', 22.4, 4.2, -0.5, 0.8], ['Dungeon/barrel_small_stack', -17.8, -13, 0.2, 1.1], ['Dungeon/barrel_large', 20.4, -9.8, 0, 0.9], ['Dungeon/barrel_large', 22, -8.6, 1, 0.9], ['Dungeon/barrel_small', -5.4, 11.2, 0, 1],
      ['Dungeon/box_large', -6.6, 10.6, 0.5, 0.85], ['Dungeon/crates_stacked', 9.6, 14.6, 1, 0.9], ['Dungeon/table_medium_broken', -14.6, -9.8, 0.3, 1], ['Dungeon/keg', -21.6, -13, 0.7, 1],
      ['Medieval/tent', -15.4, 14, 0.3, 5.5], ['Medieval/tent', 19.6, 14.4, -0.3, 5.5], ['Medieval/wheelbarrow', -3, 14, 2, 5], ['Medieval/weaponrack', 22.8, 0.8, -1.2, 6], ['Medieval/weaponrack', -20.8, 14.2, 0.5, 6], ['Medieval/resource_lumber', -11.4, 15, 0.2, 5], ['Medieval/bucket_arrows', 21.4, -0.6, 0, 5], ['Medieval/ladder', -13, 12.6, 1.2, 8],
      ['Medieval/target', 23.2, -13.2, -0.4, 6], ['Dungeon/rubble_half', -24.2, -9.6, 1.2, 0.9], ['Dungeon/floor_tile_big_grate', -14.8, 11.8, 0, 0.55],
    ] as [string, number, number, number, number][]) s.put(name, x, z, { rot, scale, ...(name === 'Medieval/ladder' ? { tilt: -1.5, y: 0.2 } : name.includes('grate') ? { y: -0.02 } : {}) });

    // cracked slabs, stones, arrows, blades and shields wherever there is room
    const strew = (n: number, margin: number, put: (x: number, z: number) => void) => { for (let i = 0; i < n; i++) { const x = (r() - 0.5) * 50; const z = -13.5 + r() * 30; if (s.free(x, z, margin)) put(x, z); } };
    strew(18, 0.9, (x, z) => s.put(`Dungeon/floor_tile_small_broken_${r() < 0.5 ? 'A' : 'B'}`, x, z, { rot: Math.round(r() * 4) * (Math.PI / 2) + (r() - 0.5) * 0.3, scale: 0.8 + r() * 0.3, tilt: (r() - 0.5) * 0.1, lean: (r() - 0.5) * 0.1, y: 0.02 }));
    strew(50, 0.5, (x, z) => s.put(`Medieval/rock_single_${'ABD'[Math.floor(r() * 3)]}`, x, z, { rot: r() * 6, scale: 1.5 + r() * 2.6, y: -0.02 }));
    strew(26, 0.6, (x, z) => at(rubble(r, 0.7, 2), x, z));
    for (let k = 0; k < 13; k++) {
      const cx = (r() - 0.5) * 46;
      const cz = -12 + r() * 28;
      const lean = (r() - 0.5) * 0.7;
      for (let i = 0; i < 7; i++) {
        const x = cx + (r() - 0.5) * 3.4;
        const z = cz + (r() - 0.5) * 3;
        if (s.free(x, z, 0)) s.put('Skeletons/Skeleton_Arrow', x, z, { scale: 1.8, y: 0.55, tilt: 0.35 + r() * 0.2, lean, rot: 0.4 });
      }
    }
    strew(26, 0.2, (x, z) => s.put(r() < 0.6 ? 'Adventures/sword_1handed' : 'Adventures/sword_2handed', x, z, { rot: r() * 6, scale: 1.1, y: 1.25, tilt: Math.PI + (r() - 0.5) * 0.6, lean: (r() - 0.5) * 0.5 }));
    strew(26, 0.7, (x, z) => s.put(['Adventures/shield_round_color', 'Adventures/shield_square_color', 'Adventures/shield_spikes_color', 'Skeletons/Skeleton_Shield_Large_A'][Math.floor(r() * 4)], x, z, { rot: r() * 6, scale: 1.15, y: 0.16, tilt: -Math.PI / 2 + (r() - 0.5) * 0.4 }));
    strew(16, 0.1, (x, z) => s.put(r() < 0.6 ? 'Halloween/bone_C' : 'Halloween/ribcage', x, z, { rot: r() * 6, scale: 0.8, y: 0.12 }));
    for (const [x, z, size] of [[21.6, -4.8, 0.7], [10.4, 13.6, 0.7], [-9.4, -14.4, 1.2], [-6.6, -15.6, 0.9], [23.6, 6, 0.6], [-23, -12.4, 0.8]]) blaze(x, z, size, 0.5);
    // pale border stones, many of them missing
    for (const side of [-1, 1]) c.kerb(side * 1.84, 0.34, -0.1, 0.09, { color: 0x9fadc2, rough: 0.85 }, (x, z, d) => d > 1 && r() < 0.8 && Math.hypot(x - s.level.altar.x, z - s.level.altar.z) > 3.6);
    // torches on the north wall
    for (const x of [-22.8, -16.8, -1, 5.6, 8, 13.4, 19.9]) {
      s.batch.add('Dungeon/torch_mounted', x, -14.7, { scale: 1.5, y: 3.2 });
      c.flame(x, 3.85, -14.4, 2.4);
      c.pool(x, 3.6, -14.62, 3, [0.34, 0.13, 0.028], 0);
    }
    c.add({ geometry: tube([[-3, 0.1, 9.4], [-1, 0.25, 10], [1, 0.1, 9], [3, 0.12, 9.6]], 0.09, 0.09, 5), color: 0x6a5a44, rough: 1 });
    c.finish();

    // ash falls, embers rise, smoke drifts over the walls
    const ash = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 9, size: 0.12, endSize: 0.1, color: new THREE.Color(0.42, 0.5, 0.62), alpha: 0.75, fadeIn: 0.1 };
    const ember = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 4, size: 0.15, endSize: 0.03, color: new THREE.Color(5, 1.5, 0.2), drag: 0.15 };
    const smoke = { x: 0, y: 0, z: 0, vx: 0.9, vy: 1.3, vz: 0.3, life: 7, size: 2.2, endSize: 8, color: new THREE.Color(0.03, 0.028, 0.03), alpha: 0.24, fadeIn: 0.25 };
    const hot = s.fires.filter((f) => f.kind === 'fire');
    let [ashes, embers, puffs] = [0, 0, 0];
    s.everyFrame((dt, _now, glow, dark) => {
      const k = dt * s.quality.particles;
      for (ashes += k * 34; ashes >= 1; ashes--) {
        Object.assign(ash, { x: (Math.random() - 0.55) * 64, y: 11 + Math.random() * 3, z: (Math.random() - 0.5) * 44, vx: 0.5 + Math.random() * 0.7, vy: -0.9 - Math.random() * 0.8, vz: (Math.random() - 0.5) * 0.6 });
        glow.spawn(ash);
      }
      for (embers += k * 16; embers >= 1; embers--) {
        const f = hot[Math.floor(Math.random() * hot.length)];
        Object.assign(ember, { x: f.x + (Math.random() - 0.5) * f.size, y: f.y + 0.5, z: f.z, vx: 0.4 + Math.random(), vy: 1.2 + Math.random() * 2, vz: (Math.random() - 0.5) * 0.9 });
        glow.spawn(ember);
      }
      for (puffs += k * 5; puffs >= 1; puffs--) {
        const f = hot[Math.floor(Math.random() * hot.length)];
        if (f.size < 1) continue;
        Object.assign(smoke, { x: f.x, y: f.y + 1.6, z: f.z });
        dark.spawn(smoke);
      }
    });
  },
};
