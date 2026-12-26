import { SQUAD, strikeScale } from './config';
import type { Enemy, Game, Tower } from './game';
import { HERO, HEROES, TRAITS, type HeroDef, type HeroId } from './heroes';

/** The hero of the player: he walks along the road, stops enemies, learns from every fall near him, and has one great blow. */
export class Hero {
  readonly def: HeroDef;
  level = 1; xp = 0;
  hp: number; maxHp: number;
  /** along the road: where he is, and where he is to be */
  dist: number; goal: number;
  x = 0; z = 0; /** where he looks */ dx = 0; dz = 1;
  /** walk: on the way, stops nobody; post: there; down: fallen, rises after t seconds */
  state: 'walk' | 'post' | 'down' = 'post';
  t = 0;
  foes: Enemy[] = []; foe: Enemy | null = null;
  swing = 0; calm = 0; shots = 0;
  /** seconds until the great blow can be struck again, and what is left of the one that goes on */
  wait: number; act = 0; private tick = 0;
  dealt = 0; kills = 0;
  /** stones that are still in the air */
  stones: { x: number; z: number; t: number }[] = [];
  private bursting = 0;

  constructor(private readonly g: Game, readonly id: HeroId) {
    this.def = HEROES[id];
    this.hp = this.maxHp = this.def.hp;
    this.wait = this.def.ult.cooldown * HERO.first;
    this.dist = this.goal = this.clamp(g.level.path.length * HERO.start);
    this.place();
  }

  // ---- what he is worth now ------------------------------------------------
  get damage(): number { return this.def.damage * (1 + HERO.damage * (this.level - 1)) * (this.bear ? TRAITS.druid.damage : 1); }
  /** He is a bear. */
  get bear(): boolean { return this.id === 'druid' && this.act > 0; }
  get holds(): number { return this.bear ? TRAITS.druid.holds : this.id === 'crusader' && this.act > 0 ? TRAITS.crusader.holds : this.def.holds; }
  get reach(): number { return this.bear ? TRAITS.druid.reach : this.def.reach; }
  get safe(): boolean { return this.act > 0 && (this.id === 'crusader' || this.id === 'assassin'); }
  /** What is still missing for the next level; null: there is none. */
  get next(): number | null { return HERO.steps[this.level - 1] ?? null; }
  /** the place on the road where he is to stand */
  get goalAt(): { x: number; z: number } { return this.g.level.path.at(this.goal); }
  get canUlt(): boolean { return this.g.phase === 'playing' && !this.g.offer && this.state !== 'down' && this.wait <= 0 && this.act <= 0; }

  // ---- orders ----------------------------------------------------------------
  private clamp(dist: number): number { return Math.min(this.g.level.path.length - HERO.before, Math.max(HERO.from, dist)); }
  /** The place on the road closest to this one. */
  postNear(x: number, z: number): { dist: number; x: number; z: number } {
    const dist = this.clamp(this.g.level.path.nearest(x, z).dist);
    return { dist, ...this.g.level.path.at(dist) };
  }
  send(x: number, z: number): void {
    this.goal = this.postNear(x, z).dist;
    if (this.state === 'down') return;
    this.leave();
    // no time passes before the first wave
    if (this.g.phase === 'ready') { this.dist = this.goal; this.place(); } else if (Math.abs(this.goal - this.dist) > 0.05) this.state = 'walk';
  }
  private leave(): void { this.foes = []; this.foe = null; }
  private place(): void { const p = this.g.level.path.at(this.dist); this.x = p.x; this.z = p.z; if (this.state !== 'walk' && !this.foe) { this.dx = -p.dx; this.dz = -p.dz; } }

