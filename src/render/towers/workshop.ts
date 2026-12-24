import * as THREE from 'three/webgpu';
import { attribute, float, mix, mx_noise_float, normalView, positionViewDirection, positionWorld, saturation, smoothstep, texture, time, uniform, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { painted, type Shape } from '../characters';
import type { Kit, Part } from '../kit';

type RGB = [number, number, number];
/** Size of the kit's tower models in this world. */
export const S = 2.25;
/** Height of the platform of a level 1 tower. */
const PLATFORM = 1.32 * S;

const perObject = (initial: any, pick: (data: any) => any): any => (uniform(initial) as any).onObjectUpdate(({ object }: any, self: any) => { const v = pick(object.userData); if (v) self.value.copy(v); });

/**
 * Building material for towers and projectiles. There are only a handful of shaders, shared by everything:
 * colours travel with the geometry, and the tower's accent colour and power with the object.
 */
export class Workshop {
  private readonly shared = new Map<string, THREE.Material>();
  constructor(readonly kit: Kit) {}
  private material(key: string, make: () => THREE.Material): THREE.Material {
    let m = this.shared.get(key);
    if (!m) this.shared.set(key, (m = make()));
    return m;
  }

  // ---- parts -------------------------------------------------------------
  /** The usual base: a round stone tower with accent-coloured cloth. top = height of its platform. */
  base(level: number): { root: THREE.Group; top: number } {
    const root = new THREE.Group();
    const grow = 1 + (level - 1) * 0.09;
    const body = new THREE.Group();
    body.scale.set(1, grow, 1);
    body.add(...this.prop('Medieval/building_tower_base_blue'));
    root.add(body);
    return { root, top: PLATFORM * grow };
  }
  /** A model from the kit (kit.ts) in tower size; its blue parts take the tower's accent colour. */
  prop(name: string, filter?: (part: string) => boolean, scale = S): THREE.Mesh[] {
    return this.kit.get(name).filter((p) => !filter || filter(p.name)).map((p) => this.part(p, scale));
  }
  /** One part of a kit model; with an origin, that point becomes the pivot. */
  part(p: Part, scale = S, origin?: THREE.Vector3): THREE.Mesh {
    const m = this.mesh(origin ? p.geometry.clone().translate(-origin.x, -origin.y, -origin.z) : p.geometry, this.stone(p.atlas));
    m.scale.setScalar(scale);
    return m;
  }
  stone(atlas: string): THREE.Material { return this.material(`stone/${atlas}`, () => stoneMaterial(this.kit.map(atlas))); }

  /** Anything made of metal, wood, cloth or paint. glow > 0 shines with its own colour as long as the tower has power. */
  solid(...shapes: Shape[]): THREE.Mesh {
    return this.mesh(mergeGeometries(shapes.map(painted)), this.material('solid', solidMaterial));
  }
  /** Facetted glass with light inside: core = colour seen head-on, edge = colour of the outline. Values above 1 bloom. */
  crystal(geometry: THREE.BufferGeometry, core: RGB = [0.02, 0.24, 0.64], edge: RGB = [0.43, 1.6, 2.9]): THREE.Mesh {
    return this.mesh(tinted(geometry, core, edge), this.material('crystal', crystalMaterial));
  }
  /** Clear glass around something: only its outline and its highlights show. */
  glass(geometry: THREE.BufferGeometry, tint: RGB): THREE.Mesh {
    return this.mesh(tinted(geometry, tint, tint), this.material('glass', glassMaterial), false);
  }
  /** Seething light between two colours: orbs, coals, liquid. Casts no shadow. */
  energy(geometry: THREE.BufferGeometry, dark: RGB, bright: RGB): THREE.Mesh {
    return this.mesh(tinted(geometry, dark, bright), this.material('energy', energyMaterial), false);
  }
  mesh(geometry: THREE.BufferGeometry, material: THREE.Material, shadow = true): THREE.Mesh {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = m.receiveShadow = shadow;
    return m;
  }

  /** Iron thorns around the platform: the mark of the heavy branches. */
  spikes(top: number, color = 0x2a262c, n = 6): THREE.Mesh {
    return this.solid(...Array.from({ length: n }, (_, i): Shape => {
      const a = (i / n) * Math.PI * 2;
      const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9)).setPosition(Math.cos(a) * 1.2, top - 0.3, Math.sin(a) * 1.2);
      return { geometry: new THREE.ConeGeometry(0.13, 0.85, 5).applyMatrix4(m), color, rough: 0.35, metal: 0.8 };
    }));
  }
}

