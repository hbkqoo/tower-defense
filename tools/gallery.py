"""Pictures of the models, to judge shapes and colours without playing.
usage: python tools/gallery.py <base-url> enemies <out.png> [id ...]     studio light: above from the front, below from the angle of the game
       python tools/gallery.py <base-url> towers <out.png> [kind ...]    one row per tower: level 1, then 2 and 3 of path a, b, c; above idle, below while firing and from behind
       python tools/gallery.py <base-url> field <out.png> [id ...]       enemies on the first map, as seen in play: 1600x900 at the usual distance, then a closer look
       python tools/gallery.py <base-url> heroes <out.png> [id ...]      studio light: above from the front, below from the angle of the game in the middle of a blow
       python tools/gallery.py <base-url> faces [id ...]                 writes public/icons/<enemy or hero id>.webp for the interface"""
import asyncio
import io
import pathlib
import sys

from PIL import Image
from playwright.async_api import async_playwright

from shot import ARGS

ROOT = pathlib.Path(__file__).resolve().parent.parent
TOWERS = ["ballista", "musket", "cannon", "axe", "catapult", "frost", "poison", "storm", "arcane", "holy", "barracks"]
HEROES = ["crusader", "barbarian", "sorceress", "amazon", "druid", "necromancer", "hunter", "assassin", "monk", "artificer", "bear"]
W, H = 1600, 900

# a neutral studio; draw() uses the canvas of the game without its post-processing
STUDIO = """() => { const { app, stage, THREE } = __td, r = stage.renderer; r.setAnimationLoop(null); const css = document.createElement('style'); css.textContent = 'body *:not(canvas):not(:has(canvas)) { display: none !important }'; document.head.append(css);
  const s = new THREE.Scene(); s.background = new THREE.Color(0x23222c);
  const key = new THREE.DirectionalLight(0xfff0dc, 3); key.position.set(2, 4, 5); const back = new THREE.DirectionalLight(0x7fa0ff, 2.4); back.position.set(-3, 2, -3);
  s.add(key, back, new THREE.HemisphereLight(0x9aa4d0, 0x40302c, 1.7));
  window.__studio = { scene: s,
    pose(rig, clip, t) { rig.root.position.set(0, 0, 0); rig.fx.set(0, 0, 0, 0); app.enemies.factory.action(rig, clip).reset().play().setEffectiveWeight(1); rig.mixer.setTime(t); rig.head.scale.setScalar(rig.headScale); },
    draw(cam, w, h) { s.updateMatrixWorld(true); r.setPixelRatio(1); r.setSize(w, h); r.domElement.style.cssText = `position:fixed;inset:0;width:${w}px;height:${h}px;z-index:99`; r.setRenderTarget(null); r.render(s, cam); },
    /** things = [{ object, zoom }] in a grid that faces the camera, which looks down by `pitch` */
    grid(things, cols, cellW, cellH, pitch, w, h) {
      const rows = Math.ceil(things.length / cols), half = Math.max(rows * cellH / h, cols * cellW / w) / 2, cam = new THREE.OrthographicCamera(-half * w, half * w, half * h, -half * h, 0.1, 400);
      cam.position.set(0, Math.sin(pitch) * 150, Math.cos(pitch) * 150); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true);
      const right = new THREE.Vector3(1, 0, 0), up = new THREE.Vector3(0, Math.cos(pitch), -Math.sin(pitch));
      things.forEach(({ object, zoom }, i) => { object.scale.setScalar(zoom); object.position.copy(right).multiplyScalar((i % cols - (cols - 1) / 2) * cellW).addScaledVector(up, ((rows - 1) / 2 - Math.floor(i / cols)) * cellH - cellH * 0.4); s.add(object); });
      this.draw(cam, w, h); } }; }"""
ENEMIES = """async ([ids, right]) => { const { app } = __td, st = __studio; await app.enemies.fetch(ids); app.enemies.prewarm(new Map(ids.map((id) => [id, 1])));
  const things = ids.map((id) => { const list = app.enemies.pool.get(id), rig = list[list.length - 1], l = rig.recipe; st.pose(rig, l.walk, 0.3); rig.root.rotation.y = right ? -0.75 : 0.4; return { object: rig.root, zoom: id.startsWith('boss') ? 0.55 : 1 }; });
  st.grid(things, Math.min(5, ids.length), 5, 3.25, right ? 0.84 : 0.25, 1600, 900); }"""
