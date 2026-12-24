import { expect, it } from 'vitest';
import { describeGpu } from '../src/render/quality';

const angle = (vendor: string, name: string) => `ANGLE (${vendor}, ${name} (0x000013C0) Direct3D11 vs_5_0 ps_5_0, D3D11)`;

it.each([
  [angle('AMD', 'AMD Radeon(TM) 610M'), 'AMD Radeon 610M', true, true],
  [angle('AMD', 'AMD Radeon(TM) Graphics'), 'AMD Radeon Graphics', true, true],
  [angle('AMD', 'AMD Radeon(TM) Vega 8 Graphics'), 'AMD Radeon Vega 8 Graphics', true, true],
  [angle('AMD', 'AMD Radeon RX 7800 XT'), 'AMD Radeon RX 7800 XT', false, false],
  [angle('Intel', 'Intel(R) UHD Graphics 770'), 'Intel UHD Graphics 770', true, true],
  [angle('Intel', 'Intel(R) Arc(TM) 140V GPU (16GB)'), 'Intel Arc 140V GPU (16GB)', true, false],
  [angle('Intel', 'Intel(R) Arc(TM) Graphics'), 'Intel Arc Graphics', true, false],
  [angle('Intel', 'Intel(R) Arc(TM) A770 Graphics'), 'Intel Arc A770 Graphics', false, false],
  [angle('Intel', 'Intel(R) Arc(TM) B580 Graphics'), 'Intel Arc B580 Graphics', false, false],
  [angle('NVIDIA', 'NVIDIA GeForce RTX 5070 Ti Laptop GPU'), 'NVIDIA GeForce RTX 5070 Ti Laptop GPU', false, false],
  ['ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)', 'Apple M2', false, false],
  ['', '', false, false],
])('reads %s', (raw, name, integrated, weak) => { expect(describeGpu(raw)).toEqual({ name, integrated, weak }); });
