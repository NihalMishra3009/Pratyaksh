import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useShallow } from 'zustand/react/shallow';
import { localToWorldXZ, usePortStore, type DockStation } from '../../store/usePortStore';
import { buildMergedGeometry } from '../../utils/geoHelpers';
import {
  getContainerTextureSet,
  getShipHullTexture,
  type ContainerBrand,
} from '../../utils/pbrTextures';
import { SmartGLBModel, usePublicAssetAvailable } from './SmartGLBModel';

const DECK_BRANDS: ContainerBrand[] = ['tex', 'maersk', 'cmacgm', 'msc'];

const LINE_FOR_VESSEL: Record<string, string> = {
  'V-01': 'MSC',
  'V-02': 'MAERSK',
  'V-03': 'ONE',
  'V-04': 'JNPT',
  'V-05': 'CMA CGM',
  'V-06': 'MAERSK',
};

interface CompactVessel {
  id: string;
  name: string;
  sizeClass: 'BIG' | 'SMALL';
  status: string;
  x: number;
  z: number;
  rotY: number;
  seed: number;
}

interface ShipGeos {
  lowerAndBulb: THREE.BufferGeometry;
  upperHull: THREE.BufferGeometry;
  bridgeWhite: THREE.BufferGeometry;
  darkSteel: THREE.BufferGeometry;
  lifeboats: THREE.BufferGeometry;
  nameplates: THREE.BufferGeometry;
  radarY: number;
  radarZ: number;
}

const cachedShipGeos: Partial<Record<'BIG' | 'SMALL', ShipGeos>> = {};

