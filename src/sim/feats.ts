import { DIFFICULTIES, ENEMIES, FEATS, type FeatId } from './config';
import type { Enemy, Game, Tower } from './game';

/** What a lord is doing. wind: everybody can see it coming; act: now it happens. */
export interface Feat {
  id: FeatId; stage: 'wind' | 'act';
  /** seconds left of this stage, and how long it was */
  t: number; total: number;
  /** what he has suffered since the first sign: enough of it breaks the blow (slash) */
  hurt: number;
  /** slash: whom he has chosen; mire: whom the fog will reach */
  towers: Tower[];
  /** mire: where on the road the totem will stand; charge: how far he gets */
  dist: number; x: number; z: number;
  /** charge: soldiers he has already thrown aside; throne: seconds until he drinks again, and how much he has had */
  flung: Set<number>; sip: number; healed: number;
}

/** The great blows of the five lords, one for each. */
export class Feats {
  constructor(private readonly g: Game) {}

  /** He stands still while he gathers his strength, and on his throne. */
  rooted(e: Enemy): boolean { return !!e.feat && (e.feat.stage === 'wind' || e.feat.id === 'throne'); }
  charging(e: Enemy): boolean { return e.feat?.id === 'charge' && e.feat.stage === 'act'; }
  /** How fast a tower works: slower in the fog around a totem. */
  paceOf(t: { x: number; z: number }): number { return this.fogged(t) ? 1 - FEATS.mire.slow : 1; }
  fogged(t: { x: number; z: number }): boolean { return this.g.enemies.some((e) => e.def.id === 'totem' && this.g.hittable(e) && Math.hypot(e.x - t.x, e.z - t.z) <= FEATS.mire.radius); }

  /** Everything that a lord does besides walking. */
  step(e: Enemy, dt: number): void {
    const own = e.def.boss!.feat;
    const f = e.feat;
    if (!f) {
      e.featCd -= dt;
      if (e.featCd > 0 || e.castT > 0 || e.freezeT > 0 || e.stunT > 0 || e.push > 0) return;
      const next = this.plan(e, own);
      if (!next) return; // nobody there whom it could hurt: he waits
      e.featCd = FEATS[own].every;
      e.feat = next;
      this.g.emit({ type: 'feat', enemy: e, id: own, state: 'wind' });
      return;
    }
    if (f.id === 'charge' && (e.stunT > 0 || e.freezeT > 0)) { this.foil(e); return; }
    if (f.id === 'throne' && f.stage === 'act') { this.drink(e, f, dt); return; }
    if (f.stage === 'act') return; // the charge ends with the way he had chosen, see charge()
    if (e.stunT > 0 || e.freezeT > 0) return;
    f.t -= dt;
    if (f.t <= 0) this.act(e, f);
  }

  /** What he is about to do, or null if there is nothing to be gained by it here. */
  private plan(e: Enemy, id: FeatId): Feat | null {
    const { path } = this.g.level;
    const make = (o: Partial<Feat> = {}): Feat => ({ id, stage: 'wind', t: FEATS[id].wind, total: FEATS[id].wind, hurt: 0, towers: [], dist: e.dist, x: e.x, z: e.z, flung: new Set(), sip: 0, healed: 0, ...o });
    const left = path.length - e.dist;
    switch (id) {
      case 'slash': {
        const d = (t: Tower) => Math.hypot(t.x - e.x, t.z - e.z);
        const towers = this.g.towers.filter((t) => d(t) <= FEATS.slash.range).sort((a, b) => d(a) - d(b) || a.id - b.id).slice(0, FEATS.slash.towers);
        return towers.length ? make({ towers }) : null;
      }
      case 'mire': {
        // where the fog reaches most towers; not far behind him, or nobody would shoot at it
        let best: Feat | null = null;
        for (let dist = Math.max(5, e.dist + 1); dist <= Math.min(path.length - 6, e.dist + FEATS.mire.reach); dist += 0.5) {
          const p = path.at(dist);
          const towers = this.g.towers.filter((t) => Math.hypot(t.x - p.x, t.z - p.z) <= FEATS.mire.radius);
          if (towers.length > (best?.towers.length ?? 0)) best = make({ towers, dist, x: p.x, z: p.z });
        }
        return best;
      }
      case 'split': return left > FEATS.split.room && e.dist > 6 ? make() : null;
      case 'charge': {
        const dist = Math.min(path.length - 3, e.dist + FEATS.charge.length);
        return left > FEATS.charge.room && e.dist > 6 ? make({ dist, ...path.at(dist) }) : null;
      }
      case 'throne': return this.court(e).length >= FEATS.throne.least ? make() : null;
    }
  }

