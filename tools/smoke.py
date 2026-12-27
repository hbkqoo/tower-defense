"""Plays the game in a real (headless) browser with real mouse, keyboard and touch input.
usage: python tools/smoke.py <base-url> <out-dir> [scenario ...]
Scenarios run at the same time, a few at once; exit code 1 when any check fails."""
import asyncio
import json
import pathlib
import re
import sys
import time

from playwright.async_api import Page, async_playwright

from shot import ARGS

ROOT = pathlib.Path(__file__).resolve().parent.parent
SOUNDS = len(list((ROOT / "public/audio").glob("*.mp3")))
AT_ONCE = 2
TOWERS = ["ballista", "musket", "cannon", "axe", "catapult", "frost", "poison", "storm", "arcane", "holy"]
START = '.go[data-a="start"]'
CLEARED = json.dumps({"clears": {f"{i}/normal": {"stars": 2, "lives": 12, "time": 900, "kills": 200} for i in range(1, 6)}, "endless": {}})
# the same teams as in tests/bot.ts; the player puts each tower where it sees most of the road and upgrades early
TEAMS = json.loads(re.sub(r",(\s*[}\]])", r"\1", re.sub(r"(\w+): ([{\[])", r'"\1": \2', (ROOT / "tests/bot.ts").read_text(encoding="utf-8").split("TEAMS: Record<LevelId, Record<string, Member[]>> = ")[1].split(";\n")[0].replace("'", '"'))))
PLAY = """([team, speed]) => { const a = __td.app, g = a.game, L = g.level, S = [], P = [], free = new Set(L.pads.keys());
  const seen = (i, s) => { let n = 0; for (let d = 0; d < L.path.length; d += 0.5) { const p = L.path.at(d), r = Math.hypot(p.x - L.pads[i].x, p.z - L.pads[i].z); if (r <= s.range && r >= (s.minRange ?? 0)) n++; } return n; };
  for (const m of team) { const [kind, branch] = m.split(':'), s = __td.TOWERS[kind].paths[branch][1]; const pad = [...free].sort((x, y) => seen(y, s) - seen(x, s) || x - y)[0]; free.delete(pad); P.push({ pad, kind, branch }); }
  const b = (i) => S.push(() => a.build(P[i].pad, P[i].kind)), u = (i) => S.push(() => a.upgrade(g.towerAt(P[i].pad), P[i].branch));
  b(0); b(1); b(2); u(0); b(3); u(1); u(2); u(0); u(3); b(4); u(2); u(4); u(1); u(3); u(4); for (let i = 5; i < P.length; i++) { b(i); u(i); u(i); }
  let i = 0; a.speed = speed; window.__most = 0;
  setInterval(() => { if (a.game !== g || g.phase === 'won' || g.phase === 'lost') return; __most = Math.max(__most, g.enemies.length);
    while (i < S.length) { const n = g.gold; S[i](); if (g.gold === n) break; i++; } if (g.phase === 'ready' && i) a.callWave();
    if (g.canUse('ice') && g.enemies.filter((e) => e.dist > L.path.length * 0.6).length > 4) g.useSkill('ice');
    if (g.canUse('fire')) { let best = 4, at = null; for (const e of g.enemies) { const n = g.enemies.filter((q) => Math.hypot(q.x - e.x, q.z - e.z) < 3.6).length + (e.def.boss ? 4 : 0); if (n > best) { best = n; at = e; } } if (at) g.useSkill('fire', at.x, at.z); } }, 15); }"""
# takes the rarest find as soon as there is something to choose, unless the scenario wants to do that itself
CHOOSE = "setInterval(() => { const a = window.__td?.app; if (window.__mine || !a?.started || a.paused || !a.game.offer) return; const rank = (id) => ['common', 'rare', 'legend'].findIndex((r) => document.querySelector(`.find.${r}[data-loot=${id}]`)); a.loot([...a.game.offer].sort((x, y) => rank(y) - rank(x))[0]); }, 60);"
STATE = "(() => { const g = __td.app.game; return JSON.stringify([g.level.id, g.difficulty, g.mode, g.wave, g.lives, g.gold, g.kills, g.steps, [...g.loot], g.towers.map((t) => [t.pad, t.kind, t.level, t.branch, t.kills]), g.enemies.map((e) => [e.def.id, e.hp, e.dist])]); })()"


class Run:
    def __init__(self, page: Page, name: str, base: str, out: pathlib.Path):
        self.page, self.name, self.base, self.out = page, name, base, out
        self.passed = self.failed = 0
        self.lines: list[str] = []
        self.logs: list[str] = []
        self.watch(page)

    def watch(self, page: Page) -> None:
        page.on("console", lambda m: self.logs.append(f"{m.type}: {m.text[:300]}") if m.type in ("error", "warning") else None)
        page.on("pageerror", lambda e: self.logs.append(f"pageerror: {e}"))

    def check(self, what: str, ok: bool, detail: object = "") -> None:
        self.passed, self.failed = self.passed + bool(ok), self.failed + (not ok)
        self.lines.append(f"  {'ok  ' if ok else 'FAIL'} {what}" + (f"  [{detail}]" if detail != "" else ""))

    async def ev(self, js: str, arg: object = None):
        return await self.page.evaluate(js, arg)

    async def until(self, js: str, timeout: float = 10) -> bool:
        try:
            await self.page.wait_for_function(js, timeout=timeout * 1000)
            return True
        except Exception:
            return False

    def left(self) -> None:
        """After leaving a page: sounds and heroes that were still loading are reported as broken."""
        self.logs = [line for line in self.logs if "Failed to fetch" not in line and "Couldn't load texture blob:" not in line]

    async def pause(self, ms: int) -> None:
        await self.page.wait_for_timeout(ms)

    async def shot(self, name: str) -> None:
        await self.page.screenshot(path=str(self.out / f"{self.name}_{name}.png"))

    async def open(self, query: str = "", storage: dict[str, str] | None = None) -> None:
        if storage:  # only once: a reload must find what the game has stored itself
            await self.page.add_init_script("if (!sessionStorage.seeded) { sessionStorage.seeded = 1; Object.entries(%s).forEach(([k, v]) => localStorage.setItem(k, v)); }" % json.dumps(storage))
        await self.page.goto(f"{self.base}/?{query}")
        self.check("game loads", await self.until("window.__td?.ready()", 60))

    async def start(self, wait: float = 3) -> None:
        await self.page.click(START)
        self.check("start button hides the title", await self.until("document.querySelector('.overlay').hidden && !document.querySelector('.hud').hidden", wait))
        self.check("the camera comes to rest over the board", await self.until("__td.app.camera.settled", 6))

    async def pad(self, i: int, y: float = 0.4) -> tuple[float, float]:
        return tuple(await self.ev("([i, y]) => { const p = __td.app.game.level.pads[i], v = new __td.THREE.Vector3(p.x, y, p.z).project(__td.stage.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }", [i, y]))

    async def click_pad(self, i: int, y: float = 0.4) -> None:
        await self.page.mouse.click(*await self.pad(i, y))
        await self.pause(120)

    async def every_pad(self) -> None:
        """Clicks all build sites; the camera looks at the whole board."""
        n = await self.ev("__td.app.game.level.pads.length")
        wrong = []
        for i in range(n):
            await self.click_pad(i)
            sel = await self.ev("__td.app.selected")
            if sel != i:
                wrong.append((i, sel))
            await self.page.keyboard.press("Escape")
        self.check(f"clicking each of the {n} build sites selects it", not wrong, wrong)


async def basics(r: Run) -> None:
    """Every control, once, the way a player uses it."""
    p = r.page
    await r.open()
    await r.shot("title")
    r.check("a new player can choose every map", await r.ev("[...document.querySelectorAll('[data-level]')].map((b) => b.getAttribute('aria-disabled')).join()") == "false,false,false,false,false")
    for level in (5, 1):
        await p.click(f"[data-level='{level}']")
        r.check(f"map {level} opens without any victory", await r.until(f"__td.world.level.id === {level} && __td.app.game.level.id === {level} && document.querySelector('.level.on').dataset.level === '{level}' && document.querySelector('[data-a=start]').textContent === '點燃聖火'", 30))
    r.check("endless mode is closed at first", await r.ev("document.querySelector('[data-mode=endless]').getAttribute('aria-disabled')") == "true")
    await r.start()
    await r.pause(2500)  # opening camera move
    gold, towers = "__td.app.game.gold", "__td.app.game.towers.length"
    await r.every_pad()
    r.check("Escape closes the build panel", await r.ev("document.querySelector('.panel').hidden"))
    await r.click_pad(1)
    r.check("eleven towers to choose from, in two rows", await r.until("(() => { const t = [...document.querySelectorAll('.card')].map((c) => Math.round(c.getBoundingClientRect().top)); return t.length === 11 && new Set(t).size === 2; })()", 5))
    await p.hover(".card.musket")
    await r.pause(150)
    r.check("the description belongs to the card under the pointer", "射程 13.5" in await r.ev("document.querySelector('.about').textContent"))
    await r.shot("build_panel")
    before = await r.ev(gold)
    await p.dblclick(".card.ballista")
    await r.pause(200)
    r.check("double click builds one tower and pays once", await r.ev(towers) == 1 and await r.ev(gold) == before - 100, [await r.ev(towers), await r.ev(gold)])
    await r.click_pad(4)
    await p.keyboard.press("2")
    await r.pause(150)
    r.check("hotkey 2 builds a musket tower", await r.ev(f"{towers} === 2 && __td.app.game.towers[1].kind === 'musket'"))
    await r.click_pad(6)
    await p.keyboard.press("8")
    await r.pause(100)
    r.check("cannot build without the gold", await r.ev(towers) == 2, await r.ev(gold))
    r.check("too expensive cards are marked", await r.until("document.querySelector('.card.storm')?.getAttribute('aria-disabled') === 'true'", 3))
    await p.keyboard.press("Escape")
    await r.ev("__td.app.game.gold = 5000")
    for h in (0.4, 3.2):  # the pedestal and the body of the tower
        await r.click_pad(1, h)
        r.check(f"clicking the tower at height {h} opens it", await r.until("__td.app.selected === 1 && !!document.querySelector('.panel.tower')", 2))
        await p.keyboard.press("Escape")
    await r.click_pad(1)
    r.check("level 1 offers three paths", await r.until("[...document.querySelectorAll('.up')].map((b) => b.dataset.up).join() === 'a,b,c'", 2))
    await r.shot("paths_panel")
    await p.hover(".up[data-up=b]")
    await r.pause(150)
    await r.shot("tower_panel")
    await p.keyboard.press("2")
    r.check("hotkey 2 takes the second path to level 2", await r.until("(() => { const t = __td.app.game.towerAt(1); return t.level === 2 && t.branch === 'b'; })()", 2))
    r.check("level 2 offers only the end of that path", await r.until("[...document.querySelectorAll('.up')].map((b) => b.dataset.up).join() === 'b'", 2))
    for mode in ("strong", "mage", "first"):
        await p.click(f"[data-target={mode}]")
        r.check(f"targeting '{mode}' can be chosen", await r.until(f"__td.app.game.towerAt(1).targeting === '{mode}' && document.querySelector('[data-target={mode}]').classList.contains('on')", 3))
    await p.keyboard.press("2")
    await r.pause(150)
    r.check("hotkey 2 does nothing where there is one option", await r.ev("__td.app.game.towerAt(1).level") == 2)
    await r.until("performance.now() - __td.app.hud.panelAt > 400", 3)  # right after an upgrade a click is taken for a double click
    await p.click(".up")
    r.check("the upgrade to level 3 stays on the path", await r.until("(() => { const t = __td.app.game.towerAt(1); return t.level === 3 && t.branch === 'b'; })()", 2))
    r.check("no more upgrades at the top level", await r.until("!document.querySelector('.up') && !!document.querySelector('.max')", 2))
    await p.keyboard.press("Escape")
    for i, kind in enumerate(TOWERS):  # all ten hotkeys, 1 to 0
        if i == 1:
            continue
        pad = [0, 0, 2, 3, 5, 6, 7, 8, 9, 10][i]
        await r.click_pad(pad)
        await p.keyboard.press(str((i + 1) % 10))
        await r.pause(80)
        r.check(f"hotkey {(i + 1) % 10} builds {kind}", await r.ev(f"__td.app.game.towerAt({pad})?.kind === '{kind}'"))
    await p.keyboard.press("n")
    r.check("N starts wave 1", await r.until("__td.app.game.wave === 1 && __td.app.game.enemies.length > 0", 6))
    await p.keyboard.press("g")
    r.check("G aims the sacred fire", await r.until("__td.app.aiming && !document.querySelector('.aim').hidden", 5))
    await p.keyboard.press("Escape")
    r.check("Escape stops aiming without a pause", await r.ev("!__td.app.aiming && !__td.app.paused"))
    await p.click(".skill.fire")
    spot = await r.ev("(() => { const v = __td.app.project(-10, 0, -9); return [v.x, v.y]; })()")
    await p.mouse.move(*spot)
    await r.pause(150)
    await r.shot("aim")
    await p.mouse.click(*spot)
    r.check("a click calls the fire down and starts the cooldown", await r.until("__td.app.game.waits.fire > 45 && !__td.app.aiming && document.querySelector('.skill.fire').getAttribute('aria-disabled') === 'true'", 5))
    for key, name in ((" ", "space"), ("Escape", "escape")):
        await p.keyboard.press("Escape") if key == "Escape" and await r.ev("__td.app.selected >= 0") else None
        await p.keyboard.press(key)
        await r.pause(100)
        t = await r.ev("__td.app.game.time")
        await r.pause(500)
        r.check(f"{name} pauses", await r.ev("__td.app.paused && !document.querySelector('.overlay').hidden") and t == await r.ev("__td.app.game.time"))
        if name == "space":
            await r.shot("pause")
        await p.keyboard.press(key)
        await r.pause(400)
        r.check(f"{name} resumes (and does not press the focused button too)", await r.ev("!__td.app.paused && document.querySelector('.overlay').hidden") and t < await r.ev("__td.app.game.time"))
    await p.click('[data-a="pause"]')
    for channel, value in (("music", 0.2), ("sfx", 0.9)):
        await p.locator(f"[data-channel={channel}]").fill(str(int(value * 100)))
    r.check("music and sound have volumes of their own, and they are kept", await r.ev("__td.app.audio.volume.music === 0.2 && __td.app.audio.volume.sfx === 0.9 && localStorage['td.volume.music'] === '0.2'"))
    await p.click('[data-a="resume"]')
    r.check("pause and resume by mouse", await r.ev("!__td.app.paused"))
    await p.keyboard.press(" ")
    await r.pause(150)
    await p.keyboard.press(" ")
    await r.pause(150)
    r.check("space after clicking a button toggles once per press", await r.ev("!__td.app.paused"))
    await p.keyboard.press("f")
    r.check("F changes the speed", await r.ev("__td.app.speed") == 2)
    muted = await r.ev("__td.app.audio.muted")
    await p.keyboard.press("m")
    r.check("M toggles the sound", await r.ev("__td.app.audio.muted") != muted)
    await p.keyboard.press("m")
    x = await r.ev("__td.stage.camera.position.x")
    await p.mouse.move(800, 450)
    await p.mouse.down(button="right")
    await p.mouse.move(1000, 450, steps=5)
    await p.mouse.up(button="right")
    await r.pause(500)
    r.check("right drag turns the camera", abs(await r.ev("__td.stage.camera.position.x") - x) > 3)
    y = await r.ev("__td.stage.camera.position.y")
    await p.mouse.wheel(0, -600)
    await r.pause(500)
    r.check("wheel zooms", await r.ev("__td.stage.camera.position.y") < y - 1)
    await p.keyboard.press("r")
    await r.pause(1500)
    n = await r.ev(towers)
    await r.click_pad(4)
    await p.keyboard.press("x")
    await r.pause(100)
    r.check("X sells the selected tower", await r.ev(towers) == n - 1)


