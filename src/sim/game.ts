import {
  BRANCHES, COMBOS, DIFFICULTIES, ENEMIES, FEATS, FIRST_SKILLS, MAGE, RULES, SKILLS, SKILL_IDS, STEP, TARGETINGS, TOWERS, WALLS, combosOf, hpScale, isSkillPair,
  type Branch, type ComboId, type DamageType, type Difficulty, type EnemyDef, type EnemyId, type FeatId, type Mode, type ShotKind, type SkillId, type SkillPair, type Targeting, type TowerKind, type TowerStats, type WallStats,
} from './config';
import { LOOT, LOOT_IDS, RARITY, SPOILS, lootDef, offersBefore, tune, type LootId } from './loot';
import { Feats, type Feat } from './feats';
import { Hero } from './hero';
import { HERO, isHero, type HeroId } from './heroes';
import { Squads, type Post, type Soldier } from './soldiers';
import { Walls, type Barricade } from './walls';
import { BOUNDS, LEVELS, ROAD, waveOf, type Level, type LevelId, type Wave } from './levels';

/** carried: an axe brought it here from somebody else, and will not take it any further */
export interface Dose { dps: number; t: number; by: Tower | null; plague: number; acid: number; carried?: boolean }
export interface Enemy {
  id: number; def: EnemyDef; hp: number; maxHp: number; shield: number; maxShield: number; speed: number; dist: number; offset: number; x: number; z: number; dx: number; dz: number;
  /** seconds left of climbing out of the ground: cannot move or be hit */
  emerge: number; emergeTotal: number;
  slow: number; slowT: number; freezeT: number; stunT: number; burnDps: number; burnT: number; burnBy: Tower | null;
  poison: Dose[];
  /** seconds during which it cannot be stunned again */
  dazeT: number; daze: number; /** barricades that this lord has broken */ broke: number;
  /** extra damage it takes, and extra gold it is worth, for so long */
  brittle: number; brittleT: number; bounty: number; bountyT: number;
  /** distance still to be thrown back, and seconds of standing firm afterwards */
  push: number; firmT: number;
  /** combos that have just happened to it: the time from which they can again */
  rest: Partial<Record<ComboId, number>>;
  /** seconds until it strikes a soldier again */
  blow: number;
  castT: number; castCd: number; phase: number; /** a lord: the smallest share of his life that he has ever had left */ low: number; revived: boolean; wave: number; dead: boolean;
  /** lords: the great blow that is under way, and seconds until the next one */
  feat: Feat | null; featCd: number;
  /** conjured up by this lord, for so many seconds */
  lord: Enemy | null; life: number;
}
export interface Tower {
  id: number; pad: number; kind: TowerKind; x: number; z: number; level: number; branch: Branch | null; stats: TowerStats; spent: number;
  /** targetingSet: chosen by the player, so an upgrade must not change it */
  targeting: Targeting; targetingSet: boolean;
  cooldown: number; disabledT: number; shots: number; kills: number; dealt: number; aimX: number; aimZ: number;
  /** frenzy 0..1 and seconds since the last throw */
  rage: number; idle: number;
  /** what a beam tower holds on to, and for how long already */
  beams: { enemy: Enemy; t: number }[];
  /** barracks: where on the road the soldiers stand */
  rally: Post | null;
}
export interface Projectile {
  id: number; kind: ShotKind; tower: Tower; stats: TowerStats; target: Enemy | null; freeze: boolean;
  /** which shot of a volley this is */
  slot: number;
  x0: number; z0: number; x: number; z: number; tx: number; tz: number; t: number; duration: number;
  /** line attacks: who has been hit on this leg, and whether it is on its way back */
  struck: Set<Enemy> | null; back: boolean;
}
export interface Zone { id: number; x: number; z: number; r: number; dps: number; t: number; total: number; /** null: left by a barricade */ tower: Tower | null;
  /** poisonous instead of burning: what a dose is made of, and seconds until the next one */
  poison: TowerStats | null; doseT: number;
}
/** The templar on the road. held: whom he stops, and where each of them has to wait. */
export interface Guard { id: number; dist: number; x: number; z: number; dx: number; dz: number; t: number; held: Map<Enemy, number> }
interface Corpse { def: EnemyDef; dist: number; offset: number; x: number; z: number; t: number; wave: number }

export type Phase = 'ready' | 'playing' | 'won' | 'lost';
export type GameEvent =
  | { type: 'wave'; index: number; boss: boolean } | { type: 'waveCleared'; index: number; bonus: number } | { type: 'spawn'; enemy: Enemy; revived: boolean }
  | { type: 'hit'; enemy: Enemy; amount: number; damage: DamageType; shield: boolean } | { type: 'shieldBreak'; enemy: Enemy } | { type: 'death'; enemy: Enemy; tower: Tower | null; reward: number }
  | { type: 'leak'; enemy: Enemy; lives: number } | { type: 'cast'; enemy: Enemy; time: number } | { type: 'roar'; enemy: Enemy; towers: Tower[] }
  | { type: 'feat'; enemy: Enemy; id: FeatId; state: 'wind' | 'act' | 'end' | 'foiled'; /** what it was */ was?: Feat } | { type: 'drink'; enemy: Enemy; from: Enemy[]; heal: number } | { type: 'fade'; enemy: Enemy }
  | { type: 'build'; tower: Tower } | { type: 'upgrade'; tower: Tower } | { type: 'sell'; tower: Tower; refund: number }
  | { type: 'shoot'; tower: Tower; projectile: Projectile } | { type: 'impact'; projectile: Projectile; x: number; z: number } | { type: 'strike'; projectile: Projectile; enemy: Enemy }
  | { type: 'chain'; tower: Tower; points: { x: number; z: number; id: number }[] } | { type: 'smite'; tower: Tower; x: number; z: number; r: number }
  | { type: 'aura'; tower: Tower; hits: number } | { type: 'beam'; tower: Tower } | { type: 'freeze'; x: number; z: number; r: number } | { type: 'zone'; zone: Zone } | { type: 'plague'; x: number; z: number; r: number; to: { x: number; z: number }[] }
  | { type: 'combo'; id: ComboId; enemy: Enemy; r: number; to: { x: number; z: number }[] }
  | { type: 'skill'; id: SkillId; x: number; z: number } | { type: 'guard'; guard: Guard; state: 'hold' | 'broken' | 'gone'; enemy: Enemy | null } | { type: 'skillHit'; x: number; z: number; r: number; hits: number } | { type: 'end'; won: boolean }
  | { type: 'rally'; tower: Tower } | { type: 'blow'; soldier: Soldier; to: Enemy[] } | { type: 'struck'; enemy: Enemy; soldiers: Soldier[] } | { type: 'fallen'; soldier: Soldier; enemy: Enemy }
  | { type: 'hero'; state: 'sent' | 'fallen' | 'risen' | 'grown' | 'spent' } | { type: 'heroBlow'; to: Enemy[]; heavy: boolean } | { type: 'heroHurt'; enemy: Enemy } | { type: 'finish'; enemy: Enemy }
  | { type: 'ult'; to: Enemy[] } | { type: 'ultHit'; to: Enemy[] } | { type: 'stone'; x: number; z: number; t: number } | { type: 'crash'; x: number; z: number }
  | { type: 'wall'; wall: Barricade; state: 'new' | 'upgraded' | 'repaired' } | { type: 'wallSold'; wall: Barricade; refund: number } | { type: 'wallHit'; wall: Barricade; enemy: Enemy } | { type: 'wallDown'; wall: Barricade; enemy: Enemy } | { type: 'blast'; x: number; z: number; r: number }
  | { type: 'offer'; loot: readonly LootId[] } | { type: 'loot'; id: LootId; towers: Tower[] } | { type: 'corpse'; x: number; z: number; r: number; to: { x: number; z: number }[] } | { type: 'phoenix'; lives: number };

/** What the player did, and after how many steps. */
type Action = [step: number, what: 'build', pad: number, kind: TowerKind] | [step: number, what: 'upgrade', pad: number, branch: Branch | null] | [step: number, what: 'sell', pad: number]
  | [step: number, what: 'target', pad: number, mode: Targeting] | [step: number, what: 'skill', id: SkillId, x: number, z: number] | [step: number, what: 'wave'] | [step: number, what: 'loot', id: LootId] | [step: number, what: 'rally', pad: number, x: number, z: number]
  | [step: number, what: 'hero', x: number, z: number] | [step: number, what: 'ult']
  | [step: number, what: 'wall', x: number, z: number] | [step: number, what: 'wallUp', id: number, branch: Branch] | [step: number, what: 'wallFix' | 'wallSell', id: number];
