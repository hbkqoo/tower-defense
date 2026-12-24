"""Plays the game in a real (headless) browser with real mouse and keyboard input.
usage: python tools/smoke.py <base-url> <out-dir> [scenario ...]
Scenarios run at the same time; exit code 1 when any check fails."""
import asyncio
import pathlib
import sys
import time

from playwright.async_api import Page, async_playwright

ARGS = ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11", "--force_high_performance_gpu", "--enable-unsafe-webgpu", "--mute-audio",
        "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"]
PLAN = ["1:ballista", "4:frost", "6:catapult", "1^", "9:storm", "4^", "6^", "1^b", "9^", "5:ballista", "6^a", "5^", "4^b", "9^a", "5^a", "10:storm", "10^", "10^b", "13:ballista", "13^", "13^a", "7:catapult", "7^", "7^b"]


class Run:
    def __init__(self, page: Page, name: str, base: str, out: pathlib.Path):
        self.page, self.name, self.base, self.out = page, name, base, out
        self.passed = self.failed = 0
        self.lines: list[str] = []
        self.logs: list[str] = []
        page.on("console", lambda m: self.logs.append(f"{m.type}: {m.text[:300]}") if m.type in ("error", "warning") else None)
        page.on("pageerror", lambda e: self.logs.append(f"pageerror: {e}"))

    def check(self, what: str, ok: bool, detail: object = "") -> None:
        self.passed, self.failed = self.passed + bool(ok), self.failed + (not ok)
        self.lines.append(f"  {'ok  ' if ok else 'FAIL'} {what}" + (f"  [{detail}]" if detail != "" else ""))

    async def ev(self, js: str):
        return await self.page.evaluate(js)

    async def until(self, js: str, timeout: float = 10) -> bool:
        try:
            await self.page.wait_for_function(js, timeout=timeout * 1000)
            return True
        except Exception:
            return False

    async def shot(self, name: str) -> None:
        await self.page.screenshot(path=str(self.out / f"{self.name}_{name}.png"))

    async def open(self, query: str = "") -> None:
        await self.page.goto(f"{self.base}/?{query}")
        self.check("game loads", await self.until("document.querySelector('.go')?.textContent === '點燃聖火'", 60))

    async def start(self) -> None:
        await self.page.click(".go")
        self.check("start button hides the title", await self.until("document.querySelector('.overlay').hidden && !document.querySelector('.hud').hidden", 3))

    async def pad(self, i: int, y: float = 0.4) -> tuple[float, float]:
        return tuple(await self.ev(f"""(() => {{ const a = __td.app, p = [[-17.5,-5.4],[-10.5,-5.4],[0.8,-8.8],[-10.6,-13],[-0.1,-1.5],[-11.2,5],[-5.6,4.6],[-18.8,2.2],[1.4,11],[7.4,-0.9],[11.4,-3],[11.2,-11.6],[19.4,-3.4],[9.6,4]][{i}];
          const v = new __td.THREE.Vector3(p[0], {y}, p[1]).project(__td.stage.camera); return [(v.x+1)/2*innerWidth, (1-v.y)/2*innerHeight]; }})()"""))

    async def click_pad(self, i: int, y: float = 0.4) -> None:
        await self.page.mouse.click(*await self.pad(i, y))
        await self.page.wait_for_timeout(120)


