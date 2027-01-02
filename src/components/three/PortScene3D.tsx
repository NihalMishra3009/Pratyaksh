import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, OrbitControls, PerformanceMonitor } from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import * as THREE from 'three';
import { useShallow } from 'zustand/react/shallow';
import { CAMERA_PRESETS, usePortStore } from '../../store/usePortStore';
import { publishPerfSnapshot } from '../../utils/perfMonitor';
import { JnpaWaterPlane } from './base/JnpaWaterPlane';
import { JnpaSkyAndClouds } from './base/JnpaSkyAndClouds';
import { getSunLightPosition, getWeatherVisualParams, SKY_TUNING } from './base/skyShaderUtils';
import { JnpaBaseMap } from './base/JnpaBaseMap';
import { AtmosphereAndWildlife3D } from './AtmosphereAndWildlife3D';
import { WeatherEffects3D } from './WeatherEffects3D';
import { NightLighting3D } from './NightLighting3D';
import { WEATHER_PRESETS } from '../../simulation/weatherConfig';
import { PortPeople3D } from './PortPeople3D';
import { RoadGraphMesh } from './RoadGraphMesh';
import { Step2YardAndRtgs } from './step2/Step2YardAndRtgs';
import { Step2Warehouses } from './step2/Step2Warehouses';
import { Step2RailCorridor } from './step2/Step2RailCorridor';
import { Step2InfraBuildings } from './step2/Step2InfraBuildings';
import { Step2TankFarm } from './step2/Step2TankFarm';
import { UndergroundPipeXRay } from './UndergroundPipeXRay';
import { Step2GreenZoneAndMangroves } from './step2/Step2GreenZoneAndMangroves';
import { Step2Zone5Sez } from './step2/Step2Zone5Sez';
import { Step3Ships, EXTRA_SHIPS_INFO, liveVesselPoses } from './step3/Step3Ships';
import { Step3StsCranes } from './step3/Step3StsCranes';
import { Step3FleetAndSplines } from './step3/Step3FleetAndSplines';
import { Step3Bikes } from './step3/Step3Bikes';
import { Step3FreightTrain } from './step3/Step3FreightTrain';
import { liveTruckTelemetry } from './step3/step3Sync';
import { LandUseZones3D } from './LandUseZones3D';
import { PortCallouts3D } from './PortCallouts3D';

const _desiredPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();
const _startPos = new THREE.Vector3();
const _startTarget = new THREE.Vector3();

