import { describe, expect, it } from 'vitest';
import { ENEMIES, SQUAD, TOWERS, type EnemyId } from '../src/sim/config';
import { Game, type Enemy, type GameEvent, type GameOptions } from '../src/sim/game';
import type { Hero } from '../src/sim/hero';
import { HERO, HEROES, HERO_IDS, TRAITS, type HeroId } from '../src/sim/heroes';
import { LEVEL_IDS } from '../src/sim/levels';
import { TEAMS, playPlan, teamPlan } from './bot';

const run = (g: Game, seconds: number) => { const all: GameEvent[] = []; for (let i = 0; i < Math.round(seconds * 60); i++) { g.advance(1 / 60 + 1e-9); all.push(...g.takeEvents()); } return all; };
const board = (hero: HeroId, o: Partial<GameOptions> = {}): { g: Game; h: Hero } => { const g = new Game({ hero, ...o }); g.gold = 1e6; g.phase = 'playing'; g.wave = 1; (g as any).queue = [{ t: 1e9, enemy: 'minion1', wave: 0 }]; g.hero!.wait = 0; return { g, h: g.hero! }; };
const walker = (g: Game, id: EnemyId, dist: number, hp = 1e6, offset = 0): Enemy => { const e = g.spawn(ENEMIES[id], 0, dist, offset, 0); e.hp = e.maxHp = hp; e.shield = 0; return e; };
/** Somebody to strike at who neither walks nor strikes back. */
const dummy = (g: Game, id: EnemyId, dist: number, hp = 1e6): Enemy => { const e = walker(g, id, dist, hp); e.speed = 0; e.blow = 1e9; return e; };
const lost = (e: Enemy) => e.maxHp - e.hp;
const all = HERO_IDS.map((id) => [id] as const);

describe('ten heroes', () => {
  it('each with a name, a trade and a great blow of his own', () => {
    expect(HERO_IDS).toHaveLength(10);
    for (const f of [(id: HeroId) => HEROES[id].name, (id: HeroId) => HEROES[id].role, (id: HeroId) => HEROES[id].ult.name, (id: HeroId) => HEROES[id].desc]) expect(new Set(HERO_IDS.map(f)).size).toBe(10);
    for (const { desc, ult } of Object.values(HEROES)) for (const text of [desc, ult.desc]) expect(text).toMatch(/。$/);
  });
  it.each(all)('%s strikes whoever comes near, and hits harder with every level', (id) => {
    const { g, h } = board(id);
    const e = dummy(g, 'minion1', h.dist - 1.5);
    run(g, 6);
    expect(lost(e)).toBeGreaterThan(h.def.damage * 2);
    expect(h.dealt).toBeGreaterThan(0);
    const { damage, maxHp } = h;
    h.xp = 1e6;
    const w = walker(g, 'minion1', h.dist - 1);
    g.damage(w, 1e9, 'magic', null);
    expect(h.level).toBe(HERO.steps.length + 1);
    expect(h.next).toBeNull();
    expect(h.damage).toBeGreaterThan(damage * 3);
    expect(h.maxHp).toBeGreaterThan(maxHp * 2);
  });
  it.each(all)('%s stops as many as he should, but neither ghosts nor lords', (id) => {
    const { g, h } = board(id);
    h.swing = 1e9; h.maxHp = h.hp = 1e9;
    const crowd = Array.from({ length: h.def.holds + 2 }, (_, i) => { const e = walker(g, 'minion1', h.dist - 4 - i * 0.3); e.blow = 1e9; return e; });
    const [ghost, lord] = [walker(g, 'wraith1', h.dist - 4), walker(g, 'boss1', h.dist - 4)];
    lord.featCd = 1e9;
    run(g, 8);
    expect(h.foes).toHaveLength(h.def.holds);
    expect(crowd.filter((e) => e.dist < h.dist)).toHaveLength(h.def.holds);
    expect(ghost.dist).toBeGreaterThan(h.dist);
    expect(lord.dist).toBeGreaterThan(h.dist);
  });
  it.each(all)('%s uses his great blow once, then has to wait', (id) => {
    const { g, h } = board(id);
    const e = dummy(g, 'warrior1', h.dist - 1.6);
    g.build(1, 'ballista');
    expect(g.useUlt()).toBe(true);
    expect(g.useUlt()).toBe(false);
    expect(h.wait).toBe(h.def.ult.cooldown);
    const seen = run(g, h.def.ult.time + 1);
    expect(h.act).toBe(0);
    if (h.def.ult.power) expect(lost(e)).toBeGreaterThan(h.def.damage * h.def.ult.power * 0.4);
    if (h.def.ult.time) expect(seen.some((q) => q.type === 'hero' && q.state === 'spent')).toBe(true);
    h.wait = 0.5;
    run(g, 0.4);
    expect(h.canUlt).toBe(false);
    run(g, 0.2);
    expect(h.canUlt).toBe(true);
  });
});

