"""Frame times in the heaviest fight, one quality level after the other (never in parallel: they would share the GPU).
usage: python tools/perf.py <base-url> [query ...]   e.g. q=high q=medium "q=low&webgl"
Headless Chromium has no vsync here, so the numbers show how much headroom the GPU has."""
import asyncio
import sys

from playwright.async_api import async_playwright

ARGS = ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11", "--force_high_performance_gpu", "--enable-unsafe-webgpu", "--mute-audio", "--disable-frame-rate-limit", "--disable-gpu-vsync"]
SETUP = """(() => { const a = __td.app, g = a.game; a.start(); g.gold = 1e6;
  ['ballista','catapult','frost','storm','ballista','storm','catapult','frost','ballista','storm','catapult','frost'].forEach((k, p) => { a.build(p, k); const t = g.towerAt(p); a.upgrade(t, null); a.upgrade(t, p % 2 ? 'a' : 'b'); });
  g.wave = 9; a.callWave(); a.speed = 2; g.enemies.forEach((e) => { e.hp *= 20; });
  setInterval(() => { g.lives = 20; for (const e of g.enemies) if (!e.dead && e.hp < e.maxHp * 0.5) e.hp = e.maxHp; }, 100); })()"""
MEASURE = """() => new Promise((done) => { const t = []; let last = performance.now(), most = 0; const end = last + 5000;
  const tick = () => { const n = performance.now(); t.push(n - last); last = n; most = Math.max(most, __td.app.game.enemies.length); if (n < end) requestAnimationFrame(tick); else { t.sort((a, b) => a - b);
    done({ fps: Math.round(t.length / 5), median: +t[t.length >> 1].toFixed(1), p99: +t[Math.floor(t.length * 0.99)].toFixed(1), worst: +t[t.length - 1].toFixed(1), enemies: most }); } }; requestAnimationFrame(tick); })"""


async def main() -> None:
    base = sys.argv[1].rstrip("/")
    async with async_playwright() as p:
        browser = await p.chromium.launch(channel="chromium", headless=True, args=ARGS)
        for query in sys.argv[2:] or ["q=high", "q=medium", "q=low"]:
            page = await browser.new_page(viewport={"width": 1920, "height": 1080})
            await page.goto(f"{base}/?nocap&{query}")
            await page.wait_for_function("window.__td && window.__td.frames() > 5", timeout=40000)
            await page.evaluate(SETUP)
            await page.wait_for_timeout(9000)
            print(query, await page.evaluate("__td.backend"), await page.evaluate(MEASURE), flush=True)
            await page.close()
        await browser.close()


asyncio.run(main())
