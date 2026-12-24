import type { Hold } from '../characters';
import type { EnemyLook } from './look';
import { BONE, CLOTH, GOLD, STEEL, WOOD, around, ball, belt, both, box, cone, cyl, dome, even, gem, horn, lit, of, plate, put, ring, strip } from './shapes';

/** The heavy ones: broad, slow, a big shield held in front. The shield breaks first and then disappears ('shield'). */
const GUARD: Hold = { clip: 'Block_Hit', at: 0.1, bones: /(arm|wrist|hand|handslot)l$/ };
const SHOULDERED: Hold = { clip: 'Cheer', at: 0.4, bones: /(arm|wrist|hand|handslot)r$/ };
const SKULL = /_(Head|Jaw|Eyes)$/;

/** 骷髏戰士: horned helmet, fur collar, axe and a round wooden shield, all rust brown. */
export const warrior1: EnemyLook = {
  base: 'Skeleton_Warrior',
  sources: [{ file: 'Skeleton_Warrior', include: SKULL }, { file: 'Skeleton_Warrior', include: /Arm|Leg|Body/, look: { dye: 0xc05a1c, tint: 0xf0dccc, dyeFrom: 0.42, metal: 0.25 } }, { file: 'Skeleton_Warrior', include: /Helmet/, look: { dye: 0xf0dcb0, tint: 0xe8a070, dyeFrom: 0.42, metal: 0.3 } }],
  look: { tint: 0xf4ecdc, sat: 0.7, rim: 0xff9a50, rimPower: 0.45 }, eyes: [5, 1.6, 0.2], scale: 1.22, head: 0.8, walk: 'Walking_B', height: 2.75, hold: [GUARD],
  attach: [
    { prop: 'Skeletons/Skeleton_Axe', bone: 'handslotr', scale: 1.2 },
    { shape: () => [
      ...of(0x8a4a20, CLOTH, ...around(11, (i) => put(cone(0.17, 0.46, 5), [0, 0.13, 0.36], [-0.75 - (i % 2) * 0.25 + Math.PI, 0, 0]))),
      ...of(0xb8662a, CLOTH, ...around(9, (i) => put(cone(0.14, 0.34, 5), [0, 0.24, 0.27], [-0.95 - (i % 2) * 0.2 + Math.PI, 0, 0]), 0.3, Math.PI * 2 + 0.3)),
    ], bone: 'chest' },
    { shape: () => [
      ...of(0xb4622a, WOOD, put(cyl(0.62, 0.62, 0.09, 14), [0, 0, 0], [Math.PI / 2, 0, 0])),
      ...of(0xe8d2a8, WOOD, ...[0, 1, 2].map((i) => put(box(0.12, 1.16, 0.12), [0, 0, 0], [0, 0, (i * Math.PI) / 3]))),
      ...of(0x9a948c, STEEL, ring(0.63, 0.07, 14, 4), put(dome(0.22, 8, 3), [0, 0, 0.03], [Math.PI / 2, 0, 0])),
    ], bone: 'handslotl', at: [0, 0, 0.12], name: 'shield' },
  ],
};

