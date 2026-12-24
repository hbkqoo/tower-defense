import * as THREE from 'three/webgpu';
import type { Hold } from '../characters';
import type { EnemyLook } from './look';
import { CLOTH, GOLD, STEEL, WOOD, around, ball, both, box, cone, cyl, dome, drape, even, gem, lathe, lit, of, plate, put, ring, strip } from './shapes';

/** The foot soldiers: upright, shuffling, human in size. Spears are carried over the shoulder, so that they are seen from above. */
const SHOULDERED: Hold = { clip: 'Cheer', at: 0.4, bones: /(arm|wrist|hand|handslot)r$/ };
const SKULL = /_(Head|Jaw|Eyes)$/;
/** tilts something over the middle of the helmet: 0 = up, above 0 = to the front */
const turnAround = (a: number): THREE.Matrix4 => new THREE.Matrix4().makeTranslation(0, 0.5, 0).multiply(new THREE.Matrix4().makeRotationX(a)).multiply(new THREE.Matrix4().makeTranslation(0, -0.5, 0));

const arrow = (length: number) => [
  ...of(0x9a6a3c, WOOD, put(cyl(0.035, 0.035, length, 5), [0, length / 2, 0])),
  ...of(0xe03018, CLOTH, ...around(3, () => put(plate([[0, -0.2], [0.17, -0.02], [0.17, 0.22], [0, 0.1]], 0.025), [0, length - 0.1, 0]))),
];
/** 骷髏兵: nothing but bones, a rag, a chipped blade and the arrows that once killed him. */
export const minion1: EnemyLook = {
  base: 'Skeleton_Minion',
  sources: [{ file: 'Skeleton_Minion', include: /^(?!.*Cloak)/ }],
  look: { tint: 0xfff4e0, sat: 0.55, rim: 0xb8c4e0, rimPower: 0.5 }, eyes: [4.2, 2.2, 0.4], scale: 1, head: 0.8, walk: 'Walking_D_Skeletons', height: 2.05,
  attach: [
    { prop: 'Skeletons/Skeleton_Blade', bone: 'handslotr', scale: 1.05 },
    { shape: () => [...arrow(1.05), ...of(0xb8c0cc, STEEL, put(cone(0.09, 0.24, 4), [0, -0.68, 0], [Math.PI, 0, 0])), ...of(0x9a6a3c, WOOD, put(cyl(0.035, 0.035, 0.6, 5), [0, -0.3, 0]))], bone: 'head', at: [0.05, 0.66, -0.04], turn: [0.25, 0.35, -1.15] },
    { shape: () => arrow(0.95), bone: 'chest', at: [-0.1, 0.0, -0.1], turn: [-1.5, 0, 0.5] },
    { shape: () => of(0x5d3a20, CLOTH, drape({ top: 0.36, bottom: 0.5, height: 0.42, cols: 12, rows: 2, rag: 0.75, fold: 0.03 })), bone: 'hips', at: [0, 0.16, 0] },
  ],
};

