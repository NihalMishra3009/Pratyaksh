import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { buildMergedGeometry, type GeometryPart } from '../../../utils/geoHelpers';
import { buildPolylineRibbonGeometry } from '../../../utils/gisProjection';
import { getMinCorridorDistXZ, getRailTransferCorridor, sampleMainlandHillHeight, sampleSmoothCurve2D } from '../base/JnpaBaseMap';
import {
  getAsphaltRoadTextures,
  getContainerTextureSet,
  getCustomOfficeFacadeTexture,
  getHighwayGantrySignTexture,
  getJnptAdminFacadeTexture,
  getLongitudinalCurbTexture,
  getPalmFrondTexture,
  getQuayConcreteTextures,
  getResidentialFacadeTexture,
  getTankFarmOperatorSignTexture,
  getZebraCrosswalkTexture,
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

const _carPos = new THREE.Vector3();
const _carTan = new THREE.Vector3();
const _carDummy = new THREE.Object3D();

export function Step2InfraBuildings({
  onSelectSection,
}: {
  onSelectSection: (id: string) => void;
}) {
  const asphaltPbr = useMemo(() => getAsphaltRoadTextures(1, 1), []);
  const concretePbr = useMemo(() => getQuayConcreteTextures(false), []);
  const longCurbTex = useMemo(() => getLongitudinalCurbTexture(), []);
  const adminPbr = useMemo(() => getJnptAdminFacadeTexture(), []);
  const gantryTex = useMemo(() => getHighwayGantrySignTexture(), []);
  const tankSignTex = useMemo(() => getTankFarmOperatorSignTexture(), []);
  const customOfficeTex = useMemo(() => getCustomOfficeFacadeTexture(), []);
  const zebraTex = useMemo(() => getZebraCrosswalkTexture(), []);
  const palmTex = useMemo(() => getPalmFrondTexture(), []);
  const palmFrondsGeo = useMemo(() => createCrossedPalmFrondsGeo(), []);
  const sezBoxPbrA = useMemo(() => getContainerTextureSet('maersk'), []);
  const sezBoxPbrB = useMemo(() => getContainerTextureSet('msc'), []);
  const residentialTex = useMemo(() => getResidentialFacadeTexture(), []);

  // Connected feeder roads, SEZ East corridor, & yellow-black medians (zero orphaned road stubs)
  const { feederRoadsGeo, roadMediansGeo } = useMemo(() => {
    const rParts: GeometryPart[] = [];
    // Service lane feeding WH-01..05 pads cleanly along X=39.5 and curving smoothly to Toll Gate Plaza (45, 114)
    const whLane = buildPolylineRibbonGeometry(
      sampleSmoothCurve2D(
        [
          [33, -72],
          [39.5, -72],
          [39.5, 72],
          [39.5, 96],
          [45, 114],
        ],
        150,
        0.25
      ),
      3.5,
      0.44,
      0.516
    );
    if (whLane) rParts.push({ geo: whLane, pos: [0, 0, 0] });

    // North & South paved aprons connecting warehouse service lane flush into Rail Transfer Lane (0.00m gap!)
    const railTx = getRailTransferCorridor();
    const linkN = buildPolylineRibbonGeometry(
      sampleSmoothCurve2D(
        [
          [39.5, -72],
          [56, -72],
          railTx.start,
          railTx.pts[3],
        ],
        64,
        0.30
      ),
      2.9,
      0.44,
      0.517
    );
    const linkS = buildPolylineRibbonGeometry(
      sampleSmoothCurve2D(
        [
          [33, 65],
          [48, 65],
          railTx.end,
          railTx.pts[railTx.pts.length - 4],
        ],
        64,
        0.30
      ),
      2.9,
      0.44,
      0.517
    );
    // Clean Truck Parking & Admin Plaza road connector
    const adminLoop = buildPolylineRibbonGeometry(
      sampleSmoothCurve2D(
        [
          [33, 98],
          [44, 98],
          [52, 96],
          [56, 90],
        ],
        40,
        0.32
      ),
      2.8,
      0.44,
      0.516
    );
    // East Logistics Corridor serving Custom Office, Tank Farm South Gate, & SEZ internal loop (strictly east of rail)
    const sezRoad = buildPolylineRibbonGeometry(
      sampleSmoothCurve2D(
        [
          [86, -15],
          [164, -15],
          [212, -15],
          [212, -62],
          [164, -62],
          [164, -15],
        ],
        140,
        0.24
      ),
      2.9,
      0.48,
      0.565
    );
    // Port Support Road spur serving Fire Station & Substation strictly south of Tank Farm
    const supportRoad = buildPolylineRibbonGeometry(
      sampleSmoothCurve2D(
        [
          [86, -15],
          [86, -4],
          [88, 2],
          [108, 2],
        ],
        40,
        0.28
      ),
      2.7,
      0.44,
      0.516
    );
    if (linkN) rParts.push({ geo: linkN, pos: [0, 0, 0] });
    if (linkS) rParts.push({ geo: linkS, pos: [0, 0, 0] });
    if (adminLoop) rParts.push({ geo: adminLoop, pos: [0, 0, 0] });
    if (sezRoad) rParts.push({ geo: sezRoad, pos: [0, 0, 0] });
    if (supportRoad) rParts.push({ geo: supportRoad, pos: [0, 0, 0] });

    const roads = buildMergedGeometry(rParts);
    rParts.forEach((p) => p.geo.dispose());

    const m1 = buildPolylineRibbonGeometry(
      [
        [33, -72],
        [33, 94],
      ],
      0.34,
      0.50,
      0.60
    );
    const m2 = buildPolylineRibbonGeometry(
      sampleSmoothCurve2D(
        [
          [33, 98],
          [45, 114],
          [72, 136],
        ],
        80,
        0.32
      ),
      0.34,
      0.50,
      0.60
    );
    const mParts: GeometryPart[] = [];
    if (m1) mParts.push({ geo: m1, pos: [0, 0, 0] });
    if (m2) mParts.push({ geo: m2, pos: [0, 0, 0] });
    const medians = buildMergedGeometry(mParts);
    mParts.forEach((p) => p.geo.dispose());

    return { feederRoadsGeo: roads, roadMediansGeo: medians };
  }, []);

  // Zone 3 Tank Farm (Section F: X=84..148, Z=-70..-24): 20 detailed tanks + handrails + stairs + pipe-rack bridges + fire monitors
  const { tanks, bundWallsGeo, pipesGeo, pipeRackSteelGeo, manifoldValvesGeo, fireMonitorsGeo, tankerPositions } = useMemo(() => {
    const tankDefs: { x: number; z: number; r: number; h: number; silver: boolean }[] = [
      // IOCL cluster (NW)
      { x: 103, z: -66, r: 2.3, h: 2.2, silver: false },
      { x: 109, z: -66, r: 2.3, h: 2.2, silver: false },
      { x: 103, z: -59, r: 2.1, h: 2.0, silver: false },
      { x: 109, z: -59, r: 2.1, h: 2.0, silver: true },
      { x: 115, z: -63, r: 2.5, h: 2.4, silver: false },
      // Reliance cluster (NE)
      { x: 124, z: -65, r: 2.6, h: 2.5, silver: false },
      { x: 132, z: -65, r: 2.6, h: 2.5, silver: true },
      { x: 140, z: -65, r: 2.3, h: 2.2, silver: false },
      { x: 128, z: -56, r: 2.4, h: 2.3, silver: false },
      { x: 137, z: -56, r: 2.4, h: 2.3, silver: false },
      // IMC cluster (SW)
      { x: 92, z: -45, r: 2.2, h: 2.1, silver: false },
      { x: 99, z: -45, r: 2.2, h: 2.1, silver: true },
      { x: 90, z: -36, r: 2.5, h: 2.4, silver: false },
      { x: 98, z: -36, r: 2.5, h: 2.4, silver: false },
      { x: 106, z: -40, r: 2.0, h: 1.9, silver: false },
      // Bharat Shell cluster (SE)
      { x: 118, z: -43, r: 2.4, h: 2.3, silver: true },
      { x: 126, z: -43, r: 2.4, h: 2.3, silver: false },
      { x: 135, z: -43, r: 2.7, h: 2.6, silver: false },
      { x: 122, z: -33, r: 2.5, h: 2.4, silver: false },
      { x: 132, z: -32, r: 2.7, h: 2.6, silver: true },
    ];

    const wallGeoX = new THREE.BoxGeometry(28, 0.45, 0.35);
    const wallGeoZ = new THREE.BoxGeometry(0.35, 0.45, 19);
    const bunds = buildMergedGeometry([
      { geo: wallGeoX, pos: [115, 0.72, -71] },
      { geo: wallGeoX, pos: [115, 0.72, -51] },
      { geo: wallGeoX, pos: [112, 0.72, -25] },
      { geo: wallGeoZ, pos: [85, 0.72, -37] },
      { geo: wallGeoZ, pos: [145, 0.72, -48] },
    ]);
    wallGeoX.dispose();
    wallGeoZ.dispose();

    const pLong = new THREE.CylinderGeometry(0.11, 0.11, 46, 6);
    const pCross = new THREE.CylinderGeometry(0.11, 0.11, 38, 6);
    const pipes = buildMergedGeometry([
      { geo: pLong, pos: [118, 2.65, -50], rot: [0, 0, Math.PI / 2] },
      { geo: pLong, pos: [115, 2.65, -38], rot: [0, 0, Math.PI / 2] },
      { geo: pCross, pos: [114, 2.65, -48], rot: [Math.PI / 2, 0, 0] },
    ]);
    pLong.dispose();
    pCross.dispose();

    // Steel overhead pipe-rack bents + twin silver product lines + Zone 3 perimeter fence posts
    const rackLeg = new THREE.BoxGeometry(0.16, 2.3, 0.16);
    const rackBeam = new THREE.BoxGeometry(0.16, 0.16, 1.3);
    const pLongSilver = new THREE.CylinderGeometry(0.10, 0.10, 46, 6);
    const rackParts: GeometryPart[] = [];
    [98, 108, 118, 128, 138].forEach((rx) => {
      [-50, -38].forEach((rz) => {
        rackParts.push(
          { geo: rackLeg, pos: [rx, 1.65, rz - 0.55] },
          { geo: rackLeg, pos: [rx, 1.65, rz + 0.55] },
          { geo: rackBeam, pos: [rx, 2.52, rz] }
        );
      });
    });
    rackParts.push(
      { geo: pLongSilver, pos: [118, 2.65, -50.35], rot: [0, 0, Math.PI / 2] },
      { geo: pLongSilver, pos: [115, 2.65, -38.35], rot: [0, 0, Math.PI / 2] }
    );
    const rackGeo = buildMergedGeometry(rackParts);
    rackLeg.dispose();
    rackBeam.dispose();
    pLongSilver.dispose();

    const valveBox = new THREE.BoxGeometry(0.7, 0.55, 0.7);
    const valvesGeo = buildMergedGeometry([
      { geo: valveBox, pos: [106, 0.82, -50] },
      { geo: valveBox, pos: [120, 0.82, -50] },
      { geo: valveBox, pos: [134, 0.82, -50] },
      { geo: valveBox, pos: [106, 0.82, -38] },
      { geo: valveBox, pos: [124, 0.82, -38] },
    ]);
    valveBox.dispose();

    const fireStand = new THREE.CylinderGeometry(0.10, 0.14, 0.95, 6);
    const fireHead = new THREE.BoxGeometry(0.32, 0.22, 0.45);
    const fireParts: GeometryPart[] = [];
    [
      [94, -26],
      [112, -26],
      [130, -26],
      [94, -50],
      [138, -50],
    ].forEach(([fx, fz]) => {
      fireParts.push({ geo: fireStand, pos: [fx, 1.0, fz] }, { geo: fireHead, pos: [fx, 1.52, fz] });
    });
    const fireGeo = buildMergedGeometry(fireParts);
    fireStand.dispose();
    fireHead.dispose();

    return {
      tanks: tankDefs,
      bundWallsGeo: bunds,
      pipesGeo: pipes,
      pipeRackSteelGeo: rackGeo,
      manifoldValvesGeo: valvesGeo,
      fireMonitorsGeo: fireGeo,
      tankerPositions: [
        [136, 0.54, -23.6],
        [140, 0.54, -23.6],
        [144, 0.54, -23.6],
      ] as [number, number, number][],
    };
  }, []);

  // Palms lining Admin Building plaza & southern entry corridor (zero sphere trees!)
  const palmPositions = useMemo<[number, number, number][]>(
    () => [
      [42, 0.48, 76],
      [42, 0.48, 82],
      [42, 0.48, 88],
      [46, 0.48, 72],
      [52, 0.48, 72],
      [58, 0.48, 72],
      [63, 0.48, 77],
      [63, 0.48, 84],
      [30, 0.48, 74],
      [30, 0.48, 82],
      [30, 0.48, 90],
      [36, 0.48, 74],
      [36, 0.48, 82],
      [22, 0.48, 96],
      [14, 0.48, 100],
      [6, 0.48, 103],
    ],
    []
  );

  // Parked static chassis / semi-trucks in Central Truck Parking (X=43..59, Z=93..103) + SEZ Staging
  const parkedTrucks = useMemo<[number, number, number][]>(
    () => [
      [44, 0.5, 95],
      [47, 0.5, 95],
      [50, 0.5, 95],
      [53, 0.5, 95],
      [56, 0.5, 95],
      [44, 0.5, 100],
      [47, 0.5, 100],
      [50, 0.5, 100],
      [53, 0.5, 100],
      [56, 0.5, 100],
      // SEZ Logistics Pad parked staging trailers
      [187, 0.54, -52],
      [187, 0.54, -46],
      [187, 0.54, -33],
      [187, 0.54, -27],
    ],
    []
  );

  // SEZ Export Logistics Pad cargo containers (tight realistic stacks) + 2 customs sheds + Township low-rise blocks
  const { sezBoxesA, sezBoxesB, sezShedPositions, sezFencePosts, townApts, townHouses } = useMemo(() => {
    const a: [number, number, number][] = [];
    const b: [number, number, number][] = [];
    const blockZStarts = [-56, -48, -34, -26];
    blockZStarts.forEach((bz, blkIdx) => {
      for (let row = 0; row < 5; row++) {
        const z = bz + row * 0.58;
        for (let bay = 0; bay < 8; bay++) {
          const x = 194.5 + bay * 1.38;
          const tiers = ((blkIdx + row + bay) % 3) + 2;
          for (let t = 0; t < tiers; t++) {
            const pos: [number, number, number] = [x, 0.54 + 0.17 + t * 0.342, z];
            if ((blkIdx + row + bay + t) % 2 === 0) a.push(pos);
            else b.push(pos);
          }
        }
      }
    });

    const fence: [number, number, number][] = [];
    for (let x = 159; x <= 217; x += 6) {
      fence.push([x, 0.54, -67.5], [x, 0.54, -12.5]);
    }
    for (let z = -64; z <= -16; z += 6) {
      fence.push([158.5, 0.54, z], [217.5, 0.54, z]);
    }

    const townApts: { pos: [number, number, number]; scale: [number, number, number]; rotY: number; color: string }[] = [];
    // 12 Multi-Story JNPT Township Apartments
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 6; c++) {
        townApts.push({
          pos: [64 + c * 10.5, 0.54, 172 + r * 40],
          scale: [6.8, 3.2 + ((r + c) % 2) * 1.1, 5.2],
          rotY: 0,
          color: (r + c) % 2 === 0 ? '#f1ede4' : '#e4dcd0',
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
      townApts.push({
        pos: [x, 0.45, z],
        scale: [7.2 + (idx % 3) * 2.0, 2.2 + (idx % 4) * 0.8, 6.2 + (idx % 2) * 2.0],
        rotY: (idx % 4) * 0.12,
        color: idx % 2 === 0 ? '#dbd6cd' : '#ced4da',
      });
    });

    // 24 Pitched-roof Township Quarters & Villas
    const townHouses: { pos: [number, number, number]; roofCol: string }[] = [];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 6; c++) {
        if (r >= 1 && r <= 2 && c >= 2 && c <= 3) continue; // Space for Township School/Hospital campus
        townHouses.push({
          pos: [64 + c * 10.2, 0.54, 182 + r * 6.5],
          roofCol: (r + c) % 2 === 0 ? '#a8513c' : '#475569',
        });
      }
    }

    return {
      sezBoxesA: a,
      sezBoxesB: b,
      sezShedPositions: [
        [176, 0.54, -50],
        [176, 0.54, -29],
      ] as [number, number, number][],
      sezFencePosts: fence,
      townApts,
      townHouses,
    };
  }, []);

  const tankBodyRef = useRef<THREE.InstancedMesh>(null);
  const tankRoofRef = useRef<THREE.InstancedMesh>(null);
  const tankRailRef = useRef<THREE.InstancedMesh>(null);
  const tankStairRef = useRef<THREE.InstancedMesh>(null);
  const tankerBodyRef = useRef<THREE.InstancedMesh>(null);
  const tankerCabRef = useRef<THREE.InstancedMesh>(null);
  const parkedCarBodyRef = useRef<THREE.InstancedMesh>(null);
  const parkedCarGlassRef = useRef<THREE.InstancedMesh>(null);
  const movingCarBodyRef = useRef<THREE.InstancedMesh>(null);
  const movingCarGlassRef = useRef<THREE.InstancedMesh>(null);
  const palmTrunkRef = useRef<THREE.InstancedMesh>(null);
  const palmFrondRef = useRef<THREE.InstancedMesh>(null);
  const parkedTrailerRef = useRef<THREE.InstancedMesh>(null);
  const parkedCabRef = useRef<THREE.InstancedMesh>(null);
  const roadZebraRef = useRef<THREE.InstancedMesh>(null);
  const sezBoxARef = useRef<THREE.InstancedMesh>(null);
  const sezBoxBRef = useRef<THREE.InstancedMesh>(null);
  const sezShedWallRef = useRef<THREE.InstancedMesh>(null);
  const sezShedRoofRef = useRef<THREE.InstancedMesh>(null);
  const sezFenceRef = useRef<THREE.InstancedMesh>(null);
  const townBlockRef = useRef<THREE.InstancedMesh>(null);
  const townHouseWallRef = useRef<THREE.InstancedMesh>(null);
  const townHouseRoofRef = useRef<THREE.InstancedMesh>(null);

  const gantryMetaGeo = useMemo(() => {
    const pole = new THREE.CylinderGeometry(0.12, 0.14, 3.6, 8);
    const board = new THREE.BoxGeometry(5.8, 1.6, 0.18);
    const merged = buildMergedGeometry([
      { geo: pole, pos: [-2.7, 1.8, 0] },
      { geo: pole, pos: [2.7, 1.8, 0] },
      { geo: board, pos: [0, 3.2, 0] },
    ]);
    pole.dispose();
    board.dispose();
    return merged;
  }, []);

  const tollBoothGeo = useMemo(() => {
    const canopy = new THREE.BoxGeometry(7.4, 0.45, 2.8);
    const booth = new THREE.BoxGeometry(0.55, 2.0, 1.35);
    const merged = buildMergedGeometry([
      { geo: canopy, pos: [0, 2.2, 0] },
      { geo: booth, pos: [-2.4, 1.0, 0] },
      { geo: booth, pos: [0, 1.0, 0] },
      { geo: booth, pos: [2.4, 1.0, 0] },
    ]);
    canopy.dispose();
    booth.dispose();
    return merged;
  }, []);

  const zebraPositions = useMemo<[number, number, number][]>(
    () => [
      [33, 0.525, 18],
      [33, 0.525, 65],
      [36, 0.525, 95],
    ],
    []
  );

  // Passenger Cars & SUVs (Static Parked at Admin, Custom Office, Gatehouse, Township + Moving Road Cars)
  const { parkedCars, carBodyGeo, carGlassGeo, movingCarPaths } = useMemo(() => {
    const palette = ['#e2e8f0', '#1e293b', '#475569', '#1d4ed8', '#991b1b', '#0f766e', '#94a3b8'];
    const cars: { pos: [number, number, number]; rotY: number; suv: boolean; color: string }[] = [
      // Admin Plaza staff parking
      { pos: [44.2, 0.56, 86.2], rotY: 0, suv: false, color: palette[0] },
      { pos: [46.0, 0.56, 86.2], rotY: 0, suv: true, color: palette[1] },
      { pos: [47.8, 0.56, 86.2], rotY: 0, suv: false, color: palette[3] },
      { pos: [49.6, 0.56, 86.2], rotY: 0, suv: true, color: palette[4] },
      { pos: [51.4, 0.56, 86.2], rotY: 0, suv: false, color: palette[2] },
      { pos: [53.2, 0.56, 86.2], rotY: 0, suv: false, color: palette[6] },
      // Custom Office & Gatehouse
      { pos: [83.2, 0.50, -11.2], rotY: Math.PI / 2, suv: true, color: palette[0] },
      { pos: [85.2, 0.50, -11.2], rotY: Math.PI / 2, suv: false, color: palette[1] },
      { pos: [87.2, 0.50, -11.2], rotY: Math.PI / 2, suv: false, color: palette[5] },
      { pos: [35.5, 0.49, 100.5], rotY: -0.4, suv: true, color: palette[0] },
      // Township parking bays along 178 & 206 avenues
      ...[66, 74, 82, 92, 102, 110].map((tx, idx) => ({
        pos: [tx, 0.54, 175.4] as [number, number, number],
        rotY: Math.PI / 2,
        suv: idx % 2 === 0,
        color: palette[(idx + 2) % palette.length],
      })),
      ...[68, 78, 96, 106].map((tx, idx) => ({
        pos: [tx, 0.54, 203.4] as [number, number, number],
        rotY: Math.PI / 2,
        suv: idx % 3 === 0,
        color: palette[(idx + 4) % palette.length],
      })),
    ];

    const lower = new THREE.BoxGeometry(0.46, 0.24, 1.02);
    const cab = new THREE.BoxGeometry(0.40, 0.19, 0.56);
    const body = buildMergedGeometry([
      { geo: lower, pos: [0, 0.16, 0] },
      { geo: cab, pos: [0, 0.36, -0.06] },
    ]);
    lower.dispose();
    cab.dispose();

    const glass = new THREE.BoxGeometry(0.415, 0.14, 0.52);
    glass.translate(0, 0.35, -0.06);

    const curves = [
      // 1. NH-4B <-> Main Blvd loop using strict right/left lane offsets & clean intersection turns (zero U-turns)
      new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(165, 0.525, 200.8),
          new THREE.Vector3(73.2, 0.525, 134.8),
          new THREE.Vector3(46.2, 0.525, 113.0),
          new THREE.Vector3(34.3, 0.525, 97.5),
          new THREE.Vector3(34.3, 0.525, 19.2),
          new THREE.Vector3(39.5, 0.525, 19.2),
          new THREE.Vector3(39.5, 0.525, 65.0),
          new THREE.Vector3(31.7, 0.525, 65.0),
          new THREE.Vector3(31.7, 0.525, 98.5),
          new THREE.Vector3(44.0, 0.525, 114.8),
          new THREE.Vector3(70.8, 0.525, 137.2),
          new THREE.Vector3(163.5, 0.525, 203.2),
        ],
        true,
        'centripetal',
        0.3
      ),
      // 2. SH-54 <-> Connected Township East/North/South Perimeter Street Loop (zero U-turns, clamped y=0.525)
      new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(45, 0.525, 114),
          new THREE.Vector3(41, 0.525, 168),
          new THREE.Vector3(40, 0.525, 178),
          new THREE.Vector3(122, 0.525, 178),
          new THREE.Vector3(122, 0.525, 206),
          new THREE.Vector3(37, 0.525, 206),
          new THREE.Vector3(39, 0.525, 168),
          new THREE.Vector3(44, 0.525, 114),
        ],
        true,
        'centripetal',
        0.25
      ),
      // 3. SEZ Logistics Perimeter Loop strictly along SEZ paved asphalt ring
      new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(164, 0.57, -15),
          new THREE.Vector3(212, 0.57, -15),
          new THREE.Vector3(212, 0.57, -62),
          new THREE.Vector3(164, 0.57, -62),
        ],
        true,
        'centripetal',
        0.25
      ),
    ];

    return {
      parkedCars: cars,
      carBodyGeo: body,
      carGlassGeo: glass,
      movingCarPaths: [
        { curve: curves[0], offset: 0.05, speed: 0.0085, suv: true, color: '#e2e8f0' },
        { curve: curves[0], offset: 0.52, speed: 0.0092, suv: false, color: '#1d4ed8' },
        { curve: curves[1], offset: 0.18, speed: 0.0115, suv: false, color: '#991b1b' },
        { curve: curves[1], offset: 0.68, speed: 0.0105, suv: true, color: '#334155' },
        { curve: curves[2], offset: 0.12, speed: 0.010, suv: true, color: '#0f766e' },
        { curve: curves[2], offset: 0.62, speed: 0.0095, suv: false, color: '#f8fafc' },
      ],
    };
  }, []);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    if (tankBodyRef.current && tankRoofRef.current) {
      tanks.forEach((tk, i) => {
        dummy.position.set(tk.x, 0.5 + tk.h * 0.5, tk.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(tk.r, tk.h, tk.r);
        dummy.updateMatrix();
        tankBodyRef.current!.setMatrixAt(i, dummy.matrix);
        col.set(tk.silver ? '#cbd5e1' : '#f1f5f9');
        tankBodyRef.current!.setColorAt(i, col);

        dummy.position.set(tk.x, 0.5 + tk.h + 0.25, tk.z);
        dummy.scale.set(tk.r * 1.03, 0.5, tk.r * 1.03);
        dummy.updateMatrix();
        tankRoofRef.current!.setMatrixAt(i, dummy.matrix);

        if (tankRailRef.current) {
          dummy.position.set(tk.x, 0.5 + tk.h + 0.12, tk.z);
          dummy.rotation.set(Math.PI / 2, 0, 0);
          dummy.scale.set(tk.r * 0.94, tk.r * 0.94, 1);
          dummy.updateMatrix();
          tankRailRef.current.setMatrixAt(i, dummy.matrix);
        }
        if (tankStairRef.current) {
          dummy.position.set(tk.x + tk.r * 0.98, 0.5 + tk.h * 0.5, tk.z);
          dummy.rotation.set(0, 0, -0.22);
          dummy.scale.set(1, tk.h * 1.02, 1);
          dummy.updateMatrix();
          tankStairRef.current.setMatrixAt(i, dummy.matrix);
        }
      });
      tankBodyRef.current.instanceMatrix.needsUpdate = true;
      if (tankBodyRef.current.instanceColor) tankBodyRef.current.instanceColor.needsUpdate = true;
      tankBodyRef.current.matrixAutoUpdate = false;
      tankRoofRef.current.instanceMatrix.needsUpdate = true;
      tankRoofRef.current.matrixAutoUpdate = false;
      if (tankRailRef.current) {
        tankRailRef.current.instanceMatrix.needsUpdate = true;
        tankRailRef.current.matrixAutoUpdate = false;
      }
      if (tankStairRef.current) {
        tankStairRef.current.instanceMatrix.needsUpdate = true;
        tankStairRef.current.matrixAutoUpdate = false;
      }
    }

    if (tankerBodyRef.current && tankerCabRef.current) {
      tankerPositions.forEach((p, i) => {
        dummy.position.set(p[0], p[1] + 0.48, p[2]);
        dummy.rotation.set(Math.PI / 2, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        tankerBodyRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(p[0], p[1] + 0.44, p[2] + 1.35);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        tankerCabRef.current!.setMatrixAt(i, dummy.matrix);
      });
      tankerBodyRef.current.instanceMatrix.needsUpdate = true;
      tankerBodyRef.current.matrixAutoUpdate = false;
      tankerCabRef.current.instanceMatrix.needsUpdate = true;
      tankerCabRef.current.matrixAutoUpdate = false;
    }

    if (parkedCarBodyRef.current && parkedCarGlassRef.current) {
      parkedCars.forEach((car, i) => {
        dummy.position.set(...car.pos);
        dummy.rotation.set(0, car.rotY, 0);
        dummy.scale.set(1, car.suv ? 1.24 : 1.0, car.suv ? 1.12 : 1.0);
        dummy.updateMatrix();
        parkedCarBodyRef.current!.setMatrixAt(i, dummy.matrix);
        parkedCarGlassRef.current!.setMatrixAt(i, dummy.matrix);
        col.set(car.color);
        parkedCarBodyRef.current!.setColorAt(i, col);
      });
      parkedCarBodyRef.current.instanceMatrix.needsUpdate = true;
      if (parkedCarBodyRef.current.instanceColor) parkedCarBodyRef.current.instanceColor.needsUpdate = true;
      parkedCarBodyRef.current.matrixAutoUpdate = false;
      parkedCarGlassRef.current.instanceMatrix.needsUpdate = true;
      parkedCarGlassRef.current.matrixAutoUpdate = false;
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

    if (parkedTrailerRef.current && parkedCabRef.current) {
      parkedTrucks.forEach((p, i) => {
        dummy.position.set(p[0], p[1] + 0.45, p[2] - 0.3);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        parkedTrailerRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(p[0], p[1] + 0.42, p[2] + 1.15);
        dummy.updateMatrix();
        parkedCabRef.current!.setMatrixAt(i, dummy.matrix);
      });
      parkedTrailerRef.current.instanceMatrix.needsUpdate = true;
      parkedTrailerRef.current.matrixAutoUpdate = false;
      parkedCabRef.current.instanceMatrix.needsUpdate = true;
      parkedCabRef.current.matrixAutoUpdate = false;
    }

    if (roadZebraRef.current) {
      zebraPositions.forEach((p, i) => {
        dummy.position.set(...p);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        roadZebraRef.current!.setMatrixAt(i, dummy.matrix);
      });
      roadZebraRef.current.instanceMatrix.needsUpdate = true;
      roadZebraRef.current.matrixAutoUpdate = false;
    }

    if (sezBoxARef.current) {
      sezBoxesA.forEach((p, i) => {
        dummy.position.set(...p);
        dummy.rotation.set(0, Math.PI / 2, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        sezBoxARef.current!.setMatrixAt(i, dummy.matrix);
      });
      sezBoxARef.current.instanceMatrix.needsUpdate = true;
      sezBoxARef.current.matrixAutoUpdate = false;
    }

    if (sezBoxBRef.current) {
      sezBoxesB.forEach((p, i) => {
        dummy.position.set(...p);
        dummy.rotation.set(0, Math.PI / 2, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        sezBoxBRef.current!.setMatrixAt(i, dummy.matrix);
      });
      sezBoxBRef.current.instanceMatrix.needsUpdate = true;
      sezBoxBRef.current.matrixAutoUpdate = false;
    }

    if (sezShedWallRef.current && sezShedRoofRef.current) {
      sezShedPositions.forEach((p, i) => {
        dummy.position.set(p[0], p[1] + 1.0, p[2]);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        sezShedWallRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(p[0], p[1] + 2.1, p[2]);
        dummy.updateMatrix();
        sezShedRoofRef.current!.setMatrixAt(i, dummy.matrix);
      });
      sezShedWallRef.current.instanceMatrix.needsUpdate = true;
      sezShedWallRef.current.matrixAutoUpdate = false;
      sezShedRoofRef.current.instanceMatrix.needsUpdate = true;
      sezShedRoofRef.current.matrixAutoUpdate = false;
    }

    if (sezFenceRef.current) {
      sezFencePosts.forEach((p, i) => {
        dummy.position.set(p[0], p[1] + 0.45, p[2]);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        sezFenceRef.current!.setMatrixAt(i, dummy.matrix);
      });
      sezFenceRef.current.instanceMatrix.needsUpdate = true;
      sezFenceRef.current.matrixAutoUpdate = false;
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

        dummy.position.set(h.pos[0], h.pos[1] + 1.52, h.pos[2]);
        dummy.rotation.set(0, Math.PI / 4, 0);
        dummy.updateMatrix();
        townHouseRoofRef.current!.setMatrixAt(i, dummy.matrix);
        col.set(h.roofCol);
        townHouseRoofRef.current!.setColorAt(i, col);
      });
      townHouseWallRef.current.instanceMatrix.needsUpdate = true;
      townHouseWallRef.current.matrixAutoUpdate = false;
      townHouseRoofRef.current.instanceMatrix.needsUpdate = true;
      if (townHouseRoofRef.current.instanceColor) townHouseRoofRef.current.instanceColor.needsUpdate = true;
      townHouseRoofRef.current.matrixAutoUpdate = false;
    }
  }, [
    tanks,
    palmPositions,
    parkedTrucks,
    zebraPositions,
    sezBoxesA,
    sezBoxesB,
    sezShedPositions,
    sezFencePosts,
    townApts,
    townHouses,
    tankerPositions,
    parkedCars,
    movingCarPaths,
  ]);

  useFrame((state) => {
    if (!movingCarBodyRef.current || !movingCarGlassRef.current) return;
    const t = state.clock.getElapsedTime();
    for (let i = 0; i < movingCarPaths.length; i++) {
      const mc = movingCarPaths[i];
      const u = (mc.offset + t * mc.speed) % 1;
      mc.curve.getPointAt(u, _carPos);
      mc.curve.getTangentAt(u, _carTan);
      _carDummy.position.set(_carPos.x, _carPos.y, _carPos.z);
      _carDummy.rotation.set(0, Math.atan2(_carTan.x, _carTan.z), 0);
      _carDummy.scale.set(1, mc.suv ? 1.24 : 1.0, mc.suv ? 1.12 : 1.0);
      _carDummy.updateMatrix();
      movingCarBodyRef.current.setMatrixAt(i, _carDummy.matrix);
      movingCarGlassRef.current.setMatrixAt(i, _carDummy.matrix);
    }
    movingCarBodyRef.current.instanceMatrix.needsUpdate = true;
    movingCarGlassRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <group name="Step2-Roads-Admin-TankFarm">
      {/* Secondary Feeder Roads & Rail Transfer Connectors */}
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
            map={asphaltPbr.map}
            bumpMap={asphaltPbr.bumpMap}
            bumpScale={0.025}
            roughness={0.84}
            polygonOffset
            polygonOffsetFactor={-4}
            polygonOffsetUnits={-4}
          />
        </mesh>
      )}

      {/* Yellow-and-Black Painted Concrete Road Medians */}
      {roadMediansGeo && (
        <mesh geometry={roadMediansGeo} receiveShadow>
          <meshStandardMaterial map={longCurbTex} roughness={0.62} />
        </mesh>
      )}

      {/* Key Intersection Zebra Crosswalks (Instanced = 1 draw call) */}
      <instancedMesh ref={roadZebraRef} args={[undefined, undefined, zebraPositions.length]}>
        <planeGeometry args={[4.4, 1.5]} />
        <meshStandardMaterial map={zebraTex} roughness={0.82} />
      </instancedMesh>

      {/* Iconic Blue Overhead Highway Gantry Signboard (X=33, Z=68) */}
      <group position={[33, 0.48, 68]}>
        <mesh geometry={gantryMetaGeo} castShadow>
          <meshStandardMaterial color="#0f5298" roughness={0.42} />
        </mesh>
        <mesh position={[0, 3.2, 0.1]}>
          <planeGeometry args={[5.5, 1.45]} />
          <meshStandardMaterial map={gantryTex} roughness={0.35} />
        </mesh>
      </group>

      {/* Entry Toll Gatehouse Canopy & Boom Barriers on southern port approach plaza */}
      <group position={[38, 0.48, 105]} rotation={[0, -0.62, 0]}>
        <mesh geometry={tollBoothGeo} castShadow receiveShadow>
          <meshStandardMaterial color="#e2e8f0" roughness={0.5} />
        </mesh>
        <mesh position={[0, 2.32, 1.42]}>
          <boxGeometry args={[7.42, 0.25, 0.06]} />
          <meshStandardMaterial color="#15549A" roughness={0.4} />
        </mesh>
        {[-2.2, 0, 2.2].map((bx) => (
          <mesh key={bx} position={[bx + 0.8, 0.65, 1.15]} rotation={[0, 0, 0.14]}>
            <boxGeometry args={[1.65, 0.07, 0.07]} />
            <meshStandardMaterial color="#F97316" roughness={0.4} />
          </mesh>
        ))}
      </group>

      {/* Drive-Through Customs Container Scanner Arch straddling Service Lane X=39.5, Z=40 */}
      <group position={[39.5, 0.48, 40]}>
        <mesh position={[-2.1, 1.25, 0]} castShadow>
          <boxGeometry args={[0.45, 2.5, 1.6]} />
          <meshStandardMaterial color="#15549A" roughness={0.45} />
        </mesh>
        <mesh position={[2.1, 1.25, 0]} castShadow>
          <boxGeometry args={[0.45, 2.5, 1.6]} />
          <meshStandardMaterial color="#15549A" roughness={0.45} />
        </mesh>
        <mesh position={[0, 2.55, 0]} castShadow>
          <boxGeometry args={[4.8, 0.48, 1.7]} />
          <meshStandardMaterial color="#eab308" roughness={0.42} />
        </mesh>
      </group>

      {/* Architectural JNPT Admin Building ("Jawaharlal Nehru Port Trust") at SW Foothills of Green Hill */}
      <group
        position={[52, 0.48, 82]}
        rotation={[0, -0.22, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelectSection('SEC-D');
        }}
      >
        {/* Concrete architectural plaza base */}
        <mesh position={[0, 0.08, 0]} receiveShadow>
          <boxGeometry args={[17.5, 0.16, 11.5]} />
          <meshStandardMaterial map={concretePbr.map} color="#cbd5e1" roughness={0.82} />
        </mesh>
        {/* Main 3-Story White-Grey Wing */}
        <mesh position={[1.4, 1.55, 0]} castShadow receiveShadow>
          <boxGeometry args={[12.5, 2.8, 5.2]} />
          <meshStandardMaterial
            map={adminPbr.map}
            bumpMap={adminPbr.bumpMap}
            bumpScale={0.03}
            color="#f1f5f9"
            roughness={0.62}
          />
        </mesh>
        {/* Recessed West Glass Wing */}
        <mesh position={[-5.4, 1.2, 0.2]} castShadow receiveShadow>
          <boxGeometry args={[4.6, 2.1, 4.4]} />
          <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.25} />
        </mesh>
        {/* Prominent JNPT + Jawaharlal Nehru Port Trust Facade Banner (2.3:1 matching 1024x512 facade canvas) */}
        <mesh position={[1.4, 1.55, 2.63]}>
          <planeGeometry args={[5.8, 2.65]} />
          <meshStandardMaterial map={adminPbr.map} roughness={0.45} />
        </mesh>
        {/* Rooftop HVAC mechanical penthouses */}
        <mesh position={[2.2, 3.15, -0.6]} castShadow>
          <boxGeometry args={[3.4, 0.45, 1.6]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.65} />
        </mesh>
      </group>

      {/* Central Truck Parking Staging Lot (X=43..58, Z=93..103) */}
      <mesh position={[50, 0.49, 98]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[17, 11]} />
        <meshStandardMaterial map={concretePbr.map} color="#8f8980" roughness={0.88} />
      </mesh>
      <instancedMesh
        ref={parkedTrailerRef}
        args={[undefined, undefined, parkedTrucks.length]}
        castShadow
      >
        <boxGeometry args={[0.72, 0.72, 2.0]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.55} />
      </instancedMesh>
      <instancedMesh
        ref={parkedCabRef}
        args={[undefined, undefined, parkedTrucks.length]}
      >
        <boxGeometry args={[0.7, 0.68, 0.65]} />
        <meshStandardMaterial color="#ffffff" roughness={0.48} />
      </instancedMesh>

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

      {/* Zone 3 Liquid Tank Farm Wedge (Section F: 20 White/Silver Tanks, Bunds, Red Fire Piping, Operator Signs) */}
      <group
        name="Step2-Zone3-TankFarm"
        onClick={(e) => {
          e.stopPropagation();
          onSelectSection('SEC-F');
        }}
      >
        <instancedMesh
          ref={tankBodyRef}
          args={[undefined, undefined, tanks.length]}
          castShadow
          receiveShadow
        >
          <cylinderGeometry args={[1, 1, 1, 18]} />
          <meshStandardMaterial roughness={0.42} metalness={0.28} />
        </instancedMesh>
        <instancedMesh
          ref={tankRoofRef}
          args={[undefined, undefined, tanks.length]}
        >
          <coneGeometry args={[1, 1, 18]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.45} metalness={0.22} />
        </instancedMesh>
        <instancedMesh ref={tankRailRef} args={[undefined, undefined, tanks.length]}>
          <torusGeometry args={[1, 0.032, 6, 20]} />
          <meshStandardMaterial color="#facc15" roughness={0.45} metalness={0.35} />
        </instancedMesh>
        <instancedMesh ref={tankStairRef} args={[undefined, undefined, tanks.length]}>
          <boxGeometry args={[0.28, 1, 0.14]} />
          <meshStandardMaterial color="#475569" roughness={0.55} metalness={0.5} />
        </instancedMesh>

        <mesh geometry={bundWallsGeo} receiveShadow>
          <meshStandardMaterial color="#94a3b8" roughness={0.85} />
        </mesh>
        <mesh geometry={pipesGeo}>
          <meshStandardMaterial color="#dc2626" roughness={0.45} metalness={0.35} />
        </mesh>
        <mesh geometry={pipeRackSteelGeo}>
          <meshStandardMaterial color="#64748b" roughness={0.48} metalness={0.55} />
        </mesh>
        <mesh geometry={manifoldValvesGeo}>
          <meshStandardMaterial color="#eab308" roughness={0.45} metalness={0.25} />
        </mesh>
        <mesh geometry={fireMonitorsGeo}>
          <meshStandardMaterial color="#dc2626" roughness={0.42} />
        </mesh>

        {/* Zone 3 Tank Farm Control Room, Gatehouse & Staged Liquid Tanker Trucks */}
        <mesh position={[88, 1.32, -28]} castShadow receiveShadow>
          <boxGeometry args={[4.2, 1.6, 3.2]} />
          <meshStandardMaterial color="#f1f5f9" roughness={0.62} />
        </mesh>
        <mesh position={[88, 2.16, -28]}>
          <boxGeometry args={[4.5, 0.14, 3.5]} />
          <meshStandardMaterial color="#0f5298" roughness={0.45} />
        </mesh>
        <instancedMesh ref={tankerBodyRef} args={[undefined, undefined, tankerPositions.length]} castShadow>
          <cylinderGeometry args={[0.36, 0.36, 2.0, 12]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.28} metalness={0.78} />
        </instancedMesh>
        <instancedMesh ref={tankerCabRef} args={[undefined, undefined, tankerPositions.length]} castShadow>
          <boxGeometry args={[0.68, 0.66, 0.65]} />
          <meshStandardMaterial color="#ea580c" roughness={0.45} />
        </instancedMesh>

        {/* Tank Farm Operator Signboard (IOCL / RELIANCE / IMC / BHARAT SHELL) */}
        <mesh position={[98, 2.2, -23.5]} castShadow>
          <boxGeometry args={[8.4, 2.2, 0.2]} />
          <meshStandardMaterial color="#0f172a" roughness={0.5} />
        </mesh>
        <mesh position={[98, 2.2, -23.38]}>
          <planeGeometry args={[8.1, 1.95]} />
          <meshStandardMaterial map={tankSignTex} roughness={0.35} />
        </mesh>

        {/* JNPT Custom Office at SE edge east of rail */}
        <group position={[86, 0.5, -14.5]}>
          <mesh position={[0, 1.1, 0]} castShadow receiveShadow>
            <boxGeometry args={[5.4, 2.2, 3.6]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.65} />
          </mesh>
          <mesh position={[0, 1.2, 1.82]}>
            <planeGeometry args={[5.0, 1.8]} />
            <meshStandardMaterial map={customOfficeTex} roughness={0.42} />
          </mesh>
        </group>

        {/* Port Fire Station (Red & White Tender Bays) */}
        <group position={[88, 0.48, -1.5]}>
          <mesh position={[0, 1.0, 0]} castShadow receiveShadow>
            <boxGeometry args={[6.4, 2.0, 4.2]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.65} />
          </mesh>
          <mesh position={[0, 2.05, 0]}>
            <boxGeometry args={[6.7, 0.22, 4.5]} />
            <meshStandardMaterial color="#dc2626" roughness={0.52} />
          </mesh>
          <mesh position={[-1.4, 0.72, 2.12]}>
            <planeGeometry args={[1.6, 1.35]} />
            <meshBasicMaterial color="#1e293b" />
          </mesh>
          <mesh position={[1.4, 0.72, 2.12]}>
            <planeGeometry args={[1.6, 1.35]} />
            <meshBasicMaterial color="#1e293b" />
          </mesh>
        </group>

        {/* Port HV Electrical Substation & Transformers */}
        <group position={[104, 0.48, -4.5]}>
          <mesh position={[0, 0.08, 0]} receiveShadow>
            <boxGeometry args={[9.5, 0.16, 7.2]} />
            <meshStandardMaterial color="#94a3b8" roughness={0.85} />
          </mesh>
          {[-2.6, 0, 2.6].map((tx) => (
            <mesh key={tx} position={[tx, 0.95, 0]} castShadow>
              <boxGeometry args={[1.5, 1.6, 2.2]} />
              <meshStandardMaterial color="#64748b" metalness={0.45} roughness={0.5} />
            </mesh>
          ))}
        </group>
      </group>

      {/* Populated SEZ & Export Logistics Zone (East of Tank Farm: X=158..218, Z=-68..-12) */}
      <group
        name="Step2-SEZ-Logistics-Pad"
        onClick={(e) => {
          e.stopPropagation();
          onSelectSection('SEC-H');
        }}
      >
        <instancedMesh
          ref={sezShedWallRef}
          args={[undefined, undefined, sezShedPositions.length]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[12.5, 2.0, 9.6]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.68} />
        </instancedMesh>
        <instancedMesh
          ref={sezShedRoofRef}
          args={[undefined, undefined, sezShedPositions.length]}
        >
          <boxGeometry args={[13.2, 0.28, 10.2]} />
          <meshStandardMaterial color="#1d64b8" roughness={0.48} />
        </instancedMesh>
        <instancedMesh
          ref={sezBoxARef}
          args={[undefined, undefined, sezBoxesA.length]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[0.52, 0.34, 1.28]} />
          <meshStandardMaterial
            map={sezBoxPbrA.map}
            bumpMap={sezBoxPbrA.bumpMap}
            bumpScale={0.14}
            roughnessMap={sezBoxPbrA.roughnessMap}
            roughness={0.62}
          />
        </instancedMesh>
        <instancedMesh
          ref={sezBoxBRef}
          args={[undefined, undefined, sezBoxesB.length]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[0.52, 0.34, 1.28]} />
          <meshStandardMaterial
            map={sezBoxPbrB.map}
            bumpMap={sezBoxPbrB.bumpMap}
            bumpScale={0.14}
            roughnessMap={sezBoxPbrB.roughnessMap}
            roughness={0.62}
          />
        </instancedMesh>
        <instancedMesh ref={sezFenceRef} args={[undefined, undefined, sezFencePosts.length]}>
          <cylinderGeometry args={[0.04, 0.04, 0.9, 5]} />
          <meshStandardMaterial color="#64748b" metalness={0.5} roughness={0.45} />
        </instancedMesh>
      </group>

      {/* Populated JNPT Township (Apartments, Pitched-Roof Houses, Hospital & School, Neighborhood Parks) + Coastal Urban Horizon */}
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
          castShadow
          receiveShadow
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial map={residentialTex} roughness={0.78} />
        </instancedMesh>
        <instancedMesh
          ref={townHouseWallRef}
          args={[undefined, undefined, townHouses.length]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[3.4, 1.3, 3.0]} />
          <meshStandardMaterial color="#efe8dc" roughness={0.84} />
        </instancedMesh>
        <instancedMesh
          ref={townHouseRoofRef}
          args={[undefined, undefined, townHouses.length]}
        >
          <coneGeometry args={[2.75, 0.95, 4]} />
          <meshStandardMaterial roughness={0.76} />
        </instancedMesh>

        {/* JNPT Township School & Hospital Campus */}
        <group position={[88, 0.54, 191]}>
          <mesh position={[-5, 1.2, 0]} castShadow receiveShadow>
            <boxGeometry args={[7.2, 2.4, 5.2]} />
            <meshStandardMaterial map={residentialTex} color="#f8fafc" roughness={0.7} />
          </mesh>
          <mesh position={[-5, 2.48, 0]}>
            <boxGeometry args={[7.6, 0.18, 5.6]} />
            <meshStandardMaterial color="#1d4ed8" roughness={0.6} />
          </mesh>
          <mesh position={[5.5, 1.35, 0]} castShadow receiveShadow>
            <boxGeometry args={[7.6, 2.7, 5.4]} />
            <meshStandardMaterial map={residentialTex} color="#ffffff" roughness={0.68} />
          </mesh>
          <mesh position={[5.5, 2.78, 0]}>
            <boxGeometry args={[2.2, 0.14, 0.7]} />
            <meshStandardMaterial color="#dc2626" roughness={0.5} />
          </mesh>
          <mesh position={[5.5, 2.78, 0]}>
            <boxGeometry args={[0.7, 0.14, 2.2]} />
            <meshStandardMaterial color="#dc2626" roughness={0.5} />
          </mesh>
        </group>

        {/* SEZ Container Repair Workshop Shed */}
        <mesh position={[194, 1.35, -18]} castShadow receiveShadow>
          <boxGeometry args={[9.5, 1.6, 4.5]} />
          <meshStandardMaterial color="#1d4ed8" roughness={0.58} metalness={0.35} />
        </mesh>

        {/* Zone 4B Eco-Park & Stormwater Holding Ponds (East Buffer Basin) */}
        <group position={[232, 0.46, -36]}>
          <mesh position={[0, 0.04, -10]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <circleGeometry args={[6.4, 24]} />
            <meshStandardMaterial color="#185c73" roughness={0.22} metalness={0.35} />
          </mesh>
          <mesh position={[0, 0.04, 10]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <circleGeometry args={[5.4, 24]} />
            <meshStandardMaterial color="#1c6880" roughness={0.22} metalness={0.35} />
          </mesh>
        </group>
      </group>

      {/* Parked + Moving Passenger Cars & SUVs (Admin Plaza, Custom Office, Township, NH-4B/SH-54) */}
      <instancedMesh
        ref={parkedCarBodyRef}
        geometry={carBodyGeo}
        args={[undefined, undefined, parkedCars.length]}
        castShadow
      >
        <meshStandardMaterial roughness={0.38} metalness={0.42} />
      </instancedMesh>
      <instancedMesh
        ref={parkedCarGlassRef}
        geometry={carGlassGeo}
        args={[undefined, undefined, parkedCars.length]}
      >
        <meshStandardMaterial color="#0f172a" roughness={0.18} metalness={0.65} />
      </instancedMesh>
      <instancedMesh
        ref={movingCarBodyRef}
        geometry={carBodyGeo}
        args={[undefined, undefined, movingCarPaths.length]}
        castShadow
      >
        <meshStandardMaterial roughness={0.35} metalness={0.45} />
      </instancedMesh>
      <instancedMesh
        ref={movingCarGlassRef}
        geometry={carGlassGeo}
        args={[undefined, undefined, movingCarPaths.length]}
      >
        <meshStandardMaterial color="#0f172a" roughness={0.18} metalness={0.65} />
      </instancedMesh>
    </group>
  );
}
