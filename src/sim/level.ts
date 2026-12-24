import { Path, type Vec2 } from './path';

/** World units are metres-ish: a skeleton is about 2.3 units tall. +x is screen right, +z is towards the camera. */
export const WAYPOINTS: readonly Vec2[] = [
  { x: -21, z: -9.5 }, { x: -14, z: -9 }, { x: -6.5, z: -9.5 }, { x: -3, z: -5 }, { x: -7.5, z: -1 }, { x: -14, z: 1 }, { x: -15.5, z: 6 },
  { x: -10, z: 9.5 }, { x: -2.5, z: 8.5 }, { x: 2.5, z: 4 }, { x: 4, z: -3 }, { x: 8.5, z: -8 }, { x: 15, z: -6.5 }, { x: 15.5, z: 0 }, { x: 13.5, z: 6 },
];
export const PATH = new Path(WAYPOINTS);
export const PATH_HALF_WIDTH = 1.7;

/** Where the sacred fire stands; the path ends in front of it. */
export const ALTAR: Vec2 = { x: 12.6, z: 9 };
export const CRYPT: Vec2 = { x: -25.5, z: -9.6 };

export const PADS: readonly Vec2[] = [
  { x: -17.5, z: -5.4 }, { x: -10.5, z: -5.4 }, { x: 0.8, z: -8.8 }, { x: -10.6, z: -13 }, { x: -0.1, z: -1.5 }, { x: -11.2, z: 5 },
  { x: -5.6, z: 4.6 }, { x: -18.8, z: 2.2 }, { x: 1.4, z: 11 }, { x: 7.4, z: -0.9 }, { x: 11.4, z: -3 }, { x: 11.2, z: -11.6 }, { x: 19.4, z: -3.4 }, { x: 9.6, z: 4 },
];

export const BOUNDS = { x: 24, z: 15 };
