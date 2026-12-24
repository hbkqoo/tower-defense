import * as THREE from 'three/webgpu';
import type { Projectile } from '../../sim/game';
import type { Shape } from '../characters';
import { COLORS } from '../fx';
import { AXES, CREW, type CrewId } from '../looks/crew';
import { BRASS, CLOTH, IRON, TIMBER, around, box, moved, placed, rod, type V3 } from '../shapes';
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
const STONE = 0x85828a;
const RUNE = 0xffa030;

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

/** how long he holds out his arm after the throw; the rune axe comes back to it */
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
    const look: CrewId = branch === 'b' ? 'berserker' : branch === 'a' ? 'runecaster' : level === 2 ? 'reaver' : 'axeman';
    const seat: Seat = {
      look, x: 0, y: 0, z: 0, idle: '2H_Melee_Idle', fire: 'Throw@0.62-1.37', fireTime: 0.5,
      then: [[WIND_UP, level === 1 ? 1.05 : branch === 'b' ? 0.8 : 0.95]],
    };
    const r = branch ? 1.55 : level === 1 ? 1.28 : 1.42;
    const y = floor;
    if (branch === 'a') {
      Object.assign(seat, { fire: 'Throw@0.62-0.95', fireTime: WAIT, then: [['Throw@0.86-0.95', 0.98], ['Throw@0.28-0.58', 0.4]] });
      root.add(w.solid(
        ...palisade(24, r, y, 0.12, 0.12, LOG, CUT),
        ...around(6, (i) => moved(runestone(1.15, 0.62, i), [0, y - 0.5, r + 0.24], [0.12, 0, 0])),
        ...around(6, (i) => moved(shield(0.42, i % 2 ? 0x2e3a5c : CREAM, i % 2 ? CREAM : 0x2e3a5c), [0, y - 0.28, r + 0.3], [-0.12, 0, 0]), Math.PI / 6),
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
      const big = level === 2;
      root.add(w.solid(
        ...palisade(big ? 22 : 20, r, y, big ? 0.26 : 0.2, 0.1, LOG, CUT),
        ...around(big ? 6 : 4, (i) => moved(shield(big ? 0.5 : 0.44, i % 2 ? CREAM : RUST, i % 2 ? CHARCOAL : CREAM), [0, y - 0.18, r + 0.34], [-0.12, 0, 0]), big ? Math.PI / 6 : Math.PI / 4),
        ...around(big ? 3 : 2, () => moved(pelt(0x7a5638, 0xc49a68), [0, y + (big ? 0.42 : 0.36), r + 0.22], [-0.1, 0, 0])),
        ...(big ? around(3, () => [rod([0, y - 0.5, r + 0.1], [0, y - 0.25, r + 0.62], 0.13, 0.12, BONE, { rough: 0.5, glow: 0.18 }), rod([0, y - 0.25, r + 0.62], [0, y + 0.2, r + 0.86], 0.12, 0.08, BONE, { rough: 0.5, glow: 0.18 }), rod([0, y + 0.2, r + 0.86], [0, y + 0.66, r + 0.72], 0.08, 0.01, BONE, { rough: 0.5, glow: 0.18 })], Math.PI / 3) : []),
      ));
      turret.add(w.solid(
        ...moved(stump(big ? [AXES.reaver, AXES.axeman] : [AXES.axeman]), big ? [0.72, 0, -0.86] : [0.62, 0, -0.78]),
        ...(big ? [rod([-0.85, 0, -0.8], [-1.05, 2.7, -1.0], 0.09, 0.07, LOG_DARK), ...moved(skull(1.35, 1.3), [-1.06, 2.85, -1.0]), rod([-1.0, 2.2, -0.96], [-1.02, 2.38, -0.98], 0.11, 0.11, RUST, CLOTH)] : []),
      ));
    }
    const hand = new THREE.Vector3(-0.6, 1.36, 0.5).multiplyScalar(CREW[look].scale);
    return { root, parts: { turret }, spin: [], muzzles: [hand.setY(hand.y + floor)], crew: [seat] };
  },
  live(show, v, dt) {
    const { tower: t } = v;
    const [c] = v.crew;
    const away = c.step === 1 || (t.branch === 'a' && c.step === 2);
    if (t.branch === 'a' && !away && !c.rig.parts.axe.visible) { const m = v.muzzle(); show.fx.burst(m.x, m.y, m.z, 14, 4, AMBER, { size: 0.16, life: 0.35 }); }
    c.rig.parts.axe.visible = !away;
    if (t.branch !== 'b') return;
    c.rig.fx.z = t.rage * 0.55;
    if (t.rage < 0.05 || !dt) return;
    const { fx } = show;
    const y = v.root.position.y + v.parts.turret.position.y;
    if (Math.random() < dt * t.rage * 34) {
      const a = Math.random() * 6.283;
      fx.glow.spawn({ x: t.x + Math.cos(a) * 0.8, y: y + 0.4 + Math.random() * 1.6, z: t.z + Math.sin(a) * 0.8, vy: 1.6 + t.rage * 1.4, life: 0.5 + Math.random() * 0.4, size: 0.2 + t.rage * 0.22, endSize: 0.02, color: RAGE, endColor: RAGE_END, alpha: 0.6 });
    }
    fx.flash(t.x, y + 2.6, t.z, RAGE, 26 * t.rage, 0.1, 9, t.id);
  },
};

