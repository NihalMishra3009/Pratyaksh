import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useShallow } from 'zustand/react/shallow';
import { usePortStore } from '../../../store/usePortStore';
import { BMCT_STS_CRANE_POSITIONS, BMCT_TOP_Y } from '../../../simulation/bmctLayout';
import { buildMergedGeometry, type GeometryPart } from '../../../utils/geoHelpers';
import {
  getContainerTextureSet,
  getJnptCraneSignTexture,
  getSafetyCurbTextures,
} from '../../../utils/pbrTextures';
import {
  containerMap,
  ensureLedgerInitialized,
  reserveOpenShipSlot,
  reserveTopShipContainer,
  setContainerState,
} from '../../../simulation/containerLedger';
import { getBayLock, liveShipHandshake, liveStsStatus } from '../../../simulation/handshakeState';
import { BAY_ANCHORS } from '../../../simulation/roadGraph';
import { WEATHER_PRESETS } from '../../../simulation/weatherConfig';

type StsPhase =
  | 'IDLE_STANDBY'
  | 'ALIGN_GANTRY'
  | 'PICK_LOWER'
  | 'LOCK_HOLD'
  | 'HOIST_UP'
  | 'TROLLEY_MOVE'
  | 'PLACE_LOWER'
  | 'UNLOCK_RELEASE'
  | 'RETRACT';

interface StsCraneMachine {
  phase: StsPhase;
  timer: number;
  isExport: boolean;
  shipId: string | null;
  containerId: string | null;
  containerColor: string;
  targetSlot: { bay: number; row: number; tier: number } | null;
  shipLocalX: number;
  truckLocalX: number;
  trolleyLx: number;
  spreaderY: number;
  holdsContainer: boolean;
  clampActive: boolean;
}

const PHASE_DURATIONS: Record<StsPhase, number> = {
  IDLE_STANDBY: 0.1,
  ALIGN_GANTRY: 0.35,
  PICK_LOWER: 0.65,
  LOCK_HOLD: 0.3,
  HOIST_UP: 0.65,
  TROLLEY_MOVE: 0.85,
  PLACE_LOWER: 0.65,
  UNLOCK_RELEASE: 0.28,
  RETRACT: 0.55,
};

const _boxColor = new THREE.Color();

function getBayRangeForCrane(code: string, sizeClass: 'BIG' | 'SMALL'): [number, number] {
  const maxBay = sizeClass === 'BIG' ? 11 : 5;
  const mid = Math.ceil(maxBay / 2);
  if (code === 'STS-01' || code === 'STS-03' || code === 'STS-05' || code === 'STS-07' || code === 'BMCT-STS-01' || code === 'BMCT-STS-03') {
    return [1, mid];
  }
  if (code === 'STS-02' || code === 'STS-04' || code === 'STS-06' || code === 'STS-08' || code === 'BMCT-STS-02' || code === 'BMCT-STS-04') {
    return [mid + 1, maxBay];
  }
  return [1, maxBay];
}

