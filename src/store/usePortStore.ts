import { create } from 'zustand';
import type { ContainerBrand } from '../utils/pbrTextures';
import type { GisAuditSummary } from '../utils/gisProjection';

export type SectorType = 'ALL_OPS' | 'DOCKS' | 'YARD' | 'TRANSPORT' | 'WAREHOUSE';
export type OfficerRole =
  | 'MANAGER'
  | 'DOCK_OFFICER'
  | 'YARD_OFFICER'
  | 'TRANSPORT_OFFICER'
  | 'WH_OFFICER';

function isDockOrManagerRole(role: OfficerRole): boolean {
  return role === 'MANAGER' || role === 'DOCK_OFFICER';
}

export const ROLE_TO_SECTOR: Record<OfficerRole, SectorType> = {
  MANAGER: 'ALL_OPS',
  DOCK_OFFICER: 'DOCKS',
  YARD_OFFICER: 'YARD',
  TRANSPORT_OFFICER: 'TRANSPORT',
  WH_OFFICER: 'WAREHOUSE',
};
import {
  filterVesselsOffline,
  loadInitialShipFinderSnapshot,
  normalizeShipFinderToPortState,
  resolveInitialNearbyAndCache,
  searchVesselsOnce,
  syncPortMetadataOnce,
  syncShipFinderOnce,
  syncVesselsNearbyOnce,
  type NearbyMeta,
  type NearbyVesselItem,
  type ShipFinderDataSource,
  type ShipFinderPortInfo,
  type VesselSearchItem,
} from '../services/shipfinderAdapter';
import {
  buildDeterministicContainerManifest,
  type ContainerManifest,
} from '../utils/containerManifest';
import {
  ensureLedgerInitialized,
  getBlockCapacitySnapshot,
  getLifecycleMetrics,
  getShipProgress,
  getTrainContainers,
  getTrainLoadedCount,
  ledgerCategoryToStoreCategory,
  ledgerVersions,
  shippingLineToPbrBrand,
  SHIPPING_LINE_LABEL,
  type LifecycleBucketId,
  type TrainId,
  type WarehouseId,
  type YardBlockId,
} from '../simulation/containerLedger';
import { WEATHER_PRESETS, type WeatherMode } from '../simulation/weatherConfig';
import { BMCT_BLOCK_SPECS, BMCT_ROAD_AXES, bmctToWorld } from '../simulation/bmctLayout';
import { liveFleetSummary, liveTrainHandshake, type FleetDutySummary } from '../simulation/handshakeState';
import { getBlockBalanceSnapshot } from '../simulation/yardBalancer';
import { tankFarmSim, type TankFarmSnapshot } from '../simulation/tankFarmSim';

export type CameraPresetId =
  | 'top'
  | 'free'
  | 'underCrane'
  | 'docks'
  | 'yard'
  | 'warehouses'
  | 'rail'
  | 'admin'
  | 'front'
  | 'back'
  | 'left'
  | 'right'
  | 'dock_berth_focus';

export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
}

export const CAMERA_PRESETS: Record<CameraPresetId, { label: string; pose: CameraPose }> = {
  top: {
    label: 'Top View',
    pose: { position: [12, 375, 22.2], target: [12, 0, 22] },
  },
  free: {
    label: '3D Aerial',
    pose: { position: [-118, 86, 155], target: [20, 2, 8] },
  },
  underCrane: {
    label: 'Under-Crane Quay',
    pose: { position: [-25.35, 2.35, -3.5], target: [-27.8, 3.3, -34] },
  },
  docks: {
    label: 'Berth Close-Up',
    pose: { position: [-4, 21, -34], target: [-30, 2.8, -50] },
  },
  dock_berth_focus: {
    label: 'Dock Focus',
    pose: { position: [-110.0, 52.0, 160.0], target: [30.0, 4.0, -25.0] },
  },
  yard: {
    label: 'Open Yard',
    pose: { position: [19, 16, 40], target: [8, 1.4, -18] },
  },
  warehouses: {
    label: '5 Warehouses',
    pose: { position: [24, 24, 58], target: [52, 1.8, -2] },
  },
  rail: {
    label: 'Rail Terminal',
    pose: { position: [106, 28, 72], target: [70, 2, 16] },
  },
  admin: {
    label: 'Admin & Gate',
    pose: { position: [24, 22, 118], target: [50, 2, 84] },
  },
  front: {
    label: 'Front',
    pose: { position: [10, 74, 210], target: [10, 2, 16] },
  },
  back: {
    label: 'Back',
    pose: { position: [10, 74, -220], target: [10, 2, 16] },
  },
  left: {
    label: 'Left',
    pose: { position: [-210, 74, 16], target: [10, 2, 16] },
  },
  right: {
    label: 'Right',
    pose: { position: [220, 74, 16], target: [10, 2, 16] },
  },
};

export type ShipSizeClass = 'BIG' | 'SMALL';

export type CargoCategory =
  | 'General Dry'
  | 'Reefer / Cold-Chain'
  | 'High-Value Electronics'
  | 'Export / Import CFS'
  | 'Hazardous / Chemical'
  | 'General Customs LCL'
  | 'Inland Rail Express';

export const CATEGORY_COLORS: Record<CargoCategory, string> = {
  'General Dry': '#22d3ee',
  'Reefer / Cold-Chain': '#38bdf8',
  'High-Value Electronics': '#a78bfa',
  'Export / Import CFS': '#60a5fa',
  'Hazardous / Chemical': '#f59e0b',
  'General Customs LCL': '#2dd4bf',
  'Inland Rail Express': '#34d399',
};

export interface DockStation {
  id: string;
  name: string;
  terminalCode: string;
  sizeClass: ShipSizeClass; // BIG accepts BIG/SMALL, SMALL accepts SMALL ONLY
  x: number;
  z: number;
  rotY: number; // local +Z runs SW along quay; local -X faces Mumbai Harbour sea
  bridgeExit: [number, number]; // mainland connection after crossing concrete bridge
  length: number;
  craneIds: string[];
  assignedVesselId: string | null;
}

export interface VesselEntity {
  id: string;
  name: string;
  imo: string;
  flag: string;
  sizeClass: ShipSizeClass;
  cargoCategory: CargoCategory;
  dockId: string | null;
  berthLabel: string;
  x: number;
  z: number;
  rotY: number;
  eta: string;
  teu: number;
  priority: 'High' | 'Standard';
  unloadedPct: number;
  exportLoadedPct: number;
  remainingTime: string;
  status: 'BERTHED' | 'ARRIVING' | 'DEPARTING' | 'ANCHORED';
  stateTicks?: number;
  cameraPose: CameraPose;
  mmsi?: string;
  vesselType?: string;
  flagCode?: string;
  callSign?: string;
  dwt?: number;
  grossTonnage?: number;
  builtYear?: number;
  draftM?: number;
  lengthM?: number;
  breadthM?: number;
  lat?: number;
  lon?: number;
  speedKnots?: number;
  courseDeg?: number;
  destination?: string;
  portCallTimestamp?: string;
  shippingLine?: string;
  dataSource?: ShipFinderDataSource;
}

export interface ShipFinderSyncState {
  mode: ShipFinderDataSource;
  syncing: boolean;
  lastSyncedAt: string | null;
  endpoint: string;
  portCode: string;
  portInfo: ShipFinderPortInfo;
  callsUsedSession: number;
  callsUsedTotal: number;
  statusMessage: string;
  lastError: string | null;
}

export interface CraneEntity {
  id: string;
  code: string;
  dockId: string;
  sizeClass: ShipSizeClass;
  x: number;
  z: number;
  rotY: number;
  operator: string;
  shiftManager: string;
  healthPct: number;
  status: 'ACTIVE' | 'MAINTENANCE' | 'STANDBY';
  movesPerHr: number;
  assignedVehicleId: string;
}

export interface VehicleEntity {
  id: string;
  cabNumber: string;
  driver: string;
  coDriver: string;
  fuelPct: number;
  assignedCrane: string;
  destination: string;
  cargoCategory: CargoCategory;
  cargoBrand: ContainerBrand;
  status: 'HAULING' | 'LOADING' | 'RETURNING';
}

export interface YardBlockEntity {
  id: string;
  name: string;
  role: string;
  xCenter: number;
  zCenter: number;
  totalCapacity: number;
  occupied: number;
  reservedInbound?: number;
  overflowTo?: string;
  balanceLabel?: string;
  tierSpread?: string;
  rtgCount: number;
}

export interface WarehouseEntity {
  id: string;
  name: string;
  subtitle: string;
  cargoCategory: CargoCategory;
  xCenter: number;
  zCenter: number;
  totalCapacity: number;
  occupied: number;
  reservedInbound?: number;
  overflowTo?: string;
  color: string;
}

export interface TrainWagonSlot {
  wagonIndex: number; // 1..16
  container: ContainerManifest | null;
}

export interface TrainEntity {
  id: string;
  corridorCode: string;
  destination: string;
  trackNumber: 1 | 2 | 3 | 4 | 5;
  trackOffset: number;
  locoClass: string;
  locoNumber: string;
  locoColor: string;
  locoStripeColor: string;
  totalWagons: number;
  loadedCount: number;
  status: 'LOADING' | 'NEAR FULL' | 'DEPARTING' | 'ARRIVING' | 'TRACK CLEAR';
  dispatchNonce: number;
  wagons: TrainWagonSlot[];
}

export interface LifecycleStage {
  bucket: LifecycleBucketId;
  stage: 'On Ship' | 'In Storage' | 'Crane / Rail' | 'In Transit' | 'Dispatched';
  count: number;
}

export interface EventLogItem {
  id: string;
  time: string;
  tag: 'AI' | 'DOCK' | 'CRANE' | 'FLEET' | 'RAIL' | 'STORAGE' | 'WEATHER' | 'ALERT';
  message: string;
  focusKind?: 'vessel' | 'dock' | 'crane' | 'warehouse' | 'rail' | 'block' | 'vehicle' | 'tankFarm' | 'tank' | 'tanker';
  focusId?: string;
}

export interface ValidationAlert {
  id: number;
  message: string;
  suggestedDockId?: string;
}

export type PipeProductFilter = 'ALL' | 'HSD' | 'MS' | 'ATF' | 'OIL' | 'CHEM' | 'LPG' | 'WATER';

export type SelectedEntity =
  | { kind: 'vessel'; id: string }
  | { kind: 'nearby'; mmsi: string }
  | { kind: 'search'; mmsi: string }
  | { kind: 'dock'; id: string }
  | { kind: 'crane'; id: string }
  | { kind: 'vehicle'; id: string }
  | { kind: 'container'; id: string }
  | { kind: 'block'; id: string }
  | { kind: 'warehouse'; id: string }
  | { kind: 'rail'; id: string }
  | { kind: 'terminal'; id: string }
  | { kind: 'zone'; id: string }
  | { kind: 'tankFarm'; id: string }
  | { kind: 'tank'; id: string }
  | { kind: 'tanker'; id: string }
  | { kind: 'pipeXRay'; id: string }
  | null;

/** Compute [x, z] offset from local (lx, lz) rotated by rotY */
export function localToWorldXZ(x: number, z: number, rotY: number, lx: number, lz: number): [number, number] {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return [x + lx * c + lz * s, z - lx * s + lz * c];
}

