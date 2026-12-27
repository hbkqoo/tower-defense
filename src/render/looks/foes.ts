import type { EnemyId } from '../../sim/config';
import type { FigureLook, Thing } from '../figures';
import { CLOTH, around, drape, lathe, lit, of, put, type P3 } from './shapes';

/**
 * The bodies of the enemies, with the proportions of real people (public/models/foes, made by tools/build_figures.py).
 * What they are called and how they walk, which light follows them and which sparks they leave stands in enemies.ts;
 * should a file not arrive, the figure that is described there takes the part.
 */
const RED = 0x9c1016;
const knife = (hand: 'l' | 'r', scale: number): Thing => ({ file: 'foes/dagger', hand, scale });
const flame = (at: P3, length: number, wide: number, lean: number) => put(lathe([[0, 0], [wide, length * 0.22], [wide * 0.75, length * 0.5], [0, length]], 6), at, [lean, at[0] * 5, 0]);
/** what burns in the empty collar of the dread knight */
const ghostFire = () => [
  ...of(0x2a8cff, { ...lit(2.2), wave: 0.05 }, flame([0, 0, 0], 1.05, 0.24, -0.12), ...around(5, () => flame([0, 0, 0.12], 0.66, 0.13, 0.22))),
  ...of(0xd8f4ff, { ...lit(3), wave: 0.03 }, flame([0, 0.02, 0.05], 0.55, 0.13, 0)),
];
/** the fire inside the head of the pumpkin lord: green for those that are not him */
const jackOf = (fire: number): FigureLook => ({
  file: 'foes/boss3', tall: 5.7, light: 1.1,
  arms: [
    { file: 'foes/pumpkin', hand: 'head', at: [0, 0.8, 0.1], turn: [0.12, 0, 0.08], light: 0.95, shine: { of: 0xe47a30, as: fire, much: 4, from: 0.56 } },
    { file: 'foes/scythe', hand: 'r', at: [0, 0.5, 0.2], turn: [Math.PI, 0, 0], scale: 2 },
  ],
});

export const FOES: Partial<Record<EnemyId, FigureLook>> = {
  minion1: { file: 'foes/minion1', tall: 2.8, light: 1.1, free: true, arms: [{ file: 'foes/rusty-sword', hand: 'r', at: [0, 0.42, 0], scale: 0.62 }] },
  minion2: {
    file: 'foes/minion1', tall: 3, light: 0.85, arms: [
      { file: 'foes/legion-helmet', hand: 'head', at: [0, 0.2, 0], scale: 0.42, light: 1.5 },
      { file: 'foes/spear', hand: 'r', at: [0, 0.5, 0], scale: 1.5, light: 1.4 },
      { attach: { shape: () => of(RED, { ...CLOTH, wave: 0.06 }, drape({ top: 0.3, bottom: 0.62, height: 1.35, from: Math.PI - 1.25, to: Math.PI + 1.25, cols: 11, rows: 4, rag: 0.3, fold: 0.05 })), bone: 'chest' }, hand: 'chest', at: [0, 0.24, 0] },
      { attach: { shape: () => of(RED, { ...CLOTH, wave: 0.03 }, drape({ top: 0.24, bottom: 0.34, height: 0.55, cols: 12, rows: 2, rag: 0.4, fold: 0.03 })), bone: 'hips' }, hand: 'hips', at: [0, 0.12, 0] },
    ],
  },
  minion3: { file: 'foes/minion3', tall: 3.6, light: 1.5, held: { way: [0, 1, 0], as: 'y' }, shine: { of: 0xd01010, as: 0xff2010, much: 6 } },
  rogue1: { file: 'foes/rogue1', tall: 2.65, light: 1.5, free: true, arms: [knife('r', 3.4), knife('l', 3.4)], shine: { of: 0x6c9cb4, as: 0x30e0d0, much: 5 } },
  rogue2: { file: 'foes/rogue2', tall: 2.7, light: 1.2, free: true, upright: 0.6, arms: [knife('r', 4), knife('l', 4)] },
  rogue3: { file: 'foes/rogue3', tall: 3, light: 1.5, free: true, held: { way: [-0.55, -0.6, -0.55], as: 'y' } },
  warrior1: { file: 'foes/warrior1', tall: 3.5, light: 1.25, free: true, held: { way: [-0.41, 0.39, 0.82], as: 'y' } },
  warrior2: { file: 'foes/warrior2', tall: 3.7, light: 1.15, free: true, held: { way: [-0.4, -0.65, 0.65], as: 'y' }, shine: { of: 0x54b4cc, as: 0x40b0ff, much: 6 } },
  warrior3: {
    file: 'foes/warrior3', tall: 3.8, light: 1.3, free: true, arms: [
      { file: 'foes/waraxe', hand: 'r', at: [0, 0.4, 0], turn: [0, 0, Math.PI / 2], scale: 3, light: 0.8 },
      { file: 'foes/greatshield', hand: 'l', at: [-0.7, 0, -0.2], turn: [Math.PI, 0, -Math.PI / 2], scale: 1.35, light: 0.7, part: 'shield' },
      { attach: { shape: ghostFire, bone: 'head' }, hand: 'head', at: [0, -0.1, 0] },
    ],
  },
  mage1: { file: 'foes/mage1', tall: 3.6, light: 1.8, held: { way: [-0.05, 0.99, 0.07], as: 'y' }, shine: { of: 0x549cb4, as: 0x30ffb0, much: 3 } },
  mage2: { file: 'foes/mage2', tall: 3.4, light: 1.8, held: { way: [0, 1, 0], as: 'y' }, hold: [{ clip: 'Unarmed_Idle', at: 0.2, bones: /(arm|wrist|hand|handslot)r$/ }] },
  mage3: { file: 'foes/mage3', tall: 3.9, light: 1.8, held: { way: [0, -1, 0], as: 'y' } },
  wraith1: { file: 'foes/wraith1', tall: 3, light: 1, ghost: true },
  wraith2: { file: 'foes/wraith2', tall: 3.1, light: 1, ghost: true },
  wraith3: { file: 'foes/wraith3', tall: 3.6, light: 1.6, ghost: true, arms: [{ file: 'foes/scythe', hand: 'r', at: [-0.05, 0.4, -0.25], turn: [Math.PI, 0, 0], scale: 1.45, light: 1.6 }] },
  boss1: { file: 'foes/boss1', tall: 6.9, light: 1.9, free: true, held: { way: [0, -1, 0], as: 'y' } },
  boss2: { file: 'foes/boss2', tall: 7.2, light: 1.25, held: { way: [-0.07, 0.99, 0.07], as: 'y' } },
  boss3: jackOf(0xffa030),
  jack: jackOf(0x40ff90),
  boss4: { file: 'foes/boss4', tall: 7, light: 1.7, held: { way: [0, 0, 1], as: 'y' } },
  boss5: { file: 'foes/boss5', tall: 8.4, light: 1.7, held: { way: [-0.06, 0.97, 0.24], as: 'y' }, shine: { of: 0x84e4e4, as: 0x9060ff, much: 2.5, from: 0.3 } },
};
