import * as THREE from 'three/webgpu';
import { float, mix, mx_noise_float, normalView, positionViewDirection, positionWorld, saturation, smoothstep, texture, time, uniform, uv, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TOWER_KINDS, type TowerKind } from '../sim/config';
import type { Tower } from '../sim/game';
import { PADS } from '../sim/level';
import { COLORS, type Fx } from './fx';
import type { Kit } from './kit';

export const ACCENT: Record<TowerKind, number> = { ballista: 0xb8322a, catapult: 0xd9691e, frost: 0x3aa6e8, storm: 0x7d4be0 };
const PAD_TOP = 0.34;

interface View {
  tower: Tower | null; root: THREE.Group; turret: THREE.Object3D | null; arm: THREE.Object3D | null; spin: { o: THREE.Object3D; speed: number; bob: number; y: number }[];
  muzzle: THREE.Vector3; built: number; recoil: number; fx: THREE.Vector4; yaw: number; key: string;
}

/** Merges everything that moves together and looks the same into one mesh; otherwise a tower costs a dozen draw calls in each of nine passes. */
function compact(node: THREE.Object3D, moving: Set<THREE.Object3D>): void {
  node.updateMatrixWorld(true);
  const inverse = node.matrixWorld.clone().invert();
  const groups = new Map<string, { material: THREE.Material; shadow: boolean; geometries: THREE.BufferGeometry[] }>();
  const found: THREE.Mesh[] = [];
  const walk = (o: THREE.Object3D): void => {
    if (o !== node && moving.has(o)) { compact(o, moving); return; }
    if ((o as THREE.Mesh).isMesh && o !== node) found.push(o as THREE.Mesh);
    for (const c of o.children) walk(c);
  };
  walk(node);
  if (found.length < 2) return;
  for (const m of found) {
    const material = m.material as THREE.Material;
    const key = `${material.uuid}/${m.castShadow}`;
    const slot = groups.get(key) ?? { material, shadow: m.castShadow, geometries: [] };
    slot.geometries.push((m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(inverse.clone().multiply(m.matrixWorld)));
    groups.set(key, slot);
  }
  for (const m of found) m.removeFromParent();
  for (const { material, shadow, geometries } of groups.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
    mesh.castShadow = mesh.receiveShadow = shadow;
    node.add(mesh);
  }
}

/** Tower models: KayKit masonry plus procedural crystals, coils and orbs. */
export class TowerViews {
  readonly group = new THREE.Group();
  private readonly views = new Map<number, View>();
  private readonly pads: THREE.Mesh[] = [];
  private readonly range: THREE.Mesh;
  private readonly rangeData = new THREE.Vector4(1, 0.8, 0.5, 0);
  private ghost: View | null = null;
  private readonly templates = new Map<string, View>();
  private readonly metals = new Map<string, THREE.MeshStandardNodeMaterial>();

  constructor(private readonly kit: Kit, private readonly fx: Fx) {
    const ringGeo = new THREE.PlaneGeometry(3.1, 3.1).rotateX(-Math.PI / 2);
    const mat = this.runeMaterial();
    PADS.forEach((p, i) => {
      const m = new THREE.Mesh(ringGeo, mat);
      m.position.set(p.x, PAD_TOP + 0.03, p.z);
      m.userData.fx = new THREE.Vector4(0, 0, 0, 0);
      m.userData.pad = i;
      m.renderOrder = 4;
      this.pads.push(m);
      this.group.add(m);
    });
    this.range = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), this.rangeMaterial());
    this.range.userData.fx = this.rangeData;
    this.range.visible = false;
    this.range.renderOrder = 7;
    this.group.add(this.range);
  }

  private objectVec(): any {
    return (uniform(new THREE.Vector4()) as any).onObjectUpdate(({ object }: any, self: any) => { self.value.copy(object.userData.fx); });
  }

  /** fx.x = hover 0..1, fx.y = selected 0..1, fx.z = occupied 0..1 */
  private runeMaterial(): THREE.Material {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const d = this.objectVec();
    const p = (uv() as any).sub(0.5).mul(2);
    const r = p.length();
    const a = p.y.atan(p.x);
    const ring = smoothstep(0.03, 0, r.sub(0.8).abs()).add(smoothstep(0.02, 0, r.sub(0.56).abs()).mul(0.7));
    const ticks = smoothstep(0.75, 0.95, a.mul(12).add(time.mul(0.35)).sin()).mul(smoothstep(0.57, 0.6, r)).mul(smoothstep(0.78, 0.74, r));
    const pulse = time.mul(1.6).sin().mul(0.18).add(0.55);
    const strength = mix(pulse, float(0), d.z).add(d.x.mul(1.3)).add(d.y.mul(1.7));
    m.colorNode = mix(vec3(0.25, 0.75, 1.0), vec3(3.2, 1.7, 0.5), d.x.max(d.y)) as any;
    m.opacityNode = ring.add(ticks).add(smoothstep(0.8, 0, r).mul(0.12)).mul(strength).clamp(0, 1) as any;
    return m;
  }

  private rangeMaterial(): THREE.Material {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false });
    const d = this.objectVec();
    const r = (uv() as any).sub(0.5).length().mul(2);
    const w = (r.fwidth as any)().mul(1.6);
    const line = smoothstep(float(1).sub(w.mul(3)), float(1).sub(w), r).mul(smoothstep(1, float(1).sub(w.mul(0.5)), r));
    m.colorNode = d.xyz;
    m.opacityNode = line.mul(0.85).add(smoothstep(0.2, 1, r).mul(smoothstep(1, 0.995, r)).mul(0.13)).mul(d.w) as any;
    return m;
  }

  // ---- materials ---------------------------------------------------------
  private stone(atlas: string, kind: TowerKind, level: number, power: any): THREE.Material {
    const m = new THREE.MeshStandardNodeMaterial();
    const raw = (texture(this.kit.map(atlas)) as any).rgb;
    const blue = smoothstep(0.04, 0.16, raw.b.sub(raw.r.max(raw.g.mul(0.85))));
    const n = (mx_noise_float as any)((positionWorld as any).mul(2.1)).mul(0.5).add(0.5);
    const body = (saturation(raw, float(0.42)) as any).mul(vec3(0.6, 0.6, 0.68)).mul(mix(float(0.55), float(1), smoothstep(0, 1.8, (positionWorld as any).y))).mul(mix(float(0.7), float(1), n));
    const accent = new THREE.Color(ACCENT[kind]);
    m.colorNode = mix(body, vec3(accent.r, accent.g, accent.b).mul(raw.b.mul(1.1)), blue);
    m.roughness = 0.8;
    m.emissiveNode = vec3(accent.r, accent.g, accent.b).mul(blue).mul(0.12 + level * 0.14).mul(power);
    return m;
  }
  private metal(color = 0x3b3640, rough = 0.38): THREE.MeshStandardNodeMaterial {
    let m = this.metals.get(`${color}/${rough}`);
    if (!m) this.metals.set(`${color}/${rough}`, (m = new THREE.MeshStandardNodeMaterial({ color, roughness: rough, metalness: 0.8, flatShading: true })));
    return m;
  }

  private crystal(power: any, hot = 1): THREE.Material {
    const m = new THREE.MeshStandardNodeMaterial({ color: 0x8fd4ff, roughness: 0.12, metalness: 0.05, flatShading: true });
    const f = (normalView as any).dot(positionViewDirection).clamp(0, 1);
    m.emissiveNode = mix(vec3(0.5, 1.9, 3.4), vec3(0.02, 0.28, 0.75), f.pow(0.7)).mul(0.85 * hot).mul(power) as any;
    return m;
  }
  private energy(power: any, a: [number, number, number], b: [number, number, number]): THREE.Material {
    const m = new THREE.MeshBasicNodeMaterial();
    const n = (mx_noise_float as any)((positionWorld as any).mul(3.2).add(vec3(0, time.mul(2.2), time.mul(1.1)))).mul(0.5).add(0.5);
    m.colorNode = mix(vec3(...a), vec3(...b), smoothstep(0.45, 0.72, n)).mul(mix(float(0.12), float(1), power)) as any;
    return m;
  }

  private mesh(geometry: THREE.BufferGeometry, material: THREE.Material, y = 0, shadow = true): THREE.Mesh {
    const m = new THREE.Mesh(geometry, material);
    m.position.y = y;
    m.castShadow = m.receiveShadow = shadow;
    return m;
  }

  // ---- model assembly ----------------------------------------------------
  /** A copy of the finished model; geometry and materials are shared between all towers of the same type. */
  private create(kind: TowerKind, level: number, branch: 'a' | 'b' | null): View {
    const key = `${kind}/${level}/${branch ?? ''}`;
    let t = this.templates.get(key);
    if (!t) {
      t = this.assemble(kind, level, branch);
      if (t.turret) t.turret.name = 'turret';
      if (t.arm) t.arm.name = 'arm';
      t.spin.forEach((s, i) => { s.o.name = `spin${i}`; });
      compact(t.root, new Set([t.turret, t.arm, ...t.spin.map((s) => s.o)].filter((o) => o !== null)));
      this.templates.set(key, t);
    }
    const root = t.root.clone(true);
    const fx = new THREE.Vector4(1, 0, 0, 0);
    root.traverse((o) => { o.userData = { fx }; });
    const find = (name: string) => root.getObjectByName(name) ?? null;
    return { ...t, root, fx, turret: find('turret'), arm: find('arm'), spin: t.spin.map((s, i) => ({ ...s, o: find(`spin${i}`)! })), muzzle: t.muzzle.clone() };
  }

  /** One of every model, to be drawn once while the title is up so that no shader is compiled during a fight. */
  samples(): THREE.Object3D[] {
    return TOWER_KINDS.flatMap((k) => ([[1, null], [2, null], [3, 'a'], [3, 'b']] as [number, 'a' | 'b' | null][]).map(([l, b]) => this.create(k, l, b).root));
  }

  private assemble(kind: TowerKind, level: number, branch: 'a' | 'b' | null): View {
    const root = new THREE.Group();
    const power = this.objectVec().x;
    const v: View = { tower: null, root, turret: null, arm: null, spin: [], muzzle: new THREE.Vector3(0, 4, 0), built: 0, recoil: 0, fx: new THREE.Vector4(), yaw: 0, key: '' };
    const S = 2.25;
    const grow = 1 + (level - 1) * 0.09;
    const tower = (name: string, filter?: (n: string) => boolean): THREE.Mesh[] => this.kit.get(name).filter((p) => !filter || filter(p.name)).map((p) => {
      const m = this.mesh(p.geometry, this.stone(p.atlas, kind, level, power));
      m.scale.setScalar(S);
      return m;
    });
    const body = new THREE.Group();
    body.scale.set(1, grow, 1);
    root.add(body);
    const top = 1.32 * S * grow;

    if (kind === 'catapult') {
      const parts = this.kit.get('Medieval/building_tower_catapult_blue');
      body.add(...tower('Medieval/building_tower_catapult_blue', (n) => n.startsWith('building')));
      const turret = new THREE.Group();
      const pivot = parts.find((p) => p.name.startsWith('catapult_turret'))!.origin;
      turret.position.set(pivot.x * S, pivot.y * S * grow, pivot.z * S);
      const size = S * (1 + (level - 1) * 0.16);
      const add = (prefix: string, parent: THREE.Object3D, origin: THREE.Vector3) => {
        for (const p of parts.filter((q) => q.name.startsWith(prefix))) {
          const m = this.mesh(p.geometry.clone().translate(-origin.x, -origin.y, -origin.z), this.stone(p.atlas, kind, level, power));
          m.scale.setScalar(size);
          parent.add(m);
        }
      };
      add('catapult_turret', turret, pivot);
      const arm = new THREE.Group();
      const ap = parts.find((p) => p.name.startsWith('catapult_arm'))!.origin;
      arm.position.set((ap.x - pivot.x) * size, (ap.y - pivot.y) * size, (ap.z - pivot.z) * size);
      add('catapult_arm', arm, ap);
      turret.add(arm);
      root.add(turret);
      v.turret = turret;
      v.arm = arm;
      if (level >= 2) for (let i = 0; i < (level === 3 ? 6 : 3); i++) {
        const a = (i / (level === 3 ? 6 : 3)) * 6.283 + 0.5;
        const coal = this.mesh(new THREE.DodecahedronGeometry(0.2 + level * 0.03), this.energy(power, [1.2, 0.08, 0.01], [6, 1.8, 0.25]), top - 0.02, false);
        coal.position.x = Math.cos(a) * 0.92;
        coal.position.z = Math.sin(a) * 0.92;
        root.add(coal);
      }
      if (branch === 'b') root.add(...this.spikes(top, power));
      v.muzzle.set(0, top + 1.4, 0);
      return v;
    }

    body.add(...tower('Medieval/building_tower_base_blue'));
    if (kind === 'ballista') {
      const { geometry: held, atlas } = this.kit.merged('Adventures/crossbow_2handed');
      held.computeBoundingBox();
      const mid = held.boundingBox!.getCenter(new THREE.Vector3());
      const geometry = held.clone().translate(-mid.x, 0, 0.12 - mid.z); // the model's origin is its grip; mount it by the middle
      const turret = new THREE.Group();
      turret.position.y = top + 0.62;
      const size = branch === 'a' ? 3.1 : level === 1 ? 1.95 : level === 2 ? 2.4 : 1.9;
      const offsets = branch === 'b' ? [[-0.6, 0], [0.6, 0], [0, 0.55]] : [[0, 0]];
      for (const [ox, oy] of offsets) {
        const m = this.mesh(geometry, this.stone(atlas, kind, level, power));
        m.scale.setScalar(size);
        m.position.set(ox, oy, 0);
        turret.add(m);
      }
      root.add(turret);
      root.add(this.mesh(new THREE.CylinderGeometry(0.28, 0.5, 0.8, 8), this.metal(), top + 0.25));
      if (branch === 'a') root.add(...this.spikes(top, power));
      v.turret = turret;
      v.muzzle.set(0, top + 0.8, 0);
    } else if (kind === 'frost') {
      const mat = this.crystal(power, branch === 'b' ? 1.35 : 1);
      const shard = (h: number, w: number) => new THREE.OctahedronGeometry(1, 0).scale(w, h, w);
      const n = [0, 4, 6, 7][level];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283;
        const s = this.mesh(shard(0.62 + (i % 2) * 0.22 + level * 0.07, 0.2), mat, top + 0.35);
        s.position.x = Math.cos(a) * 0.62;
        s.position.z = Math.sin(a) * 0.62;
        s.rotation.set(Math.sin(a) * 0.45, a, -Math.cos(a) * 0.45);
        root.add(s);
      }
      const heart = this.mesh(shard(branch === 'b' ? 1.55 : 0.75 + level * 0.12, branch === 'b' ? 0.62 : 0.36), mat, top + (branch === 'b' ? 2.2 : 1.7));
      root.add(heart);
      v.spin.push({ o: heart, speed: 0.9, bob: 0.14, y: heart.position.y });
      if (branch === 'a') {
        const halo = new THREE.Group();
        halo.position.y = top + 1.6;
        for (let i = 0; i < 9; i++) {
          const s = this.mesh(shard(0.3, 0.1), mat);
          s.position.set(Math.cos((i / 9) * 6.283) * 1.5, Math.sin(i * 2.4) * 0.3, Math.sin((i / 9) * 6.283) * 1.5);
          halo.add(s);
        }
        root.add(halo);
        v.spin.push({ o: halo, speed: -1.7, bob: 0.1, y: halo.position.y });
      }
      v.muzzle.set(0, heart.position.y, 0);
    } else {
      const rings = level + 1;
      for (let i = 0; i < rings; i++) {
        const t = this.mesh(new THREE.TorusGeometry(0.72 - i * 0.12, 0.09, 6, 16).rotateX(Math.PI / 2), this.metal(0x54486a, 0.3), top + 0.25 + i * 0.38);
        root.add(t);
      }
      root.add(this.mesh(new THREE.CylinderGeometry(0.12, 0.26, rings * 0.4 + 0.5, 8), this.metal(), top + rings * 0.19 + 0.1));
      const r = branch === 'a' ? 0.72 : 0.36 + level * 0.06;
      const orb = this.mesh(new THREE.IcosahedronGeometry(r, 3), this.energy(power, [0.5, 0.15, 1.8], [3.4, 2.8, 7]), top + rings * 0.38 + 0.55 + r * 0.5, false);
      root.add(orb);
      v.spin.push({ o: orb, speed: 1.4, bob: 0.08, y: orb.position.y });
      if (branch === 'a') for (const [tilt, speed] of [[0.5, 1.8], [-0.7, -1.3]]) {
        const hoop = new THREE.Group();
        hoop.position.y = orb.position.y;
        const t = this.mesh(new THREE.TorusGeometry(1.12, 0.05, 6, 28), this.metal(0x8a78c0, 0.25));
        t.rotation.x = Math.PI / 2 + tilt;
        hoop.add(t);
        root.add(hoop);
        v.spin.push({ o: hoop, speed, bob: 0, y: hoop.position.y });
      }
      if (branch === 'b') for (let i = 0; i < 4; i++) {
        const a = (i / 4) * 6.283 + 0.785;
        const rod = this.mesh(new THREE.ConeGeometry(0.12, 2.6, 5), this.metal(0x6b5c90, 0.25), top + 1.1);
        rod.position.x = Math.cos(a) * 0.85;
        rod.position.z = Math.sin(a) * 0.85;
        rod.rotation.set(-Math.sin(a) * 0.16, 0, Math.cos(a) * 0.16);
        root.add(rod);
      }
      v.muzzle.set(0, orb.position.y, 0);
    }
    return v;
  }

  private spikes(top: number, power: any): THREE.Mesh[] {
    const mat = new THREE.MeshStandardNodeMaterial({ color: 0x2a262c, roughness: 0.35, metalness: 0.8, flatShading: true });
    mat.emissiveNode = vec3(0.5, 0.06, 0.02).mul(power).mul(0.35) as any;
    return Array.from({ length: 6 }, (_, i) => {
      const a = (i / 6) * 6.283;
      const s = this.mesh(new THREE.ConeGeometry(0.13, 0.85, 5), mat, top - 0.3);
      s.position.x = Math.cos(a) * 1.2;
      s.position.z = Math.sin(a) * 1.2;
      s.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
      return s;
    });
  }

  // ---- lifecycle ---------------------------------------------------------
  place(t: Tower, upgraded: boolean): void {
    const old = this.views.get(t.id);
    if (old) this.discard(old.root);
    const v = this.create(t.kind, t.level, t.branch);
    v.tower = t;
    v.built = upgraded ? 0.55 : 0;
    v.yaw = old?.yaw ?? Math.atan2(t.aimX - t.x, t.aimZ - t.z);
    v.root.position.set(t.x, PAD_TOP, t.z);
    this.views.set(t.id, v);
    this.group.add(v.root);
    const c = new THREE.Color(ACCENT[t.kind]).multiplyScalar(4);
    this.fx.puff(t.x, 0.3, t.z, upgraded ? 8 : 18, 2.6, 1.1);
    this.fx.ring(t.x, t.z, 0.5, upgraded ? 2.7 : 2.2, 0.55, c, 0.4, 0.42);
    if (upgraded) { this.fx.burst(t.x, 2.4, t.z, 46, 5, c, { size: 0.24, life: 0.9, gravity: 2, up: 2 }); this.fx.flash(t.x, 4.5, t.z, c, 150, 0.7); }
  }

  remove(t: Tower): void {
    const v = this.views.get(t.id);
    if (!v) return;
    this.discard(v.root);
    this.views.delete(t.id);
    this.fx.puff(t.x, 0.6, t.z, 22, 2.8, 1.3);
    this.fx.burst(t.x, 1.2, t.z, 24, 4, COLORS.gold, { size: 0.14, life: 0.9 });
  }

  /** The renderer remembers every object it has drawn until that object says it is gone. */
  private discard(root: THREE.Object3D): void { this.group.remove(root); root.traverse((o) => o.dispose()); }

  clear(): void { for (const v of this.views.values()) this.discard(v.root); this.views.clear(); this.preview(null, null, 0); }

  muzzle(t: Tower): THREE.Vector3 {
    const v = this.views.get(t.id);
    return v ? v.muzzle.clone().add(v.root.position) : new THREE.Vector3(t.x, 4, t.z);
  }

  fired(t: Tower): void { const v = this.views.get(t.id); if (v) v.recoil = 1; }

  // ---- interaction feedback ----------------------------------------------
  setPads(hover: number, selected: number, occupied: (pad: number) => boolean): void {
    this.pads.forEach((m, i) => { const d = m.userData.fx as THREE.Vector4; d.x += ((i === hover ? 1 : 0) - d.x) * 0.25; d.y += ((i === selected ? 1 : 0) - d.y) * 0.25; d.z = occupied(i) ? 1 : 0; });
  }

  showRange(at: { x: number; z: number } | null, radius = 0, color = 0xffd9a0): void {
    this.range.visible = !!at;
    if (!at) return;
    this.range.position.set(at.x, 0.5, at.z);
    this.range.scale.setScalar(radius);
    const c = new THREE.Color(color);
    this.rangeData.set(c.r, c.g, c.b, 1);
  }

  /** Translucent-looking preview of a tower on an empty pad. */
  preview(pad: number | null, kind: TowerKind | null, level: number): void {
    const key = pad === null || !kind ? '' : `${pad}/${kind}/${level}`;
    if ((this.ghost?.key ?? '') === key) return;
    if (this.ghost) this.discard(this.ghost.root);
    this.ghost = null;
    if (pad === null || !kind) return;
    const v = this.create(kind, level, null);
    v.key = key;
    const m = this.ghostMaterials[kind] ??= this.ghostMaterial(kind);
    v.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { (o as THREE.Mesh).material = m; o.castShadow = false; } });
    v.root.position.set(PADS[pad].x, PAD_TOP, PADS[pad].z);
    this.ghost = v;
    this.group.add(v.root);
  }

  private readonly ghostMaterials: Partial<Record<TowerKind, THREE.Material>> = {};
  private ghostMaterial(kind: TowerKind): THREE.Material {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
    const c = new THREE.Color(ACCENT[kind]);
    const f = (normalView as any).dot(positionViewDirection).clamp(0, 1).oneMinus();
    m.colorNode = vec3(c.r, c.g, c.b).mul(1.6);
    m.opacityNode = f.pow(1.3).mul(0.8).add(0.1);
    return m;
  }

  update(dt: number, now: number): void {
    for (const v of this.views.values()) {
      const t = v.tower!;
      v.built = Math.min(1, v.built + dt * 2.2);
      const k = v.built;
      const pop = k >= 1 ? 1 : 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2; // ease-out-back
      v.root.scale.set(1, Math.max(0.02, pop), 1);
      const off = t.disabledT > 0;
      v.fx.x += ((off ? 0.04 : 1) - v.fx.x) * Math.min(1, dt * 8);
      if (off && Math.random() < dt * 26) this.fx.glow.spawn({ x: t.x + (Math.random() - 0.5) * 2, y: 1 + Math.random() * 3.4, z: t.z + (Math.random() - 0.5) * 2, vy: 0.8, life: 0.8, size: 0.36, endSize: 0.05, color: COLORS.hell, alpha: 0.45 });
      if (v.turret) {
        const want = Math.atan2(t.aimX - t.x, t.aimZ - t.z);
        const d = Math.atan2(Math.sin(want - v.yaw), Math.cos(want - v.yaw));
        if (!off) v.yaw += d * (1 - Math.exp(-13 * dt));
        v.turret.rotation.y = v.yaw;
        if (!v.arm) { v.turret.position.x = -Math.sin(v.yaw) * v.recoil * 0.28; v.turret.position.z = -Math.cos(v.yaw) * v.recoil * 0.28; }
      }
      if (v.arm) v.arm.rotation.x = v.recoil * 1.25;
      v.recoil *= Math.exp(-(v.arm ? 3.2 : 9) * dt);
      for (const s of v.spin) { if (!off) s.o.rotation.y += s.speed * dt * (1 + v.recoil * 3); s.o.position.y = s.y + Math.sin(now * 1.8 + t.id) * s.bob; }
      if (off) continue;
      if (t.kind === 'frost' && Math.random() < dt * (t.stats.aura ? 46 : 8)) {
        const r = t.stats.aura ? t.stats.range * Math.sqrt(Math.random()) : 1.1;
        const a = Math.random() * 6.283;
        this.fx.glow.spawn({ x: t.x + Math.cos(a) * r, y: t.stats.aura ? 2.6 : v.muzzle.y + 0.6, z: t.z + Math.sin(a) * r, vx: -Math.sin(a) * 1.6, vy: -0.9, vz: Math.cos(a) * 1.6, life: 1.9, size: 0.13, endSize: 0.04, color: COLORS.ice, alpha: 0.85, fadeIn: 0.15 });
      }
      if (t.kind === 'storm' && Math.random() < dt * (1.2 + t.level)) {
        const m = this.muzzle(t);
        this.fx.lightning(m, m.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2.4, -0.6 - Math.random() * 1.2, (Math.random() - 0.5) * 2.4)), 0.035, 0.12, 0.2);
      }
      if (t.kind === 'catapult' && t.level >= 2 && Math.random() < dt * 9) this.fx.glow.spawn({ x: t.x + (Math.random() - 0.5) * 2, y: v.muzzle.y - 1.2, z: t.z + (Math.random() - 0.5) * 2, vy: 1.3, life: 1.2, size: 0.11, endSize: 0.02, color: COLORS.fire });
    }
  }
}
