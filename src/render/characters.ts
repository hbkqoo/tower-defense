import * as THREE from 'three/webgpu';
import {
  Fn, attribute, cos, float, mix, modelPosition, mx_noise_float, normalViewGeometry, normalWorldGeometry, positionGeometry, positionLocal, positionViewDirection, positionWorld, saturation, sin, smoothstep, step, texture, time, uniform, vec3,
} from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { Kit } from './kit';
import { weathered } from './looks/weather';

/** Every model file with people in it. They all share one skeleton, so any part fits on any body and every clip fits everybody. */
const FILES = ['Skeleton_Minion', 'Skeleton_Rogue', 'Skeleton_Warrior', 'Skeleton_Mage', 'Knight', 'Barbarian', 'Mage', 'Rogue', 'Rogue_Hooded'] as const;
export type BodyFile = (typeof FILES)[number];
export type Bone = 'handslotr' | 'handslotl' | 'handr' | 'handl' | 'lowerarmr' | 'lowerarml' | 'upperarmr' | 'upperarml' | 'head' | 'chest' | 'spine' | 'hips' | 'upperlegr' | 'upperlegl' | 'lowerlegr' | 'lowerlegl';

/** What a surface looks like. Everything but the rim travels with the vertices, so parts with different looks share one mesh and all of them the same few shaders. */
export interface Look {
  /** multiplies the painted colours */
  tint: number;
  /** 1 = colours as painted, 0 = grey */
  sat: number;
  /** repaints cloth, leather and paint (everything colourful) while bone and steel keep their colour */
  dye?: number;
  /** 0..1, how much of the dye to use (1) and how colourful a texel must be to take it (0.3) */
  dyeAmount?: number; dyeFrom?: number;
  /** the dye follows the brightness of the original paint; above 1 it lightens dark cloth */
  dyeGain?: number;
  /** only blue, green and purple take the dye: skin, hair, leather and wood stay as painted */
  dyeCool?: boolean;
  /** light along the outline; it is what keeps enemies readable in the dark. One for the whole character */
  rim: number; rimPower: number;
  metal?: number;
  /** 0..1: grime, cracks and rust; and how much dried blood */
  wear?: number; gore?: number;
  /** what is made in code gets round surfaces instead of facets wherever it bends by less than this (radians) */
  smooth?: number;
  /** see-through, shining in its own colour */
  ghost?: boolean;
  /** the head becomes a black hole under its hood */
  blackFace?: boolean;
}
/** Something modelled in code instead of taken from a kit. */
export interface Shape {
  geometry: THREE.BufferGeometry; color: number; rough?: number; metal?: number; /** shines by itself: 1 = as bright as its colour */ glow?: number;
  /** how far loose cloth swings, in units; the geometry says where (attribute `bend`, 0 = held tight, 1 = free end) */ wave?: number;
}
export interface Attachment {
  /** a prop from the kit (kit.ts) … */
  prop?: string;
  /** … or shapes made in code */
  shape?: () => Shape | Shape[];
  bone: Bone; at?: [number, number, number]; turn?: [number, number, number]; scale?: number | [number, number, number];
  look?: Partial<Look>;
  /** a named attachment stays an object of its own, so that it can be hidden or moved ('shield' vanishes when it breaks) */
  name?: string;
}
export interface Source {
  file: BodyFile; /** which meshes of the file to take, by name */ include: RegExp; look?: Partial<Look>;
  /** makes torso, arms or legs thicker without making them longer */ thick?: number; /** moves the part away from its usual place */ shift?: [number, number, number];
}
/** Limbs that keep a pose of another clip while the rest walks: staffs stay upright, shields in front. */
export interface Hold { clip: string; at: number; bones: RegExp }
export interface Recipe {
  base: BodyFile; sources: Source[]; look: Look;
  /** colour of glowing eyes; values above 1 bloom */
  eyes: [number, number, number];
  scale: number;
  /** stretches the whole body upwards and sideways */
  tall?: number; wide?: number;
  /** length of the legs: the originals have stumps */
  legs?: number;
  /** size of the head: the originals have toy-like big ones */
  head: number;
  attach: Attachment[];
  hold?: Hold[];
  /** turns bones (radians) in all upright clips: a hunch, a lean */
  bend?: Partial<Record<Bone, [number, number, number]>>;
  /** proportions: scale of single bones and everything that hangs on them */
  bones?: Partial<Record<Bone, number>>;
}

