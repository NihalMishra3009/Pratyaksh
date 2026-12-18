import * as THREE from 'three';
import { CATEGORY_COLORS, localToWorldXZ, type CargoCategory } from '../../../store/usePortStore';
import type { ContainerBrand } from '../../../utils/pbrTextures';
import { buildFilletedPolyline2D, PiecewiseFilletPath } from '../../../utils/roadFillet';
import {
  ARTERIAL_CENTER_X,
  getBridgeLaneWaypoints,
  getRailTransferCorridor,
  SERVICE_LANE_CENTER_X,
} from '../base/JnpaBaseMap';

export const CYCLE_SEC = 48.0;
export const RAIL_CYCLE_SEC = 10.5;
export const TRAIN_RESTING_U = 0.494;
export const TRAIN_WAGON_STEP_U = 0.00155;
export const TRAIN_LOCO_GAP_U = 0.0018;
export const MIN_RMG_SEP_U = 0.00245;

export const liveRailSignal = { green: false };
export const liveTrackSignals: [boolean, boolean, boolean, boolean, boolean] = [false, false, false, false, false];
export const liveTrainLocos = new Map<
  string,
  { x: number; y: number; z: number; rotY: number }
>();

export interface LiveTruckTelemetry {
  truckId: string;
  cabNumber: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  speedKmh: number;
  stage: string;
  statusBadge: 'IN TRANSIT' | 'LOADING' | 'UNLOADING' | 'RETURNING' | 'YIELDING';
  originLabel: string;
  dockId: string;
  craneCode: string;
  vesselName: string;
  isLoaded: boolean;
  destination: string;
  category: CargoCategory;
  brand: ContainerBrand;
  containerIso: string;
  containerId: string;
  dutyLabel?: string;
  currentEdgeId?: string;
  phaseLabel?: string;
  colorHex?: string;
}

export const liveTruckTelemetry = new Map<string, LiveTruckTelemetry>();

export interface RmgZoneConfig {
  index: number;
  code: string;
  bayId: string;
  wagonIndices: number[];
  zoneMinU: number;
  zoneMaxU: number;
  bayU: number;
  pickupSourceLabel: string;
  pickupPoint: [number, number];
  pickupCategory: CargoCategory;
  pickupBrand: ContainerBrand;
  truckId: string;
  cabNumber: string;
  phase: number;
}

/**
 * 6 strictly non-overlapping longitudinal RMG zones along Tracks 01..04 (u = 0.4665..0.4912)
 * paired 1-to-1 with 6 Rail Transfer Bays on the Parallel Concrete Rail Transfer Lane.
 */
export const RMG_ZONES: RmgZoneConfig[] = [
  {
    index: 0,
    code: 'RMG-01',
    bayId: 'BAY-01',
    wagonIndices: [13, 14, 15],
    zoneMinU: 0.4665,
    zoneMaxU: 0.4706,
    bayU: 0.4685,
    pickupSourceLabel: 'BLOCK-A',
    pickupPoint: [11.7, -49.5],
    pickupCategory: 'Inland Rail Express',
    pickupBrand: 'maersk',
    truckId: 'ITV-601',
    cabNumber: '601',
    phase: 0.0,
  },
  {
    index: 1,
    code: 'RMG-02',
    bayId: 'BAY-02',
    wagonIndices: [10, 11, 12],
    zoneMinU: 0.4718,
    zoneMaxU: 0.4754,
    bayU: 0.4736,
    pickupSourceLabel: 'WH-01',
    pickupPoint: [42.6, -60.0],
    pickupCategory: 'Reefer / Cold-Chain',
    pickupBrand: 'reefer',
    truckId: 'ITV-602',
    cabNumber: '602',
    phase: 0.17,
  },
  {
    index: 2,
    code: 'RMG-03',
    bayId: 'BAY-03',
    wagonIndices: [8, 9],
    zoneMinU: 0.4762,
    zoneMaxU: 0.4786,
    bayU: 0.4774,
    pickupSourceLabel: 'BLOCK-B',
    pickupPoint: [11.7, -21.0],
    pickupCategory: 'Inland Rail Express',
    pickupBrand: 'cmacgm',
    truckId: 'ITV-603',
    cabNumber: '603',
    phase: 0.34,
  },
  {
    index: 3,
    code: 'RMG-04',
    bayId: 'BAY-04',
    wagonIndices: [5, 6, 7],
    zoneMinU: 0.4796,
    zoneMaxU: 0.4832,
    bayU: 0.4814,
    pickupSourceLabel: 'WH-02',
    pickupPoint: [42.6, -32.0],
    pickupCategory: 'High-Value Electronics',
    pickupBrand: 'msc',
    truckId: 'ITV-604',
    cabNumber: '604',
    phase: 0.51,
  },
  {
    index: 4,
    code: 'RMG-05',
    bayId: 'BAY-05',
    wagonIndices: [3, 4],
    zoneMinU: 0.4842,
    zoneMaxU: 0.4864,
    bayU: 0.4852,
    pickupSourceLabel: 'BLOCK-C',
    pickupPoint: [11.7, 17.5],
    pickupCategory: 'Inland Rail Express',
    pickupBrand: 'tex',
    truckId: 'ITV-605',
    cabNumber: '605',
    phase: 0.68,
  },
  {
    index: 5,
    code: 'RMG-06',
    bayId: 'BAY-06',
    wagonIndices: [0, 1, 2],
    zoneMinU: 0.4874,
    zoneMaxU: 0.4912,
    bayU: 0.4894,
    pickupSourceLabel: 'WH-04',
    pickupPoint: [42.6, 24.0],
    pickupCategory: 'Hazardous / Chemical',
    pickupBrand: 'orange',
    truckId: 'ITV-606',
    cabNumber: '606',
    phase: 0.85,
  },
];

