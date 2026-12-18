function rotateLocal(x: number, z: number, rotY: number, lx: number, lz: number): [number, number] {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return [x + lx * c + lz * s, z - lx * s + lz * c];
}

/** Single source of truth for BMCT 4th Terminal & BPCL Feeder Jetty geometry */
export const BMCT_CENTER_X = -86;
export const BMCT_CENTER_Z = 152;
export const BMCT_ROT_Y = -0.35;
export const BMCT_TOP_Y = 0.68;

/** BPCL Coastal Feeder Jetty (axis-aligned, cleanly north-east of BMCT slab with 6.3u+ open water clearance) */
export const BPCL_JETTY_RECT = {
  x0: -52,
  z0: 96,
  w: 14, // X = -52..-38
  l: 18, // Z = 96..114
  yTop: 0.58,
};

/** Transform BMCT local (lx, lz) into world [wx, wz] */
export function bmctToWorld(lx: number, lz: number): [number, number] {
  return rotateLocal(BMCT_CENTER_X, BMCT_CENTER_Z, BMCT_ROT_Y, lx, lz);
}

/** Local rectangle bounds inside BMCT slab: lx in [-26, +16] (42u wide), lz in [-42, +42] (84u long) */
export const BMCT_SLAB_LOCAL = {
  minLx: -26,
  maxLx: 16,
  minLz: -42,
  maxLz: 42,
};

export type BmctBlockId = 'BMCT-W1' | 'BMCT-W2' | 'BMCT-E1' | 'BMCT-E2';

export interface BmctBlockSpec {
  id: BmctBlockId;
  name: string;
  centerLx: number;
  rowOffsetsLx: number[];
  runwayLeftLx: number;
  runwayRightLx: number;
  zBands: { zStart: number; bayCount: number; bayPitch: number; maxTiers: number }[];
  /** Exact bounding rectangles in BMCT local coordinates for collision & road clearance */
  localBounds: {
    minLx: number;
    maxLx: number;
    minLz: number;
    maxLz: number;
  }[];
  maxCapacityTEU: number;
}

const BAY_PITCH = 1.62;
const NORTH_Z_START = -27.5;
const SOUTH_Z_START = 7.0;
const BAYS_PER_BAND = 12; // 12 bays per band × 2 bands = 24 bays × 4 rows = 96 stacks/block

function makeBmctBlockSpec(
  id: BmctBlockSpec['id'],
  name: string,
  centerLx: number
): BmctBlockSpec {
  const rowOffsetsLx = [-0.78, -0.26, 0.26, 0.78]; // 4 rows wide (total stack width ~2.04u)
  const runwayLeftLx = centerLx - 1.56;
  const runwayRightLx = centerLx + 1.56;
  const zBands = [
    { zStart: NORTH_Z_START, bayCount: BAYS_PER_BAND, bayPitch: BAY_PITCH, maxTiers: 5 },
    { zStart: SOUTH_Z_START, bayCount: BAYS_PER_BAND, bayPitch: BAY_PITCH, maxTiers: 5 },
  ];
  const localBounds = zBands.map((b) => ({
    minLx: centerLx - 1.15,
    maxLx: centerLx + 1.15,
    minLz: b.zStart - 0.85,
    maxLz: b.zStart + (b.bayCount - 1) * b.bayPitch + 0.85,
  }));
  // 4 rows * 24 bays * 5 tiers = 480 TEU theoretical; active cap 420 TEU with realistic open turnaround slots
  return {
    id,
    name,
    centerLx,
    rowOffsetsLx,
    runwayLeftLx,
    runwayRightLx,
    zBands,
    localBounds,
    maxCapacityTEU: 420,
  };
}

/**
 * 4 High-Density Multi-Row BMCT Container Blocks strictly clear (>= 1.0u / 2.0m buffer)
 * of Quayside Apron (lx=-19.2, w=5.4), Central Spine (lx=-2.7, w=5.8), and East Perimeter (lx=+13.3, w=4.4).
 */
export const BMCT_BLOCK_SPECS: BmctBlockSpec[] = [
  makeBmctBlockSpec('BMCT-W1', 'BMCT West-Seaward Block', -13.6), // runways -15.16..-12.04
  makeBmctBlockSpec('BMCT-W2', 'BMCT West-Inner Block', -8.6),    // runways -10.16..-7.04
  makeBmctBlockSpec('BMCT-E1', 'BMCT East-Inner Block', 3.2),     // runways +1.64..+4.76
  makeBmctBlockSpec('BMCT-E2', 'BMCT East-Perimeter Block', 8.2), // runways +6.64..+9.76
];

/** Exact road corridor centerlines on BMCT & Feeder Jetty */
export const BMCT_ROAD_AXES = {
  quaysideApronLx: -19.2,    // width 5.4 -> [-21.9 .. -16.5], strictly east of crane bogies (-22.3)
  quaysideApronWidth: 5.4,
  centralSpineLx: -2.7,      // width 5.8 (14m class divided) -> [-5.6 .. +0.2]
  centralSpineWidth: 5.8,
  eastPerimeterLx: 13.3,     // width 4.4 (10m outer loop) -> [+11.1 .. +15.5]
  perimeterLoopWidth: 4.4,
  northPerimeterLz: -36.5,   // width 4.4 -> [-38.7 .. -34.3]
  southPerimeterLz: 36.5,    // width 4.4 -> [+34.3 .. +38.7]
  crossAlleyLz: 0.0,         // width 4.2 -> [-2.1 .. +2.1]
  crossAlleyWidth: 4.2,
  entryPlazaLx: 13.3,
  entryPlazaLz: -16.0,
  causewayMainlandSplit: [-42.5, 121.0] as [number, number],
  causewayBridgeStart: [-54.5, 130.0] as [number, number],
  bpclApronX: -46.5,
  bpclCraneZ: 105.0,
};

/** 4 Heavy BMCT STS Cranes aligned along the western deep-water quay edge (lx = -24.1) */
export const BMCT_STS_CRANE_POSITIONS = [-30, -10, 10, 30].map((lz, i) => {
  const [x, z] = bmctToWorld(-24.1, lz);
  return {
    id: `BMCT-STS-0${i + 1}`,
    x,
    z,
    rotY: BMCT_ROT_Y,
    lz,
    isExport: i === 1, // BMCT-STS-02 Export, 01/03/04 Import
  };
});

/** Pull-out STS drop bays along Quayside Apron Road (lx = -19.2) strictly behind each crane */
export const BMCT_STS_BAY_POINTS = [-30, -10, 10, 30].map((lz, i) => ({
  id: `BMCT-STS-0${i + 1}`,
  lx: BMCT_ROAD_AXES.quaysideApronLx,
  lz,
  world: bmctToWorld(BMCT_ROAD_AXES.quaysideApronLx, lz),
}));

/** Check whether local (lx, lz) overlaps any BMCT container block */
export function isLocalPointInBmctBlock(lx: number, lz: number, pad = 0): boolean {
  for (const blk of BMCT_BLOCK_SPECS) {
    for (const b of blk.localBounds) {
      if (
        lx >= b.minLx - pad &&
        lx <= b.maxLx + pad &&
        lz >= b.minLz - pad &&
        lz <= b.maxLz + pad
      ) {
        return true;
      }
    }
  }
  return false;
}
