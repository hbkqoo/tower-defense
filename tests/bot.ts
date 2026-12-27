import { BRANCHES, SKILLS, SQUAD, TOWERS, WALL, WALLS, TOWER_KINDS, type Branch, type Difficulty, type Mode, type SkillPair, type TowerKind } from '../src/sim/config';
import { Game } from '../src/sim/game';
import type { HeroId } from '../src/sim/heroes';
import { lootDef, type LootId } from '../src/sim/loot';
import { LEVELS, type Level, type LevelId } from '../src/sim/levels';

/** Carried out in order as soon as each step is affordable. */
export type Step = { pad: number; build: TowerKind; rally?: { x: number; z: number } } | { pad: number; branch: Branch };
export interface Plan { name: string; steps: Step[] }
export interface Play { level?: LevelId; difficulty?: Difficulty; mode?: Mode; seed?: number; early?: boolean; skill?: boolean; skills?: SkillPair; hero?: HeroId; loot?: (g: Game) => LootId; maxWaves?: number; /** puts up barricades and takes them along this path */ walls?: Branch; /** how much of what is spent may go into them */ share?: number }
export interface Report {
  won: boolean; lives: number; wave: number; livesByWave: number[]; time: number; goldLeft: number; stepsDone: number;
  /** damage dealt per tower type and per gold spent on it */
  dealt: Record<string, number>; spent: Record<string, number>; mostEnemies: number; game: Game;
}

export function playPlan(plan: Plan, o: Play = {}): Report {
  const g = new Game({ level: o.level, difficulty: o.difficulty, mode: o.mode, seed: o.seed ?? 1, skills: o.skills, hero: o.hero });
  let i = 0;
  let mostEnemies = 0;
  const livesByWave: number[] = [];
  const act = () => {
    for (; i < plan.steps.length; i++) {
      const s = plan.steps[i];
      if ('build' in s ? !g.build(s.pad, s.build) : !g.upgrade(g.towerAt(s.pad)!, s.branch)) return;
      if ('rally' in s && s.rally) g.rally(g.towerAt(s.pad)!, s.rally.x, s.rally.z);
    }
  };
  act();
  g.callWave();
  for (let t = 0; t < 60 * 60 * 60 && g.phase === 'playing' && g.wave <= (o.maxWaves ?? Infinity); t++) {
    g.advance(1 / 60 + 1e-9);
    if (g.offer) g.take((o.loot ?? rarest)(g));
    if (t % 15 === 0) {
      act();
      if (o.early && g.canCallWave && g.countdown !== null) g.callWave();
      if (o.skill) castWell(g);
      if (o.walls && (o.share === Infinity || spentOn(g) < (o.share ?? 0.08) * g.towers.reduce((n, t) => n + t.spent, 0))) fence(g, o.walls, i >= plan.steps.length ? 3 : i >= 9 ? 2 : i >= 3 ? 1 : 0);
      if (g.hero) lead(g);
    }
    mostEnemies = Math.max(mostEnemies, g.enemies.length);
    for (const e of g.takeEvents()) if (e.type === 'waveCleared') livesByWave[e.index] = g.lives;
  }
  const dealt: Record<string, number> = {};
  const spent: Record<string, number> = {};
  for (const t of g.towers) { const k = t.kind + (t.branch ? `/${t.branch}` : ''); dealt[k] = (dealt[k] ?? 0) + t.dealt; spent[k] = (spent[k] ?? 0) + t.spent; }
  return { won: g.phase === 'won', lives: g.lives, wave: g.wave, livesByWave, time: g.time, goldLeft: g.gold, stepsDone: i, dealt, spent, mostEnemies, game: g };
}

/** What has gone into barricades so far, also into those that are broken by now. */
function spentOn(g: Game): number { return walled.get(g) ?? 0; }
const walled = new WeakMap<Game, number>();

/** Barricades where most towers can shoot at those who wait before them. want: how many of them; the better the towers, the more of them, and the better they are. */
function fence(g: Game, branch: Branch, want: number): void {
  const before = g.gold;
  put(g, branch, want);
  walled.set(g, spentOn(g) + before - g.gold);
}
function put(g: Game, branch: Branch, want: number): void {
  const { path } = g.level, { walls } = g;
  for (const w of [...walls.all]) {
    if (walls.canRepair(w) && w.hp < w.stats.hp * 0.6) g.repairWall(w);
    if (w.level < want + 1) g.upgradeWall(w, branch);
  }
  if (walls.all.length >= Math.min(want, WALL.max) || walls.left <= 0 || g.gold < WALLS.base.cost) return;
  let best = -1, at: { x: number; z: number } | null = null;
  for (let d = 8; d < path.length * 0.85; d += 1) {
    if (walls.all.some((w) => Math.abs(w.dist - d) < WALL.gap + 1)) continue;
    const p = path.at(d - 1.5);
    const n = g.towers.reduce((sum, t) => sum + (Math.hypot(t.x - p.x, t.z - p.z) < t.stats.range ? t.level : 0), 0);
    if (n > best) { best = n; at = path.at(d); }
  }
  if (at) g.buildWall(at.x, at.z);
}

