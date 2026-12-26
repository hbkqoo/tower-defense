import * as THREE from 'three/webgpu';

const HOME = { x: -0.7, z: 0.2, yaw: 0, pitch: 0.84, dist: 52 };

/** x, z: where he stands; size: how much of the height of the screen 3.6 units of him fill; at: where on the screen his middle is, 0..1 */
export interface Scene { x: number; z: number; yaw: number; pitch: number; size: number; at: [number, number] }

/** Strategy camera: wheel = zoom, right drag = orbit, middle drag / WASD = pan; touch: one finger orbits, two zoom and pan. Everything is limited to the board. */
export class CameraRig {
  private want = { ...HOME };
  private cur = { ...HOME, pitch: 0.5, dist: 74 };
  private readonly keys = new Set<string>();
  private drag: { button: number; x: number; y: number } | null = null;
  private readonly fingers = new Map<number, { x: number; y: number }>();
  /** pixels moved since the first finger touched the screen */
  private moved = 0;
  /** One finger is needed for something else at the moment. */
  locked = false;
  /** The fingers that have just been lifted moved the camera: this was not a tap. */
  gesture = false;

  /** On the title: somebody seen from nearby, in a certain part of the screen (0..1), while there is one. */
  private scene: Scene | null = null;
  private near = 0;

  constructor(private readonly camera: THREE.PerspectiveCamera, dom: HTMLElement) {
    window.addEventListener('contextmenu', (e) => e.preventDefault()); // a right drag may end above the interface
    dom.addEventListener('wheel', (e) => { e.preventDefault(); this.want.dist *= Math.exp(Math.sign(e.deltaY) * 0.1); this.limit(); }, { passive: false });
    dom.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      if (!this.fingers.size) { this.moved = 0; this.gesture = false; }
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.fingers.size > 1) this.gesture = true;
    });
    dom.addEventListener('pointermove', (e) => { if (this.fingers.has(e.pointerId)) this.slide(e); });
    const lift = (e: PointerEvent) => { this.fingers.delete(e.pointerId); };
    dom.addEventListener('pointerup', lift);
    dom.addEventListener('pointercancel', lift);
    dom.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch' && e.button !== 0) { e.preventDefault(); this.drag = { button: e.button, x: e.clientX, y: e.clientY }; dom.setPointerCapture(e.pointerId); } });
    dom.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x;
      const dy = e.clientY - this.drag.y;
      this.drag.x = e.clientX;
      this.drag.y = e.clientY;
      if (this.drag.button === 2) { this.want.yaw -= dx * 0.005; this.want.pitch += dy * 0.004; } else this.pan(-dx * this.want.dist * 0.0013, -dy * this.want.dist * 0.0017);
      this.limit();
    });
    const end = () => { this.drag = null; };
    dom.addEventListener('pointerup', end);
    dom.addEventListener('pointercancel', end);
    window.addEventListener('keydown', (e) => { if (!e.ctrlKey && !e.metaKey && !e.altKey && !(e.target instanceof HTMLInputElement)) this.keys.add(e.code); });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  private slide(e: PointerEvent): void {
    const f = this.fingers.get(e.pointerId)!;
    const dx = e.clientX - f.x;
    const dy = e.clientY - f.y;
    const other = [...this.fingers].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      const before = Math.hypot(f.x - other.x, f.y - other.y);
      const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      if (before > 10 && after > 10) this.want.dist *= before / after;
      this.pan(-dx * 0.5 * this.want.dist * 0.0013, -dy * 0.5 * this.want.dist * 0.0017);
    } else if (!this.locked) {
      this.moved += Math.hypot(dx, dy);
      if (this.moved > 12) { this.gesture = true; this.want.yaw -= dx * 0.005; this.want.pitch += dy * 0.004; }
    }
    f.x = e.clientX;
    f.y = e.clientY;
    this.limit();
  }

  show(scene: Scene | null): void { if (scene) this.scene = scene; this.to = scene ? 1 : 0; }
  private to = 0;
  get dragging(): boolean { return this.drag !== null; }
  reset(): void { this.want = { ...HOME }; }
  /** Test and cut-scene hook. */
  set(v: Partial<typeof HOME>, snap = false): void { Object.assign(this.want, v); this.limit(); if (!snap) return; this.cur = { ...this.want }; this.near = this.to = 0; this.scene = null; this.camera.clearViewOffset(); }
  /** Has it arrived over the board? */
  get settled(): boolean { return !this.scene; }

  private pan(right: number, down: number): void {
    const { yaw } = this.want;
    this.want.x += Math.cos(yaw) * right + Math.sin(yaw) * down;
    this.want.z += -Math.sin(yaw) * right + Math.cos(yaw) * down;
  }
  /** Between the board and the one who is shown. */
  private approach(dt: number): void {
    const { camera, scene } = this;
    if (!scene) return;
    this.near += (this.to - this.near) * (1 - Math.exp(-4.5 * dt));
    if (!this.to && this.near < 0.002) { this.near = 0; this.scene = null; camera.clearViewOffset(); return; }
    const k = this.near, middle = 1.7;
    const dist = 3.6 / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * scene.size);
    const place = new THREE.Vector3(scene.x + Math.sin(scene.yaw) * Math.cos(scene.pitch) * dist, middle + Math.sin(scene.pitch) * dist, scene.z + Math.cos(scene.yaw) * Math.cos(scene.pitch) * dist);
    const turned = camera.quaternion.clone();
    camera.position.lerp(place, k);
    camera.up.set(0, 1, 0);
    const from = camera.position.clone();
    camera.position.copy(place);
    camera.lookAt(scene.x, middle, scene.z);
    const there = camera.quaternion.clone();
    camera.position.copy(from);
    camera.quaternion.slerpQuaternions(turned, there, k);
    const w = innerWidth, h = innerHeight;
    camera.setViewOffset(w, h, (0.5 - scene.at[0]) * w * k, (0.5 - scene.at[1]) * h * k, w, h);
  }
  private limit(): void {
    const w = this.want;
    const c = THREE.MathUtils.clamp;
    w.dist = c(w.dist, 16, 58);
    w.pitch = c(w.pitch, 0.42, 1.25);
    w.yaw = c(w.yaw, -0.9, 0.9);
    const room = 1 - (w.dist - 16) / 60;
    w.x = c(w.x, -20 * room - 2, 20 * room + 2);
    w.z = c(w.z, -11 * room - 1, 12 * room + 1);
  }

  update(dt: number, shake: number, now: number): void {
    const s = this.want.dist * 0.65 * dt;
    const k = this.keys;
    const right = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const down = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    if (right || down) { this.pan(right * s, down * s); this.limit(); }
    if (k.has('KeyQ')) { this.want.yaw -= dt * 1.1; this.limit(); }
    if (k.has('KeyE')) { this.want.yaw += dt * 1.1; this.limit(); }
    const e = 1 - Math.exp(-7 * dt);
    for (const key of Object.keys(this.cur) as (keyof typeof HOME)[]) this.cur[key] += (this.want[key] - this.cur[key]) * e;
    const { x, z, yaw, pitch, dist } = this.cur;
    const amp = shake * shake * 0.9;
    const jx = amp * Math.sin(now * 71);
    const jy = amp * Math.sin(now * 83 + 2);
    this.camera.position.set(x + Math.sin(yaw) * Math.cos(pitch) * dist + jx, Math.sin(pitch) * dist + jy, z + Math.cos(yaw) * Math.cos(pitch) * dist);
    this.camera.lookAt(x + jx, 0, z);
    this.approach(dt);
  }
}
