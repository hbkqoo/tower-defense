import * as THREE from 'three/webgpu';
import type { Branch } from '../../sim/config';
import type { Tower } from '../../sim/game';
import type { Shape } from '../characters';
import { COLORS } from '../fx';
import { BRASS, IRON, TIMBER, around, box, drape, flag, moved, placed, rod, turned, type V3 } from '../shapes';
import type { ShotLook, TowerLook, TowerView } from './look';
import { blast, dirt, keg } from './powder';
import type { Workshop } from './workshop';

const OAK = 0x6e4426;
const OAK_DARK = 0x4a2c18;
// warm greys: the moon makes them blue enough
const STEEL = 0x8c8580;
const BLACK_IRON = 0x5e5752;
const GOLD = 0xf0a83c;
const CRIMSON = 0xb01424;
const COPPER = 0xc4643a;
const PATINA = 0x56a390;
const BORE = 0x0a090b;
const BONE = 0xe6d6b4;
const HEXAGON = 1.155;
const WALL = Math.PI / 6;
const SETTLE = 4;

/** Everything about a gun that decides how it moves: its pivot above the deck, how far it may be lowered, and how far the shot throws it back. */
interface Piece { y: number; z: number; low: number; high: number; barrel: number; carriage: number }
const FIELD: Piece = { y: 1.12, z: 0.1, low: 0.16, high: 0.4, barrel: 0.16, carriage: 0.42 };
const HEAVY: Piece = { y: 1.36, z: 0.1, low: 0.14, high: 0.32, barrel: 0.3, carriage: 0.3 };
const TWIN: Piece = { y: 1.2, z: 0.05, low: 0.14, high: 0.4, barrel: 0, carriage: 0.12 };
const HORN: Piece = { y: 1.4, z: -0.1, low: 0.1, high: 0.3, barrel: 0.24, carriage: 0.12 };
const BOMBARD: Piece = { y: 1.34, z: 0.35, low: 0.08, high: 0.26, barrel: 0.62, carriage: 0.16 };
const DRUM: Piece = { y: 1.3, z: 0.05, low: 0.14, high: 0.42, barrel: 0.2, carriage: 0 };
const PIECES: Record<Branch, [Piece, Piece]> = { a: [HEAVY, BOMBARD], b: [TWIN, DRUM], c: [HORN, HORN] };
const pieceOf = (level: number, branch: Branch | null): Piece => (branch ? PIECES[branch][level - 2] : FIELD);
/** The twin gun: half the distance between its barrels. */
const APART = 0.4;

/** The iron-bound platform the gun stands on, wider than the tower; r = distance of its sides from the middle. */
function battery(r: number, y: number, cloth: (i: number) => Shape[]): Shape[] {
  const w = r * HEXAGON;
  return [
    { geometry: new THREE.CylinderGeometry(w, w - 0.12, 0.2, 6).translate(0, y - 0.1, 0), color: OAK, ...TIMBER },
    ...around(6, (i) => [
      box([w * 1.02, 0.26, 0.17], [0, y + 0.03, r], OAK_DARK),
      ...[-0.3, 0, 0.3].map((x) => box([0.1, 0.32, 0.22], [x * w, y + 0.03, r], STEEL, IRON)),
      rod([0, y - 1.05, 0.9], [0, y - 0.15, r - 0.05], 0.1, 0.1, OAK_DARK),
      ...moved(cloth(i), [0, y - 0.04, r + 0.12]),
    ], WALL),
    ...around(6, () => [box([0.34, 0.36, 0.3], [0, y + 0.03, w - 0.03], BLACK_IRON, IRON), { geometry: new THREE.OctahedronGeometry(0.1).translate(0, y + 0.27, w - 0.03), color: GOLD, ...BRASS }]),
  ];
}
const RACK = [[0, -2.05, 0], [0, 0, 0], [0, 2.05, 0], [0, -1.02, 1.7], [0, 1.02, 1.7]];
/** Balls stacked in a pyramid or in a row; positions in units of their radius. */
const pile = (x: number, z: number, r: number, balls = [[-1, -0.6, 0], [1, -0.6, 0], [0, 1.1, 0], [0, 0, 1.55]]): Shape[] => balls.map(([a, b, c]): Shape =>
  ({ geometry: new THREE.IcosahedronGeometry(r, 1).translate(x + a * r, r + c * r, z + b * r), color: 0x77706c, ...IRON }));
const hoop = (z: number, r: number, w: number, color = GOLD, finish = BRASS): Shape => turned([[r * 0.86, z - w / 2], [r, z - w / 2], [r, z + w / 2], [r * 0.86, z + w / 2]], color, finish);

