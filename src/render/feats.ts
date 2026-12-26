import * as THREE from 'three/webgpu';
import { float, normalView, positionViewDirection, positionWorld, sin, time, uniform, vec4 } from 'three/tsl';
import { FEATS, type BossId } from '../sim/config';
import type { Feat } from '../sim/feats';
import type { Enemy, Game } from '../sim/game';
import type { Level } from '../sim/levels';
import { painted, type Shape } from './characters';
import { Bars } from './enemies';
import { COLORS, type Fx } from './fx';
import { LORDS } from './lords';
import { BONE, CLOTH, WOOD, ball, both, chain, cone, cyl, dome, gem, horn, lit, of, put, STEEL } from './looks/shapes';
import type { Show } from './show';

const { venom, venomEnd, hell, hellEnd, flame, flameEnd, fire, dust, soul } = COLORS;
const C = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
const RED = C(4.6, 0.35, 0.08);
const RED_END = C(0.7, 0.015, 0.01);
const GREEN = C(0.35, 3.6, 1.1);
const GREEN_END = C(0.02, 0.6, 0.18);
const FOG = C(0.055, 0.12, 0.022);
const VIOLET = C(2.3, 0.7, 4.8);
const VIOLET_END = C(0.4, 0.05, 1);
const GOLD = C(4.2, 2.8, 0.9);
/** units from the ground to where the totem glows, and to its top */
const LANTERN = 2.5;
export const TOTEM_HEIGHT = 4.1;
const between = (a: number, b: number): number => a + Math.random() * (b - a);
/** share of the time of this stage that is left, for signs on the ground */
const lasting = (e: Enemy, f: Feat) => (): number => (e.feat === f && !e.dead ? Math.max(0, f.t / f.total) : 0);

/** The first sign: everybody sees what is coming, and where. */
export function announce({ fx, play }: Show, e: Enemy, level: Level): void {
  const f = e.feat;
  if (!f) return;
  const { hot } = LORDS[e.def.id as BossId];
  const left = lasting(e, f);
  const life = f.total;
  fx.flash(e.x, 3, e.z, hot, 170, life * 1.2, 18);
  fx.ring(e.x, e.z, 5, 0.4, life, hot, 0.6);
  play('cast', e.x);
  switch (f.id) {
    case 'slash':
      for (const t of f.towers) {
        fx.mark('hell', t.x, t.z, 2.5, RED, { life, left, end: RED_END, lines: 1, body: 0.06, soot: 0.5, spin: 1.6, steady: true, grow: 0.3 });
        fx.ring(t.x, t.z, 4.2, 1.6, life, RED, 0.7);
      }
      break;
    case 'mire':
      fx.mark('splash', f.x, f.z, FEATS.mire.radius, venom, { life, left, end: venomEnd, lines: 0.6, body: 0.04, soot: 0.35, steady: true, grow: life * 0.8 });
      fx.ring(f.x, f.z, FEATS.mire.radius, 1, life, venom, 0.7);
      break;
    case 'split':
      fx.mark('hell', e.x, e.z, 4.6, GOLD, { life, left, end: flameEnd, lines: 0.9, body: 0.05, soot: 0.5, spin: 3.4, steady: true, grow: 0.25 });
      break;
    case 'charge': {
      // burning tracks run ahead of him along the way he will take
      const n = Math.round((f.dist - e.dist) / 1.5);
      for (let i = 1; i <= n; i++) {
        const p = level.path.at(e.dist + ((f.dist - e.dist) * i) / n);
        fx.later((i / n) * life * 0.45, () => { if (e.feat === f) fx.mark(i === n ? 'fissure' : 'gouge', p.x, p.z, i === n ? 2.6 : 1.7, RED, { life, left: () => (e.feat === f && !e.dead ? 0.7 : 0), end: RED_END, lines: 1, body: 0.08, soot: 0.5, steady: true, grow: 0.15, turn: Math.atan2(p.dz, p.dx) }); });
      }
      break;
    }
    case 'throne':
      fx.mark('arcane', e.x, e.z, FEATS.throne.range * 0.75, VIOLET, { life: life + FEATS.throne.time, left: () => (e.feat === f && !e.dead ? 0.8 : 0), end: VIOLET_END, lines: 0.6, body: 0.03, soot: 0.35, spin: 0.5, steady: true, grow: life });
      break;
  }
}

