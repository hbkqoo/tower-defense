/** All balance numbers live here (waves and maps: levels.ts). Distances in world units, times in seconds. */
export type DamageType = 'physical' | 'magic';
export type TowerKind = 'ballista' | 'catapult' | 'frost' | 'storm' | 'musket' | 'cannon' | 'axe' | 'poison' | 'arcane' | 'holy' | 'barracks';
/** The three paths of a tower: chosen with the upgrade to level 2 and kept from then on. */
export type Branch = 'a' | 'b' | 'c';
/**
 * shot: flies at one enemy; lob: arcs to a place; line: cuts through everything on its way; chain, smite: lightning;
 * aura: everything around the tower; beam: holds on to its target; melee: soldiers on the road do the fighting (soldiers.ts).
 */
export type Attack = 'shot' | 'lob' | 'line' | 'chain' | 'smite' | 'aura' | 'beam' | 'melee';
export type ShotKind = 'bolt' | 'heavybolt' | 'silverbolt' | 'rock' | 'meteor' | 'rubble' | 'ice' | 'bullet' | 'marksman' | 'shock' | 'ball' | 'siegeball' | 'grape' | 'axe' | 'flask' | 'orb';
/** Whom a tower prefers: the one closest to the fire, the one with the most health left, or necromancers. */
export type Targeting = 'first' | 'strong' | 'mage';
export const TARGETINGS: readonly Targeting[] = ['first', 'strong', 'mage'];

export interface TowerStats {
  name: string; desc: string; cost: number; range: number; cooldown: number; type: DamageType; attack: Attack;
  /** per hit; for beams per second at the start */
  damage: number;
  /** what flies, and how fast (lobs take their own time) */
  shot?: ShotKind; speed?: number;
  /** shots per attack, each at an enemy of its own as long as there are enough */
  volley?: number;
  /** a volley only goes for enemies within this many degrees of the first target, to either side */
  cone?: number;
  /** a volley of lobs comes down along the road, this far apart */
  spread?: number;
  minRange?: number; splash?: number;
  /** fraction of armour ignored */
  pierce?: number;
  burnDps?: number; burnTime?: number;
  /** ground left behind, burning or, with poisonDps, poisonous: seconds */
  zoneTime?: number;
  stun?: number; slow?: number; slowTime?: number;
  /** thrown back along the road: distance */
  knockback?: number;
  /** every n-th hit freezes for freezeTime */
  freezeEvery?: number; freezeTime?: number;
  chain?: number; chainFalloff?: number;
  /** half the width of what a line attack cuts through */
  width?: number;
  /** a line attack comes back and hits again */
  returns?: boolean;
  /** extra attack speed after a while of continuous fighting: 1.5 = +150% */
  frenzy?: number;
  /** every hit adds a dose of poison, up to poisonStacks at a time */
  poisonDps?: number; poisonTime?: number; poisonStacks?: number;
  /** poison passes on this far when its victim falls */
  plague?: number;
  /** armour taken away while poisoned; shields melt twice as fast */
  acid?: number;
  /** a beam grows to rampMax times its damage within rampTime on the same target */
  rampTime?: number; rampMax?: number; beams?: number;
  /** whom it fells stays down */
  banish?: boolean;
  /** the victim takes this much more damage from everything */
  brittle?: number; brittleTime?: number;
  /** the victim is worth this much more gold if it falls within bountyTime */
  bounty?: number; bountyTime?: number;
  /** other towers within range attack this much faster; only the strongest counts */
  haste?: number;
  /** barracks: how many men, the health of each, seconds until a fallen one is replaced; range is how far away they can be posted */
  soldiers?: number; hp?: number; respawn?: number;
  /** how many enemies each of them stops at once, if more than one */
  holds?: number;
  /** how far a soldier strikes, and how many at once */
  reach?: number; sweep?: number;
  /** share of the damage that his armour stops, and of his health that comes back every second, even while he fights */
  guard?: number; mend?: number;
  targeting?: Targeting;
}
/** base: level 1. paths: what level 2 can be chosen from; level 3 is the same path at full strength. */
export interface TowerDef { kind: TowerKind; name: string; summary: string; base: TowerStats; paths: Record<Branch, [TowerStats, TowerStats]> }

