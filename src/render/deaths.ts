import * as THREE from 'three/webgpu';
import type { Enemy, Tower } from '../sim/game';
import type { Rig } from './characters';
import { COLORS, type Fx } from './fx';

/** How the dead die once more. It follows from what struck them last. */
export type Fate = 'fall' | 'shatter' | 'burn' | 'freeze' | 'melt' | 'shock' | 'ascend' | 'unmake';

export function fateOf(e: Enemy, by: Tower | null): Fate {
  if (e.freezeT > 0) return 'freeze';
  if (!by) return 'burn'; // the sacred fire
  switch (by.kind) {
    case 'cannon': return 'shatter';
    case 'barracks': return by.branch === 'a' ? 'ascend' : by.branch === 'b' ? 'shatter' : 'fall';
    case 'axe': return by.branch === 'c' ? 'freeze' : 'shatter';
    case 'catapult': return by.branch === 'b' ? 'shatter' : 'burn';
    case 'ballista': return by.branch === 'c' ? 'ascend' : by.branch === 'a' ? 'shatter' : 'fall';
    case 'musket': return by.branch === 'a' ? 'shatter' : by.branch === 'c' ? 'shock' : 'fall';
    case 'frost': return 'freeze';
    case 'poison': return 'melt';
    case 'storm': return 'shock';
    case 'arcane': return 'unmake';
    case 'holy': return 'ascend';
  }
}

interface Way { /** seconds until nothing is left */ last: number; /** when it starts to dissolve */ from: number; /** light at the edges of the holes */ edge: THREE.Color; /** 0..1, turns to coal */ char: number; clip: 'fall' | 'stand' }
const WAYS: Record<Fate, Way> = {
  fall: { last: 1.5, from: 0.8, edge: COLORS.fire, char: 0, clip: 'fall' },
  shatter: { last: 0, from: 0, edge: COLORS.fire, char: 0, clip: 'stand' },
  burn: { last: 1.35, from: 0.4, edge: COLORS.flame, char: 1, clip: 'fall' },
  freeze: { last: 0.2, from: 0.19, edge: COLORS.ice, char: 0, clip: 'stand' },
  melt: { last: 1.2, from: 0.75, edge: COLORS.venom, char: 0.2, clip: 'stand' },
  shock: { last: 0.75, from: 0.3, edge: COLORS.storm, char: 1, clip: 'stand' },
  ascend: { last: 0.95, from: 0.15, edge: COLORS.holy, char: 0, clip: 'stand' },
  unmake: { last: 0.6, from: 0.1, edge: COLORS.arcane, char: 0, clip: 'stand' },
};
export const wayOf = (f: Fate): Way => WAYS[f];

const BONE = new THREE.Color(0.55, 0.47, 0.36);
const ASH = new THREE.Color(0.035, 0.032, 0.035);

