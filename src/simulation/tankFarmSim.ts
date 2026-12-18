import { liveShipHandshake } from './handshakeState';
import { WEATHER_PRESETS, type WeatherMode } from './weatherConfig';
import { findRoute, sampleRoutePose, type RoutePath, type RoutePose } from './roadGraph';
import { evaluateAheadGeometry, type VehicleSignalState } from './vehicleSignals';

export type TankDykeId = 'DYKE-A' | 'DYKE-B1' | 'DYKE-B2' | 'DYKE-C';
export type TankAlarmLevel = 'NORMAL' | 'H_85' | 'HH_90' | 'HHH_CUTOFF_95';
export type TankCustomsStatus = 'BONDED' | 'CLEARED_OOC' | 'PIPELINE_EXPORT' | 'UTILITY_RESERVE';
export type TankTransferState = 'IDLE' | 'MARINE_UNLOADING' | 'GANTRY_DISPATCH' | 'LOCKED_CUTOFF';

export interface StorageTankState {
  id: string;
  code: string;
  dykeId: TankDykeId;
  shape: 'CONE_ROOF' | 'FLOATING_ROOF' | 'HORTON_SPHERE';
  productName: string;
  operatorCompany: 'JNPA Utility' | 'IOCL' | 'BPCL' | 'HPCL' | 'Reliance' | 'IMC' | 'Bharat Shell';
  bandColor: string;
  shellBase: string;
  pos: [number, number, number];
  radius: number;
  height: number;
  capacityKL: number;
  levelKL: number;
  levelPct: number;
  tempC: number;
  pressureBar: number;
  movOpen: boolean;
  fireReserveLocked: boolean;
  alarmLevel: TankAlarmLevel;
  customsStatus: TankCustomsStatus;
  transferState: TankTransferState;
  flowRateKLHr: number;
}

export interface TankPumpState {
  id: string;
  code: string;
  role: 'CARGO_PRODUCT' | 'FIRE_JOCKEY' | 'FIRE_ELECTRIC' | 'FIRE_DIESEL';
  label: string;
  running: boolean;
  pressureBar: number;
  flowM3Hr: number;
}

export type TankerPhase =
  | 'EN_ROUTE_GATE'
  | 'WEIGHBRIDGE_IN'
  | 'APPROACHING_BAY'
  | 'LOADING_AT_BAY'
  | 'WEIGHBRIDGE_OUT'
  | 'EXIT_CORRIDOR';

export type TankerKind = 'WATER' | 'POL' | 'OIL' | 'LPG';
export type TankerTaskPreset = 'WATER_BUNKER' | 'POL_NH4B' | 'OIL_ZONE5' | 'LPG_NH4B';

export interface TankerLorryEntity {
  id: string;
  regNumber: string;
  operator: string;
  tankerKind: TankerKind;
  assignedBay: 1 | 2 | 3;
  assignedTankId: string;
  productLabel: string;
  destinationLabel: string;
  exitNodeId: 'NH4B_MID' | 'NH4B_TOWN' | 'SEZ_W';
  bandColor: string;
  phase: TankerPhase;
  phaseTimer: number;
  heldByOperator: boolean;
  stallSec: number;
  grounded: boolean;
  chocked: boolean;
  armConnected: boolean;
  loadedKL: number;
  targetKL: number;
  tareMT: number;
  grossMT: number;
  route: RoutePath;
  distanceS: number;
  speed: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  dirX: number;
  dirZ: number;
  headlightsOn: boolean;
  signal: VehicleSignalState;
}

export interface GantryBayState {
  bayId: 1 | 2 | 3;
  nodeX: number;
  nodeZ: number;
  occupiedByTankerId: string | null;
  grounded: boolean;
  armAngle: number; // 0 = stowed up, 1 = lowered connected
  flowActive: boolean;
}

export interface TankFarmSnapshot {
  totalCapacityKL: number;
  totalLevelKL: number;
  overallFillPct: number;
  bpclConnected: boolean;
  meteredTotalKL: number;
  meterFlowKLHr: number;
  ringMainBar: number;
  dykeWaterPct: number;
  owsActive: boolean;
  esdActive: boolean;
  delugeActive: boolean;
  stormHold: boolean;
  weighbridgeActiveText: string;
  tanks: StorageTankState[];
  pumps: TankPumpState[];
  tankers: TankerLorryEntity[];
  gantryBays: GantryBayState[];
  version: number;
}

function makeTank(
  partial: Omit<StorageTankState, 'levelPct' | 'alarmLevel' | 'flowRateKLHr'>
): StorageTankState {
  const levelPct = Math.round((partial.levelKL / partial.capacityKL) * 1000) / 10;
  return {
    ...partial,
    levelPct,
    alarmLevel:
      levelPct >= 95
        ? 'HHH_CUTOFF_95'
        : levelPct >= 90
          ? 'HH_90'
          : levelPct >= 85
            ? 'H_85'
            : 'NORMAL',
    flowRateKLHr: 0,
  };
}

