import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useShallow } from 'zustand/react/shallow';
import { usePortStore } from '../../../store/usePortStore';
import { buildMergedGeometry } from '../../../utils/geoHelpers';
import {
  getContainerTextureSet,
  getLocoNumberplateTexture,
  type ContainerBrand,
} from '../../../utils/pbrTextures';
import { SmartGLBModel, usePublicAssetAvailable } from '../SmartGLBModel';
import { SHARED_RAIL_WAYPOINTS } from '../base/JnpaBaseMap';
import {
  liveTrackSignals,
  liveTrainLocos,
  TRAIN_LOCO_GAP_U,
  TRAIN_RESTING_U,
  TRAIN_WAGON_STEP_U,
} from './step3Sync';

const RAIL_WAYPOINTS: THREE.Vector3[] = SHARED_RAIL_WAYPOINTS.map(
  ([x, z]) => new THREE.Vector3(x, 0.70, z)
);

const WAGON_BRAND_COLORS: Record<ContainerBrand, string> = {
  maersk: '#dbeafe',
  cmacgm: '#1d4ed8',
  msc: '#1e293b',
  tex: '#b91c1c',
  hapag: '#ea580c',
  one: '#be185d',
  evergreen: '#15803d',
  reefer: '#f8fafc',
  orange: '#f59e0b',
  olive: '#4d7c0f',
  slate: '#475569',
  cream: '#fef3c7',
};

const UP = new THREE.Vector3(0, 1, 0);
const _pos = new THREE.Vector3();
const _tan = new THREE.Vector3();
const _right = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _boxCol = new THREE.Color();

function sampleCurveAtOffset(
  curve: THREE.CatmullRomCurve3,
  uRaw: number,
  trackOffset: number,
  outPos: THREE.Vector3,
  outTan: THREE.Vector3
) {
  if (uRaw <= 0.998 && uRaw >= 0.002) {
    curve.getPointAt(uRaw, outPos);
    curve.getTangentAt(uRaw, outTan).normalize();
  } else if (uRaw > 0.998) {
    curve.getPointAt(0.998, outPos);
    curve.getTangentAt(0.998, outTan).normalize();
    const extraDist = (uRaw - 0.998) * 1400;
    outPos.addScaledVector(outTan, extraDist);
  } else {
    curve.getPointAt(0.002, outPos);
    curve.getTangentAt(0.002, outTan).normalize();
    const extraDist = (uRaw - 0.002) * 1400;
    outPos.addScaledVector(outTan, extraDist);
  }
  _right.crossVectors(UP, outTan).normalize();
  if (_right.x < 0) _right.negate();
  outPos.x += _right.x * trackOffset;
  outPos.z += _right.z * trackOffset;
}