describe('orders', () => {
  it('he is in place at once before the first wave, and later walks along the road without stopping anybody', () => {
    const g = new Game({ hero: 'monk' });
    const h = g.hero!;
    const a = g.level.path.at(20), b = g.level.path.at(34);
    expect(g.sendHero(a.x, a.z)).toBe(true);
    expect(h.dist).toBeCloseTo(20, 0);
    g.callWave();
    (g as any).queue = [{ t: 1e9, enemy: 'minion1', wave: 0 }];
    g.sendHero(b.x, b.z);
    expect(h.state).toBe('walk');
    const e = walker(g, 'minion1', 25);
    e.speed = 0;
    run(g, 1);
    expect(h.dist).toBeCloseTo(20 + HERO.speed, 0);
    expect(h.foes).toHaveLength(0);
    run(g, 2);
    expect(h.state).toBe('post');
    expect(h.dist).toBeCloseTo(34, 0);
  });
  it('he keeps away from the graves and the altar, and nonsense is refused', () => {
    for (const level of LEVEL_IDS) {
      const g = new Game({ hero: 'amazon', level });
      const [from, to] = [g.level.path.at(0), g.level.path.at(g.level.path.length)];
      g.sendHero(from.x, from.z);
      expect(g.hero!.dist).toBe(HERO.from);
      g.sendHero(to.x, to.z);
      expect(g.hero!.dist).toBe(g.level.path.length - HERO.before);
      expect([g.sendHero(NaN, 0), g.sendHero(1e9, 0)]).toEqual([false, false]);
    }
    const none = new Game();
    expect([none.hero, none.sendHero(0, 0), none.useUlt()]).toEqual([null, false, false]);
  });
  it('whoever he has stopped goes on when he is sent away', () => {
    const { g, h } = board('crusader');
    h.swing = 1e9;
    const e = walker(g, 'minion1', h.dist - 3);
    run(g, 3);
    expect(h.stops(e)).toBe(true);
    const { dist } = e, p = g.level.path.at(h.dist + 14);
    g.sendHero(p.x, p.z);
    run(g, 1);
    expect(e.dist).toBeGreaterThan(dist + 0.8);
  });
});

describe('life and death', () => {
  it('enemies strike him, he falls, and rises again at his place after a while', () => {
    const { g, h } = board('sorceress');
    h.swing = 1e9; h.hp = 5;
    const e = walker(g, 'warrior2', h.dist - 2.5);
    const seen: GameEvent[] = [];
    for (let i = 0; i < 20 && h.state !== 'down'; i++) seen.push(...run(g, 0.5));
    expect(seen.some((q) => q.type === 'hero' && q.state === 'fallen')).toBe(true);
    expect(g.useUlt()).toBe(false);
    const { dist } = e;
    run(g, 1);
    expect(e.dist).toBeGreaterThan(dist + 0.5);
    e.dead = true;
    const p = g.level.path.at(12);
    g.sendHero(p.x, p.z);
    run(g, HERO.respawn - 2);
    expect(h.state).toBe('down');
    run(g, 1.2);
    expect(h.state).toBe('post');
    expect(h.hp).toBe(h.maxHp);
    expect(h.dist).toBeCloseTo(12, 0);
  });
  it('a lord strikes him in passing, and a charge hits him once', () => {
    const { g, h } = board('crusader', { level: 4 });
    h.swing = 1e9; h.maxHp = h.hp = 1e6;
    const e = walker(g, 'boss4', h.dist - 5, 1e6);
    e.featCd = 0;
    const seen: GameEvent[] = [];
    for (let i = 0; i < 40 && !g.feats.charging(e); i++) seen.push(...run(g, 0.1));
    expect(g.feats.charging(e)).toBe(true);
    const hurt = run(g, 1.1).filter((q) => q.type === 'heroHurt').length;
    expect(hurt).toBe(1);
    const other = board('monk');
    other.h.swing = 1e9;
    walker(other.g, 'boss1', other.h.dist - 1).featCd = 1e9;
    run(other.g, SQUAD.bossEvery + 0.6);
    expect(other.h.hp).toBeLessThan(other.h.maxHp);
  });
  it('he learns from those who fall near him, not from those far away, raised or conjured up', () => {
    const { g, h } = board('hunter');
    const kill = (e: Enemy) => g.damage(e, 1e9, 'magic', null);
    kill(walker(g, 'mage1', h.dist - 2));
    expect(h.xp).toBe(ENEMIES.mage1.reward);
    kill(walker(g, 'mage1', 0.5));
    const raised = walker(g, 'mage1', h.dist); raised.revived = true; kill(raised);
    const unreal = walker(g, 'jack', h.dist); unreal.lord = raised; kill(unreal);
    expect(h.xp).toBe(ENEMIES.mage1.reward);
    h.xp = HERO.steps[0] - 1;
    kill(walker(g, 'minion1', h.dist));
    expect(h.level).toBe(2);
  });
});