function stepStsCraneMachine(
  m: StsCraneMachine,
  craneCode: string,
  dockId: string,
  craneX: number,
  craneZ: number,
  craneRotY: number,
  baseY: number,
  sy: number,
  isOperational: boolean,
  weatherHold: boolean,
  isBpcl: boolean,
  dt: number
) {
  ensureLedgerInitialized();
  const parkY = baseY + 3.85 * sy;
  const highCarryY = baseY + (isBpcl ? 3.2 : 4.25) * sy;
  const shipPickY = baseY + (isBpcl ? 1.55 : 2.15) * sy;
  const truckPickY = baseY + 0.92;
  const cs = Math.cos(craneRotY);
  const sn = Math.sin(craneRotY);

  const bayAnchor = BAY_ANCHORS[craneCode];
  const truckLxDefault = bayAnchor
    ? THREE.MathUtils.clamp((bayAnchor.x - craneX) * cs - (bayAnchor.z - craneZ) * sn, -5.5, 5.5)
    : isBpcl
      ? 3.7
      : 3.1;
  const shipLxDefault = craneCode.startsWith('BMCT-') ? -6.4 : isBpcl ? -5.6 : -4.8;

  if (!isOperational || weatherHold) {
    if (!isOperational || !m.holdsContainer) {
      m.phase = 'IDLE_STANDBY';
      m.trolleyLx = THREE.MathUtils.lerp(m.trolleyLx, 0.2, Math.min(1, dt * 4));
      m.spreaderY = THREE.MathUtils.lerp(m.spreaderY, parkY, Math.min(1, dt * 4));
      m.holdsContainer = false;
      m.clampActive = false;
    }
    liveStsStatus.set(craneCode, {
      state: weatherHold ? 'STORM HOLD' : 'MAINT',
      dockId,
      isActive: false,
    });
    return;
  }

  const lock = getBayLock(craneCode);
  let assignedShip = null;
  for (const sh of liveShipHandshake.values()) {
    if (craneCode.startsWith('BMCT-')) {
      const wantShipId = craneCode === 'BMCT-STS-01' || craneCode === 'BMCT-STS-02' ? 'BMCT-V1' : 'BMCT-V2';
      if (sh.shipId === wantShipId) {
        assignedShip = sh;
        break;
      }
    } else if (sh.dockId === dockId && sh.shipId.startsWith('V-')) {
      assignedShip = sh;
      break;
    }
  }

  liveStsStatus.set(craneCode, {
    state: m.phase !== 'IDLE_STANDBY'
      ? 'ACTIVE'
      : !assignedShip
        ? 'STANDBY'
        : assignedShip.navState !== 'BERTHED_READY'
          ? 'BERTHING'
          : 'WAITING TRUCK',
    dockId,
    isActive: m.phase !== 'IDLE_STANDBY' || assignedShip?.navState === 'BERTHED_READY',
  });

  m.timer += dt;

  if (m.phase === 'IDLE_STANDBY') {
    m.trolleyLx = THREE.MathUtils.lerp(m.trolleyLx, 0.2, Math.min(1, dt * 5));
    m.spreaderY = THREE.MathUtils.lerp(m.spreaderY, parkY, Math.min(1, dt * 5));
    m.holdsContainer = false;
    m.clampActive = false;

    const shipReady = assignedShip?.navState === 'BERTHED_READY';
    const truckReady = lock.truckStoppedAtBay && !lock.transferDone;
    if (shipReady && truckReady && assignedShip) {
      const [minBay, maxBay] = getBayRangeForCrane(craneCode, assignedShip.sizeClass);
      const isExport = m.isExport;
      if (!isExport && lock.transferMode === 'PICK') {
        const picked =
          reserveTopShipContainer(assignedShip.shipId, craneCode, minBay, maxBay) ??
          reserveTopShipContainer(assignedShip.shipId, craneCode, 1, 15);
        if (picked) {
          m.shipId = assignedShip.shipId;
          m.containerId = picked.id;
          m.containerColor = picked.colorHex;
          m.targetSlot = null;
          m.shipLocalX = shipLxDefault;
          m.truckLocalX = truckLxDefault;
          m.phase = 'ALIGN_GANTRY';
          m.timer = 0;
        }
      } else if (isExport && lock.transferMode === 'DROP' && lock.containerId) {
        const box = containerMap.get(lock.containerId);
        const slot =
          reserveOpenShipSlot(assignedShip.shipId, assignedShip.sizeClass, minBay, maxBay) ??
          reserveOpenShipSlot(assignedShip.shipId, assignedShip.sizeClass, 1, 15);
        if (box && slot) {
          m.shipId = assignedShip.shipId;
          m.containerId = box.id;
          m.containerColor = box.colorHex;
          m.targetSlot = slot;
          m.shipLocalX = shipLxDefault;
          m.truckLocalX = truckLxDefault;
          m.phase = 'ALIGN_GANTRY';
          m.timer = 0;
        }
      }
    }
    return;
  }

  const pickX = m.isExport ? m.truckLocalX : m.shipLocalX;
  const placeX = m.isExport ? m.shipLocalX : m.truckLocalX;
  const pickY = m.isExport ? truckPickY : shipPickY;
  const placeY = m.isExport ? shipPickY : truckPickY;
  const dur = PHASE_DURATIONS[m.phase];
  const u = Math.min(1, m.timer / dur);

  switch (m.phase) {
    case 'ALIGN_GANTRY': {
      m.trolleyLx = THREE.MathUtils.lerp(m.trolleyLx, pickX, Math.min(1, dt * 6));
      m.spreaderY = THREE.MathUtils.lerp(m.spreaderY, highCarryY, Math.min(1, dt * 5));
      if (u >= 1) {
        m.phase = 'PICK_LOWER';
        m.timer = 0;
      }
      break;
    }
    case 'PICK_LOWER': {
      m.trolleyLx = pickX;
      m.spreaderY = THREE.MathUtils.lerp(highCarryY, pickY, u);
      if (u >= 1) {
        if (m.containerId) {
          setContainerState(m.containerId, 'ON_STS_CRANE', { craneId: craneCode });
        }
        m.holdsContainer = true;
        m.clampActive = true;
        m.phase = 'LOCK_HOLD';
        m.timer = 0;
      }
      break;
    }
    case 'LOCK_HOLD': {
      m.trolleyLx = pickX;
      m.spreaderY = pickY;
      m.holdsContainer = true;
      m.clampActive = true;
      if (u >= 1) {
        m.phase = 'HOIST_UP';
        m.timer = 0;
      }
      break;
    }
    case 'HOIST_UP': {
      m.trolleyLx = pickX;
      m.spreaderY = THREE.MathUtils.lerp(pickY, highCarryY, u);
      m.holdsContainer = true;
      m.clampActive = true;
      if (u >= 1) {
        m.phase = 'TROLLEY_MOVE';
        m.timer = 0;
      }
      break;
    }
    case 'TROLLEY_MOVE': {
      const ease = u * u * (3 - 2 * u);
      m.trolleyLx = THREE.MathUtils.lerp(pickX, placeX, ease);
      m.spreaderY = highCarryY;
      m.holdsContainer = true;
      m.clampActive = true;
      if (u >= 1) {
        m.phase = 'PLACE_LOWER';
        m.timer = 0;
      }
      break;
    }
    case 'PLACE_LOWER': {
      m.trolleyLx = placeX;
      m.spreaderY = THREE.MathUtils.lerp(highCarryY, placeY, u);
      m.holdsContainer = true;
      m.clampActive = true;
      if (u >= 1) {
        if (m.containerId) {
          if (m.isExport && m.shipId && m.targetSlot) {
            setContainerState(
              m.containerId,
              'ON_SHIP',
              {
                shipId: m.shipId,
                bay: m.targetSlot.bay,
                row: m.targetSlot.row,
                tier: m.targetSlot.tier,
              },
              { clearReservation: true, markExport: true }
            );
            lock.transferDone = true;
          } else {
            setContainerState(m.containerId, 'ON_TRUCK', {
              truckId: lock.occupiedByTruckId ?? undefined,
            });
            lock.containerId = m.containerId;
            lock.transferDone = true;
          }
        }
        m.holdsContainer = false;
        m.clampActive = false;
        m.phase = 'UNLOCK_RELEASE';
        m.timer = 0;
      }
      break;
    }
    case 'UNLOCK_RELEASE': {
      m.trolleyLx = placeX;
      m.spreaderY = placeY;
      m.holdsContainer = false;
      m.clampActive = false;
      if (u >= 1) {
        m.phase = 'RETRACT';
        m.timer = 0;
      }
      break;
    }
    case 'RETRACT': {
      m.trolleyLx = THREE.MathUtils.lerp(placeX, 0.2, u);
      m.spreaderY = THREE.MathUtils.lerp(placeY, parkY, u);
      m.holdsContainer = false;
      m.clampActive = false;
      if (u >= 1) {
        m.phase = 'IDLE_STANDBY';
        m.timer = 0;
        m.containerId = null;
        m.shipId = null;
        m.targetSlot = null;
      }
      break;
    }
  }
}

