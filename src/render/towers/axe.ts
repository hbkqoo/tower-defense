import * as THREE from 'three/webgpu';
import { TOWERS, type Branch, type TowerStats } from '../../sim/config';
import type { Projectile } from '../../sim/game';
import type { Shape } from '../characters';
import { COLORS } from '../fx';
import { AXES, CREW, ICE, RIME, type CrewId } from '../looks/crew';
import { BRASS, CLOTH, IRON, TIMBER, around, box, moved, placed, rod, type V3 } from '../shapes';
import { shadowless } from './forms';
import type { Ribbon, Seat, ShotLook, TowerLook } from './look';
import type { Workshop } from './workshop';

const LOG = 0xb47c44;
const LOG_DARK = 0x6e4526;
const CUT = 0xe6c48c;
const ROPE = 0xc9ab78;
const CREAM = 0xeadcc0;
const RUST = 0xb4451f;
const CHARCOAL = 0x3a3532;
const BONE = 0xe9dcc0;
const BLOOD = 0xb3161a;
const GLACIER = 0x2f7fb8;
const STONE = 0x85828a;
const RUNE = 0xffa030;
const NAVY = 0x2e3a5c;

/** Logs with sharpened ends, tied together around the platform; its floor is at y. mark = colour of the band painted on some of them. */
function palisade(n: number, r: number, y: number, height: number, lean: number, wood: number, tip: number, mark?: number): Shape[] {
  return [
    { geometry: new THREE.CylinderGeometry(r, r - 0.12, 0.18, 12).translate(0, y - 0.09, 0), color: 0x9a6a42, ...TIMBER },
    ...around(n, (i) => {
      const h = y + height + [0, 0.14, 0.05, 0.2][i % 4];
      const thick = 0.165 + (i % 3) * 0.012;
      const at = (q: number): V3 => [0, q, r + (q - y) * lean];
      return [
        rod(at(y - 0.85 - (i % 2) * 0.12), at(h), thick * 0.95, thick, i % 3 ? wood : LOG_DARK), rod(at(h), at(h + 0.36), thick, 0.012, tip, { rough: 0.8, glow: 0.16 }),
        ...(mark && i % 2 ? [rod(at(h - 0.2), at(h - 0.06), thick * 1.06, thick * 1.06, mark, CLOTH)] : []),
      ];
    }),
    ...[y - 0.45, y + height * 0.55].map((q): Shape => ({ geometry: new THREE.TorusGeometry(r + 0.17 + (q - y) * lean, 0.06, 4, 18).rotateX(Math.PI / 2).translate(0, q, 0), color: ROPE, ...CLOTH })),
    ...around(6, () => rod([0, y - 1.15, 0.92], [0, y - 0.3, r - 0.02], 0.1, 0.1, LOG_DARK), Math.PI / 6),
  ];
}
/** A round shield that looks along +z, painted in quarters. */
const shield = (r: number, one: number, two: number): Shape[] => [
  { geometry: new THREE.CylinderGeometry(r, r, 0.07, 14).rotateX(Math.PI / 2), color: one, ...CLOTH },
  ...[0, Math.PI].map((a): Shape => ({ geometry: new THREE.CylinderGeometry(r * 0.99, r * 0.99, 0.05, 4, 1, false, a, Math.PI / 2).rotateX(Math.PI / 2).translate(0, 0, 0.03), color: two, ...CLOTH })),
  { geometry: new THREE.TorusGeometry(r, 0.05, 4, 14), color: 0x8d857d, ...IRON },
  { geometry: new THREE.IcosahedronGeometry(r * 0.26, 1).scale(1, 1, 0.7).translate(0, 0, 0.07), color: 0xe0a848, ...BRASS },
];
const lump = (r: number, at: V3, scale: V3, color: number, finish = CLOTH): Shape => ({ geometry: placed(new THREE.IcosahedronGeometry(r, 0).scale(...scale), at, [at[0] * 3, at[1] * 2, 0]), color, ...finish });
const HIDE: [x: number, y: number][] = [[-0.44, 0.08], [0.44, 0.08], [0.52, -0.3], [0.43, -0.66], [0.31, -0.5], [0.21, -0.88], [0.09, -0.62], [-0.01, -1.02], [-0.11, -0.62], [-0.23, -0.86], [-0.32, -0.52], [-0.43, -0.64], [-0.52, -0.3]];
/** Two layers of fur with ragged ends, hung over the edge. */
const pelt = (dark: number, light: number): Shape[] => [[1, 0.08, dark], [0.52, 0.15, light]].map(([k, depth, color]) => ({
  geometry: new THREE.ExtrudeGeometry(new THREE.Shape(HIDE.map(([x, y]) => new THREE.Vector2(x * (1.1 - k * 0.08), y > 0 ? y : y * k))), { depth, bevelEnabled: false }), color, ...CLOTH,
}));
/** The skull of a ram or a bull, looking along +z. */
const skull = (s: number, horns: number): Shape[] => [
  lump(0.3, [0, 0, 0], [0.95, 0.85, 0.9], BONE, { rough: 0.7, glow: 0.16 }), box([0.3, 0.26, 0.42], [0, -0.14, 0.26], BONE, { rough: 0.7, glow: 0.16 }, [0.35, 0, 0]),
  ...[-1, 1].flatMap((k) => [
    lump(0.09, [k * 0.17, 0, 0.24], [1, 1, 0.6], 0x120c0a, { rough: 1 }),
    rod([k * 0.2, 0.12, -0.02], [k * 0.55 * horns, 0.2, -0.06], 0.1, 0.085, 0x9c8a70), rod([k * 0.55 * horns, 0.2, -0.06], [k * 0.78 * horns, 0.5 * horns, 0.04], 0.085, 0.01, BONE, { rough: 0.6, glow: 0.2 }),
  ]),
].map((p) => ({ ...p, geometry: p.geometry.scale(s, s, s) }));
/** A standing stone with glowing signs on its outer side (+z). */
const runestone = (h: number, w: number, sign: number): Shape[] => [
  { geometry: placed(new THREE.CylinderGeometry(w * 0.52, w * 0.74, h, 5).scale(1, 1, 0.7), [0, h / 2, 0], [0, 0.2, 0]), color: STONE, rough: 0.9, glow: 0.05 },
  { geometry: placed(new THREE.ConeGeometry(w * 0.52, w * 0.5, 5).scale(1, 1, 0.7), [0, h + w * 0.25, 0], [0, 0.2, 0]), color: STONE, rough: 0.9, glow: 0.05 },
  ...[[0, 0, 0.62, 0], [0.13, 0.16, 0.3, -0.8], [sign % 2 ? -0.13 : 0.13, -0.08, 0.3, sign % 2 ? -0.8 : 0.8]].map(([x, y, l, t]) => box([w * 0.13, l * h * 0.8, 0.05], [x * w * 2, h * 0.55 + y * h, w * 0.47], RUNE, { glow: 3.2 }, [-0.06, 0, t])),
];
/** Axes that wait to be thrown, their heads in a block of wood. */
const stump = (axes: (() => Shape[])[]): Shape[] => [
  rod([0, 0, 0], [0, 0.42, 0], 0.36, 0.32, LOG_DARK, TIMBER, 9), rod([0, 0.42, 0], [0, 0.46, 0], 0.32, 0.31, CUT, TIMBER, 9),
  ...axes.flatMap((a, i) => moved(a().map((p) => ({ ...p, geometry: p.geometry.scale(0.9, 0.9, 0.9) })), [i ? -0.1 : 0.12, 1.24 + i * 0.08, 0], [Math.PI + (i ? 0.3 : -0.18), i ? 0.4 : 1.2, i ? 0.28 : -0.3])),
];

