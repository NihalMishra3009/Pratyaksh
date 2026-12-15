import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore, type WarehouseEntity } from '../../store/usePortStore';
import { buildMergedGeometry, type GeometryPart } from '../../utils/geoHelpers';
import {
  getAsphaltRoadTextures,
  getContainerTextureSet,
  getWarehouseFacadeTextures,
  getWarehouseLabelTexture,
  getZebraCrosswalkTexture,
} from '../../utils/pbrTextures';

let cachedWhGeos: {
  walls: THREE.BufferGeometry;
  roof: THREE.BufferGeometry;
  dockDetails: THREE.BufferGeometry;
  darkBays: THREE.BufferGeometry;
  semiTrucks: THREE.BufferGeometry;
  racks: THREE.BufferGeometry;
} | null = null;

// GIS Scale (1 unit = 10m): 82m x 155m x 25m industrial sheds with 125m clear gap between each shed
function getSharedWarehouseGeos() {
  if (cachedWhGeos) return cachedWhGeos;

  const W = 8.2;
  const L = 15.6;
  const H = 2.4;

  const wLong = new THREE.BoxGeometry(0.18, H, L);
  const wEnd = new THREE.BoxGeometry(W, H, 0.18);
  const walls = buildMergedGeometry([
    { geo: wLong, pos: [W / 2 - 0.09, H / 2, 0] },
    { geo: wLong, pos: [-W / 2 + 0.09, H / 2, 0] },
    { geo: wEnd, pos: [0, H / 2, L / 2 - 0.09] },
    { geo: wEnd, pos: [0, H / 2, -L / 2 + 0.09] },
  ]);
  wLong.dispose();
  wEnd.dispose();

  const rHalf = new THREE.BoxGeometry(W * 0.54, 0.14, L + 0.4);
  const roof = buildMergedGeometry([
    { geo: rHalf, pos: [-W * 0.25, H + 0.22, 0], rot: [0, 0, 0.12] },
    { geo: rHalf, pos: [W * 0.25, H + 0.22, 0], rot: [0, 0, -0.12] },
  ]);
  rHalf.dispose();

  const apron = new THREE.BoxGeometry(1.1, 0.3, L - 1.0);
  const guard = new THREE.BoxGeometry(0.9, 0.9, 1.0);
  const dockDetails = buildMergedGeometry([
    { geo: apron, pos: [-W / 2 - 0.55, 0.15, 0] },
    { geo: guard, pos: [-W / 2 - 1.5, 0.45, L / 2 - 1.0] },
  ]);
  apron.dispose();
  guard.dispose();

  const canopy = new THREE.BoxGeometry(1.2, 0.1, L - 1.2);
  const door = new THREE.BoxGeometry(0.12, 1.15, 1.5);
  const darkParts: GeometryPart[] = [{ geo: canopy, pos: [-W / 2 - 0.55, 1.55, 0] }];
  [-5.2, -2.6, 0, 2.6, 5.2].forEach((bz) => darkParts.push({ geo: door, pos: [-W / 2 - 0.02, 0.85, bz] }));
  const darkBays = buildMergedGeometry(darkParts);
  canopy.dispose();
  door.dispose();

  const cab = new THREE.BoxGeometry(0.6, 0.65, 0.65);
  const tr = new THREE.BoxGeometry(0.62, 0.68, 1.85);
  const semiTrucks = buildMergedGeometry([
    { geo: tr, pos: [-W / 2 - 0.85, 0.55, -5.2] },
    { geo: cab, pos: [-W / 2 - 2.1, 0.52, -5.2] },
    { geo: tr, pos: [-W / 2 - 0.85, 0.55, 2.6] },
    { geo: cab, pos: [-W / 2 - 2.1, 0.52, 2.6] },
  ]);
  tr.dispose();
  cab.dispose();

  const upright = new THREE.BoxGeometry(0.85, 1.75, 0.08);
  const beam = new THREE.BoxGeometry(0.88, 0.06, 12.2);
  const rackParts: GeometryPart[] = [];
  [-2.2, 0, 2.2].forEach((ax) => {
    [-5.8, -2.0, 2.0, 5.8].forEach((rz) => rackParts.push({ geo: upright, pos: [ax, 0.9, rz] }));
    rackParts.push({ geo: beam, pos: [ax, 0.95, 0] });
  });
  const racks = buildMergedGeometry(rackParts);
  upright.dispose();
  beam.dispose();

  cachedWhGeos = { walls, roof, dockDetails, darkBays, semiTrucks, racks };
  return cachedWhGeos;
}