async def basics(r: Run) -> None:
    """Every control, once, the way a player uses it."""
    p = r.page
    await r.open()
    await r.shot("title")
    await r.start()
    await p.wait_for_timeout(2500)  # opening camera move
    gold = "__td.app.game.gold"
    towers = "__td.app.game.towers.length"
    for i in range(14):
        await r.click_pad(i)
        sel = await r.ev("__td.app.selected")
        if sel != i:
            r.check(f"clicking build site {i} selects it", False, sel)
        await p.keyboard.press("Escape")
    r.check("all 14 build sites were clicked", True)
    r.check("Escape closes the build panel", await r.ev("document.querySelector('.panel').hidden"))
    await r.click_pad(1)
    await p.hover(".card.ballista")
    await p.wait_for_timeout(150)
    await r.shot("build_panel")
    before = await r.ev(gold)
    await p.dblclick(".card.ballista")
    await p.wait_for_timeout(200)
    r.check("double click builds one tower and pays once", await r.ev(towers) == 1 and await r.ev(gold) == before - 100, [await r.ev(towers), await r.ev(gold)])
    await r.click_pad(4)
    await p.keyboard.press("3")
    await p.wait_for_timeout(150)
    r.check("hotkey 3 builds a frost tower", await r.ev(f"{towers} === 2 && __td.app.game.towers[1].kind === 'frost'"))
    await r.click_pad(6)
    await p.keyboard.press("4")
    await p.wait_for_timeout(100)
    r.check("cannot build without the gold", await r.ev(towers) == 2, await r.ev(gold))
    r.check("too expensive cards are marked", await r.ev("document.querySelector('.card.storm').getAttribute('aria-disabled')") == "true")
    await p.keyboard.press("Escape")
    await r.ev("__td.app.game.gold = 2000")
    for h in (0.4, 3.2):  # the pedestal and the body of the tower
        await r.click_pad(1, h)
        r.check(f"clicking the tower at height {h} opens it", await r.until("__td.app.selected === 1 && !!document.querySelector('.panel.tower')", 2))
        await p.keyboard.press("Escape")
    await r.click_pad(1)
    await p.click(".up")
    await p.wait_for_timeout(150)
    r.check("upgrade to level 2", await r.ev("__td.app.game.towerAt(1).level") == 2)
    await p.hover(".up[data-up=b]")
    await p.wait_for_timeout(150)
    await r.shot("tower_panel")
    await p.keyboard.press("2")
    await p.wait_for_timeout(150)
    r.check("hotkey 2 picks branch b", await r.ev("__td.app.game.towerAt(1).branch") == "b")
    r.check("no more upgrades at the top level", await r.until("!document.querySelector('.up') && !!document.querySelector('.max')", 2))
    await p.keyboard.press("n")
    r.check("N starts wave 1", await r.until("__td.app.game.wave === 1 && __td.app.game.enemies.length > 0", 6))
    for key, name in ((" ", "space"), ("Escape", "escape")):
        await p.keyboard.press("Escape") if key == "Escape" and await r.ev("__td.app.selected >= 0") else None
        await p.keyboard.press(key)
        await p.wait_for_timeout(100)
        t = await r.ev("__td.app.game.time")
        await p.wait_for_timeout(500)
        r.check(f"{name} pauses", await r.ev("__td.app.paused && !document.querySelector('.overlay').hidden") and t == await r.ev("__td.app.game.time"))
        if name == "space":
            await r.shot("pause")
        await p.keyboard.press(key)
        await p.wait_for_timeout(400)
        r.check(f"{name} resumes (and does not press the focused button too)", await r.ev("!__td.app.paused && document.querySelector('.overlay').hidden") and t < await r.ev("__td.app.game.time"))
    await p.click('[data-a="pause"]')
    await p.wait_for_timeout(100)
    await p.click('[data-a="resume"]')
    r.check("pause and resume by mouse", await r.ev("!__td.app.paused"))
    await p.keyboard.press(" ")
    await p.wait_for_timeout(150)
    await p.keyboard.press(" ")
    await p.wait_for_timeout(150)
    r.check("space after clicking a button toggles once per press", await r.ev("!__td.app.paused"))
    await p.keyboard.press("f")
    r.check("F changes the speed", await r.ev("__td.app.speed") == 2)
    muted = await r.ev("__td.app.audio.muted")
    await p.keyboard.press("m")
    r.check("M toggles the sound", await r.ev("__td.app.audio.muted") != muted)
    await p.keyboard.press("m")
    yaw = await r.ev("__td.stage.camera.position.x")
    await p.mouse.move(800, 450)
    await p.mouse.down(button="right")
    await p.mouse.move(1000, 450, steps=5)
    await p.mouse.up(button="right")
    await p.wait_for_timeout(500)
    r.check("right drag turns the camera", abs(await r.ev("__td.stage.camera.position.x") - yaw) > 3)
    y = await r.ev("__td.stage.camera.position.y")
    await p.mouse.wheel(0, -600)
    await p.wait_for_timeout(500)
    r.check("wheel zooms", await r.ev("__td.stage.camera.position.y") < y - 1)
    await p.keyboard.press("r")
    await p.wait_for_timeout(1500)
    n = await r.ev(towers)
    await r.click_pad(4)
    await p.keyboard.press("x")
    await p.wait_for_timeout(100)
    r.check("X sells the selected tower", await r.ev(towers) == n - 1)


