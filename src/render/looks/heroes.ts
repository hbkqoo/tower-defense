import type { HeroId } from '../../sim/heroes';
import type { Attachment, Bone, Shape } from '../characters';
import { axe } from './crew';
import { BONE, CLOTH, GOLD, STEEL, WOOD, around, ball, belt, both, box, cone, crescent, cyl, dome, drape, even, gem, horn, lathe, lit, of, plate, put, ring, rod, streamer, strip } from './shapes';
import { bare, beard, body, cloak, look, pauldrons, tabard, type SoldierLook } from './soldiers';

/** The ten heroes, and the bear. Each has a trade of his own that one reads from the outline alone: shield, two axes, flame, javelins, antlers, bones, broad hat, feathers, beads, boiler. */
export type HeroLookId = HeroId | 'bear';
export interface HeroLook extends SoldierLook {
  /** where his blows leave him, as part of his height */
  hand: number;
  /** seconds that a blow of his takes on the screen */
  blow: number;
}

const BRIGHT = 0xf0b848;
const DYED = { ...CLOTH, glow: 0.16 };
const SKIN = 0xd9a07a;
const LIVE = { rough: 0.7, glow: 0.14 };
const EYES: [number, number, number] = [1, 1, 1];
const RIGHT: Bone = 'handslotr';
const LEFT: Bone = 'handslotl';
/** The clothes take the dye, the face stays as it was painted. */
const dressed: typeof body = (file, o = {}) => [...body(file, o).map((s) => ({ ...s, include: /_(Body|Arm.*|Leg.*)$/ })), { file, include: /_Head$/, look: { sat: 0.95, wear: 0.12 }, thick: o.thick }];
const wave = (n: number) => ({ ...DYED, wave: n });

/** Hair: a cap over the back of the head, and locks that fall down behind. `crown` leaves the forehead free. */
const mane = (color: number, o: { long: number; wide?: number; locks?: number; glow?: number }): Attachment => ({ bone: 'head', shape: () => [
  ...of(color, { ...DYED, glow: o.glow ?? 0.16 }, put(dome(0.6, 11, 4), [0, 0.5, -0.05], [-0.42, 0, 0], [1.03, 1.02, 1.04]), ...both(put(ball(0.2), [0.5, 0.34, 0.1], [0, 0, 0], [0.55, 1.5, 0.9]))),
  ...of(color, { ...DYED, glow: o.glow ?? 0.16, wave: 0.07 }, ...Array.from({ length: o.locks ?? 5 }, (_, i) => {
    const k = (o.locks ?? 5) > 1 ? i / ((o.locks ?? 5) - 1) * 2 - 1 : 0, w = o.wide ?? 0.42;
    return horn([[k * w, 0.62, -0.42 + Math.abs(k) * 0.2], [k * w * 1.2, 0.1, -0.62 + Math.abs(k) * 0.2], [k * w * 1.35, 0.1 - o.long * (1 - Math.abs(k) * 0.25), -0.7 + Math.abs(k) * 0.12]], 0.21, { sides: 6, tip: 0.1 });
  })),
] });
/** A long skirt from the hips to the ankles. */
const robe = (color: number, hem: number, o: { long?: number; wide?: number; rag?: number; open?: number } = {}): Attachment => ({ bone: 'hips', shape: () => {
  const { wide = 0.66, rag = 0, open = 0 } = o, long = (o.long ?? 0.74) * 1.42; // down to the ankles of the long legs, see heroic()
  return [
    ...of(color, wave(0.03), put(drape({ top: 0.38, bottom: wide, height: long, from: open, to: Math.PI * 2 - open, cols: 22, rows: 6, fold: 0.025, flare: 1.2, rag }), [0, 0.24, 0])),
    ...(rag ? [] : of(hem, wave(0.03), put(drape({ top: wide + 0.004, bottom: wide + 0.03, height: 0.1, from: open, to: Math.PI * 2 - open, cols: 22, rows: 1, fold: 0.025 }), [0, 0.26 - long, 0]))),
  ];
} });
const sash = (color: number, buckle: number): Attachment => ({ bone: 'hips', shape: () => [...of(color, DYED, put(cyl(0.43, 0.42, 0.17, 12), [0, 0.2, 0], [0, 0, 0], [1, 1, 0.86])), ...of(buckle, GOLD, put(gem(0.1, 1.1), [0, 0.2, 0.38]))] });
const bracers = (color: number, trim: number, surface = STEEL): Attachment[] => (['r', 'l'] as const).map((s) => ({ bone: `lowerarm${s}` as Bone, shape: () => [...of(color, surface, put(cyl(0.15, 0.18, 0.24, 8), [0, 0.13, 0])), ...of(trim, GOLD, put(ring(0.17, 0.03, 10, 4), [0, 0.03, 0], [Math.PI / 2, 0, 0]))] }));

