import { describe, expect, it } from 'vitest';
import { BRANCHES, DIFFICULTIES, ENEMIES, ENEMY_IDS, FORMS, RULES, SKILLS, TOWERS, TOWER_KINDS, hpScale, statsOf, type Branch, type EnemyId, type TowerKind } from '../src/sim/config';
import { Game, type Enemy, type GameEvent, type GameOptions, type Tower } from '../src/sim/game';
import { LEVELS } from '../src/sim/levels';

/** Lets time pass. Whatever there is to choose on the way is left lying there: see loot.test.ts. */
const run = (g: Game, seconds: number, each?: (e: GameEvent) => void) => {
  for (let i = 0; i < seconds * 60; i++) { (g as any).owed = 0; g.offer = null; g.advance(1 / 60 + 1e-9); for (const e of g.takeEvents()) each?.(e); }
};
const rich = (o: Partial<GameOptions> = {}) => { const g = new Game(o); g.gold = 1e6; return g; };
/** Puts a single enemy on the board without going through a wave. */
const place = (g: Game, id: EnemyId, dist: number): Enemy => (g as any).spawn(ENEMIES[id], 0, dist, 0, 0);
/** The same, but it stands still and cannot die. */
const dummy = (g: Game, id: EnemyId, dist: number): Enemy => { const e = place(g, id, dist); e.hp = e.maxHp = 1e6; e.shield = 0; e.speed = 0; return e; };
const start = (g: Game) => { g.phase = 'playing'; g.wave = 1; (g as any).queue = [{ t: 1e9, enemy: 'minion1', wave: 0 }]; };
const board = (o: Partial<GameOptions> = {}) => { const g = rich(o); start(g); return g; };
const hurt = (g: Game, e: Enemy, amount: number, type = 'magic', pierce = 0) => (g as any).damage(e, amount, type, null, pierce);
const final = (g: Game, pad: number, kind: TowerKind, branch: Branch): Tower => { const t = g.build(pad, kind)!; g.upgrade(t, branch); g.upgrade(t, branch); return t; };
const lost = (e: Enemy) => e.maxHp - e.hp;

describe('kills', () => {
  it('counts an enemy that burns or is poisoned to death for the tower that did it', () => {
    for (const kind of ['catapult', 'poison'] as const) {
      const g = board();
      const t = g.build(0, kind)!;
      const e = place(g, 'minion1', 10);
      e.hp = 5;
      (g as any).applyEffects(e, t.stats, t);
      t.disabledT = 1e9; // only the fire or poison is left
      run(g, 3);
      expect(e.dead).toBe(true);
      expect([t.kills, g.kills]).toEqual([1, 1]);
      expect(t.dealt).toBeCloseTo(5);
    }
  });
});

describe('economy', () => {
  it('charges for towers, refuses when poor or occupied, refunds on sale', () => {
    const g = new Game();
    const t = g.build(1, 'ballista')!;
    expect(g.gold).toBe(LEVELS[1].startGold - 100);
    expect(g.build(1, 'frost')).toBeNull();
    g.gold = 50;
    expect(g.build(2, 'frost')).toBeNull();
    expect(g.build(99, 'frost')).toBeNull();
    expect(g.upgrade(t, 'a')).toBe(false);
    g.sell(t);
    expect(g.gold).toBe(50 + 70);
    expect(g.sell(t)).toBe(false);
    expect(g.upgrade(t, 'a')).toBe(false);
    expect(g.towerAt(1)).toBeUndefined();
  });
  it('has three paths at level 1, keeps to the chosen one at level 2 and ends at level 3; selling pays 70% rounded down', () => {
    for (const kind of TOWER_KINDS) for (const branch of BRANCHES) {
      const g = rich();
      const t = g.build(0, kind)!;
      const { base, paths: { [branch]: [second, third] } } = TOWERS[kind];
      expect(g.upgradesOf(t).map((o) => o.branch)).toEqual(['a', 'b', 'c']);
      expect(g.upgrade(t)).toBe(false); // a path has to be chosen
      expect(g.upgrade(t, branch)).toBe(true);
      expect([t.level, t.branch]).toEqual([2, branch]);
      expect(t.stats).toBe(second);
      expect(g.upgradesOf(t)).toEqual([{ branch, stats: third }]);
      for (const other of BRANCHES) if (other !== branch) expect(g.upgrade(t, other), 'no way to another path').toBe(false);
      expect(g.upgrade(t)).toBe(true);
      expect([t.level, t.branch]).toEqual([3, branch]);
      expect(t.stats).toBe(third);
      expect(g.upgradesOf(t)).toEqual([]);
      expect(g.upgrade(t)).toBe(false);
      expect(t.spent).toBe(base.cost + second.cost + third.cost);
      expect(g.sellValue(t)).toBe(Math.floor((t.spent * 7) / 10));
    }
  });
  it('pays an early-call bonus only after the first wave', () => {
    const g = new Game();
    expect(g.earlyBonus).toBe(0);
    g.callWave();
    expect(g.gold).toBe(LEVELS[1].startGold);
    expect(g.callWave()).toBe(false); // still spawning
    (g as any).queue = [];
    const before = g.gold;
    expect(g.callWave()).toBe(true);
    expect(g.gold).toBe(before + RULES.prepTime * RULES.earlyBonusPerSecond);
  });
});

