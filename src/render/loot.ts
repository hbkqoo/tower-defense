import * as THREE from 'three/webgpu';
import type { GameEvent } from '../sim/game';
import { lootDef, type Rarity } from '../sim/loot';
import type { Vec2 } from '../sim/path';
import { COLORS } from './fx';
import type { Show } from './show';

const C = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
/** the colours of the cards, as light */
const TONES: Record<Rarity, [THREE.Color, THREE.Color]> = { common: [C(2.2, 1.9, 1.5), C(0.5, 0.4, 0.3)], rare: [C(0.8, 1.9, 4.6), C(0.05, 0.25, 0.9)], legend: [C(5, 1.9, 0.35), C(0.9, 0.16, 0.02)] };

/** What was chosen flares up on the altar and runs over to every tower it makes better. */
export function showLoot({ fx, play }: Show, { id, towers }: Extract<GameEvent, { type: 'loot' }>, altar: Vec2): void {
  const { rarity } = lootDef(id);
  const [hot, end] = TONES[rarity];
  const big = rarity === 'legend' ? 1.6 : rarity === 'rare' ? 1.2 : 1;
  fx.pillar(altar.x, altar.z, 1.1 * big, 11 * big, 0.9, hot, end, 0.55);
  fx.mark('holy', altar.x, altar.z, 3.4 * big, hot, { life: 1.8, end, lines: 0.6, body: 0.04, spin: 1, grow: 0.25 });
  fx.embers(altar.x, 1, altar.z, Math.round(40 * big), 2, hot, end, { life: 1.8, up: 5 });
  fx.flash(altar.x, 4, altar.z, hot, 90 * big, 0.7, 20);
  if (rarity === 'legend') {
    fx.nova(altar.x, altar.z, 1, 14, 2, 0.8, hot, end, 0.4);
    fx.shock(altar.x, 1, altar.z, 11, 0.7, 1);
    fx.shake = Math.max(fx.shake, 0.4);
    play('guard', altar.x, 0.8);
  }
  play('upgrade', altar.x);
  for (const t of towers) fx.later(0.12 + Math.hypot(t.x - altar.x, t.z - altar.z) / 60, () => {
    fx.pillar(t.x, t.z, 0.8, 5.5, 0.6, hot, end, 0.4);
    fx.ring(t.x, t.z, 0.5, 2.6, 0.5, hot, 0.6);
    fx.embers(t.x, 0.6, t.z, 14, 1.1, hot, end, { life: 1.2, up: 4 });
  });
}

/** A fallen enemy blows up. In a crowd many do at once: strong is the one that is shown in full. */
export function showCorpse({ fx, play }: Show, { x, z, r, to }: Extract<GameEvent, { type: 'corpse' }>, strong: boolean): void {
  const { blood, bloodEnd, fire } = { blood: C(4, 0.35, 0.12), bloodEnd: C(0.6, 0.02, 0.01), fire: COLORS.fire };
  fx.burst(x, 0.9, z, strong ? 20 : 7, 8, blood, { size: 0.18, life: 0.45, end: bloodEnd, gravity: 12, up: 1.4 });
  fx.ring(x, z, 0.3, r, 0.32, blood, strong ? 0.7 : 0.35);
  if (!strong) return;
  fx.nova(x, z, 0.3, r, 1.1, 0.4, blood, bloodEnd, 0.4);
  fx.mark('splash', x, z, r * 0.8, blood, { life: 0.6, last: 3, end: bloodEnd, lines: 0.3, body: 0.05, soot: 0.6 });
  fx.flash(x, 1.6, z, fire, 60, 0.25, 9);
  if (to.length) play('axehit', x);
}

/** The fire goes out, and comes back. */
export function showPhoenix({ fx, play }: Show, { x, z }: Vec2): void {
  const { fire, flameEnd, flame, ice } = COLORS;
  fx.pillar(x, z, 3, 22, 1.4, fire, flameEnd, 0.7);
  for (const [wait, reach] of [[0, 30], [0.18, 22]]) fx.later(wait, () => fx.nova(x, z, 1, reach, 3, 1, fire, flameEnd, 0.5));
  fx.ring(x, z, 1, 34, 1.1, ice, 0.6);
  fx.explosion(x, z, 5, true);
  fx.embers(x, 1, z, 120, 4, fire, flameEnd, { life: 2.6, up: 7 });
  fx.shock(x, 1, z, 18, 0.9, 1.5);
  fx.flash(x, 5, z, flame, 300, 1.1, 34);
  fx.shake = 0.9;
  play('skillhit', x);
  play('freeze', x, 1.3);
}
