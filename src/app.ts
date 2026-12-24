import * as THREE from 'three/webgpu';
import { GameAudio } from './audio';
import { CameraRig } from './render/camera';
import type { CharacterFactory } from './render/characters';
import { EnemyViews, HEIGHT } from './render/enemies';
import { COLORS, Fx } from './render/fx';
import type { Kit } from './render/kit';
import type { Gpu, Quality, QualityName } from './render/quality';
import type { Stage } from './render/stage';
import { TowerViews } from './render/towers';
import type { World } from './render/world';
import { TOWERS, TOWER_KINDS, type Branch, type EnemyKind, type TowerKind } from './sim/config';
import { Game, type GameEvent, type Tower } from './sim/game';
import { ALTAR, PADS } from './sim/level';
import { store } from './storage';
import { Hud } from './ui/hud';

const UP = new THREE.Vector3(0, 1, 0);
const SPEEDS = [1, 2, 3];

/** Owns the running game and translates simulation events into pictures and sound. */
export class App {
  game = new Game(Date.now() >>> 0);
  readonly fx: Fx;
  readonly towers: TowerViews;
  readonly enemies: EnemyViews;
  readonly camera: CameraRig;
  readonly audio = new GameAudio();
  readonly hud: Hud;
  speed = 1;
  paused = false;
  started = false;
  private selected = -1;
  private hover = -1;
  private wantKind: TowerKind | null = null;
  private upgradeRange: number | null = null;
  private blood = 0;
  private bloodTarget = 0;
  private danger = 0;
  private endDelay = -1;
  private readonly seen = new Set<EnemyKind>(['minion']);
  private readonly pointer = new THREE.Vector2(-1, -1);
  private downAt = { x: 0, y: 0 };

