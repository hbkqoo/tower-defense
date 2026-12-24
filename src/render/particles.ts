import * as THREE from 'three/webgpu';
import {
  attribute, cameraProjectionMatrix, cos, float, modelViewMatrix, mx_noise_float, positionGeometry, sin, smoothstep, time, uv, vec2, vec3, vec4,
} from 'three/tsl';

export interface ParticleSpec {
  x: number; y: number; z: number; vx?: number; vy?: number; vz?: number;
  life: number; size: number; endSize?: number; color: THREE.Color; endColor?: THREE.Color; alpha?: number; gravity?: number; drag?: number; fadeIn?: number;
}

const F = 21; // floats per particle

/** CPU-simulated, instanced billboards. One draw call per pool. */
export class Particles {
  readonly mesh: THREE.Mesh;
  private readonly d: Float32Array;
  private n = 0;
  private readonly pos: THREE.InstancedBufferAttribute;
  private readonly col: THREE.InstancedBufferAttribute;
  private readonly rot: THREE.InstancedBufferAttribute;
  private readonly geo = new THREE.InstancedBufferGeometry();

  constructor(private readonly capacity: number, additive: boolean) {
    this.d = new Float32Array(capacity * F);
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.attributes.position);
    this.geo.setAttribute('uv', quad.attributes.uv);
    const make = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.pos = make(4);
    this.col = make(4);
    this.rot = make(2);
    this.geo.setAttribute('iPos', this.pos);
    this.geo.setAttribute('iCol', this.col);
    this.geo.setAttribute('iRot', this.rot);
    this.geo.instanceCount = 0;

    const m = new THREE.MeshBasicNodeMaterial();
    m.transparent = true;
    m.depthWrite = false;
    m.fog = false;
    m.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    const iPos = attribute('iPos', 'vec4') as any;
    const iCol = attribute('iCol', 'vec4') as any;
    const iRot = attribute('iRot', 'vec2') as any;
    const c = cos(iRot.x);
    const s = sin(iRot.x);
    const p = positionGeometry.xy;
    const corner = (vec2 as any)(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c))).mul(iPos.w);
    m.vertexNode = (cameraProjectionMatrix as any).mul((modelViewMatrix as any).mul(vec4(iPos.xyz, 1)).add(vec4(corner, 0, 0)));
    const r = (uv() as any).sub(0.5).length().mul(2);
    const wisp = (mx_noise_float as any)(vec3((uv() as any).mul(2.6).add(iRot.y.mul(17)), (time as any).mul(0.6).add(iRot.y.mul(5)))).mul(0.5).add(0.5);
    const shape = additive ? smoothstep(1, 0, r).pow(1.7) : smoothstep(1, 0.15, r).mul(smoothstep(0.15, 0.8, wisp));
    m.colorNode = vec4(iCol.rgb, 1);
    m.opacityNode = shape.mul(iCol.a).mul(float(1));
    this.mesh = new THREE.Mesh(this.geo, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 20 : 10;
  }

  spawn(o: ParticleSpec): void {
    if (this.n >= this.capacity) return;
    const e = o.endColor ?? o.color;
    this.d.set([o.x, o.y, o.z, o.vx ?? 0, o.vy ?? 0, o.vz ?? 0, 0, o.life, o.size, o.endSize ?? 0, o.color.r, o.color.g, o.color.b, e.r, e.g, e.b,
      o.alpha ?? 1, o.gravity ?? 0, o.drag ?? 0, Math.random() * 6.28, o.fadeIn ?? 0], this.n++ * F);
  }

  update(dt: number): void {
    const { d } = this;
    for (let i = 0; i < this.n; i++) {
      const k = i * F;
      d[k + 6] += dt;
      if (d[k + 6] >= d[k + 7]) { this.n--; if (i < this.n) d.copyWithin(k, this.n * F, this.n * F + F); i--; continue; }
      const drag = Math.exp(-d[k + 18] * dt);
      d[k + 4] -= d[k + 17] * dt;
      for (let a = 0; a < 3; a++) { d[k + 3 + a] *= drag; d[k + a] += d[k + 3 + a] * dt; }
      const t = d[k + 6] / d[k + 7];
      const fadeIn = d[k + 20];
      const fade = (fadeIn > 0 ? Math.min(1, t / fadeIn) : 1) * (1 - t * t);
      this.pos.setXYZW(i, d[k], d[k + 1], d[k + 2], d[k + 8] + (d[k + 9] - d[k + 8]) * t);
      this.col.setXYZW(i, d[k + 10] + (d[k + 13] - d[k + 10]) * t, d[k + 11] + (d[k + 14] - d[k + 11]) * t, d[k + 12] + (d[k + 15] - d[k + 12]) * t, d[k + 16] * fade);
      this.rot.setXY(i, d[k + 19] + t * 0.8, d[k + 19] / 6.28);
    }
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    this.pos.needsUpdate = this.col.needsUpdate = this.rot.needsUpdate = true;
  }

  clear(): void { this.n = 0; this.update(0); }

  get count(): number { return this.n; }
}
