import { describe, expect, it } from 'vitest';
import { BRANCHES, ENEMIES, FORMS, SKILLS, SQUAD, TOWERS, statsOf, type Branch, type EnemyId } from '../src/sim/config';
import { Game, type Enemy, type GameEvent, type GameOptions, type Tower } from '../src/sim/game';
import { LEVELS, LEVEL_IDS } from '../src/sim/levels';
import { LOOT, tune } from '../src/sim/loot';

const run = (g: Game, seconds: number) => { const all: GameEvent[] = []; for (let i = 0; i < Math.round(seconds * 60); i++) { g.advance(1 / 60 + 1e-9); all.push(...g.takeEvents()); } return all; };
const board = (o: Partial<GameOptions> = {}) => { const g = new Game(o); g.gold = 1e6; g.phase = 'playing'; g.wave = 1; (g as any).queue = [{ t: 1e9, enemy: 'minion1', wave: 0 }]; return g; };
const walker = (g: Game, id: EnemyId, dist: number, hp = 1e6, offset = 0): Enemy => { const e = (g as any).spawn(ENEMIES[id], 0, dist, offset, 0); e.hp = e.maxHp = hp; return e; };
/** Barracks whose men have already taken their places. */
const camp = (g: Game, branch?: Branch, level = 3, pad = 1): Tower => { const t = g.build(pad, 'barracks')!; if (branch) for (let l = 1; l < level; l++) g.upgrade(t, branch); run(g, 6); return t; };
const men = (g: Game) => g.squads.all;

describe('the soldiers take their places', () => {
  it('every build site of every map has a piece of road within reach of its barracks, at every level', () => {
    for (const id of LEVEL_IDS) LEVELS[id].pads.forEach((_, pad) => {
      const g = board({ level: id });
      const t = g.build(pad, 'barracks')!;
      expect(t.rally, `map ${id} pad ${pad}`).not.toBeNull();
      expect(Math.hypot(t.rally!.x - t.x, t.rally!.z - t.z)).toBeLessThanOrEqual(t.stats.range);
      expect(t.rally!.dist).toBeGreaterThanOrEqual(SQUAD.from);
      expect(t.rally!.dist).toBeLessThanOrEqual(g.level.path.length - SQUAD.before);
    });
  });
  it('three men walk to the road and stand there, apart from each other', () => {
    const g = board();
    const t = g.build(1, 'barracks')!;
    expect(men(g).map((s) => s.state)).toEqual(['walk', 'walk', 'walk']);
    run(g, 6);
    expect(men(g).map((s) => s.state)).toEqual(['post', 'post', 'post']);
    for (const a of men(g)) { expect(Math.hypot(a.x - t.rally!.x, a.z - t.rally!.z)).toBeLessThan(1.4); for (const b of men(g)) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.9); }
  });
  it('they go where they are sent, but not beyond the reach of their barracks, and let go of whom they stopped', () => {
    const g = board();
    const t = camp(g);
    const old = t.rally!.dist;
    const e = walker(g, 'minion1', old - 4);
    run(g, 3);
    expect(men(g).some((s) => s.foe === e)).toBe(true);
    const far = g.level.path.at(g.level.path.length);
    expect(g.rally(t, far.x, far.z)).toBe(true);
    expect(t.rally!.dist).not.toBeCloseTo(old);
    expect(Math.hypot(t.rally!.x - t.x, t.rally!.z - t.z)).toBeLessThanOrEqual(t.stats.range);
    expect(men(g).every((s) => !s.foe && s.state === 'walk')).toBe(true);
    expect([g.rally(t, NaN, 0), g.rally(t, 1e9, 0), g.rally(g.build(5, 'frost')!, 0, 0)]).toEqual([false, false, false]);
  });
  it('sold barracks take their men along', () => {
    const g = board();
    const t = camp(g);
    const e = walker(g, 'minion1', t.rally!.dist - 3);
    run(g, 2);
    g.sell(t);
    expect(men(g)).toHaveLength(0);
    const { dist } = e;
    run(g, 1);
    expect(e.dist).toBeGreaterThan(dist + 1);
  });
});