describe('config', () => {
  it('there are eleven towers, the musket has the longest range', () => {
    expect(TOWER_KINDS).toHaveLength(11);
    for (const level of [1, 2, 3]) {
      const reach = (k: TowerKind) => FORMS.filter(([l]) => l === level).map(([l, b]) => statsOf(k, l, b).range);
      for (const k of TOWER_KINDS) if (k !== 'musket') expect(Math.max(...reach(k)), `${k} ${level}`).toBeLessThan(Math.min(...reach('musket')));
    }
  });
  it('all 77 forms have a name and a description of their own, and level 3 of a path is stronger than level 2', () => {
    const all = TOWER_KINDS.flatMap((k) => FORMS.map(([l, b]) => statsOf(k, l, b)));
    expect(new Set(all.map((s) => s.name)).size).toBe(77);
    expect(new Set(all.map((s) => s.desc)).size).toBe(77);
    for (const k of TOWER_KINDS) for (const b of BRANCHES) {
      const [second, third] = TOWERS[k].paths[b];
      const rate = (s: typeof second) => (s.damage * (s.volley ?? 1) * (s.beams ?? 1) * (s.rampMax ?? 1) + (s.poisonDps ?? 0) * s.poisonTime! || s.damage * (s.volley ?? 1)) / s.cooldown;
      expect(rate(third), `${k} ${b}`).toBeGreaterThan(rate(second) * 1.3);
      expect(third.range, `${k} ${b}`).toBeGreaterThan(second.range);
      expect(third.attack).toBe(second.attack);
      expect(third.targeting).toBe(second.targeting);
      for (const f of ['pierce', 'stun', 'slow', 'volley', 'brittle', 'bounty', 'haste', 'zoneTime', 'plague', 'acid', 'chain', 'beams', 'knockback', 'splash'] as const) expect(third[f] ?? 0, `${k} ${b} ${f}`).toBeGreaterThanOrEqual(second[f] ?? 0);
    }
  });
  it('the musket pays for its reach: less damage per gold than the ballista at every level, but every shot does more', () => {
    const rate = (kind: TowerKind, level: number, branch: Branch | null) => {
      const s = statsOf(kind, level, branch);
      let cost = 0;
      for (let l = 1; l <= level; l++) cost += statsOf(kind, l, branch).cost;
      return (s.damage * (s.volley ?? 1)) / s.cooldown / cost;
    };
    for (const [level, branch] of FORMS) {
      const label = `${level}${branch ?? ''}`, musket = statsOf('musket', level, branch), ballista = statsOf('ballista', level, branch);
      expect(rate('musket', level, branch), label).toBeLessThan(rate('ballista', level, branch) * 0.92);
      expect(musket.damage, label).toBeGreaterThan(ballista.damage * 1.5);
      expect(musket.cooldown, label).toBeGreaterThan(ballista.cooldown * 1.5);
    }
    expect(TOWERS.musket.base.damage).toBeGreaterThanOrEqual(ENEMIES.minion1.hp); // one shot is enough for the weakest enemy
  });
  it('there are 15 ordinary enemies and 5 bosses, each with its own name and description', () => {
    expect(ENEMY_IDS).toHaveLength(20);
    expect(new Set(ENEMY_IDS.map((id) => ENEMIES[id].name)).size).toBe(20);
    expect(new Set(ENEMY_IDS.map((id) => ENEMIES[id].desc)).size).toBe(20);
  });
  it('descriptions quote the numbers the rules use', () => {
    const quoted = (text: string, n: number) => expect(text).toContain(String(Math.round(n * 1000) / 1000));
    for (const k of TOWER_KINDS) for (const [l, b] of FORMS) {
      const s = statsOf(k, l, b);
      if (s.pierce && /無視 \d/.test(s.desc)) quoted(s.desc, s.pierce * 100);
      if (s.slow && /減速/.test(s.desc)) quoted(s.desc, s.slow * 100);
      if (s.chain) quoted(s.desc, s.chain);
      if (s.volley && /\d 顆/.test(s.desc)) quoted(s.desc, s.volley);
      if (s.freezeEvery) { quoted(s.desc, s.freezeEvery); quoted(s.desc, s.freezeTime!); }
      if (s.stun) quoted(s.desc, s.stun);
      if (s.zoneTime) quoted(s.desc, s.zoneTime);
      if (s.poisonStacks && /最多疊/.test(s.desc)) quoted(s.desc, s.poisonStacks);
      if (s.acid) quoted(s.desc, s.acid * 100);
      if (s.frenzy) quoted(s.desc, 1 + s.frenzy);
      if (s.beams) quoted(s.desc, s.beams);
      if (s.brittle) quoted(s.desc, s.brittle * 100);
      if (s.brittle && /變脆 \d/.test(s.desc)) quoted(s.desc, s.brittleTime!);
      if (s.bounty) { quoted(s.desc, s.bounty * 100); quoted(s.desc, s.bountyTime!); }
      if (s.haste) quoted(s.desc, s.haste * 100);
      if (s.chain && /減弱 \d/.test(s.desc)) quoted(s.desc, (1 - s.chainFalloff!) * 100);
      if (s.rampMax && /\d 倍/.test(s.desc)) { quoted(s.desc, s.rampMax); quoted(s.desc, s.rampTime!); }
    }
    for (const id of ENEMY_IDS) {
      const e = ENEMIES[id];
      if (/抵擋 \d+%/.test(e.desc)) quoted(e.desc, e.armor * 100);
      if (/扣 \d/.test(e.desc)) quoted(e.desc, e.leak);
      if (/復活 \d/.test(e.desc)) quoted(e.desc, e.raise!.count);
    }
    for (const d of Object.values(DIFFICULTIES)) quoted(d.desc, d.lives);
  });
});