// ---- 聖騎士 -----------------------------------------------------------------
const mace: Attachment = { bone: RIGHT, shape: () => [
  ...of(0x5a3a22, WOOD, put(cyl(0.05, 0.055, 1.15, 7), [0, 0.32, 0])),
  ...of(BRIGHT, GOLD, put(ball(0.1), [0, -0.28, 0]), put(cyl(0.1, 0.08, 0.14, 8), [0, 0.86, 0]), put(cone(0.1, 0.34, 6), [0, 1.42, 0]), ...around(6, () => put(plate([[0, -0.2], [0.2, -0.12], [0.26, 0.02], [0.18, 0.18], [0, 0.24]], 0.06, 0.02), [0.1, 1.1, 0]))),
  ...of(0xffd890, lit(1.8), put(ball(0.16), [0, 1.1, 0])),
] };
/** A shield as tall as himself, with a sun on it. */
const sunShield: Attachment = { bone: LEFT, at: [0.05, -0.05, 0.24], shape: () => {
  const rim = even([[0, -1.25], [0.42, -0.86], [0.62, -0.1], [0.62, 0.8], [0.3, 0.92], [0, 1.02]]);
  return [
    ...of(BRIGHT, GOLD, plate(rim, 0.1, 0.03)),
    ...of(0xb0242c, DYED, put(plate(rim, 0.1), [0, 0, 0.04], [0, 0, 0], [0.86, 0.9, 1])),
    ...of(BRIGHT, { ...GOLD, glow: 0.4 }, ...Array.from({ length: 12 }, (_, i) => put(cone(i % 2 ? 0.06 : 0.08, i % 2 ? 0.2 : 0.34, 4), [Math.cos(i * Math.PI / 6) * 0.34, 0.12 + Math.sin(i * Math.PI / 6) * 0.34, 0.11], [0, 0, i * Math.PI / 6 - Math.PI / 2]))),
    ...of(0xffdc90, lit(1.5), put(ball(0.22), [0, 0.12, 0.1], [0, 0, 0], [1, 1, 0.45])),
  ];
} };
/** An open helmet with two wings that stand up, and a halo behind it. */
const wingedHelm = (steel: number, trim: number, wing: number, halo?: number): Attachment => ({ bone: 'head', shape: () => [
  ...of(steel, { ...STEEL, glow: 0.12 }, put(dome(0.61, 11, 4), [0, 0.5, 0]), put(drape({ top: 0.61, bottom: 0.64, height: 0.46, from: 0.85, to: Math.PI * 2 - 0.85, cols: 10, rows: 1 }), [0, 0.52, 0])),
  ...of(trim, GOLD, put(cyl(0.63, 0.63, 0.12, 12), [0, 0.54, 0]), put(box(0.1, 0.34, 0.08), [0, 0.42, 0.6]), put(gem(0.1, 1.4), [0, 0.68, 0.6])),
  ...of(wing, { ...CLOTH, glow: 0.32 }, ...[0, 1, 2, 3].flatMap((i) => both(put(plate([[-0.08, 0], [0.09, 0], [0.12, 0.42 - i * 0.05], [0, 0.72 - i * 0.12]], 0.06, 0.02), [0.6, 0.56 - i * 0.03, -0.04 - i * 0.13], [-0.25 - i * 0.34, Math.PI / 2, 0])))),
  ...(halo ? of(halo, lit(1.7), put(ring(0.82, 0.035, 28, 4), [0, 0.66, -0.42])) : []),
] });

// ---- 狂戰士 -----------------------------------------------------------------
const topknot = (color: number): Attachment => ({ bone: 'head', shape: () => [
  ...of(SKIN, LIVE, put(dome(0.6, 11, 4), [0, 0.5, -0.02], [-0.2, 0, 0])),
  ...of(color, wave(0.05), ...Array.from({ length: 8 }, (_, i) => { const a = 0.5 - i * 0.38; return put(cone(0.2, 0.86 - Math.abs(i - 3) * 0.05, 5), [0, 0.5 + Math.cos(a) * 0.72, Math.sin(a) * 0.72 - 0.03], [a - 0.25, 0, 0], [0.55, 1, 1.2]); })),
  ...of(color, wave(0.05), horn([[0, 0.3, -0.6], [0.05, -0.2, -0.75], [0, -0.75, -0.66]], 0.17, { sides: 6, tip: 0.3 })),
  ...of(BRIGHT, GOLD, put(ring(0.15, 0.05, 8, 4), [0.03, -0.3, -0.75], [Math.PI / 2, 0, 0])),
  ...of(0x2c9cff, { ...DYED, glow: 0.6 }, put(box(0.13, 0.36, 0.05), [0.24, 0.42, 0.51], [0, 0.35, 0]), put(box(0.13, 0.36, 0.05), [-0.24, 0.42, 0.51], [0, -0.35, 0])),
] });
const wolfPelt: Attachment = { bone: 'chest', shape: () => [
  ...of(0x9aa2ac, DYED, put(ball(0.34), [0.5, 0.2, 0.04], [0, 0, 0], [1, 0.8, 1.2]), put(cone(0.2, 0.42, 5), [0.54, 0.22, 0.46], [Math.PI / 2, 0, 0], [1, 1, 0.8]), ...[-0.12, 0.12].map((x) => put(cone(0.09, 0.24, 4), [0.5 + x, 0.48, 0.02]))),
  ...of(0xf0ece0, BONE, ...[-0.08, 0.08].map((x) => put(cone(0.035, 0.14, 4), [0.54 + x, 0.08, 0.54], [Math.PI, 0, 0]))),
  ...of(0xffb030, lit(1.6), ...[-0.12, 0.12].map((x) => put(ball(0.04, 0), [0.52 + x, 0.33, 0.33]))),
  ...of(0x7c848e, wave(0.05), put(drape({ top: 0.36, bottom: 0.62, height: 0.95, from: Math.PI - 1.1, to: Math.PI + 1.1, cols: 9, rows: 4, rag: 0.35 }), [0, 0.14, 0])),
] };

// ---- 焰術師 -----------------------------------------------------------------
const flame = (at: [number, number, number], s: number): Shape[] => [
  ...of(0xff5a18, { ...lit(2.2), wave: 0.06 }, ...around(5, (i) => put(horn([[0.12, -0.1, 0], [0.2, 0.18, 0], [0.04, 0.5 + (i % 2) * 0.14, 0]], 0.1, { sides: 5 }), at, [0, 0, 0], s))),
  ...of(0xffd070, lit(3), put(ball(0.17), [at[0], at[1] + 0.05 * s, at[2]], [0, 0, 0], s)),
];
const flameStaff: Attachment = { bone: RIGHT, shape: () => [
  ...of(0x4a2030, WOOD, put(cyl(0.05, 0.055, 2.3, 7), [0, 0.32, 0])),
  ...of(BRIGHT, GOLD, put(ring(0.075, 0.03, 8, 4), [0, 0.6, 0], [Math.PI / 2, 0, 0]), ...around(3, () => horn([[0.05, 1.36, 0], [0.32, 1.54, 0], [0.28, 1.9, 0]], 0.055))),
  ...flame([0, 1.7, 0], 0.95),
] };
const emberCrown: Attachment = { bone: 'head', shape: () => [
  ...of(BRIGHT, GOLD, put(ring(0.58, 0.05, 18, 4), [0, 0.68, -0.02], [Math.PI / 2 - 0.12, 0, 0]), ...around(7, (i) => put(cone(0.07, i === 3 ? 0.4 : 0.26, 4), [0, 0.84, 0.57]), -1.3, 1.3)),
  ...of(0xff6a20, lit(2.4), put(gem(0.09, 1.5), [0, 0.76, 0.62])),
] };

