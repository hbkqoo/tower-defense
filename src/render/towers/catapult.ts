import * as THREE from 'three/webgpu';
import { mx_noise_float, positionWorld, smoothstep, vec3 } from 'three/tsl';
import { COLORS } from '../fx';
import type { Model, ShotLook, TowerLook } from './look';
import { S, type Workshop } from './workshop';

export const catapult: TowerLook = {
  accent: 0xd9691e,
  settle: 3.2,
  assemble(w, level, branch): Model {
    const name = 'Medieval/building_tower_catapult_blue';
    const parts = w.kit.get(name);
    const grow = 1 + (level - 1) * 0.09;
    const top = 1.32 * S * grow;
    const root = new THREE.Group();
    const body = new THREE.Group();
    body.scale.set(1, grow, 1);
    body.add(...w.prop(name, (n) => n.startsWith('building')));
    root.add(body);
    const pivot = parts.find((p) => p.name.startsWith('catapult_turret'))!.origin;
    const joint = parts.find((p) => p.name.startsWith('catapult_arm'))!.origin;
    const size = S * (1 + (level - 1) * 0.16);
    const turret = new THREE.Group();
    turret.position.set(pivot.x * S, pivot.y * S * grow, pivot.z * S);
    turret.add(...parts.filter((p) => p.name.startsWith('catapult_turret')).map((p) => w.part(p, size, pivot)));
    const arm = new THREE.Group();
    arm.position.copy(joint).sub(pivot).multiplyScalar(size);
    arm.add(...parts.filter((p) => p.name.startsWith('catapult_arm')).map((p) => w.part(p, size, joint)));
    turret.add(arm);
    root.add(turret);
    const coals = level === 3 ? 6 : level === 2 ? 3 : 0;
    for (let i = 0; i < coals; i++) {
      const a = (i / coals) * Math.PI * 2 + 0.5;
      root.add(w.energy(new THREE.DodecahedronGeometry(0.2 + level * 0.03).translate(Math.cos(a) * 0.92, top - 0.02, Math.sin(a) * 0.92), [1.2, 0.08, 0.01], [6, 1.8, 0.25]));
    }
    if (branch === 'b') root.add(w.spikes(top));
    return { root, parts: { turret, arm }, spin: [], muzzles: [new THREE.Vector3(0, top + 1.4, 0)], crew: [] };
  },
  live({ fx }, v, dt) {
    const t = v.tower;
    v.parts.arm.rotation.x = v.recoil * 1.25;
    if (t.level >= 2 && Math.random() < dt * 9) fx.glow.spawn({ x: t.x + (Math.random() - 0.5) * 2, y: v.muzzle().y - 1.2, z: t.z + (Math.random() - 0.5) * 2, vy: 1.3, life: 1.2, size: 0.11, endSize: 0.02, color: COLORS.fire });
  },
};

let lava: THREE.Material | null = null;
const boulder = (scale: number) => (w: Workshop): THREE.Object3D => {
  if (!lava) {
    const m = new THREE.MeshStandardNodeMaterial({ color: 0x241a18, roughness: 0.9 });
    const n = (mx_noise_float as any)((positionWorld as any).mul(5)).mul(0.5).add(0.5);
    m.emissiveNode = vec3(6, 1.7, 0.2).mul(smoothstep(0.45, 0.75, n)) as any;
    lava = m;
  }
  const mesh = w.mesh(w.kit.merged('Medieval/projectile_catapult').geometry, lava);
  mesh.scale.setScalar(scale);
  return mesh;
};
const burning = (size: number): ShotLook['trail'] => ({ fx }, x, y, z) => {
  fx.flames(x, y, z, 1, 0.2, size, COLORS.flame, COLORS.flameEnd, { life: 0.5, speed: 0.8, up: 0.5, alpha: 0.6 });
  if (Math.random() < 0.3) fx.embers(x, y, z, 1, 0.2, COLORS.fire, COLORS.fireEnd, { life: 0.8, up: 0.3 });
};
const light = { color: COLORS.fire, peak: 48, range: 11 };

export const rock: ShotLook = {
  model: boulder(3.4), arc: 4, endY: 0.3, tumble: [7, 0, 4], rate: 90, trail: burning(0.8), ribbon: { color: COLORS.flame, width: 0.3, life: 0.3 }, light,
  fire: (show, _v, _p, m) => show.play('catapult', m.x),
  land(show, p, x, z) { show.fx.explosion(x, z, p.stats.splash!, false); show.play('explosion', x); },
};
export const meteor: ShotLook = {
  model: boulder(6), arc: 7, endY: 0.3, tumble: [7, 0, 4], rate: 110, trail: burning(1.3), ribbon: { color: COLORS.flame, width: 0.55, life: 0.42 }, light,
  fire: (show, _v, _p, m) => show.play('catapult', m.x),
  land(show, p, x, z) { show.fx.explosion(x, z, p.stats.splash!, true); show.play('meteor', x); },
};
export const rubble: ShotLook = { ...rock };
