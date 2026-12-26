import { describe, expect, it } from 'vitest';
import { BRANCHES, COMBOS, COMBO_IDS, ENEMIES, SKILLS, TOWERS, TOWER_KINDS, combosOf, type Branch, type ComboId, type EnemyId, type TowerKind } from '../src/sim/config';
import { Game, type Enemy, type GameEvent, type Tower } from '../src/sim/game';

type Combo = Extract<GameEvent, { type: 'combo' }>;
const board = () => { const g = new Game(); g.gold = 1e6; g.phase = 'playing'; g.wave = 1; (g as any).queue = [{ t: 1e9, enemy: 'minion1', wave: 0 }]; return g; };
/** Stands still where it is put and cannot die. */
const dummy = (g: Game, x: number, z = 0, id: EnemyId = 'minion1'): Enemy => {
  const e = (g as any).spawn(ENEMIES[id], 0, 10, 0, 0);
  (g as any).place = () => {};
  Object.assign(e, { x, z, hp: 1e6, maxHp: 1e6, shield: 0, speed: 0 });
  return e;
};
/** A tower that does nothing by itself. */
const idle = (g: Game, kind: TowerKind, branch?: Branch, pad = 1): Tower => { const t = g.build(pad, kind)!; if (branch) { g.upgrade(t, branch); g.upgrade(t, branch); } t.disabledT = 1e9; g.takeEvents(); return t; };
const lost = (e: Enemy) => e.maxHp - e.hp;
const combos = (g: Game, id?: ComboId) => g.takeEvents().filter((e): e is Combo => e.type === 'combo' && (!id || e.id === id));
const run = (g: Game, seconds: number) => { const all: Combo[] = []; for (let i = 0; i < seconds * 60; i++) { g.advance(1 / 60 + 1e-9); all.push(...combos(g)); } return all; };
/** What this tower's shot does when it arrives at the enemy. */
const land = (g: Game, t: Tower, e: Enemy) => {
  (g as any).stepProjectile({ id: 0, tower: t, target: e, stats: t.stats, freeze: false, slot: 0, x0: e.x, z0: e.z, x: e.x, z: e.z, tx: e.x, tz: e.z, t: 0, duration: 0.01, struck: null, back: false }, 0.02);
};
const poisoned = (e: Enemy, by: Tower | null = null, dps = 10, t = 5) => e.poison.push({ dps, t, by, plague: 0, acid: 0 });
/** Lets the clock run without anything else. */
const wait = (g: Game, seconds: number) => { (g as any).time += seconds; };
const forms = (kind: TowerKind) => [{ s: TOWERS[kind].base, branch: undefined, level: 1 }, ...BRANCHES.flatMap((b) => TOWERS[kind].paths[b].map((s, i) => ({ s, branch: b as Branch | undefined, level: i + 2 })))];

