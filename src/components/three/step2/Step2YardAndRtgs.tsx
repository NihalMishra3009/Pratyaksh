import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore } from '../../../store/usePortStore';
import { buildMergedGeometry, type GeometryPart } from '../../../utils/geoHelpers';
import { ROAD_MARKING_Y, ROAD_SURFACE_Y } from '../base/JnpaBaseMap';
import {
  getContainerSlotOutlineTexture,
  getContainerTextureSet,
  getJnptCraneSignTexture,
  getSafetyCurbTextures,
  type ContainerBrand,
} from '../../../utils/pbrTextures';
import {
  BMCT_BLOCK_SPECS,
  BMCT_ROT_Y,
  BMCT_TOP_Y,
  bmctToWorld,
} from '../../../simulation/bmctLayout';
import {
  containerMap,
  ensureLedgerInitialized,
  ledgerCategoryToStoreCategory,
  ledgerVersions,
  setContainerState,
  shippingLineToPbrBrand,
  SHIPPING_LINE_LABEL,
  SEZ_EXPORT_BLOCK_SPECS,
  YARD_BAY_BANDS,
  YARD_BLOCK_COLUMNS,
  YARD_COL_OFFSETS,
  type ContainerEntity,
  type YardBlockId,
} from '../../../simulation/containerLedger';
import { liveYardActivity } from '../../../simulation/handshakeState';
import { WEATHER_PRESETS } from '../../../simulation/weatherConfig';
import { NO_OP_RAYCAST } from '../sharedAssets';
import {
  claimRebalanceTask,
  completeRebalanceTask,
  evaluateRebalanceTasks,
  type RebalanceMoveTask,
} from '../../../simulation/yardBalancer';

const JNPT_BLUE = '#15549A';

const ACTIVE_BRANDS: ContainerBrand[] = [
  'tex',
  'hapag',
  'cmacgm',
  'msc',
  'maersk',
  'evergreen',
  'one',
  'reefer',
];

const _rtgColor = new THREE.Color();

function getYardContainerWorldPos(c: ContainerEntity): {
  x: number;
  y: number;
  z: number;
  rotY: number;
  blockId: YardBlockId;
  rowIdx: number;
  bayIdx: number;
  tierIdx: number;
} | null {
  const blk = c.location.yardBlock;
  if (!blk) return null;
  const rowIdx = c.location.yardRow ?? 1;
  const bayIdx = c.location.yardBay ?? 1;
  const tierIdx = c.location.yardTier ?? 1;

  const sezSpec = SEZ_EXPORT_BLOCK_SPECS.find((b) => b.id === blk);
  if (sezSpec) {
    const rIdx = Math.min(sezSpec.rowOffsetsZ.length - 1, Math.max(0, rowIdx - 1));
    const wx = sezSpec.xStart + Math.max(0, bayIdx - 1) * sezSpec.xPitch;
    const wz = sezSpec.zCenter + (sezSpec.rowOffsetsZ[rIdx] ?? 0);
    const wy = 0.54 + 0.17 + (tierIdx - 1) * 0.346;
    return { x: wx, y: wy, z: wz, rotY: Math.PI / 2, blockId: blk, rowIdx, bayIdx, tierIdx };
  }

  const bmctSpec = BMCT_BLOCK_SPECS.find((b) => b.id === blk);
  if (bmctSpec) {
    const rIdx = Math.min(bmctSpec.rowOffsetsLx.length - 1, Math.max(0, rowIdx - 1));
    const bIdx = bayIdx > 12 ? 1 : 0;
    const zb = bmctSpec.zBands[bIdx] ?? bmctSpec.zBands[0];
    const localBay = Math.max(0, (bayIdx - 1) % 12);
    const lx = bmctSpec.centerLx + (bmctSpec.rowOffsetsLx[rIdx] ?? 0);
    const lz = zb.zStart + localBay * zb.bayPitch;
    const [wx, wz] = bmctToWorld(lx, lz);
    const wy = BMCT_TOP_Y + 0.17 + (tierIdx - 1) * 0.346;
    return { x: wx, y: wy, z: wz, rotY: BMCT_ROT_Y, blockId: blk, rowIdx, bayIdx, tierIdx };
  }

  const cColIdx = Math.min(YARD_BLOCK_COLUMNS.length - 1, Math.max(0, Math.floor((rowIdx - 1) / 6)));
  const rIdx = (rowIdx - 1) % 6;
  const col = YARD_BLOCK_COLUMNS[cColIdx];
  const ox = YARD_COL_OFFSETS[rIdx] ?? 0;

  let band = YARD_BAY_BANDS[0];
  for (const candidate of YARD_BAY_BANDS) {
    if (bayIdx > candidate.bandIdx * 20 && bayIdx <= candidate.bandIdx * 20 + candidate.zCount) {
      band = candidate;
      break;
    }
  }
  const localBay = Math.max(0, bayIdx - band.bandIdx * 20 - 1);
  const z = band.zStart + localBay * band.bayPitch;
  const x = col.cx + ox;
  const y = 0.49 + 0.17 + (tierIdx - 1) * 0.346;
  return { x, y, z, rotY: 0, blockId: blk, rowIdx, bayIdx, tierIdx };
}

let cachedStep2RtgGeos: {
  blueFrame: THREE.BufferGeometry;
  yellowBogies: THREE.BufferGeometry;
  rubberTires: THREE.BufferGeometry;
  trolley: THREE.BufferGeometry;
  spreaderBox: THREE.BufferGeometry;
} | null = null;

/** Wide RTG portal spanning full 6-row container blocks (halfSpan = 2.08, 5-tier clearance H = 3.10) */
function getStep2RtgGeos() {
  if (cachedStep2RtgGeos) return cachedStep2RtgGeos;

  const halfSpan = 2.08;
  const legZ = 0.78;
  const H = 3.12;

  const legGeo = new THREE.BoxGeometry(0.22, H, 0.22);
  const strutGeo = new THREE.BoxGeometry(0.24, 0.22, legZ * 2 + 0.24);
  const beamGeo = new THREE.BoxGeometry(halfSpan * 2 + 0.44, 0.40, 0.26);
  const cabGeo = new THREE.BoxGeometry(0.34, 0.30, 0.34);

  const blueParts: GeometryPart[] = [];
  for (const lx of [-halfSpan, halfSpan]) {
    blueParts.push({ geo: strutGeo, pos: [lx, H - 0.14, 0] });
    for (const lz of [-legZ, legZ]) {
      blueParts.push({ geo: legGeo, pos: [lx, H * 0.5 + 0.18, lz] });
    }
  }
  blueParts.push({ geo: beamGeo, pos: [0, H + 0.16, -legZ] });
  blueParts.push({ geo: beamGeo, pos: [0, H + 0.16, legZ] });
  blueParts.push({ geo: cabGeo, pos: [halfSpan - 0.38, H - 0.44, 0.28] });

  const blueFrame = buildMergedGeometry(blueParts);
  legGeo.dispose();
  strutGeo.dispose();
  beamGeo.dispose();
  cabGeo.dispose();

  const sillGeo = new THREE.BoxGeometry(0.32, 0.24, legZ * 2 + 0.50);
  const yellowBogies = buildMergedGeometry([
    { geo: sillGeo, pos: [-halfSpan, 0.22, 0] },
    { geo: sillGeo, pos: [halfSpan, 0.22, 0] },
  ]);
  sillGeo.dispose();

  const tireGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.12, 10);
  const tireParts: GeometryPart[] = [];
  for (const lx of [-halfSpan, halfSpan]) {
    for (const wz of [-legZ, legZ]) {
      tireParts.push({ geo: tireGeo, pos: [lx - 0.1, 0.16, wz], rot: [0, 0, Math.PI / 2] });
      tireParts.push({ geo: tireGeo, pos: [lx + 0.1, 0.16, wz], rot: [0, 0, Math.PI / 2] });
    }
  }
  const rubberTires = buildMergedGeometry(tireParts);
  tireGeo.dispose();

  const trBox = new THREE.BoxGeometry(0.68, 0.18, 1.46);
  const spBox = new THREE.BoxGeometry(0.48, 0.10, 1.38);
  const trolley = buildMergedGeometry([
    { geo: trBox, pos: [0, H + 0.12, 0] },
    { geo: spBox, pos: [0, H - 0.55, 0] },
  ]);
  trBox.dispose();
  spBox.dispose();

  const spreaderBox = new THREE.BoxGeometry(0.46, 0.34, 1.44);

  cachedStep2RtgGeos = { blueFrame, yellowBogies, rubberTires, trolley, spreaderBox };
  return cachedStep2RtgGeos;
}

