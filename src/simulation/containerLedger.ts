import type { CargoCategory as StoreCargoCategory } from '../store/usePortStore';
import type { ContainerBrand } from '../utils/pbrTextures';
import { BMCT_BLOCK_SPECS, bmctToWorld, type BmctBlockId } from './bmctLayout';
import { isSlotClearOfRoadEnvelope } from './obstacleRegistry';
import { auditRoadAndStackClearance } from './roadGraph';

export type ShippingLine =
  | 'MAERSK'
  | 'MSC'
  | 'CMACGM'
  | 'ONE'
  | 'HAPAG'
  | 'EVERGREEN'
  | 'TEX'
  | 'REEFER';

export type CargoCategory =
  | 'DRY'
  | 'REEFER'
  | 'ELECTRONICS'
  | 'CFS'
  | 'HAZMAT'
  | 'LCL'
  | 'RAIL_EXPRESS';

export type ContainerState =
  | 'ON_SHIP'
  | 'ON_STS_CRANE'
  | 'ON_RTG_CRANE'
  | 'ON_RMG_CRANE'
  | 'ON_REACH_STACKER'
  | 'ON_TRUCK'
  | 'IN_YARD'
  | 'IN_WAREHOUSE'
  | 'ON_TRAIN'
  | 'DEPARTING_CITY'
  | 'DEPARTED';

export type SezBlockId = 'SEZ-E1' | 'SEZ-E2' | 'SEZ-E3' | 'SEZ-E4';

export type YardBlockId =
  | 'BLOCK-A'
  | 'BLOCK-B'
  | 'BLOCK-C'
  | 'BLOCK-D'
  | BmctBlockId
  | SezBlockId;
export type WarehouseId = 'WH-01' | 'WH-02' | 'WH-03' | 'WH-04' | 'WH-05';
export type AnyStorageBlockId = YardBlockId | WarehouseId;
export type TrainId = 'TRAIN-01' | 'TRAIN-02' | 'TRAIN-03' | 'TRAIN-04' | 'TRAIN-05';

export interface ContainerEntity {
  id: string;
  shippingLine: ShippingLine;
  colorHex: string;
  category: CargoCategory;
  weightMT: number;
  sealId: string;
  cargoDescription: string;
  state: ContainerState;
  reservedByCraneId?: string;
  reservedByTruckId?: string;
  isExport?: boolean;
  location: {
    shipId?: string;
    bay?: number;
    row?: number;
    tier?: number;
    craneId?: string;
    truckId?: string;
    yardBlock?: YardBlockId;
    yardRow?: number;
    yardBay?: number;
    yardTier?: number;
    warehouseId?: WarehouseId;
    rackSlot?: number;
    trainId?: TrainId;
    wagonIndex?: number; // 0..15
  };
}

/** Fixed Brand-Color Table — assigned once at creation, preserved across every handoff */
export const SHIPPING_LINE_COLOR: Record<ShippingLine, string> = {
  MAERSK: '#2c86b8',
  MSC: '#2d333b',
  CMACGM: '#163a6c',
  ONE: '#b8256f',
  HAPAG: '#d96b1f',
  EVERGREEN: '#1b6f4e',
  TEX: '#9b3a2e',
  REEFER: '#e8ecef',
};

export const SHIPPING_LINE_LABEL: Record<ShippingLine, string> = {
  MAERSK: 'MAERSK LINE',
  MSC: 'MSC MEDITERRANEAN',
  CMACGM: 'CMA CGM',
  ONE: 'OCEAN NETWORK EXPRESS',
  HAPAG: 'HAPAG-LLOYD',
  EVERGREEN: 'EVERGREEN MARINE',
  TEX: 'TEX CONTAINERS',
  REEFER: 'MAERSK REEFER',
};

export const SHIPPING_LINE_PREFIX: Record<ShippingLine, string> = {
  MAERSK: 'MSKU',
  MSC: 'MSCU',
  CMACGM: 'CMAU',
  ONE: 'ONEU',
  HAPAG: 'HLXU',
  EVERGREEN: 'EGHU',
  TEX: 'TEMU',
  REEFER: 'MNBU',
};

export function shippingLineToPbrBrand(line: ShippingLine): ContainerBrand {
  switch (line) {
    case 'MAERSK': return 'maersk';
    case 'MSC': return 'msc';
    case 'CMACGM': return 'cmacgm';
    case 'ONE': return 'one';
    case 'HAPAG': return 'hapag';
    case 'EVERGREEN': return 'evergreen';
    case 'TEX': return 'tex';
    case 'REEFER': return 'reefer';
  }
}

export function pbrBrandToShippingLine(brand: ContainerBrand): ShippingLine {
  switch (brand) {
    case 'maersk': return 'MAERSK';
    case 'msc': return 'MSC';
    case 'cmacgm': return 'CMACGM';
    case 'one': return 'ONE';
    case 'hapag': return 'HAPAG';
    case 'evergreen': return 'EVERGREEN';
    case 'reefer': return 'REEFER';
    default: return 'TEX';
  }
}

export function storeCategoryToLedgerCategory(cat: StoreCargoCategory): CargoCategory {
  switch (cat) {
    case 'Reefer / Cold-Chain': return 'REEFER';
    case 'High-Value Electronics': return 'ELECTRONICS';
    case 'Export / Import CFS': return 'CFS';
    case 'Hazardous / Chemical': return 'HAZMAT';
    case 'General Customs LCL': return 'LCL';
    case 'Inland Rail Express': return 'RAIL_EXPRESS';
    default: return 'DRY';
  }
}

export function ledgerCategoryToStoreCategory(cat: CargoCategory): StoreCargoCategory {
  switch (cat) {
    case 'REEFER': return 'Reefer / Cold-Chain';
    case 'ELECTRONICS': return 'High-Value Electronics';
    case 'CFS': return 'Export / Import CFS';
    case 'HAZMAT': return 'Hazardous / Chemical';
    case 'LCL': return 'General Customs LCL';
    case 'RAIL_EXPRESS': return 'Inland Rail Express';
    default: return 'General Dry';
  }
}

