import type { Game } from '../sim/game';
import { LOOT_IDS, RARITY, lootDef, type Loot, type LootId } from '../sim/loot';
import { ICON, TOWER_ICON } from './icons';

const svg = (body: string) => `<svg viewBox="0 0 32 32" aria-hidden="true">${body}</svg>`;
const line = (d: string, w = 2.4) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const full = (d: string, more = '') => `<path d="${d}" fill="currentColor" ${more}/>`;
const dark = (d: string, w = 1.8) => `<path d="${d}" fill="none" stroke="#1a1013" stroke-width="${w}" stroke-linecap="round"/>`;

const LOOT_ICON: Record<LootId, string> = {
  whetstone: svg(full('M3 22l5-5h21l-5 8H5z') + line('M9 14L26 4M23 3l4 4', 2.8)),
  stardust: svg(full('M13 4c1 7 3 9 10 10-7 1-9 3-10 10-1-7-3-9-10-10 7-1 9-3 10-10z') + full('M25 19c.5 3.500 1.500 4.500 5 5-3.500.5-4.500 1.500-5 5-.5-3.500-1.500-4.500-5-5 3.500-.5 4.500-1.500 5-5z')),
  hawkeye: svg(line('M2 16c7-10 21-10 28 0-7 10-21 10-28 0z') + '<circle cx="16" cy="16" r="5.500" fill="currentColor"/><path d="M16 12v8" stroke="#1a1013" stroke-width="2.200" stroke-linecap="round"/>'),
  clockwork: svg('<g fill="none" stroke="currentColor"><circle cx="16" cy="16" r="7" stroke-width="4"/><path d="M16 2v5M16 25v5M2 16h5M25 16h5M6.100 6.100l3.500 3.500M22.400 22.400l3.500 3.500M6.100 25.900l3.500-3.500M22.400 9.600l3.500-3.500" stroke-width="4"/></g>'),
  coffin: svg(full('M12 2h8l5 8-3 20H10L7 10z') + dark('M16 8v13M12 12.500h8', 2.4)),
  oil: svg(full('M13 3h6v4l5 8c2 7-1 14-8 14S6 22 8 15l5-8z') + dark('M16 13c-3 4-4 5.500-4 8a4 4 0 0 0 8 0c0-2.500-1-4-4-8z', 2)),
  hourglass: svg(line('M7 3h18M7 29h18', 3) + line('M9 4c0 8 7 9 7 12s-7 4-7 12M23 4c0 8-7 9-7 12s7 4 7 12', 2) + full('M11 27c1-4 3-5 5-7 2 2 4 3 5 7zM12 9h8l-4 5z')),
  mason: svg(full('M5 8l6-5 13 3-3 7-7-1-3 3z') + line('M15 13L25 28', 3.6)),
  gravedigger: svg(line('M23 3l5 5M25.500 5.500L14 17', 2.8) + full('M8 14l10 10c-3 5-9 6-15 5-1-6 0-12 5-15z')),
  chains: svg('<g fill="none" stroke="currentColor" stroke-width="3"><rect x="3" y="3" width="13" height="9" rx="4.500" transform="rotate(45 9.500 7.500)"/><rect x="10" y="11.500" width="13" height="9" rx="4.500" transform="rotate(45 16.500 16)"/><rect x="17" y="20" width="13" height="9" rx="4.500" transform="rotate(45 23.500 24.500)"/></g>'),
  quiver: svg(line('M8 29L22 9M14 30L27 12') + full('M20 12l1-8 5 3zM25 15l4-7 2 5.500z') + line('M4 26l5 4M10 27l5 4', 2)),
  powder: svg(full('M8 5h16c3 7 3 15 0 23H8C5 20 5 12 8 5z') + dark('M6 11h20M6 22h20', 2.2) + '<circle cx="16" cy="16.500" r="2.600" fill="#1a1013"/>'),
  whirl: TOWER_ICON.axe,
  frostheart: svg(full('M16 29C6 21 3 16 3 11c0-7 9-9 13-2 4-7 13-5 13 2 0 5-3 10-13 18z') + dark('M16 11v12M11 14l10 6M21 14l-10 6', 2)),
  gland: svg(full('M9 3c2 5 1 9 0 13a8 8 0 1 0 14 0c-1-4-2-8 0-13-3 3-4 6-7 6s-4-3-7-6z') + dark('M13 20a4 4 0 0 0 6 0', 2)),
  thunderhead: svg(full('M8 17a6 6 0 0 1 1-12 8 8 0 0 1 15 2 5 5 0 0 1 0 10z', 'opacity=".75"') + full('M18 13l-8 10h5l-2 7 9-11h-5l3-6z')),
  banner: svg(line('M7 30V3', 2.8) + full('M8 4h20l-5 7 5 7H8z') + dark('M15 7v8M11.500 11h7', 2)),
  scripture: svg(full('M16 7C12 4 7 4 3 5v21c4-1 9-1 13 2 4-3 9-3 13-2V5c-4-1-9-1-13 2z') + dark('M16 8v18M7 11h5M7 16h5M20 11h5M20 16h5', 1.8)),
  headhunter: svg(full('M16 3C8 3 4 8 4 15c0 4 2 6 5 7v6h14v-6c3-1 5-3 5-7 0-7-4-12-12-12z') + '<g fill="#1a1013"><circle cx="11" cy="15" r="3.200"/><circle cx="21" cy="15" r="3.200"/><path d="M16 19l-1.800 4h3.600z"/></g>'),
  resonance: ICON.link,
  saint: svg('<ellipse cx="16" cy="6" rx="9" ry="3.200" fill="none" stroke="currentColor" stroke-width="2.200"/>' + line('M16 13v15M10 18h12', 4)),
  twin: svg(line('M5 27L25 5M27 27L7 5', 3) + line('M4 21l7 7M28 21l-7 7', 2.6)),
  crown: svg(full('M3 9l7 7 6-12 6 12 7-7-3 17H6z') + dark('M7 22h18', 2)),
  wrath: svg(full('M16 2c5 8 10 12 10 18a10 10 0 0 1-20 0c0-6 5-10 10-18z') + dark('M16 11v13M12 15h8', 2.4)),
  rift: svg(line('M16 16c0-2 3-2 3 1s-6 4-7-1 5-9 11-5 3 15-6 15S3 19 6 11', 2.8)),
  corpse: svg(full('M16 1l3 8 8-5-3 9 7 3-7 3 3 9-8-5-3 8-3-8-8 5 3-9-7-3 7-3-3-9 8 5z') + '<circle cx="16" cy="16" r="3.600" fill="#1a1013"/>'),
  phoenix: svg(full('M16 9c2-3 3-5 2-8 5 3 5 7 3 10 4-1 7-3 9-7 0 8-4 14-10 16l3 9-7-6-7 6 3-9C6 18 2 12 2 4c2 4 5 6 9 7-1-2 1-4 5-2z')),
};