describe('before the first wave', () => {
  it('no time passes, so whoever is built or sent somewhere is there at once', () => {
    const g = new Game();
    g.gold = 1e5;
    const t = g.build(1, 'barracks')!;
    const there = () => men(g).every((s) => s.state === 'post' && Math.hypot(s.x - t.rally!.x, s.z - t.rally!.z) < 1.4);
    expect(there()).toBe(true);
    const was = t.rally!.dist;
    const p = g.level.path.at(was + 3);
    expect(g.rally(t, p.x, p.z)).toBe(true);
    expect(t.rally!.dist).not.toBe(was);
    expect(there()).toBe(true);
    expect(g.time).toBe(0);
  });
});

describe('the fight', () => {
  it('paladins stop several each: first everybody one, then more, and no more than they can', () => {
    for (const level of [2, 3]) {
      const g = board();
      const t = camp(g, 'a', level);
      const at = t.rally!.dist, n = t.stats.holds!;
      expect(n).toBeGreaterThan(1);
      const all = Array.from({ length: 3 * n + 1 }, (_, i) => walker(g, 'minion1', at - 4 - i * 0.1, 1e6, (i % 3) - 1));
      run(g, 2.2);
      const held = men(g).map((s) => s.foes.length);
      expect(held, `level ${level}`).toEqual([n, n, n]);
      run(g, 4);
      expect(all.filter((e) => e.dist > at + 1)).toHaveLength(1);
    }
    const g = board();
    const t = camp(g, 'a');
    for (const i of [-1, 0, 1]) walker(g, 'minion1', t.rally!.dist - 4, 1e6, i);
    run(g, 3);
    expect(men(g).map((s) => s.foes.length)).toEqual([1, 1, 1]);
  });
  it('each man stops one enemy, the fourth gets through, wraiths and lords are not stopped at all', () => {
    const g = board();
    const t = camp(g, 'b');
    t.stats = { ...t.stats, hp: 1e9 }; for (const s of men(g)) s.hp = 1e9; // nobody falls in this one
    const at = t.rally!.dist;
    const three = [0, 1, 2].map((i) => walker(g, 'minion1', at - 4 - i * 0.4, 1e6, i - 1));
    run(g, 4);
    expect(three.every((e) => e.dist < at)).toBe(true);
    expect(new Set(men(g).map((s) => s.foe)).size).toBe(3);
    const fourth = walker(g, 'minion1', at - 4);
    const ghost = walker(g, 'wraith1', at - 4);
    const lord = walker(g, 'boss1', at - 4);
    run(g, 7);
    for (const e of [fourth, ghost, lord]) expect(e.dist, e.def.id).toBeGreaterThan(at + 1);
    expect(three.every((e) => e.dist < at)).toBe(true);
  });
  it('nobody stands there forever: a holy knight beats whoever a cannon has pushed back, on every map and bend', () => {
    // a real one: minion2 waited beside the bend, out of reach, and the wave never ended
    for (const [level, pad, dist, gun] of [[3, 2, 18, 8], [1, 4, 22.5, 6]] as const) {
      const g = new Game({ level, seed: 1 });
      g.gold = 5000; g.lives = 1e6;
      const t = g.build(pad, 'barracks')!;
      g.upgrade(t, 'a'); g.upgrade(t, 'a');
      const p = g.level.path.at(dist);
      g.rally(t, p.x, p.z);
      g.build(gun, 'cannon');
      g.callWave();
      for (let i = 0; i < 60 * 1200 && g.phase === 'playing'; i++) { if (g.offer) g.take(g.offer[0]); g.advance(1 / 60 + 1e-9); }
      expect(g.phase, `map ${level}`).toBe('won');
    }
    // and in general: whoever waits in front of a man is struck, wherever that is
    for (const id of LEVEL_IDS) LEVELS[id].pads.forEach((_, pad) => {
      const g = board({ level: id });
      const t = camp(g, 'a', 3, pad);
      const es = [-1, 0, 1].map((o) => walker(g, 'minion1', t.rally!.dist - 5, 1e6, o * 0.95));
      run(g, 4);
      for (const s of men(g)) if (s.foe) s.foe.dist = Math.min(s.foe.dist, (g.squads as any).line(s, s.foe));
      const was = es.map((e) => e.hp);
      run(g, 4);
      es.forEach((e, i) => { if (men(g).some((s) => s.foes.includes(e))) expect(e.hp, `map ${id} pad ${pad} enemy ${i}`).toBeLessThan(was[i]); });
    });
  });
  it('to send them to the same place again and again does not keep them from harm', () => {
    const g = board();
    const t = camp(g, 'b');
    walker(g, 'warrior3', t.rally!.dist - 3);
    const p = g.level.path.at(t.rally!.dist);
    let struck = 0;
    for (let i = 0; i < 16; i++) { struck += run(g, 0.47).filter((e) => e.type === 'struck').length; g.rally(t, p.x, p.z); }
    expect(struck).toBeGreaterThan(2);
  });
  it('everybody gets one before anybody gets a second, also when all come along the same side', () => {
    const g = board();
    const t = camp(g, 'a');
    for (let i = 0; i < 3; i++) walker(g, 'minion1', t.rally!.dist - 4 - i * 0.1);
    run(g, 3);
    expect(men(g).map((s) => s.foes.length)).toEqual([1, 1, 1]);
  });
  it('he strikes the one he stops, not whoever runs past closer to him', () => {
    const g = board();
    const t = camp(g, 'b');
    const mine = walker(g, 'minion1', t.rally!.dist - 3);
    for (const s of men(g).slice(1)) { s.state = 'down'; s.t = 1e9; }
    run(g, 3);
    const [man] = men(g);
    expect(man.foe).toBe(mine);
    const other = walker(g, 'minion1', t.rally!.dist - 0.2);
    other.speed = 0;
    const blows = run(g, 3).flatMap((e) => (e.type === 'blow' ? e.to : []));
    expect(blows.length).toBeGreaterThan(1);
    expect(blows.every((e) => e === mine)).toBe(true);
  });
  it('one who is thrown far back is let go; of two squads the first on the road gets them', () => {
    const g = board();
    const t = camp(g, 'a');
    const e = walker(g, 'minion1', t.rally!.dist - 3);
    run(g, 2.5);
    expect(men(g).some((s) => s.foe === e)).toBe(true);
    e.dist -= 6;
    g.advance(1 / 60 + 1e-9);
    expect(men(g).some((s) => s.foes.length)).toBe(false);
    const two = board();
    const [a, b] = [camp(two, 'a', 3, 1), camp(two, 'a', 3, 3)];
    const q = two.level.path.at(a.rally!.dist + 1.2);
    two.rally(b, q.x, q.z);
    two.rally(a, two.level.path.at(a.rally!.dist).x, two.level.path.at(a.rally!.dist).z);
    run(two, 6);
    const [first, second] = [a, b].sort((x, y) => x.rally!.dist - y.rally!.dist);
    expect(second.rally!.dist).toBeGreaterThan(first.rally!.dist);
    for (let i = 0; i < 3; i++) walker(two, 'minion1', first.rally!.dist - 4 - i * 0.3, 1e6, i - 1);
    run(two, 3);
    expect(two.squads.of(first).map((s) => s.foes.length)).toEqual([1, 1, 1]);
  });
  it('on the way they fight nobody; the next one comes out of the gate, but not while the barracks are paralysed', () => {
    const g = board();
    const t = camp(g, 'a');
    const [man] = men(g);
    man.hp = 1; man.state = 'down'; man.t = 0.5;
    t.disabledT = 3;
    run(g, 2);
    expect(man.state).toBe('down');
    run(g, 1.6);
    expect(man.state).toBe('walk');
    expect(Math.hypot(man.x - t.x, man.z - t.z)).toBeLessThan(3);
    run(g, 6);
    const [here, there] = [g.level.path.at(t.rally!.dist), g.level.path.at(t.rally!.dist + 5)];
    walker(g, 'minion1', t.rally!.dist).speed = 0;
    g.rally(t, there.x, there.z);
    for (const s of men(g)) Object.assign(s, { x: here.x, z: here.z, swing: 0 });
    expect(run(g, 0.2).filter((e) => e.type === 'blow')).toHaveLength(0);
  });
  it('the banner and the twin mark help soldiers as they say', () => {
    const s = TOWERS.barracks.paths.b[1];
    const n = tune('barracks', s, 3, new Map([['banner', 1]]));
    expect([n.damage / s.damage, n.hp! / s.hp!]).toEqual([expect.closeTo(1 + LOOT.banner.damage), expect.closeTo(1 + LOOT.banner.hp)]);
    const blows = (twin: boolean) => { const g = board(); const t = camp(g, 'a'); if (twin) { g.offer = ['twin']; g.take('twin'); } walker(g, 'minion1', t.rally!.dist - 2).def = { ...ENEMIES.minion1, strike: 0.001 }; return run(g, 40).filter((e) => e.type === 'blow').length; };
    expect(blows(true) / blows(false)).toBeGreaterThan(1.1);
  });
  it('both sides strike; a fallen man is replaced after the time that the description names', () => {
    const g = board();
    const t = camp(g);
    walker(g, 'warrior3', t.rally!.dist - 3);
    const events = run(g, 6);
    expect(events.some((e) => e.type === 'blow')).toBe(true);
    const fallen = events.findIndex((e) => e.type === 'fallen');
    expect(fallen).toBeGreaterThan(0);
    const down = men(g).find((s) => s.state === 'down')!;
    expect(down.t).toBeLessThanOrEqual(t.stats.respawn!);
    g.enemies.forEach((e) => { e.hp = 0; e.dead = true; });
    run(g, t.stats.respawn! + 6);
    expect(men(g).map((s) => [s.state, s.hp])).toEqual(Array(3).fill(['post', t.stats.hp]));
  });
  it('once he is down, the one he stopped goes on', () => {
    const g = board();
    const t = camp(g);
    const e = walker(g, 'warrior3', t.rally!.dist - 3);
    for (const s of men(g).slice(1)) { s.state = 'down'; s.t = 1e9; }
    run(g, 12);
    expect(e.dist).toBeGreaterThan(t.rally!.dist + 2);
  });
  it('a frozen, stunned or casting enemy does not strike, a lord hits everybody near him in passing', () => {
    const g = board();
    const t = camp(g);
    const e = walker(g, 'warrior3', t.rally!.dist - 3);
    run(g, 2.2);
    for (const s of men(g)) s.hp = t.stats.hp!;
    e.freezeT = 3;
    run(g, 2.5);
    expect(men(g).every((s) => s.hp === t.stats.hp)).toBe(true);
    e.dead = true;
    walker(g, 'boss1', t.rally!.dist - 1);
    const hit = run(g, 2).find((ev) => ev.type === 'struck');
    expect(hit && 'soldiers' in hit && hit.soldiers.length).toBeGreaterThan(1);
  });
  it('they recover when nobody is left to fight, the holy knights even in the fight', () => {
    const g = board();
    const t = camp(g, 'a');
    men(g)[0].hp = 10;
    run(g, 2);
    const slow = men(g)[0].hp - 10;
    expect(slow).toBeGreaterThan(t.stats.hp! * t.stats.mend!);
    run(g, 12);
    expect(men(g)[0].hp).toBe(t.stats.hp);
    const plain = board();
    camp(plain);
    men(plain)[0].hp = 10;
    walker(plain, 'minion1', plain.towers[0].rally!.dist - 1.5, 1e6).def = { ...ENEMIES.minion1, strike: 0.001 };
    run(plain, 4);
    expect(men(plain)[0].hp).toBeLessThan(11);
  });
  it('armour stops its share, the axes cut through armour, the lances hit several at once', () => {
    const lost = (branch: Branch | undefined) => { const g = board(); const t = camp(g, branch); walker(g, 'minion3', t.rally!.dist - 2.5); const full = t.stats.hp!; for (const e of run(g, 4)) if (e.type === 'struck') return { hit: full - Math.min(...e.soldiers.map((s) => s.hp)) }; return { hit: 0 }; };
    expect(lost('a').hit / lost('b').hit).toBeLessThan(0.7);
    const blow = (branch: Branch, n: number) => { const g = board(); const t = camp(g, branch); for (let i = 0; i < n; i++) walker(g, 'minion1', t.rally!.dist - 2 - i * 0.2, 1e6, (i % 3) - 1); const all = run(g, 5).flatMap((e) => (e.type === 'blow' ? [e.to.length] : [])); return Math.max(...all); };
    expect([blow('a', 6), blow('b', 6), blow('c', 6)]).toEqual([1, 1, 4]);
  });
  it('drums make them strike faster, a roar keeps them from striking at all', () => {
    const blows = (what: 'drum' | 'roar' | '') => { const g = board({ skills: ['drum', 'fire'] }); const t = camp(g, 'a'); walker(g, 'minion1', t.rally!.dist - 2); run(g, 2); if (what === 'drum') g.useSkill('drum'); if (what === 'roar') t.disabledT = 9; return run(g, 7).filter((e) => e.type === 'blow').length; };
    expect(blows('drum') / blows('')).toBeCloseTo(1 + SKILLS.drum.haste, 0);
    expect(blows('drum')).toBeGreaterThan(blows('') * 1.25);
    expect(blows('roar')).toBe(0);
  });
  it('stones reckon with the soldiers, and the templar and the soldiers do not get in each other\'s way', () => {
    const g = board({ skills: ['guard', 'fire'] });
    const t = camp(g, 'a');
    const e = walker(g, 'rogue3', t.rally!.dist - 5);
    const guess = (g as any).ahead(e, 2.5);
    run(g, 2.5);
    expect(e.dist).toBeCloseTo(guess, 1);
    const p = g.level.path.at(t.rally!.dist + 1);
    g.useSkill('guard', p.x, p.z);
    run(g, 1);
    expect(e.dist).toBeLessThan(t.rally!.dist);
  });
});

