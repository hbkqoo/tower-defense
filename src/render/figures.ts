import * as THREE from 'three/webgpu';
import { float, mix, mx_noise_float, normalMap, normalViewGeometry, normalWorldGeometry, positionGeometry, positionViewDirection, positionWorld, smoothstep, step, texture, uniform, uv, vec3, Fn } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { perObject, type Attachment, type CharacterFactory, type Recipe, type Rig } from './characters';
import { fists, rivetGun, type HeroLookId } from './looks/heroes';
import { weld, type Extra } from './weld';

/**
 * People with the proportions of real ones, each from a file of his own. They have another skeleton than the figures of the kit,
 * and learn the same clips: every bone turns, seen from outside, just as the one of the kit does.
 */
export interface Paint { /** makes dark cloth lighter */ light?: number; /** blue and purple cloth gets this colour */ dye?: number; /** shines by itself along the edges and on bright metal */ glow?: number;
  /** whatever is painted in this colour shines: eyes, crystals */ shine?: { of: number; as: number; much: number; /** only what is as bright as this (0..1) */ from?: number };
  /** half transparent, and nothing but mist further down */ ghost?: boolean;
}
/** Something held or worn: a file, or a shape made in code. In a hand it is placed as with the kit; elsewhere upright, measured from the joint. */
export interface Thing extends Paint { file?: string; attach?: Attachment; hand: 'l' | 'r' | 'head' | 'chest' | 'hips'; at?: [number, number, number]; turn?: [number, number, number]; scale?: number; /** a name, for what can be taken from him */ part?: string }
export interface FigureLook extends Paint {
  /** below public/models */ file: string;
  /** height in units */ tall: number;
  /** straightens the back of one who stoops already (radians) */ upright?: number;
  /** what he holds and wears */ arms?: Thing[];
  /** what is grown together with his right hand: which way it points in the file, and along which axis the kit holds such things */
  held?: { way: [number, number, number]; as: 'y' | 'z'; /** turned about itself */ roll?: number };
  /** walks upright and swings its arms, without the posture that the figure of the kit has */ free?: boolean;
  /** limbs that keep a posture, instead of those of the kit */ hold?: Recipe['hold'];
}

export const FIGURES: Partial<Record<HeroLookId, FigureLook>> = {
  crusader: { file: 'heroes/crusader', tall: 3.4, light: 1.2, arms: [{ file: 'heroes/mace', hand: 'r', at: [0, 0.45, 0], turn: [0, 0, Math.PI / 2], scale: 2, glow: 0xffb040 }, { file: 'heroes/tower-shield', hand: 'l', at: [-0.7, 0, -0.2], turn: [Math.PI, 0, -Math.PI / 2], scale: 1.1, glow: 0xffb040 }] },
  barbarian: { file: 'heroes/barbarian', tall: 3.2, light: 1.5, arms: (['r', 'l'] as const).map((hand) => ({ file: 'heroes/battle-axe', hand, at: [0, 0.4, 0], turn: [0, 0, Math.PI / 2], scale: 2.7, glow: 0x4ab0ff })) },
  sorceress: { file: 'heroes/sorceress', tall: 3.15, light: 1.5, dye: 0xd8301c, held: { way: [-0.08, 0.99, 0.08], as: 'y' } },
  amazon: { file: 'heroes/amazon', tall: 3.6, light: 1.15, held: { way: [0, 1, 0], as: 'y' } },
  druid: { file: 'heroes/druid', tall: 3.4, light: 1.25, arms: [{ file: 'heroes/wizard-staff', hand: 'r', at: [0, 0.2, 0], turn: [0, 0, Math.PI / 2], scale: 2, glow: 0x7cff3a }] },
  bear: { file: 'heroes/bear', tall: 4.1, light: 1.25 },
  necromancer: { file: 'heroes/necromancer', tall: 3.4, light: 2, held: { way: [-0.07, 0.99, 0.07], as: 'y' } },
  hunter: { file: 'heroes/hunter', tall: 3.25, light: 2.1, held: { way: [-0.27, -0.38, 0.88], as: 'z', roll: Math.PI / 2 } },
  assassin: { file: 'heroes/assassin', tall: 3, light: 1.9, arms: (['r', 'l'] as const).map((hand) => ({ file: 'heroes/katana', hand, at: [0, 0.45, 0], turn: [0, 0, Math.PI / 2], scale: 1.6, glow: 0x3ce0ff })) },
  monk: { file: 'heroes/monk', tall: 3.15, light: 0.95, arms: fists.map((f, i) => ({ attach: { ...f, bone: 'chest' as const }, hand: i ? 'l' as const : 'r' as const, turn: [0, 0, Math.PI / 2] as [number, number, number], scale: 0.55 })) },
  artificer: { file: 'heroes/artificer', tall: 3.1, light: 1.25, arms: [{ attach: rivetGun, hand: 'r' }] },
};