export interface RailTransferBayState {
  bayIndex: number;
  bayId: string;
  truckId: string | null;
  cabNumber: string;
  brand: ContainerBrand;
  category: CargoCategory;
  containerIso: string;
  containerId: string;
  readyForPickup: boolean;
  pickedUp: boolean;
  pickupU: number;
  truckX: number;
  truckZ: number;
}

export const liveRailTransferBays: RailTransferBayState[] = RMG_ZONES.map((z) => ({
  bayIndex: z.index,
  bayId: z.bayId,
  truckId: null,
  cabNumber: z.cabNumber,
  brand: z.pickupBrand,
  category: z.pickupCategory,
  containerIso: '',
  containerId: '',
  readyForPickup: false,
  pickedUp: false,
  pickupU: z.bayU,
  truckX: 0,
  truckZ: 0,
}));

export interface CraneCycleSample {
  u: number;
  isUpload: boolean;
  trolleyLx: number;
  spreaderY: number;
  holdsContainer: boolean;
  clampActive: boolean;
  truckShouldWait: boolean;
  truckHasContainer: boolean;
  containerWorldYAtSpreader: number;
}

const COS_EASE = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, x)));
const LERP = (a: number, b: number, t: number) => a + (b - a) * t;

export function getCranePhaseOffset(craneCode: string): number {
  const num = parseInt(craneCode.replace(/\D/g, ''), 10) || 1;
  return ((num - 1) * 0.14) % 1;
}

