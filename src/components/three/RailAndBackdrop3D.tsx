import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore } from '../../store/usePortStore';
import { buildMergedGeometry } from '../../utils/geoHelpers';
import {
  getAsphaltRoadTextures,
  getContainerTextureSet,
  getJnptCraneSignTexture,
} from '../../utils/pbrTextures';
import { SmartGLBModel, usePublicAssetAvailable } from './SmartGLBModel';

const JNPT_BLUE = '#15549A';

// Matches real OSM curved JNPT ICD railway trajectory (way/699441039 & way/258336982 -> Panvel/DFC)
function buildOsmAlignedRailCurve(): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3([
    new THREE.Vector3(-12, 0.34, 138),
    new THREE.Vector3(24, 0.34, 96),
    new THREE.Vector3(46, 0.34, 64),
    new THREE.Vector3(64, 0.34, 38),
    new THREE.Vector3(82, 0.34, 12),
    new THREE.Vector3(104, 0.34, -14),
    new THREE.Vector3(132, 0.34, -44),
    new THREE.Vector3(172, 0.34, -76),
    new THREE.Vector3(235, 0.34, -120),
  ]);
}

const _trainPos = new THREE.Vector3();
const _trainLook = new THREE.Vector3();

function FreightTrain({ railCurve }: { railCurve: THREE.CatmullRomCurve3 }) {
  const locoRef = useRef<THREE.Group>(null);
  const headlightRef = useRef<THREE.Mesh>(null);
  const flatcarRef = useRef<THREE.InstancedMesh>(null);
  const cargoRef = useRef<THREE.InstancedMesh>(null);

  const railLoadedWagons = usePortStore((s) => s.railLoadedWagons);
  const trainDispatchNonce = usePortStore((s) => s.trainDispatchNonce);
  const setSelectedEntity = usePortStore((s) => s.setSelectedEntity);
  const hasLocoGlb = usePublicAssetAvailable('/assets/models/locomotive.glb');

  const containerPbr = useMemo(() => getContainerTextureSet('cmacgm'), []);
  // Resting inside active ICD siding (46,64) -> (82,12) parallel to warehouses & Open Yard
  const restingU = 0.44;
  const dispatchState = useRef<{ active: boolean; u: number; speedU: number }>({
    active: false,
    u: restingU,
    speedU: 0,
  });
  const prevNonce = useRef(trainDispatchNonce);

  useEffect(() => {
    if (trainDispatchNonce !== prevNonce.current) {
      prevNonce.current = trainDispatchNonce;
      dispatchState.current = { active: true, u: restingU, speedU: 0.004 };
    }
  }, [trainDispatchNonce]);

  const applyTrainTransforms = useMemo(() => {
    const dummy = new THREE.Object3D();
    const tangent = new THREE.Vector3();

    return (uCenter: number, wagonsLoaded: number) => {
      railCurve.getPointAt(uCenter, _trainPos);
      railCurve.getTangentAt(uCenter, tangent).normalize();

      if (locoRef.current) {
        locoRef.current.position.set(_trainPos.x, 0.28, _trainPos.z);
        locoRef.current.rotation.set(0, Math.atan2(tangent.x, tangent.z), 0);
      }

      const stepU = 0.0052;
      for (let idx = 0; idx < 18; idx++) {
        const wu = Math.max(0.01, Math.min(0.99, uCenter - (idx + 1) * stepU - 0.004));
        railCurve.getPointAt(wu, _trainLook);
        railCurve.getTangentAt(wu, tangent).normalize();
        const rotY = Math.atan2(tangent.x, tangent.z);

        dummy.position.set(_trainLook.x, 0.36, _trainLook.z);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        flatcarRef.current?.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(_trainLook.x, 0.62, _trainLook.z);
        dummy.scale.setScalar(idx < wagonsLoaded ? 1 : 0);
        dummy.updateMatrix();
        cargoRef.current?.setMatrixAt(idx, dummy.matrix);
      }

      if (flatcarRef.current) flatcarRef.current.instanceMatrix.needsUpdate = true;
      if (cargoRef.current) cargoRef.current.instanceMatrix.needsUpdate = true;
    };
  }, [railCurve]);

  useEffect(() => {
    applyTrainTransforms(dispatchState.current.u, railLoadedWagons);
  }, [applyTrainTransforms, railLoadedWagons]);

  useFrame((_, delta) => {
    if (!dispatchState.current.active) return;
    const dt = Math.min(delta, 0.05);
    const st = dispatchState.current;

    if (st.u >= restingU && st.u < 0.94) {
      st.speedU = THREE.MathUtils.damp(st.speedU, 0.08, 1.8, dt);
      st.u += dt * st.speedU;
      if (headlightRef.current) headlightRef.current.visible = true;
      if (st.u >= 0.94) {
        st.u = 0.08;
      }
    } else {
      const dist = restingU - st.u;
      const targetSpeed = Math.max(0.012, Math.min(0.07, dist * 0.8));
      st.speedU = THREE.MathUtils.damp(st.speedU, targetSpeed, 2.8, dt);
      st.u += dt * st.speedU;
      if (st.u >= restingU) {
        st.u = restingU;
        st.active = false;
        st.speedU = 0;
        if (headlightRef.current) headlightRef.current.visible = false;
      }
    }

    applyTrainTransforms(st.u, usePortStore.getState().railLoadedWagons);
  });

  const locoMergedGeo = useMemo(() => {
    const body = new THREE.BoxGeometry(0.68, 0.62, 2.6);
    const nose = new THREE.BoxGeometry(0.65, 0.56, 0.62);
    const roof = new THREE.BoxGeometry(0.5, 0.12, 1.2);
    const g = buildMergedGeometry([
      { geo: body, pos: [0, 0.4, -0.1] },
      { geo: nose, pos: [0, 0.38, 1.32], rot: [0.38, 0, 0] },
      { geo: roof, pos: [0, 0.76, -0.45] },
    ]);
    body.dispose();
    nose.dispose();
    roof.dispose();
    return g;
  }, []);

  const locomotiveFallback = (
    <group>
      <mesh geometry={locoMergedGeo} castShadow receiveShadow>
        <meshStandardMaterial color={JNPT_BLUE} roughness={0.34} metalness={0.5} />
      </mesh>
      <mesh position={[0, 0.34, 0]}>
        <boxGeometry args={[0.7, 0.1, 2.7]} />
        <meshStandardMaterial color="#38BDF8" roughness={0.35} />
      </mesh>
      <mesh ref={headlightRef} visible={false} position={[0, 0.4, 1.72]}>
        <sphereGeometry args={[0.14, 8, 8]} />
        <meshStandardMaterial color="#FEF08A" emissive="#FEF08A" emissiveIntensity={3.5} toneMapped={false} />
      </mesh>
    </group>
  );

  return (
    <group
      onClick={(e) => {
        e.stopPropagation();
        setSelectedEntity({ kind: 'rail', id: 'RAIL-01' });
      }}
    >
      <group ref={locoRef}>
        {hasLocoGlb ? (
          <SmartGLBModel fileName="locomotive.glb" targetSize={[0.72, 0.96, 3.1]} fallback={locomotiveFallback} />
        ) : (
          locomotiveFallback
        )}
      </group>

      <instancedMesh ref={flatcarRef} args={[undefined, undefined, 18]} castShadow receiveShadow>
        <boxGeometry args={[0.64, 0.12, 1.68]} />
        <meshStandardMaterial color="#334155" roughness={0.65} metalness={0.55} />
      </instancedMesh>
      <instancedMesh ref={cargoRef} args={[undefined, undefined, 18]} castShadow receiveShadow>
        <boxGeometry args={[0.58, 0.44, 1.52]} />
        <meshStandardMaterial
          map={containerPbr.map}
          bumpMap={containerPbr.bumpMap}
          bumpScale={0.14}
          roughnessMap={containerPbr.roughnessMap}
          roughness={0.62}
          metalness={0.25}
        />
      </instancedMesh>
    </group>
  );
}

