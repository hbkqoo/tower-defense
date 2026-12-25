import * as THREE from 'three/webgpu';
import { mx_noise_float, positionWorld, smoothstep, vec3 } from 'three/tsl';
import type { Shape } from '../characters';
import { COLORS } from '../fx';
import { IRON, TIMBER, around, box, moved, rod } from '../shapes';
import type { Show } from '../show';
import { put, turned } from './forms';
import type { Model, ShotLook, TowerLook, TowerView } from './look';
import { dirt } from './powder';
import { S, type Workshop } from './workshop';

const SETTLE = 3.2;
/** How far the arm swings, and where its bowl is then: height above the turret and distance from the axis, in units of the model. */
const SWING = 1.25;
const RELEASE = { y: 2.05, z: -0.5 };
/** from the hinge of the arm to the middle of its bowl */
const BOWL = 1.14;
const BLACK_IRON = 0x4a4550;
const STEEL = 0x77727c;
const OAK = 0x6b4630;
const PLANK = 0xa87a4c;
const STONE = 0xa59c90;
const LAVA: [[number, number, number], [number, number, number]] = [[1.2, 0.08, 0.01], [6, 1.8, 0.25]];
/** The third path throws several stones at once: this far apart lie the bowls. */
const apart = (i: number, n: number): number => (i - (n - 1) / 2) * 0.7;

/** the direction of every other side of the tower */
const side = (i: number): number => Math.PI / 6 + (i * Math.PI * 2) / 3;

/** Path a: a gutter full of lava around the battlements. At level 3 it runs over and falls from its spouts. */
function moat(w: Workshop, root: THREE.Object3D, y: number, full: boolean): void {
  if (!full) { // three fire baskets on brackets
    for (const a of [0, 1, 2].map(side)) {
      const [x, z] = [Math.sin(a) * 1.34, Math.cos(a) * 1.34];
      root.add(
        w.solid({ geometry: put(turned([[0, -0.3], [0.16, -0.26], [0.36, 0.1], [0.4, 0.12], [0.3, 0.02]], 7), x, y + 0.1, z), color: BLACK_IRON, ...IRON }, rod([Math.sin(a) * 1.0, y - 0.55, Math.cos(a) * 1.0], [x, y - 0.15, z], 0.08, 0.07, BLACK_IRON, IRON)),
        w.energy(new THREE.DodecahedronGeometry(0.29).scale(1, 0.75, 1).translate(x, y + 0.16, z), ...LAVA),
      );
    }
    return;
  }
  root.add(
    w.solid(
      { geometry: turned([[1.16, -0.2], [1.5, -0.12], [1.66, 0.14], [1.56, 0.16], [1.48, 0.02]], 6).translate(0, y, 0), color: BLACK_IRON, ...IRON },
      ...around(6, () => [rod([0, y - 0.75, 1.0], [0, y - 0.12, 1.4], 0.1, 0.09, BLACK_IRON, IRON), rod([0, y + 0.02, 1.58], [0, y + 0.42, 1.74], 0.12, 0.09, BLACK_IRON, IRON), rod([0, y + 0.42, 1.74], [0, y + 0.85, 1.6], 0.09, 0.01, BLACK_IRON, IRON)]),
    ),
    w.energy(turned([[1.6, 0.09], [1.14, 0.09]], 6).translate(0, y, 0), ...LAVA),
  );
  for (const [i, l] of [1.5, 0.9, 1.25].entries()) { // from every other side
    const a = side(i);
    root.add(w.energy(put(new THREE.CylinderGeometry(0.17, 0.07, l, 6).scale(1.5, 1, 0.6), Math.sin(a) * 1.44, y + 0.12 - l / 2, Math.cos(a) * 1.44, 0, a), ...LAVA));
  }
}

/** Path b: weights on both sides of the frame, which the heavy stone needs to get off the ground. */
const weights = (k: number): Shape[] => [
  rod([-1.32, 0, 0], [1.32, 0, 0], 0.075, 0.075, STEEL, IRON, 8),
  ...[-1, 1].flatMap((s) => [
    rod([s * 1.28, 0, -0.1], [s * 1.28, 0, 0.6], 0.07, 0.09, OAK), box([0.34 * k, 0.6 * k, 0.6 * k], [s * 1.28, 0, 0.62], BLACK_IRON, IRON),
    ...[-0.17, 0.17].map((z) => box([0.38 * k, 0.64 * k, 0.09], [s * 1.28, 0, 0.62 + z * k], STEEL, IRON)),
  ]),
];