function createHullGeometry(length: number, beam: number, height: number, flare = 1.0): THREE.ExtrudeGeometry {
  const halfL = length / 2;
  const halfB = (beam / 2) * flare;

  const shape = new THREE.Shape();
  shape.moveTo(-halfB * 0.72, halfL);
  shape.lineTo(halfB * 0.72, halfL);
  shape.bezierCurveTo(halfB * 0.98, halfL * 0.85, halfB, halfL * 0.60, halfB, halfL * 0.34);
  shape.lineTo(halfB, -halfL * 0.38);
  shape.bezierCurveTo(halfB * 0.96, -halfL * 0.68, halfB * 0.42, -halfL * 0.92, 0, -halfL);
  shape.bezierCurveTo(-halfB * 0.42, -halfL * 0.92, -halfB * 0.96, -halfL * 0.68, -halfB, -halfL * 0.38);
  shape.lineTo(-halfB, halfL * 0.34);
  shape.bezierCurveTo(-halfB, halfL * 0.60, -halfB * 0.98, halfL * 0.85, -halfB * 0.72, halfL);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.08,
    bevelThickness: 0.08,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

// GIS Scale (1 unit = 10 real meters): Big ship = 295m x 44m, Small feeder = 160m x 28m
function getSharedShipGeos(sizeClass: 'BIG' | 'SMALL'): ShipGeos {
  const existing = cachedShipGeos[sizeClass];
  if (existing) return existing;

  const isSmall = sizeClass === 'SMALL';
  const length = isSmall ? 16.0 : 29.5;
  const beam = isSmall ? 2.8 : 4.4;
  const hullHeight = isSmall ? 1.35 : 1.9;
  const halfL = length / 2;
  const halfB = beam / 2;

  const low = createHullGeometry(length, beam, 0.8, 0.96);
  const bulb = new THREE.SphereGeometry(isSmall ? 0.36 : 0.52, 10, 8);
  const lowerAndBulb = buildMergedGeometry([
    { geo: low, pos: [0, -0.25, 0] },
    { geo: bulb, pos: [0, 0.05, halfL - 0.15], scale: [0.85, 0.85, 2.3] },
  ]);
  low.dispose();
  bulb.dispose();

  const up = createHullGeometry(length, beam, hullHeight, 1.0);
  const upperHull = buildMergedGeometry([{ geo: up, pos: [0, 0.45, 0] }]);
  up.dispose();

  const bridgeZ = -halfL * 0.68;
  const b1 = new THREE.BoxGeometry(beam * 0.78, isSmall ? 1.8 : 2.6, isSmall ? 2.1 : 3.2);
  const b2 = new THREE.BoxGeometry(beam * 1.15, 0.52, 1.45);
  const mast = new THREE.CylinderGeometry(0.06, 0.12, 1.5, 6);
  const radarY = hullHeight + 0.55 + (isSmall ? 3.4 : 4.6);
  const radarZ = bridgeZ + 0.1;

  const bridgeWhite = buildMergedGeometry([
    { geo: b1, pos: [0, hullHeight + 0.55 + (isSmall ? 0.9 : 1.3), bridgeZ] },
    { geo: b2, pos: [0, hullHeight + 0.55 + (isSmall ? 2.0 : 2.9), bridgeZ + 0.12] },
    { geo: mast, pos: [0, hullHeight + 0.55 + (isSmall ? 2.9 : 4.0), bridgeZ + 0.1] },
  ]);
  b1.dispose();
  b2.dispose();
  mast.dispose();

  const deck = new THREE.BoxGeometry(beam * 0.9, 0.1, length * 0.74);
  const coaming = new THREE.BoxGeometry(beam * 0.82, 0.22, length * 0.58);
  const fc = new THREE.BoxGeometry(beam * 0.64, 0.34, length * 0.14);
  const winch = new THREE.CylinderGeometry(0.14, 0.14, 0.5, 6);
  const lash = new THREE.BoxGeometry(beam * 0.86, 0.58, 0.14);
  const glassFront = new THREE.BoxGeometry(beam * 0.84, 0.3, 0.08);
  const glassWrap = new THREE.BoxGeometry(beam * 1.17, 0.26, 1.1);
  const funnel = new THREE.BoxGeometry(0.85, 1.25, 1.1);
  const darkSteel = buildMergedGeometry([
    { geo: deck, pos: [0, hullHeight + 0.5, 0] },
    { geo: coaming, pos: [0, hullHeight + 0.62, 0.4] },
    { geo: fc, pos: [0, hullHeight + 0.68, halfL * 0.76] },
    { geo: winch, pos: [-beam * 0.16, hullHeight + 0.9, halfL * 0.78], rot: [0, 0, Math.PI / 2] },
    { geo: winch, pos: [beam * 0.16, hullHeight + 0.9, halfL * 0.78], rot: [0, 0, Math.PI / 2] },
    { geo: lash, pos: [0, hullHeight + 1.0, length * -0.14] },
    { geo: lash, pos: [0, hullHeight + 1.0, length * 0.06] },
    { geo: glassFront, pos: [0, hullHeight + 0.55 + (isSmall ? 2.0 : 2.9), bridgeZ + 0.85] },
    { geo: glassWrap, pos: [0, hullHeight + 0.55 + (isSmall ? 2.0 : 2.9), bridgeZ + 0.12] },
    { geo: funnel, pos: [0, hullHeight + 0.55 + (isSmall ? 2.5 : 3.5), bridgeZ - 0.95] },
  ]);
  deck.dispose();
  coaming.dispose();
  fc.dispose();
  winch.dispose();
  lash.dispose();
  glassFront.dispose();
  glassWrap.dispose();
  funnel.dispose();

  const lb = new THREE.CapsuleGeometry(isSmall ? 0.15 : 0.22, isSmall ? 0.65 : 0.95, 6, 8);
  const lifeboats = buildMergedGeometry([
    { geo: lb, pos: [-halfB * 0.84, hullHeight + 1.35, bridgeZ - 0.15], rot: [0.18, 0, 0] },
    { geo: lb, pos: [halfB * 0.84, hullHeight + 1.35, bridgeZ - 0.15], rot: [0.18, 0, 0] },
  ]);
  lb.dispose();

  const np = new THREE.PlaneGeometry(length * 0.58, hullHeight * 0.82);
  const nameplates = buildMergedGeometry([
    { geo: np, pos: [halfB + 0.04, hullHeight * 0.72, 0.5], rot: [0, Math.PI / 2, 0] },
    { geo: np, pos: [-halfB - 0.04, hullHeight * 0.72, 0.5], rot: [0, -Math.PI / 2, 0] },
  ]);
  np.dispose();

  const out: ShipGeos = { lowerAndBulb, upperHull, bridgeWhite, darkSteel, lifeboats, nameplates, radarY, radarZ };
  cachedShipGeos[sizeClass] = out;
  return out;
}

function SharedShipDeckContainers({ vessels }: { vessels: CompactVessel[] }) {
  const slotsByBrand = useMemo(() => {
    const map = new Map<ContainerBrand, { pos: [number, number, number]; rotY: number }[]>();
    DECK_BRANDS.forEach((b) => map.set(b, []));

    vessels.forEach((v, seed) => {
      const isSmall = v.sizeClass === 'SMALL';
      const length = isSmall ? 16.0 : 29.5;
      const beam = isSmall ? 2.8 : 4.4;
      const cols = isSmall ? 3 : 5;
      const bays = Math.floor((length * 0.56) / 1.48);
      const colSpacing = (beam - 0.7) / cols;
      const startX = -((cols - 1) * colSpacing) / 2;
      const startZ = -length * 0.24;

      for (let b = 0; b < bays; b++) {
        for (let c = 0; c < cols; c++) {
          const hash = Math.abs(Math.sin((b * 13 + c * 7 + (seed + 1) * 31) * 12.9898));
          const maxTiers = Math.max(1, Math.round((isSmall ? 2.0 : 3.0) + hash * 2.0));
          for (let t = 0; t < maxTiers; t++) {
            const brandIdx =
              Math.floor(Math.abs(Math.sin(b * 3.1 + c * 5.7 + t * 2.3 + seed + 1)) * DECK_BRANDS.length) %
              DECK_BRANDS.length;
            const lx = startX + c * colSpacing;
            const lz = startZ + b * 1.48;
            const [wx, wz] = localToWorldXZ(v.x, v.z, v.rotY, lx, lz);
            map.get(DECK_BRANDS[brandIdx])!.push({
              pos: [wx, -0.35 + (isSmall ? 1.85 : 2.35) + t * 0.39, wz],
              rotY: v.rotY,
            });
          }
        }
      }
    });

    return Array.from(map.entries());
  }, [vessels]);

  return (
    <group>
      {slotsByBrand.map(([brand, items]) =>
        items.length > 0 ? <DeckBrandBatch key={brand} brand={brand} items={items} /> : null
      )}
    </group>
  );
}

function DeckBrandBatch({
  brand,
  items,
}: {
  brand: ContainerBrand;
  items: { pos: [number, number, number]; rotY: number }[];
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const pbr = useMemo(() => getContainerTextureSet(brand), [brand]);

  React.useLayoutEffect(() => {
    if (!meshRef.current) return;
    const dummy = new THREE.Object3D();
    items.forEach((item, idx) => {
      dummy.position.set(...item.pos);
      dummy.rotation.set(0, item.rotY, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      meshRef.current!.setMatrixAt(idx, dummy.matrix);
    });
    meshRef.current.instanceMatrix.needsUpdate = true;
    meshRef.current.matrixAutoUpdate = false;
  }, [items]);

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, items.length]} castShadow receiveShadow>
      <boxGeometry args={[0.56, 0.36, 1.36]} />
      <meshStandardMaterial
        map={pbr.map}
        bumpMap={pbr.bumpMap}
        bumpScale={0.14}
        roughnessMap={pbr.roughnessMap}
        roughness={0.62}
        metalness={0.26}
      />
    </instancedMesh>
  );
}

