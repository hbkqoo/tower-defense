import * as THREE from 'three/webgpu';
import {
  Fn, float, mix, mx_noise_float, normalView, normalWorld, positionViewDirection, positionWorld, saturation, smoothstep, step, texture, uniform, vec3,
} from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { EnemyKind } from '../sim/config';
import type { Kit } from './kit';

/** Per-instance shader inputs, stored on every mesh as userData.fx: x = hit flash, y = ice, z = burning, w = dissolve. */
const fxUniform = () => (uniform(new THREE.Vector4()) as any).onObjectUpdate(({ object }: any, self: any) => { if (object.userData.fx) self.value.copy(object.userData.fx); });

interface Look { tint: number; sat: number; rim: number; rimPower: number; ghost?: boolean; metal?: number; blackFace?: boolean }
interface Source { file: string; include: RegExp; look?: Partial<Look> }
interface Recipe { base: string; sources: Source[]; look: Look; eyes: [number, number, number]; scale: number; head: number; attach: { prop: string; slot: 'r' | 'l'; scale?: number; name?: string }[] }

const SKULL = /_(Head|Skull|Jaw|Eyes)$/;
export const RECIPES: Record<EnemyKind, Recipe> = {
  minion: { base: 'Skeleton_Minion', sources: [{ file: 'Skeleton_Minion', include: /./ }], look: { tint: 0xe2dac8, sat: 0.45, rim: 0x5f86c8, rimPower: 0.5 }, eyes: [0.3, 3.4, 1.9], scale: 0.98, head: 0.76, attach: [{ prop: 'Skeletons/Skeleton_Blade', slot: 'r' }] },
  rogue: { base: 'Skeleton_Rogue', sources: [{ file: 'Skeleton_Rogue', include: /./ }], look: { tint: 0xc4bccc, sat: 0.5, rim: 0x8a6cd8, rimPower: 0.55 }, eyes: [2.6, 1.0, 4.2], scale: 0.9, head: 0.78, attach: [{ prop: 'Skeletons/Skeleton_Blade', slot: 'r', scale: 0.8 }, { prop: 'Skeletons/Skeleton_Blade', slot: 'l', scale: 0.8 }] },
  warrior: { base: 'Skeleton_Warrior', sources: [{ file: 'Skeleton_Warrior', include: /./ }], look: { tint: 0xccc4be, sat: 0.55, rim: 0xc8783f, rimPower: 0.45, metal: 0.25 }, eyes: [4.5, 1.5, 0.2], scale: 1.24, head: 0.76, attach: [{ prop: 'Skeletons/Skeleton_Axe', slot: 'r' }, { prop: 'Skeletons/Skeleton_Shield_Large_A', slot: 'l', name: 'shield' }] },
  mage: { base: 'Skeleton_Mage', sources: [{ file: 'Skeleton_Mage', include: /./ }], look: { tint: 0xb8b4c8, sat: 0.6, rim: 0x3fe0a0, rimPower: 0.8 }, eyes: [0.4, 5, 2.4], scale: 1.12, head: 0.8, attach: [{ prop: 'Skeletons/Skeleton_Staff', slot: 'r', scale: 1.1 }] },
  wraith: { base: 'Rogue_Hooded', sources: [{ file: 'Rogue_Hooded', include: /^(?!.*Leg)/, look: { blackFace: true } }, { file: 'Skeleton_Rogue', include: /_Eyes$/ }], look: { tint: 0x9fd4ff, sat: 0.1, rim: 0x7fd8ff, rimPower: 2.4, ghost: true }, eyes: [2, 5, 6.5], scale: 1.12, head: 0.82, attach: [] },
  boss: { base: 'Knight', sources: [{ file: 'Knight', include: /^(?!.*_Head$)/ }, { file: 'Skeleton_Warrior', include: SKULL, look: { tint: 0x8c7a70, metal: 0 } }], look: { tint: 0x6e6672, sat: 0.55, rim: 0xff4a24, rimPower: 0.42, metal: 0.6 }, eyes: [9, 0.7, 0.2], scale: 2.55, head: 0.76, attach: [{ prop: 'Adventures/sword_2handed', slot: 'r', scale: 1.25 }] },
};

