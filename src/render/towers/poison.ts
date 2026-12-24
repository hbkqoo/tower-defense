import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Shape } from '../characters';
import { COLORS } from '../fx';
import { around, cyl, hoop, pipe, put, shadowless, turned } from './forms';
import type { Model, ShotLook, TowerLook } from './look';
import type { Workshop } from './workshop';

type RGB = [number, number, number];
const C = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
/** Vapour is lit by nothing, so it needs some light of its own to be seen at night. */
const VAPOUR = { venom: C(0.13, 0.46, 0.05), plague: C(0.24, 0.3, 0.05), acid: C(0.5, 0.36, 0.03) };
const DROPS = { venom: COLORS.venom, plague: C(1.5, 1.9, 0.2), acid: C(3.6, 2.3, 0.05) };
/** what the drops fade to */
const DREGS = { venom: COLORS.venomEnd, plague: C(0.22, 0.34, 0.02), acid: C(0.8, 0.38, 0.01) };
const FLY = C(0.004, 0.004, 0.003);
const BOIL = ['boil0', 'boil1'];
const PUMP = ['pump0', 'pump1'];

const IRON = 0x4b4a58;
const BONE = 0xdccfae;
const COPPER = 0xb5673a;
const WOOD = 0x6a4426;
const FOAM = 0x86d436;
const brew = (w: Workshop, g: THREE.BufferGeometry, sour = false) => (sour ? w.energy(g, [0.2, 0.3, 0], [1.05, 1.15, 0.02]) : w.energy(g, [0.012, 0.09, 0.006], [0.22, 0.85, 0.03]));

/** A round flask with a cork, standing on y = 0; the lower part is full. */
function flaskShapes(w: Workshop, r: number, core: RGB, edge: RGB): THREE.Object3D[] {
  return [
    shadowless(w.crystal(new THREE.IcosahedronGeometry(r, 1).translate(0, r, 0), core, edge)),
    w.solid({ geometry: cyl(r * 0.3, r * 0.42, r * 0.9, 6).translate(0, r * 2.2, 0), color: 0xa8d8a0, rough: 0.2, glow: 0.12 }, { geometry: cyl(r * 0.36, r * 0.3, r * 0.45, 6).translate(0, r * 2.8, 0), color: 0xa9773f, glow: 0.1 }),
  ];
}

/** The pot, its boiling content and what runs over its edge. y = where it stands, k = size. */
function cauldron(w: Workshop, root: THREE.Object3D, y: number, k: number): number {
  const rim = y + 1.36 * k;
  const iron: Shape[] = [
    { geometry: turned([[0, 0], [0.55, 0.02], [0.95, 0.3], [1.08, 0.66], [0.98, 1.0], [0.9, 1.14]], 12).scale(k, k, k).translate(0, y, 0), color: IRON, rough: 0.55, metal: 0.25, glow: 0.05 },
    { geometry: turned([[0.9, 1.12], [1.06, 1.24], [1.06, 1.38], [0.9, 1.4], [0.86, 1.05]], 12).scale(k, k, k).translate(0, y, 0), color: 0x6d6b7c, rough: 0.5, metal: 0.2, glow: 0.09 },
    ...around(3, 0.72 * k, (x, z, a): Shape => ({ geometry: put(cyl(0.09, 0.14, 0.42, 5), x, y + 0.02, z, 0.25, a, 0), color: IRON, rough: 0.55, metal: 0.25 })),
    ...[-1, 1].map((s): Shape => ({ geometry: put(new THREE.TorusGeometry(0.24 * k, 0.055, 5, 10), s * 1.12 * k, y + 0.98 * k, 0, 0, 0, s * 0.35), color: COPPER, rough: 0.4, metal: 0.3, glow: 0.06 })),
  ];
  // where it boils over: a heap of foam at the rim and a stream down the belly
  const foam = [[0.35, 0.62], [2.5, 0.8], [4.4, 0.5]].flatMap(([from, l]): Shape[] => {
    const at = (da: number, r: number, h: number, size: number, stretch = 1): Shape => { const a = from + da; return { geometry: put(new THREE.IcosahedronGeometry(size * k, 0).scale(1, stretch, stretch > 1 ? 0.6 : 1), Math.sin(a) * r * k, y + h * k, Math.cos(a) * r * k, 0, a), color: FOAM, rough: 0.4, glow: 0.42 }; };
    return [at(-0.27, 0.84, 1.32, 0.17), at(0, 0.9, 1.36, 0.24), at(0.25, 0.82, 1.32, 0.15), at(0, 1.05, 1.24 - l / 2, 0.14, 1 + l * 2.4), at(0, 1.1, 1.18 - l, 0.16, 1.2)];
  });
  root.add(w.solid(...iron, ...foam), brew(w, new THREE.CircleGeometry(0.88 * k, 12).rotateX(-Math.PI / 2).translate(0, rim - 0.13 * k, 0)));
  return rim;
}