const _shipDummy = new THREE.Object3D();

const InstancedShipClassBatch = React.memo(function InstancedShipClassBatch({
  sizeClass,
  vessels,
}: {
  sizeClass: 'BIG' | 'SMALL';
  vessels: CompactVessel[];
}) {
  const setSelectedEntity = usePortStore((s) => s.setSelectedEntity);
  const geos = useMemo(() => getSharedShipGeos(sizeClass), [sizeClass]);
  const hullBump = useMemo(() => getShipHullTexture('JNPT', 'MSC').bumpMap, []);

  const lowerRef = useRef<THREE.InstancedMesh>(null);
  const upperRef = useRef<THREE.InstancedMesh>(null);
  const bridgeRef = useRef<THREE.InstancedMesh>(null);
  const darkRef = useRef<THREE.InstancedMesh>(null);
  const boatRef = useRef<THREE.InstancedMesh>(null);
  const radarRef = useRef<THREE.InstancedMesh>(null);
  const wakeRef = useRef<THREE.InstancedMesh>(null);
  const nameRefs = useRef<(THREE.Mesh | null)[]>([]);

  const curPositions = useRef<Map<string, { x: number; z: number; rotY: number }>>(new Map());

  const nameTextures = useMemo(
    () => vessels.map((v) => getShipHullTexture(v.name, LINE_FOR_VESSEL[v.id] || 'MSC').map),
    [vessels]
  );

  useFrame((state, delta) => {
    if (vessels.length === 0) return;
    const dt = Math.min(delta, 0.05);
    const tBase = state.clock.elapsedTime;
    const isSmall = sizeClass === 'SMALL';
    const wakeScaleX = isSmall ? 2.1 : 3.2;
    const wakeScaleZ = isSmall ? 9.2 : 16.5;

    for (let i = 0; i < vessels.length; i++) {
      const v = vessels[i];
      let cur = curPositions.current.get(v.id);
      if (!cur) {
        cur = { x: v.x, z: v.z, rotY: v.rotY };
        curPositions.current.set(v.id, cur);
      }
      cur.x = THREE.MathUtils.damp(cur.x, v.x, 2.2, dt);
      cur.z = THREE.MathUtils.damp(cur.z, v.z, 2.2, dt);
      cur.rotY = THREE.MathUtils.damp(cur.rotY, v.rotY, 2.2, dt);

      const t = tBase + v.seed * 2.1;
      const bob = Math.sin(t * 0.65) * 0.03;
      const drift = v.status === 'ARRIVING' ? Math.sin(t * 0.35) * 0.45 : 0;
      const roll = Math.sin(t * 0.52) * 0.004;
      const px = cur.x + drift;
      const py = -0.35 + bob;
      const pz = cur.z;

      _shipDummy.position.set(px, py, pz);
      _shipDummy.rotation.set(0, cur.rotY, roll);
      _shipDummy.scale.setScalar(1);
      _shipDummy.updateMatrix();

      lowerRef.current?.setMatrixAt(i, _shipDummy.matrix);
      upperRef.current?.setMatrixAt(i, _shipDummy.matrix);
      bridgeRef.current?.setMatrixAt(i, _shipDummy.matrix);
      darkRef.current?.setMatrixAt(i, _shipDummy.matrix);
      boatRef.current?.setMatrixAt(i, _shipDummy.matrix);

      const [rx, rz] = localToWorldXZ(px, pz, cur.rotY, 0, geos.radarZ);
      _shipDummy.position.set(rx, py + geos.radarY, rz);
      _shipDummy.rotation.set(0, tBase * 1.8 + v.seed, 0);
      _shipDummy.updateMatrix();
      radarRef.current?.setMatrixAt(i, _shipDummy.matrix);

      const np = nameRefs.current[i];
      if (np) {
        np.position.set(px, py, pz);
        np.rotation.set(0, cur.rotY, roll);
      }

      _shipDummy.position.set(px, 0.04 + py, pz);
      _shipDummy.rotation.set(-Math.PI / 2, 0, cur.rotY);
      _shipDummy.scale.set(wakeScaleX, wakeScaleZ, 1);
      _shipDummy.updateMatrix();
      wakeRef.current?.setMatrixAt(i, _shipDummy.matrix);
    }

    if (lowerRef.current) lowerRef.current.instanceMatrix.needsUpdate = true;
    if (upperRef.current) upperRef.current.instanceMatrix.needsUpdate = true;
    if (bridgeRef.current) bridgeRef.current.instanceMatrix.needsUpdate = true;
    if (darkRef.current) darkRef.current.instanceMatrix.needsUpdate = true;
    if (boatRef.current) boatRef.current.instanceMatrix.needsUpdate = true;
    if (radarRef.current) radarRef.current.instanceMatrix.needsUpdate = true;
    if (wakeRef.current) wakeRef.current.instanceMatrix.needsUpdate = true;
  });

  if (vessels.length === 0) return null;

  const handleClick = (e: { stopPropagation: () => void; instanceId?: number }) => {
    e.stopPropagation();
    if (e.instanceId !== undefined && vessels[e.instanceId]) {
      setSelectedEntity({ kind: 'vessel', id: vessels[e.instanceId].id });
    }
  };

  return (
    <group>
      <instancedMesh ref={lowerRef} geometry={geos.lowerAndBulb} args={[undefined, undefined, vessels.length]} onClick={handleClick}>
        <meshStandardMaterial color="#822720" roughness={0.68} metalness={0.2} />
      </instancedMesh>
      <instancedMesh ref={upperRef} geometry={geos.upperHull} args={[undefined, undefined, vessels.length]} castShadow receiveShadow onClick={handleClick}>
        <meshStandardMaterial color="#141D28" bumpMap={hullBump} bumpScale={0.04} roughness={0.58} metalness={0.32} />
      </instancedMesh>
      <instancedMesh ref={bridgeRef} geometry={geos.bridgeWhite} args={[undefined, undefined, vessels.length]} castShadow receiveShadow onClick={handleClick}>
        <meshStandardMaterial color="#EFF3F7" roughness={0.48} metalness={0.12} />
      </instancedMesh>
      <instancedMesh ref={darkRef} geometry={geos.darkSteel} args={[undefined, undefined, vessels.length]} onClick={handleClick}>
        <meshStandardMaterial color="#1E293B" roughness={0.55} metalness={0.45} />
      </instancedMesh>
      <instancedMesh ref={boatRef} geometry={geos.lifeboats} args={[undefined, undefined, vessels.length]}>
        <meshStandardMaterial color="#EA580C" roughness={0.35} metalness={0.15} />
      </instancedMesh>
      <instancedMesh ref={radarRef} args={[undefined, undefined, vessels.length]}>
        <boxGeometry args={[1.2, 0.08, 0.1]} />
        <meshStandardMaterial color="#F8FAFC" roughness={0.35} metalness={0.4} />
      </instancedMesh>
      <instancedMesh ref={wakeRef} args={[undefined, undefined, vessels.length]}>
        <ringGeometry args={[0.78, 0.97, 20]} />
        <meshBasicMaterial color="#E2F1F8" transparent opacity={0.3} depthWrite={false} />
      </instancedMesh>

      {vessels.map((v, i) => (
        <mesh
          key={v.id}
          ref={(el) => {
            nameRefs.current[i] = el;
          }}
          geometry={geos.nameplates}
          onClick={(e) => {
            e.stopPropagation();
            setSelectedEntity({ kind: 'vessel', id: v.id });
          }}
        >
          <meshStandardMaterial map={nameTextures[i]} roughness={0.48} metalness={0.2} />
        </mesh>
      ))}
    </group>
  );
});

