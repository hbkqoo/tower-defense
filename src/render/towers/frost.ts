import * as THREE from 'three/webgpu';
import { COLORS } from '../fx';
import type { Model, ShotLook, TowerLook } from './look';

const shard = (h: number, w: number) => new THREE.OctahedronGeometry(1, 0).scale(w, h, w);

export const frost: TowerLook = {
  accent: 0x3aa6e8,
  assemble(w, level, branch) {
    const { root, top } = w.base(level);
    const big = branch === 'b';
    const edge: [number, number, number] = big ? [0.57, 2.2, 3.9] : [0.43, 1.6, 2.9];
    const core: [number, number, number] = big ? [0.02, 0.32, 0.86] : [0.02, 0.24, 0.64];
    const n = [0, 4, 6, 7][level];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const s = w.crystal(shard(0.62 + (i % 2) * 0.22 + level * 0.07, 0.2), core, edge);
      s.position.set(Math.cos(a) * 0.62, top + 0.35, Math.sin(a) * 0.62);
      s.rotation.set(Math.sin(a) * 0.45, a, -Math.cos(a) * 0.45);
      root.add(s);
    }
    const heart = new THREE.Group();
    heart.position.y = top + (big ? 2.2 : 1.7);
    heart.add(w.crystal(shard(big ? 1.55 : 0.75 + level * 0.12, big ? 0.62 : 0.36), core, edge));
    root.add(heart);
    const model: Model = { root, parts: { heart }, spin: [{ part: 'heart', speed: 0.9, bob: 0.14 }], muzzles: [new THREE.Vector3(0, heart.position.y, 0)], crew: [] };
    if (branch === 'a') {
      const halo = new THREE.Group();
      halo.position.y = top + 1.6;
      for (let i = 0; i < 9; i++) {
        const s = w.crystal(shard(0.3, 0.1), core, edge);
        s.position.set(Math.cos((i / 9) * Math.PI * 2) * 1.5, Math.sin(i * 2.4) * 0.3, Math.sin((i / 9) * Math.PI * 2) * 1.5);
        halo.add(s);
      }
      root.add(halo);
      model.parts.halo = halo;
      model.spin.push({ part: 'halo', speed: -1.7, bob: 0.1 });
    }
    return model;
  },
  live({ fx }, v, dt) {
    const t = v.tower;
    const storm = t.stats.attack === 'aura';
    if (Math.random() >= dt * (storm ? 46 : 8)) return;
    const r = storm ? t.stats.range * Math.sqrt(Math.random()) : 1.1;
    const a = Math.random() * 6.283;
    fx.glow.spawn({ x: t.x + Math.cos(a) * r, y: storm ? 2.6 : v.muzzle().y + 0.6, z: t.z + Math.sin(a) * r, vx: -Math.sin(a) * 1.6, vy: -0.9, vz: Math.cos(a) * 1.6, life: 1.9, size: 0.13, endSize: 0.04, color: COLORS.ice, alpha: 0.85, fadeIn: 0.15 });
  },
  aura(show, { tower: t }) {
    show.fx.ring(t.x, t.z, 1, t.stats.range, 0.5, COLORS.ice, 0.16, 0.3);
    if (t.shots % 3 === 0) show.play('ice', t.x, 0.6);
  },
};

export const ice: ShotLook = {
  model: (w) => w.crystal(new THREE.OctahedronGeometry(0.24).scale(1, 1, 2.1), [0.35, 1.2, 2.2], [0.6, 2, 3.2]),
  rate: 120,
  trail: ({ fx }, x, y, z) => fx.glow.spawn({ x, y, z, life: 0.4, size: 0.4, endSize: 0.05, color: COLORS.ice, endColor: COLORS.iceEnd, alpha: 0.6 }),
  fire(show, _v, _p, m) { show.play('ice', m.x); show.fx.flash(m.x, m.y, m.z, COLORS.ice, 24, 0.2, 9); },
  land({ fx }, _p, x, z) {
    fx.burst(x, 1, z, 14, 4, COLORS.ice, { size: 0.2, life: 0.45, end: COLORS.iceEnd });
    fx.ring(x, z, 0.2, 1.5, 0.35, COLORS.ice, 0.55);
    fx.flash(x, 1.2, z, COLORS.ice, 45, 0.25, 9);
  },
};