describe('enemies', () => {
  it('walk the whole road and cost lives', () => {
    const g = new Game();
    g.callWave();
    let leaks = 0;
    run(g, 75, (e) => { if (e.type === 'leak') leaks++; });
    expect(leaks).toBe(LEVELS[1].waves[0].groups[0].count);
    expect(g.lives).toBe(20 - leaks);
  });
  it('cannot be hurt while climbing out of the ground', () => {
    const g = board();
    const e: Enemy = (g as any).spawn(ENEMIES.minion1, 0, 8, 0, 2);
    g.build(0, 'ballista');
    g.build(1, 'ballista');
    run(g, 1.8);
    expect(e.hp).toBe(e.maxHp);
    run(g, 3);
    expect(e.hp).toBeLessThan(e.maxHp);
  });
  it('armour halves bolts, shields soak first, magic ignores armour', () => {
    const g = board();
    const w = place(g, 'warrior1', 10);
    hurt(g, w, 90, 'physical');
    expect(w.shield).toBe(0);
    expect(w.hp).toBe(w.maxHp);
    hurt(g, w, 40, 'physical');
    expect(lost(w)).toBeCloseTo(20);
    hurt(g, w, 40);
    expect(lost(w)).toBeCloseTo(60);
    hurt(g, w, 50, 'physical', 0.8);
    expect(lost(w)).toBeCloseTo(60 + 45);
  });
  it('wraiths ignore slows, others do not', () => {
    const g = board();
    const a = place(g, 'wraith1', 10);
    const b = place(g, 'minion1', 10);
    for (const e of [a, b]) (g as any).applyEffects(e, TOWERS.frost.base, null);
    expect(g.speedOf(a)).toBeCloseTo(ENEMIES.wraith1.speed);
    expect(g.speedOf(b)).toBeCloseTo(ENEMIES.minion1.speed * 0.65);
  });
  it('a mage raises the fallen once, and the raised give no gold', () => {
    const g = board();
    place(g, 'mage1', 12);
    const m = place(g, 'minion2', 13);
    hurt(g, m, 1e5);
    const revived: Enemy[] = [];
    run(g, 8, (e) => { if (e.type === 'spawn' && e.revived) revived.push(e.enemy); });
    expect(revived).toHaveLength(1);
    expect(revived[0].def).toBe(ENEMIES.minion2);
    expect(revived[0].maxHp).toBeCloseTo(ENEMIES.minion2.hp * hpScale(0, 'minion'));
    const gold = g.gold;
    hurt(g, revived[0], 1e5);
    expect(g.gold).toBe(gold);
    let again = 0;
    run(g, 14, (e) => { if (e.type === 'spawn' && e.revived) again++; });
    expect(again).toBe(0);
  });
  it.each(['boss1', 'boss2', 'boss3', 'boss4', 'boss5'] as const)('%s summons and silences nearby towers once per phase', (id) => {
    const g = board();
    const near = g.build(1, 'frost')!;
    const far = g.build(12, 'frost')!;
    const boss = place(g, id, 10);
    const { phases, summon, castTime, disableTime } = boss.def.boss!;
    boss.hp = boss.maxHp * (phases[0] - 0.01); // only the first phase
    g.takeEvents(); // the boss's own arrival
    const summoned: string[] = [];
    let roars = 0;
    run(g, castTime + 0.1, (e) => { if (e.type === 'spawn') summoned.push(e.enemy.def.id); if (e.type === 'roar') { roars++; expect(e.towers).toEqual([near]); } });
    expect([summoned, roars]).toEqual([summon, 1]);
    expect(near.disabledT).toBeGreaterThan(disableTime - 0.3);
    expect(far.disabledT).toBe(0);
  });
});

