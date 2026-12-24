import type { Hold } from '../characters';
import type { EnemyLook } from './look';
import { BONE, CLOTH, GOLD, around, ball, both, box, cyl, drape, even, gem, lit, of, plate, put, ring, strip } from './shapes';

/** The raisers: robes down to the ground, so that they seem to glide, and a tall head gear. Staffs lean outwards, clear of the hats. */
const STAFF: Hold = { clip: 'Unarmed_Idle', at: 0.2, bones: /(arm|wrist|hand|handslot)r$/ };
const OFFER: Hold = { clip: '2H_Melee_Idle', at: 0.2, bones: /(arm|wrist|hand|handslot)l$/ };
const SKULL = /_(Skull|Jaw|Eyes)$/;
const robe = (color: number, bottom = 0.66) => of(color, { ...CLOTH, wave: 0.03 }, put(drape({ top: 0.34, bottom, height: 0.58, cols: 14, rows: 3, rag: 0.12, fold: 0.05, flare: 1.2 }), [0, 0.2, 0]));

/** 死靈法師: the green one with the pointed hat and the skull on his staff. */
export const mage1: EnemyLook = {
  base: 'Skeleton_Mage',
  sources: [{ file: 'Skeleton_Mage', include: SKULL }, { file: 'Skeleton_Mage', include: /Arm|Body|Hat/, look: { dye: 0x2fae4c, dyeFrom: 0.36 } }],
  look: { tint: 0xf0e8d8, sat: 0.6, rim: 0x5fe890, rimPower: 0.6 }, eyes: [0.5, 5.5, 1.2], scale: 1.1, head: 0.82, walk: 'Walking_A', height: 2.8, hold: [STAFF],
  attach: [
    { prop: 'Skeletons/Skeleton_Staff', bone: 'handslotr', at: [0, -0.1, 0.08], turn: [0.5, 0, 0], scale: 1.15 },
    { shape: () => robe(0x257a3a), bone: 'hips' },
    { shape: () => of(0x5dff70, lit(2.4), put(ball(0.13), [0, 1.55, 0.08])), bone: 'handslotr', at: [0, -0.1, 0.08], turn: [0.5, 0, 0] },
  ],
};

/** 死靈祭司: purple, bareheaded in a high collar; candles circle above him, an open book in his hand. */
const VIOLET = 0x7a34d8;
export const mage2: EnemyLook = {
  base: 'Skeleton_Mage',
  sources: [{ file: 'Skeleton_Mage', include: SKULL }, { file: 'Skeleton_Mage', include: /Arm|Body/, look: { dye: 0x7a34d8, dyeFrom: 0.36 } }],
  look: { tint: 0xf0e8d8, sat: 0.6, rim: 0xb880ff, rimPower: 0.65 }, eyes: [3.6, 0.8, 6], scale: 1.18, head: 0.82, walk: 'Walking_A', height: 2.6, hold: [OFFER],
  attach: [
    { shape: () => robe(0x5a24a8, 0.7), bone: 'hips' },
    { shape: () => [
      ...of(VIOLET, CLOTH, put(drape({ top: 0.3, bottom: 0.78, height: -0.78, from: 1.0, to: Math.PI * 2 - 1.0, cols: 9, rows: 2, rag: 0.22, flare: 1.3 }), [0, 0.16, 0])),
      ...of(0xffc24a, GOLD, put(ring(0.33, 0.05, 12, 4), [0, 0.2, 0], [Math.PI / 2, 0, 0]), put(gem(0.1, 1.3), [0, 0.12, 0.36])),
      ...of(VIOLET, { ...CLOTH, wave: 0.06 }, put(drape({ top: 0.34, bottom: 0.72, height: 1.05, from: Math.PI - 1.2, to: Math.PI + 1.2, cols: 8, rows: 3, rag: 0.2, fold: 0.04 }), [0, 0.18, 0])),
    ], bone: 'chest' },
    { shape: () => [
      ...of(0x4a3a52, { rough: 0.4, metal: 0.4 }, put(ring(0.92, 0.025, 24, 4), [0, 0, 0], [Math.PI / 2, 0, 0])),
      ...of(0xf4ead0, BONE, ...around(6, () => put(cyl(0.075, 0.085, 0.3, 6), [0, 0.12, 0.92]))),
      ...of(0xffb040, lit(5), ...around(6, () => put(gem(0.07, 1.9), [0, 0.4, 0.92]))),
    ], bone: 'chest', at: [0, 1.0, 0], name: 'candles' },
    { shape: () => [
      ...of(0x4a1a78, CLOTH, ...both(put(box(0.44, 0.05, 0.6), [0.22, 0, 0], [0, 0, 0.22]))),
      ...of(0xfff2d8, lit(0.5), ...both(put(box(0.4, 0.07, 0.52), [0.21, 0.05, 0], [0, 0, 0.22]))),
      ...of(0xc060ff, lit(3), put(gem(0.09, 1.4), [0, 0.42, 0])),
    ], bone: 'handslotl', at: [0, 0.1, 0.16], turn: [Math.PI / 2, 0, 0] },
  ],
  spin: [{ part: 'candles', axis: 'y', speed: 0.9 }],
};