const BMCT_STS_SPECS = BMCT_STS_CRANE_POSITIONS.map((c, i) => ({
  ...c,
  baseY: BMCT_TOP_Y,
  phase: i * 0.23,
}));

const JNPT_BLUE = '#1d64b8';
const PIER_TOP_Y = 0.62;

const modeBadgeCache = new Map<string, THREE.CanvasTexture>();
function getCraneModeBadgeTexture(mode: 'IMPORT UNLOAD' | 'EXPORT LOAD'): THREE.CanvasTexture {
  const existing = modeBadgeCache.get(mode);
  if (existing) return existing;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const isExport = mode === 'EXPORT LOAD';
  ctx.fillStyle = isExport ? 'rgba(120, 53, 15, 0.92)' : 'rgba(12, 74, 110, 0.92)';
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = isExport ? '#F59E0B' : '#22D3EE';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 60);
  ctx.fillStyle = isExport ? '#FDE68A' : '#A5F3FC';
  ctx.font = '800 22px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(mode, 128, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  modeBadgeCache.set(mode, tex);
  return tex;
}

interface StsSharedGeos {
  blueStructure: THREE.BufferGeometry;
  orangeBogies: THREE.BufferGeometry;
  whiteMachinery: THREE.BufferGeometry;
  steelCablesAndReel: THREE.BufferGeometry;
  signPlanes: THREE.BufferGeometry;
  trolleyCab: THREE.BufferGeometry;
  hoistCablesUnit: THREE.BufferGeometry;
  spreaderBar: THREE.BufferGeometry;
}

let cachedStsGeos: StsSharedGeos | null = null;

function createCableSeg(
  a: [number, number, number],
  b: [number, number, number],
  radius = 0.045
): { geo: THREE.BufferGeometry; pos: [number, number, number]; rot: [number, number, number] } {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const dist = va.distanceTo(vb);
  const mid = new THREE.Vector3().addVectors(va, vb).multiplyScalar(0.5);
  const dir = new THREE.Vector3().subVectors(vb, va).normalize();
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const euler = new THREE.Euler().setFromQuaternion(quat);
  const geo = new THREE.CylinderGeometry(radius, radius, dist, 5);
  return { geo, pos: [mid.x, mid.y, mid.z], rot: [euler.x, euler.y, euler.z] };
}

