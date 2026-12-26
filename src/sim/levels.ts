import type { BossId, EnemyId, EnemyKind, Mode, Tier } from './config';
import { Path, type Vec2 } from './path';

export type LevelId = 1 | 2 | 3 | 4 | 5;
export interface Group { enemy: EnemyId; count: number; gap: number; delay: number }
export interface Wave { groups: Group[]; bonus: number }
/** World units are metres-ish: a skeleton is about 2.3 units tall. +x is screen right, +z is towards the camera. */
export interface Level {
  id: LevelId; name: string; story: string;
  /** what to expect, shown when choosing a map */
  hint: string;
  path: Path;
  /** where the sacred fire stands; the road ends in front of it */
  altar: Vec2;
  /** where the dead come out, and the direction (rotation about y, 0 = towards +z) they walk off in */
  gate: Vec2 & { yaw: number };
  /** build sites */
  pads: readonly Vec2[];
  startGold: number;
  /** multiplies the hit points of everything but the boss */
  hp: number;
  waves: readonly Wave[]; boss: BossId;
}

/** Half the width of the road. */
export const ROAD = 1.7;
/** The part of the world that belongs to the board. */
export const BOUNDS = { x: 24, z: 15 };

const xz = (list: [number, number][]): Vec2[] => list.map(([x, z]) => ({ x, z }));
const g = (enemy: EnemyId, count: number, gap: number, delay = 0): Group => ({ enemy, count, gap, delay });
const BONUS = [40, 45, 50, 55, 60, 65, 70, 80, 90, 0];

function level(o: Omit<Level, 'path' | 'altar' | 'gate' | 'pads' | 'waves'> & { road: [number, number][]; altar: [number, number]; pads: [number, number][]; waves: Group[][] }): Level {
  const path = new Path(xz(o.road));
  const start = path.at(0);
  const { road: _, ...rest } = o;
  return {
    ...rest, path, altar: xz([o.altar])[0], pads: xz(o.pads), gate: { x: start.x - start.dx * 4.5, z: start.z - start.dz * 4.5, yaw: Math.atan2(start.dx, start.dz) },
    waves: o.waves.map((groups, i) => ({ groups, bonus: BONUS[i] })),
  };
}