async def details(r: Run) -> None:
    """Situations that went wrong once."""
    p = r.page
    await r.open("q=medium")
    await r.start()
    await r.pause(2500)
    await r.ev("(() => { const g = __td.app.game; g.gold = 100; g.build(1, 'ballista'); g.gold = 80; })()")
    await r.click_pad(1)
    box = await p.locator(".up").first.bounding_box()
    await p.mouse.move(box["x"] + 60, box["y"] + 20)
    r.check("an upgrade that costs too much is marked", await r.ev("document.querySelector('.up').getAttribute('aria-disabled')") == "true")
    await r.ev("__td.app.game.gold = 2000")
    await r.pause(100)
    await p.mouse.down()
    await r.ev("__td.app.game.towerAt(1).kills++")
    r.check("the panel counts kills", await r.until("document.querySelector('.kills')?.textContent === '1'", 1))
    await r.pause(120)
    await p.mouse.up()
    await r.pause(60)
    r.check("a kill during a click does not swallow the click", await r.ev("__td.app.game.towerAt(1).level") == 2)
    await p.mouse.click(box["x"] + 60, box["y"] + 20)
    r.check("a double click does not buy level 3 by accident", await r.ev("__td.app.game.towerAt(1).level") == 2)
    await p.keyboard.press("Escape")

    await r.click_pad(4)
    await p.keyboard.press(" ")
    await r.pause(100)
    reached = False
    for _ in range(9):
        await p.keyboard.press("Tab")
        reached |= await r.ev("!!document.activeElement.closest('.hud')")
    r.check("the controls behind the pause sheet cannot be reached", not reached)
    await r.ev("(() => { const a = __td.app; a.build(4, 'frost'); a.upgrade(a.game.towerAt(1), 'a'); a.sell(a.game.towerAt(1)); a.game.waits.fire = 0; a.aim('fire'); })()")
    r.check("nothing can be bought, sold or aimed during a pause", await r.ev("__td.app.game.towers.length === 1 && __td.app.game.gold === 2000 - 90 && !__td.app.aiming"), await r.ev("__td.app.game.gold"))
    await r.ev("window.__marker = 1")
    await p.click('[data-q="medium"]')
    await r.pause(700)
    r.check("choosing the current quality does not reload", await r.ev("window.__marker === 1 && __td.app.game.towers.length === 1"))

    await p.keyboard.press(" ")
    await p.keyboard.down(" ")
    for _ in range(4):
        await p.keyboard.down(" ")  # the key repeats while it is held
    await p.keyboard.up(" ")
    await r.pause(100)
    r.check("holding space pauses once", await r.ev("__td.app.paused"))
    await p.keyboard.press(" ")
    await r.ev("(() => { const h = __td.app.hud; h.toast('OLD 1', ''); h.toast('OLD 2', ''); h.float('+1', 200, 200, 'gold-up'); })()")
    await r.pause(100)
    await p.keyboard.press("Escape") if await r.ev("__td.app.selected >= 0") else None
    await p.keyboard.press("Escape")
    await p.click('[data-a="restart"]')
    r.check("restarting needs a second click", await r.ev("__td.app.paused && __td.app.game.towers.length === 1"))
    await p.click('[data-a="restart"]')
    r.check("a new game does not show old messages", await r.ev("__td.app.game.towers.length === 0 && __td.app.hud.toasts.length === 0 && !document.querySelector('.floaters').childElementCount") and await r.until("document.querySelector('.toast').hidden", 0.5))
    # in one go: the first of them is shown, and so leaves the queue, with the next frame
    queue = await r.ev("(() => { const h = __td.app.hud; for (const id of ['minion2', 'rogue1', 'warrior1']) { h.announceEnemy(id); h.toast('A', ''); h.toast('B', ''); } h.announceCombo('burst'); h.toast('C', ''); h.toast('D', ''); return h.toasts.map((t) => t.foe ? 'enemy' : t.combo ? 'combo' : 'other').sort(); })()")
    r.check("what still waits to be told does not count as told", "burst" not in (await r.ev("localStorage['td.combos'] ?? ''")))
    r.check("other news does not push out the introduction of an enemy or a combo", queue == ["combo", "enemy", "enemy", "enemy", "other", "other"], queue)
    await r.pause(1500)

    overlaps = []
    for w, h in ((1280, 720), (1366, 768), (1366, 650), (1280, 560), (820, 1180), (1920, 1080), (667, 375), (360, 640)):
        await p.set_viewport_size({"width": w, "height": h})
        await r.pause(200)
        for tower in (0, 1, 2):  # nothing built, level 1 with its three paths, level 2
            if tower:
                await r.ev("(() => { const g = __td.app.game; g.gold = 1e6; for (let i = 0; i < 14; i++) { if (!g.towerAt(i)) g.build(i, 'poison'); } if (%s) for (const t of g.towers) g.upgrade(t, 'a'); __td.app.flush(); })()" % ('true' if tower == 2 else 'false'))
            for i in range(14):
                await r.ev(f"(() => {{ __td.app.select({i}); window.__f = __td.frames(); }})()")
                await r.until("__td.frames() > __f + 1", 3)
                bad = await r.ev("""([x, y, phone, tower]) => { const a = document.querySelector('.panel').getBoundingClientRect(), hit = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom; };
                  return a.width === 0 || a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight || (tower && x > a.left && x < a.right && y > a.top && y < a.bottom) || !phone && (hit('.next') || hit('.skill')
                    || [...document.querySelectorAll('.up,.sell')].some((b) => { const q = b.getBoundingClientRect(); return !b.contains(document.elementFromPoint(q.x + q.width / 2, q.bottom - 3)); })); }""", [*await r.pad(i, 1), w <= 620 or h <= 480, tower])
                if bad:
                    overlaps.append((w, h, tower, i))
        await r.ev("(() => { const a = __td.app; for (const t of [...a.game.towers]) a.sell(t); })()")
    r.check("panels stay on screen with every button in view, off the tower, the wave button and the skill", not overlaps, overlaps)
    await p.set_viewport_size({"width": 1600, "height": 900})
    await r.ev("(() => { const g = __td.app.game; g.phase = 'playing'; g.finish(false); })()")
    await r.pause(100)
    r.check("the wave button is off once the game is lost", await r.ev("document.querySelector('.call').getAttribute('aria-disabled')") == "true")


async def campaign(r: Run, level: int, team: str = "first") -> None:
    """A whole map with a good team, at high speed."""
    p = r.page
    done = {f"{i}/normal": {"stars": 2, "lives": 12, "time": 900, "kills": 200} for i in range(1, level)}
    await r.open(storage={"td.level": str(level), "td.progress": json.dumps({"clears": done, "endless": {}})})
    r.check(f"map {level} is on the stage", await r.ev("__td.world.level.id") == level)
    await r.shot("title")
    await r.start()
    await r.pause(2500)
    await r.every_pad()
    await r.ev("(async () => { __td.app.speed = 1; })()")
    await r.ev(PLAY, [TEAMS[str(level)][team], 16])
    r.check("first wave is cleared", await r.until("__td.app.game.wave >= 2", 30))
    r.check("wave 7 comes", await r.until("__td.app.game.wave >= 7", 90))
    await r.ev("__td.app.speed = 1")
    await r.pause(9000)
    await r.shot("wave7")
    await r.ev("__td.app.speed = 16")
    r.check("the boss arrives in wave 10", await r.until("__td.app.game.enemies.some((e) => e.def.kind === 'boss' && e.emerge <= 0)", 120))
    await r.ev("__td.app.speed = 1")
    await r.pause(6000)
    await r.shot("boss")
    r.check("the bar of the right boss is shown", await r.ev("!document.querySelector('.boss').hidden && document.querySelector('.boss-name').textContent === __td.app.game.enemies.find((e) => e.def.kind === 'boss')?.def.name"))
    await r.ev("__td.app.speed = 16")
    r.check("the game is won", await r.until("__td.app.game.phase === 'won'", 120), await r.ev("[__td.app.game.phase, 'lives', __td.app.game.lives, 'minutes', +(__td.app.game.time / 60).toFixed(1), 'most enemies', __most]"))
    await r.ev("__td.app.speed = 1")
    # it comes after four seconds of drawn time, which on a busy computer passes more slowly
    r.check("victory screen", await r.until("document.querySelector('.overlay.won') && !document.querySelector('.overlay').hidden", 25), await r.ev("[__td.app.endDelay, __td.app.paused]"))
    await r.pause(500)
    await r.shot("victory")
    best = await r.ev(f"JSON.parse(localStorage['td.progress']).clears['{level}/normal']")
    r.check("the result is kept", bool(best) and best["lives"] == await r.ev("__td.app.game.lives"), best)
    if level > 1:
        return
    await p.click('[data-a="restart"]')
    await r.pause(1500)
    r.check("restart gives a clean board", await r.ev("(() => { const a = __td.app, g = a.game; return g.wave === 0 && g.lives === 20 && !g.towers.length && a.enemies.views.size === 0 && document.querySelector('.overlay').hidden && document.querySelector('.boss').hidden; })()"))
    await r.click_pad(1)
    await p.keyboard.press("1")
    await r.pause(100)
    r.check("can build after a restart", await r.ev("__td.app.game.towers.length") == 1)
    await p.keyboard.press("Escape")
    await p.click('[data-a="title"]')
    await r.until("!!document.querySelector('.levels')", 3)
    r.check("all maps and endless mode are open now", await r.ev("[...document.querySelectorAll('[data-level]')].map((b) => b.getAttribute('aria-disabled')).join() + document.querySelector('[data-mode=endless]').getAttribute('aria-disabled')") == "false,false,false,false,falsefalse")
    r.check("the title shows the stars", await r.ev("document.querySelectorAll('[data-level=\"1\"] .stars .on').length") == best["stars"])
    await r.shot("title_after")


async def resume(r: Run) -> None:
    """A game goes on after a change of quality, after closing the tab and from the title."""
    p = r.page
    await r.open("q=low", {"td.progress": CLEARED, "td.level": "3"})
    await p.click("[data-difficulty=hard]")
    await r.start()
    await p.evaluate("history.replaceState(null, '', '/')")  # else ?q=low would win over the choice below
    await r.ev(PLAY, [TEAMS["3"]["first"], 8])
    await r.until("__td.app.game.wave >= 4 && __td.app.game.enemies.length > 4", 60)
    await p.keyboard.press("Escape")
    await p.keyboard.press("Escape") if not await r.ev("__td.app.paused") else None
    before = await r.ev(STATE)
    # another tab leaves a different game while the page loads
    await p.add_init_script("if (sessionStorage.other) { localStorage.setItem('td.save', sessionStorage.other); sessionStorage.removeItem('other'); }")
    await r.ev("void (sessionStorage.other = JSON.stringify({ ...JSON.parse(localStorage['td.save']), level: 1, seed: 5 }))")
    async with p.expect_navigation():
        await p.click("[data-q=medium]")
    r.check("loads again after the change of quality", await r.until("window.__td?.ready()", 60))
    await r.pause(300)
    r.check("the game is exactly where it was, and paused", await r.ev(STATE) == before and await r.ev("__td.app.paused"), before[:160])
    await r.shot("welcome_back")
    await p.click('[data-a="resume"]')
    await r.pause(2500)
    r.check("and goes on", await r.ev(STATE) != before and await r.ev("__td.app.enemies.views.size > 0"))

    # closing the tab without a warning: the last save is at most a few seconds old
    await r.ev("__td.app.speed = 1")
    context = p.context
    await p.close(run_before_unload=False)
    r.page = p = await context.new_page()
    r.watch(p)
    await p.goto(f"{r.base}/")
    r.check("loads again after the tab was closed", await r.until("window.__td?.ready()", 60))
    r.check("the title offers to go on", "南瓜荒村・困難" in (await r.ev("document.querySelector('.continue')?.textContent") or ""))
    await r.shot("continue")
    await p.click(".continue")
    r.check("the old game is back", await r.until("__td.app.started && __td.app.paused", 20))
    now = json.loads(await r.ev(STATE))
    r.check("same map, difficulty and towers", now[:2] == [3, "hard"] and len(now[8]) == len(json.loads(before)[8]) or len(now[8]) > 3, now[:9])
    await p.click('[data-a="resume"]')
    await r.pause(400)
    await p.keyboard.press("Escape")
    await p.click('[data-a="title"]')
    await r.pause(300)
    r.check("back on the title one can still go on", await r.ev("!!document.querySelector('.continue')"))
    await p.click("[data-level='1']")
    r.check("another map can be chosen", await r.until("__td.world.level.id === 1 && __td.app.game.level.id === 1 && document.querySelector('[data-a=start]').textContent === '點燃聖火'", 30))
    await p.click(".continue")
    r.check("going on brings the right map back", await r.until("__td.app.started && __td.world.level.id === 3 && __td.app.game.level.id === 3", 30))
    await r.ev("(() => { const a = __td.app; a.togglePause(); a.game.finish(false); })()")
    r.check("defeat screen", await r.until("!!document.querySelector('.overlay.lost') && !document.querySelector('.overlay').hidden", 8))
    r.check("a finished game cannot be continued", await r.ev("localStorage['td.save'] === undefined"))

    for what, save in (("nonsense", "{oops"), ("an old version", json.dumps({"rules": 1, "v": 1, "level": 1, "log": [], "steps": 10}))):
        await p.evaluate("(s) => localStorage.setItem('td.save', s)", save)
        await p.reload()
        r.check(f"starts with {what} as a save", await r.until("window.__td?.ready() && !document.querySelector('.continue')", 60))
        r.left()


