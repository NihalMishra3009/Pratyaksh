import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { buildMergedGeometry, type GeometryPart } from '../../../utils/geoHelpers';
import { buildPolylineRibbonGeometry } from '../../../utils/gisProjection';
import { getOceanWaveNormalMap } from '../../../utils/pbrTextures';

const SURF_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SURF_FRAGMENT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    float wave1 = sin(vWorldPos.z * 0.55 + vWorldPos.x * 0.45 - uTime * 2.3) * 0.5 + 0.5;
    float wave2 = sin(vWorldPos.z * 1.35 - vWorldPos.x * 0.9 - uTime * 3.1) * 0.5 + 0.5;
    float edgeFade = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159);
    float foam = smoothstep(0.45, 0.95, wave1 * 0.65 + wave2 * 0.35);
    float alpha = (0.14 + 0.28 * foam) * edgeFade;
    gl_FragColor = vec4(0.92, 0.97, 1.0, alpha);
  }
`;

const OCEAN_VERTEX = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorldPos;
  varying float vWaveCrest;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float w1 = sin(wp.x * 0.052 + wp.z * 0.030 + uTime * 1.45) * 0.072;
    float w2 = cos(wp.x * 0.092 - wp.z * 0.065 - uTime * 1.85) * 0.052;
    float w3 = sin(wp.x * 0.17 + wp.z * 0.13 + uTime * 2.35) * 0.034;
    float w4 = cos(wp.x * 0.28 + wp.z * 0.24 - uTime * 3.0) * 0.018;
    float waveHeight = w1 + w2 + w3 + w4;
    wp.y += waveHeight;
    vWaveCrest = clamp((waveHeight + 0.045) / 0.17, 0.0, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const OCEAN_FRAGMENT = /* glsl */ `
  uniform sampler2D uNormalMap;
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uSkyZenith;
  uniform vec3 uSkyHorizon;
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  varying vec3 vWorldPos;
  varying float vWaveCrest;

  vec2 rotateUV(vec2 uv, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c);
  }

  void main() {
    // Two non-harmonic scrolling UV scales + FBM detail to eliminate all visible tiling
    vec2 uvBase = vWorldPos.xz * 0.015;
    vec2 uv1 = uvBase * 1.0 + vec2(uTime * 0.03, uTime * 0.02);
    vec2 uv2 = rotateUV(uvBase * 0.37, 0.62) + vec2(-uTime * 0.02, uTime * 0.025);

    vec3 n1 = texture2D(uNormalMap, uv1).xyz * 2.0 - 1.0;
    vec3 n2 = texture2D(uNormalMap, uv2).xyz * 2.0 - 1.0;
    vec3 noise = n1 * 0.58 + n2 * 0.42;
    vec3 N = normalize(vec3(noise.x * 0.38, 1.0, noise.y * 0.38));

    vec3 toCam = cameraPosition - vWorldPos;
    float dist = length(toCam);
    vec3 V = toCam / max(dist, 0.001);

    float cosTheta = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 0.025 + 0.975 * pow(1.0 - cosTheta, 4.6);

    vec3 R = reflect(-V, N);
    float skyGrad = smoothstep(0.0, 0.42, max(0.0, R.y));
    vec3 reflColor = mix(uSkyHorizon, uSkyZenith, skyGrad);

    float coastalBlend = smoothstep(-260.0, -24.0, vWorldPos.x);
    vec3 waterBase = mix(uDeepColor, uShallowColor, coastalBlend * 0.62);

    float chop = smoothstep(0.16, 0.88, abs(noise.x) * 0.6 + abs(noise.z) * 0.6);
    waterBase = mix(waterBase * 0.86, waterBase * 1.14, chop);

    vec3 H = normalize(uSunDir + V);
    float specBroad = pow(max(0.0, dot(N, H)), 110.0) * 0.48;
    float specCrisp = pow(max(0.0, dot(N, H)), 460.0) * 1.45;
    vec3 specular = uSunColor * (specBroad + specCrisp);

    float ndl = max(0.28, dot(N, uSunDir));
    vec3 diffuseWater = waterBase * (0.54 + 0.52 * ndl);
    vec3 color = mix(diffuseWater, reflColor, fresnel * 0.72) + specular;

    float whitecap = smoothstep(0.74, 0.97, vWaveCrest * 0.62 + (noise.y * 0.5 + 0.5) * 0.38);
    color = mix(color, vec3(0.88, 0.95, 0.99), whitecap * 0.16);

    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
    color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(color, 1.0);
  }
