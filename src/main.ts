import * as THREE from 'three/webgpu';
import { Kit } from './render/kit';
import { Particles } from './render/particles';
import { QUALITY, loadQuality } from './render/quality';
import { Stage } from './render/stage';
import { World, type GroundTextures } from './render/world';

async function loadTexture(name: string, srgb: boolean): Promise<THREE.Texture> {
  const t = await new THREE.TextureLoader().loadAsync(`./textures/${name}`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return t;
}
const set = (n: string) => Promise.all([loadTexture(`${n}_diff_1k.jpg`, true), loadTexture(`${n}_nor_gl_1k.jpg`, false), loadTexture(`${n}_arm_1k.jpg`, false)]);

const params = new URLSearchParams(location.search);
const quality = QUALITY[loadQuality()];
const stage = new Stage(quality, params.has('webgl'));
const [kit, stone, earth] = await Promise.all([Kit.load('./models/props.glb'), set('cobblestone_floor_08'), set('forest_ground_04')]);
await stage.init(document.getElementById('stage')!);
const world = new World(kit, { stone, earth } as GroundTextures, quality);
stage.scene.add(world.group);
const glow = new Particles(3000, true);
const smoke = new Particles(600, false);
stage.scene.add(glow.mesh, smoke.mesh);
stage.camera.position.set(0, 37, 34);
stage.camera.lookAt(0, 0, 0.5);

let last = performance.now();
let frames = 0;
stage.renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  world.update(dt, now / 1000, glow, smoke);
  glow.update(dt);
  smoke.update(dt);
  stage.render();
  frames++;
});
Object.assign(window, { __td: { stage, world, THREE, frames: () => frames, backend: stage.backendName } });
