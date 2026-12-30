import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore } from '../../../store/usePortStore';
import { WEATHER_PRESETS } from '../../../simulation/weatherConfig';
import {
  buildMergedGeometry,
  createGroundedTrunkGeo,
  createVolumetricCanopyGeo,
  type GeometryPart,
} from '../../../utils/geoHelpers';
import { NO_OP_RAYCAST } from '../sharedAssets';
import { attachWindSwayShader } from '../../../utils/windShader';
import {
  getMinCorridorDistXZ,
  getNorthPeninsulaShoreDist,
  isInsideNorthPeninsula,
  sampleGreenZoneHillWorldHeight,
  sampleNorthPeninsulaWorldY,
  sampleSouthCreekShoreZ,
} from '../base/JnpaBaseMap';
import {
  getFoliageCanopyPbrTextures,
  getLeafyCanopyBrightTexture,
  getMangroveBufferSignTexture,
  getPalmFrondBrightTexture,
  getQuayConcreteTextures,
  getTreeBarkPbrTextures,
  getVtsGateSignTexture,
  getVtsStationSignTexture,
  getZone2EcoReserveSignTexture,
} from '../../../utils/pbrTextures';

const _dummy = new THREE.Object3D();
const _col = new THREE.Color();

function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function fbmNoise2(x: number, y: number): number {
  const evalV = (px: number, py: number) => {
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    const fx = px - ix;
    const fy = py - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy);
    const b = hash2(ix + 1, iy);
    const c = hash2(ix, iy + 1);
    const d = hash2(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
  return evalV(x, y) * 0.65 + evalV(x * 2.15 + 7.3, y * 2.15 - 4.1) * 0.35;
}

const HILL_TRACK_WAYPOINTS: [number, number][] = [
  [95.5, 34.0],
  [100.8, 38.2],
  [108.5, 48.5],
  [118.5, 59.5],
  [128.5, 59.0],
  [135.6, 54.0],
];

// Two contoured hill-toe retaining-wall runs cleanly framing the service track gate opening at (100.8, 38.2)
const RETAINING_WALL_RUNS: [number, number][][] = [
  [
    [102.2, 68.5],
    [100.8, 56.0],
    [100.8, 40.6],
  ],
  [
    [100.8, 35.8],
    [101.6, 21.0],
    [106.5, 9.5],
    [119.5, 4.5],
    [142.0, 2.2],
  ],
];
const POND_CENTER_X = 109.5;
const POND_CENTER_Z = 77.5;

const VTS_CENTER_X = 142.0;
const VTS_CENTER_Z = 54.0;
const VTS_PAD_HALF_W = 6.4;
const VTS_PAD_HALF_D = 5.4;

function getHillY(wx: number, wz: number): number {
  return 0.42 + Math.max(0, sampleGreenZoneHillWorldHeight(wx, wz));
}

function distToPts2D(px: number, pz: number, pts: [number, number][]): number {
  let minD = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0];
    const az = pts[i][1];
    const bx = pts[i + 1][0];
    const bz = pts[i + 1][1];
    const vx = bx - ax;
    const vz = bz - az;
    const lenSq = vx * vx + vz * vz;
    const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq)) : 0;
    const d = Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
    if (d < minD) minD = d;
  }
  return minD;
}

/** Clear-zone guard excluding Elephanta ship channels, bridges, piers, rail ballast, Zone 3, Zone 5 & support driveways */
export function isClearOfPiersChannelsAndRoads(wx: number, wz: number): boolean {
  if (wx < -2.0 && wz > -96.0) return false;
  if (wx >= 76 && wx <= 155 && wz >= -75 && wz <= -6.5) return false;
  if (wx >= 80 && wx <= 125 && wz >= -12.5 && wz <= 5.5) return false;
  if (wx >= 154 && wx <= 224 && wz >= -72 && wz <= -8) return false;
  if (getMinCorridorDistXZ(wx, wz) < 8.7) return false;
  return true;
}

