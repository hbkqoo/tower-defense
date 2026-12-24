import * as THREE from 'three/webgpu';
import { mix, mx_noise_float, positionWorld, smoothstep, time, uv, vec3 } from 'three/tsl';
import { ROAD } from '../../sim/levels';
import type { Shape } from '../characters';
import type { Palette } from '../stage';
import { Craft, box, chain, cloth, rod, set, tube, type RGB } from './masonry';
import type { Scenery, Site } from './site';

const GOLD = { color: 0xd8a03c, rough: 0.34, metal: 0.55, glow: 0.16 };
const STONE = { color: 0x3a3048, rough: 0.55 };
const DARK = { color: 0x1d1728, rough: 0.45 };
const BONE = { color: 0xb9ab98, rough: 0.8 };
const CLOTH = { color: 0x7a1026, rough: 0.9, glow: 0.1 };
const ROCK = { color: 0x2a2338, rough: 0.95 };
const HEX: RGB = [2.6, 0.8, 6.5];
/** middle of the throne, and the hall: an island of black slabs above the void */
const SEAT = { x: 1.2, z: -15.3 };
const HALL = { west: -32, east: 32, north: -21, south: 19.5 };

const LAMPS: [number, number, number][] = [[-15.6, -3.4, 0], [20.9, 0.6, 0], [-8.6, 13.7, 0], [9.6, 13.4, 0], [-5.4, -16.2, 0], [7.8, -16.2, 0]];

const DEAD_HALL: Palette = {
  moon: [0xcfc8ff, 0xff7460], moonPower: 1.25, sky: [0x5b4c98, 0x80405c], ground: 0x1c1228, ambient: 0.9,
  night: [0x150b2c, 0x220710], horizon: [0x1f1040, 0x360916], zenith: [0x04020a, 0x0a0204],
  disc: [[2.2, 1.3, 4], [4, 0.4, 0.3]], halo: [[0.42, 0.2, 0.9], [0.8, 0.1, 0.08]],
  haze: [[0.032, 0.018, 0.07], [0.056, 0.014, 0.026]], fog: 0.8, shadow: [[0.96, 0.9, 1.18], [1.05, 0.89, 1.02]],
};

/** Low and broad, so that the usual view shows all of it; only the fan of blades reaches beyond. */
function seat(c: Craft): void {
  const { x, z } = SEAT;
  const s: Shape[] = [];
  // steps down to the road, with a carpet
  for (let i = 0; i < 3; i++) {
    const front = 2.75 - i * 0.6;
    const top = 0.36 * (i + 1);
    s.push({ geometry: set(box(9.4 - i, 0.36, front + 3), 0, top - 0.18, (front - 3) / 2), ...(i % 2 ? DARK : STONE) });
    s.push({ geometry: set(box(9.5 - i, 0.09, 0.09), 0, top, front), ...GOLD });
    s.push({ geometry: set(box(2.4, 0.05, 0.64), 0, top + 0.03, front - 0.3), ...CLOTH }, { geometry: set(box(2.4, 0.36, 0.05), 0, top - 0.17, front + 0.02), ...CLOTH });
  }
  // seat, arms, back
  s.push({ geometry: set(box(3.8, 1, 2.5), 0, 1.55, 0), ...DARK }, { geometry: set(box(2.7, 0.28, 2.2), 0, 2.1, 0.15), ...CLOTH }, { geometry: set(box(3.9, 0.14, 0.16), 0, 2, 1.25), ...GOLD });
  for (const side of [-1, 1]) {
    s.push(
      { geometry: set(box(1, 1.8, 2.9), side * 2.3, 1.98, 0), ...STONE }, { geometry: set(box(1.16, 0.18, 3.05), side * 2.3, 2.94, 0), ...GOLD },
      { geometry: set(rod(0.62, 0.42, 4.6, 6), side * 2.4, 1.08, -1.6), ...STONE }, { geometry: set(rod(0.52, 0.02, 1.7, 6), side * 2.4, 5.68, -1.6), ...GOLD }, { geometry: set(rod(0.6, 0.6, 0.2, 6), side * 2.4, 4.9, -1.6), ...GOLD },
      { geometry: set(rod(0.8, 0.4, 3.2, 6), side * 3.9, 0.7, -1.9), ...DARK }, { geometry: set(rod(0.5, 0.02, 1.4, 6), side * 3.9, 3.9, -1.9), ...GOLD },
      // horns of the skull that crowns it
      { geometry: tube([[side * 0.7, 5.2, -1], [side * 2.4, 5.5, -0.7], [side * 4.3, 4.7, -0.3], [side * 5.3, 6, -0.1]], 0.46, 0.04, 6), ...BONE },
    );
  }
  s.push({ geometry: set(box(4.2, 4.6, 0.8), 0, 3.3, -1.7), ...DARK }, { geometry: set(box(2.9, 2.5, 0.2), 0, 3.3, -1.25), ...CLOTH });
  for (const [w, h, px, py] of [[0.16, 2.5, -1.5, 3.3], [0.16, 2.5, 1.5, 3.3], [3.2, 0.16, 0, 4.55]]) s.push({ geometry: set(box(w, h, 0.28), px, py, -1.22), ...GOLD });
  // the swords of everybody who came before you
  for (let i = -8; i <= 8; i++) {
    const a = i * 0.19;
    const l = 8.2 - Math.abs(i) * 0.1;
    const back = -2.3 - Math.abs(i) * 0.05;
    s.push({ geometry: set(box(0.66, l, 0.12).translate(0, l / 2 + 1.6, 0), 0, 1.9, back, 0, 0, -a), color: i % 2 ? 0x585066 : 0x6e6580, rough: 0.35, metal: 0.5 });
    s.push({ geometry: set(new THREE.ConeGeometry(0.47, 1.4, 4).scale(1, 1, 0.2).translate(0, l + 2.25, 0), 0, 1.9, back, 0, 0, -a), ...GOLD });
  }
  c.add(s, x, 0, z);
}

