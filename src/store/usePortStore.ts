import { create } from 'zustand';
import type { ContainerBrand } from '../utils/pbrTextures';
import type { GisAuditSummary } from '../utils/gisProjection';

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
  | 'right';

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
  remainingTime: string;
  status: 'BERTHED' | 'ARRIVING' | 'ANCHORED';
  cameraPose: CameraPose;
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
  color: string;
}

export interface LifecycleStage {
  stage: 'Waiting' | 'Allocated' | 'Loading Slot' | 'In Transit' | 'Dispatched';
  count: number;
}

export interface EventLogItem {
  id: string;
  time: string;
  tag: 'AI' | 'DOCK' | 'CRANE' | 'FLEET' | 'RAIL' | 'STORAGE' | 'ALERT';
  message: string;
}

export interface ValidationAlert {
  id: number;
  message: string;
  suggestedDockId?: string;
}

export type SelectedEntity =
  | { kind: 'vessel'; id: string }
  | { kind: 'dock'; id: string }
  | { kind: 'crane'; id: string }
  | { kind: 'vehicle'; id: string }
  | { kind: 'block'; id: string }
  | { kind: 'warehouse'; id: string }
  | { kind: 'rail'; id: string }
  | { kind: 'terminal'; id: string }
  | { kind: 'zone'; id: string }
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
    assignedVesselId: null,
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
    x: -58,
    z: 111,
    rotY: -1.16,
    bridgeExit: [-25, 90],
    length: 20,
    craneIds: ['C-09'],
    assignedVesselId: null,
  },
];

function computeBerthedPose(dock: DockStation): { x: number; z: number; rotY: number } {
  // Strict open-water clearance outside concrete pier edge & rubber dock fenders (zero pier clipping)
  const distSeaward =
    dock.id === 'DOCK-06' ? -4.4 : dock.sizeClass === 'BIG' ? -6.65 : -5.95;
  const [sx, sz] = localToWorldXZ(dock.x, dock.z, dock.rotY, distSeaward, 0);
  return { x: sx, z: sz, rotY: dock.rotY };
}

const dock1Ship = computeBerthedPose(INITIAL_DOCKS[0]);
const dock2Ship = computeBerthedPose(INITIAL_DOCKS[1]);
const dock4Ship = computeBerthedPose(INITIAL_DOCKS[3]);
const dock5Ship = computeBerthedPose(INITIAL_DOCKS[4]);

