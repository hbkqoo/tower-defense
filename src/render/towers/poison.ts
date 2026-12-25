import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { TowerStats } from '../../sim/config';
import type { Shape } from '../characters';
import { COLORS } from '../fx';
import type { Show } from '../show';
import { around, cyl, hoop, pipe, put, shadowless, turned } from './forms';
import type { Model, ShotLook, TowerLook } from './look';
import type { Workshop } from './workshop';

type RGB = [number, number, number];
const C = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
/** What is in the bottle: that of level 1, then those of path a, b and c. */
type Sort = 'venom' | 'plague' | 'acid' | 'bog';
const SORTS: Sort[] = ['venom', 'plague', 'acid', 'bog'];
const sortOf = (s: TowerStats): Sort => (s.plague ? 'plague' : s.acid ? 'acid' : s.zoneTime ? 'bog' : 'venom');
/** Vapour is lit by nothing, so it needs some light of its own to be seen at night. */
const VAPOUR = { venom: C(0.13, 0.46, 0.05), plague: C(0.24, 0.3, 0.05), acid: C(0.5, 0.36, 0.03), bog: C(0.04, 0.3, 0.19) };
const DROPS = { venom: COLORS.venom, plague: C(1.5, 1.9, 0.2), acid: C(3.6, 2.3, 0.05), bog: C(0.12, 2.5, 1.25) };
/** what the drops fade to */
const DREGS = { venom: COLORS.venomEnd, plague: C(0.22, 0.34, 0.02), acid: C(0.8, 0.38, 0.01), bog: C(0.01, 0.38, 0.22) };
const SPORE = C(1.9, 0.4, 2.6);
const SPORE_END = C(0.4, 0.04, 0.6);
const MUD = C(0.075, 0.1, 0.05);
const FLY = C(0.004, 0.004, 0.003);
const BOIL = ['boil0', 'boil1'];
const PUMP = ['pump0', 'pump1'];

const IRON = 0x4b4a58;
const BONE = 0xdccfae;
const COPPER = 0xb5673a;
const WOOD = 0x6a4426;
const FOAM = { venom: 0x86d436, plague: 0x86d436, acid: 0xd6dc1c, bog: 0x2fae80 };
const BREW: Record<Sort, [RGB, RGB]> = { venom: [[0.012, 0.09, 0.006], [0.22, 0.85, 0.03]], plague: [[0.012, 0.09, 0.006], [0.22, 0.85, 0.03]], acid: [[0.2, 0.3, 0], [1.05, 1.15, 0.02]], bog: [[0.004, 0.07, 0.05], [0.03, 0.72, 0.42]] };
const BUBBLE: Record<Sort, [RGB, RGB]> = { venom: [[0.05, 0.42, 0.02], [0.45, 1.5, 0.08]], plague: [[0.05, 0.42, 0.02], [0.45, 1.5, 0.08]], acid: [[0.5, 0.55, 0], [1.6, 1.7, 0.05]], bog: [[0.01, 0.35, 0.22], [0.1, 1.4, 0.8]] };
const brew = (w: Workshop, g: THREE.BufferGeometry, sort: Sort = 'venom') => w.energy(g, ...BREW[sort]);

/** A round flask with a cork, standing on y = 0; the lower part is full. */
function flaskShapes(w: Workshop, r: number, core: RGB, edge: RGB): THREE.Object3D[] {
  return [
    shadowless(w.crystal(new THREE.IcosahedronGeometry(r, 1).translate(0, r, 0), core, edge)),
    w.solid({ geometry: cyl(r * 0.3, r * 0.42, r * 0.9, 6).translate(0, r * 2.2, 0), color: 0xa8d8a0, rough: 0.2, glow: 0.12 }, { geometry: cyl(r * 0.36, r * 0.3, r * 0.45, 6).translate(0, r * 2.8, 0), color: 0xa9773f, glow: 0.1 }),
  ];
}

