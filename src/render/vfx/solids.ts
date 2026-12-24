import * as THREE from 'three/webgpu';
import { attribute, cos, float, mix, normalView, positionGeometry, positionViewDirection, sin, smoothstep, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Batch } from './pool';

interface Spike { x: number; z: number; h: number; w: number; yaw: number; lean: number; color: THREE.Color; t: number; life: number }
interface Rock { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; ax: number; ay: number; sx: number; sy: number; color: THREE.Color; heat: number; t: number; life: number; kind: Piece }
/** plate: a flat splinter of armour or ice */
const KINDS = ['stone', 'plate', 'bone', 'skull'] as const;
export type Piece = (typeof KINDS)[number];
/** how high the middle lies when it rests, for a piece of size 1 */
const FLOOR: Record<Piece, number> = { stone: 0.3, plate: 0.12, bone: 0.12, skull: 0.45 };

/** Turned about y so that +x comes to lie at that angle on the board. */
const turned = (p: any, a: any): any => vec3(p.x.mul(cos(a)).sub(p.z.mul(sin(a))), p.y, p.x.mul(sin(a)).add(p.z.mul(cos(a))));

/** Spikes of ice and crystal that shoot out of the ground, and rubble that is thrown about. */
export class Solids {
  readonly meshes: THREE.Mesh[];
  /** called when a spike is about to break */
  onBreak: (x: number, y: number, z: number, color: THREE.Color) => void = () => {};
  private readonly spikes: Spike[] = [];
  private readonly rocks: Rock[] = [];
  private readonly spikeBatch: Batch;
  private readonly rockBatch: Batch;
  private readonly plateBatch: Batch;
  private readonly boneBatch: Batch;
  private readonly skullBatch: Batch;

