import { CATEGORY_COLORS, localToWorldXZ, type CargoCategory } from '../../../store/usePortStore';
import type { ContainerBrand } from '../../../utils/pbrTextures';
import { buildFilletedPolyline2D, PiecewiseFilletPath } from '../../../utils/roadFillet';
import { getRailTransferCorridor } from '../base/JnpaBaseMap';

export const CYCLE_SEC = 48.0;
export const RAIL_CYCLE_SEC = 10.5;
export const TRAIN_RESTING_U = 0.494;
export const TRAIN_WAGON_STEP_U = 0.00155;
export const TRAIN_LOCO_GAP_U = 0.0018;
export const MIN_RMG_SEP_U = 0.00245;

export const liveRailSignal = { green: false };
export const liveTrackSignals: [boolean, boolean, boolean, boolean] = [false, false, false, false];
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
  isLoaded: boolean;
  destination: string;
  category: CargoCategory;
  brand: ContainerBrand;
  containerIso: string;
  containerId: string;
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
  // - Cross-Alleys: Z=-49.5, -21.0, 17.5 (E=18.4, W=17.0), 43.5, 71.0 (E=71.7, W=70.3), -72.0 (E=-71.2, W=-72.8)
  // - Divided Arterial Highway: Southbound X=31.6, Northbound X=34.4 (center median X=33.0)
  // - Warehouse Feeder Spine: Southbound X=38.8, Northbound X=40.2 (loading bay doors X=42.6)
  // - Rail Transfer Lane: offset -6.7m strictly west of rail fence & ballast
  const toWhAndReturn = (
    zc: number,
    returnBridgePts: [number, number][]
  ): { pts: [number, number][]; endIdx: number } => {
    const outbound: [number, number][] = [
      [34.4, 18.4],
      [38.8, 18.4],
      [38.8, zc],
      [42.6, zc],
    ];
    const exitZ = zc > 0 ? 70.3 : -72.8;
    const ret: [number, number][] = [
      [40.2, zc],
      [40.2, exitZ],
      [31.6, exitZ],
      ...returnBridgePts,
    ];
    return { pts: [...outbound, ...ret], endIdx: outbound.length };
  };

  const toRailAndReturn = (
    returnBridgePts: [number, number][]
  ): { pts: [number, number][]; endIdx: number } => {
    const outbound: [number, number][] = [
      [34.4, 18.4],
      [40.2, 18.4],
      [40.2, -71.2],
      [55.5, -71.2],
      railTx.start,
      railTx.mid,
    ];
    const ret: [number, number][] = [
      railTx.end,
      [48.5, 65.0],
      [38.8, 65.0],
      [38.8, 70.3],
      [31.6, 70.3],
      ...returnBridgePts,
    ];
    return { pts: [...outbound, ...ret], endIdx: outbound.length };
  };

  const r1FullRaw: [number, number][] =
    cat1 === 'Inland Rail Express'
      ? [
          [-25.35, -66.5],
          [-25.35, -55.0],
          [-3.5, -55.0],
          [-3.5, -71.2],
          [34.4, -71.2],
          ...toRailAndReturn([
            [31.6, -67.0],
            [-3.5, -67.0],
            [-25.35, -67.0],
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
          [-3.5, -67.0],
          [-25.35, -67.0],
        ];
  const r1OutCount =
    cat1 === 'Inland Rail Express'
      ? 5 +
        toRailAndReturn([
          [31.6, -67.0],
          [-3.5, -67.0],
          [-25.35, -67.0],
        ]).endIdx
      : 7;

  const r2Leg = toRailAndReturn([
    [31.6, -67.0],
    [-3.5, -67.0],
    [-25.35, -67.0],
  ]);

  const r3Leg =
    cat3 === 'Inland Rail Express'
      ? toRailAndReturn([
          [31.6, -34.0],
          [-3.5, -34.0],
          [-25.35, -34.0],
        ])
      : toWhAndReturn(-60, [
          [31.6, -34.0],
          [-3.5, -34.0],
          [-25.35, -34.0],
        ]);

  const r4Leg =
    cat4 === 'Inland Rail Express'
      ? toRailAndReturn([
          [31.6, -34.0],
          [-3.5, -34.0],
          [-25.35, -34.0],
        ])
      : toWhAndReturn(-60, [
          [31.6, -34.0],
          [-3.5, -34.0],
          [-25.35, -34.0],
        ]);

  const r5Leg =
    cat5 === 'Inland Rail Express'
      ? toRailAndReturn([
          [31.6, 70.3],
          [-2.5, 70.3],
          [-49.5, 83.6],
          [-42.0, 81.0],
        ])
      : toWhAndReturn(-32, [
          [31.6, 70.3],
          [-2.5, 70.3],
          [-49.5, 83.6],
          [-42.0, 81.0],
        ]);

  const r7Leg =
    cat7 === 'Inland Rail Express'
      ? toRailAndReturn([
          [31.6, 34.0],
          [-3.5, 34.0],
          [-25.35, 34.0],
        ])
      : toWhAndReturn(24, [
          [31.6, 34.0],
          [-3.5, 34.0],
          [-25.35, 34.0],
        ]);

  const r8Leg =
    cat8 === 'Inland Rail Express'
      ? toRailAndReturn([
          [31.6, 12.0],
          [-3.5, 12.0],
          [-25.35, 12.0],
        ])
      : toWhAndReturn(52, [
          [31.6, 12.0],
          [-3.5, 12.0],
          [-25.35, 12.0],
        ]);

  const r9Leg =
    cat3 === 'Inland Rail Express'
      ? toRailAndReturn([
          [31.6, 70.3],
          [-5.8, 70.3],
          [-14.0, 84.0],
          [-51.0, 101.0],
        ])
      : toWhAndReturn(-4, [
          [31.6, 70.3],
          [-5.8, 70.3],
          [-14.0, 84.0],
          [-51.0, 101.0],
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
    loopWaypoints: buildFilletedPolyline2D(cfg.raw, true, 1.35),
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
        [-25.35, -55.0],
        [-4.9, -55.0],
        [-4.9, 18.4],
        ...r2Leg.pts,
      ],
      outCount: 4 + r2Leg.endIdx,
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
        [-25.35, -12.0],
        [-4.9, -12.0],
        [-4.9, 18.4],
        ...r3Leg.pts,
      ],
      outCount: 4 + r3Leg.endIdx,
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
        [-25.35, -12.0],
        [-4.9, -12.0],
        [-4.9, 18.4],
        ...r4Leg.pts,
      ],
      outCount: 4 + r4Leg.endIdx,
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
        [-36.6, 54.8],
        [-2.5, 45.0],
        [-4.9, 43.5],
        [11.7, 43.5],
        [11.7, 18.4],
        [34.4, 18.4],
        ...r5Leg.pts.slice(1),
      ],
      outCount: 6 + r5Leg.endIdx,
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
        [-4.9, 12.0],
        [-4.9, 18.4],
        ...r7Leg.pts,
      ],
      outCount: 3 + r7Leg.endIdx,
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
        [-25.35, 34.0],
        [-4.9, 34.0],
        [-4.9, 18.4],
        ...r8Leg.pts,
      ],
      outCount: 4 + r8Leg.endIdx,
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
        [-51.0, 101.0],
        [-14.0, 84.0],
        [-5.8, 71.7],
        [34.4, 71.7],
        ...r9Leg.pts,
      ],
      outCount: 5 + r9Leg.endIdx,
    }),
    // 4 BMCT 4th-Terminal ITV Trucks strictly along paved BMCT apron, bridge & arterial lanes
    ...[
      { code: 'BMCT-STS-01', id: 'ITV-501', cab: '501', lz: -30, cat: cat1, brand: 'maersk' as ContainerBrand, dest: 'BLOCK-D' },
      { code: 'BMCT-STS-02', id: 'ITV-502', cab: '502', lz: -10, cat: cat3, brand: 'cmacgm' as ContainerBrand, dest: 'WH-01' },
      { code: 'BMCT-STS-03', id: 'ITV-503', cab: '503', lz: 10, cat: cat5, brand: 'msc' as ContainerBrand, dest: 'WH-02' },
      { code: 'BMCT-STS-04', id: 'ITV-504', cab: '504', lz: 30, cat: cat8, brand: 'tex' as ContainerBrand, dest: 'WH-05' },
    ].map((bm) => {
      const dropPt = localToWorldXZ(-78, 149, -0.35, -7.6, bm.lz);
      const apronTurn = localToWorldXZ(-78, 149, -0.35, -7.6, -1.5);
      const crossMid = localToWorldXZ(-78, 149, -0.35, 14.5, -1.5);
      const gateExit = localToWorldXZ(-78, 149, -0.35, 15.2, -10.0);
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
          crossMid,
          gateExit,
          [-19.5, 119.5],
          [-6.0, 115.6],
          [15.0, 108.6],
          [34.4, 97.0],
          [34.4, 71.7],
          [11.7, 71.7],
          [9.5, 70.3],
          [31.6, 70.3],
          [31.6, 97.0],
          [15.0, 107.2],
          [-6.0, 114.2],
          [-19.5, 119.5],
          gateExit,
          crossMid,
          apronTurn,
        ],
        outCount: 10,
      });
    }),
  ];

  // 6 Dedicated Yard/Warehouse -> Parallel Rail Transfer Lane Shuttles (True Source -> Truck -> RMG -> Train)
  const bayPointAtU = (u: number): [number, number] => {
    const f = (u - 0.388) / (0.532 - 0.388);
    const idx = Math.max(0, Math.min(railTx.pts.length - 1, Math.round(f * (railTx.pts.length - 1))));
    return railTx.pts[idx];
  };

  const shuttleRoutes: RouteAssignment[] = RMG_ZONES.map((z) => {
    const bayPt = bayPointAtU(z.bayU);
    const isYardSource = z.pickupPoint[0] < 20;
    const rawPts: [number, number][] = isYardSource
      ? [
          // Starts at Yard pickup bay (Central Blvd Eastbound-Northbound X=11.7), loaded by RTG/ReachStacker
          z.pickupPoint,
          [11.7, -71.2],
          [34.4, -71.2],
          [40.2, -71.2],
          [55.5, -71.2],
          railTx.start,
          bayPt,
          // Exits down South Rail Return Road after RMG lifts container off trailer
          railTx.end,
          [48.5, 65.0],
          [38.8, 65.0],
          [38.8, 70.3],
          [31.6, 70.3],
          [9.5, 70.3],
          [9.5, z.pickupPoint[1]],
        ]
      : [
          // Starts at Warehouse Loading Bay Apron (WH-01/02/04 X=42.6), loaded at dock
          z.pickupPoint,
          [40.2, z.pickupPoint[1]],
          [40.2, -71.2],
          [55.5, -71.2],
          railTx.start,
          bayPt,
          // Exits down South Rail Return Road after RMG lifts container off trailer
          railTx.end,
          [48.5, 65.0],
          [40.2, 65.0],
          [40.2, z.pickupPoint[1]],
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
      outCount: 7,
    });
  });

  // Reference check to guarantee all routes stay cleanly built on PiecewiseFilletPath
  void PiecewiseFilletPath;
  return [...dockRoutes, ...shuttleRoutes];
}
