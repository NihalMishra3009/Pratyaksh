import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { usePortStore } from '../../store/usePortStore';
import { getZoningBadgeTexture } from '../../utils/pbrTextures';

export interface JnptZoneDef {
  code: string;
  title: string;
  area: string;
  color: string;
  center: [number, number];
  size: [number, number];
  badgeY: number;
}

export const JNPT_MASTER_ZONES: JnptZoneDef[] = [
  {
    code: 'ZONE 1',
    title: 'Custom Bond Port & ICD Rail',
    area: '176.9 ha',
    color: '#38bdf8',
    center: [-10, 6],
    size: [74, 156],
    badgeY: 12,
  },
  {
    code: 'ZONE 2',
    title: 'Green Zone Hill & Admin Foothills',
    area: '233.3 ha',
    color: '#22c55e',
    center: [142, 54],
    size: [115, 130],
    badgeY: 15,
  },
  {
    code: 'ZONE 3',
    title: 'Liquid Tank Farm (750k MT)',
    area: '60.48 ha',
    color: '#f59e0b',
    center: [118, -47],
    size: [52, 54],
    badgeY: 8,
  },
  {
    code: 'ZONE 4A/B',
    title: 'Cold Storage, Warehousing & Eco-Park',
    area: '1,173.8 ha',
    color: '#a855f7',
    center: [50, -4],
    size: [18, 132],
    badgeY: 8,
  },
  {
    code: 'ZONE 5',
    title: 'CFS Export Yard & JNPT SEZ',
    area: '277.38 ha',
    color: '#ec4899',
    center: [188, -44],
    size: [58, 56],
    badgeY: 9,
  },
  {
    code: 'ZONE 6',
    title: 'JNPT Township (Uran Rd)',
    area: '111.0 ha',
    color: '#eab308',
    center: [88, 190],
    size: [56, 46],
    badgeY: 8,
  },
  {
    code: 'ZONE 8',
    title: 'Nhava Creek Dense Mangroves',
    area: '913.6 ha',
    color: '#10b981',
    center: [95, -126],
    size: [190, 48],
    badgeY: 9,
  },
];

export function LandUseZones3D({
  onSelectZone,
}: {
  onSelectZone?: (zoneCode: string) => void;
}) {
  const showZoning = usePortStore((s) => s.layers.zoningMap);
  const padRef = useRef<THREE.InstancedMesh>(null);
  const borderRef = useRef<THREE.InstancedMesh>(null);

  const badgeTextures = useMemo(
    () => JNPT_MASTER_ZONES.map((z) => getZoningBadgeTexture(z.code, z.title, z.area, z.color)),
    []
  );

  useEffect(() => {
    if (!showZoning || !padRef.current || !borderRef.current) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    JNPT_MASTER_ZONES.forEach((z, i) => {
      dummy.position.set(z.center[0], 0.32, z.center[1]);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(z.size[0], z.size[1], 1);
      dummy.updateMatrix();
      padRef.current!.setMatrixAt(i, dummy.matrix);
      color.set(z.color);
      padRef.current!.setColorAt(i, color);

      dummy.position.set(z.center[0], 0.55, z.center[1]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(z.size[0], 0.5, z.size[1]);
      dummy.updateMatrix();
      borderRef.current!.setMatrixAt(i, dummy.matrix);
      borderRef.current!.setColorAt(i, color);
    });

    padRef.current.instanceMatrix.needsUpdate = true;
    borderRef.current.instanceMatrix.needsUpdate = true;
    if (padRef.current.instanceColor) padRef.current.instanceColor.needsUpdate = true;
    if (borderRef.current.instanceColor) borderRef.current.instanceColor.needsUpdate = true;
  }, [showZoning]);

  if (!showZoning) return null;

  return (
    <group name="Official-JNPT-LandUse-Zones-Overlay">
      <instancedMesh
        ref={padRef}
        args={[undefined, undefined, JNPT_MASTER_ZONES.length]}
        onClick={(e) => {
          if (e.instanceId === undefined || !onSelectZone) return;
          e.stopPropagation();
          const z = JNPT_MASTER_ZONES[e.instanceId];
          if (z) onSelectZone(z.code);
        }}
      >
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial transparent opacity={0.22} depthWrite={false} />
      </instancedMesh>

      <instancedMesh ref={borderRef} args={[undefined, undefined, JNPT_MASTER_ZONES.length]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial wireframe transparent opacity={0.8} />
      </instancedMesh>

      {JNPT_MASTER_ZONES.map((z, idx) => (
        <mesh
          key={z.code}
          position={[z.center[0], z.badgeY, z.center[1]]}
          rotation={[-0.25, 0.52, 0]}
          onClick={(e) => {
            if (!onSelectZone) return;
            e.stopPropagation();
            onSelectZone(z.code);
          }}
        >
          <planeGeometry args={[18, 5.6]} />
          <meshBasicMaterial map={badgeTextures[idx]} transparent side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}
