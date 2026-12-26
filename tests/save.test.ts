import { beforeEach, describe, expect, it } from 'vitest';
import { Game, type SavedGame } from '../src/sim/game';
import { LEVEL_IDS, type LevelId } from '../src/sim/levels';
import { Progress, starsOf, unfinished } from '../src/progress';
import { store } from '../src/storage';
import { randomTeam, teamPlan } from './bot';

const memory = new Map<string, string>();
let blocked = false;
(globalThis as any).localStorage = {
  getItem: (k: string) => { if (blocked) throw new Error('blocked'); return memory.get(k) ?? null; },
  setItem: (k: string, v: string) => { if (blocked) throw new Error('blocked'); memory.set(k, v); },
  removeItem: (k: string) => { if (blocked) throw new Error('blocked'); memory.delete(k); },
};
const tab = new Map<string, string>();
(globalThis as any).sessionStorage = {
  getItem: (k: string) => { if (blocked) throw new Error('blocked'); return tab.get(k) ?? null; },
  setItem: (k: string, v: string) => { if (blocked) throw new Error('blocked'); tab.set(k, v); },
  removeItem: (k: string) => { if (blocked) throw new Error('blocked'); tab.delete(k); },
};
beforeEach(() => { tab.clear(); memory.clear(); blocked = false; for (const k of ['td.save', 'td.progress']) store.remove(k); });

/** Everything that matters for how the game goes on. */
const state = (g: Game) => JSON.stringify([g.gold, g.lives, g.wave, g.time, g.kills, g.countdown, g.waits, g.drumT, [...g.loot], g.offer, g.guards.map((q) => [q.t, q.dist, q.held.size]), g.phase, g.towers.map((t) => [t.id, t.pad, t.kind, t.level, t.branch, t.targeting, t.targetingSet, t.cooldown, t.kills, t.dealt, t.rage]),
  g.enemies.map((e) => [e.id, e.def.id, e.hp, e.shield, e.dist, e.poison.length, e.burnT, e.slowT]), g.projectiles.map((p) => [p.id, p.t, p.x, p.z]), g.zones.map((z) => z.t), g.squads.all.map((s) => [s.id, s.state, s.hp, s.x, s.z, s.t, s.swing, s.foe?.id])]);

/** Plays with every kind of action, at an uneven frame rate, for so many seconds. */
function play(level: LevelId, seconds: number, mode: 'campaign' | 'endless' = 'campaign', each?: (g: Game, t: number) => void, difficulty: 'normal' | 'hard' = 'normal'): Game {
  const g = new Game({ level, difficulty, mode, seed: 4242 + level, skills: level % 2 ? ['fire', 'guard'] : ['ice', 'drum'] });
  const { steps } = teamPlan('', randomTeam(level * 7, 10), level);
  let i = 0;
  let t = 0;
  for (let f = 0; t < seconds; f++) {
    if (g.offer) g.take(g.offer[f % g.offer.length]);
    for (; i < steps.length; i++) { const s = steps[i]; const at = g.towerAt(s.pad); if ('build' in s ? !g.build(s.pad, s.build) : at && !g.upgrade(at, s.branch)) break; }
    if (f % 700 === 0 || g.phase === 'ready' && f > 3) g.callWave();
    if (f % 131 === 0 && g.enemies.length) g.useSkill(g.skills[f % 2], g.enemies[0].x, g.enemies[0].z);
    if (f % 211 === 0 && g.towers.length > 2) g.setTargeting(g.towers[f % g.towers.length], (['first', 'strong', 'mage'] as const)[f % 3]);
    if (f === 2500 && g.towers.length > 3) g.sell(g.towers[0]);
    const dt = [0.016, 0.031, 0.007, 0.1][f % 4];
    t += dt;
    g.advance(dt);
    g.takeEvents();
    if (g.phase === 'playing') each?.(g, t);
  }
  return g;
}
const reload = (g: Game): Game | null => Game.restore(JSON.parse(JSON.stringify(g.save())) as SavedGame);

