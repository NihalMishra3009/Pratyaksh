import { useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useShallow } from 'zustand/react/shallow';
import { localToWorldXZ, usePortStore } from '../../../store/usePortStore';
import { BMCT_ROT_Y, bmctToWorld } from '../../../simulation/bmctLayout';
import { buildMergedGeometry, type GeometryPart } from '../../../utils/geoHelpers';
import {
  getContainerTextureSet,
  getShipHullTexture,
  type ContainerBrand,
} from '../../../utils/pbrTextures';
import { SmartGLBModel, usePublicAssetAvailable } from '../SmartGLBModel';
import {
  containerMap,
  ensureLedgerInitialized,
  ledgerCategoryToStoreCategory,
  ledgerVersions,
  resetShipManifestForArrival,
  shippingLineToPbrBrand,
  SHIPPING_LINE_LABEL,
  type ContainerEntity,
} from '../../../simulation/containerLedger';
import { liveShipHandshake, type ShipHandshakeNavState } from '../../../simulation/handshakeState';
import { WEATHER_PRESETS } from '../../../simulation/weatherConfig';
import { NO_OP_RAYCAST } from '../sharedAssets';

const ALL_SHIP_BRANDS: ContainerBrand[] = [
  'tex',
  'cmacgm',
  'maersk',
  'msc',
  'hapag',
  'evergreen',
  'one',
  'reefer',
];

function getShipDeckSlotLocalPos(
  sizeClass: 'BIG' | 'SMALL',
  bay: number,
  row: number,
  tier: number
): [number, number, number] {
  const isSmall = sizeClass === 'SMALL';
  const length = isSmall ? 13.5 : 23.5;
  const beam = isSmall ? 2.6 : 4.0;
  const hullH = isSmall ? 1.25 : 1.75;
  const cols = isSmall ? 3 : 5;
  const colSpacing = isSmall ? (beam - 0.65) / cols : 0.66;
  const startX = -((cols - 1) * colSpacing) / 2;
  const bayZs = isSmall
    ? Array.from({ length: 5 }, (_, b) => -length * 0.25 + b * 1.38)
    : [-9.8, -8.45, -7.1, -2.4, -1.0, 0.4, 1.8, 3.2, 4.6, 6.0, 7.4];

  const bIdx = Math.max(0, Math.min(bayZs.length - 1, bay - 1));
  const rIdx = Math.max(0, Math.min(cols - 1, row - 1));
  const tIdx = Math.max(0, tier - 1);
  return [startX + rIdx * colSpacing, hullH + 0.78 + tIdx * 0.365, bayZs[bIdx]];
}

function toHandshakeNav(navState: ShipNavState, storeStatus: string): ShipHandshakeNavState {
  if (navState === 'DOCKED' && storeStatus === 'BERTHED') return 'BERTHED_READY';
  if (navState === 'DOCKED') return 'DOCKING';
  return navState;
}

const LINE_FOR_VESSEL: Record<string, string> = {
  'V-01': 'MSC',
  'V-02': 'MAERSK',
  'V-03': 'ONE',
  'V-04': 'JNPA',
  'V-05': 'CMA CGM',
  'V-06': 'MAERSK',
};

interface ShipGeos {
  lowerAndBulb: THREE.BufferGeometry;
  upperHull: THREE.BufferGeometry;
  bridgeWhite: THREE.BufferGeometry;
  darkSteel: THREE.BufferGeometry;
  lifeboats: THREE.BufferGeometry;
  nameplates: THREE.BufferGeometry;
  sternWakeGeo: THREE.BufferGeometry;
  radarBar: THREE.BufferGeometry;
  radarY: number;
  radarZ: number;
  length: number;
  beam: number;
  hullHeight: number;
}

const cachedShipGeos: Partial<Record<'BIG' | 'SMALL', ShipGeos>> = {};

