import type { Recipe, Shape } from '../characters';
import * as THREE from 'three/webgpu';

/** The people who man the towers. They are drawn smaller than the towers are, but bigger than life, so that they can be seen. */
export type CrewId = 'musketeer' | 'marksman' | 'axeman' | 'berserker';

const cyl = (r0: number, r1: number, h: number, n = 8) => new THREE.CylinderGeometry(r0, r1, h, n);
/** A musket for the right hand, pointing away from the body along +z. */
export const musket = (length = 1): (() => Shape[]) => () => [
  { geometry: cyl(0.035, 0.045, 1.5 * length).rotateX(Math.PI / 2).translate(0, 0.07, 0.62 * length), color: 0x55555e, rough: 0.35, metal: 0.85 },
  { geometry: new THREE.BoxGeometry(0.09, 0.11, 1.05 * length).translate(0, 0.0, 0.34 * length), color: 0x5a3418, rough: 0.7 },
  { geometry: new THREE.BoxGeometry(0.09, 0.2, 0.42).rotateX(0.32).translate(0, -0.09, -0.36), color: 0x5a3418, rough: 0.7 },
  { geometry: new THREE.BoxGeometry(0.05, 0.12, 0.12).translate(0.06, 0.1, 0.02), color: 0xb08a40, rough: 0.35, metal: 0.8 },
];

const soldier: Recipe = {
  base: 'Rogue', sources: [{ file: 'Rogue', include: /./ }], look: { tint: 0xffffff, sat: 0.7, dye: 0x2f5fb8, rim: 0xffd9a0, rimPower: 0.5 }, eyes: [1, 1, 1], scale: 0.9, head: 0.8,
  attach: [{ shape: musket(), bone: 'handslotr' }],
};
const barbarian: Recipe = {
  base: 'Barbarian', sources: [{ file: 'Barbarian', include: /./ }], look: { tint: 0xffffff, sat: 0.8, rim: 0xffb070, rimPower: 0.5 }, eyes: [1, 1, 1], scale: 0.95, head: 0.8,
  attach: [{ prop: 'Adventures/axe_1handed', bone: 'handslotr', name: 'axe' }],
};
export const CREW: Record<CrewId, Recipe> = {
  musketeer: soldier,
  marksman: { ...soldier, look: { ...soldier.look, dye: 0x2c6b3c } },
  axeman: barbarian,
  berserker: { ...barbarian, look: { ...barbarian.look, dye: 0x9a2018 } },
};
