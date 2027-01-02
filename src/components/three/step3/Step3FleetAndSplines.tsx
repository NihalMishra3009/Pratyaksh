import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore } from '../../../store/usePortStore';
import { buildMergedGeometry } from '../../../utils/geoHelpers';
import {
  getContainerTextureSet,
  getHazardBumperTexture,
  getTruckIdBadgeTexture,
} from '../../../utils/pbrTextures';
type PbrBrand = ReturnType<typeof shippingLineToPbrBrand>;
import { liveTruckTelemetry } from './step3Sync';
import {
  containerMap,
  ledgerCategoryToStoreCategory,
  shippingLineToPbrBrand,
  SHIPPING_LINE_LABEL,
} from '../../../simulation/containerLedger';
import {
  ensureTrucksInitialized,
  getTruckDisplayStatus,
  stepTruckFleet,
  truckAgents,
  TRUCK_COUNT,
} from '../../../simulation/truckController';
import { BAY_ANCHORS } from '../../../simulation/roadGraph';
import { liveShipHandshake } from '../../../simulation/handshakeState';
import { WEATHER_PRESETS } from '../../../simulation/weatherConfig';
import { getRoadOrBridgeDeckY } from '../base/JnpaBaseMap';
import { getSoftContactShadowTexture, NO_OP_RAYCAST } from '../sharedAssets';