function createHullGeometry(length: number, beam: number, height: number, flare = 1.0): THREE.ExtrudeGeometry {
  const halfL = length / 2;
  const halfB = (beam / 2) * flare;

  const shape = new THREE.Shape();
  shape.moveTo(-halfB * 0.72, halfL);
  shape.lineTo(halfB * 0.72, halfL);
  shape.bezierCurveTo(halfB * 0.98, halfL * 0.84, halfB, halfL * 0.58, halfB, halfL * 0.32);
  shape.lineTo(halfB, -halfL * 0.38);
  shape.bezierCurveTo(halfB * 0.96, -halfL * 0.68, halfB * 0.42, -halfL * 0.92, 0, -halfL);
  shape.bezierCurveTo(-halfB * 0.42, -halfL * 0.92, -halfB * 0.96, -halfL * 0.68, -halfB, -halfL * 0.38);
  shape.lineTo(-halfB, halfL * 0.32);
  shape.bezierCurveTo(-halfB, halfL * 0.58, -halfB * 0.98, halfL * 0.84, -halfB * 0.72, halfL);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.08,
    bevelThickness: 0.08,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

export function getSharedShipGeos(sizeClass: 'BIG' | 'SMALL'): ShipGeos {
  const existing = cachedShipGeos[sizeClass];
  if (existing) return existing;

  const isSmall = sizeClass === 'SMALL';
  const length = isSmall ? 13.5 : 23.5;
  const beam = isSmall ? 2.6 : 4.0;
  const hullHeight = isSmall ? 1.25 : 1.75;
  const halfL = length / 2;
  const halfB = beam / 2;

  const lowerHullGeo = createHullGeometry(length, beam, 0.92, 0.94);
  // Multi-station flared naval bow & curved waterline hull matching container ship elevation blueprints
  const rakedBowOverhang = isSmall ? 0.35 : 0.95;
  const flareUpperHull = ((): THREE.BufferGeometry => {
    const segsL = 18;
    const g = createHullGeometry(length, beam, hullHeight, 1.0);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const x = pos.getX(i);
      const yNorm = Math.max(0, Math.min(1, y / Math.max(0.1, hullHeight)));
      // Rake bow forward smoothly with height & flare upper gunwales outward near the bow
      if (z > halfL * 0.35) {
        const bowFactor = (z - halfL * 0.35) / (halfL * 0.65);
        pos.setZ(i, z + yNorm * bowFactor * rakedBowOverhang);
        pos.setX(i, x * (1.0 + yNorm * bowFactor * 0.14));
      } else if (z < -halfL * 0.55) {
        // Taper subtle stern overhang transom cleanly above the propeller cutaway
        const sternFactor = (-halfL * 0.55 - z) / (halfL * 0.45);
        pos.setZ(i, z - yNorm * sternFactor * (isSmall ? 0.18 : 0.42));
      }
    }
    // Guarantee non-collapsed normals after custom bow/stern flare
    g.computeVertexNormals();
    void segsL;
    return g;
  })();

  const bulb = new THREE.SphereGeometry(isSmall ? 0.30 : 0.46, 12, 8);
  const rudderBlade = new THREE.BoxGeometry(0.08, isSmall ? 0.45 : 0.65, isSmall ? 0.35 : 0.55);
  const propHub = new THREE.CylinderGeometry(0.12, 0.12, 0.35, 8);
  const lowerAndBulb = buildMergedGeometry([
    { geo: lowerHullGeo, pos: [0, -0.24, 0] },
    { geo: bulb, pos: [0, 0.16, halfL + (isSmall ? 0.05 : 0.25)], scale: [0.82, 0.86, 2.35] },
    { geo: rudderBlade, pos: [0, 0.02, -halfL + 0.12] },
    { geo: propHub, pos: [0, 0.02, -halfL + 0.55], rot: [Math.PI / 2, 0, 0] },
  ]);
  lowerHullGeo.dispose();
  bulb.dispose();
  rudderBlade.dispose();
  propHub.dispose();

  const upperHull = buildMergedGeometry([{ geo: flareUpperHull, pos: [0, 0.44, 0] }]);
  flareUpperHull.dispose();

  // Superstructure placed ~3/4 aft on BIG container ships so 3 container bays stack cleanly aft over the stern
  const bridgeZ = isSmall ? -halfL * 0.68 : -halfL * 0.42;
  const tier1 = new THREE.BoxGeometry(beam * 0.78, isSmall ? 0.95 : 1.35, isSmall ? 1.85 : 2.35);
  const tier2 = new THREE.BoxGeometry(beam * 0.80, isSmall ? 0.65 : 1.05, isSmall ? 1.45 : 1.85);
  const bridgeWing = new THREE.BoxGeometry(beam * 1.10, isSmall ? 0.42 : 0.48, isSmall ? 1.05 : 1.25);
  const mast = new THREE.CylinderGeometry(0.045, 0.095, isSmall ? 1.2 : 1.45, 6);
  const funnelBand = new THREE.BoxGeometry(0.68, 0.22, 0.88);
  const radarY = hullHeight + 0.5 + (isSmall ? 2.95 : 4.25);
  const radarZ = bridgeZ + 0.12;
  const vsatRadome = new THREE.SphereGeometry(isSmall ? 0.13 : 0.19, 10, 8);
  const liferaftCan = new THREE.CylinderGeometry(0.08, 0.08, isSmall ? 0.24 : 0.34, 8);

  const bridgeWhite = buildMergedGeometry([
    { geo: tier1, pos: [0, hullHeight + 0.5 + (isSmall ? 0.48 : 0.68), bridgeZ - 0.12] },
    { geo: tier2, pos: [0, hullHeight + 0.5 + (isSmall ? 1.25 : 1.82), bridgeZ + 0.04] },
    { geo: bridgeWing, pos: [0, hullHeight + 0.5 + (isSmall ? 1.75 : 2.58), bridgeZ + 0.14] },
    { geo: mast, pos: [0, hullHeight + 0.5 + (isSmall ? 2.55 : 3.62), bridgeZ + 0.12] },
    { geo: funnelBand, pos: [0, hullHeight + 0.5 + (isSmall ? 2.38 : 3.35), bridgeZ - 0.92] },
    // Dual white satellite VSAT radomes + bridge-wing life-raft canisters
    { geo: vsatRadome, pos: [-beam * 0.24, hullHeight + 0.5 + (isSmall ? 2.08 : 2.94), bridgeZ + 0.18] },
    { geo: vsatRadome, pos: [beam * 0.24, hullHeight + 0.5 + (isSmall ? 2.08 : 2.94), bridgeZ + 0.18] },
    { geo: liferaftCan, pos: [-halfB * 0.86, hullHeight + 0.5 + (isSmall ? 1.15 : 1.55), bridgeZ + 0.28], rot: [Math.PI / 2, 0, 0] },
    { geo: liferaftCan, pos: [halfB * 0.86, hullHeight + 0.5 + (isSmall ? 1.15 : 1.55), bridgeZ + 0.28], rot: [Math.PI / 2, 0, 0] },
  ]);
  tier1.dispose();
  tier2.dispose();
  bridgeWing.dispose();
  mast.dispose();
  funnelBand.dispose();
  vsatRadome.dispose();
  liferaftCan.dispose();

  const deck = new THREE.BoxGeometry(beam * 0.90, 0.10, length * 0.84);
  const coaming = new THREE.BoxGeometry(beam * 0.84, 0.20, length * 0.72);
  const fc = new THREE.BoxGeometry(beam * 0.62, 0.34, length * 0.14);
  const breakwaterLeft = new THREE.BoxGeometry(beam * 0.44, 0.36, 0.12);
  const winch = new THREE.CylinderGeometry(0.11, 0.11, 0.44, 6);
  const lash = new THREE.BoxGeometry(beam * 0.88, 0.56, 0.11);
  const glassFront = new THREE.BoxGeometry(beam * 0.86, 0.25, 0.08);
  const glassWrap = new THREE.BoxGeometry(beam * 1.12, 0.23, 0.92);
  const lowerWindows = new THREE.BoxGeometry(beam * 0.82, 0.12, 1.7);
  const funnel = new THREE.BoxGeometry(0.66, isSmall ? 1.05 : 1.32, 0.86);
  const foreMast = new THREE.CylinderGeometry(0.035, 0.06, isSmall ? 1.25 : 1.55, 5);
  const anchorFluke = new THREE.BoxGeometry(0.10, isSmall ? 0.28 : 0.42, isSmall ? 0.22 : 0.34);
  const manifoldPipe = new THREE.CylinderGeometry(0.05, 0.05, isSmall ? 2.6 : 1.4, 6);
  const darkParts: GeometryPart[] = [
    { geo: deck, pos: [0, hullHeight + 0.48, -0.3] },
    { geo: coaming, pos: [0, hullHeight + 0.60, -0.1] },
    { geo: fc, pos: [0, hullHeight + 0.66, halfL * 0.79] },
    { geo: breakwaterLeft, pos: [-beam * 0.19, hullHeight + 0.86, halfL * 0.68], rot: [0, 0.42, 0] },
    { geo: breakwaterLeft, pos: [beam * 0.19, hullHeight + 0.86, halfL * 0.68], rot: [0, -0.42, 0] },
    { geo: foreMast, pos: [0, hullHeight + 1.42, halfL * 0.86] },
    { geo: winch, pos: [-beam * 0.16, hullHeight + 0.86, halfL * 0.78], rot: [0, 0, Math.PI / 2] },
    { geo: winch, pos: [beam * 0.16, hullHeight + 0.86, halfL * 0.78], rot: [0, 0, Math.PI / 2] },
    { geo: anchorFluke, pos: [-halfB * 0.86, hullHeight * 0.85, halfL * 0.76], rot: [0.35, 0, -0.15] },
    { geo: anchorFluke, pos: [halfB * 0.86, hullHeight * 0.85, halfL * 0.76], rot: [0.35, 0, 0.15] },
    { geo: manifoldPipe, pos: [-beam * 0.18, hullHeight + 0.74, halfL * 0.1], rot: [Math.PI / 2, 0, 0] },
    { geo: manifoldPipe, pos: [beam * 0.18, hullHeight + 0.74, halfL * 0.1], rot: [Math.PI / 2, 0, 0] },
    { geo: glassFront, pos: [0, hullHeight + 0.5 + (isSmall ? 1.75 : 2.58), bridgeZ + 0.77] },
    { geo: glassWrap, pos: [0, hullHeight + 0.5 + (isSmall ? 1.75 : 2.58), bridgeZ + 0.14] },
    { geo: lowerWindows, pos: [0, hullHeight + 0.5 + (isSmall ? 1.25 : 1.85), bridgeZ + 0.08] },
    { geo: funnel, pos: [0, hullHeight + 0.5 + (isSmall ? 2.15 : 3.05), bridgeZ - 0.92] },
  ];
  // Vertical lashing bridges between forward & aft container bays
  (isSmall ? [-0.14, 0.12] : [-0.82, -0.64, -0.22, -0.02, 0.18, 0.38, 0.56]).forEach((lf) => {
    darkParts.push({ geo: lash, pos: [0, hullHeight + 0.98, halfL * lf] });
  });
  const darkSteel = buildMergedGeometry(darkParts);
  deck.dispose();
  coaming.dispose();
  fc.dispose();
  breakwaterLeft.dispose();
  foreMast.dispose();
  winch.dispose();
  anchorFluke.dispose();
  manifoldPipe.dispose();
  lash.dispose();
  glassFront.dispose();
  glassWrap.dispose();
  lowerWindows.dispose();
  funnel.dispose();

  const lb = new THREE.CapsuleGeometry(isSmall ? 0.13 : 0.18, isSmall ? 0.55 : 0.82, 6, 8);
  const lifeboats = buildMergedGeometry([
    { geo: lb, pos: [-halfB * 0.82, hullHeight + (isSmall ? 1.25 : 1.55), bridgeZ - 0.22], rot: [Math.PI / 2, 0, 0] },
    { geo: lb, pos: [halfB * 0.82, hullHeight + (isSmall ? 1.25 : 1.55), bridgeZ - 0.22], rot: [Math.PI / 2, 0, 0] },
  ]);
  lb.dispose();

  const np = new THREE.PlaneGeometry(length * 0.58, hullHeight * 0.84);
  const nameplates = buildMergedGeometry([
    { geo: np, pos: [halfB + 0.04, hullHeight * 0.72, 0.4], rot: [0, Math.PI / 2, 0] },
    { geo: np, pos: [-halfB - 0.04, hullHeight * 0.72, 0.4], rot: [0, -Math.PI / 2, 0] },
  ]);
  np.dispose();

  // Combined V-bow spray (+halfL along +Z) + widening stern prop wash (-halfL..astern along -Z), hidden when stationary
  const sternWakeGeo = new THREE.PlaneGeometry(beam * 1.48, length * 1.95, 6, 12);
  sternWakeGeo.rotateX(-Math.PI / 2);
  sternWakeGeo.translate(0, 0.04, -length * 0.22);

  const xBand = new THREE.BoxGeometry(isSmall ? 0.58 : 0.92, 0.07, 0.10);
  const sBand = new THREE.BoxGeometry(isSmall ? 0.42 : 0.66, 0.06, 0.08);
  const radarBar = buildMergedGeometry([
    { geo: xBand, pos: [0, 0, 0] },
    { geo: sBand, pos: [0, 0.16, 0], rot: [0, 1.05, 0] },
  ]);
  xBand.dispose();
  sBand.dispose();

  const out: ShipGeos = {
    lowerAndBulb,
    upperHull,
    bridgeWhite,
    darkSteel,
    lifeboats,
    nameplates,
    sternWakeGeo,
    radarBar,
    radarY,
    radarZ,
    length,
    beam,
    hullHeight,
  };
  cachedShipGeos[sizeClass] = out;
  return out;
}