const DESCRIPTIONS: Record<CargoCategory, string[]> = {
  DRY: [
    'Automotive Components & Forgings',
    'Export Cotton Textiles & Apparel',
    'Precision CNC Machine Tooling',
    'Consumer Packaged FMCG Goods',
  ],
  REEFER: [
    'Cold-Chain Pharmaceuticals · -18°C',
    'Fresh Alphonso Produce · +4°C',
    'Frozen Marine Seafood Export · -22°C',
    'Biotech Vaccine Reagents · -20°C',
  ],
  ELECTRONICS: [
    'Semiconductors & Server Racks',
    'Lithium-Ion Storage Modules',
    'Display Panels & Optical Sensors',
    'Telecom 5G Baseband Hardware',
  ],
  CFS: [
    'Consolidated Retail Apparel & Footwear',
    'Solar PV Inverters & Switchgear',
    'Industrial Bearings & Fasteners',
    'Medical Diagnostic Consumables',
  ],
  HAZMAT: [
    'UN 1993 Industrial Solvents (Class 3)',
    'Polymer Resin & Specialty Coatings',
    'Agrochemical Intermediates (Bonded)',
    'Refined Petrochemical Additives',
  ],
  LCL: [
    'DPD Cleared LCL Machinery Crates',
    'Pharmaceutical Excipient Pallets',
    'E-Commerce Fulfillment Assortment',
    'Automotive Spare Parts (Customs Exam)',
  ],
  RAIL_EXPRESS: [
    'DFC Export Steel Coils & Wire Rod',
    'Auto CKD Assembly Kits (Panvel–NCR)',
    'Agro-Export Rice & Spices Bulk Bags',
    'Engineering Switchgear Assemblies',
  ],
};