  constructor(private readonly capacity: number) {
    const at = attribute('at', 'vec4') as any;
    const how = attribute('how', 'vec4') as any;
    const tone = attribute('tone', 'vec4') as any;
    const p = positionGeometry as any;

    const ice = new THREE.MeshStandardNodeMaterial({ roughness: 0.15, metalness: 0.05, flatShading: true });
    // at: x, y, z, height; how: width, yaw, lean, 0
    const grown = vec3(p.x.mul(how.x), p.y.mul(at.w), p.z.mul(how.x));
    const leaning = vec3(grown.x.add(p.y.mul(at.w).mul(how.z)), grown.y, grown.z);
    ice.positionNode = turned(leaning, how.y).add(at.xyz);
    const facing = (normalView as any).dot(positionViewDirection).clamp(0, 1);
    ice.colorNode = tone.rgb.div(tone.r.max(tone.g).max(tone.b).add(0.01)).mul(0.6).add(0.25);
    ice.emissiveNode = tone.rgb.mul(mix(float(0.42), float(0.03), facing.pow(0.6))).mul(smoothstep(-0.2, 1, p.y).mul(0.8).add(0.3)).mul(tone.w) as any;
    const cone = new THREE.ConeGeometry(1, 1, 5, 2).translate(0, 0.5, 0).toNonIndexed();
    // thickest a little above the ground, like a crystal
    const v = cone.attributes.position;
    for (let i = 0; i < v.count; i++) if (v.getY(i) < 0.01) v.setXYZ(i, v.getX(i) * 0.62, v.getY(i), v.getZ(i) * 0.62); else if (v.getY(i) < 0.9) v.setY(i, 0.32);
    this.spikeBatch = new Batch(cone, ice, capacity, ['at', 'how', 'tone'], 0);

    const rock = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, flatShading: true });
    // at: x, y, z, size; how: angles; tone.w: heat
    const tumbling = turned(turned(p.mul(at.w), how.y).yxz, how.x).yxz.add(at.xyz);
    rock.positionNode = tumbling;
    rock.colorNode = vec3(0.085, 0.075, 0.075);
    rock.emissiveNode = tone.rgb.mul(tone.w) as any;
    const bone = new THREE.MeshStandardNodeMaterial({ roughness: 0.75, flatShading: true });
    bone.positionNode = tumbling;
    // eye sockets are black
    bone.colorNode = tone.rgb.min(1).mul(attribute('shade', 'float') as any);
    bone.emissiveNode = tone.rgb.mul(tone.w.add(0.05)).mul(attribute('shade', 'float') as any) as any;
    this.rockBatch = new Batch(new THREE.DodecahedronGeometry(0.5).scale(1, 0.7, 0.85), rock, capacity, ['at', 'how', 'tone'], 0);
    const plate = new THREE.MeshStandardNodeMaterial({ roughness: 0.4, metalness: 0.35, flatShading: true });
    plate.positionNode = tumbling;
    plate.colorNode = tone.rgb.min(1);
    plate.emissiveNode = tone.rgb.mul(tone.w.add(0.06)) as any;
    this.plateBatch = new Batch(new THREE.OctahedronGeometry(0.5).applyMatrix4(new THREE.Matrix4().makeShear(0.3, 0.2, 0, 0, 0.3, 0)).scale(1.25, 0.26, 0.7), plate, capacity, ['at', 'how', 'tone'], 0);
    this.boneBatch = new Batch(femur(), bone, capacity, ['at', 'how', 'tone'], 0);
    this.skullBatch = new Batch(skull(), bone, 32, ['at', 'how', 'tone'], 0);
    this.meshes = [this.spikeBatch.mesh, this.rockBatch.mesh, this.plateBatch.mesh, this.boneBatch.mesh, this.skullBatch.mesh];
    for (const m of this.meshes) m.receiveShadow = true;
  }

  spike(x: number, z: number, h: number, w: number, lean: number, yaw: number, color: THREE.Color, life: number, wait = 0): void {
    if (this.spikes.length < this.capacity) this.spikes.push({ x, z, h, w, yaw, lean, color, t: -wait, life });
  }
  rock(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, color: THREE.Color, heat: number, life: number, kind: Piece = 'stone'): void {
    if (this.rocks.length < this.capacity) this.rocks.push({ x, y, z, vx, vy, vz, size, color, heat, ax: Math.random() * 6, ay: Math.random() * 6, sx: (Math.random() - 0.5) * 22, sy: (Math.random() - 0.5) * 22, t: 0, life, kind });
  }

  clear(): void { this.spikes.length = this.rocks.length = 0; this.update(0); }

  update(dt: number): void {
    this.spikeBatch.begin();
    for (let i = 0; i < this.spikes.length; i++) {
      const s = this.spikes[i];
      s.t += dt;
      if (s.t < 0) continue;
      if (s.t >= s.life) { this.onBreak(s.x, s.h * 0.5, s.z, s.color); this.spikes.splice(i--, 1); continue; }
      const k = Math.min(1, s.t / 0.13);
      const up = k < 1 ? 1.15 * (1 - (1 - k) ** 3) : 1 + 0.15 * Math.max(0, 1 - (s.t - 0.13) / 0.1);
      const flash = 1 + 1.6 * Math.max(0, 1 - s.t / 0.2);
      this.spikeBatch.add(s.x, -0.1, s.z, s.h * up, s.w * (0.5 + 0.5 * Math.min(1, up)), s.yaw, s.lean, 0, s.color.r, s.color.g, s.color.b, flash);
    }
    this.spikeBatch.end();
    const batches = [this.rockBatch, this.plateBatch, this.boneBatch, this.skullBatch];
    for (const b of batches) b.begin();
    for (let i = 0; i < this.rocks.length; i++) {
      const r = this.rocks[i];
      r.t += dt;
      if (r.t >= r.life) { this.rocks.splice(i--, 1); continue; }
      r.vy -= 22 * dt;
      r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt;
      r.ax += r.sx * dt; r.ay += r.sy * dt;
      const floor = r.size * FLOOR[r.kind];
      if (r.y < floor && r.vy < 0) { r.y = floor; r.vy *= -0.32; r.vx *= 0.55; r.vz *= 0.55; r.sx *= 0.4; r.sy *= 0.4; }
      const left = Math.min(1, (r.life - r.t) / 0.35);
      const heat = r.heat * Math.max(0, 1 - r.t / (r.life * 0.7)) ** 2;
      batches[KINDS.indexOf(r.kind)].add(r.x, r.y, r.z, r.size * left, r.ax, r.ay, 0, 0, r.color.r, r.color.g, r.color.b, heat);
    }
    for (const b of batches) b.end();
  }
}

/** Only what the shaders of the pieces read: where, which way it faces, and how light it is. */
function shaded(g: THREE.BufferGeometry, light: number): THREE.BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.computeVertexNormals();
  flat.deleteAttribute('uv');
  flat.setAttribute('shade', new THREE.Float32BufferAttribute(new Array(flat.attributes.position.count).fill(light), 1));
  return flat;
}
function femur(): THREE.BufferGeometry {
  const knob = (x: number, y: number) => shaded(new THREE.IcosahedronGeometry(0.13, 0).translate(x, y, 0), 1);
  return mergeGeometries([shaded(new THREE.CylinderGeometry(0.07, 0.08, 0.95, 5, 1, true), 0.9), knob(0.08, 0.5), knob(-0.08, 0.5), knob(0.09, -0.5), knob(-0.07, -0.5)]);
}
function skull(): THREE.BufferGeometry {
  const ball = (r: number, x: number, y: number, z: number, light: number, sy = 1, sz = 1) => shaded(new THREE.IcosahedronGeometry(r, 1).scale(1, sy, sz).translate(x, y, z), light);
  return mergeGeometries([ball(0.5, 0, 0.1, 0, 1, 0.95, 1.1), shaded(new THREE.BoxGeometry(0.46, 0.3, 0.42).translate(0, -0.38, 0.24), 0.92), ball(0.15, 0.2, 0.02, 0.44, 0.04), ball(0.15, -0.2, 0.02, 0.44, 0.04), ball(0.07, 0, -0.2, 0.5, 0.04)]);
}