// ---- 亞馬遜戰士 -------------------------------------------------------------
const javelin = (glow: number): Shape[] => [
  ...of(0xc89a50, { ...WOOD, glow: 0.12 }, put(cyl(0.036, 0.036, 2.1, 6), [0, 0, 0.1], [Math.PI / 2, 0, 0])),
  ...of(0xfff0b8, lit(glow), put(gem(0.11, 3), [0, 0, 1.36], [Math.PI / 2, 0, 0])),
  ...of(0x28c0b8, DYED, put(ring(0.05, 0.03, 8, 4), [0, 0, 1.02]), put(streamer(0.1, 0.05, 0.5, { drop: 0.3 }), [0, 0, 1])),
];
const quiver: Attachment = { bone: 'chest', at: [-0.1, -0.02, -0.42], turn: [0, 0, 0.42], shape: () => [
  ...of(0x7a4a26, WOOD, put(cyl(0.2, 0.16, 0.85, 8), [0, -0.05, 0])), ...of(BRIGHT, GOLD, put(ring(0.2, 0.035, 10, 4), [0, 0.36, 0], [Math.PI / 2, 0, 0])),
  ...of(0xc89a50, WOOD, ...[[-0.08, 0], [0.09, 0.03], [0, -0.08]].map(([x, z]) => put(cyl(0.03, 0.03, 0.7, 5), [x, 0.65, z]))),
  ...of(0xfff0b8, lit(1.1), ...[[-0.08, 0], [0.09, 0.03], [0, -0.08]].map(([x, z]) => put(gem(0.085, 2.6), [x, 1.1, z]))),
] };
const buckler: Attachment = { bone: LEFT, at: [0.05, 0, 0.2], shape: () => [
  ...of(BRIGHT, GOLD, put(cyl(0.56, 0.56, 0.08, 18), [0, 0, 0], [Math.PI / 2, 0, 0])), ...of(0x1f9a98, DYED, put(cyl(0.46, 0.46, 0.05, 18), [0, 0, 0.04], [Math.PI / 2, 0, 0])),
  ...of(0xfff0b8, lit(0.9), put(plate([[0.08, 0.36], [-0.17, -0.04], [0, 0], [-0.09, -0.36], [0.18, 0.1], [0.01, 0.06]], 0.05), [0, 0, 0.09])),
] };