/** x, z: where; dx, dz: the way the blow went; size: height of the body. Called once, when it happens. */
export function outburst(fx: Fx, fate: Fate, x: number, z: number, dx: number, dz: number, size: number, ghost: boolean, armor: THREE.Color): void {
  const y = size * 0.5;
  const k = Math.min(2, size / 2.2);
  if (ghost) { // nothing to break: it is torn to shreds
    const w = WAYS[fate === 'fall' ? 'shatter' : fate];
    fx.burst(x, y, z, 14, 5, w.edge === COLORS.fire ? COLORS.soul : w.edge, { size: 0.6, life: 0.6, gravity: -1, alpha: 0.3 });
    fx.embers(x, y, z, 10, 0.6, COLORS.soul, COLORS.soulEnd, { life: 1.1 });
    return;
  }
  switch (fate) {
    case 'fall':
      fx.bones(x, y, z, dx, dz, 3.4, 0.36 * k, 3, BONE, false);
      break;
    case 'shatter':
      fx.bones(x, y, z, dx, dz, 7.5, 0.42 * k, 11, BONE, true);
      fx.bones(x, y, z, dx, dz, 7, 0.3 * k, 5, armor, false, true);
      fx.puff(x, y, z, 6, 1.6, 0.8 * k, COLORS.dust, 0.45);
      fx.burst(x, y, z, 12, 8, COLORS.spark, { size: 0.14, life: 0.35, bounce: true });
      break;
    case 'burn':
      fx.flames(x, 0.3, z, 10, 0.9 * k, 0.9 * k, COLORS.flame, COLORS.flameEnd, { life: 0.6, speed: 0.8, up: 3.4, alpha: 0.5 });
      fx.mark('burn', x, z, 1.1 * k, COLORS.flame, { life: 1.4, last: 5, end: COLORS.flameEnd, lines: 0.5, soot: 0.85, minor: true });
      break;
    case 'freeze':
      fx.later(WAYS.freeze.last, () => {
        fx.bones(x, y, z, dx, dz, 6, 0.4 * k, 13, SHARD, false, true, 0.55);
        fx.burst(x, y, z, 34, 8, COLORS.ice, { size: 0.2, life: 0.6, end: COLORS.iceEnd, gravity: 14, bounce: true });
        fx.puff(x, y, z, 4, 1.8, 0.8 * k, FROST, 0.22);
        fx.shock(x, y, z, 2.4 * k, 0.28, 0.5);
      });
      break;
    case 'melt':
      fx.mark('splash', x, z, 1.5 * k, COLORS.venom, { life: 2.2, last: 5, end: COLORS.venomEnd, lines: 0.5, body: 0.1, soot: 0.7, grow: 0.8 });
      fx.puff(x, 0.5, z, 5, 0.7, 0.8 * k, VAPOUR, 0.35);
      fx.later(0.7, () => { fx.bones(x, 0.4, z, 0, 0, 2.2, 0.36 * k, 3, BONE, true); });
      break;
    case 'shock':
      for (let i = 0; i < 2; i++) { const a = Math.random() * 6.283; fx.lightning(new THREE.Vector3(x, size * (0.4 + Math.random() * 0.6), z), new THREE.Vector3(x + Math.cos(a) * 1.7, 0.1, z + Math.sin(a) * 1.7), 0.07, 0.32, 0.5, COLORS.storm); }
      fx.flash(x, y, z, COLORS.storm, 34, 0.35, 7);
      fx.later(0.45, () => { fx.puff(x, 0.7, z, 5, 0.9, 0.7 * k, ASH, 0.6); fx.bones(x, y * 0.7, z, 0, 0, 2, 0.3 * k, 4, ASH, false, true); fx.embers(x, y, z, 8, 0.6, COLORS.storm, COLORS.stormEnd, { life: 0.9 }); });
      break;
    case 'ascend':
      fx.pillar(x, z, 0.55 * k, 5.5, 0.9, COLORS.holy, COLORS.holyEnd, 0.7);
      fx.mark('holy', x, z, 1.05 * k, COLORS.holy, { life: 0.9, end: COLORS.holyEnd, lines: 0.42, soot: 0, spin: 0.6, steady: true, minor: true });
      break;
    case 'unmake':
      fx.mark('arcane', x, z, 1.1 * k, COLORS.arcane, { life: 0.7, end: COLORS.arcaneEnd, lines: 0.5, soot: 0.2, spin: 5, steady: true, minor: true });
      fx.later(0.5, () => { fx.burst(x, y, z, 30, 7, COLORS.arcane, { size: 0.2, life: 0.5, end: COLORS.arcaneEnd, gravity: 0 }); fx.ring(x, z, 0.2, 1.7, 0.3, COLORS.arcane, 0.25, y); fx.shock(x, y, z, 2.6, 0.3, 0.6); });
      break;
  }
}
const FROST = new THREE.Color(0.25, 0.36, 0.48);
const SHARD = new THREE.Color(0.12, 0.42, 0.75);
const VAPOUR = new THREE.Color(0.1, 0.24, 0.03);

