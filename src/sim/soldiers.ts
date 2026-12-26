import { LOOT } from './loot';
import { FEATS, SQUAD, strikeScale } from './config';
import type { Enemy, Game, Tower } from './game';
import type { PathSample } from './path';

/** stands for the hero among the soldiers */
const HERO_ID = -1;
/** A place on the road, and how far along it lies. */
export interface Post extends PathSample { dist: number }

export interface Soldier {
  id: number; tower: Tower;
  /** which of the squad: the first stands in the middle of the road */
  slot: number;
  hp: number; x: number; z: number;
  /** where he looks */
  dx: number; dz: number;
  /** walk: on the way to his place, stops nobody; post: there; down: fallen, the next one comes after t seconds */
  state: 'walk' | 'post' | 'down';
  t: number;
  /** whom he stops, the first one first; and the one he looks at */
  foes: Enemy[]; foe: Enemy | null;
  /** seconds until he strikes again, and since he was last in a fight */
  swing: number; calm: number;
}

/** The soldiers of all barracks: they stand on the road, each stops an enemy or more, and they fight until one of the two falls. */
export class Squads {
  all: Soldier[] = [];
  constructor(private readonly g: Game) {}

  of(t: Tower): Soldier[] { return this.all.filter((s) => s.tower === t); }