/** A cast barrel around the pivot at the origin: r = its thickness at the breech. */
function barrel(r: number, back: number, front: number, rings: number, metal = STEEL): Shape[] {
  const l = front + back;
  const at = (k: number) => k * l - back;
  return [
    turned([[0, at(0) - r * 1.25], [r * 0.34, at(0) - r * 1.12], [r * 0.4, at(0) - r * 0.85], [r * 0.2, at(0) - r * 0.5], [r * 0.32, at(0) - r * 0.32], [r * 1.02, at(0)], [r * 1.02, at(0.34)], [r * 0.9, at(0.35)], [r * 0.84, at(0.58)], [r * 0.74, at(0.6)], [r * 0.62, at(0.88)], [r * 0.9, at(0.96)], [r * 0.86, at(1)], [r * 0.52, at(1)]], metal, IRON),
    turned([[r * 0.53, at(1) + 0.004], [r * 0.5, at(0.9)], [0, at(0.9)]], BORE, { rough: 1 }),
    ...[hoop(at(0.03), r * 1.16, 0.12), hoop(at(0.35), r * 1.1, 0.1), hoop(at(0.96), r * 1.02, 0.1), hoop(at(0.6), r * 0.96, 0.09), hoop(at(0.16), r * 1.12, 0.07)].slice(0, rings),
    rod([-r - 0.24, 0, 0], [r + 0.24, 0, 0], r * 0.34, r * 0.34, STEEL, IRON, 8),
  ];
}
const wheel = (x: number, r: number): Shape[] => [
  { geometry: placed(new THREE.TorusGeometry(r - 0.09, 0.09, 4, 14).rotateY(Math.PI / 2), [x, r, 0]), color: OAK, ...TIMBER },
  { geometry: placed(new THREE.TorusGeometry(r - 0.02, 0.045, 4, 14).rotateY(Math.PI / 2).scale(2.2, 1, 1), [x, r, 0]), color: STEEL, ...IRON },
  ...[0, 1, 2, 3].map((i) => box([0.08, r * 1.8, 0.1], [x, r, 0], 0x8a5832, TIMBER, [(i / 4) * Math.PI, 0, 0])),
  rod([x - 0.13, r, 0], [x + 0.13, r, 0], 0.14, 0.14, GOLD, BRASS, 8),
];
/** Two cheeks, two wheels and a trail that ends on the ground. */
const wheeled = (g: Piece, r: number, w: number, tail: number): Shape[] => [
  ...[-1, 1].flatMap((s) => [
    box([0.13, 0.34, 1.25], [s * (r + 0.1), g.y - 0.2, 0.05], OAK), box([0.13, 0.3, tail], [s * (r + 0.02), g.y * 0.42, -tail * 0.52], OAK, TIMBER, [-Math.atan2(g.y * 0.72, tail), 0, 0]),
    box([0.16, 0.08, 0.5], [s * (r + 0.1), g.y + 0.02, g.z], STEEL, IRON), ...wheel(s * (r + 0.36), w),
  ]),
  rod([-r - 0.4, w, 0], [r + 0.4, w, 0], 0.09, 0.09, OAK_DARK), box([r * 2, 0.14, 0.3], [0, 0.16, -tail + 0.02], STEEL, IRON), box([r * 2, 0.12, 0.35], [0, g.y - r - 0.24, -0.45], OAK_DARK),
];

/** A short barrel that opens like a trumpet, up to `mouth` wide at z = reach; wide and flat stretch its opening sideways and press it from above. */
function trumpet(mouth: number, reach: number, wide: number, flat: number): Shape[] {
  const press = (s: Shape): Shape => {
    const p = s.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = THREE.MathUtils.smoothstep(p.getZ(i), 0, reach * 0.9);
      p.setXY(i, p.getX(i) * (1 + (wide - 1) * k), p.getY(i) * (1 + (flat - 1) * k));
    }
    return s;
  };
  return [
    turned([[0, -1.05], [0.16, -1.0], [0.18, -0.86], [0.1, -0.76], [0.36, -0.66], [0.42, -0.58], [0.42, 0.1], [0.33, 0.2], [0.33, reach * 0.42], [mouth * 0.52, reach * 0.66], [mouth * 0.74, reach * 0.86], [mouth * 0.92, reach * 0.95]], COPPER, BRASS, 14),
    turned([[mouth * 0.9, reach * 0.93], [mouth * 1.04, reach * 0.96], [mouth * 1.04, reach * 1.03], [mouth * 0.86, reach * 1.03]], PATINA, IRON, 14),
    turned([[mouth * 0.88, reach * 1.02], [mouth * 0.62, reach * 0.8], [0, reach * 0.62]], BORE, { rough: 1 }, 14),
    ...[-0.5, -0.05].map((z) => hoop(z, 0.48, 0.13, PATINA, IRON)), hoop(reach * 0.36, 0.39, 0.1, PATINA, IRON),
  ].map(press);
}
/** What it is loaded with: nails, splinters, broken blades, heaped up around a point. */
const scrap = (at: V3, r: number, n: number): Shape[] => Array.from({ length: n }, (_, i): Shape => {
  const a = i * 2.4;
  const d = r * Math.sqrt((i + 0.4) / n);
  return { geometry: placed(new THREE.TetrahedronGeometry(0.15 + 0.05 * Math.sin(i * 5.3)).scale(1, 1.7, 0.7), [at[0] + Math.sin(a) * d, at[1] + (r - d) * 0.5, at[2] + Math.cos(a) * d], [i * 1.7, i * 2.9, i * 0.8]), color: i % 3 ? 0x8f949f : 0x9a5a34, ...IRON };
});
/** An open tub of it. */
const tub = (x: number, z: number): Shape[] => [rod([x, 0.05, z], [x, 0.42, z], 0.22, 0.29, OAK, TIMBER, 8), rod([x, 0.27, z], [x, 0.35, z], 0.29, 0.3, PATINA, IRON, 8), ...scrap([x, 0.46, z], 0.24, 7)];

