import * as THREE from 'three/webgpu';

/**
 * What a figure holds, made one with the body. Every mesh of its own is drawn once for the picture, once for its depth and once for its shadow,
 * and with thirty enemies on the road that is what costs time. The pictures of all of them are laid side by side on one sheet.
 */
export interface Extra { meshes: THREE.Mesh[]; /** moves with this bone */ bone: THREE.Bone; /** how much lighter than the body it is drawn */ light: number; /** the material as it came from the file */ of: (m: THREE.Mesh) => THREE.MeshStandardMaterial }
type Picture = 'map' | 'metalnessMap' | 'normalMap';
/** where a file brings no picture: its plain colour, a dull surface, no relief */
const PLAIN: Record<Picture, (m: THREE.MeshStandardMaterial) => string> = { map: (m) => `#${m.color.getHexString()}`, metalnessMap: () => 'rgb(0,190,0)', normalMap: () => 'rgb(128,128,255)' };

/** Returns the shape, the material and how much of the sheet (0..1 from the left) belongs to the body itself. All matrices have to be up to date. */
export function weld(body: THREE.SkinnedMesh, skin: THREE.MeshStandardMaterial, extras: Extra[]): { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial; own: number } {
  const size = (skin.map?.image as { width: number } | undefined)?.width ?? 512, cell = size / 2;
  // one cell for each picture, in columns of two to the right of the body
  const cells: { m: THREE.MeshStandardMaterial; light: number }[] = [];
  const cellOf = (m: THREE.MeshStandardMaterial, light: number) => { const i = cells.findIndex((c) => c.m === m && c.light === light); return i >= 0 ? i : cells.push({ m, light }) - 1; };
  const pieces = extras.flatMap((e) => e.meshes.map((mesh) => ({ mesh, bone: e.bone, cell: cellOf(e.of(mesh), e.light) })));
  const wide = size + Math.ceil(cells.length / 2) * cell;
  const place = (i: number) => ({ x: size + (i >> 1) * cell, y: (i & 1) * cell });

  const sheet = (name: Picture): THREE.Texture | null => {
    if (!skin[name] && !cells.some((c) => c.m[name])) return null;
    const canvas = document.createElement('canvas');
    canvas.width = wide; canvas.height = size;
    const c = canvas.getContext('2d')!;
    const paint = (m: THREE.MeshStandardMaterial, x: number, y: number, s: number, light: number) => {
      c.filter = name === 'map' && light !== 1 ? `brightness(${light ** (1 / 2.2)})` : 'none';
      if (m[name]) c.drawImage(m[name]!.image as CanvasImageSource, x, y, s, s);
      else { c.fillStyle = PLAIN[name](m); c.fillRect(x, y, s, s); }
    };
    paint(skin, 0, 0, size, 1);
    cells.forEach((e, i) => { const p = place(i); paint(e.m, p.x, p.y, cell, e.light); });
    const t = new THREE.CanvasTexture(canvas), like = skin[name] ?? cells.find((e) => e.m[name])!.m[name]!;
    t.flipY = false; t.colorSpace = like.colorSpace; t.anisotropy = like.anisotropy;
    return t;
  };

  const position: number[] = [], normal: number[] = [], uv: number[] = [], skinIndex: number[] = [], skinWeight: number[] = [], index: number[] = [];
  const take = (g: THREE.BufferGeometry, m: THREE.Matrix4 | null, x: number, y: number, s: number, bone: number) => {
    const start = position.length / 3, p = g.getAttribute('position'), n = g.getAttribute('normal'), t = g.getAttribute('uv'), si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight');
    const v = new THREE.Vector3(), turn = m ? new THREE.Matrix3().getNormalMatrix(m) : null;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); if (m) v.applyMatrix4(m); position.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i); if (turn) v.applyMatrix3(turn).normalize(); normal.push(v.x, v.y, v.z);
      uv.push((x + THREE.MathUtils.clamp(t.getX(i), 0, 1) * s) / wide, (y + THREE.MathUtils.clamp(t.getY(i), 0, 1) * s) / size);
      if (bone < 0) { skinIndex.push(si.getX(i), si.getY(i), si.getZ(i), si.getW(i)); skinWeight.push(sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)); }
      else { skinIndex.push(bone, 0, 0, 0); skinWeight.push(1, 0, 0, 0); }
    }
    for (let i = 0, c = g.index?.count ?? p.count; i < c; i++) index.push(start + (g.index ? g.index.getX(i) : i));
  };
  take(body.geometry, null, 0, 0, size, -1);
  for (const { mesh, bone, cell: i } of pieces) {
    const b = body.skeleton.bones.indexOf(bone);
    const rest = bone.matrixWorld.clone().multiply(body.skeleton.boneInverses[b]).multiply(body.bindMatrix);
    take(mesh.geometry, rest.invert().multiply(mesh.matrixWorld), place(i).x, place(i).y, cell, b);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  geometry.setIndex(index);
  return { geometry, material: new THREE.MeshStandardMaterial({ map: sheet('map'), metalnessMap: sheet('metalnessMap'), normalMap: sheet('normalMap') }), own: size / wide };
}