export interface GameOptions { level: LevelId; difficulty: Difficulty; mode: Mode; seed: number; skills: SkillPair; /** null: nobody goes along */ hero: HeroId | null }
/** The rules are deterministic, so a game is saved as what the player did; loading plays it again at full speed. */
/** Raise it whenever the rules in this file change: a saved game is played again from its log. */
export const SAVE_VERSION = 10;
export interface SavedGame extends GameOptions { v: number; steps: number; log: Action[]; check: string }

export class Game {
  readonly level: Level;
  readonly difficulty: Difficulty;
  readonly mode: Mode;
  readonly maxLives: number;
  gold: number;
  lives: number;
  phase: Phase = 'ready';
  /** number of waves already started */
  wave = 0;
  /** seconds until the next wave starts by itself; null while enemies are still coming or on the board */
  countdown: number | null = null;
  time = 0;
  kills = 0;
  /** the two the player has brought, and seconds until each can be used again */
  readonly skills: SkillPair;
  readonly waits: Record<SkillId, number> = { fire: 0, ice: 0, guard: 0, drum: 0 };
  /** seconds the drums go on */
  drumT = 0;
  guards: Guard[] = [];
  /** what has been found, and how many of each */
  readonly loot = new Map<LootId, number>();
  /** the three the player is to choose from: everything stands still until then */
  offer: readonly LootId[] | null = null;
  /** choices the player has not been given yet: two waves can be beaten in the same moment */
  private owed = 0;
  private offers = 0;
  private lootSeed: number;
  /** the fire has been lit again already */
  private reborn = false;
  enemies: Enemy[] = [];
  towers: Tower[] = [];
  readonly squads = new Squads(this);
  readonly walls = new Walls(this);
  readonly feats = new Feats(this);
  readonly hero: Hero | null;
  projectiles: Projectile[] = [];
  zones: Zone[] = [];
  private strikes: { x: number; z: number; t: number; damage: number }[] = [];
  private corpses: Corpse[] = [];
  private queue: { t: number; enemy: EnemyId; wave: number }[] = [];
  /** waves beaten; all below firstOpen are */
  private readonly cleared = new Set<number>();
  private firstOpen = 0;
  private events: GameEvent[] = [];
  private nextId = 1;
  private acc = 0;
  /** tells one game from another */
  readonly firstSeed: number;
  private seed: number;
  private steps = 0;
  private readonly log: Action[] = [];

  constructor(o: Partial<GameOptions> = {}) {
    this.level = LEVELS[o.level ?? 1];
    this.difficulty = o.difficulty ?? 'normal';
    this.mode = o.mode ?? 'campaign';
    this.skills = isSkillPair(o.skills) ? o.skills : FIRST_SKILLS;
    this.firstSeed = this.seed = (o.seed ?? 1) >>> 0;
    this.lootSeed = (this.firstSeed ^ 0x5bd1e995) >>> 0; // of its own: what is found does not change who comes
    const d = DIFFICULTIES[this.difficulty];
    this.gold = Math.round(this.level.startGold * d.gold);
    this.lives = this.maxLives = d.lives;
    this.hero = isHero(o.hero) ? new Hero(this, o.hero) : null;
  }

  /** Advances by real time in fixed steps; returns nothing, drain events with takeEvents(). */
  advance(dt: number): void {
    this.acc += dt;
    while (this.acc >= STEP) { this.acc -= STEP; this.step(); }
  }

  takeEvents(): GameEvent[] { const e = this.events; this.events = []; return e; }

  /** Infinity in endless mode */
  get totalWaves(): number { return this.mode === 'endless' ? Infinity : this.level.waves.length; }
  /** waves beaten so far */
  get survived(): number { return this.cleared.size; }
  /** What the next wave brings, or null after the last one. */
  get nextWave(): Wave | null { return waveOf(this.level, this.wave, this.mode); }
  get spawning(): boolean { return this.queue.length > 0; }
  /** The next wave may be called as soon as the current one has finished spawning. */
  get canCallWave(): boolean { return (this.phase === 'ready' || this.phase === 'playing') && this.wave < this.totalWaves && !this.spawning && !this.offer; }
  get earlyBonus(): number { return this.phase === 'ready' ? 0 : Math.ceil((this.countdown ?? RULES.prepTime) * RULES.earlyBonusPerSecond); }
  canUse(id: SkillId): boolean { return this.phase === 'playing' && !this.offer && this.skills.includes(id) && this.waits[id] <= 0; }

  // ---- loot --------------------------------------------------------------
  has(id: LootId): number { return this.loot.get(id) ?? 0; }
  /** The numbers of a tower with everything that has been found, also of one that does not stand yet. */
  tuned(kind: TowerKind, s: TowerStats, level: number): TowerStats { return tune(kind, s, level, this.loot); }
  baseOf(kind: TowerKind): TowerStats { return this.tuned(kind, TOWERS[kind].base, 1); }
  cooldownOf(id: SkillId): number { return SKILLS[id].cooldown * (1 - this.has('hourglass') * LOOT.hourglass.cooldown); }
  /** How much better the skills are. */
  private get blessing(): number { return 1 + this.has('saint') * LOOT.saint.more; }
  /** How long a skill goes on. */
  timeOf(id: 'guard' | 'drum'): number { return SKILLS[id].time * this.blessing; }
  /** Combos do this much more. */
  private get echo(): number { return 1 + this.has('resonance') * LOOT.resonance.more; }
  /** The gold a coffin holds now. */
  get coffin(): number { return LOOT.coffin.gold + LOOT.coffin.perWave * this.wave; }

  /** Is there a combo for which both towers stand? */
  private get linked(): boolean {
    const all = this.towers.flatMap((t) => combosOf(t.kind, t.stats));
    return all.some((a) => all.some((b) => a.id === b.id && a.partner !== b.partner));
  }

  /** Would it be of any use now? */
  private worth(id: LootId): boolean {
    const def = lootDef(id);
    if (this.has(id) && !def.again) return false;
    if (id === 'oil') return this.lives < this.maxLives;
    if (id === 'resonance') return this.linked;
    return !def.kinds || this.towers.some((t) => def.kinds!.includes(t.kind));
  }
  private chance(): number { this.lootSeed = (Math.imul(this.lootSeed, 1664525) + 1013904223) >>> 0; return this.lootSeed / 4294967296; }

  /** Puts the next three on the table: first how rare, then which. */
  private lay(): void {
    if (!this.owed || this.offer || this.over) return;
    this.owed--;
    const weight = (id: LootId) => { const r = RARITY[lootDef(id).rarity]; return r.weight + r.more * this.offers; };
    const left = LOOT_IDS.filter((id) => this.worth(id));
    const picked: LootId[] = [];
    while (picked.length < SPOILS.choices && left.length) {
      const kinds = [...new Set(left.map((id) => lootDef(id).rarity))].map((rarity) => ({ rarity, w: weight(left.find((id) => lootDef(id).rarity === rarity)!) }));
      let at = this.chance() * kinds.reduce((n, k) => n + k.w, 0);
      const { rarity } = kinds.find((k) => (at -= k.w) < 0) ?? kinds[kinds.length - 1];
      const same = left.filter((id) => lootDef(id).rarity === rarity);
      const id = same[Math.floor(this.chance() * same.length)];
      picked.push(id);
      left.splice(left.indexOf(id), 1);
    }
    this.offers++;
    this.offer = picked;
    this.emit({ type: 'offer', loot: picked });
  }

  /** The towers that would be better with it. */
  helped(id: LootId): Tower[] {
    const more = new Map(this.loot).set(id, this.has(id) + 1);
    return this.towers.filter((t) => {
      const s = t.level === 1 ? TOWERS[t.kind].base : TOWERS[t.kind].paths[t.branch!][t.level - 2];
      const now = tune(t.kind, s, t.level, more);
      return id === 'clockwork' || id === 'twin' || (Object.keys(now) as (keyof TowerStats)[]).some((k) => k !== 'cost' && now[k] !== t.stats[k]);
    });
  }

