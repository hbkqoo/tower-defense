import { store } from '../storage';

export type QualityName = 'high' | 'medium' | 'low';

export interface Quality {
  pixelRatio: number; msaa: number; ssao: boolean; volumetric: boolean; volumeScale: number; volumeSteps: number;
  moonShadow: number; altarShadow: boolean; particles: number; dynamicLights: number; lamps: number; waves: boolean;
}

export const QUALITY: Record<QualityName, Quality> = {
  high: { pixelRatio: 1.5, msaa: 4, ssao: true, volumetric: true, volumeScale: 0.34, volumeSteps: 72, moonShadow: 4096, altarShadow: true, particles: 1, dynamicLights: 8, lamps: 6, waves: true },
  medium: { pixelRatio: 1, msaa: 4, ssao: false, volumetric: true, volumeScale: 0.25, volumeSteps: 44, moonShadow: 2048, altarShadow: true, particles: 0.7, dynamicLights: 6, lamps: 6, waves: true },
  low: { pixelRatio: 0.6, msaa: 0, ssao: false, volumetric: false, volumeScale: 0.25, volumeSteps: 32, moonShadow: 1024, altarShadow: false, particles: 0.45, dynamicLights: 2, lamps: 4, waves: false },
};
const NAMES = Object.keys(QUALITY) as QualityName[];
const valid = (v: string | null | undefined): QualityName | null => (NAMES.includes(v as QualityName) ? (v as QualityName) : null);

/** integrated: a better card may be waiting in this computer; weak: start on the lowest level */
export interface Gpu { name: string; integrated: boolean; weak: boolean }

/** The browser decides which graphics card a page gets; WebGL is the only API that tells its full name. */
export function detectGpu(): Gpu {
  const gl = document.createElement('canvas').getContext('webgl2');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  const raw = gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : '';
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return describeGpu(raw);
}

export function describeGpu(raw: string): Gpu {
  // "ANGLE (AMD, AMD Radeon(TM) 610M (0x000013C0) Direct3D11 vs_5_0 ps_5_0, D3D11)"
  const inner = /^ANGLE \([^,]+, (.+), [^,]+\)$/.exec(raw)?.[1] ?? raw;
  const name = inner.replace(/ANGLE Metal Renderer: /, '').replace(/ \(0x[\da-f]+\)/i, '').replace(/ (Direct3D|OpenGL|Vulkan).*$/i, '').replace(/\((TM|R)\)/gi, '').replace(/\s+/g, ' ').trim();
  const weak = /Intel(?!.*\bArc\b)|Radeon (Graphics|\d{3}M\b|Vega \d+ Graphics)|Microsoft Basic|SwiftShader|llvmpipe/i.test(name);
  // Core Ultra processors call their built-in graphics Arc as well
  return { name, weak, integrated: weak || (/\bArc\b/.test(name) && !/\bArc (Pro )?(A\d{2,3}M?|B[57]\d0|B[56]0)\b/.test(name)) };
}

/** An explicit choice wins, then what this card was measured to handle, then a guess from its name. */
export function chooseQuality(gpu: Gpu): { name: QualityName; auto: boolean } {
  const chosen = valid(new URLSearchParams(location.search).get('q')) ?? valid(store.get('td.quality'));
  if (chosen) return { name: chosen, auto: false };
  const [card, measured] = (store.get('td.auto') ?? '').split('|');
  return { name: (card === gpu.name && valid(measured)) || (gpu.weak ? 'low' : 'high'), auto: true };
}

/** Remembers a lower level for this card; false when there is none, or when it cannot be stored (a reload would then change nothing). */
export function stepDown(gpu: Gpu, from: QualityName, frameMs: number): boolean {
  if (from === 'low') return false;
  return store.set('td.auto', `${gpu.name}|${from === 'high' && frameMs < 45 ? 'medium' : 'low'}`);
}

/** Median time between frames in ms, or null when the page was hidden meanwhile. */
export async function frameTime(nextFrame: () => Promise<unknown>, skip: number, count: number, limitMs: number): Promise<number | null> {
  let hidden = document.hidden;
  const onChange = () => { hidden = true; };
  document.addEventListener('visibilitychange', onChange);
  const times: number[] = [];
  let t = performance.now();
  for (const end = t + limitMs; times.length < count && t < end; skip--) {
    await nextFrame();
    const n = performance.now();
    if (skip <= 0) times.push(n - t);
    t = n;
  }
  document.removeEventListener('visibilitychange', onChange);
  times.sort((a, b) => a - b);
  return hidden ? null : times[times.length >> 1] ?? limitMs;
}
