import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore } from '../../store/usePortStore';
import { buildMergedGeometry } from '../../utils/geoHelpers';
import {
  getContainerTextureSet,
  getJnptCraneSignTexture,
  getSafetyCurbTextures,
  type ContainerBrand,
} from '../../utils/pbrTextures';
import { SmartGLBModel, usePublicAssetAvailable } from './SmartGLBModel';

const JNPT_BLUE = '#15549A';
const YARD_BRANDS: ContainerBrand[] = [
  'maersk',
  'cmacgm',
  'tex',
  'msc',
  'hapag',
  'one',
  'evergreen',
  'reefer',
];

interface YardSlot {
  x: number;
  y: number;
  z: number;
  brand: ContainerBrand;
  priorityScore: number;
  blockId: string;
}

let cachedRtgGeos: { blueFrame: THREE.BufferGeometry; yellowParts: THREE.BufferGeometry } | null = null;
function getSharedRtgGeos() {
  if (cachedRtgGeos) return cachedRtgGeos;

  const S = 0.28; // ASSUMED ~30m tall RTG straddling yard block for 1u=10m
  const halfSpan = 3.9 * S;
  const legZ = 1.65 * S;
  const legGeo = new THREE.BoxGeometry(0.52 * S, 10.6 * S, 0.52 * S);
  const strutGeo = new THREE.BoxGeometry(0.55 * S, 0.55 * S, 3.6 * S);
  const beamGeo = new THREE.BoxGeometry(8.4 * S, 1.15 * S, 0.6 * S);

  const blueParts = [];
  for (const lx of [-halfSpan, halfSpan]) {
    blueParts.push({ geo: strutGeo, pos: [lx, 10.6 * S, 0] as [number, number, number] });
    for (const lz of [-legZ, legZ]) {
      blueParts.push({ geo: legGeo, pos: [lx, 5.8 * S, lz] as [number, number, number] });
    }
  }
  blueParts.push({ geo: beamGeo, pos: [0, 11.2 * S, -legZ] as [number, number, number] });
  blueParts.push({ geo: beamGeo, pos: [0, 11.2 * S, legZ] as [number, number, number] });

  const blueFrame = buildMergedGeometry(blueParts);
  legGeo.dispose();
  strutGeo.dispose();
  beamGeo.dispose();

  const sillGeo = new THREE.BoxGeometry(0.72 * S, 0.65 * S, 4.2 * S);
  const wheelGeo = new THREE.CylinderGeometry(0.42 * S, 0.42 * S, 0.24 * S, 8);
  const yParts = [];
  for (const lx of [-halfSpan, halfSpan]) {
    yParts.push({ geo: sillGeo, pos: [lx, 0.55 * S, 0] as [number, number, number] });
    for (const wz of [-1.55 * S, 1.55 * S]) {
      yParts.push({ geo: wheelGeo, pos: [lx - 0.22 * S, 0.42 * S, wz], rot: [0, 0, Math.PI / 2] } as never);
      yParts.push({ geo: wheelGeo, pos: [lx + 0.22 * S, 0.42 * S, wz], rot: [0, 0, Math.PI / 2] } as never);
    }
  }
  const yellowParts = buildMergedGeometry(yParts);
  sillGeo.dispose();
  wheelGeo.dispose();

  cachedRtgGeos = { blueFrame, yellowParts };
  return cachedRtgGeos;
}

const _rtgObj = new THREE.Object3D();

