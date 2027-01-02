import * as THREE from 'three';
import { CATEGORY_COLORS, type CargoCategory as StoreCargoCategory } from '../store/usePortStore';
import { WEATHER_PRESETS, type WeatherMode } from './weatherConfig';
import {
  containerMap,
  ensureLedgerInitialized,
  findNextEmptyTrainWagon,
  findNextWarehouseSlot,
  findNextYardDropSlot,
  getBlockCapacitySnapshot,
  getTrainLoadedCount,
  getYardBlockContainerCount,
  ledgerCategoryToStoreCategory,
  pickTopYardContainer,
  pickWarehouseContainer,
  releaseSlotReservation,
  reserveBestStorageSlot,
  setContainerState,
  shippingLineToPbrBrand,
  spawnInboundCityContainer,
  type ContainerEntity,
  type ReservedSlotRef,
  type WarehouseId,
  type YardBlockId,
} from './containerLedger';
import {
  bayLocks,
  getBayLock,
  acquireWarehouseDoorSlot,
  releaseWarehouseDoorSlot,
  liveFleetSummary,
  liveShipHandshake,
  liveStsStatus,
  liveTrainHandshake,
  liveWarehouseActivity,
  liveWarehouseScannerPulse,
  liveYardActivity,
  RMG_BAY_ZONES,
} from './handshakeState';
import {
  claimRebalanceTask,
  completeRebalanceTask,
} from './yardBalancer';
import { checkTruckObstacleCollision } from './obstacleRegistry';
import {
  BAY_ANCHORS,
  findLeastCongestedRailRoute,
  findRoute,
  findRouteFromCurrentEdge,
  RAIL_CONNECTOR_SPECS,
  ROAD_EDGES,
  ROAD_NODES,
  sampleRoutePose,
  type RoutePath,
  type RoutePose,
} from './roadGraph';
import {
  evaluateAheadGeometry,
  getRightOfWayPriority,
  getZoneMaxSpeed,
  type TurnSignalSide,
} from './vehicleSignals';

const EDGE_KIND_MAP = new Map(ROAD_EDGES.map((e) => [e.id, e.kind]));

export type TruckMissionKind =
  | 'SHIP_TO_STORAGE'
  | 'STORAGE_TO_SHIP'
  | 'STORAGE_TO_TRAIN'
  | 'STORAGE_TO_CITY'
  | 'REBALANCE_SHUTTLE';

export type WhDockSubPhase =
  | 'NONE'
  | 'DRIVE_IN_FORWARD'
  | 'STOP_BEFORE_REVERSE'
  | 'REVERSE_INTO_BAY'
  | 'BAY_SERVICE_STOP'
  | 'DRIVE_OUT_FORWARD';

export type TruckDutyState = 'ACTIVE' | 'IDLE' | 'COMPLETED' | 'UNASSIGNED';

export type TruckSimPhase =
  | 'DRIVING_TO_SOURCE'
  | 'QUEUED_AT_SOURCE'
  | 'STOPPED_AT_SOURCE'
  | 'DRIVING_TO_DEST'
  | 'QUEUED_FOR_TRAIN'
  | 'QUEUED_AT_DEST'
  | 'STOPPED_AT_DEST'
  | 'EXITING_RAIL_THROAT';

export type TruckStatusStage =
  | 'STAGED_IDLE'
  | 'EN_ROUTE_PICKUP'
  | 'QUEUED_BRIDGE_GATE'
  | 'STOPPED_AT_BAY'
  | 'LOADING'
  | 'EN_ROUTE_DROPOFF'
  | 'UNLOADING'
  | 'RETURNING';

export type TruckTargetZone = 'BMCT' | 'MAIN_YARD' | 'WAREHOUSE' | 'RAIL' | 'NH4B_CITY';

export interface TruckAgent {
  index: number;
  truckId: string;
  cabNumber: string;
  mission: TruckMissionKind;
  dutyState: TruckDutyState;
  status: TruckStatusStage;
  targetZone: TruckTargetZone;
  assignedCraneId: string | null;
  dutyLabel: string;
  phase: TruckSimPhase;
  currNodeId: string;
  currentEdgeId: string;
  sourceBayId: string;
  destBayId: string;
  reservedBayId: string | null;
  reservedSlotRef: ReservedSlotRef | null;
  assignedRouteId: string;
  laneOffset: number;
  activeRoute: RoutePath;
  routeVersion: number;
  s: number;
  speed: number;
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirZ: number;
  yaw: number;
  wheelPhase: number;
  yielding: boolean;
  blockedSeconds: number;
  containerId: string | null;
  containerColorHex: string;
  category: StoreCargoCategory;
  loaderTimer: number;
  idleWaitTimer: number;
  whBayDoorIdx: number;
  whDockSubPhase: WhDockSubPhase;
  whManeuverTimer: number;
  whOriginX: number;
  whOriginZ: number;
  whStageX: number;
  whStageZ: number;
  whStageYaw: number;
  whNextRole: 'TO_DEST' | 'NEXT_MISSION';
  trailerYaw: number;
  brakeLightOn: boolean;
  reverseLightOn: boolean;
  hazardBlinkOn: boolean;
  turnSignal: TurnSignalSide;
  rebalanceTaskId: string | null;
  poseScratch: RoutePose;
  splinePts: [number, number, number][];
}

const WH_BAY_Z_OFFSETS = [-6.0, -3.6, 1.2, 3.6, 6.0] as const;
const WH_DOOR_WORLD_Z: Record<string, number> = {
  'WH-01': -60,
  'WH-02': -32,
  'WH-03': -4,
  'WH-04': 24,
  'WH-05': 52,
};

const YARD_SOURCE_IDS: ('BLOCK-A' | 'BLOCK-B' | 'BLOCK-C' | 'BLOCK-D')[] = [
  'BLOCK-A',
  'BLOCK-B',
  'BLOCK-C',
  'BLOCK-D',
];
const BMCT_YARD_IDS: ('BMCT-W1' | 'BMCT-W2' | 'BMCT-E1' | 'BMCT-E2')[] = [
  'BMCT-W1',
  'BMCT-W2',
  'BMCT-E1',
  'BMCT-E2',
];
const ALL_YARD_IDS: YardBlockId[] = [
  ...YARD_SOURCE_IDS,
  ...BMCT_YARD_IDS,
  'SEZ-E1',
  'SEZ-E2',
  'SEZ-E3',
  'SEZ-E4',
];
const SEZ_SOURCE_IDS: YardBlockId[] = ['SEZ-E1', 'SEZ-E2', 'SEZ-E3', 'SEZ-E4'];
const WH_SOURCE_IDS: WarehouseId[] = ['WH-01', 'WH-02', 'WH-03', 'WH-04', 'WH-05'];

const ALL_STS_CRANES: { craneId: string; dockId: string; mode: 'IMPORT' | 'EXPORT' }[] = [
  { craneId: 'STS-01', dockId: 'DOCK-01', mode: 'IMPORT' },
  { craneId: 'STS-02', dockId: 'DOCK-01', mode: 'IMPORT' },
  { craneId: 'STS-03', dockId: 'DOCK-02', mode: 'EXPORT' },
  { craneId: 'STS-04', dockId: 'DOCK-02', mode: 'IMPORT' },
  { craneId: 'STS-05', dockId: 'DOCK-03', mode: 'EXPORT' },
  { craneId: 'STS-06', dockId: 'DOCK-03', mode: 'IMPORT' },
  { craneId: 'STS-07', dockId: 'DOCK-04', mode: 'IMPORT' },
  { craneId: 'STS-08', dockId: 'DOCK-05', mode: 'IMPORT' },
  { craneId: 'STS-09', dockId: 'DOCK-06', mode: 'IMPORT' },
  { craneId: 'BMCT-STS-01', dockId: 'BMCT-A', mode: 'IMPORT' },
  { craneId: 'BMCT-STS-02', dockId: 'BMCT-A', mode: 'EXPORT' },
  { craneId: 'BMCT-STS-03', dockId: 'BMCT-B', mode: 'IMPORT' },
  { craneId: 'BMCT-STS-04', dockId: 'BMCT-B', mode: 'IMPORT' },
];

const CRANE_TO_DOCK: Record<string, string> = {};
ALL_STS_CRANES.forEach((c) => {
  CRANE_TO_DOCK[c.craneId] = c.dockId;
});

function isStsBayReady(bayId: string): boolean {
  const st = liveStsStatus.get(bayId)?.state;
  if (st === 'MAINT' || st === 'STORM HOLD') return false;
  const dockId = CRANE_TO_DOCK[bayId];
  if (!dockId) return false;
  if (dockId === 'BMCT-A' || dockId === 'BMCT-B') return true;
  for (const sh of liveShipHandshake.values()) {
    if (sh.dockId === dockId && sh.navState === 'BERTHED_READY') return true;
  }
  return false;
}

function pickBalancedRailBay(): string | null {
  const readyZones = RMG_BAY_ZONES.filter((z) => {
    const tr = liveTrainHandshake.get(z.assignedTrainId);
    if (!tr || tr.status !== 'PARKED_READY' || !tr.isSeeded) return false;
    if (findNextEmptyTrainWagon(z.assignedTrainId) < 0) return false;
    const loaded = getTrainLoadedCount(z.assignedTrainId);
    let inbound = 0;
    for (let k = 0; k < truckAgents.length; k++) {
      const tk = truckAgents[k];
      if (tk.destBayId === z.bayId || tk.reservedBayId === z.bayId) inbound++;
    }
    return loaded + inbound < 16;
  });
  const pool =
    readyZones.length > 0
      ? readyZones
      : RMG_BAY_ZONES.filter((z) => {
          const tr = liveTrainHandshake.get(z.assignedTrainId);
          return tr && tr.status === 'PARKED_READY' && tr.isSeeded && findNextEmptyTrainWagon(z.assignedTrainId) >= 0;
        });
  if (pool.length === 0) return null;
  // Pick RMG bay serving the rail bay/train with fewest active inbound trucks (fair round-robin)
  let bestZone = pool[0];
  let bestLoad = Infinity;
  for (let i = 0; i < pool.length; i++) {
    const z = pool[i];
    let assigned = 0;
    for (let k = 0; k < truckAgents.length; k++) {
      if (truckAgents[k].destBayId === z.bayId || truckAgents[k].reservedBayId === z.bayId) assigned++;
    }
    if (assigned < bestLoad) {
      bestLoad = assigned;
      bestZone = z;
    }
  }
  return bestZone.bayId;
}

function pickBestRailBay(seed: number): string | null {
  void seed;
  return pickBalancedRailBay();
}

