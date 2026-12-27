import { FIGURES, Figures } from './figures';
import * as THREE from 'three/webgpu';
import { float, normalView, positionViewDirection, uniform } from 'three/tsl';
import { HERO, HERO_IDS, TRAITS, type HeroId } from '../sim/heroes';
import type { Hero } from '../sim/hero';
import type { Enemy, Game } from '../sim/game';
import type { Vec2 } from '../sim/path';
import type { CharacterFactory, Rig } from './characters';
import { Bars } from './enemies';
import { COLORS, type Fx } from './fx';
import { ENEMY_LOOKS } from './looks/enemies';
import { HERO_COLOR, HERO_LOOKS, type HeroLook, type HeroLookId } from './looks/heroes';
import type { Show } from './show';
import { marker } from './soldiers';

const { holy, holyEnd, gold, fire, flame, flameEnd, fireEnd, soul, soulEnd, venom, venomEnd, dust, storm } = COLORS;
const C = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
const WOUND = C(2.4, 0.3, 0.12);
const WARM = C(1, 0.8, 0.58);
/** seconds that he lies there, and in which he then turns to light */
const LIES = 1.6;
const FADES = 1;
/** the light of each hero, and what it cools down to */
const TONE: Record<HeroId, [THREE.Color, THREE.Color]> = {
  crusader: [holy, holyEnd], barbarian: [C(1.2, 2.4, 5), C(0.1, 0.25, 1.1)], sorceress: [fire, fireEnd], amazon: [C(5, 4, 1.2), C(1.3, 0.7, 0.1)], druid: [C(1.3, 4, 0.5), C(0.1, 0.6, 0.05)],
  necromancer: [C(0.5, 4.2, 3.2), C(0.02, 0.6, 0.5)], hunter: [C(3.4, 2.8, 5), C(0.7, 0.25, 1.4)], assassin: [C(0.6, 3.2, 5), C(0.03, 0.4, 1)], monk: [C(5, 3, 0.7), C(1.4, 0.45, 0.04)], artificer: [C(5, 2.4, 0.6), C(1.2, 0.3, 0.03)],
};
const between = (a: number, b: number): number => a + Math.random() * (b - a);
/** the middle of an enemy's body */
const middle = (e: Enemy): THREE.Vector3 => new THREE.Vector3(e.x, ENEMY_LOOKS[e.def.id].height * 0.5, e.z);

/** Something of his that is in the air. */
interface Flight { from: THREE.Vector3; to: THREE.Vector3; t: number; life: number; key: number; color: THREE.Color; end: THREE.Color; width: number; size: number; arc: number; land?: () => void }

/** The hero on the road. Follows whatever the rules say, also when a saved game goes on. */
export class HeroView {
  readonly group = new THREE.Group();
  private readonly rigs = new Map<HeroLookId, Rig>();
  private readonly figures: Figures;
  private readonly bars = new Bars(1, true);
  private readonly circle: THREE.Mesh;
  private readonly circleMat: THREE.MeshBasicNodeMaterial;
  private readonly bubble: THREE.Mesh;
  private readonly glare = uniform(0);
  private readonly markers = new Map<HeroId, THREE.Group>();
  private flights: Flight[] = [];
  private flown = 0;

  private hero: Hero | null = null;
  private look: HeroLookId | null = null;
  private rig: Rig | null = null;
  private clip = '';
  x = 0; z = 0; private yaw = 0; private spin = 0;
  /** seconds since he appeared; since he fell, or -1 */
  private age = 9; private fallen = -1;
  private striking = 0; private blows = 0; private flash = 0; private lunge = 0; private shining = 0;
  /** the assassin is somewhere else for a moment */
  private away: { x: number; z: number; t: number } | null = null;
  private hurtAt = 0;