async def trouble(r: Run) -> None:
    """Going on with a game while maps load slowly, fail to load, or other maps are clicked; damaged and refused storage."""
    p = r.page
    title = "document.querySelector('[data-a=start]')?.textContent === '點燃聖火'"
    note = "document.querySelector('.resume-box')?.textContent"
    delay, broken = 0.0, False

    async def textures(route):
        if broken:
            return await route.abort()
        await asyncio.sleep(delay)
        await route.continue_()

    async def reload() -> None:
        nonlocal delay
        slow, delay = delay, 0
        await p.reload()
        r.check("loads again", await r.until("window.__td?.ready()", 60))
        r.left()
        delay = slow

    await r.open("q=low", {"td.progress": CLEARED, "td.level": "3"})
    await p.route("**/textures/*", textures)
    await p.click("[data-difficulty=hard]")
    await r.start()
    await r.ev(PLAY, [TEAMS["3"]["first"], 8])
    await r.until("__td.app.game.wave >= 2 && __td.app.game.towers.length > 2", 60)
    await r.ev("__td.app.paused || __td.app.togglePause()")
    before = await r.ev(STATE)
    await p.click('[data-a="title"]')
    save = await r.ev("localStorage['td.save']")
    await p.click("[data-level='1']")
    await r.until(title, 30)

    # another map is asked for, and before it has arrived the first one again
    delay = 1.5
    await reload()
    await p.click("[data-level='4']")
    await r.pause(300)
    await p.click("[data-level='1']")
    r.check("back to the present map at once", await r.until(title, 5))
    await r.pause(3500)
    r.check("the map that was called off does not appear later", await r.ev("[__td.world.level.id, __td.app.game.level.id].join()") == "1,1" and await r.ev(title))

    # impatient clicks while the game is brought back
    await p.click(".continue")
    await r.pause(400)
    await r.ev("localStorage['td.save'] = JSON.stringify({ ...JSON.parse(localStorage['td.save']), level: 1, seed: 5 })")  # another tab leaves a different game meanwhile
    for js in ("document.querySelector(\"[data-level='5']\").click()", "void __td.app.open(5)", "__td.app.start()", "void __td.app.resume()", "document.querySelector('.continue')?.click()"):
        await r.ev(js)
    r.check("the saved game comes back", await r.until("__td.app.started && __td.app.paused", 30))
    await r.pause(2500)
    r.check("on its own map, exactly as it was", await r.ev("__td.world.level.id") == 3 and await r.ev(STATE) == before, (await r.ev(STATE))[:120])
    await r.ev("window.dispatchEvent(new Event('pagehide'))")
    r.check("and its save is still the same", await r.ev("localStorage['td.save']") == save)
    await p.click('[data-a="title"]')
    await p.click("[data-level='1']")
    await r.until(title, 30)

    # the map cannot be loaded
    delay = 0
    await reload()
    broken = True
    await p.click(".continue")
    r.check("says that the map could not be loaded", await r.until(f"{note}.includes('還在')", 15), await r.ev(note))
    await p.click("[data-level='4']")
    r.check("another map cannot be loaded either: the present one can still be played", await r.until(f"{note}?.includes('這張地圖載入失敗') && {title}", 15) and await r.ev("document.querySelector('.continue').getAttribute('aria-disabled')") == "false")
    r.check("nothing was started, nothing is lost", not await r.ev("__td.app.started") and await r.ev("localStorage['td.save']") == save and await r.ev("__td.world.level.id") == 1 and await r.ev(title))
    await r.shot("not_loaded")
    broken = False
    await p.click("[data-level='5']")
    await r.until("__td.world.level.id === 5", 20)
    broken = True
    await p.click("[data-level='4']")
    r.check("the same while the present one is still being drawn", await r.until(f"{note}?.includes('這張地圖載入失敗') && {title}", 30) and await r.ev("[__td.world.level.id, __td.app.game.level.id, document.querySelector('.level.on').dataset.level].join()") == "5,5,5")
    await p.click("[data-difficulty=normal]")
    r.check("and the saved game can still be chosen", await r.ev("document.querySelector('.continue').getAttribute('aria-disabled')") == "false")
    broken = False
    await p.click(".continue")
    r.check("the second try succeeds", await r.until("__td.app.started && __td.world.level.id === 3", 30) and await r.ev(STATE) == before)
    r.logs = [line for line in r.logs if "ERR_FAILED" not in line and "下載失敗" not in line]

    # the map chosen last cannot be loaded any more
    await p.click('[data-a="title"]')
    await p.unroute("**/textures/*", textures)
    await p.route("**/textures/large_grey_tiles*", lambda route: route.abort())
    await r.ev("localStorage['td.level'] = '4'")
    await reload()
    r.check("the game opens with the first map", await r.ev("__td.world.level.id") == 1 and await r.ev(title) and await r.ev("!!document.querySelector('.continue')"))
    await p.unroute("**/textures/large_grey_tiles*")
    await p.route("**/textures/*", textures)
    r.logs = [line for line in r.logs if "ERR_FAILED" not in line and "下載失敗" not in line]

    # the results are gone, the save is not
    await p.evaluate("(s) => { __td.app.toTitle(); localStorage.clear(); localStorage.setItem('td.save', s); }", save)
    await reload()
    r.check("no results are shown any more", await r.ev("document.querySelectorAll('.level .mark').length") == 0)
    await p.click(".continue")
    r.check("the save on a locked map still works", await r.until("__td.app.started && __td.world.level.id === 3", 30) and await r.ev(STATE) == before)

    # another tab has finished the game meanwhile
    await p.click('[data-a="title"]')
    await r.ev("localStorage.removeItem('td.save')")
    await p.click(".continue")
    r.check("a save that is gone is not offered again", await r.until("!document.querySelector('.continue') && document.querySelector('.resume-box').textContent.includes('無法讀取')", 5) and not await r.ev("__td.app.started"))
    await p.click("[data-level='1']")
    await r.until(title, 30)

    # another tab has left a different game: the end of this one does not touch it
    await r.start()
    await p.evaluate("(s) => { const a = __td.app; a.build(0, 'ballista'); a.callWave(); localStorage.setItem('td.save', s); a.game.finish(false); }", save)
    await r.until("!!document.querySelector('.overlay.lost') && !document.querySelector('.overlay').hidden", 8)
    r.check("the end of a game leaves the save of another one alone", await r.ev("localStorage['td.save']") == save)

    # the game has been updated meanwhile
    await p.evaluate("(s) => localStorage.setItem('td.save', JSON.stringify({ ...JSON.parse(s), rules: 7 }))", save)
    await reload()
    r.check("says why the game that was left cannot be continued", "遊戲更新過" in await r.ev(note) and not await r.ev("!!document.querySelector('.continue')"))

    # a gap in the save must not keep the game from starting
    for key in ("difficulty", "mode"):
        await p.evaluate("([s, k]) => { const o = JSON.parse(s); delete o[k]; localStorage.setItem('td.save', JSON.stringify(o)); }", [save, key])
        await reload()
        r.check(f"starts with a save without {key}", await r.ev("!document.querySelector('.continue')") and await r.ev(title))

    # the storage is full
    await r.ev("void (Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); })")
    await r.start()
    await r.ev("(() => { const a = __td.app; a.build(0, 'ballista'); a.callWave(); })()")
    await r.pause(1500)
    await p.keyboard.press("Escape")
    r.check("the pause says that nothing can be stored", "不讓遊戲儲存" in await r.ev("document.querySelector('.overlay').textContent"))
    await p.click("[data-q=medium]")
    await r.pause(300)
    r.check("a change of quality, which would end the game, asks first", await r.ev("document.querySelector('[data-q=medium]').textContent") == "結束這一局？")
    await r.shot("full")
    before = await r.ev(STATE)
    await p.click('[data-a="title"]')
    await p.click(".continue")
    r.check("one can still go on from the title", await r.until("__td.app.started && __td.app.paused", 20) and await r.ev(STATE) == before)
    r.check("and is told again that nothing can be stored", "不讓遊戲儲存" in await r.ev("document.querySelector('.overlay').textContent") and await r.ev("document.querySelector('[data-q=medium]').dataset.sure") == "結束這一局？")
    await r.ev("(() => { const a = __td.app; a.togglePause(); a.game.finish(true); })()")
    await r.until("!!document.querySelector('.overlay.won') && !document.querySelector('.overlay').hidden", 12)
    r.check("the result is said to be gone with the tab", "關閉分頁後" in await r.ev("document.querySelector('.overlay').textContent"))
    await p.click('[data-a="next-level"]')
    r.check("the next map opens all the same", await r.until(f"__td.world.level.id === 2 && {title}", 30))


async def endless(r: Run) -> None:
    """Endless mode: beyond wave 10, a defeat, a record."""
    p = r.page
    await r.open("q=low", {"td.progress": CLEARED})
    await p.click("[data-mode=endless]")
    # one figure never arrives: after a while the simple one takes its place
    held = []
    async def never(route):
        held.append(route)
    await p.route("**/models/foes/boss5.glb", never)
    await p.click(START)
    r.check("somebody else can be chosen while everybody is being loaded", await r.ev("(() => { __td.app.start('normal', 'endless'); return __td.app.loading && !__td.app.started; })()"))
    r.check("endless mode begins although one figure never arrives", await r.until("__td.app.started && document.querySelector('.overlay').hidden", 60) and len(held) == 1, len(held))
    await p.unroute("**/models/foes/boss5.glb", never)
    foes = "(() => { const m = __td.app.enemies.models; return ['boss2', 'boss3', 'boss4', 'rogue3', 'wraith3'].filter((i) => !m.has(i)).join(); })()"
    r.check("everybody who comes later is there from the start", await r.ev(foes) == "", await r.ev(foes))
    await r.ev("__td.app.callWave()")
    await r.until("__td.app.game.time > 1")
    r.logs = [line for line in r.logs if "boss5" not in line]
    r.left()
    await p.reload()
    await r.until("window.__td?.ready()", 60)
    await p.click('[data-a="continue"]')
    r.check("an endless game that is taken up again has them too", await r.until("__td.app.started", 60) and await r.ev(foes) == "" and await r.ev("__td.app.enemies.models.has('boss5')"), await r.ev(foes))
    await r.ev("__td.app.togglePause()")
    await r.ev("(() => { const g = __td.app.game; g.gold = 1e6; g.level.pads.forEach((_, i) => { const k = ['storm','catapult','cannon','holy','poison'][i % 5]; __td.app.build(i, k); const t = g.towerAt(i); __td.app.upgrade(t, 'a'); __td.app.upgrade(t, 'a'); }); g.wave = 8; __td.app.callWave(); __td.app.speed = 12; })()")
    r.check("the waves go on after the tenth", await r.until("__td.app.game.wave >= 13", 90), await r.ev("__td.app.game.wave"))
    await r.shot("beyond")
    r.check("the wave box shows no end", await r.ev("document.querySelector('[data-k=wave]').textContent.includes('第')"))
    await r.ev("(() => { const a = __td.app; for (const t of [...a.game.towers]) a.sell(t); a.game.lives = 1; })()")
    r.check("the game ends some time", await r.until("!!document.querySelector('.overlay.lost') && !document.querySelector('.overlay').hidden", 60))
    await r.pause(300)
    await r.shot("end")
    kept = await r.ev("JSON.parse(localStorage['td.progress']).endless['1/normal']")
    r.check("the record is kept", bool(kept) and kept["waves"] == await r.ev("__td.app.game.survived"), kept)
    # given up: by starting again, or by starting something else later
    better = "(() => { const a = __td.app, g = a.game; a.build(0, 'ballista'); for (let i = 0; i < %d; i++) g.cleared.add(i); })()"
    await r.ev("__td.app.restart()")
    await r.ev(better % 40)
    await r.ev("__td.app.restart()")
    r.check("a game that is given up counts too", await r.ev("JSON.parse(localStorage['td.progress']).endless['1/normal'].waves") == 40)


ROAD = "([d, y]) => { const p = __td.app.game.level.path.at(d), v = new __td.THREE.Vector3(p.x, y, p.z).project(__td.stage.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }"
TITLE = "document.querySelector('.panel').hidden ? '' : document.querySelector('.panel header b').textContent"