// 6 Dock Stations mapped cleanly onto verified Step 1/2 JNPA offshore piers (1 unit = 10 real meters)
const INITIAL_DOCKS: DockStation[] = [
  {
    id: 'DOCK-01',
    name: 'NSIGT North Offshore Berth (15m)',
    terminalCode: 'NSIGT',
    sizeClass: 'BIG',
    x: -28,
    z: -61,
    rotY: 0,
    bridgeExit: [-7, -55],
    length: 26,
    craneIds: ['C-01', 'C-02'],
    assignedVesselId: 'V-01',
  },
  {
    id: 'DOCK-02',
    name: 'NSICT Central Offshore Berth (15m)',
    terminalCode: 'NSICT',
    sizeClass: 'BIG',
    x: -28,
    z: -24,
    rotY: 0,
    bridgeExit: [-7, -12],
    length: 44,
    craneIds: ['C-03', 'C-04'],
    assignedVesselId: 'V-02',
  },
  {
    id: 'DOCK-03',
    name: 'GTI / BMCT Deep Offshore Berth (16.5m)',
    terminalCode: 'GTI',
    sizeClass: 'BIG',
    x: -40,
    z: 69,
    rotY: -0.35,
    bridgeExit: [-9, 46],
    length: 46,
    craneIds: ['C-05', 'C-06'],
    assignedVesselId: 'V-03',
  },
  {
    id: 'DOCK-04',
    name: 'NSFT Shallow Water Berth-1',
    terminalCode: 'NSFT',
    sizeClass: 'SMALL',
    x: -28,
    z: 12,
    rotY: 0,
    bridgeExit: [-12, 12],
    length: 22,
    craneIds: ['C-07'],
    assignedVesselId: 'V-04',
  },
  {
    id: 'DOCK-05',
    name: 'NSFT Shallow Water Berth-2',
    terminalCode: 'NSFT',
    sizeClass: 'SMALL',
    x: -28,
    z: 35,
    rotY: 0,
    bridgeExit: [-12, 34],
    length: 22,
    craneIds: ['C-08'],
    assignedVesselId: 'V-05',
  },
  {
    id: 'DOCK-06',
    name: 'BPCL / Coastal Feeder L-Jetty',
    terminalCode: 'BPCL',
    sizeClass: 'SMALL',
    x: -50,
    z: 105,
    rotY: 0,
    bridgeExit: [BMCT_ROAD_AXES.causewayMainlandSplit[0], BMCT_ROAD_AXES.causewayMainlandSplit[1]],
    length: 18,
    craneIds: ['C-09'],
    assignedVesselId: 'V-06',
  },
];

function computeBerthedPose(dock: DockStation): { x: number; z: number; rotY: number } {
  // Strict open-water clearance outside concrete pier edge & rubber dock fenders (zero pier clipping)
  const distSeaward =
    dock.id === 'DOCK-06' ? -5.8 : dock.sizeClass === 'BIG' ? -6.65 : -5.95;
  const [sx, sz] = localToWorldXZ(dock.x, dock.z, dock.rotY, distSeaward, 0);
  return { x: sx, z: sz, rotY: dock.rotY };
}

const dock1Ship = computeBerthedPose(INITIAL_DOCKS[0]);
const dock2Ship = computeBerthedPose(INITIAL_DOCKS[1]);
const dock3Ship = computeBerthedPose(INITIAL_DOCKS[2]);
const dock4Ship = computeBerthedPose(INITIAL_DOCKS[3]);
const dock5Ship = computeBerthedPose(INITIAL_DOCKS[4]);
const dock6Ship = computeBerthedPose(INITIAL_DOCKS[5]);

const _FALLBACK_VESSELS: VesselEntity[] = [
  {
    id: 'V-01',
    name: 'MV OCEAN TITAN',
    imo: 'IMO 9842110',
    flag: 'Panama',
    sizeClass: 'BIG',
    cargoCategory: 'General Dry',
    dockId: 'DOCK-01',
    berthLabel: 'DOCK-01 · NSIGT',
    x: dock1Ship.x,
    z: dock1Ship.z,
    rotY: dock1Ship.rotY,
    eta: 'Berthed',
    teu: 180,
    priority: 'High',
    unloadedPct: 74,
    exportLoadedPct: 62,
    remainingTime: '2m 15s left',
    status: 'BERTHED',
    stateTicks: 0,
    cameraPose: { position: [-6, 20, -40], target: [dock1Ship.x, 2, dock1Ship.z] },
  },
  {
    id: 'V-02',
    name: 'MV PACIFIC VOYAGER',
    imo: 'IMO 9791456',
    flag: 'Liberia',
    sizeClass: 'BIG',
    cargoCategory: 'Reefer / Cold-Chain',
    dockId: 'DOCK-02',
    berthLabel: 'DOCK-02 · NSICT',
    x: dock2Ship.x,
    z: dock2Ship.z,
    rotY: dock2Ship.rotY,
    eta: 'Berthed',
    teu: 165,
    priority: 'Standard',
    unloadedPct: 42,
    exportLoadedPct: 48,
    remainingTime: '4m 40s left',
    status: 'BERTHED',
    stateTicks: 0,
    cameraPose: { position: [-8, 20, -4], target: [dock2Ship.x, 2, dock2Ship.z] },
  },
  {
    id: 'V-03',
    name: 'MV AURORA',
    imo: 'IMO 9910324',
    flag: 'Singapore',
    sizeClass: 'BIG',
    cargoCategory: 'High-Value Electronics',
    dockId: 'DOCK-03',
    berthLabel: 'DOCK-03 · GTI',
    x: dock3Ship.x,
    z: dock3Ship.z,
    rotY: dock3Ship.rotY,
    eta: 'Berthed',
    teu: 210,
    priority: 'High',
    unloadedPct: 18,
    exportLoadedPct: 22,
    remainingTime: '5m 10s left',
    status: 'BERTHED',
    stateTicks: 0,
    cameraPose: { position: [-18, 22, 86], target: [dock3Ship.x, 2, dock3Ship.z] },
  },
  {
    id: 'V-04',
    name: 'MV KONKAN EXPRESS',
    imo: 'IMO 9654890',
    flag: 'India',
    sizeClass: 'SMALL',
    cargoCategory: 'Hazardous / Chemical',
    dockId: 'DOCK-04',
    berthLabel: 'DOCK-04 · SWB-1',
    x: dock4Ship.x,
    z: dock4Ship.z,
    rotY: dock4Ship.rotY,
    eta: 'Berthed',
    teu: 68,
    priority: 'High',
    unloadedPct: 58,
    exportLoadedPct: 44,
    remainingTime: '2m 55s left',
    status: 'BERTHED',
    stateTicks: 0,
    cameraPose: { position: [-10, 16, 22], target: [dock4Ship.x, 2, dock4Ship.z] },
  },
  {
    id: 'V-05',
    name: 'MV ARABIAN FEEDER',
    imo: 'IMO 9582311',
    flag: 'India',
    sizeClass: 'SMALL',
    cargoCategory: 'General Customs LCL',
    dockId: 'DOCK-05',
    berthLabel: 'DOCK-05 · SWB-2',
    x: dock5Ship.x,
    z: dock5Ship.z,
    rotY: dock5Ship.rotY,
    eta: 'Berthed',
    teu: 54,
    priority: 'Standard',
    unloadedPct: 31,
    exportLoadedPct: 26,
    remainingTime: '4m 05s left',
    status: 'BERTHED',
    stateTicks: 0,
    cameraPose: { position: [-10, 16, 46], target: [dock5Ship.x, 2, dock5Ship.z] },
  },
  {
    id: 'V-06',
    name: 'MV SAHYADRI COASTAL',
    imo: 'IMO 9712884',
    flag: 'Marshall Islands',
    sizeClass: 'SMALL',
    cargoCategory: 'Reefer / Cold-Chain',
    dockId: 'DOCK-06',
    berthLabel: 'DOCK-06 · BPCL',
    x: dock6Ship.x,
    z: dock6Ship.z,
    rotY: dock6Ship.rotY,
    eta: 'Berthed',
    teu: 62,
    priority: 'Standard',
    unloadedPct: 25,
    exportLoadedPct: 19,
    remainingTime: '4m 20s left',
    status: 'BERTHED',
    stateTicks: 0,
    cameraPose: { position: [-40, 18, 118], target: [dock6Ship.x, 2, dock6Ship.z] },
  },
  {
    id: 'V-07',
    name: 'MV INDUS HORIZON',
    imo: 'IMO 9921044',
    flag: 'India',
    sizeClass: 'BIG',
    cargoCategory: 'Export / Import CFS',
    dockId: null,
    berthLabel: 'Elephanta Deep Channel',
    x: -135,
    z: -120,
    rotY: 0.08,
    eta: 'Queued',
    teu: 196,
    priority: 'High',
    unloadedPct: 0,
    exportLoadedPct: 0,
    remainingTime: 'Next BIG Berth',
    status: 'ARRIVING',
    stateTicks: 4,
    cameraPose: { position: [-95, 26, -90], target: [-135, 2, -120] },
  },
  {
    id: 'V-08',
    name: 'MV MALABAR TRADER',
    imo: 'IMO 9689112',
    flag: 'Panama',
    sizeClass: 'SMALL',
    cargoCategory: 'General Customs LCL',
    dockId: null,
    berthLabel: 'Elephanta Channel South',
    x: -146,
    z: 75,
    rotY: -0.35,
    eta: 'Queued',
    teu: 64,
    priority: 'Standard',
    unloadedPct: 0,
    exportLoadedPct: 0,
    remainingTime: 'Next SMALL Berth',
    status: 'ARRIVING',
    stateTicks: 4,
    cameraPose: { position: [-108, 22, 95], target: [-146, 2, 75] },
  },
];

function makeCraneOnDock(
  id: string,
  code: string,
  dock: DockStation,
  localZ: number,
  operator: string,
  shiftManager: string,
  healthPct: number,
  status: 'ACTIVE' | 'MAINTENANCE' | 'STANDBY',
  movesPerHr: number,
  assignedVehicleId: string
): CraneEntity {
  const craneLx = dock.id === 'DOCK-06' ? -0.2 : -0.775;
  const [cx, cz] = localToWorldXZ(dock.x, dock.z, dock.rotY, craneLx, localZ);
  return {
    id,
    code,
    dockId: dock.id,
    sizeClass: dock.sizeClass,
    x: cx,
    z: cz,
    rotY: dock.rotY,
    operator,
    shiftManager,
    healthPct,
    status,
    movesPerHr,
    assignedVehicleId,
  };
}

function computeDepartureVector(
  vesselId: string,
  dockId: string | null,
  fromX: number,
  fromZ: number
): { x: number; z: number; rotY: number } {
  const num = parseInt(vesselId.replace(/\D/g, ''), 10) || 1;
  const fanTable: Record<string, [number, number]> = {
    'DOCK-01': [-920, -190], // West-Northwest outer sea lane (clear south of northern arrivals)
    'DOCK-02': [-940, -15],  // Due West lane
    'DOCK-04': [-900, 145],  // West-Southwest lane
    'DOCK-05': [-820, 330],  // Southwest-West lane
    'DOCK-03': [-680, 560],  // Southwest lane
    'DOCK-06': [-460, 840],  // South-Southwest lane
  };
  let [tx, tz] =
    (dockId && fanTable[dockId]) ||
    (fromZ < -35
      ? fanTable['DOCK-01']
      : fromZ < 5
        ? fanTable['DOCK-02']
        : fromZ < 30
          ? fanTable['DOCK-04']
          : fromZ < 55
            ? fanTable['DOCK-05']
            : fromZ < 88
              ? fanTable['DOCK-03']
              : fanTable['DOCK-06']);

  // Distinct per-vessel lateral lane separation so ships never trace the same sea track
  const laneSpread = ((num % 5) - 2) * 52;
  const dx = tx - fromX;
  const dz = tz - fromZ;
  const len = Math.hypot(dx, dz) || 1;
  tx += (-dz / len) * laneSpread;
  tz += (dx / len) * laneSpread;
  const rotY = Math.atan2(tx - fromX, tz - fromZ);
  return { x: tx, z: tz, rotY };
}

const INITIAL_CRANES: CraneEntity[] = [
  makeCraneOnDock('C-01', 'STS-01', INITIAL_DOCKS[0], -5.5, 'Rajesh Patil', 'A. Kulkarni', 98, 'ACTIVE', 38, 'ITV-317'),
  makeCraneOnDock('C-02', 'STS-02', INITIAL_DOCKS[0], 5.5, 'Amit Deshmukh', 'A. Kulkarni', 96, 'ACTIVE', 36, 'AGV-014'),
  makeCraneOnDock('C-03', 'STS-03', INITIAL_DOCKS[1], -7.0, 'Vikram Nair', 'A. Kulkarni', 99, 'ACTIVE', 40, 'ITV-318'),
  makeCraneOnDock('C-04', 'STS-04', INITIAL_DOCKS[1], 7.0, 'Suresh Jadhav', 'R. Menon', 92, 'ACTIVE', 33, 'AGV-012'),
  makeCraneOnDock('C-05', 'STS-05', INITIAL_DOCKS[2], -7.5, 'Priya Sharma', 'R. Menon', 97, 'ACTIVE', 35, 'ITV-309'),
  makeCraneOnDock('C-06', 'STS-06', INITIAL_DOCKS[2], 7.5, 'Deepak Joshi', 'R. Menon', 95, 'ACTIVE', 34, 'ITV-311'),
  makeCraneOnDock('C-07', 'STS-07', INITIAL_DOCKS[3], 0, 'K. Gaikwad', 'S. Nair', 94, 'ACTIVE', 28, 'ITV-313'),
  makeCraneOnDock('C-08', 'STS-08', INITIAL_DOCKS[4], 0, 'M. Sawant', 'S. Nair', 93, 'ACTIVE', 27, 'ITV-315'),
  makeCraneOnDock('C-09', 'STS-09', INITIAL_DOCKS[5], 0, 'R. Bhosale', 'S. Nair', 96, 'ACTIVE', 29, 'ITV-317'),
];