describe('effects', () => {
  /** One enemy that cannot die, far from any tower. */
  const target = (id: EnemyId) => {
    const g = board();
    const e = place(g, id, 5);
    e.hp = e.maxHp = 1e6;
    e.shield = 0;
    return { g, e, apply: (s: object, t: Tower | null = null) => (g as any).applyEffects(e, s, t) };
  };
  /** Seconds until the condition no longer holds. */
  const lasts = (g: Game, on: () => boolean) => { let n = 0; while (on() && n < 1200) { run(g, 1 / 60); n++; } return n / 60; };

  it.each([['minion1', 1], ['wraith1', 0.35], ['boss1', 0.61]] as const)('stun and slow run out on a %s', (id, share) => {
    const meteor = TOWERS.catapult.paths.b[1];
    const a = target(id);
    a.apply(meteor);
    expect(a.g.speedOf(a.e)).toBe(0);
    expect(lasts(a.g, () => a.g.speedOf(a.e) === 0)).toBeCloseTo(meteor.stun! * share, 1);
    const ice = TOWERS.frost.paths.b[0];
    const b = target(id);
    b.apply(ice);
    expect(b.g.speedOf(b.e)).toBeCloseTo(b.e.def.speed * (1 - ice.slow! * b.e.def.slowEffect));
    if (id !== 'wraith1') expect(lasts(b.g, () => b.g.speedOf(b.e) < b.e.def.speed)).toBeCloseTo(ice.slowTime!, 1);
  });
  it('burning does its damage and stops', () => {
    const s = TOWERS.catapult.paths.a[1];
    const { g, e, apply } = target('minion1');
    apply(s);
    run(g, s.burnTime! + 2);
    expect(lost(e) / (s.burnDps! * s.burnTime!)).toBeCloseTo(1, 1);
  });
  it('a weaker slow or burn does not prolong a stronger one', () => {
    const strong = { slow: 0.55, slowTime: 0.8, burnDps: 24, burnTime: 1 };
    const weak = { slow: 0.35, slowTime: 2, burnDps: 6, burnTime: 3 };
    const { g, e, apply } = target('minion1');
    apply(strong);
    run(g, 0.5);
    apply(weak);
    expect([e.slow, e.burnDps]).toEqual([0.55, 24]);
    run(g, 0.6);
    apply(weak);
    expect([e.slow, e.burnDps]).toEqual([0.35, 6]);
  });
  it('every n-th crystal freezes', () => {
    const { g, e } = target('minion1');
    const { freezeEvery, freezeTime } = final(g, 1, 'frost', 'b').stats;
    let freezes = 0;
    let shots = 0;
    run(g, 6, (ev) => { if (ev.type === 'freeze') { freezes++; expect(e.freezeT).toBeGreaterThan(freezeTime! - 0.1); } if (ev.type === 'impact') shots++; });
    expect(freezes).toBeGreaterThan(0);
    expect(freezes).toBe(Math.floor(shots / freezeEvery!));
  });
  it('burning ground hurts what stands in it, for its time only', () => {
    const { g, e } = target('minion1');
    e.freezeT = 1e9;
    (g as any).zones.push({ id: 1, x: e.x, z: e.z, r: 2, dps: 10, t: 4, total: 4, tower: g.build(12, 'catapult'), poison: null, doseT: 0 });
    run(g, 6);
    expect(lost(e)).toBeCloseTo(40, 0);
  });
  it('poison stacks up to its limit, ignores armour and runs out', () => {
    const s = TOWERS.poison.base;
    const { g, e, apply } = target('warrior3');
    for (let i = 0; i < 9; i++) apply(s);
    expect(e.poison).toHaveLength(s.poisonStacks!);
    run(g, s.poisonTime! + 1);
    expect(lost(e) / (s.poisonDps! * s.poisonTime! * s.poisonStacks!)).toBeCloseTo(1, 1);
    expect(e.poison).toHaveLength(0);
  });
  it('a full set of poison is refreshed, and strong doses replace weak ones but not the other way round', () => {
    const { g, e, apply } = target('minion1');
    const weak = { poisonDps: 5, poisonTime: 6, poisonStacks: 2 };
    apply(weak); apply(weak);
    run(g, 3);
    apply(weak);
    expect(e.poison.map((p) => Math.round(p.t)).sort()).toEqual([3, 6]);
    apply({ ...weak, poisonDps: 20 });
    expect(e.poison.map((p) => p.dps).sort((a, b) => a - b)).toEqual([5, 20]);
    apply({ ...weak, poisonDps: 1 });
    expect(e.poison.map((p) => p.dps).sort((a, b) => a - b)).toEqual([5, 20]);
  });
  it('the poisoned dead cannot be raised', () => {
    const g = board();
    place(g, 'mage1', 12);
    const m = place(g, 'minion1', 13);
    (g as any).applyEffects(m, TOWERS.poison.base, null);
    hurt(g, m, 1e5);
    let raised = 0;
    run(g, 9, (e) => { if (e.type === 'spawn' && e.revived) raised++; });
    expect(raised).toBe(0);
  });
  it('plague jumps to the neighbours of the fallen, ordinary poison does not', () => {
    for (const [branch, spreads] of [['a', true], ['b', false]] as const) {
      const g = board();
      const s = TOWERS.poison.paths[branch][1];
      const [first, near, far] = [10, 11.5, 22].map((d) => dummy(g, 'minion1', d));
      (g as any).applyEffects(first, s, null);
      hurt(g, first, 1e7);
      expect(first.dead).toBe(true);
      expect(near.poison.length > 0, branch).toBe(spreads);
      expect(far.poison).toHaveLength(0);
      if (spreads) expect(near.poison[0].dps).toBe(s.poisonDps);
    }
  });
  it('acid takes armour away and melts shields twice as fast', () => {
    const acid = TOWERS.poison.paths.b[1];
    const g = board();
    const w = place(g, 'warrior1', 10);
    w.poison = [{ dps: 0, t: 5, by: null, plague: 0, acid: acid.acid! }];
    hurt(g, w, w.shield / 2, 'physical');
    expect(w.shield).toBeCloseTo(0);
    expect(w.hp).toBe(w.maxHp);
    hurt(g, w, 100, 'physical');
    expect(lost(w)).toBeCloseTo(100 * (1 - (0.5 - acid.acid!)));
  });
  it('knockback throws back along the road, then the enemy stands firm for a while; heavy ones move less', () => {
    const s = { knockback: 2 };
    const { g, e, apply } = target('minion1');
    e.speed = 0;
    const from = (e.dist = 20);
    apply(s);
    expect(g.speedOf(e)).toBe(0);
    run(g, 0.5);
    expect(e.dist).toBeCloseTo(from - 2);
    apply(s);
    run(g, 0.5);
    expect(e.dist).toBeCloseTo(from - 2);
    run(g, RULES.knockbackPause);
    apply(s);
    run(g, 0.5);
    expect(e.dist).toBeCloseTo(from - 4);
    const b = target('boss4');
    b.e.speed = 0;
    b.e.dist = 20;
    b.apply(s);
    run(b.g, 0.5);
    expect(b.e.dist).toBeCloseTo(20 - 2 * ENEMIES.boss4.push);
    const c = target('minion1');
    c.e.speed = 0;
    c.e.dist = 0.5;
    c.apply(s);
    run(c.g, 0.5);
    expect(c.e.dist).toBe(0);
  });
});

