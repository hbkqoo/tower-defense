import type { Mode, TowerKind, TowerStats } from './config';

/** What the dead leave behind: every few waves the player takes one of three, and it helps until this game ends. */
export type Rarity = 'common' | 'rare' | 'legend';
export const RARITY: Record<Rarity, { name: string; weight: number; more: number }> = {
  // more: the weight grows with every offer, so that the great finds come late
  common: { name: '普通', weight: 60, more: 0 },
  rare: { name: '稀有', weight: 34, more: 0 },
  legend: { name: '傳說', weight: 6, more: 4 },
};
interface LootDef { name: string; desc: string; rarity: Rarity; /** only offered while one of these towers stands */ kinds?: readonly TowerKind[]; /** can be taken again and again */ again?: boolean; [value: string]: unknown }

export const LOOT = {
  whetstone: { name: '磨刀石', desc: '所有塔的物理傷害 +13%。', rarity: 'common', again: true, damage: 0.13 },
  stardust: { name: '星塵', desc: '所有塔的魔法傷害 +12%，燃燒與中毒也算。', rarity: 'common', again: true, damage: 0.12 },
  hawkeye: { name: '鷹眼石', desc: '所有塔的射程 +9%。', rarity: 'common', range: 0.09 },
  clockwork: { name: '發條心臟', desc: '所有塔的攻擊速度 +7%。', rarity: 'common', again: true, haste: 0.07 },
  coffin: { name: '陪葬金', desc: '立刻得到金幣。越後面的波數越多。', rarity: 'common', again: true, gold: 110, perWave: 20 },
  oil: { name: '聖油', desc: '聖火恢復 6 點生命，並得到 80 金幣。', rarity: 'common', again: true, lives: 6, gold: 80 },
  hourglass: { name: '沙漏', desc: '兩個主動技能的冷卻時間 −30%。', rarity: 'common', cooldown: 0.3 },
  mason: { name: '石匠契約', desc: '蓋塔與升級便宜 7%。', rarity: 'common', discount: 0.07 },
  gravedigger: { name: '掘墓鏟', desc: '每擊倒一個敵人，多得 1 金。被復活的敵人不算。', rarity: 'common', gold: 1 },
  chains: { name: '沉重鎖鏈', desc: '所有敵人的移動速度 −5%。', rarity: 'common', slow: 0.05 },

  quiver: { name: '獵人箭袋', desc: '弩砲與火槍的傷害 +32%。', rarity: 'rare', kinds: ['ballista', 'musket'], damage: 0.32 },
  powder: { name: '火藥桶', desc: '火砲與投石的爆炸傷害 +18%，爆炸範圍 +15%。燃燒傷害不變。', rarity: 'rare', kinds: ['cannon', 'catapult'], damage: 0.18, splash: 0.15 },
  whirl: { name: '染血磨輪', desc: '飛斧的傷害 +25%，砍得更寬。', rarity: 'rare', kinds: ['axe'], damage: 0.25, width: 0.3 },
  frostheart: { name: '冰河之心', desc: '冰霜塔的傷害 +30%，減速再多 5%，冰凍時間 +15%。', rarity: 'rare', kinds: ['frost'], damage: 0.3, slow: 0.05, freeze: 0.15 },
  gland: { name: '沼蛇毒腺', desc: '毒霧塔的毒傷 +20%，毒性多維持 1 秒。', rarity: 'rare', kinds: ['poison'], damage: 0.2, time: 1 },
  thunderhead: { name: '雷雲瓶', desc: '雷電塔的傷害 +25%，連鎖多跳 1 個敵人，落雷範圍 +20%。', rarity: 'rare', kinds: ['storm'], damage: 0.25, jumps: 1, splash: 0.2 },
  scripture: { name: '禁書殘頁', desc: '秘法塔與聖光塔的傷害 +25%。', rarity: 'rare', kinds: ['arcane', 'holy'], damage: 0.25 },
  banner: { name: '軍旗', desc: '兵營士兵的生命 +35%，傷害 +25%。', rarity: 'rare', kinds: ['barracks'], hp: 0.35, damage: 0.25 },
  headhunter: { name: '獵首令', desc: '魔王受到的傷害 +25%。', rarity: 'rare', damage: 0.25 },
  resonance: { name: '共鳴水晶', desc: '塔的連攜，效果都加倍。', rarity: 'rare', more: 1 },
  saint: { name: '聖者遺骨', desc: '主動技能的傷害與持續時間 +75%。', rarity: 'rare', more: 0.75 },

  twin: { name: '雙生印記', desc: '每座塔每攻擊 6 次，就立刻再攻擊一次。聖光塔改為傷害 +20%。', rarity: 'legend', every: 6, wait: 0.12, beam: 0.2 },
  crown: { name: '亡王之冠', desc: '第 3 級的塔傷害 +18%。', rarity: 'legend', damage: 0.18 },
  wrath: { name: '血誓', desc: '所有塔的傷害 +28%，但敵人的移動速度 +8%。', rarity: 'legend', damage: 0.28, speed: 0.08 },
  rift: { name: '時間裂隙', desc: '每擊倒一個敵人，主動技能的冷卻減少 2.5 秒。', rarity: 'legend', seconds: 2.5 },
  corpse: { name: '屍爆', desc: '敵人倒下時炸開，周圍的敵人受到它最大生命 18% 的傷害。', rarity: 'legend', share: 0.18, radius: 2.2 },
  phoenix: { name: '不滅餘燼', desc: '聖火第一次熄滅時重新燃起：恢復 5 點生命，並冰凍全場敵人 3 秒。', rarity: 'legend', lives: 5, freeze: 3 },
} as const satisfies Record<string, LootDef>;
export type LootId = keyof typeof LOOT;
export const LOOT_IDS = Object.keys(LOOT) as LootId[];
export const lootDef = (id: LootId): LootDef => LOOT[id];