/** Now it happens. */
export function unleash({ fx, play }: Show, e: Enemy, f: Pick<Feat, 'id' | 'towers' | 'dist' | 'x' | 'z'>, game: Game): void {
  switch (f.id) {
    case 'slash':
      fx.shake = 1;
      fx.nova(e.x, e.z, 1, 7, 2.6, 0.6, RED, RED_END, 0.8);
      fx.shock(e.x, 1.6, e.z, 12, 0.6, 1.3);
      play('siege', e.x, 1.3);
      f.towers.forEach((t, i) => {
        const yaw = Math.atan2(t.x - e.x, t.z - e.z);
        const far = Math.hypot(t.x - e.x, t.z - e.z);
        fx.later(i * 0.09, () => {
          // a crescent of burning souls flies from the blade to the tower
          for (const [k, tilt] of [[0.45, 0.5], [0.75, -0.35], [1, 0.15]]) fx.later(k * 0.12, () => fx.slash(e.x + (t.x - e.x) * k * 0.7, 2.2, e.z + (t.z - e.z) * k * 0.7, yaw - 1, 2, 2.4 + 2.4 * k, RED, { width: 1.3, life: 0.4, tilt }));
          fx.spray(e.x, 2.4, e.z, (t.x - e.x) / far, 0, (t.z - e.z) / far, 26, far * 4.5, 0.16, hell, { size: 0.24, life: 0.3, end: hellEnd, stretch: 1.6 });
          fx.later(0.16, () => {
            fx.slash(t.x, 2.4, t.z, yaw + 0.7, 2.6, 3, RED, { width: 1.5, life: 0.45, tilt: 0.9 });
            fx.burst(t.x, 2.2, t.z, 36, 9, hell, { size: 0.24, life: 0.7, end: hellEnd, gravity: 9, bounce: true, up: 2 });
            fx.rubble(t.x, 1.6, t.z, 7, 6, 0.34, RED, 0.5);
            fx.flash(t.x, 3, t.z, hell, 170, 0.6, 14);
            fx.mark('hell', t.x, t.z, 2.3, RED, { life: FEATS.slash.disable, left: () => (game.towers.includes(t) ? Math.min(1, t.disabledT / FEATS.slash.disable) : 0), end: RED_END, lines: 0.7, soot: 0.6, spin: -0.8, steady: true });
          });
        });
      });
      break;
    case 'mire':
      fx.shake = Math.max(fx.shake, 0.5);
      fx.pillar(f.x, f.z, 1.2, 8, 0.8, venom, venomEnd);
      fx.nova(f.x, f.z, 0.6, FEATS.mire.radius, 2, 0.9, venom, venomEnd, 0.6);
      fx.rubble(f.x, 0.3, f.z, 14, 7, 0.4, venom, 0.3);
      fx.puff(f.x, 0.6, f.z, 16, FEATS.mire.radius * 0.6, 2.4, FOG, 0.6);
      fx.shock(f.x, 1, f.z, 9, 0.6);
      play('plague', f.x, 1.3);
      play('build', f.x);
      break;
    case 'split':
      fx.shake = Math.max(fx.shake, 0.45);
      for (const q of game.enemies) {
        if (q !== e && q.lord !== e) continue;
        fx.pillar(q.x, q.z, 1.1, 7, 0.7, flame, flameEnd);
        fx.flames(q.x, 1.2, q.z, 16, 1.2, 2, fire, flameEnd, { up: 3 });
        fx.puff(q.x, 1, q.z, 7, 1.5, 1.6, COLORS.fumes, 0.6);
        fx.flash(q.x, 3, q.z, flame, 130, 0.6, 12);
      }
      fx.bones(e.x, 2, e.z, 0, 0, 7, 0.5, 14, C(1.4, 0.45, 0.05), false, true);
      play('ghost', e.x, 1.4);
      play('explosion', e.x, 0.8);
      break;
    case 'charge':
      fx.shake = Math.max(fx.shake, 0.6);
      fx.nova(e.x, e.z, 0.6, 5, 2, 0.45, RED, RED_END, 0.7);
      fx.rubble(e.x, 0.3, e.z, 16, 8, 0.4, RED, 0.4);
      fx.puff(e.x, 0.4, e.z, 12, 3, 1.4, dust, 0.6);
      play('roar', e.x);
      break;
    case 'throne':
      fx.shake = Math.max(fx.shake, 0.5);
      fx.pillar(e.x, e.z, 2, 14, 1, VIOLET, VIOLET_END);
      for (const [wait, r] of [[0, 9], [0.2, 6]]) fx.later(wait, () => fx.nova(e.x, e.z, 1, r, 2, 0.8, VIOLET, VIOLET_END, 0.5));
      play('smite', e.x);
      break;
  }
}