function pickLeastServedWarehouse(seed: number): WarehouseId {
  let best: WarehouseId = WH_SOURCE_IDS[seed % WH_SOURCE_IDS.length];
  let minLoad = Infinity;
  for (let i = 0; i < WH_SOURCE_IDS.length; i++) {
    const wh = WH_SOURCE_IDS[(seed + i) % WH_SOURCE_IDS.length];
    let count = 0;
    for (let k = 0; k < truckAgents.length; k++) {
      if (truckAgents[k].sourceBayId === wh || truckAgents[k].destBayId === wh) count++;
    }
    if (count < minLoad) {
      minLoad = count;
      best = wh;
    }
  }
  return best;
}

function pickLeastServedYardBlock(seed: number): YardBlockId {
  let best: YardBlockId = YARD_SOURCE_IDS[seed % YARD_SOURCE_IDS.length];
  let minLoad = Infinity;
  for (let i = 0; i < YARD_SOURCE_IDS.length; i++) {
    const yId = YARD_SOURCE_IDS[(seed + i) % YARD_SOURCE_IDS.length];
    let count = 0;
    for (let k = 0; k < truckAgents.length; k++) {
      if (truckAgents[k].sourceBayId === yId || truckAgents[k].destBayId === yId) count++;
    }
    if (count < minLoad) {
      minLoad = count;
      best = yId;
    }
  }
  return best;
}

function getZoneForBay(bayId: string): TruckTargetZone {
  if (bayId.startsWith('BMCT')) return 'BMCT';
  if (bayId.startsWith('WH-')) return 'WAREHOUSE';
  if (bayId.startsWith('SEZ-') || bayId.startsWith('CFS-')) return 'WAREHOUSE';
  if (bayId.startsWith('BAY-')) return 'RAIL';
  if (bayId.startsWith('CITY')) return 'NH4B_CITY';
  if (bayId === 'STS-09') return 'BMCT';
  if (bayId.startsWith('STS-')) return 'BMCT';
  return 'MAIN_YARD';
}

function isTruckOnBmctIsland(a: TruckAgent): boolean {
  return (
    a.currentEdgeId === 'E_BR_BMCT_CAUSEWAY' ||
    a.currentEdgeId.startsWith('E_BMCT_') ||
    (a.currNodeId.startsWith('BMCT_') && a.currNodeId !== 'BMCT_THROAT' && a.currNodeId !== 'BMCT_MAINLAND_SPLIT')
  );
}

function pickLowestYardBlock(): 'BLOCK-A' | 'BLOCK-B' | 'BLOCK-C' | 'BLOCK-D' {
  let best: 'BLOCK-A' | 'BLOCK-B' | 'BLOCK-C' | 'BLOCK-D' = 'BLOCK-A';
  let minCount = Infinity;
  for (const id of YARD_SOURCE_IDS) {
    const c = getYardBlockContainerCount(id);
    if (c < minCount) {
      minCount = c;
      best = id;
    }
  }
  return best;
}

function routeDestByCategory(
  c: ContainerEntity,
  railPriority: boolean,
  seed: number,
  truckId: string,
  sourceBayId?: string
): { destBayId: string; slotRef: ReservedSlotRef | null } {
  if (railPriority || c.category === 'RAIL_EXPRESS') {
    const railBay = pickBestRailBay(seed);
    if (railBay) return { destBayId: railBay, slotRef: null };
  }
  const preferredBmct =
    sourceBayId && sourceBayId.startsWith('BMCT-STS')
      ? BMCT_YARD_IDS[seed % BMCT_YARD_IDS.length]
      : undefined;
  const slotRef = reserveBestStorageSlot(c.category, truckId, preferredBmct);
  return { destBayId: slotRef.blockId, slotRef };
}

function countTrucksPerRailConnector(): Record<string, number> {
  const counts: Record<string, number> = {
    RAIL_CONN_1: 0,
    RAIL_CONN_2: 0,
    RAIL_CONN_3: 0,
    RAIL_CONN_4: 0,
    RAIL_CONN_5: 0,
  };
  for (let k = 0; k < truckAgents.length; k++) {
    const eid = truckAgents[k].currentEdgeId;
    if (!eid.startsWith('E_RCONN_')) continue;
    for (const spec of RAIL_CONNECTOR_SPECS) {
      if (eid.startsWith(spec.edgePrefix)) {
        counts[spec.id] = (counts[spec.id] ?? 0) + 1;
        break;
      }
    }
  }
  return counts;
}

function assignRouteFresh(agent: TruckAgent, fromNodeId: string, toNodeId: string) {
  const isRailPath = toNodeId.startsWith('RAIL_') || fromNodeId.startsWith('RAIL_');
  const preferOuterExit = fromNodeId.startsWith('RAIL_') && !toNodeId.startsWith('RAIL_');
  agent.activeRoute = isRailPath
    ? findLeastCongestedRailRoute(fromNodeId, toNodeId, countTrucksPerRailConnector(), preferOuterExit)
    : findRoute(fromNodeId, toNodeId);
  agent.s = 0;
  agent.routeVersion += 1;
  agent.assignedRouteId = `${fromNodeId}→${toNodeId}`;
  agent.targetZone = getZoneForBay(agent.phase === 'DRIVING_TO_DEST' ? agent.destBayId : agent.sourceBayId);
  agent.splinePts = [];
}

function assignRouteFromCurrent(agent: TruckAgent, toNodeId: string) {
  if (toNodeId.startsWith('RAIL_') && (!agent.activeRoute || agent.s >= agent.activeRoute.totalLength - 0.6)) {
    assignRouteFresh(agent, agent.currNodeId, toNodeId);
    return;
  }
  agent.activeRoute = findRouteFromCurrentEdge(
    agent.activeRoute,
    agent.s,
    agent.currNodeId,
    toNodeId
  );
  agent.s = 0;
  agent.routeVersion += 1;
  agent.assignedRouteId = `${agent.currNodeId}→${toNodeId}`;
  agent.targetZone = getZoneForBay(agent.phase === 'DRIVING_TO_DEST' ? agent.destBayId : agent.sourceBayId);
  agent.splinePts = [];
}

const SMOOTH = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

export const TRUCK_COUNT = 44;

interface TruckMetaSpec {
  id: string;
  cab: string;
  mission: TruckMissionKind;
  assignedCraneId: string | null;
}

const TRUCK_BASE_META: TruckMetaSpec[] = (() => {
  const list: TruckMetaSpec[] = [];
  // 26 dedicated dock-shuttle trucks (exactly 2 per STS crane across all 13 STS cranes)
  for (let cIdx = 0; cIdx < ALL_STS_CRANES.length; cIdx++) {
    const spec = ALL_STS_CRANES[cIdx];
    const mission: TruckMissionKind = spec.mode === 'EXPORT' ? 'STORAGE_TO_SHIP' : 'SHIP_TO_STORAGE';
    for (let slot = 0; slot < 2; slot++) {
      const n = 301 + list.length;
      list.push({
        id: `ITV-${n}`,
        cab: String(n),
        mission,
        assignedCraneId: spec.craneId,
      });
    }
  }
  // 10 Storage <-> Rail shuttles (ITV-327..336)
  for (let r = 0; r < 10; r++) {
    const n = 301 + list.length;
    list.push({
      id: `ITV-${n}`,
      cab: String(n),
      mission: 'STORAGE_TO_TRAIN',
      assignedCraneId: null,
    });
  }
  // 8 Storage <-> NH-4B City Highway trucks (ITV-337..344)
  for (let k = 0; k < 8; k++) {
    const n = 301 + list.length;
    list.push({
      id: `ITV-${n}`,
      cab: String(n),
      mission: 'STORAGE_TO_CITY',
      assignedCraneId: null,
    });
  }
  return list;
})();

export const truckAgents: TruckAgent[] = [];

function assignMissionForAgent(
  agent: TruckAgent,
  railPriority: boolean,
  seedTick: number,
  useCurrentEdge = true
) {
  const idx = agent.index;
  const routeFn = useCurrentEdge ? assignRouteFromCurrent : assignRouteFresh;

  if (agent.mission === 'SHIP_TO_STORAGE') {
    const craneId =
      agent.assignedCraneId && isStsBayReady(agent.assignedCraneId)
        ? agent.assignedCraneId
        : (ALL_STS_CRANES.find((c) => c.mode === 'IMPORT' && isStsBayReady(c.craneId))?.craneId ?? 'BMCT-STS-01');
    const dockId = CRANE_TO_DOCK[craneId] ?? 'DOCK-01';
    const bay = BAY_ANCHORS[craneId];
    agent.assignedCraneId = craneId;
    agent.sourceBayId = craneId;
    agent.destBayId = 'BLOCK-A';
    agent.dutyState = 'ACTIVE';
    agent.dutyLabel = `${dockId} · ${craneId} IMPORT`;
    agent.phase = 'DRIVING_TO_SOURCE';
    routeFn(agent, bay.nodeId, bay.nodeId);
  } else if (agent.mission === 'STORAGE_TO_SHIP') {
    const craneId =
      agent.assignedCraneId && isStsBayReady(agent.assignedCraneId)
        ? agent.assignedCraneId
        : (ALL_STS_CRANES.find((c) => c.mode === 'EXPORT' && isStsBayReady(c.craneId))?.craneId ?? 'BMCT-STS-02');
    const dockId = CRANE_TO_DOCK[craneId] ?? 'DOCK-02';
    const useBmctYard = craneId.startsWith('BMCT') && (idx + seedTick) % 3 !== 0;
    const useSezExport = !useBmctYard && (idx + seedTick) % 4 === 1;
    const useWh = !useBmctYard && !useSezExport && idx % 2 === 0;
    const srcId = useBmctYard
      ? BMCT_YARD_IDS[(idx + seedTick) % BMCT_YARD_IDS.length]
      : useSezExport
        ? SEZ_SOURCE_IDS[(idx + seedTick) % SEZ_SOURCE_IDS.length]
        : useWh
          ? pickLeastServedWarehouse(idx + seedTick)
          : pickLeastServedYardBlock(idx + seedTick);
    agent.assignedCraneId = craneId;
    agent.sourceBayId = srcId;
    agent.destBayId = craneId;
    agent.dutyState = 'ACTIVE';
    agent.status = 'EN_ROUTE_PICKUP';
    agent.dutyLabel = `${dockId} · ${craneId} EXPORT`;
    agent.phase = 'DRIVING_TO_SOURCE';
    routeAgentToBay(agent, getTargetNodeForBay(srcId), useCurrentEdge);
  } else if (agent.mission === 'STORAGE_TO_TRAIN') {
    const srcId =
      (idx + seedTick) % 5 === 2
        ? SEZ_SOURCE_IDS[(idx + seedTick) % SEZ_SOURCE_IDS.length]
        : idx % 2 === 0
          ? pickLeastServedYardBlock(idx + seedTick)
          : pickLeastServedWarehouse(idx + seedTick);
    const railBayId = pickBestRailBay(idx + seedTick) ?? 'BAY-01';
    const zone = RMG_BAY_ZONES.find((z) => z.bayId === railBayId);
    agent.assignedCraneId = null;
    agent.sourceBayId = srcId;
    agent.destBayId = railBayId;
    agent.dutyState = 'ACTIVE';
    agent.dutyLabel = `${srcId} → ${zone?.assignedTrainId ?? 'TRAIN-01'}`;
    agent.phase = 'DRIVING_TO_SOURCE';
    routeAgentToBay(agent, getTargetNodeForBay(srcId), useCurrentEdge);
  } else if (agent.mission === 'REBALANCE_SHUTTLE') {
    const task = claimRebalanceTask('TRUCK_SHUTTLE', agent.truckId);
    if (task) {
      agent.rebalanceTaskId = task.id;
      agent.assignedCraneId = null;
      agent.sourceBayId = task.donorBlock;
      agent.destBayId = task.receiverBlock;
      agent.dutyState = 'ACTIVE';
      agent.dutyLabel = `REBAL ${task.donorBlock} → ${task.receiverBlock}`;
      agent.phase = 'DRIVING_TO_SOURCE';
      routeAgentToBay(agent, getTargetNodeForBay(task.donorBlock), useCurrentEdge);
    } else {
      agent.mission = 'STORAGE_TO_CITY';
      const srcId = pickLeastServedWarehouse(idx + seedTick);
      agent.assignedCraneId = null;
      agent.sourceBayId = srcId;
      agent.destBayId = 'CITY_EXIT';
      agent.dutyState = 'ACTIVE';
      agent.dutyLabel = `${srcId} → NH-4B CITY`;
      agent.phase = 'DRIVING_TO_SOURCE';
      routeAgentToBay(agent, getTargetNodeForBay(srcId), useCurrentEdge);
    }
  } else {
    const srcId =
      (idx + seedTick) % 4 === 3
        ? SEZ_SOURCE_IDS[(idx + seedTick) % SEZ_SOURCE_IDS.length]
        : idx % 2 === 1
          ? pickLeastServedWarehouse(idx + seedTick)
          : pickLeastServedYardBlock(idx + seedTick);
    agent.assignedCraneId = null;
    agent.sourceBayId = srcId;
    agent.destBayId = 'CITY_EXIT';
    agent.dutyState = 'ACTIVE';
    agent.dutyLabel = `${srcId} → NH-4B CITY`;
    agent.phase = 'DRIVING_TO_SOURCE';
    routeAgentToBay(agent, getTargetNodeForBay(srcId), useCurrentEdge);
  }
  void railPriority;
  void routeFn;
}

