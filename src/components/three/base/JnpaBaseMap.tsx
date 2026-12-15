import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { buildMergedGeometry, type GeometryPart } from '../../../utils/geoHelpers';
import { buildPolygonExtrudeGeometry, buildPolylineRibbonGeometry } from '../../../utils/gisProjection';
import {
  getAsphaltRoadTextures,
  getLeafyCanopyTexture,
  getLongitudinalCurbTexture,
  getQuayConcreteTextures,
  getRailBallastTextures,
  getSafetyCurbTextures,
} from '../../../utils/pbrTextures';
import { BASE_LAND_SECTIONS, BASE_TERMINAL_SECTIONS } from './jnpaBaseSections';

/** Single source of truth for the 5-track ICD railway strictly along mainland south of Nhava Creek -> Panvel DFC */
export const SHARED_RAIL_WAYPOINTS: [number, number][] = [
  [620, -76],
  [320, -79],
  [165, -81],
  [104, -79],
  [78, -56],
  [68, -22],
  [66, 18],
  [70, 62],
  [86, 102],
  [135, 146],
  [260, 198],
  [620, 320],
];

let cachedRailTransfer: {
  pts: [number, number][];
  start: [number, number];
  mid: [number, number];
  end: [number, number];
} | null = null;

/** Exact world coordinates of the parallel Rail Transfer Lane (offset -6.7m from rail centerline) */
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
  const steps = 42;
  for (let i = 0; i <= steps; i++) {
    const u = 0.388 + (0.532 - 0.388) * (i / steps);
    curve.getPointAt(u, p);
    curve.getTangentAt(u, t).normalize();
    r.crossVectors(up, t).normalize();
    if (r.x < 0) r.negate();
    pts.push([p.x - r.x * 6.7, p.z - r.z * 6.7]);
  }
  cachedRailTransfer = {
    pts,
    start: pts[0],
    mid: pts[Math.floor(pts.length * 0.45)],
    end: pts[pts.length - 1],
  };
  return cachedRailTransfer;
}

export const MAIN_ROAD_CORRIDORS: [number, number][][] = [
  [[33, -72], [33, 98], [45, 114], [32, 260]],
  [[45, 114], [72, 136], [125, 178], [280, 265], [620, 440]],
  [[38, 178], [124, 178]],
  [[35, 206], [124, 206]],
  [[86, -15], [212, -15], [212, -62], [164, -62], [164, -15]],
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
  const envelope = Math.pow(Math.max(0, 1 - polyDist), ridged ? 1.15 : 1.3);

  let ridge = 0;
  if (ridged) {
    // 4-octave ridged multifractal displacement for dramatic Sahyadri basalt crests
    let sum = 0;
    let amp = 0.56;
    let freq = 0.011;
    let weight = 1.0;
    for (let oct = 0; oct < 4; oct++) {
      const n = noise2(px * freq + seed * (oct + 1.3), pz * freq + seed * (oct * 0.7));
      let signal = 1.0 - Math.abs(n * 2 - 1);
      signal = Math.pow(signal, 1.85) * weight;
      weight = Math.max(0.15, Math.min(1, signal * 1.9));
      sum += signal * amp;
      freq *= 2.15;
      amp *= 0.48;
    }
    ridge = Math.min(1.15, sum);
  } else {
    const n1 = Math.abs(noise2(px * 0.036 + seed, pz * 0.036) * 2 - 1);
    const n2 = noise2(px * 0.088 + seed * 1.7, pz * 0.088);
    ridge = (1.0 - n1) * 0.66 + n2 * 0.34;
  }

  if (seaSkirt > 0 && polyDist >= 0.88) {
    return -seaSkirt * Math.min(1, (polyDist - 0.88) / 0.25);
  }
  let h = Math.max(-seaSkirt, ridge * maxHeight * envelope - (polyDist > 0.78 ? (polyDist - 0.78) * seaSkirt : 0));
  if (worldOffset) {
    const corrDist = getMinCorridorDistXZ(px + worldOffset[0], pz + worldOffset[1]);
    // Carve strict 18m-half-width terrain channel so zero hill geometry ever pokes through rails or roads
    h *= SMOOTHSTEP(14, 24, corrDist);
  }
  return h;
}

/** Evaluates Green Zone Hill + East Foothill elevation at any world (wx, wz) for safe placement */
export function sampleMainlandHillHeight(wx: number, wz: number): number {
  const hGreen = sampleMultiSpurHillHeight(wx - 142, wz - 54, 132, 152, 9.4, 5.7, 0, [142, 54]);
  const hEast = sampleMultiSpurHillHeight(wx - 285, wz - 110, 180, 320, 14.5, 8.2, 0, [285, 110]);
  return Math.max(hGreen, hEast);
}

