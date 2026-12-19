import { SHIPFINDER_CONFIG, USE_LIVE_SHIPFINDER_API } from '../config/shipfinder';
import seedSnapshotJson from '../data/shipfinderSeed.json';
import { projectLonLat } from '../utils/gisProjection';
import type {
  CameraPose,
  CargoCategory,
  CraneEntity,
  DockStation,
  ShipSizeClass,
  VesselEntity,
} from '../store/usePortStore';

// ---------------------------------------------------------------------------
// ShipFinder (Elane Global) API TypeScript Interfaces
// ---------------------------------------------------------------------------

export interface VesselPositionSingle {
  mmsi: string | number;
  imo?: string | number | null;
  vesselName?: string;
  shipName?: string;
  ship_name?: string;
  name?: string;
  callSign?: string;
  callsign?: string;
  call_sign?: string;
  flag?: string;
  flagCode?: string;
  country?: string;
  countryCode?: string;
  dwt?: number | string;
  grossTonnage?: number | string;
  gt?: number | string;
  builtYear?: number | string;
  built?: number | string;
  draft?: number | string;
  draught?: number | string;
  vesselType?: string | number;
  shipType?: string | number;
  ship_type?: string | number;
  length?: number | string;
  breadth?: number | string;
  width?: number | string;
  lat: number | string;
  lon?: number | string;
  lng?: number | string;
  speed?: number | string;
  sog?: number | string;
  course?: number | string;
  cog?: number | string;
  heading?: number | string;
  destination?: string;
  eta?: string;
  navStatus?: string | number;
  nav_status?: string | number;
  utc?: string | number;
  updateTime?: string;
}

export interface VesselFlagInfo {
  mmsi: string | number;
  imo?: string | number | null;
  vesselName?: string;
  ship_name?: string;
  flag?: string;
  flagCode?: string;
  country?: string;
  countryCode?: string;
  callSign?: string;
  call_sign?: string;
  dwt?: number | string;
  grossTonnage?: number | string;
  builtYear?: number | string;
}

export interface VesselFlagInfoResponse {
  status?: number;
  code?: number;
  msg?: string;
  message?: string;
  data?: VesselFlagInfo[];
}

export interface ShipFinderPortInfo {
  portCode: string;
  unlocode: string;
  portName: string;
  country: string;
  countryCode: string;
  lat: number;
  lon: number;
  timezone?: string;
}

export interface ShipFinderPortInfoRecord {
  portCode?: string;
  port_code?: string;
  unlocode?: string;
  locode?: string;
  portName?: string;
  port_name?: string;
  name?: string;
  country?: string;
  countryName?: string;
  country_name?: string;
  countryCode?: string;
  country_code?: string;
  lat?: number | string;
  lon?: number | string;
  lng?: number | string;
  timezone?: string;
}

export interface ShipFinderPortInfoResponse {
  status?: number;
  code?: number;
  msg?: string;
  message?: string;
  data?: ShipFinderPortInfoRecord[];
}

export interface VesselPositionMulti {
  status?: number;
  code?: number;
  msg?: string;
  message?: string;
  data?: VesselPositionSingle[];
  vessels?: VesselPositionSingle[];
}

export interface PortCallRecord {
  mmsi: string | number;
  imo?: string | number | null;
  vesselName?: string;
  ship_name?: string;
  vesselType?: string | number;
  portCode?: string;
  port_code?: string;
  terminalName?: string;
  berthName?: string;
  ata?: string | number;
  atb?: string | number;
  atd?: string | number;
  eta?: string | number;
  previousPort?: string;
  nextPort?: string;
  length?: number | string;
  breadth?: number | string;
}

export interface PortCallRecordsByPort {
  status?: number;
  code?: number;
  msg?: string;
  message?: string;
  data?: PortCallRecord[];
}

export interface CurrentlyBerthedVesselRecord {
  mmsi: string | number;
  imo?: string | number | null;
  vesselName?: string;
  ship_name?: string;
  vesselType?: string | number;
  length?: number | string;
  breadth?: number | string;
  lat?: number | string;
  lon?: number | string;
  arrivalTime?: string | number;
  berthTime?: string | number;
  dwellHours?: number;
  berthName?: string;
  terminal?: string;
}

export interface CurrentlyBerthedVessels {
  status?: number;
  code?: number;
  msg?: string;
  message?: string;
  total?: number;
  data?: CurrentlyBerthedVesselRecord[];
}

export interface InboundArrivalRecord {
  mmsi: string | number;
  imo?: string | number | null;
  vesselName?: string;
  ship_name?: string;
  vesselType?: string | number;
  length?: number | string;
  breadth?: number | string;
  lat?: number | string;
  lon?: number | string;
  speed?: number | string;
  course?: number | string;
  eta?: string | number;
  originPort?: string;
  destination?: string;
}

export interface InboundArrivals {
  status?: number;
  code?: number;
  msg?: string;
  message?: string;
  data?: InboundArrivalRecord[];
}

export interface VesselSearchItem {
  mmsi: string;
  imo?: string;
  name: string;
  callSign?: string;
  vesselType: string;
  flagCode?: string;
  flag?: string;
  lat: number;
  lon: number;
  sogKnots: number;
  cogDeg: number;
  navStatus: string;
  lastAisTime: string;
  source?: 'cached' | 'live';
}

export interface VesselSearchResponse {
  status?: number;
  code?: number;
  msg?: string;
  message?: string;
  data?: VesselPositionSingle[];
  vessels?: VesselPositionSingle[];
}

export interface NearbyVesselItem {
  mmsi: string;
  imo?: string;
  name: string;
  callSign?: string;
  vesselType: string;
  flagCode: string;
  flag?: string;
  lat: number;
  lon: number;
  loaM?: number;
  beamM?: number;
  draftM?: number;
  sogKnots: number;
  cogDeg: number;
  navStatus: string;
  destination?: string;
  destCode?: string;
  distanceNm: number;
  lastAisTime: string;
}

export interface VesselsNearbyRecord {
  mmsi: string | number;
  imo?: string | number | null;
  ship_name?: string;
  vesselName?: string;
  name?: string;
  lat: number | string;
  lng?: number | string;
  lon?: number | string;
  call_sign?: string;
  callSign?: string;
  ship_type?: string | number;
  vesselType?: string | number;
  length?: number | string;
  width?: number | string;
  breadth?: number | string;
  draught?: number | string;
  draft?: number | string;
  sog?: number | string;
  speed?: number | string;
  cog?: number | string;
  course?: number | string;
  heading?: number | string;
  navistat?: string | number;
  navStatus?: string | number;
  nav_status?: string | number;
  dest?: string;
  destination?: string;
  destcode?: string;
  last_time?: number | string;
  updateTime?: string;
  utc?: number | string;
  flag?: string;
  flagCode?: string;
  distance?: number | string;
  distanceNm?: number | string;
}

export interface VesselsNearbyResponse {
  status?: number;
  code?: number;
  msg?: string;
  message?: string;
  data?: VesselsNearbyRecord[];
  vessels?: VesselsNearbyRecord[];
}

export interface NearbyMeta {
  anchorMmsi?: string;
  anchorName?: string;
  centerLat: number;
  centerLon: number;
  radiusNm: number;
  lastSyncedAt: string | null;
  source: 'cached' | 'live';
}

export type ShipFinderDataSource = 'seed' | 'cache' | 'live';

export interface ShipFinderVesselSeedRecord {
  mmsi: string;
  imo?: string;
  vesselName: string;
  vesselType: string;
  flag?: string;
  flagCode?: string;
  callSign?: string;
  dwt?: number;
  grossTonnage?: number;
  builtYear?: number;
  draftM?: number;
  length: number;
  breadth: number;
  lat: number;
  lon: number;
  speed: number;
  course: number;
  destination: string;
  eta: string;
  navStatus?: string;
  berthTimestamp?: string;
  preferredDockId?: string;
  shippingLine?: string;
  cargoCategory?: CargoCategory;
  unloadedPct?: number;
  teu?: number;
  priority?: 'High' | 'Standard';
}

export interface ShipFinderSnapshot {
  schemaVersion: number;
  source: ShipFinderDataSource;
  endpoint: string;
  portCode: string;
  portName: string;
  portInfo?: ShipFinderPortInfo;
  fetchedAt: string;
  callsUsed: number;
  note?: string;
  vessels: ShipFinderVesselSeedRecord[];
  nearbyMeta?: NearbyMeta;
  nearbyVessels?: NearbyVesselItem[];
  vesselSearchCache?: Record<string, VesselSearchItem[]>;
}

export interface ShipFinderSyncResult {
  snapshot: ShipFinderSnapshot;
  mode: ShipFinderDataSource;
  endpoint: string;
  callsUsedSession: number;
  callsUsedTotal: number;
  statusMessage: string;
  error: string | null;
}

export interface VesselSearchSyncResult {
  results: VesselSearchItem[];
  fromCache: boolean;
  callsUsedSession: number;
  callsUsedTotal: number;
  statusMessage: string;
  error: string | null;
}

export interface VesselsNearbySyncResult {
  nearbyVessels: NearbyVesselItem[];
  nearbyMeta: NearbyMeta;
  callsUsedSession: number;
  callsUsedTotal: number;
  statusMessage: string;
  error: string | null;
}

interface StoredMeta {
  callsUsedTotal: number;
  lastSyncedAt: string | null;
}

// ---------------------------------------------------------------------------
// Constants & Safe Clamping Helpers
// ---------------------------------------------------------------------------

const CARGO_CATEGORIES: CargoCategory[] = [
  'General Dry',
  'Reefer / Cold-Chain',
  'High-Value Electronics',
  'Export / Import CFS',
  'Hazardous / Chemical',
  'General Customs LCL',
  'Inland Rail Express',
];