const INITIAL_VEHICLES: VehicleEntity[] = Array.from({ length: 44 }, (_, idx) => {
  const num = 301 + idx;
  const categories: CargoCategory[] = [
    'General Dry',
    'Reefer / Cold-Chain',
    'High-Value Electronics',
    'Export / Import CFS',
    'Hazardous / Chemical',
    'General Customs LCL',
    'Inland Rail Express',
  ];
  const cat = categories[idx % categories.length];
  return {
    id: `ITV-${num}`,
    cabNumber: String(num),
    driver: idx % 5 === 1 ? 'N. Shinde' : idx % 3 === 0 ? 'R. Deshmukh' : 'S. Pawar',
    coDriver: idx % 6 === 1 ? 'Auto-Assist' : 'Port Fleet',
    fuelPct: 78 + (idx % 20),
    assignedCrane: idx < 13 ? `STS-0${(idx % 9) + 1}` : idx < 22 ? `BLOCK-${['A', 'B', 'C', 'D'][idx % 4]}` : `RMG-0${(idx % 6) + 1}`,
    destination: idx < 22 ? 'YARD / WH' : `BAY-0${(idx % 6) + 1}`,
    cargoCategory: cat,
    cargoBrand: idx % 4 === 0 ? 'maersk' : idx % 4 === 1 ? 'cmacgm' : idx % 4 === 2 ? 'msc' : 'tex',
    status: 'HAULING',
  };
});

// Open Container Yard inside verified Section A & Section B pads + Expanded BMCT Multi-Row Terminal
const INITIAL_BLOCKS: YardBlockEntity[] = [
  { id: 'BLOCK-A', name: 'Block A', role: 'General Dry', xCenter: 10, zCenter: -48, totalCapacity: 2400, occupied: 1580, reservedInbound: 0, rtgCount: 4 },
  { id: 'BLOCK-B', name: 'Block B', role: 'Heavy / Export', xCenter: 10, zCenter: -4, totalCapacity: 2000, occupied: 1320, reservedInbound: 0, rtgCount: 4 },
  { id: 'BLOCK-C', name: 'Block C', role: 'Empty / Transship', xCenter: 10, zCenter: 30, totalCapacity: 1300, occupied: 840, reservedInbound: 0, rtgCount: 2 },
  { id: 'BLOCK-D', name: 'Block D', role: 'Overflow Buffer', xCenter: 8.5, zCenter: 65, totalCapacity: 1800, occupied: 1120, reservedInbound: 0, rtgCount: 2 },
  ...BMCT_BLOCK_SPECS.map((spec) => {
    const [wx, wz] = bmctToWorld(spec.centerLx, 0);
    return {
      id: spec.id,
      name: spec.id,
      role: spec.name,
      xCenter: wx,
      zCenter: wz,
      totalCapacity: spec.maxCapacityTEU,
      occupied: 320,
      reservedInbound: 0,
      rtgCount: 2,
    };
  }),
];

const TRAIN_BRAND_ROTATION: ContainerBrand[] = [
  'maersk',
  'cmacgm',
  'msc',
  'tex',
  'hapag',
  'one',
  'reefer',
  'evergreen',
];

function makeInitialWagons(
  trainId: string,
  trackNumber: number,
  loadedCount: number,
  seed: number
): TrainWagonSlot[] {
  return Array.from({ length: 16 }, (_, idx) => {
    const wagonNumber = idx + 1;
    if (idx >= loadedCount) {
      return { wagonIndex: wagonNumber, container: null };
    }
    const brand = TRAIN_BRAND_ROTATION[(idx * 3 + seed * 5) % TRAIN_BRAND_ROTATION.length];
    return {
      wagonIndex: wagonNumber,
      container: buildDeterministicContainerManifest({
        id: `RAIL-${trainId}-W${wagonNumber}-INIT`,
        brand,
        carrierKind: 'train',
        carrierId: trainId,
        locationText: `Carried by ${trainId} · Track 0${trackNumber} · Wagon #${String(wagonNumber).padStart(2, '0')}`,
      }),
    };
  });
}

const INITIAL_TRAINS: TrainEntity[] = [
  {
    id: 'TRAIN-01',
    corridorCode: 'DFC-N1',
    destination: 'Dadri ICD',
    trackNumber: 1,
    trackOffset: -3.2,
    locoClass: 'WAG-9 #31402',
    locoNumber: '31402',
    locoColor: '#1D5EA8',
    locoStripeColor: '#38BDF8',
    totalWagons: 16,
    loadedCount: 11,
    status: 'LOADING',
    dispatchNonce: 0,
    wagons: makeInitialWagons('TRAIN-01', 1, 11, 1),
  },
  {
    id: 'TRAIN-02',
    corridorCode: 'CONCOR-W2',
    destination: 'Ahmedabad',
    trackNumber: 2,
    trackOffset: -1.6,
    locoClass: 'WAP-7 #30289',
    locoNumber: '30289',
    locoColor: '#CBD5E1',
    locoStripeColor: '#1D5EA8',
    totalWagons: 16,
    loadedCount: 7,
    status: 'LOADING',
    dispatchNonce: 0,
    wagons: makeInitialWagons('TRAIN-02', 2, 7, 2),
  },
  {
    id: 'TRAIN-03',
    corridorCode: 'JNPA-EXP3',
    destination: 'Pune / Nagpur',
    trackNumber: 3,
    trackOffset: 0.0,
    locoClass: 'WDG-4G #49115',
    locoNumber: '49115',
    locoColor: '#C2410C',
    locoStripeColor: '#1D5EA8',
    totalWagons: 16,
    loadedCount: 13,
    status: 'NEAR FULL',
    dispatchNonce: 0,
    wagons: makeInitialWagons('TRAIN-03', 3, 13, 3),
  },
  {
    id: 'TRAIN-04',
    corridorCode: 'MMLP-S4',
    destination: 'Tughlakabad',
    trackNumber: 4,
    trackOffset: 1.6,
    locoClass: 'WAG-9 #31890',
    locoNumber: '31890',
    locoColor: '#15549A',
    locoStripeColor: '#FACC15',
    totalWagons: 16,
    loadedCount: 4,
    status: 'LOADING',
    dispatchNonce: 0,
    wagons: makeInitialWagons('TRAIN-04', 4, 4, 4),
  },
  {
    id: 'TRAIN-05',
    corridorCode: 'JNPA-S5',
    destination: 'Bangalore / ICD',
    trackNumber: 5,
    trackOffset: 3.2,
    locoClass: 'WAG-9 #31944',
    locoNumber: '31944',
    locoColor: '#0F766E',
    locoStripeColor: '#FDE047',
    totalWagons: 16,
    loadedCount: 2,
    status: 'LOADING',
    dispatchNonce: 0,
    wagons: makeInitialWagons('TRAIN-05', 5, 2, 5),
  },
];

// 5 Spaced Specialized JNPT Warehouses on verified Section G pads (X = 52, Z = [-60..-52])
const INITIAL_WAREHOUSES: WarehouseEntity[] = [
  { id: 'WH-01', name: 'Cold Storage Hub', subtitle: 'COLD-CHAIN REEFER', cargoCategory: 'Reefer / Cold-Chain', xCenter: 52, zCenter: -60, totalCapacity: 120, occupied: 86, color: '#38bdf8' },
  { id: 'WH-02', name: 'Bonded & Retail 3PL', subtitle: 'HIGH-VALUE TECH', cargoCategory: 'High-Value Electronics', xCenter: 52, zCenter: -32, totalCapacity: 100, occupied: 68, color: '#a78bfa' },
  { id: 'WH-03', name: 'CFS Import Warehouse-1', subtitle: 'EXPORT / IMPORT CFS', cargoCategory: 'Export / Import CFS', xCenter: 52, zCenter: -4, totalCapacity: 140, occupied: 96, color: '#60a5fa' },
  { id: 'WH-04', name: 'Hazmat & Liquid Annex', subtitle: 'HAZMAT / CHEMICAL', cargoCategory: 'Hazardous / Chemical', xCenter: 52, zCenter: 24, totalCapacity: 80, occupied: 46, color: '#f59e0b' },
  { id: 'WH-05', name: 'Customs DPD & Scanner', subtitle: 'CUSTOMS LCL + SCANNER', cargoCategory: 'General Customs LCL', xCenter: 52, zCenter: 52, totalCapacity: 130, occupied: 82, color: '#2dd4bf' },
];

function formatClockTime(): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date());
  } catch {
    const d = new Date(Date.now() + 19800000);
    return d.toISOString().slice(11, 19);
  }
}

export function getRouteTargetForCategory(
  category: CargoCategory,
  warehouses: WarehouseEntity[],
  blocks: YardBlockEntity[],
  railPriority: boolean
): { kind: 'yard' | 'warehouse' | 'rail'; id: string; label: string; color: string } {
  if (railPriority || category === 'Inland Rail Express') {
    return { kind: 'rail', id: 'RAIL-01', label: 'JNPA ICD Rail Terminal', color: CATEGORY_COLORS['Inland Rail Express'] };
  }
  const wh = warehouses.find((w) => w.cargoCategory === category);
  if (wh) {
    if (wh.occupied / wh.totalCapacity >= 0.95) {
      const overflow = blocks.find((b) => b.id === 'BLOCK-D') || blocks[0];
      return { kind: 'yard', id: overflow.id, label: `${overflow.name} (Overflow)`, color: CATEGORY_COLORS['General Dry'] };
    }
    return { kind: 'warehouse', id: wh.id, label: wh.id, color: wh.color };
  }
  const bestBlock = [...blocks].sort(
    (a, b) => (b.totalCapacity - b.occupied) - (a.totalCapacity - a.occupied)
  )[0];
  return { kind: 'yard', id: bestBlock.id, label: bestBlock.name, color: CATEGORY_COLORS['General Dry'] };
}

export interface PortStoreState {
  activeSector: SectorType;
  userRole: OfficerRole;
  cameraPreset: CameraPresetId;
  customCameraPose: CameraPose | null;
  cameraRequestNonce: number;
  fullView: boolean;
  nightMode: boolean;
  hologramMode: boolean;
  pipeXRayActive: boolean;
  pipeXRayFilter: PipeProductFilter;
  indiaMapOpen: boolean;
  showDataAudit: boolean;
  showPerfPill: boolean;
  showCompareModal: boolean;
  mobilePanel: 'none' | 'ships' | 'storage' | 'ops' | 'voice';
  selectedEntity: SelectedEntity;
  selectedContainer: ContainerManifest | null;
  validationAlert: ValidationAlert | null;
  highlightedDockId: string | null;
  hoveredShip: { shipId: string; x: number; y: number } | null;

  gisAudit: GisAuditSummary;

  layers: {
    docks: boolean;
    cranes: boolean;
    vehicles: boolean;
    yardBlocks: boolean;
    warehouses: boolean;
    rail: boolean;
    roads: boolean;
    nature: boolean;
    weather: boolean;
    callouts: boolean;
    zoningMap: boolean;
    labels: boolean;
    truckIds: boolean;
    allRouteSplines: boolean;
  };

  whatIf: {
    vesselSurge: boolean;
    craneC04Maintenance: boolean;
    railPriority: boolean;
    yardCongestion: number;
  };

  weatherMode: WeatherMode;
  weatherAffectsOps: boolean;
  simPaused: boolean;
  simSpeed: 0.5 | 1 | 2 | 4;
  eventFilter: 'ALL' | 'OPS' | 'ALERTS' | 'WEATHER';

  timelineMinutes: number;
  tickCount: number;
  avgTurnaroundSec: number;
  lifecycleMovesPerMin: number;
  approvedAllocations: number;
  activeCategoryHighlight: CargoCategory;
  highlightFlashUntil: number;