export const INITIAL_TANKS: StorageTankState[] = [
  // Dyke A — Water Utility & Fire-Water Reserve
  makeTank({
    id: 'W-01',
    code: 'W-01',
    dykeId: 'DYKE-A',
    shape: 'CONE_ROOF',
    productName: 'Potable Water Utility',
    operatorCompany: 'JNPA Utility',
    bandColor: '#0284c7',
    shellBase: '#f1f5f9',
    pos: [96.8, 0.56, -52.5],
    radius: 2.25,
    height: 3.1,
    capacityKL: 2200,
    levelKL: 1716,
    tempC: 27.4,
    pressureBar: 1.02,
    movOpen: true,
    fireReserveLocked: false,
    customsStatus: 'UTILITY_RESERVE',
    transferState: 'IDLE',
  }),
  makeTank({
    id: 'W-02',
    code: 'W-02',
    dykeId: 'DYKE-A',
    shape: 'CONE_ROOF',
    productName: 'Ship Bunker Water',
    operatorCompany: 'JNPA Utility',
    bandColor: '#0ea5e9',
    shellBase: '#e2e8f0',
    pos: [103.2, 0.56, -52.5],
    radius: 2.25,
    height: 3.1,
    capacityKL: 2400,
    levelKL: 1776,
    tempC: 27.8,
    pressureBar: 1.02,
    movOpen: true,
    fireReserveLocked: false,
    customsStatus: 'UTILITY_RESERVE',
    transferState: 'IDLE',
  }),
  makeTank({
    id: 'W-03',
    code: 'W-03',
    dykeId: 'DYKE-A',
    shape: 'CONE_ROOF',
    productName: 'Fire-Water Reserve I',
    operatorCompany: 'JNPA Utility',
    bandColor: '#dc2626',
    shellBase: '#f8fafc',
    pos: [93.0, 0.56, -42.5],
    radius: 2.35,
    height: 3.3,
    capacityKL: 3500,
    levelKL: 3325,
    tempC: 26.8,
    pressureBar: 1.04,
    movOpen: true,
    fireReserveLocked: true,
    customsStatus: 'UTILITY_RESERVE',
    transferState: 'IDLE',
  }),
  makeTank({
    id: 'W-04',
    code: 'W-04',
    dykeId: 'DYKE-A',
    shape: 'CONE_ROOF',
    productName: 'Fire-Water Reserve II',
    operatorCompany: 'JNPA Utility',
    bandColor: '#dc2626',
    shellBase: '#f8fafc',
    pos: [101.2, 0.56, -42.5],
    radius: 2.35,
    height: 3.3,
    capacityKL: 3500,
    levelKL: 3290,
    tempC: 26.9,
    pressureBar: 1.04,
    movOpen: true,
    fireReserveLocked: true,
    customsStatus: 'UTILITY_RESERVE',
    transferState: 'IDLE',
  }),

  // Dyke B1 — Bonded Petroleum POL
  makeTank({
    id: 'T-01',
    code: 'T-01',
    dykeId: 'DYKE-B1',
    shape: 'CONE_ROOF',
    productName: 'HSD High-Speed Diesel',
    operatorCompany: 'IOCL',
    bandColor: '#f59e0b',
    shellBase: '#f1f5f9',
    pos: [114.2, 0.56, -61.5],
    radius: 2.75,
    height: 3.55,
    capacityKL: 8500,
    levelKL: 6120,
    tempC: 29.2,
    pressureBar: 1.03,
    movOpen: true,
    fireReserveLocked: false,
    customsStatus: 'CLEARED_OOC',
    transferState: 'MARINE_UNLOADING',
  }),
  makeTank({
    id: 'T-02',
    code: 'T-02',
    dykeId: 'DYKE-B1',
    shape: 'FLOATING_ROOF',
    productName: 'MS Motor Spirit (Petrol)',
    operatorCompany: 'BPCL',
    bandColor: '#ef4444',
    shellBase: '#f8fafc',
    pos: [121.6, 0.56, -61.5],
    radius: 2.75,
    height: 3.4,
    capacityKL: 6500,
    levelKL: 5460,
    tempC: 28.5,
    pressureBar: 1.05,
    movOpen: true,
    fireReserveLocked: false,
    customsStatus: 'BONDED',
    transferState: 'MARINE_UNLOADING',
  }),
  makeTank({
    id: 'T-03',
    code: 'T-03',
    dykeId: 'DYKE-B1',
    shape: 'CONE_ROOF',
    productName: 'ATF Aviation Turbine Fuel',
    operatorCompany: 'HPCL',
    bandColor: '#0ea5e9',
    shellBase: '#e2e8f0',
    pos: [129.0, 0.56, -61.5],
    radius: 2.65,
    height: 3.4,
    capacityKL: 5500,
    levelKL: 4235,
    tempC: 27.6,
    pressureBar: 1.04,
    movOpen: true,
    fireReserveLocked: false,
    customsStatus: 'PIPELINE_EXPORT',
    transferState: 'IDLE',
  }),

  // Dyke B2 — Bonded Edible Oil, Base Oil & Solvents
  makeTank({
    id: 'T-04',
    code: 'T-04',
    dykeId: 'DYKE-B2',
    shape: 'CONE_ROOF',
    productName: 'RBD Palm / Edible Oil',
    operatorCompany: 'IMC',
    bandColor: '#22c55e',
    shellBase: '#f8fafc',
    pos: [114.2, 0.56, -40.5],
    radius: 2.65,
    height: 3.35,
    capacityKL: 6000,
    levelKL: 4680,
    tempC: 36.4,
    pressureBar: 1.02,
    movOpen: true,
    fireReserveLocked: false,
    customsStatus: 'CLEARED_OOC',
    transferState: 'GANTRY_DISPATCH',
  }),
  makeTank({
    id: 'T-05',
    code: 'T-05',
    dykeId: 'DYKE-B2',
    shape: 'CONE_ROOF',
    productName: 'Group-II Base Oil',
    operatorCompany: 'Reliance',
    bandColor: '#14b8a6',
    shellBase: '#cbd5e1',
    pos: [121.6, 0.56, -40.5],
    radius: 2.65,
    height: 3.25,
    capacityKL: 5200,
    levelKL: 3588,
    tempC: 31.8,
    pressureBar: 1.03,
    movOpen: true,
    fireReserveLocked: false,
    customsStatus: 'CLEARED_OOC',
    transferState: 'GANTRY_DISPATCH',
  }),
  makeTank({
    id: 'T-06',
    code: 'T-06',
    dykeId: 'DYKE-B2',
    shape: 'CONE_ROOF',
    productName: 'Methanol / N2-Blanketed Solvent',
    operatorCompany: 'Bharat Shell',
    bandColor: '#a855f7',
    shellBase: '#f1f5f9',
    pos: [129.0, 0.56, -40.5],
    radius: 2.55,
    height: 3.25,
    capacityKL: 4200,
    levelKL: 2680,
    tempC: 27.9,
    pressureBar: 1.18,
    movOpen: true,
    fireReserveLocked: false,
    customsStatus: 'CLEARED_OOC',
    transferState: 'IDLE',
  }),

  // Dyke C — Pressurized LPG Horton Spheres
  makeTank({
    id: 'S-01',
    code: 'S-01',
    dykeId: 'DYKE-C',
    shape: 'HORTON_SPHERE',
    productName: 'Pressurized LPG / Propane',
    operatorCompany: 'IOCL',
    bandColor: '#f97316',
    shellBase: '#f8fafc',
    pos: [144.6, 0.56, -59.5],
    radius: 2.7,
    height: 5.5,
    capacityKL: 3800,
    levelKL: 2736,
    tempC: 25.1,
    pressureBar: 8.6,
    movOpen: true,
    fireReserveLocked: false,
    customsStatus: 'CLEARED_OOC',
    transferState: 'IDLE',
  }),
  makeTank({
    id: 'S-02',
    code: 'S-02',
    dykeId: 'DYKE-C',
    shape: 'HORTON_SPHERE',
    productName: 'Pressurized LPG / Butane',
    operatorCompany: 'BPCL',
    bandColor: '#fb7185',
    shellBase: '#e2e8f0',
    pos: [144.6, 0.56, -42.5],
    radius: 2.7,
    height: 5.5,
    capacityKL: 3800,
    levelKL: 3116,
    tempC: 25.4,
    pressureBar: 7.4,
    movOpen: true,
    fireReserveLocked: false,
    customsStatus: 'BONDED',
    transferState: 'IDLE',
  }),
];