const _forkObj = new THREE.Object3D();

function InstancedWarehouseForklifts({ warehouses }: { warehouses: WarehouseEntity[] }) {
  const bodyRef = useRef<THREE.InstancedMesh>(null);
  const cabRef = useRef<THREE.InstancedMesh>(null);

  useFrame((state) => {
    const tBase = state.clock.elapsedTime;
    for (let i = 0; i < warehouses.length; i++) {
      const wh = warehouses[i];
      const t = tBase + i * 1.3;
      const x = wh.xCenter - 4.7 + Math.sin(t * 1.4) * 0.45;
      const z = wh.zCenter - 1.0;
      const rotY = Math.cos(t * 1.4) > 0 ? Math.PI / 2 : -Math.PI / 2;
      const dir = rotY > 0 ? 1 : -1;

      _forkObj.rotation.set(0, rotY, 0);
      _forkObj.position.set(x, 0.45, z);
      _forkObj.updateMatrix();
      bodyRef.current?.setMatrixAt(i, _forkObj.matrix);

      _forkObj.position.set(x - dir * 0.05, 0.72, z);
      _forkObj.updateMatrix();
      cabRef.current?.setMatrixAt(i, _forkObj.matrix);
    }
    if (bodyRef.current) bodyRef.current.instanceMatrix.needsUpdate = true;
    if (cabRef.current) cabRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh ref={bodyRef} args={[undefined, undefined, warehouses.length]}>
        <boxGeometry args={[0.38, 0.3, 0.58]} />
        <meshStandardMaterial color="#EA580C" roughness={0.45} />
      </instancedMesh>
      <instancedMesh ref={cabRef} args={[undefined, undefined, warehouses.length]}>
        <boxGeometry args={[0.32, 0.28, 0.34]} />
        <meshStandardMaterial color="#1E293B" roughness={0.6} />
      </instancedMesh>
    </group>
  );
}

function WarehouseInterior({ wh, isXray }: { wh: WarehouseEntity; isXray: boolean }) {
  const geos = useMemo(() => getSharedWarehouseGeos(), []);
  const crateMeshRef = useRef<THREE.InstancedMesh>(null);

  const interiorSlots = useMemo(() => {
    const slots: { pos: [number, number, number]; threshold: number }[] = [];
    const aisleXs = [-2.2, 0, 2.2];
    const bayZs = [-5.2, -3.1, -1.0, 1.0, 3.1, 5.2];
    const tierYs = [0.46, 1.28];
    let counter = 0;
    const total = aisleXs.length * bayZs.length * tierYs.length;
    aisleXs.forEach((ax) => {
      bayZs.forEach((bz) => {
        tierYs.forEach((ty) => {
          counter++;
          slots.push({ pos: [ax, ty, bz], threshold: counter / total });
        });
      });
    });
    return slots;
  }, []);

  const occRatio = Math.min(1, wh.occupied / wh.totalCapacity);

  useEffect(() => {
    if (!crateMeshRef.current) return;
    const dummy = new THREE.Object3D();
    interiorSlots.forEach((slot, i) => {
      const visible = slot.threshold <= occRatio;
      dummy.position.set(...slot.pos);
      dummy.scale.setScalar(visible ? 1 : 0);
      dummy.updateMatrix();
      crateMeshRef.current!.setMatrixAt(i, dummy.matrix);
    });
    crateMeshRef.current.instanceMatrix.needsUpdate = true;
    crateMeshRef.current.matrixAutoUpdate = false;
  }, [interiorSlots, occRatio]);

  return (
    <group name={`${wh.id}-OnDemandInterior`}>
      <mesh position={[0, 0.05, 0]}>
        <boxGeometry args={[7.8, 0.08, 15.2]} />
        <meshStandardMaterial color="#64748B" roughness={0.88} />
      </mesh>
      <mesh geometry={geos.racks}>
        <meshStandardMaterial color="#F97316" metalness={0.55} roughness={0.45} />
      </mesh>
      <instancedMesh ref={crateMeshRef} args={[undefined, undefined, interiorSlots.length]}>
        <boxGeometry args={[0.7, 0.52, 1.3]} />
        <meshStandardMaterial color={wh.color} roughness={0.55} metalness={0.18} />
      </instancedMesh>
      {[-1.5, 1.5].map((lx, li) => (
        <mesh key={li} position={[lx, 2.25, 0]}>
          <boxGeometry args={[0.16, 0.06, 11.5]} />
          <meshStandardMaterial
            color="#FFFFFF"
            emissive="#FEF08A"
            emissiveIntensity={isXray ? 1.8 : 0.4}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  );
}

const XrayWarehouseOverlay = React.memo(function XrayWarehouseOverlay({
  wh,
  isXray,
  warehousePbr,
  onSelect,
  onFadeDone,
}: {
  wh: WarehouseEntity;
  isXray: boolean;
  warehousePbr: ReturnType<typeof getWarehouseFacadeTextures>;
  onSelect: () => void;
  onFadeDone: (id: string) => void;
}) {
  const geos = useMemo(() => getSharedWarehouseGeos(), []);
  const wallMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const roofMatRef = useRef<THREE.MeshStandardMaterial>(null);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const targetOpacity = isXray ? 0.16 : 1.0;

    let currentOpacity = 1.0;
    if (wallMatRef.current) {
      wallMatRef.current.opacity = THREE.MathUtils.damp(wallMatRef.current.opacity, targetOpacity, 6.0, dt);
      wallMatRef.current.transparent = wallMatRef.current.opacity < 0.99;
      wallMatRef.current.depthWrite = wallMatRef.current.opacity >= 0.99;
      currentOpacity = wallMatRef.current.opacity;
    }
    if (roofMatRef.current) {
      roofMatRef.current.opacity = THREE.MathUtils.damp(roofMatRef.current.opacity, targetOpacity, 6.0, dt);
      roofMatRef.current.transparent = roofMatRef.current.opacity < 0.99;
      roofMatRef.current.depthWrite = roofMatRef.current.opacity >= 0.99;
    }

    if (!isXray && currentOpacity >= 0.99) {
      onFadeDone(wh.id);
    }
  });

  return (
    <group
      position={[wh.xCenter, 0.04, wh.zCenter]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      <WarehouseInterior wh={wh} isXray={isXray} />

      <mesh geometry={geos.walls} castShadow receiveShadow>
        <meshStandardMaterial
          ref={wallMatRef}
          map={warehousePbr.map}
          bumpMap={warehousePbr.bumpMap}
          bumpScale={0.04}
          roughness={0.68}
        />
      </mesh>

      <mesh geometry={geos.roof} castShadow receiveShadow>
        <meshStandardMaterial ref={roofMatRef} color="#D4D8DF" roughness={0.55} metalness={0.35} />
      </mesh>
    </group>
  );
});

function InstancedWarehouseGroup({
  warehouses,
  overlayIds,
  warehousePbr,
  onSelectWarehouse,
}: {
  warehouses: WarehouseEntity[];
  overlayIds: string[];
  warehousePbr: ReturnType<typeof getWarehouseFacadeTextures>;
  onSelectWarehouse: (wh: WarehouseEntity) => void;
}) {
  const geos = useMemo(() => getSharedWarehouseGeos(), []);
  const sampleContainer = useMemo(() => getContainerTextureSet('maersk'), []);

  const wallsRef = useRef<THREE.InstancedMesh>(null);
  const roofRef = useRef<THREE.InstancedMesh>(null);
  const dockRef = useRef<THREE.InstancedMesh>(null);
  const bayRef = useRef<THREE.InstancedMesh>(null);
  const truckRef = useRef<THREE.InstancedMesh>(null);
  const barBgRef = useRef<THREE.InstancedMesh>(null);
  const barFillRef = useRef<THREE.InstancedMesh>(null);
  const crateRef = useRef<THREE.InstancedMesh>(null);

  const fasciaTextures = useMemo(
    () => warehouses.map((wh) => getWarehouseLabelTexture(wh.id, wh.subtitle, wh.color)),
    [warehouses]
  );

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    warehouses.forEach((wh, idx) => {
      const hasOverlay = overlayIds.includes(wh.id);
      dummy.position.set(wh.xCenter, 0.04, wh.zCenter);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(hasOverlay ? 0 : 1);
      dummy.updateMatrix();
      wallsRef.current?.setMatrixAt(idx, dummy.matrix);
      roofRef.current?.setMatrixAt(idx, dummy.matrix);

      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      dockRef.current?.setMatrixAt(idx, dummy.matrix);
      bayRef.current?.setMatrixAt(idx, dummy.matrix);
      truckRef.current?.setMatrixAt(idx, dummy.matrix);
      color.set(idx % 2 === 0 ? '#E2E8F0' : '#CBD5E1');
      truckRef.current?.setColorAt(idx, color);

      dummy.position.set(wh.xCenter - 4.18, 2.75, wh.zCenter);
      dummy.rotation.set(0, -Math.PI / 2, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      barBgRef.current?.setMatrixAt(idx, dummy.matrix);

      const occRatio = Math.min(1, wh.occupied / wh.totalCapacity);
      const freeRatio = Math.max(0.05, 1 - occRatio);
      const fillLen = Math.max(0.25, 6.2 * occRatio);
      const zShift = (6.2 * (1 - occRatio)) / 2;
      dummy.position.set(wh.xCenter - 4.22, 2.75, wh.zCenter + zShift);
      dummy.rotation.set(0, -Math.PI / 2, 0);
      dummy.scale.set(fillLen, 1, 1);
      dummy.updateMatrix();
      barFillRef.current?.setMatrixAt(idx, dummy.matrix);
      color.set(freeRatio < 0.15 ? '#F59E0B' : wh.color);
      barFillRef.current?.setColorAt(idx, color);

      dummy.position.set(wh.xCenter - 6.6, 0.28, wh.zCenter - 6.5);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      crateRef.current?.setMatrixAt(idx, dummy.matrix);
    });

    [wallsRef, roofRef, dockRef, bayRef, truckRef, barBgRef, barFillRef, crateRef].forEach((r) => {
      if (r.current) {
        r.current.instanceMatrix.needsUpdate = true;
        if (r.current.instanceColor) r.current.instanceColor.needsUpdate = true;
        r.current.matrixAutoUpdate = false;
      }
    });
  }, [warehouses, overlayIds]);

  const handleClick = (e: { stopPropagation: () => void; instanceId?: number }) => {
    e.stopPropagation();
    if (e.instanceId !== undefined && warehouses[e.instanceId]) {
      onSelectWarehouse(warehouses[e.instanceId]);
    }
  };

  return (
    <group>
      <instancedMesh ref={wallsRef} geometry={geos.walls} args={[undefined, undefined, warehouses.length]} castShadow receiveShadow onClick={handleClick}>
        <meshStandardMaterial
          map={warehousePbr.map}
          bumpMap={warehousePbr.bumpMap}
          bumpScale={0.04}
          roughness={0.68}
        />
      </instancedMesh>
      <instancedMesh ref={roofRef} geometry={geos.roof} args={[undefined, undefined, warehouses.length]} castShadow receiveShadow onClick={handleClick}>
        <meshStandardMaterial color="#D4D8DF" roughness={0.55} metalness={0.35} />
      </instancedMesh>
      <instancedMesh ref={dockRef} geometry={geos.dockDetails} args={[undefined, undefined, warehouses.length]} receiveShadow onClick={handleClick}>
        <meshStandardMaterial color="#CBD5E1" roughness={0.8} />
      </instancedMesh>
      <instancedMesh ref={bayRef} geometry={geos.darkBays} args={[undefined, undefined, warehouses.length]} onClick={handleClick}>
        <meshStandardMaterial color="#0F172A" roughness={0.85} />
      </instancedMesh>
      <instancedMesh ref={truckRef} geometry={geos.semiTrucks} args={[undefined, undefined, warehouses.length]} castShadow onClick={handleClick}>
        <meshStandardMaterial roughness={0.55} />
      </instancedMesh>
      <instancedMesh ref={barBgRef} args={[undefined, undefined, warehouses.length]} onClick={handleClick}>
        <boxGeometry args={[6.4, 0.2, 0.08]} />
        <meshStandardMaterial color="#0F172A" roughness={0.5} />
      </instancedMesh>
      <instancedMesh ref={barFillRef} args={[undefined, undefined, warehouses.length]} onClick={handleClick}>
        <boxGeometry args={[1, 0.14, 0.06]} />
        <meshStandardMaterial roughness={0.3} />
      </instancedMesh>
      <instancedMesh ref={crateRef} args={[undefined, undefined, warehouses.length]}>
        <boxGeometry args={[0.6, 0.45, 1.5]} />
        <meshStandardMaterial map={sampleContainer.map} bumpMap={sampleContainer.bumpMap} bumpScale={0.12} roughness={0.65} />
      </instancedMesh>

      <InstancedWarehouseForklifts warehouses={warehouses} />

      {warehouses.map((wh, idx) => (
        <mesh
          key={`fascia-${wh.id}`}
          position={[wh.xCenter - 4.18, 2.05, wh.zCenter]}
          rotation={[0, -Math.PI / 2, 0]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectWarehouse(wh);
          }}
        >
          <planeGeometry args={[6.4, 1.1]} />
          <meshStandardMaterial map={fasciaTextures[idx]} roughness={0.35} />
        </mesh>
      ))}
    </group>
  );
}

export function PortBuildings3D() {
  const warehouses = usePortStore((s) => s.warehouses);
  const showWarehouses = usePortStore((s) => s.layers.warehouses);
  const selectedEntity = usePortStore((s) => s.selectedEntity);
  const setSelectedEntity = usePortStore((s) => s.setSelectedEntity);
  const flyToPose = usePortStore((s) => s.flyToPose);

  const [fadingOutId, setFadingOutId] = useState<string | null>(null);
  const activeWhId = selectedEntity?.kind === 'warehouse' ? selectedEntity.id : null;
  const prevActiveRef = useRef<string | null>(null);

  useEffect(() => {
    if (prevActiveRef.current && prevActiveRef.current !== activeWhId) {
      setFadingOutId(prevActiveRef.current);
    }
    prevActiveRef.current = activeWhId;
  }, [activeWhId]);

  const handleFadeDone = useCallback((id: string) => {
    setFadingOutId((cur) => (cur === id ? null : cur));
  }, []);

  const overlayIds = useMemo(() => {
    const out: string[] = [];
    if (activeWhId) out.push(activeWhId);
    if (fadingOutId && fadingOutId !== activeWhId) out.push(fadingOutId);
    return out;
  }, [activeWhId, fadingOutId]);

  const handleSelectWarehouse = useCallback(
    (wh: WarehouseEntity) => {
      setSelectedEntity({ kind: 'warehouse', id: wh.id });
      flyToPose({
        position: [wh.xCenter - 16, 10, wh.zCenter + 14],
        target: [wh.xCenter, 1.6, wh.zCenter],
      });
    },
    [setSelectedEntity, flyToPose]
  );

  const warehousePbr = useMemo(() => getWarehouseFacadeTextures(), []);
  const asphaltLong = useMemo(() => getAsphaltRoadTextures(1, 20), []);
  const zebraTex = useMemo(() => getZebraCrosswalkTexture(), []);
  const zebraRef = useRef<THREE.InstancedMesh>(null);
  const parkingCabRef = useRef<THREE.InstancedMesh>(null);
  const parkingBoxRef = useRef<THREE.InstancedMesh>(null);

  const zebraSpecs = useMemo(
    () => [
      { pos: [41, 0.06, 28] as [number, number, number], scale: [1.6, 3.6, 1] as [number, number, number] },
      { pos: [41, 0.06, 0] as [number, number, number], scale: [1.6, 3.6, 1] as [number, number, number] },
      { pos: [41, 0.06, -28] as [number, number, number], scale: [1.6, 3.6, 1] as [number, number, number] },
      { pos: [41, 0.06, -56] as [number, number, number], scale: [1.6, 3.6, 1] as [number, number, number] },
    ],
    []
  );

  // Scanner Gate Portal Geometry at (38, 0, 56)
  const scannerGateGeo = useMemo(() => {
    const leg = new THREE.BoxGeometry(0.45, 2.4, 1.2);
    const top = new THREE.BoxGeometry(4.4, 0.55, 1.4);
    const g = buildMergedGeometry([
      { geo: leg, pos: [-1.9, 1.2, 0] },
      { geo: leg, pos: [1.9, 1.2, 0] },
      { geo: top, pos: [0, 2.55, 0] },
    ]);
    leg.dispose();
    top.dispose();
    return g;
  }, []);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    if (zebraRef.current) {
      zebraSpecs.forEach((z, i) => {
        dummy.position.set(...z.pos);
        dummy.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
        dummy.scale.set(...z.scale);
        dummy.updateMatrix();
        zebraRef.current!.setMatrixAt(i, dummy.matrix);
      });
      zebraRef.current.instanceMatrix.needsUpdate = true;
      zebraRef.current.matrixAutoUpdate = false;
    }

    if (parkingCabRef.current && parkingBoxRef.current) {
      for (let i = 0; i < 8; i++) {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const x = 18 + col * 3.6;
        const z = 54 + row * 2.8;
        dummy.position.set(x + 1.0, 0.42, z);
        dummy.rotation.set(0, Math.PI / 2, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        parkingCabRef.current.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x - 0.5, 0.48, z);
        dummy.updateMatrix();
        parkingBoxRef.current.setMatrixAt(i, dummy.matrix);
      }
      parkingCabRef.current.instanceMatrix.needsUpdate = true;
      parkingBoxRef.current.instanceMatrix.needsUpdate = true;
      parkingCabRef.current.matrixAutoUpdate = false;
      parkingBoxRef.current.matrixAutoUpdate = false;
    }
  }, [zebraSpecs]);

  return (
    <group name="Zone6-SpacedFiveWarehousesAndScannerPlaza">
      {/* Main Logistics Service Corridor west of WH-01..05 (X=41, Z=-80..56) */}
      <mesh position={[41, 0.045, -14]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[4.2, 138]} />
        <meshStandardMaterial map={asphaltLong.map} roughnessMap={asphaltLong.roughnessMap} roughness={0.86} />
      </mesh>

      <instancedMesh ref={zebraRef} args={[undefined, undefined, zebraSpecs.length]}>
        <planeGeometry args={[1, 1]} />
        <meshStandardMaterial map={zebraTex} transparent roughness={0.75} />
      </instancedMesh>

      {/* Drive-Through Container Scanner Gate */}
      <mesh geometry={scannerGateGeo} position={[41, 0, 52]} castShadow>
        <meshStandardMaterial color="#0F5298" roughness={0.42} />
      </mesh>

      {/* Central Truck Parking Plaza at SW Foot of Green Hill */}
      <mesh position={[19, 0.04, 58]} receiveShadow>
        <boxGeometry args={[12, 0.08, 16]} />
        <meshStandardMaterial color="#6B7280" roughness={0.9} />
      </mesh>
      <instancedMesh ref={parkingCabRef} args={[undefined, undefined, 8]}>
        <boxGeometry args={[0.55, 0.5, 0.58]} />
        <meshStandardMaterial color="#F1F5F9" roughness={0.42} />
      </instancedMesh>
      <instancedMesh ref={parkingBoxRef} args={[undefined, undefined, 8]}>
        <boxGeometry args={[0.6, 0.48, 1.8]} />
        <meshStandardMaterial color="#C2410C" roughness={0.62} />
      </instancedMesh>

      {showWarehouses && (
        <>
          <InstancedWarehouseGroup
            warehouses={warehouses}
            overlayIds={overlayIds}
            warehousePbr={warehousePbr}
            onSelectWarehouse={handleSelectWarehouse}
          />
          {overlayIds.map((id) => {
            const wh = warehouses.find((w) => w.id === id);
            if (!wh) return null;
            return (
              <XrayWarehouseOverlay
                key={`xray-${wh.id}`}
                wh={wh}
                isXray={activeWhId === wh.id}
                warehousePbr={warehousePbr}
                onSelect={() => handleSelectWarehouse(wh)}
                onFadeDone={handleFadeDone}
              />
            );
          })}
        </>
      )}
    </group>
  );
}
