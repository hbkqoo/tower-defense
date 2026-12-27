import { describe, expect, it } from 'vitest';
import { BRANCHES, ENEMIES, RULES, WALL, WALLS, type EnemyId } from '../src/sim/config';
import { Game, type Enemy, type GameEvent } from '../src/sim/game';
import type { Barricade } from '../src/sim/walls';
import { playPlan } from './bot';

/** A game under way in which nobody comes by himself, with a barricade 20 along the road. */
function setUp(gold = 1000): { g: Game; wall: Barricade } {
  const g = new Game({ level: 1 });
  g.gold = gold;
  g.callWave();
  (g as unknown as { queue: unknown[] }).queue.length = 0;
  (g as unknown as { queue: unknown[] }).queue.push({ t: 1e9, enemy: 'minion1', wave: 0 });
  const wall = put(g, 20)!;
  g.takeEvents();
  return { g, wall };
}
const put = (g: Game, dist: number) => { const p = g.level.path.at(dist); return g.buildWall(p.x, p.z); };
const add = (g: Game, id: EnemyId, dist: number, offset = 0): Enemy => g.spawn(ENEMIES[id], 0, dist, offset, 0);
function run(g: Game, seconds: number): GameEvent[] { for (let t = 0; t < seconds; t += 1 / 60) g.advance(1 / 60 + 1e-9); return g.takeEvents(); }
const of = <T extends GameEvent['type']>(events: GameEvent[], type: T) => events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);

describe('putting up a barricade', () => {
  it('costs gold and stands across the road next to the place that was clicked', () => {
    const { g, wall } = setUp(100);
    expect(g.gold).toBe(100 - WALLS.base.cost);
    expect(wall.dist).toBeCloseTo(20, 1);
    expect(g.walls.at(wall.x, wall.z)).toBe(wall);
  });
  it('only on the road, at its ends as close as possible, and only with enough gold', () => {
    const { g } = setUp();
    const { path, pads } = g.level;
    const p = path.at(40);
    expect(g.walls.spot(p.x - p.dz * 4, p.z + p.dx * 4)).toBeNull();
    expect(g.buildWall(pads[0].x, pads[0].z)).toBeNull();
    expect(put(g, 0)!.dist).toBeGreaterThan(4);
    expect(put(g, path.length)!.dist).toBeLessThan(path.length - 3);
    expect(g.buildWall(NaN, 0)).toBeNull();
    g.gold = WALLS.base.cost - 1;
    expect(put(g, 40)).toBeNull();
  });
  it('not close to another one, and no more than a few at once', () => {
    const { g } = setUp();
    const near = g.level.path.at(20 + WALL.gap - 0.5);
    expect(g.walls.spot(near.x, near.z)!.trouble).toBe('near');
    expect(put(g, 20 + WALL.gap - 0.5)).toBeNull();
    for (let i = 1; i < WALL.max; i++) expect(put(g, 20 + 7 * i)).toBeTruthy();
    const more = g.level.path.at(45);
    expect(g.walls.spot(more.x, more.z)!.trouble).toBe('full');
    expect(put(g, 45)).toBeNull();
  });
});

