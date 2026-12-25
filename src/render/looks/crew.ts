import * as THREE from 'three/webgpu';
import type { Attachment, Bone, Look, Recipe, Shape } from '../characters';
import { BRASS, CLOTH, IRON, TIMBER, box, placed, rod, type V3 } from '../shapes';

/** The people who man the towers. They are drawn smaller than the towers are, but bigger than life, so that they can be seen. */
export type CrewId = 'musketeer' | 'ranger' | 'marksman' | 'liner' | 'grenadier' | 'thunderer' | 'axeman' | 'reaver' | 'runecaster' | 'raider' | 'berserker' | 'icebreaker' | 'rimelord';

export const ROYAL = 0x2a62ff;
export const WHITE = 0xf2f0ea;
export const GOLD = 0xe0a840;
/** what shines on everything that stuns */
export const VOLT = 0xffd23a;
/** ice, and the frost on everything that belongs to it */
export const ICE = 0x8fdcff;
export const RIME = 0xe4f2fb;
const STEEL = 0xa8b0bc;
const WALNUT = 0x6e3f1e;
const SKIN = 0xd9a07a;
const COAL = 0x2b2d42;
const SKIN_FINISH = { rough: 0.7, glow: 0.12 };

const knob = (r: number, at: V3, scale: V3, color: number, finish = CLOTH): Shape => ({ geometry: placed(new THREE.IcosahedronGeometry(r, 0).scale(...scale), at), color, ...finish });
/** A band around the body, drawn as an ellipse that is tilted sideways. */
const band = (rx: number, rz: number, width: number, at: V3, tilt: number, color: number, finish = CLOTH): Shape =>
  ({ geometry: placed(new THREE.TorusGeometry(1, 0.09, 4, 14).rotateX(Math.PI / 2).scale(rx, width / 0.18, rz), at, [0, 0, tilt]), color, ...finish });

