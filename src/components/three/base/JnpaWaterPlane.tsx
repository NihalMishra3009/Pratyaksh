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

  float smin2(float a, float b, float k) {
    float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
  }

  // Curved Nhava mangrove peninsula SDF matching sampleNorthBankShoreZ & sampleNorthBankOuterZ
  float nhavaPeninsulaDistance(vec2 xz) {
    if (xz.y > -75.0) return 999.0;
    float cx = clamp(xz.x, -32.0, 520.0);
    float dx = max(0.0, -32.0 - xz.x);
    float edgeEast = max(0.0, xz.x - 520.0);
    float t = clamp((cx + 62.0) / 560.0, 0.001, 1.0);
    float zSouth = min(-99.0, -107.0 - max(0.0, cx - 60.0) * 0.022 + sin(cx * 0.028) * 6.5);
    float zNorth = -132.0 - pow(t, 0.72) * 172.0 + sin(cx * 0.019 + 0.4) * 5.5;
    float midZ = 0.5 * (zSouth + zNorth);
    float halfH = max(12.0, 0.5 * (zSouth - zNorth));
    float bandDist = abs(xz.y - midZ) - halfH;
    float outX = max(dx, edgeEast);
    float dBand = length(vec2(outX, max(bandDist, 0.0))) + min(max(outX, bandDist), 0.0);
    float dCape = (length((xz - vec2(-32.0, -132.0)) / vec2(28.0, 31.0)) - 1.0) * 28.0;
    return smin2(dBand, dCape, 8.0);
  }

  // Signed distance outside concrete quay walls, offshore piers, BMCT, BPCL, and curved Nhava bank
  float harborEdgeDistance(vec2 xz) {
    // Main NSIGT / NSICT / NSFT offshore piers (-32..-24, -74..48)
    float dPiers = sdBox2(xz, vec2(-28.0, -13.0), vec2(4.5, 61.5));
    // Mainland container backup yard & southern coast (-10..528, -88.5..520)
    float dMainland = sdBox2(xz, vec2(259.0, 215.75), vec2(269.0, 304.25));
    // GTI angled pier (center [-40, 69], rotY = -0.35, 8u x 46u)
    float dGti = sdRotatedBox2(xz, vec2(-40.0, 69.0), vec2(4.2, 23.2), -0.35);
    // BPCL Liquid / Coastal Feeder Jetty (X = -52..-38, Z = 96..114)
    float dBpcl = sdBox2(xz, vec2(-45.0, 105.0), vec2(7.2, 9.2));
    // BMCT 4th Terminal reclaimed slab (center [-86, 152], rotY = -0.35, lx in [-26..16], lz in [-42..42])
    const float cs = 0.93937271;
    const float sn = -0.34289781;
    vec2 bmctCenter = vec2(-86.0 + (-5.0) * cs, 152.0 - (-5.0) * sn);
    float dBmct = sdRotatedBox2(xz, bmctCenter, vec2(21.2, 42.2), -0.35);
    // Curved northern Nhava mangrove peninsula bank (eliminates straight upper-left SDF edge)
    float dNhava = nhavaPeninsulaDistance(xz);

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
  uniform vec3 uMurkColor;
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

  // Broadened GGX NDF for smooth coastal sun/moon sheen without harsh pinpoint spikes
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

    // Distance-based ripple/swell attenuation -> calm silky band near horizon (zero static noise)
    float nearFade = 1.0 - smoothstep(120.0, 480.0, dist);
    float swellFade = 1.0 - smoothstep(320.0, 1450.0, dist);

    float harborDist = dist < 620.0 ? harborEdgeDistance(xz) : 999.0;
    float berthCalm = dist < 620.0 ? mix(0.65, 1.0, smoothstep(0.0, 16.0, max(0.0, harborDist))) : 1.0;

    // 1. Domain-warped multi-octave directional swell + broad wind-gust macro variation
    vec2 w0 = normalize(uWindDir);
    vec2 w1 = rotate2D(w0, 0.5759);   // +33 deg
    vec2 w2 = rotate2D(w0, -0.7505);  // -43 deg

    vec2 warp = dist < 620.0
      ? vec2(
          valueNoise(xz * 0.014 + w0 * (uTime * 0.024)),
          valueNoise(xz * 0.014 + vec2(7.3, -4.1) + w0 * (uTime * 0.024))
        ) - 0.5
      : vec2(0.0);
    float macroGust = dist < 900.0
      ? mix(0.76, 1.18, valueNoise(xz * 0.008 + w1 * (uTime * 0.012)))
      : 1.0;

    vec2 uvSwellA = rotate2D((xz + warp * 14.0) * 0.011, 0.14) + w0 * (uTime * 0.009);
    vec2 uvSwellB = rotate2D((xz - warp * 9.0) * 0.024, -0.78) + w1 * (uTime * 0.015);
    vec2 n0 = texture2D(uNormalMap, uvSwellA).xy * 2.0 - 1.0;
    vec2 n1 = texture2D(uNormalMap, uvSwellB).xy * 2.0 - 1.0;
    vec2 n2 = vec2(0.0);
    if (nearFade > 0.005) {
      vec2 uvChopMid = rotate2D((xz + warp * 4.5) * 0.056, 1.08) + w2 * (uTime * 0.022);
      n2 = texture2D(uNormalMap, uvChopMid).xy * 2.0 - 1.0;
    }

    vec2 combinedSlope =
      (n0 * 0.42 + n1 * 0.34) * swellFade +
      (n2 * 0.24) * nearFade;

    float slopeGain = uChoppiness * berthCalm * macroGust * 0.22;
    vec3 N = normalize(vec3(-combinedSlope.x * slopeGain, 1.0, -combinedSlope.y * slopeGain));

    // 2. Schlick Fresnel (F0 = 0.024) + calm grazing horizon blend
    float NdotV = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 0.024 + 0.976 * pow(1.0 - NdotV, 5.0);

    // 3. Sky-horizon & soft cloud reflection perturbed smoothly by coastal swells
    vec3 R = reflect(-V, N);
    R.y = max(R.y, 0.015);
    float skyElev = smoothstep(0.0, 0.42, R.y);
    vec3 skyBaseRefl = mix(uSkyHorizon, uSkyZenith, skyElev);

    vec2 cloudCoord = (R.xz / (R.y + 0.20)) * 0.38 + vec2(uTime * 0.007, -uTime * 0.004);
    float cloudA = valueNoise(cloudCoord);
    float cloudB = valueNoise(rotate2D(cloudCoord * 2.1, 0.72) + vec2(-uTime * 0.003, 0.006));
    float wisp = smoothstep(0.46, 0.84, cloudA * 0.65 + cloudB * 0.35);
    vec3 cloudTint = mix(
      mix(uSkyHorizon * 0.96, uSkyZenith * 0.80, uCloudiness),
      uSkyHorizon * 0.88,
      uNightMix
    );
    vec3 reflColor = mix(skyBaseRefl, cloudTint, wisp * mix(0.20, 0.38, uCloudiness) * (1.0 - skyElev * 0.42));

    // 4. Depth-graded Arabian Sea palette (mid-harbor blue-teal -> shallow olive-teal quay murk)
    // Fade shallow murk/AO smoothly at upper-left channel/horizon distances so far shorelines blend cleanly
    float shoreDetailDistFade = 1.0 - smoothstep(260.0, 620.0, dist);
    float midCoastalT = (1.0 - smoothstep(8.0, 95.0, max(0.0, harborDist))) * shoreDetailDistFade;
    float quayMurkT = (1.0 - smoothstep(0.0, 22.0, max(0.0, harborDist))) * shoreDetailDistFade;
    vec3 waterBody = mix(uDeepColor, uShallowColor, midCoastalT * 0.72);
    waterBody = mix(waterBody, uMurkColor, quayMurkT * 0.65);

    // Softened quay contact darkening (no hard shadow stripe)
    float contactAO = mix(1.0, mix(0.62, 1.0, smoothstep(0.0, 12.0, max(0.0, harborDist))), shoreDetailDistFade);
    float ndl = max(0.24, dot(N, uSunDir));
    vec3 diffuseWater = waterBody * (0.42 + 0.36 * ndl) * contactAO;

    // Gentle swell crest-vs-trough shading modulation
    float swellShade = clamp(dot(combinedSlope, vec2(0.6, 0.6)) * 0.22 + 0.5, 0.0, 1.0);
    diffuseWater *= mix(0.90, 1.10, swellShade);

    float reflAO = mix(1.0, mix(0.64, 1.0, smoothstep(0.0, 7.5, max(0.0, harborDist))), shoreDetailDistFade);
    float horizonReflMix = clamp(max(fresnel * 0.86, (1.0 - swellFade) * 0.35), 0.0, 0.92);
    vec3 color = mix(diffuseWater, reflColor * reflAO, horizonReflMix);

    // 5. Broadened specular roughness lobes for natural solar/lunar sheen track
    vec3 H = normalize(uSunDir + V);
    float NdotH = clamp(dot(N, H), 0.0, 1.0);
    float NdotL = clamp(dot(N, uSunDir), 0.0, 1.0);
    float sheen = D_GGX(NdotH, 0.36) * 0.012 + D_GGX(NdotH, 0.40) * 0.016;
    vec3 specular = uSunColor * sheen * NdotL * (0.18 + 0.82 * fresnel) * 1.9 * uSunGlintScale * reflAO;
    color += specular;

    // 6. Feathered low-frequency shoreline breakup + storm-only whitecaps (skipped beyond nearFade)
    if (nearFade > 0.005) {
      float fMacro = valueNoise(xz * 0.18 + w0 * (uTime * 0.08));
      float fMed = valueNoise(rotate2D(xz * 0.55, 0.61) - w1 * (uTime * 0.12));
      float fBlend = fMacro * 0.62 + fMed * 0.38;

      // Smoothly feather protected creek/channel mask (replaces hard axis-aligned step cuts)
      float inBackCreek = smoothstep(-38.0, -28.0, xz.x) * (1.0 - smoothstep(-82.0, -70.0, xz.y));
      float inInnerLagoon =
        smoothstep(-28.0, -21.0, xz.x) *
        smoothstep(-80.0, -70.0, xz.y) *
        (1.0 - smoothstep(48.0, 60.0, xz.y));
      float exposedShoreMask = 1.0 - max(inBackCreek, inInnerLagoon);

      float maxFoamWidth = 0.85 + fBlend * 1.45;
      float innerFeather = smoothstep(-0.30, 0.35, harborDist);
      float outerFeather = 1.0 - smoothstep(0.40, maxFoamWidth, max(0.0, harborDist));
      float shoreLace = innerFeather * outerFeather * smoothstep(0.38, 0.78, fBlend) * exposedShoreMask;
      float shoreStrength = mix(0.24, 0.46, clamp(uWhitecapAmount * 1.6, 0.0, 1.0));

      // Open-water whitecaps: 0 on calm/clear days, soft crests only during heavy wind/rain
      float chopPeak = clamp(length(combinedSlope) * 1.30, 0.0, 1.0);
      float whitecap = smoothstep(0.76, 0.96, chopPeak * 0.65 + fMacro * 0.35)
        * smoothstep(0.46, 0.82, fMed)
        * uWhitecapAmount
        * berthCalm;

      float totalFoam = clamp(shoreLace * shoreStrength + whitecap * 0.50, 0.0, 0.65) * nearFade;
      vec3 foamColor = mix(vec3(0.72, 0.85, 0.88), vec3(0.18, 0.25, 0.36), uNightMix);
      color = mix(color, foamColor, totalFoam);
    }

    // 7. Seamless exponential horizon fog + outer plane edge blend
    float expFog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
    float edgeHorizon = smoothstep(1600.0, 3600.0, dist);
    float fogFactor = clamp(max(expFog, edgeHorizon), 0.0, 1.0);
    color = mix(color, uFogColor, fogFactor);

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Depth-graded Arabian Sea linear color anchors (deep coastal slate-teal harbor tones)
const DAY_DEEP_BASE = new THREE.Color(0.08, 0.21, 0.24);
const DAY_SHALLOW_BASE = new THREE.Color(0.12, 0.28, 0.32);
const DAY_MURK_BASE = new THREE.Color(0.12, 0.28, 0.32);
const NIGHT_DEEP_BASE = new THREE.Color('#020b16');
const NIGHT_SHALLOW_BASE = new THREE.Color('#051828');
const NIGHT_MURK_BASE = new THREE.Color('#05161c');

/**
 * Single-pass custom GLSL Arabian Sea water shader for JNPA Digital Twin.
 * Zero planar reflection passes; updates uniforms directly via materialRef in useFrame
 * synced to Day/Night and IMD weather presets.
 */
export function JnpaWaterPlane({ nightMode = false }: { nightMode?: boolean }) {
  const normalMap = useMemo(() => getOceanWaveNormalMap(), []);
  const geometry = useMemo(() => new THREE.PlaneGeometry(8000, 8000, 64, 64), []);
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
      uDeepColor: { value: initialNight ? new THREE.Color('#020b16') : new THREE.Color(0.08, 0.21, 0.24) },
      uShallowColor: { value: initialNight ? new THREE.Color('#051828') : new THREE.Color(0.12, 0.28, 0.32) },
      uMurkColor: { value: initialNight ? new THREE.Color('#05161c') : new THREE.Color(0.12, 0.28, 0.32) },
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
      murkCol: new THREE.Color(),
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
      scratch.murkCol.copy(NIGHT_MURK_BASE);
    } else {
      scratch.presetDeep.set(preset.seaDeepDay).multiplyScalar(0.55);
      scratch.presetShallow.set(preset.seaShallowDay).multiplyScalar(0.48);
      scratch.deepCol.copy(DAY_DEEP_BASE).lerp(scratch.presetDeep, 0.35);
      scratch.shallowCol.copy(DAY_SHALLOW_BASE).lerp(scratch.presetShallow, 0.30);
      scratch.murkCol.copy(DAY_MURK_BASE);
    }

    scratch.skyZenith.set(isNight ? preset.skyZenithNight : preset.skyZenithDay);
    scratch.skyHorizon.set(isNight ? preset.fogNightColor : preset.fogDayColor);
    scratch.fogCol.set(isNight ? preset.fogNightColor : preset.fogDayColor);

    (u.uSunColor.value as THREE.Color).lerp(scratch.sunCol, k);
    (u.uDeepColor.value as THREE.Color).lerp(scratch.deepCol, k);
    (u.uShallowColor.value as THREE.Color).lerp(scratch.shallowCol, k);
    (u.uMurkColor.value as THREE.Color).lerp(scratch.murkCol, k);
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
