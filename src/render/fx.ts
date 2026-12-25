import * as THREE from 'three/webgpu';
import { atan, cos, float, mix, modelWorldMatrix, mx_noise_float, positionGeometry, positionWorld, sin, smoothstep, time, uniform, uv, vec3, vec4 } from 'three/tsl';
import type { Zone } from '../sim/game';
import { Particles } from './particles';
import type { Quality } from './quality';
import { SHOCKS, VOLUME_LAYER } from './stage';
import type { Mark } from './vfx/atlas';
import { Curtains } from './vfx/curtains';
import { groundAt } from './vfx/ground';
import { Marks, type MarkSpec } from './vfx/marks';
import { Solids } from './vfx/solids';
import { STRIP, Strips } from './vfx/strips';

const C = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
export const COLORS = {
  fire: C(6, 2.3, 0.4), flame: C(2.4, 0.7, 0.08), flameEnd: C(0.6, 0.06, 0.003), ember: C(2, 0.62, 0.09), fireEnd: C(1.4, 0.1, 0.01), ice: C(0.9, 2.6, 4.2), iceEnd: C(0.1, 0.5, 1.2), storm: C(2.4, 1.7, 6), stormEnd: C(0.5, 0.15, 1.6), spark: C(5, 3.4, 1.6),
  dust: C(0.11, 0.095, 0.085), smoke: C(0.03, 0.026, 0.028), fumes: C(0.075, 0.055, 0.05), soul: C(0.4, 3.8, 2), hell: C(5, 0.5, 0.1), gold: C(4, 2.6, 0.7),
  venom: C(0.9, 3.2, 0.25), miasma: C(0.2, 0.27, 0.04), arcane: C(4.6, 1.1, 4), holy: C(5, 3.7, 1.5),
  venomEnd: C(0.1, 0.55, 0.03), arcaneEnd: C(0.8, 0.06, 0.9), holyEnd: C(1.6, 0.7, 0.1), hellEnd: C(0.8, 0.02, 0.01), soulEnd: C(0.03, 0.6, 0.35),
};
/** What an explosion is made of: colour of the flash and the sparks, of the billows, of both when they die, and what it leaves on the ground. */
export interface Blast { hot: THREE.Color; body: THREE.Color; end: THREE.Color; mark?: Mark; smoke?: THREE.Color; rubble?: boolean }
const FIRE: Blast = { hot: COLORS.fire, body: COLORS.flame, end: COLORS.flameEnd, mark: 'cracks', smoke: COLORS.fumes, rubble: true };

interface Ring { mesh: THREE.Mesh; t: number; life: number; r0: number; r1: number; peak: number; data: THREE.Vector4 }
interface Flash { light: THREE.PointLight; t: number; life: number; peak: number; owner: number }
interface Path { points: number[]; width: number }
interface Bolt { from: THREE.Vector3; to: THREE.Vector3; width: number; jitter: number; t: number; life: number; next: number; blink: number; color: THREE.Color; paths: Path[]; seed: number }
interface Beam { points: number[]; width: number; strength: number; color: THREE.Color }
interface Trail { points: number[]; times: number[]; color: THREE.Color; width: number; life: number; strength: number }
interface Slash { centre: THREE.Vector3; from: number; sweep: number; r: number; width: number; tilt: number; color: THREE.Color; t: number; life: number }
interface Wisp { x: number; y: number; z: number; t: number; life: number; phase: number; r: number; color: THREE.Color; key: number }
interface Shock { x: number; y: number; z: number; r: number; strength: number; t: number; life: number }
/** left: seconds to fade out once the game is over and the zone itself no longer runs */
interface ZoneView { mesh: THREE.Mesh; zone: Zone; data: THREE.Vector4; acc: number; left: number | null }

/** A flat thing that follows the ground. Only its scale and place are used, it cannot be turned. */
const draped = (): any => { const at = (modelWorldMatrix as any).mul(vec4(positionGeometry, 1)); return (positionGeometry as any).add(vec3(0, groundAt(at.x, at.z).div((modelWorldMatrix as any).mul(vec4(0, 1, 0, 0)).y.max(0.001)), 0)); };
const between = (a: number, b: number): number => a + Math.random() * (b - a);

/** Everything short-lived: particles, shock rings, light flashes, lightning, beams, ribbons, marks on the ground. */
export class Fx {
  readonly group = new THREE.Group();
  readonly glow: Particles;
  readonly smoke: Particles;
  /** waves of pressure in the picture: where they start, how far they run and how strongly they bend the light */
  readonly shocks: Shock[] = [];
  shake = 0;
  private readonly strips: Strips;
  private readonly marks: Marks;
  private readonly solids: Solids;
  private readonly curtains: Curtains;
  private readonly rings: Ring[] = [];
  private readonly flashes: Flash[] = [];
  private readonly bolts: Bolt[] = [];
  private readonly beams: Beam[] = [];
  private readonly trails = new Map<number, Trail>();
  private readonly slashes: Slash[] = [];
  private readonly wisps: Wisp[] = [];
  private readonly zones = new Map<number, ZoneView>();
  private readonly zonePool: THREE.Mesh[] = [];
  private readonly zoneMat: THREE.Material;
  private wispKey = -1e9;
  private readonly timers: { t: number; run: () => void }[] = [];
  private now = 0;
  /** 0..1: how many particles this quality level allows */
  readonly density: number;