function CameraRig() {
  const { camera } = useThree();
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const animatingRef = useRef(true);
  const lastNonceRef = useRef(-1);
  const tweenProgressRef = useRef(1);
  const startFovRef = useRef(42);

  const cameraPreset = usePortStore((s) => s.cameraPreset);
  const customCameraPose = usePortStore((s) => s.customCameraPose);
  const cameraRequestNonce = usePortStore((s) => s.cameraRequestNonce);

  useEffect(() => {
    lastNonceRef.current = cameraRequestNonce;
    _startPos.copy(camera.position);
    if (controlsRef.current) {
      _startTarget.copy(controlsRef.current.target);
    }
    if (camera instanceof THREE.PerspectiveCamera) {
      startFovRef.current = camera.fov;
    }
    tweenProgressRef.current = 0;
    animatingRef.current = true;
  }, [camera, cameraPreset, customCameraPose, cameraRequestNonce]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.shiftKey || e.key.toLowerCase() !== 'c') return;
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.isContentEditable)
      ) {
        return;
      }
      const controls = controlsRef.current;
      if (!controls) return;
      const round2 = (n: number) => Math.round(n * 100) / 100;
      const fov =
        camera instanceof THREE.PerspectiveCamera ? round2(camera.fov) : 42;
      const snapshot = {
        position: [
          round2(camera.position.x),
          round2(camera.position.y),
          round2(camera.position.z),
        ],
        target: [
          round2(controls.target.x),
          round2(controls.target.y),
          round2(controls.target.z),
        ],
        fov,
      };
      const json = JSON.stringify(snapshot);
      console.info('[DevCameraCopier]', json);
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(json).catch(() => {
          // ignore clipboard permission errors
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [camera]);

  useFrame((_, rawDelta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    const liveState = usePortStore.getState();
    if (liveState.cameraRequestNonce !== lastNonceRef.current) {
      lastNonceRef.current = liveState.cameraRequestNonce;
      _startPos.copy(camera.position);
      _startTarget.copy(controls.target);
      if (camera instanceof THREE.PerspectiveCamera) {
        startFovRef.current = camera.fov;
      }
      tweenProgressRef.current = 0;
      animatingRef.current = true;
    }

    if (animatingRef.current) {
      const dt = Math.min(rawDelta, 0.05);
      const pose = liveState.customCameraPose ?? CAMERA_PRESETS[liveState.cameraPreset].pose;
      _desiredPos.set(...pose.position);
      _desiredTarget.set(...pose.target);

      const duration = 1.2;
      tweenProgressRef.current = Math.min(1, tweenProgressRef.current + dt / duration);
      const t = tweenProgressRef.current;
      const eased = 1 - (1 - t) * (1 - t); // easeOutQuad

      camera.position.lerpVectors(_startPos, _desiredPos, eased);
      controls.target.lerpVectors(_startTarget, _desiredTarget, eased);

      if (camera instanceof THREE.PerspectiveCamera) {
        const targetFov =
          liveState.cameraPreset === 'dock_berth_focus' && !liveState.customCameraPose ? 38.0 : 42.0;
        const nextFov = THREE.MathUtils.lerp(startFovRef.current, targetFov, eased);
        if (Math.abs(camera.fov - nextFov) > 0.01) {
          camera.fov = nextFov;
          camera.updateProjectionMatrix();
        }
      }

      if (t >= 1) {
        camera.position.copy(_desiredPos);
        controls.target.copy(_desiredTarget);
        animatingRef.current = false;
      }
    }

    controls.target.x = THREE.MathUtils.clamp(controls.target.x, -145, 220);
    controls.target.y = THREE.MathUtils.clamp(controls.target.y, -1, 22);
    controls.target.z = THREE.MathUtils.clamp(controls.target.z, -160, 215);
    controls.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.075}
      rotateSpeed={0.65}
      zoomSpeed={0.9}
      panSpeed={0.82}
      minDistance={6}
      maxDistance={580}
      minPolarAngle={0.02}
      maxPolarAngle={Math.PI * 0.475}
      onStart={() => {
        animatingRef.current = false;
      }}
    />
  );
}

function PerfAndSimDriver() {
  const { gl } = useThree();
  const framesRef = useRef(0);
  const lastSampleRef = useRef(performance.now());
  const simAccumRef = useRef(0);
  const ledgerAccumRef = useRef(0);

  useEffect(() => {
    const prevAutoReset = gl.info.autoReset;
    gl.info.autoReset = false;
    return () => {
      gl.info.autoReset = prevAutoReset;
    };
  }, [gl]);

  // Run at priority 0 so R3F auto-renders whenever EffectComposer is unmounted (Day + Clear),
  // measuring the full previous frame's draw calls & triangles right before gl.info.reset().
  useFrame((_, rawDelta) => {
    framesRef.current += 1;
    const now = performance.now();
    const elapsed = now - lastSampleRef.current;
    if (elapsed >= 500) {
      const fps = Math.round((framesRef.current * 1000) / elapsed);
      publishPerfSnapshot({
        fps,
        drawCalls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
      });
      framesRef.current = 0;
      lastSampleRef.current = now;
    }
    gl.info.reset();

    const storeState = usePortStore.getState();
    const clampedDelta = Math.min(rawDelta, 0.05);
    ledgerAccumRef.current += clampedDelta;
    if (ledgerAccumRef.current >= 0.5) {
      ledgerAccumRef.current = 0;
      storeState.syncLedgerToStore();
    }

    if (!storeState.simPaused) {
      simAccumRef.current += clampedDelta * storeState.simSpeed;
      if (simAccumRef.current >= 1.4) {
        simAccumRef.current = 0;
        storeState.stepSimulation();
      }
    }
  });

  return null;
}

