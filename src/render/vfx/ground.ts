import * as THREE from 'three/webgpu';
import { texture, vec2 } from 'three/tsl';

const AREA = { x: 64, z: 48 };
const W = 256;
const H = 192;
const data = new Uint16Array(W * H);
const relief = new THREE.DataTexture(data, W, H, THREE.RedFormat, THREE.HalfFloatType);
relief.minFilter = relief.magFilter = THREE.LinearFilter;
relief.needsUpdate = true;

/** Tells the flat effects how the ground of the present map goes up and down, so that they do not sink into it. */
export function setGround(height: (x: number, z: number) => number): void {
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) data[j * W + i] = THREE.DataUtils.toHalfFloat(height(((i + 0.5) / W - 0.5) * AREA.x, ((j + 0.5) / H - 0.5) * AREA.z));
  relief.needsUpdate = true;
}
/** Height of the ground at a point of the board; for the vertex shader. */
export const groundAt = (x: any, z: any): any => (texture(relief, (vec2 as any)(x.div(AREA.x).add(0.5), z.div(AREA.z).add(0.5))) as any).level(0).r;