/** Moves a dying body; t counts from the blow. x, y, z of `at` is where the body belongs, dx, dz the way the blow went. */
export function perish(fx: Fx, fate: Fate, rig: Rig, t: number, dt: number, at: { x: number; z: number }, dx: number, dz: number, size: number): void {
  const way = WAYS[fate];
  const { root } = rig;
  const stretch = (sx: number, sy: number) => root.scale.set(sx, sy, sx);
  switch (fate) {
    case 'fall': { // thrown back, slowing down
      const slide = 1.1 * (1 - Math.exp(-5 * t));
      root.position.set(at.x + dx * slide, 0, at.z + dz * slide);
      break;
    }
    case 'burn':
      if (Math.random() < dt * 40) fx.glow.spawn({ x: root.position.x + (Math.random() - 0.5) * 0.9, y: Math.random() * size * 0.5, z: root.position.z + (Math.random() - 0.5) * 0.9, vy: 2.4, life: 0.5, size: 0.75, endSize: 0.3, color: COLORS.flame, endColor: COLORS.flameEnd, alpha: 0.5, billow: true });
      if (t > way.from && Math.random() < dt * 26) fx.smoke.spawn({ x: root.position.x, y: 0.4, z: root.position.z, vx: (Math.random() - 0.5) * 0.6, vy: 1.5, vz: (Math.random() - 0.5) * 0.6, life: 1.1, size: 0.4, endSize: 1.3, color: ASH, alpha: 0.55, drag: 0.8 });
      break;
    case 'melt': {
      const k = Math.min(1, t / 0.9) ** 1.5;
      stretch(1 + 0.75 * k, 1 - 0.9 * k);
      if (Math.random() < dt * 22) fx.glow.spawn({ x: root.position.x + (Math.random() - 0.5) * 1.2, y: 0.2, z: root.position.z + (Math.random() - 0.5) * 1.2, vy: 0.9, life: 0.7, size: 0.16, endSize: 0.3, color: COLORS.venom, alpha: 0.5, fadeIn: 0.1 });
      break;
    }
    case 'shock': {
      const shiver = t < 0.35 ? 0.09 : 0.02;
      root.position.set(at.x + (Math.random() - 0.5) * shiver * 2, 0, at.z + (Math.random() - 0.5) * shiver * 2);
      if (Math.random() < dt * 30) fx.smoke.spawn({ x: at.x, y: size * 0.5, z: at.z, vx: (Math.random() - 0.5), vy: 0.9, vz: (Math.random() - 0.5), life: 0.8, size: 0.35, endSize: 1, color: ASH, alpha: 0.5, drag: 1 });
      break;
    }
    case 'ascend':
      root.position.set(at.x, 2.2 * t * t, at.z);
      stretch(1 - 0.25 * t, 1 + 0.35 * t);
      if (Math.random() < dt * 50) fx.glow.spawn({ x: at.x + (Math.random() - 0.5) * 0.9, y: root.position.y + Math.random() * size, z: at.z + (Math.random() - 0.5) * 0.9, vy: 2.6, life: 0.7, size: 0.13, endSize: 0.02, color: COLORS.holy, endColor: COLORS.holyEnd, stretch: 0.04 });
      break;
    case 'unmake': {
      const k = Math.min(1, t / way.last) ** 2;
      root.rotation.y += dt * (6 + 30 * k);
      stretch(1 - 0.85 * k, 1 - 0.55 * k);
      root.position.y = size * 0.45 * k;
      if (Math.random() < dt * 60) { const a = Math.random() * 6.283; fx.glow.spawn({ x: at.x + Math.cos(a) * 1.6, y: size * (0.2 + Math.random() * 0.8), z: at.z + Math.sin(a) * 1.6, vx: -Math.cos(a) * 5, vy: 0, vz: -Math.sin(a) * 5, life: 0.3, size: 0.12, endSize: 0.03, color: COLORS.arcane, endColor: COLORS.arcaneEnd, stretch: 0.05 }); }
      break;
    }
  }
}
