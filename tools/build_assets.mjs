// Builds public/ assets from assets_src/. Usage: node tools/build_assets.mjs
import { copyFileSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, mergeDocuments, prune, resample, unpartition } from '@gltf-transform/functions';

const SRC = 'assets_src';
const OUT = 'public/models';
function dropAnimation(a) {
  for (const x of [...a.listChannels(), ...a.listSamplers()]) x.dispose();
  a.dispose();
}
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
mkdirSync(OUT, { recursive: true });
mkdirSync('public/textures', { recursive: true });

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.name === '.git' ? [] : e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);
}
const index = {};
for (const pack of readdirSync(SRC).filter((d) => d.startsWith('KayKit'))) {
  const key = pack.match(/Skeletons|Adventures|Dungeon|Halloween|Medieval/)[0];
  index[key] = {};
  for (const f of walk(join(SRC, pack))) if (/\.(glb|gltf)$/.test(f)) index[key][basename(f).split('.')[0]] = f;
}
function source(pack, name) {
  const f = index[pack]?.[name];
  if (!f) throw new Error(`missing source model ${pack}/${name}`);
  return f;
}

// ---- characters: mesh + skin only, animations live in anims.glb (every KayKit character shares one rig)
const CHARACTERS = {
  Skeleton_Minion: ['Skeletons', []],
  Skeleton_Rogue: ['Skeletons', []],
  Skeleton_Warrior: ['Skeletons', []],
  Skeleton_Mage: ['Skeletons', []],
  Rogue_Hooded: ['Adventures', ['Knife', 'Knife_Offhand', '1H_Crossbow', '2H_Crossbow', 'Throwable']],
  Knight: ['Adventures', ['1H_Sword_Offhand', 'Badge_Shield', 'Rectangle_Shield', 'Round_Shield', 'Spike_Shield', '1H_Sword', '2H_Sword']],
};
const CLIPS = ['Walking_A', 'Walking_B', 'Walking_C', 'Walking_D_Skeletons', 'Running_A', 'Running_C', 'Idle', 'Idle_Combat', 'Hit_A', 'Hit_B',
  'Death_A', 'Death_B', 'Death_C_Skeletons', 'Death_C_Skeletons_Resurrect', 'Spawn_Ground_Skeletons', 'Spawn_Ground', 'Spellcast_Summon', 'Spellcast_Raise',
  'Taunt', 'Taunt_Longer', 'Block_Hit', '2H_Melee_Attack_Chop', '1H_Melee_Attack_Chop', '2H_Melee_Attack_Spin', 'Cheer'];

for (const [name, [pack, drop]] of Object.entries(CHARACTERS)) {
  const doc = await io.read(source(pack, name));
  doc.getRoot().listAnimations().forEach(dropAnimation);
  for (const node of doc.getRoot().listNodes()) if (drop.includes(node.getName())) node.dispose();
  await doc.transform(prune({ keepLeaves: true }), dedup());
  await io.write(join(OUT, `${name}.glb`), doc);
}
{
  const doc = await io.read(source('Skeletons', 'Skeleton_Warrior'));
  const have = new Set(doc.getRoot().listAnimations().map((a) => a.getName()));
  const missing = CLIPS.filter((c) => !have.has(c));
  if (missing.length) throw new Error(`missing clips: ${missing}`);
  for (const a of doc.getRoot().listAnimations()) if (!CLIPS.includes(a.getName())) dropAnimation(a);
  for (const n of doc.getRoot().listNodes()) { n.setMesh(null); n.setSkin(null); }
  await doc.transform(resample(), prune({ keepLeaves: true }), dedup());
  await io.write(join(OUT, 'anims.glb'), doc);
}

// ---- props: one file, one texture per pack
const PROPS = {
  Halloween: ['arch', 'arch_gate', 'bone_A', 'bone_B', 'bone_C', 'candle', 'candle_melted', 'candle_triple', 'coffin', 'coffin_decorated', 'crypt', 'fence', 'fence_broken',
    'fence_pillar', 'fence_pillar_broken', 'grave_A', 'grave_A_destroyed', 'grave_B', 'gravemarker_A', 'gravemarker_B', 'gravestone', 'lantern_standing', 'pillar',
    'plaque_candles', 'post', 'post_lantern', 'post_skull', 'ribcage', 'shrine', 'shrine_candles', 'skull', 'skull_candle', 'tree_dead_large', 'tree_dead_medium',
    'tree_dead_small', 'floor_dirt_grave'],
  Dungeon: ['pillar_decorated', 'column', 'floor_foundation_allsides', 'rubble_large', 'rubble_half', 'torch_lit', 'torch_mounted', 'wall_broken', 'wall_cracked', 'wall_arched',
    'wall_archedwindow_open', 'wall_pillar', 'banner_patternA_red', 'banner_thin_red', 'floor_tile_large', 'floor_tile_small_broken_A'],
  Medieval: ['building_tower_A_blue', 'building_tower_B_blue', 'building_tower_base_blue', 'building_tower_catapult_blue', 'projectile_catapult', 'rock_single_A', 'rock_single_B',
    'rock_single_C', 'rock_single_D', 'rock_single_E', 'mountain_A', 'mountain_B', 'mountain_C', 'bucket_arrows', 'weaponrack', 'flag_red'],
  Skeletons: ['Skeleton_Axe', 'Skeleton_Blade', 'Skeleton_Shield_Large_A', 'Skeleton_Shield_Small_A', 'Skeleton_Staff', 'Skeleton_Arrow'],
  Adventures: ['crossbow_2handed', 'arrow', 'sword_2handed'],
};
{
  let target = null;
  let scene = null;
  for (const [pack, names] of Object.entries(PROPS)) for (const name of names) {
    const doc = await io.read(source(pack, name));
    const root = doc.createNode(`${pack}/${name}`);
    for (const s of doc.getRoot().listScenes()) { for (const c of s.listChildren()) root.addChild(c); s.dispose(); }
    doc.createScene('props').addChild(root);
    if (!target) { target = doc; scene = doc.getRoot().listScenes()[0]; continue; }
    mergeDocuments(target, doc);
    for (const s of target.getRoot().listScenes()) if (s !== scene) { for (const c of s.listChildren()) scene.addChild(c); s.dispose(); }
  }
  target.getRoot().setDefaultScene(scene);
  await target.transform(dedup(), prune({ keepLeaves: true }), unpartition());
  await io.write(join(OUT, 'props.glb'), target);
  console.log('props', scene.listChildren().length, 'textures', target.getRoot().listTextures().length, 'materials', target.getRoot().listMaterials().map((m) => m.getName()));
}
for (const f of readdirSync(join(SRC, 'textures'))) copyFileSync(join(SRC, 'textures', f), join('public/textures', f));

let total = 0;
for (const dir of [OUT, 'public/textures']) for (const f of readdirSync(dir)) { const s = statSync(join(dir, f)).size; total += s; console.log((s / 1024).toFixed(0).padStart(7), 'KB', f); }
console.log('total', (total / 1048576).toFixed(1), 'MB');
