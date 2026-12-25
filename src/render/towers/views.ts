import * as THREE from 'three/webgpu';
import { float, mix, normalView, positionViewDirection, smoothstep, time, uniform, uv, vec3 } from 'three/tsl';
import { FORMS, TOWER_KINDS, type Branch, type TowerKind } from '../../sim/config';
import type { Tower } from '../../sim/game';
import type { Vec2 } from '../../sim/path';
import type { CharacterFactory, Rig } from '../characters';
import { COLORS } from '../fx';
import { CREW, type CrewId } from '../looks/crew';
import type { Show } from '../show';
import { TOWER_LOOKS } from './index';
import type { Model, TowerView } from './look';
import { compact, type Workshop } from './workshop';

const PAD_TOP = 0.34;
/** built: 0..1 while it rises out of the ground; lag: how far the turret still has to turn to where the last shot went */
interface View extends TowerView { built: number; lag: number; model: Model; heights: Record<string, number> }

/** All towers on the board, the runes on the build sites, and the preview of a tower that could be built. */
export class TowerViews {
  readonly group = new THREE.Group();
  private readonly views = new Map<number, View>();
  private pads: { at: Vec2; mesh: THREE.Mesh; data: THREE.Vector4 }[] = [];
  private readonly padGeometry = new THREE.PlaneGeometry(3.1, 3.1).rotateX(-Math.PI / 2);
  private readonly padMaterial = runeMaterial();
  private readonly range: THREE.Mesh;
  private readonly rangeData = new THREE.Vector4(1, 0.8, 0.5, 0);
  private ghost: { root: THREE.Object3D; key: string; crew: Rig[] } | null = null;
  private readonly templates = new Map<string, Model>();
  private readonly crewPool = new Map<CrewId, Rig[]>();

