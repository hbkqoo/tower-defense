import * as THREE from 'three/webgpu';
import { attribute, cos, float, fract, mix, positionGeometry, sin, uniform, vec3 } from 'three/tsl';
import { ROAD } from '../../sim/levels';
import type { Shape } from '../characters';
import { agedMaterial } from '../kit';
import type { Palette } from '../stage';
import { Craft, bar, box, cylinder, lump, place, shade, smooth, strew, tube } from './carpentry';
import type { Scenery, Site } from './site';
import { water } from './water';

const HARVEST: Palette = {
  moon: [0xffd3a0, 0xff5a3c], moonPower: 3.6, sky: [0x7e76a8, 0x7a4254], ground: 0x6a462e, ambient: 1.85,
  night: [0x0e0908, 0x160507], horizon: [0x2c1a12, 0x2a0709], zenith: [0x0b0609, 0x0a0204],
  disc: [[4.2, 2.6, 1.1], [4, 0.5, 0.3]], halo: [[0.9, 0.42, 0.13], [0.8, 0.12, 0.08]],
  haze: [[0.05, 0.029, 0.016], [0.056, 0.018, 0.016]], fog: 0.75, shadow: [[1.08, 0.97, 0.92], [1.06, 0.91, 0.94]],
};
const PROPS = { saturation: 0.62, tint: 0xfff0dc, moss: 0.1, grime: 0.5 };

const STRAW = 0xe6c468;
const TIMBER = 0x6b4a34;
const RUST = 0xb04638;
const CREAM = 0xe6d6b4;
const CANDLE = 0xffa038;
/** what comes through the barn */
const VIOLET = 0xa04cff;

/** Harvested in rows: x0, x1, z0, z1. */
const FIELDS = [[-23, -12.2, 5.6, 16.6], [10.6, 26, 12.2, 18.8], [-14, 6, 22, 31]] as const;
const ROW = 2.2;
const CORN = [22.4, 33, -5.6, 2.6] as const;
const POND = { x: -27.4, z: -11, wide: 4.6, deep: 3.3, level: -0.42 };

/** 3 南瓜荒村: the village on the night of the harvest feast, from which nobody woke. */
export const village: Scenery = {
  palette: HARVEST,
  ground: { road: 'brown_mud', wild: 'forest_leaves_04', roadTint: [3.4, 2.95, 2.25], wildDark: [0.3, 0.24, 0.2], wildLight: [0.55, 0.42, 0.3], roadScale: 0.16, wet: 0.4, padTint: [2.3, 2.6, 3.1] },
  lanterns: {
    prop: 'Dungeon/barrel_small', y: 3, scale: 1, color: 0xffb566, power: 28, kind: 'fire', flame: 0,
    at: [[-19, 3.2, 0.25], [-11.6, -12, 0.15], [-9.4, 1, 0.5], [-3, 11.6, -0.2], [3.8, -1.6, -0.3], [12.6, 10.4, 0.1]],
  },
  gate: { color: VIOLET, power: 95 },
  low: [1],
  relief(x, z) {
    let h = 0;
    for (const [x0, x1, z0, z1] of FIELDS) h += 0.2 * Math.cos(((z - z0) / ROW) * 6.283 + 3.14) * smooth(0, 1.2, Math.min(x - x0, x1 - x, z - z0, z1 - z));
    const d = Math.hypot((x - POND.x) / POND.wide, (z - POND.z) / POND.deep);
    return h + 0.4 * smooth(1.7, 1.25, d) - 1.9 * smooth(1.2, 0.6, d);
  },
  aging: (atlas) => (atlas === 'HalloweenBits' ? { saturation: 1, tint: 0xdcb8a0, moss: 0.05 } : atlas === 'hexagons_medieval' ? PROPS : { saturation: 0.6, tint: 0xb89a80, moss: 0.05 }),
  build(s) {
    const c = new Craft(s);
    barn(s, c);
    houses(s, c);
    windmill(s, 11, -15.4, 6.5, 0.12);
    square(s, c);
    kerb(s, c);
    fields(s, c);
    lamps(c);
    trees(s, c);
    fences(s, c);
    // the moon stands so that the usual view finds it in the pond
    water(s, {
      level: POND.level, deep: [0.016, 0.01, 0.012], shallow: [0.05, 0.034, 0.02], weed: [0.3, 0.1, 0.02], weedy: 0.24, sky: 0.07,
      moon: new THREE.Vector3(-0.398, 0.586, -0.703).normalize(), moonSize: 0.022, moonGlow: [1.5, 0.95, 0.42], swell: 0.02, rough: 1,
    }, { x0: -36, x1: -19, z0: -18, z1: -4 });
    c.finish();
    leaves(s);
  },
};

// ---- buildings ---------------------------------------------------------------
/** Ground under a building: its lowest corner, so that nothing floats. */
const seat = (s: Site, x: number, z: number, half: number): number => Math.min(...[-1, 1].flatMap((i) => [-1, 1].map((j) => s.terrain.height(x + i * half, z + j * half))));

interface Pane { at: THREE.Vector3; pos: number[] }
/** The window panes of a building: they have a corner of the texture for themselves. */
function panes(s: Site, name: string): Pane[] {
  const list: Pane[] = [];
  const { geometry } = s.kit.merged(name);
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const { position: p, uv } = g.attributes;
  const [a, b, d, n, mid] = Array.from({ length: 5 }, () => new THREE.Vector3());
  for (let i = 0; i < p.count; i += 3) {
    if ([0, 1, 2].some((k) => uv.getX(i + k) < 0.794 || uv.getX(i + k) > 0.839 || uv.getY(i + k) < 0.29 || uv.getY(i + k) > 0.452)) continue;
    const corners = [a, b, d].map((v, k) => v.fromBufferAttribute(p as THREE.BufferAttribute, i + k));
    n.subVectors(b, a).cross(mid.subVectors(d, a)).normalize().multiplyScalar(0.012);
    mid.copy(a).add(b).add(d).divideScalar(3);
    let pane = list.find((q) => q.at.distanceTo(mid) < 0.1);
    if (!pane) list.push((pane = { at: mid.clone(), pos: [] }));
    for (const v of corners) pane.pos.push(v.x + n.x, v.y + n.y, v.z + n.z);
  }
  return list;
}