/** 骷髏衛兵: a kettle hat, a blue tabard and a spear with a pennant; the round shield hangs on his back. */
export const minion2: EnemyLook = {
  base: 'Skeleton_Minion',
  sources: [{ file: 'Skeleton_Minion', include: SKULL }, { file: 'Skeleton_Minion', include: /Arm|Leg|Body/ }],
  look: { tint: 0xf4ecdc, sat: 0.5, rim: 0x6fa8ff, rimPower: 0.6 }, eyes: [0.5, 2.4, 5], scale: 1.08, head: 0.8, walk: 'Walking_D_Skeletons', height: 2.35, hold: [SHOULDERED],
  attach: [
    { shape: () => [
      ...of(0x8f9db4, STEEL, lathe([[0.84, 0.52], [0.8, 0.58], [0.52, 0.76], [0.5, 0.92], [0.36, 1.14], [0.1, 1.25], [0, 1.26]], 12), lathe([[0.4, 0.58], [0.84, 0.52]], 12)),
      ...of(0x55637c, STEEL, put(ring(0.53, 0.05, 12, 4), [0, 0.79, 0], [Math.PI / 2, 0, 0]), put(cone(0.07, 0.24, 5), [0, 1.34, 0])),
      ...of(0xd8b25a, GOLD, ...around(6, () => put(ball(0.05, 0), [0, 0.6, 0.76]))),
    ], bone: 'head' },
    { shape: () => [
      ...of(0x2f6fe0, CLOTH, put(strip(0.6, 0.86, 0.95, { cols: 4, rag: 0.18, bow: 0.12 }), [0, 0.1, 0.26], [-0.3, 0, 0]), put(strip(0.66, 0.86, 0.95, { cols: 4, rag: 0.18, bow: 0.12 }), [0, 0.16, -0.34], [0, Math.PI, 0])).map((s) => ({ ...s, wave: 0.05 })),
      ...of(0xf0ead8, CLOTH, put(plate(even([[0, -0.24], [0.16, 0], [0, 0.24]]), 0.06).translate(0, -0.56, 0.15), [0, 0.1, 0.26], [-0.3, 0, 0])),
      ...of(0x2f6fe0, CLOTH, put(drape({ top: 0.26, bottom: 0.66, height: 0.34, from: -2.2, to: 2.2, cols: 9, rows: 1, rag: 0.35 }), [0, 0.3, 0])),
    ], bone: 'chest' },
    { shape: () => [
      ...of(0x2f6fe0, CLOTH, put(cyl(0.52, 0.52, 0.08, 14), [0, 0, 0], [Math.PI / 2, 0, 0])),
      ...of(0xf0ead8, CLOTH, box(0.94, 0.17, 0.1), box(0.17, 0.94, 0.1)),
      ...of(0x8f9db4, STEEL, ring(0.53, 0.055, 14, 4), put(dome(0.17, 8, 3), [0, 0, 0.03], [Math.PI / 2, 0, 0])),
    ], bone: 'chest', at: [0, -0.12, -0.52], turn: [0.12, Math.PI, 0.3] },
    { shape: () => of(0x8f9db4, STEEL, put(dome(0.2, 8, 3), [0, 0.03, 0.05])), bone: 'upperarml', scale: 1.1 },
    { shape: () => of(0x8f9db4, STEEL, put(dome(0.22, 8, 3), [0, 0.03, 0.05])), bone: 'upperarmr' },
    { shape: () => [
      ...of(0x7a5230, WOOD, put(cyl(0.035, 0.04, 2.5, 6), [0, 0.45, 0])),
      ...of(0xc9d4e6, STEEL, put(plate(even([[0, -0.1], [0.05, -0.08], [0.15, 0.08], [0, 0.5]]), 0.07, 0.03), [0, 1.75, 0])),
      ...of(0x2f6fe0, { ...CLOTH, wave: 0.07 }, put(plate([[0, 0.2], [0, -0.2], [0.8, 0]], 0.03), [0.03, 1.4, 0])),
    ], bone: 'handslotr', turn: [0, -1.2, 0] },
  ],
};

