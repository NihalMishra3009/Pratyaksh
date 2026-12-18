import type { CargoCategory } from '../store/usePortStore';
import type { ContainerBrand } from './pbrTextures';

export type ContainerCarrierKind = 'yard' | 'truck' | 'train' | 'ship' | 'warehouse';

export interface ContainerManifest {
  id: string;
  isoNumber: string;
  brand: ContainerBrand;
  brandLabel: string;
  colorHex?: string;
  sizeType: string;
  category: CargoCategory;
  contents: string;
  grossWeightMt: string;
  sealId: string;
  carrierKind: ContainerCarrierKind;
  carrierId: string;
  locationText: string;
  worldPos?: [number, number, number];
  rotY?: number;
}

const BRAND_META: Record<
  ContainerBrand,
  { prefix: string; label: string; defaultCat: CargoCategory }
> = {
  maersk: { prefix: 'MSKU', label: 'MAERSK LINE', defaultCat: 'Reefer / Cold-Chain' },
  cmacgm: { prefix: 'CMAU', label: 'CMA CGM', defaultCat: 'Inland Rail Express' },
  msc: { prefix: 'MSCU', label: 'MSC MEDITERRANEAN', defaultCat: 'High-Value Electronics' },
  tex: { prefix: 'TEMU', label: 'TEX CONTAINERS', defaultCat: 'General Dry' },
  hapag: { prefix: 'HLXU', label: 'HAPAG-LLOYD', defaultCat: 'Export / Import CFS' },
  one: { prefix: 'ONEU', label: 'OCEAN NETWORK EXPRESS', defaultCat: 'General Dry' },
  evergreen: { prefix: 'EGHU', label: 'EVERGREEN MARINE', defaultCat: 'General Customs LCL' },
  reefer: { prefix: 'MNBU', label: 'MAERSK REEFER', defaultCat: 'Reefer / Cold-Chain' },
  orange: { prefix: 'EXFU', label: 'HAZMAT TANKTAINER', defaultCat: 'Hazardous / Chemical' },
  olive: { prefix: 'TRIU', label: 'TRITON DRY VAN', defaultCat: 'General Dry' },
  slate: { prefix: 'TCKU', label: 'TRITON CUSTOMS', defaultCat: 'General Customs LCL' },
  cream: { prefix: 'GESU', label: 'GE SEACO', defaultCat: 'Export / Import CFS' },
};

const CONTENTS_BY_CATEGORY: Record<CargoCategory, string[]> = {
  'General Dry': [
    'Automotive Components & Forgings',
    'Export Cotton Textiles & Apparel',
    'Precision CNC Machine Tooling',
    'Consumer Packaged FMCG Goods',
  ],
  'Reefer / Cold-Chain': [
    'Cold-Chain Pharmaceuticals · -18°C',
    'Fresh Alphonso Produce · +4°C',
    'Frozen Marine Seafood Export · -22°C',
    'Biotech Vaccine Reagents · -20°C',
  ],
  'High-Value Electronics': [
    'Semiconductors & Server Racks',
    'Lithium-Ion Storage Modules',
    'Display Panels & Optical Sensors',
    'Telecom 5G Baseband Hardware',
  ],
  'Export / Import CFS': [
    'Consolidated Retail Apparel & Footwear',
    'Solar PV Inverters & Switchgear',
    'Industrial Bearings & Fasteners',
    'Medical Diagnostic Consumables',
  ],
  'Hazardous / Chemical': [
    'UN 1993 Industrial Solvents (Class 3)',
    'Polymer Resin & Specialty Coatings',
    'Agrochemical Intermediates (Bonded)',
    'Refined Petrochemical Additives',
  ],
  'General Customs LCL': [
    'DPD Cleared LCL Machinery Crates',
    'Pharmaceutical Excipient Pallets',
    'E-Commerce Fulfillment Assortment',
    'Automotive Spare Parts (Customs Exam)',
  ],
  'Inland Rail Express': [
    'DFC Export Steel Coils & Wire Rod',
    'Auto CKD Assembly Kits (Panvel–NCR)',
    'Agro-Export Rice & Spices Bulk Bags',
    'Engineering Switchgear Assemblies',
  ],
};

function hashInt(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function buildDeterministicContainerManifest(params: {
  id: string;
  brand: ContainerBrand;
  category?: CargoCategory;
  carrierKind: ContainerCarrierKind;
  carrierId: string;
  locationText: string;
  worldPos?: [number, number, number];
  rotY?: number;
}): ContainerManifest {
  const meta = BRAND_META[params.brand] || BRAND_META.tex;
  const h = hashInt(params.id);
  const sixDigits = 100000 + (h % 899999);
  const checkDigit = h % 10;
  const isoNumber = `${meta.prefix}-${sixDigits}-${checkDigit}`;

  const category = params.category || meta.defaultCat;
  const contentsList = CONTENTS_BY_CATEGORY[category];
  const contents = contentsList[h % contentsList.length];

  const isReefer = params.brand === 'reefer' || category === 'Reefer / Cold-Chain';
  const isHazmat = params.brand === 'orange' || category === 'Hazardous / Chemical';
  const sizeType = isReefer
    ? '40ft High-Cube Reefer (-18°C)'
    : isHazmat
      ? '40ft Hazmat Bonded ISO'
      : '40ft High-Cube Dry';

  const weightTenths = 164 + (h % 128);
  const grossWeightMt = `${(weightTenths / 10).toFixed(1)} MT`;
  const sealId = `JNPA-SEAL-${1000 + (h % 8999)}`;

  return {
    id: params.id,
    isoNumber,
    brand: params.brand,
    brandLabel: meta.label,
    sizeType,
    category,
    contents,
    grossWeightMt,
    sealId,
    carrierKind: params.carrierKind,
    carrierId: params.carrierId,
    locationText: params.locationText,
    worldPos: params.worldPos,
    rotY: params.rotY,
  };
}

export function buildVesselContainerManifestList(
  vesselId: string,
  sizeClass: 'BIG' | 'SMALL',
  cargoCategory: CargoCategory
): ContainerManifest[] {
  const count = sizeClass === 'BIG' ? 14 : 8;
  const brands: ContainerBrand[] =
    cargoCategory === 'Reefer / Cold-Chain'
      ? ['reefer', 'maersk', 'cmacgm', 'tex']
      : cargoCategory === 'High-Value Electronics'
        ? ['msc', 'maersk', 'hapag', 'one']
        : cargoCategory === 'Hazardous / Chemical'
          ? ['orange', 'tex', 'cmacgm', 'slate']
          : ['tex', 'maersk', 'cmacgm', 'msc', 'hapag', 'reefer'];

  return Array.from({ length: count }, (_, idx) => {
    const bay = 1 + (idx % (sizeClass === 'BIG' ? 8 : 5));
    const tier = 1 + (idx % 4);
    const col = 1 + (idx % (sizeClass === 'BIG' ? 5 : 3));
    const brand = brands[idx % brands.length];
    return buildDeterministicContainerManifest({
      id: `SHIP-${vesselId}-${idx}`,
      brand,
      category: cargoCategory,
      carrierKind: 'ship',
      carrierId: vesselId,
      locationText: `Bay ${String(bay).padStart(2, '0')} · Row ${col} · Tier ${tier}`,
    });
  });
}