  constructor(q: Quality) {
    this.density = q.particles;
    this.glow = new Particles(Math.round(7000 * q.particles), true);
    this.smoke = new Particles(Math.round(1100 * q.particles), false);
    this.strips = new Strips(Math.round(3000 + 4000 * q.particles));
    this.marks = new Marks(Math.round(56 * q.particles));
    this.solids = new Solids(Math.round(130 * q.particles));
    this.solids.onBreak = (x, y, z, color) => { for (let i = 0; i < 3; i++) this.glow.spawn({ x, y: y * between(0.2, 1.4), z, vx: between(-2, 2), vy: between(0, 2.5), vz: between(-2, 2), life: between(0.25, 0.5), size: 0.13, endSize: 0.02, color, gravity: 9, stretch: 0.03 }); };
    this.curtains = new Curtains(16);
    this.group.add(this.glow.mesh, this.smoke.mesh, this.strips.mesh, this.marks.mesh, this.curtains.mesh, ...this.solids.meshes);
    for (let i = 0; i < q.dynamicLights; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 14, 1.8);
      light.position.set(0, -20, 0);
      if (i < 4) light.layers.enable(VOLUME_LAYER);
      this.group.add(light);
      this.flashes.push({ light, t: 1, life: 1, peak: 0, owner: 0 });
    }
    const quad = new THREE.PlaneGeometry(2, 2, 24, 24).rotateX(-Math.PI / 2);
    const ringMat = this.ringMaterial();
    for (let i = 0; i < 28; i++) {
      const mesh = new THREE.Mesh(quad, ringMat);
      mesh.visible = false;
      mesh.renderOrder = 6;
      const data = new THREE.Vector4();
      mesh.userData.fx = data;
      this.group.add(mesh);
      this.rings.push({ mesh, t: 1, life: 1, r0: 0, r1: 1, peak: 1, data });
    }
    this.zoneMat = this.zoneMaterial();
  }

  private ringMaterial(): THREE.Material {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2 });
    m.positionNode = draped();
    const d = (uniform(new THREE.Vector4()) as any).onObjectUpdate(({ object }: any, self: any) => { self.value.copy(object.userData.fx); });
    const c = (uv() as any).sub(0.5);
    const r = c.length().mul(2);
    const a = (atan as any)(c.y, c.x);
    // rays that lag behind the bright edge, torn by noise that stays the same while the ring grows
    const rays = (mx_noise_float as any)((vec3 as any)(cos(a).mul(7), sin(a).mul(7), r.mul(1.4).sub(time.mul(0.7)))).mul(0.5).add(0.5);
    // the edge stays about as thick on the ground, however large the ring is
    const thick = float(0.2).div((modelWorldMatrix as any).mul(vec4(1, 0, 0, 0)).x.max(0.01)).clamp(0.02, 0.09) as any;
    const edge = smoothstep(thick.mul(-1.6).add(0.98), thick.mul(-0.5).add(0.98), r).mul(smoothstep(1, 0.98, r));
    const wake = smoothstep(0.45, 0.97, r).pow(2.5).mul(smoothstep(0.99, 0.95, r)).mul(smoothstep(0.35, 0.75, rays)).mul(0.6);
    m.colorNode = d.xyz.mul(edge.mul(0.5).add(1));
    m.opacityNode = edge.mul(rays.mul(0.6).add(0.55)).add(wake).add(smoothstep(1, 0, r).mul(0.1)).mul(d.w);
    return m;
  }

  private zoneMaterial(): THREE.Material {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2 });
    m.positionNode = draped();
    const d = (uniform(new THREE.Vector4()) as any).onObjectUpdate(({ object }: any, self: any) => { self.value.copy(object.userData.fx); });
    const r = (uv() as any).sub(0.5).length().mul(2);
    const p = positionWorld as any;
    const n = (mx_noise_float as any)(vec3(p.xz.mul(2.2), time.mul(1.2))).mul(0.6).add((mx_noise_float as any)(vec3(p.xz.mul(5.5), time.mul(2))).mul(0.4)).add(0.5);
    const edge = smoothstep(1, 0.55, r.add(n.sub(0.5).mul(0.35)));
    const burning = mix(vec3(1.1, 0.07, 0.01), vec3(3, 0.95, 0.12), smoothstep(0.45, 0.95, n));
    m.colorNode = mix(burning, mix(vec3(0.03, 0.22, 0.01), vec3(0.5, 1.7, 0.12), smoothstep(0.5, 0.95, n)), d.x) as any; // d.x = 1: poisonous
    m.opacityNode = edge.mul(smoothstep(0.25, 0.6, n)).mul(d.w).mul(float(0.9));
    return m;
  }

  // ---- light -------------------------------------------------------------
  /** A lasting source passes its id as owner and calls this every frame: it then keeps one light instead of taking a new one each time. */
  flash(x: number, y: number, z: number, color: THREE.Color, peak: number, life: number, range = 14, owner = 0): void {
    let best = owner ? this.flashes.find((f) => f.owner === owner && f.t < f.life) : undefined;
    if (!best) {
      best = this.flashes[0];
      for (const f of this.flashes) if (this.flashLevel(f) < this.flashLevel(best)) best = f;
      if (this.flashLevel(best) > peak) return;
    }
    best.owner = owner;
    best.light.position.set(x, y, z);
    const m = Math.max(color.r, color.g, color.b);
    best.light.color.setRGB(color.r / m, color.g / m, color.b / m);
    best.light.distance = range;
    best.t = 0;
    best.life = life;
    best.peak = peak;
  }
  private flashLevel(f: Flash): number { return f.t >= f.life ? 0 : f.peak * (1 - f.t / f.life) ** 2; }

  /** Bends the picture like hot air: a wave that runs outwards from here, r metres far. */
  shock(x: number, y: number, z: number, r: number, life = 0.45, strength = 1): void {
    if (this.shocks.length >= SHOCKS) this.shocks.shift();
    this.shocks.push({ x, y, z, r, strength, t: 0, life });
  }

  // ---- particles ---------------------------------------------------------
  /** Flies apart in all directions. Small ones are drawn as streaks, large ones as billows of fire. */
  burst(x: number, y: number, z: number, n: number, speed: number, color: THREE.Color, o: { size?: number; life?: number; gravity?: number; end?: THREE.Color; up?: number; alpha?: number; drag?: number; stretch?: number; bounce?: boolean } = {}): void {
    const count = Math.max(1, Math.round(n * this.density));
    const size = o.size ?? 0.2;
    const stretch = o.stretch ?? (size <= 0.32 ? 0.05 : 0);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.283;
      const u = Math.random() * 2 - 1;
      const s = speed * (0.35 + Math.random() * 0.65);
      const h = Math.sqrt(1 - u * u);
      this.glow.spawn({ x, y, z, vx: Math.cos(a) * h * s, vy: Math.abs(u) * s + (o.up ?? 0), vz: Math.sin(a) * h * s, life: (o.life ?? 0.6) * (0.6 + Math.random() * 0.7), size: size * (stretch ? 0.6 : 1) * (0.6 + Math.random() * 0.8), endSize: 0.02, color, endColor: o.end, gravity: o.gravity ?? 6, drag: o.drag ?? 1.5, alpha: o.alpha ?? 1, stretch, bounce: o.bounce, billow: !stretch });
    }
  }
  /** Sparks in one direction: dx, dy, dz need not be normalised. spread 0 = all the same way, 1 = a wide cone. */
  spray(x: number, y: number, z: number, dx: number, dy: number, dz: number, n: number, speed: number, spread: number, color: THREE.Color, o: { size?: number; life?: number; gravity?: number; end?: THREE.Color; stretch?: number; bounce?: boolean; drag?: number } = {}): void {
    const l = Math.hypot(dx, dy, dz) || 1;
    for (let i = Math.max(1, Math.round(n * this.density)); i > 0; i--) {
      const s = speed * between(0.4, 1.1);
      this.glow.spawn({ x, y, z, vx: (dx / l + between(-spread, spread)) * s, vy: (dy / l + between(-spread, spread)) * s, vz: (dz / l + between(-spread, spread)) * s, life: (o.life ?? 0.4) * between(0.5, 1.2), size: (o.size ?? 0.13) * between(0.6, 1.3), endSize: 0.02, color, endColor: o.end, gravity: o.gravity ?? 9, drag: o.drag ?? 1.2, stretch: o.stretch ?? 0.055, bounce: o.bounce });
    }
  }
  /** Billowing flames that rise and are eaten away. */
  flames(x: number, y: number, z: number, n: number, spread: number, size: number, hot: THREE.Color, end: THREE.Color, o: { life?: number; speed?: number; up?: number; alpha?: number } = {}): void {
    for (let i = Math.max(1, Math.round(n * this.density)); i > 0; i--) {
      const a = Math.random() * 6.283;
      const s = (o.speed ?? 3) * Math.sqrt(Math.random());
      const d = spread * Math.sqrt(Math.random()) * 0.5;
      this.glow.spawn({ x: x + Math.cos(a) * d, y: y + Math.random() * 0.4 * size, z: z + Math.sin(a) * d, vx: Math.cos(a) * s, vy: (o.up ?? 2.4) * between(0.4, 1.2), vz: Math.sin(a) * s, life: (o.life ?? 0.5) * between(0.6, 1.2), size: size * between(0.7, 1.2), endSize: size * 1.5, color: hot, endColor: end, alpha: o.alpha ?? 0.85, drag: 3.5, billow: true });
    }
  }
  /** Glowing flakes that hang in the air for a while. */
  embers(x: number, y: number, z: number, n: number, spread: number, color: THREE.Color, end: THREE.Color, o: { life?: number; up?: number; size?: number } = {}): void {
    for (let i = Math.max(1, Math.round(n * this.density)); i > 0; i--) {
      const a = Math.random() * 6.283;
      const d = spread * Math.sqrt(Math.random());
      this.glow.spawn({ x: x + Math.cos(a) * d, y: y + Math.random() * 0.8, z: z + Math.sin(a) * d, vx: Math.cos(a) * between(0, 1.6), vy: (o.up ?? 2.2) * between(0.4, 1.4), vz: Math.sin(a) * between(0, 1.6), life: (o.life ?? 1.3) * between(0.5, 1.2), size: (o.size ?? 0.1) * between(0.6, 1.4), endSize: 0.02, color, endColor: end, drag: 0.9, gravity: -0.4, stretch: 0.03 });
    }
  }
  puff(x: number, y: number, z: number, n: number, spread: number, size: number, color = COLORS.dust, alpha = 0.4): void {
    for (let i = 0; i < Math.max(1, Math.round(n * this.density)); i++) {
      const a = Math.random() * 6.283;
      this.smoke.spawn({ x: x + Math.cos(a) * spread * 0.3, y: y + Math.random() * 0.3, z: z + Math.sin(a) * spread * 0.3, vx: Math.cos(a) * spread, vy: 0.5 + Math.random() * 0.9, vz: Math.sin(a) * spread, life: 0.9 + Math.random() * 0.9, size, endSize: size * 2.6, color, alpha, drag: 2, fadeIn: 0.08 });
    }
  }

  // ---- on the ground -----------------------------------------------------
  ring(x: number, z: number, r0: number, r1: number, life: number, color: THREE.Color, peak = 1, y = 0.16): void {
    const r = this.rings.find((q) => q.t >= q.life);
    if (!r) return;
    Object.assign(r, { t: 0, life, r0, r1, peak });
    r.data.set(color.r, color.g, color.b, peak);
    r.mesh.position.set(x, y, z);
    r.mesh.visible = true;
  }
  /** Leaves a mark: cracks, frost, soot, a magic circle ... */
  mark(mark: Mark, x: number, z: number, r: number, color: THREE.Color, o: MarkSpec): void { this.marks.add(mark, x, z, r, color, o); }

  /** Crystals that shoot out of the ground around a point, leaning outwards. */
  spikes(x: number, z: number, r: number, n: number, height: number, color: THREE.Color, life: number): void {
    const count = Math.max(3, Math.round(n * (0.4 + 0.6 * this.density)));
    for (let i = 0; i < count; i++) {
      const a = ((i + Math.random() * 0.7) / count) * 6.283;
      const d = r * (i % 3 === 0 ? between(0.15, 0.5) : between(0.65, 1));
      const k = 1 - (d / r) * 0.45;
      this.solids.spike(x + Math.cos(a) * d, z + Math.sin(a) * d, height * k * between(0.7, 1.15), height * between(0.12, 0.2), (0.2 + 0.6 * (d / r)) * between(0.6, 1.2), a, color, life * between(0.8, 1.15), (d / r) * 0.09);
    }
  }
  /** Stones that fly up and roll; heat > 0 makes them glow at first. */
  rubble(x: number, y: number, z: number, n: number, speed: number, size: number, color = COLORS.ember, heat = 0.5): void {
    for (let i = Math.round(n * this.density); i > 0; i--) {
      const a = Math.random() * 6.283;
      const s = speed * between(0.3, 1);
      this.solids.rock(x, y, z, Math.cos(a) * s, speed * between(0.5, 1.2), Math.sin(a) * s, size * between(0.5, 1.3), color, heat, between(0.9, 1.5));
    }
  }
  /** Whatever a body falls into: long bones, or splinters of armour and ice, mostly thrown the way of the blow (dx, dz). skull: one of them is the head. */
  bones(x: number, y: number, z: number, dx: number, dz: number, speed: number, size: number, n: number, color: THREE.Color, skull: boolean, plates = false, heat = 0): void {
    for (let i = Math.max(2, Math.round(n * (0.45 + 0.55 * this.density))); i > 0; i--) {
      const a = Math.random() * 6.283;
      const s = speed * between(0.15, 0.75);
      const push = speed * between(0.2, 0.85);
      const kind = skull && i === 1 ? 'skull' : plates ? 'plate' : 'bone';
      this.solids.rock(x + between(-0.3, 0.3), y * between(0.4, 1.7), z + between(-0.3, 0.3), Math.cos(a) * s + dx * push, speed * between(0.35, 1.05), Math.sin(a) * s + dz * push, size * (kind === 'skull' ? 1.05 : between(0.7, 1.3)), color, heat, between(1.3, 2.3), kind);
    }
  }
  /** A wall of fire that runs outwards from r0 to r1. */
  nova(x: number, z: number, r0: number, r1: number, height: number, life: number, hot: THREE.Color, cold: THREE.Color, strength = 1): void {
    this.curtains.add({ x, y: 0, z, r0, r1, h: height, flare: 0.25, life, hot, cold, strength });
  }
  /** A column of fire that stays where it is. */
  pillar(x: number, z: number, r: number, height: number, life: number, hot: THREE.Color, cold: THREE.Color, strength = 1): void {
    for (const [k, h, s] of [[1, 1, 1], [0.6, 1.25, 1.2]]) this.curtains.add({ x, y: 0, z, r0: r * k * 0.8, r1: r * k, h: height * h, flare: r * 0.12, life, hot, cold, strength: strength * s * 0.4 });
  }

  // ---- ribbons -----------------------------------------------------------
  /** Branching lightning that keeps changing its way. */
  lightning(from: THREE.Vector3, to: THREE.Vector3, width: number, life = 0.24, jitter = 0.14, color = COLORS.storm): void {
    if (this.bolts.length > 60) return;
    this.bolts.push({ from: from.clone(), to: to.clone(), width, jitter, t: 0, life, next: 0, blink: 1, color, paths: [], seed: Math.random() * 50 });
  }
  /** A steady ray. Lasts for one frame: whoever holds it calls this again in every frame. */
  beam(from: THREE.Vector3, to: THREE.Vector3, width: number, strength: number, color: THREE.Color): void {
    this.beams.push({ points: [from.x, from.y, from.z, to.x, to.y, to.z], width, strength, color });
  }
  /** The end of a ribbon that something draws behind itself; to be called in every frame with the same key. */
  trail(key: number, x: number, y: number, z: number, color: THREE.Color, width: number, life = 0.3, strength = 1): void {
    let t = this.trails.get(key);
    if (!t) this.trails.set(key, (t = { points: [], times: [], color, width, life, strength }));
    const n = t.points.length;
    if (n && Math.hypot(t.points[n - 3] - x, t.points[n - 2] - y, t.points[n - 1] - z) < 0.04) { t.times[t.times.length - 1] = this.now; return; }
    Object.assign(t, { color, width, life, strength });
    t.points.push(x, y, z);
    t.times.push(this.now);
  }
  /** The bright crescent of a blade. from and sweep in radians on the board (0 = +x); tilt lifts its middle. */
  slash(x: number, y: number, z: number, from: number, sweep: number, r: number, color: THREE.Color, o: { width?: number; life?: number; tilt?: number } = {}): void {
    if (this.slashes.length < 40) this.slashes.push({ centre: new THREE.Vector3(x, y, z), from, sweep, r, width: o.width ?? r * 0.32, tilt: o.tilt ?? 0, color, t: 0, life: o.life ?? 0.26 });
  }
  /** A soul that winds its way up to the sky. */
  wisp(x: number, y: number, z: number, color: THREE.Color, life = 1.1, r = 0.45): void {
    if (this.wisps.length < 30 * this.density) this.wisps.push({ x, y, z, t: 0, life: life * between(0.85, 1.2), phase: Math.random() * 6.283, r, color, key: this.wispKey-- });
  }

  /** Does something in a moment, in the time of the game. */
  later(seconds: number, run: () => void): void { this.timers.push({ t: seconds, run }); }

  // ---- put together ------------------------------------------------------
  /** Flash, fireball, sparks, rubble, smoke, a wave in the air and cracks that glow for a while. */
  explosion(x: number, z: number, r: number, big: boolean, b: Blast = FIRE): void {
    const size = Math.max(0.8, r * 0.42);
    this.glow.spawn({ x, y: 0.9, z, life: big ? 0.13 : 0.09, size: r * (big ? 2 : 1.7), endSize: r, color: b.hot, endColor: b.end, alpha: 0.5 });
    this.flames(x, 0.35, z, big ? 22 : 13, r * 1.4, size, b.body, b.end, { life: big ? 0.75 : 0.55, speed: r * (big ? 3 : 2.4), up: big ? 4.6 : 3, alpha: big ? 0.42 : 0.5 });
    this.burst(x, 0.4, z, big ? 70 : 32, big ? 15 : 10, b.hot, { size: big ? 0.26 : 0.2, life: 0.6, end: b.end, gravity: 17, drag: 1.3, up: 2, bounce: true });
    this.embers(x, 0.6, z, big ? 26 : 9, r * 0.6, b.hot, b.end, { life: big ? 1.7 : 1.2 });
    if (b.smoke) this.puff(x, 0.4, z, big ? 16 : 7, r * 0.9, big ? 1.5 : 1, b.smoke, 0.5);
    if (b.rubble) this.rubble(x, 0.3, z, big ? 16 : 7, big ? 9 : 6.5, big ? 0.42 : 0.3);
    if (big) this.nova(x, z, r * 0.25, r * 1.05, r * 0.6, 0.45, b.body, b.end, 0.7);
    this.ring(x, z, 0.4, r * 1.2, 0.34, b.hot, big ? 0.4 : 0.25);
    this.shock(x, 0.6, z, r * (big ? 2.4 : 1.6), big ? 0.5 : 0.36, big ? 1 : 0.5);
    if (b.mark) this.mark(b.mark, x, z, r * (big ? 1.15 : 0.95), b.hot, { life: big ? 2.6 : 1.5, last: big ? 7 : 4, end: b.end, lines: big ? 0.8 : 0.55, body: 0.05, soot: 0.85, grow: 0.12 });
    this.flash(x, 3, z, b.hot, big ? 210 : 80, big ? 0.6 : 0.4, big ? 20 : 13);
    this.shake = Math.min(1, this.shake + (big ? 0.42 : 0.12));
  }
  /** Ground freezes over and ice breaks out of it. */
  frost(x: number, z: number, r: number, strong: boolean): void {
    this.mark('frost', x, z, r * 1.15, COLORS.ice, { life: strong ? 2.6 : 1, last: strong ? 3 : 1.3, end: COLORS.iceEnd, lines: strong ? 0.42 : 0.28, body: strong ? 0.05 : 0.03, soot: 0.15, grow: 0.22, minor: !strong });
    this.spikes(x, z, r * (strong ? 0.95 : 0.6), strong ? 16 : 5, strong ? 1.5 + r * 0.22 : 0.7, COLORS.ice, strong ? 1.1 : 0.55);
    this.burst(x, 0.5, z, strong ? 44 : 12, strong ? 9 : 5, COLORS.ice, { size: 0.2, life: 0.55, end: COLORS.iceEnd, gravity: 12, up: 1.5 });
    this.flames(x, 0.2, z, strong ? 12 : 3, r, strong ? 1.5 : 0.8, COLORS.iceEnd, COLORS.iceEnd, { life: 0.8, speed: r * 1.5, up: 0.5, alpha: 0.2 });
    this.ring(x, z, 0.3, r * 1.3, strong ? 0.42 : 0.3, COLORS.ice, strong ? 0.4 : 0.25);
    if (strong) this.nova(x, z, 0.3, r, 1.3, 0.4, COLORS.ice, COLORS.iceEnd, 0.3);
    if (strong) this.shock(x, 0.6, z, r * 1.8, 0.45, 0.6);
    this.flash(x, 2.2, z, COLORS.ice, strong ? 90 : 34, strong ? 0.45 : 0.25, strong ? 14 : 9);
  }

  // ---- burning and poisonous ground ----------------------------------------------------
  addZone(zone: Zone): void {
    const mesh = this.zonePool.pop() ?? new THREE.Mesh(this.rings[0].mesh.geometry, this.zoneMat);
    mesh.renderOrder = 5;
    mesh.scale.setScalar(zone.r * 1.15);
    mesh.position.set(zone.x, 0.13 + (zone.id % 5) * 0.006, zone.z);
    const data = new THREE.Vector4(zone.poison ? 1 : 0, 0, 0, 0);
    mesh.userData.fx = data;
    this.group.add(mesh);
    this.zones.set(zone.id, { mesh, zone, data, acc: 0, left: null });
  }

  /** The game is over: fires go out by themselves. */
  retire(): void {
    for (const z of this.zones.values()) z.left = Math.min(1, z.zone.t);
  }

  /** One of each effect, far below the ground, so that everything has been drawn once before it is needed. clear() ends them. */
  rehearse(): THREE.Object3D[] {
    const y = -40;
    const [a, b] = [new THREE.Vector3(0, y, 0), new THREE.Vector3(2, y, 0)];
    const forever = 1e9;
    this.lightning(a, b, 0.1, forever);
    this.glow.spawn({ x: 0, y, z: 0, life: forever, size: 0.1, color: COLORS.fire, billow: true });
    this.smoke.spawn({ x: 0, y, z: 0, life: forever, size: 0.1, color: COLORS.smoke });
    this.solids.spike(0, 0, 0.01, 0.01, 0, 0, COLORS.ice, forever);
    for (const kind of ['stone', 'plate', 'bone', 'skull'] as const) this.solids.rock(0, 0, 0, 0, 0, 0, 0.01, COLORS.fire, 0, forever, kind);
    this.marks.add('frost', 0, 0, 0.01, COLORS.ice, { life: forever });
    this.curtains.add({ x: 0, y, z: 0, r0: 0.1, r1: 0.1, h: 0.1, flare: 0, life: forever, hot: COLORS.fire, cold: COLORS.fireEnd, strength: 1 });
    return [this.rings[0].mesh, new THREE.Mesh(this.rings[0].mesh.geometry, this.zoneMat)].map((m) => { const c = m.clone(); c.visible = true; c.userData = { fx: new THREE.Vector4(0, 0, 0, 1) }; return c; });
  }

  clear(): void {
    for (const f of this.flashes) { f.t = f.life; f.light.intensity = 0; }
    for (const r of this.rings) { r.t = r.life; r.mesh.visible = false; }
    for (const part of [this.glow, this.smoke, this.marks, this.solids, this.curtains]) part.clear();
    for (const list of [this.bolts, this.beams, this.slashes, this.wisps, this.shocks, this.timers]) list.length = 0;
    this.trails.clear();
    this.strips.begin(new THREE.Vector3());
    this.strips.end();
    for (const z of this.zones.values()) { this.group.remove(z.mesh); this.zonePool.push(z.mesh); }
    this.zones.clear();
    this.shake = 0;
  }

  update(dt: number, camera: THREE.Camera): void {
    this.now += dt;
    for (let i = 0; i < this.timers.length; i++) { const w = this.timers[i]; if ((w.t -= dt) <= 0) { this.timers.splice(i--, 1); w.run(); } }
    for (const f of this.flashes) { f.t += dt; f.light.intensity = this.flashLevel(f); }
    for (const r of this.rings) {
      if (r.t >= r.life) continue;
      r.t += dt;
      const k = Math.min(1, r.t / r.life);
      r.mesh.scale.setScalar(r.r0 + (r.r1 - r.r0) * (1 - (1 - k) ** 2.4));
      r.data.w = r.peak * (1 - k) * Math.min(1, 0.25 + k * 4);
      if (k >= 1) r.mesh.visible = false;
    }
    for (let i = 0; i < this.shocks.length; i++) if ((this.shocks[i].t += dt) >= this.shocks[i].life) this.shocks.splice(i--, 1);
    for (const [id, z] of this.zones) {
      if (z.left !== null) z.left -= dt;
      const t = z.left ?? z.zone.t;
      z.data.w = Math.max(0, Math.min(1, t * 1.5, (z.zone.total - z.zone.t) * 5 + 0.1));
      z.acc += dt * (z.zone.poison ? 9 : 20) * this.density;
      while (z.acc >= 1) {
        z.acc--;
        const a = Math.random() * 6.283;
        const r = Math.sqrt(Math.random()) * z.zone.r * 0.9;
        if (z.zone.poison) { // bubbles, and vapour that hangs over it
          this.glow.spawn({ x: z.zone.x + Math.cos(a) * r, y: 0.2, z: z.zone.z + Math.sin(a) * r, vy: 0.5 + Math.random() * 0.6, life: 0.9, size: 0.1, endSize: 0.26, color: COLORS.venom, endColor: COLORS.venomEnd, alpha: 0.7, fadeIn: 0.2 });
          if (Math.random() < 0.4) this.smoke.spawn({ x: z.zone.x + Math.cos(a) * r, y: 0.3, z: z.zone.z + Math.sin(a) * r, vy: 0.35, life: 1.6, size: 0.7, endSize: 1.7, color: COLORS.miasma, alpha: 0.3, fadeIn: 0.3 });
        } else this.glow.spawn({ x: z.zone.x + Math.cos(a) * r, y: 0.25, z: z.zone.z + Math.sin(a) * r, vy: 1.3 + Math.random() * 1.5, life: 0.55, size: 0.7, endSize: 0.5, color: COLORS.ember, endColor: COLORS.fireEnd, alpha: 0.7, billow: true });
      }
      if (t > 0.2 && dt > 0) this.flash(z.zone.x, 2.4, z.zone.z, z.zone.poison ? COLORS.venom : COLORS.fire, z.zone.poison ? 16 : 34 + Math.random() * 10, 0.12, 10, id);
      if (t <= 0) { this.group.remove(z.mesh); this.zonePool.push(z.mesh); this.zones.delete(id); }
    }
    this.moveWisps(dt);
    this.drawStrips(dt, camera);
    for (const part of [this.glow, this.smoke, this.marks, this.solids, this.curtains]) part.update(dt);
    this.shake *= Math.exp(-5.5 * dt);
  }

  private moveWisps(dt: number): void {
    for (let i = 0; i < this.wisps.length; i++) {
      const w = this.wisps[i];
      w.t += dt;
      const k = w.t / w.life;
      if (k >= 1) { this.wisps.splice(i--, 1); continue; }
      const a = w.phase + w.t * 5;
      const r = w.r * Math.sin(Math.PI * Math.min(1, k * 1.3));
      const x = w.x + Math.cos(a) * r; const y = w.y + 5.5 * k ** 1.5; const z = w.z + Math.sin(a) * r;
      this.trail(w.key, x, y, z, w.color, 0.27 * (1 - k * 0.5), 0.42, Math.min(1, (1 - k) * 3));
      if (dt > 0) this.glow.spawn({ x, y, z, life: 0.06, size: 0.75 * (1 - k * 0.5), endSize: 0.5, color: w.color, alpha: 0.6 * (1 - k) });
    }
  }

  private drawStrips(dt: number, camera: THREE.Camera): void {
    const { strips } = this;
    strips.begin(camera.position);
    for (let i = 0; i < this.bolts.length; i++) {
      const b = this.bolts[i];
      b.t += dt;
      if (b.t >= b.life) { this.bolts.splice(i--, 1); continue; }
      b.next -= dt;
      if (b.next <= 0) { b.next = between(0.035, 0.06); b.blink = between(0.65, 1.1); this.shapeBolt(b); }
      const fade = (1 - (b.t / b.life) ** 2) * b.blink * (b.t < 0.05 ? 1.7 : 1);
      for (const p of b.paths) strips.add(p.points, p.points.length / 3, (k) => p.width * (p === b.paths[0] ? 0.75 + 0.35 * Math.sin(k * 17 + b.seed + b.next * 90) : 1 - 0.8 * k), b.color, fade * (p === b.paths[0] ? 1 : 0.7), STRIP.bolt, b.seed);
    }
    for (const b of this.beams.splice(0)) {
      strips.add(b.points, 2, b.width * 2.6, b.color, b.strength * 0.85, STRIP.ray, b.width * 40);
      strips.add(b.points, 2, b.width * 0.9, b.color, b.strength, STRIP.bolt, 0);
      if (b.strength > 0.55) for (const turn of [0, Math.PI]) strips.add(this.helix(b, turn), 22, b.width * 0.55, b.color, (b.strength - 0.55) * 1.6, STRIP.bolt, turn);
    }
    for (const [key, t] of this.trails) {
      let old = 0;
      while (old < t.times.length && this.now - t.times[old] > t.life) old++;
      if (old) { t.times.splice(0, old); t.points.splice(0, old * 3); }
      if (!t.times.length) { this.trails.delete(key); continue; }
      strips.add(t.points, t.times.length, (k) => t.width * (0.15 + 0.85 * k) * Math.min(1, Math.sqrt((1 - k) * 10) + 0.12), t.color, t.strength * (1 - ((this.now - t.times[t.times.length - 1]) / t.life)), STRIP.trail, Math.abs(key) % 17);
    }
    for (let i = 0; i < this.slashes.length; i++) {
      const s = this.slashes[i];
      s.t += dt;
      if (s.t >= s.life) { this.slashes.splice(i--, 1); continue; }
      const k = s.t / s.life;
      const head = Math.min(1, k * 2.4);
      const tail = Math.max(0, k * 1.5 - 0.5);
      const points: number[] = [];
      for (let j = 0; j <= 16; j++) { const u = tail + (head - tail) * (j / 16); const a = s.from + s.sweep * u; points.push(s.centre.x + Math.cos(a) * s.r, s.centre.y + s.tilt * Math.sin(Math.PI * u), s.centre.z + Math.sin(a) * s.r); }
      strips.add(points, 17, (q) => s.width * Math.sin(Math.PI * (0.08 + 0.87 * q)), s.color, (1 - k ** 3) * 1.1, STRIP.trail, 3, s.centre);
      strips.add(points, 17, (q) => s.width * 0.35 * Math.sin(Math.PI * (0.08 + 0.87 * q)), s.color, 1 - k ** 2, STRIP.bolt, 3, s.centre);
    }
    strips.end();
  }
  private helix(b: Beam, turn: number): number[] {
    const [x, y, z, x1, y1, z1] = b.points;
    const dir = new THREE.Vector3(x1 - x, y1 - y, z1 - z);
    const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
    const up = new THREE.Vector3().crossVectors(side, dir).normalize();
    const out: number[] = [];
    for (let i = 0; i < 22; i++) {
      const k = i / 21;
      const a = k * dir.length() * 1.5 - this.now * 14 + turn;
      const r = b.width * 2 * Math.sin(Math.PI * k) ** 0.5;
      out.push(x + dir.x * k + (side.x * Math.cos(a) + up.x * Math.sin(a)) * r, y + dir.y * k + (side.y * Math.cos(a) + up.y * Math.sin(a)) * r, z + dir.z * k + (side.z * Math.cos(a) + up.z * Math.sin(a)) * r);
    }
    return out;
  }

  /** A new crooked way from one end to the other, with side arms that lead nowhere. */
  private shapeBolt(b: Bolt): void {
    const dir = new THREE.Vector3().subVectors(b.to, b.from);
    const length = dir.length();
    const main = crooked(b.from, b.to, b.jitter * Math.min(length, 7) * 2.2, 5);
    b.paths = [{ points: main, width: b.width * 3 }];
    if (length < 1.5) return;
    const arms = Math.min(5, Math.round(length * 0.45 * (0.5 + 0.5 * this.density)));
    dir.divideScalar(length);
    for (let i = 0; i < arms; i++) {
      const at = 2 + Math.floor(Math.random() * 27);
      const from = new THREE.Vector3(main[at * 3], main[at * 3 + 1], main[at * 3 + 2]);
      const to = new THREE.Vector3(between(-1, 1), between(-1, 0.7), between(-1, 1)).normalize().multiplyScalar(0.85).add(dir).normalize().multiplyScalar(Math.min(4.5, length * between(0.16, 0.42))).add(from);
      b.paths.push({ points: crooked(from, to, b.jitter * 3, 3), width: b.width * between(1.2, 2) });
    }
  }
}

/** A line broken in the middle again and again: 2^levels pieces. */
function crooked(from: THREE.Vector3, to: THREE.Vector3, sway: number, levels: number): number[] {
  const n = 2 ** levels;
  const p = new Array<number>((n + 1) * 3);
  p[0] = from.x; p[1] = from.y; p[2] = from.z;
  p[n * 3] = to.x; p[n * 3 + 1] = to.y; p[n * 3 + 2] = to.z;
  for (let step = n; step > 1; step /= 2, sway *= 0.56) for (let i = 0; i < n; i += step) for (let a = 0; a < 3; a++) {
    p[(i + step / 2) * 3 + a] = (p[i * 3 + a] + p[(i + step) * 3 + a]) / 2 + between(-sway, sway) * 0.5;
  }
  return p;
}