describe('towers', () => {
  it('chains lose strength with every jump, the smite hits the neighbours less', () => {
    const strike = (branch: Branch, fire: string) => {
      const g = board();
      const t = final(g, 1, 'storm', branch);
      const es = [0, 1, 2].map((i) => dummy(g, 'minion1', 10 + i));
      (g as any)[fire](t, es[0]);
      return es.map((e) => lost(e) / t.stats.damage);
    };
    strike('a', 'chain').forEach((d, i) => expect(d).toBeCloseTo(TOWERS.storm.paths.a[1].chainFalloff! ** i));
    const [first, second] = strike('b', 'smite');
    expect(first).toBeCloseTo(1);
    expect(second).toBeCloseTo(0.4);
  });
  it('a catapult cannot hit what is too close, a silenced tower does nothing', () => {
    const g = board();
    const t = g.build(1, 'catapult')!;
    const e = place(g, 'minion1', 5);
    e.x = t.x + 1; e.z = t.z;
    expect((g as any).inRange(t)).toHaveLength(0);
    e.x = t.x + 5;
    expect((g as any).inRange(t)).toHaveLength(1);
    t.disabledT = 2;
    let shots = 0;
    run(g, 1.9, (ev) => { if (ev.type === 'shoot') shots++; });
    expect(shots).toBe(0);
  });
  it('every tower and branch can hurt a passing minion, and its damage is counted', () => {
    for (const kind of TOWER_KINDS) for (const [level, branch] of FORMS) {
      const g = board();
      const t = g.build(1, kind)!;
      while (t.level < level) g.upgrade(t, branch);
      const e = place(g, 'minion1', 2);
      e.hp = e.maxHp = 1e6;
      run(g, 14);
      expect(e.hp, `${kind} ${level}${branch}`).toBeLessThan(1e6 - 30);
      expect(t.dealt, `${kind} ${level}${branch}`).toBeCloseTo(lost(e), 3);
      expect(t.shots).toBeGreaterThan(0);
    }
  });
  it('stunned enemies stand firm for a while, but the player\'s own fire always stuns', () => {
    const g = board();
    const e = dummy(g, 'minion1', 10);
    const t = g.build(12, 'musket')!;
    const s = TOWERS.musket.paths.c[1];
    (g as any).applyEffects(e, s, t);
    expect(e.stunT).toBeCloseTo(s.stun!);
    run(g, s.stun! + 0.1);
    (g as any).applyEffects(e, s, t);
    expect(e.stunT).toBe(0);
    (g as any).applyEffects(e, SKILLS.fire, null);
    expect(e.stunT).toBeCloseTo(SKILLS.fire.stun);
    run(g, SKILLS.fire.stun + RULES.stunPause + 0.1);
    (g as any).applyEffects(e, s, t);
    expect(e.stunT).toBeCloseTo(s.stun!);
  });
  it('a short stun does not keep out a longer one, but a longer one keeps out the short', () => {
    const g = board();
    const [a, b] = [dummy(g, 'minion1', 10), dummy(g, 'minion1', 10)];
    const t = g.build(12, 'storm')!;
    const [short, long] = [TOWERS.storm.paths.c[0], TOWERS.catapult.paths.b[1]];
    (g as any).applyEffects(a, short, t);
    (g as any).applyEffects(b, long, t);
    run(g, long.stun! + 0.1);
    (g as any).applyEffects(a, long, t);
    (g as any).applyEffects(b, short, t);
    expect(a.stunT).toBeCloseTo(long.stun!);
    expect(b.stunT).toBe(0);
    run(g, long.stun! + 0.1);
    (g as any).applyEffects(a, long, t);
    expect(a.stunT).toBe(0);
  });
  it('whom the silver bolt fells stays down', () => {
    for (const [branch, raised] of [['c', 0], ['b', 1]] as const) {
      const g = board();
      const t = final(g, 12, 'ballista', branch);
      t.disabledT = 1e9;
      place(g, 'mage1', 12);
      (g as any).damage(place(g, 'minion1', 13), 1e5, 'magic', t);
      let n = 0;
      run(g, 9, (e) => { if (e.type === 'spawn' && e.revived) n++; });
      expect(n, branch).toBe(raised);
    }
  });
  it('buckshot stays in its cone and all of it hits a single target', () => {
    const g = board();
    const t = final(g, 1, 'cannon', 'c');
    t.disabledT = 1e9;
    const at = (degrees: number, r: number) => { const e = dummy(g, 'minion1', 10); e.x = t.x + Math.cos((degrees * Math.PI) / 180) * r; e.z = t.z + Math.sin((degrees * Math.PI) / 180) * r; return e; };
    const near = at(180, 4), left = at(180 - t.stats.cone! + 2, 4), outside = at(180 + t.stats.cone! + 2, 4), behind = at(0, 4);
    near.dist = 11; // the first on the road is aimed at; the seam of the angles at 180 degrees must not matter
    (g as any).place = () => {};
    const count = (aim: Enemy[]) => { const got = new Map<Enemy | null, number>(); g.takeEvents(); t.disabledT = 0; t.cooldown = 0; g.advance(1 / 60 + 1e-9); t.disabledT = 1e9; for (const e of g.takeEvents()) if (e.type === 'shoot') got.set(e.projectile.target, (got.get(e.projectile.target) ?? 0) + 1); return aim.map((e) => got.get(e) ?? 0); };
    expect(count([near, left, outside, behind])).toEqual([4, 4, 0, 0]);
    run(g, 2);
    left.x = 1000;
    expect(count([near, left, outside, behind])).toEqual([8, 0, 0, 0]);
  });
  it('a volley of stones comes down one behind the other along the road', () => {
    const g = board();
    const t = final(g, 1, 'catapult', 'c');
    const e = dummy(g, 'minion1', 20);
    (g as any).lob(t, e, 0); (g as any).lob(t, e, 1); (g as any).lob(t, e, 2);
    const [p, q, r] = g.projectiles.map(({ tx, tz }) => ({ tx, tz }));
    const road = (d: number) => g.level.path.at(d);
    for (const [shot, d] of [[p, 20 - t.stats.spread!], [q, 20], [r, 20 + t.stats.spread!]] as const) expect(Math.hypot(shot.tx - road(d).x, shot.tz - road(d).z)).toBeLessThan(0.01);
    const h = board();
    final(h, 1, 'catapult', 'c');
    dummy(h, 'minion1', 12);
    const slots: number[] = [];
    run(h, 0.6, (ev) => { if (ev.type === 'shoot') slots.push(ev.projectile.slot); });
    expect(slots).toEqual([0, 1, 2]);
  });
  it('brittle enemies take more from everything, for its time only, and a weaker crack does not replace a stronger one', () => {
    const g = board();
    const e = dummy(g, 'minion1', 10);
    const [weak, strong] = TOWERS.frost.paths.c;
    (g as any).applyEffects(e, strong, null);
    (g as any).applyEffects(e, weak, null);
    hurt(g, e, 100);
    expect(lost(e)).toBeCloseTo(100 * (1 + strong.brittle!));
    run(g, strong.brittleTime! + 0.1);
    const before = lost(e);
    hurt(g, e, 100);
    expect(lost(e) - before).toBeCloseTo(100);
  });
  it('marked enemies pay more, whoever fells them; the raised still pay nothing', () => {
    const { bounty, bountyTime } = TOWERS.arcane.paths.c[1];
    const g = board();
    const pay = (e: Enemy) => { const gold = g.gold; hurt(g, e, 1e6); return g.gold - gold; };
    const mark = (e: Enemy) => (g as any).applyEffects(e, { bounty, bountyTime }, null);
    const a = place(g, 'warrior1', 10), b = place(g, 'warrior1', 10), c = place(g, 'warrior1', 10);
    mark(a); mark(b); mark(c);
    expect(pay(a)).toBe(Math.round(ENEMIES.warrior1.reward * (1 + bounty!)));
    c.revived = true;
    expect(pay(c)).toBe(0);
    run(g, bountyTime! + 0.1);
    expect(pay(b)).toBe(ENEMIES.warrior1.reward);
    expect(Number.isInteger(g.gold)).toBe(true);
  });
  it('the missile that marks an enemy and fells it at once is paid for as well', () => {
    const g = board();
    const t = final(g, 1, 'arcane', 'c');
    const at = Array.from({ length: 80 }, (_, d) => d).find((d) => { const p = g.level.path.at(d); return Math.hypot(p.x - t.x, p.z - t.z) < t.stats.range - 2; })!;
    const e = place(g, 'warrior1', at);
    e.speed = 0; e.shield = 0; e.hp = 1;
    const paid: number[] = [];
    run(g, 4, (x) => { if (x.type === 'death') paid.push(x.reward); });
    expect(paid).toEqual([Math.round(ENEMIES.warrior1.reward * (1 + t.stats.bounty!))]);
  });
  it('a blessing speeds up the others within its range, once, and not while silenced', () => {
    const g = board();
    const holy = final(g, 1, 'holy', 'c');
    const others = g.level.pads.map((_, i) => i).filter((i) => i !== 1).map((i) => g.build(i, 'ballista')!);
    const near = others.filter((t) => Math.hypot(t.x - holy.x, t.z - holy.z) <= holy.stats.range);
    const far = others.filter((t) => !near.includes(t));
    expect(near.length).toBeGreaterThan(0);
    expect(far.length).toBeGreaterThan(0);
    for (const t of near) expect(g.hasteOf(t)).toBe(holy.stats.haste);
    for (const t of far) expect(g.hasteOf(t)).toBe(0);
    expect(g.hasteOf(holy)).toBe(0);
    g.sell(near[0]);
    const second = g.build(near[0].pad, 'holy')!;
    g.upgrade(second, 'c');
    expect(g.hasteOf(second)).toBe(holy.stats.haste);
    if (near[1] && Math.hypot(near[1].x - second.x, near[1].z - second.z) <= second.stats.range) expect(g.hasteOf(near[1])).toBe(holy.stats.haste); // the strongest, not the sum
    const t = near[1] ?? second;
    const e = dummy(g, 'minion1', 10);
    e.x = t.x + 1; e.z = t.z; (g as any).place = () => {};
    const gap = () => { const at: number[] = []; run(g, 8, (ev) => { if (ev.type === 'shoot' && ev.tower === t) at.push(g.time); }); return (at.at(-1)! - at[0]) / (at.length - 1); };
    expect(gap()).toBeCloseTo(t.stats.cooldown / (1 + holy.stats.haste!), 1);
    holy.disabledT = second.disabledT = 1e9;
    expect(g.hasteOf(t)).toBe(0);
    expect(gap()).toBeCloseTo(t.stats.cooldown, 1);
  });
  it('a poisonous pool goes on poisoning whoever stands in it, up to its limit, and then dries up', () => {
    const g = board();
    const t = final(g, 1, 'poison', 'c');
    const e = dummy(g, 'warrior3', 12);
    const zones: number[] = [];
    run(g, 2.5, (ev) => { if (ev.type === 'zone') { zones.push(g.zones.length); t.disabledT = 1e9; } });
    expect(zones).toEqual([1]);
    expect(g.zones[0].poison).toBe(t.stats);
    run(g, t.stats.zoneTime!);
    expect(g.zones).toHaveLength(0);
    expect(e.poison.length).toBeGreaterThanOrEqual(5);
    expect(e.poison.length).toBeLessThanOrEqual(t.stats.poisonStacks!);
    run(g, t.stats.poisonTime! + 1);
    expect(e.poison).toHaveLength(0);
  });
  it('static lightning stuns all it touches', () => {
    const g = board();
    final(g, 1, 'storm', 'c');
    const es = [0, 1, 2, 3, 4, 5].map((i) => dummy(g, 'minion1', 8 + i));
    run(g, 0.5);
    expect(es.filter((e) => e.stunT > 0)).toHaveLength(5);
  });
  it('lightning never strikes the same enemy twice in one chain', () => {
    const g = board();
    g.build(1, 'storm');
    for (let i = 0; i < 6; i++) dummy(g, 'minion1', 6 + i * 0.8);
    const chains: number[][] = [];
    run(g, 5, (e) => { if (e.type === 'chain') chains.push(e.points.map((p) => p.id)); });
    expect(chains.length).toBeGreaterThan(1);
    for (const c of chains) { expect(new Set(c).size).toBe(c.length); expect(c.length).toBe(3); }
  });
  it('a sold tower with a shot in the air does not break anything', () => {
    for (const kind of ['catapult', 'musket', 'axe', 'poison', 'arcane', 'cannon'] as const) {
      const g = board();
      const t = g.build(1, kind)!;
      dummy(g, 'minion1', 8);
      for (let i = 0; !g.projectiles.length && i < 200; i++) run(g, 0.05);
      expect(g.projectiles.length).toBeGreaterThan(0);
      g.sell(t);
      run(g, 3);
      expect(g.projectiles).toHaveLength(0);
    }
  });
  it('every shot of a musket hits', () => {
    for (const branch of [null, 'a', 'b'] as const) { // path c has splash
      const g = board();
      const t = branch ? final(g, 1, 'musket', branch) : g.build(1, 'musket')!;
      dummy(g, 'minion1', 10);
      dummy(g, 'minion1', 11);
      let shots = 0;
      run(g, 300, (ev) => { if (ev.type === 'impact') shots++; });
      expect(shots).toBeGreaterThan(90);
      expect(t.dealt / t.stats.damage).toBeCloseTo(shots);
    }
  });
  it('a volley spreads over the enemies in range, and doubles up when there are fewer', () => {
    const g = board();
    final(g, 1, 'musket', 'b');
    const es = [9, 10, 11, 12].map((d) => dummy(g, 'minion1', d));
    const shots: { slot: number; id: number | undefined }[] = [];
    const watch = (e: GameEvent) => { if (e.type === 'shoot') shots.push({ slot: e.projectile.slot, id: e.projectile.target?.id }); };
    run(g, 0.5, watch);
    expect(shots.map((s) => s.slot)).toEqual([0, 1, 2]);
    expect(shots.map((s) => s.id)).toEqual([es[3].id, es[2].id, es[1].id]); // the first three on the road
    const h = board();
    final(h, 1, 'arcane', 'a');
    dummy(h, 'minion1', 10);
    let n = 0;
    run(h, 0.5, (e) => { if (e.type === 'shoot') n++; });
    expect(n).toBe(6);
  });
  it('an axe cuts through everybody in line once, the returning one twice', () => {
    for (const [branch, times] of [[null, 1], ['a', 2]] as const) {
      const g = board();
      const t = branch ? final(g, 1, 'axe', branch) : g.build(1, 'axe')!;
      const es = [3, 4.5, 6].map((d) => { const e = dummy(g, 'minion1', 10); e.x = t.x + d; e.z = t.z; (g as any).place = () => {}; return e; });
      const beside = dummy(g, 'minion1', 10);
      beside.x = t.x + 4; beside.z = t.z + 3;
      (g as any).throwLine(t, es[0]);
      t.disabledT = 1e9;
      const strikes: number[] = [];
      run(g, 3, (e) => { if (e.type === 'strike') strikes.push(e.enemy.id); });
      expect(strikes).toHaveLength(3 * times);
      for (const e of es) expect(lost(e)).toBeCloseTo(t.stats.damage * times);
      expect(lost(beside)).toBe(0);
      expect(g.projectiles).toHaveLength(0);
    }
  });
  it('the berserker throws faster the longer he fights, and calms down again', () => {
    const g = board();
    const t = final(g, 1, 'axe', 'b');
    const e = dummy(g, 'minion1', 10);
    const at: number[] = [];
    run(g, 20, (ev) => { if (ev.type === 'shoot') at.push(g.time); });
    const gaps = at.slice(1).map((x, i) => x - at[i]);
    expect(gaps[0]).toBeCloseTo(t.stats.cooldown / (1 + (0 / RULES.frenzyShots) * t.stats.frenzy!), 1);
    expect(gaps.at(-1)).toBeCloseTo(t.stats.cooldown / (1 + t.stats.frenzy!), 1);
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeLessThan(gaps[i - 1] + 0.02);
    e.x = 1000;
    (g as any).place = () => {};
    run(g, RULES.frenzyIdle + 0.2);
    expect(t.rage).toBe(0);
  });
  it('a beam grows on one target, starts over on the next, and three beams hold three targets', () => {
    const g = board();
    const t = g.build(1, 'holy')!;
    const a = dummy(g, 'minion1', 10);
    run(g, 1);
    const early = lost(a);
    run(g, 5);
    const before = lost(a);
    run(g, 10);
    expect(early).toBeLessThan(t.stats.damage * t.stats.rampMax! * 0.6);
    expect((lost(a) - before) / 10 / (t.stats.damage * t.stats.rampMax!)).toBeCloseTo(1, 1); // as much as the panel promises
    const b = dummy(g, 'minion1', 11); // further ahead, but the beam does not let go
    run(g, 0.5);
    expect(t.beams.map((q) => q.enemy)).toEqual([a]);
    hurt(g, a, 1e7);
    run(g, 0.5);
    expect(t.beams.map((q) => q.enemy)).toEqual([b]);
    expect(t.beams[0].t).toBeLessThan(0.6);
    const h = board();
    const three = final(h, 1, 'holy', 'b');
    for (const d of [8, 9, 10, 11]) dummy(h, 'minion1', d);
    run(h, 1);
    expect(new Set(three.beams.map((q) => q.enemy)).size).toBe(3);
  });
  it('aims at the first, the strongest or a necromancer, as told', () => {
    const g = board();
    const t = g.build(1, 'ballista')!;
    const [ahead, strong, mage] = [dummy(g, 'minion1', 12), dummy(g, 'warrior1', 10), dummy(g, 'mage1', 8)];
    strong.hp = 2e6;
    const target = () => (g as any).ranked(t, (g as any).inRange(t))[0];
    expect(target()).toBe(ahead);
    expect(g.setTargeting(t, 'strong')).toBe(true);
    expect(target()).toBe(strong);
    g.setTargeting(t, 'mage');
    expect(target()).toBe(mage);
    hurt(g, mage, 1e7);
    expect(target()).toBe(ahead); // no necromancer left
    expect(g.setTargeting(t, 'nonsense' as any)).toBe(false);
  });
  it('an upgrade brings its own aim, unless the player has chosen one', () => {
    const g = rich();
    const t = final(g, 1, 'ballista', 'a');
    expect(t.targeting).toBe('strong');
    const u = g.build(2, 'ballista')!;
    g.setTargeting(u, 'first');
    g.upgrade(u); g.upgrade(u, 'a');
    expect(u.targeting).toBe('first');
  });
});