async def walls(r: Run) -> None:
    """Barricades: put up, upgraded, struck, repaired, torn down, sold, and still there after a reload."""
    p = r.page
    await r.open()
    await r.start()
    await r.pause(2500)
    g, n = "__td.app.game", "__td.app.game.walls.all.length"

    async def road(d: float, y: float = 0.1) -> None:
        await p.mouse.click(*await r.ev(ROAD, [d, y]))
        await r.pause(150)
    await road(24)
    r.check("a click on the road offers a barricade", await r.ev(TITLE) == "路障" and await r.ev("__td.app.walls.ghost.visible"), await r.ev(TITLE))
    await r.shot("place")
    await p.keyboard.press("Escape")
    r.check("Escape closes it", await r.ev("document.querySelector('.panel').hidden && !__td.app.paused") and await r.ev(n) == 0)
    await road(24)
    gold = await r.ev(g + ".gold")
    await p.dblclick("[data-wall]")
    await r.pause(150)
    r.check("a double click builds one and pays once", await r.ev(n) == 1 and await r.ev(g + ".gold") == gold - 15, [await r.ev(n), await r.ev(g + ".gold")])
    await road(27)
    r.check("too close to the first one: it says why", "太近" in await r.ev("document.querySelector('.why').textContent") and await r.ev("document.querySelector('[data-wall]').getAttribute('aria-disabled')") == "true")
    await p.click("[data-wall]", force=True)
    await p.keyboard.press("1")
    r.check("and nothing is built", await r.ev(n) == 1)
    await p.keyboard.press("Escape")
    for d in (32, 40):
        await road(d)
        await p.keyboard.press("1")
        await r.pause(100)
    await road(48)
    r.check("three at most", await r.ev(n) == 3 and "3 個" in await r.ev("document.querySelector('.why').textContent"), await r.ev(n))
    await p.keyboard.press("Escape")
    await road(24, 0.6)
    r.check("a click on a barricade opens its panel with three paths", await r.ev(TITLE) == "木柵欄" and await r.ev("document.querySelectorAll('.panel [data-up]').length") == 3)
    await p.hover(".panel [data-up=c]")
    await r.shot("panel")
    await p.click(".panel [data-up=b]")
    r.check("the upgrade makes it stronger", await r.until("__td.app.game.walls.all[0].stats.hp === 550 && document.querySelector('.panel .life').textContent === '550 / 550'"), await r.ev("document.querySelector('.panel .life').textContent"))
    await r.pause(500)
    await p.keyboard.press("1")
    r.check("key 1 takes it to the third level", await r.until("__td.app.game.walls.all[0].level === 3 && !!document.querySelector('.panel .max')"))
    await p.keyboard.press("Escape")
    await road(32, 0.6)
    gold = await r.ev(g + ".gold")
    await p.keyboard.press("x")
    r.check("X takes one away and gives gold back", await r.until(n + " === 2") and await r.ev(g + ".gold") == gold + 10, await r.ev(g + ".gold") - gold)
    # the first wave has to stop before it
    await r.ev("__td.app.speed = 3; __td.app.callWave()")
    r.check("enemies are held and strike it", await r.until("(() => { const w = __td.app.game.walls.all.find((q) => q.dist < 30); return w && w.held.length && w.hp < w.stats.hp; })()", 40))
    r.check("and those who strike are drawn striking", await r.until("(() => { const g = __td.app.game; return g.enemies.some((e) => g.walls.role(e) === 'strikes'); })()", 10))
    await r.shot("struck")
    await r.ev("__td.app.togglePause()")
    left = await r.ev("JSON.stringify(__td.app.game.walls.all.map((w) => [w.id, w.level, w.branch, Math.round(w.hp * 100)]))")
    await p.reload()
    r.left()
    r.check("game loads again", await r.until("window.__td?.ready()", 60))
    await p.click('[data-a="continue"]')
    r.check("after a reload they stand where they stood, as damaged as they were", await r.until("__td.app.started", 30) and await r.ev("JSON.stringify(__td.app.game.walls.all.map((w) => [w.id, w.level, w.branch, Math.round(w.hp * 100)]))") == left and await r.ev("__td.app.walls.views.size") == 2, left)
    # from here on things are changed by hand, which a saved game would not know about
    await r.ev("__td.app.togglePause(); __td.app.speed = 1; __td.app.game.enemies.length = 0")
    at, last = None, []
    while at != last:  # the camera is still flying in: a click would miss
        last = at
        await r.pause(300)
        at = await r.ev(ROAD, [24, 0.6])
    await road(24, 0.6)
    await r.ev("(() => { const w = __td.app.game.walls.all[0]; w.hp = w.stats.hp / 2; })()")
    r.check("a damaged one can be repaired for gold", await r.until("/修理 [1-9]/.test(document.querySelector('[data-fix]').textContent)"), await r.ev("document.querySelector('[data-fix]').textContent"))
    gold = await r.ev(g + ".gold")
    await p.keyboard.press("z")
    r.check("Z repairs it", await r.until("(() => { const w = __td.app.game.walls.all[0]; return w.hp === w.stats.hp; })()") and await r.ev(g + ".gold") < gold)
    await r.ev("__td.app.speed = 3")
    await r.ev("__td.app.game.walls.all.forEach((w) => { w.hp = Math.min(w.hp, 1); })")
    r.check("one that is torn down is gone, and its panel as well", await r.until("__td.app.game.walls.all.length < 2 && document.querySelector('.panel').hidden", 30))
    await r.shot("down")
    await r.ev("(() => { const a = __td.app, g = a.game; a.toTitle(); })()")
    r.check("nothing of them is left on the title", await r.ev("__td.app.walls.views.size === 0 && !__td.app.walls.ghost.visible"))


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
    await r.ev("Object.assign(__td.app.game.hero, { state: 'down', t: 1e6 }), __td.app.callWave(), __td.app.speed = 4")  # nobody stops them
    r.check("play goes on while the sounds are still loading", await r.until("__td.app.game.time > 3", 6) and await r.ev("__td.app.audio.buffers.size") == 0)
    r.check("sounds are used once they arrive", await r.until(f"__td.app.audio.buffers.size === {SOUNDS - 1} && __td.app.audio.loops.size > 0", 15), await r.ev("__td.app.audio.buffers.size"))
    r.check("an enemy reaching the altar costs lives", await r.until("__td.app.game.lives < 20", 25))
    await r.shot("leak")
    await r.ev("__td.app.speed = 8")
    r.check("the game is lost", await r.until("__td.app.game.phase === 'lost'", 60))
    r.check("nothing marches on or hangs in the air after the defeat", await r.until("[...__td.app.enemies.views.values()].every((v) => v.dying >= 0 || v.rising > 0 && v.enemy.emerge > 0 || v.clip === 'Idle_Combat') && __td.app.shots.flights.size === 0", 2))
    r.check("defeat screen", await r.until("document.querySelector('.overlay.lost') && !document.querySelector('.overlay').hidden", 8))
    await r.pause(400)
    await r.shot("defeat")
    await r.page.keyboard.press(" ")
    r.check("space on the defeat screen presses the button: a new game", await r.until("__td.app.game.phase === 'ready' && __td.app.game.lives === 20 && !__td.app.paused", 3))
    await r.page.keyboard.press("n")
    r.check("which begins with N", await r.until("__td.app.game.wave === 1", 2))
    r.check("the missing sound is reported in the console", any("horn" in line for line in r.logs))
    r.logs = [line for line in r.logs if "horn" not in line and "ERR_FAILED" not in line]


async def webgl(r: Run) -> None:
    """Browsers without WebGPU, lowest quality, all ten towers, another map afterwards."""
    await r.open("webgl&q=low", {"td.progress": CLEARED})
    r.check("falls back to WebGL2", await r.ev("__td.backend") == "WebGL2")
    await r.start()
    await r.ev("(kinds) => { const a = __td.app; a.game.gold = 9999; kinds.forEach((k, i) => a.build(i, k)); a.game.wave = 7; a.callWave(); a.speed = 2; }", TOWERS)
    await r.pause(9000)
    f = await r.ev("__td.frames()")
    await r.pause(1000)
    r.check("keeps drawing", await r.ev("__td.frames()") > f + 10, await r.ev("__td.frames()") - f)
    await r.shot("low")
    await r.page.keyboard.press("Escape")
    await r.page.click('[data-a="title"]')
    await r.page.click("[data-level='5']")
    r.check("the next map loads", await r.until("__td.world.level.id === 5 && __td.app.game.level.id === 5 && document.querySelector('[data-a=start]').textContent === '點燃聖火'", 60))
    await r.pause(500)
    await r.shot("map5")
    await r.start()
    await r.ev("__td.app.callWave()")
    await r.until("__td.app.game.time > 1", 10)
    await r.page.keyboard.press("g")
    r.logs = [line for line in r.logs if "Lost" not in line]
    before = list(r.logs)
    await r.ev("document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()")
    r.check("says that the graphics card has gone", await r.until("document.querySelector('.fatal')?.textContent.includes('重新整理')", 5))
    steps = await r.ev("__td.app.game.steps")
    await r.pause(700)
    await r.page.mouse.click(700, 450)
    await r.page.keyboard.press("n")
    r.check("and does not go on without a picture, whatever one presses", await r.ev("__td.app.game.steps") == steps and await r.ev("__td.app.game.waits.fire") == 0 and not await r.ev("__td.app.aiming"))
    await r.shot("lost_card")
    r.logs = before  # the browser reports the loss as well
    await r.page.reload()
    r.check("after reloading the game can be continued", await r.until("window.__td?.ready() && !!document.querySelector('.continue')", 60))
    r.left()
    r.logs = [line for line in r.logs if "ontext" not in line]


async def boot(r: Run) -> None:
    """Unusual browsers: no storage, nonsense in the storage, a screen that only draws 30 pictures a second."""
    await r.page.add_init_script("Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } })")
    await r.open("q=low")
    await r.start()
    r.check("starts although the browser blocks storage", await r.until(f"__td.app.audio.buffers.size === {SOUNDS}", 15), await r.ev("__td.app.audio.buffers.size"))
    await r.page.keyboard.press("Escape")
    async with r.page.expect_navigation():
        await r.page.click("[data-q=medium]")
    r.check("the quality can be changed without storage", await r.until("window.__td?.ready() && __td.app.hud.info.quality === 'medium'", 60))
    slow = "const raf = window.requestAnimationFrame.bind(window); let last = 0; const f = (cb) => raf((t) => { if (t !== last && t - last < 30) f(cb); else { last = t; cb(t); } }); window.requestAnimationFrame = f;"
    junk = "localStorage.setItem('td.volume', 'abc'); localStorage.setItem('td.progress', '[1,2'); localStorage.setItem('td.level', '77'); localStorage.setItem('td.difficulty', 'x');"
    for name, script in (("a 30 Hz screen keeps the quality", slow), ("nonsense in the storage does no harm", junk)):
        context = await r.page.context.browser.new_context(viewport={"width": 1280, "height": 720})
        page = await context.new_page()
        r.watch(page)
        await page.add_init_script(script)
        await page.goto(f"{r.base}/")
        await page.wait_for_function("window.__td?.ready()", timeout=60000)
        state = await page.evaluate("[localStorage.getItem('td.auto'), __td.app.audio.volume.music, __td.world.level.id].join('|')")
        r.check(name, state == "|0.7|1", state)
        await context.close()


async def edges(r: Run) -> None:
    """Moments that only come together now and then: few frames at 3x speed, a pause while something dies, the end while a shot is in the air, a mouse after a finger."""
    p = r.page
    await r.open("q=low")
    await r.start()
    sound = "__td.app.audio.ctx.state"
    await r.ev("__td.app.game.gold = 9999, ['ballista', 'cannon', 'catapult', 'storm', 'holy'].forEach((k, i) => __td.app.build(i, k)), __td.app.callWave(), __td.app.speed = 3")
    await r.until("__td.app.game.kills > 2", 30)
    worst = await r.ev("""() => { const a = __td.app, g = a.game; let worst = 0; g.callWave(); a.speed = 3; g.lives = 9999;
      for (let i = 0; i < 160; i++) { a.frame(0.1, performance.now() / 1000 + i * 0.1); for (const e of g.enemies) e.hp = Math.max(e.hp, e.maxHp * 0.6); for (const v of a.enemies.views.values()) worst = Math.max(worst, Math.abs(v.reelX), Math.abs(v.reelZ)); } return worst; }""")
    r.check("ten pictures a second at 3x speed: a blow does not make anyone spin", 0.02 < worst < 0.75, round(worst, 2))

    # a pause while lightning is killing someone; the introductions wait until it is over
    await r.until("[...__td.app.enemies.views.values()].some((v) => v.dying < 0 && !v.lord)", 20)
    await r.ev("(() => { const v = [...__td.app.enemies.views.values()].find((q) => q.dying < 0 && !q.lord); v.fate = 'shock'; v.dying = 0.05; window.__v = v; const h = __td.app.hud; h.toasts.length = 0; h.toastTimer = 0; h.toast('甲', '一'); h.toast('乙', '二'); __td.app.togglePause(); })()")
    r.check("pause", await r.ev("__td.app.paused"))
    still = await r.ev("async () => { const seen = new Set(); for (let i = 0; i < 40; i++) { await new Promise((f) => setTimeout(f, 20)); seen.add(__v.rig.fx.x + '/' + __v.dying); } return seen.size; }")
    r.check("who is dying stands still during a pause", still == 1, still)
    await r.pause(4000)
    r.check("messages wait during a pause", await r.ev("__td.app.hud.toasts.length") >= 1, await r.ev("document.querySelector('.toast').textContent"))
    await p.keyboard.press(" ")
    r.check("and come afterwards", await r.until("document.querySelector('.toast').textContent.includes('乙')", 8))

    # an enemy that has got through dissolves at the fire
    await r.ev("__td.app.speed = 1, __td.app.callWave()")
    await r.until("[...__td.app.enemies.views.values()].some((v) => v.dying < 0 && !v.lord)", 20)
    moved = await r.ev("""() => { const a = __td.app, g = a.game, v = [...a.enemies.views.values()].find((q) => q.dying < 0 && !q.lord); if (!v) return 'nobody there';
      const { x, z } = v; a.enemies.die(v.enemy, true); const at = v.rig.model.parent.position; let far = 0; for (let i = 0; i < 12; i++) { a.enemies.update(0.02, 0, g, a.fx.glow, a.fx.smoke); far = Math.max(far, Math.hypot(at.x - x, at.z - z)); } return far; }""")
    r.check("who gets through to the fire does not jump back", isinstance(moved, (int, float)) and moved < 0.2, moved)

    # the circle below a paralysed tower lasts as long as the paralysis, also when the speed changes meanwhile
    circles = "__td.app.fx.marks.list.filter((m) => m.left).length"
    await r.ev("(() => { const a = __td.app, t = a.game.towers[0]; t.disabledT = 5; a.speed = 3; a.handle({ type: 'roar', enemy: { def: __td.ENEMIES.boss1, x: 0, z: 0 }, towers: [t] }); })()")
    await r.pause(400)
    await r.ev("__td.app.speed = 1")
    r.check("a circle lies below a paralysed tower", await r.until("__td.app.game.towers[0].disabledT < 0.6", 8) and await r.ev(circles) == 1 and await r.ev("__td.app.game.towers[0].disabledT") > 0)
    r.check("and vanishes when it wakes up", await r.until("__td.app.game.towers[0].disabledT <= 0", 3) and await r.until(circles + " === 0", 0.5))

    # the name of a boss belongs to that game
    await r.ev("__td.app.hud.herald(__td.ENEMIES.boss1)")
    r.check("the boss is announced", await r.ev("!document.querySelector('.herald').hidden"))
    await r.pause(900)
    await p.keyboard.press(" ")
    await r.pause(3500)
    await p.keyboard.press(" ")
    r.check("his name waits during a pause as well", await r.ev("+getComputedStyle(document.querySelector('.herald')).opacity") > 0.9)
    await p.keyboard.press("Escape")
    await p.click('[data-a="restart"]')
    if not await r.until("__td.app.game.wave === 0", 1):
        await p.click('[data-a="restart"]')
    r.check("a new game does not show him any more", await r.until("__td.app.game.wave === 0 && document.querySelector('.herald').hidden", 3))
    r.check("no menu of the browser above the interface", await r.ev("(() => { const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true }); document.querySelector('.next').dispatchEvent(e); return e.defaultPrevented; })()"))

    # the end comes while shots are in the air
    await r.ev("__td.app.game.gold = 9999, [0, 1, 2, 3, 4, 5].forEach((i) => __td.app.build(i, 'catapult')), __td.app.callWave(), __td.app.speed = 1")
    r.check("shots in the air", await r.until("(() => { const a = __td.app; if (a.shots.flights.size < 1 || !a.game.projectiles.some((q) => q.duration - q.t > 0.25)) return false; const e = a.game.enemies.find((q) => !q.dead); a.game.lives = 1; e.emerge = 0; e.dist = a.game.level.path.length + 1; return true; })()", 40))
    r.check("the game is lost", await r.until("__td.app.game.phase === 'lost'", 3))
    await r.pause(150)
    r.check("nothing hangs in the air", await r.ev("__td.app.shots.flights.size") == 0)
    await r.until("!document.querySelector('.overlay').hidden", 6)
    await r.pause(300)
    await p.keyboard.press(" ")
    r.check("the space bar presses the button below the result", await r.until("__td.app.game.phase === 'ready' && document.querySelector('.overlay').hidden", 3))

    # sound on the title
    await p.keyboard.press("Escape")
    await p.click('[data-a="title"]')
    r.check("the music goes on behind the title", await r.until(f"{sound} === 'running'", 3))
    await p.keyboard.press("m")
    r.check("M silences the title", await r.ev("__td.app.audio.muted"))
    await p.click('.corner[data-a="mute"]')
    r.check("so does its button", not await r.ev("__td.app.audio.muted"))
    await r.shot("title")
    hide = "(on) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => on }); document.dispatchEvent(new Event('visibilitychange')); }"
    await r.ev(hide, True)
    r.check("silence while another tab is open", await r.until(f"{sound} === 'suspended'", 3))
    await r.ev(hide, False)
    r.check("and sound again afterwards", await r.until(f"{sound} === 'running'", 3))

    # a computer with a touch screen and a mouse, and with animations switched off in Windows
    context = await p.context.browser.new_context(viewport={"width": 1280, "height": 800}, has_touch=True, reduced_motion="reduce")
    r.page = p = await context.new_page()
    r.watch(p)
    await p.goto(f"{r.base}/?q=low")
    r.check("game loads", await r.until("window.__td?.ready()", 60))
    await p.click(START)
    await r.pause(2500)
    cdp = await context.new_cdp_session(p)

    async def fingers(kind: str, *at: tuple[float, float]) -> None:
        await cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [{"x": x, "y": y, "id": i} for i, (x, y) in enumerate(at)]})

    await fingers("touchStart", (600, 420))
    for i in range(1, 7):
        await fingers("touchMove", (600 + i * 12, 420))
    await fingers("touchEnd")
    await r.pause(600)
    r.check("a finger has turned the view", await r.ev("__td.app.camera.gesture"))
    await r.click_pad(4)
    r.check("the mouse still selects afterwards", await r.ev("__td.app.selected") == 4)
    await r.ev("__td.app.select(-1), __td.app.callWave()")
    await p.click(".skill.fire")
    await fingers("touchStart", (600, 420))
    await fingers("touchStart", (600, 420), (700, 420))
    for i in range(1, 7):
        await fingers("touchMove", (600 - i * 8, 420), (700 + i * 8, 420))
    await fingers("touchEnd", (748, 420))
    await fingers("touchEnd")
    await r.pause(300)
    r.check("two fingers while aiming only zoom", await r.ev("__td.app.aiming && __td.app.game.waits.fire === 0"))
    await p.touchscreen.tap(*await r.pad(4))
    r.check("a tap then calls the fire down", await r.until("__td.app.game.waits.fire > 40", 2))
    await r.pause(400)
    r.check("and opens nothing", await r.ev("__td.app.selected") == -1)
    await r.ev("__td.app.hud.herald(__td.ENEMIES.boss1), __td.app.hud.float('+7', 400, 300, '')")
    await r.pause(300)
    r.check("without animations the boss is still announced", await r.ev("+getComputedStyle(document.querySelector('.herald')).opacity") > 0.9)
    r.check("and the numbers can be read", await r.ev("+getComputedStyle(document.querySelector('.floaters span')).opacity") > 0.5)
    await r.shot("calm")
    await context.close()


