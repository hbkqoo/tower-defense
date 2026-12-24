// Downloads the CC0 source assets into assets_src/ (git-ignored). Usage: node tools/fetch_assets.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = 'assets_src';
const PACKS = [
  'KayKit-Character-Pack-Skeletons-1.0',
  'KayKit-Character-Pack-Adventures-1.0',
  'KayKit-Dungeon-Remastered-1.0',
  'KayKit-Halloween-Bits-1.0',
  'KayKit-Medieval-Hexagon-Pack-1.0',
];
const TEXTURES = ['cobblestone_floor_08', 'forest_ground_04', 'brown_mud', 'forest_leaves_04', 'large_grey_tiles', 'large_floor_tiles_02', 'marble_01', 'slab_tiles'];

mkdirSync(join(SRC, 'textures'), { recursive: true });
for (const pack of PACKS) {
  if (existsSync(join(SRC, pack))) continue;
  console.log('clone', pack);
  execFileSync('git', ['-c', 'core.longpaths=true', 'clone', '-q', '--depth', '1', `https://github.com/KayKit-Game-Assets/${pack}.git`, join(SRC, pack)], { stdio: 'inherit' });
}
await Promise.all(TEXTURES.flatMap((name) => ['diff', 'nor_gl', 'arm'].map(async (map) => {
  const file = `${name}_${map}_1k.jpg`;
  const out = join(SRC, 'textures', file);
  if (existsSync(out)) return;
  const res = await fetch(`https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/${name}/${file}`);
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  writeFileSync(out, Buffer.from(await res.arrayBuffer()));
  console.log('texture', file);
})));
