import type { RoadSurfaceKind, RoutePath } from './roadGraph';
import type { CargoCategory } from './containerLedger';

export type TurnSignalSide = 'NONE' | 'LEFT' | 'RIGHT';

export interface VehicleSignalState {
  leftTurn: boolean;
  rightTurn: boolean;
  brakeLight: boolean;
  reverseLight: boolean;
  hazardBlink: boolean;
}

export const ZONE_SPEED_LIMITS: Record<RoadSurfaceKind, number> = {
  CITY_HIGHWAY: 7.2,
  ARTERIAL: 6.4,
  PERIMETER: 5.5,
  BRIDGE: 4.3,
  BMCT_ROAD: 4.1,
  RAIL_TRANSFER: 4.0,
  YARD_BLVD: 3.6,
  CROSS_ALLEY: 3.3,
  SERVICE_CONCRETE: 3.4,
  EAST_ACCESS: 4.8,
  TANKER_LOOP: 3.0,
};

/** Effective zone speed cap in sim units/sec (loaded trailers obey ~88% cap for safe braking mass) */
export function getZoneMaxSpeed(kind: RoadSurfaceKind | undefined, isLoaded: boolean): number {
  const base = kind ? ZONE_SPEED_LIMITS[kind] ?? 4.8 : 4.8;
  return isLoaded ? base * 0.88 : base;
}

/**
 * Look ahead 6..18u along route points and evaluate both safe cornering deceleration
 * factor and pre-turn left/right amber blinker intent.
 */
export function evaluateAheadGeometry(
  route: RoutePath,
  distanceS: number
): { cornerSpeedFactor: number; turnSignal: TurnSignalSide } {
  const { pts, cumLens, totalLength } = route;
  if (pts.length < 3 || totalLength < 1) {
    return { cornerSpeedFactor: 1.0, turnSignal: 'NONE' };
  }

  // Locate current segment index
  let curIdx = 0;
  for (let i = 0; i < cumLens.length - 1; i++) {
    if (cumLens[i + 1] >= distanceS) {
      curIdx = i;
      break;
    }
    curIdx = i;
  }

  const pA = pts[curIdx];
  const pB = pts[Math.min(pts.length - 1, curIdx + 1)];
  let baseDx = pB[0] - pA[0];
  let baseDz = pB[1] - pA[1];
  const baseLen = Math.hypot(baseDx, baseDz);
  if (baseLen < 1e-5) return { cornerSpeedFactor: 1.0, turnSignal: 'NONE' };
  baseDx /= baseLen;
  baseDz /= baseLen;

  let maxCrossMag = 0;
  let dominantCross = 0;
  const maxCheckS = Math.min(totalLength, distanceS + 16.0);

  for (let j = curIdx + 1; j < pts.length - 1; j++) {
    if (cumLens[j] > maxCheckS) break;
    const nA = pts[j];
    const nB = pts[j + 1];
    let ndx = nB[0] - nA[0];
    let ndz = nB[1] - nA[1];
    const nLen = Math.hypot(ndx, ndz);
    if (nLen < 1e-5) continue;
    ndx /= nLen;
    ndz /= nLen;

    const dot = Math.max(-1, Math.min(1, baseDx * ndx + baseDz * ndz));
    const angle = Math.acos(dot);
    // Right-handed (X east, Z south): cross = baseDx*ndz - baseDz*ndx > 0 => RIGHT turn
    const cross = baseDx * ndz - baseDz * ndx;
    const lookDist = Math.max(0.5, cumLens[j] - distanceS);
    const weight = angle / (1.0 + lookDist * 0.08);
    if (weight > maxCrossMag) {
      maxCrossMag = weight;
      dominantCross = cross;
    }
  }

  const cornerSpeedFactor = Math.max(0.42, Math.min(1.0, 1.0 - maxCrossMag * 0.48));
  let turnSignal: TurnSignalSide = 'NONE';
  if (maxCrossMag > 0.16 && Math.abs(dominantCross) > 0.18) {
    turnSignal = dominantCross > 0 ? 'RIGHT' : 'LEFT';
  }
  return { cornerSpeedFactor, turnSignal };
}

/** Strict intersection right-of-way score: higher score has priority at crossings/roundabouts */
export function getRightOfWayPriority(
  isLoaded: boolean,
  category: CargoCategory | undefined,
  numericId: number
): number {
  let score = isLoaded ? 1000 : 200;
  if (category === 'HAZMAT' || category === 'REEFER') score += 120;
  else if (category === 'RAIL_EXPRESS') score += 60;
  // Tie-break deterministically by lower vehicle ID
  return score - numericId * 0.01;
}
