import type * as THREE from 'three/webgpu';
import type { Hold } from '../characters';
import type { EnemyLook } from './look';
import { BONE, CLOTH, STEEL, WOOD, ball, both, chain, crescent, cyl, dome, drape, gem, horn, lit, of, plate, put, ring, sheet, streamer, type P3 } from './shapes';

/** The floating ones: no legs, a tail of torn mist, light instead of cloth, arms stretched out for the living. */
const REACH: Hold[] = [{ clip: '1H_Ranged_Aiming', at: 0.2, bones: /(arm|wrist|hand|handslot)r$/ }, { clip: 'Spellcast_Raise', at: 1, bones: /(arm|wrist|hand|handslot)l$/ }];
const SOLID = { ghost: false };
/** shroud and tail; the tail tapers off behind */
const shroud = (color: number, wide: number, trail: number, rag: number) => [
  ...of(color, { ...CLOTH, wave: 0.1 }, put(drape({ top: 0.24, bottom: wide, height: 1.0, cols: 14, rows: 4, rag, fold: 0.06, flare: 0.7, trail: trail * 0.4 }), [0, 0.26, 0])),
  ...of(color, { ...CLOTH, wave: 0.22 }, put(drape({ top: 0.36, bottom: 0.06, height: 1.35, cols: 9, rows: 6, rag: 0.5, flare: 1.1, trail }), [0, -0.1, 0])),
];
/** on a forearm: a wide torn sleeve, open towards the hand */
const sleeve = (color: number, wide = 0.27) => of(color, { ...CLOTH, wave: 0.05 }, put(drape({ top: 0.1, bottom: wide, height: 0.52, cols: 9, rows: 2, rag: 0.55 }), [0, -0.08, 0], [Math.PI, 0, 0]));
const claws = (color: number, glow: number, length: number) => of(color, { ...BONE, glow }, ...[-0.09, 0, 0.09].map((z) => horn([[0, 0.02, z], [0.0, length * 0.5, z * 1.8], [-0.1, length, z * 2.2]], 0.035, { sides: 4, steps: 3 })));

/** turns a dome into a hood: the opening looks forward, the top runs out into a point that hangs back */
const hood = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
  const p = g.rotateX(-Math.PI / 2).attributes.position;
  for (let i = 0; i < p.count; i++) { const k = Math.max(0, p.getY(i) / 0.58) ** 4; p.setXYZ(i, p.getX(i) * (1 - 0.35 * k), p.getY(i) * 1.05 + 0.3 * k, p.getZ(i) - 0.26 * k); }
  return g.translate(0, 0.47, 0);
};
/** 幽靈: pale blue, a plain hood of thick cloth with nothing in it but darkness and two eyes. */
export const wraith1: EnemyLook = {
  base: 'Skeleton_Rogue',
  sources: [{ file: 'Skeleton_Rogue', include: /Arm/, look: { dye: 0x9cd8ff, dyeFrom: -0.3 } }],
  look: { tint: 0xc8ecff, sat: 0.2, rim: 0x7fd0ff, rimPower: 0.9, ghost: true }, eyes: [2.4, 6, 8], scale: 1.14, head: 0.9, walk: 'Walking_C', height: 2.7, hold: REACH, bend: { head: [-0.25, 0, 0] },
  attach: [
    { shape: () => [
      ...of(0x86ccff, { ...CLOTH, glow: 0.2 }, hood(dome(0.58, 14, 7, 2.3))),
      ...of(0xdcf4ff, { ...CLOTH, glow: 0.3 }, hood(put(ring(0.58 * Math.sin(2.3), 0.055, 14, 4), [0, 0.58 * Math.cos(2.3), 0], [Math.PI / 2, 0, 0]))),
      ...of(0x03050a, CLOTH, put(ball(0.5, 2), [0, 0.47, -0.02], [0, 0, 0], [1, 1.02, 0.84])),
      ...of(0x8fe4ff, lit(6), ...both(put(gem(0.09), [0.17, 0.5, 0.39], [0, 0.4, -0.3], [1.35, 0.85, 0.6]))),
    ], bone: 'head', look: SOLID },
    { shape: () => shroud(0x8cccff, 0.52, 0.9, 0.5), bone: 'chest' },
    { shape: () => sleeve(0x8cccff), bone: 'lowerarmr' }, { shape: () => sleeve(0x8cccff), bone: 'lowerarml' },
  ],
  aura: { color: [0.25, 0.8, 1.5], rate: 12, size: 0.5 },
};