const _rmgObj = new THREE.Object3D();

/** 3 JNPT Blue RMGs straddling the Parallel Transfer Lane & OSM Active Freight Track */
function InstancedRMGCranes({ railCurve }: { railCurve: THREE.CatmullRomCurve3 }) {
  const signTex = useMemo(() => getJnptCraneSignTexture(), []);
  const boxPbr = useMemo(() => getContainerTextureSet('maersk'), []);
  const rmgRef = useRef<THREE.InstancedMesh>(null);
  const rmgSignRef = useRef<THREE.InstancedMesh>(null);
  const rmgTrolleyRef = useRef<THREE.InstancedMesh>(null);
  const rmgBoxRef = useRef<THREE.InstancedMesh>(null);

  const rmgSlots = useMemo(() => {
    const up = new THREE.Vector3(0, 1, 0);
    return [0.34, 0.39, 0.43].map((u) => {
      const pt = railCurve.getPointAt(u);
      const tan = railCurve.getTangentAt(u).normalize();
      const side = new THREE.Vector3().crossVectors(tan, up).normalize();
      const center = pt.clone().addScaledVector(side, -1.6); // straddles parallel transfer lane + train track
      return {
        x: center.x,
        z: center.z,
        trackX: pt.x,
        trackZ: pt.z,
        laneX: pt.x - side.x * 3.2,
        laneZ: pt.z - side.z * 3.2,
        rotY: Math.atan2(tan.x, tan.z),
      };
    });
  }, [railCurve]);

  const rmgGeo = useMemo(() => {
    const halfSpan = 2.4;
    const leg = new THREE.BoxGeometry(0.18, 2.8, 0.18);
    const beam = new THREE.BoxGeometry(5.2, 0.34, 0.22);
    const g = buildMergedGeometry([
      { geo: leg, pos: [-halfSpan, 1.4, -0.45] },
      { geo: leg, pos: [-halfSpan, 1.4, 0.45] },
      { geo: leg, pos: [halfSpan, 1.4, -0.45] },
      { geo: leg, pos: [halfSpan, 1.4, 0.45] },
      { geo: beam, pos: [0, 2.85, -0.45] },
      { geo: beam, pos: [0, 2.85, 0.45] },
    ]);
    leg.dispose();
    beam.dispose();
    return g;
  }, []);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    rmgSlots.forEach((s, i) => {
      dummy.position.set(s.x, 0.12, s.z);
      dummy.rotation.set(0, s.rotY, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      rmgRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(s.x, 2.98, s.z);
      dummy.updateMatrix();
      rmgSignRef.current?.setMatrixAt(i, dummy.matrix);
    });
    if (rmgRef.current) {
      rmgRef.current.instanceMatrix.needsUpdate = true;
      rmgRef.current.matrixAutoUpdate = false;
    }
    if (rmgSignRef.current) {
      rmgSignRef.current.instanceMatrix.needsUpdate = true;
      rmgSignRef.current.matrixAutoUpdate = false;
    }
  }, [rmgSlots]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    for (let i = 0; i < rmgSlots.length; i++) {
      const s = rmgSlots[i];
      const phase = ((t * 0.14 + i * 0.33) % 1 + 1) % 1;
      const cross = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
      const tx = s.laneX + (s.trackX - s.laneX) * cross;
      const tz = s.laneZ + (s.trackZ - s.laneZ) * cross;
      const liftY = phase > 0.25 && phase < 0.75 ? 1.85 : 0.72;

      _rmgObj.position.set(tx, 2.75, tz);
      _rmgObj.rotation.set(0, s.rotY, 0);
      _rmgObj.scale.setScalar(1);
      _rmgObj.updateMatrix();
      rmgTrolleyRef.current?.setMatrixAt(i, _rmgObj.matrix);

      _rmgObj.position.set(tx, liftY, tz);
      _rmgObj.updateMatrix();
      rmgBoxRef.current?.setMatrixAt(i, _rmgObj.matrix);
    }
    if (rmgTrolleyRef.current) rmgTrolleyRef.current.instanceMatrix.needsUpdate = true;
    if (rmgBoxRef.current) rmgBoxRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh ref={rmgRef} geometry={rmgGeo} args={[undefined, undefined, rmgSlots.length]}>
        <meshStandardMaterial color={JNPT_BLUE} roughness={0.42} metalness={0.55} />
      </instancedMesh>
      <instancedMesh ref={rmgSignRef} args={[undefined, undefined, rmgSlots.length]}>
        <planeGeometry args={[2.8, 0.32]} />
        <meshStandardMaterial map={signTex} roughness={0.38} />
      </instancedMesh>
      <instancedMesh ref={rmgTrolleyRef} args={[undefined, undefined, rmgSlots.length]}>
        <boxGeometry args={[0.7, 0.24, 0.9]} />
        <meshStandardMaterial color="#F4B400" roughness={0.45} />
      </instancedMesh>
      <instancedMesh ref={rmgBoxRef} args={[undefined, undefined, rmgSlots.length]}>
        <boxGeometry args={[0.56, 0.42, 1.38]} />
        <meshStandardMaterial map={boxPbr.map} bumpMap={boxPbr.bumpMap} bumpScale={0.12} roughness={0.62} />
      </instancedMesh>
    </group>
  );
}