// ---- firearms --------------------------------------------------------------
/** coils: how many rings of glowing wire lie around the barrel, which then ends in a funnel */
interface Gun { length: number; bayonet?: boolean; scope?: boolean; coils?: number }
/** A firearm that points along +z, held at the origin. */
const gun = ({ length: l, bayonet, scope, coils }: Gun) => (): Shape[] => [
  rod([0, 0.08, 0.1], [0, 0.08, l], 0.062, 0.05, STEEL, { rough: 0.3, metal: 0.4, glow: 0.12 }, 8),
  box([0.1, 0.12, l * 0.62], [0, 0, l * 0.29], WALNUT, { rough: 0.6, glow: 0.1 }),
  box([0.1, 0.16, 0.3], [0, -0.03, -0.14], WALNUT, { rough: 0.6, glow: 0.1 }, [0.35, 0, 0]),
  box([0.11, 0.26, 0.34], [0, -0.13, -0.4], WALNUT, { rough: 0.6, glow: 0.1 }, [0.2, 0, 0]),
  box([0.13, 0.12, 0.2], [0, 0.07, 0.04], GOLD, BRASS),
  ...[0.45, 0.8].map((k) => rod([0, 0.06, l * k - 0.05], [0, 0.06, l * k + 0.05], 0.09, 0.09, coils || scope ? GOLD : STEEL, BRASS, 8)),
  ...(coils ? [
    rod([0, 0.08, l - 0.3], [0, 0.08, l + 0.04], 0.07, 0.17, GOLD, BRASS, 10), rod([0, 0.08, l + 0.03], [0, 0.08, l + 0.05], 0.13, 0.13, VOLT, { glow: 2.4 }, 10),
    ...Array.from({ length: coils }, (_, i): Shape => ({ geometry: new THREE.TorusGeometry(0.115, 0.032, 5, 10).translate(0, 0.08, l * 0.5 + i * 0.12), color: VOLT, rough: 0.5, glow: 1.5 })),
  ] : []),
  ...(bayonet ? [{ geometry: new THREE.ConeGeometry(0.075, 0.72, 4).rotateX(Math.PI / 2).translate(0, 0, l + 0.34), color: 0xe8eef6, rough: 0.2, metal: 0.3, glow: 0.45 }] : []),
  ...(scope ? [
    rod([0, 0.25, -0.1], [0, 0.25, 0.72], 0.065, 0.085, GOLD, BRASS, 8), rod([0, 0.25, 0.68], [0, 0.25, 0.8], 0.11, 0.11, GOLD, BRASS, 8),
    rod([0, 0.25, 0.8], [0, 0.25, 0.81], 0.085, 0.085, 0x9fe8ff, { rough: 0.1, glow: 2.2 }, 8),
    box([0.04, 0.12, 0.05], [0, 0.16, 0.1], GOLD, BRASS), box([0.04, 0.12, 0.05], [0, 0.16, 0.55], GOLD, BRASS),
  ] : []),
].map((s) => ({ ...s, geometry: s.geometry.rotateX(DOWN) }));
const GUNS: Partial<Record<CrewId, Gun>> = {
  musketeer: { length: 1.65 }, ranger: { length: 2.1 }, marksman: { length: 2.35, scope: true }, liner: { length: 1.6, bayonet: true }, grenadier: { length: 1.5, coils: 2 }, thunderer: { length: 1.65, coils: 4 },
};
/** While aiming the hands do not lie one behind the other: the barrel points this far to his left, so he stands turned to the right by as much. */
const ACROSS = 0.3;
const DOWN = 0.13;
export const STANCE = -ACROSS;
const held = (id: CrewId): Attachment => ({ shape: gun(GUNS[id]!), bone: 'handslotr', turn: [0, Math.PI / 2 + ACROSS, 0], at: [0.02, 0, -0.03] });
/** The end of his barrel when he takes aim, seen from where he stands. */
export function muzzleOf(id: CrewId): THREE.Vector3 {
  const { length, bayonet } = GUNS[id]!;
  const reach = length + (bayonet ? 0.1 : 0.05);
  return new THREE.Vector3(-0.43, 1.05 - Math.sin(DOWN) * reach, 0.06).add(new THREE.Vector3(Math.sin(ACROSS), 0, Math.cos(ACROSS)).multiplyScalar(reach))
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), STANCE).multiplyScalar(CREW[id].scale);
}

// ---- uniforms --------------------------------------------------------------
const look = (o: Partial<Look>): Look => ({ tint: 0xffffff, sat: 1, dyeCool: true, rim: 0xffd9a0, rimPower: 0.45, ...o });

