import { SHARED_RAIL_WAYPOINTS } from '../components/three/base/JnpaBaseMap';
import { BMCT_BLOCK_SPECS, BMCT_ROT_Y, bmctToWorld } from './bmctLayout';

/** Measured scaled dimensions from Step3FleetAndSplines ITV tractor + 40ft trailer geometry */
export const TRUCK_HALF_WIDTH = 0.42;
export const TRUCK_WIDTH = TRUCK_HALF_WIDTH * 2; // 0.84
export const TRUCK_HALF_LENGTH = 1.25;
export const TRUCK_LENGTH = TRUCK_HALF_LENGTH * 2; // 2.50
export const ROAD_CURB_MARGIN = 0.22;

export type ObstacleKind =
  | 'YARD_STACK'
  | 'BMCT_STACK'
  | 'WAREHOUSE'
  | 'BUILDING'
  | 'TANK_FARM'
  | 'RAIL_CORRIDOR'
  | 'QUAY_EDGE';

export interface ObstacleBox {
  id: string;
  kind: ObstacleKind;
  cx: number;
  cz: number;
  halfW: number;
  halfL: number;
  cosR: number;
  sinR: number;
  radius: number;
}

const OBSTACLE_BOXES: ObstacleBox[] = [];
const RAIL_SEGMENTS: { ax: number; az: number; bx: number; bz: number; buffer: number }[] = [];
const ROAD_ENVELOPE_SAMPLES: { x: number; z: number; clearRadius: number }[] = [];
let registryBuilt = false;

function addBox(id: string, kind: ObstacleKind, cx: number, cz: number, halfW: number, halfL: number, rotY = 0) {
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);
  OBSTACLE_BOXES.push({
    id,
    kind,
    cx,
    cz,
    halfW,
    halfL,
    cosR,
    sinR,
    radius: Math.hypot(halfW, halfL),
  });
}

