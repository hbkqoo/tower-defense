import * as THREE from 'three/webgpu';
import type { Shape } from '../characters';
import type { Kit } from '../kit';
import { COLORS } from '../fx';
import { BRASS, CLOTH, IRON, TIMBER, around, box, drape, moved, placed, rod, type V3 } from '../shapes';
import { shadowless } from './forms';
import type { Model, ShotLook, TowerLook } from './look';
import type { Workshop } from './workshop';

const OAK = 0x7a4c2a;
const OAK_DARK = 0x4c2f1c;
const STEEL = 0x6a7080;
const GOLD = 0xe0a840;
const CRIMSON = 0xb8322a;
const CREAM = 0xf0e6d0;
const SILVER = 0xc4cde2;
const MIDNIGHT = 0x2c3052;
const MOONLIGHT = 0xb4bcff;
const POLISHED = { rough: 0.24, metal: 0.45, glow: 0.14 };

/** The kit's crossbow, mounted by the middle of its stock. It reaches from z = -0.6 to 0.84 and 0.61 to both sides, times its size. */
function crossbow(w: Workshop, size: number, [x, y, z]: V3 = [0, 0, 0]): THREE.Mesh {
  const { geometry, atlas } = w.kit.merged('Adventures/crossbow_2handed');
  geometry.computeBoundingBox();
  const mid = geometry.boundingBox!.getCenter(new THREE.Vector3());
  const m = w.mesh(geometry.translate(-mid.x, 0, 0.12 - mid.z), w.stone(atlas)); // the model's origin is its grip
  m.scale.setScalar(size);
  m.position.set(x, y, z);
  return m;
}
/** A spoked wheel that turns about the x axis. */
const wheel = (r: number, x: number, color: number, spokes = 4): Shape[] => [
  { geometry: new THREE.TorusGeometry(r, r * 0.13, 5, 14).rotateY(Math.PI / 2).translate(x, 0, 0), color, ...IRON },
  ...Array.from({ length: spokes }, (_, i) => { const a = (i / spokes) * Math.PI; const [c, s] = [Math.cos(a) * r, Math.sin(a) * r]; return rod([x, c, s], [x, -c, -s], r * 0.09, r * 0.09, color, IRON, 5); }),
  rod([x - 0.08, 0, 0], [x + 0.08, 0, 0], r * 0.24, r * 0.24, GOLD, BRASS, 8),
];
/** The bolt that lies ready on the heavy bows: a beam with an iron head. */
const lance = (from: number, to: number, r: number, head: number, edge: number): Shape[] => [
  rod([0, 0, from], [0, 0, to], r, r, OAK, TIMBER, 8),
  { geometry: new THREE.ConeGeometry(r * 3.4, head, 4).scale(1, 1, 0.45).rotateX(Math.PI / 2).translate(0, 0, to + head * 0.42), color: edge, rough: 0.3, metal: 0.3, glow: 0.5 },
  rod([0, 0, to - 0.12], [0, 0, to + 0.06], r * 1.7, r * 1.7, GOLD, BRASS, 8),
  ...[-0.8, 0.8].map((t) => box([r * 0.5, r * 5, 0.5], [0, 0, from + 0.28], CRIMSON, CLOTH, [0, 0, t])),
];
/** A box from which bolts drop onto the string, with a row of feathers looking out at the top. */
const magazine = (x: number, y: number, z: number, h: number): Shape[] => [
  box([0.34, h, 0.86], [x, y + h / 2, z], OAK), ...[0.12, 0.8].map((k) => box([0.4, 0.09, 0.92], [x, y + h * k, z], GOLD, BRASS)),
  ...[-0.28, -0.09, 0.1, 0.29].map((d, i) => box([0.2, 0.2, 0.05], [x, y + h + 0.09, z + d], i % 2 ? CRIMSON : CREAM, CLOTH)),
];

