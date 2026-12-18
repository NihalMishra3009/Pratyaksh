import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { buildMergedGeometry } from '../../utils/geoHelpers';
import { STEP2_WAREHOUSES } from './step2/Step2Warehouses';
import { liveWarehouseActivity } from '../../simulation/handshakeState';
import { NO_OP_RAYCAST } from './sharedAssets';

const PAD_Y = 0.54;

function getSharedForkliftGeos() {
  const body = new THREE.BoxGeometry(0.42, 0.32, 0.64);
  const counterweight = new THREE.BoxGeometry(0.42, 0.26, 0.22);
  const bodyGeo = buildMergedGeometry([
    { geo: body, pos: [0, 0.22, -0.05] },
    { geo: counterweight, pos: [0, 0.30, -0.32] },
  ]);
  body.dispose();
  counterweight.dispose();

  const post = new THREE.BoxGeometry(0.04, 0.42, 0.04);
  const roof = new THREE.BoxGeometry(0.38, 0.04, 0.44);
  const mast = new THREE.BoxGeometry(0.05, 0.72, 0.05);
  const fork = new THREE.BoxGeometry(0.06, 0.03, 0.42);
  const tire = new THREE.CylinderGeometry(0.11, 0.11, 0.08, 8);
  const frameGeo = buildMergedGeometry([
    { geo: post, pos: [-0.17, 0.55, -0.22] },
    { geo: post, pos: [0.17, 0.55, -0.22] },
    { geo: post, pos: [-0.17, 0.55, 0.16] },
    { geo: post, pos: [0.17, 0.55, 0.16] },
    { geo: roof, pos: [0, 0.77, -0.03] },
    { geo: mast, pos: [-0.14, 0.44, 0.30] },
    { geo: mast, pos: [0.14, 0.44, 0.30] },
    { geo: fork, pos: [-0.12, 0.14, 0.50] },
    { geo: fork, pos: [0.12, 0.14, 0.50] },
    { geo: tire, pos: [-0.21, 0.11, 0.16], rot: [0, 0, Math.PI / 2] },
    { geo: tire, pos: [0.21, 0.11, 0.16], rot: [0, 0, Math.PI / 2] },
    { geo: tire, pos: [-0.21, 0.11, -0.24], rot: [0, 0, Math.PI / 2] },
    { geo: tire, pos: [0.21, 0.11, -0.24], rot: [0, 0, Math.PI / 2] },
  ]);
  post.dispose();
  roof.dispose();
  mast.dispose();
  fork.dispose();
  tire.dispose();

  const pallet = new THREE.BoxGeometry(0.36, 0.24, 0.36);
  pallet.translate(0, 0.28, 0.50);

  return { bodyGeo, frameGeo, pallet };
}

const _pObj = new THREE.Object3D();

/**
 * Animated Orange Apron Forklifts working at Warehouse loading bays (WH-01 to WH-05)
 * only when a truck is actively docked or idling gently at the apron.
 */
export function PortPeople3D() {
  const forkGeos = useMemo(() => getSharedForkliftGeos(), []);

  const forklifts = useMemo(
    () =>
      STEP2_WAREHOUSES.map((wh, idx) => ({
        whId: wh.id,
        whX: wh.xCenter,
        whZ: wh.zCenter,
        bayZ: idx % 2 === 0 ? -2.8 : 2.8,
        phase: idx * 0.21,
      })),
    []
  );

  const forkBodyRef = useRef<THREE.InstancedMesh>(null);
  const forkFrameRef = useRef<THREE.InstancedMesh>(null);
  const forkPalletRef = useRef<THREE.InstancedMesh>(null);

  useFrame((state) => {
    const t = state.clock.elapsedTime;

    for (let i = 0; i < forklifts.length; i++) {
      const f = forklifts[i];
      const act = liveWarehouseActivity.get(f.whId);
      const isActive = Boolean(act?.active);
      const u = isActive ? act!.progress : 0;
      const shuttle = isActive ? Math.sin(u * Math.PI) : 0;
      const lx = f.whX - 4.15 - shuttle * 1.65;
      const lz = f.whZ + f.bayZ;
      const facing = isActive && u >= 0.5 ? Math.PI / 2 : -Math.PI / 2;

      _pObj.position.set(lx, PAD_Y + 0.28, lz);
      _pObj.rotation.set(0, facing, 0);
      _pObj.scale.setScalar(1);
      _pObj.updateMatrix();
      forkBodyRef.current?.setMatrixAt(i, _pObj.matrix);
      forkFrameRef.current?.setMatrixAt(i, _pObj.matrix);

      // Carry cargo pallet smoothly while active
      const carryPallet = isActive && ((act!.mode === 'PICK' && u > 0.15) || (act!.mode !== 'PICK' && u < 0.85));
      _pObj.scale.setScalar(carryPallet ? 1 : 0);
      _pObj.updateMatrix();
      forkPalletRef.current?.setMatrixAt(i, _pObj.matrix);
    }

    // Subtle idle heartbeat for visual reference when warehouse has crates
    void t;

    [forkBodyRef, forkFrameRef, forkPalletRef].forEach((r) => {
      if (r.current) r.current.instanceMatrix.needsUpdate = true;
    });
  });

  return (
    <group name="WarehouseApronForklifts">
      {/* 5 Animated Orange Dockside Forklifts + Pallets */}
      <instancedMesh ref={forkBodyRef} geometry={forkGeos.bodyGeo} args={[undefined, undefined, forklifts.length]} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#F97316" roughness={0.45} metalness={0.25} />
      </instancedMesh>
      <instancedMesh ref={forkFrameRef} geometry={forkGeos.frameGeo} args={[undefined, undefined, forklifts.length]} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#1E293B" roughness={0.6} metalness={0.45} />
      </instancedMesh>
      <instancedMesh ref={forkPalletRef} geometry={forkGeos.pallet} args={[undefined, undefined, forklifts.length]} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#D4A373" roughness={0.82} />
      </instancedMesh>
    </group>
  );
}