export function ensureObstacleRegistryBuilt() {
  if (registryBuilt) return;
  registryBuilt = true;

  // 1. Open Yard Stack Columns (blocks inner rows only, preserving cross-alleys & Central Ave)
  const colXs = [-0.35, 5.25, 16.05, 21.75];
  const bands = [
    { id: 'BLOCK-A-N', zStart: -69.5, zCount: 11, pitch: 1.62 },
    { id: 'BLOCK-A-S', zStart: -46.2, zCount: 14, pitch: 1.62 },
    { id: 'BLOCK-B', zStart: -17.8, zCount: 19, pitch: 1.62 },
    { id: 'BLOCK-C', zStart: 20.8, zCount: 12, pitch: 1.62 },
    { id: 'BLOCK-D-N', zStart: 46.8, zCount: 13, pitch: 1.62 },
    { id: 'BLOCK-D-S', zStart: 74.4, zCount: 10, pitch: 1.62 },
  ];
  bands.forEach((band) => {
    const span = (band.zCount - 1) * band.pitch + 1.44;
    const midZ = band.zStart + ((band.zCount - 1) * band.pitch) * 0.5;
    colXs.forEach((cx, ci) => {
      addBox(`${band.id}-C${ci}`, 'YARD_STACK', cx, midZ, 1.50, span * 0.5, 0);
    });
  });

  // 2. BMCT 4 Multi-Row High-Density Yard Stack Blocks (derived from single-source bmctLayout)
  BMCT_BLOCK_SPECS.forEach((blk) => {
    blk.localBounds.forEach((bnd, bIdx) => {
      const midLx = (bnd.minLx + bnd.maxLx) * 0.5;
      const midLz = (bnd.minLz + bnd.maxLz) * 0.5;
      const halfW = (bnd.maxLx - bnd.minLx) * 0.5;
      const halfL = (bnd.maxLz - bnd.minLz) * 0.5;
      const [wx, wz] = bmctToWorld(midLx, midLz);
      addBox(`${blk.id}-${bIdx}`, 'BMCT_STACK', wx, wz, halfW, halfL, BMCT_ROT_Y);
    });
  });

  // 3. Five Specialized Warehouses (WH-01..WH-05: building walls + loading platform X>=47.1)
  [-60, -32, -4, 24, 52].forEach((zc, wi) => {
    addBox(`WH-0${wi + 1}`, 'WAREHOUSE', 51.4, zc, 4.3, 8.2, 0);
  });

  // 4. Port Buildings, Tank Farm Dykes & Repositioned Zone 3 Facilities (all strictly outside >=2.5m curb setback)
  addBox('ADMIN-HQ', 'BUILDING', 52.5, 84.0, 5.2, 4.4, 0);
  addBox('Z3-FIRE-STN', 'BUILDING', 84.5, 2.0, 2.8, 2.1, 0);
  addBox('Z3-CUSTOMS-OFC', 'BUILDING', 105.0, -4.5, 3.0, 1.8, 0);
  addBox('Z3-SUBSTATION', 'BUILDING', 117.0, -5.0, 4.6, 2.6, 0);
  addBox('Z3-PUMP-HOUSE', 'BUILDING', 86.5, -30.5, 2.6, 3.4, 0);
  addBox('Z3-METER-SKID', 'BUILDING', 104.2, -60.8, 2.1, 2.1, 0);
  addBox('Z3-DROP-PIT', 'BUILDING', 102.0, -63.4, 1.9, 1.6, 0);
  addBox('Z3-GATEHOUSE', 'BUILDING', 104.8, -19.8, 1.6, 1.4, 0);
  addBox('TANK-DYKE-A', 'TANK_FARM', 98.0, -47.0, 8.8, 9.2, 0);
  addBox('TANK-DYKE-B', 'TANK_FARM', 121.6, -50.8, 12.2, 17.0, 0);
  addBox('TANK-DYKE-C', 'TANK_FARM', 144.7, -51.0, 4.5, 15.5, 0);

  // Hazardous Zone Perimeter check helper uses contoured Zone 3 envelope (unauthorized civilian cars/bikes blocked)
  addBox('ZONE-3-HAZMAT', 'TANK_FARM', 117.5, -45.0, 34.0, 27.5, 0);

  // 4b. ZONE 5 SEZ CFS Sheds, Customs Office & East Export Container Stack Wing
  addBox('SEZ-CFS-01', 'WAREHOUSE', 176.5, -49.5, 6.4, 4.7, 0);
  addBox('SEZ-CFS-02', 'WAREHOUSE', 176.5, -34.5, 6.4, 4.4, 0);
  addBox('SEZ-CUSTOMS-OFC', 'BUILDING', 175.0, -23.0, 5.4, 2.7, 0);
  [-52.5, -43.5, -34.5, -25.5].forEach((sz, idx) => {
    addBox(`SEZ-E${idx + 1}`, 'YARD_STACK', 197.25, sz, 4.6, 1.65, 0);
  });

  // 5. ICD 5-Track Railway Ballast Corridor (ballast half-width 4.8, leaving -6.7 Rail Transfer Lane clear)
  for (let i = 0; i < SHARED_RAIL_WAYPOINTS.length - 1; i++) {
    const a = SHARED_RAIL_WAYPOINTS[i];
    const b = SHARED_RAIL_WAYPOINTS[i + 1];
    RAIL_SEGMENTS.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1], buffer: 4.8 });
  }
}

