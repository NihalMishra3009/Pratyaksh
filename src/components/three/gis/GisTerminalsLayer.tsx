import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { usePortStore } from '../../../store/usePortStore';
import { buildMergedGeometry, type GeometryPart } from '../../../utils/geoHelpers';
import {
  buildPolygonExtrudeGeometry,
  buildPolylineRibbonGeometry,
  TERMINAL_SPECS,
  type GisDataset,
} from '../../../utils/gisProjection';
import { getQuayConcreteTextures, getSafetyCurbTextures } from '../../../utils/pbrTextures';

export function GisTerminalsLayer({ dataset }: { dataset: GisDataset }) {
  const showDocks = usePortStore((s) => s.layers.docks);
  const setSelectedEntity = usePortStore((s) => s.setSelectedEntity);
  const flyToPose = usePortStore((s) => s.flyToPose);

  const quayConcrete = useMemo(() => getQuayConcreteTextures(true), []);
  const curbPbr = useMemo(() => getSafetyCurbTextures(24), []);
  const bmctCranesRef = useRef<THREE.InstancedMesh>(null);
  const bmctBoxesRef = useRef<THREE.InstancedMesh>(null);

  // Extrude ALL real GeoJSON offshore piers + approach bridges (1 merged concrete geometry!)
  const { mergedPiersGeo, mergedApproachBridgesGeo, bmctCraneGeo } = useMemo(() => {
    const pierParts: GeometryPart[] = [];
    dataset.pierPolys.forEach((p) => {
      if (Math.abs(p.cx) > 250 || Math.abs(p.cz) > 250) return;
      const g = buildPolygonExtrudeGeometry(p.ring, 0.72, false);
      if (g) pierParts.push({ geo: g, pos: [0, -0.25, 0] });
    });

    dataset.pierLines.forEach((l) => {
      if (l.points.length < 2) return;
      if (Math.abs(l.points[0][0]) > 250 || Math.abs(l.points[0][1]) > 250) return;
      const g = buildPolylineRibbonGeometry(l.points, 1.4, -0.25, 0.45);
      if (g) pierParts.push({ geo: g, pos: [0, 0, 0] });
    });

    // Crisp white concrete water-spanning approach bridges linking NSIGT/NSICT/GTI & NSFT & BMCT to mainland yards
    const bridgeParts: GeometryPart[] = [];
    const bridgePaths: [number, number][][] = [
      [[19, -142], [35, -124]], // GTI North bridge
      [[2, -104], [24, -95]], // GTI / NSICT bridge
      [[-10, -78], [14, -71]], // NSICT central bridge
      [[-20, -40], [-3, -34]], // NSIGT SW bridge
      [[-58, -6], [-43, 6]], // NSFT North bridge
      [[-76, 34], [-52, 52]], // NSFT Main bridge
      [[-84, 74], [-64, 66]], // BPCL Liquid bridge
      [[-118, 114], [-94, 96]], // BMCT approach bridge
    ];
    bridgePaths.forEach((pts) => {
      const bg = buildPolylineRibbonGeometry(pts, 2.2, 0.12, 0.52);
      if (bg) bridgeParts.push({ geo: bg, pos: [0, 0, 0] });
    });

    const pGeo = pierParts.length > 0 ? buildMergedGeometry(pierParts) : null;
    const bGeo = bridgeParts.length > 0 ? buildMergedGeometry(bridgeParts) : null;
    pierParts.forEach((p) => p.geo.dispose());
    bridgeParts.forEach((p) => p.geo.dispose());

    // Compact crane silhouette for BMCT (24 quay cranes along 2,000m terminal)
    const leg = new THREE.BoxGeometry(0.42, 6.4, 0.42);
    const boom = new THREE.BoxGeometry(10.5, 0.55, 1.2);
    const cGeo = buildMergedGeometry([
      { geo: leg, pos: [-1.2, 3.2, -1.2] },
      { geo: leg, pos: [-1.2, 3.2, 1.2] },
      { geo: leg, pos: [1.2, 3.2, -1.2] },
      { geo: leg, pos: [1.2, 3.2, 1.2] },
      { geo: boom, pos: [-1.5, 6.4, 0] },
    ]);
    leg.dispose();
    boom.dispose();

    return { mergedPiersGeo: pGeo, mergedApproachBridgesGeo: bGeo, bmctCraneGeo: cGeo };
  }, [dataset.pierPolys, dataset.pierLines]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    // BMCT Quay Cranes (12 visible representative cranes along 2,000m deep berth)
    if (bmctCranesRef.current) {
      for (let i = 0; i < 12; i++) {
        const u = (i - 5.5) * 5.4;
        const rotY = -0.719;
        const cx = -126 + u * Math.sin(rotY);
        const cz = 118 + u * Math.cos(rotY);
        dummy.position.set(cx, 0.45, cz);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        bmctCranesRef.current.setMatrixAt(i, dummy.matrix);
      }
      bmctCranesRef.current.instanceMatrix.needsUpdate = true;
      bmctCranesRef.current.matrixAutoUpdate = false;
    }

    // BMCT Backup Yard Container Stacks
    if (bmctBoxesRef.current) {
      let idx = 0;
      const rotY = -0.719;
      const s = Math.sin(rotY);
      const c = Math.cos(rotY);
      for (let row = 0; row < 5; row++) {
        for (let bay = 0; bay < 14; bay++) {
          const lx = 5.5 + row * 1.4;
          const lz = (bay - 6.5) * 3.8;
          const x = -126 + lx * c + lz * s;
          const z = 118 - lx * s + lz * c;
          dummy.position.set(x, 0.88, z);
          dummy.rotation.set(0, rotY, 0);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          bmctBoxesRef.current.setMatrixAt(idx++, dummy.matrix);
        }
      }
      bmctBoxesRef.current.count = idx;
      bmctBoxesRef.current.instanceMatrix.needsUpdate = true;
      bmctBoxesRef.current.matrixAutoUpdate = false;
    }
  }, []);

  if (!showDocks) return null;

  return (
    <group name="GIS-OffshoreTerminalsAndBridges">
      {mergedPiersGeo && (
        <mesh geometry={mergedPiersGeo} receiveShadow>
          <meshStandardMaterial
            map={quayConcrete.map}
            bumpMap={quayConcrete.bumpMap}
            bumpScale={0.02}
            roughnessMap={quayConcrete.roughnessMap}
            roughness={0.86}
          />
        </mesh>
      )}

      {/* White Concrete Water-Spanning Approach Bridges (matching satellite top view) */}
      {mergedApproachBridgesGeo && (
        <mesh geometry={mergedApproachBridgesGeo} castShadow receiveShadow>
          <meshStandardMaterial color="#E5E7EB" roughness={0.68} />
        </mesh>
      )}

      {/* BMCT (4th Container Terminal) Cranes & Backup Yard Stacks */}
      <instancedMesh ref={bmctCranesRef} geometry={bmctCraneGeo} args={[undefined, undefined, 12]} castShadow>
        <meshStandardMaterial color="#15549A" roughness={0.44} metalness={0.55} />
      </instancedMesh>
      <instancedMesh ref={bmctBoxesRef} args={[undefined, undefined, 80]} receiveShadow>
        <boxGeometry args={[0.9, 0.85, 3.2]} />
        <meshStandardMaterial map={curbPbr.map} color="#94A3B8" roughness={0.68} />
      </instancedMesh>

      {/* Clickable Terminal Beacon Pads for Official Spec Inspector */}
      {TERMINAL_SPECS.map((t) => (
        <mesh
          key={t.id}
          position={[t.pos[0], 0.56, t.pos[2]]}
          rotation={[-Math.PI / 2, 0, t.rotY]}
          onClick={(e) => {
            e.stopPropagation();
            setSelectedEntity({ kind: 'terminal', id: t.id });
            flyToPose({
              position: [t.pos[0] + 34, 28, t.pos[2] + 34],
              target: [t.pos[0], 2, t.pos[2]],
            });
          }}
        >
          <planeGeometry args={[3.4, 8.5]} />
          <meshStandardMaterial color="#0284C7" emissive="#38BDF8" emissiveIntensity={0.9} transparent opacity={0.45} />
        </mesh>
      ))}
    </group>
  );
}