const accent = () => perObject(new THREE.Vector4(1, 1, 1, 0), (d) => d.accent);
const power = () => perObject(new THREE.Vector4(1, 0, 0, 0), (d) => d.fx).x;

function stoneMaterial(map: THREE.Texture): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.8 });
  const tone = accent();
  const raw = (texture(map) as any).rgb;
  const blue = smoothstep(0.04, 0.16, raw.b.sub(raw.r.max(raw.g.mul(0.85))));
  const n = (mx_noise_float as any)((positionWorld as any).mul(2.1)).mul(0.5).add(0.5);
  const body = (saturation(raw, float(0.42)) as any).mul(vec3(0.6, 0.6, 0.68)).mul(mix(float(0.55), float(1), smoothstep(0, 1.8, (positionWorld as any).y))).mul(mix(float(0.7), float(1), n));
  m.colorNode = mix(body, tone.xyz.mul(raw.b.mul(1.1)), blue);
  m.emissiveNode = tone.xyz.mul(blue).mul(tone.w).mul(power());
  return m;
}
function solidMaterial(): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial();
  const c = attribute('color', 'vec3') as any;
  const surf = attribute('surf', 'vec3') as any;
  m.colorNode = c;
  m.roughnessNode = surf.x;
  m.metalnessNode = surf.y;
  m.emissiveNode = c.mul(surf.z).mul(power());
  return m;
}
function crystalMaterial(): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.12, metalness: 0.05, flatShading: true });
  const f = (normalView as any).dot(positionViewDirection).clamp(0, 1);
  const edge = attribute('edge', 'vec3') as any;
  m.colorNode = edge.div(edge.x.max(edge.y).max(edge.z).add(0.01)).mul(0.7).add(0.2);
  m.emissiveNode = mix(edge, attribute('core', 'vec3') as any, f.pow(0.7)).mul(power());
  return m;
}
function glassMaterial(): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.1, flatShading: true, transparent: true, depthWrite: false });
  const f = (normalView as any).dot(positionViewDirection).clamp(0, 1);
  const tint = attribute('core', 'vec3') as any;
  m.colorNode = tint;
  m.emissiveNode = tint.mul(0.16);
  m.opacityNode = mix(float(0.75), float(0.12), smoothstep(0.1, 0.75, f)) as any;
  return m;
}
function energyMaterial(): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial();
  const n = (mx_noise_float as any)((positionWorld as any).mul(3.2).add(vec3(0, time.mul(2.2), time.mul(1.1)))).mul(0.5).add(0.5);
  m.colorNode = mix(attribute('core', 'vec3') as any, attribute('edge', 'vec3') as any, smoothstep(0.45, 0.72, n)).mul(mix(float(0.12), float(1), power())) as any;
  return m;
}

function tinted(geometry: THREE.BufferGeometry, core: RGB, edge: RGB): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  g.deleteAttribute('uv');
  const n = g.attributes.position.count;
  const fill = (v: RGB) => new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => v[i % 3]), 3);
  g.setAttribute('core', fill(core));
  g.setAttribute('edge', fill(edge));
  return g;
}

/** Merges everything that moves together and looks the same into one mesh; otherwise a tower costs a dozen draw calls in each of nine passes. */
export function compact(node: THREE.Object3D, moving: Set<THREE.Object3D>): void {
  node.updateMatrixWorld(true);
  const inverse = node.matrixWorld.clone().invert();
  const groups = new Map<string, { material: THREE.Material; shadow: boolean; geometries: THREE.BufferGeometry[] }>();
  const found: THREE.Mesh[] = [];
  const walk = (o: THREE.Object3D): void => {
    if (o !== node && moving.has(o)) { compact(o, moving); return; }
    if ((o as THREE.Mesh).isMesh && o !== node) found.push(o as THREE.Mesh);
    for (const c of [...o.children]) walk(c);
  };
  walk(node);
  if (found.length < 2) return;
  for (const m of found) {
    const material = m.material as THREE.Material;
    const key = `${material.uuid}/${m.castShadow}`;
    const slot = groups.get(key) ?? { material, shadow: m.castShadow, geometries: [] };
    slot.geometries.push((m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(inverse.clone().multiply(m.matrixWorld)));
    groups.set(key, slot);
  }
  for (const m of found) m.removeFromParent();
  for (const { material, shadow, geometries } of groups.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
    mesh.castShadow = mesh.receiveShadow = shadow;
    node.add(mesh);
  }
}