/** Two groups of bubbles that swell and burst in turn. */
function boil(w: Workshop, model: Model, y: number, r: number, sour = false): void {
  [[[0.1, 0.35, 0.26], [-0.45, 0.2, 0.15], [0.42, -0.2, 0.17]], [[-0.3, -0.3, 0.24], [0.5, 0.25, 0.15], [-0.1, 0.02, 0.18]]].forEach((spots, i) => {
    const part = new THREE.Group();
    part.position.y = y;
    for (const [x, z, s] of spots) part.add(w.crystal(new THREE.IcosahedronGeometry(s * r, 1).scale(1, 0.8, 1).translate(x * r, 0, z * r), sour ? [0.5, 0.55, 0] : [0.05, 0.42, 0.02], sour ? [1.6, 1.7, 0.05] : [0.45, 1.5, 0.08]));
    model.root.add(shadowless(part));
    model.parts[BOIL[i]] = part;
  });
}

/** Flasks that hang from beams over the battlements. */
function rack(w: Workshop, root: THREE.Object3D, top: number, angles: number[], r: number): void {
  for (const a of angles) {
    const g = new THREE.Group();
    g.add(w.solid({ geometry: put(cyl(0.07, 0.07, 1.15, 5), 0, 0.12, 1.35, Math.PI / 2 - 0.12), color: WOOD, rough: 0.8, glow: 0.06 }, { geometry: cyl(0.025, 0.025, 0.5, 4).translate(0, -0.05, 1.78), color: 0xb09a70, glow: 0.08 }));
    const f = new THREE.Group();
    f.position.set(0, -0.2 - r * 3, 1.78);
    f.add(...flaskShapes(w, r, [0.02, 0.3, 0.01], [0.35, 1.35, 0.06]));
    g.add(f);
    g.position.y = top + 0.5;
    g.rotation.y = a;
    root.add(g);
  }
}