export const LEVELS: Record<LevelId, Level> = {
  1: level({
    id: 1, name: '殘燭墓園', story: '月夜裡，亡者從墓穴爬出，要撲滅最後一座聖火。', hint: '各種敵人都會出現，適合熟悉每種塔。', startGold: 280, hp: 1, boss: 'boss1',
    road: [[-21, -9.5], [-14, -9], [-6.5, -9.5], [-3, -5], [-7.5, -1], [-14, 1], [-15.5, 6], [-10, 9.5], [-2.5, 8.5], [2.5, 4], [4, -3], [8.5, -8], [15, -6.5], [15.5, 0], [13.5, 6]],
    altar: [12.6, 9],
    pads: [[-17.5, -5.4], [-10.5, -5.4], [0.8, -8.8], [-10.6, -13], [-0.1, -1.5], [-11.2, 5], [-5.6, 4.6], [-18.8, 2.2], [1.4, 11], [7.4, -0.9], [11.4, -3], [11.2, -11.6], [19.4, -3.4], [9.6, 4]],
    waves: [
      [g('minion1', 8, 1.4)],
      [g('minion1', 9, 1.1), g('rogue1', 4, 0.9, 9)],
      [g('rogue1', 10, 0.7), g('minion1', 8, 0.9, 6)],
      [g('minion1', 12, 0.8), g('warrior1', 4, 2.4, 4)],
      [g('minion1', 14, 0.75), g('mage1', 2, 5, 3), g('rogue1', 8, 0.6, 11)],
      [g('wraith1', 9, 1.1), g('warrior1', 5, 2, 5), g('minion2', 5, 1, 12)],
      [g('rogue1', 18, 0.42), g('warrior1', 6, 1.9, 4), g('mage1', 2, 4, 8)],
      [g('wraith1', 12, 0.9), g('minion2', 13, 0.6, 4), g('mage1', 3, 3, 6)],
      [g('warrior1', 8, 1.4), g('rogue2', 10, 0.5, 6), g('wraith1', 8, 0.8, 12), g('warrior2', 2, 3, 10), g('mage1', 3, 3, 8)],
      [g('boss1', 1, 1), g('minion1', 14, 1.4, 6), g('warrior1', 6, 3, 14), g('wraith1', 8, 1.5, 22)],
    ],
  }),
  2: level({
    id: 2, name: '腐水沼澤', story: '聖火照不進的水澤裡，溺死的亡魂正浮出水面。', hint: '路很長但塔位分散，幽靈與死靈法師特別多。', startGold: 300, hp: 0.989, boss: 'boss2',
    road: [[-21, 9], [-14, 10], [-7.5, 8.5], [-6, 3.5], [-11, 0], [-17, -2.5], [-17, -8], [-10.5, -10.5], [-3.5, -8.5], [0, -3], [2.5, 3], [7, 8], [13.5, 8.2], [17.3, 3.6], [14.5, -1.4], [9.3, -3.4], [7.6, -8], [11.6, -11]],
    altar: [15, -10.6],
    pads: [[-7.4, 12.2], [-4.2, 0.4], [-10, -4.2], [-13.4, 3.2], [-15, -13], [-3.8, -12.4], [1.6, -7.4], [-0.4, 4.6], [6.8, 11.4], [12.8, 11.8], [19, -1.2], [14.8, -5], [9.8, 1.2], [5.4, -3.2]],
    waves: [
      [g('minion1', 10, 1.2)],
      [g('minion1', 8, 1), g('wraith1', 3, 2, 6)],
      [g('rogue1', 10, 0.7), g('minion1', 9, 0.8, 5)],
      [g('wraith1', 8, 1.2), g('minion2', 6, 1.2, 4)],
      [g('minion1', 14, 0.7), g('mage1', 3, 4, 3), g('rogue1', 8, 0.6, 10)],
      [g('wraith1', 11, 1), g('warrior1', 5, 2, 4)],
      [g('rogue2', 12, 0.55), g('minion2', 9, 0.9, 4), g('mage1', 3, 3, 6)],
      [g('wraith2', 9, 1), g('minion2', 14, 0.6, 4), g('mage1', 3, 3, 6)],
      [g('wraith2', 9, 0.9), g('warrior1', 8, 1.5, 4), g('rogue2', 9, 0.5, 12), g('mage2', 3, 3, 8)],
      [g('boss2', 1, 1), g('minion2', 13, 1.4, 6), g('warrior1', 5, 3, 14), g('wraith1', 9, 1.5, 22)],
    ],
  }),
  3: level({
    id: 3, name: '南瓜荒村', story: '豐收祭那夜，整座村子都沒有再醒來。', hint: '彎道很多，敵人成群又跑得快，範圍攻擊最有效。', startGold: 320, hp: 1.13, boss: 'boss3',
    road: [[-21, 0], [-16.5, -1], [-14, -6.5], [-9.5, -9.5], [-5.5, -6], [-6.5, 0], [-9.5, 5], [-6, 9.8], [-0.5, 8], [1, 2.5], [1, -4], [4.5, -9], [10, -8], [11.5, -2.5], [8.5, 2.5], [10, 7.5], [15, 7]],
    altar: [18.2, 6],
    pads: [[-12.2, -2.2], [-17.4, -7.2], [-4.4, -10.2], [-8.6, -4.8], [-3.8, 2.2], [-12, 2.2], [-4.8, 6.6], [3.6, 7.2], [-2, -5.4], [0, -9.4], [5.6, -5.8], [13.8, 0.6], [6.8, -1.4], [5.2, 2.8], [7.4, 9.6]],
    waves: [
      [g('minion1', 13, 0.85)],
      [g('rogue1', 11, 0.7), g('minion1', 5, 1, 5)],
      [g('minion1', 16, 0.55), g('rogue1', 8, 0.6, 6)],
      [g('minion2', 11, 0.8), g('rogue1', 11, 0.5, 5)],
      [g('rogue2', 10, 0.6), g('minion1', 15, 0.5, 4), g('mage1', 3, 3, 5)],
      [g('minion2', 14, 0.65), g('warrior1', 6, 1.8, 3)],
      [g('rogue2', 19, 0.38), g('wraith1', 8, 1, 4)],
      [g('minion2', 24, 0.4), g('mage2', 3, 3, 4), g('rogue2', 10, 0.5, 9)],
      [g('warrior2', 6, 1.8), g('rogue3', 9, 0.6, 5), g('wraith2', 8, 0.8, 11), g('mage2', 2, 3, 8)],
      [g('boss3', 1, 1), g('rogue2', 12, 1.1, 5), g('minion2', 15, 1.2, 10), g('warrior1', 6, 3, 14)],
    ],
  }),
  4: level({
    id: 4, name: '傾頹城堡', story: '城牆擋得住活人的軍隊，卻擋不住戰死的守軍。', hint: '路最短、敵人裝甲最重，準備好魔法、毒和破甲。', startGold: 420, hp: 0.526, boss: 'boss4',
    road: [[-21, 6], [-14.5, 6.5], [-9, 3], [-8, -3.5], [-3, -7.5], [3, -5], [5, 1], [9, 5], [14, 2.5], [15, -3.5]],
    altar: [15.2, -6.8],
    pads: [[-12.8, 9.4], [-13.2, 2.4], [-7.4, 6.2], [-5.2, 0.8], [-11.8, -2], [-9.2, -7.4], [-3.4, -3.4], [1.2, -10], [5.2, -7.4], [0.8, -1.6], [7.6, -1.8], [2.4, 3], [14.6, 6.4]],
    waves: [
      [g('minion2', 8, 1.5)],
      [g('minion1', 8, 1), g('warrior1', 2, 4, 5)],
      [g('minion2', 9, 1), g('rogue1', 7, 0.8, 5)],
      [g('warrior1', 7, 2.2)],
      [g('minion2', 10, 0.9), g('warrior1', 4, 2.2, 3), g('mage1', 2, 4, 6)],
      [g('wraith2', 7, 1.4), g('warrior1', 5, 2.2, 5)],
      [g('warrior2', 5, 2.4), g('rogue2', 9, 0.7, 5), g('mage2', 2, 4, 7)],
      [g('minion3', 13, 0.9), g('warrior2', 5, 2.4, 4)],
      [g('warrior3', 2, 3.5), g('warrior2', 5, 2.2, 4), g('mage2', 2, 3, 8), g('wraith2', 7, 1.1, 12)],
      [g('boss4', 1, 1), g('minion3', 11, 1.8, 7), g('warrior2', 4, 4, 14), g('rogue3', 7, 1.4, 24)],
    ],
  }),
  5: level({
    id: 5, name: '亡者王座', story: '聖火最後的火種，就供在亡者之王的王座前。', hint: '道路繞著聖火盤旋，全是精銳，還有最後的王。', startGold: 420, hp: 0.741, boss: 'boss5',
    road: [[-21, 9.5], [-13, 10.5], [-4, 10.8], [5, 10.5], [13, 9], [17.5, 4], [17, -3], [12, -8.5], [4, -10.3], [-5, -10], [-11.5, -6.5], [-12.5, -0.5], [-8, 3.8], [-1, 4.2], [4.5, 2.5]],
    altar: [5.6, -1],
    pads: [[-16.2, 6.8], [4.2, 7.2], [8.8, 6.8], [14.4, 3], [13.8, -1.8], [10.8, -5.4], [8.8, -13], [6.2, -6.8], [-2, -7.2], [-6.4, -13], [-7, -5.8], [-9.4, -1.8], [-11.8, 5.4], [-7.4, 7.4], [-5.6, 1], [-0.4, 7.4]],
    waves: [
      [g('minion2', 11, 1.2)],
      [g('rogue2', 8, 0.8), g('minion2', 9, 0.9, 5)],
      [g('warrior1', 5, 2), g('minion2', 9, 0.8, 4), g('mage1', 2, 4, 5)],
      [g('wraith2', 10, 1), g('minion2', 10, 0.8, 4)],
      [g('minion3', 13, 0.8), g('mage2', 3, 3.5, 4)],
      [g('rogue3', 13, 0.55), g('warrior2', 6, 2, 4)],
      [g('wraith3', 9, 1.1), g('minion3', 11, 0.8, 4), g('mage2', 2, 4, 6)],
      [g('warrior3', 6, 2), g('rogue3', 11, 0.6, 5), g('mage2', 3, 3, 7)],
      [g('warrior3', 6, 1.9), g('wraith3', 10, 0.9, 5), g('minion3', 14, 0.7, 9), g('mage3', 3, 3, 7)],
      [g('boss5', 1, 1), g('minion3', 16, 1.6, 7), g('warrior3', 5, 4, 15), g('wraith3', 8, 1.8, 24), g('mage3', 2, 6, 18)],
    ],
  }),
};
export const LEVEL_IDS: readonly LevelId[] = [1, 2, 3, 4, 5];