// Detailed Indian ITV Terminal Tractor (#317) + Articulated 40ft Skeletal Trailer (fifth-wheel hinge pivot)
function getSharedItvGeos() {
  // Tractor Cab: sleeper + sloped aerodynamic roof fairing + mudguards + side skirts
  const cabBody = new THREE.BoxGeometry(0.68, 0.54, 0.68);
  const cabNose = new THREE.BoxGeometry(0.66, 0.28, 0.16);
  const roofFairing = new THREE.BoxGeometry(0.64, 0.16, 0.60);
  const fender = new THREE.BoxGeometry(0.14, 0.14, 0.44);
  const cabGeo = buildMergedGeometry([
    { geo: cabBody, pos: [0, 0.47, 0.98] },
    { geo: cabNose, pos: [0, 0.36, 1.32], rot: [0.18, 0, 0] },
    { geo: roofFairing, pos: [0, 0.80, 0.92], rot: [0.14, 0, 0] },
    { geo: fender, pos: [-0.31, 0.25, 1.02] },
    { geo: fender, pos: [0.31, 0.25, 1.02] },
  ]);
  cabBody.dispose();
  cabNose.dispose();
  roofFairing.dispose();
  fender.dispose();

  const bumperGeo = new THREE.BoxGeometry(0.72, 0.16, 0.12);
  bumperGeo.translate(0, 0.22, 1.39);

  // Tractor Trim: dark tinted windshield, side windows, vertical wipers, radiator grille slats, mirrors, exhaust, fuel tanks, fifth-wheel plate
  const windshield = new THREE.BoxGeometry(0.60, 0.22, 0.06);
  const sideWin = new THREE.BoxGeometry(0.70, 0.20, 0.32);
  const wiper = new THREE.BoxGeometry(0.025, 0.16, 0.02);
  const grille = new THREE.BoxGeometry(0.50, 0.15, 0.06);
  const mirrorArm = new THREE.BoxGeometry(0.08, 0.025, 0.025);
  const mirror = new THREE.BoxGeometry(0.05, 0.18, 0.08);
  const stack = new THREE.CylinderGeometry(0.035, 0.035, 0.72, 6);
  const fuelTank = new THREE.CylinderGeometry(0.11, 0.11, 0.46, 8);
  const hitchPlate = new THREE.CylinderGeometry(0.22, 0.22, 0.06, 8);
  const tractorChassis = new THREE.BoxGeometry(0.46, 0.10, 0.96);
  const airHose = new THREE.CylinderGeometry(0.018, 0.018, 0.42, 6);
  const mudflap = new THREE.BoxGeometry(0.16, 0.16, 0.03);

  const darkGeo = buildMergedGeometry([
    { geo: tractorChassis, pos: [0, 0.29, 0.72] },
    { geo: hitchPlate, pos: [0, 0.35, 0.32] },
    { geo: windshield, pos: [0, 0.60, 1.33] },
    { geo: sideWin, pos: [0, 0.60, 1.02] },
    { geo: wiper, pos: [-0.14, 0.56, 1.365], rot: [0, 0, -0.15] },
    { geo: wiper, pos: [0.14, 0.56, 1.365], rot: [0, 0, -0.15] },
    { geo: grille, pos: [0, 0.38, 1.39] },
    { geo: mirrorArm, pos: [-0.36, 0.66, 1.24] },
    { geo: mirrorArm, pos: [0.36, 0.66, 1.24] },
    { geo: mirror, pos: [-0.40, 0.58, 1.24] },
    { geo: mirror, pos: [0.40, 0.58, 1.24] },
    { geo: stack, pos: [0.31, 0.78, 0.58] },
    { geo: airHose, pos: [-0.10, 0.52, 0.58], rot: [0.22, 0, 0.08] },
    { geo: airHose, pos: [0.10, 0.52, 0.58], rot: [0.22, 0, -0.08] },
    { geo: mudflap, pos: [-0.33, 0.14, 0.18] },
    { geo: mudflap, pos: [0.33, 0.14, 0.18] },
    { geo: fuelTank, pos: [-0.28, 0.24, 0.52], rot: [Math.PI / 2, 0, 0] },
    { geo: fuelTank, pos: [0.28, 0.24, 0.52], rot: [Math.PI / 2, 0, 0] },
  ]);
  windshield.dispose();
  sideWin.dispose();
  wiper.dispose();
  grille.dispose();
  mirrorArm.dispose();
  mirror.dispose();
  stack.dispose();
  airHose.dispose();
  mudflap.dispose();
  fuelTank.dispose();
  hitchPlate.dispose();
  tractorChassis.dispose();

  // Articulated 40ft Skeletal Trailer pivoted at fifth-wheel hinge: I-beams, twist-lock bolsters & side underrun guards
  const mainRail = new THREE.BoxGeometry(0.11, 0.11, 1.56);
  const crossRear = new THREE.BoxGeometry(0.66, 0.10, 0.14);
  const underrun = new THREE.BoxGeometry(0.03, 0.06, 0.85);
  const rearGuard = new THREE.BoxGeometry(0.68, 0.08, 0.06);
  const trailerGeo = buildMergedGeometry([
    { geo: mainRail, pos: [-0.22, 0.31, -0.18] },
    { geo: mainRail, pos: [0.22, 0.31, -0.18] },
    { geo: crossRear, pos: [0, 0.31, -0.92] },
    { geo: crossRear, pos: [0, 0.31, 0.52] },
    { geo: underrun, pos: [-0.31, 0.22, -0.15] },
    { geo: underrun, pos: [0.31, 0.22, -0.15] },
    { geo: rearGuard, pos: [0, 0.20, -0.96] },
  ]);
  mainRail.dispose();
  crossRear.dispose();
  underrun.dispose();
  rearGuard.dispose();

  // Rubber tires separated from metallic steel wheel rims + hub caps for crisp dark/silver wheel contrast
  const tire = new THREE.CylinderGeometry(0.16, 0.16, 0.12, 12);
  const rim = new THREE.CylinderGeometry(0.095, 0.095, 0.132, 10);
  const axleGeo = buildMergedGeometry([
    { geo: tire, pos: [-0.33, 0, 0], rot: [0, 0, Math.PI / 2] },
    { geo: tire, pos: [0.33, 0, 0], rot: [0, 0, Math.PI / 2] },
  ]);
  const rimGeo = buildMergedGeometry([
    { geo: rim, pos: [-0.33, 0, 0], rot: [0, 0, Math.PI / 2] },
    { geo: rim, pos: [0.33, 0, 0], rot: [0, 0, Math.PI / 2] },
  ]);
  tire.dispose();
  rim.dispose();

  return { cabGeo, bumperGeo, darkGeo, trailerGeo, axleGeo, rimGeo };
}

const _tObj = new THREE.Object3D();
const _trObj = new THREE.Object3D();
const _wObj = new THREE.Object3D();
const _p = new THREE.Vector3();
const _targetQuat = new THREE.Quaternion();
const _eulerScratch = new THREE.Euler(0, 0, 0, 'YXZ');
const _trailerQuat = new THREE.Quaternion();
const _hingeOffset = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _localAxleZ = [1.02, -0.32, -0.74];
const _shownBadgeX = new Float32Array(64);
const _shownBadgeZ = new Float32Array(64);

const TRUCK_CARGO_BRANDS: PbrBrand[] = [
  'maersk',
  'msc',
  'cmacgm',
  'one',
  'hapag',
  'evergreen',
  'tex',
  'reefer',
];
const TRUCK_BRAND_TO_IDX: Partial<Record<PbrBrand, number>> = {
  maersk: 0,
  msc: 1,
  cmacgm: 2,
  one: 3,
  hapag: 4,
  evergreen: 5,
  tex: 6,
  reefer: 7,
};

