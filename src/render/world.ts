import * as THREE from 'three/webgpu';
import { float, mix, mx_noise_float, normalMap, positionWorld, smoothstep, texture, time, vec2, vec3 } from 'three/tsl';
import { LEVELS, ROAD, type Level, type LevelId } from '../sim/levels';
import { makeFlame } from './flame';
import { StaticBatch, agedMaterial, type Kit } from './kit';
import type { Particles } from './particles';
import type { Quality } from './quality';
import { SCENERY } from './scenery';
import { Site, Terrain, type FireKind, type Lanterns, type Scenery } from './scenery/site';
import { VOLUME_LAYER } from './stage';

interface Flame { x: number; y: number; z: number; size: number; rate: number; acc: number; light: THREE.PointLight | null; base: number; phase: number; kind: FireKind }
type Surface = [color: THREE.Texture, normal: THREE.Texture, arm: THREE.Texture];

const FIRE_A = new THREE.Color(6.5, 2.6, 0.55);
const FIRE_B = new THREE.Color(1.8, 0.12, 0.01);
const SOUL_A = new THREE.Color(0.35, 3.6, 1.9);
const SOUL_B = new THREE.Color(0.02, 0.5, 0.42);
const FLAME: Record<FireKind, [THREE.Color, THREE.Color]> = { fire: [FIRE_A, FIRE_B], soul: [SOUL_A, SOUL_B], hex: [new THREE.Color(2.5, 0.75, 6), new THREE.Color(0.5, 0.05, 1.5)], cold: [new THREE.Color(0.6, 2.3, 5), new THREE.Color(0.04, 0.35, 1.3)] };
const EMBER = new THREE.Color(5, 1.4, 0.2);
const SMOKE = new THREE.Color(0.02, 0.018, 0.02);
const ALTAR_POWER = 210;

/** The place where the fight happens: ground, scenery, the sacred fire and all lasting lights. */
export class World {
  readonly group = new THREE.Group();
  /** 1 = healthy sacred fire, 0 = almost extinguished. */
  altarStrength = 1;
  level: Level = LEVELS[1];
  scenery: Scenery = SCENERY[1];
  terrain = new Terrain(this.level);
  /** These stay the same objects on every map: a change in the number of lights would compile every material again. */
  readonly altarLight = new THREE.PointLight(0xff8a35, ALTAR_POWER, 34, 1.75);
  readonly gateLight = new THREE.PointLight(0xffffff, 0, 18, 1.8);
  private readonly lamps = Array.from({ length: 6 }, () => new THREE.PointLight(0xffffff, 0, 13, 1.7));
  private readonly altarFlame = makeFlame(3.6, 5.2);
  private content: THREE.Group | null = null;
  private site: Site | null = null;
  private flames: Flame[] = [];
  private wanted: LevelId = 1;
  private readonly surfaces = new Map<string, Promise<Surface>>();
  private readonly propMaterials = new Map<string, THREE.Material>();

  constructor(private readonly kit: Kit, private readonly q: Quality) {
    const { altarLight: a, gateLight: g } = this;
    a.castShadow = q.altarShadow;
    a.shadow.mapSize.set(1024, 1024);
    a.shadow.bias = -0.004;
    a.shadow.normalBias = 0.06;
    a.shadow.radius = 3;
    a.layers.enable(VOLUME_LAYER);
    g.layers.enable(VOLUME_LAYER);
    this.group.add(a, g, this.altarFlame.mesh);
    this.lamps.forEach((l, i) => {
      if (i < 4 || q.volumeSteps > 50) l.layers.enable(VOLUME_LAYER);
      if (i < q.lamps) this.group.add(l);
    });
  }

  private surface(name: string): Promise<Surface> {
    let s = this.surfaces.get(name);
    if (!s) {
      const load = async (file: string, srgb: boolean) => {
        const t = await new THREE.TextureLoader().loadAsync(`./textures/${name}_${file}_1k.jpg`).catch(() => { throw new Error(`貼圖 ${name} 下載失敗`); }); // else it is an Event without a word
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 8;
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        return t;
      };
      s = Promise.all([load('diff', true), load('nor_gl', false), load('arm', false)]);
      s.catch(() => this.surfaces.delete(name)); // try again next time
      this.surfaces.set(name, s);
    }
    return s;
  }

  /** Builds a map in place of the present one. False when another one was asked for meanwhile. */
  async load(id: LevelId): Promise<boolean> {
    this.wanted = id;
    if (this.content && this.level.id === id) return true;
    const scenery = SCENERY[id];
    const [road, wild] = await Promise.all([this.surface(scenery.ground.road), this.surface(scenery.ground.wild)]);
    if (this.wanted !== id) return false;
    this.clear();
    const level = (this.level = LEVELS[id]);
    this.scenery = scenery;
    this.terrain = new Terrain(level, scenery.relief, scenery.bumps);
    const site = (this.site = new Site(level, this.terrain, this.kit, this.q));
    this.placeLights(site);
    this.placeLanterns(site, scenery.lanterns);
    scenery.build(site);
    for (const f of site.fires) this.flames.push({ ...f, rate: Math.min(16, 4 + f.size * 16), acc: 0, light: null, base: 0, phase: f.x + f.z });
    const props = site.batch.build((atlas) => this.propMaterial(atlas, scenery.aging?.(atlas) ?? { saturation: atlas === 'HalloweenBits' ? 0.42 : 0.3, tint: atlas === 'hexagons_medieval' ? 0x70747f : 0xa6aabb }));
    this.content = new THREE.Group();
    this.content.add(this.makeGround(road, wild), props, this.makeAltar(), this.makePads(road), site.group);
    this.group.add(this.content);
    return true;
  }