/** A brim that is turned up on his left. */
function brim(g: THREE.BufferGeometry, r: number, up: number): THREE.BufferGeometry {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = Math.min(1.1, Math.hypot(p.getX(i), p.getZ(i)) / r) ** 2;
    const side = p.getX(i) / r;
    p.setY(i, p.getY(i) + k * (Math.max(0, side) ** 2 * up - 0.09 * (1 - Math.abs(side))));
  }
  return g;
}
const cavalierHat = (color: number, plumes: number[], trim: number) => (): Shape[] => [
  { geometry: brim(new THREE.CylinderGeometry(0.98, 0.98, 0.06, 16), 0.98, 0.34).translate(0, 0.64, 0), color, ...CLOTH },
  { geometry: brim(new THREE.TorusGeometry(0.97, 0.065, 4, 16).rotateX(Math.PI / 2), 0.98, 0.34).translate(0, 0.65, 0), color: trim, ...CLOTH, glow: 0.25 },
  { geometry: new THREE.CylinderGeometry(0.44, 0.57, 0.46, 9).translate(0, 0.88, 0), color, ...CLOTH },
  { geometry: new THREE.CylinderGeometry(0.565, 0.6, 0.12, 9).translate(0, 0.74, 0), color: GOLD, ...BRASS },
  // from the band at the front left over the crown and down behind
  ...plumes.flatMap((c, n) => Array.from({ length: 8 }, (_, i): Shape => {
    const k = i / 7;
    return knob(0.2 + Math.sin(k * 2.6) * 0.13, [0.5 - n * 0.3 - k * 0.12, 0.98 + Math.sin(k * 2.5) * 0.42 - n * 0.06, 0.42 - k * 1.75 - k * k * 0.1], [0.72, 0.7, 1.15], c, { ...CLOTH, glow: 0.32 });
  })),
];
const shako = (): Shape[] => [
  { geometry: new THREE.CylinderGeometry(0.58, 0.55, 0.78, 10).translate(0, 0.98, 0), color: 0x1b2340, ...CLOTH, glow: 0.08 },
  { geometry: new THREE.CylinderGeometry(0.615, 0.615, 0.13, 10).translate(0, 1.36, 0), color: WHITE, ...CLOTH, glow: 0.3 },
  { geometry: new THREE.CylinderGeometry(0.6, 0.6, 0.1, 10).translate(0, 0.64, 0), color: WHITE, ...CLOTH, glow: 0.3 },
  { geometry: new THREE.CylinderGeometry(0.6, 0.66, 0.05, 10, 1, false, -0.9, 1.8).translate(0, 0.6, 0.18), color: 0x15151c, rough: 0.4 },
  { geometry: placed(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 6).rotateX(Math.PI / 2), [0, 0.98, 0.57]), color: GOLD, ...BRASS, glow: 0.5 },
  ...[0, 1, 2].map((i) => knob(0.17 - i * 0.035, [0, 1.5 + i * 0.19, 0.4], [1, 1.25, 1], i ? WHITE : 0xd02a2a, { ...CLOTH, glow: 0.35 })),
];
/** The high pointed cap of a grenadier, with a flash of lightning on its brass front. */
const mitre = (): Shape[] => [
  { geometry: new THREE.CylinderGeometry(0.1, 0.58, 1.05, 10).scale(1, 1, 0.82).translate(0, 1.1, -0.08), color: COAL, ...CLOTH, glow: 0.1 },
  { geometry: new THREE.CylinderGeometry(0.6, 0.61, 0.16, 10).translate(0, 0.62, 0), color: VOLT, ...CLOTH, glow: 0.3 },
  plate([[-0.5, 0.56], [0.5, 0.56], [0.46, 1.05], [0.24, 1.5], [0, 1.82], [-0.24, 1.5], [-0.46, 1.05]], 0.08, 1, GOLD, BRASS, [0, 0.12, 0.62], [-0.2, 0, 0]),
  plate([[0.1, 1.5], [-0.2, 1.04], [0, 1.06], [-0.1, 0.68], [0.2, 1.18], [0.02, 1.16]], 0.1, 1, 0x1c1e2a, CLOTH, [0, 0.12, 0.63], [-0.2, 0, 0]),
  knob(0.17, [0, 1.72, -0.1], [1, 1, 1], VOLT, { ...CLOTH, glow: 0.45 }),
];
/** A brass helmet that carries a lightning rod, and glasses that shine. */
const stormHelmet = (): Shape[] => [
  { geometry: new THREE.SphereGeometry(0.62, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.52, 0), color: 0xb87834, ...BRASS },
  { geometry: new THREE.CylinderGeometry(0.66, 0.72, 0.12, 12).translate(0, 0.52, -0.02), color: 0x3a3440, ...IRON },
  rod([0, 1.1, 0], [0, 1.6, 0], 0.06, 0.04, STEEL, IRON), knob(0.15, [0, 1.68, 0], [1, 1, 1], VOLT, { rough: 0.5, glow: 1.2 }), rod([0, 1.22, 0], [0, 1.28, 0], 0.17, 0.17, GOLD, BRASS, 8),
  box([1.08, 0.12, 0.06], [0, 0.34, 0.5], 0x3a2418, CLOTH),
  ...[-0.22, 0.22].flatMap((x) => [rod([x, 0.34, 0.5], [x, 0.34, 0.62], 0.18, 0.18, GOLD, BRASS, 9), rod([x, 0.34, 0.62], [x, 0.34, 0.63], 0.13, 0.13, VOLT, { glow: 2 }, 9)]),
];
/** A jar full of lightning in a frame of brass, carried on the back. */
const jar: Attachment = { bone: 'chest', at: [0, -0.02, -0.56], shape: () => [
  box([0.74, 0.1, 0.46], [0, -0.44, 0], 0x3a3440, IRON), box([0.74, 0.1, 0.46], [0, 0.42, 0], 0x3a3440, IRON),
  rod([0, -0.4, 0], [0, 0.4, 0], 0.22, 0.22, VOLT, { rough: 0.4, glow: 0.7 }, 9), ...[-0.2, 0, 0.2].map((y) => rod([0, y - 0.03, 0], [0, y + 0.03, 0], 0.25, 0.25, GOLD, BRASS, 9)),
  ...[-0.3, 0.3].flatMap((x) => [rod([x, -0.4, 0], [x, 0.4, 0], 0.05, 0.05, GOLD, BRASS), rod([x, 0.4, 0], [x * 1.7, 0.95, -0.1], 0.05, 0.035, GOLD, BRASS), knob(0.12, [x * 1.75, 1.02, -0.11], [1, 1, 1], VOLT, { rough: 0.5, glow: 1.1 })]),
] };
const SIDES = ['r', 'l'] as const;
/** Skirts of a long coat with a coloured hem. */
const skirts = (color: number, hem: number, length = 0.4): Attachment => ({
  bone: 'hips', shape: () => [
    { geometry: new THREE.CylinderGeometry(0.4, 0.55, length, 10).translate(0, 0.24 - length / 2, 0), color, ...CLOTH },
    { geometry: new THREE.CylinderGeometry(0.55, 0.57, 0.09, 10).translate(0, 0.24 - length, 0), color: hem, ...CLOTH, glow: 0.25 },
  ],
});
const crossBelts: Attachment = { bone: 'chest', shape: () => [band(0.6, 0.44, 0.15, [0, -0.12, 0.01], 0.82, WHITE, { ...CLOTH, glow: 0.3 }), band(0.6, 0.44, 0.15, [0, -0.12, 0.01], -0.82, WHITE, { ...CLOTH, glow: 0.3 })] };
/** Cuffs and shoulder pieces. */
const facings = (cuff: number, shoulder: number): Attachment[] => SIDES.flatMap((s): Attachment[] => [
  { bone: `lowerarm${s}`, shape: () => rod([0, 0.1, 0], [0, 0.22, 0], 0.145, 0.165, cuff, { ...CLOTH, glow: 0.25 }, 8) },
  { bone: `upperarm${s}`, shape: () => knob(0.19, [0, 0.05, 0.08], [1.1, 0.95, 0.6], shoulder, BRASS) },
]);
const cape = (color: number): Attachment => ({
  bone: 'chest', at: [0, 0.16, -0.27], turn: [0.36, 0, 0], shape: () => {
    const g = new THREE.BoxGeometry(1.02, 1.12, 0.05, 6, 1, 1).translate(0, -0.56, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + p.getX(i) ** 2 * 0.55);
    return { geometry: g, color, ...CLOTH };
  },
});
const beard = (color: number): Attachment => ({ bone: 'head', shape: () => [box([0.36, 0.07, 0.08], [0, 0.17, 0.5], color, CLOTH), box([0.12, 0.18, 0.08], [0, -0.02, 0.47], color, CLOTH)] });

