import type { LevelId } from '../../sim/levels';
import { castle } from './castle';
import { graveyard } from './graveyard';
import type { Scenery } from './site';
import { swamp } from './swamp';
import { throne } from './throne';
import { village } from './village';

export const SCENERY: Record<LevelId, Scenery> = { 1: graveyard, 2: swamp, 3: village, 4: castle, 5: throne };
