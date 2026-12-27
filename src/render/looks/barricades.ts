import * as THREE from 'three/webgpu';
import type { Branch } from '../../sim/config';
import type { Shape } from '../characters';
import { BRASS, IRON, TIMBER, box, moved, placed, rod, type V3 } from '../shapes';
import type { Workshop } from '../towers/workshop';

/**
 * A barricade across the road: x runs from one side of the road to the other, +z looks at the enemies.
 * stay: what is there to the end; first, second: what has been knocked off when two thirds and one third of its life are left.
 */
export interface WallModel { stay: Shape[]; first: Shape[]; second: Shape[]; /** glowing things: they flicker by themselves */ live?: (w: Workshop) => THREE.Object3D }
/** size: height above which its life is shown; rubble: what flies about when it is struck */
export interface WallLook { height: number; rubble: number; model: () => WallModel }

const OAK = 0x7a5230, LOG = 0x5c3b22, PITH = 0xc9a878, ROPE = 0xa08a5c, STEEL = 0x77818f, DARK = 0x3a3640, RED = 0xb8321f, STONE = 0x8a8894, PALE = 0xa6a3ae, SHADE = 0x6b6976;
const ROCK = { rough: 0.9, glow: 0.1 };
const shade = (c: number, k: number): number => new THREE.Color(c).multiplyScalar(k).getHex();
/** always the same for the same number */
const jitter = (i: number): number => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v) - 0.5; };

/** A log with a sharpened, pale end at b. */
function stake(a: V3, b: V3, r: number, color = OAK, tip = 0.34, point = PITH): Shape[] {
  const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)], way = q.clone().sub(p).normalize(), neck = q.clone().addScaledVector(way, -tip);
  return [rod(a, neck.toArray() as V3, r, r * 0.94, color, TIMBER, 7), rod(neck.toArray() as V3, b, r * 0.94, 0.01, point, TIMBER, 7)];
}
const tied = (at: V3, r = 0.16): Shape[] => [{ geometry: placed(new THREE.TorusGeometry(r, 0.045, 5, 9).rotateY(Math.PI / 2), at), color: ROPE, rough: 0.9, glow: 0.1 }];
const row = <T,>(n: number, make: (x: number, i: number) => T[], half = 1.62): T[] => Array.from({ length: n }, (_, i) => make(-half + (i * 2 * half) / (n - 1), i)).flat();

/** 木柵欄: sharpened stakes, two beams and struts behind. */
function fence(): WallModel {
  const post = (x: number, i: number): Shape[] => stake([x, -0.1, jitter(i) * 0.08], [x + jitter(i + 9) * 0.12, 1.42 + jitter(i + 20) * 0.32, 0.1 + jitter(i) * 0.1], 0.145, i % 2 ? OAK : LOG);
  const odd = (k: number[]) => row(9, (x, i) => (k.includes(i) ? post(x, i) : []));
  return {
    stay: [...odd([0, 3, 4, 7]), rod([-1.8, 0.45, -0.13], [1.8, 0.5, -0.13], 0.09, 0.08, LOG), ...[-1.2, 1.2].map((x) => rod([x, 0.02, -0.95], [x, 1, -0.1], 0.08, 0.07, OAK)), ...tied([-1.2, 0.48, -0.1]), ...tied([1.2, 0.5, -0.1])],
    first: odd([1, 6]),
    second: [...odd([2, 5, 8]), rod([-1.85, 1, -0.13], [1.8, 0.92, -0.13], 0.085, 0.09, OAK), ...tied([-0.4, 0.97, -0.1]), ...tied([0.8, 0.94, -0.1])],
  };
}

/** 鐵皮拒馬: crossed beams with riveted plates before them. */
function plated(): WallModel {
  const cross = (x: number): Shape[] => [...stake([x, 0, -0.62], [x, 1.62, 0.62], 0.12, LOG, 0.3), ...stake([x + 0.16, 0, 0.62], [x + 0.16, 1.62, -0.62], 0.12, OAK, 0.3)];
  const plate = (x: number, i: number): Shape[] => {
    const turn: V3 = [-0.12, 0, jitter(i) * 0.09], c = shade(STEEL, 0.92 + jitter(i + 4) * 0.25);
    return moved([
      box([1.02, 1.12, 0.07], [0, 0, 0], c, IRON), box([1.08, 0.13, 0.11], [0, 0.46, 0.01], DARK, IRON), box([1.08, 0.13, 0.11], [0, -0.46, 0.01], DARK, IRON),
      ...[-0.42, 0, 0.42].flatMap((a) => [-0.46, 0.46].map((b): Shape => ({ geometry: placed(new THREE.OctahedronGeometry(0.065), [a, b, 0.08]), color: 0xd8c89a, ...BRASS }))),
      { geometry: placed(new THREE.ConeGeometry(0.17, 0.34, 4).rotateX(Math.PI / 2), [0, 0, 0.18]), color: 0xa9b4c4, ...IRON },
    ], [x, 0.72, 0.5], turn);
  };
  return {
    stay: [...cross(-1.5), ...cross(0), ...cross(1.35), rod([-1.85, 0.82, 0], [1.85, 0.82, 0], 0.13, 0.13, LOG, TIMBER, 8), ...plate(0, 1)],
    first: plate(1.14, 2),
    second: [...plate(-1.14, 0), ...cross(0.7)],
  };
}

