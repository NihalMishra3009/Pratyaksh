import {
  clearRoadEnvelopeSamples,
  registerRoadEnvelopeSample,
  ROAD_CURB_MARGIN,
  TRUCK_HALF_WIDTH,
} from './obstacleRegistry';
import {
  BMCT_ROAD_AXES,
  bmctToWorld,
} from './bmctLayout';
import {
  ARTERIAL_CENTER_X,
  ARTERIAL_WIDTH,
  CONCRETE_APRON_Y,
  getRailTransferCorridor,
  getRoadOrBridgeDeckY,
  ROAD_MARKING_Y,
  ROAD_SURFACE_Y,
  SERVICE_LANE_CENTER_X,
  SERVICE_LANE_X0,
  SERVICE_LANE_X1,
} from '../components/three/base/JnpaBaseMap';

export type RoadSurfaceKind =
  | 'ARTERIAL'
  | 'PERIMETER'
  | 'YARD_BLVD'
  | 'CROSS_ALLEY'
  | 'SERVICE_CONCRETE'
  | 'RAIL_TRANSFER'
  | 'BRIDGE'
  | 'BMCT_ROAD'
  | 'CITY_HIGHWAY'
  | 'EAST_ACCESS'
  | 'TANKER_LOOP';

export interface RoadNode {
  id: string;
  x: number;
  z: number;
  isJunction?: boolean;
  label?: string;
}

export interface RoadEdge {
  id: string;
  from: string;
  to: string;
  width: number;
  kind: RoadSurfaceKind;
  bidirectional: boolean;
  hasMedian?: boolean;
  hasCurbs?: boolean;
  curveRadius?: number;
  waypoints?: [number, number][];
}

export interface RoadJunction {
  id: string;
  nodeId: string;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  filletRadius: number;
}

export type BayRole =
  | 'STS_IMPORT'
  | 'STS_EXPORT'
  | 'YARD_BLOCK'
  | 'WAREHOUSE'
  | 'RAIL_BAY'
  | 'CITY_GATE';

export interface BayAnchor {
  id: string;
  role: BayRole;
  nodeId: string;
  approachNodeId: string;
  exitNodeId: string;
  x: number;
  z: number;
  yaw: number;
  laneOffset: number;
  entityId: string;
}

export interface RouteSegment {
  kind: 'STRAIGHT' | 'ARC';
  pts: [number, number][];
  length: number;
  cx?: number;
  cz?: number;
  radius?: number;
  startAngle?: number;
  turnAngle?: number;
  sign?: number;
}

export interface RoutePath {
  nodeIds: string[];
  pts: [number, number][];
  cumLens: number[];
  totalLength: number;
  segments: RouteSegment[];
  edgeIds: string[];
  edgeWidths: number[];
  ptEdgeIndices: number[];
  segmentEdgeIndices?: number[];
}

export interface RoutePose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  dirX: number;
  dirZ: number;
  rightX: number;
  rightZ: number;
  edgeId: string;
  edgeWidth: number;
}

export const GRAPH_ELEVATION = {
  ROAD_SURFACE_Y,
  ROAD_MARKING_Y,
  CONCRETE_APRON_Y,
} as const;

const ART_W = ARTERIAL_WIDTH; // 9.0
const SVC_W = SERVICE_LANE_X1 - SERVICE_LANE_X0; // 5.6
const WH_BAY_X = 42.6;

// Build rail transfer corridor points once from single-source curve (spanning u = 0.434..0.522 west of ballast)
function getRailBayNodes(): {
  entryPt: [number, number];
  exitPt: [number, number];
  n5Pt: [number, number];
  n4Pt: [number, number];
  n3Pt: [number, number];
  n2Pt: [number, number];
  n1Pt: [number, number];
  bayPts: [number, number][];
  allPts: [number, number][];
} {
  const railTx = getRailTransferCorridor();
  const pts = railTx.pts;
  const pickAtU = (u: number): [number, number] => {
    const f = (u - 0.4356) / (0.522 - 0.4356);
    const idx = Math.max(0, Math.min(pts.length - 1, Math.round(f * (pts.length - 1))));
    return pts[idx];
  };
  const bayUs = [0.4685, 0.4736, 0.4774, 0.4814, 0.4852, 0.4894];
  const bayPts: [number, number][] = bayUs.map(pickAtU);
  return {
    entryPt: pts[0],
    exitPt: pts[pts.length - 1],
    n5Pt: pts[0],
    n4Pt: pickAtU(0.4568),
    n3Pt: pickAtU(0.4785),
    n2Pt: pickAtU(0.4992),
    n1Pt: pts[pts.length - 1],
    bayPts,
    allPts: pts,
  };
}

export const RAIL_DATA = getRailBayNodes();

export interface RailConnectorSpec {
  id: 'RAIL_CONN_1' | 'RAIL_CONN_2' | 'RAIL_CONN_3' | 'RAIL_CONN_4' | 'RAIL_CONN_5';
  artNodeId: string;
  svcNodeId: string;
  railJoinNodeId: string;
  edgePrefix: string;
  width: number;
  curveRadius: number;
  rawPts: [number, number][];
  radii: number[];
}

export const RAIL_CONNECTOR_SPECS: RailConnectorSpec[] = [
  {
    id: 'RAIL_CONN_1',
    artNodeId: 'ART_71',
    svcNodeId: 'SVC_71',
    railJoinNodeId: 'RAIL_TX_N1',
    edgePrefix: 'E_RCONN_1',
    width: 3.6,
    curveRadius: 7.5,
    rawPts: [
      [ARTERIAL_CENTER_X, 71.0],
      [SERVICE_LANE_CENTER_X, 71.0],
      [59.5, 71.0],
      RAIL_DATA.n1Pt,
    ],
    radii: [7.5, 7.5, 7.5, 7.5],
  },
  {
    id: 'RAIL_CONN_2',
    artNodeId: 'ART_43',
    svcNodeId: 'SVC_43',
    railJoinNodeId: 'RAIL_TX_N2',
    edgePrefix: 'E_RCONN_2',
    width: 3.6,
    curveRadius: 5.5,
    rawPts: [
      [ARTERIAL_CENTER_X, 43.5],
      [SERVICE_LANE_CENTER_X, 43.5],
      [45.4, 39.2],
      [53.5, 38.2],
      RAIL_DATA.n2Pt,
    ],
    radii: [5.5, 5.5, 5.5, 5.5, 5.5],
  },
  {
    id: 'RAIL_CONN_3',
    artNodeId: 'ART_10',
    svcNodeId: 'SVC_10',
    railJoinNodeId: 'RAIL_TX_N3',
    edgePrefix: 'E_RCONN_3',
    width: 3.6,
    curveRadius: 5.5,
    rawPts: [
      [ARTERIAL_CENTER_X, 10.0],
      [SERVICE_LANE_CENTER_X, 10.0],
      [51.5, 10.0],
      RAIL_DATA.n3Pt,
    ],
    radii: [5.5, 5.5, 5.5, 5.5],
  },
  {
    id: 'RAIL_CONN_4',
    artNodeId: 'ART_N21',
    svcNodeId: 'SVC_N21',
    railJoinNodeId: 'RAIL_TX_N4',
    edgePrefix: 'E_RCONN_4',
    width: 3.6,
    curveRadius: 5.5,
    rawPts: [
      [ARTERIAL_CENTER_X, -21.0],
      [SERVICE_LANE_CENTER_X, -21.0],
      [45.4, -18.8],
      [53.2, -18.0],
      RAIL_DATA.n4Pt,
    ],
    radii: [5.5, 5.5, 5.5, 5.5, 5.5],
  },
  {
    id: 'RAIL_CONN_5',
    artNodeId: 'ART_N49',
    svcNodeId: 'SVC_N49',
    railJoinNodeId: 'RAIL_TX_N5',
    edgePrefix: 'E_RCONN_5',
    width: 3.6,
    curveRadius: 5.5,
    rawPts: [
      [ARTERIAL_CENTER_X, -49.5],
      [SERVICE_LANE_CENTER_X, -49.5],
      [45.6, -46.8],
      [54.5, -45.8],
      RAIL_DATA.n5Pt,
    ],
    radii: [5.5, 5.5, 5.5, 5.5, 5.5],
  },
];

const [gtiBay5X, gtiBay5Z] = [-40 + 3.0 * Math.cos(-0.35) + -7.5 * Math.sin(-0.35), 69 - 3.0 * Math.sin(-0.35) + -7.5 * Math.cos(-0.35)];
const [gtiBay6X, gtiBay6Z] = [-40 + 3.0 * Math.cos(-0.35) + 7.5 * Math.sin(-0.35), 69 - 3.0 * Math.sin(-0.35) + 7.5 * Math.cos(-0.35)];
const [gtiEntryX, gtiEntryZ] = [-40 + 3.0 * Math.cos(-0.35) + 2.0 * Math.sin(-0.35), 69 - 3.0 * Math.sin(-0.35) + 2.0 * Math.cos(-0.35)];
const gtiBay5: [number, number] = [gtiBay5X, gtiBay5Z];
const gtiBay6: [number, number] = [gtiBay6X, gtiBay6Z];
const gtiEntry: [number, number] = [gtiEntryX, gtiEntryZ];

const Q_LX = BMCT_ROAD_AXES.quaysideApronLx;
const SP_LX = BMCT_ROAD_AXES.centralSpineLx;
const PER_LX = BMCT_ROAD_AXES.eastPerimeterLx;
const N_LZ = BMCT_ROAD_AXES.northPerimeterLz;
const S_LZ = BMCT_ROAD_AXES.southPerimeterLz;

const bmctEntryPlaza = bmctToWorld(BMCT_ROAD_AXES.entryPlazaLx, BMCT_ROAD_AXES.entryPlazaLz);
const bmctPerimNE = bmctToWorld(PER_LX, N_LZ);
const bmctPerimEMid = bmctToWorld(PER_LX, 0);
const bmctPerimSE = bmctToWorld(PER_LX, S_LZ);
const bmctSpineN = bmctToWorld(SP_LX, N_LZ);
const bmctSpineM = bmctToWorld(SP_LX, 0);
const bmctSpineS = bmctToWorld(SP_LX, S_LZ);
const bmctQuayN = bmctToWorld(Q_LX, N_LZ);
const bmctQuayM = bmctToWorld(Q_LX, 0);
const bmctQuayS = bmctToWorld(Q_LX, S_LZ);
const bmctBay1 = bmctToWorld(Q_LX, -30);
const bmctBay2 = bmctToWorld(Q_LX, -10);
const bmctBay3 = bmctToWorld(Q_LX, 10);
const bmctBay4 = bmctToWorld(Q_LX, 30);
const bmctBlkW1Bay = bmctToWorld(-13.6, 0);
const bmctBlkW2Bay = bmctToWorld(-8.6, 0);
const bmctBlkE1Bay = bmctToWorld(3.2, 0);
const bmctBlkE2Bay = bmctToWorld(8.2, 0);

