import type { CargoCategory as StoreCargoCategory } from '../store/usePortStore';
import { BAY_ANCHORS } from './roadGraph';
import type { TrainId } from './containerLedger';

export type ShipHandshakeNavState =
  | 'APPROACHING'
  | 'ALIGNING'
  | 'DOCKING'
  | 'BERTHED_READY'
  | 'UNDOCKING'
  | 'DEPARTING';

export interface LiveShipHandshake {
  shipId: string;
  dockId: string | null;
  navState: ShipHandshakeNavState;
  sizeClass: 'BIG' | 'SMALL';
  cargoCategory: StoreCargoCategory;
  x: number;
  y: number;
  z: number;
  rotY: number;
  roll: number;
  moving: boolean;
  speedNorm: number;
}

export type TrainHandshakeStatus = 'ARRIVING' | 'PARKED_READY' | 'DEPARTING' | 'ABSENT';

export interface LiveTrainHandshake {
  trainId: TrainId;
  trackNumber: 1 | 2 | 3 | 4 | 5;
  trackOffset: number;
  status: TrainHandshakeStatus;
  u: number;
  speedU: number;
  waitTimer: number;
  signalGreen: boolean;
  isSeeded: boolean;
  rakeNumber: number;
  manualDispatchRequested: boolean;
  locoX: number;
  locoY: number;
  locoZ: number;
  locoRotY: number;
}

export interface BayLockState {
  bayId: string;
  occupiedByTruckId: string | null;
  truckStoppedAtBay: boolean;
  transferDone: boolean;
  transferMode: 'DROP' | 'PICK' | null;
  containerId: string | null;
}

export const liveShipHandshake = new Map<string, LiveShipHandshake>();

export const TRAIN_RESTING_U = 0.494;
export const TRAIN_WAGON_STEP_U = 0.00155;
export const TRAIN_LOCO_GAP_U = 0.0018;
export const MIN_RMG_SEP_U = 0.00245;

export const activeRmgHoistOnTrain = new Set<TrainId>();

export const liveTrainHandshake = new Map<TrainId, LiveTrainHandshake>([
  ['TRAIN-01', { trainId: 'TRAIN-01', trackNumber: 1, trackOffset: -3.2, status: 'PARKED_READY', u: TRAIN_RESTING_U, speedU: 0, waitTimer: 0, signalGreen: false, isSeeded: false, rakeNumber: 1, manualDispatchRequested: false, locoX: 66, locoY: 1.85, locoZ: 18, locoRotY: 0 }],
  ['TRAIN-02', { trainId: 'TRAIN-02', trackNumber: 2, trackOffset: -1.6, status: 'PARKED_READY', u: TRAIN_RESTING_U, speedU: 0, waitTimer: 0, signalGreen: false, isSeeded: false, rakeNumber: 1, manualDispatchRequested: false, locoX: 67.6, locoY: 1.85, locoZ: 18, locoRotY: 0 }],
  ['TRAIN-03', { trainId: 'TRAIN-03', trackNumber: 3, trackOffset: 0.0, status: 'PARKED_READY', u: TRAIN_RESTING_U, speedU: 0, waitTimer: 0, signalGreen: false, isSeeded: false, rakeNumber: 1, manualDispatchRequested: false, locoX: 69.2, locoY: 1.85, locoZ: 18, locoRotY: 0 }],
  ['TRAIN-04', { trainId: 'TRAIN-04', trackNumber: 4, trackOffset: 1.6, status: 'PARKED_READY', u: TRAIN_RESTING_U, speedU: 0, waitTimer: 0, signalGreen: false, isSeeded: false, rakeNumber: 1, manualDispatchRequested: false, locoX: 70.8, locoY: 1.85, locoZ: 18, locoRotY: 0 }],
  ['TRAIN-05', { trainId: 'TRAIN-05', trackNumber: 5, trackOffset: 3.2, status: 'PARKED_READY', u: TRAIN_RESTING_U, speedU: 0, waitTimer: 0, signalGreen: false, isSeeded: false, rakeNumber: 1, manualDispatchRequested: false, locoX: 72.4, locoY: 1.85, locoZ: 18, locoRotY: 0 }],
]);

export const bayLocks = new Map<string, BayLockState>();

export function ensureBayLocksInitialized() {
  if (bayLocks.size > 0) return;
  for (const key of Object.keys(BAY_ANCHORS)) {
    bayLocks.set(key, {
      bayId: key,
      occupiedByTruckId: null,
      truckStoppedAtBay: false,
      transferDone: false,
      transferMode: null,
      containerId: null,
    });
  }
}

ensureBayLocksInitialized();