export type ShipNavState =
  | 'APPROACHING'
  | 'ALIGNING'
  | 'DOCKING'
  | 'DOCKED'
  | 'UNDOCKING'
  | 'DEPARTING';

export const liveVesselPoses = new Map<
  string,
  { x: number; y: number; z: number; rotY: number; roll: number; moving?: boolean; speedNorm?: number; navState?: ShipNavState }
>();

// 3-Lane Traffic Separation Scheme (TSS): Inbound (-168), Outbound (-225), Coastal Feeder (-148 — strictly seaward of BMCT!)
const CHANNEL_CRUISERS = [
  { id: 'CH-01', name: 'MV ARABIAN MARINER', sizeClass: 'BIG' as const, tssX: -175, dir: -1, phase: 0.22, speed: 0.0014 },
  { id: 'CH-02', name: 'MV KONKAN TRADER', sizeClass: 'BIG' as const, tssX: -225, dir: 1, phase: 0.68, speed: 0.0013 },
  { id: 'CH-03', name: 'MV MUMBAI COASTAL', sizeClass: 'SMALL' as const, tssX: -148, dir: -1, phase: 0.48, speed: 0.0017 },
];

const BMCT_BERTH_SHIPS = [-20, 20].map((lz, idx) => {
  const [x, z] = bmctToWorld(-30.5, lz);
  return {
    id: `BMCT-V${idx + 1}`,
    name: idx === 0 ? 'MV BMCT PIONEER' : 'MV ARABIAN TITAN',
    sizeClass: 'BIG' as const,
    x,
    z,
    rotY: BMCT_ROT_Y,
  };
});

export const EXTRA_SHIPS_INFO: Record<
  string,
  {
    name: string;
    sizeClass: 'BIG' | 'SMALL';
    cargoCategory: string;
    berthLabel: string;
    teu: number;
    unloadedPct: number;
    status: string;
  }
> = {
  'CH-01': {
    name: 'MV ARABIAN MARINER',
    sizeClass: 'BIG',
    cargoCategory: 'General Dry',
    berthLabel: 'Mumbai Harbour Main Channel (Northbound)',
    teu: 195,
    unloadedPct: 0,
    status: 'IN TRANSIT',
  },
  'CH-02': {
    name: 'MV KONKAN TRADER',
    sizeClass: 'BIG',
    cargoCategory: 'Export / Import CFS',
    berthLabel: 'Mumbai Harbour Main Channel (Southbound)',
    teu: 175,
    unloadedPct: 100,
    status: 'OUTBOUND',
  },
  'CH-03': {
    name: 'MV MUMBAI COASTAL',
    sizeClass: 'SMALL',
    cargoCategory: 'General Customs LCL',
    berthLabel: 'Elephanta Approach Fairway',
    teu: 64,
    unloadedPct: 0,
    status: 'APPROACHING',
  },
  'BMCT-V1': {
    name: 'MV BMCT PIONEER',
    sizeClass: 'BIG',
    cargoCategory: 'General Dry',
    berthLabel: 'BMCT-A · North Deep Berth',
    teu: 240,
    unloadedPct: 68,
    status: 'UNLOADING',
  },
  'BMCT-V2': {
    name: 'MV ARABIAN TITAN',
    sizeClass: 'BIG',
    cargoCategory: 'Reefer / Cold-Chain',
    berthLabel: 'BMCT-B · South Deep Berth',
    teu: 220,
    unloadedPct: 45,
    status: 'LOADING / UNLOADING',
  },
};

function ChannelTrafficDriver() {
  const cruiserUsRef = useRef<number[]>(CHANNEL_CRUISERS.map((c) => c.phase));
  const simTimeRef = useRef(0);

  useFrame((_, rawDelta) => {
    const { simPaused, simSpeed, weatherMode, weatherAffectsOps } = usePortStore.getState();
    const wPreset = WEATHER_PRESETS[weatherMode];
    const baseDt = simPaused ? 0 : Math.min(rawDelta, 0.05) * simSpeed;
    const dt = baseDt * (weatherAffectsOps ? wPreset.shipSpeedMult : 1);
    simTimeRef.current += baseDt * wPreset.waveSpeedMult;
    const t = simTimeRef.current;
    const us = cruiserUsRef.current;
    const swellAmp = weatherAffectsOps ? wPreset.swellRollRad : wPreset.swellRollRad * 0.42;

    for (let i = 0; i < CHANNEL_CRUISERS.length; i++) {
      const ch = CHANNEL_CRUISERS[i];
      // Predict current position along dedicated straight deep-water TSS corridor Z in [-950..+950]
      const zCur = -950 + us[i] * 1900;
      const fwdZ = ch.dir;
      let headwayThrottle = 1.0;

      for (const [otherId, op] of liveVesselPoses.entries()) {
        if (otherId === ch.id || op.navState === 'DOCKED') continue;
        const dx = op.x - ch.tssX;
        const dz = op.z - zCur;
        const dist = Math.hypot(dx, dz);
        const fwdProj = dz * fwdZ;
        if (dist < 46 && fwdProj > 0 && Math.abs(dx) < 20) {
          headwayThrottle = dist < 24 ? 0.05 : Math.min(headwayThrottle, (dist - 24) / 22);
        }
      }

      us[i] = (us[i] + dt * ch.speed * ch.dir * headwayThrottle) % 1;
      if (us[i] < 0) us[i] += 1;
      const zNew = -950 + us[i] * 1900;

      liveVesselPoses.set(ch.id, {
        x: ch.tssX,
        y: -0.35 + Math.sin(t * 0.72 + i * 2.1) * 0.045 * wPreset.waveDistortion,
        z: zNew,
        rotY: ch.dir > 0 ? 0 : Math.PI,
        roll: Math.sin(t * 0.55 + i) * (0.005 + swellAmp),
        moving: headwayThrottle > 0.1,
        speedNorm: headwayThrottle,
        navState: 'APPROACHING',
      });
    }
    for (let j = 0; j < BMCT_BERTH_SHIPS.length; j++) {
      const bs = BMCT_BERTH_SHIPS[j];
      liveVesselPoses.set(bs.id, {
        x: bs.x,
        y: -0.35 + Math.sin(t * 0.9 + j * 1.8) * 0.016 * wPreset.waveDistortion,
        z: bs.z,
        rotY: bs.rotY,
        roll: Math.sin(t * 0.7 + j) * (0.0016 + swellAmp * 0.3),
        moving: false,
        speedNorm: 0,
        navState: 'DOCKED',
      });
      liveShipHandshake.set(bs.id, {
        shipId: bs.id,
        dockId: 'DOCK-BMCT',
        navState: 'BERTHED_READY',
        sizeClass: bs.sizeClass,
        cargoCategory: j === 0 ? 'General Dry' : 'Reefer / Cold-Chain',
        x: bs.x,
        y: -0.35,
        z: bs.z,
        rotY: bs.rotY,
        roll: 0,
        moving: false,
        speedNorm: 0,
      });
    }
  });

  return null;
}

const _deckObj = new THREE.Object3D();
const _shipObj = new THREE.Object3D();
const _approachPt = new THREE.Vector3();

function ShipDeckContainerPool({
  vesselsMeta,
}: {
  vesselIds: string[];
  vesselsMeta: { id: string; sizeClass: 'BIG' | 'SMALL' }[];
}) {
  const sizeByShip = useMemo(() => {
    const m = new Map<string, 'BIG' | 'SMALL'>();
    vesselsMeta.forEach((v) => m.set(v.id, v.sizeClass));
    return m;
  }, [vesselsMeta]);

  return (
    <group>
      {ALL_SHIP_BRANDS.map((brand) => (
        <DeckBrandInstanced key={brand} brand={brand} sizeByShip={sizeByShip} />
      ))}
    </group>
  );
}

