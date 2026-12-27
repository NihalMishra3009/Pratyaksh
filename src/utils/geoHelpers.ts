import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface GeometryPart {
  geo: THREE.BufferGeometry;
  pos?: [number, number, number];
  rot?: [number, number, number];
  quat?: THREE.Quaternion;
  scale?: [number, number, number];
}

const _mat = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();

/**
 * Merges multiple transformed geometries into a single non-indexed BufferGeometry
 * to collapse static structural sub-meshes into a single GPU draw call.
 */
export function buildMergedGeometry(parts: GeometryPart[]): THREE.BufferGeometry {
  const prepared: THREE.BufferGeometry[] = [];

  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    // Ensure consistent attributes (position, normal, uv)
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }

    _pos.set(...(part.pos ?? [0, 0, 0]));
    if (part.quat) {
      _quat.copy(part.quat);
    } else if (part.rot) {
      _euler.set(...part.rot);
      _quat.setFromEuler(_euler);
    } else {
      _quat.identity();
    }
    _scale.set(...(part.scale ?? [1, 1, 1]));
    _mat.compose(_pos, _quat, _scale);
    g.applyMatrix4(_mat);
    prepared.push(g);
  }

  const merged = mergeGeometries(prepared, false);
  prepared.forEach((g) => g.dispose());
  return merged;
}

/**
 * Shared organic multi-lobe low-poly canopy cluster with UV scaling and baked
 * bottom-to-top + inward-crevice vertex AO shading (guaranteed valid `color` attribute).
 */
export function createVolumetricCanopyGeo(variant: 'banyan' | 'neem' | 'shrub'): THREE.BufferGeometry {
  const parts: GeometryPart[] = [];
  const base = new THREE.DodecahedronGeometry(0.82, 0);

  if (variant === 'banyan') {
    parts.push(
      { geo: base, pos: [0, 1.85, 0], rot: [0.12, 0.3, -0.08], scale: [1.34, 0.72, 1.32] },
      { geo: base, pos: [0.64, 1.66, 0.35], rot: [-0.22, 1.1, 0.14], scale: [0.96, 0.62, 0.90] },
      { geo: base, pos: [-0.60, 1.62, -0.30], rot: [0.18, 2.3, -0.15], scale: [0.92, 0.58, 0.95] },
      { geo: base, pos: [0.06, 2.24, -0.15], rot: [0.08, 0.8, 0.12], scale: [1.02, 0.62, 0.98] }
    );
  } else if (variant === 'neem') {
    parts.push(
      { geo: base, pos: [0, 1.94, 0], rot: [0.1, 0.4, 0.06], scale: [0.96, 1.04, 0.94] },
      { geo: base, pos: [0.40, 1.76, -0.24], rot: [-0.15, 1.4, 0.18], scale: [0.78, 0.84, 0.75] },
      { geo: base, pos: [-0.36, 1.80, 0.28], rot: [0.2, 2.6, -0.12], scale: [0.76, 0.82, 0.78] },
      { geo: base, pos: [0.04, 2.48, 0.04], rot: [0.06, 0.9, -0.09], scale: [0.68, 0.74, 0.68] }
    );
  } else {
    parts.push(
      { geo: base, pos: [0, 0.44, 0], rot: [0.15, 0.5, 0], scale: [0.76, 0.52, 0.74] },
      { geo: base, pos: [0.36, 0.36, 0.18], rot: [-0.1, 1.6, 0.12], scale: [0.58, 0.44, 0.58] },
      { geo: base, pos: [-0.33, 0.38, -0.18], rot: [0.14, 2.7, -0.1], scale: [0.56, 0.42, 0.56] }
    );
  }

  const merged = buildMergedGeometry(parts);
  base.dispose();

  const posAttr = merged.attributes.position as THREE.BufferAttribute;
  const normAttr = merged.attributes.normal as THREE.BufferAttribute;
  const uvAttr = merged.attributes.uv as THREE.BufferAttribute;

  let yMin = Infinity;
  let yMax = -Infinity;
  for (let i = 0; i < posAttr.count; i++) {
    const y = posAttr.getY(i);
    if (y < yMin) yMin = y;
    if (y > yMax) yMax = y;
    // Tile 256x256 foliage texture crisply across each sub-crown
    uvAttr.setXY(i, uvAttr.getX(i) * 1.8, uvAttr.getY(i) * 1.8);
  }
  uvAttr.needsUpdate = true;

  const ySpan = Math.max(0.05, yMax - yMin);
  const yMid = (yMin + yMax) * 0.5;
  const colors = new Float32Array(posAttr.count * 3);
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const vz = posAttr.getZ(i);
    const ny = normAttr.getY(i);

    const tY = Math.max(0, Math.min(1, (vy - yMin) / ySpan));
    const smoothY = tY * tY * (3 - 2 * tY);
    const radial = Math.hypot(vx, (vy - yMid) * 0.65, vz);
    const innerAo = 0.88 + 0.12 * Math.min(1, radial / 1.05);
    const normLift = 0.93 + 0.07 * Math.max(-1, Math.min(1, ny));
    const ao = Math.max(0.58, Math.min(1.0, (0.62 + 0.38 * smoothY) * innerAo * normLift));

    colors[i * 3] = ao;
    colors[i * 3 + 1] = ao;
    colors[i * 3 + 2] = ao;
  }
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return merged;
}

/** Shared tapered tree trunk rooted slightly below local Y=0 so sloped terrain never shows floating bases. */
export function createGroundedTrunkGeo(topRadius = 0.11, bottomRadius = 0.21, height = 1.95): THREE.BufferGeometry {
  const trunk = new THREE.CylinderGeometry(topRadius, bottomRadius, height, 6);
  // Shift up by height*0.5 minus 0.24m root embedment
  trunk.translate(0, height * 0.5 - 0.24, 0);
  return trunk;
}
