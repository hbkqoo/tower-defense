import * as THREE from 'three/webgpu';
import {
  attribute, cameraPosition, cameraViewMatrix, cos, dot, float, floor, fract, length, max, mix, mx_noise_float, normalize, positionWorld, reflect, sin, smoothstep, time, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { moonColor } from '../stage';
import type { Site } from './site';

type RGB = [number, number, number];
export interface WaterLook {
  /** height of the surface; the ground lies lower wherever there is water */
  level: number;
  /** colour of deep water, of the shallows, and of the weed that floats on it */
  deep: RGB; shallow: RGB; weed: RGB;
  /** how much of the water the weed covers, 0..1 */
  weedy: number;
  /** what the surface mirrors: the sky, times the colour of the moon */
  sky: number;
  /** the mirrored moon: direction towards it, its radius as an angle, its colour (times the colour of the moonlight) */
  moon: THREE.Vector3; moonSize: number; moonGlow: RGB;
  /** how restless the surface is; below 0.2 the moon keeps its shape */
  swell: number;
  /** 1 = the lamps and the moon itself leave no highlights, only the mirrored moon does */
  rough: number;
}

/** Still water in every hollow of the ground (or only in part of it): one mesh, one material. */
export function water(s: Site, look: WaterLook, area = { x0: -75, x1: 75, z0: -60, z1: 60 }): void {
  const step = 1;
  const nx = Math.round((area.x1 - area.x0) / step);
  const nz = Math.round((area.z1 - area.z0) / step);
  const depth = Array.from({ length: (nx + 1) * (nz + 1) }, (_, i) => look.level - s.terrain.height(area.x0 + (i % (nx + 1)) * step, area.z0 + Math.floor(i / (nx + 1)) * step));
  const known = new Map<number, number>();
  const pos: number[] = [];
  const deep: number[] = [];
  const index: number[] = [];
  const corner = (i: number): number => {
    let k = known.get(i);
    if (k === undefined) {
      known.set(i, (k = deep.length));
      pos.push(area.x0 + (i % (nx + 1)) * step, look.level, area.z0 + Math.floor(i / (nx + 1)) * step);
      deep.push(depth[i]);
    }
    return k;
  };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i;
    const quad = [a, a + 1, a + nx + 1, a + nx + 2];
    if (quad.every((q) => depth[q] < -0.15)) continue; // dry
    const [p, q, r, t] = quad.map(corner);
    index.push(p, r, q, q, r, t);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('deep', new THREE.Float32BufferAttribute(deep, 1));
  g.setIndex(index);
  const mesh = new THREE.Mesh(g, waterMaterial(look));
  mesh.receiveShadow = true;
  mesh.renderOrder = -5; // below every other transparent thing
  mesh.name = 'water';
  s.group.add(mesh);
}

function waterMaterial(look: WaterLook): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false });
  const p = positionWorld.xz as any;
  const deep = attribute('deep', 'float') as any;
  const noise = mx_noise_float as any;
  // slope of the surface: long slow waves, small unrest …
  const t = time as any;
  const wave = (x: number, z: number, long: number, speed: number, steep: number) => vec2(x, z).mul(cos(dot(p, vec2(x, z)).mul(6.283 / long).add(t.mul(speed))).mul(steep));
  let slope = (wave(0.8, 0.6, 3.1, 0.8, 0.035) as any).add(wave(-0.5, 0.86, 1.9, 1.1, 0.03)).add(wave(0.97, -0.24, 1.2, 1.5, 0.02));
  const drift = vec3(p.mul(0.75), t.mul(0.22)) as any;
  slope = slope.add(vec2(noise(drift), noise(drift.add(vec3(31.7, 12.1, 0)))).mul(0.13));
  // … and rings, as if something below had moved: one now and then in every cell of 6 units
  const cell = floor(p.div(6)) as any;
  const chance = fract(sin(vec3(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)), dot(cell, vec2(419.2, 371.9))) as any).mul(43758.5)) as any;
  const from = (fract(p.div(6)) as any).sub(0.5).sub(chance.xy.sub(0.5).mul(0.35)).mul(6);
  const r = length(from) as any;
  const life = fract(t.mul(0.12).add(chance.z)) as any;
  const front = r.sub(life.mul(1.55)); // stays inside its cell
  const ring = (smoothstep(0.4, 0, front.abs()) as any).mul(life.oneMinus()).mul(smoothstep(0, 0.1, life)).mul(sin(front.mul(11))).mul(0.45);
  slope = slope.add(from.div(max(r, 0.05)).mul(ring));
  const n = normalize(vec3(slope.x.mul(-look.swell), 1, slope.y.mul(-look.swell))) as any;
  m.normalNode = normalize((cameraViewMatrix as any).mul(vec4(n, 0)).xyz) as any;

  const eye = normalize((positionWorld as any).sub(cameraPosition)) as any;
  const mirrored = normalize(reflect(eye, n) as any) as any;
  const grazing = (dot(eye, n) as any).abs().oneMinus().clamp(0, 1).pow(1.8);
  const toMoon = dot(mirrored, vec3(look.moon.x, look.moon.y, look.moon.z)) as any;
  const disc = smoothstep(Math.cos(look.moonSize), Math.cos(look.moonSize * 0.82), toMoon) as any;
  const sheen = (toMoon.max(0).pow(26) as any).mul(0.06).add(toMoon.max(0).pow(240).mul(0.5)).mul(look.swell);

  const patch = noise(p.mul(0.21)).mul(0.7).add(noise(p.mul(0.9)).mul(0.35)).add(noise(p.mul(3.4)).mul(0.22)) as any;
  const edge = 0.62 - look.weedy * 0.75;
  const weed = (smoothstep(edge, edge + 0.07, patch) as any).mul(smoothstep(0.02, 0.14, deep));
  const body = mix(vec3(...look.shallow), vec3(...look.deep), smoothstep(0.05, 0.75, deep)) as any;
  m.colorNode = mix(body, vec3(...look.weed).mul(noise(p.mul(5)).mul(0.35).add(0.9)), weed) as any;
  m.roughnessNode = mix(float(look.rough), float(0.9), weed);
  m.emissiveNode = (uniform(moonColor) as any).mul(grazing.mul(look.sky).add(sheen.mul(0.2).add(disc).mul(vec3(...look.moonGlow)))).mul(weed.mul(0.92).oneMinus());
  m.opacityNode = (smoothstep(0, 0.22, deep) as any).mul(0.94);
  return m;
}
