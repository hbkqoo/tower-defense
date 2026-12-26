import type { DamageType, TowerStats } from './config';

/** The one who goes into the game with the player. All of them are our own; only their trades are as old as the hills. */
export type HeroId = 'crusader' | 'barbarian' | 'sorceress' | 'amazon' | 'druid' | 'necromancer' | 'hunter' | 'assassin' | 'monk' | 'artificer';
export type HeroEffects = Pick<TowerStats, 'slow' | 'slowTime' | 'burnDps' | 'burnTime' | 'stun' | 'knockback' | 'poisonDps' | 'poisonTime' | 'poisonStacks' | 'brittle' | 'brittleTime'>;

export interface HeroDef {
  name: string; /** one or two words for the card */ role: string;
  /** how he fights, and what is special about him */
  desc: string;
  hp: number; damage: number; type: DamageType; cooldown: number;
  /** how far he strikes, how many at once, and how many he stops on the road */
  reach: number; targets: number; holds: number;
  /** share of the damage that he shrugs off; share of his life that he gets back every second */
  guard: number; mend: number;
  pierce?: number; /** everybody this close to the one he hits is hit as well */ splash?: number;
  effects?: HeroEffects;
  ult: { name: string; desc: string; cooldown: number; /** seconds that it goes on, 0: a single blow */ time: number; every: number; /** times his own damage */ power: number; reach: number; targets: number; effects?: HeroEffects };
}

/** What is special about one of them besides the numbers. */
export const TRAITS = {
  /** crusader: soldiers this close to him recover this share of their life every second */
  crusader: { radius: 5, mend: 0.04, holds: 8 },
  /** barbarian: strikes faster the worse he is hurt, up to this much */
  barbarian: { rage: 0.8 },
  /** druid: what the bear is, compared to the man */
  druid: { holds: 6, guard: 0.5, damage: 2, targets: 4, reach: 2.3, knockback: 1.2 },
  /** necromancer: whoever falls this close to him bursts, and tears this share of his life out of those around him; a soul gives him this share of his own back */
  necromancer: { radius: 7, share: 0.1, burst: 1.9, sip: 0.012 },
  /** hunter: so much more against lords and necromancers */
  hunter: { prey: 0.7 },
  /** assassin: whoever has less than this left dies at once, except lords */
  assassin: { finish: 0.22 },
  /** monk: every third blow throws back; soldiers around him are healed by it */
  monk: { third: 3, knockback: 1.6, radius: 2.4 },
  /** artificer: towers this close to him work faster, and find their voice again twice as fast */
  artificer: { radius: 6.5, haste: 0.15, wake: 2, over: 0.6 },
} as const;