function houses(s: Site, c: Craft): void {
  const r = s.random;
  const known = new Map<string, Pane[]>();
  const build = (name: string, x: number, z: number, scale: number, rot: number, lit: number): void => {
    const y = seat(s, x, z, scale * 0.42) - 0.1;
    s.batch.add(`Medieval/${name}`, x, z, { y, scale, rot });
    let list = known.get(name);
    if (!list) known.set(name, (list = panes(s, `Medieval/${name}`)));
    for (const { pos } of list) {
      if (r() > lit) continue;
      const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      c.add(c.model({ geometry, color: shade(CANDLE, (r() - 0.5) * 0.2), glow: 1.5 }), place(x, y, z, { rot, scale }));
    }
  };
  build('building_church_yellow', -4.2, -18.8, 5.9, 0.12, 0.8);
  const homes: [string, number, number, number, number, number][] = [
    ['building_home_B_yellow', -19.8, -14.6, 4.7, 0.35, 0.7], ['building_home_A_yellow', -12.6, -16.8, 5, -0.2, 0.75], ['building_home_B_green', 3.6, -17.4, 4.7, -0.12, 0.5],
    ['building_home_A_yellow', 18.6, -17.4, 5, -0.25, 0.9], ['building_home_B_yellow', 26.6, -16.5, 4.8, -0.5, 0.6], ['building_home_A_green', -27.5, -19.5, 5, 0.6, 0.4],
    ['building_home_A_green', -16.5, -24.5, 4.8, 0.1, 0.5], ['building_home_B_yellow', 7.5, -25, 4.8, 0.2, 0.5], ['building_home_A_yellow', 16.5, -25.5, 4.8, -0.3, 0.6], ['building_home_B_green', -9.6, -26.5, 4.8, -0.2, 0.4],
    ['building_home_A_yellow', 33.5, -10, 5, -1.1, 0.7], ['building_home_B_green', 34, 4.5, 4.8, -1.5, 0.5], ['building_home_A_yellow', -36, -4.5, 5, 1.4, 0.6],
    // seen when the camera has turned
    ['building_home_A_yellow', -20, 28.5, 4.8, 2.9, 0.7], ['building_home_B_yellow', 12, 29.5, 4.6, 3.3, 0.6], ['building_home_A_green', 25, 28, 4.8, 3.6, 0.6], ['building_home_B_green', -31, 18, 4.6, 2.3, 0.5],
  ];
  for (const [name, x, z, scale, rot, lit] of homes) build(name, x, z, scale, rot, lit);
  for (const [x, z, rot] of [[-8.6, -14.6, 0.2], [-7.4, -15.6, -0.1], [-0.6, -14.6, -0.2], [0.4, -15.8, 0.1], [-8.8, -17, 0]]) s.put('Halloween/gravestone', x, z, { rot, scale: 0.85, lean: (r() - 0.5) * 0.3 });
}

/** Its sails are an object of their own: they are the one thing in the village that still moves. */
function windmill(s: Site, x: number, z: number, scale: number, rot: number): void {
  const name = 'Medieval/building_windmill_yellow';
  const y = seat(s, x, z, scale * 0.36) - 0.1;
  s.batch.add(name, x, z, { y, rot, scale, without: '_fan_yellow' });
  const { geometry, atlas, origin } = s.kit.get(name).find((p) => p.name.endsWith('_fan_yellow'))!;
  const sails = new THREE.Mesh(geometry.clone().translate(-origin.x, -origin.y, -origin.z), agedMaterial(s.kit.map(atlas), PROPS));
  sails.castShadow = sails.receiveShadow = true;
  sails.name = 'sails';
  sails.position.copy(origin);
  const holder = new THREE.Group().add(sails);
  holder.applyMatrix4(place(x, y, z, { rot, scale }));
  s.group.add(holder);
  s.everyFrame((dt, now) => { sails.rotation.z -= dt * (0.55 + 0.25 * Math.sin(now * 0.37)); });
}