/** The seven forms of the tower. */
const FORMS: [TowerStats, CrewId][] = [
  [TOWERS.axe.base, 'axeman'],
  ...([['a', 'reaver', 'runecaster'], ['b', 'raider', 'berserker'], ['c', 'icebreaker', 'rimelord']] as [Branch, CrewId, CrewId][]).flatMap(([b, two, three]): [TowerStats, CrewId][] => { const [x, y] = TOWERS.axe.paths[b]; return [[x, two], [y, three]]; }),
];
const [PLAIN, TWIN, RUNIC, WILD, FURY, COLD, FROST] = FORMS.keys();

/** how long he holds out his arm after the throw; an axe that returns comes back to it */
const WAIT = 0.3;
const WIND_UP = 'Throw@0-0.57';

export const axe: TowerLook = {
  accent: 0x8a5a34,
  assemble(w, level, branch) {
    const { root, top } = w.base(level);
    const turret = new THREE.Group();
    const floor = top + 0.5;
    turret.position.y = floor;
    root.add(turret);
    const [stats, look] = FORMS[branch ? { a: TWIN, b: WILD, c: COLD }[branch] + level - 2 : PLAIN];
    const seat: Seat = { look, x: 0, y: 0, z: 0, idle: '2H_Melee_Idle', fire: 'Throw@0.62-1.37', fireTime: 0.5, then: [[WIND_UP, stats.cooldown - 0.55]] };
    if (stats.returns) { // the axe is in his hand again when it has come back
      const away = (2 * stats.range) / stats.speed!;
      Object.assign(seat, { fire: 'Throw@0.62-0.95', fireTime: WAIT, then: [['Throw@0.86-0.95', away - WAIT], ['Throw@0.28-0.58', stats.cooldown - away - 0.02]] });
    }
    const r = level === 3 ? 1.55 : level === 1 ? 1.28 : 1.42;
    const y = floor;
    if (branch === 'a' && level === 2) {
      root.add(w.solid(
        ...palisade(22, r, y, 0.2, 0.1, LOG, CUT, NAVY),
        ...around(6, (i) => moved(shield(0.5, i % 2 ? CREAM : NAVY, i % 2 ? NAVY : CREAM), [0, y - 0.18, r + 0.34], [-0.12, 0, 0]), Math.PI / 6),
        ...around(3, () => [rod([0, y - 0.5, r + 0.1], [0, y - 0.25, r + 0.62], 0.13, 0.12, BONE, { rough: 0.5, glow: 0.18 }), rod([0, y - 0.25, r + 0.62], [0, y + 0.2, r + 0.86], 0.12, 0.08, BONE, { rough: 0.5, glow: 0.18 }), rod([0, y + 0.2, r + 0.86], [0, y + 0.66, r + 0.72], 0.08, 0.01, BONE, { rough: 0.5, glow: 0.18 })], Math.PI / 3),
      ));
      turret.add(w.solid(...moved(runestone(1.7, 0.62, 1), [-0.58, 0, -0.74], [0, Math.PI + 0.66, 0]), ...moved(stump([AXES.reaver]), [0.62, 0, -0.68])));
    } else if (branch === 'b' && level === 2) {
      root.add(w.solid(
        ...palisade(20, r, y, 0.2, 0.18, 0x7a4c2a, BLOOD),
        ...around(4, (i) => moved(shield(0.46, i % 2 ? CREAM : CHARCOAL, BLOOD), [0, y - 0.2, r + 0.36], [-0.18, 0, 0]), Math.PI / 4),
        ...around(2, () => moved(skull(0.95, 0.9), [0, y - 0.05, r + 0.42])),
      ));
      turret.add(w.solid(
        ...moved(stump([AXES.raider]), [0.62, 0, -0.68]),
        rod([-0.8, 0, -0.75], [-1.0, 2.5, -0.95], 0.08, 0.06, LOG_DARK), ...moved(skull(1.0, 1), [-1.02, 2.6, -0.96], [0, -0.2, 0]), rod([-0.95, 1.95, -0.91], [-0.97, 2.15, -0.93], 0.1, 0.1, BLOOD, CLOTH),
      ));
    } else if (branch === 'c') {
      const strong = level === 3;
      const wood = 0x5c6c80;
      root.add(w.solid(
        ...palisade(strong ? 22 : 20, r, y, strong ? 0.12 : 0.2, 0.12, wood, RIME, RIME),
        ...around(strong ? 6 : 4, (i) => moved(shield(strong ? 0.5 : 0.46, i % 2 ? RIME : GLACIER, i % 2 ? GLACIER : RIME), [0, y - 0.2, r + 0.34], [-0.12, 0, 0]), strong ? Math.PI / 6 : Math.PI / 4),
        ...around(2, () => moved(pelt(0x9ab0c4, RIME), [0, y + 0.36, r + 0.22], [-0.1, 0, 0])),
        // icicles under the lower rope
        ...around(strong ? 18 : 12, (i): Shape => { const l = 0.34 + ((i * 7) % 5) * 0.09; return { geometry: new THREE.ConeGeometry(0.075, l, 5).rotateX(Math.PI).translate(0, y - 0.78 - l / 2, r + 0.02), color: ICE, rough: 0.2, glow: 0.35 }; }, 0.1),
      ));
      // ice that has broken through the logs and stands off on all sides like a star
      const ice = (at: V3, turn: V3, length: number, thick: number) => w.crystal(placed(new THREE.OctahedronGeometry(1).scale(thick, length / 2, thick).translate(0, length * 0.36, 0), at, turn), ICE_CORE, ICE_EDGE);
      const spokes = strong ? 12 : 4;
      for (let i = 0; i < spokes; i++) {
        const a = (i / spokes) * Math.PI * 2 + (strong ? 0 : Math.PI / 2 - 0.35);
        const long = strong ? [2.0, 1.15, 1.5, 1.0][i % 4] : 1.0;
        root.add(ice([Math.sin(a) * (r + 0.05), y - 0.32, Math.cos(a) * (r + 0.05)], [Math.cos(a) * 0.95, 0, -Math.sin(a) * 0.95], long, 0.1 + long * 0.075));
      }
      if (!strong) turret.add(w.solid(...moved(stump([AXES.icebreaker]), [0.62, 0, -0.68])));
      for (const [x, z, h] of strong ? [[-0.8, -0.8, 1.5], [-1.08, -0.42, 0.9], [0.8, -0.8, 1.2], [1.08, -0.4, 0.75]] : [[-0.62, -0.78, 1.2], [-0.92, -0.42, 0.7]]) turret.add(ice([x, -0.05, z], [z * 0.12, 0, -x * 0.12], h, 0.09 + h * 0.1));
    } else if (branch === 'a') {
      root.add(w.solid(
        ...palisade(24, r, y, 0.12, 0.12, LOG, CUT),
        ...around(6, (i) => moved(runestone(1.15, 0.62, i), [0, y - 0.5, r + 0.24], [0.12, 0, 0])),
        ...around(6, (i) => moved(shield(0.42, i % 2 ? NAVY : CREAM, i % 2 ? CREAM : NAVY), [0, y - 0.28, r + 0.3], [-0.12, 0, 0]), Math.PI / 6),
      ));
      turret.add(w.solid(
        { geometry: new THREE.TorusGeometry(1.12, 0.035, 3, 24).rotateX(Math.PI / 2).translate(0, 0.02, 0), color: RUNE, rough: 1, glow: 2.4 },
        ...[-0.85, 0, 0.85].flatMap((a, i) => moved(runestone(i === 1 ? 2.3 : 1.75, i === 1 ? 0.72 : 0.6, i), [-Math.sin(a) * 1.28, 0, -Math.cos(a) * 1.28], [0, a + Math.PI, 0])),
      ));
    } else if (branch === 'b') {
      root.add(w.solid(
        ...palisade(18, r - 0.05, y, 0.22, 0.24, 0x7a4c2a, BLOOD, BLOOD),
        ...around(6, () => [rod([0, y - 0.7, r - 0.1], [0, y + 0.35, r + 0.75], 0.17, 0.14, LOG_DARK), rod([0, y + 0.35, r + 0.75], [0, y + 0.72, r + 1.06], 0.14, 0.01, BONE, { rough: 0.6, glow: 0.2 })], Math.PI / 6),
        ...around(6, (i) => (i % 2 ? moved(skull(1.05, 1.05), [0, y - 0.08, r + 0.42]) : moved(shield(0.52, CHARCOAL, BLOOD), [0, y - 0.24, r + 0.36], [-0.2, 0, 0]))),
      ));
      turret.add(w.solid(
        ...[-1, 1].flatMap((k) => [
          rod([k * 1.02, 0, -0.85], [k * 1.32, 2.6, -1.1], 0.08, 0.06, LOG_DARK), ...moved(skull(1.05, 1), [k * 1.34, 2.7, -1.1], [0, k * 0.25, 0]),
          ...[2.2, 1.98].map((q, i) => rod([k * (1.02 + q * 0.115), q, -0.85 - q * 0.096], [k * (1.02 + (q + 0.1) * 0.115), q + 0.1, -0.85 - (q + 0.1) * 0.096], 0.1, 0.1, i ? CREAM : BLOOD, CLOTH)),
        ]),
        ...moved(stump([AXES.berserker, AXES.berserker]), [0, 0, -1.18]),
      ));
    } else {
      root.add(w.solid(
        ...palisade(20, r, y, 0.2, 0.1, LOG, CUT),
        ...around(4, (i) => moved(shield(0.44, i % 2 ? CREAM : RUST, i % 2 ? CHARCOAL : CREAM), [0, y - 0.18, r + 0.34], [-0.12, 0, 0]), Math.PI / 4),
        ...around(2, () => moved(pelt(0x7a5638, 0xc49a68), [0, y + 0.36, r + 0.22], [-0.1, 0, 0])),
      ));
      turret.add(w.solid(...moved(stump([AXES.axeman]), [0.62, 0, -0.78])));
    }
    const hand = new THREE.Vector3(-0.6, 1.36, 0.5).multiplyScalar(CREW[look].scale);
    return { root, parts: { turret }, spin: [], muzzles: [hand.setY(hand.y + floor)], crew: [seat] };
  },
  live(show, v, dt) {
    const { tower: t } = v;
    const [c] = v.crew;
    const { fx } = show;
    const away = c.step === 1 || (!!t.stats.returns && c.step === 2);
    if (t.stats.returns && !away && !c.rig.parts.axe.visible) { const m = v.muzzle(); fx.burst(m.x, m.y, m.z, t.level === 3 ? 14 : 7, 4, HUES[t.level === 3 ? RUNIC : TWIN], { size: 0.16, life: 0.35 }); }
    c.rig.parts.axe.visible = !away;
    const y = v.root.position.y + v.parts.turret.position.y;
    if (t.stats.slow && Math.random() < dt * (t.level === 3 ? 7 : 3)) { // cold air sinks from the ice
      const a = Math.random() * 6.283;
      const d = t.level === 3 ? 2.1 : 1.7;
      fx.glow.spawn({ x: t.x + Math.cos(a) * d, y: y + 0.1, z: t.z + Math.sin(a) * d, vx: -Math.sin(a) * 0.5, vy: -0.7, vz: Math.cos(a) * 0.5, life: 1.7, size: 0.11, endSize: 0.03, color: COLORS.ice, alpha: 0.7, fadeIn: 0.2 });
    }
    if (!t.stats.frenzy) return;
    const heat = t.rage * Math.min(1, t.stats.frenzy / 1.5 + 0.1); // level 2 only smoulders
    c.rig.fx.z = heat * 0.55;
    if (heat < 0.05 || !dt) return;
    if (Math.random() < dt * heat * 34) {
      const a = Math.random() * 6.283;
      fx.glow.spawn({ x: t.x + Math.cos(a) * 0.8, y: y + 0.4 + Math.random() * 1.6, z: t.z + Math.sin(a) * 0.8, vy: 1.6 + heat * 1.4, life: 0.5 + Math.random() * 0.4, size: 0.2 + heat * 0.22, endSize: 0.02, color: RAGE, endColor: RAGE_END, alpha: 0.6 });
    }
    fx.flash(t.x, y + 2.6, t.z, RAGE, 26 * heat, 0.1, 9, t.id);
  },
};

