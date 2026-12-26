import * as THREE from 'three/webgpu';
import type { Branch } from '../../sim/config';
import type { Attachment, BodyFile, Look, Recipe, Shape } from '../characters';
import { axe } from './crew';
import { CLOTH, GOLD, STEEL, WOOD, ball, both, box, cone, cyl, dome, drape, even, gem, horn, lit, of, plate, put, ring, streamer } from './shapes';

/** The men of the barracks. They are alive: warm skin, clean colours and a golden outline tell them from the dead they fight. */
export type SoldierId = 'recruit' | 'knight' | 'paladin' | 'berserk' | 'bloodrage' | 'lancer' | 'dragoon';
export interface SoldierLook extends Recipe {
  height: number;
  /** clips: standing, ready to fight, on the way, striking (one after the other) */
  idle: string; ready: string; walk: string; strike: string[];
  /** second of the blow in which the weapon arrives, as part of the clip */
  arrives: number;
  /** turned to one side: he holds his spear like a rifle */
  yaw?: number;
  /** how far he lunges */
  lunge: number;
  /** what flies off his weapon */
  spark: [number, number, number];
}
export const soldierOf = (level: number, branch: Branch | null): SoldierId =>
  branch === 'a' ? (level > 2 ? 'paladin' : 'knight') : branch === 'b' ? (level > 2 ? 'bloodrage' : 'berserk') : branch === 'c' ? (level > 2 ? 'dragoon' : 'lancer') : 'recruit';

const ROYAL = 0x2f5fd8;
const WHITE = 0xe4dfd2;
const IRON = 0x8c96a6;
const DARK = 0x4c5260;
const BRIGHT = 0xe8b040;
const BLOOD = 0xc2281c;
const JADE = 0x1f9a6a;
const OAK = 0x7a4a26;
const SKIN = 0xd9a07a;
const LIVE = { rough: 0.7, glow: 0.12 };
const DYED = { ...CLOTH, glow: 0.14 };

export const look = (o: Partial<Look>): Look => ({ tint: 0xffffff, sat: 0.9, rim: 0xffc870, rimPower: 0.55, ...o });
export const body = (file: BodyFile, o: { look?: Partial<Look>; more?: string; thick?: number } = {}) => [{ file, include: new RegExp(`_(Body|Head|Arm.*|Leg.*${o.more ?? ''})$`), look: o.look, thick: o.thick }];

// ---- weapons ---------------------------------------------------------------
export const sword = (long: number, blade: number, hilt: number, glow = 0.3): Attachment => ({
  bone: 'handslotr', shape: () => [
    ...of(hilt, GOLD, put(box(0.46, 0.09, 0.12), [0, 0.2, 0]), put(ball(0.1), [0, -0.24, 0])),
    ...of(0x3a2418, WOOD, cyl(0.05, 0.05, 0.42, 6)),
    ...of(blade, { rough: 0.25, metal: 0.3, glow }, plate(even([[0, long], [0.1, long - 0.26], [0.1, 0.22], [0, 0.22]]), 0.06, 0.02)),
  ],
});
/** The pose of somebody who takes aim, with a long spear in place of the gun. */
const ACROSS = 0.3;
const SPEAR = { clip: '2H_Ranged_Aiming', at: 0.2, bones: /(arm|wrist|hand|handslot)/ };
const spear = (long: number, o: { head: number; glow: number; flag: number; big?: boolean }): Attachment => ({
  bone: 'handslotr', turn: [0, Math.PI / 2 + ACROSS, 0], at: [0.02, 0, -0.03], shape: () => {
    const s = o.big ? 1.5 : 1;
    const list: Shape[] = [
      ...of(OAK, WOOD, put(cyl(0.045, 0.05, long + 0.9, 7), [0, 0, (long - 0.9) / 2], [Math.PI / 2, 0, 0])),
      ...of(BRIGHT, GOLD, put(cyl(0.085, 0.07, 0.2, 8), [0, 0, long - 0.04], [Math.PI / 2, 0, 0]), put(ball(0.09), [0, 0, -0.9])),
      ...of(o.head, { rough: 0.25, metal: 0.3, glow: o.glow }, put(plate(even([[0, 0], [0.07 * s, 0.02], [0.17 * s, 0.24 * s], [0, 0.82 * s]]), 0.07, 0.03), [0, 0, long + 0.02], [Math.PI / 2, 0, 0])),
      ...of(o.flag, { ...DYED, wave: 0.05 }, put(streamer(0.34 * s, 0.12, 0.8 * s, { drop: 0.35, twist: 0.35 }), [0, -0.16, long - 0.16])),
    ];
    // two wings below the head, like the jaws of a dragon
    if (o.big) list.push(...of(o.head, { rough: 0.25, metal: 0.3, glow: o.glow * 0.7 }, ...both(put(cone(0.07, 0.5, 4), [0.2, 0, long + 0.12], [Math.PI / 2, 0, -0.75]))));
    return list.map((p) => ({ ...p, geometry: p.geometry.rotateX(0.1) }));
  },
});