/** The gate: a barn that nobody opened. Built facing +z, the ground at 0. */
function barn(s: Site, c: Craft): void {
  const r = s.random;
  const { x, z, yaw } = s.level.gate;
  const shapes: Shape[] = [];
  const red = () => shade(RUST, (r() - 0.5) * 0.22);
  const add = (geometry: THREE.BufferGeometry, color: number, glow = 0) => shapes.push({ geometry, color, rough: 0.9, glow });
  const [front, back, wide, tall] = [3.1, -3.9, 3.1, 3.4];
  const boards = (n: number, put: (k: number, w: number) => THREE.BufferGeometry, from: number, to: number) => { // upright boards of slightly different reds
    const w = (to - from) / n;
    for (let k = 0; k < n; k++) add(put(from + w * (k + 0.5), w - 0.03), red());
  };
  for (const side of [-1, 1]) {
    boards(12, (k, w) => box(0.2, tall + 0.5, w, side * (wide + r() * 0.05), -0.5, k), back, front);
    boards(3, (k, w) => box(w, tall + 0.5, 0.2, side * k, -0.5, front + r() * 0.05), 1.75, wide);
    for (const wz of [-2.6, 0.9]) {
      add(box(0.26, 1.1, 1.1, side * wide, 1.35, wz), CREAM);
      add(box(0.3, 0.8, 0.8, side * wide, 1.5, wz), VIOLET, 1.3);
      add(box(0.36, 0.8, 0.09, side * wide, 1.5, wz), CREAM);
      add(box(0.36, 0.09, 0.8, side * wide, 1.86, wz), CREAM);
    }
    for (const at of [front, back]) add(box(0.34, tall + 0.6, 0.34, side * wide, -0.5, at), CREAM);
    // the door: thrown wide open
    const leaf = [box(1.7, 3, 0.1, 0.85, 0.05, 0), ...[0.1, 2.88].map((y) => box(1.7, 0.2, 0.16, 0.85, y, 0)), ...[0.1, 1.6].map((dx) => box(0.2, 3, 0.16, dx, 0.05, 0)), bar([0.15, 0.2, 0], [1.6, 2.9, 0], 0.17, 0.15), bar([1.6, 0.2, 0], [0.15, 2.9, 0], 0.17, 0.15)];
    leaf.forEach((g, i) => add(g.applyMatrix4(place(side * 1.8, 0, front + 0.12, { rot: side > 0 ? -1.05 : Math.PI + 1.05 })), i ? CREAM : red()));
    add(box(0.24, 3.3, 0.3, side * 1.78, 0, front), CREAM);
  }
  boards(8, (k, w) => box(w, tall + 0.5, 0.2, k, -0.5, back), -wide, wide);
  add(box(3.8, 0.32, 0.34, 0, 3.1, front), CREAM);
  const outline = [[-wide, tall], [wide, tall], [2.35, 5.15], [0, 6.3], [-2.35, 5.15]].map(([px, py]) => new THREE.Vector2(px, py));
  for (const at of [front - 0.1, back - 0.1]) add(new THREE.ExtrudeGeometry(new THREE.Shape(outline), { depth: 0.2, bevelEnabled: false }).translate(0, 0, at), red());
  add(box(1.3, 1.3, 0.3, 0, 3.95, front), CREAM);
  add(box(1, 1, 0.36, 0, 4.1, front), VIOLET, 1.4);
  add(bar([-0.5, 4.1, front + 0.2], [0.5, 5.1, front + 0.2], 0.1), CREAM);
  add(bar([0.5, 4.1, front + 0.2], [-0.5, 5.1, front + 0.2], 0.1), CREAM);
  add(box(3.5, 3.15, 0.1, 0, 0, 1.4), VIOLET, 1.7);
  // roof: boards running along the ridge, a few of them gone
  for (const side of [-1, 1]) for (const [[ax, ay], [bx, by], n] of [[[3.65, 2.95], [2.38, 5.3], 5], [[2.42, 5.2], [0, 6.42], 5]] as [number[], number[], number][]) {
    for (let k = 0; k < n; k++) {
      if (side < 0 && k === 2 && n === 5 && ax < 3) continue;
      const [t0, t1] = [k / n, (k + 1.12) / n];
      const long = 8 + r() * 0.3;
      const g = new THREE.BoxGeometry(Math.hypot(bx - ax, by - ay) / n * 1.1, 0.14, long).rotateZ(Math.atan2(by - ay, bx - ax));
      if (side < 0) g.scale(-1, 1, 1).index!.array.reverse();
      add(g.translate(side * (ax + (bx - ax) * (t0 + t1) / 2), ay + (by - ay) * (t0 + t1) / 2 + 0.08 + k * 0.015, (front + back) / 2 + (r() - 0.5) * 0.2), shade(0xa38a78, (r() - 0.5) * 0.24));
    }
  }
  add(box(1.3, 1, 1.3, 0, 6.05, -0.9), CREAM);
  add(box(0.7, 0.55, 1.36, 0, 6.3, -0.9), VIOLET, 1.2);
  add(box(1.36, 0.55, 0.7, 0, 6.3, -0.9), VIOLET, 1.2);
  add(new THREE.ConeGeometry(1.25, 0.95, 4).rotateY(Math.PI / 4).translate(0, 7.5, -0.9), 0xa38a78);
  c.add(c.model(...shapes), place(x, 0, z, { rot: yaw }));
}

// ---- things of the village ---------------------------------------------------
type P3 = [number, number, number];
/** A place on the skin of a pumpkin of radius 1: angle from the stem down, angle around it (0 = in front), distance. */
const skin = (down: number, around: number, out = 1): P3 => [Math.sin(around) * Math.sin(down) * out, Math.cos(down) * 0.74 * out + 0.55, Math.cos(around) * Math.sin(down) * out];
const triangles = (points: P3[]): THREE.BufferGeometry => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));

/** Radius 1 before scaling; glow = lit from inside. */
function pumpkin(color: number, glow = 0): Shape[] {
  const points: P3[] = [];
  const n = 16;
  const at = (i: number, k: number): P3 => skin([0.34, 0.85, 1.5, 2.3][i], (k / n) * 6.283, k % 2 ? 0.87 : 1);
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < 3; i++) points.push(at(i, k), at(i + 1, k), at(i, k + 1), at(i, k + 1), at(i + 1, k), at(i + 1, k + 1));
    points.push([0, 1.1, 0], at(0, k), at(0, k + 1));
  }
  return [{ geometry: triangles(points), color, rough: 0.6, glow }, { geometry: tube([[0, 1.05, 0, 0.14], [0.06, 1.38, 0, 0.09], [0.22, 1.52, 0.05, 0.06]], 4), color: 0x6f7a3a, rough: 0.9 }];
}

