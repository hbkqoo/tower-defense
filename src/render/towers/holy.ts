import * as THREE from 'three/webgpu';
import { Game } from '../../sim/game';
import { COLORS } from '../fx';
import type { TowerLook } from './look';

export const holy: TowerLook = {
  accent: 0xe0b84a,
  assemble(w, level, branch) {
    const { root, top } = w.base(level);
    const lens = new THREE.Group();
    lens.position.y = top + 1.7;
    lens.add(w.crystal(new THREE.OctahedronGeometry(branch === 'a' ? 0.7 : 0.4 + level * 0.05), [0.9, 0.6, 0.15], [3.6, 2.8, 1.2]));
    root.add(lens, w.solid({ geometry: new THREE.CylinderGeometry(0.14, 0.4, 1.3, 8).translate(0, top + 0.6, 0), color: 0xb08a40, rough: 0.35, metal: 0.8 }));
    return { root, parts: { lens }, spin: [{ part: 'lens', speed: 0.7, bob: 0.1 }], muzzles: [new THREE.Vector3(0, top + 1.7, 0)], crew: [] };
  },
  live(show, v, dt) {
    const { tower: t } = v;
    const from = v.muzzle();
    // a sound when the light finds somebody new
    const first = t.beams[0]?.enemy.id ?? 0;
    if (first && first !== v.memo.target) show.play('beam', from.x);
    v.memo.target = first;
    for (const b of t.beams) {
      const to = show.enemyAt(b.enemy.id);
      if (!to) continue;
      const heat = Game.heat(t.stats, b.t) / (t.stats.rampMax ?? 1);
      show.fx.beam(from, to, 0.06 + 0.16 * heat, 0.35 + 0.65 * heat, COLORS.holy);
      if (Math.random() < dt * (10 + 40 * heat)) show.fx.burst(to.x, to.y, to.z, 1, 3, COLORS.holy, { size: 0.16, life: 0.4 });
      if (dt > 0) show.fx.flash(to.x, to.y + 0.6, to.z, COLORS.holy, 20 + 60 * heat, 0.12, 9, b.enemy.id * 1000 + t.id);
    }
  },
};