function assignRouteSafe(agent: TruckAgent, targetNodeId: string, useCurrentEdge: boolean) {
  if (useCurrentEdge) assignRouteFromCurrent(agent, targetNodeId);
  else assignRouteFresh(agent, agent.currNodeId, targetNodeId);
}

// Route to Warehouse Bay, sending WH-05 inbound through WH05_SCANNER drive-through arch
function getTargetNodeForBay(bayId: string): string {
  if (bayId === 'WH-05') return 'WH_05_BAY';
  return BAY_ANCHORS[bayId]?.nodeId ?? 'ART_18';
}

function routeAgentToBay(agent: TruckAgent, targetNodeId: string, useCurrentEdge: boolean) {
  if (targetNodeId === 'WH_05_BAY') {
    // Route smoothly through WH05_SCANNER (44.8, 60.2) -> WH_05_BAY
    const viaNode = agent.currNodeId === 'WH_05_BAY' ? 'WH_05_BAY' : 'WH05_SCANNER';
    if (viaNode === 'WH05_SCANNER') {
      const scanLeg = useCurrentEdge
        ? findRouteFromCurrentEdge(agent.activeRoute, agent.s, agent.currNodeId, 'WH05_SCANNER')
        : findRoute(agent.currNodeId, 'WH05_SCANNER');
      const finalLeg = findRoute('WH05_SCANNER', 'WH_05_BAY');
      const pts = [...scanLeg.pts, ...finalLeg.pts.slice(1)];
      const cumLens: number[] = [0];
      let acc = 0;
      for (let i = 1; i < pts.length; i++) {
        acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        cumLens.push(acc);
      }
      const edgeIds = [...scanLeg.edgeIds, ...finalLeg.edgeIds];
      const edgeWidths = [...scanLeg.edgeWidths, ...finalLeg.edgeWidths];
      const ptEdgeIndices = [
        ...scanLeg.ptEdgeIndices,
        ...finalLeg.ptEdgeIndices.slice(1).map((ix) => ix + scanLeg.edgeIds.length),
      ];
      agent.activeRoute = {
        nodeIds: [...scanLeg.nodeIds, ...finalLeg.nodeIds.slice(1)],
        pts,
        cumLens,
        totalLength: Math.max(0.01, acc),
        segments: [...scanLeg.segments, ...finalLeg.segments],
        edgeIds,
        edgeWidths,
        ptEdgeIndices,
      };
      agent.s = 0;
      agent.routeVersion += 1;
      agent.assignedRouteId = `${agent.currNodeId}→WH05_SCAN→WH_05`;
      agent.targetZone = 'WAREHOUSE';
      agent.splinePts = [];
      return;
    }
  }
  assignRouteSafe(agent, targetNodeId, useCurrentEdge);
}

let trucksInitialized = false;
export function ensureTrucksInitialized() {
  if (trucksInitialized) return;
  trucksInitialized = true;
  ensureLedgerInitialized();

  const startNodes = [
    'ART_N49', 'ART_N21', 'ART_18', 'ART_43', 'ART_71',
    'YRD_N49', 'YRD_N21', 'YRD_18', 'YRD_43', 'YRD_71',
    'SVC_WH01', 'SVC_WH02', 'SVC_WH03', 'SVC_WH04', 'SVC_WH05',
    'CST_N49', 'CST_N21', 'CST_18', 'CST_43', 'CST_71',
  ];

  TRUCK_BASE_META.forEach((meta, i) => {
    const startNode = startNodes[i % startNodes.length];
    const node = ROAD_NODES[startNode];
    const initRoute = findRoute(startNode, 'ART_18');
    const agent: TruckAgent = {
      index: i,
      truckId: meta.id,
      cabNumber: meta.cab,
      mission: meta.mission,
      dutyState: 'ACTIVE',
      status: 'EN_ROUTE_PICKUP',
      targetZone: meta.assignedCraneId?.startsWith('BMCT') ? 'BMCT' : 'MAIN_YARD',
      assignedCraneId: meta.assignedCraneId,
      dutyLabel: meta.assignedCraneId ? `${CRANE_TO_DOCK[meta.assignedCraneId]} · ${meta.assignedCraneId}` : 'PORT FLEET',
      phase: 'DRIVING_TO_SOURCE',
      currNodeId: startNode,
      currentEdgeId: 'E_ART_1',
      sourceBayId: meta.assignedCraneId ?? 'BLOCK-A',
      destBayId: 'BLOCK-A',
      reservedBayId: null,
      reservedSlotRef: null,
      assignedRouteId: `${startNode}→ART_18`,
      laneOffset: i % 2 === 0 ? 1.55 : 2.95,
      activeRoute: initRoute,
      routeVersion: 1,
      s: 0,
      speed: 0,
      x: node.x,
      y: 0.555,
      z: node.z,
      dirX: 0,
      dirZ: 1,
      yaw: 0,
      wheelPhase: 0,
      yielding: false,
      blockedSeconds: 0,
      containerId: null,
      containerColorHex: '#9b3a2e',
      category: 'General Dry',
      loaderTimer: 0,
      idleWaitTimer: 0,
      whBayDoorIdx: -1,
      whDockSubPhase: 'NONE',
      whManeuverTimer: 0,
      whOriginX: node.x,
      whOriginZ: node.z,
      whStageX: node.x,
      whStageZ: node.z,
      whStageYaw: 0,
      whNextRole: 'NEXT_MISSION',
      trailerYaw: 0,
      brakeLightOn: false,
      reverseLightOn: false,
      hazardBlinkOn: false,
      turnSignal: 'NONE',
      rebalanceTaskId: null,
      poseScratch: {
        x: node.x,
        y: 0.555,
        z: node.z,
        yaw: 0,
        dirX: 0,
        dirZ: 1,
        rightX: -1,
        rightZ: 0,
        edgeId: 'E_ART_1',
        edgeWidth: 9.0,
      },
      splinePts: [],
    };

    // Assign real mission from startNode without calling assignRouteFromCurrent on dummy route
    if (agent.mission === 'SHIP_TO_STORAGE' && meta.assignedCraneId) {
      const bay = BAY_ANCHORS[meta.assignedCraneId];
      agent.sourceBayId = meta.assignedCraneId;
      agent.destBayId = meta.assignedCraneId.startsWith('BMCT') ? BMCT_YARD_IDS[i % BMCT_YARD_IDS.length] : 'BLOCK-A';
      agent.dutyLabel = `${CRANE_TO_DOCK[meta.assignedCraneId]} · ${meta.assignedCraneId} IMPORT`;
      assignRouteFresh(agent, startNode, bay.nodeId);
    } else if (agent.mission === 'STORAGE_TO_SHIP' && meta.assignedCraneId) {
      const srcId =
        meta.assignedCraneId.startsWith('BMCT') && i % 2 === 1
          ? BMCT_YARD_IDS[i % BMCT_YARD_IDS.length]
          : i % 2 === 0
            ? WH_SOURCE_IDS[i % WH_SOURCE_IDS.length]
            : YARD_SOURCE_IDS[i % YARD_SOURCE_IDS.length];
      const bay = BAY_ANCHORS[srcId];
      agent.sourceBayId = srcId;
      agent.destBayId = meta.assignedCraneId;
      agent.dutyLabel = `${CRANE_TO_DOCK[meta.assignedCraneId]} · ${meta.assignedCraneId} EXPORT`;
      assignRouteFresh(agent, startNode, bay.nodeId);
    } else {
      // Stagger some NH-4B/Rail pool trucks to start right outside each of WH-01..05 for active cycle from t=0
      if (i >= 34 && i < 39) {
        const whId = WH_SOURCE_IDS[i - 34];
        agent.mission = 'STORAGE_TO_CITY';
        agent.sourceBayId = whId;
        agent.destBayId = 'CITY_EXIT';
        agent.dutyLabel = `${whId} → NH-4B CITY`;
        assignRouteFresh(agent, startNode, getTargetNodeForBay(whId));
        agent.s = agent.activeRoute.totalLength * (0.58 + (i - 34) * 0.08);
      } else {
        const srcId = i % 2 === 0 ? YARD_SOURCE_IDS[i % YARD_SOURCE_IDS.length] : WH_SOURCE_IDS[i % WH_SOURCE_IDS.length];
        agent.sourceBayId = srcId;
        agent.destBayId = agent.mission === 'STORAGE_TO_TRAIN' ? (pickBestRailBay(i) ?? 'BAY-01') : 'CITY_EXIT';
        agent.dutyLabel = agent.mission === 'STORAGE_TO_TRAIN' ? `${srcId} → RAIL` : `${srcId} → NH-4B CITY`;
        routeAgentToBay(agent, getTargetNodeForBay(srcId), false);
      }
    }

    // Stagger pair positions along valid road edges so one truck reaches each crane/bay promptly;
    // keep BMCT island trucks within the bridge cap at t=0 by staging overflow on mainland approach
    const isBmctPair = meta.assignedCraneId?.startsWith('BMCT-STS');
    const staggerFrac =
      isBmctPair && i % 2 === 1
        ? 0.35
        : i < 26 && i % 2 === 0
          ? 0.72
          : ((i * 0.19) % 0.62) + 0.08;
    agent.s = Math.max(0, Math.min(agent.activeRoute.totalLength * 0.88, agent.activeRoute.totalLength * staggerFrac));
    sampleRoutePose(agent.activeRoute, agent.s, agent.laneOffset, agent.poseScratch);
    agent.x = agent.poseScratch.x;
    agent.y = agent.poseScratch.y;
    agent.z = agent.poseScratch.z;
    agent.dirX = agent.poseScratch.dirX;
    agent.dirZ = agent.poseScratch.dirZ;
    agent.yaw = agent.poseScratch.yaw;
    agent.currentEdgeId = agent.poseScratch.edgeId;
    truckAgents.push(agent);
  });
}

