import * as THREE from 'three/webgpu';
import { Game } from '../../sim/game';
import type { Shape } from '../characters';
import { COLORS, type Fx } from '../fx';
import { drape } from '../shapes';
import { around, cyl, hoop, pipe, put, shadowless, turned } from './forms';
import type { Show } from '../show';
import type { Model, TowerLook, TowerView } from './look';
import type { Workshop } from './workshop';

const MARBLE = 0xe6dcc8;
const GOLD = 0xe0a02c;
/** cloth of the towers that bless others */
const AZURE = 0x2f62d8;
const EYES = ['eye0', 'eye1', 'eye2'];
/** where the first sun of the divided light stands, by level */
const REST = [0, 0, Math.PI / 2, Math.PI / 3];
const GOLDEN = new THREE.Color(3, 1.7, 0.35);
/** light of the blessing, which must not hide anybody */
const HALLOWED = new THREE.Color(1.6, 1.15, 0.5);
/** a beam at its beginning */
const PALE = new THREE.Color(1.1, 1, 0.75);
/** from pale to golden in nine steps */
const WARMTH = Array.from({ length: 9 }, (_, i) => new THREE.Color().lerpColors(PALE, GOLDEN, i / 8));

const marble = (geometry: THREE.BufferGeometry, color = MARBLE): Shape => ({ geometry, color, rough: 0.75, glow: 0.1 });
const gold = (geometry: THREE.BufferGeometry, glow = 0.22): Shape => ({ geometry, color: GOLD, rough: 0.4, metal: 0.25, glow });

/** A sun in a gilded frame, looking to +z: long and short rays, a ring, and a lens that catches the light. */
function sun(w: Workshop, r: number, rays: number): THREE.Object3D[] {
  return [
    w.solid(
      gold(new THREE.TorusGeometry(r, r * 0.17, 6, 14)),
      ...around(rays, 1, (x, y, a, i) => { const l = r * (i % 2 ? 0.45 : 0.85); return gold(put(new THREE.ConeGeometry(r * 0.17, l, 4), x * (r * 1.1 + l / 2), y * (r * 1.1 + l / 2), 0, 0, 0, -a)); }),
    ),
    shadowless(w.crystal(new THREE.IcosahedronGeometry(r * 0.92, 1).scale(1, 1, 0.42), [1.1, 0.5, 0.05], [1.7, 0.95, 0.2])),
  ];
}
/** A slender tower with a pointed golden roof (or a golden bowl for a flame), on a broad foot, or hanging on the wall. */
const pinnacle = (x: number, z: number, y0: number, h: number, r: number, foot: boolean, bowl = false): Shape[] => {
  const square = (g: THREE.BufferGeometry, y: number) => g.rotateY(Math.PI / 4).translate(x, y, z);
  return [
    marble(square(cyl(r, r * 1.1, h, 4), y0 + h / 2)), marble(square(cyl(r * 1.35, r * 1.2, 0.12, 4), y0 + h)), gold(square(bowl ? cyl(r * 1.7, r * 0.7, r * 1.3, 8) : new THREE.ConeGeometry(r * 1.2, r * 4.2, 4), y0 + h + (bowl ? r * 0.65 : r * 2.1) + 0.05)),
    ...(foot ? [marble(square(cyl(r * 1.15, r * 1.75, 0.75, 4), y0 + 0.37), 0xc9bca4), gold(square(cyl(r * 1.24, r * 1.24, 0.1, 4), y0 + h * 0.62))] : [marble(square(cyl(r * 1.1, 0.02, r * 2.4, 4), y0 - r * 1.2)), gold(square(cyl(r * 1.24, r * 1.24, 0.08, 4), y0))]),
  ];
};
/** Coloured windows around a drum of radius r. */
const windows = (n: number, r: number, y: number, h: number): Shape[] => around(n, r, (x, z, a, i): Shape[] => [
  { geometry: put(cyl(h * 0.27, h * 0.27, 0.07, 8), x, y + h * 0.36, z, Math.PI / 2, a), color: [0x3f8cff, 0xff5a3c, 0xffb52e][i % 3], rough: 0.3, glow: 1.3 },
  { geometry: put(new THREE.BoxGeometry(h * 0.5, h * 0.72, 0.07), x, y, z, 0, a), color: [0x3f8cff, 0xff5a3c, 0xffb52e][i % 3], rough: 0.3, glow: 1.1 },
], Math.PI / n).flat();