async def details(r: Run) -> None:
    """Situations that went wrong once."""
    p = r.page
    await r.open("q=medium")
    await r.start()
    await p.wait_for_timeout(2500)
    await r.ev("(() => { const g = __td.app.game; g.gold = 100; g.build(1, 'ballista'); g.gold = 80; })()")
    await r.click_pad(1)
    box = await p.locator(".up").bounding_box()
    await p.mouse.move(box["x"] + 60, box["y"] + 20)
    r.check("an upgrade that costs too much is marked", await r.ev("document.querySelector('.up').getAttribute('aria-disabled')") == "true")
    await r.ev("__td.app.game.gold = 2000")
    await p.wait_for_timeout(100)
    await p.mouse.down()
    await r.ev("__td.app.game.towerAt(1).kills++")
    r.check("the panel counts kills", await r.until("document.querySelector('.kills')?.textContent === '1'", 1))
    await p.wait_for_timeout(120)
    await p.mouse.up()
    await p.wait_for_timeout(60)
    r.check("a kill during a click does not swallow the click", await r.ev("__td.app.game.towerAt(1).level") == 2)
    await p.mouse.click(box["x"] + 60, box["y"] + 20)
    r.check("a double click does not buy a branch by accident", await r.ev("__td.app.game.towerAt(1).level") == 2)
    await p.keyboard.press("Escape")

    await r.click_pad(4)
    await p.keyboard.press(" ")
    await p.wait_for_timeout(100)
    for _ in range(6):
        await p.keyboard.press("Tab")
        if await r.ev("!!document.activeElement.closest('.hud')"):
            r.check("the controls behind the pause sheet cannot be reached", False)
            break
    await r.ev("(() => { const a = __td.app; a.build(4, 'frost'); a.upgrade(a.game.towerAt(1), 'a'); a.sell(a.game.towerAt(1)); })()")
    r.check("nothing can be bought or sold during a pause", await r.ev("__td.app.game.towers.length === 1 && __td.app.game.gold === 2000 - 90"), await r.ev("__td.app.game.gold"))
    await r.ev("window.__marker = 1")
    await p.click('[data-q="medium"]')
    await p.wait_for_timeout(700)
    r.check("choosing the current quality keeps the game", await r.ev("window.__marker === 1 && __td.app.game.towers.length === 1"))

    await p.keyboard.press(" ")
    await p.keyboard.down(" ")
    for _ in range(4):
        await p.keyboard.down(" ")  # the key repeats while it is held
    await p.keyboard.up(" ")
    await p.wait_for_timeout(100)
    r.check("holding space pauses once", await r.ev("__td.app.paused"))
    await p.keyboard.press(" ")
    await r.ev("(() => { const h = __td.app.hud; h.toast('OLD 1', ''); h.toast('OLD 2', ''); h.float('+1', 200, 200, 'gold-up'); })()")
    await p.wait_for_timeout(100)
    await p.keyboard.press("Escape") if await r.ev("__td.app.selected >= 0") else None
    await p.keyboard.press("Escape")
    await p.click('[data-a="restart"]')
    r.check("a new game does not show old messages", await r.ev("__td.app.hud.toasts.length === 0 && !document.querySelector('.floaters').childElementCount") and await r.until("document.querySelector('.toast').hidden", 0.5))
    await p.wait_for_timeout(1500)

    overlaps = []
    for w, h in ((1280, 720), (1366, 768), (820, 1180), (1920, 1080)):
        await p.set_viewport_size({"width": w, "height": h})
        await p.wait_for_timeout(200)
        for tower in (False, True):
            if tower:
                await r.ev("(() => { const g = __td.app.game; g.gold = 1e6; for (let i = 0; i < 14; i++) { if (!g.towerAt(i)) g.build(i, 'catapult'); } for (const t of g.towers) g.upgrade(t); __td.app.flush(); })()")
            for i in range(14):
                await r.ev(f"(() => {{ __td.app.select({i}); window.__f = __td.frames(); }})()")
                await r.until("__td.frames() > __f + 1", 3)
                bad = await r.ev("""(() => { const a = document.querySelector('.panel').getBoundingClientRect(), b = document.querySelector('.next').getBoundingClientRect();
                  return a.width === 0 || a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight || (a.right > b.left && a.bottom > b.top); })()""")
                if bad:
                    overlaps.append((w, tower, i))
        await r.ev("(() => { const a = __td.app; for (const t of [...a.game.towers]) a.sell(t); })()")
    r.check("panels stay on screen and off the wave button", not overlaps, overlaps)
    await p.set_viewport_size({"width": 1600, "height": 900})
    await r.ev("(() => { const g = __td.app.game; g.phase = 'playing'; g.finish(false); })()")
    await p.wait_for_timeout(100)
    r.check("the wave button is off once the game is lost", await r.ev("document.querySelector('.call').getAttribute('aria-disabled')") == "true")