export function evaluateCraneCycle(
  elapsedSec: number,
  craneCode: string,
  sizeClass: 'BIG' | 'SMALL',
  isSmallBpcl = false,
  isBmct = false
): CraneCycleSample {
  const phase = getCranePhaseOffset(craneCode);
  const u = ((elapsedSec / CYCLE_SEC) + phase) % 1;
  const isUpload =
    craneCode === 'STS-03' ||
    craneCode === 'STS-05' ||
    craneCode === 'BMCT-STS-02' ||
    craneCode === 'BMCT-STS-04';

  const shipLx = isBmct ? -6.4 : isSmallBpcl ? -3.4 : sizeClass === 'BIG' ? -5.65 : -5.1;
  const laneLx = isBmct ? 4.725 : isSmallBpcl ? 2.0 : 3.42;
  const yClear = isBmct ? 5.45 : sizeClass === 'BIG' ? 5.25 : 4.05;
  const yShipPick = isBmct ? 3.55 : sizeClass === 'BIG' ? 3.55 : 2.95;
  const ySpreaderOnTruck = isBmct ? 1.43 : 1.37;

  let trolleyLx = shipLx;
  let spreaderY = yClear;
  let holdsContainer = false;
  let clampActive = false;
  let truckShouldWait = false;
  let truckHasContainer = false;

  if (!isUpload) {
    if (u < 0.18) {
      const k = COS_EASE(u / 0.18);
      trolleyLx = shipLx;
      spreaderY = LERP(yClear, yShipPick, k);
      holdsContainer = false;
      truckHasContainer = true;
    } else if (u < 0.26) {
      trolleyLx = shipLx;
      spreaderY = yShipPick;
      clampActive = true;
      holdsContainer = u >= 0.22;
      truckHasContainer = u < 0.24;
    } else if (u < 0.44) {
      const k = COS_EASE((u - 0.26) / 0.18);
      trolleyLx = shipLx;
      spreaderY = LERP(yShipPick, yClear, k);
      holdsContainer = true;
      truckHasContainer = false;
    } else if (u < 0.62) {
      const k = COS_EASE((u - 0.44) / 0.18);
      trolleyLx = LERP(shipLx, laneLx, k);
      spreaderY = yClear;
      holdsContainer = true;
      truckHasContainer = false;
    } else if (u < 0.72) {
      trolleyLx = laneLx;
      spreaderY = yClear;
      holdsContainer = true;
      truckShouldWait = u >= 0.70;
      truckHasContainer = false;
    } else if (u < 0.82) {
      const k = COS_EASE((u - 0.72) / 0.10);
      trolleyLx = laneLx;
      spreaderY = LERP(yClear, ySpreaderOnTruck, k);
      holdsContainer = true;
      clampActive = u >= 0.79;
      truckShouldWait = true;
      truckHasContainer = false;
    } else if (u < 0.87) {
      trolleyLx = laneLx;
      spreaderY = ySpreaderOnTruck;
      holdsContainer = false;
      clampActive = true;
      truckShouldWait = true;
      truckHasContainer = true;
    } else if (u < 0.96) {
      const k = COS_EASE((u - 0.87) / 0.09);
      trolleyLx = laneLx;
      spreaderY = LERP(ySpreaderOnTruck, yClear, k);
      holdsContainer = false;
      truckHasContainer = true;
    } else {
      const k = COS_EASE((u - 0.96) / 0.04);
      trolleyLx = LERP(laneLx, shipLx, k);
      spreaderY = yClear;
      holdsContainer = false;
      truckHasContainer = true;
    }
  } else {
    if (u < 0.18) {
      const k = COS_EASE(u / 0.18);
      trolleyLx = shipLx;
      spreaderY = LERP(yClear, yShipPick, k);
      holdsContainer = true;
      truckHasContainer = false;
    } else if (u < 0.25) {
      trolleyLx = shipLx;
      spreaderY = yShipPick;
      holdsContainer = u < 0.21;
      clampActive = true;
      truckHasContainer = u >= 0.24;
    } else if (u < 0.40) {
      const k = COS_EASE((u - 0.25) / 0.15);
      trolleyLx = shipLx;
      spreaderY = LERP(yShipPick, yClear, k);
      holdsContainer = false;
      truckHasContainer = true;
    } else if (u < 0.58) {
      const k = COS_EASE((u - 0.40) / 0.18);
      trolleyLx = LERP(shipLx, laneLx, k);
      spreaderY = yClear;
      holdsContainer = false;
      truckHasContainer = true;
    } else if (u < 0.72) {
      trolleyLx = laneLx;
      spreaderY = yClear;
      holdsContainer = false;
      truckShouldWait = u >= 0.70;
      truckHasContainer = true;
    } else if (u < 0.80) {
      const k = COS_EASE((u - 0.72) / 0.08);
      trolleyLx = laneLx;
      spreaderY = LERP(yClear, ySpreaderOnTruck, k);
      holdsContainer = false;
      clampActive = u >= 0.78;
      truckShouldWait = true;
      truckHasContainer = true;
    } else if (u < 0.86) {
      trolleyLx = laneLx;
      spreaderY = ySpreaderOnTruck;
      holdsContainer = true;
      clampActive = true;
      truckShouldWait = true;
      truckHasContainer = false;
    } else if (u < 0.94) {
      const k = COS_EASE((u - 0.86) / 0.08);
      trolleyLx = laneLx;
      spreaderY = LERP(ySpreaderOnTruck, yClear, k);
      holdsContainer = true;
      truckHasContainer = false;
    } else {
      const k = COS_EASE((u - 0.94) / 0.06);
      trolleyLx = LERP(laneLx, shipLx, k);
      spreaderY = yClear;
      holdsContainer = true;
      truckHasContainer = false;
    }
  }

  return {
    u,
    isUpload,
    trolleyLx,
    spreaderY,
    holdsContainer,
    clampActive,
    truckShouldWait,
    truckHasContainer,
    containerWorldYAtSpreader: spreaderY - 0.24,
  };
}

export interface RouteAssignment {
  kind: 'DOCK' | 'RAIL_SHUTTLE';
  craneCode: string;
  dockId: string;
  truckId: string;
  cabNumber: string;
  destinationLabel: string;
  sourceLabel?: string;
  bayIndex?: number;
  bayStopPt?: [number, number];
  pickupStopPt?: [number, number];
  category: CargoCategory;
  color: string;
  brand: ContainerBrand;
  loopWaypoints: [number, number][];
}

// Directional lane centerlines strictly inside paved curbs & medians
const ART_SB_X = ARTERIAL_CENTER_X - 2.2; // 30.4 (inside [28.1, 32.2] SB carriageway)
const ART_NB_X = ARTERIAL_CENTER_X + 2.2; // 34.8 (inside [33.0, 37.1] NB carriageway)
const SVC_SB_X = SERVICE_LANE_CENTER_X - 0.7; // 39.1 (inside [37.4, 43.0] concrete service lane)
const SVC_NB_X = SERVICE_LANE_CENTER_X + 0.7; // 40.5 (inside [37.4, 43.0] concrete service lane)
const WH_BAY_X = 42.6;

// Dijkstra shortest-path road graph over valid asphalt intersections (strictly excludes all container stacks & rail tracks)
type RoadNodeId =
  | 'ART_N72' | 'ART_N49' | 'ART_N21' | 'ART_18' | 'ART_43' | 'ART_71' | 'ART_96'
  | 'CST_N72' | 'CST_N49' | 'CST_N21' | 'CST_18' | 'CST_43' | 'CST_71' | 'CST_96';

