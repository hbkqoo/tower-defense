import * as THREE from 'three/webgpu';
import type { Shape } from '../characters';
import { BRASS, CLOTH, IRON, TIMBER, around, box, drape, flag, moved, placed, rod, type V3 } from '../shapes';
import { axe } from '../looks/crew';
import type { Model, TowerLook } from './look';
import type { Workshop } from './workshop';

const CRIMSON = 0xb03a2a;
const ROYAL = 0x2f5fd8;
const WHITE = 0xe4dfd2;
const GOLD = 0xe0a840;
const BLOOD = 0xc2281c;
const JADE = 0x1f9a6a;
const STONE = 0x6a6872;
const PALE = 0xb8b2a4;
const OAK = 0x6b4326;
const LOG = 0x55351f;
const ROCK = { rough: 0.9, glow: 0.07 };

/** A wall of cut stones: a block with courses that stand out a little. */
const wall = (w: number, h: number, d: number, y: number, color: number): Shape[] => [
  box([w, h, d], [0, y + h / 2, 0], color, ROCK),
  ...[0, 1, 2].map((i) => box([w + 0.08, h * 0.05, d + 0.08], [0, y + h * (0.16 + i * 0.33), 0], new THREE.Color(color).multiplyScalar(0.62).getHex(), ROCK)),
];
const merlons = (w: number, d: number, y: number, color: number, n = 4): Shape[] => Array.from({ length: n }, (_, i) => -w / 2 + 0.16 + (i * (w - 0.32)) / (n - 1)).flatMap((v) => [
  ...[-1, 1].map((s) => box([0.3, 0.34, 0.24], [v, y + 0.17, (s * (d - 0.2)) / 2], color, ROCK)),
  ...[-1, 1].map((s) => box([0.24, 0.34, 0.3], [(s * (w - 0.2)) / 2, y + 0.17, (v * d) / w], color, ROCK)),
]);
/** The gate through which they march: a dark arch, two open leaves and a light inside. It is the same behind, so that it can be seen from everywhere. */
const gate = (z: number, h: number, wood: number, trim: number): Shape[] => [0, Math.PI].flatMap((turn) => moved([
  { geometry: placed(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 12, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2), [0, h, z]), color: 0x0c0a10, rough: 1 },
  box([0.84, h, 0.1], [0, h / 2, z], 0x0c0a10, { rough: 1 }),
  box([0.5, 0.07, 0.12], [0, 0.05, z + 0.02], 0xffa040, { glow: 1.6 }),
  { geometry: placed(new THREE.TorusGeometry(0.47, 0.08, 5, 12, Math.PI), [0, h, z + 0.05]), color: trim, ...ROCK },
  ...[-1, 1].flatMap((s) => [
    box([0.14, h, 0.16], [s * 0.47, h / 2, z + 0.03], trim, ROCK),
    box([0.44, h + 0.16, 0.07], [s * 0.7, (h + 0.16) / 2, z + 0.24], wood, TIMBER, [0, -s * 0.75, 0]),
    ...[0.25, 0.75].map((k) => box([0.46, 0.07, 0.09], [s * 0.7, h * k, z + 0.245], 0x3a3440, IRON, [0, -s * 0.75, 0])),
  ]),
], [0, 0, 0], [0, turn, 0]));
/** A gable roof whose ridge runs from left to right, with rows of tiles. */
function gable(w: number, d: number, y: number, h: number, color: number): Shape[] {
  const side = Math.hypot(d / 2, h);
  const slope = Math.atan2(h, d / 2);
  return [
    ...[-1, 1].flatMap((s) => [0, 1, 2, 3].map((i): Shape => {
      const k = (i + 0.5) / 4;
      return box([w, 0.11, side / 4 + 0.09], [0, y + h * (1 - k) + 0.04, s * (d / 2) * k], new THREE.Color(color).multiplyScalar(i % 2 ? 0.82 : 1).getHex(), { rough: 0.8, glow: 0.12 }, [s * slope, 0, 0]);
    })),
    ...[-1, 1].map((s): Shape => {
      const tri = new THREE.Shape([new THREE.Vector2(-d / 2 + 0.1, 0), new THREE.Vector2(d / 2 - 0.1, 0), new THREE.Vector2(0, h - 0.05)]);
      return { geometry: placed(new THREE.ExtrudeGeometry(tri, { depth: 0.08, bevelEnabled: false }), [s * (w / 2 - 0.16), y, 0], [0, Math.PI / 2, 0]), color: OAK, ...TIMBER };
    }),
    rod([-w / 2 - 0.06, y + h + 0.06, 0], [w / 2 + 0.06, y + h + 0.06, 0], 0.09, 0.09, OAK),
  ];
}
const pole = (at: V3, h: number, color: number, mark: number, size = 1): Shape[] => [
  rod(at, [at[0], at[1] + h, at[2]], 0.055, 0.045, OAK), { geometry: placed(new THREE.OctahedronGeometry(0.11), [at[0], at[1] + h + 0.1, at[2]]), color: GOLD, ...BRASS },
  ...moved(flag(0.95 * size, 0.6 * size, color, mark), [at[0] + 0.04, at[1] + h - 0.36 * size, at[2]]),
];
const torch = (x: number, y: number, z: number): Shape[] => [rod([x, y, z], [x, y + 0.42, z + 0.08], 0.04, 0.05, OAK), { geometry: placed(new THREE.OctahedronGeometry(0.11).scale(1, 1.7, 1), [x, y + 0.6, z + 0.1]), color: 0xff8a30, glow: 2.4 }];
const both = (make: (s: number) => Shape[]): Shape[] => [-1, 1].flatMap(make);
const foot = (color: number): Shape[] => [box([2.7, 0.2, 2.5], [0, 0.1, 0], color, ROCK), box([2.45, 0.2, 2.25], [0, 0.26, 0], new THREE.Color(color).multiplyScalar(1.15).getHex(), ROCK)];
/** Two spears or swords that cross on the wall, before and behind. */
const crossed = (y: number, z: number, make: () => Shape[]): Shape[] => [0, Math.PI].flatMap((turn) => [-1, 1].flatMap((s) => moved(moved(make(), [0, 0, 0], [0, 0, s * 0.8]), [0, y, z]).map((p) => ({ ...p, geometry: p.geometry.rotateY(turn) }))));

