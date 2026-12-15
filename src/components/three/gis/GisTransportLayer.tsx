import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { usePortStore } from '../../../store/usePortStore';
import { buildMergedGeometry, type GeometryPart } from '../../../utils/geoHelpers';
import { buildPolylineRibbonGeometry, type GisDataset } from '../../../utils/gisProjection';
import { getAsphaltRoadTextures, getRailBallastTextures } from '../../../utils/pbrTextures';

export function GisTransportLayer({ dataset }: { dataset: GisDataset }) {
  const showRail = usePortStore((s) => s.layers.rail);
  const showRoads = usePortStore((s) => s.layers.roads);
  const setSelectedEntity = usePortStore((s) => s.setSelectedEntity);

  const highwayPbr = useMemo(() => getAsphaltRoadTextures(1, 24), []);
  const ballastPbr = useMemo(() => getRailBallastTextures(), []);
  const catenaryRef = useRef<THREE.InstancedMesh>(null);

  // Build spatial rail sample list so ground roads NEVER sit under rail tracks
  const railSamples = useMemo(() => {
    const samples: [number, number][] = [];
    dataset.railways.forEach((r) => {
      for (let i = 0; i < r.points.length; i++) {
        const [x, z] = r.points[i];
        if (Math.abs(x) <= 320 && Math.abs(z) <= 320) {
          samples.push([x, z]);
        }
      }
    });
    return samples;
  }, [dataset.railways]);

  const { mergedRoadsGeo, mergedFlyoversGeo } = useMemo(() => {
    const roadParts: GeometryPart[] = [];
    const flyParts: GeometryPart[] = [];

    const nearRail = (x: number, z: number) => {
      for (let i = 0; i < railSamples.length; i++) {
        const dx = x - railSamples[i][0];
        const dz = z - railSamples[i][1];
        if (dx * dx + dz * dz < 9.0) return true;
      }
      return false;
    };

    dataset.roads.forEach((road) => {
      if (road.points.length < 2) return;
      const p0 = road.points[0];
      if (Math.abs(p0[0]) > 480 || Math.abs(p0[1]) > 480) return;

      const isFlyover = /flyover|bridge/i.test(road.name) || road.kind === 'motorway';
      if (isFlyover) {
        const g = buildPolylineRibbonGeometry(road.points, road.widthUnits, 0.9, 1.05);
        if (g) flyParts.push({ geo: g, pos: [0, 0, 0] });
        return;
      }

      // Split road into clean non-rail runs so ZERO asphalt mesh exists beneath any railway track
      let currentRun: [number, number][] = [];
      for (let i = 0; i < road.points.length; i++) {
        const pt = road.points[i];
        if (nearRail(pt[0], pt[1])) {
          if (currentRun.length >= 2) {
            const g = buildPolylineRibbonGeometry(currentRun, road.widthUnits, 0.03, 0.06);
            if (g) roadParts.push({ geo: g, pos: [0, 0, 0] });
          }
          currentRun = [];
        } else {
          currentRun.push(pt);
        }
      }
      if (currentRun.length >= 2) {
        const g = buildPolylineRibbonGeometry(currentRun, road.widthUnits, 0.03, 0.06);
        if (g) roadParts.push({ geo: g, pos: [0, 0, 0] });
      }
    });

    const rGeo = roadParts.length > 0 ? buildMergedGeometry(roadParts) : null;
    const fGeo = flyParts.length > 0 ? buildMergedGeometry(flyParts) : null;
    roadParts.forEach((p) => p.geo.dispose());
    flyParts.forEach((p) => p.geo.dispose());
    return { mergedRoadsGeo: rGeo, mergedFlyoversGeo: fGeo };
  }, [dataset.roads, railSamples]);

  // Build raised crushed-stone ballast & twin metallic steel rails directly from GeoJSON railways
  const { mergedBallastGeo, mergedSteelRailsGeo, catenaryTransforms } = useMemo(() => {
    const balParts: GeometryPart[] = [];
    const railParts: GeometryPart[] = [];
    const catTransforms: { x: number; z: number; rotY: number }[] = [];

    dataset.railways.forEach((rail, rIdx) => {
      if (rail.points.length < 2) return;
      const pts = rail.points.filter(([x, z]) => Math.abs(x) <= 520 && Math.abs(z) <= 520);
      if (pts.length < 2) return;

      const bGeo = buildPolylineRibbonGeometry(pts, 1.85, 0.04, 0.26);
      if (bGeo) balParts.push({ geo: bGeo, pos: [0, 0, 0] });

      // Offset left & right steel rail lines along each track polyline
      const leftPts: [number, number][] = [];
      const rightPts: [number, number][] = [];
      for (let i = 0; i < pts.length; i++) {
        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(pts.length - 1, i + 1)];
        let dx = next[0] - prev[0];
        let dz = next[1] - prev[1];
        const len = Math.hypot(dx, dz) || 1;
        dx /= len;
        dz /= len;
        const px = -dz * 0.22;
        const pz = dx * 0.22;
        leftPts.push([pts[i][0] - px, pts[i][1] - pz]);
        rightPts.push([pts[i][0] + px, pts[i][1] + pz]);

        if (rIdx % 2 === 0 && i % 3 === 0 && Math.abs(pts[i][0]) < 220 && Math.abs(pts[i][1]) < 220 && catTransforms.length < 28) {
          catTransforms.push({ x: pts[i][0], z: pts[i][1], rotY: Math.atan2(dx, dz) });
        }
      }
      const lGeo = buildPolylineRibbonGeometry(leftPts, 0.08, 0.27, 0.32);
      const rGeo = buildPolylineRibbonGeometry(rightPts, 0.08, 0.27, 0.32);
      if (lGeo) railParts.push({ geo: lGeo, pos: [0, 0, 0] });
      if (rGeo) railParts.push({ geo: rGeo, pos: [0, 0, 0] });
    });

    const mBal = balParts.length > 0 ? buildMergedGeometry(balParts) : null;
    const mRail = railParts.length > 0 ? buildMergedGeometry(railParts) : null;
    balParts.forEach((p) => p.geo.dispose());
    railParts.forEach((p) => p.geo.dispose());

    return { mergedBallastGeo: mBal, mergedSteelRailsGeo: mRail, catenaryTransforms: catTransforms };
  }, [dataset.railways]);

  const catenaryGeo = useMemo(() => {
    const post = new THREE.BoxGeometry(0.14, 2.6, 0.14);
    const beam = new THREE.BoxGeometry(3.2, 0.2, 0.22);
    const g = buildMergedGeometry([
      { geo: post, pos: [-1.5, 1.3, 0] },
      { geo: post, pos: [1.5, 1.3, 0] },
      { geo: beam, pos: [0, 2.55, 0] },
    ]);
    post.dispose();
    beam.dispose();
    return g;
  }, []);

  useEffect(() => {
    if (!catenaryRef.current || !showRail) return;
    const dummy = new THREE.Object3D();
    catenaryTransforms.forEach((c, i) => {
      dummy.position.set(c.x, 0.18, c.z);
      dummy.rotation.set(0, c.rotY, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      catenaryRef.current!.setMatrixAt(i, dummy.matrix);
    });
    catenaryRef.current.instanceMatrix.needsUpdate = true;
    catenaryRef.current.matrixAutoUpdate = false;
  }, [catenaryTransforms, showRail]);

  return (
    <group name="GIS-SeparatedRoadsAndRailways">
      {showRoads && mergedRoadsGeo && (
        <mesh geometry={mergedRoadsGeo} receiveShadow>
          <meshStandardMaterial
            map={highwayPbr.map}
            roughnessMap={highwayPbr.roughnessMap}
            roughness={0.86}
          />
        </mesh>
      )}

      {showRoads && mergedFlyoversGeo && (
        <mesh geometry={mergedFlyoversGeo} castShadow receiveShadow>
          <meshStandardMaterial color="#475569" roughness={0.78} />
        </mesh>
      )}

      {showRail && (
        <group
          onClick={(e) => {
            e.stopPropagation();
            setSelectedEntity({ kind: 'rail', id: 'RAIL-01' });
          }}
        >
          {mergedBallastGeo && (
            <mesh geometry={mergedBallastGeo} receiveShadow>
              <meshStandardMaterial
                map={ballastPbr.map}
                bumpMap={ballastPbr.bumpMap}
                bumpScale={0.04}
                roughness={0.94}
              />
            </mesh>
          )}
          {mergedSteelRailsGeo && (
            <mesh geometry={mergedSteelRailsGeo}>
              <meshStandardMaterial color="#CBD5E1" metalness={0.88} roughness={0.28} />
            </mesh>
          )}
          {catenaryTransforms.length > 0 && (
            <instancedMesh ref={catenaryRef} geometry={catenaryGeo} args={[undefined, undefined, catenaryTransforms.length]}>
              <meshStandardMaterial color="#94A3B8" metalness={0.75} roughness={0.35} />
            </instancedMesh>
          )}
        </group>
      )}
    </group>
  );
}
