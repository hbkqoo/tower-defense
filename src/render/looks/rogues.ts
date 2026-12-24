import type { EnemyLook } from './look';
import { CLOTH, GOLD, STEEL, ball, belt, both, box, cone, crescent, cyl, gem, lit, of, plate, put, ring, sheet, streamer } from './shapes';

/** The fast ones: small, bent forward, running; something always flies behind them. */
const BONES_ONLY = /_(Head|Jaw|Eyes)$/;

/** 骷髏盜賊: a grey-violet hood, two daggers and a sack full of loot. */
export const rogue1: EnemyLook = {
  base: 'Skeleton_Rogue',
  sources: [{ file: 'Skeleton_Rogue', include: BONES_ONLY }, { file: 'Skeleton_Rogue', include: /Arm|Leg|Body|Hood|Cape/, look: { dye: 0xa79ad0, dyeGain: 2.6, dyeFrom: 0.34 } }],
  look: { tint: 0xeee6dc, sat: 0.6, rim: 0x9a90d8, rimPower: 0.55 }, eyes: [4.5, 3.4, 0.6], scale: 0.88, head: 0.8, walk: 'Running_C', height: 1.8, bend: { spine: [0.22, 0, 0], head: [-0.25, 0, 0] },
  attach: [
    { prop: 'Skeletons/Skeleton_Blade', bone: 'handslotr', scale: 0.72 }, { prop: 'Skeletons/Skeleton_Blade', bone: 'handslotl', scale: 0.72 },
    { shape: () => [
      ...of(0xc4a86c, CLOTH, put(ball(0.46), [0, 0, 0], [0.3, 0.2, 0], [1, 0.95, 0.85]), put(cone(0.2, 0.34, 7), [0.05, 0.48, 0.1], [Math.PI, 0, 0.2])),
      ...of(0x5a3d22, CLOTH, put(ring(0.13, 0.04, 8, 4), [0.05, 0.38, 0.06], [Math.PI / 2 - 0.1, 0, 0])),
      ...of(0xffc83a, { ...GOLD, glow: 0.5 }, ...[[0.2, 0.42, 0.1, 0.4], [-0.1, 0.5, 0.16, 1.2], [0.02, 0.56, -0.02, 2]].map(([x, y, z, a]) => put(cyl(0.1, 0.1, 0.03, 8), [x, y, z], [a, a, 0]))),
    ], bone: 'chest', at: [0.1, -0.02, -0.56] },
  ],
};

/** 骷髏刺客: wrapped in crimson, a slit for the eyes, a long scarf in the wind, curved blades. */
const sabre = () => [
  ...of(0xe4e8f0, STEEL, plate([[-0.04, 0.12], [0.08, 0.12], [0.2, 0.5], [0.24, 0.9], [0.14, 1.4], [0.04, 0.94], [0, 0.5]], 0.06, 0.03)),
  ...of(0x3a1014, CLOTH, cyl(0.045, 0.05, 0.36, 6)),
  ...of(0xd8a040, GOLD, put(box(0.26, 0.06, 0.12), [0.02, 0.15, 0])),
];
const RED = 0xd01820;
export const rogue2: EnemyLook = {
  base: 'Skeleton_Rogue',
  sources: [{ file: 'Skeleton_Rogue', include: BONES_ONLY }, { file: 'Skeleton_Rogue', include: /Arm|Leg|Body/, look: { dye: 0xb0141c, dyeFrom: 0.2 } }],
  look: { tint: 0xf4ecdc, sat: 0.6, rim: 0xff6a58, rimPower: 0.55 }, eyes: [5, 4.4, 1.2], scale: 0.95, head: 0.78, walk: 'Running_C', height: 2, bend: { spine: [0.2, 0, 0], head: [-0.2, 0, 0] },
  attach: [
    { shape: () => [
      ...of(RED, CLOTH, put(belt(0.54, 0, 1.42, 12, 4), [0, 0.5, 0]), put(belt(0.52, 2.0, 2.9, 12, 2), [0, 0.5, 0])),
      ...of(0x4a0a10, CLOTH, put(ring(0.54, 0.05, 12, 4), [0, 0.6, 0], [Math.PI / 2, 0, 0])),
      ...of(0xe8c050, GOLD, put(plate([[-0.2, 0], [0, -0.09], [0.2, 0], [0, 0.17]], 0.06), [0, 0.68, 0.55], [-0.2, 0, 0])),
      ...of(RED, { ...CLOTH, wave: 0.1 }, put(streamer(0.1, 0.16, 0.75, { drop: 0.25 }), [0.08, 0.6, -0.46], [0, 0.3, 0]), put(streamer(0.1, 0.16, 0.6, { drop: 0.35 }), [-0.08, 0.6, -0.46], [0, -0.35, 0])),
    ], bone: 'head' },
    { shape: () => [
      ...of(RED, CLOTH, put(ring(0.27, 0.12, 10, 5), [0, 0.24, 0.02], [Math.PI / 2 - 0.2, 0, 0], [1.1, 1, 1])),
      ...of(RED, { ...CLOTH, wave: 0.2 }, put(streamer(0.3, 0.46, 2.0, { drop: -0.1, rows: 9, split: 0.12 }), [0.14, 0.26, -0.24], [0.1, 0.16, 0.1]), put(streamer(0.26, 0.4, 1.55, { drop: 0.15, rows: 8, split: 0.14 }), [-0.12, 0.22, -0.24], [0.1, -0.2, -0.2])),
    ], bone: 'chest' },
    { shape: sabre, bone: 'handslotr' }, { shape: () => sabre().map((s) => ({ ...s, geometry: s.geometry.rotateY(Math.PI) })), bone: 'handslotl' },
  ],
};

