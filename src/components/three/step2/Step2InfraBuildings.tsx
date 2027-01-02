import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore } from '../../../store/usePortStore';
import { WEATHER_PRESETS } from '../../../simulation/weatherConfig';
import { truckAgents } from '../../../simulation/truckController';
import { ROAD_EDGES, ROAD_NODES } from '../../../simulation/roadGraph';
import { NO_OP_RAYCAST } from '../sharedAssets';
import { buildMergedGeometry, type GeometryPart } from '../../../utils/geoHelpers';
import {
  ARTERIAL_CENTER_X,
  buildDashedStripeGeo,
  buildFlatRectGeo,
  CONCRETE_APRON_Y,
  getMinCorridorDistXZ,
  getRoadOrBridgeDeckY,
  getRobDeckYAtX,
  getRobSurfaceYAtX,
  ROAD_SURFACE_Y,
  ROB_DECK_Y,
  ROB_Z,
  sampleMainlandHillHeight,
  SERVICE_LANE_X1,
} from '../base/JnpaBaseMap';
import { PiecewiseFilletPath } from '../../../utils/roadFillet';
import {
  getCleanTarmacTextures,
  getHighwayGantrySignTexture,
  getJnpaTollFasciaTexture,
  getJnptAdminFacadeTexture,
  getLongitudinalCurbTexture,
  getPalmFrondTexture,
  getQuayConcreteTextures,
  getResidentialFacadeTexture,
  getTollLaneSignTexture,
  getWorldCurbTexture,
} from '../../../utils/pbrTextures';

function createCrossedPalmFrondsGeo(): THREE.BufferGeometry {
  const parts: GeometryPart[] = [];
  const f1 = new THREE.PlaneGeometry(1.75, 0.9);
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    parts.push({
      geo: f1,
      pos: [Math.cos(angle) * 0.55, 2.55, Math.sin(angle) * 0.55],
      rot: [0.38, angle, 0.15],
    });
  }
  const merged = buildMergedGeometry(parts);
  f1.dispose();
  return merged;
}