// ---- 德魯依 -----------------------------------------------------------------
const LEAF = 0x5fae38;
const leaf = (at: [number, number, number], turn: [number, number, number], s: number) => put(plate([[0, 0], [0.09, 0.14], [0, 0.36], [-0.09, 0.14]], 0.02), at, turn, s);
const antlers: Attachment = { bone: 'head', shape: () => [
  ...of(0xd8c49c, { ...BONE, glow: 0.16 }, ...[
    [[0.3, 0.92, 0.05], [0.62, 1.3, -0.05], [0.9, 1.6, 0.02], [0.84, 2.05, 0.12]], [[0.56, 1.22, -0.03], [0.54, 1.5, 0.22], [0.46, 1.72, 0.34]], [[0.82, 1.5, 0], [1.14, 1.62, 0.12], [1.28, 1.88, 0.16]],
  ].flatMap((p, i) => both(horn(p as [number, number, number][], i ? 0.075 : 0.105)))),
  ...of(0x5b3d24, DYED, put(ring(0.58, 0.07, 14, 4), [0, 0.72, -0.02], [Math.PI / 2 - 0.1, 0, 0])),
  ...of(LEAF, DYED, ...around(13, (i) => leaf([0, 0.72, 0.6], [i % 2 ? 0.9 : -0.3, 0, i % 2 ? 0.5 : -0.5], 0.85))),
] };
const livingStaff: Attachment = { bone: RIGHT, shape: () => [
  ...of(0x6a4526, WOOD, horn([[0.03, -0.85, 0], [-0.04, -0.2, 0.03], [0.04, 0.5, -0.03], [0, 1.2, 0]], 0.09, { tip: 0.8, sides: 6 }), horn([[0, 1.15, 0], [0.34, 1.4, 0], [0.36, 1.8, 0], [0.05, 2.0, 0]], 0.08), horn([[0, 1.15, 0], [-0.28, 1.35, 0.05], [-0.36, 1.7, 0.03]], 0.07)),
  ...of(0x9cff5a, lit(1.9), put(gem(0.17, 1.3), [0.02, 1.6, 0])),
  ...of(LEAF, { ...DYED, wave: 0.04 }, leaf([0.36, 1.7, 0], [0, 0, -1], 1.1), leaf([0.05, 2, 0], [0, 0, 0.6], 1.1), leaf([-0.36, 1.68, 0], [0.4, 0, 0.7], 1.1), leaf([-0.1, 1.2, 0.05], [0.7, 0, 1.4], 1)),
] };
const mossCloak: Attachment = { bone: 'chest', shape: () => [
  ...of(0x3f6a2c, wave(0.05), put(drape({ top: 0.36, bottom: 0.74, height: 1.05, from: Math.PI - 1.3, to: Math.PI + 1.3, cols: 11, rows: 4, rag: 0.3 }), [0, 0.14, 0])),
  ...of(LEAF, DYED, ...around(15, (i) => leaf([0, 0.24, 0.4 + (i % 2) * 0.05], [i % 2 ? 1.9 : 1.5, 0, 0.3], 1.15))), ...of(0x8a5a34, DYED, ...both(put(ball(0.26, 0), [0.46, 0.13, 0], [0.3, 0.4, 0], [1.1, 0.75, 1.1]))),
] };
const FUR = 0x7a4a2a;
const TUFT = 0x9c6a40;
/** Every bone of the man gets its share of the bear. */
const bearParts: Attachment[] = [
  { bone: 'head', shape: () => [
    ...of(FUR, DYED, put(ball(0.62, 1), [0, 0.42, -0.04], [0, 0, 0], [1.05, 0.92, 1]), ...both(put(ball(0.19, 1), [0.44, 0.92, -0.08], [0, 0, 0], [1, 1, 0.6]))), ...of(0x4a2a1a, DYED, ...both(put(ball(0.11, 0), [0.44, 0.93, 0.02]))),
    ...of(TUFT, DYED, put(lathe([[0.18, 0.5], [0.29, 0.4], [0.36, 0]], 8), [0, 0.3, 0.42], [Math.PI / 2, 0, 0], [1, 1, 0.8]), ...both(put(cone(0.2, 0.44, 5), [0.52, 0.22, 0.02], [0, 0, -2.2]))),
    ...of(0x1c1416, { rough: 0.3 }, put(ball(0.12, 1), [0, 0.42, 0.92], [0, 0, 0], [1.2, 0.8, 0.7]), put(box(0.34, 0.14, 0.4), [0, 0.12, 0.68], [0.25, 0, 0])),
    ...of(0xfff4dc, { ...BONE, glow: 0.3 }, ...both(put(cone(0.05, 0.2, 4), [0.13, 0.16, 0.84], [Math.PI, 0, 0]))), ...of(0xb4ff60, lit(2.6), ...both(put(ball(0.075, 1), [0.24, 0.58, 0.5]))),
  ] },
  { bone: 'chest', shape: () => [
    ...of(FUR, DYED, put(ball(0.72, 1), [0, 0, -0.06], [0, 0, 0], [1.12, 0.95, 0.95])), ...of(TUFT, DYED, put(ball(0.46, 1), [0, -0.12, 0.34], [0, 0, 0], [1, 1.1, 0.7])),
    ...of(FUR, DYED, ...Array.from({ length: 12 }, (_, i) => put(cone(0.19, 0.52, 5), [Math.sin(i * 0.9 + 2.2) * 0.5, 0.42 - (i % 3) * 0.24, -0.42 - (i % 2) * 0.14], [-2.2, 0, Math.sin(i * 0.9 + 2.2) * -0.6]))),
    ...of(LEAF, lit(0.7), ...around(9, (i) => leaf([0, 0.42, 0.56], [i % 2 ? 1.9 : 1.4, 0, 0.3], 1.1))),
  ] },
  { bone: 'hips', shape: () => of(FUR, DYED, put(ball(0.62, 1), [0, 0.1, -0.03], [0, 0, 0], [1.08, 0.85, 1])) },
  ...(['r', 'l'] as const).flatMap((s): Attachment[] => [
    { bone: `upperarm${s}`, shape: () => of(FUR, DYED, put(ball(0.34, 1), [0, 0.05, 0], [0, 0, 0], [1, 1.15, 1])) },
    { bone: `lowerarm${s}`, shape: () => [...of(FUR, DYED, put(cyl(0.27, 0.25, 0.4, 8), [0, 0.12, 0])), ...of(TUFT, DYED, ...around(5, () => put(cone(0.1, 0.32, 4), [0, 0.02, 0.24], [2.7, 0, 0])))] },
    { bone: `hand${s}`, shape: () => [...of(FUR, DYED, put(ball(0.29, 1), [0, 0.1, 0])), ...of(0xf4ead0, { ...BONE, glow: 0.35 }, ...[-0.16, -0.05, 0.06, 0.17].map((z) => horn([[0, 0.3, z], [0.05, 0.48, z], [0.16, 0.6, z]], 0.055)))] },
    { bone: `upperleg${s}`, shape: () => of(FUR, DYED, put(ball(0.32, 1), [0, 0.08, 0], [0, 0, 0], [1, 1.1, 1])) },
    { bone: `lowerleg${s}`, shape: () => of(FUR, DYED, put(cyl(0.28, 0.25, 0.34, 8), [0, 0.1, 0])) },
  ]),
];

// ---- 引魂者 -----------------------------------------------------------------
const SOUL = 0x58f0d0;
const skull = (at: [number, number, number], s: number): Shape[] => [
  ...of(0xf0e8d4, { ...BONE, glow: 0.18 }, put(ball(0.26, 1), at, [0, 0, 0], [s, s * 0.95, s]), put(box(0.24, 0.16, 0.2), [at[0], at[1] - 0.22 * s, at[2] + 0.08 * s], [0, 0, 0], s)),
  ...of(SOUL, lit(3), ...[-0.1, 0.1].map((x) => put(ball(0.065, 0), [at[0] + x * s, at[1] - 0.01, at[2] + 0.22 * s], [0, 0, 0], s))),
];
const scythe: Attachment = { bone: RIGHT, shape: () => [
  ...of(0xe4dac0, { ...BONE, glow: 0.1 }, put(cyl(0.05, 0.06, 2.4, 6), [0, 0.35, 0]), ...[-0.4, 0.2, 0.8].map((y) => put(ball(0.085, 0), [0, y, 0]))),
  ...skull([0, 1.5, 0.02], 0.9),
  ...of(0x7ff8e0, lit(1.3), put(plate(crescent(0.95, 0.3, 0.15, 1.9, 9), 0.05, 0.03), [-0.1, 0.86, 0], [0, 0, 0.35])),
] };
const boneArmour: Attachment = { bone: 'chest', shape: () => [
  ...skull([0.52, 0.2, 0.06], 1.15), ...skull([-0.52, 0.2, 0.06], 1.15),
  ...of(0xe8dec6, { ...BONE, glow: 0.16 }, ...[0, 1, 2].flatMap((i) => both(horn([[0.05, 0.08 - i * 0.16, 0.42], [0.34, 0.12 - i * 0.16, 0.36], [0.46, 0.02 - i * 0.16, 0]], 0.055, { tip: 0.6 }))), ...[0, 1, 2].flatMap((i) => both(horn([[0.42 + i * 0.12, 0.34, -0.1], [0.62 + i * 0.16, 0.66 - i * 0.06, -0.2], [0.6 + i * 0.24, 0.98 - i * 0.18, -0.16]], 0.07)))),
] };
const soulLamp: Attachment = { bone: LEFT, at: [0, 0.1, 0.05], shape: () => [...of(SOUL, { ...lit(2.4), wave: 0.05 }, ...around(4, (i) => horn([[0.09, 0, 0], [0.17, 0.2, 0], [0.02, 0.44 + (i % 2) * 0.12, 0]], 0.085, { sides: 5 }))), ...of(0xd8fff4, lit(3), ball(0.13))] };