/** 石砌堡壘: courses of cut stone with battlements, an iron band and a shield. */
function fort(): WallModel {
  const course = (y: number, h: number, d: number, n: number, pick: (i: number) => boolean, shift = 0): Shape[] => row(n, (x, i) => {
    if (!pick(i)) return [];
    const w = 3.5 / n;
    return [box([w - 0.045, h - 0.045, d + jitter(i + y * 7) * 0.1], [x + shift, y + h / 2, 0], shade(i % 3 ? STONE : PALE, 0.95 + jitter(i * 3 + y * 11) * 0.3), ROCK)];
  }, 1.75 - 1.75 / n);
  const merlon = (x: number): Shape[] => [box([0.52, 0.46, 0.86], [x, 1.74, 0], PALE, ROCK), box([0.6, 0.1, 0.94], [x, 2, 0], SHADE, ROCK)];
  return {
    stay: [
      box([3.75, 0.24, 1.25], [0, 0.08, 0], SHADE, ROCK), ...course(0.2, 0.44, 0.98, 5, () => true), ...course(0.64, 0.44, 0.92, 6, () => true), ...course(1.08, 0.44, 0.88, 5, (i) => i === 1 || i === 2),
      box([3.56, 0.11, 1.04], [0, 0.64, 0], DARK, IRON), ...row(6, (x) => [{ geometry: placed(new THREE.OctahedronGeometry(0.075), [x, 0.64, 0.54]), color: 0xd8c89a, ...BRASS }], 1.55),
      { geometry: placed(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 6).rotateX(Math.PI / 2).scale(0.9, 1.2, 1), [0, 0.92, 0.55]), color: 0xe0a840, ...BRASS },
      { geometry: placed(new THREE.CylinderGeometry(0.34, 0.34, 0.14, 6).rotateX(Math.PI / 2).scale(0.9, 1.2, 1), [0, 0.92, 0.57]), color: 0x2f5fd8, rough: 0.7, glow: 0.3 },
      box([0.09, 0.56, 0.18], [0, 0.92, 0.58], 0xe4dfd2, ROCK), box([0.4, 0.09, 0.18], [0, 1, 0.58], 0xe4dfd2, ROCK),
      ...merlon(-0.35),
    ],
    first: [...merlon(1.45), ...course(1.08, 0.44, 0.88, 5, (i) => i === 4)],
    second: [...merlon(-1.45), ...merlon(0.55), ...course(1.08, 0.44, 0.88, 5, (i) => i === 0 || i === 3)],
  };
}

/** 尖刺拒馬: a log on trestles from which stakes point at the enemies. */
function spiked(): WallModel {
  const spear = (x: number, i: number): Shape[] => stake([x, 0.32 + (i % 2) * 0.2, -0.62], [x + jitter(i) * 0.1, i % 2 ? 1.62 : 1.05, i % 2 ? 0.72 : 1.05], 0.085, i % 2 ? OAK : LOG, 0.42, 0xd6dce6);
  const some = (k: number[]) => row(10, (x, i) => (k.includes(i) ? spear(x, i) : []));
  return {
    stay: [rod([-1.85, 0.72, 0], [1.85, 0.72, 0], 0.17, 0.17, LOG, TIMBER, 8), ...[-1.45, 1.45].flatMap((x) => [rod([x, 0, -0.55], [x, 1.02, 0.18], 0.1, 0.09, OAK), rod([x, 0, 0.45], [x, 1.02, -0.18], 0.1, 0.09, OAK), ...tied([x, 0.72, 0], 0.2)]), ...some([0, 3, 4, 7, 9])],
    first: some([1, 6]),
    second: some([2, 5, 8]),
  };
}

