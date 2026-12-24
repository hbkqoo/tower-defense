import type { Hold } from '../characters';
import type { EnemyLook } from './look';
import { BONE, CLOTH, GOLD, STEEL, WOOD, around, ball, both, box, cone, crescent, cyl, dome, drape, even, gem, horn, lit, of, plate, put, ring, strip, type P3 } from './shapes';

/** The five lords: twice as tall as everybody else, each with an outline and a colour nobody else has. */
const SHOULDERED: Hold = { clip: 'Cheer', at: 0.4, bones: /(arm|wrist|hand|handslot)r$/ };
/** a weapon over the shoulder, turned so that the camera sees it flat */
const FLAT: P3 = [0, Math.PI / 2, 0];
const STAFF: Hold = { clip: 'Unarmed_Idle', at: 0.2, bones: /(arm|wrist|hand|handslot)r$/ };

// ---- 死靈騎士 莫德雷克: black plate, a burning crest, a blood-red cape down to the ground, a greatsword of embers
const EMBER = 0xff6a1c;
export const boss1: EnemyLook = {
  base: 'Knight',
  sources: [{ file: 'Knight', include: /Arm|Leg|Body|Helmet/, look: { tint: 0x6a626e, dye: 0x7a1010, sat: 0.3, metal: 0.55 }, thick: 1.12 }, { file: 'Skeleton_Warrior', include: /_(Head|Jaw|Eyes)$/, look: { tint: 0x9a8a80 } }],
  look: { tint: 0xffffff, sat: 0.5, rim: 0xff5a2a, rimPower: 0.32 }, eyes: [9, 2.2, 0.3], scale: 2.55, head: 0.8, walk: 'Walking_B', height: 5.6, hold: [SHOULDERED],
  attach: [
    { shape: () => [
      ...of(EMBER, { ...lit(1.15), wave: 0.09 }, ...[[0.5, 0.86, 0.5], [0.22, 1.0, 0.74], [-0.08, 1.0, 0.9], [-0.36, 0.84, 0.86], [-0.52, 0.56, 0.7]].map(([z, y, l]) => horn([[0, y - 0.1, z], [0, y + l * 0.45, z - l * 0.2], [0, y + l * 0.72, z - l * 0.75]], 0.2, { sides: 4, steps: 5 }))),
      ...of(0xffc850, { ...lit(1.7), wave: 0.07 }, ...[[0.4, 0.95, 0.34], [0.08, 1.04, 0.46], [-0.26, 0.96, 0.44]].flatMap(([z, y, l]) => both(horn([[0.09, y - 0.1, z], [0.13, y + l * 0.45, z - l * 0.2], [0.06, y + l * 0.8, z - l * 0.8]], 0.12, { sides: 4, steps: 4 })))),
    ], bone: 'head' },
    { shape: () => [
      ...of(0x9c0c14, { ...CLOTH, wave: 0.09, glow: 0.1 }, put(drape({ top: 0.34, bottom: 0.92, height: 1.02, from: Math.PI - 1.35, to: Math.PI + 1.35, cols: 13, rows: 5, rag: 0.28, fold: 0.06, flare: 0.9, trail: 0.35 }), [0, 0.2, -0.04])),
      ...of(0x2c262e, STEEL, ...both(put(dome(0.38, 8, 3), [0.44, 0.14, 0], [0, 0, -0.3], [1.15, 0.9, 1.15])), ...both(put(dome(0.3, 8, 3), [0.64, -0.02, 0], [0, 0, -0.7], [1.1, 0.8, 1.15])), ...both(put(cone(0.1, 0.56, 4), [0.6, 0.52, 0], [0, 0, -0.45])), ...both(put(cone(0.09, 0.44, 4), [0.46, 0.5, 0.2], [0.5, 0, -0.2])), ...both(put(cone(0.09, 0.44, 4), [0.46, 0.5, -0.2], [-0.5, 0, -0.2]))),
      ...of(EMBER, lit(2.2), ...both(put(gem(0.1, 1.5), [0.5, 0.3, 0.33], [-0.7, 0.3, 0], [1, 1, 0.5])), put(gem(0.12, 1.6), [0, 0.02, 0.42], [0, 0, 0], [1, 1, 0.4])),
    ], bone: 'chest' },
    { shape: () => [
      ...of(0x322b34, STEEL, put(plate(even([[0, 0.2], [0.24, 0.24], [0.2, 0.7], [0.23, 1.5], [0.17, 2.2], [0, 2.62]]), 0.12, 0.06)), put(box(0.86, 0.12, 0.16), [0, 0.2, 0]), ...both(put(cone(0.09, 0.3, 4), [0.46, 0.28, 0], [0, 0, -0.5]))),
      ...of(EMBER, lit(3), put(plate(even([[0, 0.4], [0.05, 0.6], [0.05, 2.0], [0, 2.3]]), 0.15))),
      ...of(0x2a1418, CLOTH, put(cyl(0.05, 0.05, 0.6, 6), [0, -0.05, 0])), ...of(EMBER, lit(1.5), put(gem(0.09), [0, -0.38, 0])),
    ], bone: 'handslotr', turn: FLAT },
  ],
  aura: { color: [3.6, 0.6, 0.08], rate: 46, size: 0.16 },
};

