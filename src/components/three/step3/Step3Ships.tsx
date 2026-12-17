import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useShallow } from 'zustand/react/shallow';
import { localToWorldXZ, usePortStore } from '../../../store/usePortStore';
import { buildDeterministicContainerManifest } from '../../../utils/containerManifest';
import { buildMergedGeometry, type GeometryPart } from '../../../utils/geoHelpers';
import {
  getContainerTextureSet,
  getShipHullTexture,
  type ContainerBrand,
} from '../../../utils/pbrTextures';
import { SmartGLBModel, usePublicAssetAvailable } from '../SmartGLBModel';

const DECK_BRANDS: ContainerBrand[] = [
  'tex',
  'tex',
  'tex',
  'cmacgm',
  'cmacgm',
  'maersk',
  'msc',
  'hapag',
  'reefer',
];

const LINE_FOR_VESSEL: Record<string, string> = {
  'V-01': 'MSC',
  'V-02': 'MAERSK',
  'V-03': 'ONE',
  'V-04': 'JNPT',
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

  const bridgeWhite = buildMergedGeometry([
    { geo: tier1, pos: [0, hullHeight + 0.5 + (isSmall ? 0.48 : 0.68), bridgeZ - 0.12] },
    { geo: tier2, pos: [0, hullHeight + 0.5 + (isSmall ? 1.25 : 1.82), bridgeZ + 0.04] },
    { geo: bridgeWing, pos: [0, hullHeight + 0.5 + (isSmall ? 1.75 : 2.58), bridgeZ + 0.14] },
    { geo: mast, pos: [0, hullHeight + 0.5 + (isSmall ? 2.55 : 3.62), bridgeZ + 0.12] },
    { geo: funnelBand, pos: [0, hullHeight + 0.5 + (isSmall ? 2.38 : 3.35), bridgeZ - 0.92] },
  ]);
  tier1.dispose();
  tier2.dispose();
  bridgeWing.dispose();
  mast.dispose();
  funnelBand.dispose();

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
  const darkParts: GeometryPart[] = [
    { geo: deck, pos: [0, hullHeight + 0.48, -0.3] },
    { geo: coaming, pos: [0, hullHeight + 0.60, -0.1] },
    { geo: fc, pos: [0, hullHeight + 0.66, halfL * 0.79] },
    { geo: breakwaterLeft, pos: [-beam * 0.19, hullHeight + 0.86, halfL * 0.68], rot: [0, 0.42, 0] },
    { geo: breakwaterLeft, pos: [beam * 0.19, hullHeight + 0.86, halfL * 0.68], rot: [0, -0.42, 0] },
    { geo: foreMast, pos: [0, hullHeight + 1.42, halfL * 0.86] },
    { geo: winch, pos: [-beam * 0.16, hullHeight + 0.86, halfL * 0.78], rot: [0, 0, Math.PI / 2] },
    { geo: winch, pos: [beam * 0.16, hullHeight + 0.86, halfL * 0.78], rot: [0, 0, Math.PI / 2] },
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

  // Subtle tapered V-wake behind stern (strictly hidden when docked or moving laterally)
  const sternWakeGeo = new THREE.PlaneGeometry(beam * 0.95, length * 0.95, 6, 10);
  sternWakeGeo.rotateX(-Math.PI / 2);
  sternWakeGeo.translate(0, 0.05, -length * 0.92);

  const radarBar = new THREE.BoxGeometry(isSmall ? 0.55 : 0.85, 0.07, 0.1);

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

const CHANNEL_CRUISERS = [
  { id: 'CH-01', name: 'MV ARABIAN MARINER', sizeClass: 'BIG' as const, laneOffset: -5, dir: 1, phase: 0.22, speed: 0.0038 },
  { id: 'CH-02', name: 'MV KONKAN TRADER', sizeClass: 'BIG' as const, laneOffset: -19, dir: -1, phase: 0.68, speed: 0.0035 },
  { id: 'CH-03', name: 'MV MUMBAI COASTAL', sizeClass: 'SMALL' as const, laneOffset: 5, dir: 1, phase: 0.48, speed: 0.0046 },
];

const BMCT_BERTH_SHIPS = [-20, 20].map((lz, idx) => {
  const [x, z] = localToWorldXZ(-78, 149, -0.35, -18.8, lz);
  return {
    id: `BMCT-V${idx + 1}`,
    name: idx === 0 ? 'MV BHARAT CONTAINER' : 'MV PSA ARABIA',
    sizeClass: 'BIG' as const,
    x,
    z,
    rotY: -0.35,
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
    name: 'MV BHARAT CONTAINER',
    sizeClass: 'BIG',
    cargoCategory: 'General Dry',
    berthLabel: 'BMCT 4th Terminal · North Deep Berth',
    teu: 240,
    unloadedPct: 68,
    status: 'UNLOADING',
  },
  'BMCT-V2': {
    name: 'MV PSA ARABIA',
    sizeClass: 'BIG',
    cargoCategory: 'Reefer / Cold-Chain',
    berthLabel: 'BMCT 4th Terminal · South Deep Berth',
    teu: 220,
    unloadedPct: 45,
    status: 'LOADING / UNLOADING',
  },
};

const _chPos = new THREE.Vector3();
const _chTan = new THREE.Vector3();

function ChannelTrafficDriver() {
  const channelCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(-195, -0.35, -950),
          new THREE.Vector3(-185, -0.35, -480),
          new THREE.Vector3(-175, -0.35, -180),
          new THREE.Vector3(-175, -0.35, -35),
          new THREE.Vector3(-180, -0.35, 65),
          new THREE.Vector3(-192, -0.35, 220),
          new THREE.Vector3(-205, -0.35, 520),
          new THREE.Vector3(-210, -0.35, 950),
        ],
        false,
        'centripetal',
        0.35
      ),
    []
  );

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    for (let i = 0; i < CHANNEL_CRUISERS.length; i++) {
      const ch = CHANNEL_CRUISERS[i];
      let u = (ch.phase + t * ch.speed * ch.dir) % 1;
      if (u < 0) u += 1;
      channelCurve.getPointAt(u, _chPos);
      channelCurve.getTangentAt(u, _chTan).normalize();
      if (ch.dir < 0) _chTan.negate();

      const rotY = Math.atan2(_chTan.x, _chTan.z);
      const rx = -_chTan.z;
      const rz = _chTan.x;
      liveVesselPoses.set(ch.id, {
        x: _chPos.x + rx * ch.laneOffset,
        y: -0.35 + Math.sin(t * 0.72 + i * 2.1) * 0.045,
        z: _chPos.z + rz * ch.laneOffset,
        rotY,
        roll: Math.sin(t * 0.55 + i) * 0.005,
        moving: true,
        speedNorm: 1.0,
        navState: 'APPROACHING',
      });
    }
    for (let j = 0; j < BMCT_BERTH_SHIPS.length; j++) {
      const bs = BMCT_BERTH_SHIPS[j];
      liveVesselPoses.set(bs.id, {
        x: bs.x,
        y: -0.35 + Math.sin(t * 0.9 + j * 1.8) * 0.016,
        z: bs.z,
        rotY: bs.rotY,
        roll: Math.sin(t * 0.7 + j) * 0.0016,
        moving: false,
        speedNorm: 0,
        navState: 'DOCKED',
      });
    }
  });

  return null;
}