export const TOWERS: Record<TowerKind, TowerDef> = {
  ballista: {
    kind: 'ballista', name: '弩箭塔', summary: '單體物理攻擊，射速快',
    base: { name: '弩箭塔', desc: '對單一敵人快速射擊。', cost: 100, range: 8.5, cooldown: 0.8, damage: 20, type: 'physical', attack: 'shot', shot: 'bolt', speed: 32 },
    paths: {
      a: [
        { name: '重型弩塔', desc: '射速較慢、傷害高，無視 40% 護甲。', cost: 90, range: 9.6, cooldown: 1.5, damage: 70, type: 'physical', attack: 'shot', shot: 'heavybolt', speed: 32, pierce: 0.4, targeting: 'strong' },
        { name: '破甲巨弩', desc: '射速慢、傷害極高，無視 80% 護甲。', cost: 180, range: 11, cooldown: 1.9, damage: 189, type: 'physical', attack: 'shot', shot: 'heavybolt', speed: 32, pierce: 0.8, targeting: 'strong' },
      ],
      b: [
        { name: '速射弩塔', desc: '射速加倍，適合清理成群的敵人。', cost: 90, range: 8.8, cooldown: 0.4, damage: 19, type: 'physical', attack: 'shot', shot: 'bolt', speed: 32 },
        { name: '連珠弩機', desc: '極高射速，適合清理成群的敵人。', cost: 170, range: 9, cooldown: 0.24, damage: 36, type: 'physical', attack: 'shot', shot: 'bolt', speed: 32 },
      ],
      c: [
        { name: '銀矢弩塔', desc: '改射魔法銀箭，幽靈與重甲也擋不住。優先打死靈法師。', cost: 90, range: 9, cooldown: 0.8, damage: 30, type: 'magic', attack: 'shot', shot: 'silverbolt', speed: 32, targeting: 'mage' },
        { name: '獵魔銀弩', desc: '魔法銀箭優先獵殺死靈法師，被它擊倒的敵人無法復活。', cost: 180, range: 10, cooldown: 0.75, damage: 88, type: 'magic', attack: 'shot', shot: 'silverbolt', speed: 34, targeting: 'mage', banish: true },
      ],
    },
  },
  // Reach is paid for with fire power: per gold the musket does less than the ballista on every path. It fires seldom, and what it hits, it hits hard.
  musket: {
    kind: 'musket', name: '火槍塔', summary: '射程最遠，單發傷害高，裝填慢',
    base: { name: '火槍塔', desc: '塔頂的火槍兵從極遠處開火，離路較遠的塔位也打得到。', cost: 130, range: 13.5, cooldown: 2.4, damage: 64, type: 'physical', attack: 'shot', shot: 'bullet', speed: 62 },
    paths: {
      a: [
        { name: '長槍射手', desc: '射程更遠，無視 35% 護甲。', cost: 120, range: 15.2, cooldown: 2.7, damage: 112, type: 'physical', attack: 'shot', shot: 'marksman', speed: 80, pierce: 0.35, targeting: 'strong' },
        { name: '神射手', desc: '射程全場最遠，無視 70% 護甲。', cost: 200, range: 17, cooldown: 3, damage: 315, type: 'physical', attack: 'shot', shot: 'marksman', speed: 80, pierce: 0.7, targeting: 'strong' },
      ],
      b: [
        { name: '雙人槍隊', desc: '兩名火槍兵齊射，每人瞄準不同的敵人。', cost: 120, range: 13.8, cooldown: 2.5, damage: 57, type: 'physical', attack: 'shot', shot: 'bullet', speed: 62, volley: 2 },
        { name: '排槍隊', desc: '三名火槍兵齊射，每人瞄準不同的敵人。', cost: 200, range: 14.2, cooldown: 2.5, damage: 110, type: 'physical', attack: 'shot', shot: 'bullet', speed: 62, volley: 3 },
      ],
      c: [
        { name: '震盪火槍', desc: '命中時擊暈敵人 0.4 秒。', cost: 120, range: 13.8, cooldown: 2.4, damage: 92, type: 'physical', attack: 'shot', shot: 'shock', speed: 62, stun: 0.4 },
        { name: '震撼槍手', desc: '震撼彈在命中處炸開，擊暈周圍的敵人 0.8 秒。', cost: 200, range: 14.4, cooldown: 2.6, damage: 195, type: 'physical', attack: 'shot', shot: 'shock', speed: 62, stun: 0.8, splash: 1.5 },
      ],
    },
  },
  cannon: {
    kind: 'cannon', name: '火砲塔', summary: '直射爆炸，轟退敵人',
    base: { name: '火砲塔', desc: '砲彈爆炸，把敵人往回推。', cost: 150, range: 9, cooldown: 2.2, damage: 46, type: 'physical', attack: 'shot', shot: 'ball', speed: 27, splash: 1.6, knockback: 0.9 },
    paths: {
      a: [
        { name: '重型火砲塔', desc: '爆炸更大，擊退更遠，無視 20% 護甲。', cost: 140, range: 9.8, cooldown: 2.7, damage: 90, type: 'physical', attack: 'shot', shot: 'siegeball', speed: 28, splash: 2, knockback: 1.6, pierce: 0.2 },
        { name: '攻城巨砲', desc: '一砲轟開大片敵人，擊退很遠，無視 40% 護甲。', cost: 220, range: 10.4, cooldown: 3.2, damage: 195, type: 'physical', attack: 'shot', shot: 'siegeball', speed: 30, splash: 2.4, knockback: 2.4, pierce: 0.4 },
      ],
      b: [
        { name: '雙管砲', desc: '兩根砲管輪流開火，不斷推擠敵人。', cost: 140, range: 9.3, cooldown: 1.15, damage: 43, type: 'physical', attack: 'shot', shot: 'ball', speed: 27, splash: 1.5, knockback: 0.7 },
        { name: '連環砲', desc: '三根砲管輪流開火，不斷推擠敵人。', cost: 210, range: 9.6, cooldown: 0.75, damage: 76, type: 'physical', attack: 'shot', shot: 'ball', speed: 27, splash: 1.6, knockback: 0.9 },
      ],
      c: [
        { name: '碎鐵砲', desc: '射程短，朝前方噴出 4 顆彈丸。只有一個目標時全部打在牠身上。', cost: 140, range: 6.8, cooldown: 1.9, damage: 34, type: 'physical', attack: 'shot', shot: 'grape', speed: 30, volley: 4, cone: 32, knockback: 0.5 },
        { name: '霰彈砲', desc: '射程短，朝前方噴出 8 顆彈丸。目標越近越集中，威力驚人。', cost: 220, range: 7.4, cooldown: 1.8, damage: 53, type: 'physical', attack: 'shot', shot: 'grape', speed: 30, volley: 8, cone: 38, knockback: 0.8, pierce: 0.2 },
      ],
    },
  },
  axe: {
    kind: 'axe', name: '飛斧塔', summary: '貫穿整排敵人',
    base: { name: '飛斧塔', desc: '擲出飛斧，貫穿路徑上的所有敵人。', cost: 120, range: 7.5, cooldown: 1.45, damage: 30, type: 'physical', attack: 'line', shot: 'axe', speed: 15, width: 0.85 },
    paths: {
      a: [
        { name: '雙刃斧塔', desc: '飛斧會轉回來，去程與回程各打一次。', cost: 110, range: 8.2, cooldown: 1.6, damage: 31, type: 'physical', attack: 'line', shot: 'axe', speed: 14, width: 0.95, returns: true },
        { name: '迴旋斧', desc: '巨斧飛出後會轉回來，去程與回程各打一次。', cost: 200, range: 8.8, cooldown: 1.6, damage: 74, type: 'physical', attack: 'line', shot: 'axe', speed: 14, width: 1.15, returns: true, pierce: 0.25 },
      ],
      b: [
        { name: '狂怒斧塔', desc: '連續戰鬥時越丟越快，攻速最多提高到 1.7 倍。', cost: 110, range: 7.8, cooldown: 1.35, damage: 42, type: 'physical', attack: 'line', shot: 'axe', speed: 16, width: 0.85, frenzy: 0.7 },
        { name: '狂戰士', desc: '連續戰鬥時越丟越快，攻速最多提高到 2.5 倍。', cost: 190, range: 8, cooldown: 1.2, damage: 68, type: 'physical', attack: 'line', shot: 'axe', speed: 17, width: 0.9, frenzy: 1.5 },
      ],
      c: [
        { name: '寒刃斧塔', desc: '被斧頭貫穿的敵人減速 30%。', cost: 110, range: 8, cooldown: 1.4, damage: 42, type: 'physical', attack: 'line', shot: 'axe', speed: 15, width: 0.95, slow: 0.3, slowTime: 1.6 },
        { name: '霜刃斧', desc: '冰霜巨斧貫穿整排敵人，全部減速 45%。', cost: 200, range: 8.6, cooldown: 1.3, damage: 88, type: 'physical', attack: 'line', shot: 'axe', speed: 15, width: 1.1, slow: 0.45, slowTime: 2 },
      ],
    },
  },
  catapult: {
    kind: 'catapult', name: '投石塔', summary: '範圍爆炸，點燃敵人',
    base: { name: '投石塔', desc: '拋出火石，範圍傷害並燃燒 3 秒。無法攻擊過近的敵人。', cost: 140, range: 10.5, minRange: 2.5, cooldown: 2.5, damage: 30, type: 'physical', attack: 'lob', shot: 'rock', splash: 2.3, burnDps: 6, burnTime: 3 },
    paths: {
      a: [
        { name: '熔岩投石塔', desc: '落點留下燃燒地面 2 秒，灼傷經過的敵人。', cost: 130, range: 11, minRange: 2.5, cooldown: 2.5, damage: 42, type: 'physical', attack: 'lob', shot: 'rock', splash: 2.5, burnDps: 11, burnTime: 3, zoneTime: 2 },
        { name: '煉獄火塔', desc: '落點留下燃燒地面 4 秒，持續灼傷經過的敵人。', cost: 210, range: 11.5, minRange: 2.5, cooldown: 2.5, damage: 60, type: 'physical', attack: 'lob', shot: 'rock', splash: 2.8, burnDps: 20, burnTime: 3, zoneTime: 4 },
      ],
      b: [
        { name: '巨石投石塔', desc: '爆炸範圍更大，擊暈敵人 0.4 秒。', cost: 130, range: 11.2, minRange: 2.8, cooldown: 2.9, damage: 66, type: 'physical', attack: 'lob', shot: 'meteor', splash: 2.8, burnDps: 7, burnTime: 3, stun: 0.4 },
        { name: '隕石重砲', desc: '巨大爆炸，擊暈敵人 0.9 秒。', cost: 220, range: 12, minRange: 3, cooldown: 3.1, damage: 140, type: 'physical', attack: 'lob', shot: 'meteor', splash: 3.3, burnDps: 11, burnTime: 3, stun: 0.9 },
      ],
      c: [
        { name: '雙石投石塔', desc: '一次拋出 2 顆火石，沿路散落。', cost: 130, range: 11, minRange: 2.5, cooldown: 2.5, damage: 40, type: 'physical', attack: 'lob', shot: 'rubble', splash: 1.9, burnDps: 7, burnTime: 3, volley: 2, spread: 2 },
        { name: '碎石連投', desc: '一次拋出 3 顆火石，沿路轟炸一長段隊伍。', cost: 210, range: 11.6, minRange: 2.5, cooldown: 2.4, damage: 86, type: 'physical', attack: 'lob', shot: 'rubble', splash: 2.2, burnDps: 12, burnTime: 3, volley: 3, spread: 2.4 },
      ],
    },
  },
  frost: {
    kind: 'frost', name: '冰霜塔', summary: '魔法傷害，減速敵人',
    base: { name: '冰霜塔', desc: '冰彈使敵人減速 35%。', cost: 110, range: 8, cooldown: 1, damage: 12, type: 'magic', attack: 'shot', shot: 'ice', speed: 17, splash: 1.2, slow: 0.35, slowTime: 2 },
    paths: {
      a: [
        { name: '寒霧塔', desc: '範圍內所有敵人持續受傷並減速 40%。', cost: 100, range: 6.6, cooldown: 0.5, damage: 4.5, type: 'magic', attack: 'aura', slow: 0.4, slowTime: 0.8 },
        { name: '暴風雪', desc: '範圍內所有敵人持續受傷並減速 50%。', cost: 190, range: 7.2, cooldown: 0.5, damage: 8, type: 'magic', attack: 'aura', slow: 0.5, slowTime: 0.8 },
      ],
      b: [
        { name: '寒冰塔', desc: '每第 7 發將目標周圍完全冰凍 0.8 秒，平時減速 40%。', cost: 100, range: 8.6, cooldown: 0.9, damage: 19, type: 'magic', attack: 'shot', shot: 'ice', speed: 17, splash: 1.4, slow: 0.4, slowTime: 2.2, freezeEvery: 7, freezeTime: 0.8 },
        { name: '永凍水晶', desc: '每第 5 發將目標周圍完全冰凍 1 秒。', cost: 190, range: 9.2, cooldown: 0.8, damage: 27, type: 'magic', attack: 'shot', shot: 'ice', speed: 17, splash: 1.6, slow: 0.45, slowTime: 2.2, freezeEvery: 5, freezeTime: 1 },
      ],
      c: [
        { name: '裂冰塔', desc: '被打中的敵人變脆，受到所有塔的傷害增加 12%。', cost: 100, range: 8.6, cooldown: 0.95, damage: 17, type: 'magic', attack: 'shot', shot: 'ice', speed: 17, splash: 1.5, slow: 0.35, slowTime: 2, brittle: 0.12, brittleTime: 3 },
        { name: '寒脆水晶', desc: '大片敵人變脆 4 秒，受到所有塔的傷害增加 25%。', cost: 190, range: 9.2, cooldown: 0.9, damage: 28, type: 'magic', attack: 'shot', shot: 'ice', speed: 17, splash: 2, slow: 0.35, slowTime: 2, brittle: 0.25, brittleTime: 4 },
      ],
    },
  },
  poison: {
    kind: 'poison', name: '毒霧塔', summary: '毒可疊加，無視護甲',
    base: { name: '毒霧塔', desc: '毒瓶使敵人中毒，最多疊 4 層。中毒倒下的敵人無法復活。', cost: 120, range: 8.5, cooldown: 1.7, damage: 8, type: 'magic', attack: 'lob', shot: 'flask', splash: 1.9, poisonDps: 6, poisonTime: 6, poisonStacks: 4 },
    paths: {
      a: [
        { name: '疫病塔', desc: '中毒的敵人倒下時，把毒傳給身旁的同伴。', cost: 110, range: 9, cooldown: 1.6, damage: 10, type: 'magic', attack: 'lob', shot: 'flask', splash: 2, poisonDps: 9, poisonTime: 6, poisonStacks: 4, plague: 2.2 },
        { name: '瘟疫塔', desc: '中毒的敵人倒下時，把毒傳給附近的同伴。', cost: 200, range: 9.4, cooldown: 1.5, damage: 14, type: 'magic', attack: 'lob', shot: 'flask', splash: 2.2, poisonDps: 17.5, poisonTime: 7, poisonStacks: 5, plague: 3.2 },
      ],
      b: [
        { name: '腐蝕塔', desc: '中毒期間護甲降低 20%，盾牌受到兩倍傷害。', cost: 110, range: 9, cooldown: 1.6, damage: 12, type: 'magic', attack: 'lob', shot: 'flask', splash: 2, poisonDps: 9, poisonTime: 6, poisonStacks: 4, acid: 0.2 },
        { name: '強酸塔', desc: '中毒期間護甲降低 40%，盾牌受到兩倍傷害。', cost: 200, range: 9.4, cooldown: 1.5, damage: 20, type: 'magic', attack: 'lob', shot: 'flask', splash: 2.2, poisonDps: 19.5, poisonTime: 6, poisonStacks: 5, acid: 0.4 },
      ],
      c: [
        { name: '毒潭塔', desc: '落點留下毒潭 3 秒，經過的敵人會不斷中毒，最多疊 5 層。', cost: 110, range: 9, cooldown: 1.9, damage: 8, type: 'magic', attack: 'lob', shot: 'flask', splash: 2, poisonDps: 6, poisonTime: 5, poisonStacks: 5, zoneTime: 3 },
        { name: '毒沼', desc: '落點化為毒沼 5 秒，經過的敵人會不斷中毒，最多疊 6 層。', cost: 200, range: 9.4, cooldown: 1.9, damage: 12, type: 'magic', attack: 'lob', shot: 'flask', splash: 2.5, poisonDps: 8.5, poisonTime: 6, poisonStacks: 6, zoneTime: 5 },
      ],
    },
  },
  storm: {
    kind: 'storm', name: '雷電塔', summary: '閃電連鎖，無視護甲',
    base: { name: '雷電塔', desc: '閃電連鎖 3 個敵人。', cost: 160, range: 8, cooldown: 1.5, damage: 30, type: 'magic', attack: 'chain', chain: 3, chainFalloff: 0.75 },
    paths: {
      a: [
        { name: '風暴塔', desc: '閃電連鎖 5 個敵人，每跳只減弱 18%。', cost: 150, range: 8.6, cooldown: 1.4, damage: 42, type: 'magic', attack: 'chain', chain: 5, chainFalloff: 0.82 },
        { name: '雷暴之眼', desc: '閃電連鎖 7 個敵人，每跳只減弱 12%。', cost: 230, range: 9, cooldown: 1.35, damage: 71, type: 'magic', attack: 'chain', chain: 7, chainFalloff: 0.88 },
      ],
      b: [
        { name: '落雷塔', desc: '召喚落雷，打擊血量最高的敵人。', cost: 150, range: 9.6, cooldown: 2.4, damage: 124, type: 'magic', attack: 'smite', splash: 1.2, targeting: 'strong' },
        { name: '天罰', desc: '召喚落雷轟擊血量最高的敵人。', cost: 240, range: 11, cooldown: 2.6, damage: 290, type: 'magic', attack: 'smite', splash: 1.5, targeting: 'strong' },
      ],
      c: [
        { name: '靜電塔', desc: '閃電連鎖 3 個敵人，使牠們麻痺 0.3 秒。', cost: 150, range: 8.4, cooldown: 1.5, damage: 44, type: 'magic', attack: 'chain', chain: 3, chainFalloff: 0.8, stun: 0.3 },
        { name: '磁暴', desc: '閃電連鎖 5 個敵人，使牠們麻痺 0.6 秒。', cost: 230, range: 8.8, cooldown: 1.5, damage: 81, type: 'magic', attack: 'chain', chain: 5, chainFalloff: 0.85, stun: 0.6 },
      ],
    },
  },
  arcane: {
    kind: 'arcane', name: '奧術塔', summary: '同時追蹤多個目標',
    base: { name: '奧術塔', desc: '射出 3 顆追蹤飛彈，各找一個目標。', cost: 140, range: 8.2, cooldown: 1.5, damage: 15, type: 'magic', attack: 'shot', shot: 'orb', speed: 12, volley: 3 },
    paths: {
      a: [
        { name: '祕法塔', desc: '一次射出 4 顆追蹤飛彈。', cost: 130, range: 8.8, cooldown: 1.4, damage: 20, type: 'magic', attack: 'shot', shot: 'orb', speed: 12, volley: 4 },
        { name: '飛彈風暴', desc: '一次射出 6 顆追蹤飛彈。', cost: 220, range: 9.2, cooldown: 1.4, damage: 34, type: 'magic', attack: 'shot', shot: 'orb', speed: 13, volley: 6 },
      ],
      b: [
        { name: '裂光塔', desc: '3 顆飛彈命中時各自爆開，波及身旁的敵人。', cost: 130, range: 8.8, cooldown: 1.6, damage: 26, type: 'magic', attack: 'shot', shot: 'orb', speed: 12, volley: 3, splash: 1.2 },
        { name: '奧術爆破', desc: '3 顆飛彈命中時各自爆炸，波及周圍敵人。', cost: 220, range: 9.2, cooldown: 1.6, damage: 54, type: 'magic', attack: 'shot', shot: 'orb', speed: 12, volley: 3, splash: 1.7 },
      ],
      c: [
        { name: '聚金塔', desc: '3 顆飛彈替敵人印上金印，4 秒內倒下時多得 15% 金幣。', cost: 130, range: 8.8, cooldown: 1.4, damage: 25, type: 'magic', attack: 'shot', shot: 'orb', speed: 12, volley: 3, bounty: 0.15, bountyTime: 4 },
        { name: '鍊金祕法', desc: '4 顆飛彈替敵人印上金印，5 秒內倒下時多得 35% 金幣。', cost: 220, range: 9.2, cooldown: 1.4, damage: 41, type: 'magic', attack: 'shot', shot: 'orb', speed: 13, volley: 4, bounty: 0.35, bountyTime: 5 },
      ],
    },
  },
  holy: {
    kind: 'holy', name: '聖光塔', summary: '光束越照越痛',
    base: { name: '聖光塔', desc: '光束鎖定一個敵人，4 秒內傷害升到 3 倍。', cost: 150, range: 7.8, cooldown: 0.2, damage: 17, type: 'magic', attack: 'beam', rampTime: 4, rampMax: 3 },
    paths: {
      a: [
        { name: '聖焰塔', desc: '單一光束，4.5 秒內傷害升到 4 倍。', cost: 140, range: 8.4, cooldown: 0.2, damage: 23, type: 'magic', attack: 'beam', rampTime: 4.5, rampMax: 4, targeting: 'strong' },
        { name: '審判', desc: '單一光束，5 秒內傷害升到 5 倍，專剋魔王。', cost: 230, range: 9, cooldown: 0.2, damage: 60, type: 'magic', attack: 'beam', rampTime: 5, rampMax: 5, targeting: 'strong' },
      ],
      b: [
        { name: '雙輝塔', desc: '光束分成 2 道，同時照射 2 個敵人。', cost: 140, range: 8.2, cooldown: 0.2, damage: 20, type: 'magic', attack: 'beam', rampTime: 3, rampMax: 2.5, beams: 2 },
        { name: '聖輝', desc: '光束分成 3 道，同時照射 3 個敵人。', cost: 230, range: 8.6, cooldown: 0.2, damage: 37, type: 'magic', attack: 'beam', rampTime: 3, rampMax: 2.5, beams: 3 },
      ],
      c: [
        { name: '祈福塔', desc: '射程內其他塔的攻擊速度提高 10%（多座不疊加）。光束較弱。', cost: 140, range: 8.2, cooldown: 0.2, damage: 24, type: 'magic', attack: 'beam', rampTime: 4, rampMax: 2.5, haste: 0.1 },
        { name: '祝聖', desc: '射程內其他塔的攻擊速度提高 25%（多座不疊加）。光束較弱。', cost: 230, range: 8.8, cooldown: 0.2, damage: 62, type: 'magic', attack: 'beam', rampTime: 4, rampMax: 2.5, haste: 0.25 },
      ],
    },
  },
  barracks: {
    kind: 'barracks', name: '兵營', summary: '士兵擋住敵人近身戰',
    base: { name: '兵營', desc: '3 名士兵守在路上，各擋住一個敵人。倒下後 10 秒補員。', cost: 90, range: 6, cooldown: 1, damage: 20, type: 'physical', attack: 'melee', soldiers: 3, hp: 90, respawn: 10, reach: 1.5 },
    paths: {
      a: [
        { name: '聖騎士團', desc: '各擋住 2 個敵人，少受 20% 傷害。', cost: 100, range: 6.4, cooldown: 1, damage: 36, type: 'physical', attack: 'melee', soldiers: 3, hp: 240, respawn: 10, reach: 1.5, holds: 2, guard: 0.2 },
        { name: '聖盾騎士團', desc: '各擋住 3 個敵人，少受 40% 傷害，戰鬥中也會恢復生命。', cost: 180, range: 6.8, cooldown: 1, damage: 78, type: 'physical', attack: 'melee', soldiers: 3, hp: 460, respawn: 10, reach: 1.5, holds: 3, guard: 0.4, mend: 0.03 },
      ],
      b: [
        { name: '狂戰士團', desc: '雙手巨斧，傷害很高但容易倒下。', cost: 100, range: 6.4, cooldown: 0.9, damage: 64, type: 'physical', attack: 'melee', soldiers: 3, hp: 120, respawn: 8, reach: 1.6 },
        { name: '血怒戰團', desc: '巨斧無視一半護甲，傷害極高，補員最快。', cost: 180, range: 6.8, cooldown: 0.8, damage: 140, type: 'physical', attack: 'melee', soldiers: 3, hp: 190, respawn: 6, reach: 1.6, pierce: 0.5 },
      ],
      c: [
        { name: '長槍隊', desc: '一次刺中 2 個，走過身旁的也算。', cost: 100, range: 6.4, cooldown: 1.1, damage: 46, type: 'physical', attack: 'melee', soldiers: 3, hp: 130, respawn: 10, reach: 2.4, sweep: 2 },
        { name: '龍槍隊', desc: '一次刺中 4 個，走過身旁的也算，刺得更遠。', cost: 180, range: 6.8, cooldown: 1.1, damage: 102, type: 'physical', attack: 'melee', soldiers: 3, hp: 220, respawn: 9, reach: 2.8, sweep: 4 },
      ],
    },
  },
};
export const TOWER_KINDS = Object.keys(TOWERS) as TowerKind[];
export const BRANCHES: readonly Branch[] = ['a', 'b', 'c'];
/** Every form a tower can take: level 1, then the three paths. */
export const FORMS: readonly [level: 1 | 2 | 3, branch: Branch | null][] = [[1, null], ...([2, 3] as const).flatMap((l) => BRANCHES.map((b): [2 | 3, Branch] => [l, b]))];
export const statsOf = (kind: TowerKind, level: number, branch: Branch | null): TowerStats => (level === 1 ? TOWERS[kind].base : TOWERS[kind].paths[branch!][level - 2]);

