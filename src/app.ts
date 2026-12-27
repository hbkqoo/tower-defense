import * as THREE from 'three/webgpu';
import { GameAudio } from './audio';
import { Progress, unfinished } from './progress';
import { CameraRig } from './render/camera';
import type { CharacterFactory } from './render/characters';
import { showCombo } from './render/combos';
import { showCorpse, showLoot, showPhoenix } from './render/loot';
import { GuardViews, SKILL_SHOW } from './render/skills';
import { HeroView } from './render/heroes';
import { SoldierViews } from './render/soldiers';
import { EnemyViews } from './render/enemies';
import { COLORS, Fx } from './render/fx';
import type { Kit } from './render/kit';
import { HERO_COLOR } from './render/looks/heroes';
import { ENEMY_LOOKS } from './render/looks/enemies';
import { FeatViews, announce, drink, fade, foiled, unleash } from './render/feats';
import { BREAK, LORDS, arrive, topple } from './render/lords';
import type { Gpu, Quality, QualityName } from './render/quality';
import { ShotViews } from './render/shots';
import type { Show } from './render/show';
import type { Stage } from './render/stage';
import { TOWER_LOOKS } from './render/towers';
import { TowerViews } from './render/towers/views';
import { Workshop } from './render/towers/workshop';
import { setGround } from './render/vfx/ground';
import { WallViews } from './render/walls';
import type { World } from './render/world';
import { COMBOS, ENEMIES, FEATS, FIRST_SKILLS, SKILLS, TOWER_KINDS, type BossId, type Branch, type ComboId, type Difficulty, type EnemyId, type Mode, type SkillId, type SkillPair, type Targeting, type TowerKind } from './sim/config';
import { Game, type Enemy, type GameEvent, type Tower } from './sim/game';
import { FIRST_HERO, HERO, type HeroId } from './sim/heroes';
import { BOUNDS, LEVELS, ROAD, waveOf, type Level, type LevelId } from './sim/levels';
import { LOOT, lootDef, type LootId } from './sim/loot';
import type { Barricade } from './sim/walls';
import { store } from './storage';
import { Hud, type Selection } from './ui/hud';
import { ICON } from './ui/icons';

