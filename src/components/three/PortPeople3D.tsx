import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { buildMergedGeometry } from '../../utils/geoHelpers';
import {
  getManagerShirtTexture,
  getSafetyVestTexture,
  getWorkTrousersTexture,
} from '../../utils/pbrTextures';
import { STEP2_WAREHOUSES } from './step2/Step2Warehouses';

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

let cachedHumanGeos: {
  leg: THREE.BufferGeometry;
  torso: THREE.BufferGeometry;
  hat: THREE.BufferGeometry;
  board: THREE.BufferGeometry;
} | null = null;

/** Shared articulated port worker / manager silhouette (twin boots+legs, shouldered arms+torso, peaked hardhat) */
export function getSharedHumanWorkerGeos() {
  if (cachedHumanGeos) return cachedHumanGeos;

  const legL = new THREE.CylinderGeometry(0.032, 0.030, 0.25, 6);
  const boot = new THREE.BoxGeometry(0.055, 0.05, 0.095);
  const leg = buildMergedGeometry([
    { geo: legL, pos: [-0.042, 0.015, 0] },
    { geo: legL, pos: [0.042, 0.015, 0] },
    { geo: boot, pos: [-0.042, -0.115, 0.015] },
    { geo: boot, pos: [0.042, -0.115, 0.015] },
  ]);
  legL.dispose();
  boot.dispose();

  const chest = new THREE.BoxGeometry(0.18, 0.24, 0.11);
  const arm = new THREE.CylinderGeometry(0.028, 0.025, 0.21, 6);
  const torso = buildMergedGeometry([
    { geo: chest, pos: [0, 0, 0] },
    { geo: arm, pos: [-0.115, -0.01, 0.01], rot: [0.14, 0, 0.14] },
    { geo: arm, pos: [0.115, -0.01, 0.01], rot: [0.14, 0, -0.14] },
  ]);
  chest.dispose();
  arm.dispose();

  const head = new THREE.SphereGeometry(0.052, 8, 6);
  const dome = new THREE.SphereGeometry(0.066, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const brim = new THREE.BoxGeometry(0.115, 0.016, 0.055);
  const hat = buildMergedGeometry([
    { geo: head, pos: [0, -0.02, 0] },
    { geo: dome, pos: [0, 0.01, 0] },
    { geo: brim, pos: [0, 0.012, 0.055] },
  ]);
  head.dispose();
  dome.dispose();
  brim.dispose();

  const board = new THREE.BoxGeometry(0.11, 0.02, 0.15);
  cachedHumanGeos = { leg, torso, hat, board };
  return cachedHumanGeos;
}

const _pObj = new THREE.Object3D();

/**
 * Animated Warehouse Managers (white/blue shirts + clipboards), Cargo Workers (high-vis vests + hardhats),
 * and Orange Apron Forklifts working actively across all 5 Spaced Warehouses (WH-01 to WH-05).
 */
export function PortPeople3D() {
  const forkGeos = useMemo(() => getSharedForkliftGeos(), []);
  const personGeos = useMemo(() => getSharedHumanWorkerGeos(), []);
  const vestPbr = useMemo(() => getSafetyVestTexture(), []);
  const shirtTex = useMemo(() => getManagerShirtTexture(), []);
  const trousersTex = useMemo(() => getWorkTrousersTexture(), []);

  // 5 Warehouse Managers (strictly on elevated dock platform) + 15 Loading Apron Cargo Workers
  const { managers, workers, forklifts } = useMemo(() => {
    const mgrs = STEP2_WAREHOUSES.map((wh, idx) => ({
      x: wh.xCenter - 4.18,
      z: wh.zCenter + 6.9,
      rotY: -1.45,
      phase: idx * 1.3,
    }));

    const wrks: { baseX: number; baseZ: number; spanZ: number; phase: number }[] = [];
    STEP2_WAREHOUSES.forEach((wh, wIdx) => {
      [-4.2, 0.0, 4.2].forEach((oz, k) => {
        wrks.push({
          baseX: wh.xCenter - 4.32,
          baseZ: wh.zCenter + oz,
          spanZ: 1.3,
          phase: wIdx * 1.7 + k * 2.1,
        });
      });
    });

    const fls = STEP2_WAREHOUSES.map((wh, idx) => ({
      whX: wh.xCenter,
      whZ: wh.zCenter,
      bayZ: idx % 2 === 0 ? -2.8 : 2.8,
      phase: idx * 0.21,
    }));

    return { managers: mgrs, workers: wrks, forklifts: fls };
  }, []);

  const mgrLegRef = useRef<THREE.InstancedMesh>(null);
  const mgrTorsoRef = useRef<THREE.InstancedMesh>(null);
  const mgrHatRef = useRef<THREE.InstancedMesh>(null);
  const mgrBoardRef = useRef<THREE.InstancedMesh>(null);

  const wrkLegRef = useRef<THREE.InstancedMesh>(null);
  const wrkVestRef = useRef<THREE.InstancedMesh>(null);
  const wrkHatRef = useRef<THREE.InstancedMesh>(null);

  const forkBodyRef = useRef<THREE.InstancedMesh>(null);
  const forkFrameRef = useRef<THREE.InstancedMesh>(null);
  const forkPalletRef = useRef<THREE.InstancedMesh>(null);

  useFrame((state) => {
    const t = state.clock.elapsedTime;

    // 5 Warehouse Managers gesturing & inspecting bays with clipboards
    for (let i = 0; i < managers.length; i++) {
      const m = managers[i];
      const yaw = m.rotY + Math.sin(t * 0.8 + m.phase) * 0.45;
      const bob = Math.abs(Math.sin(t * 2.1 + m.phase)) * 0.015;

      _pObj.position.set(m.x, PAD_Y + 0.40 + 0.14, m.z);
      _pObj.rotation.set(0, yaw, 0);
      _pObj.scale.setScalar(1);
      _pObj.updateMatrix();
      mgrLegRef.current?.setMatrixAt(i, _pObj.matrix);

      _pObj.position.set(m.x, PAD_Y + 0.40 + 0.35 + bob, m.z);
      _pObj.updateMatrix();
      mgrTorsoRef.current?.setMatrixAt(i, _pObj.matrix);

      _pObj.position.set(m.x, PAD_Y + 0.40 + 0.53 + bob, m.z);
      _pObj.updateMatrix();
      mgrHatRef.current?.setMatrixAt(i, _pObj.matrix);

      // Clipboard held out forward
      _pObj.position.set(m.x + Math.sin(yaw) * 0.16, PAD_Y + 0.40 + 0.33 + bob, m.z + Math.cos(yaw) * 0.16);
      _pObj.rotation.set(-0.22, yaw, 0);
      _pObj.updateMatrix();
      mgrBoardRef.current?.setMatrixAt(i, _pObj.matrix);
    }

    // 15 Loading Apron Cargo Workers pacing dock platforms
    for (let i = 0; i < workers.length; i++) {
      const w = workers[i];
      const u = t * 0.30 + w.phase;
      const pz = w.baseZ + Math.sin(u) * w.spanZ;
      const yaw = Math.cos(u) >= 0 ? 0 : Math.PI;
      const stride = Math.abs(Math.sin(t * 3.2 + w.phase)) * 0.022;

      _pObj.position.set(w.baseX, PAD_Y + 0.40 + 0.14, pz);
      _pObj.rotation.set(0, yaw, 0);
      _pObj.scale.setScalar(1);
      _pObj.updateMatrix();
      wrkLegRef.current?.setMatrixAt(i, _pObj.matrix);

      _pObj.position.set(w.baseX, PAD_Y + 0.40 + 0.35 + stride, pz);
      _pObj.updateMatrix();
      wrkVestRef.current?.setMatrixAt(i, _pObj.matrix);

      _pObj.position.set(w.baseX, PAD_Y + 0.40 + 0.52 + stride, pz);
      _pObj.updateMatrix();
      wrkHatRef.current?.setMatrixAt(i, _pObj.matrix);
    }

    // 5 Orange Forklifts shuttling pallets slowly between semi-trucks & open warehouse bays
    for (let i = 0; i < forklifts.length; i++) {
      const f = forklifts[i];
      const u = (t * 0.055 + f.phase) % 1;
      const shuttle = 0.5 - 0.5 * Math.cos(u * Math.PI * 2); // 0 (at bay) -> 1 (at dock apron) -> 0
      const lx = f.whX - 4.15 - shuttle * 1.45;
      const lz = f.whZ + f.bayZ;
      const facing = u < 0.5 ? -Math.PI / 2 : Math.PI / 2;

      _pObj.position.set(lx, PAD_Y + 0.28, lz);
      _pObj.rotation.set(0, facing, 0);
      _pObj.scale.setScalar(1);
      _pObj.updateMatrix();
      forkBodyRef.current?.setMatrixAt(i, _pObj.matrix);
      forkFrameRef.current?.setMatrixAt(i, _pObj.matrix);

      // Carry wooden cargo pallet on outbound trip to warehouse bay
      _pObj.scale.setScalar(u < 0.5 ? 1 : 0);
      _pObj.updateMatrix();
      forkPalletRef.current?.setMatrixAt(i, _pObj.matrix);
    }

    [
      mgrLegRef,
      mgrTorsoRef,
      mgrHatRef,
      mgrBoardRef,
      wrkLegRef,
      wrkVestRef,
      wrkHatRef,
      forkBodyRef,
      forkFrameRef,
      forkPalletRef,
    ].forEach((r) => {
      if (r.current) r.current.instanceMatrix.needsUpdate = true;
    });
  });

  return (
    <group name="WarehouseStaff-Managers-Forklifts">
      {/* 5 Warehouse Managers (PBR Uniform Shirts + Industrial Trousers + Clipboards) */}
      <instancedMesh ref={mgrLegRef} geometry={personGeos.leg} args={[undefined, undefined, managers.length]}>
        <meshStandardMaterial map={trousersTex} roughness={0.85} />
      </instancedMesh>
      <instancedMesh ref={mgrTorsoRef} geometry={personGeos.torso} args={[undefined, undefined, managers.length]}>
        <meshStandardMaterial map={shirtTex} roughness={0.55} />
      </instancedMesh>
      <instancedMesh ref={mgrHatRef} geometry={personGeos.hat} args={[undefined, undefined, managers.length]}>
        <meshStandardMaterial color="#FFFFFF" roughness={0.4} />
      </instancedMesh>
      <instancedMesh ref={mgrBoardRef} geometry={personGeos.board} args={[undefined, undefined, managers.length]}>
        <meshStandardMaterial color="#38BDF8" emissive="#0284C7" emissiveIntensity={0.45} />
      </instancedMesh>

      {/* 15 PBR High-Vis Warehouse Loading Bay Workers */}
      <instancedMesh ref={wrkLegRef} geometry={personGeos.leg} args={[undefined, undefined, workers.length]}>
        <meshStandardMaterial map={trousersTex} roughness={0.85} />
      </instancedMesh>
      <instancedMesh ref={wrkVestRef} geometry={personGeos.torso} args={[undefined, undefined, workers.length]}>
        <meshStandardMaterial
          map={vestPbr.map}
          bumpMap={vestPbr.bumpMap}
          bumpScale={0.03}
          roughnessMap={vestPbr.roughnessMap}
          roughness={0.58}
        />
      </instancedMesh>
      <instancedMesh ref={wrkHatRef} geometry={personGeos.hat} args={[undefined, undefined, workers.length]}>
        <meshStandardMaterial color="#FFFFFF" roughness={0.4} />
      </instancedMesh>

      {/* 5 Animated Orange Dockside Forklifts + Pallets */}
      <instancedMesh ref={forkBodyRef} geometry={forkGeos.bodyGeo} args={[undefined, undefined, forklifts.length]} castShadow>
        <meshStandardMaterial color="#F97316" roughness={0.45} metalness={0.25} />
      </instancedMesh>
      <instancedMesh ref={forkFrameRef} geometry={forkGeos.frameGeo} args={[undefined, undefined, forklifts.length]}>
        <meshStandardMaterial color="#1E293B" roughness={0.6} metalness={0.45} />
      </instancedMesh>
      <instancedMesh ref={forkPalletRef} geometry={forkGeos.pallet} args={[undefined, undefined, forklifts.length]}>
        <meshStandardMaterial color="#D4A373" roughness={0.82} />
      </instancedMesh>
    </group>
  );
}