/** A stone knight that leans on its sword. Faces +z; about 9 units tall. */
function guard(): Shape[] {
  const s: Shape[] = [
    { geometry: set(box(4.2, 0.9, 3.6), 0, 0.45, 0), ...DARK }, { geometry: set(box(4.3, 0.14, 3.7), 0, 0.6, 0), ...GOLD },
    { geometry: set(rod(1.7, 1.05, 4.2, 7), 0, 0.9, 0), ...STONE }, { geometry: set(rod(1.1, 1.45, 1.7, 7), 0, 5, 0), ...STONE }, { geometry: set(rod(1.45, 0.5, 0.6, 7), 0, 6.7, 0), ...STONE },
    { geometry: set(rod(0.85, 0.75, 0.9, 7), 0, 7.1, 0.1), ...STONE }, { geometry: set(rod(0.8, 0.02, 1.3, 7), 0, 7.95, -0.05, -0.12), ...STONE }, { geometry: set(box(1.05, 0.42, 0.3), 0, 7.45, 0.75), color: 0x07050b, rough: 1 },
    { geometry: set(box(0.34, 4.9, 0.12), 0, 3.4, 1.65), color: 0x6e6580, rough: 0.35, metal: 0.5 }, { geometry: set(box(1.7, 0.24, 0.3), 0, 5.8, 1.65), ...GOLD }, { geometry: set(rod(0.12, 0.12, 0.9, 6), 0, 5.9, 1.65), ...DARK },
  ];
  for (const side of [-1, 1]) s.push(
    { geometry: set(new THREE.OctahedronGeometry(0.95), side * 1.5, 6.5, 0), ...STONE },
    { geometry: tube([[side * 1.6, 6.3, 0], [side * 1.75, 5.2, 0.7], [side * 0.2, 5.9, 1.6]], 0.5, 0.36, 6), ...STONE },
    { geometry: set(new THREE.OctahedronGeometry(0.13), side * 0.24, 7.48, 0.92), color: 0x8a3cff, glow: 9 },
  );
  return s;
}

/** An iron bowl with embers on the pedestal of a lamp. */
const bowl = (): Shape[] => [
  { geometry: set(rod(0.3, 0.85, 0.5, 8), 0, 2.05, 0), color: 0x1a141f, rough: 0.5, metal: 0.4 }, { geometry: set(new THREE.TorusGeometry(0.84, 0.09, 4, 8), 0, 2.56, 0, Math.PI / 2, 0, Math.PI / 8), ...GOLD },
  { geometry: set(rod(0.72, 0.5, 0.12, 8), 0, 2.52, 0), color: 0x7a30ff, glow: 2.2 },
];

