import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore } from '../../store/usePortStore';
import { WEATHER_PRESETS } from '../../simulation/weatherConfig';
import { PORT_BRIDGE_RUNS } from './base/JnpaBaseMap';
import {
  BMCT_CENTER_X,
  BMCT_CENTER_Z,
  BMCT_ROT_Y,
  BMCT_SLAB_LOCAL,
  BMCT_STS_CRANE_POSITIONS,
  BMCT_TOP_Y,
  bmctToWorld,
  BPCL_JETTY_RECT,
} from '../../simulation/bmctLayout';
import { liveVesselPoses } from './step3/Step3Ships';

const COASTLINE_PTS: [number, number][] = [
  [-8, -72],
  [-8, 6],
  [-13, 8],
  [-13, 38],
  [-8, 42],
  [-10, 62],
  [-18, 86],
  [-26, 94],
  [-28, 128],
  [-42, 168],
  [-50, 210],
  [-64, 340],
];

function westShorelineX(z: number): number {
  if (z <= COASTLINE_PTS[0][1]) return COASTLINE_PTS[0][0];
  for (let i = 0; i < COASTLINE_PTS.length - 1; i++) {
    const [x0, z0] = COASTLINE_PTS[i];
    const [x1, z1] = COASTLINE_PTS[i + 1];
    if (z >= z0 && z <= z1) {
      const t = (z - z0) / (z1 - z0 || 1);
      return x0 + (x1 - x0) * t;
    }
  }
  return COASTLINE_PTS[COASTLINE_PTS.length - 1][0];
}

function distSegXZ(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq)) : 0;
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

