import * as THREE from 'three/webgpu';
import { float, mix, mx_noise_float, normalWorld, positionWorld, saturation, smoothstep, texture, vec3 } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface Part { name: string; geometry: THREE.BufferGeometry; atlas: string; /** pivot of the original node */ origin: THREE.Vector3 }

/** Material that ages the clean toy-like KayKit atlases: desaturated, grimy near the ground, moss on top. */
export function agedMaterial(map: THREE.Texture, opts: { tint?: number; saturation?: number; grime?: number; moss?: number; roughness?: number; metalness?: number } = {}): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  const base = saturation(texture(map).rgb as any, float(opts.saturation ?? 0.5)).mul(new THREE.Color(opts.tint ?? 0xb4b7c8) as any) as any;
  const n = mx_noise_float(positionWorld.mul(1.7)).mul(0.5).add(mx_noise_float(positionWorld.mul(6.1)).mul(0.25)).add(0.5);
  const low = smoothstep(1.6, 0, positionWorld.y).mul(0.5);
  const grime = low.add(smoothstep(0.35, 0.85, n).mul(0.35)).mul(opts.grime ?? 1).clamp(0, 0.8);
  const moss = smoothstep(0.55, 0.95, normalWorld.y).mul(smoothstep(0.42, 0.7, n)).mul(opts.moss ?? 0.45);
  m.colorNode = mix(mix(base, base.mul(vec3(0.3, 0.27, 0.27)), grime), vec3(0.045, 0.06, 0.035), moss);
  m.roughnessNode = float(opts.roughness ?? 0.82).sub(n.mul(0.18));
  m.metalness = opts.metalness ?? 0;
  return m;
}

export class Kit {
  private readonly parts = new Map<string, Part[]>();
  readonly maps = new Map<string, THREE.Texture>();

  static async load(url: string): Promise<Kit> {
    const gltf = await new GLTFLoader().loadAsync(url);
    const kit = new Kit();
    gltf.scene.updateMatrixWorld(true);
    for (const root of gltf.scene.children) {
      const name = (root.userData.name as string | undefined) ?? root.name;
      const list: Part[] = [];
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        const g = mesh.geometry.clone();
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
        g.applyMatrix4(mesh.matrixWorld);
        list.push({ name: mesh.name, geometry: g, atlas: mat.name, origin: mesh.getWorldPosition(new THREE.Vector3()) });
        if (mat.map) { mat.map.anisotropy = 4; kit.maps.set(mat.name, mat.map); }
      });
      kit.parts.set(name, list);
    }
    return kit;
  }

  get(name: string): Part[] {
    const p = this.parts.get(name);
    if (!p?.length) throw new Error(`unknown prop "${name}"`);
    return p;
  }

  map(atlas: string): THREE.Texture {
    const t = this.maps.get(atlas);
    if (!t) throw new Error(`unknown atlas "${atlas}"`);
    return t;
  }

  /** All parts of a prop as one geometry (they always share an atlas). */
  merged(name: string): { geometry: THREE.BufferGeometry; atlas: string } {
    const parts = this.get(name);
    const geometry = parts.length === 1 ? parts[0].geometry.clone() : mergeGeometries(parts.map((p) => p.geometry));
    return { geometry, atlas: parts[0].atlas };
  }
}

/** Collects static props and turns them into one mesh per texture atlas. */
export class StaticBatch {
  private readonly byAtlas = new Map<string, THREE.BufferGeometry[]>();
  constructor(private readonly kit: Kit) {}

  /** without: end of the name of a part to leave out, because it moves and is an object of its own */
  add(name: string, x: number, z: number, opts: { y?: number; rot?: number; scale?: number; tilt?: number; lean?: number; without?: string } = {}): void {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, opts.y ?? 0, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(opts.tilt ?? 0, opts.rot ?? 0, opts.lean ?? 0, 'YXZ')),
      new THREE.Vector3().setScalar(opts.scale ?? 1),
    );
    for (const p of this.kit.get(name)) {
      if (opts.without && p.name.endsWith(opts.without)) continue;
      let list = this.byAtlas.get(p.atlas);
      if (!list) this.byAtlas.set(p.atlas, (list = []));
      list.push(p.geometry.clone().applyMatrix4(m));
    }
  }

  build(material: (atlas: string) => THREE.Material): THREE.Group {
    const group = new THREE.Group();
    for (const [atlas, list] of this.byAtlas) {
      const mesh = new THREE.Mesh(mergeGeometries(list), material(atlas));
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.name = `static-${atlas}`;
      group.add(mesh);
    }
    return group;
  }
}