HERO = """async ([ids, right]) => { const { app } = __td, st = __studio; await Promise.all(ids.map((id) => app.heroes.prepare(id)));
  const things = ids.map((id) => { const rig = app.heroes.rigOf(id), l = rig.recipe; rig.mixer.stopAllAction(); rig.root.visible = true; st.pose(rig, right ? l.strike[0] : l.idle, right ? 0.45 : 0.3); rig.root.rotation.y = right ? -0.75 : 0.35; return { object: rig.root, zoom: 1 }; });
  st.grid(things, Math.min(6, ids.length), 4.4, 4.6, right ? 0.84 : 0.2, 1600, 900); }"""
TOWER = """([kinds, right]) => { const { app } = __td, st = __studio, v = app.towers; __studio.made ??= kinds.flatMap((k) => [[1, null], [2, 'a'], [3, 'a'], [2, 'b'], [3, 'b'], [2, 'c'], [3, 'c']].map(([l, b]) => v.create(k, l, b)));
  const things = __studio.made.map((m) => { for (const c of m.crew) { app.enemies.factory.action(c.rig, c.seat.idle).stop(); app.enemies.factory.action(c.rig, right ? c.seat.fire : c.seat.idle).reset().play(); c.rig.mixer.setTime(right ? 0.45 : 0.3); }
    m.root.rotation.y = right ? 2.5 : 0; if (m.parts.turret) m.parts.turret.rotation.y = 0.5; return { object: m.root, zoom: 1 }; });
  st.grid(things, 7, 3.9, 6.4, right ? 0.84 : 0.4, 1600, 900); }"""
FACE = """async ([id, up, away, yaw, rise, backdrop]) => { const { app, THREE } = __td, st = __studio; const hero = !__td.ENEMIES[id]; if (hero) await app.heroes.prepare(id); if (!hero) await app.enemies.fetch([id]); if (!hero) app.enemies.prewarm(new Map([[id, 1]])); const list = hero ? [app.heroes.rigOf(id)] : app.enemies.pool.get(id), rig = list[list.length - 1]; rig.mixer.stopAllAction(); rig.root.visible = true;
  st.scene.background.set(backdrop); st.pose(rig, hero ? rig.recipe.idle : /rogue|wraith3/.test(id) ? 'Unarmed_Idle' : rig.recipe.walk, 0.2); rig.root.rotation.set(0, yaw, 0); st.scene.add(rig.root); st.scene.updateMatrixWorld(true);
  const neck = rig.head.getWorldPosition(new THREE.Vector3()), size = hero ? 1 : neck.y / 2.6, mid = neck.add(new THREE.Vector3(0, up * size, 0)), cam = new THREE.PerspectiveCamera(24, 1, 0.1, 60);
  cam.position.copy(mid).add(new THREE.Vector3(0, rise * size, away * size)); cam.lookAt(mid); st.draw(cam, 256, 256); st.scene.remove(rig.root); }"""
