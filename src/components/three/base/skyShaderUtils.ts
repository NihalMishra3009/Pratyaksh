import * as THREE from 'three';
import type { WeatherMode } from '../../../simulation/weatherConfig';

/**
 * Top-level atmospheric & solar tuning constants for JNPA Nhava Sheva 3D environment.
 * Shared across Sky Dome, DirectionalLight, Environment IBL, FogExp2, and Ocean reflections.
 */
export const SKY_TUNING = {
  /** Sun elevation (~28 deg above horizon) & azimuth (~upper-left from aerial camera) */
  sunElevationDeg: 28.0,
  sunAzimuthDeg: -137.3,
  /** Primary Day sun direction vector (~28 deg elevation, upper-left ocean sky) */
  daySunDir: [-0.65, 0.47, -0.60] as readonly [number, number, number],
  /** Night lunar light direction (normalized at runtime) */
  nightMoonPos: [-95, 72, -105] as readonly [number, number, number],
  /** Light placement distance from port origin */
  sunLightDistance: 240.0,
  /** Baseline cloud fraction in Clear Day mode (~0.36) */
  cloudCoverage: 0.36,
  /** Cloud horizontal drift multiplier */
  cloudSpeed: 0.011,
  /** Subtle Clear Day / Night exponential fog density (prevents washed-out sky/water) */
  fogDensity: 0.00015,
  fogDensityNight: 0.0003,
} as const;

/**
 * Top-level ocean wave, roughness, and surface tuning constants.
 */
export const WATER_TUNING = {
  /** Natural calm-harbor Gerstner wave height multiplier */
  waveHeight: 0.55,
  /** Global wave time multiplier */
  waveSpeed: 0.85,
  /** Micro-ripple & cross-chop normal strength */
  chopStrength: 0.72,
  /** Base GGX microfacet roughness before distance/fwidth filtering */
  waterRoughness: 0.14,
  /** Physical seawater dielectric Fresnel F0 */
  fresnelF0: 0.02,
} as const;

export interface WeatherVisualParams {
  cloudCoverage: number;
  fogDensity: number;
  horizonVeil: number;
  sunIntensity: number;
  waveHeight: number;
  waveSpeed: number;
  chopStrength: number;
  whitecapAmount: number;
}

/**
 * Smoothly calibrated atmospheric & ocean multipliers per weather mode and Day/Night.
 */
export function getWeatherVisualParams(
  weatherMode: WeatherMode,
  nightMode: boolean
): WeatherVisualParams {
  switch (weatherMode) {
    case 'SUMMER_HAZE':
      return {
        cloudCoverage: 0.38,
        fogDensity: nightMode ? 0.00075 : 0.00058,
        horizonVeil: 0.14,
        sunIntensity: nightMode ? 0.05 : 2.5,
        waveHeight: 0.60,
        waveSpeed: 0.90,
        chopStrength: 0.78,
        whitecapAmount: 0.0,
      };
    case 'COASTAL_FOG':
      return {
        cloudCoverage: 0.60,
        fogDensity: nightMode ? 0.0024 : 0.0021,
        horizonVeil: 0.34,
        sunIntensity: nightMode ? 0.05 : 1.45,
        waveHeight: 0.36,
        waveSpeed: 0.56,
        chopStrength: 0.42,
        whitecapAmount: 0.0,
      };
    case 'POST_MONSOON_SQUALL':
      return {
        cloudCoverage: 0.78,
        fogDensity: nightMode ? 0.00115 : 0.00092,
        horizonVeil: 0.18,
        sunIntensity: nightMode ? 0.05 : 1.42,
        waveHeight: 0.84,
        waveSpeed: 1.22,
        chopStrength: 1.05,
        whitecapAmount: 0.18,
      };
    case 'SW_MONSOON':
      return {
        cloudCoverage: 0.88,
        fogDensity: nightMode ? 0.00165 : 0.00142,
        horizonVeil: 0.24,
        sunIntensity: nightMode ? 0.05 : 0.95,
        waveHeight: 1.12,
        waveSpeed: 1.52,
        chopStrength: 1.35,
        whitecapAmount: 0.34,
      };
    case 'CYCLONE_ALERT':
      return {
        cloudCoverage: 0.94,
        fogDensity: nightMode ? 0.0023 : 0.0020,
        horizonVeil: 0.32,
        sunIntensity: nightMode ? 0.05 : 0.62,
        waveHeight: 1.42,
        waveSpeed: 1.88,
        chopStrength: 1.65,
        whitecapAmount: 0.50,
      };
    case 'CLEAR_WINTER':
    default:
      return {
        cloudCoverage: SKY_TUNING.cloudCoverage,
        fogDensity: nightMode ? SKY_TUNING.fogDensityNight : SKY_TUNING.fogDensity,
        horizonVeil: 0.045,
        sunIntensity: nightMode ? 0.05 : 2.8,
        waveHeight: WATER_TUNING.waveHeight,
        waveSpeed: WATER_TUNING.waveSpeed,
        chopStrength: WATER_TUNING.chopStrength,
        whitecapAmount: 0.0,
      };
  }
}