export const perObject = (initial: any, copy: (value: any, data: any) => void): any => (uniform(initial) as any).onObjectUpdate(({ object }: any, self: any) => { copy(self.value, object.userData); });

/** map: a texture atlas, or null for shapes that carry their colours with them. */
function bodyMaterial(map: THREE.Texture | null, ghost: boolean): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  /** x = hit flash, y = ice, z = burning (above 0) or poisoned (below 0), w = dissolve */
  const fx = perObject(new THREE.Vector4(), (v, d) => { if (d.fx) v.copy(d.fx); });
  const rim = perObject(new THREE.Color(), (v, d) => { v.copy(d.rim); });
  /** colour of the edges while it dissolves; w = how far it has turned to coal */
  const doom = perObject(new THREE.Vector4(6, 1.6, 0.25, 0), (v, d) => { if (d.doom) v.copy(d.doom); });
  const seed = perObject(0, () => {}).onObjectUpdate(({ object }: any) => object.userData.seed);
  // tone = tint and saturation, dye = colour and amount, k = how colourful a texel must be to take the dye (below 0: and only the cool colours take it), metal, wear, gore
  const [tone, dye, k] = map ? [attribute('tone', 'vec4') as any, attribute('dye', 'vec4') as any, attribute('k', 'vec4') as any] : [];
  const surf = map ? null : (attribute('surf', 'vec3') as any);
  /** shapes: how far loose cloth swings, wear, gore */
  const extra = map ? null : (attribute('extra', 'vec3') as any);
  const raw = (map ? (texture(map) as any).rgb : attribute('color', 'vec3')) as any;
  const high = raw.r.max(raw.g).max(raw.b);
  const chroma = high.sub(raw.r.min(raw.g).min(raw.b)).div(high.add(0.001));
  const luma = raw.dot(vec3(0.3, 0.59, 0.11));
  const dyed = map ? mix(raw, dye.xyz.mul(luma.mul(1.7).add(0.03)), smoothstep(k.x.abs(), k.x.abs().add(0.18), chroma).mul(dye.w).mul(step(raw.r.mul(1.1), raw.g.max(raw.b)).max(step(0, k.x)))) : raw;
  const own = map ? (saturation(dyed, mix(tone.w, float(1), dye.w.mul(0.6))) as any).mul(tone.xyz) : dyed;
  const old = ghost ? null : weathered({ color: own, metal: surf ? surf.y : k.y, rough: surf ? surf.x : mix(float(0.78), float(0.5), step(0.01, k.y)), wear: extra ? extra.y : k.z, gore: extra ? extra.z : k.w, seed });
  // light comes from above and hardly reaches the legs
  const base = old ? old.color.mul(mix(float(0.5), float(1.08), smoothstep(0.1, 1.5, (positionGeometry as any).y))) : own.mul(0.4);
  const n = (mx_noise_float as any)(positionWorld.mul(4.5)).mul(0.5).add(0.5);
  const burn = fx.z.max(0);
  const poison = fx.z.negate().max(0);
  const hue = mix(mix(mix(base, vec3(0.42, 0.72, 0.95), fx.y.mul(0.8)), base.mul(vec3(0.45, 0.28, 0.2)), burn.mul(0.45)), base.mul(vec3(0.42, 1.1, 0.25)), poison.mul(0.7)) as any;
  m.colorNode = (mix as any)(hue, vec3(0.022, 0.018, 0.017), doom.w);
  m.roughnessNode = mix(old ? old.rough : float(0.6), float(0.18), fx.y);
  m.metalnessNode = old ? old.metal : float(0);
  if (old) m.normalNode = old.normal;
  const fresnel = (normalViewGeometry as any).dot(positionViewDirection).clamp(0, 1).oneMinus().pow(2.6);
  const upper = smoothstep(-0.5, 0.7, (normalWorldGeometry as any).y);
  const edge = smoothstep(fx.w.add(0.13), fx.w, n).mul(step(0.001, fx.w));
  // a little self-light and a strong rim keep the enemies readable in the darkest corners
  m.emissiveNode = fresnel.mul(upper).mul(rim).add(ghost ? own.mul(0.42) : base.mul(0.17).mul(vec3(0.85, 0.95, 1.2)))
    .add(surf ? raw.mul(surf.z) : vec3(0))
    .add(base.mul(1.1).add(vec3(1.5, 1.25, 1).mul(fresnel.mul(1.6).add(0.1))).mul(fx.x)) // hit flash: lit edges, so that the model stays readable
    .add(vec3(0.1, 0.35, 0.6).mul(fx.y).mul(fresnel.add(0.12)))
    .add(vec3(1.5, 0.32, 0.03).mul(burn).mul(smoothstep(0.62, 0.95, n)))
    .add(vec3(0.12, 0.62, 0.04).mul(poison).mul(fresnel.mul(0.8).add(0.06)))
    .add(doom.xyz.mul(doom.w).mul(old ? old.crack.pow(1.5).mul(n.add(0.35)) : fresnel).mul(1.1))
    .add((ghost ? rim.mul(1.6).add(own) : doom.xyz).mul(edge)) as any;
  if (!map) { // loose cloth: every character swings in its own rhythm
    const p = positionLocal as any;
    const beat = (time as any).mul(4.2).add((modelPosition as any).x.mul(1.7)).add((modelPosition as any).z).sub(p.y.mul(2.6)).add(p.z.mul(2.2));
    m.positionNode = p.add((vec3 as any)(sin(beat), sin(beat.mul(1.31)).mul(0.35), cos(beat.mul(0.83))).mul(extra.x));
  }
  m.maskNode = (Fn(() => n.greaterThan(fx.w.mul(1.05)).or(fx.w.lessThan(0.001))) as any)();
  if (ghost) {
    m.transparent = true;
    m.opacityNode = fresnel.mul(0.5).add(0.5).mul(smoothstep(-0.45, 0.75, (positionLocal as any).y));
  }
  return m;
}