describe('sacred fire', () => {
  it('strikes after a moment, hits everything in its circle, and needs time to recover', () => {
    const g = board();
    const near = dummy(g, 'warrior3', 10);
    const far = dummy(g, 'minion1', 25);
    expect(g.useSkill('fire', near.x, near.z)).toBe(true);
    expect(g.useSkill('fire', near.x, near.z)).toBe(false);
    run(g, SKILLS.fire.delay - 0.1);
    expect(lost(near)).toBe(0);
    let hits = -1;
    run(g, 0.2, (e) => { if (e.type === 'skillHit') hits = e.hits; });
    expect(hits).toBe(1);
    expect(lost(near)).toBeGreaterThanOrEqual(SKILLS.fire.damage); // armour does not help
    expect(near.stunT).toBeGreaterThan(0);
    expect(lost(far)).toBe(0);
    run(g, SKILLS.fire.cooldown);
    expect(g.canUse('fire')).toBe(true);
  });
  it('cannot be used before the first wave, after the end or outside the map, and grows with the waves', () => {
    const g = rich();
    expect(g.useSkill('fire', 0, 0)).toBe(false);
    start(g);
    expect(g.useSkill('fire', 500, 0)).toBe(false);
    expect(g.useSkill('fire', Number.NaN, 0)).toBe(false);
    g.wave = 9;
    const e = dummy(g, 'minion1', 10);
    g.useSkill('fire', e.x, e.z);
    run(g, SKILLS.fire.delay + 0.05);
    expect(lost(e)).toBeGreaterThanOrEqual(SKILLS.fire.damage + 8 * SKILLS.fire.damagePerWave);
    g.phase = 'lost';
    g.waits.fire = 0;
    expect(g.useSkill('fire', 0, 0)).toBe(false);
  });
});

