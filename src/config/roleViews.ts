import type { RoleKey } from '../utils/authRoles';
import { CAMERA_PRESETS, type CameraPose, type CameraPresetId } from '../store/usePortStore';

export interface RoleCameraPreset {
  presetId?: CameraPresetId;
  label: string;
  pose: CameraPose;
}

export interface RoleViewConfig {
  key: RoleKey;
  title: string;
  shortLabel: string;
  badge: string;
  zoneTitle: string;
  voiceAgentHeader: string;
  camera: RoleCameraPreset;
  visiblePins: string[];
}

export const ROLE_VIEW_CONFIGS: Record<RoleKey, RoleViewConfig> = {
  manager: {
    key: 'manager',
    title: 'Port General Manager',
    shortLabel: 'Port GM',
    badge: 'PORT GENERAL MANAGER',
    zoneTitle: 'Full Port Command',
    voiceAgentHeader: 'PRATYAKSH VOICE AGENT - PORT GM COMMAND',
    camera: {
      presetId: 'dock_berth_focus',
      label: CAMERA_PRESETS.dock_berth_focus.label,
      pose: CAMERA_PRESETS.dock_berth_focus.pose,
    },
    visiblePins: ['dock01', 'dock02', 'openYard', 'wh01', 'wh03', 'rail'],
  },
  dock_station: {
    key: 'dock_station',
    title: 'Dock Station Officer',
    shortLabel: 'Dock Officer',
    badge: 'DOCK STATION OFFICER',
    zoneTitle: 'Dock Station',
    voiceAgentHeader: 'PRATYAKSH VOICE AGENT - DOCK OPS',
    camera: {
      presetId: 'dock_berth_focus',
      label: CAMERA_PRESETS.dock_berth_focus.label,
      pose: CAMERA_PRESETS.dock_berth_focus.pose,
    },
    visiblePins: ['dock01', 'dock02', 'dock03', 'dock04', 'qc01', 'qc02', 'qc03'],
  },
  transport: {
    key: 'transport',
    title: 'Transport & Gate Officer',
    shortLabel: 'Transport Officer',
    badge: 'TRANSPORT & GATE OFFICER',
    zoneTitle: 'Transport & Rail',
    voiceAgentHeader: 'PRATYAKSH VOICE AGENT - TRANSPORT & RAIL OPS',
    camera: {
      label: 'Gate Plaza, Lanes & ICD Rail',
      pose: { position: [98, 38, 108], target: [58, 2, 48] },
    },
    visiblePins: ['gateNorth', 'gateSouth', 'rail', 'TRAIN-01', 'TRAIN-02', 'TRAIN-03', 'TRAIN-04'],
  },
  open_yard: {
    key: 'open_yard',
    title: 'Open Yard Officer',
    shortLabel: 'Yard Officer',
    badge: 'OPEN YARD OFFICER',
    zoneTitle: 'Open Yard',
    voiceAgentHeader: 'PRATYAKSH VOICE AGENT - OPEN YARD OPS',
    camera: {
      label: 'Container Yard & RTG Cranes',
      pose: { position: [19, 20, 42], target: [6, 1.5, -14] },
    },
    visiblePins: ['openYard', 'blockA', 'blockB', 'blockC', 'blockD'],
  },
  warehouse: {
    key: 'warehouse',
    title: 'Warehouse & CFS Officer',
    shortLabel: 'Warehouse Officer',
    badge: 'WAREHOUSE & CFS OFFICER',
    zoneTitle: 'Warehouse & CFS',
    voiceAgentHeader: 'PRATYAKSH VOICE AGENT - WAREHOUSE & CFS OPS',
    camera: {
      label: 'Warehouses WH-01 to WH-05',
      pose: { position: [22, 26, 62], target: [52, 2.0, -4] },
    },
    visiblePins: ['wh01', 'wh02', 'wh03', 'wh04', 'wh05'],
  },
};

export function getRoleViewConfig(role: RoleKey): RoleViewConfig {
  return ROLE_VIEW_CONFIGS[role];
}