  take(id: LootId): boolean {
    if (this.over || !this.offer?.includes(id)) return false;
    this.log.push([this.steps, 'loot', id]);
    const towers = this.helped(id);
    this.offer = null;
    this.loot.set(id, this.has(id) + 1);
    if (id === 'coffin') this.gold += this.coffin;
    if (id === 'oil') { this.lives = Math.min(this.maxLives, this.lives + LOOT.oil.lives); this.gold += LOOT.oil.gold; }
    for (const t of this.towers) {
      const { hp } = t.stats;
      t.stats = this.tuned(t.kind, t.level === 1 ? TOWERS[t.kind].base : TOWERS[t.kind].paths[t.branch!][t.level - 2], t.level);
      if (hp) this.squads.restat(t, hp);
    }
    this.emit({ type: 'loot', id, towers });
    this.lay();
    return true;
  }

  callWave(): boolean {
    if (!this.canCallWave) return false;
    this.log.push([this.steps, 'wave']);
    this.gold += this.earlyBonus;
    this.startWave();
    return true;
  }

  towerAt(pad: number): Tower | undefined { return this.towers.find((t) => t.pad === pad); }

  build(pad: number, kind: TowerKind): Tower | null {
    const stats = this.baseOf(kind);
    if (this.over || !this.level.pads[pad] || this.towerAt(pad) || this.gold < stats.cost) return null;
    this.log.push([this.steps, 'build', pad, kind]);
    this.gold -= stats.cost;
    const { x, z } = this.level.pads[pad];
    const near = this.level.path.points.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a));
    const tower: Tower = {
      id: this.nextId++, pad, kind, x, z, level: 1, branch: null, stats, spent: stats.cost, targeting: stats.targeting ?? 'first', targetingSet: false,
      cooldown: 0.4, disabledT: 0, shots: 0, kills: 0, dealt: 0, aimX: near.x, aimZ: near.z, rage: 0, idle: 0, beams: [], rally: null,
    };
    this.towers.push(tower);
    if (stats.soldiers) this.squads.muster(tower);
    this.emit({ type: 'build', tower });
    return tower;
  }

  /** What the tower can become: three paths at level 1, the end of its own path at level 2, nothing at level 3. */
  upgradesOf(tower: Tower): { branch: Branch; stats: TowerStats }[] {
    const { paths } = TOWERS[tower.kind];
    const { kind, level } = tower;
    if (level === 1) return BRANCHES.map((branch) => ({ branch, stats: this.tuned(kind, paths[branch][0], 2) }));
    return level === 2 ? [{ branch: tower.branch!, stats: this.tuned(kind, paths[tower.branch!][1], 3) }] : [];
  }

  /** How much faster a tower attacks thanks to the others around it, to the drums and to what has been found: 0.2 = +20%. */
  hasteOf(tower: Tower): number {
    return this.has('clockwork') * LOOT.clockwork.haste + (this.hero?.hasteOf(tower) ?? 0) + (this.drumT > 0 ? SKILLS.drum.haste : 0) + this.towers.reduce((h, t) => (t !== tower && t.stats.haste && t.disabledT <= 0 && Math.hypot(t.x - tower.x, t.z - tower.z) <= t.stats.range ? Math.max(h, t.stats.haste) : h), 0);
  }

  /** At level 2 the path is already settled. */
  upgrade(tower: Tower, branch: Branch | null = tower.branch): boolean {
    const option = this.upgradesOf(tower).find((o) => o.branch === branch);
    if (this.over || !this.towers.includes(tower) || !option || this.gold < option.stats.cost) return false;
    this.log.push([this.steps, 'upgrade', tower.pad, branch]);
    this.gold -= option.stats.cost;
    tower.spent += option.stats.cost;
    tower.level++;
    tower.branch = option.branch;
    const { hp } = tower.stats;
    tower.stats = option.stats;
    if (hp) this.squads.restat(tower, hp);
    if (!tower.targetingSet) tower.targeting = option.stats.targeting ?? 'first';
    tower.cooldown = Math.min(tower.cooldown, option.stats.cooldown);
    this.emit({ type: 'upgrade', tower });
    return true;
  }

  sellValue(tower: Tower): number { return Math.floor(tower.spent * RULES.sellRefund + 1e-6); } // 360 * 0.7 is 251.99…

  sell(tower: Tower): boolean {
    const i = this.towers.indexOf(tower);
    if (this.over || i < 0) return false;
    this.log.push([this.steps, 'sell', tower.pad]);
    const refund = this.sellValue(tower);
    this.gold += refund;
    this.towers.splice(i, 1);
    this.squads.dismiss(tower);
    this.emit({ type: 'sell', tower, refund });
    return true;
  }

  setTargeting(tower: Tower, mode: Targeting): boolean {
    if (this.over || !this.towers.includes(tower) || !TARGETINGS.includes(mode)) return false;
    if (tower.targeting === mode && tower.targetingSet) return true;
    this.log.push([this.steps, 'target', tower.pad, mode]);
    if (tower.targeting !== mode) tower.beams = []; // let go of the old target
    tower.targeting = mode;
    tower.targetingSet = true;
    return true;
  }

  /** Sends the soldiers of barracks to the place on the road that is closest to this one and within reach. */
  rally(tower: Tower, x: number, z: number): boolean {
    if (this.over || !tower.stats.soldiers || !this.towers.includes(tower) || !(Math.abs(x) <= BOUNDS.x && Math.abs(z) <= BOUNDS.z)) return false;
    const post = this.squads.postNear(tower, x, z);
    if (!post) return false;
    this.log.push([this.steps, 'rally', tower.pad, x, z]);
    this.squads.order(tower, post);
    this.emit({ type: 'rally', tower });
    return true;
  }

  // ---- barricades --------------------------------------------------------
  /** Bars the road at the place closest to this one. */
  buildWall(x: number, z: number): Barricade | null {
    if (this.over || !(Math.abs(x) <= BOUNDS.x && Math.abs(z) <= BOUNDS.z) || this.gold < WALLS.base.cost) return null;
    const wall = this.walls.place(x, z);
    if (!wall) return null;
    this.log.push([this.steps, 'wall', x, z]);
    this.gold -= wall.stats.cost;
    this.emit({ type: 'wall', wall, state: 'new' });
    return wall;
  }
  upgradeWall(wall: Barricade, branch: Branch | null = wall.branch): boolean {
    const option = this.walls.upgradesOf(wall).find((o) => o.branch === branch);
    if (this.over || !this.walls.all.includes(wall) || !option || this.gold < option.stats.cost) return false;
    this.log.push([this.steps, 'wallUp', wall.id, option.branch]);
    this.gold -= option.stats.cost;
    this.walls.upgrade(wall, option);
    this.emit({ type: 'wall', wall, state: 'upgraded' });
    return true;
  }
  repairWall(wall: Barricade): boolean {
    const cost = this.walls.repairCost(wall);
    if (this.over || !this.walls.all.includes(wall) || !this.walls.canRepair(wall) || this.gold < cost) return false;
    this.log.push([this.steps, 'wallFix', wall.id]);
    this.gold -= cost;
    wall.hp = wall.stats.hp;
    this.emit({ type: 'wall', wall, state: 'repaired' });
    return true;
  }
  wallValue(wall: Barricade): number { return this.walls.refund(wall, RULES.sellRefund); }
  sellWall(wall: Barricade): boolean {
    if (this.over || !this.walls.all.includes(wall)) return false;
    this.log.push([this.steps, 'wallSell', wall.id]);
    const refund = this.wallValue(wall);
    this.gold += refund;
    this.walls.sell(wall);
    this.emit({ type: 'wallSold', wall, refund });
    return true;
  }
  /** Oil that goes up in flames. */
  explode(x: number, z: number, s: WallStats): void {
    const r = s.radius!;
    this.emit({ type: 'blast', x, z, r });
    for (const e of [...this.enemies]) {
      const d = Math.hypot(e.x - x, e.z - z);
      if (!this.hittable(e) || d > r + e.def.radius * 0.5) continue;
      this.damage(e, s.blast! * (1 - 0.4 * Math.min(1, d / r)), 'magic', null);
      if (!e.dead) this.applyEffects(e, s, null);
    }
    if (!s.zoneTime) return;
    const zone: Zone = { id: this.nextId++, x, z, r: r * 0.85, dps: s.burnDps!, t: s.zoneTime, total: s.zoneTime, tower: null, poison: null, doseT: 0 };
    this.zones.push(zone);
    this.emit({ type: 'zone', zone });
  }

  /** x, z only matter for those that are aimed. */
  useSkill(id: SkillId, x = 0, z = 0): boolean {
    if (!this.canUse(id) || !(Math.abs(x) <= BOUNDS.x && Math.abs(z) <= BOUNDS.z)) return false;
    this.log.push([this.steps, 'skill', id, x, z]);
    this.waits[id] = this.cooldownOf(id);
    if (id === 'guard') { const g = this.postOf(x, z); x = g.x; z = g.z; this.guards.push({ id: this.nextId++, ...g, t: this.timeOf('guard'), held: new Map() }); }
    this.emit({ type: 'skill', id, x, z });
    if (id === 'fire') this.strikes.push({ x, z, t: SKILLS.fire.delay, damage: (SKILLS.fire.damage + SKILLS.fire.damagePerWave * (this.wave - 1)) * this.blessing });
    if (id === 'drum') this.drumT = this.timeOf('drum');
    if (id === 'ice') for (const e of this.enemies) {
      if (!this.hittable(e)) continue;
      if (e.feat?.id === 'charge') this.feats.foil(e);
      if (e.def.boss) this.applyEffects(e, { slow: SKILLS.ice.slow, slowTime: SKILLS.ice.slowTime * this.blessing }, null); else e.freezeT = Math.max(e.freezeT, SKILLS.ice.freeze * this.blessing);
    }
    return true;
  }

  /** Sends the hero to the place on the road that is closest to this one. */
  sendHero(x: number, z: number): boolean {
    if (this.over || !this.hero || !(Math.abs(x) <= BOUNDS.x && Math.abs(z) <= BOUNDS.z)) return false;
    this.log.push([this.steps, 'hero', x, z]);
    this.hero.send(x, z);
    this.emit({ type: 'hero', state: 'sent' });
    return true;
  }
  useUlt(): boolean {
    if (!this.hero?.canUlt) return false;
    this.log.push([this.steps, 'ult']);
    this.hero.strike();
    return true;
  }

  /** Where the guard stands when he is called to this place: on the road, not on the graves nor on the altar. */
  postOf(x: number, z: number): { dist: number; x: number; z: number; dx: number; dz: number } {
    const { path } = this.level;
    const dist = Math.min(path.length - 4, Math.max(5, path.nearest(x, z).dist));
    return { dist, ...path.at(dist) };
  }

  // ------------------------------------------------------------------ saving

  /** null when there is nothing worth keeping */
  save(): SavedGame | null {
    if (this.over || !this.log.length) return null;
    return { v: SAVE_VERSION, level: this.level.id, difficulty: this.difficulty, mode: this.mode, seed: this.firstSeed, skills: this.skills, hero: this.hero?.id ?? null, steps: this.steps, log: [...this.log], check: this.check() };
  }

  /** null when the save is damaged, or from a version with other rules */
  static restore(s: SavedGame): Game | null {
    try {
      if (s.v !== SAVE_VERSION || !LEVELS[s.level] || !DIFFICULTIES[s.difficulty] || !['campaign', 'endless'].includes(s.mode) || !isSkillPair(s.skills) || !(s.hero === null || isHero(s.hero))) return null;
      const g = new Game(s);
      for (let i = 0; ;) {
        for (; i < s.log.length && s.log[i][0] === g.steps; i++) if (!g.redo(s.log[i])) return null;
        if (g.steps >= s.steps) { if (i < s.log.length) return null; break; }
        const before = g.steps;
        g.step();
        g.events.length = 0;
        if (g.steps === before) return null; // stands still: the first wave was never called
      }
      g.events.length = 0;
      return g.check() === s.check ? g : null;
    } catch { return null; }
  }

  private redo(a: Action): boolean {
    if (a[1] === 'wave') return this.callWave();
    if (a[1] === 'loot') return this.take(a[2]);
    if (a[1] === 'skill') return this.useSkill(a[2], a[3], a[4]);
    if (a[1] === 'hero') return this.sendHero(a[2], a[3]);
    if (a[1] === 'ult') return this.useUlt();
    if (a[1] === 'build') return !!this.build(a[2], a[3]);
    if (a[1] === 'wall') return !!this.buildWall(a[2], a[3]);
    if (a[1] === 'wallUp' || a[1] === 'wallFix' || a[1] === 'wallSell') {
      const wall = this.walls.all.find((w) => w.id === a[2]);
      return !!wall && (a[1] === 'wallUp' ? this.upgradeWall(wall, a[3]) : a[1] === 'wallFix' ? this.repairWall(wall) : this.sellWall(wall));
    }
    const tower = this.towerAt(a[2]);
    if (!tower) return false;
    if (a[1] === 'rally') return this.rally(tower, a[3], a[4]);
    return a[1] === 'upgrade' ? this.upgrade(tower, a[3]) : a[1] === 'target' ? this.setTargeting(tower, a[3]) : this.sell(tower);
  }

  private check(): string {
    const sum = (f: (e: Enemy) => number) => Math.round(this.enemies.reduce((n, e) => n + f(e), 0) * 100);
    return [this.gold, this.lives, this.wave, this.kills, this.seed, this.towers.length, this.enemies.length, sum((e) => e.hp + e.shield), sum((e) => e.dist), Math.round(this.squads.all.reduce((n, s) => n + s.hp + s.x, 0) * 100), [...this.loot].join(), this.offer?.join(), Math.round(this.walls.all.reduce((n, w) => n + w.hp + w.dist, 0) * 100), this.hero && Math.round((this.hero.hp + this.hero.dist + this.hero.xp + this.hero.wait) * 100)].join('|');
  }

  // ------------------------------------------------------------------ simulation

  private get over(): boolean { return this.phase === 'won' || this.phase === 'lost'; }
  newId(): number { return this.nextId++; }
  emit(e: GameEvent): void { this.events.push(e); }
  random(): number { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }

  private step(): void {
    if (this.phase !== 'playing' || this.offer) return;
    const dt = STEP;
    this.steps++;
    this.time += dt;
    for (const id of SKILL_IDS) this.waits[id] = Math.max(0, this.waits[id] - dt);
    this.drumT = Math.max(0, this.drumT - dt);
    this.stepGuards(dt);
    this.stepSpawns(dt);
    for (const e of this.enemies) { if (this.over) return; if (!e.dead) this.stepEnemy(e, dt); }
    if (this.over) return;
    for (const z of this.zones) {
      z.t -= dt;
      z.doseT -= dt;
      if (z.poison && z.doseT > 0) continue;
      for (const e of this.enemies) {
        if (!this.hittable(e) || Math.hypot(e.x - z.x, e.z - z.z) >= z.r + e.def.radius * 0.5) continue;
        if (z.poison) this.applyEffects(e, z.poison, z.tower); else this.damage(e, z.dps * dt, 'magic', z.tower, 0, true);
      }
      if (z.poison) z.doseT += RULES.zoneDose;
    }
    this.zones = this.zones.filter((z) => z.t > 0);
    for (const s of this.strikes) { s.t -= dt; if (s.t <= 0) this.sacredFire(s.x, s.z, s.damage); }
    this.strikes = this.strikes.filter((s) => s.t > 0);
    for (const t of this.towers) this.stepTower(t, dt);
    this.squads.step(dt);
    this.walls.step(dt);
    this.hero?.step(dt);
    for (const p of this.projectiles) { if (p.struck) this.stepLine(p, dt); else this.stepProjectile(p, dt); }
    this.projectiles = this.projectiles.filter((p) => p.t < p.duration);
    for (const c of this.corpses) c.t -= dt;
    this.corpses = this.corpses.filter((c) => c.t > 0);
    this.enemies = this.enemies.filter((e) => !e.dead);
    this.stepWaves(dt);
  }

  private startWave(): void {
    this.phase = 'playing';
    this.countdown = null;
    const index = this.wave++;
    const { groups } = waveOf(this.level, index, this.mode)!;
    for (const grp of groups) for (let i = 0; i < grp.count; i++) this.queue.push({ t: grp.delay + i * grp.gap, enemy: grp.enemy, wave: index });
    this.queue.sort((a, b) => a.t - b.t);
    this.emit({ type: 'wave', index, boss: groups.some((grp) => ENEMIES[grp.enemy].kind === 'boss') });
  }

  private stepSpawns(dt: number): void {
    for (const q of this.queue) q.t -= dt;
    while (this.queue.length && this.queue[0].t <= 0) {
      const q = this.queue.shift()!;
      const def = ENEMIES[q.enemy];
      this.spawn(def, q.wave, 0, (this.random() * 2 - 1) * (ROAD - 0.75), def.boss ? 2.6 : 0.9);
    }
  }

  spawn(def: EnemyDef, wave: number, dist: number, offset: number, emerge: number, hpFraction = 1, revived = false): Enemy {
    if (def.boss) offset = 0;
    const d = DIFFICULTIES[this.difficulty];
    const scale = hpScale(wave, def.kind) * (1 + SPOILS.hp * offersBefore(wave, this.mode)) * d.hp * (def.boss ? 1 : this.level.hp) * (this.hero ? HERO.foes : 1);
    const shield = (def.shield ?? 0) * scale;
    const e: Enemy = {
      id: this.nextId++, def, hp: def.hp * scale * hpFraction, maxHp: def.hp * scale, shield: revived ? 0 : shield, maxShield: shield, speed: def.speed * d.speed, dist, offset, x: 0, z: 0, dx: 1, dz: 0, emerge, emergeTotal: emerge,
      slow: 0, slowT: 0, freezeT: 0, stunT: 0, burnDps: 0, burnT: 0, burnBy: null, poison: [], dazeT: 0, daze: 0, broke: 0, brittle: 0, brittleT: 0, bounty: 0, bountyT: 0, push: 0, firmT: 0, rest: {}, blow: 0.5, castT: 0, castCd: (def.raise?.interval ?? 0) * 0.6, low: 1, phase: 0, revived, wave, dead: false, feat: null, featCd: def.boss ? FEATS[def.boss.feat].first : 0, lord: null, life: Infinity,
    };
    this.place(e);
    this.enemies.push(e);
    this.emit({ type: 'spawn', enemy: e, revived });
    return e;
  }

  place(e: Enemy): void {
    const p = this.level.path.at(e.dist);
    e.dx = p.dx; e.dz = p.dz;
    e.x = p.x - p.dz * e.offset;
    e.z = p.z + p.dx * e.offset;
  }

  speedOf(e: Enemy): number {
    if (e.emerge > 0 || e.freezeT > 0 || e.stunT > 0 || e.castT > 0 || e.push > 0 || this.feats.rooted(e)) return 0;
    if (this.feats.charging(e)) return FEATS.charge.speed;
    return e.speed * (1 + this.has('wrath') * LOOT.wrath.speed - this.has('chains') * LOOT.chains.slow) * (1 - (e.slowT > 0 ? e.slow * e.def.slowEffect : 0));
  }

  /** Is there anything that keeps it from striking? */
  ableToFight(e: Enemy): boolean { return this.hittable(e) && e.freezeT <= 0 && e.stunT <= 0 && e.castT <= 0 && e.push <= 0 && !e.feat; }

  hittable(e: Enemy): boolean { return !e.dead && e.emerge <= 0; }

  private stepEnemy(e: Enemy, dt: number): void {
    if (e.emerge > 0) { e.emerge -= dt; return; }
    if (e.lord && (e.life -= dt) <= 0) { this.feats.fade(e); return; }
    if (e.burnT > 0) { e.burnT -= dt; this.damage(e, e.burnDps * dt, 'magic', e.burnBy, 0, true); if (e.dead) return; }
    if (e.poison.length) {
      for (const p of e.poison) { p.t -= dt; this.damage(e, p.dps * dt, 'magic', p.by, 0, true); if (e.dead) return; }
      e.poison = e.poison.filter((p) => p.t > 0);
    }
    e.slowT = Math.max(0, e.slowT - dt);
    e.firmT = Math.max(0, e.firmT - dt);
    e.dazeT = Math.max(0, e.dazeT - dt);
    e.brittleT = Math.max(0, e.brittleT - dt);
    e.bountyT = Math.max(0, e.bountyT - dt);
    if (e.push > 0) {
      const d = Math.min(e.push, RULES.knockbackSpeed * dt);
      e.dist = Math.max(0, e.dist - d);
      e.push -= d;
    } else e.dist = this.stopped(e, e.dist + this.speedOf(e) * dt);
    if (e.dead) return; // a lord in the flames of the barricade that he broke
    this.place(e);
    if (this.feats.charging(e)) this.feats.charge(e);
    if (e.castT > 0 && e.freezeT <= 0 && e.stunT <= 0) { e.castT -= dt; if (e.castT <= 0) this.finishCast(e); }
    e.freezeT = Math.max(0, e.freezeT - dt);
    e.stunT = Math.max(0, e.stunT - dt);
    const { raise, boss } = e.def;
    if (raise && e.castT <= 0) {
      e.castCd -= dt;
      if (e.castCd <= 0 && this.raisable(e).length) { e.castT = MAGE.castTime; e.castCd = raise.interval; this.emit({ type: 'cast', enemy: e, time: MAGE.castTime }); }
    }
    if (boss) { e.low = Math.min(e.low, e.hp / e.maxHp); this.feats.step(e, dt); }
    if (boss && e.castT <= 0 && !e.feat && e.phase < boss.phases.length && e.low <= boss.phases[e.phase]) { // also if he has recovered in the meantime
      e.phase++;
      e.castT = boss.castTime;
      this.emit({ type: 'cast', enemy: e, time: boss.castTime });
    }
    if (e.dist >= this.level.path.length) {
      e.dead = true;
      this.lives = Math.max(0, this.lives - e.def.leak);
      this.emit({ type: 'leak', enemy: e, lives: this.lives });
      if (boss) this.feats.vanish(e);
      if (this.lives === 0 && !this.rekindle()) this.finish(false);
    }
  }

  /** The ember that does not go out: once, and only for those who have found it. */
  private rekindle(): boolean {
    if (this.reborn || !this.has('phoenix')) return false;
    this.reborn = true;
    this.lives = LOOT.phoenix.lives;
    for (const e of this.enemies) if (this.hittable(e)) e.freezeT = Math.max(e.freezeT, LOOT.phoenix.freeze);
    this.emit({ type: 'phoenix', lives: this.lives });
    return true;
  }

  /** Where this enemy has to wait in front of the guard, three in a row; null: he does not stop him. */
  private waitAt(g: Guard, e: Enemy): number | null {
    if (g.t <= 0 || e.dist >= g.dist || e.def.kind === 'wraith' || e.def.boss || !e.speed) return null;
    return g.held.get(e) ?? (g.held.size < SKILLS.guard.holds ? g.dist - 1.1 - Math.floor(g.held.size / 3) * 0.9 : null);
  }

  /** How far along the road an enemy will be after this time, for shots that take a while to land. */
  private ahead(e: Enemy, time: number): number {
    const speed = this.speedOf(e);
    let to = e.dist + speed * time;
    for (const g of this.guards) {
      const wait = this.waitAt(g, e);
      if (wait !== null) to = Math.min(to, Math.max(e.dist, wait) + speed * Math.max(0, time - g.t));
    }
    to = this.walls.limit(e, this.squads.limit(e, to));
    return this.hero?.limit(e, to) ?? to;
  }

  /** How far an enemy gets that wants to go there. */
  private stopped(e: Enemy, to: number): number {
    for (const g of this.guards) {
      // a boss knocks him over in passing: one that is frozen or stunned does not
      if (e.def.boss && g.t > 0 && to > e.dist && e.dist < g.dist && to >= g.dist - 1.6) {
        g.t = 0;
        this.emit({ type: 'guard', guard: g, state: 'broken', enemy: e });
        if (this.feats.charging(e)) { this.feats.foil(e); return e.dist; } // but he runs his head against the shield
      }
      const wait = this.waitAt(g, e);
      if (wait === null || to < wait) continue;
      if (!g.held.has(e)) { g.held.set(e, wait); this.emit({ type: 'guard', guard: g, state: 'hold', enemy: e }); }
      to = Math.max(e.dist, wait);
    }
    to = this.walls.hold(e, this.squads.hold(e, to));
    return this.hero?.hold(e, to) ?? to;
  }

  private stepGuards(dt: number): void {
    for (const g of this.guards) {
      if (g.t > 0 && (g.t -= dt) <= 0) this.emit({ type: 'guard', guard: g, state: 'gone', enemy: null });
      for (const e of g.held.keys()) if (e.dead) g.held.delete(e);
    }
    this.guards = this.guards.filter((g) => g.t > 0);
  }

  private raisable(mage: Enemy): Corpse[] {
    const { range, count } = mage.def.raise!;
    return this.corpses.filter((c) => Math.hypot(c.x - mage.x, c.z - mage.z) <= range).slice(0, count);
  }

  /** As far as somebody can appear on the road: not behind a guard or a barricade. */
  barAhead(dist: number): number { return Math.min(...[...this.guards.filter((q) => q.t > 0), ...this.walls.all].filter((q) => q.dist > dist).map((q) => q.dist - 1.2)); }

  private finishCast(e: Enemy): void {
    const { raise, boss } = e.def;
    if (raise) {
      for (const c of this.raisable(e)) {
        this.corpses.splice(this.corpses.indexOf(c), 1);
        this.spawn(c.def, c.wave, c.dist, c.offset, 1.1, raise.hp, true);
      }
      return;
    }
    if (!boss) return;
    const bar = Math.max(e.dist, this.barAhead(e.dist));
    boss.summon.forEach((id, i) => {
      const at = Math.max(0, e.dist + (i % 2 ? 2.4 : -2.4) * (1 + Math.floor(i / 2) * 0.8));
      this.spawn(ENEMIES[id], e.wave, Math.min(at, bar, this.level.path.length - 8), (i % 3 - 1) * 0.9, 1.1);
    });
    const hit = this.towers.filter((t) => Math.hypot(t.x - e.x, t.z - e.z) <= boss.roarRange);
    for (const t of hit) { t.disabledT = Math.max(t.disabledT, boss.disableTime); t.beams = []; }
    this.emit({ type: 'roar', enemy: e, towers: hit });
  }

  damage(e: Enemy, amount: number, type: DamageType, tower: Tower | null, pierce = 0, silent = false): void {
    if (!this.hittable(e)) return;
    if (e.brittleT > 0) amount *= 1 + e.brittle;
    if (e.def.boss) amount *= 1 + this.has('headhunter') * LOOT.headhunter.damage;
    const acid = e.poison.reduce((a, p) => Math.max(a, p.acid), 0);
    let left = amount;
    let soaked = 0;
    const onShield = e.shield > 0;
    if (onShield) {
      const melt = acid > 0 ? 2 : 1;
      soaked = Math.min(e.shield, left * melt);
      e.shield -= soaked;
      left -= soaked / melt;
      if (e.shield <= 0) this.emit({ type: 'shieldBreak', enemy: e });
    }
    const mitigation = type === 'physical' ? Math.max(0, e.def.armor - acid) * (1 - pierce) : e.def.resist;
    const dealt = left * (1 - mitigation);
    if (tower) tower.dealt += soaked + Math.min(dealt, e.hp);
    e.hp -= dealt;
    if (e.feat && e.hp > 0) this.feats.wound(e, dealt);
    if (!silent) this.emit({ type: 'hit', enemy: e, amount: onShield ? amount : dealt, damage: type, shield: onShield });
    if (e.hp > 0) return;
    e.dead = true;
    const reward = e.lord ? 0 : e.revived ? 0 : Math.round(e.def.reward * (1 + (e.bountyT > 0 ? e.bounty : 0))) + this.has('gravedigger') * LOOT.gravedigger.gold;
    this.gold += reward;
    if (!e.lord) { this.kills++; if (tower) tower.kills++; }
    // the revived stay down, and so do casters and the poisoned
    if (!e.revived && !e.poison.length && !tower?.stats.banish && ['minion', 'rogue', 'warrior'].includes(e.def.kind)) this.corpses.push({ def: e.def, dist: e.dist, offset: e.offset, x: e.x, z: e.z, t: MAGE.corpseTime, wave: e.wave });
    this.emit({ type: 'death', enemy: e, tower, reward });
    if (e.def.boss) this.feats.vanish(e);
    this.hero?.witness(e);
    this.spreadPlague(e);
    if (this.has('rift') && !e.lord) for (const id of this.skills) this.waits[id] = Math.max(0, this.waits[id] - LOOT.rift.seconds);
    if (this.has('corpse')) this.blowUp(e, tower);
  }

  /** The fallen one takes those around it along; whoever falls of that blows up in turn. */
  private blowUp(from: Enemy, tower: Tower | null): void {
    const { share, radius } = LOOT.corpse;
    const near = this.around(from, radius);
    this.emit({ type: 'corpse', x: from.x, z: from.z, r: radius, to: near.map(({ x, z }) => ({ x, z })) });
    for (const e of near) this.damage(e, from.maxHp * share, 'magic', tower);
  }

  /** The poison of a fallen enemy jumps to those around it. */
  private spreadPlague(from: Enemy): void {
    const doses = from.poison.filter((p) => p.plague > 0);
    if (!doses.length) return;
    const r = Math.max(...doses.map((p) => p.plague));
    const near = this.enemies.filter((e) => this.hittable(e) && Math.hypot(e.x - from.x, e.z - from.z) <= r);
    for (const e of near) for (const p of doses.slice(0, 2)) this.addPoison(e, { ...p, t: Math.max(p.t, 4) }, doses.length);
    if (near.length) this.emit({ type: 'plague', x: from.x, z: from.z, r, to: near.map(({ x, z }) => ({ x, z })) });
  }

  /** At most max doses at a time: a new one then takes the place of the one with the least left to give. */
  private addPoison(e: Enemy, dose: Dose, max: number): void {
    if (e.poison.length < max) { e.poison.push(dose); return; }
    let least = 0;
    e.poison.forEach((p, i) => { if (p.dps * p.t < e.poison[least].dps * e.poison[least].t) least = i; });
    if (dose.dps * dose.t > e.poison[least].dps * e.poison[least].t) e.poison[least] = dose;
  }

  private inRange(t: Tower): Enemy[] {
    const { range, minRange = 0 } = t.stats;
    return this.enemies.filter((e) => {
      if (!this.hittable(e)) return false;
      const d = Math.hypot(e.x - t.x, e.z - t.z);
      return d <= range && d >= minRange;
    });
  }

  /** The enemies in the order this tower wants them. */
  private ranked(t: Tower, list: Enemy[]): Enemy[] {
    const mage = (e: Enemy) => (e.def.kind === 'mage' ? 1 : 0);
    return [...list].sort((a, b) => (t.targeting === 'strong' ? b.hp + b.shield - a.hp - a.shield : (t.targeting === 'mage' ? mage(b) - mage(a) : 0) || b.dist - a.dist));
  }

  private stepTower(t: Tower, dt: number): void {
    if (t.disabledT > 0) { t.disabledT = Math.max(0, t.disabledT - dt * (this.hero?.wakes(t) ?? 1)); return; }
    dt *= this.feats.paceOf(t);
    const s = t.stats;
    t.cooldown -= dt;
    if (s.frenzy) { t.idle += dt; if (t.idle > RULES.frenzyIdle) t.rage = 0; }
    if (s.attack === 'beam') { this.stepBeams(t, dt); return; }
    if (s.attack === 'melee') return; // the soldiers do it
    if (t.cooldown > 0) return;
    const candidates = this.inRange(t);
    if (!candidates.length) { t.cooldown = 0; return; }
    const targets = this.ranked(t, candidates);
    const target = targets[0];
    t.cooldown = s.cooldown / (1 + (s.frenzy ?? 0) * t.rage) / (1 + this.hasteOf(t));
    if (s.frenzy) { t.rage = Math.min(1, t.rage + 1 / RULES.frenzyShots); t.idle = 0; }
    t.shots++;
    if (this.has('twin') && t.shots % LOOT.twin.every === 0) t.cooldown = Math.min(t.cooldown, LOOT.twin.wait);
    t.aimX = target.x;
    t.aimZ = target.z;
    switch (s.attack) {
      case 'aura':
        for (const e of candidates) { this.damage(e, s.damage, s.type, t); this.applyEffects(e, s, t); }
        this.emit({ type: 'aura', tower: t, hits: candidates.length });
        break;
      case 'chain': this.chain(t, target); break;
      case 'smite': this.smite(t, target); break;
      case 'line': this.throwLine(t, target); break;
      case 'lob': for (let i = 0; i < (s.volley ?? 1); i++) this.lob(t, target, i); break;
      case 'shot': {
        const aim = s.cone ? targets.filter((e) => this.within(t, target, e, s.cone!)) : targets;
        for (let i = 0; i < (s.volley ?? 1); i++) this.shoot(t, aim[i % aim.length], i);
        break;
      }
    }
  }

  private launch(t: Tower, o: Partial<Projectile> & { tx: number; tz: number; duration: number }): void {
    const projectile: Projectile = { id: this.nextId++, kind: t.stats.shot!, tower: t, stats: t.stats, target: null, freeze: false, slot: 0, x0: t.x, z0: t.z, x: t.x, z: t.z, t: 0, struck: null, back: false, ...o };
    this.projectiles.push(projectile);
    this.emit({ type: 'shoot', tower: t, projectile });
  }

  /** Seen from the tower, is this enemy no more than so many degrees away from the one it aims at? */
  private within(t: Tower, aim: Enemy, e: Enemy, degrees: number): boolean {
    const [ax, az, bx, bz] = [aim.x - t.x, aim.z - t.z, e.x - t.x, e.z - t.z];
    return Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)) <= (degrees * Math.PI) / 180;
  }

  private shoot(t: Tower, target: Enemy, slot: number): void {
    const s = t.stats;
    const d = Math.hypot(target.x - t.x, target.z - t.z);
    this.launch(t, { target, slot, freeze: !!s.freezeEvery && t.shots % s.freezeEvery === 0, tx: target.x, tz: target.z, duration: Math.max(0.05, d / s.speed!) });
  }

  private lob(t: Tower, target: Enemy, slot: number): void {
    const { volley = 1, spread = 0 } = t.stats;
    const duration = 0.75 + Math.hypot(target.x - t.x, target.z - t.z) * 0.045;
    const p = this.level.path.at(Math.max(0, this.ahead(target, duration) + (slot - (volley - 1) / 2) * spread));
    this.launch(t, { slot, tx: p.x - p.dz * target.offset, tz: p.z + p.dx * target.offset, duration });
  }

  private throwLine(t: Tower, target: Enemy): void {
    const { range, speed, returns } = t.stats;
    const d = Math.hypot(target.x - t.x, target.z - t.z) || 1;
    this.launch(t, { tx: t.x + ((target.x - t.x) / d) * range, tz: t.z + ((target.z - t.z) / d) * range, duration: (range / speed!) * (returns ? 2 : 1), struck: new Set() });
  }

  private chain(t: Tower, first: Enemy): void {
    const s = t.stats;
    const points = [{ x: first.x, z: first.z, id: first.id }];
    const struck = new Set([first]);
    let current = first;
    let amount = s.damage;
    let jumps = s.chain!;
    /** the first one that was chilled: the lightning goes further because of it */
    let through: Enemy | null = null;
    const conduct = (e: Enemy) => { if (!through && this.chilled(e)) { through = e; jumps += Math.ceil(COMBOS.conduct.jumps * this.echo); } };
    conduct(first);
    this.zap(first, amount, t);
    while (struck.size < jumps) {
      const next = this.enemies.filter((e) => this.hittable(e) && !struck.has(e) && Math.hypot(e.x - current.x, e.z - current.z) <= 4.2)
        .sort((a, b) => Math.hypot(a.x - current.x, a.z - current.z) - Math.hypot(b.x - current.x, b.z - current.z))[0];
      if (!next) break;
      if (through && struck.size === s.chain) this.combo('conduct', through);
      amount *= s.chainFalloff!;
      struck.add(next);
      points.push({ x: next.x, z: next.z, id: next.id });
      conduct(next);
      this.zap(next, amount, t);
      current = next;
    }
    this.emit({ type: 'chain', tower: t, points });
  }

  private zap(e: Enemy, amount: number, t: Tower): void {
    this.damage(e, amount, t.stats.type, t);
    if (!e.dead) this.applyEffects(e, t.stats, t);
  }

  private smite(t: Tower, first: Enemy): void {
    const s = t.stats;
    const near = this.around(first, s.splash!);
    // lightning from above does not jump by itself: from a chilled enemy, the nearest one with somebody else in reach, it goes on to the next ones
    let more: Enemy[] = [];
    for (const e of near) {
      if (!this.chilled(e)) continue;
      more = this.around(e, 4.2).filter((q) => !near.includes(q)).slice(0, Math.ceil(COMBOS.conduct.jumps * this.echo));
      if (!more.length) continue;
      this.combo('conduct', e, 0, more);
      break;
    }
    for (const e of [...near, ...more]) this.damage(e, e === first ? s.damage : s.damage * 0.4, s.type, t);
    this.emit({ type: 'smite', tower: t, x: first.x, z: first.z, r: s.splash! });
  }

  /** How much stronger a beam has become after this long on the same target. */
  static heat(s: TowerStats, t: number): number { return 1 + ((s.rampMax ?? 1) - 1) * Math.min(1, t / (s.rampTime ?? 1)); }

  private stepBeams(t: Tower, dt: number): void {
    const s = t.stats;
    const candidates = this.inRange(t);
    t.beams = t.beams.filter((b) => candidates.includes(b.enemy));
    if (t.beams.length < (s.beams ?? 1)) {
      for (const enemy of this.ranked(t, candidates)) {
        if (t.beams.length >= (s.beams ?? 1)) break;
        if (!t.beams.some((b) => b.enemy === enemy)) t.beams.push({ enemy, t: 0 });
      }
    }
    if (!t.beams.length) { t.cooldown = Math.max(0, t.cooldown); return; }
    for (const b of t.beams) {
      const burning = b.enemy.burnT > 0;
      b.t += dt * (burning ? 1 + (COMBOS.radiance.speed - 1) * this.echo : 1);
      if (burning && b.t < s.rampTime!) this.combo('radiance', b.enemy);
    }
    t.aimX = t.beams[0].enemy.x;
    t.aimZ = t.beams[0].enemy.z;
    if (t.cooldown > 0) return;
    t.cooldown += s.cooldown / (1 + this.hasteOf(t));
    t.shots++;
    for (const b of t.beams) this.damage(b.enemy, s.damage * s.cooldown * Game.heat(s, b.t), s.type, t, 0, true);
    this.emit({ type: 'beam', tower: t });
  }

  private stepProjectile(p: Projectile, dt: number): void {
    p.t += dt;
    if (p.target && !p.target.dead) { p.tx = p.target.x; p.tz = p.target.z; }
    const k = Math.min(1, p.t / p.duration);
    p.x = p.x0 + (p.tx - p.x0) * k;
    p.z = p.z0 + (p.tz - p.z0) * k;
    if (k < 1) return;
    const s = p.stats;
    if (s.type === 'physical' && ['cannon', 'catapult'].includes(p.tower.kind)) this.shatter(p);
    if (s.splash) {
      for (const e of this.enemies) {
        if (!this.hittable(e)) continue;
        const d = Math.hypot(e.x - p.tx, e.z - p.tz);
        if (d > s.splash + e.def.radius * 0.5) continue;
        this.damage(e, s.damage * (1 - 0.4 * Math.min(1, d / s.splash)) * this.opening(e, p.tower), s.type, p.tower, s.pierce);
        if (!e.dead) { this.applyEffects(e, s, p.tower); if (p.freeze) e.freezeT = Math.max(e.freezeT, s.freezeTime! * (0.35 + 0.65 * e.def.slowEffect)); }
      }
      if (p.freeze) this.emit({ type: 'freeze', x: p.tx, z: p.tz, r: s.splash });
    } else if (p.target && !p.target.dead) {
      this.mark(p.target, s); // first, so that it also counts when this very shot kills
      this.damage(p.target, s.damage * this.opening(p.target, p.tower), s.type, p.tower, s.pierce);
      if (!p.target.dead) this.applyEffects(p.target, s, p.tower);
    }
    if (s.zoneTime) {
      const zone: Zone = { id: this.nextId++, x: p.tx, z: p.tz, r: s.splash! * 0.85, dps: s.burnDps ?? 0, t: s.zoneTime, total: s.zoneTime, tower: p.tower, poison: s.poisonDps ? s : null, doseT: RULES.zoneDose };
      this.zones.push(zone);
      this.emit({ type: 'zone', zone });
    }
    this.emit({ type: 'impact', projectile: p, x: p.tx, z: p.tz });
  }

  /** Something that cuts through everybody between the tower and the edge of its range, and maybe comes back. */
  private stepLine(p: Projectile, dt: number): void {
    const s = p.stats;
    const { x: ax, z: az } = p;
    p.t += dt;
    const k = Math.min(1, p.t / p.duration) * (s.returns ? 2 : 1);
    if (k > 1 && !p.back) { p.back = true; p.struck!.clear(); }
    const at = p.back ? 2 - k : k;
    p.x = p.x0 + (p.tx - p.x0) * at;
    p.z = p.z0 + (p.tz - p.z0) * at;
    const vx = p.x - ax;
    const vz = p.z - az;
    for (const e of this.enemies) {
      if (!this.hittable(e) || p.struck!.has(e)) continue;
      const u = Math.min(1, Math.max(0, ((e.x - ax) * vx + (e.z - az) * vz) / (vx * vx + vz * vz || 1)));
      if (Math.hypot(e.x - ax - vx * u, e.z - az - vz * u) > s.width! + e.def.radius * 0.5) continue;
      p.struck!.add(e);
      if (e.poison.length) this.scatter(e);
      this.damage(e, s.damage, s.type, p.tower, s.pierce);
      if (!e.dead) this.applyEffects(e, s, p.tower);
      this.emit({ type: 'strike', projectile: p, enemy: e });
    }
  }

  private sacredFire(x: number, z: number, damage: number): void {
    const s = SKILLS.fire;
    let hits = 0;
    for (const e of this.enemies) {
      const d = Math.hypot(e.x - x, e.z - z);
      if (!this.hittable(e) || d > s.radius + e.def.radius * 0.5) continue;
      hits++;
      this.damage(e, damage * (1 - 0.3 * Math.min(1, d / s.radius)), 'magic', null);
      if (!e.dead) this.applyEffects(e, { stun: s.stun * this.blessing, burnDps: s.burnDps * this.blessing, burnTime: s.burnTime * this.blessing }, null);
    }
    this.emit({ type: 'skillHit', x, z, r: s.radius, hits });
  }

  applyEffects(e: Enemy, s: Pick<TowerStats, 'slow' | 'slowTime' | 'burnDps' | 'burnTime' | 'stun' | 'knockback' | 'poisonDps' | 'poisonTime' | 'poisonStacks' | 'plague' | 'acid' | 'brittle' | 'brittleTime' | 'bounty' | 'bountyTime'>, tower: Tower | null, fair = !!tower): void {
    // a weaker effect must not prolong a stronger one: it waits until that has run out
    if (s.slow && e.def.slowEffect > 0 && (s.slow >= e.slow || e.slowT <= 0)) { e.slowT = Math.max(s.slow === e.slow ? e.slowT : 0, s.slowTime!); e.slow = s.slow; }
    if (s.burnDps && (s.burnDps >= e.burnDps || e.burnT <= 0)) { e.burnDps = s.burnDps; e.burnT = s.burnTime!; e.burnBy = tower; }
    // several towers and a hero together must not hold somebody forever, but a short stun does not keep out a longer one; the player's own fire always works
    if (s.stun && (!fair || e.dazeT <= 0 || s.stun > e.daze)) {
      e.daze = s.stun;
      e.stunT = Math.max(e.stunT, s.stun * (0.35 + 0.65 * e.def.slowEffect));
      e.dazeT = e.stunT + RULES.stunPause;
    }
    if (s.brittle && (s.brittle >= e.brittle || e.brittleT <= 0)) { e.brittle = s.brittle; e.brittleT = s.brittleTime!; }
    this.mark(e, s);
    if (s.knockback && e.firmT <= 0 && !this.feats.charging(e)) { e.push = s.knockback * e.def.push; e.firmT = RULES.knockbackPause; }
    if (s.poisonDps) this.addPoison(e, { dps: s.poisonDps, t: s.poisonTime!, by: tower, plague: s.plague ?? 0, acid: s.acid ?? 0 }, s.poisonStacks!);
    if (!e.dead && e.burnT > 0 && e.poison.length && (s.burnDps || s.poisonDps) && this.combo('burst', e)) this.damage(e, e.poison.reduce((a, p) => a + p.dps * p.t, 0) * COMBOS.burst.share * this.echo, 'magic', tower);
  }

  // ---- combos ------------------------------------------------------------
  /** Reports a combo, unless the same one has just happened to this enemy. */
  private combo(id: ComboId, e: Enemy, r = 0, to: Enemy[] = []): boolean {
    if ((e.rest[id] ?? 0) > this.time) return false;
    e.rest[id] = this.time + COMBOS[id].pause;
    this.emit({ type: 'combo', id, enemy: e, r, to: to.map(({ x, z }) => ({ x, z })) });
    return true;
  }

  private chilled(e: Enemy): boolean { return e.freezeT > 0 || (e.slowT > 0 && e.def.slowEffect > 0); }

  /** Everybody within r of this enemy, itself included, the nearest first. */
  private around(e: Enemy, r: number): Enemy[] {
    const d = (q: Enemy) => Math.hypot(q.x - e.x, q.z - e.z);
    return this.enemies.filter((q) => this.hittable(q) && d(q) <= r).sort((a, b) => d(a) - d(b));
  }

  /** One burst for each shot, however many are frozen: the one next to where it lands. Grapeshot counts as one shot, stones that fall apart from each other do not. */
  private shatter(p: Projectile): void {
    const s = p.stats;
    const d = (e: Enemy) => Math.hypot(e.x - p.tx, e.z - p.tz);
    const frozen = this.enemies.filter((e) => this.hittable(e) && e.freezeT > 0 && (e.rest.shatter ?? 0) <= this.time && d(e) <= (s.splash ?? 0) + e.def.radius * 0.5).sort((a, b) => d(a) - d(b));
    if (!frozen.length) return;
    const { share, radius, pause } = COMBOS.shatter;
    const damage = s.damage * (s.spread ? 1 : s.volley ?? 1) * share * this.echo;
    this.combo('shatter', frozen[0], radius);
    for (const e of this.around(frozen[0], radius)) {
      if (e.freezeT > 0) e.rest.shatter = this.time + pause;
      this.damage(e, damage, 'magic', p.tower);
    }
  }

  /** How much harder bolts and bullets strike this enemy: those who are stunned leave themselves open. */
  private opening(e: Enemy, t: Tower): number {
    if (e.stunT <= 0 || (t.kind !== 'ballista' && t.kind !== 'musket')) return 1;
    this.combo('weakpoint', e);
    return 1 + COMBOS.weakpoint.bonus * this.echo;
  }

  /** An axe carries the strongest poison on to the neighbours, once: what it brought there stays there. */
  private scatter(from: Enemy): void {
    const { radius, targets, doses } = COMBOS.scatter;
    const best = from.poison.filter((p) => !p.carried).sort((a, b) => b.dps * b.t - a.dps * a.t).slice(0, doses);
    if (!best.length) return;
    const near = this.around(from, radius).filter((e) => e !== from).slice(0, Math.ceil(targets * this.echo));
    if (!near.length || !this.combo('scatter', from, radius, near)) return;
    for (const e of near) for (const p of best) this.addPoison(e, { ...p, carried: true }, 4);
  }

  /** The golden mark: whoever bears it pays more. */
  private mark(e: Enemy, s: Pick<TowerStats, 'bounty' | 'bountyTime'>): void {
    if (s.bounty && (s.bounty >= e.bounty || e.bountyT <= 0)) { e.bounty = s.bounty; e.bountyT = s.bountyTime!; }
  }

  private stepWaves(dt: number): void {
    for (let w = this.firstOpen; w < this.wave; w++) {
      if (this.cleared.has(w) || this.queue.some((q) => q.wave === w) || this.enemies.some((e) => e.wave === w)) continue;
      this.cleared.add(w);
      const { bonus } = waveOf(this.level, w, this.mode)!;
      this.gold += bonus;
      this.emit({ type: 'waveCleared', index: w, bonus });
      if ((w + 1) % SPOILS.every[this.mode] === 0 && w + 1 < this.totalWaves) this.owed++;
    }
    while (this.cleared.has(this.firstOpen)) this.firstOpen++;
    const quiet = !this.queue.length && !this.enemies.length;
    if (quiet && this.wave >= this.totalWaves) { this.finish(true); return; }
    this.lay();
    if (!quiet || this.offer) return;
    if (this.countdown === null) this.countdown = RULES.prepTime;
    this.countdown -= dt;
    if (this.countdown <= 0) this.startWave();
  }

  private finish(won: boolean): void {
    if (this.over) return;
    this.phase = won ? 'won' : 'lost';
    this.emit({ type: 'end', won });
  }
}
