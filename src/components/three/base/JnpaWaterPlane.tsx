import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { NO_OP_RAYCAST } from '../sharedAssets';
import { usePortStore } from '../../../store/usePortStore';
import { WEATHER_PRESETS } from '../../../simulation/weatherConfig';
import {
  computeSunDirection,
  getWeatherVisualParams,
  SHARED_SKY_EVALUATE_GLSL,
  SHARED_SKY_NOISE_GLSL,
  SKY_TUNING,
  WATER_TUNING,
} from './skyShaderUtils';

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
    float dPiers = sdBox2(xz, vec2(-28.0, -13.0), vec2(4.5, 61.5));
    float dMainland = sdBox2(xz, vec2(259.0, 215.75), vec2(269.0, 304.25));
    float dGti = sdRotatedBox2(xz, vec2(-40.0, 69.0), vec2(4.2, 23.2), -0.35);
    float dBpcl = sdBox2(xz, vec2(-45.0, 105.0), vec2(7.2, 9.2));
    const float cs = 0.93937271;
    const float sn = -0.34289781;
    vec2 bmctCenter = vec2(-86.0 + (-5.0) * cs, 152.0 - (-5.0) * sn);
    float dBmct = sdRotatedBox2(xz, bmctCenter, vec2(21.2, 42.2), -0.35);
    float dNhava = nhavaPeninsulaDistance(xz);
    return min(min(dPiers, dMainland), min(min(dGti, dBpcl), min(dBmct, dNhava)));
  }
`;

// 6 non-collinear Gerstner-style wave octaves with irrational wavelength/speed ratios (zero horizontal tiling)
const GERSTNER_WAVES_GLSL = /* glsl */ `
  void evalGerstner6(
    vec2 xz,
    vec2 windDirN,
    float t,
    float heightScale,
    out vec3 disp,
    out vec3 normalOut,
    out float crestFactor
  ) {
    disp = vec3(0.0);
    vec3 tangentX = vec3(1.0, 0.0, 0.0);
    vec3 tangentZ = vec3(0.0, 0.0, 1.0);
    float crestAccum = 0.0;

    vec2 dirs[6];
    dirs[0] = windDirN;
    dirs[1] = skyRotate2D(windDirN, 0.67);
    dirs[2] = skyRotate2D(windDirN, -0.53);
    dirs[3] = skyRotate2D(windDirN, 1.39);
    dirs[4] = skyRotate2D(windDirN, -1.21);
    dirs[5] = skyRotate2D(windDirN, 2.08);

    float wavelengths[6];
    wavelengths[0] = 63.7;
    wavelengths[1] = 41.3;
    wavelengths[2] = 27.9;
    wavelengths[3] = 17.6;
    wavelengths[4] = 11.3;
    wavelengths[5] = 7.4;

    float amps[6];
    amps[0] = 0.042;
    amps[1] = 0.031;
    amps[2] = 0.022;
    amps[3] = 0.015;
    amps[4] = 0.010;
    amps[5] = 0.006;

    float steepnesses[6];
    steepnesses[0] = 0.34;
    steepnesses[1] = 0.30;
    steepnesses[2] = 0.28;
    steepnesses[3] = 0.26;
    steepnesses[4] = 0.22;
    steepnesses[5] = 0.18;

    float speedMults[6];
    speedMults[0] = 0.87;
    speedMults[1] = 1.13;
    speedMults[2] = 1.39;
    speedMults[3] = 1.71;
    speedMults[4] = 2.07;
    speedMults[5] = 2.49;

    for (int i = 0; i < 6; i++) {
      vec2 d = dirs[i];
      float k = 6.2831853 / wavelengths[i];
      float a = amps[i] * heightScale;
      float q = steepnesses[i] / max(k * a * 6.0, 0.001);
      float spd = sqrt(9.81 / k) * speedMults[i] * 0.26;
      float phase = dot(d, xz) * k + t * spd;
      float c = cos(phase);
      float s = sin(phase);

      disp.x += q * a * d.x * c;
      disp.z += q * a * d.y * c;
      disp.y += a * s;

      float wa = k * a;
      tangentX += vec3(-q * d.x * d.x * wa * s, d.x * wa * c, -q * d.x * d.y * wa * s);
      tangentZ += vec3(-q * d.x * d.y * wa * s, d.y * wa * c, -q * d.y * d.y * wa * s);
      crestAccum += max(0.0, s) * (amps[i] / 0.042);
    }

    normalOut = normalize(cross(tangentZ, tangentX));
    crestFactor = clamp(crestAccum * 0.34, 0.0, 1.0);
  }