const SPEEDS = [1, 2, 3];
/** Waves after which every enemy of endless mode has been seen, the five lords in turn included. */
const ENDLESS = 40;
/** Seconds between two automatic saves. */
const SAVE_EVERY = 10;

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
      if (ENEMIES[g.enemy].boss?.feat === 'split') add('jack', FEATS.split.copies);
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
  readonly guards: GuardViews;
  readonly feats = new FeatViews();
  readonly soldiers: SoldierViews;
  readonly heroes: HeroView;
  readonly walls: WallViews;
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
  /** what else a panel can be open for: a barricade, or a place on the road for one */
  private wall: Barricade | null = null;
  private site: { x: number; z: number } | null = null;
  private hover = -1;
  private wantKind: TowerKind | null = null;
  private upgradeRange: number | null = null;
  /** the skill for which the player is choosing a place, or the hero or the barracks whose soldiers are to stand somewhere else */
  private aiming: SkillId | 'hero' | Tower | null = null;
  private blood = 0;
  private bloodTarget = 0;
  private danger = 0;
  private endDelay = -1;
  private result: (ReturnType<Progress['finish']> & { first: boolean }) | null = null;
  private saveIn = SAVE_EVERY;
  private readonly seen = new Set<EnemyId>();
  /** combos this player has been told about, ever; and when each was last shown in full */
  private readonly known = new Set((store.get('td.combos') ?? '').split(',').filter(Boolean));
  private readonly comboAt = new Map<ComboId, number>();
  private readonly pointer = new THREE.Vector2(-1, -1);
  private touch = false;
  private downAt = { x: 0, y: 0, aimed: false, far: 0 };
  /** counts the maps that were asked for: only the latest one is finished */
  private opening = 0;
  private loading = false;
  /** the map that is on the stage with everything drawn once */
  private warmed: LevelId | null = null;
  /** the map for which the enemies of endless mode are ready as well */
  private deep: LevelId | null = null;
  private refused = false;

  constructor(readonly stage: Stage, private readonly world: World, kit: Kit, factory: CharacterFactory, quality: Quality, qualityName: QualityName, gpu: Gpu) {
    this.fx = new Fx(quality);
    this.show = { fx: this.fx, play: (name, x, gain) => this.audio.play(name, x, gain), enemyAt: (id) => this.enemies.position(id) ?? this.feats.position(id) };
    const workshop = new Workshop(kit);
    this.shots = new ShotViews(workshop, quality.particles);
    this.towers = new TowerViews(workshop, factory, this.show);
    this.enemies = new EnemyViews(factory, this.fx);
    this.guards = new GuardViews(factory);
    this.soldiers = new SoldierViews(factory);
    this.heroes = new HeroView(factory);
    this.walls = new WallViews(workshop);
    stage.scene.add(this.fx.group, this.shots.group, this.towers.group, this.enemies.group, this.guards.group, this.soldiers.group, this.heroes.group, this.feats.group, this.walls.group);
    const canvas = stage.renderer.domElement;
    this.camera = new CameraRig(stage.camera, canvas);
    this.hud = new Hud(document.getElementById('ui')!, {
      choose: (level) => void this.open(level), start: (difficulty, mode, skills, hero) => this.start(difficulty, mode, skills, hero), resume: () => void this.resume(), title: () => this.toTitle(), next: () => void this.nextLevel(),
      callWave: () => this.callWave(), build: (pad, kind) => this.build(pad, kind), upgrade: (t, b) => this.upgrade(t, b), sell: (t) => this.sell(t), target: (t, m) => this.setTargeting(t, m), skill: (id) => this.skill(id), rally: (t) => this.rally(t), order: () => this.order(), ult: () => this.ult(), loot: (id) => this.loot(id),
      preview: (k) => { this.wantKind = k; }, previewUpgrade: (range) => { this.upgradeRange = range; }, placeWall: () => this.placeWall(), upgradeWall: (w, b) => { if (!this.paused && this.game.upgradeWall(w, b)) { this.upgradeRange = null; this.flush(); } }, repairWall: (w) => this.repairWall(w), sellWall: (w) => this.sellWall(w), close: () => this.select(-1), pause: () => this.togglePause(),
      speed: () => this.cycleSpeed(), mute: () => this.hud.setMuted(this.audio.toggleMute()), restart: () => this.restart(),
      quality: (q) => this.changeQuality(q), volume: (c, v) => this.audio.setVolume(c, v),
      told: (id) => { this.known.add(id); store.set('td.combos', [...this.known].join()); },
    }, { backend: stage.backendName, gpu, quality: qualityName, volume: this.audio.volume, muted: this.audio.muted }, this.progress);
    this.hud.setMuted(this.audio.muted);
    const at = (e: PointerEvent) => { this.pointer.set(e.clientX, e.clientY); this.touch = e.pointerType === 'touch'; };
    canvas.addEventListener('pointermove', (e) => { at(e); this.downAt.far = Math.max(this.downAt.far, Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y)); });
    canvas.addEventListener('pointerleave', () => { if (!this.touch) this.pointer.set(-1, -1); });
    canvas.addEventListener('pointerdown', (e) => { at(e); this.downAt = { x: e.clientX, y: e.clientY, aimed: !!this.aiming, far: 0 }; if (e.button === 2) this.aim(null); });
    // the right button turns the camera; pressed without moving, it sends the hero there
    canvas.addEventListener('pointerup', (e) => { if (e.button === 2 && !this.touch && !this.downAt.aimed && this.downAt.far <= 6) { at(e); this.sendHero(); } });
    // aiming by touch: the finger drags the circle around and lets go where it is to happen
    canvas.addEventListener('pointerup', (e) => { if (this.touch && this.aiming && e.isPrimary && !this.camera.gesture) { at(e); this.strike(); this.downAt.x = Infinity; } }); // the click of the same tap is not meant for the board
    canvas.addEventListener('click', (e) => {
      if (Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y) > (this.touch ? 14 : 6) || (this.touch && this.camera.gesture)) return;
      this.pointer.set(e.clientX, e.clientY);
      this.clickBoard();
    });
    window.addEventListener('keydown', (e) => this.onKey(e));
    document.addEventListener('visibilitychange', () => {
      if (this.dead) return;
      if (!document.hidden) { if (!this.paused) this.audio.suspend(false); return; }
      this.keep();
      if (this.started && !this.paused && this.endDelay < 0 && !this.hud.overlayOpen) this.togglePause();
      this.audio.suspend(true); // also on the title and behind the result
    });
    window.addEventListener('pagehide', () => this.keep());
  }

  // ---- loading -----------------------------------------------------------
  /** First map, first drawing of everything. Afterwards the title can be used. */
  async boot(): Promise<void> {
    this.again = unfinished.receive();
    const last = Number(store.get('td.level')) as LevelId;
    const level = this.again ? unfinished.peek()!.level : LEVELS[last] ? last : 1;
    this.hud.choose(level);
    const more = () => [...this.fx.rehearse(), ...this.shots.samples(), ...this.towers.samples(), ...this.guards.samples(), ...this.feats.samples(), ...this.soldiers.samples(), ...this.heroes.samples(), ...this.walls.samples()];
    try { await this.bring(level, more); } catch (e) {
      if (level === 1) throw e;
      console.error(e); // one map that cannot be loaded must not keep the others shut
      this.hud.choose(1);
      await this.bring(1, more);
    }
  }
  /** a game goes on by itself after a change of quality */
  private again = false;
  /** Everything is loaded: the title can be used, or, after a change of quality, the game goes on where it was. */
  async ready(): Promise<void> {
    if (this.again) return this.resume();
    this.hud.lock(false);
    this.hud.ready();
  }

  /** Puts another map on the stage and draws everything on it once. False when yet another one was asked for meanwhile. */
  private async bring(id: LevelId, more: () => THREE.Object3D[] = () => []): Promise<boolean> {
    const turn = ++this.opening;
    const latest = () => turn === this.opening;
    this.loading = true;
    try {
      const there = this.warmed === id;
      if (!there) { this.hud.loading('載入中…'); await this.nextFrame(); if (!latest()) return false; }
      if (!(await this.world.load(id)) || !latest()) return false; // asking for the present map calls off the one still being loaded
      if (there) return true;
      this.warmed = this.deep = null;
      setGround((x, z) => this.world.terrain.height(x, z));
      this.stage.setPalette(this.world.scenery.palette);
      this.blood = this.bloodTarget = 0;
      this.towers.setPads(this.world.level.pads);
      this.game = new Game({ level: id });
      const enemies = cast(this.world.level, 'campaign', 10);
      await this.enemies.fetch(enemies.keys());
      if (!latest()) return false;
      this.enemies.prewarm(enemies);
      await this.warm([...more(), ...this.enemies.samples(enemies.keys())], latest);
      if (latest()) this.warmed = id;
      return latest();
    } catch (e) {
      if (latest()) throw e;
      return false; // nobody waits for this map any more
    } finally { if (latest()) this.loading = false; }
  }

  /** Endless mode brings everybody there is: they are loaded when it is wanted. False when another map was asked for meanwhile. */
  private async deepen(): Promise<boolean> {
    const { level } = this.world;
    if (this.deep === level.id) return true;
    const turn = ++this.opening;
    const latest = () => turn === this.opening;
    this.loading = true;
    try {
      this.hud.loading('載入中…');
      const known = cast(level, 'campaign', 10), all = [...cast(level, 'endless', ENDLESS).keys()];
      await this.enemies.fetch(all);
      if (!latest()) return false;
      this.enemies.prewarm(cast(level, 'endless', 20));
      await this.warm(this.enemies.samples(all.filter((id) => !known.has(id))), latest);
      if (latest()) this.deep = level.id;
      return latest();
    } finally { if (latest()) this.loading = false; }
  }

  /** Chosen on the title. */
  async open(id: LevelId): Promise<void> {
    if (this.started || this.hud.locked) return;
    this.hud.choose(id);
    try {
      if (!(await this.bring(id))) return;
      store.set('td.level', String(id));
      this.hud.ready();
    } catch (e) { await this.failed(e, '這張地圖載入失敗，請再試一次。'); }
  }
  /** A map could not be loaded: the one on the stage can still be played. */
  private async failed(e: unknown, why: string): Promise<void> {
    console.error(e);
    const { id } = this.world.level;
    this.hud.choose(id);
    try {
      if (!(await this.bring(id))) return; // it may have been half drawn when the other one was asked for
      this.hud.ready();
    } catch (again) { console.error(again); this.hud.loading('請選一張地圖'); }
    this.hud.mayContinue(why);
  }

  /** Draws everything once below the ground for a few frames: shaders and buffers are then ready before they are needed. */
  private async warm(samples: THREE.Object3D[], wanted: () => boolean): Promise<void> {
    const warm = new THREE.Group();
    warm.position.y = -40;
    this.stage.scene.add(warm);
    const culled: THREE.Object3D[] = [];
    await this.nextFrame();
    for (let i = 0; i < samples.length && wanted(); i += 5) { // a few at a time, to show progress: the first time, compiling takes ten seconds
      this.hud.loading(`載入中 ${Math.round((i / samples.length) * 100)}%`);
      for (const s of samples.slice(i, i + 5)) {
        s.traverse((o) => { if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
        warm.add(s);
      }
      await this.nextFrame();
      await this.stage.settled();
    }
    await this.nextFrame();
    await this.stage.settled();
    warm.removeFromParent();
    for (const o of [...warm.children]) o.removeFromParent();
    for (const o of culled) o.frustumCulled = true;
    if (wanted()) this.fx.clear();
  }

  // ---- beginning and ending ----------------------------------------------
  start(difficulty: Difficulty = 'normal', mode: Mode = 'campaign', skills: SkillPair = FIRST_SKILLS, hero: HeroId = FIRST_HERO): void {
    if (this.started || this.loading) return;
    if (mode === 'endless' && this.deep !== this.world.level.id) {
      void this.deepen().then((done) => { if (!done) return; this.hud.ready(); this.start(difficulty, mode, skills, hero); }).catch((e) => this.failed(e, '敵人載入失敗，請再試一次。'));
      return;
    }
    const left = unfinished.peek();
    if (left?.mode === 'endless') this.record(Game.restore(left)); // it is given up now
    this.begin(new Game({ level: this.world.level.id, difficulty, mode, skills, hero, seed: Date.now() >>> 0 }));
    this.hud.toast('選一塊發光的石台', '在路邊築塔，準備好後按右下角開始第 1 波。');
    this.hud.toast('點路面可以放路障', '便宜，能擋住敵人，也能升級。', ICON.wall);
    this.hud.toast(this.game.hero!.def.name, matchMedia('(pointer: coarse)').matches ? '點一下英雄，再點要守的路段。打倒敵人就會升級。' : '右鍵點路面，派英雄去那裡守著。打倒敵人就會升級。', this.hud.portrait(hero));
  }

  private begin(game: Game): void {
    this.clearBoard();
    this.game = game;
    this.started = true;
    this.camera.show(null);
    this.hud.begin(game);
    this.hud.hideOverlay();
    this.audio.suspend(false);
    if (navigator.userActivation?.hasBeenActive ?? true) void this.audio.start('horn'); // else with the click that ends the pause
    const boss = game.enemies.some((e) => e.def.kind === 'boss');
    this.audio.loop('boss', boss ? 1 : 0);
    this.audio.loop('music', boss ? 0 : 1);
    this.bloodTarget = boss ? 1 : 0;
  }

  /** Goes on with the game that was left. Until then no other map can be chosen: it must come back on its own one. */
  async resume(): Promise<void> {
    if (this.started || this.loading) return;
    const saved = unfinished.peek();
    if (!saved) { this.hud.lock(false); this.hud.lostSave(); return; } // another tab may have finished it
    this.hud.lock(true);
    this.hud.choose(saved.level);
    try {
      if (!(await this.bring(saved.level)) || (saved.mode === 'endless' && !(await this.deepen()))) { this.hud.lock(false); return; }
    } catch (e) {
      this.hud.lock(false);
      return this.failed(e, '地圖載入失敗，上次的進度還在，請再試一次。');
    }
    this.hud.loading('載入上次的進度…');
    await this.nextFrame();
    this.hud.lock(false);
    if (this.started) return;
    const game = Game.restore(saved);
    if (!game) { unfinished.drop(saved); this.hud.lostSave(); return; }
    this.begin(game);
    for (const t of game.towers) this.towers.place(t, 'quiet');
    for (const w of game.walls.all) this.walls.place(w, 'quiet', this.show);
    for (const e of game.enemies) { this.enemies.spawn(e, e.revived); this.seen.add(e.def.id); announce(this.show, e, game.level); }
    for (const z of game.zones) this.fx.addZone(z);
    for (const p of game.projectiles) { const v = this.towers.view(p.tower); if (v) this.shots.resume(v, p); }
    for (const s of game.hero?.stones ?? []) this.heroes.stone(s.x, s.z, s.t, this.show);
    this.paused = true;
    this.hud.showPause('歡迎回來', this.refused);
  }

  restart(): void {
    const { difficulty, mode, level, skills, hero } = this.game;
    this.record(this.game);
    unfinished.drop(this.game);
    this.begin(new Game({ level: level.id, difficulty, mode, skills, hero: hero?.id ?? null, seed: Date.now() >>> 0 }));
  }

  /** An endless game that is given up counts as far as it went. */
  private record(g: Game | null): void { if (g?.mode === 'endless' && g.phase !== 'lost') this.progress.finish(g); }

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
    this.guards.clear();
    this.feats.clear();
    this.soldiers.clear();
    this.heroes.clear();
    this.walls.clear();
    this.fx.clear();
    this.hud.reset();
    this.seen.clear();
    this.select(-1);
    Object.assign(this, { paused: false, aiming: null, endDelay: -1, bloodTarget: 0, danger: 0, speed: 1, saveIn: SAVE_EVERY });
    this.camera.reset();
  }

  /** Stores the running game, so that it can go on after the page was closed. */
  private keep(): ReturnType<typeof unfinished.keep> {
    const how = this.started && !this.over ? unfinished.keep(this.game) : 'nothing';
    if (how === 'refused' && !this.refused) this.hud.toast('進度存不進瀏覽器', '關閉或重新整理這個分頁，這一局就會消失。');
    this.refused = how === 'refused' || (this.refused && how === 'nothing');
    return how;
  }

  private corpseAt = 0;
  private dead = false;
  /** There is no picture any more: nothing goes on until the page is loaded again. Says what will be left then. */
  stop(): string {
    this.dead = true;
    this.aim(null);
    this.audio.suspend(true);
    document.getElementById('ui')!.inert = true;
    this.stage.renderer.domElement.style.pointerEvents = 'none';
    const how = this.keep();
    if (how === 'nothing' && this.refused && unfinished.peek()) return '瀏覽器存不了進度，重新整理後，上次沒打完的那一局會消失。';
    return how === 'kept' ? '請重新整理頁面，就能接著玩這一局。' : how === 'refused' ? '瀏覽器存不了進度，重新整理後這一局要從頭開始。' : '請重新整理頁面。';
  }

  private changeQuality(q: QualityName): void {
    const u = new URL(location.href);
    if (store.set('td.quality', q)) u.searchParams.delete('q'); else u.searchParams.set('q', q);
    if (this.keep() === 'kept') unfinished.handOver(this.game);
    location.href = u.href;
  }

  // ---- commands ----------------------------------------------------------
  loot(id: LootId): void { if (!this.paused && this.game.take(id)) this.flush(); }
  callWave(): void { if (this.started && !this.paused && this.game.callWave()) this.flush(); }
  build(pad: number, kind: TowerKind): void {
    if (this.paused) return;
    const t = this.game.build(pad, kind);
    this.flush();
    if (t) this.select(-1);
  }
  upgrade(t: Tower, b: Branch): void { if (!this.paused && this.game.upgrade(t, b)) { this.upgradeRange = null; this.flush(); } }
  sell(t: Tower): void { if (!this.paused && this.game.sell(t)) { this.flush(); this.select(-1); } }
  placeWall(): void {
    if (this.paused || !this.site || !this.game.buildWall(this.site.x, this.site.z)) return;
    this.flush();
    this.select(-1);
  }
  repairWall(w: Barricade): void { if (!this.paused && this.game.repairWall(w)) this.flush(); }
  sellWall(w: Barricade): void { if (!this.paused && this.game.sellWall(w)) { this.flush(); this.select(-1); } }
  setTargeting(t: Tower, m: Targeting): void { if (!this.paused && this.game.setTargeting(t, m)) this.audio.play('click'); }
  cycleSpeed(): void { this.speed = SPEEDS[(SPEEDS.indexOf(this.speed) + 1) % SPEEDS.length]; }
  togglePause(): void {
    if (!this.started || this.over) return;
    this.paused = !this.paused;
    this.aim(null);
    this.audio.suspend(this.paused);
    if (this.paused) { this.keep(); this.hud.showPause('暫停', this.refused); } else { void this.audio.start('horn'); this.hud.hideOverlay(); }
  }
  private get over(): boolean { return this.game.phase === 'won' || this.game.phase === 'lost'; }

  select(pad: number): void {
    this.openPanel(pad < 0 ? null : { pad, tower: this.game.towerAt(pad) ?? null });
  }
  private selectWall(wall: Barricade): void { this.openPanel({ pad: -1, tower: null, wall }); }
  private selectSite(site: { x: number; z: number }): void { this.openPanel({ pad: -1, tower: null, site }); }
  private openPanel(what: Selection | null): void {
    this.selected = what?.pad ?? -1;
    this.wall = what?.wall ?? null;
    this.site = what?.site ?? null;
    this.wantKind = null;
    this.upgradeRange = null;
    this.hud.select(what);
    if (what) { this.aim(null); this.audio.play('click'); }
  }
  /** Some panel is open. */
  private get picked(): boolean { return this.selected >= 0 || !!this.wall || !!this.site; }

  /** Some skills work everywhere at once. For the others the player first says where; the same button again calls that off. */
  skill(id: SkillId): void {
    if (this.aiming !== id && !this.usable(id)) return; // the wrong key does not end the aiming for the other one
    if (SKILLS[id].aimed) { this.aim(this.aiming === id ? null : id); return; }
    this.aim(null);
    if (this.usable(id) && this.game.useSkill(id)) this.flush();
  }
  /** Next the player says where the soldiers of these barracks are to stand. */
  rally(t: Tower): void { this.aim(this.aiming === t ? null : t); }
  /** Next the player says where the hero is to stand. Also while he is dead: that is where he will rise. */
  order(): void { this.aim(this.aiming === 'hero' ? null : 'hero'); }
  private sendHero(): void { const p = this.onBoard(this.ground()); if (p && this.usable('hero') && this.game.sendHero(p.x, p.z)) this.flush(); }
  private onBoard(p: { x: number; z: number } | null): { x: number; z: number } | null { const c = (v: number, m: number) => Math.max(-m, Math.min(m, v)); return p && { x: c(p.x, BOUNDS.x), z: c(p.z, BOUNDS.z) }; }
  ult(): void { if (!this.started || this.paused || !this.game.hero?.canUlt) return; this.aim(null); if (this.game.useUlt()) this.flush(); }
  private usable(id: SkillId | 'hero' | Tower): boolean { return this.started && !this.paused && (id === 'hero' ? !this.over && !this.game.offer && !!this.game.hero : typeof id === 'string' ? this.game.canUse(id) : !this.over && !this.game.offer && this.game.towers.includes(id) && !!id.rally); }
  aim(id: SkillId | 'hero' | Tower | null): void {
    if (id && !this.usable(id)) id = null;
    if (id === this.aiming) return;
    if (id) { this.select(-1); this.audio.play('click'); }
    this.aiming = id;
    this.camera.locked = !!id; // the finger moves the circle now, not the camera
  }
  /** Beyond the circle and the road at its edge: he has changed his mind. */
  private outside(t: Tower, p: { x: number; z: number }): boolean { return Math.hypot(p.x - t.x, p.z - t.z) > t.stats.range + ROAD + 0.1; }
  private strike(): void {
    const p = this.ground();
    const at = this.aiming;
    if (at && typeof at !== 'string' && p && this.outside(at, p)) { this.aim(null); return; }
    if (p && at) { const { x, z } = this.onBoard(p)!; if (at === 'hero' ? this.game.sendHero(x, z) : typeof at === 'string' ? this.game.useSkill(at, x, z) : this.game.rally(at, x, z)) this.flush(); }
    this.aim(null);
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
  /** The hero, if the pointer is on him and neither a tower before him nor a free place to build. */
  private onHero(): boolean {
    const r = this.ray();
    if (!r || !this.heroes.hitBy(r)) return false;
    const pad = this.pick(), t = this.game.towerAt(pad), h = this.heroes;
    return !t ? pad < 0 : (t.x - h.x) * r.direction.x + (t.z - h.z) * r.direction.z > 0;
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
  /** The barricade the pointer is on. */
  private pickWall(): Barricade | null {
    const r = this.ray();
    if (!r || r.direction.y >= -0.01 || !this.game.walls.all.length) return null;
    for (let y = 1.6; y >= 0; y -= 0.4) {
      const t = (y - r.origin.y) / r.direction.y, w = this.game.walls.at(r.origin.x + r.direction.x * t, r.origin.z + r.direction.z * t);
      if (w) return w;
    }
    return null;
  }
  private clickBoard(): void {
    if (!this.started || this.paused || this.over || this.game.offer) return;
    if (this.aiming) { if (!this.touch) this.strike(); return; }
    if (this.onHero()) { this.order(); return; }
    const p = this.pick(), wall = p < 0 ? this.pickWall() : null;
    if (wall) { if (wall === this.wall) this.select(-1); else this.selectWall(wall); return; }
    if (p < 0 && (!this.picked || this.site)) { // on the road: here could be a barricade. With another panel open the click only closes that one.
      const g = this.ground(), spot = g && this.game.walls.spot(g.x, g.z);
      if (spot) { this.selectSite({ x: spot.post.x, z: spot.post.z }); return; }
    }
    this.select(p === this.selected ? -1 : p);
  }
  private onKey(e: KeyboardEvent): void {
    if (this.dead || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyM' && !e.repeat) { this.hud.setMuted(this.audio.toggleMute()); return; } // also on the title, where the music goes on
    if (!this.started) return;
    // also for repeats: a held key must not press the button that has the focus. Below the result there is nothing to pause: a new press works as usual.
    if (e.code === 'Space' && (e.repeat || !this.over || !this.hud.overlayOpen)) e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'Space') { this.togglePause(); return; }
    if (e.code === 'Escape') { if (this.aiming) this.aim(null); else if (this.picked && !this.paused) this.select(-1); else this.togglePause(); return; }
    if (this.paused || this.over) return;
    if (e.code === 'KeyF') this.cycleSpeed();
    if (e.code === 'KeyN') this.callWave();
    if (e.code === 'KeyR') this.camera.reset();
    if (e.code === 'KeyG') this.skill(this.game.skills[0]);
    if (e.code === 'KeyH') this.skill(this.game.skills[1]);
    if (e.code === 'KeyC') this.order();
    if (e.code === 'KeyV') this.ult();
    const tower = this.selected >= 0 ? this.game.towerAt(this.selected) : undefined;
    if (e.code === 'KeyX') { if (tower) this.sell(tower); else if (this.wall) this.sellWall(this.wall); }
    if (e.code === 'KeyZ' && this.wall) this.repairWall(this.wall);
    if (e.code === 'KeyT') { if (tower?.rally) this.rally(tower); else if (this.aiming && typeof this.aiming !== 'string') this.aim(null); }
    const n = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
    if (this.game.offer) { const id = n && this.game.offer[Number(n[1]) - 1]; if (id && this.hud.lootReady) this.loot(id); return; }
    const last = e.code === 'Minus' || e.code === 'NumpadSubtract';
    if (n && this.site) { if (n[1] === '1') this.placeWall(); return; }
    if (n && this.wall) { const o = this.game.walls.upgradesOf(this.wall)[Number(n[1]) - 1]; if (o && this.game.upgradeWall(this.wall, o.branch)) this.flush(); return; }
    if (!(n || last) || this.selected < 0) return;
    const i = n ? (Number(n[1]) + 9) % 10 : 10; // 1..9, then 0 for the tenth and - for the eleventh
    if (!tower) { if (TOWER_KINDS[i]) this.build(this.selected, TOWER_KINDS[i]); } else { const o = this.game.upgradesOf(tower)[i]; if (o) this.upgrade(tower, o.branch); }
  }

  // ---- events ------------------------------------------------------------
  private flush(): void { for (const e of this.game.takeEvents()) this.handle(e); }

  private popup(text: string, x: number, y: number, z: number, cls: string): void {
    const p = this.project(x, y, z);
    if (p) this.hud.float(text, p.x, cls.startsWith('combo') ? Math.max(p.y, this.hud.brow()) : p.y, cls);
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
          this.hud.toast('血月升起', `${boss.name}來了${game.wave === game.totalWaves ? '，這是最後一波' : ''}。`, undefined, 'foe', boss.id as EnemyId);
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
          arrive(fx, LORDS[enemy.def.id as BossId], enemy.x, enemy.z);
          audio.play('cast', enemy.x);
          fx.later(BREAK, () => { audio.play('roar', enemy.x); this.hud.herald(enemy.def); });
        }
        if (!enemy.lord && enemy.def.kind !== 'conjured' && !this.seen.has(enemy.def.id)) { this.seen.add(enemy.def.id); if (enemy.def.id !== 'minion1') this.hud.announceEnemy(enemy.def.id); }
        break;
      }
      case 'hit': {
        this.feats.hit(e.enemy);
        this.enemies.hit(e.enemy, e.enemy.def.kind === 'boss' ? 0.3 : 0.6, e.amount / e.enemy.maxHp);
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
        if (enemy.def.id === 'totem') { this.feats.fell(show, enemy); break; }
        this.enemies.die(enemy, false, e.tower);
        const boss = enemy.def.kind === 'boss';
        const ghost = enemy.def.kind === 'wraith';
        audio.play(boss ? 'roar' : ghost ? 'ghost' : 'bones', enemy.x);
        if (!boss) this.fall(enemy, ghost);
        if (enemy.freezeT > 0) audio.play('freeze', enemy.x, 0.7);
        if (boss) {
          topple(fx, LORDS[enemy.def.id as BossId], enemy.x, enemy.z);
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
        const { hot: tone, end } = boss ? LORDS[e.enemy.def.id as BossId] : { hot: COLORS.soul, end: COLORS.soulEnd };
        fx.flash(e.enemy.x, 2.6, e.enemy.z, tone, boss ? 200 : 60, e.time * 1.3);
        fx.ring(e.enemy.x, e.enemy.z, boss ? 5 : 2.6, 0.3, e.time, tone, 0.5);
        fx.mark('hell', e.enemy.x, e.enemy.z, boss ? 4.2 : 1.9, tone, { life: e.time * 1.2, end, lines: 0.7, body: 0.04, soot: 0.5, spin: 1.2, steady: true, grow: 0.3 });
        fx.embers(e.enemy.x, 0.2, e.enemy.z, boss ? 40 : 14, boss ? 4 : 1.8, tone, end, { life: e.time, up: 2.6 });
        audio.play('cast', e.enemy.x);
        break;
      }
      case 'feat': {
        const { enemy, id, state } = e;
        const { wind } = FEATS[id];
        if (state === 'wind') {
          announce(show, enemy, game.level);
          this.enemies.pose(enemy, id === 'charge' ? 'Taunt' : 'Taunt_Longer', wind);
        } else if (state === 'act') {
          unleash(show, enemy, enemy.feat ?? e.was!, game);
          if (id === 'slash') this.enemies.pose(enemy, '2H_Melee_Attack_Chop', 0.8);
          else if (id === 'mire') this.enemies.pose(enemy, 'Spellcast_Raise', 0.7);
        } else if (state === 'foiled') {
          foiled(show, enemy);
          this.enemies.pose(enemy, 'Hit_B', FEATS[id as 'slash' | 'charge' | 'throne'].stagger, { speed: 0.7 });
          this.popup(id === 'slash' ? '打斷！' : id === 'charge' ? '擋下！' : '護盾破碎！', enemy.x, ENEMY_LOOKS[enemy.def.id].height * 0.6, enemy.z, 'combo legend');
        }
        break;
      }
      case 'drink':
        drink(show, e.enemy, e.from);
        if (e.heal > 0) this.popup(`+${Math.round(e.heal)}`, e.enemy.x, ENEMY_LOOKS[e.enemy.def.id].height + 0.6, e.enemy.z, 'heal');
        break;
      case 'fade':
        fade(show, e.enemy);
        this.enemies.die(e.enemy, true);
        break;
      case 'roar': {
        const { hot, end } = LORDS[e.enemy.def.id as BossId];
        fx.shake = 0.85;
        fx.nova(e.enemy.x, e.enemy.z, 1, e.enemy.def.boss!.roarRange, 2, 0.8, hot, end, 0.8);
        fx.ring(e.enemy.x, e.enemy.z, 1, e.enemy.def.boss!.roarRange, 0.9, hot, 0.8);
        fx.mark('cracks', e.enemy.x, e.enemy.z, 4, hot, { life: 2, last: 5, end, lines: 0.8, soot: 0.7, grow: 0.25 });
        for (const wait of [0, 0.14, 0.28]) fx.later(wait, () => fx.shock(e.enemy.x, 2.5, e.enemy.z, e.enemy.def.boss!.roarRange, 0.6, 0.8));
        for (const t of e.towers) fx.mark('hell', t.x, t.z, 2.1, COLORS.hell, { life: e.enemy.def.boss!.disableTime, left: () => (game.towers.includes(t) ? t.disabledT / e.enemy.def.boss!.disableTime : 0), end: COLORS.hellEnd, lines: 0.6, soot: 0.4, spin: -0.8, steady: true });
        audio.play('roar', e.enemy.x);
        const mute = e.towers.filter((t) => game.hero?.wakes(t) !== Infinity).length;
        if (mute) this.hud.toast('戰吼', `${mute} 座塔被癱瘓 ${e.enemy.def.boss!.disableTime} 秒`, undefined, 'foe');
        break;
      }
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
      case 'combo': {
        // a shot into a crowd does it to many at once: one word and one full show for each kind, the others only sparks
        const now = performance.now();
        const lead = now - (this.comboAt.get(e.id) ?? -1e9) > 450;
        showCombo(show, e, lead);
        if (!lead) break;
        this.comboAt.set(e.id, now);
        this.popup(COMBOS[e.id].name, e.enemy.x, ENEMY_LOOKS[e.enemy.def.id].height + 0.9, e.enemy.z, `combo ${e.id}`);
        if (!this.known.has(e.id)) this.hud.announceCombo(e.id);
        break;
      }
      case 'skill':
        SKILL_SHOW[e.id](show, e, { altar, towers: game.towers, enemies: game.enemies });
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
      case 'guard':
        if (e.state === 'hold') this.guards.hold(e.guard, e.enemy!, show); else this.guards.leave(e.guard, e.state === 'broken', show);
        break;
      case 'rally':
        fx.ring(e.tower.rally!.x, e.tower.rally!.z, 0.4, 2.4, 0.5, COLORS.holy, 0.6);
        audio.play('march', e.tower.x);
        break;
      case 'blow': this.soldiers.blow(e.soldier, e.to, show); break;
      case 'struck': this.soldiers.struck(e.enemy, e.soldiers, show); break;
      case 'fallen': this.soldiers.fell(e.soldier, show); break;
      case 'hero': {
        const h = game.hero!;
        this.heroes.state(h, e.state, show);
        if (e.state === 'grown') this.popup(`升到第 ${h.level} 級`, h.x, this.heroes.height + 0.9, h.z, 'combo grown');
        if (e.state === 'fallen') this.hud.toast(`${h.def.name}倒下了`, `${HERO.respawn} 秒後會再站起來。`, this.hud.portrait(h.id), 'foe');
        break;
      }
      case 'heroBlow': this.heroes.blow(game.hero!, e.to, e.heavy, show); break;
      case 'heroHurt': this.heroes.hurt(game.hero!, e.enemy, show); break;
      case 'finish':
        this.heroes.finish(e.enemy, show);
        this.popup('處決', e.enemy.x, ENEMY_LOOKS[e.enemy.def.id].height + 0.9, e.enemy.z, 'combo finish');
        break;
      case 'ult': {
        const h = game.hero!;
        this.heroes.ult(h, e.to, game, show);
        this.popup(h.def.ult.name, h.x, this.heroes.height + 1.4, h.z, 'combo legend');
        break;
      }
      case 'ultHit': this.heroes.ultHit(game.hero!, e.to, show); break;
      case 'stone': this.heroes.stone(e.x, e.z, e.t, show); break;
      case 'crash': this.heroes.crash(e.x, e.z, show); break;
      case 'zone': fx.addZone(e.zone); break;
      case 'wall':
        this.walls.place(e.wall, e.state, show);
        audio.play(e.state === 'upgraded' ? 'upgrade' : 'build', e.wall.x);
        break;
      case 'wallSold':
        this.walls.remove(e.wall, show);
        audio.play('sell', e.wall.x);
        if (e.refund) this.popup(`+${e.refund}`, e.wall.x, 2, e.wall.z, 'gold-up');
        break;
      case 'wallHit': this.walls.struck(e.wall, e.enemy, show); break;
      case 'wallDown':
        this.walls.fall(e.wall, e.enemy, show);
        this.popup(e.enemy.def.boss ? '撞碎' : '路障被打破', e.wall.x, 2, e.wall.z, 'bad');
        break;
      case 'blast':
        fx.explosion(e.x, e.z, e.r, true);
        fx.shock(e.x, 0.8, e.z, e.r * 1.6, 0.45, 0.9);
        fx.flash(e.x, 2, e.z, COLORS.flame, 200, 0.6, 18);
        fx.shake = Math.max(fx.shake, 0.4);
        audio.play('explosion', e.x);
        break;
      case 'offer':
        this.select(-1);
        this.aim(null);
        this.saveIn = 0;
        audio.play('loot');
        break;
      case 'loot':
        showLoot(show, e, altar);
        this.saveIn = 0;
        if (e.id === 'coffin' || e.id === 'oil') this.hud.pulse('gold');
        if (e.id === 'oil') this.hud.pulse('lives');
        this.popup(lootDef(e.id).name, altar.x, 6, altar.z, `combo ${lootDef(e.id).rarity}`);
        break;
      case 'corpse': {
        const now = performance.now();
        const strong = now - this.corpseAt > 110;
        if (strong) this.corpseAt = now;
        showCorpse(show, e, strong);
        break;
      }
      case 'phoenix':
        showPhoenix(show, altar);
        this.hud.toast(LOOT.phoenix.name, `聖火重新燃起，還有 ${e.lives} 點生命。`);
        this.hud.pulse('lives');
        break;
      case 'end':
        this.endDelay = e.won ? 4 : 2;
        fx.retire();
        this.select(-1);
        this.aim(null);
        for (const t of game.towers) t.beams = [];
        game.projectiles = []; // the rules stand still from now on: they would hang in the air
        unfinished.drop(game);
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

  /** The title: the chosen hero stands before the holy fire, where the sheet leaves room for him. */
  private present(dt: number, now: number): void {
    const s = this.hud.showcase(), { path } = this.game.level;
    const at = path.at(path.length - 5), fire = path.at(path.length);
    const yaw = Math.atan2(at.x - fire.x, at.z - fire.z) + 0.55;
    this.heroes.exhibit(dt, now, s?.id ?? null, { x: at.x, z: at.z, yaw }, this.show);
    if (!s) { this.camera.show(null); return; }
    const { box } = s, tall = Math.min(box.height * (box.height < 400 ? 0.78 : 0.5), box.width * 0.75);
    this.camera.show({ x: at.x, z: at.z, yaw, pitch: box.height < 400 ? 0.38 : 0.2, size: tall / innerHeight, at: [(box.left + box.width / 2) / innerWidth, (box.top + box.height / 2) / innerHeight] });
  }

  // ---- frame -------------------------------------------------------------
  frame(dt: number, now: number): void {
    const { game, fx } = this;
    const { pads } = game.level;
    const running = this.started && !this.paused;
    if (running) { game.advance(dt * this.speed); this.flush(); }
    const held = !!game.offer; // everybody waits until something has been chosen
    const sim = running && !held ? dt * this.speed : 0;
    if (this.endDelay > 0) { this.endDelay -= dt; if (this.endDelay <= 0 && this.result) this.hud.showEnd(game, this.result, this.result.first); }
    if (running && (this.saveIn -= dt) <= 0) { this.saveIn = SAVE_EVERY; this.keep(); }
    if (this.aiming && !this.usable(this.aiming)) this.aim(null);
    if (this.wall && !game.walls.all.includes(this.wall)) this.select(-1); // torn down meanwhile

    const active = running && !this.over && !held;
    const free = active && !this.aiming && !this.touch && !this.camera.dragging, him = free && this.onHero();
    this.hover = free && !him ? this.pick() : -1;
    this.stage.renderer.domElement.style.cursor = this.aiming ? 'crosshair' : him || this.hover >= 0 || (free && game.walls.all.length && this.pickWall()) ? 'pointer' : '';
    this.towers.highlight(this.started ? this.hover : -1, this.selected, (i) => !!game.towerAt(i));
    const tower = this.selected >= 0 ? game.towerAt(this.selected) : undefined;
    const kind = this.selected >= 0 && !tower ? this.wantKind : null;
    this.towers.preview(kind ? this.selected : null, kind);
    const aim = this.aiming && this.ground();
    const squad = this.aiming && typeof this.aiming !== 'string' ? this.aiming : null;
    // the banner stands where they would go, or where they are
    this.soldiers.mark(squad ? (aim ? (this.outside(squad, aim) ? null : game.squads.postNear(squad, aim.x, aim.z)) : squad.rally ?? null) : tower?.rally ?? null);
    const post = this.aiming === 'hero' && game.hero ? (aim ? game.hero.postNear(aim.x, aim.z) : game.hero.goalAt) : null;
    if (squad) this.towers.showRange(squad, squad.stats.range, 0x8fb4ff);
    else if (post) this.towers.showRange(post, game.hero!.reach, HERO_COLOR[game.hero!.id]);
    else if (this.aiming === 'guard') this.towers.showRange(aim && game.postOf(aim.x, aim.z), 1.9, 0xffd76a); // on the road, as near as possible
    else if (this.aiming) this.towers.showRange(aim, SKILLS.fire.radius, 0xff8a35);
    else if (tower) this.towers.showRange(tower, this.upgradeRange ?? tower.stats.range, this.upgradeRange ? 0x9dffb0 : 0xffd9a0);
    else if (kind) this.towers.showRange(pads[this.selected], game.baseOf(kind).range);
    else if (this.wall && (this.upgradeRange || this.wall.stats.radius)) this.towers.showRange(this.wall, this.upgradeRange ?? this.wall.stats.radius!, 0xff8a35);
    else this.towers.showRange(null);

    const site = this.site && game.walls.spot(this.site.x, this.site.z);
    this.walls.preview(site && !site.trouble ? site.post : null);

    this.blood += (this.bloodTarget - this.blood) * (1 - Math.exp(-0.9 * dt));
    this.stage.setBlood(this.blood);
    this.danger *= Math.exp(-2.6 * dt);
    this.stage.danger.value = this.danger;
    this.world.altarStrength = game.lives / game.maxLives;

    const fxDt = this.paused ? 0 : this.started ? dt * Math.min(this.speed, 2) : dt;
    this.world.update(fxDt, now, fx.glow, fx.smoke);
    this.enemies.update(this.started ? sim : dt, now, game, fx.glow, fx.smoke);
    this.towers.update(fxDt, now, game.drumT > 0 && !this.over);
    this.guards.update(this.started ? sim : dt, game.guards, fx);
    this.feats.update(this.started ? sim : dt, now, game, fx);
    this.walls.update(this.started ? sim : dt, now, this.wall, this.show);
    this.soldiers.update(this.started ? sim : dt, now, game, fx);
    const { hero } = game;
    if (hero?.id === 'artificer') this.heroes.serve(hero.act > 0 ? game.towers.filter((t) => Math.hypot(t.x - hero.x, t.z - hero.z) <= hero.def.ult.reach) : []);
    this.heroes.update(sim, now, game, this.show, post, this.started);
    if (!this.started) this.present(dt, now);
    this.shots.update(this.show, held ? 0 : fxDt, game.projectiles);
    this.camera.update(dt, this.paused ? 0 : fx.shake, now);
    fx.update(fxDt, this.stage.camera);
    this.stage.setShocks(fx.shocks);

    if (this.started) {
      const lords = game.enemies.filter((q) => q.def.kind === 'boss' && !q.dead);
      const boss = lords.find((q) => q.feat) ?? lords[0] ?? null; // of two at once, the one against whom there is something to be done
      this.hud.update(game, this.paused ? 0 : dt, this.speed, boss, squad ? 'rally' : (this.aiming as SkillId | 'hero' | null));
      const place = this.selected >= 0 ? pads[this.selected] : this.wall ?? this.site;
      if (place) { const { x, z } = place; const p = this.project(x, 1.6, z); const ground = this.project(x, 0, z); if (p && ground) this.hud.placePanel(p.x, p.y, ground.y); }
    }
    this.stage.render();
  }
}
