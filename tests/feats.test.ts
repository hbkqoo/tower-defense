import { describe, expect, it } from 'vitest';
import { ENEMIES, ENEMY_IDS, FEATS, type BossId, type EnemyId, type FeatId } from '../src/sim/config';
import { Game, type Enemy, type GameEvent, type GameOptions } from '../src/sim/game';
import { LEVELS, LEVEL_IDS } from '../src/sim/levels';
import { TEAMS, rarest, teamPlan } from './bot';

const run = (g: Game, seconds: number) => { const all: GameEvent[] = []; for (let i = 0; i < Math.round(seconds * 60); i++) { g.advance(1 / 60 + 1e-9); all.push(...g.takeEvents()); } return all; };
const board = (o: Partial<GameOptions> = {}) => { const g = new Game(o); g.gold = 1e6; g.phase = 'playing'; g.wave = 1; (g as any).queue = [{ t: 1e9, enemy: 'minion1', wave: 0 }]; return g; };
const walker = (g: Game, id: EnemyId, dist: number, hp = 1e6): Enemy => { const e = g.spawn(ENEMIES[id], 0, dist, 0, 0); e.hp = e.maxHp = hp; return e; };
/** A lord whose first blow comes at once. */
const lord = (g: Game, id: BossId, dist: number, hp?: number): Enemy => { const e = walker(g, id, dist, hp); e.featCd = 0; return e; };
const states = (all: GameEvent[]) => all.flatMap((e) => (e.type === 'feat' ? [e.state] : []));
const until = (g: Game, done: () => boolean, most = 30) => { const all: GameEvent[] = []; for (let i = 0; i < most * 60; i++) { if (done()) return all; all.push(...run(g, 1 / 60)); } throw new Error('it never happened'); };
/** Towers that hurt nobody: they are only there to be struck. */
const harmless = (g: Game, pads: number[]) => pads.map((p) => { const t = g.build(p, 'frost')!; t.stats = { ...t.stats, range: 0 }; return t; });
/** The place on the road next to this build site. */
const beside = (g: Game, pad: number) => { const p = g.level.pads[pad]; let best = 0, d = Infinity; for (let s = 7; s < g.level.path.length - 20; s += 0.5) { const q = g.level.path.at(s); const n = Math.hypot(q.x - p.x, q.z - p.z); if (n < d) { d = n; best = s; } } return best; };

describe('every lord has a great blow of his own', () => {
  it('five lords, five blows, each with a name, a sentence and a hint', () => {
    const own = LEVEL_IDS.map((l) => ENEMIES[LEVELS[l].boss].boss!.feat);
    expect(new Set(own).size).toBe(5);
    expect(new Set(own)).toEqual(new Set(Object.keys(FEATS)));
    for (const f of Object.values(FEATS)) { expect(f.name).toMatch(/^.{3,4}$/); expect(f.desc).toMatch(/。$/); expect(f.tip).toMatch(/[。！]$/); expect(f.wind).toBeGreaterThan(1); expect(f.every).toBeGreaterThan(f.wind + 8); }
  });
  it.each([['boss1', 'slash'], ['boss2', 'mire'], ['boss3', 'split'], ['boss4', 'charge'], ['boss5', 'throne']] as [BossId, FeatId][])('%s stands still and warns for the whole time before %s', (id, feat) => {
    const g = board();
    harmless(g, [0, 1, 2]);
    const e = lord(g, id, Math.max(8, beside(g, 1) - 4));
    if (feat === 'throne') for (let i = 0; i < 3; i++) walker(g, 'minion1', e.dist + 1).speed = 0;
    until(g, () => !!e.feat);
    const { dist } = e;
    expect(e.feat).toMatchObject({ id: feat, stage: 'wind', total: FEATS[feat].wind });
    expect(g.ableToFight(e)).toBe(false);
    const all = run(g, FEATS[feat].wind - 0.1);
    expect(states(all)).toEqual([]);
    expect(e.dist).toBe(dist);
    expect(states(run(g, 0.2))).toEqual(['act']);
  });
  it('the first one comes only some time after he has appeared, the next one after a while', () => {
    const g = board();
    harmless(g, [0, 1, 2, 3, 4, 5, 6]);
    const e = walker(g, 'boss1', 12);
    e.speed = 0;
    expect(states(run(g, FEATS.slash.first - 0.1))).toEqual([]);
    expect(states(run(g, 0.2 + FEATS.slash.wind))).toEqual(['wind', 'act']);
    expect(states(run(g, FEATS.slash.every - 0.5))).toEqual([]);
    expect(states(run(g, 1))).toEqual(['wind']);
  });
  it('they come in endless mode too, as strong as the lord himself', () => {
    const g = board({ mode: 'endless' });
    const e = g.spawn(ENEMIES.boss3, 24, 12, 0, 0);
    e.featCd = 0;
    until(g, () => g.enemies.length === 3);
    for (const q of g.enemies) if (q !== e) expect(q.maxHp).toBeCloseTo(e.maxHp * FEATS.split.hp);
  });
});