  railLoadedWagons: number;
  railTotalWagons: number;
  trainDispatchCount: number;
  trainDispatchNonce: number;
  fleetSummary: FleetDutySummary;

  trains: TrainEntity[];
  docks: DockStation[];
  vessels: VesselEntity[];
  cranes: CraneEntity[];
  vehicles: VehicleEntity[];
  blocks: YardBlockEntity[];
  warehouses: WarehouseEntity[];
  tankFarm: TankFarmSnapshot;
  lifecycle: LifecycleStage[];
  eventStream: EventLogItem[];
  shipfinder: ShipFinderSyncState;

  searchQuery: string;
  searchResults: VesselSearchItem[];
  vesselSearchCache: Record<string, VesselSearchItem[]>;
  searchStatus: {
    syncing: boolean;
    fromCache: boolean;
    message: string;
    error: string | null;
  };
  nearbyVessels: NearbyVesselItem[];
  nearbyMeta: NearbyMeta;
  nearbyRadiusNm: number;
  nearbyAnchorMmsi: string;
  nearbyStatus: {
    syncing: boolean;
    message: string;
    error: string | null;
  };

  setActiveSector: (s: SectorType) => void;
  setUserRole: (r: OfficerRole) => void;
  setCameraPreset: (preset: CameraPresetId) => void;
  flyToPose: (pose: CameraPose) => void;
  setFullView: (v: boolean) => void;
  setNightMode: (v: boolean) => void;
  setHologramMode: (v: boolean) => void;
  setPipeXRayActive: (active: boolean) => void;
  setPipeXRayFilter: (filter: PipeProductFilter) => void;
  setIndiaMapOpen: (v: boolean) => void;
  setShowDataAudit: (v: boolean) => void;
  setShowPerfPill: (v: boolean) => void;
  setShowCompareModal: (v: boolean) => void;
  setMobilePanel: (panel: 'none' | 'ships' | 'storage' | 'ops' | 'voice') => void;
  toggleMobilePanel: (panel: 'ships' | 'storage' | 'ops' | 'voice') => void;
  setSelectedEntity: (entity: SelectedEntity) => void;
  selectContainer: (manifest: ContainerManifest | null) => void;
  setHoveredShip: (hovered: { shipId: string; x: number; y: number } | null) => void;
  setGisAudit: (audit: GisAuditSummary) => void;
  clearValidationAlert: () => void;
  toggleLayer: (key: keyof PortStoreState['layers']) => void;
  toggleWhatIf: (key: 'vesselSurge' | 'craneC04Maintenance' | 'railPriority') => void;
  setYardCongestion: (val: number) => void;
  setTimelineMinutes: (mins: number) => void;
  setWeatherMode: (mode: WeatherMode) => void;
  setWeatherAffectsOps: (v: boolean) => void;
  toggleSimPause: () => void;
  setSimSpeed: (spd: 0.5 | 1 | 2 | 4) => void;
  setEventFilter: (f: 'ALL' | 'OPS' | 'ALERTS' | 'WEATHER') => void;

  assignVesselToDock: (vesselId: string, dockId: string) => { ok: boolean; message: string };
  departVessel: (vesselId: string) => void;
  approveAiAllocation: () => void;
  spawnArrivingShip: (sizeClass: ShipSizeClass, cargoCategory: CargoCategory) => void;
  deployRailContainer: (trainId: string, wagonIdx0: number, brand: ContainerBrand, cycleKey?: number) => void;
  loadRailWagon: (trainId?: string) => void;
  dispatchTrain: (trainId?: string, forceManual?: boolean) => void;
  markTrainTrackClear: (trainId: string) => void;
  startIncomingEmptyTrain: (trainId: string) => void;
  completeTrainArrival: (trainId: string) => void;
  recordDelivery: (cargoCategory: CargoCategory) => void;
  toggleTankMov: (tankId: string) => void;
  toggleTankPump: (pumpId: string) => void;
  toggleTankCustoms: (tankId: string) => void;
  triggerTankFarmDeluge: () => void;
  toggleTankFarmEsd: () => void;
  addZone3SafetyEvent: (message: string, focusKind?: 'tankFarm' | 'tank' | 'tanker', focusId?: string) => void;
  syncLedgerToStore: () => void;
  stepSimulation: () => void;
  syncShipFinder: () => Promise<void>;
  syncPortMetadata: () => Promise<void>;
  filterVesselsLocal: (query: string) => void;
  searchVesselsLive: (keywords: string) => Promise<void>;
  setNearbyRadiusNm: (radiusNm: number) => void;
  setNearbyAnchorMmsi: (mmsi: string) => void;
  syncVesselsNearby: (radiusNm?: number, targetMmsi?: string) => Promise<void>;
}

const initialShipFinder = loadInitialShipFinderSnapshot();
const normalizedInitial = normalizeShipFinderToPortState(
  initialShipFinder.snapshot,
  INITIAL_DOCKS,
  INITIAL_CRANES,
  _FALLBACK_VESSELS
);
const initialNearbyAndCache = resolveInitialNearbyAndCache();

let lastLedgerSnapshotSync = -1;