describe('what is special about each of them', () => {
  it('crusader: heals soldiers around him; behind his shield nobody hurts him, and he stops eight', () => {
    const { g, h } = board('crusader');
    const t = g.build(1, 'barracks')!;
    const p = g.level.path.at(t.rally!.dist);
    g.sendHero(p.x, p.z);
    run(g, 12);
    h.swing = 1e9;
    const men = g.squads.all;
    for (const s of men) { s.hp = 10; s.calm = 0; }
    run(g, 1);
    expect(men[0].hp).toBeGreaterThan(10 + t.stats.hp! * TRAITS.crusader.mend * 0.9);
    h.wait = 0;
    g.useUlt();
    for (const s of men) expect(s.hp).toBe(t.stats.hp);
    expect(h.holds).toBe(TRAITS.crusader.holds);
    const { hp } = h;
    walker(g, 'boss1', h.dist).featCd = 1e9;
    run(g, 3);
    expect(h.hp).toBeGreaterThanOrEqual(hp);
  });
  it('barbarian: strikes faster when he is hurt', () => {
    const blows = (share: number) => { const { g, h } = board('barbarian'); dummy(g, 'minion1', h.dist - 1.5); let n = 0; for (let i = 0; i < 100; i++) { h.hp = h.maxHp * share; n += run(g, 0.1).filter((q) => q.type === 'heroBlow').length; } return n; };
    expect(blows(0.1) / blows(1)).toBeGreaterThan(1.5);
  });
  it('sorceress: her fire hits those around as well, and makes poison burst', () => {
    const { g, h } = board('sorceress');
    const [a, b, far] = [dummy(g, 'minion1', h.dist - 4), dummy(g, 'minion1', h.dist - 5), dummy(g, 'minion1', h.dist - 11)];
    a.poison.push({ dps: 100, t: 5, by: null, plague: 0, acid: 0 } as any);
    const seen = run(g, 0.1);
    expect(lost(b)).toBeGreaterThan(0);
    expect(lost(far)).toBe(0);
    expect(a.burnT).toBeGreaterThan(0);
    expect(seen.some((q) => q.type === 'combo' && q.id === 'burst')).toBe(true);
  });
  it('amazon: her javelin goes through those behind, the lightning jumps on', () => {
    const { g, h } = board('amazon');
    const row = [2, 3, 4, 5, 6].map((d) => dummy(g, 'minion1', h.dist - d));
    for (const s of row) s.hp = s.maxHp;
    h.swing = 0;
    const blow = run(g, 0.05).find((q) => q.type === 'heroBlow');
    expect(blow?.type === 'heroBlow' && blow.to.length).toBeGreaterThan(1);
    expect(blow?.type === 'heroBlow' && blow.to.length).toBeLessThanOrEqual(HEROES.amazon.targets);
    h.swing = 1e9;
    g.useUlt();
    const ult = g.takeEvents().find((q) => q.type === 'ult');
    expect(ult?.type === 'ult' && ult.to.length).toBe(5);
    expect(row.every((e) => e.stunT > 0)).toBe(true);
  });
  it('druid: becomes a bear with new strength, and a man again', () => {
    const { g, h } = board('druid');
    h.hp = 10;
    const { damage } = h;
    g.useUlt();
    expect([h.bear, h.hp, h.holds]).toEqual([true, h.maxHp, TRAITS.druid.holds]);
    expect(h.damage).toBeCloseTo(damage * TRAITS.druid.damage);
    run(g, HEROES.druid.ult.time + 0.1);
    expect([h.bear, h.holds]).toEqual([false, HEROES.druid.holds]);
  });
  it('necromancer: whoever falls near him bursts, a whole crowd does not go on for ever', () => {
    const { g, h } = board('necromancer');
    h.swing = 1e9;
    const [a, b] = [dummy(g, 'minion1', h.dist - 3, 1000), dummy(g, 'minion1', h.dist - 4, 1000)];
    g.damage(a, 1e9, 'magic', null);
    expect(lost(b)).toBeCloseTo(1000 * TRAITS.necromancer.share * (1 - ENEMIES.minion1.resist));
    const crowd = Array.from({ length: 40 }, () => dummy(g, 'minion1', h.dist - 3, 1000));
    for (const e of crowd) e.hp = 50;
    g.damage(crowd[0], 1e9, 'magic', null);
    expect(crowd.filter((e) => e.dead).length).toBeGreaterThan(5);
  });
  it('hunter: goes for lords first and hurts them more', () => {
    const { g, h } = board('hunter');
    const [e, lord] = [dummy(g, 'minion1', h.dist - 2), dummy(g, 'boss1', h.dist - 6)];
    lord.featCd = 1e9;
    run(g, 0.05);
    expect(lost(e)).toBe(0);
    expect(lost(lord)).toBeCloseTo(h.damage * (1 + TRAITS.hunter.prey) * (1 - ENEMIES.boss1.armor * (1 - HEROES.hunter.pierce!)));
  });
  it('assassin: finishes the weak at once, but no lords', () => {
    const { g, h } = board('assassin');
    const e = dummy(g, 'warrior3', h.dist - 1.5, 10000);
    e.hp = 10000 * TRAITS.assassin.finish;
    run(g, 0.05);
    expect(e.dead).toBe(true);
    const lord = dummy(g, 'boss1', h.dist - 1, 10000);
    lord.featCd = 1e9; lord.phase = 9; lord.hp = 1500;
    run(g, 0.8);
    expect(lord.dead).toBe(false);
  });
  it('monk: every third blow throws back whoever is near', () => {
    const { g, h } = board('monk');
    const e = dummy(g, 'minion1', h.dist - 1.4);
    const { dist } = e;
    run(g, HEROES.monk.cooldown * 1.5);
    expect(e.dist).toBe(dist);
    run(g, HEROES.monk.cooldown * 1.5);
    expect(e.dist).toBeLessThan(dist - 0.8);
  });
  it('artificer: towers around her work faster and wake up sooner, during her great blow none falls silent', () => {
    const { g, h } = board('artificer');
    const t = g.build(1, 'ballista')!, far = g.level.path.at(g.level.path.length - 5);
    const near = g.level.path.nearest(t.x, t.z).dist, p = g.level.path.at(near);
    expect(g.sendHero(p.x, p.z)).toBe(true);
    run(g, 15);
    expect(g.hasteOf(t)).toBeCloseTo(TRAITS.artificer.haste);
    t.disabledT = 4;
    run(g, 1);
    expect(t.disabledT).toBeCloseTo(4 - TRAITS.artificer.wake, 1);
    h.wait = 0;
    g.useUlt();
    expect(t.disabledT).toBe(0);
    expect(g.hasteOf(t)).toBeCloseTo(TRAITS.artificer.over);
    t.disabledT = 5;
    run(g, 0.1);
    expect(t.disabledT).toBe(0);
    g.sendHero(far.x, far.z);
    run(g, 15);
    expect(g.hasteOf(t)).toBe(0);
  });
});

