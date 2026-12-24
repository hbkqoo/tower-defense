import * as THREE from 'three/webgpu';
import {
  Fn, attribute, float, mix, mx_noise_float, normalView, normalWorld, positionViewDirection, positionWorld, saturation, smoothstep, step, texture, uniform, vec3,
} from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { Kit } from './kit';

/** Every model file with people in it. They all share one skeleton, so any part fits on any body and every clip fits everybody. */
const FILES = ['Skeleton_Minion', 'Skeleton_Rogue', 'Skeleton_Warrior', 'Skeleton_Mage', 'Knight', 'Barbarian', 'Mage', 'Rogue', 'Rogue_Hooded'] as const;
export type BodyFile = (typeof FILES)[number];
export type Bone = 'handslotr' | 'handslotl' | 'handr' | 'handl' | 'lowerarmr' | 'lowerarml' | 'upperarmr' | 'upperarml' | 'head' | 'chest' | 'spine' | 'hips' | 'upperlegr' | 'upperlegl' | 'lowerlegr' | 'lowerlegl';

/** What a surface looks like. All of it is passed per object, so any number of looks shares the same few shaders. */
export interface Look {
  /** multiplies the painted colours */
  tint: number;
  /** 1 = colours as painted, 0 = grey */
  sat: number;
  /** repaints cloth, leather and paint (everything colourful) while bone and steel keep their colour */
  dye?: number;
  /** 0..1, how much of the dye to use (1) and how colourful a texel must be to take it (0.3) */
  dyeAmount?: number; dyeFrom?: number;
  /** only blue, green and purple take the dye: skin, hair, leather and wood stay as painted */
  dyeCool?: boolean;
  /** light along the outline; it is what keeps enemies readable in the dark */
  rim: number; rimPower: number;
  metal?: number;
  /** see-through and glowing */
  ghost?: boolean;
  /** the head becomes a black hole under its hood */
  blackFace?: boolean;
}
/** Something modelled in code instead of taken from a kit. */
export interface Shape { geometry: THREE.BufferGeometry; color: number; rough?: number; metal?: number; /** shines by itself: 1 = as bright as its colour */ glow?: number }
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
export interface Source { file: BodyFile; /** which meshes of the file to take, by name */ include: RegExp; look?: Partial<Look> }
export interface Recipe {
  base: BodyFile; sources: Source[]; look: Look;
  /** colour of glowing eyes; values above 1 bloom */
  eyes: [number, number, number];
  scale: number;
  /** size of the head: the originals have toy-like big ones */
  head: number;
  attach: Attachment[];
}

interface LookData { tint: THREE.Color; dye: THREE.Color; rim: THREE.Color; /** sat, dyeAmount, dyeFrom, metal */ k: THREE.Vector4; cool: number }
const dataOf = (l: Look): LookData => ({
  tint: new THREE.Color(l.tint), dye: new THREE.Color(l.dye ?? 0xffffff), rim: new THREE.Color(l.rim).multiplyScalar(l.rimPower * 1.9),
  k: new THREE.Vector4(l.sat, l.dye === undefined ? 0 : l.dyeAmount ?? 1, l.dyeFrom ?? 0.3, l.metal ?? 0),
  cool: l.dyeCool ? 1 : 0,
});
const perObject = (initial: any, copy: (value: any, data: any) => void): any => (uniform(initial) as any).onObjectUpdate(({ object }: any, self: any) => { copy(self.value, object.userData); });