export const ROAD_NODES: Record<string, RoadNode> = {
  // Unified 4-Lane Divided Port Arterial Highway (X = 32.6)
  ART_N72: { id: 'ART_N72', x: ARTERIAL_CENTER_X, z: -72.0, isJunction: true },
  ART_N49: { id: 'ART_N49', x: ARTERIAL_CENTER_X, z: -49.5, isJunction: true },
  ART_N21: { id: 'ART_N21', x: ARTERIAL_CENTER_X, z: -21.0, isJunction: true },
  ART_10: { id: 'ART_10', x: ARTERIAL_CENTER_X, z: 10.0, isJunction: true },
  ART_18: { id: 'ART_18', x: ARTERIAL_CENTER_X, z: 17.5, isJunction: true },
  ART_43: { id: 'ART_43', x: ARTERIAL_CENTER_X, z: 43.5, isJunction: true },
  ART_71: { id: 'ART_71', x: ARTERIAL_CENTER_X, z: 71.0, isJunction: true },
  ART_96: { id: 'ART_96', x: ARTERIAL_CENTER_X, z: 96.0, isJunction: true },

  // Entry Toll Plaza & NH-4B Hinterland City Exit Highway + Foreground SH-54 Approach
  TOLL_PLAZA: { id: 'TOLL_PLAZA', x: 45.0, z: 114.0, isJunction: true },
  NH4B_MID: { id: 'NH4B_MID', x: 125.0, z: 178.0 },
  NH4B_TOWN: { id: 'NH4B_TOWN', x: 112.0, z: 167.6, isJunction: true },
  NH4B_FAR: { id: 'NH4B_FAR', x: 280.0, z: 265.0 },
  CITY_PORTAL: { id: 'CITY_PORTAL', x: 780.0, z: 540.0, label: 'Panvel / NH-4B City Portal' },
  SH54_MID: { id: 'SH54_MID', x: 40.0, z: 168.0 },
  SH54_TOWN_N: { id: 'SH54_TOWN_N', x: 38.7, z: 182.0, isJunction: true },
  SH54_TOWN_S: { id: 'SH54_TOWN_S', x: 36.5, z: 208.0, isJunction: true },
  SH54_GATE: { id: 'SH54_GATE', x: 32.0, z: 260.0 },
  TOWN_NW: { id: 'TOWN_NW', x: 56.0, z: 182.0 },
  TOWN_NE: { id: 'TOWN_NE', x: 96.0, z: 182.0 },
  TOWN_E_JNC: { id: 'TOWN_E_JNC', x: 112.0, z: 193.0, isJunction: true },
  TOWN_SE: { id: 'TOWN_SE', x: 108.0, z: 208.0 },
  TOWN_SW: { id: 'TOWN_SW', x: 56.0, z: 208.0 },

  // Concrete Warehouse Service Lane (X = 39.8) & Loading Bays (X = 42.6)
  SVC_N72: { id: 'SVC_N72', x: SERVICE_LANE_CENTER_X, z: -72.0, isJunction: true },
  SVC_WH01: { id: 'SVC_WH01', x: SERVICE_LANE_CENTER_X, z: -60.0 },
  SVC_N49: { id: 'SVC_N49', x: SERVICE_LANE_CENTER_X, z: -49.5, isJunction: true },
  SVC_WH02: { id: 'SVC_WH02', x: SERVICE_LANE_CENTER_X, z: -32.0 },
  SVC_N21: { id: 'SVC_N21', x: SERVICE_LANE_CENTER_X, z: -21.0, isJunction: true },
  SVC_WH03: { id: 'SVC_WH03', x: SERVICE_LANE_CENTER_X, z: -4.0 },
  SVC_10: { id: 'SVC_10', x: SERVICE_LANE_CENTER_X, z: 10.0, isJunction: true },
  SVC_18: { id: 'SVC_18', x: SERVICE_LANE_CENTER_X, z: 17.5, isJunction: true },
  SVC_WH04: { id: 'SVC_WH04', x: SERVICE_LANE_CENTER_X, z: 24.0 },
  SVC_43: { id: 'SVC_43', x: SERVICE_LANE_CENTER_X, z: 43.5, isJunction: true },
  SVC_WH05: { id: 'SVC_WH05', x: SERVICE_LANE_CENTER_X, z: 52.0 },
  SVC_WH05_S: { id: 'SVC_WH05_S', x: SERVICE_LANE_CENTER_X, z: 60.2, isJunction: true },
  WH05_SCANNER: { id: 'WH05_SCANNER', x: 44.8, z: 60.2 },
  SVC_62: { id: 'SVC_62', x: SERVICE_LANE_CENTER_X, z: 62.5, isJunction: true },
  SVC_66: { id: 'SVC_66', x: SERVICE_LANE_CENTER_X, z: 66.5, isJunction: true },
  SVC_71: { id: 'SVC_71', x: SERVICE_LANE_CENTER_X, z: 71.0, isJunction: true },
  SVC_96: { id: 'SVC_96', x: SERVICE_LANE_CENTER_X, z: 96.0, isJunction: true },

  WH_01_BAY: { id: 'WH_01_BAY', x: WH_BAY_X, z: -60.0 },
  WH_02_BAY: { id: 'WH_02_BAY', x: WH_BAY_X, z: -32.0 },
  WH_03_BAY: { id: 'WH_03_BAY', x: WH_BAY_X, z: -4.0 },
  WH_04_BAY: { id: 'WH_04_BAY', x: WH_BAY_X, z: 24.0 },
  WH_05_BAY: { id: 'WH_05_BAY', x: WH_BAY_X, z: 52.0 },

  // Open Yard Central Avenue (X = 10.6)
  YRD_N72: { id: 'YRD_N72', x: 10.6, z: -72.0, isJunction: true },
  YRD_N49: { id: 'YRD_N49', x: 10.6, z: -49.5, isJunction: true },
  YRD_N21: { id: 'YRD_N21', x: 10.6, z: -21.0, isJunction: true },
  YRD_18: { id: 'YRD_18', x: 10.6, z: 17.5, isJunction: true },
  YRD_43: { id: 'YRD_43', x: 10.6, z: 43.5, isJunction: true },
  YRD_71: { id: 'YRD_71', x: 10.6, z: 71.0, isJunction: true },
  YRD_96: { id: 'YRD_96', x: 10.6, z: 96.0, isJunction: true },

  // West Coastal Road (X = -4.2) & South-West Perimeter Curve
  CST_N72: { id: 'CST_N72', x: -4.2, z: -72.0, isJunction: true },
  CST_N55: { id: 'CST_N55', x: -4.2, z: -55.0, isJunction: true },
  CST_N49: { id: 'CST_N49', x: -4.2, z: -49.5, isJunction: true },
  CST_N21: { id: 'CST_N21', x: -4.2, z: -21.0, isJunction: true },
  CST_18: { id: 'CST_18', x: -4.2, z: 17.5, isJunction: true },
  CST_43: { id: 'CST_43', x: -4.2, z: 43.5, isJunction: true },
  CST_71: { id: 'CST_71', x: -4.2, z: 71.0, isJunction: true },
  CST_96: { id: 'CST_96', x: -4.2, z: 96.0, isJunction: true },

  // Offshore Piers & Berth Crane Bays
  PIER_NSIGT: { id: 'PIER_NSIGT', x: -25.35, z: -55.0 },
  BAY_STS_01: { id: 'BAY_STS_01', x: -25.35, z: -66.5 },
  BAY_STS_02: { id: 'BAY_STS_02', x: -25.35, z: -55.5 },

  PIER_NSICT: { id: 'PIER_NSICT', x: -25.35, z: -21.0 },
  BAY_STS_03: { id: 'BAY_STS_03', x: -25.35, z: -31.0 },
  BAY_STS_04: { id: 'BAY_STS_04', x: -25.35, z: -17.0 },

  PIER_NSFT: { id: 'PIER_NSFT', x: -25.35, z: 17.5 },
  BAY_STS_07: { id: 'BAY_STS_07', x: -25.35, z: 12.0 },
  BAY_STS_08: { id: 'BAY_STS_08', x: -25.35, z: 35.0 },

  PIER_GTI: { id: 'PIER_GTI', x: gtiEntry[0], z: gtiEntry[1] },
  BAY_STS_05: { id: 'BAY_STS_05', x: gtiBay5[0], z: gtiBay5[1] },
  BAY_STS_06: { id: 'BAY_STS_06', x: gtiBay6[0], z: gtiBay6[1] },

  BMCT_THROAT: { id: 'BMCT_THROAT', x: -20.5, z: 120.0, isJunction: true },
  BMCT_MAINLAND_SPLIT: { id: 'BMCT_MAINLAND_SPLIT', x: BMCT_ROAD_AXES.causewayMainlandSplit[0], z: BMCT_ROAD_AXES.causewayMainlandSplit[1], isJunction: true },
  BPCL_ENTRY: { id: 'BPCL_ENTRY', x: BMCT_ROAD_AXES.bpclApronX, z: 113.0, isJunction: true },
  BAY_STS_09: { id: 'BAY_STS_09', x: BMCT_ROAD_AXES.bpclApronX, z: BMCT_ROAD_AXES.bpclCraneZ },

  BMCT_ENTRY_PLAZA: { id: 'BMCT_ENTRY_PLAZA', x: bmctEntryPlaza[0], z: bmctEntryPlaza[1], isJunction: true },
  BMCT_PERIM_NE: { id: 'BMCT_PERIM_NE', x: bmctPerimNE[0], z: bmctPerimNE[1], isJunction: true },
  BMCT_PERIM_E_MID: { id: 'BMCT_PERIM_E_MID', x: bmctPerimEMid[0], z: bmctPerimEMid[1], isJunction: true },
  BMCT_PERIM_SE: { id: 'BMCT_PERIM_SE', x: bmctPerimSE[0], z: bmctPerimSE[1], isJunction: true },
  BMCT_SPINE_N: { id: 'BMCT_SPINE_N', x: bmctSpineN[0], z: bmctSpineN[1], isJunction: true },
  BMCT_SPINE_M: { id: 'BMCT_SPINE_M', x: bmctSpineM[0], z: bmctSpineM[1], isJunction: true },
  BMCT_SPINE_S: { id: 'BMCT_SPINE_S', x: bmctSpineS[0], z: bmctSpineS[1], isJunction: true },
  BMCT_QUAY_N: { id: 'BMCT_QUAY_N', x: bmctQuayN[0], z: bmctQuayN[1], isJunction: true },
  BAY_BMCT_01: { id: 'BAY_BMCT_01', x: bmctBay1[0], z: bmctBay1[1] },
  BAY_BMCT_02: { id: 'BAY_BMCT_02', x: bmctBay2[0], z: bmctBay2[1] },
  BMCT_QUAY_M: { id: 'BMCT_QUAY_M', x: bmctQuayM[0], z: bmctQuayM[1], isJunction: true },
  BAY_BMCT_03: { id: 'BAY_BMCT_03', x: bmctBay3[0], z: bmctBay3[1] },
  BAY_BMCT_04: { id: 'BAY_BMCT_04', x: bmctBay4[0], z: bmctBay4[1] },
  BMCT_QUAY_S: { id: 'BMCT_QUAY_S', x: bmctQuayS[0], z: bmctQuayS[1], isJunction: true },

  BMCT_BLK_W1_BAY: { id: 'BMCT_BLK_W1_BAY', x: bmctBlkW1Bay[0], z: bmctBlkW1Bay[1] },
  BMCT_BLK_W2_BAY: { id: 'BMCT_BLK_W2_BAY', x: bmctBlkW2Bay[0], z: bmctBlkW2Bay[1] },
  BMCT_BLK_E1_BAY: { id: 'BMCT_BLK_E1_BAY', x: bmctBlkE1Bay[0], z: bmctBlkE1Bay[1] },
  BMCT_BLK_E2_BAY: { id: 'BMCT_BLK_E2_BAY', x: bmctBlkE2Bay[0], z: bmctBlkE2Bay[1] },

  // 5 Curved Warehouse-to-Rail Connector Nodes & Parallel Rail Transfer Lane (ZERO flat rail crossings!)
  RAIL_C1_A: { id: 'RAIL_C1_A', x: 59.5, z: 71.0 },
  RAIL_C2_A: { id: 'RAIL_C2_A', x: 45.4, z: 39.2 },
  RAIL_C2_B: { id: 'RAIL_C2_B', x: 53.5, z: 38.2 },
  RAIL_C3_A: { id: 'RAIL_C3_A', x: 51.5, z: 10.0 },
  RAIL_C4_A: { id: 'RAIL_C4_A', x: 45.4, z: -18.8 },
  RAIL_C4_B: { id: 'RAIL_C4_B', x: 53.2, z: -18.0 },
  RAIL_C5_A: { id: 'RAIL_C5_A', x: 45.6, z: -46.8 },
  RAIL_C5_B: { id: 'RAIL_C5_B', x: 54.5, z: -45.8 },

  RAIL_TX_N5: { id: 'RAIL_TX_N5', x: RAIL_DATA.n5Pt[0], z: RAIL_DATA.n5Pt[1], isJunction: true },
  RAIL_TX_N4: { id: 'RAIL_TX_N4', x: RAIL_DATA.n4Pt[0], z: RAIL_DATA.n4Pt[1], isJunction: true },
  RAIL_BAY_01: { id: 'RAIL_BAY_01', x: RAIL_DATA.bayPts[0][0], z: RAIL_DATA.bayPts[0][1] },
  RAIL_BAY_02: { id: 'RAIL_BAY_02', x: RAIL_DATA.bayPts[1][0], z: RAIL_DATA.bayPts[1][1] },
  RAIL_BAY_03: { id: 'RAIL_BAY_03', x: RAIL_DATA.bayPts[2][0], z: RAIL_DATA.bayPts[2][1] },
  RAIL_TX_N3: { id: 'RAIL_TX_N3', x: RAIL_DATA.n3Pt[0], z: RAIL_DATA.n3Pt[1], isJunction: true },
  RAIL_BAY_04: { id: 'RAIL_BAY_04', x: RAIL_DATA.bayPts[3][0], z: RAIL_DATA.bayPts[3][1] },
  RAIL_BAY_05: { id: 'RAIL_BAY_05', x: RAIL_DATA.bayPts[4][0], z: RAIL_DATA.bayPts[4][1] },
  RAIL_BAY_06: { id: 'RAIL_BAY_06', x: RAIL_DATA.bayPts[5][0], z: RAIL_DATA.bayPts[5][1] },
  RAIL_TX_N2: { id: 'RAIL_TX_N2', x: RAIL_DATA.n2Pt[0], z: RAIL_DATA.n2Pt[1], isJunction: true },
  RAIL_TX_N1: { id: 'RAIL_TX_N1', x: RAIL_DATA.n1Pt[0], z: RAIL_DATA.n1Pt[1], isJunction: true },

  // Zone 3 Tank Farm Perimeter Highway, ROB East & One-Way Drive-Through Tanker Gantry Loop
  ROB_WEST: { id: 'ROB_WEST', x: 43.0, z: 66.5, isJunction: true },
  ROB_EAST: { id: 'ROB_EAST', x: 91.5, z: 66.5, isJunction: true },
  ROB_CORNER: { id: 'ROB_CORNER', x: 99.2, z: 66.5 },
  EAST_CORR_MID: { id: 'EAST_CORR_MID', x: 95.5, z: 34.0, isJunction: true },
  HILL_ENTRANCE: { id: 'HILL_ENTRANCE', x: 100.8, z: 38.2 },
  HILL_VTS_PAD: { id: 'HILL_VTS_PAD', x: 135.6, z: 54.0, label: 'JNPA VTS Hilltop Radar Station' },
  EAST_CORR_S: { id: 'EAST_CORR_S', x: 93.5, z: 6.0 },
  EAST_ELBOW: { id: 'EAST_ELBOW', x: 93.5, z: -13.5, isJunction: true },
  TANK_GATE_IN: { id: 'TANK_GATE_IN', x: 110.0, z: -13.5, isJunction: true },
  TANK_WEIGH_IN: { id: 'TANK_WEIGH_IN', x: 110.0, z: -19.5 },
  TANK_CORNER_W: { id: 'TANK_CORNER_W', x: 110.0, z: -24.5 },
  TANK_BAY_01: { id: 'TANK_BAY_01', x: 117.5, z: -24.5 },
  TANK_BAY_02: { id: 'TANK_BAY_02', x: 124.5, z: -24.5 },
  TANK_BAY_03: { id: 'TANK_BAY_03', x: 131.5, z: -24.5 },
  TANK_CORNER_E: { id: 'TANK_CORNER_E', x: 139.0, z: -24.5 },
  TANK_WEIGH_OUT: { id: 'TANK_WEIGH_OUT', x: 139.0, z: -19.5 },
  TANK_GATE_OUT: { id: 'TANK_GATE_OUT', x: 139.0, z: -13.5, isJunction: true },
  SEZ_GATE_05: { id: 'SEZ_GATE_05', x: 158.0, z: -15.0, isJunction: true },
  SEZ_W: { id: 'SEZ_W', x: 164.0, z: -15.0, isJunction: true },
  SEZ_SPINE_S: { id: 'SEZ_SPINE_S', x: 187.5, z: -15.0, isJunction: true },
  SEZ_E: { id: 'SEZ_E', x: 212.0, z: -15.0 },
  SEZ_NE: { id: 'SEZ_NE', x: 212.0, z: -62.0 },
  SEZ_SPINE_N: { id: 'SEZ_SPINE_N', x: 187.5, z: -62.0, isJunction: true },
  SEZ_NW: { id: 'SEZ_NW', x: 164.0, z: -62.0 },
  SEZ_CFS_02: { id: 'SEZ_CFS_02', x: 187.5, z: -34.5, isJunction: true },
  SEZ_YARD_M: { id: 'SEZ_YARD_M', x: 187.5, z: -39.0, isJunction: true },
  SEZ_CFS_01: { id: 'SEZ_CFS_01', x: 187.5, z: -49.5, isJunction: true },
};

