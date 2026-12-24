export type QualityName = 'high' | 'medium' | 'low';

export interface Quality {
  pixelRatio: number; msaa: number; ssao: boolean; volumetric: boolean; volumeScale: number; volumeSteps: number;
  moonShadow: number; altarShadow: boolean; particles: number; dynamicLights: number;
}

export const QUALITY: Record<QualityName, Quality> = {
  high: { pixelRatio: 1.5, msaa: 4, ssao: true, volumetric: true, volumeScale: 0.34, volumeSteps: 72, moonShadow: 4096, altarShadow: true, particles: 1, dynamicLights: 8 },
  medium: { pixelRatio: 1, msaa: 4, ssao: false, volumetric: true, volumeScale: 0.25, volumeSteps: 44, moonShadow: 2048, altarShadow: true, particles: 0.7, dynamicLights: 6 },
  low: { pixelRatio: 0.75, msaa: 0, ssao: false, volumetric: false, volumeScale: 0.25, volumeSteps: 32, moonShadow: 1024, altarShadow: false, particles: 0.45, dynamicLights: 3 },
};

export function loadQuality(): QualityName {
  const fromUrl = new URLSearchParams(location.search).get('q');
  const v = fromUrl ?? localStorage.getItem('td.quality') ?? 'high';
  return v === 'medium' || v === 'low' ? v : 'high';
}