describe('saving a game', () => {
  it.each(LEVEL_IDS)('map %i: a restored game is the same and goes on in the same way', (level) => {
    let checked = 0;
    play(level, 200, 'campaign', (g, t) => {
      if (Math.floor(t / 37) <= checked) return;
      checked++;
      const h = reload(g)!;
      expect(h).not.toBeNull();
      expect(state(h)).toBe(state(g));
      // both go on, with the same further orders
      const twin = reload(h)!;
      for (const q of [h, twin]) { if (q.offer) q.take(q.offer[0]); q.callWave(); q.build(q.level.pads.length - 1, 'arcane'); for (let k = 0; k < 900; k++) q.advance(1 / 60 + 1e-9); }
      expect(state(h)).toBe(state(twin));
      expect(h.takeEvents().length).toBeGreaterThan(0);
    });
    expect(checked).toBe(5);
  });
  it('there is nothing to save before the first order and after the end', () => {
    const g = new Game();
    expect(g.save()).toBeNull();
    g.build(0, 'ballista');
    expect(state(reload(g)!)).toBe(state(g));
    g.callWave();
    for (let i = 0; i < 200 * 60; i++) { if (g.offer) g.take(g.offer[0]); g.advance(1 / 60 + 1e-9); }
    expect(g.phase).toBe('lost');
    expect(g.save()).toBeNull();
  });
  it('refuses damaged or foreign saves instead of starting something else', () => {
    const g = play(2, 60);
    const good = JSON.stringify(g.save());
    const broken = (change: (s: any) => void) => { const s = JSON.parse(good); change(s); return Game.restore(s); };
    expect(Game.restore(JSON.parse(good))).not.toBeNull();
    for (const change of [
      (s: any) => { s.v++; }, (s: any) => { s.level = 9; }, (s: any) => { s.difficulty = 'x'; }, (s: any) => { s.mode = 'x'; }, (s: any) => { s.seed++; }, (s: any) => { s.steps += 60; }, (s: any) => { s.log.pop(); },
      (s: any) => { s.log[0][3] = 'nonsense'; }, (s: any) => { s.log[0][2] = 77; }, (s: any) => { s.log = null; }, (s: any) => { s.log[1] = null; }, (s: any) => { s.log = []; }, (s: any) => { s.check = ''; }, (s: any) => { s.steps = Infinity; }, (s: any) => { s.log.push([s.steps + 5, 'wave']); },
    ]) expect(broken(change), String(change)).toBeNull();
  });
  it('a long endless game is restored within a second or two', () => {
    const g = play(3, 60 * 25, 'endless');
    if (g.phase !== 'playing') { expect(g.save()).toBeNull(); return; }
    const t = performance.now();
    expect(state(reload(g)!)).toBe(state(g));
    expect(performance.now() - t).toBeLessThan(8000);
  });
});

describe('the unfinished game in the browser', () => {
  const again = () => { const s = unfinished.peek(); return s && Game.restore(s); };
  it('is kept, described and dropped', () => {
    expect(unfinished.peek()).toBeNull();
    expect(unfinished.keep(new Game())).toBe('nothing');
    const g = play(2, 50, 'campaign', undefined, 'hard');
    expect(unfinished.keep(g)).toBe('kept');
    expect(unfinished.peek()).toMatchObject({ level: 2, difficulty: 'hard', mode: 'campaign' });
    expect(state(again()!)).toBe(state(g));
    unfinished.drop(g);
    expect(again()).toBeNull();
  });
  it('is ignored after a change of the rules and when damaged', () => {
    unfinished.keep(play(1, 30));
    const text = memory.get('td.save')!;
    memory.set('td.save', text.replace(/"rules":-?\d+/, '"rules":1'));
    expect(unfinished.peek()).toBeNull();
    for (const junk of ['', '{', 'null', '5', '[]', '{"v":1}']) { memory.set('td.save', junk); expect(unfinished.peek(), junk).toBeNull(); }
    // the title shows every one of these: a gap would keep the game from starting at all
    for (const key of ['level', 'difficulty', 'mode', 'log', 'steps', 'v']) for (const value of [undefined, null, 'nightmare', 'toString', 99]) {
      if (key === 'steps' && value === 99) continue;
      memory.set('td.save', JSON.stringify({ ...JSON.parse(text), [key]: value }));
      expect(unfinished.peek(), `${key}: ${value}`).toBeNull();
    }
  });
  it('is only dropped by the game it belongs to', () => {
    const mine = play(1, 20);
    const other = play(3, 20);
    unfinished.keep(other);
    unfinished.drop(mine);
    expect(unfinished.peek()?.level).toBe(3);
    unfinished.drop(Game.restore(other.save()!)!); // the same game, played on in another tab
    expect(unfinished.peek()).toBeNull();
    unfinished.keep(mine);
    const damaged = { ...unfinished.peek()!, steps: 3 }; // could not be restored; meanwhile another tab has left a good one
    unfinished.drop(damaged);
    expect(unfinished.peek()?.level).toBe(1);
    unfinished.drop(unfinished.peek()!);
    expect(unfinished.peek()).toBeNull();
  });
  it('handed over to the next page of the tab, it does not mind what other tabs store', () => {
    const mine = play(3, 20);
    const other = play(2, 20);
    unfinished.keep(mine);
    unfinished.handOver(mine);
    unfinished.keep(other); // another tab, while the page is loading
    expect(unfinished.receive()).toBe(true);
    expect(state(again()!)).toBe(state(mine));
    expect(JSON.parse(memory.get('td.save')!).level).toBe(2);
    unfinished.drop(mine); // finished: the other one is left alone
    expect(unfinished.peek()?.level).toBe(2);
    expect(unfinished.receive()).toBe(false); // only once
    unfinished.handOver(mine);
    unfinished.receive();
    unfinished.keep(mine); // from now on it is kept as usual
    unfinished.drop(mine);
    expect(unfinished.peek()).toBeNull();
    blocked = true;
    unfinished.handOver(mine);
    expect(unfinished.receive()).toBe(false);
  });
  it('knows a save of another version', () => {
    unfinished.keep(play(1, 10));
    expect(unfinished.outdated()).toBe(false);
    const s = JSON.parse(memory.get('td.save')!);
    for (const change of [{ rules: 5 }, { v: 0 }, { v: 99 }]) {
      memory.set('td.save', JSON.stringify({ ...s, ...change }));
      expect(unfinished.outdated()).toBe(true);
      expect(unfinished.peek()).toBeNull();
    }
  });
  it('lasts until the page closes when the browser stores nothing', () => {
    const old = play(1, 10);
    unfinished.keep(old);
    blocked = true;
    const g = play(2, 20);
    expect(unfinished.keep(g)).toBe('refused');
    expect(state(again()!)).toBe(state(g));
    blocked = false; // full, but it can be read: what is stored is older than what is remembered
    expect(unfinished.peek()?.level).toBe(2);
    unfinished.drop(g);
    expect(unfinished.peek()).toBeNull();
    expect(memory.has('td.save')).toBe(false);
  });
});