async def touch(r: Run) -> None:
    """A phone held upright, and one held sideways."""
    for name, w, h in (("upright", 390, 844), ("sideways", 844, 390)):
        context = await r.page.context.browser.new_context(viewport={"width": w, "height": h}, has_touch=True, is_mobile=True, device_scale_factor=2)
        r.page = p = await context.new_page()
        r.watch(p)
        await p.goto(f"{r.base}/?q=low")
        r.check(f"{name}: game loads", await r.until("window.__td?.ready()", 60))
        await p.tap(START)
        await r.pause(2500)
        await p.touchscreen.tap(*await r.pad(4))
        await r.pause(200)
        await p.tap("[data-build=musket]")
        await r.pause(150)
        r.check(f"{name}: the first tap only shows the tower", await r.ev("__td.app.game.towers.length === 0 && document.querySelector('.about').textContent.includes('射程')"))
        await r.shot(f"{name}_build")
        await p.tap("[data-build=musket]")
        r.check(f"{name}: the second tap builds it", await r.until("__td.app.game.towers.length === 1", 2))
        await r.pause(400)
        await p.touchscreen.tap(*await r.pad(4))
        r.check(f"{name}: a tap on the tower opens it", await r.until("!!document.querySelector('.panel.tower')", 2))
        await r.shot(f"{name}_tower")
        inside = await r.ev("(() => { const b = document.querySelector('.panel').getBoundingClientRect(); return b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight; })()")
        r.check(f"{name}: the panel fits the screen", inside)
        seen = await r.ev("(() => { const c = document.querySelector('.panel').getBoundingClientRect(); return [...document.querySelectorAll('.up')].filter((b) => { const q = b.getBoundingClientRect(); return q.top >= c.top && q.bottom <= c.bottom; }).length; })()")
        r.check(f"{name}: all three paths are seen at once", seen == 3, seen)
        await p.tap('[data-a="close"]')
        hidden = []
        for i in range(await r.ev("__td.app.game.level.pads.length")) if w > h else []:
            await r.ev("(i) => __td.app.select(i)", i)
            await r.pause(120)
            x, y = await r.pad(i)
            if await r.ev("([x, y]) => { const b = document.querySelector('.panel').getBoundingClientRect(); return x > b.left - 8 && x < b.right + 8 && y > b.top && y < b.bottom; }", [x, y]):
                hidden.append(i)
        r.check(f"{name}: the panel leaves the chosen place visible", not hidden, hidden)
        await r.ev("__td.app.select(-1)")
        await r.pause(100)
        r.check(f"{name}: one sees who comes next", await r.ev("[...document.querySelectorAll('.next .foe')].some((f) => f.getBoundingClientRect().width > 30)"))
        await p.tap(".next .foe")
        r.check(f"{name}: a tap tells what it is", await r.until("!document.querySelector('.toast').hidden && document.querySelector('.toast').textContent.includes(__td.ENEMIES.minion1.name)", 2))
        small = await r.ev("[...document.querySelectorAll('.tools button, .call, .skill')].filter((b) => { const q = b.getBoundingClientRect(); return q.width < 44 || q.height < 44; }).length")
        r.check(f"{name}: the buttons are large enough for a finger", small == 0, small)
        await r.shot(f"{name}_next")
        # the last wave: no box says who comes next, but there is the most to tell
        await r.ev("(() => { const a = __td.app, g = a.game; window.__wave = g.wave; g.wave = 10; a.hud.toasts.length = 0; a.hud.toastTimer = 0; a.hud.toast('戰吼', '6 座塔被癱瘓 5 秒'); })()")
        await r.pause(500)  # the message moves down once the box is gone
        over = "(() => { const a = document.querySelector('.toast').getBoundingClientRect(), b = document.querySelector('.skills').getBoundingClientRect(); return document.querySelector('.next').hidden && a.width > 0 && !(a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom); })()"
        r.check(f"{name}: messages and the skill button do not cover each other in the last wave", await r.until(over, 5))
        await r.ev("__td.app.game.wave = __wave")
        cdp = await context.new_cdp_session(p)

        async def fingers(kind: str, *at: tuple[float, float]) -> None:
            await cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [{"x": x, "y": y, "id": i} for i, (x, y) in enumerate(at)]})

        cx, cy = w / 2, h * 0.55
        x = await r.ev("__td.stage.camera.position.x")
        await fingers("touchStart", (cx, cy))
        for i in range(1, 7):
            await fingers("touchMove", (cx + i * 14, cy))
        await fingers("touchEnd")
        await r.pause(500)
        r.check(f"{name}: one finger turns the camera", abs(await r.ev("__td.stage.camera.position.x") - x) > 2)
        y = await r.ev("__td.stage.camera.position.y")
        await fingers("touchStart", (cx - 30, cy), (cx + 30, cy))
        for i in range(1, 7):
            await fingers("touchMove", (cx - 30 - i * 10, cy), (cx + 30 + i * 10, cy))
        await fingers("touchEnd")
        await r.pause(500)
        r.check(f"{name}: two fingers zoom", await r.ev("__td.stage.camera.position.y") < y - 1)
        r.check(f"{name}: turning and zooming select nothing", await r.ev("__td.app.selected") == -1)
        await r.ev("__td.app.callWave()")
        await p.tap(".skill.fire")
        await fingers("touchStart", (cx, cy))
        await fingers("touchMove", (cx - 20, cy - 20))
        r.check(f"{name}: nothing burns while the finger is down", await r.ev("__td.app.game.waits.fire") == 0 and await r.ev("__td.app.aiming"))
        await fingers("touchEnd")
        r.check(f"{name}: lifting the finger calls the fire down", await r.until("__td.app.game.waits.fire > 40", 2))
        await context.close()


async def combos(r: Run) -> None:
    """Towers that work together: every combo comes up in a real battle, with its word, its news and its line in the panel."""
    p = r.page
    ids = ["shatter", "burst", "conduct", "weakpoint", "scatter", "radiance"]
    # endless, or a battle in which one of them is late is over before it comes
    await r.open("q=medium", storage={"td.progress": CLEARED})
    await p.click("[data-mode=endless]")
    await r.start(40)  # everybody there is gets loaded first
    await r.ev("""(() => { const a = __td.app, g = a.game; g.gold = 1e6; window.__words = {}; window.__most = 0;
      new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (['shatter', 'burst', 'conduct', 'weakpoint', 'scatter', 'radiance'].includes(n.classList[1])) __words[n.classList[1]] ??= n.textContent; __most = Math.max(__most, document.querySelectorAll('.floaters .combo').length); }).observe(document.querySelector('.floaters'), { childList: true });
      const mid = g.level.path.at(g.level.path.length * 0.45), near = [...g.level.pads.keys()].sort((i, j) => Math.hypot(g.level.pads[i].x - mid.x, g.level.pads[i].z - mid.z) - Math.hypot(g.level.pads[j].x - mid.x, g.level.pads[j].z - mid.z));
      window.__near = near; for (const [i, [kind, branch]] of [['frost', 'b'], ['cannon'], ['poison'], ['catapult'], ['storm'], ['axe'], ['musket'], ['holy'], ['catapult', 'b'], ['frost', 'b']].entries()) { const t = g.build(near[i], kind); if (branch) { g.upgrade(t, branch); g.upgrade(t, branch); } }
      a.flush(); a.callWave(); a.game.callWave(); })()""")
    await p.keyboard.press("f")
    # finds make the towers stronger with every wave: tougher enemies, or lightning never gets to jump through a whole crowd
    seen = await r.until("(() => { const g = __td.app.game; g.lives = 999; for (const e of g.enemies) if (!e.tough) { e.tough = true; e.hp *= 2.5; e.maxHp *= 2.5; } if (g.canCallWave) g.callWave(); return Object.keys(__words).length === 6; })()", 100)
    r.check("all six combos come up in a battle", seen, await r.ev("__words"))
    await r.shot("battle")
    r.check("the first time, a message explains the combo", await r.until("document.querySelector('.toast').textContent.includes('連攜：')", 30))
    r.check("only a few words at a time", await r.ev("__most") <= 12, await r.ev("__most"))
    r.check("a combo counts as explained once its message has been on the screen, not before", await r.ev("(() => { const told = (localStorage['td.combos'] ?? '').split(',').filter(Boolean), waiting = __td.app.hud.toasts.flatMap((t) => t.combo ?? []); return told.length > 0 && !told.some((id) => waiting.includes(id)) && new Set([...told, ...waiting]).size === 6 && told.length + waiting.length === 6; })()"), await r.ev("[localStorage['td.combos'], __td.app.hud.toasts.map((t) => t.combo)]"))
    await r.until("(() => { __td.app.game.lives = 999; return localStorage['td.combos'].split(',').length === 6; })()", 60)
    r.check("the browser remembers which ones have been explained", sorted((await r.ev("localStorage['td.combos']") or "").split(",")) == sorted(ids))
    lines = {}
    for i, kind in enumerate(["frost", "cannon", "poison", "catapult", "storm", "axe", "musket", "holy"]):
        await r.ev(f"__td.app.select(__near[{i}])")
        lines[kind] = await r.until(f"document.querySelector('.panel.tower.{kind} .combos b')", 3) and await r.ev("[...document.querySelectorAll('.panel .combos b')].map((b) => b.textContent).join()")
    r.check("the panel of each of these towers names its combos", lines == {"frost": "碎冰,感電", "cannon": "碎冰", "poison": "毒爆,散毒", "catapult": "碎冰,毒爆,聖焰", "storm": "感電", "axe": "散毒", "musket": "弱點", "holy": "聖焰"}, lines)
    await r.shot("panel")

    await r.ev("(() => { const a = __td.app; a.hud.toasts.length = 0; window.__late = []; const old = a.hud.announceCombo.bind(a.hud); a.hud.announceCombo = (id) => { __late.push(id); old(id); }; window.__words = {}; })()")
    await r.until("(() => { const g = __td.app.game; g.lives = 999; if (g.canCallWave) g.callWave(); return Object.keys(__words).length >= 2; })()", 40)
    r.check("the words go on, the explanations do not", await r.ev("Object.keys(__words).length >= 2 && __late.length === 0"), await r.ev("[__words, __late]"))


