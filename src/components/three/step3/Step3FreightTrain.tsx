import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore } from '../../../store/usePortStore';
import { buildMergedGeometry } from '../../../utils/geoHelpers';
import { getContainerTextureSet } from '../../../utils/pbrTextures';
import { SmartGLBModel, usePublicAssetAvailable } from '../SmartGLBModel';
import { SHARED_RAIL_WAYPOINTS } from '../base/JnpaBaseMap';
import { liveRailSignal } from './step3Sync';

const RAIL_WAYPOINTS: THREE.Vector3[] = SHARED_RAIL_WAYPOINTS.map(
  ([x, z]) => new THREE.Vector3(x, 0.70, z)
);

const _locoPos = new THREE.Vector3();
const _carPos = new THREE.Vector3();
const _tan = new THREE.Vector3();
const _dummy = new THREE.Object3D();

// Streamlined Dual-Cab Blue Electric Locomotive (WAG-9 / Traxx style matching Ref 4) + Articulated Flatcars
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
  const skyStripeGeo = buildMergedGeometry([
    { geo: stripe, pos: [0, 0.56, 0] },
  ]);
  stripe.dispose();
  windshield.dispose();
  cabMask.dispose();
  bogie.dispose();
  cowcatcher.dispose();
  resistorGrid.dispose();
  pantoBase.dispose();
  pantoArmA.dispose();
  pantoShoe.dispose();

  // Articulated 40ft Container Flatcar with wheel bogies, yellow side sills & couplers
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