/** Where a player would put the hero: on the road between the towers, not too close to the altar. And the great blow goes where many are. */
function lead(g: Game): void {
  const h = g.hero!;
  const { path } = g.level;
  let best = -1, at = h.goal;
  for (let d = 8; d < path.length * 0.8; d += 1.5) {
    const p = path.at(d);
    const n = g.towers.reduce((sum, t) => sum + (Math.hypot(t.x - p.x, t.z - p.z) < Math.min(7, t.stats.range) ? t.level : 0), 0) - d / path.length;
    if (n > best) { best = n; at = d; }
  }
  if (Math.abs(at - h.goal) > 4) { const p = path.at(at); g.sendHero(p.x, p.z); }
  if (!h.canUlt) return;
  const { reach, targets } = h.def.ult;
  const near = g.enemies.filter((e) => g.hittable(e) && Math.hypot(e.x - h.x, e.z - h.z) < (targets ? reach * 0.8 : 7));
  if (near.length >= 5 || near.some((e) => e.def.boss)) g.useUlt();
}

/** Most players take whatever is rarest, and of those the one that helps more towers. */
const RANK = { common: 0, rare: 1, legend: 2 };
export const rarest = (g: Game): LootId => [...g.offer!].sort((a, b) => RANK[lootDef(b).rarity] - RANK[lootDef(a).rarity] || g.helped(b).length - g.helped(a).length)[0];

/** What a player would do with the skills: the fire goes into the thickest crowd or on the boss, the others are for when it gets crowded. */
function castWell(g: Game): void {
  const out = g.enemies.filter((e) => e.emerge <= 0);
  if (g.canUse('fire')) {
    let best = 0;
    let at = { x: 0, z: 0 };
    for (const e of out) {
      const n = out.filter((q) => Math.hypot(q.x - e.x, q.z - e.z) < SKILLS.fire.radius).length + (e.def.boss ? 4 : 0);
      if (n > best) { best = n; at = g.level.path.at(e.dist + g.speedOf(e) * SKILLS.fire.delay); }
    }
    if (best >= 5) g.useSkill('fire', at.x, at.z);
  }
  const { length } = g.level.path;
  const near = out.filter((e) => e.dist > length * 0.35).length;
  if (g.canUse('ice') && (near >= 7 || out.some((e) => e.dist > length * 0.85))) g.useSkill('ice');
  if (g.canUse('drum') && (near >= 7 || out.some((e) => e.def.boss && e.dist > length * 0.3))) g.useSkill('drum');
  if (g.canUse('guard')) { // in front of the leaders of a crowd, while they are still well before the altar
    const lead = out.filter((e) => e.def.kind !== 'wraith' && !e.def.boss && e.dist > length * 0.3 && e.dist < length - 6).sort((a, b) => b.dist - a.dist)[0];
    if (lead && out.filter((e) => e.dist <= lead.dist && e.dist > lead.dist - 12).length >= 5) { const p = g.level.path.at(lead.dist + 2); g.useSkill('guard', p.x, p.z); }
  }
}

/** "ballista:b" = this tower, on this path. */
export type Member = `${TowerKind}:${Branch}`;
const parse = (m: Member) => { const [kind, branch] = m.split(':') as [TowerKind, Branch]; return { kind, branch }; };

/** How much of the road a tower of this range would see from here. */
export function coverage(level: Level, pad: number, range: number, minRange = 0): number {
  let n = 0;
  for (let d = 0; d < level.path.length; d += 0.5) {
    const p = level.path.at(d);
    const r = Math.hypot(p.x - level.pads[pad].x, p.z - level.pads[pad].z);
    if (r <= range && r >= minRange) n += 0.5;
  }
  return n;
}

/** What a thoughtful player does with a team: the best free place for each tower, and early upgrades. */
export function teamPlan(name: string, team: Member[], levelId: LevelId): Plan {
  const level = LEVELS[levelId];
  const free = new Set(level.pads.keys());
  const place: { pad: number; kind: TowerKind; branch: Branch; rally?: { x: number; z: number } }[] = [];
  const members = team.slice(0, level.pads.length).map(parse);
  members.forEach(({ kind, branch }, i) => {
    if (kind === 'barracks') return;
    const s = TOWERS[kind].paths[branch][1];
    const pad = [...free].sort((a, b) => coverage(level, b, s.range, s.minRange) - coverage(level, a, s.range, s.minRange) || a - b)[0];
    free.delete(pad);
    place[i] = { pad, kind, branch };
  });
  // the soldiers stop the enemies where most of the others can shoot at them, each squad somewhere else
  const shooters = place.filter(Boolean).map((m) => ({ ...level.pads[m.pad], range: TOWERS[m.kind].base.range }));
  const taken: number[] = [];
  members.forEach(({ kind, branch }, i) => {
    if (kind !== 'barracks') return;
    let best = -Infinity;
    for (const pad of free) for (let d = SQUAD.from; d <= level.path.length - SQUAD.before; d += 1) {
      const { x, z } = level.path.at(d);
      if (Math.hypot(x - level.pads[pad].x, z - level.pads[pad].z) > TOWERS.barracks.base.range) continue;
      const score = shooters.filter((t) => Math.hypot(t.x - x, t.z - z) <= t.range).length - (taken.some((o) => Math.abs(o - d) < 5) ? 100 : 0);
      if (score > best) { best = score; place[i] = { pad, kind, branch, rally: { x, z } }; taken[i] = d; }
    }
    free.delete(place[i].pad);
  });
  const steps: Step[] = [];
  const b = (i: number) => { if (place[i]) steps.push({ pad: place[i].pad, build: place[i].kind, ...(place[i].rally && { rally: place[i].rally }) }); };
  const u = (i: number) => { if (place[i]) steps.push({ pad: place[i].pad, branch: place[i].branch }); };
  b(0); b(1); b(2); u(0); b(3); u(1); u(2); u(0); u(3); b(4); u(2); u(4); u(1); u(3); u(4);
  for (let i = 5; i < place.length; i++) { b(i); u(i); u(i); }
  return { name, steps };
}