function slotCoordsToWorldXZ(
  _blockId: YardBlockId,
  rowIdx: number,
  bayIdx: number
): [number, number] {
  const cColIdx = Math.min(YARD_BLOCK_COLUMNS.length - 1, Math.max(0, Math.floor((rowIdx - 1) / 6)));
  const rIdx = (rowIdx - 1) % 6;
  const col = YARD_BLOCK_COLUMNS[cColIdx];
  const ox = YARD_COL_OFFSETS[rIdx] ?? 0;
  let band = YARD_BAY_BANDS[0];
  for (const candidate of YARD_BAY_BANDS) {
    if (bayIdx > candidate.bandIdx * 20 && bayIdx <= candidate.bandIdx * 20 + candidate.zCount) {
      band = candidate;
      break;
    }
  }
  const localBay = Math.max(0, bayIdx - band.bandIdx * 20 - 1);
  return [col.cx + ox, band.zStart + localBay * band.bayPitch];
}

let cachedReachStackerGeos: {
  redChassis: THREE.BufferGeometry;
  yellowTrim: THREE.BufferGeometry;
  darkTiresCab: THREE.BufferGeometry;
  boomArm: THREE.BufferGeometry;
  levelSpreader: THREE.BufferGeometry;
} | null = null;

/** Heavy Articulated Red & Yellow Container Reach Stacker (matching Reference Image 2) */
function getSharedReachStackerGeos() {
  if (cachedReachStackerGeos) return cachedReachStackerGeos;

  const mainBody = new THREE.BoxGeometry(0.62, 0.42, 1.18);
  const counterwt = new THREE.BoxGeometry(0.64, 0.48, 0.38);
  const redChassis = buildMergedGeometry([
    { geo: mainBody, pos: [0, 0.34, -0.05] },
    { geo: counterwt, pos: [0, 0.40, -0.58] },
  ]);
  mainBody.dispose();
  counterwt.dispose();

  const stripe = new THREE.BoxGeometry(0.66, 0.12, 1.24);
  const fender = new THREE.BoxGeometry(0.76, 0.12, 0.42);
  const boomBase = new THREE.BoxGeometry(0.24, 0.28, 0.62);
  const yellowTrim = buildMergedGeometry([
    { geo: stripe, pos: [0, 0.24, -0.08] },
    { geo: fender, pos: [0, 0.34, 0.42] },
    { geo: boomBase, pos: [0, 0.68, -0.35], rot: [0.42, 0, 0] },
  ]);
  stripe.dispose();
  fender.dispose();
  boomBase.dispose();

  const fTire = new THREE.CylinderGeometry(0.24, 0.24, 0.16, 12);
  const rTire = new THREE.CylinderGeometry(0.18, 0.18, 0.13, 10);
  const cab = new THREE.BoxGeometry(0.42, 0.38, 0.44);
  const darkTiresCab = buildMergedGeometry([
    { geo: fTire, pos: [-0.34, 0.24, 0.42], rot: [0, 0, Math.PI / 2] },
    { geo: fTire, pos: [0.34, 0.24, 0.42], rot: [0, 0, Math.PI / 2] },
    { geo: rTire, pos: [-0.30, 0.18, -0.52], rot: [0, 0, Math.PI / 2] },
    { geo: rTire, pos: [0.30, 0.18, -0.52], rot: [0, 0, Math.PI / 2] },
    { geo: cab, pos: [0, 0.72, 0.14] },
  ]);
  fTire.dispose();
  rTire.dispose();
  cab.dispose();

  // Separate boom arm (pivots) and self-leveling spreader (stays dead horizontal netPitch=0)
  const arm = new THREE.BoxGeometry(0.20, 0.18, 1.48);
  const boomArm = buildMergedGeometry([{ geo: arm, pos: [0, 0.32, 0.68], rot: [-0.42, 0, 0] }]);
  arm.dispose();

  const sprd = new THREE.BoxGeometry(0.50, 0.10, 1.38);
  const twistBeam = new THREE.BoxGeometry(0.58, 0.08, 0.22);
  const levelSpreader = buildMergedGeometry([
    { geo: sprd, pos: [0, 0, 0] },
    { geo: twistBeam, pos: [0, -0.05, -0.54] },
    { geo: twistBeam, pos: [0, -0.05, 0.54] },
  ]);
  sprd.dispose();
  twistBeam.dispose();

  cachedReachStackerGeos = { redChassis, yellowTrim, darkTiresCab, boomArm, levelSpreader };
  return cachedReachStackerGeos;
}

const blockSignCache = new Map<string, THREE.CanvasTexture>();
function getBlockSignTexture(label: string): THREE.CanvasTexture {
  const existing = blockSignCache.get(label);
  if (existing) return existing;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, 250, 58);
  ctx.fillStyle = '#FDE047';
  ctx.font = '900 28px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  blockSignCache.set(label, tex);
  return tex;
}

const _occDummy = new THREE.Object3D();

interface YardBrandEntry {
  c: ContainerEntity;
  x: number;
  y: number;
  z: number;
  rotY: number;
  blockId: YardBlockId;
  rowIdx: number;
  bayIdx: number;
  tierIdx: number;
}

