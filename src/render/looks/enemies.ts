import type { EnemyId } from '../../sim/config';
import type { Recipe, Source } from '../characters';

/** Looks of all enemies. Every one must be recognisable at a glance from the usual camera distance. */
export interface EnemyLook extends Recipe {
  /** clip used on the road */
  walk: string;
  /** units from the ground to the top of the head: places health bars and effects */
  height: number;
}

const SKULL = /_(Head|Skull|Jaw|Eyes)$/;
const all = (file: Source['file']): Source[] => [{ file, include: /./ }];

const minion: EnemyLook = {
  base: 'Skeleton_Minion', sources: all('Skeleton_Minion'), look: { tint: 0xe2dac8, sat: 0.45, rim: 0x5f86c8, rimPower: 0.5 }, eyes: [0.3, 3.4, 1.9], scale: 0.98, head: 0.76, walk: 'Walking_D_Skeletons', height: 2.05,
  attach: [{ prop: 'Skeletons/Skeleton_Blade', bone: 'handslotr' }],
};
const rogue: EnemyLook = {
  base: 'Skeleton_Rogue', sources: all('Skeleton_Rogue'), look: { tint: 0xc4bccc, sat: 0.5, rim: 0x8a6cd8, rimPower: 0.55 }, eyes: [2.6, 1.0, 4.2], scale: 0.9, head: 0.78, walk: 'Running_C', height: 2,
  attach: [{ prop: 'Skeletons/Skeleton_Blade', bone: 'handslotr', scale: 0.8 }, { prop: 'Skeletons/Skeleton_Blade', bone: 'handslotl', scale: 0.8 }],
};
const warrior: EnemyLook = {
  base: 'Skeleton_Warrior', sources: all('Skeleton_Warrior'), look: { tint: 0xccc4be, sat: 0.55, rim: 0xc8783f, rimPower: 0.45, metal: 0.25 }, eyes: [4.5, 1.5, 0.2], scale: 1.24, head: 0.76, walk: 'Walking_B', height: 2.75,
  attach: [{ prop: 'Skeletons/Skeleton_Axe', bone: 'handslotr' }, { prop: 'Skeletons/Skeleton_Shield_Large_A', bone: 'handslotl', name: 'shield' }],
};
const mage: EnemyLook = {
  base: 'Skeleton_Mage', sources: all('Skeleton_Mage'), look: { tint: 0xb8b4c8, sat: 0.6, rim: 0x3fe0a0, rimPower: 0.8 }, eyes: [0.4, 5, 2.4], scale: 1.12, head: 0.8, walk: 'Walking_A', height: 2.9,
  attach: [{ prop: 'Skeletons/Skeleton_Staff', bone: 'handslotr', scale: 1.1 }],
};
const wraith: EnemyLook = {
  base: 'Rogue_Hooded', sources: [{ file: 'Rogue_Hooded', include: /^(?!.*Leg)/, look: { blackFace: true } }, { file: 'Skeleton_Rogue', include: /_Eyes$/ }],
  look: { tint: 0x9fd4ff, sat: 0.1, rim: 0x7fd8ff, rimPower: 2.4, ghost: true }, eyes: [2, 5, 6.5], scale: 1.12, head: 0.82, walk: 'Walking_C', height: 2.7, attach: [],
};
const boss: EnemyLook = {
  base: 'Knight', sources: [{ file: 'Knight', include: /^(?!.*_Head$)/ }, { file: 'Skeleton_Warrior', include: SKULL, look: { tint: 0x8c7a70, metal: 0 } }],
  look: { tint: 0x6e6672, sat: 0.55, rim: 0xff4a24, rimPower: 0.42, metal: 0.6 }, eyes: [9, 0.7, 0.2], scale: 2.55, head: 0.76, walk: 'Walking_B', height: 5.6,
  attach: [{ prop: 'Adventures/sword_2handed', bone: 'handslotr', scale: 1.25 }],
};
/** The same body, bigger and in other colours. */
const variant = (l: EnemyLook, scale: number, dye: number, rim: number): EnemyLook => ({ ...l, scale: l.scale * scale, height: l.height * scale, look: { ...l.look, dye, rim } });

export const ENEMY_LOOKS: Record<EnemyId, EnemyLook> = {
  minion1: minion, minion2: variant(minion, 1.1, 0x3f6fd0, 0x5f9cff), minion3: variant(minion, 1.22, 0xd0a030, 0xffc850),
  rogue1: rogue, rogue2: variant(rogue, 1.06, 0xc03030, 0xff5a50), rogue3: variant(rogue, 1.14, 0x202028, 0xd050ff),
  warrior1: warrior, warrior2: variant(warrior, 1.1, 0x4a5a70, 0x8fb8ff), warrior3: variant(warrior, 1.22, 0x902020, 0xff5030),
  mage1: mage, mage2: variant(mage, 1.08, 0x7030b0, 0xc070ff), mage3: variant(mage, 1.2, 0xc09030, 0xffd060),
  wraith1: wraith, wraith2: variant(wraith, 1.1, 0x70ffb0, 0x60ffa0), wraith3: variant(wraith, 1.24, 0xff7090, 0xff5080),
  boss1: boss, boss2: variant(boss, 1, 0x2f8050, 0x40ff90), boss3: variant(boss, 1, 0xd07020, 0xff9030), boss4: variant(boss, 1.05, 0x902018, 0xff4020), boss5: variant(boss, 1.12, 0x5030a0, 0xb060ff),
};
