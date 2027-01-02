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
import { buildPolygonExtrudeGeometry, buildPolylineRibbonGeometry } from '../../../utils/gisProjection';
import {
  getAsphaltRoadTextures,
  getCoastalTerrainTextures,
  getFoliageCanopyPbrTextures,
  getGreenHillEarthTextures,
  getGroveGroundShadowTexture,
  getLongitudinalCurbTexture,
  getQuayConcreteTextures,
  getRailBallastTextures,
  getRightGroundEarthTextures,
  getSafetyCurbTextures,
  getSahyadriMountainTextures,
  getTreeBarkPbrTextures,
  getWetMudflatTextures,
} from '../../../utils/pbrTextures';
import { BASE_LAND_SECTIONS, BASE_TERMINAL_SECTIONS } from './jnpaBaseSections';
import { NO_OP_RAYCAST } from '../sharedAssets';
import {
  BMCT_CENTER_X,
  BMCT_CENTER_Z,
  BMCT_ROAD_AXES,
  BMCT_ROT_Y,
  BMCT_SLAB_LOCAL,
  BMCT_TOP_Y,
  bmctToWorld,
  BPCL_JETTY_RECT,
} from '../../../simulation/bmctLayout';
import {
  getZone3ContouredPerimeter,
  SHARED_RAIL_WAYPOINTS,
} from '../../../simulation/railClearance';
import { attachCorridorXRayShader } from '../../../utils/xrayShader';

export { SHARED_RAIL_WAYPOINTS };

/** Single source of truth for unified road network elevations, corridor geometry, and ROB clearance */
export const ROAD_SURFACE_Y = 0.555;
export const ROAD_MARKING_Y = 0.562;
export const CONCRETE_APRON_Y = 0.548;
export const ARTERIAL_CENTER_X = 32.6;
export const ARTERIAL_WIDTH = 9.0;
export const ARTERIAL_MEDIAN_WIDTH = 0.8;
export const ARTERIAL_CURB_WIDTH = 0.3;
export const SERVICE_LANE_X0 = 37.4;
export const SERVICE_LANE_X1 = 43.0;
export const SERVICE_LANE_CENTER_X = 39.8;
export const ROB_Z = 66.5;
export const ROB_DECK_Y = 5.6;
export const INTERSECTION_ZS = [-72.0, -49.5, -21.0, 17.5, 43.5, 71.0, 96.0] as const;

/** Single source of truth for the 5-track ICD railway strictly along mainland south of Nhava Creek -> Panvel DFC */
// (SHARED_RAIL_WAYPOINTS is sourced centrally from ../../../simulation/railClearance)

let cachedRailTransfer: {
  pts: [number, number][];
  start: [number, number];
  mid: [number, number];
  end: [number, number];
} | null = null;

/** Exact world coordinates of the parallel Rail Transfer Lane (offset -7.1m from rail centerline, spanning N5..N1) */
export function getRailTransferCorridor() {
  if (cachedRailTransfer) return cachedRailTransfer;
  const curve = new THREE.CatmullRomCurve3(
    SHARED_RAIL_WAYPOINTS.map(([x, z]) => new THREE.Vector3(x, 0.62, z)),
    false,
    'centripetal',
    0.35
  );
  const up = new THREE.Vector3(0, 1, 0);
  const p = new THREE.Vector3();
  const t = new THREE.Vector3();
  const r = new THREE.Vector3();
  const pts: [number, number][] = [];
  const steps = 54;
  for (let i = 0; i <= steps; i++) {
    const u = 0.4356 + (0.522 - 0.4356) * (i / steps);
    curve.getPointAt(u, p);
    curve.getTangentAt(u, t).normalize();
    r.crossVectors(up, t).normalize();
    if (r.x < 0) r.negate();
    pts.push([p.x - r.x * 7.1, p.z - r.z * 7.1]);
  }
  cachedRailTransfer = {
    pts,
    start: pts[0],
    mid: pts[Math.floor(pts.length * 0.45)],
    end: pts[pts.length - 1],
  };
  return cachedRailTransfer;
}

const BMCT_ENTRY_WORLD = bmctToWorld(BMCT_ROAD_AXES.entryPlazaLx, BMCT_ROAD_AXES.entryPlazaLz);

/** Single-source-of-truth elevated 2-lane causeways & smoothly curved feeder bridges */
export const PORT_BRIDGE_RUNS: { id: string; pts: [number, number][]; w: number }[] = [
  { id: 'NSIGT-CAUSEWAY', pts: [[-27.5, -55], [-5.5, -55]], w: 3.8 },
  { id: 'NSICT-CAUSEWAY', pts: [[-27.5, -21], [-5.5, -21]], w: 3.8 },
  { id: 'NSFT-CAUSEWAY', pts: [[-27.5, 17.5], [-5.5, 17.5]], w: 3.8 },
  { id: 'SOUTH-CAUSEWAY', pts: [[-39.0, 69.2], [-27.0, 70.6], [-5.5, 71]], w: 4.2 },
  { id: 'BMCT-MAINLAND-LINK', pts: [BMCT_ROAD_AXES.causewayMainlandSplit, [-31.0, 121.0], [-20.5, 120]], w: 6.2 },
  { id: 'BMCT-CAUSEWAY', pts: [BMCT_ENTRY_WORLD, [-56.0, 130.5], BMCT_ROAD_AXES.causewayMainlandSplit], w: 6.4 },
  { id: 'FEEDER-SPUR-BRIDGE', pts: [[-46.5, 111.5], [-46.2, 115.6], [-44.6, 118.6], BMCT_ROAD_AXES.causewayMainlandSplit], w: 4.8 },
];

/** Compute lane-offset endpoints along an exact bridge centerline: offset = ±(asphaltWidth * 0.22) */
export function getBridgeLaneWaypoints(
  bridgeId: string,
  direction: 'WEST_TO_EAST' | 'EAST_TO_WEST',
  laneSign: -1 | 0 | 1 = 1
): [[number, number], [number, number]] {
  const b = PORT_BRIDGE_RUNS.find((item) => item.id === bridgeId) ?? PORT_BRIDGE_RUNS[0];
  const [ax, az] = b.pts[0];
  const [bx, bz] = b.pts[1];
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz) || 1;
  // Perpendicular right vector in XZ
  const rx = -dz / len;
  const rz = dx / len;
  const asphaltW = Math.max(1.25, b.w - 0.48);
  const off = laneSign * asphaltW * 0.22;
  const pStart: [number, number] = [ax + rx * off, az + rz * off];
  const pEnd: [number, number] = [bx + rx * off, bz + rz * off];
  return direction === 'WEST_TO_EAST' ? [pStart, pEnd] : [pEnd, pStart];
}

/** Exact deck Y elevation for vehicles across piers, elevated bridges, bridge throats, ROB, and mainland roads */
export function getRoadOrBridgeDeckY(wx: number, wz: number): number {
  for (let i = 0; i < PORT_BRIDGE_RUNS.length; i++) {
    const b = PORT_BRIDGE_RUNS[i];
    for (let s = 0; s < b.pts.length - 1; s++) {
      const d = distToSegmentXZ(wx, wz, b.pts[s][0], b.pts[s][1], b.pts[s + 1][0], b.pts[s + 1][1]);
      if (d <= b.w * 0.58) {
        return 0.665;
      }
    }
    if (b.id !== 'BMCT-CAUSEWAY' && b.id !== 'FEEDER-SPUR-BRIDGE') {
      const pPrev = b.pts[b.pts.length - 2];
      const endPt = b.pts[b.pts.length - 1];
      const dx = endPt[0] - pPrev[0];
      const dz = endPt[1] - pPrev[1];
      const segLen = Math.hypot(dx, dz) || 1;
      const ux = dx / segLen;
      const uz = dz / segLen;
      const relX = wx - endPt[0];
      const relZ = wz - endPt[1];
      const along = relX * ux + relZ * uz;
      const perp = Math.abs(-uz * relX + ux * relZ);
      if (along >= 0 && along <= 2.4 && perp <= b.w * 0.72) {
        const f = along / 2.4;
        return THREE.MathUtils.lerp(0.665, ROAD_SURFACE_Y, f);
      }
    }
  }
  if (
    wx >= BPCL_JETTY_RECT.x0 - 1 &&
    wx <= BPCL_JETTY_RECT.x0 + BPCL_JETTY_RECT.w + 1 &&
    wz >= BPCL_JETTY_RECT.z0 - 1 &&
    wz <= BPCL_JETTY_RECT.z0 + BPCL_JETTY_RECT.l + 1
  ) {
    return BPCL_JETTY_RECT.yTop + 0.015;
  }
  // Check BMCT rotated slab bounds
  const dx = wx - BMCT_CENTER_X;
  const dz = wz - BMCT_CENTER_Z;
  const bc = Math.cos(BMCT_ROT_Y);
  const bs = Math.sin(BMCT_ROT_Y);
  const lx = dx * bc - dz * bs;
  const lz = dx * bs + dz * bc;
  if (
    lx >= BMCT_SLAB_LOCAL.minLx - 1 &&
    lx <= BMCT_SLAB_LOCAL.maxLx + 1 &&
    lz >= BMCT_SLAB_LOCAL.minLz - 1 &&
    lz <= BMCT_SLAB_LOCAL.maxLz + 1
  ) {
    return BMCT_TOP_Y + 0.016;
  }
  if (Math.abs(wz - ROB_Z) <= 2.95 && wx >= 40.4 && wx <= 94.0) {
    return getRobSurfaceYAtX(wx) + 0.004;
  }
  if (wx < -21) return 0.62;
  return ROAD_SURFACE_Y;
}

/** Evaluates Road Over Bridge (ROB) structural deck elevation along X at Z ≈ ROB_Z */
export function getRobDeckYAtX(wx: number): number {
  if (wx <= 43.0 || wx >= 91.5) return ROAD_SURFACE_Y;
  if (wx < 59.0) {
    const t = (wx - 43.0) / 16.0;
    return THREE.MathUtils.lerp(ROAD_SURFACE_Y, ROB_DECK_Y, t * t * (3 - 2 * t));
  }
  if (wx <= 77.5) return ROB_DECK_Y;
  const t = (wx - 77.5) / 14.0;
  return THREE.MathUtils.lerp(ROB_DECK_Y, ROAD_SURFACE_Y, t * t * (3 - 2 * t));
}

/** Exact top asphalt surface Y along ROB + West (40.4..43.0) & East (91.5..94.0) flared approach aprons */
export function getRobSurfaceYAtX(wx: number): number {
  if (wx <= 40.4) return CONCRETE_APRON_Y + 0.002;
  if (wx < 43.0) {
    const t = (wx - 40.4) / 2.6;
    const s = t * t * (3 - 2 * t);
    return THREE.MathUtils.lerp(CONCRETE_APRON_Y + 0.002, ROAD_SURFACE_Y + 0.012, s);
  }
  if (wx <= 91.5) {
    return getRobDeckYAtX(wx) + 0.012;
  }
  if (wx < 94.0) {
    const t = (wx - 91.5) / 2.5;
    const s = t * t * (3 - 2 * t);
    return THREE.MathUtils.lerp(ROAD_SURFACE_Y + 0.012, ROAD_SURFACE_Y, s);
  }
  return ROAD_SURFACE_Y;
}