// ---- 獵魔人 -----------------------------------------------------------------
const SILVER = 0xdfe8f4;
/** A crossbow with two pairs of limbs. Points along +z, held like a rifle. */
const greatBow: Attachment = { bone: RIGHT, turn: [0, Math.PI / 2 + 0.3, 0], at: [0.02, 0, -0.03], shape: () => [
  ...of(0x3c2430, WOOD, put(box(0.12, 0.15, 1.5), [0, 0, 0.42]), put(box(0.11, 0.28, 0.36), [0, -0.12, -0.42], [0.2, 0, 0])),
  ...of(SILVER, { ...STEEL, glow: 0.3 }, ...[0, 0.22].flatMap((k) => both(horn([[0.03, 0.04, 1.08 - k], [0.42, 0.04, 1.16 - k], [0.82 - k, 0.04, 0.82 - k]], 0.06, { tip: 0.4 }))), put(box(0.16, 0.1, 0.3), [0, 0.06, 1.05])),
  ...of(0xe8f4ff, lit(0.5), ...both(rod([0, 0.06, 0.18], [0.8, 0.04, 0.84], 0.012, 4))),
  ...of(0xffffff, lit(2), put(gem(0.075, 3), [0, 0.12, 1.36], [Math.PI / 2, 0, 0])), ...of(SILVER, STEEL, put(cyl(0.022, 0.022, 1.1, 5), [0, 0.12, 0.72], [Math.PI / 2, 0, 0])),
] };
const broadHat = (color: number, band: number): Attachment => ({ bone: 'head', shape: () => [
  ...of(color, DYED, put(lathe([[0.5, 0.0], [1.0, 0.1], [1.04, 0.15], [0.56, 0.1], [0.5, 0.5], [0.34, 0.62], [0, 0.56]], 16), [0, 0.6, 0], [0.06, 0, 0])),
  ...of(band, { ...DYED, glow: 0.3 }, put(cyl(0.57, 0.59, 0.12, 14), [0, 0.76, 0.01], [0.06, 0, 0])), ...of(SILVER, { ...STEEL, glow: 0.4 }, put(gem(0.11, 1.4), [0, 0.8, 0.59])),
  ...of(band, wave(0.08), put(streamer(0.16, 0.24, 0.85, { drop: 0.35 }), [0.2, 0.8, -0.5], [0, -0.2, 0])),
] });
const wrap = (color: number, tail: number): Attachment => ({ bone: 'chest', shape: () => [
  ...of(color, DYED, put(ring(0.29, 0.14, 11, 6), [0, 0.26, 0.02], [Math.PI / 2 - 0.2, 0, 0], [1.12, 1.05, 1])),
  ...of(color, wave(0.18), put(streamer(0.3, 0.42, tail, { drop: 0.2, rows: 8 }), [0.14, 0.28, -0.26], [0.1, 0.18, 0.1]), put(streamer(0.26, 0.36, tail * 0.78, { drop: 0.35, rows: 7 }), [-0.14, 0.24, -0.26], [0.1, -0.2, -0.2])),
] });

// ---- 暗影刺客 ---------------------------------------------------------------
const VOID = 0x46c8ff;
const talon = (flip: number): Attachment => ({ bone: flip > 0 ? RIGHT : LEFT, turn: [0, flip > 0 ? 0 : Math.PI, 0], shape: () => [
  ...of(0x1a2436, WOOD, cyl(0.045, 0.05, 0.36, 6)), ...of(SILVER, STEEL, put(ring(0.09, 0.03, 8, 4), [0, -0.24, 0])),
  ...of(0xbfe8ff, lit(0.6), plate([[-0.05, 0.16], [0.09, 0.14], [0.3, 0.5], [0.34, 0.92], [0.16, 1.32], [0.18, 0.92], [0.08, 0.55]], 0.06, 0.03)), ...of(VOID, lit(2.2), plate([[0.09, 0.14], [0.12, 0.14], [0.34, 0.5], [0.38, 0.94], [0.16, 1.36], [0.33, 0.92], [0.28, 0.52]], 0.035)),
] });
const feathers = (dark: number, tip: number): Attachment => ({ bone: 'chest', shape: () => {
  const quill = (w: number, l: number) => plate([[0, 0], [w, -l * 0.35], [w * 0.6, -l * 0.8], [0, -l], [-w * 0.6, -l * 0.8], [-w, -l * 0.35]], 0.03, 0.01);
  return [0, 1, 2].flatMap((row) => of(row === 2 ? tip : dark, { ...DYED, glow: row === 2 ? 0.4 : 0.1 }, ...around(11 - row, () => put(quill(0.13, 0.5 + (2 - row) * 0.24), [0, 0.26 - row * 0.02, 0.36 + row * 0.05], [-0.75 + (2 - row) * 0.3, 0, 0]), 0.75, Math.PI * 2 - 0.75)));
} });