/** Path c: an arm that ends in a yoke with a bowl for every stone. */
const yoke = (n: number): Shape[] => [
  rod([-0.3, 0, 0], [0.3, 0, 0], 0.14, 0.14, OAK, TIMBER, 8),
  rod([0, 0, 0.3], [0, 0, -0.9], 0.11, 0.08, OAK), rod([apart(0, n) - 0.2, 0, -0.86], [apart(n - 1, n) + 0.2, 0, -0.86], 0.075, 0.075, OAK),
  ...[-1, 1].map((s) => rod([0, 0, -0.2], [s * apart(n - 1, n) * 0.8, 0, -0.84], 0.05, 0.05, STEEL, IRON)),
  ...Array.from({ length: n }, (_, i) => apart(i, n)).flatMap((x): Shape[] => [
    { geometry: turned([[0, -0.27], [0.18, -0.23], [0.3, -0.03], [0.33, 0.08], [0.27, 0.08], [0.2, -0.1], [0, -0.15]], 9).translate(x, 0, -BOWL), color: PLANK, ...TIMBER },
    { geometry: turned([[0.3, -0.06], [0.34, -0.06], [0.355, 0.02], [0.32, 0.02]], 9).translate(x, 0, -BOWL), color: STEEL, ...IRON },
  ]),
];
/** Wooden ledges on the outside of the tower, heaped with stones for the next throws. */
const ledges = (y: number, n: number): Shape[] => around(n, () => [
  box([1.15, 0.1, 0.85], [0, y, 1.45], PLANK), box([1.25, 0.2, 0.09], [0, y + 0.1, 1.87], OAK), ...[-0.6, 0.6].flatMap((x) => [box([0.09, 0.2, 0.8], [x, y + 0.1, 1.47], OAK), rod([x * 0.8, y - 0.7, 0.95], [x * 0.8, y - 0.04, 1.75], 0.06, 0.06, OAK)]),
  ...[[-0.33, 0.2, 1.62], [0.02, 0.2, 1.66], [0.36, 0.19, 1.6], [-0.18, 0.19, 1.34], [0.2, 0.2, 1.32], [-0.14, 0.47, 1.52], [0.18, 0.46, 1.5]].map(([x, h, z], j): Shape => ({ geometry: new THREE.DodecahedronGeometry(0.2 + 0.02 * (j % 3)).rotateX(j * 1.3).rotateY(j * 2.1).translate(x, y + h, z), color: j % 3 ? STONE : 0x857a72, rough: 0.9, glow: 0.06 })),
], n === 2 ? Math.PI / 2 : Math.PI / 6);

