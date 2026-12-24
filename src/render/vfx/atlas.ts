import * as THREE from 'three/webgpu';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { rng } from '../rng';

/** Marks on the ground, in the order of their cells in the picture (3 x 3). */
export const MARKS = ['cracks', 'fissure', 'frost', 'splash', 'holy', 'arcane', 'hell', 'gouge', 'burn'] as const;
export type Mark = (typeof MARKS)[number];
export const MARK_CELLS = 3;
export const PUFF_CELLS = 4;

/** Billows of fire and smoke: 4 x 4 different ones. The value says how long a place lasts while the puff is eaten away. */
export function puffTexture(): THREE.DataTexture {
  const cell = 96;
  const size = cell * PUFF_CELLS;
  const data = new Uint8Array(size * size * 4);
  const perlin = new ImprovedNoise();
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const n = Math.floor(x / cell) + Math.floor(y / cell) * PUFF_CELLS;
    const u = ((x % cell) + 0.5) / cell - 0.5;
    const v = ((y % cell) + 0.5) / cell - 0.5;
    const r = Math.hypot(u, v) * 2;
    let value = 0;
    if (r < 1) {
      const z = n * 7.3;
      // the outline bulges, and rounded lumps (1 - |noise|) give it a body
      const bulge = perlin.noise(u * 5 + z, v * 5, z) * 0.35;
      const lumps = 1 - Math.abs(perlin.noise(u * 5.5, v * 5.5 + z, z)) * 1.5;
      const grain = perlin.noise(u * 13, v * 13, z + 3) * 0.2;
      value = Math.max(0, Math.min(1, (1 - r + bulge * r) * 1.35)) * Math.max(0, 0.35 + 0.65 * lumps + grain) * Math.min(1, (1 - r) * 5);
    }
    data.set([value * 255, value * 255, value * 255, 255], (x + y * size) * 4);
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

type Pen = CanvasRenderingContext2D;
type Point = [number, number];

/** Red = what glows (lines), green = what is covered (soot, ice, slime). Each cell goes from -1 to 1. */
export function markTexture(cell = 512): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = cell * MARK_CELLS;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.globalCompositeOperation = 'lighter';
  g.lineCap = g.lineJoin = 'round';
  MARKS.forEach((name, i) => {
    g.save();
    g.beginPath();
    g.rect((i % MARK_CELLS) * cell, Math.floor(i / MARK_CELLS) * cell, cell, cell);
    g.clip();
    g.translate(((i % MARK_CELLS) + 0.5) * cell, (Math.floor(i / MARK_CELLS) + 0.5) * cell);
    g.scale(cell * 0.47, cell * 0.47); // a margin, so that neighbours do not bleed in
    DRAW[name](g, rng(i * 91 + 7));
    g.restore();
  });
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A line with a soft halo. */
function glow(g: Pen, points: Point[], width: number, strength = 1): void {
  for (const [w, a] of [[7, 0.1], [3.4, 0.2], [1.6, 0.4], [0.8, 1]] as const) {
    g.strokeStyle = `rgba(255,0,0,${a * strength})`;
    g.lineWidth = width * w;
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  }
}
/** Lines that thin out and fork: cracks, frost, sparks burnt into the ground. */
function fork(g: Pen, random: () => number, x: number, y: number, angle: number, length: number, width: number, o: { bend: number; split: number; spread: number; step: number }): void {
  let run: Point[] = [[x, y]];
  const steps = Math.max(2, Math.round(length / o.step));
  for (let i = 1; i <= steps; i++) {
    const a = angle + (random() - 0.5) * 2 * o.bend;
    x += Math.cos(a) * o.step;
    y += Math.sin(a) * o.step;
    if (Math.hypot(x, y) > 0.98) break;
    run.push([x, y]);
    const k = i / steps;
    if (run.length === 3 || i === steps) { glow(g, run, width * (1 - k * 0.8), 1 - k * 0.5); run = [[x, y]]; }
    if (random() < o.split && length * (1 - k) > o.step * 2) fork(g, random, x, y, angle + (random() < 0.5 ? -1 : 1) * o.spread * (0.6 + random() * 0.8), length * (1 - k) * (0.45 + random() * 0.4), width * (1 - k * 0.8) * 0.65, o);
  }
}
/** A patch with a ragged edge. */
function patch(g: Pen, random: () => number, radius: number, strength: number, ragged = 0.3): void {
  for (let i = 0; i < 70; i++) {
    const a = random() * 6.283;
    const d = Math.sqrt(random()) * radius * (1 - ragged);
    const r = radius * (0.12 + random() * ragged * 1.2) * (1.25 - d / radius);
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d;
    const shade = g.createRadialGradient(x, y, 0, x, y, r);
    shade.addColorStop(0, `rgba(0,255,0,${0.2 * strength})`);
    shade.addColorStop(1, 'rgba(0,255,0,0)');
    g.fillStyle = shade;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}
const circle = (g: Pen, r: number, width: number, strength = 1, x = 0, y = 0): void => glow(g, Array.from({ length: 65 }, (_, i): Point => [x + Math.cos((i / 64) * 6.2832) * r, y + Math.sin((i / 64) * 6.2832) * r]), width, strength);
const star = (g: Pen, n: number, skip: number, r: number, width: number, turn = 0): void => {
  for (let i = 0; i < n; i++) glow(g, [i, i + skip].map((k): Point => [Math.cos((k / n) * 6.2832 + turn) * r, Math.sin((k / n) * 6.2832 + turn) * r]), width, 0.8);
};
/** Signs of an unknown script around a ring. */
function script(g: Pen, random: () => number, n: number, r: number, size: number): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.2832;
    const at = (u: number, v: number): Point => { const d = r + v * size; const b = a + (u * size) / r; return [Math.cos(b) * d, Math.sin(b) * d]; };
    const spots: Point[] = [[-0.3, -0.5], [0.3, -0.5], [-0.3, 0], [0.3, 0], [-0.3, 0.5], [0.3, 0.5], [0, -0.5], [0, 0.5]];
    let last = spots[Math.floor(random() * 8)];
    for (let k = 0; k < 3; k++) { const next = spots[Math.floor(random() * 8)]; glow(g, [at(...last), at(...next)], 0.007, 0.9); last = next; }
  }
}