export interface Rig {
  root: THREE.Object3D; model: THREE.Object3D; mixer: THREE.AnimationMixer; actions: Map<string, THREE.AnimationAction>;
  /** shader inputs, see bodyMaterial */
  fx: THREE.Vector4; doom: THREE.Vector4; head: THREE.Object3D; headScale: number; recipe: Recipe;
  /** named attachments */
  parts: Record<string, THREE.Object3D>;
  /** somebody with a skeleton of his own knows the clips in his own way */
  clipOf?: (name: string) => THREE.AnimationClip;
  /** how many times as long as those of the kit his legs are */
  pace?: number;
}

/** height of the hip joints, and of the bone that carries them, in the models */
const HIP = 0.52;
const HIP_BONE = 0.41;
const WALKS = ['Walking_A', 'Walking_B', 'Walking_C', 'Walking_D_Skeletons', 'Running_A', 'Running_B', 'Running_C'];
/** clips in which the figure keeps its posture and what it carries; dying and rising from the ground move freely */
const UPRIGHT = /^(Walking|Running|Idle|Taunt|Spellcast)/;

/** Builds a template for every recipe (parts merged to one skinned mesh per texture) and hands out copies. */
export class CharacterFactory {
  private readonly templates = new Map<Recipe, THREE.Object3D>();
  private readonly materials = new Map<string, THREE.Material>();
  readonly clips = new Map<string, THREE.AnimationClip>();
  /** Ground speed at which each locomotion clip does not slide, for a scale-1 character. */
  readonly stride = new Map<string, number>();
  private constructor(private readonly kit: Kit, private readonly scenes: Map<BodyFile, THREE.Object3D>) {}

  static async load(kit: Kit): Promise<CharacterFactory> {
    const loader = new GLTFLoader();
    const [anims, ...models] = await Promise.all([loader.loadAsync('./models/anims.glb'), ...FILES.map((f) => loader.loadAsync(`./models/${f}.glb`))]);
    const factory = new CharacterFactory(kit, new Map(FILES.map((f, i) => [f, models[i].scene as THREE.Object3D])));
    for (const s of factory.scenes.values()) s.updateMatrixWorld(true);
    for (const c of anims.animations) {
      // helper bones move nothing, and without scale tracks every character keeps its own proportions
      c.tracks = c.tracks.filter((t) => !/IK|^control|\.scale$/.test(t.name));
      factory.clips.set(c.name, c);
    }
    factory.measureStrides(anims.scene);
    return factory;
  }