const INITIAL_PUMPS: TankPumpState[] = [
  { id: 'P-01', code: 'P-01', role: 'CARGO_PRODUCT', label: 'POL Product Booster Pump', running: true, pressureBar: 6.4, flowM3Hr: 420 },
  { id: 'P-02', code: 'P-02', role: 'CARGO_PRODUCT', label: 'Edible & Base Oil Transfer', running: true, pressureBar: 5.8, flowM3Hr: 310 },
  { id: 'P-03', code: 'P-03', role: 'CARGO_PRODUCT', label: 'ATF / Pipeline Export Pump', running: false, pressureBar: 0.4, flowM3Hr: 0 },
  { id: 'FP-JKY', code: 'FP-JKY', role: 'FIRE_JOCKEY', label: 'Fire Hydrant Jockey Pump', running: true, pressureBar: 8.2, flowM3Hr: 25 },
  { id: 'FP-ELC', code: 'FP-ELC', role: 'FIRE_ELECTRIC', label: 'Main Electric Fire Pump', running: false, pressureBar: 8.2, flowM3Hr: 0 },
  { id: 'FP-DSL', code: 'FP-DSL', role: 'FIRE_DIESEL', label: 'Standby Diesel Fire Pump', running: false, pressureBar: 8.2, flowM3Hr: 0 },
];

const TANKER_BAY_NODES: Record<1 | 2 | 3, string> = {
  1: 'TANK_BAY_01',
  2: 'TANK_BAY_02',
  3: 'TANK_BAY_03',
};

const TANKER_CONFIGS: {
  id: string;
  reg: string;
  op: string;
  kind: TankerKind;
  bay: 1 | 2 | 3;
  tankId: string;
  product: string;
  destination: string;
  exitNodeId: 'NH4B_MID' | 'NH4B_TOWN' | 'SEZ_W';
  color: string;
  initPhase: TankerPhase;
  initProgress: number;
}[] = [
  {
    id: 'TL-01',
    reg: 'MH-46-JN-1081',
    op: 'JNPA Water Utility',
    kind: 'WATER',
    bay: 3,
    tankId: 'W-02',
    product: 'Ship Bunker Water',
    destination: 'Coastal & Utility Mains (NH-4B)',
    exitNodeId: 'NH4B_TOWN',
    color: '#0ea5e9',
    initPhase: 'LOADING_AT_BAY',
    initProgress: 0.45,
  },
  {
    id: 'TL-02',
    reg: 'MH-46-BP-8104',
    op: 'IOCL POL Fleet',
    kind: 'POL',
    bay: 1,
    tankId: 'T-01',
    product: 'HSD Diesel (UN 1202)',
    destination: 'NH-4B City POL Depot',
    exitNodeId: 'NH4B_MID',
    color: '#f59e0b',
    initPhase: 'EXIT_CORRIDOR',
    initProgress: 0.34,
  },
  {
    id: 'TL-03',
    reg: 'MH-46-RL-7092',
    op: 'Reliance Bulk Oils',
    kind: 'OIL',
    bay: 2,
    tankId: 'T-05',
    product: 'Group-II Base / Edible Oil',
    destination: 'Zone 5 CFS Export Plant',
    exitNodeId: 'SEZ_W',
    color: '#10b981',
    initPhase: 'WEIGHBRIDGE_IN',
    initProgress: 0.92,
  },
  {
    id: 'TL-04',
    reg: 'MH-46-HP-5518',
    op: 'HPCL Bulk LPG Bullet',
    kind: 'LPG',
    bay: 1,
    tankId: 'S-01',
    product: 'Pressurized LPG (UN 1075)',
    destination: 'Uran LPG Bottling (NH-4B)',
    exitNodeId: 'NH4B_MID',
    color: '#e11d48',
    initPhase: 'EN_ROUTE_GATE',
    initProgress: 0.42,
  },
];

const _tmpPose: RoutePose = {
  x: 0,
  y: 0.555,
  z: 0,
  yaw: 0,
  dirX: 0,
  dirZ: 1,
  rightX: -1,
  rightZ: 0,
  edgeId: 'E_EAST_1',
  edgeWidth: 5.6,
};