/** It has come to nothing: gold light bursts out of him, and he reels. */
export function foiled({ fx, play }: Show, e: Enemy): void {
  fx.shake = Math.max(fx.shake, 0.6);
  fx.burst(e.x, 2.8, e.z, 60, 11, GOLD, { size: 0.26, life: 0.8, end: COLORS.holyEnd, gravity: 9, bounce: true, up: 3 });
  fx.nova(e.x, e.z, 0.6, 6, 2.2, 0.55, GOLD, COLORS.holyEnd, 0.7);
  fx.shock(e.x, 2, e.z, 9, 0.5, 1.3);
  fx.rubble(e.x, 2.4, e.z, 12, 7, 0.35, GOLD, 0.35);
  fx.flash(e.x, 4, e.z, GOLD, 240, 0.7, 20);
  play('shield', e.x, 1.5);
  play('siege', e.x, 0.8);
}

/** Life flows from the dead to their king. */
export function drink({ fx }: Show, e: Enemy, from: readonly Enemy[]): void {
  for (const q of from) for (let i = 0; i < 3; i++) fx.later(i * 0.14, () => {
    const t = 0.7;
    fx.glow.spawn({ x: q.x, y: 1.3, z: q.z, vx: (e.x - q.x) / t, vy: 2.2, vz: (e.z - q.z) / t, life: t, size: 0.55, endSize: 0.15, color: soul, endColor: VIOLET, stretch: 0.05, fadeIn: 0.1 });
  });
  if (from.length) fx.flash(e.x, 3, e.z, soul, 60, 0.6, 12);
}

/** A double dissolves, or the totem rots away: nobody has slain it. */
export function fade({ fx }: Show, e: Enemy): void {
  const totem = e.def.id === 'totem';
  fx.puff(e.x, 1, e.z, 9, 1.4, 1.6, totem ? FOG : COLORS.fumes, 0.6);
  fx.embers(e.x, 0.8, e.z, 26, 1, totem ? venom : GREEN, totem ? venomEnd : GREEN_END, { life: 1.4, up: 3 });
}

interface TotemView { e: Enemy; root: THREE.Group; age: number; hit: number }

/** What stays there for longer than a moment: totems and their fog, the shield around the throne, the trail of a charge. */
export class FeatViews {
  readonly group = new THREE.Group();
  private readonly bars = new Bars(6);
  private readonly totems = new Map<number, TotemView>();
  private readonly pool: THREE.Group[] = [];
  private readonly dome: THREE.Mesh;
  private readonly glare = uniform(0);
  private domeAt = 0;

  constructor() {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const rim = float(1).sub((normalView as any).dot(positionViewDirection).abs()).pow(2.2);
    const waves = (sin((positionWorld as any).y.mul(5).sub((time as any).mul(4))) as any).mul(0.5).add(0.5).mul(0.35);
    m.colorNode = vec4(1.1, 0.3, 2.6, 1) as any;
    m.opacityNode = rim.add(waves.mul(rim)).add(0.035).mul(this.glare) as any;
    this.dome = new THREE.Mesh(new THREE.IcosahedronGeometry(3.3, 3), m);
    this.dome.visible = false;
    this.dome.renderOrder = 8;
    this.group.add(this.bars.mesh, this.dome);
  }

  /** For drawing once before the game starts. */
  samples(): THREE.Object3D[] {
    if (!this.pool.length) this.pool.push(totem());
    const dome = this.dome.clone();
    dome.visible = true;
    return [this.pool[0], dome];
  }

