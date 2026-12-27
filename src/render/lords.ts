import * as THREE from 'three/webgpu';
import type { BossId } from '../sim/config';
import type { Rig } from './characters';
import { COLORS, type Fx } from './fx';
import type { Mark } from './vfx/atlas';

const C = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
/** What surrounds each of the five lords wherever he goes. */
export interface Lord {
  /** fire around him, and what it cools down to */ hot: THREE.Color; end: THREE.Color;
  /** smoke that peels off him */ smoke: THREE.Color; /** 0..1: how much of him is smoke, and how much fire */ haze: number; fire: number;
  /** what his feet leave on the ground */ step: Mark;
  /** how the ground answers: 1 = shakes */ weight: number;
  /** circle that is drawn where he rises */ seal: Mark;
}
export const LORDS: Record<BossId, Lord> = {
  boss1: { hot: C(3.2, 0.75, 0.08), end: C(0.7, 0.04, 0.005), smoke: C(0.022, 0.016, 0.018), haze: 1, fire: 0.7, step: 'cracks', weight: 0.6, seal: 'hell' },
  boss2: { hot: C(0.7, 2.6, 0.25), end: C(0.06, 0.5, 0.05), smoke: C(0.03, 0.06, 0.018), haze: 1, fire: 0.2, step: 'splash', weight: 0.35, seal: 'splash' },
  boss3: { hot: C(3.4, 1.25, 0.12), end: C(0.8, 0.09, 0.005), smoke: C(0.045, 0.028, 0.018), haze: 0.6, fire: 1, step: 'burn', weight: 0.3, seal: 'hell' },
  boss4: { hot: C(3, 0.2, 0.06), end: C(0.5, 0.01, 0.01), smoke: C(0.07, 0.05, 0.042), haze: 0.7, fire: 0.25, step: 'cracks', weight: 1, seal: 'fissure' },
  boss5: { hot: C(1.9, 0.55, 3.8), end: C(0.35, 0.04, 0.8), smoke: C(0.026, 0.014, 0.045), haze: 1, fire: 0.6, step: 'arcane', weight: 0.7, seal: 'arcane' },
};
/** seconds from the first sign to the moment the ground breaks open; he needs 2.6 altogether */
export const BREAK = 1;

const between = (a: number, b: number): number => a + Math.random() * (b - a);

/** Something is coming: the circle fills, smoke and sparks are drawn in from all sides, lightning finds the place. Then he is there. */
export function arrive(fx: Fx, l: Lord, x: number, z: number): void {
  fx.mark(l.seal, x, z, 4.6, l.hot, { life: 3.4, last: 5, end: l.end, lines: 0.75, body: 0.05, soot: 0.7, spin: l.seal === 'fissure' || l.seal === 'splash' ? 0 : 0.7, grow: BREAK, steady: true });
  fx.ring(x, z, 9, 0.6, BREAK, l.hot, 0.5);
  fx.flash(x, 2.5, z, l.hot, 120, BREAK * 1.6, 18);
  for (let i = 0; i < 70 * fx.density; i++) {
    const a = Math.random() * 6.283;
    const r = between(3.5, 8);
    const t = between(0.5, 1);
    const y = between(0.2, 3.4);
    const wait = Math.random() * 0.55;
    fx.later(wait, () => {
      if (i % 3) fx.glow.spawn({ x: x + Math.cos(a) * r, y, z: z + Math.sin(a) * r, vx: (-Math.cos(a) * r) / t * 0.9, vy: (1.6 - y) / t, vz: (-Math.sin(a) * r) / t * 0.9, life: t, size: 0.16, endSize: 0.05, color: l.hot, endColor: l.end, stretch: 0.07, fadeIn: 0.15, gravity: 0 });
      else fx.smoke.spawn({ x: x + Math.cos(a) * r, y: y * 0.5, z: z + Math.sin(a) * r, vx: (-Math.cos(a) * r) / t * 0.8, vy: 0.4, vz: (-Math.sin(a) * r) / t * 0.8, life: t * 1.2, size: 1, endSize: 2.4, color: l.smoke, alpha: 0.55, fadeIn: 0.2 });
    });
  }
  for (const wait of [0.25, 0.55, 0.8]) fx.later(wait, () => {
    const a = Math.random() * 6.283;
    const r = between(1, 3.4);
    const foot = new THREE.Vector3(x + Math.cos(a) * r, 0.1, z + Math.sin(a) * r);
    fx.lightning(new THREE.Vector3(foot.x + between(-3, 3), 15, foot.z - between(0, 4)), foot, 0.13, 0.3, 0.13, l.hot);
    fx.burst(foot.x, 0.2, foot.z, 14, 6, l.hot, { size: 0.16, life: 0.4, end: l.end, bounce: true });
    fx.flash(foot.x, 2, foot.z, l.hot, 90, 0.25, 14);
    fx.shake = Math.max(fx.shake, 0.35);
  });
  fx.later(BREAK, () => {
    fx.shake = 1;
    fx.pillar(x, z, 1.9, 11, 1.3, l.hot, l.end);
    for (const [wait, r, h] of [[0, 7, 2.6], [0.18, 10, 1.6]]) fx.later(wait, () => { fx.nova(x, z, 1, r, h, 0.85, l.hot, l.end, 0.7); fx.shock(x, 1, z, r * 1.6, 0.7); });
    fx.mark('fissure', x, z, 5.4, l.hot, { life: 4, last: 9, end: l.end, lines: 0.9, body: 0.06, soot: 0.85, grow: 0.35 });
    fx.rubble(x, 0.3, z, 24, 10, 0.5, l.hot);
    fx.ring(x, z, 0.5, 8, 1, l.hot, 0.7);
    fx.puff(x, 0.5, z, 20, 4.5, 1.7, l.smoke, 0.65);
    fx.embers(x, 0.5, z, 50, 2.4, l.hot, l.end, { life: 2.4, up: 4, size: 0.14 });
    fx.flash(x, 3, z, l.hot, 420, 1.6, 26);
  });
}