/** 荊棘鐵刺: black thorns of iron that wind out of the ground, red-hot at their points. */
function thorns(): WallModel {
  const thorn = (x: number, i: number, high = 1): Shape[] => {
    const side = jitter(i) * 0.5, p: V3[] = [[x, -0.1, -0.35], [x + side * 0.4, 0.75 * high, -0.28], [x + side, 1.35 * high, 0.12], [x + side * 1.5, 1.62 * high, 0.78]];
    const c = i % 2 ? 0x4a4152 : 0x5c5064;
    return [
      ...p.slice(1).map((b, k) => rod(p[k], b, 0.17 - k * 0.045, 0.125 - k * 0.045, c, IRON, 6)), { geometry: placed(new THREE.OctahedronGeometry(0.12).scale(0.7, 0.8, 1.9), p[3]), color: 0xff4a24, rough: 0.4, glow: 1.7 },
      ...[0.3, 0.62, 1].map((y, k): Shape => rod([x + side * 0.2, y * high, -0.28], [x + (k % 2 ? 0.34 : -0.34), y * high + 0.2, 0.02], 0.055, 0.005, 0x7c7088, IRON, 5)),
    ];
  };
  const some = (k: number[]) => row(7, (x, i) => (k.includes(i) ? thorn(x, i, 1 + jitter(i + 5) * 0.25) : []), 1.5);
  const way = (y: number, s: number) => new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => new THREE.Vector3(-1.85 + i * 0.46, y + Math.sin(i * 1.7 + s) * 0.2, Math.cos(i * 1.9 + s) * 0.3)));
  const vine = (y: number, s: number): Shape => ({ geometry: new THREE.TubeGeometry(way(y, s), 40, 0.085, 6), color: 0x4a4152, ...IRON });
  /** of the vine with the same numbers */
  const barbs = (y: number, s: number): Shape[] => row(10, (_, i) => { const p = way(y, s).getPointAt(0.06 + i * 0.098); return [rod([p.x, p.y, p.z], [p.x + jitter(i + s + 3) * 0.3, p.y + 0.12, p.z + 0.56], 0.065, 0.005, 0x9a8ca8, IRON, 5)]; });
  return { stay: [...some([1, 3, 5]), vine(0.38, 0), ...barbs(0.38, 0)], first: some([0, 4]), second: [...some([2, 6]), vine(0.82, 2), ...barbs(0.82, 2)] };
}

const keg = (at: V3, size: number, turn: V3 = [0, 0, 0]): Shape[] => moved([
  { geometry: new THREE.LatheGeometry([[0, 0], [0.33, 0], [0.42, 0.32], [0.42, 0.62], [0.33, 0.94], [0, 0.94]].map(([r, y]) => new THREE.Vector2(r * size, y * size)), 12), color: RED, rough: 0.7, glow: 0.14 },
  ...[0.16, 0.78].map((y): Shape => ({ geometry: new THREE.CylinderGeometry(0.4 * size, 0.4 * size, 0.09 * size, 12).translate(0, y * size, 0), color: DARK, ...IRON })),
  { geometry: new THREE.CylinderGeometry(0.44 * size, 0.44 * size, 0.1 * size, 12).translate(0, 0.47 * size, 0), color: 0xffa030, rough: 0.5, glow: 1.1 },
  { geometry: new THREE.CylinderGeometry(0.1 * size, 0.1 * size, 0.1 * size, 7).translate(0, 0.98 * size, 0), color: 0x201a1c, ...IRON },
], at, turn);

/** 火油桶: red barrels lashed behind a low fence. */
function barrels(): WallModel {
  const post = (x: number, i: number): Shape[] => stake([x, -0.1, 0.45], [x, 0.82 + jitter(i) * 0.2, 0.6], 0.11, i % 2 ? OAK : LOG, 0.26);
  const posts = (k: number[]) => row(8, (x, i) => (k.includes(i) ? post(x, i) : []));
  return {
    stay: [rod([-1.85, 0.42, 0.4], [1.85, 0.46, 0.4], 0.085, 0.085, LOG), ...posts([0, 2, 5, 7]), ...keg([0, 0, -0.15], 1.18), ...keg([-1.12, 0, -0.15], 1.05)],
    first: [...posts([1, 6]), ...keg([0.55, 1.02, -0.18], 0.85, [0, 0, 0.12])],
    second: [...posts([3, 4]), ...keg([1.12, 0, -0.15], 1.05)],
  };
}