/** A bell that hangs from the origin; r = radius of its mouth. */
const bell = (r: number): Shape[] => [
  { geometry: turned([[r * 0.86, -r * 1.56], [r, -r * 1.6], [r * 0.98, -r * 1.48], [r * 0.74, -r * 1.1], [r * 0.6, -r * 0.6], [r * 0.46, -r * 0.24], [r * 0.2, -r * 0.1], [0, -r * 0.08]], 12), color: 0xd88a1e, rough: 0.3, metal: 0.25, glow: 0.5 },
  gold(hoop(r * 0.76, r * 0.06, 12, 1.6).translate(0, -r * 1.12, 0), 0.5), gold(new THREE.IcosahedronGeometry(r * 0.2, 1).translate(0, -r * 1.66, 0), 0.4), gold(cyl(r * 0.07, r * 0.07, r * 0.4, 5).translate(0, -r * 0.05, 0)),
];
/** The light above the bell: a star with long and short points. */
const star = (w: Workshop, r: number): THREE.Object3D[] => [
  shadowless(w.crystal(new THREE.OctahedronGeometry(1, 0).scale(r * 0.42, r * 1.5, r * 0.42), [1.1, 0.5, 0.05], [1.7, 0.95, 0.2])), shadowless(w.crystal(new THREE.OctahedronGeometry(1, 0).scale(r, r * 0.4, r * 0.4), [1.1, 0.5, 0.05], [1.7, 0.95, 0.2])),
  shadowless(w.crystal(new THREE.OctahedronGeometry(1, 0).scale(r * 0.4, r * 0.4, r), [1.1, 0.5, 0.05], [1.7, 0.95, 0.2])),
];