/** A bronze skull around the end of a barrel, which comes out between its teeth; it looks along +z. */
function skull(r: number): Shape[] {
  const bronze = 0xd8893c;
  const lump = (size: number, at: [number, number, number], scale: [number, number, number], color: number, finish = BRASS): Shape => ({ geometry: placed(new THREE.IcosahedronGeometry(size, 1).scale(...scale), at), color, ...finish });
  const hollow = { rough: 1, metal: 0, glow: 0 };
  return [
    lump(r * 1.42, [0, r * 1.5, -r * 0.35], [1.04, 0.84, 1.06], bronze),
    lump(r * 1.12, [0, -r * 0.75, -r * 0.2], [1.02, 0.6, 0.95], 0xb87030),
    box([r * 1.9, r * 0.28, r * 0.42], [0, r * 2.0, r * 0.88], bronze, BRASS, [0.35, 0, 0]),
    ...[-1, 1].flatMap((s) => [
      lump(r * 0.46, [s * r * 0.6, r * 1.6, r * 0.82], [1, 0.9, 0.6], 0x140c0a, hollow),
      { geometry: new THREE.IcosahedronGeometry(r * 0.2, 1).translate(s * r * 0.58, r * 1.56, r * 1.1), color: 0xff6a1c, rough: 1, glow: 4 },
      box([r * 0.5, r * 1.5, r * 0.7], [s * r * 1.18, r * 0.35, r * 0.35], bronze, BRASS, [0.1, 0, s * 0.12]),
      rod([s * r * 1.0, r * 2.1, -r * 0.4], [s * r * 1.85, r * 2.7, -r * 0.8], r * 0.32, r * 0.22, 0x8f949f, IRON), rod([s * r * 1.85, r * 2.7, -r * 0.8], [s * r * 1.85, r * 3.5, -r * 0.5], r * 0.22, 0.01, BONE, TIMBER),
    ]),
    { geometry: placed(new THREE.ConeGeometry(r * 0.2, r * 0.42, 3), [0, r * 1.22, r * 1.02]), color: 0x140c0a, ...hollow },
    ...[-0.8, -0.27, 0.27, 0.8].flatMap((a) => [1, -1].map((s): Shape => box([r * 0.36, r * (Math.abs(a) > 0.5 ? 0.62 : 0.4), r * 0.24], [Math.sin(a) * r * 1.05, s * Math.cos(a) * r * 0.95, r * 1.0], BONE, { rough: 0.7, glow: 0.08 }, [0, 0, -s * a]))),
  ];
}

