import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { buildMergedGeometry, type GeometryPart } from '../../../utils/geoHelpers';
import { buildPolylineRibbonGeometry } from '../../../utils/gisProjection';
import { getOceanWaveNormalMap } from '../../../utils/pbrTextures';
import { NO_OP_RAYCAST } from '../sharedAssets';
import { usePortStore } from '../../../store/usePortStore';
import { WEATHER_PRESETS } from '../../../simulation/weatherConfig';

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
  uniform float uWaveDistortion;
  varying vec3 vWorldPos;
  varying float vWaveCrest;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float w1 = sin(wp.x * 0.052 + wp.z * 0.030 + uTime * 1.45) * 0.072;
    float w2 = cos(wp.x * 0.092 - wp.z * 0.065 - uTime * 1.85) * 0.052;
    float w3 = sin(wp.x * 0.17 + wp.z * 0.13 + uTime * 2.35) * 0.034;
    float w4 = cos(wp.x * 0.28 + wp.z * 0.24 - uTime * 3.0) * 0.018;
    float waveHeight = (w1 + w2 + w3 + w4) * uWaveDistortion;
    wp.y += waveHeight;
    vWaveCrest = clamp((waveHeight + 0.045) / max(0.17, 0.17 * uWaveDistortion), 0.0, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const OCEAN_FRAGMENT = /* glsl */ `
  uniform sampler2D uNormalMap;
  uniform float uTime;
  uniform float uWaveDistortion;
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
    // Two primary rotated non-commensurate normal UV octaves (0° @ 1.0, 37° @ 0.57) + broad swell (0.14)
    // Eliminates repeating diagonal moire across wide horizon views
    vec2 uvBase = vWorldPos.xz * 0.015;
    vec2 uv1 = uvBase * 1.0 + vec2(uTime * 0.025, uTime * 0.014);
    vec2 uv2 = rotateUV(uvBase * 0.57, 0.6458) + vec2(-uTime * 0.019, uTime * 0.031);
    vec2 uv3 = rotateUV(uvBase * 0.14, -0.4014) + vec2(uTime * 0.008, -uTime * 0.011);

    vec3 n1 = texture2D(uNormalMap, uv1).xyz * 2.0 - 1.0;
    vec3 n2 = texture2D(uNormalMap, uv2).xyz * 2.0 - 1.0;
    vec3 n3 = texture2D(uNormalMap, uv3).xyz * 2.0 - 1.0;
    vec3 noise = n1 * 0.44 + n2 * 0.36 + n3 * 0.20;
    float chopGain = 0.26 * clamp(uWaveDistortion, 0.85, 2.2);
    vec3 N = normalize(vec3(noise.x * chopGain, 1.0, noise.y * chopGain));

    vec3 toCam = cameraPosition - vWorldPos;
    float dist = length(toCam);
    vec3 V = toCam / max(dist, 0.001);

    float cosTheta = clamp(dot(N, V), 0.0, 1.0);
    // Calibrated Schlick Fresnel: F0 = 0.02 for seawater
    float fresnel = 0.02 + 0.98 * pow(1.0 - cosTheta, 5.0);

    vec3 R = reflect(-V, N);
    float skyGrad = smoothstep(0.0, 0.45, max(0.0, R.y));
    vec3 reflColor = mix(uSkyHorizon, uSkyZenith, skyGrad);

    float coastalBlend = smoothstep(-260.0, -24.0, vWorldPos.x);
    vec3 waterBase = mix(uDeepColor, uShallowColor, coastalBlend * 0.64);

    float chop = smoothstep(0.18, 0.90, abs(noise.x) * 0.55 + abs(noise.z) * 0.55);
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
      uWaveDistortion: { value: 1.0 },
      uSunDir: { value: new THREE.Vector3(140, 82, -85).normalize() },
      uSunColor: { value: new THREE.Color('#fff2d6') },
      uDeepColor: { value: new THREE.Color('#062d47') },
      uShallowColor: { value: new THREE.Color('#0f5870') },
      uSkyZenith: { value: new THREE.Color('#5a92c4') },
      uSkyHorizon: { value: new THREE.Color('#9ec0d6') },
      uFogColor: { value: new THREE.Color('#c8dced') },
      uFogDensity: { value: 0.00072 },
    }),
    [normalMap]
  );

  useEffect(() => {
    oceanUniforms.uSunDir.value
      .set(nightMode ? -95 : 140, nightMode ? 72 : 82, nightMode ? -105 : -85)
      .normalize();
  }, [oceanUniforms, nightMode]);

  const weatherTargets = useMemo(
    () => ({
      sunCol: new THREE.Color(),
      deepCol: new THREE.Color(),
      shallowCol: new THREE.Color(),
      skyZenith: new THREE.Color(),
      skyHorizon: new THREE.Color(),
      fogCol: new THREE.Color(),
    }),
    []
  );

  // Rolling coastal surf ribbons hugging concrete seawalls, BMCT, & northern breakwater
  const surfGeo = useMemo(() => {
    const parts: GeometryPart[] = [];
    const strips: [number, number][][] = [
      [[-32.5, -74], [-32.5, -48]],
      [[-32.5, -46], [-32.5, -2]],
      [[-32.5, 0], [-32.5, 48]],
      [[-36.5, 48], [-51.5, 90]],
      [[-96.0, 102.7], [-124.8, 181.6]],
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
    const { weatherMode, simPaused, simSpeed } = usePortStore.getState();
    const preset = WEATHER_PRESETS[weatherMode];
    const effDt = (simPaused ? 0 : dt * simSpeed) * preset.waveSpeedMult;

    oceanUniforms.uTime.value += effDt;
    if (surfMatRef.current) {
      surfMatRef.current.uniforms.uTime.value += effDt;
    }

    const k = 1 - Math.exp(-2.2 * dt);
    oceanUniforms.uWaveDistortion.value = THREE.MathUtils.damp(
      oceanUniforms.uWaveDistortion.value,
      preset.waveDistortion,
      2.2,
      dt
    );
    oceanUniforms.uFogDensity.value = THREE.MathUtils.damp(
      oceanUniforms.uFogDensity.value,
      nightMode ? preset.fogDensityNight : preset.fogDensityDay,
      2.2,
      dt
    );

    weatherTargets.sunCol.set(nightMode ? '#9fc2f0' : preset.sunColor);
    weatherTargets.deepCol.set(nightMode ? '#041326' : preset.seaDeepDay);
    weatherTargets.shallowCol.set(nightMode ? '#092642' : preset.seaShallowDay);
    weatherTargets.skyZenith.set(nightMode ? preset.skyZenithNight : preset.skyZenithDay);
    weatherTargets.skyHorizon.set(nightMode ? preset.fogNightColor : preset.fogDayColor);
    weatherTargets.fogCol.set(nightMode ? preset.fogNightColor : preset.fogDayColor);

    oceanUniforms.uSunColor.value.lerp(weatherTargets.sunCol, k);
    oceanUniforms.uDeepColor.value.lerp(weatherTargets.deepCol, k);
    oceanUniforms.uShallowColor.value.lerp(weatherTargets.shallowCol, k);
    oceanUniforms.uSkyZenith.value.lerp(weatherTargets.skyZenith, k);
    oceanUniforms.uSkyHorizon.value.lerp(weatherTargets.skyHorizon, k);
    oceanUniforms.uFogColor.value.lerp(weatherTargets.fogCol, k);
  });

  return (
    <group name="ArabianSea-ReflectiveWater">
      <mesh position={[0, -0.35, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={NO_OP_RAYCAST}>
        <planeGeometry args={[8000, 8000, 64, 64]} />
        <shaderMaterial
          vertexShader={OCEAN_VERTEX}
          fragmentShader={OCEAN_FRAGMENT}
          uniforms={oceanUniforms}
        />
      </mesh>
      {surfGeo && (
        <mesh geometry={surfGeo} raycast={NO_OP_RAYCAST}>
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