/**
 * Compute world-space normalized direction from upper-left ~28 deg sun vector (or angles).
 */
export function computeSunDirection(
  out = new THREE.Vector3()
): THREE.Vector3 {
  return out
    .set(
      SKY_TUNING.daySunDir[0],
      SKY_TUNING.daySunDir[1],
      SKY_TUNING.daySunDir[2]
    )
    .normalize();
}

export function getSunLightPosition(
  nightMode: boolean,
  out = new THREE.Vector3()
): THREE.Vector3 {
  if (nightMode) {
    return out
      .set(
        SKY_TUNING.nightMoonPos[0],
        SKY_TUNING.nightMoonPos[1],
        SKY_TUNING.nightMoonPos[2]
      )
      .normalize()
      .multiplyScalar(SKY_TUNING.sunLightDistance);
  }
  return computeSunDirection(out).multiplyScalar(SKY_TUNING.sunLightDistance);
}

/**
 * Shared GLSL noise & FBM primitives imported by both JnpaSkyAndClouds and JnpaWaterPlane.
 */
export const SHARED_SKY_NOISE_GLSL = /* glsl */ `
  float skyHash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float skyValueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = skyHash21(i);
    float b = skyHash21(i + vec2(1.0, 0.0));
    float c = skyHash21(i + vec2(0.0, 1.0));
    float d = skyHash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  vec2 skyRotate2D(vec2 v, float angle) {
    float c = cos(angle);
    float s = sin(angle);
    return vec2(v.x * c - v.y * s, v.x * s + v.y * c);
  }

  // 4-octave FBM for cumulus clouds
  float skyFbmCumulus(vec2 p) {
    float sum = 0.0;
    float amp = 0.52;
    for (int i = 0; i < 4; i++) {
      sum += skyValueNoise(p) * amp;
      p = skyRotate2D(p * 2.07, 0.58) + vec2(11.3, 7.1);
      amp *= 0.48;
    }
    return sum;
  }

  // 3-octave stretched FBM for high-altitude wispy cirrus streaks
  float skyFbmCirrus(vec2 p) {
    float sum = 0.0;
    float amp = 0.56;
    for (int i = 0; i < 3; i++) {
      sum += skyValueNoise(p) * amp;
      p = skyRotate2D(p * 2.18, -0.44) + vec2(5.7, 13.4);
      amp *= 0.46;
    }
    return sum;
  }
`;

/**
 * Shared GLSL Sky + Sun Disc / Corona + Layered Drifting Clouds evaluator.
 * Used identically by JnpaSkyAndClouds and JnpaWaterPlane reflections.
 */