describe('亡魂斬', () => {
  const ready = () => { const g = board(); const towers = harmless(g, [0, 1, 2, 3, 4, 5]); const e = lord(g, 'boss1', beside(g, 1), 10000); until(g, () => !!e.feat); return { g, towers, e }; };
  it('silences the three nearest towers and no others', () => {
    const { g, towers, e } = ready();
    const near = [...towers].sort((a, b) => Math.hypot(a.x - e.x, a.z - e.z) - Math.hypot(b.x - e.x, b.z - e.z)).slice(0, 3);
    expect(e.feat!.towers.map((t) => t.id).sort()).toEqual(near.map((t) => t.id).sort());
    run(g, FEATS.slash.wind + 0.1);
    for (const t of towers) expect(t.disabledT > 0, `tower ${t.id}`).toBe(near.includes(t));
    expect(near[0].disabledT).toBeGreaterThan(FEATS.slash.disable - 0.2);
    run(g, FEATS.slash.disable);
    for (const t of towers) expect(t.disabledT).toBeLessThanOrEqual(0);
  });
  it('comes to nothing when he has lost enough of his life before the sword falls', () => {
    const { g, towers, e } = ready();
    const pure = () => { const before = e.hp; g.damage(e, 100, 'magic', null); return before - e.hp; };
    let lost = 0;
    while (e.feat) { expect(lost).toBeLessThan(e.maxHp * FEATS.slash.break); lost += pure(); }
    expect(lost).toBeGreaterThanOrEqual(e.maxHp * FEATS.slash.break);
    expect(e.stunT).toBeCloseTo(FEATS.slash.stagger);
    expect(states(g.takeEvents())).toEqual(['foiled']);
    run(g, FEATS.slash.wind + 1);
    for (const t of towers) expect(t.disabledT).toBeLessThanOrEqual(0);
  });
  it('a tower sold in the meantime is simply gone, and without towers he does not lift the sword', () => {
    const { g, towers, e } = ready();
    for (const t of towers) g.sell(t);
    expect(states(run(g, FEATS.slash.wind + 0.1))).toEqual(['act']);
    e.featCd = 0;
    expect(states(run(g, 5))).toEqual([]);
  });
});

