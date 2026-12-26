import * as THREE from 'three/webgpu';
import type { Enemy, Game } from '../sim/game';
import type { Vec2 } from '../sim/path';
import type { Soldier } from '../sim/soldiers';
import { painted, type CharacterFactory, type Rig } from './characters';
import { Bars } from './enemies';
import { COLORS, type Fx } from './fx';
import { ENEMY_LOOKS } from './looks/enemies';
import { SOLDIER_LOOKS, soldierOf, type SoldierId } from './looks/soldiers';
import { BRASS, TIMBER, flag, moved, rod } from './shapes';
import type { Show } from './show';

const { holy, holyEnd, gold } = COLORS;
const BLUE = new THREE.Color(0.5, 1.5, 4);
const WOUND = new THREE.Color(2.4, 0.3, 0.12);
/** seconds that a fallen man lies there, and in which he then turns to light */
const LIES = 1.3;
const FADES = 0.9;
const SPARKS = Object.fromEntries(Object.entries(SOLDIER_LOOKS).map(([id, l]) => [id, new THREE.Color(...l.spark)])) as Record<SoldierId, THREE.Color>;

interface View {
  s: Soldier; look: SoldierId; rig: Rig; clip: string; x: number; z: number; yaw: number;
  /** seconds since he came out of the gate; since he fell, or -1 */
  age: number; fallen: number;
  /** seconds left of the blow he is striking, and which one is next */
  striking: number; blow: number;
  /** a blow that hit him, and his own lunge: 1, then fading */
  flash: number; lunge: number;
  /** on the way although the rules have him there already */
  march: boolean;
}

/** The men of the barracks on the road. Follows whatever the rules say, also when a saved game goes on. */
export class SoldierViews {
  readonly group = new THREE.Group();
  private readonly bars = new Bars(48, true);
  private readonly views = new Map<number, View>();
  private readonly pool = new Map<SoldierId, Rig[]>();
  private readonly marker = marker();
  private lastBlow = 0;

  constructor(private readonly factory: CharacterFactory) { this.group.add(this.bars.mesh, this.marker); this.marker.visible = false; }

  /** One squad of every kind, for drawing once before the game starts. */
  samples(): THREE.Object3D[] {
    for (const id of Object.keys(SOLDIER_LOOKS) as SoldierId[]) if (!this.pool.get(id)?.length) this.pool.set(id, [this.factory.create(SOLDIER_LOOKS[id])]);
    return [...this.pool.values()].map(([r]) => r.root);
  }

  /** He strikes: the weapon arrives a moment later than in the rules. */
  blow(s: Soldier, to: readonly Enemy[], { fx, play }: Show): void {
    const v = this.views.get(s.id);
    if (!v) return;
    const look = SOLDIER_LOOKS[v.look];
    const time = Math.min(0.62, s.tower.stats.cooldown * 0.72);
    this.play(v, look.strike[v.blow++ % look.strike.length], { once: true, fit: time });
    v.striking = time;
    const tone = SPARKS[v.look];
    const high = s.tower.level > 2;
    const [x, z, yaw, d] = [s.x, s.z, Math.atan2(s.dx, s.dz), look.height];
    fx.later(time * look.arrives, () => {
      v.lunge = 1;
      if (s.tower.branch === 'c') { // a thrust: light along the spear
        const reach = s.tower.stats.reach! + 0.9;
        fx.spray(x + Math.sin(yaw) * 1.4, d * 0.42, z + Math.cos(yaw) * 1.4, Math.sin(yaw), 0, Math.cos(yaw), high ? 12 : 6, reach * 4.5, 0.12, tone, { size: high ? 0.2 : 0.14, life: 0.2, stretch: 2 });
      } else fx.slash(x, d * 0.45, z, yaw - 1.1, 2.2, s.tower.branch === 'b' ? (high ? 2.1 : 1.7) : high ? 1.7 : 1.35, tone, { width: high ? 0.55 : 0.36, life: 0.22, tilt: v.blow % 2 ? 0.35 : -0.35 });
      for (const e of to) if (!e.dead) fx.burst(e.x, ENEMY_LOOKS[e.def.id].height * 0.5, e.z, high ? 9 : 5, 5, tone, { size: 0.13, life: 0.3, gravity: 9 });
      if (high && s.tower.branch === 'b') fx.ring(x + Math.sin(yaw), z + Math.cos(yaw), 0.2, 1.7, 0.25, tone, 0.35);
    });
    // twenty men at once are a battle, not twenty bells
    const now = performance.now();
    if (now - this.lastBlow > 90) { this.lastBlow = now; play(s.tower.branch === 'b' ? 'axehit' : 'blade', s.x, high ? 1 : 0.8); }
  }