describe('progress', () => {
  const ended = (o: { level?: LevelId; difficulty?: 'normal' | 'hard'; mode?: 'campaign' | 'endless'; lives?: number; time?: number; won?: boolean; waves?: number }) => {
    const g = new Game({ level: o.level ?? 1, difficulty: o.difficulty ?? 'normal', mode: o.mode ?? 'campaign' });
    Object.assign(g, { phase: o.won === false || o.mode === 'endless' ? 'lost' : 'won', lives: o.lives ?? 20, time: o.time ?? 600, kills: 100 });
    for (let i = 0; i < (o.waves ?? 0); i++) (g as any).cleared.add(i);
    return g;
  };
  it('a victory on any difficulty opens endless mode on that map', () => {
    const p = new Progress();
    const open = () => LEVEL_IDS.filter((l) => new Progress().endlessUnlocked(l));
    expect(open()).toEqual([]);
    expect(p.finish(ended({ won: false, lives: 0 }))).toEqual({ record: false, stored: true });
    expect(open()).toEqual([]);
    expect(p.finish(ended({ difficulty: 'hard', lives: 12 }))).toEqual({ record: true, stored: true });
    expect(open()).toEqual([1]);
    p.finish(ended({ level: 5 }));
    expect(open()).toEqual([1, 5]);
  });
  it('keeps the best result of every map and difficulty', () => {
    const p = new Progress();
    p.finish(ended({ lives: 12, time: 500 }));
    expect(p.finish(ended({ lives: 11, time: 100 })).record).toBe(false);
    expect(p.finish(ended({ lives: 12, time: 400 })).record).toBe(true);
    expect(p.finish(ended({ lives: 19, time: 900 })).record).toBe(true);
    expect(p.best(1, 'normal')).toMatchObject({ stars: 3, lives: 19, time: 900 });
    expect(p.best(1, 'hard')).toBeNull();
    expect(p.finish(ended({ mode: 'endless', waves: 14 })).record).toBe(true);
    expect(p.finish(ended({ mode: 'endless', waves: 13 })).record).toBe(false);
    expect(p.endless(1, 'normal')?.waves).toBe(14);
    expect(p.finish(ended({ mode: 'endless', waves: 0, difficulty: 'hard' })).record).toBe(false);
  });
  it('stars depend on the lives of the difficulty', () => {
    expect([20, 18, 17, 10, 9].map((lives) => starsOf(ended({ lives })))).toEqual([3, 3, 2, 2, 1]);
    expect([12, 11, 10, 6, 5].map((lives) => starsOf(ended({ lives, difficulty: 'hard' })))).toEqual([3, 3, 2, 2, 1]);
    expect(starsOf(ended({ won: false }))).toBe(0);
  });
  it('survives nonsense and blocked storage', () => {
    const p = new Progress();
    for (const junk of ['{', '5', 'null', '{"clears":7}', '{"clears":{"1/normal":{"stars":"x"}},"endless":[]}']) { memory.set('td.progress', junk); expect(p.cleared(1), junk).toBe(false); }
    expect(p.finish(ended({})).stored).toBe(true);
    expect(p.cleared(1)).toBe(true);
    blocked = true;
    expect(p.cleared(1)).toBe(false);
    expect(p.finish(ended({}))).toMatchObject({ record: true, stored: false });
  });
});