function createInitialTanker(cfg: (typeof TANKER_CONFIGS)[number]): TankerLorryEntity {
  const isBayStart = cfg.initPhase === 'LOADING_AT_BAY';
  const isExitStart = cfg.initPhase === 'EXIT_CORRIDOR';
  const isWbStart = cfg.initPhase === 'WEIGHBRIDGE_IN';

  const route = isBayStart
    ? findRoute('TANK_WEIGH_IN', TANKER_BAY_NODES[cfg.bay])
    : isExitStart
      ? findRoute('TANK_WEIGH_OUT', cfg.exitNodeId)
      : findRoute(cfg.exitNodeId, 'TANK_WEIGH_IN');

  const dist = isBayStart || isWbStart ? route.totalLength : route.totalLength * cfg.initProgress;
  const laneOff = isBayStart || isWbStart ? 0 : 1.15;
  const pose = isBayStart
    ? sampleRoutePose(findRoute('TANK_CORNER_W', TANKER_BAY_NODES[cfg.bay]), findRoute('TANK_CORNER_W', TANKER_BAY_NODES[cfg.bay]).totalLength, 0)
    : sampleRoutePose(route, dist, laneOff);
  const loadedKL = isExitStart ? 24 : isBayStart ? 10 : 0;

  return {
    id: cfg.id,
    regNumber: cfg.reg,
    operator: cfg.op,
    tankerKind: cfg.kind,
    assignedBay: cfg.bay,
    assignedTankId: cfg.tankId,
    productLabel: cfg.product,
    destinationLabel: cfg.destination,
    exitNodeId: cfg.exitNodeId,
    bandColor: cfg.color,
    phase: cfg.initPhase,
    phaseTimer: isBayStart ? 4.5 : isWbStart ? 2.2 : 0,
    heldByOperator: false,
    stallSec: 0,
    grounded: isBayStart,
    chocked: isBayStart,
    armConnected: isBayStart,
    loadedKL,
    targetKL: 24,
    tareMT: cfg.kind === 'LPG' ? 14.2 : 11.4,
    grossMT: (cfg.kind === 'LPG' ? 14.2 : 11.4) + loadedKL * 0.85,
    route,
    distanceS: isBayStart ? findRoute('TANK_CORNER_W', TANKER_BAY_NODES[cfg.bay]).totalLength : dist,
    speed: isBayStart || isWbStart ? 0 : 6.8,
    x: pose.x,
    y: pose.y,
    z: pose.z,
    yaw: pose.yaw,
    dirX: pose.dirX,
    dirZ: pose.dirZ,
    headlightsOn: false,
    signal: { leftTurn: false, rightTurn: false, hazardBlink: false, brakeLight: false, reverseLight: false },
  };
}

class TankFarmSimulation {
  tanks: StorageTankState[] = INITIAL_TANKS.map((t) => ({ ...t }));
  pumps: TankPumpState[] = INITIAL_PUMPS.map((p) => ({ ...p }));
  tankers: TankerLorryEntity[] = TANKER_CONFIGS.map(createInitialTanker);
  gantryBays: GantryBayState[] = [
    { bayId: 1, nodeX: 117.5, nodeZ: -24.5, occupiedByTankerId: null, grounded: false, armAngle: 0, flowActive: false },
    { bayId: 2, nodeX: 124.5, nodeZ: -24.5, occupiedByTankerId: null, grounded: false, armAngle: 0, flowActive: false },
    { bayId: 3, nodeX: 131.5, nodeZ: -24.5, occupiedByTankerId: null, grounded: false, armAngle: 0, flowActive: false },
  ];

  bpclConnected = false;
  meteredTotalKL = 14820;
  meterFlowKLHr = 0;
  ringMainBar = 8.2;
  dykeWaterPct = 8;
  owsActive = false;
  esdActive = false;
  delugeEndSimTime = -1;
  delugeActive = false;
  stormHold = false;
  simClockSec = 0;
  weighbridgeActiveText = 'WB-01 READY · 0.0 MT · LANE CLEAR';
  version = 1;

  getTankById(id: string): StorageTankState | undefined {
    return this.tanks.find((t) => t.id === id);
  }

  getTankerById(id: string): TankerLorryEntity | undefined {
    return this.tankers.find((t) => t.id === id);
  }

  toggleMov(tankId: string): StorageTankState | undefined {
    const tk = this.getTankById(tankId);
    if (!tk) return undefined;
    if (tk.fireReserveLocked && tk.movOpen) {
      // Keep fire reserve protected; allow test open only if safe
      tk.movOpen = false;
    } else if (!this.esdActive && tk.alarmLevel !== 'HHH_CUTOFF_95') {
      tk.movOpen = !tk.movOpen;
    } else if (tk.alarmLevel === 'HHH_CUTOFF_95') {
      tk.movOpen = false;
    }
    this.version++;
    return tk;
  }

  togglePump(pumpId: string): TankPumpState | undefined {
    const pm = this.pumps.find((p) => p.id === pumpId);
    if (!pm) return undefined;
    if (this.esdActive && pm.role === 'CARGO_PRODUCT') {
      pm.running = false;
    } else {
      pm.running = !pm.running;
    }
    this.version++;
    return pm;
  }

  toggleCustomsStatus(tankId: string): StorageTankState | undefined {
    const tk = this.getTankById(tankId);
    if (!tk || tk.customsStatus === 'UTILITY_RESERVE') return tk;
    tk.customsStatus = tk.customsStatus === 'BONDED' ? 'CLEARED_OOC' : 'BONDED';
    this.version++;
    return tk;
  }

