import * as THREE from 'three/webgpu';
import { attribute, float, mix, mx_noise_float, positionWorld, sin, time } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { painted, type Shape } from '../characters';
import type { Placing, Site } from './site';

type P3 = [number, number, number];

// ---- shapes ----------------------------------------------------------------
/** y is the bottom of the box */
export const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
/** A beam from one point to another. */
export function bar(a: P3, b: P3, w: number, h = w): THREE.BufferGeometry {
  const from = new THREE.Vector3(...a);
  const to = new THREE.Vector3(...b);
  const turn = new THREE.Matrix4().lookAt(to, from, Math.abs(b[0] - a[0]) + Math.abs(b[2] - a[2]) < 1e-3 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0));
  return new THREE.BoxGeometry(w, h, from.distanceTo(to)).applyMatrix4(turn).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}
/** Trunks, roots, branches: x, y, z, radius of each joint. Closed at both ends; radius 0 = a tip. */
export function tube(joints: [number, number, number, number][], sides = 5): THREE.BufferGeometry {
  const at = joints.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const pos: number[] = [];
  const index: number[] = [];
  const side = new THREE.Vector3(1, 0, 0);
  at.forEach((p, i) => {
    const dir = new THREE.Vector3().subVectors(at[Math.min(i + 1, at.length - 1)], at[Math.max(i - 1, 0)]).normalize();
    side.addScaledVector(dir, -side.dot(dir));
    if (side.lengthSq() < 1e-4) side.set(0, 0, 1).addScaledVector(dir, -dir.z);
    side.normalize();
    const up = new THREE.Vector3().crossVectors(dir, side);
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const q = p.clone().addScaledVector(side, Math.cos(a) * joints[i][3]).addScaledVector(up, Math.sin(a) * joints[i][3]);
      pos.push(q.x, q.y, q.z);
      const n = (k + 1) % sides;
      if (i) index.push((i - 1) * sides + k, (i - 1) * sides + n, i * sides + n, (i - 1) * sides + k, i * sides + n, i * sides + k);
    }
  });
  const last = (at.length - 1) * sides;
  for (let k = 1; k < sides - 1; k++) index.push(0, k + 1, k, last, last + k, last + k + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  return g;
}
/** A facetted lump: foliage, moss, stones, hay. flat = height compared to width. */
export function lump(r: number, flat: number, random: () => number, detail = 1, uneven = 0.22): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.attributes.position;
  const known = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join();
    let k = known.get(key);
    if (k === undefined) known.set(key, (k = 1 + (random() - 0.5) * 2 * uneven));
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * flat, p.getZ(i) * k);
  }
  return g;
}
/** A flat board lying at height 0, cut along any outline of x, z points (counter-clockwise from above). */
export function slab(outline: [number, number][], thick: number): THREE.BufferGeometry {
  return new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: thick, bevelEnabled: false }).rotateX(-Math.PI / 2);
}
export const cylinder = (top: number, bottom: number, h: number, sides: number, x = 0, y = 0, z = 0): THREE.BufferGeometry => new THREE.CylinderGeometry(top, bottom, h, sides).translate(x, y + h / 2, z);

/** The same colour, a little lighter or darker. */
export function shade(color: number, by: number): number {
  const c = new THREE.Color(color).convertLinearToSRGB();
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255 * (1 + by))));
  return (f(c.r) << 16) | (f(c.g) << 8) | f(c.b);
}

export const place = (x: number, y: number, z: number, o: Placing = {}): THREE.Matrix4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.tilt ?? 0, o.rot ?? 0, o.lean ?? 0, 'YXZ')), new THREE.Vector3().setScalar(o.scale ?? 1));

// ---- collecting them ---------------------------------------------------------
/** Things of one map that no kit has. All of it becomes one mesh; colours travel with the geometry. */
export class Craft {
  private readonly list: THREE.BufferGeometry[] = [];
  constructor(private readonly site: Site) {}

  /** Several shapes as one model that can be placed any number of times. */
  model(...shapes: Shape[]): THREE.BufferGeometry { return mergeGeometries(shapes.map(painted)); }
  /** Puts a model somewhere in the world. */
  add(model: THREE.BufferGeometry, m: THREE.Matrix4): void { this.list.push(model.clone().applyMatrix4(m)); }
  /** Puts it on the ground; y = height above it. */
  put(model: THREE.BufferGeometry, x: number, z: number, o: Placing = {}): void { this.add(model, place(x, (o.y ?? 0) + this.site.terrain.height(x, z), z, o)); }

  /** To be called once, when everything is there. */
  finish(): void {
    const mesh = new THREE.Mesh(mergeGeometries(this.list), craftMaterial());
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.name = 'craft';
    this.site.group.add(mesh);
  }
}

function craftMaterial(): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial();
  const c = attribute('color', 'vec3') as any;
  const surf = attribute('surf', 'vec3') as any;
  const n = (mx_noise_float as any)(positionWorld.mul(1.6)).mul(0.6).add((mx_noise_float as any)(positionWorld.mul(5.3)).mul(0.3)).add(0.5).clamp(0, 1);
  m.colorNode = c.mul(mix(float(0.6), float(1.15), n));
  m.roughnessNode = surf.x;
  m.metalnessNode = surf.y;
  // candlelight behind windows, fungus, pumpkins: never quite still
  m.emissiveNode = c.mul(surf.z).mul(sin(time.mul(2.3).add(positionWorld.x.mul(1.7)).add(positionWorld.z.mul(2.9))).mul(0.12).add(0.9));
  return m;
}

/** 0 below a, 1 above b, smooth between them */
export function smooth(a: number, b: number, v: number): number {
  const k = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
}

/** Tries n random places in a rectangle and uses those that pass the test. */
export function strew(s: Site, n: number, [x0, x1, z0, z1]: [number, number, number, number], ok: (x: number, z: number, height: number) => boolean, use: (x: number, z: number, height: number) => void): void {
  for (let i = 0; i < n; i++) {
    const x = x0 + s.random() * (x1 - x0);
    const z = z0 + s.random() * (z1 - z0);
    const h = s.terrain.height(x, z);
    if (ok(x, z, h)) use(x, z, h);
  }
}