const _deckObj = new THREE.Object3D();
const _shipObj = new THREE.Object3D();
const _approachPt = new THREE.Vector3();

interface DeckContainerSpec {
  vesselId: string;
  lx: number;
  ly: number;
  lz: number;
  bay: number;
  col: number;
  tier: number;
  unloadThreshold: number;
}

function ShipDeckContainerPool({
  vesselIds,
  vesselsMeta,
}: {
  vesselIds: string[];
  vesselsMeta: { id: string; sizeClass: 'BIG' | 'SMALL' }[];
}) {
  const specsByBrand = useMemo(() => {
    const map = new Map<ContainerBrand, DeckContainerSpec[]>();
    DECK_BRANDS.forEach((b) => map.set(b, []));

    vesselsMeta.forEach((v, seed) => {
      const isSmall = v.sizeClass === 'SMALL';
      const length = isSmall ? 13.5 : 23.5;
      const beam = isSmall ? 2.6 : 4.0;
      const hullH = isSmall ? 1.25 : 1.75;
      const cols = isSmall ? 3 : 5;
      const colSpacing = isSmall ? (beam - 0.65) / cols : 0.66;
      const startX = -((cols - 1) * colSpacing) / 2;
      // Forward bays in front of bridge + Aft bays behind bridge (matching container ship deck blueprints)
      const bayZs = isSmall
        ? Array.from({ length: 5 }, (_, b) => -length * 0.25 + b * 1.38)
        : [
            -9.8, -8.45, -7.1, // 3 stern bays aft of superstructure & funnel
            -2.4, -1.0, 0.4, 1.8, 3.2, 4.6, 6.0, 7.4, // 8 bays forward of superstructure
          ];

      for (let b = 0; b < bayZs.length; b++) {
        for (let c = 0; c < cols; c++) {
          const hash = Math.abs(Math.sin((b * 13 + c * 7 + (seed + 1) * 31) * 12.9898));
          // Slight natural stair-stepped container stack heights (2 to 4 tiers high)
          const maxTiers = Math.max(2, Math.round((isSmall ? 2.0 : 2.6) + hash * 1.6));
          for (let t = 0; t < maxTiers; t++) {
            const brandIdx =
              Math.floor(Math.abs(Math.sin(b * 3.1 + c * 5.7 + t * 2.3 + seed + 1)) * DECK_BRANDS.length) %
              DECK_BRANDS.length;
            const lx = startX + c * colSpacing;
            const lz = bayZs[b];
            const ly = hullH + 0.78 + t * 0.365;
            // Lower tiers stay filled or get re-loaded as export boxes; upper tiers unload cleanly
            const unloadThreshold = t >= 2 ? 0.35 + ((b * cols + c) / (bayZs.length * cols)) * 0.6 : 1.5;
            map.get(DECK_BRANDS[brandIdx])!.push({
              vesselId: v.id,
              lx,
              ly,
              lz,
              bay: b + 1,
              col: c + 1,
              tier: t + 1,
              unloadThreshold,
            });
          }
        }
      }
    });

    return Array.from(map.entries());
  }, [vesselsMeta, vesselIds]);

  return (
    <group>
      {specsByBrand.map(([brand, specs]) =>
        specs.length > 0 ? (
          <DeckBrandInstanced key={brand} brand={brand} specs={specs} />
        ) : null
      )}
    </group>
  );
}

