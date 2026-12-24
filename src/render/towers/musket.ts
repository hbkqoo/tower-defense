import * as THREE from 'three/webgpu';
import type { Shape } from '../characters';
import { CREW, GOLD, ROYAL, STANCE, WHITE, muzzleOf, type CrewId } from '../looks/crew';
import { BRASS, IRON, TIMBER, around, box, drape, flag, moved, rod } from '../shapes';
import type { Seat, ShotLook, TowerLook } from './look';
import { blast, dirt, keg } from './powder';
import type { Workshop } from './workshop';

const PLANK = 0x8a5630;
const PLANK_DARK = 0x5e3a20;
const FOREST = 0x23703a;
/** the tower's walls look into these directions */
const WALL = Math.PI / 6;
/** seconds between the shots of a volley; the sound is made for it */
const VOLLEY = [0, 0.075, 0.14];

/** A hexagonal wooden fighting deck around the tower top. r = distance of its walls from the middle; its floor is at y. */
function deck(r: number, y: number, wall: number, cloth: (i: number) => Shape[]): Shape[] {
  const w = r * 1.155;
  return [
    { geometry: new THREE.CylinderGeometry(r * 1.155 + 0.06, r * 1.155 - 0.08, 0.16, 6).translate(0, y - 0.08, 0), color: 0xa06c44, ...TIMBER },
    ...around(6, (i) => [
      ...[-0.36, -0.12, 0.12, 0.36].map((x, k) => box([w * 0.225, wall + ((i + k) % 3) * 0.07, 0.09], [x * w, y + wall / 2, r], (i + k) % 2 ? PLANK : 0x7c4b29)),
      box([w * 1.04, 0.1, 0.16], [0, y + wall * 0.8, r + 0.03], PLANK_DARK),
      rod([0, y - 0.95, 0.92], [0, y - 0.1, r - 0.03], 0.08, 0.08, PLANK_DARK),
      ...moved(cloth(i), [0, y + wall * 0.82, r + 0.14]),
    ], WALL),
    ...around(6, () => rod([0, y - 0.2, w], [0, y + wall + 0.22, w], 0.1, 0.09, PLANK_DARK)),
  ];
}
/** The colours of the troop; carried on the turret, so that no barrel ever swings through the pole, which leans out past the brims of the hats. */
const colours = (x: number, z: number, h: number, cloth: Shape[]): Shape[] => [
  rod([x, 0, z], [x * 1.7, h, z * 1.7], 0.055, 0.045, PLANK_DARK), { geometry: new THREE.OctahedronGeometry(0.13).scale(0.8, 1.7, 0.8).translate(x * 1.72, h + 0.16, z * 1.72), color: GOLD, ...BRASS, glow: 0.5 },
  ...moved(cloth, [x * 1.62, h - 0.45, z * 1.62], [0, Math.PI * 0.62, 0]),
];

