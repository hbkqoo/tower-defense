import * as THREE from 'three/webgpu';
import type { Shape } from '../characters';

/** Building blocks for armour, weapons and cloth made in code. Sizes are those of a character of scale 1, who is about 2 units tall. */
export type P2 = [number, number];
export type P3 = [number, number, number];
type G = THREE.BufferGeometry;
type Surface = Partial<Omit<Shape, 'geometry' | 'color'>>;

export const STEEL: Surface = { rough: 0.36, metal: 0.5 };
export const GOLD: Surface = { rough: 0.3, metal: 0.45, glow: 0.06 };
export const CLOTH: Surface = { rough: 0.92 };
export const BONE: Surface = { rough: 0.7, glow: 0.05 };
export const WOOD: Surface = { rough: 0.8 };
export const lit = (glow: number): Surface => ({ rough: 0.5, glow });
export const of = (color: number, surface: Surface, ...geometries: G[]): Shape[] => geometries.map((geometry) => ({ geometry, color, ...surface }));

// ---- solids ----------------------------------------------------------------
export const put = (g: G, at: P3 = [0, 0, 0], turn: P3 = [0, 0, 0], scale: number | P3 = 1): G => g.applyMatrix4(new THREE.Matrix4().compose(
  new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), typeof scale === 'number' ? new THREE.Vector3().setScalar(scale) : new THREE.Vector3(...scale),
));
/** A copy on the other side of the body. */
const mirror = (g: G): G => {
  const m = (g.index ? g.toNonIndexed() : g.clone()).scale(-1, 1, 1);
  for (const a of Object.values(m.attributes)) for (let i = 0; i < a.count; i += 3) for (let k = 0; k < a.itemSize; k++) { const v = a.getComponent(i, k); a.setComponent(i, k, a.getComponent(i + 2, k)); a.setComponent(i + 2, k, v); }
  return m;
};
export const both = (g: G): [G, G] => [g, mirror(g)];

export const cyl = (top: number, bottom: number, h: number, n = 8): G => new THREE.CylinderGeometry(top, bottom, h, n);
export const cone = (r: number, h: number, n = 6): G => new THREE.ConeGeometry(r, h, n);
export const box = (x: number, y: number, z: number): G => new THREE.BoxGeometry(x, y, z);
export const ball = (r: number, detail = 1): G => new THREE.IcosahedronGeometry(r, detail);
export const gem = (r: number, stretch = 1): G => new THREE.OctahedronGeometry(r).scale(1, stretch, 1);
/** lies in the xy plane */
export const ring = (r: number, tube: number, n = 16, m = 5): G => new THREE.TorusGeometry(r, tube, m, n);
/** upper part of a ball, open below: helmets, shoulder plates */
export const dome = (r: number, n = 10, rows = 4, down = Math.PI / 2): G => new THREE.SphereGeometry(r, n, rows, 0, Math.PI * 2, 0, down);
/** a belt of a ball between two angles from its top: masks, visors */
export const belt = (r: number, from: number, to: number, n = 12, rows = 3): G => new THREE.SphereGeometry(r, n, rows, 0, Math.PI * 2, from, to - from);
/** turned on a lathe: pairs of radius and height, from the bottom up */
export const lathe = (profile: P2[], n = 10): G => new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), n);

/** A tapering tube along a curve: horns, claws, antlers, tails. */
export function horn(path: P3[], r: number, o: { sides?: number; steps?: number; tip?: number } = {}): G {
  const { sides = 5, steps = path.length * 2, tip = 0.04 } = o;
  const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(curve, steps, r, sides);
  const pos = g.attributes.position;
  const bend: number[] = [];
  const v = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const c = curve.getPointAt(i / steps);
    const k = 1 - (1 - tip) * (i / steps) ** 1.25;
    for (let j = 0; j <= sides; j++) {
      const n = i * (sides + 1) + j;
      v.fromBufferAttribute(pos, n).sub(c).multiplyScalar(k).add(c);
      pos.setXYZ(n, v.x, v.y, v.z);
      bend.push((i / steps) ** 1.6);
    }
  }
  g.setAttribute('bend', new THREE.Float32BufferAttribute(bend, 1));
  return g;
}

/** A flat outline (counter-clockwise, in the xy plane) with thickness; the bevel thins the rim to an edge. */
export function plate(outline: P2[], thick: number, bevel = 0): G {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const depth = Math.max(0.004, thick - bevel);
  return new THREE.ExtrudeGeometry(shape, { depth, steps: 1, curveSegments: 1, bevelEnabled: bevel > 0, bevelThickness: bevel / 2, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1 }).translate(0, 0, -depth / 2);
}
/** Outline that is the same on both sides of the y axis; `right` runs from the bottom up. */
export const even = (right: P2[]): P2[] => [...right, ...right.filter(([x]) => x > 0.0001).reverse().map(([x, y]): P2 => [-x, y])];
/** A crescent that opens towards -y: tips at the ends of the arc. */
export function crescent(r: number, width: number, from: number, to: number, n = 8): P2[] {
  const out: P2[] = [];
  for (let i = 0; i <= n; i++) { const a = from + ((to - from) * i) / n; out.push([Math.cos(a) * r, Math.sin(a) * r]); }
  for (let i = n - 1; i > 0; i--) { const a = from + ((to - from) * i) / n; const k = r - width * Math.sin((Math.PI * i) / n); out.push([Math.cos(a) * k, Math.sin(a) * k]); }
  return out;
}

