import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore } from '../../../store/usePortStore';
import { buildMergedGeometry } from '../../../utils/geoHelpers';
import { ROAD_SURFACE_Y } from '../base/JnpaBaseMap';
import { PiecewiseFilletPath } from '../../../utils/roadFillet';
import { WEATHER_PRESETS } from '../../../simulation/weatherConfig';

function getBikeGeos() {
  const wheel = new THREE.CylinderGeometry(0.11, 0.11, 0.05, 10);
  const frame = new THREE.BoxGeometry(0.12, 0.16, 0.46);
  const seat = new THREE.BoxGeometry(0.14, 0.06, 0.24);
  const fork = new THREE.BoxGeometry(0.08, 0.22, 0.06);
  const handlebar = new THREE.BoxGeometry(0.28, 0.04, 0.04);

  const bikeBodyGeo = buildMergedGeometry([
    { geo: frame, pos: [0, 0.18, 0] },
    { geo: seat, pos: [0, 0.26, -0.06] },
    { geo: fork, pos: [0, 0.25, 0.19], rot: [-0.28, 0, 0] },
    { geo: handlebar, pos: [0, 0.36, 0.16] },
  ]);
  const bikeDarkGeo = buildMergedGeometry([
    { geo: wheel, pos: [0, 0.11, 0.22], rot: [0, 0, Math.PI / 2] },
    { geo: wheel, pos: [0, 0.11, -0.22], rot: [0, 0, Math.PI / 2] },
  ]);
  wheel.dispose();
  frame.dispose();
  seat.dispose();
  fork.dispose();
  handlebar.dispose();

  const torso = new THREE.BoxGeometry(0.18, 0.24, 0.12);
  const legs = new THREE.BoxGeometry(0.20, 0.18, 0.14);
  const arms = new THREE.BoxGeometry(0.24, 0.07, 0.20);
  const helmet = new THREE.SphereGeometry(0.078, 8, 8);

  const riderVestGeo = buildMergedGeometry([{ geo: torso, pos: [0, 0.40, -0.05] }]);
  const riderDarkGeo = buildMergedGeometry([
    { geo: legs, pos: [0, 0.25, -0.02] },
    { geo: arms, pos: [0, 0.42, 0.08] },
  ]);
  const helmetGeo = buildMergedGeometry([{ geo: helmet, pos: [0, 0.56, -0.02] }]);
  torso.dispose();
  legs.dispose();
  arms.dispose();
  helmet.dispose();

  const headLampGeo = new THREE.BoxGeometry(0.07, 0.06, 0.05);
  headLampGeo.translate(0, 0.25, 0.24);

  return { bikeBodyGeo, bikeDarkGeo, riderVestGeo, riderDarkGeo, helmetGeo, headLampGeo };
}

const _bPos = new THREE.Vector3();
const _bTan = new THREE.Vector3();
const _bObj = new THREE.Object3D();
const _bCol = new THREE.Color();