const DEFAULT_CHANNEL_SLOTS: { x: number; z: number; rotY: number }[] = [
  { x: -74, z: 12, rotY: -0.32 },
  { x: -88, z: 62, rotY: -0.78 },
  { x: -82, z: -32, rotY: -0.25 },
  { x: -94, z: 36, rotY: -0.52 },
];

const DEFAULT_PORT_INFO: ShipFinderPortInfo = {
  portCode: 'INNSA',
  unlocode: 'INNSA',
  portName: 'Jawaharlal Nehru Port Trust (Nhava Sheva)',
  country: 'India',
  countryCode: 'IN',
  lat: 18.9495,
  lon: 72.9485,
  timezone: 'Asia/Kolkata (UTC+05:30)',
};

/**
 * Isolated query parameter builder for ShipFinder `1.3 Vessels Nearby` (/AIS/VesselsNearby).
 * OpenAPI 1.3 spec accepts `key` and `mmsi` (9-digit numeric MMSI of the target vessel)
 * and searches a fixed 10 NM radius around that vessel (no radius/lat/lon query params).
 */
export const NEARBY_QUERY_PARAMS = {
  endpoint: 'AIS/VesselsNearby',
  apiRadiusNm: 10,
  defaultTargetMmsi: '419001421',
  buildParams(key: string, targetMmsi: string): URLSearchParams {
    const cleanMmsi = /^\d{9}$/.test(targetMmsi.trim())
      ? targetMmsi.trim()
      : NEARBY_QUERY_PARAMS.defaultTargetMmsi;
    return new URLSearchParams({
      key,
      mmsi: cleanMmsi,
    });
  },
} as const;

export function haversineDistanceNm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((3440.065 * c).toFixed(2));
}

const MID_TO_FLAG: Record<string, { flag: string; flagCode: string }> = {
  '209': { flag: 'Cyprus', flagCode: 'CY' },
  '210': { flag: 'Cyprus', flagCode: 'CY' },
  '211': { flag: 'Germany', flagCode: 'DE' },
  '212': { flag: 'Cyprus', flagCode: 'CY' },
  '218': { flag: 'Germany', flagCode: 'DE' },
  '219': { flag: 'Denmark', flagCode: 'DK' },
  '220': { flag: 'Denmark', flagCode: 'DK' },
  '229': { flag: 'Malta', flagCode: 'MT' },
  '232': { flag: 'United Kingdom', flagCode: 'GB' },
  '235': { flag: 'United Kingdom', flagCode: 'GB' },
  '248': { flag: 'Malta', flagCode: 'MT' },
  '249': { flag: 'Malta', flagCode: 'MT' },
  '256': { flag: 'Malta', flagCode: 'MT' },
  '351': { flag: 'Panama', flagCode: 'PA' },
  '352': { flag: 'Panama', flagCode: 'PA' },
  '353': { flag: 'Panama', flagCode: 'PA' },
  '354': { flag: 'Panama', flagCode: 'PA' },
  '355': { flag: 'Panama', flagCode: 'PA' },
  '356': { flag: 'Panama', flagCode: 'PA' },
  '357': { flag: 'Panama', flagCode: 'PA' },
  '370': { flag: 'Panama', flagCode: 'PA' },
  '371': { flag: 'Panama', flagCode: 'PA' },
  '372': { flag: 'Panama', flagCode: 'PA' },
  '373': { flag: 'Panama', flagCode: 'PA' },
  '412': { flag: 'China', flagCode: 'CN' },
  '413': { flag: 'China', flagCode: 'CN' },
  '414': { flag: 'China', flagCode: 'CN' },
  '419': { flag: 'India', flagCode: 'IN' },
  '431': { flag: 'Japan', flagCode: 'JP' },
  '440': { flag: 'South Korea', flagCode: 'KR' },
  '477': { flag: 'Hong Kong', flagCode: 'HK' },
  '538': { flag: 'Marshall Islands', flagCode: 'MH' },
  '563': { flag: 'Singapore', flagCode: 'SG' },
  '564': { flag: 'Singapore', flagCode: 'SG' },
  '565': { flag: 'Singapore', flagCode: 'SG' },
  '566': { flag: 'Singapore', flagCode: 'SG' },
  '636': { flag: 'Liberia', flagCode: 'LR' },
  '637': { flag: 'Liberia', flagCode: 'LR' },
};

function inferFlagFromMmsi(
  mmsi: string,
  explicitFlag?: string,
  explicitCode?: string
): { flag: string; flagCode: string } {
  const cleanFlag = (explicitFlag ?? '').trim();
  const cleanCode = (explicitCode ?? '').trim().toUpperCase();
  if (cleanFlag && cleanCode) {
    return { flag: cleanFlag, flagCode: cleanCode };
  }
  const mid = mmsi.slice(0, 3);
  const fromMid = MID_TO_FLAG[mid];
  if (cleanFlag) {
    return { flag: cleanFlag, flagCode: cleanCode || fromMid?.flagCode || '' };
  }
  if (fromMid) return fromMid;
  return { flag: 'International Registry', flagCode: cleanCode || 'UN' };
}

function resolvePortInfo(snapshot?: Partial<ShipFinderSnapshot>): ShipFinderPortInfo {
  const seedPort = (seedSnapshotJson as ShipFinderSnapshot).portInfo ?? DEFAULT_PORT_INFO;
  const info = snapshot?.portInfo;
  if (!info) return seedPort;
  return {
    portCode: cleanString(info.portCode, seedPort.portCode),
    unlocode: cleanString(info.unlocode, seedPort.unlocode),
    portName: cleanString(info.portName, seedPort.portName),
    country: cleanString(info.country, seedPort.country),
    countryCode: cleanString(info.countryCode, seedPort.countryCode),
    lat: toFiniteNumber(info.lat, seedPort.lat),
    lon: toFiniteNumber(info.lon, seedPort.lon),
    timezone: cleanString(info.timezone, seedPort.timezone ?? ''),
  };
}

let sessionCallsCount = 0;
let syncInFlight = false;

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function toFiniteNumber(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function cleanString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') {
    const t = value.trim();
    return t.length > 0 ? t : fallback;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return fallback;
}

function localXZ(x: number, z: number, rotY: number, lx: number, lz: number): [number, number] {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return [x + lx * c + lz * s, z - lx * s + lz * c];
}

function computeDockBerthedPose(dock: DockStation): { x: number; z: number; rotY: number } {
  const distSeaward =
    dock.id === 'DOCK-06' ? -4.4 : dock.sizeClass === 'BIG' ? -6.65 : -5.95;
  const [sx, sz] = localXZ(dock.x, dock.z, dock.rotY, distSeaward, 0);
  return { x: sx, z: sz, rotY: dock.rotY };
}

function inferShippingLine(vesselName: string, explicit?: string): string {
  if (explicit && explicit.trim()) return explicit.trim().toUpperCase();
  const upper = vesselName.toUpperCase();
  if (upper.includes('MSC')) return 'MSC';
  if (upper.includes('MAERSK')) return 'MAERSK';
  if (upper.includes('CMA')) return 'CMA CGM';
  if (upper.includes('ONE ')) return 'ONE';
  if (upper.includes('HAPAG')) return 'HAPAG';
  return 'JNPT';
}

function inferCargoCategory(vesselType: string, destination: string, seedIndex: number, explicit?: CargoCategory): CargoCategory {
  if (explicit && CARGO_CATEGORIES.includes(explicit)) return explicit;
  const text = `${vesselType} ${destination}`.toUpperCase();
  if (text.includes('REEFER') || text.includes('COLD')) return 'Reefer / Cold-Chain';
  if (text.includes('HAZ') || text.includes('CHEM') || text.includes('TANK')) return 'Hazardous / Chemical';
  if (text.includes('ELEC') || text.includes('TECH') || text.includes('GTI')) return 'High-Value Electronics';
  if (text.includes('RAIL') || text.includes('ICD')) return 'Inland Rail Express';
  if (text.includes('CFS') || text.includes('EXPORT')) return 'Export / Import CFS';
  if (text.includes('LCL') || text.includes('FEEDER')) return 'General Customs LCL';
  return CARGO_CATEGORIES[seedIndex % CARGO_CATEGORIES.length];
}

function inferVesselTypeLabel(rawType: unknown): string {
  if (typeof rawType === 'string' && rawType.trim()) return rawType.trim();
  const code = toFiniteNumber(rawType, 70);
  if (code >= 80 && code <= 89) return 'Chemical / Product Tanker';
  if (code >= 70 && code <= 79) return 'Container Ship';
  return 'Container Vessel';
}

function formatEtaLabel(rawEta: unknown, isBerthed: boolean): string {
  if (isBerthed) return 'Berthed';
  const s = cleanString(rawEta);
  if (!s) return 'Arriving';
  if (/^\d{10,13}$/.test(s)) {
    const ms = s.length === 10 ? Number(s) * 1000 : Number(s);
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(11, 16) + ' UTC';
    }
  }
  return s.length > 24 ? s.slice(0, 24) : s;
}

function formatTimestamp(raw: unknown): string | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const ms = raw < 1e12 ? raw * 1000 : raw;
    return new Date(ms).toISOString();
  }
  const s = cleanString(raw);
  return s || undefined;
}

