import { create } from 'zustand';
import type { RoleKey } from '../utils/authRoles';
import { getRoleViewConfig } from '../config/roleViews';
import {
  usePortStore,
  type OfficerRole,
  type SectorType,
} from './usePortStore';

const ROLE_KEY_TO_OFFICER: Record<RoleKey, OfficerRole> = {
  manager: 'MANAGER',
  dock_station: 'DOCK_OFFICER',
  open_yard: 'YARD_OFFICER',
  transport: 'TRANSPORT_OFFICER',
  warehouse: 'WH_OFFICER',
};

const ROLE_KEY_TO_SECTOR: Record<RoleKey, SectorType> = {
  manager: 'ALL_OPS',
  dock_station: 'DOCKS',
  open_yard: 'YARD',
  transport: 'TRANSPORT',
  warehouse: 'WAREHOUSE',
};

const SECTOR_TO_ROLE_KEY: Record<SectorType, RoleKey> = {
  ALL_OPS: 'manager',
  DOCKS: 'dock_station',
  YARD: 'open_yard',
  TRANSPORT: 'transport',
  WAREHOUSE: 'warehouse',
};

export type BerthStatus = 'OCCUPIED' | 'DELAYED' | 'FREE';

export interface OpsBerth {
  id: string;
  label: string;
  vesselName: string | null;
  cargoType: string | null;
  cranes: string[];
  progressPct: number;
  progressLabel: string;
  etaOrEtd: string;
  status: BerthStatus;
  note?: string;
}

export interface OpsQuayCrane {
  id: string;
  berthId: string | null;
  status: 'Operational' | 'Maintenance' | 'Standby';
  utilizationPct: number;
}

export interface OpsIncomingVessel {
  id: string;
  name: string;
  eta: string;
  assignedBerth: string;
  queueLabel: string;
  status: 'APPROACHING' | 'ANCHORED' | 'DOCKED';
  cargoType: string;
}

export interface OpsTug {
  id: string;
  status: 'Active' | 'Standby';
  assignment: string;
}

export interface OpsYardBlock {
  id: string;
  name: string;
  utilizationPct: number;
  usedTeu: number;
  capacityTeu: number;
  tag: string;
  status: 'High Density' | 'Normal' | 'Power Active' | 'Fire/Segregation OK' | 'Staging Available';
}

export interface OpsRtgGroup {
  id: string;
  label: string;
  blockName: string;
  onlineCount: number;
  totalCount: number;
  utilizationPct: number;
  statusText: string;
}

export interface OpsStackingLevel {
  level: '2-high' | '3-high' | '4-high' | '5-high';
  pct: number;
  teu: number;
  color: string;
}

export interface OpsGateLane {
  id: string;
  name: string;
  ratePerHr: number;
  status: 'Normal' | 'Congested' | 'Relieving';
}

export interface OpsRailTrack {
  id: string;
  name: string;
  status: 'Loading' | 'Ready for Departure' | 'Arrived Inbound' | 'Waiting Placement' | 'Available';
  loadedTeu: number;
  capacityTeu: number;
  occupied: boolean;
  alert?: string;
}

export interface OpsWarehouse {
  id: string;
  name: string;
  subtitle: string;
  utilizationPct: number;
  freeSqm: number;
  baysOccupied: number;
  baysTotal: number;
  statusNote: string;
  inboundTrucks: number;
}

export interface OpsPutAwayJob {
  id: string;
  cargo: string;
  route: string;
  status: 'Pending' | 'Approved' | 'Completed';
}

export interface OpsActionLog {
  id: string;
  time: string;
  zone: RoleKey;
  zoneLabel: string;
  message: string;
  severity: 'info' | 'success' | 'warning';
}

export interface OpsToast {
  id: string;
  message: string;
  tone: 'success' | 'info' | 'warning';
}

