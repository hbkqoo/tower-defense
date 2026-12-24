import type { EnemyId } from '../../sim/config';
import { boss1, boss2, boss3, boss4, boss5 } from './bosses';
import type { EnemyLook } from './look';
import { mage1, mage2, mage3 } from './mages';
import { minion1, minion2, minion3 } from './minions';
import { rogue1, rogue2, rogue3 } from './rogues';
import { warrior1, warrior2, warrior3 } from './warriors';
import { wraith1, wraith2, wraith3 } from './wraiths';

export type { EnemyLook } from './look';
export const ENEMY_LOOKS: Record<EnemyId, EnemyLook> = {
  minion1, minion2, minion3, rogue1, rogue2, rogue3, warrior1, warrior2, warrior3, mage1, mage2, mage3, wraith1, wraith2, wraith3, boss1, boss2, boss3, boss4, boss5,
};