// ---- shields ---------------------------------------------------------------
const roundShield: Attachment = { bone: 'handslotl', at: [0.05, 0, 0.2], shape: () => [
  ...of(OAK, { ...WOOD, glow: 0.1 }, put(cyl(0.5, 0.5, 0.09, 14), [0, 0, 0], [Math.PI / 2, 0, 0])),
  ...of(ROYAL, DYED, put(box(0.2, 0.92, 0.04), [0, 0, 0.06]), put(box(0.92, 0.2, 0.04), [0, 0, 0.06])),
  ...of(IRON, STEEL, ring(0.5, 0.05, 16, 4), put(dome(0.16, 8, 3), [0, 0, 0.05], [Math.PI / 2, 0, 0])),
] };
export const kite = (size: number, field: number, cross: number, lamp = false): Attachment => ({ bone: 'handslotl', at: [0.05, 0, 0.22], scale: size, shape: () => {
  const rim = even([[0, -1.05], [0.36, -0.5], [0.52, 0.2], [0.5, 0.62], [0, 0.74]]);
  return [
    ...of(BRIGHT, GOLD, plate(rim, 0.08, 0.03)),
    ...of(field, DYED, put(plate(rim, 0.08), [0, 0, 0.04], [0, 0, 0], [0.86, 0.88, 1])),
    ...of(cross, { ...GOLD, glow: 0.3 }, put(box(0.13, 1.2, 0.05), [0, -0.06, 0.1]), put(box(0.72, 0.13, 0.05), [0, 0.22, 0.1])),
    ...(lamp ? of(0xffc060, lit(1.6), put(ball(0.13), [0, 0.22, 0.12], [0, 0, 0], [1, 1, 0.5])) : []),
  ];
} });

