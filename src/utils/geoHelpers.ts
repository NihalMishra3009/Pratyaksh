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