function bodyMaterial(map: THREE.Texture, look: Look): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  const fx = fxUniform();
  let base = saturation(texture(map).rgb as any, float(look.sat)).mul(new THREE.Color(look.tint) as any) as any;
  const n = (mx_noise_float as any)(positionWorld.mul(4.5)).mul(0.5).add(0.5);
  if (look.ghost) base = base.mul(0.35).add(vec3(0.02, 0.07, 0.11));
  m.colorNode = mix(mix(base, vec3(0.42, 0.72, 0.95), fx.y.mul(0.8)), base.mul(vec3(0.45, 0.28, 0.2)), fx.z.mul(0.45));
  m.roughnessNode = mix(float(look.metal ? 0.5 : 0.78), float(0.18), fx.y);
  m.metalness = look.metal ?? 0;
  const fresnel = (normalView as any).dot(positionViewDirection).clamp(0, 1).oneMinus().pow(2.6);
  const upper = smoothstep(-0.5, 0.7, normalWorld.y);
  const edge = smoothstep(fx.w.add(0.13), fx.w, n).mul(step(0.001, fx.w));
  // a little self-light and a strong rim keep the enemies readable in the darkest corners
  m.emissiveNode = fresnel.mul(upper).mul(new THREE.Color(look.rim) as any).mul(look.rimPower * 1.9).add(base.mul(look.ghost ? 0 : 0.13).mul(vec3(0.85, 0.95, 1.2)))
    .add(base.mul(1.1).add(vec3(1.5, 1.25, 1).mul(fresnel.mul(1.6).add(0.1))).mul(fx.x)) // hit flash: lit edges, so that the model stays readable
    .add(vec3(0.1, 0.35, 0.6).mul(fx.y).mul(fresnel.add(0.12)))
    .add(vec3(1.5, 0.32, 0.03).mul(fx.z).mul(smoothstep(0.62, 0.95, n)))
    .add(mix(vec3(6, 1.6, 0.25), vec3(0.6, 4, 5.5), look.ghost ? 1 : 0).mul(edge)) as any;
  m.maskNode = (Fn(() => n.greaterThan(fx.w.mul(1.05)).or(fx.w.lessThan(0.001))) as any)();
  if (look.ghost) {
    m.transparent = true;
    m.opacityNode = fresnel.mul(0.75).add(0.3).mul(smoothstep(0.15, 1.5, positionWorld.y));
  }
  return m;
}

export interface Rig { root: THREE.Object3D; model: THREE.Object3D; mixer: THREE.AnimationMixer; actions: Map<string, THREE.AnimationAction>; fx: THREE.Vector4; head: THREE.Object3D; headScale: number; shield: THREE.Object3D | null; staff: THREE.Object3D | null }

/** Builds enemy templates (skinned parts merged to one mesh per texture) and hands out clones. */
export class CharacterFactory {
  private readonly templates = new Map<EnemyKind, THREE.Object3D>();
  readonly clips = new Map<string, THREE.AnimationClip>();
  /** Ground speed at which each locomotion clip does not slide, for a scale-1 character. */
  readonly stride = new Map<string, number>();

  static async load(kit: Kit): Promise<CharacterFactory> {
    const loader = new GLTFLoader();
    const files = [...new Set(Object.values(RECIPES).flatMap((r) => [r.base, ...r.sources.map((s) => s.file)]))];
    const [anims, ...models] = await Promise.all([loader.loadAsync('./models/anims.glb'), ...files.map((f) => loader.loadAsync(`./models/${f}.glb`))]);
    const scenes = new Map(files.map((f, i) => [f, models[i].scene as THREE.Object3D]));
    const factory = new CharacterFactory();
    for (const c of anims.animations) factory.clips.set(c.name, c);
    for (const [kind, recipe] of Object.entries(RECIPES) as [EnemyKind, Recipe][]) factory.templates.set(kind, buildTemplate(recipe, scenes, kit));
    factory.measureStrides(anims.scene);
    return factory;
  }