function getSharedStsGeos(): StsSharedGeos {
  if (cachedStsGeos) return cachedStsGeos;

  const halfSpan = 2.075; // Exact match to Step 2 steel rails (-2.85 and +1.30 around lx=-0.775)
  const legZ = 1.15;
  const H_TOP = 5.15;
  const APEX_Y = 7.45;

  const legGeo = new THREE.BoxGeometry(0.32, H_TOP, 0.34);
  const lowerBeamGeo = new THREE.BoxGeometry(halfSpan * 2 + 0.55, 0.42, 0.36);
  const upperBeamGeo = new THREE.BoxGeometry(halfSpan * 2 + 0.75, 0.54, 0.44);
  const sideTieGeo = new THREE.BoxGeometry(0.28, 0.28, legZ * 2 + 0.3);
  const boomMainGeo = new THREE.BoxGeometry(11.8, 0.36, 1.1);
  const apexPostGeo = new THREE.BoxGeometry(0.24, APEX_Y - H_TOP, 0.24);
  const apexTopGeo = new THREE.BoxGeometry(0.28, 0.26, legZ * 2 + 0.3);

  const blueParts: GeometryPart[] = [];

  for (const lx of [-halfSpan, halfSpan]) {
    for (const lz of [-legZ, legZ]) {
      blueParts.push({ geo: legGeo, pos: [lx, H_TOP * 0.5 + 0.3, lz] });
    }
    blueParts.push({ geo: sideTieGeo, pos: [lx, 2.55, 0] });
    blueParts.push({ geo: sideTieGeo, pos: [lx, H_TOP + 0.1, 0] });
    // Diagonal X-brace on side portal
    const d1 = createCableSeg([lx, 0.7, -legZ], [lx, H_TOP - 0.1, legZ], 0.09);
    const d2 = createCableSeg([lx, 0.7, legZ], [lx, H_TOP - 0.1, -legZ], 0.09);
    blueParts.push({ geo: d1.geo, pos: d1.pos, rot: d1.rot });
    blueParts.push({ geo: d2.geo, pos: d2.pos, rot: d2.rot });
  }

  // Double JNPT crossbeams on both Z faces (front/back)
  for (const lz of [-legZ, legZ]) {
    blueParts.push({ geo: lowerBeamGeo, pos: [0, 2.65, lz] });
    blueParts.push({ geo: upperBeamGeo, pos: [0, 4.92, lz] });
    blueParts.push({ geo: apexPostGeo, pos: [-0.25, (H_TOP + APEX_Y) * 0.5, lz] });
    // Diagonal cross-brace between legs
    const cd = createCableSeg([-halfSpan, 2.7, lz], [halfSpan, 4.8, lz], 0.09);
    blueParts.push({ geo: cd.geo, pos: cd.pos, rot: cd.rot });
  }
  blueParts.push({ geo: apexTopGeo, pos: [-0.25, APEX_Y, 0] });
  // Cantilevered horizontal boom spanning -7.5 seaward over ship -> +4.3 landward over apron + safety handrails
  blueParts.push({ geo: boomMainGeo, pos: [-1.6, H_TOP + 0.12, 0] });
  const railGeo = new THREE.BoxGeometry(11.6, 0.14, 0.05);
  blueParts.push({ geo: railGeo, pos: [-1.6, H_TOP + 0.44, -0.54] });
  blueParts.push({ geo: railGeo, pos: [-1.6, H_TOP + 0.44, 0.54] });

  const blueStructure = buildMergedGeometry(blueParts);
  railGeo.dispose();
  legGeo.dispose();
  lowerBeamGeo.dispose();
  upperBeamGeo.dispose();
  sideTieGeo.dispose();
  boomMainGeo.dispose();
  apexPostGeo.dispose();
  apexTopGeo.dispose();
  blueParts.forEach((p) => {
    if (p.geo !== legGeo) p.geo.dispose();
  });

  // Orange multi-wheel rail bogies riding on the twin steel rails
  const sillGeo = new THREE.BoxGeometry(0.46, 0.34, legZ * 2 + 0.95);
  const wheelGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.18, 8);
  const bogieParts: GeometryPart[] = [
    { geo: sillGeo, pos: [-halfSpan, 0.25, 0] },
    { geo: sillGeo, pos: [halfSpan, 0.25, 0] },
  ];
  for (const lx of [-halfSpan, halfSpan]) {
    for (const wz of [-legZ - 0.35, -legZ + 0.35, legZ - 0.35, legZ + 0.35]) {
      bogieParts.push({ geo: wheelGeo, pos: [lx, 0.14, wz], rot: [0, 0, Math.PI / 2] });
    }
  }
  const orangeBogies = buildMergedGeometry(bogieParts);
  sillGeo.dispose();
  wheelGeo.dispose();

  // White machinery house + stairs landing
  const mHouse = new THREE.BoxGeometry(2.1, 0.85, 1.55);
  const stairBox = new THREE.BoxGeometry(0.35, 0.65, 1.2);
  const whiteMachinery = buildMergedGeometry([
    { geo: mHouse, pos: [2.6, H_TOP + 0.72, 0] },
    { geo: stairBox, pos: [halfSpan + 0.25, 2.2, 0.75] },
  ]);
  mHouse.dispose();
  stairBox.dispose();

  // Forestay/backstay boom tension cables + mounted cable reel drum on landward leg
  const reelCyl = new THREE.CylinderGeometry(0.46, 0.46, 0.32, 12);
  const cableParts: GeometryPart[] = [
    { geo: reelCyl, pos: [halfSpan + 0.22, 2.25, 0], rot: [Math.PI / 2, 0, 0] },
  ];
  for (const lz of [-0.65, 0.65]) {
    const f1 = createCableSeg([-0.25, APEX_Y, lz], [-7.2, H_TOP + 0.28, lz], 0.042);
    const f2 = createCableSeg([-0.25, APEX_Y, lz], [-4.1, H_TOP + 0.28, lz], 0.038);
    const b1 = createCableSeg([-0.25, APEX_Y, lz], [4.0, H_TOP + 0.28, lz], 0.042);
    cableParts.push(
      { geo: f1.geo, pos: f1.pos, rot: f1.rot },
      { geo: f2.geo, pos: f2.pos, rot: f2.rot },
      { geo: b1.geo, pos: b1.pos, rot: b1.rot }
    );
  }
  const steelCablesAndReel = buildMergedGeometry(cableParts);
  reelCyl.dispose();
  cableParts.forEach((p) => {
    if (p.geo !== reelCyl) p.geo.dispose();
  });

  // Upper & Lower JNPT signage planes (merged front + back faces)
  const upSign = new THREE.PlaneGeometry(3.8, 0.5);
  const lowSign = new THREE.PlaneGeometry(3.2, 0.36);
  const signPlanes = buildMergedGeometry([
    { geo: upSign, pos: [0, 4.92, legZ + 0.24], rot: [0, 0, 0] },
    { geo: upSign, pos: [0, 4.92, -legZ - 0.24], rot: [0, Math.PI, 0] },
    { geo: lowSign, pos: [0, 2.65, legZ + 0.2], rot: [0, 0, 0] },
    { geo: lowSign, pos: [0, 2.65, -legZ - 0.2], rot: [0, Math.PI, 0] },
  ]);
  upSign.dispose();
  lowSign.dispose();

  // Rolling trolley + suspended operator cab
  const trTop = new THREE.BoxGeometry(0.85, 0.22, 1.35);
  const trCab = new THREE.BoxGeometry(0.45, 0.42, 0.55);
  const trolleyCab = buildMergedGeometry([
    { geo: trTop, pos: [0, 0, 0] },
    { geo: trCab, pos: [0.1, -0.35, 0.45] },
  ]);
  trTop.dispose();
  trCab.dispose();

  // 4 taut hoist cables (unit height = 1 from y=0 down to y=-1)
  const hc = new THREE.CylinderGeometry(0.022, 0.022, 1, 5);
  const hoistCablesUnit = buildMergedGeometry([
    { geo: hc, pos: [-0.22, -0.5, -0.45] },
    { geo: hc, pos: [0.22, -0.5, -0.45] },
    { geo: hc, pos: [-0.22, -0.5, 0.45] },
    { geo: hc, pos: [0.22, -0.5, 0.45] },
  ]);
  hc.dispose();

  // Yellow-and-black telescopic container spreader
  const spreaderBar = new THREE.BoxGeometry(0.56, 0.14, 1.28);

  cachedStsGeos = {
    blueStructure,
    orangeBogies,
    whiteMachinery,
    steelCablesAndReel,
    signPlanes,
    trolleyCab,
    hoistCablesUnit,
    spreaderBar,
  };
  return cachedStsGeos;
}

