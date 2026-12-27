import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore } from '../../store/usePortStore';
import { WEATHER_PRESETS } from '../../simulation/weatherConfig';
import { NO_OP_RAYCAST } from './sharedAssets';

const SKY_DOME_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_DOME_FRAG = /* glsl */ `
  uniform float uTime;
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

  varying vec3 vDir;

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

  // 4-octave FBM for soft fair-weather coastal cumulus
  float fbmCumulus(vec2 p) {
    float sum = 0.0;
    float amp = 0.52;
    for (int i = 0; i < 4; i++) {
      sum += valueNoise(p) * amp;
      p = rotate2D(p * 2.07, 0.58) + vec2(11.3, 7.1);
      amp *= 0.48;
    }
    return sum;
  }

  // 3-octave stretched FBM for high wispy cirrus streaks
  float fbmCirrus(vec2 p) {
    float sum = 0.0;
    float amp = 0.56;
    for (int i = 0; i < 3; i++) {
      sum += valueNoise(p) * amp;
      p = rotate2D(p * 2.18, -0.44) + vec2(5.7, 13.4);
      amp *= 0.46;
    }
    return sum;
  }

  void main() {
    vec3 dir = normalize(vDir);
    float y = clamp(dir.y, 0.0, 1.0);

    // 1. Rayleigh-like vertical gradient (azure zenith -> mid -> humid coastal horizon haze)
    vec3 sky = mix(uHorizon, uMid, smoothstep(0.0, 0.22, y));
    sky = mix(sky, uZenith, smoothstep(0.16, 0.82, y));

    // 2. Solar / lunar Mie atmospheric scattering + horizon warmth
    vec3 sunDirN = normalize(uSunDir);
    float sunCos = clamp(dot(dir, sunDirN), 0.0, 1.0);
    float horizonWarm = (1.0 - smoothstep(0.0, 0.28, y)) * (1.0 - uNightMix) * (1.0 - uCloudDarkness * 0.8);
    vec3 mieTint = mix(uSunColor, vec3(1.0, 0.86, 0.68), horizonWarm * 0.55);

    float broadMie = pow(max(sunCos, 0.0001), 6.0) * mix(0.22, 0.05, uCloudDarkness);
    float tightMie = pow(max(sunCos, 0.0001), 42.0) * mix(0.34, 0.06, uCloudDarkness);
    float sunDisc = smoothstep(0.99935, 0.99985, sunCos)
      * (1.0 - smoothstep(0.45, 0.88, uCloudCoverage))
      * (1.0 - uNightMix) * 1.55;
    float moonDisc = smoothstep(0.99925, 0.99982, sunCos)
      * (1.0 - smoothstep(0.50, 0.90, uCloudCoverage))
      * uNightMix * 0.90;

    sky += mieTint * (broadMie * (1.0 - uNightMix * 0.55) + tightMie + sunDisc + moonDisc);

    // Subtle warm Mumbai/Uran coastal city-glow band along eastern horizon at night
    vec2 horizXZ = normalize(vec2(dir.x, dir.z) + vec2(1e-4, 0.0));
    float eastGlow = clamp(dot(horizXZ, normalize(vec2(0.75, -0.66))), 0.0, 1.0);
    float cityGlow = pow(max(eastGlow, 0.0001), 2.0) * (1.0 - smoothstep(0.0, 0.14, y)) * uNightMix * 0.075;
    sky += vec3(0.42, 0.28, 0.16) * cityGlow;

    // 3. Curved overhead cloud projection (natural perspective flattening toward horizon)
    vec2 cloudUv = dir.xz / (max(y, 0.0) + 0.16);
    float horizonFade = smoothstep(0.0, 0.16, y);

    vec2 windN = normalize(uWindDir + vec2(1e-4, 0.0));
    vec2 cumCoord = cloudUv * 0.38 + windN * (uTime * 0.011);
    float cumDensity = fbmCumulus(cumCoord);

    // Sun-offset FBM sample for sunlit cloud rims vs cool-grey undersides
    vec2 sunStep = normalize(sunDirN.xz + vec2(1e-4, 0.0)) * 0.18;
    float cumLitSample = fbmCumulus(cumCoord + sunStep);

    vec2 cirCoord = rotate2D(cloudUv * 0.85, 0.62) * vec2(1.0, 1.75) + windN * (uTime * 0.006);
    float cirDensity = fbmCirrus(cirCoord);

    // Keep Clear Day coverage tasteful (~30-35% clouds), thickening cleanly in fog/monsoon/cyclone
    float cumThreshold = mix(0.56, 0.24, clamp(uCloudCoverage, 0.0, 1.0));
    float cumAlpha = smoothstep(cumThreshold, cumThreshold + 0.22, cumDensity) * horizonFade;
    float cirAlpha = smoothstep(0.54, 0.82, cirDensity) * (1.0 - cumAlpha * 0.75) * 0.36 * horizonFade;

    float cloudShadow = clamp((cumDensity - cumLitSample) * 2.4 + 0.52, 0.0, 1.0);
    vec3 dayCloudLight = mix(vec3(0.96, 0.96, 0.95), vec3(0.48, 0.53, 0.60), uCloudDarkness);
    vec3 dayCloudShade = mix(vec3(0.56, 0.63, 0.72), vec3(0.18, 0.22, 0.28), uCloudDarkness);
    vec3 nightCloudLight = mix(vec3(0.18, 0.24, 0.36), vec3(0.08, 0.11, 0.17), uCloudDarkness);
    vec3 nightCloudShade = vec3(0.04, 0.06, 0.11);

    vec3 cloudLight = mix(dayCloudLight, nightCloudLight, uNightMix);
    vec3 cloudShade = mix(dayCloudShade, nightCloudShade, uNightMix);
    vec3 cumColor = mix(cloudShade, cloudLight, cloudShadow);
    vec3 cirColor = mix(mix(vec3(0.88, 0.92, 0.97), vec3(0.45, 0.52, 0.60), uCloudDarkness), nightCloudLight, uNightMix);

    float totalCloudAlpha = clamp(cumAlpha + cirAlpha, 0.0, 0.94);

    // 4. Pinpoint night stars masked away from clouds and horizon haze
    if (uNightMix > 0.01) {
      vec2 starPlane = dir.xz / (y + 0.45);
      vec2 starCell = floor(starPlane * 145.0);
      vec2 starLocal = fract(starPlane * 145.0) - 0.5;
      float rnd = hash21(starCell);
      if (rnd > 0.955) {
        vec2 offset = (vec2(hash21(starCell + 1.7), hash21(starCell + 9.2)) - 0.5) * 0.62;
        float dStar = length(starLocal - offset);
        float twinkle = 0.72 + 0.28 * sin(uTime * 1.9 + rnd * 62.0);
        float starMask = smoothstep(0.08, 0.34, y) * (1.0 - totalCloudAlpha) * uNightMix;
        float starSpot = (1.0 - smoothstep(0.01, 0.10, dStar)) * twinkle * starMask;
        vec3 starHue = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.94, 0.82), fract(rnd * 37.0));
        sky += starHue * starSpot * 1.25;
      }
    }

    sky = mix(sky, cirColor, cirAlpha);
    sky = mix(sky, cumColor, cumAlpha);

    // 5. Seamless horizon match to scene fog color (zero seam against distant water plane)
    sky = mix(uFogColor, sky, smoothstep(0.0, 0.055, y));

    gl_FragColor = vec4(sky, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const BIRD_VERT = /* glsl */ `
  uniform float uTime;
  attribute float aPhase;
  varying float vWing;

  void main() {
    vec3 pos = position;
    float wingSpan = abs(pos.x);
    vWing = wingSpan;
    // Smooth natural coastal gull wingbeat animated directly on GPU
    float flap = sin(uTime * 7.8 + aPhase) * 0.42 * smoothstep(0.08, 0.72, wingSpan);
    pos.y += flap;
    vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const BIRD_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying float vWing;
  void main() {
    vec3 tipShade = mix(uColor, uColor * 0.65, smoothstep(0.45, 0.75, vWing));
    gl_FragColor = vec4(tipShade, 1.0);
  }
`;

const _bObj = new THREE.Object3D();

export function AtmosphereAndWildlife3D({ nightMode }: { nightMode: boolean }) {
  // 1. Gull Silhouette Geometry (~1.5m coastal gull wingspan with mid-wing elbow segments)
  const { birdGeo, birdCount, birdSpecs } = useMemo(() => {
    const positions = new Float32Array([
      // Body keel
      0, 0.04, 0.36, -0.09, 0.02, -0.18, 0.09, 0.02, -0.18,
      // Left inner + outer wing
      -0.06, 0.02, 0.16, -0.38, 0.08, 0.05, -0.06, 0.02, -0.12,
      -0.38, 0.08, 0.05, -0.74, 0.0, -0.20, -0.06, 0.02, -0.12,
      // Right inner + outer wing
      0.06, 0.02, 0.16, 0.06, 0.02, -0.12, 0.38, 0.08, 0.05,
      0.38, 0.08, 0.05, 0.06, 0.02, -0.12, 0.74, 0.0, -0.20,
    ]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.computeVertexNormals();

    const flocks = [
      { cx: -115, cy: 36, cz: -145, rx: 48, rz: 95, count: 3, speed: 0.042 },
      { cx: -102, cy: 42, cz: 105, rx: 52, rz: 110, count: 3, speed: -0.036 },
      { cx: 135, cy: 48, cz: -118, rx: 70, rz: 36, count: 2, speed: 0.038 },
      { cx: -165, cy: 44, cz: -18, rx: 40, rz: 105, count: 3, speed: -0.032 },
      { cx: -45, cy: 34, cz: 195, rx: 64, rz: 45, count: 2, speed: 0.045 },
    ];
    const totalBirds = flocks.reduce((acc, fl) => acc + fl.count, 0);
    const specs: {
      cx: number;
      cy: number;
      cz: number;
      rx: number;
      rz: number;
      speed: number;
      offset: number;
      scale: number;
      bobAmp: number;
    }[] = [];
    const phases = new Float32Array(totalBirds);
    let idx = 0;

    flocks.forEach((fl, fIdx) => {
      for (let i = 0; i < fl.count; i++) {
        phases[idx] = i * 1.15 + fIdx * 2.4;
        specs.push({
          cx: fl.cx + (i - 1) * 3.8,
          cy: fl.cy + (i % 2 === 0 ? 1.1 : -0.9),
          cz: fl.cz + (i - 1) * 4.6,
          rx: fl.rx,
          rz: fl.rz,
          speed: fl.speed,
          offset: fIdx * 1.3 + i * 0.09,
          scale: 0.95 + (i % 2) * 0.14,
          bobAmp: 0.45 + (i % 2) * 0.25,
        });
        idx += 1;
      }
    });

    geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
    return { birdGeo: geo, birdCount: specs.length, birdSpecs: specs };
  }, []);

  const birdShader = useMemo(
    () => ({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color('#f8fafc') },
      },
      vertexShader: BIRD_VERT,
      fragmentShader: BIRD_FRAG,
      side: THREE.DoubleSide,
    }),
    []
  );

  // 2. Single-pass Procedural GLSL Sky Dome (radius 3950 inside camera.far=4500, outside water 3850 horizon)
  const skyGeo = useMemo(() => new THREE.SphereGeometry(3950, 48, 28), []);
  const skyUniforms = useMemo(() => {
    const initialNight = usePortStore.getState().nightMode;
    return {
      uTime: { value: 0 },
      uZenith: { value: new THREE.Color(initialNight ? '#040a18' : '#1c4f8a') },
      uMid: { value: new THREE.Color(initialNight ? '#091830' : '#568ec2') },
      uHorizon: { value: new THREE.Color(initialNight ? '#102036' : '#bed6e6') },
      uFogColor: { value: new THREE.Color(initialNight ? '#102036' : '#bed6e6') },
      uSunDir: {
        value: new THREE.Vector3(
          initialNight ? -95 : 140,
          initialNight ? 72 : 82,
          initialNight ? -105 : -85
        ).normalize(),
      },
      uSunColor: { value: new THREE.Color(initialNight ? '#cbdcf7' : '#fff0d4') },
      uWindDir: { value: new THREE.Vector2(-0.707, 0.707) },
      uCloudCoverage: { value: 0.28 },
      uCloudDarkness: { value: 0.04 },
      uNightMix: { value: initialNight ? 1.0 : 0.0 },
    };
  }, []);

  const skyMeshRef = useRef<THREE.Mesh>(null);
  const skyMatRef = useRef<THREE.ShaderMaterial>(null);
  const birdRef = useRef<THREE.InstancedMesh>(null);
  const birdMatRef = useRef<THREE.ShaderMaterial>(null);
  const simTimeRef = useRef(0);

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

  useLayoutEffect(() => {
    if (birdMatRef.current) {
      birdMatRef.current.uniforms.uColor.value.set(nightMode ? '#94a3b8' : '#f8fafc');
    }
  }, [nightMode]);

  useEffect(() => {
    const sMat = skyMatRef.current;
    const bMat = birdMatRef.current;
    return () => {
      skyGeo.dispose();
      sMat?.dispose();
      birdGeo.dispose();
      bMat?.dispose();
    };
  }, [skyGeo, birdGeo]);

  useFrame((state, rawDelta) => {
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
    simTimeRef.current += effDt;
    const t = simTimeRef.current;

    if (skyMeshRef.current) {
      skyMeshRef.current.position.copy(state.camera.position);
    }

    const sMat = skyMatRef.current;
    if (sMat) {
      const su = sMat.uniforms;
      const k = 1 - Math.exp(-2.4 * dt);

      (su.uTime.value as number) += effDt * (1.0 + preset.windKnots * 0.045);

      skyTargets.zenith.set(isNight ? preset.skyZenithNight : preset.skyZenithDay);
      skyTargets.mid.set(isNight ? preset.skyMidNight : preset.skyMidDay);
      skyTargets.horizon.set(isNight ? preset.skyHorizonNight : preset.skyHorizonDay);
      skyTargets.fog.set(isNight ? preset.fogNightColor : preset.fogDayColor);
      skyTargets.sun.set(isNight ? '#cbdcf7' : preset.sunColor);

      (su.uZenith.value as THREE.Color).lerp(skyTargets.zenith, k);
      (su.uMid.value as THREE.Color).lerp(skyTargets.mid, k);
      (su.uHorizon.value as THREE.Color).lerp(skyTargets.horizon, k);
      (su.uFogColor.value as THREE.Color).lerp(skyTargets.fog, k);
      (su.uSunColor.value as THREE.Color).lerp(skyTargets.sun, k);

      skyTargets.sunDir
        .set(isNight ? -95 : 140, isNight ? 72 : 82, isNight ? -105 : -85)
        .normalize();
      (su.uSunDir.value as THREE.Vector3).lerp(skyTargets.sunDir, k).normalize();

      const windRad = ((preset.windDirDeg + 180) * Math.PI) / 180;
      skyTargets.windDir.set(Math.sin(windRad), -Math.cos(windRad)).normalize();
      (su.uWindDir.value as THREE.Vector2).lerp(skyTargets.windDir, k).normalize();

      su.uCloudCoverage.value = THREE.MathUtils.damp(
        su.uCloudCoverage.value as number,
        preset.cloudCoverage,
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
    }

    const bMat = birdMatRef.current;
    if (bMat) {
      bMat.uniforms.uTime.value = t;
    }

    const birds = birdRef.current;
    if (birds) {
      birds.visible = !preset.hideBirds;
      if (birds.visible) {
        for (let i = 0; i < birdSpecs.length; i++) {
          const b = birdSpecs[i];
          const ang = b.offset + t * b.speed;
          const x = b.cx + Math.cos(ang) * b.rx;
          const z = b.cz + Math.sin(ang) * b.rz;
          const y = b.cy + Math.sin(t * 0.9 + b.offset) * b.bobAmp;
          const dx = -Math.sin(ang) * b.rx * b.speed;
          const dz = Math.cos(ang) * b.rz * b.speed;
          const heading = Math.atan2(dx, dz);

          _bObj.position.set(x, y, z);
          _bObj.rotation.set(0, heading, Math.sin(ang) * 0.14);
          _bObj.scale.setScalar(b.scale);
          _bObj.updateMatrix();
          birds.setMatrixAt(i, _bObj.matrix);
        }
        birds.instanceMatrix.needsUpdate = true;
      }
    }
  });

  return (
    <group name="AtmosphereAndWildlife">
      {/* Single-pass 360° Procedural GLSL Arabian Sea Sky Dome (Rayleigh + Mie + FBM Clouds + Stars) */}
      <mesh ref={skyMeshRef} geometry={skyGeo} renderOrder={-10} raycast={NO_OP_RAYCAST}>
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

      {/* GPU-Flapping Coastal Seabirds */}
      <instancedMesh ref={birdRef} geometry={birdGeo} args={[undefined, undefined, birdCount]} raycast={NO_OP_RAYCAST}>
        <shaderMaterial ref={birdMatRef} {...birdShader} />
      </instancedMesh>
    </group>
  );
}