const AMBER = new THREE.Color(4.2, 1.9, 0.35);
const AMBER_END = new THREE.Color(1.4, 0.3, 0.02);
const RAGE = new THREE.Color(4.5, 0.5, 0.18);
const RAGE_END = new THREE.Color(1.1, 0.03, 0.02);
const ICE_CORE: [number, number, number] = [0.03, 0.26, 0.6];
const ICE_EDGE: [number, number, number] = [0.45, 1.5, 2.4];
/** by form */
const HUES = [COLORS.spark, COLORS.spark, AMBER, RAGE, RAGE, COLORS.ice, COLORS.ice];
const ENDS = [AMBER_END, AMBER_END, AMBER_END, RAGE_END, RAGE_END, COLORS.iceEnd, COLORS.iceEnd];
const RIBBONS: Ribbon[] = [
  { color: COLORS.spark, width: 0.24, life: 0.2, strength: 0.6 },
  { color: COLORS.spark, width: 0.2, life: 0.16, strength: 0.7, tips: 0.72 }, { color: AMBER, width: 0.34, life: 0.2, tips: 0.95 },
  { color: RAGE, width: 0.28, life: 0.24, strength: 0.7 }, { color: RAGE, width: 0.46, life: 0.32 },
  { color: COLORS.ice, width: 0.3, life: 0.28, strength: 0.7 }, { color: COLORS.ice, width: 0.5, life: 0.4 },
];
/** the form of the tower that threw it, even if the tower has been improved since */
const formOf = (p: Projectile): number => FORMS.findIndex(([s]) => s.name === p.stats.name);

