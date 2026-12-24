import * as THREE from 'three/webgpu';

/** Instances of one shape whose numbers (four floats each) are written anew in every frame. */
export class Batch {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly data: THREE.InstancedBufferAttribute[];
  private n = 0;

  constructor(shape: THREE.BufferGeometry, material: THREE.Material, private readonly capacity: number, names: string[], renderOrder: number) {
    this.geo.index = shape.index;
    for (const [name, a] of Object.entries(shape.attributes)) this.geo.setAttribute(name, a);
    this.data = names.map((name) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(name, a);
      return a;
    });
    this.geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
  }

  begin(): void { this.n = 0; }
  /** Four numbers for each name, one after the other. */
  add(...v: number[]): void {
    if (this.n >= this.capacity) return;
    this.data.forEach((a, i) => a.setXYZW(this.n, v[i * 4], v[i * 4 + 1], v[i * 4 + 2], v[i * 4 + 3]));
    this.n++;
  }
  end(): void {
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    for (const a of this.data) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; }
  }
}
