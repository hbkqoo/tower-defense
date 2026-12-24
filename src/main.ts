import * as THREE from 'three/webgpu';
import { App } from './app';
import { CharacterFactory } from './render/characters';
import { Kit } from './render/kit';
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
const surface = (n: string) => Promise.all([loadTexture(`${n}_diff_1k.jpg`, true), loadTexture(`${n}_nor_gl_1k.jpg`, false), loadTexture(`${n}_arm_1k.jpg`, false)]);

async function boot(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const name = loadQuality();
  const quality = QUALITY[name];
  const stage = new Stage(quality, params.has('webgl'));
  const [kit, stone, earth] = await Promise.all([Kit.load('./models/props.glb'), surface('cobblestone_floor_08'), surface('forest_ground_04'), stage.init(document.getElementById('stage')!)]);
  const world = new World(kit, { stone, earth } as GroundTextures, quality);
  stage.scene.add(world.group);
  const factory = await CharacterFactory.load(kit);
  const app = new App(stage, world, kit, factory, quality, name);

  let last = performance.now();
  let frames = 0;
  const waiting: (() => void)[] = [];
  stage.renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    app.frame(dt, now / 1000);
    frames++;
    for (const resolve of waiting.splice(0)) resolve();
  });
  Object.assign(window, { __td: { app, stage, world, THREE, frames: () => frames, backend: stage.backendName } });
  await app.prewarm(() => new Promise((resolve) => { waiting.push(resolve); }));
  app.hud.ready();
}

boot().catch((e) => {
  console.error(e);
  const box = document.createElement('p');
  box.className = 'fatal';
  box.textContent = `無法啟動遊戲：${e instanceof Error ? e.message : String(e)}。請更新 Chrome，並確認已開啟「使用圖形加速功能」。`;
  document.body.append(box);
});
