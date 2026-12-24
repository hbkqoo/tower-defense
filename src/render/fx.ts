import * as THREE from 'three/webgpu';
import { float, mix, mx_noise_float, positionWorld, smoothstep, time, uniform, uv, vec3 } from 'three/tsl';
import type { Projectile, Zone } from '../sim/game';
import type { Kit } from './kit';
import { agedMaterial } from './kit';
import { Particles } from './particles';
import type { Quality } from './quality';
import { VOLUME_LAYER } from './stage';

const C = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
export const COLORS = {
  fire: C(6, 2.3, 0.4), ember: C(2, 0.62, 0.09), fireEnd: C(1.4, 0.1, 0.01), ice: C(0.9, 2.6, 4.2), iceEnd: C(0.1, 0.5, 1.2), storm: C(2.4, 1.7, 6), stormEnd: C(0.5, 0.15, 1.6), spark: C(5, 3.4, 1.6),
  dust: C(0.11, 0.095, 0.085), smoke: C(0.03, 0.026, 0.028), soul: C(0.4, 3.8, 2), hell: C(5, 0.5, 0.1), gold: C(4, 2.6, 0.7),
};

interface Ring { mesh: THREE.Mesh; t: number; life: number; r0: number; r1: number; peak: number; data: THREE.Vector4 }
interface Flash { light: THREE.PointLight; t: number; life: number; peak: number; owner: number }
interface Bolt { mesh: THREE.Mesh; t: number; life: number; from: THREE.Vector3; to: THREE.Vector3; width: number; jitter: number; next: number; wobble: Float32Array }
interface Shot { mesh: THREE.Object3D; from: THREE.Vector3; lastX: number; lastY: number; lastZ: number; kind: Projectile['kind']; acc: number }
/** left: seconds to fade out once the game is over and the zone itself no longer runs */
interface ZoneView { mesh: THREE.Mesh; zone: Zone; data: THREE.Vector4; acc: number; left: number | null }

const BOLT_POINTS = 18;

/** Everything short-lived: particles, shock rings, light flashes, lightning, projectiles, burning ground. */
export class Fx {
  readonly group = new THREE.Group();
  readonly glow: Particles;
  readonly smoke: Particles;
  shake = 0;
  private readonly rings: Ring[] = [];
  private readonly flashes: Flash[] = [];
  private readonly bolts: Bolt[] = [];
  private readonly shots = new Map<number, Shot>();
  private readonly free: Record<string, THREE.Object3D[]> = {};
  private readonly zones = new Map<number, ZoneView>();
  private readonly zonePool: THREE.Mesh[] = [];
  private readonly density: number;