function isYardBay(bayId: string): bayId is YardBlockId {
  return (ALL_YARD_IDS as string[]).includes(bayId);
}

function executeLocalStoragePickup(agent: TruckAgent, bayId: string): ContainerEntity | null {
  if (isYardBay(bayId)) {
    const picked = pickTopYardContainer(bayId, agent.truckId);
    if (!picked) return null;
    setContainerState(picked.id, 'ON_TRUCK', { truckId: agent.truckId }, { clearReservation: true });
    liveYardActivity.set(bayId, {
      active: true,
      mode: 'PICK',
      containerColor: picked.colorHex,
      progress: 0,
    });
    return picked;
  }
  if (bayId === 'WH-01' || bayId === 'WH-02' || bayId === 'WH-03' || bayId === 'WH-04' || bayId === 'WH-05') {
    const picked = pickWarehouseContainer(bayId, agent.truckId);
    if (!picked) return null;
    setContainerState(picked.id, 'ON_TRUCK', { truckId: agent.truckId }, { clearReservation: true });
    liveWarehouseActivity.set(bayId, {
      active: true,
      mode: 'PICK',
      progress: 0,
      bayIndex: Math.max(0, agent.whBayDoorIdx),
    });
    return picked;
  }
  return null;
}

function executeLocalStorageDropoff(agent: TruckAgent, bayId: string) {
  if (!agent.containerId) return;
  if (isYardBay(bayId)) {
    const res = agent.reservedSlotRef;
    const slot =
      res && res.kind === 'YARD' && res.blockId === bayId && res.yardRow !== undefined && res.yardBay !== undefined && res.yardTier !== undefined
        ? {
            yardBlock: bayId,
            yardRow: res.yardRow,
            yardBay: res.yardBay,
            yardTier: res.yardTier,
          }
        : findNextYardDropSlot(bayId);
    setContainerState(agent.containerId, 'IN_YARD', slot, { clearReservation: true });
    liveYardActivity.set(bayId, {
      active: true,
      mode: 'DROP',
      containerColor: agent.containerColorHex,
      progress: 0,
    });
    agent.containerId = null;
    agent.reservedSlotRef = null;
    releaseSlotReservation(agent.truckId);
    return;
  }
  if (bayId === 'WH-01' || bayId === 'WH-02' || bayId === 'WH-03' || bayId === 'WH-04' || bayId === 'WH-05') {
    const res = agent.reservedSlotRef;
    const rackSlot =
      res && res.kind === 'WAREHOUSE' && res.blockId === bayId && res.rackSlot !== undefined
        ? res.rackSlot
        : findNextWarehouseSlot(bayId);
    setContainerState(
      agent.containerId,
      'IN_WAREHOUSE',
      { warehouseId: bayId, rackSlot },
      { clearReservation: true }
    );
    liveWarehouseActivity.set(bayId, {
      active: true,
      mode: 'DROP',
      progress: 0,
      bayIndex: Math.max(0, agent.whBayDoorIdx),
    });
    agent.containerId = null;
    agent.reservedSlotRef = null;
    releaseSlotReservation(agent.truckId);
  }
}

let dispatchAccumSec = 0;

/**
 * Continuous Idle-Truck Auto-Dispatcher (runs every 0.25s simulation time):
 * Ensures minimum 2 active trucks per BERTHED_READY STS crane, distributes rail/city trucks,
 * and eliminates IDLE/COMPLETED/UNASSIGNED starvation.
 */
export function assignIdleTrucksToDuty(railPriority: boolean) {
  const countsByCrane = new Map<string, number>();
  ALL_STS_CRANES.forEach((c) => countsByCrane.set(c.craneId, 0));

  for (let i = 0; i < truckAgents.length; i++) {
    const a = truckAgents[i];
    if (a.dutyState === 'ACTIVE' && a.assignedCraneId && countsByCrane.has(a.assignedCraneId)) {
      countsByCrane.set(a.assignedCraneId, (countsByCrane.get(a.assignedCraneId) ?? 0) + 1);
    }
  }

  // Priority 1: Equal quota distribution across ALL BERTHED_READY STS cranes (zero starvation)
  // First release empty waiting trucks from docks that have no BERTHED_READY ship
  for (let i = 0; i < truckAgents.length; i++) {
    const a = truckAgents[i];
    if (a.assignedCraneId && !isStsBayReady(a.assignedCraneId) && !a.containerId && a.whDockSubPhase === 'NONE') {
      a.assignedCraneId = null;
      a.dutyState = 'UNASSIGNED';
    }
  }
  const activeReadyCranes = ALL_STS_CRANES.filter((c) => isStsBayReady(c.craneId));
  // Distribute up to 26 dock shuttles equally across ready cranes using lowest assigned count
  let dockPoolTarget = Math.min(26, activeReadyCranes.length * 2);
  let assignedDockPool = 0;
  for (const c of activeReadyCranes) assignedDockPool += countsByCrane.get(c.craneId) ?? 0;

  while (assignedDockPool < dockPoolTarget && activeReadyCranes.length > 0) {
    // Pick most under-served crane (lowest assignedTrucks / 2 ratio)
    let bestCrane = activeReadyCranes[0];
    let minCnt = countsByCrane.get(bestCrane.craneId) ?? 0;
    for (let k = 1; k < activeReadyCranes.length; k++) {
      const c = activeReadyCranes[k];
      const cnt = countsByCrane.get(c.craneId) ?? 0;
      if (cnt < minCnt) {
        minCnt = cnt;
        bestCrane = c;
      }
    }
    if (minCnt >= 2) break;
    const candidate =
      truckAgents.find((t) => t.dutyState !== 'ACTIVE' && !t.containerId) ??
      truckAgents.find((t) => !t.assignedCraneId && !t.containerId && t.phase === 'DRIVING_TO_SOURCE');
    if (!candidate) break;
    candidate.assignedCraneId = bestCrane.craneId;
    candidate.mission = bestCrane.mode === 'EXPORT' ? 'STORAGE_TO_SHIP' : 'SHIP_TO_STORAGE';
    assignMissionForAgent(candidate, railPriority, candidate.index, true);
    countsByCrane.set(bestCrane.craneId, minCnt + 1);
    assignedDockPool++;
  }

  // Priority 2 & 3: Assign any remaining IDLE/COMPLETED/UNASSIGNED truck (ZERO new trucks!) to most under-served Yard/WH/Rail
  const whLoad = new Map<string, number>();
  WH_SOURCE_IDS.forEach((w) => whLoad.set(w, 0));
  const railLoad = { count: 0 };
  for (let i = 0; i < truckAgents.length; i++) {
    const a = truckAgents[i];
    if (a.dutyState === 'ACTIVE') {
      if (whLoad.has(a.sourceBayId)) whLoad.set(a.sourceBayId, (whLoad.get(a.sourceBayId) ?? 0) + 1);
      if (whLoad.has(a.destBayId)) whLoad.set(a.destBayId, (whLoad.get(a.destBayId) ?? 0) + 1);
      if (a.mission === 'STORAGE_TO_TRAIN') railLoad.count++;
    }
  }
  for (let i = 0; i < truckAgents.length; i++) {
    const a = truckAgents[i];
    if (a.dutyState !== 'ACTIVE') {
      const railBay = pickBestRailBay(i + Math.floor(a.wheelPhase));
      if (railBay && railLoad.count < 10) {
        a.mission = 'STORAGE_TO_TRAIN';
        railLoad.count++;
      } else if (i % 3 === 0) {
        a.mission = 'REBALANCE_SHUTTLE';
      } else {
        a.mission = 'STORAGE_TO_CITY';
      }
      assignMissionForAgent(a, railPriority, i, true);
    }
  }

  // Sync live fleet & dock telemetry summary for HUD
  let activeTrucks = 0;
  let idleTrucks = 0;
  const perDock: Record<string, number> = {};
  ALL_STS_CRANES.forEach((c) => {
    perDock[c.dockId] = 0;
  });

  for (let i = 0; i < truckAgents.length; i++) {
    const a = truckAgents[i];
    if (a.dutyState === 'ACTIVE') activeTrucks++;
    else idleTrucks++;

    if (a.assignedCraneId && CRANE_TO_DOCK[a.assignedCraneId]) {
      const dk = CRANE_TO_DOCK[a.assignedCraneId];
      perDock[dk] = (perDock[dk] ?? 0) + 1;
    }
  }

  let activeCranes = 0;
  const craneStates: Record<string, string> = {};
  ALL_STS_CRANES.forEach((c) => {
    const st = liveStsStatus.get(c.craneId);
    const label = st?.state ?? (isStsBayReady(c.craneId) ? 'WAITING TRUCK' : 'BERTHING');
    craneStates[c.craneId] = label;
    if (st?.isActive) activeCranes++;
  });

  liveFleetSummary.totalTrucks = truckAgents.length;
  liveFleetSummary.activeTrucks = activeTrucks;
  liveFleetSummary.idleTrucks = idleTrucks;
  liveFleetSummary.activeCranes = activeCranes;
  liveFleetSummary.totalCranes = ALL_STS_CRANES.length;
  liveFleetSummary.trucksPerDock = perDock;
  liveFleetSummary.craneStates = craneStates;
}