  private measureStrides(skeleton: THREE.Object3D): void {
    const mixer = new THREE.AnimationMixer(skeleton);
    const foot = skeleton.getObjectByName('footl')!;
    for (const name of WALKS) {
      const clip = this.clips.get(name)!;
      const action = mixer.clipAction(clip).play();
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < 24; i++) {
        mixer.setTime((clip.duration * i) / 24);
        skeleton.updateMatrixWorld(true);
        const z = foot.getWorldPosition(new THREE.Vector3()).z;
        lo = Math.min(lo, z);
        hi = Math.max(hi, z);
      }
      action.stop();
      mixer.uncacheAction(clip);
      this.stride.set(name, (2 * (hi - lo)) / clip.duration);
    }
  }

  create(recipe: Recipe): Rig {
    let template = this.templates.get(recipe);
    if (!template) this.templates.set(recipe, (template = quiet(this.build(recipe))));
    const model = SkeletonUtils.clone(template);
    model.scale.set(recipe.wide ?? 1, recipe.tall ?? 1, recipe.wide ?? 1).multiplyScalar(recipe.scale);
    const root = new THREE.Group();
    root.add(model);
    const fx = new THREE.Vector4();
    const doom = new THREE.Vector4(6, 1.6, 0.25, 0);
    const rim = new THREE.Color(recipe.look.rim).multiplyScalar(recipe.look.rimPower * 1.9);
    const seed = Math.random() * 7;
    const parts: Record<string, THREE.Object3D> = {};
    let shared: THREE.Skeleton | null = null;
    model.traverse((o) => {
      if (o.userData.part) parts[o.userData.part] = o;
      o.userData = { fx, doom, rim, seed };
      if (!(o as THREE.Mesh).isMesh) return;
      const skin = o as THREE.SkinnedMesh;
      if (skin.isSkinnedMesh) {
        skin.skeleton = shared ??= skin.skeleton; // cloning gives every mesh its own, and each would be computed and uploaded
        skin.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 3); // fixed bounds: exact ones would mean skinning every vertex on the CPU each frame
      }
      const material = (o as THREE.Mesh).material as THREE.Material;
      o.castShadow = o.receiveShadow = !material.transparent && material.type !== 'MeshBasicNodeMaterial';
    });
    return { root, model, mixer: new THREE.AnimationMixer(model), actions: new Map(), fx, doom, head: model.getObjectByName('head')!, headScale: recipe.head, recipe, parts };
  }

  action(rig: Rig, clip: string): THREE.AnimationAction {
    let a = rig.actions.get(clip);
    if (!a) {
      rig.actions.set(clip, (a = rig.mixer.clipAction(rig.clipOf?.(clip) ?? this.clipFor(rig.recipe, clip))));
    }
    return a;
  }
  clipFor(recipe: Recipe, clip: string): THREE.AnimationClip {
    const c = this.clips.get(clip) ?? this.part(clip);
    if (!c) throw new Error(`unknown clip "${clip}"`);
    return this.own(recipe, c);
  }
  /** The bones of the kit in the pose in which they were made, arms stretched out. */
  skeleton(): THREE.Object3D {
    const o = SkeletonUtils.clone(this.scenes.get('Knight')!);
    o.updateMatrixWorld(true);
    return o;
  }
  /** Something made in code, as an object of its own. */
  shape(a: Attachment, recipe: Recipe): THREE.Object3D {
    const look = { ...recipe.look, metal: 0.45, ...a.look };
    const geometry = mergeGeometries([a.shape!()].flat().map((s) => cloth(s, look)));
    return new THREE.Mesh(dressed(clean(geometry), look), this.material(`paint/${!!look.ghost}`, () => bodyMaterial(null, !!look.ghost)));
  }

  private readonly clipsOf = new Map<Recipe, Map<string, THREE.AnimationClip>>();
  /** A clip with the proportions of this character built in, and, while it is upright, its posture and the limbs it holds still. */
  private own(recipe: Recipe, walk: THREE.AnimationClip): THREE.AnimationClip {
    const upright = UPRIGHT.test(walk.name);
    const rise = 1 + (HIP / HIP_BONE) * ((recipe.legs ?? 1) - 1);
    if (rise === 1 && !(upright && (recipe.hold || recipe.bend))) return walk;
    const mine = this.clipsOf.get(recipe) ?? new Map<string, THREE.AnimationClip>();
    this.clipsOf.set(recipe, mine);
    let clip = mine.get(walk.name);
    if (clip) return clip;
    const q = new THREE.Quaternion();
    clip = new THREE.AnimationClip(walk.name, walk.duration, walk.tracks.map((track) => {
      const [bone, property] = track.name.split('.');
      let t = track.clone();
      if (track.name === 'hips.position') for (let i = 1; i < t.values.length; i += 3) t.values[i] *= rise; // lying down stays lying down
      if (!upright) return t;
      const hold = recipe.hold?.find((h) => h.bones.test(bone));
      const held = hold && this.clips.get(hold.clip)?.tracks.find((o) => o.name === track.name);
      if (held) t = new (track.constructor as typeof THREE.KeyframeTrack)(track.name, [0], [...(held as any).createInterpolant().evaluate(hold.at)]);
      const bend = property === 'quaternion' && recipe.bend?.[bone as Bone];
      if (bend) {
        const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(...bend));
        for (let i = 0; i < t.values.length; i += 4) q.fromArray(t.values, i).premultiply(turn).toArray(t.values, i);
      }
      return t;
    }));
    mine.set(walk.name, clip);
    return clip;
  }

  /** "Name@from-to": these seconds of a clip. Cut by sampling, because many tracks have no keys in between. */
  private part(name: string): THREE.AnimationClip | undefined {
    const [, source, from, to] = /^(.+)@([\d.]+)-([\d.]+)$/.exec(name) ?? [];
    const whole = this.clips.get(source);
    if (!whole) return undefined;
    const tracks = whole.tracks.map((t) => {
      const at = (t as any).createInterpolant();
      const times = [+from, ...[...t.times].filter((x) => x > +from && x < +to), +to];
      return new (t.constructor as typeof THREE.KeyframeTrack)(t.name, times.map((x) => x - +from), times.flatMap((x) => [...at.evaluate(x)]) as any);
    });
    const c = new THREE.AnimationClip(name, +to - +from, tracks);
    this.clips.set(name, c);
    return c;
  }

  // ---- templates ---------------------------------------------------------
  private material(kind: string, make: () => THREE.Material): THREE.Material {
    let m = this.materials.get(kind);
    if (!m) this.materials.set(kind, (m = make()));
    return m;
  }

  private build(recipe: Recipe): THREE.Object3D {
    const base = SkeletonUtils.clone(this.scenes.get(recipe.base)!);
    base.updateMatrixWorld(true);
    let found: THREE.Skeleton | null = null;
    base.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) found ??= (o as THREE.SkinnedMesh).skeleton; });
    const skeleton = found as THREE.Skeleton | null;
    if (!skeleton) throw new Error(`${recipe.base} has no skeleton`);
    const armature = skeleton.bones[0].parent!;
    const boneIndex = new Map(skeleton.bones.map((b, i) => [b.name, i]));
    // one mesh for everything with the same material
    const slots = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, look: Look): void => {
      slots.set(material, [...(slots.get(material) ?? []), dressed(geometry, look)]);
    };
    const body = (map: THREE.Texture | null, look: Look) => this.material(`${map ? map.uuid : 'paint'}/${!!look.ghost}`, () => bodyMaterial(map, !!look.ghost));

    for (const src of recipe.sources) {
      const look = { ...recipe.look, ...src.look };
      this.scenes.get(src.file)!.traverse((o) => {
        const mesh = o as THREE.SkinnedMesh;
        if (!mesh.isMesh || !src.include.test(mesh.name)) return;
        const orig = mesh.material as THREE.MeshStandardMaterial;
        const eyes = orig.name === 'Glow';
        const material = eyes ? body(null, { ...look, ghost: false })
          : look.blackFace && /_Head/.test(mesh.name) ? this.material('black', blackMaterial)
          : body(this.mapOf(src.file, orig), look);
        mesh.updateMatrix();
        const g = mesh.isSkinnedMesh ? thicker(remapped(mesh, boneIndex), mesh.name, src.thick).translate(...(src.shift ?? [0, 0, 0]))
          : rigid(clean(mesh.geometry), skeleton, boneIndex.get(mesh.parent!.name)!, mesh.matrix);
        add(eyes ? shining(g, recipe.eyes) : g, material, look);
      });
    }
    const separate: { mesh: THREE.Mesh; bone: string }[] = [];
    for (const a of recipe.attach) {
      const look = { ...recipe.look, metal: 0.45, ...a.look };
      const place = new THREE.Matrix4().compose(
        new THREE.Vector3(...(a.at ?? [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(a.turn ?? [0, 0, 0]))),
        typeof a.scale === 'object' ? new THREE.Vector3(...a.scale) : new THREE.Vector3().setScalar(a.scale ?? 1),
      );
      const pieces: { geometry: THREE.BufferGeometry; material: THREE.Material }[] = [];
      if (a.prop) { const { geometry, atlas } = this.kit.merged(a.prop); pieces.push({ geometry, material: body(this.kit.map(atlas), look) }); }
      if (a.shape) { const list = [a.shape()].flat(); pieces.push({ geometry: mergeGeometries(list.map((s) => cloth(s, look))), material: body(null, look) }); }
      const index = boneIndex.get(a.bone);
      if (index === undefined) throw new Error(`unknown bone "${a.bone}"`);
      for (const p of pieces) {
        if (!a.name) { add(rigid(clean(p.geometry), skeleton, index, place), p.material, look); continue; }
        const mesh = new THREE.Mesh(dressed(clean(p.geometry), look), p.material);
        mesh.applyMatrix4(place);
        mesh.userData = { part: a.name };
        separate.push({ mesh, bone: a.bone });
      }
    }
    // strip the original meshes, keep the bones
    const old: THREE.Object3D[] = [];
    base.traverse((o) => { if ((o as THREE.Mesh).isMesh) old.push(o); });
    for (const o of old) o.removeFromParent();

    for (const [material, geometries] of slots) {
      const mesh = new THREE.SkinnedMesh(mergeGeometries(geometries), material);
      armature.add(mesh);
      mesh.bind(skeleton, new THREE.Matrix4());
    }
    for (const { mesh, bone } of separate) base.getObjectByName(bone)!.add(mesh);
    for (const [bone, size] of Object.entries(recipe.bones ?? {})) base.getObjectByName(bone)!.scale.setScalar(size);
    if (recipe.legs) for (const side of ['upperlegl', 'upperlegr']) base.getObjectByName(side)!.scale.set(1, recipe.legs, 1);
    return base;
  }

  /** Every file brings its own copy of the texture; people and the things they carry share the one of the kit. */
  private mapOf(file: BodyFile, material: THREE.MeshStandardMaterial): THREE.Texture {
    const key = file.startsWith('Skeleton') ? 'skeleton' : material.name;
    let map = this.maps.get(key);
    if (!map) this.maps.set(key, (map = this.kit.maps.get(key) ?? material.map!));
    return map;
  }
  private readonly maps = new Map<string, THREE.Texture>();
}