// ---- enemies ---------------------------------------------------------------
export type EnemyKind = 'minion' | 'rogue' | 'warrior' | 'mage' | 'wraith' | 'boss' | 'conjured';
export type Tier = 1 | 2 | 3;
export type BossId = 'boss1' | 'boss2' | 'boss3' | 'boss4' | 'boss5';
/** Every id has a look of its own (render/recipes). */
export type EnemyId = `${Mortal}${Tier}` | BossId | ConjuredId;
/** What a lord conjures up in the middle of a fight. It never comes with a wave. */
export type ConjuredId = 'totem' | 'jack';
export type Mortal = Exclude<EnemyKind, 'boss' | 'conjured'>;

export interface EnemyDef {
  id: EnemyId; kind: EnemyKind; tier: Tier; name: string; desc: string; hp: number; speed: number; reward: number; leak: number; radius: number;
  armor: number; resist: number; shield?: number;
  /** what a blow does to a soldier; without it, it does not fight */
  strike?: number;
  /** 0 = immune to slows, 1 = full effect */
  slowEffect: number;
  /** 0 = cannot be thrown back, 1 = full distance */
  push: number;
  raise?: { interval: number; range: number; hp: number; count: number };
  boss?: { phases: readonly number[]; summon: readonly EnemyId[]; roarRange: number; disableTime: number; castTime: number; feat: FeatId };
}