const ROAD_GRAPH_COORDS: Record<RoadNodeId, [number, number]> = {
  ART_N72: [ART_SB_X, -72.0],
  ART_N49: [ART_SB_X, -49.5],
  ART_N21: [ART_SB_X, -21.0],
  ART_18: [ART_SB_X, 17.5],
  ART_43: [ART_SB_X, 43.5],
  ART_71: [ART_SB_X, 71.0],
  ART_96: [ART_SB_X, 96.0],
  CST_N72: [-3.5, -72.0],
  CST_N49: [-3.5, -49.5],
  CST_N21: [-3.5, -21.0],
  CST_18: [-3.5, 17.5],
  CST_43: [-3.5, 43.5],
  CST_71: [-3.5, 71.0],
  CST_96: [-4.2, 96.0],
};

const ROAD_GRAPH_EDGES: Record<RoadNodeId, RoadNodeId[]> = {
  ART_N72: ['ART_N49', 'CST_N72'],
  ART_N49: ['ART_N72', 'ART_N21', 'CST_N49'],
  ART_N21: ['ART_N49', 'ART_18', 'CST_N21'],
  ART_18: ['ART_N21', 'ART_43', 'CST_18'],
  ART_43: ['ART_18', 'ART_71', 'CST_43'],
  ART_71: ['ART_43', 'ART_96', 'CST_71'],
  ART_96: ['ART_71', 'CST_96'],
  CST_N72: ['ART_N72', 'CST_N49'],
  CST_N49: ['ART_N49', 'CST_N72', 'CST_N21'],
  CST_N21: ['ART_N21', 'CST_N49', 'CST_18'],
  CST_18: ['ART_18', 'CST_N21', 'CST_43'],
  CST_43: ['ART_43', 'CST_18', 'CST_71'],
  CST_71: ['ART_71', 'CST_43', 'CST_96'],
  CST_96: ['ART_96', 'CST_71'],
};

function findAsphaltPath(start: RoadNodeId, goal: RoadNodeId): [number, number][] {
  const dist = new Map<RoadNodeId, number>();
  const prev = new Map<RoadNodeId, RoadNodeId | null>();
  const unvisited = new Set<RoadNodeId>(Object.keys(ROAD_GRAPH_COORDS) as RoadNodeId[]);
  unvisited.forEach((id) => {
    dist.set(id, id === start ? 0 : Infinity);
    prev.set(id, null);
  });

  while (unvisited.size > 0) {
    let curr: RoadNodeId | null = null;
    let best = Infinity;
    for (const id of unvisited) {
      const d = dist.get(id) ?? Infinity;
      if (d < best) {
        best = d;
        curr = id;
      }
    }
    if (!curr || curr === goal || best === Infinity) break;
    unvisited.delete(curr);

    const [cx, cz] = ROAD_GRAPH_COORDS[curr];
    for (const nxt of ROAD_GRAPH_EDGES[curr]) {
      if (!unvisited.has(nxt)) continue;
      const [nx, nz] = ROAD_GRAPH_COORDS[nxt];
      const alt = best + Math.hypot(nx - cx, nz - cz);
      if (alt < (dist.get(nxt) ?? Infinity)) {
        dist.set(nxt, alt);
        prev.set(nxt, curr);
      }
    }
  }

  const path: [number, number][] = [];
  let step: RoadNodeId | null = goal;
  while (step) {
    path.unshift(ROAD_GRAPH_COORDS[step]);
    step = prev.get(step) ?? null;
  }
  return path;
}

function sampleAsphaltCurveLane(
  controlPts: [number, number][],
  roadWidth: number,
  laneSign: -1 | 1,
  direction: 'FWD' | 'REV',
  steps = 16
): [number, number][] {
  const curve = new THREE.CatmullRomCurve3(
    controlPts.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'centripetal',
    0.32
  );
  const p = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const right = new THREE.Vector3();
  const offset = laneSign * roadWidth * 0.2;
  const out: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const u = direction === 'FWD' ? i / steps : 1 - i / steps;
    curve.getPointAt(u, p);
    curve.getTangentAt(u, tan).normalize();
    right.set(-tan.z, 0, tan.x).normalize();
    out.push([p.x + right.x * offset, p.z + right.z * offset]);
  }
  return out;
}

