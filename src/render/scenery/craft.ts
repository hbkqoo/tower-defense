import * as THREE from 'three/webgpu';
import { attribute, float, mix, mx_noise_float, positionWorld, sin, smoothstep, time, uv } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { painted, type Shape } from '../characters';
import type { Placing, Site } from './site';

export type RGB = [number, number, number];

/** Moves, turns and scales a geometry in place. */
export function set(g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s: number | RGB = 1): THREE.BufferGeometry {
  return g.applyMatrix4(new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s),
  ));
}
export const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
/** Stands on the origin. */
export const rod = (bottom: number, top: number, h: number, sides = 6) => new THREE.CylinderGeometry(top, bottom, h, sides).translate(0, h / 2, 0);

/** A long thing along a line of points, thinner towards its end: horns, roots, ropes. */
export function tube(points: RGB[], r0: number, r1: number, sides = 5): THREE.BufferGeometry {
  const n = Math.max(6, points.length * 2);
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), n, 1, sides);
  const pos = g.attributes.position;
  const path = (g.parameters as { path: THREE.Curve<THREE.Vector3> }).path;
  const c = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    path.getPointAt(i / n, c);
    for (let j = 0; j <= sides; j++) {
      const k = i * (sides + 1) + j;
      v.fromBufferAttribute(pos, k).sub(c).multiplyScalar(r0 + (r1 - r0) * (i / n)).add(c);
      pos.setXYZ(k, v.x, v.y, v.z);
    }
  }
  return g;
}

/** Cloth that hangs down from the origin; torn = how much of its length the lower edge has lost in places. */
export function cloth(r: () => number, w: number, h: number, torn: number, wave: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, 0.05, 6, 6, 1);
  const pos = g.attributes.position;
  const left = Array.from({ length: 7 }, () => 1 - r() * torn);
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) / w;
    const down = (0.5 - pos.getY(i) / h) * left[Math.round((u + 0.5) * 6)];
    pos.setXYZ(i, u * w * (1 - 0.12 * down), -down * h, pos.getZ(i) + wave * down * Math.sin(u * 7 + down * 3));
  }
  g.computeVertexNormals();
  return g;
}

/** A chain that hangs between two points; sag = how far its middle is below the straight line. */
export function chain(a: RGB, b: RGB, sag: number, size: number): THREE.BufferGeometry {
  const from = new THREE.Vector3(...a);
  const to = new THREE.Vector3(...b);
  const n = Math.max(2, Math.round((from.distanceTo(to) + sag) / (size * 1.5)));
  const at = (t: number) => from.clone().lerp(to, t).setY(from.y + (to.y - from.y) * t - sag * 4 * t * (1 - t));
  const links: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < n; i++) {
    const p = at((i + 0.5) / n);
    m.lookAt(at((i + 0.1) / n), at((i + 0.9) / n), up).setPosition(p);
    links.push(new THREE.TorusGeometry(size * 0.6, size * 0.2, 3, 6).scale(0.75, 1.45, 1).rotateX(Math.PI / 2).rotateZ(i % 2 ? Math.PI / 2 : 0).applyMatrix4(m));
  }
  return mergeGeometries(links);
}

/** Collects what a place needs besides the props of the kit; everything ends up in at most three meshes. */
export class Craft {
  private readonly solids: THREE.BufferGeometry[] = [];
  private readonly flames: THREE.BufferGeometry[] = [];
  private readonly pools: THREE.BufferGeometry[] = [];
  constructor(private readonly site: Site) {}

  /** Shapes modelled around the origin, set down at a place. */
  add(shapes: Shape | Shape[], x = 0, y = 0, z = 0, { rot = 0, scale = 1, tilt = 0, lean = 0 }: Placing = {}): void {
    for (const s of [shapes].flat()) this.solids.push(set(painted(s), x, y, z, tilt, rot, lean, scale));
  }