/** Builds a smoothly contoured 3D trapezoidal segment with independent sloped top & bottom elevations */
function buildContouredBoxSegment(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  w0: number,
  w1: number,
  yTop0: number,
  yTop1: number,
  yBot0: number,
  yBot1: number
): THREE.BufferGeometry {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz) || 1;
  const px = -dz / len;
  const pz = dx / len;
  const hw0 = w0 * 0.5;
  const hw1 = w1 * 0.5;

  const l0x = ax - px * hw0;
  const l0z = az - pz * hw0;
  const r0x = ax + px * hw0;
  const r0z = az + pz * hw0;
  const l1x = bx - px * hw1;
  const l1z = bz - pz * hw1;
  const r1x = bx + px * hw1;
  const r1z = bz + pz * hw1;

  const positions = [
    // Top face (0..3)
    l0x, yTop0, l0z,
    r0x, yTop0, r0z,
    l1x, yTop1, l1z,
    r1x, yTop1, r1z,
    // Bottom face (4..7) — independent sloped endpoints eliminate staircase undersides
    l0x, yBot0, l0z,
    r0x, yBot0, r0z,
    l1x, yBot1, l1z,
    r1x, yBot1, r1z,
  ];
  const uvs = [
    0, 0, 1, 0, 0, 1, 1, 1,
    0, 0, 1, 0, 0, 1, 1, 1,
  ];
  const indices = [
    0, 1, 2, 1, 3, 2, // top
    4, 6, 5, 5, 6, 7, // bottom soffit
    0, 2, 4, 2, 6, 4, // left wall
    1, 5, 3, 3, 5, 7, // right wall
    0, 4, 1, 1, 4, 5, // start cap
    2, 3, 6, 3, 7, 6, // end cap
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

const _carPos = new THREE.Vector3();
const _carAheadPos = new THREE.Vector3();
const _carBehindPos = new THREE.Vector3();
const _carTan = new THREE.Vector3();
const _carDummy = new THREE.Object3D();

export function Step2InfraBuildings({
  onSelectSection,
}: {
  onSelectSection: (id: string) => void;
}) {
  const nightMode = usePortStore((s) => s.nightMode);
  const weatherMode = usePortStore((s) => s.weatherMode);
  const weatherAffectsOps = usePortStore((s) => s.weatherAffectsOps);
  const windowsLit = nightMode || (weatherAffectsOps && WEATHER_PRESETS[weatherMode].lowVisibilityLights);
  const cleanTarmacPbr = useMemo(() => getCleanTarmacTextures(1, 1), []);
  const concretePbr = useMemo(() => getQuayConcreteTextures(false), []);
  const longCurbTex = useMemo(() => getLongitudinalCurbTexture(), []);
  const worldCurbTex = useMemo(() => getWorldCurbTexture(1), []);
  const adminPbr = useMemo(() => getJnptAdminFacadeTexture(), []);
  const gantryTex = useMemo(() => getHighwayGantrySignTexture(), []);
  const tollFasciaTex = useMemo(() => getJnpaTollFasciaTexture(), []);
  const laneOpenTex01 = useMemo(() => getTollLaneSignTexture('01', true), []);
  const laneOpenTex02 = useMemo(() => getTollLaneSignTexture('02', true), []);
  const laneOpenTex03 = useMemo(() => getTollLaneSignTexture('03', true), []);
  const laneOpenTex04 = useMemo(() => getTollLaneSignTexture('04', true), []);
  const palmTex = useMemo(() => getPalmFrondTexture(), []);
  const palmFrondsGeo = useMemo(() => createCrossedPalmFrondsGeo(), []);
  const residentialTex = useMemo(() => getResidentialFacadeTexture(), []);

  // Rail transfer connectors, East Logistics corridor & ROB (main highways & warehouse aprons are rendered by RoadGraphMesh)
  const {
    feederRoadsGeo,
    robDeckGeo,
    robAsphaltGeo,
    robParapetsGeo,
    robPiersGeo,
    robMarkingsGeo,
  } = useMemo(() => {
    const rParts: GeometryPart[] = [];

    // 1. Narrow flush entrance spur linking Service Lane into Admin Parking Drive Aisle (East/Zone 3 roads now owned by RoadGraphMesh)
    const adminEntry = buildFlatRectGeo(SERVICE_LANE_X1 - 0.1, 88.2, 44.8, 91.6, ROAD_SURFACE_Y);
    if (adminEntry) rParts.push({ geo: adminEntry, pos: [0, 0, 0] });

    const roads = buildMergedGeometry(rParts);
    rParts.forEach((p) => p.geo.dispose());

    // 6. Elevated Reinforced-Concrete Road Over Bridge (ROB at Z = ROB_Z = 66.5, clearing catenary + RMG span)
    const robDeckParts: GeometryPart[] = [];
    const robAspParts: GeometryPart[] = [];
    const robParaParts: GeometryPart[] = [];
    const robPierParts: GeometryPart[] = [];
    const robMarkParts: GeometryPart[] = [];

    const robW = 4.6;
    const robAspW = 3.8;

    // West Approach Apron (X=40.4..43.0): seamlessly grounded onto SERVICE_LANE (CONCRETE_APRON_Y=0.548)
    for (let step = 0; step < 4; step++) {
      const xa = 40.4 + (step / 4) * 2.6;
      const xb = 40.4 + ((step + 1) / 4) * 2.6;
      const t0 = step / 4;
      const t1 = (step + 1) / 4;
      const s0 = t0 * t0 * (3 - 2 * t0);
      const s1 = t1 * t1 * (3 - 2 * t1);
      const wDeck0 = THREE.MathUtils.lerp(5.8, robW, s0);
      const wDeck1 = THREE.MathUtils.lerp(5.8, robW, s1);
      const wAsp0 = THREE.MathUtils.lerp(5.0, robAspW, s0);
      const wAsp1 = THREE.MathUtils.lerp(5.0, robAspW, s1);
      const yDeck0 = THREE.MathUtils.lerp(CONCRETE_APRON_Y - 0.016, ROAD_SURFACE_Y - 0.01, s0);
      const yDeck1 = THREE.MathUtils.lerp(CONCRETE_APRON_Y - 0.016, ROAD_SURFACE_Y - 0.01, s1);
      const yAsp0 = getRobSurfaceYAtX(xa);
      const yAsp1 = getRobSurfaceYAtX(xb);
      robDeckParts.push({
        geo: buildContouredBoxSegment(xa, ROB_Z, xb, ROB_Z, wDeck0, wDeck1, yDeck0, yDeck1, 0.20, 0.20),
        pos: [0, 0, 0],
      });
      robAspParts.push({
        geo: buildContouredBoxSegment(xa, ROB_Z, xb, ROB_Z, wAsp0, wAsp1, yAsp0, yAsp1, yAsp0 - 0.025, yAsp1 - 0.025),
        pos: [0, 0, 0],
      });
    }
    // West flared safety bullnose wing curbs (X=41.8..43.0, tapering flush onto CONCRETE_APRON_Y at X=41.8)
    for (let step = 0; step < 3; step++) {
      const xa = 41.8 + (step / 3) * 1.2;
      const xb = 41.8 + ((step + 1) / 3) * 1.2;
      const t0 = step / 3;
      const t1 = (step + 1) / 3;
      const s0 = t0 * t0 * (3 - 2 * t0);
      const s1 = t1 * t1 * (3 - 2 * t1);
      const dz0 = THREE.MathUtils.lerp(2.56, 2.16, s0);
      const dz1 = THREE.MathUtils.lerp(2.56, 2.16, s1);
      const top0 = THREE.MathUtils.lerp(CONCRETE_APRON_Y + 0.025, ROAD_SURFACE_Y + 0.38, s0);
      const top1 = THREE.MathUtils.lerp(CONCRETE_APRON_Y + 0.025, ROAD_SURFACE_Y + 0.38, s1);
      [-1, 1].forEach((side) => {
        robParaParts.push({
          geo: buildContouredBoxSegment(xa, ROB_Z + side * dz0, xb, ROB_Z + side * dz1, 0.24, 0.24, top0, top1, 0.36, 0.36),
          pos: [0, 0, 0],
        });
      });
    }

    // West ramp (X=43..59), Elevated main span (X=59..77.5), East ramp (X=77.5..91.5)
    // Solid sloped MSE abutment walls grounded to y=0.20 at both ends (43..48.5 & 84.5..91.5), continuous soffit across span
    const robXs: number[] = [];
    for (let i = 0; i <= 20; i++) robXs.push(43.0 + (i / 20) * (59.0 - 43.0));
    for (let i = 1; i <= 8; i++) robXs.push(59.0 + (i / 8) * (77.5 - 59.0));
    for (let i = 1; i <= 18; i++) robXs.push(77.5 + (i / 18) * (91.5 - 77.5));

    for (let i = 0; i < robXs.length - 1; i++) {
      const sx = robXs[i];
      const x1 = robXs[i + 1];
      const y0 = getRobDeckYAtX(sx);
      const y1 = getRobDeckYAtX(x1);
      const isWestAbut = x1 <= 48.65;
      const isEastAbut = sx >= 84.35;
      const deckBot0 = isWestAbut || isEastAbut ? 0.20 : y0 - 0.36;
      const deckBot1 = isWestAbut || isEastAbut ? 0.20 : y1 - 0.36;
      robDeckParts.push({
        geo: buildContouredBoxSegment(sx, ROB_Z, x1, ROB_Z, robW, robW, y0 - 0.01, y1 - 0.01, deckBot0, deckBot1),
        pos: [0, 0, 0],
      });
      robAspParts.push({
        geo: buildContouredBoxSegment(sx, ROB_Z, x1, ROB_Z, robAspW, robAspW, y0 + 0.012, y1 + 0.012, y0 - 0.02, y1 - 0.02),
        pos: [0, 0, 0],
      });
      const paraBot0 = isWestAbut || isEastAbut ? Math.min(0.36, y0 - 0.04) : y0 - 0.04;
      const paraBot1 = isWestAbut || isEastAbut ? Math.min(0.36, y1 - 0.04) : y1 - 0.04;
      [-robW * 0.5 + 0.14, robW * 0.5 - 0.14].forEach((dz) => {
        robParaParts.push({
          geo: buildContouredBoxSegment(sx, ROB_Z + dz, x1, ROB_Z + dz, 0.24, 0.24, y0 + 0.38, y1 + 0.38, paraBot0, paraBot1),
          pos: [0, 0, 0],
        });
      });
    }

    // East Approach Apron (X=91.5..94.0): flares seamlessly into eastRoadArc (width 5.6, curbs at +-2.94, top 0.625)
    for (let step = 0; step < 4; step++) {
      const xa = 91.5 + (step / 4) * 2.5;
      const xb = 91.5 + ((step + 1) / 4) * 2.5;
      const t0 = step / 4;
      const t1 = (step + 1) / 4;
      const s0 = t0 * t0 * (3 - 2 * t0);
      const s1 = t1 * t1 * (3 - 2 * t1);
      const wDeck0 = THREE.MathUtils.lerp(robW, 6.14, s0);
      const wDeck1 = THREE.MathUtils.lerp(robW, 6.14, s1);
      const wAsp0 = THREE.MathUtils.lerp(robAspW, 5.6, s0);
      const wAsp1 = THREE.MathUtils.lerp(robAspW, 5.6, s1);
      const yDeck0 = THREE.MathUtils.lerp(ROAD_SURFACE_Y - 0.01, ROAD_SURFACE_Y - 0.016, s0);
      const yDeck1 = THREE.MathUtils.lerp(ROAD_SURFACE_Y - 0.01, ROAD_SURFACE_Y - 0.016, s1);
      const yAsp0 = getRobSurfaceYAtX(xa) + 0.001;
      const yAsp1 = getRobSurfaceYAtX(xb) + 0.001;
      robDeckParts.push({
        geo: buildContouredBoxSegment(xa, ROB_Z, xb, ROB_Z, wDeck0, wDeck1, yDeck0, yDeck1, 0.20, 0.20),
        pos: [0, 0, 0],
      });
      robAspParts.push({
        geo: buildContouredBoxSegment(xa, ROB_Z, xb, ROB_Z, wAsp0, wAsp1, yAsp0, yAsp1, yAsp0 - 0.025, yAsp1 - 0.025),
        pos: [0, 0, 0],
      });
      [-1, 1].forEach((side) => {
        const z0 = ROB_Z + side * THREE.MathUtils.lerp(2.16, 2.94, s0);
        const z1 = ROB_Z + side * THREE.MathUtils.lerp(2.16, 2.94, s1);
        const pTop0 = THREE.MathUtils.lerp(ROAD_SURFACE_Y + 0.38, 0.625, s0);
        const pTop1 = THREE.MathUtils.lerp(ROAD_SURFACE_Y + 0.38, 0.625, s1);
        robParaParts.push({
          geo: buildContouredBoxSegment(xa, z0, xb, z1, 0.24, 0.26, pTop0, pTop1, 0.36, 0.45),
          pos: [0, 0, 0],
        });
      });
    }
    // Concrete piers completely clear of railTx (X~65) and all 5 railway tracks (X~67.9..74.3)
    [48.5, 55.5, 59.0, 77.5, 84.5].forEach((px) => {
      const topY = getRobDeckYAtX(px) - 0.36;
      const colH = Math.max(0.6, topY - 0.20);
      const colGeo = new THREE.BoxGeometry(0.58, colH, 0.58);
      const capGeo = new THREE.BoxGeometry(0.86, 0.36, robW - 0.14);
      robPierParts.push(
        { geo: colGeo, pos: [px, 0.20 + colH * 0.5, ROB_Z - 1.48] },
        { geo: colGeo, pos: [px, 0.20 + colH * 0.5, ROB_Z + 1.48] },
        { geo: capGeo, pos: [px, topY, ROB_Z] }
      );
      colGeo.dispose();
      capGeo.dispose();
    });
    // Dashed white centerline across ROB & transition aprons
    const robDashM = buildDashedStripeGeo([[59.2, ROB_Z], [77.3, ROB_Z]], 0.14, ROB_DECK_Y + 0.02, 0.9, 0.8);
    if (robDashM) robMarkParts.push({ geo: robDashM, pos: [0, 0, 0] });
    for (let rx = 41.6; rx < 58.2; rx += 1.8) {
      const yA = getRobSurfaceYAtX(rx) + 0.008;
      const yB = getRobSurfaceYAtX(rx + 0.95) + 0.008;
      robMarkParts.push({
        geo: buildContouredBoxSegment(rx, ROB_Z, rx + 0.95, ROB_Z, 0.13, 0.13, yA, yB, yA - 0.012, yB - 0.012),
        pos: [0, 0, 0],
      });
    }
    for (let rx = 78.0; rx <= 92.6; rx += 1.8) {
      const yA = getRobSurfaceYAtX(rx) + 0.008;
      const yB = getRobSurfaceYAtX(rx + 0.95) + 0.008;
      robMarkParts.push({
        geo: buildContouredBoxSegment(rx, ROB_Z, rx + 0.95, ROB_Z, 0.13, 0.13, yA, yB, yA - 0.012, yB - 0.012),
        pos: [0, 0, 0],
      });
    }

    const robDeckGeo = buildMergedGeometry(robDeckParts);
    robDeckParts.forEach((p) => p.geo.dispose());
    const robAsphaltGeo = buildMergedGeometry(robAspParts);
    robAspParts.forEach((p) => p.geo.dispose());
    const robParapetsGeo = buildMergedGeometry(robParaParts);
    robParaParts.forEach((p) => p.geo.dispose());
    // World-space UV mapping along X on ROB parapets (matches uniform 1.6m Indian curb stripe scale!)
    {
      const rPos = robParapetsGeo.attributes.position as THREE.BufferAttribute;
      const rUv = robParapetsGeo.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < rPos.count; i++) {
        rUv.setY(i, rPos.getX(i) * 0.25);
      }
      rUv.needsUpdate = true;
    }
    const robPiersGeo = buildMergedGeometry(robPierParts);
    const robMarkingsGeo = buildMergedGeometry(robMarkParts);
    robMarkParts.forEach((p) => p.geo.dispose());

    return {
      feederRoadsGeo: roads,
      robDeckGeo,
      robAsphaltGeo,
      robParapetsGeo,
      robPiersGeo,
      robMarkingsGeo,
    };
  }, []);

  // Palms lining Admin Building landscaped lawn, forecourt tree-pits & southern approach
  const palmPositions = useMemo<[number, number, number][]>(
    () => [
      [42.2, 0.56, 76.2],
      [43.4, 0.56, 82.8],
      [48.2, 0.56, 72.8],
      [55.6, 0.56, 71.2],
      [62.2, 0.56, 75.5],
      [63.5, 0.56, 84.5],
      [30, 0.48, 74],
      [30, 0.48, 82],
      [30, 0.48, 90],
      [36, 0.48, 74],
      [36, 0.48, 82],
      [22, 0.48, 102.5],
      [14, 0.48, 104.5],
      [6, 0.48, 103.5],
    ],
    []
  );

  // Township apartments & houses (SEZ Zone 5 completely moved into Step2Zone5Sez)
  const { townApts, townHouses } = useMemo(() => {

    // Shared road-clearance validator so zero Township buildings ever encroach on NH-4B, SH-54, or Township streets
    const isClearOfAllRoads = (bx: number, bz: number, padX: number, padZ: number): boolean => {
      const margin = Math.hypot(padX, padZ) + 1.2;
      for (const e of ROAD_EDGES) {
        const na = ROAD_NODES[e.from];
        const nb = ROAD_NODES[e.to];
        if (!na || !nb) continue;
        const vx = nb.x - na.x;
        const vz = nb.z - na.z;
        const lenSq = vx * vx + vz * vz;
        const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((bx - na.x) * vx + (bz - na.z) * vz) / lenSq)) : 0;
        const d = Math.hypot(bx - (na.x + vx * t), bz - (na.z + vz * t));
        if (d < e.width * 0.5 + margin) return false;
      }
      return true;
    };

    const townApts: { pos: [number, number, number]; scale: [number, number, number]; rotY: number; color: string }[] = [];
    // Multi-Story JNPA Township Apartments strictly south-west of NH-4B & outside Township street easements
    const aptColors = ['#f3efe6', '#e7dfd3', '#d8e2e8', '#ebe2d5'];
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 6; c++) {
        const ax = 63 + c * 9.8;
        const az = r === 0 ? 174.0 : 216.0;
        if (!isClearOfAllRoads(ax, az, 3.6, 2.8)) continue;
        townApts.push({
          pos: [ax, 0.54, az],
          scale: [6.8, 3.3 + ((r + c) % 2) * 1.15, 5.0],
          rotY: 0,
          color: aptColors[(r + c) % aptColors.length],
        });
      }
    }
    // Jasai / Panvel / Uran Road-Connected Flat Clusters (strict 16m corridor exclusion + flat terrain check < 2.2m)
    const candidateSeeds: [number, number][] = [];
    for (let i = 0; i < 48; i++) {
      const gx = i < 24 ? 175 + (i % 6) * 18 : 235 + (i % 6) * 18;
      const gz = i < 24 ? 170 + Math.floor(i / 6) * 18 : -46 + Math.floor((i - 24) / 6) * 20;
      candidateSeeds.push([gx, gz]);
    }
    candidateSeeds.forEach(([x, z], idx) => {
      if (getMinCorridorDistXZ(x, z) < 16) return;
      if (sampleMainlandHillHeight(x, z) > 2.2) return;
      if (!isClearOfAllRoads(x, z, 4.5, 4.0)) return;
      townApts.push({
        pos: [x, 0.45, z],
        scale: [7.2 + (idx % 3) * 2.0, 2.2 + (idx % 4) * 0.8, 6.2 + (idx % 2) * 2.0],
        rotY: (idx % 4) * 0.12,
        color: idx % 2 === 0 ? '#dbd6cd' : '#ced4da',
      });
    });

    // Pitched-roof Township Quarters & Villas neatly bounded inside [62..102] x [186..202] (clear of z=182 & z=208 roads)
    const townHouses: { pos: [number, number, number]; roofCol: string }[] = [];
    const roofColors = ['#b4533a', '#475569', '#8c3f2e', '#3f6212'];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 6; c++) {
        if (r === 1 && c >= 2 && c <= 3) continue; // Space for Township School/Hospital campus
        const hx = 63 + c * 8.4;
        const hz = 187.5 + r * 7.2;
        if (!isClearOfAllRoads(hx, hz, 2.0, 1.8)) continue;
        townHouses.push({
          pos: [hx, 0.54, hz],
          roofCol: roofColors[(r + c) % roofColors.length],
        });
      }
    }

    return {
      townApts,
      townHouses,
    };
  }, []);

  const parkedCarBodyRef = useRef<THREE.InstancedMesh>(null);
  const parkedCarGlassRef = useRef<THREE.InstancedMesh>(null);
  const parkedCarWheelRef = useRef<THREE.InstancedMesh>(null);
  const parkedCarRimRef = useRef<THREE.InstancedMesh>(null);
  const movingCarBodyRef = useRef<THREE.InstancedMesh>(null);
  const movingCarGlassRef = useRef<THREE.InstancedMesh>(null);
  const movingCarWheelRef = useRef<THREE.InstancedMesh>(null);
  const movingCarRimRef = useRef<THREE.InstancedMesh>(null);
  const tollBoomRefs = useRef<(THREE.Group | null)[]>([]);
  const tollBoomAnglesRef = useRef<number[]>([0, 0, 0, 0]);
  const palmTrunkRef = useRef<THREE.InstancedMesh>(null);
  const palmFrondRef = useRef<THREE.InstancedMesh>(null);
  const townBlockRef = useRef<THREE.InstancedMesh>(null);
  const townHouseWallRef = useRef<THREE.InstancedMesh>(null);
  const townHouseRoofRef = useRef<THREE.InstancedMesh>(null);
  const townHouseGlassRef = useRef<THREE.InstancedMesh>(null);

  // Galvanized Lattice-Truss Highway Gantry uprights anchored outside outer curbs (Z = 62.5)
  const gantryMetaGeo = useMemo(() => {
    const leg = new THREE.BoxGeometry(0.11, 4.75, 0.11);
    const trussChord = new THREE.BoxGeometry(9.8, 0.12, 0.12);
    const trussBrace = new THREE.BoxGeometry(0.08, 0.72, 0.08);
    const parts: GeometryPart[] = [
      { geo: leg, pos: [-4.85, 2.38, -0.18] },
      { geo: leg, pos: [-4.85, 2.38, 0.18] },
      { geo: leg, pos: [4.85, 2.38, -0.18] },
      { geo: leg, pos: [4.85, 2.38, 0.18] },
      { geo: trussChord, pos: [0, 4.65, 0] },
      { geo: trussChord, pos: [0, 3.35, 0] },
    ];
    for (let x = -4.2; x <= 4.2; x += 1.4) {
      parts.push({ geo: trussBrace, pos: [x, 4.0, 0] });
    }
    const merged = buildMergedGeometry(parts);
    leg.dispose();
    trussChord.dispose();
    trussBrace.dispose();
    return merged;
  }, []);

  // Detailed Architectural JNPA Entry Toll Gateway Geometry (5 concrete booth islands, twin columns, glazed booths & steel truss canopy)
  const {
    tollIslandsGeo,
    tollBollardGeo,
    tollSteelGeo,
    tollCanopyTrimGeo,
    tollGlassGeo,
    tollConsoleGeo,
  } = useMemo(() => {
    const islandXs = [-5.55, -3.0, 0.0, 3.0, 5.55];
    const boothXs = [-3.0, 0.0, 3.0];

    const iParts: GeometryPart[] = [];
    const bParts: GeometryPart[] = [];
    const sParts: GeometryPart[] = [];
    const cParts: GeometryPart[] = [];
    const gParts: GeometryPart[] = [];
    const conParts: GeometryPart[] = [];

    const plinthOuter = new THREE.BoxGeometry(0.46, 0.24, 3.6);
    const plinthInner = new THREE.BoxGeometry(0.42, 0.24, 3.6);
    const plinthCenter = new THREE.BoxGeometry(0.74, 0.24, 3.8);
    const bullnose = new THREE.CylinderGeometry(0.22, 0.24, 0.56, 12);
    const col = new THREE.BoxGeometry(0.14, 2.95, 0.14);
    const baseCol = new THREE.BoxGeometry(0.32, 0.34, 0.32);

    islandXs.forEach((ix) => {
      const geo = Math.abs(ix) < 0.1 ? plinthCenter : Math.abs(ix) > 4.0 ? plinthOuter : plinthInner;
      iParts.push({ geo, pos: [ix, 0.12, 0] });
      bParts.push(
        { geo: bullnose, pos: [ix, 0.28, -1.78] },
        { geo: bullnose, pos: [ix, 0.28, 1.78] }
      );
      sParts.push(
        { geo: baseCol, pos: [ix, 0.24, -1.1] },
        { geo: baseCol, pos: [ix, 0.24, 1.1] },
        { geo: col, pos: [ix, 1.65, -1.1] },
        { geo: col, pos: [ix, 1.65, 1.1] }
      );
    });

    // Glazed FASTag Toll Booth Cabins on 3 inner islands
    const bBase = new THREE.BoxGeometry(0.44, 0.85, 1.85);
    const bCap = new THREE.BoxGeometry(0.54, 0.14, 2.05);
    const bAc = new THREE.BoxGeometry(0.22, 0.24, 0.38);
    const bGlass = new THREE.BoxGeometry(0.46, 0.88, 1.72);
    const bConsole = new THREE.BoxGeometry(0.24, 0.26, 0.95);
    boothXs.forEach((bx) => {
      iParts.push({ geo: bBase, pos: [bx, 0.66, 0] });
      sParts.push({ geo: bCap, pos: [bx, 2.02, 0] }, { geo: bAc, pos: [bx, 2.18, -0.55] });
      gParts.push({ geo: bGlass, pos: [bx, 1.52, 0] });
      conParts.push({ geo: bConsole, pos: [bx, 1.24, 0] });
    });

    // Sleek Cantilevered Blue-and-White Steel Truss Canopy + Overhead RFID Reader Pods
    const canopyDeck = new THREE.BoxGeometry(12.2, 0.28, 3.0);
    const fasciaBand = new THREE.BoxGeometry(12.3, 0.56, 3.12);
    const rfidPod = new THREE.BoxGeometry(0.48, 0.16, 0.42);
    const cctvDome = new THREE.SphereGeometry(0.11, 10, 8);
    sParts.push({ geo: canopyDeck, pos: [0, 3.04, 0] });
    cParts.push({ geo: fasciaBand, pos: [0, 3.44, 0] });
    [-4.28, -1.5, 1.5, 4.28].forEach((lx) => {
      sParts.push(
        { geo: rfidPod, pos: [lx, 2.86, 0.65] },
        { geo: cctvDome, pos: [lx + 0.45, 2.85, -0.85] }
      );
    });

    plinthOuter.dispose();
    plinthInner.dispose();
    plinthCenter.dispose();
    bullnose.dispose();
    col.dispose();
    baseCol.dispose();
    bBase.dispose();
    bCap.dispose();
    bAc.dispose();
    bGlass.dispose();
    bConsole.dispose();
    canopyDeck.dispose();
    fasciaBand.dispose();
    rfidPod.dispose();
    cctvDome.dispose();

    const mIslands = buildMergedGeometry(iParts);
    const mBollard = buildMergedGeometry(bParts);
    const mSteel = buildMergedGeometry(sParts);
    const mTrim = buildMergedGeometry(cParts);
    const mGlass = buildMergedGeometry(gParts);
    const mConsole = buildMergedGeometry(conParts);
    [iParts, bParts, sParts, cParts, gParts, conParts].forEach((arr) =>
      arr.forEach((p) => p.geo.dispose())
    );
    return {
      tollIslandsGeo: mIslands,
      tollBollardGeo: mBollard,
      tollSteelGeo: mSteel,
      tollCanopyTrimGeo: mTrim,
      tollGlassGeo: mGlass,
      tollConsoleGeo: mConsole,
    };
  }, []);

  // Batched static geometries for Gantry pedestals, Scanner Arch, Admin HQ, Parking Lot & Township/Zone-3 buildings (~75 meshes -> 14 draw calls)
  const batchedInfra = useMemo(() => {
    // 1. Gantry pedestals
    const gBase = new THREE.BoxGeometry(0.48, 0.5, 0.62);
    const gantryCurbsGeo = buildMergedGeometry([
      { geo: gBase, pos: [-4.85, 0.25, 0] },
      { geo: gBase, pos: [4.85, 0.25, 0] },
    ]);
    gBase.dispose();

    // 2. Drive-Through Scanner Arch
    const scCurbBox = new THREE.BoxGeometry(0.52, 0.50, 1.55);
    const scPostBox = new THREE.BoxGeometry(0.36, 2.8, 1.35);
    const scTopBox = new THREE.BoxGeometry(6.1, 0.46, 1.45);
    const scannerCurbsGeo = buildMergedGeometry([
      { geo: scCurbBox, pos: [-2.85, 0.25, 0] },
      { geo: scCurbBox, pos: [2.85, 0.25, 0] },
    ]);
    const scannerBlueGeo = buildMergedGeometry([
      { geo: scPostBox, pos: [-2.85, 1.65, 0] },
      { geo: scPostBox, pos: [2.85, 1.65, 0] },
    ]);
    const scannerYellowGeo = buildMergedGeometry([{ geo: scTopBox, pos: [0, 3.15, 0] }]);
    scCurbBox.dispose();
    scPostBox.dispose();
    scTopBox.dispose();

    // 3. Toll pedestal + boom arm shared geos
    const tollPedGeo = new THREE.BoxGeometry(0.26, 0.68, 0.28);
    const boomRed = new THREE.BoxGeometry(1.96, 0.06, 0.05);
    const boomWhite = new THREE.BoxGeometry(0.24, 0.064, 0.054);
    const boomCombinedRed = buildMergedGeometry([{ geo: boomRed, pos: [-0.98, 0, 0] }]);
    const boomCombinedWhite = buildMergedGeometry([
      { geo: boomWhite, pos: [-0.45, 0, 0] },
      { geo: boomWhite, pos: [-1.0, 0, 0] },
      { geo: boomWhite, pos: [-1.55, 0, 0] },
    ]);
    boomRed.dispose();
    boomWhite.dispose();

    // 4. Admin HQ + Parking Lot (local coordinates relative to [52, 0.48, 82], rotY = -0.22)
    const hqWhiteParts: GeometryPart[] = [];
    const hqBlueParts: GeometryPart[] = [];
    const hqGlassParts: GeometryPart[] = [];
    const hqMetalParts: GeometryPart[] = [];
    const hqFlagParts: GeometryPart[] = [];

    const mainWing = new THREE.BoxGeometry(13.6, 3.3, 5.2);
    const sideWing = new THREE.BoxGeometry(3.6, 2.3, 4.4);
    const hvacA = new THREE.BoxGeometry(4.2, 0.55, 1.8);
    const hvacB = new THREE.BoxGeometry(2.2, 0.42, 1.4);
    const cornice = new THREE.BoxGeometry(14.0, 0.18, 5.6);
    const portico = new THREE.BoxGeometry(5.4, 0.14, 1.9);
    const wingGlass = new THREE.BoxGeometry(3.66, 0.36, 4.46);
    const mainGlass = new THREE.BoxGeometry(13.68, 0.42, 5.26);
    const portCol = new THREE.CylinderGeometry(0.09, 0.09, 0.84, 8);
    const pole = new THREE.CylinderGeometry(0.04, 0.06, 3.6, 8);
    const flagPl = new THREE.BoxGeometry(0.72, 0.42, 0.04);

    hqWhiteParts.push(
      { geo: mainWing, pos: [0.4, 1.85, -0.4] },
      { geo: hvacB, pos: [3.2, 3.78, -0.5] }
    );
    hqBlueParts.push(
      { geo: cornice, pos: [0.4, 3.55, -0.4] },
      { geo: portico, pos: [0.4, 0.85, 2.85] }
    );
    [-7.2, 8.0].forEach((wx) => {
      hqWhiteParts.push({ geo: sideWing, pos: [wx, 1.35, -0.2] });
      [0.4, 1.15, 1.9].forEach((wy) => {
        hqGlassParts.push({ geo: wingGlass, pos: [wx, 1.35 + wy - 1.15, -0.2] });
      });
    });
    [0.9, 1.75, 2.6].forEach((wy) => {
      hqGlassParts.push({ geo: mainGlass, pos: [0.4, wy, -0.4] });
    });
    hqMetalParts.push(
      { geo: hvacA, pos: [-1.5, 3.85, -0.5] },
      { geo: portCol, pos: [-1.9, 0.42, 3.65] },
      { geo: portCol, pos: [2.7, 0.42, 3.65] }
    );
    [-1.4, 0.4, 2.2].forEach((fx, fi) => {
      hqMetalParts.push({ geo: pole, pos: [fx, 2.0, 4.4] });
      if (fi === 1) {
        hqFlagParts.push({ geo: flagPl, pos: [fx + 0.38, 3.48, 4.4] });
      } else {
        hqBlueParts.push({ geo: flagPl, pos: [fx + 0.38, 3.48, 4.4] });
      }
    });

    const hedge = new THREE.BoxGeometry(2.4, 0.36, 0.65);
    const lawn = new THREE.PlaneGeometry(18.8, 2.8);
    const curbH = new THREE.BoxGeometry(18.4, 0.09, 0.22);
    const curbV = new THREE.BoxGeometry(0.22, 0.09, 9.2);
    const adaBay = new THREE.PlaneGeometry(1.6, 2.1);
    const stallLine = new THREE.PlaneGeometry(0.10, 2.3);
    const wheelStop = new THREE.BoxGeometry(1.25, 0.06, 0.12);
    const yellowAisle = new THREE.PlaneGeometry(15.5, 0.14);

    const lotGreenGeo = buildMergedGeometry([
      { geo: lawn, pos: [0.4, 0.05, 5.6], rot: [-Math.PI / 2, 0, 0] },
      ...[-8.4, -3.8, 4.6, 9.2].map((hx) => ({ geo: hedge, pos: [hx, 0.26, 5.6] as [number, number, number] })),
    ]);
    const lotCurbGeo = buildMergedGeometry([
      { geo: curbH, pos: [0.4, 0.11, 6.82] },
      { geo: curbH, pos: [0.4, 0.11, 15.98] },
      { geo: curbV, pos: [9.52, 0.11, 11.4] },
    ]);
    const lotAdaGeo = buildMergedGeometry(
      [-6.0, -4.0].map((bx) => ({
        geo: adaBay,
        pos: [bx, 0.086, 8.8] as [number, number, number],
        rot: [-Math.PI / 2, 0, 0] as [number, number, number],
      }))
    );
    const lotWhiteParts: GeometryPart[] = [];
    const lotWheelParts: GeometryPart[] = [];
    [-7.0, -5.0, -3.0, -1.0, 1.0, 3.0, 5.0, 7.0].forEach((sx) => {
      lotWhiteParts.push(
        { geo: stallLine, pos: [sx, 0.088, 8.8], rot: [-Math.PI / 2, 0, 0] },
        { geo: stallLine, pos: [sx, 0.088, 13.6], rot: [-Math.PI / 2, 0, 0] }
      );
      if (sx < 7.0) {
        lotWheelParts.push(
          { geo: wheelStop, pos: [sx + 1.0, 0.10, 7.55] },
          { geo: wheelStop, pos: [sx + 1.0, 0.10, 14.85] }
        );
      }
    });
    const lotWhiteGeo = buildMergedGeometry(lotWhiteParts);
    const lotWheelGeo = buildMergedGeometry(lotWheelParts);
    const lotYellowGeo = buildMergedGeometry([
      { geo: yellowAisle, pos: [0.4, 0.088, 11.2], rot: [-Math.PI / 2, 0, 0] },
    ]);

    const hqWhiteGeo = buildMergedGeometry(hqWhiteParts);
    const hqBlueGeo = buildMergedGeometry(hqBlueParts);
    const hqGlassGeo = buildMergedGeometry(hqGlassParts);
    const hqMetalGeo = buildMergedGeometry(hqMetalParts);
    const hqOrangeFlagGeo = buildMergedGeometry(hqFlagParts);

    [
      mainWing, sideWing, hvacA, hvacB, cornice, portico, wingGlass, mainGlass,
      portCol, pole, flagPl, hedge, lawn, curbH, curbV, adaBay, stallLine, wheelStop, yellowAisle,
    ].forEach((g) => g.dispose());

    // 5. Batched SEZ & Township civic buildings (Zone 3 facilities moved cleanly into Step2TankFarm)
    const bWhite: GeometryPart[] = [];
    const bBlue: GeometryPart[] = [];
    const bRed: GeometryPart[] = [];
    const bGlass: GeometryPart[] = [];

    const schWall = new THREE.BoxGeometry(7.2, 2.4, 5.2);
    const schRoof = new THREE.BoxGeometry(7.6, 0.18, 5.6);
    const schGlass = new THREE.BoxGeometry(7.26, 0.56, 5.26);
    const hospWall = new THREE.BoxGeometry(7.6, 2.7, 5.4);
    const hospGlass = new THREE.BoxGeometry(7.66, 0.52, 5.46);
    const hospCrossA = new THREE.BoxGeometry(2.2, 0.14, 0.7);
    const hospCrossB = new THREE.BoxGeometry(0.7, 0.14, 2.2);

    bWhite.push(
      { geo: schWall, pos: [77, 1.74, 194.5] },
      { geo: hospWall, pos: [87.5, 1.89, 194.5] }
    );
    bGlass.push(
      { geo: schGlass, pos: [77, 2.02, 194.5] },
      { geo: hospGlass, pos: [87.5, 1.56, 194.5] },
      { geo: hospGlass, pos: [87.5, 2.42, 194.5] }
    );
    bBlue.push({ geo: schRoof, pos: [77, 3.02, 194.5] });
    bRed.push(
      { geo: hospCrossA, pos: [87.5, 3.32, 194.5] },
      { geo: hospCrossB, pos: [87.5, 3.32, 194.5] }
    );
    const zoneWhiteGeo = buildMergedGeometry(bWhite);
    const zoneBlueGeo = buildMergedGeometry(bBlue);
    const zoneRedGeo = buildMergedGeometry(bRed);
    const zoneGlassGeo = buildMergedGeometry(bGlass);
    const pondA = new THREE.CircleGeometry(6.4, 20);
    const pondB = new THREE.CircleGeometry(5.4, 20);
    const ecoPondsGeo = buildMergedGeometry([
      { geo: pondA, pos: [232, 0.50, -46], rot: [-Math.PI / 2, 0, 0] },
      { geo: pondB, pos: [232, 0.50, -26], rot: [-Math.PI / 2, 0, 0] },
    ]);
    [
      schWall, schRoof, schGlass, hospWall, hospGlass, hospCrossA, hospCrossB, pondA, pondB,
    ].forEach((g) => g.dispose());

    return {
      gantryCurbsGeo,
      scannerCurbsGeo,
      scannerBlueGeo,
      scannerYellowGeo,
      tollPedGeo,
      boomCombinedRed,
      boomCombinedWhite,
      hqWhiteGeo,
      hqBlueGeo,
      hqGlassGeo,
      hqMetalGeo,
      hqOrangeFlagGeo,
      lotGreenGeo,
      lotCurbGeo,
      lotAdaGeo,
      lotWhiteGeo,
      lotWheelGeo,
      lotYellowGeo,
      zoneWhiteGeo,
      zoneBlueGeo,
      zoneRedGeo,
      zoneGlassGeo,
      ecoPondsGeo,
    };
  }, []);

  // Passenger Cars & SUVs (Sculpted Multi-Part Mesh: Hood/Trunk Body + Bumpers + Tinted Wrap Glass + 4 Rubber Tires + Alloy Rims)
  const { parkedCars, carBodyGeo, carGlassGeo, carWheelsGeo, carRimsGeo, movingCarPaths } = useMemo(() => {
    const palette = ['#e2e8f0', '#cbd5e1', '#1e293b', '#334155', '#1d4ed8', '#991b1b', '#0f766e'];
    const cars: { pos: [number, number, number]; rotY: number; suv: boolean; color: string }[] = [
      // Paved JNPA Admin Forecourt Parking Stalls (aligned cleanly inside unified #3b3f45 parking lot)
      ...[0, 1, 2, 3, 4, 5, 6].map((idx) => {
        const lx = -6.0 + idx * 2.0;
        const lz = 8.8;
        const c = Math.cos(-0.22);
        const s = Math.sin(-0.22);
        return {
          pos: [52 + lx * c + lz * s, 0.56, 82 - lx * s + lz * c] as [number, number, number],
          rotY: -0.22,
          suv: idx % 2 === 1,
          color: palette[idx % palette.length],
        };
      }),
      ...[0, 1, 2, 3, 4, 5, 6].map((idx) => {
        const lx = -6.0 + idx * 2.0;
        const lz = 13.6;
        const c = Math.cos(-0.22);
        const s = Math.sin(-0.22);
        return {
          pos: [52 + lx * c + lz * s, 0.56, 82 - lx * s + lz * c] as [number, number, number],
          rotY: -0.22 + Math.PI,
          suv: idx % 3 === 0,
          color: palette[(idx + 2) % palette.length],
        };
      }),
      // Relocated Customs & PESO Office front paved parking bays (strictly on paved Z=-8.5 apron north of [105,-4.5])
      { pos: [102.6, 0.56, -8.5], rotY: 0, suv: true, color: palette[0] },
      { pos: [105.0, 0.56, -8.5], rotY: 0, suv: false, color: palette[2] },
      { pos: [107.4, 0.56, -8.5], rotY: 0, suv: false, color: palette[6] },
      // Township parking bays neatly along 182 & 208 streets
      ...[66, 74, 82, 92].map((tx, idx) => ({
        pos: [tx, 0.55, 179.4] as [number, number, number],
        rotY: Math.PI / 2,
        suv: idx % 2 === 0,
        color: palette[(idx + 2) % palette.length],
      })),
      ...[68, 78, 92, 100].map((tx, idx) => ({
        pos: [tx, 0.55, 205.2] as [number, number, number],
        rotY: Math.PI / 2,
        suv: idx % 3 === 0,
        color: palette[(idx + 4) % palette.length],
      })),
    ];

    const lowerBody = new THREE.BoxGeometry(0.48, 0.16, 1.08);
    const hoodSlope = new THREE.BoxGeometry(0.45, 0.08, 0.34);
    const cabinRoof = new THREE.BoxGeometry(0.41, 0.08, 0.52);
    const bumper = new THREE.BoxGeometry(0.50, 0.06, 0.06);
    const mirror = new THREE.BoxGeometry(0.05, 0.04, 0.06);
    const body = buildMergedGeometry([
      { geo: lowerBody, pos: [0, 0.15, 0] },
      { geo: hoodSlope, pos: [0, 0.24, 0.31], rot: [0.16, 0, 0] },
      { geo: cabinRoof, pos: [0, 0.39, -0.05] },
      { geo: bumper, pos: [0, 0.10, 0.54] },
      { geo: bumper, pos: [0, 0.10, -0.54] },
      { geo: mirror, pos: [-0.26, 0.28, 0.14] },
      { geo: mirror, pos: [0.26, 0.28, 0.14] },
    ]);
    lowerBody.dispose();
    hoodSlope.dispose();
    cabinRoof.dispose();
    bumper.dispose();
    mirror.dispose();

    const glass = new THREE.BoxGeometry(0.40, 0.13, 0.54);
    glass.translate(0, 0.32, -0.05);

    const wheel = new THREE.CylinderGeometry(0.085, 0.085, 0.07, 12);
    const wheelsGeo = buildMergedGeometry([
      { geo: wheel, pos: [-0.23, 0.085, 0.32], rot: [0, 0, Math.PI / 2] },
      { geo: wheel, pos: [0.23, 0.085, 0.32], rot: [0, 0, Math.PI / 2] },
      { geo: wheel, pos: [-0.23, 0.085, -0.32], rot: [0, 0, Math.PI / 2] },
      { geo: wheel, pos: [0.23, 0.085, -0.32], rot: [0, 0, Math.PI / 2] },
    ]);
    wheel.dispose();

    const rim = new THREE.CylinderGeometry(0.052, 0.052, 0.076, 10);
    const rimsGeo = buildMergedGeometry([
      { geo: rim, pos: [-0.23, 0.085, 0.32], rot: [0, 0, Math.PI / 2] },
      { geo: rim, pos: [0.23, 0.085, 0.32], rot: [0, 0, Math.PI / 2] },
      { geo: rim, pos: [-0.23, 0.085, -0.32], rot: [0, 0, Math.PI / 2] },
      { geo: rim, pos: [0.23, 0.085, -0.32], rot: [0, 0, Math.PI / 2] },
    ]);
    rim.dispose();

    const curves = [
      // 1. NH-4B <-> Divided 4-Lane Arterial Highway piecewise-filleted lane corridor
      new PiecewiseFilletPath(
        [
          [165, ROAD_SURFACE_Y, 200.8],
          [73.2, ROAD_SURFACE_Y, 134.8],
          [46.2, ROAD_SURFACE_Y, 113.0],
          [34.8, ROAD_SURFACE_Y, 96.0],
          [34.8, ROAD_SURFACE_Y, 17.5],
          [39.8, ROAD_SURFACE_Y, 17.5],
          [39.8, ROAD_SURFACE_Y, 68.0],
          [30.4, ROAD_SURFACE_Y, 68.0],
          [30.4, ROAD_SURFACE_Y, 96.0],
          [44.0, ROAD_SURFACE_Y, 114.8],
          [70.8, ROAD_SURFACE_Y, 137.2],
          [163.5, ROAD_SURFACE_Y, 203.2],
        ],
        true,
        2.25,
        ROAD_SURFACE_Y
      ),
      // 2. SH-54 Foreground Entrance Road <-> T-Junction <-> Curved Township Streets
      new PiecewiseFilletPath(
        [
          [45.0, ROAD_SURFACE_Y, 114.0],
          [41.1, ROAD_SURFACE_Y, 168.0],
          [38.7, ROAD_SURFACE_Y, 182.0],
          [96.0, ROAD_SURFACE_Y, 182.0],
          [112.0, ROAD_SURFACE_Y, 193.0],
          [108.0, ROAD_SURFACE_Y, 208.0],
          [36.5, ROAD_SURFACE_Y, 208.0],
          [38.8, ROAD_SURFACE_Y, 168.0],
          [43.8, ROAD_SURFACE_Y, 114.0],
        ],
        true,
        2.2,
        ROAD_SURFACE_Y
      ),
      // 3. Elevated ROB (Z=66.5) <-> Zone 3 Outer Perimeter Road <-> SEZ Logistics Loop (right-hand lane offset + exact ROB span!)
      new PiecewiseFilletPath(
        [
          [40.4, ROAD_SURFACE_Y, 67.55],
          [43.0, ROAD_SURFACE_Y, 67.55],
          [59.0, ROB_DECK_Y + 0.02, 67.55],
          [77.5, ROB_DECK_Y + 0.02, 67.55],
          [91.5, ROAD_SURFACE_Y, 67.55],
          [100.3, ROAD_SURFACE_Y, 67.55],
          [96.8, ROAD_SURFACE_Y, 34.0],
          [94.8, ROAD_SURFACE_Y, 6.0],
          [94.8, ROAD_SURFACE_Y, -12.3],
          [164.0, ROAD_SURFACE_Y, -13.8],
          [213.1, ROAD_SURFACE_Y, -13.8],
          [213.1, ROAD_SURFACE_Y, -63.1],
          [164.0, ROAD_SURFACE_Y, -63.1],
          [164.0, ROAD_SURFACE_Y, -16.2],
          [92.3, ROAD_SURFACE_Y, -14.7],
          [92.3, ROAD_SURFACE_Y, 6.0],
          [94.2, ROAD_SURFACE_Y, 34.0],
          [97.9, ROAD_SURFACE_Y, 65.45],
          [91.5, ROAD_SURFACE_Y, 65.45],
          [77.5, ROB_DECK_Y + 0.02, 65.45],
          [59.0, ROB_DECK_Y + 0.02, 65.45],
          [43.0, ROAD_SURFACE_Y, 65.45],
          [39.8, ROAD_SURFACE_Y, 65.45],
          [39.8, ROAD_SURFACE_Y, 94.0],
          [34.8, ROAD_SURFACE_Y, 94.0],
          [34.8, ROAD_SURFACE_Y, 67.55],
        ],
        true,
        5.5,
        ROAD_SURFACE_Y
      ),
    ];

    return {
      parkedCars: cars,
      carBodyGeo: body,
      carGlassGeo: glass,
      carWheelsGeo: wheelsGeo,
      carRimsGeo: rimsGeo,
      movingCarPaths: [
        { curve: curves[0], offset: 0.05, speed: 0.0086, suv: true, color: '#f8fafc' }, // Port Security Patrol SUV
        { curve: curves[0], offset: 0.55, speed: 0.0086, suv: false, color: '#1d4ed8' },
        { curve: curves[1], offset: 0.18, speed: 0.0105, suv: false, color: '#991b1b' },
        { curve: curves[1], offset: 0.68, speed: 0.0105, suv: true, color: '#f8fafc' }, // Township Security SUV
        { curve: curves[2], offset: 0.12, speed: 0.0096, suv: true, color: '#0f766e' },
        { curve: curves[2], offset: 0.62, speed: 0.0096, suv: false, color: '#cbd5e1' },
      ],
    };
  }, []);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    if (parkedCarBodyRef.current && parkedCarGlassRef.current) {
      parkedCars.forEach((car, i) => {
        dummy.position.set(...car.pos);
        dummy.rotation.set(0, car.rotY, 0);
        dummy.scale.set(1, car.suv ? 1.24 : 1.0, car.suv ? 1.12 : 1.0);
        dummy.updateMatrix();
        parkedCarBodyRef.current!.setMatrixAt(i, dummy.matrix);
        parkedCarGlassRef.current!.setMatrixAt(i, dummy.matrix);
        parkedCarWheelRef.current?.setMatrixAt(i, dummy.matrix);
        parkedCarRimRef.current?.setMatrixAt(i, dummy.matrix);
        col.set(car.color);
        parkedCarBodyRef.current!.setColorAt(i, col);
      });
      parkedCarBodyRef.current.instanceMatrix.needsUpdate = true;
      if (parkedCarBodyRef.current.instanceColor) parkedCarBodyRef.current.instanceColor.needsUpdate = true;
      parkedCarBodyRef.current.matrixAutoUpdate = false;
      parkedCarGlassRef.current.instanceMatrix.needsUpdate = true;
      parkedCarGlassRef.current.matrixAutoUpdate = false;
      if (parkedCarWheelRef.current) {
        parkedCarWheelRef.current.instanceMatrix.needsUpdate = true;
        parkedCarWheelRef.current.matrixAutoUpdate = false;
      }
      if (parkedCarRimRef.current) {
        parkedCarRimRef.current.instanceMatrix.needsUpdate = true;
        parkedCarRimRef.current.matrixAutoUpdate = false;
      }
    }

    if (movingCarBodyRef.current) {
      movingCarPaths.forEach((mc, i) => {
        col.set(mc.color);
        movingCarBodyRef.current!.setColorAt(i, col);
      });
      if (movingCarBodyRef.current.instanceColor) movingCarBodyRef.current.instanceColor.needsUpdate = true;
    }

    if (palmTrunkRef.current && palmFrondRef.current) {
      palmPositions.forEach((p, i) => {
        dummy.position.set(p[0], p[1] + 1.25, p[2]);
        dummy.rotation.set(0, (i * 0.9) % (Math.PI * 2), 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        palmTrunkRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(p[0], p[1], p[2]);
        dummy.updateMatrix();
        palmFrondRef.current!.setMatrixAt(i, dummy.matrix);
      });
      palmTrunkRef.current.instanceMatrix.needsUpdate = true;
      palmTrunkRef.current.matrixAutoUpdate = false;
      palmFrondRef.current.instanceMatrix.needsUpdate = true;
      palmFrondRef.current.matrixAutoUpdate = false;
    }

    if (townBlockRef.current) {
      townApts.forEach((b, i) => {
        dummy.position.set(b.pos[0], b.pos[1] + b.scale[1] * 0.5, b.pos[2]);
        dummy.rotation.set(0, b.rotY, 0);
        dummy.scale.set(...b.scale);
        dummy.updateMatrix();
        townBlockRef.current!.setMatrixAt(i, dummy.matrix);
        col.set(b.color);
        townBlockRef.current!.setColorAt(i, col);
      });
      townBlockRef.current.instanceMatrix.needsUpdate = true;
      if (townBlockRef.current.instanceColor) townBlockRef.current.instanceColor.needsUpdate = true;
      townBlockRef.current.matrixAutoUpdate = false;
    }

    if (townHouseWallRef.current && townHouseRoofRef.current) {
      townHouses.forEach((h, i) => {
        dummy.position.set(h.pos[0], h.pos[1] + 0.65, h.pos[2]);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        townHouseWallRef.current!.setMatrixAt(i, dummy.matrix);

        if (townHouseGlassRef.current) {
          dummy.position.set(h.pos[0], h.pos[1] + 0.72, h.pos[2]);
          dummy.updateMatrix();
          townHouseGlassRef.current.setMatrixAt(i, dummy.matrix);
        }

        dummy.position.set(h.pos[0], h.pos[1] + 1.52, h.pos[2]);
        dummy.rotation.set(0, Math.PI / 4, 0);
        dummy.updateMatrix();
        townHouseRoofRef.current!.setMatrixAt(i, dummy.matrix);
        col.set(h.roofCol);
        townHouseRoofRef.current!.setColorAt(i, col);
      });
      townHouseWallRef.current.instanceMatrix.needsUpdate = true;
      townHouseWallRef.current.matrixAutoUpdate = false;
      if (townHouseGlassRef.current) {
        townHouseGlassRef.current.instanceMatrix.needsUpdate = true;
        townHouseGlassRef.current.matrixAutoUpdate = false;
      }
      townHouseRoofRef.current.instanceMatrix.needsUpdate = true;
      if (townHouseRoofRef.current.instanceColor) townHouseRoofRef.current.instanceColor.needsUpdate = true;
      townHouseRoofRef.current.matrixAutoUpdate = false;
    }
  }, [
    palmPositions,
    townApts,
    townHouses,
    parkedCars,
    movingCarPaths,
  ]);

  const carSimTimeRef = useRef(0);

  useFrame((_, rawDelta) => {
    const { simPaused, simSpeed } = usePortStore.getState();
    const dt = simPaused ? 0 : Math.min(rawDelta, 0.05) * simSpeed;
    carSimTimeRef.current += dt;
    const t = carSimTimeRef.current;

    // Moving cars + detect any car nearing Toll Gateway lanes
    const tollLaneOpen = [false, false, false, false];
    const tollLaneXs = [-4.28, -1.5, 1.5, 4.28];
    const tollCx = 38.8;
    const tollCz = 105.0;
    const tCy = Math.cos(0.6032);
    const tSy = Math.sin(0.6032);

    const checkTollVehicle = (wx: number, wz: number) => {
      const dx = wx - tollCx;
      const dz = wz - tollCz;
      // Rotate into Toll local coords (rotY = +0.6032 -> inverse rotY = -0.6032)
      const lx = dx * tCy - dz * tSy;
      const lz = dx * tSy + dz * tCy;
      if (Math.abs(lz) < 7.5 && Math.abs(lx) < 6.2) {
        for (let l = 0; l < 4; l++) {
          if (Math.abs(lx - tollLaneXs[l]) < 1.65) tollLaneOpen[l] = true;
        }
      }
    };

    if (movingCarBodyRef.current && movingCarGlassRef.current) {
      for (let i = 0; i < movingCarPaths.length; i++) {
        const mc = movingCarPaths[i];
        const u = (mc.offset + t * mc.speed) % 1;
        mc.curve.sampleAt(u, _carPos, _carTan);
        const deckY = getRoadOrBridgeDeckY(_carPos.x, _carPos.z);
        const eps = 0.65;
        const du = eps / Math.max(1, mc.curve.totalLength);
        mc.curve.sampleAt((u + du) % 1, _carAheadPos);
        mc.curve.sampleAt((u - du + 1) % 1, _carBehindPos);
        const aheadY = getRoadOrBridgeDeckY(_carAheadPos.x, _carAheadPos.z);
        const behindY = getRoadOrBridgeDeckY(_carBehindPos.x, _carBehindPos.z);
        const pitch = -Math.atan((aheadY - behindY) / (2 * eps));
        const wheelSeatY = Math.max(deckY, 0.5 * (aheadY + behindY));
        checkTollVehicle(_carPos.x, _carPos.z);
        _carDummy.position.set(_carPos.x, wheelSeatY + 0.003, _carPos.z);
        _carDummy.rotation.set(pitch, Math.atan2(_carTan.x, _carTan.z), 0, 'YXZ');
        _carDummy.scale.set(1, mc.suv ? 1.24 : 1.0, mc.suv ? 1.12 : 1.0);
        _carDummy.updateMatrix();
        movingCarBodyRef.current.setMatrixAt(i, _carDummy.matrix);
        movingCarGlassRef.current.setMatrixAt(i, _carDummy.matrix);
        movingCarWheelRef.current?.setMatrixAt(i, _carDummy.matrix);
        movingCarRimRef.current?.setMatrixAt(i, _carDummy.matrix);
      }
      movingCarBodyRef.current.instanceMatrix.needsUpdate = true;
      movingCarGlassRef.current.instanceMatrix.needsUpdate = true;
      if (movingCarWheelRef.current) movingCarWheelRef.current.instanceMatrix.needsUpdate = true;
      if (movingCarRimRef.current) movingCarRimRef.current.instanceMatrix.needsUpdate = true;
    }

    for (let k = 0; k < truckAgents.length; k++) {
      const tr = truckAgents[k];
      if (Math.abs(tr.z - tollCz) < 11) checkTollVehicle(tr.x, tr.z);
    }

    for (let l = 0; l < 4; l++) {
      const targetAng = tollLaneOpen[l] ? 1.25 : 0.0;
      tollBoomAnglesRef.current[l] = THREE.MathUtils.lerp(
        tollBoomAnglesRef.current[l],
        targetAng,
        Math.min(1, dt * 7.0)
      );
      const grp = tollBoomRefs.current[l];
      if (grp) grp.rotation.z = tollBoomAnglesRef.current[l];
    }
  });

  return (
    <group name="Step2-Roads-Admin-TankFarm">
      {/* Rail Transfer Connectors, East Logistics Network & ROB (Main Highways rendered by RoadGraphMesh) */}
      {feederRoadsGeo && (
        <mesh
          geometry={feederRoadsGeo}
          receiveShadow
          onClick={(e) => {
            e.stopPropagation();
            onSelectSection('SEC-D');
          }}
        >
          <meshStandardMaterial
            map={cleanTarmacPbr.map}
            bumpMap={cleanTarmacPbr.bumpMap}
            bumpScale={0.025}
            roughness={0.86}
            polygonOffset
            polygonOffsetFactor={-2}
            polygonOffsetUnits={-2}
          />
        </mesh>
      )}

      {/* Elevated Reinforced-Concrete Road Over Bridge (ROB) over ICD Railway (Z=66.5, zero track conflict) */}
      {robDeckGeo && (
        <mesh geometry={robDeckGeo} castShadow receiveShadow raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial map={concretePbr.map} color="#cbd5e1" roughness={0.78} />
        </mesh>
      )}
      {robAsphaltGeo && (
        <mesh geometry={robAsphaltGeo} receiveShadow raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial
            map={cleanTarmacPbr.map}
            bumpMap={cleanTarmacPbr.bumpMap}
            bumpScale={0.025}
            roughness={0.86}
            polygonOffset
            polygonOffsetFactor={-2}
            polygonOffsetUnits={-2}
          />
        </mesh>
      )}
      {robParapetsGeo && (
        <mesh geometry={robParapetsGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial map={longCurbTex} roughness={0.6} />
        </mesh>
      )}
      {robPiersGeo && (
        <mesh geometry={robPiersGeo} receiveShadow raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial map={concretePbr.map} color="#94a3b8" roughness={0.82} />
        </mesh>
      )}
      {robMarkingsGeo && (
        <mesh geometry={robMarkingsGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial
            color="#f8fafc"
            roughness={0.72}
            depthWrite={false}
            polygonOffset
            polygonOffsetFactor={-4}
            polygonOffsetUnits={-4}
          />
        </mesh>
      )}

      {/* Iconic Blue Lattice-Truss Highway Gantry Signboard (JNPA, double-sided, Night Mode lit) */}
      <group position={[ARTERIAL_CENTER_X, 0.45, 62.5]}>
        <mesh geometry={gantryMetaGeo} castShadow raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#cbd5e1" metalness={0.55} roughness={0.38} />
        </mesh>
        <mesh geometry={batchedInfra.gantryCurbsGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial map={worldCurbTex} roughness={0.65} />
        </mesh>
        <mesh position={[0, 4.0, 0.08]} raycast={NO_OP_RAYCAST}>
          <planeGeometry args={[7.8, 2.6]} />
          <meshStandardMaterial
            map={gantryTex}
            emissive="#ffffff"
            emissiveMap={gantryTex}
            emissiveIntensity={nightMode ? 0.48 : 0.04}
            roughness={0.35}
          />
        </mesh>
        <mesh position={[0, 4.0, -0.08]} rotation={[0, Math.PI, 0]} raycast={NO_OP_RAYCAST}>
          <planeGeometry args={[7.8, 2.6]} />
          <meshStandardMaterial
            map={gantryTex}
            emissive="#ffffff"
            emissiveMap={gantryTex}
            emissiveIntensity={nightMode ? 0.48 : 0.04}
            roughness={0.35}
          />
        </mesh>
      </group>

      {/* Architectural JNPA Main Entry Toll Gateway centered & perpendicular to (38.8, 105.0, yaw +0.6032) */}
      <group position={[38.8, ROAD_SURFACE_Y, 105.0]} rotation={[0, 0.6032, 0]}>
        <mesh geometry={tollIslandsGeo} receiveShadow raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#cbd5e1" roughness={0.78} />
        </mesh>
        <mesh geometry={tollBollardGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial map={worldCurbTex} roughness={0.58} />
        </mesh>
        <mesh geometry={tollSteelGeo} castShadow raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#e2e8f0" metalness={0.48} roughness={0.36} />
        </mesh>
        <mesh geometry={tollCanopyTrimGeo} castShadow raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#0F4C8C" roughness={0.42} />
        </mesh>
        <mesh geometry={tollGlassGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial
            color="#1e3a5f"
            emissive="#fde68a"
            emissiveIntensity={windowsLit ? 0.92 : 0}
            metalness={0.72}
            roughness={0.18}
          />
        </mesh>
        <mesh geometry={tollConsoleGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#38bdf8"
            emissiveIntensity={nightMode ? 1.8 : 0.25}
          />
        </mesh>

        {/* Illuminated JNPA Main Gate Fascia Banners (front & rear) */}
        <mesh position={[0, 3.44, 1.58]} raycast={NO_OP_RAYCAST}>
          <planeGeometry args={[11.6, 0.56]} />
          <meshStandardMaterial
            map={tollFasciaTex}
            emissive="#ffffff"
            emissiveMap={tollFasciaTex}
            emissiveIntensity={nightMode ? 0.72 : 0.08}
            roughness={0.32}
          />
        </mesh>
        <mesh position={[0, 3.44, -1.58]} rotation={[0, Math.PI, 0]} raycast={NO_OP_RAYCAST}>
          <planeGeometry args={[11.6, 0.56]} />
          <meshStandardMaterial
            map={tollFasciaTex}
            emissive="#ffffff"
            emissiveMap={tollFasciaTex}
            emissiveIntensity={nightMode ? 0.72 : 0.08}
            roughness={0.32}
          />
        </mesh>

        {/* 4 Overhead Lane Number & Status Signals (01..04) */}
        {[
          { lx: -4.28, tex: laneOpenTex01 },
          { lx: -1.5, tex: laneOpenTex02 },
          { lx: 1.5, tex: laneOpenTex03 },
          { lx: 4.28, tex: laneOpenTex04 },
        ].map((sig) => (
          <group key={sig.lx} position={[sig.lx, 2.74, 1.58]}>
            <mesh raycast={NO_OP_RAYCAST}>
              <planeGeometry args={[0.56, 0.56]} />
              <meshBasicMaterial map={sig.tex} toneMapped={false} />
            </mesh>
            <mesh position={[0, 0, -3.16]} rotation={[0, Math.PI, 0]} raycast={NO_OP_RAYCAST}>
              <planeGeometry args={[0.56, 0.56]} />
              <meshBasicMaterial map={sig.tex} toneMapped={false} />
            </mesh>
          </group>
        ))}

        {/* Motorized Orange Pedestals + Animated Striped Boom Barriers (batched stripes) */}
        {[
          { pedX: -3.22, lx: -4.28 },
          { pedX: -0.45, lx: -1.5 },
          { pedX: 2.78, lx: 1.5 },
          { pedX: 5.32, lx: 4.28 },
        ].map((bm, idx) => (
          <group key={bm.lx} position={[bm.pedX, 0.24, 1.1]}>
            <mesh position={[0, 0.34, 0]} geometry={batchedInfra.tollPedGeo} raycast={NO_OP_RAYCAST}>
              <meshStandardMaterial color="#ea580c" roughness={0.42} />
            </mesh>
            <group
              ref={(el) => {
                tollBoomRefs.current[idx] = el;
              }}
              position={[0, 0.58, 0]}
            >
              <mesh geometry={batchedInfra.boomCombinedRed} raycast={NO_OP_RAYCAST}>
                <meshStandardMaterial color="#dc2626" roughness={0.4} />
              </mesh>
              <mesh geometry={batchedInfra.boomCombinedWhite} raycast={NO_OP_RAYCAST}>
                <meshStandardMaterial color="#ffffff" roughness={0.4} />
              </mesh>
            </group>
          </group>
        ))}
      </group>

      {/* Drive-Through Customs Container Scanner Arch (batched) */}
      <group position={[40.1, 0.45, 47.0]}>
        <mesh geometry={batchedInfra.scannerCurbsGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial map={worldCurbTex} roughness={0.65} />
        </mesh>
        <mesh geometry={batchedInfra.scannerBlueGeo} castShadow raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#15549A" roughness={0.45} />
        </mesh>
        <mesh geometry={batchedInfra.scannerYellowGeo} castShadow raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#eab308" roughness={0.42} />
        </mesh>
      </group>

      {/* Upgraded JNPA Corporate Headquarters ("Jawaharlal Nehru Port Authority") + Batched Paved Forecourt & Parking */}
      <group
        position={[52, 0.48, 82]}
        rotation={[0, -0.22, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelectSection('SEC-D');
        }}
      >
        <mesh position={[0, 0.10, 0]} receiveShadow>
          <boxGeometry args={[19.5, 0.20, 12.0]} />
          <meshStandardMaterial map={concretePbr.map} color="#cbd5e1" roughness={0.78} />
        </mesh>
        <mesh geometry={batchedInfra.hqWhiteGeo} castShadow receiveShadow>
          <meshStandardMaterial color="#f1f5f9" roughness={0.55} />
        </mesh>
        <mesh geometry={batchedInfra.hqBlueGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#0F4C8C" roughness={0.42} />
        </mesh>
        <mesh geometry={batchedInfra.hqGlassGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial
            color="#1e3a5f"
            emissive="#fde68a"
            emissiveIntensity={windowsLit ? 0.95 : 0.0}
            metalness={0.65}
            roughness={0.18}
          />
        </mesh>
        <mesh geometry={batchedInfra.hqMetalGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#cbd5e1" metalness={0.65} roughness={0.32} />
        </mesh>
        <mesh geometry={batchedInfra.hqOrangeFlagGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#f97316" side={THREE.DoubleSide} roughness={0.6} />
        </mesh>
        <mesh position={[0.4, 2.15, 2.26]}>
          <planeGeometry args={[6.2, 2.85]} />
          <meshStandardMaterial
            map={adminPbr.map}
            bumpMap={adminPbr.bumpMap}
            bumpScale={0.02}
            emissive="#ffffff"
            emissiveMap={adminPbr.map}
            emissiveIntensity={nightMode ? 0.35 : 0.02}
            roughness={0.42}
          />
        </mesh>

        {/* Finished Unified Paved Staff & Visitor Parking Forecourt (batched) */}
        <mesh position={[0.4, 0.08, 11.4]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow raycast={NO_OP_RAYCAST}>
          <planeGeometry args={[18.2, 9.2]} />
          <meshStandardMaterial
            map={cleanTarmacPbr.map}
            bumpMap={cleanTarmacPbr.bumpMap}
            bumpScale={0.025}
            roughness={0.86}
            polygonOffset
            polygonOffsetFactor={-1}
          />
        </mesh>
        <mesh geometry={batchedInfra.lotGreenGeo} receiveShadow raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#3b6338" roughness={0.9} />
        </mesh>
        <mesh geometry={batchedInfra.lotCurbGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial map={longCurbTex} roughness={0.78} />
        </mesh>
        <mesh geometry={batchedInfra.lotAdaGeo} raycast={NO_OP_RAYCAST}>
          <meshBasicMaterial color="#1d4ed8" />
        </mesh>
        <mesh geometry={batchedInfra.lotWhiteGeo} raycast={NO_OP_RAYCAST}>
          <meshBasicMaterial color="#f8fafc" />
        </mesh>
        <mesh geometry={batchedInfra.lotWheelGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#cbd5e1" roughness={0.8} />
        </mesh>
        <mesh geometry={batchedInfra.lotYellowGeo} raycast={NO_OP_RAYCAST}>
          <meshBasicMaterial color="#facc15" />
        </mesh>
      </group>

      {/* Landscaped Palm Medians & Admin Plaza Palms (Crossed-Alpha Fronds, zero spheres) */}
      <instancedMesh ref={palmTrunkRef} args={[undefined, undefined, palmPositions.length]}>
        <cylinderGeometry args={[0.07, 0.12, 2.5, 6]} />
        <meshStandardMaterial color="#78634d" roughness={0.9} />
      </instancedMesh>
      <instancedMesh
        ref={palmFrondRef}
        geometry={palmFrondsGeo}
        args={[undefined, undefined, palmPositions.length]}
      >
        <meshStandardMaterial
          map={palmTex}
          alphaTest={0.46}
          side={THREE.DoubleSide}
          roughness={0.82}
        />
      </instancedMesh>

      {/* Batched Township Civic Buildings & Eco-Park Ponds (Zone 3 facilities moved to Step2TankFarm) */}
      <group name="Step2-Township-And-SEZ-Buildings">
        <mesh geometry={batchedInfra.zoneWhiteGeo} castShadow receiveShadow raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#f1f5f9" roughness={0.64} />
        </mesh>
        <mesh geometry={batchedInfra.zoneBlueGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#1d4ed8" roughness={0.5} metalness={0.28} />
        </mesh>
        <mesh geometry={batchedInfra.zoneRedGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#dc2626" roughness={0.5} />
        </mesh>
        <mesh geometry={batchedInfra.zoneGlassGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial
            color="#1e3a5f"
            emissive="#fde68a"
            emissiveIntensity={windowsLit ? 0.9 : 0}
            metalness={0.62}
            roughness={0.2}
          />
        </mesh>
        <mesh geometry={batchedInfra.ecoPondsGeo} receiveShadow raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#185c73" roughness={0.22} metalness={0.35} />
        </mesh>
      </group>

      {/* Populated JNPA Township (Apartments, Pitched-Roof Houses, Hospital & School, Neighborhood Parks) + Coastal Urban Horizon */}
      <group
        name="Step2-Township-Blocks"
        onClick={(e) => {
          e.stopPropagation();
          onSelectSection('SEC-H');
        }}
      >
        <instancedMesh
          ref={townBlockRef}
          args={[undefined, undefined, townApts.length]}
          receiveShadow
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial
            map={residentialTex}
            emissive="#fde68a"
            emissiveMap={residentialTex}
            emissiveIntensity={windowsLit ? 0.58 : 0}
            roughness={0.78}
          />
        </instancedMesh>
        <instancedMesh
          ref={townHouseWallRef}
          args={[undefined, undefined, townHouses.length]}
          receiveShadow
        >
          <boxGeometry args={[3.4, 1.3, 3.0]} />
          <meshStandardMaterial color="#efe8dc" roughness={0.84} />
        </instancedMesh>
        <instancedMesh
          ref={townHouseGlassRef}
          args={[undefined, undefined, townHouses.length]}
          raycast={NO_OP_RAYCAST}
        >
          <boxGeometry args={[3.44, 0.38, 2.35]} />
          <meshStandardMaterial
            color="#1e3a5f"
            emissive="#fde68a"
            emissiveIntensity={windowsLit ? 0.88 : 0}
            metalness={0.6}
            roughness={0.22}
          />
        </instancedMesh>
        <instancedMesh
          ref={townHouseRoofRef}
          args={[undefined, undefined, townHouses.length]}
        >
          <coneGeometry args={[2.75, 0.95, 4]} />
          <meshStandardMaterial roughness={0.76} />
        </instancedMesh>
      </group>

      {/* Parked + Moving Detailed Passenger Cars & SUVs (JNPA Admin Forecourt, Custom Office, Township, NH-4B/SH-54) */}
      <instancedMesh
        ref={parkedCarBodyRef}
        geometry={carBodyGeo}
        args={[undefined, undefined, parkedCars.length]}
        raycast={NO_OP_RAYCAST}
      >
        <meshStandardMaterial roughness={0.38} metalness={0.42} />
      </instancedMesh>
      <instancedMesh
        ref={parkedCarGlassRef}
        geometry={carGlassGeo}
        args={[undefined, undefined, parkedCars.length]}
        raycast={NO_OP_RAYCAST}
      >
        <meshStandardMaterial color="#0f172a" roughness={0.18} metalness={0.65} />
      </instancedMesh>
      <instancedMesh
        ref={parkedCarWheelRef}
        geometry={carWheelsGeo}
        args={[undefined, undefined, parkedCars.length]}
        raycast={NO_OP_RAYCAST}
      >
        <meshStandardMaterial color="#181b20" roughness={0.9} />
      </instancedMesh>
      <instancedMesh
        ref={parkedCarRimRef}
        geometry={carRimsGeo}
        args={[undefined, undefined, parkedCars.length]}
        raycast={NO_OP_RAYCAST}
      >
        <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.25} />
      </instancedMesh>
      <instancedMesh
        ref={movingCarBodyRef}
        geometry={carBodyGeo}
        args={[undefined, undefined, movingCarPaths.length]}
        raycast={NO_OP_RAYCAST}
      >
        <meshStandardMaterial roughness={0.35} metalness={0.45} />
      </instancedMesh>
      <instancedMesh
        ref={movingCarGlassRef}
        geometry={carGlassGeo}
        args={[undefined, undefined, movingCarPaths.length]}
        raycast={NO_OP_RAYCAST}
      >
        <meshStandardMaterial color="#0f172a" roughness={0.18} metalness={0.65} />
      </instancedMesh>
      <instancedMesh
        ref={movingCarWheelRef}
        geometry={carWheelsGeo}
        args={[undefined, undefined, movingCarPaths.length]}
        raycast={NO_OP_RAYCAST}
      >
        <meshStandardMaterial color="#181b20" roughness={0.9} />
      </instancedMesh>
      <instancedMesh
        ref={movingCarRimRef}
        geometry={carRimsGeo}
        args={[undefined, undefined, movingCarPaths.length]}
        raycast={NO_OP_RAYCAST}
      >
        <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.25} />
      </instancedMesh>
    </group>
  );
}
