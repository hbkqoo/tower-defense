import * as THREE from 'three/webgpu';

type Point = [number, number, number];

/** Round or, with few sides, cut stone: radius above, radius below, height. */
export const cyl = (above: number, below: number, height: number, sides = 8): THREE.BufferGeometry => new THREE.CylinderGeometry(above, below, height, sides);
/** Turned on a lathe: [radius, height] from the bottom up. */
export const turned = (profile: [number, number][], sides = 10): THREE.BufferGeometry => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides);
/** A bent pipe through these points. */
export const pipe = (points: Point[], radius: number, sides = 6): THREE.BufferGeometry => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), points.length * 4, radius, sides);
/** A lying ring; flat = height of its band compared to its thickness. */
export const hoop = (radius: number, thickness: number, sides = 16, flat = 1): THREE.BufferGeometry => new THREE.TorusGeometry(radius, thickness, 5, sides).rotateX(Math.PI / 2).scale(1, flat, 1);

/** Turned about x, then y, then z, and moved to its place. */
export function put(g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  return g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'ZYX')).setPosition(x, y, z));
}
/** Small, quick or clear things whose shadow nobody misses: it would cost a drawing in every shadow map. */
export function shadowless<T extends THREE.Object3D>(o: T): T {
  o.traverse((c) => { c.castShadow = false; });
  return o;
}
/** n things on a circle. A thing turned by `turn` about y looks outwards with its +z side. */
export function around<T>(n: number, radius: number, make: (x: number, z: number, turn: number, i: number) => T, from = 0): T[] {
  return Array.from({ length: n }, (_, i) => { const a = from + (i / n) * Math.PI * 2; return make(Math.sin(a) * radius, Math.cos(a) * radius, a, i); });
}
