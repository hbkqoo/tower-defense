import * as THREE from 'three/webgpu';
import { COLORS } from '../fx';
import type { ShotLook, TowerLook } from './look';

export const axe: TowerLook = {
  accent: 0xa8452a,
  assemble(w, level, branch) {
    const { root, top } = w.base(level);
    const turret = new THREE.Group();
    turret.position.y = top;
    root.add(turret);
    if (branch === 'b') root.add(w.spikes(top));
    return {
      root, parts: { turret }, spin: [], muzzles: [new THREE.Vector3(0, top + 1.3, 0.5)],
      crew: [{ look: branch === 'b' ? 'berserker' : 'axeman', x: 0, y: 0, z: 0, idle: '2H_Melee_Idle', fire: 'Throw', fireTime: 0.6 }],
    };
  },
};

export const thrownAxe: ShotLook = {
  model(w) {
    const { geometry, atlas } = w.kit.merged('Adventures/axe_1handed');
    geometry.computeBoundingBox();
    const c = geometry.boundingBox!.getCenter(new THREE.Vector3());
    const g = new THREE.Group();
    const m = w.mesh(geometry.translate(-c.x, -c.y, -c.z).rotateZ(Math.PI / 2), w.stone(atlas));
    m.scale.setScalar(1.9);
    g.add(m);
    return g;
  },
  endY: 1, tumble: [0, 16, 0], rate: 70,
  trail: ({ fx }, x, y, z) => fx.glow.spawn({ x, y, z, life: 0.22, size: 0.3, endSize: 0.03, color: COLORS.spark, alpha: 0.2 }),
  fire: (show, _v, _p, m) => show.play('axe', m.x),
  strike(show, _p, _e, at) { show.play('axehit', at.x); show.fx.burst(at.x, at.y, at.z, 10, 5, COLORS.spark, { size: 0.14, life: 0.3 }); },
};