  triggerDeluge(durationSec = 18) {
    this.delugeEndSimTime = this.simClockSec + durationSec;
    this.delugeActive = true;
    const fElc = this.pumps.find((p) => p.id === 'FP-ELC');
    const fDsl = this.pumps.find((p) => p.id === 'FP-DSL');
    if (fElc) fElc.running = true;
    if (fDsl) fDsl.running = true;
    this.version++;
  }

  toggleTankerHold(tankerId: string): TankerLorryEntity | undefined {
    const tl = this.getTankerById(tankerId);
    if (!tl) return undefined;
    tl.heldByOperator = !tl.heldByOperator;
    tl.stallSec = 0;
    this.version++;
    return tl;
  }

  allocateTankerTask(tankerId: string, task: TankerTaskPreset): TankerLorryEntity | undefined {
    const tl = this.getTankerById(tankerId);
    if (!tl) return undefined;

    // Clear bay lock if currently sitting in bay
    const curBay = this.gantryBays[tl.assignedBay - 1];
    if (curBay && curBay.occupiedByTankerId === tl.id) {
      curBay.occupiedByTankerId = null;
      curBay.grounded = false;
      curBay.flowActive = false;
    }

    if (task === 'WATER_BUNKER') {
      tl.assignedTankId = 'W-02';
      tl.assignedBay = 3;
      tl.productLabel = 'Ship Bunker Water';
      tl.destinationLabel = 'Coastal & Utility Mains (NH-4B)';
      tl.exitNodeId = 'NH4B_TOWN';
    } else if (task === 'POL_NH4B') {
      tl.assignedTankId = 'T-01';
      tl.assignedBay = 1;
      tl.productLabel = 'HSD Diesel (UN 1202)';
      tl.destinationLabel = 'NH-4B City POL Depot';
      tl.exitNodeId = 'NH4B_MID';
    } else if (task === 'OIL_ZONE5') {
      tl.assignedTankId = 'T-05';
      tl.assignedBay = 2;
      tl.productLabel = 'Group-II Base / Edible Oil';
      tl.destinationLabel = 'Zone 5 CFS Export Plant';
      tl.exitNodeId = 'SEZ_W';
    } else {
      tl.assignedTankId = 'S-01';
      tl.assignedBay = 1;
      tl.productLabel = 'Pressurized LPG (UN 1075)';
      tl.destinationLabel = 'Uran LPG Bottling (NH-4B)';
      tl.exitNodeId = 'NH4B_MID';
    }

    tl.heldByOperator = false;
    tl.stallSec = 0;

    // If waiting/loading inside gantry, dispatch straight through outbound weighbridge
    if (tl.phase === 'LOADING_AT_BAY') {
      tl.grounded = false;
      tl.chocked = false;
      tl.armConnected = false;
      tl.loadedKL = Math.max(tl.loadedKL, 18);
      tl.grossMT = tl.tareMT + tl.loadedKL * 0.85;
      tl.phase = 'WEIGHBRIDGE_OUT';
      tl.route = findRoute(TANKER_BAY_NODES[tl.assignedBay], 'TANK_WEIGH_OUT');
      tl.distanceS = 0;
    } else if (tl.phase === 'APPROACHING_BAY') {
      tl.route = findRoute('TANK_WEIGH_IN', TANKER_BAY_NODES[tl.assignedBay]);
      tl.distanceS = 0;
    }

    this.version++;
    return tl;
  }

  toggleEsd() {
    this.esdActive = !this.esdActive;
    if (this.esdActive) {
      this.pumps.forEach((p) => {
        if (p.role === 'CARGO_PRODUCT') p.running = false;
      });
      this.tanks.forEach((t) => {
        if (t.dykeId !== 'DYKE-A') t.movOpen = false;
      });
      this.tankers.forEach((tl) => {
        if (tl.phase === 'LOADING_AT_BAY') {
          tl.armConnected = false;
          tl.speed = 0;
        }
      });
    } else {
      // Reset ESD safely restores non-cutoff valves & pumps
      this.tanks.forEach((t) => {
        if (t.alarmLevel !== 'HHH_CUTOFF_95') {
          t.movOpen = true;
        }
      });
      const p1 = this.pumps.find((p) => p.id === 'P-01');
      const p2 = this.pumps.find((p) => p.id === 'P-02');
      if (p1) p1.running = true;
      if (p2) p2.running = true;
    }
    this.version++;
  }