// ---- 沼澤巫王 薩爾戈: bent, a deer skull with antlers, moss, mushrooms, a crooked staff with a green lantern
const antler = () => {
  const line = (p: P3[], r: number) => horn(p, r, { sides: 5, steps: 5, tip: 0.2 });
  return [
    line([[0.2, 0.8, -0.05], [0.55, 1.1, -0.15], [0.95, 1.5, -0.1], [1.0, 2.1, 0.1]], 0.09),
    line([[0.52, 1.08, -0.15], [0.62, 1.4, 0.05], [0.56, 1.75, 0.2]], 0.06), line([[0.82, 1.35, -0.12], [1.2, 1.5, -0.1], [1.42, 1.85, 0]], 0.06), line([[0.98, 1.65, -0.05], [0.84, 1.92, -0.12], [0.74, 2.2, -0.12]], 0.05),
  ];
};
const mushroom = (x: number, y: number, z: number, r: number) => [
  ...of(0xe8e0c0, BONE, put(cyl(r * 0.22, r * 0.32, r * 1.3, 5), [x, y + r * 0.6, z])),
  ...of(0x1fd8a0, lit(0.55), put(dome(r, 8, 3), [x, y + r * 1.15, z], [0, 0, 0], [1, 0.75, 1])),
];
export const boss2: EnemyLook = {
  base: 'Skeleton_Mage',
  sources: [{ file: 'Skeleton_Mage', include: /Arm|Body/, look: { dye: 0x4a6a26, dyeFrom: 0.2, tint: 0xc8d0a0 } }],
  look: { tint: 0xffffff, sat: 0.6, rim: 0x8dff60, rimPower: 0.5 }, eyes: [1, 8, 1.4], scale: 2.6, head: 0.8, walk: 'Walking_A', height: 5.6, hold: [STAFF], bend: { spine: [0.32, 0, 0], head: [-0.5, 0, 0] },
  attach: [
    { shape: () => [
      ...of(0xe8dcb8, BONE, put(ball(0.4), [0, 0.6, -0.06], [0, 0, 0], [0.95, 0.85, 1]), put(cyl(0.13, 0.31, 0.86, 6), [0, 0.42, 0.44], [Math.PI / 2 + 0.28, 0, 0], [1, 1, 0.8]), put(box(0.3, 0.07, 0.56), [0, 0.12, 0.4], [0.3, 0, 0])),
      ...of(0x1a120c, CLOTH, ...both(put(ball(0.12, 0), [0.24, 0.62, 0.27])), ...both(put(ball(0.045, 0), [0.07, 0.4, 0.86]))),
      ...of(0x9dff40, lit(5), ...both(put(ball(0.07, 0), [0.27, 0.62, 0.35]))),
      ...of(0xcbb48a, BONE, ...antler().flatMap(both)),
      ...of(0x5d8a2c, { ...CLOTH, wave: 0.05 }, ...both(put(strip(0.3, 0.12, 0.55, { cols: 2, rag: 0.5 }), [0.85, 1.42, -0.1])), put(drape({ top: 0.42, bottom: 0.6, height: 0.7, from: Math.PI - 1.4, to: Math.PI + 1.4, cols: 9, rows: 2, rag: 0.6 }), [0, 0.7, -0.06])),
    ], bone: 'head' },
    { shape: () => [
      ...of(0x2c4016, CLOTH, put(ball(0.6), [0, 0.02, -0.3], [0.3, 0, 0], [1.05, 0.85, 0.85])),
      ...of(0x4d7422, CLOTH, put(ball(0.3), [0.5, 0.2, -0.1], [0, 0, 0], [1.1, 0.7, 1]), put(ball(0.32), [-0.5, 0.2, -0.1], [0.4, 0, 0], [1.1, 0.7, 1]), put(ball(0.26), [0.1, 0.42, -0.42], [0, 0.5, 0], [1.3, 0.6, 1])),
      ...of(0x33501a, { ...CLOTH, wave: 0.06 }, put(drape({ top: 0.42, bottom: 0.8, height: 1.0, from: 0.7, to: Math.PI * 2 - 0.7, cols: 13, rows: 3, rag: 0.55, fold: 0.05 }), [0, 0.2, -0.06])),
      ...of(0x6c9a2c, { ...CLOTH, wave: 0.05 }, put(drape({ top: 0.4, bottom: 0.72, height: 0.55, from: 0.5, to: Math.PI * 2 - 0.5, cols: 13, rows: 2, rag: 0.7, fold: 0.05 }), [0, 0.24, -0.06])),
      ...of(0x8ac83c, CLOTH, put(cyl(0.3, 0.27, 0.04, 9), [0.56, 0.44, 0.02], [0.15, 0, -0.35]), put(cyl(0.24, 0.21, 0.04, 9), [-0.62, 0.4, 0.05], [0.1, 0, 0.4])),
      ...of(0xff8ac0, { ...CLOTH, glow: 0.4 }, put(gem(0.12), [0.56, 0.52, 0.02])),
      ...mushroom(-0.34, 0.4, -0.5, 0.2), ...mushroom(0.3, 0.36, -0.6, 0.15), ...mushroom(-0.02, 0.4, -0.7, 0.24), ...mushroom(-0.72, 0.28, -0.2, 0.14),
    ], bone: 'chest' },
    { shape: () => of(0x4a3a20, { ...CLOTH, wave: 0.03 }, put(drape({ top: 0.4, bottom: 0.76, height: 0.56, cols: 14, rows: 2, rag: 0.4, fold: 0.05 }), [0, 0.2, 0])), bone: 'hips' },
    { shape: () => [
      ...of(0x5a4426, WOOD, horn([[0.02, -0.72, 0], [-0.05, 0, 0.03], [0.07, 0.7, -0.04], [-0.06, 1.4, 0.03], [0.14, 1.95, 0], [0.55, 2.1, 0], [0.72, 1.86, 0]], 0.09, { sides: 6, steps: 14, tip: 0.5 }), horn([[-0.05, 1.3, 0], [-0.34, 1.62, 0.1], [-0.3, 1.95, 0.12]], 0.05, { sides: 4 })),
      ...of(0x3a3a34, STEEL, put(cone(0.2, 0.16, 6), [0.7, 1.66, 0]), put(cyl(0.17, 0.17, 0.05, 6), [0.7, 1.2, 0]), ...around(3, () => put(cyl(0.018, 0.018, 0.4, 4), [0, 0, 0.16])).map((g) => put(g, [0.7, 1.4, 0]))),
      ...of(0x7dff50, lit(5), put(ball(0.15, 0), [0.7, 1.4, 0], [0, 0, 0], [0.9, 1.15, 0.9])),
    ], bone: 'handslotr', turn: [0, -1.5, 0] },
  ],
  aura: { color: [0.35, 1.8, 0.2], rate: 30, size: 0.17 },
};