export function Step3FreightTrain({
  onSelectRail,
}: {
  onSelectRail: () => void;
}) {
  const railCurve = useMemo(
    () => new THREE.CatmullRomCurve3(RAIL_WAYPOINTS, false, 'centripetal', 0.35),
    []
  );
  const locoGeos = useMemo(() => getSharedLocoGeos(), []);
  const pbrBlue = useMemo(() => getContainerTextureSet('cmacgm'), []);
  const pbrRed = useMemo(() => getContainerTextureSet('tex'), []);
  const hasLocoGlb = usePublicAssetAvailable('/assets/models/locomotive.glb');

  const railLoadedWagons = usePortStore((s) => s.railLoadedWagons);
  const trainDispatchNonce = usePortStore((s) => s.trainDispatchNonce);
  const nightMode = usePortStore((s) => s.nightMode);

  const locoGroupRef = useRef<THREE.Group>(null);
  const headlightRef = useRef<THREE.Mesh>(null);
  const flatcarRef = useRef<THREE.InstancedMesh>(null);
  const cargoBlueRef = useRef<THREE.InstancedMesh>(null);
  const cargoRedRef = useRef<THREE.InstancedMesh>(null);

  const restingU = 0.494;
  const trainState = useRef({
    active: false,
    u: restingU,
    speedU: 0,
  });
  const prevNonce = useRef(trainDispatchNonce);

  useEffect(() => {
    if (trainDispatchNonce !== prevNonce.current) {
      prevNonce.current = trainDispatchNonce;
      liveRailSignal.green = true;
      trainState.current = { active: true, u: restingU, speedU: 0.005 };
    }
  }, [trainDispatchNonce]);

  const applyTrainMatrices = useMemo(() => {
    return (uCenter: number, wagonsLoaded: number) => {
      railCurve.getPointAt(uCenter, _locoPos);
      railCurve.getTangentAt(uCenter, _tan).normalize();

      if (locoGroupRef.current) {
        locoGroupRef.current.position.set(_locoPos.x, _locoPos.y, _locoPos.z);
        locoGroupRef.current.rotation.set(0, Math.atan2(_tan.x, _tan.z), 0);
      }

      const stepU = 0.00155;
      let blueIdx = 0;
      let redIdx = 0;

      for (let w = 0; w < 16; w++) {
        const wu = Math.max(0.01, Math.min(0.99, uCenter - (w + 1) * stepU - 0.0018));
        railCurve.getPointAt(wu, _carPos);
        railCurve.getTangentAt(wu, _tan).normalize();
        const rotY = Math.atan2(_tan.x, _tan.z);

        _dummy.position.set(_carPos.x, _carPos.y, _carPos.z);
        _dummy.rotation.set(0, rotY, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        flatcarRef.current?.setMatrixAt(w, _dummy.matrix);

        const isLoaded = w < wagonsLoaded;
        _dummy.position.set(_carPos.x, _carPos.y + 0.44, _carPos.z);
        _dummy.scale.setScalar(isLoaded ? 1 : 0);
        _dummy.updateMatrix();

        if (w % 2 === 0) {
          cargoBlueRef.current?.setMatrixAt(blueIdx++, _dummy.matrix);
        } else {
          cargoRedRef.current?.setMatrixAt(redIdx++, _dummy.matrix);
        }
      }

      if (flatcarRef.current) flatcarRef.current.instanceMatrix.needsUpdate = true;
      if (cargoBlueRef.current) cargoBlueRef.current.instanceMatrix.needsUpdate = true;
      if (cargoRedRef.current) cargoRedRef.current.instanceMatrix.needsUpdate = true;
    };
  }, [railCurve]);

  useEffect(() => {
    applyTrainMatrices(trainState.current.u, railLoadedWagons);
  }, [applyTrainMatrices, railLoadedWagons]);

  useFrame((_, rawDelta) => {
    const st = trainState.current;
    if (!st.active) return;

    const dt = Math.min(rawDelta, 0.05);
    if (st.u >= restingU && st.u < 0.96) {
      st.speedU = THREE.MathUtils.damp(st.speedU, 0.042, 1.4, dt);
      st.u += dt * st.speedU;
      if (headlightRef.current) headlightRef.current.visible = true;
      if (st.u >= 0.96) {
        st.u = 0.08;
      }
    } else {
      const dist = restingU - st.u;
      const targetSpeed = Math.max(0.008, Math.min(0.038, dist * 0.45));
      st.speedU = THREE.MathUtils.damp(st.speedU, targetSpeed, 2.2, dt);
      st.u += dt * st.speedU;
      if (st.u >= restingU) {
        st.u = restingU;
        st.speedU = 0;
        st.active = false;
        liveRailSignal.green = false;
        if (headlightRef.current) headlightRef.current.visible = false;
      }
    }

    const liveLoaded = usePortStore.getState().railLoadedWagons;
    applyTrainMatrices(st.u, liveLoaded);
  });

  const proceduralLoco = (
    <group>
      <mesh geometry={locoGeos.bodyGeo} castShadow>
        <meshStandardMaterial color="#1D5EA8" roughness={0.34} metalness={0.44} />
      </mesh>
      <mesh geometry={locoGeos.skyStripeGeo}>
        <meshStandardMaterial color="#38BDF8" roughness={0.36} metalness={0.32} />
      </mesh>
      <mesh geometry={locoGeos.trimGeo}>
        <meshStandardMaterial color="#1E293B" roughness={0.52} metalness={0.48} />
      </mesh>
      <mesh ref={headlightRef} position={[0, 0.42, 1.88]} visible={nightMode}>
        <boxGeometry args={[0.56, 0.12, 0.08]} />
        <meshStandardMaterial
          color="#FEF08A"
          emissive="#FEF08A"
          emissiveIntensity={2.6}
          toneMapped={false}
        />
      </mesh>
      {nightMode && (
        <mesh position={[0, 0.42, 4.4]} rotation={[-Math.PI / 2, 0, 0]}>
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
      )}
    </group>
  );

  return (
    <group
      name="Step3-ICD-Freight-Train"
      onClick={(e) => {
        e.stopPropagation();
        onSelectRail();
      }}
    >
      <group ref={locoGroupRef}>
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

      <instancedMesh
        ref={flatcarRef}
        geometry={locoGeos.flatcarGeo}
        args={[undefined, undefined, 16]}
        castShadow
      >
        <meshStandardMaterial color="#334155" roughness={0.62} metalness={0.45} />
      </instancedMesh>

      <instancedMesh ref={cargoBlueRef} args={[undefined, undefined, 8]} castShadow receiveShadow>
        <boxGeometry args={[0.58, 0.42, 1.54]} />
        <meshStandardMaterial
          map={pbrBlue.map}
          bumpMap={pbrBlue.bumpMap}
          bumpScale={0.14}
          roughnessMap={pbrBlue.roughnessMap}
          roughness={0.62}
          metalness={0.26}
        />
      </instancedMesh>

      <instancedMesh ref={cargoRedRef} args={[undefined, undefined, 8]} castShadow receiveShadow>
        <boxGeometry args={[0.58, 0.42, 1.54]} />
        <meshStandardMaterial
          map={pbrRed.map}
          bumpMap={pbrRed.bumpMap}
          bumpScale={0.14}
          roughnessMap={pbrRed.roughnessMap}
          roughness={0.62}
          metalness={0.26}
        />
      </instancedMesh>
    </group>
  );
}
