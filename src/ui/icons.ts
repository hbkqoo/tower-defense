import type { EnemyId, SkillId, TowerKind } from '../sim/config';
import type { HeroId } from '../sim/heroes';

const svg = (body: string) => `<svg viewBox="0 0 32 32" aria-hidden="true">${body}</svg>`;
export const TOWER_ICON: Record<TowerKind, string> = {
  ballista: svg('<path d="M5 12c4-6 18-6 22 0" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M5 12l11 9 11-9" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M16 4v24M12.500 8L16 3.500 19.500 8" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>'),
  musket: svg('<path d="M2.500 23.500l5-4L28 6l1.500 2.200L10.500 21.500l-2.500 5.500z" fill="currentColor"/><path d="M14 19.500l1.500 4" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M26 3l1 2M30.500 4L29 5.500" stroke="currentColor" stroke-width="1.600" stroke-linecap="round"/>'),
  cannon: svg('<path d="M4 17L22 6.500c2.500-1.200 5.500 3.800 3.200 5.500L10 23z" fill="currentColor"/><circle cx="11" cy="22" r="6" fill="#1a1013" stroke="currentColor" stroke-width="2.400"/><circle cx="11" cy="22" r="1.600" fill="currentColor"/><path d="M27.500 4.500l2-2M29 8h2" stroke="currentColor" stroke-width="1.800" stroke-linecap="round"/>'),
  axe: svg('<path d="M9 28L19 9" stroke="currentColor" stroke-width="2.800" stroke-linecap="round"/><path d="M14 9C15 4 21 2 27 5c1 6-2 11-7 12 1-3-2-7-6-8z" fill="currentColor"/>'),
  catapult: svg('<circle cx="17" cy="18" r="8" fill="currentColor"/><path d="M12 12C9 9 9 6 11 3c1 3 3 3 4 1 2 2 1 4 3 6" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/><path d="M13 18l4 2-1 3M19 14l2 3" stroke="#1a1013" stroke-width="1.600" fill="none"/>'),
  frost: svg('<g stroke="currentColor" stroke-width="2.400" stroke-linecap="round" fill="none"><path d="M16 3v26M4.700 9.500l22.600 13M4.700 22.500l22.600-13"/><path d="M12.500 5.500L16 9l3.500-3.500M12.500 26.500L16 23l3.500 3.500"/></g>'),
  poison: svg('<path d="M12.500 3h7v3h-1v5l7 12c1.500 3-.5 6-3.500 6H10c-3 0-5-3-3.500-6l7-12V6h-1z" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linejoin="round"/><path d="M10 20h12l2.500 4.500c.7 1.300-.5 2.500-2 2.500h-13c-1.500 0-2.700-1.200-2-2.500z" fill="currentColor"/><circle cx="16" cy="16" r="1.500" fill="currentColor"/><circle cx="18.500" cy="13" r="1" fill="currentColor"/>'),
  storm: svg('<path d="M18.500 2L7 18h7l-2.500 12L25 13h-7.500z" fill="currentColor"/>'),
  arcane: svg('<circle cx="16" cy="16" r="4.500" fill="currentColor"/><ellipse cx="16" cy="16" rx="13" ry="5.500" transform="rotate(-28 16 16)" fill="none" stroke="currentColor" stroke-width="2"/><ellipse cx="16" cy="16" rx="13" ry="5.500" transform="rotate(38 16 16)" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="27" cy="9" r="2.200" fill="currentColor"/><circle cx="6" cy="9" r="2.200" fill="currentColor"/>'),
  holy: svg('<circle cx="16" cy="16" r="6" fill="currentColor"/><g stroke="currentColor" stroke-width="2.600" stroke-linecap="round"><path d="M16 2v5M16 25v5M2 16h5M25 16h5M6.100 6.100l3.500 3.500M22.400 22.400l3.500 3.500M6.100 25.900l3.500-3.500M22.400 9.600l3.500-3.500"/></g>'),
  barracks: svg('<path d="M4 29V14L16 5l12 9v15h-8v-6a4 4 0 0 0-8 0v6z" fill="currentColor"/><path d="M16 6V1.500h7l-2 2.200 2 2.300h-7" fill="currentColor"/><path d="M8 17h3M21 17h3" stroke="#1a1013" stroke-width="2" stroke-linecap="round"/>'),
};
/** Portrait of an enemy or a hero, rendered from the model by tools/gallery.py. */
export const face = (id: EnemyId | HeroId): string => `<img class="face" src="./icons/${id}.webp" alt="" width="40" height="40" draggable="false">`;

