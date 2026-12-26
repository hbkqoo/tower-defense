import { describe, expect, it } from 'vitest';
import { BRANCHES, ENEMIES, SKILLS, TOWERS, TOWER_KINDS, hpScale, type EnemyId, type TowerKind } from '../src/sim/config';
import { Game, type Enemy, type GameEvent, type GameOptions } from '../src/sim/game';
import { LOOT, LOOT_IDS, SPOILS, lootDef, offersBefore, tune, type LootId } from '../src/sim/loot';

const run = (g: Game, seconds: number) => { const all: GameEvent[] = []; for (let i = 0; i < Math.round(seconds * 60); i++) { g.advance(1 / 60 + 1e-9); all.push(...g.takeEvents()); } return all; };
/** A battle that goes on by itself: somebody of a later wave is always still to come. */
const board = (o: Partial<GameOptions> = {}) => { const g = new Game(o); g.gold = 1e6; g.phase = 'playing'; g.wave = 1; (g as any).queue = [{ t: 1e9, enemy: 'minion1', wave: 0 }]; return g; };
const dummy = (g: Game, id: EnemyId, dist: number, hp = 1e6): Enemy => { const e = (g as any).spawn(ENEMIES[id], 0, dist, 0, 0); e.hp = e.maxHp = hp; return e; };
const give = (g: Game, ...ids: LootId[]) => { for (const id of ids) { g.offer = [id]; expect(g.take(id)).toBe(true); } };
/** Beats the waves before this one at once. */
const beat = (g: Game, waves: number) => { g.wave = waves; (g as any).queue = []; g.enemies = []; run(g, 0.05); };
const hurt = (g: Game, e: Enemy, amount: number, type: 'physical' | 'magic' = 'magic') => { const was = e.hp; (g as any).damage(e, amount, type, null); return was - e.hp; };