/** bone of the kit -> bone of the figure */
const BONES: [string, string][] = [
  ['hips', 'Hips'], ['spine', 'Spine'], ['chest', 'Spine02'], ['head', 'Head'],
  ['upperarml', 'LeftArm'], ['lowerarml', 'LeftForeArm'], ['handl', 'LeftHand'], ['upperarmr', 'RightArm'], ['lowerarmr', 'RightForeArm'], ['handr', 'RightHand'],
  ['upperlegl', 'LeftUpLeg'], ['lowerlegl', 'LeftLeg'], ['footl', 'LeftFoot'], ['upperlegr', 'RightUpLeg'], ['lowerlegr', 'RightLeg'], ['footr', 'RightFoot'],
];
/** which way a limb points: from this joint to that one, in both skeletons; the hand follows the arm */
const ALONG: Record<string, [string, string, string, string]> = {};
for (const [k, s] of [['l', 'Left'], ['r', 'Right']]) {
  ALONG[`upperarm${k}`] = [`upperarm${k}`, `lowerarm${k}`, `${s}Arm`, `${s}ForeArm`];
  ALONG[`lowerarm${k}`] = ALONG[`hand${k}`] = [`lowerarm${k}`, `hand${k}`, `${s}ForeArm`, `${s}Hand`];
  ALONG[`upperleg${k}`] = [`upperleg${k}`, `lowerleg${k}`, `${s}UpLeg`, `${s}Leg`];
  ALONG[`lowerleg${k}`] = [`lowerleg${k}`, `foot${k}`, `${s}Leg`, `${s}Foot`];
}

const at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
const turned = (o: THREE.Object3D) => o.getWorldQuaternion(new THREE.Quaternion());