/** 骷髏禁軍: the same bony soldier in gold: a turquoise brush across his helmet, breastplate, halberd, a round golden shield on his back. */
const WARD = 0x08e0b8;
const AUREATE = 0xf0b030;
export const minion3: EnemyLook = {
  base: 'Skeleton_Minion',
  sources: [{ file: 'Skeleton_Minion', include: SKULL }, { file: 'Skeleton_Minion', include: /Arm|Leg|Body/ }],
  look: { tint: 0xf4ecdc, sat: 0.5, rim: 0xffd070, rimPower: 0.55 }, eyes: [0.3, 5, 4.2], scale: 1.16, head: 0.8, walk: 'Walking_D_Skeletons', height: 2.75, hold: [SHOULDERED],
  attach: [
    { shape: () => [
      // cheek plates leave the face open
      ...of(AUREATE, GOLD, put(dome(0.54, 12, 4, 1.42), [0, 0.5, -0.01]), drape({ top: 0.54, bottom: 0.57, height: 0.42, from: 0.85, to: Math.PI * 2 - 0.85, cols: 9, rows: 1 }).translate(0, 0.58, 0)),
      ...of(0xfff0b0, GOLD, put(ring(0.56, 0.05, 14, 4), [0, 0.6, 0], [Math.PI / 2, 0, 0]), ...Array.from({ length: 7 }, (_, i) => box(0.2, 0.09, 0.26).translate(0, 1.03, 0).applyMatrix4(turnAround(0.42 - i * 0.36)))),
      ...of(0x10c0a8, { ...lit(0.14), wave: 0.015 }, ...Array.from({ length: 11 }, (_, i) => plate([[-0.07, 0.5], [0.07, 0.5], [0.13, 0.98 + (i % 2) * 0.07], [0, 1.06 + (i % 2) * 0.07], [-0.13, 0.98 + (i % 2) * 0.07]], 0.2, 0.03).rotateY(Math.PI / 2).translate(0, 0.5, 0).applyMatrix4(turnAround(0.46 - i * 0.225)))),
    ], bone: 'head' },
    { shape: () => [
      ...of(AUREATE, GOLD, put(lathe([[0.3, -0.36], [0.36, -0.2], [0.41, 0.02], [0.36, 0.2], [0.17, 0.27]], 12), [0, 0, 0.02], [0, 0, 0], [1, 1, 0.92]), ...both(put(dome(0.2, 8, 3), [0.35, 0.2, 0], [0, 0, -0.5], [1.15, 0.85, 1.15]))),
      ...of(0xfff0b0, GOLD, put(ring(0.33, 0.045, 12, 4), [0, -0.34, 0.02], [Math.PI / 2, 0, 0])),
      ...of(WARD, lit(1.7), put(gem(0.12, 1.5), [0, -0.02, 0.41], [0, 0, 0], [1, 1, 0.5])),
    ], bone: 'chest' },
    { shape: () => [
      ...of(AUREATE, GOLD, put(cyl(0.5, 0.5, 0.08, 14), [0, 0, 0], [Math.PI / 2, 0, 0])),
      ...of(0xfff0b0, GOLD, ring(0.51, 0.055, 14, 4)),
      ...of(0x149c90, CLOTH, ...[0, 1, 2, 3].map((i) => put(plate(even([[0, 0.06], [0.1, 0.24], [0, 0.44]]), 0.04), [0, 0, 0.05], [0, 0, (i * Math.PI) / 2]))),
      ...of(WARD, lit(1.7), put(gem(0.12), [0, 0, 0.08], [0, 0, 0], [1, 1, 0.6])),
    ], bone: 'chest', at: [0, -0.1, -0.52], turn: [0.12, Math.PI, 0.3] },
    { shape: () => [
      ...of(0x149c90, { ...CLOTH, wave: 0.02 }, put(drape({ top: 0.33, bottom: 0.47, height: 0.42, cols: 14, rows: 2, rag: 0.15, fold: 0.02 }), [0, 0, 0])),
      ...of(0xfff0b0, GOLD, put(ring(0.33, 0.05, 12, 4), [0, 0, 0], [Math.PI / 2, 0, 0])),
      ...of(AUREATE, GOLD, ...around(7, () => put(plate(even([[0, -0.36], [0.1, -0.26], [0.09, 0.02]]), 0.05), [0, 0, 0.37], [-0.3, 0, 0]))),
    ], bone: 'hips', at: [0, 0.16, 0] },
    ...(['lowerarmr', 'lowerarml'] as const).map((bone) => ({ shape: () => of(AUREATE, GOLD, put(cyl(0.12, 0.09, 0.24, 7), [0, 0.13, 0])), bone })),
    { shape: () => [
      ...of(0x4a3626, WOOD, put(cyl(0.04, 0.045, 2.5, 6), [0, 0.45, 0])),
      ...of(AUREATE, GOLD, put(cyl(0.07, 0.07, 0.4, 6), [0, 1.42, 0]), put(plate([[0.05, -0.12], [0.22, -0.16], [0.42, -0.36], [0.56, -0.02], [0.44, 0.34], [0.22, 0.12], [0.05, 0.14]], 0.08, 0.03), [0, 1.44, 0]), put(cone(0.06, 0.2, 4), [-0.14, 1.46, 0], [0, 0, Math.PI / 2]), put(cone(0.09, 0.62, 4), [0, 1.9, 0])),
      ...of(0x10c0a8, { ...CLOTH, wave: 0.05 }, put(plate([[0, 0.14], [0, -0.14], [0.5, -0.02]], 0.03), [0.03, 1.1, 0])),
    ], bone: 'handslotr', turn: [0, -1.5, 0] },
  ],
};