export const cannon: TowerLook = {
  accent: 0x7c7468,
  settle: SETTLE,
  assemble(w, level, branch) {
    const { root, top } = w.base(level);
    const g = pieceOf(level, branch);
    const floor = top + 0.5;
    const turret = new THREE.Group();
    const carriage = new THREE.Group();
    const gun = new THREE.Group();
    turret.position.y = floor;
    gun.position.set(0, g.y, g.z);
    carriage.add(gun);
    turret.add(carriage);
    root.add(turret);
    const parts: Record<string, THREE.Object3D> = { turret, carriage, gun };
    const r = branch ? 1.62 : 1.32;
    const banner = (i: number) => (level === 1 ? (i % 2 ? drape(0.72, 0.9, CRIMSON, GOLD) : []) : drape(r * 0.84, level === 2 ? 1 : 1.3, i % 2 ? CRIMSON : 0x33343e, i % 2 ? GOLD : CRIMSON));
    root.add(w.solid(...battery(r, floor, banner)));
    /** the turntable, and what lies ready on it */
    const table: Shape[] = [{ geometry: new THREE.CylinderGeometry(r - 0.1, r - 0.1, 0.12, 18).translate(0, 0.02, 0), color: 0xa06c44, ...TIMBER }];
    const pennant = (x: number, z: number, h: number, size: number): Shape[] => [
      rod([x, 0, z], [x * 1.45, h, z * 1.45], 0.055, 0.045, OAK_DARK), { geometry: new THREE.ConeGeometry(0.1, 0.36, 4).translate(x * 1.47, h + 0.15, z * 1.47), color: GOLD, ...BRASS },
      ...moved(flag(size, size * 0.52, CRIMSON, GOLD), [x * 1.42, h - size * 0.32, z * 1.42], [0, Math.PI * 0.6, 0]),
    ];
    let reach: number;
    let up = 0;
    let sides = [0];
    if (branch === 'a' && level === 2) {
      const b = 0.46;
      reach = 1.9;
      gun.add(w.solid(
        ...barrel(b, 0.95, reach, 5, BLACK_IRON),
        // the muzzle already wears the horns of the bombard
        turned([[b * 0.8, reach - 0.42], [b * 1.2, reach - 0.3], [b * 1.2, reach - 0.12], [b * 0.9, reach - 0.06]], 0xd8893c, BRASS),
        ...[-1, 1].flatMap((s) => [rod([s * 0.4, 0.3, reach - 0.24], [s * 0.72, 0.5, reach - 0.34], 0.12, 0.09, 0x8f949f, IRON), rod([s * 0.72, 0.5, reach - 0.34], [s * 0.76, 0.86, reach - 0.2], 0.09, 0.01, BONE)]),
      ));
      carriage.add(w.solid(...wheeled(g, b, 0.76, 1.1)));
      table.push(...pile(1.27, 0, 0.2, RACK.slice(0, 3)), ...keg([-1.24, 0, 0.3]), ...keg([-1.24, 0, -0.25], 0.85), ...pennant(1.02, -0.92, 3, 1.45));
    } else if (branch === 'a') {
      reach = 3;
      const b = 0.6;
      gun.add(w.solid(
        turned([[0, -1.75], [0.2, -1.7], [0.24, -1.5], [0.13, -1.35], [0.42, -1.25], [0.46, -0.45], [b, -0.36], [b, 1.9], [b * 0.92, reach - 0.35], [b * 0.92, reach], [b * 0.66, reach]], BLACK_IRON, IRON, 14),
        turned([[b * 0.67, reach + 0.004], [b * 0.62, reach - 0.7], [0, reach - 0.7]], BORE, { rough: 1 }), turned([[0, reach - 0.62], [b * 0.4, reach - 0.62], [0, reach - 0.5]].reverse() as [number, number][], 0xff5a14, { rough: 1, glow: 1.6 }),
        ...[-1.15, -0.55, 0.05, 1.05].map((z, i) => hoop(z, i < 2 ? 0.55 : 0.71, 0.17)), ...[0.38, 0.72, 1.4].map((z) => hoop(z, 0.67, 0.1, STEEL, IRON)),
        rod([-0.95, 0, 0], [0.95, 0, 0], 0.2, 0.2, STEEL, IRON, 8),
        ...moved(skull(0.6), [0, 0, reach - 0.62]),
      ));
      carriage.add(w.solid(
        ...[-1, 1].flatMap((s) => [
          box([0.3, 0.42, 3.0], [s * 0.82, 0.32, -0.1], OAK), box([0.3, 0.8, 0.95], [s * 0.82, 0.86, g.z], OAK), box([0.3, 0.4, 0.7], [s * 0.82, 0.66, -0.55], OAK_DARK),
          ...[-1.15, -0.45, 1.1].map((z) => box([0.36, 0.48, 0.13], [s * 0.82, 0.32, z], STEEL, IRON)), box([0.36, 0.14, 1.0], [s * 0.82, 1.28, g.z], STEEL, IRON), box([0.1, 0.86, 0.14], [s * 0.99, 0.84, g.z], GOLD, BRASS),
        ]),
        ...[-1.35, 0.95].map((z) => box([1.9, 0.26, 0.28], [0, 0.24, z], OAK_DARK)),
      ));
      table.push(...pile(1.23, 0.1, 0.24, RACK), ...pile(-1.23, 0.1, 0.24, RACK), ...pennant(1.12, -0.95, 3.1, 1.6), ...pennant(-1.12, -0.95, 3.1, 1.6));
    } else if (branch === 'b' && level === 2) {
      reach = 1.8;
      sides = [-APART, APART];
      sides.forEach((x, i) => {
        const tube = new THREE.Group();
        tube.position.x = x;
        tube.add(w.solid(...barrel(0.27, 0.85, reach, 4).slice(0, -1))); // without trunnions: a sleeve carries both
        gun.add(tube);
        parts[`tube${i}`] = tube;
      });
      gun.add(w.solid(...sides.map((x) => moved([hoop(0.02, 0.36, 0.42, BLACK_IRON, IRON)], [x, 0, 0])).flat(), rod([-1.05, 0, 0], [1.05, 0, 0], 0.12, 0.12, GOLD, BRASS, 8)));
      carriage.add(w.solid(
        ...[-1, 1].flatMap((s) => [box([0.18, 1.1, 0.6], [s * 0.92, 0.6, 0.05], OAK), box([0.22, 0.16, 0.7], [s * 0.92, 1.18, 0.05], STEEL, IRON), box([0.14, 1.25, 0.14], [s * 0.92, 1.45, 0.42], OAK_DARK)]),
        // a mantlet above the barrels
        box([1.96, 0.62, 0.09], [0, 1.98, 0.56], CRIMSON, { rough: 0.5, metal: 0.2, glow: 0.14 }, [-0.25, 0, 0]), ...[1.68, 2.28].map((y) => box([2.02, 0.1, 0.13], [0, y, 0.56 + (y - 1.98) * -0.25], GOLD, BRASS, [-0.25, 0, 0])),
        { geometry: new THREE.CylinderGeometry(0.72, 0.95, 0.3, 10).translate(0, 0.16, 0), color: BLACK_IRON, ...IRON }, box([1.96, 0.2, 0.6], [0, 0.3, 0.05], OAK_DARK),
      ));
      table.push(...pile(0.55, -1.12, 0.18), ...pile(-0.35, -1.18, 0.18), ...pennant(-1.02, -0.8, 3, 1.45));
    } else if (branch === 'b') {
      reach = 1.75;
      up = 0.36;
      const drum = new THREE.Group();
      gun.add(drum);
      parts.drum = drum;
      drum.add(w.solid(
        ...[0, 1, 2].flatMap((i) => moved(barrel(0.22, 0.75, reach, 0), [Math.sin((i * Math.PI * 2) / 3) * up, Math.cos((i * Math.PI * 2) / 3) * up, 0])).filter((_, i) => i % 3 < 2),
        ...[0, 1, 2].flatMap((i) => moved([hoop(reach - 0.1, 0.25, 0.1)], [Math.sin((i * Math.PI * 2) / 3) * up, Math.cos((i * Math.PI * 2) / 3) * up, 0])),
        ...[[-0.62, 0.66], [1.02, 0.6]].map(([z, a]) => turned([[0, z - 0.09], [a, z - 0.09], [a, z + 0.09], [0, z + 0.09]], GOLD, BRASS, 9)),
        rod([0, 0, -1.25], [0, 0, 1.3], 0.1, 0.1, STEEL, IRON, 8), box([0.1, 0.62, 0.1], [0, 0.22, -1.22], STEEL, IRON), rod([0, 0.5, -1.5], [0, 0.5, -1.2], 0.07, 0.07, OAK, TIMBER),
      ));
      gun.add(w.solid(
        hoop(0.12, 0.8, 0.34, STEEL, IRON), rod([-1.05, 0, 0.1], [-0.72, 0, 0.1], 0.13, 0.13, GOLD, BRASS, 8), rod([0.72, 0, 0.1], [1.05, 0, 0.1], 0.13, 0.13, GOLD, BRASS, 8),
      ));
      carriage.add(w.solid(
        ...[-1, 1].flatMap((s) => [
          box([0.2, 1.25, 0.5], [s * 0.98, 0.66, 0.12], OAK), box([0.24, 0.18, 0.62], [s * 0.98, 1.3, 0.12], STEEL, IRON),
          box([0.62, 0.9, 0.08], [s * 1.12, 1.2, 0.62], CRIMSON, { rough: 0.5, metal: 0.2, glow: 0.14 }, [-0.22, s * 0.35, 0]), box([0.66, 0.1, 0.12], [s * 1.12, 1.64, 0.54], GOLD, BRASS, [-0.22, s * 0.35, 0]), box([0.66, 0.1, 0.12], [s * 1.12, 0.78, 0.72], GOLD, BRASS, [-0.22, s * 0.35, 0]),
        ]),
        { geometry: new THREE.CylinderGeometry(0.72, 0.95, 0.3, 10).translate(0, 0.16, 0), color: BLACK_IRON, ...IRON }, box([2.1, 0.22, 0.6], [0, 0.32, 0.12], OAK_DARK),
      ));
      table.push(...pile(0.95, -0.85, 0.2), ...pile(-0.5, -1.15, 0.2), ...pile(0.42, -1.2, 0.2), ...pennant(-1.0, -0.72, 3.3, 1.5));
    } else if (branch === 'c') {
      const full = level === 3;
      reach = full ? 1.75 : 1.5;
      gun.add(w.solid(...(full ? trumpet(0.74, reach, 1.75, 0.9) : trumpet(0.72, reach, 1, 1)), rod([-0.72, 0, 0], [0.72, 0, 0], 0.13, 0.13, STEEL, IRON, 8)));
      if (full) gun.add(w.solid(
        // two rows of bores deep in its throat, iron teeth around the rim, and a funnel to load it from
        ...[-1, 1].flatMap((row) => [-1.5, -0.5, 0.5, 1.5].map((x): Shape => ({ geometry: new THREE.SphereGeometry(0.12, 6, 4).translate(x * 0.38, row * 0.19, reach * 0.88), color: 0xff6a1c, rough: 1, glow: 1.5 }))),
        ...[-0.75, -0.25, 0.25, 0.75].flatMap((k) => [-1, 1].map((s): Shape => ({ geometry: placed(new THREE.ConeGeometry(0.13, 0.5, 4), [k * 1.3, s * 0.66 * Math.sqrt(1 - k * k * 0.8), reach + 0.2], [Math.PI / 2, 0, 0]), color: 0x8f949f, ...IRON }))),
        rod([0, 0.3, -0.3], [0, 0.62, -0.3], 0.2, 0.24, COPPER, BRASS, 8), rod([0, 0.62, -0.3], [0, 0.98, -0.3], 0.24, 0.6, PATINA, IRON, 8), rod([0, 0.94, -0.3], [0, 1.04, -0.3], 0.64, 0.64, COPPER, BRASS, 8), ...scrap([0, 1.02, -0.3], 0.5, 14),
      ));
      carriage.add(w.solid(
        ...[-1, 1].flatMap((s) => [box([0.2, 1.3, 0.55], [s * 0.62, 0.78, g.z], OAK), box([0.24, 0.16, 0.65], [s * 0.62, 1.46, g.z], STEEL, IRON), rod([s * 0.62, 1.1, g.z], [s * 0.62, 0.15, -0.95], 0.1, 0.1, OAK_DARK)]),
        { geometry: new THREE.CylinderGeometry(0.78, 1.0, 0.32, 10).translate(0, 0.16, 0), color: BLACK_IRON, ...IRON },
      ));
      table.push(...tub(1.2, -0.15), ...pennant(1.0, -0.85, full ? 3.3 : 2.9, full ? 1.5 : 1.3));
      if (full) table.push(...tub(-1.2, -0.15), ...tub(0.45, -1.18), ...tub(-0.45, -1.18), ...pennant(-1.0, -0.85, 3.3, 1.5));
    } else {
      const b = 0.28;
      reach = 1.62;
      gun.add(w.solid(...barrel(b, 0.85, reach, 3)));
      carriage.add(w.solid(...wheeled(g, b, 0.6, 1.15)));
      table.push(...pile(0.8, 0.88, 0.15), ...keg([-0.85, 0, 0.85], 0.85), ...pennant(1.03, -0.5, 2.5, 1.15));
    }
    turret.add(w.solid(...table));
    const a = (g.low + g.high) / 2;
    return { root, parts, spin: [], muzzles: sides.map((x) => new THREE.Vector3(x, floor + g.y + up * Math.cos(a) - reach * Math.sin(a), g.z + up * Math.sin(a) + reach * Math.cos(a))), crew: [] };
  },
  live(_show, v, dt) {
    const { tower: t, parts, memo } = v;
    const g = pieceOf(t.level, t.branch);
    const want = THREE.MathUtils.clamp(Math.atan2(3, Math.hypot(t.aimX - t.x, t.aimZ - t.z)), g.low, g.high);
    memo.pitch = (memo.pitch ?? want) + (want - (memo.pitch ?? want)) * Math.min(1, dt * 6);
    // thrown back within a twentieth of a second, then rolled forward again
    const s = since(v);
    const back = s < 0.05 ? s / 0.05 : Math.max(0, 1 - (s - 0.05) / 0.75) ** 2;
    parts.carriage.position.z = -back * g.carriage;
    parts.gun.position.z = g.z - back * g.barrel;
    parts.gun.rotation.x = memo.pitch - Math.sin(Math.min(1, s / 0.3) * Math.PI) * 0.16;
    [parts.tube0, parts.tube1].forEach((tube, i) => { if (tube) tube.position.z = t.shots % 2 === i ? -back * 0.4 : 0; });
    if (parts.drum) parts.drum.rotation.z = ((t.shots - 1 + THREE.MathUtils.smoothstep(s, 0.1, 0.45)) * Math.PI * 2) / 3;
  },
};
/** seconds since the last shot, read from the recoil, which fades evenly */
const since = (v: TowerView): number => (v.recoil > 0 ? -Math.log(v.recoil) / SETTLE : Infinity);

