import * as THREE from 'three/webgpu';
import type { ComboId } from '../sim/config';
import type { GameEvent } from '../sim/game';
import { COLORS, type Blast } from './fx';
import type { Show } from './show';
import { TOWER_LOOKS } from './towers';

type Combo = Extract<GameEvent, { type: 'combo' }>;
const { ice, iceEnd, storm, venom, venomEnd, miasma, spark, gold, holy, holyEnd, fire, fireEnd } = COLORS;
const TOXIC: Blast = { hot: new THREE.Color(1.3, 2.5, 0.2), body: new THREE.Color(0.55, 1.3, 0.09), end: venomEnd, mark: 'splash', smoke: miasma };
const PALE = new THREE.Color(1.3, 2.6, 4);

/** What two towers do together, on top of what each of them shows by itself. p: middle of the body; lead: false while the same thing happens to many at once, then only sparks. */
const LOOKS: Record<ComboId, (show: Show, e: Combo, p: THREE.Vector3, lead: boolean) => void> = {
  // the block of ice flies apart: splinters low over the ground, a pale wave, cracks in the frost
  shatter({ fx, play }, { r }, { x, y, z }, lead) {
    fx.bones(x, y, z, 0, 0, 10, 0.34, lead ? 14 : 5, iceEnd, false, true);
    fx.burst(x, y, z, lead ? 44 : 12, 14, PALE, { size: 0.22, life: 0.55, end: iceEnd, gravity: 15, up: 2, bounce: true });
    if (!lead) return;
    fx.nova(x, z, 0.4, r * 1.1, 1.7, 0.42, ice, iceEnd, 0.35);
    fx.ring(x, z, 0.3, r * 1.25, 0.4, ice, 0.7);
    fx.mark('cracks', x, z, r, ice, { life: 1.1, last: 2, end: iceEnd, lines: 0.6, body: 0.05, soot: 0.2, grow: 0.12 });
    fx.flames(x, 0.4, z, 8, r, 1.3, iceEnd, iceEnd, { life: 0.7, speed: r * 2, up: 0.8, alpha: 0.25 });
    fx.shock(x, y, z, r * 2, 0.4, 0.9);
    fx.flash(x, 2.4, z, ice, 75, 0.4, 12);
    fx.shake = Math.min(1, fx.shake + 0.12);
    play('ice', x, 2);
    play('shield', x, 0.6);
  },
  // the poison catches fire: a green fireball with an orange heart
  burst({ fx, play }, _, { x, y, z }, lead) {
    fx.burst(x, y, z, lead ? 36 : 12, 9, venom, { size: 0.24, life: 0.6, end: venomEnd, gravity: 11, up: 2 });
    if (!lead) return;
    fx.explosion(x, z, 1.7, false, TOXIC);
    fx.flames(x, y * 0.5, z, 8, 0.8, 0.9, fire, fireEnd, { life: 0.45, speed: 1.4, up: 4 });
    fx.pillar(x, z, 0.7, 4.2, 0.5, venom, venomEnd, 0.45);
    play('plague', x);
  },
  // the cold carries the current: arcs crawl over the body and out along the ground
  conduct({ fx, play }, { to }, p, lead) {
    const { x, y, z } = p;
    fx.burst(x, y, z, lead ? 22 : 8, 8, storm, { size: 0.16, life: 0.4, end: ice, gravity: 6 });
    for (const q of to) fx.lightning(p, new THREE.Vector3(q.x, 1, q.z), 0.2, 0.3);
    if (!lead) return;
    const turn = Math.random() * 6.283;
    for (let i = 0; i < 4; i++) {
      const a = turn + i * 1.571, d = 1.3 + Math.random() * 0.8;
      fx.lightning(new THREE.Vector3(x, y + 0.6 - i * 0.2, z), new THREE.Vector3(x + Math.cos(a) * d, 0.15, z + Math.sin(a) * d), 0.07, 0.34, 0.2, i % 2 ? ice : storm);
    }
    fx.ring(x, z, 0.3, 2.1, 0.35, ice, 0.6);
    fx.flash(x, 2.2, z, storm, 45, 0.3, 9);
    play('lightning', x, 1.2);
  },
  // the shot goes in where the guard is down: two crossing cuts of light
  weakpoint({ fx, play }, _, { x, y, z }, lead) {
    fx.burst(x, y, z, lead ? 26 : 10, 11, spark, { size: 0.17, life: 0.35, end: gold, gravity: 8 });
    if (!lead) return;
    const a = Math.random() * 6.283;
    for (const turn of [0, Math.PI]) fx.slash(x, y, z, a + turn, 2.1, 1.25, gold, { width: 0.42, life: 0.3, tilt: turn ? -0.7 : 0.7 });
    fx.ring(x, z, 0.2, 1.7, 0.28, gold, 0.6);
    fx.shock(x, y, z, 2, 0.28, 0.6);
    fx.flash(x, y + 1, z, gold, 90, 0.25, 9);
    play('axehit', x, 1.8);
  },
  // the axe drags the poison out of the wound and over the others
  scatter(show, { r, to }, { x, y, z }, lead) {
    const { fx, play } = show;
    TOWER_LOOKS.poison.spread?.(show, { x, z, r }, to);
    if (!lead) return;
    fx.slash(x, y, z, Math.random() * 6.283, 4.4, 1.5, venom, { width: 0.5, life: 0.34 });
    fx.burst(x, y, z, 24, 8, venom, { size: 0.22, life: 0.5, end: venomEnd, gravity: 12, up: 2 });
    fx.puff(x, 0.7, z, 6, 1.4, 0.9, miasma, 0.45);
    play('flask', x, 1.2);
  },
  // the fire on the body turns white in the light
  radiance({ fx, play }, _, { x, y, z }, lead) {
    fx.embers(x, y * 0.5, z, lead ? 26 : 8, 0.8, holy, holyEnd, { life: 1, up: 4.5, size: 0.13 });
    if (!lead) return;
    fx.pillar(x, z, 0.75, 5.5, 0.7, holy, holyEnd, 0.42);
    fx.flames(x, y * 0.6, z, 5, 0.7, 0.7, holy, fireEnd, { life: 0.5, speed: 1, up: 3.6, alpha: 0.5 });
    fx.mark('holy', x, z, 1.5, holy, { life: 0.9, end: fireEnd, lines: 0.6, body: 0.04, spin: 1.5, grow: 0.15 });
    fx.flash(x, 2.6, z, holy, 50, 0.5, 10);
    play('skillhit', x, 0.35);
  },
};

export const showCombo = (show: Show, e: Combo, lead: boolean): void => LOOKS[e.id](show, e, show.enemyAt(e.enemy.id) ?? new THREE.Vector3(e.enemy.x, 1.1, e.enemy.z), lead);