# portraits: height of the middle of the picture above the neck, distance, angle, height of the camera (lower looks under hats), a backdrop that contrasts with the figure
FACES = {
    "minion1": (0.12, 2.6, 0.3, 0, 0x3a5a78), "minion2": (0.22, 2.8, 0.3, 0, 0x6a4a28), "minion3": (0.2, 3.0, 0.3, 0, 0x4a2a6a),
    "rogue1": (0.2, 3.0, 0.3, 0, 0x7a3a20), "rogue2": (0.2, 3.0, 0.3, 0, 0x2c2838), "rogue3": (0.2, 3.0, 0.3, 0, 0x7a68b0),
    "warrior1": (0.2, 3.0, 0.3, 0, 0x2a5a5a), "warrior2": (0.14, 2.7, 0.3, 0, 0x5a2a34), "warrior3": (0.2, 3.0, 0.3, 0, 0xa09888),
    "mage1": (0.2, 3.0, 0.3, 0, 0x4a2a5a), "mage2": (0.14, 2.6, 0.3, 0, 0x2a3a2a), "mage3": (0.14, 2.6, 0.3, 0, 0x3a4a8a),
    "wraith1": (0.2, 3.0, 0.3, 0, 0x1e2a5a), "wraith2": (0.2, 3.0, 0.3, 0, 0x4a2058), "wraith3": (0.2, 3.0, 0.3, 0, 0x1c3a3a),
    "boss1": (0.2, 3.0, 0.3, 0, 0x8a8f98), "boss2": (0.2, 3.0, 0.3, -0.3, 0x6a1a3a), "boss3": (0.2, 3.0, 0.3, 0, 0x2a2a6a),
    "boss4": (0.2, 3.0, 0.3, -0.3, 0x5a88a0), "boss5": (0.2, 3.1, 0.3, 0, 0x6a1420),
    "crusader": (0.2, 2.75, 0.3, 0.1, 0x4a2a34),
    "barbarian": (0.2, 2.75, 0.3, 0.1, 0x5a3a24),
    "sorceress": (0.2, 2.75, 0.3, 0.1, 0x1e3a5a),
    "amazon": (0.2, 2.75, 0.3, 0.1, 0x2a4a3a),
    "druid": (0.2, 2.75, 0.3, 0.1, 0x4a3020),
    "necromancer": (0.2, 2.75, 0.3, 0.1, 0x3a2448),
    "hunter": (0.2, 2.75, 0.3, 0.1, 0x6a5230),
    "assassin": (0.2, 2.75, 0.3, 0.1, 0x5a5a68),
    "monk": (0.2, 2.75, 0.3, 0.1, 0x24424a),
    "artificer": (0.2, 2.75, 0.3, 0.1, 0x2c3a5c),
}
FIELD = """async (ids) => { const { app, world } = __td; await app.enemies.fetch(ids); app.start(); app.hud.root.style.display = 'none';
  let n = 0; const put = (id, x, z) => { const def = __td.ENEMIES[id]; app.enemies.spawn({ id: 90000 + n++, def, hp: 1, maxHp: 1, shield: def.shield ? 1 : 0, maxShield: def.shield ? 1 : 0, speed: def.speed, x, z, dx: 0.35, dz: 0.94, emerge: 0, emergeTotal: 1,
    slow: 0, slowT: 0, freezeT: 0, stunT: 0, burnT: 0, poison: [], castT: 0 }, false); };
  const boss = ids.filter((i) => i.startsWith('boss')), rest = ids.filter((i) => !i.startsWith('boss'));
  rest.forEach((id, i) => put(id, -9 + (i % 5) * 3.6, -3 + Math.floor(i / 5) * 3.8)); boss.forEach((id, i) => put(id, -13 + i * 6, 10.5)); }"""


async def main() -> None:
    base, mode, *rest = sys.argv[1:]
    async with async_playwright() as p:
        browser = await p.chromium.launch(channel="chromium", headless=True, args=ARGS)
        page = await browser.new_page(viewport={"width": W, "height": H})
        page.on("pageerror", lambda e: print("pageerror:", e))
        page.on("console", lambda m: print(m.type, m.text[:300]) if m.type == "error" else None)
        await page.goto(f"{base}/?q=high")
        await page.wait_for_function("window.__td && window.__td.ready()", timeout=60000)
        ids = await page.evaluate("Object.keys(__td.ENEMIES)")
        # tiers side by side: kind by kind for the pictures of the bodies
        ids = [i for t in "123" for i in ids if i.endswith(t) and not i.startswith("boss")] + [i for i in ids if i.startswith("boss")]

        async def shoot(js: str, arg, size=(W, H)) -> Image.Image:
            for _ in range(2):  # the first drawing of a model may still wait for its shaders
                await page.evaluate(js, arg)
                await page.wait_for_timeout(350)
            return Image.open(io.BytesIO(await page.screenshot(clip={"x": 0, "y": 0, "width": size[0], "height": size[1]}))).convert("RGB")

        if mode == "field":
            await page.evaluate(FIELD, rest[1:] or ids)
            shots = []
            for v in ({"x": -0.7, "z": 0.2, "dist": 52}, {"x": -2, "z": 3.5, "dist": 28}):
                await page.evaluate("(v) => __td.app.camera.set({ yaw: 0, pitch: 0.84, ...v }, true)", v)
                await page.wait_for_timeout(900)
                shots.append(Image.open(io.BytesIO(await page.screenshot())).convert("RGB"))
        else:
            await page.evaluate(STUDIO)
            if mode == "faces":
                (ROOT / "public/icons").mkdir(exist_ok=True)
                for i in rest or [*ids, *HEROES[:-1]]:
                    (await shoot(FACE, [i, *FACES[i]], (256, 256))).resize((96, 96), Image.LANCZOS).save(ROOT / f"public/icons/{i}.webp", quality=86)
                await browser.close()
                return
            js, names = (ENEMIES, rest[1:] or ids) if mode == "enemies" else (HERO, rest[1:] or HEROES) if mode == "heroes" else (TOWER, rest[1:] or TOWERS)
            shots = [await shoot(js, [names, right]) for right in (False, True)]
        sheet = Image.new("RGB", (W, H * 2))
        for n, s in enumerate(shots):
            sheet.paste(s, (0, n * H))
        sheet.save(rest[0])
        await browser.close()


asyncio.run(main())