type Line = Omit<EnemyDef, 'id' | 'kind' | 'tier'>;
const line = (kind: Mortal, common: Pick<EnemyDef, 'slowEffect' | 'push' | 'resist'>, tiers: [Partial<Line>, Partial<Line>, Partial<Line>]): EnemyDef[] =>
  tiers.map((t, i) => ({ ...common, armor: 0, ...t, id: `${kind}${(i + 1) as Tier}`, kind, tier: (i + 1) as Tier }) as EnemyDef);

const ALL: EnemyDef[] = [
  ...line('minion', { slowEffect: 1, push: 1, resist: 0 }, [
    { name: '骷髏兵', desc: '普通的亡者。', hp: 62, speed: 2.1, reward: 7, leak: 1, radius: 0.6, strike: 8 },
    { name: '骷髏衛兵', desc: '戴上鐵盔，比較耐打。', hp: 112, speed: 2.1, reward: 10, leak: 1, radius: 0.68, armor: 0.1, resist: 0.1, strike: 12 },
    { name: '骷髏禁軍', desc: '披著護符甲的精銳，物理與魔法都能抵擋一些。', hp: 200, speed: 2.2, reward: 15, leak: 2, radius: 0.76, armor: 0.2, resist: 0.25, strike: 18 },
  ]),
  ...line('rogue', { slowEffect: 1, push: 1, resist: 0 }, [
    { name: '骷髏盜賊', desc: '跑得很快，血量低。', hp: 52, speed: 3.7, reward: 8, leak: 1, radius: 0.6, strike: 9 },
    { name: '骷髏刺客', desc: '速度更快，要早點攔住。', hp: 88, speed: 4, reward: 11, leak: 1, radius: 0.62, resist: 0.15, strike: 14 },
    { name: '影刃宗師', desc: '快得像影子，也不太怕魔法。漏掉會扣 2 點生命。', hp: 150, speed: 4.3, reward: 16, leak: 2, radius: 0.66, resist: 0.3, strike: 20 },
  ]),
  ...line('warrior', { slowEffect: 1, push: 0.6, resist: 0 }, [
    { name: '骷髏戰士', desc: '護甲抵擋一半物理傷害，盾牌要先打破。', hp: 210, speed: 1.6, reward: 16, leak: 2, radius: 0.75, armor: 0.5, shield: 90, strike: 15 },
    { name: '重甲戰士', desc: '盾牌更厚，物理傷害很難打動。', hp: 335, speed: 1.55, reward: 22, leak: 2, radius: 0.84, armor: 0.55, shield: 160, strike: 22 },
    { name: '骷髏戰將', desc: '全身重甲，請用魔法、毒或破甲對付。', hp: 530, speed: 1.55, reward: 32, leak: 3, radius: 0.94, armor: 0.6, shield: 260, strike: 32 },
  ]),
  ...line('mage', { slowEffect: 1, push: 1, resist: 0.4 }, [
    { name: '死靈法師', desc: '復活附近倒下的同伴，優先擊殺。', hp: 170, speed: 1.75, reward: 20, leak: 2, radius: 0.65, strike: 7, raise: { interval: 6, range: 6.5, hp: 0.55, count: 2 } },
    { name: '死靈祭司', desc: '復活得更勤，復活的同伴也更健康。', hp: 265, speed: 1.75, reward: 28, leak: 2, radius: 0.7, strike: 10, raise: { interval: 5, range: 7, hp: 0.65, count: 2 } },
    { name: '死靈大主教', desc: '一次復活 3 個同伴，一定要先解決。', hp: 410, speed: 1.8, reward: 40, leak: 3, radius: 0.78, strike: 14, raise: { interval: 4.5, range: 7.5, hp: 0.75, count: 3 } },
  ]),
  ...line('wraith', { slowEffect: 0, push: 0.5, resist: 0 }, [
    { name: '幽靈', desc: '抵擋 70% 物理傷害，不受減速影響，冰凍與擊暈也較短。', hp: 125, speed: 2.5, reward: 14, leak: 1, radius: 0.6, armor: 0.7 },
    { name: '怨靈', desc: '更快、更難用物理傷害擊倒。', hp: 200, speed: 2.6, reward: 19, leak: 1, radius: 0.66, armor: 0.75 },
    { name: '噬魂厲鬼', desc: '抵擋 80% 物理傷害，連魔法也能抵擋一些。漏掉會扣 2 點生命。', hp: 300, speed: 2.75, reward: 28, leak: 2, radius: 0.74, armor: 0.8, resist: 0.2 },
  ]),
  {
    id: 'boss1', kind: 'boss', tier: 3, name: '死靈騎士 莫德雷克', desc: '會召喚亡者，還會揮出亡魂斬讓附近的塔停擺。蓄力時集中火力可以打斷。', hp: 7600, speed: 0.95, reward: 300, leak: 20, radius: 1.5, armor: 0.35, resist: 0.2, strike: 70, slowEffect: 0.4, push: 0.15,
    boss: { phases: [0.7, 0.4], summon: ['minion1', 'minion1', 'minion1', 'minion1', 'minion1', 'minion1'], roarRange: 11, disableTime: 3, castTime: 2.2, feat: 'slash' },
  },
  {
    id: 'boss2', kind: 'boss', tier: 3, name: '沼澤巫王 薩爾戈', desc: '魔法抗性很高，會召喚幽靈，還會插下圖騰放出毒霧。用物理傷害對付牠。', hp: 8350, speed: 1, reward: 300, leak: 20, radius: 1.4, armor: 0.1, resist: 0.45, strike: 60, slowEffect: 0.4, push: 0.2,
    boss: { phases: [0.75, 0.5, 0.25], summon: ['wraith1', 'wraith1', 'wraith1', 'wraith1'], roarRange: 9, disableTime: 2.5, castTime: 2, feat: 'mire' },
  },
  {
    id: 'boss3', kind: 'boss', tier: 3, name: '南瓜領主 傑克', desc: '走得比其他魔王快，會召喚刺客，還會變出兩個分身。燃著橘火的才是真身。', hp: 10550, speed: 1.3, reward: 300, leak: 20, radius: 1.4, armor: 0.25, resist: 0.25, strike: 60, slowEffect: 0.5, push: 0.2,
    boss: { phases: [0.7, 0.4], summon: ['rogue2', 'rogue2', 'rogue2', 'rogue2', 'rogue2', 'rogue2'], roarRange: 10, disableTime: 2.5, castTime: 1.8, feat: 'split' },
  },
  {
    id: 'boss4', kind: 'boss', tier: 3, name: '血斧蠻王 古倫', desc: '護甲極厚，會沿著道路衝鋒撞飛士兵。擊暈能擋下他，請用魔法傷害對付。', hp: 4600, speed: 0.75, reward: 300, leak: 20, radius: 1.6, armor: 0.6, resist: 0.1, strike: 100, slowEffect: 0.4, push: 0.1,
    boss: { phases: [0.7, 0.4], summon: ['warrior1', 'warrior1', 'warrior1', 'warrior1'], roarRange: 12.5, disableTime: 6, castTime: 2.2, feat: 'charge' },
  },
  {
    id: 'boss5', kind: 'boss', tier: 3, name: '亡者之王 維洛斯', desc: '統御所有亡者。會張開護盾，吸取身邊亡者來回血。先清掉他的隨從。', hp: 12700, speed: 0.9, reward: 300, leak: 20, radius: 1.7, armor: 0.42, resist: 0.42, strike: 90, slowEffect: 0.35, push: 0.1,
    boss: { phases: [0.8, 0.55, 0.3], summon: ['minion3', 'minion3', 'mage2', 'minion3', 'minion3'], roarRange: 13, disableTime: 4, castTime: 2.4, feat: 'throne' },
  },
];
/** Hit points and speed come from the lord. The totem stands still and cannot be moved. */
const CONJURED: EnemyDef[] = [
  { id: 'totem', kind: 'conjured', tier: 1, name: '沼澤圖騰', desc: '散出毒霧，霧裡的塔攻擊變慢。打掉它，霧就散了。', hp: 1, speed: 0, reward: 0, leak: 0, radius: 0.9, armor: 0, resist: 0, slowEffect: 0, push: 0 },
  { id: 'jack', kind: 'conjured', tier: 3, name: '南瓜分身', desc: '傑克的幻影，臉上燃著綠火。真正的傑克燃著橘色的火。', hp: 1, speed: 1, reward: 0, leak: 1, radius: 1.2, armor: 0, resist: 0, strike: 14, slowEffect: 1, push: 0.6 },
];
export const ENEMIES = Object.fromEntries([...ALL, ...CONJURED].map((d) => [d.id, d])) as Record<EnemyId, EnemyDef>;
/** All that come with the waves. */
export const ENEMY_IDS = ALL.map((d) => d.id);

