import * as THREE from 'three/webgpu';
import { COLORS } from '../fx';
import type { ShotLook, TowerLook } from './look';

export const poison: TowerLook = {
  accent: 0x6fae2c,
  settle: 4,
  assemble(w, level, branch) {
    const { root, top } = w.base(level);
    root.add(w.solid({ geometry: new THREE.LatheGeometry([[0.1, 0], [0.75, 0.1], [0.95, 0.5], [0.8, 0.9], [0.9, 1]].map(([x, y]) => new THREE.Vector2(x, y)), 14).translate(0, top + 0.1, 0), color: 0x26242a, rough: 0.5, metal: 0.6 }));
    root.add(w.energy(new THREE.CircleGeometry(0.78 + level * 0.02, 14).rotateX(-Math.PI / 2).translate(0, top + 0.98, 0), [0.1, 0.5, 0.02], branch === 'b' ? [1.8, 3.4, 0.2] : [0.6, 2.6, 0.2]));
    return { root, parts: {}, spin: [], muzzles: [new THREE.Vector3(0, top + 1.3, 0)], crew: [] };
  },
  live({ fx }, v, dt) {
    const m = v.muzzle();
    if (Math.random() < dt * 14) fx.glow.spawn({ x: m.x + (Math.random() - 0.5) * 1.1, y: m.y - 0.2, z: m.z + (Math.random() - 0.5) * 1.1, vy: 0.8, life: 1.1, size: 0.14, endSize: 0.3, color: COLORS.venom, alpha: 0.4, fadeIn: 0.1 });
  },
};

export const flask: ShotLook = {
  model: (w) => w.crystal(new THREE.IcosahedronGeometry(0.24, 1), [0.2, 1.2, 0.05], [0.8, 2.6, 0.3]),
  arc: 3.2, endY: 0.3, tumble: [8, 0, 3], rate: 60,
  trail: ({ fx }, x, y, z) => fx.glow.spawn({ x, y, z, life: 0.5, size: 0.25, endSize: 0.05, color: COLORS.venom, alpha: 0.4 }),
  fire: (show, _v, _p, m) => show.play('flask', m.x),
  land(show, p, x, z) {
    show.play('flask', x);
    show.fx.burst(x, 0.5, z, 26, 5, COLORS.venom, { size: 0.24, life: 0.6 });
    show.fx.puff(x, 0.4, z, 9, p.stats.splash! * 0.7, 1.1, COLORS.miasma, 0.45);
    show.fx.ring(x, z, 0.3, p.stats.splash!, 0.5, COLORS.venom, 0.5);
  },
};