/** Gold, too much to count. */
function hoard(r: () => number, size: number): Shape[] {
  const s: Shape[] = [];
  for (let i = 0; i < 4; i++) s.push({ geometry: set(new THREE.IcosahedronGeometry(1), (r() - 0.5) * size, 0, (r() - 0.5) * size, r(), r() * 6, 0, [size * (0.5 + r() * 0.3), size * (0.2 + r() * 0.25), size * (0.5 + r() * 0.3)]), ...GOLD, color: 0xb9842c });
  for (let i = 0; i < 34; i++) {
    const a = r() * 6.28;
    const d = r() * size * 1.15;
    s.push({ geometry: set(rod(0.17, 0.17, 0.06 + (r() < 0.3 ? r() * 0.5 : 0), 6), Math.cos(a) * d, Math.max(0.03, size * 0.38 * (1 - (d / size) ** 2)), Math.sin(a) * d, (r() - 0.5) * 0.7, r(), (r() - 0.5) * 0.7), ...GOLD });
  }
  for (const color of [0xff2a50, 0x3a8cff, 0x9a40ff]) s.push({ geometry: set(new THREE.OctahedronGeometry(0.2), (r() - 0.5) * size, size * 0.36, (r() - 0.5) * size, r(), r()), color, rough: 0.2, glow: 1.2 });
  return s;
}

/** Violet mist far below the hall. */
function abyss(): THREE.Mesh {
  const m = new THREE.MeshBasicNodeMaterial();
  const p = (positionWorld as any).xz;
  const t = (time as any).mul(0.05);
  const big = (mx_noise_float as any)(vec3(p.x.mul(0.045), p.y.mul(0.06), t));
  const fine = (mx_noise_float as any)(vec3(p.x.mul(0.15).add(big), p.y.mul(0.19), t.mul(2.2)));
  const veil = big.mul(0.7).add(fine.mul(0.4)).add(0.42).clamp(0, 1);
  m.colorNode = mix(vec3(0.008, 0.004, 0.018), vec3(0.1, 0.035, 0.22), veil.mul(veil)).add(vec3(0.16, 0.07, 0.42).mul(smoothstep(0.72, 0.98, veil))) as any;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(300, 240).rotateX(-Math.PI / 2), m);
  mesh.position.y = -6.5;
  return mesh;
}

/** The hole in the world through which the dead arrive. */
function portal(): THREE.Mesh {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
  const p = (uv() as any).sub(0.5).mul(2);
  const r = p.length();
  const a = (p.x as any).atan(p.y);
  const swirl = (mx_noise_float as any)(vec3(a.sin().mul(1.6), a.cos().mul(1.6).add(r.mul(2.4)), r.mul(3).add((time as any).mul(0.9))));
  const ring = smoothstep(0.35, 0.95, r.add(swirl.mul(0.28)));
  m.colorNode = mix(vec3(0.015, 0.003, 0.05), vec3(0.5, 0.1, 1.5), ring).add(vec3(0.7, 0.3, 1.5).mul(smoothstep(0.12, 0.5, swirl)).mul(ring)) as any;
  return new THREE.Mesh(new THREE.CircleGeometry(2.65, 24), m);
}

/** Rock that hangs in the void: flat above, ragged below. */
function islet(r: () => number, size: number): Shape[] {
  const g = new THREE.ConeGeometry(size, size * 1.5, 7, 2).rotateX(Math.PI);
  const pos = g.attributes.position;
  const jag = Array.from({ length: 8 }, () => 0.75 + r() * 0.5);
  for (let i = 0; i < pos.count; i++) { const k = pos.getY(i) > size * 0.7 ? jag[i % 7] : 0.7 + r() * 0.6; pos.setX(i, pos.getX(i) * k); pos.setZ(i, pos.getZ(i) * k); }
  return [{ geometry: g.translate(0, -size * 0.75, 0), ...ROCK }];
}