/**
 * How soldiers fight. from, before: this much of the road at the graves and at the altar stays free; gap: between a soldier and the one he stops;
 * grasp: so far in front of him he steps in the way; every: seconds between the blows of an enemy; rest: share of their health
 * that comes back every second after so many seconds without a fight.
 */
export const SQUAD = { from: 5, before: 4, gap: 1.25, grasp: 1.6, speed: 3.6, every: 1, bossEvery: 1.4, bossReach: 2.4, calm: 3, rest: 0.1 };
/** Later waves hit harder, but not by as much as they are harder to kill. */
export const strikeScale = (wave: number): number => Math.sqrt(hpScale(wave, 'minion'));

// ---- barricades -------------------------------------------------------------
export interface WallStats {
  name: string; desc: string; cost: number; hp: number;
  /** share of its life that comes back every second as long as nobody strikes it */
  mend?: number;
  /** what everybody who strikes it gets back */
  thorns?: number; slow?: number; slowTime?: number;
  /** when it is torn down it blows up: damage and how far; burning ground stays for zoneTime */
  blast?: number; radius?: number; burnDps?: number; burnTime?: number; zoneTime?: number;
}
/**
 * How barricades work. max, gap: how many at once, and how far apart; rest: seconds until one that was torn down can be replaced; repair: share of the
 * price for a whole life; calm: seconds without a blow until it can be repaired; room, row, depth: where those wait who are stopped; body: whoever is
 * this close to the middle is past it; reach: how far back they still belong to it; strikers: so many strike at once; smash, stagger, used: lords, and how much of the stagger each further one keeps;
 * pierce: thorns find their way through half of the armour.
 */