describe('enemies at a barricade', () => {
  it('are stopped, strike it until it falls, and then go on', () => {
    const { g, wall } = setUp();
    const e = add(g, 'minion1', 15);
    e.hp = e.maxHp = 1e6;
    const events = run(g, 10);
    expect(e.dist).toBeLessThan(wall.dist);
    expect(e.dist).toBeGreaterThan(wall.dist - 2);
    expect(of(events, 'wallHit').length).toBeGreaterThan(4);
    expect(wall.hp).toBeLessThan(wall.stats.hp);
    wall.hp = 1;
    const fell = of(run(g, 4), 'wallDown');
    expect(fell).toHaveLength(1);
    expect(g.walls.all).toHaveLength(0);
    expect(e.dist).toBeGreaterThan(wall.dist);
  });
  it('wait in rows on both sides, and those behind move up when the first ones fall', () => {
    const { g, wall } = setUp();
    wall.hp = 1e9;
    const all = Array.from({ length: 9 }, (_, i) => { const e = add(g, 'minion1', 16 - i * 0.6, (i % 3) - 1); e.hp = e.maxHp = 1e6; return e; });
    run(g, 6);
    expect(all.every((e) => e.dist < wall.dist)).toBe(true);
    const last = all[8].dist;
    expect(wall.dist - last).toBeGreaterThan(wall.dist - all[0].dist + 1);
    for (const e of all.slice(0, 6)) g.damage(e, 1e9, 'magic', null);
    run(g, 3);
    expect(all[8].dist).toBeGreaterThan(last + 1);
  });
  it('no more than a few strike at once', () => {
    const { g, wall } = setUp();
    wall.hp = 1e9;
    for (let i = 0; i < 15; i++) { const e = add(g, 'minion1', 17 - i * 0.2, (i % 3) - 1); e.hp = e.maxHp = 1e6; }
    run(g, 8);
    expect(new Set(of(run(g, 2), 'wallHit').map((e) => e.enemy)).size).toBeLessThanOrEqual(WALL.strikers);
  });
  it('that are frozen do not strike', () => {
    const { g, wall } = setUp();
    const e = add(g, 'minion1', 18);
    e.hp = e.maxHp = 1e6;
    run(g, 3);
    const before = wall.hp;
    e.freezeT = 5;
    run(g, 3);
    expect(wall.hp).toBe(before);
  });
  it('ghosts pass through it', () => {
    const { g, wall } = setUp();
    const e = add(g, 'wraith1', 15);
    run(g, 4);
    expect(e.dist).toBeGreaterThan(wall.dist);
    expect(wall.hp).toBe(wall.stats.hp);
  });
  it('whoever is thrown back does not strike it before he is there again', () => {
    const { g, wall } = setUp();
    const e = add(g, 'warrior1', 16);
    e.hp = e.maxHp = 1e6;
    run(g, 5);
    expect(g.walls.role(e)).toBe('strikes');
    const post = e.dist;
    e.dist -= 5;
    let hits = 0;
    while (e.dist < post - 0.05 && g.time < 60) hits += of(run(g, 1 / 60), 'wallHit').length;
    expect(hits).toBe(0);
    expect(of(run(g, 3), 'wallHit').length).toBeGreaterThan(1);
    expect(wall.hp).toBeGreaterThan(0);
  });
  it('those who are called by a lord do not appear behind it', () => {
    const { g } = setUp();
    const e = add(g, 'boss1', 16.5);
    (g as unknown as { finishCast(e: Enemy): void }).finishCast(e);
    const called = g.enemies.filter((q) => q !== e);
    expect(called.length).toBeGreaterThan(1);
    expect(Math.max(...called.map((q) => q.dist))).toBeLessThan(19);
    expect(Math.max(...called.map((q) => q.dist))).toBeGreaterThan(e.dist);
  });
  it('a lord gets used to them: every further one holds him for a shorter time', () => {
    const { g } = setUp();
    put(g, 27); put(g, 34);
    const e = add(g, 'boss1', 16), reels: number[] = [];
    e.hp = e.maxHp = 1e9;
    e.castCd = 1e9;
    while (g.walls.all.length && g.time < 90) if (of(run(g, 1 / 60), 'wallDown').length) reels.push(e.stunT);
    expect(reels).toHaveLength(3);
    expect(reels[1]).toBeLessThan(reels[0] - 0.1);
    expect(reels[2]).toBeLessThan(reels[1] - 0.1);
  });
  it('those who are already past it are not held', () => {
    const { g, wall } = setUp();
    const e = add(g, 'minion1', wall.dist + 0.1);
    run(g, 2);
    expect(e.dist).toBeGreaterThan(wall.dist + 2);
  });
  it('the stronger it was, the longer a lord reels', () => {
    const reel = (ups: number) => {
      const { g, wall } = setUp();
      for (let i = 0; i < ups; i++) g.upgradeWall(wall, 'a');
      const e = add(g, 'boss1', 16);
      while (g.walls.all.length && g.time < 30) run(g, 1 / 60);
      return e.stunT;
    };
    const [one, two, three] = [0, 1, 2].map(reel);
    expect(two).toBeGreaterThan(one + 0.5);
    expect(three).toBeGreaterThan(two + 0.5);
  });
  it('lords break it, and it costs them a moment', () => {
    const { g, wall } = setUp();
    const e = add(g, 'boss1', 16);
    const events: GameEvent[] = [];
    while (g.walls.all.length && g.time < 30) events.push(...run(g, 0.1));
    expect(of(events, 'wallDown')[0].wall).toBe(wall);
    expect(e.stunT).toBeGreaterThan(0.3);
    const at = e.dist;
    run(g, 4);
    expect(e.dist).toBeGreaterThan(at + 0.5);
  });
  it('soldiers before it still fight, and the barricade is only struck by those who reach it', () => {
    const { g, wall } = setUp(5000);
    const pad = g.level.pads.map((p, i) => ({ i, d: Math.hypot(p.x - g.level.path.at(15).x, p.z - g.level.path.at(15).z) })).sort((a, b) => a.d - b.d)[0].i;
    const t = g.build(pad, 'barracks')!, p = g.level.path.at(14);
    g.rally(t, p.x, p.z);
    run(g, 8);
    const e = add(g, 'minion1', 8);
    e.hp = e.maxHp = 1e6;
    run(g, 5);
    expect(g.squads.stops(e)).toBe(true);
    expect(wall.hp).toBe(wall.stats.hp);
  });
});