  constructor(private readonly workshop: Workshop, private readonly factory: CharacterFactory, private readonly show: Show) {
    this.range = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), rangeMaterial());
    this.range.userData.fx = this.rangeData;
    this.range.visible = false;
    this.range.renderOrder = 7;
    this.group.add(this.range);
  }

  setPads(pads: readonly Vec2[]): void {
    for (const p of this.pads) { this.group.remove(p.mesh); p.mesh.dispose(); }
    this.pads = pads.map((at) => {
      const mesh = new THREE.Mesh(this.padGeometry, this.padMaterial);
      const data = new THREE.Vector4(0, 0, 0, 0);
      mesh.position.set(at.x, PAD_TOP + 0.03, at.z);
      mesh.userData.fx = data;
      mesh.renderOrder = 4;
      this.group.add(mesh);
      return { at, mesh, data };
    });
  }

  // ---- models ------------------------------------------------------------
  /** A copy of the finished model; geometry and materials are shared between all towers of the same type. */
  private create(kind: TowerKind, level: number, branch: Branch | null): { root: THREE.Object3D; parts: Record<string, THREE.Object3D>; model: Model; fx: THREE.Vector4; crew: TowerView['crew'] } {
    const key = `${kind}/${level}/${branch ?? ''}`;
    const look = TOWER_LOOKS[kind];
    let model = this.templates.get(key);
    if (!model) {
      model = look.assemble(this.workshop, level, branch);
      for (const [name, o] of Object.entries(model.parts)) o.name = `part:${name}`;
      compact(model.root, new Set(Object.values(model.parts)));
      this.templates.set(key, model);
    }
    const root = model.root.clone(true);
    const fx = new THREE.Vector4(1, 0, 0, 0);
    const c = new THREE.Color(look.accent);
    const accent = new THREE.Vector4(c.r, c.g, c.b, 0.12 + level * 0.14);
    root.traverse((o) => { o.userData = { fx, accent }; });
    const parts = Object.fromEntries(Object.keys(model.parts).map((name) => [name, root.getObjectByName(`part:${name}`)!]));
    const crew = model.crew.map((seat) => {
      const rig = this.crewPool.get(seat.look)?.pop() ?? this.factory.create(CREW[seat.look]);
      rig.mixer.stopAllAction();
      rig.fx.set(0, 0, 0, 0);
      rig.root.position.set(seat.x, seat.y, seat.z);
      rig.root.rotation.set(0, seat.yaw ?? 0, 0);
      for (const p of Object.values(rig.parts)) p.visible = true;
      rig.head.scale.setScalar(rig.headScale);
      const idle = this.factory.action(rig, seat.idle).reset().play();
      idle.time = Math.random() * idle.getClip().duration;
      rig.mixer.update(0);
      (parts.turret ?? root).add(rig.root);
      return { seat, rig, firing: 0, wait: -1, step: 0, pace: 1 };
    });
    return { root, parts, model, fx, crew };
  }

  /** The renderer remembers every object it has drawn until that object says it is gone. */
  private discard(root: THREE.Object3D, crew: { look: CrewId; rig: Rig }[]): void {
    for (const { look, rig } of crew) { rig.root.removeFromParent(); this.crewPool.set(look, [...(this.crewPool.get(look) ?? []), rig]); }
    this.group.remove(root);
    root.traverse((o) => o.dispose());
  }

  /** One of every model, to be drawn once behind the title so that no shader is compiled during a fight. */
  samples(): THREE.Object3D[] {
    return TOWER_KINDS.flatMap((k) => FORMS.map(([l, b]) => this.create(k, l, b).root));
  }

  // ---- lifecycle ---------------------------------------------------------
  /** quiet: without dust and light, for towers that have been standing there all along */
  place(t: Tower, how: 'new' | 'upgraded' | 'quiet'): void {
    const { fx } = this.show;
    const old = this.views.get(t.id);
    if (old) this.discard(old.root, old.crew.map((c) => ({ look: c.seat.look, rig: c.rig })));
    const made = this.create(t.kind, t.level, t.branch);
    const v: View = {
      ...made, tower: t, recoil: 0, lag: 0, yaw: old?.yaw ?? Math.atan2(t.aimX - t.x, t.aimZ - t.z), memo: {}, built: how === 'new' ? 0 : how === 'upgraded' ? 0.55 : 1,
      heights: Object.fromEntries(Object.entries(made.parts).map(([n, o]) => [n, o.position.y])),
      muzzle: (i = t.shots) => {
        const { muzzleParts: at } = made.model;
        if (at) return made.parts[at[i % at.length]].getWorldPosition(new THREE.Vector3());
        const m = made.model.muzzles[i % made.model.muzzles.length];
        if (!made.parts.turret) return new THREE.Vector3(t.x + m.x, PAD_TOP + m.y, t.z + m.z);
        return new THREE.Vector3(t.x + m.x * Math.cos(v.yaw) + m.z * Math.sin(v.yaw), PAD_TOP + m.y, t.z - m.x * Math.sin(v.yaw) + m.z * Math.cos(v.yaw));
      },
    };
    v.root.position.set(t.x, PAD_TOP, t.z);
    if (v.parts.turret) v.parts.turret.rotation.y = v.yaw;
    this.views.set(t.id, v);
    this.group.add(v.root);
    if (how === 'quiet') return;
    const c = new THREE.Color(TOWER_LOOKS[t.kind].accent).multiplyScalar(4);
    const upgraded = how === 'upgraded';
    fx.puff(t.x, 0.3, t.z, upgraded ? 8 : 18, 2.6, 1.1);
    fx.ring(t.x, t.z, 0.5, upgraded ? 2.7 : 2.2, 0.55, c, 0.4, 0.42);
    if (upgraded) { fx.burst(t.x, 2.4, t.z, 46, 5, c, { size: 0.24, life: 0.9, gravity: 2, up: 2 }); fx.flash(t.x, 4.5, t.z, c, 150, 0.7); }
  }

  remove(t: Tower): void {
    const v = this.views.get(t.id);
    if (!v) return;
    this.discard(v.root, v.crew.map((c) => ({ look: c.seat.look, rig: c.rig })));
    this.views.delete(t.id);
    this.show.fx.puff(t.x, 0.6, t.z, 22, 2.8, 1.3);
    this.show.fx.burst(t.x, 1.2, t.z, 24, 4, COLORS.gold, { size: 0.14, life: 0.9 });
  }

  clear(): void {
    for (const v of this.views.values()) this.discard(v.root, v.crew.map((c) => ({ look: c.seat.look, rig: c.rig })));
    this.views.clear();
    this.preview(null, null);
  }

  view(t: Tower): TowerView | undefined { return this.views.get(t.id); }

  /** The tower attacks: recoil, and the crew goes to work. */
  fired(t: Tower): void {
    const v = this.views.get(t.id);
    if (!v) return;
    v.recoil = 1;
    const yaw = Math.atan2(t.aimX - t.x, t.aimZ - t.z);
    v.lag = wrap(v.lag + v.yaw - yaw);
    v.yaw = yaw;
    for (const c of v.crew) { c.wait = c.seat.delay ?? 0; c.pace = Math.max(1, t.stats.cooldown / t.cooldown); }
  }

  // ---- interaction feedback ----------------------------------------------
  highlight(hover: number, selected: number, occupied: (pad: number) => boolean): void {
    this.pads.forEach(({ data: d }, i) => { d.x += ((i === hover ? 1 : 0) - d.x) * 0.25; d.y += ((i === selected ? 1 : 0) - d.y) * 0.25; d.z = occupied(i) ? 1 : 0; });
  }

  showRange(at: Vec2 | null, radius = 0, color = 0xffd9a0): void {
    this.range.visible = !!at;
    if (!at) return;
    this.range.position.set(at.x, 0.5, at.z);
    this.range.scale.setScalar(radius);
    const c = new THREE.Color(color);
    this.rangeData.set(c.r, c.g, c.b, 1);
  }

  /** Translucent preview of a level 1 tower on an empty pad. */
  preview(pad: number | null, kind: TowerKind | null): void {
    const key = pad === null || !kind ? '' : `${pad}/${kind}`;
    if ((this.ghost?.key ?? '') === key) return;
    if (this.ghost) {
      for (const rig of this.ghost.crew) this.ownMaterials(rig);
      const seats = this.templates.get(`${this.ghost.key.split('/')[1]}/1/`)!.crew;
      this.discard(this.ghost.root, this.ghost.crew.map((rig, i) => ({ look: seats[i].look, rig })));
    }
    this.ghost = null;
    if (pad === null || !kind) return;
    const v = this.create(kind, 1, null);
    const m = (this.ghostMaterials[kind] ??= ghostMaterial(TOWER_LOOKS[kind].accent));
    v.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      this.originals.set(mesh, { material: mesh.material as THREE.Material, shadow: mesh.castShadow });
      mesh.material = m;
      mesh.castShadow = false;
    });
    const { x, z } = this.pads[pad].at;
    v.root.position.set(x, PAD_TOP, z);
    this.ghost = { root: v.root, key, crew: v.crew.map((c) => c.rig) };
    this.group.add(v.root);
  }
  /** The crew of a preview goes back to the pool afterwards and must look real again. */
  private ownMaterials(rig: Rig): void {
    rig.root.traverse((o) => { const own = this.originals.get(o as THREE.Mesh); if (own) { (o as THREE.Mesh).material = own.material; o.castShadow = own.shadow; } });
  }
  private readonly originals = new WeakMap<THREE.Mesh, { material: THREE.Material; shadow: boolean }>();
  private readonly ghostMaterials: Partial<Record<TowerKind, THREE.Material>> = {};

  /** drums: they are beating, and every tower is faster */
  update(dt: number, now: number, drums = false): void {
    const { fx } = this.show;
    for (const v of this.views.values()) {
      const t = v.tower;
      const look = TOWER_LOOKS[t.kind];
      v.built = Math.min(1, v.built + dt * 2.2);
      const k = v.built;
      const pop = k >= 1 ? 1 : 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2; // ease-out-back
      v.root.scale.set(1, Math.max(0.02, pop), 1);
      const off = t.disabledT > 0;
      v.fx.x += ((off ? 0.04 : 1) - v.fx.x) * Math.min(1, dt * 8);
      if (off && Math.random() < dt * 26) fx.glow.spawn({ x: t.x + (Math.random() - 0.5) * 2, y: 1 + Math.random() * 3.4, z: t.z + (Math.random() - 0.5) * 2, vy: 0.8, life: 0.8, size: 0.36, endSize: 0.05, color: COLORS.hell, alpha: 0.45 });
      if (!off && Math.random() < dt * 5 && this.blessed(t)) { // gold light climbs up a tower that is made faster by another
        const a = Math.random() * 6.283;
        fx.glow.spawn({ x: t.x + Math.cos(a) * 1.5, y: 0.5, z: t.z + Math.sin(a) * 1.5, vy: 2.2, life: 1.5, size: 0.2, endSize: 0.04, color: COLORS.holy, endColor: COLORS.holyEnd, alpha: 0.8, fadeIn: 0.15 });
      }
      if (!off && drums && Math.random() < dt * 11) { // sparks fly up from the foot of the tower
        const a = Math.random() * 6.283;
        fx.glow.spawn({ x: t.x + Math.cos(a) * 1.4, y: 0.5, z: t.z + Math.sin(a) * 1.4, vy: 3.4, life: 0.9, size: 0.2, endSize: 0.03, color: COLORS.fire, endColor: COLORS.ember, alpha: 0.85 });
      }
      const { turret } = v.parts;
      if (turret) {
        const want = Math.atan2(t.aimX - t.x, t.aimZ - t.z);
        const slow = Math.exp(-13 * dt);
        if (!off) { v.yaw += wrap(want - v.yaw) * (1 - slow); v.lag *= slow; }
        turret.rotation.y = v.yaw + v.lag;
        const back = v.recoil * (look.kick ?? 0);
        const rest = v.model.parts.turret.position;
        turret.position.x = rest.x - Math.sin(v.yaw) * back;
        turret.position.z = rest.z - Math.cos(v.yaw) * back;
      }
      for (const s of v.model.spin) {
        const o = v.parts[s.part];
        if (!off) o.rotation.y += s.speed * dt * (1 + v.recoil * 3);
        o.position.y = v.heights[s.part] + Math.sin(now * 1.8 + t.id) * (s.bob ?? 0);
      }
      for (const c of v.crew) this.act(c, off ? 0 : dt);
      if (!off) look.live?.(this.show, v, dt, now);
      v.recoil *= Math.exp(-(look.settle ?? 9) * dt);
    }
  }

  private blessed(t: Tower): boolean {
    for (const { tower: o } of this.views.values()) if (o !== t && o.stats.haste && o.disabledT <= 0 && Math.hypot(o.x - t.x, o.z - t.z) <= o.stats.range) return true;
    return false;
  }

  private act(c: TowerView['crew'][number], dt: number): void {
    const { rig, seat } = c;
    if (c.wait >= 0 && (c.wait -= dt) < 0) this.turnTo(c, 1, 0.05);
    else if (c.firing > 0 && (c.firing -= dt) <= 0) { if (c.step && seat.then?.[c.step - 1]) this.turnTo(c, c.step + 1, 0.08); else this.turnTo(c, 0, 0.18); }
    rig.mixer.update(dt);
    rig.head.scale.setScalar(rig.headScale);
  }
  private turnTo(c: TowerView['crew'][number], step: number, fade: number): void {
    const { seat } = c;
    const clip = (n: number) => this.factory.action(c.rig, n === 0 ? seat.idle : n === 1 ? seat.fire : seat.then![n - 2][0]);
    const next = clip(step).reset();
    if (step !== c.step) { clip(c.step).fadeOut(fade); next.fadeIn(fade); }
    if (step) {
      const length = next.getClip().duration;
      c.firing = (step === 1 ? seat.fireTime ?? length : seat.then![step - 2][1]) / c.pace;
      next.setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = true;
      next.timeScale = length / c.firing;
    }
    next.play();
    c.step = step;
  }
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const objectVec = (): any => (uniform(new THREE.Vector4()) as any).onObjectUpdate(({ object }: any, self: any) => { self.value.copy(object.userData.fx); });

/** fx.x = hover 0..1, fx.y = selected 0..1, fx.z = occupied 0..1 */
function runeMaterial(): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const d = objectVec();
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

function rangeMaterial(): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false });
  const d = objectVec();
  const r = (uv() as any).sub(0.5).length().mul(2);
  const w = (r.fwidth as any)().mul(1.6);
  const line = smoothstep(float(1).sub(w.mul(3)), float(1).sub(w), r).mul(smoothstep(1, float(1).sub(w.mul(0.5)), r));
  m.colorNode = d.xyz;
  m.opacityNode = line.mul(0.85).add(smoothstep(0.2, 1, r).mul(smoothstep(1, 0.995, r)).mul(0.13)).mul(d.w) as any;
  return m;
}

function ghostMaterial(accent: number): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
  const c = new THREE.Color(accent);
  const f = (normalView as any).dot(positionViewDirection).clamp(0, 1).oneMinus();
  m.colorNode = vec3(c.r, c.g, c.b).mul(1.6);
  m.opacityNode = f.pow(1.3).mul(0.8).add(0.1);
  return m;
}