/** how far a character has dissolved, for the parts that go out at once */
const gone = (): any => (uniform(0) as any).onObjectUpdate(({ object }: any) => object.userData.fx.w);
function blackMaterial(): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial({ color: 0x010203 });
  m.maskNode = gone().lessThan(0.45);
  return m;
}
/** Eyes become a shape like those made in code: no mesh of their own. */
function shining(g: THREE.BufferGeometry, eyes: [number, number, number]): THREE.BufferGeometry {
  const n = g.attributes.position.count;
  const fill = (values: number[]) => new THREE.Float32BufferAttribute(Array.from({ length: n * values.length }, (_, i) => values[i % values.length]), values.length);
  const glow = Math.max(...eyes, 1);
  g.deleteAttribute('uv');
  g.setAttribute('color', fill(eyes.map((v) => v / glow)));
  g.setAttribute('surf', fill([0.5, 0, glow]));
  g.setAttribute('extra', fill([0, 0, 0]));
  return g;
}

/** Colours a geometry so that shapes with different surfaces fit into one mesh. */
export function painted(s: Shape): THREE.BufferGeometry {
  const g = s.geometry.index ? s.geometry.toNonIndexed() : s.geometry.clone();
  g.computeVertexNormals(); // facets, like everything else in this world
  const c = new THREE.Color(s.color);
  const n = g.attributes.position.count;
  const fill = (values: number[]) => new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => values[i % 3]), 3);
  g.setAttribute('color', fill([c.r, c.g, c.b]));
  g.setAttribute('surf', fill([s.rough ?? 0.6, s.metal ?? 0, s.glow ?? 0]));
  return clean(g);
}