  position(id: number): THREE.Vector3 | null { const v = this.totems.get(id); return v ? new THREE.Vector3(v.e.x, LANTERN, v.e.z) : null; }
  hit(e: Enemy): void { const v = this.totems.get(e.id); if (v) v.hit = 1; }

  /** The totem breaks. */
  fell({ fx, play }: Show, e: Enemy): void {
    fx.bones(e.x, 1.8, e.z, 0, 0, 7, 0.5, 14, C(0.5, 0.42, 0.26), true);
    fx.rubble(e.x, 1.4, e.z, 10, 6, 0.4, venom, 0.3);
    fx.burst(e.x, LANTERN, e.z, 40, 9, venom, { size: 0.24, life: 0.8, end: venomEnd, gravity: 8, up: 2 });
    fx.nova(e.x, e.z, 0.5, FEATS.mire.radius, 1.6, 0.8, venom, venomEnd, 0.4);
    fx.flash(e.x, 3, e.z, venom, 160, 0.7, 16);
    fx.shock(e.x, 1.4, e.z, 7, 0.5);
    play('siege', e.x, 0.8);
  }

  update(dt: number, now: number, game: Game, fx: Fx): void {
    this.bars.begin();
    const over = game.phase === 'won' || game.phase === 'lost';
    const here = new Set<number>();
    for (const e of game.enemies) {
      if (e.def.id === 'totem' && !e.dead) { here.add(e.id); this.stand(e, dt, now, fx); }
      if (over || dt <= 0) continue;
      const f = e.feat;
      if (f) this.aura(e, f, dt, fx);
    }
    for (const [id, v] of this.totems) if (!here.has(id)) this.release(id, v);
    this.bars.end();

    const king = over ? undefined : game.enemies.find((e) => !e.dead && e.feat?.id === 'throne' && e.feat.stage === 'act');
    this.domeAt += ((king ? 1 : 0) - this.domeAt) * (1 - Math.exp(-9 * dt));
    this.dome.visible = this.domeAt > 0.02;
    if (king) this.dome.position.set(king.x, 2, king.z);
    const whole = king ? king.shield / (king.maxShield || 1) : 1;
    this.dome.scale.setScalar(0.4 + 0.6 * this.domeAt);
    this.dome.rotation.y = now * 0.3;
    this.glare.value = this.domeAt * (0.55 + 0.45 * whole) * (whole < 0.4 ? 0.75 + 0.25 * Math.sin(now * 24) : 1);
  }

  /** What surrounds a lord while he gathers his strength, and on his charge. */
  private aura(e: Enemy, f: Feat, dt: number, fx: Fx): void {
    const { hot, end } = LORDS[e.def.id as BossId];
    if (f.id === 'charge' && f.stage === 'act') {
      fx.shake = Math.max(fx.shake, 0.32);
      for (let n = dt * 70 * fx.density + Math.random(); n >= 1; n--) fx.glow.spawn({ x: e.x + between(-1, 1), y: between(0.2, 3.4), z: e.z + between(-1, 1), vx: -e.dx * 4, vy: between(0.4, 2), vz: -e.dz * 4, life: between(0.3, 0.6), size: between(0.9, 1.7), endSize: 0.4, color: RED, endColor: RED_END, alpha: 0.42, billow: true });
      for (let n = dt * 26 * fx.density + Math.random(); n >= 1; n--) fx.smoke.spawn({ x: e.x + between(-1.2, 1.2), y: 0.3, z: e.z + between(-1.2, 1.2), vx: -e.dx * 2, vy: between(0.6, 1.8), vz: -e.dz * 2, life: between(0.8, 1.4), size: 1.2, endSize: 3.4, color: dust, alpha: 0.6 });
      return;
    }
    if (f.stage !== 'wind') return;
    // sparks are drawn in from all sides, faster and faster
    const k = 1 - f.t / f.total;
    for (let n = dt * (30 + 70 * k) * fx.density + Math.random(); n >= 1; n--) {
      const a = Math.random() * 6.283, r = between(2.5, 5), y = between(0.2, 5), t = between(0.35, 0.6);
      fx.glow.spawn({ x: e.x + Math.cos(a) * r, y, z: e.z + Math.sin(a) * r, vx: (-Math.cos(a) * r) / t * 0.9, vy: (3.4 - y) / t, vz: (-Math.sin(a) * r) / t * 0.9, life: t, size: 0.17, endSize: 0.05, color: f.id === 'slash' ? RED : hot, endColor: end, stretch: 0.07, fadeIn: 0.12, gravity: 0 });
    }
    if (f.id !== 'slash') return;
    // threads of fire already reach for the towers he has chosen
    const from = new THREE.Vector3(e.x, 4.4, e.z);
    for (const t of f.towers) fx.beam(from, new THREE.Vector3(t.x, 2.2, t.z), 0.05 + 0.12 * k, 0.25 + 0.5 * k, RED);
  }

