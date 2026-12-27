import * as THREE from 'three/webgpu';
import { attribute, cameraProjectionMatrix, float, mix, modelViewMatrix, positionGeometry, smoothstep, step, uv, vec3, vec4 } from 'three/tsl';
import { ENEMIES, FEATS, type BossId, type EnemyId } from '../sim/config';
import type { Enemy, Game, Tower } from '../sim/game';
import type { CharacterFactory, Rig } from './characters';
import { fateOf, outburst, perish, wayOf, type Fate } from './deaths';
import { Figures } from './figures';
import { COLORS, type Fx } from './fx';
import { ENEMY_LOOKS } from './looks/enemies';
import { FOES } from './looks/foes';
import { BREAK, LORDS, presence, tread, type Lord, type Tread } from './lords';
import type { Particles } from './particles';

interface View {
  enemy: Enemy; rig: Rig; x: number; z: number; yaw: number; clip: string; dying: number; casting: boolean; /** seconds for which he goes on with what he is doing */ held: number; flash: number; ice: number; burn: number; poison: number; bob: number;
  /** how far a blow has thrown it off its feet (radians), sideways and backwards, and how fast it is swinging */
  reelX: number; reelZ: number; reelVX: number; reelVZ: number;
  fate: Fate; /** the way of the last blow */ dx: number; dz: number;
  /** only the five lords */
  lord: Lord | null; tread: Tread | null;
}

/** milliseconds until a figure that does not arrive is replaced by the one of the kit */
const PATIENCE = 20000;
const FROST = new THREE.Color(0.5, 1.4, 2.2);
const FIRE = new THREE.Color(4.5, 1.5, 0.25);
const EMBER = new THREE.Color(2.2, 0.7, 0.1);
const FIRE_END = new THREE.Color(1.2, 0.08, 0.01);
/** colours of the sparks they leave behind */
const AURA = new Map(Object.entries(ENEMY_LOOKS).map(([id, l]) => [id, new THREE.Color(...(l.aura?.color ?? [0, 0, 0]))]));
const VENOM = new THREE.Color(0.5, 2.2, 0.12);

export class EnemyViews {
  readonly group = new THREE.Group();
  readonly bars = new Bars(96);
  private readonly views = new Map<number, View>();
  private readonly pool = new Map<EnemyId, Rig[]>();

  constructor(private readonly factory: CharacterFactory, private readonly fx: Fx) { this.figures = new Figures(factory); this.group.add(this.bars.mesh); }

  get count(): number { return this.views.size; }

  private readonly figures: Figures;
  private readonly models = new Map<EnemyId, Parameters<Figures['copy']>[0]>();
  /** Loads the bodies of these kinds. Whoever cannot be loaded is played by the figure of the kit. */
  async fetch(ids: Iterable<EnemyId>): Promise<void> {
    await Promise.all([...ids].map(async (id) => {
      const look = FOES[id];
      if (!look || this.models.has(id)) return;
      try {
        const m = await Promise.race([this.figures.model(look, ENEMY_LOOKS[id]), new Promise<never>((_, no) => setTimeout(() => no(new Error(`${id} takes too long`)), PATIENCE))]);
        for (const c of this.clips(id)) m.clipOf(c); // learnt now and not in the middle of a fight
        this.models.set(id, m);
        this.pool.delete(id);
      } catch (e) { console.error(e); }
    }));
  }
  private clips(id: EnemyId): string[] {
    const boss = id.startsWith('boss');
    const always = [ENEMY_LOOKS[id].walk, 'Idle_Combat', '1H_Melee_Attack_Chop'];
    if (boss) return [...always, 'Taunt_Longer', 'Taunt', 'Death_A', 'Hit_B', ...{ slash: ['2H_Melee_Attack_Chop'], mire: ['Spellcast_Raise'], split: [], charge: ['Running_B'], throne: ['Spellcasting'] }[ENEMIES[id].boss!.feat]];
    return [...always, ...(id.startsWith('wraith') ? ['Death_B'] : ['Spawn_Ground_Skeletons', 'Death_C_Skeletons']), 'Death_C_Skeletons_Resurrect', 'Spellcast_Summon'];
  }
  private make(id: EnemyId): Rig {
    const m = this.models.get(id);
    return m ? this.figures.copy(m) : this.factory.create(ENEMY_LOOKS[id]);
  }

