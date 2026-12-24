import { describe, expect, it } from 'vitest';
import { ALTAR, PADS, PATH, PATH_HALF_WIDTH } from '../src/sim/level';
import { Path } from '../src/sim/path';

describe('path', () => {
  it('is parameterised by arc length', () => {
    let travelled = 0;
    for (let d = 0.5; d <= PATH.length; d += 0.5) {
      const a = PATH.at(d - 0.5);
      const b = PATH.at(d);
      const step = Math.hypot(a.x - b.x, a.z - b.z);
      expect(step).toBeGreaterThan(0.45);
      expect(step).toBeLessThan(0.501);
      travelled += step;
    }
    expect(Math.abs(travelled - PATH.length)).toBeLessThan(1);
  });
  it('clamps outside its range and measures distance', () => {
    const p = new Path([{ x: 0, z: 0 }, { x: 10, z: 0 }]);
    expect(p.at(-5).x).toBeCloseTo(0);
    expect(p.at(99).x).toBeCloseTo(10);
    expect(p.distanceTo(5, 3)).toBeCloseTo(3);
  });
});

describe('build pads', () => {
  it('never overlap the road, each other or the altar', () => {
    PADS.forEach((p, i) => {
      expect(PATH.distanceTo(p.x, p.z), `pad ${i} to road`).toBeGreaterThan(PATH_HALF_WIDTH + 1.4);
      expect(Math.hypot(p.x - ALTAR.x, p.z - ALTAR.z), `pad ${i} to altar`).toBeGreaterThan(4);
      PADS.slice(i + 1).forEach((q, k) => expect(Math.hypot(p.x - q.x, p.z - q.z), `pads ${i}/${i + 1 + k}`).toBeGreaterThan(3.4));
    });
  });
  it('are all close enough to the road to be useful', () => {
    PADS.forEach((p, i) => expect(PATH.distanceTo(p.x, p.z), `pad ${i}`).toBeLessThan(5.5));
  });
});