const ROGUE = [{ file: 'Rogue' as const, include: /^(?!.*Cape)/ }];
const gunner = (id: CrewId, o: Pick<Recipe, 'sources' | 'look' | 'scale'> & { attach: Attachment[]; base?: Recipe['base'] }): Recipe => ({ base: 'Rogue', eyes: [1, 1, 1], head: 0.82, ...o, attach: [held(id), ...o.attach] });

// ---- axes ------------------------------------------------------------------
type Outline = [x: number, y: number][];
/** side -1 looks the other way; at and turn put it in its place */
function plate(points: Outline, depth: number, side: number, color: number, finish: Pick<Shape, 'rough' | 'metal' | 'glow'>, at: V3 = [0, 0, 0], turn?: V3): Shape {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const geometry = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
  return { geometry: placed(side < 0 ? geometry.rotateY(Math.PI) : geometry, at, turn), color, ...finish };
}
const BLADE: Outline = [[0.02, -0.1], [0.24, -0.15], [0.4, -0.38], [0.5, -0.2], [0.53, 0.02], [0.5, 0.24], [0.4, 0.42], [0.24, 0.17], [0.02, 0.12]];
const EDGE: Outline = [[0.4, -0.38], [0.5, -0.2], [0.53, 0.02], [0.5, 0.24], [0.4, 0.42], [0.42, 0.2], [0.44, 0.02], [0.42, -0.17]];
interface Axe { size: number; double?: boolean; iron: number; edge: number; glow?: number; rune?: number; shaft?: number; ice?: number }
/** An axe that stands upright (+y), held at the origin. */
export const axe = ({ size: s, double, iron, edge, glow = 0.35, rune, shaft = 1, ice = 0 }: Axe) => (): Shape[] => {
  const top = 0.86 * shaft + 0.1;
  const sides = double ? [1, -1] : [1];
  const list: Shape[] = [
    rod([0, -0.36 * shaft, 0], [0, top + 0.14, 0], 0.06, 0.055, WALNUT, { rough: 0.7, glow: 0.12 }),
    ...[-0.3, -0.1, 0.1].map((y) => rod([0, y * shaft, 0], [0, y * shaft + 0.08, 0], 0.075, 0.075, 0xc9a878, CLOTH)),
    rod([0, top - 0.16, 0], [0, top + 0.18, 0], 0.09, 0.09, iron, IRON, 8),
    ...sides.flatMap((k) => [plate(BLADE.map(([x, y]) => [x, y + top]), 0.09, k, iron, IRON), plate(EDGE.map(([x, y]) => [x * 1.01, y + top]), 0.1, k, edge, { rough: 0.25, metal: 0.2, glow })]),
  ];
  if (!double) list.push(box([0.16, 0.14, 0.12], [-0.12, top, 0], iron, IRON));
  // splinters of ice that have grown on the back of the head
  for (let i = 0; i < ice; i++) {
    const a = ((i + 0.5) / ice - 0.5) * 2.4;
    list.push({ geometry: placed(new THREE.OctahedronGeometry(0.1).scale(0.8, 3.1 - Math.abs(a) * 0.9, 0.8).translate(0, 0.2, 0), [-0.06, top + a * 0.1, 0], [0, 0, Math.PI / 2 - a * 0.75]), color: ICE, rough: 0.2, glow: 0.9 });
  }
  if (rune) for (const k of sides) for (const z of [0.065, -0.065]) {
    list.push(...([[0.2, 0, 0.05, 0.3, 0], [0.3, 0.07, 0.05, 0.2, 0.8], [0.3, -0.07, 0.05, 0.2, -0.8]] as const).map(([x, y, w, h, t]) => box([w, h, 0.02], [x * k, y + top, z], rune, { glow: 4 }, [0, 0, t * k])));
  }
  return list.map((p) => ({ ...p, geometry: p.geometry.scale(s, s, s) }));
};
export const AXES = {
  axeman: axe({ size: 1, iron: 0x6d7480, edge: 0xdfe6ee }),
  reaver: axe({ size: 1.22, double: true, iron: 0x565c68, edge: 0xe6ecf4 }),
  runecaster: axe({ size: 1.62, double: true, iron: 0x3a3f58, edge: 0xffb040, glow: 1.6, rune: 0xffa030, shaft: 0.9 }),
  raider: axe({ size: 1.28, iron: 0x5a2a28, edge: 0xff6a40, glow: 0.7 }),
  berserker: axe({ size: 1.02, double: true, iron: 0x5a2a28, edge: 0xff5a38, glow: 0.9 }),
  icebreaker: axe({ size: 1.36, iron: 0x3f6f98, edge: 0xc4efff, glow: 0.9 }),
  rimelord: axe({ size: 1.8, iron: 0x2f6ea8, edge: 0xb4ecff, glow: 1.3, rune: 0x7fdcff, shaft: 0.85, ice: 5 }),
};