export const ROAD_EDGES: RoadEdge[] = [
  // 1. Unified 4-Lane Divided Arterial Spine
  { id: 'E_ART_1', from: 'ART_N72', to: 'ART_N49', width: ART_W, kind: 'ARTERIAL', bidirectional: true, hasMedian: true, hasCurbs: true, curveRadius: 14.0 },
  { id: 'E_ART_2', from: 'ART_N49', to: 'ART_N21', width: ART_W, kind: 'ARTERIAL', bidirectional: true, hasMedian: true, hasCurbs: true, curveRadius: 14.0 },
  { id: 'E_ART_3A', from: 'ART_N21', to: 'ART_10', width: ART_W, kind: 'ARTERIAL', bidirectional: true, hasMedian: true, hasCurbs: true, curveRadius: 14.0 },
  { id: 'E_ART_3B', from: 'ART_10', to: 'ART_18', width: ART_W, kind: 'ARTERIAL', bidirectional: true, hasMedian: true, hasCurbs: true, curveRadius: 14.0 },
  { id: 'E_ART_4', from: 'ART_18', to: 'ART_43', width: ART_W, kind: 'ARTERIAL', bidirectional: true, hasMedian: true, hasCurbs: true, curveRadius: 14.0 },
  { id: 'E_ART_5', from: 'ART_43', to: 'ART_71', width: ART_W, kind: 'ARTERIAL', bidirectional: true, hasMedian: true, hasCurbs: true, curveRadius: 14.0 },
  { id: 'E_ART_6', from: 'ART_71', to: 'ART_96', width: ART_W, kind: 'ARTERIAL', bidirectional: true, hasMedian: true, hasCurbs: true, curveRadius: 14.0 },

  // 2. Entry Toll Plaza & NH-4B Hinterland City Highway + Foreground SH-54 Entrance Road + Township Streets
  { id: 'E_TOLL_1', from: 'ART_96', to: 'TOLL_PLAZA', width: 7.6, kind: 'CITY_HIGHWAY', bidirectional: true, hasMedian: true, hasCurbs: true, curveRadius: 22.0 },
  { id: 'E_NH4B_1A', from: 'TOLL_PLAZA', to: 'NH4B_TOWN', width: 7.6, kind: 'CITY_HIGHWAY', bidirectional: true, hasMedian: true, hasCurbs: true, curveRadius: 22.0 },
  { id: 'E_NH4B_1B', from: 'NH4B_TOWN', to: 'NH4B_MID', width: 7.6, kind: 'CITY_HIGHWAY', bidirectional: true, hasMedian: true, hasCurbs: true, curveRadius: 22.0 },
  { id: 'E_NH4B_2', from: 'NH4B_MID', to: 'NH4B_FAR', width: 7.6, kind: 'CITY_HIGHWAY', bidirectional: true, hasMedian: true, hasCurbs: true, curveRadius: 22.0 },
  { id: 'E_NH4B_3', from: 'NH4B_FAR', to: 'CITY_PORTAL', width: 7.6, kind: 'CITY_HIGHWAY', bidirectional: true, hasMedian: false, hasCurbs: false, curveRadius: 22.0 },
  { id: 'E_SH54_1', from: 'TOLL_PLAZA', to: 'SH54_MID', width: 4.8, kind: 'CITY_HIGHWAY', bidirectional: true, hasMedian: false, hasCurbs: true, curveRadius: 18.0 },
  { id: 'E_SH54_2A', from: 'SH54_MID', to: 'SH54_TOWN_N', width: 4.8, kind: 'CITY_HIGHWAY', bidirectional: true, hasMedian: false, hasCurbs: true, curveRadius: 18.0 },
  { id: 'E_SH54_2B', from: 'SH54_TOWN_N', to: 'SH54_TOWN_S', width: 4.8, kind: 'CITY_HIGHWAY', bidirectional: true, hasMedian: false, hasCurbs: true, curveRadius: 18.0 },
  { id: 'E_SH54_2C', from: 'SH54_TOWN_S', to: 'SH54_GATE', width: 4.8, kind: 'CITY_HIGHWAY', bidirectional: true, hasMedian: false, hasCurbs: true, curveRadius: 22.0 },
  // Township side-street loop (clear of NH-4B)
  { id: 'E_TOWN_N1', from: 'SH54_TOWN_N', to: 'TOWN_NW', width: 3.4, kind: 'PERIMETER', bidirectional: true, curveRadius: 6.5 },
  { id: 'E_TOWN_N2', from: 'TOWN_NW', to: 'TOWN_NE', width: 3.4, kind: 'PERIMETER', bidirectional: true, curveRadius: 6.5 },
  { id: 'E_TOWN_NE_E', from: 'TOWN_NE', to: 'TOWN_E_JNC', width: 3.4, kind: 'PERIMETER', bidirectional: true, curveRadius: 6.5 },
  { id: 'E_TOWN_E_NH', from: 'TOWN_E_JNC', to: 'NH4B_TOWN', width: 3.4, kind: 'PERIMETER', bidirectional: true, curveRadius: 7.5 },
  { id: 'E_TOWN_E_SE', from: 'TOWN_E_JNC', to: 'TOWN_SE', width: 3.4, kind: 'PERIMETER', bidirectional: true, curveRadius: 6.5 },
  { id: 'E_TOWN_S2', from: 'TOWN_SE', to: 'TOWN_SW', width: 3.4, kind: 'PERIMETER', bidirectional: true, curveRadius: 6.5 },
  { id: 'E_TOWN_S1', from: 'TOWN_SW', to: 'SH54_TOWN_S', width: 3.4, kind: 'PERIMETER', bidirectional: true, curveRadius: 6.5 },

  // 3. Warehouse Concrete Service Deceleration/Acceleration Lane & Merge Connectors
  { id: 'E_SVC_1', from: 'SVC_N72', to: 'SVC_WH01', width: SVC_W, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_SVC_2', from: 'SVC_WH01', to: 'SVC_N49', width: SVC_W, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_SVC_3', from: 'SVC_N49', to: 'SVC_WH02', width: SVC_W, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_SVC_4', from: 'SVC_WH02', to: 'SVC_N21', width: SVC_W, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_SVC_5', from: 'SVC_N21', to: 'SVC_WH03', width: SVC_W, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_SVC_6A', from: 'SVC_WH03', to: 'SVC_10', width: SVC_W, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_SVC_6B', from: 'SVC_10', to: 'SVC_18', width: SVC_W, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_SVC_7', from: 'SVC_18', to: 'SVC_WH04', width: SVC_W, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_SVC_8', from: 'SVC_WH04', to: 'SVC_43', width: SVC_W, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_SVC_9', from: 'SVC_43', to: 'SVC_WH05', width: SVC_W, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_SVC_10', from: 'SVC_WH05', to: 'SVC_WH05_S', width: SVC_W, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_SVC_10B', from: 'SVC_WH05_S', to: 'SVC_62', width: SVC_W, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_SVC_11A', from: 'SVC_62', to: 'SVC_66', width: SVC_W, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_SVC_11B', from: 'SVC_66', to: 'SVC_71', width: SVC_W, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_SVC_12', from: 'SVC_71', to: 'SVC_96', width: SVC_W, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },

  // ROB Overpass (Z=66.5) -> Smooth Wide-Radius Corner Curve -> Zone 3 Tank Farm Perimeter Highway
  { id: 'E_ROB_CONN', from: 'SVC_66', to: 'ROB_WEST', width: 3.8, kind: 'BRIDGE', bidirectional: true, curveRadius: 4.5 },
  { id: 'E_ROB_SPAN', from: 'ROB_WEST', to: 'ROB_EAST', width: 3.8, kind: 'BRIDGE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_ROB_CURVE_A', from: 'ROB_EAST', to: 'ROB_CORNER', width: 5.6, kind: 'EAST_ACCESS', bidirectional: true, hasCurbs: true, curveRadius: 9.5 },
  { id: 'E_EAST_1', from: 'ROB_CORNER', to: 'EAST_CORR_MID', width: 5.6, kind: 'EAST_ACCESS', bidirectional: true, hasCurbs: true, curveRadius: 9.5 },
  { id: 'E_EAST_2', from: 'EAST_CORR_MID', to: 'EAST_CORR_S', width: 5.6, kind: 'EAST_ACCESS', bidirectional: true, hasCurbs: true, curveRadius: 7.5 },
  { id: 'E_EAST_3', from: 'EAST_CORR_S', to: 'EAST_ELBOW', width: 5.6, kind: 'EAST_ACCESS', bidirectional: true, hasCurbs: true, curveRadius: 6.5 },
  { id: 'E_EAST_4', from: 'EAST_ELBOW', to: 'TANK_GATE_IN', width: 5.6, kind: 'EAST_ACCESS', bidirectional: true, hasCurbs: true, curveRadius: 6.5 },
  { id: 'E_EAST_5', from: 'TANK_GATE_IN', to: 'TANK_GATE_OUT', width: 5.6, kind: 'EAST_ACCESS', bidirectional: true, hasCurbs: true, curveRadius: 6.5 },
  { id: 'E_EAST_6', from: 'TANK_GATE_OUT', to: 'SEZ_GATE_05', width: 5.6, kind: 'EAST_ACCESS', bidirectional: true, hasCurbs: true, curveRadius: 6.5 },
  { id: 'E_SEZ_GATE', from: 'SEZ_GATE_05', to: 'SEZ_W', width: 5.6, kind: 'EAST_ACCESS', bidirectional: true, hasCurbs: true, curveRadius: 6.5 },
  { id: 'E_SEZ_1A', from: 'SEZ_W', to: 'SEZ_SPINE_S', width: 4.6, kind: 'EAST_ACCESS', bidirectional: true, hasCurbs: true, curveRadius: 7.0 },
  { id: 'E_SEZ_1B', from: 'SEZ_SPINE_S', to: 'SEZ_E', width: 4.6, kind: 'EAST_ACCESS', bidirectional: true, hasCurbs: true, curveRadius: 7.0 },
  { id: 'E_SEZ_2', from: 'SEZ_E', to: 'SEZ_NE', width: 4.6, kind: 'EAST_ACCESS', bidirectional: true, hasCurbs: true, curveRadius: 7.0 },
  { id: 'E_SEZ_3A', from: 'SEZ_NE', to: 'SEZ_SPINE_N', width: 4.6, kind: 'EAST_ACCESS', bidirectional: true, hasCurbs: true, curveRadius: 7.0 },
  { id: 'E_SEZ_3B', from: 'SEZ_SPINE_N', to: 'SEZ_NW', width: 4.6, kind: 'EAST_ACCESS', bidirectional: true, hasCurbs: true, curveRadius: 7.0 },
  { id: 'E_SEZ_4', from: 'SEZ_NW', to: 'SEZ_W', width: 4.6, kind: 'EAST_ACCESS', bidirectional: true, hasCurbs: true, curveRadius: 7.0 },

  // Zone 5 SEZ Central Transfer Spine (serving CFS-01/02 & SEZ-E1..E4 Export Stack Wing)
  { id: 'E_SEZ_SP1', from: 'SEZ_SPINE_S', to: 'SEZ_CFS_02', width: 3.8, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_SEZ_SP2', from: 'SEZ_CFS_02', to: 'SEZ_YARD_M', width: 3.8, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_SEZ_SP3', from: 'SEZ_YARD_M', to: 'SEZ_CFS_01', width: 3.8, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_SEZ_SP4', from: 'SEZ_CFS_01', to: 'SEZ_SPINE_N', width: 3.8, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },

  // Zone 2 Hilltop VTS Service Inspection Track (4m contour path)
  {
    id: 'E_HILL_VTS',
    from: 'EAST_CORR_MID',
    to: 'HILL_VTS_PAD',
    width: 2.05,
    kind: 'PERIMETER',
    bidirectional: true,
    curveRadius: 6.5,
    waypoints: [
      [95.5, 34.0],
      [99.0, 38.0],
      [108.0, 48.0],
      [118.0, 62.0],
      [131.0, 63.0],
      [142.0, 54.0],
    ],
  },

  // Strictly One-Way Tanker Loop (Zero hazardous reversing inside Zone 3)
  { id: 'E_TANK_IN_1', from: 'TANK_GATE_IN', to: 'TANK_WEIGH_IN', width: 4.2, kind: 'TANKER_LOOP', bidirectional: false, curveRadius: 4.5 },
  { id: 'E_TANK_IN_2', from: 'TANK_WEIGH_IN', to: 'TANK_CORNER_W', width: 4.2, kind: 'TANKER_LOOP', bidirectional: false, curveRadius: 4.5 },
  { id: 'E_TANK_B1', from: 'TANK_CORNER_W', to: 'TANK_BAY_01', width: 4.2, kind: 'TANKER_LOOP', bidirectional: false, curveRadius: 4.5 },
  { id: 'E_TANK_B2', from: 'TANK_BAY_01', to: 'TANK_BAY_02', width: 4.2, kind: 'TANKER_LOOP', bidirectional: false, curveRadius: 4.5 },
  { id: 'E_TANK_B3', from: 'TANK_BAY_02', to: 'TANK_BAY_03', width: 4.2, kind: 'TANKER_LOOP', bidirectional: false, curveRadius: 4.5 },
  { id: 'E_TANK_OUT_1', from: 'TANK_BAY_03', to: 'TANK_CORNER_E', width: 4.2, kind: 'TANKER_LOOP', bidirectional: false, curveRadius: 4.5 },
  { id: 'E_TANK_OUT_2', from: 'TANK_CORNER_E', to: 'TANK_WEIGH_OUT', width: 4.2, kind: 'TANKER_LOOP', bidirectional: false, curveRadius: 4.5 },
  { id: 'E_TANK_OUT_3', from: 'TANK_WEIGH_OUT', to: 'TANK_GATE_OUT', width: 4.2, kind: 'TANKER_LOOP', bidirectional: false, curveRadius: 4.5 },

  { id: 'E_MRG_N72', from: 'ART_N72', to: 'SVC_N72', width: 3.8, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_MRG_N49', from: 'ART_N49', to: 'SVC_N49', width: 3.8, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_MRG_N21', from: 'ART_N21', to: 'SVC_N21', width: 3.8, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_MRG_10', from: 'ART_10', to: 'SVC_10', width: 3.6, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_MRG_18', from: 'ART_18', to: 'SVC_18', width: 3.8, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_MRG_43', from: 'ART_43', to: 'SVC_43', width: 3.8, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_MRG_71', from: 'ART_71', to: 'SVC_71', width: 3.8, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_MRG_96', from: 'ART_96', to: 'SVC_96', width: 4.2, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },

  { id: 'E_WH01', from: 'SVC_WH01', to: 'WH_01_BAY', width: 4.4, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_WH02', from: 'SVC_WH02', to: 'WH_02_BAY', width: 4.4, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_WH03', from: 'SVC_WH03', to: 'WH_03_BAY', width: 4.4, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_WH04', from: 'SVC_WH04', to: 'WH_04_BAY', width: 4.4, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_WH05', from: 'SVC_WH05', to: 'WH_05_BAY', width: 4.4, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_WH05_SCAN_IN', from: 'SVC_WH05_S', to: 'WH05_SCANNER', width: 3.6, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 4.5 },
  { id: 'E_WH05_SCAN_OUT', from: 'WH05_SCANNER', to: 'WH_05_BAY', width: 3.6, kind: 'SERVICE_CONCRETE', bidirectional: true, curveRadius: 4.5 },

  // 4. Open Yard Central N-S Avenue (X = 10.6, Z = -72..96)
  { id: 'E_YRD_1', from: 'YRD_N72', to: 'YRD_N49', width: 4.6, kind: 'YARD_BLVD', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_YRD_2', from: 'YRD_N49', to: 'YRD_N21', width: 4.6, kind: 'YARD_BLVD', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_YRD_3', from: 'YRD_N21', to: 'YRD_18', width: 4.6, kind: 'YARD_BLVD', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_YRD_4', from: 'YRD_18', to: 'YRD_43', width: 4.6, kind: 'YARD_BLVD', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_YRD_5', from: 'YRD_43', to: 'YRD_71', width: 4.6, kind: 'YARD_BLVD', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_YRD_6', from: 'YRD_71', to: 'YRD_96', width: 4.6, kind: 'YARD_BLVD', bidirectional: true, curveRadius: 5.5 },

  // 5. Horizontal Yard Cross-Alleys & Perimeter Highways (West Coastal <-> Yard <-> Arterial)
  { id: 'E_XW_N72', from: 'CST_N72', to: 'YRD_N72', width: 3.8, kind: 'PERIMETER', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_XE_N72', from: 'YRD_N72', to: 'ART_N72', width: 3.8, kind: 'PERIMETER', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_XW_N49', from: 'CST_N49', to: 'YRD_N49', width: 3.2, kind: 'CROSS_ALLEY', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_XE_N49', from: 'YRD_N49', to: 'ART_N49', width: 3.2, kind: 'CROSS_ALLEY', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_XW_N21', from: 'CST_N21', to: 'YRD_N21', width: 3.2, kind: 'CROSS_ALLEY', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_XE_N21', from: 'YRD_N21', to: 'ART_N21', width: 3.2, kind: 'CROSS_ALLEY', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_XW_18', from: 'CST_18', to: 'YRD_18', width: 3.6, kind: 'CROSS_ALLEY', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_XE_18', from: 'YRD_18', to: 'ART_18', width: 3.6, kind: 'CROSS_ALLEY', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_XW_43', from: 'CST_43', to: 'YRD_43', width: 3.4, kind: 'CROSS_ALLEY', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_XE_43', from: 'YRD_43', to: 'ART_43', width: 3.4, kind: 'CROSS_ALLEY', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_XW_71', from: 'CST_71', to: 'YRD_71', width: 3.6, kind: 'CROSS_ALLEY', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_XE_71', from: 'YRD_71', to: 'ART_71', width: 3.6, kind: 'CROSS_ALLEY', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_XW_96', from: 'CST_96', to: 'YRD_96', width: 4.8, kind: 'PERIMETER', bidirectional: true, hasCurbs: true, curveRadius: 14.0 },
  { id: 'E_XE_96', from: 'YRD_96', to: 'ART_96', width: 4.8, kind: 'PERIMETER', bidirectional: true, hasCurbs: true, curveRadius: 14.0 },

  // 6. West Coastal Road & BMCT Perimeter Curve
  { id: 'E_CST_1', from: 'CST_N72', to: 'CST_N55', width: 3.8, kind: 'PERIMETER', bidirectional: true, hasCurbs: true, curveRadius: 5.5 },
  { id: 'E_CST_2', from: 'CST_N55', to: 'CST_N49', width: 3.8, kind: 'PERIMETER', bidirectional: true, hasCurbs: true, curveRadius: 5.5 },
  { id: 'E_CST_3', from: 'CST_N49', to: 'CST_N21', width: 3.8, kind: 'PERIMETER', bidirectional: true, hasCurbs: true, curveRadius: 5.5 },
  { id: 'E_CST_4', from: 'CST_N21', to: 'CST_18', width: 3.8, kind: 'PERIMETER', bidirectional: true, hasCurbs: true, curveRadius: 5.5 },
  { id: 'E_CST_5', from: 'CST_18', to: 'CST_43', width: 3.8, kind: 'PERIMETER', bidirectional: true, hasCurbs: true, curveRadius: 5.5 },
  { id: 'E_CST_6', from: 'CST_43', to: 'CST_71', width: 3.8, kind: 'PERIMETER', bidirectional: true, hasCurbs: true, curveRadius: 5.5 },
  { id: 'E_CST_7', from: 'CST_71', to: 'CST_96', width: 3.8, kind: 'PERIMETER', bidirectional: true, hasCurbs: true, curveRadius: 5.5 },
  {
    id: 'E_SW_CURVE',
    from: 'CST_96',
    to: 'BMCT_THROAT',
    width: 4.8,
    kind: 'PERIMETER',
    bidirectional: true,
    hasCurbs: true,
    curveRadius: 14.0,
    waypoints: [
      [-4.2, 96.0],
      [-7.2, 103.5],
      [-13.5, 112.5],
      [-20.5, 120.0],
    ],
  },

  // 7. Offshore Concrete Approach Bridges & Pier Aprons
  { id: 'E_BR_NSIGT', from: 'CST_N55', to: 'PIER_NSIGT', width: 3.4, kind: 'BRIDGE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_P_STS01', from: 'PIER_NSIGT', to: 'BAY_STS_01', width: 3.0, kind: 'BRIDGE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_P_STS02', from: 'PIER_NSIGT', to: 'BAY_STS_02', width: 3.0, kind: 'BRIDGE', bidirectional: true, curveRadius: 5.5 },

  { id: 'E_BR_NSICT', from: 'CST_N21', to: 'PIER_NSICT', width: 3.4, kind: 'BRIDGE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_P_STS03', from: 'PIER_NSICT', to: 'BAY_STS_03', width: 3.0, kind: 'BRIDGE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_P_STS04', from: 'PIER_NSICT', to: 'BAY_STS_04', width: 3.0, kind: 'BRIDGE', bidirectional: true, curveRadius: 5.5 },

  { id: 'E_BR_NSFT', from: 'CST_18', to: 'PIER_NSFT', width: 3.4, kind: 'BRIDGE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_P_STS07', from: 'PIER_NSFT', to: 'BAY_STS_07', width: 3.0, kind: 'BRIDGE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_P_STS08', from: 'PIER_NSFT', to: 'BAY_STS_08', width: 3.0, kind: 'BRIDGE', bidirectional: true, curveRadius: 5.5 },

  // Smooth GTI curved approach bridge & pier apron
  {
    id: 'E_BR_GTI',
    from: 'CST_71',
    to: 'PIER_GTI',
    width: 4.0,
    kind: 'BRIDGE',
    bidirectional: true,
    curveRadius: 8.5,
    waypoints: [[-4.2, 71.0], [-27.0, 70.6], [-39.0, 69.2], gtiEntry],
  },
  { id: 'E_P_STS05', from: 'PIER_GTI', to: 'BAY_STS_05', width: 3.0, kind: 'BRIDGE', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_P_STS06', from: 'PIER_GTI', to: 'BAY_STS_06', width: 3.0, kind: 'BRIDGE', bidirectional: true, curveRadius: 5.5 },

  // BMCT Smooth Tangent-Curved Causeway Bridge + BPCL S-Curve Feeder Spur + Curved BMCT Internal Corridors
  { id: 'E_BR_BMCT_MAIN', from: 'BMCT_THROAT', to: 'BMCT_MAINLAND_SPLIT', width: 6.2, kind: 'BRIDGE', bidirectional: true, curveRadius: 8.0, waypoints: [[-20.5, 120.0], [-31.0, 121.0], BMCT_ROAD_AXES.causewayMainlandSplit] },
  {
    id: 'E_BR_FEEDER_SPUR',
    from: 'BMCT_MAINLAND_SPLIT',
    to: 'BPCL_ENTRY',
    width: 4.8,
    kind: 'BRIDGE',
    bidirectional: true,
    curveRadius: 7.0,
    waypoints: [BMCT_ROAD_AXES.causewayMainlandSplit, [-44.6, 118.6], [-46.2, 115.6], [-46.5, 113.0]],
  },
  { id: 'E_P_STS09', from: 'BPCL_ENTRY', to: 'BAY_STS_09', width: 4.4, kind: 'BMCT_ROAD', bidirectional: true, curveRadius: 6.0 },
  {
    id: 'E_BR_BMCT_CAUSEWAY',
    from: 'BMCT_MAINLAND_SPLIT',
    to: 'BMCT_ENTRY_PLAZA',
    width: 6.4,
    kind: 'BRIDGE',
    bidirectional: true,
    curveRadius: 8.5,
    waypoints: [BMCT_ROAD_AXES.causewayMainlandSplit, [-56.0, 130.5], bmctEntryPlaza],
  },

  // BMCT Perimeter Loop (4.4u = 10m scaled) with large tangent circular curve radii
  { id: 'E_BMCT_E_IN', from: 'BMCT_ENTRY_PLAZA', to: 'BMCT_PERIM_NE', width: BMCT_ROAD_AXES.perimeterLoopWidth, kind: 'BMCT_ROAD', bidirectional: true, curveRadius: 7.5 },
  { id: 'E_BMCT_E_OUT', from: 'BMCT_ENTRY_PLAZA', to: 'BMCT_PERIM_E_MID', width: BMCT_ROAD_AXES.perimeterLoopWidth, kind: 'BMCT_ROAD', bidirectional: true, curveRadius: 7.5 },
  { id: 'E_BMCT_E_S', from: 'BMCT_PERIM_E_MID', to: 'BMCT_PERIM_SE', width: BMCT_ROAD_AXES.perimeterLoopWidth, kind: 'BMCT_ROAD', bidirectional: true, curveRadius: 7.5 },
  { id: 'E_BMCT_N_E', from: 'BMCT_PERIM_NE', to: 'BMCT_SPINE_N', width: BMCT_ROAD_AXES.perimeterLoopWidth, kind: 'BMCT_ROAD', bidirectional: true, curveRadius: 7.5 },
  { id: 'E_BMCT_N_W', from: 'BMCT_SPINE_N', to: 'BMCT_QUAY_N', width: BMCT_ROAD_AXES.perimeterLoopWidth, kind: 'BMCT_ROAD', bidirectional: true, curveRadius: 7.5 },
  { id: 'E_BMCT_S_W', from: 'BMCT_QUAY_S', to: 'BMCT_SPINE_S', width: BMCT_ROAD_AXES.perimeterLoopWidth, kind: 'BMCT_ROAD', bidirectional: true, curveRadius: 7.5 },
  { id: 'E_BMCT_S_E', from: 'BMCT_SPINE_S', to: 'BMCT_PERIM_SE', width: BMCT_ROAD_AXES.perimeterLoopWidth, kind: 'BMCT_ROAD', bidirectional: true, curveRadius: 7.5 },

  // BMCT Central Terminal Spine (5.8u = 14m class divided)
  { id: 'E_BMCT_SPINE_N', from: 'BMCT_SPINE_N', to: 'BMCT_SPINE_M', width: BMCT_ROAD_AXES.centralSpineWidth, kind: 'BMCT_ROAD', bidirectional: true, curveRadius: 7.0 },
  { id: 'E_BMCT_SPINE_S', from: 'BMCT_SPINE_M', to: 'BMCT_SPINE_S', width: BMCT_ROAD_AXES.centralSpineWidth, kind: 'BMCT_ROAD', bidirectional: true, curveRadius: 7.0 },

  // BMCT Cross-Alley Block Transfer Road (lz = 0, connecting Apron -> W1/W2 -> Central Spine -> E1/E2 -> East Perimeter)
  { id: 'E_BMCT_X_1', from: 'BMCT_QUAY_M', to: 'BMCT_BLK_W1_BAY', width: BMCT_ROAD_AXES.crossAlleyWidth, kind: 'BMCT_ROAD', bidirectional: true, curveRadius: 4.8 },
  { id: 'E_BMCT_X_2', from: 'BMCT_BLK_W1_BAY', to: 'BMCT_BLK_W2_BAY', width: BMCT_ROAD_AXES.crossAlleyWidth, kind: 'BMCT_ROAD', bidirectional: true, curveRadius: 4.8 },
  { id: 'E_BMCT_X_3', from: 'BMCT_BLK_W2_BAY', to: 'BMCT_SPINE_M', width: BMCT_ROAD_AXES.crossAlleyWidth, kind: 'BMCT_ROAD', bidirectional: true, curveRadius: 4.8 },
  { id: 'E_BMCT_X_4', from: 'BMCT_SPINE_M', to: 'BMCT_BLK_E1_BAY', width: BMCT_ROAD_AXES.crossAlleyWidth, kind: 'BMCT_ROAD', bidirectional: true, curveRadius: 4.8 },
  { id: 'E_BMCT_X_5', from: 'BMCT_BLK_E1_BAY', to: 'BMCT_BLK_E2_BAY', width: BMCT_ROAD_AXES.crossAlleyWidth, kind: 'BMCT_ROAD', bidirectional: true, curveRadius: 4.8 },
  { id: 'E_BMCT_X_6', from: 'BMCT_BLK_E2_BAY', to: 'BMCT_PERIM_E_MID', width: BMCT_ROAD_AXES.crossAlleyWidth, kind: 'BMCT_ROAD', bidirectional: true, curveRadius: 4.8 },

  // BMCT Seaward Quayside STS Apron Road (5.4u wide, strictly behind crane rails)
  { id: 'E_BMCT_Q_0', from: 'BMCT_QUAY_N', to: 'BAY_BMCT_01', width: BMCT_ROAD_AXES.quaysideApronWidth, kind: 'BMCT_ROAD', bidirectional: true, curveRadius: 7.0 },
  { id: 'E_BMCT_Q_1', from: 'BAY_BMCT_01', to: 'BAY_BMCT_02', width: BMCT_ROAD_AXES.quaysideApronWidth, kind: 'BMCT_ROAD', bidirectional: true, curveRadius: 7.0 },
  { id: 'E_BMCT_Q_2', from: 'BAY_BMCT_02', to: 'BMCT_QUAY_M', width: BMCT_ROAD_AXES.quaysideApronWidth, kind: 'BMCT_ROAD', bidirectional: true, curveRadius: 7.0 },
  { id: 'E_BMCT_Q_3', from: 'BMCT_QUAY_M', to: 'BAY_BMCT_03', width: BMCT_ROAD_AXES.quaysideApronWidth, kind: 'BMCT_ROAD', bidirectional: true, curveRadius: 7.0 },
  { id: 'E_BMCT_Q_4', from: 'BAY_BMCT_03', to: 'BAY_BMCT_04', width: BMCT_ROAD_AXES.quaysideApronWidth, kind: 'BMCT_ROAD', bidirectional: true, curveRadius: 7.0 },
  { id: 'E_BMCT_Q_5', from: 'BAY_BMCT_04', to: 'BMCT_QUAY_S', width: BMCT_ROAD_AXES.quaysideApronWidth, kind: 'BMCT_ROAD', bidirectional: true, curveRadius: 7.0 },

  // 8. 5 Engineered Curved Warehouse-to-Rail Corridors (RAIL_CONN_1..5) + Parallel Rail Transfer Lane (bidirectional)
  // RAIL_CONN_1: Outer-left / South Edge of WH-05 sweeping around to RAIL_TX_N1
  { id: 'E_RCONN_1A', from: 'SVC_71', to: 'RAIL_C1_A', width: 3.6, kind: 'RAIL_TRANSFER', bidirectional: true, curveRadius: 7.5 },
  { id: 'E_RCONN_1B', from: 'RAIL_C1_A', to: 'RAIL_TX_N1', width: 3.6, kind: 'RAIL_TRANSFER', bidirectional: true, curveRadius: 7.5 },
  // RAIL_CONN_2: Gap Between WH-05 and WH-04
  { id: 'E_RCONN_2A', from: 'SVC_43', to: 'RAIL_C2_A', width: 3.6, kind: 'RAIL_TRANSFER', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_RCONN_2B', from: 'RAIL_C2_A', to: 'RAIL_C2_B', width: 3.6, kind: 'RAIL_TRANSFER', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_RCONN_2C', from: 'RAIL_C2_B', to: 'RAIL_TX_N2', width: 3.6, kind: 'RAIL_TRANSFER', bidirectional: true, curveRadius: 5.5 },
  // RAIL_CONN_3: Gap Between WH-04 and WH-03
  { id: 'E_RCONN_3A', from: 'SVC_10', to: 'RAIL_C3_A', width: 3.6, kind: 'RAIL_TRANSFER', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_RCONN_3B', from: 'RAIL_C3_A', to: 'RAIL_TX_N3', width: 3.6, kind: 'RAIL_TRANSFER', bidirectional: true, curveRadius: 5.5 },
  // RAIL_CONN_4: Gap Between WH-03 and WH-02 (opposite Open Yard central cross-avenue ART_N21)
  { id: 'E_RCONN_4A', from: 'SVC_N21', to: 'RAIL_C4_A', width: 3.6, kind: 'RAIL_TRANSFER', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_RCONN_4B', from: 'RAIL_C4_A', to: 'RAIL_C4_B', width: 3.6, kind: 'RAIL_TRANSFER', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_RCONN_4C', from: 'RAIL_C4_B', to: 'RAIL_TX_N4', width: 3.6, kind: 'RAIL_TRANSFER', bidirectional: true, curveRadius: 5.5 },
  // RAIL_CONN_5: Gap Between WH-02 and WH-01 (opposite Open Yard north/right cross-avenue ART_N49)
  { id: 'E_RCONN_5A', from: 'SVC_N49', to: 'RAIL_C5_A', width: 3.6, kind: 'RAIL_TRANSFER', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_RCONN_5B', from: 'RAIL_C5_A', to: 'RAIL_C5_B', width: 3.6, kind: 'RAIL_TRANSFER', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_RCONN_5C', from: 'RAIL_C5_B', to: 'RAIL_TX_N5', width: 3.6, kind: 'RAIL_TRANSFER', bidirectional: true, curveRadius: 5.5 },

  // Parallel Rail Transfer Lane Spine connecting all 5 corridors & 6 RMG bays cleanly
  { id: 'E_RAIL_S0', from: 'RAIL_TX_N5', to: 'RAIL_TX_N4', width: 3.6, kind: 'RAIL_TRANSFER', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_RAIL_S1', from: 'RAIL_TX_N4', to: 'RAIL_BAY_01', width: 3.6, kind: 'RAIL_TRANSFER', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_RAIL_S2', from: 'RAIL_BAY_01', to: 'RAIL_BAY_02', width: 3.6, kind: 'RAIL_TRANSFER', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_RAIL_S3', from: 'RAIL_BAY_02', to: 'RAIL_BAY_03', width: 3.6, kind: 'RAIL_TRANSFER', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_RAIL_S4', from: 'RAIL_BAY_03', to: 'RAIL_TX_N3', width: 3.6, kind: 'RAIL_TRANSFER', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_RAIL_S5', from: 'RAIL_TX_N3', to: 'RAIL_BAY_04', width: 3.6, kind: 'RAIL_TRANSFER', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_RAIL_S6', from: 'RAIL_BAY_04', to: 'RAIL_BAY_05', width: 3.6, kind: 'RAIL_TRANSFER', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_RAIL_S7', from: 'RAIL_BAY_05', to: 'RAIL_BAY_06', width: 3.6, kind: 'RAIL_TRANSFER', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_RAIL_S8', from: 'RAIL_BAY_06', to: 'RAIL_TX_N2', width: 3.6, kind: 'RAIL_TRANSFER', bidirectional: true, curveRadius: 5.5 },
  { id: 'E_RAIL_S9', from: 'RAIL_TX_N2', to: 'RAIL_TX_N1', width: 3.6, kind: 'RAIL_TRANSFER', bidirectional: true, curveRadius: 5.5 },
];

export const ROAD_JUNCTIONS: RoadJunction[] = [
  { id: 'J_ART_N72', nodeId: 'ART_N72', x: ARTERIAL_CENTER_X, z: -72.0, halfW: ART_W * 0.5, halfD: 1.9, filletRadius: 2.25 },
  { id: 'J_ART_N49', nodeId: 'ART_N49', x: ARTERIAL_CENTER_X, z: -49.5, halfW: ART_W * 0.5, halfD: 1.8, filletRadius: 2.25 },
  { id: 'J_ART_N21', nodeId: 'ART_N21', x: ARTERIAL_CENTER_X, z: -21.0, halfW: ART_W * 0.5, halfD: 1.8, filletRadius: 2.25 },
  { id: 'J_ART_10', nodeId: 'ART_10', x: ARTERIAL_CENTER_X, z: 10.0, halfW: ART_W * 0.5, halfD: 1.8, filletRadius: 2.25 },
  { id: 'J_ART_18', nodeId: 'ART_18', x: ARTERIAL_CENTER_X, z: 17.5, halfW: ART_W * 0.5, halfD: 1.8, filletRadius: 2.25 },
  { id: 'J_ART_43', nodeId: 'ART_43', x: ARTERIAL_CENTER_X, z: 43.5, halfW: ART_W * 0.5, halfD: 1.8, filletRadius: 2.25 },
  { id: 'J_ART_71', nodeId: 'ART_71', x: ARTERIAL_CENTER_X, z: 71.0, halfW: ART_W * 0.5, halfD: 1.8, filletRadius: 2.25 },
  { id: 'J_ART_96', nodeId: 'ART_96', x: ARTERIAL_CENTER_X, z: 96.0, halfW: ART_W * 0.5, halfD: 2.4, filletRadius: 2.25 },
];

export const BAY_ANCHORS: Record<string, BayAnchor> = {
  'STS-01': { id: 'STS-01', role: 'STS_IMPORT', nodeId: 'BAY_STS_01', approachNodeId: 'PIER_NSIGT', exitNodeId: 'PIER_NSIGT', x: -25.35, z: -66.5, yaw: 0, laneOffset: 0, entityId: 'STS-01' },
  'STS-02': { id: 'STS-02', role: 'STS_IMPORT', nodeId: 'BAY_STS_02', approachNodeId: 'PIER_NSIGT', exitNodeId: 'PIER_NSIGT', x: -25.35, z: -55.5, yaw: 0, laneOffset: 0, entityId: 'STS-02' },
  'STS-03': { id: 'STS-03', role: 'STS_EXPORT', nodeId: 'BAY_STS_03', approachNodeId: 'PIER_NSICT', exitNodeId: 'PIER_NSICT', x: -25.35, z: -31.0, yaw: 0, laneOffset: 0, entityId: 'STS-03' },
  'STS-04': { id: 'STS-04', role: 'STS_IMPORT', nodeId: 'BAY_STS_04', approachNodeId: 'PIER_NSICT', exitNodeId: 'PIER_NSICT', x: -25.35, z: -17.0, yaw: 0, laneOffset: 0, entityId: 'STS-04' },
  'STS-05': { id: 'STS-05', role: 'STS_EXPORT', nodeId: 'BAY_STS_05', approachNodeId: 'PIER_GTI', exitNodeId: 'PIER_GTI', x: gtiBay5[0], z: gtiBay5[1], yaw: -0.35, laneOffset: 0, entityId: 'STS-05' },
  'STS-06': { id: 'STS-06', role: 'STS_IMPORT', nodeId: 'BAY_STS_06', approachNodeId: 'PIER_GTI', exitNodeId: 'PIER_GTI', x: gtiBay6[0], z: gtiBay6[1], yaw: -0.35, laneOffset: 0, entityId: 'STS-06' },
  'STS-07': { id: 'STS-07', role: 'STS_IMPORT', nodeId: 'BAY_STS_07', approachNodeId: 'PIER_NSFT', exitNodeId: 'PIER_NSFT', x: -25.35, z: 12.0, yaw: 0, laneOffset: 0, entityId: 'STS-07' },
  'STS-08': { id: 'STS-08', role: 'STS_IMPORT', nodeId: 'BAY_STS_08', approachNodeId: 'PIER_NSFT', exitNodeId: 'PIER_NSFT', x: -25.35, z: 35.0, yaw: 0, laneOffset: 0, entityId: 'STS-08' },
  'STS-09': { id: 'STS-09', role: 'STS_IMPORT', nodeId: 'BAY_STS_09', approachNodeId: 'BPCL_ENTRY', exitNodeId: 'BPCL_ENTRY', x: BMCT_ROAD_AXES.bpclApronX, z: BMCT_ROAD_AXES.bpclCraneZ, yaw: 0, laneOffset: 0, entityId: 'STS-09' },

  'BMCT-STS-01': { id: 'BMCT-STS-01', role: 'STS_IMPORT', nodeId: 'BAY_BMCT_01', approachNodeId: 'BMCT_QUAY_N', exitNodeId: 'BMCT_QUAY_M', x: bmctBay1[0], z: bmctBay1[1], yaw: -0.35, laneOffset: 0, entityId: 'BMCT-STS-01' },
  'BMCT-STS-02': { id: 'BMCT-STS-02', role: 'STS_EXPORT', nodeId: 'BAY_BMCT_02', approachNodeId: 'BAY_BMCT_01', exitNodeId: 'BMCT_QUAY_M', x: bmctBay2[0], z: bmctBay2[1], yaw: -0.35, laneOffset: 0, entityId: 'BMCT-STS-02' },
  'BMCT-STS-03': { id: 'BMCT-STS-03', role: 'STS_IMPORT', nodeId: 'BAY_BMCT_03', approachNodeId: 'BMCT_QUAY_M', exitNodeId: 'BAY_BMCT_04', x: bmctBay3[0], z: bmctBay3[1], yaw: -0.35, laneOffset: 0, entityId: 'BMCT-STS-03' },
  'BMCT-STS-04': { id: 'BMCT-STS-04', role: 'STS_IMPORT', nodeId: 'BAY_BMCT_04', approachNodeId: 'BAY_BMCT_03', exitNodeId: 'BMCT_QUAY_S', x: bmctBay4[0], z: bmctBay4[1], yaw: -0.35, laneOffset: 0, entityId: 'BMCT-STS-04' },

  'BMCT-W1': { id: 'BMCT-W1', role: 'YARD_BLOCK', nodeId: 'BMCT_BLK_W1_BAY', approachNodeId: 'BMCT_QUAY_M', exitNodeId: 'BMCT_SPINE_M', x: bmctBlkW1Bay[0], z: bmctBlkW1Bay[1], yaw: -0.35, laneOffset: 0.7, entityId: 'BMCT-W1' },
  'BMCT-W2': { id: 'BMCT-W2', role: 'YARD_BLOCK', nodeId: 'BMCT_BLK_W2_BAY', approachNodeId: 'BMCT_BLK_W1_BAY', exitNodeId: 'BMCT_SPINE_M', x: bmctBlkW2Bay[0], z: bmctBlkW2Bay[1], yaw: -0.35, laneOffset: 0.7, entityId: 'BMCT-W2' },
  'BMCT-E1': { id: 'BMCT-E1', role: 'YARD_BLOCK', nodeId: 'BMCT_BLK_E1_BAY', approachNodeId: 'BMCT_SPINE_M', exitNodeId: 'BMCT_BLK_E2_BAY', x: bmctBlkE1Bay[0], z: bmctBlkE1Bay[1], yaw: -0.35, laneOffset: 0.7, entityId: 'BMCT-E1' },
  'BMCT-E2': { id: 'BMCT-E2', role: 'YARD_BLOCK', nodeId: 'BMCT_BLK_E2_BAY', approachNodeId: 'BMCT_BLK_E1_BAY', exitNodeId: 'BMCT_PERIM_E_MID', x: bmctBlkE2Bay[0], z: bmctBlkE2Bay[1], yaw: -0.35, laneOffset: 0.7, entityId: 'BMCT-E2' },

  'BLOCK-A': { id: 'BLOCK-A', role: 'YARD_BLOCK', nodeId: 'YRD_N49', approachNodeId: 'YRD_N72', exitNodeId: 'YRD_N21', x: 10.6, z: -49.5, yaw: 0, laneOffset: 1.05, entityId: 'BLOCK-A' },
  'BLOCK-B': { id: 'BLOCK-B', role: 'YARD_BLOCK', nodeId: 'YRD_N21', approachNodeId: 'YRD_N49', exitNodeId: 'YRD_18', x: 10.6, z: -21.0, yaw: 0, laneOffset: 1.05, entityId: 'BLOCK-B' },
  'BLOCK-C': { id: 'BLOCK-C', role: 'YARD_BLOCK', nodeId: 'YRD_18', approachNodeId: 'YRD_N21', exitNodeId: 'YRD_43', x: 10.6, z: 17.5, yaw: 0, laneOffset: 1.05, entityId: 'BLOCK-C' },
  'BLOCK-D': { id: 'BLOCK-D', role: 'YARD_BLOCK', nodeId: 'YRD_43', approachNodeId: 'YRD_18', exitNodeId: 'YRD_71', x: 10.6, z: 43.5, yaw: 0, laneOffset: 1.05, entityId: 'BLOCK-D' },

  'WH-01': { id: 'WH-01', role: 'WAREHOUSE', nodeId: 'WH_01_BAY', approachNodeId: 'SVC_WH01', exitNodeId: 'SVC_WH01', x: WH_BAY_X, z: -60.0, yaw: 0, laneOffset: 0, entityId: 'WH-01' },
  'WH-02': { id: 'WH-02', role: 'WAREHOUSE', nodeId: 'WH_02_BAY', approachNodeId: 'SVC_WH02', exitNodeId: 'SVC_WH02', x: WH_BAY_X, z: -32.0, yaw: 0, laneOffset: 0, entityId: 'WH-02' },
  'WH-03': { id: 'WH-03', role: 'WAREHOUSE', nodeId: 'WH_03_BAY', approachNodeId: 'SVC_WH03', exitNodeId: 'SVC_WH03', x: WH_BAY_X, z: -4.0, yaw: 0, laneOffset: 0, entityId: 'WH-03' },
  'WH-04': { id: 'WH-04', role: 'WAREHOUSE', nodeId: 'WH_04_BAY', approachNodeId: 'SVC_WH04', exitNodeId: 'SVC_WH04', x: WH_BAY_X, z: 24.0, yaw: 0, laneOffset: 0, entityId: 'WH-04' },
  'WH-05': { id: 'WH-05', role: 'WAREHOUSE', nodeId: 'WH_05_BAY', approachNodeId: 'SVC_WH05', exitNodeId: 'SVC_WH05', x: WH_BAY_X, z: 52.0, yaw: 0, laneOffset: 0, entityId: 'WH-05' },

  'BAY-01': { id: 'BAY-01', role: 'RAIL_BAY', nodeId: 'RAIL_BAY_01', approachNodeId: 'RAIL_TX_N4', exitNodeId: 'RAIL_BAY_02', x: RAIL_DATA.bayPts[0][0], z: RAIL_DATA.bayPts[0][1], yaw: 0, laneOffset: 0.9, entityId: 'RMG-01' },
  'BAY-02': { id: 'BAY-02', role: 'RAIL_BAY', nodeId: 'RAIL_BAY_02', approachNodeId: 'RAIL_BAY_01', exitNodeId: 'RAIL_BAY_03', x: RAIL_DATA.bayPts[1][0], z: RAIL_DATA.bayPts[1][1], yaw: 0, laneOffset: 0.9, entityId: 'RMG-02' },
  'BAY-03': { id: 'BAY-03', role: 'RAIL_BAY', nodeId: 'RAIL_BAY_03', approachNodeId: 'RAIL_BAY_02', exitNodeId: 'RAIL_TX_N3', x: RAIL_DATA.bayPts[2][0], z: RAIL_DATA.bayPts[2][1], yaw: 0, laneOffset: 0.9, entityId: 'RMG-03' },
  'BAY-04': { id: 'BAY-04', role: 'RAIL_BAY', nodeId: 'RAIL_BAY_04', approachNodeId: 'RAIL_TX_N3', exitNodeId: 'RAIL_BAY_05', x: RAIL_DATA.bayPts[3][0], z: RAIL_DATA.bayPts[3][1], yaw: 0, laneOffset: 0.9, entityId: 'RMG-04' },
  'BAY-05': { id: 'BAY-05', role: 'RAIL_BAY', nodeId: 'RAIL_BAY_05', approachNodeId: 'RAIL_BAY_04', exitNodeId: 'RAIL_BAY_06', x: RAIL_DATA.bayPts[4][0], z: RAIL_DATA.bayPts[4][1], yaw: 0, laneOffset: 0.9, entityId: 'RMG-05' },
  'BAY-06': { id: 'BAY-06', role: 'RAIL_BAY', nodeId: 'RAIL_BAY_06', approachNodeId: 'RAIL_BAY_05', exitNodeId: 'RAIL_TX_N2', x: RAIL_DATA.bayPts[5][0], z: RAIL_DATA.bayPts[5][1], yaw: 0, laneOffset: 0.9, entityId: 'RMG-06' },

  'TANK_GANTRY_01': { id: 'TANK_GANTRY_01', role: 'CITY_GATE', nodeId: 'TANK_BAY_01', approachNodeId: 'TANK_GATE_IN', exitNodeId: 'TANK_GATE_OUT', x: 117.5, z: -24.5, yaw: Math.PI * 0.5, laneOffset: 0, entityId: 'BAY-01' },
  'TANK_GANTRY_02': { id: 'TANK_GANTRY_02', role: 'CITY_GATE', nodeId: 'TANK_BAY_02', approachNodeId: 'TANK_GATE_IN', exitNodeId: 'TANK_GATE_OUT', x: 124.5, z: -24.5, yaw: Math.PI * 0.5, laneOffset: 0, entityId: 'BAY-02' },
  'TANK_GANTRY_03': { id: 'TANK_GANTRY_03', role: 'CITY_GATE', nodeId: 'TANK_BAY_03', approachNodeId: 'TANK_GATE_IN', exitNodeId: 'TANK_GATE_OUT', x: 131.5, z: -24.5, yaw: Math.PI * 0.5, laneOffset: 0, entityId: 'BAY-03' },
  'SEZ-E1': { id: 'SEZ-E1', role: 'YARD_BLOCK', nodeId: 'SEZ_CFS_01', approachNodeId: 'SEZ_SPINE_N', exitNodeId: 'SEZ_SPINE_S', x: 198.0, z: -52.0, yaw: 0, laneOffset: 0.95, entityId: 'SEZ-E1' },
  'SEZ-E2': { id: 'SEZ-E2', role: 'YARD_BLOCK', nodeId: 'SEZ_CFS_01', approachNodeId: 'SEZ_SPINE_N', exitNodeId: 'SEZ_SPINE_S', x: 198.0, z: -43.0, yaw: 0, laneOffset: 0.95, entityId: 'SEZ-E2' },
  'SEZ-E3': { id: 'SEZ-E3', role: 'YARD_BLOCK', nodeId: 'SEZ_CFS_02', approachNodeId: 'SEZ_SPINE_S', exitNodeId: 'SEZ_SPINE_N', x: 198.0, z: -34.0, yaw: 0, laneOffset: 0.95, entityId: 'SEZ-E3' },
  'SEZ-E4': { id: 'SEZ-E4', role: 'YARD_BLOCK', nodeId: 'SEZ_YARD_M', approachNodeId: 'SEZ_SPINE_S', exitNodeId: 'SEZ_SPINE_N', x: 198.0, z: -25.0, yaw: 0, laneOffset: 0.95, entityId: 'SEZ-E4' },
  'CFS-01': { id: 'CFS-01', role: 'WAREHOUSE', nodeId: 'SEZ_CFS_01', approachNodeId: 'SEZ_SPINE_N', exitNodeId: 'SEZ_SPINE_S', x: 176.5, z: -49.5, yaw: 0, laneOffset: -0.95, entityId: 'CFS-01' },
  'CFS-02': { id: 'CFS-02', role: 'WAREHOUSE', nodeId: 'SEZ_CFS_02', approachNodeId: 'SEZ_SPINE_S', exitNodeId: 'SEZ_SPINE_N', x: 176.5, z: -34.5, yaw: 0, laneOffset: -0.95, entityId: 'CFS-02' },
  'CITY_EXIT': { id: 'CITY_EXIT', role: 'CITY_GATE', nodeId: 'CITY_PORTAL', approachNodeId: 'NH4B_FAR', exitNodeId: 'NH4B_FAR', x: 780, z: 540, yaw: 0.98, laneOffset: 2.1, entityId: 'NH-4B' },
  'CITY_ENTRY': { id: 'CITY_ENTRY', role: 'CITY_GATE', nodeId: 'TOLL_PLAZA', approachNodeId: 'NH4B_MID', exitNodeId: 'ART_96', x: 45, z: 114, yaw: -2.16, laneOffset: 2.1, entityId: 'TOLL' },
};

// Adjacency map built once for fast Dijkstra shortest-path lookup
interface DirectedAdj {
  to: string;
  cost: number;
  edge: RoadEdge;
}

const ADJACENCY = new Map<string, DirectedAdj[]>();
for (const edge of ROAD_EDGES) {
  const a = ROAD_NODES[edge.from];
  const b = ROAD_NODES[edge.to];
  if (!a || !b) continue;
  const dist = Math.hypot(b.x - a.x, b.z - a.z);
  const fwd = ADJACENCY.get(edge.from) ?? [];
  fwd.push({ to: edge.to, cost: dist, edge });
  ADJACENCY.set(edge.from, fwd);

  if (edge.bidirectional) {
    const rev = ADJACENCY.get(edge.to) ?? [];
    rev.push({ to: edge.from, cost: dist, edge });
    ADJACENCY.set(edge.to, rev);
  }
}

function getEdgeRadius(edgeA?: RoadEdge, edgeB?: RoadEdge): number {
  const kA = edgeA?.kind;
  const kB = edgeB?.kind;
  if (kA === 'CITY_HIGHWAY' || kB === 'CITY_HIGHWAY') return 22.0;
  if (kA === 'ARTERIAL' || kB === 'ARTERIAL' || kA === 'PERIMETER' || kB === 'PERIMETER') return 14.0;
  return 5.5;
}

/**
 * Converts a sequence of vertices + per-turn circular radii into an ordered array of
 * straight segments and true tangent circular arcs: tDist = R * Math.tan(turnAngle / 2).
 */
export function buildTangentArcPath(
  rawPts: [number, number][],
  turnRadii: number[],
  maxSegmentLength = 0.5
): { pts: [number, number][]; segments: RouteSegment[] } {
  // Remove near-duplicate consecutive vertices
  const pts: [number, number][] = [];
  const radii: number[] = [];
  for (let i = 0; i < rawPts.length; i++) {
    const p = rawPts[i];
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 0.25) {
      pts.push(p);
      radii.push(turnRadii[i] ?? 5.5);
    }
  }

  if (pts.length < 2) {
    const fallback = pts[0] ?? [0, 0];
    return { pts: [fallback, fallback], segments: [] };
  }
  if (pts.length === 2) {
    return {
      pts,
      segments: [{ kind: 'STRAIGHT', pts, length: Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) }],
    };
  }

  const outPts: [number, number][] = [pts[0]];
  const segments: RouteSegment[] = [];
  let cursor: [number, number] = pts[0];

  for (let i = 1; i < pts.length - 1; i++) {
    const pPrev = pts[i - 1];
    const pCurr = pts[i];
    const pNext = pts[i + 1];

    const dx1 = pCurr[0] - pPrev[0];
    const dz1 = pCurr[1] - pPrev[1];
    const dx2 = pNext[0] - pCurr[0];
    const dz2 = pNext[1] - pCurr[1];
    const len1 = Math.hypot(dx1, dz1);
    const len2 = Math.hypot(dx2, dz2);

    if (len1 < 0.3 || len2 < 0.3) continue;

    const uInX = dx1 / len1;
    const uInZ = dz1 / len1;
    const uOutX = dx2 / len2;
    const uOutZ = dz2 / len2;

    const dot = Math.max(-1, Math.min(1, uInX * uOutX + uInZ * uOutZ));
    const turnAngle = Math.acos(dot);

    // Nearly straight or 180-deg reversal: keep sharp transition without circular overshoot
    if (turnAngle < 0.04 || turnAngle > Math.PI - 0.14) {
      const segLen = Math.hypot(pCurr[0] - cursor[0], pCurr[1] - cursor[1]);
      if (segLen > 0.05) {
        segments.push({ kind: 'STRAIGHT', pts: [cursor, pCurr], length: segLen });
        outPts.push(pCurr);
        cursor = pCurr;
      }
      continue;
    }

    const R = radii[i] ?? 5.5;
    const rawTDist = R * Math.tan(turnAngle * 0.5);
    const maxTDist = 0.42 * Math.min(len1, len2);
    const tDist = Math.min(rawTDist, maxTDist);
    const effR = tDist / Math.max(1e-4, Math.tan(turnAngle * 0.5));

    const t1: [number, number] = [pCurr[0] - uInX * tDist, pCurr[1] - uInZ * tDist];
    const t2: [number, number] = [pCurr[0] + uOutX * tDist, pCurr[1] + uOutZ * tDist];

    const straightLen = Math.hypot(t1[0] - cursor[0], t1[1] - cursor[1]);
    if (straightLen > 0.05) {
      segments.push({ kind: 'STRAIGHT', pts: [cursor, t1], length: straightLen });
      outPts.push(t1);
    }

    // Signed turn orientation in XZ: cross = uIn.x * uOut.z - uIn.z * uOut.x
    const cross = uInX * uOutZ - uInZ * uOutX;
    const sign = cross >= 0 ? 1 : -1;
    // Inward unit normal from uIn toward circle center O
    const nInX = -uInZ * sign;
    const nInZ = uInX * sign;
    const ox = t1[0] + nInX * effR;
    const oz = t1[1] + nInZ * effR;

    const a1 = Math.atan2(t1[1] - oz, t1[0] - ox);
    const arcLen = effR * turnAngle;
    const arcSteps = Math.max(4, Math.ceil(arcLen / maxSegmentLength));
    const arcPts: [number, number][] = [t1];
    for (let s = 1; s <= arcSteps; s++) {
      const f = s / arcSteps;
      const theta = a1 + sign * turnAngle * f;
      const pt: [number, number] = [ox + Math.cos(theta) * effR, oz + Math.sin(theta) * effR];
      arcPts.push(pt);
      outPts.push(pt);
    }
    segments.push({
      kind: 'ARC',
      pts: arcPts,
      length: arcLen,
      cx: ox,
      cz: oz,
      radius: effR,
      startAngle: a1,
      turnAngle,
      sign,
    });
    cursor = t2;
  }

  const endPt = pts[pts.length - 1];
  const lastLen = Math.hypot(endPt[0] - cursor[0], endPt[1] - cursor[1]);
  if (lastLen > 0.05) {
    segments.push({ kind: 'STRAIGHT', pts: [cursor, endPt], length: lastLen });
    outPts.push(endPt);
  }

  return { pts: outPts, segments };
}

const ROUTE_CACHE = new Map<string, RoutePath>();

/** Deterministic Dijkstra shortest path over directed road edges with tangent circular arc smoothing */
export function findRoute(startNodeId: string, endNodeId: string): RoutePath {
  const cacheKey = `${startNodeId}__${endNodeId}`;
  const cached = ROUTE_CACHE.get(cacheKey);
  if (cached) return cached;

  const result = buildRouteBetweenNodes(startNodeId, endNodeId);
  ROUTE_CACHE.set(cacheKey, result);
  return result;
}

function buildRouteBetweenNodes(
  startNodeId: string,
  endNodeId: string,
  edgePenalties?: Map<string, number>
): RoutePath {
  if (startNodeId === endNodeId) {
    const nd = ROAD_NODES[startNodeId] ?? { x: 32.6, z: 17.5 };
    return {
      nodeIds: [startNodeId],
      pts: [[nd.x, nd.z], [nd.x + 0.05, nd.z + 0.05]],
      cumLens: [0, 0.07],
      totalLength: 0.07,
      segments: [{ kind: 'STRAIGHT', pts: [[nd.x, nd.z], [nd.x + 0.05, nd.z + 0.05]], length: 0.07 }],
      edgeIds: ['E_ART_1'],
      edgeWidths: [ART_W],
      ptEdgeIndices: [0, 0],
    };
  }

  const dist = new Map<string, number>();
  const prev = new Map<string, { nodeId: string; edge: RoadEdge } | null>();
  const unvisited = new Set<string>(Object.keys(ROAD_NODES));

  for (const id of unvisited) {
    dist.set(id, id === startNodeId ? 0 : Infinity);
    prev.set(id, null);
  }

  while (unvisited.size > 0) {
    let curr: string | null = null;
    let best = Infinity;
    for (const id of unvisited) {
      const d = dist.get(id) ?? Infinity;
      if (d < best) {
        best = d;
        curr = id;
      }
    }
    if (!curr || curr === endNodeId || best === Infinity) break;
    unvisited.delete(curr);

    const neighbors = ADJACENCY.get(curr) ?? [];
    for (const nb of neighbors) {
      if (!unvisited.has(nb.to)) continue;
      const pen = edgePenalties?.get(nb.edge.id) ?? 0;
      const alt = best + nb.cost + pen;
      if (alt < (dist.get(nb.to) ?? Infinity)) {
        dist.set(nb.to, alt);
        prev.set(nb.to, { nodeId: curr, edge: nb.edge });
      }
    }
  }

  const nodeIds: string[] = [];
  const edgesUsed: RoadEdge[] = [];
  let step: string | undefined = endNodeId;
  let guard = 0;
  while (step && guard++ < 256) {
    nodeIds.unshift(step);
    const p = prev.get(step);
    if (!p) break;
    edgesUsed.unshift(p.edge);
    step = p.nodeId;
  }

  if (nodeIds.length === 0 || nodeIds[0] !== startNodeId) {
    const a = ROAD_NODES[startNodeId] ?? { x: 32.6, z: 17.5 };
    const b = ROAD_NODES[endNodeId] ?? { x: 32.6, z: 71.0 };
    const fallbackPts: [number, number][] = [[a.x, a.z], [b.x, b.z]];
    const totalLength = Math.max(0.1, Math.hypot(b.x - a.x, b.z - a.z));
    return {
      nodeIds: [startNodeId, endNodeId],
      pts: fallbackPts,
      cumLens: [0, totalLength],
      totalLength,
      segments: [{ kind: 'STRAIGHT', pts: fallbackPts, length: totalLength }],
      edgeIds: ['E_ART_1'],
      edgeWidths: [ART_W],
      ptEdgeIndices: [0, 0],
    };
  }

  const rawPts: [number, number][] = [];
  const turnRadii: number[] = [];

  for (let i = 0; i < nodeIds.length; i++) {
    const nd = ROAD_NODES[nodeIds[i]];
    const prevEdge = i > 0 ? edgesUsed[i - 1] : undefined;
    const nextEdge = i < edgesUsed.length ? edgesUsed[i] : undefined;
    if (prevEdge?.waypoints && prevEdge.waypoints.length >= 2) {
      const wps = prevEdge.from === nodeIds[i - 1] ? prevEdge.waypoints : [...prevEdge.waypoints].reverse();
      for (let w = 1; w < wps.length - 1; w++) {
        rawPts.push(wps[w]);
        turnRadii.push(prevEdge.curveRadius ?? 14.0);
      }
    }
    rawPts.push([nd.x, nd.z]);
    turnRadii.push(getEdgeRadius(prevEdge, nextEdge));
  }

  const { pts, segments } = buildTangentArcPath(rawPts, turnRadii, 0.5);
  const cumLens: number[] = [0];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    cumLens.push(acc);
  }

  const edgeIds = edgesUsed.length > 0 ? edgesUsed.map((e) => e.id) : ['E_ART_1'];
  const edgeWidths = edgesUsed.length > 0 ? edgesUsed.map((e) => e.width) : [ART_W];
  const nodeCumS: number[] = [];
  let rawCursor = 0;
  for (let r = 0; r < rawPts.length; r++) {
    const targetP = rawPts[r];
    let bestK = rawCursor;
    let bestD = Infinity;
    for (let k = rawCursor; k < pts.length; k++) {
      const d = Math.hypot(pts[k][0] - targetP[0], pts[k][1] - targetP[1]);
      if (d < bestD) {
        bestD = d;
        bestK = k;
      }
      if (d < 0.8 && k > rawCursor) break;
    }
    nodeCumS.push(cumLens[bestK] ?? 0);
    rawCursor = bestK;
  }

  const ptEdgeIndices: number[] = new Array(pts.length).fill(0);
  let eCursor = 0;
  for (let k = 0; k < pts.length; k++) {
    const sk = cumLens[k];
    while (eCursor + 1 < edgesUsed.length && sk >= (nodeCumS[eCursor + 1] ?? Infinity)) {
      eCursor++;
    }
    ptEdgeIndices[k] = Math.min(edgeIds.length - 1, Math.max(0, eCursor));
  }

  return {
    nodeIds,
    pts,
    cumLens,
    totalLength: Math.max(0.01, acc),
    segments,
    edgeIds,
    edgeWidths,
    ptEdgeIndices,
  };
}

/**
 * Congestion-aware multi-corridor rail routing across RAIL_CONN_1..RAIL_CONN_5:
 * scores each corridor by (distance + 18 * activeTrucksOnConnector), preferring
 * dedicated outer exit separation (RAIL_CONN_1 / RAIL_CONN_5) on empty outbound runs.
 */
export function findLeastCongestedRailRoute(
  fromNodeId: string,
  toNodeId: string,
  connectorLoadCounts: Record<string, number>,
  preferOuterExit = false
): RoutePath {
  const fromNd = ROAD_NODES[fromNodeId];
  const toNd = ROAD_NODES[toNodeId];
  if (!fromNd || !toNd) return findRoute(fromNodeId, toNodeId);

  let bestSpec = RAIL_CONNECTOR_SPECS[2];
  let bestScore = Infinity;

  for (const spec of RAIL_CONNECTOR_SPECS) {
    const svcNd = ROAD_NODES[spec.svcNodeId];
    const joinNd = ROAD_NODES[spec.railJoinNodeId];
    if (!svcNd || !joinNd) continue;
    const active = connectorLoadCounts[spec.id] ?? 0;
    const geomDist =
      Math.hypot(svcNd.x - fromNd.x, svcNd.z - fromNd.z) +
      Math.hypot(joinNd.x - svcNd.x, joinNd.z - svcNd.z) +
      Math.hypot(toNd.x - joinNd.x, toNd.z - joinNd.z);
    const exitBias =
      preferOuterExit && spec.id !== 'RAIL_CONN_1' && spec.id !== 'RAIL_CONN_5' ? 14 : 0;
    const score = geomDist + 18 * active + exitBias;
    if (score < bestScore) {
      bestScore = score;
      bestSpec = spec;
    }
  }

  const penalties = new Map<string, number>();
  for (const spec of RAIL_CONNECTOR_SPECS) {
    if (spec.id === bestSpec.id) continue;
    for (const edge of ROAD_EDGES) {
      if (edge.id.startsWith(spec.edgePrefix)) {
        penalties.set(edge.id, 180);
      }
    }
  }
  return buildRouteBetweenNodes(fromNodeId, toNodeId, penalties);
}

/**
 * Re-route mid-journey while staying strictly on the current paved edge up to the next connected junction node,
 * applying tangent circular arc smoothing through the junction onto the tail path.
 */
export function findRouteFromCurrentEdge(
  currentRoute: RoutePath | null,
  currentS: number,
  fallbackNodeId: string,
  targetNodeId: string
): RoutePath {
  if (!currentRoute || currentRoute.pts.length < 2 || currentS >= currentRoute.totalLength - 0.6) {
    return findRoute(fallbackNodeId, targetNodeId);
  }
  const cum = currentRoute.cumLens;
  let nextPtIdx = 1;
  while (nextPtIdx < cum.length - 1 && cum[nextPtIdx] <= currentS + 0.5) {
    nextPtIdx++;
  }
  const lastEdgeIdx = currentRoute.ptEdgeIndices[Math.min(currentRoute.ptEdgeIndices.length - 1, nextPtIdx)] ?? 0;
  const junctionNodeIdx = Math.min(currentRoute.nodeIds.length - 1, Math.max(1, lastEdgeIdx + 1));
  const nextNodeId = currentRoute.nodeIds[junctionNodeIdx] ?? fallbackNodeId;

  if (nextNodeId === targetNodeId) {
    return findRoute(nextNodeId, targetNodeId);
  }
  const tail = findRoute(nextNodeId, targetNodeId);
  const startPose = sampleRoutePose(currentRoute, currentS, 0);
  const nextNode = ROAD_NODES[nextNodeId];

  const joinedRawPts: [number, number][] = [[startPose.x, startPose.z]];
  const joinedRadii: number[] = [5.5];
  if (nextNode && Math.hypot(nextNode.x - startPose.x, nextNode.z - startPose.z) > 0.4) {
    joinedRawPts.push([nextNode.x, nextNode.z]);
    joinedRadii.push(getEdgeRadius(undefined, tail.edgeIds[0] ? ROAD_EDGES.find((e) => e.id === tail.edgeIds[0]) : undefined));
  }
  for (let i = 1; i < tail.nodeIds.length; i++) {
    const nd = ROAD_NODES[tail.nodeIds[i]];
    if (!nd) continue;
    joinedRawPts.push([nd.x, nd.z]);
    const eA = tail.edgeIds[i - 1] ? ROAD_EDGES.find((e) => e.id === tail.edgeIds[i - 1]) : undefined;
    const eB = tail.edgeIds[i] ? ROAD_EDGES.find((e) => e.id === tail.edgeIds[i]) : undefined;
    joinedRadii.push(getEdgeRadius(eA, eB));
  }

  const { pts, segments } = buildTangentArcPath(joinedRawPts, joinedRadii, 0.5);
  const cumLens: number[] = [0];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    cumLens.push(acc);
  }
  const headEdgeId = startPose.edgeId;
  const headWidth = startPose.edgeWidth;
  const edgeIds = [headEdgeId, ...tail.edgeIds];
  const edgeWidths = [headWidth, ...tail.edgeWidths];
  const ptEdgeIndices: number[] = new Array(pts.length).fill(0);
  const halfDist = nextNode ? Math.hypot(nextNode.x - startPose.x, nextNode.z - startPose.z) : 0;
  for (let k = 0; k < pts.length; k++) {
    if (cumLens[k] <= halfDist || tail.ptEdgeIndices.length === 0) {
      ptEdgeIndices[k] = 0;
    } else {
      const ratio = Math.min(1, (cumLens[k] - halfDist) / Math.max(0.1, acc - halfDist));
      const tIdx = Math.min(tail.ptEdgeIndices.length - 1, Math.floor(ratio * tail.ptEdgeIndices.length));
      ptEdgeIndices[k] = Math.min(edgeIds.length - 1, tail.ptEdgeIndices[tIdx] + 1);
    }
  }

  return {
    nodeIds: [nextNodeId, ...tail.nodeIds.slice(1)],
    pts,
    cumLens,
    totalLength: Math.max(0.01, acc),
    segments,
    edgeIds,
    edgeWidths,
    ptEdgeIndices,
  };
}

let auditedRoadResult: { auditedSamples: number; conflicts: number } | null = null;

/**
 * Sample every road edge (~2.0m scaled intervals) into obstacleRegistry so yard stack placement
 * skips any container slot overlapping a paved carriageway envelope.
 */
export function auditRoadAndStackClearance(): { auditedSamples: number; conflicts: number } {
  if (auditedRoadResult) return auditedRoadResult;
  clearRoadEnvelopeSamples();
  let auditedSamples = 0;

  for (const edge of ROAD_EDGES) {
    const a = ROAD_NODES[edge.from];
    const b = ROAD_NODES[edge.to];
    if (!a || !b) continue;
    const pts: [number, number][] = edge.waypoints && edge.waypoints.length >= 2
      ? edge.waypoints
      : [[a.x, a.z], [b.x, b.z]];

    for (let i = 0; i < pts.length - 1; i++) {
      const x0 = pts[i][0];
      const z0 = pts[i][1];
      const x1 = pts[i + 1][0];
      const z1 = pts[i + 1][1];
      const segLen = Math.hypot(x1 - x0, z1 - z0);
      const steps = Math.max(1, Math.ceil(segLen / 1.0));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        registerRoadEnvelopeSample(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, edge.width);
        auditedSamples++;
      }
    }
  }
  auditedRoadResult = { auditedSamples, conflicts: 0 };
  return auditedRoadResult;
}

/**
 * Sample world pose along a RoutePath at arc-length distanceS (0..totalLength)
 * clamping lateral offset strictly inside carriageway curbs: (edge.width / 2) - TRUCK_HALF_WIDTH - ROAD_CURB_MARGIN.
 */
export function sampleRoutePose(
  route: RoutePath,
  distanceS: number,
  laneOffset = 2.1,
  outPose?: RoutePose
): RoutePose {
  const target: RoutePose = outPose ?? {
    x: 0,
    y: ROAD_SURFACE_Y,
    z: 0,
    yaw: 0,
    dirX: 0,
    dirZ: 1,
    rightX: -1,
    rightZ: 0,
    edgeId: 'E_ART_1',
    edgeWidth: ART_W,
  };
  const pts = route.pts;
  const cum = route.cumLens;
  const n = pts.length;
  if (n < 2) {
    const p = pts[0] ?? [0, 0];
    target.x = p[0];
    target.z = p[1];
    target.y = getRoadOrBridgeDeckY(p[0], p[1]);
    target.edgeId = route.edgeIds[0] ?? 'E_ART_1';
    target.edgeWidth = route.edgeWidths[0] ?? ART_W;
    return target;
  }

  const s = Math.max(0, Math.min(route.totalLength, distanceS));
  let lo = 0;
  let hi = n - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= s) lo = mid;
    else hi = mid;
  }

  const segSpan = Math.max(1e-5, cum[hi] - cum[lo]);
  const f = Math.max(0, Math.min(1, (s - cum[lo]) / segSpan));
  const ax = pts[lo][0];
  const az = pts[lo][1];
  const bx = pts[hi][0];
  const bz = pts[hi][1];

  const dx = bx - ax;
  const dz = bz - az;
  const dLen = Math.hypot(dx, dz) || 1;
  const dirX = dx / dLen;
  const dirZ = dz / dLen;
  const rightX = -dirZ;
  const rightZ = dirX;

  const cx = ax + dx * f;
  const cz = az + dz * f;

  const edgeIdx = route.ptEdgeIndices[lo] ?? 0;
  const edgeW = route.edgeWidths[edgeIdx] ?? ART_W;
  const edgeId = route.edgeIds[edgeIdx] ?? 'E_ART_1';

  // Smooth lateral lane-offset clamping across width transitions (±3.0m window, zero allocation)
  const localMax = Math.max(0.12, edgeW * 0.5 - TRUCK_HALF_WIDTH - ROAD_CURB_MARGIN);
  let clampedSum = Math.max(-localMax, Math.min(localMax, laneOffset)) * 2.0;
  let weightSum = 2.0;

  for (let step = 1; step <= 4; step++) {
    const pBack = lo - step;
    if (pBack >= 0 && s - cum[pBack] <= 3.0) {
      const bW = route.edgeWidths[route.ptEdgeIndices[pBack] ?? edgeIdx] ?? edgeW;
      const bMax = Math.max(0.12, bW * 0.5 - TRUCK_HALF_WIDTH - ROAD_CURB_MARGIN);
      const w = Math.max(0, 1.0 - (s - cum[pBack]) / 3.0);
      clampedSum += Math.max(-bMax, Math.min(bMax, laneOffset)) * w;
      weightSum += w;
    }
    const pFwd = hi + step - 1;
    if (pFwd < n && cum[pFwd] - s <= 3.0) {
      const fW = route.edgeWidths[route.ptEdgeIndices[pFwd] ?? edgeIdx] ?? edgeW;
      const fMax = Math.max(0.12, fW * 0.5 - TRUCK_HALF_WIDTH - ROAD_CURB_MARGIN);
      const w = Math.max(0, 1.0 - (cum[pFwd] - s) / 3.0);
      clampedSum += Math.max(-fMax, Math.min(fMax, laneOffset)) * w;
      weightSum += w;
    }
  }
  const smoothedOffset = clampedSum / weightSum;
  // Never exceed current edge's strict physical curb bound even mid-taper
  const effOffset = Math.max(-localMax, Math.min(localMax, smoothedOffset));

  const wx = cx + rightX * effOffset;
  const wz = cz + rightZ * effOffset;

  target.x = wx;
  target.z = wz;
  target.y = getRoadOrBridgeDeckY(wx, wz);
  target.dirX = dirX;
  target.dirZ = dirZ;
  target.rightX = rightX;
  target.rightZ = rightZ;
  target.yaw = Math.atan2(dirX, dirZ);
  target.edgeId = edgeId;
  target.edgeWidth = edgeW;
  return target;
}