/** A carved one with a light inside. */
function lit(c: Craft): THREE.BufferGeometry {
  const face: P3[] = [];
  const out = 1.03;
  for (const side of [-1, 1]) {
    const eye: [number, number][] = [[1.02, 0.62], [1.42, 0.7], [1.42, 0.2]];
    const [a, b, d] = eye.map(([down, around]) => skin(down, around * side, out));
    face.push(...(side > 0 ? [a, d, b] : [a, b, d]));
  }
  const teeth = 10;
  for (let i = 0; i < teeth; i++) { // a grin with gaps between the teeth
    const [p, q] = [(i / teeth - 0.5) * 1.9, ((i + 1) / teeth - 0.5) * 1.9];
    const lip = (around: number, k: number) => skin(1.98 - Math.abs(around) * 0.34 - (k % 2 ? 0.3 : 0.1), around, out);
    const chin = (around: number, k: number) => skin(2.12 - Math.abs(around) * 0.42 - (k % 2 ? 0 : 0.12), around, out);
    face.push(lip(p, i), chin(p, i), lip(q, i + 1), lip(q, i + 1), chin(p, i), chin(q, i + 1));
  }
  return c.model(...pumpkin(0xe8690f, 0.4), { geometry: triangles(face), color: 0xffc050, glow: 3.2 });
}

function bale(c: Craft, r: () => number): THREE.BufferGeometry {
  const roll = (radius: number, x: number, long: number, color: number): Shape => ({ geometry: new THREE.CylinderGeometry(radius, radius, long, 12).rotateZ(Math.PI / 2).translate(x, 0.8, 0), color, rough: 1 });
  return c.model(roll(0.85, 0, 1.3, shade(STRAW, (r() - 0.5) * 0.1)), roll(0.62, 0, 1.36, shade(STRAW, -0.12)), roll(0.36, 0, 1.4, shade(STRAW, 0.04)), roll(0.14, 0, 1.43, shade(STRAW, -0.2)), roll(0.862, -0.3, 0.05, shade(STRAW, -0.14)), roll(0.862, 0.3, 0.05, shade(STRAW, -0.14)));
}

/** Sheaves set up against each other. */
const stook = (c: Craft, r: () => number): THREE.BufferGeometry => c.model(...Array.from({ length: 6 }, (_, i): Shape => {
  const [a, b] = [Math.cos(i * 1.047), Math.sin(i * 1.047)];
  return { geometry: tube([[a * 0.62, -0.1, b * 0.62, 0.26], [a * 0.16, 1.15, b * 0.16, 0.13], [a * -0.12, 1.75, b * -0.12, 0.26]], 5), color: shade(STRAW, (r() - 0.5) * 0.3), rough: 1 };
}), { geometry: cylinder(0.34, 0.36, 0.14, 7, 0, 1.08), color: 0x9a4a2a, rough: 1 });

function cart(c: Craft, r: () => number): THREE.BufferGeometry {
  const wood = () => shade(TIMBER, (r() - 0.3) * 0.3);
  const wheel = (x: number): Shape[] => [
    { geometry: new THREE.TorusGeometry(0.62, 0.07, 4, 12).rotateY(Math.PI / 2).translate(x, 0.62, 0.1), color: 0x4a3426, rough: 0.9 },
    ...[0, 1, 2].map((i): Shape => ({ geometry: box(0.06, 1.2, 0.09).translate(0, -0.6, 0).rotateX(i * 1.047).translate(x, 0.62, 0.1), color: wood(), rough: 0.9 })),
  ];
  return c.model(...wheel(-0.85), ...wheel(0.85), { geometry: box(1.5, 0.1, 2.5, 0, 0.7, 0), color: wood(), rough: 0.9 },
    ...[-0.72, 0.72].map((x): Shape => ({ geometry: box(0.08, 0.45, 2.5, x, 0.78, 0), color: wood(), rough: 0.9 })), { geometry: box(1.5, 0.45, 0.08, 0, 0.78, -1.22), color: wood(), rough: 0.9 },
    ...[-0.5, 0.5].map((x): Shape => ({ geometry: bar([x, 0.72, 1.2], [x * 0.9, 0.15, 3], 0.09), color: wood(), rough: 0.9 })),
    { geometry: lump(0.95, 0.62, r, 1).scale(0.75, 1, 1.2).translate(0, 1.05, -0.1), color: STRAW, rough: 1 });
}

/** Watches over the fields, taller than what grows there; its head is a pumpkin. */
function scarecrow(s: Site, c: Craft, x: number, z: number, rot: number, cloth: number): void {
  const r = s.random;
  const straw = (a: [number, number, number], b: [number, number, number]): Shape => ({ geometry: tube([[...a, 0.13], [...b, 0.2]], 5), color: shade(STRAW, (r() - 0.5) * 0.2), rough: 1 });
  c.put(c.model(
    { geometry: box(0.13, 2.4, 0.13, 0, -0.2), color: TIMBER, rough: 1 }, { geometry: box(2.1, 0.12, 0.12, 0, 1.72), color: TIMBER, rough: 1 },
    { geometry: tube([[0, 0.72, 0, 0.42], [0, 1.4, 0, 0.32], [0, 1.95, 0, 0.36]], 6), color: cloth, rough: 1 },
    ...[-1, 1].flatMap((i): Shape[] => [{ geometry: tube([[i * 0.2, 1.8, 0, 0.2], [i * 0.85, 1.72, 0.02, 0.17]], 5), color: shade(cloth, -0.1), rough: 1 }, straw([i * 0.85, 1.74, 0.02], [i * 1.18, 1.6, 0.06]), straw([i * 0.16, 0.75, 0], [i * 0.24, 0.35, 0])]),
    // the hat sits far back, so that the face can be seen from above
    { geometry: cylinder(0.56, 0.56, 0.05, 9).rotateX(-0.75).translate(0, 2.62, -0.22), color: 0x7a5a34, rough: 1 }, { geometry: tube([[0, 2.62, -0.22, 0.34], [0.05, 2.9, -0.5, 0.2], [0.2, 3.1, -0.85, 0.03]], 7), color: 0x7a5a34, rough: 1 },
  ), x, z, { rot, lean: (r() - 0.5) * 0.12 });
  c.put(lit(c), x, z, { rot, scale: 0.42, y: 1.98, tilt: -0.5 });
}

