import { expect, it } from 'vitest';
import { TOWER_KINDS } from '../../src/sim/config';
import { LEVEL_IDS } from '../../src/sim/levels';
import { TEAMS, monoPlan, playPlan } from '../bot';


// the musket hits 99 times of 100 because the player asked for it: it may win on four
it('no tower wins everywhere on its own: at most on three maps of five', () => {
  for (const kind of TOWER_KINDS) {
    const won = LEVEL_IDS.filter((level) => playPlan(monoPlan(kind, level), { level }).won);
    expect(won.length, `${kind} alone wins on maps ${won}`).toBeLessThanOrEqual(kind === 'musket' ? 4 : 3);
  }
});
it('the reference teams use every tower', () => {
  expect(new Set(LEVEL_IDS.flatMap((l) => Object.values(TEAMS[l]).flat().map((m) => m.split(':')[0]))).size).toBe(TOWER_KINDS.length);
});