const _probePose: RoutePose = {
  x: 0,
  y: 0.555,
  z: 0,
  yaw: 0,
  dirX: 0,
  dirZ: 1,
  rightX: -1,
  rightZ: 0,
  edgeId: 'E_ART_1',
  edgeWidth: 9.0,
};

const SPATIAL_CELL_SIZE = 12.0;
const SPATIAL_BUCKETS = 1024;
const MAX_SPATIAL_FLEET = 64;
const _gridHeads = new Int16Array(SPATIAL_BUCKETS);
const _gridNext = new Int16Array(MAX_SPATIAL_FLEET);

function spatialHashCell(cx: number, cz: number): number {
  return ((cx & 31) << 5) | (cz & 31);
}

let simClockSec = 0;
let lastBmctGateReleaseSec = -10;

export function stepTruckFleet(
  dt: number,
  railPriority: boolean,
  yardCongestion: number,
  onDeliveryEvent?: (category: StoreCargoCategory) => void,
  weatherMode: WeatherMode = 'CLEAR_WINTER',
  weatherAffectsOps = false
) {
  ensureTrucksInitialized();
  simClockSec += dt;

  const wPreset = WEATHER_PRESETS[weatherMode];
  const roadSpeedMult = weatherAffectsOps ? wPreset.roadSpeedMult : 1.0;
  const extraBrakeHeadway = weatherAffectsOps ? wPreset.extraBrakeHeadway : 0;

  dispatchAccumSec += dt;
  if (dispatchAccumSec >= 0.25) {
    dispatchAccumSec = 0;
    assignIdleTrucksToDuty(railPriority);
  }

  const total = truckAgents.length;
  const congestionFactor = 1.0 - Math.max(0, Math.min(0.45, (yardCongestion - 25) * 0.008));

  // Populate zero-allocation spatial hash grid & count BMCT island trucks in one pass
  _gridHeads.fill(-1);
  let bmctIslandTrucks = 0;
  let nearestBmctMouthDist = Infinity;
  for (let k = 0; k < total; k++) {
    const tk = truckAgents[k];
    if (k < MAX_SPATIAL_FLEET) {
      const cx = Math.floor(tk.x / SPATIAL_CELL_SIZE);
      const cz = Math.floor(tk.z / SPATIAL_CELL_SIZE);
      const h = spatialHashCell(cx, cz);
      _gridNext[k] = _gridHeads[h];
      _gridHeads[h] = k;
    }
    if (isTruckOnBmctIsland(tk)) {
      bmctIslandTrucks++;
      if (tk.currentEdgeId === 'E_BR_BMCT_CAUSEWAY') {
        const dMouth = Math.hypot(
          tk.x - ROAD_NODES.BMCT_MAINLAND_SPLIT.x,
          tk.z - ROAD_NODES.BMCT_MAINLAND_SPLIT.z
        );
        if (dMouth < nearestBmctMouthDist) nearestBmctMouthDist = dMouth;
      }
    }
  }
  const readyBmctCranes = ALL_STS_CRANES.filter(
    (c) => c.dockId.startsWith('BMCT') && isStsBayReady(c.craneId)
  ).length;
  const maxBmctTrucks = Math.min(10, Math.max(8, readyBmctCranes * 2));

  // Track live WH-05 Customs Drive-Through X-Ray Scanner pulse cleanly each tick
  let anyScannerActive = false;

  for (let i = 0; i < total; i++) {
    const a = truckAgents[i];
    if (Math.hypot(a.x - 44.8, a.z - 60.2) < 2.2) {
      anyScannerActive = true;
      liveWarehouseScannerPulse.truckId = a.truckId;
    }

    // Realistic 5-Stage Articulated Pull-In -> Full Stop -> Reverse Docking -> Service -> Drive-Out
    if (a.whDockSubPhase !== 'NONE') {
      const isPick = a.phase === 'STOPPED_AT_SOURCE';
      const activeWhId = isPick ? a.sourceBayId : a.destBayId;
      const whZ = WH_DOOR_WORLD_Z[activeWhId] ?? -4;
      const doorZOff = WH_BAY_Z_OFFSETS[Math.max(0, Math.min(4, a.whBayDoorIdx))] ?? 0;
      const bayWorldX = 45.45;
      const bayWorldZ = whZ + doorZOff;
      const stageX = 42.15;
      const stageZ = bayWorldZ + (doorZOff >= 0 ? -1.85 : 1.85);
      const stageYaw = doorZOff >= 0 ? -Math.PI * 0.22 : -Math.PI * 0.78;

      a.speed = 0;
      a.y = 0.548;
      a.yielding = false;
      a.blockedSeconds = 0;
      a.whManeuverTimer += dt;

      if (a.whDockSubPhase === 'DRIVE_IN_FORWARD') {
        // 1. Pull forward past bay into staging alignment pocket
        const dur = 0.85;
        const f = SMOOTH(a.whManeuverTimer / dur);
        a.x = THREE.MathUtils.lerp(a.whOriginX, stageX, f);
        a.z = THREE.MathUtils.lerp(a.whOriginZ, stageZ, f);
        a.yaw = THREE.MathUtils.lerp(a.whStageYaw, stageYaw, f);
        a.dirX = Math.sin(a.yaw);
        a.dirZ = Math.cos(a.yaw);
        a.trailerYaw = Math.sin(f * Math.PI) * (doorZOff >= 0 ? -0.18 : 0.18);
        a.wheelPhase += dt * 4.2;
        a.brakeLightOn = false;
        a.reverseLightOn = false;
        a.hazardBlinkOn = false;
        a.status = 'EN_ROUTE_PICKUP';
        if (a.whManeuverTimer >= dur) {
          a.x = stageX;
          a.z = stageZ;
          a.yaw = stageYaw;
          a.whDockSubPhase = 'STOP_BEFORE_REVERSE';
          a.whManeuverTimer = 0;
        }
      } else if (a.whDockSubPhase === 'STOP_BEFORE_REVERSE') {
        // 2. Full stop before reversing (brake lights + hazard blinkers ON)
        a.x = stageX;
        a.z = stageZ;
        a.yaw = stageYaw;
        a.trailerYaw = THREE.MathUtils.lerp(a.trailerYaw, 0, Math.min(1, dt * 6));
        a.brakeLightOn = true;
        a.reverseLightOn = false;
        a.hazardBlinkOn = true;
        a.status = 'STOPPED_AT_BAY';
        if (a.whManeuverTimer >= 0.72) {
          a.whDockSubPhase = 'REVERSE_INTO_BAY';
          a.whManeuverTimer = 0;
        }
      } else if (a.whDockSubPhase === 'REVERSE_INTO_BAY') {
        // 3. Articulated slow reverse onto bay door (white reverse lights ON, wheels spin backward)
        const dur = 1.35;
        const f = SMOOTH(a.whManeuverTimer / dur);
        a.x = THREE.MathUtils.lerp(stageX, bayWorldX, f);
        a.z = THREE.MathUtils.lerp(stageZ, bayWorldZ, f);
        a.yaw = THREE.MathUtils.lerp(stageYaw, -Math.PI / 2, f);
        a.dirX = -1;
        a.dirZ = 0;
        // Fifth-wheel articulation curve smoothly straightens as trailer seats against bumper
        a.trailerYaw = Math.sin(f * Math.PI) * (doorZOff >= 0 ? 0.26 : -0.26);
        a.wheelPhase -= dt * 3.0;
        a.brakeLightOn = false;
        a.reverseLightOn = true;
        a.hazardBlinkOn = true;
        a.status = 'STOPPED_AT_BAY';
        if (a.whManeuverTimer >= dur) {
          a.x = bayWorldX;
          a.z = bayWorldZ;
          a.yaw = -Math.PI / 2;
          a.trailerYaw = 0;
          a.whDockSubPhase = 'BAY_SERVICE_STOP';
          a.whManeuverTimer = 0;
          a.status = isPick ? 'LOADING' : 'UNLOADING';
        }
      } else if (a.whDockSubPhase === 'BAY_SERVICE_STOP') {
        // 4. Full service stop while interior forklift loads/unloads actual ISO container
        const dur = 1.9;
        const prog = Math.max(0, Math.min(1, a.whManeuverTimer / dur));
        a.x = bayWorldX;
        a.z = bayWorldZ;
        a.yaw = -Math.PI / 2;
        a.dirX = -1;
        a.dirZ = 0;
        a.trailerYaw = 0;
        a.brakeLightOn = true;
        a.reverseLightOn = false;
        a.hazardBlinkOn = true;
        liveWarehouseActivity.set(activeWhId, {
          active: true,
          mode: isPick ? 'PICK' : 'DROP',
          progress: prog,
          bayIndex: Math.max(0, a.whBayDoorIdx),
        });
        if (a.whManeuverTimer >= dur) {
          liveWarehouseActivity.set(activeWhId, {
            active: false,
            mode: isPick ? 'PICK' : 'DROP',
            progress: 1,
            bayIndex: Math.max(0, a.whBayDoorIdx),
          });
          if (isPick) {
            const picked = executeLocalStoragePickup(a, activeWhId);
            if (picked) {
              a.containerId = picked.id;
              a.containerColorHex = picked.colorHex;
              a.category = ledgerCategoryToStoreCategory(picked.category);
            } else {
              const fallback = spawnInboundCityContainer('DRY');
              a.containerId = fallback.id;
              a.containerColorHex = fallback.colorHex;
              a.category = 'General Dry';
            }
          } else {
            executeLocalStorageDropoff(a, activeWhId);
            onDeliveryEvent?.(a.category);
          }
          a.whDockSubPhase = 'DRIVE_OUT_FORWARD';
          a.whManeuverTimer = 0;
        }
      } else if (a.whDockSubPhase === 'DRIVE_OUT_FORWARD') {
        // 5. Pull straight forward West out of loading bay onto service apron
        const dur = 0.85;
        const f = SMOOTH(a.whManeuverTimer / dur);
        a.x = THREE.MathUtils.lerp(bayWorldX, 42.6, f);
        a.z = THREE.MathUtils.lerp(bayWorldZ, whZ, f);
        a.yaw = -Math.PI / 2;
        a.dirX = -1;
        a.dirZ = 0;
        a.trailerYaw = Math.sin(f * Math.PI) * (doorZOff >= 0 ? -0.14 : 0.14);
        a.wheelPhase += dt * 4.5;
        a.brakeLightOn = false;
        a.reverseLightOn = false;
        a.hazardBlinkOn = false;
        if (a.whManeuverTimer >= dur) {
          releaseWarehouseDoorSlot(activeWhId, a.truckId);
          a.whBayDoorIdx = -1;
          a.whDockSubPhase = 'NONE';
          a.whManeuverTimer = 0;
          a.trailerYaw = 0;
          a.reservedBayId = null;
          a.currNodeId = BAY_ANCHORS[activeWhId]?.nodeId ?? `WH_${activeWhId.slice(-2)}_BAY`;

          if (isPick) {
            if (a.mission === 'STORAGE_TO_TRAIN') {
              a.destBayId = pickBestRailBay(i + Math.floor(a.wheelPhase)) ?? 'BAY-01';
              const zone = RMG_BAY_ZONES.find((z) => z.bayId === a.destBayId);
              a.dutyLabel = `${a.sourceBayId} → ${zone?.assignedTrainId ?? 'RAIL'}`;
            } else if (a.mission === 'STORAGE_TO_SHIP') {
              const exportBay =
                a.assignedCraneId && isStsBayReady(a.assignedCraneId)
                  ? a.assignedCraneId
                  : (ALL_STS_CRANES.find((c) => c.mode === 'EXPORT' && isStsBayReady(c.craneId))?.craneId ?? 'BMCT-STS-02');
              a.destBayId = exportBay;
              a.dutyLabel = `${a.sourceBayId} → ${exportBay} EXPORT`;
            } else {
              a.destBayId = 'CITY_EXIT';
              a.dutyLabel = `${a.sourceBayId} → NH-4B CITY`;
            }
            const destBay = BAY_ANCHORS[a.destBayId];
            a.phase = 'DRIVING_TO_DEST';
            a.status = 'EN_ROUTE_DROPOFF';
            routeAgentToBay(a, destBay.nodeId, false);
          } else {
            a.dutyState = 'COMPLETED';
            assignMissionForAgent(a, railPriority, Math.floor(a.wheelPhase) + 1, false);
          }
        }
      }
      continue;
    }

    const remDist = Math.max(0, a.activeRoute.totalLength - a.s);
    const curEdgeKind = EDGE_KIND_MAP.get(a.currentEdgeId);
    const zoneCap = getZoneMaxSpeed(curEdgeKind, Boolean(a.containerId));
    const aheadInfo = evaluateAheadGeometry(a.activeRoute, a.s);
    let desiredSpeed = zoneCap * aheadInfo.cornerSpeedFactor * congestionFactor * roadSpeedMult;
    a.turnSignal = aheadInfo.turnSignal;
    let forceStop = false;
    let isNormalServiceStop = false;

    if (a.phase === 'DRIVING_TO_SOURCE') {
      const srcBay = BAY_ANCHORS[a.sourceBayId];
      if (srcBay.role === 'STS_IMPORT' && !isStsBayReady(a.sourceBayId)) {
        const altImport =
          ALL_STS_CRANES.find((c) => c.mode === 'IMPORT' && isStsBayReady(c.craneId))?.craneId ?? null;
        if (altImport && altImport !== a.sourceBayId) {
          const prevLock = getBayLock(a.sourceBayId);
          if (prevLock.occupiedByTruckId === a.truckId) prevLock.occupiedByTruckId = null;
          a.assignedCraneId = altImport;
          a.sourceBayId = altImport;
          a.dutyLabel = `${CRANE_TO_DOCK[altImport] ?? 'DOCK'} · ${altImport} IMPORT`;
          assignRouteFromCurrent(a, BAY_ANCHORS[altImport].nodeId);
        }
      }
      if (srcBay.role === 'WAREHOUSE') {
        if (remDist <= 0.65) {
          const doorIdx = acquireWarehouseDoorSlot(a.sourceBayId, a.truckId);
          if (doorIdx < 0) {
            a.phase = 'QUEUED_AT_SOURCE';
            forceStop = true;
          } else {
            a.whBayDoorIdx = doorIdx;
            a.whDockSubPhase = 'DRIVE_IN_FORWARD';
            a.whManeuverTimer = 0;
            a.whOriginX = a.x;
            a.whOriginZ = a.z;
            a.whStageYaw = a.yaw;
            a.s = a.activeRoute.totalLength;
            a.phase = 'STOPPED_AT_SOURCE';
            a.status = 'STOPPED_AT_BAY';
            a.reservedBayId = a.sourceBayId;
            continue;
          }
        }
      } else {
        const lock = getBayLock(a.sourceBayId);
        if (remDist <= 4.5 && lock.occupiedByTruckId && lock.occupiedByTruckId !== a.truckId) {
          a.phase = 'QUEUED_AT_SOURCE';
          forceStop = true;
        } else if (remDist <= 4.5 && (!lock.occupiedByTruckId || lock.occupiedByTruckId === a.truckId)) {
          lock.occupiedByTruckId = a.truckId;
          lock.truckStoppedAtBay = false;
          lock.transferDone = false;
          a.reservedBayId = a.sourceBayId;
        }

        if (remDist <= 0.45 && lock.occupiedByTruckId === a.truckId) {
          a.s = a.activeRoute.totalLength;
          a.phase = 'STOPPED_AT_SOURCE';
          a.status = 'STOPPED_AT_BAY';
          a.reservedBayId = a.sourceBayId;
          a.currNodeId = BAY_ANCHORS[a.sourceBayId].nodeId;
          lock.truckStoppedAtBay = true;
          lock.transferMode = 'PICK';
          lock.transferDone = false;
          lock.containerId = null;
          a.loaderTimer = 1.55;
          a.idleWaitTimer = 0;
          a.blockedSeconds = 0;
          forceStop = true;
          isNormalServiceStop = true;
        }
      }
    } else if (a.phase === 'QUEUED_AT_SOURCE') {
      forceStop = true;
      const srcBay = BAY_ANCHORS[a.sourceBayId];
      if (srcBay.role === 'WAREHOUSE') {
        const doorIdx = acquireWarehouseDoorSlot(a.sourceBayId, a.truckId);
        if (doorIdx >= 0) {
          a.phase = 'DRIVING_TO_SOURCE';
          a.blockedSeconds = 0;
        }
      } else {
        const lock = getBayLock(a.sourceBayId);
        if (!lock.occupiedByTruckId) {
          lock.occupiedByTruckId = a.truckId;
          a.phase = 'DRIVING_TO_SOURCE';
          a.blockedSeconds = 0;
        }
      }
    } else if (a.phase === 'STOPPED_AT_SOURCE') {
      forceStop = true;
      isNormalServiceStop = true;
      const lock = getBayLock(a.sourceBayId);
      const srcBay = BAY_ANCHORS[a.sourceBayId];

      if (srcBay.role === 'STS_IMPORT') {
        a.idleWaitTimer += dt;
        a.status = 'LOADING';
        if (lock.transferDone && lock.containerId) {
          const box = containerMap.get(lock.containerId);
          if (box) {
            a.containerId = box.id;
            a.containerColorHex = box.colorHex;
            a.category = ledgerCategoryToStoreCategory(box.category);
            const destPick = routeDestByCategory(
              box,
              railPriority,
              i + Math.floor(a.wheelPhase),
              a.truckId,
              a.sourceBayId
            );
            a.destBayId = destPick.destBayId;
            a.reservedSlotRef = destPick.slotRef;
            const snap = destPick.slotRef ? getBlockCapacitySnapshot(destPick.slotRef.blockId) : null;
            a.dutyLabel =
              snap && destPick.slotRef?.overflowedFrom
                ? `${a.sourceBayId} → ${a.destBayId} (OVERFLOW ${snap.utilizationPct}%)`
                : `${a.sourceBayId} → ${a.destBayId}`;
          }
          lock.occupiedByTruckId = null;
          lock.truckStoppedAtBay = false;
          lock.transferDone = false;
          lock.transferMode = null;
          lock.containerId = null;
          a.reservedBayId = null;

          const destBay = BAY_ANCHORS[a.destBayId] ?? BAY_ANCHORS[pickLowestYardBlock()];
          a.phase = 'DRIVING_TO_DEST';
          a.status = 'EN_ROUTE_DROPOFF';
          routeAgentToBay(a, destBay.nodeId, false);
        } else if (a.idleWaitTimer > 10 && !isStsBayReady(a.sourceBayId)) {
          lock.occupiedByTruckId = null;
          lock.truckStoppedAtBay = false;
          a.reservedBayId = null;
          a.dutyState = 'COMPLETED';
          a.status = 'STAGED_IDLE';
          assignMissionForAgent(a, railPriority, Math.floor(a.wheelPhase), false);
        }
      } else {
        a.loaderTimer -= dt;
        a.status = 'LOADING';
        const prog = Math.max(0, Math.min(1, 1 - a.loaderTimer / 1.55));
        if (srcBay.role === 'YARD_BLOCK') {
          const ya = liveYardActivity.get(a.sourceBayId);
          if (ya) ya.progress = prog;
        } else if (srcBay.role === 'WAREHOUSE') {
          const wa = liveWarehouseActivity.get(a.sourceBayId);
          if (wa) wa.progress = prog;
        }
        if (a.loaderTimer <= 0) {
          const picked = executeLocalStoragePickup(a, a.sourceBayId);
          if (picked) {
            a.containerId = picked.id;
            a.containerColorHex = picked.colorHex;
            a.category = ledgerCategoryToStoreCategory(picked.category);
          } else {
            const fallback = spawnInboundCityContainer('DRY');
            a.containerId = fallback.id;
            a.containerColorHex = fallback.colorHex;
            a.category = 'General Dry';
          }
          lock.occupiedByTruckId = null;
          lock.truckStoppedAtBay = false;
          lock.transferDone = false;
          a.reservedBayId = null;

          if (a.mission === 'STORAGE_TO_TRAIN') {
            a.destBayId = pickBestRailBay(i + Math.floor(a.wheelPhase)) ?? 'BAY-01';
            const zone = RMG_BAY_ZONES.find((z) => z.bayId === a.destBayId);
            a.dutyLabel = `${a.sourceBayId} → ${zone?.assignedTrainId ?? 'RAIL'}`;
          } else if (a.mission === 'STORAGE_TO_SHIP') {
            const exportBay =
              a.assignedCraneId && isStsBayReady(a.assignedCraneId)
                ? a.assignedCraneId
                : (ALL_STS_CRANES.find((c) => c.mode === 'EXPORT' && isStsBayReady(c.craneId))?.craneId ?? 'BMCT-STS-02');
            a.destBayId = exportBay;
            a.dutyLabel = `${a.sourceBayId} → ${exportBay} EXPORT`;
          } else if (a.mission === 'REBALANCE_SHUTTLE') {
            a.dutyLabel = `REBAL ${a.sourceBayId} → ${a.destBayId}`;
          } else {
            a.destBayId = 'CITY_EXIT';
            a.dutyLabel = `${a.sourceBayId} → NH-4B CITY`;
          }
          a.phase = 'DRIVING_TO_DEST';
          a.status = 'EN_ROUTE_DROPOFF';
          routeAgentToBay(a, getTargetNodeForBay(a.destBayId), false);
        }
      }
    } else if (a.phase === 'DRIVING_TO_DEST') {
      const destBay = BAY_ANCHORS[a.destBayId];

      // Rail Bay Hard Interlock: check if assigned train is PARKED_READY when entering a connector or approaching rail bay
      if (destBay.role === 'RAIL_BAY' && (a.currentEdgeId.startsWith('E_RCONN_') || remDist < 8.0)) {
        const zone = RMG_BAY_ZONES.find((z) => z.bayId === a.destBayId);
        const tr = zone ? liveTrainHandshake.get(zone.assignedTrainId) : null;
        if (!tr || tr.status !== 'PARKED_READY' || findNextEmptyTrainWagon(tr.trainId) < 0) {
          const altBay = pickBestRailBay(i + Math.floor(a.wheelPhase));
          if (altBay && altBay !== a.destBayId) {
            a.destBayId = altBay;
            assignRouteFromCurrent(a, BAY_ANCHORS[altBay].nodeId);
          } else {
            a.phase = 'QUEUED_FOR_TRAIN';
            forceStop = true;
          }
        }
      }

      if (destBay.role === 'CITY_GATE') {
        if (remDist <= 1.2 || Math.abs(a.x) > 740) {
          if (a.containerId) {
            setContainerState(a.containerId, 'DEPARTED', {}, { clearReservation: true });
            a.containerId = null;
          }
          onDeliveryEvent?.(a.category);
          a.currNodeId = 'CITY_PORTAL';
          // Return smoothly inbound along NH-4B opposite lane (ZERO teleport!)
          if ((i + Math.floor(a.wheelPhase)) % 2 === 0) {
            const inb = spawnInboundCityContainer(i % 4 === 0 ? 'REEFER' : 'DRY');
            a.containerId = inb.id;
            a.containerColorHex = inb.colorHex;
            a.category = ledgerCategoryToStoreCategory(inb.category);
            const destPick = routeDestByCategory(inb, railPriority, i, a.truckId);
            a.destBayId = destPick.destBayId;
            a.reservedSlotRef = destPick.slotRef;
            a.dutyLabel = `NH-4B INBOUND → ${a.destBayId}`;
            a.phase = 'DRIVING_TO_DEST';
            a.status = 'EN_ROUTE_DROPOFF';
            assignRouteFresh(a, 'CITY_PORTAL', BAY_ANCHORS[a.destBayId].nodeId);
          } else {
            a.dutyState = 'COMPLETED';
            a.status = 'RETURNING';
            assignMissionForAgent(a, railPriority, Math.floor(a.wheelPhase) + 1, false);
          }
          continue;
        }
      } else if (destBay.role === 'WAREHOUSE') {
        if (remDist <= 0.65) {
          const doorIdx = acquireWarehouseDoorSlot(a.destBayId, a.truckId);
          if (doorIdx < 0) {
            a.phase = 'QUEUED_AT_DEST';
            forceStop = true;
          } else {
            a.whBayDoorIdx = doorIdx;
            a.whDockSubPhase = 'DRIVE_IN_FORWARD';
            a.whManeuverTimer = 0;
            a.whOriginX = a.x;
            a.whOriginZ = a.z;
            a.whStageYaw = a.yaw;
            a.s = a.activeRoute.totalLength;
            a.phase = 'STOPPED_AT_DEST';
            a.status = 'UNLOADING';
            a.reservedBayId = a.destBayId;
            continue;
          }
        }
      } else {
        const lock = getBayLock(a.destBayId);
        if (remDist <= 4.5 && lock.occupiedByTruckId && lock.occupiedByTruckId !== a.truckId) {
          a.phase = 'QUEUED_AT_DEST';
          forceStop = true;
        } else if (remDist <= 4.5 && (!lock.occupiedByTruckId || lock.occupiedByTruckId === a.truckId)) {
          lock.occupiedByTruckId = a.truckId;
          lock.truckStoppedAtBay = false;
          lock.transferDone = false;
        }

        if (remDist <= 0.45 && lock.occupiedByTruckId === a.truckId) {
          a.s = a.activeRoute.totalLength;
          a.phase = 'STOPPED_AT_DEST';
          a.status = 'UNLOADING';
          a.reservedBayId = a.destBayId;
          a.currNodeId = destBay.nodeId;
          lock.truckStoppedAtBay = true;
          lock.transferMode = 'DROP';
          lock.transferDone = false;
          lock.containerId = a.containerId;
          a.loaderTimer = 1.45;
          a.idleWaitTimer = 0;
          a.blockedSeconds = 0;
          forceStop = true;
          isNormalServiceStop = true;
        }
      }
    } else if (a.phase === 'QUEUED_FOR_TRAIN') {
      forceStop = true;
      const altBay = pickBestRailBay(i + Math.floor(a.wheelPhase));
      if (altBay) {
        a.destBayId = altBay;
        a.phase = 'DRIVING_TO_DEST';
        a.blockedSeconds = 0;
        assignRouteFromCurrent(a, BAY_ANCHORS[altBay].nodeId);
      }
    } else if (a.phase === 'QUEUED_AT_DEST') {
      forceStop = true;
      const destBay = BAY_ANCHORS[a.destBayId];
      if (destBay.role === 'WAREHOUSE') {
        const doorIdx = acquireWarehouseDoorSlot(a.destBayId, a.truckId);
        if (doorIdx >= 0) {
          a.phase = 'DRIVING_TO_DEST';
          a.blockedSeconds = 0;
        }
      } else {
        const lock = getBayLock(a.destBayId);
        if (!lock.occupiedByTruckId) {
          lock.occupiedByTruckId = a.truckId;
          a.phase = 'DRIVING_TO_DEST';
          a.blockedSeconds = 0;
        }
      }
    } else if (a.phase === 'STOPPED_AT_DEST') {
      forceStop = true;
      isNormalServiceStop = true;
      const lock = getBayLock(a.destBayId);
      const destBay = BAY_ANCHORS[a.destBayId];

      if (destBay.role === 'RAIL_BAY' || destBay.role === 'STS_EXPORT') {
        a.idleWaitTimer += dt;
        if (lock.transferDone) {
          a.containerId = null;
          lock.occupiedByTruckId = null;
          lock.truckStoppedAtBay = false;
          lock.transferDone = false;
          lock.transferMode = null;
          lock.containerId = null;
          onDeliveryEvent?.(a.category);

          if (destBay.role === 'RAIL_BAY') {
            a.phase = 'EXITING_RAIL_THROAT';
            const exitNode = i % 2 === 0 ? 'SVC_71' : 'SVC_N49';
            assignRouteFresh(a, a.currNodeId, exitNode);
          } else {
            a.dutyState = 'COMPLETED';
            assignMissionForAgent(a, railPriority, Math.floor(a.wheelPhase) + 1, false);
          }
        } else if (destBay.role === 'RAIL_BAY' && a.idleWaitTimer > 4.0) {
          const zone = RMG_BAY_ZONES.find((z) => z.bayId === a.destBayId);
          const tr = zone ? liveTrainHandshake.get(zone.assignedTrainId) : null;
          if (!tr || tr.status !== 'PARKED_READY' || getTrainLoadedCount(tr.trainId) >= 16) {
            lock.occupiedByTruckId = null;
            lock.truckStoppedAtBay = false;
            lock.containerId = null;
            a.phase = 'EXITING_RAIL_THROAT';
            const exitNode = i % 2 === 0 ? 'SVC_71' : 'SVC_N49';
            assignRouteFresh(a, a.currNodeId, exitNode);
          }
        }
      } else {
        a.loaderTimer -= dt;
        const prog = Math.max(0, Math.min(1, 1 - a.loaderTimer / 1.45));
        if (destBay.role === 'YARD_BLOCK') {
          const ya = liveYardActivity.get(a.destBayId);
          if (ya) ya.progress = prog;
        } else if (destBay.role === 'WAREHOUSE') {
          const wa = liveWarehouseActivity.get(a.destBayId);
          if (wa) wa.progress = prog;
        }
        if (a.loaderTimer <= 0) {
          executeLocalStorageDropoff(a, a.destBayId);
          if (a.rebalanceTaskId) {
            completeRebalanceTask(a.rebalanceTaskId);
            a.rebalanceTaskId = null;
          }
          onDeliveryEvent?.(a.category);
          lock.occupiedByTruckId = null;
          lock.truckStoppedAtBay = false;
          lock.transferDone = false;
          lock.containerId = null;
          a.dutyState = 'COMPLETED';
          assignMissionForAgent(a, railPriority, Math.floor(a.wheelPhase) + 1, false);
        }
      }
    } else if (a.phase === 'EXITING_RAIL_THROAT') {
      if (remDist <= 0.5) {
        const exitNode = i % 2 === 0 ? 'SVC_71' : 'SVC_N49';
        a.currNodeId = exitNode;
        if (a.containerId) {
          const altBay = pickBestRailBay(i + Math.floor(a.wheelPhase));
          if (altBay) {
            a.destBayId = altBay;
            a.phase = 'DRIVING_TO_DEST';
            assignRouteFresh(a, exitNode, BAY_ANCHORS[altBay].nodeId);
          } else {
            a.destBayId = pickLowestYardBlock();
            a.phase = 'DRIVING_TO_DEST';
            assignRouteFresh(a, exitNode, BAY_ANCHORS[a.destBayId].nodeId);
          }
        } else {
          a.dutyState = 'COMPLETED';
          assignMissionForAgent(a, railPriority, Math.floor(a.wheelPhase) + 1, false);
        }
      }
    }

    // Spatial-Grid Forward Headway, Curve-Ahead Queueing & Intersection Right-of-Way (zero per-frame alloc)
    let radarFactor = forceStop ? 0 : 1;
    let hasLeadBlocker = false;
    let leadBlockerIdx = -1;
    let hardBumperLock = false;
    a.yielding = false;

    if (!forceStop) {
      const stopGap = 3.6 + extraBrakeHeadway;
      const slowBand = 8.0 + extraBrakeHeadway * 1.5;
      const myCx = Math.floor(a.x / SPATIAL_CELL_SIZE);
      const myCz = Math.floor(a.z / SPATIAL_CELL_SIZE);

      for (let ox = -1; ox <= 1; ox++) {
        for (let oz = -1; oz <= 1; oz++) {
          let j = _gridHeads[spatialHashCell(myCx + ox, myCz + oz)];
          while (j !== -1) {
            const other = truckAgents[j];
            j = _gridNext[j];
            if (other === a) continue;
            if (Math.abs(other.y - a.y) > 1.8) continue;

            const dx = other.x - a.x;
            const dz = other.z - a.z;
            const dist = Math.hypot(dx, dz);
            if (dist >= slowBand + 0.6 || dist < 0.001) continue;

            const fwdProj = dx * a.dirX + dz * a.dirZ;
            const latDist = Math.abs(-a.dirZ * dx + a.dirX * dz);
            const headingDot = a.dirX * other.dirX + a.dirZ * other.dirZ;
            const sameEdgeCurve =
              a.currentEdgeId === other.currentEdgeId &&
              fwdProj > 0.2 &&
              headingDot > 0.22 &&
              Math.abs(a.laneOffset - other.laneOffset) < 1.05;
            const sameLane = (fwdProj > 0.2 && latDist < 1.55 && headingDot > 0.72) || sameEdgeCurve;

            if (sameLane) {
              if (fwdProj <= stopGap + 0.5) {
                hasLeadBlocker = true;
                leadBlockerIdx = other.index;
              }
              if (fwdProj <= stopGap || dist <= 2.75) {
                radarFactor = 0;
                a.yielding = true;
                if (dist <= 2.75) hardBumperLock = true;
              } else if (fwdProj < slowBand) {
                const brake = SMOOTH((fwdProj - stopGap) / (slowBand - stopGap));
                if (brake < radarFactor) radarFactor = brake;
              }
            } else if (dist < 6.2 && fwdProj > 0.15 && headingDot < 0.55 && headingDot > -0.68) {
              const otherClosing = (a.x - other.x) * other.dirX + (a.z - other.z) * other.dirZ;
              const aPrio = getRightOfWayPriority(Boolean(a.containerId), undefined, i);
              const oPrio = getRightOfWayPriority(Boolean(other.containerId), undefined, other.index);
              const speedTie =
                Math.abs(other.speed - a.speed) > 0.35
                  ? other.speed > a.speed
                  : other.index < i;
              const otherHasRow = oPrio > aPrio || (oPrio === aPrio && speedTie);
              const bumperOverlapRisk = fwdProj > 0.2 && fwdProj < 3.1 && latDist < 1.6;
              if ((otherClosing > 0.05 && !other.yielding && otherHasRow) || bumperOverlapRisk) {
                const crossFactor = dist < 3.6 || bumperOverlapRisk ? 0 : 0.18;
                if (crossFactor < radarFactor) radarFactor = crossFactor;
                a.yielding = true;
                if (bumperOverlapRisk) hardBumperLock = true;
              }
            }
          }
        }
      }
    }

    const targetVel = desiredSpeed * radarFactor;
    const lerpAlpha = Math.min(1, dt * (targetVel < a.speed ? 5.2 : 3.2));
    a.speed = THREE.MathUtils.lerp(a.speed, targetVel, lerpAlpha);
    if ((forceStop || hardBumperLock) && targetVel === 0 && a.speed < 0.12) a.speed = 0;

    let nextS = hardBumperLock
      ? a.s
      : Math.min(a.activeRoute.totalLength, a.s + a.speed * dt);
    sampleRoutePose(a.activeRoute, nextS, a.laneOffset, _probePose);

    // BMCT Causeway Bridge Admission Gate & Entry Stagger (prevents bridge congestion)
    if (!isTruckOnBmctIsland(a) && _probePose.edgeId === 'E_BR_BMCT_CAUSEWAY') {
      const elapsedSinceRelease = simClockSec - lastBmctGateReleaseSec;
      const mouthClear = nearestBmctMouthDist >= 9.0; // >= 18m scaled
      const underCap = bmctIslandTrucks < maxBmctTrucks;
      if (!underCap || !mouthClear || elapsedSinceRelease < 2.8) {
        a.speed = 0;
        a.yielding = true;
        a.status = 'QUEUED_BRIDGE_GATE';
        nextS = a.s;
        sampleRoutePose(a.activeRoute, a.s, a.laneOffset, _probePose);
      } else {
        lastBmctGateReleaseSec = simClockSec;
        bmctIslandTrucks++;
        nearestBmctMouthDist = 0;
        a.status = a.containerId ? 'EN_ROUTE_DROPOFF' : 'EN_ROUTE_PICKUP';
      }
    } else if (a.phase === 'DRIVING_TO_SOURCE') {
      a.status = a.containerId ? 'RETURNING' : 'EN_ROUTE_PICKUP';
    } else if (a.phase === 'DRIVING_TO_DEST') {
      a.status = 'EN_ROUTE_DROPOFF';
    } else if (a.phase === 'EXITING_RAIL_THROAT') {
      a.status = 'RETURNING';
    }

    // Zero-collision static obstacle check before applying position step
    const obsHit = checkTruckObstacleCollision(_probePose.x, _probePose.z, _probePose.dirX, _probePose.dirZ, 0.02);
    if (obsHit && !isNormalServiceStop && a.speed > 0.01) {
      a.speed = 0;
      nextS = a.s;
      sampleRoutePose(a.activeRoute, a.s, a.laneOffset, _probePose);
    }

    // Deadlock Breaker (> 7.5s blocked in queue or intersection; never pushes into a stopped truck directly ahead)
    if (!isNormalServiceStop && a.status !== 'QUEUED_BRIDGE_GATE' && a.speed < 0.15) {
      a.blockedSeconds += dt;
      if (a.blockedSeconds > 7.5) {
        a.blockedSeconds = 0;
        // Release any stale lock held by another distant or departed truck
        for (const lock of bayLocks.values()) {
          if (lock.occupiedByTruckId && lock.occupiedByTruckId !== a.truckId) {
            const holder = truckAgents.find((t) => t.truckId === lock.occupiedByTruckId);
            const anchor = BAY_ANCHORS[lock.bayId];
            if (!holder || (anchor && Math.hypot(holder.x - anchor.x, holder.z - anchor.z) > 12)) {
              lock.occupiedByTruckId = null;
              lock.truckStoppedAtBay = false;
            }
          }
        }
        if (a.phase === 'QUEUED_FOR_TRAIN') {
          const altBay = pickBestRailBay(i + 1) ?? pickLowestYardBlock();
          a.destBayId = altBay;
          a.phase = 'DRIVING_TO_DEST';
          assignRouteFromCurrent(a, BAY_ANCHORS[altBay].nodeId);
        } else if (a.phase === 'QUEUED_AT_SOURCE') {
          a.phase = 'DRIVING_TO_SOURCE';
        } else if (a.phase === 'QUEUED_AT_DEST') {
          a.phase = 'DRIVING_TO_DEST';
        }
        const canReleaseForward =
          !hasLeadBlocker ||
          (leadBlockerIdx >= 0 &&
            truckAgents[leadBlockerIdx].blockedSeconds > 5.0 &&
            i < leadBlockerIdx);
        if (canReleaseForward && !obsHit) {
          nextS = Math.min(a.activeRoute.totalLength, a.s + 0.55);
          sampleRoutePose(a.activeRoute, nextS, a.laneOffset, _probePose);
        }
      }
    } else if (a.status !== 'QUEUED_BRIDGE_GATE') {
      a.blockedSeconds = 0;
    }

    let yawDelta = _probePose.yaw - a.yaw;
    while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
    while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
    const targetLag = Math.max(-0.28, Math.min(0.28, -yawDelta * 2.2));
    a.trailerYaw = THREE.MathUtils.lerp(a.trailerYaw, targetLag, Math.min(1, dt * 5.0));

    a.brakeLightOn = targetVel < a.speed - 0.35 || radarFactor < 0.25 || forceStop;
    a.reverseLightOn = false;
    a.hazardBlinkOn = isNormalServiceStop || a.status === 'QUEUED_BRIDGE_GATE';
    if (forceStop || isNormalServiceStop) a.turnSignal = 'NONE';

    a.s = nextS;
    a.x = _probePose.x;
    a.y = _probePose.y;
    a.z = _probePose.z;
    a.dirX = _probePose.dirX;
    a.dirZ = _probePose.dirZ;
    a.yaw = _probePose.yaw;
    a.currentEdgeId = _probePose.edgeId;
    a.wheelPhase += a.speed * dt * 2.2;
  }

  liveWarehouseScannerPulse.active = anyScannerActive;
}

