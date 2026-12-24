import * as THREE from 'three/webgpu';
import { attribute, cameraProjectionMatrix, cos, float, mix, modelViewMatrix, positionGeometry, sin, smoothstep, texture, uv, vec2, vec4 } from 'three/tsl';
import { PUFF_CELLS, puffTexture } from './vfx/atlas';

export interface ParticleSpec {
  x: number; y: number; z: number; vx?: number; vy?: number; vz?: number;
  life: number; size: number; endSize?: number; color: THREE.Color; endColor?: THREE.Color; alpha?: number; gravity?: number; drag?: number; fadeIn?: number;
  /** drawn as long as the way it flies in this many seconds: sparks */
  stretch?: number;
  /** a billow that is eaten away instead of a round glow: flames. Smoke is always made of billows. */
  billow?: boolean;
  /** jumps off the ground */
  bounce?: boolean;
}

const F = 24; // floats per particle
let billows: THREE.Texture | null = null;

/** CPU-simulated, instanced billboards. One draw call per pool. */
export class Particles {
  readonly mesh: THREE.Mesh;
  private readonly d: Float32Array;
  private n = 0;
  private readonly pos: THREE.InstancedBufferAttribute;
  private readonly col: THREE.InstancedBufferAttribute;
  private readonly rot: THREE.InstancedBufferAttribute;
  private readonly way: THREE.InstancedBufferAttribute;
  private readonly geo = new THREE.InstancedBufferGeometry();

