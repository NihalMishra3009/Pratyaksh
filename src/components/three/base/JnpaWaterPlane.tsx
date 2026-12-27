import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getOceanWaveNormalMap } from '../../../utils/pbrTextures';
import { NO_OP_RAYCAST } from '../sharedAssets';
import { usePortStore } from '../../../store/usePortStore';
import { WEATHER_PRESETS } from '../../../simulation/weatherConfig';

const HARBOR_SDF_GLSL = /* glsl */ `
  float sdBox2(vec2 p, vec2 c, vec2 b) {
    vec2 d = abs(p - c) - b;
    return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  }

  float sdRotatedBox2(vec2 p, vec2 c, vec2 b, float rotY) {
    vec2 rel = p - c;
    float cs = cos(rotY);
    float sn = sin(rotY);
    vec2 localP = vec2(rel.x * cs - rel.y * sn, rel.x * sn + rel.y * cs);
    vec2 d = abs(localP) - b;
    return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  }

  // Signed distance outside concrete quay walls, offshore piers, BMCT, BPCL, and Nhava bank
  float harborEdgeDistance(vec2 xz) {
    // Main NSIGT / NSICT / NSFT offshore piers (-32..-24, -74..48)
    float dPiers = sdBox2(xz, vec2(-28.0, -13.0), vec2(4.5, 61.5));
    // Mainland container backup yard & southern coast (-10..528, -80..520)
    float dMainland = sdBox2(xz, vec2(259.0, 220.0), vec2(269.0, 300.0));
    // GTI angled pier (center [-40, 69], rotY = -0.35, 8u x 46u)
    float dGti = sdRotatedBox2(xz, vec2(-40.0, 69.0), vec2(4.2, 23.2), -0.35);
    // BPCL Liquid / Coastal Feeder Jetty (X = -52..-38, Z = 96..114)
    float dBpcl = sdBox2(xz, vec2(-45.0, 105.0), vec2(7.2, 9.2));
    // BMCT 4th Terminal reclaimed slab (center [-86, 152], rotY = -0.35, lx in [-26..16], lz in [-42..42])
    float cs = cos(-0.35);
    float sn = sin(-0.35);
    vec2 bmctCenter = vec2(-86.0 + (-5.0) * cs, 152.0 - (-5.0) * sn);
    float dBmct = sdRotatedBox2(xz, bmctCenter, vec2(21.2, 42.2), -0.35);
    // Northern Nhava mangrove peninsula bank
    float dNhava = sdBox2(xz, vec2(180.0, -186.0), vec2(236.0, 95.0));

    return min(min(dPiers, dMainland), min(min(dGti, dBpcl), min(dBmct, dNhava)));
  }
`;