/** The same, plus how far each vertex swings, and its age. */
function cloth(s: Shape, look: Look): THREE.BufferGeometry {
  const g = look.smooth ? toCreasedNormals(painted(s), look.smooth) : painted(s);
  const bend = (s.geometry.index ? s.geometry.toNonIndexed() : s.geometry).attributes.bend;
  g.setAttribute('extra', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, (_, i) => [(bend ? bend.getX(i) : 1) * (s.wave ?? 0), ...((s.glow ?? 0) > 0.5 ? [0, 0] : [look.wear ?? 0, look.gore ?? 0])]).flat(), 3));
  return g;
}
/** Writes a look into the vertices. Shapes made in code bring their own colours. */
function dressed(g: THREE.BufferGeometry, look: Look): THREE.BufferGeometry {
  if (g.attributes.surf) return g;
  const n = g.attributes.position.count;
  const fill = (name: string, values: number[]) => g.setAttribute(name, new THREE.Float32BufferAttribute(Array.from({ length: n * values.length }, (_, i) => values[i % values.length]), values.length));
  const tint = new THREE.Color(look.tint);
  const dye = new THREE.Color(look.dye ?? 0xffffff).multiplyScalar(look.dyeGain ?? 1);
  fill('tone', [tint.r, tint.g, tint.b, look.sat]);
  fill('dye', [dye.r, dye.g, dye.b, look.dye === undefined ? 0 : look.dyeAmount ?? 1]);
  fill('k', [(look.dyeFrom ?? 0.3) * (look.dyeCool ? -1 : 1), look.metal ?? 0, look.wear ?? 0, look.gore ?? 0]);
  return g;
}
/** Scales a limb or the torso across its length, in the pose it was modelled in (arms stretched out). */
function thicker(g: THREE.BufferGeometry, name: string, by = 1): THREE.BufferGeometry {
  if (by === 1) return g;
  const axis = /Arm/.test(name) ? [0, 1.11] : /Leg/.test(name) ? [/Left/.test(name) ? 0.17 : -0.17, 0] : [0, 0];
  const m = new THREE.Matrix4().makeTranslation(axis[0], axis[1], 0).scale(/Arm/.test(name) ? new THREE.Vector3(1, by, by) : new THREE.Vector3(by, 1, by));
  return g.applyMatrix4(m.multiply(new THREE.Matrix4().makeTranslation(-axis[0], -axis[1], 0)));
}