const _bgColorTmp = new THREE.Color();
const _fogColorTmp = new THREE.Color();
const _sunColorTmp = new THREE.Color();
const _hemiSkyTmp = new THREE.Color();
const _hemiGroundTmp = new THREE.Color();

function WeatherAtmosphereController({
  hemiLightRef,
  dirLightRef,
}: {
  hemiLightRef: React.RefObject<THREE.HemisphereLight | null>;
  dirLightRef: React.RefObject<THREE.DirectionalLight | null>;
}) {
  const { scene } = useThree();

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const { nightMode, weatherMode } = usePortStore.getState();
    const preset = WEATHER_PRESETS[weatherMode];

    const vp = getWeatherVisualParams(weatherMode, nightMode);
    const targetBg = nightMode
      ? preset.fogNightColor
      : weatherMode === 'CLEAR_WINTER'
        ? '#a8cbe0'
        : preset.fogDayColor;
    const targetFog = targetBg;
    const targetFogDensity = vp.fogDensity;

    _bgColorTmp.set(targetBg);
    _fogColorTmp.set(targetFog);

    if (scene.background instanceof THREE.Color) {
      scene.background.lerp(_bgColorTmp, 1 - Math.exp(-2.4 * dt));
    }
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.lerp(_fogColorTmp, 1 - Math.exp(-2.4 * dt));
      scene.fog.density = THREE.MathUtils.damp(scene.fog.density, targetFogDensity, 2.4, dt);
    }

    const dir = dirLightRef.current;
    if (dir) {
      const targetIntensity = vp.sunIntensity;
      dir.intensity = THREE.MathUtils.damp(dir.intensity, targetIntensity, 2.4, dt);
      _sunColorTmp.set(nightMode ? '#8eb8f0' : preset.sunColor);
      dir.color.lerp(_sunColorTmp, 1 - Math.exp(-2.4 * dt));
    }

    const hemi = hemiLightRef.current;
    if (hemi) {
      const targetHemi = nightMode ? Math.max(0.45, preset.ambientIntensity * 0.68) : preset.ambientIntensity;
      hemi.intensity = THREE.MathUtils.damp(hemi.intensity, targetHemi, 2.4, dt);
      _hemiSkyTmp.set(nightMode ? '#1d3b6b' : preset.skyMidDay);
      _hemiGroundTmp.set(nightMode ? '#0d1526' : '#7b786a');
      hemi.color.lerp(_hemiSkyTmp, 1 - Math.exp(-2.4 * dt));
      hemi.groundColor.lerp(_hemiGroundTmp, 1 - Math.exp(-2.4 * dt));
    }
  });

  return null;
}

