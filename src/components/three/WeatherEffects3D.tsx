import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore } from '../../store/usePortStore';
import { WEATHER_PRESETS } from '../../simulation/weatherConfig';

const MAX_RAIN_DROPS = 1800;
const MAX_RIPPLES = 120;
const MIST_COUNT = 8;

const _rainObj = new THREE.Object3D();
const _rippleObj = new THREE.Object3D();
const _mistObj = new THREE.Object3D();

function createMistTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 12, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(218, 232, 245, 0.55)');
  grad.addColorStop(0.45, 'rgba(196, 214, 230, 0.25)');
  grad.addColorStop(1.0, 'rgba(185, 202, 219, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function WeatherEffects3D() {
  const weatherMode = usePortStore((s) => s.weatherMode);
  const weatherLayerOn = usePortStore((s) => s.layers.weather);
  const simPaused = usePortStore((s) => s.simPaused);
  const simSpeed = usePortStore((s) => s.simSpeed);
  const preset = WEATHER_PRESETS[weatherMode];

  const rainRef = useRef<THREE.InstancedMesh>(null);
  const rippleRef = useRef<THREE.InstancedMesh>(null);
  const mistRef = useRef<THREE.InstancedMesh>(null);
  const flashLightRef = useRef<THREE.DirectionalLight>(null);
  const boltGroupRef = useRef<THREE.Group>(null);
  const mistTex = useMemo(() => createMistTexture(), []);

  // Precomputed zero-allocation rain seeds within 260 x 120 x 260 camera-relative box
  const rainSeeds = useMemo(() => {
    const arr = new Float32Array(MAX_RAIN_DROPS * 4);
    for (let i = 0; i < MAX_RAIN_DROPS; i++) {
      const h1 = Math.sin(i * 12.9898 + 1.2) * 43758.5453;
      const h2 = Math.sin(i * 78.233 + 3.4) * 43758.5453;
      const h3 = Math.sin(i * 39.425 + 5.7) * 43758.5453;
      const h4 = Math.sin(i * 93.135 + 7.9) * 43758.5453;
      arr[i * 4 + 0] = (h1 - Math.floor(h1) - 0.5) * 260; // relX
      arr[i * 4 + 1] = (h2 - Math.floor(h2)) * 120; // relY
      arr[i * 4 + 2] = (h3 - Math.floor(h3) - 0.5) * 260; // relZ
      arr[i * 4 + 3] = 0.8 + (h4 - Math.floor(h4)) * 0.45; // fall speed variance
    }
    return arr;
  }, []);

  const rippleSeeds = useMemo(() => {
    const arr = new Float32Array(MAX_RIPPLES * 3);
    for (let i = 0; i < MAX_RIPPLES; i++) {
      const h1 = Math.sin(i * 51.17 + 2.1) * 43758.5453;
      const h2 = Math.sin(i * 19.73 + 4.8) * 43758.5453;
      const h3 = Math.sin(i * 67.31 + 8.3) * 43758.5453;
      arr[i * 3 + 0] = (h1 - Math.floor(h1) - 0.5) * 140;
      arr[i * 3 + 1] = (h2 - Math.floor(h2) - 0.5) * 140;
      arr[i * 3 + 2] = h3 - Math.floor(h3);
    }
    return arr;
  }, []);

  const mistSeeds = useMemo(
    () => [
      { bx: -75, y: 8, bz: -45, sx: 110, sy: 24, spd: 2.1 },
      { bx: -95, y: 12, bz: 45, sx: 125, sy: 26, spd: 1.7 },
      { bx: -115, y: 14, bz: 140, sx: 130, sy: 28, spd: 2.4 },
      { bx: -45, y: 7, bz: -75, sx: 95, sy: 20, spd: 1.5 },
      { bx: 5, y: 10, bz: 85, sx: 105, sy: 22, spd: 1.8 },
      { bx: 45, y: 9, bz: -82, sx: 115, sy: 22, spd: 2.0 },
      { bx: -60, y: 18, bz: 10, sx: 140, sy: 30, spd: 1.6 },
      { bx: -140, y: 20, bz: -110, sx: 150, sy: 32, spd: 2.2 },
    ],
    []
  );

  // Lightning jagged bolt segments over Elephanta Channel / Sahyadri ridge
  const boltGeo = useMemo(() => {
    const pts = [
      new THREE.Vector3(0, 140, 0),
      new THREE.Vector3(4, 108, -3),
      new THREE.Vector3(4, 108, -3),
      new THREE.Vector3(-5, 82, 4),
      new THREE.Vector3(-5, 82, 4),
      new THREE.Vector3(6, 52, -2),
      new THREE.Vector3(6, 52, -2),
      new THREE.Vector3(-3, 24, 3),
      new THREE.Vector3(-3, 24, 3),
      new THREE.Vector3(1, 0, 0),
    ];
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, []);

  const simTimeRef = useRef(0);
  const nextLightningRef = useRef(8.0);
  const flashAgeRef = useRef(99);
  const boltCoordsRef = useRef<[number, number]>([-145, -60]);

  useFrame((state, rawDelta) => {
    const dt = simPaused ? 0 : Math.min(rawDelta, 0.05) * simSpeed;
    simTimeRef.current += dt;
    const t = simTimeRef.current;

    const rainMesh = rainRef.current;
    const rippleMesh = rippleRef.current;
    const mistMesh = mistRef.current;
    const flashLight = flashLightRef.current;
    const boltGrp = boltGroupRef.current;

    if (!weatherLayerOn || (preset.rainIntensity <= 0.01 && !preset.mistActive && preset.lightningGapSec <= 0)) {
      if (rainMesh) {
        rainMesh.visible = false;
        rainMesh.count = 0;
      }
      if (rippleMesh) {
        rippleMesh.visible = false;
        rippleMesh.count = 0;
      }
      if (mistMesh) {
        mistMesh.visible = false;
        mistMesh.count = 0;
      }
      if (flashLight) flashLight.intensity = 0;
      if (boltGrp) boltGrp.visible = false;
      return;
    }

    const activeRainCount =
      preset.rainIntensity <= 0.01
        ? 0
        : preset.rainIntensity < 0.6
          ? 500
          : MAX_RAIN_DROPS;

    const camX = state.camera.position.x;
    const camZ = state.camera.position.z;

    if (rainMesh) {
      rainMesh.visible = activeRainCount > 0;
      rainMesh.count = activeRainCount;
      if (activeRainCount > 0) {
        const windRad = (preset.windDirDeg * Math.PI) / 180;
        const windDrift = preset.windKnots * 0.42;
        const fallSpeed = 38 + preset.rainIntensity * 22;
        const tiltX = Math.sin(windRad) * Math.min(0.42, preset.windKnots * 0.0085);
        const tiltZ = Math.cos(windRad) * Math.min(0.42, preset.windKnots * 0.0085);
        const streakH = 1.65 + preset.rainIntensity * 1.15;

        for (let i = 0; i < activeRainCount; i++) {
          const rx0 = rainSeeds[i * 4 + 0];
          const ry0 = rainSeeds[i * 4 + 1];
          const rz0 = rainSeeds[i * 4 + 2];
          const sv = rainSeeds[i * 4 + 3];

          const drift = t * windDrift * sv;
          const x = camX + ((((rx0 + drift * Math.sin(windRad)) % 260) + 390) % 260) - 130;
          const z = camZ + ((((rz0 + drift * Math.cos(windRad)) % 260) + 390) % 260) - 130;
          const y = 1.0 + ((((ry0 - t * fallSpeed * sv) % 120) + 120) % 120);

          _rainObj.position.set(x, y, z);
          _rainObj.rotation.set(tiltZ, 0, -tiltX);
          _rainObj.scale.set(1, streakH, 1);
          _rainObj.updateMatrix();
          rainMesh.setMatrixAt(i, _rainObj.matrix);
        }
        rainMesh.instanceMatrix.needsUpdate = true;
      }
    }

    if (rippleMesh) {
      const showRipples = preset.rainIntensity > 0.25;
      rippleMesh.visible = showRipples;
      rippleMesh.count = showRipples ? MAX_RIPPLES : 0;
      if (showRipples) {
        const cx = THREE.MathUtils.clamp(camX * 0.35, -135, 115);
        const cz = THREE.MathUtils.clamp(camZ * 0.35, -110, 140);
        for (let i = 0; i < MAX_RIPPLES; i++) {
          const dx = rippleSeeds[i * 3 + 0];
          const dz = rippleSeeds[i * 3 + 1];
          const phase = (rippleSeeds[i * 3 + 2] + t * 1.45) % 1.0;
          const wx = cx + dx;
          const wz = cz + dz;
          const wy = wx < -24 ? -0.28 : 0.62;
          const sc = 0.2 + phase * 1.15;
          _rippleObj.position.set(wx, wy, wz);
          _rippleObj.rotation.set(-Math.PI / 2, 0, 0);
          _rippleObj.scale.setScalar(phase > 0.92 ? 0 : sc);
          _rippleObj.updateMatrix();
          rippleMesh.setMatrixAt(i, _rippleObj.matrix);
        }
        rippleMesh.instanceMatrix.needsUpdate = true;
      }
    }

    if (mistMesh) {
      mistMesh.visible = preset.mistActive;
      mistMesh.count = preset.mistActive ? MIST_COUNT : 0;
      if (preset.mistActive) {
        const driftSign = preset.windKnots > 20 ? 1.8 : 0.7;
        for (let i = 0; i < MIST_COUNT; i++) {
          const ms = mistSeeds[i];
          const wx = (((ms.bx + t * ms.spd * driftSign + 220) % 340) + 340) % 340 - 200;
          _mistObj.position.set(wx, ms.y, ms.bz);
          _mistObj.quaternion.copy(state.camera.quaternion);
          _mistObj.scale.set(ms.sx, ms.sy, 1);
          _mistObj.updateMatrix();
          mistMesh.setMatrixAt(i, _mistObj.matrix);
        }
        mistMesh.instanceMatrix.needsUpdate = true;
      }
    }

    // Cooldown-guarded multi-pulse lightning flashes (zero strobe spam)
    if (preset.lightningGapSec > 0) {
      flashAgeRef.current += dt;
      if (t >= nextLightningRef.current) {
        flashAgeRef.current = 0;
        const sidePick = Math.sin(t * 17.3) > 0;
        boltCoordsRef.current = sidePick ? [-155, -70 + (t % 90)] : [195, -55 + (t % 70)];
        nextLightningRef.current = t + preset.lightningGapSec + (Math.abs(Math.sin(t * 9.1)) * preset.lightningGapSec * 0.65);
      }
      const fa = flashAgeRef.current;
      const doublePulse =
        fa < 0.08 ? 1.0 : fa > 0.14 && fa < 0.24 ? 0.75 : fa >= 0.24 && fa < 0.45 ? Math.max(0, 1 - (fa - 0.24) / 0.21) * 0.4 : 0;
      if (flashLight) {
        flashLight.intensity = doublePulse * 3.8;
      }
      if (boltGrp) {
        boltGrp.visible = fa < 0.18;
        boltGrp.position.set(boltCoordsRef.current[0], 0, boltCoordsRef.current[1]);
      }
    } else {
      if (flashLight) flashLight.intensity = 0;
      if (boltGrp) boltGrp.visible = false;
    }
  });

  return (
    <group name="JNPA-Weather-Effects-3D">
      {/* 1-Draw-Call Slanted Wind-Driven Rain Streaks */}
      <instancedMesh ref={rainRef} args={[undefined, undefined, MAX_RAIN_DROPS]} frustumCulled={false}>
        <boxGeometry args={[0.025, 1.0, 0.025]} />
        <meshBasicMaterial color="#cfe2f7" transparent opacity={0.42} depthWrite={false} />
      </instancedMesh>

      {/* 1-Draw-Call Rain Splash Ripple Rings */}
      <instancedMesh ref={rippleRef} args={[undefined, undefined, MAX_RIPPLES]} frustumCulled={false}>
        <ringGeometry args={[0.35, 0.46, 12]} />
        <meshBasicMaterial color="#dbeafe" transparent opacity={0.34} depthWrite={false} />
      </instancedMesh>

      {/* Low-Altitude Harbour Mist Billboards (COASTAL_FOG / MONSOON) */}
      <instancedMesh ref={mistRef} args={[undefined, undefined, MIST_COUNT]} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={mistTex}
          transparent
          opacity={weatherMode === 'COASTAL_FOG' ? 0.15 : 0.10}
          depthWrite={false}
        />
      </instancedMesh>

      {/* Cooldown-Guarded Monsoon / Cyclone Overhead Lightning Flash + Channel Bolt */}
      <directionalLight ref={flashLightRef} position={[-120, 140, -60]} intensity={0} color="#dbeafe" />
      <group ref={boltGroupRef} visible={false}>
        <lineSegments geometry={boltGeo}>
          <lineBasicMaterial color="#e0f2fe" toneMapped={false} />
        </lineSegments>
      </group>
    </group>
  );
}