  private stand(e: Enemy, dt: number, now: number, fx: Fx): void {
    let v = this.totems.get(e.id);
    if (!v) {
      const root = this.pool.pop() ?? totem();
      v = { e, root, age: e.emerge > 0 ? 0 : 9, hit: 0 };
      this.totems.set(e.id, v);
      this.group.add(root);
      fx.mark('splash', e.x, e.z, FEATS.mire.radius, venom, { life: FEATS.mire.life, left: () => (e.dead ? 0 : Math.min(1, 0.35 + e.life / FEATS.mire.life)), end: venomEnd, lines: 0.42, body: 0.05, soot: 0.5, steady: true, grow: 0.5 });
    }
    v.age += dt;
    v.hit *= Math.exp(-9 * dt);
    const up = Math.min(1, v.age / 0.5);
    v.root.position.set(e.x + (Math.random() - 0.5) * 0.18 * v.hit, (up - 1) * TOTEM_HEIGHT, e.z + (Math.random() - 0.5) * 0.18 * v.hit);
    v.root.rotation.set(Math.sin(now * 1.3 + e.id) * 0.03, Math.atan2(e.dx, e.dz) + 0.5, 0.06 + Math.sin(now * 1.7) * 0.02);
    this.bars.add(e.x, TOTEM_HEIGHT + 0.5, e.z, 1.7, e.hp / e.maxHp, 0);
    if (dt <= 0) return;
    const r = FEATS.mire.radius;
    fx.flash(e.x, LANTERN + 0.3, e.z, venom, 34 + 8 * Math.sin(now * 5), 0.12, 11, -e.id);
    // thick, slow fog, heaviest near the ground; its edge shows how far it reaches
    for (let n = dt * 17 * fx.density + Math.random(); n >= 1; n--) {
      const a = Math.random() * 6.283, d = r * Math.sqrt(Math.random()) * 0.92;
      fx.smoke.spawn({ x: e.x + Math.cos(a) * d, y: between(0.2, 1.1), z: e.z + Math.sin(a) * d, vx: -Math.sin(a) * 0.7, vy: between(0.05, 0.3), vz: Math.cos(a) * 0.7, life: between(2, 3.2), size: 2.2, endSize: 4.6, color: FOG, alpha: 0.42, fadeIn: 0.5 });
    }
    for (let n = dt * 16 * fx.density + Math.random(); n >= 1; n--) {
      const a = Math.random() * 6.283;
      fx.glow.spawn({ x: e.x + Math.cos(a) * r, y: 0.15, z: e.z + Math.sin(a) * r, vx: -Math.sin(a) * 1.2, vy: between(0.5, 1.4), vz: Math.cos(a) * 1.2, life: between(0.8, 1.4), size: 0.2, endSize: 0.04, color: venom, endColor: venomEnd, fadeIn: 0.15 });
    }
  }

  private release(id: number, v: TotemView): void {
    this.totems.delete(id);
    this.group.remove(v.root);
    this.pool.push(v.root);
  }
  clear(): void { for (const [id, v] of this.totems) this.release(id, v); this.domeAt = 0; this.dome.visible = false; }
}

