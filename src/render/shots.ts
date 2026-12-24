import * as THREE from 'three/webgpu';
import type { ShotKind } from '../sim/config';
import type { Enemy, Projectile } from '../sim/game';
import type { Show } from './show';
import { SHOT_LOOKS } from './towers';
import type { Flight, TowerView } from './towers/look';
import type { Workshop } from './towers/workshop';

/** Everything that flies from a tower to an enemy. */
export class ShotViews {
  readonly group = new THREE.Group();
  /** wait: seconds until it leaves the barrel (ShotLook.delay); unfired: the tower it is still in */
  private readonly flights = new Map<number, Flight & { acc: number; wait: number; unfired: TowerView | null }>();
  private readonly free = new Map<ShotKind, THREE.Object3D[]>();
  private readonly prototypes = new Map<ShotKind, THREE.Object3D>();
  constructor(private readonly workshop: Workshop, private readonly density: number) {}

  private copy(kind: ShotKind): THREE.Object3D {
    let p = this.prototypes.get(kind);
    if (!p) this.prototypes.set(kind, (p = SHOT_LOOKS[kind].model(this.workshop)));
    return p.clone();
  }
  private take(p: Projectile): THREE.Object3D {
    const o = this.free.get(p.kind)?.pop() ?? this.copy(p.kind);
    o.visible = true;
    SHOT_LOOKS[p.kind].dress?.(o, p);
    this.group.add(o);
    return o;
  }
  private give(kind: ShotKind, o: THREE.Object3D): void {
    o.visible = false;
    const list = this.free.get(kind) ?? [];
    list.push(o);
    this.free.set(kind, list);
  }
  /** One of each, for drawing once before the game starts. */
  samples(): THREE.Object3D[] { return (Object.keys(SHOT_LOOKS) as ShotKind[]).map((k) => this.copy(k)); }

  launch(show: Show, v: TowerView, p: Projectile): void {
    const wait = SHOT_LOOKS[p.kind].delay?.(p) ?? 0;
    const from = this.resume(v, p, wait);
    if (!wait) SHOT_LOOKS[p.kind].fire(show, v, p, from);
  }
  /** A projectile that was already in the air when a saved game goes on. */
  resume(v: TowerView, p: Projectile, wait = 0): THREE.Vector3 {
    const from = v.muzzle(p.stats.volley ? p.slot : undefined);
    const mesh = this.take(p);
    mesh.visible = !wait;
    this.flights.set(p.id, { p, mesh, from, at: from.clone(), last: from.clone(), acc: 0, wait, unfired: wait ? v : null });
    return from;
  }
  land(show: Show, p: Projectile, x: number, z: number): void { SHOT_LOOKS[p.kind].land?.(show, p, x, z); }
  strike(show: Show, p: Projectile, e: Enemy, at: THREE.Vector3): void { SHOT_LOOKS[p.kind].strike?.(show, p, e, at); }

  /** Where the projectile is to be seen: it leaves from the muzzle, not from the middle of the tower as in the rules. */
  private locate(f: Flight, wait: number): void {
    const { p, from, at } = f;
    const look = SHOT_LOOKS[p.kind];
    const endY = look.endY ?? 1.15;
    if (p.struck) { // cuts along the ground: down from the muzzle first, and back up when it returns
      const d = Math.hypot(p.x - p.x0, p.z - p.z0);
      const near = Math.min(1, d / 2.6);
      at.set(p.x0 + (from.x - p.x0) * (1 - near) + p.x - p.x0, endY + (from.y - endY) * (1 - near) ** 1.5, p.z0 + (from.z - p.z0) * (1 - near) + p.z - p.z0);
      return;
    }
    const k = Math.min(1, (p.t - wait) / Math.max(0.01, p.duration - wait));
    at.set(from.x + (p.tx - from.x) * k, from.y + (endY - from.y) * k + 4 * k * (1 - k) * (look.arc ?? 0), from.z + (p.tz - from.z) * k);
    if (!look.drift) return;
    const [side, up] = look.drift(p, k);
    const dx = p.tx - from.x;
    const dz = p.tz - from.z;
    const d = Math.hypot(dx, dz) || 1;
    at.x += (dz / d) * side;
    at.z -= (dx / d) * side;
    at.y += up;
  }

  private leave(show: Show, f: Flight & { unfired: TowerView | null }): void {
    SHOT_LOOKS[f.p.kind].fire(show, f.unfired!, f.p, f.from);
    f.unfired = null;
    f.mesh.visible = true;
  }

  update(show: Show, dt: number, live: Projectile[]): void {
    const alive = new Set<number>();
    for (const p of live) {
      const f = this.flights.get(p.id);
      if (!f) continue;
      alive.add(p.id);
      const look = SHOT_LOOKS[p.kind];
      if (f.unfired) {
        if (p.t < f.wait) continue;
        this.leave(show, f);
      }
      this.locate(f, f.wait);
      const { at, last, mesh } = f;
      mesh.position.copy(at);
      if (look.tumble) { mesh.rotation.x += dt * look.tumble[0]; mesh.rotation.y += dt * look.tumble[1]; mesh.rotation.z += dt * look.tumble[2]; }
      else if (at.distanceToSquared(last) > 1e-6) mesh.lookAt(2 * at.x - last.x, 2 * at.y - last.y, 2 * at.z - last.z);
      look.pose?.(mesh, p);
      if (look.trail) {
        f.acc += dt * (look.rate ?? 100) * this.density;
        for (; f.acc >= 1; f.acc--) { const u = Math.random(); look.trail(show, last.x + (at.x - last.x) * u, last.y + (at.y - last.y) * u, last.z + (at.z - last.z) * u, p); }
      }
      if (look.ribbon && dt > 0) {
        const { color, width, life, strength, tips } = typeof look.ribbon === 'function' ? look.ribbon(p) : look.ribbon;
        if (!tips) show.fx.trail(p.id * 2, at.x, at.y, at.z, color, width, life, strength);
        else for (const s of [0, 1]) { const tip = new THREE.Vector3(s ? tips : -tips, 0, 0).applyEuler(mesh.rotation); show.fx.trail(p.id * 2 + s, at.x + tip.x, at.y + tip.y, at.z + tip.z, color, width, life, strength); }
      }
      if (look.light && dt > 0) show.fx.flash(at.x, at.y, at.z, look.light.color, look.light.peak, 0.1, look.light.range, p.id);
      last.copy(at);
    }
    for (const [id, f] of this.flights) if (!alive.has(id)) { if (f.unfired) this.leave(show, f); this.give(f.p.kind, f.mesh); this.flights.delete(id); }
  }

  clear(): void { for (const f of this.flights.values()) this.give(f.p.kind, f.mesh); this.flights.clear(); }
}