function projectToSafeChannelPose(
  lat: number,
  lon: number,
  courseDeg: number,
  slotIdx: number
): { x: number; z: number; rotY: number } {
  const fallback = DEFAULT_CHANNEL_SLOTS[slotIdx % DEFAULT_CHANNEL_SLOTS.length];
  const nearJnpt =
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= 18.75 &&
    lat <= 19.15 &&
    lon >= 72.75 &&
    lon <= 73.15;

  if (!nearJnpt) {
    return fallback;
  }

  const [rawX, rawZ] = projectLonLat(lon, lat);
  // Clamp strictly into deep-water Elephanta Channel west of piers (-98..-64) and within port Z (-56..72)
  const x = clamp(rawX, -98, -64);
  const z = clamp(rawZ - slotIdx * 4, -56, 72);
  const rotY = Number.isFinite(courseDeg) ? ((courseDeg - 180) * Math.PI) / 180 : fallback.rotY;
  return {
    x: Number(x.toFixed(2)),
    z: Number(z.toFixed(2)),
    rotY: Number(clamp(rotY, -Math.PI, Math.PI).toFixed(3)),
  };
}

function extractPreferredDockId(destination: string, rawDock?: string): string | undefined {
  const combined = `${rawDock ?? ''} ${destination}`.toUpperCase();
  const match = combined.match(/DOCK-0[1-6]/);
  if (match) return match[0];
  if (combined.includes('NSIGT')) return 'DOCK-01';
  if (combined.includes('NSICT')) return 'DOCK-02';
  if (combined.includes('GTI') || combined.includes('BMCT')) return 'DOCK-03';
  if (combined.includes('SWB-1')) return 'DOCK-04';
  if (combined.includes('SWB-2')) return 'DOCK-05';
  if (combined.includes('BPCL')) return 'DOCK-06';
  return undefined;
}

function toSeedRecord(
  raw: VesselPositionSingle | PortCallRecord | CurrentlyBerthedVesselRecord | InboundArrivalRecord | ShipFinderVesselSeedRecord,
  index: number,
  fallbackBase?: ShipFinderVesselSeedRecord
): ShipFinderVesselSeedRecord {
  const rec = raw as unknown as Record<string, unknown>;
  const mmsi = cleanString(rec.mmsi, fallbackBase?.mmsi ?? `41900${1400 + index}`);
  const imo = cleanString(rec.imo, fallbackBase?.imo ?? '');
  const vesselName = cleanString(
    rec.vesselName ?? rec.shipName ?? rec.ship_name ?? rec.name,
    fallbackBase?.vesselName ?? `MV JNPT VESSEL ${index + 1}`
  ).toUpperCase();
  const vesselType = inferVesselTypeLabel(
    rec.vesselType ?? rec.shipType ?? rec.ship_type ?? fallbackBase?.vesselType
  );
  const length = clamp(
    toFiniteNumber(rec.length, fallbackBase?.length ?? (index < 3 ? 295 : 155)),
    85,
    400
  );
  const breadth = clamp(
    toFiniteNumber(rec.breadth ?? rec.width, fallbackBase?.breadth ?? (length >= 190 ? 44 : 25)),
    14,
    62
  );
  const lat = toFiniteNumber(rec.lat, fallbackBase?.lat ?? 18.9485);
  const lon = toFiniteNumber(rec.lon ?? rec.lng, fallbackBase?.lon ?? 72.941);
  const speed = clamp(toFiniteNumber(rec.speed ?? rec.sog, fallbackBase?.speed ?? 0), 0, 26);
  const course = ((toFiniteNumber(rec.course ?? rec.cog ?? rec.heading, fallbackBase?.course ?? 0) % 360) + 360) % 360;
  const destination = cleanString(
    rec.destination ?? rec.nextPort ?? rec.berthName ?? rec.terminal,
    fallbackBase?.destination ?? 'INNSA · JNPT'
  );
  const navStatus = cleanString(rec.navStatus ?? rec.nav_status, fallbackBase?.navStatus ?? '');
  const berthTimestamp = formatTimestamp(
    rec.berthTimestamp ?? rec.berthTime ?? rec.atb ?? rec.arrivalTime ?? rec.ata ?? rec.utc ?? rec.updateTime
  ) ?? fallbackBase?.berthTimestamp;

  const isMoored =
    navStatus.toLowerCase().includes('moored') ||
    navStatus === '5' ||
    cleanString(rec.eta).toLowerCase() === 'berthed' ||
    (speed <= 0.4 && Boolean(rec.berthTime || rec.berthName || rec.preferredDockId || fallbackBase?.preferredDockId));

  const eta = formatEtaLabel(rec.eta ?? fallbackBase?.eta, isMoored);
  const preferredDockId = extractPreferredDockId(
    destination,
    cleanString(rec.preferredDockId ?? rec.berthName, fallbackBase?.preferredDockId ?? '')
  );

  const flagResolved = inferFlagFromMmsi(
    mmsi,
    cleanString(rec.flag ?? rec.country, fallbackBase?.flag ?? ''),
    cleanString(rec.flagCode ?? rec.countryCode, fallbackBase?.flagCode ?? '')
  );
  const callSign = cleanString(
    rec.callSign ?? rec.callsign ?? rec.call_sign,
    fallbackBase?.callSign ?? ''
  );
  const dwtVal = toFiniteNumber(rec.dwt, fallbackBase?.dwt ?? 0);
  const gtVal = toFiniteNumber(rec.grossTonnage ?? rec.gt, fallbackBase?.grossTonnage ?? 0);
  const builtVal = toFiniteNumber(rec.builtYear ?? rec.built, fallbackBase?.builtYear ?? 0);
  const draftVal = toFiniteNumber(rec.draftM ?? rec.draft ?? rec.draught, fallbackBase?.draftM ?? 0);

  return {
    mmsi,
    imo: imo || undefined,
    vesselName,
    vesselType,
    flag: flagResolved.flag,
    flagCode: flagResolved.flagCode,
    callSign: callSign || undefined,
    dwt: dwtVal > 0 ? Math.round(dwtVal) : undefined,
    grossTonnage: gtVal > 0 ? Math.round(gtVal) : undefined,
    builtYear: builtVal > 1950 ? Math.round(builtVal) : undefined,
    draftM: draftVal > 0 ? Number(clamp(draftVal, 4, 24).toFixed(1)) : undefined,
    length,
    breadth,
    lat,
    lon,
    speed,
    course,
    destination,
    eta,
    navStatus: navStatus || (isMoored ? 'Moored' : 'Under way using engine'),
    berthTimestamp,
    preferredDockId,
    shippingLine: inferShippingLine(vesselName, cleanString(rec.shippingLine, fallbackBase?.shippingLine ?? '')),
    cargoCategory: inferCargoCategory(
      vesselType,
      destination,
      index,
      (rec.cargoCategory as CargoCategory | undefined) ?? fallbackBase?.cargoCategory
    ),
    unloadedPct:
      typeof rec.unloadedPct === 'number'
        ? clamp(rec.unloadedPct, 0, 99)
        : fallbackBase?.unloadedPct,
    teu:
      typeof rec.teu === 'number'
        ? clamp(Math.round(rec.teu), 42, 240)
        : fallbackBase?.teu ?? clamp(Math.round((length * breadth) / 80), 42, 240),
    priority: (rec.priority as 'High' | 'Standard' | undefined) ?? fallbackBase?.priority ?? (length >= 190 ? 'High' : 'Standard'),
  };
}

// ---------------------------------------------------------------------------
// Core Normalizer: ShipFinder Snapshot / Response -> PortStore State
// ---------------------------------------------------------------------------