/** 重甲戰士: a wall of steel. Flat bucket helm with a burning slit, a tower shield as tall as himself, a mace. */
const PALE = 0xb9c6d8;
const DARK = 0x4c586c;
export const warrior2: EnemyLook = {
  base: 'Knight',
  sources: [{ file: 'Knight', include: /Arm|Leg|Body/, look: { tint: 0xc8d4e8, sat: 0.25, metal: 0.45 }, thick: 1.28 }],
  look: { tint: 0xffffff, sat: 0.4, rim: 0xc4dcff, rimPower: 0.5 }, eyes: [1, 3, 6], scale: 1.32, head: 0.8, walk: 'Walking_B', height: 2.9, hold: [GUARD],
  attach: [
    { shape: () => [
      ...of(PALE, STEEL, put(cyl(0.5, 0.58, 0.96, 10), [0, 0.52, 0]), put(cyl(0.34, 0.5, 0.12, 10), [0, 1.06, 0])),
      ...of(DARK, STEEL, put(box(0.17, 1.0, 0.1), [0, 0.52, 0.52]), put(box(0.84, 0.15, 0.12), [0, 0.66, 0.49]), put(ring(0.58, 0.05, 10, 4), [0, 0.06, 0], [Math.PI / 2, 0, 0])),
      ...of(0x3aa8ff, lit(4), ...both(put(box(0.27, 0.08, 0.06), [0.21, 0.66, 0.535]))),
    ], bone: 'head' },
    { shape: () => [
      ...of(PALE, STEEL, ...both(put(dome(0.34, 9, 3), [0.47, 0.12, 0], [0, 0, -0.35], [1.15, 0.85, 1.15])), ...both(put(dome(0.3, 9, 3), [0.62, 0.0, 0], [0, 0, -0.75], [1.1, 0.7, 1.1]))),
      ...of(DARK, STEEL, put(cyl(0.34, 0.44, 0.26, 10), [0, 0.2, 0])),
    ], bone: 'chest' },
    { shape: () => [
      ...of(PALE, STEEL, plate([[-0.56, -0.86], [0.56, -0.86], [0.6, 0], [0.56, 0.82], [0.3, 0.96], [-0.3, 0.96], [-0.56, 0.82], [-0.6, 0]], 0.1, 0.04)),
      ...of(DARK, STEEL, put(box(0.2, 1.7, 0.08), [0, 0.04, 0.05]), put(box(1.08, 0.2, 0.08), [0, 0.3, 0.05])),
      ...of(0xe0c070, GOLD, put(dome(0.2, 8, 3), [0, 0.3, 0.08], [Math.PI / 2, 0, 0]), ...[-0.46, 0.46].flatMap((x) => [-0.7, -0.2, 0.72].map((y) => put(ball(0.055, 0), [x, y, 0.06])))),
    ], bone: 'handslotl', at: [0.05, 0, 0.24], name: 'shield' },
    { shape: () => [
      ...of(0x5a4636, WOOD, put(cyl(0.05, 0.05, 1.1, 6), [0, 0.32, 0])),
      ...of(DARK, STEEL, put(ball(0.2, 0), [0, 0.98, 0]), ...around(6, () => put(plate([[0, -0.2], [0.24, -0.04], [0.24, 0.1], [0, 0.24]], 0.07), [0.1, 0.98, 0])), put(cone(0.08, 0.22, 5), [0, 1.26, 0])),
    ], bone: 'handslotr', scale: 1.1 },
  ],
};