  /** Geometry and the materials made for this map are given back; props share theirs with other maps. */
  private clear(): void {
    const { content } = this;
    if (!content) return;
    this.group.remove(content);
    const shared = new Set<THREE.Material>(this.propMaterials.values());
    content.traverse((o) => {
      const mesh = o as THREE.Mesh;
      o.dispose();
      mesh.geometry?.dispose();
      for (const m of [mesh.material ?? []].flat()) if (!shared.has(m)) { m.dispose(); (m.userData.own as THREE.Texture | undefined)?.dispose(); }
    });
    this.content = null;
    this.flames = [];
  }

  private propMaterial(atlas: string, o: Parameters<typeof agedMaterial>[1]): THREE.Material {
    const key = `${atlas} ${JSON.stringify(o)}`;
    let m = this.propMaterials.get(key);
    if (!m) this.propMaterials.set(key, (m = agedMaterial(this.kit.map(atlas), o)));
    return m;
  }

  private placeLights({ level: { altar, gate } }: Site): void {
    this.altarLight.position.set(altar.x, 4.4, altar.z);
    this.altarFlame.mesh.position.set(altar.x, 2.7, altar.z);
    this.gateLight.position.set(gate.x + Math.sin(gate.yaw) * 4.6, 2.2, gate.z + Math.cos(gate.yaw) * 4.6);
    this.gateLight.color.setHex(this.scenery.gate.color);
    this.flames.push(
      { x: altar.x, y: 2.75, z: altar.z, size: 1.5, rate: 16, acc: 0, light: this.altarLight, base: ALTAR_POWER, phase: 0, kind: 'fire' },
      { x: 0, y: -50, z: 0, size: 0, rate: 0, acc: 0, light: this.gateLight, base: this.scenery.gate.power, phase: 2, kind: 'soul' },
    );
  }

  /** Posts along the road; each one is also a light source. */
  private placeLanterns(site: Site, l: Lanterns): void {
    const lamp = new THREE.Vector3(0, l.y ?? 2, 0);
    if (l.part) {
      const part = this.kit.get(l.prop).find((p) => p.name.endsWith(l.part!));
      if (!part) throw new Error(`"${l.prop}" has no part "${l.part}"`);
      part.geometry.computeBoundingBox();
      part.geometry.boundingBox!.getCenter(lamp);
    }
    this.lamps.forEach((light, i) => {
      const [x, z, rot] = l.at[i];
      const lean = (l.lean ?? 0) * (i % 2 ? -1 : 1);
      site.put(l.prop, x, z, { rot, scale: l.scale, lean });
      const c = lamp.clone().multiplyScalar(l.scale).applyEuler(new THREE.Euler(0, rot, lean, 'YXZ'));
      light.position.set(x + c.x, this.terrain.height(x, z) + c.y, z + c.z);
      light.color.setHex(l.color);
      const { x: lx, y, z: lz } = light.position;
      this.flames.push({ x: lx, y: y - 0.25, z: lz, size: l.flame ?? 0.42, rate: 10, acc: 0, light, base: l.power ?? 30, phase: i * 1.7, kind: l.kind });
    });
  }