/** A round bar from one point to another. */
export function rod(a: P3, b: P3, r: number, n = 5): G {
  const from = new THREE.Vector3(...a);
  const way = new THREE.Vector3(...b).sub(from);
  return cyl(r, r, way.length(), n).applyMatrix4(new THREE.Matrix4().compose(from.addScaledVector(way, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize()), new THREE.Vector3(1, 1, 1)));
}
/** A chain along a line through the points: every link hangs in the one before. */
export function chain(path: P3[], r = 0.07): G[] {
  const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)));
  const n = Math.max(1, Math.round(curve.getLength() / (r * 2.5)));
  return Array.from({ length: n + 1 }, (_, i) => ring(r, r * 0.27, 8, 4).rotateX((i % 2) * Math.PI / 2).applyMatrix4(new THREE.Matrix4().compose(curve.getPointAt(i / n), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), curve.getTangentAt(i / n)), new THREE.Vector3(1.55, 1, 1))));
}

// ---- cloth -----------------------------------------------------------------
/** A surface with two faces; u runs across, v from the held edge to the free one. */
export function sheet(cols: number, rows: number, at: (u: number, v: number, col: number) => P3, both = true): G {
  const pos: number[] = [];
  const bend: number[] = [];
  const corner = (c: number, r: number): void => { pos.push(...at(c / cols, r / rows, c)); bend.push((r / rows) ** 1.7); };
  const quad = (a: P2, b: P2, c: P2, d: P2): void => { for (const [x, y] of [a, b, c, a, c, d]) corner(x, y); };
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    quad([c, r], [c, r + 1], [c + 1, r + 1], [c + 1, r]);
    if (both) quad([c, r], [c + 1, r], [c + 1, r + 1], [c, r + 1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('bend', new THREE.Float32BufferAttribute(bend, 1));
  g.computeVertexNormals();
  return g;
}
const JAG = [0, 0.75, 0.2, 1, 0.45, 0.1, 0.9, 0.3, 0.6, 0.05, 0.8, 0.35];
export interface Drape {
  /** radius above and below, and how long it is */
  top: number; bottom: number; height: number;
  /** angles around the body: 0 = front, PI = back */
  from?: number; to?: number;
  cols?: number; rows?: number;
  /** 0..1: how torn the hem is */ rag?: number;
  /** depth of the folds */ fold?: number;
  /** 1 = straight cone, above 1 = flares out near the hem */ flare?: number;
  /** front to back in relation to left to right */ deep?: number;
  /** how far the hem trails behind */ trail?: number;
}
/** Cloth around the body, hanging from y = 0: robes, capes, collars (with a negative height). */
export function drape(o: Drape): G {
  const { from = 0, to = Math.PI * 2, cols = 12, rows = 3, rag = 0, fold = 0, flare = 1, deep = 1, trail = 0 } = o;
  return sheet(cols, rows, (u, v, col) => {
    const a = from + (to - from) * u;
    const w = v * (1 - rag * JAG[col % (to - from > 6.2 ? cols : 99) % JAG.length]); // torn threads end earlier, but on the same surface
    const r = o.top + (o.bottom - o.top) * w ** flare + (col % 2 ? fold : -fold) * w;
    return [Math.sin(a) * r, -o.height * w, Math.cos(a) * r * deep - trail * w * w];
  });
}
/** A flat strip that hangs down from y = 0 and faces +z. */
export const strip = (w0: number, w1: number, length: number, o: { cols?: number; rows?: number; rag?: number; bow?: number } = {}): G => {
  const { cols = 4, rows = 3, rag = 0, bow = 0 } = o;
  return sheet(cols, rows, (u, v, col) => [(u - 0.5) * (w0 + (w1 - w0) * v), -length * v * (v > 0.99 ? 1 - rag * JAG[col % JAG.length] : 1), bow * Math.sin(Math.PI * u) + bow * v * 0.6]);
};
/** A band that streams behind (-z) and sinks a little. */
export const streamer = (w0: number, w1: number, length: number, o: { drop?: number; twist?: number; rows?: number; split?: number } = {}): G => {
  const { drop = 0.3, twist = 0.6, rows = 6, split = 0.15 } = o;
  return sheet(2, rows, (u, v, col) => {
    const half = (u - 0.5) * (w0 + (w1 - w0) * v);
    const a = Math.sin(v * 5) * twist;
    return [Math.cos(a) * half, -drop * v + Math.sin(a) * half, -length * v * (v > 0.99 && col === 1 ? 1 - split : 1)];
  });
};
/** n copies around the y axis; make(i, angle) builds each at angle 0 (front). */
export const around = (n: number, make: (i: number) => G, from = 0, to = Math.PI * 2): G[] =>
  Array.from({ length: n }, (_, i) => make(i).rotateY(from + ((to - from) * i) / (to - from > 6.2 ? n : Math.max(1, n - 1))));