const _mObj = new THREE.Object3D();
const _ledColor = new THREE.Color();

export function Step3StsCranes({
  onSelectCrane,
}: {
  onSelectCrane: (craneId: string) => void;
}) {
  const craneIds = usePortStore(useShallow((s) => s.cranes.map((c) => c.id)));
  const cranes = useMemo(() => usePortStore.getState().cranes, [craneIds]);

  const geos = useMemo(() => getSharedStsGeos(), []);
  const signTex = useMemo(() => getJnptCraneSignTexture(), []);
  const importBadgeTex = useMemo(() => getCraneModeBadgeTexture('IMPORT UNLOAD'), []);
  const exportBadgeTex = useMemo(() => getCraneModeBadgeTexture('EXPORT LOAD'), []);
  const curbPbr = useMemo(() => getSafetyCurbTextures(2), []);
  const cargoPbr = useMemo(() => getContainerTextureSet('tex'), []);

  const blueRef = useRef<THREE.InstancedMesh>(null);
  const orangeRef = useRef<THREE.InstancedMesh>(null);
  const whiteRef = useRef<THREE.InstancedMesh>(null);
  const cablesRef = useRef<THREE.InstancedMesh>(null);
  const signsRef = useRef<THREE.InstancedMesh>(null);
  const trolleyRef = useRef<THREE.InstancedMesh>(null);
  const hoistRef = useRef<THREE.InstancedMesh>(null);
  const spreaderRef = useRef<THREE.InstancedMesh>(null);
  const ledRef = useRef<THREE.InstancedMesh>(null);
  const heldBoxRef = useRef<THREE.InstancedMesh>(null);
  const importBadgeRef = useRef<THREE.InstancedMesh>(null);
  const exportBadgeRef = useRef<THREE.InstancedMesh>(null);
  const machinesRef = useRef<Map<string, StsCraneMachine>>(new Map());

  const getMachine = (code: string, isExport: boolean): StsCraneMachine => {
    let m = machinesRef.current.get(code);
    if (!m) {
      m = {
        phase: 'IDLE_STANDBY',
        timer: 0,
        isExport,
        shipId: null,
        containerId: null,
        containerColor: '#2c86b8',
        targetSlot: null,
        shipLocalX: -4.8,
        truckLocalX: 3.1,
        trolleyLx: 0.2,
        spreaderY: 4.4,
        holdsContainer: false,
        clampActive: false,
      };
      machinesRef.current.set(code, m);
    }
    return m;
  };

  useFrame((_, rawDelta) => {
    const {
      cranes: liveCranes,
      simPaused,
      simSpeed,
      weatherMode,
      weatherAffectsOps,
    } = usePortStore.getState();
    const wPreset = WEATHER_PRESETS[weatherMode];
    const craneHold = weatherAffectsOps && wPreset.craneHold;
    const dt = simPaused
      ? 0
      : Math.min(rawDelta, 0.05) * simSpeed * (weatherAffectsOps ? wPreset.craneSpeedMult : 1);

    for (let i = 0; i < liveCranes.length; i++) {
      const c = liveCranes[i];
      const isBpcl = c.dockId === 'DOCK-06';
      const baseY = isBpcl ? 0.58 : PIER_TOP_Y;

      const sy = c.sizeClass === 'BIG' ? 1.0 : 0.72;
      const sx = isBpcl ? 0.68 : 1.0;
      const sz = c.sizeClass === 'BIG' ? 1.0 : 0.74;

      _mObj.position.set(c.x, baseY, c.z);
      _mObj.rotation.set(0, c.rotY, 0);
      _mObj.scale.set(sx, sy, sz);
      _mObj.updateMatrix();
      blueRef.current?.setMatrixAt(i, _mObj.matrix);
      orangeRef.current?.setMatrixAt(i, _mObj.matrix);
      whiteRef.current?.setMatrixAt(i, _mObj.matrix);
      cablesRef.current?.setMatrixAt(i, _mObj.matrix);
      signsRef.current?.setMatrixAt(i, _mObj.matrix);

      const isExport = c.code === 'STS-03' || c.code === 'STS-05';
      const machine = getMachine(c.code, isExport);
      stepStsCraneMachine(
        machine,
        c.code,
        c.dockId,
        c.x,
        c.z,
        c.rotY,
        baseY,
        sy,
        c.status === 'ACTIVE',
        craneHold,
        isBpcl,
        dt
      );

      const boomY = baseY + 5.15 * sy;
      const trolleyLx = machine.trolleyLx;
      const spreaderWorldY = machine.spreaderY;

      const cs = Math.cos(c.rotY);
      const sn = Math.sin(c.rotY);
      const wx = c.x + trolleyLx * cs;
      const wz = c.z - trolleyLx * sn;

      _mObj.position.set(wx, boomY - 0.08, wz);
      _mObj.rotation.set(0, c.rotY, 0);
      _mObj.scale.set(c.sizeClass === 'BIG' ? 1 : 0.82, c.sizeClass === 'BIG' ? 1 : 0.82, c.sizeClass === 'BIG' ? 1 : 0.82);
      _mObj.updateMatrix();
      trolleyRef.current?.setMatrixAt(i, _mObj.matrix);

      const cableLen = Math.max(0.25, boomY - 0.15 - spreaderWorldY);
      _mObj.position.set(wx, boomY - 0.15, wz);
      _mObj.rotation.set(0, c.rotY, 0);
      _mObj.scale.set(1, cableLen, 1);
      _mObj.updateMatrix();
      hoistRef.current?.setMatrixAt(i, _mObj.matrix);

      _mObj.position.set(wx, spreaderWorldY, wz);
      _mObj.rotation.set(0, c.rotY, 0);
      _mObj.scale.set(1, 1, 1);
      _mObj.updateMatrix();
      spreaderRef.current?.setMatrixAt(i, _mObj.matrix);

      const isActive = machine.phase !== 'IDLE_STANDBY';
      _mObj.position.set(wx, spreaderWorldY + 0.14, wz);
      _mObj.scale.set(1, 1, 1);
      _mObj.updateMatrix();
      ledRef.current?.setMatrixAt(i, _mObj.matrix);
      _ledColor.set(
        c.status === 'MAINTENANCE' || craneHold
          ? '#f59e0b'
          : machine.clampActive
            ? '#22c55e'
            : isActive
              ? '#38bdf8'
              : '#f59e0b'
      );
      ledRef.current?.setColorAt(i, _ledColor);

      if (machine.holdsContainer) {
        _mObj.position.set(wx, spreaderWorldY - 0.23, wz);
        _mObj.rotation.set(0, c.rotY, 0);
        _mObj.scale.set(1, 1, 1);
        _boxColor.set(machine.containerColor);
        heldBoxRef.current?.setColorAt(i, _boxColor);
      } else {
        _mObj.position.set(wx, -20, wz);
        _mObj.scale.setScalar(0);
      }
      _mObj.updateMatrix();
      heldBoxRef.current?.setMatrixAt(i, _mObj.matrix);

      const showImport = c.status === 'ACTIVE' && !isExport;
      const showExport = c.status === 'ACTIVE' && isExport;
      _mObj.position.set(c.x + 2.4 * cs, baseY + 6.35 * sy, c.z - 2.4 * sn);
      _mObj.rotation.set(0, c.rotY + Math.PI / 2, 0);
      _mObj.scale.setScalar(showImport ? 1 : 0);
      _mObj.updateMatrix();
      importBadgeRef.current?.setMatrixAt(i, _mObj.matrix);

      _mObj.scale.setScalar(showExport ? 1 : 0);
      _mObj.updateMatrix();
      exportBadgeRef.current?.setMatrixAt(i, _mObj.matrix);
    }

    // BMCT 4th Container Terminal 4 Heavy Royal Blue STS Quay Cranes (handshake-driven)
    for (let j = 0; j < BMCT_STS_SPECS.length; j++) {
      const idx = liveCranes.length + j;
      const bc = BMCT_STS_SPECS[j];
      const cs = Math.cos(bc.rotY);
      const sn = Math.sin(bc.rotY);

      _mObj.position.set(bc.x, bc.baseY, bc.z);
      _mObj.rotation.set(0, bc.rotY, 0);
      _mObj.scale.set(1.21, 1.04, 1.02);
      _mObj.updateMatrix();
      blueRef.current?.setMatrixAt(idx, _mObj.matrix);
      orangeRef.current?.setMatrixAt(idx, _mObj.matrix);
      whiteRef.current?.setMatrixAt(idx, _mObj.matrix);
      cablesRef.current?.setMatrixAt(idx, _mObj.matrix);
      signsRef.current?.setMatrixAt(idx, _mObj.matrix);

      const isExport = j === 1; // BMCT-STS-02 is Export, BMCT-STS-01/03/04 are Import
      const machine = getMachine(bc.id, isExport);
      stepStsCraneMachine(machine, bc.id, 'DOCK-BMCT', bc.x, bc.z, bc.rotY, bc.baseY, 1.04, true, craneHold, false, dt);

      const boomY = bc.baseY + 5.15 * 1.04;
      const wx = bc.x + machine.trolleyLx * cs;
      const wz = bc.z - machine.trolleyLx * sn;

      _mObj.position.set(wx, boomY - 0.08, wz);
      _mObj.rotation.set(0, bc.rotY, 0);
      _mObj.scale.setScalar(1);
      _mObj.updateMatrix();
      trolleyRef.current?.setMatrixAt(idx, _mObj.matrix);

      _mObj.position.set(wx, boomY - 0.15, wz);
      _mObj.scale.set(1, Math.max(0.3, boomY - 0.15 - machine.spreaderY), 1);
      _mObj.updateMatrix();
      hoistRef.current?.setMatrixAt(idx, _mObj.matrix);

      _mObj.position.set(wx, machine.spreaderY, wz);
      _mObj.scale.setScalar(1);
      _mObj.updateMatrix();
      spreaderRef.current?.setMatrixAt(idx, _mObj.matrix);

      _mObj.position.set(wx, machine.spreaderY + 0.14, wz);
      _mObj.updateMatrix();
      ledRef.current?.setMatrixAt(idx, _mObj.matrix);
      _ledColor.set(
        craneHold ? '#f59e0b' : machine.clampActive ? '#22c55e' : machine.phase !== 'IDLE_STANDBY' ? '#38bdf8' : '#f59e0b'
      );
      ledRef.current?.setColorAt(idx, _ledColor);

      if (machine.holdsContainer) {
        _mObj.position.set(wx, machine.spreaderY - 0.23, wz);
        _mObj.rotation.set(0, bc.rotY, 0);
        _mObj.scale.setScalar(1);
        _boxColor.set(machine.containerColor);
        heldBoxRef.current?.setColorAt(idx, _boxColor);
      } else {
        _mObj.position.set(wx, -20, wz);
        _mObj.scale.setScalar(0);
      }
      _mObj.updateMatrix();
      heldBoxRef.current?.setMatrixAt(idx, _mObj.matrix);

      _mObj.position.set(bc.x + 2.6 * cs, bc.baseY + 6.45, bc.z - 2.6 * sn);
      _mObj.rotation.set(0, bc.rotY + Math.PI / 2, 0);
      _mObj.scale.setScalar(isExport ? 0 : 1);
      _mObj.updateMatrix();
      importBadgeRef.current?.setMatrixAt(idx, _mObj.matrix);

      _mObj.scale.setScalar(isExport ? 1 : 0);
      _mObj.updateMatrix();
      exportBadgeRef.current?.setMatrixAt(idx, _mObj.matrix);
    }

    [
      blueRef,
      orangeRef,
      whiteRef,
      cablesRef,
      signsRef,
      trolleyRef,
      hoistRef,
      spreaderRef,
      ledRef,
      heldBoxRef,
      importBadgeRef,
      exportBadgeRef,
    ].forEach((r) => {
      if (r.current) r.current.instanceMatrix.needsUpdate = true;
    });
    if (ledRef.current?.instanceColor) ledRef.current.instanceColor.needsUpdate = true;
    if (heldBoxRef.current?.instanceColor) heldBoxRef.current.instanceColor.needsUpdate = true;
  });

  const handleClick = (e: { stopPropagation: () => void; instanceId?: number }) => {
    e.stopPropagation();
    if (e.instanceId !== undefined) {
      if (cranes[e.instanceId]) {
        onSelectCrane(cranes[e.instanceId].id);
      } else {
        onSelectCrane('BMCT-STS');
      }
    }
  };

  const count = cranes.length + BMCT_STS_SPECS.length;

  return (
    <group name="Step3-JNPT-STS-Cranes">
      <instancedMesh
        ref={blueRef}
        geometry={geos.blueStructure}
        args={[undefined, undefined, count]}
        castShadow
        receiveShadow
        onClick={handleClick}
      >
        <meshStandardMaterial color={JNPT_BLUE} roughness={0.46} metalness={0.34} />
      </instancedMesh>

      <instancedMesh
        ref={orangeRef}
        geometry={geos.orangeBogies}
        args={[undefined, undefined, count]}
        onClick={handleClick}
      >
        <meshStandardMaterial color="#EA580C" roughness={0.5} metalness={0.35} />
      </instancedMesh>

      <instancedMesh
        ref={whiteRef}
        geometry={geos.whiteMachinery}
        args={[undefined, undefined, count]}
      >
        <meshStandardMaterial color="#F1F5F9" roughness={0.55} />
      </instancedMesh>

      <instancedMesh
        ref={cablesRef}
        geometry={geos.steelCablesAndReel}
        args={[undefined, undefined, count]}
      >
        <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.4} />
      </instancedMesh>

      <instancedMesh ref={signsRef} geometry={geos.signPlanes} args={[undefined, undefined, count]}>
        <meshStandardMaterial map={signTex} roughness={0.35} />
      </instancedMesh>

      <instancedMesh ref={trolleyRef} geometry={geos.trolleyCab} args={[undefined, undefined, count]}>
        <meshStandardMaterial color="#F59E0B" roughness={0.48} />
      </instancedMesh>

      <instancedMesh
        ref={hoistRef}
        geometry={geos.hoistCablesUnit}
        args={[undefined, undefined, count]}
      >
        <meshStandardMaterial color="#1E293B" metalness={0.5} roughness={0.5} />
      </instancedMesh>

      <instancedMesh
        ref={spreaderRef}
        geometry={geos.spreaderBar}
        args={[undefined, undefined, count]}
      >
        <meshStandardMaterial map={curbPbr.map} roughness={0.52} />
      </instancedMesh>

      <instancedMesh ref={ledRef} args={[undefined, undefined, count]}>
        <sphereGeometry args={[0.14, 8, 8]} />
        <meshBasicMaterial />
      </instancedMesh>

      <instancedMesh
        ref={heldBoxRef}
        args={[undefined, undefined, count]}
        castShadow
        receiveShadow
        frustumCulled={false}
      >
        <boxGeometry args={[0.48, 0.34, 1.24]} />
        <meshStandardMaterial
          bumpMap={cargoPbr.bumpMap}
          bumpScale={0.14}
          roughnessMap={cargoPbr.roughnessMap}
          roughness={0.62}
          metalness={0.28}
        />
      </instancedMesh>

      <instancedMesh ref={importBadgeRef} args={[undefined, undefined, count]}>
        <planeGeometry args={[2.1, 0.52]} />
        <meshBasicMaterial map={importBadgeTex} side={THREE.DoubleSide} transparent />
      </instancedMesh>
      <instancedMesh ref={exportBadgeRef} args={[undefined, undefined, count]}>
        <planeGeometry args={[2.1, 0.52]} />
        <meshBasicMaterial map={exportBadgeTex} side={THREE.DoubleSide} transparent />
      </instancedMesh>
    </group>
  );
}
