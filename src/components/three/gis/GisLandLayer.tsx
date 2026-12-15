import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { usePortStore } from '../../../store/usePortStore';
import { buildMergedGeometry, type GeometryPart } from '../../../utils/geoHelpers';
import {
  buildPolygonExtrudeGeometry,
  type GisDataset,
} from '../../../utils/gisProjection';
import { getLeafyCanopyTexture } from '../../../utils/pbrTextures';

function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function ridgeFbm(x: number, y: number): number {
  let sum = 0;
  let amp = 0.52;
  let freq = 1.0;
  for (let i = 0; i < 5; i++) {
    const n = noise2(x * freq, y * freq) * 2 - 1;
    const ridge = 1.0 - Math.abs(n);
    sum += ridge * ridge * amp;
    freq *= 2.08;
    amp *= 0.48;
  }
  return sum;
}

function createSmoothMoundGeo(
  width: number,
  depth: number,
  maxHeight: number,
  seed: number,
  cols: [string, string, string]
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, depth, 40, 40);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c0 = new THREE.Color(cols[0]);
  const c1 = new THREE.Color(cols[1]);
  const c2 = new THREE.Color(cols[2]);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const pz = pos.getZ(i);
    const nx = px / (width * 0.5);
    const nz = pz / (depth * 0.5);
    const radial = Math.max(0, 1 - (nx * nx * 0.92 + nz * nz * 0.92));
    const env = Math.pow(radial, 1.4);
    const n = noise2(px * 0.04 + seed, pz * 0.04 + seed * 1.3) * 0.65 + noise2(px * 0.09 + seed * 2, pz * 0.09) * 0.35;
    const h = Math.max(0, (0.45 + n * 0.85) * maxHeight * env);
    pos.setY(i, h);

    const r = Math.min(1, h / maxHeight);
    if (r < 0.5) tmp.copy(c0).lerp(c1, r * 2);
    else tmp.copy(c1).lerp(c2, (r - 0.5) * 2);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function createSahyadriRangeGeo(maxHeight: number, seedOffset: number): THREE.BufferGeometry {
  const width = 2200;
  const depth = 360;
  const geo = new THREE.PlaneGeometry(width, depth, 110, 28);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const lowCol = new THREE.Color('#3b4d3b');
  const midCol = new THREE.Color('#5a6368');
  const peakCol = new THREE.Color('#7c90a3');
  const tmpCol = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const pz = pos.getZ(i);
    const zNorm = (pz + depth / 2) / depth;
    const xNorm = (px + width / 2) / width;
    const envelope = Math.pow(Math.sin(zNorm * Math.PI), 1.3) * Math.pow(Math.sin(Math.min(1, Math.max(0, xNorm)) * Math.PI), 0.35);

    const fbmVal = ridgeFbm(px * 0.005 + seedOffset, pz * 0.007 + seedOffset * 1.7);
    const h = Math.max(0, (fbmVal - 0.12) * maxHeight * envelope);
    pos.setY(i, h);

    const hRatio = Math.min(1, h / (maxHeight * 0.68));
    if (hRatio < 0.48) tmpCol.copy(lowCol).lerp(midCol, hRatio / 0.48);
    else tmpCol.copy(midCol).lerp(peakCol, (hRatio - 0.48) / 0.52);

    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export function GisLandLayer({ dataset }: { dataset: GisDataset }) {
  const showNature = usePortStore((s) => s.layers.nature);
  const foliageRef = useRef<THREE.InstancedMesh>(null);
  const anchoredHullRef = useRef<THREE.InstancedMesh>(null);
  const anchoredBridgeRef = useRef<THREE.InstancedMesh>(null);
  const leafyTex = useMemo(() => getLeafyCanopyTexture(), []);

  // Extrude exact stitched OSM Nhava Sheva mainland peninsula & Elephanta Island coastline
  const { mainlandGeo, elephantaCoastGeo } = useMemo(() => {
    const main = buildPolygonExtrudeGeometry(dataset.mainlandCoastPolygon, 1.05, false);
    const el = buildPolygonExtrudeGeometry(dataset.elephantaPolygon, 1.4, true);
    return { mainlandGeo: main, elephantaCoastGeo: el };
  }, [dataset.mainlandCoastPolygon, dataset.elephantaPolygon]);

  // Merged natural landforms: ASSUMED ~85m (8.5u) 233.3 ha Green Zone Hill + Elephanta (~45m) + Sahyadri horizon
  const mergedHillsGeo = useMemo(() => {
    const greenHill = createSmoothMoundGeo(115, 145, 8.6, 3.1, ['#375130', '#48663d', '#5c784e']);
    const elephantaHill = createSmoothMoundGeo(135, 165, 5.2, 8.7, ['#3a5038', '#4c6347', '#61725c']);
    const northRidge = createSahyadriRangeGeo(64, 4.2);
    const eastRidge = createSahyadriRangeGeo(56, 11.7);

    const g = buildMergedGeometry([
      { geo: greenHill, pos: [112, 0.02, 128] },
      { geo: elephantaHill, pos: [-156, 0.6, -140] },
      { geo: northRidge, pos: [150, -0.3, -520] },
      { geo: eastRidge, pos: [480, -0.3, -40], rot: [0, -Math.PI / 2, 0] },
    ]);
    greenHill.dispose();
    elephantaHill.dispose();
    northRidge.dispose();
    eastRidge.dispose();
    return g;
  }, []);

  // Merged GeoJSON Mangrove/Wetland polygons + Nhava Creek & Eco-Park ponds
  const { mangroveGeo, creekPondsGeo, industrialPadGeo } = useMemo(() => {
    const mangParts: GeometryPart[] = [];
    dataset.mangrovePolys.forEach((p) => {
      if (p.ring.length < 3) return;
      const g = buildPolygonExtrudeGeometry(p.ring, 0.14, false);
      if (g) mangParts.push({ geo: g, pos: [0, -0.04, 0] });
    });

    const pondParts: GeometryPart[] = [];
    dataset.waterPolys.forEach((p) => {
      if (p.ring.length < 3) return;
      const g = buildPolygonExtrudeGeometry(p.ring, 0.08, false);
      if (g) pondParts.push({ geo: g, pos: [0, 0.02, 0] });
    });

    // Port Industrial Yard Pad matching real JNPA OSM boundary (-30..105, -140..135)
    const indParts: GeometryPart[] = [];
    dataset.landusePolys.forEach((p) => {
      if (p.kind !== 'industrial' && p.kind !== 'depot' && p.kind !== 'construction') return;
      if (Math.abs(p.cx) > 350 || Math.abs(p.cz) > 350) return;
      const g = buildPolygonExtrudeGeometry(p.ring, 0.08, false);
      if (g) indParts.push({ geo: g, pos: [0, 0.02, 0] });
    });

    const mGeo = mangParts.length > 0 ? buildMergedGeometry(mangParts) : null;
    const pGeo = pondParts.length > 0 ? buildMergedGeometry(pondParts) : null;
    const iGeo = indParts.length > 0 ? buildMergedGeometry(indParts) : null;

    mangParts.forEach((p) => p.geo.dispose());
    pondParts.forEach((p) => p.geo.dispose());
    indParts.forEach((p) => p.geo.dispose());
    return { mangroveGeo: mGeo, creekPondsGeo: pGeo, industrialPadGeo: iGeo };
  }, [dataset.mangrovePolys, dataset.waterPolys, dataset.landusePolys]);

  // Instanced foliage covering Green Zone Hill, Elephanta Island, & Nhava Creek / Wetland mangroves (1 draw call!)
  const foliageItems = useMemo(() => {
    const arr: { pos: [number, number, number]; sc: number; col: string }[] = [];
    // Green Zone Hill (X=112, Z=128)
    for (let i = 0; i < 85; i++) {
      const rx = (hash2(i, 7) - 0.5) * 90;
      const rz = (hash2(i, 19) - 0.5) * 110;
      const distSq = (rx / 56) ** 2 + (rz / 70) ** 2;
      if (distSq > 0.85) continue;
      const h = 8.6 * Math.pow(1 - distSq, 1.4) * 0.65;
      arr.push({
        pos: [112 + rx, h + 1.1, 128 + rz],
        sc: 2.2 + hash2(i, 31) * 1.8,
        col: i % 3 === 0 ? '#37522f' : i % 3 === 1 ? '#47643b' : '#2f4528',
      });
    }
    // Elephanta Island forest (-156, -140)
    for (let i = 0; i < 55; i++) {
      const rx = (hash2(i, 41) - 0.5) * 95;
      const rz = (hash2(i, 53) - 0.5) * 125;
      arr.push({
        pos: [-156 + rx, 3.0 + hash2(i, 61) * 2.5, -140 + rz],
        sc: 3.0 + hash2(i, 71) * 2.2,
        col: i % 2 === 0 ? '#395235' : '#4a6443',
      });
    }
    // Nhava Creek / Mangroves north-east (X=60..220, Z=-240..-95)
    for (let i = 0; i < 90; i++) {
      const x = 48 + hash2(i, 83) * 190;
      const z = -255 + hash2(i, 97) * 145;
      arr.push({
        pos: [x, 0.95, z],
        sc: 1.9 + hash2(i, 107) * 1.6,
        col: i % 2 === 0 ? '#2b4d37' : '#385d3d',
      });
    }
    return arr;
  }, []);

  const anchoredShips = useMemo(
    () => [
      { pos: [-165, -0.35, -35] as [number, number, number], rot: -0.45, scale: 0.72 },
      { pos: [-215, -0.35, 35] as [number, number, number], rot: -0.55, scale: 0.85 },
      { pos: [-195, -0.35, -80] as [number, number, number], rot: -0.32, scale: 0.68 },
      { pos: [-240, -0.35, 115] as [number, number, number], rot: -0.75, scale: 0.8 },
    ],
    []
  );

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (foliageRef.current && showNature) {
      foliageItems.forEach((f, i) => {
        dummy.position.set(...f.pos);
        dummy.rotation.set(0.16, (i * 0.7) % Math.PI, 0);
        dummy.scale.set(f.sc, f.sc * 0.86, f.sc);
        dummy.updateMatrix();
        foliageRef.current!.setMatrixAt(i * 2, dummy.matrix);

        dummy.rotation.set(0.16, ((i * 0.7) % Math.PI) + Math.PI / 2, 0);
        dummy.updateMatrix();
        foliageRef.current!.setMatrixAt(i * 2 + 1, dummy.matrix);

        color.set(f.col);
        foliageRef.current!.setColorAt(i * 2, color);
        foliageRef.current!.setColorAt(i * 2 + 1, color);
      });
      foliageRef.current.instanceMatrix.needsUpdate = true;
      if (foliageRef.current.instanceColor) foliageRef.current.instanceColor.needsUpdate = true;
      foliageRef.current.matrixAutoUpdate = false;
    }

    if (anchoredHullRef.current && anchoredBridgeRef.current) {
      anchoredShips.forEach((s, i) => {
        dummy.position.set(s.pos[0], s.pos[1] + 0.85 * s.scale, s.pos[2]);
        dummy.rotation.set(0, s.rot, 0);
        dummy.scale.setScalar(s.scale);
        dummy.updateMatrix();
        anchoredHullRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(
          s.pos[0] - Math.sin(s.rot) * 5.2 * s.scale,
          s.pos[1] + 2.1 * s.scale,
          s.pos[2] - Math.cos(s.rot) * 5.2 * s.scale
        );
        dummy.updateMatrix();
        anchoredBridgeRef.current!.setMatrixAt(i, dummy.matrix);
      });
      anchoredHullRef.current.instanceMatrix.needsUpdate = true;
      anchoredBridgeRef.current.instanceMatrix.needsUpdate = true;
      anchoredHullRef.current.matrixAutoUpdate = false;
      anchoredBridgeRef.current.matrixAutoUpdate = false;
    }
  }, [foliageItems, anchoredShips, showNature]);

  return (
    <group name="GIS-MainlandElephantaGreenHillAndMangroves">
      {/* Real OSM Stitched Nhava Sheva Mainland Peninsula */}
      {mainlandGeo && (
        <mesh geometry={mainlandGeo} position={[0, -0.95, 0]} receiveShadow>
          <meshStandardMaterial color="#586650" roughness={0.94} />
        </mesh>
      )}

      {/* Real OSM Elephanta Island (Gharapuri) Coastline Base */}
      {elephantaCoastGeo && (
        <mesh geometry={elephantaCoastGeo} position={[0, -0.5, 0]}>
          <meshStandardMaterial color="#43583c" roughness={0.92} />
        </mesh>
      )}

      {/* Real OSM Industrial & Port Hardstand Pads */}
      {industrialPadGeo && (
        <mesh geometry={industrialPadGeo} receiveShadow>
          <meshStandardMaterial color="#7C7A74" roughness={0.9} />
        </mesh>
      )}

      {/* Real OSM Nhava Creek Ponds & Retention Basins */}
      {creekPondsGeo && (
        <mesh geometry={creekPondsGeo}>
          <meshStandardMaterial color="#185b70" roughness={0.25} metalness={0.35} />
        </mesh>
      )}

      {/* Real OSM Wetlands / Mangroves + Wooded Terrain */}
      {showNature && (
        <>
          {mangroveGeo && (
            <mesh geometry={mangroveGeo}>
              <meshStandardMaterial color="#34563a" roughness={0.95} />
            </mesh>
          )}
          <mesh geometry={mergedHillsGeo} receiveShadow>
            <meshStandardMaterial vertexColors roughness={0.92} flatShading={false} />
          </mesh>
          <instancedMesh ref={foliageRef} args={[undefined, undefined, foliageItems.length * 2]}>
            <planeGeometry args={[1, 1]} />
            <meshStandardMaterial map={leafyTex} alphaTest={0.48} side={THREE.DoubleSide} roughness={0.88} />
          </instancedMesh>
        </>
      )}

      {/* Anchored Ships in Elephanta / Mumbai Harbour Channel */}
      <instancedMesh ref={anchoredHullRef} args={[undefined, undefined, anchoredShips.length]}>
        <boxGeometry args={[3.2, 1.5, 16]} />
        <meshStandardMaterial color="#1E293B" roughness={0.68} />
      </instancedMesh>
      <instancedMesh ref={anchoredBridgeRef} args={[undefined, undefined, anchoredShips.length]}>
        <boxGeometry args={[2.5, 1.9, 2.8]} />
        <meshStandardMaterial color="#E2E8F0" roughness={0.48} />
      </instancedMesh>
    </group>
  );
}
