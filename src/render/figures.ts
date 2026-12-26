import * as THREE from 'three/webgpu';
import { float, mix, mx_noise_float, normalMap, normalViewGeometry, normalWorldGeometry, positionViewDirection, positionWorld, smoothstep, step, texture, uniform, vec3, Fn } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { perObject, type Attachment, type CharacterFactory, type Recipe, type Rig } from './characters';
import { fists, rivetGun, type HeroLookId } from './looks/heroes';

/**
 * People with the proportions of real ones, each from a file of his own. They have another skeleton than the figures of the kit,
 * and learn the same clips: every bone turns, seen from outside, just as the one of the kit does.
 */
interface Paint { /** makes dark cloth lighter */ light?: number; /** blue and purple cloth gets this colour */ dye?: number; /** shines by itself along the edges and on bright metal */ glow?: number }
export interface FigureLook extends Paint {
  file: string;
  /** height in units */ tall: number;
  /** what he holds: files, or shapes made in code; placed in the hand as with the kit */
  arms?: (Paint & { file?: string; attach?: Attachment; hand: 'l' | 'r'; at?: [number, number, number]; turn?: [number, number, number]; scale?: number })[];
  /** what is grown together with his right hand: which way it points in the file, and along which axis the kit holds such things */
  held?: { way: [number, number, number]; as: 'y' | 'z'; /** turned about itself */ roll?: number };
}