const HOT = new THREE.Color(0.5, 0.09, 0.015);
const SMOKE = new THREE.Color(0.13, 0.13, 0.14);
/** how much of the siege gun's thunder there is: level 2 has not yet got all of it */
const might = (t: Tower): number => (t.level === 3 ? 1 : 0.7);
const make = (big: boolean): ShotLook => {
  const r = big ? 0.46 : 0.27;
  return {
    model: (w: Workshop) => w.solid({ geometry: new THREE.IcosahedronGeometry(r, 1), color: 0x3a3338, ...IRON }, ...(big ? [hoop(0, r * 1.08, 0.14)] : []), { geometry: new THREE.IcosahedronGeometry(r * 0.96, 0), color: 0xff5a1a, rough: 1, glow: 1.5 }),
    dress: big ? (mesh, p) => { mesh.scale.setScalar(p.tower.level === 3 ? 1 : 0.8); } : undefined,
    endY: 0.7, tumble: [9, 0, 0], rate: 80,
    trail({ fx }, x, y, z) {
      fx.glow.spawn({ x, y, z, life: 0.16, size: r * 1.5, endSize: 0.04, color: COLORS.fire, endColor: HOT, alpha: 0.35 });
      if (Math.random() < 0.5) fx.smoke.spawn({ x, y, z, vx: 0.4, vy: 0.3, life: 0.7, size: r * 0.8, endSize: r * 2.2, color: SMOKE, alpha: 0.28 });
      if (Math.random() < 0.25) fx.embers(x, y, z, 1, r * 0.5, COLORS.fire, COLORS.fireEnd, { life: 0.6, up: 0.4 });
    },
    ribbon: { color: big ? COLORS.flame : COLORS.fire, width: r * 0.9, life: big ? 0.34 : 0.2, strength: big ? 1 : 0.7 },
    fire(show, v, p, m) {
      const k = might(v.tower);
      show.play(big ? 'siege' : 'cannon', m.x, big ? k : 1);
      const quick = v.tower.branch === 'b';
      blast(show, m, { x: p.tx, z: p.tz }, big ? 2.1 * k : quick ? 1 : 1.25, big ? 18 * k : quick ? 8 : 12);
      const { fx } = show;
      fx.flash(m.x, m.y, m.z, COLORS.fire, big ? 220 * k : 110, 0.18);
      fx.spray(m.x, m.y, m.z, p.tx - m.x, 0.7 - m.y, p.tz - m.z, big ? 34 * k : quick ? 9 : 16, big ? 17 : 12, 0.32, COLORS.spark, { size: big ? 0.2 : 0.14, life: 0.4, end: COLORS.fireEnd });
      fx.shock(m.x, m.y, m.z, big ? 3.6 * k : 2, big ? 0.36 : 0.24, big ? 0.8 * k : quick ? 0.25 : 0.4);
      if (big) fx.shake = Math.max(fx.shake, 0.3 * k);
    },
    land(show, p, x, z) {
      const k = might(p.tower);
      show.fx.explosion(x, z, p.stats.splash!, big && k === 1);
      if (big && k < 1) show.fx.nova(x, z, 0.4, p.stats.splash!, 0.9, 0.4, COLORS.flame, COLORS.flameEnd, 0.5);
      dirt(show, x, z, big ? 1.9 * k : 1.25, big ? 26 * k : 14);
      // it came flat, so everything is thrown on in its direction: that is what pushes them back
      const [dx, dz] = [p.tx - p.x0, p.tz - p.z0];
      const d = Math.hypot(dx, dz) || 1;
      show.fx.spray(x, 0.6, z, dx, d * 0.35, dz, big ? 34 * k : 18, big ? 19 * k : 13, 0.42, COLORS.fire, { size: big ? 0.24 : 0.17, life: 0.5, end: COLORS.fireEnd, bounce: true });
      for (let i = 1; i <= (big ? 4 : 2); i++) show.fx.later(i * 0.045, () => show.fx.flames(x + (dx / d) * i * 0.75, 0.3, z + (dz / d) * i * 0.75, big ? 4 : 3, p.stats.splash! * 0.45, big ? 0.85 : 0.6, COLORS.flame, COLORS.flameEnd, { life: 0.42, speed: 1.5, up: 2.4, alpha: big ? 0.32 : 0.45 }));
      show.play('explosion', x, big ? k : 0.6);
    },
  };
};
export const ball = make(false);
export const siegeball = make(true);