export const usePortStore = create<PortStoreState>((set, get) => ({
  activeSector: 'ALL_OPS',
  userRole: 'MANAGER',
  cameraPreset: 'free',
  customCameraPose: null,
  cameraRequestNonce: 0,
  fullView: false,
  nightMode: false,
  hologramMode: false,
  pipeXRayActive: false,
  pipeXRayFilter: 'ALL',
  indiaMapOpen: false,
  showDataAudit: false,
  showPerfPill: typeof window !== 'undefined' ? window.innerWidth >= 640 : true,
  showCompareModal: false,
  mobilePanel: 'none',
  selectedEntity: null,
  selectedContainer: null,
  validationAlert: null,
  highlightedDockId: null,
  hoveredShip: null,

  gisAudit: {
    loaded: false,
    error: null,
    totalFeatures: 0,
    piers: 0,
    roads: 0,
    railways: 0,
    buildings: 0,
    tanks: 0,
    coastlines: 0,
    water: 0,
    landuse: 0,
    natural: 0,
  },

  layers: {
    docks: true,
    cranes: true,
    vehicles: true,
    yardBlocks: true,
    warehouses: true,
    rail: true,
    roads: true,
    nature: true,
    weather: true,
    callouts: true,
    zoningMap: false,
    labels: false,
    truckIds: true,
    allRouteSplines: false,
  },

  whatIf: {
    vesselSurge: false,
    craneC04Maintenance: false,
    railPriority: false,
    yardCongestion: 25,
  },

  weatherMode: 'CLEAR_WINTER',
  weatherAffectsOps: true,
  simPaused: false,
  simSpeed: 1,
  eventFilter: 'ALL',

  timelineMinutes: 0,
  tickCount: 0,
  avgTurnaroundSec: 318,
  lifecycleMovesPerMin: 0,
  approvedAllocations: 0,
  activeCategoryHighlight: 'High-Value Electronics',
  highlightFlashUntil: 0,

  railLoadedWagons: INITIAL_TRAINS.reduce((acc, tr) => acc + tr.loadedCount, 0),
  railTotalWagons: INITIAL_TRAINS.length * 16,
  trainDispatchCount: 0,
  trainDispatchNonce: 0,


  fleetSummary: {
    totalTrucks: 44,
    activeTrucks: 44,
    idleTrucks: 0,
    activeCranes: 13,
    totalCranes: 13,
    trucksPerDock: {
      'DOCK-01': 4,
      'DOCK-02': 4,
      'DOCK-03': 4,
      'DOCK-04': 2,
      'DOCK-05': 2,
      'DOCK-06': 2,
      'BMCT-A': 4,
      'BMCT-B': 4,
    },
    craneStates: {},
  },

  trains: INITIAL_TRAINS,

  shipfinder: {
    mode: initialShipFinder.snapshot.source,
    syncing: false,
    lastSyncedAt: initialShipFinder.meta.lastSyncedAt ?? initialShipFinder.snapshot.fetchedAt,
    endpoint: initialShipFinder.snapshot.endpoint,
    portCode: initialShipFinder.snapshot.portCode,
    portInfo: normalizedInitial.portInfo,
    callsUsedSession: 0,
    callsUsedTotal: initialShipFinder.meta.callsUsedTotal,
    statusMessage:
      initialShipFinder.snapshot.source === 'cache'
        ? 'Cached ShipFinder Snapshot (localStorage)'
        : 'Cached ShipFinder Snapshot (shipfinderSeed.json)',
    lastError: null,
  },

  searchQuery: '',
  searchResults: [],
  vesselSearchCache: initialNearbyAndCache.vesselSearchCache,

  searchStatus: {
    syncing: false,
    fromCache: true,
    message: 'Type to filter offline (0 API calls)',
    error: null,
  },

  nearbyVessels: initialNearbyAndCache.nearbyVessels,
  nearbyMeta: initialNearbyAndCache.nearbyMeta,
  nearbyRadiusNm: initialNearbyAndCache.nearbyMeta.radiusNm ?? 15,

  nearbyAnchorMmsi:
    initialNearbyAndCache.nearbyMeta.anchorMmsi ??
    normalizedInitial.vessels.find(
      (v) => v.mmsi && /^\d{9}$/.test(v.mmsi)
    )?.mmsi ??
    '419001421',

  nearbyStatus: {
    syncing: false,
    message: 'Cached INNSA Nearby Snapshot (10 NM API radius · 0 calls)',
    error: null,
  },
  docks: normalizedInitial.docks,
  vessels: normalizedInitial.vessels.length > 0
    ? normalizedInitial.vessels
    : _FALLBACK_VESSELS,
  cranes: normalizedInitial.cranes,
  vehicles: INITIAL_VEHICLES,
  blocks: INITIAL_BLOCKS,
  warehouses: INITIAL_WAREHOUSES,
  tankFarm: tankFarmSim.getSnapshot(),
  lifecycle: [
    { bucket: 'ON_SHIP', stage: 'On Ship', count: 0 },
    { bucket: 'IN_STORAGE', stage: 'In Storage', count: 0 },
    { bucket: 'CRANE_RAIL', stage: 'Crane / Rail', count: 0 },
    { bucket: 'IN_TRANSIT', stage: 'In Transit', count: 0 },
    { bucket: 'DISPATCHED', stage: 'Dispatched', count: 0 },
  ],
  eventStream: [

    {
      id: 'E-1',
      time: formatClockTime(),
      tag: 'CRANE',
      message: `STS-01 & STS-02 unloading ${normalizedInitial.vessels[0]?.name ?? 'MV OCEAN TITAN'} at NSIGT Pier → Open Yard.`,
      focusKind: 'dock',
      focusId: 'DOCK-01',
    },
    {
      id: 'E-2',
      time: formatClockTime(),
      tag: 'STORAGE',
      message: 'WH-01 Cold Storage Hub receiving Reefer boxes via NSFT Approach Bridge.',
      focusKind: 'warehouse',
      focusId: 'WH-01',
    },
    {
      id: 'E-3',
      time: formatClockTime(),
      tag: 'WEATHER',
      message: WEATHER_PRESETS.CLEAR_WINTER.imdBulletin,
    },
    {
      id: 'E-4',
      time: formatClockTime(),
      tag: 'AI',
      message: `GOES AI ready: Assign ${normalizedInitial.vessels.find((v) => v.status === 'ARRIVING')?.name ?? 'arriving vessel'} to GTI Deep Berth (DOCK-03) + WH-02.`,
    },
  ],

  setActiveSector: (sector) => {
    const role = get().userRole;
    const targetSector = role === 'MANAGER' ? sector : ROLE_TO_SECTOR[role];
    set({ activeSector: targetSector });
  },

  setUserRole: (role) => {
    set({
      userRole: role,
      activeSector: ROLE_TO_SECTOR[role],
    });
  },

  setCameraPreset: (preset) =>
    set((s) => ({
      cameraPreset: preset,
      customCameraPose: null,
      cameraRequestNonce: s.cameraRequestNonce + 1,
    })),

  flyToPose: (pose) =>
    set((s) => ({
      customCameraPose: pose,
      cameraRequestNonce: s.cameraRequestNonce + 1,
    })),

  setFullView: (v) => set({ fullView: v }),
  setNightMode: (v) => set({ nightMode: v }),
  setHologramMode: (v) => set({ hologramMode: v }),
  setPipeXRayActive: (active) =>
    set((s) => ({
      pipeXRayActive: active,
      selectedEntity: active
        ? { kind: 'pipeXRay', id: 'BPCL-CORRIDOR' }
        : s.selectedEntity?.kind === 'pipeXRay'
          ? null
          : s.selectedEntity,
    })),
  setPipeXRayFilter: (filter) => set({ pipeXRayFilter: filter }),
  setIndiaMapOpen: (v) => set({ indiaMapOpen: v }),
  setShowDataAudit: (v) => set({ showDataAudit: v }),
  setShowPerfPill: (v) => set({ showPerfPill: v }),
  setShowCompareModal: (v) => {
    if (!isDockOrManagerRole(get().userRole)) {
      set({ showCompareModal: false });
      return;
    }
    set({ showCompareModal: v });
  },
  setMobilePanel: (panel) => set({ mobilePanel: panel }),
  toggleMobilePanel: (panel) =>
    set((s) => ({ mobilePanel: s.mobilePanel === panel ? 'none' : panel })),
  setSelectedEntity: (entity) =>
    set((s) => {
      const nextState = {
        selectedEntity: entity,
        selectedContainer:
          entity?.kind === 'container' ? s.selectedContainer : null,
        pipeXRayActive:
          entity === null
            ? false
            : entity.kind === 'pipeXRay'
              ? true
              : s.pipeXRayActive,
      };

      if (entity?.kind === 'vessel') {
        const matched = s.vessels.find((v) => v.id === entity.id);

        if (matched?.mmsi && /^\d{9}$/.test(matched.mmsi)) {
          return {
            ...nextState,
            nearbyAnchorMmsi: matched.mmsi,
          };
        }
      }

      return nextState;
    }),

  selectContainer: (manifest) =>
    set(
      manifest
        ? {
          selectedEntity: { kind: 'container', id: manifest.id },
          selectedContainer: manifest,
        }
        : { selectedEntity: null, selectedContainer: null }
    ),

  setHoveredShip: (hovered) => set({ hoveredShip: hovered }),
  setGisAudit: (audit) => set({ gisAudit: audit }),
  clearValidationAlert: () => set({ validationAlert: null, highlightedDockId: null }),

  toggleLayer: (key) =>
    set((s) => ({
      layers: { ...s.layers, [key]: !s.layers[key] },
    })),

  toggleWhatIf: (key) => {
    const s = get();
    if (!isDockOrManagerRole(s.userRole)) return;
    if (key === 'railPriority' && s.userRole !== 'MANAGER') return;
    const nextVal = !s.whatIf[key];
    const nextWhatIf = { ...s.whatIf, [key]: nextVal };
    const nextCranes = s.cranes.map((c) => {
      if (c.code === 'STS-04') {
        return { ...c, status: nextWhatIf.craneC04Maintenance ? ('MAINTENANCE' as const) : ('ACTIVE' as const) };
      }
      return c;
    });
    const msg =
      key === 'vesselSurge'
        ? nextVal
          ? 'What-If Surge ON: 2 extra ships (+1 BIG, +1 SMALL) queued in Elephanta Channel TSS.'
          : 'What-If Surge OFF: channel arrival rate normalized.'
        : key === 'craneC04Maintenance'
          ? nextVal
            ? 'What-If: STS-04 placed into amber maintenance lock (trucks rerouted to STS-03).'
            : 'What-If: STS-04 returned to active hoist service.'
          : nextVal
            ? 'What-If: Dispatch Mode set to Inland Rail Priority (TRAIN-01..05 boost).'
            : 'What-If: Balanced Yard/Warehouse/Rail routing restored.';

    set({
      whatIf: nextWhatIf,
      cranes: nextCranes,
      activeCategoryHighlight: nextWhatIf.railPriority ? 'Inland Rail Express' : s.activeCategoryHighlight,
      eventStream: [
        {
          id: `W-${Date.now()}`,
          time: formatClockTime(),
          tag: 'ALERT',
          message: msg,
          focusKind: key === 'craneC04Maintenance' ? 'crane' : key === 'railPriority' ? 'rail' : 'vessel',
          focusId: key === 'craneC04Maintenance' ? 'C-04' : key === 'railPriority' ? 'TRAIN-01' : 'V-07',
        },
        ...s.eventStream.slice(0, 14),
      ],
    });

    if (key === 'vesselSurge' && nextVal) {
      get().spawnArrivingShip('BIG', 'General Dry');
      get().spawnArrivingShip('SMALL', 'General Customs LCL');
    } else if (key === 'vesselSurge' && !nextVal) {
      set((curr) => ({
        vessels: curr.vessels.filter((v, idx) => idx < 8 || v.status !== 'ARRIVING'),
      }));
    }
  },

  setYardCongestion: (val) =>
    set((s) => ({
      whatIf: { ...s.whatIf, yardCongestion: Math.max(0, Math.min(50, val)) },
    })),

  setTimelineMinutes: (mins) => set({ timelineMinutes: Math.max(0, Math.min(30, mins)) }),

  setWeatherMode: (mode) =>
    set((s) => {
      const p = WEATHER_PRESETS[mode];
      return {
        weatherMode: mode,
        eventStream: [
          {
            id: `WX-${Date.now()}`,
            time: formatClockTime(),
            tag: 'WEATHER',
            message: p.imdBulletin,
          },
          ...s.eventStream.slice(0, 14),
        ],
      };
    }),

  setWeatherAffectsOps: (v) =>
    set((s) => ({
      weatherAffectsOps: v,
      eventStream: [
        {
          id: `WXO-${Date.now()}`,
          time: formatClockTime(),
          tag: 'WEATHER',
          message: v
            ? 'Operational weather response ENABLED (wind/rain/cyclone rules govern vessels, cranes & ITVs).'
            : 'Operational weather response OVERRIDDEN (3D weather visuals only; normal ops speeds).',
        },
        ...s.eventStream.slice(0, 14),
      ],
    })),

  toggleSimPause: () => set((s) => ({ simPaused: !s.simPaused })),
  setSimSpeed: (spd) => set({ simSpeed: spd }),
  setEventFilter: (f) => set({ eventFilter: f }),

  assignVesselToDock: (vesselId, dockId) => {
    const s = get();
    if (!isDockOrManagerRole(s.userRole)) {
      return { ok: false, message: 'Restricted to Manager and Dock Officer roles.' };
    }
    const vessel = s.vessels.find((v) => v.id === vesselId);
    const dock = s.docks.find((d) => d.id === dockId);
    if (!vessel || !dock) return { ok: false, message: 'Invalid vessel or dock.' };

    if (vessel.sizeClass === 'BIG' && dock.sizeClass === 'SMALL') {
      const nearestFreeBig = s.docks.find((d) => d.sizeClass === 'BIG' && !d.assignedVesselId);
      const message = 'Draft & length mismatch: BIG vessels require DOCK-01 to DOCK-03';
      set({
        validationAlert: {
          id: Date.now(),
          message,
          suggestedDockId: nearestFreeBig?.id,
        },
        highlightedDockId: nearestFreeBig?.id ?? null,
        eventStream: [
          { id: `ERR-${Date.now()}`, time: formatClockTime(), tag: 'ALERT', message: `${vessel.name}: ${message}` },
          ...s.eventStream.slice(0, 9),
        ],
      });
      return { ok: false, message };
    }

    if (dock.assignedVesselId && dock.assignedVesselId !== vesselId) {
      const message = `${dock.id} is already occupied.`;
      set({ validationAlert: { id: Date.now(), message } });
      return { ok: false, message };
    }

    const route = getRouteTargetForCategory(vessel.cargoCategory, s.warehouses, s.blocks, s.whatIf.railPriority);
    const berthedPose = computeBerthedPose(dock);
    const [camX, camZ] = localToWorldXZ(dock.x, dock.z, dock.rotY, 18, 22);

    set({
      validationAlert: null,
      highlightedDockId: dock.id,
      activeCategoryHighlight: vessel.cargoCategory,
      highlightFlashUntil: Date.now() + 8000,
      docks: s.docks.map((d) => {
        if (d.id === dock.id) return { ...d, assignedVesselId: vessel.id };
        if (d.assignedVesselId === vessel.id) return { ...d, assignedVesselId: null };
        return d;
      }),
      vessels: s.vessels.map((v) =>
        v.id === vessel.id
          ? {
            ...v,
            dockId: dock.id,
            berthLabel: `${dock.id} · ${dock.terminalCode}`,
            x: berthedPose.x,
            z: berthedPose.z,
            rotY: berthedPose.rotY,
            eta: 'Berthed',
            status: 'BERTHED',
            unloadedPct: v.dockId === dock.id ? v.unloadedPct : 0,
            exportLoadedPct: v.dockId === dock.id ? v.exportLoadedPct : 0,
            stateTicks: 0,
            remainingTime: '3m 45s left',
            cameraPose: { position: [camX, 22, camZ], target: [berthedPose.x, 2, berthedPose.z] },
          }
          : v
      ),
      cranes: s.cranes.map((c) =>
        dock.craneIds.includes(c.id) && c.status !== 'MAINTENANCE' ? { ...c, status: 'ACTIVE' } : c
      ),
      eventStream: [
        {
          id: `D-${Date.now()}`,
          time: formatClockTime(),
          tag: 'DOCK',
          message: `Assigned ${vessel.name} (${vessel.sizeClass}) → ${dock.id} (${dock.terminalCode}) → ${route.label}.`,
        },
        ...s.eventStream.slice(0, 9),
      ],
    });

    return { ok: true, message: `Assigned ${vessel.name} to ${dock.id}` };
  },

  departVessel: (vesselId) => {
    const s = get();
    if (!isDockOrManagerRole(s.userRole)) return;
    const vessel = s.vessels.find((v) => v.id === vesselId);
    if (!vessel || !vessel.dockId) return;
    const dock = s.docks.find((d) => d.id === vessel.dockId);
    const dep = computeDepartureVector(vessel.id, dock?.id ?? vessel.dockId, vessel.x, vessel.z);

    set({
      docks: s.docks.map((d) =>
        d.id === vessel.dockId ? { ...d, assignedVesselId: null } : d
      ),
      cranes: s.cranes.map((c) =>
        dock?.craneIds.includes(c.id) && c.status !== 'MAINTENANCE' ? { ...c, status: 'STANDBY' } : c
      ),
      vessels: s.vessels.map((v) =>
        v.id === vesselId
          ? {
            ...v,
            dockId: null,
            berthLabel: 'Sailing to Arabian Sea',
            x: dep.x,
            z: dep.z,
            rotY: dep.rotY,
            eta: 'Departing',
            status: 'DEPARTING',
            stateTicks: 0,
            remainingTime: 'Outbound Horizon',
            cameraPose: {
              position: [vessel.x - 52, 28, vessel.z + (dep.z - vessel.z) * 0.08],
              target: [vessel.x + (dep.x - vessel.x) * 0.12, 2, vessel.z + (dep.z - vessel.z) * 0.12],
            },
          }
          : v
      ),
      eventStream: [
        {
          id: `DEP-${Date.now()}`,
          time: formatClockTime(),
          tag: 'DOCK',
          message: `${vessel.name} casted off from ${dock?.id ?? 'berth'} — sailing out to open Arabian Sea.`,
        },
        ...s.eventStream.slice(0, 9),
      ],
    });
  },

  approveAiAllocation: () => {
    const s = get();
    if (!isDockOrManagerRole(s.userRole)) return;
    const arriving = s.vessels.find((v) => v.status === 'ARRIVING');
    if (arriving) {
      const compatibleDock =
        arriving.sizeClass === 'BIG'
          ? s.docks.find((d) => d.sizeClass === 'BIG' && !d.assignedVesselId)
          : s.docks.find((d) => d.sizeClass === 'SMALL' && !d.assignedVesselId) ||
          s.docks.find((d) => d.sizeClass === 'BIG' && !d.assignedVesselId);

      if (compatibleDock) {
        get().assignVesselToDock(arriving.id, compatibleDock.id);
        const route = getRouteTargetForCategory(arriving.cargoCategory, s.warehouses, s.blocks, s.whatIf.railPriority);
        set((curr) => ({
          approvedAllocations: curr.approvedAllocations + 1,
          avgTurnaroundSec: Math.max(245, curr.avgTurnaroundSec - 18),
          warehouses: curr.warehouses.map((w) =>
            route.kind === 'warehouse' && w.id === route.id
              ? { ...w, occupied: Math.min(w.totalCapacity, w.occupied + 4) }
              : w
          ),
          blocks: curr.blocks.map((b) =>
            route.kind === 'yard' && b.id === route.id
              ? { ...b, occupied: Math.min(b.totalCapacity, b.occupied + 4) }
              : b
          ),
          eventStream: [
            {
              id: `AI-${Date.now()}`,
              time: formatClockTime(),
              tag: 'AI',
              message: `AI Approved: ${arriving.name} berthed at ${compatibleDock.id}; routing ${arriving.cargoCategory} to ${route.label}.`,
            },
            ...curr.eventStream.slice(0, 9),
          ],
        }));
        return;
      }
    }

    set((curr) => ({
      approvedAllocations: curr.approvedAllocations + 1,
      avgTurnaroundSec: Math.max(240, curr.avgTurnaroundSec - 12),
      highlightFlashUntil: Date.now() + 6000,
      eventStream: [
        {
          id: `AI-${Date.now()}`,
          time: formatClockTime(),
          tag: 'AI',
          message: `AI Rebalanced bridge ITV & RMG corridors (-12s avg turnaround).`,
        },
        ...curr.eventStream.slice(0, 9),
      ],
    }));
  },

  spawnArrivingShip: (sizeClass, cargoCategory) => {
    const s = get();
    if (!isDockOrManagerRole(s.userRole)) return;
    const id = `V-${s.vessels.length + 1}`;
    const num = 10 + s.vessels.length;
    const namesBig = ['MV ARABIAN STAR', 'MV MAERSK MUMBAI', 'MV MSC NHAVA', 'MV INDUS GIANT'];
    const namesSmall = ['MV KONKAN PRIDE', 'MV MALABAR LINK', 'MV GUJARAT FEEDER', 'MV GOA SHUTTLE'];
    const flags = ['India', 'Panama', 'Liberia', 'Singapore'];
    const name =
      sizeClass === 'BIG'
        ? namesBig[num % namesBig.length]
        : namesSmall[num % namesSmall.length];

    const slotOffset = (s.vessels.length % 3) * 18;
    const xPos = sizeClass === 'BIG' ? -72 - (s.vessels.length % 2) * 14 : -92 - (s.vessels.length % 2) * 10;
    const zPos = sizeClass === 'BIG' ? -45 + slotOffset : 48 + slotOffset * 0.6;
    const newVessel: VesselEntity = {
      id,
      name,
      imo: `IMO ${9810000 + num * 437}`,
      flag: flags[num % flags.length],
      sizeClass,
      cargoCategory,
      dockId: null,
      berthLabel: 'Elephanta Channel',
      x: xPos,
      z: zPos,
      rotY: 0.12,
      eta: 'Arriving',
      teu: sizeClass === 'BIG' ? 190 : 64,
      priority: 'High',
      unloadedPct: 0,
      exportLoadedPct: 0,
      stateTicks: 0,
      remainingTime: `Needs ${sizeClass} Dock`,
      status: 'ARRIVING',
      cameraPose: { position: [xPos + 34, 24, zPos + 30], target: [xPos, 2, zPos] },
    };

    set({
      vessels: [...s.vessels, newVessel],
      eventStream: [
        {
          id: `SP-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          time: formatClockTime(),
          tag: 'DOCK',
          message: `Spawned ${name} (${sizeClass}, ${cargoCategory}) approaching from Arabian Sea.`,
        },
        ...s.eventStream.slice(0, 9),
      ],
    });
  },

  deployRailContainer: (trainId, wagonIdx0, brand, cycleKey) => {
    const s = get();
    const target = s.trains.find((t) => t.id === trainId);
    if (!target || target.status === 'DEPARTING' || target.status === 'ARRIVING') return;
    if (wagonIdx0 < 0 || wagonIdx0 >= target.totalWagons) return;
    if (target.wagons[wagonIdx0]?.container) return;

    const wagonNumber = wagonIdx0 + 1;
    const manifest = buildDeterministicContainerManifest({
      id: `RAIL-${trainId}-W${wagonNumber}-${cycleKey ?? Date.now()}`,
      brand,
      carrierKind: 'train',
      carrierId: trainId,
      locationText: `Carried by ${trainId} · Track 0${target.trackNumber} · Wagon #${String(wagonNumber).padStart(2, '0')}`,
    });

    const nextWagons = target.wagons.map((slot, idx) =>
      idx === wagonIdx0 ? { ...slot, container: manifest } : slot
    );
    const nextLoaded = nextWagons.filter((w) => w.container !== null).length;
    const updatedTrains: TrainEntity[] = s.trains.map((tr) => {
      if (tr.id !== trainId) return tr;
      return {
        ...tr,
        wagons: nextWagons,
        loadedCount: nextLoaded,
        status: nextLoaded >= 13 ? 'NEAR FULL' : 'LOADING',
      };
    });

    const totalLoaded = updatedTrains.reduce((acc, tr) => acc + tr.loadedCount, 0);
    set({
      trains: updatedTrains,
      railLoadedWagons: totalLoaded,
    });
  },

  loadRailWagon: (trainId) => {
    const s = get();
    const target =
      (trainId ? s.trains.find((t) => t.id === trainId) : null) ||
      s.trains.find((t) => (t.status === 'LOADING' || t.status === 'NEAR FULL') && t.loadedCount < t.totalWagons);
    if (!target) return;
    const emptyIdx = target.wagons.findIndex((w) => w.container === null);
    if (emptyIdx < 0) return;
    const brand = TRAIN_BRAND_ROTATION[(emptyIdx + target.trackNumber) % TRAIN_BRAND_ROTATION.length];
    get().deployRailContainer(target.id, emptyIdx, brand);
  },

  dispatchTrain: (trainId, forceManual = false) => {
    const s = get();
    const target =
      (trainId ? s.trains.find((t) => t.id === trainId) : null) ||
      s.trains.find((t) => t.status === 'NEAR FULL' || t.status === 'LOADING');
    if (!target || target.status === 'DEPARTING' || target.status === 'ARRIVING' || target.status === 'TRACK CLEAR') return;

    const liveLoaded = getTrainLoadedCount(target.id as TrainId);
    // Strict full-load guard: automatic dispatch ONLY runs when ledger proves all 16 wagons are loaded
    if (!forceManual && liveLoaded < 16) {
      return;
    }

    const hs = liveTrainHandshake.get(target.id as TrainId);
    if (hs) {
      if (forceManual) hs.manualDispatchRequested = true;
      hs.status = 'DEPARTING';
      hs.signalGreen = true;
    }

    const updatedTrains = s.trains.map((tr) =>
      tr.id === target.id
        ? { ...tr, loadedCount: liveLoaded, status: 'DEPARTING' as const, dispatchNonce: tr.dispatchNonce + 1 }
        : tr
    );
    set({
      trains: updatedTrains,
      trainDispatchCount: s.trainDispatchCount + 1,
      trainDispatchNonce: s.trainDispatchNonce + 1,
      eventStream: [
        {
          id: `RL-${Date.now()}-${target.id}`,
          time: formatClockTime(),
          tag: 'RAIL',
          message:
            !forceManual || liveLoaded >= 16
              ? `${target.id} FULL (16/16 TEU) — auto-departing to DFC Mainline.`
              : `${target.id} (${target.corridorCode} · ${target.destination}) manually dispatched Track 0${target.trackNumber} (${liveLoaded}/16 TEU).`,
          focusKind: 'rail',
          focusId: target.id,
        },
        ...s.eventStream.slice(0, 14),
      ],
    });
  },

  markTrainTrackClear: (trainId) => {
    const s = get();
    const updatedTrains = s.trains.map((tr) =>
      tr.id === trainId
        ? {
          ...tr,
          loadedCount: 0,
          status: 'TRACK CLEAR' as const,
          wagons: makeInitialWagons(trainId, tr.trackNumber, 0, tr.trackNumber),
        }
        : tr
    );
    set({
      trains: updatedTrains,
      railLoadedWagons: updatedTrains.reduce((acc, tr) => acc + tr.loadedCount, 0),
    });
  },

  startIncomingEmptyTrain: (trainId) => {
    const s = get();
    const target = s.trains.find((t) => t.id === trainId);
    if (!target) return;
    const updatedTrains = s.trains.map((tr) =>
      tr.id === trainId
        ? {
          ...tr,
          loadedCount: 0,
          status: 'ARRIVING' as const,
          wagons: makeInitialWagons(trainId, tr.trackNumber, 0, tr.trackNumber),
        }
        : tr
    );
    set({
      trains: updatedTrains,
      railLoadedWagons: updatedTrains.reduce((acc, tr) => acc + tr.loadedCount, 0),
      eventStream: [
        {
          id: `RLI-${Date.now()}-${trainId}`,
          time: formatClockTime(),
          tag: 'RAIL',
          message: `Fresh empty rake for ${trainId} arriving into Track 0${target.trackNumber} (0/16 TEU · 16 Free).`,
          focusKind: 'rail',
          focusId: trainId,
        },
        ...s.eventStream.slice(0, 14),
      ],
    });
  },

  completeTrainArrival: (trainId) => {
    const s = get();
    const target = s.trains.find((t) => t.id === trainId);
    const liveLoaded = getTrainLoadedCount(trainId as TrainId);
    const updatedTrains = s.trains.map((tr) =>
      tr.id === trainId
        ? { ...tr, loadedCount: liveLoaded, status: (liveLoaded >= 13 ? 'NEAR FULL' : 'LOADING') as TrainEntity['status'] }
        : tr
    );
    set({
      trains: updatedTrains,
      eventStream: target
        ? [
          {
            id: `RLP-${Date.now()}-${trainId}`,
            time: formatClockTime(),
            tag: 'RAIL' as const,
            message: `${trainId} parked at Track 0${target.trackNumber} (${liveLoaded}/16 TEU) — RMG loading started.`,
            focusKind: 'rail' as const,
            focusId: trainId,
          },
          ...s.eventStream.slice(0, 14),
        ]
        : s.eventStream,
    });
  },

  recordDelivery: (cargoCategory) => {
    const s = get();
    const route = getRouteTargetForCategory(cargoCategory, s.warehouses, s.blocks, s.whatIf.railPriority);
    if (route.kind === 'warehouse') {
      set({
        warehouses: s.warehouses.map((w) => {
          if (w.id !== route.id) return w;
          const nextOcc = w.occupied >= w.totalCapacity ? Math.floor(w.totalCapacity * 0.62) : w.occupied + 1;
          return { ...w, occupied: nextOcc };
        }),
      });
      return;
    }
    if (route.kind === 'rail') {
      // Rail flatcar counts increment strictly when RMG cranes deploy containers from waiting trucks
      return;
    }
    set({
      blocks: s.blocks.map((b) =>
        b.id === route.id
          ? { ...b, occupied: b.occupied >= b.totalCapacity ? Math.floor(b.totalCapacity * 0.6) : b.occupied + 1 }
          : b
      ),
    });
  },

  syncLedgerToStore: () => {
    ensureLedgerInitialized();
    const stateNow = get();
    const snapChanged = ledgerVersions.snapshot !== lastLedgerSnapshotSync;
    if (stateNow.simPaused && !snapChanged) return;
    lastLedgerSnapshotSync = ledgerVersions.snapshot;

    set((s) => {
      const fleetSummary: FleetDutySummary = {
        totalTrucks: liveFleetSummary.totalTrucks,
        activeTrucks: liveFleetSummary.activeTrucks,
        idleTrucks: liveFleetSummary.idleTrucks,
        activeCranes: liveFleetSummary.activeCranes,
        totalCranes: liveFleetSummary.totalCranes,
        trucksPerDock: { ...liveFleetSummary.trucksPerDock },
        craneStates: { ...liveFleetSummary.craneStates },
      };
      const warehouses = s.warehouses.map((w) => {
        const capSnap = getBlockCapacitySnapshot(w.id as WarehouseId);
        return {
          ...w,
          occupied: capSnap.occupiedTEU,
          totalCapacity: capSnap.maxCapacityTEU,
          reservedInbound: capSnap.reservedInboundTEU,
          overflowTo: capSnap.overflowTo,
        };
      });

      const blocks = s.blocks.map((b) => {
        const capSnap = getBlockCapacitySnapshot(b.id as YardBlockId);
        const balSnap = getBlockBalanceSnapshot(b.id as YardBlockId);
        return {
          ...b,
          occupied: capSnap.occupiedTEU,
          totalCapacity: capSnap.maxCapacityTEU,
          reservedInbound: capSnap.reservedInboundTEU,
          overflowTo: capSnap.overflowTo,
          balanceLabel: balSnap.statusLabel,
          tierSpread: `T${balSnap.minTier}–T${balSnap.maxTier} (Avg ${balSnap.avgTier})`,
        };
      });

      const lc = getLifecycleMetrics();
      const lifecycle: LifecycleStage[] = [
        { bucket: 'ON_SHIP', stage: 'On Ship', count: lc.onShip },
        { bucket: 'IN_STORAGE', stage: 'In Storage', count: lc.inStorage },
        { bucket: 'CRANE_RAIL', stage: 'Crane / Rail', count: lc.craneAndRail },
        { bucket: 'IN_TRANSIT', stage: 'In Transit', count: lc.inTransit },
        { bucket: 'DISPATCHED', stage: 'Dispatched', count: lc.dispatched },
      ];
      const wx = WEATHER_PRESETS[s.weatherMode];
      const craneRatio = Math.max(0.4, fleetSummary.activeCranes / Math.max(1, fleetSummary.totalCranes));
      const wxDelay = s.weatherAffectsOps ? Math.round((1 / Math.max(0.45, wx.shipSpeedMult) - 1) * 90 + (wx.craneHold ? 110 : 0)) : 0;
      const avgTurnaroundSec = Math.max(210, Math.round(285 / craneRatio + fleetSummary.idleTrucks * 6 - (s.whatIf.railPriority ? 18 : 0) + wxDelay));

      if (!snapChanged) {
        return {
          fleetSummary,
          warehouses,
          blocks,
          lifecycle,
          lifecycleMovesPerMin: lc.movesPerMin,
          avgTurnaroundSec,
          tankFarm: tankFarmSim.getSnapshot(),
        };
      }

      const trains = s.trains.map((tr) => {
        const tId = tr.id as TrainId;
        const boxes = getTrainContainers(tId);
        const byWagon = new Map<number, NonNullable<(typeof boxes)[number]>>();
        boxes.forEach((b) => {
          if (b && b.location.wagonIndex !== undefined) byWagon.set(b.location.wagonIndex, b);
        });

        const wagons = tr.wagons.map((slot, idx) => {
          const ent = byWagon.get(idx);
          if (!ent) return { ...slot, container: null };
          return {
            ...slot,
            container: {
              id: ent.id,
              isoNumber: ent.id,
              brand: shippingLineToPbrBrand(ent.shippingLine),
              brandLabel: SHIPPING_LINE_LABEL[ent.shippingLine],
              colorHex: ent.colorHex,
              sizeType: "40' High-Cube",
              category: ledgerCategoryToStoreCategory(ent.category),
              contents: ent.cargoDescription,
              grossWeightMt: `${ent.weightMT.toFixed(1)} MT`,
              sealId: ent.sealId,
              carrierKind: 'train' as const,
              carrierId: tr.id,
              locationText: `Loaded on ${tr.id} (${tr.corridorCode}) · Wagon #${String(idx + 1).padStart(2, '0')}`,
            },
          };
        });

        const loadedCount = boxes.filter(Boolean).length;
        const hs = liveTrainHandshake.get(tId);
        let status: TrainEntity['status'];
        if (hs?.status === 'ABSENT') {
          status = 'TRACK CLEAR';
        } else if (hs?.status === 'ARRIVING') {
          status = 'ARRIVING';
        } else if (hs?.status === 'DEPARTING') {
          status = 'DEPARTING';
        } else if (loadedCount >= 13) {
          status = 'NEAR FULL';
        } else {
          status = 'LOADING';
        }

        return { ...tr, loadedCount, status, wagons };
      });

      const railLoadedWagons = trains.reduce((acc, t) => acc + t.loadedCount, 0);

      const vessels = s.vessels.map((v) => {
        if (v.status !== 'BERTHED') return v;
        const prog = getShipProgress(v.id);
        return {
          ...v,
          unloadedPct: prog.unloadedPct,
          exportLoadedPct: prog.exportLoadedPct,
        };
      });

      return {
        fleetSummary,
        warehouses,
        blocks,
        trains,
        railLoadedWagons,
        vessels,
        tankFarm: tankFarmSim.getSnapshot(),
        lifecycle,
        lifecycleMovesPerMin: lc.movesPerMin,
        avgTurnaroundSec,
      };
    });
  },

  toggleTankMov: (tankId) =>
    set((s) => {
      const tk = tankFarmSim.toggleMov(tankId);
      if (!tk) return s;
      return {
        tankFarm: tankFarmSim.getSnapshot(),
        eventStream: [
          {
            id: `Z3-MOV-${Date.now()}-${tankId}`,
            time: formatClockTime(),
            tag: 'STORAGE',
            message: `Zone 3 Tank ${tk.code} MOV manifold valve ${tk.movOpen ? 'OPENED' : 'CLOSED'}.`,
            focusKind: 'tank',
            focusId: tk.id,
          },
          ...s.eventStream.slice(0, 14),
        ],
      };
    }),

  toggleTankPump: (pumpId) =>
    set((s) => {
      const pm = tankFarmSim.togglePump(pumpId);
      if (!pm) return s;
      return {
        tankFarm: tankFarmSim.getSnapshot(),
        eventStream: [
          {
            id: `Z3-PMP-${Date.now()}-${pumpId}`,
            time: formatClockTime(),
            tag: 'STORAGE',
            message: `Zone 3 Pump ${pm.code} (${pm.label}) ${pm.running ? 'STARTED' : 'STOPPED'}.`,
            focusKind: 'tankFarm',
            focusId: 'ZONE-3',
          },
          ...s.eventStream.slice(0, 14),
        ],
      };
    }),

  toggleTankCustoms: (tankId) =>
    set((s) => {
      const tk = tankFarmSim.toggleCustomsStatus(tankId);
      if (!tk) return s;
      return {
        tankFarm: tankFarmSim.getSnapshot(),
        eventStream: [
          {
            id: `Z3-CUST-${Date.now()}-${tankId}`,
            time: formatClockTime(),
            tag: 'STORAGE',
            message: `JNPA Customs status for ${tk.code} switched to ${tk.customsStatus}.`,
            focusKind: 'tank',
            focusId: tk.id,
          },
          ...s.eventStream.slice(0, 14),
        ],
      };
    }),

  triggerTankFarmDeluge: () =>
    set((s) => {
      tankFarmSim.triggerDeluge(18);
      return {
        tankFarm: tankFarmSim.getSnapshot(),
        eventStream: [
          {
            id: `Z3-DLG-${Date.now()}`,
            time: formatClockTime(),
            tag: 'ALERT',
            message: 'Zone 3 Fire-Water Deluge System activated (10.6 bar ring main · corner monitors active).',
            focusKind: 'tankFarm',
            focusId: 'ZONE-3',
          },
          ...s.eventStream.slice(0, 14),
        ],
      };
    }),

  toggleTankFarmEsd: () =>
    set((s) => {
      tankFarmSim.toggleEsd();
      const active = tankFarmSim.esdActive;
      return {
        tankFarm: tankFarmSim.getSnapshot(),
        eventStream: [
          {
            id: `Z3-ESD-${Date.now()}`,
            time: formatClockTime(),
            tag: 'ALERT',
            message: active
              ? 'ESD-1 EMERGENCY SHUTDOWN TRIPPED — Zone 3 MOVs closed, cargo pumps & loading bays halted.'
              : 'ESD-1 Emergency Shutdown RESET — Zone 3 non-cutoff MOVs and transfer pumps restored.',
            focusKind: 'tankFarm',
            focusId: 'ZONE-3',
          },
          ...s.eventStream.slice(0, 14),
        ],
      };
    }),

  addZone3SafetyEvent: (message, focusKind = 'tankFarm', focusId = 'ZONE-3') =>
    set((s) => ({
      tankFarm: tankFarmSim.getSnapshot(),
      eventStream: [
        {
          id: `Z3-SAFE-${Date.now()}`,
          time: formatClockTime(),
          tag: 'ALERT',
          message,
          focusKind,
          focusId,
        },
        ...s.eventStream.slice(0, 14),
      ],
    })),

  stepSimulation: () =>
    set((s) => {
      if (s.simPaused) return s;
      const nextTick = s.tickCount + 1;
      const warehouses = s.warehouses;
      const blocks = s.blocks;
      const railLoadedWagons = s.railLoadedWagons;
      let docks = s.docks;
      let cranes = s.cranes;
      const newEvents: EventLogItem[] = [];
      const wxHold = s.weatherAffectsOps && WEATHER_PRESETS[s.weatherMode].dockHold;

      // 1. Auto de-assign berthed ships once ledger remainingImport == 0 && exportLoadedPct >= 100
      let vessels: VesselEntity[] = s.vessels.map((v) => {
        const st = (v.stateTicks ?? 0) + 1;

        if (v.status === 'BERTHED') {
          const prog = getShipProgress(v.id);
          if (prog.isFull && v.dockId && !wxHold) {
            const freedDock = docks.find((d) => d.id === v.dockId);
            docks = docks.map((d) =>
              d.id === v.dockId ? { ...d, assignedVesselId: null } : d
            );
            cranes = cranes.map((c) =>
              freedDock?.craneIds.includes(c.id) && c.status !== 'MAINTENANCE'
                ? { ...c, status: 'STANDBY' as const }
                : c
            );
            newEvents.push({
              id: `AUTO-DEP-${nextTick}-${v.id}`,
              time: formatClockTime(),
              tag: 'DOCK',
              message: `${v.name} at ${prog.capacityPct}% capacity (ops complete) — auto-departing to ocean, ${v.dockId} freed.`,
              focusKind: 'vessel',
              focusId: v.id,
            });
            const dep = computeDepartureVector(v.id, v.dockId, v.x, v.z);
            return {
              ...v,
              dockId: null,
              berthLabel: 'Sailing to Arabian Sea',
              x: dep.x,
              z: dep.z,
              rotY: dep.rotY,
              eta: 'Departing',
              status: 'DEPARTING' as const,
              unloadedPct: 100,
              exportLoadedPct: 100,
              stateTicks: 0,
              remainingTime: 'Outbound Horizon',
            };
          }

          return {
            ...v,
            unloadedPct: prog.unloadedPct,
            exportLoadedPct: prog.exportLoadedPct,
            stateTicks: st,
            remainingTime: wxHold ? 'Storm Anchor Hold' : `${prog.remainingImport} imp left`,
          };
        }

        if (v.status === 'DEPARTING') {
          // After sailing past horizon, recycle fresh arriving ship into northern channel
          if (st >= 24) {
            const slotIdx = parseInt(v.id.replace(/\D/g, ''), 10) || 1;
            const anchX = v.sizeClass === 'BIG' ? -158 : -112;
            const anchZ = v.sizeClass === 'BIG' ? -42 + (slotIdx % 3) * 26 : 38 + (slotIdx % 3) * 18;
            return {
              ...v,
              berthLabel: 'Elephanta Channel',
              x: anchX,
              z: anchZ,
              rotY: 0.12,
              eta: 'Arriving',
              status: 'ARRIVING' as const,
              unloadedPct: 0,
              exportLoadedPct: 0,
              stateTicks: 0,
              remainingTime: `Needs ${v.sizeClass} Dock`,
              cameraPose: { position: [anchX + 34, 24, anchZ + 30], target: [anchX, 2, anchZ] },
            };
          }
          return { ...v, stateTicks: st };
        }

        return { ...v, stateTicks: st };
      });

      // 2. Auto-assign waiting ARRIVING vessels to compatible freed docks (held cleanly during CYCLONE_ALERT)
      if (!wxHold && nextTick % 2 === 0) {
        const waiting = vessels.find((v) => v.status === 'ARRIVING' && (v.stateTicks ?? 0) >= 4);
        if (waiting) {
          const freeDock =
            waiting.sizeClass === 'BIG'
              ? docks.find((d) => d.sizeClass === 'BIG' && !d.assignedVesselId)
              : docks.find((d) => d.sizeClass === 'SMALL' && !d.assignedVesselId);
          if (freeDock) {
            const berthedPose = computeBerthedPose(freeDock);
            const [camX, camZ] = localToWorldXZ(freeDock.x, freeDock.z, freeDock.rotY, 18, 22);
            docks = docks.map((d) =>
              d.id === freeDock.id ? { ...d, assignedVesselId: waiting.id } : d
            );
            cranes = cranes.map((c) =>
              freeDock.craneIds.includes(c.id) && c.status !== 'MAINTENANCE'
                ? { ...c, status: 'ACTIVE' as const }
                : c
            );
            vessels = vessels.map((v) =>
              v.id === waiting.id
                ? {
                  ...v,
                  dockId: freeDock.id,
                  berthLabel: `${freeDock.id} · ${freeDock.terminalCode}`,
                  x: berthedPose.x,
                  z: berthedPose.z,
                  rotY: berthedPose.rotY,
                  eta: 'Berthed',
                  status: 'BERTHED' as const,
                  unloadedPct: 0,
                  exportLoadedPct: 0,
                  stateTicks: 0,
                  remainingTime: 'Active Berth',
                  cameraPose: { position: [camX, 22, camZ], target: [berthedPose.x, 2, berthedPose.z] },
                }
                : v
            );
            newEvents.push({
              id: `AUTO-BERTH-${nextTick}-${waiting.id}`,
              time: formatClockTime(),
              tag: 'AI',
              message: `Auto-berthed ${waiting.name} (${waiting.sizeClass}) at freed ${freeDock.id} (${freeDock.terminalCode}).`,
              focusKind: 'dock',
              focusId: freeDock.id,
            });
          }
        }
      }

      return {
        tickCount: nextTick,
        docks,
        cranes,
        vessels,
        warehouses,
        blocks,
        railLoadedWagons,
        eventStream: newEvents.length ? [...newEvents, ...s.eventStream].slice(0, 15) : s.eventStream,
      };
    }),

  syncShipFinder: async () => {
    const current = get();
    if (!isDockOrManagerRole(current.userRole) || current.shipfinder.syncing) return;

    set((s) => ({
      shipfinder: {
        ...s.shipfinder,
        syncing: true,
        statusMessage: 'Requesting 1 controlled ShipFinder sync...',
        lastError: null,
      },
    }));

    const result = await syncShipFinderOnce(true);
    const latest = get();
    const normalized = normalizeShipFinderToPortState(
      result.snapshot,
      latest.docks,
      latest.cranes,
      latest.vessels
    );

    // Merge ShipFinder AIS metadata in-place onto existing vessels so docked ships,
    // berth assignments, cranes, and CONTAINER LIFECYCLE MONITOR never reset.
    const liveByMmsi = new Map(
      normalized.vessels.filter((v) => v.mmsi).map((v) => [v.mmsi!, v])
    );

    set((s) => ({
      vessels: s.vessels.map((existing) => {
        const liveMatch = existing.mmsi ? liveByMmsi.get(existing.mmsi) : undefined;
        if (!liveMatch) return existing;
        return {
          ...existing,
          lat: liveMatch.lat,
          lon: liveMatch.lon,
          speedKnots: liveMatch.speedKnots,
          courseDeg: liveMatch.courseDeg,
          destination: liveMatch.destination,
          portCallTimestamp: liveMatch.portCallTimestamp,
          imo: liveMatch.imo || existing.imo,
          callSign: liveMatch.callSign || existing.callSign,
          flag: liveMatch.flag || existing.flag,
          flagCode: liveMatch.flagCode || existing.flagCode,
          dwt: liveMatch.dwt ?? existing.dwt,
          grossTonnage: liveMatch.grossTonnage ?? existing.grossTonnage,
          builtYear: liveMatch.builtYear ?? existing.builtYear,
          draftM: liveMatch.draftM ?? existing.draftM,
          dataSource: result.mode,
        };
      }),
      shipfinder: {
        mode: result.mode,
        syncing: false,
        lastSyncedAt: result.snapshot.fetchedAt,
        endpoint: result.endpoint,
        portCode: result.snapshot.portCode,
        portInfo: normalized.portInfo,
        callsUsedSession: result.callsUsedSession,
        callsUsedTotal: result.callsUsedTotal,
        statusMessage: result.statusMessage,
        lastError: result.error,
      },
      eventStream: [
        {
          id: `SF-${Date.now()}`,
          time: formatClockTime(),
          tag: 'DOCK',
          message: result.error
            ? `ShipFinder Sync failed: ${result.error}`
            : result.mode === 'live'
              ? `Live ShipFinder Sync (${result.endpoint}): ${normalized.vessels.length} vessels refreshed (${result.latencyMs ?? 0} ms).`
              : `${result.statusMessage}`,
        },
        ...s.eventStream.slice(0, 9),
      ],
    }));
  },

  syncPortMetadata: async () => {
    const current = get();
    if (!isDockOrManagerRole(current.userRole) || current.shipfinder.syncing) return;

    set((s) => ({
      shipfinder: {
        ...s.shipfinder,
        syncing: true,
        statusMessage: 'Requesting 1 controlled INNSA PortInfo sync...',
        lastError: null,
      },
    }));

    const result = await syncPortMetadataOnce(true);
    const latest = get();
    const normalized = normalizeShipFinderToPortState(
      result.snapshot,
      INITIAL_DOCKS,
      latest.cranes,
      latest.vessels
    );

    set((s) => ({
      shipfinder: {
        mode: result.mode,
        syncing: false,
        lastSyncedAt: result.snapshot.fetchedAt,
        endpoint: result.endpoint,
        portCode: normalized.portInfo.portCode,
        portInfo: normalized.portInfo,
        callsUsedSession: result.callsUsedSession,
        callsUsedTotal: result.callsUsedTotal,
        statusMessage: result.statusMessage,
        lastError: result.error,
      },
      eventStream: [
        {
          id: `SF-PORT-${Date.now()}`,
          time: formatClockTime(),
          tag: 'DOCK',
          message: result.error
            ? `PortInfo sync failed: ${result.error}`
            : `Live PortInfo (${normalized.portInfo.unlocode}) synced (${result.latencyMs ?? 0} ms, Unmetered).`,
        },
        ...s.eventStream.slice(0, 9),
      ],
    }));
  },

  filterVesselsLocal: (query) =>
    set((s) => {
      const trimmed = query.trim();
      if (!trimmed) {
        return {
          searchQuery: query,
          searchResults: [],
          searchStatus: {
            syncing: false,
            fromCache: true,
            message: 'Type to filter offline (0 API calls)',
            error: null,
          },
        };
      }
      const results = filterVesselsOffline(
        trimmed,
        s.vessels,
        s.nearbyVessels,
        s.vesselSearchCache
      );
      return {
        searchQuery: query,
        searchResults: results,
        searchStatus: {
          syncing: false,
          fromCache: true,
          message: `Offline cache match: ${results.length} vessel${results.length === 1 ? '' : 's'} (0 API calls used)`,
          error: null,
        },
      };
    }),

  searchVesselsLive: async (keywords) => {
    const trimmed = keywords.trim();
    if (!trimmed) return;
    const current = get();
    if (!isDockOrManagerRole(current.userRole) || current.searchStatus.syncing) return;

    set((s) => ({
      searchQuery: keywords,
      searchStatus: {
        ...s.searchStatus,
        syncing: true,
        message: `Searching ShipFinder for "${trimmed}" (max 1 call)...`,
        error: null,
      },
    }));

    const res = await searchVesselsOnce(trimmed, 5, true);
    const normKey = trimmed.toLowerCase();

    set((s) => ({
      searchResults: res.results,
      vesselSearchCache:
        res.results.length > 0
          ? { ...s.vesselSearchCache, [normKey]: res.results }
          : s.vesselSearchCache,
      searchStatus: {
        syncing: false,
        fromCache: res.fromCache,
        message: res.statusMessage,
        error: res.error,
      },
      shipfinder: {
        ...s.shipfinder,
        callsUsedSession: res.callsUsedSession,
        callsUsedTotal: res.callsUsedTotal,
        statusMessage: res.statusMessage,
        lastError: res.error,
      },
      eventStream: [
        {
          id: `SF-SRC-${Date.now()}`,
          time: formatClockTime(),
          tag: 'DOCK',
          message: res.error
            ? `VesselSearch failed: ${res.error}`
            : `Live VesselSearch: ${res.results.length} results (${res.latencyMs ?? 0} ms, Unmetered).`,
        },
        ...s.eventStream.slice(0, 9),
      ],
    }));
  },

  setNearbyRadiusNm: (radiusNm) =>
    set({
      nearbyRadiusNm: radiusNm,
    }),

  setNearbyAnchorMmsi: (mmsi) =>
    set({
      nearbyAnchorMmsi: mmsi,
    }),

  syncVesselsNearby: async (radiusNm, targetMmsi) => {
    const current = get();
    if (!isDockOrManagerRole(current.userRole) || current.nearbyStatus.syncing) return;
    const effectiveRadius = radiusNm ?? current.nearbyRadiusNm;
    const selectedVesselId =
      current.selectedEntity?.kind === 'vessel' ? current.selectedEntity.id : null;
    const selectedVessel = selectedVesselId
      ? current.vessels.find((v) => v.id === selectedVesselId)
      : undefined;
    const firstValidVessel = current.vessels.find((v) => v.mmsi && /^\d{9}$/.test(v.mmsi));
    const resolvedMmsi =
      (targetMmsi && /^\d{9}$/.test(targetMmsi) ? targetMmsi : null) ??
      (current.nearbyAnchorMmsi && /^\d{9}$/.test(current.nearbyAnchorMmsi)
        ? current.nearbyAnchorMmsi
        : null) ??
      (selectedVessel?.mmsi && /^\d{9}$/.test(selectedVessel.mmsi) ? selectedVessel.mmsi : null) ??
      firstValidVessel?.mmsi ??
      '419001421';

    const anchorVessel = current.vessels.find((v) => v.mmsi === resolvedMmsi);
    const anchorLat =
      anchorVessel && typeof anchorVessel.lat === 'number' && Number.isFinite(anchorVessel.lat)
        ? anchorVessel.lat
        : current.shipfinder.portInfo.lat;
    const anchorLon =
      anchorVessel && typeof anchorVessel.lon === 'number' && Number.isFinite(anchorVessel.lon)
        ? anchorVessel.lon
        : current.shipfinder.portInfo.lon;

    set({
      nearbyRadiusNm: effectiveRadius,
      nearbyAnchorMmsi: resolvedMmsi,
      nearbyStatus: {
        syncing: true,
        message: `Scanning 10 NM around MMSI ${resolvedMmsi} (max 1 call)...`,
        error: null,
      },
    });

    const res = await syncVesselsNearbyOnce(
      {
        targetMmsi: resolvedMmsi,
        anchorLat,
        anchorLon,
        radiusNm: effectiveRadius,
      },
      true
    );

    set((s) => ({
      nearbyVessels: res.nearbyVessels,
      nearbyMeta: res.nearbyMeta,
      nearbyRadiusNm: effectiveRadius,
      nearbyStatus: {
        syncing: false,
        message: res.statusMessage,
        error: res.error,
      },
      shipfinder: {
        ...s.shipfinder,
        callsUsedSession: res.callsUsedSession,
        callsUsedTotal: res.callsUsedTotal,
        statusMessage: res.statusMessage,
        lastError: res.error,
      },
      eventStream: [
        {
          id: `SF-NBY-${Date.now()}`,
          time: formatClockTime(),
          tag: 'DOCK',
          message: res.error
            ? `Scan Nearby failed: ${res.error}`
            : `Live Nearby fetched: ${res.nearbyVessels.length} vessels (${res.latencyMs ?? 0} ms)`,
        },
        ...s.eventStream.slice(0, 9),
      ],
    }));
  },
}));

if (typeof window !== 'undefined') {
  window.addEventListener('shipfinder:usage-updated', (e: Event) => {
    const usage = (e as CustomEvent<{ vessel_position_used?: number }>).detail;
    if (usage && typeof usage.vessel_position_used === 'number') {
      usePortStore.setState((s) => ({
        shipfinder: {
          ...s.shipfinder,
          callsUsedTotal: usage.vessel_position_used!,
        },
      }));
    }
  });
}
