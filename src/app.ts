import * as THREE from 'three/webgpu';
import { GameAudio } from './audio';
import { Progress, unfinished } from './progress';
import { CameraRig } from './render/camera';
import type { CharacterFactory } from './render/characters';
import { EnemyViews } from './render/enemies';
import { COLORS, Fx } from './render/fx';
import type { Kit } from './render/kit';
import { ENEMY_LOOKS } from './render/looks/enemies';
import type { Gpu, Quality, QualityName } from './render/quality';
import { ShotViews } from './render/shots';
import type { Show } from './render/show';
import type { Stage } from './render/stage';
import { TOWER_LOOKS } from './render/towers';
import { TowerViews } from './render/towers/views';
import { Workshop } from './render/towers/workshop';
import { setGround } from './render/vfx/ground';
import type { World } from './render/world';
import { ENEMIES, SKILL, TOWERS, TOWER_KINDS, type Branch, type Difficulty, type EnemyId, type Mode, type Targeting, type TowerKind } from './sim/config';
import { Game, type Enemy, type GameEvent, type Tower } from './sim/game';
import { BOUNDS, LEVELS, waveOf, type Level, type LevelId } from './sim/levels';
import { store } from './storage';
import { Hud } from './ui/hud';

const SPEEDS = [1, 2, 3];
/** Seconds between two automatic saves. */
const SAVE_EVERY = 10;
const RESUME = 'td.resume';

/** Which enemies the first n waves of a map bring, and how many of each at once at most. */
function cast(level: Level, mode: Mode, waves: number): Map<EnemyId, number> {
  const most = new Map<EnemyId, number>();
  const add = (id: EnemyId, n: number) => most.set(id, Math.max(most.get(id) ?? 0, Math.min(14, n)));
  for (let i = 0; i < waves; i++) {
    const w = waveOf(level, i, mode);
    if (!w) break;
    for (const g of w.groups) {
      add(g.enemy, Math.ceil(g.count * 0.7));
      for (const id of ENEMIES[g.enemy].boss?.summon ?? []) add(id, 6);
    }
  }
  return most;
}

/** Owns the running game and translates simulation events into pictures and sound. */
export class App {
  game = new Game();
  readonly progress = new Progress();
  readonly fx: Fx;
  readonly shots: ShotViews;
  readonly towers: TowerViews;
  readonly enemies: EnemyViews;
  readonly camera: CameraRig;
  readonly audio = new GameAudio();
  readonly hud: Hud;
  /** Resolves after the next frame has been drawn; set by whoever runs the loop. */
  nextFrame: () => Promise<void> = () => Promise.resolve();
  speed = 1;
  paused = false;
  /** false while the title is shown */
  started = false;
  private readonly show: Show;
  private selected = -1;
  private hover = -1;
  private wantKind: TowerKind | null = null;
  private upgradeRange: number | null = null;
  /** choosing where the sacred fire comes down */
  private aiming = false;
  private blood = 0;
  private bloodTarget = 0;
  private danger = 0;
  private endDelay = -1;
  private result: (ReturnType<Progress['finish']> & { first: boolean }) | null = null;
  private saveIn = SAVE_EVERY;
  private readonly seen = new Set<EnemyId>();
  private readonly pointer = new THREE.Vector2(-1, -1);
  private touch = false;
  private downAt = { x: 0, y: 0 };
  private opening = 0;