/** The plague doctor: hat, mask and cloak, looking to +z. The hat sits far back, so that eyes and beak can be seen from above. */
function doctor(w: Workshop): THREE.Object3D {
  const g = new THREE.Group();
  g.add(w.solid(
    { geometry: turned([[0.84, 0], [0.8, 0.3], [0.56, 0.72], [0.38, 0.95]], 9), color: 0x5a4a55, rough: 0.85, glow: 0.09 },
    { geometry: hoop(0.46, 0.14, 9).translate(0, 0.88, 0), color: 0x7a5c48, rough: 0.8, glow: 0.09 },
    { geometry: new THREE.IcosahedronGeometry(0.56, 1).scale(0.95, 1, 1).translate(0, 1.32, 0.02), color: 0x6b4e3a, rough: 0.7, glow: 0.09 },
    // the beak: thick at the face, bent downwards
    { geometry: put(cyl(0.24, 0.42, 0.85, 7), 0, 1.24, 0.8, Math.PI / 2 + 0.06), color: BONE, rough: 0.55, glow: 0.2 },
    { geometry: put(new THREE.ConeGeometry(0.245, 1.15, 7), 0, 1.02, 1.74, Math.PI / 2 + 0.32), color: BONE, rough: 0.55, glow: 0.2 },
    { geometry: put(hoop(0.43, 0.06, 9), 0, 1.27, 0.42, Math.PI / 2 + 0.06), color: 0x9a6236, rough: 0.6, glow: 0.12 },
    // the hat
    { geometry: put(cyl(0.8, 0.88, 0.09, 12), 0, 1.76, -0.24, -0.34), color: 0x4a4656, rough: 0.75, glow: 0.1 },
    { geometry: put(cyl(0.38, 0.47, 0.62, 10), 0, 2.07, -0.34, -0.34), color: 0x565262, rough: 0.75, glow: 0.1 },
    { geometry: put(cyl(0.485, 0.5, 0.17, 10), 0, 1.88, -0.28, -0.34), color: 0x9aae2a, rough: 0.7, glow: 0.3 },
    ...[-1, 1].map((s): Shape => ({ geometry: put(cyl(0.24, 0.24, 0.12, 8), s * 0.31, 1.52, 0.42, Math.PI / 2 - 0.35, s * 0.5), color: 0xb98a3c, rough: 0.4, metal: 0.2, glow: 0.12 })),
  ), ...[-1, 1].map((s) => w.energy(put(cyl(0.17, 0.17, 0.14, 8), s * 0.315, 1.53, 0.44, Math.PI / 2 - 0.35, s * 0.5), [0.35, 1.3, 0.02], [0.9, 2.2, 0.08])));
  return g;
}
/** A skull with a glow in its eyes, looking to +z; r = size. */
const skull = (w: Workshop, r: number): THREE.Object3D[] => {
  const bone = w.solid({ geometry: w.kit.merged('Halloween/skull').geometry, color: BONE, rough: 0.7, glow: 0.16 });
  const eyes = w.energy(mergeGeometries([-1, 1].map((s) => new THREE.OctahedronGeometry(0.11).translate(s * 0.19, 0.4, 0.37))), [0.35, 1.3, 0.02], [0.9, 2.2, 0.08]);
  for (const m of [bone, eyes]) m.scale.setScalar(r);
  return [bone, eyes];
};

function assemblePlague(w: Workshop, model: Model, top: number): void {
  const { root, parts } = model;
  const rim = cauldron(w, root, top + 0.1, 1.16);
  const turret = new THREE.Group();
  turret.position.y = rim - 0.5;
  turret.add(doctor(w));
  root.add(turret);
  parts.turret = turret;
  model.muzzles = [new THREE.Vector3(0, rim + 0.75, 1.1)];
  // a chain of skulls around the wall
  root.add(...around(6, 1.26, (x, z, a) => { const g = new THREE.Group(); g.add(...skull(w, 0.62)); g.position.set(x, top - 0.12, z); g.rotation.y = a; return g; }, Math.PI / 6));
  // two swarms that circle in opposite directions
  for (let s = 0; s < 2; s++) {
    const swarm = new THREE.Group();
    swarm.position.y = rim + 0.55 + s * 0.5;
    swarm.add(w.solid(...Array.from({ length: 11 }, (_, i): Shape => {
      const a = i * 2.4;
      const r = 1.15 + 0.5 * Math.sin(i * 5.1 + s);
      return { geometry: put(new THREE.OctahedronGeometry(0.075).scale(1, 0.7, 1.6), Math.sin(a) * r, Math.sin(i * 3.7 + s) * 0.55, Math.cos(a) * r, 0, a + 1.57), color: 0x0b0b08, rough: 0.4 };
    })));
    root.add(shadowless(swarm));
    parts[`swarm${s}`] = swarm;
    model.spin.push({ part: `swarm${s}`, speed: s ? -2.1 : 2.7, bob: 0.16 });
  }
}

