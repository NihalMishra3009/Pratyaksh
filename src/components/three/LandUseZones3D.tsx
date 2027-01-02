import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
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
  hideFloatingBadge?: boolean;
}

export const JNPT_MASTER_ZONES: JnptZoneDef[] = [
  {
    code: 'ZONE 1',
    title: 'Custom Bond Port & ICD Rail',
    area: '176.9 ha',
    color: '#38bdf8',
    center: [-10, 6],
    size: [74, 156],
    badgeY: 13.5,
  },
  {
    code: 'ZONE 2',
    title: 'Green Zone Hill & Admin Foothills',
    area: '233.3 ha',
    color: '#22c55e',
    center: [142, 54],
    size: [115, 130],
    badgeY: 15,
    hideFloatingBadge: true,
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
    badgeY: 13.8,
  },
  {
    code: 'ZONE 5',
    title: 'CFS Export Yard & JNPA SEZ',
    area: '277.38 ha',
    color: '#ec4899',
    center: [188, -40],
    size: [56, 56],
    badgeY: 9,
    hideFloatingBadge: true,
  },
  {
    code: 'ZONE 6',
    title: 'JNPA Township (Uran Rd)',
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
  const activeSector = usePortStore((s) => s.activeSector);
  const padRef = useRef<THREE.InstancedMesh>(null);
  const signRefs = useRef<(THREE.Mesh | null)[]>([]);

  useFrame(({ camera }) => {
    if (!showZoning) return;
    for (let i = 0; i < JNPT_MASTER_ZONES.length; i++) {
      const m = signRefs.current[i];
      if (!m) continue;
      const z = JNPT_MASTER_ZONES[i];
      const yaw = Math.atan2(camera.position.x - z.center[0], camera.position.z - z.center[1]);
      m.rotation.set(0, yaw, 0);
    }
  });

  const badgeTextures = useMemo(
    () => JNPT_MASTER_ZONES.map((z) => getZoningBadgeTexture(z.code, z.title, z.area, z.color)),
    []
  );

  // Clean outer-perimeter-only LineSegments geometry (zero diagonal triangles across hills or pads)
  const perimeterGeo = useMemo(() => {
    const positions: number[] = [];
    const colors: number[] = [];
    const c = new THREE.Color();
    JNPT_MASTER_ZONES.forEach((z) => {
      c.set(z.color);
      const x0 = z.center[0] - z.size[0] * 0.5;
      const x1 = z.center[0] + z.size[0] * 0.5;
      const z0 = z.center[1] - z.size[1] * 0.5;
      const z1 = z.center[1] + z.size[1] * 0.5;
      const y = 0.72;
      const segs: [number, number, number, number][] = [
        [x0, z0, x1, z0],
        [x1, z0, x1, z1],
        [x1, z1, x0, z1],
        [x0, z1, x0, z0],
      ];
      segs.forEach(([ax, az, bx, bz]) => {
        positions.push(ax, y, az, bx, y, bz);
        colors.push(c.r, c.g, c.b, c.r, c.g, c.b);
      });
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return g;
  }, []);

  useEffect(() => {
    if (!showZoning || !padRef.current) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    JNPT_MASTER_ZONES.forEach((z, i) => {
      dummy.position.set(z.center[0], 0.34, z.center[1]);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(z.size[0], z.size[1], 1);
      dummy.updateMatrix();
      padRef.current!.setMatrixAt(i, dummy.matrix);
      const isHighlighted =
        (activeSector === 'WAREHOUSE' && z.code === 'ZONE 4A/B') ||
        ((activeSector === 'DOCKS' || activeSector === 'YARD' || activeSector === 'TRANSPORT') &&
          z.code === 'ZONE 1');
      color.set(isHighlighted ? '#22d3ee' : z.color);
      padRef.current!.setColorAt(i, color);
    });

    padRef.current.instanceMatrix.needsUpdate = true;
    if (padRef.current.instanceColor) padRef.current.instanceColor.needsUpdate = true;
  }, [showZoning, activeSector]);

  if (!showZoning) return null;

  return (
    <group name="Official-JNPA-LandUse-Zones-Overlay">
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
        <meshBasicMaterial transparent opacity={0.14} depthWrite={false} />
      </instancedMesh>

      <lineSegments geometry={perimeterGeo}>
        <lineBasicMaterial vertexColors transparent opacity={0.88} />
      </lineSegments>

      {JNPT_MASTER_ZONES.map((z, idx) =>
        z.hideFloatingBadge ? null : (
          <mesh
            key={z.code}
            ref={(el) => {
              signRefs.current[idx] = el;
            }}
            position={[z.center[0], z.badgeY, z.center[1]]}
            rotation={[0, 0, 0]}
            onClick={(e) => {
              if (!onSelectZone) return;
              e.stopPropagation();
              onSelectZone(z.code);
            }}
          >
            <planeGeometry args={[15, 4.6]} />
            <meshBasicMaterial map={badgeTextures[idx]} transparent side={THREE.FrontSide} />
          </mesh>
        )
      )}
    </group>
  );
}
