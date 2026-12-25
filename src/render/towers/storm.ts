import * as THREE from 'three/webgpu';
import type { Shape } from '../characters';
import { COLORS } from '../fx';
import { around, cyl, hoop, pipe, put } from './forms';
import type { Model, TowerLook } from './look';

type V3 = [number, number, number];
const UP = new THREE.Vector3(0, 1, 0);
const DARK = 0x3b3640;
const IRON = 0x54486a;
const LILAC = 0x8a78c0;
const STEEL = 0x8fa6b8;
const COPPER = 0xd07a38;
/** light of the static path */
const STATIC = new THREE.Color(0.7, 3.1, 3.7);
const STATIC_END = new THREE.Color(0.08, 0.7, 0.9);

const metal = (geometry: THREE.BufferGeometry, color = IRON, glow = 0): Shape => ({ geometry, color, rough: 0.3, metal: glow ? 0.35 : 0.8, glow });

export const storm: TowerLook = {
  accent: 0x7d4be0,
  assemble(w, level, branch) {
    const { root, top } = w.base(level);
    const orb = new THREE.Group();
    root.add(orb);
    const model: Model = { root, parts: { orb }, spin: [{ part: 'orb', speed: 1.4, bob: 0.08 }], muzzles: [orb.position], crew: [] };
    const ball = (r: number) => (branch === 'c' ? w.energy(new THREE.IcosahedronGeometry(r, 3), [0.05, 0.7, 1.1], [2.2, 5.2, 5.6]) : w.energy(new THREE.IcosahedronGeometry(r, 3), [0.5, 0.15, 1.8], [3.4, 2.8, 7]));
    /** glowing ends of rods and poles */
    const bulbs = (r: number, at: V3[]) => { for (const p of at) root.add(branch === 'c' ? w.energy(new THREE.IcosahedronGeometry(r, 1).translate(...p), [0.05, 0.6, 0.9], [1.8, 4.2, 4.6]) : w.energy(new THREE.IcosahedronGeometry(r, 1).translate(...p), [0.45, 0.12, 1.5], [2.2, 1.5, 4.6])); };

    if (branch === 'c') { // horseshoe magnets wound with copper; they keep pieces of iron in the air
      const big = level === 3;
      const [r, t, arm] = big ? [0.84, 0.2, 0.85] : [0.66, 0.18, 0.62];
      const y = top + (big ? 0.62 : 0.5) + r + t;
      const tip = y + arm;
      const frame: Shape[] = [
        metal(cyl(0.62, 0.8, 0.22, 8).translate(0, top + 0.1, 0), IRON, 0.12), metal(cyl(0.3, 0.46, y - r - top, 8).translate(0, (top + y - r) / 2, 0), DARK, 0.12),
        ...(big ? [0, 1, 2] : [0, 1]).map((i) => metal(hoop(0.5 - i * 0.05, 0.075, 12).translate(0, top + 0.28 + i * 0.16, 0), COPPER, 0.2)),
      ];
      const poles: V3[] = [];
      for (const turn of big ? [0, Math.PI / 2] : [0]) {
        frame.push(metal(new THREE.TorusGeometry(r, t, 6, 14, Math.PI).rotateX(Math.PI).rotateY(turn).translate(0, y, 0), 0x46607e, 0.16));
        for (const s of [-1, 1]) {
          const [x, z] = [Math.cos(turn) * r * s, -Math.sin(turn) * r * s];
          frame.push(
            metal(cyl(t, t, arm, 6).translate(x, y + arm / 2, z), 0x46607e, 0.16), metal(cyl(t * 1.12, t * 1.12, 0.26, 6).translate(x, tip + 0.1, z), 0xe4f2f6, 0.7),
            ...(big ? [0, 1, 2, 3] : [0, 1, 2]).map((i) => metal(hoop(t * 1.12, 0.065, 10).translate(x, y + 0.02 + i * 0.15, z), COPPER, 0.22)),
          );
          poles.push([x, tip + 0.3, z]);
        }
      }
      root.add(w.solid(...frame));
      bulbs(0.13, poles);
      orb.position.y = tip - (big ? 0.1 : 0.05);
      orb.add(ball(big ? 0.42 : 0.27));
      const scraps = new THREE.Group();
      scraps.position.y = y + (big ? 0.25 : 0.1);
      const n = big ? 9 : 5;
      scraps.add(w.solid(...around(n, big ? 1.55 : 1.28, (x, z, a, i) => metal(put(i % 3 ? new THREE.BoxGeometry(0.34, 0.46, 0.07) : new THREE.OctahedronGeometry(0.2), x, Math.sin(i * 2.4) * (big ? 0.42 : 0.24), z, 0.35 * Math.sin(i * 5), a, 0.5 * Math.cos(i * 3)), STEEL, 0.3))));
      root.add(scraps);
      model.parts.scraps = scraps;
      model.spin.push({ part: 'scraps', speed: big ? 0.9 : 0.6, bob: 0.1 });
      return model;
    }

    if (level === 2 && branch === 'b') { // one mast, taller than anything around it
      const mast = top + 1.75;
      root.add(w.solid(
        metal(cyl(0.12, 0.24, 1.9, 6).translate(0, top + 0.85, 0), DARK, 0.1), metal(new THREE.ConeGeometry(0.13, 1.5, 5).translate(0, mast + 1.35, 0), LILAC, 0.45),
        ...[0, 1, 2].map((i) => metal(pipe([[0, 0, 1.0], [0, 0.55, 0.62], [0, 1.3, 0.14]], 0.075).rotateY((i / 3) * Math.PI * 2).translate(0, top, 0), 0x6b5c90, 0.12)),
        ...[0, 1, 2].map((i) => metal(hoop(0.3 - i * 0.05, 0.06, 12).translate(0, top + 1.05 + i * 0.17, 0), IRON, 0.12)),
        ...[-1, 1].map((s) => metal(pipe([[s * 0.1, mast - 0.45, 0], [s * 0.7, mast - 0.25, 0], [s * 0.74, mast + 0.55, 0]], 0.075), LILAC, 0.35)),
        ...[-1, 1].map((s) => metal(new THREE.ConeGeometry(0.13, 0.6, 5).translate(s * 0.74, mast + 0.8, 0), LILAC, 0.45)),
      ));
      orb.position.y = mast + 0.2;
      orb.add(ball(0.42));
      bulbs(0.13, [[0, mast + 2.12, 0]]);
      return model;
    }

    const rings = level + 1;
    const coil: Shape[] = Array.from({ length: rings }, (_, i) => metal(new THREE.TorusGeometry(0.72 - i * 0.12, 0.09, 6, 16).rotateX(Math.PI / 2).translate(0, top + 0.25 + i * 0.38, 0)));
    coil.push(metal(cyl(0.12, 0.26, rings * 0.4 + 0.5).translate(0, top + rings * 0.19 + 0.1, 0), DARK));
    const r = branch === 'a' ? (level === 3 ? 0.72 : 0.46) : 0.36 + level * 0.06;
    orb.position.y = top + rings * 0.38 + 0.55 + r * 0.5;
    orb.add(ball(r));
    const loop = (name: string, radius: number, tilt: number, speed: number): void => {
      const g = new THREE.Group();
      g.position.y = orb.position.y;
      g.add(w.solid(metal(new THREE.TorusGeometry(radius, 0.05, 6, 28).rotateX(Math.PI / 2 + tilt), LILAC, level === 3 ? 0 : 0.15)));
      root.add(g);
      model.parts[name] = g;
      model.spin.push({ part: name, speed });
    };
    if (branch === 'a' && level === 3) {
      loop('inner', 1.12, 0.5, 1.8);
      loop('outer', 1.12, -0.7, -1.3);
      // conductors on the parapet, below the whirling hoops
      const posts = around(6, 1.0, (x, z) => [x, z] as const, Math.PI / 6);
      coil.push(...posts.flatMap(([x, z]) => [metal(cyl(0.05, 0.1, 0.8, 5).translate(x, top + 0.35, z), LILAC, 0.12), metal(hoop(0.12, 0.04, 8).translate(x, top + 0.5, z), IRON, 0.1)]));
      bulbs(0.13, posts.map(([x, z]) => [x, top + 0.85, z]));
    } else if (branch === 'a') { // a fork carries the eye and the one hoop around it
      loop('inner', 0.78, 0.6, 1.6);
      const o = orb.position.y - top;
      coil.push(...[-1, 1].map((s) => metal(pipe([[s * 0.35, top + 0.15, 0], [s * 1.0, top + 0.6, 0], [s * 1.12, top + o * 0.75, 0], [s * 0.98, top + o + 0.35, 0]], 0.08), LILAC, 0.15)));
      bulbs(0.15, [-1, 1].map((s) => [s * 0.96, top + o + 0.45, 0]));
    }
    if (branch === 'b') {
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.785;
        const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-Math.sin(a) * 0.16, 0, Math.cos(a) * 0.16)).setPosition(Math.cos(a) * 0.85, top + 1.1, Math.sin(a) * 0.85);
        coil.push(metal(new THREE.ConeGeometry(0.12, 2.6, 5).applyMatrix4(m), 0x6b5c90));
      }
      // spears on a ring around the orb, and the mast that calls the lightning down
      coil.push(metal(hoop(0.9, 0.06, 20, 1.6).translate(0, top + 1.05, 0), LILAC, 0.14), metal(new THREE.ConeGeometry(0.11, 1.7, 5).translate(0, orb.position.y + 1.25, 0), LILAC, 0.25));
      coil.push(...[0, 1, 2, 3].flatMap((i) => [pipe([[0, 1.05, 0.9], [0, 1.45, 1.12], [0, 2.7, 1.0]], 0.06), new THREE.ConeGeometry(0.11, 0.7, 5).translate(0, 2.95, 1.0)].map((g) => metal(g.rotateY((i / 4) * Math.PI * 2).translate(0, top, 0), LILAC, 0.2))));
      bulbs(0.12, [[0, orb.position.y + 2.12, 0]]);
    }
    root.add(w.solid(...coil));
    return model;
  },
  live({ fx }, v, dt) {
    const { level, stats } = v.tower;
    if (Math.random() >= dt * (1.2 + level)) return;
    const m = v.muzzle();
    const reach = stats.stun ? 1.8 : 2.4;
    fx.lightning(m, m.clone().add(new THREE.Vector3((Math.random() - 0.5) * reach, stats.stun ? (Math.random() - 0.7) * 0.8 : -0.6 - Math.random() * 1.2, (Math.random() - 0.5) * reach)), 0.035, 0.12, 0.2, stats.stun ? STATIC : COLORS.storm);
  },
  chain(show, v, points) {
    const { fx } = show;
    const { stun } = v.tower.stats;
    const [hot, end] = stun ? [STATIC, STATIC_END] : [COLORS.storm, COLORS.stormEnd];
    const width = v.tower.level === 2 ? 0.095 : 0.12;
    const glare = stun ? 55 : 100; // cyan is much brighter to the eye than violet
    const from = v.muzzle();
    let a = from;
    fx.burst(from.x, from.y, from.z, 8, 4, hot, { size: 0.14, life: 0.25, end, gravity: 2 });
    points.forEach((p, i) => {
      const b = show.enemyAt(p.id) ?? new THREE.Vector3(p.x, 1.1, p.z);
      fx.lightning(a, b, width - Math.min(0.06, i * 0.011), 0.28, 0.14, hot);
      if (i === 0) fx.lightning(a, b, 0.05, 0.2, 0.26, hot);
      fx.burst(b.x, b.y, b.z, 14, 8, hot, { size: 0.16, life: 0.4, end, gravity: 14, bounce: true });
      fx.mark('burn', b.x, b.z, i ? 1 : 1.5, hot, { life: 0.45, last: 1.8, end, lines: 0.6, soot: 0.45, grow: 0.07, minor: i > 0 });
      if (stun) { // the current runs in a circle around the feet for as long as it paralyses
        const at = around(4, 0.75, (x, z) => new THREE.Vector3(b.x + x, 0.32, b.z + z), Math.random() * 6);
        for (const k of [0, 2]) fx.lightning(at[k], at[k + 1], 0.036, stun + 0.1, 0.26, hot);
        fx.slash(b.x, 0.35, b.z, Math.random() * 6, 6.6, 0.85, hot, { width: 0.2, life: stun + 0.15 });
        fx.ring(b.x, b.z, 0.95, 0.8, stun + 0.1, STATIC, 0.4);
      } else if (!i) fx.ring(b.x, b.z, 0.2, 1.7, 0.25, hot, 0.4);
      if (i < 3) fx.flash(b.x, b.y + 0.8, b.z, hot, glare, 0.2, 11);
      a = b;
    });
    fx.flash(from.x, from.y, from.z, hot, glare * 0.8, 0.2, 12);
    show.play('lightning', from.x);
  },
  smite(show, v, { x, z, r }) {
    const { fx } = show;
    const big = v.tower.level === 3;
    const m = v.muzzle();
    const sky = new THREE.Vector3(x + 3, 26, z - 5);
    const hit = new THREE.Vector3(x, 0.3, z);
    fx.lightning(m, m.clone().addScaledVector(UP, 22), big ? 0.12 : 0.07, 0.25);
    for (const w of big ? [0.24, 0.12, 0.08] : [0.13, 0.06]) fx.lightning(sky, hit, w, big ? 0.4 : 0.3, 0.12);
    // what is left of it runs along the ground
    const arms = big ? 6 : 3;
    for (let i = 0; i < arms; i++) { const a = (i / arms) * 6.283 + Math.random(); fx.lightning(hit, new THREE.Vector3(x + Math.cos(a) * r * 1.5, 0.25, z + Math.sin(a) * r * 1.5), 0.05, 0.22 + Math.random() * 0.3, 0.2); }
    fx.explosion(x, z, big ? r : r * 0.8, false, { hot: COLORS.storm, body: COLORS.stormEnd, end: COLORS.stormEnd, mark: 'burn', smoke: COLORS.fumes, rubble: big });
    if (big) fx.nova(x, z, 0.3, r * 1.5, 1.6, 0.4, COLORS.storm, COLORS.stormEnd, 0.35);
    fx.shock(x, 0.6, z, r * (big ? 2.6 : 1.8), 0.45, big ? 0.9 : 0.5);
    fx.flash(x, 3, z, COLORS.storm, big ? 330 : 170, big ? 0.4 : 0.3, big ? 22 : 16);
    fx.shake = Math.max(fx.shake, big ? 0.38 : 0.16);
    show.play('smite', x);
  },
};