function ContainerBrandBatch({
  brand,
  sharedBoxGeo,
}: {
  brand: ContainerBrand;
  sharedBoxGeo: THREE.BoxGeometry;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const pbr = useMemo(() => getContainerTextureSet(brand), [brand]);
  const lastVerRef = useRef(-1);
  const entriesRef = useRef<YardBrandEntry[]>([]);

  useFrame(() => {
    const inst = meshRef.current;
    if (!inst) return;
    ensureLedgerInitialized();

    if (lastVerRef.current === ledgerVersions.yard) return;
    lastVerRef.current = ledgerVersions.yard;

    const list: YardBrandEntry[] = [];
    for (const c of containerMap.values()) {
      if (c.state !== 'IN_YARD') continue;
      if (shippingLineToPbrBrand(c.shippingLine) !== brand) continue;
      const pos = getYardContainerWorldPos(c);
      if (!pos) continue;
      list.push({ c, ...pos });
    }
    entriesRef.current = list;

    const cap = Math.min(list.length, 1500);
    inst.count = cap;
    for (let idx = 0; idx < cap; idx++) {
      const s = list[idx];
      _occDummy.position.set(s.x, s.y, s.z);
      _occDummy.rotation.set(0, s.rotY, 0);
      _occDummy.scale.setScalar(1);
      _occDummy.updateMatrix();
      inst.setMatrixAt(idx, _occDummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (!inst.boundingSphere || inst.boundingSphere.radius < 1500) {
      inst.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2500);
    }
  });

  return (
    <instancedMesh
      ref={meshRef}
      geometry={sharedBoxGeo}
      args={[undefined, undefined, 1500]}
      castShadow={false}
      receiveShadow
      frustumCulled={false}
      onClick={(e) => {
        if (e.instanceId === undefined) return;
        const entry = entriesRef.current[e.instanceId];
        if (!entry) return;
        e.stopPropagation();
        const { c, x, y, z, rotY, blockId, rowIdx, bayIdx, tierIdx } = entry;
        usePortStore.getState().selectContainer({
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
          carrierKind: 'yard',
          carrierId: blockId,
          locationText: `Stacked in ${blockId.startsWith('BMCT') ? `BMCT (${blockId})` : blockId} · Row ${rowIdx} · Bay ${bayIdx} · Tier ${tierIdx}`,
          worldPos: [x, y, z],
          rotY,
        });
      }}
    >
      <meshStandardMaterial
        map={pbr.map}
        bumpMap={typeof window !== 'undefined' && window.innerWidth < 768 ? undefined : pbr.bumpMap}
        bumpScale={0.14}
        roughnessMap={typeof window !== 'undefined' && window.innerWidth < 768 ? undefined : pbr.roughnessMap}
        roughness={0.62}
        metalness={0.24}
      />
    </instancedMesh>
  );
}

const _animObj = new THREE.Object3D();

export function Step2YardAndRtgs({
  onSelectSection,
  onSelectBlock,
}: {
  onSelectSection: (id: string) => void;
  onSelectBlock?: (blockId: string) => void;
}) {
  const sharedBoxGeo = useMemo(() => new THREE.BoxGeometry(0.46, 0.34, 1.44), []);
  const rtgGeos = useMemo(() => getStep2RtgGeos(), []);
  const reachGeos = useMemo(() => getSharedReachStackerGeos(), []);
  const jnptSignTex = useMemo(() => getJnptCraneSignTexture(), []);
  const curbPbr = useMemo(() => getSafetyCurbTextures(2), []);

  const slotOutlineTex = useMemo(() => getContainerSlotOutlineTexture(), []);

  // Build ground bay outlines, RTG runways, 18 RTGs, 8 Reach Stackers, & Utility Islands (Yard Blvd & markings in RoadGraphMesh)
  const {
    groundSlots,
    runways,
    rtgPositions,
    reachStackers,
    floodlights,
    blockBadges,
    stagedTrailers,
  } = useMemo(() => {
    const gSlots: { x: number; y: number; z: number; rotY: number }[] = [];
    const blockColumns = [
      { cx: -0.35, halfSpan: 2.08 },
      { cx: 5.25, halfSpan: 2.08 },
      { cx: 16.05, halfSpan: 2.08 },
      { cx: 21.75, halfSpan: 2.08 },
    ];
    const colOffsets = [-1.25, -0.75, -0.25, 0.25, 0.75, 1.25];
    const yardTopY = 0.49;

    const bayBands: {
      blockId: 'BLOCK-A' | 'BLOCK-B' | 'BLOCK-C' | 'BLOCK-D';
      zStart: number;
      zCount: number;
      bayPitch: number;
      maxTiers: number;
      secId: string;
    }[] = [
      { blockId: 'BLOCK-A', zStart: -69.5, zCount: 11, bayPitch: 1.62, maxTiers: 5, secId: 'SEC-A' },
      { blockId: 'BLOCK-A', zStart: -46.2, zCount: 14, bayPitch: 1.62, maxTiers: 5, secId: 'SEC-A' },
      { blockId: 'BLOCK-B', zStart: -17.8, zCount: 19, bayPitch: 1.62, maxTiers: 5, secId: 'SEC-A' },
      { blockId: 'BLOCK-C', zStart: 20.8, zCount: 12, bayPitch: 1.62, maxTiers: 5, secId: 'SEC-A' },
      { blockId: 'BLOCK-D', zStart: 46.8, zCount: 13, bayPitch: 1.62, maxTiers: 5, secId: 'SEC-B' },
      { blockId: 'BLOCK-D', zStart: 74.4, zCount: 10, bayPitch: 1.62, maxTiers: 4, secId: 'SEC-B' },
    ];

    bayBands.forEach((band) => {
      blockColumns.forEach((col) => {
        for (let bay = 0; bay < band.zCount; bay++) {
          const z = band.zStart + bay * band.bayPitch;
          colOffsets.forEach((ox) => {
            gSlots.push({ x: col.cx + ox, y: yardTopY + 0.025, z, rotY: 0 });
          });
        }
      });
    });

    const rws: { x: number; z: number; len: number; rotY: number }[] = [];
    blockColumns.forEach((col) => {
      bayBands.forEach((band) => {
        const spanLen = band.zCount * band.bayPitch + 0.6;
        const midZ = band.zStart + (band.zCount - 1) * band.bayPitch * 0.5;
        rws.push({ x: col.cx - col.halfSpan, z: midZ, len: spanLen, rotY: 0 });
        rws.push({ x: col.cx + col.halfSpan, z: midZ, len: spanLen, rotY: 0 });
      });
    });

    // Expanded 4-row multi-tier BMCT Blocks (BMCT-W1, BMCT-W2, BMCT-E1, BMCT-E2)
    BMCT_BLOCK_SPECS.forEach((spec) => {
      spec.zBands.forEach((zb) => {
        for (let bay = 0; bay < zb.bayCount; bay++) {
          const lz = zb.zStart + bay * zb.bayPitch;
          spec.rowOffsetsLx.forEach((rx) => {
            const [wx, wz] = bmctToWorld(spec.centerLx + rx, lz);
            gSlots.push({ x: wx, y: BMCT_TOP_Y + 0.025, z: wz, rotY: BMCT_ROT_Y });
          });
        }
        const bandLen = zb.bayCount * zb.bayPitch + 0.8;
        const midLz = zb.zStart + (zb.bayCount - 1) * zb.bayPitch * 0.5;
        const [rx1, rz1] = bmctToWorld(spec.runwayLeftLx, midLz);
        const [rx2, rz2] = bmctToWorld(spec.runwayRightLx, midLz);
        rws.push({ x: rx1, z: rz1, len: bandLen, rotY: BMCT_ROT_Y });
        rws.push({ x: rx2, z: rz2, len: bandLen, rotY: BMCT_ROT_Y });
      });
    });

    // 12 Main Yard JNPT Royal Blue RTG Cranes + 8 BMCT RTGs = 20 RTGs
    const rtgs: {
      x: number;
      y: number;
      z: number;
      rotY: number;
      tx: number;
      halfSpanScale: number;
      animatePatrol: boolean;
      phase: number;
      blockId: string;
    }[] = [
      // BLOCK-A (North & South bands — full multi-column RTG coverage)
      { x: -0.35, y: 0.48, z: -61.0, rotY: 0, tx: -0.5, halfSpanScale: 1.0, animatePatrol: true, phase: 0.0, blockId: 'BLOCK-A' },
      { x: 5.25, y: 0.48, z: -62.5, rotY: 0, tx: 0.4, halfSpanScale: 1.0, animatePatrol: true, phase: 0.22, blockId: 'BLOCK-A' },
      { x: 16.05, y: 0.48, z: -59.5, rotY: 0, tx: 0.6, halfSpanScale: 1.0, animatePatrol: true, phase: 0.48, blockId: 'BLOCK-A' },
      { x: 21.75, y: 0.48, z: -63.0, rotY: 0, tx: -0.4, halfSpanScale: 1.0, animatePatrol: false, phase: 0.72, blockId: 'BLOCK-A' },
      { x: -0.35, y: 0.48, z: -34.0, rotY: 0, tx: -0.3, halfSpanScale: 1.0, animatePatrol: true, phase: 0.14, blockId: 'BLOCK-A' },
      { x: 5.25, y: 0.48, z: -36.0, rotY: 0, tx: 0.3, halfSpanScale: 1.0, animatePatrol: true, phase: 0.35, blockId: 'BLOCK-A' },
      { x: 16.05, y: 0.48, z: -31.5, rotY: 0, tx: 0.5, halfSpanScale: 1.0, animatePatrol: true, phase: 0.62, blockId: 'BLOCK-A' },
      { x: 21.75, y: 0.48, z: -33.0, rotY: 0, tx: -0.6, halfSpanScale: 1.0, animatePatrol: false, phase: 0.85, blockId: 'BLOCK-A' },
      // BLOCK-B (Central dense band)
      { x: -0.35, y: 0.48, z: -8.0, rotY: 0, tx: 0.4, halfSpanScale: 1.0, animatePatrol: true, phase: 0.18, blockId: 'BLOCK-B' },
      { x: 5.25, y: 0.48, z: 4.5, rotY: 0, tx: -0.4, halfSpanScale: 1.0, animatePatrol: true, phase: 0.4, blockId: 'BLOCK-B' },
      { x: 16.05, y: 0.48, z: -4.0, rotY: 0, tx: 0.5, halfSpanScale: 1.0, animatePatrol: true, phase: 0.68, blockId: 'BLOCK-B' },
      { x: 21.75, y: 0.48, z: 7.0, rotY: 0, tx: -0.2, halfSpanScale: 1.0, animatePatrol: false, phase: 0.8, blockId: 'BLOCK-B' },
      // BLOCK-C (South SEC-A — all 4 rail bays equipped)
      { x: -0.35, y: 0.48, z: 30.0, rotY: 0, tx: -0.35, halfSpanScale: 1.0, animatePatrol: true, phase: 0.08, blockId: 'BLOCK-C' },
      { x: 5.25, y: 0.48, z: 29.0, rotY: 0, tx: 0.3, halfSpanScale: 1.0, animatePatrol: true, phase: 0.34, blockId: 'BLOCK-C' },
      { x: 16.05, y: 0.48, z: 32.0, rotY: 0, tx: -0.5, halfSpanScale: 1.0, animatePatrol: true, phase: 0.56, blockId: 'BLOCK-C' },
      { x: 21.75, y: 0.48, z: 28.5, rotY: 0, tx: 0.45, halfSpanScale: 1.0, animatePatrol: true, phase: 0.82, blockId: 'BLOCK-C' },
      // BLOCK-D (Upper band + Newly Expanded South SEC-B Pocket across all 4 columns!)
      { x: -0.35, y: 0.48, z: 58.0, rotY: 0, tx: 0.4, halfSpanScale: 1.0, animatePatrol: true, phase: 0.12, blockId: 'BLOCK-D' },
      { x: 5.25, y: 0.48, z: 54.5, rotY: 0, tx: -0.35, halfSpanScale: 1.0, animatePatrol: true, phase: 0.38, blockId: 'BLOCK-D' },
      { x: 16.05, y: 0.48, z: 60.5, rotY: 0, tx: -0.3, halfSpanScale: 1.0, animatePatrol: true, phase: 0.64, blockId: 'BLOCK-D' },
      { x: 21.75, y: 0.48, z: 56.5, rotY: 0, tx: 0.3, halfSpanScale: 1.0, animatePatrol: true, phase: 0.88, blockId: 'BLOCK-D' },
      { x: -0.35, y: 0.48, z: 81.5, rotY: 0, tx: -0.3, halfSpanScale: 1.0, animatePatrol: true, phase: 0.25, blockId: 'BLOCK-D' },
      { x: 5.25, y: 0.48, z: 80.0, rotY: 0, tx: 0.45, halfSpanScale: 1.0, animatePatrol: true, phase: 0.5, blockId: 'BLOCK-D' },
      { x: 16.05, y: 0.48, z: 82.0, rotY: 0, tx: -0.45, halfSpanScale: 1.0, animatePatrol: true, phase: 0.75, blockId: 'BLOCK-D' },
      { x: 21.75, y: 0.48, z: 80.5, rotY: 0, tx: 0.35, halfSpanScale: 1.0, animatePatrol: true, phase: 0.95, blockId: 'BLOCK-D' },
    ];

    BMCT_BLOCK_SPECS.forEach((spec, bIdx) => {
      spec.zBands.forEach((zb, zIdx) => {
        const midLz = zb.zStart + (zb.bayCount - 1) * zb.bayPitch * 0.5;
        const [wx, wz] = bmctToWorld(spec.centerLx, midLz);
        rtgs.push({
          x: wx,
          y: BMCT_TOP_Y,
          z: wz,
          rotY: BMCT_ROT_Y,
          tx: (bIdx % 2 === 0 ? 0.25 : -0.25) * (zIdx === 0 ? 1 : -1),
          halfSpanScale: 0.75,
          animatePatrol: zIdx === 0 || bIdx % 2 === 1,
          phase: (bIdx * 2 + zIdx) * 0.15,
          blockId: spec.id,
        });
      });
    });

    // 8 Articulated Red & Yellow Reach Stackers staged cleanly in OFF-LANE pockets clear of white center dashes
    const reachSpecs: {
      id: string;
      x: number;
      z: number;
      rotY: number;
      phase: number;
      homeBlocks: YardBlockId[];
    }[] = [
      { id: 'RS-01', x: 7.45, z: -46.8, rotY: Math.PI, phase: 0.0, homeBlocks: ['BLOCK-A', 'BLOCK-B'] },
      { id: 'RS-02', x: 13.75, z: -46.8, rotY: 0, phase: 0.25, homeBlocks: ['BLOCK-A', 'BLOCK-B'] },
      { id: 'RS-03', x: 7.45, z: -18.2, rotY: Math.PI, phase: 0.4, homeBlocks: ['BLOCK-B', 'BLOCK-A'] },
      { id: 'RS-04', x: 13.75, z: -18.2, rotY: 0, phase: 0.6, homeBlocks: ['BLOCK-B', 'BLOCK-C'] },
      { id: 'RS-05', x: 7.45, z: 20.2, rotY: Math.PI, phase: 0.15, homeBlocks: ['BLOCK-C', 'BLOCK-B'] },
      { id: 'RS-06', x: 13.75, z: 20.2, rotY: 0, phase: 0.5, homeBlocks: ['BLOCK-C', 'BLOCK-D'] },
      { id: 'RS-07', x: 7.45, z: 46.2, rotY: Math.PI, phase: 0.72, homeBlocks: ['BLOCK-D', 'BLOCK-C'] },
      { id: 'RS-08', x: 13.75, z: 46.2, rotY: 0, phase: 0.88, homeBlocks: ['BLOCK-D', 'BLOCK-C'] },
    ];

    // High-mast stadium floodlights strictly outside road curbs (west edge X=-7.0 clear of X=-6.1 curb)
    const masts: [number, number, number][] = [];
    [-61, -35, -3, 30, 62].forEach((mz) => {
      masts.push([2.45, yardTopY, mz]);   // Utility median between W1 & W2
      masts.push([18.90, yardTopY, mz]);  // Utility median between E1 & E2
      masts.push([-7.0, yardTopY, mz]);   // West coastal concrete verge (strictly clear of road curb)
      masts.push([25.2, yardTopY, mz]);   // East service verge (strictly clear of arterial curb)
    });
    [-31, 16].forEach((lz) => {
      const [mx1, mz1] = bmctToWorld(-16.1, lz);
      const [mx2, mz2] = bmctToWorld(0.6, lz);
      const [mx3, mz3] = bmctToWorld(10.6, lz);
      masts.push([mx1, BMCT_TOP_Y, mz1], [mx2, BMCT_TOP_Y, mz2], [mx3, BMCT_TOP_Y, mz3]);
    });

    const bmctBadgePos = bmctToWorld(0.95, -3.6);
    // Block header ground badges placed neatly on shoulder pockets clear of driving lanes, stop bars, and center dashes
    const badges = [
      { id: 'BLOCK-A', sec: 'SEC-A', pos: [2.45, ROAD_MARKING_Y + 0.002, -25.2] as [number, number, number], rotY: 0, tex: getBlockSignTexture('BLOCK-A') },
      { id: 'BLOCK-B', sec: 'SEC-A', pos: [2.45, ROAD_MARKING_Y + 0.002, 13.4] as [number, number, number], rotY: 0, tex: getBlockSignTexture('BLOCK-B') },
      { id: 'BLOCK-C', sec: 'SEC-A', pos: [2.45, ROAD_MARKING_Y + 0.002, 39.8] as [number, number, number], rotY: 0, tex: getBlockSignTexture('BLOCK-C') },
      { id: 'BLOCK-D', sec: 'SEC-B', pos: [2.45, ROAD_MARKING_Y + 0.002, 47.0] as [number, number, number], rotY: 0, tex: getBlockSignTexture('BLOCK-D') },
      { id: 'BMCT-W1', sec: 'BMCT', pos: [bmctBadgePos[0], BMCT_TOP_Y + 0.032, bmctBadgePos[1]] as [number, number, number], rotY: BMCT_ROT_Y, tex: getBlockSignTexture('BMCT 4TH') },
    ];

    // Bare skeletal chassis trailers parked cleanly on east yard off-road apron bays (never inside cross-alleys!)
    const stagedTrailers: [number, number, number][] = [
      [25.2, -56.0, 0],
      [25.2, -29.0, 0],
      [25.2, 4.0, 0],
      [25.2, 31.0, 0],
    ];

    return {
      groundSlots: gSlots,
      runways: rws,
      rtgPositions: rtgs,
      reachStackers: reachSpecs,
      floodlights: masts,
      blockBadges: badges,
      stagedTrailers,
    };
  }, []);

  const slotOutlineRef = useRef<THREE.InstancedMesh>(null);
  const stagedFrameRef = useRef<THREE.InstancedMesh>(null);
  const stagedCabRef = useRef<THREE.InstancedMesh>(null);
  const runwayRef = useRef<THREE.InstancedMesh>(null);
  const blueRtgRef = useRef<THREE.InstancedMesh>(null);
  const yellowRtgRef = useRef<THREE.InstancedMesh>(null);
  const tireRtgRef = useRef<THREE.InstancedMesh>(null);
  const trolleyRtgRef = useRef<THREE.InstancedMesh>(null);
  const rtgCargoRef = useRef<THREE.InstancedMesh>(null);
  const signRtgRef = useRef<THREE.InstancedMesh>(null);
  const reachRedRef = useRef<THREE.InstancedMesh>(null);
  const reachYellowRef = useRef<THREE.InstancedMesh>(null);
  const reachDarkRef = useRef<THREE.InstancedMesh>(null);
  const reachBoomRef = useRef<THREE.InstancedMesh>(null);
  const reachSpreaderRef = useRef<THREE.InstancedMesh>(null);
  const reachCargoRef = useRef<THREE.InstancedMesh>(null);
  const reachBeaconRef = useRef<THREE.InstancedMesh>(null);

  interface ReachSimAgent {
    id: string;
    pocketX: number;
    pocketZ: number;
    pocketRotY: number;
    homeBlocks: YardBlockId[];
    x: number;
    z: number;
    rotY: number;
    phase: 'IDLE_AT_POCKET' | 'DRIVING_TO_DONOR' | 'PICK_LOWER' | 'LOCK_HOLD' | 'CARRY_TO_RECEIVER' | 'PLACE_LOWER' | 'RETURN_TO_POCKET';
    timer: number;
    cooldown: number;
    waypoints: [number, number][];
    wpIdx: number;
    faceTargetX: number;
    faceTargetZ: number;
    task: RebalanceMoveTask | null;
    boomPitch: number;
    holdsContainer: boolean;
    containerColor: string;
  }

  const reachSimsRef = useRef<ReachSimAgent[]>(
    reachStackers.map((rs, idx) => ({
      id: rs.id,
      pocketX: rs.x,
      pocketZ: rs.z,
      pocketRotY: rs.rotY,
      homeBlocks: rs.homeBlocks,
      x: rs.x,
      z: rs.z,
      rotY: rs.rotY,
      phase: 'IDLE_AT_POCKET',
      timer: 0,
      cooldown: 0.4 + idx * 0.55,
      waypoints: [],
      wpIdx: 0,
      faceTargetX: rs.x,
      faceTargetZ: rs.z,
      task: null,
      boomPitch: -0.04,
      holdsContainer: false,
      containerColor: '#2c86b8',
    }))
  );
  const mastIslandRef = useRef<THREE.InstancedMesh>(null);
  const mastPoleRef = useRef<THREE.InstancedMesh>(null);
  const mastCrownRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();

    if (slotOutlineRef.current) {
      groundSlots.forEach((s, i) => {
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(-Math.PI / 2, 0, s.rotY);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        slotOutlineRef.current!.setMatrixAt(i, dummy.matrix);
      });
      slotOutlineRef.current.instanceMatrix.needsUpdate = true;
      slotOutlineRef.current.matrixAutoUpdate = false;
    }

    if (runwayRef.current) {
      runways.forEach((rw, i) => {
        dummy.position.set(rw.x, rw.rotY !== 0 ? 0.708 : 0.522, rw.z);
        dummy.rotation.set(0, rw.rotY, 0);
        dummy.scale.set(1, 1, rw.len);
        dummy.updateMatrix();
        runwayRef.current!.setMatrixAt(i, dummy.matrix);
      });
      runwayRef.current.instanceMatrix.needsUpdate = true;
      runwayRef.current.matrixAutoUpdate = false;
    }

    // Reach Stacker base chassis initialized cleanly at off-lane pockets (animated per frame)
    if (reachRedRef.current && reachYellowRef.current && reachDarkRef.current) {
      reachStackers.forEach((rs, i) => {
        dummy.position.set(rs.x, ROAD_SURFACE_Y, rs.z);
        dummy.rotation.set(0, rs.rotY, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        reachRedRef.current!.setMatrixAt(i, dummy.matrix);
        reachYellowRef.current!.setMatrixAt(i, dummy.matrix);
        reachDarkRef.current!.setMatrixAt(i, dummy.matrix);
      });
      [reachRedRef, reachYellowRef, reachDarkRef].forEach((r) => {
        if (r.current) r.current.instanceMatrix.needsUpdate = true;
      });
    }

    if (mastIslandRef.current && mastPoleRef.current && mastCrownRef.current) {
      floodlights.forEach((m, i) => {
        dummy.position.set(m[0], m[1] + 0.06, m[2]);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        mastIslandRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(m[0], m[1] + 2.15, m[2]);
        dummy.updateMatrix();
        mastPoleRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(m[0], m[1] + 4.30, m[2]);
        dummy.updateMatrix();
        mastCrownRef.current!.setMatrixAt(i, dummy.matrix);
      });
      [mastIslandRef, mastPoleRef, mastCrownRef].forEach((r) => {
        if (r.current) {
          r.current.instanceMatrix.needsUpdate = true;
          r.current.matrixAutoUpdate = false;
        }
      });
    }
    if (stagedFrameRef.current && stagedCabRef.current) {
      stagedTrailers.forEach(([sx, sz, rotY], i) => {
        dummy.position.set(sx, ROAD_SURFACE_Y + 0.26, sz);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        stagedFrameRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(sx + Math.sin(rotY) * 1.05, ROAD_SURFACE_Y + 0.45, sz + Math.cos(rotY) * 1.05);
        dummy.scale.setScalar(i % 2 === 0 ? 1 : 0);
        dummy.updateMatrix();
        stagedCabRef.current!.setMatrixAt(i, dummy.matrix);
      });
      stagedFrameRef.current.instanceMatrix.needsUpdate = true;
      stagedFrameRef.current.matrixAutoUpdate = false;
      stagedCabRef.current.instanceMatrix.needsUpdate = true;
      stagedCabRef.current.matrixAutoUpdate = false;
    }
  }, [groundSlots, runways, reachStackers, floodlights, stagedTrailers]);

  const yardSimTimeRef = useRef(0);

  // Handshake-driven Yard RTGs & Autonomous Stack-Balancing Reach Stackers
  useFrame((_, rawDelta) => {
    const { simPaused, simSpeed, weatherMode, weatherAffectsOps } = usePortStore.getState();
    const wPreset = WEATHER_PRESETS[weatherMode];
    const craneMult = weatherAffectsOps ? (wPreset.craneHold ? 0 : wPreset.craneSpeedMult) : 1;
    const dt = simPaused ? 0 : Math.min(rawDelta, 0.05) * simSpeed * craneMult;
    yardSimTimeRef.current += dt;
    const t = yardSimTimeRef.current;
    if (dt > 0) evaluateRebalanceTasks(t);

    for (let i = 0; i < rtgPositions.length; i++) {
      const r = rtgPositions[i];
      const act = liveYardActivity.get(r.blockId);
      const isWorking = r.animatePatrol && Boolean(act?.active) && craneMult > 0;
      const stagProg = isWorking ? (act!.progress + r.phase) % 1 : 0;
      const patrolZ = isWorking ? Math.sin(stagProg * Math.PI * 2) * 2.2 : 0;
      const trolleyShift = isWorking ? Math.sin(stagProg * Math.PI) * 1.15 : r.tx;
      const hoistDip = isWorking ? Math.sin(stagProg * Math.PI) * 0.92 : 0;
      const c = Math.cos(r.rotY);
      const s = Math.sin(r.rotY);
      const wx = r.x + patrolZ * s;
      const wz = r.z + patrolZ * c;

      _animObj.position.set(wx, r.y, wz);
      _animObj.rotation.set(0, r.rotY, 0);
      _animObj.scale.set(r.halfSpanScale, 1, 1);
      _animObj.updateMatrix();
      blueRtgRef.current?.setMatrixAt(i, _animObj.matrix);
      yellowRtgRef.current?.setMatrixAt(i, _animObj.matrix);
      tireRtgRef.current?.setMatrixAt(i, _animObj.matrix);

      _animObj.position.set(wx + trolleyShift * r.halfSpanScale * c, r.y - hoistDip * 0.55, wz - trolleyShift * r.halfSpanScale * s);
      _animObj.scale.setScalar(1);
      _animObj.updateMatrix();
      trolleyRtgRef.current?.setMatrixAt(i, _animObj.matrix);

      const carries = isWorking && ((act!.mode === 'PICK' && stagProg > 0.2 && stagProg < 0.9) || (act!.mode === 'DROP' && stagProg > 0.1 && stagProg < 0.85));
      if (carries) {
        _animObj.position.set(wx + trolleyShift * c, r.y + 2.38 - hoistDip * 0.72, wz - trolleyShift * s);
        _animObj.scale.setScalar(1);
        _rtgColor.set(act!.containerColor || '#2c86b8');
        rtgCargoRef.current?.setColorAt(i, _rtgColor);
      } else {
        _animObj.position.set(wx, -30, wz);
        _animObj.scale.setScalar(0);
      }
      _animObj.updateMatrix();
      rtgCargoRef.current?.setMatrixAt(i, _animObj.matrix);

      _animObj.position.set(wx + 0.88 * s, r.y + 3.28, wz + 0.88 * c);
      _animObj.scale.set(r.halfSpanScale, 1, 1);
      _animObj.updateMatrix();
      signRtgRef.current?.setMatrixAt(i, _animObj.matrix);
    }

    // Autonomous Lane-Locked Reach Stacker Rebalance State Machine (strict right/left lane discipline, self-leveling spreader)
    const ALLEY_ZS = [-49.5, -21.0, 17.5, 43.5];
    const nearestAlleyZ = (wz: number): number => {
      let best = ALLEY_ZS[0];
      let bestD = Infinity;
      for (let k = 0; k < ALLEY_ZS.length; k++) {
        const d = Math.abs(wz - ALLEY_ZS[k]);
        if (d < bestD) {
          bestD = d;
          best = ALLEY_ZS[k];
        }
      }
      return best;
    };
    const buildLaneWaypoints = (
      fromX: number,
      fromZ: number,
      toX: number,
      toZ: number
    ): { wps: [number, number][]; approachX: number; approachZ: number } => {
      const zA = nearestAlleyZ(fromZ);
      const zB = nearestAlleyZ(toZ);
      // Travel strictly down right-hand lane of Central Blvd (X=11.75 Southbound, X=9.45 Northbound)
      const centralX = zB >= zA ? 9.45 : 11.75;
      const alleyLaneZ1 = fromX > centralX ? zA - 0.85 : zA + 0.85;
      const alleyLaneZ2 = toX > centralX ? zB + 0.85 : zB - 0.85;
      const targetApproachX = Math.max(-2.5, Math.min(24.0, toX));
      const wps: [number, number][] = [];
      if (Math.abs(fromZ - alleyLaneZ1) > 0.35) wps.push([fromX, alleyLaneZ1]);
      if (Math.abs(zA - zB) > 1.0) {
        wps.push([centralX, alleyLaneZ1]);
        wps.push([centralX, alleyLaneZ2]);
      }
      wps.push([targetApproachX, alleyLaneZ2]);
      return { wps, approachX: targetApproachX, approachZ: alleyLaneZ2 };
    };

    const sims = reachSimsRef.current;
    for (let i = 0; i < sims.length; i++) {
      const rs = sims[i];
      rs.timer += dt;

      if (rs.phase === 'IDLE_AT_POCKET') {
        rs.cooldown -= dt;
        rs.boomPitch = THREE.MathUtils.lerp(rs.boomPitch, -0.04, Math.min(1, dt * 4));
        if (rs.cooldown <= 0) {
          const task = claimRebalanceTask('REACH_STACKER', rs.id, rs.homeBlocks);
          if (task) {
            rs.task = task;
            const [dx, dz] = slotCoordsToWorldXZ(task.donorBlock, task.donorRow, task.donorBay);
            const path = buildLaneWaypoints(rs.x, rs.z, dx, dz);
            rs.waypoints = path.wps;
            rs.wpIdx = 0;
            rs.faceTargetX = dx;
            rs.faceTargetZ = dz;
            rs.phase = 'DRIVING_TO_DONOR';
            rs.timer = 0;
          } else {
            rs.cooldown = 1.2;
          }
        }
      } else if (
        rs.phase === 'DRIVING_TO_DONOR' ||
        rs.phase === 'CARRY_TO_RECEIVER' ||
        rs.phase === 'RETURN_TO_POCKET'
      ) {
        rs.boomPitch = THREE.MathUtils.lerp(rs.boomPitch, -0.02, Math.min(1, dt * 5));
        const wp = rs.waypoints[rs.wpIdx];
        if (!wp) {
          if (rs.phase === 'DRIVING_TO_DONOR') {
            rs.phase = 'PICK_LOWER';
            rs.timer = 0;
          } else if (rs.phase === 'CARRY_TO_RECEIVER') {
            rs.phase = 'PLACE_LOWER';
            rs.timer = 0;
          } else {
            rs.phase = 'IDLE_AT_POCKET';
            rs.rotY = rs.pocketRotY;
            rs.cooldown = 1.4;
          }
        } else {
          const dx = wp[0] - rs.x;
          const dz = wp[1] - rs.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.25) {
            rs.wpIdx++;
          } else {
            const ux = dx / dist;
            const uz = dz / dist;
            // Yield cleanly to any other Reach Stacker ahead within 4.0u
            let blocked = false;
            for (let j = 0; j < sims.length; j++) {
              if (j === i) continue;
              const o = sims[j];
              const odx = o.x - rs.x;
              const odz = o.z - rs.z;
              const od = Math.hypot(odx, odz);
              if (od < 4.0 && (odx * ux + odz * uz) > 0.65 && j < i) {
                blocked = true;
                break;
              }
            }
            if (!blocked) {
              const spd = 3.8 * dt;
              const step = Math.min(dist, spd);
              rs.x += ux * step;
              rs.z += uz * step;
              const targetYaw = Math.atan2(ux, uz);
              let diff = targetYaw - rs.rotY;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              rs.rotY += diff * Math.min(1, dt * 8);
            }
          }
        }
      } else if (rs.phase === 'PICK_LOWER') {
        const targetYaw = Math.atan2(rs.faceTargetX - rs.x, rs.faceTargetZ - rs.z);
        let diff = targetYaw - rs.rotY;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        rs.rotY += diff * Math.min(1, dt * 9);
        const reachAngle = -0.34;
        rs.boomPitch = THREE.MathUtils.lerp(rs.boomPitch, reachAngle, Math.min(1, dt * 5));
        if (rs.timer >= 0.75) {
          rs.phase = 'LOCK_HOLD';
          rs.timer = 0;
        }
      } else if (rs.phase === 'LOCK_HOLD') {
        if (rs.timer >= 0.35) {
          if (rs.task) {
            const box = containerMap.get(rs.task.containerId);
            if (box && box.state === 'IN_YARD') {
              rs.containerColor = box.colorHex;
              rs.holdsContainer = true;
              // Remove from tall donor stack immediately (conservation!)
              setContainerState(box.id, 'ON_REACH_STACKER', { craneId: rs.id }, { clearReservation: true });
            }
            const [rx, rz] = slotCoordsToWorldXZ(rs.task.receiverBlock, rs.task.receiverRow, rs.task.receiverBay);
            const path = buildLaneWaypoints(rs.x, rs.z, rx, rz);
            rs.waypoints = path.wps;
            rs.wpIdx = 0;
            rs.faceTargetX = rx;
            rs.faceTargetZ = rz;
          }
          rs.phase = 'CARRY_TO_RECEIVER';
          rs.timer = 0;
        }
      } else if (rs.phase === 'PLACE_LOWER') {
        const targetYaw = Math.atan2(rs.faceTargetX - rs.x, rs.faceTargetZ - rs.z);
        let diff = targetYaw - rs.rotY;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        rs.rotY += diff * Math.min(1, dt * 9);
        rs.boomPitch = THREE.MathUtils.lerp(rs.boomPitch, -0.30, Math.min(1, dt * 5));
        if (rs.timer >= 0.8) {
          if (rs.task) {
            const box = containerMap.get(rs.task.containerId);
            if (box) {
              setContainerState(
                box.id,
                'IN_YARD',
                {
                  yardBlock: rs.task.receiverBlock,
                  yardRow: rs.task.receiverRow,
                  yardBay: rs.task.receiverBay,
                  yardTier: Math.min(5, rs.task.receiverHeight + 1),
                },
                { clearReservation: true }
              );
            }
            completeRebalanceTask(rs.task.id);
            rs.task = null;
          }
          rs.holdsContainer = false;
          const homePath = buildLaneWaypoints(rs.x, rs.z, rs.pocketX, rs.pocketZ);
          rs.waypoints = [...homePath.wps, [rs.pocketX, rs.pocketZ]];
          rs.wpIdx = 0;
          rs.phase = 'RETURN_TO_POCKET';
          rs.timer = 0;
        }
      }

      const cs = Math.cos(rs.rotY);
      const sn = Math.sin(rs.rotY);

      // Update vehicle body matrices along paved lanes
      _animObj.position.set(rs.x, ROAD_SURFACE_Y, rs.z);
      _animObj.rotation.set(0, rs.rotY, 0);
      _animObj.scale.setScalar(1);
      _animObj.updateMatrix();
      reachRedRef.current?.setMatrixAt(i, _animObj.matrix);
      reachYellowRef.current?.setMatrixAt(i, _animObj.matrix);
      reachDarkRef.current?.setMatrixAt(i, _animObj.matrix);

      // Boom arm pivots at (0, 0.72, -0.35) local
      _animObj.position.set(rs.x - 0.35 * sn, ROAD_SURFACE_Y + 0.72, rs.z - 0.35 * cs);
      _animObj.rotation.set(rs.boomPitch, rs.rotY, 0);
      _animObj.scale.setScalar(1);
      _animObj.updateMatrix();
      reachBoomRef.current?.setMatrixAt(i, _animObj.matrix);

      // Self-leveling spreader stays dead-horizontal (rotation x = 0!) at boom tip (local arm (0, 0.56, 1.34) rotated by boomPitch)
      const tipLocalY = 0.56 * Math.cos(rs.boomPitch) - 1.34 * Math.sin(rs.boomPitch);
      const tipLocalZ = 0.56 * Math.sin(rs.boomPitch) + 1.34 * Math.cos(rs.boomPitch) - 0.35;
      const sx = rs.x + tipLocalZ * sn;
      const sy = ROAD_SURFACE_Y + 0.72 + tipLocalY;
      const sz = rs.z + tipLocalZ * cs;

      _animObj.position.set(sx, sy, sz);
      _animObj.rotation.set(0, rs.rotY, 0);
      _animObj.scale.setScalar(1);
      _animObj.updateMatrix();
      reachSpreaderRef.current?.setMatrixAt(i, _animObj.matrix);

      // Spreader amber/green lock beacon
      _animObj.position.set(sx, sy + 0.12, sz);
      _animObj.scale.setScalar(1);
      _animObj.updateMatrix();
      reachBeaconRef.current?.setMatrixAt(i, _animObj.matrix);
      _rtgColor.set(
        rs.phase === 'LOCK_HOLD' || rs.holdsContainer
          ? '#22c55e'
          : rs.phase !== 'IDLE_AT_POCKET'
            ? (Math.sin(t * 9) > 0 ? '#f59e0b' : '#92400e')
            : '#64748b'
      );
      reachBeaconRef.current?.setColorAt(i, _rtgColor);

      if (rs.holdsContainer) {
        _animObj.position.set(sx, sy - 0.23, sz);
        _animObj.rotation.set(0, rs.rotY, 0);
        _animObj.scale.setScalar(1);
        _rtgColor.set(rs.containerColor);
        reachCargoRef.current?.setColorAt(i, _rtgColor);
      } else {
        _animObj.position.set(sx, -30, sz);
        _animObj.scale.setScalar(0);
      }
      _animObj.updateMatrix();
      reachCargoRef.current?.setMatrixAt(i, _animObj.matrix);
    }

    [
      blueRtgRef,
      yellowRtgRef,
      tireRtgRef,
      trolleyRtgRef,
      rtgCargoRef,
      signRtgRef,
      reachRedRef,
      reachYellowRef,
      reachDarkRef,
      reachBoomRef,
      reachSpreaderRef,
      reachBeaconRef,
      reachCargoRef,
    ].forEach((ref) => {
      if (ref.current) ref.current.instanceMatrix.needsUpdate = true;
    });
    if (rtgCargoRef.current?.instanceColor) rtgCargoRef.current.instanceColor.needsUpdate = true;
    if (reachCargoRef.current?.instanceColor) reachCargoRef.current.instanceColor.needsUpdate = true;
    if (reachBeaconRef.current?.instanceColor) reachBeaconRef.current.instanceColor.needsUpdate = true;
  });

  const cargoPbrBase = useMemo(() => getContainerTextureSet('tex'), []);

  return (
    <group name="Step2-OpenContainerYard">

      {/* Painted Off-White & Safety-Yellow Ground Container Slot Outlines visible at ALL zoom levels */}
      <instancedMesh ref={slotOutlineRef} args={[undefined, undefined, groundSlots.length]} frustumCulled={false} raycast={NO_OP_RAYCAST}>
        <planeGeometry args={[0.53, 1.51]} />
        <meshBasicMaterial
          map={slotOutlineTex}
          transparent
          opacity={0.92}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-3}
          polygonOffsetUnits={-3}
        />
      </instancedMesh>

      {/* Staged Skeletal Flatbed Trailers & Empty Yard Tractors along Cross-Alleys */}
      <instancedMesh ref={stagedFrameRef} args={[undefined, undefined, stagedTrailers.length]} raycast={NO_OP_RAYCAST}>
        <boxGeometry args={[0.52, 0.14, 1.72]} />
        <meshStandardMaterial color="#ca8a04" roughness={0.55} />
      </instancedMesh>
      <instancedMesh ref={stagedCabRef} args={[undefined, undefined, stagedTrailers.length]} raycast={NO_OP_RAYCAST}>
        <boxGeometry args={[0.62, 0.52, 0.62]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.48} />
      </instancedMesh>

      {/* Yellow/White RTG Tire Runway Strips straddling 6-Row Blocks */}
      <instancedMesh ref={runwayRef} args={[undefined, undefined, runways.length]} receiveShadow frustumCulled={false} raycast={NO_OP_RAYCAST}>
        <boxGeometry args={[0.44, 0.036, 1]} />
        <meshStandardMaterial color="#facc15" roughness={0.78} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} />
      </instancedMesh>

      {/* Live Container Ledger Yard Stacks (Every container tracked & clickable!) */}
      {ACTIVE_BRANDS.map((brand) => (
        <ContainerBrandBatch
          key={brand}
          brand={brand}
          sharedBoxGeo={sharedBoxGeo}
        />
      ))}

      {/* 18 JNPT Royal Blue RTG Cranes (12 Main Yard + 6 BMCT) spanning full 6-row blocks */}
      <group
        onClick={(e) => {
          e.stopPropagation();
          onSelectSection('SEC-A');
        }}
      >
        <instancedMesh
          ref={blueRtgRef}
          geometry={rtgGeos.blueFrame}
          args={[undefined, undefined, rtgPositions.length]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color={JNPT_BLUE} roughness={0.42} metalness={0.55} />
        </instancedMesh>
        <instancedMesh
          ref={yellowRtgRef}
          geometry={rtgGeos.yellowBogies}
          args={[undefined, undefined, rtgPositions.length]}
        >
          <meshStandardMaterial map={curbPbr.map} roughness={0.55} />
        </instancedMesh>
        <instancedMesh
          ref={tireRtgRef}
          geometry={rtgGeos.rubberTires}
          args={[undefined, undefined, rtgPositions.length]}
        >
          <meshStandardMaterial color="#1e293b" roughness={0.9} />
        </instancedMesh>
        <instancedMesh
          ref={trolleyRtgRef}
          geometry={rtgGeos.trolley}
          args={[undefined, undefined, rtgPositions.length]}
        >
          <meshStandardMaterial color="#F4B400" roughness={0.45} />
        </instancedMesh>
        <instancedMesh
          ref={rtgCargoRef}
          geometry={rtgGeos.spreaderBox}
          args={[undefined, undefined, rtgPositions.length]}
        >
          <meshStandardMaterial bumpMap={cargoPbrBase.bumpMap} bumpScale={0.14} roughness={0.62} />
        </instancedMesh>
        <instancedMesh ref={signRtgRef} args={[undefined, undefined, rtgPositions.length]}>
          <planeGeometry args={[3.6, 0.36]} />
          <meshStandardMaterial map={jnptSignTex} roughness={0.35} />
        </instancedMesh>
      </group>

      {/* 8 Articulated Red & Yellow Heavy Container Reach Stackers working Central Blvd & Cross-Alleys */}
      <group
        name="Step2-ReachStackers"
        onClick={(e) => {
          e.stopPropagation();
          onSelectSection('SEC-A');
        }}
      >
        <instancedMesh
          ref={reachRedRef}
          geometry={reachGeos.redChassis}
          args={[undefined, undefined, reachStackers.length]}
          castShadow
        >
          <meshStandardMaterial color="#DC2626" roughness={0.42} metalness={0.28} />
        </instancedMesh>
        <instancedMesh
          ref={reachYellowRef}
          geometry={reachGeos.yellowTrim}
          args={[undefined, undefined, reachStackers.length]}
        >
          <meshStandardMaterial color="#FACC15" roughness={0.44} metalness={0.22} />
        </instancedMesh>
        <instancedMesh
          ref={reachDarkRef}
          geometry={reachGeos.darkTiresCab}
          args={[undefined, undefined, reachStackers.length]}
        >
          <meshStandardMaterial color="#1E293B" roughness={0.82} />
        </instancedMesh>
        <instancedMesh
          ref={reachBoomRef}
          geometry={reachGeos.boomArm}
          args={[undefined, undefined, reachStackers.length]}
          raycast={NO_OP_RAYCAST}
        >
          <meshStandardMaterial color="#334155" roughness={0.5} metalness={0.45} />
        </instancedMesh>
        <instancedMesh
          ref={reachSpreaderRef}
          geometry={reachGeos.levelSpreader}
          args={[undefined, undefined, reachStackers.length]}
          raycast={NO_OP_RAYCAST}
        >
          <meshStandardMaterial color="#facc15" roughness={0.45} metalness={0.35} />
        </instancedMesh>
        <instancedMesh
          ref={reachBeaconRef}
          args={[undefined, undefined, reachStackers.length]}
          raycast={NO_OP_RAYCAST}
        >
          <boxGeometry args={[0.16, 0.12, 0.16]} />
          <meshBasicMaterial />
        </instancedMesh>
        <instancedMesh
          ref={reachCargoRef}
          geometry={rtgGeos.spreaderBox}
          args={[undefined, undefined, reachStackers.length]}
        >
          <meshStandardMaterial bumpMap={cargoPbrBase.bumpMap} bumpScale={0.14} roughness={0.62} />
        </instancedMesh>
      </group>

      {/* High-Mast Floodlights seated strictly on narrow painted utility median islands */}
      <instancedMesh ref={mastIslandRef} args={[undefined, undefined, floodlights.length]} raycast={NO_OP_RAYCAST}>
        <boxGeometry args={[0.55, 0.12, 1.35]} />
        <meshStandardMaterial map={curbPbr.map} roughness={0.65} />
      </instancedMesh>
      <instancedMesh ref={mastPoleRef} args={[undefined, undefined, floodlights.length]} raycast={NO_OP_RAYCAST}>
        <cylinderGeometry args={[0.05, 0.09, 4.2, 6]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.6} roughness={0.4} />
      </instancedMesh>
      <instancedMesh ref={mastCrownRef} args={[undefined, undefined, floodlights.length]} raycast={NO_OP_RAYCAST}>
        <cylinderGeometry args={[0.32, 0.25, 0.14, 8]} />
        <meshStandardMaterial color="#e2e8f0" emissive="#fef9c3" emissiveIntensity={0.45} />
      </instancedMesh>

      {/* Painted Yard Block Ground Badges along Central Boulevard */}
      {blockBadges.map((b) => (
        <mesh
          key={b.id}
          position={b.pos}
          rotation={[-Math.PI / 2, 0, b.rotY]}
          onClick={(e) => {
            e.stopPropagation();
            if (b.id === 'BMCT-YARD') {
              onSelectSection('BMCT');
            } else if (onSelectBlock) {
              onSelectBlock(b.id);
            } else {
              onSelectSection(b.sec);
            }
          }}
        >
          <planeGeometry args={[3.1, 0.78]} />
          <meshBasicMaterial map={b.tex} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} />
        </mesh>
      ))}
    </group>
  );
}