  private act(e: Enemy, f: Feat): void {
    f.stage = 'act';
    let done = true;
    if (f.id === 'slash') {
      f.towers = f.towers.filter((t) => this.g.towers.includes(t));
      for (const t of f.towers) { t.disabledT = Math.max(t.disabledT, FEATS.slash.disable); t.beams = []; }
    } else if (f.id === 'mire') {
      this.conjure(e, 'totem', f.dist, 0, FEATS.mire.hp, FEATS.mire.life);
    } else if (f.id === 'split') {
      // he himself may be any of the three
      const wall = Math.min(...[...this.g.guards.filter((q) => q.t > 0), ...this.g.walls.all].filter((q) => q.dist > e.dist).map((q) => q.dist - 1.2)); // nobody appears behind a guard or a barricade
      const at = [-1, 0, 1].map((i) => Math.max(Math.min(e.dist, e.dist + i * FEATS.split.gap), Math.min(wall, e.dist + i * FEATS.split.gap)));
      const own = Math.floor(this.g.random() * at.length);
      e.dist = at[own];
      this.g.place(e);
      at.forEach((dist, i) => { if (i !== own) this.conjure(e, 'jack', dist, 0, FEATS.split.hp, FEATS.split.life); });
    } else {
      done = false;
      f.t = f.total = f.id === 'throne' ? FEATS.throne.time : (f.dist - e.dist) / FEATS.charge.speed;
      if (f.id === 'throne') e.shield = e.maxShield = e.maxHp * FEATS.throne.shield;
    }
    this.g.emit({ type: 'feat', enemy: e, id: f.id, state: 'act', was: f });
    if (done) e.feat = null;
  }

  /** Something that lives only as long as he does. */
  private conjure(lord: Enemy, id: 'totem' | 'jack', dist: number, offset: number, share: number, life: number): void {
    const e = this.g.spawn(ENEMIES[id], lord.wave, dist, offset, id === 'totem' ? 0.6 : 0.25);
    e.lord = lord;
    e.hp = e.maxHp = lord.maxHp * share;
    e.life = life;
    if (id === 'jack') e.speed = lord.def.speed * DIFFICULTIES[this.g.difficulty].speed;
  }

  /** The dead around him from whom he drinks. */
  court(e: Enemy): Enemy[] {
    const d = (q: Enemy) => Math.hypot(q.x - e.x, q.z - e.z);
    return this.g.enemies.filter((q) => q !== e && !q.def.boss && !q.lord && this.g.hittable(q) && d(q) <= FEATS.throne.range).sort((a, b) => d(a) - d(b)).slice(0, FEATS.throne.most);
  }

  private drink(e: Enemy, f: Feat, dt: number): void {
    if (e.shield <= 0) { this.foil(e); return; }
    if (e.stunT > 0 || e.freezeT > 0) return;
    f.t -= dt;
    f.sip -= dt;
    if (f.sip <= 0 && f.t > 0.5) {
      f.sip += 1;
      const from = this.court(e);
      const heal = Math.min(e.maxHp - e.hp, from.length * FEATS.throne.heal * e.maxHp);
      e.hp += heal;
      f.healed += heal;
      this.g.emit({ type: 'drink', enemy: e, from, heal });
      if (!from.length && f.t < FEATS.throne.time - 1.5) f.t = 0; // nobody is left: he gets up
    }
    if (f.t > 0) return;
    e.feat = null;
    e.shield = e.maxShield = 0;
    this.g.emit({ type: 'feat', enemy: e, id: 'throne', state: 'end' });
  }

  /** On his charge: he throws soldiers aside, and the end of the way is the end of it. */
  charge(e: Enemy): void {
    const f = e.feat!;
    this.g.squads.fling(e, f.flung);
    f.t = Math.max(0, (f.dist - e.dist) / FEATS.charge.speed);
    if (e.dist < f.dist - 0.01) return;
    e.feat = null;
    this.g.emit({ type: 'feat', enemy: e, id: 'charge', state: 'end' });
  }

  /** Every wound that he gets while he gathers his strength for the slash. */
  wound(e: Enemy, amount: number): void {
    const f = e.feat;
    if (f?.id !== 'slash') return;
    f.hurt += amount;
    if (f.hurt >= e.maxHp * FEATS.slash.break) this.foil(e);
  }

  /** The blow comes to nothing, and he reels. */
  foil(e: Enemy): void {
    const { id } = e.feat!;
    if (id === 'mire' || id === 'split') return;
    const { stagger } = FEATS[id];
    e.feat = null;
    e.shield = e.maxShield = 0;
    e.stunT = Math.max(e.stunT, stagger);
    e.daze = Math.max(e.daze, stagger);
    e.dazeT = Math.max(e.dazeT, e.stunT + 1.2);
    if (id === 'charge' && FEATS.charge.brittle >= (e.brittleT > 0 ? e.brittle : 0)) { e.brittle = FEATS.charge.brittle; e.brittleT = Math.max(e.brittleT, stagger); }
    this.g.emit({ type: 'feat', enemy: e, id, state: 'foiled' });
  }

  /** He is gone, and with him all that he has conjured up. */
  vanish(lord: Enemy): void {
    for (const e of this.g.enemies) if (e.lord === lord && !e.dead) this.fade(e);
  }
  /** Nobody has slain it: it is simply over. */
  fade(e: Enemy): void { e.dead = true; this.g.emit({ type: 'fade', enemy: e }); }
}
