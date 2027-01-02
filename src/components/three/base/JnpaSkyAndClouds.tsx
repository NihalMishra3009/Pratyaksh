import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore } from '../../../store/usePortStore';
import { WEATHER_PRESETS } from '../../../simulation/weatherConfig';
import { NO_OP_RAYCAST } from '../sharedAssets';
import {
  computeSunDirection,
  getWeatherVisualParams,
  SHARED_SKY_EVALUATE_GLSL,
  SHARED_SKY_NOISE_GLSL,
  SKY_TUNING,
} from './skyShaderUtils';

const SKY_DOME_VERT = /* glsl */ `
  varying vec3 vWorldDirection;
  void main() {
    vWorldDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_DOME_FRAG = /* glsl */ `
  uniform float uCloudTime;
  uniform vec3 uZenith;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uFogColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec2 uWindDir;
  uniform float uCloudCoverage;
  uniform float uCloudDarkness;
  uniform float uNightMix;
  uniform float uHorizonVeil;
  uniform float uLightningFlash;

  varying vec3 vWorldDirection;

  ${SHARED_SKY_NOISE_GLSL}
  ${SHARED_SKY_EVALUATE_GLSL}

  void main() {
    vec3 dir = normalize(vWorldDirection);
    vec3 sunDirN = normalize(uSunDir);
    vec2 windN = normalize(uWindDir + vec2(1e-4, 0.0));
    float y = clamp(dir.y, 0.0, 1.0);

    float totalCloudAlpha = 0.0;
    vec3 sky = evaluateAtmosphericSky(
      dir,
      sunDirN,
      uZenith,
      uMid,
      uHorizon,
      uSunColor,
      windN,
      uCloudTime,
      uCloudCoverage,
      uCloudDarkness,
      uNightMix,
      uLightningFlash,
      true,
      totalCloudAlpha
    );

    // Pinpoint night starfield masked away from clouds and horizon haze
    if (uNightMix > 0.01) {
      vec2 starPlane = dir.xz / (y + 0.45);
      vec2 starCell = floor(starPlane * 145.0);
      vec2 starLocal = fract(starPlane * 145.0) - 0.5;
      float rnd = skyHash21(starCell);
      if (rnd > 0.955) {
        vec2 offset = (vec2(skyHash21(starCell + 1.7), skyHash21(starCell + 9.2)) - 0.5) * 0.62;
        float dStar = length(starLocal - offset);
        float twinkle = 0.72 + 0.28 * sin(uCloudTime * 110.0 + rnd * 62.0);
        float starMask = smoothstep(0.08, 0.34, y) * (1.0 - totalCloudAlpha) * uNightMix;
        float starSpot = (1.0 - smoothstep(0.01, 0.10, dStar)) * twinkle * starMask;
        vec3 starHue = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.94, 0.82), fract(rnd * 37.0));
        sky += starHue * starSpot * 1.15;
      }
    }

    // Subtle horizon blend only right along the 0 deg horizon band in Clear; higher mist veil in Fog/Storm
    sky = mix(uFogColor, sky, smoothstep(0.0, max(0.045, uHorizonVeil), y));

    gl_FragColor = vec4(sky, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function JnpaSkyAndClouds({ nightMode }: { nightMode: boolean }) {
  // Radius 4800 cleanly surrounds 8000x8000 sea within camera.far = 10000
  const skyGeo = useMemo(() => new THREE.SphereGeometry(4800, 48, 28), []);
  const skyUniforms = useMemo(() => {
    const initialNight = usePortStore.getState().nightMode;
    const daySun = computeSunDirection();
    return {
      uCloudTime: { value: 0 },
      uZenith: { value: new THREE.Color(initialNight ? '#040a18' : '#144a88') },
      uMid: { value: new THREE.Color(initialNight ? '#091830' : '#3e7ec0') },
      uHorizon: { value: new THREE.Color(initialNight ? '#102036' : '#9cc2dc') },
      uFogColor: { value: new THREE.Color(initialNight ? '#102036' : '#a8cbe0') },
      uSunDir: {
        value: initialNight
          ? new THREE.Vector3(...SKY_TUNING.nightMoonPos).normalize()
          : daySun.clone(),
      },
      uSunColor: { value: new THREE.Color(initialNight ? '#cbdcf7' : '#fff3dc') },
      uWindDir: { value: new THREE.Vector2(-0.707, 0.707) },
      uCloudCoverage: { value: SKY_TUNING.cloudCoverage },
      uCloudDarkness: { value: 0.04 },
      uNightMix: { value: initialNight ? 1.0 : 0.0 },
      uHorizonVeil: { value: 0.045 },
      uLightningFlash: { value: 0.0 },
    };
  }, []);

  const skyMeshRef = useRef<THREE.Mesh>(null);
  const skyMatRef = useRef<THREE.ShaderMaterial>(null);
  const stormClockRef = useRef(0);

  const skyTargets = useMemo(
    () => ({
      zenith: new THREE.Color(),
      mid: new THREE.Color(),
      horizon: new THREE.Color(),
      fog: new THREE.Color(),
      sun: new THREE.Color(),
      sunDir: new THREE.Vector3(),
      windDir: new THREE.Vector2(),
    }),
    []
  );

  useEffect(() => {
    const sMat = skyMatRef.current;
    return () => {
      skyGeo.dispose();
      sMat?.dispose();
    };
  }, [skyGeo]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const { weatherMode, nightMode: storeNight, simPaused, simSpeed } =
      usePortStore.getState();
    const isNight = storeNight ?? nightMode;
    const preset = WEATHER_PRESETS[weatherMode];
    const effDt = simPaused ? 0 : dt * simSpeed;

    if (skyMeshRef.current) {
      skyMeshRef.current.position.copy(state.camera.position);
    }

    const sMat = skyMatRef.current;
    if (!sMat) return;
    const su = sMat.uniforms;
    const k = 1 - Math.exp(-2.4 * dt);

    (su.uCloudTime.value as number) +=
      effDt * SKY_TUNING.cloudSpeed * (1.0 + preset.windKnots * 0.045);

    if (isNight) {
      skyTargets.zenith.set(preset.skyZenithNight);
      skyTargets.mid.set(preset.skyMidNight);
      skyTargets.horizon.set(preset.skyHorizonNight);
      skyTargets.fog.set(preset.fogNightColor);
    } else if (weatherMode === 'CLEAR_WINTER') {
      skyTargets.zenith.set('#144a88');
      skyTargets.mid.set('#3e7ec0');
      skyTargets.horizon.set('#9cc2dc');
      skyTargets.fog.set('#a8cbe0');
    } else {
      skyTargets.zenith.set(preset.skyZenithDay);
      skyTargets.mid.set(preset.skyMidDay);
      skyTargets.horizon.set(preset.skyHorizonDay);
      skyTargets.fog.set(preset.fogDayColor);
    }
    skyTargets.sun.set(isNight ? '#cbdcf7' : preset.sunColor);

    (su.uZenith.value as THREE.Color).lerp(skyTargets.zenith, k);
    (su.uMid.value as THREE.Color).lerp(skyTargets.mid, k);
    (su.uHorizon.value as THREE.Color).lerp(skyTargets.horizon, k);
    (su.uFogColor.value as THREE.Color).lerp(skyTargets.fog, k);
    (su.uSunColor.value as THREE.Color).lerp(skyTargets.sun, k);

    if (isNight) {
      skyTargets.sunDir.set(...SKY_TUNING.nightMoonPos).normalize();
    } else {
      computeSunDirection(skyTargets.sunDir);
    }
    (su.uSunDir.value as THREE.Vector3).lerp(skyTargets.sunDir, k).normalize();

    const windRad = ((preset.windDirDeg + 180) * Math.PI) / 180;
    skyTargets.windDir.set(Math.sin(windRad), -Math.cos(windRad)).normalize();
    (su.uWindDir.value as THREE.Vector2).lerp(skyTargets.windDir, k).normalize();

    const vp = getWeatherVisualParams(weatherMode, isNight);
    su.uCloudCoverage.value = THREE.MathUtils.damp(
      su.uCloudCoverage.value as number,
      vp.cloudCoverage,
      2.4,
      dt
    );
    su.uCloudDarkness.value = THREE.MathUtils.damp(
      su.uCloudDarkness.value as number,
      preset.cloudDarkness,
      2.4,
      dt
    );
    su.uNightMix.value = THREE.MathUtils.damp(
      su.uNightMix.value as number,
      isNight ? 1.0 : 0.0,
      2.4,
      dt
    );
    su.uHorizonVeil.value = THREE.MathUtils.damp(
      su.uHorizonVeil.value as number,
      vp.horizonVeil,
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
    su.uLightningFlash.value = THREE.MathUtils.damp(
      su.uLightningFlash.value as number,
      flashTarget,
      14.0,
      dt
    );
  });

  return (
    <mesh
      ref={skyMeshRef}
      geometry={skyGeo}
      renderOrder={-10}
      frustumCulled={false}
      raycast={NO_OP_RAYCAST}
    >
      <shaderMaterial
        ref={skyMatRef}
        vertexShader={SKY_DOME_VERT}
        fragmentShader={SKY_DOME_FRAG}
        uniforms={skyUniforms}
        side={THREE.BackSide}
        depthWrite={false}
        fog={false}
      />
    </mesh>
  );
}
