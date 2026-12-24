import { describe, expect, it } from 'vitest';
import { BOSS, ENEMIES, RULES, TOWERS, TOWER_KINDS, WAVES, hpScale } from '../src/sim/config';
import { Game, type Enemy, type GameEvent } from '../src/sim/game';
import { PLANS, playPlan, randomPlan } from './bot';

const run = (g: Game, seconds: number, each?: (e: GameEvent) => void) => {
  for (let i = 0; i < seconds * 60; i++) { g.advance(1 / 60 + 1e-9); for (const e of g.takeEvents()) each?.(e); }
};
const rich = () => { const g = new Game(); g.gold = 1e6; return g; };
/** Puts a single enemy on the board without going through a wave. */
const place = (g: Game, kind: keyof typeof ENEMIES, dist: number): Enemy => (g as any).spawn(ENEMIES[kind], 0, dist, 0, 0);
const start = (g: Game) => { g.phase = 'playing'; g.wave = 1; (g as any).queue = [{ t: 1e9, kind: 'minion', wave: 0 }]; };

describe('economy', () => {
  it('charges for towers, refuses when poor or occupied, refunds on sale', () => {
    const g = new Game();
    const t = g.build(1, 'ballista')!;
    expect(g.gold).toBe(RULES.startGold - 100);
    expect(g.build(1, 'frost')).toBeNull();
    g.gold = 50;
    expect(g.build(2, 'frost')).toBeNull();
    expect(g.upgrade(t)).toBe(false);
    g.sell(t);
    expect(g.gold).toBe(50 + 70);
    expect(g.sell(t)).toBe(false);
    expect(g.towerAt(1)).toBeUndefined();
  });
  it('has one upgrade at level 1, two branches at level 2 and none at level 3', () => {
    for (const kind of TOWER_KINDS) for (const branch of ['a', 'b'] as const) {
      const g = rich();
      const t = g.build(0, kind)!;
      expect(g.upgrade(t, 'a')).toBe(false);
      expect(g.upgrade(t)).toBe(true);
      expect(g.upgrade(t)).toBe(false);
      expect(g.upgrade(t, branch)).toBe(true);
      expect(t.stats).toBe(TOWERS[kind].branches[branch]);
      expect(g.upgradesOf(t)).toEqual([]);
      expect(t.spent).toBe(TOWERS[kind].levels[0].cost + TOWERS[kind].levels[1].cost + TOWERS[kind].branches[branch].cost);
    }
  });
  it('pays an early-call bonus only after the first wave', () => {
    const g = new Game();
    expect(g.earlyBonus).toBe(0);
    g.callWave();
    expect(g.gold).toBe(RULES.startGold);
    expect(g.callWave()).toBe(false); // still spawning
    (g as any).queue = [];
    const before = g.gold;
    expect(g.callWave()).toBe(true);
    expect(g.gold).toBe(before + RULES.prepTime * RULES.earlyBonusPerSecond);
  });
});

describe('enemies', () => {
  it('walk the whole road and cost lives', () => {
    const g = new Game();
    g.callWave();
    let leaks = 0;
    run(g, 75, (e) => { if (e.type === 'leak') leaks++; });
    expect(leaks).toBe(WAVES[0].groups[0].count);
    expect(g.lives).toBe(RULES.lives - leaks);
  });
  it('cannot be hurt while climbing out of the ground', () => {
    const g = rich();
    start(g);
    const e: Enemy = (g as any).spawn(ENEMIES.minion, 0, 8, 0, 2);
    g.build(0, 'ballista');
    g.build(1, 'ballista');
    run(g, 1.8);
    expect(e.hp).toBe(e.maxHp);
    run(g, 3);
    expect(e.hp).toBeLessThan(e.maxHp);
  });
  it('armour halves bolts, shields soak first, magic ignores armour', () => {
    const g = rich();
    start(g);
    const w = place(g, 'warrior', 10);
    const dmg = (a: number, type: string, pierce = 0) => (g as any).damage(w, a, type, null, pierce);
    dmg(90, 'physical');
    expect(w.shield).toBe(0);
    expect(w.hp).toBe(w.maxHp);
    dmg(40, 'physical');
    expect(w.hp).toBeCloseTo(w.maxHp - 20);
    dmg(40, 'magic');
    expect(w.hp).toBeCloseTo(w.maxHp - 60);
    dmg(50, 'physical', 0.8);
    expect(w.hp).toBeCloseTo(w.maxHp - 60 - 45);
  });
  it('wraiths ignore slows, others do not', () => {
    const g = rich();
    start(g);
    const a = place(g, 'wraith', 10);
    const b = place(g, 'minion', 10);
    for (const e of [a, b]) (g as any).applyEffects(e, TOWERS.frost.levels[0]);
    expect(g.speedOf(a)).toBeCloseTo(ENEMIES.wraith.speed);
    expect(g.speedOf(b)).toBeCloseTo(ENEMIES.minion.speed * 0.65);
  });
  it('a mage raises the fallen once, and the raised give no gold', () => {
    const g = rich();
    start(g);
    place(g, 'mage', 12);
    const m = place(g, 'minion', 13);
    (g as any).damage(m, 1e5, 'magic', null);
    const revived: Enemy[] = [];
    run(g, 8, (e) => { if (e.type === 'spawn' && e.revived) revived.push(e.enemy); });
    expect(revived).toHaveLength(1);
    expect(revived[0].maxHp).toBeCloseTo(ENEMIES.minion.hp * hpScale(0, 'minion'));
    const gold = g.gold;
    (g as any).damage(revived[0], 1e5, 'magic', null);
    expect(g.gold).toBe(gold);
    let again = 0;
    run(g, 14, (e) => { if (e.type === 'spawn' && e.revived) again++; });
    expect(again).toBe(0);
  });
  it('the boss summons and silences nearby towers once per phase', () => {
    const g = rich();
    start(g);
    const near = g.build(1, 'frost')!;
    const far = g.build(12, 'frost')!;
    const boss = place(g, 'boss', 10);
    (g as any).damage(boss, boss.maxHp * 0.55, 'magic', null); // 0.2 resist -> 56% left: only the first phase
    g.takeEvents(); // the boss's own arrival
    let summoned = 0;
    let roars = 0;
    run(g, BOSS.castTime + 0.1, (e) => { if (e.type === 'spawn') summoned++; if (e.type === 'roar') roars++; });
    expect([summoned, roars]).toEqual([BOSS.summon, 1]);
    expect(near.disabledT).toBeGreaterThan(4);
    expect(far.disabledT).toBe(0);
  });
});