describe('numbers and saves', () => {
  it('an upgrade and the banner keep the share of health', () => {
    const g = board();
    const t = camp(g);
    men(g)[1].hp = t.stats.hp! / 2;
    g.upgrade(t, 'b');
    expect(men(g)[1].hp / t.stats.hp!).toBeCloseTo(0.5);
    const { hp } = t.stats;
    g.offer = ['banner'];
    g.take('banner');
    expect(t.stats.hp).toBeCloseTo(hp! * (1 + LOOT.banner.hp));
    expect(men(g)[1].hp / t.stats.hp!).toBeCloseTo(0.5);
  });
  it('the descriptions quote the numbers the rules use', () => {
    for (const [level, branch] of FORMS) {
      const s = statsOf('barracks', level, branch);
      if (level === 1) expect(s.desc).toContain(`${s.respawn} 秒補員`); // later ones: in the table of numbers
      if (s.holds) expect(s.desc).toContain(`各擋住 ${s.holds} 個`);
      if (s.pierce) expect([s.pierce, s.desc]).toEqual([0.5, expect.stringContaining('一半護甲')]);
      if (s.guard) expect(s.desc).toContain(`少受 ${s.guard * 100}%`);
      if (s.sweep) expect(s.desc).toContain(`一次刺中 ${s.sweep} 個`);
    }
    const last = BRANCHES.map((b) => TOWERS.barracks.paths[b][1]);
    expect(last.filter((s) => s.desc.includes('補員最快')).map((s) => s.respawn)).toEqual([Math.min(...last.map((s) => s.respawn!))]);
    for (const b of BRANCHES) expect(TOWERS.barracks.paths[b][1].hp!).toBeGreaterThan(TOWERS.barracks.paths[b][0].hp! * 1.3);
  });
  it('a game with soldiers in the middle of a fight goes on exactly the same', () => {
    const g = new Game({ seed: 5 });
    g.build(1, 'barracks');
    g.callWave();
    run(g, 9);
    const t = g.towers[0], p = g.level.path.at(t.rally!.dist + 1.5);
    g.rally(t, p.x, p.z);
    for (let i = 0; i < 12; i++) {
      run(g, 1.7);
      if (g.offer) g.take(g.offer[0]);
      const h = Game.restore(JSON.parse(JSON.stringify(g.save())))!;
      expect(h).not.toBeNull();
      const now = (q: Game) => [q.squads.all.map((s) => [s.state, s.hp, s.x, s.z, s.t, s.swing, s.foe?.id]), q.enemies.map((e) => [e.dist, e.hp, e.blow]), q.towers[0].rally];
      expect(now(h)).toEqual(now(g));
    }
  });
});
