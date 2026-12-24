import { BOSS, ENEMIES, MAGE, RULES, STEP, TOWERS, WAVES, hpScale, type Branch, type DamageType, type EnemyDef, type EnemyKind, type TowerKind, type TowerStats } from './config';
import { PADS, PATH, PATH_HALF_WIDTH } from './level';

export interface Enemy {
  id: number; def: EnemyDef; hp: number; maxHp: number; shield: number; maxShield: number; dist: number; offset: number; x: number; z: number; dx: number; dz: number;
  /** seconds left of climbing out of the ground: cannot move or be hit */
  emerge: number; emergeTotal: number;
  slow: number; slowT: number; freezeT: number; stunT: number; burnDps: number; burnT: number; burnBy: Tower | null;
  castT: number; castCd: number; phase: number; revived: boolean; wave: number; dead: boolean;
}
export interface Tower {
  id: number; pad: number; kind: TowerKind; x: number; z: number; level: number; branch: Branch | null; stats: TowerStats; spent: number;
  cooldown: number; disabledT: number; shots: number; kills: number; aimX: number; aimZ: number;
}
export interface Projectile {
  id: number; kind: 'bolt' | 'heavybolt' | 'rock' | 'meteor' | 'ice'; tower: Tower; stats: TowerStats; target: Enemy | null; freeze: boolean;
  x0: number; z0: number; x: number; z: number; tx: number; tz: number; t: number; duration: number;
}
export interface Zone { id: number; x: number; z: number; r: number; dps: number; t: number; total: number; tower: Tower }
interface Corpse { def: EnemyDef; dist: number; offset: number; x: number; z: number; t: number; wave: number }

export type Phase = 'ready' | 'playing' | 'won' | 'lost';
export type GameEvent =
  | { type: 'wave'; index: number } | { type: 'waveCleared'; index: number; bonus: number } | { type: 'spawn'; enemy: Enemy; revived: boolean }
  | { type: 'hit'; enemy: Enemy; amount: number; damage: DamageType; shield: boolean } | { type: 'shieldBreak'; enemy: Enemy } | { type: 'death'; enemy: Enemy; tower: Tower | null; reward: number }
  | { type: 'leak'; enemy: Enemy; lives: number } | { type: 'cast'; enemy: Enemy; time: number } | { type: 'roar'; enemy: Enemy; towers: Tower[] }
  | { type: 'build'; tower: Tower } | { type: 'upgrade'; tower: Tower } | { type: 'sell'; tower: Tower; refund: number }
  | { type: 'shoot'; tower: Tower; projectile: Projectile } | { type: 'impact'; projectile: Projectile; x: number; z: number }
  | { type: 'chain'; tower: Tower; points: { x: number; z: number; id: number }[] } | { type: 'smite'; tower: Tower; x: number; z: number; r: number }
  | { type: 'aura'; tower: Tower; hits: number } | { type: 'freeze'; x: number; z: number; r: number } | { type: 'zone'; zone: Zone } | { type: 'end'; won: boolean };

export class Game {
  gold = RULES.startGold;
  lives = RULES.lives;
  phase: Phase = 'ready';
  /** number of waves already started */
  wave = 0;
  /** seconds until the next wave starts by itself; null while enemies are still coming or on the board */
  countdown: number | null = null;
  time = 0;
  kills = 0;
  enemies: Enemy[] = [];
  towers: Tower[] = [];
  projectiles: Projectile[] = [];
  zones: Zone[] = [];
  private corpses: Corpse[] = [];
  private queue: { t: number; kind: EnemyKind; wave: number }[] = [];
  private readonly cleared = new Set<number>();
  private events: GameEvent[] = [];
  private nextId = 1;
  private acc = 0;
  private seed: number;

  constructor(seed = 1) { this.seed = seed; }

  /** Advances by real time in fixed steps; returns nothing, drain events with takeEvents(). */
  advance(dt: number): void {
    this.acc += dt;
    while (this.acc >= STEP) { this.acc -= STEP; this.step(); }
  }

  takeEvents(): GameEvent[] { const e = this.events; this.events = []; return e; }

  get totalWaves(): number { return WAVES.length; }
  get spawning(): boolean { return this.queue.length > 0; }
  /** The next wave may be called as soon as the current one has finished spawning. */
  get canCallWave(): boolean { return (this.phase === 'ready' || this.phase === 'playing') && this.wave < WAVES.length && !this.spawning; }
  get earlyBonus(): number { return this.phase === 'ready' ? 0 : Math.ceil((this.countdown ?? RULES.prepTime) * RULES.earlyBonusPerSecond); }