/** 死靈大主教: white and gold, a tall mitre, a shining sun around it, tilted so that it is seen from above on every way, a crozier. */
const WHITE = 0xf6f0e2;
const AURUM = 0xf0b83c;
export const mage3: EnemyLook = {
  base: 'Skeleton_Mage',
  sources: [{ file: 'Skeleton_Mage', include: SKULL }, { file: 'Skeleton_Mage', include: /Arm|Body/, look: { dye: 0xfff4e0, dyeGain: 2.6, dyeFrom: 0.2 } }],
  look: { tint: 0xf4ecdc, sat: 0.6, rim: 0xffe0a0, rimPower: 0.6 }, eyes: [6, 4, 0.8], scale: 1.28, head: 0.8, walk: 'Walking_A', height: 3.5, hold: [STAFF],
  attach: [
    { shape: () => [...robe(WHITE, 0.74), ...of(AURUM, { ...GOLD, wave: 0.03 }, put(drape({ top: 0.7, bottom: 0.76, height: 0.1, cols: 14, rows: 1, fold: 0.05 }), [0, -0.24, 0])), ...of(AURUM, { ...GOLD, wave: 0.02 }, put(strip(0.24, 0.3, 0.6, { cols: 2 }), [0, 0.18, 0.5], [-0.35, 0, 0]))], bone: 'hips' },
    { shape: () => [
      ...of(WHITE, { ...CLOTH, glow: 0.06 }, put(plate(even([[0, 0], [0.42, 0], [0.56, 0.5], [0, 1.24]]), 0.5, 0.16), [0, 0.66, -0.02])),
      ...of(AURUM, { ...GOLD, glow: 0.2 }, put(box(0.12, 1.02, 0.06), [0, 1.18, 0.24]), put(box(0.5, 0.12, 0.06), [0, 1.24, 0.24]), put(box(0.12, 1.02, 0.06), [0, 1.18, -0.28]), put(cyl(0.5, 0.48, 0.17, 12), [0, 0.7, 0]), put(ball(0.09, 0), [0, 1.94, 0])),
      ...of(WHITE, { ...CLOTH, wave: 0.05 }, ...both(put(strip(0.14, 0.18, 0.7), [0.16, 0.66, -0.48], [0, Math.PI, 0]))),
    ], bone: 'head' },
    { shape: () => [
      ...of(WHITE, { ...CLOTH, wave: 0.05 }, put(drape({ top: 0.32, bottom: 0.78, height: 1.15, from: Math.PI - 1.75, to: Math.PI + 1.75, cols: 10, rows: 3, fold: 0.04, flare: 0.8 }), [0, 0.24, 0])),
      ...of(AURUM, GOLD, put(ring(0.33, 0.07, 12, 4), [0, 0.22, 0], [Math.PI / 2, 0, 0]), put(plate(even([[0, -0.32], [0.17, -0.1], [0.12, 0.16]]), 0.05), [0, 0.06, 0.4])),
    ], bone: 'chest' },
    { shape: () => [
      ...of(0xffc040, lit(0.85), ring(0.86, 0.045, 28, 4), ring(0.67, 0.025, 24, 4)),
      ...of(0xffcf70, lit(0.7), ...Array.from({ length: 12 }, (_, i) => put(plate([[-0.08, 0.88], [0.08, 0.88], [0, i % 2 ? 1.12 : 1.32]], 0.04), [0, 0, 0], [0, 0, (i / 12) * Math.PI * 2]))),
    ], bone: 'chest', at: [0, 1.46, -0.24], turn: [-1, 0, 0], name: 'halo' },
    { shape: () => [
      ...of(AURUM, GOLD, put(cyl(0.04, 0.045, 2.2, 6), [0, 0.35, 0]), put(ball(0.09, 0), [0, 1.42, 0]), put(ring(0.27, 0.05, 12, 5), [0.14, 1.74, 0])),
      ...of(0xffe080, lit(2), put(gem(0.11, 1.3), [0.14, 1.74, 0])),
    ], bone: 'handslotr', turn: [0.3, 0, 0] },
  ],
  spin: [{ part: 'halo', axis: 'z', speed: 0.35 }],
};