/** A streak of light behind a turning blade; it gets thinner towards its end. */
function sweep(r: number, width: number, start: number, angle: number, color: number): Shape {
  const geometry = new THREE.TorusGeometry(r, width, 4, 16, angle);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = (Math.atan2(p.getY(i), p.getX(i)) + 2 * Math.PI) % (2 * Math.PI);
    const k = 1 - Math.min(1, a / angle);
    p.setXYZ(i, Math.cos(a) * r + (p.getX(i) - Math.cos(a) * r) * k, Math.sin(a) * r + (p.getY(i) - Math.sin(a) * r) * k, p.getZ(i) * k * 0.4);
  }
  return { geometry: geometry.rotateX(Math.PI / 2).rotateY(start), color, rough: 1, glow: 3 };
}

export const thrownAxe: ShotLook = {
  /** one child for each form of the tower; dress() shows the right one */
  model(w: Workshop) {
    const g = new THREE.Group();
    // end over end, but leaning over so that the blade is seen from above
    const upright = (a: () => Shape[], middle: number, s: number): THREE.Object3D => {
      const m = w.solid(...a().map((p) => ({ ...p, geometry: p.geometry.translate(0, -middle, 0).scale(s, s, s).rotateY(Math.PI / 2) })));
      m.rotation.order = 'ZYX';
      m.rotation.z = 0.85;
      return m;
    };
    const flat = (a: () => Shape[], middle: number, s: number): Shape[] => a().map((p) => ({ ...p, geometry: p.geometry.translate(0, -middle, 0).scale(s, s, s).rotateX(Math.PI / 2) }));
    const frost = upright(AXES.rimelord, 0.75, 1.2);
    for (const [x, y] of [[0.42, 0.62], [-0.38, 0.5]]) frost.add(shadowless(w.crystal(new THREE.OctahedronGeometry(0.16).scale(1, 2, 1).translate(0, y, x), ICE_CORE, ICE_EDGE)));
    g.add(
      upright(AXES.axeman, 0.55, 1.7),
      w.solid(...flat(AXES.reaver, 0.9, 1.15), ...[0, Math.PI].map((a) => sweep(0.74, 0.07, 0.25 + a, 1.6, 0xffe2b0))),
      w.solid(...flat(AXES.runecaster, 1.1, 1), sweep(0.95, 0.12, 0.25, 2.1, 0xffb848), sweep(0.95, 0.12, 0.25 + Math.PI, 2.1, 0xffb848)),
      upright(AXES.raider, 0.7, 1.35), upright(AXES.berserker, 0.6, 1.7), upright(AXES.icebreaker, 0.7, 1.35), frost,
    );
    return g;
  },
  dress(mesh, p) { const f = formOf(p); mesh.children.forEach((c, i) => { c.visible = i === f; }); },
  pose(mesh, p) {
    const i = formOf(p);
    // the flat ones spin as a whole, so that the ribbons hang on the ends of their blades
    if (p.stats.returns) { mesh.children[i].rotation.y = Math.PI / 2; mesh.rotation.set(0, p.t * 17, 0); }
    else mesh.children[i].rotation.x = p.t * (i === FURY ? 26 : 19);
  },
  endY: 1, rate: 90,
  trail({ fx }, x, y, z, p) {
    const i = formOf(p);
    if (i === RUNIC) {
      const a = Math.random() * 6.283;
      fx.glow.spawn({ x: x + Math.cos(a) * 0.9, y, z: z + Math.sin(a) * 0.9, vy: 0.5, life: 0.45, size: 0.2, endSize: 0.03, color: AMBER, endColor: AMBER_END, alpha: 0.4 });
      fx.flash(x, y + 0.8, z, AMBER, 16, 0.1, 8, p.id);
    } else if (p.stats.slow) { // cold air that sinks behind it; the great axe freezes the ground it flies over
      const big = i === FROST;
      if (!big && Math.random() < 0.5) return;
      fx.glow.spawn({ x: x + (Math.random() - 0.5) * 0.7, y, z: z + (Math.random() - 0.5) * 0.7, vy: -0.8, life: 0.5, size: big ? 0.34 : 0.2, endSize: 0.03, color: COLORS.ice, endColor: COLORS.iceEnd, alpha: 0.4 });
      if (!big) return;
      fx.flash(x, y + 0.8, z, COLORS.ice, 14, 0.1, 8, p.id);
      if (Math.random() < 0.09) fx.mark('frost', x, z, 1.1, COLORS.ice, { life: 0.9, last: 1.4, end: COLORS.iceEnd, lines: 0.28, body: 0.03, soot: 0.1, grow: 0.15, minor: true });
    } else fx.glow.spawn({ x, y, z, life: 0.24, size: i === FURY ? 0.44 : 0.28, endSize: 0.03, color: HUES[i], endColor: i === FURY || i === WILD ? RAGE_END : COLORS.spark, alpha: i === FURY ? 0.35 : i === WILD ? 0.22 : 0.16 });
  },
  ribbon: (p) => RIBBONS[formOf(p)],
  fire(show, _v, p, m) {
    show.play('axe', m.x);
    const i = formOf(p);
    const way = Math.atan2(p.tz - m.z, p.tx - m.x);
    show.fx.slash(m.x, m.y, m.z, way - 1.3, 2.6, i === RUNIC || i === FROST ? 1.5 : 1.1, HUES[i], { width: 0.3, life: 0.2, tilt: 0.5 });
  },
  strike(show, p, _e, at) {
    show.play('axehit', at.x);
    const { fx } = show;
    const i = formOf(p);
    const strong = i === RUNIC || i === FURY || i === FROST;
    const s = p.back ? -1 : 1;
    const [dx, dz] = [s * (p.x - p.x0), s * (p.z - p.z0)];
    const way = Math.atan2(dz, dx);
    const side = Math.random() < 0.5 ? 1 : -1;
    if (p.stats.returns) fx.slash(at.x, at.y, at.z, way + p.t * 17, 4.4, strong ? 1.35 : 1.05, HUES[i], { width: strong ? 0.42 : 0.26, life: strong ? 0.26 : 0.2, tilt: 0.15 });
    else fx.slash(at.x - Math.cos(way) * 0.35, at.y, at.z - Math.sin(way) * 0.35, way - side * 1.5, side * 3, strong ? 1.35 : 1.1, HUES[i], { width: strong ? 0.55 : 0.38, life: 0.24, tilt: side * 0.7 });
    fx.spray(at.x, at.y, at.z, dx, 1.5, dz, strong ? 14 : 9, strong ? 10 : 8, 0.5, HUES[i], { size: i === RUNIC ? 0.18 : 0.14, life: 0.36, end: ENDS[i], bounce: true });
    if (i === FURY) { fx.flames(at.x, at.y - 0.3, at.z, 3, 0.5, 0.5, RAGE, RAGE_END, { life: 0.34, up: 1.8, alpha: 0.5 }); fx.flash(at.x, at.y + 0.5, at.z, RAGE, 26, 0.16, 7); }
    if (!p.stats.slow) return;
    // ice closes around his feet
    fx.mark('frost', at.x, at.z, strong ? 1.25 : 0.85, COLORS.ice, { life: strong ? 1 : 0.6, last: 1.5, end: COLORS.iceEnd, lines: strong ? 0.42 : 0.3, body: 0.04, soot: 0.12, grow: 0.12, minor: true });
    fx.spikes(at.x, at.z, strong ? 0.75 : 0.5, strong ? 5 : 3, strong ? 1.0 : 0.6, COLORS.ice, strong ? 0.8 : 0.5);
    if (strong) { show.play('ice', at.x, 0.7); fx.flash(at.x, at.y + 0.5, at.z, COLORS.ice, 28, 0.18, 7); }
  },
};
