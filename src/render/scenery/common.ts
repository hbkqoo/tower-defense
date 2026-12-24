import type { Site } from './site';

/** Props strewn over the free ground. scale and extra come per name. */
export function litter(s: Site, names: readonly string[], n: number, scale: (name: string) => number, y: (name: string) => number = () => 0.02): void {
  const r = s.random;
  for (let i = 0; i < n; i++) {
    const x = (r() - 0.5) * 50;
    const z = (r() - 0.5) * 34;
    if (!s.free(x, z, -0.1)) continue;
    const name = names[Math.floor(r() * names.length)];
    s.put(name, x, z, { rot: r() * 6.28, scale: scale(name), tilt: (r() - 0.5) * 0.5, y: y(name) });
  }
}

/** A ring of trees around the board; far enough out not to hide anything. */
export function treeRing(s: Site, names: readonly string[], n: number, scale = 1.3, spread = 1.5): void {
  const r = s.random;
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const d = 1 + r() * 0.75;
    s.put(names[Math.floor(r() * names.length)], Math.cos(a) * 31.5 * d, Math.sin(a) * 22.5 * d, { rot: r() * 6.28, scale: scale + r() * spread, lean: (r() - 0.5) * 0.15 });
  }
}

export function mountains(s: Site): void {
  const r = s.random;
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + r() * 0.15;
    s.put(`Medieval/mountain_${'ABC'[i % 3]}`, Math.cos(a) * 62, Math.sin(a) * 49, { rot: r() * 6.28, scale: 9 + r() * 7, y: -3 });
  }
}

/** An iron fence around the board, broken in places; it leaves room for the gate. */
export function fenceRing(s: Site): void {
  const r = s.random;
  const ring = 44;
  for (let i = 0; i < ring; i++) {
    const a = (i / ring) * Math.PI * 2;
    const x = Math.cos(a) * 27.5;
    const z = Math.sin(a) * 18.6;
    if (Math.hypot(x - s.level.gate.x, z - s.level.gate.z) < 6.5) continue;
    const rot = -Math.atan2(18.6 * Math.cos(a), -27.5 * Math.sin(a));
    const broken = r() < 0.25;
    if (r() < 0.9) s.put(broken ? 'Halloween/fence_broken' : 'Halloween/fence', x, z, { rot, scale: 0.8, lean: (r() - 0.5) * 0.12, y: -0.1 });
    if (i % 2 === 0) s.put(broken ? 'Halloween/fence_pillar_broken' : 'Halloween/fence_pillar', x + Math.sin(-rot) * 0.1, z, { rot, scale: 0.95, y: -0.1 });
  }
}

/** The crypt as a gate, turned to the road, with two soul fires. */
export function crypt(s: Site): void {
  const { x, z, yaw } = s.level.gate;
  s.batch.add('Halloween/crypt', x, z, { rot: yaw });
  for (const side of [-2.7, 2.7]) {
    const px = x + Math.sin(yaw) * 4.5 + Math.cos(yaw) * side;
    const pz = z + Math.cos(yaw) * 4.5 - Math.sin(yaw) * side;
    s.batch.add('Halloween/post_skull', px, pz, { rot: yaw });
    s.fire(px, 1.35, pz, 0.55, 'soul');
  }
}