export const WALL = { max: 3, gap: 5, rest: 14, repair: 0.6, calm: 2.5, room: 0.75, row: 3, depth: 0.95, body: 0.4, reach: 7, strikers: 6, smash: 1.7, stagger: 1, used: 0.75, pierce: 0.5 };
export const WALL_PATHS: Record<Branch, string> = { a: '鐵壁', b: '尖刺', c: '火油' };
/** The higher the level the more it can take, on every path. */
export const WALLS: { base: WallStats; paths: Record<Branch, [WallStats, WallStats]> } = {
  base: { name: '木柵欄', desc: '擋住路面，敵人要先打破它。幽靈會穿過；魔王會撞碎它，但會停頓一下。', cost: 15, hp: 300 },
  paths: {
    a: [
      { name: '鐵皮拒馬', desc: '生命最高，最耐打。', cost: 15, hp: 850 },
      { name: '石砌堡壘', desc: '厚重的石牆，沒被攻擊時會慢慢修復。', cost: 30, hp: 1900, mend: 0.03 },
    ],
    b: [
      { name: '尖刺拒馬', desc: '攻擊它的敵人會被刺傷。', cost: 15, hp: 550, thorns: 14 },
      { name: '荊棘鐵刺', desc: '刺得更深，被刺傷的敵人會變慢。', cost: 30, hp: 1100, thorns: 34, slow: 0.35, slowTime: 2 },
    ],
    c: [
      { name: '火油桶', desc: '被打破時爆炸，點燃周圍的敵人。', cost: 15, hp: 480, blast: 90, radius: 3, burnDps: 12, burnTime: 4 },
      { name: '煉獄油車', desc: '爆炸更猛烈，地面會繼續燃燒。', cost: 30, hp: 850, blast: 220, radius: 3.8, burnDps: 24, burnTime: 4, zoneTime: 5 },
    ],
  },
};

