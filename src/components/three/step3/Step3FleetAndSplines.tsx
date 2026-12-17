import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore } from '../../../store/usePortStore';
import { buildDeterministicContainerManifest } from '../../../utils/containerManifest';
import { buildMergedGeometry } from '../../../utils/geoHelpers';
import {
  getContainerTextureSet,
  getHazardBumperTexture,
  getSafetyVestTexture,
  getTruckIdBadgeTexture,
  getWorkTrousersTexture,
} from '../../../utils/pbrTextures';
import { PiecewiseFilletPath } from '../../../utils/roadFillet';
import { getRoadOrBridgeDeckY } from '../base/JnpaBaseMap';
import { getSharedHumanWorkerGeos } from '../PortPeople3D';
import {
  buildActiveRoutes,
  CYCLE_SEC,
  evaluateCraneCycle,
  getCranePhaseOffset,
  liveRailTransferBays,
  liveTruckTelemetry,
  RMG_ZONES,
} from './step3Sync';

// Indian ITV Terminal Tractor (#317 style) + 40ft Skeletal Trailer centered at (0,0,0) for flush crane drops
function getSharedItvGeos() {
  const cabBody = new THREE.BoxGeometry(0.68, 0.54, 0.68);
  const cabNose = new THREE.BoxGeometry(0.66, 0.28, 0.16);
  const cabRoof = new THREE.BoxGeometry(0.62, 0.12, 0.58);
  const sleeper = new THREE.BoxGeometry(0.64, 0.58, 0.22);
  const cabGeo = buildMergedGeometry([
    { geo: cabBody, pos: [0, 0.47, 0.98] },
    { geo: cabNose, pos: [0, 0.36, 1.32], rot: [0.18, 0, 0] },
    { geo: cabRoof, pos: [0, 0.78, 0.94] },
    { geo: sleeper, pos: [0, 0.49, 0.62] },
  ]);
  cabBody.dispose();
  cabNose.dispose();
  cabRoof.dispose();
  sleeper.dispose();

  const bumperGeo = new THREE.BoxGeometry(0.7, 0.16, 0.12);
  bumperGeo.translate(0, 0.22, 1.39);

  const frameBeam = new THREE.BoxGeometry(0.56, 0.1, 1.98);
  const sideRail = new THREE.BoxGeometry(0.08, 0.08, 1.85);
  const crossRear = new THREE.BoxGeometry(0.64, 0.1, 0.14);
  const windshield = new THREE.BoxGeometry(0.60, 0.22, 0.06);
  const grille = new THREE.BoxGeometry(0.50, 0.14, 0.05);
  const mirror = new THREE.BoxGeometry(0.06, 0.18, 0.08);
  const stack = new THREE.CylinderGeometry(0.035, 0.035, 0.65, 6);

  const darkGeo = buildMergedGeometry([
    { geo: frameBeam, pos: [0, 0.29, 0.02] },
    { geo: sideRail, pos: [-0.26, 0.31, -0.1] },
    { geo: sideRail, pos: [0.26, 0.31, -0.1] },
    { geo: crossRear, pos: [0, 0.29, -0.88] },
    { geo: crossRear, pos: [0, 0.29, 0.68] },
    { geo: windshield, pos: [0, 0.60, 1.33] },
    { geo: grille, pos: [0, 0.38, 1.39] },
    { geo: mirror, pos: [-0.38, 0.60, 1.24] },
    { geo: mirror, pos: [0.38, 0.60, 1.24] },
    { geo: stack, pos: [0.31, 0.76, 0.58] },
  ]);
  frameBeam.dispose();
  sideRail.dispose();
  crossRear.dispose();
  windshield.dispose();
  grille.dispose();
  mirror.dispose();
  stack.dispose();

  const tire = new THREE.CylinderGeometry(0.16, 0.16, 0.12, 8);
  const axleGeo = buildMergedGeometry([
    { geo: tire, pos: [-0.33, 0, 0], rot: [0, 0, Math.PI / 2] },
    { geo: tire, pos: [0.33, 0, 0], rot: [0, 0, Math.PI / 2] },
  ]);
  tire.dispose();

  return { cabGeo, bumperGeo, darkGeo, axleGeo };
}

const SMOOTH = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

