import * as THREE from 'three/webgpu';
import type { Projectile } from '../../sim/game';
import type { Shape } from '../characters';
import type { Fx } from '../fx';
import { CREW, GOLD, ROYAL, STANCE, VOLT, WHITE, muzzleOf, type CrewId } from '../looks/crew';
import { BRASS, IRON, TIMBER, around, box, drape, flag, moved, rod, type V3 } from '../shapes';
import { shadowless } from './forms';
import type { Seat, ShotLook, TowerLook } from './look';
import { blast, keg } from './powder';
import type { Workshop } from './workshop';

const PLANK = 0x8a5630;
const PLANK_DARK = 0x5e3a20;
const FOREST = 0x23703a;
const COAL = 0x2b2d42;
const COPPER = 0xb87834;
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

/** Where the lightning sits on its masts, seen from the turret. They stand behind the gunner, clear of his barrel. */
const ORBS: Record<number, V3[]> = { 2: [[-1.25, 2.75, -1.05]], 3: [[1.5, 3.25, -1.0], [-1.5, 3.25, -1.0]] };
/** A mast wound with copper, up to its orb. */
const mast = ([x, h, z]: V3, r: number): Shape[] => {
  const at = (k: number): V3 => [x * (0.62 + 0.38 * k), h * k, z * (0.62 + 0.38 * k)];
  return [
    rod(at(0), at(0.9), 0.08, 0.06, PLANK_DARK),
    ...[0.52, 0.6, 0.68, 0.76].map((k, i) => rod(at(k), at(k + 0.035), r * (1.15 - i * 0.12), r * (1.15 - i * 0.12), COPPER, BRASS, 10)),
    rod(at(0.84), at(0.93), r * 0.4, r * 0.85, GOLD, BRASS, 8),
  ];
};