  /** Creates rigs ahead of time so that the first wave does not stutter while shaders compile. */
  prewarm(counts: ReadonlyMap<EnemyId, number>): void {
    for (const [id, n] of counts) {
      const list = this.pool.get(id) ?? [];
      while (list.length < n) list.push(this.make(id));
      this.pool.set(id, list);
    }
  }

  /** Pooled models of these kinds, for drawing once before the game starts. */
  samples(ids: Iterable<EnemyId>): THREE.Object3D[] { return [...ids].flatMap((id) => this.pool.get(id) ?? []).map((r) => r.root); }

  spawn(enemy: Enemy, revived: boolean): void {
    if (enemy.def.id === 'totem') return; // see render/feats.ts
    const look = ENEMY_LOOKS[enemy.def.id];
    const rig = this.pool.get(enemy.def.id)?.pop() ?? this.make(enemy.def.id);
    rig.fx.set(0, 0, 0, 0);
    const lord = enemy.def.boss ? LORDS[enemy.def.id as BossId] : null;
    if (lord) rig.doom.set(lord.hot.r, lord.hot.g, lord.hot.b, 0);
    else rig.doom.set(6, 1.6, 0.25, 0);
    rig.root.scale.setScalar(1);
    rig.root.visible = true;
    rig.mixer.stopAllAction();
    if (rig.parts.shield) rig.parts.shield.visible = enemy.shield > 0;
    const v: View = { enemy, rig, x: enemy.x, z: enemy.z, yaw: Math.atan2(enemy.dx, enemy.dz), clip: '', dying: -1, casting: false, held: 0, flash: 0, ice: 0, burn: 0, poison: 0, bob: Math.random() * 6, reelX: 0, reelZ: 0, reelVX: 0, reelVZ: 0, fate: 'fall', dx: 0, dz: 0, lord, tread: lord && tread(rig) };
    this.views.set(enemy.id, v);
    this.group.add(rig.root);
    if (enemy.emerge <= 0) { this.place(v, 0); return; } // already on the road: a saved game goes on
    const rise = revived ? 'Death_C_Skeletons_Resurrect' : enemy.def.kind === 'wraith' ? look.walk : enemy.def.kind === 'boss' ? 'Taunt_Longer' : 'Spawn_Ground_Skeletons';
    // the ghost simply walks out of thin air, so its clip has to loop from the start
    this.play(v, rise, enemy.def.kind === 'wraith' ? { fade: 0 } : { once: true, fit: enemy.emergeTotal + 0.15, fade: 0 });
    this.place(v, 0);
  }

