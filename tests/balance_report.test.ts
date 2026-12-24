import { it } from 'vitest';
import { PLANS, playPlan, randomPlan } from './bot';

// Not an assertion: prints how each plan does. Run with: BALANCE=1 npx vitest run tests/balance_report.test.ts
it.runIf(process.env.BALANCE)('report', () => {
  for (const plan of Object.values(PLANS)) for (const early of [false, true]) {
    const r = playPlan(plan, 1, early);
    console.log(`${plan.name}${early ? '（提早叫波）' : ''}: ${r.won ? '勝' : '敗'} 波${r.wave} 命${r.lives} [${r.livesByWave.join(',')}] ${(r.time / 60).toFixed(1)}分 餘金${r.goldLeft} 步驟${r.stepsDone}/${plan.steps.length} ${JSON.stringify(r.mix)}`);
  }
  for (const up of [0.35, 0.6, 0.8]) {
    const n = 100;
    const rs = Array.from({ length: n }, (_, i) => playPlan(randomPlan(i + 1, up), i + 1));
    const wins = rs.filter((r) => r.won);
    const lostAt = Array.from({ length: 10 }, (_, w) => rs.filter((r) => !r.won && r.wave === w + 1).length);
    console.log(`隨機打法 升級率${up}: 勝率 ${wins.length}% 勝場平均剩命 ${(wins.reduce((a, r) => a + r.lives, 0) / (wins.length || 1)).toFixed(1)} 敗在各波 ${lostAt.join(',')}`);
  }
}, 60000);