  /** An enemy strikes back; a lord hits everybody near him. */
  struck(e: Enemy, soldiers: readonly Soldier[], { fx, play }: Show): void {
    for (const s of soldiers) {
      const v = this.views.get(s.id);
      if (v) v.flash = 1;
      const h = 1.2;
      if (s.tower.stats.guard) fx.burst(s.x + s.dx * 0.5, h, s.z + s.dz * 0.5, 5, 5, gold, { size: 0.12, life: 0.25, gravity: 8 });
      else fx.burst(s.x, h, s.z, 4, 3.5, WOUND, { size: 0.12, life: 0.3, gravity: 11 });
    }
    if (!e.def.boss) return;
    fx.ring(e.x, e.z, 0.5, 3, 0.35, WOUND, 0.6);
    fx.shock(e.x, 0.6, e.z, 3.5, 0.35, 0.8);
    fx.shake = Math.max(fx.shake, 0.16);
    play('axehit', e.x, 1.4);
  }

  fell(s: Soldier, { fx, play }: Show): void {
    const v = this.views.get(s.id);
    if (v) { v.fallen = 0; this.play(v, 'Death_A', { once: true, fit: 0.9 }); }
    fx.burst(s.x, 1.1, s.z, 12, 5, WOUND, { size: 0.15, life: 0.45, gravity: 11 });
    fx.puff(s.x, 0.2, s.z, 4, 1.1, 0.7);
    play('fallen', s.x);
  }

  /** at: where the soldiers of a tower stand or would stand */
  mark(at: Vec2 | null): void { this.marker.visible = !!at; if (at) this.marker.position.set(at.x, 0.05, at.z); }

  update(dt: number, now: number, game: Game, fx: Fx): void {
    this.marker.rotation.y = Math.sin(now * 0.8) * 0.12;
    this.bars.begin();
    const over = game.phase === 'won' || game.phase === 'lost';
    const here = new Set<number>();
    for (const s of game.squads.all) {
      here.add(s.id);
      let v = this.views.get(s.id);
      const look = soldierOf(s.tower.level, s.tower.branch);
      if (v && v.fallen >= 0 && s.state !== 'down') { this.release(s.id, v); v = undefined; } // the next one has come out of the gate
      if (v && v.look !== look && v.fallen < 0) { this.release(s.id, v); v = this.enter(s, look, 9); this.armed(s, fx); }
      if (!v) { if (s.state === 'down') continue; v = this.enter(s, look, s.state === 'walk' || game.phase === 'ready' ? 0 : 9); if (game.phase === 'ready') { v.x = s.tower.x; v.z = s.tower.z; } }
      this.move(v, dt, fx, over, game.phase === 'ready');
      if (v.fallen < 0 && s.hp < s.tower.stats.hp! - 0.5) this.bars.add(v.x, SOLDIER_LOOKS[v.look].height + 0.25, v.z, 1.1, s.hp / s.tower.stats.hp!, 0);
    }
    // sold: they salute and are gone
    for (const [id, v] of this.views) if (!here.has(id)) { fx.embers(v.x, 0.4, v.z, 14, 0.5, holy, holyEnd, { life: 1.1, up: 3.5 }); this.release(id, v); }
    this.bars.end();
  }