/** 煉獄油車: a cart with a great iron tank whose hatches glow. */
function wagon(): WallModel {
  const wheel = (x: number, z: number): Shape[] => [
    { geometry: placed(new THREE.TorusGeometry(0.46, 0.09, 6, 16), [x, 0.5, z]), color: DARK, ...IRON }, { geometry: placed(new THREE.CylinderGeometry(0.13, 0.13, 0.22, 8).rotateX(Math.PI / 2), [x, 0.5, z]), color: 0xe0a840, ...BRASS },
    ...[0, 1, 2].map((i) => { const a = (i / 3) * Math.PI; return rod([x - Math.cos(a) * 0.44, 0.5 - Math.sin(a) * 0.44, z], [x + Math.cos(a) * 0.44, 0.5 + Math.sin(a) * 0.44, z], 0.05, 0.05, OAK); }),
  ];
  const band = (x: number): Shape => ({ geometry: placed(new THREE.CylinderGeometry(0.6, 0.6, 0.13, 14).rotateZ(Math.PI / 2), [x, 1.12, 0]), color: 0x8c5a2c, ...BRASS });
  const spike = (x: number): Shape[] => [rod([x, 1.12, 0.45], [x, 1.2, 1.12], 0.11, 0.005, 0x9aa2b0, IRON, 6)];
  return {
    stay: [
      box([3.3, 0.14, 1.05], [0, 0.62, 0], OAK), ...[-1.05, 1.05].flatMap((x) => [...wheel(x, 0.6), ...wheel(x, -0.6)]),
      { geometry: placed(new THREE.CapsuleGeometry(0.56, 1.75, 4, 14).rotateZ(Math.PI / 2), [0, 1.12, 0]), color: 0x5a3430, ...IRON }, band(-0.75), band(0.75),
      ...[-1.58, 1.58].flatMap((x) => stake([x, 0.56, 0.2], [x * 1.12, 1.35, 0.7], 0.1, LOG)),
    ],
    first: [...spike(-1.2), ...spike(0.42), { geometry: placed(new THREE.CylinderGeometry(0.16, 0.22, 0.5, 9), [1.15, 1.85, 0]), color: DARK, ...IRON }],
    second: [...spike(-0.42), ...spike(1.2)],
    live: (w) => {
      const g = new THREE.Group(), glow = (geo: THREE.BufferGeometry) => w.energy(geo, [0.9, 0.12, 0.01], [5, 1.9, 0.25]);
      g.add(glow(new THREE.CylinderGeometry(0.26, 0.26, 0.06, 14).rotateX(Math.PI / 2).translate(0, 1.18, 0.56)), glow(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 12).translate(0, 1.7, 0)));
      return g;
    },
  };
}

/** They have to be found at a glance from high above, in the dark: larger than modelled, lifted by light of their own, a torch at either end. */
export const BIG = 1.18;
export const TORCH = { x: 1.98, y: 2.02 };
/** the darker the colour, the more it is lifted */
const lift = (c: number): number => { const { r, g, b } = new THREE.Color(c); return Math.min(0.55, Math.max(0.12, 0.045 / (0.3 * r + 0.6 * g + 0.1 * b))); };
const lit = (shapes: Shape[]): Shape[] => shapes.map((s) => ({ ...s, glow: Math.max(s.glow ?? 0, lift(s.color)) }));
const torches = (): Shape[] => [-TORCH.x, TORCH.x].flatMap((x) => [
  rod([x, -0.1, 0], [x, TORCH.y - 0.2, 0], 0.08, 0.07, OAK), rod([x, TORCH.y - 0.34, 0], [x, TORCH.y, 0], 0.09, 0.19, DARK, IRON, 8),
]);
/** All parts of a barricade as they stand on the road. */
export function wallModel(key: string): WallModel {
  const m = WALL_LOOKS[key].model();
  return {
    stay: lit([...m.stay, ...torches()]), first: lit(m.first), second: lit(m.second),
    live: (w) => {
      const g = new THREE.Group();
      if (m.live) g.add(m.live(w));
      for (const x of [-TORCH.x, TORCH.x]) g.add(w.energy(new THREE.ConeGeometry(0.16, 0.5, 8).translate(x, TORCH.y + 0.2, 0), [1.6, 0.4, 0.05], [5, 2.3, 0.5]));
      return g;
    },
  };
}

export const WALL_LOOKS: Record<string, WallLook> = {
  1: { height: 1.9, rubble: OAK, model: fence },
  '2a': { height: 2, rubble: STEEL, model: plated }, '3a': { height: 2.4, rubble: STONE, model: fort },
  '2b': { height: 2, rubble: OAK, model: spiked }, '3b': { height: 2.2, rubble: 0x5c5064, model: thorns },
  '2c': { height: 2.2, rubble: OAK, model: barrels }, '3c': { height: 2.5, rubble: 0x8c5a2c, model: wagon },
};
export const lookOf = (level: number, branch: Branch | null): string => (level === 1 ? '1' : `${level}${branch}`);