function InstancedRTGCranes({
  configs,
}: {
  configs: { xCenter: number; zBase: number; zRange: number; phase: number; blockId: string }[];
}) {
  const setSelectedEntity = usePortStore((s) => s.setSelectedEntity);
  const geos = useMemo(() => getSharedRtgGeos(), []);
  const signTex = useMemo(() => getJnptCraneSignTexture(), []);
  const curbPbr = useMemo(() => getSafetyCurbTextures(2), []);

  const blueRef = useRef<THREE.InstancedMesh>(null);
  const yellowRef = useRef<THREE.InstancedMesh>(null);
  const signRef = useRef<THREE.InstancedMesh>(null);
  const trolleyRef = useRef<THREE.InstancedMesh>(null);

  const S = 0.28;

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    for (let i = 0; i < configs.length; i++) {
      const cfg = configs[i];
      const z = cfg.zBase + Math.sin(t * 0.14 + cfg.phase) * cfg.zRange;
      const tx = Math.sin(t * 0.35 + cfg.phase * 1.7) * 0.55;

      _rtgObj.position.set(cfg.xCenter, 0.08, z);
      _rtgObj.rotation.set(0, 0, 0);
      _rtgObj.scale.setScalar(1);
      _rtgObj.updateMatrix();
      blueRef.current?.setMatrixAt(i, _rtgObj.matrix);
      yellowRef.current?.setMatrixAt(i, _rtgObj.matrix);

      _rtgObj.position.set(cfg.xCenter, 0.08 + 11.2 * S, z + 1.97 * S);
      _rtgObj.updateMatrix();
      signRef.current?.setMatrixAt(i, _rtgObj.matrix);

      _rtgObj.position.set(cfg.xCenter + tx, 0.08 + 11.1 * S, z);
      _rtgObj.updateMatrix();
      trolleyRef.current?.setMatrixAt(i, _rtgObj.matrix);
    }

    if (blueRef.current) blueRef.current.instanceMatrix.needsUpdate = true;
    if (yellowRef.current) yellowRef.current.instanceMatrix.needsUpdate = true;
    if (signRef.current) signRef.current.instanceMatrix.needsUpdate = true;
    if (trolleyRef.current) trolleyRef.current.instanceMatrix.needsUpdate = true;
  });

  const handleClick = (e: { stopPropagation: () => void; instanceId?: number }) => {
    e.stopPropagation();
    if (e.instanceId !== undefined && configs[e.instanceId]) {
      setSelectedEntity({ kind: 'block', id: configs[e.instanceId].blockId });
    }
  };

  return (
    <group>
      <instancedMesh ref={blueRef} geometry={geos.blueFrame} args={[undefined, undefined, configs.length]} castShadow receiveShadow onClick={handleClick}>
        <meshStandardMaterial color={JNPT_BLUE} roughness={0.42} metalness={0.55} />
      </instancedMesh>
      <instancedMesh ref={yellowRef} geometry={geos.yellowParts} args={[undefined, undefined, configs.length]} castShadow onClick={handleClick}>
        <meshStandardMaterial map={curbPbr.map} roughness={0.55} />
      </instancedMesh>
      <instancedMesh ref={signRef} args={[undefined, undefined, configs.length]}>
        <planeGeometry args={[7.4 * S, 1.0 * S]} />
        <meshStandardMaterial map={signTex} roughness={0.38} />
      </instancedMesh>
      <instancedMesh ref={trolleyRef} args={[undefined, undefined, configs.length]} castShadow>
        <boxGeometry args={[1.6 * S, 0.45 * S, 3.4 * S]} />
        <meshStandardMaterial color="#F4B400" roughness={0.45} />
      </instancedMesh>
    </group>
  );
}

function BrandContainerBatch({
  brand,
  slots,
  fillByBlock,
}: {
  brand: ContainerBrand;
  slots: YardSlot[];
  fillByBlock: Record<string, number>;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const pbr = useMemo(() => getContainerTextureSet(brand), [brand]);
  const setSelectedEntity = usePortStore((s) => s.setSelectedEntity);

  React.useLayoutEffect(() => {
    if (!meshRef.current) return;
    const dummy = new THREE.Object3D();
    slots.forEach((slot, idx) => {
      const ratio = fillByBlock[slot.blockId] ?? 0.7;
      const visible = slot.priorityScore <= ratio;
      dummy.position.set(slot.x, slot.y, slot.z);
      dummy.scale.set(visible ? 1 : 0, visible ? 1 : 0, visible ? 1 : 0);
      dummy.updateMatrix();
      meshRef.current!.setMatrixAt(idx, dummy.matrix);
    });
    meshRef.current.instanceMatrix.needsUpdate = true;
    meshRef.current.matrixAutoUpdate = false;
  }, [slots, fillByBlock]);

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, slots.length]}
      castShadow
      receiveShadow
      onClick={(e) => {
        e.stopPropagation();
        if (e.instanceId !== undefined && slots[e.instanceId]) {
          setSelectedEntity({ kind: 'block', id: slots[e.instanceId].blockId });
        }
      }}
    >
      <boxGeometry args={[0.52, 0.35, 1.32]} />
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

