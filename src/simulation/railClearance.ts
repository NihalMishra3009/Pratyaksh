import * as THREE from 'three';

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

/** Ballast half-width (4.9m) + catenary mast & shoulder envelope (0.8m) = 5.7m */
export const RAIL_BALLAST_HALF_WIDTH = 5.7;
/** Required minimum clear strip between rail ballast / catenary poles and Zone 3 outer concrete curb / fence */
export const ZONE3_BUFFER_GAP = 3.6;

export interface RailEdgeSample {
  u: number;
  railX: number;
  railZ: number;
  ballastEdgeX: number;
  ballastEdgeZ: number;
  safeZone3X: number;
  safeZone3Z: number;
  normalX: number;
  normalZ: number;
  distToCenter: number;
  distToBallast: number;
}

interface CurveSample {
  u: number;
  x: number;
  z: number;
  nx: number; // inward normal pointing toward +X / +Z (Zone 3 / inland side)
  nz: number;
}

let cachedSamples: CurveSample[] | null = null;

function ensureRailSamples(): CurveSample[] {
  if (cachedSamples) return cachedSamples;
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
  const samples: CurveSample[] = [];
  const N = 360;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    curve.getPointAt(u, p);
    curve.getTangentAt(u, t).normalize();
    r.crossVectors(up, t).normalize();
    // Ensure normal consistently points inland (+X, or +Z where tracks run mostly East-West)
    if (Math.abs(r.x) > Math.abs(r.z)) {
      if (r.x < 0) r.negate();
    } else if (r.z < 0) {
      r.negate();
    }
    samples.push({ u, x: p.x, z: p.z, nx: r.x, nz: r.z });
  }
  cachedSamples = samples;
  return samples;
}

/**
 * Pure single-source query returning closest point on rail centerline, outer Zone 3-facing ballast edge,
 * safe Zone 3 perimeter point (ballast + >= 3.6m clear strip), and inward normal toward Zone 3.
 */
export function getInnerRailEdgeAt(wx: number, wz: number): RailEdgeSample {
  const samples = ensureRailSamples();
  let best = samples[0];
  let bestDistSq = Infinity;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const dx = wx - s.x;
    const dz = wz - s.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      best = s;
    }
  }
  const distToCenter = Math.sqrt(bestDistSq);
  const totalReq = RAIL_BALLAST_HALF_WIDTH + ZONE3_BUFFER_GAP;
  return {
    u: best.u,
    railX: best.x,
    railZ: best.z,
    ballastEdgeX: best.x + best.nx * RAIL_BALLAST_HALF_WIDTH,
    ballastEdgeZ: best.z + best.nz * RAIL_BALLAST_HALF_WIDTH,
    safeZone3X: best.x + best.nx * totalReq,
    safeZone3Z: best.z + best.nz * totalReq,
    normalX: best.nx,
    normalZ: best.nz,
    distToCenter,
    distToBallast: distToCenter - RAIL_BALLAST_HALF_WIDTH,
  };
}

/** Contoured Zone 3 Concrete Pad perimeter vertices strictly clear of curved rail corridor */
const BASE_ZONE3_RING: [number, number][] = [
  [79.2, -17.0],
  [79.6, -24.5],
  [80.6, -34.0],
  [83.8, -46.0],
  [89.6, -55.8],
  [97.2, -63.6],
  [106.0, -69.2],
  [116.0, -72.0],
  [127.8, -72.5],
  [152.0, -71.8],
  [152.0, -17.0],
];

/**
 * Returns Zone 3 contoured polygon ring inset inward by `insetMeters` along all sides
 * (0m = concrete slab outer coping, 0.75m = perimeter security fence, 1.75m = continuous red fire-water ring main).
 */
export function getZone3ContouredPerimeter(insetMeters = 0): [number, number][] {
  if (insetMeters === 0) return BASE_ZONE3_RING.map(([x, z]) => [x, z]);
  const n = BASE_ZONE3_RING.length;
  const out: [number, number][] = [];
  const cx = 117.0;
  const cz = -46.0;
  for (let i = 0; i < n; i++) {
    const [px, pz] = BASE_ZONE3_RING[i];
    const vx = cx - px;
    const vz = cz - pz;
    const len = Math.hypot(vx, vz) || 1;
    out.push([px + (vx / len) * insetMeters, pz + (vz / len) * insetMeters]);
  }
  return out;
}