export function getBayLock(bayId: string): BayLockState {
  ensureBayLocksInitialized();
  let lock = bayLocks.get(bayId);
  if (!lock) {
    lock = {
      bayId,
      occupiedByTruckId: null,
      truckStoppedAtBay: false,
      transferDone: false,
      transferMode: null,
      containerId: null,
    };
    bayLocks.set(bayId, lock);
  }
  return lock;
}

export interface RmgBayZone {
  index: number;
  code: string;
  bayId: 'BAY-01' | 'BAY-02' | 'BAY-03' | 'BAY-04' | 'BAY-05' | 'BAY-06';
  assignedTrainId: TrainId;
  zoneMinU: number;
  zoneMaxU: number;
  bayU: number;
  phase: number;
}

export const RMG_BAY_ZONES: RmgBayZone[] = [
  { index: 0, code: 'RMG-01', bayId: 'BAY-01', assignedTrainId: 'TRAIN-01', zoneMinU: 0.4665, zoneMaxU: 0.4706, bayU: 0.4685, phase: 0.0 },
  { index: 1, code: 'RMG-02', bayId: 'BAY-02', assignedTrainId: 'TRAIN-02', zoneMinU: 0.4718, zoneMaxU: 0.4754, bayU: 0.4736, phase: 0.17 },
  { index: 2, code: 'RMG-03', bayId: 'BAY-03', assignedTrainId: 'TRAIN-03', zoneMinU: 0.4762, zoneMaxU: 0.4786, bayU: 0.4774, phase: 0.34 },
  { index: 3, code: 'RMG-04', bayId: 'BAY-04', assignedTrainId: 'TRAIN-04', zoneMinU: 0.4796, zoneMaxU: 0.4832, bayU: 0.4814, phase: 0.51 },
  { index: 4, code: 'RMG-05', bayId: 'BAY-05', assignedTrainId: 'TRAIN-05', zoneMinU: 0.4842, zoneMaxU: 0.4864, bayU: 0.4852, phase: 0.68 },
  { index: 5, code: 'RMG-06', bayId: 'BAY-06', assignedTrainId: 'TRAIN-05', zoneMinU: 0.4874, zoneMaxU: 0.4912, bayU: 0.4894, phase: 0.85 },
];

/** Active Yard/Warehouse equipment animation signals driven by stopped trucks */
export const liveYardActivity = new Map<
  string,
  { active: boolean; mode: 'DROP' | 'PICK'; containerColor: string; progress: number }
>();

export const liveWarehouseActivity = new Map<
  string,
  { active: boolean; mode: 'DROP' | 'PICK'; progress: number; bayIndex: number }
>();

export const liveWarehouseScannerPulse = {
  active: false,
  intensity: 0,
  truckId: '',
};

const WH_DOOR_SLOTS = 5;
const warehouseBayDoors = new Map<string, (string | null)[]>();

export function acquireWarehouseDoorSlot(whId: string, truckId: string): number {
  let slots = warehouseBayDoors.get(whId);
  if (!slots) {
    slots = Array(WH_DOOR_SLOTS).fill(null);
    warehouseBayDoors.set(whId, slots);
  }
  const existing = slots.indexOf(truckId);
  if (existing >= 0) return existing;
  // Stagger bay pick across all 5 doors [0..4]
  let hash = 0;
  for (let i = 0; i < truckId.length; i++) hash += truckId.charCodeAt(i);
  for (let k = 0; k < WH_DOOR_SLOTS; k++) {
    const idx = (hash + k) % WH_DOOR_SLOTS;
    if (!slots[idx]) {
      slots[idx] = truckId;
      return idx;
    }
  }
  return -1;
}

export function releaseWarehouseDoorSlot(whId: string, truckId: string): void {
  const slots = warehouseBayDoors.get(whId);
  if (!slots) return;
  for (let i = 0; i < slots.length; i++) {
    if (slots[i] === truckId) slots[i] = null;
  }
}

/** Live RMG crane status for inspectors & signal lights */
export const liveRmgStatus = new Map<
  string,
  { state: 'IDLE' | 'EXECUTING' | 'PAUSED_NO_TRAIN'; trainId: TrainId }
>();

/** Live STS crane handshake state (synced by Step3StsCranes) */
export const liveStsStatus = new Map<
  string,
  { state: string; dockId: string; isActive: boolean }
>();

export interface FleetDutySummary {
  totalTrucks: number;
  activeTrucks: number;
  idleTrucks: number;
  activeCranes: number;
  totalCranes: number;
  trucksPerDock: Record<string, number>;
  craneStates: Record<string, string>;
}

export const liveFleetSummary: FleetDutySummary = {
  totalTrucks: 44,
  activeTrucks: 44,
  idleTrucks: 0,
  activeCranes: 13,
  totalCranes: 13,
  trucksPerDock: {},
  craneStates: {},
};
