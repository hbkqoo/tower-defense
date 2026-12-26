"""Download CC0 sounds, mix them into the game's effects and write public/audio/*.mp3.
Every page is checked for its CC0 licence before anything is taken from it.
usage: python -I tools/build_audio.py [effect ...]      (needs ffmpeg; downloads are kept in assets_src/audio)"""
import pathlib
import re
import subprocess
import sys
import time
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "assets_src" / "audio"
OUT = ROOT / "public" / "audio"
UA = {"User-Agent": "Mozilla/5.0 (game asset fetch)"}
OGA = "https://opengameart.org"

# opengameart.org page -> file
PACKS = {
    "rpg": ("80-cc0-rpg-sfx", "80-CC0-RPG-SFX_0.zip"), "creature": ("80-cc0-creature-sfx", "80-CC0-creature-SFX_0.zip"),
    "sfx": ("100-cc0-sfx-2", "sfx_100_v2.zip"), "fall": ("75-cc0-breaking-falling-hit-sfx", "sfx_breaking_and_falling.zip"),
    "shrine": ("dark-shrine-loop", "qubodup-yd-DarkShrineLoop-OpenGameArt.ogg"), "pursuit": ("determined-pursuit-epic-orchestra-loop", "determined_pursuit_loop.wav"),
}
# freesound.org sound ids (public preview files)
FREESOUND = {"crossbow": 249810, "fireball": 431174, "boom": 251759, "icespell": 880760, "thunder": 840628, "horn": 473601, "bell": 329324, "fanfare": 878608, "wind": 591664}