describe('a barricade that was torn down', () => {
  it('can only be replaced after a while', () => {
    const { g, wall } = setUp();
    put(g, 28); put(g, 36);
    wall.hp = 1;
    add(g, 'minion1', 18).hp = 1e6;
    run(g, 3);
    expect(g.walls.all).toHaveLength(2);
    expect(put(g, 12)).toBeNull();
    expect(g.walls.wait).toBeGreaterThan(0);
    run(g, WALL.rest);
    expect(g.walls.wait).toBe(0);
    expect(put(g, 12)).toBeTruthy();
  });
});

describe('upgrades', () => {
  it('raise its life on every path, more with every level, and make it whole again', () => {
    for (const b of BRANCHES) {
      const { g, wall } = setUp();
      const lives = [wall.stats.hp];
      for (let level = 2; level <= 3; level++) {
        wall.hp = 5;
        expect(g.upgradeWall(wall, b)).toBe(true);
        expect(wall.level).toBe(level);
        expect(wall.hp).toBe(wall.stats.hp);
        lives.push(wall.hp);
      }
      expect(lives[1]).toBeGreaterThan(lives[0] * 1.3);
      expect(lives[2]).toBeGreaterThan(lives[1] * 1.3);
      expect(g.upgradeWall(wall, b)).toBe(false);
      expect(g.gold).toBe(1000 - WALLS.base.cost - WALLS.paths[b][0].cost - WALLS.paths[b][1].cost);
    }
  });
  it('keep to their path and have to be paid for', () => {
    const { g, wall } = setUp();
    expect(g.upgradeWall(wall)).toBe(false);
    g.upgradeWall(wall, 'a');
    expect(g.upgradeWall(wall, 'b')).toBe(false);
    g.gold = 0;
    expect(g.upgradeWall(wall, 'a')).toBe(false);
  });
  it('the fortress mends itself when nobody strikes it', () => {
    const { g, wall } = setUp();
    g.upgradeWall(wall, 'a'); g.upgradeWall(wall, 'a');
    wall.hp = 100;
    run(g, 5);
    expect(wall.hp).toBeGreaterThan(200);
    run(g, 60);
    expect(wall.hp).toBe(wall.stats.hp);
  });
  it('thorns hurt whoever strikes, and the strongest slow him down', () => {
    const { g, wall } = setUp();
    g.upgradeWall(wall, 'b');
    const e = add(g, 'minion1', 18);
    e.hp = e.maxHp = 1000;
    run(g, 5);
    expect(e.hp).toBeLessThan(1000 - WALLS.paths.b[0].thorns! * 2);
    expect(e.slowT).toBe(0);
    g.upgradeWall(wall, 'b');
    run(g, 2);
    expect(e.slowT).toBeGreaterThan(0);
  });
  it('oil blows up when it is torn down, sets fire to those around, and the best leaves the ground burning', () => {
    for (const level of [2, 3]) {
      const { g, wall } = setUp();
      for (let l = 1; l < level; l++) g.upgradeWall(wall, 'c');
      wall.hp = 1;
      const e = add(g, 'minion1', 18);
      e.hp = e.maxHp = 1000;
      const events = run(g, 2.2);
      expect(of(events, 'blast')).toHaveLength(1);
      expect(e.hp).toBeLessThan(1000 - WALLS.paths.c[level - 2].blast! * 0.5);
      expect(e.burnT).toBeGreaterThan(0);
      expect(of(events, 'zone')).toHaveLength(level === 3 ? 1 : 0);
    }
  });
  it('burning oil sets off poison', () => {
    const { g, wall } = setUp();
    g.upgradeWall(wall, 'c');
    wall.hp = 1;
    const e = add(g, 'minion1', 18);
    e.hp = e.maxHp = 1e5;
    e.poison.push({ dps: 20, t: 20, by: null, plague: 0, acid: 0 });
    expect(of(run(g, 3), 'combo').map((c) => c.id)).toContain('burst');
  });
  it('selling one that is under attack does not get around the wait for the next one', () => {
    const { g, wall } = setUp();
    wall.calm = 0;
    g.sellWall(wall);
    expect(g.walls.left).toBe(WALL.max - 1);
    const other = put(g, 20)!;
    g.sellWall(other); // nobody has touched this one
    expect(g.walls.left).toBe(WALL.max - 1);
  });
  it('oil that is sold does not blow up', () => {
    const { g, wall } = setUp();
    g.upgradeWall(wall, 'c');
    add(g, 'minion1', 19);
    g.sellWall(wall);
    expect(of(run(g, 1), 'blast')).toHaveLength(0);
  });
});