async def win(r: Run) -> None:
    """A whole game with the reference plan, at high speed."""
    await r.open()
    await r.start()
    await r.ev("""(() => { const a = __td.app, steps = %s; a.speed = 24; const first = a.game; let i = 0; window.__steps = () => i;
      setInterval(() => { const g = a.game; if (g !== first || g.phase === 'won' || g.phase === 'lost' || i >= steps.length) return;
        const m = /^(\\d+)(?::(\\w+)|\\^(a|b)?)$/.exec(steps[i]), pad = +m[1], n = g.gold;
        if (m[2]) a.build(pad, m[2]); else a.upgrade(g.towerAt(pad), m[3] ?? null);
        if (g.gold !== n) i++; if (g.phase === 'ready' && i > 1) a.callWave(); }, 15); })()""" % PLAN)
    r.check("first wave is cleared", await r.until("__td.app.game.wave >= 2", 20))
    r.check("the boss arrives in wave 10", await r.until("__td.app.game.enemies.some((e) => e.def.kind === 'boss' && e.emerge <= 0)", 90))
    await r.ev("__td.app.speed = 1")
    await r.page.wait_for_timeout(1200)
    await r.shot("boss")
    r.check("boss bar is shown", await r.ev("!document.querySelector('.boss').hidden"))
    await r.ev("__td.app.speed = 20")
    r.check("the game is won", await r.until("__td.app.game.phase === 'won'", 60), await r.ev("[__td.app.game.phase, __td.app.game.lives, Math.round(__td.app.game.time)]"))
    await r.ev("__td.app.speed = 1")
    r.check("victory screen", await r.until("document.querySelector('.overlay.won') && !document.querySelector('.overlay').hidden", 8))
    await r.page.wait_for_timeout(500)
    await r.shot("victory")
    await r.page.click('[data-a="restart"]')
    await r.page.wait_for_timeout(1500)
    r.check("restart gives a clean board", await r.ev("(() => { const a = __td.app, g = a.game; return g.wave === 0 && g.lives === 20 && !g.towers.length && a.enemies.views.size === 0 && document.querySelector('.overlay').hidden && document.querySelector('.boss').hidden; })()"))
    await r.shot("restarted")
    await r.click_pad(1)
    await r.page.keyboard.press("1")
    await r.page.wait_for_timeout(100)
    r.check("can build after a restart", await r.ev("__td.app.game.towers.length") == 1)


async def lose(r: Run) -> None:
    """No towers; the sounds arrive late and one is missing."""
    async def late(route):
        await asyncio.sleep(4)
        if "horn" in route.request.url:
            await route.abort()
        else:
            await route.continue_()
    await r.page.route("**/audio/*.mp3", late)
    await r.open()
    await r.start()
    await r.ev("__td.app.callWave(), __td.app.speed = 4")
    r.check("play goes on while the sounds are still loading", await r.until("__td.app.game.time > 3", 6) and await r.ev("__td.app.audio.buffers.size") == 0)
    r.check("sounds are used once they arrive", await r.until("__td.app.audio.buffers.size === 24 && __td.app.audio.loops.size > 0", 15), await r.ev("__td.app.audio.buffers.size"))
    r.check("an enemy reaching the altar costs lives", await r.until("__td.app.game.lives < 20", 25))
    await r.shot("leak")
    await r.ev("__td.app.speed = 8")
    r.check("the game is lost", await r.until("__td.app.game.phase === 'lost'", 60))
    r.check("nothing marches on or hangs in the air after the defeat", await r.until("[...__td.app.enemies.views.values()].every((v) => v.dying >= 0 || v.rising > 0 && v.enemy.emerge > 0 || v.clip === 'Idle_Combat') && __td.app.fx.shots.size === 0", 2))
    r.check("defeat screen", await r.until("document.querySelector('.overlay.lost') && !document.querySelector('.overlay').hidden", 8))
    await r.page.wait_for_timeout(400)
    await r.shot("defeat")
    t = await r.ev("__td.app.game.time")
    await r.page.keyboard.press(" ")
    await r.page.keyboard.press("n")
    await r.page.wait_for_timeout(300)
    r.check("space on the defeat screen presses the button (new game) or does nothing", await r.ev("__td.app.game.phase") in ("ready", "lost") and not await r.ev("__td.app.paused"), t)
    want = [line for line in r.logs if "horn" in line]
    r.check("the missing sound is reported in the console", len(want) >= 1)
    r.logs = [line for line in r.logs if "horn" not in line and "ERR_FAILED" not in line]