function assembleAcid(w: Workshop, model: Model, top: number): void {
  const { root, parts } = model;
  const rust = 0x9a5a30;
  const steel = 0x66716a;
  const y = top + 0.6;
  const plates: Shape[] = [
    { geometry: cyl(1.08, 1.22, 0.3, 12).translate(0, y, 0), color: rust, rough: 0.7, metal: 0.2, glow: 0.05 },
    { geometry: cyl(0.8, 0.8, 0.6, 12).translate(0, top + 0.25, 0), color: steel, rough: 0.7, metal: 0.2 },
    { geometry: hoop(0.98, 0.09, 12).translate(0, y + 0.95, 0), color: steel, rough: 0.5, metal: 0.25, glow: 0.05 },
    { geometry: hoop(0.98, 0.11, 12).translate(0, y + 1.78, 0), color: rust, rough: 0.6, metal: 0.2, glow: 0.05 },
    { geometry: turned([[1.0, 0], [0.9, 0.22], [0.5, 0.42], [0.3, 0.46]], 12).translate(0, y + 1.82, 0), color: steel, rough: 0.5, metal: 0.25, glow: 0.05 },
    ...around(6, 0.98, (x, z, a): Shape => ({ geometry: put(new THREE.BoxGeometry(0.13, 1.7, 0.09), x, y + 0.95, z, 0, a), color: rust, rough: 0.65, metal: 0.2, glow: 0.05 }), 0.52),
    // acid that has eaten its way through and runs down the wall
    ...[[0.62, 1.1], [2.7, 0.8], [4.6, 1.3]].flatMap(([a, l]): Shape[] => [0, 1].map((e) => ({ geometry: put(new THREE.IcosahedronGeometry(e ? 0.15 : 0.12, 0).scale(1, e ? 1.1 : 1 + l * 3.4, 0.5), Math.sin(a) * 1.17, top + 0.35 - (e ? l : l / 2), Math.cos(a) * 1.17, 0, a), color: 0xd6dc1c, rough: 0.3, glow: 0.55 }))),
  ];
  // two pumps beside the tank, with pipes into its top
  for (const s of [-1, 1]) {
    plates.push(
      { geometry: cyl(0.3, 0.34, 0.95, 8).translate(s * 1.42, top + 0.25, 0), color: steel, rough: 0.5, metal: 0.25, glow: 0.05 },
      { geometry: hoop(0.33, 0.06, 8).translate(s * 1.42, top + 0.7, 0), color: rust, rough: 0.6, metal: 0.2, glow: 0.05 },
      { geometry: put(new THREE.BoxGeometry(0.75, 0.2, 0.34), s * 1.15, top - 0.18, 0), color: rust, rough: 0.7, glow: 0.05 },
      { geometry: pipe([[s * 1.42, top + 0.4, -0.2], [s * 1.5, top + 1.2, -0.42], [s * 1.35, y + 1.9, -0.45], [s * 0.7, y + 2.05, -0.2]], 0.09), color: COPPER, rough: 0.45, metal: 0.25, glow: 0.06 },
    );
    const piston = new THREE.Group();
    piston.position.set(s * 1.42, top + 0.72, 0);
    piston.add(w.solid({ geometry: cyl(0.09, 0.09, 0.8, 6).translate(0, 0.15, 0), color: 0xb9c0b4, rough: 0.35, metal: 0.3, glow: 0.06 }, { geometry: cyl(0.27, 0.27, 0.16, 8).translate(0, 0.58, 0), color: 0xd0c020, rough: 0.5, glow: 0.2 }));
    root.add(shadowless(piston));
    parts[PUMP[s < 0 ? 0 : 1]] = piston;
  }
  root.add(w.solid(...plates));
  root.add(brew(w, cyl(0.86, 0.86, 1.25, 12).translate(0, y + 0.75, 0), true), w.glass(cyl(0.93, 0.93, 1.62, 12).translate(0, y + 0.97, 0), [0.75, 0.85, 0.35]));
  // the spout on top turns to the enemy
  const turret = new THREE.Group();
  turret.position.y = y + 2.25;
  turret.add(w.solid(
    { geometry: cyl(0.3, 0.38, 0.3, 8), color: rust, rough: 0.6, metal: 0.2, glow: 0.05 },
    { geometry: pipe([[0, 0, 0], [0, 0.45, 0.02], [0, 0.62, 0.35], [0, 0.6, 0.8]], 0.17, 7), color: steel, rough: 0.5, metal: 0.25, glow: 0.06 },
    { geometry: put(cyl(0.36, 0.17, 0.4, 8), 0, 0.6, 0.95, Math.PI / 2), color: 0xd0c020, rough: 0.5, glow: 0.2 },
    { geometry: put(hoop(0.26, 0.05, 8), 0, 0.62, -0.3, Math.PI / 2), color: 0xc0392b, rough: 0.5, glow: 0.15 },
    { geometry: put(cyl(0.05, 0.05, 0.3, 5), 0, 0.62, -0.18, Math.PI / 2), color: steel, rough: 0.5 },
  ), brew(w, put(new THREE.CircleGeometry(0.31, 8), 0, 0.6, 1.13), true));
  root.add(turret);
  parts.turret = turret;
  model.muzzles = [new THREE.Vector3(0, turret.position.y + 0.6, 1.2)];
}

