import * as THREE from 'three/webgpu';
import { SKILLS, type SkillId } from '../sim/config';
import type { Enemy, Guard } from '../sim/game';
import type { Vec2 } from '../sim/path';
import type { CharacterFactory, Rig } from './characters';
import { COLORS, type Fx } from './fx';
import { SENTINEL } from './looks/sentinel';
import type { Show } from './show';

const { ice, iceEnd, holy, holyEnd, gold, flame, flameEnd, fire, ember } = COLORS;
const PALE = new THREE.Color(1.3, 2.6, 4);
/** when the drums strike, in seconds: as in public/audio/drum.mp3 */
export const BEATS = [0, 0.3, 0.45, 0.75];

/** What is on the board at the moment a skill is used. */
interface Scene { altar: Vec2; towers: readonly Vec2[]; enemies: readonly Enemy[] }

/** The moment in which a skill is used. The fire comes down a little later, see skillHit in the app. */
export const SKILL_SHOW: Record<SkillId, (show: Show, at: Vec2, scene: Scene) => void> = {
  fire({ fx, play }, { x, z }) {
    const { radius: r, delay } = SKILLS.fire;
    fx.ring(x, z, r * 1.7, r * 0.3, delay, holy, 0.6);
    fx.mark('holy', x, z, r, holy, { life: delay + 1.4, end: flame, lines: 0.75, body: 0.05, spin: 0.9, grow: delay * 0.6, steady: true });
    fx.embers(x, 0.2, z, 40, r, holy, holyEnd, { life: delay * 1.6, up: 4 });
    fx.flash(x, 5, z, flame, 90, delay, 18);
    play('skill', x);
  },
  // a wave of cold runs out from the altar over the whole graveyard; whomever it reaches stands in a block of ice
  ice({ fx, play }, _, { altar, enemies }) {
    for (const [wait, reach] of [[0, 30], [0.12, 24]]) fx.later(wait, () => fx.nova(altar.x, altar.z, 1, reach, 2.6, 0.95, ice, iceEnd, 0.4));
    fx.ring(altar.x, altar.z, 1, 34, 0.9, ice, 0.7);
    fx.mark('frost', altar.x, altar.z, 6, ice, { life: 2.2, last: 2, end: iceEnd, lines: 0.4, body: 0.05, soot: 0.1, grow: 0.3 });
    fx.shock(altar.x, 1, altar.z, 16, 0.8, 1);
    fx.flash(altar.x, 6, altar.z, ice, 160, 0.8, 34);
    fx.shake = Math.max(fx.shake, 0.3);
    play('freeze', altar.x, 1.5);
    let n = 0;
    for (const e of enemies) {
      if (e.dead || e.emerge > 0) continue;
      const strong = n++ < 7; // in a crowd the ice stands side by side anyway
      const { x, z } = e;
      fx.later(Math.hypot(x - altar.x, z - altar.z) / 42, () => {
        fx.spikes(x, z, e.def.boss ? 2 : 0.9, strong ? 7 : 3, e.def.boss ? 2 : 1.3, ice, 1.5);
        fx.burst(x, 1.2, z, strong ? 14 : 5, 6, PALE, { size: 0.18, life: 0.6, end: iceEnd, gravity: 10, up: 1.5 });
        fx.mark('frost', x, z, 1.7, ice, { life: 1.9, end: iceEnd, lines: 0.35, body: 0.04, soot: 0.1, grow: 0.15, minor: !strong });
        if (strong) { fx.flash(x, 2, z, ice, 36, 0.4, 7); play('ice', x); }
      });
    }
  },
  guard({ fx, play }, { x, z }) {
    fx.pillar(x, z, 1.5, 16, 0.9, holy, holyEnd, 0.6);
    fx.mark('holy', x, z, 2.6, holy, { life: 2.4, end: holyEnd, lines: 0.7, body: 0.05, spin: 0.7, grow: 0.25 });
    for (const [wait, reach] of [[0, 3.4], [0.12, 2.6]]) fx.later(wait, () => fx.nova(x, z, 0.4, reach, 1.8, 0.5, holy, holyEnd, 0.4));
    fx.embers(x, 0.4, z, 50, 1.8, gold, holyEnd, { life: 1.8, up: 5 });
    fx.puff(x, 0.3, z, 8, 2, 1.2);
    fx.shock(x, 0.6, z, 5, 0.5, 1);
    fx.flash(x, 4, z, holy, 170, 0.8, 18);
    fx.shake = Math.max(fx.shake, 0.35);
    play('guard', x);
  },
  // with every beat a glowing ring runs out from the altar and from every tower
  drum({ fx, play }, _, { altar, towers }) {
    play('drum', altar.x);
    BEATS.forEach((wait, i) => fx.later(wait, () => {
      const loud = i === 0 || i === 3;
      fx.ring(altar.x, altar.z, 1, loud ? 15 : 10, 0.55, flame, loud ? 0.8 : 0.5);
      if (loud) fx.nova(altar.x, altar.z, 1, 12, 1.6, 0.6, fire, flameEnd, 0.32);
      fx.shock(altar.x, 1, altar.z, loud ? 9 : 5, 0.45, loud ? 0.9 : 0.5);
      fx.flash(altar.x, 4, altar.z, flame, loud ? 120 : 60, 0.35, 22);
      fx.shake = Math.max(fx.shake, loud ? 0.28 : 0.16);
      for (const t of towers) {
        fx.ring(t.x, t.z, 0.6, loud ? 2.9 : 2.2, 0.4, flame, 0.55);
        if (!loud) continue;
        fx.embers(t.x, 0.6, t.z, 10, 1.3, fire, ember, { life: 1.1, up: 4.5, size: 0.12 });
        if (i === 0) fx.mark('holy', t.x, t.z, 2, flame, { life: 1.3, end: flameEnd, lines: 0.55, body: 0.04, spin: 1.4, grow: 0.15, minor: true });
      }
    }));
  },
};