/** A stall with a striped awning, sold out long ago. */
function stall(c: Craft, r: () => number, stripe: number): THREE.BufferGeometry {
  const wood = () => shade(TIMBER, (r() - 0.3) * 0.3);
  const shapes: Shape[] = [{ geometry: box(3, 0.14, 1.3, 0, 0.92, 0.1), color: wood(), rough: 0.9 }, { geometry: box(2.8, 0.75, 0.08, 0, 0.15, 0.62), color: wood(), rough: 0.9 }];
  for (const x of [-1.42, 1.42]) shapes.push({ geometry: box(0.13, 2.5, 0.13, x, 0, 0.75), color: wood(), rough: 0.9 }, { geometry: box(0.13, 3, 0.13, x, 0, -0.75), color: wood(), rough: 0.9 });
  for (let i = 0; i < 6; i++) {
    const x = -1.375 + i * 0.55;
    const color = i % 2 ? CREAM : stripe;
    shapes.push({ geometry: bar([x, 3.05, -0.95], [x, 2.42, 1.15], 0.55, 0.07), color, rough: 0.95 }, { geometry: box(0.55, 0.3, 0.05, x, 2.14, 1.16), color, rough: 0.95 });
  }
  for (let i = 0; i < 3; i++) shapes.push({ geometry: box(0.75, 0.24, 0.75, -0.95 + i * 0.95, 1.06, 0.12).rotateY((r() - 0.5) * 0.1), color: wood(), rough: 0.9 }, { geometry: lump(0.34, 0.6, r, 0).translate(-0.95 + i * 0.95, 1.3, 0.12), color: [0xc8452a, 0xd9ad55, 0x7f8f3a][i], rough: 0.8 });
  return c.model(...shapes);
}

/** Small flags on a rope between two points: the feast had just begun. */
function bunting(c: Craft, a: [number, number, number], b: [number, number, number]): void {
  const n = Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.55);
  const at = (i: number): [number, number, number] => { const k = i / n; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k - 3.4 * k * (1 - k), a[2] + (b[2] - a[2]) * k]; };
  const shapes: Shape[] = [];
  for (let i = 0; i < n; i++) {
    const [p, q] = [at(i), at(i + 1)];
    shapes.push({ geometry: bar(p, q, 0.04), color: 0x3a2a22, rough: 1 });
    const flag = [...p, ...q, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - 0.55, (p[2] + q[2]) / 2];
    const both = [...flag, ...flag.slice(3, 6), ...flag.slice(0, 3), ...flag.slice(6)];
    shapes.push({ geometry: new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(both, 3)), color: [0xd8622a, CREAM, 0xb83a2c, 0xe0a53a][i % 4], rough: 0.95, glow: 0.12 });
  }
  c.add(c.model(...shapes), new THREE.Matrix4());
}

/** Where the feast was: well, stalls, a table still laid, flags from pole to pole. */
function square(s: Site, c: Craft): void {
  const r = s.random;
  s.batch.add('Medieval/building_well_yellow', 17.6, -7.4, { y: seat(s, 17.6, -7.4, 1), scale: 4.2, rot: 0.5 });
  s.batch.add('Medieval/building_market_yellow', 25.4, -9.6, { y: seat(s, 25.4, -9.6, 2.4), scale: 4.2, rot: -0.35 });
  c.put(stall(c, r, 0xd8622a), 15.4, -11.2, { rot: 0.25 });
  c.put(stall(c, r, 0xb83a2c), 20.4, -1.9, { rot: -0.35 });
  const poles: [number, number][] = [[14.6, -5.2], [21.6, -5], [22, -11.6], [15, -13.4]];
  const top = 3.9;
  const tip = ([x, z]: [number, number]): [number, number, number] => [x, top + s.terrain.height(x, z) - 0.1, z];
  poles.forEach((p, i) => {
    c.put(c.model({ geometry: cylinder(0.07, 0.11, top, 6), color: TIMBER, rough: 0.9 }, { geometry: lump(0.16, 1, r, 0).translate(0, top, 0), color: 0xe0a53a, rough: 0.7 }), p[0], p[1]);
    if (i) bunting(c, tip(p), tip(poles[(i + 1) % 4])); // the side towards the usual view stays open
  });
  for (const [x, z, rot] of [[14.9, -7.9, 0.3], [20.9, -8.4, 1.2]]) {
    c.put(c.model({ geometry: box(2.6, 0.1, 0.95, 0, 0.78), color: shade(TIMBER, 0.2), rough: 0.9 }, ...[-1, 1].map((i): Shape => ({ geometry: box(0.1, 0.78, 0.8, i, 0), color: TIMBER, rough: 0.9 }))), x, z, { rot });
    for (const side of [-0.95, 0.95]) s.put('Halloween/bench', x + Math.sin(rot) * side, z + Math.cos(rot) * side, { rot, scale: 0.9, lean: side > 0 && z < -8 ? 0.9 : 0 });
  }
  for (const [x, z, k] of [[18.3, -10.6, 0], [19.1, -10.2, 1], [24.4, -5.9, 0], [13.9, -10.4, 1], [-14.2, -13.4, 0], [12.9, -13.2, 0], [-22.6, 5.2, 0]]) s.put(k ? 'Dungeon/box_large' : 'Dungeon/barrel_small', x, z, { rot: r() * 6.28, scale: k ? 0.6 : 0.95 });
}

