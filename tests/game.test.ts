import { describe, expect, it } from 'vitest';
import { BOSS, ENEMIES, RULES, TOWERS, TOWER_KINDS, WAVES, hpScale } from '../src/sim/config';
import { Game, type Enemy, type GameEvent } from '../src/sim/game';
import { PATH } from '../src/sim/level';
import { PLANS, playPlan, randomPlan } from './bot';

const run = (g: Game, seconds: number, each?: (e: GameEvent) => void) => {
  for (let i = 0; i < seconds * 60; i++) { g.advance(1 / 60 + 1e-9); for (const e of g.takeEvents()) each?.(e); }
};
const rich = () => { const g = new Game(); g.gold = 1e6; return g; };
/** Puts a single enemy on the board without going through a wave. */
const place = (g: Game, kind: keyof typeof ENEMIES, dist: number): Enemy => (g as any).spawn(ENEMIES[kind], 0, dist, 0, 0);
const start = (g: Game) => { g.phase = 'playing'; g.wave = 1; (g as any).queue = [{ t: 1e9, kind: 'minion', wave: 0 }]; };

describe('kills', () => {
  it('counts an enemy that burns to death for the tower that lit it', () => {
    const g = rich();
    const t = g.build(0, 'catapult')!;
    start(g);
    const e = place(g, 'minion', 10);
    e.hp = 5;
    (g as any).applyEffects(e, t.stats, t);
    t.disabledT = 1e9; // only the fire is left
    run(g, 3);
    expect(e.dead).toBe(true);
    expect([t.kills, g.kills]).toEqual([1, 1]);
  });
});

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

describe('effects', () => {
  /** One enemy that cannot die, far from any tower. */
  const target = (kind: keyof typeof ENEMIES) => {
    const g = rich();
    start(g);
    const e = place(g, kind, 5);
    e.hp = e.maxHp = 1e6;
    e.shield = 0;
    return { g, e, apply: (s: object) => (g as any).applyEffects(e, s, null) };
  };
  /** Seconds until the condition no longer holds. */
  const lasts = (g: Game, on: () => boolean) => { let n = 0; while (on() && n < 1200) { run(g, 1 / 60); n++; } return n / 60; };

  it.each([['minion', 1], ['wraith', 0.35], ['boss', 0.61]] as const)('stun and slow run out on a %s', (kind, share) => {
    const meteor = TOWERS.catapult.branches.b;
    const a = target(kind);
    a.apply(meteor);
    expect(a.g.speedOf(a.e)).toBe(0);
    expect(lasts(a.g, () => a.g.speedOf(a.e) === 0)).toBeCloseTo(meteor.stun! * share, 1);
    const ice = TOWERS.frost.levels[1];
    const b = target(kind);
    b.apply(ice);
    expect(b.g.speedOf(b.e)).toBeCloseTo(b.e.def.speed * (1 - ice.slow! * b.e.def.slowEffect));
    if (kind !== 'wraith') expect(lasts(b.g, () => b.g.speedOf(b.e) < b.e.def.speed)).toBeCloseTo(ice.slowTime!, 1);
  });
  it('burning does its damage and stops', () => {
    const s = TOWERS.catapult.branches.a;
    const { g, e, apply } = target('minion');
    apply(s);
    run(g, s.burnTime! + 2);
    expect((1e6 - e.hp) / (s.burnDps! * s.burnTime!)).toBeCloseTo(1, 1);
  });
  it('a weaker slow or burn does not prolong a stronger one', () => {
    const strong = { slow: 0.55, slowTime: 0.8, burnDps: 24, burnTime: 1 };
    const weak = { slow: 0.35, slowTime: 2, burnDps: 6, burnTime: 3 };
    const { g, e, apply } = target('minion');
    apply(strong);
    run(g, 0.5);
    apply(weak);
    expect([e.slow, e.burnDps]).toEqual([0.55, 24]);
    run(g, 0.6);
    apply(weak);
    expect([e.slow, e.burnDps]).toEqual([0.35, 6]);
  });
  it('every fourth crystal freezes', () => {
    const { g, e } = target('minion');
    const t = g.build(1, 'frost')!;
    g.upgrade(t); g.upgrade(t, 'b');
    let freezes = 0;
    let shots = 0;
    run(g, 5, (ev) => { if (ev.type === 'freeze') { freezes++; expect(e.freezeT).toBeGreaterThan(1.5); } if (ev.type === 'impact') shots++; });
    expect(freezes).toBeGreaterThan(0);
    expect(freezes).toBe(Math.floor(shots / 4));
  });
  it('burning ground hurts what stands in it, for its time only', () => {
    const { g, e } = target('minion');
    e.freezeT = 1e9;
    (g as any).zones.push({ id: 1, x: e.x, z: e.z, r: 2, dps: 10, t: 4, total: 4, tower: g.build(12, 'catapult') });
    run(g, 6);
    expect(1e6 - e.hp).toBeCloseTo(40, 0);
  });
});

describe('towers', () => {
  it('chains lose strength with every jump, the smite hits the neighbours less', () => {
    const strike = (kind: 'a' | 'b') => {
      const g = rich();
      start(g);
      const t = g.build(1, 'storm')!;
      g.upgrade(t); g.upgrade(t, kind);
      const es = [0, 1, 2].map((i) => { const e = place(g, 'minion', 10 + i); e.hp = e.maxHp = 1e6 + (i === 0 ? 1 : 0); return e; });
      (g as any).lightning(t, es[0]);
      return es.map((e) => (e.maxHp - e.hp) / t.stats.damage);
    };
    const falloff = TOWERS.storm.branches.a.chainFalloff!;
    strike('a').forEach((d, i) => expect(d).toBeCloseTo(falloff ** i));
    const [first, second] = strike('b');
    expect(first).toBeCloseTo(1);
    expect(second).toBeCloseTo(0.4);
  });
  it('a catapult cannot hit what is too close, a silenced tower does nothing', () => {
    const g = rich();
    start(g);
    const t = g.build(1, 'catapult')!;
    const e = place(g, 'minion', 5);
    e.x = t.x + 1; e.z = t.z;
    expect((g as any).inRange(t)).toHaveLength(0);
    e.x = t.x + 5;
    expect((g as any).inRange(t)).toHaveLength(1);
    t.disabledT = 2;
    let shots = 0;
    run(g, 1.9, (ev) => { if (ev.type === 'shoot') shots++; });
    expect(shots).toBe(0);
  });
  it('selling pays exactly 70%, rounded down', () => {
    for (const kind of TOWER_KINDS) for (const branch of ['a', 'b'] as const) {
      const g = rich();
      const t = g.build(0, kind)!;
      g.upgrade(t); g.upgrade(t, branch);
      expect(g.sellValue(t)).toBe(Math.floor((t.spent * 7) / 10));
    }
  });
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
  it('nothing happens after the end', () => {
    const g = new Game();
    start(g);
    g.lives = 1;
    const es = [30, 30, 5].map((d) => place(g, 'minion', d));
    es[0].dist = es[1].dist = PATH.length;
    es[2].hp = 0.01; es[2].burnT = 1; es[2].burnDps = 100;
    g.takeEvents();
    const seen: string[] = [];
    run(g, 1, (e) => seen.push(e.type));
    expect(seen).toEqual(['leak', 'end']);
  });
  it('pays the bonus of a wave once it is beaten', () => {
    const g = rich();
    g.callWave();
    (g as any).queue = [];
    const before = g.gold;
    run(g, 0.1);
    expect(g.gold).toBe(before + WAVES[0].bonus);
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