/** The spoils come after every so many waves; enemies grow by this much with each of them, or the later waves would be a walkover. */
export const SPOILS = { choices: 3, every: { campaign: 2, endless: 3 } as Record<Mode, number>, hp: 0.095 };
/** How many times the player has chosen when this wave (0 = the first) begins. */
export const offersBefore = (wave: number, mode: Mode): number => Math.floor(wave / SPOILS.every[mode]);

export type Loot = ReadonlyMap<LootId, number>;

/** What a tower is worth with all that has been found. Without anything it is the very same object. */
export function tune(kind: TowerKind, s: TowerStats, level: number, loot: Loot): TowerStats {
  if (!loot.size) return s;
  const n = (id: LootId) => loot.get(id) ?? 0;
  const mine = (id: LootId) => (lootDef(id).kinds!.includes(kind) ? n(id) : 0);
  const all = n('crown') * (level === 3 ? LOOT.crown.damage : 0) + n('wrath') * LOOT.wrath.damage;
  const magic = all + n('stardust') * LOOT.stardust.damage;
  const own = mine('quiver') * LOOT.quiver.damage + mine('powder') * LOOT.powder.damage + mine('whirl') * LOOT.whirl.damage + mine('frostheart') * LOOT.frostheart.damage + mine('thunderhead') * LOOT.thunderhead.damage + mine('scripture') * LOOT.scripture.damage + mine('banner') * LOOT.banner.damage + (s.attack === 'beam' ? n('twin') * LOOT.twin.beam : 0);
  const t: TowerStats = { ...s, damage: s.damage * (1 + own + (s.type === 'magic' ? magic : all + n('whetstone') * LOOT.whetstone.damage)), range: s.range * (1 + n('hawkeye') * LOOT.hawkeye.range), cost: Math.round(s.cost * (1 - n('mason') * LOOT.mason.discount)) };
  if (s.burnDps) t.burnDps = s.burnDps * (1 + magic);
  if (s.poisonDps) { t.poisonDps = s.poisonDps * (1 + magic + mine('gland') * LOOT.gland.damage); t.poisonTime = s.poisonTime! + mine('gland') * LOOT.gland.time; }
  if (s.splash) t.splash = s.splash * (1 + mine('powder') * LOOT.powder.splash + (s.attack === 'smite' ? mine('thunderhead') * LOOT.thunderhead.splash : 0));
  if (s.hp) t.hp = s.hp * (1 + mine('banner') * LOOT.banner.hp);
  if (s.width) t.width = s.width * (1 + mine('whirl') * LOOT.whirl.width);
  if (s.slow) t.slow = s.slow + mine('frostheart') * LOOT.frostheart.slow;
  if (s.freezeTime) t.freezeTime = s.freezeTime * (1 + mine('frostheart') * LOOT.frostheart.freeze);
  if (s.chain) t.chain = s.chain + mine('thunderhead') * LOOT.thunderhead.jumps;
  return t;
}