export const catapult: TowerLook = {
  accent: 0xd9691e,
  settle: SETTLE,
  assemble(w, level, branch): Model {
    const name = 'Medieval/building_tower_catapult_blue';
    const parts = w.kit.get(name);
    const full = level === 3;
    const grow = 1 + (level - 1) * 0.09;
    const top = 1.32 * S * grow;
    const root = new THREE.Group();
    const body = new THREE.Group();
    body.scale.set(1, grow, 1);
    body.add(...w.prop(name, (n) => n.startsWith('building')));
    root.add(body);
    const pivot = parts.find((p) => p.name.startsWith('catapult_turret'))!.origin;
    const joint = parts.find((p) => p.name.startsWith('catapult_arm'))!.origin;
    const k = 1 + (level - 1) * 0.16;
    const size = S * k;
    const turret = new THREE.Group();
    turret.position.set(pivot.x * S, pivot.y * S * grow, pivot.z * S);
    turret.add(...parts.filter((p) => p.name.startsWith('catapult_turret')).map((p) => w.part(p, size, pivot)));
    const arm = new THREE.Group();
    arm.position.copy(joint).sub(pivot).multiplyScalar(size);
    turret.add(arm);
    root.add(turret);
    const stones = branch === 'c' ? level : 1;
    if (branch !== 'c') arm.add(...parts.filter((p) => p.name.startsWith('catapult_arm')).map((p) => w.part(p, size, joint)));
    // what lies in the bowl until the next throw
    const load = new THREE.Group();
    load.position.set(0, 0, -BOWL * k);
    for (let i = 0; branch && i < stones; i++) {
      const stone = boulder(branch === 'b' ? (full ? 5 : 4.2) : branch === 'c' ? 2.3 * k : 2.2 * k)(w);
      stone.position.set(apart(i, stones) * k, branch === 'b' ? (full ? 0.5 : 0.42) : 0.1 * k, 0);
      stone.rotation.set(i * 2, i, 0.4);
      load.add(stone);
    }
    arm.add(load);
    const extras = branch === 'b' ? weights(full ? 1 : 0.75) : branch === 'c' ? yoke(stones) : null;
    if (extras) { const m = w.solid(...extras); m.scale.setScalar(k); arm.add(m); }
    if (full && branch !== 'c') for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.5;
      root.add(w.energy(new THREE.DodecahedronGeometry(0.29).translate(Math.cos(a) * 0.92, top - 0.02, Math.sin(a) * 0.92), ...LAVA));
    }
    if (branch === 'a') moat(w, root, top + (full ? 0.12 : 0.2), full);
    if (branch === 'b') {
      root.add(w.spikes(top));
      if (full) root.add(w.solid( // battlements plated with iron
        { geometry: turned([[1.2, -0.02], [1.32, 0.02], [1.32, 0.4], [1.2, 0.46]], 6).translate(0, top, 0), color: BLACK_IRON, ...IRON },
        ...around(6, () => [box([0.24, 0.62, 0.2], [0, top + 0.22, 1.28], STEEL, IRON), ...[-0.36, 0.36].flatMap((x) => moved([box([0.12, 0.12, 0.08], [x, top + 0.21, 1.15], STEEL, IRON)], [0, 0, 0], [0, Math.PI / 6, 0]))]),
      ));
    }
    if (branch === 'c') root.add(w.solid(...ledges(top + 0.02, level)));
    return { root, parts: { turret, arm, load }, spin: [], muzzles: Array.from({ length: stones }, (_, i) => new THREE.Vector3(apart(i, stones) * k, turret.position.y + RELEASE.y * k, RELEASE.z * k)), crew: [] };
  },
  live({ fx }, v, dt) {
    const t = v.tower;
    v.parts.arm.rotation.x = v.recoil * SWING;
    // the bowl stays empty until the arm is down again
    v.parts.load.scale.setScalar(THREE.MathUtils.clamp((since(v) - 0.95) / 0.3, 0.001, 1));
    if (t.level < 2 || Math.random() > dt * 9) return;
    const y = v.parts.turret.position.y + 0.55;
    if (t.branch === 'a') { // the fire around the battlements
      const [a, r] = t.level === 3 ? [Math.random() * 6.283, 1.4] : [side(Math.floor(Math.random() * 3)), 1.34];
      fx.glow.spawn({ x: t.x + Math.sin(a) * r, y: y - 0.05, z: t.z + Math.cos(a) * r, vy: 1.2, life: 0.6, size: t.level === 3 ? 0.55 : 0.42, endSize: 0.3, color: COLORS.flame, endColor: COLORS.flameEnd, alpha: 0.7, billow: true });
    } else fx.glow.spawn({ x: t.x + (Math.random() - 0.5) * 2, y, z: t.z + (Math.random() - 0.5) * 2, vy: 1.3, life: 1.2, size: 0.11, endSize: 0.02, color: COLORS.fire });
  },
};
/** seconds since the last throw, read from the recoil, which fades evenly */
const since = (v: TowerView): number => (v.recoil > 0 ? -Math.log(v.recoil) / SETTLE : Infinity);

let lava: THREE.Material | null = null;
const boulder = (scale: number) => (w: Workshop): THREE.Object3D => {
  if (!lava) {
    const m = new THREE.MeshStandardNodeMaterial({ color: 0x241a18, roughness: 0.9 });
    const n = (mx_noise_float as any)((positionWorld as any).mul(5)).mul(0.5).add(0.5);
    m.emissiveNode = vec3(6, 1.7, 0.2).mul(smoothstep(0.45, 0.75, n)) as any;
    lava = m;
  }
  const mesh = w.mesh(w.kit.merged('Medieval/projectile_catapult').geometry, lava);
  mesh.scale.setScalar(scale);
  return mesh;
};
const burning = (size: number): ShotLook['trail'] => ({ fx }, x, y, z) => {
  fx.flames(x, y, z, 1, 0.2, size, COLORS.flame, COLORS.flameEnd, { life: 0.5, speed: 0.8, up: 0.5, alpha: 0.6 });
  if (Math.random() < 0.3) fx.embers(x, y, z, 1, 0.2, COLORS.fire, COLORS.fireEnd, { life: 0.8, up: 0.3 });
};
const light = { color: COLORS.fire, peak: 48, range: 11 };