function nowTimeStamp(): string {
  return new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

let seq = 1;
function nextId(prefix: string): string {
  seq += 1;
  return `${prefix}-${seq}`;
}

function downloadJson(filename: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface PortOpsState {
  sessionRole: RoleKey;
  activeZone: RoleKey;
  isGuest: boolean;

  // Dock Station
  berths: OpsBerth[];
  quayCranes: OpsQuayCrane[];
  incomingVessels: OpsIncomingVessel[];
  inboundTotalCount: number;
  tugs: OpsTug[];
  windGustKnots: number;

  // Open Yard
  yardBlocks: OpsYardBlock[];
  yardTotalCapacityTeu: number;
  yardDwellAvgDays: number;
  rtgGroups: OpsRtgGroup[];
  stackingHeights: OpsStackingLevel[];
  reeferTempC: number;

  // Transport & Gate
  activeTrucksTotal: number;
  truckSplits: {
    yardToDock: number;
    gateToWh: number;
    dockToIcd: number;
    stagingTurnaround: number;
  };
  gateInPerHr: number;
  gateOutPerHr: number;
  gateTurnaroundMin: number;
  tasQueueCount: number;
  northGateLanes: OpsGateLane[];
  southGateStatus: string;
  southGateRatePerHr: number;
  railTracks: OpsRailTrack[];

  // Warehouse & CFS
  warehouses: OpsWarehouse[];
  cfsUtilizationPct: number;
  pendingClearanceCount: number;
  putAwayJobsCount: number;
  putAwayQueue: OpsPutAwayJob[];

  // Executive GM metrics
  avgTurnaroundHours: number;
  vesselEfficiencyPct: number;
  railDispatchOnTimePct: number;

  // Logs & UI feedback
  actionLogs: OpsActionLog[];
  toast: OpsToast | null;
  dismissToast: () => void;

  // Role & Navigation
  syncSessionRole: (role: RoleKey, isGuest: boolean) => void;
  drillDownZone: (zone: RoleKey) => void;
  returnToGmOverview: () => void;
  selectSector: (sector: SectorType) => void;

  // Interactive Actions (Dock)
  approveMooringRequest: () => void;
  reassignQuayCranes: () => void;
  requestTugAssist: () => void;
  issueDepartureClearance: () => void;

  // Interactive Actions (Transport)
  clearGateLane2Bypass: () => void;
  dispatchTrain02: () => void;
  rerouteTruckFleetWh02: () => void;
  issueRailClearance: () => void;

  // Interactive Actions (Yard)
  triggerBlockReshuffling: () => void;
  allocateYardSlotBlockB: () => void;
  reassignRtgToBlockA: () => void;
  exportYardBayReport: () => void;

  // Interactive Actions (Warehouse)
  approvePutAwaySchedule: () => void;
  allocateBayDoor: () => void;
  authorizeCustomsSealRelease: () => void;
  triggerHazmatVentProtocol: () => void;

  // Interactive Actions (Port GM)
  approveAllOpsAllocation: () => void;
  deployEmergencyTugOrRake: () => void;
  interSectorResourceBalance: () => void;
  exportMasterOpsAudit: () => void;
}

function appendLog(
  logs: OpsActionLog[],
  zone: RoleKey,
  zoneLabel: string,
  message: string,
  severity: 'info' | 'success' | 'warning' = 'success'
): OpsActionLog[] {
  const entry: OpsActionLog = {
    id: nextId('log'),
    time: nowTimeStamp(),
    zone,
    zoneLabel,
    message,
    severity,
  };
  return [entry, ...logs].slice(0, 60);
}

export const usePortOpsStore = create<PortOpsState>((set, get) => ({
  sessionRole: 'manager',
  activeZone: 'manager',
  isGuest: false,

  berths: [
    {
      id: 'Berth 01',
      label: 'Berth 01',
      vesselName: 'Sagar Tara',
      cargoType: 'General Dry',
      cranes: ['QC-01', 'QC-02', 'QC-03'],
      progressPct: 68,
      progressLabel: '68% unloaded',
      etaOrEtd: 'ETD 19:45',
      status: 'OCCUPIED',
    },
    {
      id: 'Berth 02',
      label: 'Berth 02',
      vesselName: 'Ela S',
      cargoType: 'Reefer / Cold-Chain',
      cranes: ['QC-04', 'QC-05'],
      progressPct: 42,
      progressLabel: '42% loaded',
      etaOrEtd: 'ETD 22:15',
      status: 'OCCUPIED',
    },
    {
      id: 'Berth 03',
      label: 'Berth 03',
      vesselName: 'Ocean Morganite',
      cargoType: 'Hazmat',
      cranes: ['QC-06', 'QC-07'],
      progressPct: 18,
      progressLabel: '18% · Tug Swap',
      etaOrEtd: 'Active delay: Tug Swap',
      status: 'DELAYED',
      note: 'Active delay: Tug Swap',
    },
    {
      id: 'Berth 04',
      label: 'Berth 04',
      vesselName: null,
      cargoType: null,
      cranes: [],
      progressPct: 0,
      progressLabel: 'Free - Ready for Docking',
      etaOrEtd: 'Incoming APJ Prithvi ETA 01:15',
      status: 'FREE',
    },
    {
      id: 'Berth 05',
      label: 'Berth 05',
      vesselName: 'Coastal Feeder IV',
      cargoType: 'Bulk-Feeder',
      cranes: ['QC-08'],
      progressPct: 54,
      progressLabel: '54% unloaded',
      etaOrEtd: 'ETD 23:30',
      status: 'OCCUPIED',
    },
    {
      id: 'Berth 06',
      label: 'Berth 06',
      vesselName: null,
      cargoType: null,
      cranes: [],
      progressPct: 0,
      progressLabel: 'Free / Standby',
      etaOrEtd: 'Standby',
      status: 'FREE',
    },
  ],

  quayCranes: [
    { id: 'QC-01', berthId: 'Berth 01', status: 'Operational', utilizationPct: 86 },
    { id: 'QC-02', berthId: 'Berth 01', status: 'Operational', utilizationPct: 84 },
    { id: 'QC-03', berthId: 'Berth 01', status: 'Operational', utilizationPct: 82 },
    { id: 'QC-04', berthId: 'Berth 02', status: 'Operational', utilizationPct: 79 },
    { id: 'QC-05', berthId: 'Berth 02', status: 'Operational', utilizationPct: 80 },
    { id: 'QC-06', berthId: 'Berth 03', status: 'Maintenance', utilizationPct: 0 },
    { id: 'QC-07', berthId: 'Berth 03', status: 'Standby', utilizationPct: 12 },
    { id: 'QC-08', berthId: 'Berth 05', status: 'Standby', utilizationPct: 18 },
  ],

  incomingVessels: [
    {
      id: 'v-apj',
      name: 'APJ PRITHVI',
      eta: '01:15',
      assignedBerth: 'Berth 04',
      queueLabel: 'Assigned Berth 04',
      status: 'APPROACHING',
      cargoType: 'General Dry',
    },
    {
      id: 'v-maersk',
      name: 'MAERSK NAVI',
      eta: '03:40',
      assignedBerth: 'Berth 06',
      queueLabel: 'Queue #2',
      status: 'ANCHORED',
      cargoType: 'Export / Import CFS',
    },
    {
      id: 'v-glory',
      name: 'MARITIME GLORY',
      eta: '06:10',
      assignedBerth: 'Pending',
      queueLabel: 'Queue #3',
      status: 'ANCHORED',
      cargoType: 'Reefer / Cold-Chain',
    },
  ],
  inboundTotalCount: 5,

  tugs: [
    { id: 'TUG-01', status: 'Active', assignment: 'Berth 01 Escort' },
    { id: 'TUG-02', status: 'Active', assignment: 'Berth 02 Hold' },
    { id: 'TUG-03', status: 'Active', assignment: 'Berth 03 Swap' },
    { id: 'TUG-04', status: 'Standby', assignment: 'Channel Standby' },
  ],
  windGustKnots: 18,

  yardBlocks: [
    {
      id: 'BLOCK-A',
      name: 'Block A (Import)',
      utilizationPct: 86,
      usedTeu: 3420,
      capacityTeu: 3976,
      tag: 'High Density',
      status: 'High Density',
    },
    {
      id: 'BLOCK-B',
      name: 'Block B (Export)',
      utilizationPct: 62,
      usedTeu: 2480,
      capacityTeu: 4000,
      tag: 'Normal',
      status: 'Normal',
    },
    {
      id: 'BLOCK-C',
      name: 'Block C (Reefer Bay)',
      utilizationPct: 82,
      usedTeu: 1120,
      capacityTeu: 1366,
      tag: 'Power Active',
      status: 'Power Active',
    },
    {
      id: 'BLOCK-D',
      name: 'Block D (Hazardous)',
      utilizationPct: 48,
      usedTeu: 940,
      capacityTeu: 1958,
      tag: 'Fire/Segregation OK',
      status: 'Fire/Segregation OK',
    },
    {
      id: 'BMCT',
      name: 'BMCT Blocks',
      utilizationPct: 58,
      usedTeu: 4210,
      capacityTeu: 7258,
      tag: 'Normal',
      status: 'Normal',
    },
    {
      id: 'AREA-02',
      name: 'Open Yard Area 02',
      utilizationPct: 74,
      usedTeu: 5722,
      capacityTeu: 5622,
      tag: '26% free / staging available',
      status: 'Staging Available',
    },
  ],
  yardTotalCapacityTeu: 24180,
  yardDwellAvgDays: 3.2,
  rtgGroups: [
    {
      id: 'rtg-a',
      label: 'RTG-01–04',
      blockName: 'Block A',
      onlineCount: 4,
      totalCount: 4,
      utilizationPct: 88,
      statusText: 'Active · 88%',
    },
    {
      id: 'rtg-b',
      label: 'RTG-05–08',
      blockName: 'Block B',
      onlineCount: 4,
      totalCount: 4,
      utilizationPct: 72,
      statusText: 'Active · 72%',
    },
    {
      id: 'rtg-c',
      label: 'RTG-09–10',
      blockName: 'Block C',
      onlineCount: 2,
      totalCount: 2,
      utilizationPct: 79,
      statusText: 'Reefer Priority',
    },
    {
      id: 'rtg-d',
      label: 'RTG-11–12',
      blockName: 'Block D',
      onlineCount: 1,
      totalCount: 2,
      utilizationPct: 45,
      statusText: '1 Active / 1 Standby',
    },
    {
      id: 'rtg-m',
      label: 'RTG-13',
      blockName: 'Workshop',
      onlineCount: 0,
      totalCount: 1,
      utilizationPct: 0,
      statusText: 'Maintenance',
    },
    {
      id: 'rtg-bmct',
      label: 'RTG-14–16',
      blockName: 'BMCT / Staging',
      onlineCount: 3,
      totalCount: 3,
      utilizationPct: 76,
      statusText: 'Active',
    },
  ],
  stackingHeights: [
    { level: '2-high', pct: 22, teu: 3936, color: '#22d3ee' },
    { level: '3-high', pct: 34, teu: 6083, color: '#38bdf8' },
    { level: '4-high', pct: 29, teu: 5189, color: '#f59e0b' },
    { level: '5-high', pct: 15, teu: 2684, color: '#f43f5e' },
  ],
  reeferTempC: 4.1,

  activeTrucksTotal: 342,
  truckSplits: {
    yardToDock: 124,
    gateToWh: 86,
    dockToIcd: 54,
    stagingTurnaround: 78,
  },
  gateInPerHr: 48,
  gateOutPerHr: 42,
  gateTurnaroundMin: 22,
  tasQueueCount: 42,
  northGateLanes: [
    { id: 'lane-1', name: 'Lane 1 RFID', ratePerHr: 14, status: 'Normal' },
    { id: 'lane-2', name: 'Lane 2 Manual/Customs', ratePerHr: 8, status: 'Congested' },
    { id: 'lane-3', name: 'Lane 3 Reefer Express', ratePerHr: 18, status: 'Normal' },
    { id: 'lane-4', name: 'Lane 4 Outbound', ratePerHr: 22, status: 'Normal' },
  ],
  southGateStatus: 'Normal',
  southGateRatePerHr: 28,

  railTracks: [
    {
      id: 'TRAIN-01',
      name: 'TRAIN-01: ICD Rail Express',
      status: 'Loading',
      loadedTeu: 48,
      capacityTeu: 50,
      occupied: true,
    },
    {
      id: 'TRAIN-02',
      name: 'TRAIN-02: Concor Special',
      status: 'Ready for Departure',
      loadedTeu: 50,
      capacityTeu: 50,
      occupied: true,
    },
    {
      id: 'TRAIN-03',
      name: 'TRAIN-03: Pune / Nagpur Rake',
      status: 'Arrived Inbound',
      loadedTeu: 42,
      capacityTeu: 50,
      occupied: true,
      alert: 'Delayed 12 mins at Nhava junction',
    },
    {
      id: 'TRAIN-04',
      name: 'TRAIN-04: Tuglakabad',
      status: 'Waiting Placement',
      loadedTeu: 12,
      capacityTeu: 50,
      occupied: true,
    },
    {
      id: 'TRACK-05',
      name: 'TRACK 5: EMPTY / AVAILABLE',
      status: 'Available',
      loadedTeu: 0,
      capacityTeu: 50,
      occupied: false,
    },
  ],

  warehouses: [
    {
      id: 'WH-01',
      name: 'WH-01 (Cold Chain / Reefer)',
      subtitle: 'Temp -18°C / -22°C · Free 160 sq.m',
      utilizationPct: 84,
      freeSqm: 160,
      baysOccupied: 6,
      baysTotal: 8,
      statusNote: 'Temp -18°C / -22°C',
      inboundTrucks: 2,
    },
    {
      id: 'WH-02',
      name: 'WH-02 (High-Value / Electronics)',
      subtitle: 'Security Level 1 Armed',
      utilizationPct: 58,
      freeSqm: 420,
      baysOccupied: 4,
      baysTotal: 6,
      statusNote: 'Security Level 1 Armed',
      inboundTrucks: 1,
    },
    {
      id: 'WH-03',
      name: 'WH-03 (Export / Import CFS)',
      subtitle: 'High Density · 12 trucks staged',
      utilizationPct: 91,
      freeSqm: 95,
      baysOccupied: 8,
      baysTotal: 10,
      statusNote: 'High Density · 12 trucks staged',
      inboundTrucks: 12,
    },
    {
      id: 'WH-04',
      name: 'WH-04 (Hazardous / Chemical)',
      subtitle: 'Safe Segregation',
      utilizationPct: 44,
      freeSqm: 510,
      baysOccupied: 2,
      baysTotal: 4,
      statusNote: 'Safe Segregation',
      inboundTrucks: 0,
    },
    {
      id: 'WH-05',
      name: 'WH-05 (General / LCL Cargo)',
      subtitle: 'Bays 8/8 Active',
      utilizationPct: 76,
      freeSqm: 260,
      baysOccupied: 8,
      baysTotal: 8,
      statusNote: 'Active LCL Consolidation',
      inboundTrucks: 3,
    },
  ],
  cfsUtilizationPct: 71,
  pendingClearanceCount: 14,
  putAwayJobsCount: 42,
  putAwayQueue: [
    { id: 'Job #WH-309', cargo: '24 Pallets General', route: 'Dock 01 → WH-05', status: 'Pending' },
    { id: 'Job #WH-310', cargo: '12 Reefers Foodstuff', route: 'Dock 02 → WH-01', status: 'Pending' },
    { id: 'Job #WH-311', cargo: '8 Crates Electronics', route: 'Gate 1 → WH-02', status: 'Pending' },
  ],

  avgTurnaroundHours: 5.7,
  vesselEfficiencyPct: 94,
  railDispatchOnTimePct: 98,

  actionLogs: [
    {
      id: 'init-dock-1',
      time: '17:42:15',
      zone: 'dock_station',
      zoneLabel: 'Dock Station',
      message: 'SAGAR TARA finished bay 04 discharge.',
      severity: 'success',
    },
    {
      id: 'init-dock-2',
      time: '17:39:10',
      zone: 'dock_station',
      zoneLabel: 'Dock Station',
      message: 'Tug-02 dispatched to Berth 03.',
      severity: 'info',
    },
    {
      id: 'init-1',
      time: '14:10:12',
      zone: 'dock_station',
      zoneLabel: 'Dock Station',
      message: 'Berth 03 Ocean Morganite flagged tug swap delay; QC-06 in maintenance.',
      severity: 'warning',
    },
    {
      id: 'init-2',
      time: '14:12:04',
      zone: 'transport',
      zoneLabel: 'Transport & Rail',
      message: 'TRAIN-03 Pune / Nagpur Rake delayed 12 mins at Nhava junction.',
      severity: 'warning',
    },
    {
      id: 'init-3',
      time: '14:14:30',
      zone: 'open_yard',
      zoneLabel: 'Open Yard',
      message: 'Block A (Import) at 86% high density; Reefer Bay C-12 monitoring active.',
      severity: 'info',
    },
    {
      id: 'init-4',
      time: '14:16:08',
      zone: 'warehouse',
      zoneLabel: 'Warehouse & CFS',
      message: 'WH-03 CFS at 91% density with 12 trucks staged at export apron.',
      severity: 'warning',
    },
  ],
  toast: null,
  dismissToast: () => set({ toast: null }),

  syncSessionRole: (role, isGuest) => {
    const cfg = getRoleViewConfig(role);
    set({ sessionRole: role, activeZone: role, isGuest });
    const port = usePortStore.getState();
    port.setUserRole(ROLE_KEY_TO_OFFICER[role]);
    if (cfg.camera.presetId) {
      port.setCameraPreset(cfg.camera.presetId);
    } else {
      port.flyToPose(cfg.camera.pose);
    }
  },

  drillDownZone: (zone) => {
    if (get().sessionRole !== 'manager') return;
    const cfg = getRoleViewConfig(zone);
    set({ activeZone: zone });
    const port = usePortStore.getState();
    port.setActiveSector(ROLE_KEY_TO_SECTOR[zone]);
    if (cfg.camera.presetId) {
      port.setCameraPreset(cfg.camera.presetId);
    } else {
      port.flyToPose(cfg.camera.pose);
    }
  },

  returnToGmOverview: () => {
    const cfg = getRoleViewConfig('manager');
    set({ activeZone: 'manager' });
    const port = usePortStore.getState();
    port.setActiveSector('ALL_OPS');
    if (cfg.camera.presetId) {
      port.setCameraPreset(cfg.camera.presetId);
    } else {
      port.flyToPose(cfg.camera.pose);
    }
  },

  selectSector: (sector) => {
    if (get().sessionRole !== 'manager') return;
    const zone = SECTOR_TO_ROLE_KEY[sector];
    get().drillDownZone(zone);
  },

  // --- DOCK ACTIONS ---
  approveMooringRequest: () => {
    const s = get();
    if (s.isGuest) {
      set({ toast: { id: nextId('t'), message: 'Read-only guest preview', tone: 'warning' } });
      return;
    }
    const freeBerth = s.berths.find((b) => b.status === 'FREE');
    const arriving = s.incomingVessels.find((v) => v.status !== 'DOCKED');
    if (!freeBerth || !arriving) {
      set({
        toast: { id: nextId('t'), message: 'No free berth or pending vessel for mooring', tone: 'info' },
      });
      return;
    }
    const msg = `Approved mooring for ${arriving.name} at ${freeBerth.label}.`;
    set({
      berths: s.berths.map((b) =>
        b.id === freeBerth.id
          ? {
              ...b,
              vesselName: arriving.name,
              cargoType: arriving.cargoType,
              cranes: ['QC-08'],
              progressPct: 4,
              progressLabel: '4% mooring',
              etaOrEtd: 'ETD +18h',
              status: 'OCCUPIED',
            }
          : b
      ),
      incomingVessels: s.incomingVessels.map((v) =>
        v.id === arriving.id ? { ...v, status: 'DOCKED', queueLabel: `Docked ${freeBerth.label}` } : v
      ),
      inboundTotalCount: Math.max(0, s.inboundTotalCount - 1),
      actionLogs: appendLog(s.actionLogs, 'dock_station', 'Dock Station', msg, 'success'),
      toast: { id: nextId('t'), message: msg, tone: 'success' },
    });
  },

  reassignQuayCranes: () => {
    const s = get();
    if (s.isGuest) {
      set({ toast: { id: nextId('t'), message: 'Read-only guest preview', tone: 'warning' } });
      return;
    }
    const msg = 'Reassigned standby QC-07/QC-08 to active berths; crane utilization boosted.';
    set({
      quayCranes: s.quayCranes.map((qc) =>
        qc.status === 'Standby'
          ? { ...qc, status: 'Operational', utilizationPct: 76 }
          : qc
      ),
      actionLogs: appendLog(s.actionLogs, 'dock_station', 'Dock Station', msg, 'success'),
      toast: { id: nextId('t'), message: msg, tone: 'success' },
    });
  },

  requestTugAssist: () => {
    const s = get();
    if (s.isGuest) {
      set({ toast: { id: nextId('t'), message: 'Read-only guest preview', tone: 'warning' } });
      return;
    }
    const msg = 'Dispatched TUG-04 to Berth 03 (Ocean Morganite) to clear tug swap delay.';
    set({
      tugs: s.tugs.map((t) =>
        t.id === 'TUG-04' ? { ...t, status: 'Active', assignment: 'Berth 03 Assist' } : t
      ),
      berths: s.berths.map((b) =>
        b.id === 'Berth 03'
          ? { ...b, status: 'OCCUPIED', progressLabel: '24% · Tug Assisted', note: undefined, etaOrEtd: 'ETD 23:45' }
          : b
      ),
      actionLogs: appendLog(s.actionLogs, 'dock_station', 'Dock Station', msg, 'success'),
      toast: { id: nextId('t'), message: msg, tone: 'success' },
    });
  },

  issueDepartureClearance: () => {
    const s = get();
    if (s.isGuest) {
      set({ toast: { id: nextId('t'), message: 'Read-only guest preview', tone: 'warning' } });
      return;
    }
    const occupied = s.berths.find((b) => b.status === 'OCCUPIED' && b.id !== 'Berth 01') ?? s.berths.find((b) => b.status === 'OCCUPIED');
    if (!occupied) {
      set({ toast: { id: nextId('t'), message: 'No occupied berth ready for departure', tone: 'info' } });
      return;
    }
    const msg = `Issued departure clearance for ${occupied.vesselName ?? occupied.id}; ${occupied.label} now FREE.`;
    set({
      berths: s.berths.map((b) =>
        b.id === occupied.id
          ? {
              ...b,
              vesselName: null,
              cargoType: null,
              cranes: [],
              progressPct: 0,
              progressLabel: 'Free - Ready for Docking',
              etaOrEtd: 'Cleared for next arrival',
              status: 'FREE',
              note: undefined,
            }
          : b
      ),
      actionLogs: appendLog(s.actionLogs, 'dock_station', 'Dock Station', msg, 'success'),
      toast: { id: nextId('t'), message: msg, tone: 'success' },
    });
  },

  // --- TRANSPORT ACTIONS ---
  clearGateLane2Bypass: () => {
    const s = get();
    if (s.isGuest) {
      set({ toast: { id: nextId('t'), message: 'Read-only guest preview', tone: 'warning' } });
      return;
    }
    const msg = 'Gate Lane 2 Customs Bypass activated; queue easing & turnaround improved.';
    set({
      northGateLanes: s.northGateLanes.map((l) =>
        l.id === 'lane-2' ? { ...l, status: 'Relieving', ratePerHr: 15 } : l
      ),
      gateInPerHr: s.gateInPerHr + 5,
      gateTurnaroundMin: Math.max(15, s.gateTurnaroundMin - 3),
      tasQueueCount: Math.max(12, s.tasQueueCount - 8),
      actionLogs: appendLog(s.actionLogs, 'transport', 'Transport & Rail', msg, 'success'),
      toast: { id: nextId('t'), message: msg, tone: 'success' },
    });
  },

  dispatchTrain02: () => {
    const s = get();
    if (s.isGuest) {
      set({ toast: { id: nextId('t'), message: 'Read-only guest preview', tone: 'warning' } });
      return;
    }
    const t2 = s.railTracks.find((t) => t.id === 'TRAIN-02');
    if (!t2 || !t2.occupied) {
      set({ toast: { id: nextId('t'), message: 'TRAIN-02 already departed Track 2', tone: 'info' } });
      return;
    }
    const msg = 'Dispatched TRAIN-02: Concor Special (50/50 TEU); Track 2 cleared.';
    set({
      railTracks: s.railTracks.map((t) =>
        t.id === 'TRAIN-02'
          ? {
              ...t,
              name: 'TRACK 2: EMPTY / AVAILABLE',
              status: 'Available',
              loadedTeu: 0,
              occupied: false,
            }
          : t
      ),
      actionLogs: appendLog(s.actionLogs, 'transport', 'Transport & Rail', msg, 'success'),
      toast: { id: nextId('t'), message: msg, tone: 'success' },
    });
  },

  rerouteTruckFleetWh02: () => {
    const s = get();
    if (s.isGuest) {
      set({ toast: { id: nextId('t'), message: 'Read-only guest preview', tone: 'warning' } });
      return;
    }
    const msg = 'Rerouted 14 staging trucks toward WH-02 & ICD Rail transfer corridor.';
    set({
      truckSplits: {
        ...s.truckSplits,
        gateToWh: s.truckSplits.gateToWh + 10,
        dockToIcd: s.truckSplits.dockToIcd + 4,
        stagingTurnaround: Math.max(20, s.truckSplits.stagingTurnaround - 14),
      },
      actionLogs: appendLog(s.actionLogs, 'transport', 'Transport & Rail', msg, 'success'),
      toast: { id: nextId('t'), message: msg, tone: 'success' },
    });
  },

  issueRailClearance: () => {
    const s = get();
    if (s.isGuest) {
      set({ toast: { id: nextId('t'), message: 'Read-only guest preview', tone: 'warning' } });
      return;
    }
    const msg = 'Issued Nhava junction priority signal for TRAIN-03 (Pune / Nagpur Rake).';
    set({
      railTracks: s.railTracks.map((t) =>
        t.id === 'TRAIN-03' ? { ...t, alert: undefined, status: 'Loading' } : t
      ),
      actionLogs: appendLog(s.actionLogs, 'transport', 'Transport & Rail', msg, 'success'),
      toast: { id: nextId('t'), message: msg, tone: 'success' },
    });
  },

  // --- YARD ACTIONS ---
  triggerBlockReshuffling: () => {
    const s = get();
    if (s.isGuest) {
      set({ toast: { id: nextId('t'), message: 'Read-only guest preview', tone: 'warning' } });
      return;
    }
    const msg = 'Triggered Block A → Block B container reshuffling; Block A density reduced to 81%.';
    set({
      yardBlocks: s.yardBlocks.map((b) => {
        if (b.id === 'BLOCK-A') {
          return { ...b, utilizationPct: Math.max(70, b.utilizationPct - 5), usedTeu: Math.max(2800, b.usedTeu - 190), tag: 'Re-shuffling', status: 'Normal' };
        }
        if (b.id === 'BLOCK-B') {
          return { ...b, utilizationPct: Math.min(85, b.utilizationPct + 4), usedTeu: b.usedTeu + 160 };
        }
        return b;
      }),
      actionLogs: appendLog(s.actionLogs, 'open_yard', 'Open Yard', msg, 'success'),
      toast: { id: nextId('t'), message: msg, tone: 'success' },
    });
  },

  allocateYardSlotBlockB: () => {
    const s = get();
    if (s.isGuest) {
      set({ toast: { id: nextId('t'), message: 'Read-only guest preview', tone: 'warning' } });
      return;
    }
    const msg = 'Allocated 120 TEU staging slots in Block B (Export) for incoming berth discharge.';
    set({
      yardBlocks: s.yardBlocks.map((b) =>
        b.id === 'BLOCK-B'
          ? { ...b, utilizationPct: Math.min(92, b.utilizationPct + 3), usedTeu: b.usedTeu + 120 }
          : b
      ),
      actionLogs: appendLog(s.actionLogs, 'open_yard', 'Open Yard', msg, 'success'),
      toast: { id: nextId('t'), message: msg, tone: 'success' },
    });
  },

  reassignRtgToBlockA: () => {
    const s = get();
    if (s.isGuest) {
      set({ toast: { id: nextId('t'), message: 'Read-only guest preview', tone: 'warning' } });
      return;
    }
    const msg = 'Reassigned standby RTG-12 from Block D to Block A to relieve dwell backlog.';
    set({
      rtgGroups: s.rtgGroups.map((g) => {
        if (g.id === 'rtg-a') {
          return { ...g, onlineCount: g.onlineCount + 1, totalCount: g.totalCount + 1, statusText: 'Boosted · 92%' };
        }
        if (g.id === 'rtg-d') {
          return { ...g, onlineCount: 1, totalCount: 1, statusText: '1 Active' };
        }
        return g;
      }),
      actionLogs: appendLog(s.actionLogs, 'open_yard', 'Open Yard', msg, 'success'),
      toast: { id: nextId('t'), message: msg, tone: 'success' },
    });
  },

  exportYardBayReport: () => {
    const s = get();
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    downloadJson(`pratyaksh-yard-bay-report-${stamp}.json`, {
      exportedAt: new Date().toISOString(),
      zone: 'Open Yard',
      totalCapacityTeu: s.yardTotalCapacityTeu,
      dwellAvgDays: s.yardDwellAvgDays,
      blocks: s.yardBlocks,
      rtgGroups: s.rtgGroups,
      stackingHeights: s.stackingHeights,
    });
    const msg = 'Exported Open Yard bay & RTG report (JSON).';
    set({
      actionLogs: appendLog(s.actionLogs, 'open_yard', 'Open Yard', msg, 'info'),
      toast: { id: nextId('t'), message: msg, tone: 'info' },
    });
  },

  // --- WAREHOUSE ACTIONS ---
  approvePutAwaySchedule: () => {
    const s = get();
    if (s.isGuest) {
      set({ toast: { id: nextId('t'), message: 'Read-only guest preview', tone: 'warning' } });
      return;
    }
    const msg = 'Approved pending put-away schedule; 6 warehouse jobs dispatched to bays.';
    set({
      putAwayJobsCount: Math.max(0, s.putAwayJobsCount - 6),
      putAwayQueue: s.putAwayQueue.map((j, idx) =>
        idx === 0 ? { ...j, status: 'Approved' } : j
      ),
      actionLogs: appendLog(s.actionLogs, 'warehouse', 'Warehouse & CFS', msg, 'success'),
      toast: { id: nextId('t'), message: msg, tone: 'success' },
    });
  },

  allocateBayDoor: () => {
    const s = get();
    if (s.isGuest) {
      set({ toast: { id: nextId('t'), message: 'Read-only guest preview', tone: 'warning' } });
      return;
    }
    const msg = 'Allocated open dock door at WH-02 (High-Value / Electronics) for inbound cargo.';
    set({
      warehouses: s.warehouses.map((w) =>
        w.id === 'WH-02' && w.baysOccupied < w.baysTotal
          ? { ...w, baysOccupied: w.baysOccupied + 1, inboundTrucks: w.inboundTrucks + 1 }
          : w
      ),
      actionLogs: appendLog(s.actionLogs, 'warehouse', 'Warehouse & CFS', msg, 'success'),
      toast: { id: nextId('t'), message: msg, tone: 'success' },
    });
  },

  authorizeCustomsSealRelease: () => {
    const s = get();
    if (s.isGuest) {
      set({ toast: { id: nextId('t'), message: 'Read-only guest preview', tone: 'warning' } });
      return;
    }
    const msg = 'Authorized customs seal release for 3 CFS export lots.';
    set({
      pendingClearanceCount: Math.max(0, s.pendingClearanceCount - 3),
      actionLogs: appendLog(s.actionLogs, 'warehouse', 'Warehouse & CFS', msg, 'success'),
      toast: { id: nextId('t'), message: msg, tone: 'success' },
    });
  },

  triggerHazmatVentProtocol: () => {
    const s = get();
    if (s.isGuest) {
      set({ toast: { id: nextId('t'), message: 'Read-only guest preview', tone: 'warning' } });
      return;
    }
    const msg = 'WH-04 Hazmat ventilation & thermal purge protocol verified active.';
    set({
      warehouses: s.warehouses.map((w) =>
        w.id === 'WH-04' ? { ...w, statusNote: 'Vent Purge Active · Safe' } : w
      ),
      actionLogs: appendLog(s.actionLogs, 'warehouse', 'Warehouse & CFS', msg, 'warning'),
      toast: { id: nextId('t'), message: msg, tone: 'warning' },
    });
  },

  // --- PORT GM ACTIONS ---
  approveAllOpsAllocation: () => {
    const s = get();
    if (s.isGuest) {
      set({ toast: { id: nextId('t'), message: 'Read-only guest preview', tone: 'warning' } });
      return;
    }
    const msg = 'Port GM approved all-ops AI berth, yard, and rail resource allocation.';
    set({
      vesselEfficiencyPct: Math.min(99, s.vesselEfficiencyPct + 2),
      avgTurnaroundHours: Math.max(4.8, Number((s.avgTurnaroundHours - 0.2).toFixed(1))),
      actionLogs: appendLog(s.actionLogs, 'manager', 'Port GM', msg, 'success'),
      toast: { id: nextId('t'), message: msg, tone: 'success' },
    });
  },

  deployEmergencyTugOrRake: () => {
    const s = get();
    if (s.isGuest) {
      set({ toast: { id: nextId('t'), message: 'Read-only guest preview', tone: 'warning' } });
      return;
    }
    const msg = 'Port GM deployed reserve TUG-04 & standby rail rake to clear channel bottleneck.';
    set({
      tugs: s.tugs.map((t) =>
        t.id === 'TUG-04' ? { ...t, status: 'Active', assignment: 'GM Emergency Dispatch' } : t
      ),
      actionLogs: appendLog(s.actionLogs, 'manager', 'Port GM', msg, 'warning'),
      toast: { id: nextId('t'), message: msg, tone: 'warning' },
    });
  },

  interSectorResourceBalance: () => {
    const s = get();
    if (s.isGuest) {
      set({ toast: { id: nextId('t'), message: 'Read-only guest preview', tone: 'warning' } });
      return;
    }
    const msg = 'Executed inter-sector load balance across Dock, Open Yard, and ICD Rail.';
    set({
      gateTurnaroundMin: Math.max(16, s.gateTurnaroundMin - 2),
      yardBlocks: s.yardBlocks.map((b) =>
        b.id === 'BLOCK-A'
          ? { ...b, utilizationPct: Math.max(72, b.utilizationPct - 3), usedTeu: Math.max(2900, b.usedTeu - 120) }
          : b
      ),
      actionLogs: appendLog(s.actionLogs, 'manager', 'Port GM', msg, 'success'),
      toast: { id: nextId('t'), message: msg, tone: 'success' },
    });
  },

  exportMasterOpsAudit: () => {
    const s = get();
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    downloadJson(`pratyaksh-master-ops-audit-${stamp}.json`, {
      exportedAt: new Date().toISOString(),
      berths: s.berths,
      quayCranes: s.quayCranes,
      yardBlocks: s.yardBlocks,
      northGateLanes: s.northGateLanes,
      railTracks: s.railTracks,
      warehouses: s.warehouses,
      kpis: {
        avgTurnaroundHours: s.avgTurnaroundHours,
        vesselEfficiencyPct: s.vesselEfficiencyPct,
        yardDwellAvgDays: s.yardDwellAvgDays,
        railDispatchOnTimePct: s.railDispatchOnTimePct,
      },
      recentLogs: s.actionLogs.slice(0, 20),
    });
    const msg = 'Exported Master Port Operations Audit snapshot (JSON).';
    set({
      actionLogs: appendLog(s.actionLogs, 'manager', 'Port GM', msg, 'info'),
      toast: { id: nextId('t'), message: msg, tone: 'info' },
    });
  },
}));