const DRAW: Record<Mark, (g: Pen, random: () => number) => void> = {
  cracks(g, random) {
    patch(g, random, 0.85, 1);
    const n = 8;
    for (let i = 0; i < n; i++) fork(g, random, 0, 0, (i / n) * 6.283 + random() * 0.5, 0.7 + random() * 0.35, 0.03, { bend: 0.55, split: 0.3, spread: 0.9, step: 0.075 });
    for (let i = 0; i < 9; i++) { const a = random() * 6.283; const d = 0.2 + random() * 0.3; fork(g, random, Math.cos(a) * d, Math.sin(a) * d, a + 1.57, 0.25 + random() * 0.2, 0.016, { bend: 0.5, split: 0.2, spread: 0.9, step: 0.07 }); }
  },
  fissure(g, random) {
    patch(g, random, 0.6, 0.8, 0.4);
    for (let i = 0; i < 5; i++) fork(g, random, 0, 0, (i / 5) * 6.283 + random() * 0.7, 0.95, 0.045, { bend: 0.7, split: 0.16, spread: 0.8, step: 0.11 });
  },
  frost(g, random) {
    patch(g, random, 0.95, 0.9, 0.35);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * 6.283 + random() * 0.35;
      const length = 0.65 + random() * 0.33;
      glow(g, [[0, 0], [Math.cos(a) * length, Math.sin(a) * length]], 0.012, 0.9);
      for (let d = 0.16; d < length; d += 0.075) for (const s of [-1, 1]) {
        const l = (length - d) * (0.35 + random() * 0.25);
        glow(g, [[Math.cos(a) * d, Math.sin(a) * d], [Math.cos(a) * d + Math.cos(a + s * 1.05) * l, Math.sin(a) * d + Math.sin(a + s * 1.05) * l]], 0.006, 0.7);
      }
    }
  },
  splash(g, random) {
    const blob = (x: number, y: number, r: number): void => {
      const points = Array.from({ length: 40 }, (_, i): Point => { const a = (i / 40) * 6.2832; const d = r * (1 + 0.16 * Math.sin(a * 3 + x * 9) + 0.12 * Math.sin(a * 5 + y * 7) + 0.07 * Math.sin(a * 9)); return [x + Math.cos(a) * d, y + Math.sin(a) * d]; });
      g.fillStyle = 'rgba(0,255,0,0.85)';
      g.beginPath();
      points.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
      g.fill();
      glow(g, [...points, points[0]], Math.min(0.02, r * 0.12), 0.8);
    };
    blob(0, 0, 0.52);
    for (let i = 0; i < 26; i++) { const a = random() * 6.283; const d = 0.6 + random() * 0.32; blob(Math.cos(a) * d, Math.sin(a) * d, 0.02 + random() * 0.07 * (1.1 - d)* 3); }
    for (let i = 0; i < 14; i++) circle(g, 0.02 + random() * 0.05, 0.008, 0.8, (random() - 0.5) * 0.7, (random() - 0.5) * 0.7);
  },
  holy(g, random) {
    patch(g, random, 0.9, 0.5, 0.1);
    circle(g, 0.94, 0.016); circle(g, 0.76, 0.01); circle(g, 0.4, 0.012); circle(g, 0.16, 0.01);
    script(g, random, 28, 0.85, 0.12);
    star(g, 8, 3, 0.76, 0.01);
    for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.2832; glow(g, [[Math.cos(a) * 0.18, Math.sin(a) * 0.18], [Math.cos(a) * (i % 2 ? 0.3 : 0.4), Math.sin(a) * (i % 2 ? 0.3 : 0.4)]], 0.01); }
  },
  arcane(g, random) {
    patch(g, random, 0.9, 0.5, 0.1);
    circle(g, 0.95, 0.012); circle(g, 0.8, 0.018); circle(g, 0.46, 0.01);
    script(g, random, 20, 0.62, 0.17);
    star(g, 6, 2, 0.8, 0.012, 0.52); star(g, 3, 1, 0.46, 0.012);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.2832 + 0.52; circle(g, 0.075, 0.01, 1, Math.cos(a) * 0.8, Math.sin(a) * 0.8); }
  },
  hell(g, random) {
    patch(g, random, 0.95, 1, 0.2);
    circle(g, 0.9, 0.024); circle(g, 0.7, 0.012);
    star(g, 5, 2, 0.9, 0.016, -1.57);
    script(g, random, 15, 0.8, 0.14);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283 + 0.3; fork(g, random, Math.cos(a) * 0.1, Math.sin(a) * 0.1, a, 0.6, 0.012, { bend: 0.7, split: 0.2, spread: 0.8, step: 0.08 }); }
  },
  gouge(g, random) {
    for (const s of [-1, 1]) fork(g, random, 0, 0, s > 0 ? 0 : Math.PI, 0.95, 0.05, { bend: 0.16, split: 0.35, spread: 0.6, step: 0.07 });
    g.save(); g.scale(1, 0.28); patch(g, random, 0.9, 1.1); g.restore();
  },
  burn(g, random) {
    patch(g, random, 0.5, 0.9, 0.4);
    for (let i = 0; i < 9; i++) fork(g, random, 0, 0, (i / 9) * 6.283 + random() * 0.5, 0.95, 0.014, { bend: 0.6, split: 0.4, spread: 0.7, step: 0.055 });
  },
};