const AMBER = new THREE.Color(4.2, 1.9, 0.35);
const AMBER_END = new THREE.Color(1.4, 0.3, 0.02);
const RAGE = new THREE.Color(4.5, 0.5, 0.18);
const RAGE_END = new THREE.Color(1.1, 0.03, 0.02);
const HUES = [COLORS.spark, COLORS.spark, AMBER, RAGE];
const RIBBONS: Ribbon[] = [
  { color: COLORS.spark, width: 0.24, life: 0.2, strength: 0.6 }, { color: COLORS.spark, width: 0.36, life: 0.26, strength: 0.8 },
  { color: AMBER, width: 0.34, life: 0.2, tips: 0.95 }, { color: RAGE, width: 0.46, life: 0.32 },
];
const stageOf = (p: Projectile): number => (p.stats.returns ? 2 : p.stats.frenzy ? 3 : p.tower.level === 2 ? 1 : 0);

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
  /** one child for each stage of the tower; dress() shows the right one */
  model(w: Workshop) {
    const g = new THREE.Group();
    const upright = (shapes: Shape[], middle: number, s: number) => shapes.map((p) => ({ ...p, geometry: p.geometry.translate(0, -middle, 0).scale(s, s, s).rotateY(Math.PI / 2) }));
    const flat = AXES.runecaster().map((p) => ({ ...p, geometry: p.geometry.translate(0, -1.1, 0).rotateX(Math.PI / 2) }));
    g.add(
      w.solid(...upright(AXES.axeman(), 0.55, 1.7)), w.solid(...upright(AXES.reaver(), 0.75, 1.6)),
      w.solid(...flat, sweep(0.95, 0.12, 0.25, 2.1, 0xffb848), sweep(0.95, 0.12, 0.25 + Math.PI, 2.1, 0xffb848)),
      w.solid(...upright(AXES.berserker(), 0.6, 1.7)),
    );
    // end over end, but leaning over so that the blade is seen from above
    g.children.forEach((c, i) => { if (i !== 2) { c.rotation.order = 'ZYX'; c.rotation.z = 0.85; } });
    return g;
  },
  dress(mesh, p) { mesh.children.forEach((c, i) => { c.visible = i === stageOf(p); }); },
  pose(mesh, p) {
    const i = stageOf(p);
    // the flat one spins as a whole, so that the ribbons hang on the ends of its blades
    if (i === 2) { mesh.children[2].rotation.y = Math.PI / 2; mesh.rotation.set(0, p.t * 17, 0); }
    else mesh.children[i].rotation.x = p.t * (i === 3 ? 26 : 19);
  },
  endY: 1, rate: 90,
  trail({ fx }, x, y, z, p) {
    const i = stageOf(p);
    if (i === 2) {
      const a = Math.random() * 6.283;
      fx.glow.spawn({ x: x + Math.cos(a) * 0.9, y, z: z + Math.sin(a) * 0.9, vy: 0.5, life: 0.45, size: 0.2, endSize: 0.03, color: AMBER, endColor: AMBER_END, alpha: 0.4 });
      fx.flash(x, y + 0.8, z, AMBER, 16, 0.1, 8, p.id);
    } else fx.glow.spawn({ x, y, z, life: 0.24, size: i === 3 ? 0.44 : 0.28, endSize: 0.03, color: i === 3 ? RAGE : COLORS.spark, endColor: i === 3 ? RAGE_END : COLORS.spark, alpha: i === 3 ? 0.35 : 0.16 });
  },
  ribbon: (p) => RIBBONS[stageOf(p)],
  fire(show, _v, p, m) {
    show.play('axe', m.x);
    const i = stageOf(p);
    const way = Math.atan2(p.tz - m.z, p.tx - m.x);
    show.fx.slash(m.x, m.y, m.z, way - 1.3, 2.6, i === 2 ? 1.5 : 1.1, HUES[i], { width: 0.3, life: 0.2, tilt: 0.5 });
  },
  strike(show, p, _e, at) {
    show.play('axehit', at.x);
    const { fx } = show;
    const i = stageOf(p);
    const s = p.back ? -1 : 1;
    const [dx, dz] = [s * (p.x - p.x0), s * (p.z - p.z0)];
    const way = Math.atan2(dz, dx);
    const side = Math.random() < 0.5 ? 1 : -1;
    if (i === 2) fx.slash(at.x, at.y, at.z, way + p.t * 17, 4.4, 1.35, AMBER, { width: 0.42, life: 0.26, tilt: 0.15 });
    else fx.slash(at.x - Math.cos(way) * 0.35, at.y, at.z - Math.sin(way) * 0.35, way - side * 1.5, side * 3, i ? 1.35 : 1.1, HUES[i], { width: i === 3 ? 0.55 : 0.38, life: 0.24, tilt: side * 0.7 });
    fx.spray(at.x, at.y, at.z, dx, 1.5, dz, i ? 14 : 9, i ? 10 : 8, 0.5, HUES[i], { size: i === 2 ? 0.18 : 0.14, life: 0.36, end: i === 3 ? RAGE_END : AMBER_END, bounce: true });
    if (i === 3) { fx.flames(at.x, at.y - 0.3, at.z, 3, 0.5, 0.5, RAGE, RAGE_END, { life: 0.34, up: 1.8, alpha: 0.5 }); fx.flash(at.x, at.y + 0.5, at.z, RAGE, 26, 0.16, 7); }
    else if (i === 1) fx.flash(at.x, at.y + 0.5, at.z, COLORS.spark, 16, 0.12, 6);
  },
};