export function getTruckDisplayStatus(a: TruckAgent): {
  statusBadge: 'IN TRANSIT' | 'LOADING' | 'UNLOADING' | 'RETURNING' | 'YIELDING';
  stage: string;
  color: string;
  brand: ReturnType<typeof shippingLineToPbrBrand>;
} {
  const c = a.containerId ? containerMap.get(a.containerId) : null;
  const brand = c ? shippingLineToPbrBrand(c.shippingLine) : 'tex';
  const color = CATEGORY_COLORS[a.category] ?? '#22d3ee';

  if (a.status === 'QUEUED_BRIDGE_GATE') {
    return {
      statusBadge: 'YIELDING',
      stage: 'Staged at BMCT Bridge Entry Gate (Staggered Release)',
      color,
      brand,
    };
  }
  if (a.yielding || a.phase === 'QUEUED_AT_SOURCE' || a.phase === 'QUEUED_AT_DEST' || a.phase === 'QUEUED_FOR_TRAIN') {
    return {
      statusBadge: 'YIELDING',
      stage: a.phase === 'QUEUED_FOR_TRAIN' ? 'Queued for PARKED_READY Train' : 'Yielding at Queue / Bay Stop Bar',
      color,
      brand,
    };
  }
  if (a.phase === 'STOPPED_AT_SOURCE') {
    return { statusBadge: 'LOADING', stage: `Loading at ${a.sourceBayId}`, color, brand };
  }
  if (a.phase === 'STOPPED_AT_DEST') {
    return { statusBadge: 'UNLOADING', stage: `Unloading at ${a.destBayId}`, color, brand };
  }
  if (a.containerId) {
    return { statusBadge: 'IN TRANSIT', stage: `${a.dutyLabel} (${a.currentEdgeId})`, color, brand };
  }
  return { statusBadge: 'RETURNING', stage: `${a.dutyLabel} · Empty → ${a.sourceBayId}`, color, brand };
}