  callWave(): boolean {
    if (!this.canCallWave) return false;
    this.gold += this.earlyBonus;
    this.startWave();
    return true;
  }

  towerAt(pad: number): Tower | undefined { return this.towers.find((t) => t.pad === pad); }

  build(pad: number, kind: TowerKind): Tower | null {
    const stats = TOWERS[kind].levels[0];
    if (this.over || !PADS[pad] || this.towerAt(pad) || this.gold < stats.cost) return null;
    this.gold -= stats.cost;
    const { x, z } = PADS[pad];
    const near = PATH.points.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a));
    const tower: Tower = { id: this.nextId++, pad, kind, x, z, level: 1, branch: null, stats, spent: stats.cost, cooldown: 0.4, disabledT: 0, shots: 0, kills: 0, aimX: near.x, aimZ: near.z };
    this.towers.push(tower);
    this.emit({ type: 'build', tower });
    return tower;
  }

  /** What the tower can become: one option at level 1, two branches at level 2, nothing at level 3. */
  upgradesOf(tower: Tower): { branch: Branch | null; stats: TowerStats }[] {
    const def = TOWERS[tower.kind];
    if (tower.level === 1) return [{ branch: null, stats: def.levels[1] }];
    if (tower.level === 2) return [{ branch: 'a', stats: def.branches.a }, { branch: 'b', stats: def.branches.b }];
    return [];
  }

  upgrade(tower: Tower, branch: Branch | null = null): boolean {
    const option = this.upgradesOf(tower).find((o) => o.branch === branch);
    if (this.over || !this.towers.includes(tower) || !option || this.gold < option.stats.cost) return false;
    this.gold -= option.stats.cost;
    tower.spent += option.stats.cost;
    tower.level++;
    tower.branch = option.branch;
    tower.stats = option.stats;
    tower.cooldown = Math.min(tower.cooldown, option.stats.cooldown);
    this.emit({ type: 'upgrade', tower });
    return true;
  }

  sellValue(tower: Tower): number { return Math.floor(tower.spent * RULES.sellRefund + 1e-6); } // 360 * 0.7 is 251.99…

  sell(tower: Tower): boolean {
    const i = this.towers.indexOf(tower);
    if (this.over || i < 0) return false;
    const refund = this.sellValue(tower);
    this.gold += refund;
    this.towers.splice(i, 1);
    this.emit({ type: 'sell', tower, refund });
    return true;
  }

  // ------------------------------------------------------------------ simulation

  private get over(): boolean { return this.phase === 'won' || this.phase === 'lost'; }
  private emit(e: GameEvent): void { this.events.push(e); }
  private random(): number { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }

  private step(): void {
    if (this.phase !== 'playing') return;
    const dt = STEP;
    this.time += dt;
    this.stepSpawns(dt);
    for (const e of this.enemies) { if (this.over) return; if (!e.dead) this.stepEnemy(e, dt); }
    if (this.over) return;
    for (const z of this.zones) {
      z.t -= dt;
      for (const e of this.enemies) if (this.hittable(e) && Math.hypot(e.x - z.x, e.z - z.z) < z.r + e.def.radius * 0.5) this.damage(e, z.dps * dt, 'magic', z.tower, 0, true);
    }
    this.zones = this.zones.filter((z) => z.t > 0);
    for (const t of this.towers) this.stepTower(t, dt);
    for (const p of this.projectiles) this.stepProjectile(p, dt);
    this.projectiles = this.projectiles.filter((p) => p.t < p.duration);
    for (const c of this.corpses) c.t -= dt;
    this.corpses = this.corpses.filter((c) => c.t > 0);
    this.enemies = this.enemies.filter((e) => !e.dead);
    this.stepWaves(dt);
  }

  private startWave(): void {
    this.phase = 'playing';
    this.countdown = null;
    const index = this.wave++;
    for (const grp of WAVES[index].groups) for (let i = 0; i < grp.count; i++) this.queue.push({ t: grp.delay + i * grp.gap, kind: grp.kind, wave: index });
    this.queue.sort((a, b) => a.t - b.t);
    this.emit({ type: 'wave', index });
  }

  private stepSpawns(dt: number): void {
    for (const q of this.queue) q.t -= dt;
    while (this.queue.length && this.queue[0].t <= 0) {
      const q = this.queue.shift()!;
      this.spawn(ENEMIES[q.kind], q.wave, 0, (this.random() * 2 - 1) * (PATH_HALF_WIDTH - 0.75), q.kind === 'boss' ? 2.6 : 0.9);
    }
  }

  private spawn(def: EnemyDef, wave: number, dist: number, offset: number, emerge: number, hpFraction = 1, revived = false): Enemy {
    if (def.kind === 'boss') offset = 0;
    const scale = hpScale(wave, def.kind);
    const shield = (def.shield ?? 0) * scale;
    const e: Enemy = {
      id: this.nextId++, def, hp: def.hp * scale * hpFraction, maxHp: def.hp * scale, shield: revived ? 0 : shield, maxShield: shield, dist, offset, x: 0, z: 0, dx: 1, dz: 0, emerge, emergeTotal: emerge,
      slow: 0, slowT: 0, freezeT: 0, stunT: 0, burnDps: 0, burnT: 0, burnBy: null, castT: 0, castCd: def.kind === 'mage' ? MAGE.interval * 0.6 : 0, phase: 0, revived, wave, dead: false,
    };
    this.place(e);
    this.enemies.push(e);
    this.emit({ type: 'spawn', enemy: e, revived });
    return e;
  }

  private place(e: Enemy): void {
    const p = PATH.at(e.dist);
    e.dx = p.dx; e.dz = p.dz;
    e.x = p.x - p.dz * e.offset;
    e.z = p.z + p.dx * e.offset;
  }

  speedOf(e: Enemy): number {
    if (e.emerge > 0 || e.freezeT > 0 || e.stunT > 0 || e.castT > 0) return 0;
    return e.def.speed * (1 - (e.slowT > 0 ? e.slow * e.def.slowEffect : 0));
  }

  private hittable(e: Enemy): boolean { return !e.dead && e.emerge <= 0; }

  private stepEnemy(e: Enemy, dt: number): void {
    if (e.emerge > 0) { e.emerge -= dt; return; }
    if (e.burnT > 0) { e.burnT -= dt; this.damage(e, e.burnDps * dt, 'magic', e.burnBy, 0, true); if (e.dead) return; }
    e.slowT = Math.max(0, e.slowT - dt);
    e.dist += this.speedOf(e) * dt;
    this.place(e);
    if (e.castT > 0 && e.freezeT <= 0 && e.stunT <= 0) { e.castT -= dt; if (e.castT <= 0) this.finishCast(e); }
    e.freezeT = Math.max(0, e.freezeT - dt);
    e.stunT = Math.max(0, e.stunT - dt);
    if (e.def.kind === 'mage' && e.castT <= 0) {
      e.castCd -= dt;
      if (e.castCd <= 0 && this.raisable(e).length) { e.castT = MAGE.castTime; e.castCd = MAGE.interval; this.emit({ type: 'cast', enemy: e, time: MAGE.castTime }); }
    }
    if (e.def.kind === 'boss' && e.castT <= 0 && e.phase < BOSS.phases.length && e.hp / e.maxHp <= BOSS.phases[e.phase]) {
      e.phase++;
      e.castT = BOSS.castTime;
      this.emit({ type: 'cast', enemy: e, time: BOSS.castTime });
    }
    if (e.dist >= PATH.length) {
      e.dead = true;
      this.lives = Math.max(0, this.lives - e.def.leak);
      this.emit({ type: 'leak', enemy: e, lives: this.lives });
      if (this.lives === 0) this.finish(false);
    }
  }

  private raisable(mage: Enemy): Corpse[] {
    return this.corpses.filter((c) => Math.hypot(c.x - mage.x, c.z - mage.z) <= MAGE.range).slice(0, MAGE.maxPerCast);
  }

  private finishCast(e: Enemy): void {
    if (e.def.kind === 'mage') {
      for (const c of this.raisable(e)) {
        this.corpses.splice(this.corpses.indexOf(c), 1);
        this.spawn(c.def, c.wave, c.dist, c.offset, 1.1, MAGE.reviveHp, true);
      }
      return;
    }
    for (let i = 0; i < BOSS.summon; i++) {
      const back = Math.max(0, e.dist + (i % 2 ? 2.4 : -2.4) * (1 + Math.floor(i / 2) * 0.8));
      this.spawn(ENEMIES.minion, e.wave, Math.min(back, PATH.length - 8), (i % 3 - 1) * 0.9, 1.1);
    }
    const hit = this.towers.filter((t) => Math.hypot(t.x - e.x, t.z - e.z) <= BOSS.roarRange);
    for (const t of hit) t.disabledT = BOSS.disableTime;
    this.emit({ type: 'roar', enemy: e, towers: hit });
  }

  private damage(e: Enemy, amount: number, type: DamageType, tower: Tower | null, pierce = 0, silent = false): void {
    if (!this.hittable(e)) return;
    let left = amount;
    const onShield = e.shield > 0;
    if (onShield) {
      const soaked = Math.min(e.shield, left);
      e.shield -= soaked;
      left -= soaked;
      if (e.shield <= 0) this.emit({ type: 'shieldBreak', enemy: e });
    }
    const mitigation = type === 'physical' ? e.def.armor * (1 - pierce) : e.def.resist;
    const dealt = left * (1 - mitigation);
    e.hp -= dealt;
    if (!silent) this.emit({ type: 'hit', enemy: e, amount: onShield ? amount : dealt, damage: type, shield: onShield });
    if (e.hp > 0) return;
    e.dead = true;
    const reward = e.revived ? 0 : e.def.reward;
    this.gold += reward;
    this.kills++;
    if (tower) tower.kills++;
    // the revived stay down, and so do casters
    if (!e.revived && ['minion', 'rogue', 'warrior'].includes(e.def.kind)) this.corpses.push({ def: e.def, dist: e.dist, offset: e.offset, x: e.x, z: e.z, t: MAGE.corpseTime, wave: e.wave });
    this.emit({ type: 'death', enemy: e, tower, reward });
  }

  private inRange(t: Tower): Enemy[] {
    const { range, minRange = 0 } = t.stats;
    return this.enemies.filter((e) => {
      if (!this.hittable(e)) return false;
      const d = Math.hypot(e.x - t.x, e.z - t.z);
      return d <= range && d >= minRange;
    });
  }

  private stepTower(t: Tower, dt: number): void {
    if (t.disabledT > 0) { t.disabledT -= dt; return; }
    t.cooldown -= dt;
    if (t.cooldown > 0) return;
    const s = t.stats;
    const candidates = this.inRange(t);
    if (!candidates.length) { t.cooldown = 0; return; }
    const target = candidates.reduce((a, b) => (s.targeting === 'strongest' ? (b.hp + b.shield > a.hp + a.shield ? b : a) : b.dist > a.dist ? b : a));
    t.cooldown = s.cooldown;
    t.shots++;
    t.aimX = target.x;
    t.aimZ = target.z;
    if (s.aura) {
      for (const e of candidates) { this.damage(e, s.damage, s.type, t); this.applyEffects(e, s, t); }
      this.emit({ type: 'aura', tower: t, hits: candidates.length });
      return;
    }
    if (t.kind === 'storm') { this.lightning(t, target); return; }
    const d = Math.hypot(target.x - t.x, target.z - t.z);
    const lob = t.kind === 'catapult';
    const duration = lob ? 0.75 + d * 0.045 : Math.max(0.05, d / (t.kind === 'frost' ? 17 : 32));
    let aim = { x: target.x, z: target.z };
    if (lob) {
      const p = PATH.at(target.dist + this.speedOf(target) * duration);
      aim = { x: p.x - p.dz * target.offset, z: p.z + p.dx * target.offset };
    }
    const projectile: Projectile = {
      id: this.nextId++, kind: lob ? (t.branch === 'b' ? 'meteor' : 'rock') : t.kind === 'frost' ? 'ice' : t.branch === 'a' ? 'heavybolt' : 'bolt', tower: t, stats: s, target: lob ? null : target,
      freeze: !!s.freezeEvery && t.shots % s.freezeEvery === 0, x0: t.x, z0: t.z, x: t.x, z: t.z, tx: aim.x, tz: aim.z, t: 0, duration,
    };
    this.projectiles.push(projectile);
    this.emit({ type: 'shoot', tower: t, projectile });
  }

  private lightning(t: Tower, first: Enemy): void {
    const s = t.stats;
    if (s.splash) {
      for (const e of this.enemies.filter((q) => this.hittable(q) && Math.hypot(q.x - first.x, q.z - first.z) <= s.splash!)) this.damage(e, e === first ? s.damage : s.damage * 0.4, s.type, t);
      this.emit({ type: 'smite', tower: t, x: first.x, z: first.z, r: s.splash });
      return;
    }
    const points = [{ x: first.x, z: first.z, id: first.id }];
    const struck = new Set([first]);
    let current = first;
    let amount = s.damage;
    this.damage(first, amount, s.type, t);
    while (struck.size < s.chain!) {
      const next = this.enemies.filter((e) => this.hittable(e) && !struck.has(e) && Math.hypot(e.x - current.x, e.z - current.z) <= 4.2)
        .sort((a, b) => Math.hypot(a.x - current.x, a.z - current.z) - Math.hypot(b.x - current.x, b.z - current.z))[0];
      if (!next) break;
      amount *= s.chainFalloff!;
      struck.add(next);
      points.push({ x: next.x, z: next.z, id: next.id });
      this.damage(next, amount, s.type, t);
      current = next;
    }
    this.emit({ type: 'chain', tower: t, points });
  }

  private stepProjectile(p: Projectile, dt: number): void {
    p.t += dt;
    if (p.target && !p.target.dead) { p.tx = p.target.x; p.tz = p.target.z; }
    const k = Math.min(1, p.t / p.duration);
    p.x = p.x0 + (p.tx - p.x0) * k;
    p.z = p.z0 + (p.tz - p.z0) * k;
    if (k < 1) return;
    const s = p.stats;
    if (s.splash) {
      for (const e of this.enemies) {
        if (!this.hittable(e)) continue;
        const d = Math.hypot(e.x - p.tx, e.z - p.tz);
        if (d > s.splash + e.def.radius * 0.5) continue;
        this.damage(e, s.damage * (1 - 0.4 * Math.min(1, d / s.splash)), s.type, p.tower, s.pierce);
        if (!e.dead) { this.applyEffects(e, s, p.tower); if (p.freeze) e.freezeT = Math.max(e.freezeT, s.freezeTime! * (0.35 + 0.65 * e.def.slowEffect)); }
      }
      if (p.freeze) this.emit({ type: 'freeze', x: p.tx, z: p.tz, r: s.splash });
    } else if (p.target && !p.target.dead) {
      this.damage(p.target, s.damage, s.type, p.tower, s.pierce);
    }
    if (s.zoneTime) {
      const zone: Zone = { id: this.nextId++, x: p.tx, z: p.tz, r: s.splash! * 0.85, dps: s.burnDps!, t: s.zoneTime, total: s.zoneTime, tower: p.tower };
      this.zones.push(zone);
      this.emit({ type: 'zone', zone });
    }
    this.emit({ type: 'impact', projectile: p, x: p.tx, z: p.tz });
  }

  private applyEffects(e: Enemy, s: TowerStats, tower: Tower): void {
    // a weaker effect must not prolong a stronger one: it waits until that has run out
    if (s.slow && e.def.slowEffect > 0 && (s.slow >= e.slow || e.slowT <= 0)) { e.slowT = Math.max(s.slow === e.slow ? e.slowT : 0, s.slowTime!); e.slow = s.slow; }
    if (s.burnDps && (s.burnDps >= e.burnDps || e.burnT <= 0)) { e.burnDps = s.burnDps; e.burnT = s.burnTime!; e.burnBy = tower; }
    if (s.stun) e.stunT = Math.max(e.stunT, s.stun * (0.35 + 0.65 * e.def.slowEffect));
  }

  private stepWaves(dt: number): void {
    for (let w = 0; w < this.wave; w++) {
      if (this.cleared.has(w) || this.queue.some((q) => q.wave === w) || this.enemies.some((e) => e.wave === w)) continue;
      this.cleared.add(w);
      this.gold += WAVES[w].bonus;
      this.emit({ type: 'waveCleared', index: w, bonus: WAVES[w].bonus });
    }
    if (this.queue.length || this.enemies.length) return;
    if (this.wave >= WAVES.length) { this.finish(true); return; }
    if (this.countdown === null) this.countdown = RULES.prepTime;
    this.countdown -= dt;
    if (this.countdown <= 0) this.startWave();
  }

  private finish(won: boolean): void {
    if (this.over) return;
    this.phase = won ? 'won' : 'lost';
    this.emit({ type: 'end', won });
  }
}