/** The pot, its boiling content and what runs over its edge. y = where it stands, k = size. */
function cauldron(w: Workshop, root: THREE.Object3D, y: number, k: number, sort: Sort = 'venom'): number {
  const rim = y + 1.36 * k;
  const iron: Shape[] = [
    { geometry: turned([[0, 0], [0.55, 0.02], [0.95, 0.3], [1.08, 0.66], [0.98, 1.0], [0.9, 1.14]], 12).scale(k, k, k).translate(0, y, 0), color: IRON, rough: 0.55, metal: 0.25, glow: 0.05 },
    { geometry: turned([[0.9, 1.12], [1.06, 1.24], [1.06, 1.38], [0.9, 1.4], [0.86, 1.05]], 12).scale(k, k, k).translate(0, y, 0), color: 0x6d6b7c, rough: 0.5, metal: 0.2, glow: 0.09 },
    ...around(3, 0.72 * k, (x, z, a): Shape => ({ geometry: put(cyl(0.09, 0.14, 0.42, 5), x, y + 0.02, z, 0.25, a, 0), color: IRON, rough: 0.55, metal: 0.25 })),
    ...[-1, 1].map((s): Shape => ({ geometry: put(new THREE.TorusGeometry(0.24 * k, 0.055, 5, 10), s * 1.12 * k, y + 0.98 * k, 0, 0, 0, s * 0.35), color: COPPER, rough: 0.4, metal: 0.3, glow: 0.06 })),
  ];
  // where it boils over: a heap of foam at the rim and a stream down the belly
  const foam = [[0.35, 0.62], [2.5, 0.8], [4.4, 0.5]].flatMap(([from, l]): Shape[] => {
    const at = (da: number, r: number, h: number, size: number, stretch = 1): Shape => { const a = from + da; return { geometry: put(new THREE.IcosahedronGeometry(size * k, 0).scale(1, stretch, stretch > 1 ? 0.6 : 1), Math.sin(a) * r * k, y + h * k, Math.cos(a) * r * k, 0, a), color: FOAM[sort], rough: 0.4, glow: 0.42 }; };
    return [at(-0.27, 0.84, 1.32, 0.17), at(0, 0.9, 1.36, 0.24), at(0.25, 0.82, 1.32, 0.15), at(0, 1.05, 1.24 - l / 2, 0.14, 1 + l * 2.4), at(0, 1.1, 1.18 - l, 0.16, 1.2)];
  });
  root.add(w.solid(...iron, ...foam), brew(w, new THREE.CircleGeometry(0.88 * k, 12).rotateX(-Math.PI / 2).translate(0, rim - 0.13 * k, 0), sort));
  return rim;
}

/** Two groups of bubbles that swell and burst in turn. */
function boil(w: Workshop, model: Model, y: number, r: number, sort: Sort = 'venom', parent: THREE.Object3D = model.root): void {
  [[[0.1, 0.35, 0.26], [-0.45, 0.2, 0.15], [0.42, -0.2, 0.17]], [[-0.3, -0.3, 0.24], [0.5, 0.25, 0.15], [-0.1, 0.02, 0.18]]].forEach((spots, i) => {
    const part = new THREE.Group();
    part.position.y = y;
    for (const [x, z, s] of spots) part.add(w.crystal(new THREE.IcosahedronGeometry(s * r, 1).scale(1, 0.8, 1).translate(x * r, 0, z * r), ...BUBBLE[sort]));
    parent.add(shadowless(part));
    model.parts[BOIL[i]] = part;
  });
}

