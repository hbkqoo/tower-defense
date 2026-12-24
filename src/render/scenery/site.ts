import * as THREE from 'three/webgpu';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { ROAD, type Level } from '../../sim/levels';
import { StaticBatch, type agedMaterial, type Kit } from '../kit';
import type { Particles } from '../particles';
import type { Quality } from '../quality';
import { rng } from '../rng';
import type { Palette } from '../stage';

type RGB = [number, number, number];
/** colour of a flame: orange, green, violet, blue */
export type FireKind = 'fire' | 'soul' | 'hex' | 'cold';
export interface GroundLook {
  /** surfaces in public/textures (<name>_diff_1k.jpg, _nor_gl_1k.jpg, _arm_1k.jpg): the road, and everything beside it */
  road: string; wild: string;
  roadTint: RGB;
  /** the wild ground varies between these two */
  wildDark: RGB; wildLight: RGB;
  /** texture repeats per unit */
  roadScale?: number; wildScale?: number;
  /** 0 = bone dry, 1 = the usual puddles */
  wet?: number;
  /** the wild ground is at least this rough; for smooth textures that would mirror the moon */
  matt?: number;
  /** how frayed the edge of the road is: 1 = as usual, 0 = a clean line */
  ragged?: number;
  /** the stone platforms towers are built on; they use the texture of the road */
  padTint?: RGB;
}
export interface Lanterns {
  /** the post, and the part of it (end of its name) whose middle holds the flame; without a part the flame sits at height y */
  prop: string; part?: string; y?: number; scale: number;
  color: number; power?: number; kind: FireKind; flame?: number;
  /** they stand this much out of true, to one side and the other in turn */
  lean?: number;
  /** exactly six: x, z, rotation */
  at: [number, number, number][];
}
/** One place to fight in. The road, the build sites, the fire and the gate come from the level itself (sim/levels.ts). */
export interface Scenery {
  palette: Palette;
  ground: GroundLook;
  lanterns: Lanterns;
  /** light in the gate through which the dead arrive */
  gate: { color: number; power: number };
  /** which corners of the altar (0..3, starting at +x +z, then clockwise from above) have candles instead of a pillar, because a pillar would hide a build site */
  low?: number[];
  /** extra height of the wild ground; the road and the build sites stay flat. free = how much of it counts there: 0 beside them, 1 in the open */
  relief?(x: number, z: number, free: number): number;
  /** how much of the usual bumps and of the rising rim this place has; 1 when omitted, 0 = as flat as a floor */
  bumps?: number;
  /** paving beside the road: distance to it (0 or less = paved) */
  paved?(x: number, z: number): number;
  /** how the props of an atlas (HalloweenBits, texture = dungeon, hexagons_medieval, …) are tinted and aged */
  aging?(atlas: string): Parameters<typeof agedMaterial>[1];
  /** Places everything else. Runs again on every visit; whatever is added to site.group is thrown away afterwards. */
  build(site: Site): void;
}

const perlin = new ImprovedNoise();
/** Shape of the ground of one level. */
export class Terrain {
  constructor(readonly level: Level, private readonly relief: (x: number, z: number, free: number) => number = () => 0, private readonly bumps = 1) {}
  height(x: number, z: number): number {
    const { path, altar, gate, pads } = this.level;
    const road = path.distanceTo(x, z);
    let flat = Math.min(road / 3.2, Math.hypot(x - altar.x, z - altar.z) / 6, Math.hypot(x - gate.x, z - gate.z) / 7);
    for (const p of pads) flat = Math.min(flat, Math.hypot(x - p.x, z - p.z) / 3.2);
    const k = Math.min(1, Math.max(0, (flat - 0.75) / 1.1));
    const rim = Math.max(0, Math.hypot(x * 0.82, z * 1.06) - 25) * 0.16;
    const bumps = 0.55 * perlin.noise(x * 0.13, z * 0.13, 4.2) + 0.22 * perlin.noise(x * 0.37, z * 0.37, 1.1);
    const free = k * k * (3 - 2 * k);
    return free * ((bumps + 0.18) * this.bumps + this.relief(x, z, free)) + rim * this.bumps * (1 + 0.5 * perlin.noise(x * 0.09, z * 0.09, 8)) - (road < ROAD ? 0.05 : 0);
  }
}

export interface Placing { rot?: number; scale?: number; tilt?: number; lean?: number; y?: number }
type Frame = (dt: number, now: number, glow: Particles, smoke: Particles) => void;

/** What a scenery builds with. */
export class Site {
  /** props from the kit, merged to one mesh per texture */
  readonly batch: StaticBatch;
  /** for everything else */
  readonly group = new THREE.Group();
  /** always the same numbers, so that a place looks the same on every visit */
  readonly random: () => number;
  readonly frames: Frame[] = [];
  readonly fires: { x: number; y: number; z: number; size: number; kind: FireKind }[] = [];
  constructor(readonly level: Level, readonly terrain: Terrain, readonly kit: Kit, readonly quality: Quality) {
    this.batch = new StaticBatch(kit);
    this.random = rng(20261224 + (level.id - 1) * 7919);
  }
  /** Is there room? Negative margins allow small things close to the road. */
  free(x: number, z: number, margin: number): boolean {
    const { path, altar, gate, pads } = this.level;
    return path.distanceTo(x, z) > ROAD + margin && pads.every((p) => Math.hypot(p.x - x, p.z - z) > 2.3 + margin)
      && Math.hypot(x - altar.x, z - altar.z) > 5 + margin && Math.hypot(x - gate.x, z - gate.z) > 6 + margin;
  }
  /** Puts a prop on the ground. */
  put(name: string, x: number, z: number, o: Placing = {}): void { this.batch.add(name, x, z, { ...o, y: (o.y ?? 0) + this.terrain.height(x, z) }); }
  /** A small flame without a light of its own. */
  fire(x: number, y: number, z: number, size = 0.4, kind: FireKind = 'fire'): void { this.fires.push({ x, y, z, size, kind }); }
  /** Runs every frame: drifting leaves, bubbles, glints. dt is 0 while the game is paused. */
  everyFrame(f: Frame): void { this.frames.push(f); }
}