/** redder than any other fire: what burns here goes on burning */
const GLARE = new THREE.Color(5, 0.95, 0.1);
const MOLTEN = new THREE.Color(2.8, 0.3, 0.025);
const MOLTEN_END = new THREE.Color(0.7, 0.03, 0.002);
/** A crust that bursts: lava is thrown out, splashes down and runs into the cracks. */
function splash({ fx }: Show, x: number, z: number, r: number, full: boolean): void {
  fx.explosion(x, z, r, false, { hot: GLARE, body: MOLTEN, end: MOLTEN_END, mark: 'cracks', smoke: COLORS.fumes });
  fx.burst(x, 0.4, z, full ? 16 : 9, full ? 8 : 6, MOLTEN, { size: full ? 0.5 : 0.4, life: 1, gravity: 13, up: 4, end: MOLTEN_END, stretch: 0.04, bounce: true });
  fx.nova(x, z, 0.3, r * 1.05, full ? 1.5 : 0.8, 0.5, MOLTEN, MOLTEN_END, full ? 0.8 : 0.45);
  if (full) fx.pillar(x, z, r * 0.42, 4.6, 0.6, GLARE, MOLTEN_END, 0.7);
}
export const rock: ShotLook = {
  model: boulder(3.4), arc: 4, endY: 0.3, tumble: [7, 0, 4], rate: 90, trail: burning(0.8), light,
  ribbon: (p) => ({ color: p.stats.zoneTime ? MOLTEN : COLORS.flame, width: p.stats.zoneTime ? 0.42 : 0.3, life: 0.3 }),
  fire: (show, _v, _p, m) => show.play('catapult', m.x),
  land(show, p, x, z) {
    if (p.stats.zoneTime) splash(show, x, z, p.stats.splash!, p.tower.level === 3);
    else show.fx.explosion(x, z, p.stats.splash!, false);
    show.play('explosion', x);
  },
};
export const meteor: ShotLook = {
  model: boulder(6), arc: 7, endY: 0.3, tumble: [7, 0, 4], rate: 110, trail: burning(1.3), ribbon: { color: COLORS.flame, width: 0.55, life: 0.42 }, light,
  dress: (mesh, p) => { mesh.scale.setScalar(p.tower.level === 3 ? 6 : 4.8); },
  fire: (show, _v, _p, m) => show.play('catapult', m.x),
  land(show, p, x, z) {
    const { fx } = show;
    const r = p.stats.splash!;
    const full = p.tower.level === 3;
    fx.explosion(x, z, r, full);
    if (!full) { // the weight of it: earth, and a wave through the ground
      dirt(show, x, z, 1.7, 20);
      fx.nova(x, z, 0.4, r, 0.8, 0.35, COLORS.flame, COLORS.flameEnd, 0.4);
      fx.shock(x, 0.5, z, r * 2, 0.42, 0.7);
      fx.shake = Math.max(fx.shake, 0.22);
    }
    show.play('meteor', x, full ? 1 : 0.7);
  },
};

const CHIP = new THREE.Color(3.6, 1.9, 0.5);
const GRIT = new THREE.Color(0.17, 0.145, 0.115);
/** Smaller stones in a row. Each breaks to pieces: more rock and dust than fire. */
export const rubble: ShotLook = {
  model: boulder(2.9), arc: 4.6, endY: 0.3, tumble: [9, 0, 6], rate: 30, trail: burning(0.7), ribbon: { color: COLORS.flame, width: 0.24, life: 0.34 },
  // one after the other out of the bowls, and down along the road in the same order
  delay: (p) => p.slot * 0.07,
  fire: (show, _v, p, m) => { if (!p.slot) show.play('catapult', m.x); },
  land(show, p, x, z) {
    const { fx } = show;
    const r = p.stats.splash!;
    fx.later(p.slot * 0.08, () => {
      fx.glow.spawn({ x, y: 0.8, z, life: 0.09, size: r * 1.5, endSize: r * 0.8, color: COLORS.fire, endColor: COLORS.flameEnd, alpha: 0.5 });
      fx.flames(x, 0.3, z, 7, r, 0.85, COLORS.flame, COLORS.flameEnd, { life: 0.5, speed: r * 2, up: 2.6, alpha: 0.5 });
      fx.burst(x, 0.4, z, 14, 10, CHIP, { size: 0.19, life: 0.55, end: COLORS.fireEnd, gravity: 17, up: 2.5, bounce: true });
      fx.rubble(x, 0.3, z, 7, 8, 0.36, COLORS.ember, 0.7);
      fx.puff(x, 0.35, z, 6, r * 1.1, 1.05, GRIT, 0.55);
      fx.ring(x, z, 0.3, r * 1.1, 0.3, COLORS.fire, 0.28);
      fx.mark('cracks', x, z, r * 0.95, COLORS.fire, { life: 1.1, last: 3, end: COLORS.flameEnd, lines: 0.55, body: 0.04, soot: 0.8, grow: 0.1 });
      fx.flash(x, 2.4, z, COLORS.fire, 62, 0.35, 11);
      fx.shock(x, 0.6, z, r * 1.4, 0.3, 0.4);
      fx.shake = Math.min(1, fx.shake + 0.07);
      show.play('explosion', x, 0.75);
    });
  },
};
