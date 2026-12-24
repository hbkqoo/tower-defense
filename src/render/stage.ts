import * as THREE from 'three/webgpu';
import {
  Fn, color, dot, float, fog, mix, mrt, mx_noise_float, normalize, positionLocal, pow, normalView, packNormalToRGB, pass, positionWorld, sample, screenCoordinate, screenUV, smoothstep, texture3D, time,
  uniform, unpackRGBToNormal, vec2, vec3, vec4,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js';
import { ssao } from 'three/addons/tsl/display/SSAONode.js';
import { bayer16 } from 'three/addons/tsl/math/Bayer.js';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import type { Quality } from './quality';

export const VOLUME_LAYER = 10;
const MOON_COLD = new THREE.Color(0x8fb4ff);
const MOON_BLOOD = new THREE.Color(0xff4a34);

/** Renderer, moon, fog volume and the post-processing chain. */
export class Stage {
  readonly renderer: THREE.WebGPURenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(32, 1, 1, 220);
  readonly moon: THREE.SpotLight;
  readonly hemi: THREE.HemisphereLight;
  /** 0 = cold moonlight, 1 = blood moon. */
  readonly blood = uniform(0);
  /** Full-screen flash / damage pulse, 0..1. */
  readonly danger = uniform(0);
  readonly fogAmount = uniform(1);
  private pipeline!: THREE.RenderPipeline;
  private readonly noise3d = noiseTexture(64);

  constructor(private readonly q: Quality, forceWebGL = false) {
    this.renderer = new THREE.WebGPURenderer({ antialias: false, forceWebGL });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, q.pixelRatio) * (q.pixelRatio < 1 ? q.pixelRatio : 1));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    const night = mix(color(0x070b16), color(0x160507), this.blood);
    this.scene.add(skyDome(this.blood));
    const edge = positionWorld.xz.mul(vec2(0.82, 1.06)).length();
    this.scene.fogNode = fog(night, smoothstep(24, 58, edge).mul(0.97));

    this.hemi = new THREE.HemisphereLight(0x5a74b8, 0x241c2c, 0.95);
    this.scene.add(this.hemi);

    // The volumetric material only accepts positional lights, so the moon is a distant spot light with no falloff.
    const moon = new THREE.SpotLight(MOON_COLD, 3.4, 0, 0.36, 0.35, 0);
    moon.position.set(-46, 74, -52);
    moon.target.position.set(0, 0, 0);
    moon.castShadow = true;
    moon.shadow.mapSize.set(q.moonShadow, q.moonShadow);
    moon.shadow.camera.near = 50;
    moon.shadow.camera.far = 150;
    moon.shadow.bias = -0.0006;
    moon.shadow.normalBias = 0.05;
    moon.shadow.radius = 3;
    moon.map = cloudCookie();
    moon.layers.enable(VOLUME_LAYER);
    this.moon = moon;
    this.scene.add(moon, moon.target);
  }

  async init(host: HTMLElement): Promise<void> {
    await this.renderer.init();
    host.appendChild(this.renderer.domElement);
    this.buildPipeline();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  get backendName(): string {
    return (this.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL2';
  }

  private buildPipeline(): void {
    const { q, scene, camera } = this;
    const pipeline = new THREE.RenderPipeline(this.renderer);
    const scenePass = pass(scene, camera, { samples: q.msaa });
    const depth = scenePass.getTextureNode('depth');
    let rgb: any = (scenePass.getTextureNode('output') as any).rgb;

    if (q.ssao) {
      const pre = pass(scene, camera, { type: THREE.UnsignedByteType, samples: 0 });
      (pre as any).transparent = false;
      pre.setMRT(mrt({ output: packNormalToRGB(normalView) }));
      const normals = sample((uv: any) => unpackRGBToNormal(pre.getTextureNode().sample(uv) as any)) as any;
      const occlusion = ssao(pre.getTextureNode('depth') as any, normals, camera) as any;
      occlusion.radius.value = 1.1;
      occlusion.intensity.value = 1.7;
      rgb = rgb.mul(mix(float(1), occlusion.getTextureNode().sample(screenUV).r, 0.8));
    }

    if (q.volumetric) {
      this.makeVolume(depth);
      const layers = new THREE.Layers();
      layers.set(VOLUME_LAYER);
      const volumePass = pass(scene, camera, { depthBuffer: false, samples: 0 });
      volumePass.setLayers(layers);
      volumePass.setResolutionScale(q.volumeScale);
      const soft = gaussianBlur(volumePass as any, 0.7) as any;
      rgb = rgb.mul(soft.a.oneMinus().max(0)).add(soft.rgb);
    }

    const glow = bloom(vec4(rgb, 1) as any, 0.55, 0.65, 0.85);
    let out: any = rgb.add((glow as any).rgb);

    // grade: cool shadows, warm highlights, vignette and a red pulse when the altar is hit
    const luma = out.dot(vec3(0.2126, 0.7152, 0.0722));
    const tint = mix(mix(vec3(0.86, 0.95, 1.16), vec3(1.12, 0.88, 0.86), this.blood), vec3(1.05, 1.0, 0.94), smoothstep(0.05, 0.7, luma));
    out = out.mul(tint);
    const fromCentre = screenUV.sub(0.5).mul(vec2(1.05, 1.15)).length();
    const vignette = smoothstep(0.86, 0.32, fromCentre);
    out = out.mul(mix(float(0.3), float(1), vignette));
    out = out.add(vec3(0.55, 0.02, 0.01).mul(vignette.oneMinus()).mul(this.danger));
    pipeline.outputNode = vec4(out, 1);
    this.pipeline = pipeline;
  }

  private makeVolume(sceneDepth: any): void {
    const material = new THREE.VolumeNodeMaterial();
    material.steps = this.q.volumeSteps;
    material.offsetNode = bayer16(screenCoordinate as any) as any;
    material.depthNode = sceneDepth.sample(screenUV);
    material.scatteringAnisotropyNode = float(0.25);
    const density = Fn(({ positionRay }: any) => {
      const p = positionRay as any;
      const drift = vec3(time.mul(0.35), time.mul(0.05), time.mul(0.16));
      const grain = (scale: number, speed: number) => texture3D(this.noise3d, p.add(drift.mul(speed)).mul(scale).fract(), 0).r;
      const n = grain(0.035, 1).mul(0.7).add(grain(0.09, 1.8).mul(0.45));
      const ground = p.y.max(0).mul(-0.55).exp().mul(3.6);
      return ground.add(0.6).mul(smoothstep(0.34, 0.9, n)).mul(this.fogAmount).mul(0.3);
    });
    material.scatteringNode = density as any;
    const haze = mix(vec3(0.024, 0.034, 0.066), vec3(0.075, 0.014, 0.012), this.blood);
    material.scatteringEmissiveNode = Fn(({ positionRay }: any) => haze.mul((density as any)({ positionRay }))) as any;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(78, 11, 50), material);
    mesh.position.y = 5.2;
    mesh.receiveShadow = true;
    mesh.layers.set(VOLUME_LAYER);
    mesh.name = 'fog-volume';
    this.scene.add(mesh);
  }

  setBlood(v: number): void {
    this.blood.value = v;
    this.moon.color.copy(MOON_COLD).lerp(MOON_BLOOD, v);
    this.hemi.color.setHex(0x4a62a0).lerp(new THREE.Color(0x8a3038), v);
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    // keep the whole board visible on narrow windows
    this.camera.fov = w / h > 1.6 ? 32 : Math.min(62, (2 * Math.atan(Math.tan((32 * Math.PI) / 360) * (1.6 / (w / h))) * 180) / Math.PI);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  render(): void { this.pipeline.render(); }
}

/** Drawn as a mesh: a scene background would also fill the alpha of the fog pass. */
function skyDome(blood: any): THREE.Mesh {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  const d = normalize(positionLocal) as any;
  const horizon = mix(color(0x0b1224), color(0x2a0709), blood);
  const zenith = mix(color(0x02040a), color(0x0a0204), blood);
  const clouds = smoothstep(0, 0.6, (mx_noise_float as any)(d.mul(vec3(3, 9, 3)).add(vec3(time.mul(0.01), 0, 0))));
  const stars = smoothstep(0.72, 0.8, (mx_noise_float as any)(d.mul(90))).mul(smoothstep(0.05, 0.4, d.y)).mul(clouds.oneMinus());
  const toMoon = dot(d, normalize(vec3(-0.35, 0.3, -0.88)) as any) as any;
  const disc = smoothstep(0.9985, 0.9989, toMoon).mul(mix(vec3(2.4, 2.7, 3.2), vec3(4, 0.5, 0.3), blood));
  const halo = (pow as any)(toMoon.max(0), 60).mul(0.35).mul(mix(vec3(0.3, 0.42, 0.75), vec3(0.8, 0.12, 0.08), blood));
  m.colorNode = mix(horizon, zenith, smoothstep(-0.05, 0.55, d.y)).add(clouds.mul(0.012)).add(stars.mul(0.7)).add(disc).add(halo) as any;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(140, 32, 20), m);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

function noiseTexture(size: number): THREE.Data3DTexture {
  const perlin = new ImprovedNoise();
  const data = new Uint8Array(size ** 3);
  // blend copies so that the texture tiles without seams
  const at = (x: number, y: number, z: number) => perlin.noise(x * 5, y * 5, z * 5) + 0.5 * perlin.noise(x * 11 + 7, y * 11, z * 11);
  let i = 0;
  for (let z = 0; z < size; z++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size; const v = y / size; const w = z / size;
    let sum = 0;
    for (const [a, fa] of [[u, 1 - u], [u - 1, u]]) for (const [b, fb] of [[v, 1 - v], [v - 1, v]]) for (const [c, fc] of [[w, 1 - w], [w - 1, w]]) sum += at(a + 3, b + 3, c + 3) * fa * fb * fc;
    data[i++] = Math.max(0, Math.min(255, 128 + 210 * sum));
  }
  const t = new THREE.Data3DTexture(data, size, size, size);
  t.format = THREE.RedFormat;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/** Gaps between clouds: projected by the moon, so they become visible shafts in the fog. */
function cloudCookie(): THREE.CanvasTexture {
  const s = 512;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d')!;
  const img = g.createImageData(s, s);
  const perlin = new ImprovedNoise();
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    let n = 0;
    for (let o = 0, a = 0.6, f = 5; o < 4; o++, a *= 0.5, f *= 2.1) n += a * perlin.noise((x / s) * f + 9.2, (y / s) * f + 1.7, o * 3.1);
    const k = Math.min(1, Math.max(0, (n + 0.16) / 0.3));
    const v = 255 * (0.2 + 0.8 * k * k * (3 - 2 * k));
    img.data.set([v, v, v, 255], (y * s + x) * 4);
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}