export const poison: TowerLook = {
  accent: 0x6fae2c,
  settle: 4,
  kick: 0.12,
  assemble(w, level, branch) {
    const { root, top } = w.base(level);
    const model: Model = { root, parts: {}, spin: [], muzzles: [], crew: [] };
    if (branch === 'a') { assemblePlague(w, model, top); rack(w, root, top, [Math.PI / 2, -Math.PI / 2], 0.27); return model; }
    if (branch === 'b') { assembleAcid(w, model, top); return model; }
    const k = level === 1 ? 0.95 : 1.08;
    const rim = cauldron(w, root, top + 0.12, k);
    boil(w, model, rim - 0.17 * k, 0.8 * k);
    model.muzzles.push(level === 1 ? new THREE.Vector3(0, rim + 0.4, 0) : new THREE.Vector3(0.3, rim + 0.3, 0.5)); // in front of the still
    if (level === 1) {
      root.add(w.solid({ geometry: put(cyl(0.05, 0.06, 1.9, 5), 0.55, rim + 0.5, -0.45, -0.45, 0, -0.55), color: WOOD, rough: 0.8, glow: 0.08 }));
      rack(w, root, top, [Math.PI / 2, -Math.PI / 2], 0.3);
      return model;
    }
    // the still: a big glass above the pot; its neck carries the vapour over to a flask at the side
    const still = new THREE.Group();
    still.position.set(-0.25, rim + 0.55, -0.62);
    still.add(
      brew(w, new THREE.SphereGeometry(0.56, 10, 5, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.58).translate(0, 0.35, 0)),
      brew(w, new THREE.CircleGeometry(0.54, 10).rotateX(-Math.PI / 2).translate(0, 0.49, 0)),
      w.glass(new THREE.IcosahedronGeometry(0.64, 1).translate(0, 0.35, 0), [0.45, 0.95, 0.4]),
      w.solid(
        { geometry: pipe([[0, 0.85, 0], [0.05, 1.5, 0], [0.55, 1.95, 0.1], [1.3, 1.6, 0.3], [1.9, 0.6, 0.5], [2.03, -0.8, 0.62], [2.03, -1.75, 0.62]], 0.12), color: COPPER, rough: 0.4, metal: 0.25, glow: 0.09 },
        { geometry: hoop(0.3, 0.1, 10).translate(0, 0.92, 0), color: COPPER, rough: 0.4, metal: 0.25, glow: 0.09 },
        ...around(3, 0.5, (x, z, a): Shape => ({ geometry: put(cyl(0.06, 0.06, 1.1, 5), x, -0.42, z, 0.2, a), color: IRON, rough: 0.5, metal: 0.2, glow: 0.06 })),
      ),
    );
    root.add(still);
    rack(w, root, top, [Math.PI / 2, -Math.PI / 2, Math.PI * 0.8, Math.PI * 1.2], 0.34);
    return model;
  },
  live({ fx }, v, dt, now) {
    const { tower: t, parts } = v;
    const sort = t.branch === 'a' ? 'plague' : t.branch === 'b' ? 'acid' : 'venom';
    const y = v.root.position.y + 3.1 + t.level * 0.27;
    for (let i = 0; i < 2; i++) {
      const bubbles = parts[BOIL[i]];
      if (bubbles) { const k = (now * 0.62 + i * 0.5 + t.id * 0.3) % 1; bubbles.scale.setScalar(k < 0.9 ? 0.25 + 0.95 * k ** 0.6 : (1 - k) * 8); }
      const pump = parts[PUMP[i]];
      if (pump) pump.position.y = (v.memo.pump ??= pump.position.y) + 0.22 * Math.sin(now * 3.4 + i * Math.PI) * Math.max(0.4, v.recoil);
    }
    if (Math.random() < dt * (8 + t.level * 2)) { // over the edge and down the wall
      const a = Math.random() * 6.283;
      const s = 0.5 + Math.random() * 0.25;
      fx.smoke.spawn({ x: t.x + Math.sin(a) * 1.05, y: y + 0.95, z: t.z + Math.cos(a) * 1.05, vx: Math.sin(a) * s, vy: 0.35, vz: Math.cos(a) * s, life: 2.6, size: 0.75, endSize: 1.7, color: VAPOUR[sort], alpha: 0.5, gravity: 1.1, drag: 0.55, fadeIn: 0.15 });
    }
    if (Math.random() < dt * 7) fx.glow.spawn({ x: t.x + (Math.random() - 0.5) * 1.3, y: y + 1.1, z: t.z + (Math.random() - 0.5) * 1.3, vy: 0.9, life: 1, size: 0.1, endSize: 0.17, color: DROPS[sort], alpha: 0.5, fadeIn: 0.1 });
  },
  spread({ fx }, from, to) {
    for (const p of to) { // green clouds leap over in an arc, and burst where they come down
      const d = Math.hypot(p.x - from.x, p.z - from.z);
      const T = 0.45 + d * 0.06;
      for (let i = 0; i < 12; i++) { // the first is the head, the others fall behind it as a tail
        const k = 1 - i * 0.045;
        fx.glow.spawn({ x: from.x, y: 1.2, z: from.z, vx: ((p.x - from.x) / T) * k, vy: 7 * T, vz: ((p.z - from.z) / T) * k, gravity: 14, life: T, size: 0.62 - i * 0.04, endSize: 0.5 - i * 0.035, color: DROPS.plague, alpha: 0.45 });
      }
      fx.ring(p.x, p.z, 0.2, 1.1, 0.6, DROPS.plague, 0.6);
    }
  },
};