describe('combos', () => {
  it('shatter: the ice around a frozen enemy bursts and hurts the neighbours, for the credit of the gun', () => {
    for (const kind of ['cannon', 'catapult'] as const) {
      const hits = (frozen: boolean) => {
        const g = board();
        const t = idle(g, kind);
        const [a, b, far] = [dummy(g, 0), dummy(g, COMBOS.shatter.radius - 0.2), dummy(g, COMBOS.shatter.radius + 3)];
        if (frozen) a.freezeT = 1;
        land(g, t, a);
        return { g, t, a: lost(a), b: lost(b), far: lost(far), combos: combos(g) };
      };
      const [cold, plain] = [hits(true), hits(false)];
      const burst = cold.t.stats.damage * COMBOS.shatter.share;
      expect(cold.a - plain.a, kind).toBeCloseTo(burst);
      expect(cold.b - plain.b).toBeCloseTo(burst);
      expect(cold.far).toBe(plain.far);
      expect(cold.combos.map((c) => c.id)).toEqual(['shatter']);
      expect(plain.combos).toEqual([]);
      expect(cold.t.dealt - plain.t.dealt).toBeCloseTo(burst * 2);
    }
  });
  it('shatter: one burst for each shot, however many are frozen, and not again at once', () => {
    const g = board();
    const t = idle(g, 'cannon');
    const es = [0, 0.4, 0.8].map((x) => dummy(g, x));
    for (const e of es) e.freezeT = 5;
    land(g, t, es[0]);
    expect(combos(g)).toHaveLength(1);
    land(g, t, es[1]);
    expect(combos(g)).toHaveLength(0);
    run(g, COMBOS.shatter.pause + 0.1);
    land(g, t, es[1]);
    expect(combos(g)).toHaveLength(1);
    expect(es[0].freezeT).toBeGreaterThan(0); // they stay frozen: the gun takes nothing away from the ice
  });
  it('shatter: as far as the rules say, whatever the size of the shell', () => {
    const g = board();
    const t = idle(g, 'cannon');
    const [a, inside, outside] = [0, COMBOS.shatter.radius - 0.01, COMBOS.shatter.radius + 0.01].map((x) => dummy(g, x));
    a.freezeT = 1;
    land(g, t, a);
    expect([lost(inside) > 0, lost(outside)]).toEqual([true, 0]);
  });
  it('shatter: grapeshot, which has no explosion of its own, sets it off with the whole load; stones that fall apart each with their own', () => {
    const burst = (kind: TowerKind) => {
      const hit = (frozen: boolean) => {
        const g = board();
        const t = idle(g, kind, 'c');
        const [a, b] = [dummy(g, 0), dummy(g, COMBOS.shatter.radius - 0.01)];
        if (frozen) a.freezeT = 1;
        land(g, t, a);
        expect(combos(g, 'shatter')).toHaveLength(frozen ? 1 : 0);
        return { t: t.stats, b: lost(b) };
      };
      return { t: hit(true).t, b: hit(true).b - hit(false).b };
    };
    const [shot, stones] = [burst('cannon'), burst('catapult')];
    expect(shot.t.splash).toBeUndefined();
    expect(shot.b).toBeCloseTo(shot.t.damage * shot.t.volley! * COMBOS.shatter.share);
    expect(stones.t.volley).toBeGreaterThan(1);
    expect(stones.b).toBeCloseTo(stones.t.damage * COMBOS.shatter.share);
  });
  it('burst: whoever is poisoned and catches fire loses half of the poison left at once, in either order', () => {
    const g = board();
    const [fire, venom] = [idle(g, 'catapult'), idle(g, 'poison', undefined, 2)];
    for (const order of [[fire, venom], [venom, fire]]) {
      const e = dummy(g, 0);
      for (const t of order) (g as any).applyEffects(e, t.stats, t);
      const left = venom.stats.poisonDps! * venom.stats.poisonTime!;
      expect(lost(e)).toBeCloseTo(left * COMBOS.burst.share);
      expect(e.poison).toHaveLength(1); // the poison goes on
      expect(combos(g).map((c) => c.id)).toEqual(['burst']);
      (g as any).applyEffects(e, fire.stats, fire);
      expect(combos(g)).toEqual([]);
    }
    const ice = idle(g, 'frost', undefined, 3);
    const e = dummy(g, 0);
    poisoned(e);
    e.burnT = 3;
    (g as any).applyEffects(e, ice.stats, ice); // neither fire nor poison
    expect([lost(e), combos(g).length]).toEqual([0, 0]);
  });
  it('burst: only while the fire burns, not again at once, and for the credit of the one who set it off', () => {
    const g = board();
    const [fire, venom] = [idle(g, 'catapult'), idle(g, 'poison', undefined, 2)];
    const e = dummy(g, 0);
    e.burnDps = 50; // went out long ago
    (g as any).applyEffects(e, venom.stats, venom);
    expect([lost(e), combos(g).length]).toEqual([0, 0]);
    e.burnDps = 0;
    (g as any).applyEffects(e, fire.stats, fire);
    const once = lost(e);
    expect(once).toBeGreaterThan(0);
    expect([fire.dealt, venom.dealt]).toEqual([once, 0]);
    wait(g, COMBOS.burst.pause - 0.05);
    (g as any).applyEffects(e, fire.stats, fire);
    expect(lost(e)).toBe(once);
    wait(g, 0.1);
    (g as any).applyEffects(e, fire.stats, fire);
    expect(lost(e)).toBeGreaterThan(once);
  });
  it('burst: the sacred fire sets off poison too', () => {
    const g = board();
    const e = dummy(g, 0);
    poisoned(e, null, 40, 5);
    (g as any).sacredFire(0, 0, 0);
    expect(SKILLS.fire.burnDps).toBeGreaterThan(0);
    expect(lost(e)).toBeCloseTo(200 * COMBOS.burst.share);
  });
  it('conduct: a chain through somebody slowed goes on to two more, however many are slowed', () => {
    for (const slowed of [[], [0], [1], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]]) {
      const g = board();
      const t = idle(g, 'storm');
      const es = [...Array(10)].map((_, i) => dummy(g, i * 2));
      for (const i of slowed) { es[i].slow = 0.4; es[i].slowT = 2; }
      (g as any).chain(t, es[0]);
      expect(es.filter((e) => lost(e) > 0), String(slowed)).toHaveLength(t.stats.chain! + (slowed.length ? COMBOS.conduct.jumps : 0));
      expect(combos(g)).toHaveLength(slowed.length ? 1 : 0);
    }
  });
  it('conduct: the frozen count as well as the slowed', () => {
    const g = board();
    const t = idle(g, 'storm');
    const es = [...Array(10)].map((_, i) => dummy(g, i * 2));
    es[1].freezeT = 2;
    (g as any).chain(t, es[0]);
    expect(es.filter((e) => lost(e) > 0)).toHaveLength(t.stats.chain! + COMBOS.conduct.jumps);
  });
  it('conduct: says nothing when there is nobody left to jump to', () => {
    const seen = (count: number) => {
      const g = board();
      const t = idle(g, 'storm');
      const es = [...Array(t.stats.chain! + count)].map((_, i) => dummy(g, i * 2));
      es[0].slow = 0.4; es[0].slowT = 2;
      (g as any).chain(t, es[0]);
      return combos(g).map((c) => c.enemy.id - es[0].id);
    };
    expect([seen(-1), seen(0), seen(1), seen(5)]).toEqual([[], [], [0], [0]]);
  });
  it('conduct: the smite goes on from anybody chilled whom it strikes, not only from its target', () => {
    const g = board();
    const t = idle(g, 'storm', 'b');
    const r = t.stats.splash!;
    const es = [0, r - 0.1, r + 1, r + 3.9].map((x) => dummy(g, x));
    es[1].slow = 0.4; es[1].slowT = 2;
    (g as any).smite(t, es[0]);
    expect(es.map((e) => lost(e) > 0)).toEqual([true, true, true, true]);
    expect(combos(g).map((c) => [c.enemy, c.to.length])).toEqual([[es[1], 2]]);
    // the nearest one that is chilled has nobody else in reach: the next one is asked
    const b = board();
    const u = idle(b, 'storm', 'b');
    const [one, two, away] = [0, r - 0.1, r + 4].map((x) => dummy(b, x));
    for (const e of [one, two]) { e.slow = 0.4; e.slowT = 2; }
    (b as any).smite(u, one);
    expect(away.x - one.x).toBeGreaterThan(4.2);
    expect(lost(away)).toBeGreaterThan(0);
    expect(combos(b).map((c) => c.enemy)).toEqual([two]);
  });
  it('conduct: the smite goes on to two more as well', () => {
    const struck = (slowed: boolean) => {
      const g = board();
      const t = idle(g, 'storm', 'b');
      const es = [0, 0.5, t.stats.splash! + 0.3, t.stats.splash! + 0.6, t.stats.splash! + 0.9].map((x) => dummy(g, x));
      if (slowed) { es[0].slow = 0.4; es[0].slowT = 2; }
      (g as any).smite(t, es[0]);
      return es.filter((e) => lost(e) > 0).length;
    };
    expect([struck(false), struck(true)]).toEqual([2, 4]);
  });
  it('weakpoint: bolts and bullets hurt the stunned half as much again, other shots do not', () => {
    for (const kind of ['ballista', 'musket', 'arcane', 'cannon'] as const) {
      const hit = (stunned: boolean) => { const g = board(); const t = idle(g, kind); const e = dummy(g, 0); if (stunned) e.stunT = 1; land(g, t, e); return lost(e); };
      expect(hit(true) / hit(false), kind).toBeCloseTo(kind === 'ballista' || kind === 'musket' ? 1 + COMBOS.weakpoint.bonus : 1);
    }
  });
  it('weakpoint: exploding bullets hurt the stunned more, too', () => {
    const hit = (stunned: boolean) => { const g = board(); const t = idle(g, 'musket', 'c'); expect(t.stats.splash).toBeGreaterThan(0); const e = dummy(g, 0); if (stunned) e.stunT = 1; land(g, t, e); return lost(e); };
    expect(hit(true) / hit(false)).toBeCloseTo(1 + COMBOS.weakpoint.bonus);
  });
  it('weakpoint: every shot counts, but the word appears only now and then', () => {
    const g = board();
    const t = idle(g, 'ballista');
    const e = dummy(g, 0);
    e.stunT = 9;
    land(g, t, e);
    const once = lost(e);
    land(g, t, e);
    expect(lost(e)).toBeCloseTo(once * 2);
    expect(combos(g)).toHaveLength(1);
  });
  it('scatter: an axe takes the strongest poison on to three neighbours, and it does not grow on the way', () => {
    const g = board();
    const t = idle(g, 'axe');
    const from = dummy(g, t.x + 3, t.z);
    const near = [0.8, 1.2, 1.6, 2].map((d) => dummy(g, t.x + 3, t.z + d + t.stats.width!));
    const far = dummy(g, t.x + 3, t.z + 9);
    poisoned(from, t, 5, 5); poisoned(from, t, 30, 5); poisoned(from, t, 20, 5);
    (g as any).throwLine(t, from);
    const seen = run(g, 0.7);
    expect(seen.map((c) => [c.id, c.to.length])).toEqual([['scatter', COMBOS.scatter.targets]]);
    expect(near.map((e) => e.poison.map((p) => p.dps))).toEqual([[30, 20], [30, 20], [30, 20], []]);
    expect(far.poison).toEqual([]);
    for (const e of near.slice(0, 3)) for (const p of e.poison) expect(p.t).toBeLessThan(5);
    expect(from.poison).toHaveLength(3);
  });
  it('scatter: not again at once, and the copies run out by themselves', () => {
    const g = board();
    const [from, to] = [dummy(g, 0), dummy(g, 1)];
    poisoned(from);
    (g as any).scatter(from); (g as any).scatter(from);
    expect(to.poison).toHaveLength(1);
    expect(to.poison[0]).not.toBe(from.poison[0]);
    wait(g, COMBOS.scatter.pause - 0.05);
    (g as any).scatter(from);
    expect(to.poison).toHaveLength(1);
    wait(g, 0.1);
    (g as any).scatter(from);
    expect(to.poison).toHaveLength(2);
  });
  it('scatter: one dose does not become many: what an axe brought stays where it is', () => {
    const g = board();
    const t = idle(g, 'axe');
    const es = [...Array(8)].map((_, i) => dummy(g, t.x + 1 + i * 0.6, t.z));
    poisoned(es[0], null, 10, 60);
    (g as any).throwLine(t, es[7]);
    run(g, 1);
    expect(es.reduce((a, e) => a + e.poison.length, 0)).toBe(1 + COMBOS.scatter.targets);
  });
  it('scatter: does not go round for ever: all poison ends in its time', () => {
    const g = board();
    const t = idle(g, 'axe');
    const es = [0, 0.5, 1].map((d) => dummy(g, t.x + 3 + d, t.z));
    poisoned(es[0], t, 5, 5);
    for (let i = 0; i < 20; i++) { (g as any).throwLine(t, es[i % 3]); run(g, 0.3); }
    expect(es.map((e) => e.poison.length)).toEqual([0, 0, 0]);
  });
  it('radiance: the beam warms up twice as fast on somebody burning, and grows no stronger than otherwise', () => {
    const beam = (burning: boolean, seconds: number) => {
      const g = board();
      const t = g.build(1, 'holy')!;
      const e = dummy(g, t.x + 3, t.z);
      const seen: Combo[] = [];
      for (let i = 0; i < seconds * 60; i++) { if (burning) { e.burnT = 1; e.burnDps = 0; } g.advance(1 / 60 + 1e-9); seen.push(...combos(g)); }
      return { t: t.beams[0].t, heat: Game.heat(t.stats, t.beams[0].t), seen };
    };
    const [hot, cold] = [beam(true, 1), beam(false, 1)];
    expect(hot.t / cold.t).toBeCloseTo(COMBOS.radiance.speed, 1);
    expect([hot.seen.map((c) => c.id), cold.seen]).toEqual([['radiance'], []]);
    const [late, cool] = [beam(true, 30), beam(false, 30)];
    expect(late.heat).toBeCloseTo(cool.heat);
    expect(late.seen.length).toBeLessThanOrEqual(2); // silent once the beam is at full heat
  });
  it('bosses are subject to them as well', () => {
    const g = board();
    const t = idle(g, 'ballista');
    const e = dummy(g, 0, 0, (Object.keys(ENEMIES) as EnemyId[]).find((id) => ENEMIES[id].kind === 'boss')!);
    e.stunT = 1;
    land(g, t, e);
    expect(combos(g).map((c) => c.id)).toEqual(['weakpoint']);
  });
  /** Fourteen seconds of the real rules: a form shoots into a crowd on the road that is kept in the given state. */
  const fight = (kind: TowerKind, branch: Branch | undefined, level: number, before: (e: Enemy) => void, after: (e: Enemy, seen: Set<ComboId>) => void): Set<ComboId> => {
    const g = board();
    const t = g.build(1, kind)!;
    for (let l = 1; l < level; l++) g.upgrade(t, branch!);
    const { path } = g.level;
    const away = (d: number) => { const p = path.at(d); return Math.abs(Math.hypot(p.x - t.x, p.z - t.z) - Math.max(3, (t.stats.minRange ?? 0) + 0.8)); };
    let best = 0;
    for (let d = 0; d < path.length; d += 0.1) if (away(d) < away(best)) best = d;
    const es = [...Array(16)].map((_, i) => { const e = (g as any).spawn(ENEMIES.minion1, 0, best + (i - 8) * 0.35, 0, 0) as Enemy; Object.assign(e, { hp: 1e9, maxHp: 1e9, speed: 0 }); return e; });
    const seen = new Set<ComboId>();
    for (let i = 0; i < 60 * 14; i++) {
      es.forEach((e, k) => { e.dist = best + (k - 8) * 0.35; before(e); });
      g.advance(1 / 60 + 1e-9);
      for (const c of combos(g)) seen.add(c.id);
      for (const e of es) after(e, seen);
    }
    expect(t.dealt > 0 || t.stats.attack === 'aura', `${kind} ${branch}${level} strikes somebody`).toBe(true);
    return seen;
  };
  it('every one of the 77 forms lists exactly the combos it takes part in', () => {
    let count = 0;
    const nothing = () => {};
    for (const kind of TOWER_KINDS) for (const { s, branch, level } of forms(kind)) {
      count++;
      const does = new Set<ComboId>();
      // its own shots, into a crowd that others have prepared …
      const states: ((e: Enemy) => void)[] = [
        (e) => { e.freezeT = 1; }, (e) => { e.slow = 0.3; e.slowT = 1; }, (e) => { e.stunT = 1; }, (e) => { e.burnT = 1; e.burnDps = 0; },
        (e) => { if (!e.poison.some((p) => !p.by)) poisoned(e, null, 1, 1); },
      ];
      for (const state of states) for (const id of fight(kind, branch, level, state, nothing)) does.add(id);
      // … and what it leaves behind on them, for others to use
      for (const id of fight(kind, branch, level, nothing, (e, seen) => {
        if (e.freezeT > 0) seen.add('shatter');
        if (e.slowT > 0) seen.add('conduct');
        if (e.stunT > 0) seen.add('weakpoint');
        if (e.burnT > 0) { seen.add('burst'); seen.add('radiance'); }
        if (e.poison.length) { seen.add('burst'); seen.add('scatter'); }
      })) does.add(id);
      expect([...does].sort(), `${kind} ${branch ?? ''}${level}`).toEqual(combosOf(kind, s).map((c) => c.id).filter((id, i, all) => all.indexOf(id) === i).sort());
    }
    expect(count).toBe(77);
  }, 60000);
  it('every combo has at least two kinds of tower', () => {
    const parts = new Map<ComboId, Set<TowerKind>>(COMBO_IDS.map((id) => [id, new Set()]));
    for (const kind of TOWER_KINDS) for (const { s } of forms(kind)) for (const { id, partner } of combosOf(kind, s)) { parts.get(id)!.add(kind); expect(partner).toBeTruthy(); }
    for (const [id, kinds] of parts) expect(kinds.size, id).toBeGreaterThanOrEqual(2);
  });
  it('the descriptions quote the numbers the rules use', () => {
    const quote: [ComboId, string][] = [
      ['burst', COMBOS.burst.share === 0.5 ? '一半' : '?'], ['conduct', `多跳 ${COMBOS.conduct.jumps} 個`], ['weakpoint', `${COMBOS.weakpoint.bonus * 100}%`],
      ['scatter', `${COMBOS.scatter.targets} 個`], ['radiance', `快 ${COMBOS.radiance.speed - 1} 倍`],
    ];
    for (const [id, text] of quote) expect(COMBOS[id].desc).toContain(text);
  });
});