describe('腐沼毒霧', () => {
  const ready = () => { const g = board({ level: 2 }); const towers = harmless(g, [0, 1, 2, 3, 4, 5, 6, 7]); const e = lord(g, 'boss2', 14, 10000); until(g, () => g.enemies.length === 2); return { g, towers, e, totem: g.enemies.find((q) => q.def.id === 'totem')! }; };
  it('plants a totem on the road whose fog slows the towers around it', () => {
    const { g, towers, totem, e } = ready();
    expect(totem.maxHp).toBeCloseTo(e.maxHp * FEATS.mire.hp);
    run(g, 0.7);
    const slowed = towers.filter((t) => g.feats.paceOf(t) < 1);
    expect(slowed.length).toBeGreaterThan(0);
    for (const t of towers) expect(slowed.includes(t)).toBe(Math.hypot(t.x - totem.x, t.z - totem.z) <= FEATS.mire.radius);
    const [inside] = slowed;
    inside.cooldown = 10;
    run(g, 1);
    expect(10 - inside.cooldown).toBeCloseTo(1 - FEATS.mire.slow, 1);
  });
  it('the totem stays where it is, nothing holds or moves it, and the fog goes with it', () => {
    const { g, towers, totem } = ready();
    run(g, 1);
    const { dist } = totem;
    g.useSkill('ice');
    run(g, 1);
    expect(totem.dist).toBe(dist);
    const { gold, kills } = g;
    g.damage(totem, 1e9, 'physical', null);
    expect(totem.dead).toBe(true);
    expect([g.gold, g.kills]).toEqual([gold, kills]);
    for (const t of towers) expect(g.feats.paceOf(t)).toBe(1);
  });
  it('is over by itself after a while', () => {
    const { g, totem } = ready();
    run(g, FEATS.mire.life + 1);
    expect(totem.dead).toBe(true);
    expect(g.enemies.some((e) => e.def.id === 'totem')).toBe(false);
  });
});

describe('南瓜分身', () => {
  const ready = (o: Partial<GameOptions> = {}) => { const g = board({ level: 3, ...o }); const e = lord(g, 'boss3', 20, 10000); until(g, () => g.enemies.length === 3); return { g, e, jacks: g.enemies.filter((q) => q.def.id === 'jack') }; };
  it('there are three of him, one behind the other, and he may be any of them', () => {
    const places = new Set<number>();
    for (let seed = 1; seed <= 20; seed++) {
      const { e, jacks } = ready({ seed: seed ** 7 % 1e9 });
      const row = [e, ...jacks].sort((a, b) => a.dist - b.dist);
      expect(row[2].dist - row[0].dist).toBeCloseTo(2 * FEATS.split.gap, 0);
      places.add(row.indexOf(e));
    }
    expect(places).toEqual(new Set([0, 1, 2]));
  });
  it('the doubles are weak, walk as fast as he does and bring neither gold nor glory', () => {
    const { g, e, jacks } = ready();
    for (const j of jacks) { expect(j.maxHp).toBeCloseTo(e.maxHp * FEATS.split.hp); expect(j.speed).toBe(e.speed); }
    const { gold, kills } = g;
    g.damage(jacks[0], 1e9, 'magic', null);
    expect([g.gold, g.kills, jacks[1].dead, e.dead]).toEqual([gold, kills, false, false]);
  });
  it('they vanish with him, and by themselves after a while', () => {
    const a = ready();
    a.g.damage(a.e, 1e9, 'magic', null);
    expect(a.jacks.every((j) => j.dead)).toBe(true);
    const b = ready();
    b.e.featCd = 1e9; for (const q of b.g.enemies) q.speed = 0;
    run(b.g, FEATS.split.life + 0.5);
    expect(b.jacks.every((j) => j.dead)).toBe(true);
    expect(b.e.dead).toBe(false);
  });
  it('one that gets through costs a single flame, and none is left when he himself has got through', () => {
    const { g, e, jacks } = ready();
    const { lives } = g;
    run(g, 0.4);
    jacks[0].dist = g.level.path.length - 0.01;
    run(g, 0.1);
    expect(g.lives).toBe(lives - 1);
    g.lives = 100;
    e.dist = g.level.path.length - 0.01;
    run(g, 0.1);
    expect(jacks[1].dead).toBe(true);
    expect(g.lives).toBe(100 - ENEMIES.boss3.leak);
  });
});