  constructor(readonly stage: Stage, private readonly world: World, kit: Kit, factory: CharacterFactory, quality: Quality, qualityName: QualityName, gpu: Gpu) {
    this.fx = new Fx(quality);
    this.show = { fx: this.fx, play: (name, x, gain) => this.audio.play(name, x, gain), enemyAt: (id) => this.enemies.position(id) };
    const workshop = new Workshop(kit);
    this.shots = new ShotViews(workshop, quality.particles);
    this.towers = new TowerViews(workshop, factory, this.show);
    this.enemies = new EnemyViews(factory);
    stage.scene.add(this.fx.group, this.shots.group, this.towers.group, this.enemies.group);
    const canvas = stage.renderer.domElement;
    this.camera = new CameraRig(stage.camera, canvas);
    this.hud = new Hud(document.getElementById('ui')!, {
      choose: (level) => void this.open(level), start: (difficulty, mode) => this.start(difficulty, mode), resume: () => void this.resume(), title: () => this.toTitle(), next: () => void this.nextLevel(),
      callWave: () => this.callWave(), build: (pad, kind) => this.build(pad, kind), upgrade: (t, b) => this.upgrade(t, b), sell: (t) => this.sell(t), target: (t, m) => this.setTargeting(t, m), skill: () => this.aim(!this.aiming),
      preview: (k) => { this.wantKind = k; }, previewUpgrade: (s) => { this.upgradeRange = s?.range ?? null; }, close: () => this.select(-1), pause: () => this.togglePause(),
      speed: () => this.cycleSpeed(), mute: () => this.hud.setMuted(this.audio.toggleMute()), restart: () => this.restart(),
      quality: (q) => this.changeQuality(q), volume: (c, v) => this.audio.setVolume(c, v),
    }, { backend: stage.backendName, gpu, quality: qualityName, volume: this.audio.volume, muted: this.audio.muted }, this.progress);
    this.hud.setMuted(this.audio.muted);
    const at = (e: PointerEvent) => { this.pointer.set(e.clientX, e.clientY); this.touch = e.pointerType === 'touch'; };
    canvas.addEventListener('pointermove', at);
    canvas.addEventListener('pointerleave', () => { if (!this.touch) this.pointer.set(-1, -1); });
    canvas.addEventListener('pointerdown', (e) => { at(e); this.downAt = { x: e.clientX, y: e.clientY }; if (e.button === 2 && this.aiming) this.aim(false); });
    // aiming by touch: the finger drags the circle around and lets go where the fire is to come down
    canvas.addEventListener('pointerup', (e) => { if (this.touch && this.aiming && e.isPrimary) { at(e); this.strike(); } });
    canvas.addEventListener('click', (e) => {
      if (Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y) > (this.touch ? 14 : 6) || this.camera.gesture) return;
      this.pointer.set(e.clientX, e.clientY);
      this.clickBoard();
    });
    window.addEventListener('keydown', (e) => this.onKey(e));
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return;
      this.keep();
      if (this.started && !this.paused && this.endDelay < 0 && !this.hud.overlayOpen) this.togglePause();
    });
    window.addEventListener('pagehide', () => this.keep());
  }

  // ---- loading -----------------------------------------------------------
  /** First map, first drawing of everything. Afterwards the title can be used. */
  async boot(): Promise<void> {
    const saved = unfinished.peek();
    this.again = store.get(RESUME) === '1' && !!saved;
    store.remove(RESUME);
    const last = Number(store.get('td.level')) as LevelId;
    const level = this.again ? saved!.level : LEVELS[last] && this.progress.unlocked(last) ? last : 1;
    this.hud.choose(level);
    await this.bring(level);
    await this.warm([...this.fx.rehearse(), ...this.shots.samples(), ...this.towers.samples(), ...this.enemies.samples(cast(LEVELS[level], 'campaign', 10).keys())]);
  }
  private again = false;
  /** Everything is loaded: the title can be used, or, after a change of quality, the game goes on where it was. */
  async ready(): Promise<void> { if (this.again) await this.resume(); else this.hud.ready(); }

  /** Puts another map on the stage. */
  private async bring(id: LevelId): Promise<boolean> {
    if (!(await this.world.load(id))) return false;
    setGround((x, z) => this.world.terrain.height(x, z));
    this.stage.setPalette(this.world.scenery.palette);
    this.blood = this.bloodTarget = 0;
    this.towers.setPads(this.world.level.pads);
    this.game = new Game({ level: id });
    this.enemies.prewarm(cast(this.world.level, 'campaign', 10));
    return true;
  }

  /** Chosen on the title. */
  async open(id: LevelId): Promise<void> {
    if (this.started || !this.progress.unlocked(id)) return;
    const turn = ++this.opening;
    this.hud.choose(id);
    store.set('td.level', String(id));
    if (this.world.level.id === id && this.game.level.id === id) { this.hud.ready(); return; }
    this.hud.loading('載入中…');
    await this.nextFrame();
    try {
      if (!(await this.bring(id)) || turn !== this.opening) return;
      await this.warm(this.enemies.samples(cast(LEVELS[id], 'campaign', 10).keys()));
    } catch (e) {
      console.error(e);
      if (turn === this.opening) this.hud.loading('這張地圖載入失敗，請再選一次');
      return;
    }
    if (turn === this.opening) this.hud.ready();
  }

  /** Draws everything once below the ground for a few frames: shaders and buffers are then ready before they are needed. */
  private async warm(samples: THREE.Object3D[]): Promise<void> {
    const warm = new THREE.Group();
    warm.position.y = -40;
    this.stage.scene.add(warm);
    const culled: THREE.Object3D[] = [];
    await this.nextFrame();
    for (let i = 0; i < samples.length; i += 5) { // a few at a time, so that slow (WebGL) compilers can show progress
      this.hud.loading(`載入中 ${Math.round((i / samples.length) * 100)}%`);
      for (const s of samples.slice(i, i + 5)) {
        s.traverse((o) => { if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
        warm.add(s);
      }
      await this.nextFrame();
    }
    await this.nextFrame();
    warm.removeFromParent();
    for (const o of [...warm.children]) o.removeFromParent();
    for (const o of culled) o.frustumCulled = true;
    this.fx.clear();
  }

  // ---- beginning and ending ----------------------------------------------
  start(difficulty: Difficulty = 'normal', mode: Mode = 'campaign'): void {
    if (this.started) return;
    this.begin(new Game({ level: this.world.level.id, difficulty, mode, seed: Date.now() >>> 0 }));
    this.hud.toast('選一塊發光的石台', '在路邊築塔，準備好後按右下角開始第 1 波。');
  }

  private begin(game: Game): void {
    this.clearBoard();
    this.game = game;
    this.started = true;
    if (game.mode === 'endless') this.enemies.prewarm(cast(game.level, 'endless', 20));
    this.hud.begin(game);
    this.hud.hideOverlay();
    this.audio.suspend(false);
    if (navigator.userActivation?.hasBeenActive ?? true) void this.audio.start('horn'); // else with the click that ends the pause
    const boss = game.enemies.some((e) => e.def.kind === 'boss');
    this.audio.loop('boss', boss ? 1 : 0);
    this.audio.loop('music', boss ? 0 : 1);
    this.bloodTarget = boss ? 1 : 0;
  }

  /** Goes on with the game that was left. */
  async resume(): Promise<void> {
    const saved = unfinished.peek();
    if (this.started || !saved) return;
    this.hud.loading('載入上次的進度…');
    if (this.world.level.id !== saved.level) { await this.open(saved.level); this.hud.loading('載入上次的進度…'); }
    await this.nextFrame();
    const game = unfinished.load();
    if (!game) { unfinished.drop(); this.hud.lostSave(); return; }
    this.begin(game);
    for (const t of game.towers) this.towers.place(t, 'quiet');
    for (const e of game.enemies) { this.enemies.spawn(e, e.revived); this.seen.add(e.def.id); }
    for (const z of game.zones) this.fx.addZone(z);
    for (const p of game.projectiles) { const v = this.towers.view(p.tower); if (v) this.shots.resume(v, p); }
    this.paused = true;
    this.hud.showPause('歡迎回來');
  }

  restart(): void {
    const { difficulty, mode, level } = this.game;
    unfinished.drop();
    this.begin(new Game({ level: level.id, difficulty, mode, seed: Date.now() >>> 0 }));
  }

  /** Back to the choice of maps; an unfinished game can be taken up again from there. */
  toTitle(): void {
    if (!this.started) return;
    this.keep();
    const { id } = this.game.level;
    this.clearBoard();
    this.game = new Game({ level: id });
    this.started = false;
    this.audio.suspend(false);
    this.audio.loop('boss', 0);
    this.audio.loop('music', 1);
    this.hud.showTitle(id);
    this.hud.ready();
  }

  private async nextLevel(): Promise<void> {
    const id = (this.game.level.id + 1) as LevelId;
    if (!LEVELS[id]) return;
    this.toTitle();
    await this.open(id);
  }

  private clearBoard(): void {
    this.enemies.clear();
    this.shots.clear();
    this.towers.clear();
    this.fx.clear();
    this.hud.reset();
    this.seen.clear();
    this.select(-1);
    Object.assign(this, { paused: false, aiming: false, endDelay: -1, bloodTarget: 0, danger: 0, speed: 1, saveIn: SAVE_EVERY });
    this.camera.reset();
  }

  /** Stores the running game, so that it can go on after the page was closed. */
  private keep(): void { if (this.started && !this.over) unfinished.keep(this.game); }

  private changeQuality(q: QualityName): void {
    const u = new URL(location.href);
    if (store.set('td.quality', q)) u.searchParams.delete('q'); else u.searchParams.set('q', q);
    if (this.started && !this.over && unfinished.keep(this.game)) store.set(RESUME, '1');
    location.href = u.href;
  }

  // ---- commands ----------------------------------------------------------
  callWave(): void { if (this.started && !this.paused && this.game.callWave()) this.flush(); }
  build(pad: number, kind: TowerKind): void {
    if (this.paused) return;
    const t = this.game.build(pad, kind);
    this.flush();
    if (t) this.select(-1);
  }
  upgrade(t: Tower, b: Branch | null): void { if (!this.paused && this.game.upgrade(t, b)) { this.upgradeRange = null; this.flush(); } }
  sell(t: Tower): void { if (!this.paused && this.game.sell(t)) { this.flush(); this.select(-1); } }
  setTargeting(t: Tower, m: Targeting): void { if (!this.paused && this.game.setTargeting(t, m)) this.audio.play('click'); }
  cycleSpeed(): void { this.speed = SPEEDS[(SPEEDS.indexOf(this.speed) + 1) % SPEEDS.length]; }
  togglePause(): void {
    if (!this.started || this.over) return;
    this.paused = !this.paused;
    this.aim(false);
    this.audio.suspend(this.paused);
    if (this.paused) { this.keep(); this.hud.showPause(); } else { void this.audio.start('horn'); this.hud.hideOverlay(); }
  }
  private get over(): boolean { return this.game.phase === 'won' || this.game.phase === 'lost'; }

  select(pad: number): void {
    this.selected = pad;
    this.wantKind = null;
    this.upgradeRange = null;
    this.hud.select(pad < 0 ? null : { pad, tower: this.game.towerAt(pad) ?? null });
    if (pad >= 0) { this.aim(false); this.audio.play('click'); }
  }

  /** 聖火爆發: first the player says where. */
  aim(on: boolean): void {
    on &&= this.started && !this.paused && this.game.canUseSkill;
    if (on === this.aiming) return;
    this.aiming = on;
    if (on) { this.select(-1); this.audio.play('click'); }
    this.camera.locked = on; // the finger moves the circle now, not the camera
  }
  private strike(): void {
    const p = this.ground();
    const c = (v: number, m: number) => Math.max(-m, Math.min(m, v));
    if (p && this.game.useSkill(c(p.x, BOUNDS.x), c(p.z, BOUNDS.z))) this.flush();
    this.aim(false);
  }

  // ---- input -------------------------------------------------------------
  private ray(): THREE.Ray | null {
    if (this.pointer.x < 0) return null;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((this.pointer.x / innerWidth) * 2 - 1, 1 - (this.pointer.y / innerHeight) * 2), this.stage.camera);
    return ray.ray;
  }
  /** Where on the ground the pointer is. */
  private ground(): { x: number; z: number } | null {
    const r = this.ray();
    if (!r || r.direction.y >= -0.01) return null;
    const t = -r.origin.y / r.direction.y;
    return { x: r.origin.x + r.direction.x * t, z: r.origin.z + r.direction.z * t };
  }
  private pick(): number {
    const r = this.ray();
    if (!r) return -1;
    const { origin: o, direction: d } = r;
    const { pads } = this.game.level;
    for (let y = 5; y >= 0; y -= 0.25) {
      const t = (y - o.y) / d.y;
      const x = o.x + d.x * t;
      const z = o.z + d.z * t;
      const i = pads.findIndex((p, n) => Math.hypot(p.x - x, p.z - z) < (y > 0.5 ? (this.game.towerAt(n) ? 1.05 : 0) : 1.75));
      if (i >= 0) return i;
    }
    return -1;
  }
  private clickBoard(): void {
    if (!this.started || this.paused || this.over) return;
    if (this.aiming) { if (!this.touch) this.strike(); return; }
    const p = this.pick();
    this.select(p === this.selected ? -1 : p);
  }
  private onKey(e: KeyboardEvent): void {
    if (!this.started || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Space') e.preventDefault(); // also for repeats: a held key must not press the button that has the focus
    if (e.repeat) return;
    if (e.code === 'Space') { this.togglePause(); return; }
    if (e.code === 'Escape') { if (this.aiming) this.aim(false); else if (this.selected >= 0 && !this.paused) this.select(-1); else this.togglePause(); return; }
    if (e.code === 'KeyM') { this.hud.setMuted(this.audio.toggleMute()); return; }
    if (this.paused || this.over) return;
    if (e.code === 'KeyF') this.cycleSpeed();
    if (e.code === 'KeyN') this.callWave();
    if (e.code === 'KeyR') this.camera.reset();
    if (e.code === 'KeyG') this.aim(!this.aiming);
    const tower = this.selected >= 0 ? this.game.towerAt(this.selected) : undefined;
    if (e.code === 'KeyX' && tower) this.sell(tower);
    const n = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
    if (!n || this.selected < 0) return;
    const i = (Number(n[1]) + 9) % 10; // 1..9, then 0 for the tenth
    if (!tower) { if (TOWER_KINDS[i]) this.build(this.selected, TOWER_KINDS[i]); } else { const o = this.game.upgradesOf(tower)[i]; if (o) this.upgrade(tower, o.branch); }
  }

  // ---- events ------------------------------------------------------------
  private flush(): void { for (const e of this.game.takeEvents()) this.handle(e); }

  private popup(text: string, x: number, y: number, z: number, cls: string): void {
    const p = this.project(x, y, z);
    if (p) this.hud.float(text, p.x, p.y, cls);
  }
  private project(x: number, y: number, z: number): { x: number; y: number } | null {
    const v = new THREE.Vector3(x, y, z).project(this.stage.camera);
    return v.z > 1 ? null : { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight };
  }

  private handle(e: GameEvent): void {
    const { fx, audio, show, game } = this;
    const { altar } = game.level;
    switch (e.type) {
      case 'wave':
        audio.play('horn');
        if (e.boss) {
          const boss = waveOf(game.level, e.index, game.mode)!.groups.map((g) => ENEMIES[g.enemy]).find((d) => d.boss)!;
          this.bloodTarget = 1;
          audio.loop('music', 0);
          audio.loop('boss', 1);
          this.hud.toast('血月升起', `${boss.name}來了${game.wave === game.totalWaves ? '，這是最後一波' : ''}。`, undefined, 'foe');
        }
        break;
      case 'waveCleared':
        if (e.bonus) { this.hud.toast(`守住第 ${e.index + 1} 波`, `獎勵 ${e.bonus} 金幣`); this.hud.pulse('gold'); }
        this.saveIn = 0;
        break;
      case 'spawn': {
        const { enemy } = e;
        this.enemies.spawn(enemy, e.revived);
        if (e.revived) {
          fx.pillar(enemy.x, enemy.z, 0.6, 3.4, 0.7, COLORS.soul, COLORS.soulEnd, 0.8);
          fx.mark('hell', enemy.x, enemy.z, 1.3, COLORS.soul, { life: 1, lines: 0.6, spin: 2, steady: true });
          fx.embers(enemy.x, 0.2, enemy.z, 12, 0.7, COLORS.soul, COLORS.soulEnd, { life: 1 });
        }
        if (enemy.def.kind === 'boss') {
          fx.shake = 0.9;
          fx.pillar(enemy.x, enemy.z, 1.8, 9, 1.1, COLORS.hell, COLORS.hellEnd);
          fx.nova(enemy.x, enemy.z, 1, 7, 2.2, 0.8, COLORS.hell, COLORS.hellEnd, 0.7);
          fx.mark('fissure', enemy.x, enemy.z, 5, COLORS.hell, { life: 4, last: 8, end: COLORS.hellEnd, lines: 0.9, body: 0.08, soot: 0.8, grow: 0.5 });
          fx.rubble(enemy.x, 0.3, enemy.z, 22, 9, 0.45);
          fx.ring(enemy.x, enemy.z, 0.5, 7, 1.1, COLORS.hell, 0.7);
          fx.shock(enemy.x, 1, enemy.z, 11, 0.8);
          fx.flash(enemy.x, 3, enemy.z, COLORS.hell, 420, 1.6, 26);
          audio.play('roar', enemy.x);
        }
        if (!this.seen.has(enemy.def.id)) { this.seen.add(enemy.def.id); if (enemy.def.id !== 'minion1') this.hud.announceEnemy(enemy.def.id); }
        break;
      }
      case 'hit': {
        this.enemies.hit(e.enemy, e.enemy.def.kind === 'boss' ? 0.3 : 0.6);
        const y = ENEMY_LOOKS[e.enemy.def.id].height * 0.55;
        if (e.shield) fx.burst(e.enemy.x, y, e.enemy.z, 7, 5, COLORS.spark, { size: 0.12, life: 0.3 });
        else if (e.damage === 'physical') fx.burst(e.enemy.x, y, e.enemy.z, 4, 3.6, COLORS.spark, { size: 0.1, life: 0.28 });
        break;
      }
      case 'shieldBreak':
        this.enemies.shieldBreak(e.enemy);
        fx.burst(e.enemy.x, 1.6, e.enemy.z, 34, 9, COLORS.spark, { size: 0.18, life: 0.6, gravity: 15, bounce: true });
        fx.rubble(e.enemy.x, 1.4, e.enemy.z, 8, 5, 0.3, COLORS.spark, 0.25);
        fx.shock(e.enemy.x, 1.4, e.enemy.z, 2.6, 0.3, 0.6);
        audio.play('shield', e.enemy.x);
        break;
      case 'death': {
        const { enemy } = e;
        this.enemies.die(enemy, false);
        const boss = enemy.def.kind === 'boss';
        const ghost = enemy.def.kind === 'wraith';
        audio.play(boss ? 'roar' : ghost ? 'ghost' : 'bones', enemy.x);
        if (!boss) this.fall(enemy, ghost);
        if (enemy.freezeT > 0) { fx.burst(enemy.x, 1, enemy.z, 34, 8, COLORS.ice, { size: 0.2, life: 0.6, end: COLORS.iceEnd, gravity: 14, bounce: true }); fx.rubble(enemy.x, 1, enemy.z, 6, 5, 0.32, COLORS.ice, 0.5); audio.play('freeze', enemy.x, 0.7); }
        if (boss) {
          this.topple(enemy.x, enemy.z);
          if (!game.enemies.some((q) => q.def.kind === 'boss' && !q.dead)) { this.bloodTarget = 0; audio.loop('boss', 0); audio.loop('music', 1); }
        }
        if (e.reward) this.popup(`+${e.reward}`, enemy.x, ENEMY_LOOKS[enemy.def.id].height + 0.6, enemy.z, 'gold-up');
        break;
      }
      case 'leak':
        this.enemies.die(e.enemy, true);
        this.danger = 1;
        fx.shake = Math.max(fx.shake, 0.55);
        fx.burst(altar.x, 3, altar.z, 60, 9, COLORS.hell, { size: 0.24, life: 0.9, end: COLORS.hellEnd, bounce: true });
        fx.nova(altar.x, altar.z, 1.5, 6, 2.6, 0.7, COLORS.hell, COLORS.hellEnd, 0.6);
        fx.shock(altar.x, 2, altar.z, 9, 0.6);
        fx.puff(altar.x, 3, altar.z, 12, 2, 1.4, COLORS.fumes, 0.5);
        audio.play('leak', altar.x);
        this.hud.pulse('lives');
        this.popup(`−${e.enemy.def.leak}`, altar.x, 5.5, altar.z, 'bad');
        break;
      case 'cast': {
        const boss = e.enemy.def.kind === 'boss';
        this.enemies.cast(e.enemy, e.time);
        const [tone, end] = boss ? [COLORS.hell, COLORS.hellEnd] : [COLORS.soul, COLORS.soulEnd];
        fx.flash(e.enemy.x, 2.6, e.enemy.z, tone, boss ? 200 : 60, e.time * 1.3);
        fx.ring(e.enemy.x, e.enemy.z, boss ? 5 : 2.6, 0.3, e.time, tone, 0.5);
        fx.mark('hell', e.enemy.x, e.enemy.z, boss ? 4.2 : 1.9, tone, { life: e.time * 1.2, end, lines: 0.7, body: 0.04, soot: 0.5, spin: 1.2, steady: true, grow: 0.3 });
        fx.embers(e.enemy.x, 0.2, e.enemy.z, boss ? 40 : 14, boss ? 4 : 1.8, tone, end, { life: e.time, up: 2.6 });
        audio.play('cast', e.enemy.x);
        break;
      }
      case 'roar':
        fx.shake = 0.85;
        fx.nova(e.enemy.x, e.enemy.z, 1, e.enemy.def.boss!.roarRange, 2, 0.8, COLORS.hell, COLORS.hellEnd, 0.8);
        fx.ring(e.enemy.x, e.enemy.z, 1, e.enemy.def.boss!.roarRange, 0.9, COLORS.hell, 0.8);
        fx.mark('cracks', e.enemy.x, e.enemy.z, 4, COLORS.hell, { life: 2, last: 5, end: COLORS.hellEnd, lines: 0.8, soot: 0.7, grow: 0.25 });
        for (const wait of [0, 0.14, 0.28]) fx.later(wait, () => fx.shock(e.enemy.x, 2.5, e.enemy.z, e.enemy.def.boss!.roarRange, 0.6, 0.8));
        for (const t of e.towers) fx.mark('hell', t.x, t.z, 2.1, COLORS.hell, { life: e.enemy.def.boss!.disableTime, end: COLORS.hellEnd, lines: 0.6, soot: 0.4, spin: -0.8, steady: true });
        audio.play('roar', e.enemy.x);
        if (e.towers.length) this.hud.toast('戰吼', `${e.towers.length} 座塔被癱瘓 ${e.enemy.def.boss!.disableTime} 秒`, undefined, 'foe');
        break;
      case 'build': this.towers.place(e.tower, 'new'); audio.play('build', e.tower.x); break;
      case 'upgrade': this.towers.place(e.tower, 'upgraded'); audio.play('upgrade', e.tower.x); break;
      case 'sell': this.towers.remove(e.tower); audio.play('sell', e.tower.x); this.popup(`+${e.refund}`, e.tower.x, 3, e.tower.z, 'gold-up'); break;
      case 'shoot': {
        const v = this.towers.view(e.tower);
        if (!v) break;
        if (!e.projectile.slot) this.towers.fired(e.tower);
        this.shots.launch(show, v, e.projectile);
        break;
      }
      case 'impact': this.shots.land(show, e.projectile, e.x, e.z); break;
      case 'strike': this.shots.strike(show, e.projectile, e.enemy, show.enemyAt(e.enemy.id) ?? new THREE.Vector3(e.enemy.x, 1.1, e.enemy.z)); break;
      case 'freeze':
        fx.frost(e.x, e.z, e.r, true);
        audio.play('freeze', e.x);
        break;
      case 'chain': case 'smite': case 'aura': case 'beam': {
        const v = this.towers.view(e.tower);
        if (!v) break;
        if (e.type !== 'aura' && e.type !== 'beam') this.towers.fired(e.tower);
        const look = TOWER_LOOKS[e.tower.kind];
        if (e.type === 'chain') look.chain?.(show, v, e.points);
        else if (e.type === 'smite') look.smite?.(show, v, e);
        else look[e.type]?.(show, v);
        break;
      }
      case 'plague':
        TOWER_LOOKS.poison.spread?.(show, e, e.to);
        fx.nova(e.x, e.z, 0.3, e.r, 1.5, 0.6, COLORS.venom, COLORS.venomEnd, 0.4);
        fx.ring(e.x, e.z, 0.3, e.r, 0.5, COLORS.venom, 0.4);
        fx.mark('splash', e.x, e.z, e.r * 0.75, COLORS.venom, { life: 1.6, last: 3, end: COLORS.venomEnd, lines: 0.35, body: 0.06, soot: 0.6 });
        fx.puff(e.x, 0.6, e.z, 10, e.r * 0.8, 1.2, COLORS.miasma, 0.5);
        audio.play('plague', e.x);
        break;
      case 'skill':
        fx.ring(e.x, e.z, e.r * 1.7, e.r * 0.3, e.delay, COLORS.holy, 0.6);
        fx.mark('holy', e.x, e.z, e.r, COLORS.holy, { life: e.delay + 1.4, end: COLORS.flame, lines: 0.75, body: 0.05, spin: 0.9, grow: e.delay * 0.6, steady: true });
        fx.embers(e.x, 0.2, e.z, 40, e.r, COLORS.holy, COLORS.holyEnd, { life: e.delay * 1.6, up: 4 });
        fx.flash(e.x, 5, e.z, COLORS.flame, 90, e.delay, 18);
        audio.play('skill', e.x);
        break;
      case 'skillHit':
        fx.pillar(e.x, e.z, e.r * 0.62, 17, 1, COLORS.fire, COLORS.flameEnd, 0.6);
        fx.explosion(e.x, e.z, e.r, true);
        for (const [wait, reach] of [[0, 1.7], [0.16, 1.3]]) fx.later(wait, () => fx.nova(e.x, e.z, e.r * 0.5, e.r * reach, 2.6, 0.7, COLORS.fire, COLORS.flameEnd, 0.5));
        fx.embers(e.x, 1, e.z, 90, e.r * 1.1, COLORS.fire, COLORS.fireEnd, { life: 2.4, up: 5, size: 0.14 });
        fx.shock(e.x, 1, e.z, e.r * 3.4, 0.7, 1.4);
        fx.flash(e.x, 4, e.z, COLORS.flame, 260, 0.9, 26);
        fx.shake = Math.max(fx.shake, 0.75);
        audio.play('skillhit', e.x);
        break;
      case 'zone': fx.addZone(e.zone); break;
      case 'end':
        this.endDelay = e.won ? 4 : 2;
        fx.retire();
        this.select(-1);
        this.aim(false);
        for (const t of game.towers) t.beams = [];
        unfinished.drop();
        // recorded at once: the page may be closed before the result is shown
        this.result = { first: !this.progress.cleared(game.level.id), ...this.progress.finish(game) };
        audio.play(e.won ? 'win' : 'lose');
        break;
    }
  }

  /** Something small has been destroyed: bones scatter and the soul gets away. */
  private fall({ x, z, def }: Enemy, ghost: boolean): void {
    const { fx } = this;
    const strong = ENEMY_LOOKS[def.id].height > 2.8;
    const [tone, end] = ghost ? [COLORS.ice, COLORS.iceEnd] : [COLORS.soul, COLORS.soulEnd];
    fx.burst(x, 1.2, z, strong ? 16 : 9, 6, ghost ? COLORS.ice : COLORS.fire, { size: 0.15, life: 0.45, gravity: 12, bounce: true });
    fx.wisp(x, 1.1, z, tone);
    if (strong) { fx.wisp(x, 1.4, z, tone, 1.4, 0.8); fx.ring(x, z, 0.2, 1.8, 0.35, tone, 0.3); }
    fx.embers(x, 0.8, z, strong ? 8 : 4, 0.5, tone, end, { life: 1 });
    if (!ghost) fx.mark('splash', x, z, strong ? 1 : 0.7, tone, { life: 0.5, last: 2.5, lines: 0.12, soot: 0.55, minor: true });
  }
  /** A boss falls: the ground bursts, and all that he had devoured flies out of him. */
  private topple(x: number, z: number): void {
    const { fx } = this;
    fx.shake = 1;
    fx.explosion(x, z, 4.5, true, { hot: COLORS.hell, body: COLORS.flame, end: COLORS.hellEnd, mark: 'fissure', smoke: COLORS.fumes, rubble: true });
    fx.flash(x, 3, z, COLORS.hell, 300, 1.8, 30);
    fx.pillar(x, z, 1.6, 16, 1.6, COLORS.hell, COLORS.hellEnd);
    fx.shock(x, 2, z, 16, 0.9, 1.4);
    for (let i = 0; i < 3; i++) fx.later(i * 0.28, () => { fx.nova(x, z, 1, 6 + i * 3, 2.4, 0.9, COLORS.hell, COLORS.hellEnd, 0.6); fx.ring(x, z, 1, 7 + i * 3, 0.9, COLORS.hell, 0.6); });
    for (let i = 0; i < 14; i++) fx.later(0.1 + i * 0.09, () => fx.wisp(x + Math.random() * 2 - 1, 1.5, z + Math.random() * 2 - 1, i % 3 ? COLORS.soul : COLORS.hell, 1.7, 1.6));
    fx.later(0.5, () => fx.embers(x, 1, z, 70, 3, COLORS.hell, COLORS.hellEnd, { life: 2.6, up: 4, size: 0.15 }));
  }

  // ---- frame -------------------------------------------------------------
  frame(dt: number, now: number): void {
    const { game, fx } = this;
    const { pads } = game.level;
    const running = this.started && !this.paused;
    const sim = running ? dt * this.speed : 0;
    if (running) { game.advance(sim); this.flush(); }
    if (this.endDelay > 0) { this.endDelay -= dt; if (this.endDelay <= 0 && this.result) this.hud.showEnd(game, this.result, this.result.first); }
    if (running && (this.saveIn -= dt) <= 0) { this.saveIn = SAVE_EVERY; this.keep(); }
    if (this.aiming && !game.canUseSkill) this.aim(false);

    const active = running && !this.over;
    this.hover = active && !this.aiming && !this.touch && !this.camera.dragging ? this.pick() : -1;
    this.stage.renderer.domElement.style.cursor = this.aiming ? 'crosshair' : this.hover >= 0 ? 'pointer' : '';
    this.towers.highlight(this.started ? this.hover : -1, this.selected, (i) => !!game.towerAt(i));
    const tower = this.selected >= 0 ? game.towerAt(this.selected) : undefined;
    const kind = this.selected >= 0 && !tower ? this.wantKind : null;
    this.towers.preview(kind ? this.selected : null, kind);
    if (this.aiming) this.towers.showRange(this.ground(), SKILL.radius, 0xff8a35);
    else if (tower) this.towers.showRange(tower, this.upgradeRange ?? tower.stats.range, this.upgradeRange ? 0x9dffb0 : 0xffd9a0);
    else if (kind) this.towers.showRange(pads[this.selected], TOWERS[kind].levels[0].range);
    else this.towers.showRange(null);

    this.blood += (this.bloodTarget - this.blood) * (1 - Math.exp(-0.9 * dt));
    this.stage.setBlood(this.blood);
    this.danger *= Math.exp(-2.6 * dt);
    this.stage.danger.value = this.danger;
    this.world.altarStrength = game.lives / game.maxLives;

    const fxDt = this.paused ? 0 : this.started ? dt * Math.min(this.speed, 2) : dt;
    this.world.update(fxDt, now, fx.glow, fx.smoke);
    this.enemies.update(this.started ? sim : dt, now, game, fx.glow, fx.smoke);
    this.towers.update(fxDt, now);
    this.shots.update(this.show, fxDt, game.projectiles);
    this.camera.update(dt, this.paused ? 0 : fx.shake, now);
    fx.update(fxDt, this.stage.camera);
    this.stage.setShocks(fx.shocks);

    if (this.started) {
      const boss = game.enemies.find((q) => q.def.kind === 'boss' && !q.dead) ?? null;
      this.hud.update(game, dt, this.speed, boss, this.aiming);
      if (this.selected >= 0) { const p = this.project(pads[this.selected].x, 1.6, pads[this.selected].z); if (p) this.hud.placePanel(p.x, p.y); }
    }
    this.stage.render();
  }
}