  private move(v: View, dt: number, fx: Fx, over: boolean, ready: boolean): void {
    const { s, rig } = v;
    const look = SOLDIER_LOOKS[v.look];
    v.age += dt;
    v.flash *= Math.exp(-10 * dt);
    v.lunge *= Math.exp(-8 * dt);
    if (v.fallen >= 0) {
      v.fallen += dt;
      const gone = Math.min(1, Math.max(0, (v.fallen - LIES) / FADES));
      if (gone >= 1) { rig.root.visible = false; return; }
      if (gone > 0 && Math.random() < dt * 26) fx.glow.spawn({ x: v.x + (Math.random() - 0.5) * 1.4, y: 0.3, z: v.z + (Math.random() - 0.5) * 1.4, vy: 1.6 + Math.random(), life: 1, size: 0.16, endSize: 0.03, color: BLUE, endColor: holyEnd });
      rig.fx.set(v.flash * 0.6, 0, 0, gone ? Math.max(0.002, gone) : 0);
      rig.mixer.update(dt);
      return;
    }
    const k = 1 - Math.exp(-20 * dt);
    // before the first wave they are in place at once by the rules: here one sees them go
    const [toX, toZ] = [s.x - v.x, s.z - v.z], away = Math.hypot(toX, toZ), far = v.march = (v.march || ready) && away > 0.3 && !s.foe && s.state === 'post';
    const share = far ? Math.min(1, (4.5 * dt) / away) : k;
    v.x += toX * share;
    v.z += toZ * share;
    const turn = (far ? Math.atan2(toX, toZ) : Math.atan2(s.dx, s.dz)) - v.yaw;
    v.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-11 * dt));
    v.striking -= dt;
    if (v.striking <= 0) {
      const walking = s.state === 'walk' || far;
      if (over) this.play(v, 'Cheer', { speed: 0.9 + (s.id % 4) * 0.08 });
      else if (walking) this.play(v, look.walk, { speed: 3.6 / (this.factory.stride.get(look.walk)! * look.scale) });
      else this.play(v, s.foe || s.calm < 2 ? look.ready : look.idle, { speed: 0.9 + (s.id % 5) * 0.05 });
    }
    // a roar of a lord robs them of their courage, like the towers of their power
    const stunned = s.tower.disabledT > 0;
    rig.mixer.update(stunned ? 0 : dt);
    rig.head.scale.setScalar(rig.headScale);
    const push = v.lunge * look.lunge;
    const out = Math.min(1, v.age / 0.35);
    rig.root.position.set(v.x + Math.sin(v.yaw) * push - s.dx * v.flash * 0.12, 0, v.z + Math.cos(v.yaw) * push - s.dz * v.flash * 0.12);
    rig.root.rotation.y = v.yaw + (look.yaw ?? 0);
    rig.fx.set(v.flash * 0.55, 0, 0, out < 1 ? 1 - out : 0);
    if (stunned && Math.random() < dt * 8) fx.glow.spawn({ x: v.x + (Math.random() - 0.5) * 0.8, y: 0.6 + Math.random() * look.height * 0.7, z: v.z + (Math.random() - 0.5) * 0.8, vy: 0.8, life: 0.7, size: 0.26, endSize: 0.04, color: COLORS.hell, alpha: 0.45 });
    if ((s.tower.stats.mend || s.calm > 3) && s.hp < s.tower.stats.hp! && Math.random() < dt * 5) fx.glow.spawn({ x: v.x + (Math.random() - 0.5) * 0.8, y: 0.3, z: v.z + (Math.random() - 0.5) * 0.8, vy: 1.8, life: 0.9, size: 0.15, endSize: 0.03, color: holy, endColor: holyEnd, fadeIn: 0.1 });
  }

  /** New arms: the whole squad shines for a moment. */
  private armed({ x, z }: Soldier, fx: Fx): void {
    fx.pillar(x, z, 0.5, 4, 0.5, holy, holyEnd, 0.4);
    fx.embers(x, 0.4, z, 8, 0.5, gold, holyEnd, { life: 1, up: 3.5 });
  }

  clear(): void { for (const [id, v] of this.views) this.release(id, v); this.mark(null); }

  private enter(s: Soldier, look: SoldierId, age: number): View {
    const rig = this.pool.get(look)?.pop() ?? this.factory.create(SOLDIER_LOOKS[look]);
    rig.mixer.stopAllAction();
    rig.fx.set(0, 0, 0, 0);
    rig.doom.set(BLUE.r, BLUE.g, BLUE.b, 0);
    rig.root.visible = true;
    const v: View = { s, look, rig, clip: '', x: s.x, z: s.z, yaw: Math.atan2(s.dx, s.dz), age, fallen: -1, striking: 0, blow: s.slot, flash: 0, lunge: 0, march: false };
    this.views.set(s.id, v);
    this.group.add(rig.root);
    return v;
  }
  private release(id: number, v: View): void {
    this.views.delete(id);
    this.group.remove(v.rig.root);
    this.pool.set(v.look, [...(this.pool.get(v.look) ?? []), v.rig]);
  }

  private play(v: View, clip: string, o: { once?: boolean; fit?: number; speed?: number } = {}): void {
    const next = this.factory.action(v.rig, clip);
    if (v.clip !== clip || o.once) {
      const before = v.clip && v.clip !== clip ? this.factory.action(v.rig, v.clip) : null;
      next.reset();
      next.setLoop(o.once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
      next.clampWhenFinished = !!o.once;
      if (before) { next.fadeIn(0.12); before.fadeOut(0.12); } else next.setEffectiveWeight(1);
      next.play();
      if (!o.once) next.time = (v.s.id * 0.37) % next.getClip().duration;
      v.clip = clip;
    }
    next.timeScale = o.fit ? next.getClip().duration / o.fit : o.speed ?? 1;
  }
}

/** A banner in the ground: the place where they gather. */
export function marker(field = 0x2f5fd8, light = 0x7fb0ff): THREE.Group {
  const root = new THREE.Group();
  const shapes = [rod([0, 0, 0], [0, 3, 0], 0.07, 0.055, 0x6e3f1e, TIMBER), { geometry: new THREE.OctahedronGeometry(0.16).translate(0, 3.12, 0), color: 0xe0a840, ...BRASS }, ...moved(flag(1.35, 0.85, field, 0xf2f0ea), [0.05, 2.5, 0])];
  const m = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.7 });
  m.emissive = new THREE.Color(0x1c2238);
  for (const s of shapes) { const mesh = new THREE.Mesh(painted(s), m); mesh.castShadow = true; root.add(mesh); }
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.62, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicNodeMaterial({ color: light, transparent: true, opacity: 0.8, depthTest: false, depthWrite: false, fog: false }));
  ring.position.y = 0.1;
  ring.renderOrder = 7;
  root.add(ring);
  return root;
}