export const musket: TowerLook = {
  accent: 0x2f5fe0,
  kick: 0.1, settle: 6,
  assemble(w, level, branch) {
    const { root, top } = w.base(level);
    const turret = new THREE.Group();
    root.add(turret);
    let floor = top + 0.5;
    const seat = (look: CrewId, x = 0, z = 0, delay = 0): Seat => ({
      look, x, y: 0, z, yaw: STANCE, delay, idle: '2H_Ranged_Aiming@0.3-1.6', fire: '2H_Ranged_Shoot@0.27-0.66', fireTime: 0.34, then: [['2H_Ranged_Reload', look === 'marksman' ? 2 : 1.6]],
    });
    let crew: Seat[];
    if (branch === 'a' && level === 2) {
      // a lookout of beams with an open rail
      floor = top + 1.15;
      crew = [seat('ranger')];
      root.add(w.solid(
        ...around(4, () => [rod([0, top - 0.1, 1.1], [0, floor + 0.62, 1.32], 0.1, 0.08, PLANK_DARK), rod([-0.66, top + 0.2, 0.78], [0.72, floor - 0.12, 0.84], 0.06, 0.06, PLANK)], Math.PI / 4),
        { geometry: new THREE.CylinderGeometry(1.5, 1.4, 0.14, 4).rotateY(Math.PI / 4).translate(0, floor - 0.07, 0), color: 0xa06c44, ...TIMBER },
        ...around(4, () => [0.28, 0.54].map((y) => box([1.86, 0.08, 0.07], [0, floor + y, 0.92], PLANK))),
        ...moved(drape(0.8, 0.7, FOREST), [0, floor + 0.5, 0.99]),
        ...keg([0.55, top, -0.5]),
      ));
      turret.add(w.solid(...colours(0.7, -0.5, 2.7, flag(1.05, 0.42, FOREST))));
    } else if (branch === 'a') {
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
      const three = level === 3;
      crew = three ? [seat('liner', 1.08, -0.2, VOLLEY[0]), seat('liner', 0, 0.3, VOLLEY[1]), seat('liner', -1.08, -0.2, VOLLEY[2])] : [seat('liner', 0.62, 0, VOLLEY[0]), seat('liner', -0.62, 0, VOLLEY[1])];
      const r = three ? 1.78 : 1.42;
      root.add(w.solid(
        ...deck(r, floor, 0.5, (i) => (three ? drape(1.45, 1.05, i % 2 ? ROYAL : WHITE, i % 2 ? WHITE : ROYAL) : i % 2 ? drape(1.0, 0.85, WHITE, ROYAL) : [])),
        ...keg([r - 0.58, floor, -0.9], 0.95), ...(three ? keg([-1.2, floor, 0.9], 0.95) : []),
      ));
      turret.add(w.solid(...(three ? colours(0.1, -1.15, 3.7, flag(1.9, 1.15, ROYAL, WHITE)) : colours(0.08, -0.95, 3.3, flag(1.35, 0.8, ROYAL, WHITE)))));
    } else if (branch === 'c') {
      // lightning in bottles: black cloth, copper around the deck, and masts that crackle behind the gunner
      const strong = level === 3;
      crew = [seat(strong ? 'thunderer' : 'grenadier')];
      const r = strong ? 1.6 : 1.36;
      const w6 = r * 1.155;
      const ring: Shape = { geometry: new THREE.TorusGeometry(w6 + 0.1, 0.075, 5, 6).rotateX(Math.PI / 2).rotateY(Math.PI / 6).translate(0, floor + 0.52, 0), color: COPPER, ...BRASS };
      root.add(w.solid(
        ...deck(r, floor, 0.46, (i) => (strong ? drape(r * 0.84, 1.05, i % 2 ? ROYAL : COAL, VOLT) : i % 2 ? drape(0.84, 0.85, COAL, VOLT) : [])),
        ring, ...(strong ? around(6, () => [rod([0, floor + 0.4, w6 + 0.02], [0, floor + 0.7, w6 + 0.02], 0.13, 0.1, GOLD, BRASS, 8), { geometry: new THREE.IcosahedronGeometry(0.13, 1).translate(0, floor + 0.78, w6 + 0.02), color: VOLT, rough: 0.5, glow: 0.8 }]) : []),
        ...keg([0.8, floor, -0.5]),
      ));
      turret.add(w.solid(
        ...ORBS[level].flatMap((o) => mast(o, strong ? 0.3 : 0.24)),
        ...(strong ? ORBS[3].flatMap(([x, h, z]) => moved(drape(0.5, 1.0, ROYAL, VOLT), [x * 0.86, h * 0.5, z * 0.82 - 0.12], [0.1, Math.PI, 0])) : colours(0.9, -0.76, 3, flag(1.15, 0.72, ROYAL, VOLT))),
      ));
      for (const [x, y, z] of ORBS[level]) turret.add(shadowless(w.energy(new THREE.IcosahedronGeometry(strong ? 0.3 : 0.22, 2).translate(x, y, z), [0.8, 0.36, 0.03], [3.4, 2.4, 0.5])));
    } else {
      crew = [seat('musketeer')];
      root.add(w.solid(...deck(1.3, floor, 0.46, (i) => (i % 2 ? drape(0.8, 0.85, ROYAL, WHITE) : [])), ...keg([0.75, floor, -0.62])));
      turret.add(w.solid(...colours(0.85, -0.72, 3, flag(1.15, 0.72, ROYAL, WHITE))));
    }
    turret.position.y = floor;
    return { root, parts: { turret }, spin: [], muzzles: crew.map((c) => muzzleOf(c.look).add(new THREE.Vector3(c.x, floor, c.z))), crew };
  },
  live({ fx }, v, dt) {
    // the kick of the butt: everybody is thrown back by his own shot
    for (const c of v.crew) {
      const k = c.step === 1 ? (c.firing / c.seat.fireTime!) ** 2 : 0;
      c.rig.root.position.z = c.seat.z - k * 0.16 * CREW[c.seat.look].scale;
      c.rig.root.rotation.x = -k * 0.2;
    }
    if (!v.tower.stats.stun) return;
    const [a, b] = ORBS[v.tower.level].map((o) => v.parts.turret.localToWorld(new THREE.Vector3(...o)));
    // the masts empty themselves with every shot; between shots a spark jumps now and then
    if (v.recoil > 0.97 && dt) for (const o of [a, b]) if (o) fx.lightning(o, v.muzzle(), 0.045, 0.16, 0.16, BUZZ);
    if (Math.random() >= dt * (b ? 2.2 : 1.1)) return;
    if (b) fx.lightning(a, b, 0.05, 0.16, 0.12, BUZZ);
    else fx.lightning(a, a.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.6, -0.4 - Math.random() * 0.7, (Math.random() - 0.5) * 1.6)), 0.03, 0.12, 0.2, BUZZ);
  },
};

