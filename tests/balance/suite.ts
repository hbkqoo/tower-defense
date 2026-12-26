import { describe, expect, it } from 'vitest';
import type { LevelId } from '../../src/sim/levels';
import { TEAMS, playPlan, randomPlan, randomTeam, teamPlan } from '../bot';

/** Share of n games that end in victory. */
const share = (n: number, play: (seed: number) => { won: boolean }) => Array.from({ length: n }, (_, i) => play(i + 1)).filter((r) => r.won).length / n;

/** One file per map, so that they run at the same time. */
export const balance = (level: LevelId) => describe(`map ${level}`, () => {
  it('can be won with different teams, on the hard difficulty too', () => {
    for (const [name, team] of Object.entries(TEAMS[level])) for (const difficulty of ['normal', 'hard'] as const) {
      // what the dead leave behind is luck: normal goes well nearly every time, hard now and then
      const won = share(5, (seed) => playPlan(teamPlan(name, team, level), { level, difficulty, seed, skill: true }));
      expect(won, `${name} ${difficulty}`).toBeGreaterThanOrEqual(difficulty === 'normal' ? 0.8 : 0.2);
    }
  });
  it('is lost without towers, and careless building usually fails', () => {
    expect(playPlan({ name: 'nothing', steps: [] }, { level }).lives).toBe(0);
    expect(share(30, (seed) => playPlan(randomPlan(seed, 0.6, level), { level, seed }))).toBeLessThan(0.45);
  });
  it('can be won by most sensible teams on normal, by some on hard', () => {
    const play = (difficulty: 'normal' | 'hard') => share(24, (seed) => playPlan(teamPlan('', randomTeam(seed), level), { level, difficulty, seed, skill: true }));
    const [normal, hard] = [play('normal'), play('hard')];
    expect(normal).toBeGreaterThan(0.35);
    expect(hard).toBeLessThan(normal);
  });
});
