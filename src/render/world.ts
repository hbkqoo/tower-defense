import * as THREE from 'three/webgpu';
import { float, mix, mx_noise_float, normalMap, positionWorld, smoothstep, texture, time, vec2, vec3 } from 'three/tsl';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { ALTAR, CRYPT, PADS, PATH, PATH_HALF_WIDTH } from '../sim/level';
import { StaticBatch, agedMaterial, type Kit } from './kit';
import type { Particles } from './particles';
import type { Quality } from './quality';
import { rng } from './rng';
import { makeFlame } from './flame';
import { VOLUME_LAYER } from './stage';

interface Flame { x: number; y: number; z: number; size: number; rate: number; acc: number; light: THREE.PointLight | null; base: number; phase: number; kind: 'fire' | 'soul' }

export interface GroundTextures { stone: [THREE.Texture, THREE.Texture, THREE.Texture]; earth: [THREE.Texture, THREE.Texture, THREE.Texture] }

const FIRE_A = new THREE.Color(6.5, 2.6, 0.55);
const FIRE_B = new THREE.Color(1.8, 0.12, 0.01);
const SOUL_A = new THREE.Color(0.35, 3.6, 1.9);
const SOUL_B = new THREE.Color(0.02, 0.5, 0.42);
const EMBER = new THREE.Color(5, 1.4, 0.2);

const perlin = new ImprovedNoise();

export function groundHeight(x: number, z: number): number {
  const road = PATH.distanceTo(x, z);
  let flat = Math.min(road / 3.2, Math.hypot(x - ALTAR.x, z - ALTAR.z) / 6, Math.hypot(x - CRYPT.x, z - CRYPT.z) / 7);
  for (const p of PADS) flat = Math.min(flat, Math.hypot(x - p.x, z - p.z) / 3.2);
  const k = Math.min(1, Math.max(0, (flat - 0.75) / 1.1));
  const rim = Math.max(0, Math.hypot(x * 0.82, z * 1.06) - 25) * 0.16;
  const bumps = 0.55 * perlin.noise(x * 0.13, z * 0.13, 4.2) + 0.22 * perlin.noise(x * 0.37, z * 0.37, 1.1);
  return k * k * (3 - 2 * k) * (bumps + 0.18) + rim * (1 + 0.5 * perlin.noise(x * 0.09, z * 0.09, 8)) - (road < PATH_HALF_WIDTH ? 0.05 : 0);
}

export class World {
  readonly group = new THREE.Group();
  private readonly altarFlame = makeFlame(3.6, 5.2);
  readonly altarLight = new THREE.PointLight(0xff8a35, 210, 34, 1.75);
  readonly cryptLight = new THREE.PointLight(0x35ffb0, 90, 18, 1.8);
  /** 1 = healthy sacred fire, 0 = almost extinguished. */
  altarStrength = 1;
  private readonly flames: Flame[] = [];

  constructor(kit: Kit, ground: GroundTextures, private readonly q: Quality) {
    this.group.add(this.makeGround(ground), this.makeProps(kit), this.makeAltar(kit), this.makePads(ground));
    this.altarLight.position.set(ALTAR.x, 4.4, ALTAR.z);
    this.altarLight.castShadow = q.altarShadow;
    this.altarLight.shadow.mapSize.set(1024, 1024);
    this.altarLight.shadow.bias = -0.004;
    this.altarLight.shadow.normalBias = 0.06;
    this.altarLight.shadow.radius = 3;
    this.altarLight.layers.enable(VOLUME_LAYER);
    this.cryptLight.position.set(CRYPT.x + 4.6, 2.2, CRYPT.z + 0.2);
    this.cryptLight.layers.enable(VOLUME_LAYER);
    this.altarFlame.mesh.position.set(ALTAR.x, 2.7, ALTAR.z);
    this.group.add(this.altarLight, this.cryptLight, this.altarFlame.mesh);
    this.flames.push({ x: ALTAR.x, y: 2.75, z: ALTAR.z, size: 1.5, rate: 16, acc: 0, light: this.altarLight, base: 210, phase: 0, kind: 'fire' });
    for (const dz of [-2.6, 2.8]) this.flames.push({ x: CRYPT.x + 4.5, y: 1.35, z: CRYPT.z + dz, size: 0.55, rate: 13, acc: 0, light: null, base: 0, phase: dz, kind: 'soul' });
    this.flames.push({ x: 0, y: -50, z: 0, size: 0, rate: 0, acc: 0, light: this.cryptLight, base: 90, phase: 2, kind: 'soul' });
  }