// ---- axe throwers ----------------------------------------------------------
/** Bare, heavy arms instead of the sleeves of the model. */
const arms = (paint?: number, leather = 0x7a3f22): Attachment[] => SIDES.flatMap((s): Attachment[] => [
  { bone: `upperarm${s}`, shape: () => [
    knob(0.21, [0, 0.03, 0], [1, 1, 1], SKIN, SKIN_FINISH), rod([0, 0, 0], [0, 0.26, 0], 0.165, 0.14, SKIN, SKIN_FINISH, 7),
    ...(paint ? [rod([0, 0.1, 0], [0, 0.17, 0], 0.175, 0.17, paint, CLOTH, 7)] : []),
  ] },
  { bone: `lowerarm${s}`, shape: () => [
    rod([0, -0.03, 0], [0, 0.26, 0], 0.15, 0.115, SKIN, SKIN_FINISH, 7), rod([0, 0.09, 0], [0, 0.25, 0], 0.165, 0.145, leather, TIMBER, 7), rod([0, 0.14, 0], [0, 0.18, 0], 0.175, 0.17, STEEL, IRON, 7),
  ] },
  { bone: `hand${s}`, shape: () => knob(0.15, [0, 0.07, 0], [0.9, 1, 1.05], SKIN, SKIN_FINISH) },
]);
const fur = (color: number, tip: number): Attachment => ({
  bone: 'chest', shape: () => Array.from({ length: 11 }, (_, i): Shape => {
    const a = (i / 11) * Math.PI * 2;
    return { geometry: placed(new THREE.IcosahedronGeometry(0.2, 0).scale(1, 0.75, 1), [Math.sin(a) * 0.42, 0.13 + (i % 2) * 0.05, Math.cos(a) * 0.31], [a, i, 0]), color: i % 2 ? color : tip, ...CLOTH };
  }),
});
const horn = (side: number, size: number, color: number): Shape[] => {
  const points: V3[] = [[0.45, 0.72, 0], [0.78, 0.8, 0.02], [1.0, 1.02, 0.06], [1.06, 1.36, 0.12]];
  return points.slice(1).map((b, i) => rod([points[i][0] * side, points[i][1], points[i][2]], [b[0] * side * size, b[1] * size, b[2]], 0.15 - i * 0.045, i === 2 ? 0.01 : 0.105 - i * 0.045, color, { rough: 0.5, glow: 0.22 }, 7));
};
/** spikes = colour of a crown of ice instead of horns */
const helmet = (iron: number, trim: number, horns?: number, spikes?: number): Attachment => ({
  bone: 'head', shape: () => [
    { geometry: new THREE.SphereGeometry(0.61, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.52, 0), color: iron, ...IRON },
    { geometry: new THREE.CylinderGeometry(0.63, 0.63, 0.14, 10).translate(0, 0.54, 0), color: trim, ...BRASS },
    box([0.12, 0.34, 0.1], [0, 0.44, 0.58], trim, BRASS), box([0.1, 0.12, 1.1], [0, 1.08, 0], trim, BRASS),
    ...(spikes ? Array.from({ length: 9 }, (_, i): Shape => {
      const a = (i / 9) * Math.PI * 2;
      const h = i % 2 ? 0.5 : 0.78;
      return { geometry: placed(new THREE.OctahedronGeometry(0.13).scale(1, h * 4, 1).translate(0, h * 0.4, 0), [Math.sin(a) * 0.6, 0.6, Math.cos(a) * 0.6], [Math.cos(a) * 0.42, 0, -Math.sin(a) * 0.42]), color: spikes, rough: 0.2, glow: 0.8 };
    }) : horns ? [...horn(1, 1, horns), ...horn(-1, 1, horns)] : [{ geometry: new THREE.ConeGeometry(0.1, 0.3, 6).translate(0, 1.25, 0), color: trim, ...BRASS }]),
  ],
});
const hair = (color: number): Attachment => ({
  bone: 'head', shape: () => [
    { geometry: placed(new THREE.IcosahedronGeometry(0.56, 1).scale(1.06, 0.8, 0.62), [0, 0.3, -0.3]), color, ...CLOTH },
    ...[-0.3, 0, 0.3].map((x) => rod([x, 0.2, -0.5], [x * 1.1, -0.62 + Math.abs(x) * 0.5, -0.6], 0.19, 0.05, color, CLOTH)),
  ],
});
const bareChest: Attachment = {
  bone: 'chest', shape: () => [
    { geometry: new THREE.CylinderGeometry(0.44, 0.35, 0.62, 9).scale(1, 1, 0.86).translate(0, -0.08, 0), color: SKIN, ...SKIN_FINISH },
    knob(0.21, [0.17, 0.02, 0.26], [1, 0.85, 0.7], SKIN, SKIN_FINISH), knob(0.21, [-0.17, 0.02, 0.26], [1, 0.85, 0.7], SKIN, SKIN_FINISH),
    band(0.6, 0.41, 0.11, [0, -0.1, 0.01], 0.75, 0xc01810, { ...CLOTH, glow: 0.4 }), band(0.44, 0.37, 0.09, [0, -0.2, 0.01], -0.25, 0xc01810, { ...CLOTH, glow: 0.4 }),
  ],
};
/** Shaved, but for a high red crest from the forehead to the neck. */
const crest = (color: number): Attachment => ({
  bone: 'head', shape: () => [
    { geometry: new THREE.SphereGeometry(0.59, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-0.25).translate(0, 0.52, -0.03), color: SKIN, ...SKIN_FINISH },
    ...Array.from({ length: 7 }, (_, i): Shape => {
      const a = 0.75 - i * 0.42;
      return { geometry: placed(new THREE.ConeGeometry(0.17, 0.62, 4).scale(0.7, 1, 1.3).translate(0, 0.25, 0), [0, 0.52 + Math.cos(a) * 0.52, -0.03 + Math.sin(a) * 0.52], [a, 0, 0]), color, ...CLOTH, glow: 0.3 };
    }),
  ],
});
const longBeard = (color: number): Attachment => ({ bone: 'head', shape: () => [-0.24, 0, 0.24].map((x) => rod([x, 0.12, 0.42], [x * 0.5, -0.55 + Math.abs(x) * 0.6, 0.5], 0.17, 0.03, color, { ...CLOTH, glow: 0.24 })) });
const warFace: Attachment = { bone: 'head', shape: () => [box([0.72, 0.13, 0.05], [0, 0.4, 0.5], 0xc01810, { ...CLOTH, glow: 0.5 })] };

