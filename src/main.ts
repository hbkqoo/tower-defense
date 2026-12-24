import * as THREE from 'three/webgpu';
import { App } from './app';
import { CharacterFactory } from './render/characters';
import { Kit } from './render/kit';
import { QUALITY, chooseQuality, detectGpu, frameTime, stepDown } from './render/quality';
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
  const gpu = detectGpu();
  const { name, auto } = chooseQuality(gpu);
  const quality = QUALITY[name];
  const stage = new Stage(quality, params.has('webgl'));
  const [kit, stone, earth] = await Promise.all([Kit.load('./models/props.glb'), surface('cobblestone_floor_08'), surface('forest_ground_04'), stage.init(document.getElementById('stage')!)]);
  const world = new World(kit, { stone, earth } as GroundTextures, quality);
  stage.scene.add(world.group);
  const factory = await CharacterFactory.load(kit);
  const app = new App(stage, world, kit, factory, quality, name, gpu);

  const benchmark = auto && name !== 'low';
  // the pace of this screen (or of a power saver) with nothing to draw: that is not the graphics card's fault
  const idle = benchmark ? await frameTime(() => new Promise((r) => { requestAnimationFrame(r); }), 2, 10, 600) : null;

  let last = performance.now();
  let frames = 0;
  let ready = false;
  const uncapped = params.has('nocap');
  const waiting: (() => void)[] = [];
  stage.renderer.setAnimationLoop(() => {
    const now = performance.now();
    // a 240 Hz screen would otherwise keep the graphics card at full load, even on the title and during a pause
    if (ready && !uncapped && now - last < (app.started && !app.paused ? 1000 / 120 - 1.5 : 1000 / 60 - 4)) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    app.frame(dt, now / 1000);
    frames++;
    for (const resolve of waiting.splice(0)) resolve();
  });
  Object.assign(window, { __td: { app, stage, world, THREE, frames: () => frames, backend: stage.backendName } });
  const nextFrame = () => new Promise<void>((resolve) => { waiting.push(resolve); });
  await app.prewarm(nextFrame);
  if (benchmark) {
    // the title shows the whole scene, so it doubles as a benchmark
    const busy = await frameTime(nextFrame, 4, 20, 1500);
    if (idle && busy && busy > Math.max(23, idle * 1.4) && stepDown(gpu, name, busy)) { app.hud.loading('調整畫質…'); location.reload(); return; }
  }
  ready = true;
  app.hud.ready();
}

boot().catch((e) => {
  console.error(e);
  const box = document.createElement('p');
  box.className = 'fatal';
  box.textContent = `無法啟動遊戲：${e instanceof Error ? e.message : String(e)}。請更新 Chrome，並確認已開啟「使用圖形加速功能」。`;
  document.body.append(box);
});