export const musket: TowerLook = {
  accent: 0x2f5fe0,
  kick: 0.1, settle: 6,
  assemble(w, level, branch) {
    const { root, top } = w.base(level);
    const turret = new THREE.Group();
    root.add(turret);
    let floor = top + 0.5;
    const seat = (look: CrewId, x = 0, z = 0, delay = 0): Seat => ({
      look, x, y: 0, z, yaw: STANCE, delay, idle: '2H_Ranged_Aiming@0.3-1.6', fire: '2H_Ranged_Shoot@0.27-0.66', fireTime: 0.34, then: [['2H_Ranged_Reload', look === 'marksman' ? 1.5 : 0.95]],
    });
    let crew: Seat[];
    if (branch === 'a') {
      floor = top + 1.95;
      crew = [seat('marksman')];
      const hoop = (r: number, y: number): Shape => ({ geometry: new THREE.TorusGeometry(r, 0.055, 4, 8).rotateX(Math.PI / 2).translate(0, y, 0), color: 0x8a92a0, ...IRON });
      root.add(w.solid(
        ...around(4, () => [
          rod([0, top - 0.1, 1.0], [0, floor, 0.78], 0.11, 0.1, PLANK_DARK),
          rod([-0.62, top + 0.25, 0.68], [0.52, floor - 0.25, 0.58], 0.065, 0.065, PLANK), rod([0.62, top + 0.25, 0.68], [-0.52, floor - 0.25, 0.58], 0.065, 0.065, PLANK),
        ], Math.PI / 4),
        { geometry: new THREE.CylinderGeometry(1.12, 0.86, 0.2, 8).translate(0, floor - 0.1, 0), color: PLANK, ...TIMBER },
        ...around(8, (i) => [box([0.44, 0.62, 0.08], [0, floor + 0.26, 1.1], i % 2 ? PLANK : 0x7c4b29, TIMBER, [0.24, 0, 0]), ...(i % 2 ? [] : moved(drape(0.62, 0.95, FOREST, GOLD), [0, floor + 0.5, 1.27]))]),
        hoop(1.1, floor + 0.08), hoop(1.25, floor + 0.5),
        ...[0, 1, 2, 3, 4].map((i) => box([0.46, 0.06, 0.08], [0, top + 0.1 + i * 0.36, 1.12 - i * 0.035], PLANK)), ...[-0.24, 0.24].map((x) => rod([x, top - 0.1, 1.14], [x, floor, 0.95], 0.04, 0.04, PLANK_DARK)),
        ...keg([0.62, top, -0.5], 1.1), ...keg([-0.7, top, -0.35], 0.9),
      ));
      turret.add(w.solid(...colours(0.86, -0.42, 3.4, flag(1.5, 0.6, FOREST, GOLD))));
    } else if (branch === 'b') {
      crew = [seat('liner', 1.08, -0.2, VOLLEY[0]), seat('liner', 0, 0.3, VOLLEY[1]), seat('liner', -1.08, -0.2, VOLLEY[2])];
      root.add(w.solid(...deck(1.78, floor, 0.5, (i) => drape(1.45, 1.05, i % 2 ? ROYAL : WHITE, i % 2 ? WHITE : ROYAL)), ...keg([1.2, floor, -0.9], 0.95), ...keg([-1.2, floor, 0.9], 0.95)));
      turret.add(w.solid(...colours(0.1, -1.15, 3.7, flag(1.9, 1.15, ROYAL, WHITE))));
    } else {
      crew = [seat(level === 1 ? 'musketeer' : 'veteran')];
      const r = level === 1 ? 1.3 : 1.5;
      root.add(w.solid(
        ...deck(r, floor, level === 1 ? 0.46 : 0.54, (i) => (level === 2 ? drape(r * 0.86, 1.05, i % 2 ? ROYAL : WHITE, i % 2 ? WHITE : ROYAL) : i % 2 ? drape(0.8, 0.85, ROYAL, WHITE) : [])),
        ...keg([0.75, floor, -0.62]), ...(level === 2 ? [...keg([-0.95, floor, -0.55]), ...keg([-0.6, floor, -0.95], 0.85)] : []),
      ));
      turret.add(w.solid(...colours(level === 1 ? 0.85 : 1.08, level === 1 ? -0.72 : -0.92, level === 1 ? 3 : 3.5, flag(level === 1 ? 1.15 : 1.5, level === 1 ? 0.72 : 0.9, ROYAL, WHITE))));
    }
    turret.position.y = floor;
    return { root, parts: { turret }, spin: [], muzzles: crew.map((c) => muzzleOf(c.look).add(new THREE.Vector3(c.x, floor, c.z))), crew };
  },
  live(_show, v) {
    // the kick of the butt: everybody is thrown back by his own shot
    for (const c of v.crew) {
      const k = c.step === 1 ? (c.firing / c.seat.fireTime!) ** 2 : 0;
      c.rig.root.position.z = c.seat.z - k * 0.16 * CREW[c.seat.look].scale;
      c.rig.root.rotation.x = -k * 0.2;
    }
  },
};