# effect -> layers of (source, pitch, gain, filters), length in seconds, filters on the mix
MIX = {
    "click": ([("sfx/switch_01", 1, 1, "")], 0.25, ""),
    "build": ([("rpg/stones_01", 0.8, 1, ""), ("sfx/wood_hit_02", 0.85, 0.9, ""), ("rpg/stones_04", 0.7, 0.6, "adelay=180")], 1.1, ""),
    "upgrade": ([("rpg/item_gem_04", 0.8, 0.8, ""), ("rpg/metal_02", 0.7, 0.5, ""), ("rpg/stones_01", 0.75, 0.5, "")], 1.4, "aecho=0.8:0.5:90|170:0.3|0.18"),
    "sell": ([("rpg/item_coins_04", 1, 1, ""), ("rpg/stones_02", 0.8, 0.5, "")], 1.5, ""),
    "bolt": ([("fs/crossbow", 1.15, 1, "highpass=f=180,silenceremove=start_periods=1:start_threshold=-34dB"), ("sfx/air_03", 1.1, 0.25, "")], 0.45, ""),
    "heavybolt": ([("fs/crossbow", 0.7, 1, "highpass=f=110,silenceremove=start_periods=1:start_threshold=-34dB"), ("sfx/metal_hit_01", 0.8, 0.6, "")], 0.9, "bass=g=5:f=110"),
    "catapult": ([("sfx/wood_hit_03", 0.75, 1, ""), ("sfx/air_03", 0.6, 0.8, "adelay=70")], 0.8, ""),
    "explosion": ([("fs/fireball", 1, 1, ""), ("fall/rock_breaking_01", 0.7, 0.45, "")], 1.1, "bass=g=4:f=90"),
    "meteor": ([("fs/boom", 0.85, 1, "silenceremove=start_periods=1:start_threshold=-30dB"), ("fs/fireball", 0.75, 0.8, ""), ("fall/rock_breaking_02", 0.6, 0.5, "adelay=60")], 2.6, "bass=g=4:f=80"),
    "ice": ([("sfx/glass_04", 1.1, 0.8, ""), ("rpg/spell_02", 1.2, 0.35, "")], 0.5, "aecho=0.8:0.4:60:0.25"),
    "freeze": ([("fs/icespell", 1, 1, ""), ("fall/glass_breaking_03", 0.9, 0.35, "")], 1.6, ""),
    "lightning": ([("fs/thunder", 1.7, 1, "silenceremove=start_periods=1:start_threshold=-22dB,highpass=f=500")], 0.6, ""),
    "smite": ([("fs/thunder", 1, 1, "silenceremove=start_periods=1:start_threshold=-22dB")], 3.4, "bass=g=4:f=80"),
    "bones": ([("rpg/stones_03", 1.25, 0.8, ""), ("rpg/item_wood_02", 1.2, 1, ""), ("rpg/item_wood_01", 1.4, 0.6, "adelay=140")], 0.9, "highpass=f=250"),
    "ghost": ([("creature/breath", 0.7, 1, ""), ("creature/scream_02", 0.6, 0.18, "lowpass=f=1800")], 1.7, "aecho=0.8:0.6:140|290:0.45|0.3"),
    "shield": ([("sfx/metal_hit_01", 0.8, 1, ""), ("fall/breaking_01", 0.8, 0.6, "")], 1.1, ""),
    "cast": ([("rpg/spell_01", 0.8, 1, "")], 1.6, "aecho=0.8:0.6:120|260:0.45|0.3"),
    "roar": ([("creature/monster_07", 0.85, 0.8, ""), ("rpg/creature_roar_02", 0.8, 0.8, ""), ("rpg/creature_roar_03", 0.75, 1, "adelay=90")], 3.2, "aecho=0.8:0.6:180|380:0.45|0.3,bass=g=3:f=90"),
    "leak": ([("fs/bell", 0.8, 1, "silenceremove=start_periods=1:start_threshold=-26dB"), ("sfx/air_01", 0.6, 0.4, "")], 2.8, ""),
    "horn": ([("fs/horn", 1.45, 1, "silenceremove=start_periods=1:start_threshold=-30dB")], 4.2, "lowpass=f=5000"),
    "win": ([("fs/fanfare", 1, 1, "")], 5, ""),
    "lose": ([("fs/bell", 0.6, 1, "silenceremove=start_periods=1:start_threshold=-26dB"), ("fs/horn", 0.6, 0.5, "adelay=300")], 7, "lowpass=f=4500"),
    "musket": ([("fs/boom", 2.1, 1, "silenceremove=start_periods=1:start_threshold=-30dB,highpass=f=200"), ("fs/thunder", 2.3, 0.55, "silenceremove=start_periods=1:start_threshold=-22dB,highpass=f=1100"), ("sfx/switch_02", 1.2, 0.4, "")], 0.75, "aecho=0.8:0.35:70|150:0.22|0.12"),
    "volley": ([("fs/boom", 2.2, 0.8, "silenceremove=start_periods=1:start_threshold=-30dB,highpass=f=200"), ("fs/boom", 1.95, 0.8, "silenceremove=start_periods=1:start_threshold=-30dB,highpass=f=200,adelay=75"), ("fs/boom", 2.35, 0.8, "silenceremove=start_periods=1:start_threshold=-30dB,highpass=f=200,adelay=140"), ("fs/thunder", 2.2, 0.5, "silenceremove=start_periods=1:start_threshold=-22dB,highpass=f=1100")], 1, "aecho=0.8:0.35:80|170:0.22|0.12"),
    "marksman": ([("fs/boom", 1.55, 1, "silenceremove=start_periods=1:start_threshold=-30dB,highpass=f=120"), ("fs/thunder", 1.9, 0.7, "silenceremove=start_periods=1:start_threshold=-22dB,highpass=f=1100")], 1.5, "aecho=0.8:0.5:130|290:0.3|0.18"),
    "cannon": ([("fs/boom", 1.3, 1, "silenceremove=start_periods=1:start_threshold=-30dB"), ("sfx/metal_hit_02", 0.55, 0.4, "")], 1.3, "bass=g=4:f=90"),
    "siege": ([("fs/boom", 0.95, 1, "silenceremove=start_periods=1:start_threshold=-30dB"), ("sfx/metal_hit_02", 0.4, 0.5, ""), ("fall/rock_breaking_03", 0.6, 0.4, "adelay=80")], 2.2, "bass=g=5:f=75"),
    "axe": ([("sfx/air_03", 0.85, 1, ""), ("rpg/blade_02", 0.8, 0.5, "")], 0.5, ""),
    "axehit": ([("rpg/blade_01", 0.8, 0.7, ""), ("fall/hit_03", 0.9, 1, "")], 0.4, ""),
    "flask": ([("sfx/glass_05", 0.9, 0.9, ""), ("rpg/creature_slime_02", 0.8, 0.8, "adelay=60"), ("sfx/air_01", 1.4, 0.3, "adelay=80")], 0.9, ""),
    "plague": ([("creature/burble_01", 0.7, 1, ""), ("rpg/creature_slime_03", 0.7, 0.7, "adelay=70")], 1, "lowpass=f=3500"),
    "arcane": ([("rpg/spell_02", 1.35, 1, ""), ("rpg/item_gem_02", 1.3, 0.35, "")], 0.6, "aecho=0.8:0.4:70:0.25"),
    "arcanehit": ([("rpg/item_gem_01", 0.9, 0.8, ""), ("sfx/glass_02", 0.8, 0.5, "")], 0.5, "aecho=0.8:0.4:60:0.25"),
    "beam": ([("rpg/spell_01", 1.5, 1, ""), ("rpg/item_gem_03", 0.5, 0.3, "")], 1, "tremolo=f=14:d=0.35"),
    "skill": ([("fs/fireball", 0.65, 1, ""), ("rpg/spell_fire_03", 0.7, 0.7, "")], 1.6, "aecho=0.8:0.5:120|240:0.3|0.2"),
    "skillhit": ([("fs/boom", 0.9, 1, "silenceremove=start_periods=1:start_threshold=-30dB"), ("fs/fireball", 0.8, 0.9, ""), ("fs/bell", 1.2, 0.35, "silenceremove=start_periods=1:start_threshold=-26dB")], 2.8, "bass=g=4:f=80"),
    "guard": ([("fs/bell", 1.35, 0.8, "silenceremove=start_periods=1:start_threshold=-26dB"), ("sfx/metal_hit_01", 0.6, 0.8, ""), ("fs/boom", 1.5, 0.45, "silenceremove=start_periods=1:start_threshold=-30dB")], 1.9, "aecho=0.8:0.4:110:0.25"),
    "blade": ([("rpg/blade_01", 1.15, 0.8, ""), ("sfx/metal_hit_01", 1.25, 0.35, "")], 0.4, ""),
    "fallen": ([("fall/hit_03", 0.7, 1, ""), ("sfx/metal_hit_02", 0.8, 0.35, "adelay=60"), ("creature/breath", 1.1, 0.5, "")], 0.9, ""),
    "march": ([("fs/horn", 2.1, 0.55, "silenceremove=start_periods=1:start_threshold=-30dB,atrim=0:0.7"), ("sfx/metal_hit_01", 0.9, 0.3, "adelay=120")], 1, "lowpass=f=4500,aecho=0.8:0.4:110:0.25"),
    "loot": ([("rpg/lock_02", 0.7, 0.7, ""), ("rpg/item_gem_03", 0.7, 0.8, "adelay=160"), ("rpg/item_coins_02", 0.9, 0.55, "adelay=240"), ("rpg/item_gem_01", 1.1, 0.6, "adelay=380")], 1.8, "aecho=0.8:0.5:130|260:0.3|0.2"),
    # the beats lie at 0, 0.3, 0.45 and 0.75 seconds, as BEATS in src/render/skills.ts
    "drum": ([("fs/boom", 1, 1, "silenceremove=start_periods=1:start_threshold=-30dB,atrim=0:0.55,afade=t=out:st=0.08:d=0.45,lowpass=f=520"), ("fs/boom", 1, 0.62, "silenceremove=start_periods=1:start_threshold=-30dB,atrim=0:0.55,afade=t=out:st=0.08:d=0.45,lowpass=f=430,adelay=300"), ("fs/boom", 1, 0.62, "silenceremove=start_periods=1:start_threshold=-30dB,atrim=0:0.55,afade=t=out:st=0.08:d=0.45,lowpass=f=430,adelay=450"), ("fs/boom", 1, 1, "silenceremove=start_periods=1:start_threshold=-30dB,atrim=0:0.55,afade=t=out:st=0.08:d=0.45,lowpass=f=520,adelay=750"), ("sfx/wood_hit_03", 0.6, 0.7, ""), ("sfx/wood_hit_03", 0.6, 0.4, "adelay=180"), ("sfx/wood_hit_03", 0.6, 0.4, "adelay=270"), ("sfx/wood_hit_03", 0.6, 0.7, "adelay=450")], 1.7, "bass=g=6:f=85,aecho=0.8:0.35:120:0.2"),
}
LOOPS = {"wind": ("fs/wind", -27, "96k"), "music": ("shrine", -20, "112k"), "boss": ("pursuit", -17, "128k")}