function createIrregularRidgeGeometry(
  width: number,
  depth: number,
  maxHeight: number,
  seed: number,
  colorsRGB: [string, string, string],
  seaSkirt = 0,
  worldOffset?: [number, number],
  ridged = false
): THREE.BufferGeometry {
  const segs = ridged ? 52 : 42;
  const geo = new THREE.PlaneGeometry(width, depth, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c0 = new THREE.Color(colorsRGB[0]);
  const c1 = new THREE.Color(colorsRGB[1]);
  const c2 = new THREE.Color(colorsRGB[2]);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const pz = pos.getZ(i);
    const h = sampleMultiSpurHillHeight(px, pz, width, depth, maxHeight, seed, seaSkirt, worldOffset, ridged);
    pos.setY(i, h);

    const ratio = Math.max(0, Math.min(1, h / maxHeight));
    if (ratio < 0.5) tmp.copy(c0).lerp(c1, ratio * 2);
    else tmp.copy(c1).lerp(c2, (ratio - 0.5) * 2);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Smooth organic Nhava Creek north shore edge evaluator so trees sit naturally on the peninsula */
function sampleNorthBankShoreZ(x: number): number {
  const base = -107 - Math.max(0, x - 60) * 0.022;
  const wave1 = Math.sin(x * 0.028) * 6.5 + Math.cos(x * 0.068) * 3.2;
  const coves = (noise2(x * 0.04, 3.1) - 0.5) * 9.0;
  return Math.min(-99, base + wave1 + coves);
}

/** Smooth organic Nhava Creek south shore edge (cleanly north of rail embankment & yard) */
function sampleSouthCreekShoreZ(x: number): number {
  const base = -90.5 - Math.max(0, x - 110) * 0.015;
  const wave = Math.sin(x * 0.024 + 0.9) * 2.4 + Math.cos(x * 0.058) * 1.2;
  return Math.min(-89.8, base + wave);
}

/** Smooth outer northern headland contour for Nhava/Ulwe Mangrove Peninsula */
function sampleNorthBankOuterZ(x: number): number {
  const t = Math.max(0, Math.min(1, (x + 62) / 560));
  const arc = -132 - Math.pow(t, 0.72) * 172;
  const undul = Math.sin(x * 0.019 + 0.4) * 5.5 + Math.cos(x * 0.042) * 2.8;
  return arc + undul;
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

function createCrossedTreeGeometry(): { canopyGeo: THREE.BufferGeometry; trunkGeo: THREE.BufferGeometry } {
  const p1 = new THREE.PlaneGeometry(2.05, 2.1);
  const p2 = new THREE.PlaneGeometry(2.05, 2.1);
  const p3 = new THREE.PlaneGeometry(1.9, 1.9);
  const canopyGeo = buildMergedGeometry([
    { geo: p1, pos: [0, 1.3, 0], rot: [0, 0, 0] },
    { geo: p2, pos: [0, 1.3, 0], rot: [0, Math.PI / 2, 0] },
    { geo: p3, pos: [0, 1.65, 0], rot: [Math.PI / 2.3, Math.PI / 4, 0] },
  ]);
  p1.dispose();
  p2.dispose();
  p3.dispose();

  const trunkGeo = new THREE.CylinderGeometry(0.08, 0.13, 0.75, 4);
  trunkGeo.translate(0, 0.375, 0);
  return { canopyGeo, trunkGeo };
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
  const concretePbr = useMemo(() => getQuayConcreteTextures(false), []);
  const yardPbr = useMemo(() => getQuayConcreteTextures(true), []);
  const asphaltPbr = useMemo(() => getAsphaltRoadTextures(1, 1), []);
  const ballastPbr = useMemo(() => getRailBallastTextures(), []);
  const curbPbr = useMemo(() => getSafetyCurbTextures(18), []);
  const longCurbTex = useMemo(() => getLongitudinalCurbTexture(), []);
  const canopyTex = useMemo(() => getLeafyCanopyTexture(), []);

  // 1. Coastal Geography: Organic Nhava Mangroves, Seamless Mainland & 360° Sahyadris
  const {
    mainlandGeo,
    northMangroveGeo,
    northMudflatGeo,
    breakwaterGeo,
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
      [-70, 2400],
      ...westCoastSmooth.slice().reverse(),
    ];
    const main = buildPolygonExtrudeGeometry(mainlandRing, 0.8, false);

    // Smooth curved Nhava / Ulwe Mangrove Peninsula (rounded western cape + gently curved bay edges)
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
    const visiblePeninsulaCurve = sampleSmoothCurve2D(
      [...southBankRaw, ...outerNorthRaw.slice(1)],
      260,
      0.48
    );
    const mangroveRing: [number, number][] = [
      [2400, -118],
      ...visiblePeninsulaCurve,
      [2400, -365],
    ];
    const northMang = buildPolygonExtrudeGeometry(mangroveRing, 0.56, false);

    // Subtle smooth coastal tidal mudflat margin hugging the peninsula perimeter uniformly outward
    const mudPts = offsetPolyline2D(visiblePeninsulaCurve, -2.4);
    const mudRing: [number, number][] = [
      [520, -120],
      ...mudPts,
      [520, -310],
    ];
    const northMud = buildPolygonExtrudeGeometry(mudRing, 0.34, false);

    const bw = buildPolylineRibbonGeometry(
      [
        [-22, -84],
        [-42, -96],
        [-64, -106],
      ],
      2.6,
      -0.25,
      0.65
    );

    // Corridor-carved mainland hills & layered Sahyadri mountain range (seaSkirt dips outer perimeter beneath seabed)
    const greenHill = createIrregularRidgeGeometry(132, 152, 9.4, 5.7, ['#4a603b', '#5b7247', '#6c7c56'], 0, [142, 54]);
    const eastFoothill = createIrregularRidgeGeometry(180, 320, 14.5, 8.2, ['#516341', '#5d6e4a', '#6a7a5c'], 0, [285, 110]);
    const sahyadriNorth = createIrregularRidgeGeometry(1950, 280, 58, 9.1, ['#3d4e3f', '#576366', '#8398ab'], 2.2, undefined, true);
    const sahyadriEast = createIrregularRidgeGeometry(320, 1850, 54, 13.7, ['#3e4e41', '#586467', '#8398ab'], 2.2, undefined, true);
    const sahyadriSouth = createIrregularRidgeGeometry(1850, 260, 48, 17.4, ['#425343', '#5a6668', '#8398ab'], 2.2, undefined, true);

    const hills = buildMergedGeometry([
      { geo: greenHill, pos: [142, 0.42, 54] },
      { geo: eastFoothill, pos: [285, 0.32, 110] },
      { geo: sahyadriNorth, pos: [420, -0.38, -460] },
      { geo: sahyadriEast, pos: [500, -0.38, 80] },
      { geo: sahyadriSouth, pos: [360, -0.38, 465] },
    ]);
    greenHill.dispose();
    eastFoothill.dispose();
    sahyadriNorth.dispose();
    sahyadriEast.dispose();
    sahyadriSouth.dispose();

    return {
      mainlandGeo: main,
      northMangroveGeo: northMang,
      northMudflatGeo: northMud,
      breakwaterGeo: bw,
      hillsGeo: hills,
    };
  }, []);

  // 2. Exact 6 Offshore Terminals + Realistic Asphalt-Paved Concrete Approach Bridges & Parapet Curbs
  const {
    terminals,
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
    const bpclRing: [number, number][] = [
      [-50, 96],
      [-45, 96],
      [-45, 108],
      [-70, 118],
      [-72, 114],
      [-50, 105],
    ];
    const bmctRing = rotateRing(makeRect(-94, 106, 32, 86), -78, 149, -0.35);

    const defs: { id: string; color: string; ring: [number, number][]; yTop: number; fill: string }[] = [
      { id: 'NSIGT', color: '#14b8a6', ring: nsigtRing, yTop: 0.62, fill: '#b8b1a6' },
      { id: 'NSICT', color: '#ef4444', ring: nsictRing, yTop: 0.62, fill: '#b0a99e' },
      { id: 'NSFT', color: '#eab308', ring: nsftRing, yTop: 0.62, fill: '#bab2a7' },
      { id: 'GTI', color: '#a855f7', ring: gtiRing, yTop: 0.62, fill: '#b2aba0' },
      { id: 'BPCL', color: '#06b6d4', ring: bpclRing, yTop: 0.58, fill: '#cbd5e1' },
      { id: 'BMCT', color: '#22c55e', ring: bmctRing, yTop: 0.68, fill: '#cfc6b6' },
    ];

    const terminalItems = defs.map((d) => ({
      ...d,
      geo: buildPolygonExtrudeGeometry(d.ring, d.yTop + 0.35, false)!,
      outlineGeo: buildOutlineRibbon(d.ring, 0.72, d.yTop + 0.04)!,
    }));

    // Sealed Concrete Approach Bridges overlapping 5+ meters into both offshore piers and mainland road junctions
    const bridgeRuns: { pts: [number, number][]; w: number }[] = [
      // 2 bridges to NSIGT (pier east edge -24, mainland -8 -> span -27.5 to -2.5)
      { pts: [[-27.5, -67], [-2.5, -67]], w: 1.9 },
      { pts: [[-27.5, -55], [-2.5, -55]], w: 1.9 },
      // 2 bridges to NSICT
      { pts: [[-27.5, -34], [-2.5, -34]], w: 2.0 },
      { pts: [[-27.5, -12], [-2.5, -12]], w: 2.0 },
      // 2 bridges to NSFT
      { pts: [[-27.5, 12], [-2.5, 12]], w: 2.0 },
      { pts: [[-27.5, 34], [-2.5, 34]], w: 2.0 },
      // 2 long perpendicular bridges to angled GTI pier (sealed deeply into pier & mainland shore)
      { pts: [[-39.0, 55.6], [-2.5, 45]], w: 2.3 },
      { pts: [[-49.5, 83.6], [-2.5, 71]], w: 2.3 },
      // BPCL pipeline trestle bridge sealed into corner & shore
      { pts: [[-51.0, 101.0], [-14.0, 84.0]], w: 1.8 },
      // BMCT wide reclaimed causeway bridge sealed cleanly into BMCT east quay & mainland plaza
      { pts: [[-74.0, 139.0], [-19.5, 119.5]], w: 5.0 },
    ];

    const bParts: GeometryPart[] = [];
    const bAsphaltParts: GeometryPart[] = [];
    const bParapetParts: GeometryPart[] = [];
    const pilingParts: GeometryPart[] = [];
    const pileGeo = new THREE.CylinderGeometry(0.24, 0.30, 1.35, 8);
    const crossCapGeo = new THREE.BoxGeometry(0.45, 0.22, 1.0);

    bridgeRuns.forEach((b) => {
      const g = buildPolylineRibbonGeometry(b.pts, b.w, 0.25, 0.64);
      if (g) bParts.push({ geo: g, pos: [0, 0, 0] });

      // Real dark asphalt carriageway down bridge center (leaves concrete shoulders for barriers)
      const asp = buildPolylineRibbonGeometry(b.pts, Math.max(1.25, b.w - 0.48), 0.62, 0.665);
      if (asp) bAsphaltParts.push({ geo: asp, pos: [0, 0, 0] });

      // Raised yellow-and-black side parapet barriers on both edges of every bridge
      const edgeOff = b.w * 0.5 - 0.14;
      [-edgeOff, edgeOff].forEach((off) => {
        const pPts = offsetPolyline2D(b.pts, off);
        const pg = buildPolylineRibbonGeometry(pPts, 0.20, 0.63, 0.86);
        if (pg) bParapetParts.push({ geo: pg, pos: [0, 0, 0] });
      });

      const [ax, az] = b.pts[0];
      const [bx, bz] = b.pts[1];
      const len = Math.hypot(bx - ax, bz - az);
      const ang = Math.atan2(bz - az, bx - ax);
      const count = Math.max(3, Math.floor(len / 4.2));
      for (let i = 1; i < count; i++) {
        const t = i / count;
        const px = ax + (bx - ax) * t;
        const pz = az + (bz - az) * t;
        const nx = -Math.sin(ang);
        const nz = Math.cos(ang);
        const bentSpan = Math.max(0.55, b.w * 0.34);
        pilingParts.push(
          { geo: pileGeo, pos: [px + nx * bentSpan, -0.28, pz + nz * bentSpan] },
          { geo: pileGeo, pos: [px - nx * bentSpan, -0.28, pz - nz * bentSpan] },
          { geo: crossCapGeo, pos: [px, 0.22, pz], rot: [0, -ang, 0], scale: [1, 1, b.w * 0.92] }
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
      { cx: -78, cz: 149, len: 84, rotY: -0.35, yTop: 0.68, railSeaX: -15.2, railLandX: -9.8 },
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
      [26, 86],
      [-7, 86],
    ];
    const secF: [number, number][] = [
      [100, -72],
      [148, -72],
      [152, -20],
      [82, -20],
    ];
    // Populated SEZ / Export Logistics Pad east of Tank Farm (strictly south of mainland rail corridor Z = -79)
    const secSez: [number, number][] = [
      [158, -68],
      [218, -68],
      [218, -12],
      [158, -12],
    ];
    const secTownship: [number, number][] = [
      [58, 168],
      [118, 168],
      [118, 214],
      [58, 214],
    ];

    return [
      { id: 'SEC-A', color: '#38bdf8', fill: '#a2a5a8', y: 0.49, ring: secA, textured: true, plainConcrete: true },
      { id: 'SEC-B', color: '#818cf8', fill: '#9fa2a5', y: 0.49, ring: secB, textured: true, plainConcrete: true },
      { id: 'SEC-F', color: '#f59e0b', fill: '#b8aa93', y: 0.54, ring: secF, textured: false, plainConcrete: false },
      { id: 'SEC-H', color: '#10b981', fill: '#928e84', y: 0.54, ring: secSez, textured: true, plainConcrete: false },
      { id: 'SEC-H-TOWN', color: '#10b981', fill: '#9d978a', y: 0.54, ring: secTownship, textured: false, plainConcrete: false },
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

  // Section C: Continuous Elevated 22m Crushed-Granite Railway Embankment + Symmetrical Curved Arterial Roads & Clean Curbs
  const { railEmbankmentGeo, railBallastGeo, arterialRoadGeo, roadJunctionsGeo, roadCurbsGeo } = useMemo(() => {
    const smoothRailPts = sampleSmoothCurve2D(SHARED_RAIL_WAYPOINTS, 280, 0.35);
    const railShoulderGeo = buildPolylineRibbonGeometry(smoothRailPts, 15.5, 0.34, 0.56);
    const railGeo = buildPolylineRibbonGeometry(smoothRailPts, 9.8, 0.50, 0.62);

    const westCoastalPts = sampleSmoothCurve2D(
      [
        [-4.2, -72],
        [-4.2, 42],
        [-5.8, 64],
        [-11.5, 81],
        [-18.0, 99],
        [-19.5, 119.5],
      ],
      180,
      0.34
    );
    const northCornerPts = sampleSmoothCurve2D(
      [
        [-4.2, -52],
        [-4.2, -70],
        [-2.0, -72],
        [33.0, -72],
        [39.5, -72],
      ],
      110,
      0.26
    );
    const whSpursParts: GeometryPart[] = [-60, -32, -4, 24, 52]
      .map((zc) =>
        buildPolylineRibbonGeometry(
          [
            [39.5, zc],
            [45.5, zc],
          ],
          4.2,
          0.44,
          0.514
        )
      )
      .filter((g): g is THREE.BufferGeometry => Boolean(g))
      .map((geo) => ({ geo, pos: [0, 0, 0] as [number, number, number] }));
    const whSpursMerged = whSpursParts.length ? buildMergedGeometry(whSpursParts) : null;
    whSpursParts.forEach((p) => p.geo.dispose());
    const blvdCausewayPts = sampleSmoothCurve2D(
      [
        [33.0, -72],
        [33.0, 72],
        [33.0, 97],
        [15.0, 108],
        [-6.0, 115],
        [-19.5, 119.5],
      ],
      180,
      0.32
    );
    const sh54Pts = sampleSmoothCurve2D(
      [
        [33, 98],
        [45, 114],
        [40, 168],
        [32, 260],
      ],
      120,
      0.34
    );
    const nh4bPts = sampleSmoothCurve2D(
      [
        [45, 114],
        [72, 136],
        [125, 178],
        [280, 265],
      ],
      160,
      0.35
    );
    const townshipEastPts = sampleSmoothCurve2D(
      [
        [122, 178],
        [122, 192],
        [122, 206],
      ],
      24,
      0.3
    );

    const rWest = buildPolylineRibbonGeometry(westCoastalPts, 3.2, 0.44, 0.515);
    const rNorth = buildPolylineRibbonGeometry(northCornerPts, 3.4, 0.44, 0.515);
    const r1 = buildPolylineRibbonGeometry(blvdCausewayPts, 5.6, 0.44, 0.515);
    const r2 = buildPolylineRibbonGeometry(sh54Pts, 4.4, 0.44, 0.515);
    const r3 = buildPolylineRibbonGeometry(
      [
        [-4.2, 18],
        [39.5, 18],
      ],
      3.5,
      0.44,
      0.515
    );
    const rSouthYard = buildPolylineRibbonGeometry(
      [
        [-5.2, 71],
        [39.5, 71],
      ],
      3.4,
      0.44,
      0.515
    );
    const r4 = buildPolylineRibbonGeometry(nh4bPts, 5.2, 0.44, 0.515);
    const r5 = buildPolylineRibbonGeometry(
      [
        [38, 178],
        [124, 178],
      ],
      3.0,
      0.44,
      0.515
    );
    const r6 = buildPolylineRibbonGeometry(
      [
        [35, 206],
        [124, 206],
      ],
      2.6,
      0.44,
      0.515
    );
    const rTownEast = buildPolylineRibbonGeometry(townshipEastPts, 2.8, 0.44, 0.515);

    const rParts: GeometryPart[] = [];
    [rWest, rNorth, r1, r2, r3, rSouthYard, r4, r5, r6, rTownEast, whSpursMerged].forEach((g) => {
      if (g) rParts.push({ geo: g, pos: [0, 0, 0] });
    });
    const roadMerged = buildMergedGeometry(rParts);
    rParts.forEach((p) => p.geo.dispose());

    // Seamless solid rectangular asphalt intersection aprons (zero circular discs/roundabouts)
    const jPadSq = new THREE.BoxGeometry(4.4, 0.08, 4.4);
    const jPadRect = new THREE.BoxGeometry(6.2, 0.08, 5.4);
    const junctionCoords: [number, number, boolean][] = [
      [-4.2, -72, false],
      [-4.2, -55, false],
      [-4.2, -34, false],
      [-4.2, -12, false],
      [-4.2, 12, false],
      [-4.2, 18, false],
      [-4.2, 34, false],
      [-4.2, 45, false],
      [-5.8, 71, false],
      [-14.5, 84.5, false],
      [-19.5, 119.5, true],
      [33.0, -72, true],
      [33.0, 18, true],
      [33.0, 65, true],
      [33.0, 71, true],
      [33.0, 98, true],
      [45.0, 114, true],
      [39.5, -72, false],
      [39.5, 18, false],
      [39.5, 65, false],
      [39.5, 71, false],
      [39.5, 82, false],
      [39.0, 178, false],
      [35.5, 206, false],
    ];
    const jParts: GeometryPart[] = junctionCoords.map(([jx, jz, big]) => ({
      geo: big ? jPadRect : jPadSq,
      pos: [jx, 0.479, jz],
    }));
    const junctionsMerged = buildMergedGeometry(jParts);
    jPadSq.dispose();
    jPadRect.dispose();

    // Raised yellow-and-black roadside curbs strictly between intersections (NEVER crossing open junctions!)
    const curbParts: GeometryPart[] = [];
    const addCurbSpan = (pts: [number, number][]) => {
      const g = buildPolylineRibbonGeometry(pts, 0.22, 0.48, 0.575);
      if (g) curbParts.push({ geo: g, pos: [0, 0, 0] });
    };
    // West coastal curb (unbroken sea-side & broken yard-side between cross-roads)
    [
      [-68, -58],
      [-51, -37],
      [-31, -15],
      [-9, 9],
      [21, 31],
      [37, 42],
    ].forEach(([z0, z1]) => {
      addCurbSpan([
        [-5.85, z0],
        [-5.85, z1],
      ]);
      addCurbSpan([
        [-2.55, z0],
        [-2.55, z1],
      ]);
    });
    // 4-Lane Divided Arterial Blvd curb spans cleanly outside intersections
    [
      [-68, 14],
      [22, 61],
      [75, 93],
    ].forEach(([z0, z1]) => {
      addCurbSpan([
        [30.0, z0],
        [30.0, z1],
      ]);
      addCurbSpan([
        [36.0, z0],
        [36.0, z1],
      ]);
    });
    // Outer NH-4B & causeway curves (safe outside intersection pads)
    const causewayOuterPts = sampleSmoothCurve2D(
      [
        [28, 102],
        [14, 108],
        [-5, 114.5],
        [-15, 118],
      ],
      48,
      0.32
    );
    addCurbSpan(offsetPolyline2D(causewayOuterPts, 2.52));
    addCurbSpan(offsetPolyline2D(causewayOuterPts, -2.52));
    const nh4bSpanPts = sampleSmoothCurve2D(
      [
        [52, 120],
        [72, 136],
        [125, 178],
        [240, 242],
      ],
      80,
      0.34
    );
    addCurbSpan(offsetPolyline2D(nh4bSpanPts, 2.32));
    addCurbSpan(offsetPolyline2D(nh4bSpanPts, -2.32));

    const curbsMerged = buildMergedGeometry(curbParts);
    curbParts.forEach((p) => p.geo.dispose());

    return {
      railEmbankmentGeo: railShoulderGeo,
      railBallastGeo: railGeo,
      arterialRoadGeo: roadMerged,
      roadJunctionsGeo: junctionsMerged,
      roadCurbsGeo: curbsMerged,
    };
  }, []);

  // Instanced crossed-alpha foliage canopies across Green Hill, Elephanta, Nhava Mangroves & Highway Greenbelts
  const treeGeos = useMemo(() => createCrossedTreeGeometry(), []);
  const treeInstances = useMemo(() => {
    const list: { pos: [number, number, number]; scale: number; rotY: number; color: string }[] = [];
    const palette = ['#b8d098', '#c8deb0', '#a8c28a', '#d2e2b6'];
    const forestPalette = ['#8cb370', '#9ec282', '#7ba362', '#afd092', '#6f9657'];

    // 1. Dense Green Zone Hill Forest (jittered grid + natural canopy clusters, strictly cleared of rail & highways)
    let seedIdx = 0;
    for (let gx = 80; gx <= 206; gx += 5.8) {
      for (let gz = -18; gz <= 126; gz += 5.8) {
        seedIdx++;
        const wx = gx + (hash2(seedIdx * 1.37, 4.1) - 0.5) * 4.4;
        const wz = gz + (hash2(seedIdx * 2.19, 7.9) - 0.5) * 4.4;
        if (getMinCorridorDistXZ(wx, wz) < 13.5) continue;
        const h = sampleMultiSpurHillHeight(wx - 142, wz - 54, 132, 152, 9.4, 5.7, 0, [142, 54]);
        if (h > 0.34) {
          list.push({
            pos: [wx, 0.4 + h, wz],
            scale: 1.25 + hash2(seedIdx, 9.1) * 0.95,
            rotY: hash2(seedIdx, 3.3) * Math.PI * 2,
            color: forestPalette[seedIdx % forestPalette.length],
          });
        }
      }
    }

    // 2. Dense Northern Mangrove & Coastal Forest covering the entire smooth Nhava / Ulwe Peninsula across Nhava Creek
    for (let gx = -56; gx <= 460; gx += 5.8) {
      for (let gz = -295; gz <= -100; gz += 5.8) {
        seedIdx++;
        const tx = gx + (hash2(seedIdx * 3.11, 2.3) - 0.5) * 4.4;
        const tz = gz + (hash2(seedIdx * 1.93, 6.7) - 0.5) * 4.4;
        if (tx < -56 || tx > 465) continue;
        // Rounded western cape taper so trees hug the curved headland naturally
        if (tx < -42 && (tz > -114 || tz < -150)) continue;
        const southShore = sampleNorthBankShoreZ(tx) - 2.6;
        const northEdge = sampleNorthBankOuterZ(tx) + 3.4;
        if (tz <= southShore && tz >= northEdge) {
          list.push({
            pos: [tx, 0.21, tz],
            scale: 1.28 + hash2(seedIdx, 12.1) * 1.05,
            rotY: hash2(seedIdx, 7.7) * Math.PI * 2,
            color: forestPalette[(seedIdx * 3) % forestPalette.length],
          });
        }
      }
    }

    // 3. Mainland Coastal Woodlands, East Foothills, Highway Greenbelts & Parks (strictly cleared of roads, rails, SEZ & Township)
    for (let i = 0; i < 420; i++) {
      const cluster = i % 4;
      let tx = 0;
      let tz = 0;
      if (cluster === 0) {
        // South-west coastal belt beside BMCT corridor
        tx = 4 + hash2(i * 2.1, 1.3) * 24;
        tz = 128 + hash2(i * 3.1, 7.1) * 135;
      } else if (cluster === 1) {
        // Eastern foothill woodland behind SEZ & Green Hill
        tx = 224 + hash2(i * 4.2, 2.7) * 95;
        tz = -68 + hash2(i * 1.8, 5.2) * 280;
      } else if (cluster === 2) {
        // Southern highway greenbelts outside Township buildings
        tx = 44 + hash2(i * 3.3, 6.1) * 115;
        tz = 144 + hash2(i * 2.7, 3.9) * 105;
        if (tx > 56 && tx < 126 && tz > 164 && tz < 216) continue;
      } else {
        // North-east corridor woodland south of Nhava Creek & east of Tank Farm
        tx = 160 + hash2(i * 2.9, 8.1) * 145;
        tz = -92 + hash2(i * 3.7, 4.4) * 32;
      }
      if (getMinCorridorDistXZ(tx, tz) < 11.5) continue;
      const th = sampleMainlandHillHeight(tx, tz);
      list.push({
        pos: [tx, 0.45 + th, tz],
        scale: 1.0 + hash2(i, 8.7) * 0.9,
        rotY: hash2(i, 4.4) * Math.PI * 2,
        color: palette[(i + 2) % palette.length],
      });
    }

    return list;
  }, []);

  const bollardRef = useRef<THREE.InstancedMesh>(null);
  const fenderRef = useRef<THREE.InstancedMesh>(null);
  const canopyRef = useRef<THREE.InstancedMesh>(null);
  const trunkRef = useRef<THREE.InstancedMesh>(null);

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
        dummy.rotation.set(0, t.rotY, 0);
        dummy.scale.setScalar(t.scale);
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
  }, [bollardTransforms, fenderTransforms, treeInstances]);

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
        <mesh geometry={mainlandGeo} position={[0, -0.35, 0]} receiveShadow>
          <meshStandardMaterial color="#677558" roughness={0.94} />
        </mesh>
      )}

      {/* Organic Northern Mangrove Peninsula & Tidal Mudflat Skirt (Nhava Creek) */}
      {northMudflatGeo && (
        <mesh geometry={northMudflatGeo} position={[0, -0.35, 0]}>
          <meshStandardMaterial color="#5e6752" roughness={0.96} />
        </mesh>
      )}
      {northMangroveGeo && (
        <mesh geometry={northMangroveGeo} position={[0, -0.35, 0]} receiveShadow>
          <meshStandardMaterial color="#4a5f42" roughness={0.95} />
        </mesh>
      )}

      {/* Northern Breakwater Arm */}
      {breakwaterGeo && (
        <mesh geometry={breakwaterGeo} receiveShadow>
          <meshStandardMaterial color="#7e796f" roughness={0.9} />
        </mesh>
      )}

      {/* Organic Multi-Spur Hills */}
      <mesh
        geometry={hillsGeo}
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          onSelectSection('SEC-E');
        }}
      >
        <meshStandardMaterial vertexColors roughness={0.92} flatShading={false} />
      </mesh>

      {/* Instanced Crossed-Alpha Foliage Canopies & Trunks */}
      <instancedMesh
        ref={canopyRef}
        geometry={treeGeos.canopyGeo}
        args={[undefined, undefined, treeInstances.length]}
      >
        <meshStandardMaterial
          map={canopyTex}
          alphaTest={0.48}
          side={THREE.DoubleSide}
          roughness={0.86}
        />
      </instancedMesh>
      <instancedMesh
        ref={trunkRef}
        geometry={treeGeos.trunkGeo}
        args={[undefined, undefined, treeInstances.length]}
      >
        <meshStandardMaterial color="#5c4a38" roughness={0.92} />
      </instancedMesh>

      {/* Sealed Concrete Approach Bridges + Asphalt Carriageways + Parapet Barriers & Seabed Pilings */}
      {bridgesGeo && (
        <mesh geometry={bridgesGeo} receiveShadow>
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
        <mesh geometry={bridgeAsphaltGeo} receiveShadow>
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
        <mesh geometry={bridgeParapetsGeo}>
          <meshStandardMaterial map={longCurbTex} roughness={0.6} />
        </mesh>
      )}
      {bridgePilingsGeo && (
        <mesh geometry={bridgePilingsGeo}>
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

      {/* Quay Seaward Details */}
      {quayCurbsGeo && (
        <mesh geometry={quayCurbsGeo}>
          <meshStandardMaterial map={curbPbr.map} roughness={0.55} />
        </mesh>
      )}
      {craneRailsGeo && (
        <mesh geometry={craneRailsGeo}>
          <meshStandardMaterial color="#94a3b8" metalness={0.82} roughness={0.32} />
        </mesh>
      )}
      <instancedMesh ref={bollardRef} args={[undefined, undefined, bollardTransforms.length]}>
        <cylinderGeometry args={[0.1, 0.13, 0.24, 6]} />
        <meshStandardMaterial color="#334155" metalness={0.5} roughness={0.5} />
      </instancedMesh>
      <instancedMesh ref={fenderRef} args={[undefined, undefined, fenderTransforms.length]}>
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
                map={s.textured ? (s.plainConcrete ? concretePbr.map : yardPbr.map) : undefined}
                bumpMap={s.textured ? (s.plainConcrete ? concretePbr.bumpMap : yardPbr.bumpMap) : undefined}
                bumpScale={s.textured ? 0.025 : 0}
                color={s.fill}
                roughness={0.86}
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
          <meshStandardMaterial color="#625a52" roughness={0.95} />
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
            map={ballastPbr.map}
            bumpMap={ballastPbr.bumpMap}
            bumpScale={0.11}
            roughness={0.94}
            color={selectedId === 'SEC-C' ? '#cbd5e1' : '#ffffff'}
          />
        </mesh>
      )}

      {/* Section D: Connected Arterial Road Network + Raised Yellow-Black Roadside Curbs */}
      {arterialRoadGeo && (
        <mesh
          geometry={arterialRoadGeo}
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
            color={selectedId === 'SEC-D' ? '#94a3b8' : '#ffffff'}
            polygonOffset
            polygonOffsetFactor={-4}
            polygonOffsetUnits={-4}
          />
        </mesh>
      )}
      {/* Solid Asphalt Intersection Aprons Eliminating Overlapped Lane Stripes */}
      {roadJunctionsGeo && (
        <mesh geometry={roadJunctionsGeo} receiveShadow>
          <meshStandardMaterial
            color="#4B5058"
            roughness={0.86}
            polygonOffset
            polygonOffsetFactor={-5}
            polygonOffsetUnits={-5}
          />
        </mesh>
      )}
      {roadCurbsGeo && (
        <mesh geometry={roadCurbsGeo}>
          <meshStandardMaterial map={longCurbTex} roughness={0.62} />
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