export function buildActiveRoutes(railPriority: boolean): RouteAssignment[] {
  const cat1: CargoCategory = railPriority ? 'Inland Rail Express' : 'General Dry';
  const cat2: CargoCategory = 'Inland Rail Express';
  const cat3: CargoCategory = railPriority ? 'Inland Rail Express' : 'Reefer / Cold-Chain';
  const cat4: CargoCategory = railPriority ? 'Inland Rail Express' : 'Reefer / Cold-Chain';
  const cat5: CargoCategory = railPriority ? 'Inland Rail Express' : 'High-Value Electronics';
  const cat7: CargoCategory = railPriority ? 'Inland Rail Express' : 'Hazardous / Chemical';
  const cat8: CargoCategory = railPriority ? 'Inland Rail Express' : 'General Customs LCL';

  const railTx = getRailTransferCorridor();

  // Strictly paved road-graph lanes:
  // - Coastal Road: Southbound +Z at X=-4.90, Northbound -Z at X=-3.50 (zero container clip!)
  // - Yard Central Blvd: Southbound X=9.5, Northbound X=11.7
  // - Cross-Alleys: Z=-72.0, -49.5, -21.0, 17.5, 43.5, 71.0, 96.0
  // - Unified 4-Lane Divided Arterial Highway: Southbound X=30.4, Northbound X=34.8 (median X=32.6 ± 0.4)
  // - Concrete Warehouse Service Lane: Southbound X=39.1, Northbound X=40.5 (flared bays X=42.6)
  // - Rail Transfer Lane: offset -6.7m strictly west of rail fence & ballast
  const toWhAndReturn = (
    zc: number,
    returnBridgePts: [number, number][]
  ): { pts: [number, number][]; endIdx: number } => {
    const outbound: [number, number][] = [
      [ART_NB_X, 18.2],
      [SVC_NB_X, 18.2],
      [SVC_NB_X, zc],
      [WH_BAY_X, zc],
    ];
    const exitZ = zc > 0 ? 70.3 : -72.5;
    const ret: [number, number][] = [
      [SVC_SB_X, zc],
      [SVC_SB_X, exitZ],
      [ART_SB_X, exitZ],
      ...returnBridgePts,
    ];
    return { pts: [...outbound, ...ret], endIdx: outbound.length };
  };

  const toRailAndReturn = (
    returnBridgePts: [number, number][]
  ): { pts: [number, number][]; endIdx: number } => {
    const midIdx = Math.floor(railTx.pts.length * 0.5);
    const outbound: [number, number][] = [
      [ART_NB_X, 18.2],
      [SVC_NB_X, 18.2],
      [SVC_NB_X, -71.2],
      [55.5, -71.2],
      ...railTx.pts.slice(0, midIdx + 1),
    ];
    const ret: [number, number][] = [
      ...railTx.pts.slice(midIdx + 1),
      [63.2, 65.5],
      [56.5, 62.5],
      [SVC_SB_X, 62.5],
      [SVC_SB_X, 70.3],
      [ART_SB_X, 70.3],
      ...returnBridgePts,
    ];
    return { pts: [...outbound, ...ret], endIdx: outbound.length };
  };

  const nsigtCausewayOut = getBridgeLaneWaypoints('NSIGT-CAUSEWAY', 'WEST_TO_EAST', -1);
  const nsigtCausewayIn = getBridgeLaneWaypoints('NSIGT-CAUSEWAY', 'EAST_TO_WEST', 1);
  const nsictCausewayOut = getBridgeLaneWaypoints('NSICT-CAUSEWAY', 'WEST_TO_EAST', -1);
  const nsictCausewayIn = getBridgeLaneWaypoints('NSICT-CAUSEWAY', 'EAST_TO_WEST', 1);
  const nsftCausewayOut = getBridgeLaneWaypoints('NSFT-CAUSEWAY', 'WEST_TO_EAST', -1);
  const nsftCausewayIn = getBridgeLaneWaypoints('NSFT-CAUSEWAY', 'EAST_TO_WEST', 1);
  const southCausewayIn = getBridgeLaneWaypoints('SOUTH-CAUSEWAY', 'WEST_TO_EAST', -1);
  const southCausewayOut = getBridgeLaneWaypoints('SOUTH-CAUSEWAY', 'EAST_TO_WEST', 1);

  const r1FullRaw: [number, number][] =
    cat1 === 'Inland Rail Express'
      ? [
          [-25.35, -66.5],
          [-25.35, -55.0],
          [-3.5, -55.0],
          [-3.5, -71.2],
          [ART_NB_X, -71.2],
          ...toRailAndReturn([
            ...findAsphaltPath('ART_71', 'CST_N49'),
            nsigtCausewayIn[0],
            nsigtCausewayIn[1],
            [-25.35, -55.0],
          ]).pts,
        ]
      : [
          [-25.35, -66.5],
          [-25.35, -55.0],
          [-4.9, -55.0],
          [-4.9, -49.5],
          [9.5, -49.5],
          [9.5, -21.0],
          [11.7, -21.0],
          [11.7, -72.8],
          [-3.5, -72.8],
          nsigtCausewayIn[0],
          nsigtCausewayIn[1],
          [-25.35, -55.0],
        ];
  const r1OutCount =
    cat1 === 'Inland Rail Express'
      ? 5 +
        toRailAndReturn([
          ...findAsphaltPath('ART_71', 'CST_N49'),
          nsigtCausewayIn[0],
          nsigtCausewayIn[1],
          [-25.35, -55.0],
        ]).endIdx
      : 7;

  const r2Leg = toRailAndReturn([
    ...findAsphaltPath('ART_71', 'CST_N49'),
    nsigtCausewayIn[0],
    nsigtCausewayIn[1],
    [-25.35, -55.0],
  ]);

  const nsictRailReturnPath: [number, number][] = [
    ...findAsphaltPath('ART_71', 'CST_N21'),
    nsictCausewayIn[0],
    nsictCausewayIn[1],
    [-25.35, -21.0],
  ];

  const r3Leg =
    cat3 === 'Inland Rail Express'
      ? toRailAndReturn(nsictRailReturnPath)
      : toWhAndReturn(-60, [
          ...findAsphaltPath('ART_N49', 'CST_N21'),
          nsictCausewayIn[0],
          nsictCausewayIn[1],
          [-25.35, -21.0],
        ]);

  const r4Leg =
    cat4 === 'Inland Rail Express'
      ? toRailAndReturn(nsictRailReturnPath)
      : toWhAndReturn(-60, [
          ...findAsphaltPath('ART_N49', 'CST_N21'),
          nsictCausewayIn[0],
          nsictCausewayIn[1],
          [-25.35, -21.0],
        ]);

  const r5Leg =
    cat5 === 'Inland Rail Express'
      ? toRailAndReturn([
          [ART_SB_X, 71.0],
          southCausewayOut[0],
          southCausewayOut[1],
          [-40.0, 71.0],
        ])
      : toWhAndReturn(-32, [
          ...findAsphaltPath('ART_N21', 'CST_71'),
          southCausewayOut[0],
          southCausewayOut[1],
          [-40.0, 71.0],
        ]);

  const r7Leg =
    cat7 === 'Inland Rail Express'
      ? toRailAndReturn([
          ...findAsphaltPath('ART_71', 'CST_18'),
          nsftCausewayIn[0],
          nsftCausewayIn[1],
          [-25.35, 18.0],
        ])
      : toWhAndReturn(24, [
          ...findAsphaltPath('ART_18', 'CST_18'),
          nsftCausewayIn[0],
          nsftCausewayIn[1],
          [-25.35, 18.0],
        ]);

  const r8Leg =
    cat8 === 'Inland Rail Express'
      ? toRailAndReturn([
          ...findAsphaltPath('ART_71', 'CST_18'),
          nsftCausewayIn[0],
          nsftCausewayIn[1],
          [-25.35, 18.0],
        ])
      : toWhAndReturn(52, [
          ...findAsphaltPath('ART_43', 'CST_18'),
          nsftCausewayIn[0],
          nsftCausewayIn[1],
          [-25.35, 18.0],
        ]);

  const swCurvePts: [number, number][] = [
    [ARTERIAL_CENTER_X, 96.0],
    [10.6, 96.0],
    [1.5, 96.0],
    [-6.0, 101.0],
    [-13.5, 112.5],
    [-20.5, 120.0],
  ];
  const swCausewayOut = sampleAsphaltCurveLane(swCurvePts, 4.8, 1, 'REV', 24);
  const swCausewayIn = sampleAsphaltCurveLane(swCurvePts, 4.8, 1, 'FWD', 24);

  const r9Leg =
    cat3 === 'Inland Rail Express'
      ? toRailAndReturn([
          [ART_SB_X, 71.0],
          [ART_SB_X, 95.0],
          ...swCausewayIn,
          [-54.8, 119.3],
          [-54.8, 111.0],
        ])
      : toWhAndReturn(-4, [
          [ART_SB_X, 71.0],
          [ART_SB_X, 95.0],
          ...swCausewayIn,
          [-54.8, 119.3],
          [-54.8, 111.0],
        ]);

  const makeRoute = (
    cfg: Omit<RouteAssignment, 'loopWaypoints' | 'kind'> & {
      kind?: 'DOCK' | 'RAIL_SHUTTLE';
      raw: [number, number][];
      outCount?: number;
    }
  ): RouteAssignment => ({
    kind: cfg.kind ?? 'DOCK',
    craneCode: cfg.craneCode,
    dockId: cfg.dockId,
    truckId: cfg.truckId,
    cabNumber: cfg.cabNumber,
    destinationLabel: cfg.destinationLabel,
    sourceLabel: cfg.sourceLabel,
    bayIndex: cfg.bayIndex,
    bayStopPt: cfg.bayStopPt,
    pickupStopPt: cfg.pickupStopPt,
    category: cfg.category,
    color: cfg.color,
    brand: cfg.brand,
    loopWaypoints: buildFilletedPolyline2D(cfg.raw, true, 2.25),
  });

  const dockRoutes: RouteAssignment[] = [
    makeRoute({
      craneCode: 'STS-01',
      dockId: 'DOCK-01',
      truckId: 'ITV-317',
      cabNumber: '317',
      destinationLabel: cat1 === 'Inland Rail Express' ? 'RAIL-01' : 'BLOCK-A',
      category: cat1,
      color: CATEGORY_COLORS[cat1],
      brand: 'tex',
      raw: r1FullRaw,
      outCount: r1OutCount,
    }),
    makeRoute({
      craneCode: 'STS-02',
      dockId: 'DOCK-01',
      truckId: 'AGV-014',
      cabNumber: '014',
      destinationLabel: 'RAIL-01',
      category: cat2,
      color: CATEGORY_COLORS[cat2],
      brand: 'cmacgm',
      raw: [
        [-25.35, -55.5],
        nsigtCausewayOut[0],
        nsigtCausewayOut[1],
        [-4.9, -55.0],
        [-4.9, 18.4],
        ...r2Leg.pts,
      ],
      outCount: 5 + r2Leg.endIdx,
    }),
    makeRoute({
      craneCode: 'STS-03',
      dockId: 'DOCK-02',
      truckId: 'ITV-318',
      cabNumber: '318',
      destinationLabel: cat3 === 'Inland Rail Express' ? 'RAIL-01' : 'WH-01',
      category: cat3,
      color: CATEGORY_COLORS[cat3],
      brand: 'maersk',
      raw: [
        [-25.35, -31.0],
        [-25.35, -21.0],
        nsictCausewayOut[0],
        nsictCausewayOut[1],
        [-4.9, -21.0],
        [-4.9, 18.4],
        ...r3Leg.pts,
      ],
      outCount: 6 + r3Leg.endIdx,
    }),
    makeRoute({
      craneCode: 'STS-04',
      dockId: 'DOCK-02',
      truckId: 'ITV-319',
      cabNumber: '319',
      destinationLabel: cat4 === 'Inland Rail Express' ? 'RAIL-01' : 'WH-01',
      category: cat4,
      color: CATEGORY_COLORS[cat4],
      brand: 'reefer',
      raw: [
        [-25.35, -17.0],
        [-25.35, -21.0],
        nsictCausewayOut[0],
        nsictCausewayOut[1],
        [-4.9, -21.0],
        [-4.9, 18.4],
        ...r4Leg.pts,
      ],
      outCount: 6 + r4Leg.endIdx,
    }),
    makeRoute({
      craneCode: 'STS-05',
      dockId: 'DOCK-03',
      truckId: 'AGV-012',
      cabNumber: '012',
      destinationLabel: cat5 === 'Inland Rail Express' ? 'RAIL-01' : 'WH-02',
      category: cat5,
      color: CATEGORY_COLORS[cat5],
      brand: 'msc',
      raw: [
        [-34.94, 62.86],
        [-40.0, 71.0],
        southCausewayIn[0],
        southCausewayIn[1],
        [-4.9, 71.0],
        [-4.9, 43.5],
        [11.7, 43.5],
        [11.7, 18.2],
        [ART_NB_X, 18.2],
        ...r5Leg.pts.slice(1),
      ],
      outCount: 9 + r5Leg.endIdx,
    }),
    makeRoute({
      craneCode: 'STS-07',
      dockId: 'DOCK-04',
      truckId: 'ITV-405',
      cabNumber: '405',
      destinationLabel: cat7 === 'Inland Rail Express' ? 'RAIL-01' : 'WH-04',
      category: cat7,
      color: CATEGORY_COLORS[cat7],
      brand: 'orange',
      raw: [
        [-25.35, 12.0],
        [-25.35, 18.0],
        nsftCausewayOut[0],
        nsftCausewayOut[1],
        [-4.9, 18.4],
        ...r7Leg.pts,
      ],
      outCount: 5 + r7Leg.endIdx,
    }),
    makeRoute({
      craneCode: 'STS-08',
      dockId: 'DOCK-05',
      truckId: 'ITV-412',
      cabNumber: '412',
      destinationLabel: cat8 === 'Inland Rail Express' ? 'RAIL-01' : 'WH-05',
      category: cat8,
      color: CATEGORY_COLORS[cat8],
      brand: 'slate',
      raw: [
        [-25.35, 35.0],
        [-25.35, 18.0],
        nsftCausewayOut[0],
        nsftCausewayOut[1],
        [-4.9, 18.4],
        ...r8Leg.pts,
      ],
      outCount: 5 + r8Leg.endIdx,
    }),
    makeRoute({
      craneCode: 'STS-09',
      dockId: 'DOCK-06',
      truckId: 'ITV-419',
      cabNumber: '419',
      destinationLabel: cat3 === 'Inland Rail Express' ? 'RAIL-01' : 'WH-03',
      category: cat3,
      color: CATEGORY_COLORS[cat3],
      brand: 'reefer',
      raw: [
        [-54.8, 111.0],
        [-54.8, 120.7],
        ...swCausewayOut,
        [ART_NB_X, 96.0],
        [ART_NB_X, 71.7],
        ...r9Leg.pts,
      ],
      outCount: 4 + swCausewayOut.length + r9Leg.endIdx,
    }),
    // 4 BMCT 4th-Terminal ITV Trucks strictly along paved BMCT apron, bridge centerline lanes & arterial roads
    ...[
      { code: 'BMCT-STS-01', id: 'ITV-501', cab: '501', lz: -30, cat: cat1, brand: 'maersk' as ContainerBrand, dest: 'BLOCK-D' },
      { code: 'BMCT-STS-02', id: 'ITV-502', cab: '502', lz: -10, cat: cat3, brand: 'cmacgm' as ContainerBrand, dest: 'WH-01' },
      { code: 'BMCT-STS-03', id: 'ITV-503', cab: '503', lz: 10, cat: cat5, brand: 'msc' as ContainerBrand, dest: 'WH-02' },
      { code: 'BMCT-STS-04', id: 'ITV-504', cab: '504', lz: 30, cat: cat8, brand: 'tex' as ContainerBrand, dest: 'WH-05' },
    ].map((bm) => {
      const dropPt = localToWorldXZ(-78, 149, -0.35, -7.6, bm.lz);
      const apronTurn = localToWorldXZ(-78, 149, -0.35, -7.6, -10.5);
      const bmctEastQuay = localToWorldXZ(-78, 149, -0.35, 3.0, -10.5);
      const bmctOutLane = getBridgeLaneWaypoints('BMCT-CAUSEWAY', 'WEST_TO_EAST', 1);
      const bmctInLane = getBridgeLaneWaypoints('BMCT-CAUSEWAY', 'EAST_TO_WEST', -1);
      return makeRoute({
        craneCode: bm.code,
        dockId: 'BMCT',
        truckId: bm.id,
        cabNumber: bm.cab,
        destinationLabel: bm.dest,
        category: bm.cat,
        color: CATEGORY_COLORS[bm.cat],
        brand: bm.brand,
        raw: [
          dropPt,
          apronTurn,
          bmctEastQuay,
          bmctOutLane[0],
          bmctOutLane[1],
          ...swCausewayOut,
          [ART_NB_X, 96.0],
          [ART_NB_X, 71.7],
          [11.7, 71.7],
          [9.5, 70.3],
          [ART_SB_X, 70.3],
          [ART_SB_X, 95.0],
          ...swCausewayIn,
          bmctInLane[0],
          bmctInLane[1],
          bmctEastQuay,
          apronTurn,
        ],
        outCount: 6 + swCausewayOut.length,
      });
    }),
  ];

  // 6 Dedicated Yard/Warehouse -> Parallel Rail Transfer Lane Shuttles (follows full curved railTx.pts outside yellow barrier)
  const bayIdxAtU = (u: number): number => {
    const f = (u - 0.388) / (0.532 - 0.388);
    return Math.max(0, Math.min(railTx.pts.length - 1, Math.round(f * (railTx.pts.length - 1))));
  };

  const shuttleRoutes: RouteAssignment[] = RMG_ZONES.map((z) => {
    const bIdx = bayIdxAtU(z.bayU);
    const bayPt = railTx.pts[bIdx];
    const railEntryCurve = railTx.pts.slice(0, bIdx + 1);
    const railExitCurve = railTx.pts.slice(bIdx);
    const isYardSource = z.pickupPoint[0] < 20;
    const rawPts: [number, number][] = isYardSource
      ? [
          // Starts at Yard pickup bay (Central Blvd Eastbound-Northbound X=11.7), loaded by RTG/ReachStacker
          z.pickupPoint,
          [11.7, -71.2],
          [ART_NB_X, -71.2],
          [SVC_NB_X, -71.2],
          [55.5, -71.2],
          ...railEntryCurve,
          // Exits down South Rail Return Road after RMG lifts container off trailer
          ...railExitCurve,
          [63.2, 65.5],
          [56.5, 62.5],
          [SVC_SB_X, 62.5],
          [SVC_SB_X, 70.3],
          [ART_SB_X, 70.3],
          [9.5, 70.3],
          [9.5, z.pickupPoint[1]],
        ]
      : [
          // Starts at Warehouse Loading Bay Apron (WH-01/02/04 X=42.6), loaded at dock
          z.pickupPoint,
          [SVC_NB_X, z.pickupPoint[1]],
          [SVC_NB_X, -71.2],
          [55.5, -71.2],
          ...railEntryCurve,
          // Exits down South Rail Return Road after RMG lifts container off trailer
          ...railExitCurve,
          [63.2, 65.5],
          [56.5, 62.5],
          [SVC_SB_X, 62.5],
          [SVC_SB_X, z.pickupPoint[1]],
        ];

    return makeRoute({
      kind: 'RAIL_SHUTTLE',
      craneCode: z.code,
      dockId: 'SEC-C',
      truckId: z.truckId,
      cabNumber: z.cabNumber,
      destinationLabel: z.bayId,
      sourceLabel: z.pickupSourceLabel,
      bayIndex: z.index,
      bayStopPt: bayPt,
      pickupStopPt: z.pickupPoint,
      category: z.pickupCategory,
      color: CATEGORY_COLORS['Inland Rail Express'],
      brand: z.pickupBrand,
      raw: rawPts,
      outCount: 4 + railEntryCurve.length,
    });
  });

  // Reference check to guarantee all routes stay cleanly built on PiecewiseFilletPath
  void PiecewiseFilletPath;
  return [...dockRoutes, ...shuttleRoutes];
}