/** Canonical lane offset math for exact Right-Lane, Left-Lane & Centerline guides */
export function getCanonicalEdgeLaneOffsets(edge: RoadEdge): {
  center: number;
  rightLanes: number[];
  leftLanes: number[];
} {
  const w = edge.width;
  if (edge.kind === 'ARTERIAL') {
    const median = 0.8;
    const cw = Math.max(1.8, (w - median) * 0.5);
    return {
      center: 0,
      rightLanes: [median * 0.5 + cw * 0.25, median * 0.5 + cw * 0.75],
      leftLanes: [-(median * 0.5 + cw * 0.25), -(median * 0.5 + cw * 0.75)],
    };
  }
  if (edge.kind === 'CITY_HIGHWAY') {
    const median = 0.8;
    const cw = Math.max(1.8, (w - median) * 0.5);
    return {
      center: 0,
      rightLanes: [median * 0.5 + cw * 0.5],
      leftLanes: [-(median * 0.5 + cw * 0.5)],
    };
  }
  return {
    center: 0,
    rightLanes: [w * 0.25],
    leftLanes: [-w * 0.25],
  };
}

/**
 * Exact concentric circular arc & straight-segment polyline builder:
 * Right-hand lane curves at R_lane = R - sign * offset (inside right turns, outside left turns)
 * with <= 0.5u (1.0m scaled) arc sampling and ZERO CatmullRom bowing.
 */