/** The surface as it was painted, with the light along the edges and the effects that the other characters have as well. */
function surface(m: THREE.MeshStandardMaterial, { light = 1, dye, glow, shine, ghost }: Paint, /** how much of the picture belongs to the body, from the left */ own = 1): THREE.MeshStandardNodeMaterial {
  const o = new THREE.MeshStandardNodeMaterial();
  const fx = perObject(new THREE.Vector4(), (v, d) => { if (d.fx) v.copy(d.fx); });
  const rim = perObject(new THREE.Color(), (v, d) => { if (d.rim) v.copy(d.rim); });
  const doom = perObject(new THREE.Vector4(6, 1.6, 0.25, 0), (v, d) => { if (d.doom) v.copy(d.doom); });
  const plain = (m.map ? (texture(m.map) as any).rgb : vec3(m.color.r, m.color.g, m.color.b)) as any;
  // as uniforms: then all figures have the same shader, which is compiled on the title and not when the druid becomes a bear
  const of = (hex: number) => uniform(new THREE.Color(hex)) as any, bright = uniform(light) as any;
  const cool = smoothstep(1.05, 1.5, plain.z.div(plain.y.add(0.004)));
  const base = (dye === undefined ? plain : mix(plain, of(dye).mul(plain.dot(vec3(0.3, 0.4, 0.3))).mul(2.6).add(of(dye).mul(0.02)), cool)).mul(bright) as any;
  const alike = shine ? smoothstep(0.975, 0.993, plain.normalize().dot((uniform(new THREE.Color(shine.of)) as any).normalize())).mul(smoothstep(uniform(shine.from ?? 0.05) as any, (uniform((shine.from ?? 0.05) + 0.14) as any), plain.r.max(plain.g).max(plain.b))).mul(own < 1 ? step((uv() as any).x, uniform(own) as any) : 1) : null;
  const mr = m.metalnessMap ? (texture(m.metalnessMap) as any) : null;
  const n = (mx_noise_float as any)(positionWorld.mul(4.5)).mul(0.5).add(0.5);
  const fresnel = (normalViewGeometry as any).dot(positionViewDirection).clamp(0, 1).oneMinus().pow(3);
  const upper = smoothstep(-0.5, 0.7, (normalWorldGeometry as any).y);
  const edge = smoothstep(fx.w.add(0.13), fx.w, n).mul(step(0.001, fx.w));
  // ice, fire and poison as on the figures of the kit
  const burn = fx.z.max(0), poison = fx.z.negate().max(0);
  const hue = mix(mix(mix(base, vec3(0.42, 0.72, 0.95), fx.y.mul(0.8)), base.mul(vec3(0.45, 0.28, 0.2)), burn.mul(0.45)), base.mul(vec3(0.42, 1.1, 0.25)), poison.mul(0.7)) as any;
  o.colorNode = (mix as any)(hue, vec3(0.022, 0.018, 0.017), doom.w);
  o.roughnessNode = mix(mr ? mr.g.clamp(0.28, 1) : float(0.75), float(0.18), fx.y);
  o.metalnessNode = mr ? mr.b.mul(0.85) : float(0);
  if (m.normalMap) o.normalNode = (normalMap as any)(texture(m.normalMap));
  o.emissiveNode = fresnel.mul(upper).mul(rim).add(base.mul(0.2)).add(base.add(vec3(1.5, 1.25, 1).mul(fresnel.mul(1.6).add(0.1))).mul(fx.x)).add(doom.xyz.mul(edge))
    .add(vec3(0.1, 0.35, 0.6).mul(fx.y).mul(fresnel.add(0.12)))
    .add(vec3(1.5, 0.32, 0.03).mul(burn).mul(smoothstep(0.62, 0.95, n)))
    .add(vec3(0.12, 0.62, 0.04).mul(poison).mul(fresnel.mul(0.8).add(0.06)))
    .add(glow === undefined ? vec3(0) : of(glow).mul(fresnel.mul(0.7).add(plain.dot(vec3(0.33)).mul(0.1))))
    .add(alike ? of(shine!.as).mul(uniform(shine!.much)).mul(alike).mul(fx.w.oneMinus()) : vec3(0))
    .add(ghost ? base.mul(0.35).add(rim.mul(fresnel.mul(0.9).add(0.05))) : vec3(0)) as any;
  o.maskNode = (Fn(() => n.greaterThan(fx.w.mul(1.05)).or(fx.w.lessThan(0.001))) as any)();
  if (ghost) {
    o.transparent = true;
    o.opacityNode = fresnel.mul(0.35).add(0.6).mul(smoothstep(-0.95, -0.05, (positionGeometry as any).y));
  }
  return o;
}

/** Somebody ready to be copied: one per look, however many of him are on the field. */
interface Model { body: THREE.Object3D; look: FigureLook; recipe: Recipe; clipOf: (name: string) => THREE.AnimationClip; pace: number; sphere: Map<string, THREE.Sphere> }

/** the materials as they came from the files, by those that are drawn */
const RAW = new WeakMap<THREE.Material, THREE.MeshStandardMaterial>();

