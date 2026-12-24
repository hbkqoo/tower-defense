import * as THREE from 'three/webgpu';
import { COLORS } from '../fx';
import type { ShotLook, TowerLook } from './look';
import type { Workshop } from './workshop';

export const cannon: TowerLook = {
  accent: 0x8a8f3a,
  kick: 0.45, settle: 6,
  assemble(w, level, branch) {
    const { root, top } = w.base(level);
    const turret = new THREE.Group();
    turret.position.y = top + 0.75;
    const r = branch === 'a' ? 0.48 : branch === 'b' ? 0.22 : 0.26 + level * 0.05;
    const barrels = branch === 'b' ? [[-0.42, 0], [0.42, 0], [0, 0.5]] : [[0, 0]];
    for (const [x, y] of barrels) turret.add(w.solid(
      { geometry: new THREE.CylinderGeometry(r, r * 1.35, 2.2, 12).rotateX(Math.PI / 2).translate(x, y, 0.5), color: 0x2c2a30, rough: 0.4, metal: 0.8 },
      { geometry: new THREE.TorusGeometry(r * 1.1, r * 0.22, 6, 14).translate(x, y, 1.55), color: 0xa07a38, rough: 0.35, metal: 0.8 },
    ));
    turret.add(w.solid({ geometry: new THREE.BoxGeometry(1.1, 0.5, 1.4).translate(0, -0.45, 0), color: 0x4a2f1a, rough: 0.8 }));
    root.add(turret);
    if (branch === 'a') root.add(w.spikes(top));
    return { root, parts: { turret }, spin: [], muzzles: barrels.map(([x, y]) => new THREE.Vector3(x, top + 0.75 + y, 1.7)), crew: [] };
  },
};

const ballModel = (r: number) => (w: Workshop): THREE.Object3D => w.solid({ geometry: new THREE.IcosahedronGeometry(r, 1), color: 0x1c1a1e, rough: 0.5, metal: 0.7 });
const make = (big: boolean): ShotLook => ({
  model: ballModel(big ? 0.42 : 0.24), endY: 0.8, tumble: [9, 0, 0], rate: 90,
  trail: ({ fx }, x, y, z) => fx.glow.spawn({ x, y, z, life: 0.25, size: big ? 0.5 : 0.28, endSize: 0.04, color: COLORS.fire, endColor: COLORS.fireEnd, alpha: 0.4 }),
  fire(show, _v, _p, m) {
    show.play(big ? 'siege' : 'cannon', m.x);
    show.fx.burst(m.x, m.y, m.z, big ? 34 : 18, big ? 8 : 5, COLORS.fire, { size: 0.3, life: 0.25, end: COLORS.fireEnd });
    show.fx.puff(m.x, m.y, m.z, big ? 12 : 6, 1.3, big ? 1.1 : 0.7, COLORS.dust, 0.4);
    show.fx.flash(m.x, m.y, m.z, COLORS.fire, big ? 220 : 110, 0.18);
    if (big) show.fx.shake = Math.max(show.fx.shake, 0.3);
  },
  land(show, p, x, z) { show.fx.explosion(x, z, p.stats.splash!, big); show.play('explosion', x, big ? 1 : 0.6); },
});
export const ball = make(false);
export const siegeball = make(true);
