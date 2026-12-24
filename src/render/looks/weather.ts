import * as THREE from 'three/webgpu';
import { cross, dFdx, dFdy, dot, float, mix, normalGeometry, normalViewGeometry, positionGeometry, positionView, sign, smoothstep, step, texture, vec3 } from 'three/tsl';
import { rng } from '../rng';

/** Age on everything the dead carry: grime, cracks, rust and dried blood. It sits in the pose the models were made in, so it stays in its place while they walk. */
const SIZE = 256;
/** pictures per unit of length */
const TILES = 0.8;

/** Noise that repeats after `period` cells. */
function periodic(period: number, seed: number): (x: number, y: number) => number {
  const r = rng(seed);
  const g = Array.from({ length: period * period }, () => { const a = r() * Math.PI * 2; return [Math.cos(a), Math.sin(a)]; });
  const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y) => { // x, y: 0..1 across the picture
    const [px, py] = [x * period, y * period];
    const [ix, iy] = [Math.floor(px), Math.floor(py)];
    const [fx, fy] = [px - ix, py - iy];
    const at = (cx: number, cy: number) => { const [gx, gy] = g[((ix + cx) % period) + ((iy + cy) % period) * period]; return gx * (fx - cx) + gy * (fy - cy); };
    const [u, v] = [ease(fx), ease(fy)];
    return ((at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v) * 1.5;
  };
}

/** red: broad patches, green: grain, blue: cracks, alpha: spots. */
function wearTexture(): THREE.DataTexture {
  const layers = (periods: number[], seed: number) => { const n = periods.map((p, i) => periodic(p, seed + i * 17)); return (x: number, y: number) => n.reduce((s, f, i) => s + f(x, y) / 2 ** i, 0); };
  const patches = layers([3, 7, 15], 1);
  const grain = layers([18, 37, 70], 2);
  const bendX = layers([5, 11], 3);
  const bendY = layers([5, 11], 4);
  const lines = periodic(5, 5);
  const twigs = periodic(12, 6);
  const spots = layers([6, 13, 29, 55], 7);
  const data = new Uint8Array(SIZE * SIZE * 4);
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const [x, y] = [i / SIZE, j / SIZE];
    // cracks follow the zero lines of bent noise
    const [bx, by] = [(x + bendX(x, y) * 0.05 + 1) % 1, (y + bendY(x, y) * 0.05 + 1) % 1];
    const crack = Math.max(1 - Math.abs(lines(bx, by)) * 22, 0.7 - Math.abs(twigs(bx, by)) * 16);
    data.set([byte(0.5 + patches(x, y) * 0.62), byte(0.5 + grain(x, y) * 0.6), byte(crack), byte(0.5 + spots(x, y) * 0.6)], (i + j * SIZE) * 4);
  }
  const t = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
let shared: THREE.DataTexture | null = null;

/** color, metal, rough: the clean surface. wear, gore: 0..1. seed: a different place on the picture for everybody. */
export function weathered(o: { color: any; metal: any; rough: any; wear: any; gore: any; seed: any }): { color: any; metal: any; rough: any; normal: any; /** 1 along cracks */ crack: any } {
  const map = (shared ??= wearTexture());
  const { wear, gore } = o;
  const rest = positionGeometry as any;
  const p = rest.mul(TILES).add((vec3 as any)(o.seed, o.seed.mul(1.7), o.seed.mul(2.3)));
  const w = (normalGeometry as any).abs().pow(vec3(4, 4, 4));
  const from = (uv: any, by: any) => (texture(map, uv) as any).mul(by);
  const age = from(p.zy, w.x).add(from(p.xz, w.y)).add(from(p.xy, w.z)).div(w.x.add(w.y).add(w.z).max(0.001)).toVar();
  const iron = smoothstep(0.12, 0.4, o.metal) as any;

  const low = smoothstep(1.0, 0.0, rest.y) as any;
  const dirt = (smoothstep(0.52, 0.86, age.r.oneMinus().add(low.mul(0.32))) as any).mul(wear).mul(0.8).toVar();
  const rust = (smoothstep(0.55, 0.74, age.a.mul(0.7).add(age.r.oneMinus().mul(0.3))) as any).mul(iron).mul(wear).toVar();
  const crack = age.b.mul(smoothstep(0.4, 0.6, age.a.oneMinus())).mul(wear).toVar();
  const blood = (smoothstep(0.615, 0.665, age.r.mul(0.75).add(age.g.mul(0.25))) as any).mul(gore).toVar();

  const one = float(1) as any;
  let c = o.color.mul(mix(one, mix(float(0.62), float(1.12), age.r).mul(mix(float(0.82), float(1.12), age.g)), wear));
  c = (mix as any)(c, c.mul(0.3).add(vec3(0.02, 0.013, 0.008)), dirt);
  c = c.mul(crack.mul(0.72).oneMinus());
  c = (mix as any)(c, vec3(0.19, 0.06, 0.018).mul(age.g.mul(1.3).add(0.25)), rust.mul(0.85));
  c = (mix as any)(c, vec3(0.12, 0.004, 0.003), blood.mul(0.93));

  const metal = o.metal.mul(rust.mul(0.9).oneMinus()).mul(dirt.mul(0.7).oneMinus()).mul(blood.oneMinus());
  const rough = (mix as any)((mix as any)(o.rough.add(age.g.sub(0.5).mul(0.35).mul(wear)), float(0.95), rust.max(dirt.mul(0.8))), float(0.34), blood).clamp(0.05, 1).max(wear.mul(0.42));

  // relief: the surface leans as the height changes from pixel to pixel
  const height = age.g.mul(0.2).add(age.r.mul(0.6)).sub(crack.mul(0.5)).add(rust.mul(0.25)).mul(0.04).mul(wear);
  const [sx, sy, n] = [dFdx(positionView) as any, dFdy(positionView) as any, normalViewGeometry as any];
  const [r1, r2] = [cross(sy, n) as any, cross(n, sx) as any];
  const det = dot(sx, r1) as any;
  const lean = (sign(det) as any).mul(r1.mul(dFdx(height)).add(r2.mul(dFdy(height))));
  const normal = (step(1e-12, det.abs()) as any).mix(n, det.abs().mul(n).sub(lean).normalize());
  return { color: c, metal, rough, normal, crack: age.b };
}