/** Rotten posts bound together, hung with skulls and antlers, and a green lantern in the ribs. */
function totem(): THREE.Group {
  const root = new THREE.Group();
  const skull = (y: number, z: number, s: number, turn: number): Shape[] => [
    ...of(0xe8dcb8, BONE, ...[put(ball(0.4), [0, 0.12, 0], [0, 0, 0], [0.95, 0.85, 1]), put(cyl(0.13, 0.3, 0.7, 6), [0, -0.06, 0.38], [Math.PI / 2 + 0.35, 0, 0], [1, 1, 0.8])].map((g) => put(g, [0, y, z], [0, turn, 0], s))),
    ...of(0x140e0a, CLOTH, ...both(put(ball(0.12), [0.2, 0.14, 0.28])).map((g) => put(g, [0, y, z], [0, turn, 0], s))),
    ...of(0x9dff40, lit(4), ...both(put(ball(0.06, 0), [0.2, 0.14, 0.37])).map((g) => put(g, [0, y, z], [0, turn, 0], s))),
  ];
  const shapes: Shape[] = [
    ...of(0x5a4426, WOOD, horn([[0.05, -0.3, 0], [-0.1, 1, 0.05], [0.1, 2.2, -0.05], [0, 3.4, 0]], 0.24, { sides: 7, steps: 8, tip: 0.5 }), horn([[-0.5, -0.2, 0.25], [-0.24, 0.9, 0.12], [-0.3, 2.1, 0]], 0.13, { sides: 5 }), horn([[0.55, -0.2, 0.1], [0.3, 0.8, 0.1], [0.34, 1.7, -0.08]], 0.12, { sides: 5 }), put(cyl(0.09, 0.09, 2.3, 6), [0, 2.75, 0.05], [0, 0, Math.PI / 2 - 0.08])),
    ...of(0x4d7422, CLOTH, put(ball(0.62), [0, 0.02, 0], [0, 0, 0], [1.3, 0.5, 1.2]), put(ball(0.3), [-0.3, 0.3, 0.3], [0, 0, 0], [1.2, 0.7, 1]), put(ball(0.22), [0.12, 3.2, -0.1], [0, 0, 0], [1.3, 0.8, 1.2])),
    ...of(0xcbb48a, BONE, ...both(horn([[0.2, 3.5, 0], [0.6, 3.75, -0.1], [0.95, 4.1, 0], [0.9, 4.6, 0.15]], 0.08, { sides: 5, steps: 6, tip: 0.25 })), ...both(horn([[0.62, 3.76, -0.1], [0.7, 4.05, 0.12], [0.62, 4.35, 0.2]], 0.05, { sides: 4, steps: 4, tip: 0.3 }))),
    ...skull(3.4, 0.12, 1.15, 0), ...skull(1.75, 0.3, 0.72, 0.5), ...skull(1.05, 0.28, 0.6, -0.45),
    ...of(0x8a7a50, STEEL, ...chain([[1.05, 2.7, 0.05], [1.05, 2.2, 0.05]], 0.05), ...chain([[-1.02, 2.8, 0.05], [-1.02, 2.35, 0.05]], 0.05)),
    ...of(0xe8dcb8, BONE, put(cone(0.08, 0.5, 5), [-1.02, 2.1, 0.05], [Math.PI, 0, 0])),
    ...of(0x7dff50, lit(5), put(gem(0.24, 1.3), [1.05, 1.95, 0.05])),
    ...[[-0.5, 0.35, -0.3, 0.2], [0.5, 0.3, 0.4, 0.24], [0.15, 0.4, 0.62, 0.15]].flatMap(([x, y, z, r]) => [...of(0xe8e0c0, BONE, put(cyl(r * 0.25, r * 0.35, r * 1.4, 5), [x, y, z])), ...of(0x1fd8a0, lit(0.6), put(dome(r, 8, 3), [x, y + r * 0.7, z], [0, 0, 0], [1, 0.75, 1]))]),
  ];
  const plain = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.75 });
  plain.emissive = new THREE.Color(0x10160a);
  for (const [bright, material] of [[false, plain], [true, new THREE.MeshBasicNodeMaterial({ vertexColors: true, fog: false })]] as const) {
    for (const s of shapes.filter((q) => ((q.glow ?? 0) > 1) === bright)) {
      if (bright) s.color = new THREE.Color(s.color).multiplyScalar(1).getHex();
      const mesh = new THREE.Mesh(painted(s), material);
      mesh.castShadow = !bright;
      root.add(mesh);
    }
  }
  (root.children[root.children.length - 1] as THREE.Mesh).castShadow = false;
  root.scale.setScalar(0.92);
  return root;
}