export const FIGURES: Partial<Record<HeroLookId, FigureLook>> = {
  crusader: { file: 'crusader', tall: 3.4, light: 1.2, arms: [{ file: 'mace', hand: 'r', at: [0, 0.45, 0], turn: [0, 0, Math.PI / 2], scale: 2, glow: 0xffb040 }, { file: 'tower-shield', hand: 'l', at: [-0.7, 0, -0.2], turn: [Math.PI, 0, -Math.PI / 2], scale: 1.1, glow: 0xffb040 }] },
  barbarian: { file: 'barbarian', tall: 3.2, light: 1.5, arms: (['r', 'l'] as const).map((hand) => ({ file: 'battle-axe', hand, at: [0, 0.4, 0], turn: [0, 0, Math.PI / 2], scale: 2.7, glow: 0x4ab0ff })) },
  sorceress: { file: 'sorceress', tall: 3.15, light: 1.5, dye: 0xd8301c, held: { way: [-0.08, 0.99, 0.08], as: 'y' } },
  amazon: { file: 'amazon', tall: 3.6, light: 1.15, held: { way: [0, 1, 0], as: 'y' } },
  druid: { file: 'druid', tall: 3.4, light: 1.25, arms: [{ file: 'wizard-staff', hand: 'r', at: [0, 0.2, 0], turn: [0, 0, Math.PI / 2], scale: 2, glow: 0x7cff3a }] },
  bear: { file: 'bear', tall: 4.1, light: 1.25 },
  necromancer: { file: 'necromancer', tall: 3.4, light: 2, held: { way: [-0.07, 0.99, 0.07], as: 'y' } },
  hunter: { file: 'hunter', tall: 3.25, light: 2.1, held: { way: [-0.27, -0.38, 0.88], as: 'z', roll: Math.PI / 2 } },
  assassin: { file: 'assassin', tall: 3, light: 1.9, arms: (['r', 'l'] as const).map((hand) => ({ file: 'katana', hand, at: [0, 0.45, 0], turn: [0, 0, Math.PI / 2], scale: 1.6, glow: 0x3ce0ff })) },
  monk: { file: 'monk', tall: 3.15, light: 0.95, arms: fists.map((f, i) => ({ attach: { ...f, bone: 'chest' as const }, hand: i ? 'l' as const : 'r' as const, turn: [0, 0, Math.PI / 2] as [number, number, number], scale: 0.55 })) },
  artificer: { file: 'artificer', tall: 3.1, light: 1.25, arms: [{ attach: rivetGun, hand: 'r' }] },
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
function surface(m: THREE.MeshStandardMaterial, { light = 1, dye, glow }: Paint): THREE.MeshStandardNodeMaterial {
  const o = new THREE.MeshStandardNodeMaterial();
  const fx = perObject(new THREE.Vector4(), (v, d) => { if (d.fx) v.copy(d.fx); });
  const rim = perObject(new THREE.Color(), (v, d) => { if (d.rim) v.copy(d.rim); });
  const doom = perObject(new THREE.Vector4(6, 1.6, 0.25, 0), (v, d) => { if (d.doom) v.copy(d.doom); });
  const plain = (m.map ? (texture(m.map) as any).rgb : vec3(m.color.r, m.color.g, m.color.b)) as any;
  // as uniforms: then all figures have the same shader, which is compiled on the title and not when the druid becomes a bear
  const of = (hex: number) => uniform(new THREE.Color(hex)) as any, bright = uniform(light) as any;
  const cool = smoothstep(1.05, 1.5, plain.z.div(plain.y.add(0.004)));
  const base = (dye === undefined ? plain : mix(plain, of(dye).mul(plain.dot(vec3(0.3, 0.4, 0.3))).mul(2.6).add(of(dye).mul(0.02)), cool)).mul(bright) as any;
  const mr = m.metalnessMap ? (texture(m.metalnessMap) as any) : null;
  const n = (mx_noise_float as any)(positionWorld.mul(4.5)).mul(0.5).add(0.5);
  const fresnel = (normalViewGeometry as any).dot(positionViewDirection).clamp(0, 1).oneMinus().pow(3);
  const upper = smoothstep(-0.5, 0.7, (normalWorldGeometry as any).y);
  const edge = smoothstep(fx.w.add(0.13), fx.w, n).mul(step(0.001, fx.w));
  o.colorNode = (mix as any)(base, vec3(0.022, 0.018, 0.017), doom.w);
  o.roughnessNode = mr ? mr.g.clamp(0.28, 1) : float(0.75);
  o.metalnessNode = mr ? mr.b.mul(0.85) : float(0);
  if (m.normalMap) o.normalNode = (normalMap as any)(texture(m.normalMap));
  o.emissiveNode = fresnel.mul(upper).mul(rim).add(base.mul(0.2)).add(base.add(vec3(1.5, 1.25, 1).mul(fresnel.mul(1.6).add(0.1))).mul(fx.x)).add(doom.xyz.mul(edge)).add(glow === undefined ? vec3(0) : of(glow).mul(fresnel.mul(0.7).add(plain.dot(vec3(0.33)).mul(0.1)))) as any;
  o.maskNode = (Fn(() => n.greaterThan(fx.w.mul(1.05)).or(fx.w.lessThan(0.001))) as any)();
  return o;
}

export class Figures {
  private readonly loader = new GLTFLoader();
  private readonly files = new Map<string, Promise<THREE.Object3D>>();
  constructor(private readonly factory: CharacterFactory) {}

  private file(name: string, paint: Paint = {}): Promise<THREE.Object3D> {
    let f = this.files.get(name);
    if (!f) this.files.set(name, (f = this.loader.loadAsync(`./models/heroes/${name}.glb`).then((g) => {
      g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.material = surface(m.material as THREE.MeshStandardMaterial, paint); });
      return g.scene as THREE.Object3D;
    }).catch((e) => { this.files.delete(name); throw e; })));
    return f;
  }

  async create(look: FigureLook, recipe: Recipe): Promise<Rig> {
    const [body, ...arms] = await Promise.all([this.file(look.file, look), ...(look.arms ?? []).map((a) => (a.file ? this.file(a.file, a) : null))]);
    const model = SkeletonUtils.clone(body!);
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
      align.set(bone, own);
    }
    if (look.held) { // turn the hand so that what it holds points as it would with the kit
      const frame = (a: THREE.Vector3, b: THREE.Vector3) => { const x = a.clone().normalize(), z = x.clone().cross(b).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z)); };
      const hand = model.getObjectByName('RightHand')!, arm = model.getObjectByName('RightForeArm')!;
      const aim = new THREE.Vector3(0, +(look.held.as === 'y'), +(look.held.as === 'z')).applyQuaternion(turned(kit.getObjectByName('handslotr')!));
      const now = frame(new THREE.Vector3(...look.held.way), at(hand).sub(at(arm))), then = new THREE.Quaternion().setFromAxisAngle(aim, look.held.roll ?? 0).multiply(frame(aim, at(kit.getObjectByName('handr')!).sub(at(kit.getObjectByName('lowerarmr')!))));
      align.set('handr', then.multiply(now.invert()).multiply(turned(hand)));
    }
    (look.arms ?? []).forEach((arm, i) => {
      const hand = model.getObjectByName(arm.hand === 'l' ? 'LeftHand' : 'RightHand')!, slot = kit.getObjectByName(`handslot${arm.hand}`)!;
      const thing = arms[i] ? arms[i]!.clone() : this.factory.shape(arm.attach!, recipe);
      const palm = new THREE.Group();
      palm.quaternion.copy(align.get(`hand${arm.hand}`)!.clone().invert().multiply(turned(slot)));
      const unit = 1 / hand.getWorldScale(new THREE.Vector3()).x;
      palm.scale.setScalar(unit);
      const wrist = at(model.getObjectByName(arm.hand === 'l' ? 'LeftForeArm' : 'RightForeArm')!), h = at(hand);
      palm.position.copy(hand.worldToLocal(h.clone().add(h.clone().sub(wrist).normalize().multiplyScalar(look.tall * 0.045))));
      const holder = new THREE.Group();
      holder.position.set(...(arm.at ?? [0, 0, 0]));
      holder.rotation.set(...(arm.turn ?? [0, 0, 0]));
      holder.scale.setScalar(arm.scale ?? 1);
      holder.add(thing);
      palm.add(holder);
      hand.add(palm);
    });

    const fx = new THREE.Vector4(), doom = new THREE.Vector4(6, 1.6, 0.25, 0);
    const rim = new THREE.Color(recipe.look.rim).multiplyScalar(recipe.look.rimPower * 1.2);
    model.traverse((o) => {
      o.userData = { fx, doom, rim, seed: 1 };
      const m = o as THREE.SkinnedMesh;
      if (!m.isMesh) return;
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
    });
    const head = new THREE.Object3D(); // marks the place only; the head keeps its size
    model.getObjectByName('Head')!.add(head);
    const clips = new Map<string, THREE.AnimationClip>();
    const rest = { hips: model.getObjectByName('Hips')!.position.clone() };
    const clipOf = (name: string): THREE.AnimationClip => {
      let c = clips.get(name);
      if (!c) clips.set(name, (c = this.learn(this.factory.clipFor({ ...recipe, legs: 1 }, name), kit, model, align, rest.hips)));
      return c;
    };
    return { root, model, mixer: new THREE.AnimationMixer(model), actions: new Map(), fx, doom, head, headScale: 1, recipe, parts: {}, clipOf, pace: at(model.getObjectByName('LeftUpLeg')!).y / at(kit.getObjectByName('upperlegl')!).y };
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