interface LiveDeckEntry {
  c: ContainerEntity;
  lx: number;
  ly: number;
  lz: number;
}

function DeckBrandInstanced({
  brand,
  sizeByShip,
}: {
  brand: ContainerBrand;
  sizeByShip: Map<string, 'BIG' | 'SMALL'>;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const pbr = useMemo(() => getContainerTextureSet(brand), [brand]);
  const entriesRef = useRef<LiveDeckEntry[]>([]);
  const lastLedgerVerRef = useRef(-1);

  useFrame(() => {
    const inst = meshRef.current;
    if (!inst) return;
    ensureLedgerInitialized();

    if (lastLedgerVerRef.current !== ledgerVersions.ships) {
      lastLedgerVerRef.current = ledgerVersions.ships;
      const next: LiveDeckEntry[] = [];
      for (const c of containerMap.values()) {
        if (c.state !== 'ON_SHIP' || !c.location.shipId) continue;
        if (shippingLineToPbrBrand(c.shippingLine) !== brand) continue;
        const sizeClass = sizeByShip.get(c.location.shipId) ?? 'BIG';
        const [lx, ly, lz] = getShipDeckSlotLocalPos(
          sizeClass,
          c.location.bay ?? 1,
          c.location.row ?? 1,
          c.location.tier ?? 1
        );
        next.push({ c, lx, ly, lz });
      }
      entriesRef.current = next;
    }

    const entries = entriesRef.current;
    const renderCount = Math.min(entries.length, 620);
    inst.count = renderCount;

    for (let i = 0; i < renderCount; i++) {
      const { c, lx, ly, lz } = entries[i];
      const pose = liveVesselPoses.get(c.location.shipId!);
      if (!pose) continue;

      const cosR = Math.cos(pose.rotY);
      const sinR = Math.sin(pose.rotY);
      const wx = pose.x + lx * cosR + lz * sinR;
      const wz = pose.z - lx * sinR + lz * cosR;
      _deckObj.position.set(wx, pose.y + ly, wz);
      _deckObj.rotation.set(0, pose.rotY, 0);
      _deckObj.scale.setScalar(1);
      _deckObj.updateMatrix();
      inst.setMatrixAt(i, _deckObj.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (!inst.boundingSphere || inst.boundingSphere.radius < 1500) {
      inst.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2500);
    }
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, 620]}
      castShadow
      receiveShadow
      frustumCulled={false}
      onClick={(e) => {
        if (e.instanceId === undefined) return;
        const entry = entriesRef.current[e.instanceId];
        if (!entry) return;
        e.stopPropagation();
        const { c, lx, ly, lz } = entry;
        const shipId = c.location.shipId!;
        const pose = liveVesselPoses.get(shipId);
        const cosR = Math.cos(pose?.rotY ?? 0);
        const sinR = Math.sin(pose?.rotY ?? 0);
        const wx = (pose?.x ?? 0) + lx * cosR + lz * sinR;
        const wz = (pose?.z ?? 0) - lx * sinR + lz * cosR;
        const wy = (pose?.y ?? -0.35) + ly;

        const store = usePortStore.getState();
        const v = store.vessels.find((item) => item.id === shipId);
        const ex = EXTRA_SHIPS_INFO[shipId];
        const shipName = v?.name ?? ex?.name ?? shipId;

        store.selectContainer({
          id: c.id,
          isoNumber: c.id,
          brand,
          brandLabel: SHIPPING_LINE_LABEL[c.shippingLine],
          colorHex: c.colorHex,
          sizeType: "40' High-Cube",
          category: ledgerCategoryToStoreCategory(c.category),
          contents: c.cargoDescription,
          grossWeightMt: `${c.weightMT.toFixed(1)} MT`,
          sealId: c.sealId,
          carrierKind: 'ship',
          carrierId: shipId,
          locationText: `Aboard ${shipName} · Bay ${String(c.location.bay ?? 1).padStart(2, '0')} · Row ${c.location.row ?? 1} · Tier ${c.location.tier ?? 1}`,
          worldPos: [wx, wy, wz],
          rotY: pose?.rotY ?? 0,
        });
      }}
    >
      <boxGeometry args={[0.52, 0.34, 1.24]} />
      <meshStandardMaterial
        map={pbr.map}
        bumpMap={pbr.bumpMap}
        bumpScale={0.14}
        roughnessMap={pbr.roughnessMap}
        roughness={0.62}
        metalness={0.28}
      />
    </instancedMesh>
  );
}

const STERN_WAKE_VERTEX = /* glsl */ `
  attribute float aWakeAlpha;
  varying vec2 vUv;
  varying float vWakeAlpha;
  void main() {
    vUv = uv;
    vWakeAlpha = aWakeAlpha;
    vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const STERN_WAKE_FRAGMENT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying float vWakeAlpha;
  void main() {
    if (vWakeAlpha <= 0.01) discard;
    // vUv.y = 0 at bow (+0.75L), ~0.55 at stern transom, 1.0 far aft
    float along = clamp(vUv.y, 0.0, 1.0);
    float centerDist = abs(vUv.x - 0.5) * 2.0;

    // 1. Crisp V-shaped bow wave fanning aft from bow tip (along 0.04..0.42)
    float bowProgress = clamp((along - 0.03) / 0.38, 0.0, 1.0);
    float bowVWidth = mix(0.08, 0.72, bowProgress);
    float bowEdge = smoothstep(bowVWidth - 0.14, bowVWidth, centerDist) * (1.0 - smoothstep(bowVWidth, bowVWidth + 0.12, centerDist));
    float bowMask = bowEdge * smoothstep(0.02, 0.12, along) * (1.0 - smoothstep(0.28, 0.46, along));

    // 2. Widening turbulent propeller wake strictly aft of stern (along 0.52..1.0)
    float aftProgress = clamp((along - 0.52) / 0.48, 0.0, 1.0);
    float sternHalfWidth = mix(0.22, 0.92, aftProgress);
    float radialMask = 1.0 - smoothstep(sternHalfWidth * 0.25, sternHalfWidth, centerDist);
    float axialMask = smoothstep(0.50, 0.60, along) * (1.0 - smoothstep(0.76, 1.0, along));
    float ripple = sin(along * 34.0 - uTime * 5.2 + centerDist * 5.0) * 0.5 + 0.5;

    float alpha = (bowMask * 0.34 + radialMask * axialMask * (0.14 + 0.26 * ripple)) * vWakeAlpha;
    gl_FragColor = vec4(0.88, 0.96, 1.0, alpha);
  }
`;

/** Instanced procedural hulls, bridges, stern wakes & radars grouped by sizeClass */
function SizeClassInstancedHulls({
  sizeClass,
  vesselIds,
  onSelectShip,
}: {
  sizeClass: 'BIG' | 'SMALL';
  vesselIds: string[];
  onSelectShip: (vesselId: string) => void;
}) {
  const geos = useMemo(() => getSharedShipGeos(sizeClass), [sizeClass]);
  const sternWakeRef = useRef<THREE.InstancedMesh>(null);
  const lowRef = useRef<THREE.InstancedMesh>(null);
  const upRef = useRef<THREE.InstancedMesh>(null);
  const bridgeRef = useRef<THREE.InstancedMesh>(null);
  const darkRef = useRef<THREE.InstancedMesh>(null);
  const boatRef = useRef<THREE.InstancedMesh>(null);
  const radarRef = useRef<THREE.InstancedMesh>(null);

  const wakeAlphas = useMemo(() => new Float32Array(Math.max(1, vesselIds.length)), [vesselIds.length]);
  const wakeAttr = useMemo(() => new THREE.InstancedBufferAttribute(wakeAlphas, 1), [wakeAlphas]);
  const wakeUniforms = useMemo(() => ({ uTime: { value: 0 } }), []);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    const camX = state.camera.position.x;
    const camZ = state.camera.position.z;
    wakeUniforms.uTime.value = t;

    for (let i = 0; i < vesselIds.length; i++) {
      const id = vesselIds[i];
      const pose = liveVesselPoses.get(id);
      if (!pose) continue;

      _shipObj.position.set(pose.x, pose.y, pose.z);
      _shipObj.rotation.set(0, pose.rotY, pose.roll);
      _shipObj.scale.setScalar(1);
      _shipObj.updateMatrix();

      lowRef.current?.setMatrixAt(i, _shipObj.matrix);
      upRef.current?.setMatrixAt(i, _shipObj.matrix);
      bridgeRef.current?.setMatrixAt(i, _shipObj.matrix);
      darkRef.current?.setMatrixAt(i, _shipObj.matrix);
      boatRef.current?.setMatrixAt(i, _shipObj.matrix);

      // Wake ONLY when moving forward (speedNorm > 0.05); strictly 0 when docking/docked
      const targetAlpha = pose.speedNorm !== undefined && pose.speedNorm > 0.05 ? pose.speedNorm : 0.0;
      wakeAlphas[i] = THREE.MathUtils.damp(wakeAlphas[i], targetAlpha, 3.0, dt);
      if (wakeAlphas[i] <= 0.01) {
        _shipObj.scale.setScalar(0);
      } else {
        _shipObj.position.set(pose.x, -0.34, pose.z);
        _shipObj.rotation.set(0, pose.rotY, 0);
        _shipObj.scale.setScalar(1);
      }
      _shipObj.updateMatrix();
      sternWakeRef.current?.setMatrixAt(i, _shipObj.matrix);

      // Rotating radar bar on mast (Distance LOD: skip animation spin > 280m from camera)
      const c = Math.cos(pose.rotY);
      const sn = Math.sin(pose.rotY);
      const rx = pose.x + geos.radarZ * sn;
      const rz = pose.z + geos.radarZ * c;
      const dxCam = rx - camX;
      const dzCam = rz - camZ;
      const spin = dxCam * dxCam + dzCam * dzCam <= 78400 ? t * 2.4 + i : 0;
      _shipObj.position.set(rx, pose.y + geos.radarY, rz);
      _shipObj.rotation.set(0, pose.rotY + spin, pose.roll);
      _shipObj.scale.setScalar(1);
      _shipObj.updateMatrix();
      radarRef.current?.setMatrixAt(i, _shipObj.matrix);
    }

    wakeAttr.needsUpdate = true;

    [sternWakeRef, lowRef, upRef, bridgeRef, darkRef, boatRef, radarRef].forEach((r) => {
      if (r.current) {
        r.current.instanceMatrix.needsUpdate = true;
        if (!r.current.boundingSphere || r.current.boundingSphere.radius < 1500) {
          r.current.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2500);
        }
      }
    });
  });

  if (vesselIds.length === 0) return null;

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.instanceId !== undefined && vesselIds[e.instanceId]) {
      onSelectShip(vesselIds[e.instanceId]);
    }
  };

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.instanceId !== undefined && vesselIds[e.instanceId]) {
      document.body.style.cursor = 'pointer';
      usePortStore.getState().setHoveredShip({
        shipId: vesselIds[e.instanceId],
        x: e.nativeEvent.clientX,
        y: e.nativeEvent.clientY,
      });
    }
  };

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (e.instanceId !== undefined && vesselIds[e.instanceId]) {
      usePortStore.getState().setHoveredShip({
        shipId: vesselIds[e.instanceId],
        x: e.nativeEvent.clientX,
        y: e.nativeEvent.clientY,
      });
    }
  };

  const handlePointerOut = () => {
    document.body.style.cursor = 'auto';
    usePortStore.getState().setHoveredShip(null);
  };

  return (
    <group>
      <instancedMesh ref={sternWakeRef} args={[undefined, undefined, vesselIds.length]} frustumCulled={false} raycast={NO_OP_RAYCAST}>
        <primitive object={geos.sternWakeGeo} attach="geometry">
          <primitive object={wakeAttr} attach="attributes-aWakeAlpha" />
        </primitive>
        <shaderMaterial
          vertexShader={STERN_WAKE_VERTEX}
          fragmentShader={STERN_WAKE_FRAGMENT}
          uniforms={wakeUniforms}
          transparent
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-2}
        />
      </instancedMesh>
      <instancedMesh
        ref={lowRef}
        geometry={geos.lowerAndBulb}
        args={[undefined, undefined, vesselIds.length]}
        frustumCulled={false}
        onClick={handleClick}
        onPointerOver={handlePointerOver}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
      >
        <meshStandardMaterial color="#9E2B25" roughness={0.58} metalness={0.22} />
      </instancedMesh>
      <instancedMesh
        ref={upRef}
        geometry={geos.upperHull}
        args={[undefined, undefined, vesselIds.length]}
        castShadow
        receiveShadow
        frustumCulled={false}
        onClick={handleClick}
        onPointerOver={handlePointerOver}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
      >
        <meshStandardMaterial color="#12314F" roughness={0.52} metalness={0.26} />
      </instancedMesh>
      <instancedMesh
        ref={bridgeRef}
        geometry={geos.bridgeWhite}
        args={[undefined, undefined, vesselIds.length]}
        castShadow
        receiveShadow
        frustumCulled={false}
        onClick={handleClick}
        onPointerOver={handlePointerOver}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
      >
        <meshStandardMaterial color="#F1F5F9" roughness={0.48} metalness={0.14} />
      </instancedMesh>
      <instancedMesh
        ref={darkRef}
        geometry={geos.darkSteel}
        args={[undefined, undefined, vesselIds.length]}
        frustumCulled={false}
        onClick={handleClick}
        onPointerOver={handlePointerOver}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
      >
        <meshStandardMaterial color="#273649" roughness={0.45} metalness={0.42} />
      </instancedMesh>
      <instancedMesh
        ref={boatRef}
        geometry={geos.lifeboats}
        args={[undefined, undefined, vesselIds.length]}
        frustumCulled={false}
        onClick={handleClick}
        onPointerOver={handlePointerOver}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
      >
        <meshStandardMaterial color="#EA580C" roughness={0.45} />
      </instancedMesh>
      <instancedMesh
        ref={radarRef}
        geometry={geos.radarBar}
        args={[undefined, undefined, vesselIds.length]}
        frustumCulled={false}
        onClick={handleClick}
        onPointerOver={handlePointerOver}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
      >
        <meshStandardMaterial color="#E2E8F0" metalness={0.5} roughness={0.35} />
      </instancedMesh>
    </group>
  );
}

