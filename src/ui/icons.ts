import type { EnemyKind, TowerKind } from '../sim/config';

const svg = (body: string) => `<svg viewBox="0 0 32 32" aria-hidden="true">${body}</svg>`;
export const TOWER_ICON: Record<TowerKind, string> = {
  ballista: svg('<path d="M5 12c4-6 18-6 22 0" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M5 12l11 9 11-9" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M16 4v24M12.500 8L16 3.500 19.500 8" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>'),
  catapult: svg('<circle cx="17" cy="18" r="8" fill="currentColor"/><path d="M12 12C9 9 9 6 11 3c1 3 3 3 4 1 2 2 1 4 3 6" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/><path d="M13 18l4 2-1 3M19 14l2 3" stroke="#1a1013" stroke-width="1.600" fill="none"/>'),
  frost: svg('<g stroke="currentColor" stroke-width="2.400" stroke-linecap="round" fill="none"><path d="M16 3v26M4.700 9.500l22.600 13M4.700 22.500l22.600-13"/><path d="M12.500 5.500L16 9l3.500-3.500M12.500 26.500L16 23l3.500 3.500"/></g>'),
  storm: svg('<path d="M18.500 2L7 18h7l-2.500 12L25 13h-7.500z" fill="currentColor"/>'),
};
export const ENEMY_ICON: Record<EnemyKind, string> = {
  minion: svg('<path d="M16 4a10 10 0 0 0-6 18v5h12v-5a10 10 0 0 0-6-18z" fill="currentColor"/><circle cx="12" cy="15" r="2.600" fill="#140f14"/><circle cx="20" cy="15" r="2.600" fill="#140f14"/>'),
  rogue: svg('<path d="M16 2C8 6 7 14 7 21l5 7h8l5-7c0-7-1-15-9-19z" fill="currentColor"/><path d="M11 17c3-3 7-3 10 0l-2 5h-6z" fill="#140f14"/>'),
  warrior: svg('<path d="M16 3l11 4v9c0 7-5 11-11 13C10 27 5 23 5 16V7z" fill="currentColor"/><path d="M16 8v15M10 13h12" stroke="#140f14" stroke-width="2.400"/>'),
  mage: svg('<path d="M16 2l6 15h6v3H4v-3h6z" fill="currentColor"/><path d="M10 22h12l-2 7h-8z" fill="currentColor" opacity=".7"/>'),
  wraith: svg('<path d="M16 3C9 3 7 9 7 15v13l4-3 3 3 2-3 2 3 3-3 4 3V15c0-6-2-12-9-12z" fill="currentColor"/><circle cx="12.500" cy="14" r="2" fill="#140f14"/><circle cx="19.500" cy="14" r="2" fill="#140f14"/>'),
  boss: svg('<path d="M4 9l6 5 6-11 6 11 6-5-3 16H7z" fill="currentColor"/><path d="M8 27h16v2.500H8z" fill="currentColor"/>'),
};
export const ICON = {
  life: svg('<path d="M16 2c6 6 9 10 9 16a9 9 0 0 1-18 0c0-5 4-6 4-11 2 1 3 3 4 5 1-3 1-6 1-10z" fill="currentColor"/>'),
  gold: svg('<circle cx="16" cy="16" r="12" fill="currentColor"/><circle cx="16" cy="16" r="8" fill="none" stroke="#2a1c08" stroke-width="1.800"/><path d="M16 11v10M13 13h6M13 19h6" stroke="#2a1c08" stroke-width="1.800"/>'),
  pause: svg('<path d="M9 6h5v20H9zM18 6h5v20h-5z" fill="currentColor"/>'),
  play: svg('<path d="M9 5l17 11L9 27z" fill="currentColor"/>'),
  sound: svg('<path d="M5 12h5l7-6v20l-7-6H5z" fill="currentColor"/><path d="M21 11c3 3 3 7 0 10M24 8c5 5 5 11 0 16" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/>'),
  mute: svg('<path d="M5 12h5l7-6v20l-7-6H5z" fill="currentColor"/><path d="M21 12l7 8M28 12l-7 8" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/>'),
  menu: svg('<path d="M5 8h22M5 16h22M5 24h22" stroke="currentColor" stroke-width="2.800" stroke-linecap="round"/>'),
};