// ---- clothes ---------------------------------------------------------------
export const tabard = (color: number, hem: number): Attachment => ({ bone: 'hips', shape: () => [
  ...of(color, DYED, put(drape({ top: 0.4, bottom: 0.52, height: 0.42, cols: 12, rows: 2, fold: 0.02 }), [0, 0.22, 0])),
  ...of(hem, DYED, put(drape({ top: 0.525, bottom: 0.55, height: 0.09, cols: 12, rows: 1, fold: 0.02 }), [0, -0.19, 0])),
] });
export const cloak = (color: number, length: number): Attachment => ({ bone: 'chest', shape: () => of(color, { ...DYED, wave: 0.07 }, put(drape({ top: 0.34, bottom: 0.7, height: length, from: Math.PI - 1.2, to: Math.PI + 1.2, cols: 9, rows: 4 }), [0, 0.12, 0])) });
export const pauldrons = (color: number, trim: number, size: number): Attachment => ({ bone: 'chest', shape: () => [
  ...of(color, STEEL, ...both(put(dome(0.3, 8, 3), [0.46, 0.1, 0], [0, 0, -0.35], [1.1 * size, 0.9 * size, 1.1 * size]))),
  ...of(trim, GOLD, ...both(put(ring(0.31, 0.045, 10, 4), [0.48, 0.09, 0], [Math.PI / 2, -0.35, 0], size))),
] });
const kettleHat: Attachment = { bone: 'head', shape: () => [
  ...of(IRON, { ...STEEL, glow: 0.08 }, put(dome(0.57, 11, 4), [0, 0.5, 0]), put(cyl(0.6, 0.86, 0.12, 12), [0, 0.52, 0])),
  ...of(ROYAL, DYED, put(cyl(0.61, 0.63, 0.13, 12), [0, 0.62, 0])),
] };
/** A closed helmet with a crest of feathers. */
const greatHelm = (steel: number, trim: number, plume: number, high: boolean): Attachment => ({ bone: 'head', shape: () => [
  ...of(steel, { ...STEEL, glow: 0.1 }, put(cyl(0.54, 0.6, 0.86, 10), [0, 0.42, 0]), put(dome(0.54, 10, 3), [0, 0.84, 0], [0, 0, 0], [1, 0.6, 1])),
  ...of(0x14161e, { rough: 0.6 }, put(box(0.78, 0.09, 0.08), [0, 0.46, 0.53])),
  ...of(trim, GOLD, put(box(0.12, 0.84, 0.08), [0, 0.42, 0.57]), put(cyl(0.61, 0.62, 0.1, 10), [0, 0.6, 0])),
  ...of(plume, { ...DYED, glow: 0.25, wave: 0.03 }, ...Array.from({ length: high ? 7 : 5 }, (_, i) => { const a = 0.55 - i * (high ? 0.36 : 0.4); return put(ball(0.19 - i * 0.008), [0, 0.86 + Math.cos(a) * (high ? 0.62 : 0.44), Math.sin(a) * 0.62 - 0.06], [a, 0, 0], [0.55, high ? 1.7 : 1.15, 1.15]); })),
] });
const dragonHelm = (scales: number, fin: number, big: boolean): Attachment => ({ bone: 'head', shape: () => [
  ...of(scales, { ...STEEL, glow: 0.14 }, put(dome(0.6, 11, 4), [0, 0.48, 0]), put(cone(0.36, 0.6, 5), [0, 0.68, 0.62], [Math.PI / 2 + 0.25, 0, 0], [1, 1, 0.55]), put(drape({ top: 0.6, bottom: 0.64, height: 0.36, from: 0.9, to: Math.PI * 2 - 0.9, cols: 9, rows: 1 }), [0, 0.5, 0])),
  // the comb along the middle, and swept horns
  ...of(fin, { rough: 0.4, glow: 0.45 }, ...Array.from({ length: big ? 6 : 4 }, (_, i) => { const a = 0.5 - i * 0.42; return put(cone(0.13, big ? 0.56 : 0.36, 4), [0, 0.48 + Math.cos(a) * 0.74, Math.sin(a) * 0.74], [a, 0, 0], [0.5, 1, 1.2]); })),
  ...of(0xf0e4c8, { rough: 0.5, glow: 0.2 }, ...both(horn(big ? [[0.42, 0.72, 0.05], [0.74, 0.98, -0.2], [0.82, 1.36, -0.62]] : [[0.42, 0.72, 0.05], [0.62, 0.9, -0.2], [0.68, 1.08, -0.44]], 0.11))),
  ...of(big ? 0xfff0a0 : BRIGHT, lit(big ? 2 : 0.8), ...both(put(gem(0.07, 1.2), [0.2, 0.76, 0.58]))),
] });
const hornedHelm = (iron: number, trim: number, horns: number, big: boolean): Attachment => ({ bone: 'head', shape: () => [
  ...of(iron, { ...STEEL, glow: 0.08 }, put(dome(0.6, 10, 4), [0, 0.5, 0])),
  ...of(trim, GOLD, put(cyl(0.62, 0.62, 0.13, 10), [0, 0.52, 0]), put(box(0.11, 0.34, 0.1), [0, 0.42, 0.58])),
  ...of(horns, { rough: 0.5, glow: 0.22 }, ...both(horn(big ? [[0.5, 0.66, 0], [0.98, 0.76, 0.04], [1.18, 1.16, 0.1], [1.02, 1.6, 0.16]] : [[0.5, 0.66, 0], [0.82, 0.74, 0.04], [0.94, 1.1, 0.08]], big ? 0.19 : 0.15))),
] });
export const beard = (color: number): Attachment => ({ bone: 'head', shape: () => of(color, { ...DYED, glow: 0.2 }, ...[-0.22, 0, 0.22].map((x) => put(cone(0.17, 0.62, 5), [x, -0.02 + Math.abs(x) * 0.5, 0.45], [Math.PI, 0, -x * 0.8]))) });
export const fur = (color: number, tip: number): Attachment => ({ bone: 'chest', shape: () => Array.from({ length: 11 }, (_, i): Shape => {
  const a = (i / 11) * Math.PI * 2;
  return { geometry: put(new THREE.IcosahedronGeometry(0.2, 0), [Math.sin(a) * 0.44, 0.13 + (i % 2) * 0.05, Math.cos(a) * 0.33], [a, i, 0], [1, 0.75, 1]), color: i % 2 ? color : tip, ...DYED };
}) });
/** Bare arms with war paint, and a strap across the bare chest. */
export const bare = (paint: number): Attachment[] => [
  ...(['r', 'l'] as const).flatMap((s): Attachment[] => [
    { bone: `upperarm${s}`, shape: () => [...of(SKIN, LIVE, ball(0.21, 0), put(cyl(0.15, 0.17, 0.28, 7), [0, 0.13, 0])), ...of(paint, { ...DYED, glow: 0.35 }, put(cyl(0.172, 0.18, 0.08, 7), [0, 0.14, 0]))] },
    { bone: `lowerarm${s}`, shape: () => [...of(SKIN, LIVE, put(cyl(0.13, 0.15, 0.28, 7), [0, 0.11, 0])), ...of(0x5a2f1c, WOOD, put(cyl(0.155, 0.165, 0.16, 7), [0, 0.17, 0]))] },
    { bone: `hand${s}`, shape: () => of(SKIN, LIVE, put(ball(0.15, 0), [0, 0.07, 0])) },
  ]),
  { bone: 'chest', shape: () => [...of(SKIN, LIVE, put(cyl(0.44, 0.35, 0.62, 9), [0, -0.08, 0], [0, 0, 0], [1, 1, 0.86])), ...of(paint, { ...DYED, glow: 0.35 }, put(ring(1, 0.09, 14, 4), [0, -0.1, 0.01], [Math.PI / 2, 0.75, 0], [0.56, 0.4, 0.8]))] },
];