/** Zero-allocation point/truck collision check against static buildings, stacks & rail corridor */
export function checkTruckObstacleCollision(
  cx: number,
  cz: number,
  dirX: number,
  dirZ: number,
  padExtra = 0.05
): ObstacleBox | null {
  ensureObstacleRegistryBuilt();
  const halfW = TRUCK_HALF_WIDTH + padExtra;
  const halfL = TRUCK_HALF_LENGTH + padExtra;
  const truckR = Math.hypot(halfW, halfL);

  for (let i = 0; i < OBSTACLE_BOXES.length; i++) {
    const ob = OBSTACLE_BOXES[i];
    const dx = cx - ob.cx;
    const dz = cz - ob.cz;
    // Fast broad-phase circle reject
    const maxD = truckR + ob.radius;
    if (dx * dx + dz * dz > maxD * maxD) continue;

    // Project truck footprint onto obstacle local axes
    const localX = Math.abs(dx * ob.cosR - dz * ob.sinR);
    const localZ = Math.abs(dx * ob.sinR + dz * ob.cosR);

    // Conservative OBB radius projection of truck onto obstacle X/Z
    const dotUX = Math.abs(dirZ * ob.cosR + dirX * ob.sinR); // right-vector dot obX
    const dotVX = Math.abs(dirX * ob.cosR - dirZ * ob.sinR); // fwd-vector dot obX
    const dotUZ = Math.abs(dirZ * ob.sinR - dirX * ob.cosR);
    const dotVZ = Math.abs(dirX * ob.sinR + dirZ * ob.cosR);

    const projW = halfW * dotUX + halfL * dotVX;
    const projL = halfW * dotUZ + halfL * dotVZ;

    if (localX < ob.halfW + projW && localZ < ob.halfL + projL) {
      return ob;
    }
  }

  // Check ICD Railway Ballast Buffer (truck must never cross steel track corridor)
  for (let i = 0; i < RAIL_SEGMENTS.length; i++) {
    const seg = RAIL_SEGMENTS[i];
    const vx = seg.bx - seg.ax;
    const vz = seg.bz - seg.az;
    const lenSq = vx * vx + vz * vz;
    if (lenSq < 1e-4) continue;
    const t = Math.max(0, Math.min(1, ((cx - seg.ax) * vx + (cz - seg.az) * vz) / lenSq));
    const px = seg.ax + vx * t;
    const pz = seg.az + vz * t;
    const dist = Math.hypot(cx - px, cz - pz);
    if (dist < seg.buffer + halfW) {
      return {
        id: 'ICD-RAIL-CORRIDOR',
        kind: 'RAIL_CORRIDOR',
        cx: px,
        cz: pz,
        halfW: seg.buffer,
        halfL: seg.buffer,
        cosR: 1,
        sinR: 0,
        radius: seg.buffer,
      };
    }
  }

  return null;
}

export function registerRoadEnvelopeSample(x: number, z: number, roadWidth: number) {
  ROAD_ENVELOPE_SAMPLES.push({
    x,
    z,
    clearRadius: Math.max(0.6, roadWidth * 0.5 + 0.15),
  });
}

export function clearRoadEnvelopeSamples() {
  ROAD_ENVELOPE_SAMPLES.length = 0;
}

/** Used at startup when populating Yard/BMCT container slots so no container sits inside a road envelope */
export function isSlotClearOfRoadEnvelope(slotX: number, slotZ: number): boolean {
  if (ROAD_ENVELOPE_SAMPLES.length === 0) return true;
  const slotPad = 0.25;
  for (let i = 0; i < ROAD_ENVELOPE_SAMPLES.length; i++) {
    const s = ROAD_ENVELOPE_SAMPLES[i];
    const d = Math.hypot(slotX - s.x, slotZ - s.z);
    if (d < s.clearRadius + slotPad) {
      return false;
    }
  }
  return true;
}

/** Hazardous Zone 3 perimeter gate guard: excludes commuter bikes & unauthorized civilian vehicles */
export function isZone3HazmatSpot(wx: number, wz: number, margin = 0): boolean {
  return (
    wx >= 81.5 - margin &&
    wx <= 152.5 + margin &&
    wz >= -74.5 - margin &&
    wz <= -16.8 + margin
  );
}

export function getObstacleRegistryCount(): number {
  ensureObstacleRegistryBuilt();
  return OBSTACLE_BOXES.length + RAIL_SEGMENTS.length;
}
