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
  model: model(1.1), ribbon: { color: COLORS.spark, width: 0.07, life: 0.16, strength: 0.5 },
  fire: (show, _v, _p, m) => show.play('bolt', m.x),
  land: ({ fx }, p, x, z) => fx.spray(x, 1.15, z, p.tx - p.x0, 1, p.tz - p.z0, 7, 7, 0.45, COLORS.spark, { size: 0.12, life: 0.3, bounce: true }),
};
export const heavybolt: ShotLook = {
  model: model(2.2), rate: 60, ribbon: { color: COLORS.gold, width: 0.24, life: 0.26 },
  trail: ({ fx }, x, y, z) => fx.embers(x, y, z, 1, 0.1, COLORS.gold, COLORS.ember, { life: 0.5, up: 0.4 }),
  fire(show, _v, _p, m) {
    show.play('heavybolt', m.x);
    show.fx.burst(m.x, m.y, m.z, 10, 4, COLORS.spark, { size: 0.14, life: 0.3 });
    show.fx.flash(m.x, m.y, m.z, COLORS.spark, 60, 0.15);
  },
  land({ fx }, p, x, z) {
    const [dx, dz] = [p.tx - p.x0, p.tz - p.z0];
    fx.spray(x, 1.2, z, dx, 2, dz, 26, 13, 0.35, COLORS.spark, { size: 0.16, life: 0.45, end: COLORS.ember, bounce: true });
    fx.mark('gouge', x, z, 1.9, COLORS.gold, { life: 0.8, last: 2.6, end: COLORS.fireEnd, lines: 0.6, soot: 0.7, turn: Math.atan2(dz, dx), grow: 0.08 });
    fx.rubble(x, 0.3, z, 4, 5, 0.22);
    fx.ring(x, z, 0.2, 1.9, 0.25, COLORS.gold, 0.4);
    fx.shock(x, 1, z, 2.4, 0.3, 0.4);
    fx.shake = Math.max(fx.shake, 0.12);
  },
};
export const silverbolt: ShotLook = { ...bolt };