const SWORDSMAN = { eyes: [1, 1, 1] as [number, number, number], head: 0.84, idle: 'Idle', ready: 'Idle_Combat', walk: 'Running_A', strike: ['1H_Melee_Attack_Chop', '1H_Melee_Attack_Slice_Diagonal'], arrives: 0.42, lunge: 0.16 };
const GUARD = { clip: 'Block_Hit', at: 0.1, bones: /(arm|wrist|hand|handslot)l$/ };
const AXEMAN = { eyes: [1, 1, 1] as [number, number, number], head: 0.84, idle: '2H_Melee_Idle', ready: '2H_Melee_Idle', walk: 'Running_B', strike: ['2H_Melee_Attack_Chop', '2H_Melee_Attack_Spin'], arrives: 0.45, lunge: 0.24 };
const SPEARMAN = { eyes: [1, 1, 1] as [number, number, number], head: 0.84, idle: 'Idle_Combat', ready: 'Idle_Combat', walk: 'Running_A', strike: ['2H_Ranged_Aiming'], arrives: 0.3, lunge: 0.85, yaw: -ACROSS, hold: [SPEAR] };

export const SOLDIER_LOOKS: Record<SoldierId, SoldierLook> = {
  recruit: {
    ...SWORDSMAN, base: 'Knight', sources: body('Knight', { look: { dye: ROYAL, dyeCool: true, sat: 0.7 } }), look: look({}), scale: 1.04, height: 2.25, spark: [2.6, 1.8, 0.9], hold: [GUARD],
    attach: [sword(1.15, 0xdfe6ee, IRON), roundShield, kettleHat, tabard(ROYAL, WHITE)],
  },
  knight: {
    ...SWORDSMAN, base: 'Knight', sources: body('Knight', { look: { tint: 0xc4c8d4, dye: 0x9aa4b8, sat: 0.35, metal: 0.4 }, thick: 1.1 }), look: look({}), scale: 1.12, height: 2.55, spark: [3, 2, 0.8], hold: [GUARD],
    attach: [sword(1.35, 0xe8eef6, BRIGHT), kite(1, ROYAL, WHITE), greatHelm(0xb4bcc8, BRIGHT, ROYAL, false), pauldrons(0xb4bcc8, BRIGHT, 1), tabard(ROYAL, BRIGHT)],
  },
  paladin: {
    ...SWORDSMAN, base: 'Knight', sources: body('Knight', { look: { tint: 0xe4dccc, dye: 0xd0b880, sat: 0.4, metal: 0.4 }, thick: 1.2 }), look: look({ rim: 0xffd070, rimPower: 0.65 }), scale: 1.22, height: 2.95, spark: [4, 2.6, 0.8], hold: [GUARD],
    attach: [sword(1.6, 0xffe8b0, BRIGHT, 0.9), kite(1.25, WHITE, BRIGHT, true), greatHelm(WHITE, BRIGHT, ROYAL, true), pauldrons(WHITE, BRIGHT, 1.25), tabard(WHITE, BRIGHT), cloak(ROYAL, 1.05)],
  },
  berserk: {
    ...AXEMAN, base: 'Barbarian', sources: body('Barbarian', { look: { dye: 0x8a3a24 } }), look: look({ rim: 0xffa060 }), scale: 1.14, height: 2.5, spark: [3.6, 1.3, 0.4],
    attach: [{ shape: axe({ size: 1.25, iron: 0x6a4a44, edge: 0xffd0b4, glow: 0.45, shaft: 1.05 }), bone: 'handslotr' }, hornedHelm(0x6d7480, 0x8a4a2a, 0xe8dcc0, false), beard(0xa8521e), fur(0x5a3422, 0x9a6a44), ...bare(BLOOD), tabard(BLOOD, 0x5a1a14)],
  },
  bloodrage: {
    ...AXEMAN, base: 'Barbarian', sources: body('Barbarian', { look: { dye: BLOOD } }), look: look({ rim: 0xff6a40, rimPower: 0.7 }), scale: 1.26, height: 3, spark: [5, 0.9, 0.3],
    attach: [{ shape: axe({ size: 1.6, double: true, iron: 0x4a2622, edge: 0xff4a28, glow: 1.3, rune: 0xff5a28, shaft: 1 }), bone: 'handslotr' }, hornedHelm(0x3c3a44, BLOOD, 0xf4e8cc, true), beard(0xc8301c), fur(0x2e1c1c, BLOOD), ...bare(0xff4a28), tabard(0x7a1812, 0x1c1014)],
  },
  lancer: {
    ...SPEARMAN, base: 'Knight', sources: body('Knight', { look: { dye: JADE, dyeCool: true, sat: 0.7 } }), look: look({ rim: 0xb0ffc8 }), scale: 1.07, height: 2.3, spark: [1.2, 3, 1.8],
    attach: [spear(2.3, { head: 0xe4eef0, glow: 0.4, flag: JADE }), dragonHelm(0x3f8a72, BRIGHT, false), tabard(JADE, BRIGHT)],
  },
  dragoon: {
    ...SPEARMAN, base: 'Knight', sources: body('Knight', { look: { tint: 0xb8d0c4, dye: 0x147a54, dyeCool: true, sat: 0.6, metal: 0.4 }, thick: 1.12 }), look: look({ rim: 0x90ffb8, rimPower: 0.7 }), scale: 1.18, height: 2.85, spark: [0.8, 4.2, 2],
    attach: [spear(2.75, { head: 0x9cffd0, glow: 1.2, flag: BRIGHT, big: true }), dragonHelm(0x1f7a5a, 0x7dffb8, true), pauldrons(0x2f8a68, BRIGHT, 1.2), tabard(0x146a4a, BRIGHT), cloak(0x0f5a40, 0.9), { bone: 'chest', shape: () => of(DARK, STEEL, put(ring(0.4, 0.06, 12, 4), [0, 0.16, 0], [Math.PI / 2, 0, 0])) }],
  },
};