describe('狂暴衝鋒', () => {
  const ready = (o: Partial<GameOptions> = {}, id: BossId = 'boss4') => { const g = board({ level: 4, ...o }); const e = lord(g, id, 12, 10000); until(g, () => !!e.feat); return { g, e }; };
  it('runs a long way along the road and throws soldiers aside', () => {
    const { g, e } = ready();
    const from = e.dist;
    until(g, () => e.feat!.stage === 'act');
    expect(g.speedOf(e)).toBe(FEATS.charge.speed);
    until(g, () => !e.feat);
    expect(e.dist - from).toBeCloseTo(FEATS.charge.length, 0);
  });
  it('hits every soldier in his way exactly once', () => {
    const g = board({ level: 4 });
    const t = g.build(1, 'barracks')!;
    for (const s of g.squads.all) s.hp = 1e6;
    t.stats = { ...t.stats, hp: 1e6 };
    run(g, 6);
    const e = lord(g, 'boss4', Math.max(7, t.rally!.dist - 6), 10000);
    const all = [...until(g, () => e.feat?.stage === 'act'), ...until(g, () => !e.feat)];
    const struck = all.flatMap((q) => (q.type === 'struck' && q.enemy === e ? q.soldiers : []));
    expect(struck.length).toBe(3);
    expect(new Set(struck).size).toBe(3);
  });
  it.each(['wind', 'act'] as const)('a stun in the %s stage stops him, and leaves him brittle', (stage) => {
    const { g, e } = ready();
    until(g, () => e.feat!.stage === stage);
    e.stunT = 0.5;
    expect(states(run(g, 0.05))).toEqual(['foiled']);
    expect(e.feat).toBeNull();
    expect(e.stunT).toBeGreaterThan(FEATS.charge.stagger - 0.1);
    expect(e.brittle).toBeGreaterThanOrEqual(FEATS.charge.brittle);
    const { dist } = e;
    run(g, 1);
    expect(e.dist).toBe(dist);
  });
  it('the ice stops him', () => {
    const { g, e } = ready({ skills: ['fire', 'ice'] });
    expect(g.useSkill('ice')).toBe(true);
    expect(states(g.takeEvents())).toContain('foiled');
    expect(e.feat).toBeNull();
  });
  it('the temple guard stops him, at the price of his own fall', () => {
    const { g, e } = ready({ skills: ['fire', 'guard'] });
    const p = g.level.path.at(e.dist + 8);
    expect(g.useSkill('guard', p.x, p.z)).toBe(true);
    const all = until(g, () => !e.feat);
    expect(states(all)).toEqual(['act', 'foiled']);
    expect(all.some((q) => q.type === 'guard' && q.state === 'broken')).toBe(true);
  });
  it('does not set out where the way to the flame is short', () => {
    const g = board({ level: 4 });
    const e = lord(g, 'boss4', g.level.path.length - FEATS.charge.room + 0.5, 10000);
    expect(states(run(g, 6))).toEqual([]);
    expect(e.dead).toBe(false);
  });
});

describe('靈魂王座', () => {
  const ready = (dead = 4) => { const g = board({ level: 5 }); const e = lord(g, 'boss5', 20, 10000); e.hp = 5000; e.phase = 9; const court = Array.from({ length: dead }, () => { const q = walker(g, 'minion1', 21); q.speed = 0; return q; }); return { g, e, court }; };
  it('drinks from the dead around him behind a shield, then gets up and goes on', () => {
    const { g, e } = ready();
    until(g, () => e.feat?.stage === 'act');
    expect(e.shield).toBeCloseTo(e.maxHp * FEATS.throne.shield);
    const { dist } = e;
    const all = until(g, () => !e.feat);
    expect(e.dist).toBe(dist);
    expect(states(all)).toEqual(['end']);
    expect(all.filter((q) => q.type === 'drink')).toHaveLength(FEATS.throne.time);
    expect(e.hp).toBeCloseTo(5000 + FEATS.throne.time * 4 * FEATS.throne.heal * e.maxHp);
    expect([e.shield, e.maxShield]).toEqual([0, 0]);
    run(g, 1);
    expect(e.dist).toBeGreaterThan(dist);
  });
  it('is broken together with his shield', () => {
    const { g, e } = ready();
    until(g, () => e.feat?.stage === 'act');
    run(g, 0.5);
    g.damage(e, e.shield + 1, 'magic', null);
    const hp = e.hp;
    expect(states(run(g, 0.1))).toEqual(['foiled']);
    expect(e.stunT).toBeGreaterThan(FEATS.throne.stagger - 0.2);
    run(g, 2);
    expect(e.hp).toBe(hp);
  });
  it('needs a court, drinks from five at most, and ends early when nobody is left', () => {
    const few = ready(FEATS.throne.least - 1);
    expect(states(run(few.g, 6))).toEqual([]);
    const many = ready(9);
    until(many.g, () => many.e.feat?.stage === 'act');
    const sip = until(many.g, () => many.e.hp > 5000).find((q) => q.type === 'drink')!;
    expect(sip.type === 'drink' && sip.from.length).toBe(FEATS.throne.most);
    const { g, e, court } = ready();
    until(g, () => e.feat?.stage === 'act');
    run(g, 0.5);
    for (const q of court) g.damage(q, 1e9, 'magic', null);
    run(g, 2.1);
    expect(e.feat).toBeNull();
    expect(e.stunT).toBe(0);
  });
  it('never heals him beyond his full strength', () => {
    const { g, e } = ready();
    e.hp = e.maxHp - 1;
    until(g, () => e.feat?.stage === 'act');
    until(g, () => !e.feat);
    expect(e.hp).toBe(e.maxHp);
  });
});