// Procedural hull bow & bulbous bow strictly point along local +Z
const MODEL_YAW_OFFSET = 0;
// Strict open-water deep channel X boundary (well west of all piers & BMCT)
const OPEN_WATER_CHANNEL_X = -125;

const _shipQuatTarget = new THREE.Quaternion();
const _shipUpAxis = new THREE.Vector3(0, 1, 0);
const _shipEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _shipTan = new THREE.Vector3();

/**
 * Water-only maritime navigation with zero land clipping & zero U-turns:
 * - APPROACHING: wide open-water CatmullRomCurve3 to parallel berth staging point (~1.6x beam seaward)
 * - DOCKING: tug-assisted slow lateral glide from staging point into exact berth (parallel 0 deg)
 * - DOCKED: locked (x, z, rotY) with subtle vertical buoyancy
 * - UNDOCKING -> DEPARTING: lateral tug push-off to staging, then smooth forward curve to opposite open-sea exit
 */
function VesselMotionAndNameplate({
  id,
  name,
  shippingLine,
  sizeClass,
  initialX,
  initialZ,
  initialRotY,
  initialStatus,
  seed,
  useGlb,
  onSelectShip,
}: {
  id: string;
  name: string;
  shippingLine?: string;
  sizeClass: 'BIG' | 'SMALL';
  initialX: number;
  initialZ: number;
  initialRotY: number;
  initialStatus: 'ANCHORED' | 'BERTHED' | 'ARRIVING' | 'DEPARTING';
  seed: number;
  useGlb: boolean;
  onSelectShip: (vesselId: string) => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const curPos = useRef({ x: initialX, z: initialZ, rotY: initialRotY });
  const curQuat = useRef(new THREE.Quaternion().setFromAxisAngle(_shipUpAxis, initialRotY));
  const navStateRef = useRef<ShipNavState>(initialStatus === 'BERTHED' ? 'DOCKED' : 'APPROACHING');
  const targetGoalRef = useRef<{ x: number; z: number; status: 'ANCHORED' | 'BERTHED' | 'ARRIVING' | 'DEPARTING' }>({
    x: initialX,
    z: initialZ,
    status: initialStatus,
  });

  // At t=0, already-docked ships stay moored; any ARRIVING ship glides smoothly down the deep-water channel
  const initialArrivalPlan = useMemo(() => {
    if (initialStatus !== 'ARRIVING') return null;
    const curve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(initialX, 0, initialZ),
        new THREE.Vector3(Math.min(OPEN_WATER_CHANNEL_X, initialX - 8), 0, initialZ + 45),
        new THREE.Vector3(Math.min(-112, initialX), 0, initialZ + 95),
        new THREE.Vector3(Math.min(-96, initialX + 14), 0, initialZ + 135),
      ],
      false,
      'centripetal',
      0.5
    );
    return curve;
  }, [initialStatus, initialX, initialZ]);

  const berthPlanRef = useRef<{
    curve: THREE.CatmullRomCurve3 | null;
    progress: number;
    speed: number;
    stagingX: number;
    stagingZ: number;
    berthX: number;
    berthZ: number;
    berthRotY: number;
    lateralProgress: number;
    mode: 'IDLE' | 'ARRIVE_CURVE' | 'BERTH_CURVE_TO_STAGING' | 'TUG_DOCK' | 'TUG_UNDOCK' | 'DEPART_CURVE';
  }>({
    curve: initialArrivalPlan,
    progress: initialArrivalPlan ? 0 : 1,
    speed: 0.018,
    stagingX: initialX,
    stagingZ: initialZ,
    berthX: initialX,
    berthZ: initialZ,
    berthRotY: initialRotY,
    lateralProgress: 1,
    mode: initialArrivalPlan ? 'ARRIVE_CURVE' : 'IDLE',
  });

  if (!liveVesselPoses.has(id)) {
    liveVesselPoses.set(id, {
      x: initialX,
      y: -0.35,
      z: initialZ,
      rotY: initialRotY,
      roll: 0,
      moving: initialStatus === 'ARRIVING',
      speedNorm: initialStatus === 'ARRIVING' ? 0.65 : 0,
      navState: initialStatus === 'BERTHED' ? 'DOCKED' : 'APPROACHING',
    });
  }
  const geos = useMemo(() => getSharedShipGeos(sizeClass), [sizeClass]);

  const lineName =
    shippingLine || LINE_FOR_VESSEL[id] || (sizeClass === 'BIG' ? 'MSC' : 'MAERSK');
  const hullPbr = useMemo(() => getShipHullTexture(name, lineName), [name, lineName]);
  const shipSimTimeRef = useRef(0);

  useFrame((_, rawDelta) => {
    const storeState = usePortStore.getState();
    const wPreset = WEATHER_PRESETS[storeState.weatherMode];
    const baseDt = storeState.simPaused ? 0 : Math.min(rawDelta, 0.05) * storeState.simSpeed;
    const dt = baseDt * (storeState.weatherAffectsOps ? wPreset.shipSpeedMult : 1);
    const dockHold = storeState.weatherAffectsOps && wPreset.dockHold;
    shipSimTimeRef.current += baseDt * wPreset.waveSpeedMult;
    const t = shipSimTimeRef.current;
    const v = storeState.vessels.find((item) => item.id === id);
    if (!v) return;

    const stagingDist = geos.beam * 1.6;

    // Detect voyage / berth transition
    if (
      Math.hypot(v.x - targetGoalRef.current.x, v.z - targetGoalRef.current.z) > 4.0 ||
      v.status !== targetGoalRef.current.status
    ) {
      targetGoalRef.current.x = v.x;
      targetGoalRef.current.z = v.z;
      targetGoalRef.current.status = v.status;

      const startX = curPos.current.x;
      const startZ = curPos.current.z;

      if (v.status === 'DEPARTING') {
        // 1) Tug push-off laterally seaward (> beam/2 + 3.0m), 2) bypass BMCT/BPCL strictly via Z<=84 or X<=-165 into Outbound TSS (-225)
        const safeOffset = Math.max(stagingDist, geos.beam * 0.65 + 3.2);
        const [stX, stZ] = localToWorldXZ(startX, startZ, curPos.current.rotY, -safeOffset, 0);
        const fwdX = Math.sin(curPos.current.rotY);
        const fwdZ = Math.cos(curPos.current.rotY);
        const nearBmctNorth = stZ >= 42;
        const p1X = nearBmctNorth ? Math.min(-78, stX - 24) : Math.min(-115, stX + fwdX * 28 - 32);
        const p1Z = nearBmctNorth ? Math.min(82, stZ - 12) : stZ + fwdZ * 28;
        const p2X = -172;
        const p2Z = nearBmctNorth ? Math.min(76, p1Z - 6) : Math.min(84, p1Z + 24);
        const p3X = -225;
        const p3Z = Math.max(p2Z + 180, 320);
        const exitX = -225;
        const exitZ = Math.max(880, Math.abs(v.z) + 740);

        berthPlanRef.current = {
          curve: new THREE.CatmullRomCurve3(
            [
              new THREE.Vector3(stX, 0, stZ),
              new THREE.Vector3(p1X, 0, p1Z),
              new THREE.Vector3(p2X, 0, p2Z),
              new THREE.Vector3(p3X, 0, p3Z),
              new THREE.Vector3(exitX, 0, exitZ),
            ],
            false,
            'centripetal',
            0.5
          ),
          progress: 0,
          speed: 0.015,
          stagingX: stX,
          stagingZ: stZ,
          berthX: startX,
          berthZ: startZ,
          berthRotY: curPos.current.rotY,
          lateralProgress: 0,
          mode: 'TUG_UNDOCK',
        };
        navStateRef.current = 'UNDOCKING';
      } else if (v.status === 'ARRIVING' && (Math.abs(startZ) > 260 || startX < -220)) {
        resetShipManifestForArrival(id, sizeClass, v.cargoCategory);
        // Spawn on Inbound TSS Lane (-158 BIG, -112 SMALL) and sail south into anchorage
        const enterX = sizeClass === 'BIG' ? -158 : -112;
        curPos.current.x = enterX;
        curPos.current.z = -880;
        berthPlanRef.current = {
          curve: new THREE.CatmullRomCurve3(
            [
              new THREE.Vector3(enterX, 0, -880),
              new THREE.Vector3(enterX, 0, -340),
              new THREE.Vector3(Math.min(OPEN_WATER_CHANNEL_X, v.x), 0, v.z - 45),
              new THREE.Vector3(Math.min(-76, v.x), 0, v.z),
            ],
            false,
            'centripetal',
            0.5
          ),
          progress: 0,
          speed: 0.018,
          stagingX: v.x,
          stagingZ: v.z,
          berthX: v.x,
          berthZ: v.z,
          berthRotY: v.rotY,
          lateralProgress: 1,
          mode: 'ARRIVE_CURVE',
        };
        navStateRef.current = 'APPROACHING';
      } else if (v.status === 'ARRIVING') {
        resetShipManifestForArrival(id, sizeClass, v.cargoCategory);
        berthPlanRef.current.mode = 'IDLE';
        navStateRef.current = 'APPROACHING';
      } else {
        // Strictly stay seaward of BMCT (-125 - 32 = -157) & all offshore piers before turning in
        const [stX, stZ] = localToWorldXZ(v.x, v.z, v.rotY, -Math.max(stagingDist, geos.beam * 0.65 + 3.0), 0);
        const berthFwdX = Math.sin(v.rotY);
        const berthFwdZ = Math.cos(v.rotY);

        const isSouthPier = stZ > 45;
        const minWaterX = isSouthPier ? Math.min(stX - 14, -74) : Math.min(stX - 14, -64);
        const lead1X = Math.min(minWaterX, stX - berthFwdX * 24);
        const lead1Z = isSouthPier ? Math.min(82, stZ - berthFwdZ * 24) : stZ - berthFwdZ * 24;
        const lead2X = Math.min(stX - 5, stX - berthFwdX * 12);
        const lead2Z = stZ - berthFwdZ * 12;

        // Wide open-water deep channel swing (west of -160) so ship clears BMCT corner & moored vessels cleanly
        const swingX = Math.min(-162, OPEN_WATER_CHANNEL_X - 28, startX - 25, lead1X - 24);
        const swingZ = Math.min(72, (startZ + lead1Z) * 0.5);

        const pts =
          startZ > stZ + 8
            ? [
              new THREE.Vector3(startX, 0, startZ),
              new THREE.Vector3(swingX, 0, startZ - 35),
              new THREE.Vector3(swingX - 15, 0, lead1Z - 30),
              new THREE.Vector3(lead1X, 0, lead1Z),
              new THREE.Vector3(lead2X, 0, lead2Z),
              new THREE.Vector3(stX, 0, stZ),
            ]
            : [
              new THREE.Vector3(startX, 0, startZ),
              new THREE.Vector3(swingX, 0, swingZ),
              new THREE.Vector3(lead1X, 0, lead1Z),
              new THREE.Vector3(lead2X, 0, lead2Z),
              new THREE.Vector3(stX, 0, stZ),
            ];

        berthPlanRef.current = {
          curve: new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5),
          progress: 0,
          speed: 0.022,
          stagingX: stX,
          stagingZ: stZ,
          berthX: v.x,
          berthZ: v.z,
          berthRotY: v.rotY,
          lateralProgress: 0,
          mode: 'BERTH_CURVE_TO_STAGING',
        };
        navStateRef.current = 'APPROACHING';
      }
    }

    const plan = berthPlanRef.current;
    let forwardSpeedNorm = 0;

    // Runtime open-water vessel CPA / headway separation guard (zero overlap in channel!)
    let cpaThrottle = 1.0;
    if (plan.mode === 'ARRIVE_CURVE' || plan.mode === 'BERTH_CURVE_TO_STAGING' || plan.mode === 'DEPART_CURVE') {
      const fwdX = Math.sin(curPos.current.rotY);
      const fwdZ = Math.cos(curPos.current.rotY);
      const safeDist = sizeClass === 'BIG' ? 38 : 24;
      for (const [otherId, op] of liveVesselPoses.entries()) {
        if (otherId === id || op.navState === 'DOCKED') continue;
        const dx = op.x - curPos.current.x;
        const dz = op.z - curPos.current.z;
        const d = Math.hypot(dx, dz);
        const fwdProj = dx * fwdX + dz * fwdZ;
        if (d < safeDist && fwdProj > 0) {
          cpaThrottle = Math.min(cpaThrottle, d < safeDist * 0.58 ? 0.08 : (d - safeDist * 0.58) / (safeDist * 0.42));
        }
      }
    }
    const navDt = dt * cpaThrottle;

    if (plan.mode === 'ARRIVE_CURVE' && plan.curve) {
      navStateRef.current = 'APPROACHING';
      plan.progress = Math.min(1, plan.progress + navDt * plan.speed);
      const ease = 1 - Math.pow(1 - plan.progress, 2.2);
      plan.curve.getPointAt(ease, _approachPt);
      plan.curve.getTangentAt(Math.min(0.99, ease), _shipTan).normalize();
      curPos.current.x = _approachPt.x;
      curPos.current.z = _approachPt.z;
      _shipQuatTarget.setFromAxisAngle(_shipUpAxis, Math.atan2(_shipTan.x, _shipTan.z) + MODEL_YAW_OFFSET);
      curQuat.current.slerp(_shipQuatTarget, Math.min(1, dt * 3.5));
      _shipEuler.setFromQuaternion(curQuat.current, 'YXZ');
      curPos.current.rotY = _shipEuler.y;
      forwardSpeedNorm = Math.max(0, 1 - plan.progress) * 0.85 * cpaThrottle;
      if (plan.progress >= 1) {
        plan.mode = 'IDLE';
      }
    } else if (plan.mode === 'BERTH_CURVE_TO_STAGING' && plan.curve) {
      const berthStepDt = dockHold ? 0 : navDt;
      plan.progress = Math.min(1, plan.progress + berthStepDt * plan.speed);
      const p = plan.progress;
      navStateRef.current = p < 0.7 ? 'APPROACHING' : 'ALIGNING';
      const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      plan.curve.getPointAt(ease, _approachPt);
      plan.curve.getTangentAt(Math.min(0.99, ease), _shipTan).normalize();
      curPos.current.x = _approachPt.x;
      curPos.current.z = _approachPt.z;

      _shipQuatTarget.setFromAxisAngle(_shipUpAxis, Math.atan2(_shipTan.x, _shipTan.z) + MODEL_YAW_OFFSET);
      curQuat.current.slerp(_shipQuatTarget, Math.min(1, berthStepDt * 4.5));
      _shipEuler.setFromQuaternion(curQuat.current, 'YXZ');
      curPos.current.rotY = _shipEuler.y;
      forwardSpeedNorm = dockHold ? 0 : Math.sin(Math.PI * p) * 0.9 * cpaThrottle;

      if (plan.progress >= 1) {
        plan.mode = 'TUG_DOCK';
        plan.lateralProgress = 0;
        navStateRef.current = 'DOCKING';
      }
    } else if (plan.mode === 'TUG_DOCK') {
      // Tugboat-assisted slow lateral glide from staging point into berth (100% parallel)
      navStateRef.current = dockHold ? 'APPROACHING' : 'DOCKING';
      const tugStepDt = dockHold ? 0 : dt;
      plan.lateralProgress = Math.min(1, plan.lateralProgress + tugStepDt * 0.085);
      const ease = 1 - Math.pow(1 - plan.lateralProgress, 3);
      curPos.current.x = THREE.MathUtils.lerp(plan.stagingX, plan.berthX, ease);
      curPos.current.z = THREE.MathUtils.lerp(plan.stagingZ, plan.berthZ, ease);

      _shipQuatTarget.setFromAxisAngle(_shipUpAxis, plan.berthRotY);
      curQuat.current.slerp(_shipQuatTarget, Math.min(1, tugStepDt * 4.0));
      _shipEuler.setFromQuaternion(curQuat.current, 'YXZ');
      curPos.current.rotY = _shipEuler.y;
      forwardSpeedNorm = 0;

      if (plan.lateralProgress >= 1) {
        plan.mode = 'IDLE';
        navStateRef.current = 'DOCKED';
        curPos.current.x = plan.berthX;
        curPos.current.z = plan.berthZ;
        curPos.current.rotY = plan.berthRotY;
        curQuat.current.setFromAxisAngle(_shipUpAxis, plan.berthRotY);
      }
    } else if (plan.mode === 'TUG_UNDOCK') {
      // Tugboat-assisted lateral push-off from berth to staging point
      navStateRef.current = 'UNDOCKING';
      plan.lateralProgress = Math.min(1, plan.lateralProgress + dt * 0.10);
      const ease = plan.lateralProgress * plan.lateralProgress * (3 - 2 * plan.lateralProgress);
      curPos.current.x = THREE.MathUtils.lerp(plan.berthX, plan.stagingX, ease);
      curPos.current.z = THREE.MathUtils.lerp(plan.berthZ, plan.stagingZ, ease);
      forwardSpeedNorm = 0;
      if (plan.lateralProgress >= 1) {
        plan.mode = 'DEPART_CURVE';
        plan.progress = 0;
        navStateRef.current = 'DEPARTING';
      }
    } else if (plan.mode === 'DEPART_CURVE' && plan.curve) {
      navStateRef.current = 'DEPARTING';
      plan.progress = Math.min(1, plan.progress + dt * plan.speed);
      const p = plan.progress;
      const ease = p * p * (3 - 2 * p);
      plan.curve.getPointAt(ease, _approachPt);
      plan.curve.getTangentAt(Math.min(0.99, ease), _shipTan).normalize();
      curPos.current.x = _approachPt.x;
      curPos.current.z = _approachPt.z;

      _shipQuatTarget.setFromAxisAngle(_shipUpAxis, Math.atan2(_shipTan.x, _shipTan.z) + MODEL_YAW_OFFSET);
      curQuat.current.slerp(_shipQuatTarget, Math.min(1, dt * 3.2));
      _shipEuler.setFromQuaternion(curQuat.current, 'YXZ');
      curPos.current.rotY = _shipEuler.y;
      forwardSpeedNorm = Math.min(1, p * 3.0);
      if (plan.progress >= 1) {
        plan.mode = 'IDLE';
      }
    } else if (v.status === 'BERTHED') {
      // Strictly locked parallel to quay wall when DOCKED
      navStateRef.current = 'DOCKED';
      curPos.current.x = v.x;
      curPos.current.z = v.z;
      curPos.current.rotY = v.rotY;
      curQuat.current.setFromAxisAngle(_shipUpAxis, v.rotY);
      forwardSpeedNorm = 0;
    }

    const isDocked = navStateRef.current === 'DOCKED';
    const swellAmp = storeState.weatherAffectsOps ? wPreset.swellRollRad : wPreset.swellRollRad * 0.42;
    const heave =
      -0.35 + Math.sin(t * 0.7 + seed * 1.9) * (isDocked ? 0.03 : 0.075) * wPreset.waveDistortion;
    const roll = Math.sin(t * 0.65 + seed * 2.3) * (isDocked ? swellAmp * 0.32 : 0.007 + swellAmp);

    if (groupRef.current) {
      groupRef.current.position.set(curPos.current.x, heave, curPos.current.z);
      groupRef.current.rotation.set(0, curPos.current.rotY, roll);
    }

    liveVesselPoses.set(id, {
      x: curPos.current.x,
      y: heave,
      z: curPos.current.z,
      rotY: curPos.current.rotY,
      roll,
      moving: forwardSpeedNorm > 0.05,
      speedNorm: forwardSpeedNorm,
      navState: navStateRef.current,
    });
    liveShipHandshake.set(id, {
      shipId: id,
      dockId: v.dockId ?? null,
      navState: toHandshakeNav(navStateRef.current, v.status),
      sizeClass: v.sizeClass,
      cargoCategory: v.cargoCategory,
      x: curPos.current.x,
      y: heave,
      z: curPos.current.z,
      rotY: curPos.current.rotY,
      roll,
      moving: forwardSpeedNorm > 0.05,
      speedNorm: forwardSpeedNorm,
    });
  });

  return (
    <group
      ref={groupRef}
      position={[initialX, -0.35, initialZ]}
      rotation={[0, initialRotY, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onSelectShip(id);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
        usePortStore.getState().setHoveredShip({
          shipId: id,
          x: e.nativeEvent.clientX,
          y: e.nativeEvent.clientY,
        });
      }}
      onPointerMove={(e) => {
        usePortStore.getState().setHoveredShip({
          shipId: id,
          x: e.nativeEvent.clientX,
          y: e.nativeEvent.clientY,
        });
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
        usePortStore.getState().setHoveredShip(null);
      }}
    >
      <group rotation={[0, MODEL_YAW_OFFSET, 0]}>
        {useGlb ? (
          <SmartGLBModel
            fileName={sizeClass === 'BIG' ? 'ship_big.glb' : 'ship_small.glb'}
            targetSize={[geos.beam, geos.hullHeight + 3.2, geos.length]}
            fallback={null}
          />
        ) : (
          <mesh geometry={geos.nameplates}>
            <meshStandardMaterial
              map={hullPbr.map}
              bumpMap={hullPbr.bumpMap}
              bumpScale={0.03}
              roughnessMap={hullPbr.roughnessMap}
              roughness={0.55}
            />
          </mesh>
        )}
      </group>
    </group>
  );
}