/** map: a texture atlas, or null for shapes that carry their colours with them. */
function bodyMaterial(map: THREE.Texture | null, ghost: boolean): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  /** x = hit flash, y = ice, z = burning (above 0) or poisoned (below 0), w = dissolve */
  const fx = perObject(new THREE.Vector4(), (v, d) => { if (d.fx) v.copy(d.fx); });
  const tint = perObject(new THREE.Color(), (v, d) => { v.copy(d.look.tint); });
  const dye = perObject(new THREE.Color(), (v, d) => { v.copy(d.look.dye); });
  const rim = perObject(new THREE.Color(), (v, d) => { v.copy(d.look.rim); });
  const k = perObject(new THREE.Vector4(), (v, d) => { v.copy(d.look.k); });
  const cool = (uniform(0) as any).onObjectUpdate(({ object }: any) => object.userData.look.cool);
  const surf = map ? null : (attribute('surf', 'vec3') as any);
  const raw = (map ? (texture(map) as any).rgb : attribute('color', 'vec3')) as any;
  const high = raw.r.max(raw.g).max(raw.b);
  const chroma = high.sub(raw.r.min(raw.g).min(raw.b)).div(high.add(0.001));
  const luma = raw.dot(vec3(0.3, 0.59, 0.11));
  const dyed = map ? mix(raw, dye.mul(luma.mul(1.7).add(0.03)), smoothstep(k.z, k.z.add(0.18), chroma).mul(k.y).mul(mix(float(1), step(raw.r.mul(1.1), raw.g.max(raw.b)), cool))) : raw;
  let base = map ? (saturation(dyed, mix(k.x, float(1), k.y.mul(0.6))) as any).mul(tint) : dyed;
  const n = (mx_noise_float as any)(positionWorld.mul(4.5)).mul(0.5).add(0.5);
  if (ghost) base = base.mul(0.35).add(vec3(0.02, 0.07, 0.11));
  const burn = fx.z.max(0);
  const poison = fx.z.negate().max(0);
  m.colorNode = mix(mix(mix(base, vec3(0.42, 0.72, 0.95), fx.y.mul(0.8)), base.mul(vec3(0.45, 0.28, 0.2)), burn.mul(0.45)), base.mul(vec3(0.42, 1.1, 0.25)), poison.mul(0.7));
  const rough = surf ? surf.x : mix(float(0.78), float(0.5), step(0.01, k.w));
  m.roughnessNode = mix(rough, float(0.18), fx.y);
  m.metalnessNode = surf ? surf.y : k.w;
  const fresnel = (normalView as any).dot(positionViewDirection).clamp(0, 1).oneMinus().pow(2.6);
  const upper = smoothstep(-0.5, 0.7, normalWorld.y);
  const edge = smoothstep(fx.w.add(0.13), fx.w, n).mul(step(0.001, fx.w));
  // a little self-light and a strong rim keep the enemies readable in the darkest corners
  m.emissiveNode = fresnel.mul(upper).mul(rim).add(base.mul(ghost ? 0 : 0.13).mul(vec3(0.85, 0.95, 1.2)))
    .add(surf ? raw.mul(surf.z) : vec3(0))
    .add(base.mul(1.1).add(vec3(1.5, 1.25, 1).mul(fresnel.mul(1.6).add(0.1))).mul(fx.x)) // hit flash: lit edges, so that the model stays readable
    .add(vec3(0.1, 0.35, 0.6).mul(fx.y).mul(fresnel.add(0.12)))
    .add(vec3(1.5, 0.32, 0.03).mul(burn).mul(smoothstep(0.62, 0.95, n)))
    .add(vec3(0.12, 0.62, 0.04).mul(poison).mul(fresnel.mul(0.8).add(0.06)))
    .add(mix(vec3(6, 1.6, 0.25), vec3(0.6, 4, 5.5), ghost ? 1 : 0).mul(edge)) as any;
  m.maskNode = (Fn(() => n.greaterThan(fx.w.mul(1.05)).or(fx.w.lessThan(0.001))) as any)();
  if (ghost) {
    m.transparent = true;
    m.opacityNode = fresnel.mul(0.75).add(0.3).mul(smoothstep(0.15, 1.5, positionWorld.y));
  }
  return m;
}

export interface Rig {
  root: THREE.Object3D; model: THREE.Object3D; mixer: THREE.AnimationMixer; actions: Map<string, THREE.AnimationAction>;
  /** shader inputs, see bodyMaterial */
  fx: THREE.Vector4; head: THREE.Object3D; headScale: number; recipe: Recipe;
  /** named attachments */
  parts: Record<string, THREE.Object3D>;
}