/** The dark inside a skull is only the front half of a ball: seen through the back of a ghost's head, a whole one would look like a second head. */
/** 怨靈: green, a howling skull with wild hair, long claws, iron cuffs with broken chains. */
const GREEN = 0x58ff7a;
export const wraith2: EnemyLook = {
  base: 'Skeleton_Rogue',
  sources: [{ file: 'Skeleton_Rogue', include: /_Head$|Arm/, look: { tint: 0xa8ffb0, sat: 0.1 } }, { file: 'Skeleton_Rogue', include: /_Jaw$/, look: { tint: 0xa8ffb0, sat: 0.1 }, shift: [0, -0.2, 0.05] }, { file: 'Skeleton_Rogue', include: /_Eyes$/ }],
  look: { tint: 0xffffff, sat: 0.2, rim: 0x5fff8a, rimPower: 0.8, ghost: true }, eyes: [3, 8, 1], scale: 1.16, head: 0.95, walk: 'Walking_C', height: 2.75, hold: REACH,
  attach: [
    { shape: () => of(0x020a04, CLOTH, put(dome(0.36, 12, 4), [0, 0.42, -0.03], [Math.PI / 2, 0, 0], [0.92, 0.95, 0.75])), bone: 'head', look: SOLID },
    { shape: () => of(GREEN, { ...CLOTH, wave: 0.16 }, ...[[-0.34, 0.62, 1.2], [-0.2, 0.86, 1.45], [0, 0.95, 1.6], [0.2, 0.86, 1.4], [0.34, 0.62, 1.15], [0, 0.55, 1.2]].map(([x, y, l], i) => put(streamer(0.34, 0.05, l, { drop: 0.35, twist: 0.5, rows: 5, split: 0 }), [x, y, -0.18], [-0.35 + (i % 2) * 0.35, -x * 1.1, 0]))), bone: 'head' },
    { shape: () => shroud(0x35d860, 0.44, 0.7, 0.8), bone: 'chest' },
    // a chain laid around neck and body like a sash, and one that hangs from each cuff
    { shape: () => of(0x8a948e, STEEL, ...chain([[-0.36, 0.24, 0.05], [-0.24, 0.06, 0.33], [0.08, -0.16, 0.42], [0.36, -0.34, 0.28], [0.46, -0.44, 0]]), ...chain([[-0.36, 0.24, 0.05], [-0.28, 0.1, -0.3], [0.05, -0.14, -0.44], [0.36, -0.34, -0.34], [0.46, -0.44, 0]])), bone: 'chest', look: SOLID },
    ...([['lowerarmr', [[0, 0.25, -0.12], [0.12, 0.2, -0.48], [0.33, 0.05, -0.83]]], ['lowerarml', [[-0.06, 0.25, -0.12], [-0.14, 0.5, -0.28], [-0.3, 0.78, -0.5]]]] as ['lowerarmr' | 'lowerarml', P3[]][]).map(([bone, path]) => ({ shape: () => of(0x8a948e, STEEL, put(cyl(0.125, 0.125, 0.13, 7), [0, 0.25, 0]), ...chain(path, 0.055)), bone, look: SOLID })),
    { shape: () => claws(0xd8ffd8, 0.4, 0.62), bone: 'handr' }, { shape: () => claws(0xd8ffd8, 0.4, 0.62), bone: 'handl' },
    { shape: () => sleeve(0x35d860, 0.2), bone: 'lowerarmr' }, { shape: () => sleeve(0x35d860, 0.2), bone: 'lowerarml' },
  ],
  aura: { color: [0.2, 1.5, 0.35], rate: 14, size: 0.5 },
};