/** Taut diagonal mooring ropes linking every berthed ship bow & stern to quay bollards */
function MooringRopes() {
  const docks = usePortStore(useShallow((s) => s.docks));
  const vessels = usePortStore(useShallow((s) => s.vessels));

  const ropesGeo = useMemo(() => {
    const parts: GeometryPart[] = [];
    const unitCyl = new THREE.CylinderGeometry(0.032, 0.032, 1, 5);

    docks.forEach((dock) => {
      if (!dock.assignedVesselId) return;
      const v = vessels.find((item) => item.id === dock.assignedVesselId);
      if (!v) return;
      const halfL = v.sizeClass === 'BIG' ? 10.6 : 6.0;
      const shipSideX = v.sizeClass === 'BIG' ? 1.6 : 1.0;

      [-1, 1].forEach((end) => {
        const [sx, sz] = localToWorldXZ(v.x, v.z, v.rotY, shipSideX, end * halfL);
        const [bx, bz] = localToWorldXZ(dock.x, dock.z, dock.rotY, -3.55, end * (halfL + 1.0));
        const a = new THREE.Vector3(sx, 1.35, sz);
        const b = new THREE.Vector3(bx, 0.78, bz);
        const dist = a.distanceTo(b);
        const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
        const dir = new THREE.Vector3().subVectors(b, a).normalize();
        const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        const euler = new THREE.Euler().setFromQuaternion(quat);
        parts.push({
          geo: unitCyl,
          pos: [mid.x, mid.y, mid.z],
          rot: [euler.x, euler.y, euler.z],
          scale: [1, dist, 1],
        });
      });
    });

    BMCT_BERTH_SHIPS.forEach((bs) => {
      [-1, 1].forEach((end) => {
        const [sx, sz] = localToWorldXZ(bs.x, bs.z, bs.rotY, 1.6, end * 10.6);
        const [bx, bz] = bmctToWorld(-25.6, (bs.id === 'BMCT-V1' ? -20 : 20) + end * 11.4);
        const a = new THREE.Vector3(sx, 1.35, sz);
        const b = new THREE.Vector3(bx, 0.84, bz);
        const dist = a.distanceTo(b);
        const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
        const dir = new THREE.Vector3().subVectors(b, a).normalize();
        const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        const euler = new THREE.Euler().setFromQuaternion(quat);
        parts.push({
          geo: unitCyl,
          pos: [mid.x, mid.y, mid.z],
          rot: [euler.x, euler.y, euler.z],
          scale: [1, dist, 1],
        });
      });
    });

    unitCyl.dispose();
    if (parts.length === 0) return null;
    return buildMergedGeometry(parts);
  }, [docks, vessels]);

  if (!ropesGeo) return null;
  return (
    <mesh geometry={ropesGeo} raycast={NO_OP_RAYCAST}>
      <meshStandardMaterial color="#cbd5e1" roughness={0.78} />
    </mesh>
  );
}