/** A bullet is too fast to be seen: what one sees is the line it draws. */
const streak = (length: number, r: number) => (w: Workshop): THREE.Object3D => w.solid(rod([0, 0, -length], [0, 0, 0], 0.004, r, 0xffd9a0, { glow: 6 }, 5), rod([0, 0, 0], [0, 0, 0.25], r * 1.7, 0.01, 0xfff0d0, { glow: 7 }, 5));
const LINE = new THREE.Color(3.4, 2.5, 1.5);
const LINE_END = new THREE.Color(1.6, 0.35, 0.04);
/** the marksman's silver bullet: green, like his cloak */
const HUNT = new THREE.Color(1.1, 3.6, 1.5);
const HUNT_END = new THREE.Color(0.05, 0.7, 0.2);
/** what stuns */
const BUZZ = new THREE.Color(4.6, 3.5, 0.8);
const BUZZ_END = new THREE.Color(1.3, 0.55, 0.02);
const HAZE = new THREE.Color(0.3, 0.31, 0.32);
/** smoke that hangs where the bullet went, long after it */
const haze: ShotLook['trail'] = ({ fx }, x, y, z) => fx.smoke.spawn({ x, y, z, vx: 0.35, vy: 0.25, life: 0.7, size: 0.1, endSize: 0.45, color: HAZE, alpha: 0.16 });
const fire = (size: number, sound: 'musket' | 'marksman'): ShotLook['fire'] => (show, v, p, m) => {
  if (!p.slot) show.play(v.tower.stats.volley ? 'volley' : sound, m.x);
  blast(show, m, { x: p.tx, z: p.tz }, size, v.tower.stats.volley ? 7 : 10);
  if (!p.slot) show.fx.flash(m.x, m.y, m.z, LINE, 45, 0.12, 9);
  if (sharp(p)) show.fx.shock(m.x, m.y, m.z, 1.8, 0.25, 0.4);
};
/** On through the enemy: sparks fly out behind him, on the line of the shot. */
const land: ShotLook['land'] = (show, p, x, z) => {
  const { fx } = show;
  const [dx, dz] = [p.tx - p.x0, p.tz - p.z0];
  fx.spray(x, 1.15, z, dx, 1.2, dz, 14, 11, 0.4, LINE, { size: 0.14, life: 0.34, end: LINE_END, bounce: true });
  fx.glow.spawn({ x, y: 1.15, z, life: 0.09, size: 1.1, endSize: 0.3, color: LINE, endColor: LINE_END, alpha: 0.6 });
};
/** the marksman, not the one who is still to become one */
const sharp = (p: Projectile): boolean => (p.stats.pierce ?? 0) > 0.5;
const landMarksman: ShotLook['land'] = (show, p, x, z) => {
  const { fx } = show;
  const [dx, dz] = [p.tx - p.x0, p.tz - p.z0];
  const turn = Math.atan2(dz, dx);
  if (!sharp(p)) {
    fx.spray(x, 1.3, z, dx, 1.5, dz, 16, 12, 0.32, HUNT, { size: 0.14, life: 0.38, end: HUNT_END, bounce: true });
    fx.glow.spawn({ x, y: 1.3, z, life: 0.1, size: 1.4, endSize: 0.4, color: HUNT, endColor: HUNT_END, alpha: 0.55 });
    fx.mark('gouge', x + Math.cos(turn) * 0.5, z + Math.sin(turn) * 0.5, 1.1, HUNT, { life: 0.5, last: 1.6, end: HUNT_END, lines: 0.5, soot: 0.45, turn, grow: 0.06, minor: true });
    return;
  }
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
export const marksman: ShotLook = {
  model: streak(5.5, 0.07), dress: (mesh, p) => { mesh.scale.setScalar(sharp(p) ? 1 : 0.7); }, endY: 1, rate: 130, trail: haze, land: landMarksman, fire: fire(1, 'marksman'),
  ribbon: (p) => (sharp(p) ? { color: HUNT, width: 0.2, life: 0.42 } : { color: HUNT, width: 0.12, life: 0.3 }),
};

/** Sparks that crawl over somebody for as long as he cannot move. */
function crackle(fx: Fx, x: number, z: number, seconds: number, r: number): void {
  const near = (): THREE.Vector3 => { const a = Math.random() * 6.283; return new THREE.Vector3(x + Math.cos(a) * r, 0.3 + Math.random() * 1.9, z + Math.sin(a) * r); };
  for (let t = 0.12; t < seconds; t += 0.13) fx.later(t, () => fx.lightning(near(), near(), 0.03, 0.12, 0.2, BUZZ));
}
export const shock: ShotLook = {
  model: (w) => { const g = new THREE.Group(); g.add(w.solid(rod([0, 0, -2.6], [0, 0, 0], 0.005, 0.07, VOLT, { glow: 5 }, 5)), w.energy(new THREE.IcosahedronGeometry(0.2, 1), [1.4, 0.8, 0.1], [5, 4.2, 1.8])); return shadowless(g); },
  dress: (mesh, p) => { mesh.scale.setScalar(p.stats.splash ? 1.4 : 1); },
  endY: 1, rate: 60, trail: haze,
  ribbon: (p) => (p.stats.splash ? { color: BUZZ, width: 0.24, life: 0.34 } : { color: BUZZ, width: 0.13, life: 0.24 }),
  fire(show, v, p, m) {
    fire(p.stats.splash ? 0.95 : 0.8, 'musket')(show, v, p, m);
    show.fx.burst(m.x, m.y, m.z, p.stats.splash ? 14 : 8, 6, BUZZ, { size: 0.14, life: 0.3, end: BUZZ_END, gravity: 3 });
  },
  /** The bullet bursts into lightning that runs along the ground, as far as it stuns. */
  land(show, p, x, z) {
    const { fx } = show;
    const { splash, stun } = p.stats;
    const r = splash ?? 0.9;
    const hit = new THREE.Vector3(x, 1, z);
    const n = splash ? 7 : 3;
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + Math.random() * 0.8; fx.lightning(hit, new THREE.Vector3(x + Math.cos(a) * r * 1.15, 0.2, z + Math.sin(a) * r * 1.15), splash ? 0.06 : 0.05, 0.2 + Math.random() * 0.16, 0.2, BUZZ); }
    fx.burst(x, 1, z, splash ? 30 : 12, splash ? 10 : 7, BUZZ, { size: 0.16, life: 0.42, end: BUZZ_END, gravity: 12, bounce: true });
    fx.glow.spawn({ x, y: 1.1, z, life: 0.11, size: splash ? 1.9 : 1.3, endSize: 0.4, color: BUZZ, endColor: BUZZ_END, alpha: 0.6 });
    fx.mark('burn', x, z, r * 1.15, BUZZ, { life: splash ? 0.8 : 0.45, last: splash ? 2.4 : 1.4, end: BUZZ_END, lines: 0.6, soot: 0.5, grow: 0.07, minor: !splash });
    crackle(fx, x, z, stun!, splash ? 0.75 : 0.55);
    if (!splash) { fx.flash(x, 1.8, z, BUZZ, 30, 0.2, 7); return; }
    show.play('lightning', x, 0.6);
    fx.nova(x, z, 0.3, splash * 1.1, 0.9, 0.34, BUZZ, BUZZ_END, 0.45);
    fx.ring(x, z, 0.3, splash * 1.15, 0.32, BUZZ, 0.6);
    fx.shock(x, 0.8, z, splash * 2.2, 0.4, 0.8);
    fx.flash(x, 2.2, z, BUZZ, 75, 0.3, 11);
    fx.shake = Math.max(fx.shake, 0.16);
  },
};