function columns(s: Site, c: Craft): void {
  const r = s.random;
  const column = (x: number, z: number, scale: number, broken = false) => {
    if (broken) return stump(x, z, scale);
    s.batch.add('Dungeon/pillar', x, z, { scale, rot: r() < 0.5 ? 0 : Math.PI / 4, y: -0.1 });
    for (const h of [0.95, 3.1]) c.add({ geometry: rod(0.5, 0.5, 0.14, 8), ...GOLD }, x, h * scale, z, { scale: scale * 1.02 });
  };
  const drum = (h: number): Shape => {
    const g = rod(0.62, 0.58, h, 8);
    const pos = g.attributes.position;
    const slant = r() * 6;
    for (let i = 0; i < pos.count; i++) if (pos.getY(i) > h * 0.9) pos.setY(i, h + 0.45 * (pos.getX(i) * Math.cos(slant) + pos.getZ(i) * Math.sin(slant)) + 0.12 * Math.sin(pos.getX(i) * 9));
    return { geometry: g, ...STONE };
  };
  // broken off, with a piece of the shaft beside it
  const stump = (x: number, z: number, scale: number) => {
    const o = { rot: r() * 6, scale };
    c.add([{ geometry: set(box(1.6, 0.4, 1.6), 0, 0.2, 0), ...DARK }, { geometry: set(rod(0.68, 0.68, 0.12, 8), 0, 0.42, 0), ...GOLD }, drum(1.1 + r() * 0.9)], x, 0, z, o);
    if (z < HALL.south && s.free(x + 2.2, z, 0.8)) c.add(drum(1.5), x + 2.2, 0.5 * scale, z + (r() - 0.5), { rot: 1.2 + r(), scale: scale * 0.85, lean: Math.PI / 2 });
  };
  // the hall: tall at the back and at the sides, broken off where they would hide the road
  for (const x of [-29, -21.5, -14, 16.4, 23.4, 29.6]) column(x, -19.4, 2.5);
  for (const z of [-12.5, -5.5, 1.5]) column(-29, z, 2.5);
  for (const z of [-12.5, -5.5, 1.5]) column(28.6, z, 2.5);
  for (const [x, z] of [[-29, 15.8], [28.6, 8.5], [28.6, 15.6], [-20, 17], [20.5, 17.2], [-8, 17.6], [7, 17.4]]) column(x, z, 1.7, true);
  // and further rows on their own stumps in the void
  for (const [z, step] of [[-30, 7.6], [-41, 8.4]] as const) for (let x = -50; x <= 50; x += step) {
    if (r() < 0.22) continue;
    const px = x + (r() - 0.5) * 2;
    c.add(islet(r, 3.4), px, 0.3 - r() * 2, z);
    column(px, z, 2.5 + r() * 0.5);
  }
  for (const side of [-1, 1]) for (let z = -22; z <= 26; z += 9) for (const x of [41, 52]) {
    if (r() < 0.35) continue;
    c.add(islet(r, 3.4), side * x, -0.3 - r() * 2, z);
    column(side * x, z, 2.2 + r() * 0.5, z > 6);
  }
}

/** The broken rim of the hall, floating rubble around it and the chains that hold everything. */
function rim(s: Site, c: Craft): void {
  const r = s.random;
  const { west, east, north, south } = HALL;
  const block = (x: number, z: number) => {
    if (r() < 0.09) return;
    s.batch.add('Dungeon/floor_foundation_allsides', x + (r() - 0.5) * 0.3, z + (r() - 0.5) * 0.3, { scale: 1.12, y: -1.85 + r() * 0.25, rot: Math.round(r() * 3) * (Math.PI / 2) + (r() - 0.5) * 0.08 });
  };
  for (let x = west; x <= east; x += 2.5) { block(x, north); block(x, south); }
  for (let z = north + 2.5; z < south; z += 2.5) { block(east, z); if (Math.abs(z - 9.3) > 4.5) block(west, z); }
  // the island itself: rock below the slabs
  for (let x = west; x <= east; x += 5) c.add(islet(r, 3.6 + r() * 1.6), x, -1.4, south - 1.4);
  for (let z = -18; z < south; z += 5) for (const x of [west + 1.4, east - 1.4]) c.add(islet(r, 3.6 + r() * 1.6), x, -1.4, z);
  for (let i = 0; i < 34; i++) {
    const a = r() * Math.PI * 2;
    const d = 1.12 + r() * 0.6;
    c.add(islet(r, 0.5 + r() * r() * 2.4), Math.cos(a) * 36 * d, -3 + r() * 7, Math.sin(a) * 26 * d, { rot: r() * 6, tilt: (r() - 0.5) * 0.6 });
  }
  for (const [a, b, sag] of [
    [[-31, 0.6, -19], [-58, 17, -34], 3], [[31, 0.6, -19], [58, 17, -34], 3], [[-31, 0.6, 16], [-60, 13, 24], 3], [[31, 0.6, 16], [60, 13, 24], 3],
    [[-31.5, 0.6, -3], [-62, 15, -8], 3], [[31.5, 0.6, -3], [62, 15, -8], 3],
    [[-29, 8.6, -12.5], [-29, 8.6, -5.5], 2.6], [[-29, 8.6, -5.5], [-29, 8.6, 1.5], 2.6], [[28.6, 8.6, -12.5], [28.6, 8.6, -5.5], 2.6], [[28.6, 8.6, -5.5], [28.6, 8.6, 1.5], 2.6],
    [[-14, 8.4, -19.4], [-3.4, 6.6, -17.8], 2.4], [[16.4, 8.4, -19.4], [5.8, 6.6, -17.8], 2.4],
  ] as [RGB, RGB, number][]) c.add({ geometry: chain(a, b, sag, 0.62), color: 0x4a4256, rough: 0.4, metal: 0.5 });
}