  // ---- in the way ------------------------------------------------------------
  private line(e: Enemy): number { return this.dist - HERO.gap - e.def.radius * 0.5; }
  /** Would he stop this enemy on its way to there? */
  private bars(e: Enemy, to: number): boolean {
    if (this.state !== 'post' || e.def.boss || e.def.kind === 'wraith' || !e.speed) return false;
    return this.foes.includes(e) || (this.foes.length < this.holds && e.dist < this.dist && to >= this.dist - HERO.grasp);
  }
  limit(e: Enemy, to: number): number { return this.bars(e, to) ? Math.min(to, Math.max(e.dist, this.line(e))) : to; }
  hold(e: Enemy, to: number): number {
    if (!this.bars(e, to)) return to;
    if (!this.foes.includes(e)) { this.foes.push(e); this.foe ??= e; }
    return this.limit(e, to);
  }
  /** Face to face: both can strike. */
  stops(e: Enemy): boolean { return this.foes.includes(e) && e.dist >= this.line(e) - 0.35; }
  /** Does this enemy have him before its blade? A lord strikes everybody near him in passing. */
  meets(e: Enemy): boolean { return this.state !== 'down' && (e.def.boss ? Math.hypot(e.x - this.x, e.z - this.z) < SQUAD.bossReach : this.stops(e)); }

  // ---- time goes by ----------------------------------------------------------
  step(dt: number): void {
    const { g } = this;
    for (const s of this.stones) { s.t -= dt; if (s.t <= 0) this.crash(s.x, s.z); }
    this.stones = this.stones.filter((s) => s.t > 0);
    this.wait = Math.max(0, this.wait - dt);
    if (this.state === 'down') {
      if ((this.t -= dt) > 0) return;
      Object.assign(this, { state: 'post', t: 0, hp: this.maxHp, dist: this.goal, calm: 0, swing: 0 });
      this.place();
      g.emit({ type: 'hero', state: 'risen' });
      return;
    }
    this.calm += dt;
    this.hp = Math.min(this.maxHp, this.hp + this.maxHp * dt * (this.def.mend + (this.calm > HERO.calm ? HERO.rest : 0)));
    this.foes = this.foes.filter((e) => !e.dead && e.dist >= this.line(e) - HERO.grasp - 0.4 && e.dist < this.dist).slice(0, this.holds); // after a great blow he may have to let some go
    this.foe = this.foes[0] ?? null;
    if (this.state === 'walk') this.walk(dt);
    if (this.id === 'crusader') for (const s of g.squads.all) if (s.state !== 'down' && Math.hypot(s.x - this.x, s.z - this.z) <= TRAITS.crusader.radius) s.hp = Math.min(s.tower.stats.hp!, s.hp + s.tower.stats.hp! * TRAITS.crusader.mend * dt);
    if (this.act > 0) this.rampage(dt);
    if (this.state === 'post' && !(this.act > 0 && (this.id === 'barbarian' || this.id === 'assassin'))) this.fight(dt * g.feats.paceOf(this));
  }

  private walk(dt: number): void {
    const way = this.goal - this.dist, go = HERO.speed * dt;
    this.dist += Math.sign(way) * Math.min(Math.abs(way), go);
    const p = this.g.level.path.at(this.dist), s = Math.sign(way) || 1;
    [this.dx, this.dz] = [p.dx * s, p.dz * s];
    if (Math.abs(way) <= go) this.state = 'post';
    this.place();
  }

  /** Those within r of him, whom he wants first: the ones he stops, then whoever has come furthest. */
  private near(r: number): Enemy[] {
    const prey = (e: Enemy) => +(this.id === 'hunter' && (!!e.def.boss || e.def.kind === 'mage'));
    return this.g.enemies.filter((e) => this.g.hittable(e) && (this.stops(e) || Math.hypot(e.x - this.x, e.z - this.z) - e.def.radius * 0.5 <= r))
      .sort((a, b) => prey(b) - prey(a) || +this.foes.includes(b) - +this.foes.includes(a) || b.dist - a.dist || a.id - b.id);
  }
  private around(x: number, z: number, r: number): Enemy[] { return this.g.enemies.filter((e) => this.g.hittable(e) && Math.hypot(e.x - x, e.z - z) - e.def.radius * 0.5 <= r); }
  private look(e: Enemy): void { const l = Math.hypot(e.x - this.x, e.z - this.z) || 1; this.dx = (e.x - this.x) / l; this.dz = (e.z - this.z) / l; }