async def webgl(r: Run) -> None:
    """Browsers without WebGPU, lowest quality."""
    await r.open("webgl&q=low")
    r.check("falls back to WebGL2", await r.ev("__td.backend") == "WebGL2")
    await r.start()
    await r.ev("(() => { const a = __td.app; a.game.gold = 9999; ['ballista','catapult','frost','storm'].forEach((k, i) => a.build([1, 4, 6, 9][i], k)); a.game.wave = 7; a.callWave(); a.speed = 2; })()")
    await r.page.wait_for_timeout(9000)
    f = await r.ev("__td.frames()")
    await r.page.wait_for_timeout(1000)
    r.check("keeps drawing", await r.ev("__td.frames()") > f + 10, await r.ev("__td.frames()") - f)
    await r.shot("low")


async def boot(r: Run) -> None:
    """Unusual browsers: no storage, nonsense in the storage, a screen that only draws 30 pictures a second."""
    await r.page.add_init_script("Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } })")
    await r.open("q=low")
    await r.start()
    r.check("starts although the browser blocks storage", await r.until("__td.app.audio.buffers.size === 25", 15))
    slow = "const raf = window.requestAnimationFrame.bind(window); let last = 0; const f = (cb) => raf((t) => { if (t !== last && t - last < 30) f(cb); else { last = t; cb(t); } }); window.requestAnimationFrame = f;"
    for name, script, wanted in (("a 30 Hz screen keeps the quality", slow, "null"), ("nonsense as volume", "localStorage.setItem('td.volume', 'abc')", "null")):
        context = await r.page.context.browser.new_context(viewport={"width": 1280, "height": 720})
        page = await context.new_page()
        await page.add_init_script(script)
        await page.goto(f"{r.base}/")
        await page.wait_for_function("document.querySelector('.go')?.textContent === '點燃聖火'", timeout=60000)
        r.check(name, await page.evaluate("String(localStorage.getItem('td.auto'))") == wanted and await page.evaluate("__td.app.audio.volume") == 0.7, await page.evaluate("localStorage.getItem('td.auto')"))
        await context.close()


SCENARIOS = {"boot": boot, "basics": basics, "details": details, "win": win, "lose": lose, "webgl": webgl}


async def main() -> int:
    base, out = sys.argv[1].rstrip("/"), pathlib.Path(sys.argv[2])
    names = sys.argv[3:] or list(SCENARIOS)
    out.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch(channel="chromium", headless=True, args=ARGS)

        async def one(name: str) -> Run:
            context = await browser.new_context(viewport={"width": 1600, "height": 900})
            r = Run(await context.new_page(), name, base, out)
            t = time.time()
            try:
                await SCENARIOS[name](r)
            except Exception as e:
                r.check(f"scenario finished: {type(e).__name__} {str(e)[:300]}", False)
            r.check("no console errors or warnings", not r.logs, " | ".join(dict.fromkeys(r.logs))[:900])
            r.lines.insert(0, f"{name}: {r.passed} ok, {r.failed} failed, {time.time() - t:.0f}s")
            await context.close()
            return r

        runs = await asyncio.gather(*(one(n) for n in names))
        await browser.close()
    for r in runs:
        print("\n".join(line for line in r.lines if r.failed or not line.startswith("  ok")))
    failed = sum(r.failed for r in runs)
    print("ALL PASS" if not failed else "SOME FAIL", f"({sum(r.passed for r in runs)} checks passed, {failed} failed)")
    return 1 if failed else 0


sys.exit(asyncio.run(main()))