/** Flasks that hang from beams over the battlements. */
function rack(w: Workshop, root: THREE.Object3D, top: number, angles: number[], r: number, core: RGB = [0.02, 0.3, 0.01], edge: RGB = [0.35, 1.35, 0.06]): void {
  for (const a of angles) {
    const g = new THREE.Group();
    g.add(w.solid({ geometry: put(cyl(0.07, 0.07, 1.15, 5), 0, 0.12, 1.35, Math.PI / 2 - 0.12), color: WOOD, rough: 0.8, glow: 0.06 }, { geometry: cyl(0.025, 0.025, 0.5, 4).translate(0, -0.05, 1.78), color: 0xb09a70, glow: 0.08 }));
    const f = new THREE.Group();
    f.position.set(0, -0.2 - r * 3, 1.78);
    f.add(...flaskShapes(w, r, core, edge));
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

function assemblePlague(w: Workshop, model: Model, top: number, full: boolean): void {
  const { root, parts } = model;
  const rim = cauldron(w, root, top + 0.1, full ? 1.16 : 1.02);
  const turret = new THREE.Group();
  root.add(turret);
  parts.turret = turret;
  if (full) {
    turret.position.y = rim - 0.5;
    turret.add(doctor(w));
    model.muzzles = [new THREE.Vector3(0, rim + 0.75, 1.1)];
  } else { // no doctor yet: a giant's skull simmers in the pot and spits
    turret.position.y = rim - 0.3;
    const giant = new THREE.Group();
    // slime runs over its crown
    giant.add(...skull(w, 1.65), w.solid(...[[0, 1.42, -0.1, 0.46, 0.5], [0.34, 1.26, 0.2, 0.27, 1.1], [-0.38, 1.2, -0.12, 0.28, 1.4], [0.12, 1.22, -0.5, 0.3, 1.3], [-0.12, 1.3, 0.36, 0.2, 0.9]].map(([x, y, z, s, tall]): Shape => ({ geometry: new THREE.IcosahedronGeometry(s, 1).scale(1, tall, 1).translate(x, y, z), color: FOAM.plague, rough: 0.4, glow: 0.42 }))));
    giant.rotation.x = -0.18;
    turret.add(giant);
    model.muzzles = [new THREE.Vector3(0, rim + 0.3, 0.9)];
  }
  // a chain of skulls around the wall
  root.add(...around(full ? 6 : 3, 1.26, (x, z, a) => { const g = new THREE.Group(); g.add(...skull(w, 0.62)); g.position.set(x, top - 0.12, z); g.rotation.y = a; return g; }, Math.PI / 6));
  // swarms that circle in opposite directions
  for (let s = 0; s < (full ? 2 : 1); s++) {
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
  root.add(brew(w, cyl(0.86, 0.86, 1.25, 12).translate(0, y + 0.75, 0), 'acid'), w.glass(cyl(0.93, 0.93, 1.62, 12).translate(0, y + 0.97, 0), [0.75, 0.85, 0.35]));
  // the spout on top turns to the enemy
  const turret = new THREE.Group();
  turret.position.y = y + 2.25;
  turret.add(w.solid(
    { geometry: cyl(0.3, 0.38, 0.3, 8), color: rust, rough: 0.6, metal: 0.2, glow: 0.05 },
    { geometry: pipe([[0, 0, 0], [0, 0.45, 0.02], [0, 0.62, 0.35], [0, 0.6, 0.8]], 0.17, 7), color: steel, rough: 0.5, metal: 0.25, glow: 0.06 },
    { geometry: put(cyl(0.36, 0.17, 0.4, 8), 0, 0.6, 0.95, Math.PI / 2), color: 0xd0c020, rough: 0.5, glow: 0.2 },
    { geometry: put(hoop(0.26, 0.05, 8), 0, 0.62, -0.3, Math.PI / 2), color: 0xc0392b, rough: 0.5, glow: 0.15 },
    { geometry: put(cyl(0.05, 0.05, 0.3, 5), 0, 0.62, -0.18, Math.PI / 2), color: steel, rough: 0.5 },
  ), brew(w, put(new THREE.CircleGeometry(0.31, 8), 0, 0.6, 1.13), 'acid'));
  root.add(turret);
  parts.turret = turret;
  model.muzzles = [new THREE.Vector3(0, turret.position.y + 0.6, 1.2)];
}

/** A pot with a glass still above it, whose neck carries the vapour over to a flask at the side. */
function assembleStill(w: Workshop, model: Model, top: number): void {
  const { root } = model;
  const k = 1.08;
  const rim = cauldron(w, root, top + 0.12, k, 'acid');
  boil(w, model, rim - 0.17 * k, 0.8 * k, 'acid');
  model.muzzles = [new THREE.Vector3(0.3, rim + 0.3, 0.5)]; // in front of the still
  const still = new THREE.Group();
  still.position.set(-0.25, rim + 0.55, -0.62);
  still.add(
    brew(w, new THREE.SphereGeometry(0.56, 10, 5, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.58).translate(0, 0.35, 0), 'acid'),
    brew(w, new THREE.CircleGeometry(0.54, 10).rotateX(-Math.PI / 2).translate(0, 0.49, 0), 'acid'),
    w.glass(new THREE.IcosahedronGeometry(0.64, 1).translate(0, 0.35, 0), [0.75, 0.85, 0.35]),
    w.solid(
      { geometry: pipe([[0, 0.85, 0], [0.05, 1.5, 0], [0.55, 1.95, 0.1], [1.3, 1.6, 0.3], [1.9, 0.6, 0.5], [2.03, -0.8, 0.62], [2.03, -1.75, 0.62]], 0.12), color: COPPER, rough: 0.4, metal: 0.25, glow: 0.09 },
      { geometry: hoop(0.3, 0.1, 10).translate(0, 0.92, 0), color: COPPER, rough: 0.4, metal: 0.25, glow: 0.09 },
      ...around(3, 0.5, (x, z, a): Shape => ({ geometry: put(cyl(0.06, 0.06, 1.1, 5), x, -0.42, z, 0.2, a), color: IRON, rough: 0.5, metal: 0.2, glow: 0.06 })),
    ),
  );
  root.add(still);
  rack(w, root, top, [Math.PI / 2, -Math.PI / 2, Math.PI * 0.8, Math.PI * 1.2], 0.34, [0.4, 0.42, 0.01], [1.5, 1.5, 0.08]);
}

const CAP = 0x9a3fc0;
const MOSS = 0x4f7f3a;
const BOGWOOD = 0x54402c;
/** A toadstool that leans outwards in the direction `a`; h = height, r = size of its cap. */
function toadstool(x: number, y: number, z: number, h: number, r: number, a = 0): Shape[] {
  const lean = 0.16 * h;
  const [tx, ty, tz] = [x + Math.sin(a) * lean, y + h, z + Math.cos(a) * lean];
  const on = (g: THREE.BufferGeometry) => put(g, tx, ty, tz, 0.22, a);
  return [
    { geometry: pipe([[x, y, z], [x + Math.sin(a) * lean * 0.2, y + h * 0.5, z + Math.cos(a) * lean * 0.2], [tx, ty + 0.04, tz]], r * 0.2 + 0.03), color: 0xb9ab8c, rough: 0.8, glow: 0.12 },
    { geometry: on(turned([[r * 0.95, -r * 0.1], [r, 0], [r * 0.86, r * 0.3], [r * 0.5, r * 0.53], [0, r * 0.62]], 9)), color: CAP, rough: 0.55, glow: 0.24 },
    { geometry: on(turned([[0, r * 0.06], [r * 0.95, -r * 0.1]], 9)), color: 0xe08cff, rough: 0.8, glow: 0.8 },
    ...[[0.5, 0.45], [2.3, 0.6], [3.9, 0.5], [5.3, 0.68]].map(([b, d]): Shape => ({ geometry: on(new THREE.IcosahedronGeometry(r * 0.14, 0).scale(1, 0.6, 1).translate(Math.sin(b) * d * r, r * (0.66 - d * d * 0.66), Math.cos(b) * d * r)), color: 0xf0e2ff, rough: 0.6, glow: 0.5 })),
  ];
}
/** Creepers that hang over the edge and down the wall. */
const creeper = (a: number, r: number, y: number, l: number): Shape[] => {
  const at = (da: number, d: number, h: number): [number, number, number] => [Math.sin(a + da) * d, y + h, Math.cos(a + da) * d];
  return [
    { geometry: pipe([at(0, r - 0.35, 0.05), at(0.02, r, 0.05), at(0.08, r + 0.03, -l * 0.35), at(-0.04, r - 0.08, -l * 0.7), at(0.05, r - 0.1, -l)], 0.055, 5), color: 0x3d6a34, rough: 0.8, glow: 0.1 },
    ...[0.12, 0.34, 0.56, 0.78, 1].map((k, i): Shape => ({ geometry: put(new THREE.OctahedronGeometry(0.17).scale(0.75, 1.1, 0.35), ...at(i % 2 ? 0.13 : -0.09, r + 0.04 - k * 0.1, -l * k), 0.4, a, i % 2 ? 0.6 : -0.6), color: i % 2 ? 0x5e9a3c : MOSS, rough: 0.8, glow: 0.12 })),
  ];
};
const reeds = (x: number, y: number, z: number, h: number): Shape[] => [0, 1, 2].flatMap((i): Shape[] => {
  const [rx, rz, s] = [x + Math.sin(i * 2.1) * 0.14, z + Math.cos(i * 2.1) * 0.14, h * (1 - i * 0.16)];
  return [{ geometry: cyl(0.02, 0.03, s, 4).translate(rx, y + s / 2, rz), color: 0x6f9a48, rough: 0.8, glow: 0.1 }, { geometry: cyl(0.065, 0.065, 0.32, 5).translate(rx, y + s, rz), color: 0x7a4c2a, rough: 0.9, glow: 0.12 }];
});
const clumps = (n: number, r: number, y: number, size: number): Shape[] => around(n, r, (x, z, a, i): Shape => ({ geometry: put(new THREE.IcosahedronGeometry(size * (0.8 + 0.3 * Math.sin(i * 2.7)), 0).scale(1.25, 0.6, 0.9), x, y, z, 0, a), color: i % 3 ? MOSS : BOGWOOD, rough: 0.95, glow: 0.07 }));

/** Path c: the swamp climbs the tower. Level 2: an overgrown pot. Level 3: a whole bog, with the pot half sunk in it. */
function assembleBog(w: Workshop, model: Model, top: number, full: boolean): void {
  const { root, parts } = model;
  if (!full) {
    const rim = cauldron(w, root, top + 0.12, 0.98, 'bog');
    boil(w, model, rim - 0.17, 0.78, 'bog');
    model.muzzles = [new THREE.Vector3(0, rim + 0.4, 0)];
    root.add(w.solid(
      ...clumps(11, 1.12, top + 0.4, 0.33), ...toadstool(-0.75, top + 0.3, -1.0, 2.1, 0.62, Math.PI * 1.2), ...toadstool(1.15, top + 0.35, -0.5, 1.15, 0.42, Math.PI * 0.6), ...toadstool(-1.2, top + 0.35, 0.35, 0.75, 0.32, -Math.PI * 0.4),
      ...reeds(0.35, top + 0.4, -1.15, 1.75), ...[0.5, 2.0, 3.6, 5.2].flatMap((a, i) => creeper(a, 1.26, top + 0.45, 1.2 + (i % 2) * 0.7)),
    ));
    return;
  }
  const y = top + 0.1;
  root.add(
    w.solid(
      { geometry: turned([[1.1, -0.6], [1.5, -0.2], [1.74, 0.24], [1.62, 0.36], [1.52, 0.1]], 12).translate(0, y, 0), color: BOGWOOD, rough: 0.95, glow: 0.05 },
      ...clumps(17, 1.66, y + 0.3, 0.29),
      ...toadstool(-1.02, y + 0.1, -1.15, 2.5, 0.88, Math.PI * 1.23), ...toadstool(1.36, y + 0.1, -0.68, 1.75, 0.66, Math.PI * 0.64), ...toadstool(-1.42, y + 0.1, 0.42, 1.15, 0.48, -Math.PI * 0.42), ...toadstool(1.5, y + 0.2, 0.55, 0.62, 0.32, Math.PI * 0.36), ...toadstool(0.3, y + 0.1, -1.5, 1.1, 0.4, Math.PI),
      ...reeds(-1.45, y + 0.1, -0.35, 1.7), ...reeds(0.85, y + 0.1, -1.28, 2),
      ...[1.35, 3.1, 4.3, 5.5].flatMap((a, i) => creeper(a, 1.76, y + 0.3, 1.5 + (i % 2) * 0.8)),
    ),
    brew(w, new THREE.CircleGeometry(1.56, 14).rotateX(-Math.PI / 2).translate(0, y + 0.18, 0), 'bog'),
    // it runs over and down the wall
    ...[0.42, 2.45, 4.9].map((a, i) => brew(w, put(cyl(0.24, 0.1, 1.5 + (i % 2) * 0.5, 6).scale(1.2, 1, 0.5), Math.sin(a) * 1.72, y - 0.45 - (i % 2) * 0.25, Math.cos(a) * 1.72, 0, a), 'bog')),
  );
  // the pot leans towards the enemy
  const turret = new THREE.Group();
  turret.position.y = y - 0.08;
  const pot = new THREE.Group();
  pot.rotation.x = 0.24;
  const rim = cauldron(w, pot, 0, 0.92, 'bog');
  boil(w, model, rim - 0.15, 0.74, 'bog', pot);
  turret.add(pot);
  root.add(turret);
  parts.turret = turret;
  model.muzzles = [new THREE.Vector3(0, turret.position.y + rim + 0.25, 0.4)];
}

export const poison: TowerLook = {
  accent: 0x6fae2c,
  settle: 4,
  kick: 0.12,
  assemble(w, level, branch) {
    const { root, top } = w.base(level);
    const model: Model = { root, parts: {}, spin: [], muzzles: [], crew: [] };
    const full = level === 3;
    if (branch === 'a') {
      assemblePlague(w, model, top, full);
      if (full) rack(w, root, top, [Math.PI / 2, -Math.PI / 2], 0.27);
    } else if (branch === 'b') {
      if (full) assembleAcid(w, model, top); else assembleStill(w, model, top);
    } else if (branch === 'c') assembleBog(w, model, top, full);
    else {
      const k = 0.95;
      const rim = cauldron(w, root, top + 0.12, k);
      boil(w, model, rim - 0.17 * k, 0.8 * k);
      model.muzzles.push(new THREE.Vector3(0, rim + 0.4, 0));
      root.add(w.solid({ geometry: put(cyl(0.05, 0.06, 1.9, 5), 0.55, rim + 0.5, -0.45, -0.45, 0, -0.55), color: WOOD, rough: 0.8, glow: 0.08 }));
      rack(w, root, top, [Math.PI / 2, -Math.PI / 2], 0.3);
    }
    return model;
  },
  live({ fx }, v, dt, now) {
    const { tower: t, parts } = v;
    const sort = sortOf(t.stats);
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
    if (sort === 'bog' && Math.random() < dt * t.level * 1.5) { // spores under the toadstools
      const a = Math.random() * 6.283;
      fx.glow.spawn({ x: t.x + Math.sin(a) * 1.5, y: y + 1.2 + Math.random(), z: t.z + Math.cos(a) * 1.5, vx: 0.25, vy: 0.3 + Math.random() * 0.4, life: 2, size: 0.12, endSize: 0.03, color: SPORE, endColor: SPORE_END, alpha: 0.8, fadeIn: 0.3 });
    } else if (Math.random() < dt * 7) fx.glow.spawn({ x: t.x + (Math.random() - 0.5) * 1.3, y: y + 1.1, z: t.z + (Math.random() - 0.5) * 1.3, vy: 0.9, life: 1, size: 0.1, endSize: 0.17, color: DROPS[sort], alpha: 0.5, fadeIn: 0.1 });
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

/** The bog lands: a crown of mud, slime that spreads, spores in the air, and bubbles for as long as the pool lasts (which is drawn in fx.ts). */
function squelch({ fx }: Show, x: number, z: number, r: number, time: number, k: number): void {
  fx.mark('splash', x, z, r * 1.15, DROPS.bog, { life: time * 0.75, last: time + 1.5, end: DREGS.bog, lines: 0.5, body: 0.05, soot: 0.85, grow: 0.35 });
  fx.nova(x, z, 0.3, r * 1.05, 1.5 * k, 0.5, DROPS.bog, DREGS.bog, 0.4);
  fx.ring(x, z, 0.2, r * 1.1, 0.5, DROPS.bog, 0.45);
  fx.shock(x, 0.6, z, r * 1.3, 0.32, 0.4);
  fx.flash(x, 1.8, z, DROPS.bog, 50 * k, 0.45, 10);
  for (let i = 0; i < 16 * k * fx.density; i++) { // clods in a ring, thrown up and out
    const a = Math.random() * 6.283;
    const s = r * (0.7 + Math.random() * 0.9);
    fx.smoke.spawn({ x, y: 0.3, z, vx: Math.sin(a) * s, vy: 3.5 + Math.random() * 3, vz: Math.cos(a) * s, life: 0.6 + Math.random() * 0.4, size: 0.4 + Math.random() * 0.35, endSize: 0.2, color: MUD, alpha: 0.95, gravity: 12 });
  }
  fx.burst(x, 0.4, z, 18 * k, 5.5, DROPS.bog, { size: 0.3, life: 0.75, gravity: 14, up: 3, end: DREGS.bog, bounce: true });
  fx.embers(x, 0.7, z, 14 * k, r * 0.8, SPORE, SPORE_END, { life: 1.7, up: 1.3, size: 0.15 });
  fx.puff(x, 0.35, z, 6 * k, r, 0.95, VAPOUR.bog, 0.32);
  for (let i = 1; i < time; i++) fx.later(i * 0.8, () => {
    const a = Math.random() * 6.283;
    const d = r * 0.6 * Math.random();
    fx.ring(x + Math.sin(a) * d, z + Math.cos(a) * d, 0.1, 0.55, 0.45, DROPS.bog, 0.5);
    fx.burst(x + Math.sin(a) * d, 0.25, z + Math.cos(a) * d, 4, 2.6, DROPS.bog, { size: 0.16, life: 0.4, gravity: 9, up: 1.5, end: DREGS.bog });
  });
}

export const flask: ShotLook = {
  model(w) {
    const g = new THREE.Group();
    const centred = (...m: THREE.Object3D[]) => { const c = new THREE.Group(); for (const o of m) o.position.y -= 0.35; c.add(...m); return c; };
    // in the order of SORTS
    g.add(centred(...flaskShapes(w, 0.32, [0.05, 0.6, 0.02], [0.5, 1.9, 0.1])), centred(...skull(w, 0.85)), centred(...flaskShapes(w, 0.34, [0.6, 0.65, 0.01], [1.8, 1.9, 0.1])),
      // a puffball: slime under a toadstool's cap
      centred(shadowless(w.crystal(new THREE.IcosahedronGeometry(0.36, 1).scale(1, 0.9, 1).translate(0, 0.28, 0), [0.01, 0.5, 0.3], [0.1, 1.9, 1])), w.solid(...toadstool(0, 0.42, 0, 0.16, 0.42).slice(1))));
    g.traverse((o) => { o.userData = { fx: new THREE.Vector4(1) }; });
    return g;
  },
  dress(mesh, p) { const kind = SORTS.indexOf(sortOf(p.stats)); mesh.children.forEach((c, i) => { c.visible = i === kind; }); },
  arc: 3.2, endY: 0.3, tumble: [8, 0, 3], rate: 70, ribbon: (p) => ({ color: DROPS[sortOf(p.stats)], width: 0.26, life: 0.3, strength: 0.8 }),
  trail: ({ fx }, x, y, z, p) => {
    const sort = sortOf(p.stats);
    fx.glow.spawn({ x, y, z, life: 0.45, size: 0.26, endSize: 0.05, color: sort === 'bog' && Math.random() < 0.35 ? SPORE : DROPS[sort], alpha: 0.4 });
    if (Math.random() < 0.3) fx.smoke.spawn({ x, y, z, life: 0.8, size: 0.3, endSize: 0.8, color: VAPOUR[sort], alpha: 0.4 });
  },
  fire: (show, _v, _p, m) => show.play('flask', m.x),
  land(show, p, x, z) {
    const { fx } = show;
    const r = p.stats.splash!;
    const sort = sortOf(p.stats);
    /** the second level of a path does not yet splash like the third */
    const k = p.tower.level === 2 ? 0.7 : 1;
    show.play('flask', x);
    if (sort === 'bog') { squelch(show, x, z, r, p.stats.zoneTime!, k); return; }
    const tone = DROPS[sort];
    const end = DREGS[sort];
    fx.mark('splash', x, z, r * 1.05, tone, { life: 1.9, last: 4, end, lines: 0.4, body: 0.06, soot: 0.65, grow: 0.22 });
    fx.nova(x, z, 0.3, r * 1.05, 1.1, 0.45, tone, end, 0.3);
    fx.flames(x, 0.3, z, 9 * k, r * 1.1, 1.1, end, VAPOUR[sort], { life: 0.9, speed: r * 0.9, up: 1.7, alpha: 0.4 });
    fx.shock(x, 0.6, z, r * 1.3, 0.3, 0.35);
    fx.flash(x, 1.8, z, tone, 46, 0.4, 10);
    fx.puff(x, 0.35, z, 7 * k, r * 0.95, 0.95, VAPOUR[sort], 0.34);
    if (sort === 'acid') { // thin and heavy: it splashes high, falls back and goes on hissing
      fx.burst(x, 0.4, z, 30 * k, 6.5, DROPS.acid, { size: 0.2, life: 0.75, gravity: 15, up: 3.5, end, bounce: true });
      fx.later(0.25, () => fx.mark('burn', x, z, r * 0.7, DROPS.acid, { life: 1.4, last: 4, end, lines: 0.5, soot: 0.8, grow: 0.5, minor: true }));
      for (let i = 0; i < 14 * k * fx.density; i++) { const a = Math.random() * 6.283; const d = r * Math.sqrt(Math.random()); fx.glow.spawn({ x: x + Math.sin(a) * d, y: 0.2, z: z + Math.cos(a) * d, vy: 0.5 + Math.random(), life: 0.7 + Math.random() * 1.1, size: 0.12, endSize: 0.03, color: DROPS.acid, fadeIn: 0.6 }); }
    } else fx.burst(x, 0.5, z, 26 * k, 6.5, tone, { size: 0.2, life: 0.6, gravity: 13, up: 1.5, end, bounce: true });
    if (sort === 'plague') fx.wisp(x, 0.8, z, tone, 1, 0.6);
    if (sort === 'plague') for (let i = 0; i < 8 * k; i++) fx.smoke.spawn({ x: x + (Math.random() - 0.5) * r, y: 0.7 + Math.random(), z: z + (Math.random() - 0.5) * r, vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.3) * 1.5, vz: (Math.random() - 0.5) * 3, life: 0.9, size: 0.2, endSize: 0.2, color: FLY, alpha: 1 });
    // what stays on the ground for a while
    for (let i = 0; i < 9 * fx.density; i++) {
      const a = Math.random() * 6.283;
      const d = r * 0.8 * Math.sqrt(Math.random());
      fx.smoke.spawn({ x: x + Math.sin(a) * d, y: 0.3, z: z + Math.cos(a) * d, vx: Math.sin(a) * 0.25, vy: 0.08, vz: Math.cos(a) * 0.25, life: 2.2 + Math.random() * 1.2, size: 1, endSize: 2.1, color: VAPOUR[sort], alpha: 0.24, drag: 0.4, fadeIn: 0.12 });
    }
  },
};