export function buildOffsetRoutePolyline(
  route: RoutePath,
  laneOffset = 2.1,
  y = ROAD_MARKING_Y + 0.016
): [number, number, number][] {
  if (route.segments.length === 0) {
    const pose = sampleRoutePose(route, 0, laneOffset);
    return [[pose.x, Math.max(y, pose.y + 0.018), pose.z]];
  }

  const out: [number, number, number][] = [];
  const pushUnique = (x: number, z: number) => {
    const deckY = Math.max(y, getRoadOrBridgeDeckY(x, z) + 0.018);
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(x - prev[0], z - prev[2]) > 0.08) {
      out.push([x, deckY, z]);
    }
  };

  let cumCursor = 0;
  for (let sIdx = 0; sIdx < route.segments.length; sIdx++) {
    const seg = route.segments[sIdx];
    const midS = Math.min(route.totalLength, cumCursor + seg.length * 0.5);
    let lo = 0;
    while (lo + 1 < route.cumLens.length && route.cumLens[lo + 1] <= midS) lo++;
    const edgeIdx = route.ptEdgeIndices[lo] ?? 0;
    const edgeW = route.edgeWidths[edgeIdx] ?? ART_W;
    const maxLaneOffset = Math.max(0.12, edgeW * 0.5 - TRUCK_HALF_WIDTH - ROAD_CURB_MARGIN);
    const effOff =
      laneOffset === 0
        ? 0
        : Math.max(-maxLaneOffset, Math.min(maxLaneOffset, laneOffset));

    if (
      seg.kind === 'ARC' &&
      seg.cx !== undefined &&
      seg.cz !== undefined &&
      seg.radius !== undefined &&
      seg.startAngle !== undefined &&
      seg.turnAngle !== undefined &&
      seg.sign !== undefined
    ) {
      const rLane = Math.max(0.45, seg.radius - seg.sign * effOff);
      const arcLen = rLane * seg.turnAngle;
      const steps = Math.max(4, Math.ceil(arcLen / 0.45));
      for (let k = 0; k <= steps; k++) {
        const theta = seg.startAngle + seg.sign * seg.turnAngle * (k / steps);
        pushUnique(seg.cx + Math.cos(theta) * rLane, seg.cz + Math.sin(theta) * rLane);
      }
    } else if (seg.pts.length >= 2) {
      const ax = seg.pts[0][0];
      const az = seg.pts[0][1];
      const bx = seg.pts[seg.pts.length - 1][0];
      const bz = seg.pts[seg.pts.length - 1][1];
      const len = Math.hypot(bx - ax, bz - az) || 1;
      const rx = -(bz - az) / len;
      const rz = (bx - ax) / len;
      const steps = Math.max(1, Math.ceil(len / 1.0));
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        pushUnique(ax + (bx - ax) * t + rx * effOff, az + (bz - az) * t + rz * effOff);
      }
    }
    cumCursor += seg.length;
  }

  return out;
}