// ---- 武僧 -------------------------------------------------------------------
const CHI = 0xffc040;
const beads: Attachment = { bone: 'chest', shape: () => of(0x8a2418, { rough: 0.35, glow: 0.3 }, ...around(14, () => put(ball(0.105, 1), [0, 0.12, 0.45])).map((g, i) => { const a = (i / 14) * Math.PI * 2; return put(g, [0, Math.cos(a) > 0 ? -0.34 * Math.cos(a) ** 2 : 0.08, 0.04]); })) };
export const fists: Attachment[] = (['r', 'l'] as const).map((s) => ({ bone: `hand${s}` as Bone, shape: () => [...of(0xe8c088, DYED, put(cyl(0.165, 0.16, 0.2, 8), [0, -0.02, 0])), ...of(CHI, lit(1.5), put(ring(0.21, 0.035, 12, 4), [0, 0.1, 0], [Math.PI / 2, 0, 0])), ...of(SKIN, LIVE, put(ball(0.17, 1), [0, 0.1, 0]))] }));
const shaven: Attachment = { bone: 'head', shape: () => [
  ...of(SKIN, LIVE, put(dome(0.6, 12, 5), [0, 0.5, -0.02], [-0.25, 0, 0]), ...both(put(ball(0.12, 0), [0.56, 0.38, 0], [0, 0, 0], [0.5, 1, 0.8]))),
  ...of(0xd84a18, lit(1), ...[-0.13, 0, 0.13].map((x) => put(ball(0.045, 0), [x, 0.86 - Math.abs(x) * 0.25, 0.47]))),
  ...of(0xe8e2d4, { ...DYED, glow: 0.24 }, put(cone(0.2, 0.86, 6), [0, -0.12, 0.42], [Math.PI - 0.1, 0, 0], [1, 1, 0.6]), ...both(put(box(0.22, 0.07, 0.07), [0.2, 0.52, 0.53], [0, 0.3, -0.2])), ...both(horn([[0.06, 0.18, 0.55], [0.24, 0.12, 0.55], [0.32, -0.22, 0.5]], 0.06))),
] };
const oneShoulder: Attachment = { bone: 'chest', shape: () => [
  ...of(0xe8761c, DYED, put(cyl(0.45, 0.38, 0.6, 11), [0, -0.1, 0], [0, 0, 0], [1, 1, 0.86]), put(ball(0.27), [0.42, 0.12, 0], [0, 0, 0], [1, 0.8, 1.1])),
  ...of(0xf2c038, DYED, put(ring(1, 0.08, 16, 4), [0, -0.08, 0.01], [Math.PI / 2, 0.7, 0], [0.58, 0.43, 1])), ...of(SKIN, LIVE, put(ball(0.25), [-0.36, 0.1, 0.04], [0, 0, 0], [1, 0.9, 1.1])),
] };

// ---- 戰爭工匠 ---------------------------------------------------------------
const COPPER = 0xd07838;
export const rivetGun: Attachment = { bone: RIGHT, turn: [0, Math.PI / 2 + 0.3, 0], at: [0.02, 0, -0.03], shape: () => [
  ...of(0x4a505c, STEEL, put(cyl(0.17, 0.17, 0.62, 10), [0, 0.04, 0.34], [Math.PI / 2, 0, 0]), put(cyl(0.08, 0.1, 0.55, 8), [0, 0.04, 0.88], [Math.PI / 2, 0, 0]), put(box(0.12, 0.26, 0.34), [0, -0.1, -0.24], [0.2, 0, 0])),
  ...of(COPPER, GOLD, ...[0.12, 0.34, 0.56].map((z) => put(ring(0.18, 0.035, 12, 4), [0, 0.04, z])), put(cyl(0.15, 0.1, 0.16, 8), [0, 0.04, 1.18], [Math.PI / 2, 0, 0]), put(cyl(0.13, 0.13, 0.3, 9), [0, 0.3, 0.3])),
  ...of(0xff9a30, lit(2.2), put(cyl(0.1, 0.1, 0.02, 8), [0, 0.04, 1.27], [Math.PI / 2, 0, 0]), put(ball(0.09, 0), [0, 0.48, 0.3])),
] };
const boiler: Attachment = { bone: 'chest', at: [0, 0, -0.56], shape: () => [
  ...of(COPPER, GOLD, put(cyl(0.36, 0.36, 0.74, 12), [0, -0.02, 0]), put(dome(0.36, 12, 3), [0, 0.35, 0], [0, 0, 0], [1, 0.6, 1]), put(dome(0.36, 12, 3), [0, -0.39, 0], [Math.PI, 0, 0], [1, 0.5, 1])),
  ...of(0x3c424e, STEEL, ...[-0.26, 0.2].map((y) => put(ring(0.365, 0.035, 16, 4), [0, y, 0], [Math.PI / 2, 0, 0])), ...both(horn([[0.22, 0.42, 0], [0.34, 0.85, -0.04], [0.42, 1.25, -0.1]], 0.1, { tip: 0.95, sides: 7 })), ...both(put(cyl(0.15, 0.11, 0.14, 8), [0.43, 1.28, -0.1]))),
  ...of(0xff9a30, lit(2), put(cyl(0.16, 0.16, 0.05, 10), [0, -0.04, -0.36], [Math.PI / 2, 0, 0])), ...of(0x3c424e, STEEL, put(ring(0.17, 0.035, 12, 4), [0, -0.04, -0.38]), put(box(0.32, 0.03, 0.04), [0, -0.04, -0.4]), put(box(0.03, 0.32, 0.04), [0, -0.04, -0.4])),
] };
const goggles: Attachment = { bone: 'head', shape: () => [
  ...of(0x4a2c1c, DYED, put(ring(0.6, 0.055, 16, 4), [0, 0.68, -0.02], [Math.PI / 2 - 0.12, 0, 0])),
  ...both(put(cyl(0.18, 0.2, 0.16, 12), [0.21, 0.74, 0.54], [Math.PI / 2 - 0.2, 0, 0])).flatMap((g) => of(COPPER, GOLD, g)), ...both(put(cyl(0.135, 0.135, 0.02, 12), [0.21, 0.757, 0.63], [Math.PI / 2 - 0.2, 0, 0])).flatMap((g) => of(0x8ff0ff, lit(1.8), g)),
] };
const buns = (color: number): Attachment => ({ bone: 'head', shape: () => [
  ...of(color, { ...DYED, glow: 0.22 }, put(dome(0.6, 11, 4), [0, 0.5, -0.05], [-0.42, 0, 0], [1.03, 1.02, 1.04]), ...both(put(ball(0.27), [0.46, 0.98, -0.2])), ...both(put(ball(0.18), [0.52, 0.3, 0.12], [0, 0, 0], [0.5, 1.6, 0.8]))),
] });
const apron: Attachment = { bone: 'hips', shape: () => [...of(0x8a5228, DYED, put(strip(0.6, 0.7, 0.92, { bow: 0.05 }), [0, 0.26, 0.4])), ...of(COPPER, GOLD, put(box(0.88, 0.12, 0.8), [0, 0.2, 0])), ...of(0xb8c0cc, STEEL, put(box(0.08, 0.42, 0.06), [0.4, 0.02, 0.26], [0, 0, 0.1]), put(ring(0.1, 0.04, 8, 4), [0.42, -0.2, 0.27]))] };