  private play(v: View, clip: string, o: { once?: boolean; fit?: number; speed?: number; fade?: number } = {}): void {
    const next = this.factory.action(v.rig, clip);
    if (v.clip !== clip || o.once) {
      const prev = v.clip && v.clip !== clip ? this.factory.action(v.rig, v.clip) : null;
      next.reset();
      next.setLoop(o.once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
      next.clampWhenFinished = !!o.once;
      const fade = o.fade ?? 0.18;
      if (prev && fade > 0) { next.fadeIn(fade); prev.fadeOut(fade); } else { prev?.stop(); next.setEffectiveWeight(1); }
      next.play();
      v.clip = clip;
    }
    next.timeScale = o.fit ? next.getClip().duration / o.fit : o.speed ?? 1;
  }

  /** share: part of its life that the blow took away. */
  hit(enemy: Enemy, strength: number, share: number): void {
    const v = this.views.get(enemy.id);
    if (!v) return;
    v.flash = Math.max(v.flash, strength);
    const kick = Math.min(1, share * 3) * (enemy.def.kind === 'boss' ? 2.5 : 9);
    if (kick < 0.5) return;
    v.reelVX -= kick;
    v.reelVZ += kick * (Math.random() - 0.5) * 1.4;
  }
  shieldBreak(enemy: Enemy): void { const v = this.views.get(enemy.id); if (v?.rig.parts.shield) v.rig.parts.shield.visible = false; }

  cast(enemy: Enemy, time: number): void {
    const v = this.views.get(enemy.id);
    if (!v) return;
    v.casting = true;
    this.play(v, enemy.def.kind === 'boss' ? 'Taunt' : 'Spellcast_Summon', { once: true, fit: time });
  }

  /** A lord does something that belongs to his great blow. */
  pose(enemy: Enemy, clip: string, time: number, o: { speed?: number; fit?: number } = {}): void {
    const v = this.views.get(enemy.id);
    if (!v) return;
    v.held = time;
    v.casting = false;
    this.play(v, clip, { once: true, fade: 0.12, ...(o.speed ? { speed: o.speed } : { fit: o.fit ?? time }) });
  }

  /** by: the tower that did it, or null for the sacred fire; from: where the blow came from. */
  die(enemy: Enemy, leaked: boolean, by: Tower | null = null, from = by): void {
    const v = this.views.get(enemy.id);
    if (!v) return;
    v.dying = 0;
    const boss = enemy.def.kind === 'boss';
    const [dx, dz] = from ? [v.x - from.x, v.z - from.z] : [-enemy.dx, -enemy.dz];
    const far = Math.hypot(dx, dz) || 1;
    [v.dx, v.dz] = [dx / far, dz / far];
    if (leaked) { v.dx = v.dz = 0; v.fate = 'fall'; v.dying = 1.2; return; }
    v.fate = boss ? 'fall' : fateOf(enemy, by);
    const look = ENEMY_LOOKS[enemy.def.id];
    const { edge, clip } = wayOf(v.fate);
    if (!v.lord) v.rig.doom.set(edge.r, edge.g, edge.b, 0);
    if (!boss) outburst(this.fx, v.fate, v.x, v.z, v.dx, v.dz, look.height, !!look.look.ghost, this.armor(enemy.def.id));
    if (clip === 'fall' || boss) this.play(v, enemy.def.kind === 'boss' ? 'Death_A' : enemy.def.kind === 'wraith' ? 'Death_B' : 'Death_C_Skeletons', { once: true, speed: enemy.def.kind === 'boss' ? 0.55 : 1.35, fade: 0.08 });
  }

  /** what splinters off: the colour that tells this kind from the others */
  private armor(id: EnemyId): THREE.Color {
    let c = this.armors.get(id);
    if (!c) this.armors.set(id, (c = new THREE.Color(ENEMY_LOOKS[id].look.rim).multiplyScalar(0.55)));
    return c;
  }
  private readonly armors = new Map<EnemyId, THREE.Color>();

  clear(): void { for (const id of [...this.views.keys()]) this.release(id); }

  private release(id: number): void {
    const v = this.views.get(id)!;
    this.views.delete(id);
    this.group.remove(v.rig.root);
    if (this.models.has(v.enemy.def.id) && !v.rig.clipOf) return; // his better body has come meanwhile
    const list = this.pool.get(v.enemy.def.id) ?? [];
    list.push(v.rig);
    this.pool.set(v.enemy.def.id, list);
  }

  position(id: number): THREE.Vector3 | null {
    const v = this.views.get(id);
    return v ? new THREE.Vector3(v.x, ENEMY_LOOKS[v.enemy.def.id].height * 0.55, v.z) : null;
  }

  private place(v: View, dt: number): void {
    const e = v.enemy;
    const k = 1 - Math.exp(-22 * dt);
    v.x += (e.x - v.x) * k;
    v.z += (e.z - v.z) * k;
    const yaw = Math.atan2(e.dx, e.dz);
    const turn = Math.atan2(Math.sin(yaw - v.yaw), Math.cos(yaw - v.yaw));
    v.yaw += turn * (1 - Math.exp(-9 * dt));
    v.rig.root.position.set(v.x, 0, v.z);
    v.rig.root.rotation.y = v.yaw;
  }

  update(dt: number, now: number, game: Game, glow: Particles, smoke: Particles): void {
    this.bars.begin();
    const over = game.phase === 'won' || game.phase === 'lost';
    for (const [id, v] of [...this.views]) {
      const { enemy: e, rig } = v;
      const kind = e.def.kind;
      const look = ENEMY_LOOKS[e.def.id];
      const ease = 1 - Math.exp(-10 * dt);
      v.flash *= Math.exp(-11 * dt);
      v.ice += ((e.freezeT > 0 ? 1 : e.slowT > 0 && e.def.slowEffect > 0 ? 0.38 : 0) - v.ice) * ease;
      v.burn += ((e.burnT > 0 ? 1 : 0) - v.burn) * ease;
      v.poison += ((e.poison.length ? 0.55 + 0.45 * Math.min(1, e.poison.length / 4) : 0) - v.poison) * ease;
      const tinge = v.burn > 0.3 ? v.burn : -v.poison;
      if (v.dying >= 0) {
        if (dt === 0) continue; // paused: lightning must not go on shaking the body
        v.dying += dt;
        const boss = kind === 'boss';
        const way = wayOf(v.fate);
        const [hold, last] = boss ? [2.6, 4.8] : [way.from, way.last];
        const d = v.dying >= last ? 1 : Math.min(0.99, Math.max(0, (v.dying - hold) / (last - hold)));
        rig.fx.set(v.fate === 'shock' ? (Math.random() < 0.4 ? 0.5 : 0) : v.flash, v.fate === 'freeze' ? 1 : v.ice, v.fate === 'melt' ? -1 : v.fate === 'burn' ? 1 : tinge, d);
        rig.doom.w = boss ? Math.min(0.95, v.dying / 1.8) : way.char * Math.min(1, v.dying / 0.3);
        if (way.clip === 'fall' || boss) rig.mixer.update(dt);
        if (!boss) perish(this.fx, v.fate, rig, v.dying, dt, v, v.dx, v.dz, look.height);
        rig.head.scale.setScalar(rig.headScale);
        if (d > 0 && d < 1 && (boss || v.fate === 'fall') && Math.random() < dt * (boss ? 160 : 26)) {
          const r = boss ? 2 : 0.8;
          glow.spawn({ x: v.x + (Math.random() - 0.5) * r * 2, y: 0.2 + Math.random() * r, z: v.z + (Math.random() - 0.5) * r * 2, vy: 1 + Math.random() * 1.6, life: 0.9, size: 0.16, endSize: 0.02, color: kind === 'wraith' ? AURA.get(e.def.id)! : v.lord ? v.lord.hot : FIRE, drag: 0.6 });
        }
        if (d >= 1) this.release(id);
        continue;
      }
      this.place(v, dt);
      const rising = e.emerge > 0 && !over;
      if (v.casting && (over || e.castT <= 0)) v.casting = false;
      v.held = over ? 0 : Math.max(0, v.held - dt);
      if (!rising && !v.casting && !v.held) {
        const clip = look.walk;
        const size = rig.pace ?? look.scale; // whoever has legs of his own takes steps of their length
        const natural = this.factory.stride.get(clip)! * (rig.pace ?? look.scale * (look.wide ?? 1) * (0.2 + 0.8 * (look.legs ?? 1)));
        if (over) this.play(v, 'Idle_Combat', { fade: 0.3 });
        else if (game.feats.charging(e)) this.play(v, 'Running_B', { speed: FEATS.charge.speed / (this.factory.stride.get('Running_B')! * size), fade: 0.12 });
        else if (e.feat?.id === 'throne') this.play(v, 'Spellcasting', { speed: 0.8, fade: 0.25 });
        else if ((game.squads.stops(e) || !!game.hero?.stops(e) || game.walls.role(e) === 'strikes') || game.guards.some((g) => e.dist >= (g.held.get(e) ?? Infinity) - 0.02)) this.play(v, '1H_Melee_Attack_Chop', { speed: 0.8 + (e.id % 5) * 0.06, fade: 0.2 }); // hews at whoever bars the way
        else if (game.walls.role(e)) this.play(v, 'Idle_Combat', { fade: 0.25 }); // waits behind those who strike the barricade
        else this.play(v, clip, { speed: e.speed * (1 - (e.slowT > 0 ? e.slow * e.def.slowEffect : 0)) / natural, fade: 0.2 });
      }
      const halted = e.freezeT > 0 || e.stunT > 0;
      rig.mixer.update(halted && !v.held ? 0 : dt); // whoever reels is stunned, but not stiff
      if (!halted) for (const s of look.spin ?? []) if (rig.parts[s.part]) rig.parts[s.part].rotation[s.axis] += s.speed * dt;
      rig.head.scale.setScalar(rig.headScale);
      // a blow throws it back; it swings upright again
      for (let left = dt; left > 0; left -= 1 / 60) { // in small steps: with a long one (3x speed, few frames) it would swing ever wider
        const h = Math.min(left, 1 / 60);
        v.reelVX += (-v.reelX * 190 - v.reelVX * 15) * h;
        v.reelVZ += (-v.reelZ * 190 - v.reelVZ * 15) * h;
        v.reelX = Math.max(-0.6, v.reelX + v.reelVX * h);
        v.reelZ += v.reelVZ * h;
      }
      rig.model.rotation.set(v.reelX, 0, v.reelZ);
      if (kind === 'wraith') {
        rig.model.position.y = 0.45 + 0.16 * Math.sin(now * 2.4 + v.bob);
        rig.model.rotation.x += 0.16;
      }
      rig.fx.set(v.flash, v.ice, tinge, rising && kind === 'wraith' ? Math.max(0.002, e.emerge / e.emergeTotal) : rising && v.lord ? Math.min(1, Math.max(0.002, 1 - (e.emergeTotal - e.emerge - BREAK) / 0.7)) : 0);
      if (v.lord && !rising) presence(this.fx, v.lord, v.tread!, e.id, v.x, v.z, e.dx, e.dz, look.height, 1 - e.hp / e.maxHp, halted ? 0 : dt);
      if (rising && kind !== 'wraith' && !v.lord && Math.random() < dt * 22) {
        const r = 0.6;
        smoke.spawn({ x: v.x + (Math.random() - 0.5) * r * 2, y: 0.15, z: v.z + (Math.random() - 0.5) * r * 2, vx: (Math.random() - 0.5) * 1.2, vy: 0.7, vz: (Math.random() - 0.5) * 1.2, life: 1, size: 0.6 * r + 0.2, endSize: 1.6 * r, color: DUST, alpha: 0.35, drag: 1.4 });
      }
      if (v.burn > 0.3 && Math.random() < dt * 14) glow.spawn({ x: v.x + (Math.random() - 0.5) * 0.7, y: 0.5 + Math.random() * look.height * 0.6, z: v.z + (Math.random() - 0.5) * 0.7, vy: 1.7, life: 0.45, size: 0.42, endSize: 0.05, color: EMBER, endColor: FIRE_END, alpha: 0.5 });
      if (v.ice > 0.2 && Math.random() < dt * 9) glow.spawn({ x: v.x + (Math.random() - 0.5) * 0.9, y: 0.3 + Math.random() * look.height * 0.7, z: v.z + (Math.random() - 0.5) * 0.9, vy: -0.4, life: 0.8, size: 0.1, endSize: 0.02, color: FROST });
      if (v.poison > 0.2 && Math.random() < dt * (3 + 9 * v.poison)) glow.spawn({ x: v.x + (Math.random() - 0.5) * 0.8, y: 0.5 + Math.random() * look.height * 0.7, z: v.z + (Math.random() - 0.5) * 0.8, vy: 0.7, life: 0.9, size: 0.13, endSize: 0.22, color: VENOM, alpha: 0.5, fadeIn: 0.1 });
      if (e.brittleT > 0 && Math.random() < dt * 10) glow.spawn({ x: v.x + (Math.random() - 0.5) * 0.9, y: 0.6 + Math.random() * look.height * 0.7, z: v.z + (Math.random() - 0.5) * 0.9, vx: (Math.random() - 0.5) * 1.6, vy: 0.6, vz: (Math.random() - 0.5) * 1.6, life: 0.35, size: 0.22, endSize: 0.02, color: FROST }); // splinters of ice jump off
      if (e.bountyT > 0 && Math.random() < dt * 7) glow.spawn({ x: v.x + (Math.random() - 0.5) * 0.7, y: look.height * 0.9, z: v.z + (Math.random() - 0.5) * 0.7, vy: 0.9, life: 0.7, size: 0.17, endSize: 0.03, color: COLORS.gold, fadeIn: 0.1 });
      if (look.aura && Math.random() < dt * look.aura.rate) {
        const { size } = look.aura;
        const color = AURA.get(e.def.id)!;
        if (kind === 'boss') glow.spawn({ x: v.x + (Math.random() - 0.5) * 2, y: Math.random() * 4.2, z: v.z + (Math.random() - 0.5) * 2, vx: -e.dx * 0.7, vy: 1.1 + Math.random(), vz: -e.dz * 0.7, life: 1.3, size, endSize: 0.03, color, drag: 0.4 });
        else glow.spawn({ x: v.x - e.dx * 0.4 + (Math.random() - 0.5) * 0.6, y: 0.3 + Math.random() * 1.2, z: v.z - e.dz * 0.4 + (Math.random() - 0.5) * 0.6, vy: 0.35, life: 0.9, size, endSize: 0.1, color, alpha: 0.14, fadeIn: 0.2 });
      }
      if (!rising && (e.hp < e.maxHp || e.shield < e.maxShield) && kind !== 'boss') this.bars.add(v.x, look.height + 0.35 + (kind === 'wraith' ? 0.3 : 0), v.z, 1.15 + Math.min(0.9, e.def.hp / 400), e.hp / e.maxHp, e.maxShield ? e.shield / e.maxShield : 0);
    }
    this.bars.end();
  }
}
const DUST = new THREE.Color(0.1, 0.085, 0.075);

/** Instanced, camera-facing health bars. */
export class Bars {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly pos: THREE.InstancedBufferAttribute;
  private readonly val: THREE.InstancedBufferAttribute;
  private n = 0;
  /** frames in which it is drawn although there is nothing to show, so that its shader is ready before the first wound */
  private fresh = 5;
  /** friends: in blue and green */
  constructor(private readonly capacity: number, friends = false) {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.attributes.position);
    this.geo.setAttribute('uv', quad.attributes.uv);
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.val = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
    this.pos.setUsage(THREE.DynamicDrawUsage);
    this.val.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('iPos', this.pos);
    this.geo.setAttribute('iVal', this.val);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false });
    const iPos = attribute('iPos', 'vec4') as any;
    const iVal = attribute('iVal', 'vec2') as any;
    const corner = vec4((positionGeometry as any).x.mul(iPos.w), (positionGeometry as any).y.mul(0.24), 0, 0);
    m.vertexNode = (cameraProjectionMatrix as any).mul((modelViewMatrix as any).mul(vec4(iPos.xyz, 1)).add(corner));
    const u = uv() as any;
    const px = u.x.sub(0.5).abs().mul(iPos.w);
    const inner = step(px, iPos.w.mul(0.5).sub(0.035)).mul(step(0.16, u.y)).mul(step(u.y, 0.84));
    const hp = step(u.x, iVal.x);
    const colour = friends ? mix(vec3(0.9, 0.3, 0.05), vec3(0.12, 0.62, 0.22), smoothstep(0.25, 0.6, iVal.x)) : mix(vec3(0.9, 0.06, 0.03), vec3(0.75, 0.5, 0.08), smoothstep(0.35, 0.75, iVal.x));
    const shield = step(u.x, iVal.y).mul(step(0.56, u.y));
    const fill = mix(mix(vec3(0.03, 0.025, 0.03), colour, hp), vec3(0.35, 0.65, 1.1), shield);
    m.colorNode = vec4(fill.mul(inner), 1);
    m.opacityNode = mix(float(0.75), float(0.95), inner);
    this.mesh = new THREE.Mesh(this.geo, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 30;
  }
  begin(): void { this.n = 0; }
  add(x: number, y: number, z: number, width: number, hp: number, shield: number): void {
    if (this.n >= this.capacity) return;
    this.pos.setXYZW(this.n, x, y, z, width);
    this.val.setXY(this.n++, Math.max(0, hp), shield);
  }
  end(): void {
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0 || this.fresh-- > 0;
    this.pos.needsUpdate = this.val.needsUpdate = true;
  }
}
