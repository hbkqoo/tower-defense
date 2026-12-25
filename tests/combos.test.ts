import { describe, expect, it } from 'vitest';
import { BRANCHES, COMBOS, COMBO_IDS, ENEMIES, SKILL, TOWERS, TOWER_KINDS, combosOf, statsOf, type Branch, type ComboId, type EnemyId, type TowerKind } from '../src/sim/config';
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
  it('burst: the sacred fire sets off poison too', () => {
    const g = board();
    const e = dummy(g, 0);
    poisoned(e, null, 40, 5);
    (g as any).sacredFire(0, 0, 0);
    expect(SKILL.burnDps).toBeGreaterThan(0);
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
  it('every tower lists the combos it really takes part in, and every combo has at least two kinds of tower', () => {
    const parts = new Map<ComboId, Set<TowerKind>>(COMBO_IDS.map((id) => [id, new Set()]));
    for (const kind of TOWER_KINDS) {
      const forms = [TOWERS[kind].base, ...BRANCHES.flatMap((b) => TOWERS[kind].paths[b])];
      for (const s of forms) for (const { id, partner } of combosOf(kind, s)) { parts.get(id)!.add(kind); expect(partner).toBeTruthy(); }
    }
    for (const [id, kinds] of parts) expect(kinds.size, id).toBeGreaterThanOrEqual(2);
    expect(combosOf('cannon', statsOf('cannon', 1, null)).map((c) => c.id)).toContain('shatter');
  });
  it('the descriptions quote the numbers the rules use', () => {
    const quote: [ComboId, string][] = [
      ['burst', COMBOS.burst.share === 0.5 ? '一半' : '?'], ['conduct', `多跳 ${COMBOS.conduct.jumps} 個`], ['weakpoint', `${COMBOS.weakpoint.bonus * 100}%`],
      ['scatter', `${COMBOS.scatter.targets} 個`], ['radiance', `快 ${COMBOS.radiance.speed - 1} 倍`],
    ];
    for (const [id, text] of quote) expect(COMBOS[id].desc).toContain(text);
  });
});