function findClosestPathS(path: PiecewiseFilletPath, pt: [number, number]): number {
  let bestS = 0;
  let bestD = Infinity;
  const p = new THREE.Vector3();
  const steps = 260;
  for (let i = 0; i < steps; i++) {
    const s = i / steps;
    path.sampleAt(s, p);
    const d = Math.hypot(p.x - pt[0], p.z - pt[1]);
    if (d < bestD) {
      bestD = d;
      bestS = s;
    }
  }
  return bestS;
}

interface TruckSimState {
  s: number;
  speed: number;
  x: number;
  y: number;
  z: number;
  fx: number;
  fz: number;
  rotY: number;
  hasContainer: boolean;
  shuttlePhase: 'TO_SOURCE' | 'PICKUP_WAIT' | 'TO_RAIL_BAY' | 'RAIL_BAY_WAIT' | 'EXIT_RETURN';
  waitTimer: number;
  cycleCount: number;
  wheelPhase: number;
  yielding: boolean;
}

const _tObj = new THREE.Object3D();
const _wObj = new THREE.Object3D();
const _p = new THREE.Vector3();
const _tan = new THREE.Vector3();
const _lookTan = new THREE.Vector3();
const _cCol = new THREE.Color();
const _targetQuat = new THREE.Quaternion();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _localAxleZ = [1.02, -0.28, -0.70];