// Streamlined Dual-Cab Electric/Diesel Locomotive + Articulated Flatcars
function getSharedLocoGeos() {
  const hull = new THREE.BoxGeometry(0.90, 0.78, 2.75);
  const cabSlopeFront = new THREE.BoxGeometry(0.86, 0.68, 0.58);
  const cabSlopeRear = new THREE.BoxGeometry(0.86, 0.68, 0.58);
  const noseLow = new THREE.BoxGeometry(0.86, 0.24, 0.34);
  const roofDeck = new THREE.BoxGeometry(0.78, 0.14, 2.55);
  const bodyGeo = buildMergedGeometry([
    { geo: hull, pos: [0, 0.64, 0] },
    { geo: cabSlopeFront, pos: [0, 0.62, 1.54], rot: [-0.26, 0, 0] },
    { geo: cabSlopeRear, pos: [0, 0.62, -1.54], rot: [0.26, 0, 0] },
    { geo: noseLow, pos: [0, 0.38, 1.72] },
    { geo: noseLow, pos: [0, 0.38, -1.72] },
    { geo: roofDeck, pos: [0, 1.08, 0] },
  ]);
  hull.dispose();
  cabSlopeFront.dispose();
  cabSlopeRear.dispose();
  noseLow.dispose();
  roofDeck.dispose();

  const stripe = new THREE.BoxGeometry(0.93, 0.16, 3.25);
  const windshield = new THREE.BoxGeometry(0.74, 0.28, 0.08);
  const cabMask = new THREE.BoxGeometry(0.82, 0.46, 0.08);
  const bogie = new THREE.BoxGeometry(0.80, 0.26, 3.35);
  const cowcatcher = new THREE.BoxGeometry(0.78, 0.18, 0.16);
  const resistorGrid = new THREE.BoxGeometry(0.62, 0.14, 1.25);
  const pantoBase = new THREE.BoxGeometry(0.46, 0.10, 0.42);
  const pantoArmA = new THREE.BoxGeometry(0.05, 0.55, 0.38);
  const pantoShoe = new THREE.BoxGeometry(0.66, 0.05, 0.14);

  const trimGeo = buildMergedGeometry([
    { geo: bogie, pos: [0, 0.15, 0] },
    { geo: cowcatcher, pos: [0, 0.12, 1.84] },
    { geo: cowcatcher, pos: [0, 0.12, -1.84] },
    { geo: cabMask, pos: [0, 0.64, 1.72], rot: [-0.26, 0, 0] },
    { geo: cabMask, pos: [0, 0.64, -1.72], rot: [0.26, 0, 0] },
    { geo: windshield, pos: [0, 0.74, 1.76], rot: [-0.26, 0, 0] },
    { geo: windshield, pos: [0, 0.74, -1.76], rot: [0.26, 0, 0] },
    { geo: resistorGrid, pos: [0, 1.20, 0] },
    { geo: pantoBase, pos: [0, 1.19, 0.90] },
    { geo: pantoArmA, pos: [-0.16, 1.44, 0.90], rot: [0.35, 0, 0] },
    { geo: pantoArmA, pos: [0.16, 1.44, 0.90], rot: [0.35, 0, 0] },
    { geo: pantoShoe, pos: [0, 1.70, 0.96] },
    { geo: pantoBase, pos: [0, 1.19, -0.90] },
    { geo: pantoArmA, pos: [-0.16, 1.44, -0.90], rot: [-0.35, 0, 0] },
    { geo: pantoArmA, pos: [0.16, 1.44, -0.90], rot: [-0.35, 0, 0] },
    { geo: pantoShoe, pos: [0, 1.70, -0.96] },
  ]);
  const skyStripeGeo = buildMergedGeometry([{ geo: stripe, pos: [0, 0.56, 0] }]);
  stripe.dispose();
  windshield.dispose();
  cabMask.dispose();
  bogie.dispose();
  cowcatcher.dispose();
  resistorGrid.dispose();
  pantoBase.dispose();
  pantoArmA.dispose();
  pantoShoe.dispose();

  // Articulated 40ft Container Flatcar with bogies & couplers
  const deck = new THREE.BoxGeometry(0.74, 0.14, 1.78);
  const carBogie = new THREE.BoxGeometry(0.66, 0.14, 0.42);
  const coupler = new THREE.BoxGeometry(0.18, 0.10, 2.02);
  const flatcarGeo = buildMergedGeometry([
    { geo: deck, pos: [0, 0.16, 0] },
    { geo: carBogie, pos: [0, 0.06, 0.62] },
    { geo: carBogie, pos: [0, 0.06, -0.62] },
    { geo: coupler, pos: [0, 0.14, 0] },
  ]);
  deck.dispose();
  carBogie.dispose();
  coupler.dispose();

  return { bodyGeo, trimGeo, skyStripeGeo, flatcarGeo };
}

interface TrainMotionState {
  phase: 'IDLE' | 'DEPARTING' | 'WAIT_GAP' | 'ARRIVING';
  u: number;
  speedU: number;
  waitTimer: number;
  lastNonce: number;
}