/** Only what the shaders read; geometries can only be merged when they agree on that. */
function clean(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = source.clone();
  const keep = g.attributes.surf ? ['position', 'normal', 'color', 'surf', 'extra'] : ['position', 'normal', 'uv'];
  for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k);
  return g.index ? g : withIndex(g);
}
function withIndex(g: THREE.BufferGeometry): THREE.BufferGeometry { g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i)); return g; }

function remapped(mesh: THREE.SkinnedMesh, boneIndex: Map<string, number>): THREE.BufferGeometry {
  const g = clean(mesh.geometry);
  const remap = mesh.skeleton.bones.map((b) => boneIndex.get(b.name)!);
  const index = mesh.geometry.attributes.skinIndex;
  const weight = mesh.geometry.attributes.skinWeight;
  const si = new Uint16Array(index.count * 4);
  const sw = new Float32Array(index.count * 4);
  for (let i = 0; i < index.count; i++) for (let k = 0; k < 4; k++) { si[i * 4 + k] = remap[index.getComponent(i, k)]; sw[i * 4 + k] = weight.getComponent(i, k); }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  return g;
}

/** Something that hangs on a single bone, turned into skin: it then needs no draw call of its own. */
function rigid(geometry: THREE.BufferGeometry, skeleton: THREE.Skeleton, bone: number, local: THREE.Matrix4): THREE.BufferGeometry {
  const g = geometry.applyMatrix4(skeleton.boneInverses[bone].clone().invert().multiply(local));
  const n = g.attributes.position.count;
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : bone)), 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4));
  return g;
}

/** Hides every branch of the skeleton in which there is nothing to draw: the renderer would search all bones of all people again in each pass. They still move the skin. */
function quiet(o: THREE.Object3D): THREE.Object3D {
  const draws = (x: THREE.Object3D): boolean => (x as THREE.Mesh).isMesh || !!x.userData.part || x.children.some(draws);
  for (const c of o.children) if (draws(c)) quiet(c); else c.visible = false;
  return o;
}