export function Step3FleetAndSplines() {
  ensureTrucksInitialized();
  const railPriority = usePortStore((s) => s.whatIf.railPriority);
  const yardCongestion = usePortStore((s) => s.whatIf.yardCongestion);
  const nightMode = usePortStore((s) => s.nightMode);
  const weatherMode = usePortStore((s) => s.weatherMode);
  const showTruckIds = usePortStore((s) => s.layers.truckIds);
  const lowVisLights = nightMode || WEATHER_PRESETS[weatherMode].lowVisibilityLights;
  const simTimeRef = useRef(0);

  const itvGeos = useMemo(() => getSharedItvGeos(), []);
  const itvBumperTex = useMemo(() => getHazardBumperTexture('itv'), []);
  const jerseyTex = useMemo(() => getHazardBumperTexture('jersey'), []);
  const contactShadowTex = useMemo(() => getSoftContactShadowTexture(), []);
  const truckShadowRef = useRef<THREE.InstancedMesh>(null);
  const cargoBrandPbrs = useMemo(() => TRUCK_CARGO_BRANDS.map((b) => getContainerTextureSet(b)), []);
  const cargoBrandRefs = useRef<(THREE.InstancedMesh | null)[]>(new Array(8).fill(null));
  const cargoBrandCountsRef = useRef<number[]>(new Array(8).fill(0));
  const cargoBrandTruckMapRef = useRef<number[][]>(Array.from({ length: 8 }, () => new Array(TRUCK_COUNT).fill(-1)));
  const cabIdTextures = useMemo(
    () => truckAgents.map((a) => getTruckIdBadgeTexture(a.truckId)),
    []
  );
  const badgeMeshRefs = useRef<(THREE.Group | null)[]>([]);
  const selectionRingRef = useRef<THREE.Mesh>(null);
  const truckCargoInfoRef = useRef<
    { loaded: boolean; iso: string; id: string; wx: number; wy: number; wz: number; rotY: number }[]
  >(truckAgents.map(() => ({ loaded: false, iso: '', id: '', wx: 0, wy: 0, wz: 0, rotY: 0 })));

  const truckQuats = useMemo(
    () =>
      truckAgents.map((a) => {
        const q = new THREE.Quaternion();
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a.yaw);
        return q;
      }),
    []
  );

  // Barriers offset >= 1.2m (0.6u) clear OUTSIDE road curb edge (X = -6.05) and away from bridge throats
  const barrierTransforms = useMemo<[number, number, number, number][]>(
    () => [
      [-7.2, 0.48, -62, 0],
      [-7.2, 0.48, -46, 0],
      [-7.2, 0.48, -32, 0],
      [-7.2, 0.48, -4, 0],
      [-7.2, 0.48, 28, 0],
      [-6.55, 0.48, 60, 0],
    ],
    []
  );

  const cabRef = useRef<THREE.InstancedMesh>(null);
  const bumperRef = useRef<THREE.InstancedMesh>(null);
  const darkRef = useRef<THREE.InstancedMesh>(null);
  const trailerFrameRef = useRef<THREE.InstancedMesh>(null);
  const wheelAxleRef = useRef<THREE.InstancedMesh>(null);
  const wheelRimRef = useRef<THREE.InstancedMesh>(null);

  const barrierRef = useRef<THREE.InstancedMesh>(null);
  const truckHeadRef = useRef<THREE.InstancedMesh>(null);
  const truckTailRef = useRef<THREE.InstancedMesh>(null);
  const truckBrakeRef = useRef<THREE.InstancedMesh>(null);
  const truckReverseRef = useRef<THREE.InstancedMesh>(null);
  const truckHazardRef = useRef<THREE.InstancedMesh>(null);
  const truckLeftTurnRef = useRef<THREE.InstancedMesh>(null);
  const truckRightTurnRef = useRef<THREE.InstancedMesh>(null);

  const truckLightsGeos = useMemo(() => {
    const lamp = new THREE.BoxGeometry(0.11, 0.08, 0.06);
    const revLamp = new THREE.BoxGeometry(0.12, 0.075, 0.06);
    const hazLamp = new THREE.BoxGeometry(0.14, 0.07, 0.06);
    const sigLamp = new THREE.BoxGeometry(0.11, 0.07, 0.06);
    const beam = new THREE.ConeGeometry(0.62, 2.8, 10, 1, true);
    const headGeo = buildMergedGeometry([
      { geo: lamp, pos: [-0.22, 0.32, 1.44] },
      { geo: lamp, pos: [0.22, 0.32, 1.44] },
      { geo: beam, pos: [0, 0.26, 2.85], rot: [-Math.PI / 2, 0, 0] },
    ]);
    const tailGeo = buildMergedGeometry([
      { geo: lamp, pos: [-0.23, 0.28, -0.96] },
      { geo: lamp, pos: [0.23, 0.28, -0.96] },
    ]);
    const reverseGeo = buildMergedGeometry([
      { geo: revLamp, pos: [-0.14, 0.25, -0.97] },
      { geo: revLamp, pos: [0.14, 0.25, -0.97] },
    ]);
    const hazardGeo = buildMergedGeometry([
      { geo: hazLamp, pos: [-0.27, 0.24, -0.97] },
      { geo: hazLamp, pos: [0.27, 0.24, -0.97] },
    ]);
    const leftTurnGeo = buildMergedGeometry([{ geo: sigLamp, pos: [0.30, 0.25, -0.97] }]);
    const rightTurnGeo = buildMergedGeometry([{ geo: sigLamp, pos: [-0.30, 0.25, -0.97] }]);
    lamp.dispose();
    revLamp.dispose();
    hazLamp.dispose();
    sigLamp.dispose();
    beam.dispose();
    return { headGeo, tailGeo, reverseGeo, hazardGeo, leftTurnGeo, rightTurnGeo };
  }, []);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    if (barrierRef.current) {
      barrierTransforms.forEach(([x, y, z, rotY], i) => {
        dummy.position.set(x, y + 0.18, z);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        barrierRef.current!.setMatrixAt(i, dummy.matrix);
      });
      barrierRef.current.instanceMatrix.needsUpdate = true;
      barrierRef.current.matrixAutoUpdate = false;
    }
  }, [barrierTransforms]);

  useFrame((state, rawDelta) => {
    const store = usePortStore.getState();
    const dt = store.simPaused ? 0 : Math.min(rawDelta, 0.05) * store.simSpeed;
    simTimeRef.current += dt;
    const t = simTimeRef.current;

    stepTruckFleet(
      dt,
      railPriority,
      yardCongestion,
      (cat) => {
        store.recordDelivery(cat);
      },
      store.weatherMode,
      store.weatherAffectsOps
    );

    const camPos = state.camera.position;
    const sel = store.selectedEntity;
    const selTruckId = sel?.kind === 'vehicle' ? sel.id : null;
    let shownBadgeCount = 0;
    const brandCounts = cargoBrandCountsRef.current;
    const brandTruckMaps = cargoBrandTruckMapRef.current;
    for (let b = 0; b < 8; b++) brandCounts[b] = 0;

    for (let i = 0; i < TRUCK_COUNT; i++) {
      const a = truckAgents[i];
      const badgeGrp = badgeMeshRefs.current[i];

      const targetYaw =
        a.whDockSubPhase !== 'NONE'
          ? a.yaw
          : Math.hypot(a.dirX, a.dirZ) > 0.001
            ? Math.atan2(a.dirX, a.dirZ)
            : a.yaw;
      let renderY = a.y;
      let targetPitch = 0;
      if (a.whDockSubPhase === 'NONE') {
        const dx = Math.sin(targetYaw);
        const dz = Math.cos(targetYaw);
        const eps = 1.0;
        const yC = getRoadOrBridgeDeckY(a.x, a.z);
        const yAhead = getRoadOrBridgeDeckY(a.x + dx * eps, a.z + dz * eps);
        const yBehind = getRoadOrBridgeDeckY(a.x - dx * eps, a.z - dz * eps);
        targetPitch = -Math.atan((yAhead - yBehind) / (2 * eps));
        renderY = Math.max(yC, 0.5 * (yAhead + yBehind)) + 0.002;
      }
      _p.set(a.x, renderY, a.z);
      _eulerScratch.set(targetPitch, targetYaw, 0, 'YXZ');
      _targetQuat.setFromEuler(_eulerScratch);
      truckQuats[i].slerp(_targetQuat, Math.min(1, dt * 10.0));

      _tObj.position.copy(_p);
      _tObj.quaternion.copy(truckQuats[i]);
      _tObj.scale.setScalar(1);
      _tObj.updateMatrix();

      cabRef.current?.setMatrixAt(i, _tObj.matrix);
      bumperRef.current?.setMatrixAt(i, _tObj.matrix);
      darkRef.current?.setMatrixAt(i, _tObj.matrix);
      truckHeadRef.current?.setMatrixAt(i, _tObj.matrix);

      // Articulated Trailer rotated around fifth-wheel hitch (a.yaw + a.trailerYaw)
      _trailerQuat.setFromAxisAngle(_upAxis, a.trailerYaw);
      _trailerQuat.premultiply(truckQuats[i]);
      _hingeOffset.set(0, 0, 0.32).applyQuaternion(truckQuats[i]).add(_p);
      _trObj.position.set(0, 0, -0.32).applyQuaternion(_trailerQuat).add(_hingeOffset);
      _trObj.quaternion.copy(_trailerQuat);
      _trObj.scale.setScalar(1);
      _trObj.updateMatrix();
      trailerFrameRef.current?.setMatrixAt(i, _trObj.matrix);
      truckTailRef.current?.setMatrixAt(i, _trObj.matrix);

      // Signal Lights (always active daytime + nighttime): red brake, white reverse, flashing amber hazards
      _trObj.scale.setScalar(a.brakeLightOn ? 1 : 0);
      _trObj.updateMatrix();
      truckBrakeRef.current?.setMatrixAt(i, _trObj.matrix);

      _trObj.scale.setScalar(a.reverseLightOn ? 1 : 0);
      _trObj.updateMatrix();
      truckReverseRef.current?.setMatrixAt(i, _trObj.matrix);

      const hazPulse = a.hazardBlinkOn && Math.sin(t * 9.0 + i) > 0;
      _trObj.scale.setScalar(hazPulse ? 1 : 0);
      _trObj.updateMatrix();
      truckHazardRef.current?.setMatrixAt(i, _trObj.matrix);

      const blinkPulse = Math.sin(t * 8.5 + i * 0.7) > 0;
      _trObj.scale.setScalar(!a.hazardBlinkOn && a.turnSignal === 'LEFT' && blinkPulse ? 1 : 0);
      _trObj.updateMatrix();
      truckLeftTurnRef.current?.setMatrixAt(i, _trObj.matrix);

      _trObj.scale.setScalar(!a.hazardBlinkOn && a.turnSignal === 'RIGHT' && blinkPulse ? 1 : 0);
      _trObj.updateMatrix();
      truckRightTurnRef.current?.setMatrixAt(i, _trObj.matrix);

      if (badgeGrp) {
        const isSel = a.truckId === selTruckId;
        const camDist = Math.hypot(a.x - camPos.x, a.y - camPos.y, a.z - camPos.z);
        let overlaps = false;
        if (!isSel && camDist <= 55) {
          for (let b = 0; b < shownBadgeCount; b++) {
            const dx = a.x - _shownBadgeX[b];
            const dz = a.z - _shownBadgeZ[b];
            if (dx * dx + dz * dz < 6.76) {
              overlaps = true;
              break;
            }
          }
        }
        const visibleBadge = isSel || (camDist <= 55 && !overlaps);
        badgeGrp.visible = visibleBadge;
        if (visibleBadge) {
          _shownBadgeX[shownBadgeCount] = a.x;
          _shownBadgeZ[shownBadgeCount] = a.z;
          shownBadgeCount++;
          badgeGrp.position.set(a.x, a.y + (a.containerId ? 1.18 : 1.04), a.z);
          badgeGrp.quaternion.copy(state.camera.quaternion);
        }
      }

      // Steer axle (0) follows cabQuat, rear tandem axles (1, 2) follow articulated trailerQuat (LOD spin <= 280m)
      const camDistSq =
        (a.x - camPos.x) * (a.x - camPos.x) + (a.z - camPos.z) * (a.z - camPos.z);
      const wheelRot = camDistSq <= 78400 ? a.wheelPhase : 0;
      for (let ax = 0; ax < 3; ax++) {
        if (ax === 0) {
          _wObj.position.set(0, 0.16, _localAxleZ[ax]).applyQuaternion(truckQuats[i]).add(_p);
          _wObj.quaternion.copy(truckQuats[i]);
        } else {
          _wObj.position.set(0, 0.16, _localAxleZ[ax] - 0.32).applyQuaternion(_trailerQuat).add(_hingeOffset);
          _wObj.quaternion.copy(_trailerQuat);
        }
        if (wheelRot !== 0) _wObj.rotateX(wheelRot);
        _wObj.scale.setScalar(1);
        _wObj.updateMatrix();
        wheelAxleRef.current?.setMatrixAt(i * 3 + ax, _wObj.matrix);
        wheelRimRef.current?.setMatrixAt(i * 3 + ax, _wObj.matrix);
      }

      // Soft grounded contact shadow decal beneath truck + trailer (tilts cleanly along ramp slope)
      if (truckShadowRef.current) {
        _trObj.position.set(a.x, renderY + 0.025, a.z);
        _trObj.quaternion.copy(truckQuats[i]);
        _trObj.rotateX(-Math.PI / 2);
        _trObj.scale.set(1.45, 3.85, 1);
        _trObj.updateMatrix();
        truckShadowRef.current.setMatrixAt(i, _trObj.matrix);
      }

      const box = a.containerId ? containerMap.get(a.containerId) : null;
      const hasPhysicalCargo = Boolean(box && box.state === 'ON_TRUCK');

      if (hasPhysicalCargo && box) {
        _tObj.position.set(0, 0.52, -0.20).applyQuaternion(_trailerQuat).add(_hingeOffset);
        _tObj.quaternion.copy(_trailerQuat);
        _tObj.scale.setScalar(1);
        _tObj.updateMatrix();
        const brand = shippingLineToPbrBrand(box.shippingLine);
        const bIdx = TRUCK_BRAND_TO_IDX[brand] ?? 0;
        const bSlot = brandCounts[bIdx]++;
        brandTruckMaps[bIdx][bSlot] = i;
        cargoBrandRefs.current[bIdx]?.setMatrixAt(bSlot, _tObj.matrix);
        truckCargoInfoRef.current[i] = {
          loaded: true,
          iso: box.id,
          id: box.id,
          wx: _tObj.position.x,
          wy: _tObj.position.y,
          wz: _tObj.position.z,
          rotY: a.yaw + a.trailerYaw,
        };
      } else {
        truckCargoInfoRef.current[i] = {
          loaded: false,
          iso: 'EMPTY',
          id: '',
          wx: a.x,
          wy: -20,
          wz: a.z,
          rotY: a.yaw,
        };
      }

      const disp = getTruckDisplayStatus(a);
      const speedKmh = Math.round(a.speed * 6.2);
      const srcAnchor = BAY_ANCHORS[a.sourceBayId];
      const dstAnchor = BAY_ANCHORS[a.destBayId];
      let vesselName = 'JNPA Intermodal Berth';
      for (const sh of liveShipHandshake.values()) {
        if (sh.shipId && a.sourceBayId.startsWith('STS-')) {
          vesselName = `${sh.shipId} (${a.sourceBayId})`;
          break;
        }
      }

      liveTruckTelemetry.set(a.truckId, {
        truckId: a.truckId,
        cabNumber: a.cabNumber,
        x: a.x,
        y: a.y,
        z: a.z,
        rotY: a.yaw,
        speedKmh,
        stage: disp.stage,
        statusBadge: disp.statusBadge,
        originLabel: srcAnchor?.entityId ?? a.sourceBayId,
        dockId: srcAnchor?.approachNodeId ?? a.sourceBayId,
        craneCode: dstAnchor?.entityId ?? a.sourceBayId,
        vesselName,
        isLoaded: hasPhysicalCargo,
        destination: a.destBayId,
        category: a.category,
        brand: disp.brand,
        containerIso: box ? box.id : 'Empty Return',
        containerId: box ? box.id : a.truckId,
        dutyLabel: a.dutyLabel,
        currentEdgeId: a.currentEdgeId,
        phaseLabel: a.phase.replace(/_/g, ' '),
        colorHex: box?.colorHex,
      });
    }

    [
      truckShadowRef,
      cabRef,
      bumperRef,
      darkRef,
      trailerFrameRef,
      wheelAxleRef,
      wheelRimRef,
      truckHeadRef,
      truckTailRef,
      truckBrakeRef,
      truckReverseRef,
      truckHazardRef,
      truckLeftTurnRef,
      truckRightTurnRef,
    ].forEach((r) => {
      if (r.current) {
        r.current.instanceMatrix.needsUpdate = true;
        if (!r.current.boundingSphere || r.current.boundingSphere.radius < 1500) {
          r.current.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2500);
        }
      }
    });
    for (let b = 0; b < 8; b++) {
      const m = cargoBrandRefs.current[b];
      if (!m) continue;
      m.count = brandCounts[b];
      m.instanceMatrix.needsUpdate = true;
      if (!m.boundingSphere || m.boundingSphere.radius < 1500) {
        m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2500);
      }
    }

    if (selectionRingRef.current) {
      const sel = store.selectedEntity;
      const liveSel = sel?.kind === 'vehicle' ? liveTruckTelemetry.get(sel.id) : null;
      if (liveSel) {
        selectionRingRef.current.visible = true;
        selectionRingRef.current.position.set(liveSel.x, liveSel.y + 0.06, liveSel.z);
        const pulse = 1.0 + Math.sin(t * 4.5) * 0.06;
        selectionRingRef.current.scale.setScalar(pulse);
      } else {
        selectionRingRef.current.visible = false;
      }
    }
  });

  const count = TRUCK_COUNT;

  const handleTruckClick = (e: { stopPropagation: () => void; instanceId?: number }) => {
    if (e.instanceId === undefined) return;
    e.stopPropagation();
    const a = truckAgents[e.instanceId];
    if (a) {
      usePortStore.getState().setSelectedEntity({ kind: 'vehicle', id: a.truckId });
    }
  };

  const handleTruckHover = (over: boolean) => {
    document.body.style.cursor = over ? 'pointer' : 'auto';
  };

  return (
    <group name="Step3-ITVFleet-Splines">
      <mesh ref={selectionRingRef} rotation={[-Math.PI / 2, 0, 0]} visible={false} renderOrder={15} raycast={NO_OP_RAYCAST}>
        <ringGeometry args={[0.92, 1.18, 32]} />
        <meshBasicMaterial color="#22d3ee" transparent opacity={0.88} depthWrite={false} toneMapped={false} />
      </mesh>

      {/* Lightweight Baked Soft Contact Shadows Beneath All Trucks (replaces N8AO cost) */}
      <instancedMesh ref={truckShadowRef} args={[undefined, undefined, count]} frustumCulled={false} raycast={NO_OP_RAYCAST}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={contactShadowTex} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-3} />
      </instancedMesh>

      <instancedMesh
        ref={cabRef}
        geometry={itvGeos.cabGeo}
        args={[undefined, undefined, count]}
        castShadow
        frustumCulled={false}
        onClick={handleTruckClick}
        onPointerOver={(e) => {
          e.stopPropagation();
          handleTruckHover(true);
        }}
        onPointerOut={() => handleTruckHover(false)}
      >
        <meshStandardMaterial color="#F8FAFC" roughness={0.45} metalness={0.12} />
      </instancedMesh>
      <instancedMesh
        ref={bumperRef}
        geometry={itvGeos.bumperGeo}
        args={[undefined, undefined, count]}
        frustumCulled={false}
        onClick={handleTruckClick}
        onPointerOver={(e) => {
          e.stopPropagation();
          handleTruckHover(true);
        }}
        onPointerOut={() => handleTruckHover(false)}
      >
        <meshStandardMaterial map={itvBumperTex} roughness={0.5} />
      </instancedMesh>
      <instancedMesh
        ref={darkRef}
        geometry={itvGeos.darkGeo}
        args={[undefined, undefined, count]}
        frustumCulled={false}
        onClick={handleTruckClick}
        onPointerOver={(e) => {
          e.stopPropagation();
          handleTruckHover(true);
        }}
        onPointerOut={() => handleTruckHover(false)}
      >
        <meshStandardMaterial color="#1E293B" roughness={0.62} metalness={0.4} />
      </instancedMesh>
      <instancedMesh
        ref={trailerFrameRef}
        geometry={itvGeos.trailerGeo}
        args={[undefined, undefined, count]}
        frustumCulled={false}
        onClick={handleTruckClick}
      >
        <meshStandardMaterial color="#334155" roughness={0.62} metalness={0.45} />
      </instancedMesh>
      <instancedMesh ref={wheelAxleRef} geometry={itvGeos.axleGeo} args={[undefined, undefined, count * 3]} frustumCulled={false}>
        <meshStandardMaterial color="#181b20" roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={wheelRimRef} geometry={itvGeos.rimGeo} args={[undefined, undefined, count * 3]} frustumCulled={false}>
        <meshStandardMaterial color="#d1d5db" metalness={0.85} roughness={0.24} />
      </instancedMesh>
      {/* Active Brake Lights, White Reverse Lights, Pre-Turn Amber Blinkers & Hazard Lamps */}
      <instancedMesh ref={truckBrakeRef} geometry={truckLightsGeos.tailGeo} args={[undefined, undefined, count]} frustumCulled={false}>
        <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={3.2} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={truckReverseRef} geometry={truckLightsGeos.reverseGeo} args={[undefined, undefined, count]} frustumCulled={false}>
        <meshStandardMaterial color="#ffffff" emissive="#e0f2fe" emissiveIntensity={3.4} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={truckHazardRef} geometry={truckLightsGeos.hazardGeo} args={[undefined, undefined, count]} frustumCulled={false}>
        <meshStandardMaterial color="#f59e0b" emissive="#f59e0b" emissiveIntensity={3.0} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={truckLeftTurnRef} geometry={truckLightsGeos.leftTurnGeo} args={[undefined, undefined, count]} frustumCulled={false}>
        <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={3.2} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={truckRightTurnRef} geometry={truckLightsGeos.rightTurnGeo} args={[undefined, undefined, count]} frustumCulled={false}>
        <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={3.2} toneMapped={false} />
      </instancedMesh>
      {/* Full-Scale 40ft Brand-Textured Corrugated Containers (map + bumpMap + roughnessMap flush between bolsters) */}
      {TRUCK_CARGO_BRANDS.map((brand, bIdx) => {
        const pbr = cargoBrandPbrs[bIdx];
        return (
          <instancedMesh
            key={`truck-cargo-${brand}`}
            ref={(el) => {
              cargoBrandRefs.current[bIdx] = el;
            }}
            args={[undefined, undefined, count]}
            castShadow
            receiveShadow
            frustumCulled={false}
            onClick={(e) => {
              if (e.instanceId === undefined) return;
              const truckIdx = cargoBrandTruckMapRef.current[bIdx][e.instanceId];
              if (truckIdx < 0) return;
              e.stopPropagation();
              const info = truckCargoInfoRef.current[truckIdx];
              const a = truckAgents[truckIdx];
              if (!a) return;
              const box = a.containerId ? containerMap.get(a.containerId) : null;
              if (!info?.loaded || !box) {
                usePortStore.getState().setSelectedEntity({ kind: 'vehicle', id: a.truckId });
                return;
              }
              usePortStore.getState().selectContainer({
                id: box.id,
                isoNumber: box.id,
                brand: shippingLineToPbrBrand(box.shippingLine),
                brandLabel: SHIPPING_LINE_LABEL[box.shippingLine],
                colorHex: box.colorHex,
                sizeType: "40' High-Cube",
                category: ledgerCategoryToStoreCategory(box.category),
                contents: box.cargoDescription,
                grossWeightMt: `${box.weightMT.toFixed(1)} MT`,
                sealId: box.sealId,
                carrierKind: 'truck',
                carrierId: a.truckId,
                locationText: `Trailer on ${a.truckId} · ${a.dutyLabel}`,
                worldPos: [info.wx, info.wy, info.wz],
                rotY: info.rotY,
              });
            }}
          >
            <boxGeometry args={[0.50, 0.36, 1.44]} />
            <meshStandardMaterial
              map={pbr.map}
              bumpMap={pbr.bumpMap}
              bumpScale={0.14}
              roughnessMap={pbr.roughnessMap}
              roughness={0.58}
              metalness={0.22}
            />
          </instancedMesh>
        );
      })}

      {/* Crisp Roof/Overhead Truck ID Badges */}
      {showTruckIds &&
        truckAgents.map((a, idx) => (
          <group
            key={`id-${a.truckId}`}
            ref={(el) => {
              badgeMeshRefs.current[idx] = el;
            }}
            onClick={(e) => {
              e.stopPropagation();
              usePortStore.getState().setSelectedEntity({ kind: 'vehicle', id: a.truckId });
            }}
          >
            <mesh>
              <planeGeometry args={[1.05, 0.38]} />
              <meshBasicMaterial map={cabIdTextures[idx]} transparent />
            </mesh>
          </group>
        ))}

      {/* Night-Mode & Low-Visibility Truck Headlight Beams & Red Taillights */}
      {lowVisLights && (
        <>
          <instancedMesh ref={truckHeadRef} geometry={truckLightsGeos.headGeo} args={[undefined, undefined, count]}>
            <meshBasicMaterial
              color="#fef08a"
              transparent
              opacity={0.34}
              side={THREE.DoubleSide}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </instancedMesh>
          <instancedMesh ref={truckTailRef} geometry={truckLightsGeos.tailGeo} args={[undefined, undefined, count]}>
            <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={2.6} toneMapped={false} />
          </instancedMesh>
        </>
      )}

      {/* Quayside Diagonal White-Black Jersey Barriers */}
      <instancedMesh ref={barrierRef} args={[undefined, undefined, barrierTransforms.length]}>
        <boxGeometry args={[0.28, 0.36, 4.2]} />
        <meshStandardMaterial map={jerseyTex} roughness={0.68} />
      </instancedMesh>
    </group>
  );
}