  constructor(readonly stage: Stage, private readonly world: World, kit: Kit, factory: CharacterFactory, quality: Quality, qualityName: QualityName, gpu: Gpu) {
    this.fx = new Fx(kit, quality);
    this.towers = new TowerViews(kit, this.fx);
    this.enemies = new EnemyViews(factory);
    stage.scene.add(this.fx.group, this.towers.group, this.enemies.group);
    const canvas = stage.renderer.domElement;
    this.camera = new CameraRig(stage.camera, canvas);
    this.hud = new Hud(document.getElementById('ui')!, {
      start: () => this.start(), callWave: () => this.callWave(), build: (pad, kind) => this.build(pad, kind), upgrade: (t, b) => this.upgrade(t, b), sell: (t) => this.sell(t),
      preview: (k) => { this.wantKind = k; }, previewUpgrade: (s) => { this.upgradeRange = s?.range ?? null; }, close: () => this.select(-1), pause: () => this.togglePause(),
      speed: () => this.cycleSpeed(), mute: () => this.hud.setMuted(this.audio.toggleMute()), restart: () => this.restart(),
      quality: (q) => { const u = new URL(location.href); if (store.set('td.quality', q)) u.searchParams.delete('q'); else u.searchParams.set('q', q); location.href = u.href; }, volume: (v) => this.audio.setVolume(v),
    }, { backend: stage.backendName, gpu, quality: qualityName, volume: this.audio.volume, muted: this.audio.muted });
    this.hud.setMuted(this.audio.muted);
    canvas.addEventListener('pointermove', (e) => { this.pointer.set(e.clientX, e.clientY); });
    canvas.addEventListener('pointerleave', () => { this.pointer.set(-1, -1); });
    canvas.addEventListener('pointerdown', (e) => { this.downAt = { x: e.clientX, y: e.clientY }; });
    canvas.addEventListener('click', (e) => { if (Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y) < 6) { this.pointer.set(e.clientX, e.clientY); this.clickBoard(); } });
    window.addEventListener('keydown', (e) => this.onKey(e));
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.started && !this.paused && this.endDelay < 0 && !this.hud.overlayOpen) this.togglePause(); });
  }

  /** Draws one of everything below the ground for a few frames: shaders and buffers are then ready before the first wave. */
  async prewarm(nextFrame: () => Promise<void>): Promise<void> {
    this.enemies.prewarm({ minion: 14, rogue: 10, warrior: 6, mage: 3, wraith: 8, boss: 1 });
    const warm = new THREE.Group();
    warm.position.y = -40;
    this.stage.scene.add(warm);
    const culled: THREE.Object3D[] = [];
    const samples = [...this.fx.samples(), ...this.enemies.samples(), ...this.towers.samples()];
    await nextFrame();
    for (let i = 0; i < samples.length; i += 5) { // a few at a time, so that slow (WebGL) compilers can show progress
      this.hud.loading(`載入中 ${Math.round((i / samples.length) * 100)}%`);
      for (const s of samples.slice(i, i + 5)) {
        s.traverse((o) => { if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
        warm.add(s);
      }
      await nextFrame();
    }
    await nextFrame();
    warm.removeFromParent();
    for (const o of [...warm.children]) o.removeFromParent();
    for (const o of culled) o.frustumCulled = true;
    this.fx.clear();
  }

  // ---- commands ----------------------------------------------------------
  start(): void {
    if (this.started) return;
    this.started = true;
    this.hud.hideOverlay();
    void this.audio.start('horn');
    this.hud.toast('選一塊發光的石台', '在路邊築塔，準備好後按右下角開始第 1 波。');
  }
  callWave(): void { if (this.started && !this.paused && this.game.callWave()) this.flush(); }
  build(pad: number, kind: TowerKind): void {
    if (this.paused) return;
    const t = this.game.build(pad, kind);
    this.flush();
    if (t) this.select(-1);
  }
  upgrade(t: Tower, b: Branch | null): void { if (!this.paused && this.game.upgrade(t, b)) { this.upgradeRange = null; this.flush(); } }
  sell(t: Tower): void { if (!this.paused && this.game.sell(t)) { this.flush(); this.select(-1); } }
  cycleSpeed(): void { this.speed = SPEEDS[(SPEEDS.indexOf(this.speed) + 1) % SPEEDS.length]; }
  togglePause(): void {
    if (!this.started || this.over) return;
    this.paused = !this.paused;
    this.audio.suspend(this.paused);
    if (this.paused) this.hud.showPause(); else this.hud.hideOverlay();
  }
  restart(): void {
    this.game = new Game(Date.now() >>> 0);
    this.enemies.clear();
    this.towers.clear();
    this.fx.clear();
    this.hud.reset();
    this.seen.clear();
    this.seen.add('minion');
    this.select(-1);
    Object.assign(this, { paused: false, endDelay: -1, bloodTarget: 0, danger: 0, speed: 1 });
    this.audio.suspend(false);
    this.audio.loop('boss', 0);
    this.audio.loop('music', 1);
    this.camera.reset();
    this.hud.hideOverlay();
  }
  private get over(): boolean { return this.game.phase === 'won' || this.game.phase === 'lost'; }

  select(pad: number): void {
    this.selected = pad;
    this.wantKind = null;
    this.upgradeRange = null;
    this.hud.select(pad < 0 ? null : { pad, tower: this.game.towerAt(pad) ?? null });
    if (pad >= 0) this.audio.play('click');
  }

  // ---- input -------------------------------------------------------------
  private pick(): number {
    if (this.pointer.x < 0) return -1;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((this.pointer.x / innerWidth) * 2 - 1, 1 - (this.pointer.y / innerHeight) * 2), this.stage.camera);
    const { origin: o, direction: d } = ray.ray;
    for (let y = 5; y >= 0; y -= 0.25) {
      const t = (y - o.y) / d.y;
      const x = o.x + d.x * t;
      const z = o.z + d.z * t;
      const i = PADS.findIndex((p, n) => Math.hypot(p.x - x, p.z - z) < (y > 0.5 ? (this.game.towerAt(n) ? 1.05 : 0) : 1.75));
      if (i >= 0) return i;
    }
    return -1;
  }
  private clickBoard(): void {
    if (!this.started || this.paused || this.over) return;
    const p = this.pick();
    this.select(p === this.selected ? -1 : p);
  }
  private onKey(e: KeyboardEvent): void {
    if (!this.started || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Space') e.preventDefault(); // also for repeats: a held key must not press the button that has the focus
    if (e.repeat) return;
    if (e.code === 'Space') { this.togglePause(); return; }
    if (e.code === 'Escape') { if (this.selected >= 0 && !this.paused) this.select(-1); else this.togglePause(); return; }
    if (e.code === 'KeyM') { this.hud.setMuted(this.audio.toggleMute()); return; }
    if (this.paused || this.over) return;
    if (e.code === 'KeyF') this.cycleSpeed();
    if (e.code === 'KeyN') this.callWave();
    if (e.code === 'KeyR') this.camera.reset();
    const tower = this.selected >= 0 ? this.game.towerAt(this.selected) : undefined;
    if (e.code === 'KeyX' && tower) this.sell(tower);
    const n = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
    if (!n || this.selected < 0) return;
    const i = Number(n[1]) - 1;
    if (!tower) this.build(this.selected, TOWER_KINDS[i]);
    else { const o = this.game.upgradesOf(tower)[i]; if (o) this.upgrade(tower, o.branch); }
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
    const { fx, audio } = this;
    switch (e.type) {
      case 'wave':
        audio.play('horn');
        if (this.game.wave === this.game.totalWaves) { this.bloodTarget = 1; audio.loop('music', 0); audio.loop('boss', 1); this.hud.toast('血月升起', '死靈騎士來了，這是最後一波。', undefined, 'foe'); }
        break;
      case 'waveCleared':
        if (e.bonus) { this.hud.toast(`守住第 ${e.index + 1} 波`, `獎勵 ${e.bonus} 金幣`); this.hud.pulse('gold'); }
        break;
      case 'spawn': {
        const { enemy } = e;
        this.enemies.spawn(enemy, e.revived);
        if (e.revived) { fx.ring(enemy.x, enemy.z, 0.2, 1.7, 0.7, COLORS.soul, 1); fx.burst(enemy.x, 0.3, enemy.z, 20, 3, COLORS.soul, { gravity: -2, life: 0.9 }); }
        if (enemy.def.kind === 'boss') { fx.shake = 0.9; fx.ring(enemy.x, enemy.z, 0.5, 7, 1.4, COLORS.hell, 1); fx.flash(enemy.x, 3, enemy.z, COLORS.hell, 500, 1.6, 26); audio.play('roar', enemy.x); }
        if (!this.seen.has(enemy.def.kind)) { this.seen.add(enemy.def.kind); this.hud.announceEnemy(enemy.def.kind); }
        break;
      }
      case 'hit': {
        this.enemies.hit(e.enemy, e.enemy.def.kind === 'boss' ? 0.3 : 0.6);
        const y = HEIGHT[e.enemy.def.kind] * 0.55;
        if (e.shield) fx.burst(e.enemy.x, y, e.enemy.z, 7, 5, COLORS.spark, { size: 0.12, life: 0.3 });
        else if (e.damage === 'physical') fx.burst(e.enemy.x, y, e.enemy.z, 4, 3.6, COLORS.spark, { size: 0.1, life: 0.28 });
        break;
      }
      case 'shieldBreak': this.enemies.shieldBreak(e.enemy); fx.burst(e.enemy.x, 1.6, e.enemy.z, 26, 6, COLORS.spark, { size: 0.18, life: 0.6 }); audio.play('shield', e.enemy.x); break;
      case 'death': {
        const { enemy } = e;
        this.enemies.die(enemy, false);
        const boss = enemy.def.kind === 'boss';
        const ghost = enemy.def.kind === 'wraith';
        audio.play(boss ? 'roar' : ghost ? 'ghost' : 'bones', enemy.x);
        fx.burst(enemy.x, 1, enemy.z, boss ? 160 : 12, boss ? 11 : 3.2, ghost ? COLORS.ice : boss ? COLORS.hell : COLORS.fire, { size: boss ? 0.4 : 0.15, life: boss ? 1.6 : 0.5, gravity: boss ? 3 : 5 });
        if (enemy.freezeT > 0) { fx.burst(enemy.x, 1, enemy.z, 34, 6, COLORS.ice, { size: 0.2, life: 0.7, end: COLORS.iceEnd }); audio.play('freeze', enemy.x, 0.7); }
        if (boss) { fx.shake = 1; fx.flash(enemy.x, 3, enemy.z, COLORS.fire, 900, 1.8, 34); fx.ring(enemy.x, enemy.z, 1, 12, 1.5, COLORS.fire, 1); this.bloodTarget = 0; audio.loop('boss', 0); audio.loop('music', 1); }
        if (e.reward) this.popup(`+${e.reward}`, enemy.x, HEIGHT[enemy.def.kind] + 0.6, enemy.z, 'gold-up');
        break;
      }
      case 'leak':
        this.enemies.die(e.enemy, true);
        this.danger = 1;
        fx.shake = Math.max(fx.shake, 0.55);
        fx.burst(ALTAR.x, 3, ALTAR.z, 60, 7, COLORS.fire, { size: 0.3, life: 0.8 });
        fx.puff(ALTAR.x, 3, ALTAR.z, 12, 2, 1.4, COLORS.smoke, 0.5);
        audio.play('leak', ALTAR.x);
        this.hud.pulse('lives');
        this.popup(`−${e.enemy.def.leak}`, ALTAR.x, 5.5, ALTAR.z, 'bad');
        break;
      case 'cast':
        this.enemies.cast(e.enemy, e.time);
        fx.flash(e.enemy.x, 2.6, e.enemy.z, e.enemy.def.kind === 'boss' ? COLORS.hell : COLORS.soul, e.enemy.def.kind === 'boss' ? 240 : 70, e.time * 1.3);
        fx.ring(e.enemy.x, e.enemy.z, e.enemy.def.kind === 'boss' ? 5 : 2.6, 0.3, e.time, e.enemy.def.kind === 'boss' ? COLORS.hell : COLORS.soul, 0.8);
        audio.play('cast', e.enemy.x);
        break;
      case 'roar':
        fx.shake = 0.85;
        fx.ring(e.enemy.x, e.enemy.z, 1, 11, 0.9, COLORS.hell, 1);
        fx.ring(e.enemy.x, e.enemy.z, 0.5, 8, 1.2, COLORS.hell, 0.7);
        audio.play('roar', e.enemy.x);
        if (e.towers.length) this.hud.toast('戰吼', `${e.towers.length} 座塔被癱瘓 5 秒`, undefined, 'foe');
        break;
      case 'build': this.towers.place(e.tower, false); audio.play('build', e.tower.x); break;
      case 'upgrade': this.towers.place(e.tower, true); audio.play('upgrade', e.tower.x); break;
      case 'sell': this.towers.remove(e.tower); audio.play('sell', e.tower.x); this.popup(`+${e.refund}`, e.tower.x, 3, e.tower.z, 'gold-up'); break;
      case 'shoot': {
        const p = e.projectile;
        const m = this.towers.muzzle(e.tower);
        this.towers.fired(e.tower);
        fx.launch(p, m);
        if (p.kind === 'bolt') audio.play('bolt', m.x);
        else if (p.kind === 'heavybolt') { audio.play('heavybolt', m.x); fx.burst(m.x, m.y, m.z, 10, 4, COLORS.spark, { size: 0.14, life: 0.3 }); fx.flash(m.x, m.y, m.z, COLORS.spark, 60, 0.15); }
        else if (p.kind === 'ice') { audio.play('ice', m.x); fx.flash(m.x, m.y, m.z, COLORS.ice, 24, 0.2, 9); }
        else audio.play('catapult', m.x);
        break;
      }
      case 'impact': {
        const k = e.projectile.kind;
        if (k === 'rock' || k === 'meteor') { fx.explosion(e.x, e.z, e.projectile.stats.splash!, k === 'meteor'); audio.play(k === 'meteor' ? 'meteor' : 'explosion', e.x); }
        else if (k === 'ice') { fx.burst(e.x, 1, e.z, 14, 4, COLORS.ice, { size: 0.2, life: 0.45, end: COLORS.iceEnd }); fx.ring(e.x, e.z, 0.2, 1.5, 0.35, COLORS.ice, 0.55); fx.flash(e.x, 1.2, e.z, COLORS.ice, 45, 0.25, 9); }
        else if (k === 'heavybolt') { fx.burst(e.x, 1.2, e.z, 22, 7, COLORS.spark, { size: 0.16, life: 0.4 }); fx.shake = Math.max(fx.shake, 0.12); }
        break;
      }
      case 'freeze':
        fx.ring(e.x, e.z, 0.3, e.r * 1.6, 0.6, COLORS.ice, 1);
        fx.burst(e.x, 0.8, e.z, 46, 7, COLORS.ice, { size: 0.24, life: 0.7, end: COLORS.iceEnd });
        fx.flash(e.x, 1.6, e.z, COLORS.ice, 170, 0.45);
        audio.play('freeze', e.x);
        break;
      case 'chain': {
        const from = this.towers.muzzle(e.tower);
        this.towers.fired(e.tower);
        let a = from;
        e.points.forEach((p, i) => {
          const b = this.enemies.position(p.id) ?? new THREE.Vector3(p.x, 1.1, p.z);
          fx.lightning(a, b, 0.17 - Math.min(0.09, i * 0.015), 0.28);
          if (i === 0) fx.lightning(a, b, 0.07, 0.2, 0.26);
          fx.burst(b.x, b.y, b.z, 9, 5, COLORS.storm, { size: 0.16, life: 0.35, end: COLORS.stormEnd });
          if (i < 3) fx.flash(b.x, b.y + 0.8, b.z, COLORS.storm, 100, 0.2, 11);
          a = b;
        });
        fx.flash(from.x, from.y, from.z, COLORS.storm, 80, 0.2, 12);
        audio.play('lightning', from.x);
        break;
      }
      case 'smite': {
        this.towers.fired(e.tower);
        const m = this.towers.muzzle(e.tower);
        const sky = new THREE.Vector3(e.x + 3, 26, e.z - 5);
        const hit = new THREE.Vector3(e.x, 0.3, e.z);
        fx.lightning(m, m.clone().addScaledVector(UP, 22), 0.12, 0.25);
        for (const w of [0.42, 0.2, 0.12]) fx.lightning(sky, hit, w, 0.42, 0.1);
        fx.ring(e.x, e.z, 0.3, e.r * 1.8, 0.5, COLORS.storm, 1);
        fx.burst(e.x, 0.6, e.z, 60, 9, COLORS.storm, { size: 0.26, life: 0.6, end: COLORS.stormEnd });
        fx.flash(e.x, 3, e.z, COLORS.storm, 520, 0.4, 24);
        fx.shake = Math.max(fx.shake, 0.38);
        audio.play('smite', e.x);
        break;
      }
      case 'aura': fx.ring(e.tower.x, e.tower.z, 1, e.tower.stats.range, 0.5, COLORS.ice, 0.16, 0.3); if (e.tower.shots % 3 === 0) audio.play('ice', e.tower.x, 0.6); break;
      case 'zone': fx.addZone(e.zone); break;
      case 'end': this.endDelay = e.won ? 4 : 2; fx.retire(); this.select(-1); audio.play(e.won ? 'win' : 'lose'); break;
    }
  }

  // ---- frame -------------------------------------------------------------
  frame(dt: number, now: number): void {
    const running = this.started && !this.paused;
    const sim = running ? dt * this.speed : 0;
    if (running) { this.game.advance(sim); this.flush(); }
    if (this.endDelay > 0) { this.endDelay -= dt; if (this.endDelay <= 0) this.hud.showEnd(this.game); }

    this.hover = this.started && !this.paused && !this.over && !this.camera.dragging ? this.pick() : -1;
    this.stage.renderer.domElement.style.cursor = this.hover >= 0 ? 'pointer' : '';
    this.towers.setPads(this.hover, this.selected, (i) => !!this.game.towerAt(i));
    const tower = this.selected >= 0 ? this.game.towerAt(this.selected) : undefined;
    const kind = this.selected >= 0 && !tower ? this.wantKind : null;
    this.towers.preview(kind ? this.selected : null, kind, 1);
    if (tower) this.towers.showRange(tower, this.upgradeRange ?? tower.stats.range, this.upgradeRange ? 0x9dffb0 : 0xffd9a0);
    else if (kind) this.towers.showRange(PADS[this.selected], TOWERS[kind].levels[0].range);
    else this.towers.showRange(null);

    this.blood += (this.bloodTarget - this.blood) * (1 - Math.exp(-0.9 * dt));
    this.stage.setBlood(this.blood);
    this.danger *= Math.exp(-2.6 * dt);
    this.stage.danger.value = this.danger;
    this.world.altarStrength = this.game.lives / 20;

    const fxDt = this.paused ? 0 : this.started ? dt * Math.min(this.speed, 2) : dt;
    this.world.update(fxDt, now, this.fx.glow, this.fx.smoke);
    this.enemies.update(this.started ? sim : dt, now, this.game, this.fx.glow, this.fx.smoke);
    this.towers.update(fxDt, now);
    this.camera.update(dt, this.paused ? 0 : this.fx.shake, now);
    this.fx.update(fxDt, this.stage.camera, this.game.projectiles);

    if (this.started) {
      const boss = this.game.enemies.find((q) => q.def.kind === 'boss' && !q.dead) ?? null;
      this.hud.update(this.game, dt, this.speed, boss);
      if (this.selected >= 0) { const p = this.project(PADS[this.selected].x, 1.6, PADS[this.selected].z); if (p) this.hud.placePanel(p.x, p.y); }
    }
    this.stage.render();
  }

}