export class Figures {
  private readonly loader = new GLTFLoader();
  private readonly files = new Map<string, Promise<THREE.Object3D>>();
  private readonly models = new Map<FigureLook, Promise<Model>>();
  constructor(private readonly factory: CharacterFactory) {}

  private file(name: string, paint: Paint = {}): Promise<THREE.Object3D> {
    const key = JSON.stringify([name, paint.light, paint.dye, paint.glow, paint.shine, paint.ghost]);
    let f = this.files.get(key);
    if (!f) this.files.set(key, (f = this.loader.loadAsync(`./models/${name}.glb`).then((g) => {
      g.scene.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const raw = m.material as THREE.MeshStandardMaterial; m.material = surface(raw, paint); RAW.set(m.material, raw); });
      return g.scene as THREE.Object3D;
    }).catch((e) => { this.files.delete(key); throw e; })));
    return f;
  }

  async create(look: FigureLook, recipe: Recipe): Promise<Rig> { return this.copy(await this.model(look, recipe)); }

  model(look: FigureLook, recipe: Recipe): Promise<Model> {
    let m = this.models.get(look);
    if (!m) this.models.set(look, (m = this.build(look, recipe).catch((e) => { this.models.delete(look); throw e; })));
    return m;
  }

  private async build(look: FigureLook, recipe: Recipe): Promise<Model> {
    const [body, ...arms] = await Promise.all([this.file(look.file, look), ...(look.arms ?? []).map((a) => (a.file ? this.file(a.file, a) : null))]);
    const model = SkeletonUtils.clone(body!);
    model.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.name.startsWith('shield')) o.userData.part = 'shield'; });
    const root = new THREE.Group();
    root.add(model);
    root.updateMatrixWorld(true);
    // his size, and his feet on the ground
    const box = new THREE.Box3().setFromObject(model, true);
    const size = look.tall / (box.max.y - box.min.y);
    model.scale.multiplyScalar(size);
    model.position.y -= box.min.y * size;
    root.updateMatrixWorld(true);

    const kit = this.factory.skeleton();
    const align = new Map<string, THREE.Quaternion>();
    for (const [bone, to] of BONES) {
      const own = turned(model.getObjectByName(to)!), a = ALONG[bone];
      if (a) {
        const way = (o: THREE.Object3D, p: string, q: string) => at(o.getObjectByName(q)!).sub(at(o.getObjectByName(p)!)).normalize();
        own.premultiply(new THREE.Quaternion().setFromUnitVectors(way(model, a[2], a[3]), way(kit, a[0], a[1])));
      }
      if (look.upright && /spine|chest|head/.test(bone)) own.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -look.upright));
      align.set(bone, own);
    }
    if (look.held) { // turn the hand so that what it holds points as it would with the kit
      const frame = (a: THREE.Vector3, b: THREE.Vector3) => { const x = a.clone().normalize(), z = x.clone().cross(b).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z)); };
      const hand = model.getObjectByName('RightHand')!, arm = model.getObjectByName('RightForeArm')!;
      const aim = new THREE.Vector3(0, +(look.held.as === 'y'), +(look.held.as === 'z')).applyQuaternion(turned(kit.getObjectByName('handslotr')!));
      const now = frame(new THREE.Vector3(...look.held.way), at(hand).sub(at(arm))), then = new THREE.Quaternion().setFromAxisAngle(aim, look.held.roll ?? 0).multiply(frame(aim, at(kit.getObjectByName('handr')!).sub(at(kit.getObjectByName('lowerarmr')!))));
      align.set('handr', then.multiply(now.invert()).multiply(turned(hand)));
    }
    const extras: Extra[] = [], loose: THREE.Object3D[] = [];
    (look.arms ?? []).forEach((arm, i) => {
      const hand = model.getObjectByName({ l: 'LeftHand', r: 'RightHand', head: 'Head', chest: 'Spine02', hips: 'Hips' }[arm.hand])!, slot = kit.getObjectByName(`handslot${arm.hand}`);
      const thing = arms[i] ? arms[i]!.clone() : this.factory.shape(arm.attach!, recipe);
      if (arm.attach) thing.userData.airy = true; // cloth and flames cast no shadow of their own
      const palm = new THREE.Group();
      const unit = 1 / hand.getWorldScale(new THREE.Vector3()).x;
      palm.scale.setScalar(unit);
      if (slot) {
        palm.quaternion.copy(align.get(`hand${arm.hand}`)!.clone().invert().multiply(turned(slot)));
        const wrist = at(model.getObjectByName(arm.hand === 'l' ? 'LeftForeArm' : 'RightForeArm')!), h = at(hand);
        palm.position.copy(hand.worldToLocal(h.clone().add(h.clone().sub(wrist).normalize().multiplyScalar(look.tall * 0.045))));
      } else palm.quaternion.copy(turned(hand).invert());
      const holder = new THREE.Group();
      if (arm.part) holder.userData.part = arm.part;
      holder.position.set(...(arm.at ?? [0, 0, 0]));
      holder.rotation.set(...(arm.turn ?? [0, 0, 0]));
      holder.scale.setScalar(arm.scale ?? 1);
      holder.add(thing);
      palm.add(holder);
      hand.add(palm);
      if (arm.file && !arm.part && !look.ghost && arm.glow === undefined && arm.dye === undefined && !arm.shine) {
        const meshes: THREE.Mesh[] = [];
        thing.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
        extras.push({ meshes, bone: hand as THREE.Bone, light: (arm.light ?? 1) / (look.light ?? 1), of: (m) => RAW.get(m.material as THREE.Material)! });
        loose.push(palm);
      }
    });
    let skin: THREE.SkinnedMesh | null = null;
    model.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh && !o.userData.part) skin ??= o as THREE.SkinnedMesh; });
    if (extras.length && skin) {
      const mesh = skin as THREE.SkinnedMesh;
      root.updateMatrixWorld(true);
      const { geometry, material, own } = weld(mesh, RAW.get(mesh.material as THREE.Material)!, extras);
      mesh.geometry = geometry;
      mesh.material = surface(material, look, own);
      for (const p of loose) p.removeFromParent();
    }

    // fixed bounds: exact ones would mean skinning every vertex on the CPU each frame; roomy enough for one who lies down or swings something long
    const sphere = new Map<string, THREE.Sphere>();
    model.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh) return;
      const inside = m.matrixWorld.clone().invert(), middle = new THREE.Vector3(0, look.tall / 2, 0).applyMatrix4(inside);
      sphere.set(m.name, new THREE.Sphere(middle, look.tall * 1.4 * inside.getMaxScaleOnAxis()));
    });
    const head = new THREE.Object3D(); // marks the place only; the head keeps its size
    head.name = 'crown';
    model.getObjectByName('Head')!.add(head);
    const clips = new Map<string, THREE.AnimationClip>();
    const rest = { hips: model.getObjectByName('Hips')!.position.clone() };
    const clipOf = (name: string): THREE.AnimationClip => {
      let c = clips.get(name);
      if (!c) clips.set(name, (c = this.learn(this.factory.clipFor({ ...recipe, legs: 1, ...(look.free || look.hold ? { hold: look.hold, bend: undefined } : {}) }, name), kit, model, align, rest.hips)));
      return c;
    };
    const pace = at(model.getObjectByName('LeftUpLeg')!).y / at(kit.getObjectByName('upperlegl')!).y;
    root.remove(model);
    return { body: model, look, recipe, clipOf, pace, sphere };
  }

  /** One of them, who shares the shapes and what they have learnt with all others of his kind. */
  copy({ body, recipe, clipOf, pace, sphere }: Model): Rig {
    const own = SkeletonUtils.clone(body), model = new THREE.Group(), root = new THREE.Group();
    model.add(own); // a frame of its own, so that whoever moves the model does not undo the size
    root.add(model);
    const fx = new THREE.Vector4(), doom = new THREE.Vector4(6, 1.6, 0.25, 0), seed = Math.random() * 7;
    const rim = new THREE.Color(recipe.look.rim).multiplyScalar(recipe.look.rimPower * 1.2);
    const parts: Record<string, THREE.Object3D> = {};
    let shared: THREE.Skeleton | null = null;
    own.traverse((o) => {
      if (o.userData.part) parts[o.userData.part] = o;
      const airy = !!o.userData.airy;
      o.userData = { fx, doom, rim, seed };
      const m = o as THREE.SkinnedMesh;
      if (!m.isMesh) return;
      m.receiveShadow = !(m.material as THREE.Material).transparent;
      m.castShadow = m.receiveShadow && !airy;
      if (!m.isSkinnedMesh) return;
      if (shared && shared.bones.length === m.skeleton.bones.length && shared.bones.every((b, i) => b === m.skeleton.bones[i])) m.skeleton = shared;
      shared ??= m.skeleton;
      m.boundingSphere = sphere.get(m.name)!.clone();
    });
    return { root, model, mixer: new THREE.AnimationMixer(own), actions: new Map(), fx, doom, head: own.getObjectByName('crown')!, headScale: 1, recipe, parts, clipOf, pace };
  }

  /** The same movement for another body. */
  private learn(clip: THREE.AnimationClip, kit: THREE.Object3D, model: THREE.Object3D, align: Map<string, THREE.Quaternion>, hips0: THREE.Vector3): THREE.AnimationClip {
    const source = SkeletonUtils.clone(kit), target = SkeletonUtils.clone(model), shell = new THREE.Group();
    shell.add(target); // as it stands, without what the root is doing just now
    source.updateMatrixWorld(true);
    const pairs = BONES.map(([a, b]) => ({ a, from: source.getObjectByName(a)!, to: target.getObjectByName(b)! }));
    const first = new Map(pairs.map((p) => [p.a, turned(p.from).invert()]));
    const hips = pairs[0], floor = at(hips.from);
    hips.to.position.copy(hips0);
    shell.updateMatrixWorld(true);
    const stand = at(hips.to), grow = stand.y / floor.y, up = hips.to.parent!.matrixWorld.clone().invert();
    const mixer = new THREE.AnimationMixer(source);
    mixer.clipAction(clip).play();
    const n = Math.max(2, Math.ceil(clip.duration * 30) + 1), times: number[] = [], turns = pairs.map(() => [] as number[]), moves: number[] = [];
    for (let i = 0; i < n; i++) {
      const t = (clip.duration * i) / (n - 1);
      times.push(t);
      mixer.setTime(Math.min(t, clip.duration - 1e-4));
      source.updateMatrixWorld(true);
      const p = at(hips.from).sub(floor).multiplyScalar(grow);
      if (p.y > 0) p.y *= 0.45; // the small ones of the kit hop when they run; people of this size do not
      p.add(stand).applyMatrix4(up);
      hips.to.position.copy(p);
      moves.push(p.x, p.y, p.z);
      pairs.forEach(({ a, from, to }, k) => {
        const world = turned(from).multiply(first.get(a)!).multiply(align.get(a)!);
        to.quaternion.copy(turned(to.parent!).invert().multiply(world));
        to.updateMatrixWorld(true);
        turns[k].push(...to.quaternion.toArray());
      });
    }
    mixer.stopAllAction();
    return new THREE.AnimationClip(clip.name, clip.duration, [
      new THREE.VectorKeyframeTrack('Hips.position', times, moves),
      ...pairs.map(({ to }, k) => new THREE.QuaternionKeyframeTrack(`${to.name}.quaternion`, times, turns[k])),
    ]);
  }
}
