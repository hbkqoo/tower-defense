import * as THREE from 'three/webgpu';
import { COLORS } from '../fx';
import type { Seat, ShotLook, TowerLook } from './look';
import type { Workshop } from './workshop';

export const musket: TowerLook = {
  accent: 0x3f6fb8,
  assemble(w, level, branch) {
    const { root, top } = w.base(level);
    const turret = new THREE.Group();
    turret.position.y = top;
    root.add(turret);
    const seat = (x: number, z: number, delay = 0): Seat => ({ look: branch === 'a' ? 'marksman' : 'musketeer', x, y: 0, z, idle: '2H_Ranged_Aiming', fire: '2H_Ranged_Shoot', delay });
    const crew = branch === 'b' ? [seat(-0.75, 0), seat(0, 0.45, 0.05), seat(0.75, 0, 0.1)] : [seat(0, 0)];
    return { root, parts: { turret }, spin: [], muzzles: crew.map((c) => new THREE.Vector3(c.x, top + 1.25, c.z + 1.2)), crew };
  },
};

const ball = (r: number) => (w: Workshop): THREE.Object3D => w.solid({ geometry: new THREE.SphereGeometry(r, 6, 4).scale(1, 1, 5), color: 0xffd9a0, glow: 5 });
const smoke = (size: number, sound: 'musket' | 'marksman'): ShotLook['fire'] => (show, v, p, m) => {
  show.play(v.tower.stats.volley ? 'volley' : sound, m.x);
  show.fx.burst(m.x, m.y, m.z, 8, 4, COLORS.spark, { size: 0.16, life: 0.2 });
  show.fx.puff(m.x, m.y - 0.2, m.z, 4, 0.7, size, COLORS.dust, 0.35);
  if (!p.slot) show.fx.flash(m.x, m.y, m.z, COLORS.spark, 70, 0.12);
};
const dirt: ShotLook['land'] = ({ fx }, p, x, z) => { if (p.miss) { fx.puff(x, 0.1, z, 3, 0.5, 0.4); fx.burst(x, 0.2, z, 5, 3, COLORS.spark, { size: 0.08, life: 0.25 }); } };
export const bullet: ShotLook = {
  model: ball(0.05), endY: 1, rate: 260,
  trail: ({ fx }, x, y, z) => fx.glow.spawn({ x, y, z, life: 0.12, size: 0.12, endSize: 0.02, color: COLORS.spark, alpha: 0.4 }),
  fire: smoke(0.5, 'musket'), land: dirt,
};
export const marksman: ShotLook = {
  model: ball(0.08), endY: 1, rate: 420,
  trail: ({ fx }, x, y, z) => fx.glow.spawn({ x, y, z, life: 0.3, size: 0.2, endSize: 0.02, color: COLORS.spark, alpha: 0.45 }),
  fire: smoke(0.8, 'marksman'), land: dirt,
};
