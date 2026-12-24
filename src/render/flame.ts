import * as THREE from 'three/webgpu';
import { cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cross, mix, modelWorldMatrix, mx_noise_float, normalize, positionGeometry, smoothstep, time, uniform, uv, vec3, vec4 } from 'three/tsl';

/** Upright sheets of procedural fire that turn towards the camera; two layers with different timing give it depth. */
export function makeFlame(width: number, height: number): { mesh: THREE.Group; strength: { value: number } } {
  const strength = uniform(1);
  const mesh = new THREE.Group();
  [0, 1].forEach((layer) => {
    const geo = new THREE.PlaneGeometry(1, 1, 1, 1).translate(0, 0.5, 0);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
    const p = positionGeometry as any;
    const base = (modelWorldMatrix as any).mul(vec4(0, 0, 0, 1)).xyz;
    const toCam = (cameraPosition as any).sub(base);
    const right = normalize(cross(vec3(0, 1, 0), toCam)) as any;
    // lean back a little towards the camera's up direction, otherwise the fire looks squashed from above
    const up = normalize((cross(toCam, right) as any).mul(0.55).add(vec3(0, 1, 0))) as any;
    const size = strength.mul(0.65).add(0.35) as any;
    const world = base.add(right.mul(p.x.mul(width).mul(size))).add(up.mul(p.y.mul(height).mul(size)));
    m.vertexNode = (cameraProjectionMatrix as any).mul((cameraViewMatrix as any).mul(vec4(world, 1)));
    const u = (uv() as any).x.sub(0.5).mul(2);
    const v = (uv() as any).y;
    const t = (time as any).mul(1.25).add(layer * 17.3);
    const big = (mx_noise_float as any)(vec3(u.mul(1.1).add(layer * 5), v.mul(1.7).sub(t.mul(1.3)), t.mul(0.35)));
    const small = (mx_noise_float as any)(vec3(u.mul(3.4), v.mul(4.2).sub(t.mul(2.6)), t.mul(0.6).add(layer * 9)));
    const x = u.add(big.mul(0.4).add(small.mul(0.24)).mul(v.mul(1.3).add(0.12))).abs();
    const outline = v.oneMinus().max(0).pow(0.85).mul(0.72).mul(smoothstep(-0.1, 0.16, v)).add(0.001);
    const heat = x.div(outline).oneMinus().add(small.mul(0.35).mul(v)).clamp(0, 1).mul(smoothstep(0, 0.06, v)).mul(smoothstep(1, 0.72, v));
    const inner = smoothstep(0.35, 0.95, heat.sub(v.mul(0.35)));
    const col = mix(mix(vec3(0.9, 0.07, 0.005), vec3(2.6, 0.62, 0.05), smoothstep(0.08, 0.45, heat)), vec3(3.6, 2.0, 0.62), inner);
    m.colorNode = vec4((col as any).mul(smoothstep(0.02, 0.3, heat)).mul(layer ? 0.5 : 0.85).mul(smoothstep(0, 0.12, strength)), 1) as any;
    const sheet = new THREE.Mesh(geo, m);
    sheet.scale.setScalar(1);
    sheet.frustumCulled = false;
    sheet.renderOrder = 12 + layer;
    mesh.add(sheet);
  });
  return { mesh, strength };
}