async def skills(r: Run) -> None:
    """Two of the four skills go into a game: the choice, both buttons, what each of them does, and what a saved game remembers."""
    p = r.page
    await r.open("q=low")
    low = []
    for w, h in ((1600, 900), (1366, 650), (1280, 720), (390, 844), (844, 390)):
        await p.set_viewport_size({"width": w, "height": h})
        await r.pause(150)
        if await r.ev("(() => { const b = document.querySelector('.go[data-a=start]').getBoundingClientRect(); return b.top < 0 || b.bottom > innerHeight; })()"):
            low.append((w, h))
    r.check("the button to start is in view without scrolling, on every screen", not low, low)
    await p.set_viewport_size({"width": 1600, "height": 900})
    on = "[...document.querySelectorAll('.pick.on')].map((b) => b.dataset.pick).join()"
    r.check("the fire and the ice are chosen at first", await r.ev(on) == "fire,ice", await r.ev(on))
    await p.click(".pick.guard")
    await p.click(".pick.guard")
    r.check("a third one takes the place of one of the two, and a second click changes nothing", await r.ev(on) == "ice,guard" and await r.ev("localStorage['td.skills']") == "guard,ice", await r.ev("localStorage['td.skills']"))
    await r.start()
    names = "[...document.querySelectorAll('.skill-pair .skill')].map((b) => b.dataset.skill).join()"
    r.check("the buttons are those of the choice", await r.until(names + " === 'guard,ice'", 3), await r.ev(names))
    await r.ev("(() => { const a = __td.app, g = a.game; g.callWave(); for (let i = 0; i < 4000 && !g.enemies.some((e) => e.dist > 14); i++) g.advance(1 / 60); a.flush(); window.__post = g.level.path.at(Math.max(...g.enemies.map((e) => e.dist)) + 4); })()")
    await p.keyboard.press("g")
    at = await r.ev("(() => { const v = new __td.THREE.Vector3(__post.x, 0, __post.z).project(__td.stage.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; })()")
    await p.mouse.move(*at)
    r.check("G asks where the guard is to stand", await r.until("__td.app.aiming === 'guard' && document.querySelector('.aim').textContent.includes('守衛')", 5))
    await r.ev("__td.app.game.waits.ice = 9")
    await p.keyboard.press("h")
    r.check("the other key does not end the aiming while that skill is not ready", await r.ev("__td.app.aiming") == "guard", await r.ev("__td.app.aiming"))
    await r.ev("__td.app.game.waits.ice = 0")
    await p.mouse.click(*at)
    r.check("he stands on the road, and the button shows that he does", await r.until("__td.app.game.guards.length === 1 && __td.app.guards.views.size === 1 && document.querySelector('.skill.guard').classList.contains('works') && document.querySelector('.skill.guard').getAttribute('aria-disabled') === 'true'", 5))
    r.check("he holds up those who come", await r.until("[...__td.app.game.guards[0]?.held.keys() ?? []].some((e) => e.dist >= __td.app.game.guards[0].held.get(e) - 0.02)", 8))
    await r.pause(400)
    await r.shot("guard")
    await p.keyboard.press("h")
    r.check("H freezes everybody at once, without asking for a place", await r.until("__td.app.game.waits.ice > 35 && __td.app.game.enemies.length > 0 && __td.app.game.enemies.filter((e) => e.emerge <= 0).every((e) => e.freezeT > 0) && !__td.app.aiming", 2))
    await r.shot("ice")
    # leaving in the middle of it: the guard and the choice are still there
    await p.keyboard.press("Escape")
    menu = "[...document.querySelectorAll('.sheet .mine li:not(.mine-hero)')].map((l) => l.className).join()"
    r.check("the pause says what the two do", await r.ev(menu) == "guard,ice", await r.ev(menu))
    before = await r.ev(STATE)
    await p.click('[data-a="title"]')
    await p.click(".pick.drum")
    await p.click('.go[data-a="continue"]')
    r.check("a saved game goes on with its own skills and its guard", await r.until("__td.app.started && __td.app.paused", 20) and await r.ev(names) == "guard,ice" and await r.ev("__td.app.game.guards.length") == 1 and await r.ev(STATE) == before, await r.ev(names))
    await p.click('.go[data-a="resume"]')
    r.check("he leaves when his time is up", await r.until("__td.app.game.guards.length === 0 && __td.app.guards.views.size === 0", 14))
    await p.keyboard.press("Escape")
    await p.click('[data-a="restart"]')
    await p.click('[data-a="restart"]')
    r.check("a new start keeps them, ready to use", await r.until("__td.app.game.phase === 'ready' && __td.app.game.waits.guard === 0", 5) and await r.ev(names) == "guard,ice", await r.ev("[__td.app.game.steps, __td.app.game.phase, __td.app.paused, document.querySelector('.sheet')?.innerText.slice(0, 60)].join() + ' ' + " + names))
    await r.ev("__td.app.toTitle()")
    await r.start()
    r.check("another choice for the next game", await r.until(names + ".includes('drum')", 3), await r.ev(names))
    await r.ev("(() => { const a = __td.app; a.game.gold = 1000; a.build(1, 'ballista'); a.select(1); a.callWave(); })()")
    await p.click(".skill.drum")
    r.check("the drums make every tower faster for a while, and the panel says so", await r.until("__td.app.game.drumT > 6 && document.querySelector('.skill.drum').classList.contains('works') && document.querySelector('.haste').textContent.includes('40%')", 3), await r.ev("document.querySelector('.haste')?.textContent"))
    await r.shot("drum")
    r.check("and then no longer", await r.until("__td.app.game.drumT <= 0 && !document.querySelector('.skill.drum').classList.contains('works') && document.querySelector('.haste').textContent === ''", 12))


async def barracks(r: Run) -> None:
    """The men of the barracks: they come out, stop enemies, fall and are replaced, and go where the player sends them; also by touch and in a saved game."""
    p = r.page
    await r.open("q=low", {"td.skills": "fire,ice"})
    await r.start()
    await r.ev("(() => { window.__men = () => __td.app.game.squads.all; window.__seen = () => [...__td.app.soldiers.views.values()]; })()")
    await r.click_pad(5)
    await p.keyboard.press("-")
    r.check("the last key builds barracks and three men come out", await r.until("__td.app.game.towers[0]?.kind === 'barracks' && __men().length === 3 && __seen().length === 3", 5))
    r.check("they walk to the road and stand there", await r.until("__men().every((s) => s.state === 'post')", 8))
    await r.click_pad(5, 1)
    panel = "document.querySelector('.panel.tower').innerText"
    r.check("the panel shows how the men are and where to send them", await r.until("document.querySelectorAll('.panel.tower .men i').length === 3 && !!document.querySelector('[data-rally]')", 3), await r.ev(panel))
    await r.shot("panel")
    # another place on the road
    before = await r.ev("__td.app.game.towers[0].rally.dist")
    await p.click("[data-rally]")
    r.check("the button asks for a place", await r.until("!!__td.app.aiming && document.querySelector('.aim').textContent.includes('士兵')", 3), await r.ev("document.querySelector('.aim')?.textContent"))
    await r.ev("(() => { const g = __td.app.game, t = g.towers[0]; let best = null; for (let d = 6; d < g.level.path.length - 5; d += 0.5) { const q = g.level.path.at(d); if (Math.hypot(q.x - t.x, q.z - t.z) < t.stats.range - 0.6 && Math.abs(d - t.rally.dist) > (best?.away ?? 1.5)) best = { ...q, away: Math.abs(d - t.rally.dist), dist: d }; } window.__post = best; })()")
    spot = "(() => { const v = new __td.THREE.Vector3(__post.x, 0, __post.z).project(__td.stage.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; })()"
    at = await r.ev(spot)
    await p.mouse.move(*at)
    await r.pause(250)
    await r.shot("aim")
    await p.mouse.click(*at)
    r.check("they march there and the aiming ends", await r.until("!__td.app.aiming && Math.abs(__td.app.game.towers[0].rally.dist - __post.dist) < 1 && __men().every((s) => s.state === 'post' && Math.hypot(s.x - __post.x, s.z - __post.z) < 2.2)", 8), [before, await r.ev("[__post.dist, __td.app.game.towers[0].rally.dist]")])
    await r.click_pad(5, 1)
    await p.keyboard.press("t")
    aiming = await r.ev("!!__td.app.aiming")
    await p.mouse.move(*await r.pad(9))
    gone = await r.until("!__td.app.soldiers.marker.visible", 3)
    await p.mouse.move(*at)
    r.check("the banner shows where they would go, and nothing where a click would call it off", gone and await r.until("__td.app.soldiers.marker.visible", 3))
    await p.keyboard.press("Escape")
    r.check("T asks as well, Esc leaves everything as it was", aiming and await r.ev("!__td.app.aiming && !__td.app.paused && Math.abs(__td.app.game.towers[0].rally.dist - __post.dist) < 1"))
    # the fight
    await r.ev("(() => { const a = __td.app, g = a.game; a.callWave(); for (let i = 0; i < 60 * 60 && !__men().some((s) => s.foe); i++) g.advance(1 / 60); a.flush(); })()")
    r.check("more than one of them stops somebody", await r.until("(window.__had ??= new Set(), __men().forEach((s) => s.foe && __had.add(s.id)), __had.size >= 2)", 12))
    r.check("they strike", await r.until("__td.app.game.towers[0].dealt > 0 && __td.app.game.towers[0].shots > 1", 5))
    await r.shot("fight")
    state = "JSON.stringify(__men().map((s) => [s.state, s.hp, s.x, s.foe?.id]))"
    await p.keyboard.press("Escape")
    was = await r.ev(state)
    await p.click('[data-a="title"]')
    await p.click('.go[data-a="continue"]')
    r.check("a saved game goes on with the same men at the same place", await r.until("__td.app.started && __td.app.paused", 20) and await r.ev(state) == was, was)
    await p.click('.go[data-a="resume"]')
    await r.ev("(() => { for (const s of __men()) s.hp = Math.min(s.hp, 1); for (const e of __td.app.game.enemies) { e.hp = 1e5; e.maxHp = 1e5; } })()")
    r.check("who has no health left falls, and the panel counts the seconds", await r.until("__men().some((s) => s.state === 'down')", 8))
    await r.ev("__td.app.select(5)")
    r.check("the panel says when the next one comes", await r.until("[...document.querySelectorAll('.men .down')].some((i) => +i.textContent > 0)", 3), await r.ev("document.querySelector('.men')?.getAttribute('aria-label')"))
    await r.shot("fallen")
    await r.ev("(() => { __td.app.game.enemies.forEach((e) => { e.hp = 1; }); })()")
    r.check("the next ones come after that", await r.until("__td.app.game.lives = 20, __men().every((s) => s.state !== 'down')", 25))
    await r.ev("(() => { __td.app.game.gold = 5000; const t = __td.app.game.towers[0]; __td.app.upgrade(t, 'b'); __td.app.upgrade(t, 'b'); })()")
    r.check("better arms at once for all who stand", await r.until("__seen().length > 0 && __seen().filter((v) => v.fallen < 0).every((v) => v.look === 'bloodrage')", 5), await r.ev("__seen().map((v) => v.look).join()"))
    await r.ev("__td.app.select(5)")
    await p.keyboard.press("x")
    r.check("sold: the men are gone too", await r.until("__men().length === 0 && __seen().length === 0 && __td.app.game.towers.length === 0", 5))
    # by touch, on a phone
    c = await p.context.browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
    q = await c.new_page()
    r.watch(q)
    r.page = q
    await r.open("q=low")
    await q.tap(START)
    await r.ev("__td.app.game.gold = 5000")
    await q.touchscreen.tap(*await r.pad(5))
    await r.pause(400)
    box = await r.ev("[...document.querySelectorAll('[data-build]')].map((b) => { const q = b.getBoundingClientRect(); return [q.left, q.right, b.scrollWidth - b.clientWidth, q.height]; })")
    r.check("eleven cards fit on a phone and can be hit", len(box) == 11 and all(b[0] >= 0 and b[1] <= 390 and b[2] <= 1 and b[3] >= 44 for b in box), box[-1] if box else "")
    await q.tap('[data-build="barracks"]')
    await r.pause(200)
    await r.shot("phone_card")
    await q.tap('[data-build="barracks"]')
    r.check("two taps build them", await r.until("__td.app.game.towers[0]?.kind === 'barracks' && __td.app.game.squads.all.every((s) => s.state === 'post')", 10))
    await r.ev("__td.app.select(5)")
    await r.pause(300)
    await r.shot("phone_panel")
    hidden = []
    for w, h in ((390, 844), (360, 640), (844, 390)):
        await q.set_viewport_size({"width": w, "height": h})
        await r.pause(300)
        if not await r.ev("(() => { const b = document.querySelector('[data-rally]').getBoundingClientRect(), o = document.querySelector('.panel').getBoundingClientRect(); return b.height >= 40 && b.bottom <= Math.min(o.bottom, innerHeight) && b.top >= o.top && b.right <= o.right && [...document.querySelectorAll('.panel [data-up]')].every((u) => u.getBoundingClientRect().bottom <= o.bottom + 1); })()"):
            hidden.append((w, h))
        await r.shot(f"panel_{w}x{h}")
    r.check("the button to send them and all three paths are in view without scrolling, on every phone", not hidden, hidden)
    await q.set_viewport_size({"width": 390, "height": 844})
    await r.pause(300)
    before = await r.ev("__td.app.game.towers[0].rally.dist")
    await q.tap("[data-rally]")
    r.check("a tap on the button asks for a place", await r.until("!!__td.app.aiming", 3))
    await r.ev("(() => { const g = __td.app.game, t = g.towers[0]; let best = null; for (let d = 6; d < g.level.path.length - 5; d += 0.5) { const q = g.level.path.at(d), v = new __td.THREE.Vector3(q.x, 0, q.z).project(__td.stage.camera); if (Math.abs(v.x) < 0.9 && Math.abs(v.y) < 0.5 && Math.hypot(q.x - t.x, q.z - t.z) < t.stats.range - 0.6 && Math.abs(d - t.rally.dist) > (best?.away ?? 1.5)) best = { ...q, away: Math.abs(d - t.rally.dist), dist: d }; } window.__post = best; })()")
    await q.touchscreen.tap(*await r.ev(spot))
    r.check("a tap on the road sends them there", await r.until("!__td.app.aiming && Math.abs(__td.app.game.towers[0].rally.dist - __post.dist) < 1.2", 3), [before, await r.ev("[__post.dist, __td.app.game.towers[0].rally.dist]")])
    where = await r.ev("__td.app.game.towers[0].rally.dist")
    await r.ev("__td.app.select(5)")
    await q.tap("[data-rally]")
    await r.until("!!__td.app.aiming", 3)
    await q.touchscreen.tap(*await r.pad(9))
    r.check("a tap well outside the circle calls it off", await r.until("!__td.app.aiming", 3) and await r.ev("__td.app.game.towers[0].rally.dist") == where)
    await c.close()
    r.page = p