const icon = (id: LootId, n = 1) => `<span class="find-ico ${lootDef(id).rarity}">${LOOT_ICON[id]}${n > 1 ? `<i>${n}</i>` : ''}</span>`;

/** The three to choose from. Says how many towers get better at once, where that can be told. */
export function lootCards(g: Game): string {
  return `<div class="loot-box" role="dialog" aria-label="戰利品三選一"><h2>戰利品</h2><p>選一件帶走，這一局都有效。</p><div class="finds">${g.offer!.map((id, i) => {
    const { name, desc, rarity, kinds } = lootDef(id);
    const towers = kinds ? g.helped(id).length : 0;
    return `<button class="find ${rarity}" data-loot="${id}"><kbd>${i + 1}</kbd>${icon(id)}<span class="find-what"><small>${RARITY[rarity].name}</small><b>${name}</b><span>${id === 'coffin' ? `立刻得到 ${g.coffin} 金幣。` : desc}${towers ? `<em>現有 ${towers} 座塔變強</em>` : ''}</span></span></button>`;
  }).join('')}</div></div>`;
}

const found = (loot: Loot): [LootId, number][] => LOOT_IDS.filter((id) => loot.has(id)).map((id) => [id, loot.get(id)!]);
/** A small row of everything found so far. */
export function lootRow(loot: Loot, max: number): string {
  const all = found(loot);
  const shown = all.length > max ? all.slice(-(max - 1)) : all;
  return shown.map(([id, n]) => icon(id, n)).join('') + (shown.length < all.length ? `<b>+${all.length - shown.length}</b>` : '');
}
/** With names and what they do, for the menu. */
export function lootList(loot: Loot): string {
  return found(loot).map(([id, n]) => `<li>${icon(id)}<span><b>${lootDef(id).name}${n > 1 ? ` ×${n}` : ''}</b>${lootDef(id).desc}</span></li>`).join('');
}