function GlbShipInstance({ vessel }: { vessel: CompactVessel }) {
  const setSelectedEntity = usePortStore((s) => s.setSelectedEntity);
  const isSmall = vessel.sizeClass === 'SMALL';
  return (
    <group
      position={[vessel.x, -0.35, vessel.z]}
      rotation={[0, vessel.rotY, 0]}
      onClick={(e) => {
        e.stopPropagation();
        setSelectedEntity({ kind: 'vessel', id: vessel.id });
      }}
    >
      <SmartGLBModel
        fileName={isSmall ? 'ship_small.glb' : 'ship_big.glb'}
        targetSize={[isSmall ? 2.8 : 4.4, isSmall ? 4.2 : 6.0, isSmall ? 16 : 29.5]}
        fallback={null}
      />
    </group>
  );
}

function InstancedDockMarkers({ docks }: { docks: DockStation[] }) {
  const highlightedDockId = usePortStore((s) => s.highlightedDockId);
  const setSelectedEntity = usePortStore((s) => s.setSelectedEntity);
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    if (!meshRef.current) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    docks.forEach((d, i) => {
      const [mx, mz] = localToWorldXZ(d.x, d.z, d.rotY, -1.6, 0);
      dummy.position.set(mx, 0.56, mz);
      dummy.rotation.set(-Math.PI / 2, 0, d.rotY);
      dummy.scale.set(1.2, d.length - 4, 1);
      dummy.updateMatrix();
      meshRef.current!.setMatrixAt(i, dummy.matrix);

      const isHL = highlightedDockId === d.id;
      const occupied = d.assignedVesselId !== null;
      color.set(isHL ? '#38bdf8' : occupied ? '#1e3a5f' : d.sizeClass === 'BIG' ? '#0284c7' : '#14b8a6');
      meshRef.current!.setColorAt(i, color);
    });
    meshRef.current.instanceMatrix.needsUpdate = true;
    if (meshRef.current.instanceColor) meshRef.current.instanceColor.needsUpdate = true;
    meshRef.current.matrixAutoUpdate = false;
  }, [docks, highlightedDockId]);

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, docks.length]}
      onClick={(e) => {
        e.stopPropagation();
        if (e.instanceId !== undefined && docks[e.instanceId]) {
          setSelectedEntity({ kind: 'dock', id: docks[e.instanceId].id });
        }
      }}
    >
      <planeGeometry args={[1, 1]} />
      <meshStandardMaterial transparent opacity={0.55} roughness={0.6} />
    </instancedMesh>
  );
}