function treasure(s: Site, c: Craft): void {
  const r = s.random;
  const heap = (x: number, z: number, size: number, n: number) => {
    const things = ['Halloween/skull', 'Halloween/bone_C', 'Halloween/ribcage', 'Halloween/bone_A', 'Dungeon/sword_shield_gold'];
    c.add(hoard(r, size * 0.62), x + (r() - 0.5), s.terrain.height(x, z), z + 0.6);
    for (let i = 0; i < n; i++) {
      const a = r() * 6.28;
      const d = Math.sqrt(r()) * size;
      const name = things[Math.min(4, Math.floor(r() * 4.4))];
      const px = x + Math.cos(a) * d;
      const pz = z + Math.sin(a) * d;
      if (!s.free(px, pz, 0.5)) continue;
      s.put(name, px, pz, { rot: r() * 6.28, scale: name.endsWith('skull') ? 0.7 + r() * 0.4 : 1, y: (1 - d / size) * 0.7 + (name.endsWith('ribcage') ? 0.3 : name.endsWith('gold') ? 0.6 : 0), tilt: (r() - 0.5) * 0.4, lean: (r() - 0.5) * 0.4 });
    }
    if (s.free(x, z, 1)) s.put(r() < 0.6 ? 'Dungeon/chest_gold' : 'Dungeon/chest', x, z, { rot: (r() - 0.5) * 1.4, scale: 1.2, y: 0.35, tilt: -0.1 });
  };
  heap(-13, -16.6, 2.2, 10);
  heap(15.6, -16.4, 2.2, 10);
  heap(24, -10, 2.4, 10);
  heap(-22.6, -8.4, 2.4, 10);
  heap(24.4, 6, 1.9, 8);
  heap(-1.4, -2.4, 1.8, 7);
}

