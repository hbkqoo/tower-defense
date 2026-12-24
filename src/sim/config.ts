/** All balance numbers live here. Distances in world units, times in seconds. */
export type DamageType = 'physical' | 'magic';
export type TowerKind = 'ballista' | 'catapult' | 'frost' | 'storm';
export type Branch = 'a' | 'b';
export type EnemyKind = 'minion' | 'rogue' | 'warrior' | 'mage' | 'wraith' | 'boss';

export interface TowerStats {
  name: string; desc: string; cost: number; range: number; cooldown: number; damage: number; type: DamageType;
  minRange?: number; splash?: number;
  /** fraction of armour ignored */
  pierce?: number;
  burnDps?: number; burnTime?: number;
  /** burning ground left behind: seconds */
  zoneTime?: number;
  stun?: number; slow?: number; slowTime?: number;
  /** every n-th hit freezes for freezeTime */
  freezeEvery?: number; freezeTime?: number;
  /** damages and slows everything in range instead of shooting */
  aura?: boolean;
  chain?: number; chainFalloff?: number;
  targeting?: 'first' | 'strongest';
}
export interface TowerDef { kind: TowerKind; name: string; summary: string; levels: [TowerStats, TowerStats]; branches: Record<Branch, TowerStats> }

export const TOWERS: Record<TowerKind, TowerDef> = {
  ballista: {
    kind: 'ballista', name: '弩箭塔', summary: '單體物理攻擊，射速快',
    levels: [
      { name: '弩箭塔', desc: '對單一敵人快速射擊。', cost: 100, range: 8.5, cooldown: 0.8, damage: 20, type: 'physical' },
      { name: '重型弩塔', desc: '傷害與射程提升。', cost: 90, range: 9.2, cooldown: 0.75, damage: 34, type: 'physical' },
    ],
    branches: {
      a: { name: '破甲巨弩', desc: '射速慢、傷害極高，無視 80% 護甲。', cost: 180, range: 11, cooldown: 1.9, damage: 190, type: 'physical', pierce: 0.8, targeting: 'strongest' },
      b: { name: '連珠弩機', desc: '極高射速，適合清理成群的敵人。', cost: 170, range: 9, cooldown: 0.24, damage: 25, type: 'physical' },
    },
  },
  catapult: {
    kind: 'catapult', name: '投石塔', summary: '範圍爆炸，點燃敵人',
    levels: [
      { name: '投石塔', desc: '拋出火石，範圍傷害並燃燒 3 秒。無法攻擊過近的敵人。', cost: 140, range: 10.5, minRange: 2.5, cooldown: 2.5, damage: 30, type: 'physical', splash: 2.3, burnDps: 6, burnTime: 3 },
      { name: '熔岩投石塔', desc: '爆炸範圍與燃燒傷害提升。', cost: 130, range: 11.2, minRange: 2.5, cooldown: 2.4, damage: 52, type: 'physical', splash: 2.6, burnDps: 11, burnTime: 3 },
    ],
    branches: {
      a: { name: '煉獄火塔', desc: '落點留下燃燒地面 4 秒，持續灼傷經過的敵人。', cost: 210, range: 11.5, minRange: 2.5, cooldown: 2.5, damage: 60, type: 'physical', splash: 2.8, burnDps: 24, burnTime: 3, zoneTime: 4 },
      b: { name: '隕石重砲', desc: '巨大爆炸，擊暈敵人 0.9 秒。', cost: 220, range: 12, minRange: 3, cooldown: 3.1, damage: 135, type: 'physical', splash: 3.3, burnDps: 11, burnTime: 3, stun: 0.9 },
    },
  },
  frost: {
    kind: 'frost', name: '冰霜塔', summary: '魔法傷害，減速敵人',
    levels: [
      { name: '冰霜塔', desc: '冰彈使敵人減速 35%。', cost: 110, range: 8, cooldown: 1, damage: 12, type: 'magic', splash: 1.2, slow: 0.35, slowTime: 2 },
      { name: '寒冰塔', desc: '減速 45%，傷害提升。', cost: 100, range: 8.6, cooldown: 0.95, damage: 22, type: 'magic', splash: 1.4, slow: 0.45, slowTime: 2.2 },
    ],
    branches: {
      a: { name: '暴風雪', desc: '範圍內所有敵人持續受傷並減速 55%。', cost: 190, range: 7.2, cooldown: 0.5, damage: 11, type: 'magic', slow: 0.55, slowTime: 0.8, aura: true },
      b: { name: '永凍水晶', desc: '每第 4 發將目標周圍完全冰凍 1.6 秒。', cost: 190, range: 9.2, cooldown: 0.8, damage: 34, type: 'magic', splash: 1.6, slow: 0.45, slowTime: 2.2, freezeEvery: 4, freezeTime: 1.6 },
    },
  },
  storm: {
    kind: 'storm', name: '雷電塔', summary: '閃電連鎖，無視護甲',
    levels: [
      { name: '雷電塔', desc: '閃電連鎖 3 個敵人。', cost: 160, range: 8, cooldown: 1.5, damage: 34, type: 'magic', chain: 3, chainFalloff: 0.75 },
      { name: '風暴塔', desc: '閃電連鎖 4 個敵人，傷害提升。', cost: 150, range: 8.6, cooldown: 1.4, damage: 56, type: 'magic', chain: 4, chainFalloff: 0.78 },
    ],
    branches: {
      a: { name: '雷暴之眼', desc: '閃電連鎖 8 個敵人，每跳只減弱 10%。', cost: 230, range: 9, cooldown: 1.35, damage: 70, type: 'magic', chain: 8, chainFalloff: 0.9 },
      b: { name: '天罰', desc: '召喚落雷轟擊血量最高的敵人。', cost: 240, range: 11, cooldown: 2.6, damage: 330, type: 'magic', splash: 1.5, targeting: 'strongest' },
    },
  },
};
export const TOWER_KINDS = Object.keys(TOWERS) as TowerKind[];