/** Pumpkin heads: big ones on the barrels that light the road, small ones on the doorsteps. All look up a little. */
function lamps(c: Craft): void {
  const head = lit(c);
  for (const [x, z, rot] of village.lanterns.at) c.put(head, x, z, { rot, scale: 0.74, y: 0.95, tilt: -0.5 });
  for (const [x, z, rot, scale] of [[-21.4, -2.8, 0.9, 0.8], [-22.2, -4.1, 0.5, 0.55], [-14.9, -13.7, 0.2, 0.7], [-1.4, -14.4, -0.3, 0.75], [-7, -13.9, 0.3, 0.6], [6.4, -13.9, 0, 0.7], [13.2, -13.9, -0.2, 0.6], [16.4, -4.6, 0.3, 0.7], [22.8, -3.9, -0.5, 0.75], [24, 9.4, -0.7, 0.8], [0.8, 14.6, 0.2, 0.75], [-11.2, 12.6, 0.4, 0.7], [10, 12.6, -0.2, 0.65], [-3.2, -2.1, 0.3, 0.5]]) c.put(head, x, z, { rot, scale: scale * 0.72, tilt: -0.4, y: 0.05 });
}

/** Whitewashed stones on both sides: the road has to be seen from far away. */
function kerb(s: Site, c: Craft): void {
  const r = s.random;
  const { path, altar } = s.level;
  const stones = Array.from({ length: 5 }, () => c.model({ geometry: lump(0.24, 0.75, r, 0, 0.3).scale(1.25, 1, 1), color: shade(0xd9cdb4, (r() - 0.5) * 0.16), rough: 0.9 }));
  for (let d = 0.6; d < path.length; d += 0.95) for (const side of [-1, 1]) {
    const q = path.at(d + r() * 0.3);
    const [x, z] = [q.x + q.dz * side * (ROAD + 0.2), q.z - q.dx * side * (ROAD + 0.2)];
    if (r() < 0.12 || path.distanceTo(x, z) < ROAD || Math.hypot(x - altar.x, z - altar.z) < 4 || s.level.pads.some((p) => Math.hypot(p.x - x, p.z - z) < 2.1)) continue;
    c.put(stones[Math.floor(r() * 5)], x, z, { rot: Math.atan2(q.dx, q.dz) + 1.57 + (r() - 0.5) * 0.7, scale: 0.8 + r() * 0.5 });
  }
}

