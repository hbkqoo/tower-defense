import { expect, it } from 'vitest';
import { BRANCHES, TOWER_KINDS } from '../../src/sim/config';
import { LEVEL_IDS } from '../../src/sim/levels';
import { TEAMS, monoPlan, playPlan } from '../bot';

// one test for each tower: all of them together take more than a minute on a slow computer
it.each(TOWER_KINDS)('%s does not win everywhere on its own: at most on three maps of five', (kind) => {
  const won = LEVEL_IDS.filter((level) => [1, 2, 3, 4, 5].filter((seed) => playPlan(monoPlan(kind, level), { level, seed }).won).length > 2);
  expect(won.length, `${kind} alone wins on maps ${won}`).toBeLessThanOrEqual(3);
});
it('the reference teams use every path of every tower', () => {
  expect(new Set(LEVEL_IDS.flatMap((l) => Object.values(TEAMS[l]).flat())).size).toBe(TOWER_KINDS.length * BRANCHES.length);
});