async def heroes(r: Run) -> None:
    """The one who goes along: the choice of ten, where the player sends him, his great blow, his fall and return; also by touch and in a saved game."""
    p = r.page
    await r.open("q=low")
    ten = "[...document.querySelectorAll('.who')].map((b) => b.dataset.hero)"
    r.check("ten to choose from, each with a picture and a name", len(set(await r.ev(ten))) == 10 and await r.until("[...document.querySelectorAll('.who')].every((b) => b.querySelector('img').naturalWidth > 0 && b.querySelector('b').textContent.length > 1)", 5), await r.ev(ten))
    on = "[...document.querySelectorAll('.who.on')].map((b) => b.dataset.hero).join()"
    r.check("the crusader is chosen at first", await r.ev(on) == "crusader", await r.ev(on))
    tall = set()
    for i in await r.ev(ten):
        await p.click(f".who[data-hero={i}]")
        tall.add(await r.ev("document.querySelector('.hero-about').offsetHeight"))
    r.check("the text about them is equally tall for all: nothing jumps", len(tall) == 1, tall)
    await p.click(".who[data-hero=druid]")
    r.check("a click chooses another, says what he does, and is remembered", await r.ev(on) == "druid" and await r.ev("localStorage['td.hero']") == "druid" and "巨熊" in await r.ev("document.querySelector('.hero-about').innerText"))
    await r.start()
    await r.ev("""(() => { const v = () => new __td.THREE.Vector3(); window.__hero = () => __td.app.game.hero;
      window.__at = (x, z, y = 0) => { const q = v().set(x, y, z).project(__td.stage.camera); return [(q.x + 1) / 2 * innerWidth, (1 - q.y) / 2 * innerHeight]; };
      // a place on the road, this far away from him, that nothing of the interface covers
      window.__road = (away) => { const g = __td.app.game, h = g.hero; for (let d = 8; d < g.level.path.length - 8; d += 0.5) { const q = g.level.path.at(d), [x, y] = __at(q.x, q.z); if (Math.abs(d - h.goal) < away || document.elementFromPoint(x, y)?.tagName !== 'CANVAS') continue; return { d, at: [x, y] }; } }; })()""")
    r.check("he stands on the road, with his portrait and his great blow below", await r.until("__hero().id === 'druid' && __td.app.heroes.look === 'druid' && document.querySelector('.hero img').src.includes('druid') && !document.querySelector('.ult').hidden", 5))
    a = await r.ev("__road(12)")
    yaw = await r.ev("__td.app.camera.want.yaw")
    await p.mouse.click(*a["at"], button="right")
    r.check("the right button sends him there", await r.until(f"Math.abs(__hero().goal - {a['d']}) < 1.2", 3), [a["d"], await r.ev("__hero().goal")])
    r.check("one sees him walk there", await r.until("Math.hypot(__td.app.heroes.x - __hero().x, __td.app.heroes.z - __hero().z) < 0.4", 12))
    goal = await r.ev("__hero().goal")
    await p.mouse.move(700, 420)
    await p.mouse.down(button="right")
    await p.mouse.move(800, 440, steps=5)
    await p.mouse.up(button="right")
    await r.pause(150)
    r.check("dragged, it turns the camera and he stays", await r.ev("__hero().goal") == goal and abs(await r.ev("__td.app.camera.want.yaw") - yaw) > 0.1)
    await p.keyboard.press("r")
    await r.pause(900)
    await p.keyboard.press("c")
    b = await r.ev("__road(12)")
    await p.mouse.move(*b["at"])
    r.check("C asks for a place and shows how far he reaches", await r.until("__td.app.aiming === 'hero' && document.querySelector('.aim').textContent.includes('英雄') && document.querySelector('.hero').classList.contains('aiming')", 3))
    await r.shot("aim")
    await p.mouse.click(*b["at"], button="right")
    await r.pause(100)
    r.check("the right button calls that off and sends nobody", await r.ev("!__td.app.aiming && __hero().goal") == goal, [goal, await r.ev("__hero().goal")])
    await p.mouse.click(*await r.ev("__at(__td.app.heroes.x, __td.app.heroes.z, 1.6)"))
    r.check("a click on himself asks as well", await r.until("__td.app.aiming === 'hero'", 3))
    await p.mouse.click(*b["at"])
    r.check("and the next one sends him", await r.until(f"!__td.app.aiming && Math.abs(__hero().goal - {b['d']}) < 1.2", 3))
    await r.until("Math.hypot(__td.app.heroes.x - __hero().x, __td.app.heroes.z - __hero().z) < 0.4", 12)
    await r.every_pad()
    # a fight
    await r.ev("(() => { const a = __td.app, g = a.game, h = g.hero; a.game.wave = 2; g.callWave(); h.send(...Object.values(g.level.path.at(30)).slice(0, 2)); for (let i = 0; i < 4000 && !(h.foes.length >= 2); i++) { while (g.offer) g.take(g.offer[0]); g.advance(1 / 60); } a.flush(); })()")
    r.check("he stops enemies and strikes them", await r.until("__hero().foes.length > 0 && __hero().dealt > 0", 8))
    r.check("his great blow is not ready at once", await r.ev("__hero().wait > 0 ? document.querySelector('.ult').getAttribute('aria-disabled') === 'true' : true"))
    await r.ev("__hero().wait = 0")
    r.check("ready: the button shines", await r.until("document.querySelector('.ult').classList.contains('full')", 3))
    await p.keyboard.press("v")
    r.check("V: the druid becomes a bear, and the button counts down", await r.until("__hero().act > 0 && __td.app.heroes.look === 'bear' && document.querySelector('.ult').classList.contains('works') && document.querySelector('.ult .skill-t').textContent !== ''", 3))
    await r.pause(700)
    await r.shot("bear")
    r.check("his kills make him stronger", await r.until("__hero().level > 1 && document.querySelector('.hero-lv').textContent === __hero().level + ' 級'", 25), await r.ev("[__hero().xp, __hero().kills, __hero().level].join()"))
    await r.ev("__hero().act = Math.min(__hero().act, 0.05)")
    r.check("and then he is himself again", await r.until("__hero().act === 0 && __td.app.heroes.look === 'druid'", 4))
    # his fall
    await r.ev("(() => { const h = __hero(), g = __td.app.game; h.hp = 0.01; h.wound({ def: { strike: 50 }, wave: 1 }); })()")
    r.check("he falls: news, a countdown on the portrait, no great blow", await r.until("__hero().state === 'down' && document.querySelector('.hero').classList.contains('down') && +document.querySelector('.hero-t').textContent > 15 && document.querySelector('.ult').getAttribute('aria-disabled') === 'true'", 3))
    r.check("the message comes", await r.until("document.querySelector('.toast').textContent.includes('倒下')", 20))
    c0 = await r.ev("__road(10)")
    await p.mouse.click(*c0["at"], button="right")
    r.check("even then one can say where he is to rise", await r.until(f"Math.abs(__hero().goal - {c0['d']}) < 1.2", 3))
    await r.shot("fallen")
    await r.ev("__hero().t = 0.3")
    r.check("there he rises, with all his life", await r.until(f"__hero().state === 'post' && Math.abs(__hero().dist - {c0['d']}) < 1.2 && !document.querySelector('.hero').classList.contains('down')", 5))
    # leaving in the middle of it
    await p.keyboard.press("Escape")
    r.check("the pause says who he is", "德魯依" in await r.ev("document.querySelector('.sheet .mine').innerText"))
    # what the test itself has changed by hand cannot be played again: a game of its own for that
    await p.click('[data-a="restart"]')
    await p.click('[data-a="restart"]')
    r.check("a new start keeps him, at the first level", await r.until("__td.app.game.phase === 'ready' && __hero()?.id === 'druid' && __hero().level === 1", 5))
    d = await r.ev("__road(12)")
    await p.mouse.click(*d["at"], button="right")
    await r.ev("(() => { const a = __td.app, g = a.game; g.callWave(); for (let i = 0; i < 60 * 30; i++) g.advance(1 / 60); g.useUlt(); for (let i = 0; i < 60; i++) g.advance(1 / 60); a.flush(); })()")
    await p.keyboard.press("Escape")
    state = "(() => { const h = __hero(); return JSON.stringify([h.id, h.level, h.xp, h.hp, h.dist, h.goal, h.wait, h.act, h.kills, h.state]); })()"
    before = [await r.ev(STATE), await r.ev(state)]
    await p.click('[data-a="title"]')
    await p.click(".who[data-hero=monk]")
    await p.click('.go[data-a="continue"]')
    after = [await r.ev(STATE), await r.ev(state)] if await r.until("__td.app.started && __td.app.paused", 20) else None
    r.check("a saved game goes on with its own hero, just as he was", before == after, [before[1], after and after[1]])
    r.check("and one sees him", await r.until("['druid', 'bear'].includes(__td.app.heroes.look)", 3))
    await r.ev("__td.app.toTitle()")
    # every one of them, in a fight, with his great blow
    wrong = []
    for i in await r.ev(ten):
        ok = await r.ev("""(id) => { const a = __td.app; if (a.started) a.toTitle(); a.start('normal', 'campaign', ['fire', 'ice'], id); const g = a.game, h = g.hero; g.gold = 5000; g.build(4, 'ballista'); g.wave = 3; g.callWave();
          for (let i = 0; i < 4000 && g.enemies.filter((e) => Math.hypot(e.x - h.x, e.z - h.z) < 6).length < 4; i++) { while (g.offer) g.take(g.offer[0]); g.advance(1 / 60); } h.hp = h.maxHp; h.wait = 0; a.flush(); a.ult(); return h.id === id && h.wait > 30; }""", i)
        seen = "bear" if i == "druid" else i
        if not ok or not await r.until(f"__hero().dealt > 0 && ['{i}', '{seen}'].includes(__td.app.heroes.look)", 5):  # the model may still be on its way
            wrong.append([i, ok, await r.ev("__hero().dealt"), await r.ev("__td.app.heroes.look")])
    r.check("all ten fight and have a great blow", not wrong, wrong)
    # by touch, on a phone
    c = await p.context.browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
    q = await c.new_page()
    r.watch(q)
    r.page = q
    await r.open("q=low")
    await q.tap(".who[data-hero=hunter]")
    await q.tap(START)
    await r.until("__td.app.started", 5)
    over = []
    for w, h in ((390, 844), (360, 640), (844, 390), (667, 375), (1024, 768)):
        await q.set_viewport_size({"width": w, "height": h})
        await r.pause(350)
        # nothing lies on anything else, everything is on the screen and can be hit
        bad = await r.ev("""(() => { const box = (s) => [...document.querySelectorAll(s)].filter((e) => !e.hidden && e.getBoundingClientRect().width).map((e) => [s, e.getBoundingClientRect()]);
          const all = [...box('.hero'), ...box('.skill'), ...box('.next'), ...box('.toast'), ...box('.stats'), ...box('.tools'), ...box('.wave')], bad = [];
          all.forEach(([s, a], i) => { if (a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight) bad.push(s + ' outside'); if (/hero|skill/.test(s) && Math.min(a.width, a.height) < 44) bad.push(s + ' small');
            for (const [t, b] of all.slice(i + 1)) if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) bad.push(s + ' on ' + t); }); return bad; })()""")
        if bad:
            over.append((w, h, bad))
        await r.shot(f"phone_{w}x{h}")
    r.check("portrait, great blow and skills have room on every screen", not over, over)
    await q.set_viewport_size({"width": 390, "height": 844})
    await r.pause(400)
    await r.ev("window.__at = (x, z, y = 0) => { const q = new __td.THREE.Vector3(x, y, z).project(__td.stage.camera); return [(q.x + 1) / 2 * innerWidth, (1 - q.y) / 2 * innerHeight]; }")
    place = "(() => { const g = __td.app.game, h = g.hero; for (let d = 8; d < g.level.path.length - 8; d += 0.5) { const q = g.level.path.at(d), [x, y] = __at(q.x, q.z); if (Math.abs(d - h.goal) > 10 && x > 20 && x < innerWidth - 20 && document.elementFromPoint(x, y)?.tagName === 'CANVAS') return { d, at: [x, y] }; } })()"
    e = await r.ev(place)
    await q.tap(".hero")
    r.check("a tap on the portrait asks for a place", await r.until("__td.app.aiming === 'hero'", 3))
    await q.touchscreen.tap(*e["at"])
    r.check("a tap on the road sends him there", await r.until(f"!__td.app.aiming && Math.abs(__td.app.game.hero.goal - {e['d']}) < 1.5", 3), [e["d"], await r.ev("__td.app.game.hero.goal")])
    await r.ev("(() => { const a = __td.app; a.game.hero.wait = 0; a.callWave(); })()")
    await r.until("document.querySelector('.ult').classList.contains('full')", 3)
    await q.tap(".ult")
    r.check("a tap on the other button is his great blow", await r.until("__td.app.game.hero.wait > 30", 3))
    await c.close()
    r.page = p


