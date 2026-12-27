import { COMBOS, DIFFICULTIES, ENEMIES, FEATS, MAGE, RULES, SKILLS, SQUAD, TOWERS, WALL, WALLS, isSkillPair, type Difficulty } from './sim/config';
import { HERO, HEROES, TRAITS, isHero } from './sim/heroes';
import { LOOT, RARITY, SPOILS } from './sim/loot';
import { Game, SAVE_VERSION, type SavedGame } from './sim/game';
import { LEVELS, LEVEL_IDS, type LevelId } from './sim/levels';
import { store } from './storage';

/** Best results and the game that was left unfinished. Every map is open from the start. */
export interface Best { stars: number; lives: number; time: number; kills: number }
export interface EndlessBest { waves: number; kills: number; time: number }
type Key = `${LevelId}/${Difficulty}`;
interface Data { clears: Partial<Record<Key, Best>>; endless: Partial<Record<Key, EndlessBest>> }

const PROGRESS = 'td.progress';
const SAVE = 'td.save';
const HANDED = 'td.handed';

/** Changes with every balance number, not with the texts: a game saved under other rules would play out differently. See SAVE_VERSION for the rest. */
const RULES_ID = (() => {
  let h = 0;
  for (const c of JSON.stringify([HEROES, HERO, TRAITS, FEATS, SQUAD, WALL, WALLS, TOWERS, ENEMIES, MAGE, RULES, COMBOS, SKILLS, LOOT, RARITY, SPOILS, DIFFICULTIES, LEVELS], (key, value) => (['name', 'desc', 'story', 'hint', 'summary', 'tip', 'role'].includes(key) ? undefined : value))) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
  return h;
})();

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Whatever is stored may be old or damaged: only complete entries count. */
function read(): Data {
  const data: Data = { clears: {}, endless: {} };
  let raw: any;
  try { raw = JSON.parse(store.get(PROGRESS) ?? 'null'); } catch { return data; }
  for (const id of LEVEL_IDS) for (const d of ['normal', 'hard'] as const) {
    const key: Key = `${id}/${d}`;
    const c = raw?.clears?.[key];
    if (c && num(c.stars) && num(c.lives) && num(c.time) && num(c.kills)) data.clears[key] = { stars: c.stars, lives: c.lives, time: c.time, kills: c.kills };
    const e = raw?.endless?.[key];
    if (e && num(e.waves) && num(e.kills) && num(e.time)) data.endless[key] = { waves: e.waves, kills: e.kills, time: e.time };
  }
  return data;
}

export function starsOf(g: Game): number {
  if (g.phase !== 'won') return 0;
  return g.lives >= g.maxLives * 0.9 ? 3 : g.lives >= g.maxLives * 0.5 ? 2 : 1;
}

export class Progress {
  /** Read again every time: another tab may have finished a game meanwhile. */
  best(level: LevelId, difficulty: Difficulty): Best | null { return read().clears[`${level}/${difficulty}`] ?? null; }
  endless(level: LevelId, difficulty: Difficulty): EndlessBest | null { return read().endless[`${level}/${difficulty}`] ?? null; }
  /** Beaten on any difficulty. */
  cleared(level: LevelId): boolean { return !!(this.best(level, 'normal') ?? this.best(level, 'hard')); }
  /** Endless mode opens on every map that has been beaten. */
  endlessUnlocked(level: LevelId): boolean { return this.cleared(level); }

  /** Call once when a game has ended. record: better than anything before; stored: false when it will be gone with the page. */
  finish(g: Game): { record: boolean; stored: boolean } {
    const data = read();
    const key: Key = `${g.level.id}/${g.difficulty}`;
    let record = false;
    if (g.mode === 'endless') {
      const old = data.endless[key];
      const now = { waves: g.survived, kills: g.kills, time: g.time };
      record = now.waves > 0 && (!old || now.waves > old.waves || (now.waves === old.waves && now.kills > old.kills));
      if (record) data.endless[key] = now;
    } else if (g.phase === 'won') {
      const old = data.clears[key];
      const now = { stars: starsOf(g), lives: g.lives, time: g.time, kills: g.kills };
      record = !old || now.stars > old.stars || (now.stars === old.stars && (now.lives > old.lives || (now.lives === old.lives && now.time < old.time)));
      if (record) data.clears[key] = now;
    }
    return { record, stored: !record || store.set(PROGRESS, JSON.stringify(data)) };
  }
}

const pack = (s: SavedGame) => JSON.stringify({ rules: RULES_ID, ...s });
function unpack(text: string | null): SavedGame | null {
  try {
    const s = JSON.parse(text ?? 'null');
    const valid = s && s.rules === RULES_ID && s.v === SAVE_VERSION && LEVEL_IDS.includes(s.level) && ['normal', 'hard'].includes(s.difficulty) && ['campaign', 'endless'].includes(s.mode) && isSkillPair(s.skills) && (s.hero === null || isHero(s.hero)) && Array.isArray(s.log) && num(s.steps);
    return valid ? s : null;
  } catch { return null; }
}
/** what the page before this one has handed over, until this page keeps a game itself */
let handed: SavedGame | null = null;

/** The game that was left unfinished: kept when the page closes or reloads. */
export const unfinished = {
  /** refused: the browser stores nothing, the game can only be continued until the page closes */
  keep(g: Game): 'kept' | 'refused' | 'nothing' {
    const s = g.save();
    if (!s) return 'nothing';
    handed = null;
    return store.set(SAVE, pack(s)) ? 'kept' : 'refused';
  },
  /** For the page that comes next in this tab. Other tabs share what is kept, and may replace it while that page is loading; this belongs to the tab. */
  handOver(g: Game): void {
    const s = g.save();
    try { if (s) sessionStorage.setItem(HANDED, pack(s)); } catch { /* then the title offers what is kept */ }
  },
  /** Once, at the start: true when there is a game to go on with at once. */
  receive(): boolean {
    try { handed = unpack(sessionStorage.getItem(HANDED)); sessionStorage.removeItem(HANDED); } catch { /* nothing was handed over */ }
    return !!handed;
  },
  /** Only if it is the one that is stored: another tab may have left a different one meanwhile. */
  drop(g: Game | SavedGame): void {
    const same = (s: SavedGame) => (g instanceof Game ? s.seed === g.firstSeed && s.level === g.level.id : JSON.stringify(s) === JSON.stringify(g));
    if (handed && same(handed)) handed = null;
    const s = unpack(store.get(SAVE));
    if (!s || same(s)) store.remove(SAVE);
  },
  /** Left by another version of the game, with other rules. */
  outdated(): boolean {
    try { const s = JSON.parse(store.get(SAVE) ?? 'null'); return !!s && num(s.rules) && (s.rules !== RULES_ID || s.v !== SAVE_VERSION); } catch { return false; }
  },
  /** For showing what can be continued, without playing it again. */
  peek(): SavedGame | null { return handed ?? unpack(store.get(SAVE)); },
};