function DeckBrandInstanced({
  brand,
  specs,
}: {
  brand: ContainerBrand;
  specs: DeckContainerSpec[];
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const pbr = useMemo(() => getContainerTextureSet(brand), [brand]);

  useFrame(() => {
    const inst = meshRef.current;
    if (!inst) return;
    const storeVessels = usePortStore.getState().vessels;

    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const pose = liveVesselPoses.get(s.vesselId);
      if (!pose) continue;

      const v = storeVessels.find((item) => item.id === s.vesselId);
      let visible = true;
      if (v && v.status === 'BERTHED') {
        const ratio = v.unloadedPct / 100;
        // Thin middle unload phase, then refill export cargo as exportLoadedPct catches up
        if (ratio > s.unloadThreshold && (v.exportLoadedPct / 100) < s.unloadThreshold * 0.85) {
          visible = false;
        }
      }

      const c = Math.cos(pose.rotY);
      const sn = Math.sin(pose.rotY);
      const wx = pose.x + s.lx * c + s.lz * sn;
      const wz = pose.z - s.lx * sn + s.lz * c;
      _deckObj.position.set(wx, visible ? pose.y + s.ly : -50, wz);
      _deckObj.rotation.set(0, pose.rotY, 0);
      _deckObj.scale.setScalar(visible ? 1 : 0);
      _deckObj.updateMatrix();
      inst.setMatrixAt(i, _deckObj.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    // Wide bounding sphere guarantees raycast clicks hit deck containers on far channel & BMCT ships
    if (!inst.boundingSphere || inst.boundingSphere.radius < 1500) {
      inst.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2500);
    }
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, specs.length]}
      castShadow
      receiveShadow
      frustumCulled={false}
      onClick={(e) => {
        if (e.instanceId === undefined || !specs[e.instanceId]) return;
        e.stopPropagation();
        const s = specs[e.instanceId];
        const pose = liveVesselPoses.get(s.vesselId);
        const c = Math.cos(pose?.rotY ?? 0);
        const sn = Math.sin(pose?.rotY ?? 0);
        const wx = (pose?.x ?? 0) + s.lx * c + s.lz * sn;
        const wz = (pose?.z ?? 0) - s.lx * sn + s.lz * c;
        const wy = (pose?.y ?? -0.35) + s.ly;

        const store = usePortStore.getState();
        const v = store.vessels.find((item) => item.id === s.vesselId);
        const ex = EXTRA_SHIPS_INFO[s.vesselId];
        const shipName = v?.name ?? ex?.name ?? s.vesselId;

        const manifest = buildDeterministicContainerManifest({
          id: `SHIP-${s.vesselId}-B${s.bay}-R${s.col}-T${s.tier}`,
          brand,
          category: v?.cargoCategory,
          carrierKind: 'ship',
          carrierId: s.vesselId,
          locationText: `Aboard ${shipName} · Bay ${String(s.bay).padStart(2, '0')} · Row ${s.col} · Tier ${s.tier}`,
          worldPos: [wx, wy, wz],
          rotY: pose?.rotY ?? 0,
        });
        store.selectContainer(manifest);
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
    float along = clamp(vUv.y, 0.0, 1.0);
    float centerDist = abs(vUv.x - 0.5) * 2.0;
    float wakeHalfWidth = mix(0.88, 0.28, along);
    float radialMask = 1.0 - smoothstep(wakeHalfWidth * 0.3, wakeHalfWidth, centerDist);
    float axialMask = smoothstep(0.0, 0.55, along) * (1.0 - smoothstep(0.90, 1.0, along));
    float ripple = sin(vUv.y * 24.0 + uTime * 4.5 + centerDist * 5.0) * 0.5 + 0.5;
    float alpha = radialMask * axialMask * (0.14 + 0.28 * ripple) * vWakeAlpha;
    gl_FragColor = vec4(0.86, 0.95, 1.0, alpha);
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

      // Rotating radar bar on mast
      const c = Math.cos(pose.rotY);
      const sn = Math.sin(pose.rotY);
      const rx = pose.x + geos.radarZ * sn;
      const rz = pose.z + geos.radarZ * c;
      _shipObj.position.set(rx, pose.y + geos.radarY, rz);
      _shipObj.rotation.set(0, pose.rotY + t * 2.4 + i, pose.roll);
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

  const handleClick = (e: { stopPropagation: () => void; instanceId?: number }) => {
    e.stopPropagation();
    if (e.instanceId !== undefined && vesselIds[e.instanceId]) {
      onSelectShip(vesselIds[e.instanceId]);
    }
  };

  return (
    <group>
      <instancedMesh ref={sternWakeRef} args={[undefined, undefined, vesselIds.length]} frustumCulled={false}>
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
      >
        <meshStandardMaterial color="#F1F5F9" roughness={0.48} metalness={0.14} />
      </instancedMesh>
      <instancedMesh
        ref={darkRef}
        geometry={geos.darkSteel}
        args={[undefined, undefined, vesselIds.length]}
        frustumCulled={false}
        onClick={handleClick}
      >
        <meshStandardMaterial color="#273649" roughness={0.45} metalness={0.42} />
      </instancedMesh>
      <instancedMesh
        ref={boatRef}
        geometry={geos.lifeboats}
        args={[undefined, undefined, vesselIds.length]}
        frustumCulled={false}
        onClick={handleClick}
      >
        <meshStandardMaterial color="#EA580C" roughness={0.45} />
      </instancedMesh>
      <instancedMesh
        ref={radarRef}
        geometry={geos.radarBar}
        args={[undefined, undefined, vesselIds.length]}
        frustumCulled={false}
        onClick={handleClick}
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
  const geos = useMemo(() => getSharedShipGeos(sizeClass), [sizeClass]);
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
    speed: 0.045,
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
  const lineName = LINE_FOR_VESSEL[id] || (sizeClass === 'BIG' ? 'MSC' : 'MAERSK');
  const hullPbr = useMemo(() => getShipHullTexture(name, lineName), [name, lineName]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    const v = usePortStore.getState().vessels.find((item) => item.id === id);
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
        // 1) Tug push-off laterally to staging point, 2) wide forward curve to opposite southern sea exit
        const [stX, stZ] = localToWorldXZ(startX, startZ, curPos.current.rotY, -stagingDist, 0);
        const fwdX = Math.sin(curPos.current.rotY);
        const fwdZ = Math.cos(curPos.current.rotY);
        const p1X = Math.min(OPEN_WATER_CHANNEL_X, stX + fwdX * 28 - 22);
        const p1Z = stZ + fwdZ * 28;
        const p2X = Math.min(-185, p1X - 55);
        const p2Z = Math.max(p1Z + 80, 260);
        const exitX = Math.min(-340, v.x);
        const exitZ = Math.max(480, Math.abs(v.z) + 360);

        berthPlanRef.current = {
          curve: new THREE.CatmullRomCurve3(
            [
              new THREE.Vector3(stX, 0, stZ),
              new THREE.Vector3(p1X, 0, p1Z),
              new THREE.Vector3(p2X, 0, p2Z),
              new THREE.Vector3(exitX, 0, exitZ),
            ],
            false,
            'centripetal',
            0.5
          ),
          progress: 0,
          speed: 0.042,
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
        // Spawn far out in northern deep-water channel and sail south into anchorage
        const enterX = -155 - (seed % 3) * 24;
        curPos.current.x = enterX;
        curPos.current.z = -480;
        berthPlanRef.current = {
          curve: new THREE.CatmullRomCurve3(
            [
              new THREE.Vector3(enterX, 0, -480),
              new THREE.Vector3(-135 - (seed % 2) * 14, 0, -240),
              new THREE.Vector3(Math.min(OPEN_WATER_CHANNEL_X, v.x), 0, v.z - 45),
              new THREE.Vector3(Math.min(-76, v.x), 0, v.z),
            ],
            false,
            'centripetal',
            0.5
          ),
          progress: 0,
          speed: 0.07,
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
        berthPlanRef.current.mode = 'IDLE';
        navStateRef.current = 'APPROACHING';
      } else {
        // Berthing: 1) wide water-only curve to staging point parallel to berth, 2) slow lateral tug dock
        const [stX, stZ] = localToWorldXZ(v.x, v.z, v.rotY, -stagingDist, 0);
        const berthFwdX = Math.sin(v.rotY);
        const berthFwdZ = Math.cos(v.rotY);

        // Ensure lead-in points stay strictly in OPEN WATER (west of piers/shoreline)
        const minWaterX = Math.min(stX - 12, -68);
        const lead1X = Math.min(minWaterX, stX - berthFwdX * 26);
        const lead1Z = stZ - berthFwdZ * 26;
        const lead2X = Math.min(stX - 4, stX - berthFwdX * 13);
        const lead2Z = stZ - berthFwdZ * 13;

        // Wide open-water swing west of channel so ship never clips piers or does a tight U-turn
        const swingX = Math.min(OPEN_WATER_CHANNEL_X - 25, startX - 35, lead1X - 25);
        const swingZ = (startZ + lead1Z) * 0.5;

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
          speed: 0.085,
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

    if (plan.mode === 'ARRIVE_CURVE' && plan.curve) {
      navStateRef.current = 'APPROACHING';
      plan.progress = Math.min(1, plan.progress + dt * plan.speed);
      const ease = 1 - Math.pow(1 - plan.progress, 2.2);
      plan.curve.getPointAt(ease, _approachPt);
      plan.curve.getTangentAt(Math.min(0.99, ease), _shipTan).normalize();
      curPos.current.x = _approachPt.x;
      curPos.current.z = _approachPt.z;
      _shipQuatTarget.setFromAxisAngle(_shipUpAxis, Math.atan2(_shipTan.x, _shipTan.z) + MODEL_YAW_OFFSET);
      curQuat.current.slerp(_shipQuatTarget, Math.min(1, dt * 3.5));
      _shipEuler.setFromQuaternion(curQuat.current, 'YXZ');
      curPos.current.rotY = _shipEuler.y;
      forwardSpeedNorm = Math.max(0, 1 - plan.progress) * 0.85;
      if (plan.progress >= 1) {
        plan.mode = 'IDLE';
      }
    } else if (plan.mode === 'BERTH_CURVE_TO_STAGING' && plan.curve) {
      plan.progress = Math.min(1, plan.progress + dt * plan.speed);
      const p = plan.progress;
      navStateRef.current = p < 0.7 ? 'APPROACHING' : 'ALIGNING';
      const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      plan.curve.getPointAt(ease, _approachPt);
      plan.curve.getTangentAt(Math.min(0.99, ease), _shipTan).normalize();
      curPos.current.x = _approachPt.x;
      curPos.current.z = _approachPt.z;

      _shipQuatTarget.setFromAxisAngle(_shipUpAxis, Math.atan2(_shipTan.x, _shipTan.z) + MODEL_YAW_OFFSET);
      curQuat.current.slerp(_shipQuatTarget, Math.min(1, dt * 4.5));
      _shipEuler.setFromQuaternion(curQuat.current, 'YXZ');
      curPos.current.rotY = _shipEuler.y;
      forwardSpeedNorm = Math.sin(Math.PI * p) * 0.9;

      if (plan.progress >= 1) {
        plan.mode = 'TUG_DOCK';
        plan.lateralProgress = 0;
        navStateRef.current = 'DOCKING';
      }
    } else if (plan.mode === 'TUG_DOCK') {
      // Tugboat-assisted slow lateral glide from staging point into berth (100% parallel)
      navStateRef.current = 'DOCKING';
      plan.lateralProgress = Math.min(1, plan.lateralProgress + dt * 0.22);
      const ease = 1 - Math.pow(1 - plan.lateralProgress, 3);
      curPos.current.x = THREE.MathUtils.lerp(plan.stagingX, plan.berthX, ease);
      curPos.current.z = THREE.MathUtils.lerp(plan.stagingZ, plan.berthZ, ease);

      _shipQuatTarget.setFromAxisAngle(_shipUpAxis, plan.berthRotY);
      curQuat.current.slerp(_shipQuatTarget, Math.min(1, dt * 4.0));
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
      plan.lateralProgress = Math.min(1, plan.lateralProgress + dt * 0.28);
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
    const heave = -0.35 + Math.sin(t * 0.7 + seed * 1.9) * (isDocked ? 0.03 : 0.075);
    const roll = isDocked ? 0 : Math.sin(t * 0.65 + seed * 2.3) * 0.007;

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
        const [bx, bz] = localToWorldXZ(-78, 149, -0.35, -15.6, (bs.id === 'BMCT-V1' ? -20 : 20) + end * 11.4);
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
    <mesh geometry={ropesGeo}>
      <meshStandardMaterial color="#cbd5e1" roughness={0.78} />
    </mesh>
  );
}

export function Step3Ships({
  onSelectShip,
}: {
  onSelectShip: (vesselId: string) => void;
}) {
  const vesselIds = usePortStore(useShallow((s) => s.vessels.map((v) => v.id)));
  const hasBigGlb = usePublicAssetAvailable('/assets/models/ship_big.glb');
  const hasSmallGlb = usePublicAssetAvailable('/assets/models/ship_small.glb');

  const vessels = useMemo(() => {
    const all = usePortStore.getState().vessels;
    return all.map((v) => ({
      id: v.id,
      name: v.name,
      sizeClass: v.sizeClass,
      x: v.x,
      z: v.z,
      rotY: v.rotY,
      status: v.status,
    }));
  }, [vesselIds]);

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