const OCEAN_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uWaveDistortion;
  uniform vec2 uWindDir;

  varying vec3 vWorldPos;

  ${HARBOR_SDF_GLSL}

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float harborDist = harborEdgeDistance(wp.xz);

    // Strictly zero displacement near quay walls, docks, mudflats & ships; very subtle offshore swell only
    float shoreMask = smoothstep(2.0, 26.0, harborDist);
    float farMask = 1.0 - smoothstep(1100.0, 3000.0, length(wp.xz));
    float dispScale = uWaveDistortion * shoreMask * farMask;

    vec2 d1 = normalize(uWindDir);
    vec2 d2 = vec2(d1.x * 0.5299 - d1.y * 0.8480, d1.x * 0.8480 + d1.y * 0.5299); // +58 deg
    vec2 d3 = vec2(d1.x * 0.7771 + d1.y * 0.6293, -d1.x * 0.6293 + d1.y * 0.7771); // -39 deg

    float w1 = sin(dot(wp.xz, d1) * 0.042 + uTime * 0.95) * 0.018;
    float w2 = cos(dot(wp.xz, d2) * 0.071 - uTime * 1.18) * 0.012;
    float w3 = sin(dot(wp.xz, d3) * 0.115 + uTime * 1.45) * 0.007;

    wp.y += (w1 + w2 + w3) * dispScale;
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const OCEAN_FRAGMENT = /* glsl */ `
  uniform sampler2D uNormalMap;
  uniform float uTime;
  uniform float uChoppiness;
  uniform float uWhitecapAmount;
  uniform float uSunGlintScale;
  uniform float uCloudiness;
  uniform float uNightMix;
  uniform vec2 uWindDir;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uSkyZenith;
  uniform vec3 uSkyHorizon;
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  varying vec3 vWorldPos;

  ${HARBOR_SDF_GLSL}

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  vec2 rotate2D(vec2 v, float angle) {
    float c = cos(angle);
    float s = sin(angle);
    return vec2(v.x * c - v.y * s, v.x * s + v.y * c);
  }

  // GGX NDF for crisp broken solar/lunar micro-glints across individual ripple facets
  float D_GGX(float NdotH, float roughness) {
    float a = roughness * roughness;
    float a2 = a * a;
    float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
    return a2 / (3.14159265 * denom * denom + 1e-5);
  }

  void main() {
    vec2 xz = vWorldPos.xz;
    vec3 toCam = cameraPosition - vWorldPos;
    float dist = length(toCam);
    vec3 V = toCam / max(dist, 0.001);

    // Keep dense ripples crisp near ships & piers, fading smoothly into liquid swell offshore
    float microFade = 1.0 - smoothstep(260.0, 950.0, dist);
    float chopFade = 1.0 - smoothstep(700.0, 2400.0, dist);

    float harborDist = harborEdgeDistance(xz);
    float berthCalm = mix(0.62, 1.0, smoothstep(0.0, 14.0, max(0.0, harborDist)));

    // 1. Primary surface detail: 4 non-orthogonal, non-commensurate rotated normal-map scales
    // 1 world unit = 10m -> scales 0.023..0.289 map swell down to capillary ripples
    vec2 w0 = normalize(uWindDir);
    vec2 w1 = rotate2D(w0, 0.5585);   // +32 deg
    vec2 w2 = rotate2D(w0, -0.7156);  // -41 deg
    vec2 w3 = rotate2D(w0, 1.1345);   // +65 deg

    vec2 uvSwell = rotate2D(xz * 0.023, 0.18) + w0 * (uTime * 0.011);
    vec2 uvChop = rotate2D(xz * 0.061, -0.89) + w1 * (uTime * 0.019);
    vec2 uvRipple = rotate2D(xz * 0.137, 1.24) + w2 * (uTime * 0.028);
    vec2 uvCapillary = rotate2D(xz * 0.289, -2.06) + w3 * (uTime * 0.039);

    vec2 n0 = texture2D(uNormalMap, uvSwell).xy * 2.0 - 1.0;
    vec2 n1 = texture2D(uNormalMap, uvChop).xy * 2.0 - 1.0;
    vec2 n2 = texture2D(uNormalMap, uvRipple).xy * 2.0 - 1.0;
    vec2 n3 = texture2D(uNormalMap, uvCapillary).xy * 2.0 - 1.0;

    // Gentle close-up isotropic noise gradient (reduced ~53% to prevent grainy static)
    vec2 microUv = xz * 0.52 + w0 * (uTime * 0.35);
    float me = 0.08;
    vec2 microNoiseGrad = vec2(
      valueNoise(microUv + vec2(me, 0.0)) - valueNoise(microUv - vec2(me, 0.0)),
      valueNoise(microUv + vec2(0.0, me)) - valueNoise(microUv - vec2(0.0, me))
    ) * 0.18;

    vec2 combinedSlope =
      (n0 * 0.28 + n1 * 0.34) * chopFade +
      (n2 * 0.24 + n3 * 0.11 + microNoiseGrad) * microFade;

    float slopeGain = uChoppiness * berthCalm * 0.52;
    vec3 N = normalize(vec3(-combinedSlope.x * slopeGain, 1.0, -combinedSlope.y * slopeGain));

    // 2. Schlick Fresnel (F0 = 0.025)
    float NdotV = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 0.025 + 0.975 * pow(1.0 - NdotV, 5.0);

    // 3. Broken sky + wispy cloud reflection perturbed by every ripple normal
    vec3 R = reflect(-V, N);
    R.y = max(R.y, 0.012);
    float skyElev = smoothstep(0.0, 0.36, R.y);
    vec3 skyBaseRefl = mix(uSkyHorizon, uSkyZenith, skyElev);

    vec2 cloudCoord = (R.xz / (R.y + 0.18)) * 0.42 + vec2(uTime * 0.008, -uTime * 0.005);
    float cloudA = valueNoise(cloudCoord);
    float cloudB = valueNoise(rotate2D(cloudCoord * 2.35, 0.78) + vec2(-uTime * 0.004, 0.007));
    float wisp = smoothstep(0.44, 0.82, cloudA * 0.65 + cloudB * 0.35);
    vec3 cloudTint = mix(
      mix(uSkyHorizon * 0.96, uSkyZenith * 0.78, uCloudiness),
      uSkyHorizon * 0.88,
      uNightMix
    );
    vec3 reflColor = mix(skyBaseRefl, cloudTint, wisp * mix(0.24, 0.44, uCloudiness) * (1.0 - skyElev * 0.40));

    // 4. Deep dark Arabian Sea base palette + dark pier contact AO
    float coastalT = 1.0 - smoothstep(2.0, 42.0, max(0.0, harborDist));
    vec3 waterBody = mix(uDeepColor, uShallowColor, coastalT * 0.55);

    // Contact AO right next to concrete piers, jetties & embankments so structures sit grounded IN water
    float contactAO = mix(0.56, 1.0, smoothstep(0.0, 8.0, max(0.0, harborDist)));
    float ndl = max(0.20, dot(N, uSunDir));
    vec3 diffuseWater = waterBody * (0.36 + 0.38 * ndl) * contactAO;

    // Subtle localized ripple shading contrast so water facets remain readable in downward aerial view
    float facetDepth = clamp(dot(combinedSlope, vec2(0.7, 0.7)) * 0.28 + 0.5, 0.0, 1.0);
    diffuseWater *= mix(0.88, 1.12, facetDepth);

    // Blend dark absorptive water body with distorted sky/cloud reflections via Fresnel
    float reflAO = mix(0.58, 1.0, smoothstep(0.0, 5.5, max(0.0, harborDist)));
    vec3 color = mix(diffuseWater, reflColor * reflAO, clamp(fresnel * 0.88, 0.0, 0.92));

    // 5. Softened shimmering GGX sheen across ripples (avoids harsh isolated white pixel speckles)
    vec3 H = normalize(uSunDir + V);
    float NdotH = clamp(dot(N, H), 0.0, 1.0);
    float NdotL = clamp(dot(N, uSunDir), 0.0, 1.0);
    float sparkle = D_GGX(NdotH, 0.050) * 0.007 + D_GGX(NdotH, 0.095) * 0.009;
    vec3 specular = uSunColor * sparkle * NdotL * fresnel * 2.6 * uSunGlintScale * reflAO;
    color += specular;

    // 6. Tight patchy shoreline foam along exposed harbor walls + storm-only whitecaps
    float fNoise1 = valueNoise(xz * 1.45 + vec2(uTime * 0.16, -uTime * 0.12));
    float fNoise2 = valueNoise(rotate2D(xz * 3.25, 0.61) - vec2(uTime * 0.24, uTime * 0.19));
    float fNoise = fNoise1 * 0.58 + fNoise2 * 0.42;

    // Suppress shoreline foam inside the narrow protected creek/channel behind DOCK-01..05
    float inBackCreek = step(-33.5, xz.x) * step(xz.y, -76.0);
    float inInnerLagoon = step(-24.5, xz.x) * step(-76.0, xz.y) * step(xz.y, 54.0);
    float exposedShoreMask = 1.0 - max(inBackCreek, inInnerLagoon);

    // Narrow 0.6..1.9 unit waterline edge, heavily broken by high-frequency noise
    float maxFoamWidth = 0.65 + fNoise * 1.25;
    float shoreBand = (1.0 - smoothstep(0.0, maxFoamWidth, max(0.0, harborDist))) * step(-0.25, harborDist);
    float shoreLace = shoreBand * smoothstep(0.46, 0.80, fNoise) * exposedShoreMask;
    float shoreStrength = mix(0.28, 0.52, clamp(uWhitecapAmount * 1.6, 0.0, 1.0));

    // Open-water whitecaps: 0 on calm/clear days, subtle only during squall/monsoon/cyclone
    float chopPeak = clamp(length(combinedSlope) * 1.35, 0.0, 1.0);
    float whitecap = smoothstep(0.74, 0.96, chopPeak * 0.68 + fNoise1 * 0.32)
      * smoothstep(0.48, 0.84, fNoise2)
      * uWhitecapAmount
      * berthCalm;

    float totalFoam = clamp(shoreLace * shoreStrength + whitecap * 0.55, 0.0, 0.72) * microFade;
    vec3 foamColor = mix(vec3(0.72, 0.79, 0.84), vec3(0.18, 0.25, 0.36), uNightMix);
    color = mix(color, foamColor, totalFoam);

    // 7. Seamless exponential horizon fog + outer plane edge blend
    float expFog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
    float edgeHorizon = smoothstep(1850.0, 3850.0, dist);
    float fogFactor = clamp(max(expFog, edgeHorizon), 0.0, 1.0);
    color = mix(color, uFogColor, fogFactor);

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Rich deep harbor navy-blue Arabian Sea linear target anchors
const DAY_DEEP_BASE = new THREE.Color('#082232');
const DAY_SHALLOW_BASE = new THREE.Color('#0e3444');
const NIGHT_DEEP_BASE = new THREE.Color('#020b16');
const NIGHT_SHALLOW_BASE = new THREE.Color('#051828');

/**
 * Single-pass custom GLSL Arabian Sea water shader for JNPA Digital Twin.
 * Zero planar reflection passes; updates uniforms directly via materialRef in useFrame
 * synced to Day/Night and IMD weather presets.
 */
export function JnpaWaterPlane({ nightMode = false }: { nightMode?: boolean }) {
  const normalMap = useMemo(() => getOceanWaveNormalMap(), []);
  const geometry = useMemo(() => new THREE.PlaneGeometry(8000, 8000, 96, 96), []);
  const materialRef = useRef<THREE.ShaderMaterial>(null);

  const oceanUniforms = useMemo(() => {
    const initialNight = usePortStore.getState().nightMode;
    return {
      uNormalMap: { value: normalMap },
      uTime: { value: 0 },
      uWaveDistortion: { value: 0.85 },
      uChoppiness: { value: 1.0 },
      uWhitecapAmount: { value: 0.0 },
      uSunGlintScale: { value: 1.0 },
      uCloudiness: { value: 0.28 },
      uNightMix: { value: initialNight ? 1.0 : 0.0 },
      uWindDir: { value: new THREE.Vector2(-0.707, 0.707) },
      uSunDir: { value: new THREE.Vector3(140, 82, -85).normalize() },
      uSunColor: { value: new THREE.Color('#fff0d4') },
      uDeepColor: { value: new THREE.Color('#082232') },
      uShallowColor: { value: new THREE.Color('#0e3444') },
      uSkyZenith: { value: new THREE.Color(initialNight ? '#040a18' : '#1c4f8a') },
      uSkyHorizon: { value: new THREE.Color(initialNight ? '#102036' : '#bed6e6') },
      uFogColor: { value: new THREE.Color(initialNight ? '#102036' : '#bed6e6') },
      uFogDensity: { value: 0.00068 },
    };
  }, [normalMap]);

  const scratch = useMemo(
    () => ({
      sunDir: new THREE.Vector3(),
      windDir: new THREE.Vector2(),
      sunCol: new THREE.Color(),
      deepCol: new THREE.Color(),
      shallowCol: new THREE.Color(),
      presetDeep: new THREE.Color(),
      presetShallow: new THREE.Color(),
      skyZenith: new THREE.Color(),
      skyHorizon: new THREE.Color(),
      fogCol: new THREE.Color(),
    }),
    []
  );

  useEffect(() => {
    const mat = materialRef.current;
    return () => {
      geometry.dispose();
      mat?.dispose();
    };
  }, [geometry]);

  useFrame((_, rawDelta) => {
    const mat = materialRef.current;
    if (!mat) return;
    const u = mat.uniforms;

    const dt = Math.min(rawDelta, 0.05);
    const {
      weatherMode,
      nightMode: storeNight,
      simPaused,
      simSpeed,
    } = usePortStore.getState();
    const isNight = storeNight ?? nightMode;
    const preset = WEATHER_PRESETS[weatherMode];
    const effDt = (simPaused ? 0 : dt * simSpeed) * preset.waveSpeedMult;

    (u.uTime.value as number) += effDt;

    const k = 1 - Math.exp(-2.4 * dt);

    scratch.sunDir
      .set(isNight ? -95 : 140, isNight ? 72 : 82, isNight ? -105 : -85)
      .normalize();
    (u.uSunDir.value as THREE.Vector3).lerp(scratch.sunDir, k).normalize();

    const windRad = ((preset.windDirDeg + 180) * Math.PI) / 180;
    scratch.windDir.set(Math.sin(windRad), -Math.cos(windRad)).normalize();
    (u.uWindDir.value as THREE.Vector2).lerp(scratch.windDir, k).normalize();

    // Scale ripple steepness & whitecaps strictly by wind/rain (0 whitecaps on calm/clear days)
    const targetChop = THREE.MathUtils.clamp(0.88 + (preset.windKnots - 8) * 0.028, 0.72, 1.95);
    const targetWhitecaps =
      preset.windKnots <= 14 && preset.rainIntensity <= 0.1
        ? 0.0
        : THREE.MathUtils.clamp((preset.windKnots - 14) * 0.016 + preset.rainIntensity * 0.18, 0.0, 0.55);
    const targetGlint = isNight
      ? THREE.MathUtils.lerp(0.75, 0.14, preset.cloudDarkness)
      : THREE.MathUtils.lerp(1.18, 0.18, preset.cloudDarkness);

    u.uWaveDistortion.value = THREE.MathUtils.damp(
      u.uWaveDistortion.value as number,
      preset.waveDistortion,
      2.4,
      dt
    );
    u.uChoppiness.value = THREE.MathUtils.damp(
      u.uChoppiness.value as number,
      targetChop,
      2.4,
      dt
    );
    u.uWhitecapAmount.value = THREE.MathUtils.damp(
      u.uWhitecapAmount.value as number,
      targetWhitecaps,
      2.4,
      dt
    );
    u.uSunGlintScale.value = THREE.MathUtils.damp(
      u.uSunGlintScale.value as number,
      targetGlint,
      2.4,
      dt
    );
    u.uCloudiness.value = THREE.MathUtils.damp(
      u.uCloudiness.value as number,
      preset.cloudCoverage,
      2.4,
      dt
    );
    u.uNightMix.value = THREE.MathUtils.damp(
      u.uNightMix.value as number,
      isNight ? 1.0 : 0.0,
      2.4,
      dt
    );
    u.uFogDensity.value = THREE.MathUtils.damp(
      u.uFogDensity.value as number,
      isNight ? preset.fogDensityNight : preset.fogDensityDay,
      2.4,
      dt
    );

    scratch.sunCol.set(isNight ? '#96bdf0' : preset.sunColor);

    if (isNight) {
      scratch.deepCol.copy(NIGHT_DEEP_BASE);
      scratch.shallowCol.copy(NIGHT_SHALLOW_BASE);
    } else {
      scratch.presetDeep.set(preset.seaDeepDay).multiplyScalar(0.55);
      scratch.presetShallow.set(preset.seaShallowDay).multiplyScalar(0.48);
      scratch.deepCol.copy(DAY_DEEP_BASE).lerp(scratch.presetDeep, 0.35);
      scratch.shallowCol.copy(DAY_SHALLOW_BASE).lerp(scratch.presetShallow, 0.30);
    }

    scratch.skyZenith.set(isNight ? preset.skyZenithNight : preset.skyZenithDay);
    scratch.skyHorizon.set(isNight ? preset.fogNightColor : preset.fogDayColor);
    scratch.fogCol.set(isNight ? preset.fogNightColor : preset.fogDayColor);

    (u.uSunColor.value as THREE.Color).lerp(scratch.sunCol, k);
    (u.uDeepColor.value as THREE.Color).lerp(scratch.deepCol, k);
    (u.uShallowColor.value as THREE.Color).lerp(scratch.shallowCol, k);
    (u.uSkyZenith.value as THREE.Color).lerp(scratch.skyZenith, k);
    (u.uSkyHorizon.value as THREE.Color).lerp(scratch.skyHorizon, k);
    (u.uFogColor.value as THREE.Color).lerp(scratch.fogCol, k);
  });

  return (
    <group name="ArabianSea-ReflectiveWater">
      <mesh
        position={[0, -0.35, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        geometry={geometry}
        raycast={NO_OP_RAYCAST}
      >
        <shaderMaterial
          ref={materialRef}
          vertexShader={OCEAN_VERTEX}
          fragmentShader={OCEAN_FRAGMENT}
          uniforms={oceanUniforms}
        />
      </mesh>
    </group>
  );
}