export function ContainerShip3D() {
  const vesselDeckKeys = usePortStore(
    useShallow((s) => s.vessels.map((v) => `${v.id}|${v.name}|${v.sizeClass}|${v.status}|${v.x}|${v.z}|${v.rotY}`))
  );
  const docks = usePortStore((s) => s.docks);
  const showDocks = usePortStore((s) => s.layers.docks);
  const vesselSurge = usePortStore((s) => s.whatIf.vesselSurge);

  const hasBigGlb = usePublicAssetAvailable('/assets/models/ship_big.glb');
  const hasSmallGlb = usePublicAssetAvailable('/assets/models/ship_small.glb');

  const surgeCompact: CompactVessel[] = useMemo(
    () => [
      { id: 'V-SURGE-1', name: 'MV ARABIAN STAR', sizeClass: 'BIG', status: 'ARRIVING', x: -102, z: -64, rotY: -0.45, seed: 12 },
      { id: 'V-SURGE-2', name: 'MV MAERSK DHAKA', sizeClass: 'SMALL', status: 'ARRIVING', x: -130, z: -12, rotY: -0.6, seed: 13 },
    ],
    []
  );

  const allVessels: CompactVessel[] = useMemo(() => {
    const base = vesselDeckKeys.map((k, idx) => {
      const [id, name, sizeClass, status, x, z, rotY] = k.split('|');
      return {
        id,
        name,
        sizeClass: sizeClass as 'BIG' | 'SMALL',
        status,
        x: Number(x),
        z: Number(z),
        rotY: Number(rotY),
        seed: idx + 1,
      };
    });
    return vesselSurge ? [...base, ...surgeCompact] : base;
  }, [vesselDeckKeys, vesselSurge, surgeCompact]);

  const bigShips = useMemo(() => allVessels.filter((v) => v.sizeClass === 'BIG'), [allVessels]);
  const smallShips = useMemo(() => allVessels.filter((v) => v.sizeClass === 'SMALL'), [allVessels]);

  return (
    <group name="Zone2-GISAlignedShipsAndDocks">
      {showDocks && <InstancedDockMarkers docks={docks} />}

      {showDocks &&
        (hasBigGlb ? bigShips.map((v) => <GlbShipInstance key={v.id} vessel={v} />) : <InstancedShipClassBatch sizeClass="BIG" vessels={bigShips} />)}

      {showDocks &&
        (hasSmallGlb ? smallShips.map((v) => <GlbShipInstance key={v.id} vessel={v} />) : <InstancedShipClassBatch sizeClass="SMALL" vessels={smallShips} />)}

      {showDocks && <SharedShipDeckContainers vessels={allVessels} />}
    </group>
  );
}