/** the light of each of them: on the ground, in the air and on the plate */
export const HERO_COLOR: Record<HeroId, number> = { crusader: 0xffd070, barbarian: 0x6a9cff, sorceress: 0xff7030, amazon: 0xffe46a, druid: 0x8be04a, necromancer: 0x4ff0d0, hunter: 0xc48aff, assassin: 0x3ce0ff, monk: 0xffb030, artificer: 0xff9a50 };

// ---- everybody ---------------------------------------------------------------
const ONE_HAND = { eyes: EYES, head: 0.86, idle: 'Idle', ready: 'Idle_Combat', walk: 'Running_A', strike: ['1H_Melee_Attack_Chop', '1H_Melee_Attack_Slice_Diagonal'], arrives: 0.42, lunge: 0.2, hand: 0.45, blow: 0.6 };
const CASTER = { ...ONE_HAND, ready: 'Idle', strike: ['Spellcast_Shoot'], arrives: 0.45, lunge: 0, hand: 0.6, blow: 0.62 };
/** Upright staff while standing and walking. */
const STAFF = { clip: 'Idle_Combat', at: 0.3, bones: /(arm|wrist|hand|handslot)r$/ };
const GUARD = { clip: 'Block_Hit', at: 0.1, bones: /(arm|wrist|hand|handslot)l$/ };
const AIM = { clip: '2H_Ranged_Aiming', at: 0.2, bones: /(arm|wrist|hand|handslot)/ };
const SHOOTER = { ...ONE_HAND, ready: 'Idle_Combat', strike: ['2H_Ranged_Shoot'], arrives: 0.12, lunge: 0, hand: 0.5, blow: 0.4, yaw: -0.3, hold: [AIM] };

/** Tall and grown up instead of toy-like, with round surfaces, scratched steel and worn cloth. The bear keeps his own shape. */
const heroic = (looks: Record<HeroLookId, HeroLook>): Record<HeroLookId, HeroLook> => Object.fromEntries(Object.entries(looks).map(([id, l]) => {
  const surface = { wear: 0.42, smooth: 0.75, ...l.look };
  if (id === 'bear') return [id, { ...l, look: surface }];
  const legs = 1.55, tall = 1.08, scale = l.scale * 0.95;
  return [id, { ...l, look: surface, scale, legs, tall, head: l.head * 0.8, height: ((l.height / l.scale) * 0.94 + (legs - 1) * 0.52) * scale * tall }];
})) as Record<HeroLookId, HeroLook>;

