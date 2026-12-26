import type { EnemyId } from '../../sim/config';
import { boss1, boss2, boss3, boss4, boss5, jack } from './bosses';
import type { EnemyLook } from './look';
import { mage1, mage2, mage3 } from './mages';
import { minion1, minion2, minion3 } from './minions';
import { rogue1, rogue2, rogue3 } from './rogues';
import { warrior1, warrior2, warrior3 } from './warriors';
import { wraith1, wraith2, wraith3 } from './wraiths';

export type { EnemyLook } from './look';
/** Gaunt instead of toy-like: a smaller head on a longer body. Bosses grow broad as well. And nobody has washed since the burial. */
const AGE: Partial<Record<EnemyId, [wear: number, gore: number]>> = {
  minion1: [1, 0.5], minion2: [0.9, 0.35], minion3: [0.6, 0.3], rogue1: [0.9, 0.5], rogue2: [0.7, 0.4], rogue3: [0.6, 0.3], warrior1: [1, 0.8], warrior2: [0.95, 0.6], warrior3: [0.75, 0.8],
  mage1: [0.8, 0.2], mage2: [0.7, 0.4], mage3: [0.6, 0.75], boss1: [0.8, 0.5], boss2: [0.8, 0.15], boss3: [0.9, 0.3], boss4: [0.9, 1], boss5: [0.65, 0.5], jack: [0.9, 0.3],
};
type Looks = Record<Exclude<EnemyId, 'totem'>, EnemyLook>;
const undead = (looks: Looks): Looks => Object.fromEntries(Object.entries(looks).map(([id, l]) => {
  const [wear, gore] = AGE[id as EnemyId] ?? [0, 0];
  const [tall, wide] = l.look.ghost ? [1.08, 1] : id.startsWith('boss') || id === 'jack' ? [1.12, 1.04] : [1.16, 0.97];
  const legs = l.look.ghost ? 1 : 1.5;
  return [id, { ...l, look: { wear, gore, ...l.look }, tall, wide, legs, head: l.head * 0.84, height: (l.height + (legs - 1) * 0.52 * l.scale) * tall }];
})) as Looks;

const walking = undead({
  minion1, minion2, minion3, rogue1, rogue2, rogue3, warrior1, warrior2, warrior3, mage1, mage2, mage3, wraith1, wraith2, wraith3, boss1, boss2, boss3, boss4, boss5, jack,
});
/** The totem is no figure at all (see render/feats.ts): only its height is of any use. */
export const ENEMY_LOOKS: Record<EnemyId, EnemyLook> = { ...walking, totem: { ...minion1, height: 4.1, aura: undefined } };
