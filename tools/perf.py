"""Frame times in the heaviest fight: every pad built, all ten towers, the last wave, twice the speed.
One setting after the other, never in parallel: they would share the GPU.
usage: python tools/perf.py <base-url> [query ...]   e.g. q=high "q=medium&map=4" "q=low&webgl"
Headless Chromium has no vsync here, so the numbers show how much headroom the GPU has.
load = seconds until the title can be played; long = frames of more than 50 ms while the fight runs for the first time;
late = materials that were only compiled during the fight, which is what makes a game stutter (WebGPU only)."""
import asyncio
import sys
from urllib.parse import parse_qs

from playwright.async_api import async_playwright

ARGS = ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11", "--force_high_performance_gpu", "--enable-unsafe-webgpu", "--mute-audio", "--disable-frame-rate-limit", "--disable-gpu-vsync"]
COUNT = """window.__late = []; if (window.GPUDevice) for (const name of ['createRenderPipeline', 'createRenderPipelineAsync']) { const make = GPUDevice.prototype[name];
  GPUDevice.prototype[name] = function (d) { __late.push(d.label || 'pipeline'); return make.call(this, d); }; }"""
SETUP = """async (map) => { const a = __td.app; if (map > 1) await a.open(map);
  __late.length = 0; a.start(); const g = a.game; g.gold = 1e6; const kinds = Object.keys(__td.TOWERS);
  g.level.pads.forEach((_, p) => { a.build(p, kinds[p % kinds.length]); const t = g.towerAt(p); const b = 'abc'[(p + Math.floor(p / kinds.length)) % 3]; a.upgrade(t, b); a.upgrade(t, b); });
  a.select(-1); g.wave = 9; a.callWave(); a.speed = 2;
  setInterval(() => { g.lives = 20; if (g.offer) g.take(g.offer[0]); for (const e of g.enemies) { if (!e.tough) { e.tough = true; e.hp *= 20; e.maxHp *= 20; } if (!e.dead && e.hp < e.maxHp * 0.5) e.hp = e.maxHp; } }, 100); }"""
MEASURE = """(ms) => new Promise((done) => { const t = []; let last = performance.now(), most = 0, long = 0; const end = last + ms;
  const tick = () => { const n = performance.now(); t.push(n - last); if (n - last > 50) long++; last = n; most = Math.max(most, __td.app.game.enemies.length); if (n < end) requestAnimationFrame(tick); else { t.sort((a, b) => a - b);
    done({ fps: Math.round(t.length / ms * 1000), median: +t[t.length >> 1].toFixed(1), p99: +t[Math.floor(t.length * 0.99)].toFixed(1), worst: +t[t.length - 1].toFixed(1), long, enemies: most }); } }; requestAnimationFrame(tick); })"""


async def main() -> None:
    base = sys.argv[1].rstrip("/")
    async with async_playwright() as p:
        browser = await p.chromium.launch(channel="chromium", headless=True, args=ARGS)
        for query in sys.argv[2:] or ["q=high", "q=medium", "q=low"]:
            page = await browser.new_page(viewport={"width": 1920, "height": 1080})
            await page.add_init_script(COUNT)
            errors: list[str] = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            clock = asyncio.get_running_loop().time
            t0 = clock()
            await page.goto(f"{base}/?nocap&{query}")
            await page.wait_for_function("window.__td && window.__td.ready()", timeout=90000)
            load = clock() - t0
            await page.wait_for_function("!!__td.app.heroes.rig?.clipOf", timeout=30000)  # the hero stands on the title before anybody can press start
            await page.wait_for_timeout(1000)
            await page.evaluate(SETUP, int(parse_qs(query).get("map", ["1"])[0]))
            first = await page.evaluate(MEASURE, 7000)
            r = await page.evaluate(MEASURE, 5000)
            late = await page.evaluate("__late")
            print(f"{query:<22} {await page.evaluate('__td.backend')}  load {load:.1f} s  first {first['fps']} fps, worst {first['worst']} ms, long {first['long']}, late {len(late)}  |  {r['fps']} fps, median {r['median']} ms, p99 {r['p99']} ms, worst {r['worst']} ms, {r['enemies']} enemies", *errors, *sorted(set(late)), flush=True)
            await page.close()
        await browser.close()


asyncio.run(main())
