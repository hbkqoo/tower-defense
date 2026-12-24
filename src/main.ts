import * as THREE from 'three/webgpu';
import { App } from './app';
import { CharacterFactory } from './render/characters';
import { COLORS } from './render/fx';
import { Kit } from './render/kit';
import { QUALITY, chooseQuality, detectGpu, frameTime, stepDown } from './render/quality';
import { Stage } from './render/stage';
import { World } from './render/world';
import { ENEMIES, TOWERS } from './sim/config';

function fatal(text: string): void {
  const box = document.createElement('p');
  box.className = 'fatal';
  box.textContent = text;
  document.body.append(box);
}

async function boot(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const gpu = detectGpu();
  const { name, auto } = chooseQuality(gpu);
  const quality = QUALITY[name];
  const stage = new Stage(quality, params.has('webgl'));
  const [kit] = await Promise.all([Kit.load('./models/props.glb'), stage.init(document.getElementById('stage')!)]);
  const world = new World(kit, quality);
  stage.scene.add(world.group);
  const factory = await CharacterFactory.load(kit);
  const app = new App(stage, world, kit, factory, quality, name, gpu);

  const benchmark = auto && name !== 'low';
  // the pace of this screen (or of a power saver) with nothing to draw: that is not the graphics card's fault
  const idle = benchmark ? await frameTime(() => new Promise((r) => { requestAnimationFrame(r); }), 2, 10, 600) : null;

  let last = performance.now();
  let frames = 0;
  let ready = false;
  let usable = false;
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
  // The graphics driver was restarted: without a picture the game must not go on unseen. Leaving the page saves it.
  const lost = stage.renderer.onDeviceLost.bind(stage.renderer);
  stage.renderer.onDeviceLost = (info) => {
    lost(info);
    void stage.renderer.setAnimationLoop(null);
    app.audio.suspend(true);
    fatal('顯示卡中斷了畫面，遊戲已停住。請重新整理頁面，就能接著玩這一局。');
  };
  Object.assign(window, { __td: { app, stage, world, THREE, ENEMIES, TOWERS, COLORS, frames: () => frames, ready: () => usable, backend: stage.backendName } });
  const nextFrame = () => new Promise<void>((resolve) => { waiting.push(resolve); });
  app.nextFrame = nextFrame;
  await app.boot();
  if (benchmark) {
    // the title shows the whole scene, so it doubles as a benchmark
    const busy = await frameTime(nextFrame, 4, 20, 1500);
    if (idle && busy && busy > Math.max(23, idle * 1.4) && stepDown(gpu, name, busy)) { app.hud.loading('調整畫質…'); location.reload(); return; }
  }
  ready = true;
  await app.ready();
  usable = true;
}

boot().catch((e) => {
  console.error(e);
  fatal(`無法啟動遊戲：${e instanceof Error ? e.message : String(e)}。請更新 Chrome，並確認已開啟「使用圖形加速功能」。`);
});