function detHash(n: number): number {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

const LINE_WEIGHTED: ShippingLine[] = [
  'TEX', 'TEX', 'TEX', 'TEX', 'TEX', 'HAPAG',
  'CMACGM', 'CMACGM', 'MSC', 'MSC',
  'MAERSK', 'MAERSK', 'EVERGREEN', 'ONE',
  'REEFER', 'REEFER',
];

const YARD_CATEGORY_BY_BLOCK: Record<YardBlockId, CargoCategory> = {
  'BLOCK-A': 'DRY',
  'BLOCK-B': 'CFS',
  'BLOCK-C': 'RAIL_EXPRESS',
  'BLOCK-D': 'DRY',
  'BMCT-W1': 'DRY',
  'BMCT-W2': 'DRY',
  'BMCT-E1': 'CFS',
  'BMCT-E2': 'RAIL_EXPRESS',
  'SEZ-E1': 'CFS',
  'SEZ-E2': 'DRY',
  'SEZ-E3': 'ELECTRONICS',
  'SEZ-E4': 'CFS',
};

const WH_CATEGORY: Record<WarehouseId, CargoCategory> = {
  'WH-01': 'REEFER',
  'WH-02': 'ELECTRONICS',
  'WH-03': 'CFS',
  'WH-04': 'HAZMAT',
  'WH-05': 'LCL',
};

export const WAREHOUSE_CAPACITIES: Record<WarehouseId, number> = {
  'WH-01': 120,
  'WH-02': 100,
  'WH-03': 140,
  'WH-04': 80,
  'WH-05': 130,
};

export const YARD_BLOCK_CAPACITIES: Record<YardBlockId, number> = {
  'BLOCK-A': 2400,
  'BLOCK-B': 2000,
  'BLOCK-C': 1300,
  'BLOCK-D': 2050,
  'BMCT-W1': 420,
  'BMCT-W2': 420,
  'BMCT-E1': 420,
  'BMCT-E2': 420,
  'SEZ-E1': 120,
  'SEZ-E2': 120,
  'SEZ-E3': 120,
  'SEZ-E4': 120,
};

let seqCounter = 100000;

function makeIsoId(line: ShippingLine, seed: number): string {
  seqCounter += 1;
  const num = 100000 + ((Math.floor(detHash(seed) * 899999) + seqCounter) % 899999);
  const chk = (seed + seqCounter) % 10;
  return `${SHIPPING_LINE_PREFIX[line]}-${num}-${chk}`;
}

export function createContainerEntity(params: {
  shippingLine: ShippingLine;
  category: CargoCategory;
  state: ContainerState;
  location: ContainerEntity['location'];
  seed: number;
  isExport?: boolean;
}): ContainerEntity {
  const { shippingLine, category, state, location, seed, isExport } = params;
  const descs = DESCRIPTIONS[category];
  const h = Math.floor(detHash(seed + 17) * 10000);
  const weightMT = +(16.4 + (h % 128) / 10).toFixed(1);
  return {
    id: makeIsoId(shippingLine, seed),
    shippingLine,
    colorHex: SHIPPING_LINE_COLOR[shippingLine],
    category,
    weightMT,
    sealId: `JNPA-SEAL-${1000 + (h % 8999)}`,
    cargoDescription: descs[h % descs.length],
    state,
    isExport,
    location,
  };
}

// ============================================================================
// SINGLE MUTABLE LEDGER STATE (zero React re-renders inside useFrame)
// ============================================================================

export const containerMap = new Map<string, ContainerEntity>();

export const ledgerVersions = {
  ships: 1,
  yard: 1,
  trains: 1,
  warehouses: 1,
  snapshot: 1,
};

export interface ShipSlotMeta {
  shipId: string;
  sizeClass: 'BIG' | 'SMALL';
  bayCount: number;
  rowCount: number;
  maxDeckTEU: number;
  initialImportCount: number;
  unloadedCount: number;
  exportLoadedCount: number;
  exportTarget: number;
}

export const shipSlotMeta = new Map<string, ShipSlotMeta>();

// Yard bay bands matching Step2YardAndRtgs exact geometry
export const YARD_BAY_BANDS: {
  blockId: 'BLOCK-A' | 'BLOCK-B' | 'BLOCK-C' | 'BLOCK-D';
  zStart: number;
  zCount: number;
  bayPitch: number;
  maxTiers: number;
  bandIdx: number;
}[] = [
  { blockId: 'BLOCK-A', zStart: -69.5, zCount: 11, bayPitch: 1.62, maxTiers: 5, bandIdx: 0 },
  { blockId: 'BLOCK-A', zStart: -46.2, zCount: 14, bayPitch: 1.62, maxTiers: 5, bandIdx: 1 },
  { blockId: 'BLOCK-B', zStart: -17.8, zCount: 19, bayPitch: 1.62, maxTiers: 5, bandIdx: 2 },
  { blockId: 'BLOCK-C', zStart: 20.8, zCount: 12, bayPitch: 1.62, maxTiers: 5, bandIdx: 3 },
  { blockId: 'BLOCK-D', zStart: 46.8, zCount: 13, bayPitch: 1.62, maxTiers: 5, bandIdx: 4 },
  { blockId: 'BLOCK-D', zStart: 74.4, zCount: 10, bayPitch: 1.62, maxTiers: 4, bandIdx: 5 },
];

export const SEZ_EXPORT_BLOCK_SPECS: {
  id: SezBlockId;
  zCenter: number;
  xStart: number;
  xPitch: number;
  bayCount: number;
  rowOffsetsZ: number[];
  maxTiers: number;
}[] = [
  { id: 'SEZ-E1', zCenter: -52.5, xStart: 193.5, xPitch: 1.5, bayCount: 6, rowOffsetsZ: [-1.05, -0.35, 0.35, 1.05], maxTiers: 4 },
  { id: 'SEZ-E2', zCenter: -43.5, xStart: 193.5, xPitch: 1.5, bayCount: 6, rowOffsetsZ: [-1.05, -0.35, 0.35, 1.05], maxTiers: 4 },
  { id: 'SEZ-E3', zCenter: -34.5, xStart: 193.5, xPitch: 1.5, bayCount: 6, rowOffsetsZ: [-1.05, -0.35, 0.35, 1.05], maxTiers: 4 },
  { id: 'SEZ-E4', zCenter: -25.5, xStart: 193.5, xPitch: 1.5, bayCount: 6, rowOffsetsZ: [-1.05, -0.35, 0.35, 1.05], maxTiers: 4 },
];

export const YARD_BLOCK_COLUMNS = [
  { cx: -0.35, halfSpan: 2.08 },
  { cx: 5.25, halfSpan: 2.08 },
  { cx: 16.05, halfSpan: 2.08 },
  { cx: 21.75, halfSpan: 2.08 },
];
export const YARD_COL_OFFSETS = [-1.25, -0.75, -0.25, 0.25, 0.75, 1.25];

function populateShipContainers(
  shipId: string,
  sizeClass: 'BIG' | 'SMALL',
  primaryCategory: CargoCategory,
  initialFillFrac: number,
  seedBase: number,
  exportTargetOverride?: number
) {
  // Remove any old ON_SHIP boxes for this shipId
  for (const [cid, c] of containerMap) {
    if (c.state === 'ON_SHIP' && c.location.shipId === shipId) {
      containerMap.delete(cid);
    }
  }

  const bayCount = sizeClass === 'BIG' ? 11 : 5;
  const rowCount = sizeClass === 'BIG' ? 5 : 3;
  const maxTierCap = sizeClass === 'BIG' ? 4 : 3;
  const maxDeckTEU = bayCount * rowCount * maxTierCap;
  const fillClamped = Math.max(0.15, Math.min(0.92, initialFillFrac));
  const targetCount = Math.max(6, Math.round(maxDeckTEU * fillClamped));

  // Build ordered slot candidates tier-by-tier with bay variety so sparse ships look genuinely sparse (never stacked over air)
  const candidates: { b: number; r: number; t: number; score: number }[] = [];
  for (let b = 0; b < bayCount; b++) {
    for (let r = 0; r < rowCount; r++) {
      const bayHash = detHash(seedBase * 131 + b * 17 + r * 7);
      for (let t = 0; t < maxTierCap; t++) {
        // Favor lower tiers first so no container floats; jitter across bays for realistic stepped stacks
        candidates.push({
          b,
          r,
          t,
          score: t * 1.45 + bayHash * 1.15,
        });
      }
    }
  }
  candidates.sort((a, c) => a.score - c.score);

  let importCount = 0;
  for (let i = 0; i < Math.min(targetCount, candidates.length); i++) {
    const { b, r, t } = candidates[i];
    const line =
      primaryCategory === 'REEFER' && (b + r + t) % 3 === 0
        ? 'REEFER'
        : LINE_WEIGHTED[(seedBase + b * 3 + r * 5 + t * 2) % LINE_WEIGHTED.length];
    const cat =
      t >= 1 && (b + r) % 4 === 0
        ? 'RAIL_EXPRESS'
        : t % 2 === 1 && primaryCategory !== 'DRY'
          ? primaryCategory
          : line === 'REEFER'
            ? 'REEFER'
            : primaryCategory;

    const c = createContainerEntity({
      shippingLine: line,
      category: cat,
      state: 'ON_SHIP',
      location: { shipId, bay: b + 1, row: r + 1, tier: t + 1 },
      seed: seedBase * 1000 + b * 40 + r * 8 + t,
      isExport: false,
    });
    containerMap.set(c.id, c);
    importCount++;
  }

  shipSlotMeta.set(shipId, {
    shipId,
    sizeClass,
    bayCount,
    rowCount,
    maxDeckTEU,
    initialImportCount: Math.max(8, importCount),
    unloadedCount: 0,
    exportLoadedCount: 0,
    exportTarget: exportTargetOverride ?? (sizeClass === 'BIG' ? 24 : 12),
  });
  ledgerVersions.ships++;
}

function populateYardContainers() {
  auditRoadAndStackClearance();
  let seed = 100;
  YARD_BAY_BANDS.forEach((band) => {
    YARD_BLOCK_COLUMNS.forEach((col, cColIdx) => {
      for (let bay = 0; bay < band.zCount; bay++) {
        const slotZ = band.zStart + bay * band.bayPitch;
        for (let rIdx = 0; rIdx < YARD_COL_OFFSETS.length; rIdx++) {
          seed++;
          const slotX = col.cx + YARD_COL_OFFSETS[rIdx];
          if (!isSlotClearOfRoadEnvelope(slotX, slotZ)) continue;
          const rnd = detHash(band.bandIdx * 971 + cColIdx * 239 + bay * 37 + rIdx * 11);
          if (rnd < 0.14) continue; // open slots & visible bay lines
          const tiers =
            rnd < 0.24
              ? 2
              : rnd < 0.56
                ? 3
                : rnd < 0.84
                  ? Math.min(4, band.maxTiers)
                  : band.maxTiers;
          const row = cColIdx * 6 + rIdx + 1;
          const globalBay = band.bandIdx * 20 + bay + 1;
          for (let t = 0; t < tiers; t++) {
            const pHash = detHash(band.bandIdx * 61 + cColIdx * 29 + bay * 13 + rIdx * 17 + t * 41);
            const line = LINE_WEIGHTED[Math.floor(pHash * LINE_WEIGHTED.length) % LINE_WEIGHTED.length];
            const c = createContainerEntity({
              shippingLine: line,
              category: line === 'REEFER' ? 'REEFER' : YARD_CATEGORY_BY_BLOCK[band.blockId],
              state: 'IN_YARD',
              location: {
                yardBlock: band.blockId,
                yardRow: row,
                yardBay: globalBay,
                yardTier: t + 1,
              },
              seed: seed * 10 + t,
            });
            containerMap.set(c.id, c);
          }
        }
      }
    });
  });

  // Expanded 4-row multi-tier BMCT Yard Blocks (BMCT-W1, BMCT-W2, BMCT-E1, BMCT-E2)
  // Keeping ~18% open slots for incoming vessel discharge and dynamic tier-5 surge
  BMCT_BLOCK_SPECS.forEach((spec, blkIdx) => {
    spec.zBands.forEach((zb, bIdx) => {
      for (let bay = 0; bay < zb.bayCount; bay++) {
        const lz = zb.zStart + bay * zb.bayPitch;
        for (let rIdx = 0; rIdx < spec.rowOffsetsLx.length; rIdx++) {
          const lx = spec.centerLx + spec.rowOffsetsLx[rIdx];
          const [wx, wz] = bmctToWorld(lx, lz);
          if (!isSlotClearOfRoadEnvelope(wx, wz)) continue;
          const rnd = detHash(blkIdx * 809 + bIdx * 313 + bay * 37 + rIdx * 17 + 71);
          if (rnd < 0.18) continue;
          const tiers = rnd < 0.44 ? 3 : rnd < 0.80 ? 4 : 5;
          const row = rIdx + 1;
          const globalBay = bIdx * 12 + bay + 1;
          for (let t = 0; t < tiers; t++) {
            const pHash = detHash(blkIdx * 53 + bIdx * 29 + bay * 11 + rIdx * 19 + t * 41);
            const line = LINE_WEIGHTED[Math.floor(pHash * LINE_WEIGHTED.length) % LINE_WEIGHTED.length];
            const c = createContainerEntity({
              shippingLine: line,
              category: spec.id === 'BMCT-E1' ? 'CFS' : spec.id === 'BMCT-E2' ? 'RAIL_EXPRESS' : 'DRY',
              state: 'IN_YARD',
              location: {
                yardBlock: spec.id,
                yardRow: row,
                yardBay: globalBay,
                yardTier: t + 1,
              },
              seed: 90000 + blkIdx * 2000 + bIdx * 500 + bay * 20 + rIdx * 6 + t,
            });
            containerMap.set(c.id, c);
          }
        }
      }
    });
  });

  // ZONE 5 CFS Export Yard Blocks (SEZ-E1..SEZ-E4): full shipping-line PBR palette with ~18% open slots
  SEZ_EXPORT_BLOCK_SPECS.forEach((spec, blkIdx) => {
    for (let bay = 0; bay < spec.bayCount; bay++) {
      for (let rIdx = 0; rIdx < spec.rowOffsetsZ.length; rIdx++) {
        const slotX = spec.xStart + bay * spec.xPitch;
        const slotZ = spec.zCenter + spec.rowOffsetsZ[rIdx];
        if (!isSlotClearOfRoadEnvelope(slotX, slotZ)) continue;
        const rnd = detHash(blkIdx * 613 + bay * 41 + rIdx * 19 + 37);
        if (rnd < 0.18) continue;
        const tiers = rnd < 0.45 ? 2 : rnd < 0.78 ? 3 : 4;
        for (let t = 0; t < tiers; t++) {
          const pHash = detHash(blkIdx * 79 + bay * 17 + rIdx * 23 + t * 47);
          const line = LINE_WEIGHTED[Math.floor(pHash * LINE_WEIGHTED.length) % LINE_WEIGHTED.length];
          const c = createContainerEntity({
            shippingLine: line,
            category: line === 'REEFER' ? 'REEFER' : YARD_CATEGORY_BY_BLOCK[spec.id],
            state: 'IN_YARD',
            location: {
              yardBlock: spec.id,
              yardRow: rIdx + 1,
              yardBay: bay + 1,
              yardTier: t + 1,
            },
            seed: 95000 + blkIdx * 800 + bay * 40 + rIdx * 8 + t,
            isExport: true,
          });
          containerMap.set(c.id, c);
        }
      }
    }
  });
  ledgerVersions.yard++;
}

function populateWarehouseContainers() {
  const counts: Record<WarehouseId, number> = {
    'WH-01': 86,
    'WH-02': 68,
    'WH-03': 96,
    'WH-04': 46,
    'WH-05': 82,
  };
  (Object.keys(counts) as WarehouseId[]).forEach((whId, wIdx) => {
    const cat = WH_CATEGORY[whId];
    for (let slot = 0; slot < counts[whId]; slot++) {
      const line: ShippingLine =
        whId === 'WH-01'
          ? slot % 2 === 0
            ? 'REEFER'
            : 'MAERSK'
          : LINE_WEIGHTED[(wIdx * 3 + slot) % LINE_WEIGHTED.length];
      const c = createContainerEntity({
        shippingLine: line,
        category: cat,
        state: 'IN_WAREHOUSE',
        location: { warehouseId: whId, rackSlot: slot },
        seed: 50000 + wIdx * 500 + slot,
      });
      containerMap.set(c.id, c);
    }
  });
  ledgerVersions.warehouses++;
}

function populateTrainContainers() {
  // Staggered initial wagon occupancy across all 5 active tracks: 11/16, 7/16, 13/16, 4/16, 2/16 (37/80 TEU)
  const initTrains: { id: TrainId; count: number }[] = [
    { id: 'TRAIN-01', count: 11 },
    { id: 'TRAIN-02', count: 7 },
    { id: 'TRAIN-03', count: 13 },
    { id: 'TRAIN-04', count: 4 },
    { id: 'TRAIN-05', count: 2 },
  ];
  initTrains.forEach((tr, tIdx) => {
    for (let w = 0; w < tr.count; w++) {
      const line = LINE_WEIGHTED[(w * 3 + tIdx * 5) % LINE_WEIGHTED.length];
      const c = createContainerEntity({
        shippingLine: line,
        category: 'RAIL_EXPRESS',
        state: 'ON_TRAIN',
        location: { trainId: tr.id, wagonIndex: w },
        seed: 70000 + tIdx * 100 + w,
      });
      containerMap.set(c.id, c);
    }
  });
  ledgerVersions.trains++;
}

let initialized = false;
export function isLedgerInitialized(): boolean {
  return initialized;
}
export function ensureLedgerInitialized() {
  if (initialized) return;
  initialized = true;

  populateShipContainers('V-01', 'BIG', 'DRY', 0.72, 1);
  populateShipContainers('V-02', 'BIG', 'REEFER', 0.50, 2);
  populateShipContainers('V-03', 'BIG', 'ELECTRONICS', 0.25, 3, 30);
  populateShipContainers('V-04', 'SMALL', 'HAZMAT', 0.58, 4);
  populateShipContainers('V-05', 'SMALL', 'LCL', 0.35, 5);
  populateShipContainers('V-06', 'SMALL', 'REEFER', 0.28, 6);
  populateShipContainers('V-07', 'BIG', 'CFS', 0.78, 7);
  populateShipContainers('V-08', 'SMALL', 'LCL', 0.72, 8);
  populateShipContainers('BMCT-V1', 'BIG', 'DRY', 0.68, 9);
  populateShipContainers('BMCT-V2', 'BIG', 'REEFER', 0.45, 10);
  populateShipContainers('CH-01', 'BIG', 'DRY', 0.85, 11);
  populateShipContainers('CH-02', 'BIG', 'CFS', 0.76, 12);
  populateShipContainers('CH-03', 'SMALL', 'LCL', 0.62, 13);

  populateYardContainers();
  populateWarehouseContainers();
  populateTrainContainers();
}

export function resetShipManifestForArrival(
  shipId: string,
  sizeClass: 'BIG' | 'SMALL',
  cargoCategory: StoreCargoCategory
) {
  ensureLedgerInitialized();
  populateShipContainers(
    shipId,
    sizeClass,
    storeCategoryToLedgerCategory(cargoCategory),
    0.78,
    Math.floor(Date.now() % 10000) + shipId.length * 17
  );
  ledgerVersions.snapshot++;
}

export function resetTrainManifestForArrival(trainId: TrainId) {
  ensureLedgerInitialized();
  for (const [cid, c] of containerMap) {
    if (c.state === 'ON_TRAIN' && c.location.trainId === trainId) {
      containerMap.delete(cid);
    } else if (c.state === 'DEPARTED' && c.location.trainId === trainId) {
      c.location = {};
    }
  }
  ledgerVersions.trains++;
  ledgerVersions.snapshot++;
}

export function clearTrainContainersOnDeparture(trainId: TrainId) {
  ensureLedgerInitialized();
  for (const c of containerMap.values()) {
    if (c.state === 'ON_TRAIN' && c.location.trainId === trainId) {
      c.state = 'DEPARTED';
      c.location = {};
      c.reservedByCraneId = undefined;
      c.reservedByTruckId = undefined;
      cumulativeDispatchedCount++;
      recordMoveTimestamp();
    }
  }
  ledgerVersions.trains++;
  ledgerVersions.snapshot++;
}

// ============================================================================
// ATOMIC HANDOFF & RESERVATION QUERIES
// ============================================================================

/** Reserve highest tier unreserved import container on a ship within [minBay, maxBay] */
export function reserveTopShipContainer(
  shipId: string,
  craneId: string,
  minBay = 1,
  maxBay = 20
): ContainerEntity | null {
  ensureLedgerInitialized();
  const bestByCol = new Map<string, ContainerEntity>();

  for (const c of containerMap.values()) {
    if (c.state !== 'ON_SHIP' || c.location.shipId !== shipId || c.isExport) continue;
    const bay = c.location.bay ?? 1;
    if (bay < minBay || bay > maxBay) continue;
    const key = `${bay}:${c.location.row ?? 1}`;
    const prev = bestByCol.get(key);
    if (!prev || (c.location.tier ?? 0) > (prev.location.tier ?? 0)) {
      bestByCol.set(key, c);
    }
  }

  let chosen: ContainerEntity | null = null;
  for (const top of bestByCol.values()) {
    if (top.reservedByCraneId) continue;
    if (!chosen || (top.location.tier ?? 0) > (chosen.location.tier ?? 0)) {
      chosen = top;
    }
  }

  if (chosen) {
    chosen.reservedByCraneId = craneId;
  }
  return chosen;
}

/** Find lowest open (bay, row, tier) slot on ship for an export container */
export function reserveOpenShipSlot(
  shipId: string,
  sizeClass: 'BIG' | 'SMALL',
  minBay = 1,
  maxBay = 20
): { bay: number; row: number; tier: number } | null {
  ensureLedgerInitialized();
  const bayCount = sizeClass === 'BIG' ? 11 : 5;
  const rowCount = sizeClass === 'BIG' ? 5 : 3;
  const maxB = Math.min(bayCount, maxBay);

  const occHeights = new Map<string, number>();
  for (const c of containerMap.values()) {
    if (c.state !== 'ON_SHIP' || c.location.shipId !== shipId) continue;
    const key = `${c.location.bay}:${c.location.row}`;
    occHeights.set(key, Math.max(occHeights.get(key) ?? 0, c.location.tier ?? 0));
  }

  let bestSlot: { bay: number; row: number; tier: number } | null = null;
  for (let b = Math.max(1, minBay); b <= maxB; b++) {
    for (let r = 1; r <= rowCount; r++) {
      const h = occHeights.get(`${b}:${r}`) ?? 0;
      if (h < 4 && (!bestSlot || h < bestSlot.tier - 1)) {
        bestSlot = { bay: b, row: r, tier: h + 1 };
      }
    }
  }
  return bestSlot;
}

/** Pick an unreserved top-tier container from a yard block (never pulls from middle of stack!) */
export function pickTopYardContainer(
  blockId: YardBlockId,
  truckId: string
): ContainerEntity | null {
  ensureLedgerInitialized();
  const topByCol = new Map<string, ContainerEntity>();

  for (const c of containerMap.values()) {
    if (c.state !== 'IN_YARD' || c.location.yardBlock !== blockId) continue;
    const key = `${c.location.yardRow}:${c.location.yardBay}`;
    const prev = topByCol.get(key);
    if (!prev || (c.location.yardTier ?? 0) > (prev.location.yardTier ?? 0)) {
      topByCol.set(key, c);
    }
  }

  for (const top of topByCol.values()) {
    if (top.reservedByTruckId || top.reservedByCraneId) continue;
    top.reservedByTruckId = truckId;
    return top;
  }
  return null;
}

/** Find next open stack top slot in a yard block (mainland BLOCK-A..D or BMCT-W1..E2) */
export function findNextYardDropSlot(
  blockId: YardBlockId,
  reservedHeightsOverride?: Map<string, number>
): { yardBlock: YardBlockId; yardRow: number; yardBay: number; yardTier: number } {
  ensureLedgerInitialized();
  const occHeights = new Map<string, number>();
  for (const c of containerMap.values()) {
    if (c.state !== 'IN_YARD' || c.location.yardBlock !== blockId) continue;
    const key = `${c.location.yardRow}:${c.location.yardBay}`;
    occHeights.set(key, Math.max(occHeights.get(key) ?? 0, c.location.yardTier ?? 0));
  }
  if (reservedHeightsOverride) {
    for (const [k, tier] of reservedHeightsOverride) {
      occHeights.set(k, Math.max(occHeights.get(k) ?? 0, tier));
    }
  }

  const sezSpec = SEZ_EXPORT_BLOCK_SPECS.find((b) => b.id === blockId);
  if (sezSpec) {
    let best: { yardBlock: YardBlockId; yardRow: number; yardBay: number; yardTier: number } | null = null;
    for (let bay = 0; bay < sezSpec.bayCount; bay++) {
      for (let rIdx = 0; rIdx < sezSpec.rowOffsetsZ.length; rIdx++) {
        const row = rIdx + 1;
        const gBay = bay + 1;
        const h = occHeights.get(`${row}:${gBay}`) ?? 0;
        if (h < sezSpec.maxTiers && (!best || h + 1 < best.yardTier)) {
          best = { yardBlock: blockId, yardRow: row, yardBay: gBay, yardTier: h + 1 };
          if (h <= 1) return best;
        }
      }
    }
    return best ?? { yardBlock: blockId, yardRow: 1, yardBay: 1, yardTier: 4 };
  }

  const bmctSpec = BMCT_BLOCK_SPECS.find((b) => b.id === blockId);
  if (bmctSpec) {
    let best: { yardBlock: YardBlockId; yardRow: number; yardBay: number; yardTier: number } | null = null;
    for (let bIdx = 0; bIdx < bmctSpec.zBands.length; bIdx++) {
      const zb = bmctSpec.zBands[bIdx];
      for (let bay = 0; bay < zb.bayCount; bay++) {
        const globalBay = bIdx * 12 + bay + 1;
        for (let rIdx = 0; rIdx < bmctSpec.rowOffsetsLx.length; rIdx++) {
          const row = rIdx + 1;
          const h = occHeights.get(`${row}:${globalBay}`) ?? 0;
          if (h < zb.maxTiers && (!best || h + 1 < best.yardTier)) {
            best = { yardBlock: blockId, yardRow: row, yardBay: globalBay, yardTier: h + 1 };
            if (h <= 2) return best;
          }
        }
      }
    }
    return best ?? { yardBlock: blockId, yardRow: 1, yardBay: 1, yardTier: 5 };
  }

  const band = YARD_BAY_BANDS.find((b) => b.blockId === blockId) ?? YARD_BAY_BANDS[0];
  let best: { yardBlock: YardBlockId; yardRow: number; yardBay: number; yardTier: number } | null = null;
  for (let cCol = 0; cCol < 4; cCol++) {
    for (let rIdx = 0; rIdx < 6; rIdx++) {
      const row = cCol * 6 + rIdx + 1;
      for (let bay = 0; bay < band.zCount; bay++) {
        const globalBay = band.bandIdx * 20 + bay + 1;
        const h = occHeights.get(`${row}:${globalBay}`) ?? 0;
        if (h < band.maxTiers && (!best || h + 1 < best.yardTier)) {
          best = { yardBlock: blockId, yardRow: row, yardBay: globalBay, yardTier: h + 1 };
          if (h <= 2) return best;
        }
      }
    }
  }
  return best ?? { yardBlock: blockId, yardRow: 1, yardBay: band.bandIdx * 20 + 1, yardTier: 4 };
}

export function pickWarehouseContainer(whId: WarehouseId, truckId: string): ContainerEntity | null {
  ensureLedgerInitialized();
  for (const c of containerMap.values()) {
    if (c.state === 'IN_WAREHOUSE' && c.location.warehouseId === whId && !c.reservedByTruckId) {
      c.reservedByTruckId = truckId;
      return c;
    }
  }
  return null;
}

export function findNextWarehouseSlot(whId: WarehouseId): number {
  ensureLedgerInitialized();
  const used = new Set<number>();
  for (const c of containerMap.values()) {
    if (c.state === 'IN_WAREHOUSE' && c.location.warehouseId === whId && c.location.rackSlot !== undefined) {
      used.add(c.location.rackSlot);
    }
  }
  const cap = WAREHOUSE_CAPACITIES[whId];
  for (let i = 0; i < cap; i++) {
    if (!used.has(i)) return i;
  }
  return cap - 1;
}

export function findNextEmptyTrainWagon(trainId: TrainId): number {
  ensureLedgerInitialized();
  const used = new Set<number>();
  for (const c of containerMap.values()) {
    if (
      (c.state === 'ON_TRAIN' || c.state === 'ON_RMG_CRANE') &&
      c.location.trainId === trainId &&
      c.location.wagonIndex !== undefined
    ) {
      used.add(c.location.wagonIndex);
    }
  }
  for (let w = 0; w < 16; w++) {
    if (!used.has(w)) return w;
  }
  return -1;
}

export function getTrainContainers(trainId: TrainId): (ContainerEntity | null)[] {
  ensureLedgerInitialized();
  const arr: (ContainerEntity | null)[] = Array(16).fill(null);
  for (const c of containerMap.values()) {
    if (c.state === 'ON_TRAIN' && c.location.trainId === trainId && c.location.wagonIndex !== undefined) {
      const idx = c.location.wagonIndex;
      if (idx >= 0 && idx < 16) arr[idx] = c;
    }
  }
  return arr;
}

export function getTrainLoadedCount(trainId: TrainId): number {
  ensureLedgerInitialized();
  let slotMask = 0;
  for (const c of containerMap.values()) {
    if (c.state === 'ON_TRAIN' && c.location.trainId === trainId && c.location.wagonIndex !== undefined) {
      const idx = c.location.wagonIndex;
      if (idx >= 0 && idx < 16) slotMask |= 1 << idx;
    }
  }
  let n = 0;
  for (let w = 0; w < 16; w++) {
    if ((slotMask & (1 << w)) !== 0) n++;
  }
  return n;
}

export function getWarehouseOccupiedCount(whId: WarehouseId): number {
  ensureLedgerInitialized();
  let n = 0;
  for (const c of containerMap.values()) {
    if (c.state === 'IN_WAREHOUSE' && c.location.warehouseId === whId) n++;
  }
  return Math.min(WAREHOUSE_CAPACITIES[whId], n);
}

export function getYardBlockContainerCount(blockId: YardBlockId): number {
  ensureLedgerInitialized();
  let n = 0;
  for (const c of containerMap.values()) {
    if (c.state === 'IN_YARD' && c.location.yardBlock === blockId) n++;
  }
  return n;
}

export interface ReservedSlotRef {
  kind: 'YARD' | 'WAREHOUSE';
  blockId: AnyStorageBlockId;
  yardRow?: number;
  yardBay?: number;
  yardTier?: number;
  rackSlot?: number;
  overflowedFrom?: AnyStorageBlockId;
}

export interface BlockCapacitySnapshot {
  blockId: AnyStorageBlockId;
  occupiedTEU: number;
  reservedInboundTEU: number;
  maxCapacityTEU: number;
  freeTEU: number;
  utilizationPct: number;
  overflowTo?: AnyStorageBlockId;
}

const reservedInboundSlots = new Map<string, ReservedSlotRef>();
const blockOverflowTarget = new Map<AnyStorageBlockId, AnyStorageBlockId>();

export function getReservedInboundCount(blockId: AnyStorageBlockId): number {
  let n = 0;
  for (const r of reservedInboundSlots.values()) {
    if (r.blockId === blockId) n++;
  }
  return n;
}

function getBlockMaxCap(blockId: AnyStorageBlockId): number {
  if (blockId in WAREHOUSE_CAPACITIES) {
    return WAREHOUSE_CAPACITIES[blockId as WarehouseId];
  }
  return YARD_BLOCK_CAPACITIES[blockId as YardBlockId] ?? 420;
}

function getBlockOccupiedCount(blockId: AnyStorageBlockId): number {
  if (blockId in WAREHOUSE_CAPACITIES) {
    return getWarehouseOccupiedCount(blockId as WarehouseId);
  }
  return getYardBlockContainerCount(blockId as YardBlockId);
}

export function getBlockCapacitySnapshot(blockId: AnyStorageBlockId): BlockCapacitySnapshot {
  const maxCapacityTEU = getBlockMaxCap(blockId);
  const occupiedTEU = getBlockOccupiedCount(blockId);
  const reservedInboundTEU = getReservedInboundCount(blockId);
  const effective = occupiedTEU + reservedInboundTEU;
  const freeTEU = Math.max(0, maxCapacityTEU - effective);
  const utilizationPct = Math.min(100, Math.round((effective / Math.max(1, maxCapacityTEU)) * 100));
  return {
    blockId,
    occupiedTEU,
    reservedInboundTEU,
    maxCapacityTEU,
    freeTEU,
    utilizationPct,
    overflowTo: blockOverflowTarget.get(blockId),
  };
}

export function releaseSlotReservation(truckId: string) {
  reservedInboundSlots.delete(truckId);
  for (const c of containerMap.values()) {
    if (c.reservedByTruckId === truckId) {
      c.reservedByTruckId = undefined;
    }
  }
}

export function getReservedSlotForTruck(truckId: string): ReservedSlotRef | undefined {
  return reservedInboundSlots.get(truckId);
}

const WH_BY_CAT: Record<CargoCategory, WarehouseId | undefined> = {
  REEFER: 'WH-01',
  ELECTRONICS: 'WH-02',
  CFS: 'WH-03',
  HAZMAT: 'WH-04',
  LCL: 'WH-05',
  DRY: undefined,
  RAIL_EXPRESS: undefined,
};

/** Reserve best available storage slot checking freeTEU > 0 and overflowing >= 85% load */
export function reserveBestStorageSlot(
  category: CargoCategory,
  truckId: string,
  preferredBlock?: AnyStorageBlockId
): ReservedSlotRef {
  ensureLedgerInitialized();
  reservedInboundSlots.delete(truckId);

  const bmctIds: YardBlockId[] = ['BMCT-W1', 'BMCT-W2', 'BMCT-E1', 'BMCT-E2'];
  const sezIds: YardBlockId[] = ['SEZ-E1', 'SEZ-E2', 'SEZ-E3', 'SEZ-E4'];
  const mainYardIds: YardBlockId[] = ['BLOCK-A', 'BLOCK-B', 'BLOCK-C', 'BLOCK-D'];
  const whIds: WarehouseId[] = ['WH-01', 'WH-02', 'WH-03', 'WH-04', 'WH-05'];

  const candidates: AnyStorageBlockId[] = [];
  if (preferredBlock) candidates.push(preferredBlock);

  if (preferredBlock && (bmctIds as AnyStorageBlockId[]).includes(preferredBlock)) {
    const siblings = bmctIds
      .filter((id) => id !== preferredBlock)
      .sort((a, b) => getBlockCapacitySnapshot(b).freeTEU - getBlockCapacitySnapshot(a).freeTEU);
    candidates.push(...siblings);
    candidates.push(...mainYardIds);
  } else {
    const matchingWh = WH_BY_CAT[category];
    if (matchingWh && !candidates.includes(matchingWh)) candidates.push(matchingWh);
    const sortedMain = [...mainYardIds].sort(
      (a, b) => getBlockCapacitySnapshot(b).freeTEU - getBlockCapacitySnapshot(a).freeTEU
    );
    for (const y of sortedMain) if (!candidates.includes(y)) candidates.push(y);
    for (const sz of sezIds) if (!candidates.includes(sz)) candidates.push(sz);
    for (const w of whIds) if (!candidates.includes(w)) candidates.push(w);
    for (const bm of bmctIds) if (!candidates.includes(bm)) candidates.push(bm);
  }

  let chosen: AnyStorageBlockId | null = null;
  for (const id of candidates) {
    const snap = getBlockCapacitySnapshot(id);
    if (snap.freeTEU > 0 && snap.utilizationPct < 85) {
      chosen = id;
      break;
    }
  }
  if (!chosen) {
    for (const id of candidates) {
      if (getBlockCapacitySnapshot(id).freeTEU > 0) {
        chosen = id;
        break;
      }
    }
  }
  if (!chosen) chosen = preferredBlock ?? 'BLOCK-A';

  if (preferredBlock && chosen !== preferredBlock) {
    blockOverflowTarget.set(preferredBlock, chosen);
  } else if (preferredBlock) {
    blockOverflowTarget.delete(preferredBlock);
  }

  if (chosen in WAREHOUSE_CAPACITIES) {
    const whId = chosen as WarehouseId;
    const rackSlot = findNextWarehouseSlot(whId);
    const ref: ReservedSlotRef = {
      kind: 'WAREHOUSE',
      blockId: whId,
      rackSlot,
      overflowedFrom: preferredBlock && chosen !== preferredBlock ? preferredBlock : undefined,
    };
    reservedInboundSlots.set(truckId, ref);
    return ref;
  }

  const yId = chosen as YardBlockId;
  const reservedOverride = new Map<string, number>();
  for (const r of reservedInboundSlots.values()) {
    if (r.kind === 'YARD' && r.blockId === yId && r.yardRow !== undefined && r.yardBay !== undefined && r.yardTier !== undefined) {
      const k = `${r.yardRow}:${r.yardBay}`;
      reservedOverride.set(k, Math.max(reservedOverride.get(k) ?? 0, r.yardTier));
    }
  }
  const slot = findNextYardDropSlot(yId, reservedOverride);
  const ref: ReservedSlotRef = {
    kind: 'YARD',
    blockId: yId,
    yardRow: slot.yardRow,
    yardBay: slot.yardBay,
    yardTier: slot.yardTier,
    overflowedFrom: preferredBlock && chosen !== preferredBlock ? preferredBlock : undefined,
  };
  reservedInboundSlots.set(truckId, ref);
  return ref;
}

export function getShipProgress(shipId: string): {
  remainingImport: number;
  unloadedPct: number;
  exportLoadedPct: number;
  currentOnDeck: number;
  maxDeckTEU: number;
  capacityPct: number;
  exportLoaded: number;
  exportTarget: number;
  isFull: boolean;
} {
  ensureLedgerInitialized();
  const meta = shipSlotMeta.get(shipId);
  let remainingImport = 0;
  let currentOnDeck = 0;
  for (const c of containerMap.values()) {
    if (c.state === 'ON_SHIP' && c.location.shipId === shipId) {
      currentOnDeck++;
      if (!c.isExport) remainingImport++;
    }
  }
  if (!meta) {
    return {
      remainingImport,
      unloadedPct: 0,
      exportLoadedPct: 0,
      currentOnDeck,
      maxDeckTEU: 220,
      capacityPct: Math.min(100, Math.round((currentOnDeck / 220) * 100)),
      exportLoaded: 0,
      exportTarget: 24,
      isFull: false,
    };
  }
  const unloadedPct = Math.min(100, Math.round((meta.unloadedCount / meta.initialImportCount) * 100));
  const exportLoadedPct = Math.min(100, Math.round((meta.exportLoadedCount / Math.max(1, meta.exportTarget)) * 100));
  const capacityPct = Math.min(100, Math.round((currentOnDeck / Math.max(1, meta.maxDeckTEU)) * 100));
  const isFull =
    currentOnDeck >= meta.maxDeckTEU ||
    (remainingImport === 0 && meta.exportLoadedCount >= meta.exportTarget);
  return {
    remainingImport,
    unloadedPct,
    exportLoadedPct,
    currentOnDeck,
    maxDeckTEU: meta.maxDeckTEU,
    capacityPct,
    exportLoaded: meta.exportLoadedCount,
    exportTarget: meta.exportTarget,
    isFull,
  };
}

let cumulativeDispatchedCount = 0;
const recentMoveTimestamps: number[] = [];

function recordMoveTimestamp() {
  const now = performance.now();
  recentMoveTimestamps.push(now);
  while (recentMoveTimestamps.length > 0 && now - recentMoveTimestamps[0] > 60000) {
    recentMoveTimestamps.shift();
  }
}

export type LifecycleBucketId = 'ON_SHIP' | 'IN_STORAGE' | 'CRANE_RAIL' | 'IN_TRANSIT' | 'DISPATCHED';

export interface LifecycleMetrics {
  onShip: number;
  inStorage: number;
  craneAndRail: number;
  inTransit: number;
  dispatched: number;
  movesPerMin: number;
}

export function getLifecycleMetrics(): LifecycleMetrics {
  ensureLedgerInitialized();
  const now = performance.now();
  while (recentMoveTimestamps.length > 0 && now - recentMoveTimestamps[0] > 60000) {
    recentMoveTimestamps.shift();
  }
  let onShip = 0;
  let inStorage = 0;
  let craneAndRail = 0;
  let inTransit = 0;
  let departedInMap = 0;

  for (const c of containerMap.values()) {
    switch (c.state) {
      case 'ON_SHIP':
        onShip++;
        break;
      case 'IN_YARD':
      case 'IN_WAREHOUSE':
        inStorage++;
        break;
      case 'ON_STS_CRANE':
      case 'ON_RTG_CRANE':
      case 'ON_RMG_CRANE':
      case 'ON_REACH_STACKER':
      case 'ON_TRAIN':
        craneAndRail++;
        break;
      case 'ON_TRUCK':
      case 'DEPARTING_CITY':
        inTransit++;
        break;
      case 'DEPARTED':
        departedInMap++;
        break;
    }
  }
  return {
    onShip,
    inStorage,
    craneAndRail,
    inTransit,
    dispatched: Math.max(cumulativeDispatchedCount, departedInMap),
    movesPerMin: recentMoveTimestamps.length,
  };
}

export function getContainersByLifecycleBucket(bucket: LifecycleBucketId, limit = 40): ContainerEntity[] {
  ensureLedgerInitialized();
  const out: ContainerEntity[] = [];
  for (const c of containerMap.values()) {
    let match = false;
    if (bucket === 'ON_SHIP') match = c.state === 'ON_SHIP';
    else if (bucket === 'IN_STORAGE') match = c.state === 'IN_YARD' || c.state === 'IN_WAREHOUSE';
    else if (bucket === 'CRANE_RAIL') {
      match =
        c.state === 'ON_STS_CRANE' ||
        c.state === 'ON_RTG_CRANE' ||
        c.state === 'ON_RMG_CRANE' ||
        c.state === 'ON_REACH_STACKER' ||
        c.state === 'ON_TRAIN';
    } else if (bucket === 'IN_TRANSIT') match = c.state === 'ON_TRUCK' || c.state === 'DEPARTING_CITY';
    else if (bucket === 'DISPATCHED') match = c.state === 'DEPARTED';

    if (match) {
      out.push(c);
      if (out.length >= limit) break;
    }
  }
  return out;
}

/** Atomically transitions a ContainerEntity across states & refreshes dirty flags */
export function setContainerState(
  containerId: string,
  newState: ContainerState,
  newLocation: ContainerEntity['location'],
  options?: { clearReservation?: boolean; markExport?: boolean }
): ContainerEntity | null {
  ensureLedgerInitialized();
  const c = containerMap.get(containerId);
  if (!c) return null;

  const prevState = c.state;
  const prevShip = c.location.shipId;
  const prevTruckId = c.location.truckId ?? c.reservedByTruckId;

  if (prevState === 'ON_SHIP' && newState !== 'ON_SHIP' && prevShip && !c.isExport) {
    const meta = shipSlotMeta.get(prevShip);
    if (meta) meta.unloadedCount++;
  }
  if (newState === 'ON_SHIP' && prevState !== 'ON_SHIP' && newLocation.shipId) {
    const meta = shipSlotMeta.get(newLocation.shipId);
    if (meta) meta.exportLoadedCount++;
  }
  if (newState === 'DEPARTED' && prevState !== 'DEPARTED') {
    cumulativeDispatchedCount++;
  }
  if (newState !== prevState) {
    recordMoveTimestamp();
  }

  c.state = newState;
  c.location = newLocation;
  if (options?.clearReservation) {
    c.reservedByCraneId = undefined;
    c.reservedByTruckId = undefined;
    if (prevTruckId && (newState === 'IN_YARD' || newState === 'IN_WAREHOUSE' || newState === 'ON_TRAIN' || newState === 'DEPARTED')) {
      reservedInboundSlots.delete(prevTruckId);
    }
  }
  if (options?.markExport !== undefined) {
    c.isExport = options.markExport;
  }

  if (prevState === 'ON_SHIP' || newState === 'ON_SHIP') ledgerVersions.ships++;
  if (prevState === 'IN_YARD' || newState === 'IN_YARD') ledgerVersions.yard++;
  if (prevState === 'ON_TRAIN' || newState === 'ON_TRAIN') ledgerVersions.trains++;
  if (prevState === 'IN_WAREHOUSE' || newState === 'IN_WAREHOUSE') ledgerVersions.warehouses++;
  ledgerVersions.snapshot++;
  return c;
}

export function spawnInboundCityContainer(category: CargoCategory = 'DRY'): ContainerEntity {
  ensureLedgerInitialized();
  const line =
    category === 'REEFER'
      ? 'REEFER'
      : LINE_WEIGHTED[Math.floor(Math.random() * LINE_WEIGHTED.length)];
  const c = createContainerEntity({
    shippingLine: line,
    category,
    state: 'ON_TRUCK',
    location: {},
    seed: Math.floor(Math.random() * 100000) + seqCounter,
    isExport: true,
  });
  containerMap.set(c.id, c);
  ledgerVersions.snapshot++;
  return c;
}