describe('when there is something to choose', () => {
  it('after waves 2, 4, 6 and 8 of a campaign, never after the last', () => {
    const g = new Game();
    g.phase = 'playing';
    const seen: number[] = [];
    for (let w = 1; w <= 10; w++) { beat(g, w); if (g.offer) { seen.push(w); expect(g.offer).toHaveLength(SPOILS.choices); expect(new Set(g.offer).size).toBe(SPOILS.choices); g.take(g.offer[0]); } }
    expect(seen).toEqual([2, 4, 6, 8]);
    expect(g.phase).toBe('won');
  });
  it('after every third wave of an endless game, on and on', () => {
    const g = new Game({ mode: 'endless' });
    g.phase = 'playing';
    for (let w = 1; w <= 120; w++) { beat(g, w); expect(!!g.offer, `wave ${w}`).toBe(w % 3 === 0); if (g.offer) { expect(g.offer.length).toBeGreaterThan(1); g.take(g.offer[w % g.offer.length]); } }
  });
  it('two at once are given one after the other, and none when the last wave falls in the same moment', () => {
    const g = new Game();
    g.phase = 'playing';
    beat(g, 4);
    g.take(g.offer![0]);
    expect(g.offer).not.toBeNull();
    g.take(g.offer![0]);
    expect(g.offer).toBeNull();
    const last = new Game();
    last.phase = 'playing';
    beat(last, 10);
    expect(last.phase).toBe('won');
    expect(last.offer).toBeNull();
  });
  it('everything stands still until the choice, and no wave or skill can be called', () => {
    const g = board();
    const e = dummy(g, 'minion1', 5);
    g.offer = ['oil'];
    const { time } = g;
    const { dist } = e;
    run(g, 2);
    expect([g.time, e.dist]).toEqual([time, dist]);
    (g as any).queue = [];
    expect([g.canCallWave, g.callWave(), g.canUse('fire'), g.useSkill('ice')]).toEqual([false, false, false, false]);
    expect(g.take('crown')).toBe(false); // not on the table
    expect(g.take('oil')).toBe(true);
    expect(g.take('oil')).toBe(false);
    run(g, 0.5);
    expect(e.dist).toBeGreaterThan(dist);
  });
  it('offers only what is of use, and nothing twice that does not add up', () => {
    const own: Record<string, TowerKind[]> = {};
    for (const id of LOOT_IDS) if (lootDef(id).kinds) own[id] = [...lootDef(id).kinds!];
    expect(new Set(Object.values(own).flat())).toEqual(new Set(TOWER_KINDS)); // every tower has a find of its own
    for (let seed = 1; seed <= 150; seed++) {
      const g = new Game({ seed, mode: 'endless' });
      g.gold = 1e6;
      const kind = TOWER_KINDS[seed % 10];
      g.build(0, kind);
      g.phase = 'playing';
      for (let w = 3; w <= 30; w += 3) {
        beat(g, w);
        for (const id of g.offer!) {
          expect(own[id]?.includes(kind) ?? true, `${id} for ${kind}`).toBe(true);
          expect(id === 'oil' || id === 'resonance', `${id} is of no use`).toBe(false); // full lives, and a single tower
          expect(g.has(id) && !lootDef(id).again, `${id} again`).toBeFalsy();
        }
        g.take(g.offer![seed % g.offer!.length]);
      }
    }
  });
  it('great finds are rare at first and come more often later', () => {
    const share = (wave: number) => { let n = 0; for (let seed = 1; seed <= 1500; seed++) { const g = new Game({ seed: seed * 7919 }); g.phase = 'playing'; (g as any).offers = wave / 2 - 1; g.wave = 0; (g as any).owed = 1; (g as any).lay(); n += g.offer!.filter((id) => lootDef(id).rarity === 'legend').length; } return n / 1500 / 3; };
    const [first, last] = [share(2), share(8)];
    expect(first).toBeGreaterThan(0.03);
    expect(first).toBeLessThan(0.1);
    expect(last).toBeGreaterThan(first * 1.8);
    expect(last).toBeLessThan(0.3);
  });
  it('what is found does not change who comes', () => {
    const who = (pick: number) => { const g = new Game({ seed: 77 }); g.gold = 1e5; for (let i = 0; i < 8; i++) g.build(i, 'catapult'); g.callWave(); const out: string[] = []; for (let i = 0; i < 60 * 150; i++) { if (g.offer) g.take(g.offer[pick]); g.advance(1 / 60 + 1e-9); for (const e of g.takeEvents()) if (e.type === 'spawn' && !e.revived) out.push(e.enemy.def.id); } return out.slice(0, 40).join(); };
    expect(who(0)).toBe(who(2));
  });
  it('drawing the finds leaves the dice of the battle alone: everybody comes out where he would have anyway', () => {
    const g = new Game({ seed: 77 });
    g.phase = 'playing';
    const dice = () => (g as any).seed as number;
    const was = dice();
    for (const w of [2, 4]) { beat(g, w); expect(g.offer).not.toBeNull(); g.take(g.offer![1]); }
    expect(dice()).toBe(was);
  });
});