  private measureStrides(skeleton: THREE.Object3D): void {
    const mixer = new THREE.AnimationMixer(skeleton);
    const foot = skeleton.getObjectByName('footl')!;
    for (const name of ['Walking_A', 'Walking_B', 'Walking_C', 'Walking_D_Skeletons', 'Running_A', 'Running_C']) {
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

  create(kind: EnemyKind): Rig {
    const recipe = RECIPES[kind];
    const model = SkeletonUtils.clone(this.templates.get(kind)!);
    model.scale.setScalar(recipe.scale);
    const root = new THREE.Group();
    root.add(model);
    const fx = new THREE.Vector4();
    let shield: THREE.Object3D | null = null;
    let staff: THREE.Object3D | null = null;
    model.traverse((o) => {
      o.userData = { ...o.userData, fx };
      if (o.name === 'shield') shield = o;
      if (o.name === 'Skeletons/Skeleton_Staff') staff = o;
      if ((o as THREE.Mesh).isMesh) {
        // fixed bounds: exact ones would mean skinning every vertex on the CPU each frame
        if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 3);
        const glow = ((o as THREE.Mesh).material as THREE.Material).type === 'MeshBasicNodeMaterial';
        o.castShadow = o.receiveShadow = kind !== 'wraith' && !glow;
      }
    });
    const mixer = new THREE.AnimationMixer(model);
    return { root, model, mixer, actions: new Map(), fx, head: model.getObjectByName('head')!, headScale: recipe.head, shield, staff };
  }

  action(rig: Rig, clip: string): THREE.AnimationAction {
    let a = rig.actions.get(clip);
    if (!a) {
      const c = this.clips.get(clip);
      if (!c) throw new Error(`unknown clip "${clip}"`);
      rig.actions.set(clip, (a = rig.mixer.clipAction(c)));
    }
    return a;
  }
}

function buildTemplate(recipe: Recipe, scenes: Map<string, THREE.Object3D>, kit: Kit): THREE.Object3D {
  const base = SkeletonUtils.clone(scenes.get(recipe.base)!);
  base.updateMatrixWorld(true);
  let skeleton: THREE.Skeleton | null = null;
  base.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) skeleton ??= (o as THREE.SkinnedMesh).skeleton; });
  const bones = (skeleton as THREE.Skeleton | null)!.bones;
  const armature = bones[0].parent!;
  const boneIndex = new Map(bones.map((b, i) => [b.name, i]));

  const skinned = new Map<string, { geometries: THREE.BufferGeometry[]; material: THREE.Material }>();
  const rigid: { mesh: THREE.Mesh; bone: string }[] = [];
  for (const src of recipe.sources) {
    const look = { ...recipe.look, ...src.look };
    const materials = new Map<string, THREE.Material>();
    const materialFor = (orig: THREE.MeshStandardMaterial, key: string): THREE.Material => {
      let m = materials.get(key);
      if (!m) {
        if (key.endsWith('Glow')) { const g = new THREE.MeshBasicNodeMaterial(); g.colorNode = vec3(...recipe.eyes); m = g; }
        else if (key.endsWith('Black')) m = new THREE.MeshBasicNodeMaterial({ color: 0x010203 });
        else m = bodyMaterial(orig.map!, look);
        materials.set(key, m);
      }
      return m;
    };
    scenes.get(src.file)!.updateMatrixWorld(true);
    scenes.get(src.file)!.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isMesh || !src.include.test(mesh.name)) return;
      const orig = mesh.material as THREE.MeshStandardMaterial;
      const key = `${src.file}/${orig.name === 'Glow' ? 'Glow' : look.blackFace && /_Head$/.test(mesh.name) ? 'Black' : orig.name}`;
      const material = materialFor(orig, key);
      if (mesh.isSkinnedMesh) {
        const g = mesh.geometry.clone();
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'skinIndex', 'skinWeight'].includes(k)) g.deleteAttribute(k);
        const remap = mesh.skeleton.bones.map((b) => boneIndex.get(b.name)!);
        const old = g.attributes.skinIndex;
        const si = new Uint16Array(old.count * 4);
        for (let i = 0; i < old.count; i++) for (let k = 0; k < 4; k++) si[i * 4 + k] = remap[old.getComponent(i, k)];
        g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
        const w = g.attributes.skinWeight;
        g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: w.count * 4 }, (_, i) => w.getComponent(Math.floor(i / 4), i % 4)), 4));
        const slot = skinned.get(key) ?? { geometries: [], material };
        slot.geometries.push(g);
        skinned.set(key, slot);
      } else {
        const copy = new THREE.Mesh(mesh.geometry, material);
        copy.name = mesh.name;
        copy.position.copy(mesh.position);
        copy.quaternion.copy(mesh.quaternion);
        copy.scale.copy(mesh.scale);
        rigid.push({ mesh: copy, bone: mesh.parent!.name });
      }
    });
  }
  // strip the original meshes, keep the bones
  const old: THREE.Object3D[] = [];
  base.traverse((o) => { if ((o as THREE.Mesh).isMesh) old.push(o); });
  for (const o of old) o.removeFromParent();

  for (const { geometries, material } of skinned.values()) {
    const mesh = new THREE.SkinnedMesh(mergeGeometries(geometries), material);
    armature.add(mesh);
    mesh.bind(skeleton!, new THREE.Matrix4());
  }
  for (const { mesh, bone } of rigid) base.getObjectByName(bone)!.add(mesh);
  for (const a of recipe.attach) {
    const { geometry, atlas } = kit.merged(a.prop);
    const mesh = new THREE.Mesh(geometry, bodyMaterial(kit.map(atlas), { ...recipe.look, metal: 0.45 }));
    mesh.name = a.name ?? a.prop;
    mesh.scale.setScalar(a.scale ?? 1);
    base.getObjectByName(`handslot${a.slot}`)!.add(mesh);
  }
  return base;
}