  step(
    dt: number,
    weatherMode: WeatherMode,
    weatherAffectsOps: boolean,
    nightMode: boolean,
    onSafetyTrip?: (msg: string, focusId: string) => void
  ) {
    if (dt <= 0) return;
    this.simClockSec += dt;

    const wx = WEATHER_PRESETS[weatherMode];
    this.stormHold = weatherAffectsOps && weatherMode === 'CYCLONE_ALERT';

    // Rainwater dyke retention & Oily-Water Separator (OWS)
    if (wx.rainIntensity > 0.1) {
      this.dykeWaterPct = Math.min(82, this.dykeWaterPct + wx.rainIntensity * dt * 2.2);
    } else {
      this.dykeWaterPct = Math.max(4, this.dykeWaterPct - (this.owsActive ? 1.8 : 0.45) * dt);
    }
    this.owsActive = this.dykeWaterPct >= 20;

    // Deluge timer
    if (this.delugeActive && this.simClockSec >= this.delugeEndSimTime) {
      this.delugeActive = false;
      const fElc = this.pumps.find((p) => p.id === 'FP-ELC');
      const fDsl = this.pumps.find((p) => p.id === 'FP-DSL');
      if (fElc) fElc.running = false;
      if (fDsl) fDsl.running = false;
      this.version++;
    }

    // Check DOCK-06 (BPCL Coastal Jetty) handshake for Marine-to-Shore Pipeline
    const dock6Ship = Array.from(liveShipHandshake.values()).find(
      (sh) => sh.dockId === 'DOCK-06' && sh.navState === 'BERTHED_READY'
    );
    this.bpclConnected = Boolean(dock6Ship) && !this.esdActive && !this.stormHold;

    const p1Running = Boolean(this.pumps.find((p) => p.id === 'P-01')?.running) && !this.esdActive;
    const p2Running = Boolean(this.pumps.find((p) => p.id === 'P-02')?.running) && !this.esdActive;
    const p3Running = Boolean(this.pumps.find((p) => p.id === 'P-03')?.running) && !this.esdActive;
    const fElcRunning = Boolean(this.pumps.find((p) => p.id === 'FP-ELC')?.running);
    const fDslRunning = Boolean(this.pumps.find((p) => p.id === 'FP-DSL')?.running);

    this.ringMainBar =
      fElcRunning || fDslRunning || this.delugeActive
        ? 10.6 + Math.sin(this.simClockSec * 4.5) * 0.18
        : 8.2 + Math.sin(this.simClockSec * 1.4) * 0.06;

    // Update tanks & marine transfers
    let liveMeterRate = 0;
    for (let i = 0; i < this.tanks.length; i++) {
      const tk = this.tanks[i];
      let netDeltaKL = 0;

      // Marine unloading into POL tanks (T-01, T-02, T-03) when BPCL connected & MOV open
      if (
        this.bpclConnected &&
        (tk.id === 'T-01' || tk.id === 'T-02' || tk.id === 'T-03') &&
        tk.movOpen &&
        p1Running &&
        tk.alarmLevel !== 'HHH_CUTOFF_95'
      ) {
        const rateHr = tk.id === 'T-01' ? 280 : tk.id === 'T-02' ? 240 : 190;
        const gain = (rateHr / 3600) * dt * 18; // accelerated slightly for live visual gauge motion
        netDeltaKL += gain;
        liveMeterRate += rateHr;
        this.meteredTotalKL += gain;
        tk.transferState = 'MARINE_UNLOADING';
        tk.flowRateKLHr = rateHr;
      } else if (tk.customsStatus === 'PIPELINE_EXPORT' && p3Running && tk.movOpen && !this.esdActive && tk.levelKL > tk.capacityKL * 0.25) {
        const expHr = 210;
        netDeltaKL -= (expHr / 3600) * dt * 14;
        tk.transferState = 'GANTRY_DISPATCH';
        tk.flowRateKLHr = -expHr;
      } else {
        tk.flowRateKLHr = 0;
        if (tk.transferState === 'MARINE_UNLOADING') tk.transferState = 'IDLE';
      }

      // Deluge draw on Fire-Water Reserve (auto-replenished gently by municipal header once below 94%)
      if (this.delugeActive && (tk.id === 'W-03' || tk.id === 'W-04')) {
        netDeltaKL -= 1.6 * dt;
      } else if (tk.fireReserveLocked && tk.levelKL < tk.capacityKL * 0.94) {
        netDeltaKL += 1.2 * dt;
      }

      tk.levelKL = Math.max(tk.capacityKL * 0.12, Math.min(tk.capacityKL * 0.96, tk.levelKL + netDeltaKL));
      tk.levelPct = Math.round((tk.levelKL / tk.capacityKL) * 1000) / 10;

      const prevAlarm = tk.alarmLevel;
      tk.alarmLevel =
        tk.levelPct >= 95
          ? 'HHH_CUTOFF_95'
          : tk.levelPct >= 90
            ? 'HH_90'
            : tk.levelPct >= 85
              ? 'H_85'
              : 'NORMAL';

      // Automatic HHH_CUTOFF_95 MOV safety interlock
      if (tk.alarmLevel === 'HHH_CUTOFF_95' && tk.movOpen) {
        tk.movOpen = false;
        tk.transferState = 'LOCKED_CUTOFF';
        tk.flowRateKLHr = 0;
        if (prevAlarm !== 'HHH_CUTOFF_95' && onSafetyTrip) {
          onSafetyTrip(`SAFETY TRIP: ${tk.code} reached ${tk.levelPct.toFixed(1)}% HHH — MOV auto-closed.`, tk.id);
        }
      }
    }
    this.meterFlowKLHr = Math.round(liveMeterRate);

    // Update pump readouts
    this.pumps.forEach((p) => {
      if (!p.running) {
        p.flowM3Hr = 0;
        p.pressureBar = p.role === 'CARGO_PRODUCT' ? 0.3 : this.ringMainBar;
      } else if (p.id === 'P-01') {
        p.flowM3Hr = this.bpclConnected ? 440 : 120;
        p.pressureBar = 6.4;
      } else if (p.id === 'P-02') {
        p.flowM3Hr = p2Running ? 295 : 0;
        p.pressureBar = 5.8;
      } else if (p.id === 'P-03') {
        p.flowM3Hr = 210;
        p.pressureBar = 7.1;
      } else {
        p.pressureBar = this.ringMainBar;
        p.flowM3Hr = p.role === 'FIRE_JOCKEY' ? 24 : this.delugeActive ? 410 : 85;
      }
    });

    // Clear gantry occupancy flags cleanly before scanning tankers
    for (let b = 0; b < this.gantryBays.length; b++) {
      this.gantryBays[b].occupiedByTankerId = null;
      this.gantryBays[b].grounded = false;
      this.gantryBays[b].flowActive = false;
    }

    // Step 4 dedicated cylindrical Tanker Lorries (TL-01..04) strictly on roadGraph.ts one-way loop
    const lightsNeeded = nightMode || wx.lowVisibilityLights;
    let activeWbText = 'WB-01/02 IDLE · DRIVE-THROUGH CLEAR';

    for (let i = 0; i < this.tankers.length; i++) {
      const tl = this.tankers[i];
      const bayObj = this.gantryBays[tl.assignedBay - 1];
      const assignedTank = this.getTankById(tl.assignedTankId);

      // Stale bay lock guard: free any bay whose locker has moved on
      if (bayObj.occupiedByTankerId === tl.id && tl.phase !== 'LOADING_AT_BAY') {
        bayObj.occupiedByTankerId = null;
        bayObj.grounded = false;
        bayObj.flowActive = false;
      }

      // Same-lane / same-direction radar bumper spacing (>= 10.0m hold, 18.0m smooth braking)
      let aheadDist = Infinity;
      for (let j = 0; j < this.tankers.length; j++) {
        if (i === j) continue;
        const ot = this.tankers[j];
        const dx = ot.x - tl.x;
        const dz = ot.z - tl.z;
        const d = Math.hypot(dx, dz);
        if (d < 18.0 && d > 0.05) {
          const dotFwd = (dx * tl.dirX + dz * tl.dirZ) / d;
          const headingAlign = tl.dirX * ot.dirX + tl.dirZ * ot.dirZ;
          if (dotFwd > 0.72 && headingAlign > 0.45 && d < aheadDist) {
            aheadDist = d;
          }
        }
      }
      const aheadBlocked = aheadDist <= 10.0 || tl.heldByOperator;
      const headwayMult =
        tl.heldByOperator || aheadDist <= 10.0
          ? 0
          : aheadDist >= 18.0
            ? 1
            : (aheadDist - 10.0) / 8.0;

      const movingPhase =
        tl.phase === 'EN_ROUTE_GATE' ||
        tl.phase === 'APPROACHING_BAY' ||
        tl.phase === 'WEIGHBRIDGE_OUT' ||
        tl.phase === 'EXIT_CORRIDOR';

      if (tl.phase === 'EN_ROUTE_GATE') {
        tl.speed = aheadBlocked ? 0 : 7.0 * headwayMult;
        tl.distanceS = Math.min(tl.route.totalLength, tl.distanceS + tl.speed * dt);
        const pose = sampleRoutePose(tl.route, tl.distanceS, 1.15, _tmpPose);
        tl.x = pose.x;
        tl.y = pose.y;
        tl.z = pose.z;
        tl.yaw = pose.yaw;
        tl.dirX = pose.dirX;
        tl.dirZ = pose.dirZ;
        if (tl.distanceS >= tl.route.totalLength - 0.08) {
          tl.phase = 'WEIGHBRIDGE_IN';
          tl.phaseTimer = 2.6;
          tl.speed = 0;
          tl.stallSec = 0;
        }
      } else if (tl.phase === 'WEIGHBRIDGE_IN') {
        tl.speed = 0;
        if (!tl.heldByOperator) tl.phaseTimer -= dt;
        activeWbText = `WB-01 INBOUND · ${tl.id} TARE ${tl.tareMT.toFixed(1)} MT (${tl.productLabel})`;
        if (tl.phaseTimer <= 0 && !tl.heldByOperator) {
          tl.phase = 'APPROACHING_BAY';
          tl.route = findRoute('TANK_WEIGH_IN', TANKER_BAY_NODES[tl.assignedBay]);
          tl.distanceS = 0;
          tl.stallSec = 0;
        }
      } else if (tl.phase === 'APPROACHING_BAY') {
        const bayFree = !bayObj.occupiedByTankerId || bayObj.occupiedByTankerId === tl.id;
        tl.speed = aheadBlocked || (!bayFree && tl.distanceS > tl.route.totalLength - 3.5) ? 0 : 5.2 * headwayMult;
        tl.distanceS = Math.min(tl.route.totalLength, tl.distanceS + tl.speed * dt);
        const pose = sampleRoutePose(tl.route, tl.distanceS, 0, _tmpPose);
        tl.x = pose.x;
        tl.y = pose.y;
        tl.z = pose.z;
        tl.yaw = pose.yaw;
        tl.dirX = pose.dirX;
        tl.dirZ = pose.dirZ;
        if (tl.distanceS >= tl.route.totalLength - 0.08 && bayFree && !tl.heldByOperator) {
          tl.phase = 'LOADING_AT_BAY';
          tl.phaseTimer = 8.0;
          tl.speed = 0;
          tl.stallSec = 0;
          tl.loadedKL = 0;
          tl.chocked = true;
          tl.grounded = true;
          bayObj.occupiedByTankerId = tl.id;
          tl.armConnected = !this.esdActive && !this.stormHold;
        }
      } else if (tl.phase === 'LOADING_AT_BAY') {
        tl.speed = 0;
        tl.stallSec = 0;
        bayObj.occupiedByTankerId = tl.id;
        bayObj.grounded = tl.grounded;
        const canFlow =
          !this.esdActive &&
          !this.stormHold &&
          !tl.heldByOperator &&
          tl.grounded &&
          assignedTank &&
          assignedTank.movOpen &&
          assignedTank.customsStatus !== 'BONDED' &&
          assignedTank.levelKL > assignedTank.capacityKL * 0.15;

        tl.armConnected = !this.esdActive && !this.stormHold;
        bayObj.flowActive = Boolean(canFlow);

        if (canFlow && assignedTank) {
          const fillStep = (tl.targetKL / 7.5) * dt;
          const actual = Math.min(fillStep, tl.targetKL - tl.loadedKL);
          tl.loadedKL += actual;
          assignedTank.levelKL = Math.max(assignedTank.capacityKL * 0.14, assignedTank.levelKL - actual * 0.35);
          assignedTank.transferState = 'GANTRY_DISPATCH';
          tl.grossMT = tl.tareMT + tl.loadedKL * 0.85;
          tl.phaseTimer -= dt;
        } else if (!this.esdActive && !this.stormHold && !tl.heldByOperator) {
          tl.phaseTimer -= dt * 0.45;
        }

        if ((tl.loadedKL >= tl.targetKL - 0.1 || tl.phaseTimer <= 0) && !this.esdActive && !this.stormHold && !tl.heldByOperator) {
          tl.grounded = false;
          tl.chocked = false;
          tl.armConnected = false;
          bayObj.occupiedByTankerId = null;
          bayObj.grounded = false;
          bayObj.flowActive = false;
          tl.phase = 'WEIGHBRIDGE_OUT';
          tl.route = findRoute(TANKER_BAY_NODES[tl.assignedBay], 'TANK_WEIGH_OUT');
          tl.distanceS = 0;
        }
      } else if (tl.phase === 'WEIGHBRIDGE_OUT') {
        tl.speed = aheadBlocked ? 0 : 5.4 * headwayMult;
        tl.distanceS = Math.min(tl.route.totalLength, tl.distanceS + tl.speed * dt);
        const pose = sampleRoutePose(tl.route, tl.distanceS, 0, _tmpPose);
        tl.x = pose.x;
        tl.y = pose.y;
        tl.z = pose.z;
        tl.yaw = pose.yaw;
        tl.dirX = pose.dirX;
        tl.dirZ = pose.dirZ;
        if (tl.distanceS > tl.route.totalLength - 1.2) {
          activeWbText = `WB-02 OUTBOUND · ${tl.id} GROSS ${tl.grossMT.toFixed(1)} MT CLEARED`;
        }
        if (tl.distanceS >= tl.route.totalLength - 0.08) {
          tl.phase = 'EXIT_CORRIDOR';
          tl.route = findRoute('TANK_WEIGH_OUT', tl.exitNodeId);
          tl.distanceS = 0;
          tl.stallSec = 0;
        }
      } else {
        // EXIT_CORRIDOR back toward NH-4B / SEZ gate & loop cleanly
        tl.speed = aheadBlocked ? 0 : 7.4 * headwayMult;
        tl.distanceS = Math.min(tl.route.totalLength, tl.distanceS + tl.speed * dt);
        const pose = sampleRoutePose(tl.route, tl.distanceS, 1.15, _tmpPose);
        tl.x = pose.x;
        tl.y = pose.y;
        tl.z = pose.z;
        tl.yaw = pose.yaw;
        tl.dirX = pose.dirX;
        tl.dirZ = pose.dirZ;
        if (tl.distanceS >= tl.route.totalLength - 0.08) {
          tl.phase = 'EN_ROUTE_GATE';
          tl.loadedKL = 0;
          tl.grossMT = tl.tareMT;
          tl.route = findRoute(tl.exitNodeId, 'TANK_WEIGH_IN');
          tl.distanceS = 0;
          tl.stallSec = 0;
        }
      }

      // Anti-stall watchdog: auto-nudge any non-held moving-phase tanker stuck < 0.08 m/s for > 10s
      if (movingPhase && !tl.heldByOperator && !this.esdActive && !this.stormHold && tl.speed < 0.08) {
        tl.stallSec += dt;
        if (tl.stallSec > 10.0) {
          tl.stallSec = 0;
          tl.distanceS = Math.min(tl.route.totalLength, tl.distanceS + 2.4);
          if (tl.phase === 'APPROACHING_BAY') {
            const anyFreeBay = this.gantryBays.find((g) => !g.occupiedByTankerId);
            if (anyFreeBay && anyFreeBay.bayId !== tl.assignedBay) {
              tl.assignedBay = anyFreeBay.bayId;
              tl.route = findRoute('TANK_WEIGH_IN', TANKER_BAY_NODES[tl.assignedBay]);
              tl.distanceS = 0;
            }
          }
        }
      } else {
        tl.stallSec = 0;
      }

      const ahead = evaluateAheadGeometry(tl.route, tl.distanceS);
      tl.signal.leftTurn = ahead.turnSignal === 'LEFT';
      tl.signal.rightTurn = ahead.turnSignal === 'RIGHT';
      tl.signal.hazardBlink = tl.phase === 'LOADING_AT_BAY' || tl.phase === 'WEIGHBRIDGE_IN' || this.esdActive;
      tl.signal.brakeLight = aheadBlocked || tl.speed < 0.2;
      tl.signal.reverseLight = false;
      tl.headlightsOn = lightsNeeded;
    }

    // Smoothly animate gantry loading arm angles
    for (let b = 0; b < this.gantryBays.length; b++) {
      const gb = this.gantryBays[b];
      const occupiedTl = gb.occupiedByTankerId ? this.getTankerById(gb.occupiedByTankerId) : undefined;
      const targetArm = occupiedTl?.armConnected ? 1 : 0;
      gb.armAngle += (targetArm - gb.armAngle) * Math.min(1, dt * 4.5);
    }

    this.weighbridgeActiveText = activeWbText;
  }