  private makeGround(road: Surface, wild: Surface): THREE.Mesh {
    const look = this.scenery.ground;
    const { path, altar, gate } = this.level;
    const geo = new THREE.PlaneGeometry(150, 120, 300, 240).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, this.terrain.height(pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();

    // mask: r = distance to the road, g = distance to other paving (both 0..1 over 6 units)
    const mw = 512;
    const mh = 384;
    const area = { x: 64, z: 48 };
    const data = new Uint8Array(mw * mh * 4);
    const fx = Math.sin(gate.yaw);
    const fz = Math.cos(gate.yaw);
    for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) {
      const x = ((i + 0.5) / mw - 0.5) * area.x;
      const z = ((j + 0.5) / mh - 0.5) * area.z;
      const along = (x - gate.x) * fx + (z - gate.z) * fz - 3;
      const across = (x - gate.x) * fz - (z - gate.z) * fx;
      const court = Math.min(Math.hypot(x - altar.x, z - altar.z) - 3.2, Math.hypot(along * 0.8, across) - 2.6, this.scenery.paved?.(x, z) ?? Infinity);
      data.set([Math.min(255, path.distanceTo(x, z) * 42.5), Math.min(255, Math.max(0, court) * 42.5), 0, 255], (j * mw + i) * 4);
    }
    const mask = new THREE.DataTexture(data, mw, mh);
    mask.minFilter = mask.magFilter = THREE.LinearFilter;
    mask.needsUpdate = true;

    const p = positionWorld;
    const m = new THREE.MeshStandardNodeMaterial();
    m.userData.own = mask;
    const inside = smoothstep(0.5, 0.49, p.x.div(area.x).abs()).mul(smoothstep(0.5, 0.49, p.z.div(area.z).abs()));
    const mk = texture(mask, vec2(p.x.div(area.x).add(0.5), p.z.div(area.z).add(0.5)));
    const rough = mx_noise_float(p.xz.mul(0.9)).mul(0.6).add(mx_noise_float(p.xz.mul(3.1)).mul(0.35));
    const roadD = mk.r.mul(6).add(rough.mul(0.75 * (look.ragged ?? 1)));
    const court = mk.g.mul(6).add(rough.mul(0.9 * (look.ragged ?? 1)));
    const stone = smoothstep(ROAD + 0.35, ROAD - 0.35, roadD).max(smoothstep(0.5, -0.2, court)).mul(inside);
    const uvS = vec2(p.x, p.z.negate()).mul(look.roadScale ?? 0.21);
    const uvE = vec2(p.x, p.z.negate()).mul(look.wildScale ?? 0.13);
    const armS = texture(road[2], uvS);
    const armE = texture(wild[2], uvE);
    const wear = mx_noise_float(p.xz.mul(0.24)).mul(0.5).add(0.5);
    const stoneCol = texture(road[0], uvS).rgb.mul(vec3(...look.roadTint)).mul(armS.r);
    const earthCol = texture(wild[0], uvE).rgb.mul(mix(vec3(...look.wildDark), vec3(...look.wildLight), wear)).mul(armE.r);
    m.colorNode = mix(earthCol, stoneCol, stone);
    // rain-slick cobbles: puddles between the stones catch the torches
    const puddle = smoothstep(0.1, 0.45, mx_noise_float(p.xz.mul(0.45).add(3.3))).mul(stone).mul(look.wet ?? 1);
    m.roughnessNode = mix(armE.g.max(look.matt ?? 0), armS.g.mul(0.85), stone).mul(mix(float(1), float(0.38), puddle));
    const nS = texture(road[1], uvS).rgb;
    const nE = texture(wild[1], uvE).rgb;
    m.normalNode = normalMap(mix(nE, mix(nS, vec3(0.5, 0.5, 1), puddle.mul(0.55)), stone), vec2(1.15));
    const mesh = new THREE.Mesh(geo, m);
    mesh.receiveShadow = true;
    mesh.name = 'ground';
    return mesh;
  }

  /** The same on every map: this is what has to be defended. */
  private makeAltar(): THREE.Group {
    const { kit, level: { altar: { x, z } }, scenery: { low = [] } } = this;
    const b = new StaticBatch(kit);
    b.add('Dungeon/floor_foundation_allsides', x, z, { scale: 1.75, y: -2.95 });
    b.add('Dungeon/floor_foundation_allsides', x, z, { scale: 1.1, y: -1.25, rot: Math.PI / 4 });
    b.add('Dungeon/column', x, z, { scale: 1.5, y: 0.4 });
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      const [px, pz] = [x + Math.cos(a) * 3.9, z + Math.sin(a) * 3.9];
      if (low.includes(i)) b.add('Halloween/candle_triple', px, pz, { scale: 1.5 });
      else b.add(i === 1 ? 'Halloween/pillar' : 'Dungeon/pillar_decorated', px, pz, { scale: i === 3 ? 0.72 : 0.8, rot: -a + Math.PI / 2 });
    }
    const g = b.build((atlas) => this.propMaterial(atlas, { saturation: 0.35, tint: 0xc4bfb8, moss: 0.25 }));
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

  private makePads(road: Surface): THREE.Mesh {
    const { pads } = this.level;
    const p = positionWorld;
    const m = new THREE.MeshStandardNodeMaterial();
    const uvS = vec2(p.x.add(p.y), p.z.negate()).mul(0.3);
    m.colorNode = texture(road[0], uvS).rgb.mul(vec3(...(this.scenery.ground.padTint ?? [0.34, 0.36, 0.44])));
    m.roughnessNode = texture(road[2], uvS).g;
    const geo = new THREE.CylinderGeometry(1.45, 1.75, 0.42, 8);
    geo.computeVertexNormals();
    const mesh = new THREE.InstancedMesh(geo, m, pads.length);
    pads.forEach((q, i) => mesh.setMatrixAt(i, new THREE.Matrix4().makeRotationY(i * 1.3).setPosition(q.x, 0.14, q.z)));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.name = 'pads';
    return mesh;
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
      const [a, b] = FLAME[f.kind];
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
    for (const f of this.site?.frames ?? []) f(dt, now, glow, smoke);
  }
}