describe('what it does', () => {
  it('without anything the numbers of a tower are the very same', () => {
    const g = new Game();
    for (const kind of TOWER_KINDS) expect(g.baseOf(kind)).toBe(TOWERS[kind].base);
  });
  it('towers that stand, towers to come and upgrades all get better', () => {
    const g = board();
    const t = g.build(0, 'ballista')!;
    const { base, paths } = TOWERS.ballista;
    give(g, 'whetstone', 'hawkeye', 'quiver', 'mason');
    const more = 1 + LOOT.whetstone.damage + LOOT.quiver.damage;
    expect(t.stats.damage).toBeCloseTo(base.damage * more);
    expect(t.stats.range).toBeCloseTo(base.range * (1 + LOOT.hawkeye.range));
    expect(g.build(1, 'ballista')!.stats).toEqual(t.stats);
    const up = g.upgradesOf(t)[1].stats;
    expect(up.damage).toBeCloseTo(paths.b[0].damage * more);
    expect(up.cost).toBe(Math.round(paths.b[0].cost * (1 - LOOT.mason.discount)));
    const { gold } = g;
    g.upgrade(t, 'b');
    expect(gold - g.gold).toBe(up.cost);
    expect(t.stats).toEqual(up);
    expect(TOWERS.ballista.base).toBe(base); // the tables themselves stay as they are
    expect(base.damage).not.toBe(t.stats.damage);
  });
  it('each tower find helps its own kind and nobody else', () => {
    for (const id of LOOT_IDS) {
      const { kinds } = lootDef(id);
      if (!kinds) continue;
      for (const kind of TOWER_KINDS) for (const b of BRANCHES) {
        const s = TOWERS[kind].paths[b][1];
        const now = tune(kind, s, 3, new Map([[id, 1]]));
        if (kinds.includes(kind)) expect(now, `${id} ${kind} ${b}`).not.toEqual(s); else expect(now, `${id} ${kind} ${b}`).toEqual(s);
      }
    }
  });
  it('magic counts for fire and poison as well, the crown only on level 3, and the same find adds up', () => {
    const s = TOWERS.poison.paths.a[1];
    const one = tune('poison', s, 3, new Map([['stardust', 1]]));
    const two = tune('poison', s, 3, new Map([['stardust', 2]]));
    expect(one.poisonDps! / s.poisonDps!).toBeCloseTo(1 + LOOT.stardust.damage);
    expect(two.poisonDps! / s.poisonDps!).toBeCloseTo(1 + 2 * LOOT.stardust.damage);
    const c = TOWERS.catapult.paths.a[1];
    expect(tune('catapult', c, 3, new Map([['stardust', 1]])).burnDps! / c.burnDps!).toBeCloseTo(1 + LOOT.stardust.damage);
    const m = TOWERS.musket.paths.a;
    expect(tune('musket', m[0], 2, new Map([['crown', 1]])).damage).toBe(m[0].damage);
    expect(tune('musket', m[1], 3, new Map([['crown', 1]])).damage).toBeCloseTo(m[1].damage * (1 + LOOT.crown.damage));
  });
  it('gold, lives and the shovel', () => {
    const g = board();
    g.gold = 0;
    g.lives = 17;
    const { coffin } = g;
    give(g, 'coffin');
    expect(g.gold).toBe(coffin);
    expect(coffin).toBe(LOOT.coffin.gold + LOOT.coffin.perWave);
    give(g, 'oil');
    expect(g.lives).toBe(g.maxLives); // never more than at the start
    give(g, 'gravedigger');
    const e = dummy(g, 'minion1', 10, 1);
    const { gold } = g;
    hurt(g, e, 50);
    expect(g.gold - gold).toBe(ENEMIES.minion1.reward + 1);
  });
  it('towers attack faster, and strike twice now and then', () => {
    const shots = (...ids: LootId[]) => { const g = board(); const t = g.build(0, 'musket')!; const at = g.level.path.nearest(t.x, t.z).dist; const e = dummy(g, 'warrior3', at); e.speed = 0; give(g, ...ids); run(g, 60); return t.shots; };
    const plain = shots();
    expect(shots('clockwork') / plain).toBeCloseTo(1 + LOOT.clockwork.haste, 1);
    expect(shots('twin') / plain).toBeGreaterThan(1.12);
    expect(shots('twin') / plain).toBeLessThan(1.25);
  });
  it('enemies: chains slow them, the oath hurries them, the bounty is on lords only', () => {
    const g = board();
    const e = dummy(g, 'minion1', 5);
    const lord = dummy(g, 'boss1', 5);
    const { speed } = e;
    const [a, b] = [hurt(g, e, 100), hurt(g, lord, 100)];
    give(g, 'headhunter');
    expect(hurt(g, e, 100)).toBeCloseTo(a);
    expect(hurt(g, lord, 100)).toBeCloseTo(b * (1 + LOOT.headhunter.damage));
    give(g, 'chains');
    expect(g.speedOf(e)).toBeCloseTo(speed * (1 - LOOT.chains.slow));
    give(g, 'wrath');
    expect(g.speedOf(e)).toBeCloseTo(speed * (1 - LOOT.chains.slow + LOOT.wrath.speed));
  });
  it('the fallen blow up and take others along, one after the other', () => {
    const g = board();
    const line = [10, 11.5, 13, 14.5].map((d) => dummy(g, 'minion1', d, 100));
    for (const e of line.slice(1)) e.hp = 5;
    const far = dummy(g, 'warrior1', 30);
    give(g, 'corpse');
    hurt(g, line[0], 1000);
    expect(line.every((e) => e.dead)).toBe(true); // each of them only reaches the next one
    expect(far.hp).toBe(far.maxHp);
    expect(g.kills).toBe(4);
  });
  it('the ember lights the fire again, once', () => {
    const g = board();
    give(g, 'phoenix');
    const other = dummy(g, 'warrior1', 20);
    g.lives = 1;
    dummy(g, 'minion1', g.level.path.length - 0.05);
    const events = run(g, 0.5);
    expect(events.some((e) => e.type === 'phoenix')).toBe(true);
    expect([g.phase, g.lives]).toEqual(['playing', LOOT.phoenix.lives]);
    expect(other.freezeT).toBeGreaterThan(LOOT.phoenix.freeze - 0.6);
    g.lives = 1;
    dummy(g, 'minion1', g.level.path.length - 0.05);
    run(g, 0.5);
    expect(g.phase).toBe('lost');
  });
  it('skills: sooner again, longer and stronger, and every kill brings them nearer', () => {
    const g = board({ skills: ['ice', 'drum'] });
    const e = dummy(g, 'minion1', 10);
    give(g, 'hourglass', 'saint');
    g.useSkill('ice');
    g.useSkill('drum');
    expect(g.waits.ice).toBeCloseTo(SKILLS.ice.cooldown * (1 - LOOT.hourglass.cooldown));
    expect(e.freezeT).toBeCloseTo(SKILLS.ice.freeze * (1 + LOOT.saint.more));
    expect(g.drumT).toBeCloseTo(SKILLS.drum.time * (1 + LOOT.saint.more));
    give(g, 'rift');
    const { ice } = g.waits;
    hurt(g, e, 1e9);
    expect(ice - g.waits.ice).toBeCloseTo(LOOT.rift.seconds);
  });
  it('the rift helps both skills', () => {
    const g = board({ skills: ['ice', 'drum'] });
    give(g, 'rift');
    g.useSkill('ice');
    g.useSkill('drum');
    const { ice, drum } = g.waits;
    hurt(g, dummy(g, 'minion1', 10, 1), 10);
    expect([ice - g.waits.ice, drum - g.waits.drum].map((n) => +n.toFixed(6))).toEqual([LOOT.rift.seconds, LOOT.rift.seconds]);
  });
  it('the relic makes the sacred fire hit harder, burn hotter and longer', () => {
    const fire = (...ids: LootId[]) => { const g = board({ skills: ['fire', 'ice'] }); const e = dummy(g, 'minion1', 10); give(g, ...ids); e.speed = 0; expect(g.useSkill('fire', e.x, e.z)).toBe(true); let first = 0; for (let i = 0; i < 90 && !first; i++) { g.advance(1 / 60 + 1e-9); first = e.maxHp - e.hp; } return { first, dps: e.burnDps, burn: e.burnT, stun: e.stunT }; };
    const [plain, blessed] = [fire(), fire('saint')];
    expect(plain.first).toBeGreaterThan(0);
    for (const k of ['first', 'dps', 'burn', 'stun'] as const) expect(blessed[k] / plain[k], k).toBeCloseTo(1 + LOOT.saint.more, 1);
  });
  it('the fallen hurt those around by a share of the health they had', () => {
    const g = board();
    const [a, b] = [dummy(g, 'minion1', 10, 1000), dummy(g, 'minion1', 10.5)];
    give(g, 'corpse');
    const plain = hurt(g, b, 1000 * LOOT.corpse.share);
    const was = b.hp;
    hurt(g, a, 1e6);
    expect(plain).toBeGreaterThan(0);
    expect(was - b.hp).toBeCloseTo(plain);
  });
  it('beams, which do not strike, get more damage from the twin mark instead; the oath counts for fire and poison', () => {
    const holy = TOWERS.holy.paths.a[1];
    expect(holy.attack).toBe('beam');
    expect(tune('holy', holy, 3, new Map([['twin', 1]])).damage).toBeCloseTo(holy.damage * (1 + LOOT.twin.beam));
    const m = TOWERS.musket.paths.a[1];
    expect(tune('musket', m, 3, new Map([['twin', 1]])).damage).toBe(m.damage);
    const [c, p] = [TOWERS.catapult.paths.a[1], TOWERS.poison.paths.a[1]];
    expect(tune('catapult', c, 3, new Map([['wrath', 1]])).burnDps! / c.burnDps!).toBeCloseTo(1 + LOOT.wrath.damage);
    expect(tune('poison', p, 3, new Map([['wrath', 1]])).poisonDps! / p.poisonDps!).toBeCloseTo(1 + LOOT.wrath.damage);
  });
  it('the powder is for the blast, not for the fire afterwards', () => {
    const c = TOWERS.catapult.paths.a[1];
    const t = tune('catapult', c, 3, new Map([['powder', 1]]));
    expect([t.damage / c.damage, t.burnDps]).toEqual([expect.closeTo(1 + LOOT.powder.damage), c.burnDps]);
  });
  it('the crystal doubles the burst of the ice', () => {
    const burst = (frozen: boolean, ...ids: LootId[]) => {
      const g = board();
      const t = g.build(0, 'cannon')!;
      t.disabledT = 1e9;
      const [a, b] = [dummy(g, 'minion1', 10), dummy(g, 'minion1', 11)];
      give(g, ...ids);
      if (frozen) a.freezeT = 1;
      (g as any).stepProjectile({ id: 0, tower: t, target: a, stats: t.stats, freeze: false, slot: 0, x0: a.x, z0: a.z, x: a.x, z: a.z, tx: a.x, tz: a.z, t: 0, duration: 0.01, struck: null, back: false }, 0.02);
      return b.maxHp - b.hp;
    };
    const plain = burst(true) - burst(false);
    expect(plain).toBeGreaterThan(0);
    expect((burst(true, 'resonance') - burst(false, 'resonance')) / plain).toBeCloseTo(1 + LOOT.resonance.more);
  });
  it('combos do twice as much with the crystal', () => {
    const zap = (...ids: LootId[]) => { const g = board(); const t = g.build(0, 'storm')!; give(g, ...ids); const all = Array.from({ length: 9 }, (_, i) => dummy(g, 'minion1', 10 + i)); all[0].slow = 0.4; all[0].slowT = 5; (g as any).chain(t, all[0]); return all.filter((e) => e.hp < e.maxHp).length; };
    expect(zap('resonance') - zap()).toBe(2);
  });
  it('the crystal is only offered while two towers work together', () => {
    const g = board();
    g.build(0, 'cannon');
    g.build(1, 'catapult'); // both on the same side of the same combo
    expect((g as any).worth('resonance')).toBe(false);
    g.build(2, 'poison');
    expect((g as any).worth('resonance')).toBe(true); // burning stones and poison
  });
  it('says which towers it helps', () => {
    const g = board();
    const [a, b] = [g.build(0, 'ballista')!, g.build(1, 'frost')!];
    expect(g.helped('quiver')).toEqual([a]);
    expect(g.helped('stardust')).toEqual([b]);
    expect(g.helped('hawkeye')).toEqual([a, b]);
    expect(g.helped('mason')).toEqual([]);
  });
  it('enemies grow with every choice there has been', () => {
    expect([0, 1, 2, 3, 4, 8].map((w) => offersBefore(w, 'campaign'))).toEqual([0, 0, 1, 1, 2, 4]);
    expect([2, 3, 9].map((w) => offersBefore(w, 'endless'))).toEqual([0, 1, 3]);
    const g = board();
    const e = (g as any).spawn(ENEMIES.minion1, 4, 0, 0, 0) as Enemy;
    expect(e.maxHp).toBeCloseTo(ENEMIES.minion1.hp * hpScale(4, 'minion') * g.level.hp * (1 + 2 * SPOILS.hp));
  });
});

