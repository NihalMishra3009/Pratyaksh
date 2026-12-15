import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { localToWorldXZ, usePortStore } from '../../store/usePortStore';
import { liveVesselPoses } from './step3/Step3Ships';

function createLightPoolTexture(colorHex: string): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const col = new THREE.Color(colorHex);
  const r = Math.round(col.r * 255);
  const g = Math.round(col.g * 255);
  const b = Math.round(col.b * 255);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, `rgba(${r}, ${g}, ${b}, 0.58)`);
  grad.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, 0.24)`);
  grad.addColorStop(1.0, `rgba(${r}, ${g}, ${b}, 0.0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const _nObj = new THREE.Object3D();
const _bCol = new THREE.Color();

export function NightLighting3D() {
  const warmPoolTex = useMemo(() => createLightPoolTexture('#fde68a'), []);
  const amberPoolTex = useMemo(() => createLightPoolTexture('#fbbf24'), []);

  // Streetlight poles + lamps along Central Blvd (X=33), Feeder (X=39.5), SH-54, NH-4B & bridges
  const { streetLamps, yardFloodPools, craneSpireBeacons, craneApronPools, whGlowPositions } =
    useMemo(() => {
      const lamps: [number, number, number][] = [];
      for (let z = -70; z <= 95; z += 16) {
        lamps.push([31.0, 0.5, z], [35.0, 0.5, z + 8], [39.5, 0.5, z]);
      }
      // Bridges & coastal road lamps
      [-67, -55, -34, -12, 12, 34].forEach((z) => lamps.push([-16, 0.65, z], [-4.2, 0.5, z]));
      [
        [-21, 0.65, 50],
        [-28, 0.65, 77],
        [-47, 0.68, 129],
        [45, 0.5, 114],
        [72, 0.5, 136],
        [125, 0.5, 178],
        [38, 0.5, 150],
        [35, 0.5, 195],
      ].forEach(([x, y, z]) => lamps.push([x, y, z]));

      const pools: [number, number, number, number][] = [];
      [-61, -35, -3, 30, 62].forEach((mz) => {
        pools.push([2.45, 0.52, mz, 21], [18.90, 0.52, mz, 21]);
      });
      // Tank Farm & Admin Plaza warm pools
      pools.push([52, 0.54, 82, 22], [118, 0.58, -46, 28]);
      // BMCT stadium light pools
      const bc = Math.cos(-0.35);
      const bs = Math.sin(-0.35);
      [-28, 0, 28].forEach((lz) => {
        pools.push([-78 + 4 * bc + lz * bs, 0.72, 149 - 4 * bs + lz * bc, 26]);
      });

      // Red aviation warning beacons atop all 9 Dock STS cranes + 4 BMCT STS cranes + 8 yard masts
      const beacons: { x: number; y: number; z: number; phase: number }[] = [];
      const storeCranes = usePortStore.getState().cranes;
      storeCranes.forEach((c, idx) => {
        const sy = c.sizeClass === 'BIG' ? 1.0 : 0.72;
        const baseY = c.dockId === 'DOCK-06' ? 0.58 : 0.62;
        beacons.push({ x: c.x, y: baseY + 7.65 * sy, z: c.z, phase: idx * 0.7 });
      });
      [-30, -10, 10, 30].forEach((lz, i) => {
        const [bx, bz] = localToWorldXZ(-78, 149, -0.35, -12.325, lz);
        beacons.push({ x: bx, y: 0.68 + 7.65 * 1.04, z: bz, phase: (i + 3) * 0.9 });
      });
      [-64, -8, 56].forEach((mz, i) => {
        beacons.push({ x: -5.2, y: 4.95, z: mz, phase: i * 1.1 });
        beacons.push({ x: 25.2, y: 4.95, z: mz, phase: i * 1.4 });
      });

      const cranePools = [
        ...storeCranes.map((c) => ({
          x: c.x,
          y: c.dockId === 'DOCK-06' ? 0.61 : 0.65,
          z: c.z,
        })),
        ...[-30, -10, 10, 30].map((lz) => {
          const [cx, cz] = localToWorldXZ(-78, 149, -0.35, -9.5, lz);
          return { x: cx, y: 0.71, z: cz };
        }),
      ];

      const whGlows = usePortStore.getState().warehouses.map((w) => [w.xCenter, 0.9, w.zCenter] as [number, number, number]);

      return {
        streetLamps: lamps,
        yardFloodPools: pools,
        craneSpireBeacons: beacons,
        craneApronPools: cranePools,
        whGlowPositions: whGlows,
      };
    }, []);

  const lampPostRef = useRef<THREE.InstancedMesh>(null);
  const lampHeadRef = useRef<THREE.InstancedMesh>(null);
  const streetPoolRef = useRef<THREE.InstancedMesh>(null);
  const floodPoolRef = useRef<THREE.InstancedMesh>(null);
  const cranePoolRef = useRef<THREE.InstancedMesh>(null);
  const whGlowRef = useRef<THREE.InstancedMesh>(null);
  const beaconRef = useRef<THREE.InstancedMesh>(null);

  const navPortRef = useRef<THREE.InstancedMesh>(null);
  const navStbdRef = useRef<THREE.InstancedMesh>(null);
  const navMastRef = useRef<THREE.InstancedMesh>(null);
  const shipCabinRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    if (lampPostRef.current && lampHeadRef.current && streetPoolRef.current) {
      streetLamps.forEach(([x, y, z], i) => {
        _nObj.position.set(x, y + 1.05, z);
        _nObj.rotation.set(0, 0, 0);
        _nObj.scale.setScalar(1);
        _nObj.updateMatrix();
        lampPostRef.current!.setMatrixAt(i, _nObj.matrix);

        _nObj.position.set(x, y + 2.15, z);
        _nObj.updateMatrix();
        lampHeadRef.current!.setMatrixAt(i, _nObj.matrix);

        _nObj.position.set(x, y + 0.04, z);
        _nObj.rotation.set(-Math.PI / 2, 0, 0);
        _nObj.scale.set(9.5, 9.5, 1);
        _nObj.updateMatrix();
        streetPoolRef.current!.setMatrixAt(i, _nObj.matrix);
      });
      [lampPostRef, lampHeadRef, streetPoolRef].forEach((r) => {
        if (r.current) {
          r.current.instanceMatrix.needsUpdate = true;
          r.current.matrixAutoUpdate = false;
        }
      });
    }

    if (floodPoolRef.current) {
      yardFloodPools.forEach(([x, y, z, rad], i) => {
        _nObj.position.set(x, y, z);
        _nObj.rotation.set(-Math.PI / 2, 0, 0);
        _nObj.scale.set(rad, rad, 1);
        _nObj.updateMatrix();
        floodPoolRef.current!.setMatrixAt(i, _nObj.matrix);
      });
      floodPoolRef.current.instanceMatrix.needsUpdate = true;
      floodPoolRef.current.matrixAutoUpdate = false;
    }

    if (cranePoolRef.current) {
      craneApronPools.forEach(({ x, y, z }, i) => {
        _nObj.position.set(x, y, z);
        _nObj.rotation.set(-Math.PI / 2, 0, 0);
        _nObj.scale.set(13, 13, 1);
        _nObj.updateMatrix();
        cranePoolRef.current!.setMatrixAt(i, _nObj.matrix);
      });
      cranePoolRef.current.instanceMatrix.needsUpdate = true;
      cranePoolRef.current.matrixAutoUpdate = false;
    }

    if (whGlowRef.current) {
      whGlowPositions.forEach(([x, y, z], i) => {
        _nObj.position.set(x - 3.9, y + 0.4, z);
        _nObj.rotation.set(0, 0, 0);
        _nObj.scale.setScalar(1);
        _nObj.updateMatrix();
        whGlowRef.current!.setMatrixAt(i, _nObj.matrix);
      });
      whGlowRef.current.instanceMatrix.needsUpdate = true;
      whGlowRef.current.matrixAutoUpdate = false;
    }
  }, [streetLamps, yardFloodPools, craneApronPools, whGlowPositions]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;

    // Blinking red aviation warning LEDs
    if (beaconRef.current) {
      for (let i = 0; i < craneSpireBeacons.length; i++) {
        const b = craneSpireBeacons[i];
        const on = Math.sin(t * 3.4 + b.phase) > -0.15;
        _nObj.position.set(b.x, b.y, b.z);
        _nObj.rotation.set(0, 0, 0);
        _nObj.scale.setScalar(on ? 1.1 : 0.25);
        _nObj.updateMatrix();
        beaconRef.current.setMatrixAt(i, _nObj.matrix);
        _bCol.set(on ? '#ff2d2d' : '#450a0a');
        beaconRef.current.setColorAt(i, _bCol);
      }
      beaconRef.current.instanceMatrix.needsUpdate = true;
      if (beaconRef.current.instanceColor) beaconRef.current.instanceColor.needsUpdate = true;
    }

    // Dynamic ship Port (Red), Starboard (Green), Masthead (White) lights & lit bridge windows
    const entries = Array.from(liveVesselPoses.entries());
    const maxShips = Math.min(entries.length, 16);
    for (let i = 0; i < 16; i++) {
      if (i >= maxShips) {
        _nObj.position.set(0, -30, 0);
        _nObj.scale.setScalar(0);
        _nObj.updateMatrix();
        navPortRef.current?.setMatrixAt(i, _nObj.matrix);
        navStbdRef.current?.setMatrixAt(i, _nObj.matrix);
        navMastRef.current?.setMatrixAt(i, _nObj.matrix);
        shipCabinRef.current?.setMatrixAt(i, _nObj.matrix);
        continue;
      }
      const [vid, pose] = entries[i];
      const isSmall = vid === 'V-04' || vid === 'V-05' || vid === 'V-06' || vid === 'CH-03';
      const halfL = isSmall ? 6.75 : 11.75;
      const halfB = isSmall ? 1.3 : 2.0;
      const hullH = isSmall ? 1.25 : 1.75;
      const bridgeY = hullH + 0.5 + (isSmall ? 1.75 : 2.58);
      const bridgeZ = isSmall ? -halfL * 0.68 : -halfL * 0.42;
      const c = Math.cos(pose.rotY);
      const s = Math.sin(pose.rotY);

      // Port side bridge wing (Red)
      _nObj.position.set(pose.x - halfB * 0.9 * c + bridgeZ * s, pose.y + bridgeY + 0.2, pose.z + halfB * 0.9 * s + bridgeZ * c);
      _nObj.rotation.set(0, pose.rotY, 0);
      _nObj.scale.setScalar(1);
      _nObj.updateMatrix();
      navPortRef.current?.setMatrixAt(i, _nObj.matrix);

      // Starboard side bridge wing (Green)
      _nObj.position.set(pose.x + halfB * 0.9 * c + bridgeZ * s, pose.y + bridgeY + 0.2, pose.z - halfB * 0.9 * s + bridgeZ * c);
      _nObj.updateMatrix();
      navStbdRef.current?.setMatrixAt(i, _nObj.matrix);

      // Masthead white light
      _nObj.position.set(pose.x + bridgeZ * s, pose.y + bridgeY + (isSmall ? 1.25 : 1.65), pose.z + bridgeZ * c);
      _nObj.updateMatrix();
      navMastRef.current?.setMatrixAt(i, _nObj.matrix);

      // Warm lit bridge cabin window band
      _nObj.position.set(pose.x + (bridgeZ + 0.1) * s, pose.y + bridgeY, pose.z + (bridgeZ + 0.1) * c);
      _nObj.scale.set(halfB * 2.15, 1, 1);
      _nObj.updateMatrix();
      shipCabinRef.current?.setMatrixAt(i, _nObj.matrix);
    }

    [navPortRef, navStbdRef, navMastRef, shipCabinRef].forEach((r) => {
      if (r.current) r.current.instanceMatrix.needsUpdate = true;
    });
  });

  return (
    <group name="NightLightingLayer">
      {/* Real Atmospheric Night Light Pools over Open Yard, Warehouses & BMCT */}
      <pointLight position={[8, 22, -16]} color="#fef08a" intensity={120} distance={110} decay={1.4} />
      <pointLight position={[50, 18, -4]} color="#fde68a" intensity={95} distance={90} decay={1.4} />
      <pointLight position={[-76, 20, 148]} color="#fef08a" intensity={115} distance={105} decay={1.4} />
      <pointLight position={[-28, 18, -20]} color="#dbeafe" intensity={90} distance={95} decay={1.4} />

      {/* Streetlamp Poles & Glowing Emissive Heads */}
      <instancedMesh ref={lampPostRef} args={[undefined, undefined, streetLamps.length]}>
        <cylinderGeometry args={[0.04, 0.06, 2.1, 5]} />
        <meshStandardMaterial color="#334155" roughness={0.6} />
      </instancedMesh>
      <instancedMesh ref={lampHeadRef} args={[undefined, undefined, streetLamps.length]}>
        <sphereGeometry args={[0.16, 6, 6]} />
        <meshStandardMaterial color="#fef08a" emissive="#fbbf24" emissiveIntensity={2.8} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={streetPoolRef} args={[undefined, undefined, streetLamps.length]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={amberPoolTex} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </instancedMesh>

      {/* High-Mast Yard Stadium & Crane Apron Ground Light Pools */}
      <instancedMesh ref={floodPoolRef} args={[undefined, undefined, yardFloodPools.length]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={warmPoolTex} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </instancedMesh>
      <instancedMesh ref={cranePoolRef} args={[undefined, undefined, craneApronPools.length]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={warmPoolTex} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </instancedMesh>

      {/* Warehouse Illuminated Loading Bay Strips */}
      <instancedMesh ref={whGlowRef} args={[undefined, undefined, whGlowPositions.length]}>
        <boxGeometry args={[0.25, 0.65, 13.8]} />
        <meshStandardMaterial color="#fef08a" emissive="#fbbf24" emissiveIntensity={2.2} toneMapped={false} />
      </instancedMesh>

      {/* Blinking Red Crane & Floodlight Mast Aviation Beacons */}
      <instancedMesh ref={beaconRef} args={[undefined, undefined, craneSpireBeacons.length]}>
        <sphereGeometry args={[0.18, 6, 6]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>

      {/* Vessel Port (Red), Starboard (Green), Masthead (White) Nav Lights & Lit Bridge Windows */}
      <instancedMesh ref={navPortRef} args={[undefined, undefined, 16]}>
        <sphereGeometry args={[0.16, 6, 6]} />
        <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={3.0} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={navStbdRef} args={[undefined, undefined, 16]}>
        <sphereGeometry args={[0.16, 6, 6]} />
        <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={3.0} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={navMastRef} args={[undefined, undefined, 16]}>
        <sphereGeometry args={[0.18, 6, 6]} />
        <meshStandardMaterial color="#ffffff" emissive="#f8fafc" emissiveIntensity={3.0} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={shipCabinRef} args={[undefined, undefined, 16]}>
        <boxGeometry args={[1.08, 0.24, 1.32]} />
        <meshStandardMaterial color="#fef08a" emissive="#facc15" emissiveIntensity={2.0} toneMapped={false} />
      </instancedMesh>
    </group>
  );
}