describe('towers', () => {
  it('every tower and branch can hurt a passing minion', () => {
    for (const kind of TOWER_KINDS) for (const branch of [null, 'a', 'b'] as const) {
      const g = rich();
      start(g);
      const t = g.build(1, kind)!;
      if (branch) { g.upgrade(t); g.upgrade(t, branch); }
      const e = place(g, 'minion', 2);
      e.hp = e.maxHp = 1e6;
      run(g, 14);
      expect(e.hp, `${kind} ${branch}`).toBeLessThan(1e6 - 30);
    }
  });
  it('lightning never strikes the same enemy twice in one chain', () => {
    const g = rich();
    start(g);
    g.build(1, 'storm');
    for (let i = 0; i < 6; i++) { const e = place(g, 'minion', 6 + i * 0.8); e.hp = e.maxHp = 1e6; }
    const chains: number[][] = [];
    run(g, 5, (e) => { if (e.type === 'chain') chains.push(e.points.map((p) => p.id)); });
    expect(chains.length).toBeGreaterThan(1);
    for (const c of chains) { expect(new Set(c).size).toBe(c.length); expect(c.length).toBe(3); }
  });
  it('a sold tower with a shot in the air does not break anything', () => {
    const g = rich();
    start(g);
    const t = g.build(1, 'catapult')!;
    place(g, 'minion', 6).hp = 1e6;
    while (!g.projectiles.length) run(g, 0.05);
    g.sell(t);
    run(g, 3);
    expect(g.projectiles).toHaveLength(0);
  });
});

describe('game flow and difficulty', () => {
  it('is independent of the frame rate', () => {
    const play = (dt: number) => {
      const g = new Game(5);
      g.build(1, 'ballista'); g.build(4, 'frost'); g.callWave();
      for (let t = 0; t < 40; t += dt) g.advance(dt);
      return [g.kills, g.lives, g.gold];
    };
    expect(play(1 / 30)).toEqual(play(1 / 240));
  });
  it('losing and winning end the game exactly once', () => {
    const r = playPlan(PLANS.nothing);
    expect(r.won).toBe(false);
    expect(r.lives).toBe(0);
    const g = new Game();
    g.callWave();
    let ends = 0;
    run(g, 200, (e) => { if (e.type === 'end') ends++; });
    expect(ends).toBe(1);
    expect(g.build(3, 'ballista')).toBeNull();
    expect(g.callWave()).toBe(false);
  });
  it('a sound plan wins, one tower type or no upgrades does not', () => {
    expect(playPlan(PLANS.balanced).won).toBe(true);
    expect(playPlan(PLANS.balanced, 3, true).won).toBe(true);
    expect(playPlan(PLANS.ballistaOnly).won).toBe(false);
    expect(playPlan(PLANS.noUpgrades).won).toBe(false);
  });
  it('careless play wins sometimes but not usually', () => {
    const n = 60;
    const wins = Array.from({ length: n }, (_, i) => playPlan(randomPlan(i + 1, 0.6), i + 1)).filter((r) => r.won).length;
    expect(wins / n).toBeGreaterThan(0.2);
    expect(wins / n).toBeLessThan(0.6);
  }, 60000);
});
