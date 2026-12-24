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
  Rogue: ['Adventures', ['Knife', 'Knife_Offhand', '1H_Crossbow', '2H_Crossbow', 'Throwable']],
  Barbarian: ['Adventures', ['1H_Axe_Offhand', 'Barbarian_Round_Shield', '1H_Axe', '2H_Axe', 'Mug']],
  Mage: ['Adventures', ['Spellbook', 'Spellbook_open', '1H_Wand', '2H_Staff']],
  Knight: ['Adventures', ['1H_Sword_Offhand', 'Badge_Shield', 'Rectangle_Shield', 'Round_Shield', 'Spike_Shield', '1H_Sword', '2H_Sword']],
};
const CLIPS = ['Walking_A', 'Walking_B', 'Walking_C', 'Walking_D_Skeletons', 'Running_A', 'Running_C', 'Idle', 'Idle_Combat', 'Hit_A', 'Hit_B',
  'Death_A', 'Death_B', 'Death_C_Skeletons', 'Death_C_Skeletons_Resurrect', 'Spawn_Ground_Skeletons', 'Spawn_Ground', 'Spellcast_Summon', 'Spellcast_Raise',
  'Taunt', 'Taunt_Longer', 'Block_Hit', '2H_Melee_Attack_Chop', '1H_Melee_Attack_Chop', '2H_Melee_Attack_Spin', 'Cheer',
  '2H_Ranged_Aiming', '2H_Ranged_Shoot', '2H_Ranged_Shooting', '2H_Ranged_Reload', '1H_Ranged_Aiming', '1H_Ranged_Shoot', 'Throw', 'Spellcast_Shoot', 'Spellcasting', 'Spellcast_Long',
  '2H_Melee_Idle', 'Unarmed_Idle', 'Idle_B', 'Running_B', 'Dualwield_Melee_Attack_Chop', '1H_Melee_Attack_Slice_Diagonal'];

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
    'tree_dead_small', 'floor_dirt_grave',
    'pumpkin_orange', 'pumpkin_orange_jackolantern', 'pumpkin_orange_small', 'pumpkin_yellow', 'pumpkin_yellow_jackolantern', 'pumpkin_yellow_small', 'tree_pine_orange_large',
    'tree_pine_orange_medium', 'tree_pine_orange_small', 'tree_pine_yellow_large', 'tree_pine_yellow_medium', 'tree_pine_yellow_small', 'tree_dead_large_decorated', 'bench',
    'bench_decorated', 'lantern_hanging', 'plaque', 'candle_thin', 'fence_gate', 'fence_seperate', 'fence_seperate_broken', 'floor_dirt', 'floor_dirt_small', 'path_A', 'path_B',
    'path_C', 'path_D'],
  Dungeon: ['pillar_decorated', 'column', 'floor_foundation_allsides', 'rubble_large', 'rubble_half', 'torch_lit', 'torch_mounted', 'wall_broken', 'wall_cracked', 'wall_arched',
    'wall_archedwindow_open', 'wall_pillar', 'banner_patternA_red', 'banner_thin_red', 'floor_tile_large', 'floor_tile_small_broken_A',
    'wall', 'wall_corner', 'wall_doorway', 'wall_half', 'wall_endcap', 'wall_gated', 'wall_window_open', 'wall_window_closed', 'wall_sloped', 'wall_Tsplit', 'wall_corner_small',
    'pillar', 'barrier', 'barrier_half', 'barrier_column', 'barrier_corner', 'banner_red', 'banner_patternB_red', 'banner_patternC_red', 'banner_triple_red', 'banner_shield_red',
    'banner_white', 'banner_thin_white', 'banner_patternA_white', 'banner_triple_white', 'banner_green', 'banner_thin_green', 'torch', 'chest', 'chest_gold', 'coin_stack_large',
    'coin_stack_medium', 'coin_stack_small', 'floor_tile_small', 'floor_tile_small_decorated', 'floor_tile_large_rocks', 'floor_tile_big_grate', 'floor_tile_big_spikes',
    'floor_tile_small_broken_B', 'floor_tile_small_weeds_A', 'floor_tile_small_weeds_B', 'floor_dirt_large_rocky', 'stairs', 'stairs_wide', 'stairs_walled', 'stairs_narrow',
    'table_long_broken', 'table_medium_broken', 'chair', 'barrel_large', 'barrel_small', 'barrel_small_stack', 'box_large', 'box_stacked', 'crates_stacked', 'keg', 'candle_lit',
    'candle_triple', 'candle_thin_lit', 'sword_shield', 'sword_shield_broken', 'sword_shield_gold', 'trunk_large_A', 'trunk_medium_A', 'shelves', 'bottle_A_green',
    'bottle_B_green', 'bottle_C_green'],
  Medieval: ['building_tower_A_blue', 'building_tower_B_blue', 'building_tower_base_blue', 'building_tower_catapult_blue', 'projectile_catapult', 'rock_single_A', 'rock_single_B',
    'rock_single_C', 'rock_single_D', 'rock_single_E', 'mountain_A', 'mountain_B', 'mountain_C', 'bucket_arrows', 'weaponrack', 'flag_red',
    'building_home_A_yellow', 'building_home_B_yellow', 'building_windmill_yellow', 'building_well_yellow', 'building_church_yellow', 'building_home_A_green',
    'building_home_B_green', 'building_watermill_green', 'building_market_yellow', 'building_destroyed', 'building_scaffolding', 'building_grain', 'building_dirt',
    'building_bridge_A', 'building_bridge_B', 'building_castle_red', 'building_tower_A_red', 'building_tower_B_red', 'building_barracks_red', 'building_mine_red', 'tree_single_A',
    'tree_single_B', 'tree_single_A_cut', 'tree_single_B_cut', 'trees_A_large', 'trees_A_medium', 'trees_A_small', 'trees_A_cut', 'trees_B_large', 'trees_B_medium',
    'trees_B_small', 'trees_B_cut', 'hills_A', 'hills_B', 'hills_C', 'hill_single_A', 'hill_single_B', 'hill_single_C', 'waterlily_A', 'waterlily_B', 'waterplant_A',
    'waterplant_B', 'waterplant_C', 'fence_wood_straight', 'fence_wood_straight_gate', 'fence_stone_straight', 'fence_stone_straight_gate', 'wall_straight', 'wall_straight_gate',
    'wall_corner_A_outside', 'wall_corner_B_outside', 'barrel', 'crate_A_big', 'crate_A_small', 'crate_open', 'crate_long_A', 'ladder', 'sack', 'tent', 'target', 'wheelbarrow',
    'pallet', 'resource_lumber', 'resource_stone', 'flag_blue', 'flag_green', 'flag_yellow'],
  Skeletons: ['Skeleton_Axe', 'Skeleton_Blade', 'Skeleton_Shield_Large_A', 'Skeleton_Shield_Small_A', 'Skeleton_Staff', 'Skeleton_Arrow',
    'Skeleton_Crossbow', 'Skeleton_Quiver', 'Skeleton_Shield_Large_B', 'Skeleton_Shield_Small_B', 'Skeleton_Arrow_Broken'],
  Adventures: ['crossbow_2handed', 'arrow', 'sword_2handed',
    'axe_1handed', 'axe_2handed', 'smokebomb', 'staff', 'wand', 'spellbook_open', 'spellbook_closed', 'dagger', 'sword_1handed', 'sword_2handed_color', 'shield_round',
    'shield_round_barbarian', 'shield_round_color', 'shield_spikes', 'shield_spikes_color', 'shield_square', 'shield_square_color', 'shield_badge', 'shield_badge_color', 'quiver',
    'crossbow_1handed', 'arrow_bundle'],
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