export type FeatId = 'slash' | 'mire' | 'split' | 'charge' | 'throne';
/**
 * The great blow of each lord. first, every: seconds after he has appeared, and between two of them; wind: how long everybody can see it coming;
 * stagger: how long he reels when it has been foiled. desc: what happens; tip: what helps against it.
 */
export const FEATS = {
  /** the nearest towers fall silent, unless he loses this share of his life before the sword comes down */
  slash: { name: '亡魂斬', desc: '劍落下時，最近的幾座塔會停擺。', tip: '集中火力，在劍落下前打斷他！', first: 9, every: 17, wind: 3, towers: 3, range: 12, disable: 6, break: 0.045, stagger: 2 },
  /** a totem on the road, whose fog slows the towers around it */
  mire: { name: '腐沼毒霧', desc: '圖騰散出毒霧，霧裡的塔攻擊變慢。', tip: '打掉圖騰，毒霧就會散去。', first: 9, every: 19, wind: 2, reach: 9, radius: 7, slow: 0.5, hp: 0.06, life: 14 },
  /** three of him, of whom two are not real */
  split: { name: '南瓜分身', desc: '三個傑克只有一個是真的。', tip: '真身燃著橘火，血量也最高。', first: 8, every: 17, wind: 1.6, copies: 2, gap: 2.8, hp: 0.06, life: 20, room: 14 },
  charge: { name: '狂暴衝鋒', desc: '沿著道路直衝，撞飛擋路的士兵。', tip: '擊暈他，或用聖殿守衛、寒冰擋下！', first: 9, every: 16, wind: 2.6, length: 8, speed: 8, room: 14, stagger: 1.6, brittle: 0.15, blow: 1.6 },
  /** as long as his shield holds he drinks from the dead around him: this share of his life from each of them every second */
  throne: { name: '靈魂王座', desc: '張開護盾，吸取周圍亡者來回血。', tip: '打破護盾，或先清掉他身邊的亡者。', first: 9, every: 20, wind: 1.4, time: 5, shield: 0.06, range: 9, heal: 0.003, least: 2, most: 5, stagger: 2.5 },
} as const satisfies Record<FeatId, { name: string; desc: string; tip: string; first: number; every: number; wind: number } & Record<string, number | string>>;