/** 5 亡者王座 */
export const throne: Scenery = {
  palette: DEAD_HALL,
  ground: {
    road: 'marble_01', wild: 'slab_tiles', roadTint: [1.2, 1.2, 1.46], wildDark: [0.17, 0.15, 0.24], wildLight: [0.46, 0.4, 0.58],
    roadScale: 0.24, wildScale: 0.16, wet: 0.35, matt: 0.62, ragged: 0, padTint: [0.34, 0.33, 0.55],
  },
  lanterns: { prop: 'Dungeon/column', y: 2.75, scale: 1.5, color: 0x9a5cff, power: 46, kind: 'hex', flame: 1, at: LAMPS },
  gate: { color: 0x9b4dff, power: 70 },
  low: [0, 1],
  bumps: 0,
  relief(x, z) {
    const out = Math.max(x - HALL.east, HALL.west - x, z - HALL.south, HALL.north - z);
    return out <= 0 ? 0 : -20 * Math.min(1, out / 1.5);
  },
  aging: (atlas) => (atlas === 'texture' ? { saturation: 0.85, tint: 0x9187ab, moss: 0, grime: 0.7, roughness: 0.6 } : atlas === 'HalloweenBits' ? { saturation: 0.45, tint: 0xc4b9d0, moss: 0, grime: 0.4 } : { saturation: 0.3, tint: 0x5a5070, moss: 0 }),
  build(s) {
    const r = s.random;
    const c = new Craft(s);
    const { path, gate } = s.level;
    s.group.add(abyss());

    seat(c);
    c.pool(SEAT.x, 4.2, SEAT.z - 2.1, 7.5, [0.3, 0.1, 0.75], 0);
    s.batch.add('Halloween/skull', SEAT.x, SEAT.z - 0.75, { scale: 1.9, y: 4.4, tilt: 0.1 });
    for (const side of [-1, 1]) {
      c.flame(SEAT.x + side * 0.4, 5.32, SEAT.z + 0.14, 1.5, HEX);
      s.batch.add('Halloween/skull', SEAT.x + side * 2.2, SEAT.z + 1, { scale: 1.05, y: 2.95, tilt: 0.1 });
      // skulls of giants, and the stone knights
      const [x, z, rot] = side < 0 ? [-17.6, -14.8, 0.5] : [20.4, -14.2, -0.5];
      s.batch.add('Halloween/skull', x, z, { scale: 5, rot, tilt: -0.1, y: -0.5 });
      for (const eye of [-1.02, 1.02]) c.flame(x + Math.cos(rot) * eye + Math.sin(rot) * 1.75, 1.95, z - Math.sin(rot) * eye + Math.cos(rot) * 1.75, 3.2, HEX);
      c.add(guard(), side < 0 ? -8.6 : 11, 0, -17.4, { rot: side * -0.12, scale: 0.64 });
    }

    // the road: pale slabs between two golden lines
    const clear = (x: number, z: number, d: number) => d > 1.5 && Math.hypot(x - s.level.altar.x, z - s.level.altar.z) > 3.5;
    for (const side of [-1, 1]) c.kerb(side * (ROAD + 0.12), 0.2, -0.1, 0.07, GOLD, clear);

    // hundreds of candles: along the road, on the steps, around the treasure
    const candles = ['Halloween/candle', 'Halloween/candle_melted', 'Halloween/candle_thin', 'Halloween/candle_triple'];
    const tops = [0.79, 0.62, 0.79, 0.79];
    const candle = (x: number, z: number, y = 0, scale = 0.62 + r() * 0.35) => {
      const k = Math.floor(r() * 4);
      s.batch.add(candles[k], x, z, { y, scale, rot: r() * 6.28 });
      c.flame(x, y + tops[k] * scale, z, 0.95 + r() * 0.3);
    };
    for (let d = 2; d < path.length - 3; d += 1.55) for (const side of [-1, 1]) {
      const p = path.at(d + r() * 0.5);
      const o = side * (ROAD + 0.55 + r() * 0.35);
      const x = p.x - p.dz * o;
      const z = p.z + p.dx * o;
      if (r() < 0.2 || path.distanceTo(x, z) < ROAD + 0.4 || s.level.pads.some((q) => Math.hypot(q.x - x, q.z - z) < 2) || Math.hypot(x - s.level.altar.x, z - s.level.altar.z) < 5) continue;
      candle(x, z);
      if (r() < 0.45) c.pool(x, 0.05, z, 1.1, [0.2, 0.085, 0.02]);
    }
    for (let i = 0; i < 3; i++) for (const side of [-1, 1]) for (let k = 0; k < 5; k++) if (r() < 0.85) candle(SEAT.x + side * (1.6 + k * 0.68 - i * 0.1), SEAT.z + 2.5 - i * 0.6, 0.36 * (i + 1));
    c.pool(SEAT.x, 0.06, SEAT.z + 3.2, 5, [0.16, 0.06, 0.02]);
    for (const [x, z, n] of [[-11.6, -13.4, 7], [14, -12.8, 8], [-23, -5, 6], [24, -7.6, 6], [23.6, 8, 6], [-0.6, -0.6, 8], [-3, -3.4, 6], [18.4, 13.8, 7], [-17.6, 13.8, 6], [2, 15.4, 7]]) {
      for (let i = 0; i < n; i++) { const a = r() * 6.28; const d = 0.3 + r() * 1.3; if (s.free(x + Math.cos(a) * d, z + Math.sin(a) * d, 0.3)) candle(x + Math.cos(a) * d, z + Math.sin(a) * d, 0, 0.7 + r() * 0.6); }
      c.pool(x, 0.05, z, 2.6, [0.2, 0.085, 0.022]);
    }

    for (const [x, z] of LAMPS) {
      c.add(bowl(), x, 0, z);
      for (let i = 0; i < 3; i++) c.flame(x + (i - 1) * 0.26, 2.6, z + (i % 2) * 0.24 - 0.1, i === 1 ? 3.4 : 2.3, HEX);
    }

    // sarcophagi
    for (const [x, z, rot, open] of [[-23.4, -15.6, 0.1, 0], [-19.6, 2.6, 1.5, 0], [24, -15.6, 0, 1], [23.8, 1.6, 1.57, 0], [14.6, 14.8, 1.45, 0], [-13.4, 15.6, 1.62, 1], [-1.6, 15.4, 1.5, 0]]) {
      c.add([{ geometry: set(box(2.7, 0.5, 3.8), 0, 0.25, 0), ...DARK }, { geometry: set(box(2.78, 0.1, 3.88), 0, 0.36, 0), ...GOLD }], x, 0, z, { rot });
      // cold lights for the dead
      for (const [px, pz] of [[-1.7, 2.2], [1.7, 2.2], [-1.7, -2.2], [1.7, -2.2]]) {
        const cx = x + Math.cos(rot) * px + Math.sin(rot) * pz;
        const cz = z - Math.sin(rot) * px + Math.cos(rot) * pz;
        if (!s.free(cx, cz, 0.2)) continue;
        s.batch.add('Halloween/candle_melted', cx, cz, { scale: 0.9 });
        c.flame(cx, 0.56, cz, 1.3, [0.5, 1.7, 5]);
        c.pool(cx, 0.05, cz, 1.5, [0.015, 0.06, 0.2]);
      }
      s.batch.add(open ? 'Halloween/coffin_decorated' : 'Halloween/coffin', x, z, { rot, scale: 1.05, y: 0.5 });
    }
    treasure(s, c);
    columns(s, c);
    rim(s, c);

    // banners of the dead king between the columns at the back
    for (const x of [-25.2, -17.8, 19.9, 26.5]) {
      c.add([
        { geometry: set(box(7.4, 0.3, 0.3), 0, 9.2, 0), ...DARK }, { geometry: cloth(r, 3.4, 7.4, 0.25, 0.35).translate(0, 9.1, 0.1), color: 0x40146e, rough: 0.9, glow: 0.3 },
        { geometry: cloth(r, 0.5, 6.2, 0.1, 0.35).translate(0, 9.1, 0.18), ...GOLD, metal: 0 },
      ], x, 0, -19.4);
    }

    // the gate
    const door = portal();
    door.position.set(gate.x + 2.6, 2.9, gate.z);
    door.rotation.set(-0.25, 0.95, 0, 'YXZ');
    s.group.add(door);
    const frame: Shape[] = [];
    for (let i = 0; i < 11; i++) {
      const a = -0.55 + (i / 10) * (Math.PI + 1.1);
      frame.push({ geometry: set(box(1.15, 1.3, 1.2 - (i % 2) * 0.12), Math.cos(a) * 3.15, Math.sin(a) * 3.15, 0, 0, 0, a), ...(i % 2 ? STONE : DARK) }, { geometry: set(new THREE.ConeGeometry(0.3, 1.5, 4), Math.cos(a) * 4.2, Math.sin(a) * 4.2, 0, 0, 0, a - Math.PI / 2), ...GOLD });
    }
    c.add(frame, gate.x + 2.5, 2.9, gate.z, { rot: 0.95, tilt: -0.25 });

    c.finish();

    // sparks that rise from the void and from the candles
    const spark = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 6, size: 0.16, endSize: 0.04, color: new THREE.Color(1.6, 0.5, 4), alpha: 0.8, drag: 0.05, fadeIn: 0.2 };
    let due = 0;
    s.everyFrame((dt, _now, glow) => {
      for (due += dt * 16 * s.quality.particles; due >= 1; due--) {
        spark.x = (Math.random() - 0.5) * 66;
        spark.z = (Math.random() - 0.5) * 42;
        spark.y = Math.random() * 3 - 1;
        spark.vx = (Math.random() - 0.5) * 0.6;
        spark.vz = (Math.random() - 0.5) * 0.6;
        spark.vy = 0.5 + Math.random() * 0.9;
        spark.life = 4 + Math.random() * 4;
        glow.spawn(spark);
      }
    });
  },
};
