import { NIGHT } from '../stage';
import { crypt, fenceRing, litter, mountains, treeRing } from './common';
import type { Scenery } from './site';

/** 5 亡者王座 */
export const throne: Scenery = {
  palette: NIGHT,
  ground: { road: 'cobblestone_floor_08', wild: 'forest_ground_04', roadTint: [0.62, 0.66, 0.78], wildDark: [0.3, 0.33, 0.34], wildLight: [0.44, 0.42, 0.4] },
  lanterns: { prop: 'Halloween/post_lantern', part: '_lantern', scale: 0.95, color: 0xffa14d, kind: 'fire', at: [[-17,13,0],[0,13,1],[19.6,7,1.2],[15,-10.6,3.1],[-9,-12,2.2],[-15,-3,4.4]] },
  gate: { color: 0x35ffb0, power: 90 },
  build(s) {
    crypt(s);
    litter(s, ['Medieval/rock_single_B', 'Medieval/rock_single_C'], 80, () => 3 + s.random() * 4);
    fenceRing(s);
    treeRing(s, ['Halloween/tree_dead_large', 'Halloween/tree_dead_medium', 'Halloween/tree_dead_small'], 170);
    mountains(s);
  },
};