export const HERO_LOOKS: Record<HeroLookId, HeroLook> = heroic({
  crusader: {
    ...ONE_HAND, base: 'Knight', sources: dressed('Knight', { look: { tint: 0xe8e4e0, dye: 0xb0a8a0, sat: 0.35, metal: 0.45 }, thick: 1.2 }), look: look({ rim: 0xffd070, rimPower: 0.8 }), scale: 1.42, height: 3.35, spark: [4.4, 2.9, 0.9], hold: [GUARD],
    attach: [mace, sunShield, wingedHelm(0xd8dce4, BRIGHT, 0xffffff, 0xffd070), pauldrons(0xd8dce4, BRIGHT, 1.3), tabard(0xb0242c, BRIGHT), cloak(0xb0242c, 1.1)],
  },
  barbarian: {
    ...ONE_HAND, idle: 'Idle_Combat', base: 'Barbarian', sources: dressed('Barbarian', { look: { dye: 0x5a4a3c }, thick: 1.12 }), look: look({ rim: 0x9ad0ff, rimPower: 0.8 }), scale: 1.5, height: 3.4, walk: 'Running_B', strike: ['Dualwield_Melee_Attack_Chop', '2H_Melee_Attack_Spin'], lunge: 0.3, spark: [1.4, 2.8, 4.6], blow: 0.66,
    attach: [{ shape: axe({ size: 1.2, double: true, iron: 0x5c6674, edge: 0xd8f0ff, glow: 0.7, rune: 0x4ab0ff }), bone: RIGHT }, { shape: axe({ size: 1.2, double: true, iron: 0x5c6674, edge: 0xd8f0ff, glow: 0.7, rune: 0x4ab0ff }), bone: LEFT }, topknot(0xd8641c), beard(0xd8641c), ...bare(0x2c9cff), wolfPelt, tabard(0x5a4030, 0x9aa2ac), ...bracers(0x5a3a26, 0xb8c0cc, WOOD)],
  },
  sorceress: {
    ...CASTER, base: 'Mage', sources: dressed('Mage', { look: { dye: 0xc8301c } }), look: look({ rim: 0xff9040, rimPower: 0.8 }), scale: 1.32, height: 3.1, spark: [5, 1.6, 0.35], hold: [STAFF],
    attach: [flameStaff, mane(0xe8481c, { long: 0.95, glow: 0.3 }), emberCrown, robe(0xa81c20, BRIGHT, { wide: 0.72 }), sash(0x5a1424, BRIGHT), { bone: 'chest', shape: () => [...of(0x5a1424, DYED, put(drape({ top: 0.3, bottom: 0.56, height: -0.34, from: 0.9, to: Math.PI * 2 - 0.9, cols: 10, rows: 2 }), [0, 0.12, 0])), ...of(BRIGHT, GOLD, put(gem(0.11, 1.4), [0, 0.02, 0.44])), ...of(0xff8a30, wave(0.08), ...both(put(streamer(0.24, 0.42, 0.95, { drop: 0.75 }), [0.32, 0.05, -0.26], [0.2, -0.25, 0])))] }],
  },
  amazon: {
    ...ONE_HAND, base: 'Rogue', sources: dressed('Rogue', { look: { dye: 0x1f9a98 } }), look: look({ rim: 0xffe890, rimPower: 0.8 }), scale: 1.36, height: 3.3, strike: ['Throw'], arrives: 0.45, lunge: 0, hand: 0.62, blow: 0.62, spark: [4.6, 3.8, 1.2], hold: [GUARD],
    attach: [{ shape: () => javelin(1.4), bone: RIGHT, turn: [-0.25, 0, 0] }, buckler, quiver, mane(0xf4d060, { long: 1.05, wide: 0.24, locks: 3, glow: 0.3 }), wingedHelm(BRIGHT, 0xfff0c0, 0xf4fbff), pauldrons(BRIGHT, 0x1f9a98, 0.95), tabard(0x1f9a98, BRIGHT), ...bracers(BRIGHT, 0x1f9a98, GOLD)],
  },
  druid: {
    ...CASTER, base: 'Mage', sources: dressed('Mage', { look: { dye: 0x7a5a34 } }), look: look({ rim: 0xa8ff70, rimPower: 0.75 }), scale: 1.4, height: 3.5, spark: [1.4, 4, 0.5], hold: [STAFF],
    attach: [livingStaff, antlers, beard(0xb07a44), mane(0x8a5a30, { long: 0.7 }), mossCloak, robe(0x5a4428, LEAF, { wide: 0.6, long: 0.6 }), sash(0x4a3018, 0x9cff5a)],
  },
  bear: {
    ...ONE_HAND, head: 1, base: 'Barbarian', sources: [{ file: 'Barbarian', include: /_(Body|Arm.*|Leg.*)$/, look: { dye: FUR, dyeFrom: 0, sat: 0.8 }, thick: 1.25 }], look: look({ tint: 0xa88060, rim: 0xb0ff70, rimPower: 0.9 }), scale: 1.95, height: 4.6, idle: 'Unarmed_Idle', ready: 'Unarmed_Idle', walk: 'Running_B', strike: ['Dualwield_Melee_Attack_Chop', '1H_Melee_Attack_Slice_Diagonal'], lunge: 0.45, spark: [2.6, 4.4, 0.9], blow: 0.72,
    bend: { spine: [0.16, 0, 0], head: [-0.12, 0, 0] }, attach: bearParts,
  },
  necromancer: {
    ...CASTER, base: 'Mage', sources: dressed('Mage', { look: { dye: 0x2c3444, tint: 0xd0dce0 } }), look: look({ rim: 0x70ffe0, rimPower: 0.8 }), scale: 1.36, height: 3.3, spark: [0.8, 4.2, 3.4], hold: [STAFF],
    attach: [scythe, soulLamp, mane(0xf0f4f4, { long: 1.0, glow: 0.3 }), boneArmour, robe(0x20283a, 0, { wide: 0.72, long: 0.8, rag: 0.3 }), sash(0x3a4a58, SOUL), cloak(0x1c5a58, 1.1)],
  },
  hunter: {
    ...SHOOTER, base: 'Rogue', sources: dressed('Rogue', { look: { dye: 0x4a2a5c } }), look: look({ rim: 0xe0a0ff, rimPower: 0.8 }), scale: 1.36, height: 3.15, spark: [3.4, 3.8, 4.8],
    attach: [greatBow, broadHat(0x3a2448, 0xc83a6a), mane(0x2a1c30, { long: 0.6 }), wrap(0xc83a6a, 1.5), robe(0x3a2448, SILVER, { wide: 0.7, long: 0.66, open: 0.55 }), pauldrons(0x5a5468, SILVER, 0.85), sash(0x5a3420, SILVER)],
  },
  assassin: {
    ...ONE_HAND, idle: 'Idle_Combat', base: 'Rogue_Hooded', sources: body('Rogue_Hooded', { more: '|Head_Hooded', look: { dye: 0x20304c } }), look: look({ rim: 0x60d0ff, rimPower: 0.9 }), scale: 1.32, height: 2.9, walk: 'Running_C', strike: ['Dualwield_Melee_Attack_Chop', '1H_Melee_Attack_Slice_Diagonal'], lunge: 0.35, spark: [0.8, 2.8, 5], blow: 0.42,
    attach: [talon(1), talon(-1), feathers(0x1c2434, VOID), { bone: 'head', shape: () => [...of(0x141c2c, DYED, put(belt(0.545, 1.75, 2.7, 12, 2), [0, 0.48, 0.02])), ...of(VOID, lit(3), ...both(put(box(0.17, 0.055, 0.05), [0.17, 0.42, 0.56], [0, 0.25, 0.25])))] }, wrap(0x1f6aa8, 1.8), sash(0x1f6aa8, SILVER), ...bracers(0x2c3a54, VOID)],
  },
  monk: {
    ...ONE_HAND, base: 'Barbarian', sources: dressed('Barbarian', { look: { dye: 0xd8641c } }), look: look({ rim: 0xffc050, rimPower: 0.8 }), scale: 1.36, height: 2.95, idle: 'Unarmed_Idle', ready: 'Idle_Combat', strike: ['1H_Melee_Attack_Chop', 'Dualwield_Melee_Attack_Chop'], lunge: 0.4, spark: [4.8, 3, 0.7], blow: 0.4,
    attach: [shaven, ...bare(0xf2c038).slice(0, -1), oneShoulder, beads, ...fists, robe(0xe8761c, 0xf2c038, { wide: 0.62, long: 0.58, open: 0.3 }), sash(0xa82c18, BRIGHT)],
  },
  artificer: {
    ...SHOOTER, base: 'Rogue', sources: dressed('Rogue', { look: { dye: 0x9a6a3a }, thick: 1.15 }), look: look({ rim: 0xffb060, rimPower: 0.8 }), scale: 1.28, wide: 1.08, height: 2.9, spark: [5, 2.4, 0.6],
    attach: [rivetGun, boiler, goggles, buns(0xe06a2c), apron, pauldrons(0x5a606c, COPPER, 0.95), ...bracers(0x6a4024, COPPER, WOOD)],
  },
});
