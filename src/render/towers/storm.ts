import * as THREE from 'three/webgpu';
import type { Shape } from '../characters';
import { COLORS } from '../fx';
import type { Model, TowerLook } from './look';

const UP = new THREE.Vector3(0, 1, 0);

export const storm: TowerLook = {
  accent: 0x7d4be0,
  assemble(w, level, branch) {
    const { root, top } = w.base(level);
    const rings = level + 1;
    const coil: Shape[] = Array.from({ length: rings }, (_, i) => ({ geometry: new THREE.TorusGeometry(0.72 - i * 0.12, 0.09, 6, 16).rotateX(Math.PI / 2).translate(0, top + 0.25 + i * 0.38, 0), color: 0x54486a, rough: 0.3, metal: 0.8 }));
    coil.push({ geometry: new THREE.CylinderGeometry(0.12, 0.26, rings * 0.4 + 0.5, 8).translate(0, top + rings * 0.19 + 0.1, 0), color: 0x3b3640, rough: 0.38, metal: 0.8 });
    const r = branch === 'a' ? 0.72 : 0.36 + level * 0.06;
    const orb = new THREE.Group();
    orb.position.y = top + rings * 0.38 + 0.55 + r * 0.5;
    orb.add(w.energy(new THREE.IcosahedronGeometry(r, 3), [0.5, 0.15, 1.8], [3.4, 2.8, 7]));
    root.add(orb);
    const model: Model = { root, parts: { orb }, spin: [{ part: 'orb', speed: 1.4, bob: 0.08 }], muzzles: [new THREE.Vector3(0, orb.position.y, 0)], crew: [] };
    if (branch === 'a') for (const [name, tilt, speed] of [['inner', 0.5, 1.8], ['outer', -0.7, -1.3]] as const) {
      const hoop = new THREE.Group();
      hoop.position.y = orb.position.y;
      hoop.add(w.solid({ geometry: new THREE.TorusGeometry(1.12, 0.05, 6, 28).rotateX(Math.PI / 2 + tilt), color: 0x8a78c0, rough: 0.25, metal: 0.8 }));
      root.add(hoop);
      model.parts[name] = hoop;
      model.spin.push({ part: name, speed });
    }
    if (branch === 'b') for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.785;
      const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-Math.sin(a) * 0.16, 0, Math.cos(a) * 0.16)).setPosition(Math.cos(a) * 0.85, top + 1.1, Math.sin(a) * 0.85);
      coil.push({ geometry: new THREE.ConeGeometry(0.12, 2.6, 5).applyMatrix4(m), color: 0x6b5c90, rough: 0.25, metal: 0.8 });
    }
    root.add(w.solid(...coil));
    return model;
  },
  live({ fx }, v, dt) {
    if (Math.random() >= dt * (1.2 + v.tower.level)) return;
    const m = v.muzzle();
    fx.lightning(m, m.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2.4, -0.6 - Math.random() * 1.2, (Math.random() - 0.5) * 2.4)), 0.035, 0.12, 0.2);
  },
  chain(show, v, points) {
    const { fx } = show;
    const from = v.muzzle();
    let a = from;
    fx.burst(from.x, from.y, from.z, 8, 4, COLORS.storm, { size: 0.14, life: 0.25, end: COLORS.stormEnd, gravity: 2 });
    points.forEach((p, i) => {
      const b = show.enemyAt(p.id) ?? new THREE.Vector3(p.x, 1.1, p.z);
      fx.lightning(a, b, 0.12 - Math.min(0.06, i * 0.011), 0.28);
      if (i === 0) fx.lightning(a, b, 0.05, 0.2, 0.26);
      fx.burst(b.x, b.y, b.z, 14, 8, COLORS.storm, { size: 0.16, life: 0.4, end: COLORS.stormEnd, gravity: 14, bounce: true });
      fx.mark('burn', b.x, b.z, i ? 1 : 1.5, COLORS.storm, { life: 0.45, last: 1.8, end: COLORS.stormEnd, lines: 0.6, soot: 0.45, grow: 0.07, minor: i > 0 });
      if (!i) fx.ring(b.x, b.z, 0.2, 1.7, 0.25, COLORS.storm, 0.4);
      if (i < 3) fx.flash(b.x, b.y + 0.8, b.z, COLORS.storm, 100, 0.2, 11);
      a = b;
    });
    fx.flash(from.x, from.y, from.z, COLORS.storm, 80, 0.2, 12);
    show.play('lightning', from.x);
  },
  smite(show, v, { x, z, r }) {
    const { fx } = show;
    const m = v.muzzle();
    const sky = new THREE.Vector3(x + 3, 26, z - 5);
    const hit = new THREE.Vector3(x, 0.3, z);
    fx.lightning(m, m.clone().addScaledVector(UP, 22), 0.12, 0.25);
    for (const w of [0.24, 0.12, 0.08]) fx.lightning(sky, hit, w, 0.4, 0.12);
    // what is left of it runs along the ground
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283 + Math.random(); fx.lightning(hit, new THREE.Vector3(x + Math.cos(a) * r * 1.5, 0.25, z + Math.sin(a) * r * 1.5), 0.05, 0.22 + Math.random() * 0.3, 0.2); }
    fx.explosion(x, z, r, false, { hot: COLORS.storm, body: COLORS.stormEnd, end: COLORS.stormEnd, mark: 'burn', smoke: COLORS.fumes, rubble: true });
    fx.nova(x, z, 0.3, r * 1.5, 1.6, 0.4, COLORS.storm, COLORS.stormEnd, 0.35);
    fx.shock(x, 0.6, z, r * 2.6, 0.45, 0.9);
    fx.flash(x, 3, z, COLORS.storm, 330, 0.4, 22);
    fx.shake = Math.max(fx.shake, 0.38);
    show.play('smite', x);
  },
};