def get(url: str) -> bytes:
    for attempt in range(5):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read()
        except urllib.error.HTTPError as e:
            if e.code != 429 or attempt == 4:
                raise
            time.sleep(6 * (attempt + 1))
    raise RuntimeError(url)


def fetch_pack(item: tuple[str, tuple[str, str]]) -> None:
    key, (page, name) = item
    target = SRC / name
    if not target.exists():
        html = get(f"{OGA}/content/{page}").decode("utf-8", "replace")
        licences = set(re.findall(r"license-name'>([^<]+)", html))
        if licences != {"CC0"}:
            raise SystemExit(f"{page}: licence is {licences}, not CC0")
        target.write_bytes(get(f"{OGA}/sites/default/files/{name}"))
    if name.endswith(".zip") and not (SRC / key).exists():
        with zipfile.ZipFile(target) as z:
            for n in z.namelist():
                if n.endswith(".ogg"):  # flatten, and drop the pack prefix
                    (SRC / key).mkdir(exist_ok=True)
                    (SRC / key / re.sub(r"^(sfx100v2|bfh1)_", "", pathlib.PurePosixPath(n).name)).write_bytes(z.read(n))


def fetch_freesound() -> None:
    (SRC / "fs").mkdir(exist_ok=True)
    for key, sid in FREESOUND.items():
        target = SRC / "fs" / f"{key}.mp3"
        if target.exists():
            continue
        html = get(f"https://freesound.org/s/{sid}/").decode("utf-8", "replace")
        if not re.search(r"creativecommons\.org/publicdomain/zero/1\.0", html):
            raise SystemExit(f"freesound {sid} ({key}) is not CC0")
        author = re.search(r"/people/([^/\"]+)/sounds/" + str(sid), html)
        title = re.search(r'property="og:title" content="([^"]+)', html)
        target.write_bytes(get(re.search(r"https://cdn\.freesound\.org/previews/\d+/\d+_\d+-hq\.mp3", html).group(0)))
        print(f"| {key} | {title.group(1) if title else '?'} | {author.group(1) if author else '?'} | https://freesound.org/s/{sid}/ |", flush=True)
        time.sleep(1.5)