export const flask: ShotLook = {
  model(w) {
    const g = new THREE.Group();
    const centred = (...m: THREE.Object3D[]) => { const c = new THREE.Group(); for (const o of m) o.position.y -= 0.35; c.add(...m); return c; };
    // in the order of dress(): venom, plague, acid
    g.add(centred(...flaskShapes(w, 0.32, [0.05, 0.6, 0.02], [0.5, 1.9, 0.1])), centred(...skull(w, 0.85)), centred(...flaskShapes(w, 0.34, [0.6, 0.65, 0.01], [1.8, 1.9, 0.1])));
    g.traverse((o) => { o.userData = { fx: new THREE.Vector4(1) }; });
    return g;
  },
  dress(mesh, p) { const kind = p.stats.plague ? 1 : p.stats.acid ? 2 : 0; mesh.children.forEach((c, i) => { c.visible = i === kind; }); },
  arc: 3.2, endY: 0.3, tumble: [8, 0, 3], rate: 70, ribbon: (p) => ({ color: p.stats.acid ? DROPS.acid : p.stats.plague ? DROPS.plague : DROPS.venom, width: 0.26, life: 0.3, strength: 0.8 }),
  trail: ({ fx }, x, y, z, p) => {
    fx.glow.spawn({ x, y, z, life: 0.45, size: 0.26, endSize: 0.05, color: p.stats.acid ? DROPS.acid : p.stats.plague ? DROPS.plague : DROPS.venom, alpha: 0.4 });
    if (Math.random() < 0.3) fx.smoke.spawn({ x, y, z, life: 0.8, size: 0.3, endSize: 0.8, color: p.stats.acid ? VAPOUR.acid : p.stats.plague ? VAPOUR.plague : VAPOUR.venom, alpha: 0.4 });
  },
  fire: (show, _v, _p, m) => show.play('flask', m.x),
  land(show, p, x, z) {
    const { fx } = show;
    const r = p.stats.splash!;
    const sort = p.stats.acid ? 'acid' : p.stats.plague ? 'plague' : 'venom';
    show.play('flask', x);
    const tone = DROPS[sort];
    const end = DREGS[sort];
    fx.mark('splash', x, z, r * 1.05, tone, { life: 1.9, last: 4, end, lines: 0.4, body: 0.06, soot: 0.65, grow: 0.22 });
    fx.nova(x, z, 0.3, r * 1.05, 1.1, 0.45, tone, end, 0.3);
    fx.flames(x, 0.3, z, 9, r * 1.1, 1.1, end, VAPOUR[sort], { life: 0.9, speed: r * 0.9, up: 1.7, alpha: 0.4 });
    fx.shock(x, 0.6, z, r * 1.3, 0.3, 0.35);
    fx.flash(x, 1.8, z, tone, 46, 0.4, 10);
    fx.puff(x, 0.35, z, 7, r * 0.95, 0.95, VAPOUR[sort], 0.34);
    if (sort === 'acid') { // thin and heavy: it splashes high, falls back and goes on hissing
      fx.burst(x, 0.4, z, 30, 6.5, DROPS.acid, { size: 0.2, life: 0.75, gravity: 15, up: 3.5, end, bounce: true });
      fx.later(0.25, () => fx.mark('burn', x, z, r * 0.7, DROPS.acid, { life: 1.4, last: 4, end, lines: 0.5, soot: 0.8, grow: 0.5, minor: true }));
      for (let i = 0; i < 14 * fx.density; i++) { const a = Math.random() * 6.283; const d = r * Math.sqrt(Math.random()); fx.glow.spawn({ x: x + Math.sin(a) * d, y: 0.2, z: z + Math.cos(a) * d, vy: 0.5 + Math.random(), life: 0.7 + Math.random() * 1.1, size: 0.12, endSize: 0.03, color: DROPS.acid, fadeIn: 0.6 }); }
    } else fx.burst(x, 0.5, z, 26, 6.5, tone, { size: 0.2, life: 0.6, gravity: 13, up: 1.5, end, bounce: true });
    if (sort === 'plague') fx.wisp(x, 0.8, z, tone, 1, 0.6);
    if (sort === 'plague') for (let i = 0; i < 8; i++) fx.smoke.spawn({ x: x + (Math.random() - 0.5) * r, y: 0.7 + Math.random(), z: z + (Math.random() - 0.5) * r, vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.3) * 1.5, vz: (Math.random() - 0.5) * 3, life: 0.9, size: 0.2, endSize: 0.2, color: FLY, alpha: 1 });
    // what stays on the ground for a while
    for (let i = 0; i < 9 * fx.density; i++) {
      const a = Math.random() * 6.283;
      const d = r * 0.8 * Math.sqrt(Math.random());
      fx.smoke.spawn({ x: x + Math.sin(a) * d, y: 0.3, z: z + Math.cos(a) * d, vx: Math.sin(a) * 0.25, vy: 0.08, vz: Math.cos(a) * 0.25, life: 2.2 + Math.random() * 1.2, size: 1, endSize: 2.1, color: VAPOUR[sort], alpha: 0.24, drag: 0.4, fadeIn: 0.12 });
    }
  },
};