  constructor(private readonly factory: CharacterFactory) {
    this.figures = new Figures(factory);
    this.circleMat = new THREE.MeshBasicNodeMaterial({ transparent: true, opacity: 0.75, depthWrite: false, fog: false, vertexColors: false });
    this.circle = new THREE.Mesh(circle(), this.circleMat);
    this.circle.renderOrder = 6;
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, color: 0xffc860 });
    m.opacityNode = (float(1).sub((normalView as any).dot(positionViewDirection).abs()).pow(2.4) as any).add(0.03).mul(this.glare);
    this.bubble = new THREE.Mesh(new THREE.IcosahedronGeometry(2.6, 3), m);
    this.bubble.renderOrder = 8;
    this.circle.visible = this.bubble.visible = false;
    this.group.add(this.bars.mesh, this.circle, this.bubble);
  }

  /** All of them, for drawing once before the game starts. */
  samples(): THREE.Object3D[] {
    const one = (o: THREE.Object3D) => { const c = o.clone(); c.visible = true; return c; };
    return [...(Object.keys(HERO_LOOKS) as HeroLookId[]).map((id) => this.rigOf(id).root), this.markerOf(HERO_IDS[0]), one(this.circle), one(this.bubble)];
  }
  lookOf(id: HeroLookId): HeroLook { return HERO_LOOKS[id]; }
  rigOf(id: HeroLookId): Rig { let r = this.rigs.get(id); if (!r) this.rigs.set(id, (r = this.factory.create(HERO_LOOKS[id]))); return r; }
  /** Fetches the figure of this hero. Until it is there, and without a connection, one of the kit takes his place. */
  prepare(id: HeroLookId): Promise<void> {
    const look = FIGURES[id];
    if (!look) return Promise.resolve();
    let f = this.fetched.get(id);
    if (!f) this.fetched.set(id, (f = this.figures.create(look, HERO_LOOKS[id]).then((rig) => { this.rigs.set(id, rig); }, (e) => { this.fetched.delete(id); console.error(e); }))); // wear() puts it on
    return f;
  }
  private readonly fetched = new Map<HeroLookId, Promise<void>>();
  private markerOf(id: HeroId): THREE.Group {
    let m = this.markers.get(id);
    if (!m) this.markers.set(id, (m = marker(new THREE.Color(HERO_COLOR[id]).multiplyScalar(0.75).getHex(), HERO_COLOR[id])));
    return m;
  }
  /** How tall he is just now, for words above his head. */
  get height(): number { return this.look ? HERO_LOOKS[this.look].height : 3; }
  /** Does this ray hit him? */
  hitBy(ray: THREE.Ray): boolean { return !!this.hero && this.hero.state !== 'down' && ray.distanceSqToSegment(new THREE.Vector3(this.x, 0.3, this.z), new THREE.Vector3(this.x, this.height, this.z)) < 0.95; }

  // ---- what happens ----------------------------------------------------------
  private hand(l: HeroLook): THREE.Vector3 { return new THREE.Vector3(this.x + Math.sin(this.yaw) * 0.9, l.height * l.hand, this.z + Math.cos(this.yaw) * 0.9); }
  private throwAt(to: THREE.Vector3, o: Partial<Flight> & Pick<Flight, 'color' | 'end' | 'width'>, from = this.hand(HERO_LOOKS[this.look!])): void {
    this.flights.push({ from, to, t: 0, life: o.life ?? Math.max(0.07, from.distanceTo(to) / 34), key: -500000 - (this.flown++ % 5000), size: 0, arc: 0, ...o });
  }

  blow(h: Hero, to: readonly Enemy[], heavy: boolean, show: Show): void {
    if (!this.rig || this.look === null || !to.length) return;
    const look = HERO_LOOKS[this.look], { fx, play } = show, [tone, end] = TONE[h.id];
    const time = Math.min(look.blow, h.def.cooldown * 0.85);
    this.play(look.strike[this.blows++ % look.strike.length], { once: true, fit: time });
    this.striking = time;
    const aim = to[0], spots = to.map(middle), even = this.blows % 2 === 0;
    fx.later(time * look.arrives, () => {
      if (this.hero !== h || h.state === 'down') return;
      this.lunge = 1;
      const { x, z } = this, yaw = Math.atan2(aim.x - x, aim.z - z), y = look.height * 0.42;
      const sparks = (n: number, size = 0.15) => { for (const p of spots.slice(0, 6)) fx.burst(p.x, p.y, p.z, n, 6, tone, { size, life: 0.35, end, gravity: 9 }); };
      switch (h.id) {
        case 'crusader': // the mace comes down, and light bursts out of the ground
          fx.slash(x, y + 0.3, z, yaw - 1.2, 2.4, 1.9, tone, { width: 0.7, life: 0.26, tilt: even ? 0.55 : -0.3 });
          fx.ring(aim.x, aim.z, 0.2, 1.5, 0.28, tone, 0.5);
          sparks(10);
          play('blade', x, 1.2);
          break;
        case 'barbarian':
          for (const [k, tilt] of [[0, 0.4], [0.06, -0.35]]) fx.later(k, () => fx.slash(x, y + 0.2, z, yaw - 1.4, 2.8, 2.3, tone, { width: 0.75, life: 0.26, tilt }));
          sparks(9);
          play('axehit', x, 1.2);
          break;
        case 'sorceress':
          this.throwAt(spots[0], { color: fire, end: flameEnd, width: 0.36, size: 1, arc: 0.6, land: () => { fx.explosion(spots[0].x, spots[0].z, h.def.splash! * 0.85, false); play('explosion', spots[0].x, 0.5); } });
          fx.flash(x, 2.6, z, fire, 40, 0.25, 8);
          play('bolt', x, 0.9);
          break;
        case 'amazon': { // through all of them, to the last
          const last = spots[spots.length - 1], far = last.clone().add(last.clone().sub(this.hand(look)).setY(0).setLength(2.2));
          this.throwAt(far, { color: tone, end, width: 0.2, size: 0.5, life: Math.max(0.1, far.distanceTo(this.hand(look)) / 42), land: () => fx.burst(far.x, far.y * 0.6, far.z, 6, 4, tone, { size: 0.12, life: 0.3, end }) });
          spots.forEach((p, i) => fx.later(0.05 + i * 0.03, () => { fx.burst(p.x, p.y, p.z, 9, 6, tone, { size: 0.15, life: 0.3, end, gravity: 9 }); if (i % 2 === 0) fx.lightning(p, p.clone().add(new THREE.Vector3(between(-0.8, 0.8), between(0.5, 1.2), between(-0.8, 0.8))), 0.05, 0.16, 0.2, tone); }));
          play('heavybolt', x, 0.6);
          break;
        }
        case 'druid':
          if (heavy) { // three claws at once
            for (const k of [-0.32, 0, 0.32]) fx.slash(x + Math.sin(yaw) * 0.5, y * 0.8 + k * 1.3, z + Math.cos(yaw) * 0.5, yaw - 1.3, 2.6, 2.5, tone, { width: 0.3, life: 0.3, tilt: even ? 0.7 : -0.7 });
            fx.ring(aim.x, aim.z, 0.3, 2.4, 0.3, tone, 0.5);
            fx.puff(aim.x, 0.3, aim.z, 5, 1.8, 0.9);
            fx.shock(aim.x, 0.8, aim.z, 3.5, 0.3, 0.7);
            fx.shake = Math.max(fx.shake, 0.18);
            sparks(10, 0.18);
            play('axehit', x, 1.5);
          } else for (const p of spots) { // thorns run through the ground and break out below them
            const n = 5;
            for (let i = 1; i <= n; i++) fx.later(i * 0.025, () => fx.burst(x + ((p.x - x) * i) / n, 0.2, z + ((p.z - z) * i) / n, 3, 2.4, tone, { size: 0.12, life: 0.35, end, up: 1.6 }));
            fx.later(0.13, () => { fx.spikes(p.x, p.z, 0.75, 6, 1.3, C(0.12, 0.42, 0.05), 0.7); fx.burst(p.x, 0.8, p.z, 8, 4, tone, { size: 0.15, life: 0.4, end, gravity: 7 }); });
          }
          if (!heavy) play('flask', x, 0.8);
          break;
        case 'necromancer': {
          const last = spots[spots.length - 1];
          this.throwAt(last, { color: tone, end, width: 0.26, size: 0.6 });
          for (const p of spots) fx.later(0.07, () => { fx.bones(p.x, p.y, p.z, Math.sin(yaw), Math.cos(yaw), 5, 0.26, 3, C(0.7, 0.65, 0.5), false); fx.burst(p.x, p.y, p.z, 8, 5, tone, { size: 0.15, life: 0.35, end }); });
          play('arcane', x);
          break;
        }
        case 'hunter':
          this.throwAt(spots[0], { color: tone, end, width: 0.13, size: 0.32, life: Math.max(0.05, Math.hypot(aim.x - x, aim.z - z) / 60), land: () => fx.burst(spots[0].x, spots[0].y, spots[0].z, 8, 6, tone, { size: 0.13, life: 0.3, end, gravity: 9 }) });
          fx.spray(x + Math.sin(yaw) * 1.5, y + 0.3, z + Math.cos(yaw) * 1.5, Math.sin(yaw), 0, Math.cos(yaw), 5, 9, 0.2, tone, { size: 0.1, life: 0.15 });
          play('bolt', x, 1.1);
          break;
        case 'assassin':
          fx.slash(x, y + 0.2, z, yaw - 1, 2, 1.7, tone, { width: 0.32, life: 0.16, tilt: even ? 0.8 : -0.8 });
          sparks(5);
          play('blade', x, 0.7);
          break;
        case 'monk':
          if (heavy) {
            fx.nova(x, z, 0.4, TRAITS.monk.radius + 0.6, 1.2, 0.35, tone, end, 0.5);
            fx.ring(x, z, 0.4, TRAITS.monk.radius + 1, 0.35, tone, 0.6);
            fx.shock(x, 1, z, 4.5, 0.35, 0.9);
            fx.puff(x, 0.2, z, 6, 2.4, 0.8);
            play('guard', x, 0.45);
          } else {
            fx.spray(x + Math.sin(yaw) * 0.9, y + 0.1, z + Math.cos(yaw) * 0.9, Math.sin(yaw), 0, Math.cos(yaw), 10, 12, 0.22, tone, { size: 0.18, life: 0.16, stretch: 0.08 });
            fx.ring(aim.x, aim.z, 0.1, 0.9, 0.18, tone, 0.35, spots[0].y);
          }
          sparks(5);
          play('axehit', x, 0.6);
          break;
        case 'artificer':
          this.throwAt(spots[0], { color: tone, end, width: 0.12, size: 0.3, life: 0.08, land: () => fx.burst(spots[0].x, spots[0].y, spots[0].z, 9, 7, COLORS.spark, { size: 0.13, life: 0.35, end, gravity: 14, bounce: true }) });
          fx.spray(x + Math.sin(yaw) * 1.5, y + 0.3, z + Math.cos(yaw) * 1.5, Math.sin(yaw), 0.1, Math.cos(yaw), 7, 8, 0.35, tone, { size: 0.15, life: 0.18 });
          for (const s of [-1, 1]) fx.puff(x - Math.sin(yaw) * 0.7 + Math.cos(yaw) * s * 0.5, 2.6, z - Math.cos(yaw) * 0.7 - Math.sin(yaw) * s * 0.5, 1, 0.3, 0.35, dust, 0.35);
          play('musket', x, 0.5);
          break;
      }
    });
  }

  /** The great blow. */
  ult(h: Hero, to: readonly Enemy[], game: Game, show: Show): void {
    const { fx, play } = show, [tone, end] = TONE[h.id], { x, z } = h, { ult } = h.def;
    const spots = to.map(middle), lasting = () => (this.hero === h ? h.act / (ult.time || 1) : 0);
    this.shining = 1;
    this.striking = 0;
    fx.flash(x, 4, z, tone, 80, 0.8, 20);
    fx.shake = Math.max(fx.shake, 0.4);
    const pose = (clip: string, time: number) => { this.play(clip, { once: true, fit: time }); this.striking = time; };
    switch (h.id) {
      case 'crusader':
        pose('Cheer', 0.9);
        fx.pillar(x, z, 1.4, 15, 1, holy, holyEnd, 0.28);
        fx.mark('holy', x, z, ult.reach, holy, { life: ult.time, left: lasting, end: holyEnd, lines: 0.8, body: 0.05, spin: 0.5, steady: true, grow: 0.3 });
        for (const [wait, r] of [[0, ult.reach + 1], [0.14, ult.reach]]) fx.later(wait, () => fx.nova(x, z, 0.5, r, 2.2, 0.6, holy, holyEnd, 0.35));
        for (const p of spots) fx.burst(p.x, p.y, p.z, 8, 6, holy, { size: 0.18, life: 0.5, end: holyEnd });
        for (const s of game.squads.all) if (s.state !== 'down') { fx.pillar(s.x, s.z, 0.4, 4, 0.6, holy, holyEnd, 0.4); fx.embers(s.x, 0.4, s.z, 8, 0.5, gold, holyEnd, { life: 1.2, up: 3.5 }); }
        fx.shock(x, 1, z, 11, 0.6, 1.2);
        play('guard', x, 1.2);
        break;
      case 'barbarian':
        fx.nova(x, z, 0.4, ult.reach, 1.8, 0.5, tone, end, 0.6);
        fx.shock(x, 1, z, 8, 0.5);
        play('roar', x, 0.8);
        break;
      case 'sorceress':
        pose('Spellcast_Raise', 0.8);
        fx.mark('hell', x, z, 3.4, fire, { life: ult.time, left: lasting, end: flameEnd, lines: 0.9, body: 0.05, soot: 0.5, spin: 1.6, steady: true, grow: 0.25 });
        fx.pillar(x, z, 1.2, 13, 0.9, fire, flameEnd, 0.6);
        play('skill', x);
        break;
      case 'amazon': {
        pose('Throw', 0.6);
        if (!spots.length) break;
        let from = this.hand(HERO_LOOKS.amazon);
        spots.forEach((p, i) => {
          const a = from;
          from = p;
          fx.later(0.2 + Math.max(0, i - 1) * 0.05, () => {
            for (let k = 0; k < (i ? 1 : 3); k++) fx.lightning(a, p, i ? 0.13 : 0.24, i ? 0.4 : 0.6, 0.12, k === 1 ? storm : tone);
            fx.burst(p.x, p.y, p.z, i ? 12 : 46, i ? 6 : 13, tone, { size: i ? 0.17 : 0.26, life: 0.5, end, gravity: 11, bounce: true });
            fx.flash(p.x, 2.6, p.z, tone, i ? 30 : 95, 0.4, i ? 8 : 18);
            if (i) return;
            fx.pillar(p.x, p.z, 0.9, 15, 0.6, tone, end, 0.4);
            fx.nova(p.x, p.z, 0.4, 4.5, 1.8, 0.45, tone, end, 0.6);
            fx.mark('cracks', p.x, p.z, 2.8, tone, { life: 1.6, last: 4, end, lines: 0.9, soot: 0.8, grow: 0.1 });
            fx.shock(p.x, 1.5, p.z, 9, 0.5, 1.3);
            fx.shake = 0.85;
            play('smite', p.x, 1.1);
          });
        });
        play('lightning', x, 1.3);
        break;
      }
      case 'druid':
        fx.puff(x, 1, z, 14, 2, 1.8, C(0.05, 0.09, 0.03), 0.7);
        fx.nova(x, z, 0.5, 5, 2.2, 0.6, tone, end, 0.7);
        fx.pillar(x, z, 1.4, 10, 0.7, tone, end, 0.6);
        fx.embers(x, 0.6, z, 50, 2, venom, venomEnd, { life: 2, up: 3 });
        fx.mark('cracks', x, z, 3.6, tone, { life: 1.6, last: 4, end, lines: 0.6, soot: 0.7, grow: 0.15 });
        fx.shock(x, 1.5, z, 10, 0.6, 1.2);
        play('roar', x, 1.1);
        break;
      case 'necromancer':
        pose('Spellcast_Summon', 0.9);
        fx.mark('arcane', x, z, ult.reach * 0.7, soul, { life: ult.time, left: lasting, end: soulEnd, lines: 0.55, body: 0.03, soot: 0.45, spin: 1, steady: true, grow: 0.5 });
        fx.nova(x, z, 0.5, ult.reach, 2.4, 0.9, tone, end, 0.5);
        for (let i = 0; i < 9; i++) fx.wisp(x + between(-3, 3), 0.8, z + between(-3, 3), tone, 1.6, 0.9);
        play('ghost', x, 1.5);
        break;
      case 'hunter':
        pose('2H_Ranged_Shooting', 0.8);
        fx.ring(x, z, 0.5, ult.reach, 0.6, tone, 0.4);
        spots.forEach((p, i) => {
          const boss = !!to[i].def.boss, a = (i / Math.max(1, spots.length)) * 6.283;
          fx.later(i * 0.025, () => this.throwAt(p, { color: tone, end, width: boss ? 0.34 : 0.17, size: boss ? 0.8 : 0.45, life: 0.34, arc: 3.4, land: () => {
            fx.burst(p.x, p.y, p.z, boss ? 40 : 14, boss ? 11 : 7, tone, { size: boss ? 0.26 : 0.18, life: 0.45, end, gravity: 11, bounce: true });
            fx.flash(p.x, 2.4, p.z, tone, boss ? 170 : 34, 0.35, boss ? 14 : 7);
            if (boss || i < 8) fx.ring(p.x, p.z, 0.2, boss ? 4 : 1.7, 0.3, tone, 0.5);
          } }, this.hand(HERO_LOOKS.hunter).add(new THREE.Vector3(Math.cos(a) * 0.7, 0.8, Math.sin(a) * 0.7))));
        });
        play('volley', x, 1.4);
        fx.later(0.35, () => play('marksman', x, 1.2));
        break;
      case 'assassin':
        fx.puff(x, 1, z, 14, 1.8, 1.6, C(0.012, 0.02, 0.04), 0.85);
        fx.nova(x, z, 0.4, 3.5, 1.6, 0.4, tone, end, 0.6);
        play('ghost', x, 1.2);
        break;
      case 'monk':
        pose('2H_Melee_Attack_Chop', 0.42);
        fx.later(0.16, () => {
          fx.mark('cracks', x, z, ult.reach * 0.85, tone, { life: 2.2, last: 6, end, lines: 1, soot: 0.7, grow: 0.12 });
          for (const [wait, r] of [[0, ult.reach + 1.5], [0.1, ult.reach], [0.22, ult.reach * 0.7]]) fx.later(wait, () => { fx.nova(x, z, 0.5, r, 2.2, 0.6, tone, end, 0.3); fx.shock(x, 1.2, z, r * 2, 0.55, 1.2); });
          fx.pillar(x, z, 1.2, 12, 0.7, tone, end, 0.3);
          fx.rubble(x, 0.3, z, 20, 11, 0.45, tone, 0.35);
          fx.puff(x, 0.3, z, 14, ult.reach * 1.4, 1.5);
          for (const p of spots) fx.burst(p.x, p.y, p.z, 8, 7, tone, { size: 0.17, life: 0.4, end });
          fx.shake = 0.95;
          play('siege', x, 1.1);
          play('guard', x, 0.9);
        });
        break;
      case 'artificer':
        pose('Cheer', 0.9);
        fx.nova(x, z, 0.5, ult.reach, 1.8, 0.7, tone, end, 0.6);
        fx.mark('arcane', x, z, 3, tone, { life: ult.time, left: lasting, end, lines: 0.7, body: 0.04, soot: 0.3, spin: -1.4, steady: true, grow: 0.25 });
        fx.puff(x, 2.6, z, 8, 1.2, 1, C(0.2, 0.19, 0.18), 0.5);
        for (const t of game.towers) if (Math.hypot(t.x - x, t.z - z) <= ult.reach) fx.later(Math.hypot(t.x - x, t.z - z) / 26, () => {
          fx.lightning(new THREE.Vector3(x, 2.6, z), new THREE.Vector3(t.x, 2.6, t.z), 0.12, 0.45, 0.1, tone);
          fx.ring(t.x, t.z, 0.6, 2.9, 0.5, tone, 0.7);
          fx.embers(t.x, 1, t.z, 22, 1.4, tone, end, { life: 1.4, up: 4.5, size: 0.13 });
          fx.flash(t.x, 3, t.z, tone, 60, 0.5, 9);
        });
        play('drum', x, 0.9);
        play('upgrade', x);
        break;
    }
  }

  /** One of the blows of a great one that goes on for a while. */
  ultHit(h: Hero, to: readonly Enemy[], { fx, play }: Show): void {
    const [tone, end] = TONE[h.id], { x, z } = h;
    this.shining = Math.max(this.shining, 0.5);
    if (h.id === 'barbarian') {
      const r = h.def.ult.reach;
      for (const [k, tilt] of [[0, 0.18], [0.14, -0.15]]) fx.later(k, () => fx.slash(h.x, 1.4, h.z, Math.random() * 6.283, 5.4, r, tone, { width: 1, life: 0.3, tilt }));
      fx.puff(x, 0.2, z, 4, 2.6, 0.9);
      for (const e of to) { const p = middle(e); fx.burst(p.x, p.y, p.z, 7, 7, tone, { size: 0.16, life: 0.35, end, gravity: 10 }); }
      play('axe', x, 1.4);
      if (to.length) play('axehit', x, 1.1);
    } else if (h.id === 'necromancer') {
      for (const e of to) {
        const a = Math.random() * 6.283;
        this.throwAt(middle(e), { color: tone, end, width: 0.34, size: 0.8, life: 0.38, arc: 1.6, land: () => fx.burst(e.x, 1.2, e.z, 9, 5, tone, { size: 0.18, life: 0.45, end, gravity: 2 }) }, new THREE.Vector3(x + Math.cos(a) * 1.6, 1.6, z + Math.sin(a) * 1.6));
      }
      if (to.length) play('ghost', x, 0.55);
    } else if (h.id === 'assassin') {
      const e = to[0];
      if (!e) return;
      const p = middle(e), a = Math.random() * 6.283;
      const from = this.away ?? { x: this.x, z: this.z };
      fx.spray(from.x, 1.3, from.z, e.x - from.x, 0.1, e.z - from.z, 16, Math.hypot(e.x - from.x, e.z - from.z) * 6 + 2, 0.08, tone, { size: 0.24, life: 0.2, end, stretch: 0.1, drag: 0 });
      this.away = { x: e.x + Math.cos(a) * 1.1, z: e.z + Math.sin(a) * 1.1, t: 0.24 };
      for (const tilt of [0.9, -0.7]) fx.slash(p.x, p.y + 0.2, p.z, Math.random() * 6.283, 3, 2.1, tone, { width: 0.45, life: 0.24, tilt });
      fx.burst(p.x, p.y, p.z, 16, 8, tone, { size: 0.18, life: 0.4, end, gravity: 9 });
      fx.puff(this.away.x, 0.8, this.away.z, 2, 0.6, 0.9, C(0.012, 0.02, 0.04), 0.7);
      this.striking = 0;
      play('blade', e.x, 1.3);
    }
  }

  /** A stone of fire is on its way down. */
  stone(x: number, z: number, t: number, { fx }: Show): void {
    fx.ring(x, z, 2.8, 0.5, t, fire, 0.5);
    this.throwAt(new THREE.Vector3(x, 0.4, z), { color: fire, end: flameEnd, width: 0.75, size: 1.9, life: t }, new THREE.Vector3(x - 5, 15, z - 4));
  }
  crash(x: number, z: number, { fx, play }: Show): void { fx.explosion(x, z, 2.4, true); fx.shake = Math.min(fx.shake, 0.55); play('explosion', x, 0.9); }

  finish(e: Enemy, { fx, play }: Show): void {
    const p = middle(e), [tone, end] = TONE.assassin;
    for (const tilt of [0.8, -0.8]) fx.slash(p.x, p.y + 0.2, p.z, 0.4, 2.6, 1.8, tone, { width: 0.4, life: 0.3, tilt });
    fx.burst(p.x, p.y, p.z, 14, 7, tone, { size: 0.16, life: 0.45, end });
    play('axehit', e.x, 0.9);
  }

  hurt(h: Hero, e: Enemy, { fx, play }: Show): void {
    this.flash = 1;
    const now = performance.now();
    if (now - this.hurtAt < 90) return;
    this.hurtAt = now;
    if (h.safe || h.def.guard > 0.2) fx.burst(this.x + h.dx * 0.5, 1.5, this.z + h.dz * 0.5, 6, 5, gold, { size: 0.13, life: 0.25, gravity: 8 });
    else fx.burst(this.x, 1.5, this.z, 5, 3.5, WOUND, { size: 0.13, life: 0.3, gravity: 11 });
    if (!e.def.boss) return;
    fx.shock(this.x, 0.8, this.z, 3.5, 0.35, 0.8);
    fx.shake = Math.max(fx.shake, 0.2);
    play('axehit', e.x, 1.4);
  }

  state(h: Hero, state: 'sent' | 'fallen' | 'risen' | 'grown' | 'spent', { fx, play }: Show): void {
    const [tone, end] = TONE[h.id], { x, z } = h;
    if (state === 'sent') {
      const p = h.goalAt;
      fx.ring(p.x, p.z, 0.4, 2.6, 0.5, tone, 0.7);
      play('march', x, 0.7);
    } else if (state === 'fallen') {
      this.away = null;
      this.fallen = 0;
      this.play('Death_A', { once: true, fit: 1 });
      fx.burst(x, 1.4, z, 26, 6, WOUND, { size: 0.18, life: 0.6, gravity: 11 });
      fx.nova(x, z, 0.3, 3.5, 1.4, 0.5, tone, end, 0.4);
      fx.puff(x, 0.2, z, 7, 1.6, 0.9);
      fx.shake = Math.max(fx.shake, 0.35);
      play('fallen', x, 1.6);
    } else if (state === 'risen') {
      this.fallen = -1;
      this.age = 0;
      [this.x, this.z] = [x, z];
      fx.pillar(x, z, 1.3, 14, 0.9, tone, end, 0.7);
      fx.mark('holy', x, z, 2.6, tone, { life: 1.8, end, lines: 0.7, body: 0.05, spin: 0.8, grow: 0.25 });
      fx.nova(x, z, 0.4, 3.4, 1.8, 0.5, tone, end, 0.5);
      fx.embers(x, 0.4, z, 40, 1.4, tone, end, { life: 1.6, up: 4.5 });
      play('guard', x, 0.8);
    } else if (state === 'grown') {
      this.shining = 1;
      fx.pillar(x, z, 0.9, 9, 0.8, holy, holyEnd, 0.6);
      fx.ring(x, z, 0.4, 3, 0.5, holy, 0.7);
      fx.embers(x, 0.4, z, 26, 0.9, gold, holyEnd, { life: 1.4, up: 4.5 });
      play('upgrade', x, 0.9);
    } else if (h.id === 'druid') { // the bear is gone, and there stands the man
      fx.puff(x, 1.2, z, 12, 1.8, 1.7, C(0.05, 0.09, 0.03), 0.7);
      fx.embers(x, 0.8, z, 24, 1.4, venom, venomEnd, { life: 1.4, up: 3 });
    } else if (h.id === 'assassin') {
      this.away = null;
      fx.puff(x, 1, z, 9, 1.4, 1.4, C(0.012, 0.02, 0.04), 0.8);
    }
  }

  // ---- every frame -------------------------------------------------------------
  /** at: where he would go while the player points there; otherwise the banner stands where he is on his way to */
  update(dt: number, now: number, game: Game, show: Show, at: Vec2 | null, on: boolean): void {
    const h = on ? game.hero : null, { fx } = show;
    this.fly(dt, fx);
    this.bars.begin();
    if (h !== this.hero) this.enter(h);
    for (const [id, m] of this.markers) if (id !== h?.id) m.removeFromParent();
    if (!h) { this.bars.end(); return; }
    if (h.state !== 'down' || !this.look) this.wear(h.bear ? 'bear' : h.id); // who falls as a bear lies there as one
    const rig = this.rig!, look = HERO_LOOKS[this.look!], [tone, end] = TONE[h.id];
    const over = game.phase === 'won' || game.phase === 'lost';
    this.age += dt;
    this.flash *= Math.exp(-10 * dt);
    this.lunge *= Math.exp(-8 * dt);
    this.shining *= Math.exp(-2.2 * dt);
    if (h.state === 'down' && this.fallen < 0) this.fallen = 9; // a saved game goes on
    if (h.state !== 'down' && this.fallen >= 0) { this.fallen = -1; this.age = 0; }

    const spot = at ?? (h.state === 'walk' || h.state === 'down' ? h.goalAt : null);
    const flag = this.markerOf(h.id);
    if (spot && !over) { if (flag.parent !== this.group) this.group.add(flag); flag.position.set(spot.x, 0.05, spot.z); flag.rotation.y = Math.sin(now * 0.8) * 0.12; } else flag.removeFromParent();

    const gone = this.fallen < 0 ? 0 : Math.min(1, Math.max(0, (this.fallen - LIES) / FADES));
    this.circle.visible = this.fallen < 0;
    const guard = h.id === 'crusader' && h.act > 0;
    this.glare.value += ((guard ? 0.9 : 0) - this.glare.value) * (1 - Math.exp(-7 * dt));
    this.bubble.visible = this.glare.value > 0.02;
    this.bubble.position.set(this.x, 1.6, this.z);
    this.bubble.rotation.y = now * 0.4;
    if (this.fallen >= 0) {
      this.fallen += dt;
      rig.root.visible = gone < 1;
      if (gone > 0 && gone < 1 && Math.random() < dt * 40) fx.glow.spawn({ x: this.x + between(-1, 1), y: 0.3, z: this.z + between(-1, 1), vy: between(1.4, 2.8), life: 1.1, size: 0.18, endSize: 0.03, color: tone, endColor: end });
      // a light waits where he will rise, and grows brighter
      if (h.state === 'down' && !over && dt > 0 && Math.random() < dt * (3 + 16 * Math.max(0, 1 - h.t / 6))) { const p = h.goalAt; fx.embers(p.x, 0.1, p.z, 1, 1.1, tone, end, { life: 1.5, up: 2.6 }); }
      rig.doom.set(tone.r, tone.g, tone.b, 0);
      rig.fx.set(this.flash * 0.6, 0, 0, gone ? Math.max(0.002, gone) : 0);
      rig.mixer.update(dt);
      this.bars.end();
      return;
    }

    const k = 1 - Math.exp(-(this.away ? 38 : 20) * dt);
    if (this.away && (this.away.t -= dt) <= 0) this.away = null;
    const [tx, tz] = this.away ? [this.away.x, this.away.z] : [h.x, h.z];
    // before the first wave the rules put him there at once: here one sees him walk
    const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz);
    const stroll = !this.away && d > 0.3 && game.phase === 'ready';
    const share = stroll ? Math.min(1, (HERO.speed * 1.15 * dt) / d) : k;
    this.x += dx * share;
    this.z += dz * share;
    const whirl = h.id === 'barbarian' && h.act > 0 && !over;
    this.spin = whirl ? this.spin + 17 * dt : 0;
    const turn = (stroll ? Math.atan2(dx, dz) : Math.atan2(h.dx, h.dz)) - this.yaw;
    this.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-12 * dt));
    this.striking -= dt;
    const walking = h.state === 'walk' || stroll;
    if (over && this.striking <= 0) this.play(game.phase === 'won' ? 'Cheer' : look.idle, {});
    else if (whirl) this.play('Idle_Combat', {});
    else if (walking && !(h.id === 'crusader' && this.striking > 0)) { this.striking = 0; this.play(look.walk, { speed: HERO.speed / (this.factory.stride.get(look.walk)! * (rig.pace ?? look.scale * (0.2 + 0.8 * (look.legs ?? 1)))) }); }
    else if (h.id === 'sorceress' && h.act > 0 && this.striking <= 0) this.play('Spellcasting', {});
    else if (this.striking <= 0) this.play(h.calm < 2 ? look.ready : look.idle, {});
    rig.mixer.update(dt);
    rig.head.scale.setScalar(rig.headScale);
    const push = this.lunge * look.lunge, out = Math.min(1, this.age / 0.45);
    rig.root.visible = true;
    rig.root.position.set(this.x + Math.sin(this.yaw) * push - h.dx * this.flash * 0.1, 0, this.z + Math.cos(this.yaw) * push - h.dz * this.flash * 0.1);
    rig.root.rotation.y = this.yaw + (look.yaw ?? 0) + this.spin;
    rig.doom.set(tone.r, tone.g, tone.b, 0);
    rig.fx.set(Math.min(0.7, this.flash * 0.45 + this.shining * 0.35), 0, 0, out < 1 ? 1 - out : 0);
    this.circle.position.set(this.x, 0.1, this.z);
    this.circle.rotation.y = now * 0.35;
    this.circle.scale.setScalar((h.bear ? 1.5 : 1) * (1 + 0.06 * Math.sin(now * 3)) + this.shining * 0.25);
    if (h.hp < h.maxHp - 0.5) this.bars.add(this.x, look.height + 0.3, this.z, 1.7, h.hp / h.maxHp, 0);
    this.bars.end();
    if (dt > 0 && !over) this.air(h, look, dt, fx, tone, end);
  }

  /** What is always around him, or as long as his great blow lasts. */
  private air(h: Hero, look: HeroLook, dt: number, fx: Fx, tone: THREE.Color, end: THREE.Color): void {
    const { x, z } = this, up = look.height, on = h.act > 0;
    const some = (rate: number): boolean => Math.random() < dt * rate * fx.density;
    const mote = (r: number, y0: number, y1: number, o: object = {}) => { const a = Math.random() * 6.283; fx.glow.spawn({ x: x + Math.cos(a) * r, y: between(y0, y1), z: z + Math.sin(a) * r, vy: between(0.6, 1.8), life: between(0.6, 1.1), size: 0.15, endSize: 0.03, color: tone, endColor: end, fadeIn: 0.1, ...o }); };
    // ready to strike: his light rises around him
    if (h.wait <= 0 && !on && some(9)) mote(0.9, 0.1, 0.6);
    if (h.calm > 4 && h.hp < h.maxHp && some(7)) mote(0.7, 0.2, 0.6, { color: holy, endColor: holyEnd });
    if (h.id === 'artificer' && some(2.2)) fx.puff(x - Math.sin(this.yaw) * 0.7, up + 0.1, z - Math.cos(this.yaw) * 0.7, 1, 0.25, 0.35, dust, 0.3);
    if (h.id === 'sorceress' && some(9)) fx.glow.spawn({ x: x + Math.cos(this.yaw) * -0.6, y: up * 0.95, z: z + Math.sin(this.yaw) * 0.6, vy: 1.6, life: 0.5, size: 0.35, endSize: 0.08, color: flame, endColor: flameEnd, billow: true, alpha: 0.6 });
    if (!on) return;
    if (some(34)) mote(h.id === 'necromancer' ? 3 : 1.2, 0.1, up * 0.8, { size: 0.2 });
    if (h.id === 'necromancer' && some(7)) fx.wisp(x + between(-3.5, 3.5), 0.6, z + between(-3.5, 3.5), tone, 1.2, 0.8);
    if (h.id === 'artificer') for (const t of this.near) if (some(4)) fx.glow.spawn({ x: t.x + between(-1, 1), y: between(0.6, 3.4), z: t.z + between(-1, 1), vy: 2.4, life: 0.7, size: 0.17, endSize: 0.03, color: tone, endColor: end });
    if (h.id === 'barbarian') for (const s of [0, Math.PI]) { const a = -(this.yaw + this.spin) + s; fx.trail(-499000 - (s ? 1 : 0), x + Math.cos(a) * 2.4, 1.5, z + Math.sin(a) * 2.4, tone, 0.5, 0.22, 0.8); }
    fx.flash(x, 2.4, z, tone, 24, 0.12, 9, 2e6);
  }
  private near: readonly Vec2[] = [];
  /** the towers that he drives just now */
  serve(towers: readonly Vec2[]): void { this.near = towers; }

  private fly(dt: number, fx: Fx): void {
    const p = new THREE.Vector3();
    this.flights = this.flights.filter((f) => {
      f.t += dt;
      const k = Math.min(1, f.t / f.life);
      p.lerpVectors(f.from, f.to, k);
      p.y += Math.sin(k * Math.PI) * f.arc;
      fx.trail(f.key, p.x, p.y, p.z, f.color, f.width, 0.16 + f.size * 0.1);
      if (f.size && dt > 0) fx.glow.spawn({ x: p.x, y: p.y, z: p.z, life: 0.12 + f.size * 0.1, size: f.size, endSize: f.size * 0.3, color: f.color, endColor: f.end, alpha: 0.7, billow: f.size > 0.7 });
      if (k < 1) return true;
      f.land?.();
      return false;
    });
  }

  clear(): void { this.flights = []; this.shown = null; this.enter(null); }

  /** On the title: the chosen one stands there, moves, and shows a blow now and then. */
  exhibit(dt: number, now: number, id: HeroId | null, at: { x: number; z: number; yaw: number }, { fx }: Show): void {
    if (this.hero) return;
    if (!id) { if (this.rig) this.enter(null); this.shown = null; return; }
    const look = HERO_LOOKS[id], [tone, end] = TONE[id], fresh = this.shown !== id;
    this.wear(id);
    const rig = this.rig!;
    if (rig.root.parent !== this.group) this.group.add(rig.root);
    if (fresh) {
      void this.prepare(id);
      if (this.shown) { // not when the title opens
        fx.pillar(at.x, at.z, 1, 8, 0.7, tone, end, 0.45);
        fx.embers(at.x, 0.3, at.z, 26, 1.1, tone, end, { life: 1.3, up: 4 });
        this.shining = 1;
      }
      Object.assign(this, { shown: id, age: 0, turned: 0, blows: 0, showIn: 0.7 });
      this.circleMat.color.set(HERO_COLOR[id]);
    }
    this.age += dt;
    this.turned += dt;
    this.striking -= dt;
    this.showIn -= dt;
    this.shining *= Math.exp(-2.2 * dt);
    [this.x, this.z, this.yaw] = [at.x, at.z, at.yaw + Math.sin(this.turned * 0.55) * 0.55];
    if (this.showIn <= 0) {
      const time = Math.max(0.7, look.blow * 1.5);
      this.play(look.strike[this.blows++ % look.strike.length], { once: true, fit: time });
      this.striking = time;
      this.showIn = 5.5;
    } else if (this.striking <= 0) this.play(this.showIn > 3.2 ? look.ready : look.idle, {});
    rig.mixer.update(dt);
    rig.head.scale.setScalar(rig.headScale);
    const out = Math.min(1, this.age / 0.4);
    rig.root.visible = this.circle.visible = true;
    rig.root.position.set(this.x, 0, this.z);
    rig.root.rotation.y = this.yaw + (look.yaw ?? 0);
    rig.doom.set(tone.r, tone.g, tone.b, 0);
    rig.fx.set(this.shining * 0.3, 0, 0, out < 1 ? 1 - out : 0);
    this.circle.position.set(this.x, 0.1, this.z);
    this.circle.rotation.y = now * 0.35;
    this.circle.scale.setScalar(1 + this.shining * 0.25);
    if (Math.random() < dt * 7 * fx.density) { const a = Math.random() * 6.283; fx.glow.spawn({ x: this.x + Math.cos(a), y: between(0.1, 0.6), z: this.z + Math.sin(a), vy: between(0.6, 1.8), life: between(0.8, 1.4), size: 0.13, endSize: 0.03, color: tone, endColor: end, fadeIn: 0.1 }); }
    // a light of his own from the front, so that his face can be seen
    fx.flash(this.x + Math.sin(at.yaw + 0.5) * 3.4, 3.6, this.z + Math.cos(at.yaw + 0.5) * 3.4, WARM, 17, 0.12, 11, 2e6);
  }
  private shown: HeroId | null = null;
  private turned = 0;
  private showIn = 0;

  private enter(h: Hero | null): void {
    this.hero = h;
    if (h) { void this.prepare(h.id); if (h.id === 'druid') void this.prepare('bear'); }
    if (this.rig) this.group.remove(this.rig.root);
    Object.assign(this, { rig: null, look: null, clip: '', fallen: -1, age: 9, striking: 0, blows: 0, flash: 0, lunge: 0, shining: 0, away: null, near: [] });
    this.circle.visible = this.bubble.visible = false;
    this.glare.value = 0;
    if (!h) { for (const m of this.markers.values()) m.removeFromParent(); return; }
    [this.x, this.z, this.yaw] = [h.x, h.z, Math.atan2(h.dx, h.dz)];
    this.circleMat.color.set(HERO_COLOR[h.id]);
  }
  /** The druid becomes a bear, and the bear a druid. */
  private wear(id: HeroLookId): void {
    if (this.look === id && (this.rig === this.rigOf(id) || this.striking > 0 || this.fallen >= 0)) return; // the figure that has just arrived waits for the end of a blow, and until he rises
    if (this.rig) this.group.remove(this.rig.root);
    this.look = id;
    this.rig = this.rigOf(id);
    this.rig.mixer.stopAllAction();
    this.rig.root.visible = true;
    this.group.add(this.rig.root);
    this.clip = '';
    this.striking = 0;
  }

  private play(clip: string, o: { once?: boolean; fit?: number; speed?: number }): void {
    const { rig } = this;
    if (!rig) return;
    const next = this.factory.action(rig, clip);
    if (this.clip !== clip || o.once) {
      const before = this.clip && this.clip !== clip ? this.factory.action(rig, this.clip) : null;
      next.reset();
      next.setLoop(o.once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
      next.clampWhenFinished = !!o.once;
      if (before) { next.fadeIn(0.1); before.fadeOut(0.1); } else next.setEffectiveWeight(1);
      next.play();
      this.clip = clip;
    }
    next.timeScale = o.fit ? next.getClip().duration / o.fit : o.speed ?? 1;
  }
}

/** Under his feet: a ring with four points, so that one finds him in any crowd. */
function circle(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const n = 48;
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; const r = 1.18 + (i % 12 === 0 ? 0.3 : 0); if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(r, 0); }
  const hole = new THREE.Path();
  hole.absarc(0, 0, 1.04, 0, Math.PI * 2, true);
  s.holes.push(hole);
  return new THREE.ShapeGeometry(s, 40).rotateX(-Math.PI / 2);
}