export function Step3Bikes() {
  const nightMode = usePortStore((s) => s.nightMode);
  const weatherMode = usePortStore((s) => s.weatherMode);
  const lowVisLights = nightMode || WEATHER_PRESETS[weatherMode].lowVisibilityLights;
  const geos = useMemo(() => getBikeGeos(), []);
  const simTimeRef = useRef(0);

  const bikeRef = useRef<THREE.InstancedMesh>(null);
  const wheelRef = useRef<THREE.InstancedMesh>(null);
  const vestRef = useRef<THREE.InstancedMesh>(null);
  const darkRiderRef = useRef<THREE.InstancedMesh>(null);
  const helmetRef = useRef<THREE.InstancedMesh>(null);
  const headLampRef = useRef<THREE.InstancedMesh>(null);

  const agents = useMemo(() => {
    const curbLoopA = new PiecewiseFilletPath(
      [
        [36.5, ROAD_SURFACE_Y, 94.0],
        [36.5, ROAD_SURFACE_Y, -68.0],
        [39.8, ROAD_SURFACE_Y, -68.0],
        [39.8, ROAD_SURFACE_Y, 94.0],
      ],
      true,
      3.5,
      ROAD_SURFACE_Y
    );
    const curbLoopB = new PiecewiseFilletPath(
      [
        [43.4, ROAD_SURFACE_Y, 117.0],
        [41.4, ROAD_SURFACE_Y, 168.0],
        [38.7, ROAD_SURFACE_Y, 182.0],
        [96.0, ROAD_SURFACE_Y, 182.0],
        [112.0, ROAD_SURFACE_Y, 193.0],
        [108.0, ROAD_SURFACE_Y, 208.0],
        [36.5, ROAD_SURFACE_Y, 208.0],
        [38.0, ROAD_SURFACE_Y, 168.0],
        [42.2, ROAD_SURFACE_Y, 117.0],
      ],
      true,
      3.0,
      ROAD_SURFACE_Y
    );
    const colors = ['#dc2626', '#2563eb', '#0f172a', '#e2e8f0', '#0d9488'];
    const vests = ['#facc15', '#f97316', '#84cc16', '#facc15'];
    return Array.from({ length: 10 }, (_, i) => ({
      curve: i < 5 ? curbLoopA : curbLoopB,
      offset: (i * 0.19) % 1,
      speed: i < 5 ? 0.011 : 0.013,
      color: colors[i % colors.length],
      vest: vests[i % vests.length],
    }));
  }, []);

  useFrame((_, rawDelta) => {
    const { simPaused, simSpeed } = usePortStore.getState();
    const dt = simPaused ? 0 : Math.min(rawDelta, 0.05) * simSpeed;
    simTimeRef.current += dt;
    const t = simTimeRef.current;
    for (let i = 0; i < agents.length; i++) {
      const ag = agents[i];
      const u = (ag.offset + t * ag.speed) % 1;
      ag.curve.sampleAt(u, _bPos, _bTan);
      const yaw = Math.atan2(_bTan.x, _bTan.z);

      _bObj.position.set(_bPos.x, _bPos.y, _bPos.z);
      _bObj.rotation.set(0, yaw, 0);
      _bObj.scale.setScalar(1);
      _bObj.updateMatrix();

      bikeRef.current?.setMatrixAt(i, _bObj.matrix);
      wheelRef.current?.setMatrixAt(i, _bObj.matrix);
      vestRef.current?.setMatrixAt(i, _bObj.matrix);
      darkRiderRef.current?.setMatrixAt(i, _bObj.matrix);
      helmetRef.current?.setMatrixAt(i, _bObj.matrix);
      headLampRef.current?.setMatrixAt(i, _bObj.matrix);

      _bCol.set(ag.color);
      bikeRef.current?.setColorAt(i, _bCol);
      _bCol.set(ag.vest);
      vestRef.current?.setColorAt(i, _bCol);
    }
    [bikeRef, wheelRef, vestRef, darkRiderRef, helmetRef, headLampRef].forEach((r) => {
      if (r.current) {
        r.current.instanceMatrix.needsUpdate = true;
        if (r.current.instanceColor) r.current.instanceColor.needsUpdate = true;
      }
    });
  });

  return (
    <group name="Step3-Curbside-Commuter-Bikes">
      <instancedMesh ref={bikeRef} geometry={geos.bikeBodyGeo} args={[undefined, undefined, agents.length]} castShadow frustumCulled={false}>
        <meshStandardMaterial roughness={0.36} metalness={0.45} />
      </instancedMesh>
      <instancedMesh ref={wheelRef} geometry={geos.bikeDarkGeo} args={[undefined, undefined, agents.length]} frustumCulled={false}>
        <meshStandardMaterial color="#181b20" roughness={0.85} />
      </instancedMesh>
      <instancedMesh ref={vestRef} geometry={geos.riderVestGeo} args={[undefined, undefined, agents.length]} frustumCulled={false}>
        <meshStandardMaterial roughness={0.62} />
      </instancedMesh>
      <instancedMesh ref={darkRiderRef} geometry={geos.riderDarkGeo} args={[undefined, undefined, agents.length]} frustumCulled={false}>
        <meshStandardMaterial color="#1e293b" roughness={0.82} />
      </instancedMesh>
      <instancedMesh ref={helmetRef} geometry={geos.helmetGeo} args={[undefined, undefined, agents.length]} frustumCulled={false}>
        <meshStandardMaterial color="#f8fafc" roughness={0.3} metalness={0.18} />
      </instancedMesh>
      {lowVisLights && (
        <instancedMesh ref={headLampRef} geometry={geos.headLampGeo} args={[undefined, undefined, agents.length]} frustumCulled={false}>
          <meshStandardMaterial color="#fef08a" emissive="#fef08a" emissiveIntensity={2.6} toneMapped={false} />
        </instancedMesh>
      )}
    </group>
  );
}