describe('saving', () => {
  it('a game goes on with what was found, and with an open choice', () => {
    const g = new Game({ seed: 11 });
    g.gold = 0; // an honest game: everything below is in the log
    const h = new Game({ seed: 11 });
    h.build(1, 'ballista'); h.build(2, 'ballista');
    h.callWave();
    for (let i = 0; i < 60 * 200 && h.has('coffin') + h.loot.size < 1 && h.phase === 'playing'; i++) { h.advance(1 / 60 + 1e-9); if (h.offer) break; }
    expect(h.offer).not.toBeNull();
    const open = Game.restore(JSON.parse(JSON.stringify(h.save())))!;
    expect(open.offer).toEqual(h.offer);
    for (const q of [h, open]) { q.take(q.offer![1]); for (let i = 0; i < 600; i++) q.advance(1 / 60 + 1e-9); }
    expect([...open.loot]).toEqual([...h.loot]);
    const later = Game.restore(JSON.parse(JSON.stringify(h.save())))!;
    expect([...later.loot]).toEqual([...h.loot]);
    expect(later.towers.map((t) => t.stats)).toEqual(h.towers.map((t) => t.stats));
    const forged = JSON.parse(JSON.stringify(h.save()));
    forged.log.find((a: any) => a[1] === 'loot')[2] = LOOT_IDS.find((id) => !open.loot.has(id) && lootDef(id).rarity === 'legend');
    expect(Game.restore(forged)).toBeNull();
  });
});