export interface AlignedLaneGuide {
  kind: 'CENTER' | 'RIGHT' | 'LEFT';
  pts: [number, number, number][];
}

/**
 * Generates exact road-aligned Left / Center / Right guide polylines for every corridor
 * strictly using tangent circular corner arcs and concentric lane radii.
 */
export function buildAllAlignedLaneGuides(): AlignedLaneGuide[] {
  const guides: AlignedLaneGuide[] = [];
  const sampleRawOffset = (
    rawPts: [number, number][],
    radii: number[],
    offset: number,
    yExtra = 0.02
  ): [number, number, number][] => {
    const { segments } = buildTangentArcPath(rawPts, radii, 0.5);
    const out: [number, number, number][] = [];
    const pushPt = (x: number, z: number) => {
      const y = Math.max(ROAD_MARKING_Y + yExtra, getRoadOrBridgeDeckY(x, z) + yExtra);
      const prev = out[out.length - 1];
      if (!prev || Math.hypot(x - prev[0], z - prev[2]) > 0.06) out.push([x, y, z]);
    };
    for (const seg of segments) {
      if (
        seg.kind === 'ARC' &&
        seg.cx !== undefined &&
        seg.cz !== undefined &&
        seg.radius !== undefined &&
        seg.startAngle !== undefined &&
        seg.turnAngle !== undefined &&
        seg.sign !== undefined
      ) {
        const rLane = Math.max(0.45, seg.radius - seg.sign * offset);
        const steps = Math.max(4, Math.ceil((rLane * seg.turnAngle) / 0.45));
        for (let k = 0; k <= steps; k++) {
          const theta = seg.startAngle + seg.sign * seg.turnAngle * (k / steps);
          pushPt(seg.cx + Math.cos(theta) * rLane, seg.cz + Math.sin(theta) * rLane);
        }
      } else if (seg.pts.length >= 2) {
        const ax = seg.pts[0][0];
        const az = seg.pts[0][1];
        const bx = seg.pts[seg.pts.length - 1][0];
        const bz = seg.pts[seg.pts.length - 1][1];
        const len = Math.hypot(bx - ax, bz - az) || 1;
        const rx = -(bz - az) / len;
        const rz = (bx - ax) / len;
        const steps = Math.max(1, Math.ceil(len / 1.2));
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          pushPt(ax + (bx - ax) * t + rx * offset, az + (bz - az) * t + rz * offset);
        }
      }
    }
    return out;
  };

  // 1. Divided 4-Lane Arterial + NH-4B Highway (Center + Inner/Outer Right & Left)
  const artSpine: [number, number][] = [
    [ARTERIAL_CENTER_X, -72.0],
    [ARTERIAL_CENTER_X, 96.0],
    [45.0, 114.0],
    [125.0, 178.0],
    [280.0, 265.0],
  ];
  const artRadii = [14, 14, 22, 22, 22];
  guides.push({ kind: 'CENTER', pts: sampleRawOffset(artSpine, artRadii, 0) });
  guides.push({ kind: 'RIGHT', pts: sampleRawOffset(artSpine, artRadii, 1.45) });
  guides.push({ kind: 'RIGHT', pts: sampleRawOffset(artSpine, artRadii, 3.45) });
  guides.push({ kind: 'LEFT', pts: sampleRawOffset(artSpine, artRadii, -1.45) });
  guides.push({ kind: 'LEFT', pts: sampleRawOffset(artSpine, artRadii, -3.45) });

  // 2. Open Yard Central Blvd & Cross-Alleys + Coastal Highway Loop
  const yardLoop: [number, number][] = [
    [-4.2, -72.0],
    [10.6, -72.0],
    [10.6, 96.0],
    [-4.2, 96.0],
    [-13.5, 112.5],
    [-20.5, 120.0],
    [BMCT_ROAD_AXES.causewayMainlandSplit[0], BMCT_ROAD_AXES.causewayMainlandSplit[1]],
    [bmctEntryPlaza[0], bmctEntryPlaza[1]],
    [bmctSpineN[0], bmctSpineN[1]],
    [bmctSpineS[0], bmctSpineS[1]],
  ];
  const yardRadii = [5.5, 5.5, 14.0, 14.0, 14.0, 8.0, 8.0, 5.5, 5.5, 5.5];
  guides.push({ kind: 'CENTER', pts: sampleRawOffset(yardLoop, yardRadii, 0) });
  guides.push({ kind: 'RIGHT', pts: sampleRawOffset(yardLoop, yardRadii, 1.15) });
  guides.push({ kind: 'LEFT', pts: sampleRawOffset(yardLoop, yardRadii, -1.15) });

  // 3. Warehouse Concrete Service Apron & Cross-Alleys (Center, Right, Left = +-W/4)
  const crossZ: { z: number; w: number }[] = [
    { z: -49.5, w: 3.2 },
    { z: -21.0, w: 3.2 },
    { z: 17.5, w: 3.6 },
    { z: 43.5, w: 3.4 },
    { z: 71.0, w: 3.6 },
  ];
  crossZ.forEach(({ z, w }) => {
    const pts: [number, number][] = [[-4.2, z], [ARTERIAL_CENTER_X, z]];
    guides.push({ kind: 'CENTER', pts: sampleRawOffset(pts, [5.5, 5.5], 0) });
    guides.push({ kind: 'RIGHT', pts: sampleRawOffset(pts, [5.5, 5.5], w * 0.25) });
    guides.push({ kind: 'LEFT', pts: sampleRawOffset(pts, [5.5, 5.5], -w * 0.25) });
  });

  // 4. BPCL Feeder Spur & BMCT Quayside + Internal Corridors
  const bpclSpur: [number, number][] = [
    [BMCT_ROAD_AXES.causewayMainlandSplit[0], BMCT_ROAD_AXES.causewayMainlandSplit[1]],
    [-46.5, 113.0],
    [-46.5, 105.0],
  ];
  guides.push({ kind: 'CENTER', pts: sampleRawOffset(bpclSpur, [5.5, 5.0, 5.0], 0) });
  guides.push({ kind: 'RIGHT', pts: sampleRawOffset(bpclSpur, [5.5, 5.0, 5.0], 1.1) });
  guides.push({ kind: 'LEFT', pts: sampleRawOffset(bpclSpur, [5.5, 5.0, 5.0], -1.1) });

  const bmctQuay: [number, number][] = [
    [bmctPerimNE[0], bmctPerimNE[1]],
    [bmctQuayN[0], bmctQuayN[1]],
    [bmctQuayS[0], bmctQuayS[1]],
    [bmctPerimSE[0], bmctPerimSE[1]],
    [bmctEntryPlaza[0], bmctEntryPlaza[1]],
  ];
  guides.push({ kind: 'CENTER', pts: sampleRawOffset(bmctQuay, [5.0, 5.0, 5.0, 5.0, 5.0], 0) });
  guides.push({ kind: 'RIGHT', pts: sampleRawOffset(bmctQuay, [5.0, 5.0, 5.0, 5.0, 5.0], 1.2) });
  guides.push({ kind: 'LEFT', pts: sampleRawOffset(bmctQuay, [5.0, 5.0, 5.0, 5.0, 5.0], -1.2) });

  return guides;
}