export function RailAndBackdrop3D() {
  const showRail = usePortStore((s) => s.layers.rail);
  const asphaltPbr = useMemo(() => getAsphaltRoadTextures(1, 14), []);
  const railCurve = useMemo(() => buildOsmAlignedRailCurve(), []);

  // Parallel Concrete Rail Intermodal Transfer Lane strictly NW of the ICD railway track (zero asphalt under tracks!)
  const transferLaneGeo = useMemo(() => {
    const pts = [0.28, 0.34, 0.40, 0.46, 0.50].map((u) => {
      const pt = railCurve.getPointAt(u);
      const tan = railCurve.getTangentAt(u).normalize();
      const side = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 1, 0)).normalize();
      return pt.clone().addScaledVector(side, -3.2);
    });
    const curve = new THREE.CatmullRomCurve3(pts);
    const segs = 24;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const p = curve.getPointAt(t);
      const tn = curve.getTangentAt(t).normalize();
      const s = new THREE.Vector3().crossVectors(tn, up).normalize().multiplyScalar(1.1);
      const l = p.clone().sub(s);
      const r = p.clone().add(s);
      positions.push(l.x, 0.05, l.z, r.x, 0.05, r.z);
      uvs.push(0, t * 8, 1, t * 8);
      if (i < segs) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  }, [railCurve]);

  if (!showRail) return null;

  return (
    <group name="Zone7-GISICDIntermodalTrainAndParallelTransferLane">
      <mesh geometry={transferLaneGeo} receiveShadow>
        <meshStandardMaterial map={asphaltPbr.map} roughnessMap={asphaltPbr.roughnessMap} roughness={0.86} />
      </mesh>
      <InstancedRMGCranes railCurve={railCurve} />
      <FreightTrain railCurve={railCurve} />
    </group>
  );
}