/** Per walking lord: what his feet did in the last frame. */
export interface Tread { reach: [number, number]; ahead: [boolean, boolean]; feet: [THREE.Object3D, THREE.Object3D] }
export const tread = (rig: Rig): Tread => ({ reach: [0, 0], ahead: [false, false], feet: [(rig.model.getObjectByName('footl') ?? rig.model.getObjectByName('LeftFoot'))!, (rig.model.getObjectByName('footr') ?? rig.model.getObjectByName('RightFoot'))!] });

/** Every frame while he is on the road. rage: 0..1, how much of his life is gone. */
export function presence(fx: Fx, l: Lord, t: Tread, id: number, x: number, z: number, dx: number, dz: number, size: number, rage: number, dt: number): void {
  if (dt <= 0) return;
  const { density } = fx;
  // black smoke peels off back and shoulders and stays behind
  for (let n = dt * 26 * l.haze * density + Math.random(); n >= 1; n--) {
    const a = Math.random() * 6.283;
    const r = size * between(0.12, 0.3);
    const p = { x: x + Math.cos(a) * r - dx * size * 0.12, y: size * between(0.1, 0.85), z: z + Math.sin(a) * r - dz * size * 0.12, vx: Math.cos(a) * 0.6 - dx * 1.2, vy: between(0.6, 1.6), vz: Math.sin(a) * 0.6 - dz * 1.2, life: between(1.2, 2.2), drag: 0.6, fadeIn: 0.15 };
    fx.smoke.spawn({ ...p, size: between(1.3, 2), endSize: between(3.4, 5), color: l.smoke, alpha: 0.7 });
    // its rims still glow, or it would be lost in the night
    if (Math.random() < 0.6) fx.glow.spawn({ ...p, size: between(1.4, 2.1), endSize: between(2.6, 3.8), color: l.end, endColor: l.smoke, alpha: 0.3 + 0.2 * rage, billow: true, life: p.life * 0.8 });
  }
  // fire licks around his feet, higher the closer he is to his end
  for (let n = dt * (18 + 22 * rage) * l.fire * density + Math.random(); n >= 1; n--) {
    const a = Math.random() * 6.283;
    const r = between(0.7, 1.6);
    fx.glow.spawn({ x: x + Math.cos(a) * r - dx * 0.3, y: between(0.1, 0.5 + rage * 1.5), z: z + Math.sin(a) * r - dz * 0.3, vx: -dx * 0.6, vy: between(1.2, 2.6), vz: -dz * 0.6, life: between(0.45, 0.85), size: between(1.1, 1.8), endSize: 0.8, color: l.hot, endColor: l.end, alpha: 0.34, billow: true, fadeIn: 0.08 });
  }
  fx.flash(x + dx * 1.2, 1.6, z + dz * 1.2, l.hot, (26 + 22 * rage) * between(0.85, 1.1), 0.12, 10, -id);
  // his steps: a foot that no longer reaches further ahead has come down
  t.feet.forEach((foot, i) => {
    foot.updateWorldMatrix(true, false);
    const m = foot.matrixWorld.elements;
    const reach = (m[12] - x) * dx + (m[14] - z) * dz;
    const ahead = reach > t.reach[i];
    if (t.ahead[i] && !ahead && reach > size * 0.05) step(fx, l, m[12] + dx * 0.3, m[14] + dz * 0.3, dx, dz);
    t.ahead[i] = ahead;
    t.reach[i] = reach;
  });
}

