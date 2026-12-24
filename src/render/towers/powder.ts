import * as THREE from 'three/webgpu';
import type { Shape } from '../characters';
import { IRON, TIMBER, moved, rod, type V3 } from '../shapes';
import type { Show } from '../show';

const FLASH = new THREE.Color(7, 3, 0.7);
const FLASH_END = new THREE.Color(2.2, 0.3, 0.02);
const SPARK = new THREE.Color(5, 2.6, 0.8);
const CLOUD = new THREE.Color(0.4, 0.385, 0.37);
const CLOUD_END = new THREE.Color(0.15, 0.155, 0.175);
const DIRT = new THREE.Color(0.2, 0.14, 0.095);
const STONE = new THREE.Color(0.42, 0.39, 0.37);
const DUST = new THREE.Color(0.36, 0.3, 0.24);
const DUST_END = new THREE.Color(0.14, 0.12, 0.11);
const WIND = { x: 0.75, z: 0.3 };

/** Black powder: a tongue of fire, sparks, and a thick cloud that rolls out of the barrel and drifts away with the wind. */
export function blast({ fx }: Show, m: THREE.Vector3, to: { x: number; z: number }, size: number, clouds: number): void {
  const dx = to.x - m.x;
  const dy = 1 - m.y;
  const dz = to.z - m.z;
  const d = Math.hypot(dx, dy, dz) || 1;
  const [x, y, z] = [dx / d, dy / d, dz / d];
  const spread = () => (Math.random() - 0.5) * size;
  for (let i = 0; i < 6; i++) {
    const k = i / 5;
    const at = k * size * 1.9;
    fx.glow.spawn({ x: m.x + x * at, y: m.y + y * at, z: m.z + z * at, vx: x * 5 * size, vy: y * 5 * size, vz: z * 5 * size, life: 0.12 + k * 0.06, size: size * (1.5 - k * 0.95), endSize: size * 0.2, color: FLASH, endColor: FLASH_END, alpha: 0.75 });
  }
  for (let i = 0; i < 9 * fx.density; i++) {
    const s = (5 + Math.random() * 9) * size;
    fx.glow.spawn({ x: m.x, y: m.y, z: m.z, vx: x * s + spread() * 5, vy: y * s + spread() * 5 + 1, vz: z * s + spread() * 5, life: 0.18 + Math.random() * 0.25, size: 0.13 * size + 0.05, endSize: 0.02, color: SPARK, endColor: FLASH_END, gravity: 7, drag: 2 });
  }
  const n = Math.max(2, Math.round(clouds * fx.density));
  for (let i = 0; i < n; i++) {
    const k = (i + 0.5) / n;
    const s = (0.6 + k * 3.4) * size;
    fx.smoke.spawn({
      x: m.x + x * k * size * 0.8, y: m.y + y * k * size * 0.8, z: m.z + z * k * size * 0.8, vx: x * s + WIND.x + spread() * 0.9, vy: y * s * 0.5 + 0.35 + Math.random() * 0.4, vz: z * s + WIND.z + spread() * 0.9,
      life: 1.3 + Math.random() * 1.1, size: size * (0.55 + Math.random() * 0.25), endSize: size * (1.7 + Math.random() * 0.8), color: CLOUD, endColor: CLOUD_END, alpha: 0.85, drag: 1.1, fadeIn: 0.02,
    });
  }
}

/** Earth and stones thrown up where something heavy hits the ground. */
export function dirt({ fx }: Show, x: number, z: number, size: number, clods: number): void {
  for (let i = 0; i < clods * fx.density; i++) {
    const a = Math.random() * 6.283;
    const s = (0.5 + Math.random()) * 1.7 * size;
    fx.smoke.spawn({ x, y: 0.2, z, vx: Math.cos(a) * s, vy: (3 + Math.random() * 3.5) * Math.sqrt(size), vz: Math.sin(a) * s, life: 0.5 + Math.random() * 0.45, size: (0.24 + Math.random() * 0.26) * Math.sqrt(size), endSize: 0.12, color: i % 3 ? DIRT : STONE, alpha: 1, gravity: 11 });
  }
  for (let i = 0; i < clods * 0.6 * fx.density; i++) {
    const a = Math.random() * 6.283;
    const s = Math.random() * 1.6 * size;
    fx.smoke.spawn({ x: x + Math.cos(a) * 0.2 * size, y: 0.3, z: z + Math.sin(a) * 0.2 * size, vx: Math.cos(a) * s + WIND.x * 0.5, vy: (1 + Math.random() * 2.6) * Math.sqrt(size), vz: Math.sin(a) * s, life: 0.7 + Math.random() * 0.8, size: 0.45 * size, endSize: (1.1 + Math.random() * 0.6) * size, color: DUST, endColor: DUST_END, alpha: 0.7, drag: 2.2, fadeIn: 0.03 });
  }
}

/** A little keg of powder, standing at the origin. */
export const keg = (at: V3, s = 1): Shape[] => moved([
  rod([0, 0, 0], [0, 0.25 * s, 0], 0.19 * s, 0.24 * s, 0x7a4a28, TIMBER, 8), rod([0, 0.25 * s, 0], [0, 0.5 * s, 0], 0.24 * s, 0.19 * s, 0x7a4a28, TIMBER, 8),
  ...[0.1, 0.36].map((y) => rod([0, y * s, 0], [0, (y + 0.06) * s, 0], 0.245 * s, 0.245 * s, 0x8a92a0, IRON, 8)),
], at);
