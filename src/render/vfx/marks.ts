import * as THREE from 'three/webgpu';
import { attribute, cos, float, positionGeometry, sin, smoothstep, texture, uv, vec2, vec3, vec4 } from 'three/tsl';
import { MARKS, MARK_CELLS, markTexture, type Mark } from './atlas';
import { groundAt } from './ground';
import { Batch } from './pool';

export interface MarkSpec {
  /** seconds until the glow is gone, and until the mark itself is gone (default: the same) */
  life: number; last?: number;
  /** brightness of the lines and of the covered area at the beginning, and how black the area gets (0..1) */
  lines?: number; body?: number; soot?: number;
  /** what the glow cools down to */
  end?: THREE.Color;
  /** seconds until it has spread to its full size; it may turn (radians per second) */
  grow?: number; spin?: number; turn?: number;
  /** stays bright until its time is up instead of cooling down */
  steady?: boolean;
  /** share of its life that is left (1..0), for something that lasts as long as the rules say */
  left?: () => number;
  /** left out when there is already a lot on the ground */
  minor?: boolean;
}
interface Entry extends MarkSpec { cell: number; x: number; z: number; r: number; color: THREE.Color; t: number; angle: number }

/** Scorched, cracked, frozen and enchanted ground: flat pictures that glow, cool down and fade. */
export class Marks {
  private readonly list: Entry[] = [];
  private readonly batch: Batch;
  get mesh(): THREE.Mesh { return this.batch.mesh; }

  constructor(private readonly capacity: number) {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    // adds light and covers the ground in one go
    m.blending = THREE.CustomBlending;
    m.blendSrc = THREE.OneFactor;
    m.blendDst = THREE.OneMinusSrcAlphaFactor;
    const at = attribute('at', 'vec4') as any; // x, y, z, radius
    const how = attribute('how', 'vec4') as any; // angle, cell, spread, soot
    const lines = attribute('lines', 'vec4') as any;
    const body = attribute('body', 'vec4') as any;
    const p = (positionGeometry as any).xy;
    const c = cos(how.x);
    const s = sin(how.x);
    const x = at.x.add(p.x.mul(c).sub(p.y.mul(s)).mul(at.w));
    const z = at.z.add(p.x.mul(s).add(p.y.mul(c)).mul(at.w));
    m.positionNode = vec3(x, at.y.add(groundAt(x, z)), z) as any;
    const n = how.y.add(0.5).floor(); // whole again after the interpolation
    const cell = (vec2 as any)(n.mod(MARK_CELLS), float(MARK_CELLS - 1).sub(n.div(MARK_CELLS).add(0.01).floor()));
    const inside = (uv() as any).clamp(0.004, 0.996);
    const picture = (texture(markTexture(), inside.add(cell).div(MARK_CELLS)) as any).rg;
    const far = (uv() as any).sub(0.5).length().mul(2.13);
    const shown = smoothstep(how.z, how.z.sub(0.22), far);
    const line = picture.r.mul(shown);
    const cover = picture.g.mul(shown);
    // the front of the spreading mark shines
    const front = smoothstep(0.25, 0, how.z.sub(far).abs()).mul(smoothstep(1.2, 0.9, how.z)).mul(cover.add(line));
    m.outputNode = vec4(lines.rgb.mul(line.mul(line.mul(0.6).add(0.4)).add(front.mul(0.5))).add(body.rgb.mul(cover)), cover.mul(how.w).clamp(0, 1)) as any;
    this.batch = new Batch(new THREE.PlaneGeometry(2, 2, 14, 14), m, capacity, ['at', 'how', 'lines', 'body'], 5);
  }

  add(mark: Mark, x: number, z: number, r: number, color: THREE.Color, o: MarkSpec): void {
    if (o.minor && this.list.length > this.capacity / 2) return;
    if (this.list.length >= this.capacity) this.list.shift();
    this.list.push({ ...o, cell: MARKS.indexOf(mark), x, z, r, color, t: 0, angle: o.turn ?? Math.random() * 6.283 });
  }

  clear(): void { this.list.length = 0; this.update(0); }

  update(dt: number): void {
    this.batch.begin();
    for (let i = 0; i < this.list.length; i++) {
      const m = this.list[i];
      m.t = m.left ? m.life * (1 - m.left()) : m.t + dt;
      const last = m.last ?? m.life;
      if (m.t >= last) { this.list.splice(i--, 1); continue; }
      const k = Math.min(1, m.t / m.life);
      const heat = m.steady ? Math.min(1, (1 - k) * 5) : (1 - k) ** 2;
      const lines = (m.lines ?? 1) * heat;
      const body = (m.body ?? 0) * heat;
      const e = m.end ?? m.color;
      const c = m.color;
      const spread = Math.min(1.25, 0.1 + 1.15 * (1 - (1 - Math.min(1, m.t / (m.grow ?? 0.15))) ** 2));
      const soot = (m.soot ?? 0) * Math.min(1, (last - m.t) / Math.min(1.5, last * 0.5));
      const r = e.r + (c.r - e.r) * heat; const g = e.g + (c.g - e.g) * heat; const b = e.b + (c.b - e.b) * heat;
      // each a hair higher than the one before, so that they do not flicker
      this.batch.add(m.x, 0.11 + (i % 12) * 0.004, m.z, m.r, m.angle + m.t * (m.spin ?? 0), m.cell, spread, soot, r * lines, g * lines, b * lines, 0, r * body, g * body, b * body, 0);
    }
    this.batch.end();
  }
}