export function normalizeShipFinderToPortState(
  input:
    | ShipFinderSnapshot
    | VesselPositionMulti
    | PortCallRecordsByPort
    | CurrentlyBerthedVessels
    | InboundArrivals
    | VesselPositionSingle[],
  baseDocks: DockStation[],
  baseCranes: CraneEntity[],
  existingVessels: VesselEntity[] = []
): {
  vessels: VesselEntity[];
  docks: DockStation[];
  cranes: CraneEntity[];
  portInfo: ShipFinderPortInfo;
  snapshot: ShipFinderSnapshot;
} {
  const seedFallback = seedSnapshotJson as ShipFinderSnapshot;

  let snapshot: ShipFinderSnapshot;
  if ('schemaVersion' in input && Array.isArray(input.vessels)) {
    snapshot = {
      ...input,
      portInfo: resolvePortInfo(input),
    };
  } else {
    const rawList: (VesselPositionSingle | PortCallRecord | CurrentlyBerthedVesselRecord | InboundArrivalRecord)[] =
      Array.isArray(input)
        ? input
        : Array.isArray((input as VesselPositionMulti).data)
          ? (input as VesselPositionMulti).data!
          : Array.isArray((input as VesselPositionMulti).vessels)
            ? (input as VesselPositionMulti).vessels!
            : [];

    const normalizedRecords = rawList.map((item, idx) =>
      toSeedRecord(item, idx, seedFallback.vessels[idx])
    );

    const portInfo = resolvePortInfo(seedFallback);
    snapshot = {
      schemaVersion: 2,
      source: 'live',
      endpoint: 'ShipFinder Live API',
      portCode: portInfo.portCode,
      portName: portInfo.portName,
      portInfo,
      fetchedAt: new Date().toISOString(),
      callsUsed: sessionCallsCount,
      vessels: normalizedRecords.length > 0 ? normalizedRecords : seedFallback.vessels,
    };
  }

  const portInfo = resolvePortInfo(snapshot);

  const nextDocks: DockStation[] = baseDocks.map((d) => ({
    ...d,
    assignedVesselId: null,
  }));

  const usedDockIds = new Set<string>();
  const existingById = new Map(existingVessels.map((v) => [v.id, v]));
  const existingByMmsi = new Map(
    existingVessels.filter((v) => v.mmsi).map((v) => [v.mmsi!, v])
  );

  let channelSlotCounter = 0;

  const nextVessels: VesselEntity[] = snapshot.vessels.slice(0, 8).map((rec, index) => {
    const id = index < 6 ? `V-0${index + 1}` : `V-${index + 1}`;
    const prev = existingByMmsi.get(rec.mmsi) ?? existingById.get(id);

    const lengthM = clamp(toFiniteNumber(rec.length, 220), 85, 400);
    const breadthM = clamp(toFiniteNumber(rec.breadth, lengthM >= 190 ? 40 : 25), 14, 62);
    const sizeClass: ShipSizeClass = lengthM >= 190 || breadthM >= 31 ? 'BIG' : 'SMALL';
    const speedKnots = clamp(toFiniteNumber(rec.speed, 0), 0, 26);
    const courseDeg = ((toFiniteNumber(rec.course, 0) % 360) + 360) % 360;

    const wantsBerth =
      rec.eta.toLowerCase() === 'berthed' ||
      (rec.navStatus ?? '').toLowerCase().includes('moored') ||
      (speedKnots <= 0.4 && Boolean(rec.preferredDockId));

    let assignedDock: DockStation | undefined;
    if (wantsBerth) {
      if (rec.preferredDockId) {
        const candidate = nextDocks.find(
          (d) =>
            d.id === rec.preferredDockId &&
            !usedDockIds.has(d.id) &&
            !(sizeClass === 'BIG' && d.sizeClass === 'SMALL')
        );
        if (candidate) assignedDock = candidate;
      }
      if (!assignedDock) {
        assignedDock =
          sizeClass === 'BIG'
            ? nextDocks.find((d) => d.sizeClass === 'BIG' && !usedDockIds.has(d.id))
            : nextDocks.find((d) => d.sizeClass === 'SMALL' && !usedDockIds.has(d.id)) ||
            nextDocks.find((d) => d.sizeClass === 'BIG' && !usedDockIds.has(d.id));
      }
    }

    const cargoCategory = inferCargoCategory(
      rec.vesselType,
      rec.destination,
      index,
      rec.cargoCategory
    );
    const teu = clamp(
      Math.round(rec.teu ?? (lengthM * breadthM) / 80),
      42,
      240
    );
    const shippingLine = inferShippingLine(rec.vesselName, rec.shippingLine);

    if (assignedDock) {
      usedDockIds.add(assignedDock.id);
      assignedDock.assignedVesselId = id;
      const pose = computeDockBerthedPose(assignedDock);
      const [camX, camZ] = localXZ(assignedDock.x, assignedDock.z, assignedDock.rotY, 18, 22);
      const unloadedPct =
        prev && prev.status === 'BERTHED'
          ? prev.unloadedPct
          : typeof rec.unloadedPct === 'number'
            ? clamp(rec.unloadedPct, 0, 99)
            : 28 + ((index * 17) % 55);

      const cameraPose: CameraPose = {
        position: [camX, assignedDock.sizeClass === 'BIG' ? 20 : 16, camZ],
        target: [pose.x, 2, pose.z],
      };

      const resolvedFlag = inferFlagFromMmsi(rec.mmsi, rec.flag, rec.flagCode);

      return {
        id,
        name: rec.vesselName,
        sizeClass,
        cargoCategory,
        dockId: assignedDock.id,
        berthLabel: `${assignedDock.id} · ${assignedDock.terminalCode}`,
        x: pose.x,
        z: pose.z,
        rotY: pose.rotY,
        eta: 'Berthed',
        teu,
        priority: rec.priority ?? (sizeClass === 'BIG' ? 'High' : 'Standard'),
        unloadedPct,
        exportLoadedPct: prev?.exportLoadedPct ?? 0,
        remainingTime: sizeClass === 'BIG' ? '2m 45s left' : '3m 20s left',
        status: 'BERTHED',
        cameraPose,
        mmsi: rec.mmsi,
        imo: rec.imo ?? '',
        vesselType: rec.vesselType,
        flag: resolvedFlag.flag,
        flagCode: resolvedFlag.flagCode,
        callSign: rec.callSign,
        dwt: rec.dwt,
        grossTonnage: rec.grossTonnage,
        builtYear: rec.builtYear,
        draftM: rec.draftM,
        lengthM,
        breadthM,
        lat: rec.lat,
        lon: rec.lon,
        speedKnots,
        courseDeg,
        destination: rec.destination,
        portCallTimestamp: rec.berthTimestamp,
        shippingLine,
        dataSource: snapshot.source,
      };
    }

    const channelPose = projectToSafeChannelPose(
      rec.lat,
      rec.lon,
      courseDeg,
      channelSlotCounter++
    );
    const status: VesselEntity['status'] = speedKnots <= 0.6 ? 'ANCHORED' : 'ARRIVING';
    const resolvedFlag = inferFlagFromMmsi(rec.mmsi, rec.flag, rec.flagCode);

    return {
      id,
      name: rec.vesselName,
      sizeClass,
      cargoCategory,
      dockId: null,
      berthLabel: 'Elephanta Channel',
      x: channelPose.x,
      z: channelPose.z,
      rotY: channelPose.rotY,
      eta: rec.eta || (status === 'ANCHORED' ? 'Anchored' : 'Arriving'),
      teu,
      priority: rec.priority ?? (sizeClass === 'BIG' ? 'High' : 'Standard'),
      unloadedPct: 0,
      exportLoadedPct: prev?.exportLoadedPct ?? 0,
      remainingTime: `Needs ${sizeClass} Dock`,
      status,
      cameraPose: {
        position: [channelPose.x + 32, 24, channelPose.z + 24],
        target: [channelPose.x, 2, channelPose.z],
      },
      mmsi: rec.mmsi,
      imo: rec.imo ?? '',
      vesselType: rec.vesselType,
      flag: resolvedFlag.flag,
      flagCode: resolvedFlag.flagCode,
      callSign: rec.callSign,
      dwt: rec.dwt,
      grossTonnage: rec.grossTonnage,
      builtYear: rec.builtYear,
      draftM: rec.draftM,
      lengthM,
      breadthM,
      lat: rec.lat,
      lon: rec.lon,
      speedKnots,
      courseDeg,
      destination: rec.destination,
      portCallTimestamp: rec.berthTimestamp,
      shippingLine,
      dataSource: snapshot.source,
    };
  });

  const nextCranes: CraneEntity[] = baseCranes.map((crane) => {
    if (crane.status === 'MAINTENANCE') return crane;
    const dock = nextDocks.find((d) => d.id === crane.dockId);
    return {
      ...crane,
      status: dock?.assignedVesselId ? 'ACTIVE' : 'STANDBY',
    };
  });

  return {
    vessels: nextVessels,
    docks: nextDocks,
    cranes: nextCranes,
    portInfo,
    snapshot,
  };
}

// ---------------------------------------------------------------------------
// Cache Helpers & One-Time Manual Fetch (0 Automatic Calls on Startup)
// ---------------------------------------------------------------------------

function readStoredMeta(): StoredMeta {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { callsUsedTotal: 0, lastSyncedAt: null };
    }
    const raw = window.localStorage.getItem(SHIPFINDER_CONFIG.metaStorageKey);
    if (!raw) return { callsUsedTotal: 0, lastSyncedAt: null };
    const parsed = JSON.parse(raw) as Partial<StoredMeta>;
    return {
      callsUsedTotal: typeof parsed.callsUsedTotal === 'number' ? parsed.callsUsedTotal : 0,
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
    };
  } catch {
    return { callsUsedTotal: 0, lastSyncedAt: null };
  }
}

function writeStoredMeta(meta: StoredMeta): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(SHIPFINDER_CONFIG.metaStorageKey, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors
  }
}