export const MAIN_ROAD_CORRIDORS: [number, number][][] = [
  [[ARTERIAL_CENTER_X, -72], [ARTERIAL_CENTER_X, 96], [45, 114], [32, 260]],
  [[-19.5, 120], [-4.2, 99.5], [10.6, 96], [ARTERIAL_CENTER_X, 96]],
  [[45, 114], [72, 136], [125, 178], [280, 265], [620, 440]],
  [[38, 178], [124, 178]],
  [[35, 206], [124, 206]],
  [[43, ROB_Z], [99, ROB_Z], [95.5, 34], [93.5, -13.5], [164, -13.5], [212, -15], [212, -62], [164, -62], [164, -15]],
  [[82, -74], [152, -74], [152, -17], [82, -17]],
];

function distToSegmentXZ(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

function distToPolylineXZ(px: number, pz: number, pts: [number, number][]): number {
  let minD = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = distToSegmentXZ(px, pz, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    if (d < minD) minD = d;
  }
  return minD;
}

/** Distance from world XZ to railway, major highways, container yards, tank farm, & SEZ */
export function getMinCorridorDistXZ(wx: number, wz: number): number {
  let minD = distToPolylineXZ(wx, wz, SHARED_RAIL_WAYPOINTS);
  for (let i = 0; i < MAIN_ROAD_CORRIDORS.length; i++) {
    const d = distToPolylineXZ(wx, wz, MAIN_ROAD_CORRIDORS[i]);
    if (d < minD) minD = d;
  }
  // Keep port yard core, warehouses, tank farm & SEZ flat
  if (wx >= -12 && wx <= 76 && wz >= -82 && wz <= 122) return 0;
  if (wx >= 76 && wx <= 156 && wz >= -76 && wz <= 6) return 0;
  if (wx >= 154 && wx <= 224 && wz >= -72 && wz <= -8) return 0;
  return minD;
}

const SMOOTHSTEP = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/** Offset a 2D polyline laterally by `offset` units along local perpendicular normal */
function offsetPolyline2D(pts: [number, number][], offset: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    out.push([pts[i][0] + nx * offset, pts[i][1] + nz * offset]);
  }
  return out;
}

/** Sample a smooth centripetal Catmull-Rom 2D polyline at uniform steps */
export function sampleSmoothCurve2D(
  pts: [number, number][],
  steps = 160,
  tension = 0.35
): [number, number][] {
  if (pts.length < 3) return pts;
  const curve = new THREE.CatmullRomCurve3(
    pts.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'centripetal',
    tension
  );
  const out: [number, number][] = [];
  const tmp = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    curve.getPointAt(i / steps, tmp);
    out.push([tmp.x, tmp.z]);
  }
  return out;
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

function sampleMultiSpurHillHeight(
  px: number,
  pz: number,
  width: number,
  depth: number,
  maxHeight: number,
  seed: number,
  seaSkirt = 0,
  worldOffset?: [number, number],
  ridged = false
): number {
  if (ridged) {
    // Domain-warped Sahyadri / Deccan trap massif with directional descending spurs & V-shaped gullies
    const wShiftX = (noise2(px * 0.0045 + seed, pz * 0.0045 - seed * 0.3) - 0.5) * 92;
    const wShiftZ = (noise2(px * 0.0045 + seed + 13.7, pz * 0.0045 + 7.1) - 0.5) * 92;
    const wx = px + wShiftX;
    const wz = pz + wShiftZ;

    // Massif spine envelope elongated along major range axis with organic coastal flank
    const u = wx / (width * 0.5);
    const v = wz / (depth * 0.5);
    const alongMajor = width >= depth ? Math.abs(u) : Math.abs(v);
    const acrossMinor = width >= depth ? Math.abs(v) : Math.abs(u);
    const endTaper = 1.0 - SMOOTHSTEP(0.76, 1.02, alongMajor);
    const flankTaper = Math.pow(Math.max(0, 1.0 - acrossMinor * 0.96), 0.92);
    const envelope = endTaper * flankTaper;
    if (envelope <= 0.001) return 0;

    // Orient spurs ~38 deg off cardinal axes to break up grid alignment
    const sx = wx * 0.78 + wz * 0.62;
    const sz = -wx * 0.62 + wz * 0.78;

    // 4-octave ridged multifractal backbone (crisp spines + deep inter-ridge saddles)
    let sum = 0;
    let amp = 0.54;
    let freq = 0.0072;
    let weight = 1.0;
    for (let oct = 0; oct < 4; oct++) {
      const fX = oct === 0 ? freq * 0.72 : freq;
      const fZ = oct === 0 ? freq * 1.28 : freq;
      const n = noise2(sx * fX + seed * (oct + 1.7), sz * fZ + seed * (oct * 0.91));
      let signal = 1.0 - Math.abs(n * 2.0 - 1.0);
      signal = Math.pow(signal, 1.55) * weight;
      weight = Math.max(0.18, Math.min(1.0, signal * 1.85));
      sum += signal * amp;
      freq *= 2.08;
      amp *= 0.48;
    }

    // Sharp V-shaped coastal erosion gullies carved into flanks
    const gNoiseA = Math.abs(noise2(sx * 0.019 + seed * 2.3, sz * 0.013 - 4.1) * 2.0 - 1.0);
    const gNoiseB = Math.abs(noise2(wx * 0.031 - 5.2, wz * 0.031 + seed * 1.4) * 2.0 - 1.0);
    const vNotch = (1.0 - Math.pow(gNoiseA, 0.72)) * 0.24 + (1.0 - Math.pow(gNoiseB, 0.78)) * 0.11;

    const rawH = Math.max(0, (Math.min(1.18, sum) - vNotch * 0.75) * maxHeight * envelope);

    // Subtle Deccan trap plateau / horizontal basalt bench stepping (Matheran / Uran stepped cliffs)
    const stepSize = maxHeight * 0.185;
    const stepIdx = Math.floor(rawH / stepSize);
    const stepFrac = rawH / stepSize - stepIdx;
    const terraced = (stepIdx + SMOOTHSTEP(0.24, 0.68, stepFrac)) * stepSize;
    let h = rawH * 0.56 + terraced * 0.44;

    // Restrained flat-topped mesa cap above 78% elevation
    const capH = maxHeight * 0.78;
    if (h > capH) {
      h = capH + (h - capH) * 0.34;
    }
    return h;
  }

  const warpX = (noise2(px * 0.022 + seed, pz * 0.022) - 0.5) * 0.55;
  const warpZ = (noise2(px * 0.022 + seed + 11, pz * 0.022 + 7) - 0.5) * 0.55;

  const ux = px / (width * 0.46) + warpX;
  const uz = pz / (depth * 0.46) + warpZ;
  const rx = ux * 0.82 + uz * 0.57;
  const rz = -ux * 0.57 + uz * 0.82;
  const polyDist = Math.max(
    Math.abs(rx) * 0.88 + Math.abs(rz) * 0.36,
    Math.abs(rz) * 0.88 + Math.abs(rx) * 0.36
  );
  const envelope = Math.pow(Math.max(0, 1 - polyDist), 1.3);

  const n1 = Math.abs(noise2(px * 0.036 + seed, pz * 0.036) * 2 - 1);
  const n2 = noise2(px * 0.088 + seed * 1.7, pz * 0.088);
  const ridge = (1.0 - n1) * 0.66 + n2 * 0.34;

  if (seaSkirt > 0 && polyDist >= 0.88) {
    return -seaSkirt * Math.min(1, (polyDist - 0.88) / 0.25);
  }
  let h = Math.max(-seaSkirt, ridge * maxHeight * envelope - (polyDist > 0.78 ? (polyDist - 0.78) * seaSkirt : 0));
  if (worldOffset) {
    const corrDist = getMinCorridorDistXZ(px + worldOffset[0], pz + worldOffset[1]);
    // Smooth wide terrain taper so no serrated hill edge ever intrudes on Zone 3 or rail/road corridors
    h *= SMOOTHSTEP(16, 30, corrDist);
  }
  return h;
}

/** Evaluates Green Zone Hill multi-octave Konkan saddle-ridge & terraced heightfield at world (wx, wz) */
export function sampleGreenZoneHillWorldHeight(wx: number, wz: number): number {
  const px = wx - 142;
  const pz = wz - 54;
  const width = 134;
  const depth = 152;
  const seed = 5.7;
  const warpX = (noise2(px * 0.02 + seed, pz * 0.02) - 0.5) * 0.45;
  const warpZ = (noise2(px * 0.02 + seed + 11, pz * 0.02 + 7) - 0.5) * 0.45;
  const ux = px / (width * 0.46) + warpX;
  const uz = pz / (depth * 0.46) + warpZ;
  const rx = ux * 0.82 + uz * 0.57;
  const rz = -ux * 0.57 + uz * 0.82;
  const polyDist = Math.max(
    Math.abs(rx) * 0.88 + Math.abs(rz) * 0.36,
    Math.abs(rz) * 0.88 + Math.abs(rx) * 0.36
  );
  const envelope = Math.pow(Math.max(0, 1 - polyDist), 1.25);

  // Broad asymmetrical Konkan saddle ridge + multi-octave gullies + mild terrace steps
  const oct1 = 1.0 - Math.abs(noise2(px * 0.028 + seed, pz * 0.028) * 2 - 1);
  const oct2 = noise2(px * 0.068 + seed * 1.9, pz * 0.068);
  const oct3 = noise2(px * 0.145 + seed * 3.1, pz * 0.145);
  const gully = Math.abs(noise2(px * 0.048 + 3.2, pz * 0.048 - 1.7) * 2 - 1);
  let ridge = oct1 * 0.54 + oct2 * 0.28 + oct3 * 0.18 - (1.0 - gully) * 0.14;
  // Gentle laterite contour terracing
  const rawH = Math.max(0, ridge * 10.2 * envelope);
  const terraced = Math.floor(rawH * 0.45) / 0.45;
  let h = rawH * 0.72 + terraced * 0.28;

  // Carve flat hilltop VTS terrace around (142, 54) smoothly
  const dTop = Math.hypot(wx - 142, wz - 54);
  if (dTop < 12.0) {
    const flatH = 7.4;
    h = THREE.MathUtils.lerp(flatH, h, SMOOTHSTEP(5.2, 12.0, dTop));
  }

  // Smooth taper to -0.05 at corridor borders so edges tuck cleanly beneath roads & retaining walls
  const corrDist = getMinCorridorDistXZ(wx, wz);
  h *= SMOOTHSTEP(15.5, 29.0, corrDist);
  if (corrDist < 15.5) return -0.06;
  return h;
}

/** Evaluates Green Zone Hill + East Foothill elevation at any world (wx, wz) for safe placement */
export function sampleMainlandHillHeight(wx: number, wz: number): number {
  const hGreen = sampleGreenZoneHillWorldHeight(wx, wz);
  const hEast = sampleMultiSpurHillHeight(wx - 285, wz - 110, 180, 320, 14.5, 8.2, 0, [285, 110]);
  return Math.max(hGreen, hEast);
}