export function Step3FleetAndSplines() {
  const railPriority = usePortStore((s) => s.whatIf.railPriority);
  const nightMode = usePortStore((s) => s.nightMode);
  const showTruckIds = usePortStore((s) => s.layers.truckIds);
  const routes = useMemo(() => buildActiveRoutes(railPriority), [railPriority]);

  const itvGeos = useMemo(() => getSharedItvGeos(), []);
  const workerGeos = useMemo(() => getSharedHumanWorkerGeos(), []);
  const vestPbr = useMemo(() => getSafetyVestTexture(), []);
  const trousersTex = useMemo(() => getWorkTrousersTexture(), []);
  const itvBumperTex = useMemo(() => getHazardBumperTexture('itv'), []);
  const jerseyTex = useMemo(() => getHazardBumperTexture('jersey'), []);
  const boxPbr = useMemo(() => getContainerTextureSet('tex'), []);
  const cabIdTextures = useMemo(
    () => routes.map((r) => getTruckIdBadgeTexture(r.truckId)),
    [routes]
  );
  const badgeMeshRefs = useRef<(THREE.Group | null)[]>([]);
  const selectionRingRef = useRef<THREE.Mesh>(null);
  const truckCargoInfoRef = useRef<
    { loaded: boolean; iso: string; id: string; wx: number; wy: number; wz: number; rotY: number }[]
  >(routes.map(() => ({ loaded: false, iso: '', id: '', wx: 0, wy: 0, wz: 0, rotY: 0 })));

  // Piecewise-linear + tight corner-fillet paths with exact bridge/road deck elevation Y
  const routeCurves = useMemo(() => {
    return routes.map((r) => {
      const elevPts: [number, number, number][] = r.loopWaypoints.map(([x, z]) => [
        x,
        getRoadOrBridgeDeckY(x, z),
        z,
      ]);
      const loopCurve = new PiecewiseFilletPath(elevPts, true, 1.85, 0.52);

      const sPickup = r.pickupStopPt ? findClosestPathS(loopCurve, r.pickupStopPt) : 0;
      const sBay = r.bayStopPt ? findClosestPathS(loopCurve, r.bayStopPt) : 0.48;

      return { ...r, loopCurve, sPickup, sBay };
    });
  }, [routes]);

  // Persistent per-truck simulation state for deterministic radar & intersection queuing
  const truckSimStates = useMemo<TruckSimState[]>(() => {
    const tmpP = new THREE.Vector3();
    const tmpT = new THREE.Vector3();
    return routeCurves.map((rc, i) => {
      let initS = 0.0;
      let initPhase: TruckSimState['shuttlePhase'] = 'TO_SOURCE';
      let hasContainer = false;

      if (rc.kind === 'RAIL_SHUTTLE') {
        const bayIdx = rc.bayIndex ?? 0;
        // Stagger initial positions cleanly between pickup & bay across the 6 shuttles
        const stagger = (bayIdx * 0.16) % 0.72;
        if (bayIdx % 2 === 0) {
          initS = (rc.sPickup + 0.05 + stagger * 0.35) % 1;
          initPhase = 'TO_RAIL_BAY';
          hasContainer = true;
        } else {
          initS = (rc.sBay + 0.06 + stagger * 0.35) % 1;
          initPhase = 'TO_SOURCE';
          hasContainer = false;
        }
      } else {
        const phase = getCranePhaseOffset(rc.craneCode);
        initS = (phase + i * 0.03) % 1;
      }

      rc.loopCurve.sampleAt(initS, tmpP, tmpT);
      return {
        s: initS,
        speed: 0,
        x: tmpP.x,
        y: tmpP.y,
        z: tmpP.z,
        fx: tmpT.x,
        fz: tmpT.z,
        rotY: Math.atan2(tmpT.x, tmpT.z),
        hasContainer,
        shuttlePhase: initPhase,
        waitTimer: 0,
        cycleCount: i + 1,
        wheelPhase: 0,
        yielding: false,
      };
    });
  }, [routeCurves]);

  const truckQuats = useMemo(
    () =>
      truckSimStates.map((st) => {
        const q = new THREE.Quaternion();
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), st.rotY);
        return q;
      }),
    [truckSimStates]
  );

  const workerPositions = useMemo<[number, number, number, number][]>(
    () => [
      [-24.4, 0.62, -62, 0.4],
      [-24.4, 0.62, -52, -0.3],
      [-24.4, 0.62, -29, 0.2],
      [-24.4, 0.62, -16, 1.1],
      [-24.4, 0.62, 9, -0.5],
      [-24.4, 0.62, 32, 0.6],
      [-35.8, 0.62, 65, -0.35],
      [-35.8, 0.62, 74, 0.8],
      [-5.4, 0.48, -54, 1.5],
      [-5.4, 0.48, -14, 1.2],
      [43.8, 0.54, -55, -1.4],
      [43.8, 0.54, -27, -1.6],
    ],
    []
  );

  const barrierTransforms = useMemo<[number, number, number, number][]>(
    () => [
      [-6.3, 0.48, -62, 0],
      [-6.3, 0.48, -46, 0],
      [-6.3, 0.48, -32, 0],
      [-6.3, 0.48, -4, 0],
      [-6.3, 0.48, 28, 0],
      [-7.2, 0.48, 60, 0],
      [-7.2, 0.48, 78, 0],
    ],
    []
  );

  const cabRef = useRef<THREE.InstancedMesh>(null);
  const bumperRef = useRef<THREE.InstancedMesh>(null);
  const darkRef = useRef<THREE.InstancedMesh>(null);
  const wheelAxleRef = useRef<THREE.InstancedMesh>(null);
  const cargoRef = useRef<THREE.InstancedMesh>(null);

  const workerPantsRef = useRef<THREE.InstancedMesh>(null);
  const workerVestRef = useRef<THREE.InstancedMesh>(null);
  const workerHatRef = useRef<THREE.InstancedMesh>(null);
  const barrierRef = useRef<THREE.InstancedMesh>(null);
  const truckHeadRef = useRef<THREE.InstancedMesh>(null);
  const truckTailRef = useRef<THREE.InstancedMesh>(null);

  const truckLightsGeos = useMemo(() => {
    const lamp = new THREE.BoxGeometry(0.11, 0.08, 0.06);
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
    lamp.dispose();
    beam.dispose();
    return { headGeo, tailGeo };
  }, []);

  const deliveredCycleRef = useRef<Record<string, number>>({});

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();

    if (workerPantsRef.current && workerVestRef.current && workerHatRef.current) {
      workerPositions.forEach(([x, y, z, rotY], i) => {
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.setScalar(1);

        dummy.position.set(x, y + 0.14, z);
        dummy.updateMatrix();
        workerPantsRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x, y + 0.34, z);
        dummy.updateMatrix();
        workerVestRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x, y + 0.51, z);
        dummy.updateMatrix();
        workerHatRef.current!.setMatrixAt(i, dummy.matrix);
      });
      [workerPantsRef, workerVestRef, workerHatRef].forEach((r) => {
        if (r.current) {
          r.current.instanceMatrix.needsUpdate = true;
          r.current.matrixAutoUpdate = false;
        }
      });
    }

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
  }, [workerPositions, barrierTransforms]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    const store = usePortStore.getState();

    const total = routeCurves.length;

    // Pass 1: Update each truck's target kinematics & state machine
    for (let i = 0; i < total; i++) {
      const rc = routeCurves[i];
      const st = truckSimStates[i];
      const isBmct = rc.dockId === 'BMCT';
      const isShuttle = rc.kind === 'RAIL_SHUTTLE';
      const dock = isBmct || isShuttle ? null : store.docks.find((d) => d.id === rc.dockId);
      const crane = isBmct || isShuttle ? null : store.cranes.find((c) => c.code === rc.craneCode);
      const isActive = isShuttle || isBmct || (Boolean(dock?.assignedVesselId) && crane?.status === 'ACTIVE');

      if (!isActive) {
        st.s = 0.06;
        st.speed = 0;
        st.hasContainer = false;
        rc.loopCurve.sampleAt(st.s, _p, _tan);
        st.x = _p.x;
        st.y = _p.y;
        st.z = _p.z;
        st.fx = _tan.x;
        st.fz = _tan.z;
        st.rotY = Math.atan2(_tan.x, _tan.z);
        continue;
      }

      // Zone-based realistic cruise speed profile
      const MAX_CRUISE = 6.8; // ~42 km/h on open arterial roads
      const inArterialZone = st.x >= 28 || st.z > 85;
      const zoneSpeed = inArterialZone ? MAX_CRUISE : MAX_CRUISE * 0.58; // ~24 km/h in yard lanes & bridges

      let desiredSpeed = zoneSpeed;
      let forceStop = false;

      if (isShuttle) {
        const bayIdx = rc.bayIndex ?? 0;
        const bayState = liveRailTransferBays[bayIdx];
        const zone = RMG_ZONES[bayIdx];

        if (st.shuttlePhase === 'TO_SOURCE') {
          st.hasContainer = false;
          const distArc = ((rc.sPickup - st.s + 1) % 1) * rc.loopCurve.totalLength;
          if (distArc < 1.35) {
            st.s = rc.sPickup;
            st.shuttlePhase = 'PICKUP_WAIT';
            st.waitTimer = 2.1;
            forceStop = true;
          } else if (distArc < 5.5) {
            desiredSpeed = zoneSpeed * (0.15 + 0.85 * SMOOTH(distArc / 5.5));
          }
        } else if (st.shuttlePhase === 'PICKUP_WAIT') {
          forceStop = true;
          st.waitTimer -= dt;
          if (st.waitTimer <= 0) {
            st.hasContainer = true;
            st.cycleCount += 1;
            st.shuttlePhase = 'TO_RAIL_BAY';
          }
        } else if (st.shuttlePhase === 'TO_RAIL_BAY') {
          st.hasContainer = true;
          const distArc = ((rc.sBay - st.s + 1) % 1) * rc.loopCurve.totalLength;
          if (distArc < 1.35) {
            st.s = rc.sBay;
            st.shuttlePhase = 'RAIL_BAY_WAIT';
            st.waitTimer = 0.85;
            const cId = `SH-${rc.truckId}-C${st.cycleCount}`;
            const manifest = buildDeterministicContainerManifest({
              id: cId,
              brand: rc.brand,
              category: rc.category,
              carrierKind: 'truck',
              carrierId: rc.truckId,
              locationText: `Staged on ${rc.truckId} at ${zone.bayId} for ${zone.code}`,
            });
            bayState.truckId = rc.truckId;
            bayState.cabNumber = rc.cabNumber;
            bayState.brand = rc.brand;
            bayState.category = rc.category;
            bayState.containerIso = manifest.isoNumber;
            bayState.containerId = cId;
            bayState.readyForPickup = true;
            bayState.pickedUp = false;
            bayState.pickupU = zone.bayU;
            bayState.truckX = st.x;
            bayState.truckZ = st.z;
            forceStop = true;
          } else if (distArc < 5.5) {
            desiredSpeed = zoneSpeed * (0.15 + 0.85 * SMOOTH(distArc / 5.5));
          }
        } else if (st.shuttlePhase === 'RAIL_BAY_WAIT') {
          forceStop = true;
          bayState.truckX = st.x;
          bayState.truckZ = st.z;
          if (bayState.pickedUp) {
            // Container is now locked onto the RMG spreader overhead!
            st.hasContainer = false;
            st.waitTimer -= dt;
            if (st.waitTimer <= 0) {
              bayState.readyForPickup = false;
              bayState.truckId = null;
              store.recordDelivery('Inland Rail Express');
              st.shuttlePhase = 'EXIT_RETURN';
            }
          }
        } else {
          // EXIT_RETURN: drive empty down South Return Road clear of rail lane -> TO_SOURCE
          st.hasContainer = false;
          const distFromBay = ((st.s - rc.sBay + 1) % 1) * rc.loopCurve.totalLength;
          if (distFromBay > 22.0) {
            st.shuttlePhase = 'TO_SOURCE';
          }
        }
      } else {
        // DOCK / BMCT Truck synchronized gently with its STS crane
        const cycle = evaluateCraneCycle(
          t,
          rc.craneCode,
          isBmct ? 'BIG' : (dock?.sizeClass ?? 'BIG'),
          false,
          isBmct
        );
        const phase = getCranePhaseOffset(rc.craneCode);
        const cycleIndex = Math.floor(t / CYCLE_SEC + phase);
        st.cycleCount = cycleIndex;
        st.hasContainer = cycle.truckHasContainer;

        const u = cycle.u;
        if (u >= 0.23 && u <= 0.26 && deliveredCycleRef.current[rc.truckId] !== cycleIndex) {
          deliveredCycleRef.current[rc.truckId] = cycleIndex;
          store.recordDelivery(rc.category);
        }

        if (u >= 0.72 && u <= 0.87 && (st.s < 0.05 || st.s > 0.90)) {
          st.s = 0.0;
          forceStop = true;
        } else {
          const elapsed = u > 0.87 ? u - 0.87 : 0.13 + u;
          const desiredS = SMOOTH(elapsed / 0.85);
          const fwdArcNorm = (desiredS - st.s + 1) % 1;
          if (fwdArcNorm > 0.88) {
            forceStop = true;
          } else {
            const nominal = rc.loopCurve.totalLength / (CYCLE_SEC * 0.85);
            const catchUp = (fwdArcNorm * rc.loopCurve.totalLength) / 0.9;
            const syncSpeed = Math.max(nominal * 0.85, nominal * 0.4 + catchUp * 0.6);
            desiredSpeed = Math.min(zoneSpeed, syncSpeed);
          }
        }
      }

      // Curvature & intersection look-ahead: decelerate smoothly to ~0.35x before sharp turns
      const lookAhead1 = (st.s + 0.012) % 1;
      const lookAhead2 = (st.s + 0.026) % 1;
      rc.loopCurve.sampleAt(lookAhead1, _p, _lookTan);
      const dot1 = st.fx * _lookTan.x + st.fz * _lookTan.z;
      rc.loopCurve.sampleAt(lookAhead2, _p, _lookTan);
      const dot2 = st.fx * _lookTan.x + st.fz * _lookTan.z;
      const minDot = Math.min(dot1, dot2);
      if (minDot < 0.96) {
        const turnFactor = 0.35 + 0.65 * Math.max(0, (minDot - 0.5) / 0.46);
        desiredSpeed = Math.min(desiredSpeed, MAX_CRUISE * turnFactor);
      }

      // Forward Radar + Intersection Priority Yield Controller across all trucks
      let radarFactor = forceStop ? 0 : 1;
      st.yielding = false;

      if (!forceStop) {
        for (let j = 0; j < total; j++) {
          if (j === i) continue;
          const other = truckSimStates[j];
          const dx = other.x - st.x;
          const dz = other.z - st.z;
          const dist = Math.hypot(dx, dz);
          if (dist >= 7.2 || dist < 0.001) continue;

          const fwdProj = dx * st.fx + dz * st.fz;
          const latDist = Math.abs(-st.fz * dx + st.fx * dz);
          const headingDot = st.fx * other.fx + st.fz * other.fz;

          // 1. Same-lane trailing radar cone (headway >= 1.6x vehicle length prevents overlapping)
          if (fwdProj > 0.4 && latDist < 1.05 && headingDot > 0.4) {
            if (fwdProj < 3.85) {
              radarFactor = 0;
              st.yielding = true;
              break;
            } else if (fwdProj < 7.2) {
              const brake = SMOOTH((fwdProj - 3.85) / 3.35);
              if (brake < radarFactor) radarFactor = brake;
            }
          }

          // 2. Perpendicular intersection yield (strict tie-breaker prevents mutual deadlocks)
          if (dist < 4.6 && fwdProj > 0.25 && headingDot < 0.45 && headingDot > -0.65) {
            const otherClosing = (st.x - other.x) * other.fx + (st.z - other.z) * other.fz;
            if (otherClosing > 0.1 && !other.yielding && (other.speed > st.speed + 0.3 || j < i)) {
              radarFactor = Math.min(radarFactor, dist < 3.1 ? 0 : 0.22);
              st.yielding = true;
            }
          }
        }
      }

      const targetVel = desiredSpeed * radarFactor;
      const lerpAlpha = Math.min(1, dt * (targetVel < st.speed ? 4.8 : 3.0));
      st.speed = THREE.MathUtils.lerp(st.speed, targetVel, lerpAlpha);
      if (forceStop && targetVel === 0 && st.speed < 0.05) st.speed = 0;

      st.s = (st.s + (st.speed * dt) / rc.loopCurve.totalLength) % 1;
      rc.loopCurve.sampleAt(st.s, _p, _tan);
      st.x = _p.x;
      st.y = _p.y;
      st.z = _p.z;
      st.fx = _tan.x;
      st.fz = _tan.z;
      st.rotY = Math.atan2(_tan.x, _tan.z);
      st.wheelPhase += st.speed * dt * 2.2;
    }

    // Pass 2: Apply transforms, spinning wheels, containers, badges & live telemetry
    for (let i = 0; i < total; i++) {
      const rc = routeCurves[i];
      const st = truckSimStates[i];
      const badgeGrp = badgeMeshRefs.current[i];

      _p.set(st.x, st.y, st.z);
      if (Math.hypot(st.fx, st.fz) > 0.001) {
        const targetYaw = Math.atan2(st.fx, st.fz);
        _targetQuat.setFromAxisAngle(_upAxis, targetYaw);
        truckQuats[i].slerp(_targetQuat, Math.min(1, dt * 8.0));
      }

      _tObj.position.copy(_p);
      _tObj.quaternion.copy(truckQuats[i]);
      _tObj.scale.setScalar(1);
      _tObj.updateMatrix();

      cabRef.current?.setMatrixAt(i, _tObj.matrix);
      bumperRef.current?.setMatrixAt(i, _tObj.matrix);
      darkRef.current?.setMatrixAt(i, _tObj.matrix);
      truckHeadRef.current?.setMatrixAt(i, _tObj.matrix);
      truckTailRef.current?.setMatrixAt(i, _tObj.matrix);

      if (badgeGrp) {
        badgeGrp.position.set(st.x, st.y + (st.hasContainer ? 1.18 : 1.04), st.z);
        badgeGrp.quaternion.copy(state.camera.quaternion);
      }

      for (let a = 0; a < 3; a++) {
        _wObj.position.set(0, 0.16, _localAxleZ[a]).applyQuaternion(truckQuats[i]).add(_p);
        _wObj.quaternion.copy(truckQuats[i]);
        _wObj.rotateX(st.wheelPhase);
        _wObj.scale.setScalar(1);
        _wObj.updateMatrix();
        wheelAxleRef.current?.setMatrixAt(i * 3 + a, _wObj.matrix);
      }

      const containerId = `${rc.kind === 'RAIL_SHUTTLE' ? 'SH' : 'TRK'}-${rc.truckId}-C${st.cycleCount}`;
      const manifest = buildDeterministicContainerManifest({
        id: containerId,
        brand: rc.brand,
        category: rc.category,
        carrierKind: 'truck',
        carrierId: rc.truckId,
        locationText:
          rc.kind === 'RAIL_SHUTTLE'
            ? `Shuttle ${rc.truckId}: ${rc.sourceLabel} → ${rc.destinationLabel} (${rc.craneCode})`
            : `Carried by ${rc.truckId} → ${rc.destinationLabel}`,
      });

      const stage =
        rc.kind === 'RAIL_SHUTTLE'
          ? st.shuttlePhase === 'PICKUP_WAIT'
            ? `Loading at ${rc.sourceLabel}`
            : st.shuttlePhase === 'RAIL_BAY_WAIT'
              ? `Parked at ${rc.destinationLabel} for ${rc.craneCode}`
              : st.hasContainer
                ? `Hauling ${rc.sourceLabel} → ${rc.destinationLabel}`
                : `Returning empty → ${rc.sourceLabel}`
          : st.speed < 0.25
            ? st.yielding
              ? 'Yielding at Queue / Junction'
              : `Locked under ${rc.craneCode}`
            : st.hasContainer
              ? `Outbound → ${rc.destinationLabel}`
              : `Empty Return → ${rc.craneCode}`;

      const speedKmh = Math.round(st.speed * 6.2);
      const dockObj = rc.dockId === 'BMCT' || rc.dockId === 'SEC-C' ? null : store.docks.find((d) => d.id === rc.dockId);
      const dockedVessel = dockObj?.assignedVesselId
        ? store.vessels.find((v) => v.id === dockObj.assignedVesselId)
        : null;
      const vesselName =
        rc.dockId === 'BMCT'
          ? 'MV BHARAT CONTAINER (BMCT Berth)'
          : rc.kind === 'RAIL_SHUTTLE'
            ? 'ICD Rail Rake (25kV)'
            : dockedVessel
              ? `${dockedVessel.name} (${rc.dockId})`
              : `${rc.dockId} Standby`;

      const statusBadge: 'IN TRANSIT' | 'LOADING' | 'UNLOADING' | 'RETURNING' | 'YIELDING' =
        st.yielding
          ? 'YIELDING'
          : st.speed < 0.25
            ? rc.kind === 'RAIL_SHUTTLE' && st.shuttlePhase === 'RAIL_BAY_WAIT'
              ? 'UNLOADING'
              : 'LOADING'
            : st.hasContainer
              ? 'IN TRANSIT'
              : 'RETURNING';

      const originLabel =
        rc.kind === 'RAIL_SHUTTLE'
          ? rc.sourceLabel ?? 'Yard'
          : `${rc.dockId} (${rc.craneCode})`;

      liveTruckTelemetry.set(rc.truckId, {
        truckId: rc.truckId,
        cabNumber: rc.cabNumber,
        x: st.x,
        y: st.y,
        z: st.z,
        rotY: st.rotY,
        speedKmh,
        stage,
        statusBadge,
        originLabel,
        dockId: rc.dockId,
        craneCode: rc.craneCode,
        vesselName,
        isLoaded: st.hasContainer,
        destination: rc.destinationLabel,
        category: rc.category,
        brand: rc.brand,
        containerIso: st.hasContainer ? manifest.isoNumber : 'Empty Return',
        containerId,
      });

      if (st.hasContainer) {
        _tObj.position.set(st.x, st.y + 0.51, st.z);
        _tObj.quaternion.copy(truckQuats[i]);
        _tObj.scale.setScalar(1);
        _cCol.set(rc.brand === 'tex' ? '#ffffff' : rc.color);
        cargoRef.current?.setColorAt(i, _cCol);
        truckCargoInfoRef.current[i] = {
          loaded: true,
          iso: manifest.isoNumber,
          id: containerId,
          wx: st.x,
          wy: st.y + 0.51,
          wz: st.z,
          rotY: st.rotY,
        };
      } else {
        _tObj.position.set(st.x, -20, st.z);
        _tObj.scale.setScalar(0);
        truckCargoInfoRef.current[i] = {
          loaded: false,
          iso: 'EMPTY',
          id: containerId,
          wx: st.x,
          wy: -20,
          wz: st.z,
          rotY: st.rotY,
        };
      }
      _tObj.updateMatrix();
      cargoRef.current?.setMatrixAt(i, _tObj.matrix);
    }

    [cabRef, bumperRef, darkRef, wheelAxleRef, cargoRef, truckHeadRef, truckTailRef].forEach((r) => {
      if (r.current) {
        r.current.instanceMatrix.needsUpdate = true;
        if (!r.current.boundingSphere || r.current.boundingSphere.radius < 1500) {
          r.current.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2500);
        }
      }
    });
    if (cargoRef.current?.instanceColor) cargoRef.current.instanceColor.needsUpdate = true;

    // Follow selected truck with glowing cyan selection ring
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

  const count = routeCurves.length;

  const handleTruckClick = (e: { stopPropagation: () => void; instanceId?: number }) => {
    if (e.instanceId === undefined) return;
    e.stopPropagation();
    const rc = routeCurves[e.instanceId];
    if (rc) {
      usePortStore.getState().setSelectedEntity({ kind: 'vehicle', id: rc.truckId });
    }
  };

  const handleTruckCargoClick = (e: { stopPropagation: () => void; instanceId?: number }) => {
    if (e.instanceId === undefined) return;
    e.stopPropagation();
    const rc = routeCurves[e.instanceId];
    const info = truckCargoInfoRef.current[e.instanceId];
    if (!rc || !info || !info.loaded) return;
    const manifest = buildDeterministicContainerManifest({
      id: info.id,
      brand: rc.brand,
      category: rc.category,
      carrierKind: 'truck',
      carrierId: rc.truckId,
      locationText: `Carried by ${rc.truckId} → ${rc.destinationLabel}`,
      worldPos: [info.wx, info.wy, info.wz],
      rotY: info.rotY,
    });
    usePortStore.getState().selectContainer(manifest);
  };

  const handleTruckHover = (over: boolean) => {
    document.body.style.cursor = over ? 'pointer' : 'auto';
  };

  return (
    <group name="Step3-ITVFleet-Workers-Splines">
      {/* Glowing cyan selection ring following clicked truck */}
      <mesh ref={selectionRingRef} rotation={[-Math.PI / 2, 0, 0]} visible={false} renderOrder={15}>
        <ringGeometry args={[0.92, 1.18, 32]} />
        <meshBasicMaterial color="#22d3ee" transparent opacity={0.88} depthWrite={false} toneMapped={false} />
      </mesh>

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
      <instancedMesh ref={wheelAxleRef} geometry={itvGeos.axleGeo} args={[undefined, undefined, count * 3]} frustumCulled={false}>
        <meshStandardMaterial color="#0F172A" roughness={0.88} />
      </instancedMesh>
      <instancedMesh ref={cargoRef} args={[undefined, undefined, count]} castShadow receiveShadow frustumCulled={false} onClick={handleTruckCargoClick}>
        <boxGeometry args={[0.48, 0.34, 1.24]} />
        <meshStandardMaterial
          map={boxPbr.map}
          bumpMap={boxPbr.bumpMap}
          bumpScale={0.14}
          roughnessMap={boxPbr.roughnessMap}
          roughness={0.62}
          metalness={0.25}
        />
      </instancedMesh>

      {/* Crisp Roof/Overhead Truck ID Badges (GPU Textured Plates — zero DOM lag) */}
      {showTruckIds &&
        routeCurves.map((rc, idx) => (
          <group
            key={`id-${rc.truckId}`}
            ref={(el) => {
              badgeMeshRefs.current[idx] = el;
            }}
            onClick={(e) => {
              e.stopPropagation();
              usePortStore.getState().setSelectedEntity({ kind: 'vehicle', id: rc.truckId });
            }}
          >
            <mesh>
              <planeGeometry args={[1.25, 0.46]} />
              <meshBasicMaterial map={cabIdTextures[idx]} transparent />
            </mesh>
          </group>
        ))}

      {/* 12 Articulated PBR-Textured Quayside Port Supervisors */}
      <instancedMesh ref={workerPantsRef} geometry={workerGeos.leg} args={[undefined, undefined, workerPositions.length]}>
        <meshStandardMaterial map={trousersTex} roughness={0.85} />
      </instancedMesh>
      <instancedMesh ref={workerVestRef} geometry={workerGeos.torso} args={[undefined, undefined, workerPositions.length]}>
        <meshStandardMaterial map={vestPbr.map} bumpMap={vestPbr.bumpMap} bumpScale={0.03} roughnessMap={vestPbr.roughnessMap} roughness={0.58} />
      </instancedMesh>
      <instancedMesh ref={workerHatRef} geometry={workerGeos.hat} args={[undefined, undefined, workerPositions.length]}>
        <meshStandardMaterial color="#FFFFFF" roughness={0.4} />
      </instancedMesh>

      {/* Night-Mode Truck Headlight Beams & Red Taillights */}
      {nightMode && (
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