export const SHARED_SKY_EVALUATE_GLSL = /* glsl */ `
  vec3 evaluateAtmosphericSky(
    vec3 dir,
    vec3 sunDirN,
    vec3 zenithCol,
    vec3 midCol,
    vec3 horizonCol,
    vec3 sunCol,
    vec2 windN,
    float cloudTime,
    float cloudCoverage,
    float cloudDarkness,
    float nightMix,
    float lightningFlash,
    bool includeDisc,
    out float totalCloudAlpha
  ) {
    float y = clamp(dir.y, 0.0, 1.0);

    // 1. Rayleigh coastal sky gradient: pale horizon haze -> mid blue -> rich cerulean zenith
    vec3 sky = mix(horizonCol, midCol, smoothstep(0.0, 0.24, y));
    sky = mix(sky, zenithCol, smoothstep(0.18, 0.85, y));

    float sunDot = max(dot(dir, sunDirN), 0.0);
    float horizonBand = 1.0 - smoothstep(0.0, 0.32, y);
    float horizonWarm = horizonBand * (1.0 - nightMix) * (1.0 - cloudDarkness * 0.78);
    sky = mix(sky, horizonCol * vec3(1.06, 0.98, 0.90), horizonWarm * pow(max(sunDot, 0.0001), 2.2) * 0.34);

    // 2. Crisp glowing Sun Disc & Gaussian Corona (or subtle Night Moon)
    if (includeDisc) {
      float cloudVis = 1.0 - smoothstep(0.45, 0.92, cloudCoverage);
      if (nightMix < 0.99) {
        float sunDisc = smoothstep(0.9985, 0.9995, sunDot) * cloudVis;
        float sunCorona = (pow(max(sunDot, 0.0001), 180.0) * 0.85 + pow(max(sunDot, 0.0001), 12.0) * 0.35)
          * (1.0 - cloudDarkness * 0.72);
        vec3 hdrSunColor = vec3(1.0, 0.96, 0.88) * 4.5;
        sky = mix(sky, hdrSunColor, clamp(sunDisc + sunCorona, 0.0, 1.0) * (1.0 - nightMix));
      }
      if (nightMix > 0.01) {
        float moonDisc = smoothstep(0.9990, 0.9996, sunDot) * cloudVis;
        float moonCorona = pow(max(sunDot, 0.0001), 96.0) * 0.36 + pow(max(sunDot, 0.0001), 14.0) * 0.14;
        vec3 moonCol = vec3(0.74, 0.85, 1.0) * 1.45;
        sky = mix(sky, moonCol, clamp(moonDisc + moonCorona, 0.0, 1.0) * nightMix);
      }
    } else {
      // Soft atmospheric sun glow for reflection passes without sharp disc aliasing
      float reflGlow = pow(max(sunDot, 0.0001), 10.0) * 0.28 * (1.0 - cloudDarkness * 0.7) * (1.0 - nightMix);
      sky += sunCol * reflGlow;
    }

    // Subtle warm Mumbai/Uran coastal glow along eastern night horizon
    vec2 horizXZ = normalize(vec2(dir.x, dir.z) + vec2(1e-4, 0.0));
    float eastGlow = clamp(dot(horizXZ, normalize(vec2(0.75, -0.66))), 0.0, 1.0);
    float cityGlow = pow(max(eastGlow, 0.0001), 2.0) * (1.0 - smoothstep(0.0, 0.14, y)) * nightMix * 0.065;
    sky += vec3(0.40, 0.27, 0.16) * cityGlow;

    // 3. Curved perspective-projected layered clouds (cumulus + high cirrus wisps)
    vec2 cloudUv = dir.xz / (max(y, 0.0) + 0.17);
    float horizonFade = smoothstep(0.0, 0.17, y);

    vec2 warpOffset = vec2(
      skyValueNoise(cloudUv * 0.22 + windN * (cloudTime * 0.45)),
      skyValueNoise(cloudUv * 0.22 + vec2(4.7, -8.3) + windN * (cloudTime * 0.45))
    ) * 0.36;
    vec2 cumCoord = cloudUv * 0.36 + warpOffset + windN * cloudTime;
    float cumDensity = skyFbmCumulus(cumCoord);

    vec2 sunStep = normalize(sunDirN.xz + vec2(1e-4, 0.0)) * 0.17;
    float cumLitSample = skyFbmCumulus(cumCoord + sunStep);

    vec2 cirCoord = skyRotate2D(cloudUv * 0.84, 0.62) * vec2(1.0, 1.78) + windN * (cloudTime * 0.55);
    float cirDensity = skyFbmCirrus(cirCoord);

    float cumThresh = mix(0.57, 0.25, clamp(cloudCoverage, 0.0, 1.0));
    float cumAlpha = smoothstep(cumThresh, cumThresh + 0.23, cumDensity) * horizonFade;
    float cirAlpha = smoothstep(0.54, 0.83, cirDensity) * (1.0 - cumAlpha * 0.78) * 0.34 * horizonFade;

    float fwdScatter = pow(max(sunDot, 0.0001), 6.0) * (1.0 - nightMix) * 0.26;
    float cloudLit = clamp((cumDensity - cumLitSample) * 2.5 + 0.54, 0.0, 1.0);
    vec3 dayLight = mix(vec3(0.95, 0.96, 0.97), vec3(0.46, 0.51, 0.58), cloudDarkness) + sunCol * fwdScatter;
    vec3 dayShade = mix(vec3(0.50, 0.58, 0.68), vec3(0.18, 0.22, 0.28), cloudDarkness);
    vec3 nightLight = mix(vec3(0.16, 0.22, 0.34), vec3(0.07, 0.10, 0.16), cloudDarkness);
    vec3 nightShade = vec3(0.04, 0.06, 0.10);

    vec3 cumCol = mix(mix(dayShade, nightShade, nightMix), mix(dayLight, nightLight, nightMix), cloudLit);
    vec3 cirCol = mix(
      mix(vec3(0.89, 0.93, 0.97), vec3(0.46, 0.52, 0.60), cloudDarkness),
      nightLight,
      nightMix
    );

    // Restrained distant storm sheet-lightning glow inside heavy storm decks (zero harsh strobe)
    if (lightningFlash > 0.005) {
      float coreGlow = smoothstep(0.35, 0.85, cumDensity) * horizonFade;
      cumCol += vec3(0.55, 0.72, 1.0) * lightningFlash * (0.28 + 0.72 * coreGlow);
    }

    totalCloudAlpha = clamp(cumAlpha + cirAlpha, 0.0, 0.94);
    sky = mix(sky, cirCol, cirAlpha);
    sky = mix(sky, cumCol, cumAlpha);
    return sky;
  }
`;