function createGreenKonkanHillGeometry(): THREE.BufferGeometry {
  const width = 134;
  const depth = 152;
  const segs = 64;
  const geo = new THREE.PlaneGeometry(width, depth, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const pz = pos.getZ(i);
    const h = sampleGreenZoneHillWorldHeight(px + 142, pz + 54);
    pos.setY(i, h);
  }
  geo.computeVertexNormals();

  // Slope + elevation vertex-color splatting (Grass hollows, Basalt scarps, Lateritic ridge crests)
  const norm = geo.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cGrassA = new THREE.Color('#4f733b');
  const cGrassB = new THREE.Color('#658545');
  const cBasalt = new THREE.Color('#625c53');
  const cLaterite = new THREE.Color('#8a6248');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const h = pos.getY(i);
    const pz = pos.getZ(i);
    const ny = norm.getY(i);
    const nVar = noise2(px * 0.09 + 2.1, pz * 0.09);

    tmp.copy(cGrassA).lerp(cGrassB, nVar);
    // Ridge crests & drainage cuts -> warm lateritic reddish-brown soil
    if (h > 4.6) {
      const latFactor = Math.min(0.68, (h - 4.6) * 0.16);
      tmp.lerp(cLaterite, latFactor);
    }
    // Steep scarps -> exposed weathered Deccan basalt
    if (ny < 0.84) {
      const rockFactor = SMOOTHSTEP(0.84, 0.56, ny);
      tmp.lerp(cBasalt, rockFactor);
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function createIrregularRidgeGeometry(
  width: number,
  depth: number,
  maxHeight: number,
  seed: number,
  colorsRGB: [string, string, string],
  seaSkirt = 0,
  worldOffset?: [number, number],
  ridged = false,
  segsX = 64,
  segsZ = 64
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, depth, segsX, segsZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const pz = pos.getZ(i);
    const h = sampleMultiSpurHillHeight(px, pz, width, depth, maxHeight, seed, seaSkirt, worldOffset, ridged);
    pos.setY(i, h);
    if (ridged) {
      // Elevation-driven V maps horizontal rock strata bands straight across steep cliff scarps
      uv.setXY(i, px * 0.024 + pz * 0.009, h * 0.062 + pz * 0.015);
    } else {
      uv.setXY(i, px * 0.018, pz * 0.018 + h * 0.045);
    }
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();

  const norm = geo.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cols = segsX + 1;
  const rows = segsZ + 1;

  const c0 = new THREE.Color(colorsRGB[0]);
  const c1 = new THREE.Color(colorsRGB[1]);
  const c2 = new THREE.Color(colorsRGB[2]);
  const cForestDark = new THREE.Color('#1e301d');
  const cScrubOlive = new THREE.Color('#2f4226');
  const cValleyShadow = new THREE.Color('#162116');
  const cBasaltDark = new THREE.Color('#2d3033');
  const cBasaltWarm = new THREE.Color('#434342');
  const cCrestDry = new THREE.Color('#4b513e');
  const cCrestStone = new THREE.Color('#57564d');
  const cBaseFade = new THREE.Color('#1e2719');
  const tmp = new THREE.Color();
  const strataCol = new THREE.Color();
  const crestCol = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const h = pos.getY(i);
    const pz = pos.getZ(i);
    const ny = norm.getY(i);
    const ratio = Math.max(0, Math.min(1, h / maxHeight));

    // Grid-neighbor concavity / valley curvature for simulated gully ambient occlusion
    const gx = i % cols;
    const gz = Math.floor(i / cols);
    const hL = pos.getY(gx > 0 ? i - 1 : i);
    const hR = pos.getY(gx < cols - 1 ? i + 1 : i);
    const hU = pos.getY(gz > 0 ? i - cols : i);
    const hD = pos.getY(gz < rows - 1 ? i + cols : i);
    const curv = h - 0.25 * (hL + hR + hU + hD);

    const nPatch = noise2(px * 0.022 + seed, pz * 0.022 - seed * 0.4);
    const nStrata = noise2(px * 0.068 + 4.3, pz * 0.068 + seed);

    if (ridged) {
      // Lower & mid slopes: rich dark monsoon green-olive
      tmp.copy(cForestDark).lerp(cScrubOlive, SMOOTHSTEP(0.25, 0.78, nPatch));

      // Carved deep valleys & gullies: damp shadowed forest + concave valley AO
      if (curv < -0.05) {
        const valleyMix = SMOOTHSTEP(-0.05, -1.65, curv);
        tmp.lerp(cValleyShadow, valleyMix * 0.72);
      }

      // Restrained ridge crest weathering (avoids dusty khaki wash)
      if (ratio > 0.64 && curv > 0.05) {
        const crestExposure = SMOOTHSTEP(0.64, 0.92, ratio) * SMOOTHSTEP(0.05, 0.95, curv);
        crestCol.copy(cCrestDry).lerp(cCrestStone, nPatch);
        tmp.lerp(crestCol, Math.min(0.48, crestExposure * 0.55));
      }

      // Steep cliff scarps (normal.y < 0.70 -> full cool slate-basalt below 0.62)
      if (ny < 0.72) {
        const cliffMix = SMOOTHSTEP(0.72, 0.56, ny);
        const strataBand = 0.5 + 0.5 * Math.sin(h * 0.68 + nStrata * 2.2);
        strataCol.copy(cBasaltDark).lerp(cBasaltWarm, strataBand * 0.8);
        tmp.lerp(strataCol, cliffMix * 0.94);
      }

      // Concave gully occlusion + subtle ridge rim contrast
      const valleyAo = curv < 0 ? Math.max(0.58, 1.0 + curv * 0.22) : Math.min(1.06, 1.0 + curv * 0.04);
      tmp.multiplyScalar(valleyAo);

      // Smooth dark coastal earth fade at base seam where hills meet flat terrain
      if (h < 4.2) {
        const baseMix = SMOOTHSTEP(4.2, 0.15, h);
        tmp.lerp(cBaseFade, baseMix * 0.68);
      }
    } else {
      if (ratio < 0.5) tmp.copy(c0).lerp(c1, ratio * 2);
      else tmp.copy(c1).lerp(c2, (ratio - 0.5) * 2);
      if (ny < 0.78) {
        tmp.lerp(cBasaltDark, SMOOTHSTEP(0.78, 0.52, ny) * 0.52);
      }
      if (h < 1.2) {
        tmp.lerp(cBaseFade, SMOOTHSTEP(1.2, 0.0, h) * 0.42);
      }
    }

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/** Smooth organic Nhava Creek north shore edge evaluator so trees sit naturally on the peninsula */
export function sampleNorthBankShoreZ(x: number): number {
  const base = -107 - Math.max(0, x - 60) * 0.022;
  const wave1 = Math.sin(x * 0.028) * 6.5 + Math.cos(x * 0.068) * 3.2;
  const coves = (noise2(x * 0.04, 3.1) - 0.5) * 9.0;
  return Math.min(-99, base + wave1 + coves);
}

/** Smooth organic Nhava Creek south shore edge (cleanly north of rail embankment & yard) */
export function sampleSouthCreekShoreZ(x: number): number {
  const base = -90.5 - Math.max(0, x - 110) * 0.015;
  const wave = Math.sin(x * 0.024 + 0.9) * 2.4 + Math.cos(x * 0.058) * 1.2;
  return Math.min(-89.8, base + wave);
}

/** Smooth outer northern headland contour for Nhava/Ulwe Mangrove Peninsula */
export function sampleNorthBankOuterZ(x: number): number {
  const t = Math.max(0, Math.min(1, (x + 62) / 560));
  const arc = -132 - Math.pow(t, 0.72) * 172;
  const undul = Math.sin(x * 0.019 + 0.4) * 5.5 + Math.cos(x * 0.042) * 2.8;
  return arc + undul;
}

interface NorthPeninsulaShoreData {
  visibleCurve: [number, number][];
  mangroveRing: [number, number][];
}

let cachedNorthPeninsulaShore: NorthPeninsulaShoreData | null = null;

function getNorthPeninsulaShoreData(): NorthPeninsulaShoreData {
  if (cachedNorthPeninsulaShore) return cachedNorthPeninsulaShore;
  const southBankRaw: [number, number][] = [];
  for (let x = 520; x >= -32; x -= 20) {
    southBankRaw.push([x, sampleNorthBankShoreZ(x)]);
  }
  const outerNorthRaw: [number, number][] = [
    [-32, sampleNorthBankShoreZ(-32)],
    [-48, -108],
    [-59, -120],
    [-61, -135],
    [-54, -150],
    [-40, -168],
  ];
  for (let x = -12; x <= 520; x += 28) {
    outerNorthRaw.push([x, sampleNorthBankOuterZ(x)]);
  }
  const visibleCurve = sampleSmoothCurve2D(
    [...southBankRaw, ...outerNorthRaw.slice(1)],
    260,
    0.48
  );
  const mangroveRing: [number, number][] = [
    [2400, -118],
    ...visibleCurve,
    [2400, -365],
  ];
  cachedNorthPeninsulaShore = { visibleCurve, mangroveRing };
  return cachedNorthPeninsulaShore;
}

function pointInPoly2D(px: number, pz: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const zi = poly[i][1];
    const xj = poly[j][0];
    const zj = poly[j][1];
    const intersect = zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Exact shoreline distance (world units) from (wx, wz) to the Nhava mangrove peninsula edge */
export function getNorthPeninsulaShoreDist(wx: number, wz: number): number {
  const { visibleCurve } = getNorthPeninsulaShoreData();
  return distToPolylineXZ(wx, wz, visibleCurve);
}

/** Exact land-containment test against the curved Nhava mangrove peninsula polygon */
export function isInsideNorthPeninsula(wx: number, wz: number, inset = 2.2): boolean {
  if (wx < -61 || wx > 518 || wz < -310 || wz > -96) return false;
  const { visibleCurve, mangroveRing } = getNorthPeninsulaShoreData();
  if (!pointInPoly2D(wx, wz, mangroveRing)) return false;
  return distToPolylineXZ(wx, wz, visibleCurve) >= inset;
}

/** Evaluates terrain Y on top of the Nhava peninsula (base slab 0.21 + inland mangroveRidge) */
export function sampleNorthPeninsulaWorldY(wx: number, wz: number): number {
  const baseSlabY = 0.21;
  if (!isInsideNorthPeninsula(wx, wz, 1.5)) return baseSlabY;
  const px = wx - 155;
  const pz = wz + 185;
  const rawRidge = sampleMultiSpurHillHeight(px, pz, 340, 115, 6.0, 11.3, 0);
  const edgeFade = SMOOTHSTEP(3.0, 14.0, getNorthPeninsulaShoreDist(wx, wz));
  const ridgeH = Math.max(0, rawRidge * edgeFade);
  return Math.max(baseSlabY, 0.16 + ridgeH);
}

function attachMangroveGroundShader(mat: THREE.MeshStandardMaterial): void {
  if (mat.userData.mangroveGroundAttached) return;
  mat.userData.mangroveGroundAttached = true;
  mat.customProgramCacheKey = () => 'jnpa_mangrove_ground_v1';
  mat.onBeforeCompile = (shader) => {
    if (!shader.vertexShader.includes('vMangWorldPos')) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMangWorldPos;')
        .replace(
          '#include <worldpos_vertex>',
          '#include <worldpos_vertex>\nvMangWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;'
        );
    }
    if (!shader.fragmentShader.includes('vMangWorldPos')) {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vMangWorldPos;
float mgHash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float mgNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mgHash21(i), mgHash21(i + vec2(1.0, 0.0)), u.x),
    mix(mgHash21(i + vec2(0.0, 1.0)), mgHash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
vec2 mgXz = vMangWorldPos.xz;
float mgMacro = mgNoise(mgXz * 0.045) * 0.6 + mgNoise(mgXz * 0.14) * 0.4;
float mgClump = mgNoise(mgXz * 0.062 + vec2(4.2, 1.7)) * 0.65 + mgNoise(mgXz * 0.16) * 0.35;
vec3 mgHumus = vec3(0.14, 0.13, 0.09);
vec3 mgMoss = vec3(0.20, 0.25, 0.15);
vec3 mgTint = mix(mgHumus, mgMoss, smoothstep(0.32, 0.72, mgMacro));
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * mgTint * 2.15, 0.58);
float canopyAO = mix(0.62, 1.0, smoothstep(0.34, 0.68, 1.0 - mgClump));
diffuseColor.rgb *= canopyAO;`
        );
    }
  };
}

const mapLabelCache = new Map<string, THREE.CanvasTexture>();
function getMapLabelTexture(code: string, subtitle: string, accent: string): THREE.CanvasTexture {
  const key = `${code}-${subtitle}`;
  const cached = mapLabelCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 144;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  ctx.fillStyle = accent;
  ctx.fillRect(14, 14, w - 28, 10);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 42px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(code, w / 2, 62);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '700 22px Inter, Arial, sans-serif';
  ctx.fillText(subtitle, w / 2, 108);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  mapLabelCache.set(key, tex);
  return tex;
}

function buildOutlineRibbon(pts: [number, number][], width = 0.55, y = 0.65): THREE.BufferGeometry | null {
  const closed = [...pts, pts[0]];
  return buildPolylineRibbonGeometry(closed, width, y - 0.04, y + 0.04);
}

/** Builds a sloped, flared bridge-throat transition connecting bridge abutment seamlessly to mainland road Y */
export function buildSlopedThroatGeometry(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  wStart: number,
  wEnd: number,
  yStart: number,
  yEnd: number,
  yBottom = 0.46
): THREE.BufferGeometry {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz) || 1;
  const px = -dz / len;
  const pz = dx / len;
  const hw0 = wStart * 0.5;
  const hw1 = wEnd * 0.5;

  const l0x = ax - px * hw0;
  const l0z = az - pz * hw0;
  const r0x = ax + px * hw0;
  const r0z = az + pz * hw0;
  const l1x = bx - px * hw1;
  const l1z = bz - pz * hw1;
  const r1x = bx + px * hw1;
  const r1z = bz + pz * hw1;

  const positions = [
    // Top face (0,1,2,3)
    l0x, yStart, l0z,
    r0x, yStart, r0z,
    l1x, yEnd, l1z,
    r1x, yEnd, r1z,
    // Bottom skirt vertices (4,5,6,7)
    l0x, yBottom, l0z,
    r0x, yBottom, r0z,
    l1x, yBottom, l1z,
    r1x, yBottom, r1z,
  ];
  const uvs = [
    0, 0, 1, 0, 0, 1, 1, 1,
    0, 0, 1, 0, 0, 1, 1, 1,
  ];
  const indices = [
    0, 1, 2, 1, 3, 2,
    0, 2, 4, 2, 6, 4,
    1, 5, 3, 3, 5, 7,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** Builds a concave quarter-circle corner fillet patch at vertex (cx, cz) with arm directions (dx1,dz1) and (dx2,dz2) */
export function buildFilletedCornerGeo(
  cx: number,
  cz: number,
  dx1: number,
  dz1: number,
  dx2: number,
  dz2: number,
  radius: number,
  yTop: number,
  steps = 8
): THREE.BufferGeometry {
  const ox = cx + (dx1 + dx2) * radius;
  const oz = cz + (dz1 + dz2) * radius;
  const arcPts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * (Math.PI * 0.5);
    const ca = Math.cos(theta);
    const sa = Math.sin(theta);
    // Sweep from P1 = O - dir2*r to P2 = O - dir1*r
    const ax = ox - (dx2 * ca + dx1 * sa) * radius;
    const az = oz - (dz2 * ca + dz1 * sa) * radius;
    arcPts.push([ax, az]);
  }
  // Ensure +Y upward normal via cross((P1 - C) x (P2 - C)).y > 0
  const crossY =
    (arcPts[0][0] - cx) * (arcPts[steps][1] - cz) -
    (arcPts[0][1] - cz) * (arcPts[steps][0] - cx);
  // In Three.js XZ plane, (v1 x v2).y = v1.z * v2.x - v1.x * v2.z
  const normalY =
    (arcPts[0][1] - cz) * (arcPts[steps][0] - cx) -
    (arcPts[0][0] - cx) * (arcPts[steps][1] - cz);
  void crossY;
  if (normalY < 0) arcPts.reverse();

  const positions: number[] = [cx, yTop, cz];
  const uvs: number[] = [0.5, 0.5];
  const indices: number[] = [];
  for (let i = 0; i < arcPts.length; i++) {
    positions.push(arcPts[i][0], yTop, arcPts[i][1]);
    uvs.push(i / steps, 1);
    if (i < arcPts.length - 1) {
      indices.push(0, i + 1, i + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** Flat rectangular quad in XZ at elevation yTop */
export function buildFlatRectGeo(x0: number, z0: number, x1: number, z1: number, yTop: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(Math.abs(x1 - x0), Math.abs(z1 - z0));
  g.rotateX(-Math.PI / 2);
  g.translate((x0 + x1) * 0.5, yTop, (z0 + z1) * 0.5);
  return g;
}

/** Builds crisp UV-independent dashed white stripe quads along any 2D polyline */
export function buildDashedStripeGeo(
  pts: [number, number][],
  width: number,
  y: number,
  dashLen = 1.0,
  gapLen = 0.85
): THREE.BufferGeometry | null {
  if (pts.length < 2) return null;
  const hw = width * 0.5;
  const positions: number[] = [];
  const indices: number[] = [];
  const period = dashLen + gapLen;
  let distAcc = 0;

  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const segLen = Math.hypot(bx - ax, bz - az);
    if (segLen < 1e-4) continue;
    const ux = (bx - ax) / segLen;
    const uz = (bz - az) / segLen;
    const px = -uz * hw;
    const pz = ux * hw;

    let localPos = 0;
    let guard = 0;
    while (localPos < segLen - 1e-4 && guard++ < 4096) {
      const phase = ((distAcc + localPos) % period + period) % period;
      if (phase < dashLen - 1e-4) {
        const remDash = Math.max(1e-3, dashLen - phase);
        const stepEnd = Math.min(segLen, localPos + remDash);
        if (stepEnd - localPos > 0.08) {
          const sx = ax + ux * localPos;
          const sz = az + uz * localPos;
          const ex = ax + ux * stepEnd;
          const ez = az + uz * stepEnd;
          const base = positions.length / 3;
          positions.push(
            sx - px, y, sz - pz,
            sx + px, y, sz + pz,
            ex - px, y, ez - pz,
            ex + px, y, ez + pz
          );
          indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        }
        localPos = Math.max(localPos + 1e-3, stepEnd);
      } else {
        const remGap = Math.max(1e-3, period - phase);
        localPos = Math.min(segLen, localPos + remGap);
      }
    }
    distAcc += segLen;
  }

  if (indices.length === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function JnpaBaseMap({
  selectedId,
  showLabels,
  onSelectSection,
}: {
  selectedId: string | null;
  showLabels: boolean;
  onSelectSection: (id: string) => void;
}) {
  const showNature = usePortStore((s) => s.layers.nature);
  const concretePbr = useMemo(() => getQuayConcreteTextures(false), []);
  const yardPbr = useMemo(() => getQuayConcreteTextures(true), []);
  const asphaltPbr = useMemo(() => getAsphaltRoadTextures(1, 1), []);
  const ballastPbr = useMemo(() => getRailBallastTextures(), []);
  const curbPbr = useMemo(() => getSafetyCurbTextures(18), []);
  const longCurbTex = useMemo(() => getLongitudinalCurbTexture(), []);
  const foliagePbr = useMemo(() => getFoliageCanopyPbrTextures(), []);
  const barkPbr = useMemo(() => getTreeBarkPbrTextures(), []);
  const mountainPbr = useMemo(() => getSahyadriMountainTextures(), []);
  const rightGroundPbr = useMemo(() => getRightGroundEarthTextures(), []);
  const groveShadowTex = useMemo(() => getGroveGroundShadowTexture(), []);
  const mangrovePbr = useMemo(() => getCoastalTerrainTextures('mangrove'), []);
  const hillEarthPbr = useMemo(() => getGreenHillEarthTextures(), []);
  const wetMudPbr = useMemo(() => getWetMudflatTextures(), []);
  const greenHillMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const mainlandMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const mangroveGroundMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const embankmentMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const ballastMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const secFMatRef = useRef<THREE.MeshStandardMaterial>(null);

  useLayoutEffect(() => {
    [mainlandMatRef.current, embankmentMatRef.current, ballastMatRef.current, secFMatRef.current].forEach((m) => {
      if (m) attachCorridorXRayShader(m, 'surface');
    });
    if (mangroveGroundMatRef.current) {
      attachMangroveGroundShader(mangroveGroundMatRef.current);
    }
  }, []);

  // 1. Coastal Geography: Organic Nhava Mangroves, Seamless Mainland, Konkan Green Hill & Sahyadris
  const {
    mainlandGeo,
    northMangroveGeo,
    northMudflatGeo,
    greenHillGeo,
    hillsGeo,
  } = useMemo(() => {
    // Smooth curved southern creek shoreline + rounded western cape (zero sharp corners)
    const southCreekRaw: [number, number][] = [
      [-8, -72],
      [-9, -81],
      [-6, -87],
      [18, sampleSouthCreekShoreZ(18)],
    ];
    for (let x = 42; x <= 540; x += 24) {
      southCreekRaw.push([x, sampleSouthCreekShoreZ(x)]);
    }
    const southCreekSmooth = sampleSmoothCurve2D(southCreekRaw, 180, 0.45);
    const westCoastSmooth = sampleSmoothCurve2D(
      [
        [-8, 6],
        [-13, 8],
        [-13, 38],
        [-8, 42],
        [-10, 62],
        [-18, 86],
        [-26, 94],
        [-28, 128],
        [-42, 168],
        [-50, 210],
        [-64, 340],
      ],
      80,
      0.32
    );
    const mainlandRing: [number, number][] = [
      [-8, -72],
      ...southCreekSmooth,
      [2400, -104],
      [2400, 2400],
      [480, 2400],
      [120, 950],
      ...westCoastSmooth.slice().reverse(),
    ];
    const main = buildPolygonExtrudeGeometry(mainlandRing, 0.8, false);

    // Smooth curved Nhava / Ulwe Mangrove Peninsula (single source of truth shared with tree scatterers)
    const { visibleCurve: visiblePeninsulaCurve, mangroveRing } = getNorthPeninsulaShoreData();
    const northMang = buildPolygonExtrudeGeometry(mangroveRing, 0.56, false);

    // Subtle smooth coastal tidal mudflat margin hugging the peninsula perimeter uniformly outward
    const mudPts = offsetPolyline2D(visiblePeninsulaCurve, -2.4);
    const mudRing: [number, number][] = [
      [520, -120],
      ...mudPts,
      [520, -310],
    ];
    const northMud = buildPolygonExtrudeGeometry(mudRing, 0.34, false);

    // Corridor-carved Konkan Green Zone Hill + East foothills + rugged Sahyadri Deccan-trap range
    const greenHillGeoBuilt = createGreenKonkanHillGeometry();
    const eastFoothill = createIrregularRidgeGeometry(180, 320, 14.5, 8.2, ['#223420', '#2d4026', '#3c4932'], 0, [285, 110], false, 48, 48);
    const mangroveRidge = createIrregularRidgeGeometry(340, 115, 6.0, 11.3, ['#2d3b27', '#3a4930', '#48543a'], 0, undefined, false, 48, 32);
    // Mask mangroveRidge strictly inside peninsula shoreline so no straight ridge edge ever pokes into the creek/sea
    const mrPos = mangroveRidge.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < mrPos.count; i++) {
      const wx = mrPos.getX(i) + 155;
      const wz = mrPos.getZ(i) - 185;
      const sDist = getNorthPeninsulaShoreDist(wx, wz);
      if (!isInsideNorthPeninsula(wx, wz, 2.5)) {
        mrPos.setY(i, -0.65);
      } else {
        mrPos.setY(i, mrPos.getY(i) * SMOOTHSTEP(3.0, 14.0, sDist));
      }
    }
    mangroveRidge.computeVertexNormals();
    const sahyadriNorth = createIrregularRidgeGeometry(1400, 280, 58, 9.1, ['#243522', '#3a4a2e', '#6d6553'], 0, undefined, true, 96, 32);
    const sahyadriEast = createIrregularRidgeGeometry(340, 1850, 54, 13.7, ['#243522', '#3a4a2e', '#6d6553'], 0, undefined, true, 36, 112);
    const sahyadriSouth = createIrregularRidgeGeometry(1350, 260, 48, 17.4, ['#243522', '#3a4a2e', '#6d6553'], 0, undefined, true, 96, 30);

    const hills = buildMergedGeometry([
      { geo: eastFoothill, pos: [285, 0.32, 110] },
      { geo: mangroveRidge, pos: [155, 0.16, -185] },
      { geo: sahyadriNorth, pos: [840, -0.38, -460] },
      { geo: sahyadriEast, pos: [620, -0.38, 80] },
      { geo: sahyadriSouth, pos: [780, -0.38, 520] },
    ]);
    eastFoothill.dispose();
    mangroveRidge.dispose();
    sahyadriNorth.dispose();
    sahyadriEast.dispose();
    sahyadriSouth.dispose();

    return {
      mainlandGeo: main,
      northMangroveGeo: northMang,
      northMudflatGeo: northMud,
      greenHillGeo: greenHillGeoBuilt,
      hillsGeo: hills,
    };
  }, []);

  // 2. Exact 6 Offshore Terminals + Realistic Asphalt-Paved Concrete Approach Bridges & Parapet Curbs
  const {
    terminals,
    bmctCopingGeo,
    bridgesGeo,
    bridgeAsphaltGeo,
    bridgeParapetsGeo,
    bridgePilingsGeo,
    quayCurbsGeo,
    craneRailsGeo,
    bollardTransforms,
    fenderTransforms,
  } = useMemo(() => {
    const makeRect = (x0: number, z0: number, w: number, l: number): [number, number][] => [
      [x0, z0],
      [x0 + w, z0],
      [x0 + w, z0 + l],
      [x0, z0 + l],
    ];
    const rotateRing = (pts: [number, number][], cx: number, cz: number, rad: number): [number, number][] => {
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      return pts.map(([x, z]) => {
        const dx = x - cx;
        const dz = z - cz;
        return [cx + dx * c + dz * s, cz - dx * s + dz * c];
      });
    };

    const nsigtRing = makeRect(-32, -74, 8, 26);
    const nsictRing = makeRect(-32, -46, 8, 44);
    const nsftRing = makeRect(-32, 0, 8, 48);
    const gtiRing = rotateRing(makeRect(-44, 46, 8, 46), -40, 69, -0.35);
    // Chamfered offshore BPCL Liquid / Coastal Feeder jetty head + rotated BMCT 42u x 84u slab
    const bx0 = BPCL_JETTY_RECT.x0;
    const bz0 = BPCL_JETTY_RECT.z0;
    const bx1 = bx0 + BPCL_JETTY_RECT.w;
    const bz1 = bz0 + BPCL_JETTY_RECT.l;
    const bpclRing: [number, number][] = [
      [bx0, bz0 + 2.2],
      [bx0 + 2.2, bz0],
      [bx1 - 1.5, bz0],
      [bx1, bz0 + 1.5],
      [bx1, bz1 - 1.5],
      [bx1 - 1.5, bz1],
      [bx0 + 2.2, bz1],
      [bx0, bz1 - 2.2],
    ];
    const bmctRing = rotateRing(
      makeRect(
        BMCT_CENTER_X + BMCT_SLAB_LOCAL.minLx,
        BMCT_CENTER_Z + BMCT_SLAB_LOCAL.minLz,
        BMCT_SLAB_LOCAL.maxLx - BMCT_SLAB_LOCAL.minLx,
        BMCT_SLAB_LOCAL.maxLz - BMCT_SLAB_LOCAL.minLz
      ),
      BMCT_CENTER_X,
      BMCT_CENTER_Z,
      BMCT_ROT_Y
    );

    const defs: { id: string; color: string; ring: [number, number][]; yTop: number; fill: string }[] = [
      { id: 'NSIGT', color: '#14b8a6', ring: nsigtRing, yTop: 0.62, fill: '#b8b1a6' },
      { id: 'NSICT', color: '#ef4444', ring: nsictRing, yTop: 0.62, fill: '#b0a99e' },
      { id: 'NSFT', color: '#eab308', ring: nsftRing, yTop: 0.62, fill: '#bab2a7' },
      { id: 'GTI', color: '#a855f7', ring: gtiRing, yTop: 0.62, fill: '#b2aba0' },
      { id: 'BPCL', color: '#06b6d4', ring: bpclRing, yTop: BPCL_JETTY_RECT.yTop, fill: '#cbd5e1' },
      { id: 'BMCT', color: '#22c55e', ring: bmctRing, yTop: BMCT_TOP_Y, fill: '#96948e' },
    ];

    const bmctCopingGeo = buildPolylineRibbonGeometry([...bmctRing, bmctRing[0]], 0.42, BMCT_TOP_Y - 0.02, BMCT_TOP_Y + 0.02);

    const terminalItems = defs.map((d) => ({
      ...d,
      geo: buildPolygonExtrudeGeometry(d.ring, d.yTop + 0.35, false)!,
      outlineGeo: buildOutlineRibbon(d.ring, 0.72, d.yTop + 0.04)!,
    }));

    // Sealed Concrete Approach Bridges overlapping 5+ meters into both offshore piers and mainland road junctions
    const bridgeRuns = PORT_BRIDGE_RUNS;

    const bParts: GeometryPart[] = [];
    const bAsphaltParts: GeometryPart[] = [];
    const bParapetParts: GeometryPart[] = [];
    const pilingParts: GeometryPart[] = [];
    const pileGeo = new THREE.CylinderGeometry(0.24, 0.30, 1.35, 8);
    const crossCapGeo = new THREE.BoxGeometry(0.45, 0.22, 1.0);

    bridgeRuns.forEach((b) => {
      const smoothBridgePts =
        b.pts.length >= 3 ? sampleSmoothCurve2D(b.pts, 36, 0.35) : b.pts;
      const g = buildPolylineRibbonGeometry(smoothBridgePts, b.w, 0.25, 0.64);
      if (g) bParts.push({ geo: g, pos: [0, 0, 0] });

      // Real dark-grey asphalt carriageway down bridge center (leaves concrete shoulders for barriers)
      const aspW = Math.max(1.25, b.w - 0.48);
      const asp = buildPolylineRibbonGeometry(smoothBridgePts, aspW, 0.62, 0.665);
      if (asp) bAsphaltParts.push({ geo: asp, pos: [0, 0, 0] });

      // Smooth start abutment throat onto offshore pier / jetty / BMCT slab (eliminates vertical step at start end)
      if (b.id !== 'BMCT-MAINLAND-LINK') {
        const [sx0, sz0] = smoothBridgePts[0];
        const [sx1, sz1] = smoothBridgePts[1];
        const sLen = Math.hypot(sx1 - sx0, sz1 - sz0) || 1;
        const sux = (sx1 - sx0) / sLen;
        const suz = (sz1 - sz0) / sLen;
        const startTargetY =
          b.id === 'BMCT-CAUSEWAY'
            ? BMCT_TOP_Y + 0.01
            : b.id === 'FEEDER-SPUR-BRIDGE'
              ? BPCL_JETTY_RECT.yTop + 0.01
              : 0.622;
        const sThroatX = sx0 - sux * 1.4;
        const sThroatZ = sz0 - suz * 1.4;
        bParts.push({
          geo: buildSlopedThroatGeometry(sThroatX, sThroatZ, sx0, sz0, b.w + 0.9, b.w, startTargetY - 0.015, 0.64, 0.48),
          pos: [0, 0, 0],
        });
        bAsphaltParts.push({
          geo: buildSlopedThroatGeometry(sThroatX, sThroatZ, sx0, sz0, aspW + 0.7, aspW, startTargetY, 0.665, 0.50),
          pos: [0, 0, 0],
        });
      }

      // Flared, sloped bridge-throat transition ONLY where bridge meets mainland ROAD_SURFACE_Y (skip mid-bridge Y-fork!)
      if (b.id !== 'BMCT-CAUSEWAY' && b.id !== 'FEEDER-SPUR-BRIDGE') {
        const [ax, az] = smoothBridgePts[smoothBridgePts.length - 2];
        const [bx, bz] = smoothBridgePts[smoothBridgePts.length - 1];
        const bLen = Math.hypot(bx - ax, bz - az) || 1;
        const ux = (bx - ax) / bLen;
        const uz = (bz - az) / bLen;
        const throatEndX = bx + ux * 2.4;
        const throatEndZ = bz + uz * 2.4;
        bParts.push({
          geo: buildSlopedThroatGeometry(bx, bz, throatEndX, throatEndZ, b.w, b.w + 1.8, 0.64, ROAD_SURFACE_Y - 0.01, 0.45),
          pos: [0, 0, 0],
        });
        bAsphaltParts.push({
          geo: buildSlopedThroatGeometry(bx, bz, throatEndX, throatEndZ, aspW, aspW + 1.5, 0.665, ROAD_SURFACE_Y, 0.48),
          pos: [0, 0, 0],
        });
      }

      // Raised yellow-and-black side parapet barriers following curved bridge deck edges
      const edgeOff = b.w * 0.5 - 0.14;
      [-edgeOff, edgeOff].forEach((off) => {
        const pPts = offsetPolyline2D(smoothBridgePts, off);
        const pg = buildPolylineRibbonGeometry(pPts, 0.20, 0.63, 0.86);
        if (pg) bParapetParts.push({ geo: pg, pos: [0, 0, 0] });
      });

      for (let s = 0; s < smoothBridgePts.length - 1; s += 4) {
        const p0 = smoothBridgePts[s];
        const p1 = smoothBridgePts[Math.min(smoothBridgePts.length - 1, s + 1)];
        const segAng = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
        const nx = -Math.sin(segAng);
        const nz = Math.cos(segAng);
        const bentSpan = Math.max(0.55, b.w * 0.34);
        pilingParts.push(
          { geo: pileGeo, pos: [p0[0] + nx * bentSpan, -0.28, p0[1] + nz * bentSpan] },
          { geo: pileGeo, pos: [p0[0] - nx * bentSpan, -0.28, p0[1] - nz * bentSpan] },
          { geo: crossCapGeo, pos: [p0[0], 0.22, p0[1]], rot: [0, -segAng, 0], scale: [1, 1, b.w * 0.92] }
        );
      }
    });
    pileGeo.dispose();
    crossCapGeo.dispose();

    const mergedBridges = buildMergedGeometry(bParts);
    bParts.forEach((p) => p.geo.dispose());
    const mergedBridgeAsphalt = buildMergedGeometry(bAsphaltParts);
    bAsphaltParts.forEach((p) => p.geo.dispose());
    const mergedBridgeParapets = buildMergedGeometry(bParapetParts);
    bParapetParts.forEach((p) => p.geo.dispose());
    const mergedPilings = buildMergedGeometry(pilingParts);

    // Seaward safety curbs, twin recessed STS steel crane rails, bollards & rubber dock fenders
    const curbParts: GeometryPart[] = [];
    const railParts: GeometryPart[] = [];
    const bollards: { pos: [number, number, number]; rotY: number }[] = [];
    const fenders: { pos: [number, number, number]; rotY: number }[] = [];

    const straightPiers = [
      { cx: -28, cz: -61, len: 25, rotY: 0, yTop: 0.62, railSeaX: -3.2, railLandX: 1.3 },
      { cx: -28, cz: -24, len: 43, rotY: 0, yTop: 0.62, railSeaX: -3.2, railLandX: 1.3 },
      { cx: -28, cz: 24, len: 47, rotY: 0, yTop: 0.62, railSeaX: -3.2, railLandX: 1.3 },
      { cx: -40, cz: 69, len: 45, rotY: -0.35, yTop: 0.62, railSeaX: -3.2, railLandX: 1.3 },
      { cx: -86, cz: 152, len: 82, rotY: -0.35, yTop: 0.68, railSeaX: -25.1, railLandX: -22.2 },
    ];

    straightPiers.forEach((p) => {
      const c = Math.cos(p.rotY);
      const s = Math.sin(p.rotY);
      const toWorld = (lx: number, lz: number): [number, number] => [
        p.cx + lx * c + lz * s,
        p.cz - lx * s + lz * c,
      ];

      const curbEdgeX = p.railSeaX - 0.55;
      const cGeo = new THREE.BoxGeometry(0.28, 0.14, p.len);
      const [cwX, cwZ] = toWorld(curbEdgeX, 0);
      curbParts.push({ geo: cGeo, pos: [cwX, p.yTop + 0.06, cwZ], rot: [0, p.rotY, 0] });

      const rGeo = new THREE.BoxGeometry(0.14, 0.07, p.len - 1.0);
      [p.railSeaX + 0.35, p.railLandX].forEach((rx) => {
        const [rwX, rwZ] = toWorld(rx, 0);
        railParts.push({ geo: rGeo, pos: [rwX, p.yTop + 0.03, rwZ], rot: [0, p.rotY, 0] });
      });

      const steps = Math.floor(p.len / 5.5);
      for (let i = -Math.floor(steps / 2); i <= Math.floor(steps / 2); i++) {
        const lz = i * 5.2;
        const [bx, bz] = toWorld(curbEdgeX + 0.24, lz);
        bollards.push({ pos: [bx, p.yTop + 0.14, bz], rotY: p.rotY });

        const [fx, fz] = toWorld(curbEdgeX - 0.32, lz + 2.4);
        if (Math.abs(lz + 2.4) < p.len * 0.48) {
          fenders.push({ pos: [fx, p.yTop - 0.24, fz], rotY: p.rotY });
        }
      }
    });

    const curbsMerged = buildMergedGeometry(curbParts);
    curbParts.forEach((p) => p.geo.dispose());
    const railsMerged = buildMergedGeometry(railParts);
    railParts.forEach((p) => p.geo.dispose());

    return {
      terminals: terminalItems,
      bmctCopingGeo,
      bridgesGeo: mergedBridges,
      bridgeAsphaltGeo: mergedBridgeAsphalt,
      bridgeParapetsGeo: mergedBridgeParapets,
      bridgePilingsGeo: mergedPilings,
      quayCurbsGeo: curbsMerged,
      craneRailsGeo: railsMerged,
      bollardTransforms: bollards,
      fenderTransforms: fenders,
    };
  }, []);

  // Batched BPCL Offshore Liquid Jetty geometries (13 separate boxes -> 4 draw calls)
  const bpclDetailsGeos = useMemo(() => {
    const curbParts: GeometryPart[] = [];
    const curbBoxA = new THREE.BoxGeometry(10.5, 0.16, 0.24);
    const curbBoxB = new THREE.BoxGeometry(0.24, 0.16, 15.0);
    const shedWall = new THREE.BoxGeometry(3.4, 1.3, 2.6);
    curbParts.push(
      { geo: curbBoxA, pos: [-45.0, BPCL_JETTY_RECT.yTop + 0.08, 96.3] },
      { geo: curbBoxA, pos: [-45.0, BPCL_JETTY_RECT.yTop + 0.08, 113.7] },
      { geo: curbBoxB, pos: [-38.3, BPCL_JETTY_RECT.yTop + 0.08, 105.0] },
      { geo: shedWall, pos: [-41.5, BPCL_JETTY_RECT.yTop + 0.65, 100.2] }
    );
    const metalParts: GeometryPart[] = [];
    const p1 = new THREE.BoxGeometry(0.32, 0.26, 11.8);
    const p2 = new THREE.BoxGeometry(0.24, 0.22, 11.8);
    const armBeam = new THREE.BoxGeometry(1.05, 0.14, 0.14);
    metalParts.push(
      { geo: p1, pos: [-49.8, BPCL_JETTY_RECT.yTop + 0.34, 105.0] },
      { geo: p2, pos: [-49.2, BPCL_JETTY_RECT.yTop + 0.28, 105.0] }
    );
    const redParts: GeometryPart[] = [];
    const armBase = new THREE.CylinderGeometry(0.14, 0.18, 1.3, 8);
    const armDrop = new THREE.BoxGeometry(0.14, 0.72, 0.14);
    [-2.2, 2.2].forEach((dz) => {
      redParts.push(
        { geo: armBase, pos: [-51.2, BPCL_JETTY_RECT.yTop + 0.65, 105.0 + dz] },
        { geo: armDrop, pos: [-52.15, BPCL_JETTY_RECT.yTop + 0.85, 105.0 + dz] }
      );
      metalParts.push({
        geo: armBeam,
        pos: [-51.68, BPCL_JETTY_RECT.yTop + 1.18, 105.0 + dz],
        rot: [0, 0, -0.35],
      });
    });
    const roofBox = new THREE.BoxGeometry(3.6, 0.14, 2.8);
    const railBox = new THREE.BoxGeometry(0.06, 0.08, 14.5);

    const curbsMerged = buildMergedGeometry(curbParts);
    const metalMerged = buildMergedGeometry(metalParts);
    const redMerged = buildMergedGeometry(redParts);
    const blueRoofGeo = buildMergedGeometry([{ geo: roofBox, pos: [-41.5, BPCL_JETTY_RECT.yTop + 1.34, 100.2] }]);
    const yellowRailGeo = buildMergedGeometry([{ geo: railBox, pos: [-38.2, BPCL_JETTY_RECT.yTop + 0.55, 105.0] }]);

    curbBoxA.dispose();
    curbBoxB.dispose();
    shedWall.dispose();
    p1.dispose();
    p2.dispose();
    armBeam.dispose();
    armBase.dispose();
    armDrop.dispose();
    roofBox.dispose();
    railBox.dispose();
    return { curbsMerged, metalMerged, redMerged, blueRoofGeo, yellowRailGeo };
  }, []);

  // 3. Mainland Base Sections (A, B, F, SEZ, Township) raised cleanly above mainlandGeo with polygonOffset (zero Z-fighting)
  const mainlandSections = useMemo(() => {
    const secA: [number, number][] = [
      [-6, -74],
      [28, -74],
      [28, 42],
      [-6, 42],
    ];
    const secB: [number, number][] = [
      [-7, 42],
      [28, 42],
      [28, 95.5],
      [-4.2, 95.5],
      [-7, 92.8],
    ];
    const secF = getZone3ContouredPerimeter(0);
    // Populated SEZ / Export Logistics Pad east of Tank Farm (strictly south of mainland rail corridor Z = -79)
    const secSez: [number, number][] = [
      [158, -68],
      [218, -68],
      [218, -12],
      [158, -12],
    ];
    const secTownship: [number, number][] = [
      [58, 170],
      [96, 170],
      [109, 182],
      [109, 214],
      [58, 214],
    ];

    return [
      { id: 'SEC-A', color: '#38bdf8', fill: '#a2a5a8', y: 0.49, ring: secA, textured: true, plainConcrete: true },
      { id: 'SEC-B', color: '#818cf8', fill: '#9fa2a5', y: 0.49, ring: secB, textured: true, plainConcrete: true },
      { id: 'SEC-F', color: '#f59e0b', fill: '#b8aa93', y: 0.54, ring: secF, textured: false, plainConcrete: false },
      { id: 'SEC-H', color: '#10b981', fill: '#928e84', y: 0.54, ring: secSez, textured: true, plainConcrete: false, earthGround: false },
      { id: 'SEC-H-TOWN', color: '#10b981', fill: '#929b7e', y: 0.54, ring: secTownship, textured: false, plainConcrete: false, earthGround: true },
    ].map((s) => ({
      ...s,
      geo: buildPolygonExtrudeGeometry(s.ring, 0.25, false)!,
      outlineGeo: buildOutlineRibbon(s.ring, 0.55, s.y + 0.14)!,
    }));
  }, []);

  // Section G: 5 Generously Spaced Dedicated Warehouse / CFS Plots (WH-01 to WH-05)
  const warehousePlotsGeo = useMemo(() => {
    const parts: GeometryPart[] = [];
    const outlines: GeometryPart[] = [];
    const plotGeo = new THREE.BoxGeometry(14, 0.16, 20);
    const zCenters = [-60, -32, -4, 24, 52];
    zCenters.forEach((zc) => {
      parts.push({ geo: plotGeo, pos: [50, 0.46, zc] });
      const ol = buildOutlineRibbon(
        [
          [43, zc - 10],
          [57, zc - 10],
          [57, zc + 10],
          [43, zc + 10],
        ],
        0.45,
        0.58
      );
      if (ol) outlines.push({ geo: ol, pos: [0, 0, 0] });
    });
    const padMerged = buildMergedGeometry(parts);
    const outMerged = buildMergedGeometry(outlines);
    plotGeo.dispose();
    outlines.forEach((o) => o.geo.dispose());
    return { padMerged, outMerged };
  }, []);

  // Section C: Continuous Elevated 22m Crushed-Granite Railway Embankment (roads rendered by RoadGraphMesh)
  const {
    railEmbankmentGeo,
    railBallastGeo,
  } = useMemo(() => {
    const smoothRailPts = sampleSmoothCurve2D(SHARED_RAIL_WAYPOINTS, 280, 0.35);
    const railShoulderGeo = buildPolylineRibbonGeometry(smoothRailPts, 15.5, 0.34, 0.56);
    const railGeo = buildPolylineRibbonGeometry(smoothRailPts, 9.8, 0.50, 0.62);

    return {
      railEmbankmentGeo: railShoulderGeo,
      railBallastGeo: railGeo,
    };
  }, []);

  // Instanced distant foothill, township & right-side coastal woodland canopies (volumetric multi-lobe AO crowns)
  const treeGeos = useMemo(() => {
    const canopyGeo = createVolumetricCanopyGeo('neem');
    const trunkGeo = createGroundedTrunkGeo(0.11, 0.20, 1.85);
    const groveShadowGeo = new THREE.PlaneGeometry(3.5, 3.5);
    groveShadowGeo.rotateX(-Math.PI / 2);
    return { canopyGeo, trunkGeo, groveShadowGeo };
  }, []);
  const treeInstances = useMemo(() => {
    const list: {
      pos: [number, number, number];
      scaleXZ: number;
      scaleY: number;
      rotY: number;
      tiltX: number;
      tiltZ: number;
      color: string;
      groundShadowY: number | null;
    }[] = [];
    const palette = ['#2f5e34', '#3e6f3a', '#4f7f41', '#627c43', '#366136'];
    const distantMangrove = ['#2b5b36', '#376b40', '#447946', '#4f824b'];

    // Far-eastern outer peninsula headland forest strictly beyond Step2GreenZoneAndMangroves (gx > 242)
    let seedIdx = 0;
    for (let gx = 246; gx <= 440; gx += 7.5) {
      for (let gz = -290; gz <= -165; gz += 7.5) {
        seedIdx++;
        if (noise2(gx * 0.07, gz * 0.07) < 0.34) continue;
        const tx = gx + (hash2(seedIdx * 3.11, 2.3) - 0.5) * 5.4;
        const tz = gz + (hash2(seedIdx * 1.93, 6.7) - 0.5) * 5.4;
        if (isInsideNorthPeninsula(tx, tz, 2.8)) {
          const gy = sampleNorthPeninsulaWorldY(tx, tz);
          list.push({
            pos: [tx, gy - 0.08, tz],
            scaleXZ: 0.95 + hash2(seedIdx, 12.1) * 0.65,
            scaleY: 1.0 + hash2(seedIdx, 16.7) * 0.72,
            rotY: hash2(seedIdx, 7.7) * Math.PI * 2,
            tiltX: (hash2(seedIdx, 18.1) - 0.5) * 0.10,
            tiltZ: (hash2(seedIdx, 19.7) - 0.5) * 0.10,
            color: distantMangrove[(seedIdx * 3) % distantMangrove.length],
            groundShadowY: null,
          });
        }
      }
    }

    // Mainland Coastal Woodlands, East Foothills, Highway Greenbelts & Township Parks (strictly cleared of Zone 2 & Zone 5)
    for (let i = 0; i < 360; i++) {
      const cluster = i % 4;
      let tx = 0;
      let tz = 0;
      if (cluster === 0) {
        tx = 4 + hash2(i * 2.1, 1.3) * 24;
        tz = 128 + hash2(i * 3.1, 7.1) * 135;
      } else if (cluster === 1) {
        tx = 226 + hash2(i * 4.2, 2.7) * 95;
        tz = -68 + hash2(i * 1.8, 5.2) * 280;
      } else if (cluster === 2) {
        tx = 44 + hash2(i * 3.3, 6.1) * 115;
        tz = 144 + hash2(i * 2.7, 3.9) * 105;
        if (tx > 56 && tx < 126 && tz > 164 && tz < 216) continue;
      } else {
        tx = 228 + hash2(i * 2.9, 8.1) * 95;
        tz = -92 + hash2(i * 3.7, 4.4) * 32;
      }
      if (getMinCorridorDistXZ(tx, tz) < 11.5) continue;
      const th = sampleMainlandHillHeight(tx, tz);
      const inTownPad = tx >= 58 && tx <= 109 && tz >= 170 && tz <= 214;
      const basePadY = inTownPad ? 0.54 : 0.45;
      const groundY = Math.max(basePadY, th > 0.05 ? 0.32 + th : basePadY);
      const baseScale = cluster === 1 || cluster === 3 ? 0.85 : 0.68;
      list.push({
        pos: [tx, groundY, tz],
        scaleXZ: baseScale + hash2(i, 8.7) * 0.72,
        scaleY: baseScale + hash2(i, 11.3) * 0.78,
        rotY: hash2(i, 4.4) * Math.PI * 2,
        tiltX: (hash2(i, 21.3) - 0.5) * 0.11,
        tiltZ: (hash2(i, 23.9) - 0.5) * 0.11,
        color: palette[(i + 2) % palette.length],
        groundShadowY: th < 0.25 ? groundY + 0.025 : null,
      });
    }

    return list;
  }, []);

  const groveShadowInstances = useMemo(
    () => treeInstances.filter((t) => t.groundShadowY !== null),
    [treeInstances]
  );

  const bollardRef = useRef<THREE.InstancedMesh>(null);
  const fenderRef = useRef<THREE.InstancedMesh>(null);
  const canopyRef = useRef<THREE.InstancedMesh>(null);
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const groveShadowRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();

    if (bollardRef.current) {
      bollardTransforms.forEach((b, i) => {
        dummy.position.set(...b.pos);
        dummy.rotation.set(0, b.rotY, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        bollardRef.current!.setMatrixAt(i, dummy.matrix);
      });
      bollardRef.current.instanceMatrix.needsUpdate = true;
      bollardRef.current.matrixAutoUpdate = false;
    }

    if (fenderRef.current) {
      fenderTransforms.forEach((f, i) => {
        dummy.position.set(...f.pos);
        dummy.rotation.set(0, f.rotY, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        fenderRef.current!.setMatrixAt(i, dummy.matrix);
      });
      fenderRef.current.instanceMatrix.needsUpdate = true;
      fenderRef.current.matrixAutoUpdate = false;
    }

    if (canopyRef.current && trunkRef.current) {
      const col = new THREE.Color();
      treeInstances.forEach((t, i) => {
        dummy.position.set(...t.pos);
        dummy.rotation.set(t.tiltX, t.rotY, t.tiltZ);
        dummy.scale.set(t.scaleXZ, t.scaleY, t.scaleXZ);
        dummy.updateMatrix();
        canopyRef.current!.setMatrixAt(i, dummy.matrix);
        trunkRef.current!.setMatrixAt(i, dummy.matrix);
        col.set(t.color);
        canopyRef.current!.setColorAt(i, col);
      });
      canopyRef.current.instanceMatrix.needsUpdate = true;
      if (canopyRef.current.instanceColor) canopyRef.current.instanceColor.needsUpdate = true;
      canopyRef.current.matrixAutoUpdate = false;
      trunkRef.current.instanceMatrix.needsUpdate = true;
      trunkRef.current.matrixAutoUpdate = false;
    }

    if (groveShadowRef.current) {
      groveShadowInstances.forEach((t, i) => {
        dummy.position.set(t.pos[0], t.groundShadowY!, t.pos[2]);
        dummy.rotation.set(0, t.rotY, 0);
        dummy.scale.set(t.scaleXZ, 1, t.scaleXZ);
        dummy.updateMatrix();
        groveShadowRef.current!.setMatrixAt(i, dummy.matrix);
      });
      groveShadowRef.current.instanceMatrix.needsUpdate = true;
      groveShadowRef.current.matrixAutoUpdate = false;
    }
  }, [bollardTransforms, fenderTransforms, treeInstances, groveShadowInstances]);

  useEffect(() => {
    return () => {
      mainlandGeo?.dispose();
      northMangroveGeo?.dispose();
      northMudflatGeo?.dispose();
      greenHillGeo.dispose();
      hillsGeo.dispose();
      treeGeos.canopyGeo.dispose();
      treeGeos.trunkGeo.dispose();
      treeGeos.groveShadowGeo.dispose();
    };
  }, [mainlandGeo, northMangroveGeo, northMudflatGeo, greenHillGeo, hillsGeo, treeGeos]);

  const hillSeasonColors = useMemo(
    () => ({
      winter: new THREE.Color('#d4cfaf'),
      summer: new THREE.Color('#e3c998'),
      monsoon: new THREE.Color('#a7d19e'),
    }),
    []
  );

  useFrame((_, rawDelta) => {
    const mat = greenHillMatRef.current;
    if (!mat) return;
    const dt = Math.min(rawDelta, 0.05);
    const { weatherMode } = usePortStore.getState();
    const targetTint =
      weatherMode === 'SUMMER_HAZE'
        ? hillSeasonColors.summer
        : weatherMode === 'SW_MONSOON' || weatherMode === 'POST_MONSOON_SQUALL' || weatherMode === 'CYCLONE_ALERT'
          ? hillSeasonColors.monsoon
          : hillSeasonColors.winter;
    const targetRough = WEATHER_PRESETS[weatherMode].wetRoadFactor > 0.4 ? 0.72 : 0.92;
    mat.color.lerp(targetTint, Math.min(1, dt * 2.2));
    mat.roughness = THREE.MathUtils.damp(mat.roughness, targetRough, 2.2, dt);
  });

  const allLabels = useMemo(
    () =>
      [...BASE_TERMINAL_SECTIONS, ...BASE_LAND_SECTIONS].map((sec) => ({
        ...sec,
        tex: getMapLabelTexture(
          sec.code,
          sec.kind === 'terminal' ? 'OFFSHORE PIER' : sec.metrics.split('·')[0].trim(),
          sec.color
        ),
      })),
    []
  );

  return (
    <group name="Step2-JNPABaseMap">
      {/* Continuous Mainland Coastal Base */}
      {mainlandGeo && (
        <mesh geometry={mainlandGeo} position={[0, -0.35, 0]} receiveShadow raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial
            ref={mainlandMatRef}
            map={rightGroundPbr.map}
            bumpMap={rightGroundPbr.bumpMap}
            bumpScale={0.14}
            roughnessMap={rightGroundPbr.roughnessMap}
            color="#98a084"
            roughness={0.95}
          />
        </mesh>
      )}

      {/* Organic Northern Mangrove Peninsula & Wet Intertidal Mudflat Skirt (Nhava Creek) */}
      {northMudflatGeo && (
        <mesh geometry={northMudflatGeo} position={[0, -0.35, 0]} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial
            map={wetMudPbr.map}
            bumpMap={wetMudPbr.bumpMap}
            bumpScale={0.08}
            roughnessMap={wetMudPbr.roughnessMap}
            roughness={0.34}
          />
        </mesh>
      )}
      {northMangroveGeo && (
        <mesh geometry={northMangroveGeo} position={[0, -0.35, 0]} receiveShadow raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial
            ref={mangroveGroundMatRef}
            map={mangrovePbr.map}
            bumpMap={mangrovePbr.bumpMap}
            bumpScale={0.16}
            roughnessMap={mangrovePbr.roughnessMap}
            roughness={0.94}
          />
        </mesh>
      )}

      {/* ZONE 2 Konkan Multi-Octave Green Hill (slope/elevation vertex splat + weather-reactive PBR) */}
      <mesh geometry={greenHillGeo} position={[142, 0.42, 54]} receiveShadow raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial
          ref={greenHillMatRef}
          map={hillEarthPbr.map}
          bumpMap={hillEarthPbr.bumpMap}
          bumpScale={0.12}
          roughnessMap={hillEarthPbr.roughnessMap}
          vertexColors
          roughness={0.9}
          metalness={0}
        />
      </mesh>

      {/* East Foothills & Aerial-Perspective Inland Sahyadris (slope/height/valley AO splatting + 512x512 basalt strata PBR) */}
      <mesh
        geometry={hillsGeo}
        castShadow={false}
        receiveShadow={false}
        raycast={NO_OP_RAYCAST}
      >
        <meshStandardMaterial
          map={mountainPbr.map}
          bumpMap={mountainPbr.bumpMap}
          bumpScale={1.45}
          roughnessMap={mountainPbr.roughnessMap}
          vertexColors
          roughness={0.95}
          metalness={0.02}
          fog
          flatShading={false}
        />
      </mesh>

      {/* Instanced Multi-Lobe Volumetric Foliage Canopies, Fibrous Bark Trunks & Grove Ground Contact AO */}
      <instancedMesh
        ref={groveShadowRef}
        visible={showNature}
        geometry={treeGeos.groveShadowGeo}
        args={[undefined, undefined, groveShadowInstances.length]}
        raycast={NO_OP_RAYCAST}
      >
        <meshStandardMaterial
          map={groveShadowTex}
          transparent
          opacity={0.78}
          depthWrite={false}
          roughness={1}
          metalness={0}
          polygonOffset
          polygonOffsetFactor={-2}
        />
      </instancedMesh>
      <instancedMesh
        ref={canopyRef}
        visible={showNature}
        geometry={treeGeos.canopyGeo}
        args={[undefined, undefined, treeInstances.length]}
        raycast={NO_OP_RAYCAST}
      >
        <meshStandardMaterial
          map={foliagePbr.map}
          bumpMap={foliagePbr.bumpMap}
          bumpScale={0.045}
          roughnessMap={foliagePbr.roughnessMap}
          vertexColors
          roughness={0.9}
          metalness={0}
        />
      </instancedMesh>
      <instancedMesh
        ref={trunkRef}
        visible={showNature}
        geometry={treeGeos.trunkGeo}
        args={[undefined, undefined, treeInstances.length]}
        raycast={NO_OP_RAYCAST}
      >
        <meshStandardMaterial
          map={barkPbr.map}
          bumpMap={barkPbr.bumpMap}
          bumpScale={0.06}
          roughnessMap={barkPbr.roughnessMap}
          color="#d2c7b8"
          roughness={0.94}
        />
      </instancedMesh>

      {/* Sealed Concrete Approach Bridges + Asphalt Carriageways + Parapet Barriers & Seabed Pilings */}
      {bridgesGeo && (
        <mesh geometry={bridgesGeo} receiveShadow raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial
            map={concretePbr.map}
            bumpMap={concretePbr.bumpMap}
            bumpScale={0.03}
            color="#cbd5e1"
            roughness={0.76}
          />
        </mesh>
      )}
      {bridgeAsphaltGeo && (
        <mesh geometry={bridgeAsphaltGeo} receiveShadow raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial
            map={asphaltPbr.map}
            bumpMap={asphaltPbr.bumpMap}
            bumpScale={0.025}
            roughness={0.86}
            polygonOffset
            polygonOffsetFactor={-3}
            polygonOffsetUnits={-3}
          />
        </mesh>
      )}
      {bridgeParapetsGeo && (
        <mesh geometry={bridgeParapetsGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial map={longCurbTex} roughness={0.6} />
        </mesh>
      )}
      {bridgePilingsGeo && (
        <mesh geometry={bridgePilingsGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#64748b" roughness={0.86} />
        </mesh>
      )}

      {/* 6 Clickable Offshore Terminals */}
      {terminals.map((t) => {
        const isSel = selectedId === t.id;
        return (
          <group
            key={t.id}
            onClick={(e) => {
              e.stopPropagation();
              onSelectSection(t.id);
            }}
          >
            <mesh geometry={t.geo} position={[0, -0.35, 0]} receiveShadow>
              <meshStandardMaterial
                map={concretePbr.map}
                bumpMap={concretePbr.bumpMap}
                bumpScale={0.03}
                color={t.fill}
                roughness={0.82}
              />
            </mesh>
            {isSel && (
              <mesh geometry={t.outlineGeo}>
                <meshBasicMaterial color={t.color} transparent opacity={0.95} />
              </mesh>
            )}
          </group>
        );
      })}

      {/* Weathered Concrete Perimeter Coping on BMCT Slab (zero green/pale corner rim) */}
      {bmctCopingGeo && (
        <mesh geometry={bmctCopingGeo} receiveShadow raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#8d8f8b" roughness={0.9} />
        </mesh>
      )}

      {/* Quay Seaward Details */}
      {quayCurbsGeo && (
        <mesh geometry={quayCurbsGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial map={curbPbr.map} roughness={0.55} />
        </mesh>
      )}
      {craneRailsGeo && (
        <mesh geometry={craneRailsGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#94a3b8" metalness={0.82} roughness={0.32} />
        </mesh>
      )}
      <instancedMesh ref={bollardRef} args={[undefined, undefined, bollardTransforms.length]} raycast={NO_OP_RAYCAST}>
        <cylinderGeometry args={[0.1, 0.13, 0.24, 6]} />
        <meshStandardMaterial color="#334155" metalness={0.5} roughness={0.5} />
      </instancedMesh>

      {/* Batched BPCL Offshore Liquid / Coastal Feeder Jetty Detailing */}
      <group name="BPCL-Liquid-Jetty-Details">
        <mesh geometry={bpclDetailsGeos.curbsMerged} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial map={longCurbTex} roughness={0.62} />
        </mesh>
        <mesh geometry={bpclDetailsGeos.metalMerged} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#cbd5e1" metalness={0.72} roughness={0.30} />
        </mesh>
        <mesh geometry={bpclDetailsGeos.redMerged} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#dc2626" roughness={0.45} />
        </mesh>
        <mesh geometry={bpclDetailsGeos.blueRoofGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#0284c7" roughness={0.45} />
        </mesh>
        <mesh geometry={bpclDetailsGeos.yellowRailGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#facc15" roughness={0.48} />
        </mesh>
      </group>
      <instancedMesh ref={fenderRef} args={[undefined, undefined, fenderTransforms.length]} raycast={NO_OP_RAYCAST}>
        <boxGeometry args={[0.16, 0.34, 0.9]} />
        <meshStandardMaterial color="#111827" roughness={0.88} />
      </instancedMesh>

      {/* Mainland Land-Use Plots with polygonOffset (zero Z-fighting at all distances) */}
      {mainlandSections.map((s) => {
        const baseKey = s.id === 'SEC-H-TOWN' ? 'SEC-H' : s.id;
        const isSel = selectedId === baseKey;
        return (
          <group
            key={s.id}
            onClick={(e) => {
              e.stopPropagation();
              onSelectSection(baseKey);
            }}
          >
            <mesh geometry={s.geo} position={[0, s.y - 0.25, 0]} receiveShadow>
              <meshStandardMaterial
                ref={s.id === 'SEC-F' ? secFMatRef : undefined}
                map={
                  s.earthGround
                    ? rightGroundPbr.map
                    : s.textured
                      ? s.plainConcrete
                        ? concretePbr.map
                        : yardPbr.map
                      : undefined
                }
                bumpMap={
                  s.earthGround
                    ? rightGroundPbr.bumpMap
                    : s.textured
                      ? s.plainConcrete
                        ? concretePbr.bumpMap
                        : yardPbr.bumpMap
                      : undefined
                }
                bumpScale={s.earthGround ? 0.12 : s.textured ? 0.025 : 0}
                roughnessMap={s.earthGround ? rightGroundPbr.roughnessMap : undefined}
                color={s.fill}
                roughness={s.earthGround ? 0.95 : 0.86}
                polygonOffset={s.id === 'SEC-F' || s.id === 'SEC-H'}
                polygonOffsetFactor={1}
                polygonOffsetUnits={1}
              />
            </mesh>
            {isSel && (
              <mesh geometry={s.outlineGeo}>
                <meshBasicMaterial color={s.color} transparent opacity={0.92} />
              </mesh>
            )}
          </group>
        );
      })}

      {/* Section G: 5 Dedicated Warehouse / CFS Plots */}
      <group
        onClick={(e) => {
          e.stopPropagation();
          onSelectSection('SEC-G');
        }}
      >
        <mesh geometry={warehousePlotsGeo.padMerged} receiveShadow>
          <meshStandardMaterial map={concretePbr.map} color="#aba59d" roughness={0.84} />
        </mesh>
        {selectedId === 'SEC-G' && (
          <mesh geometry={warehousePlotsGeo.outMerged}>
            <meshBasicMaterial color="#c084fc" transparent opacity={0.92} />
          </mesh>
        )}
      </group>

      {/* Section C: Continuous Elevated Mainland ICD Railway Embankment + Granite Ballast */}
      {railEmbankmentGeo && (
        <mesh geometry={railEmbankmentGeo} receiveShadow>
          <meshStandardMaterial ref={embankmentMatRef} color="#625a52" roughness={0.95} />
        </mesh>
      )}
      {railBallastGeo && (
        <mesh
          geometry={railBallastGeo}
          receiveShadow
          onClick={(e) => {
            e.stopPropagation();
            onSelectSection('SEC-C');
          }}
        >
          <meshStandardMaterial
            ref={ballastMatRef}
            map={ballastPbr.map}
            bumpMap={ballastPbr.bumpMap}
            bumpScale={0.11}
            roughness={0.94}
            color={selectedId === 'SEC-C' ? '#cbd5e1' : '#ffffff'}
          />
        </mesh>
      )}

      {/* Ground Map Labels */}
      {showLabels &&
        allLabels.map((lbl) => (
          <mesh
            key={`lbl-${lbl.id}`}
            position={[
              lbl.labelPos[0],
              lbl.labelPos[1] + (lbl.kind === 'terminal' ? 0.08 : 0.14),
              lbl.labelPos[2],
            ]}
            rotation={[-Math.PI / 2, 0, 0]}
            onClick={(e) => {
              e.stopPropagation();
              onSelectSection(lbl.id);
            }}
          >
            <planeGeometry
              args={[lbl.kind === 'terminal' ? 13 : 16, lbl.kind === 'terminal' ? 3.8 : 4.5]}
            />
            <meshBasicMaterial map={lbl.tex} transparent />
          </mesh>
        ))}
    </group>
  );
}