export interface EnemyDef {
  kind: EnemyKind; name: string; desc: string; hp: number; speed: number; reward: number; leak: number; radius: number;
  armor: number; resist: number; shield?: number;
  /** 0 = immune to slows, 1 = full effect */
  slowEffect: number;
}
export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  minion: { kind: 'minion', name: '骷髏兵', desc: '普通的亡者。', hp: 62, speed: 2.1, reward: 7, leak: 1, radius: 0.6, armor: 0, resist: 0, slowEffect: 1 },
  rogue: { kind: 'rogue', name: '骷髏盜賊', desc: '跑得很快，血量低。', hp: 52, speed: 3.7, reward: 8, leak: 1, radius: 0.6, armor: 0, resist: 0, slowEffect: 1 },
  warrior: { kind: 'warrior', name: '骷髏戰士', desc: '護甲抵擋一半物理傷害，盾牌要先打破。', hp: 210, speed: 1.6, reward: 16, leak: 2, radius: 0.75, armor: 0.5, resist: 0, shield: 90, slowEffect: 1 },
  mage: { kind: 'mage', name: '死靈法師', desc: '復活附近倒下的同伴，優先擊殺。', hp: 170, speed: 1.75, reward: 20, leak: 2, radius: 0.65, armor: 0, resist: 0.4, slowEffect: 1 },
  wraith: { kind: 'wraith', name: '幽靈', desc: '抵擋 70% 物理傷害，不受減速影響，冰凍與擊暈也較短。', hp: 125, speed: 2.5, reward: 14, leak: 1, radius: 0.6, armor: 0.7, resist: 0, slowEffect: 0 },
  boss: { kind: 'boss', name: '死靈騎士 莫德雷克', desc: '會召喚亡者，並以戰吼癱瘓附近的塔。減速、冰凍與擊暈的效果較弱。', hp: 8000, speed: 0.95, reward: 300, leak: 20, radius: 1.5, armor: 0.35, resist: 0.2, slowEffect: 0.4 },
};

export const MAGE = { interval: 6, range: 6.5, corpseTime: 6, reviveHp: 0.55, maxPerCast: 2, castTime: 1.1 };
export const BOSS = { phases: [0.7, 0.4], summon: 6, roarRange: 11, disableTime: 5, castTime: 2.2 };

export interface Group { kind: EnemyKind; count: number; gap: number; delay: number }
export interface Wave { groups: Group[]; bonus: number }
const g = (kind: EnemyKind, count: number, gap: number, delay = 0): Group => ({ kind, count, gap, delay });
export const WAVES: Wave[] = [
  { groups: [g('minion', 8, 1.4)], bonus: 40 },
  { groups: [g('minion', 9, 1.1), g('rogue', 4, 0.9, 9)], bonus: 45 },
  { groups: [g('rogue', 10, 0.7), g('minion', 8, 0.9, 6)], bonus: 50 },
  { groups: [g('minion', 10, 0.9), g('warrior', 3, 2.6, 4)], bonus: 55 },
  { groups: [g('minion', 12, 0.8), g('mage', 2, 5, 3), g('rogue', 6, 0.6, 12)], bonus: 60 },
  { groups: [g('wraith', 8, 1.2), g('warrior', 4, 2.2, 5)], bonus: 65 },
  { groups: [g('rogue', 16, 0.45), g('warrior', 5, 2, 4), g('mage', 2, 4, 8)], bonus: 70 },
  { groups: [g('wraith', 12, 0.9), g('minion', 18, 0.5, 4), g('mage', 3, 3, 6)], bonus: 80 },
  { groups: [g('warrior', 10, 1.4), g('rogue', 14, 0.5, 6), g('wraith', 8, 0.8, 12), g('mage', 3, 3, 8)], bonus: 90 },
  { groups: [g('boss', 1, 1), g('minion', 14, 1.4, 6), g('warrior', 6, 3, 14), g('wraith', 8, 1.5, 22)], bonus: 0 },
];

/** Enemy hit points grow with every wave (index 0 = first wave). The boss is tuned separately. */
export const hpScale = (wave: number, kind: EnemyKind): number => (kind === 'boss' ? 1 : 1 + 0.13 * wave + 0.03 * wave * wave);

export const RULES = { startGold: 280, lives: 20, sellRefund: 0.7, prepTime: 22, firstPrepTime: 0, earlyBonusPerSecond: 2 };
export const STEP = 1 / 60;
