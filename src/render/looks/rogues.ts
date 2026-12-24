import type { EnemyLook } from './look';
import { CLOTH, GOLD, STEEL, around, belt, both, box, crescent, cyl, horn, lathe, lit, of, plate, put, ring, rod, streamer } from './shapes';

/** The fast ones: small, bent forward, running; something always flies behind them. */
const BONES_ONLY = /_(Head|Jaw|Eyes)$/;

/** 骷髏盜賊: a teal hood, two bright daggers and a patched sack full of loot, nearly as big as himself. */
const dagger = () => [
  ...of(0xe8eef6, STEEL, plate([[-0.06, 0.1], [0.06, 0.1], [0.08, 0.42], [0, 0.72], [-0.05, 0.42]], 0.05, 0.02)),
  ...of(0xe0b040, GOLD, put(box(0.24, 0.06, 0.09), [0, 0.1, 0])),
  ...of(0x3a2a20, CLOTH, cyl(0.04, 0.045, 0.24, 6)),
];
export const rogue1: EnemyLook = {
  base: 'Skeleton_Rogue',
  sources: [{ file: 'Skeleton_Rogue', include: BONES_ONLY }, { file: 'Skeleton_Rogue', include: /Arm|Leg|Body|Hood/, look: { dye: 0x0fa89c, dyeGain: 2.2, dyeFrom: 0.34 } }],
  look: { tint: 0xeee6dc, sat: 0.6, rim: 0x40e0d0, rimPower: 0.5 }, eyes: [4.5, 3.4, 0.6], scale: 0.92, head: 0.8, walk: 'Running_C', height: 1.85, bend: { spine: [0.22, 0, 0], head: [-0.25, 0, 0] },
  attach: [
    { shape: dagger, bone: 'handslotr' }, { shape: dagger, bone: 'handslotl' },
    { shape: () => [
      // the sack stands upright on his bent back: folds run up to the tied neck
      ...of(0xd8a850, CLOTH, put(lathe([[0.04, -0.48], [0.32, -0.45], [0.5, -0.22], [0.48, 0.02], [0.3, 0.26], [0.13, 0.4]], 9), [0, 0, 0], [0, 0, 0], [1, 1, 0.9]), lathe([[0.13, 0.4], [0.28, 0.58], [0.24, 0.6], [0.1, 0.46]], 9)),
      ...of(0x6a3f1c, CLOTH, put(ring(0.15, 0.05, 9, 4), [0, 0.41, 0], [Math.PI / 2, 0, 0]), ...around(5, () => rod([0, 0.38, 0.17], [0, 0.0, 0.47], 0.02, 4), 0.3, Math.PI * 2 + 0.3)),
      ...of(0xa8431e, CLOTH, put(plate([[-0.14, -0.15], [0.15, -0.12], [0.13, 0.16], [-0.16, 0.12]], 0.05), [0.02, -0.12, -0.46], [0, Math.PI, 0.1])),
      ...of(0xffd040, { ...GOLD, glow: 0.7 }, ...([[0.1, 0.6, 0.04, 0.5], [-0.09, 0.62, 0.06, 1.1], [0, 0.64, -0.09, 2]] as const).map(([x, y, z, k]) => put(cyl(0.11, 0.11, 0.035, 8), [x, y, z], [k, k, 0]))),
    ], bone: 'chest', at: [0, -0.4, -0.52], turn: [-0.95, 0, 0] },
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

/** 影刃宗師: black from head to foot, a long white mane, glowing horns; runs with his arms stretched back, a great moon blade in each hand. */
const NEON = 0xb23cff;
const BLACK = 0x1c1726;
const moonBlade = () => [
  ...of(0xdcdcf0, { ...STEEL, glow: 0.12 }, plate(crescent(0.8, 0.36, -1.25, 1.25, 10), 0.07, 0.03)),
  ...of(NEON, lit(1.9), plate(crescent(0.85, 0.09, -1.25, 1.25, 10), 0.04)),
  ...of(0x3a2458, CLOTH, rod([0.26, -0.75, 0], [0.26, 0.75, 0], 0.045, 6)),
].map((s) => ({ ...s, geometry: s.geometry.translate(-0.2, 0, 0) }));
export const rogue3: EnemyLook = {
  base: 'Skeleton_Rogue',
  sources: [{ file: 'Skeleton_Rogue', include: BONES_ONLY, look: { tint: 0xd8d0e8 } }, { file: 'Skeleton_Rogue', include: /Arm|Leg|Body/, look: { tint: 0x6a6080, dye: 0x2a2140, dyeFrom: 0.1 } }],
  look: { tint: 0xf4ecdc, sat: 0.4, rim: NEON, rimPower: 0.8 }, eyes: [4.5, 0.8, 7], scale: 1.06, head: 0.78, walk: 'Running_C', height: 2.2,
  hold: [{ clip: '1H_Ranged_Aiming', at: 0.2, bones: /(arm|wrist|hand|handslot)r$/ }, { clip: 'Block_Hit', at: 0.1, bones: /(arm|wrist|hand|handslot)l$/ }],
  bend: { spine: [0.24, 0, 0], head: [-0.16, 0, 0], upperarmr: [0, -0.8, 0], upperarml: [0, 0.8, 0] },
  attach: [
    { shape: () => [
      ...of(BLACK, { rough: 0.6, glow: 0.3 }, put(belt(0.53, 0, 1.36, 12, 4), [0, 0.5, 0]), put(belt(0.51, 1.95, 2.9, 12, 2), [0, 0.5, 0])),
      ...of(0xf2ecff, { ...CLOTH, glow: 0.22, wave: 0.14 }, ...([[0, 0.92, 2.0, 0.2], [0.17, 0.78, 1.6, 0.16], [-0.17, 0.78, 1.7, 0.16], [0.08, 0.6, 1.25, 0.13], [-0.09, 0.62, 1.35, 0.13]] as const).map(([x, y, l, r]) => horn([[x * 0.6, y, -0.2], [x, y + 0.12, -0.55], [x * 1.4, y + 0.02, -0.4 - l * 0.5], [x * 1.9, y - 0.2, -0.4 - l]], r, { sides: 5, steps: 7 }))),
      ...of(0x5a2a90, CLOTH, put(ring(0.2, 0.06, 8, 4), [0, 0.94, -0.42], [0.15, 0, 0])),
      ...of(NEON, lit(1.8), ...both(horn([[0.2, 0.86, 0.36], [0.3, 1.04, 0.5], [0.3, 1.32, 0.52]], 0.08, { sides: 5, steps: 4 }))),
    ], bone: 'head' },
    { shape: () => of(BLACK, { ...CLOTH, glow: 0.3 }, put(ring(0.27, 0.11, 10, 5), [0, 0.24, 0.02], [Math.PI / 2 - 0.2, 0, 0], [1.1, 1, 1])), bone: 'chest' },
    { shape: moonBlade, bone: 'handslotr', turn: [-0.79, -0.11, -0.4] }, { shape: moonBlade, bone: 'handslotl', turn: [-1.55, 0.63, -0.54] },
  ],
  aura: { color: [0.55, 0.12, 1.2], rate: 10, size: 0.34 },
};