describe('the game around them', () => {
  it('a stun from a hero does not hold anybody for ever, like one from a tower', () => {
    const { g, h } = board('monk');
    const e = dummy(g, 'minion1', h.dist - 1.4);
    g.useUlt();
    expect(e.stunT).toBeGreaterThan(1);
    run(g, 1.3);
    h.wait = 0;
    g.useUlt();
    expect(e.stunT).toBe(0);
  });
  it('without a hero nothing is different from before', () => {
    const g = new Game();
    expect(g.spawn(ENEMIES.minion1, 0, 0, 0, 0).maxHp).toBe(ENEMIES.minion1.hp);
    expect(new Game({ hero: 'monk' }).spawn(ENEMIES.minion1, 0, 0, 0, 0).maxHp).toBeCloseTo(ENEMIES.minion1.hp * HERO.foes);
    expect(TOWERS.ballista.base.damage).toBeGreaterThan(0);
  });
  it.each(all)('%s: a saved game goes on exactly as it was', (hero) => {
    const level = LEVEL_IDS[HERO_IDS.indexOf(hero) % 5];
    const { game: g } = playPlan(teamPlan('', Object.values(TEAMS[level])[0], level), { level, seed: 7, skill: true, hero, maxWaves: 4 });
    expect(g.phase).toBe('playing');
    // whenever he can again
    for (let i = 0; i < 2000 && !g.useUlt(); i++) { if (g.offer) g.take(g.offer[0]); g.advance(1 / 20); }
    expect(g.hero!.wait).toBe(HEROES[hero].ult.cooldown);
    run(g, 0.7);
    const h = Game.restore(JSON.parse(JSON.stringify(g.save())))!;
    expect(h).not.toBeNull();
    for (const q of [g, h]) run(q, 15);
    const see = (q: Game) => [q.gold, q.lives, q.hero!.hp, q.hero!.xp, q.hero!.dist, q.hero!.wait, ...q.enemies.map((e) => [e.id, e.hp, e.dist])];
    expect(see(h)).toEqual(see(g));
  });
});