export function Step3Ships({
  onSelectShip,
}: {
  onSelectShip: (vesselId: string) => void;
}) {
  const vesselMetaKeys = usePortStore(
    useShallow((s) =>
      s.vessels.map((v) => `${v.id}|${v.name}|${v.sizeClass}|${v.shippingLine ?? ''}`)
    )
  );
  const vesselIds = useMemo(
    () => vesselMetaKeys.map((k) => k.split('|')[0]),
    [vesselMetaKeys]
  );
  const hasBigGlb = usePublicAssetAvailable('/assets/models/ship_big.glb');
  const hasSmallGlb = usePublicAssetAvailable('/assets/models/ship_small.glb');

  const vessels = useMemo(() => {
    const all = usePortStore.getState().vessels;
    return all.map((v) => ({
      id: v.id,
      name: v.name,
      shippingLine: v.shippingLine,
      sizeClass: v.sizeClass,
      x: v.x,
      z: v.z,
      rotY: v.rotY,
      status: v.status,
    }));
  }, [vesselMetaKeys]);

  const allShipMeta = useMemo(
    () => [
      ...vessels.map((v) => ({ id: v.id, sizeClass: v.sizeClass })),
      ...CHANNEL_CRUISERS.map((ch) => ({ id: ch.id, sizeClass: ch.sizeClass })),
      ...BMCT_BERTH_SHIPS.map((bs) => ({ id: bs.id, sizeClass: bs.sizeClass })),
    ],
    [vessels]
  );

  const bigIds = useMemo(
    () => allShipMeta.filter((v) => v.sizeClass === 'BIG').map((v) => v.id),
    [allShipMeta]
  );
  const smallIds = useMemo(
    () => allShipMeta.filter((v) => v.sizeClass === 'SMALL').map((v) => v.id),
    [allShipMeta]
  );

  return (
    <group name="Step3-ContainerShips">
      <ChannelTrafficDriver />
      {!hasBigGlb && (
        <SizeClassInstancedHulls sizeClass="BIG" vesselIds={bigIds} onSelectShip={onSelectShip} />
      )}
      {!hasSmallGlb && (
        <SizeClassInstancedHulls sizeClass="SMALL" vesselIds={smallIds} onSelectShip={onSelectShip} />
      )}

      {vessels.map((v, idx) => (
        <VesselMotionAndNameplate
          key={v.id}
          id={v.id}
          name={v.name}
          shippingLine={v.shippingLine}
          sizeClass={v.sizeClass}
          initialX={v.x}
          initialZ={v.z}
          initialRotY={v.rotY}
          initialStatus={v.status}
          seed={idx + 1}
          useGlb={v.sizeClass === 'BIG' ? hasBigGlb : hasSmallGlb}
          onSelectShip={onSelectShip}
        />
      ))}

      <ShipDeckContainerPool
        vesselIds={[...vesselIds, 'CH-01', 'CH-02', 'CH-03', 'BMCT-V1', 'BMCT-V2']}
        vesselsMeta={allShipMeta}
      />
      <MooringRopes />
    </group>
  );
}
