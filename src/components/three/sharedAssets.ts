import * as THREE from 'three';

/**
 * Zero-cost raycast bypass for decorative 3D meshes (water, terrain, markings, curbs,
 * trees, rails, fences, particles, and contact shadow decals) so pointer events test
 * only interactive clickable port entities.
 */
export const NO_OP_RAYCAST: THREE.Object3D['raycast'] = () => {};

let cachedContactShadowTex: THREE.CanvasTexture | null = null;

/** Cached soft radial contact shadow decal texture for grounded heavy vehicles & buildings */
export function getSoftContactShadowTexture(): THREE.CanvasTexture {
  if (cachedContactShadowTex) return cachedContactShadowTex;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2 - 2);
  grad.addColorStop(0.0, 'rgba(6, 10, 18, 0.56)');
  grad.addColorStop(0.42, 'rgba(6, 10, 18, 0.34)');
  grad.addColorStop(0.76, 'rgba(6, 10, 18, 0.12)');
  grad.addColorStop(1.0, 'rgba(6, 10, 18, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  cachedContactShadowTex = tex;
  return tex;
}