// ---- fields, trees, fences ---------------------------------------------------
function fields(s: Site, c: Craft): void {
  const r = s.random;
  const colors = [0xf0822a, 0xe8741f, 0xf49a34, 0xdc6420, 0xf0c050, 0xe6dcb0, 0x8c9a4c];
  const crop = colors.map((color) => c.model(...pumpkin(color)));
  const vines = Array.from({ length: 4 }, () => c.model(...Array.from({ length: 6 }, (_, i): Shape => {
    const a = i * 1.05 + r() * 0.6;
    const out = 0.25 + r() * 0.5;
    return { geometry: new THREE.CircleGeometry(0.2 + r() * 0.14, 5).rotateX(-Math.PI / 2 + (r() - 0.5) * 0.9).rotateY(r() * 6).translate(Math.cos(a) * out, 0.16 + r() * 0.2, Math.sin(a) * out * 0.8), color: shade([0x70803a, 0x8a8a3c, 0x8f6d34][i % 3], (r() - 0.5) * 0.3), rough: 1 };
  })));
  for (const [x0, x1, z0, z1] of FIELDS) for (let z = z0 + ROW / 2; z < z1; z += ROW) for (let x = x0 + 0.6; x < x1 - 0.4; x += 0.85 + r() * 0.3) {
    const [px, pz] = [x, z + (r() - 0.5) * 0.4];
    if (!s.free(px, pz, 0.35)) continue;
    c.put(vines[Math.floor(r() * 4)], px, pz, { rot: r() * 6.28 });
    if (r() < 0.62) c.put(crop[Math.floor(r() * r() * crop.length)], px + (r() - 0.5) * 0.3, pz, { rot: r() * 6.28, scale: 0.4 + r() * 0.36, tilt: (r() - 0.5) * 0.4, y: -0.05 });
  }
  // brought in, but never eaten
  for (const [x, z, n] of [[-21, -9.5, 5], [9, -13.6, 5], [23.4, -13.2, 6], [-1.4, 15, 5], [-26.4, 8, 6], [17.6, -12.6, 4]]) for (let i = 0; i < n; i++) c.put(crop[Math.floor(r() * 5)], x + (r() - 0.5) * 2, z + (r() - 0.5) * 1.5, { rot: r() * 6.28, scale: 0.42 + r() * 0.36, y: -0.05 });
  strew(s, 150, [-27, 27, -15, 16], (x, z) => s.free(x, z, 0.3) && r() < 0.4, (x, z) => c.put(crop[Math.floor(r() * 4)], x, z, { rot: r() * 6.28, scale: 0.25 + r() * 0.28, y: -0.05 }));

  const corn = Array.from({ length: 4 }, () => {
    const tall = 1.7 + r() * 0.5;
    return c.model({ geometry: tube([[0, -0.1, 0, 0.05], [(r() - 0.5) * 0.2, tall, (r() - 0.5) * 0.2, 0.025]], 3), color: 0xa08a4a, rough: 1 }, ...Array.from({ length: 5 }, (_, i): Shape => {
      const a = i * 2.4 + r();
      const [y, out] = [0.45 + i * 0.26, 0.55 + r() * 0.2];
      return { geometry: tube([[0, y, 0, 0.05], [Math.cos(a) * out * 0.55, y + 0.3, Math.sin(a) * out * 0.55, 0.075], [Math.cos(a) * out, y - 0.05, Math.sin(a) * out, 0]], 3), color: shade(i % 2 ? 0xb79a50 : 0x97924a, (r() - 0.5) * 0.25), rough: 1 };
    }), { geometry: cylinder(0.03, 0.075, 0.34, 5, 0.08, tall * 0.55), color: 0xe8b04a, rough: 0.7 });
  });
  for (let z = CORN[2]; z < CORN[3]; z += 1.05) for (let x = CORN[0]; x < CORN[1]; x += 0.55 + r() * 0.2) if (s.free(x, z, 0.8)) c.put(corn[Math.floor(r() * 4)], x, z + (r() - 0.5) * 0.25, { rot: r() * 6.28, scale: 0.85 + r() * 0.3, lean: (r() - 0.5) * 0.25 });

  scarecrow(s, c, -16.6, 10.6, 0.3, 0x8f78c0);
  scarecrow(s, c, 18.2, 15.2, -0.25, 0xb8564a);
  scarecrow(s, c, 26.4, -1.6, -0.5, 0x7a96ac);
  const round = bale(c, r);
  const sheaves = stook(c, r);
  for (const [x, z, rot] of [[-24.6, 6.9, 0.4], [-22.9, 7.6, 1.9], [-15.8, -13, 0.2], [7.7, -12.6, 0.5], [21.9, 11.4, 0.9], [23.6, 12.1, 2.3], [-15.6, 4.9, 0.7], [-6.2, 14.6, 0.3]]) c.put(round, x, z, { rot, y: -0.08 });
  for (const [x, z] of [[-13.6, 6.2], [-24.4, 11.4], [12.4, 13.4], [-20.6, -5.8], [24.8, 15.4], [-3.4, -13.8], [4.6, 13.8], [-31, 3.6], [-32.2, 6.6], [-30.4, 9.4]]) c.put(sheaves, x, z, { rot: r() * 6.28, scale: 0.9 + r() * 0.25 });
  const wagon = cart(c, r);
  c.put(wagon, -9.6, -13.6, { rot: 1.35 });
  c.put(wagon, 2.6, 15.6, { rot: -1.2, tilt: 0.06 });
  c.put(wagon, 27.4, 6.4, { rot: 0.7 });
  const tuft = Array.from({ length: 3 }, () => c.model(...Array.from({ length: 5 }, (_, i): Shape => ({ geometry: tube([[Math.cos(i * 1.3) * 0.08, -0.05, Math.sin(i * 1.3) * 0.08, 0.045], [Math.cos(i * 1.3) * (0.2 + r() * 0.2), 0.35 + r() * 0.35, Math.sin(i * 1.3) * (0.2 + r() * 0.2), 0]], 3), color: shade(0xb08a48, (r() - 0.5) * 0.4), rough: 1 }))));
  strew(s, 520, [-32, 32, -22, 17], (x, z) => s.free(x, z, 0.1), (x, z) => c.put(tuft[Math.floor(r() * 3)], x, z, { rot: r() * 6.28, scale: 0.8 + r() * 0.8 }));
}

/** Autumn around the houses. */
function trees(s: Site, c: Craft): void {
  const r = s.random;
  const leafy = [0xc65a22, 0xd98a2c, 0xa83c22, 0xc9742a].map((color) => {
    const shapes: Shape[] = [{ geometry: tube([[0, -0.4, 0, 0.5], [0.1, 1.2, 0, 0.32], [0, 2.8, 0.1, 0.24]], 6), color: 0x4a382e, rough: 1 }];
    for (let i = 0; i < 5; i++) {
      const a = i * 1.5 + r();
      const out = i ? 1.15 + r() * 0.3 : 0;
      const [x, y, z] = [Math.cos(a) * out, i ? 3 + r() * 0.8 : 4.4, Math.sin(a) * out];
      shapes.push({ geometry: lump(i ? 1.15 + r() * 0.25 : 1.35, 0.8, r, 1, 0.16).translate(x, y, z), color: shade(color, (r() - 0.5) * 0.3), rough: 1 });
      if (i) shapes.push({ geometry: tube([[0, 1.7, 0, 0.16], [x * 0.8, y - 0.3, z * 0.8, 0.08]], 4), color: 0x4a382e, rough: 1 });
    }
    return c.model(...shapes);
  });
  for (const [x, z, scale] of [[-21.6, -5.7, 0.8], [-8.4, -20.8, 0.95], [22.6, -19.4, 1], [-23.8, -17.6, 0.9], [14.6, -20.6, 0.95], [29.8, -12.8, 1], [-34.4, -12.6, 1], [0.4, -22.6, 1], [28.8, 8.8, 0.75], [-29.4, 11.6, 0.7]]) c.put(leafy[Math.floor(r() * 4)], x, z, { rot: r() * 6.28, scale: scale * (0.92 + r() * 0.16) });
  const taken: [number, number][] = [];
  const blocked = [[-4.2, -18.8, 5], [11, -15.4, 5], [-19.8, -14.6, 3.6], [-12.6, -16.8, 3.6], [3.6, -17.4, 3.6], [18.6, -17.4, 3.6], [26.6, -16.5, 3.8], [-27.5, -19.5, 3.6], [-16.5, -24.5, 3.4], [7.5, -25, 3.4], [16.5, -25.5, 3.4], [-9.6, -26.5, 3.4], [33.5, -10, 3.6], [34, 4.5, 3.6], [-36, -4.5, 3.6], [-20, 28.5, 3.6], [12, 29.5, 3.6], [25, 28, 3.6], [-31, 18, 3.6], [POND.x, POND.z, 5.6], [25.4, -9.6, 4.4], [27.5, -1.5, 6.5], [-4, 26.5, 10]];
  const room = (x: number, z: number) => blocked.every(([a, b, d]) => Math.hypot(a - x, b - z) > d) && taken.every(([a, b]) => Math.hypot(a - x, b - z) > 2.1);
  const names = ['orange_large', 'orange_medium', 'yellow_medium', 'yellow_large', 'orange_small', 'yellow_small'];
  strew(s, 900, [-46, 46, -37, 38], (x, z) => (z < -17.5 || z > 26 || z < 14 && Math.abs(x) > 29.5 + Math.max(0, z) * 0.1) && taken.length < 135 && room(x, z), (x, z) => {
    taken.push([x, z]);
    const far = smooth(20, 34, Math.max(-z, z - 4, Math.abs(x) - 11));
    if (r() < 0.22) c.put(leafy[Math.floor(r() * 4)], x, z, { rot: r() * 6.28, scale: 0.75 + far * 0.4 });
    else s.put(`Halloween/tree_pine_${names[Math.floor(r() * 6)]}`, x, z, { rot: r() * 6.28, scale: 0.62 + far * 0.5 + r() * 0.15, lean: (r() - 0.5) * 0.08 });
  });
}