// ---- 南瓜領主 傑克: a burning jack-o'-lantern on a scarecrow, battered top hat, scythe
const PUMPKIN = 0xff8a1c;
export const boss3: EnemyLook = {
  base: 'Rogue',
  sources: [{ file: 'Rogue', include: /Arm|Leg|Body/, look: { dye: 0x6a4a2a, dyeFrom: 0.1, tint: 0xd8c8b0 } }],
  look: { tint: 0xffffff, sat: 0.95, rim: 0xffa040, rimPower: 0.5 }, eyes: [1, 1, 1], scale: 2.4, head: 0.92, walk: 'Walking_D_Skeletons', height: 5.6, hold: [SHOULDERED],
  attach: [
    { prop: 'Halloween/pumpkin_orange_jackolantern', bone: 'head', at: [0, -0.06, 0.14], turn: [-0.45, 0, 0], look: { metal: 0, tint: 0xffd0a0, sat: 1.25 } },
    { shape: () => [
      ...of(0xffb030, lit(4), put(put(ball(0.56, 2), [0, 0.52, 0.09], [0, 0, 0], [1.02, 0.92, 1.05]), [0, -0.06, 0.14], [-0.45, 0, 0])),
      ...[cyl(0.5, 0.5, 0.05, 12), put(cyl(0.34, 0.27, 0.56, 10), [0, 0.28, 0]), put(cyl(0.33, 0.35, 0.09, 10), [0.03, 0.58, 0.02], [0.12, 0, -0.2])].flatMap((g) => of(0x2a2036, CLOTH, put(g, [0.1, 0.94, -0.5], [-0.8, 0, -0.2]))),
      ...of(0xf0600c, { ...CLOTH, glow: 0.3 }, put(put(cyl(0.3, 0.285, 0.14, 10), [0, 0.1, 0]), [0.1, 0.94, -0.5], [-0.8, 0, -0.2])),
    ], bone: 'head' },
    { shape: () => [
      ...of(0xe0b040, CLOTH, ...around(12, (i) => put(cone(0.07, 0.42, 3), [0, 0.2, 0.36], [Math.PI / 2 + 0.5 + (i % 3) * 0.2, 0, 0]))),
      ...of(0x4a3018, { ...CLOTH, wave: 0.08 }, put(drape({ top: 0.36, bottom: 0.74, height: 1.0, from: Math.PI - 1.5, to: Math.PI + 1.5, cols: 11, rows: 3, rag: 0.7, fold: 0.05 }), [0, 0.18, 0])),
      ...of(0x4f9a28, CLOTH, ...both(horn([[0.3, 0.3, 0.2], [0.44, 0, 0.12], [0.2, -0.3, 0.42], [-0.3, -0.5, 0.3]], 0.05, { sides: 4, steps: 8, tip: 0.5 })), ...both(put(gem(0.14), [0.42, 0.1, 0.24], [0.4, 0.3, 0], [1, 1, 0.25])), put(gem(0.15), [0.05, -0.42, 0.44], [0.2, 0, 0.6], [1, 1, 0.25])),
      ...of(PUMPKIN, { ...CLOTH, glow: 0.2 }, ...both(put(ball(0.27), [0.5, 0.2, 0], [0, 0, 0], [1.1, 0.8, 1.1]))),
      ...of(0x3f6a20, WOOD, ...both(put(cyl(0.03, 0.05, 0.14, 4), [0.5, 0.46, 0]))),
    ], bone: 'chest' },
    ...(['lowerarmr', 'lowerarml'] as const).map((bone) => ({ shape: () => of(0xe0b040, CLOTH, ...around(7, (i) => put(cone(0.05, 0.34, 3), [0, 0.3, 0.1], [0.35 + (i % 2) * 0.2, 0, 0]))), bone })),
    { shape: () => of(0xe0b040, CLOTH, ...around(10, (i) => put(cone(0.07, 0.4, 3), [0, -0.08, 0.36], [Math.PI - 0.35 - (i % 2) * 0.2, 0, 0]))), bone: 'hips' },
    { shape: () => [
      ...of(0x5a3c1e, WOOD, horn([[0, -0.75, 0], [0.04, 0.2, 0], [-0.05, 1.1, 0], [0.03, 1.9, 0]], 0.055, { sides: 6, steps: 7, tip: 0.8 })),
      ...of(0xd4dae4, STEEL, put(plate(crescent(1.3, 0.34, 0.2, 1.8, 10), 0.07, 0.03), [-0.02, 0.58, 0])),
      ...of(0xffa030, lit(0.8), put(plate(crescent(1.34, 0.06, 0.2, 1.8, 10), 0.045), [-0.02, 0.58, 0])),
    ], bone: 'handslotr', turn: [0, -1.5, 0] },
  ],
  aura: { color: [3.4, 1.3, 0.1], rate: 46, size: 0.17 },
};