export const ICON = {
  life: svg('<path d="M16 2c6 6 9 10 9 16a9 9 0 0 1-18 0c0-5 4-6 4-11 2 1 3 3 4 5 1-3 1-6 1-10z" fill="currentColor"/>'),
  gold: svg('<circle cx="16" cy="16" r="12" fill="currentColor"/><circle cx="16" cy="16" r="8" fill="none" stroke="#2a1c08" stroke-width="1.800"/><path d="M16 11v10M13 13h6M13 19h6" stroke="#2a1c08" stroke-width="1.800"/>'),
  pause: svg('<path d="M9 6h5v20H9zM18 6h5v20h-5z" fill="currentColor"/>'),
  sound: svg('<path d="M5 12h5l7-6v20l-7-6H5z" fill="currentColor"/><path d="M21 11c3 3 3 7 0 10M24 8c5 5 5 11 0 16" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/>'),
  mute: svg('<path d="M5 12h5l7-6v20l-7-6H5z" fill="currentColor"/><path d="M21 12l7 8M28 12l-7 8" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/>'),
  wall: svg('<path d="M3 13h26M3 22h26" stroke="currentColor" stroke-width="3"/><path d="M4 28V9l3-5 3 5v19zM13 28V9l3-5 3 5v19zM22 28V9l3-5 3 5v19z" fill="currentColor"/>'),
  mend: svg('<path d="M12 13L26 27" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M3 12L12 3l7 4-3 3 1 2-5 5-2-1-3 3z" fill="currentColor"/>'),
  menu: svg('<path d="M5 8h22M5 16h22M5 24h22" stroke="currentColor" stroke-width="2.800" stroke-linecap="round"/>'),
  link: svg('<g fill="none" stroke="currentColor" stroke-width="3.200"><circle cx="11.500" cy="16" r="7.500"/><circle cx="20.500" cy="16" r="7.500"/></g>'),
  ult: svg('<path d="M16 1.500l3.600 9.200L29 7l-3.700 9.400L31 20l-8.200 1.600L23 31l-7-6.400L9 31l.2-9.400L1 20l5.700-3.600L3 7l9.400 3.700z" fill="currentColor"/>'),
  rally: svg('<path d="M8 30V3" stroke="currentColor" stroke-width="2.800" stroke-linecap="round"/><path d="M9 4h18l-5 6 5 6H9z" fill="currentColor"/>'),
  pillar: svg('<path d="M13 1h6l-1.500 15h-3z" fill="currentColor" opacity=".75"/><path d="M16 9c5 5 9 8 9 13a9 7.500 0 0 1-18 0c0-4 3-5 4-9 2 1 2.500 2.500 3 4 1.500-2 2-5 2-8z" fill="currentColor"/>'),
};
export const SKILL_ICON: Record<SkillId, string> = {
  fire: ICON.pillar,
  ice: TOWER_ICON.frost,
  guard: svg('<path d="M16 2.500l11 3.500v9c0 7-4.500 12-11 14.500C9.500 27 5 22 5 15V6z" fill="currentColor"/><circle cx="16" cy="14" r="3.600" fill="#4a2c08"/><path d="M16 7v2.500M16 18.500V21M9 14h2.500M20.500 14H23M11 9l1.800 1.800M19.200 17.200L21 19M21 9l-1.800 1.800M12.800 17.200L11 19" stroke="#4a2c08" stroke-width="1.900" stroke-linecap="round"/>'),
  drum: svg('<path d="M4 12v9c0 3 5.400 5.500 12 5.500S28 24 28 21v-9" fill="currentColor" opacity=".7"/><ellipse cx="16" cy="12" rx="12" ry="5" fill="currentColor"/><path d="M5 14l5 11M27 14l-5 11M11 17l5 9.500L21 17" fill="none" stroke="#2a0d08" stroke-width="1.500"/><path d="M13 11L4 3M19 11l9-8" stroke="currentColor" stroke-width="2.600" stroke-linecap="round"/>'),
};
