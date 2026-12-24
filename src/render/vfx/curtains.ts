import * as THREE from 'three/webgpu';
import { attribute, cos, mix, mx_noise_float, positionGeometry, sin, smoothstep, time, uv, vec3 } from 'three/tsl';
import { Batch } from './pool';

interface Curtain { x: number; z: number; y: number; r0: number; r1: number; h: number; flare: number; t: number; life: number; hot: THREE.Color; cold: THREE.Color; strength: number; seed: number }

/** Round walls of flames: a wave that runs outwards, or, with the same radius all the time, a pillar. */
export class Curtains {
  private readonly list: Curtain[] = [];
  private readonly batch: Batch;
  get mesh(): THREE.Mesh { return this.batch.mesh; }

  constructor(private readonly capacity: number) {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const at = attribute('at', 'vec4') as any; // x, y, z, radius
    const how = attribute('how', 'vec4') as any; // height, flare, eaten away 0..1, strength
    const hot = attribute('hot', 'vec4') as any; // w: seed
    const cold = attribute('cold', 'vec4') as any;
    const p = positionGeometry as any;
    const wide = at.w.add(p.y.mul(how.y));
    m.positionNode = vec3(at.x.add(p.x.mul(wide)), at.y.add(p.y.mul(how.x)), at.z.add(p.z.mul(wide))) as any;
    const a = (uv() as any).x.mul(Math.PI * 2);
    const v = (uv() as any).y;
    const lap = at.w.mul(0.9).add(0.8);
    const rise = v.mul(how.x).mul(0.55).sub(time.mul(3.4));
    const around = (f: number) => (vec3 as any)(cos(a).mul(lap).mul(f), rise.mul(f).add(hot.w), sin(a).mul(lap).mul(f));
    const n = (mx_noise_float as any)(around(1)).mul(0.6).add((mx_noise_float as any)(around(2.3)).mul(0.4)).mul(0.5).add(0.5);
    const heat = smoothstep(0, 0.42, n.sub(v.mul(0.62)).sub(how.z.mul(0.7)).add(0.06));
    m.colorNode = (mix as any)(cold.rgb, hot.rgb, heat.mul(v.oneMinus().mul(0.6).add(0.4)).pow(1.6));
    m.opacityNode = heat.mul(how.w).mul(smoothstep(1, 0.8, v)).mul(smoothstep(0, 0.05, v)) as any;
    this.batch = new Batch(new THREE.CylinderGeometry(1, 1, 1, 48, 6, true).translate(0, 0.5, 0), m, capacity, ['at', 'how', 'hot', 'cold'], 14);
  }

  add(c: Omit<Curtain, 't' | 'seed'>): void {
    if (this.list.length < this.capacity) this.list.push({ ...c, t: 0, seed: Math.random() * 40 });
  }
  clear(): void { this.list.length = 0; this.update(0); }

  update(dt: number): void {
    this.batch.begin();
    for (let i = 0; i < this.list.length; i++) {
      const c = this.list[i];
      c.t += dt;
      if (c.t >= c.life) { this.list.splice(i--, 1); continue; }
      const k = c.t / c.life;
      const out = 1 - (1 - k) ** 2.2;
      const rise = Math.min(1, k * 6);
      this.batch.add(c.x, c.y, c.z, c.r0 + (c.r1 - c.r0) * out, c.h * (0.35 + 0.65 * rise) * (1 - 0.35 * k), c.flare, k ** 1.4, c.strength * Math.min(1, (1 - k) * 3), c.hot.r, c.hot.g, c.hot.b, c.seed, c.cold.r, c.cold.g, c.cold.b, 0);
    }
    this.batch.end();
  }
}