describe('difficulty and modes', () => {
  it('hard has tougher and faster enemies and fewer lives', () => {
    const [n, h] = (['normal', 'hard'] as const).map((difficulty) => { const g = board({ difficulty }); return { g, e: place(g, 'minion1', 0), boss: place(g, 'boss1', 0) }; });
    expect(h.g.lives).toBeLessThan(n.g.lives);
    expect(h.e.maxHp / n.e.maxHp).toBeCloseTo(DIFFICULTIES.hard.hp);
    expect(h.boss.maxHp / n.boss.maxHp).toBeCloseTo(DIFFICULTIES.hard.hp);
    expect(h.e.speed / n.e.speed).toBeCloseTo(DIFFICULTIES.hard.speed);
  });
  it('every map uses its own road, sites, gold and strength', () => {
    const g = board({ level: 4 });
    expect(g.level).toBe(LEVELS[4]);
    expect(g.build(LEVELS[4].pads.length - 1, 'ballista')).toMatchObject(LEVELS[4].pads.at(-1)!);
    const e = place(g, 'minion1', 0);
    expect(e.maxHp).toBeCloseTo(ENEMIES.minion1.hp * LEVELS[4].hp);
    expect(place(g, 'boss4', 0).maxHp).toBe(ENEMIES.boss4.hp);
  });
  it('endless mode goes on after the tenth wave, a campaign ends there', () => {
    for (const [mode, phase] of [['campaign', 'won'], ['endless', 'playing']] as const) {
      const g = new Game({ mode });
      start(g);
      g.wave = 10;
      (g as any).queue = [];
      run(g, 0.5);
      expect(g.phase).toBe(phase);
      if (mode === 'endless') { expect(g.canCallWave).toBe(true); expect(g.callWave()).toBe(true); expect(g.wave).toBe(11); expect(g.survived).toBe(10); }
    }
  });
});

describe('game flow', () => {
  it('is independent of the frame rate', () => {
    const play = (dt: number) => {
      const g = new Game({ seed: 5 });
      g.build(1, 'musket'); g.build(4, 'frost'); g.callWave();
      for (let t = 0; t < 40; t += dt) g.advance(dt);
      return [g.kills, g.lives, g.gold];
    };
    expect(play(1 / 30)).toEqual(play(1 / 240));
  });
  it('nothing happens after the end', () => {
    const g = new Game();
    start(g);
    g.lives = 1;
    const es = [30, 30, 5].map((d) => place(g, 'minion1', d));
    es[0].dist = es[1].dist = g.level.path.length;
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
    expect(g.gold).toBe(before + LEVELS[1].waves[0].bonus);
  });
  it('losing ends the game exactly once', () => {
    const g = new Game();
    g.callWave();
    let ends = 0;
    run(g, 200, (e) => { if (e.type === 'end') ends++; });
    expect([ends, g.phase, g.lives]).toEqual([1, 'lost', 0]);
    expect(g.build(3, 'ballista')).toBeNull();
    expect(g.callWave()).toBe(false);
  });
});
