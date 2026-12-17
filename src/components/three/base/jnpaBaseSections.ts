export type BaseSectionKind = 'terminal' | 'landuse';

export interface BaseSectionInfo {
  id: string;
  code: string;
  name: string;
  kind: BaseSectionKind;
  color: string;
  metrics: string;
  description: string;
  labelPos: [number, number, number];
}

export const BASE_TERMINAL_SECTIONS: BaseSectionInfo[] = [
  {
    id: 'NSIGT',
    code: '1. NSIGT',
    name: 'NSIGT (DP World Gateway)',
    kind: 'terminal',
    color: '#14b8a6',
    metrics: '330 m Quay · 15 m Draft · 0.8M TEU · 27 ha',
    description: 'Northernmost straight N–S offshore pier connected east across open water by 2 concrete approach bridges.',
    labelPos: [-28, 0.72, -60],
  },
  {
    id: 'NSICT',
    code: '2. NSICT',
    name: 'NSICT (DP World Terminal)',
    kind: 'terminal',
    color: '#ef4444',
    metrics: '600 m Quay · 15 m Draft · 1.2M TEU · 25.88 ha',
    description: 'Central N–S straight offshore pier linked to Section A backup yard via 2 water-spanning concrete bridges.',
    labelPos: [-28, 0.72, -23],
  },
  {
    id: 'NSFT',
    code: '3. NSFT / JNPCT',
    name: 'NSFT / JNPCT (+445m SWB)',
    kind: 'terminal',
    color: '#eab308',
    metrics: '680 m Main + 445 m SWB · 15 m Draft · 1.8M TEU · 54.74 ha',
    description: 'Southern straight N–S offshore berth with 2 concrete bridges and inner-shore Shallow Water Berth.',
    labelPos: [-28, 0.72, 24],
  },
  {
    id: 'GTI',
    code: '4. GTI / GTICT',
    name: 'GTI (APM Terminals Mumbai)',
    kind: 'terminal',
    color: '#a855f7',
    metrics: '712 m Quay · 15 m Draft · 1.8M TEU · 61.87 ha',
    description: 'Detached offshore pier angled ~20° SSW, connected across open harbor lagoon by 2 long white approach bridges.',
    labelPos: [-45.5, 0.72, 69.25],
  },
  {
    id: 'BPCL',
    code: '5. BPCL JETTY',
    name: 'BPCL Liquid Cargo & Passenger Jetty',
    kind: 'terminal',
    color: '#06b6d4',
    metrics: '390 m L-Shaped Offshore Twin Liquid Berth',
    description: 'Slender L-shaped liquid POL jetty extending southwest from mainland corner via trestle bridge.',
    labelPos: [-60, 0.72, 108],
  },
  {
    id: 'BMCT',
    code: '6. BMCT (4TH)',
    name: 'BMCT (PSA 4th Container Terminal)',
    kind: 'terminal',
    color: '#22c55e',
    metrics: '2,000 m Quay · 16.5 m Draft · 4.8M TEU · 200 ha',
    description: 'Large reclaimed deep-water parcel angled ~20° SSW across the southern water basin.',
    labelPos: [-78, 0.78, 152],
  },
];

export const BASE_LAND_SECTIONS: BaseSectionInfo[] = [
  {
    id: 'SEC-A',
    code: 'SECTION A',
    name: 'North & Central Container Backup Yards',
    kind: 'landuse',
    color: '#38bdf8',
    metrics: '107.6 ha Combined Mainland Yard Grid',
    description: 'Paved concrete container yard immediately east of NSIGT, NSICT, and NSFT approach bridges.',
    labelPos: [14.5, 0.56, -26],
  },
  {
    id: 'SEC-B',
    code: 'SECTION B',
    name: 'South Backup Yard (GTI Yard)',
    kind: 'landuse',
    color: '#818cf8',
    metrics: '61.87 ha GTI Mainland Staging Yard',
    description: 'Weathered concrete container staging apron directly east of GTI twin water-spanning bridges.',
    labelPos: [8, 0.42, 68],
  },
  {
    id: 'SEC-C',
    code: 'SECTION C',
    name: 'Curved ICD Railway Corridor',
    kind: 'landuse',
    color: '#94a3b8',
    metrics: '123.7 ha Dedicated Rail Spine (Zero Road Overlap)',
    description: 'Raised dark crushed-stone ballast rail corridor curving behind backup yards toward Panvel–DFC.',
    labelPos: [79, 0.58, 12],
  },
  {
    id: 'SEC-D',
    code: 'SECTION D',
    name: 'Main Port Arterial Road Spine',
    kind: 'landuse',
    color: '#64748b',
    metrics: 'NH-4B (Panvel) & SH-54 (Uran) Connectors',
    description: 'Asphalt arterial boulevard serving container yards and CFS plots, strictly separated from railway tracks.',
    labelPos: [33, 0.52, 10],
  },
  {
    id: 'SEC-E',
    code: 'SECTION E',
    name: 'Green Zone Hill (Coastal Buffer)',
    kind: 'landuse',
    color: '#65a30d',
    metrics: '233.3 ha Natural Multi-Ridge Hillock',
    description: 'Organic gentle multi-ridge green buffer east of the curved ICD rail corridor.',
    labelPos: [132, 6.2, 52],
  },
  {
    id: 'SEC-F',
    code: 'SECTION F',
    name: 'Liquid Tank Farm Wedge',
    kind: 'landuse',
    color: '#f59e0b',
    metrics: '60.48 ha · 750,000 MT Capacity',
    description: 'Trapezoidal POL tank farm containment parcel north of Green Hill along the rail/road spine.',
    labelPos: [110, 0.44, -48],
  },
  {
    id: 'SEC-G',
    code: 'SECTION G',
    name: '5 Dedicated Warehouse / CFS Plots (WH-01..05)',
    kind: 'landuse',
    color: '#c084fc',
    metrics: 'Zone 4A/4B & Zone 5 Spaced Logistics Pads',
    description: '5 generously spaced CFS & bonded warehouse concrete pads along the arterial service lane.',
    labelPos: [44, 0.60, -18],
  },
  {
    id: 'SEC-H',
    code: 'SECTION H',
    name: 'SEZ, JNPT Township & Nhava Creek Mangroves',
    kind: 'landuse',
    color: '#10b981',
    metrics: 'SEZ 277.38 ha · Township 111 ha · Mangroves 913.6 ha',
    description: 'Northern mangrove wetlands across Nhava Creek, eastern SEZ zone, and southern Uran township parcel.',
    labelPos: [52, 0.42, -120],
  },
];

export const ALL_BASE_SECTIONS: BaseSectionInfo[] = [
  ...BASE_TERMINAL_SECTIONS,
  ...BASE_LAND_SECTIONS,
];