  private fight(dt: number): void {
    const { def, id } = this;
    this.swing -= dt;
    if (this.foe) this.look(this.foe);
    if (this.swing > 0) return;
    const near = this.near(this.reach);
    if (!near.length) { this.swing = 0; return; }
    this.look(near[0]);
    this.shots++;
    this.calm = 0;
    this.swing = def.cooldown / (id === 'barbarian' ? 1 + TRAITS.barbarian.rage * (1 - this.hp / this.maxHp) : 1);
    let hit = near.slice(0, this.bear ? TRAITS.druid.targets : def.targets);
    // a javelin and a spear of bone go straight on: only who stands in one line behind the first
    if (id === 'amazon' || id === 'necromancer') hit = near.filter((e) => { const [x, z] = [e.x - this.x, e.z - this.z]; return x * this.dx + z * this.dz > 0 && Math.abs(x * this.dz - z * this.dx) < 0.9 + e.def.radius * 0.5; }).slice(0, def.targets);
    if (def.splash) hit = this.around(near[0].x, near[0].z, def.splash);
    const third = id === 'monk' && this.shots % TRAITS.monk.third === 0;
    if (third) hit = [...new Set([...hit, ...this.around(this.x, this.z, TRAITS.monk.radius)])];
    this.g.emit({ type: 'heroBlow', to: hit, heavy: third || this.bear });
    for (const e of hit) {
      this.hurt(e, this.damage * (def.splash && e !== near[0] ? 0.7 : 1));
      if (e.dead) continue;
      if (def.effects) this.g.applyEffects(e, def.effects, null, true);
      if (third || this.bear) this.g.applyEffects(e, { knockback: this.bear ? TRAITS.druid.knockback : TRAITS.monk.knockback }, null, true);
    }
  }

  /** Everything that he does to somebody. */
  private hurt(e: Enemy, amount: number): void {
    if (e.dead) return;
    const { def } = this, before = e.hp + e.shield;
    if (this.id === 'hunter' && (e.def.boss || e.def.kind === 'mage')) amount *= 1 + TRAITS.hunter.prey;
    this.g.damage(e, amount, def.type, null, def.pierce);
    if (!e.dead && this.id === 'assassin' && !e.def.boss && e.hp / e.maxHp < TRAITS.assassin.finish) { this.g.emit({ type: 'finish', enemy: e }); this.g.damage(e, 1e9, def.type, null, 1, true); }
    this.dealt += before - Math.max(0, e.hp) - e.shield;
    if (e.dead) this.kills++;
  }

  // ---- the great blow --------------------------------------------------------
  strike(): void {
    const { g, id } = this, { ult } = this.def;
    this.wait = ult.cooldown;
    this.act = ult.time;
    this.tick = 0;
    this.calm = 0;
    let hit: Enemy[] = [];
    if (id === 'amazon') {
      // the strongest one, and from there from one to the next
      const first = this.strongest(ult.reach);
      if (first) {
        hit = [first];
        while (hit.length <= ult.targets) {
          const last = hit[hit.length - 1];
          const d = (e: Enemy) => Math.hypot(e.x - last.x, e.z - last.z);
          const e = this.around(last.x, last.z, 5).filter((q) => !hit.includes(q)).sort((a, b) => d(a) - d(b))[0];
          if (!e) break;
          hit.push(e);
        }
      }
    } else if (!ult.every && ult.targets) hit = this.near(ult.reach).slice(0, ult.targets);
    if (hit.length && (id === 'amazon' || id === 'hunter')) this.look(hit[0]);
    if (id === 'druid') this.hp = this.maxHp;
    if (id === 'crusader') for (const s of g.squads.all) if (s.state !== 'down') s.hp = s.tower.stats.hp!;
    if (id === 'artificer') for (const t of g.towers) if (this.serves(t, ult.reach)) t.disabledT = 0;
    g.emit({ type: 'ult', to: hit });
    hit.forEach((e, i) => {
      // the bear roars first; the lightning is weaker than the javelin
      this.hurt(e, this.def.damage * (1 + HERO.damage * (this.level - 1)) * ult.power * (id === 'amazon' && i ? 0.4 : id === 'hunter' && e.def.boss ? 2 : 1));
      if (e.dead || !ult.effects) return;
      if (ult.effects.knockback) e.firmT = 0; // whoever has just been thrown back is thrown again
      g.applyEffects(e, ult.effects, null, true);
    });
  }
  private strongest(r: number): Enemy | null { return this.around(this.x, this.z, r).sort((a, b) => b.hp + b.shield - a.hp - a.shield || a.id - b.id)[0] ?? null; }

