import * as THREE from 'three/webgpu';
import type { Shape } from './characters';

/** Building blocks for things modelled in code. Colours are lifted by a little glow of their own where they have to be seen at night. */
export type V3 = [x: number, y: number, z: number];
type Finish = Pick<Shape, 'rough' | 'metal' | 'glow'>;

export const IRON: Finish = { rough: 0.42, metal: 0.4, glow: 0.09 };
export const BRASS: Finish = { rough: 0.3, metal: 0.45, glow: 0.22 };
export const CLOTH: Finish = { rough: 0.9, glow: 0.16 };
export const TIMBER: Finish = { rough: 0.85, glow: 0.08 };

const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);

export const placed = (g: THREE.BufferGeometry, at: V3, turn: V3 = [0, 0, 0]): THREE.BufferGeometry =>
  g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn)).setPosition(...at));

export const box = (size: V3, at: V3, color: number, finish: Finish = TIMBER, turn?: V3): Shape => ({ geometry: placed(new THREE.BoxGeometry(...size), at, turn), color, ...finish });

/** A round bar from a to b; r0 and r1 are its radii at these ends. */
export function rod(a: V3, b: V3, r0: number, r1: number, color: number, finish: Finish = TIMBER, sides = 6): Shape {
  const from = new THREE.Vector3(...a);
  const way = new THREE.Vector3(...b).sub(from);
  const length = way.length();
  const m = new THREE.Matrix4().compose(from, new THREE.Quaternion().setFromUnitVectors(UP, way.normalize()), ONE);
  return { geometry: new THREE.CylinderGeometry(r1, r0, length, sides).translate(0, length / 2, 0).applyMatrix4(m), color, ...finish };
}

/** A body of revolution along +z: [radius, z] from the back to the front. */
export const turned = (profile: [r: number, z: number][], color: number, finish: Finish, sides = 12): Shape => ({
  geometry: new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, z)), sides).rotateX(Math.PI / 2), color, ...finish,
});

/** The same shapes at n places around the vertical axis; make() builds one that looks along +z. */
export const around = (n: number, make: (i: number) => Shape | Shape[], start = 0): Shape[] =>
  Array.from({ length: n }, (_, i) => [make(i)].flat().map((s) => ({ ...s, geometry: s.geometry.rotateY(start + (i / n) * Math.PI * 2) }))).flat();

export const moved = (shapes: Shape[], at: V3, turn?: V3): Shape[] => shapes.map((s) => ({ ...s, geometry: placed(s.geometry, at, turn) }));

/** A piece of cloth that hangs from its upper edge in soft folds, facing +z; the origin is the middle of that edge. */
export function drape(w: number, h: number, color: number, mark?: number): Shape[] {
  const fold = (g: THREE.BufferGeometry, lift = 0): THREE.BufferGeometry => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + lift * Math.sign(p.getZ(i)) + Math.sin((p.getX(i) / w) * 9) * 0.035 * Math.min(1, -p.getY(i) / h + 0.2));
    return g;
  };
  const sheet: Shape = { geometry: fold(new THREE.BoxGeometry(w, h, 0.05, 6, 1, 1).translate(0, -h / 2, 0)), color, ...CLOTH };
  if (mark === undefined) return [sheet];
  return [sheet, ...[[w * 0.2, h * 0.86, 0], [w * 0.86, w * 0.2, h * 0.08]].map(([a, b, up]): Shape => ({ geometry: fold(new THREE.BoxGeometry(a, b, 0.05, 4, 1, 1).translate(0, up - h / 2, 0), 0.02), color: mark, ...CLOTH }))];
}

/** A flag that streams from its pole (at the origin) along +x, with an upright cross if there is a second colour. */
export function flag(w: number, h: number, color: number, mark?: number): Shape[] {
  const wave = (g: THREE.BufferGeometry, lift = 0): THREE.BufferGeometry => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = p.getX(i) / w;
      p.setZ(i, p.getZ(i) + lift * Math.sign(p.getZ(i)) + Math.sin(k * 7) * 0.14 * w * k);
      p.setY(i, p.getY(i) - k * k * h * 0.22);
    }
    return g;
  };
  const sheet: Shape = { geometry: wave(new THREE.BoxGeometry(w, h, 0.05, 8, 1, 1).translate(w / 2, 0, 0)), color, ...CLOTH };
  if (mark === undefined) return [sheet];
  const t = h * 0.22;
  return [sheet, ...[[w, t, w / 2], [t, h, w * 0.4]].map(([a, b, x]): Shape => ({ geometry: wave(new THREE.BoxGeometry(a, b, 0.05, 8, 1, 1).translate(x, 0, 0), 0.02), color: mark, ...CLOTH }))];
}