const WALKS = ['Walking_A', 'Walking_B', 'Walking_C', 'Walking_D_Skeletons', 'Running_A', 'Running_B', 'Running_C'];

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
    for (const c of anims.animations) factory.clips.set(c.name, c);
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
    model.scale.setScalar(recipe.scale);
    const root = new THREE.Group();
    root.add(model);
    const fx = new THREE.Vector4();
    const parts: Record<string, THREE.Object3D> = {};
    model.traverse((o) => {
      const { look, eyes, part } = o.userData; // cloning copies these as plain data, so take the originals
      if (part) parts[part] = o;
      o.userData = { fx, look: look && this.looks.get(look), eyes };
      if (!(o as THREE.Mesh).isMesh) return;
      // fixed bounds: exact ones would mean skinning every vertex on the CPU each frame
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 3);
      o.castShadow = o.receiveShadow = !recipe.look.ghost && ((o as THREE.Mesh).material as THREE.Material).type !== 'MeshBasicNodeMaterial';
    });
    return { root, model, mixer: new THREE.AnimationMixer(model), actions: new Map(), fx, head: model.getObjectByName('head')!, headScale: recipe.head, recipe, parts };
  }

  action(rig: Rig, clip: string): THREE.AnimationAction {
    let a = rig.actions.get(clip);
    if (!a) {
      const c = this.clips.get(clip) ?? this.part(clip);
      if (!c) throw new Error(`unknown clip "${clip}"`);
      rig.actions.set(clip, (a = rig.mixer.clipAction(c)));
    }
    return a;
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
  private readonly looks = new Map<string, LookData>();
  /** Objects refer to their look by key, because cloning an object would copy the data itself. */
  private keyOf(look: Look): string { const key = JSON.stringify(look); if (!this.looks.has(key)) this.looks.set(key, dataOf(look)); return key; }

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
    // one mesh for everything with the same material and look
    const slots = new Map<string, { geometries: THREE.BufferGeometry[]; material: THREE.Material; look: string }>();
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, look: string): void => {
      const key = `${material.uuid}/${look}`;
      const slot = slots.get(key) ?? { geometries: [], material, look };
      slot.geometries.push(geometry);
      slots.set(key, slot);
    };
    const body = (map: THREE.Texture | null, look: Look) => this.material(`${map ? map.uuid : 'paint'}/${!!look.ghost}`, () => bodyMaterial(map, !!look.ghost));

    for (const src of recipe.sources) {
      const look = { ...recipe.look, ...src.look };
      const key = this.keyOf(look);
      this.scenes.get(src.file)!.traverse((o) => {
        const mesh = o as THREE.SkinnedMesh;
        if (!mesh.isMesh || !src.include.test(mesh.name)) return;
        const orig = mesh.material as THREE.MeshStandardMaterial;
        const material = orig.name === 'Glow' ? this.material('eyes', eyeMaterial)
          : look.blackFace && /_Head/.test(mesh.name) ? this.material('black', () => new THREE.MeshBasicNodeMaterial({ color: 0x010203 }))
          : body(this.mapOf(src.file, orig), look);
        if (mesh.isSkinnedMesh) add(remapped(mesh, boneIndex), material, key);
        else { mesh.updateMatrix(); add(rigid(clean(mesh.geometry), skeleton, boneIndex.get(mesh.parent!.name)!, mesh.matrix), material, key); }
      });
    }
    const separate: { mesh: THREE.Mesh; bone: string }[] = [];
    for (const a of recipe.attach) {
      const look = { ...recipe.look, metal: 0.45, ...a.look };
      const key = this.keyOf(look);
      const place = new THREE.Matrix4().compose(
        new THREE.Vector3(...(a.at ?? [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(a.turn ?? [0, 0, 0]))),
        typeof a.scale === 'object' ? new THREE.Vector3(...a.scale) : new THREE.Vector3().setScalar(a.scale ?? 1),
      );
      const pieces: { geometry: THREE.BufferGeometry; material: THREE.Material }[] = [];
      if (a.prop) { const { geometry, atlas } = this.kit.merged(a.prop); pieces.push({ geometry, material: body(this.kit.map(atlas), look) }); }
      if (a.shape) { const list = [a.shape()].flat(); pieces.push({ geometry: mergeGeometries(list.map(painted)), material: body(null, look) }); }
      const index = boneIndex.get(a.bone);
      if (index === undefined) throw new Error(`unknown bone "${a.bone}"`);
      for (const p of pieces) {
        if (!a.name) { add(rigid(clean(p.geometry), skeleton, index, place), p.material, key); continue; }
        const mesh = new THREE.Mesh(p.geometry, p.material);
        mesh.applyMatrix4(place);
        mesh.userData = { look: key, part: a.name };
        separate.push({ mesh, bone: a.bone });
      }
    }
    // strip the original meshes, keep the bones
    const old: THREE.Object3D[] = [];
    base.traverse((o) => { if ((o as THREE.Mesh).isMesh) old.push(o); });
    for (const o of old) o.removeFromParent();

    for (const { geometries, material, look } of slots.values()) {
      const mesh = new THREE.SkinnedMesh(mergeGeometries(geometries), material);
      mesh.userData = { look, eyes: recipe.eyes };
      armature.add(mesh);
      mesh.bind(skeleton, new THREE.Matrix4());
    }
    for (const { mesh, bone } of separate) base.getObjectByName(bone)!.add(mesh);
    return base;
  }

  /** Every file brings its own copy of the texture; files with the same one share the first copy. */
  private mapOf(file: BodyFile, material: THREE.MeshStandardMaterial): THREE.Texture {
    const key = file.startsWith('Skeleton') ? 'skeleton' : material.name;
    let map = this.maps.get(key);
    if (!map) this.maps.set(key, (map = material.map!));
    return map;
  }
  private readonly maps = new Map<string, THREE.Texture>();
}

function eyeMaterial(): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial();
  m.colorNode = perObject(new THREE.Color(), (v, d) => { v.setRGB(...(d.eyes as [number, number, number])); });
  return m;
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

/** Only what the shaders read; geometries can only be merged when they agree on that. */
function clean(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = source.clone();
  const keep = g.attributes.surf ? ['position', 'normal', 'color', 'surf'] : ['position', 'normal', 'uv'];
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
