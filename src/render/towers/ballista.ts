import * as THREE from 'three/webgpu';
import type { Kit } from '../kit';
import { COLORS } from '../fx';
import type { ShotLook, TowerLook } from './look';
import type { Workshop } from './workshop';

export const ballista: TowerLook = {
  accent: 0xb8322a,
  kick: 0.28,
  assemble(w, level, branch) {
    const { root, top } = w.base(level);
    const { geometry: held, atlas } = w.kit.merged('Adventures/crossbow_2handed');
    held.computeBoundingBox();
    const mid = held.boundingBox!.getCenter(new THREE.Vector3());
    const geometry = held.clone().translate(-mid.x, 0, 0.12 - mid.z); // the model's origin is its grip; mount it by the middle
    const turret = new THREE.Group();
    turret.position.y = top + 0.62;
    const size = branch === 'a' ? 3.1 : level === 1 ? 1.95 : level === 2 ? 2.4 : 1.9;
    for (const [x, y] of branch === 'b' ? [[-0.6, 0], [0.6, 0], [0, 0.55]] : [[0, 0]]) {
      const m = w.mesh(geometry, w.stone(atlas));
      m.scale.setScalar(size);
      m.position.set(x, y, 0);
      turret.add(m);
    }
    root.add(turret, w.solid({ geometry: new THREE.CylinderGeometry(0.28, 0.5, 0.8, 8).translate(0, top + 0.25, 0), color: 0x3b3640, rough: 0.38, metal: 0.8 }));
    if (branch === 'a') root.add(w.spikes(top));
    return { root, parts: { turret }, spin: [], muzzles: [new THREE.Vector3(0, top + 0.8, 0)], crew: [] };
  },
};

/** The kit's arrow, centred and turned to +z. */
function arrow(kit: Kit): { geometry: THREE.BufferGeometry; atlas: string } {
  const { geometry, atlas } = kit.merged('Adventures/arrow');
  geometry.computeBoundingBox();
  const size = geometry.boundingBox!.getSize(new THREE.Vector3());
  const c = geometry.boundingBox!.getCenter(new THREE.Vector3());
  geometry.translate(-c.x, -c.y, -c.z);
  if (size.y >= size.x && size.y >= size.z) geometry.rotateX(-Math.PI / 2);
  else if (size.x > size.z) geometry.rotateY(Math.PI / 2);
  return { geometry, atlas };
}
const model = (scale: number) => (w: Workshop): THREE.Object3D => {
  const { geometry, atlas } = arrow(w.kit);
  const m = w.mesh(geometry, w.stone(atlas));
  m.scale.setScalar(scale);
  return m;
};

export const bolt: ShotLook = {
  model: model(1.1), rate: 120,
  trail: ({ fx }, x, y, z) => fx.glow.spawn({ x, y, z, life: 0.16, size: 0.16, endSize: 0.02, color: COLORS.spark, alpha: 0.35 }),
  fire: (show, _v, _p, m) => show.play('bolt', m.x),
};
export const heavybolt: ShotLook = {
  model: model(2.2), rate: 120,
  trail: ({ fx }, x, y, z) => fx.glow.spawn({ x, y, z, life: 0.16, size: 0.34, endSize: 0.02, color: COLORS.spark, alpha: 0.35 }),
  fire(show, _v, _p, m) {
    show.play('heavybolt', m.x);
    show.fx.burst(m.x, m.y, m.z, 10, 4, COLORS.spark, { size: 0.14, life: 0.3 });
    show.fx.flash(m.x, m.y, m.z, COLORS.spark, 60, 0.15);
  },
  land({ fx }, _p, x, z) { fx.burst(x, 1.2, z, 22, 7, COLORS.spark, { size: 0.16, life: 0.4 }); fx.shake = Math.max(fx.shake, 0.12); },
};