  constructor(private readonly kit: Kit, q: Quality) {
    this.density = q.particles;
    this.glow = new Particles(Math.round(4200 * q.particles), true);
    this.smoke = new Particles(Math.round(900 * q.particles), false);
    this.group.add(this.glow.mesh, this.smoke.mesh);
    for (let i = 0; i < q.dynamicLights; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 14, 1.8);
      light.position.set(0, -20, 0);
      if (i < 4) light.layers.enable(VOLUME_LAYER);
      this.group.add(light);
      this.flashes.push({ light, t: 1, life: 1, peak: 0, owner: 0 });
    }
    const quad = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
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
    const boltMat = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const fade = (uniform(1) as any).onObjectUpdate(({ object }: any) => object.userData.fade ?? 1);
    const across = (uv() as any).y.sub(0.5).abs().mul(2);
    boltMat.colorNode = mix(vec3(1.6, 0.8, 5), vec3(7, 7.5, 10), smoothstep(0.45, 0.05, across)) as any;
    boltMat.opacityNode = smoothstep(1, 0.1, across).mul(fade);
    for (let i = 0; i < 30; i++) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BOLT_POINTS * 6), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(Array.from({ length: BOLT_POINTS }, (_, k) => [k / (BOLT_POINTS - 1), 0, k / (BOLT_POINTS - 1), 1]).flat()), 2));
      g.setIndex(Array.from({ length: BOLT_POINTS - 1 }, (_, k) => [k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2]).flat());
      const mesh = new THREE.Mesh(g, boltMat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 22;
      this.group.add(mesh);
      this.bolts.push({ mesh, t: 1, life: 0.2, from: new THREE.Vector3(), to: new THREE.Vector3(), width: 0.1, jitter: 0.4, next: 0, wobble: new Float32Array(BOLT_POINTS * 2) });
    }
    this.zoneMat = this.zoneMaterial();
  }

  private readonly zoneMat: THREE.Material;

  private ringMaterial(): THREE.Material {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const d = (uniform(new THREE.Vector4()) as any).onObjectUpdate(({ object }: any, self: any) => { self.value.copy(object.userData.fx); });
    const r = (uv() as any).sub(0.5).length().mul(2);
    const band = smoothstep(0.62, 0.93, r).mul(smoothstep(1, 0.95, r)).add(smoothstep(1, 0, r).mul(0.16));
    m.colorNode = d.xyz;
    m.opacityNode = band.mul(d.w);
    return m;
  }

  private zoneMaterial(): THREE.Material {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const d = (uniform(new THREE.Vector4()) as any).onObjectUpdate(({ object }: any, self: any) => { self.value.copy(object.userData.fx); });
    const r = (uv() as any).sub(0.5).length().mul(2);
    const p = positionWorld as any;
    const n = (mx_noise_float as any)(vec3(p.xz.mul(2.2), time.mul(1.2))).mul(0.6).add((mx_noise_float as any)(vec3(p.xz.mul(5.5), time.mul(2))).mul(0.4)).add(0.5);
    const edge = smoothstep(1, 0.55, r.add(n.sub(0.5).mul(0.35)));
    m.colorNode = mix(vec3(1.1, 0.07, 0.01), vec3(3, 0.95, 0.12), smoothstep(0.45, 0.95, n)) as any;
    m.opacityNode = edge.mul(smoothstep(0.25, 0.6, n)).mul(d.w).mul(float(0.9));
    return m;
  }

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

  ring(x: number, z: number, r0: number, r1: number, life: number, color: THREE.Color, peak = 1, y = 0.16): void {
    const r = this.rings.find((q) => q.t >= q.life);
    if (!r) return;
    Object.assign(r, { t: 0, life, r0, r1, peak });
    r.data.set(color.r, color.g, color.b, peak);
    r.mesh.position.set(x, y, z);
    r.mesh.visible = true;
  }

  burst(x: number, y: number, z: number, n: number, speed: number, color: THREE.Color, o: { size?: number; life?: number; gravity?: number; end?: THREE.Color; up?: number; alpha?: number; drag?: number } = {}): void {
    const count = Math.max(1, Math.round(n * this.density));
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.283;
      const u = Math.random() * 2 - 1;
      const s = speed * (0.35 + Math.random() * 0.65);
      const h = Math.sqrt(1 - u * u);
      this.glow.spawn({ x, y, z, vx: Math.cos(a) * h * s, vy: Math.abs(u) * s + (o.up ?? 0), vz: Math.sin(a) * h * s, life: (o.life ?? 0.6) * (0.6 + Math.random() * 0.7), size: (o.size ?? 0.2) * (0.6 + Math.random() * 0.8), endSize: 0.02, color, endColor: o.end, gravity: o.gravity ?? 6, drag: o.drag ?? 1.5, alpha: o.alpha ?? 1 });
    }
  }

  puff(x: number, y: number, z: number, n: number, spread: number, size: number, color = COLORS.dust, alpha = 0.4): void {
    for (let i = 0; i < Math.max(1, Math.round(n * this.density)); i++) {
      const a = Math.random() * 6.283;
      this.smoke.spawn({ x: x + Math.cos(a) * spread * 0.3, y: y + Math.random() * 0.3, z: z + Math.sin(a) * spread * 0.3, vx: Math.cos(a) * spread, vy: 0.5 + Math.random() * 0.9, vz: Math.sin(a) * spread, life: 0.9 + Math.random() * 0.9, size, endSize: size * 2.6, color, alpha, drag: 2, fadeIn: 0.08 });
    }
  }

  lightning(from: THREE.Vector3, to: THREE.Vector3, width: number, life = 0.24, jitter = 0.14): void {
    const b = this.bolts.find((q) => q.t >= q.life);
    if (!b) return;
    b.from.copy(from);
    b.to.copy(to);
    Object.assign(b, { t: 0, life, width, jitter, next: 0 });
    b.mesh.visible = true;
  }

  explosion(x: number, z: number, r: number, big: boolean): void {
    this.burst(x, 0.4, z, big ? 90 : 42, big ? 11 : 7.5, COLORS.fire, { size: big ? 0.5 : 0.36, life: 0.65, end: COLORS.fireEnd, gravity: 9, drag: 2.4 });
    this.burst(x, 0.5, z, big ? 26 : 12, 2.4, COLORS.fire, { size: big ? 2.4 : 1.5, life: 0.4, end: COLORS.fireEnd, gravity: -1.5, alpha: 0.22, drag: 3 });
    this.puff(x, 0.4, z, big ? 20 : 10, r * 0.9, big ? 1.5 : 1, COLORS.smoke, 0.5);
    this.ring(x, z, 0.4, r * 1.15, 0.4, COLORS.fire, 0.35);
    this.flash(x, 3, z, COLORS.fire, big ? 300 : 130, big ? 0.55 : 0.38, big ? 22 : 15);
    this.shake = Math.min(1, this.shake + (big ? 0.42 : 0.12));
  }

  // ---- projectiles -------------------------------------------------------
  private model(kind: Projectile['kind']): THREE.Object3D {
    const pooled = this.free[kind]?.pop();
    if (pooled) { pooled.visible = true; return pooled; }
    const mesh = (this.prototypes[kind] ??= this.makeModel(kind)).clone();
    this.group.add(mesh);
    return mesh;
  }
  private readonly prototypes: Partial<Record<Projectile['kind'], THREE.Mesh>> = {};

  /** One of each effect, for drawing once behind the title screen. */
  samples(): THREE.Object3D[] {
    const shots = (['bolt', 'heavybolt', 'ice', 'rock', 'meteor'] as const).map((k) => (this.prototypes[k] ??= this.makeModel(k)).clone());
    const discs = [this.rings[0].mesh, new THREE.Mesh(this.rings[0].mesh.geometry, this.zoneMat)].map((m) => { const c = m.clone(); c.userData = { fx: new THREE.Vector4(0, 0, 0, 1) }; return c; });
    const all: THREE.Object3D[] = [...shots, ...discs, this.bolts[0].mesh.clone()];
    for (const o of all) o.visible = true;
    return all;
  }

  private makeModel(kind: Projectile['kind']): THREE.Mesh {
    let mesh: THREE.Mesh;
    if (kind === 'bolt' || kind === 'heavybolt') {
      const { geometry, atlas } = this.kit.merged('Adventures/arrow');
      geometry.computeBoundingBox();
      const b = geometry.boundingBox!;
      const size = b.getSize(new THREE.Vector3());
      const c = b.getCenter(new THREE.Vector3());
      geometry.translate(-c.x, -c.y, -c.z);
      // the arrow model points along its longest axis; turn it to +z
      if (size.y >= size.x && size.y >= size.z) geometry.rotateX(-Math.PI / 2);
      else if (size.x > size.z) geometry.rotateY(Math.PI / 2);
      mesh = new THREE.Mesh(geometry, agedMaterial(this.kit.map(atlas), { saturation: 0.2, moss: 0, grime: 0.3 }));
      mesh.scale.setScalar(kind === 'bolt' ? 1.1 : 2.2);
    } else if (kind === 'ice') {
      const m = new THREE.MeshStandardNodeMaterial({ color: 0x9fdcff, roughness: 0.15 });
      m.emissiveNode = vec3(0.5, 1.7, 2.8);
      mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.24).scale(1, 1, 2.1), m);
    } else {
      const { geometry } = this.kit.merged('Medieval/projectile_catapult');
      const m = new THREE.MeshStandardNodeMaterial({ color: 0x241a18, roughness: 0.9 });
      const n = (mx_noise_float as any)((positionWorld as any).mul(5)).mul(0.5).add(0.5);
      m.emissiveNode = vec3(6, 1.7, 0.2).mul(smoothstep(0.45, 0.75, n)) as any;
      mesh = new THREE.Mesh(geometry, m);
      mesh.scale.setScalar(kind === 'meteor' ? 6 : 3.4);
    }
    mesh.castShadow = kind !== 'ice';
    return mesh;
  }

  launch(p: Projectile, muzzle: THREE.Vector3): void {
    this.shots.set(p.id, { mesh: this.model(p.kind), from: muzzle.clone(), lastX: muzzle.x, lastY: muzzle.y, lastZ: muzzle.z, kind: p.kind, acc: 0 });
  }

  private updateShots(dt: number, live: Projectile[]): void {
    const alive = new Set<number>();
    for (const p of live) {
      const s = this.shots.get(p.id);
      if (!s) continue;
      alive.add(p.id);
      const k = Math.min(1, p.t / p.duration);
      const lob = s.kind === 'rock' || s.kind === 'meteor';
      const x = s.from.x + (p.tx - s.from.x) * k;
      const z = s.from.z + (p.tz - s.from.z) * k;
      const endY = lob ? 0.3 : 1.15;
      const y = s.from.y + (endY - s.from.y) * k + (lob ? 4 * k * (1 - k) * (s.kind === 'meteor' ? 7 : 4) : 0);
      s.mesh.position.set(x, y, z);
      if (lob) { s.mesh.rotation.x += dt * 7; s.mesh.rotation.z += dt * 4; }
      else if (Math.hypot(x - s.lastX, y - s.lastY, z - s.lastZ) > 1e-3) s.mesh.lookAt(2 * x - s.lastX, 2 * y - s.lastY, 2 * z - s.lastZ);
      s.acc += dt * (lob ? 180 : 120) * this.density;
      for (; s.acc >= 1; s.acc--) {
        const u = Math.random();
        const px = s.lastX + (x - s.lastX) * u;
        const py = s.lastY + (y - s.lastY) * u;
        const pz = s.lastZ + (z - s.lastZ) * u;
        if (lob) this.glow.spawn({ x: px, y: py, z: pz, vx: (Math.random() - 0.5) * 0.8, vy: 0.4, vz: (Math.random() - 0.5) * 0.8, life: 0.5, size: s.kind === 'meteor' ? 1.1 : 0.7, endSize: 0.1, color: COLORS.fire, endColor: COLORS.fireEnd, alpha: 0.55 });
        else if (s.kind === 'ice') this.glow.spawn({ x: px, y: py, z: pz, life: 0.4, size: 0.4, endSize: 0.05, color: COLORS.ice, endColor: COLORS.iceEnd, alpha: 0.6 });
        else this.glow.spawn({ x: px, y: py, z: pz, life: 0.16, size: s.kind === 'heavybolt' ? 0.34 : 0.16, endSize: 0.02, color: COLORS.spark, alpha: 0.35 });
      }
      if (lob && dt > 0) this.flash(x, y, z, COLORS.fire, 48, 0.1, 11, p.id);
      s.lastX = x; s.lastY = y; s.lastZ = z;
    }
    for (const [id, s] of this.shots) if (!alive.has(id)) { s.mesh.visible = false; (this.free[s.kind] ??= []).push(s.mesh); this.shots.delete(id); }
  }

  // ---- burning ground ----------------------------------------------------
  addZone(zone: Zone): void {
    const mesh = this.zonePool.pop() ?? new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), this.zoneMat);
    mesh.renderOrder = 5;
    mesh.scale.setScalar(zone.r * 1.15);
    mesh.position.set(zone.x, 0.13 + (zone.id % 5) * 0.006, zone.z);
    const data = new THREE.Vector4(0, 0, 0, 0);
    mesh.userData.fx = data;
    this.group.add(mesh);
    this.zones.set(zone.id, { mesh, zone, data, acc: 0, left: null });
  }

  /** The game is over: nothing may hang in the air until the next one starts. */
  retire(): void {
    for (const s of this.shots.values()) { s.mesh.visible = false; (this.free[s.kind] ??= []).push(s.mesh); }
    this.shots.clear();
    for (const z of this.zones.values()) z.left = Math.min(1, z.zone.t);
  }

  clear(): void {
    for (const f of this.flashes) { f.t = f.life; f.light.intensity = 0; }
    for (const r of this.rings) { r.t = r.life; r.mesh.visible = false; }
    for (const b of this.bolts) { b.t = b.life; b.mesh.visible = false; }
    this.glow.clear();
    this.smoke.clear();
    for (const s of this.shots.values()) { s.mesh.visible = false; (this.free[s.kind] ??= []).push(s.mesh); }
    this.shots.clear();
    for (const z of this.zones.values()) { this.group.remove(z.mesh); this.zonePool.push(z.mesh); }
    this.zones.clear();
    this.shake = 0;
  }

  update(dt: number, camera: THREE.Camera, projectiles: Projectile[]): void {
    this.updateShots(dt, projectiles);
    for (const f of this.flashes) { f.t += dt; f.light.intensity = this.flashLevel(f); }
    for (const r of this.rings) {
      if (r.t >= r.life) continue;
      r.t += dt;
      const k = Math.min(1, r.t / r.life);
      r.mesh.scale.setScalar(r.r0 + (r.r1 - r.r0) * (1 - (1 - k) ** 2.4));
      r.data.w = r.peak * (1 - k);
      if (k >= 1) r.mesh.visible = false;
    }
    for (const b of this.bolts) {
      if (b.t >= b.life) continue;
      b.t += dt;
      b.next -= dt;
      if (b.next <= 0) { b.next = 0.045; for (let i = 0; i < b.wobble.length; i++) b.wobble[i] = Math.random() * 2 - 1; }
      this.shapeBolt(b, camera);
      b.mesh.userData.fade = Math.max(0, 1 - (b.t / b.life) ** 2);
      if (b.t >= b.life) b.mesh.visible = false;
    }
    for (const [id, z] of this.zones) {
      if (z.left !== null) z.left -= dt;
      const t = z.left ?? z.zone.t;
      z.data.w = Math.max(0, Math.min(1, t * 1.5, (z.zone.total - z.zone.t) * 5 + 0.1));
      z.acc += dt * 20 * this.density;
      while (z.acc >= 1) {
        z.acc--;
        const a = Math.random() * 6.283;
        const r = Math.sqrt(Math.random()) * z.zone.r * 0.9;
        this.glow.spawn({ x: z.zone.x + Math.cos(a) * r, y: 0.15, z: z.zone.z + Math.sin(a) * r, vy: 1.3 + Math.random() * 1.5, life: 0.5, size: 0.7, endSize: 0.08, color: COLORS.ember, endColor: COLORS.fireEnd, alpha: 0.4 });
      }
      if (t > 0.2 && dt > 0) this.flash(z.zone.x, 2.4, z.zone.z, COLORS.fire, 34 + Math.random() * 10, 0.12, 10, id);
      if (t <= 0) { this.group.remove(z.mesh); this.zonePool.push(z.mesh); this.zones.delete(id); }
    }
    this.glow.update(dt);
    this.smoke.update(dt);
    this.shake *= Math.exp(-5.5 * dt);
  }

  private shapeBolt(b: Bolt, camera: THREE.Camera): void {
    const dir = new THREE.Vector3().subVectors(b.to, b.from);
    const len = dir.length();
    const mid = new THREE.Vector3().addVectors(b.from, b.to).multiplyScalar(0.5);
    const side = new THREE.Vector3().crossVectors(dir, new THREE.Vector3().subVectors(camera.position, mid)).normalize();
    const up = new THREE.Vector3().crossVectors(dir, side).normalize();
    const pos = b.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const p = new THREE.Vector3();
    for (let i = 0; i < BOLT_POINTS; i++) {
      const k = i / (BOLT_POINTS - 1);
      const env = Math.min(1, Math.min(k, 1 - k) * 6) * b.jitter * Math.min(len, 6);
      p.copy(b.from).addScaledVector(dir, k).addScaledVector(side, b.wobble[i * 2] * env).addScaledVector(up, b.wobble[i * 2 + 1] * env);
      pos.setXYZ(i * 2, p.x - side.x * b.width, p.y - side.y * b.width, p.z - side.z * b.width);
      pos.setXYZ(i * 2 + 1, p.x + side.x * b.width, p.y + side.y * b.width, p.z + side.z * b.width);
    }
    pos.needsUpdate = true;
  }
}
