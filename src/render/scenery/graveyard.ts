import { NIGHT } from '../stage';
import { crypt, fenceRing, litter, mountains, treeRing } from './common';
import type { Scenery } from './site';

/** 1 殘燭墓園 */
export const graveyard: Scenery = {
  palette: NIGHT,
  ground: { road: 'cobblestone_floor_08', wild: 'forest_ground_04', roadTint: [0.62, 0.66, 0.78], wildDark: [0.3, 0.33, 0.34], wildLight: [0.44, 0.42, 0.4] },
  lanterns: {
    prop: 'Halloween/post_lantern', part: '_lantern', scale: 0.95, color: 0xffa14d, kind: 'fire',
    at: [[-7.2, -12.1, 0], [-1.6, -3.4, 2.4], [-22.2, 3.4, 1.2], [-6.6, 11.8, 3.1], [6.1, -4.3, 2.2], [17.9, -8.4, 4.4]],
  },
  gate: { color: 0x35ffb0, power: 90 },
  low: [2],
  build(s) {
    const r = s.random;
    crypt(s);
    s.batch.add('Halloween/arch', -18.6, -9.35, { rot: Math.PI / 2 + 0.05, scale: 1.12 });
    // graves in loose rows, everything a little crooked
    const graves = ['Halloween/gravestone', 'Halloween/grave_A', 'Halloween/grave_B', 'Halloween/gravemarker_A', 'Halloween/gravemarker_B', 'Halloween/grave_A_destroyed'];
    for (let gz = -13; gz <= 14; gz += 2.7) for (let gx = -22; gx <= 22; gx += 2.5) {
      const x = gx + (r() - 0.5) * 1.1;
      const z = gz + (r() - 0.5) * 0.9;
      if (r() > 0.62 || !s.free(x, z, 0.75)) continue;
      s.put(graves[Math.floor(r() * graves.length)], x, z, { rot: (r() - 0.5) * 0.5, scale: 0.62 + r() * 0.25, tilt: (r() - 0.5) * 0.16, lean: (r() - 0.5) * 0.2, y: -0.05 });
      if (r() < 0.22) s.put('Halloween/candle_triple', x + 0.5, z + 0.7, { scale: 0.8 });
    }
    litter(s, ['Halloween/bone_A', 'Halloween/bone_B', 'Halloween/bone_C', 'Halloween/skull', 'Halloween/ribcage', 'Medieval/rock_single_B', 'Medieval/rock_single_C', 'Medieval/rock_single_D'], 130,
      (name) => (name.startsWith('Medieval') ? 3 + r() * 4 : name.endsWith('skull') ? 0.36 + r() * 0.14 : 0.6 + r() * 0.35), (name) => (name.endsWith('ribcage') ? 0.25 : 0.02));
    for (const [name, x, z, rot, scale] of [
      ['Halloween/coffin_decorated', -7.6, -6.4, 0.5, 0.75], ['Halloween/coffin', 4.6, 8.2, -0.7, 0.75], ['Halloween/shrine_candles', -14.2, -2.2, 0.4, 0.95], ['Halloween/shrine', 6.6, 6.2, -0.4, 0.95],
      ['Dungeon/rubble_half', -20.6, -2.2, 0.3, 0.6], ['Dungeon/wall_broken', 4.2, -13.6, 0.12, 0.8], ['Dungeon/wall_archedwindow_open', 7.6, -14.2, -0.06, 0.8], ['Dungeon/wall_cracked', 21.6, 1.6, Math.PI / 2 + 0.1, 0.8],
      ['Dungeon/wall_arched', -13.4, 13.4, 0.1, 0.8], ['Dungeon/wall_broken', -10, 13.9, -0.12, 0.8], ['Halloween/plaque_candles', 16.6, 11.4, -0.8, 1],
    ] as [string, number, number, number, number][]) s.put(name, x, z, { rot, scale, y: -0.08 });
    fenceRing(s);
    // dead trees: a few inside, a dense dark ring outside
    for (const [x, z, scale] of [[-21, 10.2, 1.5], [5.6, 12.8, 1.35], [-1.8, 1.6, 1.1], [20.8, 4.8, 1.5], [15.6, -12.4, 1.4], [-6, -13.6, 1.3], [-20.4, 5.6, 1.15]]) s.put('Halloween/tree_dead_large', x, z, { rot: r() * 6.28, scale });
    treeRing(s, ['Halloween/tree_dead_large', 'Halloween/tree_dead_medium', 'Halloween/tree_dead_small'], 170);
    mountains(s);
  },
};