const SPLINTER = new THREE.Color(0.55, 0.57, 0.62);
const MUZZLE = new THREE.Color(5, 3.2, 1.3);
/** Scrap out of a wide mouth: one short, broad sheet of fire, then a swarm of splinters. Every one of them flies and hits by itself, so each may only do little. */
export const grape: ShotLook = {
  model: (w: Workshop) => w.solid({ geometry: new THREE.TetrahedronGeometry(0.2).scale(1, 0.7, 1.5), color: 0x6a6460, ...IRON }, { geometry: new THREE.OctahedronGeometry(0.11), color: 0xff8a30, rough: 1, glow: 4 }),
  endY: 0.95, tumble: [14, 9, 0],
  // a ragged swarm: some leave late, and all bulge outwards on their way
  delay: (p) => (p.slot % 3) * 0.018,
  drift(p, k) {
    const n = p.stats.volley!;
    const out = 4 * k * (1 - k);
    return [((p.slot + 0.5) / n - 0.5) * 2.4 * out, Math.sin(p.slot * 2.4) * 0.35 * out];
  },
  ribbon: { color: MUZZLE, width: 0.12, life: 0.11, strength: 0.55 },
  fire(show, v, p, m) {
    if (p.slot) return;
    const { fx } = show;
    const full = v.tower.level === 3;
    show.play('cannon', m.x);
    blast(show, m, { x: p.tx, z: p.tz }, full ? 1.35 : 1.1, full ? 12 : 8);
    const [dx, dz] = [p.tx - m.x, p.tz - m.z];
    const d = Math.hypot(dx, dz) || 1;
    // tongues of fire side by side: as wide as the mouth, and gone at once
    const n = full ? 7 : 4;
    for (let i = 0; i < n; i++) {
      const a = Math.atan2(dx, dz) + ((i + 0.5) / n - 0.5) * (full ? 2.1 : 1.5);
      const s = between(9, 13);
      fx.glow.spawn({ x: m.x + Math.sin(a) * 0.5, y: m.y, z: m.z + Math.cos(a) * 0.5, vx: Math.sin(a) * s, vy: -1, vz: Math.cos(a) * s, life: 0.17, size: full ? 1.5 : 1.1, endSize: 0.5, color: COLORS.fire, endColor: COLORS.fireEnd, alpha: 0.6, drag: 5, billow: true });
    }
    fx.spray(m.x, m.y, m.z, dx / d, -0.15, dz / d, full ? 40 : 22, 16, 0.5, MUZZLE, { size: 0.15, life: 0.26, end: COLORS.fireEnd, drag: 3 });
    fx.flash(m.x, m.y, m.z, COLORS.fire, full ? 190 : 120, 0.16);
    fx.shock(m.x, m.y, m.z, full ? 2.8 : 2.1, 0.22, full ? 0.6 : 0.4);
    if (full) fx.shake = Math.max(fx.shake, 0.16);
  },
  land(show, p, x, z) {
    const { fx } = show;
    const [dx, dz] = [p.tx - p.x0, p.tz - p.z0];
    const d = Math.hypot(dx, dz) || 1;
    // spread over the side of the body that faces the gun
    const a = p.slot * 2.4;
    const at = 0.18 + (p.slot % 4) * 0.11;
    const [px, py, pz] = [x + Math.sin(a) * at - (dx / d) * 0.4, 0.9 + (p.slot % 3) * 0.35, z + Math.cos(a) * at - (dz / d) * 0.4];
    const turn = ((p.slot + 0.5) / p.stats.volley! - 0.5) * 1.3;
    const [ox, oz] = [(dx * Math.cos(turn) - dz * Math.sin(turn)) / d, (dx * Math.sin(turn) + dz * Math.cos(turn)) / d];
    fx.glow.spawn({ x: px, y: py, z: pz, life: 0.09, size: 0.95, endSize: 0.3, color: MUZZLE, endColor: COLORS.fireEnd, alpha: 0.6 });
    fx.spray(px, py, pz, -ox, 0.9, -oz, 4, 7, 0.7, MUZZLE, { size: 0.12, life: 0.34, end: COLORS.fireEnd, bounce: true });
    fx.spray(px, py, pz, ox, 0.45, oz, 9, 12, 0.28, COLORS.spark, { size: 0.13, life: 0.38, end: COLORS.fireEnd, bounce: true });
    fx.bones(px, py * 0.7, pz, ox, oz, 6, 0.2, 2, SPLINTER, false, true, 0.8);
    if (p.slot % 2) return;
    dirt(show, px + ox * 0.6, pz + oz * 0.6, 0.55, 5);
    fx.mark('gouge', px + ox * 0.7, pz + oz * 0.7, 0.75, COLORS.fire, { life: 0.5, last: 2, end: COLORS.fireEnd, lines: 0.5, soot: 0.6, turn: Math.atan2(oz, ox), grow: 0.05, minor: true });
    if (p.slot) return;
    fx.flash(x, 1.8, z, COLORS.fire, 55, 0.2, 8);
    fx.shock(x, 0.9, z, 1.8, 0.24, 0.35);
    show.play('explosion', x, 0.35);
  },
};
const between = (a: number, b: number): number => a + Math.random() * (b - a);