export const holy: TowerLook = {
  accent: 0xc89c48,
  assemble(w, level, branch) {
    const { root, top } = w.base(level);
    const model: Model = { root, parts: {}, spin: [], muzzles: [], crew: [] };
    const heavy = branch !== null;
    // white buttresses up the corners of the wall; the front corner has the door
    const blessing = branch === 'c';
    const tall = top + (blessing ? 0.45 : [0, 0.05, 0.65, 0.85][level]);
    const lit = (i: number): boolean => blessing && (level === 3 || i % 2 === 0);
    const crown: Shape[] = around(6, 1.17, (x, z, _a, i) => pinnacle(x, z, i ? -0.05 : top - 0.4, i ? tall : tall - top + 0.35, 0.15 + level * 0.015, i > 0, lit(i))).flat();
    const lift = blessing ? -0.1 : branch === 'a' && level === 3 ? 0.55 : [0, 0, 0.35, 0.25][level];
    // the chapel itself: a drum with coloured windows under a steep roof
    const y = top + 0.1;
    const h = 0.95 + lift;
    crown.push(
      marble(cyl(0.66, 0.72, h, 6).translate(0, y + h / 2, 0)), gold(hoop(0.72, 0.07, 6).rotateY(Math.PI / 6).translate(0, y + h, 0)),
      ...windows(6, 0.61, y + h * 0.56, 0.5 + lift * 0.3),
    );
    const eaves = y + h;

    if (blessing) { // no roof: a great bell in golden arches, between flames and blue banners
      const big = level === 3;
      const size = big ? 0.58 : 0.5;
      const height = big ? 2.3 : 1.95;
      const span = 0.84;
      crown.push(marble(cyl(0.98, 0.8, 0.2, 6).rotateY(Math.PI / 6).translate(0, eaves + 0.08, 0), 0xa89a86), gold(hoop(0.97, 0.05, 6).rotateY(Math.PI / 6).translate(0, eaves + 0.18, 0)));
      for (const turn of big ? [Math.PI / 4, -Math.PI / 4] : [0]) crown.push(gold(pipe([[-span, 0.1, 0], [-span, height * 0.5, 0], [-span * 0.6, height * 0.86, 0], [0, height, 0], [span * 0.6, height * 0.86, 0], [span, height * 0.5, 0], [span, 0.1, 0]], 0.09).rotateY(turn).translate(0, eaves, 0)));
      crown.push(...around(big ? 6 : 3, 1.24, (x, z, a) => drape(0.62, big ? 1.75 : 1.35, AZURE, 0xf0b840).map((s) => ({ ...s, glow: 0.35, geometry: put(s.geometry, x, top + 0.02, z, 0, a) })), Math.PI / 6).flat());
      root.add(w.solid(...crown));
      around(6, 1.17, (x, z, _a, i) => { if (lit(i)) root.add(w.energy(new THREE.OctahedronGeometry(1, 0).scale(0.15, big ? 0.42 : 0.32, 0.15).translate(x, tall + (big ? 0.62 : 0.5), z), [1.6, 0.5, 0.06], [3, 1.9, 0.6])); });
      const hung = new THREE.Group();
      hung.position.y = eaves + height - 0.12;
      hung.add(w.solid(...bell(size)));
      const light = new THREE.Group();
      light.position.y = eaves + height + (big ? 0.85 : 0.62);
      light.add(...star(w, big ? 0.52 : 0.36));
      root.add(hung, light);
      Object.assign(model.parts, { bell: hung, eye0: light });
      model.spin.push({ part: 'eye0', speed: 0.8, bob: 0.06 });
      if (big) { // a wreath of light around the star
        const wreath = new THREE.Group();
        wreath.position.y = light.position.y;
        wreath.add(shadowless(w.solid(gold(hoop(1.0, 0.045, 24, 1.8), 0.7), ...around(8, 1.0, (x, z, a) => gold(put(new THREE.OctahedronGeometry(0.12).scale(0.6, 0.6, 1.5), x, 0, z, 0, a), 1)))));
        root.add(wreath);
        model.parts.wreath = wreath;
        model.spin.push({ part: 'wreath', speed: -0.5, bob: 0.06 });
      }
      model.muzzles.push(light.position);
      return model;
    }

    const roof = branch === 'b' ? (level === 3 ? 2.2 : 1.5) : heavy ? 0.9 : 1.3;
    crown.push(marble(new THREE.ConeGeometry(0.84, roof, 6).rotateY(Math.PI / 6).translate(0, eaves + roof / 2, 0), 0xf6ecd8), ...around(6, 0.42, (x, z, a) => gold(put(new THREE.BoxGeometry(0.1, Math.hypot(roof, 0.84), 0.1), x, eaves + roof / 2, z, -Math.atan2(0.84, roof), a)), Math.PI / 6));
    root.add(w.solid(...crown));

    if (branch === 'b') { // two or three suns on golden arms, each with an eye for its own enemy
      const arms: Shape[] = [gold(new THREE.OctahedronGeometry(0.2).scale(1, 1.6, 1).translate(0, eaves + roof + 0.2, 0), 0.8)];
      around(level, 1, (x, z, a, i) => {
        const at = (r: number, up: number): [number, number, number] => [x * r, eaves + up, z * r];
        arms.push(gold(put(cyl(0.07, 0.09, 1.0, 6), ...at(0.95, 0.22), 1.1, a)), gold(put(cyl(0.06, 0.07, 0.6, 6), ...at(1.38, 0.6)), 0.22), gold(cyl(0.14, 0.1, 0.12, 8).translate(...at(1.38, 0.9))));
        const eye = new THREE.Group();
        eye.position.set(...at(1.38, 1.5));
        eye.rotation.y = a;
        eye.add(...sun(w, 0.4, 8));
        root.add(shadowless(eye));
        model.parts[EYES[i]] = eye;
        model.muzzles.push(eye.position.clone());
      }, REST[level]);
      root.add(w.solid(...arms));
      return model;
    }

    const turret = new THREE.Group();
    const winged = branch === 'a' && level === 3;
    const r = winged ? 0.82 : 0.44 + level * 0.09;
    turret.position.y = eaves + roof + r * 1.35;
    const face = new THREE.Group();
    face.rotation.x = 0.12; // looks down a little
    face.add(...sun(w, r, winged ? 16 : 12));
    if (level === 2) { // a halo through its rays, and tongues of fire that rise from it
      face.add(w.solid(gold(new THREE.TorusGeometry(r * 1.52, r * 0.075, 5, 24)), ...[-2, -1, 0, 1, 2].map((i) => gold(put(new THREE.ConeGeometry(0.17, 0.95 - Math.abs(i) * 0.14, 4).scale(1, 1, 0.45), Math.sin(i * 0.44) * r * 2.15, Math.cos(i * 0.44) * r * 2.15, 0, 0, 0, -i * 0.44), 0.45))));
    }
    if (winged) { // wings of white and gold
      for (const s of [-1, 1]) {
        const wing = new THREE.Group();
        wing.rotation.y = s * 0.4; // swept back
        const blade = (i: number, d: number, l: number, r0: number, r1: number, z: number, color: number, tip: number): Shape[] => {
          const a = 0.66 - i * 0.17;
          const place = (q: number): [number, number, number] => [s * (0.72 + Math.cos(a) * q), 0.52 - i * 0.2 + Math.sin(a) * q, z - i * 0.02];
          const flat = (g: THREE.BufferGeometry) => put(g.rotateY(Math.PI / 4).scale(1, 1, 0.16), ...place(0), 0, 0, -s * (Math.PI / 2 - a));
          return [{ geometry: flat(cyl(r1, r0, l, 4).translate(0, d + l / 2, 0)), color, rough: 0.7, glow: 0.2 }, gold(flat(new THREE.ConeGeometry(r1, tip, 4).translate(0, d + l + tip / 2, 0)), 0.35)];
        };
        for (let i = 0; i < 6; i++) wing.add(w.solid(...blade(i, 0, [1.95, 1.9, 1.72, 1.46, 1.15, 0.8][i], 0.17, 0.31, -0.1, 0xfaf2e2, 0.45), ...blade(i, 0, [0.95, 0.9, 0.8, 0.66, 0.5, 0.34][i], 0.18, 0.27, 0.02, GOLD, 0.28)));
        face.add(wing);
      }
      face.add(w.solid(gold(turned([[0, 0], [0.3, 0.06], [0.12, 0.3], [0.1, 0.5]], 8).translate(0, -r * 1.75, 0))));
    } else face.add(w.solid(gold(cyl(0.07, 0.1, r * 0.7, 6).translate(0, -r * 1.4, 0))));
    turret.add(face);
    root.add(turret);
    model.parts.turret = turret;
    model.muzzles.push(new THREE.Vector3(0, turret.position.y, r * 0.35));
    return model;
  },
  live(show, v, dt, now) {
    const { tower: t, parts, memo } = v;
    const { fx } = show;
    // a sound when the light finds somebody new
    const first = t.beams[0]?.enemy.id ?? 0;
    if (first && first !== memo.target) show.play('beam', v.root.position.x);
    memo.target = first;
    const third = t.level === 3;
    const strong = t.branch === 'a' ? (third ? 1.55 : 1.15) : t.branch === 'b' ? (third ? 0.85 : 0.75) : t.branch === 'c' ? (third ? 0.7 : 0.55) : 0.95;
    const lens = (i: number) => parts[EYES[i]] ?? parts.turret;
    t.beams.forEach((b, i) => {
      const to = show.enemyAt(b.enemy.id);
      if (!to) return;
      const from = v.muzzle(i);
      const heat = (Game.heat(t.stats, b.t) - 1) / ((t.stats.rampMax ?? 2) - 1);
      lens(i).scale.setScalar(1 + 0.12 * heat); // the lens swells with the light that goes through it
      fx.beam(from, to, (0.05 + 0.12 * heat) * strong, 0.42 + 0.5 * heat, WARMTH[Math.round(heat * 8)]);
      scorch(fx, memo, i, to, heat, strong, dt);
      // sparks run down the beam and fly off where it burns
      if (Math.random() < dt * (6 + 44 * heat)) {
        const k = Math.random();
        fx.glow.spawn({ x: from.x + (to.x - from.x) * k + (Math.random() - 0.5) * 0.3, y: from.y + (to.y - from.y) * k, z: from.z + (to.z - from.z) * k + (Math.random() - 0.5) * 0.3, vx: (to.x - from.x) * 0.5, vy: (to.y - from.y) * 0.5, vz: (to.z - from.z) * 0.5, life: 0.4, size: 0.1 + 0.08 * heat, endSize: 0.02, color: GOLDEN });
      }
      if (Math.random() < dt * (9 + 34 * heat)) fx.burst(to.x, to.y, to.z, 1, 3.5, GOLDEN, { size: 0.14 + 0.06 * heat, life: 0.45, up: 1 });
      if (Math.random() < dt * 9) fx.glow.spawn({ x: to.x, y: to.y, z: to.z, life: 0.3, size: 0.7, endSize: 1 + 0.6 * heat, color: GOLDEN, alpha: 0.08 + 0.08 * heat, fadeIn: 0.3 });
      // one light for each enemy, however many beams meet on him
      if (dt > 0) fx.flash(to.x, to.y + 1.1, to.z, GOLDEN, 6 + 12 * heat, 0.12, 7, b.enemy.id);
    });
    if (t.branch === 'b') for (let i = 0; i < t.stats.beams!; i++) aim(show, v, parts[EYES[i]], i, dt, now);
    else if (!t.beams.length) lens(0).scale.setScalar(1);
    if (t.stats.haste) bless(fx, v, dt, now);
    if (Math.random() < dt * 2.5) fx.glow.spawn({ x: t.x + (Math.random() - 0.5) * 2.2, y: 3 + Math.random() * 2.4, z: t.z + (Math.random() - 0.5) * 2.2, vy: 0.35, life: 1.5, size: 0.1, endSize: 0.02, color: GOLDEN, fadeIn: 0.3 });
  },
};