  /** The flame of a candle or a torch; values above 1 bloom. */
  flame(x: number, y: number, z: number, size = 1, color: RGB = [5, 2.3, 0.6]): void {
    const g = new THREE.OctahedronGeometry(1);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) if (pos.getY(i) < 0) pos.setY(i, pos.getY(i) * 0.4);
    this.flames.push(lit(set(g, x, y + 0.12 * size, z, 0, x * 7, 0, [0.09 * size, 0.33 * size, 0.09 * size]), color, x * 3.1 + z * 5.7));
  }

  /** Light that lies on a surface: cheap company for flames that have no light of their own. Without a wall it lies on the ground. */
  pool(x: number, y: number, z: number, r: number, color: RGB, wall?: number): void {
    const g = new THREE.PlaneGeometry(2 * r, 2 * r);
    this.pools.push(lit(wall === undefined ? set(g, x, y, z, -Math.PI / 2) : set(g, x, y, z, 0, wall), color, x * 3.1 + z * 5.7));
  }

  /** A bar that runs along the road at a distance to its middle, left out where keep says no. */
  kerb(offset: number, width: number, y0: number, y1: number, look: Omit<Shape, 'geometry'>, keep: (x: number, z: number, d: number) => boolean = () => true): void {
    const { path } = this.site.level;
    const step = 0.5;
    const corners: number[] = [];
    const cut = (d: number) => {
      const { x, z, dx, dz } = path.at(d);
      const side = (o: number) => [x - dz * o, z + dx * o];
      const [ax, az] = side(offset - width / 2);
      const [bx, bz] = side(offset + width / 2);
      return [[ax, y0, az], [ax, y1, az], [bx, y1, bz], [bx, y0, bz]];
    };
    for (let d = 0; d + step <= path.length; d += step) {
      const m = path.at(d + step / 2);
      if (!keep(m.x - m.dz * offset, m.z + m.dx * offset, d)) continue;
      const a = cut(d);
      const b = cut(d + step);
      const quad = (p: number[], q: number[], r: number[], s: number[]) => corners.push(...p, ...q, ...r, ...p, ...r, ...s);
      for (let i = 0; i < 3; i++) quad(a[i], a[i + 1], b[i + 1], b[i]);
    }
    if (!corners.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
    this.add({ geometry: g, ...look });
  }

  finish(): void {
    const { group } = this.site;
    const mesh = (list: THREE.BufferGeometry[], make: () => THREE.Material, name: string) => {
      if (!list.length) return null;
      const m = new THREE.Mesh(mergeGeometries(list), make());
      m.name = name;
      group.add(m);
      return m;
    };
    const solid = mesh(this.solids, solidMaterial, 'crafted');
    if (solid) solid.castShadow = solid.receiveShadow = true;
    mesh(this.flames, flameMaterial, 'candle-flames');
    const pools = mesh(this.pools, poolMaterial, 'light-pools');
    if (pools) pools.renderOrder = 2;
  }
}

function lit(g: THREE.BufferGeometry, color: RGB, seed: number): THREE.BufferGeometry {
  const n = g.attributes.position.count;
  g.deleteAttribute('normal');
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => color[i % 3]), 3));
  g.setAttribute('seed', new THREE.Float32BufferAttribute(new Array(n).fill(seed % 6.28), 1));
  return g;
}

const flicker = (depth: number): any => {
  const seed = attribute('seed', 'float') as any;
  return (sin((time as any).mul(9).add(seed.mul(5))) as any).mul(0.6).add(sin((time as any).mul(21.3).add(seed.mul(11)))).mul(depth / 1.6).add(1 - depth);
};

function solidMaterial(): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial();
  const c = attribute('color', 'vec3') as any;
  const surf = attribute('surf', 'vec3') as any;
  const n = (mx_noise_float as any)((positionWorld as any).mul(1.3)).mul(0.5).add((mx_noise_float as any)((positionWorld as any).mul(4.7)).mul(0.25)).add(0.5);
  m.colorNode = c.mul(mix(float(0.62), float(1.08), smoothstep(0.25, 0.75, n)));
  m.roughnessNode = surf.x;
  m.metalnessNode = surf.y;
  m.emissiveNode = c.mul(surf.z);
  return m;
}
function flameMaterial(): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial();
  m.colorNode = (attribute('color', 'vec3') as any).mul(flicker(0.25));
  return m;
}
function poolMaterial(): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
  const r = (uv() as any).sub(0.5).length().mul(2);
  m.colorNode = (attribute('color', 'vec3') as any).mul(flicker(0.12)).mul(smoothstep(1, 0, r).pow(1.6)) as any;
  return m;
}