/** Mandatory solid-surface validator: rejects any lamp or ground pool over open ocean water */
function isValidLampSpot(x: number, z: number): boolean {
  // 1. Mainland polygon (with 1.0u dry setback inside shoreline)
  if (z >= -71 && z <= 320 && x >= westShorelineX(z) + 1.0) {
    return true;
  }
  // 2. Registered offshore piers
  // North straight piers (-28, -61 / -24 / +24, halfW ~ 12)
  if (x >= -40 && x <= -16 && z >= -74 && z <= 48) {
    if (z <= -48.5 || (z >= -45.5 && z <= -2.5) || z >= 0.5) return true;
  }
  // GTI angled pier (-40, 69, rotY=-0.35, len=45, w=24)
  {
    const dx = x - -40;
    const dz = z - 69;
    const c = Math.cos(-0.35);
    const s = Math.sin(-0.35);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    if (Math.abs(lx) <= 11.8 && Math.abs(lz) <= 22.3) return true;
  }
  // BPCL liquid jetty
  if (
    x >= BPCL_JETTY_RECT.x0 + 0.3 &&
    x <= BPCL_JETTY_RECT.x0 + BPCL_JETTY_RECT.w - 0.3 &&
    z >= BPCL_JETTY_RECT.z0 + 0.3 &&
    z <= BPCL_JETTY_RECT.z0 + BPCL_JETTY_RECT.l - 0.3
  ) {
    return true;
  }
  // BMCT rotated terminal slab
  {
    const dx = x - BMCT_CENTER_X;
    const dz = z - BMCT_CENTER_Z;
    const c = Math.cos(BMCT_ROT_Y);
    const s = Math.sin(BMCT_ROT_Y);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    if (
      lx >= BMCT_SLAB_LOCAL.minLx + 0.4 &&
      lx <= BMCT_SLAB_LOCAL.maxLx - 0.4 &&
      lz >= BMCT_SLAB_LOCAL.minLz + 0.4 &&
      lz <= BMCT_SLAB_LOCAL.maxLz - 0.4
    ) {
      return true;
    }
  }
  // 3. Concrete approach bridge decks (strictly within bridge parapet edge)
  for (let i = 0; i < PORT_BRIDGE_RUNS.length; i++) {
    const b = PORT_BRIDGE_RUNS[i];
    for (let s = 0; s < b.pts.length - 1; s++) {
      if (distSegXZ(x, z, b.pts[s][0], b.pts[s][1], b.pts[s + 1][0], b.pts[s + 1][1]) <= b.w * 0.5 - 0.12) {
        return true;
      }
    }
  }
  return false;
}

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
  grad.addColorStop(0.0, `rgba(${r}, ${g}, ${b}, 0.34)`);
  grad.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, 0.14)`);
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
  const nightMode = usePortStore((s) => s.nightMode);
  const weatherMode = usePortStore((s) => s.weatherMode);
  const isDayLowVis = !nightMode && WEATHER_PRESETS[weatherMode].lowVisibilityLights;
  const warmPoolTex = useMemo(() => createLightPoolTexture('#fde68a'), []);
  const amberPoolTex = useMemo(() => createLightPoolTexture('#fbbf24'), []);

  // Streetlight poles + lamps along Central Blvd (X=33), Feeder (X=39.5), SH-54, NH-4B & bridges
  const { streetLamps, yardFloodPools, craneSpireBeacons, craneApronPools, whGlowPositions } =
    useMemo(() => {
      // Streetlight poles + lamps along Unified Port Arterial curbs (X=27.95, X=37.25), Service curb (X=42.2) & bridges
      const lamps: [number, number, number][] = [];
      for (let z = -66; z <= 90; z += 16) {
        lamps.push([27.95, 0.55, z], [37.25, 0.55, z + 8], [42.2, 0.55, z]);
      }
      // Bridge parapet & solid pier edge lamps (validated against bridge decks & solid land)
      for (const b of PORT_BRIDGE_RUNS) {
        const p0 = b.pts[0];
        const p1 = b.pts[b.pts.length - 1];
        const dx = p1[0] - p0[0];
        const dz = p1[1] - p0[1];
        const len = Math.hypot(dx, dz) || 1;
        const rx = -dz / len;
        const rz = dx / len;
        const edgeOff = Math.max(0.4, b.w * 0.5 - 0.28);
        const mx = (p0[0] + p1[0]) * 0.5 + rx * edgeOff;
        const mz = (p0[1] + p1[1]) * 0.5 + rz * edgeOff;
        lamps.push([mx, 0.665, mz]);
      }
      // Pier quay apron lamps on solid pier decks + mainland highway verges
      [
        [-21.5, 0.62, -62],
        [-21.5, 0.62, -24],
        [-21.5, 0.62, 24],
        [-33.5, 0.62, 69],
        [-4.2, 0.55, -55],
        [-4.2, 0.55, -34],
        [-4.2, 0.55, -12],
        [-4.2, 0.55, 12],
        [-4.2, 0.55, 34],
        [45, 0.55, 114],
        [72, 0.55, 136],
        [125, 0.55, 178],
        [38, 0.55, 150],
        [35, 0.55, 195],
      ].forEach(([x, y, z]) => lamps.push([x, y, z]));
      // BMCT road & quay deck lamps
      [-28, 0, 28].forEach((lz) => {
        const [wx, wz] = bmctToWorld(-14.8, lz);
        lamps.push([wx, BMCT_TOP_Y, wz]);
      });

      const validLamps = lamps.filter(([x, , z]) => isValidLampSpot(x, z));

      const pools: [number, number, number, number][] = [];
      [-61, -35, -3, 30, 62].forEach((mz) => {
        pools.push([2.45, 0.56, mz, 21], [18.9, 0.56, mz, 21]);
      });
      // Tank Farm & Admin Plaza warm pools
      pools.push([52, 0.57, 82, 22], [118, 0.58, -46, 28]);
      // BMCT stadium light pools centered inside updated BMCT slab
      [-28, 0, 28].forEach((lz) => {
        const [wx, wz] = bmctToWorld(4, lz);
        pools.push([wx, BMCT_TOP_Y + 0.04, wz, 24]);
      });
      const validPools = pools.filter(([x, , z]) => isValidLampSpot(x, z));

      // Red aviation warning beacons atop all 9 Dock STS cranes + 4 BMCT STS cranes + 8 yard masts
      const beacons: { x: number; y: number; z: number; phase: number }[] = [];
      const storeCranes = usePortStore.getState().cranes;
      storeCranes.forEach((c, idx) => {
        const sy = c.sizeClass === 'BIG' ? 1.0 : 0.72;
        const baseY = c.dockId === 'DOCK-06' ? 0.58 : 0.62;
        beacons.push({ x: c.x, y: baseY + 7.65 * sy, z: c.z, phase: idx * 0.7 });
      });
      BMCT_STS_CRANE_POSITIONS.forEach((c, i) => {
        const [bx, bz] = bmctToWorld(-24.5, c.lz);
        beacons.push({ x: bx, y: BMCT_TOP_Y + 7.65 * 1.04, z: bz, phase: (i + 3) * 0.9 });
      });
      [-64, -8, 56].forEach((mz, i) => {
        beacons.push({ x: -5.2, y: 4.95, z: mz, phase: i * 1.1 });
        beacons.push({ x: 25.2, y: 4.95, z: mz, phase: i * 1.4 });
      });

      const cranePools = [
        ...storeCranes.map((c) => ({
          x: c.x,
          y: c.dockId === 'DOCK-06' ? 0.62 : 0.65,
          z: c.z,
        })),
        ...BMCT_STS_CRANE_POSITIONS.map((c) => {
          const [cx, cz] = bmctToWorld(-19.5, c.lz);
          return { x: cx, y: BMCT_TOP_Y + 0.04, z: cz };
        }),
      ].filter((p) => isValidLampSpot(p.x, p.z));

      const whGlows = usePortStore.getState().warehouses.map((w) => [w.xCenter, 0.9, w.zCenter] as [number, number, number]);

      return {
        streetLamps: validLamps,
        yardFloodPools: validPools,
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

  const poolOpacity = isDayLowVis ? 0.34 : 0.92;
  const pointScale = isDayLowVis ? 0.42 : 1.0;

  return (
    <group name="NightLightingLayer">
      {/* Real Atmospheric Night Light Pools over Open Yard, Warehouses & BMCT */}
      <pointLight position={[8, 22, -16]} color="#fef08a" intensity={120 * pointScale} distance={110} decay={1.4} />
      <pointLight position={[50, 18, -4]} color="#fde68a" intensity={95 * pointScale} distance={90} decay={1.4} />
      <pointLight position={[-76, 20, 148]} color="#fef08a" intensity={115 * pointScale} distance={105} decay={1.4} />
      <pointLight position={[-28, 18, -20]} color="#dbeafe" intensity={90 * pointScale} distance={95} decay={1.4} />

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
        <meshBasicMaterial map={amberPoolTex} transparent opacity={poolOpacity} depthWrite={false} blending={THREE.AdditiveBlending} />
      </instancedMesh>

      {/* High-Mast Yard Stadium & Crane Apron Ground Light Pools */}
      <instancedMesh ref={floodPoolRef} args={[undefined, undefined, yardFloodPools.length]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={warmPoolTex} transparent opacity={poolOpacity} depthWrite={false} blending={THREE.AdditiveBlending} />
      </instancedMesh>
      <instancedMesh ref={cranePoolRef} args={[undefined, undefined, craneApronPools.length]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={warmPoolTex} transparent opacity={poolOpacity} depthWrite={false} blending={THREE.AdditiveBlending} />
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