`;

const OCEAN_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uWaveDistortion;
  uniform vec2 uWindDir;

  varying vec3 vWorldPos;
  varying vec3 vGerstnerNormal;
  varying float vCrest;

  ${HARBOR_SDF_GLSL}
  ${SHARED_SKY_NOISE_GLSL}
  ${GERSTNER_WAVES_GLSL}

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float harborDist = harborEdgeDistance(wp.xz);

    // Zero vertical displacement near concrete quays, docks & piers; gentle swell further offshore
    float shoreMask = smoothstep(2.0, 26.0, harborDist);
    float farMask = 1.0 - smoothstep(1050.0, 2800.0, length(wp.xz));
    float dispScale = uWaveDistortion * shoreMask * farMask;

    vec2 windN = normalize(uWindDir + vec2(1e-4, 0.0));
    vec3 disp = vec3(0.0);
    vec3 gNorm = vec3(0.0, 1.0, 0.0);
    float crest = 0.0;
    evalGerstner6(wp.xz, windN, uTime, dispScale, disp, gNorm, crest);

    wp.xyz += disp;
    vWorldPos = wp.xyz;
    vGerstnerNormal = gNorm;
    vCrest = crest * dispScale;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const OCEAN_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uCloudTime;
  uniform float uWaveDistortion;
  uniform float uChopStrength;
  uniform float uFresnelF0;
  uniform float uWhitecapAmount;
  uniform float uSunGlintScale;
  uniform float uCloudCoverage;
  uniform float uCloudDarkness;
  uniform float uNightMix;
  uniform float uLightningFlash;
  uniform vec2 uWindDir;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uDeepColor;
  uniform vec3 uMidColor;
  uniform vec3 uShallowColor;
  uniform vec3 uSkyZenith;
  uniform vec3 uSkyMid;
  uniform vec3 uSkyHorizon;
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  varying vec3 vWorldPos;
  varying vec3 vGerstnerNormal;
  varying float vCrest;

  ${HARBOR_SDF_GLSL}
  ${SHARED_SKY_NOISE_GLSL}
  ${SHARED_SKY_EVALUATE_GLSL}

  // Dual-scale domain-warped FBM height for natural wind-driven capillary/chop ripples
  float evalMicroRippleHeight(vec2 xz, vec2 windN, float t) {
    vec2 wPerp = vec2(-windN.y, windN.x);
    vec2 warp = vec2(
      skyValueNoise(xz * 0.031 + windN * (t * 0.14)),
      skyValueNoise(xz * 0.031 + vec2(9.2, -5.7) - wPerp * (t * 0.11))
    ) - 0.5;

    vec2 pA = skyRotate2D((xz + warp * 5.5) * 0.19, 0.43) + windN * (t * 0.24) + wPerp * (t * 0.09);
    vec2 pB = skyRotate2D((xz - warp * 3.8) * 0.47, -1.16) - windN * (t * 0.18) + wPerp * (t * 0.29);

    float hA = skyValueNoise(pA) * 0.62 + skyValueNoise(pA * 2.13 + vec2(3.7, 8.1)) * 0.38;
    float hB = skyValueNoise(pB) * 0.65 + skyValueNoise(pB * 1.97 - vec2(6.1, 2.9)) * 0.35;
    return hA * 0.64 + hB * 0.36;
  }

  void main() {
    vec2 xz = vWorldPos.xz;
    vec3 toCam = cameraPosition - vWorldPos;
    float dist = length(toCam);
    vec3 V = toCam / max(dist, 0.001);
    vec3 sunDirN = normalize(uSunDir);
    vec2 windN = normalize(uWindDir + vec2(1e-4, 0.0));

    // Pixel footprint & camera distance filtering (eliminates crystal speckles while keeping crisp ripples)
    float pixelFootprint = length(fwidth(xz));
    float nearMicroFade =
      (1.0 - smoothstep(45.0, 260.0, dist)) *
      (1.0 - smoothstep(0.18, 0.92, pixelFootprint));
    float midWaveFade = 1.0 - smoothstep(160.0, 920.0, dist);

    float harborDist = dist < 760.0 ? harborEdgeDistance(xz) : 999.0;
    float berthCalm = mix(0.62, 1.0, smoothstep(0.0, 18.0, max(0.0, harborDist)));

    // 1. Medium-wave procedural swell gradient (visible organic variation in Top View & 3D Aerial)
    vec2 waveSlope = vec2(0.0);
    if (midWaveFade > 0.005) {
      float epsM = 0.45;
      float m0 = skyValueNoise(skyRotate2D(xz * 0.048, 0.37) + windN * (uTime * 0.16));
      float mx = skyValueNoise(skyRotate2D((xz + vec2(epsM, 0.0)) * 0.048, 0.37) + windN * (uTime * 0.16));
      float mz = skyValueNoise(skyRotate2D((xz + vec2(0.0, epsM)) * 0.048, 0.37) + windN * (uTime * 0.16));
      waveSlope += vec2(mx - m0, mz - m0) / epsM * (0.28 * midWaveFade);
    }

    if (nearMicroFade > 0.005) {
      float eps = 0.14;
      float hc = evalMicroRippleHeight(xz, windN, uTime);
      float hx = evalMicroRippleHeight(xz + vec2(eps, 0.0), windN, uTime);
      float hz = evalMicroRippleHeight(xz + vec2(0.0, eps), windN, uTime);
      float gust = mix(0.75, 1.22, skyValueNoise(xz * 0.011 + windN * (uTime * 0.03)));
      waveSlope += (vec2(hx - hc, hz - hc) / eps) * (0.22 * nearMicroFade * gust);
    }

    vec3 gN = normalize(mix(vec3(0.0, 1.0, 0.0), vGerstnerNormal, 0.55 + 0.45 * midWaveFade));
    float chopGain = uChopStrength * berthCalm * max(0.35, uWaveDistortion);
    vec3 N = normalize(vec3(
      gN.x - waveSlope.x * chopGain,
      gN.y,
      gN.z - waveSlope.y * chopGain
    ));

    // 2. Physical seawater Schlick Fresnel capped cleanly at F0 = 0.02 (no washed-out glass sheet)
    float NdotV = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = uFresnelF0 + (1.0 - uFresnelF0) * pow(1.0 - NdotV, 5.0);
    float reflStrength = clamp(fresnel * 0.58, 0.02, 0.58);

    // 3. Shared Analytical Sky & Drifting Cloud Reflection (1:1 sync with JnpaSkyAndClouds)
    vec3 R = reflect(-V, N);
    R.y = max(R.y, 0.012);
    float dummyCloudAlpha = 0.0;
    vec3 reflColor = evaluateAtmosphericSky(
      R,
      sunDirN,
      uSkyZenith,
      uSkyMid,
      uSkyHorizon,
      uSunColor,
      windN,
      uCloudTime,
      uCloudCoverage,
      uCloudDarkness,
      uNightMix,
      uLightningFlash,
      false,
      dummyCloudAlpha
    );

    // 4. Rich Maritime Slate-Teal Coastal Bathymetry & Depth Gradients
    float shoreDetailFade = 1.0 - smoothstep(280.0, 760.0, dist);
    float shallowBand = (1.0 - smoothstep(0.0, 26.0, max(0.0, harborDist))) * shoreDetailFade;
    float midBand = (1.0 - smoothstep(16.0, 120.0, max(0.0, harborDist))) * shoreDetailFade;
    float seabedTonal = skyValueNoise(xz * 0.018) * 0.5 + skyValueNoise(xz * 0.055) * 0.5;

    vec3 waterBody = mix(uDeepColor * mix(0.90, 1.12, seabedTonal), uMidColor, midBand * 0.85);
    waterBody = mix(waterBody, uShallowColor, shallowBand * 0.82);

    float contactAO = mix(1.0, mix(0.62, 1.0, smoothstep(0.0, 14.0, max(0.0, harborDist))), shoreDetailFade);
    float ndl = max(dot(N, sunDirN), 0.0);
    vec3 diffuseWater = waterBody * (0.48 + 0.52 * max(0.28, ndl)) * contactAO;

    // Subtle crest subsurface scattering tint when looking toward the sun
    float backLit = pow(max(dot(-V, sunDirN), 0.0001), 4.0);
    float sssMask = backLit * smoothstep(0.04, 0.36, vCrest) * (1.0 - uNightMix) * (1.0 - uCloudDarkness * 0.7);
    diffuseWater += vec3(0.03, 0.16, 0.17) * sssMask * 0.45;

    vec3 color = mix(diffuseWater, reflColor * mix(0.84, 1.0, contactAO), reflStrength);

    // 5. Realistic Glistening Sun Specular Reflection Path (distance-softened to prevent crystal pixels)
    vec3 H = normalize(V + sunDirN);
    float ndh = max(dot(N, H), 0.0);
    float specExp = mix(120.0, 44.0, clamp(dist * 0.0010 + pixelFootprint * 0.45, 0.0, 1.0));
    float spec = pow(max(ndh, 0.0001), specExp) * ndl * 1.8 * uSunGlintScale;
    vec3 sunGlint = mix(vec3(1.0, 0.94, 0.85), uSunColor, uNightMix) * (spec / (1.0 + spec * 0.5));
    color += sunGlint * contactAO;

    // 6. Restrained Animated Shoreline Foam Wisps & Storm-Only Whitecaps
    if (dist < 420.0) {
      float foamDistFade = 1.0 - smoothstep(140.0, 420.0, dist);
      float fMacro = skyValueNoise(xz * 0.19 + windN * (uTime * 0.10));
      float fMed = skyValueNoise(skyRotate2D(xz * 0.58, 0.61) - windN * (uTime * 0.15));
      float fBlend = fMacro * 0.62 + fMed * 0.38;

      float inBackCreek = smoothstep(-38.0, -28.0, xz.x) * (1.0 - smoothstep(-82.0, -70.0, xz.y));
      float inInnerLagoon =
        smoothstep(-28.0, -21.0, xz.x) *
        smoothstep(-80.0, -70.0, xz.y) *
        (1.0 - smoothstep(48.0, 60.0, xz.y));
      float exposedShoreMask = 1.0 - max(inBackCreek, inInnerLagoon);

      float maxFoamWidth = 0.70 + fBlend * 1.15;
      float innerFeather = smoothstep(-0.25, 0.35, harborDist);
      float outerFeather = 1.0 - smoothstep(0.35, maxFoamWidth, max(0.0, harborDist));
      float shoreLace = innerFeather * outerFeather * smoothstep(0.44, 0.80, fBlend) * exposedShoreMask;
      float shoreStrength = mix(0.18, 0.38, clamp(uWhitecapAmount * 1.6, 0.0, 1.0));

      float chopPeak = clamp(vCrest * 0.9 + length(waveSlope) * 0.55, 0.0, 1.0);
      float whitecap = smoothstep(0.78, 0.96, chopPeak * 0.65 + fMacro * 0.35)
        * smoothstep(0.48, 0.84, fMed)
        * uWhitecapAmount
        * berthCalm;

      float totalFoam = clamp(shoreLace * shoreStrength + whitecap * 0.42, 0.0, 0.55) * foamDistFade;
      vec3 foamColor = mix(vec3(0.70, 0.82, 0.85), vec3(0.16, 0.22, 0.32), uNightMix);
      color = mix(color, foamColor, totalFoam);
    }

    // 7. Subtle exponential horizon fog (vivid maritime color preserved across port & channel)
    float expFog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
    float edgeHorizon = smoothstep(1900.0, 3850.0, dist);
    float fogFactor = clamp(max(expFog, edgeHorizon), 0.0, 1.0);
    color = mix(color, uFogColor, fogFactor);

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Rich maritime harbor slate-teal palette (explicit linear values, zero pale wash-out)
const DAY_SHALLOW_BASE = new THREE.Color(0.09, 0.28, 0.26);
const DAY_MID_BASE = new THREE.Color(0.05, 0.18, 0.22);
const DAY_DEEP_BASE = new THREE.Color(0.03, 0.09, 0.14);
const NIGHT_SHALLOW_BASE = new THREE.Color(0.02, 0.07, 0.08);
const NIGHT_MID_BASE = new THREE.Color(0.015, 0.045, 0.075);
const NIGHT_DEEP_BASE = new THREE.Color(0.01, 0.025, 0.05);

/**
 * Single-pass custom GLSL Arabian Sea water shader for JNPA Digital Twin.
 * Uses 6 non-collinear Gerstner swells, dual-scale rotated domain-warped FBM micro-ripples,
 * capped F0=0.02 Fresnel, soft glistening sun track, shared sky/cloud reflection, and slate-teal depth grading.
 */
export function JnpaWaterPlane({ nightMode = false }: { nightMode?: boolean }) {
  const geometry = useMemo(() => new THREE.PlaneGeometry(8000, 8000, 96, 96), []);
  const materialRef = useRef<THREE.ShaderMaterial>(null);
  const stormClockRef = useRef(0);

  const oceanUniforms = useMemo(() => {
    const initialNight = usePortStore.getState().nightMode;
    const daySun = computeSunDirection();
    return {
      uTime: { value: 0 },
      uCloudTime: { value: 0 },
      uWaveDistortion: { value: WATER_TUNING.waveHeight },
      uChopStrength: { value: WATER_TUNING.chopStrength },
      uFresnelF0: { value: WATER_TUNING.fresnelF0 },
      uWhitecapAmount: { value: 0.0 },
      uSunGlintScale: { value: 1.0 },
      uCloudCoverage: { value: SKY_TUNING.cloudCoverage },
      uCloudDarkness: { value: 0.04 },
      uNightMix: { value: initialNight ? 1.0 : 0.0 },
      uLightningFlash: { value: 0.0 },
      uWindDir: { value: new THREE.Vector2(-0.707, 0.707) },
      uSunDir: {
        value: initialNight
          ? new THREE.Vector3(...SKY_TUNING.nightMoonPos).normalize()
          : daySun.clone(),
      },
      uSunColor: { value: new THREE.Color(initialNight ? '#96bdf0' : '#fff3dc') },
      uDeepColor: { value: (initialNight ? NIGHT_DEEP_BASE : DAY_DEEP_BASE).clone() },
      uMidColor: { value: (initialNight ? NIGHT_MID_BASE : DAY_MID_BASE).clone() },
      uShallowColor: { value: (initialNight ? NIGHT_SHALLOW_BASE : DAY_SHALLOW_BASE).clone() },
      uSkyZenith: { value: new THREE.Color(initialNight ? '#040a18' : '#144a88') },
      uSkyMid: { value: new THREE.Color(initialNight ? '#091830' : '#3e7ec0') },
      uSkyHorizon: { value: new THREE.Color(initialNight ? '#102036' : '#9cc2dc') },
      uFogColor: { value: new THREE.Color(initialNight ? '#102036' : '#a8cbe0') },
      uFogDensity: { value: initialNight ? SKY_TUNING.fogDensityNight : SKY_TUNING.fogDensity },
    };
  }, []);

  const scratch = useMemo(
    () => ({
      sunDir: new THREE.Vector3(),
      windDir: new THREE.Vector2(),
      sunCol: new THREE.Color(),
      deepCol: new THREE.Color(),
      midCol: new THREE.Color(),
      shallowCol: new THREE.Color(),
      skyZenith: new THREE.Color(),
      skyMid: new THREE.Color(),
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
    const effDt = simPaused ? 0 : dt * simSpeed;

    const vp = getWeatherVisualParams(weatherMode, isNight);
    (u.uTime.value as number) += effDt * vp.waveSpeed;
    (u.uCloudTime.value as number) +=
      effDt * SKY_TUNING.cloudSpeed * (1.0 + preset.windKnots * 0.045);

    const k = 1 - Math.exp(-2.4 * dt);

    if (isNight) {
      scratch.sunDir.set(...SKY_TUNING.nightMoonPos).normalize();
    } else {
      computeSunDirection(scratch.sunDir);
    }
    (u.uSunDir.value as THREE.Vector3).lerp(scratch.sunDir, k).normalize();

    const windRad = ((preset.windDirDeg + 180) * Math.PI) / 180;
    scratch.windDir.set(Math.sin(windRad), -Math.cos(windRad)).normalize();
    (u.uWindDir.value as THREE.Vector2).lerp(scratch.windDir, k).normalize();

    const targetGlint = isNight
      ? THREE.MathUtils.lerp(0.55, 0.12, preset.cloudDarkness)
      : THREE.MathUtils.lerp(1.0, 0.18, preset.cloudDarkness);

    u.uWaveDistortion.value = THREE.MathUtils.damp(
      u.uWaveDistortion.value as number,
      vp.waveHeight,
      2.4,
      dt
    );
    u.uChopStrength.value = THREE.MathUtils.damp(
      u.uChopStrength.value as number,
      vp.chopStrength,
      2.4,
      dt
    );
    u.uWhitecapAmount.value = THREE.MathUtils.damp(
      u.uWhitecapAmount.value as number,
      vp.whitecapAmount,
      2.4,
      dt
    );
    u.uSunGlintScale.value = THREE.MathUtils.damp(
      u.uSunGlintScale.value as number,
      targetGlint,
      2.4,
      dt
    );
    u.uCloudCoverage.value = THREE.MathUtils.damp(
      u.uCloudCoverage.value as number,
      vp.cloudCoverage,
      2.4,
      dt
    );
    u.uCloudDarkness.value = THREE.MathUtils.damp(
      u.uCloudDarkness.value as number,
      preset.cloudDarkness,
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
      vp.fogDensity,
      2.4,
      dt
    );

    let flashTarget = 0.0;
    if (preset.lightningGapSec > 0 && !simPaused) {
      stormClockRef.current += dt;
      const cycle = stormClockRef.current % Math.max(4.0, preset.lightningGapSec);
      if (cycle < 0.34) {
        flashTarget = Math.sin((cycle / 0.34) * Math.PI) * 0.36;
      }
    } else {
      stormClockRef.current = 0;
    }
    u.uLightningFlash.value = THREE.MathUtils.damp(
      u.uLightningFlash.value as number,
      flashTarget,
      14.0,
      dt
    );

    scratch.sunCol.set(isNight ? '#96bdf0' : preset.sunColor);

    if (isNight) {
      scratch.deepCol.copy(NIGHT_DEEP_BASE);
      scratch.midCol.copy(NIGHT_MID_BASE);
      scratch.shallowCol.copy(NIGHT_SHALLOW_BASE);
    } else {
      scratch.deepCol.copy(DAY_DEEP_BASE);
      scratch.midCol.copy(DAY_MID_BASE);
      scratch.shallowCol.copy(DAY_SHALLOW_BASE);
    }

    if (isNight) {
      scratch.skyZenith.set(preset.skyZenithNight);
      scratch.skyMid.set(preset.skyMidNight);
      scratch.skyHorizon.set(preset.skyHorizonNight);
      scratch.fogCol.set(preset.fogNightColor);
    } else if (weatherMode === 'CLEAR_WINTER') {
      scratch.skyZenith.set('#144a88');
      scratch.skyMid.set('#3e7ec0');
      scratch.skyHorizon.set('#9cc2dc');
      scratch.fogCol.set('#a8cbe0');
    } else {
      scratch.skyZenith.set(preset.skyZenithDay);
      scratch.skyMid.set(preset.skyMidDay);
      scratch.skyHorizon.set(preset.skyHorizonDay);
      scratch.fogCol.set(preset.fogDayColor);
    }

    (u.uSunColor.value as THREE.Color).lerp(scratch.sunCol, k);
    (u.uDeepColor.value as THREE.Color).lerp(scratch.deepCol, k);
    (u.uMidColor.value as THREE.Color).lerp(scratch.midCol, k);
    (u.uShallowColor.value as THREE.Color).lerp(scratch.shallowCol, k);
    (u.uSkyZenith.value as THREE.Color).lerp(scratch.skyZenith, k);
    (u.uSkyMid.value as THREE.Color).lerp(scratch.skyMid, k);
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