  private makeGround(t: GroundTextures): THREE.Mesh {
    const w = 150;
    const h = 120;
    const geo = new THREE.PlaneGeometry(w, h, 300, 240).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, groundHeight(pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();

    // mask: r = distance to the road, g = distance to altar / crypt forecourt (both 0..1 over 6 units)
    const mw = 512;
    const mh = 384;
    const area = { x: 64, z: 48 };
    const data = new Uint8Array(mw * mh * 4);
    for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) {
      const x = ((i + 0.5) / mw - 0.5) * area.x;
      const z = ((j + 0.5) / mh - 0.5) * area.z;
      const court = Math.min(Math.hypot(x - ALTAR.x, z - ALTAR.z) - 3.2, Math.hypot((x - CRYPT.x - 3) * 0.8, z - CRYPT.z) - 2.6);
      data.set([Math.min(255, PATH.distanceTo(x, z) * 42.5), Math.min(255, Math.max(0, court) * 42.5), 0, 255], (j * mw + i) * 4);
    }
    const mask = new THREE.DataTexture(data, mw, mh);
    mask.minFilter = mask.magFilter = THREE.LinearFilter;
    mask.needsUpdate = true;

    const p = positionWorld;
    const m = new THREE.MeshStandardNodeMaterial();
    const inside = smoothstep(0.5, 0.49, p.x.div(area.x).abs()).mul(smoothstep(0.5, 0.49, p.z.div(area.z).abs()));
    const mk = texture(mask, vec2(p.x.div(area.x).add(0.5), p.z.div(area.z).add(0.5)));
    const rough = mx_noise_float(p.xz.mul(0.9)).mul(0.6).add(mx_noise_float(p.xz.mul(3.1)).mul(0.35));
    const road = mk.r.mul(6).add(rough.mul(0.75));
    const court = mk.g.mul(6).add(rough.mul(0.9));
    const stone = smoothstep(PATH_HALF_WIDTH + 0.35, PATH_HALF_WIDTH - 0.35, road).max(smoothstep(0.5, -0.2, court)).mul(inside);
    const uvS = vec2(p.x, p.z.negate()).mul(0.21);
    const uvE = vec2(p.x, p.z.negate()).mul(0.13);
    const armS = texture(t.stone[2], uvS);
    const armE = texture(t.earth[2], uvE);
    const wear = mx_noise_float(p.xz.mul(0.24)).mul(0.5).add(0.5);
    const stoneCol = texture(t.stone[0], uvS).rgb.mul(vec3(0.62, 0.66, 0.78)).mul(armS.r);
    const earthCol = texture(t.earth[0], uvE).rgb.mul(mix(vec3(0.3, 0.33, 0.34), vec3(0.44, 0.42, 0.4), wear)).mul(armE.r);
    m.colorNode = mix(earthCol, stoneCol, stone);
    // rain-slick cobbles: puddles between the stones catch the torches
    const puddle = smoothstep(0.1, 0.45, mx_noise_float(p.xz.mul(0.45).add(3.3))).mul(stone);
    m.roughnessNode = mix(armE.g, armS.g.mul(0.85), stone).mul(mix(float(1), float(0.38), puddle));
    const nS = texture(t.stone[1], uvS).rgb;
    const nE = texture(t.earth[1], uvE).rgb;
    m.normalNode = normalMap(mix(nE, mix(nS, vec3(0.5, 0.5, 1), puddle.mul(0.55)), stone), vec2(1.15));
    const mesh = new THREE.Mesh(geo, m);
    mesh.receiveShadow = true;
    mesh.name = 'ground';
    return mesh;
  }