type Outline = [x: number, y: number][];
const flat = (outline: Outline, depth: number): THREE.BufferGeometry => new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y))), { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
/** A moon that stands upright, open at the top; the origin is the middle of its circle. */
function moon(r: number): Shape[] {
  const arc = (from: number, to: number, y: number, k: number): Outline => Array.from({ length: 15 }, (_, i) => { const a = from + ((to - from) * i) / 14; return [Math.cos(a) * r * k, y + Math.sin(a) * r * k]; });
  const [a, b] = [-3.77, 0.63]; // the outer circle, and a smaller one higher up, which meet at the tips
  const tip = [Math.cos(b) * r, Math.sin(b) * r];
  const up = r * 0.3;
  const k = Math.hypot(tip[0], tip[1] - up) / r;
  const c = Math.atan2(tip[1] - up, tip[0]);
  const shape = (d: number): Outline => [...arc(a, b, 0, 1), ...arc(c, -Math.PI - c, up, k)].map(([x, y]): [number, number] => [x * d, y * d]);
  return [{ geometry: flat(shape(1), 0.13), color: SILVER, ...POLISHED }, { geometry: flat(shape(0.94), 0.17), color: MOONLIGHT, rough: 1, glow: 0.6 }];
}
/** One side of the silver bow: a limb that bends forward and back again. */
const LIMB: V3[] = [[0.1, 0, 0.62], [0.42, 0.02, 0.78], [0.8, 0.05, 0.62], [1.06, 0.09, 0.26], [1.3, 0.12, 0.16]];
/** A feather that lies flat and points along +x, turned back by `sweep`. */
const feather = (length: number, width: number, at: V3, sweep: number, rise: number, color: number, glow: number): Shape => ({
  geometry: placed(flat([[0, -width * 0.3], [length * 0.55, -width * 0.5], [length, 0], [length * 0.6, width * 0.42], [0, width * 0.3]], 0.05).rotateX(-Math.PI / 2).rotateZ(rise).rotateY(sweep), at), color, rough: 0.45, metal: 0.1, glow,
});
/** The silver bow, s times as large; feathers = how many to a side turn it into a pair of wings. */
function silverbow(s: number, feathers: number): Shape[] {
  const list: Shape[] = [
    box([0.2, 0.2, 1.5], [0, -0.03, 0.05], MIDNIGHT, { rough: 0.5, glow: 0.16 }), box([0.1, 0.06, 1.6], [0, 0.1, 0.1], SILVER, POLISHED),
    rod([0, -0.03, -0.72], [0, -0.03, -0.98], 0.15, 0.1, SILVER, POLISHED, 8), box([0.44, 0.24, 0.2], [0, 0, 0.62], SILVER, POLISHED),
  ];
  for (const k of [-1, 1]) {
    const p = LIMB.map(([x, y, z]): V3 => [x * k, y, z]);
    p.slice(1).forEach((b, i) => list.push(rod(p[i], b, 0.115 - i * 0.02, 0.095 - i * 0.02, SILVER, POLISHED, 7)));
    list.push(rod(p[4], [0, 0.12, -0.34], 0.014, 0.014, MOONLIGHT, { glow: 2.6 }, 4));
    for (let i = 0; i < feathers; i++) {
      const q = i / Math.max(1, feathers - 1);
      const at: V3 = [k * (0.4 + q * 0.62), 0.08 + q * 0.04, 0.6 - q * 0.32];
      for (const [l, wide, color, glow, up] of [[1, 0.24, SILVER, 0.16, 0], [0.55, 0.19, MOONLIGHT, 0.4, 0.05]] as const) {
        const f = feather((0.55 + q * 0.4) * l, wide, [0, 0, 0], 1.25 - q * 0.85, 0.2 + q * 0.16, color, glow);
        list.push({ ...f, geometry: k < 0 ? mirrored(f.geometry).translate(at[0], at[1] + up, at[2]) : f.geometry.translate(at[0], at[1] + up, at[2]) });
      }
    }
  }
  return list.map((p) => ({ ...p, geometry: p.geometry.scale(s, s, s) }));
}
/** The same on the other side; its faces have to be turned around. */
function mirrored(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const m = (g.index ? g.toNonIndexed() : g).scale(-1, 1, 1);
  const p = m.attributes.position;
  for (let i = 0; i < p.count; i += 3) for (let k = 0; k < 3; k++) { const v = p.getComponent(i, k); p.setComponent(i, k, p.getComponent(i + 1, k)); p.setComponent(i + 1, k, v); }
  return m;
}
const gem = (r: number, stretch: number): THREE.BufferGeometry => new THREE.OctahedronGeometry(r).scale(1, stretch, 1);
const moonstone = (w: Workshop, g: THREE.BufferGeometry): THREE.Mesh => shadowless(w.crystal(g, [0.2, 0.24, 0.9], [1.5, 1.7, 3.6]));

export const ballista: TowerLook = {
  accent: CRIMSON,
  kick: 0.28,
  assemble(w, level, branch) {
    const { root, top } = w.base(level);
    const strong = level === 3;
    const turret = new THREE.Group();
    turret.position.y = top + 0.62;
    root.add(turret);
    const model: Model = { root, parts: { turret }, spin: [], muzzles: [], crew: [] };
    const muzzle = (x: number, y: number, z: number): void => { model.muzzles.push(new THREE.Vector3(x, turret.position.y + y, z)); };
    const post = (height: number, color = 0x3b3640): Shape => ({ geometry: new THREE.CylinderGeometry(0.28, 0.5, height, 8).translate(0, top - 0.15 + height / 2, 0), color, rough: 0.38, metal: 0.8 });
    root.add(w.solid(post(branch === 'c' && strong ? 1.2 : 0.8, branch === 'c' ? 0x7c86a4 : undefined)));

    if (branch === 'a') {
      const size = strong ? 3.1 : 2.45;
      turret.add(crossbow(w, size));
      // the bolt lies on the bow only while it is wound
      const bolt = new THREE.Group();
      bolt.position.y = size * 0.17;
      bolt.add(w.solid(...(strong ? lance(-0.8, 2.3, 0.1, 0.85, 0xffd890) : lance(-0.6, 1.85, 0.075, 0.55, 0xdfe6ee))));
      turret.add(bolt);
      model.parts.bolt = bolt;
      // the winch at its end
      const r = strong ? 0.62 : 0.44;
      const wide = strong ? 0.72 : 0.5;
      turret.add(w.solid(...moved([rod([-wide, 0, 0], [wide, 0, 0], 0.13, 0.13, OAK_DARK, TIMBER, 8), rod([-0.2, 0, 0], [0.2, 0, 0], 0.19, 0.19, 0xc9ab78, CLOTH, 8), ...wheel(r, -wide, STEEL), ...wheel(r, wide, STEEL)], [0, 0.34, -size * 0.52])));
      root.add(w.solid(...around(6, () => [box([1.2, 0.13, 0.1], [0, top - 0.12, 1.12], STEEL, IRON), ...[-0.4, 0.4].map((x): Shape => ({ geometry: placed(new THREE.IcosahedronGeometry(0.07, 0), [x, top - 0.12, 1.18]), color: GOLD, ...BRASS }))], Math.PI / 6)));
      if (strong) {
        root.add(w.spikes(top));
        // a shield of iron on both sides, painted in the colours of the tower
        turret.add(w.solid(...[-1, 1].flatMap((k) => moved([
          box([0.1, 0.95, 1.15], [0, 0, 0], STEEL, IRON), box([0.12, 0.78, 0.98], [k * 0.02, 0, 0], CRIMSON, CLOTH), box([0.14, 0.72, 0.13], [k * 0.03, 0, 0], GOLD, BRASS), box([0.14, 0.13, 0.9], [k * 0.03, 0.08, 0], GOLD, BRASS),
          { geometry: placed(new THREE.ConeGeometry(0.11, 0.4, 5), [k * 0.2, 0.08, 0], [0, 0, -k * Math.PI / 2]), color: STEEL, ...IRON },
        ], [k * 0.78, 0.18, -0.35], [0, 0, k * 0.12]))));
      }
      muzzle(0, size * 0.17, size * 0.8);
    } else if (branch === 'b') {
      const bows: V3[] = strong ? [[-0.6, 0, 0], [0.6, 0, 0], [0, 0.55, 0]] : [[-0.56, 0, 0.12], [0.56, 0.14, -0.12]];
      const size = strong ? 1.9 : 1.65;
      for (const [x, y, z] of bows) { turret.add(crossbow(w, size, [x, y, z])); muzzle(x, y + size * 0.12, z + size * 0.8); }
      turret.add(w.solid(...bows.flatMap(([x, y, z], i) => (strong && i === 2 ? magazine(x, y + 0.36, z - 0.42, 0.72) : magazine(x, y + 0.34, z - 0.42, strong ? 0.5 : 0.42)))));
      // the crank that winds all of them: it turns with every shot
      const crank = new THREE.Group();
      crank.position.set(0, 0.12, -size * 0.6 - 0.22);
      const reach = strong ? 1.15 : 0.95;
      crank.add(w.solid(rod([-reach, 0, 0], [reach, 0, 0], 0.08, 0.08, OAK_DARK, TIMBER, 8), ...(strong ? [-reach, reach] : [reach]).flatMap((x) => wheel(strong ? 0.42 : 0.34, x, 0xb07a34))));
      turret.add(crank);
      model.parts.crank = crank;
      // bolts in reserve along the parapet
      const quiver = (n: number): Shape[] => [
        rod([0, 0, 0], [0, 0.62, 0], 0.15, 0.19, OAK, TIMBER, 8), rod([0, 0.46, 0], [0, 0.56, 0], 0.205, 0.205, GOLD, BRASS, 8),
        ...Array.from({ length: n }, (_, i) => { const a = i * 2.4; return [rod([Math.cos(a) * 0.08, 0.5, Math.sin(a) * 0.08], [Math.cos(a) * 0.15, 0.86, Math.sin(a) * 0.15], 0.02, 0.02, CREAM, TIMBER, 4), box([0.13, 0.2, 0.03], [Math.cos(a) * 0.16, 0.9, Math.sin(a) * 0.16], i % 2 ? CRIMSON : CREAM, CLOTH, [0, a, 0])]; }).flat(),
      ];
      root.add(w.solid(...around(strong ? 6 : 3, () => moved(quiver(5), [0, top - 0.55, 1.2], [0.16, 0, 0]), Math.PI / 6)));
    } else if (branch === 'c') {
      if (strong) turret.position.y = top + 1.05;
      const s = strong ? 1.5 : 1.12;
      turret.add(w.solid(...silverbow(s, strong ? 6 : 0)));
      const bolt = new THREE.Group();
      bolt.position.set(0, 0.17 * s, 0.35 * s);
      bolt.add(moonstone(w, new THREE.OctahedronGeometry(0.1).scale(1, 1, 7.5)));
      turret.add(bolt);
      model.parts.bolt = bolt;
      // the moon over its end
      const r = strong ? 0.86 : 0.52;
      const [y, z] = [strong ? 1.25 : 0.86, strong ? -1.35 : -1.0];
      turret.add(w.solid(...moved(moon(r), [0, y, z]), rod([0, -0.05, z], [0, y - r * 0.95, z], 0.09, 0.07, SILVER, POLISHED), rod([0, -0.05, z], [0, -0.05, z + 0.4], 0.09, 0.09, SILVER, POLISHED)));
      turret.add(moonstone(w, gem(r * 0.27, 1.5).translate(0, y + r * 0.3, z)));
      // white cloth with silver pinnacles between, each with a stone in it
      root.add(w.solid(
        ...around(strong ? 6 : 3, () => moved(drape(strong ? 0.74 : 0.66, strong ? 1.3 : 0.95, 0xb9c2d8, 0x4a52a8), [0, top + 0.16, 1.17]), Math.PI / 6),
        ...around(6, () => [
          rod([0, top - 0.75, 1.24], [0, top + (strong ? 0.3 : 0.2), 1.36], 0.1, 0.09, 0x9aa4bc, POLISHED), rod([0, top - 1.05, 1.18], [0, top - 0.75, 1.24], 0.01, 0.13, SILVER, POLISHED),
          ...(strong ? [rod([0, top + 0.24, 1.35], [0, top + 0.32, 1.36], 0.17, 0.17, SILVER, POLISHED, 8)] : []),
        ]),
      ));
      if (strong) {
        for (const p of around(6, () => ({ geometry: gem(0.13, 1.6).translate(0, top + 0.5, 1.37), color: 0 }))) root.add(moonstone(w, p.geometry));
        // a circle of signs that turns around the tower, below the bow and outside of the cloth
        const circle = new THREE.Group();
        circle.position.y = top - 0.15;
        circle.add(shadowless(w.solid(
          ...[1.72, 1.98].map((q): Shape => ({ geometry: new THREE.TorusGeometry(q, 0.022, 3, 40).rotateX(Math.PI / 2), color: MOONLIGHT, rough: 1, glow: 0.8 })),
          ...around(14, (i) => [box([0.05, 0.03, 0.18], [0, 0, 1.85], MOONLIGHT, { glow: 1.1 }), box([0.14, 0.03, 0.045], [i % 3 ? 0.05 : 0, 0, 1.85 + (i % 2 ? 0.05 : -0.05)], MOONLIGHT, { glow: 1.1 }, [0, (i % 3) * 0.6, 0])]),
        )));
        root.add(circle);
        model.parts.circle = circle;
        model.spin.push({ part: 'circle', speed: 0.5, bob: 0.05 });
      }
      muzzle(0, 0.17 * s, 1.1 * s);
    } else {
      turret.add(crossbow(w, 1.95));
      muzzle(0, 0.18, 0);
    }
    return model;
  },
  live({ fx }, v, dt) {
    const { tower: t, parts } = v;
    if (parts.bolt) parts.bolt.visible = t.cooldown < t.stats.cooldown * 0.45;
    if (parts.crank) parts.crank.rotation.x -= v.recoil * dt * 16;
    if (!t.stats.banish || Math.random() >= dt * 5) return;
    const a = Math.random() * 6.283;
    fx.glow.spawn({ x: t.x + Math.cos(a) * 1.85, y: v.root.position.y + parts.circle.position.y, z: t.z + Math.sin(a) * 1.85, vy: 0.7, life: 1.2, size: 0.13, endSize: 0.03, color: MOON, endColor: MOON_END, alpha: 0.8, fadeIn: 0.2 });
  },
};

/** The kit's arrow, centred and turned to +z. */
function arrow(kit: Kit): { geometry: THREE.BufferGeometry; atlas: string } {
  const { geometry, atlas } = kit.merged('Adventures/arrow');
  geometry.computeBoundingBox();
  const size = geometry.boundingBox!.getSize(new THREE.Vector3());
  const c = geometry.boundingBox!.getCenter(new THREE.Vector3());
  geometry.translate(-c.x, -c.y, -c.z);
  if (size.y >= size.x && size.y >= size.z) geometry.rotateX(-Math.PI / 2);
  else if (size.x > size.z) geometry.rotateY(Math.PI / 2);
  return { geometry, atlas };
}
const model = (scale: number) => (w: Workshop): THREE.Object3D => {
  const { geometry, atlas } = arrow(w.kit);
  const m = w.mesh(geometry, w.stone(atlas));
  m.scale.setScalar(scale);
  return m;
};

export const bolt: ShotLook = {
  model: model(1.1), ribbon: { color: COLORS.spark, width: 0.07, life: 0.16, strength: 0.5 },
  fire: (show, _v, _p, m) => show.play('bolt', m.x),
  land: ({ fx }, p, x, z) => fx.spray(x, 1.15, z, p.tx - p.x0, 1, p.tz - p.z0, 7, 7, 0.45, COLORS.spark, { size: 0.12, life: 0.3, bounce: true }),
};

/** the great bow of level 3, not the one that leads to it */
const breaker = (p: { stats: { pierce?: number } }): boolean => p.stats.pierce! > 0.5;
export const heavybolt: ShotLook = {
  model: model(2.2), rate: 60,
  dress: (mesh, p) => { mesh.scale.setScalar(breaker(p) ? 2.2 : 1.65); },
  ribbon: (p) => (breaker(p) ? { color: COLORS.gold, width: 0.24, life: 0.26 } : { color: COLORS.gold, width: 0.14, life: 0.2, strength: 0.7 }),
  trail({ fx }, x, y, z, p) { if (breaker(p) || Math.random() < 0.4) fx.embers(x, y, z, 1, 0.1, COLORS.gold, COLORS.ember, { life: 0.5, up: 0.4 }); },
  fire(show, _v, p, m) {
    const big = breaker(p);
    show.play('heavybolt', m.x, big ? 1 : 0.7);
    show.fx.burst(m.x, m.y, m.z, big ? 10 : 5, 4, COLORS.spark, { size: 0.14, life: 0.3 });
    show.fx.flash(m.x, m.y, m.z, COLORS.spark, big ? 60 : 30, 0.15);
  },
  land({ fx }, p, x, z) {
    const [dx, dz] = [p.tx - p.x0, p.tz - p.z0];
    const turn = Math.atan2(dz, dx);
    if (!breaker(p)) {
      fx.spray(x, 1.2, z, dx, 2, dz, 14, 10, 0.35, COLORS.spark, { size: 0.14, life: 0.38, end: COLORS.ember, bounce: true });
      fx.mark('gouge', x, z, 1.2, COLORS.gold, { life: 0.5, last: 1.6, end: COLORS.fireEnd, lines: 0.45, soot: 0.5, turn, grow: 0.08, minor: true });
      fx.rubble(x, 0.3, z, 2, 4, 0.16);
      return;
    }
    fx.spray(x, 1.2, z, dx, 2, dz, 26, 13, 0.35, COLORS.spark, { size: 0.16, life: 0.45, end: COLORS.ember, bounce: true });
    fx.mark('gouge', x, z, 1.9, COLORS.gold, { life: 0.8, last: 2.6, end: COLORS.fireEnd, lines: 0.6, soot: 0.7, turn, grow: 0.08 });
    fx.rubble(x, 0.3, z, 4, 5, 0.22);
    fx.ring(x, z, 0.2, 1.9, 0.25, COLORS.gold, 0.4);
    fx.shock(x, 1, z, 2.4, 0.3, 0.4);
    fx.shake = Math.max(fx.shake, 0.12);
  },
};

/** moonlight: whiter than ice, and violet where it fades */
const MOON = new THREE.Color(2.7, 2.9, 4.8);
const MOON_END = new THREE.Color(0.35, 0.3, 1.6);
export const silverbolt: ShotLook = {
  model(w) {
    const g = new THREE.Group();
    g.add(
      moonstone(w, new THREE.OctahedronGeometry(0.13).scale(1, 1, 4.6)),
      w.solid(...[0, 1, 2].map((i): Shape => ({ geometry: flat([[0.03, 0], [0.24, -0.3], [0.2, 0.12], [0.03, 0.4]], 0.03).rotateX(Math.PI / 2).rotateZ((i / 3) * Math.PI * 2).translate(0, 0, -0.35), color: SILVER, ...POLISHED, glow: 0.9 }))),
    );
    return shadowless(g);
  },
  dress: (mesh, p) => { mesh.scale.setScalar(p.stats.banish ? 1.35 : 1); },
  rate: 55,
  ribbon: (p) => (p.stats.banish ? { color: MOON, width: 0.24, life: 0.34 } : { color: MOON, width: 0.13, life: 0.24, strength: 0.8 }),
  trail({ fx }, x, y, z, p) {
    if (!p.stats.banish && Math.random() < 0.5) return;
    fx.glow.spawn({ x, y, z, vx: (Math.random() - 0.5) * 1.2, vy: (Math.random() - 0.3) * 1.2, vz: (Math.random() - 0.5) * 1.2, life: 0.55, size: 0.15, endSize: 0.02, color: MOON, endColor: MOON_END, alpha: 0.8 });
  },
  fire(show, _v, p, m) {
    const { fx } = show;
    show.play('bolt', m.x);
    fx.glow.spawn({ x: m.x, y: m.y, z: m.z, life: 0.14, size: p.stats.banish ? 1.5 : 0.9, endSize: 0.2, color: MOON, endColor: MOON_END, alpha: 0.55 });
    fx.flash(m.x, m.y, m.z, MOON, p.stats.banish ? 40 : 20, 0.15, 9);
  },
  /** Light instead of splinters: a sign under the victim, and at full strength a ray that takes his soul with it. */
  land({ fx }, p, x, z) {
    const [dx, dz] = [p.tx - p.x0, p.tz - p.z0];
    const strong = !!p.stats.banish;
    fx.spray(x, 1.2, z, dx, 1.5, dz, strong ? 14 : 8, strong ? 10 : 7, 0.5, MOON, { size: 0.14, life: 0.36, end: MOON_END });
    fx.glow.spawn({ x, y: 1.25, z, life: 0.13, size: strong ? 1.9 : 1.2, endSize: 0.3, color: MOON, endColor: MOON_END, alpha: 0.6 });
    fx.mark('holy', x, z, strong ? 1.6 : 1.15, MOON, { life: strong ? 0.8 : 0.55, end: MOON_END, lines: strong ? 0.55 : 0.5, grow: 0.08, spin: 1.5, minor: !strong });
    if (!strong) { fx.ring(x, z, 0.2, 1.1, 0.24, MOON, 0.35); fx.flash(x, 1.8, z, MOON, 34, 0.2, 7); return; }
    fx.pillar(x, z, 0.4, 5, 0.42, MOON, MOON_END, 0.55);
    fx.embers(x, 0.6, z, 9, 0.5, MOON, MOON_END, { life: 1, up: 4.2, size: 0.12 });
    fx.ring(x, z, 0.2, 1.8, 0.28, MOON, 0.4);
    fx.shock(x, 1.2, z, 2, 0.28, 0.35);
    fx.flash(x, 2.2, z, MOON, 70, 0.26, 10);
  },
};