// ---- 血斧蠻王 古倫: a mountain of a man in a bear pelt, bone shoulders, red war paint, a giant double axe
const FUR = 0x6e4626;
export const boss4: EnemyLook = {
  base: 'Barbarian',
  sources: [{ file: 'Barbarian', include: /Arm|Leg|Body/, look: { dye: 0x9a2a1c, dyeFrom: 0.25, tint: 0xf0d8c0 }, thick: 1.4 }, { file: 'Barbarian', include: /Hat/, look: { tint: 0xe8c8a8, sat: 1.1 } }, { file: 'Skeleton_Mage', include: /_(Skull|Jaw|Eyes)$/ }],
  look: { tint: 0xf4e8d4, sat: 0.8, rim: 0xff6040, rimPower: 0.45 }, eyes: [9, 1.4, 0.2], scale: 2.7, head: 0.78, walk: 'Walking_C', height: 5.6, hold: [SHOULDERED], bones: { upperarmr: 1.15, upperarml: 1.15 },
  attach: [
    { shape: () => [
      ...of(FUR, CLOTH, ...around(13, (i) => put(cone(0.2, 0.56, 4), [0, 0.1, 0.46], [Math.PI - 0.8 - (i % 2) * 0.3, 0, 0]))),
      ...of(0x8a5a32, CLOTH, ...around(11, (i) => put(cone(0.17, 0.42, 4), [0, 0.26, 0.36], [Math.PI - 1.0 - (i % 2) * 0.25, 0, 0]), 0.25, Math.PI * 2 + 0.25)),
      ...of(FUR, { ...CLOTH, wave: 0.05 }, put(drape({ top: 0.44, bottom: 0.92, height: 1.05, from: Math.PI - 1.3, to: Math.PI + 1.3, cols: 11, rows: 3, rag: 0.4, fold: 0.07 }), [0, 0.2, -0.04])),
      ...of(0xeadcbc, BONE, ...both(horn([[0.5, 0.2, 0.18], [0.78, 0.5, 0.2], [0.8, 0.95, 0.12]], 0.13, { sides: 5, steps: 5 })), ...both(horn([[0.55, 0.2, -0.05], [0.95, 0.42, -0.05], [1.08, 0.82, -0.1]], 0.13, { sides: 5, steps: 5 })), ...both(horn([[0.5, 0.2, -0.24], [0.8, 0.42, -0.3], [0.84, 0.8, -0.42]], 0.11, { sides: 5, steps: 5 })), ...both(put(ball(0.24), [0.55, 0.2, 0]))),
      ...of(0xd01410, { ...CLOTH, glow: 0.4 }, put(plate([[-0.3, 0.1], [0, -0.16], [0.3, 0.1], [0.3, 0.24], [0, -0.02], [-0.3, 0.24]], 0.05), [0, -0.16, 0.46], [-0.15, 0, 0]), put(plate([[-0.26, 0.1], [0, -0.16], [0.26, 0.1], [0.26, 0.22], [0, -0.02], [-0.26, 0.22]], 0.05), [0, -0.36, 0.49], [-0.05, 0, 0])),
    ], bone: 'chest' },
    { shape: () => of(0xd01410, { ...CLOTH, glow: 0.4 }, ...both(put(box(0.09, 0.4, 0.05), [0.21, 0.9, 0.42], [-0.72, 0, 0.14])), put(box(0.09, 0.46, 0.05), [0, 0.98, 0.4], [-0.8, 0, 0])), bone: 'head' },
    ...(['upperarmr', 'upperarml', 'lowerarmr', 'lowerarml'] as const).map((bone) => ({ shape: () => of(0xd01410, { ...CLOTH, glow: 0.3 }, put(cyl(0.205, 0.205, 0.07, 8), [0, 0.12, 0])), bone })),
    { shape: () => [
      ...of(0x4a2c18, WOOD, put(cyl(0.07, 0.075, 2.5, 7), [0, 0.5, 0])),
      ...of(0xaab2bc, STEEL, ...both(put(plate([[0.05, -0.32], [0.5, -0.66], [0.86, -0.3], [0.94, 0.1], [0.82, 0.48], [0.5, 0.78], [0.05, 0.36]], 0.17, 0.08), [0, 1.36, 0])), put(cone(0.12, 0.46, 5), [0, 1.95, 0])),
      ...of(0x4c4650, STEEL, ...both(put(plate([[0.12, -0.18], [0.44, -0.42], [0.64, -0.16], [0.68, 0.1], [0.6, 0.36], [0.44, 0.52], [0.12, 0.22]], 0.21), [0, 1.36, 0]))),
      ...of(0xaab2bc, STEEL, ...both(put(gem(0.14, 1.7), [0.4, 1.4, 0], [0, 0, -0.3], [1, 1, 1.5]))),
      ...of(0xc01210, { ...STEEL, glow: 0.7 }, ...both(put(plate([[0.72, -0.44], [0.88, -0.3], [0.96, 0.1], [0.84, 0.48], [0.68, 0.62], [0.78, 0.1]], 0.12), [0, 1.36, 0]))),
      ...of(0x9a2a1c, CLOTH, put(cyl(0.1, 0.1, 0.34, 7), [0, 0.84, 0])),
    ], bone: 'handslotr', turn: FLAT, scale: 0.92 },
  ],
  aura: { color: [2.6, 0.12, 0.05], rate: 30, size: 0.16 },
};

