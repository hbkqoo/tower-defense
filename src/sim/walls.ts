import { SQUAD, WALL, WALLS, strikeScale, type Branch, type WallStats } from './config';
import type { Enemy, Game } from './game';
import { ROAD } from './levels';
import type { PathSample } from './path';

/** A barricade across the road. */
export interface Barricade extends PathSample {
  id: number; dist: number; level: number; branch: Branch | null; stats: WallStats; hp: number; spent: number;
  /** seconds since it was last struck */
  calm: number;
  /** who waits before it, the first one first */
  held: Enemy[];
}
/** Why there can be none: too many, or too close to another one. */
export type WallTrouble = 'full' | 'near';

/** The barricades: they bar the whole road, and whoever is stopped tears them down. The dead without a body pass through, lords break them in passing. */
export class Walls {
  all: Barricade[] = [];
  /** seconds until there is wood for another one, for each that has been torn down */
  private missing: number[] = [];
  constructor(private readonly g: Game) {}

  get left(): number { return WALL.max - this.all.length - this.missing.length; }
  /** seconds until there can be another one */
  get wait(): number { return this.left > 0 || !this.missing.length ? 0 : Math.min(...this.missing); }

  /** The place on the road that is meant by a click here, the closest one possible at either end; null: not on the road. */
  spot(x: number, z: number): { post: PathSample & { dist: number }; trouble: WallTrouble | null } | null {
    const { path } = this.g.level;
    const { dist: at, away } = path.nearest(x, z);
    if (away > ROAD) return null;
    const dist = Math.min(path.length - SQUAD.before, Math.max(SQUAD.from, at));
    return { post: { dist, ...path.at(dist) }, trouble: this.all.some((w) => Math.abs(w.dist - dist) < WALL.gap) ? 'near' : this.left <= 0 ? 'full' : null };
  }
  at(x: number, z: number): Barricade | undefined {
    const { dist, away } = this.g.level.path.nearest(x, z);
    return away > ROAD + 0.2 ? undefined : this.all.find((w) => Math.abs(w.dist - dist) < 1.1);
  }

  place(x: number, z: number): Barricade | null {
    const s = this.spot(x, z);
    if (!s || s.trouble) return null;
    const stats = WALLS.base;
    const w: Barricade = { id: this.g.newId(), ...s.post, level: 1, branch: null, stats, hp: stats.hp, spent: stats.cost, calm: 1e3, held: [] };
    this.all.push(w);
    return w;
  }

  upgradesOf(w: Barricade): { branch: Branch; stats: WallStats }[] {
    if (w.level === 1) return (['a', 'b', 'c'] as const).map((branch) => ({ branch, stats: WALLS.paths[branch][0] }));
    return w.level === 2 ? [{ branch: w.branch!, stats: WALLS.paths[w.branch!][1] }] : [];
  }
  /** Stronger, and whole again. */
  upgrade(w: Barricade, o: { branch: Branch; stats: WallStats }): void {
    Object.assign(w, { level: w.level + 1, branch: o.branch, stats: o.stats, hp: o.stats.hp, spent: w.spent + o.stats.cost });
  }
  private remove(w: Barricade): void { this.all = this.all.filter((q) => q !== w); }
  /** In the middle of a fight its wood is lost as well: nobody gets out of the wait by selling it just before it breaks. */
  sell(w: Barricade): void { this.remove(w); if (w.calm < WALL.calm) this.missing.push(WALL.rest); }

  /** What is broken of it has to be paid for; nobody can work on it in the middle of a fight. */
  repairCost(w: Barricade): number { return Math.ceil(w.spent * WALL.repair * (1 - w.hp / w.stats.hp) - 1e-6); }
  canRepair(w: Barricade): boolean { return w.hp < w.stats.hp && w.calm >= WALL.calm; }
  /** Less for a broken one. */
  refund(w: Barricade, share: number): number { return Math.floor(w.spent * share * (w.hp / w.stats.hp) + 1e-6); }

