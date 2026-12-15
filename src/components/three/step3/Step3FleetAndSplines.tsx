import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore } from '../../../store/usePortStore';
import { buildMergedGeometry } from '../../../utils/geoHelpers';
import {
  getContainerTextureSet,
  getHazardBumperTexture,
} from '../../../utils/pbrTextures';
import { getSharedHumanWorkerGeos } from '../PortPeople3D';
import { buildActiveRoutes, CYCLE_SEC, evaluateCraneCycle, getCranePhaseOffset } from './step3Sync';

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

  // Single wheel axle-pair geometry rotated in useFrame for spinning tires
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

const _tObj = new THREE.Object3D();
const _wObj = new THREE.Object3D();
const _p = new THREE.Vector3();
const _tan = new THREE.Vector3();
const _cCol = new THREE.Color();
const _targetQuat = new THREE.Quaternion();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _lookMat = new THREE.Matrix4();
const _zeroVec = new THREE.Vector3(0, 0, 0);
const _localAxleZ = [1.02, -0.28, -0.70];

export function Step3FleetAndSplines({
  showSplines,
}: {
  showSplines: boolean;
}) {
  const railPriority = usePortStore((s) => s.whatIf.railPriority);
  const nightMode = usePortStore((s) => s.nightMode);
  const routes = useMemo(() => buildActiveRoutes(railPriority), [railPriority]);

  const itvGeos = useMemo(() => getSharedItvGeos(), []);
  const workerGeos = useMemo(() => getSharedHumanWorkerGeos(), []);
  const itvBumperTex = useMemo(() => getHazardBumperTexture('itv'), []);
  const jerseyTex = useMemo(() => getHazardBumperTexture('jersey'), []);
  const boxPbr = useMemo(() => getContainerTextureSet('tex'), []);

  // Build smooth curved forward loop for trucks + crisp road-clamped curved telemetry spline tube
  const routeCurves = useMemo(() => {
    const mapY = (x: number) => (x < -58 ? 0.68 : x < -5.8 ? 0.665 : 0.52);
    return routes.map((r) => {
      const elevPts = r.loopWaypoints.map(([x, z]) => new THREE.Vector3(x, mapY(x), z));
      const loopCurve = new THREE.CatmullRomCurve3(elevPts, true, 'centripetal', 0.35);

      const outPts = r.outboundSplinePts.map(([x, z]) => new THREE.Vector3(x, mapY(x) + 0.09, z));
      const outCurve = new THREE.CatmullRomCurve3(outPts, false, 'centripetal', 0.35);
      const tubeGeo = new THREE.TubeGeometry(outCurve, 120, 0.055, 6, false);

      return { ...r, loopCurve, tubeGeo };
    });
  }, [routes]);

  // Persistent quaternions per truck for silky slerp heading
  const truckQuats = useMemo(
    () => routeCurves.map(() => new THREE.Quaternion()),
    [routeCurves]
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
  const splineMatRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([]);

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

    // Subtle pulsing digital-twin telemetry spline glow
    const pulse = 1.15 + 0.35 * Math.sin(t * 2.6);
    for (let s = 0; s < splineMatRefs.current.length; s++) {
      const m = splineMatRefs.current[s];
      if (m) m.emissiveIntensity = pulse;
    }

    for (let i = 0; i < routeCurves.length; i++) {
      const rc = routeCurves[i];
      const isBmct = rc.dockId === 'BMCT';
      const dock = isBmct ? null : store.docks.find((d) => d.id === rc.dockId);
      const crane = isBmct ? null : store.cranes.find((c) => c.code === rc.craneCode);
      const isActive = isBmct || (Boolean(dock?.assignedVesselId) && crane?.status === 'ACTIVE');

      if (!isActive) {
        rc.loopCurve.getPointAt(0.06, _p);
        rc.loopCurve.getTangentAt(0.06, _tan).normalize();
        _tObj.position.copy(_p);
        _tObj.rotation.set(0, Math.atan2(_tan.x, _tan.z), 0);
        _tObj.scale.setScalar(1);
        _tObj.updateMatrix();
        cabRef.current?.setMatrixAt(i, _tObj.matrix);
        bumperRef.current?.setMatrixAt(i, _tObj.matrix);
        darkRef.current?.setMatrixAt(i, _tObj.matrix);
        truckHeadRef.current?.setMatrixAt(i, _tObj.matrix);
        truckTailRef.current?.setMatrixAt(i, _tObj.matrix);

        for (let a = 0; a < 3; a++) {
          _wObj.position.set(
            _p.x + Math.sin(_tObj.rotation.y) * _localAxleZ[a],
            _p.y + 0.16,
            _p.z + Math.cos(_tObj.rotation.y) * _localAxleZ[a]
          );
          _wObj.rotation.copy(_tObj.rotation);
          _wObj.scale.setScalar(1);
          _wObj.updateMatrix();
          wheelAxleRef.current?.setMatrixAt(i * 3 + a, _wObj.matrix);
        }

        _tObj.scale.setScalar(0);
        _tObj.updateMatrix();
        cargoRef.current?.setMatrixAt(i, _tObj.matrix);
        continue;
      }

      const cycle = evaluateCraneCycle(
        t,
        rc.craneCode,
        isBmct ? 'BIG' : (dock?.sizeClass ?? 'BIG'),
        false,
        isBmct
      );
      const phase = getCranePhaseOffset(rc.craneCode);
      const cycleIndex = Math.floor(t / CYCLE_SEC + phase);
      const u = cycle.u;

      // Record delivery cleanly once per loop as truck visits Yard / Warehouse / Rail around u = 0.24
      if (u >= 0.23 && u <= 0.26 && deliveredCycleRef.current[rc.truckId] !== cycleIndex) {
        deliveredCycleRef.current[rc.truckId] = cycleIndex;
        store.recordDelivery(rc.category);
      }

      let loopT = 0.0;
      let isMoving = false;

      if (u >= 0.72 && u <= 0.87) {
        loopT = 0.0; // Dead stopped directly beneath crane spreader (origin = trailer center)
        isMoving = false;
      } else {
        const elapsed = u > 0.87 ? u - 0.87 : 0.13 + u;
        loopT = SMOOTH(elapsed / 0.85);
        isMoving = true;
      }

      const safeT = Math.max(0.0001, Math.min(0.9999, loopT));
      rc.loopCurve.getPointAt(safeT, _p);
      rc.loopCurve.getTangentAt(safeT, _tan).normalize();

      // Smooth quaternion slerp along tangent
      _lookMat.lookAt(_tan, _zeroVec, _upAxis);
      _targetQuat.setFromRotationMatrix(_lookMat);
      truckQuats[i].slerp(_targetQuat, Math.min(1, dt * 8.0));

      _tObj.position.copy(_p);
      _tObj.quaternion.copy(truckQuats[i]);
      _tObj.scale.setScalar(1);
      _tObj.updateMatrix();

      cabRef.current?.setMatrixAt(i, _tObj.matrix);
      bumperRef.current?.setMatrixAt(i, _tObj.matrix);
      darkRef.current?.setMatrixAt(i, _tObj.matrix);
      truckHeadRef.current?.setMatrixAt(i, _tObj.matrix);
      truckTailRef.current?.setMatrixAt(i, _tObj.matrix);

      // Spinning tires aligned to smoothed truck orientation
      const wheelSpin = isMoving ? t * 7.0 : 0;
      for (let a = 0; a < 3; a++) {
        _wObj.position.set(0, 0.16, _localAxleZ[a]).applyQuaternion(truckQuats[i]).add(_p);
        _wObj.quaternion.copy(truckQuats[i]);
        _wObj.rotateX(wheelSpin);
        _wObj.scale.setScalar(1);
        _wObj.updateMatrix();
        wheelAxleRef.current?.setMatrixAt(i * 3 + a, _wObj.matrix);
      }

      // Carried corrugated container locked flush onto trailer bed at origin (0, 0.51, 0)
      if (cycle.truckHasContainer) {
        _tObj.position.set(_p.x, _p.y + 0.51, _p.z);
        _tObj.quaternion.copy(truckQuats[i]);
        _tObj.scale.setScalar(1);
        _cCol.set(rc.brand === 'tex' ? '#ffffff' : rc.color);
        cargoRef.current?.setColorAt(i, _cCol);
      } else {
        _tObj.position.set(_p.x, -20, _p.z);
        _tObj.scale.setScalar(0);
      }
      _tObj.updateMatrix();
      cargoRef.current?.setMatrixAt(i, _tObj.matrix);
    }

    [cabRef, bumperRef, darkRef, wheelAxleRef, cargoRef, truckHeadRef, truckTailRef].forEach((r) => {
      if (r.current) r.current.instanceMatrix.needsUpdate = true;
    });
    if (cargoRef.current?.instanceColor) cargoRef.current.instanceColor.needsUpdate = true;
  });

  const count = routeCurves.length;

  return (
    <group name="Step3-ITVFleet-Workers-Splines">
      <instancedMesh ref={cabRef} geometry={itvGeos.cabGeo} args={[undefined, undefined, count]} castShadow>
        <meshStandardMaterial color="#F8FAFC" roughness={0.45} metalness={0.12} />
      </instancedMesh>
      <instancedMesh ref={bumperRef} geometry={itvGeos.bumperGeo} args={[undefined, undefined, count]}>
        <meshStandardMaterial map={itvBumperTex} roughness={0.5} />
      </instancedMesh>
      <instancedMesh ref={darkRef} geometry={itvGeos.darkGeo} args={[undefined, undefined, count]}>
        <meshStandardMaterial color="#1E293B" roughness={0.62} metalness={0.4} />
      </instancedMesh>
      <instancedMesh ref={wheelAxleRef} geometry={itvGeos.axleGeo} args={[undefined, undefined, count * 3]}>
        <meshStandardMaterial color="#0F172A" roughness={0.88} />
      </instancedMesh>
      <instancedMesh ref={cargoRef} args={[undefined, undefined, count]} castShadow receiveShadow>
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

      {/* 12 Articulated High-Vis Port Supervisors */}
      <instancedMesh ref={workerPantsRef} geometry={workerGeos.leg} args={[undefined, undefined, workerPositions.length]}>
        <meshStandardMaterial color="#1E293B" roughness={0.85} />
      </instancedMesh>
      <instancedMesh ref={workerVestRef} geometry={workerGeos.torso} args={[undefined, undefined, workerPositions.length]}>
        <meshStandardMaterial color="#D9F99D" emissive="#A3E635" emissiveIntensity={0.35} roughness={0.6} />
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

      {/* Thin Semi-Transparent Pulsing Ground Telemetry Splines */}
      {showSplines &&
        routeCurves.map((rc, idx) => (
          <mesh key={rc.craneCode} geometry={rc.tubeGeo}>
            <meshStandardMaterial
              ref={(el) => {
                splineMatRefs.current[idx] = el;
              }}
              color={rc.color}
              emissive={rc.color}
              emissiveIntensity={1.2}
              transparent
              opacity={0.72}
              toneMapped={false}
            />
          </mesh>
        ))}
    </group>
  );
}