function readCachedSnapshotFromStorage(): ShipFinderSnapshot | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(SHIPFINDER_CONFIG.cacheStorageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ShipFinderSnapshot>;
    if (
      parsed &&
      Array.isArray(parsed.vessels) &&
      parsed.vessels.length > 0 &&
      typeof parsed.fetchedAt === 'string'
    ) {
      const portInfo = resolvePortInfo(parsed);
      const seedSnap = seedSnapshotJson as ShipFinderSnapshot;
      return {
        schemaVersion: parsed.schemaVersion ?? 2,
        source: 'cache',
        endpoint: parsed.endpoint ?? 'localStorage Cache',
        portCode: parsed.portCode ?? portInfo.portCode,
        portName: parsed.portName ?? portInfo.portName,
        portInfo,
        fetchedAt: parsed.fetchedAt,
        callsUsed: parsed.callsUsed ?? 0,
        note: parsed.note,
        vessels: parsed.vessels,
        nearbyMeta: parsed.nearbyMeta ?? seedSnap.nearbyMeta,
        nearbyVessels: Array.isArray(parsed.nearbyVessels)
          ? parsed.nearbyVessels
          : seedSnap.nearbyVessels,
        vesselSearchCache: parsed.vesselSearchCache ?? seedSnap.vesselSearchCache,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function saveSnapshotToStorage(snapshot: ShipFinderSnapshot): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(SHIPFINDER_CONFIG.cacheStorageKey, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

async function saveSnapshotToDevSeedFile(snapshot: ShipFinderSnapshot): Promise<void> {
  if (!import.meta.env.DEV) return;
  try {
    await fetch('/__shipfinder/save-seed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(snapshot),
    });
  } catch {
    // Best-effort dev helper only; localStorage already holds the snapshot
  }
}

/**
 * Loads initial port vessel state strictly from localStorage or bundled
 * shipfinderSeed.json. Never makes network calls on startup or refresh.
 */
export function loadInitialShipFinderSnapshot(): {
  snapshot: ShipFinderSnapshot;
  meta: StoredMeta;
} {
  const cached = readCachedSnapshotFromStorage();
  const meta = readStoredMeta();
  if (cached) {
    console.info(
      `[ShipFinder] Loaded Cached ShipFinder Snapshot from localStorage (${cached.vessels.length} vessels, synced ${cached.fetchedAt}). 0 API calls used.`
    );
    return { snapshot: cached, meta };
  }

  const seed = seedSnapshotJson as ShipFinderSnapshot;
  console.info(
    `[ShipFinder] Loaded offline seed snapshot (${seed.vessels.length} vessels for ${seed.portCode}). USE_LIVE_SHIPFINDER_API=${USE_LIVE_SHIPFINDER_API}. 0 API calls used.`
  );
  return { snapshot: seed, meta };
}

/**
 * Performs AT MOST ONE controlled ShipFinder API call when explicitly
 * triggered by the user. Always falls back to localStorage / shipfinderSeed.json
 * if no API key is configured, quota/auth fails, or network/CORS fails.
 */
export async function syncShipFinderOnce(): Promise<ShipFinderSyncResult> {
  const fallbackInfo = loadInitialShipFinderSnapshot();
  const meta = fallbackInfo.meta;

  if (syncInFlight) {
    return {
      snapshot: fallbackInfo.snapshot,
      mode: fallbackInfo.snapshot.source,
      endpoint: fallbackInfo.snapshot.endpoint,
      callsUsedSession: sessionCallsCount,
      callsUsedTotal: meta.callsUsedTotal,
      statusMessage: 'Sync already in progress — waiting for single controlled call.',
      error: null,
    };
  }

  if (!SHIPFINDER_CONFIG.hasApiKey) {
    const reason = 'No VITE_SHIPFINDER_API_KEY set in .env.local — using Cached ShipFinder Snapshot.';
    console.info(`[ShipFinder] ${reason}`);
    return {
      snapshot: fallbackInfo.snapshot,
      mode: fallbackInfo.snapshot.source,
      endpoint: fallbackInfo.snapshot.endpoint,
      callsUsedSession: sessionCallsCount,
      callsUsedTotal: meta.callsUsedTotal,
      statusMessage: reason,
      error: null,
    };
  }

  syncInFlight = true;
  const endpointName = 'AIS/VesselPositionMulti';
  const url = `${SHIPFINDER_CONFIG.baseUrl}/${endpointName}?key=${encodeURIComponent(
    SHIPFINDER_CONFIG.apiKey
  )}&mmsis=${encodeURIComponent(SHIPFINDER_CONFIG.trackedMmsis.join(','))}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 9000);

  try {
    sessionCallsCount += 1;
    const nextTotal = meta.callsUsedTotal + 1;
    const nextMeta: StoredMeta = {
      callsUsedTotal: nextTotal,
      lastSyncedAt: new Date().toISOString(),
    };
    writeStoredMeta(nextMeta);

    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
    });

    if (!response.ok) {
      const errLabel =
        response.status === 401 || response.status === 403
          ? `Auth error (${response.status})`
          : response.status === 429
            ? 'Quota / rate limit reached (429)'
            : `HTTP ${response.status}`;
      throw new Error(errLabel);
    }

    const payload = (await response.json()) as VesselPositionMulti | VesselPositionSingle[];
    if (!Array.isArray(payload)) {
      const apiStatus = payload.status ?? payload.code;
      if (apiStatus !== undefined && apiStatus !== 0 && apiStatus !== 200) {
        throw new Error(payload.msg || payload.message || `ShipFinder error code ${apiStatus}`);
      }
    }

    const seed = seedSnapshotJson as ShipFinderSnapshot;
    const rawArray = Array.isArray(payload)
      ? payload
      : Array.isArray(payload.data)
        ? payload.data
        : Array.isArray(payload.vessels)
          ? payload.vessels
          : [];

    if (rawArray.length === 0) {
      throw new Error('ShipFinder returned 0 vessel records for tracked MMSIs');
    }

    // Merge live positions over seed slot metadata so berth hints & cargo routing remain rich
    const seedByMmsi = new Map(seed.vessels.map((v) => [v.mmsi, v]));
    const normalizedVessels = rawArray.map((item, idx) => {
      const itemMmsi = cleanString((item as VesselPositionSingle).mmsi);
      const baseMatch = seedByMmsi.get(itemMmsi) ?? seed.vessels[idx];
      return toSeedRecord(item, idx, baseMatch);
    });

    const portInfo = resolvePortInfo(fallbackInfo.snapshot);
    const liveSnapshot: ShipFinderSnapshot = {
      ...fallbackInfo.snapshot,
      schemaVersion: 2,
      source: 'live',
      endpoint: endpointName,
      portCode: portInfo.portCode,
      portName: portInfo.portName,
      portInfo,
      fetchedAt: new Date().toISOString(),
      callsUsed: nextTotal,
      note: `Live ShipFinder Sync (${normalizedVessels.length} vessels via ${endpointName})`,
      vessels: normalizedVessels,
    };

    saveSnapshotToStorage(liveSnapshot);
    void saveSnapshotToDevSeedFile(liveSnapshot);

    console.info(
      `[ShipFinder] Live ShipFinder Sync complete (${normalizedVessels.length} vessels, 1 call used; total recorded: ${nextTotal}).`
    );

    return {
      snapshot: liveSnapshot,
      mode: 'live',
      endpoint: endpointName,
      callsUsedSession: sessionCallsCount,
      callsUsedTotal: nextTotal,
      statusMessage: `Live ShipFinder Sync · ${normalizedVessels.length} vessels updated (1 call used)`,
      error: null,
    };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'Request timed out (9s)'
          : err.message
        : 'Unknown network/CORS error';
    const updatedMeta = readStoredMeta();
    console.warn(`[ShipFinder] Sync fell back to cached snapshot: ${message}`);

    return {
      snapshot: fallbackInfo.snapshot,
      mode: fallbackInfo.snapshot.source,
      endpoint: fallbackInfo.snapshot.endpoint,
      callsUsedSession: sessionCallsCount,
      callsUsedTotal: updatedMeta.callsUsedTotal,
      statusMessage: `Fallback to Cached Snapshot (${message})`,
      error: message,
    };
  } finally {
    clearTimeout(timeoutId);
    syncInFlight = false;
  }
}

/**
 * Performs AT MOST ONE controlled ShipFinder Voyage/PortInfo call to refresh
 * cached INNSA port metadata, merging into localStorage + dev seed JSON and
 * immediately falling back to cached snapshot on missing key or any error.
 */
export async function syncPortMetadataOnce(): Promise<ShipFinderSyncResult> {
  const fallbackInfo = loadInitialShipFinderSnapshot();
  const meta = fallbackInfo.meta;

  if (syncInFlight) {
    return {
      snapshot: fallbackInfo.snapshot,
      mode: fallbackInfo.snapshot.source,
      endpoint: fallbackInfo.snapshot.endpoint,
      callsUsedSession: sessionCallsCount,
      callsUsedTotal: meta.callsUsedTotal,
      statusMessage: 'Sync already in progress — waiting for single controlled call.',
      error: null,
    };
  }

  if (!SHIPFINDER_CONFIG.hasApiKey) {
    const reason = 'No VITE_SHIPFINDER_API_KEY set — using cached INNSA Port Info.';
    console.info(`[ShipFinder] ${reason}`);
    return {
      snapshot: fallbackInfo.snapshot,
      mode: fallbackInfo.snapshot.source,
      endpoint: fallbackInfo.snapshot.endpoint,
      callsUsedSession: sessionCallsCount,
      callsUsedTotal: meta.callsUsedTotal,
      statusMessage: reason,
      error: null,
    };
  }

  syncInFlight = true;
  const endpointName = 'Voyage/PortInfo';
  const url = `${SHIPFINDER_CONFIG.baseUrl}/${endpointName}?key=${encodeURIComponent(
    SHIPFINDER_CONFIG.apiKey
  )}&keywords=${encodeURIComponent(SHIPFINDER_CONFIG.portCode)}&max=3`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 9000);

  try {
    sessionCallsCount += 1;
    const nextTotal = meta.callsUsedTotal + 1;
    writeStoredMeta({
      callsUsedTotal: nextTotal,
      lastSyncedAt: new Date().toISOString(),
    });

    const response = await fetch(url, { method: 'GET', signal: controller.signal });
    if (!response.ok) {
      throw new Error(
        response.status === 401 || response.status === 403
          ? `Auth error (${response.status})`
          : response.status === 429
            ? 'Quota / rate limit reached (429)'
            : `HTTP ${response.status}`
      );
    }

    const payload = (await response.json()) as ShipFinderPortInfoResponse | ShipFinderPortInfoRecord[];
    if (!Array.isArray(payload)) {
      const apiStatus = payload.status ?? payload.code;
      if (apiStatus !== undefined && apiStatus !== 0 && apiStatus !== 200) {
        throw new Error(payload.msg || payload.message || `ShipFinder error code ${apiStatus}`);
      }
    }

    const rows = Array.isArray(payload) ? payload : payload.data ?? [];
    if (rows.length === 0) {
      throw new Error(`No PortInfo match returned for ${SHIPFINDER_CONFIG.portCode}`);
    }

    const match =
      rows.find(
        (r) =>
          cleanString(r.unlocode ?? r.locode ?? r.portCode ?? r.port_code).toUpperCase() ===
          SHIPFINDER_CONFIG.portCode
      ) ?? rows[0];

    const basePort = resolvePortInfo(fallbackInfo.snapshot);
    const mergedPortInfo: ShipFinderPortInfo = {
      portCode: cleanString(match.portCode ?? match.port_code, basePort.portCode),
      unlocode: cleanString(match.unlocode ?? match.locode ?? match.portCode ?? match.port_code, basePort.unlocode),
      portName: cleanString(match.portName ?? match.port_name ?? match.name, basePort.portName),
      country: cleanString(match.country ?? match.countryName ?? match.country_name, basePort.country),
      countryCode: cleanString(match.countryCode ?? match.country_code, basePort.countryCode),
      lat: toFiniteNumber(match.lat, basePort.lat),
      lon: toFiniteNumber(match.lon ?? match.lng, basePort.lon),
      timezone: cleanString(match.timezone, basePort.timezone ?? ''),
    };

    const updatedSnapshot: ShipFinderSnapshot = {
      ...fallbackInfo.snapshot,
      schemaVersion: 2,
      source: 'live',
      endpoint: endpointName,
      portCode: mergedPortInfo.portCode,
      portName: mergedPortInfo.portName,
      portInfo: mergedPortInfo,
      fetchedAt: new Date().toISOString(),
      callsUsed: nextTotal,
      note: `Merged ${endpointName} (${mergedPortInfo.unlocode}) into cached snapshot`,
    };

    saveSnapshotToStorage(updatedSnapshot);
    void saveSnapshotToDevSeedFile(updatedSnapshot);

    return {
      snapshot: updatedSnapshot,
      mode: 'live',
      endpoint: endpointName,
      callsUsedSession: sessionCallsCount,
      callsUsedTotal: nextTotal,
      statusMessage: `Synced ${mergedPortInfo.unlocode} Port Info (1 call used)`,
      error: null,
    };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'Request timed out (9s)'
          : err.message
        : 'Unknown network/CORS error';
    const updatedMeta = readStoredMeta();
    console.warn(`[ShipFinder] PortInfo sync fell back to cached snapshot: ${message}`);

    return {
      snapshot: fallbackInfo.snapshot,
      mode: fallbackInfo.snapshot.source,
      endpoint: fallbackInfo.snapshot.endpoint,
      callsUsedSession: sessionCallsCount,
      callsUsedTotal: updatedMeta.callsUsedTotal,
      statusMessage: `Fallback to Cached INNSA Port Info (${message})`,
      error: message,
    };
  } finally {
    clearTimeout(timeoutId);
    syncInFlight = false;
  }
}

// ---------------------------------------------------------------------------
// Vessel Search & Vessels Nearby (Offline-First, Manual 1-Call Guarded)
// ---------------------------------------------------------------------------

function parseAisTimestampMs(ts?: string): number {
  if (!ts) return 0;
  const ms = Date.parse(ts);
  return Number.isFinite(ms) ? ms : 0;
}

function dedupeAndSortSearchItems(items: VesselSearchItem[]): VesselSearchItem[] {
  const byMmsi = new Map<string, VesselSearchItem>();
  for (const item of items) {
    const existing = byMmsi.get(item.mmsi);
    if (!existing || parseAisTimestampMs(item.lastAisTime) >= parseAisTimestampMs(existing.lastAisTime)) {
      byMmsi.set(item.mmsi, item);
    }
  }
  return Array.from(byMmsi.values()).sort(
    (a, b) => parseAisTimestampMs(b.lastAisTime) - parseAisTimestampMs(a.lastAisTime)
  );
}

function normalizeRawToSearchItem(
  raw: VesselPositionSingle,
  source: 'cached' | 'live'
): VesselSearchItem {
  const rec = raw as unknown as Record<string, unknown>;
  const mmsi = cleanString(rec.mmsi, '000000000');
  const imo = cleanString(rec.imo, '');
  const name = cleanString(rec.vesselName ?? rec.shipName ?? rec.ship_name ?? rec.name, `VESSEL ${mmsi}`).toUpperCase();
  const callSign = cleanString(rec.callSign ?? rec.callsign ?? rec.call_sign, '');
  const vesselType = inferVesselTypeLabel(rec.vesselType ?? rec.shipType ?? rec.ship_type);
  const flagResolved = inferFlagFromMmsi(
    mmsi,
    cleanString(rec.flag ?? rec.country, ''),
    cleanString(rec.flagCode ?? rec.countryCode, '')
  );
  const lat = toFiniteNumber(rec.lat, 18.9495);
  const lon = toFiniteNumber(rec.lon ?? rec.lng, 72.9485);
  const sogKnots = clamp(toFiniteNumber(rec.speed ?? rec.sog, 0), 0, 30);
  const cogDeg = ((toFiniteNumber(rec.course ?? rec.cog ?? rec.heading, 0) % 360) + 360) % 360;
  const navStatus = cleanString(rec.navStatus ?? rec.nav_status, sogKnots > 0.5 ? 'Under way' : 'Moored / Anchor');
  const lastAisTime =
    formatTimestamp(rec.updateTime ?? rec.utc ?? rec.lastAisTime) ?? new Date().toISOString();

  return {
    mmsi,
    imo: imo && imo !== '0' ? imo : undefined,
    name,
    callSign: callSign || undefined,
    vesselType,
    flagCode: flagResolved.flagCode,
    flag: flagResolved.flag,
    lat,
    lon,
    sogKnots,
    cogDeg,
    navStatus,
    lastAisTime,
    source,
  };
}

function formatNavStatLabel(rawNav: unknown, sogKnots: number): string {
  const s = cleanString(rawNav);
  if (!s) return sogKnots > 0.5 ? 'Under way using engine' : 'Moored / Anchor';
  const codeMap: Record<string, string> = {
    '0': 'Under way using engine',
    '1': 'At anchor',
    '2': 'Not under command',
    '3': 'Restricted manoeuvrability',
    '4': 'Constrained by draught',
    '5': 'Moored',
    '6': 'Aground',
    '7': 'Engaged in fishing',
    '8': 'Under way sailing',
    '15': 'Not defined',
  };
  return codeMap[s] ?? s;
}

function formatUnixSecondsOrIso(raw: unknown): string {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    const ms = raw < 1e12 ? raw * 1000 : raw;
    return new Date(ms).toISOString();
  }
  const s = cleanString(raw);
  if (s && /^\d{9,13}$/.test(s)) {
    const num = Number(s);
    const ms = s.length <= 10 ? num * 1000 : num;
    return new Date(ms).toISOString();
  }
  return s || new Date().toISOString();
}

function normalizeRawToNearbyItem(
  raw: VesselsNearbyRecord,
  anchorLat: number,
  anchorLon: number
): NearbyVesselItem {
  const rec = raw as unknown as Record<string, unknown>;
  const mmsi = cleanString(rec.mmsi, '000000000');
  const imoRaw = cleanString(rec.imo, '');
  const imo = imoRaw && imoRaw !== '0' ? imoRaw : undefined;
  const name = cleanString(rec.ship_name ?? rec.vesselName ?? rec.name, `VESSEL ${mmsi}`).toUpperCase();
  const callSign = cleanString(rec.call_sign ?? rec.callSign, '') || undefined;
  const vesselType = inferVesselTypeLabel(rec.ship_type ?? rec.vesselType);
  const flagResolved = inferFlagFromMmsi(
    mmsi,
    cleanString(rec.flag, ''),
    cleanString(rec.flagCode, '')
  );

  const lat = toFiniteNumber(rec.lat, anchorLat);
  const lon = toFiniteNumber(rec.lng ?? rec.lon, anchorLon);
  const loaVal = toFiniteNumber(rec.length, 0);
  const beamVal = toFiniteNumber(rec.width ?? rec.breadth, 0);
  const draftVal = toFiniteNumber(rec.draught ?? rec.draft, 0);

  const sogKnots = clamp(toFiniteNumber(rec.sog ?? rec.speed, 0), 0, 35);
  const cogDeg = ((toFiniteNumber(rec.cog ?? rec.course ?? rec.heading, 0) % 360) + 360) % 360;
  const navStatus = formatNavStatLabel(rec.navistat ?? rec.navStatus ?? rec.nav_status, sogKnots);
  const destination = cleanString(rec.dest ?? rec.destination, '') || undefined;
  const destCode = cleanString(rec.destcode, '') || undefined;
  const lastAisTime = formatUnixSecondsOrIso(rec.last_time ?? rec.updateTime ?? rec.utc);

  const rawDist = toFiniteNumber(rec.distanceNm ?? rec.distance, -1);
  const distanceNm =
    rawDist >= 0 ? Number(rawDist.toFixed(2)) : haversineDistanceNm(anchorLat, anchorLon, lat, lon);

  return {
    mmsi,
    imo,
    name,
    callSign,
    vesselType,
    flagCode: flagResolved.flagCode || 'UN',
    flag: flagResolved.flag,
    lat,
    lon,
    loaM: loaVal > 0 ? Math.round(loaVal) : undefined,
    beamM: beamVal > 0 ? Math.round(beamVal) : undefined,
    draftM: draftVal > 0 ? Number(draftVal.toFixed(1)) : undefined,
    sogKnots,
    cogDeg,
    navStatus,
    destination,
    destCode,
    distanceNm,
    lastAisTime,
  };
}

export function resolveInitialNearbyAndCache(): {
  nearbyVessels: NearbyVesselItem[];
  nearbyMeta: NearbyMeta;
  vesselSearchCache: Record<string, VesselSearchItem[]>;
} {
  const { snapshot } = loadInitialShipFinderSnapshot();
  const seedSnap = seedSnapshotJson as ShipFinderSnapshot;
  const portInfo = resolvePortInfo(snapshot);

  const nearbyVesselsRaw = snapshot.nearbyVessels ?? seedSnap.nearbyVessels ?? [];
  const nearbyVessels = nearbyVesselsRaw.map((v) => {
    const flagResolved = inferFlagFromMmsi(v.mmsi, v.flag, v.flagCode);
    return {
      ...v,
      flagCode: v.flagCode || flagResolved.flagCode,
      flag: v.flag || flagResolved.flag,
      distanceNm:
        typeof v.distanceNm === 'number'
          ? v.distanceNm
          : haversineDistanceNm(portInfo.lat, portInfo.lon, v.lat, v.lon),
    };
  });

  const nearbyMeta: NearbyMeta = snapshot.nearbyMeta ??
    seedSnap.nearbyMeta ?? {
    centerLat: portInfo.lat,
    centerLon: portInfo.lon,
    radiusNm: 15,
    lastSyncedAt: snapshot.fetchedAt ?? null,
    source: 'cached',
  };

  const vesselSearchCache = snapshot.vesselSearchCache ?? seedSnap.vesselSearchCache ?? {};
  return { nearbyVessels, nearbyMeta, vesselSearchCache };
}

/**
 * Pure offline search across active vessels, nearby vessels, and cached search
 * snapshots. Spends 0 API calls.
 */
export function filterVesselsOffline(
  query: string,
  activeVessels: VesselEntity[],
  nearbyVessels: NearbyVesselItem[],
  searchCache: Record<string, VesselSearchItem[]>
): VesselSearchItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const candidates: VesselSearchItem[] = [];

  for (const v of activeVessels) {
    const flagResolved = inferFlagFromMmsi(v.mmsi ?? '', v.flag, v.flagCode);
    candidates.push({
      mmsi: v.mmsi ?? v.id,
      imo: v.imo && v.imo !== '0' ? v.imo : undefined,
      name: v.name,
      callSign: v.callSign,
      vesselType: v.vesselType ?? 'Container Vessel',
      flagCode: flagResolved.flagCode,
      flag: flagResolved.flag,
      lat: v.lat ?? DEFAULT_PORT_INFO.lat,
      lon: v.lon ?? DEFAULT_PORT_INFO.lon,
      sogKnots: v.speedKnots ?? 0,
      cogDeg: v.courseDeg ?? 0,
      navStatus: v.status === 'BERTHED' ? 'Moored' : v.eta,
      lastAisTime: v.portCallTimestamp ?? new Date().toISOString(),
      source: 'cached',
    });
  }

  for (const n of nearbyVessels) {
    const flagResolved = inferFlagFromMmsi(n.mmsi, n.flag, n.flagCode);
    candidates.push({
      mmsi: n.mmsi,
      imo: n.imo,
      name: n.name,
      callSign: n.callSign,
      vesselType: n.vesselType,
      flagCode: flagResolved.flagCode,
      flag: flagResolved.flag,
      lat: n.lat,
      lon: n.lon,
      sogKnots: n.sogKnots,
      cogDeg: n.cogDeg,
      navStatus: n.navStatus,
      lastAisTime: n.lastAisTime,
      source: 'cached',
    });
  }

  for (const [cacheKey, cachedList] of Object.entries(searchCache)) {
    if (cacheKey.includes(q) || q.includes(cacheKey)) {
      for (const item of cachedList) {
        candidates.push({ ...item, source: item.source ?? 'cached' });
      }
    } else {
      for (const item of cachedList) {
        candidates.push({ ...item, source: item.source ?? 'cached' });
      }
    }
  }

  const matched = candidates.filter((item) => {
    const haystack = [
      item.name,
      item.mmsi,
      item.imo ?? '',
      item.callSign ?? '',
      item.flag ?? '',
      item.flagCode ?? '',
      item.vesselType,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });

  return dedupeAndSortSearchItems(matched);
}

/**
 * Manual 1-call ShipFinder AIS/VesselSearch helper.
 * Checks vesselSearchCache first (0 calls on cache hit), otherwise executes
 * AT MOST ONE fetch when explicitly invoked, dedupes by MMSI sorted by latest
 * AIS report time, persists to localStorage + dev seed, and falls back cleanly.
 */
export async function searchVesselsOnce(
  keywords: string,
  max = 5
): Promise<VesselSearchSyncResult> {
  const normKey = keywords.trim().toLowerCase();
  const fallbackInfo = loadInitialShipFinderSnapshot();
  const meta = fallbackInfo.meta;
  const seedSnap = seedSnapshotJson as ShipFinderSnapshot;
  const searchCache = fallbackInfo.snapshot.vesselSearchCache ?? seedSnap.vesselSearchCache ?? {};
  const nearbyList = fallbackInfo.snapshot.nearbyVessels ?? seedSnap.nearbyVessels ?? [];

  if (!normKey) {
    return {
      results: [],
      fromCache: true,
      callsUsedSession: sessionCallsCount,
      callsUsedTotal: meta.callsUsedTotal,
      statusMessage: 'Enter a vessel name, MMSI, or IMO to search.',
      error: null,
    };
  }

  const cachedHit = searchCache[normKey];
  if (Array.isArray(cachedHit) && cachedHit.length > 0) {
    const sorted = dedupeAndSortSearchItems(cachedHit.map((item) => ({ ...item, source: 'cached' })));
    console.info(`[ShipFinder] Cache hit for "${normKey}" (${sorted.length} results, 0 API calls used).`);
    return {
      results: sorted.slice(0, max),
      fromCache: true,
      callsUsedSession: sessionCallsCount,
      callsUsedTotal: meta.callsUsedTotal,
      statusMessage: `Loaded "${keywords.trim()}" from cache (0 API calls used)`,
      error: null,
    };
  }

  const buildLocalFallback = (reason: string, errorMsg: string | null): VesselSearchSyncResult => {
    const localSeedVessels: VesselEntity[] = (fallbackInfo.snapshot.vessels ?? []).map((rec, i) => ({
      id: `SEED-${i}`,
      name: rec.vesselName,
      sizeClass: rec.length >= 190 ? 'BIG' : 'SMALL',
      cargoCategory: rec.cargoCategory ?? 'General Dry',
      dockId: rec.preferredDockId ?? null,
      berthLabel: rec.destination,
      x: 0,
      z: 0,
      rotY: 0,
      eta: rec.eta,
      teu: rec.teu ?? 60,
      priority: rec.priority ?? 'Standard',
      unloadedPct: rec.unloadedPct ?? 0,
      exportLoadedPct: 0,
      remainingTime: '',
      status: rec.eta === 'Berthed' ? 'BERTHED' : 'ARRIVING',
      cameraPose: { position: [0, 20, 20], target: [0, 0, 0] },
      mmsi: rec.mmsi,
      imo: rec.imo ?? '',
      vesselType: rec.vesselType,
      flag: rec.flag ?? '',
      flagCode: rec.flagCode,
      callSign: rec.callSign,
      lat: rec.lat,
      lon: rec.lon,
      speedKnots: rec.speed,
      courseDeg: rec.course,
      portCallTimestamp: rec.berthTimestamp,
    }));

    const localResults = filterVesselsOffline(normKey, localSeedVessels, nearbyList, searchCache).slice(0, max);
    return {
      results: localResults,
      fromCache: true,
      callsUsedSession: sessionCallsCount,
      callsUsedTotal: readStoredMeta().callsUsedTotal,
      statusMessage: reason,
      error: errorMsg,
    };
  };

  if (syncInFlight) {
    return buildLocalFallback('Sync in progress — showing cached matches (0 calls used).', null);
  }

  if (!SHIPFINDER_CONFIG.hasApiKey) {
    return buildLocalFallback(
      'No VITE_SHIPFINDER_API_KEY set — showing cached search matches (0 API calls used).',
      null
    );
  }

  syncInFlight = true;
  const endpointName = 'AIS/VesselSearch';
  const url = `${SHIPFINDER_CONFIG.baseUrl}/${endpointName}?key=${encodeURIComponent(
    SHIPFINDER_CONFIG.apiKey
  )}&keywords=${encodeURIComponent(keywords.trim())}&max=${max}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 9000);

  try {
    sessionCallsCount += 1;
    const nextTotal = meta.callsUsedTotal + 1;
    writeStoredMeta({
      callsUsedTotal: nextTotal,
      lastSyncedAt: new Date().toISOString(),
    });

    const response = await fetch(url, { method: 'GET', signal: controller.signal });
    if (!response.ok) {
      throw new Error(
        response.status === 401 || response.status === 403
          ? `Auth error (${response.status})`
          : response.status === 429
            ? 'Quota / rate limit reached (429)'
            : `HTTP ${response.status}`
      );
    }

    const payload = (await response.json()) as VesselSearchResponse | VesselPositionSingle[];
    if (!Array.isArray(payload)) {
      const apiStatus = payload.status ?? payload.code;
      if (apiStatus !== undefined && apiStatus !== 0 && apiStatus !== 200) {
        throw new Error(payload.msg || payload.message || `ShipFinder error code ${apiStatus}`);
      }
    }

    const rawRows = Array.isArray(payload)
      ? payload
      : Array.isArray(payload.data)
        ? payload.data
        : Array.isArray(payload.vessels)
          ? payload.vessels
          : [];

    const normalized = dedupeAndSortSearchItems(
      rawRows.map((row) => normalizeRawToSearchItem(row, 'live'))
    ).slice(0, max);

    const nextCache = {
      ...searchCache,
      [normKey]: normalized.map((r) => ({ ...r, source: 'cached' as const })),
    };

    const updatedSnapshot: ShipFinderSnapshot = {
      ...fallbackInfo.snapshot,
      schemaVersion: 2,
      fetchedAt: new Date().toISOString(),
      callsUsed: nextTotal,
      vesselSearchCache: nextCache,
    };

    saveSnapshotToStorage(updatedSnapshot);
    void saveSnapshotToDevSeedFile(updatedSnapshot);

    return {
      results: normalized,
      fromCache: false,
      callsUsedSession: sessionCallsCount,
      callsUsedTotal: nextTotal,
      statusMessage: `Live VesselSearch: ${normalized.length} result${normalized.length === 1 ? '' : 's'} (1 call used)`,
      error: null,
    };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'Request timed out (9s)'
          : err.message
        : 'Unknown network/CORS error';
    console.warn(`[ShipFinder] VesselSearch fell back to cached data: ${message}`);
    return buildLocalFallback(`Fallback to cached search (${message})`, message);
  } finally {
    clearTimeout(timeoutId);
    syncInFlight = false;
  }
}

export interface SyncVesselsNearbyOptions {
  targetMmsi?: string;
  anchorLat?: number;
  anchorLon?: number;
  radiusNm?: number;
}

/**
 * Manual 1-call ShipFinder 1.3 AIS/VesselsNearby helper.
 * Sends `?key=...&mmsi=<9-digit MMSI>` (fixed 10 NM API radius around targetMmsi),
 * treats `res.status === 0` with `Array.isArray(res.data)` as success, maps OpenAPI
 * 1.3 fields (`ship_name`, `lng`, `call_sign`, `ship_type`, `length`, `width`,
 * `draught`, `sog`, `cog`, `navistat`, `dest`, `destcode`, `last_time`), computes
 * Haversine `distanceNm` from the anchor vessel's coords (or INNSA fallback),
 * preserves `vessels` & `portInfo`, and falls back immediately to shipfinderSeed.json.
 */
export async function syncVesselsNearbyOnce(
  options: SyncVesselsNearbyOptions = {}
): Promise<VesselsNearbySyncResult> {
  const fallbackInfo = loadInitialShipFinderSnapshot();
  const meta = fallbackInfo.meta;
  const seedSnap = seedSnapshotJson as ShipFinderSnapshot;
  const portInfo = resolvePortInfo(fallbackInfo.snapshot);

  const radiusNm = options.radiusNm ?? 15;
  const seedVessels = fallbackInfo.snapshot.vessels ?? seedSnap.vessels ?? [];
  const firstValidMmsi =
    seedVessels.find((v) => /^\d{9}$/.test(v.mmsi))?.mmsi ?? NEARBY_QUERY_PARAMS.defaultTargetMmsi;
  const targetMmsi =
    options.targetMmsi && /^\d{9}$/.test(options.targetMmsi.trim())
      ? options.targetMmsi.trim()
      : firstValidMmsi;

  const anchorSeedMatch = seedVessels.find((v) => v.mmsi === targetMmsi);
  const anchorLat =
    typeof options.anchorLat === 'number' && Number.isFinite(options.anchorLat)
      ? options.anchorLat
      : anchorSeedMatch && Number.isFinite(anchorSeedMatch.lat)
        ? anchorSeedMatch.lat
        : portInfo.lat;
  const anchorLon =
    typeof options.anchorLon === 'number' && Number.isFinite(options.anchorLon)
      ? options.anchorLon
      : anchorSeedMatch && Number.isFinite(anchorSeedMatch.lon)
        ? anchorSeedMatch.lon
        : portInfo.lon;
  const anchorName = anchorSeedMatch?.vesselName;

  const fallbackNearby = fallbackInfo.snapshot.nearbyVessels ?? seedSnap.nearbyVessels ?? [];
  const fallbackMeta: NearbyMeta = fallbackInfo.snapshot.nearbyMeta ??
    seedSnap.nearbyMeta ?? {
    anchorMmsi: targetMmsi,
    anchorName,
    centerLat: anchorLat,
    centerLon: anchorLon,
    radiusNm,
    lastSyncedAt: fallbackInfo.snapshot.fetchedAt,
    source: 'cached',
  };

  if (syncInFlight) {
    return {
      nearbyVessels: fallbackNearby.filter((v) => v.distanceNm <= radiusNm),
      nearbyMeta: { ...fallbackMeta, anchorMmsi: targetMmsi, anchorName, radiusNm, source: 'cached' },
      callsUsedSession: sessionCallsCount,
      callsUsedTotal: meta.callsUsedTotal,
      statusMessage: 'Sync in progress — showing cached nearby vessels (0 calls used).',
      error: null,
    };
  }

  if (!SHIPFINDER_CONFIG.hasApiKey) {
    const filtered = fallbackNearby.filter((v) => v.distanceNm <= radiusNm);
    return {
      nearbyVessels: filtered,
      nearbyMeta: { ...fallbackMeta, anchorMmsi: targetMmsi, anchorName, radiusNm, source: 'cached' },
      callsUsedSession: sessionCallsCount,
      callsUsedTotal: meta.callsUsedTotal,
      statusMessage: `Cached Nearby (anchor ${targetMmsi}, filter ≤${radiusNm} NM, 0 calls used).`,
      error: null,
    };
  }

  syncInFlight = true;
  const params = NEARBY_QUERY_PARAMS.buildParams(SHIPFINDER_CONFIG.apiKey, targetMmsi);
  const url = `${SHIPFINDER_CONFIG.baseUrl}/${NEARBY_QUERY_PARAMS.endpoint}?${params.toString()}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 9000);

  try {
    sessionCallsCount += 1;
    const nextTotal = meta.callsUsedTotal + 1;
    const syncedAt = new Date().toISOString();
    writeStoredMeta({
      callsUsedTotal: nextTotal,
      lastSyncedAt: syncedAt,
    });

    const response = await fetch(url, { method: 'GET', signal: controller.signal });
    if (!response.ok) {
      throw new Error(
        response.status === 401 || response.status === 403
          ? `Auth error (${response.status})`
          : response.status === 429
            ? 'Quota / rate limit reached (429)'
            : `HTTP ${response.status}`
      );
    }

    const payload = (await response.json()) as VesselsNearbyResponse | VesselsNearbyRecord[];
    let rawRows: VesselsNearbyRecord[] = [];
    if (Array.isArray(payload)) {
      rawRows = payload;
    } else {
      const apiStatus = payload.status;
      if (apiStatus !== undefined && apiStatus !== 0 && apiStatus !== 200) {
        throw new Error(payload.msg || payload.message || `ShipFinder error status ${apiStatus}`);
      }
      if (apiStatus === 0 && !Array.isArray(payload.data)) {
        throw new Error('ShipFinder VesselsNearby status 0 missing data array');
      }
      rawRows = Array.isArray(payload.data)
        ? payload.data
        : Array.isArray(payload.vessels)
          ? payload.vessels
          : [];
    }

    if (rawRows.length === 0) {
      throw new Error(`No vessels returned within 10 NM of MMSI ${targetMmsi}`);
    }

    // If the API returns the anchor vessel itself in data, prefer its live coordinates as Haversine center
    const anchorRow = rawRows.find((r) => cleanString(r.mmsi) === targetMmsi);
    const centerLat = anchorRow ? toFiniteNumber(anchorRow.lat, anchorLat) : anchorLat;
    const centerLon = anchorRow ? toFiniteNumber(anchorRow.lng ?? anchorRow.lon, anchorLon) : anchorLon;

    const dedupedByMmsi = new Map<string, NearbyVesselItem>();
    for (const row of rawRows) {
      const item = normalizeRawToNearbyItem(row, centerLat, centerLon);
      const existing = dedupedByMmsi.get(item.mmsi);
      if (!existing || parseAisTimestampMs(item.lastAisTime) >= parseAisTimestampMs(existing.lastAisTime)) {
        dedupedByMmsi.set(item.mmsi, item);
      }
    }

    const nearbyVessels = Array.from(dedupedByMmsi.values()).sort(
      (a, b) => a.distanceNm - b.distanceNm
    );

    const nearbyMeta: NearbyMeta = {
      anchorMmsi: targetMmsi,
      anchorName,
      centerLat,
      centerLon,
      radiusNm,
      lastSyncedAt: syncedAt,
      source: 'live',
    };

    // Preserve existing vessels and portInfo when saving merged nearby snapshot
    const updatedSnapshot: ShipFinderSnapshot = {
      ...fallbackInfo.snapshot,
      schemaVersion: 2,
      portInfo,
      vessels: fallbackInfo.snapshot.vessels,
      callsUsed: nextTotal,
      nearbyMeta: { ...nearbyMeta, source: 'cached' },
      nearbyVessels,
    };

    saveSnapshotToStorage(updatedSnapshot);
    void saveSnapshotToDevSeedFile(updatedSnapshot);

    return {
      nearbyVessels,
      nearbyMeta,
      callsUsedSession: sessionCallsCount,
      callsUsedTotal: nextTotal,
      statusMessage: `Live Nearby (10 NM around ${targetMmsi}): ${nearbyVessels.length} vessels (1 call used)`,
      error: null,
    };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'Request timed out (9s)'
          : err.message
        : 'Unknown network/CORS error';
    console.warn(`[ShipFinder] VesselsNearby fell back to cached snapshot: ${message}`);

    return {
      nearbyVessels: fallbackNearby.filter((v) => v.distanceNm <= radiusNm),
      nearbyMeta: { ...fallbackMeta, anchorMmsi: targetMmsi, anchorName, radiusNm, source: 'cached' },
      callsUsedSession: sessionCallsCount,
      callsUsedTotal: readStoredMeta().callsUsedTotal,
      statusMessage: `Fallback to Cached Nearby (${message})`,
      error: message,
    };
  } finally {
    clearTimeout(timeoutId);
    syncInFlight = false;
  }
}