/** Crisp glowing cyan wireframe cage highlighting any selected ISO container (Yard, Truck, Ship, or Train) */
function SelectedContainerHighlighter() {
  const selectedContainer = usePortStore((s) => s.selectedContainer);
  const groupRef = useRef<THREE.Group>(null);
  const edgesGeo = useMemo(() => {
    const box = new THREE.BoxGeometry(0.56, 0.40, 1.48);
    const edges = new THREE.EdgesGeometry(box);
    box.dispose();
    return edges;
  }, []);

  useFrame((state) => {
    const g = groupRef.current;
    if (!g) return;
    const sc = usePortStore.getState().selectedContainer;
    if (!sc) {
      g.visible = false;
      return;
    }
    if (sc.carrierKind === 'truck') {
      const live = liveTruckTelemetry.get(sc.carrierId);
      if (live && live.isLoaded) {
        g.visible = true;
        g.position.set(live.x, live.y + 0.51, live.z);
        g.rotation.set(0, live.rotY, 0);
      } else {
        g.visible = false;
      }
    } else if (sc.worldPos) {
      g.visible = true;
      g.position.set(sc.worldPos[0], sc.worldPos[1], sc.worldPos[2]);
      g.rotation.set(0, sc.rotY ?? 0, 0);
    } else {
      g.visible = false;
    }
    const pulse = 1.0 + Math.sin(state.clock.elapsedTime * 5.0) * 0.03;
    g.scale.setScalar(pulse);
  });

  if (!selectedContainer) return null;

  return (
    <group ref={groupRef} renderOrder={20}>
      <lineSegments geometry={edgesGeo}>
        <lineBasicMaterial color="#22d3ee" toneMapped={false} />
      </lineSegments>
      <mesh>
        <boxGeometry args={[0.53, 0.37, 1.45]} />
        <meshBasicMaterial color="#22d3ee" transparent opacity={0.22} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

export function PortScene3D() {
  const initialPose = CAMERA_PRESETS.free.pose;

  const {
    nightMode,
    weatherMode,
    layers,
    selectedEntity,
    setSelectedEntity,
    flyToPose,
  } = usePortStore(
    useShallow((s) => ({
      nightMode: s.nightMode,
      weatherMode: s.weatherMode,
      layers: s.layers,
      selectedEntity: s.selectedEntity,
      setSelectedEntity: s.setSelectedEntity,
      flyToPose: s.flyToPose,
    }))
  );

  const weatherPreset = WEATHER_PRESETS[weatherMode];
  const lowVisLights = nightMode || weatherPreset.lowVisibilityLights;
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const dirLightRef = useRef<THREE.DirectionalLight | null>(null);
  const daySunLightPos = useMemo<[number, number, number]>(() => {
    const v = getSunLightPosition(false);
    return [v.x, v.y, v.z];
  }, []);
  const nightMoonLightPos = useMemo<[number, number, number]>(
    () => [SKY_TUNING.nightMoonPos[0], SKY_TUNING.nightMoonPos[1], SKY_TUNING.nightMoonPos[2]],
    []
  );

  const isCompactGpu = useMemo(
    () =>
      typeof window !== 'undefined' &&
      (window.innerWidth < 768 || (navigator.hardwareConcurrency ?? 8) <= 4),
    []
  );
  const [dpr, setDpr] = useState<[number, number]>(() =>
    isCompactGpu ? [0.85, 1] : [1, 1.25]
  );

  const selectedSectionId =
    selectedEntity?.kind === 'terminal' ? selectedEntity.id : null;
  const selectedWarehouseId =
    selectedEntity?.kind === 'warehouse' ? selectedEntity.id : null;

  const handleSelectSection = useCallback(
    (id: string) => {
      if (!id) {
        setSelectedEntity(null);
        return;
      }
      if (id === 'SEC-A' || id === 'SEC-B') {
        setSelectedEntity({ kind: 'block', id: 'BLOCK-A' });
        return;
      }
      if (id === 'SEC-C') {
        setSelectedEntity({ kind: 'rail', id: 'TRAIN-01' });
        return;
      }
      if (id === 'SEC-F') {
        setSelectedEntity({ kind: 'tankFarm', id: 'ZONE-3' });
        return;
      }
      if (id === 'SEC-E') {
        setSelectedEntity({ kind: 'zone', id: 'ZONE 2' });
        return;
      }
      setSelectedEntity({ kind: 'terminal', id });
    },
    [setSelectedEntity]
  );

  const handleSelectBlock = useCallback(
    (blockId: string) => {
      if (blockId === 'BMCT' || blockId === 'BMCT-YARD') {
        setSelectedEntity({ kind: 'terminal', id: 'BMCT' });
        return;
      }
      setSelectedEntity({ kind: 'block', id: blockId });
    },
    [setSelectedEntity]
  );

  const handleSelectZone = useCallback(
    (zoneCode: string) => {
      setSelectedEntity({ kind: 'zone', id: zoneCode });
    },
    [setSelectedEntity]
  );

  const handleSelectWarehouse = useCallback(
    (id: string) => {
      setSelectedEntity({ kind: 'warehouse', id });
      const wh = usePortStore.getState().warehouses.find((w) => w.id === id);
      if (wh) {
        flyToPose({
          position: [wh.xCenter - 22, 13.5, wh.zCenter + 15],
          target: [wh.xCenter - 1.0, 1.6, wh.zCenter],
        });
      }
    },
    [setSelectedEntity, flyToPose]
  );

  const handleSelectVessel = useCallback(
    (id: string) => {
      const v = usePortStore.getState().vessels.find((item) => item.id === id);
      if (v) {
        setSelectedEntity({ kind: 'vessel', id });
        flyToPose(v.cameraPose);
        return;
      }
      if (EXTRA_SHIPS_INFO[id]) {
        setSelectedEntity({ kind: 'vessel', id });
        const livePose = liveVesselPoses.get(id);
        if (livePose) {
          flyToPose({
            position: [livePose.x + 18, 12, livePose.z + 18],
            target: [livePose.x, 1.5, livePose.z],
          });
        }
      }
    },
    [setSelectedEntity, flyToPose]
  );

  const handleSelectCrane = useCallback(
    (id: string) => {
      const c = usePortStore.getState().cranes.find((item) => item.id === id);
      if (!c) {
        setSelectedEntity({ kind: 'terminal', id: 'BMCT' });
        return;
      }
      setSelectedEntity({ kind: 'crane', id });
      flyToPose({
        position: [c.x + 14, 10, c.z + 12],
        target: [c.x - 1.5, 3.2, c.z],
      });
    },
    [setSelectedEntity, flyToPose]
  );

  return (
    <Canvas
      shadows="percentage"
      dpr={dpr}
      camera={{
        position: initialPose.position,
        fov: 42,
        near: 1.0,
        far: 10000,
      }}
      gl={{
        antialias: !isCompactGpu,
        powerPreference: 'high-performance',
        stencil: false,
        alpha: false,
        preserveDrawingBuffer: false,
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.05,
        outputColorSpace: THREE.SRGBColorSpace,
      }}
      onCreated={({ gl }) => {
        const canvas = gl.domElement;
        canvas.addEventListener('webglcontextlost', (event) => {
          event.preventDefault();
          console.warn('[PortScene3D] WebGL context lost — awaiting restoration.');
        });
        canvas.addEventListener('webglcontextrestored', () => {
          console.info('[PortScene3D] WebGL context restored.');
        });
      }}
      onPointerMissed={() => setSelectedEntity(null)}
      className="h-full w-full"
    >
      <color attach="background" args={[nightMode ? '#102036' : '#a8cbe0']} />
      <fogExp2
        attach="fog"
        args={[
          nightMode ? '#102036' : '#a8cbe0',
          nightMode ? SKY_TUNING.fogDensityNight : SKY_TUNING.fogDensity,
        ]}
      />
      {/* One-shot procedural Sky-Synced IBL (bakes once on mode/weather change, zero per-frame GPU pass) */}
      <Environment
        key={`${nightMode ? 'n' : 'd'}-${weatherMode}`}
        resolution={128}
        frames={1}
        environmentIntensity={nightMode ? 0.38 : 0.62}
      >
        <Lightformer
          form="rect"
          intensity={nightMode ? 0.85 : 2.1}
          color={nightMode ? '#5278b5' : weatherPreset.sunColor}
          position={nightMode ? nightMoonLightPos : daySunLightPos}
          scale={[140, 50, 1]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={nightMode ? 0.45 : 1.15}
          color={nightMode ? '#1e3a6d' : weatherPreset.skyMidDay}
          position={[0, 90, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[240, 240, 1]}
        />
        <Lightformer
          form="ring"
          intensity={nightMode ? 0.35 : 0.85}
          color={nightMode ? '#1b2f48' : weatherPreset.fogDayColor}
          position={[0, 18, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[220, 220, 1]}
        />
        <Lightformer
          form="rect"
          intensity={0.35}
          color={nightMode ? '#0b1528' : '#4a4e42'}
          position={[0, -40, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[240, 240, 1]}
        />
      </Environment>

      {/* Warm golden coastal sun + cool azure skylight hemisphere fill & tight shadow frustum */}
      <hemisphereLight
        ref={hemiLightRef}
        args={[nightMode ? '#1d3b6b' : '#8ec5fc', nightMode ? '#0d1526' : '#4a4e42', nightMode ? 0.68 : 1.0]}
      />
      <directionalLight
        ref={dirLightRef}
        position={nightMode ? nightMoonLightPos : daySunLightPos}
        intensity={nightMode ? 0.05 : 2.8}
        color={nightMode ? '#8eb8f0' : '#fff4de'}
        castShadow
        shadow-mapSize={isCompactGpu ? [512, 512] : [1024, 1024]}
        shadow-camera-left={-115}
        shadow-camera-right={105}
        shadow-camera-top={135}
        shadow-camera-bottom={-110}
        shadow-camera-near={25}
        shadow-camera-far={420}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
      />

      <PerformanceMonitor
        onDecline={() => {
          setDpr(isCompactGpu ? [0.75, 0.85] : [0.85, 1]);
        }}
        onIncline={() => {
          setDpr(isCompactGpu ? [0.85, 1] : [1, 1.25]);
        }}
      />

      <PerfAndSimDriver />
      <WeatherAtmosphereController hemiLightRef={hemiLightRef} dirLightRef={dirLightRef} />
      <CameraRig />

      {/* Unified Procedural Atmospheric Sky, Sun/Moon & Drifting Clouds + Coastal Seabirds */}
      <JnpaSkyAndClouds nightMode={nightMode} />
      <AtmosphereAndWildlife3D nightMode={nightMode} />
      <WeatherEffects3D />

      {/* Reflective Arabian Sea + Verified Step 1 & Step 2 Infrastructure */}
      <JnpaWaterPlane nightMode={nightMode} />
      <JnpaBaseMap
        selectedId={selectedSectionId}
        showLabels={layers.labels}
        onSelectSection={handleSelectSection}
      />
      {layers.yardBlocks && (
        <Step2YardAndRtgs
          onSelectSection={handleSelectSection}
          onSelectBlock={handleSelectBlock}
        />
      )}
      {layers.warehouses && (
        <>
          <Step2Warehouses
            selectedWarehouseId={selectedWarehouseId}
            onSelectWarehouse={handleSelectWarehouse}
          />
          <PortPeople3D />
        </>
      )}
      {layers.rail && <Step2RailCorridor onSelectSection={handleSelectSection} />}
      {layers.roads && (
        <>
          <RoadGraphMesh onSelectSection={handleSelectSection} />
          <Step2InfraBuildings onSelectSection={handleSelectSection} />
        </>
      )}
      <Step2TankFarm />
      <UndergroundPipeXRay />
      <Step2Zone5Sez />
      {layers.nature && <Step2GreenZoneAndMangroves />}

      {/* Step 3 Operational Ships, 13 JNPA STS Cranes, ITV Fleet & 5 ICD Freight Trains */}
      {layers.docks && <Step3Ships onSelectShip={handleSelectVessel} />}
      {layers.cranes && <Step3StsCranes onSelectCrane={handleSelectCrane} />}
      {layers.vehicles && (
        <>
          <Step3FleetAndSplines />
          <Step3Bikes />
        </>
      )}
      {layers.rail && (
        <Step3FreightTrain onSelectRail={(trainId) => setSelectedEntity({ kind: 'rail', id: trainId || 'TRAIN-01' })} />
      )}

      {lowVisLights && <NightLighting3D />}
      <LandUseZones3D onSelectZone={handleSelectZone} />
      <PortCallouts3D />
      <SelectedContainerHighlighter />

      {/* Lightweight Selective Bloom for HDR Sun Disc Glow & Night/Low-Vis Highlights (terrain/water stay below threshold) */}
      {!isCompactGpu && (
        <EffectComposer multisampling={0} enableNormalPass={false} frameBufferType={THREE.HalfFloatType}>
          <Bloom
            mipmapBlur
            levels={3}
            luminanceThreshold={1.15}
            intensity={weatherMode === 'CLEAR_WINTER' || nightMode ? 0.25 : 0.18}
          />
        </EffectComposer>
      )}
    </Canvas>
  );
}
