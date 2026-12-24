import { SKILL, TOWERS, TOWER_KINDS, type Branch, type Difficulty, type Mode, type TowerKind } from '../src/sim/config';
import { Game } from '../src/sim/game';
import { LEVELS, type Level, type LevelId } from '../src/sim/levels';

/** Carried out in order as soon as each step is affordable. */
export type Step = { pad: number; build: TowerKind } | { pad: number; branch: Branch | null };
export interface Plan { name: string; steps: Step[] }
export interface Play { level?: LevelId; difficulty?: Difficulty; mode?: Mode; seed?: number; early?: boolean; skill?: boolean; maxWaves?: number }
export interface Report {
  won: boolean; lives: number; wave: number; livesByWave: number[]; time: number; goldLeft: number; stepsDone: number;
  /** damage dealt per tower type and per gold spent on it */
  dealt: Record<string, number>; spent: Record<string, number>; mostEnemies: number; game: Game;
}

export function playPlan(plan: Plan, o: Play = {}): Report {
  const g = new Game({ level: o.level, difficulty: o.difficulty, mode: o.mode, seed: o.seed ?? 1 });
  let i = 0;
  let mostEnemies = 0;
  const livesByWave: number[] = [];
  const act = () => {
    for (; i < plan.steps.length; i++) {
      const s = plan.steps[i];
      if ('build' in s ? !g.build(s.pad, s.build) : !g.upgrade(g.towerAt(s.pad)!, s.branch)) return;
    }
  };
  act();
  g.callWave();
  for (let t = 0; t < 60 * 60 * 60 && g.phase === 'playing' && g.wave <= (o.maxWaves ?? Infinity); t++) {
    g.advance(1 / 60 + 1e-9);
    if (t % 15 === 0) {
      act();
      if (o.early && g.canCallWave && g.countdown !== null) g.callWave();
      if (o.skill && g.canUseSkill) castWell(g);
    }
    mostEnemies = Math.max(mostEnemies, g.enemies.length);
    for (const e of g.takeEvents()) if (e.type === 'waveCleared') livesByWave[e.index] = g.lives;
  }
  const dealt: Record<string, number> = {};
  const spent: Record<string, number> = {};
  for (const t of g.towers) { const k = t.kind + (t.branch ? `/${t.branch}` : ''); dealt[k] = (dealt[k] ?? 0) + t.dealt; spent[k] = (spent[k] ?? 0) + t.spent; }
  return { won: g.phase === 'won', lives: g.lives, wave: g.wave, livesByWave, time: g.time, goldLeft: g.gold, stepsDone: i, dealt, spent, mostEnemies, game: g };
}

/** Where a player would throw the fire: into the thickest crowd, or on the boss. */
function castWell(g: Game): void {
  let best = 0;
  let at = { x: 0, z: 0 };
  for (const e of g.enemies) {
    if (e.emerge > 0) continue;
    const p = g.level.path.at(e.dist + g.speedOf(e) * SKILL.delay);
    const n = g.enemies.filter((q) => q.emerge <= 0 && Math.hypot(q.x - e.x, q.z - e.z) < SKILL.radius).length + (e.def.boss ? 4 : 0);
    if (n > best) { best = n; at = p; }
  }
  if (best >= 5) g.useSkill(at.x, at.z);
}

/** "ballista:b" = this tower, and the branch it ends up with. */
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
  const place = team.slice(0, level.pads.length).map((m) => {
    const { kind, branch } = parse(m);
    const s = TOWERS[kind].branches[branch];
    const pad = [...free].sort((a, b) => coverage(level, b, s.range, s.minRange) - coverage(level, a, s.range, s.minRange) || a - b)[0];
    free.delete(pad);
    return { pad, kind, branch };
  });
  const steps: Step[] = [];
  const b = (i: number) => { if (place[i]) steps.push({ pad: place[i].pad, build: place[i].kind }); };
  const u = (i: number) => { if (place[i]) steps.push({ pad: place[i].pad, branch: null }); };
  const x = (i: number) => { if (place[i]) steps.push({ pad: place[i].pad, branch: place[i].branch }); };
  b(0); b(1); b(2); u(0); b(3); u(1); u(2); x(0); u(3); b(4); x(2); u(4); x(1); x(3); x(4);
  for (let i = 5; i < place.length; i++) { b(i); u(i); x(i); }
  return { name, steps };
}

