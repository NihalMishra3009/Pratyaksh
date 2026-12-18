import * as THREE from 'three';

/** Shared GPU uniforms updated smoothly inside UndergroundPipeXRay.tsx useFrame (zero allocations) */
export const corridorXRayUniforms = {
  uXRayMix: { value: 0 },
  uScanTime: { value: 0 },
};

const trackedXRayMaterials = new Set<THREE.Material>();

/** Toggle transparency/depthWrite on registered corridor surface & rail materials strictly when X-ray fades above 0.01 */
export function syncCorridorXRayMaterialFlags(activeMix: number) {
  const isGhost = activeMix > 0.01;
  trackedXRayMaterials.forEach((mat) => {
    const std = mat as THREE.MeshStandardMaterial & { userData: { xRayRole?: 'surface' | 'rail'; origTransparent?: boolean; origDepthWrite?: boolean } };
    if (std.userData.origTransparent === undefined) {
      std.userData.origTransparent = std.transparent;
      std.userData.origDepthWrite = std.depthWrite;
    }
    const wantTransparent = isGhost ? true : Boolean(std.userData.origTransparent);
    const wantDepthWrite = isGhost ? false : std.userData.origDepthWrite ?? true;
    if (std.transparent !== wantTransparent || std.depthWrite !== wantDepthWrite) {
      std.transparent = wantTransparent;
      std.depthWrite = wantDepthWrite;
      std.needsUpdate = true;
    }
  });
}

/**
 * Attaches a corridor-masked blueprint X-ray shader hook to covering ground/ballast/road surfaces
 * or overlying rails/sleepers/trains so only the Zone 3 <-> BPCL crossing trench turns translucent blue.
 */
export function attachCorridorXRayShader(mat: THREE.Material, role: 'surface' | 'rail') {
  if (mat.userData.xRayAttached) return;
  mat.userData.xRayAttached = true;
  mat.userData.xRayRole = role;
  mat.userData.origTransparent = mat.transparent;
  mat.userData.origDepthWrite = mat.depthWrite;
  trackedXRayMaterials.add(mat);

  const prevCompile = mat.onBeforeCompile;
  mat.customProgramCacheKey = () => `corridor-xray-${role}-v2`;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prevCompile && prevCompile !== mat.onBeforeCompile) {
      prevCompile.call(mat, shader, renderer);
    }
    shader.uniforms.uXRayMix = corridorXRayUniforms.uXRayMix;
    shader.uniforms.uScanTime = corridorXRayUniforms.uScanTime;

    if (!shader.vertexShader.includes('vXRayWorldXZ')) {
      shader.vertexShader =
        `varying vec2 vXRayWorldXZ;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vec4 xRayWp = vec4(transformed, 1.0);
           #ifdef USE_INSTANCING
             xRayWp = instanceMatrix * xRayWp;
           #endif
           vXRayWorldXZ = (modelMatrix * xRayWp).xz;`
        );
    }

    const mixRGB = role === 'surface' ? 'vec3(0.035, 0.24, 0.44)' : 'vec3(0.22, 0.74, 0.97)';
    const tintAmt = role === 'surface' ? '0.42' : '0.62';
    const alphaCut = role === 'surface' ? '0.90' : '0.68';

    if (!shader.fragmentShader.includes('xRaySegDist')) {
      shader.fragmentShader =
        `uniform float uXRayMix;
         uniform float uScanTime;
         varying vec2 vXRayWorldXZ;
         float xRaySegDist(vec2 p, vec2 a, vec2 b) {
           vec2 pa = p - a;
           vec2 ba = b - a;
           float h = clamp(dot(pa, ba) / max(1e-5, dot(ba, ba)), 0.0, 1.0);
           return length(pa - ba * h);
         }\n` +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           if (uXRayMix > 0.005) {
             float dRail = xRaySegDist(vXRayWorldXZ, vec2(102.0, -63.4), vec2(78.5, -75.6));
             float dNorth = xRaySegDist(vXRayWorldXZ, vec2(78.5, -75.6), vec2(-7.4, -75.4));
             float dCoast = xRaySegDist(vXRayWorldXZ, vec2(-7.4, -75.4), vec2(-7.4, 82.0));
             float dNeck = xRaySegDist(vXRayWorldXZ, vec2(-7.4, 82.0), vec2(-14.5, 92.5));
             float dMin = min(min(dRail, dNorth), min(dCoast, dNeck));
             float corrMask = smoothstep(2.95, 2.15, dMin) * uXRayMix;
             if (corrMask > 0.005) {
               float edgeGlow = (smoothstep(3.05, 2.75, dMin) - smoothstep(2.74, 2.42, dMin)) * uXRayMix;
               diffuseColor.rgb = mix(diffuseColor.rgb, ${mixRGB}, corrMask * ${tintAmt});
               diffuseColor.rgb += vec3(0.22, 0.76, 0.98) * edgeGlow * 0.55;
               diffuseColor.a *= (1.0 - corrMask * ${alphaCut});
             }
           }`
        );
    }
  };
  mat.needsUpdate = true;
}
