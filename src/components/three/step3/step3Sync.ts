import { CATEGORY_COLORS, localToWorldXZ, type CargoCategory } from '../../../store/usePortStore';
import type { ContainerBrand } from '../../../utils/pbrTextures';
import { getRailTransferCorridor } from '../base/JnpaBaseMap';

export const CYCLE_SEC = 48.0;
export const liveRailSignal = { green: false };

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
  // STS-03 (DOCK-02), STS-05 (DOCK-03) & alternating BMCT cranes run Export Upload Cycle
  const isUpload =
    craneCode === 'STS-03' ||
    craneCode === 'STS-05' ||
    craneCode === 'BMCT-STS-02' ||
    craneCode === 'BMCT-STS-04';

  const shipLx = isBmct ? -6.4 : isSmallBpcl ? -3.4 : sizeClass === 'BIG' ? -5.65 : -5.1;
  const laneLx = isBmct ? 4.725 : isSmallBpcl ? 2.0 : 3.42; // exact alignment onto pier lane
  const yClear = isBmct ? 5.45 : sizeClass === 'BIG' ? 5.25 : 4.05;
  const yShipPick = isBmct ? 3.55 : sizeClass === 'BIG' ? 3.55 : 2.95;
  // Container center on trailer = pierY + 0.51 chassis; spreader top-twistlock = +0.24
  const ySpreaderOnTruck = isBmct ? 1.43 : 1.37;

  let trolleyLx = shipLx;
  let spreaderY = yClear;
  let holdsContainer = false;
  let clampActive = false;
  let truckShouldWait = false;
  let truckHasContainer = false;

  if (!isUpload) {
    // IMPORT UNLOAD: Ship -> Crane -> Waiting EMPTY Truck -> Bridge -> Destination
    if (u < 0.18) {
      const k = COS_EASE(u / 0.18);
      trolleyLx = shipLx;
      spreaderY = LERP(yClear, yShipPick, k);
      holdsContainer = false;
      truckHasContainer = true; // carrying previous container outbound on mainland
    } else if (u < 0.26) {
      trolleyLx = shipLx;
      spreaderY = yShipPick;
      clampActive = true;
      holdsContainer = u >= 0.22;
      truckHasContainer = u < 0.24; // drops cargo cleanly at destination around u = 0.24!
    } else if (u < 0.44) {
      const k = COS_EASE((u - 0.26) / 0.18);
      trolleyLx = shipLx;
      spreaderY = LERP(yShipPick, yClear, k);
      holdsContainer = true;
      truckHasContainer = false; // returning empty across bridge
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
      // Handoff locked onto truck trailer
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
    // EXPORT LOAD: Loaded Truck Arrives -> Crane Lifts Container Off Trailer -> Loads Onto Ship
    if (u < 0.18) {
      const k = COS_EASE(u / 0.18);
      trolleyLx = shipLx;
      spreaderY = LERP(yClear, yShipPick, k);
      holdsContainer = true;
      truckHasContainer = false; // driving empty outbound to pick up export box
    } else if (u < 0.25) {
      trolleyLx = shipLx;
      spreaderY = yShipPick;
      holdsContainer = u < 0.21;
      clampActive = true;
      truckHasContainer = u >= 0.24; // picks up export container cleanly at u = 0.24!
    } else if (u < 0.40) {
      const k = COS_EASE((u - 0.25) / 0.15);
      trolleyLx = shipLx;
      spreaderY = LERP(yShipPick, yClear, k);
      holdsContainer = false;
      truckHasContainer = true; // returning loaded across bridge to crane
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
      // Spreader clamps and lifts box off trailer!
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
  craneCode: string;
  dockId: string;
  truckId: string;
  cabNumber: string;
  category: CargoCategory;
  color: string;
  brand: ContainerBrand;
  /** Closed forward loop: starts at crane drop point [0], delivers cleanly on paved roads */
  loopWaypoints: [number, number][];
  /** Filleted outbound waypoints strictly for the subtle telemetry spline */
  outboundSplinePts: [number, number][];
}

/** Inserts smooth multi-point quadratic Bezier corner arcs so trucks & splines turn gracefully on curved roads */
function filletRoadPoints(raw: [number, number][], radius = 3.0): [number, number][] {
  if (raw.length < 3) return raw;
  const out: [number, number][] = [raw[0]];
  for (let i = 1; i < raw.length - 1; i++) {
    const pPrev = raw[i - 1];
    const pCurr = raw[i];
    const pNext = raw[i + 1];
    const dx1 = pPrev[0] - pCurr[0];
    const dz1 = pPrev[1] - pCurr[1];
    const dx2 = pNext[0] - pCurr[0];
    const dz2 = pNext[1] - pCurr[1];
    const len1 = Math.hypot(dx1, dz1);
    const len2 = Math.hypot(dx2, dz2);
    if (len1 < 0.5 || len2 < 0.5) {
      out.push(pCurr);
      continue;
    }
    const r = Math.min(radius, len1 * 0.42, len2 * 0.42);
    const ux1 = dx1 / len1;
    const uz1 = dz1 / len1;
    const ux2 = dx2 / len2;
    const uz2 = dz2 / len2;
    // Skip arc on straight colinear segments
    if (ux1 * ux2 + uz1 * uz2 < -0.97) {
      out.push(pCurr);
      continue;
    }
    const ax = pCurr[0] + ux1 * r;
    const az = pCurr[1] + uz1 * r;
    const bx = pCurr[0] + ux2 * r;
    const bz = pCurr[1] + uz2 * r;
    for (let s = 0; s <= 4; s++) {
      const t = s / 4;
      const it = 1 - t;
      out.push([
        it * it * ax + 2 * it * t * pCurr[0] + t * t * bx,
        it * it * az + 2 * it * t * pCurr[1] + t * t * bz,
      ]);
    }
  }
  out.push(raw[raw.length - 1]);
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

  // Strict paved road-graph routing (Main Blvd southbound X=32.15, northbound X=33.85; WH feeder X=39.5; Quay X=-4.2)
  const toWhAndReturn = (
    zc: number,
    returnBridgePts: [number, number][]
  ): { pts: [number, number][]; endIdx: number } => {
    const dir = zc < 18 ? -1 : 1;
    const outbound: [number, number][] = [
      [33.85, 18],
      [39.5, 18],
      [39.5, zc - dir * 3],
      [42.2, zc], // Paved apron directly outside WH loading bay door (zero wall clipping)
    ];
    const ret: [number, number][] = [
      [39.5, zc + dir * 3],
      [39.5, zc > 0 ? 71 : -72],
      [32.15, zc > 0 ? 71 : -72],
      ...returnBridgePts,
    ];
    return { pts: [...outbound, ...ret], endIdx: outbound.length };
  };

  const toRailAndReturn = (
    returnBridgePts: [number, number][]
  ): { pts: [number, number][]; endIdx: number } => {
    const outbound: [number, number][] = [
      [33.85, 18],
      [39.5, 18],
      [39.5, -72],
      [56, -72],
      railTx.start,
      railTx.mid, // Directly beneath RMG-01/02 on concrete Rail Transfer Lane
    ];
    const ret: [number, number][] = [
      railTx.end,
      [48, 65],
      [39.5, 65],
      [39.5, 71],
      [32.15, 71],
      ...returnBridgePts,
    ];
    return { pts: [...outbound, ...ret], endIdx: outbound.length };
  };

  const r1FullRaw: [number, number][] =
    cat1 === 'Inland Rail Express'
      ? [
          [-25.35, -66.5],
          [-25.35, -55],
          [-4.2, -55],
          [-4.2, -72],
          [33.85, -72],
          ...toRailAndReturn([
            [32.15, -67],
            [-4.2, -67],
            [-25.35, -67],
          ]).pts,
        ]
      : [
          [-25.35, -66.5],
          [-25.35, -55],
          [-4.2, -55],
          [-4.2, -49.5], // Cross-Alley 1 into Open Yard
          [9.4, -49.5],  // Southbound lane on Central 2-Lane Boulevard
          [9.4, -21.0],  // Cross-Alley 2 Reach Stacker & RTG transfer bay
          [11.8, -21.0], // Northbound lane on Central 2-Lane Boulevard
          [11.8, -72.0], // Exit onto North Perimeter Connector
          [-4.2, -72.0],
          [-4.2, -67.0],
          [-25.35, -67.0],
        ];
  const r1OutCount =
    cat1 === 'Inland Rail Express'
      ? 5 +
        toRailAndReturn([
          [32.15, -67],
          [-4.2, -67],
          [-25.35, -67],
        ]).endIdx
      : 7;

  const r2Leg = toRailAndReturn([
    [32.15, -67],
    [-4.2, -67],
    [-25.35, -67],
  ]);

  const r3Leg =
    cat3 === 'Inland Rail Express'
      ? toRailAndReturn([
          [32.15, -34],
          [-4.2, -34],
          [-25.35, -34],
        ])
      : toWhAndReturn(-60, [
          [32.15, -34],
          [-4.2, -34],
          [-25.35, -34],
        ]);

  const r4Leg =
    cat4 === 'Inland Rail Express'
      ? toRailAndReturn([
          [32.15, -34],
          [-4.2, -34],
          [-25.35, -34],
        ])
      : toWhAndReturn(-60, [
          [32.15, -34],
          [-4.2, -34],
          [-25.35, -34],
        ]);

  const r5Leg =
    cat5 === 'Inland Rail Express'
      ? toRailAndReturn([
          [32.15, 71],
          [-4.2, 71],
          [-47.5, 83],
          [-39.0, 74],
        ])
      : toWhAndReturn(-32, [
          [32.15, 71],
          [-4.2, 71],
          [-47.5, 83],
          [-39.0, 74],
        ]);

  const r7Leg =
    cat7 === 'Inland Rail Express'
      ? toRailAndReturn([
          [32.15, 34],
          [-4.2, 34],
          [-25.35, 34],
        ])
      : toWhAndReturn(24, [
          [32.15, 34],
          [-4.2, 34],
          [-25.35, 34],
        ]);

  const r8Leg =
    cat8 === 'Inland Rail Express'
      ? toRailAndReturn([
          [32.15, 12],
          [-4.2, 12],
          [-25.35, 12],
        ])
      : toWhAndReturn(52, [
          [32.15, 12],
          [-4.2, 12],
          [-25.35, 12],
        ]);

  const r9Leg =
    cat3 === 'Inland Rail Express'
      ? toRailAndReturn([
          [32.15, 98],
          [-14.5, 84.5],
          [-49, 100],
        ])
      : toWhAndReturn(-4, [
          [32.15, 98],
          [-14.5, 84.5],
          [-49, 100],
        ]);

  const makeRoute = (
    cfg: Omit<RouteAssignment, 'loopWaypoints' | 'outboundSplinePts'> & {
      raw: [number, number][];
      outCount: number;
    }
  ): RouteAssignment => ({
    craneCode: cfg.craneCode,
    dockId: cfg.dockId,
    truckId: cfg.truckId,
    cabNumber: cfg.cabNumber,
    category: cfg.category,
    color: cfg.color,
    brand: cfg.brand,
    loopWaypoints: filletRoadPoints(cfg.raw),
    outboundSplinePts: filletRoadPoints(cfg.raw.slice(0, cfg.outCount)),
  });

  return [
    makeRoute({
      craneCode: 'STS-01',
      dockId: 'DOCK-01',
      truckId: 'ITV-317',
      cabNumber: '317',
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
      category: cat2,
      color: CATEGORY_COLORS[cat2],
      brand: 'cmacgm',
      raw: [
        [-25.35, -55.5],
        [-25.35, -55],
        [-4.2, -55],
        [-4.2, 18],
        ...r2Leg.pts,
      ],
      outCount: 4 + r2Leg.endIdx,
    }),
    makeRoute({
      craneCode: 'STS-03',
      dockId: 'DOCK-02',
      truckId: 'ITV-318',
      cabNumber: '318',
      category: cat3,
      color: CATEGORY_COLORS[cat3],
      brand: 'maersk',
      raw: [
        [-25.35, -31],
        [-25.35, -12],
        [-4.2, -12],
        [-4.2, 18],
        ...r3Leg.pts,
      ],
      outCount: 4 + r3Leg.endIdx,
    }),
    makeRoute({
      craneCode: 'STS-04',
      dockId: 'DOCK-02',
      truckId: 'ITV-319',
      cabNumber: '319',
      category: cat4,
      color: CATEGORY_COLORS[cat4],
      brand: 'reefer',
      raw: [
        [-25.35, -17],
        [-25.35, -12],
        [-4.2, -12],
        [-4.2, 18],
        ...r4Leg.pts,
      ],
      outCount: 4 + r4Leg.endIdx,
    }),
    makeRoute({
      craneCode: 'STS-05',
      dockId: 'DOCK-03',
      truckId: 'AGV-012',
      cabNumber: '012',
      category: cat5,
      color: CATEGORY_COLORS[cat5],
      brand: 'msc',
      raw: [
        [-34.94, 62.86],
        [-37, 55.6],
        [-4.2, 45],
        [-4.2, 43.5],  // South Cross-Alley into Yard
        [11.8, 43.5],  // Northbound Central Yard Boulevard
        [11.8, 17.5],  // Central Cross-Alley intersection
        [33.85, 17.5],
        ...r5Leg.pts.slice(1),
      ],
      outCount: 6 + r5Leg.endIdx,
    }),
    makeRoute({
      craneCode: 'STS-07',
      dockId: 'DOCK-04',
      truckId: 'ITV-405',
      cabNumber: '405',
      category: cat7,
      color: CATEGORY_COLORS[cat7],
      brand: 'orange',
      raw: [
        [-25.35, 12],
        [-4.2, 12],
        [-4.2, 18],
        ...r7Leg.pts,
      ],
      outCount: 3 + r7Leg.endIdx,
    }),
    makeRoute({
      craneCode: 'STS-08',
      dockId: 'DOCK-05',
      truckId: 'ITV-412',
      cabNumber: '412',
      category: cat8,
      color: CATEGORY_COLORS[cat8],
      brand: 'slate',
      raw: [
        [-25.35, 35],
        [-25.35, 34],
        [-4.2, 34],
        [-4.2, 18],
        ...r8Leg.pts,
      ],
      outCount: 4 + r8Leg.endIdx,
    }),
    makeRoute({
      craneCode: 'STS-09',
      dockId: 'DOCK-06',
      truckId: 'ITV-419',
      cabNumber: '419',
      category: cat3,
      color: CATEGORY_COLORS[cat3],
      brand: 'reefer',
      raw: [
        [-54.8, 111.0],
        [-49, 100],
        [-14.5, 84.5],
        [-5.8, 71],
        [32.15, 71],
        ...r9Leg.pts,
      ],
      outCount: 5 + r9Leg.endIdx,
    }),
    // 4 BMCT 4th-Terminal ITV Trucks servicing BMCT-STS-01..04 across the BMCT causeway bridge
    ...[
      { code: 'BMCT-STS-01', id: 'ITV-501', cab: '501', lz: -30, cat: cat1, brand: 'maersk' as ContainerBrand },
      { code: 'BMCT-STS-02', id: 'ITV-502', cab: '502', lz: -10, cat: cat3, brand: 'cma' as ContainerBrand },
      { code: 'BMCT-STS-03', id: 'ITV-503', cab: '503', lz: 10, cat: cat5, brand: 'msc' as ContainerBrand },
      { code: 'BMCT-STS-04', id: 'ITV-504', cab: '504', lz: 30, cat: cat8, brand: 'tex' as ContainerBrand },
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
        category: bm.cat,
        color: CATEGORY_COLORS[bm.cat],
        brand: bm.brand,
        raw: [
          dropPt,
          apronTurn,
          crossMid,
          gateExit,
          [-19.5, 119.5],
          [12.0, 110.0],
          [33.85, 98.0],
          [33.85, 65.0],
          [11.8, 65.0],
          [9.4, 71.0],
          [9.4, 98.0],
          [-19.5, 119.5],
          gateExit,
          crossMid,
          apronTurn,
        ],
        outCount: 9,
      });
    }),
  ];
}