/** 影刃宗師: a black shadow under a wide pointed hat; neon edges, a crescent blade on each arm. */
const NEON = 0xb23cff;
const BLACK = 0x17131f;
const crescentBlade = (r: number, width: number) => [
  ...of(0x2a2236, STEEL, plate(crescent(r, width, -1.25, 1.25, 10), 0.07, 0.02)),
  ...of(NEON, lit(2.2), plate(crescent(r + 0.04, 0.07, -1.25, 1.25, 10), 0.04)),
];
export const rogue3: EnemyLook = {
  base: 'Skeleton_Rogue',
  sources: [{ file: 'Skeleton_Rogue', include: BONES_ONLY, look: { tint: 0x8a80a0 } }, { file: 'Skeleton_Rogue', include: /Arm|Leg|Body/, look: { tint: 0x4a4458, dye: 0x201a30, dyeFrom: 0.1 } }],
  look: { tint: 0xf4ecdc, sat: 0.4, rim: NEON, rimPower: 0.9 }, eyes: [4.5, 0.8, 7], scale: 1.02, head: 0.78, walk: 'Running_C', height: 2.25, bend: { spine: [0.24, 0, 0], head: [-0.16, 0, 0] },
  attach: [
    { shape: () => [
      ...of(BLACK, { rough: 0.55, glow: 0.4 }, put(cone(0.86, 0.66, 10), [0, 1.0, 0])),
      ...of(0x0b0912, CLOTH, put(cone(0.85, 0.1, 10), [0, 0.66, 0], [Math.PI, 0, 0])),
      ...of(NEON, lit(2), put(ring(0.86, 0.03, 10, 4), [0, 0.67, 0], [Math.PI / 2, 0, 0]), put(gem(0.08, 1.5), [0, 1.36, 0])),
      ...of(BLACK, CLOTH, put(belt(0.49, 2.0, 2.9, 10, 2), [0, 0.5, 0])),
    ], bone: 'head' },
    { shape: () => [
      ...of(0x1d1828, { ...CLOTH, wave: 0.16, glow: 0.5 }, put(streamer(0.4, 0.5, 1.5, { drop: 0.5, twist: 0.2, split: 0.3 }), [0.24, 0.05, -0.28], [0, 0.22, 0]), put(streamer(0.4, 0.5, 1.5, { drop: 0.5, twist: -0.2, split: 0.3 }), [-0.24, 0.05, -0.28], [0, -0.22, 0])),
      ...of(NEON, { ...lit(1.6), wave: 0.16 }, ...both(sheet(1, 6, (u, v) => [0.24 + Math.sin(0.22) * -1.5 * v + (0.2 + 0.05 * v) + (u - 0.5) * 0.06, 0.06 - 0.5 * v, -0.28 - Math.cos(0.22) * 1.5 * v]))),
    ], bone: 'chest' },
    // two great crescents on his back, like the wings of a beetle
    { shape: () => crescentBlade(1.0, 0.42).flatMap((s) => both(put(put(s.geometry, [0.32, 0, 0], [0, 0, -0.3]), [0, 0.3, -0.34], [-1.95, 0, 0])).map((geometry) => ({ ...s, geometry }))), bone: 'chest' },
    ...(['handslotr', 'handslotl'] as const).map((bone) => ({ shape: () => crescentBlade(0.62, 0.22), bone, at: [-0.5, 0.25, 0] as [number, number, number], turn: [0, 0, 0.5] as [number, number, number] })),
  ],
  aura: { color: [0.55, 0.12, 1.2], rate: 14, size: 0.34 },
};