/** 噬魂厲鬼: fuchsia, a skull with two long straight horns, torn wings and a scythe. */
const HOT = 0xff38c8;
const wing = () => {
  const tips: P3[] = [[0.5, 0.95, -0.25], [1.5, 1.15, -0.5], [1.85, 0.35, -0.65], [1.5, -0.45, -0.6], [0.85, -0.85, -0.45], [0.2, -0.6, -0.25]];
  const root: P3 = [0.12, 0.12, -0.2];
  const mid = (a: P3, b: P3, k: number): P3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  return tips.slice(1).map((b, i) => sheet(2, 3, (u, v) => { const a = tips[i]; const p = mid(mid(root, a, v), mid(root, b, v), u); const cut = u > 0.4 && u < 0.6 ? 1 - 0.3 * v : 1; return mid(root, p, cut); }));
};
export const wraith3: EnemyLook = {
  base: 'Skeleton_Rogue',
  sources: [{ file: 'Skeleton_Rogue', include: /_Head$|_Jaw$|Arm/, look: { tint: 0xffa8e4, sat: 0.1 } }, { file: 'Skeleton_Rogue', include: /_Eyes$/ }],
  look: { tint: 0xffffff, sat: 0.2, rim: 0xff50d0, rimPower: 0.9, ghost: true }, eyes: [9, 5, 0.6], scale: 1.3, head: 0.88, walk: 'Walking_C', height: 3.1, hold: [{ clip: 'Cheer', at: 0.4, bones: /(arm|wrist|hand|handslot)r$/ }, REACH[1]],
  attach: [
    { shape: () => [
      ...of(0x0c0206, CLOTH, put(dome(0.36, 12, 4), [0, 0.42, -0.04], [Math.PI / 2, 0, 0], [0.95, 1.1, 0.75])),
      ...of(0x2a0a26, { rough: 0.5, glow: 0.5 }, ...both(horn([[0.24, 0.78, 0.1], [0.38, 1.1, 0.02], [0.44, 1.5, -0.22], [0.62, 1.95, -0.62]], 0.14, { sides: 6, steps: 7 }))),
    ], bone: 'head', look: SOLID },
    { shape: () => shroud(HOT, 0.5, 1.1, 0.8), bone: 'chest' },
    { shape: () => of(0xd81ca8, { ...CLOTH, wave: 0.1 }, ...wing().flatMap((g) => both(g))), bone: 'chest', scale: 0.86 },
    { shape: () => of(0x2a0a26, { rough: 0.5, glow: 0.5 }, ...([[0.5, 0.95, -0.25], [1.5, 1.15, -0.5], [1.85, 0.35, -0.65], [1.5, -0.45, -0.6]] as P3[]).flatMap((p) => both(horn([[0.12, 0.12, -0.2], [p[0] * 0.5, p[1] * 0.5 + 0.12, p[2] * 0.6], p], 0.05, { sides: 4, steps: 4 })))), bone: 'chest', scale: 0.86, look: SOLID },
    { shape: () => sleeve(HOT, 0.24), bone: 'lowerarmr' }, { shape: () => sleeve(HOT, 0.24), bone: 'lowerarml' },
    { shape: () => [
      ...of(0x2a141c, WOOD, put(cyl(0.035, 0.045, 2.5, 6), [0, 0.35, 0])),
      ...of(0xd8d0dc, STEEL, put(plate(crescent(1.05, 0.26, 0.15, 1.75, 9), 0.05, 0.02), [-0.1, 0.62, 0])),
      ...of(0xff60d0, lit(2.2), put(plate(crescent(1.09, 0.06, 0.15, 1.75, 9), 0.035), [-0.1, 0.62, 0])),
    ], bone: 'handslotr', look: SOLID, turn: [0, -1.5, 0] },
  ],
  aura: { color: [1.5, 0.16, 1.1], rate: 18, size: 0.55 },
};