describe('repairing and selling', () => {
  it('a repair costs as much as is broken of it, and is not possible in the middle of a fight', () => {
    const { g, wall } = setUp();
    expect(g.repairWall(wall)).toBe(false);
    const e = add(g, 'minion1', 18);
    e.hp = e.maxHp = 1e6;
    while (wall.hp > wall.stats.hp / 2) run(g, 0.5);
    expect(g.repairWall(wall)).toBe(false);
    g.damage(e, 1e9, 'magic', null);
    run(g, WALL.calm + 0.1);
    const cost = g.walls.repairCost(wall), { gold } = g;
    expect(cost).toBeGreaterThan(0);
    expect(cost).toBeLessThan(WALLS.base.cost);
    expect(g.repairWall(wall)).toBe(true);
    expect(g.gold).toBe(gold - cost);
    expect(wall.hp).toBe(wall.stats.hp);
  });
  it('pays back a part, less for a broken one', () => {
    const { g, wall } = setUp();
    g.upgradeWall(wall, 'a');
    const whole = Math.floor(wall.spent * RULES.sellRefund);
    expect(g.wallValue(wall)).toBe(whole);
    wall.hp /= 2;
    const { gold } = g;
    expect(g.sellWall(wall)).toBe(true);
    expect(g.gold - gold).toBeCloseTo(whole / 2, -0.5);
    expect(g.walls.all).toHaveLength(0);
    expect(g.walls.left).toBe(WALL.max);
    expect(g.sellWall(wall)).toBe(false);
  });
});

describe('a saved game', () => {
  it('comes back with its barricades, whatever was done to them', () => {
    const g = new Game({ level: 1, seed: 7 });
    g.gold = 2000;
    const h = new Game({ level: 1, seed: 7 });
    for (const q of [g, h]) q.gold = 280;
    put(g, 12); put(g, 20); put(g, 30);
    g.callWave();
    for (let i = 0; i < 60 * 22; i++) { g.advance(1 / 60 + 1e-9); if (i === 600) g.upgradeWall(g.walls.all[0], 'b'); if (i % 60 === 0) for (const w of g.walls.all) g.repairWall(w); if (i === 900 && g.walls.all[1]) g.sellWall(g.walls.all[1]); }
    const back = Game.restore(JSON.parse(JSON.stringify(g.save())));
    expect(back).toBeTruthy();
    const look = (q: Game) => q.walls.all.map((w) => [w.id, w.dist, w.level, w.branch, w.hp, w.spent]);
    expect(look(back!)).toEqual(look(g));
    expect(back!.gold).toBe(g.gold);
  });
});

describe('barricades alone', () => {
  it.each(BRANCHES)('do not save anybody (path %s)', (walls) => {
    const r = playPlan({ name: '', steps: [] }, { level: 1, walls, share: Infinity });
    const built = (r.game as unknown as { log: unknown[][] }).log.filter((a) => a[1] === 'wall').length;
    expect(built).toBeGreaterThan(3);
    expect(r.won).toBe(false);
  });
});