interface View { guard: Guard; rig: Rig; clip: string; /** seconds since he came */ age: number; /** seconds since he left, or -1 */ left: number; broken: boolean; jolt: number }

/** The guards of the temple who stand on the road. Follows whatever the rules say, also when a saved game goes on. */
export class GuardViews {
  readonly group = new THREE.Group();
  private readonly views = new Map<number, View>();
  private readonly pool: Rig[] = [];
  constructor(private readonly factory: CharacterFactory) {}

  /** For drawing once before the game starts. */
  samples(): THREE.Object3D[] {
    if (!this.pool.length) this.pool.push(this.factory.create(SENTINEL));
    return this.pool.map((r) => r.root);
  }

  /** Somebody runs into his shield. */
  hold(guard: Guard, enemy: Enemy, { fx, play }: Show): void {
    const v = this.views.get(guard.id);
    if (v) v.jolt = 1;
    const [x, z] = [guard.x - guard.dx * 1.1, guard.z - guard.dz * 1.1];
    fx.burst(x, 1.7, z, 16, 8, holy, { size: 0.16, life: 0.35, end: holyEnd, gravity: 8 });
    fx.ring(x, z, 0.3, 1.6, 0.3, holy, 0.5);
    fx.flash(x, 2.2, z, holy, 40, 0.25, 8);
    play('shield', enemy.x, 0.6);
  }
  /** His time is up, or a lord has run him over. */
  leave(guard: Guard, broken: boolean, { fx, play }: Show): void {
    const v = this.views.get(guard.id);
    if (v) { v.left = 0; v.broken = broken; }
    const { x, z } = guard;
    if (broken) {
      fx.bones(x, 1.6, z, guard.dx, guard.dz, 9, 0.4, 12, holy, false, true);
      fx.burst(x, 1.8, z, 40, 12, gold, { size: 0.2, life: 0.6, end: holyEnd, gravity: 12, up: 2 });
      fx.shock(x, 1, z, 6, 0.5, 1.2);
      fx.flash(x, 3, z, holy, 130, 0.4, 14);
      fx.shake = Math.max(fx.shake, 0.45);
      play('siege', x, 0.8);
    } else fx.embers(x, 0.6, z, 50, 1.1, holy, holyEnd, { life: 1.8, up: 4.5 });
  }

  update(dt: number, guards: readonly Guard[], fx: Fx): void {
    for (const g of guards) if (!this.views.has(g.id)) this.enter(g);
    for (const [id, v] of this.views) {
      const { rig, guard: g } = v;
      v.age += dt;
      if (v.left < 0 && !guards.includes(g)) v.left = 0;
      if (v.left >= 0) v.left += dt;
      const ending = v.broken ? Math.max(0, v.left - 0.55) / 0.6 : Math.max(0, v.left) / 0.8;
      if (ending >= 1) { this.group.remove(rig.root); this.pool.push(rig); this.views.delete(id); continue; }
      v.jolt *= Math.exp(-9 * dt);
      if (v.broken && v.clip !== 'Death_A') this.play(v, 'Death_A', true);
      rig.mixer.update(dt);
      rig.head.scale.setScalar(rig.headScale);
      // he takes shape out of the light, from the feet up, and burns away the same way
      const come = Math.min(1, v.age / 0.45);
      rig.fx.set(0.35 * (1 - come) + v.jolt * 0.35, 0, 0, come < 1 ? 1 - come : v.left >= 0 ? Math.max(0.002, ending) : 0);
      rig.root.position.set(g.x + g.dx * v.jolt * 0.25, 0, g.z + g.dz * v.jolt * 0.25);
      if (v.left < 0 && Math.random() < dt * 9) {
        const a = Math.random() * 6.283;
        fx.glow.spawn({ x: g.x + Math.cos(a) * 1.2, y: 0.4, z: g.z + Math.sin(a) * 1.2, vy: 1.9, life: 1.5, size: 0.17, endSize: 0.03, color: holy, endColor: holyEnd, alpha: 0.8, fadeIn: 0.15 });
      }
      if (v.left < 0 && g.t > 0) fx.flash(g.x - g.dx * 2, 0.8, g.z - g.dz * 2, gold, 7 * Math.min(1, g.t), 0.3, 7, 1e6 + g.id); // before his feet: any nearer and he himself is a white blot
    }
  }

  clear(): void {
    for (const v of this.views.values()) { this.group.remove(v.rig.root); this.pool.push(v.rig); }
    this.views.clear();
  }

  private enter(guard: Guard): void {
    const rig = this.pool.pop() ?? this.factory.create(SENTINEL);
    rig.mixer.stopAllAction();
    rig.doom.set(holy.r, holy.g, holy.b, 0);
    rig.root.visible = true;
    rig.root.rotation.set(0, Math.atan2(-guard.dx, -guard.dz), 0); // towards those who come
    // one who has been standing there when the game was saved is simply there
    const v: View = { guard, rig, clip: '', age: SKILLS.guard.time - guard.t > 0.3 ? 9 : 0, left: -1, broken: false, jolt: 0 };
    this.views.set(guard.id, v);
    this.group.add(rig.root);
    this.play(v, 'Idle_Combat', false);
  }

  private play(v: View, clip: string, once: boolean): void {
    if (v.clip) this.factory.action(v.rig, v.clip).stop();
    const a = this.factory.action(v.rig, clip).reset();
    a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    a.clampWhenFinished = once;
    a.setEffectiveWeight(1).play();
    v.clip = clip;
  }
}