/** Two teams per map that also win on the hard difficulty; between them they use every path of every tower. */
export const TEAMS: Record<LevelId, Record<string, Member[]>> = {
  1: {
    first: ['arcane:c', 'barracks:b', 'ballista:c', 'storm:b', 'storm:a', 'axe:b', 'arcane:a', 'barracks:c', 'musket:a', 'holy:c'],
    second: ['axe:c', 'musket:b', 'poison:c', 'barracks:b', 'holy:b', 'catapult:b', 'storm:c', 'cannon:b', 'frost:b', 'musket:c'],
  },
  2: {
    first: ['musket:a', 'storm:a', 'axe:c', 'poison:a', 'poison:c', 'frost:b', 'storm:b', 'barracks:a', 'barracks:c', 'cannon:c'],
    second: ['arcane:a', 'catapult:b', 'axe:b', 'poison:c', 'storm:c', 'musket:c', 'arcane:c', 'ballista:c', 'cannon:b', 'ballista:b'],
  },
  3: {
    first: ['frost:b', 'poison:b', 'catapult:b', 'holy:b', 'frost:a', 'poison:a', 'cannon:a', 'catapult:a', 'axe:c', 'axe:a'],
    second: ['musket:c', 'poison:c', 'barracks:c', 'barracks:a', 'frost:c', 'ballista:b', 'storm:c', 'holy:a', 'axe:b', 'frost:a'],
  },
  4: {
    first: ['frost:a', 'cannon:b', 'musket:c', 'ballista:c', 'axe:b', 'frost:b', 'poison:c', 'poison:b', 'holy:b', 'musket:b'],
    second: ['barracks:a', 'storm:c', 'arcane:c', 'holy:c', 'poison:b', 'axe:c', 'barracks:b', 'holy:a', 'poison:a', 'catapult:c'],
  },
  5: {
    first: ['poison:b', 'cannon:a', 'axe:a', 'catapult:c', 'ballista:a', 'catapult:b', 'arcane:b', 'barracks:b', 'axe:c', 'ballista:b'],
    second: ['frost:b', 'poison:c', 'holy:a', 'holy:b', 'storm:a', 'frost:c', 'arcane:a', 'catapult:a', 'storm:b', 'cannon:b'],
  },
};

/** The same tower everywhere. */
export const monoPlan = (kind: TowerKind, level: LevelId): Plan =>
  teamPlan(`only ${kind}`, Array.from({ length: 12 }, (_, i) => `${kind}:${BRANCHES[(i + 1) % 3]}` as Member), level);

const lottery = (seed: number) => { let s = (seed * 7919 + 17) >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

/** A careless player: random pads, random towers, upgrades with the given probability. */
export function randomPlan(seed: number, upgradeChance: number, levelId: LevelId = 1, kinds: readonly TowerKind[] = TOWER_KINDS): Plan {
  const r = lottery(seed);
  const all = [...LEVELS[levelId].pads.keys()];
  const level = new Map<number, number>();
  const path = new Map<number, Branch>();
  const steps: Step[] = [];
  for (let i = 0; i < 40; i++) {
    const up = [...level].filter(([, l]) => l < 3);
    const free = all.filter((p) => !level.has(p));
    if (up.length && (r() < upgradeChance || !free.length)) {
      const [pad, l] = up[Math.floor(r() * up.length)];
      level.set(pad, l + 1);
      if (l === 1) path.set(pad, BRANCHES[Math.floor(r() * 3)]);
      steps.push({ pad, branch: path.get(pad)! });
    } else if (free.length) {
      const pad = free[Math.floor(r() * free.length)];
      level.set(pad, 1);
      steps.push({ pad, build: kinds[Math.floor(r() * kinds.length)] });
    }
  }
  return { name: `random ${seed}`, steps };
}

/** A sensible player with a random taste: good places and upgrades, but any eight towers. */
export function randomTeam(seed: number, size = 8): Member[] {
  const r = lottery(seed);
  return Array.from({ length: size }, () => `${TOWER_KINDS[Math.floor(r() * TOWER_KINDS.length)]}:${BRANCHES[Math.floor(r() * 3)]}` as Member);
}
