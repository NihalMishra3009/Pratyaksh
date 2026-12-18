import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore } from '../../../store/usePortStore';
import { buildMergedGeometry } from '../../../utils/geoHelpers';
import {
  getContainerTextureSet,
  getLocoNumberplateTexture,
} from '../../../utils/pbrTextures';
type PbrBrand = ReturnType<typeof shippingLineToPbrBrand>;
import { SmartGLBModel, usePublicAssetAvailable } from '../SmartGLBModel';
import { SHARED_RAIL_WAYPOINTS } from '../base/JnpaBaseMap';
import {
  liveTrackSignals,
  liveTrainLocos,
  TRAIN_LOCO_GAP_U,
  TRAIN_RESTING_U,
  TRAIN_WAGON_STEP_U,
} from './step3Sync';
import {
  clearTrainContainersOnDeparture,
  containerMap,
  ensureLedgerInitialized,
  getTrainContainers,
  getTrainLoadedCount,
  isLedgerInitialized,
  ledgerCategoryToStoreCategory,
  resetTrainManifestForArrival,
  shippingLineToPbrBrand,
  SHIPPING_LINE_LABEL,
  type ContainerEntity,
  type TrainId,
} from '../../../simulation/containerLedger';
import { activeRmgHoistOnTrain, liveTrainHandshake } from '../../../simulation/handshakeState';
import { WEATHER_PRESETS } from '../../../simulation/weatherConfig';
import { attachCorridorXRayShader } from '../../../utils/xrayShader';

const RAIL_WAYPOINTS: THREE.Vector3[] = SHARED_RAIL_WAYPOINTS.map(
  ([x, z]) => new THREE.Vector3(x, 0.70, z)
);

const UP = new THREE.Vector3(0, 1, 0);
const _pos = new THREE.Vector3();
const _tan = new THREE.Vector3();
const _right = new THREE.Vector3();
const _dummy = new THREE.Object3D();

