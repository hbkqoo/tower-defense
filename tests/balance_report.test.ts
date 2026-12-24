import { it } from 'vitest';
import { TOWER_KINDS, type Difficulty } from '../src/sim/config';
import { LEVEL_IDS, type LevelId } from '../src/sim/levels';
import { TEAMS, monoPlan, playPlan, randomPlan, randomTeam, teamPlan, type Report } from './bot';

// Not an assertion: prints how the maps and towers do. Run with: BALANCE=all npx vitest run tests/balance_report.test.ts --reporter=verbose
// BALANCE=1,3 looks at these maps only; one process per map is the quickest.
const wanted = process.env.BALANCE ?? '';
const levels = wanted === 'all' ? LEVEL_IDS : (wanted.split(',').map(Number) as LevelId[]);
const pct = (n: number, of: number) => `${Math.round((n / of) * 100)}%`.padStart(4);
const one = (r: Report) => `${r.won ? '勝' : `敗在${r.wave}`} 命${r.lives}`;

it.runIf(process.env.BALANCE)('report', () => {
  const worth: Record<string, { dealt: number; spent: number }> = {};
  for (const level of levels) {
    console.log(`\n=== 第 ${level} 關 ===`);
    for (const difficulty of ['normal', 'hard'] as Difficulty[]) {
      for (const [name, team] of Object.entries(TEAMS[level])) {
        const plan = teamPlan(name, team, level);
        const plain = playPlan(plan, { level, difficulty });
        const best = playPlan(plan, { level, difficulty, skill: true });
        const early = playPlan(plan, { level, difficulty, skill: true, early: true });
        console.log(`${difficulty} ${name.padEnd(10)} 不用技能 ${one(plain)} [${plain.livesByWave.join(',')}] 用技能 ${one(best)} 又提早叫波 ${one(early)}｜${(plain.time / 60).toFixed(1)} 分 步驟 ${plain.stepsDone}/${plan.steps.length} 餘金 ${plain.goldLeft} 最多敵人 ${plain.mostEnemies}`);
      }
      const n = 40;
      const teams = Array.from({ length: n }, (_, i) => playPlan(teamPlan('', randomTeam(i + 1), level), { level, difficulty, seed: i + 1, skill: true }));
      const careless = Array.from({ length: n }, (_, i) => playPlan(randomPlan(i + 1, 0.6, level), { level, difficulty, seed: i + 1 }));
      const lost = (rs: Report[]) => Array.from({ length: 10 }, (_, w) => rs.filter((r) => !r.won && r.wave === w + 1).length).join(',');
      console.log(`${difficulty} 懂位置、隨便配塔 ${pct(teams.filter((r) => r.won).length, n)}（敗在各波 ${lost(teams)}）  完全亂蓋 ${pct(careless.filter((r) => r.won).length, n)}（${lost(careless)}）`);
      for (const r of teams) for (const k of Object.keys(r.dealt)) { const w = (worth[k] ??= { dealt: 0, spent: 0 }); w.dealt += r.dealt[k]; w.spent += r.spent[k]; }
    }
    console.log(`只用一種塔（普通）：${TOWER_KINDS.map((k) => { const r = playPlan(monoPlan(k, level), { level, skill: true }); return `${k} ${r.won ? `勝${r.lives}` : `敗${r.wave}`}`; }).join('  ')}`);
  }
  console.log(`\n每 1 金造成的傷害：\n${Object.entries(worth).sort((a, b) => b[1].dealt / b[1].spent - a[1].dealt / a[1].spent).map(([k, w]) => `  ${k.padEnd(12)} ${(w.dealt / w.spent).toFixed(1)}`).join('\n')}`);
}, 300000);