/** 骷髏戰將: black and blood red, spiked shoulders, great horns, two war banners high above his back. */
const COAL = 0x2a242c;
const BLOOD = 0xc4141a;
export const warrior3: EnemyLook = {
  base: 'Skeleton_Warrior',
  sources: [{ file: 'Skeleton_Warrior', include: /Arm|Leg|Body/, look: { tint: 0x5c5058, dye: 0xc01018, dyeFrom: 0.42, sat: 0.4, metal: 0.45 }, thick: 1.25 }, { file: 'Skeleton_Warrior', include: /_(Head|Jaw)$/ }],
  look: { tint: 0xe8d8c4, sat: 0.6, rim: 0xff3a28, rimPower: 0.6 }, eyes: [7, 0.7, 0.15], scale: 1.46, head: 0.78, walk: 'Walking_B', height: 3.3, hold: [GUARD, SHOULDERED],
  attach: [
    { shape: () => [
      ...of(COAL, STEEL, put(dome(0.52, 10, 4, 1.4), [0, 0.52, 0]), put(belt(0.53, 1.35, 2.2, 7, 2), [0, 0.52, -0.02])),
      ...of(BLOOD, { ...STEEL, glow: 0.2 }, put(plate(even([[0, -0.12], [0.12, 0.1], [0.07, 0.5], [0, 0.66]]), 0.1), [0, 0.72, 0.42], [-0.45, 0, 0])),
      ...of(0xe6d6b4, BONE, ...both(horn([[0.4, 0.62, 0], [0.8, 0.62, 0.05], [1.12, 0.9, 0.16], [1.14, 1.4, 0.3]], 0.17, { sides: 6, steps: 7 }))),
      ...of(0xff2408, lit(5), ...both(put(box(0.21, 0.075, 0.06), [0.2, 0.44, 0.5], [0, 0.35, 0.32]))),
      ...of(BLOOD, lit(0.5), ...both(put(ring(0.17, 0.045, 7, 4), [0.56, 0.61, 0.01], [0, Math.PI / 2, 0]))),
    ], bone: 'head' },
    { shape: () => [
      ...of(COAL, STEEL, ...both(put(dome(0.38, 8, 3), [0.48, 0.12, 0], [0, 0, -0.35], [1.15, 0.85, 1.15]))),
      ...of(0xd8c8a8, BONE, ...both(put(cone(0.1, 0.5, 5), [0.4, 0.56, 0], [0, 0, 0.05])), ...both(put(cone(0.1, 0.5, 5), [0.72, 0.44, 0.02], [0, 0, -0.7])), ...both(put(cone(0.08, 0.38, 5), [0.6, 0.42, 0.24], [0.8, 0, -0.35])), ...both(put(cone(0.08, 0.38, 5), [0.6, 0.42, -0.22], [-0.8, 0, -0.35]))),
      ...of(0x3a2a20, WOOD, ...both(put(cyl(0.035, 0.035, 2.3, 5), [0.36, 0.75, -0.46], [-0.12, 0, -0.14])), ...both(put(cyl(0.025, 0.025, 0.62, 5), [0.52, 1.82, -0.6], [0, 0, Math.PI / 2]))),
      ...of(BLOOD, { ...CLOTH, wave: 0.12, glow: 0.12 }, ...both(put(strip(0.56, 0.5, 1.15, { cols: 4, rows: 4, rag: 0.35 }), [0.52, 1.8, -0.6]))),
      ...of(0x140e12, { ...CLOTH, wave: 0.05 }, ...both(put(gem(0.15, 1.4), [0.52, 1.36, -0.6], [0, 0, 0], [1, 1, 0.3]))),
    ], bone: 'chest' },
    { shape: () => [
      ...of(COAL, STEEL, plate(even([[0, -0.86], [0.42, -0.36], [0.62, 0.3], [0.5, 0.74], [0.22, 0.6], [0, 0.74]]), 0.1, 0.04)),
      ...of(BLOOD, { ...STEEL, glow: 0.3 }, put(plate(even([[0, -0.6], [0.3, -0.22], [0.42, 0.28], [0.3, 0.5], [0, 0.46]]), 0.06), [0, 0, 0.06])),
      ...of(0xd8c8a8, BONE, ...[[0, 0.05, 0.14, 0.5], [0.24, 0.3, 0.08, 0.32], [-0.24, 0.3, 0.08, 0.32], [0, -0.34, 0.08, 0.32]].map(([x, y, r, h]) => put(cone(r, h, 5), [x, y, 0.08 + h / 2], [Math.PI / 2, 0, 0]))),
    ], bone: 'handslotl', at: [0.03, 0, 0.14], name: 'shield' },
    { shape: () => [
      ...of(0x2a1a16, WOOD, put(cyl(0.05, 0.05, 1.9, 6), [0, 0.4, 0])),
      // a bearded axe: hollow neck, long curved edge, a spike at the back
      ...of(0xaeb0bc, STEEL, put(plate([[0.04, -0.13], [0.2, -0.17], [0.34, -0.34], [0.46, -0.6], [0.58, -0.36], [0.64, 0], [0.6, 0.3], [0.48, 0.52], [0.36, 0.28], [0.2, 0.15], [0.04, 0.14]], 0.1, 0.05), [0, 1.08, 0]), put(cone(0.08, 0.34, 4), [-0.2, 1.08, 0], [0, 0, Math.PI / 2]), put(cone(0.08, 0.36, 5), [0, 1.5, 0])),
      ...of(0x2a1a16, STEEL, put(cyl(0.085, 0.085, 0.4, 6), [0, 1.08, 0])),
      ...of(BLOOD, { ...STEEL, glow: 0.5 }, put(plate([[0.46, -0.62], [0.61, -0.37], [0.68, 0], [0.63, 0.31], [0.48, 0.54], [0.56, 0.28], [0.6, 0], [0.54, -0.34]], 0.07), [0, 1.08, 0])),
    ], bone: 'handslotr', turn: [-2.29, -0.84, -2.67] },
  ],
};