describe('the rest of the rules', () => {
  it('what is conjured up never comes with a wave, and is not counted among the enemies', () => {
    expect(ENEMY_IDS).toHaveLength(20);
    expect(ENEMY_IDS.some((id) => ENEMIES[id].kind === 'conjured')).toBe(false);
  });
  it('a phase that he reaches in the middle of a blow waits until the blow is over', () => {
    const g = board();
    harmless(g, [0, 1, 2]);
    const e = lord(g, 'boss1', beside(g, 1), 10000);
    until(g, () => !!e.feat);
    e.hp = e.maxHp * 0.6;
    expect(run(g, FEATS.slash.wind - 0.2).some((q) => q.type === 'cast')).toBe(false);
    expect(run(g, 1).some((q) => q.type === 'cast')).toBe(true);
  });
  it('a phase that he reaches on his throne is not lost, however much he drinks', () => {
    const g = board({ level: 5 });
    const e = lord(g, 'boss5', 20, 10000);
    e.phase = 0;
    for (let i = 0; i < 5; i++) walker(g, 'minion1', 20.5).speed = 0;
    until(g, () => !!e.feat);
    const line = ENEMIES.boss5.boss!.phases[0];
    e.hp = e.maxHp * (line - 0.005);
    expect(until(g, () => e.hp / e.maxHp > line).some((q) => q.type === 'cast')).toBe(false);
    expect(e.feat).not.toBeNull();
    const rest = until(g, () => !e.feat);
    expect([...rest, ...run(g, 1)].some((q) => q.type === 'cast')).toBe(true);
  });
  it('the king drinks neither from the doubles nor from the totem of another lord, and not while he is frozen', () => {
    const g = board({ level: 5 });
    const jack = lord(g, 'boss3', 20, 10000);
    until(g, () => g.enemies.filter((q) => q.lord === jack).length === 2);
    const king = walker(g, 'boss5', 20, 10000);
    expect(g.feats.court(king)).toEqual([]);
    const h = board({ level: 5 });
    const e = lord(h, 'boss5', 20, 10000);
    for (let i = 0; i < 5; i++) walker(h, 'minion1', 20.5).speed = 0;
    until(h, () => e.feat?.stage === 'act');
    e.hp = 5000;
    e.freezeT = 1.5;
    expect(run(h, 1.3).some((q) => q.type === 'drink')).toBe(false);
    expect(run(h, 1.5).some((q) => q.type === 'drink')).toBe(true);
  });
  it('nobody appears behind a guard', () => {
    for (let seed = 1; seed < 12; seed++) {
      const g = board({ level: 3, seed, skills: ['fire', 'guard'] });
      const e = lord(g, 'boss3', 20, 10000);
      until(g, () => !!e.feat);
      const p = g.level.path.at(e.dist + 2);
      g.useSkill('guard', p.x, p.z);
      const guard = g.guards[0];
      until(g, () => g.enemies.length === 3);
      for (const q of g.enemies) expect(q.dist).toBeLessThan(guard.dist);
    }
  });
  it('what he has conjured up is worth nothing: no gold, and no shorter wait for the skills', () => {
    const g = board({ level: 3 });
    g.loot.set('gravedigger', 1).set('rift', 1);
    const e = lord(g, 'boss3', 20, 10000);
    until(g, () => g.enemies.length === 3);
    run(g, 0.5);
    g.waits.fire = 30;
    const { gold } = g;
    const [a] = g.enemies.filter((q) => q.lord === e);
    g.damage(a, 1e9, 'magic', null);
    expect(a.dead).toBe(true);
    expect([g.gold, g.waits.fire]).toEqual([gold, 30]);
    g.damage(walker(g, 'minion1', 10, 5), 1e9, 'magic', null);
    expect(g.gold).toBeGreaterThan(gold);
    expect(g.waits.fire).toBeLessThan(30);
  });
  it('nothing pushes him back on his charge, but the cold alone stops him', () => {
    const g = board({ level: 4 });
    const e = lord(g, 'boss4', 12, 10000);
    until(g, () => e.feat?.stage === 'act');
    g.applyEffects(e, { knockback: 3 }, null);
    expect(e.push).toBe(0);
    e.freezeT = 0.4;
    expect(states(run(g, 0.05))).toEqual(['foiled']);
  });
  it('stunned or frozen he does not gather his strength', () => {
    const g = board();
    harmless(g, [0, 1, 2]);
    const e = lord(g, 'boss1', beside(g, 1), 10000);
    until(g, () => !!e.feat);
    const { t } = e.feat!;
    e.stunT = 1; run(g, 0.9);
    expect(e.feat!.t).toBeCloseTo(t, 1);
    e.freezeT = 1; run(g, 0.9);
    expect(e.feat!.t).toBeCloseTo(t, 1);
  });
  it('the totem is held by nobody', () => {
    const g = board({ level: 2, skills: ['fire', 'guard'] });
    const totem = walker(g, 'totem', 20);
    const p = g.level.path.at(21);
    g.useSkill('guard', p.x, p.z);
    run(g, 1);
    expect(g.guards[0].held.has(totem)).toBe(false);
    expect(g.squads.stops(totem)).toBe(false);
    expect(g.guards[0].t).toBeGreaterThan(0);
  });
  it('the game is won with the death of the lord, even if his doubles still stand', () => {
    const g = new Game({ level: 3 });
    g.wave = 9; g.callWave();
    (g as any).queue = [];
    for (let w = 0; w < 9; w++) (g as any).cleared.add(w);
    const e = lord(g, 'boss3', 20, 10000);
    until(g, () => g.enemies.filter((q) => q.def.id === 'jack').length === 2);
    g.damage(e, 1e9, 'magic', null);
    run(g, 0.2);
    expect(g.phase).toBe('won');
  });
  it.each(LEVEL_IDS)('map %i: a game saved in the middle of a blow goes on exactly as it was', (level) => {
    const g = new Game({ level, seed: 5, skills: ['ice', 'guard'] });
    const { steps } = teamPlan('', Object.entries(TEAMS[level])[0][1], level);
    let done = 0;
    let t = 0;
    g.callWave();
    while (!g.enemies.some((e) => e.feat && e.feat.t < e.feat.total / 2) && t++ < 60 * 1200) {
      for (; t % 15 === 0 && done < steps.length; done++) { const s = steps[done]; if ('build' in s ? !g.build(s.pad, s.build) : !g.upgrade(g.towerAt(s.pad)!, s.branch)) break; }
      if (g.offer) g.take(rarest(g));
      g.advance(1 / 60 + 1e-9);
    }
    expect(g.enemies.some((e) => e.feat)).toBe(true);
    const h = Game.restore(JSON.parse(JSON.stringify(g.save())))!;
    expect(h).not.toBeNull();
    for (const q of [g, h]) run(q, 12);
    const see = (q: Game) => [q.gold, q.lives, ...q.enemies.map((e) => [e.def.id, e.dist, e.hp, e.shield, e.featCd, e.feat?.id, e.feat?.t])];
    expect(see(h)).toEqual(see(g));
  });
});