/** Single source crossing endpoints & buried culvert trajectory connecting Zone 3 <-> BPCL jetty pipe rack */
export const ZONE3_CROSSING = {
  dropPitPos: [102.0, 0.56, -63.4] as [number, number, number], // Inside Zone 3 contoured fence beside Custody Meter Skid
  ivc01Pos: [78.5, 0.56, -75.6] as [number, number, number], // Compact rectangular inline valve chamber outside curved rail ballast
  westCornerPos: [-7.4, 0.56, -75.4] as [number, number, number], // NW coastal utility verge bend (strictly north of roads/WH-01)
  bpclRisePitPos: [-14.5, 0.56, 92.5] as [number, number, number], // Coastal riser beside BPCL jetty trestle (clear of SW curb & crosswalks)
  culvertDepthY: -2.45, // Deep buried elevation cleanly below rail level (+0.62..+0.70) & roadways (+0.555)
} as const;

export function isPointInsidePolygon2D(px: number, pz: number, poly: [number, number][]): boolean {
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

/**
 * Mandatory outer-edge containment validator: tests 8 rim samples around (radius + 2.5m)
 * against BOTH contoured fence polygon AND rail ballast + 4.0m safety envelope.
 * Shifts any offending tank cleanly inward along Zone 3 interior vector.
 */
export function assertTanksInsideZone3(
  tanks: { id: string; code: string; pos: [number, number, number]; radius: number }[]
): void {
  const fencePoly = getZone3ContouredPerimeter(0.75);
  const minRailCenterDist = RAIL_BALLAST_HALF_WIDTH + 4.0;
  const targetCx = 123.0;
  const targetCz = -46.0;

  for (let i = 0; i < tanks.length; i++) {
    const tk = tanks[i];
    const checkRim = (cx: number, cz: number): boolean => {
      const checkR = tk.radius + 2.5;
      for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2;
        const sx = cx + Math.cos(ang) * checkR;
        const sz = cz + Math.sin(ang) * checkR;
        if (!isPointInsidePolygon2D(sx, sz, fencePoly)) return false;
        if (getInnerRailEdgeAt(sx, sz).distToCenter < minRailCenterDist) return false;
      }
      return true;
    };

    if (!checkRim(tk.pos[0], tk.pos[2])) {
      let shifted = false;
      for (let step = 1; step <= 20; step++) {
        const frac = step * 0.04;
        const nx = tk.pos[0] + (targetCx - tk.pos[0]) * frac;
        const nz = tk.pos[2] + (targetCz - tk.pos[2]) * frac;
        if (checkRim(nx, nz)) {
          tk.pos[0] = Number(nx.toFixed(2));
          tk.pos[2] = Number(nz.toFixed(2));
          shifted = true;
          break;
        }
      }
      if (!shifted && import.meta.env.DEV) {
        console.error(`[Zone3 Containment] Tank ${tk.code} failed rail/fence containment at (${tk.pos[0]}, ${tk.pos[2]})`);
      }
    }
  }
}

let clearanceAudited = false;

/** Dev-mode startup verification confirming zero Zone 3 encroachment on rail ballast or outer road */
export function auditZone3RailClearance(
  objects: { label: string; x: number; z: number; margin?: number }[]
): void {
  if (clearanceAudited) return;
  clearanceAudited = true;
  if (!import.meta.env.DEV) return;

  for (let i = 0; i < objects.length; i++) {
    const obj = objects[i];
    const info = getInnerRailEdgeAt(obj.x, obj.z);
    const clearance = info.distToBallast - (obj.margin ?? 0);
    if (clearance < 1.2) {
      console.warn(
        `[Zone3 Clearance Audit] ${obj.label} at (${obj.x.toFixed(1)}, ${obj.z.toFixed(1)}) has only ${clearance.toFixed(2)}m clearance from rail ballast`
      );
    }
  }
}
