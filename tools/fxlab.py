"""Film strips of single effects: every row is one effect, every picture a moment of it. The clock is stopped and moved by hand;
the renderer draws the scene only once per browser frame, so the last step waits for a new one.
usage: python tools/fxlab.py <base-url> <out.png> [--dist 24] [--at 0.03,0.1,0.2,0.4,0.8] [--map 1] name=<js with fx, x, z, V, C, app> ..."""
import asyncio
import io
import sys

from PIL import Image, ImageDraw
from playwright.async_api import async_playwright

from shot import ARGS

OPEN = """async ([map, dist]) => { const a = __td.app; if (map > 1) { localStorage.setItem('td.progress', JSON.stringify({ clears: Object.fromEntries([1,2,3,4,5].map((i) => [i + '/normal', { stars: 1, lives: 1, time: 1, kills: 1 }])), endless: {} })); }
  if (map > 1) { a.progress.unlocked = () => true; await a.open(map); }
  a.start(); const style = document.createElement('style'); style.textContent = 'body > :not(#stage) { display: none !important }'; document.head.append(style); a.hud.root.style.display = 'none';
  const p = a.game.level.path.at(a.game.level.path.length * 0.45); window.__at = p; a.camera.set({ x: p.x, z: p.z, dist, pitch: 0.84 }, true);
  __td.stage.renderer.setAnimationLoop(null); window.__clock = performance.now() / 1000;
  window.__step = (n) => { for (let i = 0; i < n; i++) { __clock += 1 / 60; a.frame(1 / 60, __clock); } }; __step(30); }"""
FIRE = """([js]) => { const app = __td.app, { fx } = app, { x, z } = __at, V = (a, b, c) => new __td.THREE.Vector3(a, b, c), C = __td.COLORS; fx.clear(); window.__each = null; new Function('fx', 'x', 'z', 'V', 'C', 'app', js)(fx, x, z, V, C, app); }"""


async def main() -> int:
    args = sys.argv[1:]
    opt = {"--dist": "24", "--at": "0.03,0.1,0.2,0.4,0.8", "--map": "1"}
    for k in list(opt):
        if k in args:
            i = args.index(k)
            opt[k] = args[i + 1]
            del args[i:i + 2]
    base, out, rows = args[0], args[1], [a.split("=", 1) for a in args[2:]]
    times = [float(t) for t in opt["--at"].split(",")]
    bad = 0
    async with async_playwright() as p:
        browser = await p.chromium.launch(channel="chromium", headless=True, args=ARGS)
        page = await browser.new_page(viewport={"width": 640, "height": 480})
        logs: list[str] = []
        page.on("console", lambda m: logs.append(f"{m.type}: {m.text[:900]}") if m.type in ("error", "warning") else None)
        page.on("pageerror", lambda e: logs.append(f"pageerror: {e}"))
        await page.goto(f"{base}/?q=high")
        await page.wait_for_function("window.__td && window.__td.ready()", timeout=60000)
        await page.evaluate(OPEN, [int(opt["--map"]), float(opt["--dist"])])
        sheet = Image.new("RGB", (640 * len(times), 480 * len(rows)))
        pen = ImageDraw.Draw(sheet)
        for r, (name, js) in enumerate(rows):
            await page.evaluate(FIRE, [js])
            frame = 0
            for c, t in enumerate(times):
                n = max(1, round(t * 60) - frame)
                frame += n
                await page.evaluate("async (n) => { const wait = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); for (let i = 0; i < n; i++) { if (i === n - 1) await wait(); if (window.__each) window.__each(i); __step(1); } await wait(); }", n)
                sheet.paste(Image.open(io.BytesIO(await page.screenshot())).convert("RGB"), (640 * c, 480 * r))
                pen.text((640 * c + 8, 480 * r + 6), f"{name} {t}s", fill="white")
        sheet.save(out)
        await browser.close()
        for line in dict.fromkeys(logs):
            print("  ", line)
            bad = 1
    print("saved", out)
    return bad


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