function fences(s: Site, c: Craft): void {
  const r = s.random;
  const rail = (ax: number, az: number, bx: number, bz: number): void => {
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 1.9));
    for (let i = 0; i <= n; i++) {
      const [x, z] = [ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n];
      if (!s.free(x, z, 0.3)) continue;
      const h = s.terrain.height(x, z);
      c.add(c.model({ geometry: box(0.17, 1.35 + r() * 0.15, 0.17, 0, -0.35), color: shade(TIMBER, (r() - 0.2) * 0.35), rough: 1 }), place(x, h, z, { rot: r(), tilt: (r() - 0.5) * 0.16, lean: (r() - 0.5) * 0.16 }));
      const [nx, nz] = [ax + ((bx - ax) * (i + 1)) / n, az + ((bz - az) * (i + 1)) / n];
      if (i === n || !s.free(nx, nz, 0.3)) continue;
      const to = s.terrain.height(nx, nz);
      for (const y of [0.42, 0.82]) if (r() > 0.12) c.add(c.model({ geometry: bar([x, h + y + (r() - 0.5) * 0.08, z], [nx, to + y + (r() < 0.12 ? -0.4 : 0), nz], 0.07, 0.15), color: shade(TIMBER, (r() - 0.1) * 0.35), rough: 1 }), new THREE.Matrix4());
    }
  };
  for (const [ax, az, bx, bz] of [
    [-24, 17, -11.6, 17], [-11.6, 5.2, -11.6, 17], [10.2, 11.8, 10.2, 19], [10.2, 11.8, 26.4, 11.8], [21.6, -6.4, 33, -6.4], [21.6, -6.4, 21.6, 0],
    [-25, -12.6, -15.4, -12.6], [6.6, -13.4, 12.8, -13.4], [-9, 13.8, 6.6, 14.2], [-33.4, -14.4, -30, -5.8], [-32, 2, -33, 14],
  ]) rail(ax, az, bx, bz);
}

/** Dead leaves in the wind: one mesh, moved by the graphics card. */
function leaves(s: Site): void {
  const r = s.random;
  const n = Math.round(300 * s.quality.particles);
  const pos: number[] = [];
  const seed: number[] = [];
  for (let i = 0; i < n; i++) {
    const own = [r(), r(), r(), r()];
    for (const [x, z] of [[0, -1], [-0.6, 0], [0.6, 0], [0.6, 0], [-0.6, 0], [0, 1]]) { pos.push(x * 0.16, 0, z * 0.16); seed.push(...own); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 4));
  const clock = uniform(0);
  const a = attribute('seed', 'vec4') as any;
  const t = (clock as any).add(a.w.mul(60)) as any;
  const p = positionGeometry as any;
  const [tumble, spin] = [t.mul(a.y.mul(2).add(1.4)), t.mul(a.x.add(0.5))];
  const z0 = p.z.mul(cos(tumble));
  const hop = (sin(t.mul(0.8).add(a.y.mul(30))) as any).mul(0.5).add(0.5).pow(2);
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 1 });
  m.positionNode = vec3(
    fract(a.x.add((clock as any).mul(a.w.mul(0.02).add(0.022)))).mul(84).sub(42).add(p.x.mul(cos(spin))).add(z0.mul(sin(spin))),
    p.z.mul(sin(tumble)).add(hop.mul(a.z.mul(2.4).add(0.3))).add(0.16),
    a.z.mul(52).sub(28).add((sin(t.mul(0.6)) as any).mul(1.5)).sub(p.x.mul(sin(spin))).add(z0.mul(cos(spin))),
  ) as any;
  m.colorNode = mix(vec3(0.72, 0.2, 0.03), vec3(0.95, 0.5, 0.08), fract(a.w.mul(7))) as any;
  m.emissiveNode = (m.colorNode as any).mul(float(0.1));
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'leaves';
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  s.group.add(mesh);
  s.everyFrame((dt) => { clock.value += dt; });
}