def path_of(source: str) -> str:
    if source in PACKS:
        return str(SRC / PACKS[source][1])
    p = SRC / f"{source}.{'mp3' if source.startswith('fs/') else 'ogg'}"
    if not p.exists():
        raise SystemExit(f"missing source {p}")
    return str(p)


def ffmpeg(*args: str) -> None:
    r = subprocess.run(["ffmpeg", "-v", "error", "-y", *args], capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode:
        raise SystemExit(r.stderr)


def mix(name: str) -> None:
    layers, length, master = MIX[name]
    graph = []
    for i, (_, pitch, gain, extra) in enumerate(layers):
        chain = ["aresample=44100", "aformat=channel_layouts=mono"] + ([extra] if extra else []) + [f"asetrate={int(44100 * pitch)}", "aresample=44100", f"volume={gain}"]
        graph.append(f"[{i}:a]{','.join(chain)}[l{i}]")
    joined = "".join(f"[l{i}]" for i in range(len(layers)))
    fade = min(0.5, length * 0.35)
    end = ",".join(x for x in [f"amix=inputs={len(layers)}:normalize=0:duration=longest", "apad", "highpass=f=45", master, f"atrim=0:{length}", f"afade=t=out:st={length - fade}:d={fade}"] if x)
    raw = SRC / f"_{name}.wav"
    ffmpeg(*[a for s, *_ in layers for a in ("-i", path_of(s))], "-filter_complex", ";".join(graph) + f";{joined}{end}[o]", "-map", "[o]", "-c:a", "pcm_f32le", str(raw))
    peak = subprocess.run(["ffmpeg", "-i", str(raw), "-af", "astats=measure_perchannel=none", "-f", "null", "-"], capture_output=True, text=True, encoding="utf-8", errors="replace").stderr
    gain = -2.5 - float(re.search(r"Peak level dB: (-?[\d.]+)", peak).group(1))
    ffmpeg("-i", str(raw), "-af", f"volume={gain}dB", "-ac", "1", "-b:a", "96k", str(OUT / f"{name}.mp3"))
    raw.unlink()


def loop(name: str) -> None:
    source, lufs, rate = LOOPS[name]
    chain = f"loudnorm=I={lufs}:TP=-2:LRA=11,aresample=44100"
    ffmpeg("-i", path_of(source), "-af", chain, "-ac", "2", "-b:a", rate, str(OUT / f"{name}.mp3"))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    SRC.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    if sys.argv[1:]:
        with ThreadPoolExecutor(6) as pool:
            list(pool.map(mix, sys.argv[1:]))
        raise SystemExit
    with ThreadPoolExecutor(6) as pool:
        jobs = [pool.submit(fetch_pack, i) for i in PACKS.items()] + [pool.submit(fetch_freesound)]
        for j in jobs:
            j.result()
        list(pool.map(mix, MIX))
        list(pool.map(loop, LOOPS))
    print(f"{len(list(OUT.glob('*.mp3')))} files, {sum(p.stat().st_size for p in OUT.glob('*.mp3')) / 1e6:.1f} MB")
