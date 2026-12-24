"""Screenshots of the running game on the discrete GPU, several pages at once.
usage: python tools/shot.py <base-url> <out-dir> name=<query>|<js to run first>|<wait seconds> ...
The printed fps is only meaningful when a single shot is requested."""
import asyncio
import pathlib
import sys
import time

from playwright.async_api import async_playwright

ARGS = ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11", "--force_high_performance_gpu", "--enable-unsafe-webgpu", "--mute-audio",
        "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"]


async def shoot(browser, base: str, out: pathlib.Path, spec: str, solo: bool) -> int:
    name, rest = spec.split("=", 1)
    query, js, wait = (rest.split("|") + ["", "", ""])[:3]
    page = await browser.new_page(viewport={"width": 1600, "height": 900})
    logs: list[str] = []
    page.on("console", lambda m: logs.append(f"{m.type}: {m.text}") if m.type in ("error", "warning") else None)
    crashed = asyncio.Event()
    page.on("pageerror", lambda e: (logs.append(f"pageerror: {e}"), crashed.set()))
    bad = 0
    info = ""
    try:
        await page.goto(f"{base}?{query}" if base.endswith(".html") else f"{base}/?{query}")
        ready = asyncio.ensure_future(page.wait_for_function("window.__td && window.__td.ready()", timeout=60000))
        stop = asyncio.ensure_future(crashed.wait())
        await asyncio.wait({ready, stop}, return_when=asyncio.FIRST_COMPLETED)
        stop.cancel()
        if not ready.done():
            ready.cancel()
            raise RuntimeError("page error before the game was ready")
        ready.result()
        if js:
            info += f" js -> {await page.evaluate(js)}"
        await asyncio.sleep(float(wait or 1.5))
        if solo:
            f0, t0 = await page.evaluate("window.__td.frames()"), time.time()
            await asyncio.sleep(1.5)
            info += " fps %.0f" % ((await page.evaluate("window.__td.frames()") - f0) / (time.time() - t0))
        await page.screenshot(path=str(out / f"{name}.png"))
        info += " " + await page.evaluate("window.__td.backend")
    except Exception as e:  # report and keep going with the other shots
        bad = 1
        info += f" FAILED {str(e)[:300]}"
    print(name + info)
    for line in dict.fromkeys(logs):
        print("   ", line[:600])
        bad = 1
    await page.close()
    return bad


async def main() -> int:
    base, out, specs = sys.argv[1], pathlib.Path(sys.argv[2]), sys.argv[3:]
    out.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch(channel="chromium", headless=True, args=ARGS)
        results = await asyncio.gather(*(shoot(browser, base, out, s, len(specs) == 1) for s in specs))
        await browser.close()
    return max(results)


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
