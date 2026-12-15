import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { buildMergedGeometry, type GeometryPart } from '../../../utils/geoHelpers';
import { buildPolygonExtrudeGeometry, type GisDataset } from '../../../utils/gisProjection';
import { getCustomOfficeFacadeTexture, getJnptAdminFacadeTexture, getTankFarmOperatorSignTexture } from '../../../utils/pbrTextures';

export function GisBuildingsLayer({ dataset }: { dataset: GisDataset }) {
  const tankBodyRef = useRef<THREE.InstancedMesh>(null);
  const tankRoofRef = useRef<THREE.InstancedMesh>(null);

  const adminFacade = useMemo(() => getJnptAdminFacadeTexture(), []);
  const tankOperatorTex = useMemo(() => getTankFarmOperatorSignTexture(), []);
  const customOfficeTex = useMemo(() => getCustomOfficeFacadeTexture(), []);

  // Extrude real OSM building footprints cleanly into 1 merged BufferGeometry (skipping interactive yard/warehouse slots)
  const mergedOsmBuildingsGeo = useMemo(() => {
    const parts: GeometryPart[] = [];
    dataset.buildings.forEach((b, idx) => {
      if (Math.abs(b.cx) > 320 || Math.abs(b.cz) > 320) return;
      // Avoid clipping with our interactive Open Yard (X=-22..20, Z=-2..38) and 5 X-Ray Warehouses (X=40..56, Z=-80..52)
      if (b.cx > -22 && b.cx < 20 && b.cz > -2 && b.cz < 38) return;
      if (b.cx > 40 && b.cx < 58 && b.cz > -80 && b.cz < 52) return;

      // ASSUMED heights from building type/area (0.8u..2.2u = 8m..22m)
      const h = b.kind === 'warehouse' || b.kind === 'industrial' ? 1.15 : b.areaSqM > 1500 ? 1.55 : 0.8 + (idx % 3) * 0.22;
      const g = buildPolygonExtrudeGeometry(b.ring, h, false);
      if (g) parts.push({ geo: g, pos: [0, 0.04, 0] });
    });

    const merged = parts.length > 0 ? buildMergedGeometry(parts) : null;
    parts.forEach((p) => p.geo.dispose());
    return merged;
  }, [dataset.buildings]);

  // Real OSM 46 cylindrical storage tanks + Zone 3 Tank Farm cluster supplement (when OSM tanks sit further east/south)
  const tankInstances = useMemo(() => {
    const list: { x: number; z: number; r: number; h: number }[] = dataset.tanks
      .filter((t) => Math.abs(t.cx) < 350 && Math.abs(t.cz) < 350)
      .map((t, i) => ({
        x: t.cx,
        z: t.cz,
        r: Math.max(0.85, Math.min(2.4, t.radius)),
        h: 1.4 + (i % 4) * 0.25, // ASSUMED 14m..21.5m industrial tank height
      }));

    // Add Zone 3 Liquid Tank Farm Wedge cluster (X=96..126, Z=-78..-32) aligned with NH-4B & Custom House
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        list.push({
          x: 98 + row * 6.8,
          z: -74 + col * 10.5 + (row % 2) * 2.2,
          r: 2.1 + ((row + col) % 2) * 0.45,
          h: 1.8 + ((row * 3 + col) % 3) * 0.3,
        });
      }
    }
    return list;
  }, [dataset.tanks]);

  useEffect(() => {
    if (!tankBodyRef.current || !tankRoofRef.current) return;
    const dummy = new THREE.Object3D();
    tankInstances.forEach((t, i) => {
      dummy.position.set(t.x, 0.05 + t.h / 2, t.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(t.r, t.h, t.r);
      dummy.updateMatrix();
      tankBodyRef.current!.setMatrixAt(i, dummy.matrix);

      dummy.position.set(t.x, 0.05 + t.h + 0.22, t.z);
      dummy.scale.set(t.r + 0.05, 0.44, t.r + 0.05);
      dummy.updateMatrix();
      tankRoofRef.current!.setMatrixAt(i, dummy.matrix);
    });
    tankBodyRef.current.instanceMatrix.needsUpdate = true;
    tankRoofRef.current.instanceMatrix.needsUpdate = true;
    tankBodyRef.current.matrixAutoUpdate = false;
    tankRoofRef.current.matrixAutoUpdate = false;
  }, [tankInstances]);

  return (
    <group name="GIS-OSMBuildingsAdminAndZone3TankFarm">
      {mergedOsmBuildingsGeo && (
        <mesh geometry={mergedOsmBuildingsGeo} castShadow receiveShadow>
          <meshStandardMaterial color="#D5D9DF" roughness={0.78} />
        </mesh>
      )}

      {/* Real OSM + Zone 3 Storage Tanks (2 instanced draws) */}
      {tankInstances.length > 0 && (
        <>
          <instancedMesh ref={tankBodyRef} args={[undefined, undefined, tankInstances.length]} receiveShadow>
            <cylinderGeometry args={[1, 1, 1, 16]} />
            <meshStandardMaterial color="#F1F5F9" roughness={0.44} metalness={0.22} />
          </instancedMesh>
          <instancedMesh ref={tankRoofRef} args={[undefined, undefined, tankInstances.length]}>
            <coneGeometry args={[1, 1, 16]} />
            <meshStandardMaterial color="#F8FAFC" roughness={0.42} metalness={0.24} />
          </instancedMesh>
        </>
      )}

      {/* Zone 3 Tank Farm Bund & Operator Signboard */}
      <mesh position={[108, 0.06, -56]} receiveShadow>
        <boxGeometry args={[28, 0.12, 46]} />
        <meshStandardMaterial color="#8E8B84" roughness={0.9} />
      </mesh>
      <mesh position={[93.5, 2.4, -56]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[14, 3.5]} />
        <meshStandardMaterial map={tankOperatorTex} roughness={0.35} />
      </mesh>

      {/* JNPT Custom House near NH-4B Boulevard */}
      <group position={[86, 0, -24]}>
        <mesh position={[0, 1.4, 0]} castShadow receiveShadow>
          <boxGeometry args={[5.5, 2.8, 8.5]} />
          <meshStandardMaterial color="#E5E7EB" roughness={0.68} />
        </mesh>
        <mesh position={[-2.8, 1.6, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[7.2, 2.4]} />
          <meshStandardMaterial map={customOfficeTex} roughness={0.4} />
        </mesh>
      </group>

      {/* JNPT Admin Building & Central Truck Parking at SW foothills of Green Zone Hill */}
      <group position={[18, 0, 74]}>
        <mesh position={[0, 1.8, 0]} castShadow receiveShadow>
          <boxGeometry args={[13.5, 3.6, 6.2]} />
          <meshStandardMaterial color="#E5E7EB" roughness={0.7} />
        </mesh>
        <mesh position={[0, 1.9, 3.16]}>
          <planeGeometry args={[11.2, 3.2]} />
          <meshStandardMaterial map={adminFacade.map} bumpMap={adminFacade.bumpMap} bumpScale={0.02} roughness={0.6} />
        </mesh>
      </group>
    </group>
  );
}
