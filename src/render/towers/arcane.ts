import * as THREE from 'three/webgpu';
import { COLORS } from '../fx';
import type { ShotLook, TowerLook } from './look';

export const arcane: TowerLook = {
  accent: 0xc23fa8,
  assemble(w, level, branch) {
    const { root, top } = w.base(level);
    const orbit = new THREE.Group();
    orbit.position.y = top + 1.5;
    const n = branch === 'a' ? 6 : 3;
    const muzzles: THREE.Vector3[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const orb = w.energy(new THREE.IcosahedronGeometry(branch === 'b' ? 0.34 : 0.22 + level * 0.02, 2), [0.9, 0.08, 0.7], [5, 1.4, 4.4]);
      orb.position.set(Math.cos(a) * 0.9, 0, Math.sin(a) * 0.9);
      orbit.add(orb);
      muzzles.push(new THREE.Vector3(Math.cos(a) * 0.9, orbit.position.y, Math.sin(a) * 0.9));
    }
    root.add(orbit, w.solid({ geometry: new THREE.CylinderGeometry(0.3, 0.55, 1, 6).translate(0, top + 0.4, 0), color: 0x4a3f58, rough: 0.4, metal: 0.6 }));
    return { root, parts: { orbit }, spin: [{ part: 'orbit', speed: 1.1, bob: 0.1 }], muzzles, crew: [] };
  },
};

export const orb: ShotLook = {
  model: (w) => w.energy(new THREE.IcosahedronGeometry(0.2, 2), [1.4, 0.2, 1.2], [6, 2, 5.4]),
  drift(p, k) { const s = Math.sin(Math.PI * k); return [s * (p.slot % 2 ? -1 : 1) * (0.8 + (p.slot >> 1) * 0.5), s * 1.2]; },
  rate: 90,
  trail: ({ fx }, x, y, z) => fx.glow.spawn({ x, y, z, life: 0.45, size: 0.32, endSize: 0.03, color: COLORS.arcane, alpha: 0.5 }),
  fire(show, _v, p, m) { if (!p.slot) { show.play('arcane', m.x); show.fx.flash(m.x, m.y, m.z, COLORS.arcane, 40, 0.2, 9); } },
  land(show, p, x, z) {
    show.play('arcanehit', x);
    show.fx.burst(x, 1.1, z, 12, 4, COLORS.arcane, { size: 0.18, life: 0.4 });
    if (p.stats.splash) { show.fx.ring(x, z, 0.2, p.stats.splash, 0.4, COLORS.arcane, 0.7); show.fx.flash(x, 1.4, z, COLORS.arcane, 90, 0.25, 11); }
  },
};