export const HEROES: Record<HeroId, HeroDef> = {
  crusader: {
    name: '聖騎士 奧德溫', role: '堅守', desc: '一人擋住 4 個敵人，身邊的士兵會持續回血。',
    hp: 640, damage: 42, type: 'physical', cooldown: 1, reach: 1.9, targets: 2, holds: 4, guard: 0.35, mend: 0.012,
    ult: { name: '不落聖盾', desc: '6 秒內不會受傷，能擋住 8 個敵人。身邊的敵人暈眩，所有士兵補滿血。', cooldown: 50, time: 6, every: 0, power: 3, reach: 4.5, targets: 99, effects: { stun: 1.2 } },
  },
  barbarian: {
    name: '狂戰士 布洛克', role: '近戰橫掃', desc: '一斧掃過 3 個敵人，傷得越重打得越快。',
    hp: 520, damage: 42, type: 'physical', cooldown: 1.15, reach: 2.1, targets: 3, holds: 2, guard: 0.15, mend: 0.012,
    ult: { name: '旋風斬', desc: '揮著雙斧旋轉 5 秒，不斷砍傷身邊所有敵人。', cooldown: 42, time: 5, every: 0.4, power: 0.8, reach: 3.2, targets: 99 },
  },
  sorceress: {
    name: '焰術師 伊薇娜', role: '範圍火焰', desc: '火球在敵群中炸開並點燃敵人，能引爆毒。',
    hp: 260, damage: 20, type: 'magic', cooldown: 1.5, reach: 8, targets: 1, holds: 1, guard: 0, mend: 0.012, splash: 1.7, effects: { burnDps: 7, burnTime: 3 },
    ult: { name: '隕星火雨', desc: '召來 10 顆隕星，落在周圍的敵人頭上。', cooldown: 48, time: 3, every: 0.3, power: 2, reach: 12, targets: 1, effects: { burnDps: 14, burnTime: 3 } },
  },
  amazon: {
    name: '亞馬遜戰士 塔莉亞', role: '貫穿標槍', desc: '標槍貫穿一整排敵人，最多 4 個。',
    hp: 330, damage: 35, type: 'physical', cooldown: 1.3, reach: 7.5, targets: 4, holds: 1, guard: 0.05, mend: 0.012, pierce: 0.3,
    ult: { name: '雷霆標槍', desc: '擊中最強的敵人，閃電再跳向附近 12 個敵人並使牠們麻痺。', cooldown: 45, time: 0, every: 0, power: 7, reach: 13, targets: 12, effects: { stun: 0.8 } },
  },
  druid: {
    name: '德魯依 伊恩', role: '毒藤與變身', desc: '荊棘使敵人減速並中毒，自己回血很快。',
    hp: 400, damage: 24, type: 'magic', cooldown: 1.3, reach: 5.5, targets: 2, holds: 2, guard: 0.1, mend: 0.03, effects: { slow: 0.25, slowTime: 1.6, poisonDps: 6, poisonTime: 4, poisonStacks: 2 },
    ult: { name: '巨熊化身', desc: '補滿血並化為巨熊 10 秒，擋住 6 個敵人，重擊轟退牠們。', cooldown: 55, time: 10, every: 0, power: 2, reach: 3, targets: 99, effects: { stun: 0.8 } },
  },
  necromancer: {
    name: '引魂者 賽拉斯', role: '屍爆', desc: '骨矛貫穿 2 個敵人。在他附近倒下的敵人會炸開，傷到旁邊的敵人。',
    hp: 280, damage: 28, type: 'magic', cooldown: 1.35, reach: 7, targets: 2, holds: 1, guard: 0, mend: 0.012,
    ult: { name: '亡魂風暴', desc: '6 秒內亡魂不斷撲向周圍的敵人，並替他回血。', cooldown: 48, time: 6, every: 0.5, power: 0.9, reach: 8.5, targets: 6 },
  },
  hunter: {
    name: '獵魔人 薇拉', role: '遠程狙殺', desc: '射程最遠，優先射擊魔王與死靈法師，對牠們多 70% 傷害。',
    hp: 270, damage: 21, type: 'physical', cooldown: 0.8, reach: 10.5, targets: 1, holds: 1, guard: 0, mend: 0.012, pierce: 0.4,
    ult: { name: '銀箭齊射', desc: '向範圍內最多 20 個敵人各射一枝銀箭，魔王中兩倍。', cooldown: 45, time: 0, every: 0, power: 4, reach: 13, targets: 20 },
  },
  assassin: {
    name: '暗影刺客 夜鴉', role: '處決', desc: '出手極快，生命低於 22% 的敵人直接處決，魔王除外。',
    hp: 310, damage: 26, type: 'physical', cooldown: 0.65, reach: 2, targets: 1, holds: 1, guard: 0.2, mend: 0.018, pierce: 0.5,
    ult: { name: '千影斬', desc: '化為影子連斬 10 次，每次找上附近最強的敵人，期間不會受傷。', cooldown: 40, time: 1.6, every: 0.16, power: 2.6, reach: 12, targets: 1 },
  },
  monk: {
    name: '武僧 玄嶽', role: '擊退', desc: '拳速很快，每第三拳震退身邊的敵人。',
    hp: 420, damage: 19, type: 'physical', cooldown: 0.6, reach: 1.9, targets: 1, holds: 2, guard: 0.25, mend: 0.018, pierce: 0.3,
    ult: { name: '震地鐘鳴', desc: '一掌震地，把周圍的敵人全部轟退並擊暈。', cooldown: 38, time: 0, every: 0, power: 3.5, reach: 6, targets: 99, effects: { stun: 1.2, knockback: 5 } },
  },
  artificer: {
    name: '戰爭工匠 葛芮塔', role: '強化塔', desc: '附近的塔攻速提高 15%，被癱瘓的塔恢復快一倍。自己用鉚釘槍射擊。',
    hp: 320, damage: 20, type: 'physical', cooldown: 1.1, reach: 6.5, targets: 1, holds: 1, guard: 0.1, mend: 0.012, pierce: 0.3,
    ult: { name: '全面超載', desc: '立刻喚醒附近的塔。8 秒內牠們攻速提高 60%，也不會被癱瘓。', cooldown: 50, time: 8, every: 0, power: 0, reach: 9, targets: 0 },
  },
};
export const HERO_IDS = Object.keys(HEROES) as HeroId[];
export const FIRST_HERO: HeroId = 'crusader';
export const isHero = (v: unknown): v is HeroId => HERO_IDS.includes(v as HeroId);

export const HERO = {
  /** where along the road he waits for his first order; how close to the graves and to the altar he may go */
  start: 0.45, from: 5, before: 4,
  speed: 5.5, respawn: 20, gap: 1.3, grasp: 1.5,
  /** seconds without a fight until he rests, and what he then gets back in addition every second */
  calm: 4, rest: 0.05,
  /** what it takes to reach the second level, the third …: the gold that fallen enemies are worth, if they fall this close to him */
  learns: 11, steps: [60, 160, 310, 520, 800, 1150, 1600, 2200, 3000],
  /** more life and more damage with each level */
  hp: 0.2, damage: 0.28,
  /** share of the cooldown that is left at the start */
  first: 0.4,
  /** ordinary enemies are this much tougher when there is a hero, so that the fight stays the same */
  foes: 1.12,
} as const;