// ---- 亡者之王 維洛斯: the tallest; a spiked crown, violet and gold, a fan of swords like a throne behind him, floating shards
const ROYAL = 0x5a22b8;
const RICH = 0xf4b830;
const blade = (length: number) => plate(even([[0, 0], [0.09, 0.05], [0.12, length * 0.75], [0, length]]), 0.07, 0.03);
export const boss5: EnemyLook = {
  base: 'Skeleton_Mage',
  sources: [{ file: 'Skeleton_Mage', include: /_(Skull|Jaw|Eyes)$/ }, { file: 'Skeleton_Mage', include: /Arm|Body/, look: { dye: ROYAL, dyeFrom: 0.36 }, thick: 1.12 }],
  look: { tint: 0xf4ecdc, sat: 0.6, rim: 0xb070ff, rimPower: 0.6 }, eyes: [5, 1.4, 9], scale: 2.85, head: 0.8, walk: 'Walking_A', height: 6.9, hold: [STAFF],
  attach: [
    { shape: () => [
      ...of(RICH, { ...GOLD, glow: 0.2 }, put(cyl(0.52, 0.48, 0.24, 10), [0, 0.76, 0]), ...around(9, (i) => put(plate(even([[0, 0], [0.13, 0], [0, i % 2 ? 0.55 : 0.98]]), 0.06), [0, 0.84, 0.47], [0.14, 0, 0]))),
      ...of(0xc070ff, lit(3.4), ...around(9, () => put(gem(0.065, 1.5), [0, 0.76, 0.52]))),
    ], bone: 'head' },
    { shape: () => [
      ...of(0x9aa0b8, STEEL, ...[-1.15, -0.77, -0.385, 0, 0.385, 0.77, 1.15].map((a) => put(put(blade(1.5 - Math.abs(a) * 0.22), [0, 0.62, 0]), [0, 0.05, -0.5], [0, 0, a]))),
      ...of(0xa850ff, lit(2.4), ...[-1.15, -0.77, -0.385, 0, 0.385, 0.77, 1.15].map((a) => put(put(plate(even([[0, 0.1], [0.03, 0.2], [0, (1.5 - Math.abs(a) * 0.22) * 0.8]]), 0.09), [0, 0.62, 0]), [0, 0.05, -0.5], [0, 0, a]))),
      ...of(RICH, GOLD, ...[-1.15, -0.77, -0.385, 0, 0.385, 0.77, 1.15].map((a) => put(put(box(0.34, 0.08, 0.12), [0, 0.6, 0]), [0, 0.05, -0.5], [0, 0, a])), put(ring(0.56, 0.05, 18, 4), [0, 0.05, -0.5]), ...both(put(dome(0.34, 9, 3), [0.42, 0.14, 0], [0, 0, -0.35], [1.15, 0.8, 1.15])), ...both(put(cone(0.07, 0.36, 4), [0.6, 0.42, 0], [0, 0, -0.6])), put(ring(0.36, 0.06, 12, 4), [0, 0.2, 0], [Math.PI / 2, 0, 0])),
      ...of(0xf4ecdc, CLOTH, put(ring(0.36, 0.15, 12, 5), [0, 0.12, -0.02], [Math.PI / 2, 0, 0], [1.1, 1, 1])),
      ...of(ROYAL, { ...CLOTH, wave: 0.07, glow: 0.12 }, put(drape({ top: 0.36, bottom: 1.0, height: 1.15, from: Math.PI - 1.4, to: Math.PI + 1.4, cols: 12, rows: 4, fold: 0.06, trail: 0.4 }), [0, 0.18, -0.04])),
    ], bone: 'chest' },
    { shape: () => [
      ...of(0x431890, { ...CLOTH, wave: 0.03 }, put(drape({ top: 0.38, bottom: 0.8, height: 0.58, cols: 14, rows: 3, fold: 0.05, flare: 1.2 }), [0, 0.2, 0])),
      ...of(RICH, { ...GOLD, wave: 0.03 }, put(drape({ top: 0.76, bottom: 0.83, height: 0.11, cols: 14, rows: 1, fold: 0.05 }), [0, -0.26, 0]), put(strip(0.3, 0.36, 0.6, { cols: 2 }), [0, 0.18, 0.5], [-0.4, 0, 0])),
    ], bone: 'hips' },
    { shape: () => [
      ...of(0xd8d4ec, STEEL, plate(even([[0, 0.24], [0.13, 0.26], [0.1, 1.5], [0, 2.1]]), 0.1, 0.05)),
      ...of(RICH, GOLD, put(plate([[-0.46, 0.34], [-0.2, 0.14], [0.2, 0.14], [0.46, 0.34], [0.2, 0.26], [-0.2, 0.26]], 0.12)), put(cyl(0.05, 0.05, 0.5, 6), [0, 0, 0]), put(ball(0.1, 0), [0, -0.3, 0])),
      ...of(0xa850ff, lit(3), put(plate(even([[0, 0.4], [0.035, 0.5], [0, 1.6]]), 0.12))),
    ], bone: 'handslotr' },
    { shape: () => [
      ...of(0xb060ff, lit(1.8), ...around(5, (i) => put(gem(0.13, 2.1), [0, (i % 2) * 0.36, 1.35], [0.3, 0, 0.3]))),
      ...of(0x2a1840, STEEL, ...around(5, (i) => put(gem(0.1, 1.8), [0, 0.5 - (i % 2) * 0.4, 1.3], [0.5, 0, -0.4]), 0.6, Math.PI * 2 + 0.6)),
    ], bone: 'chest', at: [0, -0.1, 0], name: 'shards' },
  ],
  spin: [{ part: 'shards', axis: 'y', speed: 0.7 }],
  aura: { color: [1.7, 0.4, 3.4], rate: 46, size: 0.17 },
};