  /** What goes on for a while. */
  private rampage(dt: number): void {
    const { g, id } = this, { ult } = this.def;
    this.act -= dt;
    this.tick -= dt;
    if (this.act <= 0) { this.act = 0; g.emit({ type: 'hero', state: 'spent' }); return; }
    if (!ult.every || this.tick > 0) return;
    this.tick += ult.every;
    this.calm = 0;
    const power = this.damage * ult.power;
    if (id === 'sorceress') {
      const all = this.around(this.x, this.z, ult.reach);
      if (!all.length) return;
      const e = all[Math.floor(g.random() * all.length)];
      this.stones.push({ x: e.x, z: e.z, t: 0.45 });
      g.emit({ type: 'stone', x: e.x, z: e.z, t: 0.45 });
      return;
    }
    const hit = id === 'assassin' ? [this.strongest(ult.reach)].filter((e) => !!e) : this.near(ult.reach).slice(0, ult.targets);
    if (id === 'necromancer') this.hp = Math.min(this.maxHp, this.hp + this.maxHp * TRAITS.necromancer.sip * hit.length);
    g.emit({ type: 'ultHit', to: hit });
    for (const e of hit) this.hurt(e, power);
  }

  private crash(x: number, z: number): void {
    const { ult } = this.def;
    const hit = this.around(x, z, 2.4);
    this.g.emit({ type: 'crash', x, z });
    for (const e of hit) { this.hurt(e, this.damage * ult.power); if (!e.dead) this.g.applyEffects(e, ult.effects!, null, true); }
  }

  // ---- towers ----------------------------------------------------------------
  private serves(t: { x: number; z: number }, r: number): boolean { return this.id === 'artificer' && this.state !== 'down' && Math.hypot(t.x - this.x, t.z - this.z) <= r; }
  /** How much faster this tower works because of him. */
  hasteOf(t: Tower): number { return this.act > 0 && this.serves(t, this.def.ult.reach) ? TRAITS.artificer.over : this.serves(t, TRAITS.artificer.radius) ? TRAITS.artificer.haste : 0; }
  /** How fast it finds its voice again. */
  wakes(t: Tower): number { return this.act > 0 && this.serves(t, this.def.ult.reach) ? Infinity : this.serves(t, TRAITS.artificer.radius) ? TRAITS.artificer.wake : 1; }

  // ---- what others do to him ---------------------------------------------------
  wound(e: Enemy, times = 1): void {
    if (this.state === 'down') return;
    this.calm = 0;
    if (this.safe) return;
    this.hp -= e.def.strike! * times * strikeScale(e.wave) * (1 - (this.bear ? TRAITS.druid.guard : this.def.guard));
    if (this.hp > 0) return;
    Object.assign(this, { hp: 0, state: 'down', t: HERO.respawn, act: 0 });
    this.leave();
    this.g.emit({ type: 'hero', state: 'fallen' });
  }

  /** Somebody has fallen. */
  witness(e: Enemy): void {
    if (this.state === 'down' || e.lord || e.revived) return;
    const d = Math.hypot(e.x - this.x, e.z - this.z);
    if (d <= HERO.learns) {
      this.xp += e.def.reward;
      while (this.next !== null && this.xp >= this.next) this.rise();
    }
    const { radius, share, burst } = TRAITS.necromancer;
    if (this.id !== 'necromancer' || d > radius || this.bursting > 3) return;
    const near = this.around(e.x, e.z, burst);
    if (!near.length) return;
    this.g.emit({ type: 'corpse', x: e.x, z: e.z, r: burst, to: near.map(({ x, z }) => ({ x, z })) });
    this.bursting++;
    for (const q of near) this.hurt(q, e.maxHp * share);
    this.bursting--;
  }
  private rise(): void {
    this.level++;
    const share = this.hp / this.maxHp;
    this.maxHp = this.def.hp * (1 + HERO.hp * (this.level - 1));
    this.hp = this.maxHp * Math.min(1, share + 0.3);
    this.g.emit({ type: 'hero', state: 'grown' });
  }
}