/** How long a fallen enemy can be raised, and how long raising takes. */
export const MAGE = { corpseTime: 6, castTime: 1.1 };

// ---- game rules ------------------------------------------------------------
export type Difficulty = 'normal' | 'hard';
export const DIFFICULTIES: Record<Difficulty, { name: string; desc: string; hp: number; speed: number; gold: number; lives: number }> = {
  normal: { name: '普通', desc: '標準的敵人強度，20 點生命。', hp: 1, speed: 1, gold: 1, lives: 20 },
  hard: { name: '困難', desc: '敵人更耐打也更快，只有 12 點生命。', hp: 1.13, speed: 1.05, gold: 1, lives: 12 },
};
/** campaign: ten waves and a boss; endless: the waves go on until the fire is out */
export type Mode = 'campaign' | 'endless';

/** Enemy hit points grow with every wave (index 0 = first wave). Bosses are tuned one by one and only grow beyond the campaign. */
export const hpScale = (wave: number, kind: EnemyKind): number => {
  if (kind !== 'boss') return 1 + 0.13 * wave + 0.035 * wave * wave;
  const beyond = Math.max(0, wave - 9);
  return 1 + 0.16 * beyond + 0.014 * beyond * beyond;
};

export const RULES = {
  sellRefund: 0.7, prepTime: 22, earlyBonusPerSecond: 2,
  /** after being thrown back an enemy stands firm for a while, otherwise cannons could hold it forever */
  knockbackPause: 1.3, knockbackSpeed: 9,
  /** the same after being stunned by a tower: seconds of immunity once the stun is over */
  stunPause: 1.2,
  /** poisonous ground gives another dose to everybody in it this often */
  zoneDose: 0.8,
  /** attack speed from frenzy builds up over this many throws and is lost after this many idle seconds */
  frenzyShots: 10, frenzyIdle: 1.6,
};

// ---- combos ----------------------------------------------------------------
export type ComboId = 'shatter' | 'burst' | 'conduct' | 'weakpoint' | 'scatter' | 'radiance';
/**
 * What happens when the work of two towers meets on one enemy. Always a gain: nothing is used up, so another tower never makes things worse.
 * pause: seconds before the same combo works (or, for weakpoint, radiance and conduct, is shown) again on the same enemy.
 */
export const COMBOS = {
  shatter: { name: '碎冰', desc: '冰凍的敵人被火砲或投石打中，冰塊炸開，傷到周圍的敵人。', pause: 1.5, share: 0.6, radius: 2.4 },
  burst: { name: '毒爆', desc: '中毒的敵人著火，剩下的毒立刻多爆發一半。', pause: 2.5, share: 0.5 },
  conduct: { name: '感電', desc: '雷電打中被減速的敵人，多跳 2 個敵人。', pause: 1.5, jumps: 2 },
  weakpoint: { name: '弱點', desc: '弩箭與火槍對暈住的敵人，傷害提高 50%。', pause: 1.2, bonus: 0.5 },
  scatter: { name: '散毒', desc: '飛斧砍中中毒的敵人，把毒帶給旁邊 3 個敵人。', pause: 2, radius: 2.6, targets: 3, doses: 2 },
  radiance: { name: '聖焰', desc: '聖光照著燃燒的敵人，升溫快 1 倍。', pause: 4, speed: 2 },
} as const satisfies Record<ComboId, { name: string; desc: string; pause: number; [value: string]: string | number }>;
export const COMBO_IDS = Object.keys(COMBOS) as ComboId[];

/** The combos a tower takes part in, and who has to join it. */
export function combosOf(kind: TowerKind, s: TowerStats): { id: ComboId; partner: string }[] {
  const list: [ComboId, boolean, string][] = [
    ['shatter', kind === 'cannon' || kind === 'catapult', '寒冰塔'],
    ['shatter', !!s.freezeEvery, '火砲、投石'],
    ['burst', !!s.burnDps, '毒霧'],
    ['burst', !!s.poisonDps, '投石、聖火'],
    ['conduct', kind === 'storm', '冰霜、寒刃斧'],
    ['conduct', !!s.slow, '雷電'],
    ['weakpoint', kind === 'ballista' || kind === 'musket', '會擊暈的塔'],
    ['weakpoint', !!s.stun && kind !== 'musket', '弩箭、火槍'],
    ['scatter', kind === 'axe', '毒霧'],
    ['scatter', !!s.poisonDps, '飛斧'],
    ['radiance', kind === 'holy', '投石、聖火'],
    ['radiance', !!s.burnDps, '聖光'],
  ];
  return list.filter(([, on]) => on).map(([id, , partner]) => ({ id, partner }));
}

// ---- the player's own skills -------------------------------------------------
export type SkillId = 'fire' | 'ice' | 'guard' | 'drum';
/**
 * Two of them go into every game. aimed: the player says where; the others work everywhere at once.
 * The fire grows with the waves so that it stays useful; the others do by themselves.
 */
export const SKILLS = {
  fire: { name: '聖火爆發', aimed: true, desc: '聖火落在你指定的地方，燒傷並擊暈一群敵人。敵人快守不住時用來救急。', cooldown: 50, radius: 3.6, delay: 0.75, damage: 100, damagePerWave: 22, burnDps: 16, burnTime: 4, stun: 0.6 },
  ice: { name: '寒冰禁錮', aimed: false, desc: '全場敵人冰凍 2 秒。魔王凍不住，但會減速約 20%，持續 4 秒。', cooldown: 40, freeze: 2, slow: 0.5, slowTime: 4 },
  guard: { name: '聖殿守衛', aimed: true, desc: '守衛站在路上 10 秒，最多擋住 8 個敵人。擋不住幽靈，魔王會把他撞倒。', cooldown: 50, time: 10, holds: 8 },
  drum: { name: '戰鼓', aimed: false, desc: '所有塔的攻擊速度提高 40%，持續 8 秒。', cooldown: 50, haste: 0.4, time: 8 },
} as const satisfies Record<SkillId, { name: string; desc: string; aimed: boolean; cooldown: number; [value: string]: string | number | boolean }>;
export const SKILL_IDS = Object.keys(SKILLS) as SkillId[];
export type SkillPair = readonly [SkillId, SkillId];
export const FIRST_SKILLS: SkillPair = ['fire', 'ice'];
/** Two different ones that exist. */
export const isSkillPair = (v: unknown): v is SkillPair => Array.isArray(v) && v.length === 2 && v[0] !== v[1] && v.every((id) => SKILL_IDS.includes(id));
export const STEP = 1 / 60;