export function ContainerYard3D() {
  const blocks = usePortStore((s) => s.blocks);
  const yardCongestion = usePortStore((s) => s.whatIf.yardCongestion);
  const timelineMinutes = usePortStore((s) => s.timelineMinutes);
  const showYard = usePortStore((s) => s.layers.yardBlocks);
  const showCranes = usePortStore((s) => s.layers.cranes);
  const setSelectedEntity = usePortStore((s) => s.setSelectedEntity);
  const hasRtgGlb = usePublicAssetAvailable('/assets/models/rtg_crane.glb');

  const runwayRef = useRef<THREE.InstancedMesh>(null);

  const { slotsByBrand, tireRunways, rtgConfigs } = useMemo(() => {
    const map = new Map<ContainerBrand, YardSlot[]>();
    YARD_BRANDS.forEach((b) => map.set(b, []));

    const runways: { x: number; zCenter: number }[] = [];
    const rtgList: { xCenter: number; zBase: number; zRange: number; phase: number; blockId: string }[] = [];
    const colOffsets = [-0.62, 0, 0.62];
    const baysCount = 24;

    blocks.forEach((block, bIdx) => {
      runways.push(
        { x: block.xCenter - 1.1, zCenter: block.zCenter },
        { x: block.xCenter + 1.1, zCenter: block.zCenter }
      );
      rtgList.push(
        { xCenter: block.xCenter, zBase: block.zCenter + 8, zRange: 5, phase: bIdx * 1.1, blockId: block.id },
        { xCenter: block.xCenter, zBase: block.zCenter - 8, zRange: 5, phase: bIdx * 1.1 + 2.4, blockId: block.id }
      );

      for (let bay = 0; bay < baysCount; bay++) {
        const z = block.zCenter - 16.5 + bay * 1.44;
        for (let col = 0; col < colOffsets.length; col++) {
          const x = block.xCenter + colOffsets[col];
          const hash = Math.abs(Math.sin((bIdx * 47 + bay * 19 + col * 11) * 12.9898));
          const stackHeight = 2 + Math.floor(hash * 3.8);

          for (let tier = 0; tier < stackHeight; tier++) {
            const y = 0.26 + tier * 0.37; // 5 tiers = ~1.8m -> 16m ASSUMED real stack height
            let brand: ContainerBrand;
            if (bIdx === 0 && col === 0 && bay >= 16) {
              brand = tier === 0 ? 'cmacgm' : tier === 1 ? 'maersk' : tier === 2 ? 'tex' : 'msc';
            } else {
              const idx =
                Math.floor(Math.abs(Math.sin(bIdx * 5.2 + bay * 3.7 + col * 9.1 + tier * 4.3)) * YARD_BRANDS.length) %
                YARD_BRANDS.length;
              brand = YARD_BRANDS[idx];
            }
            const priorityScore = (tier / 5) * 0.65 + hash * 0.35;
            map.get(brand)!.push({
              x,
              y,
              z,
              brand,
              priorityScore,
              blockId: block.id,
            });
          }
        }
      }
    });

    return { slotsByBrand: Array.from(map.entries()), tireRunways: runways, rtgConfigs: rtgList };
  }, [blocks]);

  useEffect(() => {
    if (!runwayRef.current) return;
    const dummy = new THREE.Object3D();
    tireRunways.forEach((rw, i) => {
      dummy.position.set(rw.x, 0.07, rw.zCenter);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      runwayRef.current!.setMatrixAt(i, dummy.matrix);
    });
    runwayRef.current.instanceMatrix.needsUpdate = true;
    runwayRef.current.matrixAutoUpdate = false;
  }, [tireRunways]);

  const fillByBlock = useMemo(() => {
    const out: Record<string, number> = {};
    blocks.forEach((b) => {
      const base = b.occupied / b.totalCapacity;
      const congDelta = (yardCongestion - 25) * 0.008;
      const timeDelta = (timelineMinutes / 30) * 0.08;
      out[b.id] = Math.min(1.0, Math.max(0.25, base + congDelta + timeDelta));
    });
    return out;
  }, [blocks, yardCongestion, timelineMinutes]);

  if (!showYard) return null;

  return (
    <group name="Zone5-GISMainlandOpenContainerYard">
      <instancedMesh ref={runwayRef} args={[undefined, undefined, tireRunways.length]} receiveShadow>
        <planeGeometry args={[0.28, 38]} />
        <meshStandardMaterial color="#D9A414" roughness={0.75} />
      </instancedMesh>

      {slotsByBrand.map(([brand, slots]) => (
        <BrandContainerBatch key={brand} brand={brand} slots={slots} fillByBlock={fillByBlock} />
      ))}

      {showCranes &&
        (hasRtgGlb ? (
          rtgConfigs.map((cfg, i) => (
            <group
              key={i}
              position={[cfg.xCenter, 0.08, cfg.zBase]}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedEntity({ kind: 'block', id: cfg.blockId });
              }}
            >
              <SmartGLBModel fileName="rtg_crane.glb" targetSize={[2.4, 3.2, 1.3]} fallback={null} />
            </group>
          ))
        ) : (
          <InstancedRTGCranes configs={rtgConfigs} />
        ))}
    </group>
  );
}