`;

/**
 * Single-pass GPU Coastal Ocean shader (eliminates expensive 2x planar mirror render pass
 * for locked 100+ FPS while keeping animated 3D ocean waves, normal ripples, Fresnel & sun glints).
 */
export function JnpaWaterPlane({ nightMode = false }: { nightMode?: boolean }) {
  const normalMap = useMemo(() => getOceanWaveNormalMap(), []);

  const oceanUniforms = useMemo(
    () => ({
      uNormalMap: { value: normalMap },
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(140, 82, -85).normalize() },
      uSunColor: { value: new THREE.Color('#fff2d6') },
      uDeepColor: { value: new THREE.Color('#072233') },
      uShallowColor: { value: new THREE.Color('#0f5269') },
      uSkyZenith: { value: new THREE.Color('#5a92c4') },
      uSkyHorizon: { value: new THREE.Color('#c8dced') },
      uFogColor: { value: new THREE.Color('#c8dced') },
      uFogDensity: { value: 0.00072 },
    }),
    [normalMap]
  );

  useEffect(() => {
    oceanUniforms.uSunDir.value
      .set(nightMode ? -95 : 140, nightMode ? 72 : 82, nightMode ? -105 : -85)
      .normalize();
    oceanUniforms.uSunColor.value.set(nightMode ? '#9fc2f0' : '#fff2d6');
    oceanUniforms.uDeepColor.value.set(nightMode ? '#041326' : '#072233');
    oceanUniforms.uShallowColor.value.set(nightMode ? '#092642' : '#0f5269');
    oceanUniforms.uSkyZenith.value.set(nightMode ? '#0a1936' : '#5a92c4');
    oceanUniforms.uSkyHorizon.value.set(nightMode ? '#081428' : '#c8dced');
    oceanUniforms.uFogColor.value.set(nightMode ? '#081428' : '#c8dced');
    oceanUniforms.uFogDensity.value = nightMode ? 0.00095 : 0.00072;
  }, [oceanUniforms, nightMode]);

  // Rolling coastal surf ribbons hugging concrete seawalls, BMCT, & northern breakwater
  const surfGeo = useMemo(() => {
    const parts: GeometryPart[] = [];
    const strips: [number, number][][] = [
      [[-32.5, -74], [-32.5, -48]],
      [[-32.5, -46], [-32.5, -2]],
      [[-32.5, 0], [-32.5, 48]],
      [[-36.5, 48], [-51.5, 90]],
      [[-64.5, 117], [-94.5, 196]],
    ];
    strips.forEach((pts) => {
      const g = buildPolylineRibbonGeometry(pts, 2.2, -0.32, -0.29);
      if (g) parts.push({ geo: g, pos: [0, 0, 0] });
    });
    const merged = buildMergedGeometry(parts);
    parts.forEach((p) => p.geo.dispose());
    return merged;
  }, []);

  const surfMatRef = useRef<THREE.ShaderMaterial>(null);
  const surfUniforms = useMemo(() => ({ uTime: { value: 0 } }), []);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    oceanUniforms.uTime.value += dt;
    if (surfMatRef.current) {
      surfMatRef.current.uniforms.uTime.value += dt;
    }
  });

  return (
    <group name="ArabianSea-ReflectiveWater">
      <mesh position={[0, -0.35, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[8000, 8000, 72, 72]} />
        <shaderMaterial
          vertexShader={OCEAN_VERTEX}
          fragmentShader={OCEAN_FRAGMENT}
          uniforms={oceanUniforms}
        />
      </mesh>
      {surfGeo && (
        <mesh geometry={surfGeo}>
          <shaderMaterial
            ref={surfMatRef}
            vertexShader={SURF_VERTEX}
            fragmentShader={SURF_FRAGMENT}
            uniforms={surfUniforms}
            transparent
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
}
