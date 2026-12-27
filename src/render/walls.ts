import * as THREE from 'three/webgpu';
import { float, normalView, positionViewDirection, vec3 } from 'three/tsl';
import type { Enemy } from '../sim/game';
import type { Barricade } from '../sim/walls';
import { Bars } from './enemies';
import { COLORS, type Fx } from './fx';
import { BIG, TORCH, WALL_LOOKS, lookOf, wallModel, type WallLook } from './looks/barricades';
import type { Show } from './show';
import type { Workshop } from './towers/workshop';

interface Model { root: THREE.Group; first: THREE.Object3D; second: THREE.Object3D }
interface View extends Model {
  wall: Barricade; look: WallLook; key: string;
  /** 0..1 while it is put up; 1 right after a blow, then fading; how much of it is still there: 2, 1, 0 */
  built: number; jolt: number; stage: number;
  /** seconds since it was torn down */
  fallen: number | null;
}
const HOT = COLORS.fire;
const DUST = new THREE.Color(0.13, 0.11, 0.09);

/** The barricades on the road: pieces fly off as they are struck, until the rest falls over. */
export class WallViews {
  readonly group = new THREE.Group();
  private readonly bars = new Bars(8, true);
  private readonly views = new Map<number, View>();
  private falling: View[] = [];
  private readonly templates = new Map<string, Model>();
  private readonly ghost: THREE.Group;
  private lastBlow = 0;