function sampleCurveAtOffset(
  curve: THREE.CatmullRomCurve3,
  curveLength: number,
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
    const extraDist = (uRaw - 0.998) * curveLength;
    outPos.addScaledVector(outTan, extraDist);
  } else {
    curve.getPointAt(0.002, outPos);
    curve.getTangentAt(0.002, outTan).normalize();
    const extraDist = (uRaw - 0.002) * curveLength;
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
  const bogie = new THREE.BoxGeometry(0.80, 0.22, 1.25);
  const wheelCylinder = new THREE.CylinderGeometry(0.11, 0.11, 0.86, 10);
  const cowcatcher = new THREE.BoxGeometry(0.78, 0.18, 0.16);
  const resistorGrid = new THREE.BoxGeometry(0.62, 0.14, 1.25);
  const coolingFan = new THREE.CylinderGeometry(0.24, 0.24, 0.08, 12);
  const grabRail = new THREE.CylinderGeometry(0.018, 0.018, 0.56, 6);
  const pantoBase = new THREE.BoxGeometry(0.46, 0.10, 0.42);
  const pantoArmA = new THREE.BoxGeometry(0.05, 0.55, 0.38);
  const pantoShoe = new THREE.BoxGeometry(0.66, 0.05, 0.14);

  const trimGeo = buildMergedGeometry([
    { geo: bogie, pos: [0, 0.16, 0.96] },
    { geo: bogie, pos: [0, 0.16, -0.96] },
    { geo: wheelCylinder, pos: [0, 0.11, 1.38], rot: [0, 0, Math.PI / 2] },
    { geo: wheelCylinder, pos: [0, 0.11, 0.96], rot: [0, 0, Math.PI / 2] },
    { geo: wheelCylinder, pos: [0, 0.11, 0.54], rot: [0, 0, Math.PI / 2] },
    { geo: wheelCylinder, pos: [0, 0.11, -0.54], rot: [0, 0, Math.PI / 2] },
    { geo: wheelCylinder, pos: [0, 0.11, -0.96], rot: [0, 0, Math.PI / 2] },
    { geo: wheelCylinder, pos: [0, 0.11, -1.38], rot: [0, 0, Math.PI / 2] },
    { geo: cowcatcher, pos: [0, 0.12, 1.84] },
    { geo: cowcatcher, pos: [0, 0.12, -1.84] },
    { geo: cabMask, pos: [0, 0.64, 1.72], rot: [-0.26, 0, 0] },
    { geo: cabMask, pos: [0, 0.64, -1.72], rot: [0.26, 0, 0] },
    { geo: windshield, pos: [0, 0.74, 1.76], rot: [-0.26, 0, 0] },
    { geo: windshield, pos: [0, 0.74, -1.76], rot: [0.26, 0, 0] },
    { geo: grabRail, pos: [-0.46, 0.54, 1.36] },
    { geo: grabRail, pos: [0.46, 0.54, 1.36] },
    { geo: grabRail, pos: [-0.46, 0.54, -1.36] },
    { geo: grabRail, pos: [0.46, 0.54, -1.36] },
    { geo: resistorGrid, pos: [0, 1.20, 0] },
    { geo: coolingFan, pos: [0, 1.26, 0.36] },
    { geo: coolingFan, pos: [0, 1.26, -0.36] },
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
  wheelCylinder.dispose();
  cowcatcher.dispose();
  resistorGrid.dispose();
  coolingFan.dispose();
  grabRail.dispose();
  pantoBase.dispose();
  pantoArmA.dispose();
  pantoShoe.dispose();

  // Articulated 40ft Container Flatcar with steel bolsters, bogies, wheels & couplers
  const deck = new THREE.BoxGeometry(0.74, 0.12, 1.78);
  const bolster = new THREE.BoxGeometry(0.76, 0.08, 0.12);
  const carBogie = new THREE.BoxGeometry(0.68, 0.14, 0.42);
  const wagonWheel = new THREE.CylinderGeometry(0.085, 0.085, 0.76, 8);
  const coupler = new THREE.BoxGeometry(0.18, 0.10, 2.02);
  const flatcarGeo = buildMergedGeometry([
    { geo: deck, pos: [0, 0.16, 0] },
    { geo: bolster, pos: [0, 0.22, 0.80] },
    { geo: bolster, pos: [0, 0.22, -0.80] },
    { geo: carBogie, pos: [0, 0.08, 0.62] },
    { geo: carBogie, pos: [0, 0.08, -0.62] },
    { geo: wagonWheel, pos: [0, 0.07, 0.74], rot: [0, 0, Math.PI / 2] },
    { geo: wagonWheel, pos: [0, 0.07, 0.50], rot: [0, 0, Math.PI / 2] },
    { geo: wagonWheel, pos: [0, 0.07, -0.50], rot: [0, 0, Math.PI / 2] },
    { geo: wagonWheel, pos: [0, 0.07, -0.74], rot: [0, 0, Math.PI / 2] },
    { geo: coupler, pos: [0, 0.14, 0] },
  ]);
  deck.dispose();
  bolster.dispose();
  carBogie.dispose();
  wagonWheel.dispose();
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

const WAGON_BRANDS: PbrBrand[] = [
  'maersk',
  'msc',
  'cmacgm',
  'one',
  'hapag',
  'evergreen',
  'tex',
  'reefer',
];
const BRAND_TO_IDX: Partial<Record<PbrBrand, number>> = {
  maersk: 0,
  msc: 1,
  cmacgm: 2,
  one: 3,
  hapag: 4,
  evergreen: 5,
  tex: 6,
  reefer: 7,
};

export function Step3FreightTrain({
  onSelectRail,
}: {
  onSelectRail: (trainId?: string) => void;
}) {
  const railCurve = useMemo(
    () => new THREE.CatmullRomCurve3(RAIL_WAYPOINTS, false, 'centripetal', 0.35),
    []
  );
  const railCurveLength = useMemo(() => railCurve.getLength(), [railCurve]);
  const locoGeos = useMemo(() => getSharedLocoGeos(), []);
  const wagonBrandPbrs = useMemo(() => WAGON_BRANDS.map((b) => getContainerTextureSet(b)), []);
  const hasLocoGlb = usePublicAssetAvailable('/assets/models/locomotive.glb');

  const trainsMeta = useMemo(
    () =>
      usePortStore.getState().trains.map((t) => ({
        id: t.id,
        trackNumber: t.trackNumber,
        trackOffset: t.trackOffset,
        locoNumber: t.locoNumber,
        locoColor: t.locoColor,
        locoStripeColor: t.locoStripeColor,
      })),
    []
  );
  const nightMode = usePortStore((s) => s.nightMode);
  const weatherMode = usePortStore((s) => s.weatherMode);
  const lowVisLights = nightMode || WEATHER_PRESETS[weatherMode].lowVisibilityLights;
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
  const eotLampRef = useRef<THREE.InstancedMesh>(null);
  const wagonBrandRefs = useRef<(THREE.InstancedMesh | null)[]>(new Array(8).fill(null));
  const wagonBrandMapRef = useRef<number[][]>(Array.from({ length: 8 }, () => new Array(80).fill(-1)));
  const wagonBrandCountsRef = useRef<number[]>(new Array(8).fill(0));

  const motionRef = useRef<TrainMotionState[]>(
    trainsMeta.map(() => ({
      phase: 'IDLE',
      u: TRAIN_RESTING_U,
      speedU: 0,
      waitTimer: 0,
      lastNonce: 0,
    }))
  );
  const bootSeededRef = useRef(false);
  const simTimeRef = useRef(0);

  const wagonPoseCacheRef = useRef<
    { x: number; y: number; z: number; rotY: number; trainIdx: number; wagonIdx: number; entity: ContainerEntity | null }[]
  >(
    Array.from({ length: 80 }, (_, idx) => ({
      x: 66,
      y: 1.14,
      z: 18,
      rotY: 0,
      trainIdx: Math.floor(idx / 16),
      wagonIdx: idx % 16,
      entity: null,
    }))
  );

  // Reusable 5x16 fixed slot table across Tracks 01-05 (zero heap allocations inside useFrame)
  const trainWagonSlotsRef = useRef<(ContainerEntity | null)[][]>([
    new Array(16).fill(null),
    new Array(16).fill(null),
    new Array(16).fill(null),
    new Array(16).fill(null),
    new Array(16).fill(null),
  ]);

  useFrame((_, rawDelta) => {
    ensureLedgerInitialized();
    if (!bootSeededRef.current && isLedgerInitialized()) {
      bootSeededRef.current = true;
      for (const hs of liveTrainHandshake.values()) {
        hs.isSeeded = true;
      }
    }

    const store = usePortStore.getState();
    const dt = store.simPaused ? 0 : Math.min(rawDelta, 0.05) * store.simSpeed;
    simTimeRef.current += dt;
    const tClock = simTimeRef.current;
    const trains = store.trains;
    const motions = motionRef.current;
    const slotsMatrix = trainWagonSlotsRef.current;
    const bCounts = wagonBrandCountsRef.current;
    const bMaps = wagonBrandMapRef.current;
    for (let b = 0; b < 8; b++) bCounts[b] = 0;

    for (let tIdx = 0; tIdx < 5; tIdx++) {
      for (let w = 0; w < 16; w++) slotsMatrix[tIdx][w] = null;
    }
    for (const c of containerMap.values()) {
      if (c.state === 'ON_TRAIN' && c.location.trainId && c.location.wagonIndex !== undefined) {
        const tIdx =
          c.location.trainId === 'TRAIN-01'
            ? 0
            : c.location.trainId === 'TRAIN-02'
              ? 1
              : c.location.trainId === 'TRAIN-03'
                ? 2
                : c.location.trainId === 'TRAIN-04'
                  ? 3
                  : 4;
        const w = c.location.wagonIndex;
        if (w >= 0 && w < 16) slotsMatrix[tIdx][w] = c;
      }
    }

    for (let tIdx = 0; tIdx < trains.length; tIdx++) {
      const tr = trains[tIdx];
      const trainId = tr.id as TrainId;
      const st = motions[tIdx];
      const hs = liveTrainHandshake.get(trainId);

      if (st.phase === 'IDLE') {
        // Strictly pinned at stop marker with zero velocity while loading
        st.u = TRAIN_RESTING_U;
        st.speedU = 0;
        liveTrackSignals[tIdx] = false;
        if (hs) {
          hs.status = 'PARKED_READY';
          hs.u = TRAIN_RESTING_U;
          hs.speedU = 0;
          hs.signalGreen = false;
        }

        const ledgerLoaded = getTrainLoadedCount(trainId);
        const rmgHoistActive = activeRmgHoistOnTrain.has(trainId);
        const manualRequested = Boolean(hs?.manualDispatchRequested);
        const fullAutoReady = Boolean(hs?.isSeeded) && ledgerLoaded === 16 && !rmgHoistActive;

        if (manualRequested) {
          if (hs) {
            hs.manualDispatchRequested = false;
            hs.status = 'DEPARTING';
            hs.signalGreen = true;
          }
          st.phase = 'DEPARTING';
          st.speedU = 0.012;
          st.waitTimer = 0;
          liveTrackSignals[tIdx] = true;
        } else if (fullAutoReady) {
          st.phase = 'DEPARTING';
          st.speedU = 0.014;
          st.waitTimer = 0;
          liveTrackSignals[tIdx] = true;
          if (hs) {
            hs.status = 'DEPARTING';
            hs.signalGreen = true;
          }
          if (tr.status !== 'DEPARTING') {
            store.dispatchTrain(tr.id, false);
          }
        }
      } else if (st.phase === 'DEPARTING') {
        // Accelerate loaded rake smoothly along curved DFC mainline past u >= 1.06 horizon
        st.speedU = THREE.MathUtils.damp(st.speedU, 0.058, 1.35, dt);
        st.u += dt * st.speedU;
        liveTrackSignals[tIdx] = true;
        if (hs) {
          hs.status = 'DEPARTING';
          hs.u = st.u;
          hs.speedU = st.speedU;
          hs.signalGreen = true;
          hs.manualDispatchRequested = false;
        }
        if (st.u >= 1.06) {
          clearTrainContainersOnDeparture(trainId);
          resetTrainManifestForArrival(trainId);
          getTrainContainers(trainId);
          st.phase = 'WAIT_GAP';
          st.waitTimer = 0;
          st.speedU = 0;
          liveTrackSignals[tIdx] = false;
          if (hs) {
            hs.rakeNumber += 1;
            hs.isSeeded = false;
            hs.status = 'ABSENT';
            hs.u = 0.04;
            hs.speedU = 0;
            hs.signalGreen = false;
          }
          store.markTrainTrackClear(tr.id);
        }
      } else if (st.phase === 'WAIT_GAP') {
        // 3.0s empty siding clearance before fresh empty 0/16 rake arrives from horizon
        st.waitTimer += dt;
        st.speedU = 0;
        liveTrackSignals[tIdx] = false;
        if (hs) {
          hs.status = 'ABSENT';
          hs.waitTimer = st.waitTimer;
          hs.signalGreen = false;
        }
        if (st.waitTimer >= 3.0) {
          resetTrainManifestForArrival(trainId);
          st.phase = 'ARRIVING';
          st.u = 0.04;
          st.speedU = 0.048;
          if (hs) {
            hs.status = 'ARRIVING';
            hs.u = 0.04;
            hs.speedU = 0.048;
            hs.isSeeded = true;
            hs.signalGreen = false;
          }
          store.startIncomingEmptyTrain(tr.id);
        }
      } else if (st.phase === 'ARRIVING') {
        // Strictly monotonic clamped approach toward stopMarkerU (zero overshoot at 2x/4x speed)
        const dist = TRAIN_RESTING_U - st.u;
        const desiredSpeed = Math.max(0.014, Math.min(0.056, dist * 0.55));
        st.speedU = THREE.MathUtils.damp(st.speedU, desiredSpeed, 2.2, dt);
        const nextU = st.u + dt * st.speedU;
        liveTrackSignals[tIdx] = false;
        if (nextU >= TRAIN_RESTING_U) {
          st.u = TRAIN_RESTING_U;
          st.speedU = 0;
          st.phase = 'IDLE';
          if (hs) {
            hs.status = 'PARKED_READY';
            hs.u = TRAIN_RESTING_U;
            hs.speedU = 0;
            hs.signalGreen = false;
            hs.isSeeded = true;
          }
          store.completeTrainArrival(tr.id);
        } else {
          st.u = nextU;
          if (hs) {
            hs.status = 'ARRIVING';
            hs.u = st.u;
            hs.speedU = st.speedU;
            hs.signalGreen = false;
          }
        }
      }

      const hl = headlightRefs.current[tIdx];
      if (hl) hl.visible = lowVisLights && ! (st.phase === 'WAIT_GAP');
      const bm = beamRefs.current[tIdx];
      if (bm) bm.visible = lowVisLights && !(st.phase === 'WAIT_GAP');

      const hiddenOffscreen = st.phase === 'WAIT_GAP';

      // Position Locomotive + record live pose for Train Callouts & Focus Camera
      sampleCurveAtOffset(railCurve, railCurveLength, st.u, tr.trackOffset, _pos, _tan);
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
        if (hs) {
          hs.locoX = _pos.x;
          hs.locoY = _pos.y + 1.85;
          hs.locoZ = _pos.z;
          hs.locoRotY = locoRotY;
        }
      }

      // Position all 16 flatcars + individually deployed containers from containerLedger
      for (let w = 0; w < 16; w++) {
        const instanceIdx = tIdx * 16 + w;
        if (hiddenOffscreen) {
          _dummy.position.set(0, -60, 0);
          _dummy.scale.setScalar(0);
          _dummy.updateMatrix();
          flatcarRef.current?.setMatrixAt(instanceIdx, _dummy.matrix);
          wagonPoseCacheRef.current[instanceIdx].entity = null;
          continue;
        }

        const wu = st.u - TRAIN_LOCO_GAP_U - (w + 1) * TRAIN_WAGON_STEP_U;
        sampleCurveAtOffset(railCurve, railCurveLength, wu, tr.trackOffset, _pos, _tan);
        const wRotY = Math.atan2(_tan.x, _tan.z);

        _dummy.position.set(_pos.x, _pos.y, _pos.z);
        _dummy.rotation.set(0, wRotY, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        flatcarRef.current?.setMatrixAt(instanceIdx, _dummy.matrix);

        const ledgerBox = slotsMatrix[tIdx]?.[w] ?? null;
        wagonPoseCacheRef.current[instanceIdx] = {
          x: _pos.x,
          y: _pos.y + 0.44,
          z: _pos.z,
          rotY: wRotY,
          trainIdx: tIdx,
          wagonIdx: w,
          entity: ledgerBox,
        };

        // End-of-train blinking red telemetry marker on Wagon #16
        if (w === 15) {
          const blink = Math.sin(tClock * 5.2 + tIdx * 1.1) > 0;
          _dummy.position.set(_pos.x - Math.sin(wRotY) * 0.90, _pos.y + 0.30, _pos.z - Math.cos(wRotY) * 0.90);
          _dummy.rotation.set(0, wRotY, 0);
          _dummy.scale.setScalar(blink ? 1.0 : 0.45);
          _dummy.updateMatrix();
          eotLampRef.current?.setMatrixAt(tIdx, _dummy.matrix);
        }

        if (ledgerBox && ledgerBox.state === 'ON_TRAIN') {
          const brand = shippingLineToPbrBrand(ledgerBox.shippingLine);
          const bIdx = BRAND_TO_IDX[brand] ?? 0;
          const bSlot = bCounts[bIdx]++;
          bMaps[bIdx][bSlot] = instanceIdx;
          _dummy.position.set(_pos.x, _pos.y + 0.45, _pos.z);
          _dummy.rotation.set(0, wRotY, 0);
          _dummy.scale.setScalar(1);
          _dummy.updateMatrix();
          wagonBrandRefs.current[bIdx]?.setMatrixAt(bSlot, _dummy.matrix);
        }
      }
      if (hiddenOffscreen && eotLampRef.current) {
        _dummy.position.set(0, -60, 0);
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        eotLampRef.current.setMatrixAt(tIdx, _dummy.matrix);
      }
    }

    if (flatcarRef.current) {
      flatcarRef.current.instanceMatrix.needsUpdate = true;
      if (!flatcarRef.current.boundingSphere || flatcarRef.current.boundingSphere.radius < 1500) {
        flatcarRef.current.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2500);
      }
    }
    if (eotLampRef.current) {
      eotLampRef.current.instanceMatrix.needsUpdate = true;
    }
    for (let b = 0; b < 8; b++) {
      const m = wagonBrandRefs.current[b];
      if (!m) continue;
      m.count = bCounts[b];
      m.instanceMatrix.needsUpdate = true;
      if (!m.boundingSphere || m.boundingSphere.radius < 1500) {
        m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2500);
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

      {/* 80 Articulated Container Flatcars across all 5 Parallel Tracks */}
      <instancedMesh
        ref={(el) => {
          flatcarRef.current = el;
          if (el && el.material) attachCorridorXRayShader(el.material as THREE.Material, 'rail');
        }}
        geometry={locoGeos.flatcarGeo}
        args={[undefined, undefined, 80]}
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

      {/* End-Of-Train Blinking Red Marker Lamps (Wagon #16) */}
      <instancedMesh ref={eotLampRef} args={[undefined, undefined, 5]} frustumCulled={false}>
        <boxGeometry args={[0.14, 0.14, 0.08]} />
        <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={3.2} toneMapped={false} />
      </instancedMesh>

      {/* 8 Brand-Textured Corrugated Wagon Container Batches (map + bumpMap + roughnessMap, full 40ft bolster fit) */}
      {WAGON_BRANDS.map((brand, bIdx) => {
        const pbr = wagonBrandPbrs[bIdx];
        return (
          <instancedMesh
            key={`wagon-brand-${brand}`}
            ref={(el) => {
              wagonBrandRefs.current[bIdx] = el;
              if (el && el.material) attachCorridorXRayShader(el.material as THREE.Material, 'rail');
            }}
            args={[undefined, undefined, 80]}
            castShadow
            receiveShadow
            frustumCulled={false}
            onClick={(e) => {
              if (e.instanceId === undefined) return;
              e.stopPropagation();
              const globalSlot = wagonBrandMapRef.current[bIdx][e.instanceId];
              const info = globalSlot >= 0 ? wagonPoseCacheRef.current[globalSlot] : null;
              if (!info || !info.entity) return;
              const c = info.entity;
              const store = usePortStore.getState();
              const tr = store.trains[info.trainIdx];
              store.selectContainer({
                id: c.id,
                isoNumber: c.id,
                brand: shippingLineToPbrBrand(c.shippingLine),
                brandLabel: SHIPPING_LINE_LABEL[c.shippingLine],
                colorHex: c.colorHex,
                sizeType: "40' High-Cube",
                category: ledgerCategoryToStoreCategory(c.category),
                contents: c.cargoDescription,
                grossWeightMt: `${c.weightMT.toFixed(1)} MT`,
                sealId: c.sealId,
                carrierKind: 'train',
                carrierId: tr?.id ?? `TRAIN-0${info.trainIdx + 1}`,
                locationText: `Loaded on ${tr ? `${tr.id} (${tr.corridorCode})` : c.location.trainId} · Wagon #${String(info.wagonIdx + 1).padStart(2, '0')}`,
                worldPos: [info.x, info.y, info.z],
                rotY: info.rotY,
              });
            }}
          >
            <boxGeometry args={[0.58, 0.42, 1.56]} />
            <meshStandardMaterial
              map={pbr.map}
              bumpMap={pbr.bumpMap}
              bumpScale={0.14}
              roughnessMap={pbr.roughnessMap}
              roughness={0.58}
              metalness={0.24}
            />
          </instancedMesh>
        );
      })}
    </group>
  );
}
