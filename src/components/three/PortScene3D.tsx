import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, OrbitControls, PerformanceMonitor, Sky } from '@react-three/drei';
import { Bloom, EffectComposer, N8AO, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import { useShallow } from 'zustand/react/shallow';
import { CAMERA_PRESETS, usePortStore } from '../../store/usePortStore';
import { publishPerfSnapshot } from '../../utils/perfMonitor';
import { JnpaWaterPlane } from './base/JnpaWaterPlane';
import { JnpaBaseMap } from './base/JnpaBaseMap';
import { AtmosphereAndWildlife3D } from './AtmosphereAndWildlife3D';
import { NightLighting3D } from './NightLighting3D';
import { PortPeople3D } from './PortPeople3D';
import { Step2YardAndRtgs } from './step2/Step2YardAndRtgs';
import { Step2Warehouses } from './step2/Step2Warehouses';
import { Step2RailCorridor } from './step2/Step2RailCorridor';
import { Step2InfraBuildings } from './step2/Step2InfraBuildings';
import { Step3Ships, EXTRA_SHIPS_INFO, liveVesselPoses } from './step3/Step3Ships';
import { Step3StsCranes } from './step3/Step3StsCranes';
import { Step3FleetAndSplines } from './step3/Step3FleetAndSplines';
import { Step3FreightTrain } from './step3/Step3FreightTrain';
import { liveTruckTelemetry } from './step3/step3Sync';
import { LandUseZones3D } from './LandUseZones3D';
import { PortCallouts3D } from './PortCallouts3D';

const _desiredPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();

function CameraRig() {
  const { camera } = useThree();
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const animatingRef = useRef(true);
  const lastNonceRef = useRef(-1);

  const cameraPreset = usePortStore((s) => s.cameraPreset);
  const customCameraPose = usePortStore((s) => s.customCameraPose);
  const cameraRequestNonce = usePortStore((s) => s.cameraRequestNonce);

  useEffect(() => {
    lastNonceRef.current = cameraRequestNonce;
    animatingRef.current = true;
  }, [cameraPreset, customCameraPose, cameraRequestNonce]);

  useFrame((_, rawDelta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    const liveState = usePortStore.getState();
    if (liveState.cameraRequestNonce !== lastNonceRef.current) {
      lastNonceRef.current = liveState.cameraRequestNonce;
      animatingRef.current = true;
    }

    if (animatingRef.current) {
      const dt = Math.min(rawDelta, 0.05);
      const pose = liveState.customCameraPose ?? CAMERA_PRESETS[liveState.cameraPreset].pose;
      _desiredPos.set(...pose.position);
      _desiredTarget.set(...pose.target);

      const lambda = 5.2;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, _desiredPos.x, lambda, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _desiredPos.y, lambda, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _desiredPos.z, lambda, dt);

      controls.target.x = THREE.MathUtils.damp(controls.target.x, _desiredTarget.x, lambda, dt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, _desiredTarget.y, lambda, dt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, _desiredTarget.z, lambda, dt);

      if (
        camera.position.distanceTo(_desiredPos) < 0.25 &&
        controls.target.distanceTo(_desiredTarget) < 0.25
      ) {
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
      dampingFactor={0.05}
      rotateSpeed={0.62}
      zoomSpeed={0.85}
      panSpeed={0.78}
      minDistance={6}
      maxDistance={420}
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

  useEffect(() => {
    const prevAutoReset = gl.info.autoReset;
    gl.info.autoReset = false;
    return () => {
      gl.info.autoReset = prevAutoReset;
    };
  }, [gl]);

  // Sample after EffectComposer (priority 1) so full-frame draw calls and triangles are measured before reset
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

    simAccumRef.current += Math.min(rawDelta, 0.05);
    if (simAccumRef.current >= 1.4) {
      simAccumRef.current = 0;
      usePortStore.getState().stepSimulation();
    }
  }, 2);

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
    layers,
    selectedEntity,
    setSelectedEntity,
    flyToPose,
  } = usePortStore(
    useShallow((s) => ({
      nightMode: s.nightMode,
      layers: s.layers,
      selectedEntity: s.selectedEntity,
      setSelectedEntity: s.setSelectedEntity,
      flyToPose: s.flyToPose,
    }))
  );

  const [dpr, setDpr] = useState<[number, number]>([1, 2]);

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
        far: 4500,
      }}
      gl={{
        antialias: true,
        powerPreference: 'high-performance',
        stencil: false,
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.05,
        outputColorSpace: THREE.SRGBColorSpace,
      }}
      onPointerMissed={() => setSelectedEntity(null)}
      className="h-full w-full"
    >
      <color attach="background" args={[nightMode ? '#060e1f' : '#c4d8e8']} />
      <fogExp2 attach="fog" args={[nightMode ? '#081428' : '#c8dced', nightMode ? 0.00095 : 0.00072]} />
      {!nightMode && (
        <Sky
          distance={450000}
          sunPosition={[140, 82, -85]}
          turbidity={4.2}
          rayleigh={1.35}
          mieCoefficient={0.004}
          mieDirectionalG={0.82}
        />
      )}
      <Environment resolution={64} environmentIntensity={nightMode ? 0.35 : 0.55}>
        <Lightformer
          form="rect"
          intensity={nightMode ? 0.75 : 1.8}
          color={nightMode ? '#5278b5' : '#fff4e0'}
          position={nightMode ? [-80, 60, -80] : [80, 60, -60]}
          scale={[120, 40, 1]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={nightMode ? 0.45 : 1.1}
          color={nightMode ? '#1e3a6d' : '#cce5ff'}
          position={[0, 80, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[200, 200, 1]}
        />
      </Environment>

      {/* Golden coastal daylight OR crisp silver-blue moonlight + shadows */}
      <hemisphereLight args={[nightMode ? '#1d3b6b' : '#e6f3ff', nightMode ? '#0d1526' : '#7b786a', nightMode ? 0.68 : 1.0]} />
      <directionalLight
        position={nightMode ? [-95, 72, -105] : [140, 82, -85]}
        intensity={nightMode ? 1.15 : 2.8}
        color={nightMode ? '#8eb8f0' : '#fff0d4'}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-125}
        shadow-camera-right={115}
        shadow-camera-top={165}
        shadow-camera-bottom={-165}
        shadow-camera-near={20}
        shadow-camera-far={620}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
      />

      <PerformanceMonitor
        onDecline={() => {
          setDpr([1, 1.1]);
        }}
        onIncline={() => {
          setDpr([1, 1.5]);
        }}
      />

      <PerfAndSimDriver />
      <CameraRig />

      {/* Coastal Seabirds, Clouds & Starfield */}
      <AtmosphereAndWildlife3D nightMode={nightMode} />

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
      {layers.roads && <Step2InfraBuildings onSelectSection={handleSelectSection} />}

      {/* Step 3 Operational Ships, 9 JNPT STS Cranes, ITV Fleet & 16-Wagon Freight Train */}
      {layers.docks && <Step3Ships onSelectShip={handleSelectVessel} />}
      {layers.cranes && <Step3StsCranes onSelectCrane={handleSelectCrane} />}
      {layers.vehicles && <Step3FleetAndSplines />}
      {layers.rail && (
        <Step3FreightTrain onSelectRail={(trainId) => setSelectedEntity({ kind: 'rail', id: trainId || 'TRAIN-01' })} />
      )}

      {nightMode && <NightLighting3D />}
      <LandUseZones3D onSelectZone={handleSelectZone} />
      <PortCallouts3D />
      <SelectedContainerHighlighter />

      {/* Lightweight Contact Shadows (N8AO halfRes), Selective Bloom & ACES Filmic */}
      <EffectComposer multisampling={0} enableNormalPass={false}>
        <N8AO
          halfRes
          aoSamples={3}
          denoiseSamples={2}
          aoRadius={2.0}
          distanceFalloff={1.2}
          intensity={nightMode ? 1.35 : 1.85}
          quality="performance"
        />
        <Bloom mipmapBlur levels={3} luminanceThreshold={nightMode ? 1.05 : 1.35} intensity={nightMode ? 0.65 : 0.35} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      </EffectComposer>
    </Canvas>
  );
}
