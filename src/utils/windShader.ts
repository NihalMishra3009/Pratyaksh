import * as THREE from 'three';

export interface WindUniformRef {
  uTime: { value: number };
  uWind: { value: number };
  uDir: { value: THREE.Vector2 };
}

/**
 * Horizontal-only GLSL wind-sway vertex shader for InstancedMesh & static foliage.
 * - Never modifies `transformed.y`, preventing any vertical bobbing or floating.
 * - Pins the lower base (`h <= 0`) rigidly (`h * h` weighting).
 * - Uses deterministic world/instance `(x, z)` phase seed from `instanceMatrix[3].xz`.
 */
export function attachWindSwayShader(
  mat: THREE.MeshStandardMaterial,
  uniformRef: WindUniformRef,
  amp = 0.08,
  baseY = 0.35,
  height = 2.8,
  cacheKeySuffix = 'v2'
): void {
  if (mat.userData.windSwayAttached) return;
  mat.userData.windSwayAttached = true;
  mat.customProgramCacheKey = () => `wind_sway_xz_${amp.toFixed(3)}_${baseY.toFixed(2)}_${height.toFixed(2)}_${cacheKeySuffix}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = uniformRef.uTime;
    shader.uniforms.uWindStrength = uniformRef.uWind;
    shader.uniforms.uWindDir = uniformRef.uDir;
    if (!shader.vertexShader.includes('uWindTime')) {
      shader.vertexShader =
        `uniform float uWindTime;\nuniform float uWindStrength;\nuniform vec2 uWindDir;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float windH = clamp((position.y - ${baseY.toFixed(3)}) / ${Math.max(height, 0.01).toFixed(3)}, 0.0, 1.0);
           float swayWeight = windH * windH;
           #ifdef USE_INSTANCING
             float windSeed = dot(vec2(instanceMatrix[3][0], instanceMatrix[3][2]), vec2(0.37, 0.73));
           #else
             float windSeed = dot(position.xz, vec2(0.37, 0.73));
           #endif
           float wave = sin(uWindTime * (1.7 + uWindStrength * 2.2) + windSeed) * uWindStrength * ${amp.toFixed(3)} * swayWeight;
           transformed.x += uWindDir.x * wave;
           transformed.z += uWindDir.y * wave;`
        );
    }
  };
  mat.needsUpdate = true;
}