  private makeProps(kit: Kit): THREE.Group {
    const b = new StaticBatch(kit);
    const r = rng(20261224);
    const free = (x: number, z: number, margin: number) =>
      PATH.distanceTo(x, z) > PATH_HALF_WIDTH + margin && PADS.every((p) => Math.hypot(p.x - x, p.z - z) > 2.3 + margin)
      && Math.hypot(x - ALTAR.x, z - ALTAR.z) > 5 + margin && Math.hypot(x - CRYPT.x, z - CRYPT.z) > 6 + margin;
    const put = (name: string, x: number, z: number, o: { rot?: number; scale?: number; tilt?: number; lean?: number; y?: number } = {}) =>
      b.add(name, x, z, { ...o, y: (o.y ?? 0) + groundHeight(x, z) });

    b.add('Halloween/crypt', CRYPT.x, CRYPT.z, { rot: Math.PI / 2 });
    for (const dz of [-2.6, 2.8]) b.add('Halloween/post_skull', CRYPT.x + 4.5, CRYPT.z + dz, { rot: Math.PI / 2 });
    b.add('Halloween/arch', -18.6, -9.35, { rot: Math.PI / 2 + 0.05, scale: 1.12 });

    // lantern posts along the road; each one is also a light source
    const lanterns: [number, number, number][] = [[-7.2, -12.1, 0], [-1.6, -3.4, 2.4], [-22.2, 3.4, 1.2], [-6.6, 11.8, 3.1], [6.1, -4.3, 2.2], [17.9, -8.4, 4.4]];
    const lampGeo = kit.get('Halloween/post_lantern').find((q) => q.name.endsWith('_lantern'))!.geometry;
    lampGeo.computeBoundingBox();
    const lamp = lampGeo.boundingBox!.getCenter(new THREE.Vector3());
    lanterns.forEach(([x, z, rot], i) => {
      put('Halloween/post_lantern', x, z, { rot, scale: 0.95 });
      const c = lamp.clone().multiplyScalar(0.95).applyAxisAngle(new THREE.Vector3(0, 1, 0), rot);
      const lx = x + c.x;
      const lz = z + c.z;
      const y = groundHeight(x, z) + c.y;
      const light = new THREE.PointLight(0xffa14d, 30, 13, 1.7);
      light.position.set(lx, y, lz);
      if (i < 4 || this.q.volumeSteps > 50) light.layers.enable(VOLUME_LAYER);
      if (i < this.q.lamps) this.group.add(light);
      this.flames.push({ x: lx, y: y - 0.25, z: lz, size: 0.42, rate: 10, acc: 0, light, base: 30, phase: i * 1.7, kind: 'fire' });
    });

    // graves in loose rows, everything a little crooked
    const graves = ['Halloween/gravestone', 'Halloween/grave_A', 'Halloween/grave_B', 'Halloween/gravemarker_A', 'Halloween/gravemarker_B', 'Halloween/grave_A_destroyed'];
    for (let gz = -13; gz <= 14; gz += 2.7) for (let gx = -22; gx <= 22; gx += 2.5) {
      const x = gx + (r() - 0.5) * 1.1;
      const z = gz + (r() - 0.5) * 0.9;
      if (r() > 0.62 || !free(x, z, 0.75)) continue;
      put(graves[Math.floor(r() * graves.length)], x, z, { rot: (r() - 0.5) * 0.5, scale: 0.62 + r() * 0.25, tilt: (r() - 0.5) * 0.16, lean: (r() - 0.5) * 0.2, y: -0.05 });
      if (r() < 0.22) put('Halloween/candle_triple', x + 0.5, z + 0.7, { scale: 0.8 });
    }
    const litter = ['Halloween/bone_A', 'Halloween/bone_B', 'Halloween/bone_C', 'Halloween/skull', 'Halloween/ribcage', 'Medieval/rock_single_B', 'Medieval/rock_single_C', 'Medieval/rock_single_D'];
    for (let i = 0; i < 130; i++) {
      const x = (r() - 0.5) * 50;
      const z = (r() - 0.5) * 34;
      if (!free(x, z, -0.1)) continue;
      const name = litter[Math.floor(r() * litter.length)];
      put(name, x, z, { rot: r() * 6.28, scale: name.startsWith('Medieval') ? 3 + r() * 4 : name.endsWith('skull') ? 0.36 + r() * 0.14 : 0.6 + r() * 0.35, tilt: (r() - 0.5) * 0.5, y: name.endsWith('ribcage') ? 0.25 : 0.02 });
    }
    for (const [name, x, z, rot, scale] of [
      ['Halloween/coffin_decorated', -7.6, -6.4, 0.5, 0.75], ['Halloween/coffin', 4.6, 8.2, -0.7, 0.75], ['Halloween/shrine_candles', -14.2, -2.2, 0.4, 0.95], ['Halloween/shrine', 6.6, 6.2, -0.4, 0.95],
      ['Dungeon/rubble_half', -20.6, -2.2, 0.3, 0.6], ['Dungeon/wall_broken', 4.2, -13.6, 0.12, 0.8], ['Dungeon/wall_archedwindow_open', 7.6, -14.2, -0.06, 0.8], ['Dungeon/wall_cracked', 21.6, 1.6, Math.PI / 2 + 0.1, 0.8],
      ['Dungeon/wall_arched', -13.4, 13.4, 0.1, 0.8], ['Dungeon/wall_broken', -10, 13.9, -0.12, 0.8], ['Halloween/plaque_candles', 16.6, 11.4, -0.8, 1],
    ] as [string, number, number, number, number][]) put(name, x, z, { rot, scale, y: -0.08 });

    // iron fence around the graveyard, broken in places
    const ring = 44;
    for (let i = 0; i < ring; i++) {
      const a = (i / ring) * Math.PI * 2;
      const x = Math.cos(a) * 27.5;
      const z = Math.sin(a) * 18.6;
      if (Math.hypot(x - CRYPT.x, z - CRYPT.z) < 6.5) continue;
      const rot = -Math.atan2(18.6 * Math.cos(a), -27.5 * Math.sin(a));
      const broken = r() < 0.25;
      if (r() < 0.9) put(broken ? 'Halloween/fence_broken' : 'Halloween/fence', x, z, { rot, scale: 0.8, lean: (r() - 0.5) * 0.12, y: -0.1 });
      if (i % 2 === 0) put(broken ? 'Halloween/fence_pillar_broken' : 'Halloween/fence_pillar', x + Math.sin(-rot) * 0.1, z, { rot, scale: 0.95, y: -0.1 });
    }
    // dead trees: a few inside, a dense dark ring outside
    const trees = ['Halloween/tree_dead_large', 'Halloween/tree_dead_medium', 'Halloween/tree_dead_small'];
    for (const [x, z, s] of [[-21, 10.2, 1.5], [5.6, 12.8, 1.35], [-1.8, 1.6, 1.1], [20.8, 4.8, 1.5], [15.6, -12.4, 1.4], [-6, -13.6, 1.3], [-20.4, 5.6, 1.15]]) put('Halloween/tree_dead_large', x, z, { rot: r() * 6.28, scale: s });
    for (let i = 0; i < 170; i++) {
      const a = r() * Math.PI * 2;
      const d = 1 + r() * 0.75;
      put(trees[Math.floor(r() * 3)], Math.cos(a) * 31.5 * d, Math.sin(a) * 22.5 * d, { rot: r() * 6.28, scale: 1.3 + r() * 1.5, lean: (r() - 0.5) * 0.15 });
    }
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + r() * 0.15;
      put(`Medieval/mountain_${'ABC'[i % 3]}`, Math.cos(a) * 62, Math.sin(a) * 49, { rot: r() * 6.28, scale: 9 + r() * 7, y: -3 });
    }
    return b.build((atlas) => agedMaterial(kit.map(atlas), { saturation: atlas === 'HalloweenBits' ? 0.42 : 0.3, tint: atlas === 'hexagons_medieval' ? 0x70747f : 0xa6aabb }));
  }

  private makeAltar(kit: Kit): THREE.Group {
    const b = new StaticBatch(kit);
    const { x, z } = ALTAR;
    b.add('Dungeon/floor_foundation_allsides', x, z, { scale: 1.75, y: -2.95 });
    b.add('Dungeon/floor_foundation_allsides', x, z, { scale: 1.1, y: -1.25, rot: Math.PI / 4 });
    b.add('Dungeon/column', x, z, { scale: 1.5, y: 0.4 });
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      if (i === 2) { b.add('Halloween/candle_triple', x + Math.cos(a) * 3.9, z + Math.sin(a) * 3.9, { scale: 1.5 }); continue; } // a pillar here would hide a build site
      b.add(i === 1 ? 'Halloween/pillar' : 'Dungeon/pillar_decorated', x + Math.cos(a) * 3.9, z + Math.sin(a) * 3.9, { scale: i === 3 ? 0.72 : 0.8, rot: -a + Math.PI / 2 });
    }
    const g = b.build((atlas) => agedMaterial(kit.map(atlas), { saturation: 0.35, tint: 0xc4bfb8, moss: 0.25 }));
    const bowl = new THREE.Mesh(
      new THREE.LatheGeometry([[0.12, 0], [0.7, 0.1], [1.15, 0.5], [1.3, 0.85], [1.18, 0.85], [0.95, 0.5], [0.1, 0.38]].map(([px, py]) => new THREE.Vector2(px, py)), 14),
      new THREE.MeshStandardNodeMaterial({ color: 0x14100e, roughness: 0.7, metalness: 0.3, side: THREE.DoubleSide, flatShading: true }),
    );
    bowl.position.set(x, 2.2, z);
    bowl.castShadow = false; // it would block the fire light above it
    const coals = new THREE.Mesh(new THREE.CircleGeometry(1.05, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicNodeMaterial());
    (coals.material as THREE.MeshBasicNodeMaterial).colorNode = mix(vec3(0.5, 0.03, 0), vec3(5, 1.5, 0.25), smoothstep(0.35, 0.75, mx_noise_float(vec3(positionWorld.xz.mul(4), time.mul(0.7))).mul(0.5).add(0.5)));
    coals.position.set(x, 2.82, z);
    g.add(bowl, coals);
    return g;
  }

  private makePads(t: GroundTextures): THREE.Group {
    const g = new THREE.Group();
    const p = positionWorld;
    const m = new THREE.MeshStandardNodeMaterial();
    const uvS = vec2(p.x.add(p.y), p.z.negate()).mul(0.3);
    m.colorNode = texture(t.stone[0], uvS).rgb.mul(vec3(0.34, 0.36, 0.44));
    m.roughnessNode = texture(t.stone[2], uvS).g;
    const geo = new THREE.CylinderGeometry(1.45, 1.75, 0.42, 8);
    geo.computeVertexNormals();
    const mesh = new THREE.InstancedMesh(geo, m, PADS.length);
    PADS.forEach((q, i) => mesh.setMatrixAt(i, new THREE.Matrix4().makeRotationY(i * 1.3).setPosition(q.x, 0.14, q.z)));
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
    return g;
  }

  update(dt: number, now: number, glow: Particles, smoke: Particles): void {
    this.altarFlame.strength.value += (this.altarStrength - this.altarFlame.strength.value) * Math.min(1, dt * 3);
    for (const f of this.flames) {
      const strength = f.light === this.altarLight ? 0.06 + 0.94 * Math.sqrt(this.altarFlame.strength.value) : 1;
      if (f.light) {
        const flicker = 0.86 + 0.09 * Math.sin(now * 11 + f.phase * 3) + 0.07 * Math.sin(now * 23.7 + f.phase) + 0.05 * Math.sin(now * 3.1 + f.phase);
        f.light.intensity = f.base * flicker * strength;
      }
      f.acc += dt * f.rate * this.q.particles;
      const [a, b] = f.kind === 'fire' ? [FIRE_A, FIRE_B] : [SOUL_A, SOUL_B];
      while (f.acc >= 1) {
        f.acc--;
        const s = f.size * strength;
        const an = Math.random() * 6.28;
        const rr = Math.sqrt(Math.random()) * s * 0.42;
        glow.spawn({
          x: f.x + Math.cos(an) * rr, y: f.y + Math.random() * 0.1 * s, z: f.z + Math.sin(an) * rr, vx: -Math.cos(an) * rr * 0.9, vz: -Math.sin(an) * rr * 0.9, vy: s * (1.1 + Math.random() * 0.9),
          life: 0.45 + Math.random() * 0.45, size: s * (0.55 + Math.random() * 0.35), endSize: s * 0.08, color: a, endColor: b, alpha: 0.42, fadeIn: 0.12,
        });
        if (f.size > 1 && Math.random() < 0.75) {
          glow.spawn({ x: f.x + (Math.random() - 0.5) * 1.4, y: f.y + 0.6, z: f.z + (Math.random() - 0.5) * 1.4, vx: (Math.random() - 0.3) * 1.3, vy: 1.6 + Math.random() * 2.2, vz: (Math.random() - 0.5) * 1.3, life: 1.6 + Math.random() * 2, size: 0.13, endSize: 0.03, color: EMBER, drag: 0.35 });
        }
        if (f.size > 1 && Math.random() < 0.05) smoke.spawn({ x: f.x, y: f.y + 2.4, z: f.z, vx: 0.4, vy: 1.3, life: 3.2, size: 1.2, endSize: 4, color: SMOKE, alpha: 0.16, fadeIn: 0.3 });
      }
    }
  }

}
const SMOKE = new THREE.Color(0.02, 0.018, 0.02);
