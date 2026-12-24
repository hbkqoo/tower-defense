import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../src/sim/config';
import { BOUNDS, LEVELS, LEVEL_IDS, ROAD, waveOf } from '../src/sim/levels';
import { Path } from '../src/sim/path';

describe('path', () => {
  it('clamps outside its range and measures distance', () => {
    const p = new Path([{ x: 0, z: 0 }, { x: 10, z: 0 }]);
    expect(p.at(-5).x).toBeCloseTo(0);
    expect(p.at(99).x).toBeCloseTo(10);
    expect(p.distanceTo(5, 3)).toBeCloseTo(3);
  });
});

describe.each(LEVEL_IDS.map((id) => [id, LEVELS[id]] as const))('map %i', (id, level) => {
  const { path, pads, altar } = level;
  it('has a road parameterised by arc length that stays on the board', () => {
    let travelled = 0;
    for (let d = 0.5; d <= path.length; d += 0.5) {
      const a = path.at(d - 0.5);
      const b = path.at(d);
      const step = Math.hypot(a.x - b.x, a.z - b.z);
      expect(step).toBeGreaterThan(0.45);
      expect(step).toBeLessThan(0.501);
      expect(Math.abs(b.x) < BOUNDS.x && Math.abs(b.z) < BOUNDS.z).toBe(true);
      travelled += step;
    }
    expect(Math.abs(travelled - path.length)).toBeLessThan(1);
  });
  it('the road never touches itself and ends in front of the altar', () => {
    for (let a = 0; a < path.length; a += 1) for (let b = a + 9; b < path.length; b += 1) {
      const p = path.at(a);
      const q = path.at(b);
      expect(Math.hypot(p.x - q.x, p.z - q.z), `${a} and ${b}`).toBeGreaterThan(2 * ROAD + 1.4);
    }
    const end = path.at(path.length);
    expect(Math.hypot(end.x - altar.x, end.z - altar.z)).toBeGreaterThan(2.5);
    expect(Math.hypot(end.x - altar.x, end.z - altar.z)).toBeLessThan(4.6);
    expect(path.distanceTo(altar.x, altar.z)).toBeGreaterThan(2.4);
  });
  it('build sites never overlap the road, each other or the altar, and all can reach the road', () => {
    pads.forEach((p, i) => {
      expect(path.distanceTo(p.x, p.z), `pad ${i} to road`).toBeGreaterThan(ROAD + 1.4);
      expect(path.distanceTo(p.x, p.z), `pad ${i}`).toBeLessThan(5.5);
      expect(Math.hypot(p.x - altar.x, p.z - altar.z), `pad ${i} to altar`).toBeGreaterThan(4);
      pads.slice(i + 1).forEach((q, k) => expect(Math.hypot(p.x - q.x, p.z - q.z), `pads ${i}/${i + 1 + k}`).toBeGreaterThan(3.4));
    });
  });
  it('has ten waves, only the last one with the boss of this map, and never more than 45 in a wave', () => {
    expect(level.waves).toHaveLength(10);
    level.waves.forEach((w, i) => {
      expect(w.groups.some((g) => ENEMIES[g.enemy].boss)).toBe(i === 9);
      expect(w.groups.reduce((n, g) => n + g.count, 0)).toBeLessThanOrEqual(45);
      for (const g of w.groups) expect(ENEMIES[g.enemy]).toBeDefined();
    });
    expect(level.waves[9].groups[0].enemy).toBe(level.boss);
    expect(level.boss).toBe(`boss${id}`);
  });
  it('goes on for ever in endless mode, with a boss in every fifth extra wave', () => {
    expect(waveOf(level, 10, 'campaign')).toBeNull();
    const bosses = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const w = waveOf(level, i, 'endless')!;
      const n = w.groups.reduce((a, g) => a + g.count, 0);
      expect(n).toBeGreaterThan(0);
      expect(n).toBeLessThanOrEqual(60);
      expect(w.bonus).toBeGreaterThan(0);
      const boss = w.groups.find((g) => { expect(ENEMIES[g.enemy], g.enemy).toBeDefined(); return ENEMIES[g.enemy].boss; });
      expect(!!boss, `wave ${i + 1}`).toBe(i === 9 || (i >= 10 && (i - 10) % 5 === 4));
      if (boss) bosses.add(boss.enemy);
    }
    expect(bosses.size).toBe(5);
  });
});
