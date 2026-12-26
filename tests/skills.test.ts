import { describe, expect, it } from 'vitest';
import { ENEMIES, SKILLS, SKILL_IDS, isSkillPair, type EnemyId, type SkillId, type SkillPair } from '../src/sim/config';
import { Game, SAVE_VERSION, type Enemy, type GameEvent, type SavedGame } from '../src/sim/game';

const run = (g: Game, seconds: number) => { const all: GameEvent[] = []; for (let i = 0; i < Math.round(seconds * 60); i++) { g.advance(1 / 60 + 1e-9); all.push(...g.takeEvents()); } return all; };
const board = (skills: SkillPair) => { const g = new Game({ skills }); g.gold = 1e6; g.phase = 'playing'; g.wave = 1; (g as any).queue = [{ t: 1e9, enemy: 'minion1', wave: 0 }]; return g; };
const walker = (g: Game, id: EnemyId, dist: number): Enemy => { const e = (g as any).spawn(ENEMIES[id], 0, dist, 0, 0); e.hp = e.maxHp = 1e6; return e; };
const at = (g: Game, dist: number) => g.level.path.at(dist);

describe('skills', () => {
  it('a game has the two that were brought, each with its own pause', () => {
    const g = board(['drum', 'ice']);
    expect(g.useSkill('fire', 0, 0)).toBe(false);
    expect(g.useSkill('guard', 0, 0)).toBe(false);
    expect(g.useSkill('drum')).toBe(true);
    expect(g.useSkill('drum')).toBe(false);
    expect(g.useSkill('ice')).toBe(true);
    run(g, SKILLS.drum.cooldown + 0.1);
    expect([g.canUse('drum'), g.canUse('ice'), g.canUse('fire')]).toEqual([true, true, false]);
  });
  it('only two different ones that exist make a pair; anything else falls back to the first two', () => {
    expect([['fire', 'ice'], ['fire', 'fire'], ['fire'], ['fire', 'toString'], ['fire', 'ice', 'drum'], null, 'fire,ice'].map(isSkillPair)).toEqual([true, false, false, false, false, false, false]);
    expect(new Game({ skills: ['fire', 'fire'] as any }).skills).toEqual(['fire', 'ice']);
  });
  it('none works before the first wave or after the end', () => {
    for (const id of SKILL_IDS) {
      const g = new Game({ skills: [id, SKILL_IDS.find((q) => q !== id)!] });
      expect(g.useSkill(id)).toBe(false);
      g.phase = 'lost';
      expect(g.useSkill(id)).toBe(false);
    }
  });
  it('ice stops everybody but the lords, who are only slowed', () => {
    const g = board(['ice', 'fire']);
    const [e, ghost, boss, late] = [walker(g, 'minion1', 10), walker(g, 'wraith1', 12), walker(g, 'boss1', 14), walker(g, 'minion1', 5)];
    late.emerge = 1;
    g.useSkill('ice');
    const from = [e, ghost].map((q) => q.dist);
    expect(g.speedOf(boss)).toBeGreaterThan(0);
    expect(g.speedOf(boss)).toBeLessThan(boss.speed);
    run(g, SKILLS.ice.freeze - 0.05);
    expect([e, ghost].map((q) => q.dist)).toEqual(from);
    expect(late.freezeT).toBe(0); // still in the ground
    run(g, 0.2);
    expect(e.dist).toBeGreaterThan(from[0]);
    run(g, SKILLS.ice.slowTime);
    expect(g.speedOf(boss)).toBeCloseTo(boss.speed);
  });
  it('drums make every tower faster, on top of a blessing, and stop again', () => {
    const shots = (drums: boolean) => {
      const g = board(['drum', 'fire']);
      const t = g.build(1, 'ballista')!;
      const e = walker(g, 'minion1', 10);
      e.speed = 0;
      if (drums) g.useSkill('drum');
      expect(g.hasteOf(t)).toBeCloseTo(drums ? SKILLS.drum.haste : 0);
      run(g, SKILLS.drum.time + 0.05);
      return { n: t.shots, after: g.hasteOf(t) };
    };
    const [fast, slow] = [shots(true), shots(false)];
    expect(fast.n / slow.n).toBeGreaterThan(1.25);
    expect(fast.after).toBe(0);
    const g = board(['drum', 'fire']);
    const t = g.build(1, 'ballista')!;
    const h = [...g.level.pads.keys()].filter((i) => i !== 1).sort((a, b) => Math.hypot(g.level.pads[a].x - t.x, g.level.pads[a].z - t.z) - Math.hypot(g.level.pads[b].x - t.x, g.level.pads[b].z - t.z))[0];
    const holy = g.build(h, 'holy')!;
    g.upgrade(holy, 'c'); g.upgrade(holy, 'c');
    const blessed = g.hasteOf(t);
    expect(blessed).toBeGreaterThan(0);
    g.useSkill('drum');
    expect(g.hasteOf(t)).toBeCloseTo(blessed + SKILLS.drum.haste);
  });
  it('the guard stands on the road next to the place, never on the graves or the altar', () => {
    const g = board(['guard', 'fire']);
    const { length } = g.level.path;
    const p = at(g, 30);
    expect(g.postOf(p.x - p.dz * 3, p.z + p.dx * 3).dist).toBeCloseTo(30, 0);
    expect(g.postOf(at(g, 0).x, at(g, 0).z).dist).toBe(5);
    expect(g.postOf(at(g, length).x, at(g, length).z).dist).toBe(length - 4);
  });
  it('the guard stops as many as he can for his time, and they go on afterwards', () => {
    const g = board(['guard', 'fire']);
    const p = at(g, 20);
    const es = [...Array(11)].map((_, i) => walker(g, 'minion1', 16 - i * 0.1));
    g.useSkill('guard', p.x, p.z);
    const seen = run(g, SKILLS.guard.time - 0.2);
    const kept = es.filter((e) => e.dist < 20);
    expect(kept).toHaveLength(SKILLS.guard.holds);
    expect(seen.filter((e) => e.type === 'guard' && e.state === 'hold')).toHaveLength(SKILLS.guard.holds);
    const before = kept.map((e) => e.dist);
    run(g, 0.05);
    expect(kept.map((e) => e.dist)).toEqual(before);
    expect(run(g, 0.4).filter((e) => e.type === 'guard').map((e) => (e as any).state)).toEqual(['gone']);
    expect(g.guards).toHaveLength(0);
    kept.forEach((e, i) => expect(e.dist).toBeGreaterThan(before[i]));
  });
  it('those who fall in front of the guard make room for others, and nobody behind him is called back', () => {
    const g = board(['guard', 'fire']);
    const p = at(g, 20);
    const past = walker(g, 'minion1', 20.5);
    const es = [...Array(SKILLS.guard.holds)].map(() => walker(g, 'minion1', 17));
    g.useSkill('guard', p.x, p.z);
    run(g, 3);
    expect(past.dist).toBeGreaterThan(21);
    (g as any).damage(es[0], 1e9, 'magic', null);
    const next = walker(g, 'minion1', 17);
    run(g, 3);
    expect(next.dist).toBeLessThan(20);
  });
  it('ghosts pass through the guard, a lord knocks him over', () => {
    const g = board(['guard', 'fire']);
    const p = at(g, 20);
    const [ghost, boss, e] = [walker(g, 'wraith1', 17), walker(g, 'boss1', 14), walker(g, 'minion1', 17)];
    g.useSkill('guard', p.x, p.z);
    const seen = run(g, SKILLS.guard.time - 0.5).filter((q) => q.type === 'guard').map((q) => (q as any).state);
    expect(ghost.dist).toBeGreaterThan(20);
    expect(boss.dist).toBeGreaterThan(18);
    expect(seen).toEqual(['hold', 'broken']);
    expect(g.guards).toHaveLength(0);
    expect(e.dist).toBeGreaterThan(18.9);
  });
  it('who is thrown back in front of the guard comes back to him and no further', () => {
    const g = board(['guard', 'fire']);
    const p = at(g, 20);
    const e = walker(g, 'minion1', 18);
    g.useSkill('guard', p.x, p.z);
    run(g, 1.5);
    const stop = e.dist;
    e.push = 3;
    run(g, 0.5);
    expect(e.dist).toBeLessThan(stop - 2);
    run(g, 5);
    expect(e.dist).toBeCloseTo(stop);
  });
  it('a saved game comes back with its skills, also with the guard on the road', () => {
    for (const skills of [['guard', 'drum'], ['ice', 'fire']] as SkillPair[]) {
      const g = new Game({ skills, seed: 9 });
      g.build(1, 'ballista');
      g.callWave();
      run(g, 12);
      const p = at(g, g.enemies[0].dist + 3);
      for (const id of skills) expect(g.useSkill(id, p.x, p.z)).toBe(true);
      run(g, 4);
      const save = JSON.parse(JSON.stringify(g.save())) as SavedGame;
      const h = Game.restore(save)!;
      expect(h.skills).toEqual(skills);
      const now = (q: Game) => [q.waits, q.drumT, q.guards.map((x) => [x.t, x.dist, x.held.size]), q.enemies.map((x) => [x.dist, x.hp, x.freezeT])];
      expect(now(h)).toEqual(now(g));
      run(g, 10); run(h, 10);
      expect(now(h)).toEqual(now(g));
      expect(Game.restore({ ...save, skills: ['fire'] as any })).toBeNull();
      expect(save.v).toBe(SAVE_VERSION);
    }
  });
  it('stones land on those whom the guard holds up, and where they will be once he is gone', () => {
    for (const id of ['minion1', 'rogue1', 'rogue3'] as const) {
      const hit = (held: boolean) => {
        const g = board(['guard', 'fire']);
        const pad = g.level.pads.reduce((a, b) => (g.level.path.nearest(b.x, b.z).dist > 14 && Math.abs(g.level.path.nearest(b.x, b.z).dist - 20) < Math.abs(g.level.path.nearest(a.x, a.z).dist - 20) ? b : a));
        const at = g.level.path.nearest(pad.x, pad.z).dist, p = g.level.path.at(at + 1.1);
        const e = walker(g, id, at - 0.1);
        if (held) { g.useSkill('guard', p.x, p.z); run(g, 0.5); expect(g.guards[0].held.has(e)).toBe(true); } else e.speed = 0;
        g.build(g.level.pads.indexOf(pad), 'catapult');
        run(g, 6);
        return e.maxHp - e.hp;
      };
      expect(hit(false), id).toBeGreaterThan(0);
      expect(hit(true), id).toBeCloseTo(hit(false), 0);
    }
    const g = board(['guard', 'fire']);
    const p = g.level.path.at(20);
    const e = walker(g, 'rogue1', 18.8);
    g.useSkill('guard', p.x, p.z);
    run(g, SKILLS.guard.time - 0.5);
    const guess = (g as any).ahead(e, 1.5);
    run(g, 1.5);
    expect(e.dist).toBeCloseTo(guess, 0);
    expect(guess).toBeGreaterThan(19.5);
  });
  it('stones reckon with the guard before he has stopped anybody', () => {
    const g = board(['guard', 'fire']);
    const p = g.level.path.at(20);
    const e = walker(g, 'rogue3', 17.5);
    g.useSkill('guard', p.x, p.z);
    const guess = (g as any).ahead(e, 1.5);
    expect(g.guards[0].held.has(e)).toBe(false);
    run(g, 1.5);
    expect(g.guards[0].held.has(e)).toBe(true);
    expect(e.dist).toBeCloseTo(guess, 1);
  });
  it('a boss that cannot move does not knock him over', () => {
    const g = board(['guard', 'fire']);
    const p = g.level.path.at(20);
    const e = walker(g, 'boss1', 18.8);
    e.freezeT = 1;
    g.useSkill('guard', p.x, p.z);
    run(g, 0.9);
    expect(g.guards).toHaveLength(1);
    run(g, 0.3);
    expect(g.guards).toHaveLength(0);
  });
  it('the holy light warms up faster to the drums as well', () => {
    const hurt = (drums: boolean) => { const g = board(['drum', 'fire']); const t = g.build(0, 'holy')!; const e = walker(g, 'warrior1', g.level.path.nearest(t.x, t.z).dist); e.speed = 0; if (drums) g.useSkill('drum'); run(g, 4); return e.maxHp - e.hp; };
    expect(hurt(true) / hurt(false)).toBeGreaterThan(1.25);
  });
  it('the README and the ice tell the truth', async () => {
    const readme = (await import('../README.md?raw')).default as string;
    for (const id of SKILL_IDS) { const row = readme.split('\n').find((l) => l.startsWith(`| ${SKILLS[id].name} |`))!; expect(row.trim().endsWith(`| ${SKILLS[id].cooldown} 秒 |`), row).toBe(true); }
    for (const b of Object.values(ENEMIES).filter((e) => e.boss)) expect(Math.abs(b.slowEffect * SKILLS.ice.slow - 0.2), b.id).toBeLessThanOrEqual(0.051);
    expect(SKILLS.ice.desc).toContain('約 20%');
    expect(readme).toContain('減速約 20%');
  });
  it('the descriptions quote the numbers the rules use', () => {
    const quotes: [SkillId, (string | number)[]][] = [['ice', [`${SKILLS.ice.freeze} 秒`, `${SKILLS.ice.slowTime} 秒`]], ['guard', [`${SKILLS.guard.time} 秒`, `${SKILLS.guard.holds} 個`]], ['drum', [`${SKILLS.drum.haste * 100}%`, `${SKILLS.drum.time} 秒`]]];
    for (const [id, texts] of quotes) for (const text of texts) expect(SKILLS[id].desc).toContain(text);
  });
});