  constructor(private readonly workshop: Workshop) {
    this.ghost = this.create('1').root;
    const see = seeThrough();
    this.ghost.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.material = see; m.castShadow = false; } });
    this.ghost.visible = false;
    this.group.add(this.bars.mesh, this.ghost);
  }

  private create(key: string): Model {
    let t = this.templates.get(key);
    if (!t) {
      const { stay, first, second, live } = wallModel(key);
      const root = new THREE.Group(), [a, b, c] = [stay, first, second].map((s) => this.workshop.solid(...s));
      b.name = 'first';
      c.name = 'second';
      root.add(a, b, c);
      if (live) root.add(live(this.workshop));
      for (const part of root.children) part.scale.setScalar(BIG);
      this.templates.set(key, (t = { root, first: b, second: c }));
    }
    const root = t.root.clone(true), data = { fx: new THREE.Vector4(1, 0, 0, 0), accent: new THREE.Vector4(1, 1, 1, 0) };
    root.traverse((o) => { o.userData = data; });
    return { root, first: root.getObjectByName('first')!, second: root.getObjectByName('second')! };
  }
  /** One of every kind, to be drawn once before the game starts. */
  samples(): THREE.Object3D[] {
    const ghost = this.ghost.clone(true);
    ghost.visible = true;
    return [ghost, ...Object.keys(WALL_LOOKS).map((k) => this.create(k).root)];
  }
  private discard(v: View): void { v.root.removeFromParent(); v.root.traverse((o) => o.dispose()); }

  /** quiet: it has been standing there all along */
  place(w: Barricade, how: 'new' | 'upgraded' | 'repaired' | 'quiet', { fx }: Show): void {
    const old = this.views.get(w.id), key = lookOf(w.level, w.branch), look = WALL_LOOKS[key];
    if (old && how === 'repaired') { old.built = 0.7; old.stage = 2; }
    else {
      if (old) this.discard(old);
      const v: View = { ...this.create(key), wall: w, look, key, built: how === 'new' ? 0 : how === 'upgraded' ? 0.55 : 1, jolt: 0, stage: stageOf(w), fallen: null };
      v.root.position.set(w.x, 0.02, w.z);
      v.root.rotation.y = Math.atan2(-w.dx, -w.dz);
      this.views.set(w.id, v);
      this.group.add(v.root);
    }
    if (how === 'quiet') return;
    fx.puff(w.x, 0.3, w.z, how === 'new' ? 14 : 8, 2.4, 1);
    if (how === 'new') return;
    const tone = COLORS.gold;
    for (const s of [-1.1, 0, 1.1]) fx.burst(w.x - w.dz * s, 1, w.z + w.dx * s, how === 'upgraded' ? 14 : 7, 4, tone, { size: 0.18, life: 0.7, gravity: 3, up: 2 });
    fx.ring(w.x, w.z, 0.5, 2.4, 0.5, tone, 0.35, 0.3);
    if (how === 'upgraded') fx.flash(w.x, 2.8, w.z, tone, 90, 0.5);
  }

  remove(w: Barricade, { fx }: Show): void {
    const v = this.views.get(w.id);
    if (!v) return;
    this.discard(v);
    this.views.delete(w.id);
    fx.puff(w.x, 0.5, w.z, 14, 2.4, 1.1);
    fx.burst(w.x, 1, w.z, 16, 4, COLORS.gold, { size: 0.14, life: 0.8 });
  }

  /** Somebody strikes it. */
  struck(w: Barricade, e: Enemy, { fx, play }: Show): void {
    const v = this.views.get(w.id);
    if (!v) return;
    v.jolt = 1;
    const side = Math.max(-1.6, Math.min(1.6, e.offset)), x = w.x - w.dz * side - w.dx * 0.6, z = w.z + w.dx * side - w.dz * 0.6;
    fx.burst(x, 0.9, z, 5, 4, COLORS.spark, { size: 0.12, life: 0.3, gravity: 11 });
    if (w.stats.thorns) fx.spray(x, 0.9, z, -w.dx, 0.35, -w.dz, w.level > 2 ? 9 : 5, 6, 0.35, w.level > 2 ? COLORS.hell : COLORS.spark, { size: 0.14, life: 0.3, stretch: 1.5 });
    const now = performance.now();
    if (now - this.lastBlow > 130) { this.lastBlow = now; play('axehit', x, 0.7); fx.rubble(x, 0.8, z, 2, 3.4, 0.14, new THREE.Color(v.look.rubble), 0); }
  }

  /** It gives way. A lord throws the pieces far. */
  fall(w: Barricade, e: Enemy, { fx, play }: Show): void {
    const v = this.views.get(w.id);
    if (!v) return;
    this.views.delete(w.id);
    v.fallen = 0;
    this.falling.push(v);
    const lord = !!e.def.boss;
    this.debris(v, fx, lord ? 12 : 7, lord ? 9 : 5.5);
    fx.puff(w.x, 0.5, w.z, 16, 2.8, 1.3, DUST, 0.55);
    fx.shake = Math.max(fx.shake, lord ? 0.4 : 0.16);
    if (lord) fx.shock(w.x, 0.8, w.z, 5, 0.4, 0.8);
    play('catapult', w.x, 1.2);
    play('bones', w.x);
  }
  private debris(v: View, fx: Fx, n: number, speed: number): void {
    const { wall: w } = v, tone = new THREE.Color(v.look.rubble);
    for (const s of [-1.1, 0, 1.1]) fx.rubble(w.x - w.dz * s, 0.9, w.z + w.dx * s, n / 3, speed, 0.32, tone, 0);
  }

  /** Where the next one would stand. */
  preview(at: { x: number; z: number; dx: number; dz: number } | null): void {
    this.ghost.visible = !!at;
    if (!at) return;
    this.ghost.position.set(at.x, 0.02, at.z);
    this.ghost.rotation.y = Math.atan2(-at.dx, -at.dz);
  }

  clear(): void {
    for (const v of [...this.views.values(), ...this.falling]) this.discard(v);
    this.views.clear();
    this.falling = [];
    this.preview(null);
  }

  update(dt: number, now: number, selected: Barricade | null, { fx }: Show): void {
    this.bars.begin();
    for (const v of this.views.values()) {
      const { wall: w, root } = v;
      v.built = Math.min(1, v.built + dt * 2.8);
      v.jolt *= Math.exp(-11 * dt);
      const k = v.built, pop = k >= 1 ? 1 : 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2, stage = stageOf(w);
      if (stage < v.stage) this.debris(v, fx, 6, 4.5);
      v.stage = stage;
      v.first.visible = stage > 1;
      v.second.visible = stage > 0;
      root.scale.set(1, Math.max(0.02, pop), 1);
      root.rotation.order = 'YXZ';
      root.rotation.x = -v.jolt * 0.07 - (2 - stage) * 0.05;
      root.rotation.z = Math.sin(now * 50) * v.jolt * 0.012 + (2 - stage) * 0.018 * (w.id % 2 ? 1 : -1);
      if (w.hp < w.stats.hp || w === selected) this.bars.add(w.x, v.look.height * BIG + 0.35, w.z, 2.2, w.hp / w.stats.hp, 0);
      if (dt > 0 && Math.random() < dt * 14) this.flicker(v, fx);
      if (w.branch === 'c' && dt > 0) this.smoulder(v, fx, dt, w.level > 2);
      if (w.stats.mend && w.hp < w.stats.hp && w.calm > 2.5 && Math.random() < dt * 8) fx.glow.spawn({ x: w.x - w.dz * (Math.random() * 3 - 1.5), y: 0.4, z: w.z + w.dx * (Math.random() * 3 - 1.5), vy: 1.5, life: 1, size: 0.18, endSize: 0.03, color: COLORS.holy, endColor: COLORS.holyEnd, alpha: 0.7 });
    }
    this.bars.end();
    for (const v of this.falling) {
      v.fallen! += dt;
      const k = Math.min(1, v.fallen! / 0.4);
      v.root.rotation.x = -1.35 * k * k;
      v.root.position.y = 0.02 - Math.max(0, v.fallen! - 0.7) * 1.6;
      if (v.fallen! > 1.2) this.discard(v);
    }
    this.falling = this.falling.filter((v) => v.fallen! <= 1.2);
  }

  /** Flames of the torches at both ends. */
  private flicker({ wall: w }: View, fx: Fx): void {
    const s = (Math.random() < 0.5 ? -TORCH.x : TORCH.x) * BIG;
    fx.glow.spawn({ x: w.x - w.dz * s, y: (TORCH.y + 0.15) * BIG, z: w.z + w.dx * s, vx: (Math.random() - 0.5) * 0.3, vy: 1.3, life: 0.45, size: 0.42, endSize: 0.05, color: COLORS.flame });
  }

  /** The oil is hot: a little fire at the bungholes. */
  private smoulder({ wall: w, look }: View, fx: Fx, dt: number, strong: boolean): void {
    if (Math.random() > dt * (strong ? 16 : 5)) return;
    const s = (strong ? (Math.random() - 0.5) * 0.4 : [-1.12, 0, 1.12][Math.floor(Math.random() * 3)]) * BIG;
    fx.glow.spawn({ x: w.x - w.dz * s, y: look.height * BIG * (strong ? 0.72 : 0.55), z: w.z + w.dx * s, vx: (Math.random() - 0.5) * 0.4, vy: strong ? 1.8 : 1.1, life: strong ? 0.7 : 0.5, size: strong ? 0.5 : 0.22, endSize: 0.05, color: strong ? COLORS.flame : HOT, endColor: COLORS.flameEnd, alpha: 0.6 });
  }
}

const stageOf = (w: Barricade): number => { const k = w.hp / w.stats.hp; return k > 0.66 ? 2 : k > 0.33 ? 1 : 0; };

function seeThrough(): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
  const f = (normalView as any).dot(positionViewDirection).clamp(0, 1).oneMinus();
  m.colorNode = vec3(1.5, 1.05, 0.5);
  m.opacityNode = f.pow(1.3).mul(0.7).add(float(0.14)) as any;
  return m;
}