const INITIAL_VESSELS: VesselEntity[] = [
  {
    id: 'V-01',
    name: 'MV OCEAN TITAN',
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
    remainingTime: '2m 15s left',
    status: 'BERTHED',
    cameraPose: { position: [-6, 20, -40], target: [dock1Ship.x, 2, dock1Ship.z] },
  },
  {
    id: 'V-02',
    name: 'MV PACIFIC VOYAGER',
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
    remainingTime: '4m 40s left',
    status: 'BERTHED',
    cameraPose: { position: [-8, 20, -4], target: [dock2Ship.x, 2, dock2Ship.z] },
  },
  {
    id: 'V-03',
    name: 'MV AURORA',
    sizeClass: 'BIG',
    cargoCategory: 'High-Value Electronics',
    dockId: null,
    berthLabel: 'Elephanta Channel',
    x: -74,
    z: 12,
    rotY: -0.32,
    eta: 'Arriving',
    teu: 210,
    priority: 'High',
    unloadedPct: 0,
    remainingTime: 'Needs BIG Dock',
    status: 'ARRIVING',
    cameraPose: { position: [-42, 28, 36], target: [-74, 2, 12] },
  },
  {
    id: 'V-04',
    name: 'MV KONKAN EXPRESS',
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
    remainingTime: '2m 55s left',
    status: 'BERTHED',
    cameraPose: { position: [-10, 16, 22], target: [dock4Ship.x, 2, dock4Ship.z] },
  },
  {
    id: 'V-05',
    name: 'MV ARABIAN FEEDER',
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
    remainingTime: '4m 05s left',
    status: 'BERTHED',
    cameraPose: { position: [-10, 16, 46], target: [dock5Ship.x, 2, dock5Ship.z] },
  },
  {
    id: 'V-06',
    name: 'MV SAHYADRI COASTAL',
    sizeClass: 'SMALL',
    cargoCategory: 'Reefer / Cold-Chain',
    dockId: null,
    berthLabel: 'Elephanta Channel',
    x: -88,
    z: 62,
    rotY: -0.78,
    eta: 'Arriving',
    teu: 62,
    priority: 'Standard',
    unloadedPct: 0,
    remainingTime: 'Needs SMALL Dock',
    status: 'ARRIVING',
    cameraPose: { position: [-58, 22, 82], target: [-88, 2, 62] },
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

const INITIAL_CRANES: CraneEntity[] = [
  makeCraneOnDock('C-01', 'STS-01', INITIAL_DOCKS[0], -5.5, 'Rajesh Patil', 'A. Kulkarni', 98, 'ACTIVE', 38, 'ITV-317'),
  makeCraneOnDock('C-02', 'STS-02', INITIAL_DOCKS[0], 5.5, 'Amit Deshmukh', 'A. Kulkarni', 96, 'ACTIVE', 36, 'AGV-014'),
  makeCraneOnDock('C-03', 'STS-03', INITIAL_DOCKS[1], -7.0, 'Vikram Nair', 'A. Kulkarni', 99, 'ACTIVE', 40, 'ITV-318'),
  makeCraneOnDock('C-04', 'STS-04', INITIAL_DOCKS[1], 7.0, 'Suresh Jadhav', 'R. Menon', 92, 'ACTIVE', 33, 'AGV-012'),
  makeCraneOnDock('C-05', 'STS-05', INITIAL_DOCKS[2], -7.5, 'Priya Sharma', 'R. Menon', 97, 'STANDBY', 35, 'ITV-405'),
  makeCraneOnDock('C-06', 'STS-06', INITIAL_DOCKS[2], 7.5, 'Deepak Joshi', 'R. Menon', 95, 'STANDBY', 34, 'ITV-412'),
  makeCraneOnDock('C-07', 'STS-07', INITIAL_DOCKS[3], 0, 'K. Gaikwad', 'S. Nair', 94, 'ACTIVE', 28, 'ITV-405'),
  makeCraneOnDock('C-08', 'STS-08', INITIAL_DOCKS[4], 0, 'M. Sawant', 'S. Nair', 93, 'ACTIVE', 27, 'ITV-412'),
  makeCraneOnDock('C-09', 'STS-09', INITIAL_DOCKS[5], 0, 'R. Bhosale', 'S. Nair', 96, 'STANDBY', 29, 'AGV-012'),
];

const INITIAL_VEHICLES: VehicleEntity[] = [
  { id: 'ITV-317', cabNumber: '317', driver: 'R. Deshmukh', coDriver: 'K. Sawant', fuelPct: 86, assignedCrane: 'STS-01', destination: 'BLOCK-A', cargoCategory: 'General Dry', cargoBrand: 'tex', status: 'HAULING' },
  { id: 'ITV-318', cabNumber: '318', driver: 'S. Pawar', coDriver: 'P. More', fuelPct: 79, assignedCrane: 'STS-03', destination: 'WH-01', cargoCategory: 'Reefer / Cold-Chain', cargoBrand: 'maersk', status: 'LOADING' },
  { id: 'AGV-014', cabNumber: '014', driver: 'N. Shinde', coDriver: 'Auto-Assist', fuelPct: 92, assignedCrane: 'STS-02', destination: 'RAIL', cargoCategory: 'Inland Rail Express', cargoBrand: 'cmacgm', status: 'HAULING' },
  { id: 'AGV-012', cabNumber: '012', driver: 'M. Vance', coDriver: 'Auto-Assist', fuelPct: 94, assignedCrane: 'STS-05', destination: 'WH-02', cargoCategory: 'High-Value Electronics', cargoBrand: 'msc', status: 'RETURNING' },
  { id: 'ITV-405', cabNumber: '405', driver: 'V. Kale', coDriver: 'D. Rane', fuelPct: 81, assignedCrane: 'STS-07', destination: 'WH-04', cargoCategory: 'Hazardous / Chemical', cargoBrand: 'orange', status: 'HAULING' },
  { id: 'ITV-412', cabNumber: '412', driver: 'A. More', coDriver: 'T. Shetty', fuelPct: 88, assignedCrane: 'STS-08', destination: 'WH-05', cargoCategory: 'General Customs LCL', cargoBrand: 'slate', status: 'HAULING' },
];

// Open Container Yard inside verified Section A & Section B pads
const INITIAL_BLOCKS: YardBlockEntity[] = [
  { id: 'BLOCK-A', name: 'Block A', role: 'General Dry', xCenter: 10, zCenter: -48, totalCapacity: 120, occupied: 72, rtgCount: 3 },
  { id: 'BLOCK-B', name: 'Block B', role: 'Heavy / Export', xCenter: 10, zCenter: -4, totalCapacity: 120, occupied: 84, rtgCount: 2 },
  { id: 'BLOCK-C', name: 'Block C', role: 'Empty / Transship', xCenter: 10, zCenter: 30, totalCapacity: 120, occupied: 58, rtgCount: 1 },
  { id: 'BLOCK-D', name: 'Block D', role: 'Overflow Buffer', xCenter: 8.5, zCenter: 65, totalCapacity: 120, occupied: 64, rtgCount: 2 },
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
  return new Date().toTimeString().slice(0, 8);
}

export function getRouteTargetForCategory(
  category: CargoCategory,
  warehouses: WarehouseEntity[],
  blocks: YardBlockEntity[],
  railPriority: boolean
): { kind: 'yard' | 'warehouse' | 'rail'; id: string; label: string; color: string } {
  if (railPriority || category === 'Inland Rail Express') {
    return { kind: 'rail', id: 'RAIL-01', label: 'JNPT ICD Rail Terminal', color: CATEGORY_COLORS['Inland Rail Express'] };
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
  cameraPreset: CameraPresetId;
  customCameraPose: CameraPose | null;
  cameraRequestNonce: number;
  fullView: boolean;
  nightMode: boolean;
  hologramMode: boolean;
  indiaMapOpen: boolean;
  showDataAudit: boolean;
  showPerfPill: boolean;
  showCompareModal: boolean;
  selectedEntity: SelectedEntity;
  validationAlert: ValidationAlert | null;
  highlightedDockId: string | null;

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
    splines: boolean;
    callouts: boolean;
    zoningMap: boolean;
    labels: boolean;
  };

  whatIf: {
    vesselSurge: boolean;
    craneC04Maintenance: boolean;
    railPriority: boolean;
    yardCongestion: number;
  };

  timelineMinutes: number;
  tickCount: number;
  avgTurnaroundSec: number;
  approvedAllocations: number;
  activeCategoryHighlight: CargoCategory;
  highlightFlashUntil: number;

  railLoadedWagons: number;
  railTotalWagons: number;
  trainDispatchCount: number;
  trainDispatchNonce: number;

  docks: DockStation[];
  vessels: VesselEntity[];
  cranes: CraneEntity[];
  vehicles: VehicleEntity[];
  blocks: YardBlockEntity[];
  warehouses: WarehouseEntity[];
  lifecycle: LifecycleStage[];
  eventStream: EventLogItem[];

  setCameraPreset: (preset: CameraPresetId) => void;
  flyToPose: (pose: CameraPose) => void;
  setFullView: (v: boolean) => void;
  setNightMode: (v: boolean) => void;
  setHologramMode: (v: boolean) => void;
  setIndiaMapOpen: (v: boolean) => void;
  setShowDataAudit: (v: boolean) => void;
  setShowPerfPill: (v: boolean) => void;
  setShowCompareModal: (v: boolean) => void;
  setSelectedEntity: (entity: SelectedEntity) => void;
  setGisAudit: (audit: GisAuditSummary) => void;
  clearValidationAlert: () => void;
  toggleLayer: (key: keyof PortStoreState['layers']) => void;
  toggleWhatIf: (key: 'vesselSurge' | 'craneC04Maintenance' | 'railPriority') => void;
  setYardCongestion: (val: number) => void;
  setTimelineMinutes: (mins: number) => void;

  assignVesselToDock: (vesselId: string, dockId: string) => { ok: boolean; message: string };
  departVessel: (vesselId: string) => void;
  approveAiAllocation: () => void;
  spawnArrivingShip: (sizeClass: ShipSizeClass, cargoCategory: CargoCategory) => void;
  loadRailWagon: () => void;
  dispatchTrain: () => void;
  recordDelivery: (cargoCategory: CargoCategory) => void;
  stepSimulation: () => void;
}

export const usePortStore = create<PortStoreState>((set, get) => ({
  cameraPreset: 'free',
  customCameraPose: null,
  cameraRequestNonce: 0,
  fullView: false,
  nightMode: false,
  hologramMode: false,
  indiaMapOpen: false,
  showDataAudit: false,
  showPerfPill: true,
  showCompareModal: false,
  selectedEntity: null,
  validationAlert: null,
  highlightedDockId: null,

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
    splines: true,
    callouts: true,
    zoningMap: false,
    labels: false,
  },

  whatIf: {
    vesselSurge: false,
    craneC04Maintenance: false,
    railPriority: false,
    yardCongestion: 25,
  },

  timelineMinutes: 0,
  tickCount: 0,
  avgTurnaroundSec: 318,
  approvedAllocations: 0,
  activeCategoryHighlight: 'High-Value Electronics',
  highlightFlashUntil: 0,

  railLoadedWagons: 10,
  railTotalWagons: 16,
  trainDispatchCount: 0,
  trainDispatchNonce: 0,

  docks: INITIAL_DOCKS,
  vessels: INITIAL_VESSELS,
  cranes: INITIAL_CRANES,
  vehicles: INITIAL_VEHICLES,
  blocks: INITIAL_BLOCKS,
  warehouses: INITIAL_WAREHOUSES,
  lifecycle: [
    { stage: 'Waiting', count: 44 },
    { stage: 'Allocated', count: 68 },
    { stage: 'Loading Slot', count: 36 },
    { stage: 'In Transit', count: 52 },
    { stage: 'Dispatched', count: 214 },
  ],
  eventStream: [
    { id: 'E-1', time: '02:48:12', tag: 'CRANE', message: 'STS-01 & STS-02 unloading MV OCEAN TITAN at NSICT Pier → Open Yard.' },
    { id: 'E-2', time: '02:49:04', tag: 'STORAGE', message: 'WH-01 Cold Storage Hub receiving Reefer boxes via NSFT Approach Bridge.' },
    { id: 'E-3', time: '02:50:19', tag: 'AI', message: 'GOES AI ready: Assign MV AURORA (BIG) to GTI Deep Berth (DOCK-03) + WH-02.' },
  ],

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
  setIndiaMapOpen: (v) => set({ indiaMapOpen: v }),
  setShowDataAudit: (v) => set({ showDataAudit: v }),
  setShowPerfPill: (v) => set({ showPerfPill: v }),
  setShowCompareModal: (v) => set({ showCompareModal: v }),
  setSelectedEntity: (entity) => set({ selectedEntity: entity }),
  setGisAudit: (audit) => set({ gisAudit: audit }),
  clearValidationAlert: () => set({ validationAlert: null, highlightedDockId: null }),

  toggleLayer: (key) =>
    set((s) => ({
      layers: { ...s.layers, [key]: !s.layers[key] },
    })),

  toggleWhatIf: (key) =>
    set((s) => {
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
            ? 'What-If: Vessel Surge (+2 ships) queued in Elephanta Channel.'
            : 'What-If: Vessel Surge cleared.'
          : key === 'craneC04Maintenance'
            ? nextVal
              ? 'What-If: STS-04 placed into amber maintenance lock.'
              : 'What-If: STS-04 returned to service.'
            : nextVal
              ? 'What-If: Dispatch Mode set to Inland Rail Priority (Emerald flow).'
              : 'What-If: Category-aligned Yard/Warehouse routing restored.';

      return {
        whatIf: nextWhatIf,
        cranes: nextCranes,
        activeCategoryHighlight: nextWhatIf.railPriority ? 'Inland Rail Express' : s.activeCategoryHighlight,
        eventStream: [
          { id: `W-${Date.now()}`, time: formatClockTime(), tag: 'ALERT', message: msg },
          ...s.eventStream.slice(0, 9),
        ],
      };
    }),

  setYardCongestion: (val) =>
    set((s) => ({
      whatIf: { ...s.whatIf, yardCongestion: Math.max(0, Math.min(50, val)) },
    })),

  setTimelineMinutes: (mins) => set({ timelineMinutes: Math.max(0, Math.min(30, mins)) }),

  assignVesselToDock: (vesselId, dockId) => {
    const s = get();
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
    const vessel = s.vessels.find((v) => v.id === vesselId);
    if (!vessel || !vessel.dockId) return;
    const dock = s.docks.find((d) => d.id === vessel.dockId);
    const channelX = vessel.sizeClass === 'BIG' ? -82 : -92;
    const channelZ = Math.max(-75, Math.min(85, vessel.z + 24));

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
              berthLabel: 'Elephanta Channel',
              x: channelX,
              z: channelZ,
              rotY: 0.25,
              eta: 'Departing',
              status: 'ARRIVING',
              unloadedPct: 0,
              remainingTime: `Needs ${v.sizeClass} Dock`,
              cameraPose: { position: [channelX + 34, 24, channelZ + 28], target: [channelX, 2, channelZ] },
            }
          : v
      ),
      eventStream: [
        {
          id: `DEP-${Date.now()}`,
          time: formatClockTime(),
          tag: 'DOCK',
          message: `${vessel.name} casted off from ${dock?.id ?? 'berth'} into Elephanta Channel.`,
        },
        ...s.eventStream.slice(0, 9),
      ],
    });
  },

  approveAiAllocation: () => {
    const s = get();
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
          railLoadedWagons:
            route.kind === 'rail' ? Math.min(curr.railTotalWagons, curr.railLoadedWagons + 2) : curr.railLoadedWagons,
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
    const id = `V-${s.vessels.length + 1}`;
    const num = 10 + s.vessels.length;
    const namesBig = ['MV ARABIAN STAR', 'MV MAERSK MUMBAI', 'MV MSC NHAVA', 'MV INDUS GIANT'];
    const namesSmall = ['MV KONKAN PRIDE', 'MV MALABAR LINK', 'MV GUJARAT FEEDER', 'MV GOA SHUTTLE'];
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
      sizeClass,
      cargoCategory,
      dockId: null,
      berthLabel: 'Elephanta Channel',
      x: xPos,
      z: zPos,
      rotY: -0.55,
      eta: 'Arriving',
      teu: sizeClass === 'BIG' ? 190 : 64,
      priority: 'High',
      unloadedPct: 0,
      remainingTime: `Needs ${sizeClass} Dock`,
      status: 'ARRIVING',
      cameraPose: { position: [xPos + 34, 24, zPos + 30], target: [xPos, 2, zPos] },
    };

    set({
      vessels: [...s.vessels, newVessel],
      eventStream: [
        {
          id: `SP-${Date.now()}`,
          time: formatClockTime(),
          tag: 'DOCK',
          message: `Spawned ${name} (${sizeClass}, ${cargoCategory}) entering Elephanta Channel.`,
        },
        ...s.eventStream.slice(0, 9),
      ],
    });
  },

  loadRailWagon: () => {
    const s = get();
    const next = Math.min(s.railTotalWagons, s.railLoadedWagons + 1);
    set({ railLoadedWagons: next });
  },

  dispatchTrain: () => {
    const s = get();
    set({
      trainDispatchCount: s.trainDispatchCount + 1,
      trainDispatchNonce: s.trainDispatchNonce + 1,
      railLoadedWagons: 0,
      eventStream: [
        {
          id: `RL-${Date.now()}`,
          time: formatClockTime(),
          tag: 'RAIL',
          message: `Train rake dispatched to DFC Panvel Mainline (${s.railLoadedWagons} TEU). Fresh rake arriving.`,
        },
        ...s.eventStream.slice(0, 9),
      ],
    });
  },

  recordDelivery: (cargoCategory) =>
    set((s) => {
      const route = getRouteTargetForCategory(cargoCategory, s.warehouses, s.blocks, s.whatIf.railPriority);
      if (route.kind === 'warehouse') {
        const warehouses = s.warehouses.map((w) => {
          if (w.id !== route.id) return w;
          const nextOcc = w.occupied >= w.totalCapacity ? Math.floor(w.totalCapacity * 0.62) : w.occupied + 1;
          return { ...w, occupied: nextOcc };
        });
        return { warehouses };
      }
      if (route.kind === 'rail') {
        const nextWagons = s.railLoadedWagons + 1;
        if (nextWagons >= s.railTotalWagons) {
          return {
            railLoadedWagons: 0,
            trainDispatchCount: s.trainDispatchCount + 1,
            trainDispatchNonce: s.trainDispatchNonce + 1,
            eventStream: [
              {
                id: `RLA-${Date.now()}`,
                time: formatClockTime(),
                tag: 'RAIL',
                message: `Train rake dispatched to DFC Panvel Mainline (${s.railTotalWagons} TEU). Fresh rake arriving.`,
              },
              ...s.eventStream.slice(0, 9),
            ],
          };
        }
        return { railLoadedWagons: nextWagons };
      }
      const blocks = s.blocks.map((b) =>
        b.id === route.id
          ? { ...b, occupied: b.occupied >= b.totalCapacity ? Math.floor(b.totalCapacity * 0.6) : b.occupied + 1 }
          : b
      );
      return { blocks };
    }),

  stepSimulation: () =>
    set((s) => {
      const nextTick = s.tickCount + 1;
      let warehouses = s.warehouses;
      let blocks = s.blocks;
      let railLoadedWagons = s.railLoadedWagons;
      const newEvents: EventLogItem[] = [];

      const vessels = s.vessels.map((v) => {
        if (v.status !== 'BERTHED') return v;
        const speed = v.sizeClass === 'BIG' ? 0.35 : 0.45;
        const nextPct = v.unloadedPct >= 99 ? 15 : +(v.unloadedPct + speed).toFixed(1);
        return { ...v, unloadedPct: nextPct };
      });

      if (nextTick % 4 === 0) {
        const activeBerthed = vessels.filter((v) => v.status === 'BERTHED');
        const pick = activeBerthed[Math.floor(nextTick / 4) % Math.max(1, activeBerthed.length)];
        if (pick) {
          const route = getRouteTargetForCategory(pick.cargoCategory, warehouses, blocks, s.whatIf.railPriority);
          if (route.kind === 'warehouse') {
            warehouses = warehouses.map((w) => {
              if (w.id !== route.id) return w;
              const nextOcc = w.occupied >= w.totalCapacity ? Math.floor(w.totalCapacity * 0.58) : w.occupied + 1;
              if (nextOcc / w.totalCapacity >= 0.95 && w.occupied / w.totalCapacity < 0.95) {
                newEvents.push({
                  id: `OVF-${Date.now()}`,
                  time: formatClockTime(),
                  tag: 'STORAGE',
                  message: `${w.id} reached 95% capacity — overflow rerouted to BLOCK-D.`,
                });
              }
              return { ...w, occupied: nextOcc };
            });
          } else if (route.kind === 'rail') {
            railLoadedWagons = Math.min(s.railTotalWagons, railLoadedWagons + 1);
          } else {
            blocks = blocks.map((b) => {
              if (b.id !== route.id) return b;
              const nextOcc = b.occupied >= b.totalCapacity ? Math.floor(b.totalCapacity * 0.55) : b.occupied + 1;
              return { ...b, occupied: nextOcc };
            });
          }
        }
      }

      const lifecycle = s.lifecycle.map((item) => {
        if (item.stage === 'Dispatched') return { ...item, count: item.count + (nextTick % 3 === 0 ? 1 : 0) };
        if (item.stage === 'In Transit') return { ...item, count: 48 + ((nextTick % 7) - 3) };
        return item;
      });

      return {
        tickCount: nextTick,
        vessels,
        warehouses,
        blocks,
        railLoadedWagons,
        lifecycle,
        eventStream: newEvents.length ? [...newEvents, ...s.eventStream].slice(0, 10) : s.eventStream,
      };
    }),
}));