export function Step2GreenZoneAndMangroves() {
  const nightMode = usePortStore((s) => s.nightMode);
  const weatherMode = usePortStore((s) => s.weatherMode);
  const weatherAffectsOps = usePortStore((s) => s.weatherAffectsOps);
  const setSelectedEntity = usePortStore((s) => s.setSelectedEntity);
  const flyToPose = usePortStore((s) => s.flyToPose);

  const foliagePbr = useMemo(() => getFoliageCanopyPbrTextures(), []);
  const barkPbr = useMemo(() => getTreeBarkPbrTextures(), []);
  const canopyBrightTex = useMemo(() => getLeafyCanopyBrightTexture(), []);
  const palmBrightTex = useMemo(() => getPalmFrondBrightTexture(), []);
  const concretePbr = useMemo(() => getQuayConcreteTextures(false), []);
  const ecoReserveSignTex = useMemo(() => getZone2EcoReserveSignTexture(), []);
  const mangroveSignTex = useMemo(() => getMangroveBufferSignTexture(), []);
  const vtsSignTex = useMemo(() => getVtsStationSignTexture(), []);
  const vtsGateSignTex = useMemo(() => getVtsGateSignTexture(), []);

  const windUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uWind: { value: 0.25 },
      uDir: { value: new THREE.Vector2(1, 0) },
    }),
    []
  );

  const padY = useMemo(() => getHillY(VTS_CENTER_X, VTS_CENTER_Z), []);

  // Cached VTS Terrace, 4-Leg Lattice Tower, Detailed Shelter, MET Cage, SUV, Retaining Skirt, & Multi-Lobe Foliage Geometries
  const {
    banyanCrownGeo,
    neemCrownGeo,
    palmCrownGeo,
    palmTrunkGeo,
    treeTrunkGeo,
    shrubCrownGeo,
    tuftGeo,
    boulderGeo,
    propRootGeo,
    egretGeo,
    trackGeo,
    retainingWallGeo,
    garlandDrainGeo,
    vtsFoundationSkirtGeo,
    vtsTerraceSlabGeo,
    vtsFenceSteelGeo,
    vtsFenceMeshGeo,
    vtsTowerSilverGeo,
    vtsTowerRedGeo,
    vtsTowerYellowGeo,
    vtsShelterWhiteGeo,
    vtsShelterBlueGeo,
    vtsShelterDarkGeo,
    vtsShelterGlassGeo,
    vtsSolarGeo,
    vtsRadarBarGeo,
    vtsMetWhiteGeo,
    vtsSuvWhiteGeo,
    vtsSuvDarkGeo,
    boardwalkGeo,
    ecoParkGeo,
    terraceFencePosts,
    cornerBollards,
  } = useMemo(() => {
    // Organic Multi-Lobe 3D Tree Crowns with baked AO & grounded trunks
    const banyanCrown = createVolumetricCanopyGeo('banyan');
    const neemCrown = createVolumetricCanopyGeo('neem');
    const shrubCrown = createVolumetricCanopyGeo('shrub');

    const trunk = createGroundedTrunkGeo(0.11, 0.21, 1.95);

    // Curved segmented coastal coconut palm trunk reaching straight up into crown (y = 2.65!)
    const pSeg = new THREE.CylinderGeometry(0.08, 0.13, 1.0, 6);
    const palmTrunk = buildMergedGeometry([
      { geo: pSeg, pos: [0, 0.35, 0], rot: [0.04, 0, 0.05] },
      { geo: pSeg, pos: [0.05, 1.25, 0.04], rot: [0.08, 0, 0.08] },
      { geo: pSeg, pos: [0.13, 2.15, 0.10], rot: [0.11, 0, 0.10] },
    ]);
    pSeg.dispose();

    const fpParts: GeometryPart[] = [];
    const pf = new THREE.PlaneGeometry(1.95, 0.96);
    for (let i = 0; i < 7; i++) {
      const ang = (i / 7) * Math.PI * 2;
      fpParts.push({
        geo: pf,
        pos: [0.18 + Math.cos(ang) * 0.62, 2.68, 0.14 + Math.sin(ang) * 0.62],
        rot: [0.4, ang, 0.12],
      });
    }
    const palmCrown = buildMergedGeometry(fpParts);
    pf.dispose();

    // Grass / fern tuft
    const t1 = new THREE.PlaneGeometry(0.76, 0.68);
    const t2 = new THREE.PlaneGeometry(0.76, 0.68);
    const tuft = buildMergedGeometry([
      { geo: t1, pos: [0, 0.26, 0], rot: [0.14, 0.12, 0] },
      { geo: t2, pos: [0, 0.26, 0], rot: [-0.12, Math.PI / 2, 0] },
    ]);
    t1.dispose();
    t2.dispose();

    // Faceted Deccan basalt boulder outcrop
    const bld = new THREE.DodecahedronGeometry(0.85, 0);
    bld.scale(1.32, 0.72, 1.08);

    // Rhizophora prop-root cluster
    const rootLeg = new THREE.CylinderGeometry(0.032, 0.055, 1.15, 5);
    const rootParts: GeometryPart[] = [];
    [0, 1, 2, 3].forEach((k) => {
      const a = (k / 4) * Math.PI * 2 + 0.35;
      rootParts.push({
        geo: rootLeg,
        pos: [Math.cos(a) * 0.26, 0.36, Math.sin(a) * 0.26],
        rot: [Math.sin(a) * 0.48, 0, -Math.cos(a) * 0.48],
      });
    });
    const propRoot = buildMergedGeometry(rootParts);
    rootLeg.dispose();

    const eBody = new THREE.ConeGeometry(0.11, 0.38, 5);
    const eWing = new THREE.BoxGeometry(0.56, 0.03, 0.14);
    const egret = buildMergedGeometry([
      { geo: eBody, pos: [0, 0, 0], rot: [Math.PI / 2, 0, 0] },
      { geo: eWing, pos: [0, 0.04, 0] },
    ]);
    eBody.dispose();
    eWing.dispose();

    // Smooth 3.8m weathered contour service track hugging exact hill heightfield all the way to West Gate [135.6, 54.0]
    const curve = new THREE.CatmullRomCurve3(
      HILL_TRACK_WAYPOINTS.map(([x, z]) => new THREE.Vector3(x, getHillY(x, z), z)),
      false,
      'centripetal',
      0.4
    );
    const samples = 72;
    const trPositions: number[] = [];
    const trIndices: number[] = [];
    const tmpP = new THREE.Vector3();
    const tmpN = new THREE.Vector3();
    for (let i = 0; i <= samples; i++) {
      const u = i / samples;
      curve.getPointAt(u, tmpP);
      curve.getPointAt(Math.min(1, u + 0.015), tmpN);
      const dx = tmpN.x - tmpP.x;
      const dz = tmpN.z - tmpP.z;
      const len = Math.hypot(dx, dz) || 1;
      const rx = -dz / len;
      const rz = dx / len;
      const hw = u > 0.9 ? 1.45 : 1.1;
      const py =
        u < 0.08
          ? THREE.MathUtils.lerp(0.558, getHillY(tmpP.x, tmpP.z) + 0.08, u / 0.08)
          : u > 0.88
            ? THREE.MathUtils.lerp(getHillY(tmpP.x, tmpP.z) + 0.08, padY + 0.03, (u - 0.88) / 0.12)
            : getHillY(tmpP.x, tmpP.z) + 0.08;
      trPositions.push(tmpP.x - rx * hw, py, tmpP.z - rz * hw, tmpP.x + rx * hw, py, tmpP.z + rz * hw);
      if (i > 0) {
        const b = (i - 1) * 2;
        trIndices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    }
    const trackG = new THREE.BufferGeometry();
    trackG.setAttribute('position', new THREE.Float32BufferAttribute(trPositions, 3));
    trackG.setIndex(trIndices);
    trackG.computeVertexNormals();

    // Contoured Foothill Stone Retaining Walls & Garland Drain with Proper Gate Break Flanking Track Entry (100.8, 38.2)
    const wallParts: GeometryPart[] = [];
    const drainParts: GeometryPart[] = [];
    RETAINING_WALL_RUNS.forEach((run) => {
      for (let i = 0; i < run.length - 1; i++) {
        const [ax, az] = run[i];
        const [bx, bz] = run[i + 1];
        const dx = bx - ax;
        const dz = bz - az;
        const len = Math.hypot(dx, dz);
        const yaw = -Math.atan2(dz, dx);
        const mx = (ax + bx) * 0.5;
        const mz = (az + bz) * 0.5;
        const wBox = new THREE.BoxGeometry(len + 0.28, 2.55, 0.52);
        const dBox = new THREE.BoxGeometry(len + 0.28, 0.14, 0.58);
        wallParts.push({ geo: wBox, pos: [mx, 0.1, mz], rot: [0, yaw, 0] });
        drainParts.push({
          geo: dBox,
          pos: [mx - Math.sin(yaw) * 0.52, 0.48, mz - Math.cos(yaw) * 0.52],
          rot: [0, yaw, 0],
        });
        wBox.dispose();
        dBox.dispose();
      }
    });
    // Tapered Stone Gate Piers flanking the Service Track Break (deep-rooted -1.5m)
    const gatePierGeo = new THREE.BoxGeometry(0.68, 2.85, 0.68);
    wallParts.push(
      { geo: gatePierGeo, pos: [100.8, 0.25, 40.6] },
      { geo: gatePierGeo, pos: [100.8, 0.25, 35.8] }
    );
    gatePierGeo.dispose();
    const retainingWall = buildMergedGeometry(wallParts);
    const garlandDrain = buildMergedGeometry(drainParts);

    // 1. Deep Grounded Concrete Retaining Skirt & Poured Terrace Slab at (142, padY, 54)
    const skirtHeight = 7.4;
    const skirtBox = new THREE.BoxGeometry(VTS_PAD_HALF_W * 2 - 0.1, skirtHeight, VTS_PAD_HALF_D * 2 - 0.1);
    const batterButtress = new THREE.BoxGeometry(1.1, skirtHeight, 0.65);
    const skirtParts: GeometryPart[] = [{ geo: skirtBox, pos: [VTS_CENTER_X, padY - skirtHeight * 0.5 - 0.05, VTS_CENTER_Z] }];
    [-3.8, 0, 3.8].forEach((ox) => {
      skirtParts.push(
        { geo: batterButtress, pos: [VTS_CENTER_X + ox, padY - skirtHeight * 0.5, VTS_CENTER_Z + VTS_PAD_HALF_D] },
        { geo: batterButtress, pos: [VTS_CENTER_X + ox, padY - skirtHeight * 0.5, VTS_CENTER_Z - VTS_PAD_HALF_D] }
      );
    });
    const vtsFoundationSkirt = buildMergedGeometry(skirtParts);
    skirtBox.dispose();
    batterButtress.dispose();

    const slabTop = new THREE.BoxGeometry(VTS_PAD_HALF_W * 2, 0.24, VTS_PAD_HALF_D * 2);
    const sidewalkA = new THREE.BoxGeometry(9.6, 0.06, 1.35);
    const sidewalkB = new THREE.BoxGeometry(1.35, 0.06, 7.0);
    const curbEW = new THREE.BoxGeometry(VTS_PAD_HALF_W * 2 + 0.16, 0.22, 0.22);
    const curbNS = new THREE.BoxGeometry(0.22, 0.22, VTS_PAD_HALF_D * 2 + 0.16);
    const slabParts: GeometryPart[] = [
      { geo: slabTop, pos: [0, -0.06, 0] },
      { geo: sidewalkA, pos: [-0.2, 0.08, 2.2] },
      { geo: sidewalkB, pos: [0.4, 0.08, -0.4] },
      { geo: curbEW, pos: [0, 0.12, -VTS_PAD_HALF_D] },
      { geo: curbEW, pos: [0, 0.12, VTS_PAD_HALF_D] },
      { geo: curbNS, pos: [VTS_PAD_HALF_W, 0.12, 0] },
    ];
    const vtsTerraceSlab = buildMergedGeometry(slabParts);
    vtsTerraceSlab.translate(VTS_CENTER_X, padY, VTS_CENTER_Z);
    slabTop.dispose();
    sidewalkA.dispose();
    sidewalkB.dispose();
    curbEW.dispose();
    curbNS.dispose();

    // Security Fence Rails & Semi-transparent Chain-Link Panels + Posts list
    const fenceRailEW = new THREE.BoxGeometry(VTS_PAD_HALF_W * 2, 0.05, 0.05);
    const fenceRailNS = new THREE.BoxGeometry(0.05, 0.05, VTS_PAD_HALF_D * 2);
    const fenceMeshEW = new THREE.PlaneGeometry(VTS_PAD_HALF_W * 2, 1.25);
    const fenceMeshNS = new THREE.PlaneGeometry(VTS_PAD_HALF_D * 2, 1.25);
    const fSteelParts: GeometryPart[] = [
      { geo: fenceRailEW, pos: [0, 0.72, -VTS_PAD_HALF_D + 0.1] },
      { geo: fenceRailEW, pos: [0, 1.25, -VTS_PAD_HALF_D + 0.1] },
      { geo: fenceRailEW, pos: [0, 0.72, VTS_PAD_HALF_D - 0.1] },
      { geo: fenceRailEW, pos: [0, 1.25, VTS_PAD_HALF_D - 0.1] },
      { geo: fenceRailNS, pos: [VTS_PAD_HALF_W - 0.1, 0.72, 0] },
      { geo: fenceRailNS, pos: [VTS_PAD_HALF_W - 0.1, 1.25, 0] },
    ];
    const fMeshParts: GeometryPart[] = [
      { geo: fenceMeshEW, pos: [0, 0.72, -VTS_PAD_HALF_D + 0.1] },
      { geo: fenceMeshEW, pos: [0, 0.72, VTS_PAD_HALF_D - 0.1] },
      { geo: fenceMeshNS, pos: [VTS_PAD_HALF_W - 0.1, 0.72, 0], rot: [0, Math.PI / 2, 0] },
    ];
    const vtsFenceSteel = buildMergedGeometry(fSteelParts);
    const vtsFenceMesh = buildMergedGeometry(fMeshParts);
    vtsFenceSteel.translate(VTS_CENTER_X, padY, VTS_CENTER_Z);
    vtsFenceMesh.translate(VTS_CENTER_X, padY, VTS_CENTER_Z);
    fenceRailEW.dispose();
    fenceRailNS.dispose();
    fenceMeshEW.dispose();
    fenceMeshNS.dispose();

    const fPosts: [number, number, number][] = [];
    for (let x = -VTS_PAD_HALF_W + 0.2; x <= VTS_PAD_HALF_W - 0.2; x += 2.0) {
      fPosts.push([VTS_CENTER_X + x, padY + 0.7, VTS_CENTER_Z - VTS_PAD_HALF_D + 0.1]);
      fPosts.push([VTS_CENTER_X + x, padY + 0.7, VTS_CENTER_Z + VTS_PAD_HALF_D - 0.1]);
    }
    for (let z = -VTS_PAD_HALF_D + 1.4; z <= VTS_PAD_HALF_D - 1.4; z += 2.0) {
      fPosts.push([VTS_CENTER_X + VTS_PAD_HALF_W - 0.1, padY + 0.7, VTS_CENTER_Z + z]);
    }

    const cBollards: [number, number, number][] = [
      [VTS_CENTER_X - VTS_PAD_HALF_W + 0.28, padY + 0.38, VTS_CENTER_Z - VTS_PAD_HALF_D + 0.28],
      [VTS_CENTER_X + VTS_PAD_HALF_W - 0.28, padY + 0.38, VTS_CENTER_Z - VTS_PAD_HALF_D + 0.28],
      [VTS_CENTER_X - VTS_PAD_HALF_W + 0.28, padY + 0.38, VTS_CENTER_Z + VTS_PAD_HALF_D - 0.28],
      [VTS_CENTER_X + VTS_PAD_HALF_W - 0.28, padY + 0.38, VTS_CENTER_Z + VTS_PAD_HALF_D - 0.28],
    ];

    // 2. Tapered 4-Leg Galvanized Steel Lattice VTS Radar Tower at (VTS_CENTER_X + 2.8, padY, VTS_CENTER_Z - 1.2)
    const tx = VTS_CENTER_X + 2.8;
    const tz = VTS_CENTER_Z - 1.2;
    const towerH = 12.2;
    const baseHalf = 1.05;
    const topHalf = 0.42;
    const tSil: GeometryPart[] = [];
    const tRed: GeometryPart[] = [];
    const tYel: GeometryPart[] = [];

    const up = new THREE.Vector3(0, 1, 0);
    const tmpDir = new THREE.Vector3();
    const tmpQuat = new THREE.Quaternion();
    const tmpEul = new THREE.Euler();

    const addStrut = (
      list: GeometryPart[],
      ax: number,
      ay: number,
      az: number,
      bx: number,
      by: number,
      bz: number,
      r: number
    ) => {
      const dx = bx - ax;
      const dy = by - ay;
      const dz = bz - az;
      const len = Math.hypot(dx, dy, dz);
      if (len < 1e-4) return;
      tmpDir.set(dx, dy, dz).normalize();
      tmpQuat.setFromUnitVectors(up, tmpDir);
      tmpEul.setFromQuaternion(tmpQuat);
      const cg = new THREE.CylinderGeometry(r, r, len, 6);
      list.push({ geo: cg, pos: [(ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5], rot: [tmpEul.x, tmpEul.y, tmpEul.z] });
    };

    const corners: [number, number][] = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    // 4 Concrete pier footings & base-plates
    const pierF = new THREE.BoxGeometry(0.45, 0.42, 0.45);
    corners.forEach(([sx, sz]) => {
      tSil.push({ geo: pierF, pos: [sx * baseHalf, 0.21, sz * baseHalf] });
    });
    pierF.dispose();

    // 6 Tapered Lattice Bays with Horizontal Girders & Continuous Diagonal X-Bracing
    const bays = 6;
    const bayH = towerH / bays;
    for (let b = 0; b < bays; b++) {
      const y0 = 0.25 + b * bayH;
      const y1 = 0.25 + (b + 1) * bayH;
      const hw0 = THREE.MathUtils.lerp(baseHalf, topHalf, b / bays);
      const hw1 = THREE.MathUtils.lerp(baseHalf, topHalf, (b + 1) / bays);
      const tgtList = b >= 3 && b % 2 === 1 ? tRed : tSil;

      for (let c = 0; c < 4; c++) {
        const [sx, sz] = corners[c];
        const [nx, nz] = corners[(c + 1) % 4];
        // Main corner leg
        addStrut(tgtList, sx * hw0, y0, sz * hw0, sx * hw1, y1, sz * hw1, 0.068);
        // Horizontal girder
        addStrut(tgtList, sx * hw1, y1, sz * hw1, nx * hw1, y1, nz * hw1, 0.042);
        // Diagonal X-brace
        addStrut(tSil, sx * hw0, y0, sz * hw0, nx * hw1, y1, nz * hw1, 0.028);
        addStrut(tSil, nx * hw0, y0, nz * hw0, sx * hw1, y1, sz * hw1, 0.028);
      }
    }

    // 2 Service Platforms with Yellow Handrails + Internal Ladder + Safety Hoops
    const platGeo = new THREE.BoxGeometry(1.5, 0.09, 1.5);
    const hoopGeo = new THREE.TorusGeometry(0.24, 0.02, 5, 10);
    const railTopBar = new THREE.BoxGeometry(1.56, 0.05, 0.05);
    const railSideBar = new THREE.BoxGeometry(0.05, 0.05, 1.56);
    [6.4, towerH + 0.25].forEach((py, idx) => {
      const sc = idx === 0 ? 1.0 : 0.85;
      tSil.push({ geo: platGeo, pos: [0, py, 0], scale: [sc, 1, sc] });
      tYel.push(
        { geo: railTopBar, pos: [0, py + 0.65, -0.75 * sc], scale: [sc, 1, 1] },
        { geo: railTopBar, pos: [0, py + 0.65, 0.75 * sc], scale: [sc, 1, 1] },
        { geo: railSideBar, pos: [-0.75 * sc, py + 0.65, 0], scale: [1, 1, sc] },
        { geo: railSideBar, pos: [0.75 * sc, py + 0.65, 0], scale: [1, 1, sc] }
      );
    });
    for (let ly = 1.2; ly <= towerH; ly += 1.4) {
      tYel.push({ geo: hoopGeo, pos: [0, ly, 0.28], rot: [Math.PI / 2, 0, 0] });
    }
    addStrut(tYel, -0.14, 0.3, 0.28, -0.14, towerH + 0.25, 0.28, 0.024);
    addStrut(tYel, 0.14, 0.3, 0.28, 0.14, towerH + 0.25, 0.28, 0.024);
    platGeo.dispose();
    hoopGeo.dispose();
    railTopBar.dispose();
    railSideBar.dispose();

    // Crown Transceiver Housing, 3 Microwave Drum Dishes, 4 VHF/AIS Whip Antennas, Twin Lightning Rod & Cable Tray
    const transceiver = new THREE.CylinderGeometry(0.32, 0.36, 0.65, 12);
    const dishDrum = new THREE.CylinderGeometry(0.38, 0.38, 0.22, 12);
    const whip = new THREE.CylinderGeometry(0.016, 0.024, 1.55, 6);
    const cableTray = new THREE.BoxGeometry(3.8, 0.14, 0.38);
    tSil.push(
      { geo: transceiver, pos: [0, towerH + 0.62, 0] },
      { geo: dishDrum, pos: [-0.68, towerH - 1.2, 0.1], rot: [0, 0, Math.PI / 2] },
      { geo: dishDrum, pos: [0.68, towerH - 2.1, 0.25], rot: [0, 0.4, Math.PI / 2] },
      { geo: dishDrum, pos: [0.1, towerH - 1.6, 0.72], rot: [Math.PI / 2, 0, 0] },
      { geo: whip, pos: [-0.55, towerH + 1.0, -0.55] },
      { geo: whip, pos: [0.55, towerH + 1.0, -0.55] },
      { geo: whip, pos: [-0.55, towerH + 1.0, 0.55] },
      { geo: whip, pos: [0.55, towerH + 1.0, 0.55] },
      { geo: cableTray, pos: [-2.1, 1.45, 1.15], rot: [0, 0.22, 0] }
    );
    transceiver.dispose();
    dishDrum.dispose();
    whip.dispose();
    cableTray.dispose();

    const vtsTowerSilver = buildMergedGeometry(tSil);
    const vtsTowerRed = buildMergedGeometry(tRed);
    const vtsTowerYellow = buildMergedGeometry(tYel);
    vtsTowerSilver.translate(tx, padY, tz);
    vtsTowerRed.translate(tx, padY, tz);
    vtsTowerYellow.translate(tx, padY, tz);
    [tSil, tRed, tYel].forEach((arr) => arr.forEach((p) => p.geo.dispose()));

    // Sculpted Harbour X-Band Radar Waveguide Bar
    const radarBody = new THREE.BoxGeometry(2.6, 0.24, 0.34);
    const radarCap = new THREE.BoxGeometry(2.66, 0.08, 0.16);
    const vtsRadarBar = buildMergedGeometry([
      { geo: radarBody, pos: [0, 0, 0] },
      { geo: radarCap, pos: [0, 0.12, 0] },
    ]);
    radarBody.dispose();
    radarCap.dispose();

    // 3. Detailed JNPA VTS & MET Station Shelter at (VTS_CENTER_X - 2.2, padY, VTS_CENTER_Z + 0.3)
    const sx = VTS_CENTER_X - 2.2;
    const sz = VTS_CENTER_Z + 0.3;
    const shWhite: GeometryPart[] = [];
    const shBlue: GeometryPart[] = [];
    const shDark: GeometryPart[] = [];
    const shGlass: GeometryPart[] = [];
    const shSol: GeometryPart[] = [];

    const shCore = new THREE.BoxGeometry(4.2, 2.35, 3.3);
    const shRoof = new THREE.BoxGeometry(4.55, 0.22, 3.65);
    const shPlinth = new THREE.BoxGeometry(4.28, 0.42, 3.38);
    const shSteps = new THREE.BoxGeometry(1.15, 0.22, 0.65);
    const shHood = new THREE.BoxGeometry(1.3, 0.1, 0.72);
    const shDoor = new THREE.BoxGeometry(0.9, 1.75, 0.08);
    const shWinSide = new THREE.BoxGeometry(4.24, 0.52, 1.65);
    const shWinFront = new THREE.BoxGeometry(1.45, 0.52, 3.34);
    const shAc = new THREE.BoxGeometry(0.45, 0.52, 0.62);
    const shSolPanel = new THREE.BoxGeometry(1.65, 0.08, 1.25);
    const downspout = new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6);

    shWhite.push(
      { geo: shCore, pos: [0, 1.25, 0] },
      { geo: shRoof, pos: [0, 2.5, 0] },
      { geo: shSteps, pos: [0.2, 0.11, 1.95] },
      { geo: shAc, pos: [-2.28, 1.55, -0.5] },
      { geo: shAc, pos: [-2.28, 1.55, 0.55] }
    );
    shBlue.push(
      { geo: shPlinth, pos: [0, 0.28, 0] },
      { geo: shHood, pos: [0.2, 2.1, 1.95] }
    );
    shDark.push(
      { geo: shDoor, pos: [0.2, 1.05, 1.67] },
      { geo: downspout, pos: [-2.12, 1.25, 1.62] }
    );
    shGlass.push(
      { geo: shWinSide, pos: [0, 1.48, -0.35] },
      { geo: shWinFront, pos: [-1.05, 1.48, 0] }
    );
    shSol.push(
      { geo: shSolPanel, pos: [-1.0, 2.74, -0.2], rot: [0.24, 0, 0] },
      { geo: shSolPanel, pos: [1.0, 2.74, -0.2], rot: [0.24, 0, 0] }
    );
    shCore.dispose();
    shRoof.dispose();
    shPlinth.dispose();
    shSteps.dispose();
    shHood.dispose();
    shDoor.dispose();
    shWinSide.dispose();
    shWinFront.dispose();
    shAc.dispose();
    shSolPanel.dispose();
    downspout.dispose();

    // Fenced Meteorological Instrument Enclosure at (VTS_CENTER_X - 4.0, padY, VTS_CENTER_Z + 3.2)
    const metX = VTS_CENTER_X - 4.0;
    const metZ = VTS_CENTER_Z + 3.2;
    const metPole = new THREE.CylinderGeometry(0.04, 0.06, 3.2, 6);
    const stevenson = new THREE.BoxGeometry(0.58, 0.62, 0.48);
    const metStand = new THREE.BoxGeometry(0.18, 0.85, 0.18);
    const rainGauge = new THREE.CylinderGeometry(0.14, 0.14, 0.55, 10);
    const metFence = new THREE.BoxGeometry(2.4, 0.06, 2.2);
    const vtsMetParts: GeometryPart[] = [
      { geo: metPole, pos: [metX, padY + 1.6, metZ] },
      { geo: metStand, pos: [metX - 0.8, padY + 0.42, metZ - 0.4] },
      { geo: stevenson, pos: [metX - 0.8, padY + 1.05, metZ - 0.4] },
      { geo: rainGauge, pos: [metX + 0.75, padY + 0.35, metZ + 0.45] },
      { geo: metFence, pos: [metX, padY + 0.65, metZ] },
    ];
    const vtsMetWhite = buildMergedGeometry(vtsMetParts);
    metPole.dispose();
    stevenson.dispose();
    metStand.dispose();
    rainGauge.dispose();
    metFence.dispose();

    const vtsShelterWhite = buildMergedGeometry(shWhite);
    const vtsShelterBlue = buildMergedGeometry(shBlue);
    const vtsShelterDark = buildMergedGeometry(shDark);
    const vtsShelterGlass = buildMergedGeometry(shGlass);
    const vtsSolar = buildMergedGeometry(shSol);
    [vtsShelterWhite, vtsShelterBlue, vtsShelterDark, vtsShelterGlass, vtsSolar].forEach((g) => g.translate(sx, padY, sz));
    shWhite.forEach((p) => p.geo.dispose());
    shBlue.forEach((p) => p.geo.dispose());
    shDark.forEach((p) => p.geo.dispose());
    shGlass.forEach((p) => p.geo.dispose());
    shSol.forEach((p) => p.geo.dispose());

    // Parked JNPA Maintenance SUV inside Gate (VTS_CENTER_X - 4.3, padY + 0.12, VTS_CENTER_Z + 1.5)
    const suvBody = new THREE.BoxGeometry(0.68, 0.44, 1.38);
    const suvGlass = new THREE.BoxGeometry(0.6, 0.24, 0.78);
    const suvTire = new THREE.CylinderGeometry(0.16, 0.16, 0.12, 10);
    const vtsSuvWhite = buildMergedGeometry([{ geo: suvBody, pos: [0, 0.3, 0] }]);
    const vtsSuvDark = buildMergedGeometry([
      { geo: suvGlass, pos: [0, 0.62, -0.05] },
      { geo: suvTire, pos: [-0.36, 0.16, 0.42], rot: [0, 0, Math.PI / 2] },
      { geo: suvTire, pos: [0.36, 0.16, 0.42], rot: [0, 0, Math.PI / 2] },
      { geo: suvTire, pos: [-0.36, 0.16, -0.42], rot: [0, 0, Math.PI / 2] },
      { geo: suvTire, pos: [0.36, 0.16, -0.42], rot: [0, 0, Math.PI / 2] },
    ]);
    vtsSuvWhite.translate(VTS_CENTER_X - 4.3, padY + 0.08, VTS_CENTER_Z + 1.6);
    vtsSuvDark.translate(VTS_CENTER_X - 4.3, padY + 0.08, VTS_CENTER_Z + 1.6);
    suvBody.dispose();
    suvGlass.dispose();
    suvTire.dispose();

    // Sheltered Nhava Creek Timber Eco-Boardwalk
    const bwParts: GeometryPart[] = [];
    const bwDeck = new THREE.BoxGeometry(12.5, 0.16, 2.2);
    const bwPost = new THREE.CylinderGeometry(0.08, 0.09, 1.35, 6);
    const bwRail = new THREE.BoxGeometry(12.5, 0.08, 0.08);
    bwParts.push(
      { geo: bwDeck, pos: [24, 0.72, -81.5] },
      { geo: bwRail, pos: [24, 1.35, -82.5] },
      { geo: bwRail, pos: [24, 1.35, -80.5] }
    );
    for (let x = 18; x <= 30; x += 2.4) {
      bwParts.push({ geo: bwPost, pos: [x, 0.55, -82.5] }, { geo: bwPost, pos: [x, 0.55, -80.5] });
    }
    const boardwalk = buildMergedGeometry(bwParts);
    bwDeck.dispose();
    bwPost.dispose();
    bwRail.dispose();

    const bench = new THREE.BoxGeometry(1.5, 0.42, 0.52);
    const ecoPark = buildMergedGeometry([
      { geo: bench, pos: [66.0, 0.76, 82.0] },
      { geo: bench, pos: [68.0, 0.76, 76.0] },
      { geo: bench, pos: [72.0, 0.76, 88.0] },
    ]);
    bench.dispose();

    return {
      banyanCrownGeo: banyanCrown,
      neemCrownGeo: neemCrown,
      palmCrownGeo: palmCrown,
      palmTrunkGeo: palmTrunk,
      treeTrunkGeo: trunk,
      shrubCrownGeo: shrubCrown,
      tuftGeo: tuft,
      boulderGeo: bld,
      propRootGeo: propRoot,
      egretGeo: egret,
      trackGeo: trackG,
      retainingWallGeo: retainingWall,
      garlandDrainGeo: garlandDrain,
      vtsFoundationSkirtGeo: vtsFoundationSkirt,
      vtsTerraceSlabGeo: vtsTerraceSlab,
      vtsFenceSteelGeo: vtsFenceSteel,
      vtsFenceMeshGeo: vtsFenceMesh,
      vtsTowerSilverGeo: vtsTowerSilver,
      vtsTowerRedGeo: vtsTowerRed,
      vtsTowerYellowGeo: vtsTowerYellow,
      vtsShelterWhiteGeo: vtsShelterWhite,
      vtsShelterBlueGeo: vtsShelterBlue,
      vtsShelterDarkGeo: vtsShelterDark,
      vtsShelterGlassGeo: vtsShelterGlass,
      vtsSolarGeo: vtsSolar,
      vtsRadarBarGeo: vtsRadarBar,
      vtsMetWhiteGeo: vtsMetWhite,
      vtsSuvWhiteGeo: vtsSuvWhite,
      vtsSuvDarkGeo: vtsSuvDark,
      boardwalkGeo: boardwalk,
      ecoParkGeo: ecoPark,
      terraceFencePosts: fPosts,
      cornerBollards: cBollards,
    };
  }, [padY]);

  // Build Dense Multi-Tier FBM-Clustered Konkan Forest (zero crownless trunks, 3.5m clear buffer around VTS terrace!)
  const {
    banyans,
    neems,
    palms,
    shrubs,
    tufts,
    boulders,
    mangroveTrees,
    peninsulaBanyans,
    peninsulaNeems,
    peninsulaShrubs,
    marshReeds,
    trackPosts,
    solarbots,
    egretPaths,
  } = useMemo(() => {
    type HillTreeSpec = {
      pos: [number, number, number];
      sXZ: number;
      sY: number;
      rotY: number;
      tiltX: number;
      tiltZ: number;
      col: string;
    };
    const bList: HillTreeSpec[] = [];
    const nList: HillTreeSpec[] = [];
    const pList: { pos: [number, number, number]; s: number; rotY: number; col: string }[] = [];
    const shList: { pos: [number, number, number]; s: number; rotY: number; col: string }[] = [];
    const tfList: { pos: [number, number, number]; s: number; rotY: number; col: string }[] = [];
    const bldList: { pos: [number, number, number]; s: number; rot: [number, number, number] }[] = [];

    const banyanPalette = ['#2e6133', '#3c7138', '#4d803e', '#5d7c42', '#376736'];
    const neemPalette = ['#3b6e37', '#4e7e3e', '#608643', '#49753c', '#985c3c'];
    const palmPalette = ['#367239', '#4f8440', '#447a3c'];
    const shrubPalette = ['#386532', '#4b783b', '#5e8343', '#2e592d'];

    const isClearHillFeature = (wx: number, wz: number): boolean => {
      if (!isClearOfPiersChannelsAndRoads(wx, wz)) return false;
      if (
        Math.abs(wx - VTS_CENTER_X) < VTS_PAD_HALF_W + 3.2 &&
        Math.abs(wz - VTS_CENTER_Z) < VTS_PAD_HALF_D + 3.2
      ) {
        return false;
      }
      if (Math.hypot(wx - POND_CENTER_X, wz - POND_CENTER_Z) < 7.2) return false;
      if (distToPts2D(wx, wz, HILL_TRACK_WAYPOINTS) < 2.1) return false;
      for (const run of RETAINING_WALL_RUNS) {
        if (distToPts2D(wx, wz, run) < 1.5) return false;
      }
      if (Math.hypot(wx - 99.5, wz - 48.0) < 3.4) return false;
      return true;
    };

    // 1. Full-Coverage ZONE 2 Konkan Forest + Foothill Buffer Belts (Golden-angle stratified scatter so ZERO half-bald edges occur!)
    const treeSamples = 2100;
    for (let i = 0; i < treeSamples; i++) {
      // Shuffled low-discrepancy coverage across FULL hill bounding box (X: 76..212, Z: -16..132)
      const u = ((i * 0.61803398875) % 1);
      const v = (i + 0.5) / treeSamples;
      const wx = 78 + u * 134 + (hash2(i * 1.37, 4.1) - 0.5) * 2.4;
      const wz = -14 + v * 144 + (hash2(i * 2.71, 7.9) - 0.5) * 2.4;
      const h = sampleGreenZoneHillWorldHeight(wx, wz);

      // Cover hill slopes (h >= 0.08) + bare buffer zones (foothill roadside/Tank Farm north-east verge & north rail berm)
      const inBufferBelt =
        (wx >= 99 && wx <= 162 && wz >= -12 && wz <= 14) ||
        (wx >= 80 && wx <= 90 && wz >= 6 && wz <= 52);
      if (h < 0.08 && !inBufferBelt) continue;
      if (!isClearHillFeature(wx, wz)) continue;

      const groundY = Math.max(0.56, 0.42 + Math.max(0, h));
      const wy = groundY - 0.16;
      const pick = hash2(wx * 0.37, wz * 0.53);
      if (pick < 0.43 && bList.length < 340) {
        bList.push({
          pos: [wx, wy, wz],
          sXZ: 0.82 + hash2(i, 9.1) * 0.74,
          sY: 0.84 + hash2(i, 14.3) * 0.68,
          rotY: hash2(i, 3.1) * Math.PI * 2,
          tiltX: (hash2(i, 17.1) - 0.5) * 0.11,
          tiltZ: (hash2(i, 19.3) - 0.5) * 0.11,
          col: banyanPalette[i % banyanPalette.length],
        });
      } else if (pick < 0.86 && nList.length < 300) {
        const isBlossom = i % 17 === 0;
        nList.push({
          pos: [wx, wy, wz],
          sXZ: 0.80 + hash2(i, 11.2) * 0.70,
          sY: 0.84 + hash2(i, 6.4) * 0.72,
          rotY: hash2(i, 7.2) * Math.PI * 2,
          tiltX: (hash2(i, 21.7) - 0.5) * 0.11,
          tiltZ: (hash2(i, 23.1) - 0.5) * 0.11,
          col: isBlossom ? neemPalette[4] : neemPalette[i % 4],
        });
      } else if (h < 4.2 && pList.length < 105) {
        pList.push({
          pos: [wx, wy, wz],
          s: 0.92 + hash2(i, 5.5) * 0.48,
          rotY: hash2(i, 2.8) * Math.PI * 2,
          col: palmPalette[i % palmPalette.length],
        });
      }

      if (h > 2.4 && i % 11 === 0 && bldList.length < 80) {
        bldList.push({
          pos: [wx, wy + 0.25, wz],
          s: 0.75 + hash2(i, 19.3) * 1.05,
          rot: [hash2(i, 1.1) * 0.6, hash2(i, 2.2) * Math.PI, hash2(i, 3.3) * 0.5],
        });
      }
    }

    // Ring retention pond banks cleanly with coastal palms & basalt bank boulders
    for (let k = 0; k < 22; k++) {
      const ang = (k / 22) * Math.PI * 2;
      const rad = 6.2 + Math.sin(ang * 2.0 + 0.6) * 0.85;
      const bx = POND_CENTER_X + Math.cos(ang) * rad;
      const bz = POND_CENTER_Z + Math.sin(ang) * (rad * 0.78);
      if (bldList.length < 105) {
        bldList.push({
          pos: [bx, 0.52, bz],
          s: 0.58 + (k % 3) * 0.16,
          rot: [0.2 * k, ang, 0.15 * k],
        });
      }
      if (k % 3 === 0 && pList.length < 115 && isClearOfPiersChannelsAndRoads(bx + 1.2, bz + 1.2)) {
        pList.push({
          pos: [bx + Math.cos(ang) * 1.4, 0.46, bz + Math.sin(ang) * 1.4],
          s: 0.96,
          rotY: ang,
          col: palmPalette[k % palmPalette.length],
        });
      }
    }

    // Tier 2 Dense Tropical Shrubs (~780 instances across full hill + foothills + pond banks + driveways)
    for (let i = 0; i < 1400; i++) {
      const u = ((i * 0.7548776662) % 1);
      const v = (i + 0.5) / 1400;
      const wx = 78 + u * 134;
      const wz = -14 + v * 144;
      const h = sampleGreenZoneHillWorldHeight(wx, wz);
      const nearBuffer = (wx >= 99 && wx <= 162 && wz >= -12 && wz <= 14) || Math.hypot(wx - POND_CENTER_X, wz - POND_CENTER_Z) < 10.5;
      if (h < 0.04 && !nearBuffer) continue;
      if (!isClearHillFeature(wx, wz)) continue;
      if (shList.length >= 520) break;
      shList.push({
        pos: [wx, Math.max(0.54, 0.42 + Math.max(0, h) - 0.14), wz],
        s: 0.78 + hash2(i, 4.4) * 0.74,
        rotY: hash2(i, 8.8) * Math.PI * 2,
        col: shrubPalette[i % shrubPalette.length],
      });
    }

    // Tier 3 Grass Tussocks & Pond Shoreline Reeds (~850 instances)
    for (let i = 0; i < 1400; i++) {
      const isPondReed = i < 84;
      const ang = i * 0.36;
      const pondR = 5.4 + Math.sin(ang * 2.0 + 0.6) * 0.8 + (i % 3) * 0.42;
      const u = ((i * 0.38196601125) % 1);
      const v = (i + 0.5) / 1400;
      const wx = isPondReed ? POND_CENTER_X + Math.cos(ang) * pondR : 78 + u * 134;
      const wz = isPondReed ? POND_CENTER_Z + Math.sin(ang) * (pondR * 0.78) : -14 + v * 144;
      const h = isPondReed ? 0.12 : Math.max(0, sampleGreenZoneHillWorldHeight(wx, wz));
      if (!isPondReed && (h < 0.03 || !isClearHillFeature(wx, wz))) continue;
      if (tfList.length >= 520) break;
      tfList.push({
        pos: [wx, isPondReed ? 0.52 : 0.42 + h - 0.06, wz],
        s: 0.82 + hash2(i, 12.1) * 0.65,
        rotY: hash2(i, 5.2) * Math.PI * 2,
        col: i % 2 === 0 ? '#5c8a3e' : '#6c9848',
      });
    }

    // Yellow reflective curve delineator posts strictly along service track shoulders (none under pad corners!)
    const tPosts: [number, number, number][] = [];
    for (let i = 0; i < HILL_TRACK_WAYPOINTS.length - 2; i++) {
      const [ax, az] = HILL_TRACK_WAYPOINTS[i];
      const [bx, bz] = HILL_TRACK_WAYPOINTS[i + 1];
      for (let f = 0.25; f <= 0.75; f += 0.5) {
        const px = THREE.MathUtils.lerp(ax, bx, f);
        const pz = THREE.MathUtils.lerp(az, bz, f);
        tPosts.push([px + 1.15, getHillY(px, pz) + 0.36, pz]);
      }
    }

    // 2. ZONE 8 Nhava Creek & Upper-Left Mangrove Peninsula (Organic Multi-Cluster Forest)
    type TreeSpec = {
      pos: [number, number, number];
      sXZ: number;
      sY: number;
      rotY: number;
      tiltX: number;
      tiltZ: number;
      col: string;
    };
    const mangList: TreeSpec[] = [];
    const penBanyanList: TreeSpec[] = [];
    const penNeemList: TreeSpec[] = [];
    const penShrubList: { pos: [number, number, number]; s: number; rotY: number; col: string }[] = [];
    const reedList: { pos: [number, number, number]; s: number; rotY: number; col: string }[] = [];

    const mangPalette = ['#235235', '#2f633b', '#3c7143', '#497a47'];
    const penBanyanPalette = ['#265031', '#336038', '#416f40', '#4d7845'];
    const penNeemPalette = ['#2c5634', '#39663c', '#487443', '#557d47'];
    const penShrubPalette = ['#2b4f2e', '#385e36', '#466a3d', '#315632'];

    // Stratified golden-angle Poisson-like sampling across the entire visible peninsula (-58..244, -242..-80)
    const penSamples = 2900;
    for (let i = 0; i < penSamples; i++) {
      const u = (i * 0.61803398875) % 1;
      const v = (i + 0.5) / penSamples;
      const wx = -58 + u * 302 + (hash2(i * 1.43, 5.7) - 0.5) * 3.1;
      const wz = -242 + v * 162 + (hash2(i * 2.81, 8.3) - 0.5) * 3.1;

      if (!isClearOfPiersChannelsAndRoads(wx, wz)) continue;
      if (Math.hypot(wx - 24, wz + 81.5) < 5.5) continue;

      const onNorthPeninsula = isInsideNorthPeninsula(wx, wz, 2.2);
      const southShore = sampleSouthCreekShoreZ(wx);
      const inSouthCove =
        (wx >= 6 && wx <= 56 && wz <= -77.5 && wz >= southShore - 1.5) ||
        (wx >= 92 && wx <= 158 && wz <= -77.5 && wz >= southShore - 1.5);

      if (!onNorthPeninsula && !inSouthCove) continue;

      const shoreDist = onNorthPeninsula ? getNorthPeninsulaShoreDist(wx, wz) : 1.5;
      // Multi-scale FBM clump modulation creates natural dense groves & small clearings
      const clump = fbmNoise2(wx * 0.052 + 1.8, wz * 0.052 - 3.4);
      const detailVar = hash2(wx * 0.71, wz * 0.63);
      const groundY = onNorthPeninsula ? sampleNorthPeninsulaWorldY(wx, wz) - 0.14 : 0.24;

      // Dense Rhizophora mangrove clusters along the tidal edge (shoreDist < 14) + south coves
      if ((!onNorthPeninsula || shoreDist < 14.0) && mangList.length < 400) {
        if (clump > 0.30 || shoreDist < 6.5) {
          mangList.push({
            pos: [wx, groundY, wz],
            sXZ: 0.80 + hash2(i, 5.1) * 0.80,
            sY: 0.80 + hash2(i, 9.7) * 0.80,
            rotY: hash2(i, 2.3) * Math.PI * 2,
            tiltX: (hash2(i, 17.1) - 0.5) * 0.14,
            tiltZ: (hash2(i, 19.3) - 0.5) * 0.14,
            col: mangPalette[Math.floor(detailVar * 97) % mangPalette.length],
          });
        }
        if (reedList.length < 180 && shoreDist < 8.5 && i % 2 === 0) {
          reedList.push({
            pos: [wx + (hash2(i, 21.1) - 0.5) * 1.4, groundY + 0.04, wz + (hash2(i, 23.7) - 0.5) * 1.4],
            s: 0.75 + hash2(i, 13.3) * 0.62,
            rotY: hash2(i, 6.6) * Math.PI * 2,
            col: i % 3 === 0 ? '#3f7644' : '#4d824b',
          });
        }
      }

      // Inland mixed coastal forest filling the entire rear peninsula & breaking up the back edge
      if (onNorthPeninsula && shoreDist >= 7.5) {
        if (clump < 0.29) {
          // Occasional low coastal shrub inside small clearings
          if (penShrubList.length < 300 && detailVar > 0.45) {
            penShrubList.push({
              pos: [wx, groundY - 0.08, wz],
              s: 0.78 + hash2(i, 31.4) * 0.74,
              rotY: hash2(i, 29.1) * Math.PI * 2,
              col: penShrubPalette[i % penShrubPalette.length],
            });
          }
          continue;
        }

        if (detailVar < 0.48 && penBanyanList.length < 240) {
          penBanyanList.push({
            pos: [wx, groundY, wz],
            sXZ: 0.82 + hash2(i, 41.2) * 0.80,
            sY: 0.82 + hash2(i, 43.8) * 0.78,
            rotY: hash2(i, 47.1) * Math.PI * 2,
            tiltX: (hash2(i, 51.3) - 0.5) * 0.13,
            tiltZ: (hash2(i, 53.9) - 0.5) * 0.13,
            col: penBanyanPalette[i % penBanyanPalette.length],
          });
        } else if (penNeemList.length < 280) {
          penNeemList.push({
            pos: [wx, groundY, wz],
            sXZ: 0.80 + hash2(i, 61.7) * 0.78,
            sY: 0.84 + hash2(i, 67.2) * 0.80,
            rotY: hash2(i, 71.4) * Math.PI * 2,
            tiltX: (hash2(i, 73.1) - 0.5) * 0.14,
            tiltZ: (hash2(i, 79.8) - 0.5) * 0.14,
            col: penNeemPalette[i % penNeemPalette.length],
          });
        }

        // Dense understory coastal shrubs around tree bases and outer headland edges
        if (penShrubList.length < 300 && detailVar > 0.32) {
          penShrubList.push({
            pos: [wx + (hash2(i, 83.2) - 0.5) * 1.6, groundY - 0.08, wz + (hash2(i, 89.4) - 0.5) * 1.6],
            s: 0.74 + hash2(i, 91.7) * 0.72,
            rotY: hash2(i, 97.3) * Math.PI * 2,
            col: penShrubPalette[(i + 1) % penShrubPalette.length],
          });
        }
      }
    }

    const egrets = Array.from({ length: 8 }, (_, idx) => ({
      cx: 12 + idx * 24,
      cz: -96 - (idx % 3) * 8,
      rx: 10 + (idx % 3) * 4,
      rz: 5 + (idx % 2) * 3,
      phase: idx * 0.85,
      y: 2.2 + (idx % 3) * 0.9,
    }));

    return {
      banyans: bList,
      neems: nList,
      palms: pList,
      shrubs: shList,
      tufts: tfList,
      boulders: bldList,
      mangroveTrees: mangList,
      peninsulaBanyans: penBanyanList,
      peninsulaNeems: penNeemList,
      peninsulaShrubs: penShrubList,
      marshReeds: reedList,
      trackPosts: tPosts,
      solarbots: [
        [64.5, 0.56, 79.0] as [number, number, number],
        [69.5, 0.56, 75.5] as [number, number, number],
        [74.0, 0.56, 86.0] as [number, number, number],
        [VTS_CENTER_X - 5.2, padY + 0.1, VTS_CENTER_Z - 4.2] as [number, number, number],
        [VTS_CENTER_X + 5.2, padY + 0.1, VTS_CENTER_Z + 4.2] as [number, number, number],
      ],
      egretPaths: egrets,
    };
  }, [padY]);

  const forestMats = useMemo(() => {
    const crownMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: foliagePbr.map,
      bumpMap: foliagePbr.bumpMap,
      bumpScale: 0.045,
      roughnessMap: foliagePbr.roughnessMap,
      vertexColors: true,
      roughness: 0.9,
      metalness: 0,
      side: THREE.FrontSide,
    });
    attachWindSwayShader(crownMat, windUniforms, 0.045, 1.15, 2.2, 'gz_crown');

    const palmMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: palmBrightTex,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      roughness: 0.86,
      metalness: 0,
    });
    attachWindSwayShader(palmMat, windUniforms, 0.09, 2.1, 1.4, 'gz_palm');

    const shrubMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: foliagePbr.map,
      bumpMap: foliagePbr.bumpMap,
      bumpScale: 0.035,
      roughnessMap: foliagePbr.roughnessMap,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0,
      side: THREE.FrontSide,
    });
    attachWindSwayShader(shrubMat, windUniforms, 0.04, 0.1, 0.9, 'gz_shrub');

    const tuftMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: canopyBrightTex,
      alphaTest: 0.44,
      side: THREE.DoubleSide,
      roughness: 0.9,
      metalness: 0,
    });
    attachWindSwayShader(tuftMat, windUniforms, 0.06, 0.05, 0.6, 'gz_tuft');

    return { crownMat, palmMat, shrubMat, tuftMat };
  }, [canopyBrightTex, foliagePbr, palmBrightTex, windUniforms]);

  const banyanCanopyRef = useRef<THREE.InstancedMesh>(null);
  const banyanTrunkRef = useRef<THREE.InstancedMesh>(null);
  const neemCanopyRef = useRef<THREE.InstancedMesh>(null);
  const neemTrunkRef = useRef<THREE.InstancedMesh>(null);
  const palmCanopyRef = useRef<THREE.InstancedMesh>(null);
  const palmTrunkRef = useRef<THREE.InstancedMesh>(null);
  const shrubRef = useRef<THREE.InstancedMesh>(null);
  const tuftRef = useRef<THREE.InstancedMesh>(null);
  const boulderRef = useRef<THREE.InstancedMesh>(null);
  const mangRootRef = useRef<THREE.InstancedMesh>(null);
  const mangTrunkRef = useRef<THREE.InstancedMesh>(null);
  const mangCrownRef = useRef<THREE.InstancedMesh>(null);
  const penBanyanCrownRef = useRef<THREE.InstancedMesh>(null);
  const penBanyanTrunkRef = useRef<THREE.InstancedMesh>(null);
  const penNeemCrownRef = useRef<THREE.InstancedMesh>(null);
  const penNeemTrunkRef = useRef<THREE.InstancedMesh>(null);
  const penShrubRef = useRef<THREE.InstancedMesh>(null);
  const reedRef = useRef<THREE.InstancedMesh>(null);
  const trackPostRef = useRef<THREE.InstancedMesh>(null);
  const fencePostRef = useRef<THREE.InstancedMesh>(null);
  const bollardRef = useRef<THREE.InstancedMesh>(null);
  const solarPostRef = useRef<THREE.InstancedMesh>(null);
  const solarBulbRef = useRef<THREE.InstancedMesh>(null);
  const egretsRef = useRef<THREE.InstancedMesh>(null);

  const vtsRadarRef = useRef<THREE.Mesh>(null);
  const metVaneRef = useRef<THREE.Group>(null);
  const metAnemometerRef = useRef<THREE.Group>(null);
  const vtsBeaconMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const pondWaterRef = useRef<THREE.Mesh>(null);
  const solarBollardMatRef = useRef<THREE.MeshStandardMaterial>(null);

  useLayoutEffect(() => {
    const bindTiltedTrees = (
      canMesh: THREE.InstancedMesh | null,
      trMesh: THREE.InstancedMesh | null,
      items: { pos: [number, number, number]; sXZ: number; sY: number; rotY: number; tiltX: number; tiltZ: number; col: string }[]
    ) => {
      if (!canMesh || !trMesh) return;
      items.forEach((it, i) => {
        _dummy.position.set(...it.pos);
        _dummy.rotation.set(it.tiltX, it.rotY, it.tiltZ);
        _dummy.scale.set(it.sXZ, it.sY, it.sXZ);
        _dummy.updateMatrix();
        canMesh.setMatrixAt(i, _dummy.matrix);
        trMesh.setMatrixAt(i, _dummy.matrix);
        _col.set(it.col);
        canMesh.setColorAt(i, _col);
      });
      canMesh.instanceMatrix.needsUpdate = true;
      if (canMesh.instanceColor) canMesh.instanceColor.needsUpdate = true;
      canMesh.matrixAutoUpdate = false;
      trMesh.instanceMatrix.needsUpdate = true;
      trMesh.matrixAutoUpdate = false;
    };

    bindTiltedTrees(banyanCanopyRef.current, banyanTrunkRef.current, banyans);
    bindTiltedTrees(neemCanopyRef.current, neemTrunkRef.current, neems);

    if (palmCanopyRef.current && palmTrunkRef.current) {
      palms.forEach((pm, i) => {
        _dummy.position.set(...pm.pos);
        _dummy.rotation.set(0, pm.rotY, 0);
        _dummy.scale.set(pm.s, pm.s * 1.12, pm.s);
        _dummy.updateMatrix();
        palmCanopyRef.current!.setMatrixAt(i, _dummy.matrix);
        palmTrunkRef.current!.setMatrixAt(i, _dummy.matrix);
        _col.set(pm.col);
        palmCanopyRef.current!.setColorAt(i, _col);
      });
      palmCanopyRef.current.instanceMatrix.needsUpdate = true;
      if (palmCanopyRef.current.instanceColor) palmCanopyRef.current.instanceColor.needsUpdate = true;
      palmCanopyRef.current.matrixAutoUpdate = false;
      palmTrunkRef.current.instanceMatrix.needsUpdate = true;
      palmTrunkRef.current.matrixAutoUpdate = false;
    }

    if (shrubRef.current) {
      shrubs.forEach((sh, i) => {
        _dummy.position.set(...sh.pos);
        _dummy.rotation.set(0, sh.rotY, 0);
        _dummy.scale.set(sh.s, sh.s, sh.s);
        _dummy.updateMatrix();
        shrubRef.current!.setMatrixAt(i, _dummy.matrix);
        _col.set(sh.col);
        shrubRef.current!.setColorAt(i, _col);
      });
      shrubRef.current.instanceMatrix.needsUpdate = true;
      if (shrubRef.current.instanceColor) shrubRef.current.instanceColor.needsUpdate = true;
      shrubRef.current.matrixAutoUpdate = false;
    }

    if (tuftRef.current) {
      tufts.forEach((tf, i) => {
        _dummy.position.set(...tf.pos);
        _dummy.rotation.set(0, tf.rotY, 0);
        _dummy.scale.set(tf.s, tf.s, tf.s);
        _dummy.updateMatrix();
        tuftRef.current!.setMatrixAt(i, _dummy.matrix);
        _col.set(tf.col);
        tuftRef.current!.setColorAt(i, _col);
      });
      tuftRef.current.instanceMatrix.needsUpdate = true;
      if (tuftRef.current.instanceColor) tuftRef.current.instanceColor.needsUpdate = true;
      tuftRef.current.matrixAutoUpdate = false;
    }

    if (boulderRef.current) {
      boulders.forEach((bl, i) => {
        _dummy.position.set(...bl.pos);
        _dummy.rotation.set(...bl.rot);
        _dummy.scale.set(bl.s, bl.s * 0.82, bl.s);
        _dummy.updateMatrix();
        boulderRef.current!.setMatrixAt(i, _dummy.matrix);
      });
      boulderRef.current.instanceMatrix.needsUpdate = true;
      boulderRef.current.matrixAutoUpdate = false;
    }

    if (mangRootRef.current && mangTrunkRef.current && mangCrownRef.current) {
      mangroveTrees.forEach((mg, i) => {
        _dummy.position.set(...mg.pos);
        _dummy.rotation.set(mg.tiltX, mg.rotY, mg.tiltZ);
        _dummy.scale.set(mg.sXZ, mg.sY, mg.sXZ);
        _dummy.updateMatrix();
        mangRootRef.current!.setMatrixAt(i, _dummy.matrix);
        mangTrunkRef.current!.setMatrixAt(i, _dummy.matrix);
        mangCrownRef.current!.setMatrixAt(i, _dummy.matrix);
        _col.set(mg.col);
        mangCrownRef.current!.setColorAt(i, _col);
      });
      [mangRootRef.current, mangTrunkRef.current, mangCrownRef.current].forEach((m) => {
        m.instanceMatrix.needsUpdate = true;
        m.matrixAutoUpdate = false;
      });
      if (mangCrownRef.current.instanceColor) mangCrownRef.current.instanceColor.needsUpdate = true;
    }

    bindTiltedTrees(penBanyanCrownRef.current, penBanyanTrunkRef.current, peninsulaBanyans);
    bindTiltedTrees(penNeemCrownRef.current, penNeemTrunkRef.current, peninsulaNeems);

    if (penShrubRef.current) {
      peninsulaShrubs.forEach((sh, i) => {
        _dummy.position.set(...sh.pos);
        _dummy.rotation.set(0, sh.rotY, 0);
        _dummy.scale.set(sh.s, sh.s, sh.s);
        _dummy.updateMatrix();
        penShrubRef.current!.setMatrixAt(i, _dummy.matrix);
        _col.set(sh.col);
        penShrubRef.current!.setColorAt(i, _col);
      });
      penShrubRef.current.instanceMatrix.needsUpdate = true;
      if (penShrubRef.current.instanceColor) penShrubRef.current.instanceColor.needsUpdate = true;
      penShrubRef.current.matrixAutoUpdate = false;
    }

    if (reedRef.current) {
      marshReeds.forEach((rd, i) => {
        _dummy.position.set(...rd.pos);
        _dummy.rotation.set(0, rd.rotY, 0);
        _dummy.scale.set(rd.s, rd.s * 1.15, rd.s);
        _dummy.updateMatrix();
        reedRef.current!.setMatrixAt(i, _dummy.matrix);
        _col.set(rd.col);
        reedRef.current!.setColorAt(i, _col);
      });
      reedRef.current.instanceMatrix.needsUpdate = true;
      if (reedRef.current.instanceColor) reedRef.current.instanceColor.needsUpdate = true;
      reedRef.current.matrixAutoUpdate = false;
    }

    if (trackPostRef.current) {
      trackPosts.forEach((pt, i) => {
        _dummy.position.set(...pt);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        trackPostRef.current!.setMatrixAt(i, _dummy.matrix);
      });
      trackPostRef.current.instanceMatrix.needsUpdate = true;
      trackPostRef.current.matrixAutoUpdate = false;
    }

    if (fencePostRef.current) {
      terraceFencePosts.forEach((pt, i) => {
        _dummy.position.set(...pt);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        fencePostRef.current!.setMatrixAt(i, _dummy.matrix);
      });
      fencePostRef.current.instanceMatrix.needsUpdate = true;
      fencePostRef.current.matrixAutoUpdate = false;
    }

    if (bollardRef.current) {
      cornerBollards.forEach((pt, i) => {
        _dummy.position.set(...pt);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        bollardRef.current!.setMatrixAt(i, _dummy.matrix);
      });
      bollardRef.current.instanceMatrix.needsUpdate = true;
      bollardRef.current.matrixAutoUpdate = false;
    }

    if (solarPostRef.current && solarBulbRef.current) {
      solarbots.forEach(([sx, sy, sz], i) => {
        _dummy.position.set(sx, sy + 0.32, sz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        solarPostRef.current!.setMatrixAt(i, _dummy.matrix);
        _dummy.position.set(sx, sy + 0.68, sz);
        _dummy.updateMatrix();
        solarBulbRef.current!.setMatrixAt(i, _dummy.matrix);
      });
      solarPostRef.current.instanceMatrix.needsUpdate = true;
      solarPostRef.current.matrixAutoUpdate = false;
      solarBulbRef.current.instanceMatrix.needsUpdate = true;
      solarBulbRef.current.matrixAutoUpdate = false;
    }
  }, [
    banyans,
    neems,
    palms,
    shrubs,
    tufts,
    boulders,
    mangroveTrees,
    peninsulaBanyans,
    peninsulaNeems,
    peninsulaShrubs,
    marshReeds,
    trackPosts,
    terraceFencePosts,
    cornerBollards,
    solarbots,
  ]);

  useEffect(() => {
    return () => {
      banyanCrownGeo.dispose();
      neemCrownGeo.dispose();
      palmCrownGeo.dispose();
      palmTrunkGeo.dispose();
      treeTrunkGeo.dispose();
      shrubCrownGeo.dispose();
      tuftGeo.dispose();
      boulderGeo.dispose();
      propRootGeo.dispose();
      egretGeo.dispose();
      trackGeo.dispose();
      retainingWallGeo.dispose();
      garlandDrainGeo.dispose();
      vtsFoundationSkirtGeo.dispose();
      vtsTerraceSlabGeo.dispose();
      vtsFenceSteelGeo.dispose();
      vtsFenceMeshGeo.dispose();
      vtsTowerSilverGeo.dispose();
      vtsTowerRedGeo.dispose();
      vtsTowerYellowGeo.dispose();
      vtsShelterWhiteGeo.dispose();
      vtsShelterBlueGeo.dispose();
      vtsShelterDarkGeo.dispose();
      vtsShelterGlassGeo.dispose();
      vtsSolarGeo.dispose();
      vtsRadarBarGeo.dispose();
      vtsMetWhiteGeo.dispose();
      vtsSuvWhiteGeo.dispose();
      vtsSuvDarkGeo.dispose();
      boardwalkGeo.dispose();
      ecoParkGeo.dispose();
      forestMats.crownMat.dispose();
      forestMats.palmMat.dispose();
      forestMats.shrubMat.dispose();
      forestMats.tuftMat.dispose();
    };
  }, [
    banyanCrownGeo,
    neemCrownGeo,
    palmCrownGeo,
    palmTrunkGeo,
    treeTrunkGeo,
    shrubCrownGeo,
    tuftGeo,
    boulderGeo,
    propRootGeo,
    egretGeo,
    trackGeo,
    retainingWallGeo,
    garlandDrainGeo,
    vtsFoundationSkirtGeo,
    vtsTerraceSlabGeo,
    vtsFenceSteelGeo,
    vtsFenceMeshGeo,
    vtsTowerSilverGeo,
    vtsTowerRedGeo,
    vtsTowerYellowGeo,
    vtsShelterWhiteGeo,
    vtsShelterBlueGeo,
    vtsShelterDarkGeo,
    vtsShelterGlassGeo,
    vtsSolarGeo,
    vtsRadarBarGeo,
    vtsMetWhiteGeo,
    vtsSuvWhiteGeo,
    vtsSuvDarkGeo,
    boardwalkGeo,
    ecoParkGeo,
    forestMats,
  ]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const tNow = state.clock.elapsedTime;
    const { weatherMode: wxMode, weatherAffectsOps: wxOps, nightMode: isNight } = usePortStore.getState();
    const wx = WEATHER_PRESETS[wxMode];

    windUniforms.uTime.value = tNow;
    windUniforms.uWind.value = THREE.MathUtils.clamp(wx.windKnots / 32, 0.14, 1.35);
    const wRad = THREE.MathUtils.degToRad(wx.windDirDeg);
    windUniforms.uDir.value.set(Math.sin(wRad), Math.cos(wRad));

    if (vtsRadarRef.current) {
      const rate = wxOps && wxMode === 'CYCLONE_ALERT' ? 0.35 : 1.4;
      vtsRadarRef.current.rotation.y += dt * rate;
    }
    if (metAnemometerRef.current) {
      metAnemometerRef.current.rotation.y += dt * (1.2 + wx.windKnots * 0.28);
    }
    if (metVaneRef.current) {
      metVaneRef.current.rotation.y = wRad;
    }

    const lightsActive = isNight || (wxOps && wx.lowVisibilityLights);
    if (vtsBeaconMatRef.current) {
      vtsBeaconMatRef.current.emissiveIntensity = lightsActive && Math.sin(tNow * 4.0) > 0.1 ? 2.4 : 0.02;
    }
    if (solarBollardMatRef.current) {
      solarBollardMatRef.current.emissiveIntensity = lightsActive ? 1.85 : 0.0;
    }

    if (pondWaterRef.current) {
      const targetY = wx.rainIntensity > 0.2 ? 0.72 : 0.58;
      pondWaterRef.current.position.y = THREE.MathUtils.damp(pondWaterRef.current.position.y, targetY, 2.0, dt);
    }

    if (egretsRef.current) {
      const hideBirds = wxOps && (wxMode === 'SW_MONSOON' || wxMode === 'CYCLONE_ALERT');
      egretsRef.current.visible = !hideBirds;
      if (!hideBirds) {
        for (let i = 0; i < egretPaths.length; i++) {
          const ep = egretPaths[i];
          const ang = tNow * 0.28 + ep.phase;
          const x = ep.cx + Math.cos(ang) * ep.rx;
          const z = ep.cz + Math.sin(ang) * ep.rz;
          const yaw = Math.atan2(-ep.rx * Math.sin(ang), ep.rz * Math.cos(ang));
          _dummy.position.set(x, ep.y + Math.sin(tNow * 2.2 + ep.phase) * 0.22, z);
          _dummy.rotation.set(0, yaw, Math.sin(tNow * 6.5 + ep.phase) * 0.12);
          _dummy.scale.setScalar(1);
          _dummy.updateMatrix();
          egretsRef.current.setMatrixAt(i, _dummy.matrix);
        }
        egretsRef.current.instanceMatrix.needsUpdate = true;
      }
    }
  });

  const wx = WEATHER_PRESETS[weatherMode];
  const lowVis = nightMode || (weatherAffectsOps && wx.lowVisibilityLights);

  return (
    <group name="Step2-Zone2-KonkanHill-And-Zone8-Mangroves">
      {/* Winding 3.8m Contour Service Track & Retaining Walls */}
      <mesh geometry={trackGeo} receiveShadow raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#8c674f" roughness={0.88} />
      </mesh>
      <mesh geometry={retainingWallGeo} receiveShadow raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial map={concretePbr.map} color="#78716c" roughness={0.86} />
      </mesh>
      <mesh geometry={garlandDrainGeo} receiveShadow raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial map={concretePbr.map} color="#cbd5e1" roughness={0.82} />
      </mesh>
      <instancedMesh ref={trackPostRef} args={[undefined, undefined, trackPosts.length]} raycast={NO_OP_RAYCAST}>
        <cylinderGeometry args={[0.04, 0.04, 0.72, 5]} />
        <meshStandardMaterial color="#facc15" roughness={0.45} />
      </instancedMesh>

      {/* Deccan Basalt Boulders */}
      <instancedMesh ref={boulderRef} geometry={boulderGeo} args={[undefined, undefined, boulders.length]} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#676158" roughness={0.92} metalness={0.04} />
      </instancedMesh>

      {/* Dense Multi-Lobe Konkan Forest (Every trunk matched 1:1 with volumetric 3D crown!) */}
      <instancedMesh ref={banyanTrunkRef} geometry={treeTrunkGeo} args={[undefined, undefined, banyans.length]} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial
          map={barkPbr.map}
          bumpMap={barkPbr.bumpMap}
          bumpScale={0.06}
          roughnessMap={barkPbr.roughnessMap}
          color="#d2c7b8"
          roughness={0.94}
        />
      </instancedMesh>
      <instancedMesh
        ref={banyanCanopyRef}
        geometry={banyanCrownGeo}
        material={forestMats.crownMat}
        args={[undefined, undefined, banyans.length]}
        castShadow={false}
        receiveShadow={false}
        raycast={NO_OP_RAYCAST}
      />

      <instancedMesh ref={neemTrunkRef} geometry={treeTrunkGeo} args={[undefined, undefined, neems.length]} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial
          map={barkPbr.map}
          bumpMap={barkPbr.bumpMap}
          bumpScale={0.06}
          roughnessMap={barkPbr.roughnessMap}
          color="#c8bcb0"
          roughness={0.94}
        />
      </instancedMesh>
      <instancedMesh
        ref={neemCanopyRef}
        geometry={neemCrownGeo}
        material={forestMats.crownMat}
        args={[undefined, undefined, neems.length]}
        castShadow={false}
        receiveShadow={false}
        raycast={NO_OP_RAYCAST}
      />

      <instancedMesh ref={palmTrunkRef} geometry={palmTrunkGeo} args={[undefined, undefined, palms.length]} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#78624b" roughness={0.9} />
      </instancedMesh>
      <instancedMesh
        ref={palmCanopyRef}
        geometry={palmCrownGeo}
        material={forestMats.palmMat}
        args={[undefined, undefined, palms.length]}
        receiveShadow={false}
        raycast={NO_OP_RAYCAST}
      />

      <instancedMesh
        ref={shrubRef}
        geometry={shrubCrownGeo}
        material={forestMats.shrubMat}
        args={[undefined, undefined, shrubs.length]}
        receiveShadow={false}
        raycast={NO_OP_RAYCAST}
      />
      <instancedMesh
        ref={tuftRef}
        geometry={tuftGeo}
        material={forestMats.tuftMat}
        args={[undefined, undefined, tufts.length]}
        receiveShadow={false}
        raycast={NO_OP_RAYCAST}
      />

      {/* Hilltop JNPA VTS & MET Station (Grounded Retaining Foundation + 4-Leg Lattice Tower + Shelter + MET Cage + SUV) */}
      <group
        onClick={(e) => {
          e.stopPropagation();
          setSelectedEntity({ kind: 'zone', id: 'ZONE 2' });
          flyToPose({ position: [142 + 24, 22, 54 + 26], target: [142, padY + 3, 54] });
        }}
      >
        <mesh geometry={vtsFoundationSkirtGeo} receiveShadow raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial map={concretePbr.map} color="#78716c" roughness={0.9} />
        </mesh>
        <mesh geometry={vtsTerraceSlabGeo} receiveShadow>
          <meshStandardMaterial
            map={concretePbr.map}
            bumpMap={concretePbr.bumpMap}
            color="#969996"
            roughness={0.86}
            polygonOffset
            polygonOffsetFactor={-1}
          />
        </mesh>

        {/* Perimeter Fence + Impact Corner Bollards */}
        <mesh geometry={vtsFenceSteelGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#94a3b8" metalness={0.65} roughness={0.35} />
        </mesh>
        <mesh geometry={vtsFenceMeshGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#cbd5e1" transparent opacity={0.28} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
        <instancedMesh ref={fencePostRef} args={[undefined, undefined, terraceFencePosts.length]} raycast={NO_OP_RAYCAST}>
          <cylinderGeometry args={[0.045, 0.045, 1.35, 6]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.65} />
        </instancedMesh>
        <instancedMesh ref={bollardRef} args={[undefined, undefined, cornerBollards.length]} raycast={NO_OP_RAYCAST}>
          <cylinderGeometry args={[0.08, 0.08, 0.68, 6]} />
          <meshStandardMaterial color="#facc15" roughness={0.45} />
        </instancedMesh>

        {/* Tapered 4-Leg Steel Lattice VTS Radar Tower */}
        <mesh geometry={vtsTowerSilverGeo} castShadow>
          <meshStandardMaterial color="#cbd5e1" metalness={0.72} roughness={0.32} />
        </mesh>
        <mesh geometry={vtsTowerRedGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#dc2626" roughness={0.42} />
        </mesh>
        <mesh geometry={vtsTowerYellowGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#facc15" roughness={0.45} />
        </mesh>

        {/* Spinning Harbour X-Band Radar Array + Gated Aviation Beacon */}
        <mesh
          ref={vtsRadarRef}
          geometry={vtsRadarBarGeo}
          position={[VTS_CENTER_X + 2.8, padY + 13.05, VTS_CENTER_Z - 1.2]}
          raycast={NO_OP_RAYCAST}
        >
          <meshStandardMaterial color="#f8fafc" roughness={0.32} metalness={0.45} />
        </mesh>
        <mesh position={[VTS_CENTER_X + 2.8, padY + 13.38, VTS_CENTER_Z - 1.2]} raycast={NO_OP_RAYCAST}>
          <sphereGeometry args={[0.15, 8, 8]} />
          <meshStandardMaterial
            ref={vtsBeaconMatRef}
            color="#ef4444"
            emissive="#ef4444"
            emissiveIntensity={lowVis ? 2.2 : 0.02}
          />
        </mesh>

        {/* Architectural Equipment Shelter, Solar PV Array, MET Cage & Parked JNPA Maintenance SUV */}
        <mesh geometry={vtsShelterWhiteGeo} castShadow receiveShadow>
          <meshStandardMaterial color="#eef2f6" roughness={0.7} />
        </mesh>
        <mesh geometry={vtsShelterBlueGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#15549A" roughness={0.5} />
        </mesh>
        <mesh geometry={vtsShelterDarkGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#1e293b" roughness={0.55} />
        </mesh>
        <mesh geometry={vtsShelterGlassGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial
            color="#1e3a5f"
            emissive="#fde68a"
            emissiveIntensity={lowVis ? 0.92 : 0}
            metalness={0.65}
            roughness={0.2}
          />
        </mesh>
        <mesh geometry={vtsSolarGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#172554" metalness={0.38} roughness={0.24} />
        </mesh>
        <mesh geometry={vtsMetWhiteGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#f8fafc" roughness={0.55} />
        </mesh>
        <mesh geometry={vtsSuvWhiteGeo} castShadow raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#f8fafc" roughness={0.35} metalness={0.25} />
        </mesh>
        <mesh geometry={vtsSuvDarkGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#181b20" roughness={0.85} />
        </mesh>

        {/* Live Animated Wind Vane & 3-Cup Anemometer atop MET Mast */}
        <group
          ref={metVaneRef}
          position={[VTS_CENTER_X - 4.0, padY + 3.2, VTS_CENTER_Z + 3.2]}
          raycast={NO_OP_RAYCAST}
        >
          <mesh position={[0, 0, 0.2]}>
            <boxGeometry args={[0.04, 0.08, 0.45]} />
            <meshStandardMaterial color="#f97316" />
          </mesh>
        </group>
        <group
          ref={metAnemometerRef}
          position={[VTS_CENTER_X - 4.0, padY + 3.35, VTS_CENTER_Z + 3.2]}
          raycast={NO_OP_RAYCAST}
        >
          <mesh>
            <boxGeometry args={[0.38, 0.04, 0.04]} />
            <meshStandardMaterial color="#cbd5e1" />
          </mesh>
          <mesh rotation={[0, Math.PI / 2, 0]}>
            <boxGeometry args={[0.38, 0.04, 0.04]} />
            <meshStandardMaterial color="#cbd5e1" />
          </mesh>
        </group>

        {/* Crisp 1024x256 Shelter Fascia Sign & Restricted Gate Warning Sign */}
        <mesh position={[VTS_CENTER_X - 2.0, padY + 1.98, VTS_CENTER_Z + 2.02]} raycast={NO_OP_RAYCAST}>
          <planeGeometry args={[3.9, 0.88]} />
          <meshStandardMaterial map={vtsSignTex} roughness={0.35} />
        </mesh>
        <mesh
          position={[VTS_CENTER_X - VTS_PAD_HALF_W + 0.15, padY + 1.5, VTS_CENTER_Z - 2.8]}
          rotation={[0, -Math.PI * 0.42, 0]}
          raycast={NO_OP_RAYCAST}
        >
          <planeGeometry args={[2.6, 0.65]} />
          <meshStandardMaterial map={vtsGateSignTex} roughness={0.38} />
        </mesh>
      </group>

      {/* ZONE 2 Upgraded Organic Stone-Pitched Rainwater Retention Pond + Concrete Culvert Spillway */}
      <group position={[POND_CENTER_X, 0, POND_CENTER_Z]} raycast={NO_OP_RAYCAST}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.51, 0]} scale={[1.18, 0.92, 1]}>
          <circleGeometry args={[6.1, 20]} />
          <meshStandardMaterial color="#57534e" roughness={0.92} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[1.4, 0.52, -0.4]} scale={[0.92, 0.84, 1]}>
          <circleGeometry args={[5.2, 18]} />
          <meshStandardMaterial color="#676158" roughness={0.92} />
        </mesh>
        <mesh ref={pondWaterRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.58, 0]} scale={[1.12, 0.86, 1]}>
          <circleGeometry args={[5.35, 22]} />
          <meshStandardMaterial color="#1a6378" roughness={0.12} metalness={0.42} />
        </mesh>
        {/* Concrete Stormwater Culvert Outflow Notch */}
        <mesh position={[-5.9, 0.68, -0.5]} rotation={[0, 0.25, 0]}>
          <boxGeometry args={[1.6, 0.42, 1.3]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.84} />
        </mesh>
      </group>

      {/* ZONE 2 Foothill Entrance Eco-Reserve Signboard (1024x256 upright) */}
      <group
        position={[99.5, 0.56, 48.0]}
        rotation={[0, -Math.PI * 0.38, 0]}
        onClick={(e) => {
          e.stopPropagation();
          setSelectedEntity({ kind: 'zone', id: 'ZONE 2' });
        }}
      >
        <mesh position={[-2.2, 1.1, 0]} raycast={NO_OP_RAYCAST}>
          <cylinderGeometry args={[0.09, 0.11, 2.2, 6]} />
          <meshStandardMaterial color="#334155" metalness={0.5} />
        </mesh>
        <mesh position={[2.2, 1.1, 0]} raycast={NO_OP_RAYCAST}>
          <cylinderGeometry args={[0.09, 0.11, 2.2, 6]} />
          <meshStandardMaterial color="#334155" metalness={0.5} />
        </mesh>
        <mesh position={[0, 1.95, 0]}>
          <planeGeometry args={[5.6, 1.4]} />
          <meshStandardMaterial map={ecoReserveSignTex} roughness={0.35} />
        </mesh>
      </group>

      {/* Admin Foothill Eco-Park Benches & Night/Low-Vis Solar Bollards */}
      <mesh geometry={ecoParkGeo} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#78716c" roughness={0.85} />
      </mesh>
      <instancedMesh ref={solarPostRef} args={[undefined, undefined, solarbots.length]} raycast={NO_OP_RAYCAST}>
        <cylinderGeometry args={[0.06, 0.08, 0.64, 6]} />
        <meshStandardMaterial color="#1e293b" />
      </instancedMesh>
      <instancedMesh ref={solarBulbRef} args={[undefined, undefined, solarbots.length]} raycast={NO_OP_RAYCAST}>
        <sphereGeometry args={[0.08, 8, 8]} />
        <meshStandardMaterial
          ref={solarBollardMatRef}
          color="#fef08a"
          emissive="#fde047"
          emissiveIntensity={lowVis ? 1.85 : 0.0}
        />
      </instancedMesh>

      {/* ZONE 8: Nhava Creek Rhizophora Prop-Root Mangroves, Inland Coastal Forest & Salt-Marsh Reeds */}
      <instancedMesh ref={mangRootRef} geometry={propRootGeo} args={[undefined, undefined, mangroveTrees.length]} castShadow={false} receiveShadow={false} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial
          map={barkPbr.map}
          bumpMap={barkPbr.bumpMap}
          bumpScale={0.05}
          roughnessMap={barkPbr.roughnessMap}
          color="#c2b4a4"
          roughness={0.94}
        />
      </instancedMesh>
      <instancedMesh ref={mangTrunkRef} geometry={treeTrunkGeo} args={[undefined, undefined, mangroveTrees.length]} castShadow={false} receiveShadow={false} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial
          map={barkPbr.map}
          bumpMap={barkPbr.bumpMap}
          bumpScale={0.06}
          roughnessMap={barkPbr.roughnessMap}
          color="#d2c7b8"
          roughness={0.94}
        />
      </instancedMesh>
      <instancedMesh
        ref={mangCrownRef}
        geometry={banyanCrownGeo}
        material={forestMats.crownMat}
        args={[undefined, undefined, mangroveTrees.length]}
        castShadow={false}
        receiveShadow={false}
        raycast={NO_OP_RAYCAST}
      />
      <instancedMesh ref={penBanyanTrunkRef} geometry={treeTrunkGeo} args={[undefined, undefined, peninsulaBanyans.length]} castShadow={false} receiveShadow={false} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial
          map={barkPbr.map}
          bumpMap={barkPbr.bumpMap}
          bumpScale={0.06}
          roughnessMap={barkPbr.roughnessMap}
          color="#ccc0b2"
          roughness={0.94}
        />
      </instancedMesh>
      <instancedMesh
        ref={penBanyanCrownRef}
        geometry={banyanCrownGeo}
        material={forestMats.crownMat}
        args={[undefined, undefined, peninsulaBanyans.length]}
        castShadow={false}
        receiveShadow={false}
        raycast={NO_OP_RAYCAST}
      />
      <instancedMesh ref={penNeemTrunkRef} geometry={treeTrunkGeo} args={[undefined, undefined, peninsulaNeems.length]} castShadow={false} receiveShadow={false} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial
          map={barkPbr.map}
          bumpMap={barkPbr.bumpMap}
          bumpScale={0.06}
          roughnessMap={barkPbr.roughnessMap}
          color="#c6b9ab"
          roughness={0.94}
        />
      </instancedMesh>
      <instancedMesh
        ref={penNeemCrownRef}
        geometry={neemCrownGeo}
        material={forestMats.crownMat}
        args={[undefined, undefined, peninsulaNeems.length]}
        castShadow={false}
        receiveShadow={false}
        raycast={NO_OP_RAYCAST}
      />
      <instancedMesh
        ref={penShrubRef}
        geometry={shrubCrownGeo}
        material={forestMats.shrubMat}
        args={[undefined, undefined, peninsulaShrubs.length]}
        castShadow={false}
        receiveShadow={false}
        raycast={NO_OP_RAYCAST}
      />
      <instancedMesh
        ref={reedRef}
        geometry={tuftGeo}
        material={forestMats.tuftMat}
        args={[undefined, undefined, marshReeds.length]}
        castShadow={false}
        receiveShadow={false}
        raycast={NO_OP_RAYCAST}
      />

      <group
        onClick={(e) => {
          e.stopPropagation();
          setSelectedEntity({ kind: 'zone', id: 'ZONE 8' });
        }}
      >
        <mesh geometry={boardwalkGeo} receiveShadow>
          <meshStandardMaterial color="#8c6849" roughness={0.86} />
        </mesh>
        <mesh position={[24, 2.05, -82.4]}>
          <planeGeometry args={[4.4, 1.1]} />
          <meshStandardMaterial map={mangroveSignTex} roughness={0.38} />
        </mesh>
      </group>

      <instancedMesh ref={egretsRef} geometry={egretGeo} args={[undefined, undefined, egretPaths.length]} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#f8fafc" roughness={0.4} />
      </instancedMesh>
    </group>
  );
}