const BOSSES: readonly BossId[] = ['boss1', 'boss2', 'boss3', 'boss4', 'boss5'];
/** Endless waves come in a cycle of five themes: swarm, rush, armour, ghosts, boss. */
const THEMES: ((e: (kind: Exclude<EnemyKind, 'boss'>, weaker?: number) => EnemyId, n: (base: number) => number, boss: BossId) => Group[])[] = [
  (e, n) => [g(e('minion'), n(22), 0.45), g(e('mage'), n(3), 3, 4), g(e('warrior', 1), n(4), 2, 6)],
  (e, n) => [g(e('rogue'), n(20), 0.4), g(e('wraith', 1), n(8), 0.9, 5)],
  (e, n) => [g(e('warrior'), n(9), 1.6), g(e('mage'), n(3), 3, 5), g(e('minion', 1), n(10), 0.8, 7)],
  (e, n) => [g(e('wraith'), n(14), 0.8), g(e('rogue', 1), n(10), 0.5, 8)],
  (e, n, boss) => [g(boss, 1, 1), g(e('minion'), n(12), 1.2, 5), g(e('warrior', 1), n(5), 2.5, 12)],
];

/** The wave with this index (0 = first), or null when the campaign has no more. */
export function waveOf(level: Level, index: number, mode: Mode): Wave | null {
  if (index < level.waves.length) return mode === 'endless' && index === level.waves.length - 1 ? { ...level.waves[index], bonus: 100 } : level.waves[index];
  if (mode !== 'endless') return null;
  const n = index - level.waves.length;
  const tier = Math.min(3, 2 + Math.floor((n + level.id - 1) / 5));
  const id = (kind: Exclude<EnemyKind, 'boss'>, weaker = 0) => `${kind}${Math.max(1, tier - weaker) as Tier}` as EnemyId;
  const boss = BOSSES[(level.id - 1 + Math.floor(n / 5) + 1) % BOSSES.length];
  // more and more of them, up to what a screen can hold
  return { groups: THEMES[n % 5](id, (base) => Math.round(base * Math.min(1.6, 1 + n * 0.03)), boss), bonus: 100 + n * 5 };
}