  constructor(private readonly capacity: number, private readonly additive: boolean) {
    this.d = new Float32Array(capacity * F);
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.attributes.position);
    this.geo.setAttribute('uv', quad.attributes.uv);
    const make = (name: string, size: number): THREE.InstancedBufferAttribute => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(name, a);
      return a;
    };
    this.pos = make('iPos', 4);
    this.col = make('iCol', 4);
    this.rot = make('iRot', 4); // angle, seed, billow, age
    this.way = make('iWay', 3);
    this.geo.instanceCount = 0;

    const m = new THREE.MeshBasicNodeMaterial();
    m.transparent = true;
    m.depthWrite = false;
    m.fog = false;
    m.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    const iPos = attribute('iPos', 'vec4') as any;
    const iCol = attribute('iCol', 'vec4') as any;
    const iRot = attribute('iRot', 'vec4') as any;
    const p = positionGeometry.xy as any;
    // a streak lies along its way as seen by the camera, everything else is turned by its angle
    const way = (modelViewMatrix as any).mul(vec4(attribute('iWay', 'vec3') as any, 0)).xy;
    const length = way.length();
    const dir = length.greaterThan(1e-4).select(way.div(length.max(1e-4)), (vec2 as any)(cos(iRot.x), sin(iRot.x)));
    const corner = dir.mul(p.x.mul(iPos.w.add(length)).sub(length.mul(0.5))).add((vec2 as any)(dir.y.negate(), dir.x).mul(p.y.mul(iPos.w)));
    m.vertexNode = (cameraProjectionMatrix as any).mul((modelViewMatrix as any).mul(vec4(iPos.xyz, 1)).add(vec4(corner, 0, 0)));
    const at = uv() as any;
    const r = at.sub(0.5).length().mul(2);
    const cell = iRot.y.mul(PUFF_CELLS * PUFF_CELLS).floor();
    const billow = (texture((billows ??= puffTexture()), at.clamp(0.02, 0.98).add((vec2 as any)(cell.mod(PUFF_CELLS), cell.div(PUFF_CELLS).floor())).div(PUFF_CELLS)) as any).r;
    const age = iRot.w;
    if (additive) {
      const eaten = smoothstep(age.mul(0.75), age.mul(0.75).add(0.3), billow);
      m.colorNode = vec4(iCol.rgb.mul(mix(float(1), billow.sub(age.mul(0.6)).mul(1.5).clamp(0.12, 1.5), iRot.z)), 1);
      m.opacityNode = mix(smoothstep(1, 0, r).pow(1.7), eaten, iRot.z).mul(iCol.a);
    } else {
      m.colorNode = vec4(iCol.rgb.mul(billow.mul(0.9).add(0.45)), 1);
      m.opacityNode = smoothstep(age.mul(0.55), age.mul(0.55).add(0.45), billow).mul(iCol.a).mul(float(1.25)).min(1);
    }
    this.mesh = new THREE.Mesh(this.geo, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 20 : 10;
  }

  spawn(o: ParticleSpec): void {
    if (this.n >= this.capacity) return;
    const { d } = this;
    const k = this.n++ * F;
    const e = o.endColor ?? o.color;
    d[k] = o.x; d[k + 1] = o.y; d[k + 2] = o.z;
    d[k + 3] = o.vx ?? 0; d[k + 4] = o.vy ?? 0; d[k + 5] = o.vz ?? 0;
    d[k + 6] = 0; d[k + 7] = o.life; d[k + 8] = o.size; d[k + 9] = o.endSize ?? 0;
    d[k + 10] = o.color.r; d[k + 11] = o.color.g; d[k + 12] = o.color.b;
    d[k + 13] = e.r; d[k + 14] = e.g; d[k + 15] = e.b;
    d[k + 16] = o.alpha ?? 1; d[k + 17] = o.gravity ?? 0; d[k + 18] = o.drag ?? 0; d[k + 19] = Math.random() * 6.28; d[k + 20] = o.fadeIn ?? 0;
    d[k + 21] = o.stretch ?? 0; d[k + 22] = o.billow || !this.additive ? 1 : 0; d[k + 23] = o.bounce ? 1 : 0;
  }

  update(dt: number): void {
    const { d } = this;
    const [pos, col, rot, way] = [this.pos.array, this.col.array, this.rot.array, this.way.array];
    for (let i = 0; i < this.n; i++) {
      const k = i * F;
      d[k + 6] += dt;
      if (d[k + 6] >= d[k + 7]) { this.n--; if (i < this.n) d.copyWithin(k, this.n * F, this.n * F + F); i--; continue; }
      const drag = Math.exp(-d[k + 18] * dt);
      d[k + 4] -= d[k + 17] * dt;
      for (let a = 0; a < 3; a++) { d[k + 3 + a] *= drag; d[k + a] += d[k + 3 + a] * dt; }
      if (d[k + 23] && d[k + 1] < 0.08 && d[k + 4] < 0) { d[k + 1] = 0.08; d[k + 4] *= -0.4; d[k + 3] *= 0.6; d[k + 5] *= 0.6; }
      const t = d[k + 6] / d[k + 7];
      const fadeIn = d[k + 20];
      const j = i * 4;
      pos[j] = d[k]; pos[j + 1] = d[k + 1]; pos[j + 2] = d[k + 2]; pos[j + 3] = d[k + 8] + (d[k + 9] - d[k + 8]) * t;
      for (let a = 0; a < 3; a++) col[j + a] = d[k + 10 + a] + (d[k + 13 + a] - d[k + 10 + a]) * t;
      col[j + 3] = d[k + 16] * (fadeIn > 0 ? Math.min(1, t / fadeIn) : 1) * (d[k + 22] ? (1 - t) ** 0.8 : 1 - t * t);
      rot[j] = d[k + 19] + t * 0.8; rot[j + 1] = d[k + 19] / 6.2832; rot[j + 2] = d[k + 22]; rot[j + 3] = t;
      const s = d[k + 21];
      way[i * 3] = d[k + 3] * s; way[i * 3 + 1] = d[k + 4] * s; way[i * 3 + 2] = d[k + 5] * s;
    }
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    for (const a of [this.pos, this.col, this.rot, this.way]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; }
  }

  clear(): void { this.n = 0; this.update(0); }

  get count(): number { return this.n; }
}
