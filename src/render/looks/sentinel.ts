import type { Hold, Recipe } from '../characters';
import { CLOTH, GOLD, STEEL, ball, both, box, cone, cyl, dome, drape, even, lit, of, plate, put, ring } from './shapes';

const WHITE = 0xb4ab98;
const DARK = 0x6a6470;
const SUN = 0xe8b040;
const LIGHT = 0xffb648;
const GUARD: Hold = { clip: 'Block_Hit', at: 0.1, bones: /(arm|wrist|hand|handslot)l$/ };

/** 聖殿守衛: a giant in white and gold, twice as broad as the dead he stops. A wall of a shield with a burning sun on it, a shining sword, wings on the helmet. */
export const SENTINEL: Recipe = {
  base: 'Knight',
  sources: [{ file: 'Knight', include: /Arm|Leg|Body/, look: { tint: 0xb8ab90, dye: 0xa87420, sat: 0.4, metal: 0.4 }, thick: 1.3 }],
  look: { tint: 0xffffff, sat: 0.8, rim: 0xffb850, rimPower: 0.45 }, eyes: [6, 4, 1.4], scale: 1.72, head: 0.78, hold: [GUARD],
  attach: [
    { shape: () => [
      ...of(WHITE, STEEL, put(cyl(0.44, 0.54, 0.9, 10), [0, 0.5, 0]), put(dome(0.44, 10, 3), [0, 0.94, 0], [0, 0, 0], [1, 0.8, 1])),
      ...of(SUN, GOLD, put(ring(0.55, 0.06, 12, 4), [0, 0.08, 0], [Math.PI / 2, 0, 0]), put(box(0.14, 0.9, 0.1), [0, 0.5, 0.49]), put(box(0.09, 0.3, 0.7), [0, 1.28, -0.02])),
      ...of(LIGHT, lit(2.6), ...both(put(box(0.24, 0.08, 0.06), [0.2, 0.62, 0.5]))),
      // wings
      ...of(SUN, GOLD, ...both(put(plate([[0, 0], [0.42, 0.34], [0.5, 0.86], [0.26, 0.52], [0.24, 0.72], [0.06, 0.42], [-0.04, 0.5]], 0.06), [0.46, 0.62, -0.06], [0, -0.5, -0.12]))),
    ], bone: 'head' },
    { shape: () => [
      ...of(WHITE, STEEL, ...both(put(dome(0.38, 9, 3), [0.5, 0.12, 0], [0, 0, -0.35], [1.15, 0.9, 1.15]))),
      ...of(SUN, GOLD, ...both(put(ring(0.4, 0.05, 10, 4), [0.52, 0.1, 0], [Math.PI / 2, -0.35, 0])), put(cyl(0.34, 0.42, 0.22, 10), [0, 0.2, 0])),
      ...of(LIGHT, lit(1.6), put(ball(0.13), [0, -0.06, 0.4])),
    ], bone: 'chest' },
    // a white cloak
    { shape: () => of(WHITE, { ...CLOTH, wave: 0.08 }, put(drape({ top: 0.36, bottom: 0.86, height: 1.05, from: Math.PI - 1.3, to: Math.PI + 1.3, cols: 11, rows: 5 }), [0, 0.12, 0])), bone: 'chest' },
    { shape: () => [
      ...of(WHITE, STEEL, plate(even([[0, -1.15], [0.52, -0.7], [0.72, 0.1], [0.72, 0.86], [0.36, 1.02], [0, 1.1]]), 0.12, 0.04)),
      ...of(SUN, GOLD, put(ring(0.36, 0.055, 16, 4), [0, 0.22, 0.09]), ...Array.from({ length: 8 }, (_, i) => put(put(cone(0.09, 0.3, 4), [0, 0.5, 0]), [0, 0.22, 0.09], [0, 0, (i * Math.PI) / 4]))),
      ...of(DARK, STEEL, put(box(0.12, 0.7, 0.06), [0, -0.6, 0.07])),
      ...of(LIGHT, lit(1.8), put(ball(0.22), [0, 0.22, 0.07], [0, 0, 0], [1, 1, 0.45])),
    ], bone: 'handslotl', at: [0.05, 0, 0.26], name: 'shield' },
    { shape: () => [
      ...of(SUN, GOLD, put(box(0.62, 0.1, 0.13), [0, 0.24, 0]), put(ball(0.11), [0, -0.26, 0])),
      ...of(DARK, STEEL, put(cyl(0.05, 0.05, 0.46, 6), [0, 0, 0])),
      ...of(0xfff0c8, { rough: 0.25, metal: 0.3, glow: 0.6 }, put(plate(even([[0, 1.95], [0.13, 1.66], [0.12, 0.26], [0, 0.26]]), 0.06, 0.02))),
    ], bone: 'handslotr', scale: 1.05 },
  ],
};