  /** Whom it can stop at all. */
  private bars(w: Barricade, e: Enemy): boolean { return e.dist < w.dist - WALL.body && !!e.def.strike && !e.def.boss && !!e.speed; }
  /** Where the n-th has to wait: three in a row. */
  private line(w: Barricade, e: Enemy, n: number): number { return w.dist - WALL.room - e.def.radius * 0.5 - Math.floor(n / WALL.row) * WALL.depth; }
  private rank(w: Barricade, e: Enemy): number { const n = w.held.indexOf(e); return n < 0 ? w.held.length : n; }

  /** Where the enemy would be stopped on its way to there; does not change anything. */
  limit(e: Enemy, to: number): number {
    for (const w of this.all) if (this.bars(w, e)) to = Math.min(to, Math.max(e.dist, this.line(w, e, this.rank(w, e))));
    return to;
  }
  /** The same, and now it is held. */
  hold(e: Enemy, to: number): number {
    for (const w of [...this.all]) {
      if (e.def.boss) { if (to > e.dist && e.dist < w.dist && to >= w.dist - WALL.smash) this.smash(w, e); continue; }
      if (!this.bars(w, e)) continue;
      const line = this.line(w, e, this.rank(w, e));
      if (to < line) continue;
      if (!w.held.includes(e)) w.held.push(e);
      to = Math.min(to, Math.max(e.dist, line));
    }
    return to;
  }

  /** A lord goes right through. It costs him a moment, the longer the stronger it was, but less with every further one, unless he is on his charge. */
  private smash(w: Barricade, e: Enemy): void {
    w.hp = 0;
    this.fall(w, e);
    if (!this.g.feats.charging(e)) e.stunT = Math.max(e.stunT, WALL.stagger * w.level * WALL.used ** e.broke++);
  }

  /** Has the n-th arrived where he has to wait? */
  private there(w: Barricade, e: Enemy, n: number): boolean { return e.dist >= this.line(w, e, n) - 0.02; }
  /** What somebody does who has been stopped by one: only the first ones reach it. For the drawing. */
  role(e: Enemy): 'strikes' | 'waits' | null {
    for (const w of this.all) {
      const n = w.held.indexOf(e);
      if (n >= 0 && this.there(w, e, n)) return n < WALL.strikers ? 'strikes' : 'waits';
    }
    return null;
  }

  step(dt: number): void {
    this.missing = this.missing.map((t) => t - dt).filter((t) => t > 0);
    for (const w of [...this.all]) {
      w.calm += dt;
      if (w.stats.mend && w.calm > WALL.calm) w.hp = Math.min(w.stats.hp, w.hp + w.stats.hp * w.stats.mend * dt);
      // those in front go first; whoever has been thrown back has to come again
      w.held = w.held.filter((e) => !e.dead && this.bars(w, e) && e.dist >= w.dist - WALL.reach).sort((a, b) => b.dist - a.dist || a.id - b.id);
      for (const [n, e] of w.held.slice(0, WALL.strikers).entries()) {
        if (w.hp <= 0) break;
        if (this.there(w, e, n) && this.g.ableToFight(e) && !this.g.squads.stops(e) && !this.g.hero?.meets(e)) this.struck(w, e, dt);
      }
    }
  }

  private struck(w: Barricade, e: Enemy, dt: number): void {
    e.blow -= dt;
    if (e.blow > 0) return;
    e.blow = SQUAD.every;
    w.calm = 0;
    w.hp -= e.def.strike! * strikeScale(e.wave);
    this.g.emit({ type: 'wallHit', wall: w, enemy: e });
    const { thorns, slow, slowTime } = w.stats;
    if (thorns) {
      this.g.damage(e, thorns, 'physical', null, WALL.pierce);
      if (!e.dead && slow) this.g.applyEffects(e, { slow, slowTime }, null);
    }
    if (w.hp <= 0) this.fall(w, e);
  }

  private fall(w: Barricade, e: Enemy): void {
    w.hp = 0;
    this.remove(w);
    this.missing.push(WALL.rest);
    this.g.emit({ type: 'wallDown', wall: w, enemy: e });
    if (w.stats.blast) this.g.explode(w.x, w.z, w.stats);
  }
}
