import { NIGHT } from '../stage';
import { crypt, fenceRing, litter, mountains, treeRing } from './common';
import type { Scenery } from './site';

/** 3 南瓜荒村 */
export const village: Scenery = {
  palette: NIGHT,
  ground: { road: 'cobblestone_floor_08', wild: 'forest_ground_04', roadTint: [0.62, 0.66, 0.78], wildDark: [0.3, 0.33, 0.34], wildLight: [0.44, 0.42, 0.4] },
  lanterns: { prop: 'Halloween/post_lantern', part: '_lantern', scale: 0.95, color: 0xffa14d, kind: 'fire', at: [[-19,2.4,0],[-11.6,-12,1],[-9.4,1,1.2],[-3,11.4,3.1],[3.8,-1.6,2.2],[12.6,10,4.4]] },
  gate: { color: 0x35ffb0, power: 90 },
  build(s) {
    crypt(s);
    litter(s, ['Medieval/rock_single_B', 'Medieval/rock_single_C'], 80, () => 3 + s.random() * 4);
    fenceRing(s);
    treeRing(s, ['Halloween/tree_dead_large', 'Halloween/tree_dead_medium', 'Halloween/tree_dead_small'], 170);
    mountains(s);
  },
};
