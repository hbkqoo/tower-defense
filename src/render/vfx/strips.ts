import * as THREE from 'three/webgpu';
import { attribute, cameraProjectionMatrix, mix, modelViewMatrix, mx_noise_float, positionGeometry, smoothstep, time, uv, vec3, vec4 } from 'three/tsl';

/** bolt: white core in a coloured glow; trail: torn silk that fades towards its tail; ray: light that streams along */
export const STRIP = { bolt: 0, trail: 1, ray: 2 } as const;

/** Glowing ribbons, drawn anew in every frame: whatever wants to be seen is added between begin() and end(). One draw call for all. */
export class Strips {
  readonly mesh: THREE.Mesh;
  private readonly pos: THREE.BufferAttribute;
  private readonly uv: THREE.BufferAttribute;
  private readonly tone: THREE.BufferAttribute;
  private readonly kind: THREE.BufferAttribute;
  private pairs = 0;
  private readonly eye = new THREE.Vector3();

  constructor(private readonly capacity: number) {
    const g = new THREE.BufferGeometry();
    const make = (name: string, size: number) => {
      const a = new THREE.BufferAttribute(new Float32Array(capacity * 2 * size), size).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    this.pos = make('position', 3);
    this.uv = make('uv', 2);
    this.tone = make('tone', 4);
    this.kind = make('kind', 3);
    g.setIndex(Array.from({ length: capacity - 1 }, (_, k) => [k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2]).flat());
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
    m.vertexNode = (cameraProjectionMatrix as any).mul((modelViewMatrix as any).mul(vec4(positionGeometry, 1)));
    const tone = attribute('tone', 'vec4') as any;
    const kind = attribute('kind', 'vec3') as any; // style, seed, metres from the tail
    const across = (uv() as any).y.sub(0.5).abs().mul(2);
    const along = (uv() as any).x;
    const soft = across.oneMinus().clamp(0, 1);
    const moving = (mx_noise_float as any)(vec3(kind.z.mul(1.6).sub(time.mul(kind.x.mul(3.5))), (uv() as any).y.mul(2.2).add(kind.y), kind.y.mul(3).add(time.mul(0.8))));
    const core = smoothstep(0.2, 0.05, across);
    const bolt = soft.pow(3).mul(0.3).add(core);
    const trail = soft.pow(1.3).mul(smoothstep(0, 1, along)).mul(smoothstep(-0.75, 0.35, moving.add(along.mul(0.9)).sub(across.mul(0.5))));
    const ray = soft.pow(1.8).mul(moving.mul(0.5).add(0.8)).add(core.mul(0.7));
    const shape = kind.x.lessThan(0.5).select(bolt, kind.x.lessThan(1.5).select(trail, ray));
    const white = tone.r.max(tone.g).max(tone.b);
    m.colorNode = mix(tone.rgb, tone.rgb.mul(0.45).add(white.mul(0.75)), core.mul(kind.x.sub(1).abs().mul(0.75).add(0.25))) as any;
    m.opacityNode = shape.mul(tone.w);
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 21;
  }

  begin(eye: THREE.Vector3): void { this.pairs = 0; this.eye.copy(eye); }

  /**
   * points: x, y, z one after the other, from the tail to the head. width and strength may change along the way (k = 0..1).
   * The ribbon faces the camera, or lies flat around a centre: then its width points away from there.
   */
  add(points: ArrayLike<number>, n: number, width: number | ((k: number) => number), color: THREE.Color, strength: number | ((k: number) => number), style: number, seed: number, centre?: THREE.Vector3): void {
    if (n < 2 || this.pairs + n + 2 > this.capacity) return;
    const { eye } = this;
    let metres = 0;
    for (let i = -1; i <= n; i++) { // one pair without width at each end keeps ribbons apart
      const j = Math.max(0, Math.min(n - 1, i));
      const [x, y, z] = [points[j * 3], points[j * 3 + 1], points[j * 3 + 2]];
      const a = Math.max(0, j - 1) * 3;
      const b = Math.min(n - 1, j + 1) * 3;
      const tx = points[b] - points[a]; const ty = points[b + 1] - points[a + 1]; const tz = points[b + 2] - points[a + 2];
      let sx: number; let sy: number; let sz: number;
      if (centre) { sx = x - centre.x; sy = y - centre.y; sz = z - centre.z; } else {
        const ex = eye.x - x; const ey = eye.y - y; const ez = eye.z - z;
        sx = ty * ez - tz * ey; sy = tz * ex - tx * ez; sz = tx * ey - ty * ex;
      }
      const k = j / (n - 1);
      const w = i === j ? (typeof width === 'number' ? width : width(k)) / (Math.hypot(sx, sy, sz) || 1) : 0;
      if (j && i === j) metres += Math.hypot(x - points[j * 3 - 3], y - points[j * 3 - 2], z - points[j * 3 - 1]);
      const s = typeof strength === 'number' ? strength : strength(k);
      const v = this.pairs++ * 2;
      this.pos.setXYZ(v, x - sx * w, y - sy * w, z - sz * w);
      this.pos.setXYZ(v + 1, x + sx * w, y + sy * w, z + sz * w);
      for (let q = 0; q < 2; q++) {
        this.uv.setXY(v + q, k, q);
        this.tone.setXYZW(v + q, color.r, color.g, color.b, s);
        this.kind.setXYZ(v + q, style, seed, metres);
      }
    }
  }

  end(): void {
    this.mesh.visible = this.pairs > 1;
    this.mesh.geometry.setDrawRange(0, Math.max(0, this.pairs - 1) * 6);
    for (const a of [this.pos, this.uv, this.tone, this.kind]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.pairs * 2 * a.itemSize);
      a.needsUpdate = true;
    }
  }
}