async def lords(r: Run) -> None:
    """The great blow of each of the five lords: announced under his bar, seen on the road, and over when it is countered."""
    p = r.page
    await r.open("q=low", {"td.skills": "fire,ice"})
    await r.start()
    await r.ev("__td.app.enemies.fetch(['boss1', 'boss2', 'boss3', 'boss4', 'boss5', 'jack'])")  # this map brings only its own lord
    await r.ev("""(() => { const a = __td.app, g = a.game; g.gold = 1e6; [0, 1, 2, 3, 4, 5].forEach((i) => { const t = g.build(i, 'frost'); t.stats = { ...t.stats, range: 0 }; }); g.callWave(); g.queue = [{ t: 1e9, enemy: 'minion1', wave: 0 }];
      window.__saw = []; const own = a.handle.bind(a); a.handle = (e) => { if (e.type === 'feat') __saw.push(e.state); own(e); };
      window.__lord = (id, dist) => { for (const e of g.enemies) e.dead = true; a.enemies.clear?.(); __saw.length = 0; const b = g.spawn(__td.ENEMIES[id], 0, dist, 0, 0); b.hp = b.maxHp = 9000; b.phase = 9; b.featCd = 0.5; window.__b = b; a.camera.set({ x: b.x, z: b.z, dist: 30 }, true);
        if (id === 'boss5') for (let i = 0; i < 4; i++) { const q = g.spawn(__td.ENEMIES.minion1, 0, dist + 1, i % 3 - 1, 0); q.hp = q.maxHp = 1e6; q.speed = 0; } }; })()""")
    banner = "document.querySelector('.boss:not([hidden]) .feat:not([hidden])')?.innerText.replaceAll('\\n', ' ') ?? ''"
    hidden = "!!document.querySelector('.feat').hidden || !!document.querySelector('.boss').hidden"
    for boss, name in (("boss1", "亡魂斬"), ("boss2", "腐沼毒霧"), ("boss3", "南瓜分身"), ("boss4", "狂暴衝鋒"), ("boss5", "靈魂王座")):
        await r.ev("(id) => __lord(id, 14)", boss)
        r.check(f"{name} is announced under the bar of its lord", await r.until(f"({banner}).includes('{name}')", 6), await r.ev(banner))
        box = await r.ev("(() => { const q = (s) => document.querySelector(s).getBoundingClientRect(), f = q('.feat'), t = q('.boss-track'); return [f.top - t.bottom, f.left, innerWidth - f.right, f.width]; })()")
        r.check(f"{name}: the announcement stands clear below the bar", box[0] >= 0 and min(box[1:3]) >= 0 and box[3] > 150, box)
        await r.shot(boss)
        if boss == "boss1":
            await p.keyboard.press("Escape")
            t = await r.ev("__b.feat.t")
            await r.pause(500)
            r.check("the pause menu holds the blow", await r.ev("__b.feat.t") == t)
            await p.keyboard.press("Escape")
            r.check("the sword silences three towers", await r.until("__saw.includes('act') && __td.app.game.towers.filter((t) => t.disabledT > 0).length === 3", 8))
            await r.ev("(() => { __b.featCd = 0; })()")
            await r.until("!!__b.feat", 5)
            await r.ev("__td.app.game.damage(__b, 2000, 'magic', null)")
            r.check("enough damage interrupts him", await r.until("__saw.at(-1) === 'foiled' && [...document.querySelectorAll('.floaters *')].some((e) => e.textContent === '打斷！')", 3), await r.ev("__saw.join()"))
        elif boss == "boss2":
            r.check("the totem stands on the road and its fog slows towers", await r.until("(() => { const g = __td.app.game, e = g.enemies.find((q) => q.def.id === 'totem'); return !!e && e.emerge <= 0 && g.towers.some((t) => g.feats.paceOf(t) < 1); })()", 8))
            r.check("as long as it stands the bar says what to do about it", await r.ev(banner) != "" and await r.until("__b.feat === null", 1), await r.ev(banner))
            await r.shot("totem")
            await r.ev("(() => { const g = __td.app.game; g.damage(g.enemies.find((q) => q.def.id === 'totem'), 1e9, 'physical', null); })()")
            r.check("without the totem the fog is gone", await r.until("(() => { const g = __td.app.game; return !g.enemies.some((q) => q.def.id === 'totem') && g.towers.every((t) => g.feats.paceOf(t) === 1); })()", 3))
        elif boss == "boss3":
            r.check("two doubles stand beside him", await r.until("__td.app.game.enemies.filter((q) => q.def.id === 'jack' && q.emerge <= 0).length === 2", 8))
            await r.shot("jacks")
            await r.ev("__td.app.game.damage(__b, 1e9, 'magic', null)")
            r.check("they vanish with him, and so does his bar", await r.until("!__td.app.game.enemies.length && document.querySelector('.boss').hidden", 3))
        elif boss == "boss4":
            await p.keyboard.press("g")
            boxes = "(() => { const q = (s) => document.querySelector(s).getBoundingClientRect(); return [q('.aim').top - q('.feat').bottom, document.querySelector('.aim').hidden]; })()"
            r.check("aiming a skill does not cover what helps against him", await r.until(f"{boxes}[0] >= 0 && !{boxes}[1]", 2), await r.ev(boxes))
            await r.shot("aim")
            await p.keyboard.press("Escape")
            r.check("he storms along the road", await r.until("__td.app.game.feats.charging(__b)", 8))
            await p.keyboard.press("h")
            r.check("the ice stops him", await r.until("__saw.at(-1) === 'foiled' && __b.stunT > 0", 4), await r.ev("[__saw.join(), __td.app.game.waits.ice]"))
        else:
            r.check("he drinks from the dead behind his shield, which the bar shows", await r.until("__b.shield > 0 && __b.feat?.healed >= 0 && parseFloat(document.querySelector('.boss-track s').style.width) > 50", 8))
            await r.shot("throne")
            await r.ev("__td.app.game.damage(__b, __b.shield + 1, 'magic', null)")
            r.check("he falls from the throne with his shield", await r.until("__saw.at(-1) === 'foiled' && __b.shield === 0", 3), await r.ev("__saw.join()"))
        r.check(f"{name}: the announcement goes away", await r.until(hidden, 4))
    # two at once, as in endless mode: the bar belongs to the one who is about to strike
    await r.ev("(() => { __lord('boss1', 14); __b.featCd = 99; const g = __td.app.game, c = g.spawn(__td.ENEMIES.boss4, 0, 16, 0, 0); c.hp = c.maxHp = 9000; c.phase = 9; c.featCd = 0.3; window.__c = c; })()")
    r.check("of two lords the bar shows the one who gathers his strength", await r.until(f"({banner}).includes('狂暴衝鋒') && document.querySelector('.boss-name').textContent.includes('古倫')", 5), await r.ev(banner))


async def panels(r: Run) -> None:
    """The descriptions of the towers differ in length: the building panel must not move away under the pointer."""
    p = r.page
    await r.open("q=low")
    await r.start()
    await r.ev("__td.app.togglePause()")
    for w, h in ((1600, 900), (1280, 560), (390, 844), (844, 390)):
        await p.set_viewport_size({"width": w, "height": h})
        await r.pause(300)
        moved = await r.ev("""async () => { const a = __td.app, bad = [], box = () => { const b = document.querySelector('.panel').getBoundingClientRect(); return [b.top, b.left, b.height].map(Math.round).join(); };
          const frame = () => new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f))), shown = async () => { do await frame(); while (document.querySelector('.panel').hidden || !document.querySelector('.panel.build')); await frame(); };
          for (let i = 0; i < a.game.level.pads.length; i++) { a.select(i); await shown(); const first = box();
            for (const kind of ['musket', 'poison', 'catapult', 'storm', 'arcane']) { document.querySelector(`.card.${kind}`).dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' })); await frame(); if (box() !== first || !document.querySelector('.about .combos') && kind !== 'arcane') bad.push([i, kind, first, box()]); }
            a.select(-1); }
          return bad; }""")
        r.check(f"{w}x{h}: the building panel stays where it is whatever tower the mouse is on", not moved, moved[:4])
    # an open panel hides the messages on phones: what nobody can see waits, and does not count as told
    await p.set_viewport_size({"width": 390, "height": 844})
    await r.ev("(() => { const a = __td.app, h = a.hud; a.togglePause(); a.select(0); h.toasts.length = 0; h.toastTimer = 0; h.announceCombo('burst'); })()")
    await r.pause(700)
    told = "(localStorage['td.combos'] ?? '').includes('burst')"
    r.check("390x844: an explanation waits while the panel hides it", not await r.ev(told) and await r.ev("__td.app.hud.toasts.some((t) => t.combo === 'burst')"))
    await r.ev("__td.app.select(-1)")
    r.check("390x844: and is shown when the panel is closed", await r.until(told + " && document.querySelector('.toast').innerText.includes('毒爆') && getComputedStyle(document.querySelector('.toast')).visibility === 'visible'", 5))


async def loot(r: Run) -> None:
    """After the second wave one of three finds is chosen: with the mouse, the keyboard and a finger, and it stays."""
    p = r.page
    await r.open("q=low")
    await r.start()
    await r.ev("window.__mine = true")
    offer = "(__td.app.game.offer ?? []).join()"
    # two waves are beaten at once by plenty of towers
    await r.ev("(() => { const a = __td.app, g = a.game; g.gold = 1e5; ['ballista','frost','cannon','storm','arcane','holy'].forEach((k, i) => { const t = g.build(i + 1, k); g.upgrade(t, 'b'); g.upgrade(t, 'b'); }); a.flush(); a.callWave(); a.select(1); for (let i = 0; i < 40000 && !g.offer; i++) { if (g.canCallWave && g.wave < 2) g.callWave(); g.advance(1 / 60); } })()")
    r.check("three cards after wave 2, and the open panel is gone", await r.until("document.querySelectorAll('.find').length === 3 && !document.querySelector('.loot').hidden && document.querySelector('.panel').hidden", 5), await r.ev(offer))
    early = await r.ev("(() => { const a = __td.app; a.hud.lootAt = performance.now(); document.querySelector('.find').click(); return a.game.loot.size; })()")
    r.check("a click in the first moment chooses nothing", early == 0)
    steps = await r.ev("__td.app.game.steps")
    await r.pause(900)
    r.check("everything stands still meanwhile", await r.ev("__td.app.game.steps") == steps)
    await p.keyboard.press("n")
    await p.mouse.click(400, 850)
    r.check("no wave can be called and nothing on the board chosen", await r.ev("__td.app.game.wave === 2 && __td.app.selected === -1 && !!__td.app.game.offer"))
    await r.shot("cards")
    await r.ev("(() => { const a = __td.app; a.game.offer = ['whetstone', 'quiver', 'corpse']; })()")
    await r.until("!!document.querySelector('.find.legend')", 3)
    r.check("a tower find says how many towers it helps", "現有 1 座塔變強" in await r.ev("document.querySelector('.find.rare').innerText"))
    # the menu lies above the cards, and they are still there afterwards
    await p.keyboard.press("Escape")
    r.check("the menu opens above the cards", await r.until("__td.app.paused && !document.querySelector('.overlay').hidden", 3))
    await p.keyboard.press("2")
    r.check("the keys do nothing below the menu", await r.ev("__td.app.game.loot.size") == 0)
    await p.click('.go[data-a="resume"]')
    was = await r.ev("__td.app.game.towers[0].stats.damage")
    await r.pause(700)
    await p.keyboard.press("2")
    r.check("key 2 takes the second card, and the tower is better at once", await r.until("__td.app.game.has('quiver') === 1 && document.querySelector('.loot').hidden", 3) and await r.ev("__td.app.game.towers[0].stats.damage") > was * 1.3)
    r.check("the time goes on", await r.until(f"__td.app.game.steps > {steps}", 5))
    r.check("the row of finds shows it", await r.ev("!document.querySelector('.boons').hidden && document.querySelectorAll('.boons .find-ico').length") == 1)
    await r.ev("(() => { __td.app.game.offer = ['whetstone', 'mason', 'corpse']; })()")
    await r.pause(900)
    await p.click(".find.legend")
    r.check("a click takes a card", await r.until("__td.app.game.has('corpse') === 1", 3))
    await r.pause(250)
    await r.shot("taken")
    await r.ev("(() => { const a = __td.app, g = a.game; g.build(0, 'catapult'); a.flush(); a.callWave(); a.speed = 3; window.__blown = 0; const flush = a.flush.bind(a), take = g.takeEvents.bind(g); g.takeEvents = () => { const e = take(); __blown += e.filter((x) => x.type === 'corpse').length; return e; }; })()")
    r.check("the fallen blow up", await r.until("__blown > 5", 40), await r.ev("__blown"))
    await r.shot("corpse")
    await p.keyboard.press("Escape")
    r.check("the menu lists both with what they do", "獵人箭袋" in await r.ev("document.querySelector('.mine').innerText") and "屍爆" in await r.ev("document.querySelector('.mine').innerText"))
    await p.keyboard.press("Escape")
    # the last life, with the ember
    await r.ev("(() => { const a = __td.app, g = a.game; a.speed = 1; g.offer = ['phoenix']; a.flush(); })()")
    await r.pause(900)
    await p.keyboard.press("1")
    await r.ev("(() => { const g = __td.app.game; g.lives = 1; for (const t of [...g.towers]) t.disabledT = 60; if (!g.enemies.length) g.callWave(); })()")
    await r.until("__td.app.game.enemies.some((e) => e.emerge <= 0)", 15)
    await r.ev("(() => { const g = __td.app.game, e = g.enemies.find((q) => q.emerge <= 0); e.dist = g.level.path.length - 0.2; })()")
    r.check("the fire comes back once", await r.until("__td.app.game.reborn === true && __td.app.game.lives >= 1 && __td.app.game.phase === 'playing'", 8), await r.ev("[__td.app.game.lives, __td.app.game.phase]"))
    await r.pause(350)
    await r.shot("phoenix")
    # an honest game: saved with the cards open, and taken up again
    await r.ev("__td.app.restart()")
    await r.ev("(() => { const a = __td.app, g = a.game; a.build(1, 'ballista'); a.build(2, 'ballista'); a.callWave(); for (let i = 0; i < 20000 && !g.offer; i++) g.advance(1 / 60); a.flush(); })()")
    three = await r.ev(offer)
    r.check("cards in an honest game", await r.until("document.querySelectorAll('.find').length === 3", 5), three)
    await p.keyboard.press("Escape")
    await p.click('[data-a="title"]')
    await p.click('.go[data-a="continue"]')
    await r.until("__td.app.started && __td.app.paused", 20)
    r.check("the same three are still there", await r.ev(offer) == three, await r.ev(offer))
    await p.click('.go[data-a="resume"]')
    await r.pause(900)
    await p.keyboard.press("1")
    await r.until("!__td.app.game.offer", 3)
    state = await r.ev(STATE)
    await p.keyboard.press("Escape")
    state = await r.ev(STATE)
    await p.click('[data-a="title"]')
    await p.click('.go[data-a="continue"]')
    await r.until("__td.app.started && __td.app.paused", 20)
    r.check("what was found is still there", await r.ev(STATE) == state and await r.ev("document.querySelectorAll('.mine .find-ico').length") == 1)
    await p.click('.go[data-a="resume"]')
    # every size: all three cards in view, nothing cut off, and the row of finds next to nothing else
    bad = []
    for w, h in ((1920, 1080), (1280, 720), (1280, 560), (820, 1180), (390, 844), (360, 640), (844, 390), (667, 375)):
        await p.set_viewport_size({"width": w, "height": h})
        await r.ev("(() => { const g = __td.app.game; g.offer = ['frostheart', 'twin', 'phoenix']; for (const id of ['mason', 'hawkeye', 'chains', 'crown', 'wrath']) g.loot.set(id, 1); })()")
        await r.pause(700)
        if await r.ev("(() => { const f = [...document.querySelectorAll('.find')]; return f.length !== 3 || f.some((e) => { const b = e.getBoundingClientRect(); return b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight || e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight + 1; }); })()"):
            bad.append((w, h, "cards"))
        if await r.ev("(() => { const q = (s) => document.querySelector(s).getBoundingClientRect(), a = q('.boons'); return a.right > innerWidth || a.width < 60 || ['.stats', '.wave', '.tools'].some((s) => { const b = q(s); return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top; }); })()"):
            bad.append((w, h, "row"))
        await r.ev("__td.app.game.offer = null")
    r.check("cards and row fit every size", not bad, bad)


SCENARIOS = {"loot": loot, "boot": boot, "basics": basics, "details": details, "resume": resume, "trouble": trouble, "combos": combos, "panels": panels, "skills": skills, "barracks": barracks, "heroes": heroes, "lords": lords, "endless": endless, "walls": walls, "lose": lose, "webgl": webgl, "edges": edges, "touch": touch,
             **{f"map{i}": (lambda r, i=i: campaign(r, i)) for i in range(1, 6)}}


async def main() -> int:
    base, out = sys.argv[1].rstrip("/"), pathlib.Path(sys.argv[2])
    sys.stdout.reconfigure(encoding="utf-8")  # the console of Windows does not know every character
    names = sys.argv[3:] or list(SCENARIOS)
    out.mkdir(parents=True, exist_ok=True)
    room = asyncio.Semaphore(AT_ONCE)
    async with async_playwright() as p:
        browser = await p.chromium.launch(channel="chromium", headless=True, args=ARGS)

        async def one(name: str) -> Run:
            async with room:
                context = await browser.new_context(viewport={"width": 1600, "height": 900})
                await context.add_init_script(CHOOSE)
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
        print("\n".join(line for line in r.lines if not r.failed and "the game is won" in line))
    failed = sum(r.failed for r in runs)
    print("ALL PASS" if not failed else "SOME FAIL", f"({sum(r.passed for r in runs)} checks passed, {failed} failed)")
    return 1 if failed else 0


sys.exit(asyncio.run(main()))