  /** The place on the road within the reach of this tower that is closest to the given one: not on the graves nor on the altar. */
  postNear(t: Tower, x: number, z: number): Post | null {
    const { path } = this.g.level;
    let best: Post | null = null, away = Infinity;
    for (let dist = SQUAD.from; dist <= path.length - SQUAD.before; dist += 0.25) {
      const p = path.at(dist);
      if (Math.hypot(p.x - t.x, p.z - t.z) > t.stats.range) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < away) { away = d; best = { dist, ...p }; }
    }
    return best;
  }

  /** The first squad of new barracks marches to the road right away. */
  muster(t: Tower): void {
    t.rally = this.postNear(t, t.x, t.z);
    for (let slot = 0; slot < t.stats.soldiers!; slot++) this.all.push({ id: this.g.newId(), tower: t, slot, hp: t.stats.hp!, x: t.x, z: t.z, dx: 0, dz: 1, state: 'walk', t: 0, foes: [], foe: null, swing: 0, calm: 0 });
    this.settle(t);
  }

  /** No time passes before the first wave: whoever is sent somewhere is there at once. */
  private settle(t: Tower): void { if (this.g.phase === 'ready') for (const s of this.of(t)) this.walk(s, 1e3); }

  dismiss(t: Tower): void { this.all = this.all.filter((s) => s.tower !== t); }

  /** Better numbers: everybody keeps the share of his health that he has. */
  restat(t: Tower, before: number): void { for (const s of this.of(t)) s.hp *= t.stats.hp! / before; }

  order(t: Tower, post: Post): void {
    t.rally = post;
    for (const s of this.of(t)) if (s.state !== 'down') { s.state = 'walk'; s.foes = []; s.foe = null; }
    this.settle(t);
  }

  /** Where he stands along the road, and to its side. */
  private home(s: Soldier): { dist: number; side: number } {
    return { dist: s.tower.rally!.dist - (s.slot ? 0.5 : 0), side: [0, -1.25, 1.25][s.slot] };
  }
  /** Where the enemy that he stops has to wait. */
  private line(s: Soldier, e: Enemy): number { return this.home(s).dist - SQUAD.gap - e.def.radius * 0.5; }

  /** Who stops this enemy on its way to there, if anybody does. */
  private stopper(e: Enemy, to: number): Soldier | null {
    if (e.def.boss || e.def.kind === 'wraith' || !e.speed) return null;
    const mine = this.all.find((s) => s.foes.includes(e));
    if (mine) return mine;
    let best: Soldier | null = null;
    for (const s of this.all) {
      if (s.state !== 'post' || s.foes.length >= (s.tower.stats.holds ?? 1)) continue;
      // the whole squad reaches out at the same place, so that the one on his side of the road gets him
      const { dist } = s.tower.rally!;
      if (e.dist >= this.home(s).dist || to < dist - SQUAD.grasp) continue;
      const other = best && best.tower.rally!.dist;
      // whoever has nobody yet goes first
      const apart = (q: Soldier) => q.foes.length * 10 + Math.abs(this.home(q).side - e.offset);
      if (!best || dist < other! || (dist === other && apart(s) < apart(best))) best = s;
    }
    return best;
  }

  /** The two stand face to face. Then both can strike, however wide the road or sharp the bend: were one out of reach of the other, they would stand there forever. */
  private clash(s: Soldier, e: Enemy): boolean { return s.foes.includes(e) && e.dist >= this.line(s, e) - 0.35; }

  /** Somebody stands in its way, and it has come as far as it can. */
  stops(e: Enemy): boolean { return this.all.some((s) => this.clash(s, e)); }

  /** Where the enemy would be stopped on its way to there; does not change anything. */
  limit(e: Enemy, to: number): number {
    const s = this.stopper(e, to);
    return s ? Math.min(to, Math.max(e.dist, this.line(s, e))) : to;
  }

  /** The same, and now he has him. */
  hold(e: Enemy, to: number): number {
    const s = this.stopper(e, to);
    if (!s) return to;
    if (!s.foes.includes(e)) { s.foes.push(e); s.foe ??= e; }
    return Math.min(to, Math.max(e.dist, this.line(s, e)));
  }

  step(dt: number): void {
    for (const s of this.all) {
      if (s.state === 'down') { this.rise(s, dt); continue; }
      const { stats } = s.tower;
      s.calm += dt;
      // thrown back, he has to come again
      if (s.foes.length) { s.foes = s.foes.filter((e) => !e.dead && e.dist >= this.line(s, e) - SQUAD.grasp - 0.4); s.foe = s.foes[0] ?? null; }
      s.hp = Math.min(stats.hp!, s.hp + stats.hp! * dt * ((stats.mend ?? 0) + (s.calm > SQUAD.calm ? SQUAD.rest : 0)));
      this.walk(s, dt);
      if (s.state === 'post' && s.tower.disabledT <= 0) this.fight(s, dt * this.g.feats.paceOf(s.tower));
    }
    for (const e of this.g.enemies) if (e.def.strike && this.g.ableToFight(e)) this.struck(e, dt);
  }

  private rise(s: Soldier, dt: number): void {
    if (s.tower.disabledT > 0 || (s.t -= dt) > 0) return;
    Object.assign(s, { state: 'walk', t: 0, hp: s.tower.stats.hp!, x: s.tower.x, z: s.tower.z, calm: 0, swing: 0 });
  }

  private walk(s: Soldier, dt: number): void {
    const { dist, side } = this.home(s);
    const p = this.g.level.path.at(dist);
    // he steps halfway to the side of the one he stops
    const off = s.foe ? (side + s.foe.offset) / 2 : side;
    const x = p.x - p.dz * off - s.x, z = p.z + p.dx * off - s.z, d = Math.hypot(x, z), go = SQUAD.speed * dt;
    if (d <= go) { s.x += x; s.z += z; s.state = 'post'; } else { s.x += (x / d) * go; s.z += (z / d) * go; }
    if (s.state === 'walk') { s.dx = x / (d || 1); s.dz = z / (d || 1); } else if (!s.foe) { s.dx = -p.dx; s.dz = -p.dz; }
    if (s.foe) { const l = Math.hypot(s.foe.x - s.x, s.foe.z - s.z) || 1; s.dx = (s.foe.x - s.x) / l; s.dz = (s.foe.z - s.z) / l; }
  }

  private fight(s: Soldier, dt: number): void {
    const { tower } = s, { stats } = tower;
    s.swing -= dt;
    if (s.swing > 0) return;
    const reach = stats.reach!;
    const near = this.g.enemies.map((e) => ({ e, d: Math.hypot(e.x - s.x, e.z - s.z) - e.def.radius })).filter(({ e, d }) => (d <= reach || this.clash(s, e)) && this.g.hittable(e));
    if (!near.length) { s.swing = 0; return; }
    near.sort((a, b) => +(b.e === s.foe) - +(a.e === s.foe) || +s.foes.includes(b.e) - +s.foes.includes(a.e) || a.d - b.d);
    const hit = near.slice(0, stats.sweep ?? 1).map(({ e }) => e);
    s.swing = stats.cooldown / (1 + this.g.hasteOf(tower));
    s.calm = 0;
    tower.shots++;
    if (this.g.has('twin') && tower.shots % LOOT.twin.every === 0) s.swing = Math.min(s.swing, LOOT.twin.wait);
    this.g.emit({ type: 'blow', soldier: s, to: hit });
    for (const e of hit) { this.g.damage(e, stats.damage, stats.type, tower, stats.pierce); if (!e.dead) this.g.applyEffects(e, stats, tower); }
  }

  /** An enemy strikes the one who stops it; a boss all who stand close, in passing. */
  private struck(e: Enemy, dt: number): void {
    const near = e.def.boss
      ? this.all.filter((s) => s.state !== 'down' && Math.hypot(s.x - e.x, s.z - e.z) < SQUAD.bossReach)
      : this.all.filter((s) => this.clash(s, e));
    const hero = this.g.hero?.meets(e) ? this.g.hero : null;
    if (!near.length && !hero) return;
    e.blow -= dt;
    if (e.blow > 0) return;
    e.blow = e.def.boss ? SQUAD.bossEvery : SQUAD.every;
    if (near.length) this.g.emit({ type: 'struck', enemy: e, soldiers: near });
    for (const s of near) this.wound(s, e, 1);
    if (hero) { this.g.emit({ type: 'heroHurt', enemy: e }); hero.wound(e); }
  }

  private wound(s: Soldier, e: Enemy, times: number): void {
    s.calm = 0;
    s.hp -= e.def.strike! * times * strikeScale(e.wave) * (1 - (s.tower.stats.guard ?? 0));
    if (s.hp > 0) return;
    s.hp = 0;
    s.state = 'down';
    s.foes = [];
    s.foe = null;
    s.t = s.tower.stats.respawn!;
    this.g.emit({ type: 'fallen', soldier: s, enemy: e });
  }

  /** A lord who charges throws aside whoever stands in his way, each of them once. */
  fling(e: Enemy, flung: Set<number>): void {
    const { hero } = this.g;
    if (hero?.meets(e) && !flung.has(HERO_ID)) { flung.add(HERO_ID); this.g.emit({ type: 'heroHurt', enemy: e }); hero.wound(e, FEATS.charge.blow); }
    const hit = this.all.filter((s) => s.state !== 'down' && !flung.has(s.id) && Math.hypot(s.x - e.x, s.z - e.z) < SQUAD.bossReach);
    if (!hit.length) return;
    this.g.emit({ type: 'struck', enemy: e, soldiers: hit });
    for (const s of hit) { flung.add(s.id); this.wound(s, e, FEATS.charge.blow); }
  }
}