export function Step3FreightTrain({
  onSelectRail,
}: {
  onSelectRail: (trainId?: string) => void;
}) {
  const railCurve = useMemo(
    () => new THREE.CatmullRomCurve3(RAIL_WAYPOINTS, false, 'centripetal', 0.35),
    []
  );
  const locoGeos = useMemo(() => getSharedLocoGeos(), []);
  const pbrWagonBase = useMemo(() => getContainerTextureSet('reefer'), []);
  const hasLocoGlb = usePublicAssetAvailable('/assets/models/locomotive.glb');

  const dispatchNonces = usePortStore(
    useShallow((s) => s.trains.map((t) => t.dispatchNonce))
  );
  const trainsMeta = useMemo(
    () =>
      usePortStore.getState().trains.map((t) => ({
        id: t.id,
        trackNumber: t.trackNumber,
        trackOffset: t.trackOffset,
        locoNumber: t.locoNumber,
        locoColor: t.locoColor,
        locoStripeColor: t.locoStripeColor,
        dispatchNonce: t.dispatchNonce,
      })),
    [dispatchNonces]
  );
  const nightMode = usePortStore((s) => s.nightMode);
  const selectedEntity = usePortStore((s) => s.selectedEntity);

  const cabPlateTextures = useMemo(
    () =>
      trainsMeta.map((tr) =>
        getLocoNumberplateTexture(tr.locoNumber, tr.id, tr.locoStripeColor)
      ),
    [trainsMeta]
  );

  const locoGroupRefs = useRef<(THREE.Group | null)[]>([]);
  const headlightRefs = useRef<(THREE.Mesh | null)[]>([]);
  const beamRefs = useRef<(THREE.Mesh | null)[]>([]);
  const flatcarRef = useRef<THREE.InstancedMesh>(null);
  const wagonCargoRef = useRef<THREE.InstancedMesh>(null);

  const motionRef = useRef<TrainMotionState[]>(
    trainsMeta.map((tr) => ({
      phase: 'IDLE',
      u: TRAIN_RESTING_U,
      speedU: 0,
      waitTimer: 0,
      lastNonce: tr.dispatchNonce,
    }))
  );

  const wagonPoseCacheRef = useRef<{ x: number; y: number; z: number; rotY: number; trainIdx: number; wagonIdx: number }[]>(
    Array.from({ length: 64 }, (_, idx) => ({
      x: 66,
      y: 1.14,
      z: 18,
      rotY: 0,
      trainIdx: Math.floor(idx / 16),
      wagonIdx: idx % 16,
    }))
  );

  useEffect(() => {
    const motions = motionRef.current;
    for (let i = 0; i < trainsMeta.length; i++) {
      const tr = trainsMeta[i];
      if (tr.dispatchNonce !== motions[i].lastNonce) {
        motions[i].lastNonce = tr.dispatchNonce;
        motions[i].phase = 'DEPARTING';
        motions[i].u = TRAIN_RESTING_U;
        motions[i].speedU = 0.004;
        motions[i].waitTimer = 0;
        liveTrackSignals[i] = true;
      }
    }
  }, [trainsMeta]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const store = usePortStore.getState();
    const trains = store.trains;
    const motions = motionRef.current;

    for (let tIdx = 0; tIdx < trains.length; tIdx++) {
      const tr = trains[tIdx];
      const st = motions[tIdx];

      if (st.phase === 'DEPARTING') {
        // Accelerate loaded rake smoothly down curved DFC mainline past distant horizon
        st.speedU = THREE.MathUtils.damp(st.speedU, 0.036, 0.9, dt);
        st.u += dt * st.speedU;
        liveTrackSignals[tIdx] = true;
        if (st.u >= 1.03) {
          st.phase = 'WAIT_GAP';
          st.waitTimer = 0;
        }
      } else if (st.phase === 'WAIT_GAP') {
        // 2.5s clear siding interval before fresh empty rake enters from opposite horizon
        st.waitTimer += dt;
        liveTrackSignals[tIdx] = false;
        if (st.waitTimer >= 2.5) {
          store.startIncomingEmptyTrain(tr.id);
          st.phase = 'ARRIVING';
          st.u = 0.04;
          st.speedU = 0.036;
        }
      } else if (st.phase === 'ARRIVING') {
        // Decelerate smoothly into ICD siding and halt at yellow stop board
        const dist = TRAIN_RESTING_U - st.u;
        const desiredSpeed = Math.max(0.007, Math.min(0.042, dist * 0.42));
        st.speedU = THREE.MathUtils.damp(st.speedU, desiredSpeed, 2.0, dt);
        st.u += dt * st.speedU;
        liveTrackSignals[tIdx] = false;
        if (st.u >= TRAIN_RESTING_U) {
          st.u = TRAIN_RESTING_U;
          st.speedU = 0;
          st.phase = 'IDLE';
          store.completeTrainArrival(tr.id);
        }
      } else {
        st.u = TRAIN_RESTING_U;
        liveTrackSignals[tIdx] = false;
      }

      const showHeadlights =
        nightMode || st.phase === 'DEPARTING' || st.phase === 'ARRIVING';
      const hl = headlightRefs.current[tIdx];
      if (hl) hl.visible = showHeadlights;
      const bm = beamRefs.current[tIdx];
      if (bm) bm.visible = nightMode || st.phase === 'DEPARTING';

      const hiddenOffscreen = st.phase === 'WAIT_GAP';

      // Position Locomotive + record live pose for Train Callouts & Focus Camera
      sampleCurveAtOffset(railCurve, st.u, tr.trackOffset, _pos, _tan);
      const locoRotY = Math.atan2(_tan.x, _tan.z);
      const locoGrp = locoGroupRefs.current[tIdx];
      if (locoGrp) {
        locoGrp.visible = !hiddenOffscreen;
        locoGrp.position.set(_pos.x, _pos.y, _pos.z);
        locoGrp.rotation.set(0, locoRotY, 0);
      }

      if (!hiddenOffscreen) {
        liveTrainLocos.set(tr.id, {
          x: _pos.x,
          y: _pos.y + 1.85,
          z: _pos.z,
          rotY: locoRotY,
        });
      }

      // Position all 16 flatcars + individually deployed containers
      for (let w = 0; w < 16; w++) {
        const instanceIdx = tIdx * 16 + w;
        if (hiddenOffscreen) {
          _dummy.position.set(0, -60, 0);
          _dummy.scale.setScalar(0);
          _dummy.updateMatrix();
          flatcarRef.current?.setMatrixAt(instanceIdx, _dummy.matrix);
          wagonCargoRef.current?.setMatrixAt(instanceIdx, _dummy.matrix);
          continue;
        }

        const wu = st.u - TRAIN_LOCO_GAP_U - (w + 1) * TRAIN_WAGON_STEP_U;
        sampleCurveAtOffset(railCurve, wu, tr.trackOffset, _pos, _tan);
        const wRotY = Math.atan2(_tan.x, _tan.z);

        _dummy.position.set(_pos.x, _pos.y, _pos.z);
        _dummy.rotation.set(0, wRotY, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        flatcarRef.current?.setMatrixAt(instanceIdx, _dummy.matrix);

        const slotContainer = tr.wagons[w]?.container ?? null;
        wagonPoseCacheRef.current[instanceIdx] = {
          x: _pos.x,
          y: _pos.y + 0.44,
          z: _pos.z,
          rotY: wRotY,
          trainIdx: tIdx,
          wagonIdx: w,
        };

        if (slotContainer) {
          _dummy.position.set(_pos.x, _pos.y + 0.44, _pos.z);
          _dummy.rotation.set(0, wRotY, 0);
          _dummy.scale.setScalar(1);
          _boxCol.set(WAGON_BRAND_COLORS[slotContainer.brand] || '#f8fafc');
          wagonCargoRef.current?.setColorAt(instanceIdx, _boxCol);
        } else {
          _dummy.position.set(_pos.x, -40, _pos.z);
          _dummy.scale.setScalar(0);
        }
        _dummy.updateMatrix();
        wagonCargoRef.current?.setMatrixAt(instanceIdx, _dummy.matrix);
      }
    }

    if (flatcarRef.current) {
      flatcarRef.current.instanceMatrix.needsUpdate = true;
      if (!flatcarRef.current.boundingSphere || flatcarRef.current.boundingSphere.radius < 1500) {
        flatcarRef.current.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2500);
      }
    }
    if (wagonCargoRef.current) {
      wagonCargoRef.current.instanceMatrix.needsUpdate = true;
      if (wagonCargoRef.current.instanceColor) wagonCargoRef.current.instanceColor.needsUpdate = true;
      if (!wagonCargoRef.current.boundingSphere || wagonCargoRef.current.boundingSphere.radius < 1500) {
        wagonCargoRef.current.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2500);
      }
    }
  });

  return (
    <group name="Step3-MultiTrack-ICD-Trains">
      {trainsMeta.map((tr, idx) => {
        const isSelected = selectedEntity?.kind === 'rail' && selectedEntity.id === tr.id;
        const plateTex = cabPlateTextures[idx];
        const proceduralLoco = (
          <group>
            <mesh geometry={locoGeos.bodyGeo} castShadow>
              <meshStandardMaterial color={tr.locoColor} roughness={0.34} metalness={0.44} />
            </mesh>
            <mesh geometry={locoGeos.skyStripeGeo}>
              <meshStandardMaterial color={tr.locoStripeColor} roughness={0.36} metalness={0.32} />
            </mesh>
            <mesh geometry={locoGeos.trimGeo}>
              <meshStandardMaterial color="#1E293B" roughness={0.52} metalness={0.48} />
            </mesh>
            {/* Cab Side Numberplates (Right & Left Faces) */}
            <mesh position={[0.47, 0.72, 0]} rotation={[0, Math.PI / 2, 0]}>
              <planeGeometry args={[1.28, 0.42]} />
              <meshBasicMaterial map={plateTex} />
            </mesh>
            <mesh position={[-0.47, 0.72, 0]} rotation={[0, -Math.PI / 2, 0]}>
              <planeGeometry args={[1.28, 0.42]} />
              <meshBasicMaterial map={plateTex} />
            </mesh>
            {/* Active Selection Ring */}
            {isSelected && (
              <mesh position={[0, 1.45, 0]}>
                <boxGeometry args={[1.05, 0.12, 3.65]} />
                <meshBasicMaterial color="#22d3ee" transparent opacity={0.8} toneMapped={false} />
              </mesh>
            )}
            <mesh
              ref={(el) => {
                headlightRefs.current[idx] = el;
              }}
              position={[0, 0.42, 1.88]}
              visible={false}
            >
              <boxGeometry args={[0.56, 0.12, 0.08]} />
              <meshStandardMaterial
                color="#FEF08A"
                emissive="#FEF08A"
                emissiveIntensity={2.8}
                toneMapped={false}
              />
            </mesh>
            <mesh
              ref={(el) => {
                beamRefs.current[idx] = el;
              }}
              position={[0, 0.42, 4.4]}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
            >
              <coneGeometry args={[1.15, 5.2, 12, 1, true]} />
              <meshBasicMaterial
                color="#fef08a"
                transparent
                opacity={0.28}
                side={THREE.DoubleSide}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
          </group>
        );

        return (
          <group
            key={tr.id}
            ref={(el) => {
              locoGroupRefs.current[idx] = el;
            }}
            onClick={(e) => {
              e.stopPropagation();
              onSelectRail(tr.id);
            }}
          >
            {hasLocoGlb ? (
              <SmartGLBModel
                fileName="locomotive.glb"
                targetSize={[0.92, 1.25, 3.3]}
                fallback={proceduralLoco}
              />
            ) : (
              proceduralLoco
            )}
          </group>
        );
      })}

      {/* 64 Articulated Container Flatcars across 4 Parallel Tracks */}
      <instancedMesh
        ref={flatcarRef}
        geometry={locoGeos.flatcarGeo}
        args={[undefined, undefined, 64]}
        castShadow
        frustumCulled={false}
        onClick={(e) => {
          if (e.instanceId === undefined) return;
          e.stopPropagation();
          const tr = trainsMeta[Math.floor(e.instanceId / 16)];
          if (tr) onSelectRail(tr.id);
        }}
      >
        <meshStandardMaterial color="#334155" roughness={0.62} metalness={0.45} />
      </instancedMesh>

      {/* 64 Clickable Individual Wagon Container Slots */}
      <instancedMesh
        ref={wagonCargoRef}
        args={[undefined, undefined, 64]}
        castShadow
        receiveShadow
        frustumCulled={false}
        onClick={(e) => {
          if (e.instanceId === undefined) return;
          e.stopPropagation();
          const info = wagonPoseCacheRef.current[e.instanceId];
          if (!info) return;
          const store = usePortStore.getState();
          const tr = store.trains[info.trainIdx];
          const manifest = tr?.wagons[info.wagonIdx]?.container;
          if (!manifest) return;
          store.selectContainer({
            ...manifest,
            worldPos: [info.x, info.y, info.z],
            rotY: info.rotY,
          });
        }}
      >
        <boxGeometry args={[0.58, 0.42, 1.54]} />
        <meshStandardMaterial
          map={pbrWagonBase.map}
          bumpMap={pbrWagonBase.bumpMap}
          bumpScale={0.14}
          roughnessMap={pbrWagonBase.roughnessMap}
          roughness={0.62}
          metalness={0.26}
        />
      </instancedMesh>
    </group>
  );
}
