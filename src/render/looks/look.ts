import type { Recipe } from '../characters';

/** Looks of all enemies. Every one must be recognisable at a glance from the usual camera distance. */
export interface EnemyLook extends Recipe {
  /** clip used on the road */
  walk: string;
  /** units from the ground to the top of the head: places health bars and effects */
  height: number;
  /** named attachments that turn all the time, radians per second */
  spin?: { part: string; axis: 'y' | 'z'; speed: number }[];
  /** sparks it leaves behind: values above 1 bloom */
  aura?: { color: [number, number, number]; rate: number; size: number };
}
