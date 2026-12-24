import { Game, type Tower } from '../src/sim/game';
import { TOWERS, WAVES, type Branch, type TowerKind } from '../src/sim/config';

/** build = "pad:kind", upgrade = "pad^" or "pad^a" / "pad^b". Carried out in order as soon as each is affordable. */
export interface Plan { name: string; steps: string[] }
export interface Report { won: boolean; lives: number; wave: number; livesByWave: number[]; time: number; goldLeft: number; stepsDone: number; mix: Record<string, number> }

export function playPlan(plan: Plan, seed = 1, callEarly = false): Report {
  const g = new Game(seed);
  let i = 0;
  const livesByWave: number[] = [];
  const act = () => {
    while (i < plan.steps.length) {
      const m = /^(\d+)(?::(\w+)|\^(a|b)?)$/.exec(plan.steps[i]);
      if (!m) throw new Error(`bad step ${plan.steps[i]}`);
      const pad = Number(m[1]);
      let ok: boolean;
      if (m[2]) {
        if (!TOWERS[m[2] as TowerKind]) throw new Error(`bad tower ${m[2]}`);
        ok = !!g.build(pad, m[2] as TowerKind);
      } else ok = g.upgrade(g.towerAt(pad) as Tower, (m[3] as Branch) ?? null);
      if (!ok) return;
      i++;
    }
  };
  act();
  g.callWave();
  for (let t = 0; t < 60 * 60 * 30 && (g.phase === 'playing' || g.phase === 'ready'); t++) {
    g.advance(1 / 60 + 1e-9);
    if (t % 15 === 0) { act(); if (callEarly && g.canCallWave && g.countdown !== null) g.callWave(); }
    for (const e of g.takeEvents()) if (e.type === 'waveCleared') livesByWave[e.index] = g.lives;
  }
  const mix: Record<string, number> = {};
  for (const t of g.towers) mix[t.stats.name] = (mix[t.stats.name] ?? 0) + 1;
  return { won: g.phase === 'won', lives: g.lives, wave: g.wave, livesByWave, time: g.time, goldLeft: g.gold, stepsDone: i, mix };
}

export const PLANS: Record<string, Plan> = {
  balanced: { name: '均衡', steps: ['1:ballista', '4:frost', '6:catapult', '1^', '9:storm', '4^', '6^', '1^b', '9^', '5:ballista', '6^a', '5^', '4^b', '9^a', '5^a', '10:storm', '10^', '10^b', '13:ballista', '13^', '13^a', '7:catapult', '7^', '7^b'] },
  ballistaOnly: { name: '全弩箭', steps: ['1:ballista', '4:ballista', '6:ballista', '9:ballista', '1^', '4^', '5:ballista', '6^', '9^', '1^b', '4^b', '5^', '6^a', '9^a', '5^a', '10:ballista', '10^', '10^a', '13:ballista', '13^', '13^b'] },
  noUpgrades: { name: '不升級', steps: ['1:ballista', '4:frost', '6:catapult', '9:storm', '5:ballista', '10:ballista', '13:storm', '2:ballista', '7:catapult', '0:ballista', '12:storm', '11:ballista', '8:catapult', '3:ballista'] },
  nothing: { name: '不蓋塔', steps: [] },
};
export const WAVE_COUNT = WAVES.length;

/** A careless player: random pads, random towers, upgrades with the given probability. */
export function randomPlan(seed: number, upgradeChance: number): Plan {
  let s = seed * 7919 + 17;
  const r = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const kinds = Object.keys(TOWERS) as TowerKind[];
  const level = new Map<number, number>();
  const steps: string[] = [];
  for (let i = 0; i < 40; i++) {
    const up = [...level].filter(([, l]) => l < 3);
    const free = Array.from({ length: 14 }, (_, p) => p).filter((p) => !level.has(p));
    if (up.length && (r() < upgradeChance || !free.length)) {
      const [pad, l] = up[Math.floor(r() * up.length)];
      level.set(pad, l + 1);
      steps.push(`${pad}^${l === 1 ? '' : r() < 0.5 ? 'a' : 'b'}`);
    } else if (free.length) {
      const pad = free[Math.floor(r() * free.length)];
      level.set(pad, 1);
      steps.push(`${pad}:${kinds[Math.floor(r() * 4)]}`);
    }
  }
  return { name: `random ${seed}`, steps };
}