/** Two teams per map that also win on the hard difficulty; between them they use every tower. */
export const TEAMS: Record<LevelId, Record<string, Member[]>> = {
  1: {
    first: ['catapult:b', 'poison:a', 'frost:b', 'poison:b', 'axe:a', 'ballista:a', 'arcane:b', 'musket:b', 'musket:b', 'arcane:a'],
    second: ['poison:a', 'cannon:b', 'storm:a', 'arcane:b', 'arcane:b', 'musket:a', 'musket:a', 'catapult:b', 'poison:b', 'cannon:a'],
  },
  2: {
    first: ['storm:a', 'storm:b', 'catapult:a', 'axe:b', 'poison:b', 'ballista:b', 'musket:b', 'catapult:b', 'storm:a', 'frost:a'],
    second: ['holy:b', 'musket:a', 'holy:b', 'musket:b', 'poison:b', 'cannon:b', 'storm:a', 'storm:b', 'axe:b', 'frost:a'],
  },
  3: {
    first: ['catapult:b', 'frost:b', 'catapult:b', 'frost:b', 'frost:b', 'arcane:a', 'catapult:a', 'catapult:b', 'ballista:b', 'musket:b'],
    second: ['poison:a', 'holy:b', 'holy:a', 'cannon:b', 'frost:a', 'holy:a', 'holy:a', 'storm:b', 'storm:b', 'ballista:b'],
  },
  4: {
    first: ['ballista:a', 'frost:a', 'catapult:b', 'arcane:b', 'poison:a', 'axe:b', 'cannon:a', 'holy:b', 'ballista:a', 'frost:a'],
    second: ['storm:a', 'frost:a', 'holy:b', 'poison:b', 'axe:a', 'cannon:b', 'arcane:a', 'cannon:b', 'arcane:a', 'cannon:b'],
  },
  5: {
    first: ['cannon:a', 'holy:a', 'frost:b', 'storm:a', 'poison:a', 'holy:b', 'holy:a', 'poison:b', 'storm:b', 'poison:a'],
    second: ['catapult:b', 'storm:a', 'poison:b', 'catapult:b', 'ballista:a', 'arcane:a', 'axe:a', 'arcane:b', 'frost:a', 'musket:a'],
  },
};

/** The same tower everywhere. */
export const monoPlan = (kind: TowerKind, level: LevelId): Plan =>
  teamPlan(`only ${kind}`, Array.from({ length: 12 }, (_, i) => `${kind}:${i % 2 ? 'a' : 'b'}` as Member), level);

const lottery = (seed: number) => { let s = (seed * 7919 + 17) >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

/** A careless player: random pads, random towers, upgrades with the given probability. */
export function randomPlan(seed: number, upgradeChance: number, levelId: LevelId = 1, kinds: readonly TowerKind[] = TOWER_KINDS): Plan {
  const r = lottery(seed);
  const all = [...LEVELS[levelId].pads.keys()];
  const level = new Map<number, number>();
  const steps: Step[] = [];
  for (let i = 0; i < 40; i++) {
    const up = [...level].filter(([, l]) => l < 3);
    const free = all.filter((p) => !level.has(p));
    if (up.length && (r() < upgradeChance || !free.length)) {
      const [pad, l] = up[Math.floor(r() * up.length)];
      level.set(pad, l + 1);
      steps.push({ pad, branch: l === 1 ? null : r() < 0.5 ? 'a' : 'b' });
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
  return Array.from({ length: size }, () => `${TOWER_KINDS[Math.floor(r() * TOWER_KINDS.length)]}:${r() < 0.5 ? 'a' : 'b'}` as Member);
}