/** A bullet is too fast to be seen: what one sees is the line it draws. */
const streak = (length: number, r: number) => (w: Workshop): THREE.Object3D => w.solid(rod([0, 0, -length], [0, 0, 0], 0.004, r, 0xffd9a0, { glow: 6 }, 5), rod([0, 0, 0], [0, 0, 0.25], r * 1.7, 0.01, 0xfff0d0, { glow: 7 }, 5));
const LINE = new THREE.Color(3.4, 2.5, 1.5);
const LINE_END = new THREE.Color(1.6, 0.35, 0.04);
/** the marksman's silver bullet: green, like his cloak */
const HUNT = new THREE.Color(1.1, 3.6, 1.5);
const HUNT_END = new THREE.Color(0.05, 0.7, 0.2);
const HAZE = new THREE.Color(0.3, 0.31, 0.32);
/** smoke that hangs where the bullet went, long after it */
const haze: ShotLook['trail'] = ({ fx }, x, y, z) => fx.smoke.spawn({ x, y, z, vx: 0.35, vy: 0.25, life: 0.7, size: 0.1, endSize: 0.45, color: HAZE, alpha: 0.16 });
const fire = (size: number, sound: 'musket' | 'marksman'): ShotLook['fire'] => (show, v, p, m) => {
  if (!p.slot) show.play(v.tower.stats.volley ? 'volley' : sound, m.x);
  blast(show, m, { x: p.tx, z: p.tz }, size, v.tower.stats.volley ? 7 : 10);
  if (!p.slot) show.fx.flash(m.x, m.y, m.z, LINE, 45, 0.12, 9);
  if (sound === 'marksman') show.fx.shock(m.x, m.y, m.z, 1.8, 0.25, 0.4);
};
/** On through the enemy: sparks fly out behind him, on the line of the shot. */
const land: ShotLook['land'] = (show, p, x, z) => {
  const { fx } = show;
  const [dx, dz] = [p.tx - p.x0, p.tz - p.z0];
  if (p.miss) {
    dirt(show, x, z, 0.75, 8);
    fx.mark('gouge', x, z, 0.9, LINE, { life: 0.4, last: 1.6, end: LINE_END, lines: 0.4, soot: 0.6, turn: Math.atan2(dz, dx), grow: 0.05 });
    return;
  }
  fx.spray(x, 1.15, z, dx, 1.2, dz, 14, 11, 0.4, LINE, { size: 0.14, life: 0.34, end: LINE_END, bounce: true });
  fx.glow.spawn({ x, y: 1.15, z, life: 0.09, size: 1.1, endSize: 0.3, color: LINE, endColor: LINE_END, alpha: 0.6 });
};
const landMarksman: ShotLook['land'] = (show, p, x, z) => {
  const { fx } = show;
  const [dx, dz] = [p.tx - p.x0, p.tz - p.z0];
  const turn = Math.atan2(dz, dx);
  fx.spray(x, 1.3, z, dx, 1.5, dz, 30, 15, 0.3, HUNT, { size: 0.17, life: 0.45, end: HUNT_END, bounce: true });
  fx.spray(x, 1.3, z, -dx, 2, -dz, 9, 6, 0.8, LINE, { size: 0.13, life: 0.35, bounce: true });
  fx.glow.spawn({ x, y: 1.3, z, life: 0.12, size: 2, endSize: 0.5, color: HUNT, endColor: HUNT_END, alpha: 0.6 });
  fx.mark('gouge', x + Math.cos(turn) * 0.8, z + Math.sin(turn) * 0.8, 1.7, HUNT, { life: 0.7, last: 2.4, end: HUNT_END, lines: 0.6, soot: 0.6, turn, grow: 0.06 });
  fx.ring(x, z, 0.2, 1.6, 0.24, HUNT, 0.4);
  fx.shock(x, 1.2, z, 2.2, 0.28, 0.45);
  fx.flash(x, 1.8, z, HUNT, 55, 0.22, 8);
};
export const bullet: ShotLook = {
  model: streak(3.2, 0.045), endY: 1, rate: 60, trail: haze, ribbon: { color: LINE, width: 0.09, life: 0.2 }, land,
  delay: (p) => (p.stats.volley ? VOLLEY[p.slot] : 0), fire: fire(0.85, 'musket'),
};
export const marksman: ShotLook = { model: streak(5.5, 0.07), endY: 1, rate: 130, trail: haze, ribbon: { color: HUNT, width: 0.2, life: 0.42 }, land: landMarksman, fire: fire(1, 'marksman') };