function step(fx: Fx, l: Lord, x: number, z: number, dx: number, dz: number): void {
  fx.mark(l.step, x, z, 1.2 + 0.8 * l.weight, l.hot, { life: 1.3, last: 5, end: l.end, lines: 0.7, soot: 0.6, grow: 0.08, turn: Math.atan2(dz, dx) });
  fx.puff(x, 0.1, z, 5, 1.6 + l.weight, 0.55, COLORS.dust, 0.42);
  fx.burst(x, 0.15, z, 6, 3.5, l.hot, { size: 0.12, life: 0.4, end: l.end, bounce: true });
  if (l.weight > 0.5) fx.rubble(x, 0.15, z, 3, 3.5, 0.2, l.hot, 0.2);
  if (l.weight > 0.5) fx.shock(x, 0.2, z, 2.6 * l.weight, 0.3, 0.45 * l.weight);
  fx.shake = Math.max(fx.shake, 0.2 + 0.16 * l.weight);
}

/** A lord falls: light breaks out of the cracks in him, the ground bursts, and all that he had devoured flies out. */
export function topple(fx: Fx, l: Lord, x: number, z: number): void {
  fx.shake = 1;
  fx.explosion(x, z, 4.5, true, { hot: l.hot, body: l.hot, end: l.end, mark: 'fissure', smoke: l.smoke, rubble: true });
  fx.flash(x, 3, z, l.hot, 300, 1.8, 30);
  fx.pillar(x, z, 1.6, 16, 1.6, l.hot, l.end);
  fx.shock(x, 2, z, 16, 0.9, 1.4);
  for (let i = 0; i < 3; i++) fx.later(i * 0.28, () => { fx.nova(x, z, 1, 6 + i * 3, 2.4, 0.9, l.hot, l.end, 0.6); fx.ring(x, z, 1, 7 + i * 3, 0.9, l.hot, 0.6); });
  for (let i = 0; i < 16; i++) fx.later(0.1 + i * 0.13, () => fx.wisp(x + between(-1, 1), 1.5, z + between(-1, 1), i % 3 ? COLORS.soul : l.hot, 1.7, 1.6));
  fx.later(0.5, () => fx.embers(x, 1, z, 70, 3, l.hot, l.end, { life: 2.6, up: 4, size: 0.15 }));
  // what is left of him is torn away
  fx.later(2.6, () => {
    fx.shake = 0.7;
    fx.pillar(x, z, 1.1, 20, 1.5, l.hot, l.end, 0.8);
    fx.nova(x, z, 0.5, 8, 1.6, 0.8, l.hot, l.end, 0.6);
    fx.shock(x, 1.5, z, 12, 0.7);
    fx.puff(x, 0.8, z, 14, 3, 1.6, l.smoke, 0.6);
    fx.bones(x, 1, z, 0, 0, 7, 0.55, 12, BONE, true);
    fx.burst(x, 1, z, 60, 11, l.hot, { size: 0.24, life: 0.9, end: l.end, gravity: 9, bounce: true, up: 3 });
  });
}
const BONE = C(0.5, 0.42, 0.33);