/** 兵營: a stone house with a tiled roof. The light burns, the gate stands open. */
function house(): Shape[] {
  return [
    ...foot(STONE), ...wall(2.05, 1.5, 1.75, 0.34, STONE), ...gate(0.86, 1.02, OAK, PALE).map((s) => ({ ...s, geometry: s.geometry.translate(0, 0.34, 0) })),
    ...both((s) => [-1, 1].flatMap((q) => [box([0.2, 1.6, 0.2], [s * 1, 1.14, q * 0.86], OAK)])),
    ...gable(2.5, 2.3, 1.88, 1.05, CRIMSON), ...pole([0.85, 2.2, 0], 1.75, ROYAL, WHITE), ...both((s) => torch(s * 0.78, 1.15, 0.95)),
  ];
}
/** a: a white castle with battlements, golden trim and shields. */
function castle(high: boolean): Shape[] {
  const top = high ? 2.3 : 1.95;
  const crest = (z: number): Shape[] => [
    { geometry: placed(new THREE.CylinderGeometry(0.4, 0.4, 0.1, 6).rotateX(Math.PI / 2).scale(0.9, 1.25, 1), [0, top - 0.1, z]), color: GOLD, ...BRASS },
    { geometry: placed(new THREE.CylinderGeometry(0.33, 0.33, 0.14, 6).rotateX(Math.PI / 2).scale(0.9, 1.25, 1), [0, top - 0.1, z]), color: ROYAL, ...CLOTH },
    box([0.09, 0.6, 0.17], [0, top - 0.1, z], WHITE, CLOTH), box([0.42, 0.09, 0.17], [0, top - 0.02, z], WHITE, CLOTH),
  ];
  return [
    ...foot(PALE), ...wall(1.95, top, 1.75, 0.34, PALE), ...gate(0.86, 1.02, 0x46587c, GOLD).map((s) => ({ ...s, geometry: s.geometry.translate(0, 0.34, 0) })),
    box([2.2, 0.16, 2], [0, top + 0.36, 0], GOLD, BRASS), ...merlons(2.15, 1.95, top + 0.42, WHITE),
    // round towers at the corners
    ...both((s) => [-1, 1].flatMap((q): Shape[] => {
      const h = top + (q < 0 && high ? 1.15 : 0.35);
      const [x, z] = [s * 1.02, q * 0.9];
      return [
        rod([x, 0.2, z], [x, h, z], 0.36, 0.3, PALE, ROCK, 9), rod([x, h, z], [x, h + 0.16, z], 0.38, 0.4, GOLD, BRASS, 9),
        { geometry: placed(new THREE.ConeGeometry(0.44, high ? 0.95 : 0.7, 9), [x, h + 0.16 + (high ? 0.47 : 0.35), z]), color: ROYAL, ...CLOTH },
      ];
    })),
    ...crest(0.95), ...crest(-0.95),
    ...pole([0, top + 0.4, 0], high ? 2.3 : 1.6, WHITE, GOLD, high ? 1.35 : 1.1),
    ...(high ? both((s) => moved(drape(0.42, 1.15, ROYAL, GOLD), [s * 0.68, 2.15, 0.93])) : []),
  ];
}
/** b: a stockade of sharpened logs around a hut covered with hides; skulls, tusks, crossed axes. */
function stockade(high: boolean): Shape[] {
  const n = high ? 22 : 18;
  const logs = around(n, (i) => {
    const h = 1.5 + (i % 3) * 0.16 + (high ? 0.25 : 0);
    const a = (i / n) * Math.PI * 2;
    if (Math.abs(Math.sin(a)) < 0.36) return []; // the gate before and behind
    return [rod([0, 0.1, 1.24], [0, h, 1.24], 0.17, 0.15, i % 2 ? LOG : OAK), { geometry: new THREE.ConeGeometry(0.155, 0.36, 6).translate(0, h + 0.18, 1.24), color: 0xc0a070, ...TIMBER }];
  });
  const tusk = (s: number, z: number): Shape[] => { const p: V3[] = [[s * 0.55, 0.2, z], [s * 0.82, 1.05, z + Math.sign(z) * 0.12], [s * 0.6, 1.85, z], [s * 0.2, 2.2, z]]; return p.slice(1).map((b, i) => rod(p[i], b, 0.15 - i * 0.04, 0.11 - i * 0.045, 0xe8dcc0, { rough: 0.5, glow: 0.16 }, 7)); };
  const skull = (at: V3): Shape[] => [
    { geometry: placed(new THREE.IcosahedronGeometry(0.24, 1).scale(0.95, 1, 1.05), at), color: 0xe8dcc0, rough: 0.6, glow: 0.14 },
    ...[-0.09, 0.09].map((x) => box([0.09, 0.09, 0.06], [at[0] + x, at[1], at[2] + Math.sign(at[2]) * 0.23], high ? 0xff4a20 : 0x140c0c, { glow: high ? 2.2 : 0 })),
  ];
  return [
    { geometry: new THREE.CylinderGeometry(1.42, 1.5, 0.24, 14).translate(0, 0.12, 0), color: 0x4a3c34, ...ROCK }, ...logs, ...gate(0.92, 1.1, LOG, 0x8a5a34),
    { geometry: new THREE.CylinderGeometry(0.98, 1.02, 1.7, 9).translate(0, 0.95, 0), color: 0x6a4a32, ...TIMBER },
    { geometry: new THREE.ConeGeometry(1.38, high ? 1.75 : 1.35, 9, 1).translate(0, 1.75 + (high ? 0.87 : 0.67), 0), color: high ? 0x7a1812 : 0x8a4028, ...CLOTH },
    ...around(9, () => rod([0, 1.72, 1.36], [0, 1.75 + (high ? 1.95 : 1.5), -0.12], 0.05, 0.04, OAK)),
    ...both((s) => [...tusk(s, 1.12), ...tusk(s, -1.12)]), ...skull([0, 2.05, 1.3]), ...skull([0, 2.05, -1.3]),
    ...crossed(high ? 3 : 2.75, 0.86, () => moved(axe({ size: high ? 1.15 : 0.95, iron: 0x5a3a36, edge: high ? 0xff5a30 : 0xffc8a8, glow: high ? 1.2 : 0.4, double: high })(), [0, -0.5, 0])),
    ...pole([0, high ? 3.3 : 2.9, 0], 1.3, BLOOD, 0x1c1014, high ? 1.3 : 1),
    ...(high ? both((s) => torch(s * 1.12, 1.75, 0.62)) : []),
  ];
}
/** c: a slender green hall with swept eaves, racks of spears and a golden dragon on the ridge. */
function hall(high: boolean): Shape[] {
  const eaves = (w: number, y: number, h: number): Shape[] => [
    { geometry: new THREE.ConeGeometry(w, h, 4, 1).rotateY(Math.PI / 4).translate(0, y + h / 2, 0), color: JADE, rough: 0.7, glow: 0.14 },
    // the corners turn up
    ...around(4, () => rod([0, y + 0.02, w - 0.18], [0, y + 0.36, w + 0.24], 0.1, 0.03, GOLD, BRASS), Math.PI / 4),
    box([w * 1.42, 0.1, w * 1.42], [0, y, 0], GOLD, BRASS),
  ];
  const spear = (): Shape[] => [rod([0, -0.75, 0], [0, 0.85, 0], 0.04, 0.035, OAK), { geometry: new THREE.ConeGeometry(0.1, 0.42, 4).translate(0, 1.05, 0), color: high ? 0x9cffd0 : 0xe4eef0, rough: 0.25, metal: 0.3, glow: high ? 1.1 : 0.4 }];
  const y = high ? 3.05 : 1.95;
  const dragon = (): Shape[] => {
    const p: V3[] = Array.from({ length: 9 }, (_, i): V3 => [-0.95 + i * 0.24, y + 1.02 + Math.sin(i * 1.15) * 0.2 + (i > 6 ? (i - 6) * 0.18 : 0), 0]);
    const [hx, hy] = p[8];
    return [
      ...p.slice(1).map((b, i) => rod(p[i], b, 0.06 + i * 0.012, 0.072 + i * 0.012, GOLD, BRASS)),
      ...p.slice(1, 8).map((b): Shape => ({ geometry: placed(new THREE.ConeGeometry(0.08, 0.26, 4), [b[0], b[1] + 0.19, 0]), color: 0x7dffb8, rough: 0.4, glow: 0.9 })),
      { geometry: placed(new THREE.ConeGeometry(0.17, 0.52, 5).rotateZ(-Math.PI / 2 - 0.15), [hx + 0.24, hy + 0.05, 0]), color: GOLD, ...BRASS },
      ...[-0.08, 0.08].map((z) => rod([hx, hy + 0.1, z], [hx - 0.34, hy + 0.42, z * 2.4], 0.05, 0.015, 0xf0e4c8, BRASS)),
      ...[-0.1, 0.1].map((z) => box([0.08, 0.08, 0.05], [hx + 0.14, hy + 0.13, z], 0xfff0a0, { glow: 2.4 })),
    ];
  };
  return [
    ...foot(0x5c6a66), ...wall(1.85, 1.5, 1.7, 0.34, 0x7c8a84), ...gate(0.84, 1.02, 0x23604a, GOLD).map((s) => ({ ...s, geometry: s.geometry.translate(0, 0.34, 0) })),
    ...both((s) => [-1, 1].map((q) => rod([s * 0.98, 0.3, q * 0.9], [s * 0.98, 1.9, q * 0.9], 0.12, 0.12, 0x9a3a24, { rough: 0.7, glow: 0.12 }, 8))),
    ...eaves(1.62, 1.9, 0.85),
    ...(high ? [box([1.25, 0.75, 1.25], [0, 2.62, 0], 0x7c8a84, ROCK), ...[0, Math.PI].flatMap((t) => moved([box([0.5, 0.34, 0.06], [0, 2.7, 0.64], 0xffc060, { glow: 1.3 })], [0, 0, 0], [0, t, 0])), ...eaves(1.25, 3, 0.95), ...dragon()] : []),
    // spears stand ready on both sides
    ...both((s) => [box([0.12, 0.1, 1.5], [s * 1.18, 0.95, 0], OAK), ...[-0.55, -0.18, 0.18, 0.55].flatMap((z) => moved(spear(), [s * 1.2, 1.05, z], [0, 0, -s * 0.1]))]),
    ...(high ? [] : pole([0, 2.7, 0], 1.45, JADE, GOLD, 1.1)), ...(high ? both((s) => moved(drape(0.36, 1.1, JADE, GOLD), [s * 0.66, 1.85, 0.95])) : []),
  ];
}

/** 兵營: nobody shoots here. What it does is on the road: render/soldiers.ts. */
export const barracks: TowerLook = {
  accent: CRIMSON,
  assemble(w: Workshop, level, branch): Model {
    const root = new THREE.Group();
    const high = level > 2;
    const parts = branch === 'a' ? castle(high) : branch === 'b' ? stockade(high) : branch === 'c' ? hall(high) : house();
    const mesh = w.solid(...parts);
    mesh.scale.setScalar(high ? 1.12 : branch ? 1.06 : 1);
    root.add(mesh);
    return { root, parts: {}, spin: [], muzzles: [new THREE.Vector3(0, 1.4, 1)], crew: [] };
  },
  // smoke from the hearth
  live({ fx }, v, dt) {
    if (Math.random() < dt * 1.6) fx.smoke.spawn({ x: v.tower.x - 0.5, y: 2.9, z: v.tower.z - 0.3, vx: 0.15, vy: 0.8, life: 2.2, size: 0.3, endSize: 1, color: HEARTH, alpha: 0.16, fadeIn: 0.3 });
  },
};
const HEARTH = new THREE.Color(0.16, 0.15, 0.16);