const hand = (id: keyof typeof AXES, bone: Bone = 'handslotr'): Attachment => ({ shape: AXES[id], bone, name: bone === 'handslotr' ? 'axe' : undefined });
const thrower = (id: keyof typeof AXES, scale: number, o: { hat?: boolean; cape?: boolean; look?: Partial<Look>; attach: Attachment[] }): Recipe => ({
  base: 'Barbarian', sources: [{ file: 'Barbarian', include: new RegExp(`_(Body|Head|Leg.*${o.hat ? '|Hat' : ''}${o.cape ? '|Cape' : ''})$`) }],
  look: look({ rim: 0xffb070, dye: 0xb04a2c, ...o.look }), eyes: [1, 1, 1], scale, head: 0.84, attach: [hand(id), ...o.attach],
});

const BLUE = look({ dye: 0x5f8cff }); // the painted cloth is dark
const COLD: Partial<Look> = { dye: 0x4a86b8, rim: 0xa8dcff };
const DARK = look({ dye: 0x4a4e78, rim: 0xffe08a });
export const CREW: Record<CrewId, Recipe> = {
  musketeer: gunner('musketeer', {
    sources: ROGUE, look: BLUE, scale: 1.3,
    attach: [{ bone: 'head', shape: cavalierHat(ROYAL, [WHITE], WHITE) }, beard(0x4a2412), skirts(ROYAL, WHITE), crossBelts, ...facings(WHITE, WHITE)],
  }),
  ranger: gunner('ranger', {
    base: 'Rogue_Hooded', sources: [{ file: 'Rogue_Hooded', include: /^(?!.*Cape)/ }], look: look({ dye: 0x5f7a3a }), scale: 1.28,
    attach: [skirts(0x6a4a2a, 0x3f6a34, 0.36), { bone: 'chest', shape: () => band(0.6, 0.44, 0.13, [0, -0.12, 0.01], 0.82, 0x3f6a34) }, ...facings(0x3f6a34, 0x6a4a2a)],
  }),
  marksman: gunner('marksman', {
    base: 'Rogue_Hooded', sources: [{ file: 'Rogue_Hooded', include: /^(?!.*Cape)/ }], look: look({ dye: 0x2f8a3e }), scale: 1.32,
    attach: [skirts(0x1f5a2c, 0x8a5a2a, 0.5), cape(0x1f5a2c), { bone: 'chest', shape: () => band(0.6, 0.44, 0.13, [0, -0.12, 0.01], 0.82, 0x8a5a2a) }, ...facings(0x8a5a2a, 0x8a5a2a)],
  }),
  liner: gunner('liner', {
    sources: ROGUE, look: BLUE, scale: 1.18,
    attach: [{ bone: 'head', shape: shako }, skirts(ROYAL, WHITE, 0.34), crossBelts, ...facings(0xd02a2a, GOLD)],
  }),
  grenadier: gunner('grenadier', {
    sources: ROGUE, look: DARK, scale: 1.34,
    attach: [{ bone: 'head', shape: mitre }, beard(0x2a1c14), skirts(COAL, VOLT, 0.42), crossBelts, ...facings(VOLT, GOLD)],
  }),
  thunderer: gunner('thunderer', {
    sources: ROGUE, look: DARK, scale: 1.42,
    attach: [{ bone: 'head', shape: stormHelmet }, beard(0xd8d0c4), skirts(COAL, VOLT, 0.5), jar, ...facings(0xb87834, VOLT)],
  }),
  axeman: thrower('axeman', 1.35, { hat: true, attach: [...arms(), fur(0x6e4a30, 0xa88358)] }),
  reaver: thrower('reaver', 1.45, { cape: true, attach: [...arms(), helmet(0x7c8494, GOLD), hair(0xc98a3a), fur(0x8a6a4a, 0xd8c4a0)] }),
  runecaster: thrower('runecaster', 1.45, { hat: true, cape: true, look: { dye: 0x3a4a6a }, attach: [...arms(0xffa030), fur(0xc8c0b4, 0xf0ece4)] }),
  raider: thrower('raider', 1.4, { attach: [...arms(0xc01810), fur(0x4a2a22, 0x8a3a24), crest(0xd8341c), warFace] }),
  berserker: thrower('berserker', 1.5, { attach: [hand('berserker', 'handslotl'), ...arms(0xc01810), bareChest, helmet(0x4a4c58, 0x8a2018, 0xf0e4c8), hair(0x8a2a14), warFace] }),
  icebreaker: thrower('icebreaker', 1.42, { look: COLD, attach: [...arms(ICE, 0x4a6078), helmet(0x5f86a8, RIME), fur(0xb4c6d6, RIME), hair(0xdfe9f0)] }),
  rimelord: thrower('rimelord', 1.56, { cape: true, look: COLD, attach: [...arms(ICE, 0x35587c), helmet(0x34648f, RIME, undefined, ICE), fur(RIME, 0xffffff), hair(RIME), longBeard(RIME)] }),
};