  getSnapshot(): TankFarmSnapshot {
    let totalCap = 0;
    let totalLevel = 0;
    for (let i = 0; i < this.tanks.length; i++) {
      totalCap += this.tanks[i].capacityKL;
      totalLevel += this.tanks[i].levelKL;
    }
    return {
      totalCapacityKL: Math.round(totalCap),
      totalLevelKL: Math.round(totalLevel),
      overallFillPct: Math.round((totalLevel / Math.max(1, totalCap)) * 1000) / 10,
      bpclConnected: this.bpclConnected,
      meteredTotalKL: Math.round(this.meteredTotalKL),
      meterFlowKLHr: this.meterFlowKLHr,
      ringMainBar: Math.round(this.ringMainBar * 10) / 10,
      dykeWaterPct: Math.round(this.dykeWaterPct),
      owsActive: this.owsActive,
      esdActive: this.esdActive,
      delugeActive: this.delugeActive,
      stormHold: this.stormHold,
      weighbridgeActiveText: this.weighbridgeActiveText,
      tanks: this.tanks.map((t) => ({ ...t })),
      pumps: this.pumps.map((p) => ({ ...p })),
      tankers: this.tankers.map((tl) => ({ ...tl })),
      gantryBays: this.gantryBays.map((g) => ({ ...g })),
      version: this.version,
    };
  }
}

export const tankFarmSim = new TankFarmSimulation();