/** Where a beam burns: a circle of light under the enemy, and once it is at full strength, pillars of it. */
function scorch(fx: Fx, memo: Record<string, number>, i: number, to: THREE.Vector3, heat: number, strong: number, dt: number): void {
  const key = `scorch${i}`;
  if ((memo[key] = (memo[key] ?? 0) - dt) > 0) return;
  memo[key] = 0.34;
  fx.mark('holy', to.x, to.z, (0.8 + 0.7 * heat) * Math.sqrt(strong), GOLDEN, { life: 0.6, end: COLORS.holyEnd, lines: 0.16 + 0.42 * heat, spin: 1.6, steady: true, minor: true });
  if (heat < 0.9) return;
  fx.embers(to.x, 0.3, to.z, 5, 0.7, GOLDEN, COLORS.holyEnd, { life: 0.8, up: 3.5 });
  if (strong < 1.2) return;
  fx.pillar(to.x, to.z, 0.5, 5.5, 0.55, COLORS.holy, COLORS.holyEnd, 0.5);
  fx.ring(to.x, to.z, 0.2, 2, 0.35, GOLDEN, 0.4);
}

/** One of the suns turns to its enemy; without one it looks around. */
function aim(show: Show, v: TowerView, eye: THREE.Object3D, i: number, dt: number, now: number): void {
  const b = v.tower.beams[i];
  const to = b && show.enemyAt(b.enemy.id);
  const { x, z } = v.muzzle(i);
  const want = to ? Math.atan2(to.x - x, to.z - z) : REST[v.tower.level] + (i / v.tower.stats.beams!) * Math.PI * 2 + Math.sin(now * 0.6 + i * 2) * 0.5;
  const d = Math.atan2(Math.sin(want - eye.rotation.y), Math.cos(want - eye.rotation.y));
  eye.rotation.y += d * (1 - Math.exp(-9 * dt));
  if (!to) eye.scale.setScalar(1);
}

const TOLL = 3.6;
/** The bell tolls, and with every stroke a faint ring of light runs out as far as the blessing reaches. */
function bless(fx: Fx, { tower: t, parts, memo }: TowerView, dt: number, now: number): void {
  const big = t.level === 3;
  parts.bell.rotation.x = (big ? 0.24 : 0.34) * Math.sin((now * Math.PI * 2) / TOLL); // the larger one has less room between its arches
  if ((memo.toll = (memo.toll ?? 0.5) - dt) > 0) return;
  memo.toll = TOLL;
  fx.ring(t.x, t.z, 1.4, t.stats.range, 2.2, HALLOWED, big ? 0.2 : 0.13);
  fx.mark('holy', t.x, t.z, big ? 2.9 : 2.4, HALLOWED, { life: 2.6, end: COLORS.holyEnd, lines: big ? 0.4 : 0.26, spin: 0.4, grow: 0.6, minor: true });
}
