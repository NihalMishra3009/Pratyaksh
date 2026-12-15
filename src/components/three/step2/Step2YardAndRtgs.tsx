import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { buildDeterministicContainerManifest } from '../../../utils/containerManifest';
import { usePortStore } from '../../../store/usePortStore';
import { buildMergedGeometry, type GeometryPart } from '../../../utils/geoHelpers';
import {
  getContainerSlotOutlineTexture,
  getContainerTextureSet,
  getJnptCraneSignTexture,
  getSafetyCurbTextures,
  getYardBoulevardTexture,
  getYardCrossAlleyTexture,
  getYardIntersectionHatchTexture,
  type ContainerBrand,
} from '../../../utils/pbrTextures';

const JNPT_BLUE = '#15549A';

// Active PBR batch brands (matches Ref 2 weighted industrial mix)
const ACTIVE_BRANDS: ContainerBrand[] = [
  'tex',       // Oxide rust-red (~35% via weights)
  'hapag',     // Warm oxide/burnt orange
  'cmacgm',    // Deep navy blue
  'msc',       // Dark charcoal/slate
  'maersk',    // Weathered steel grey-blue
  'slate',     // Weathered slate-teal
  'evergreen', // Deep muted green
  'orange',    // Warm ochre/tan
  'cream',     // Tan/off-cream
  'reefer',    // Off-white reefer
];

// Weighted distribution matching Reference Image 2:
// 35% oxide rust-red, 25% deep slate/navy blue, 20% weathered grey/teal, 10% ochre/tan, 10% off-white reefer
const WEIGHTED_PALETTE: ContainerBrand[] = [
  'tex', 'tex', 'tex', 'tex', 'tex', 'tex', 'hapag',           // 7/20 = 35%
  'cmacgm', 'cmacgm', 'cmacgm', 'msc', 'msc',                  // 5/20 = 25%
  'maersk', 'maersk', 'slate', 'evergreen',                    // 4/20 = 20%
  'orange', 'cream',                                           // 2/20 = 10%
  'reefer', 'reefer',                                          // 2/20 = 10%
];

interface ContainerSlot {
  x: number;
  y: number;
  z: number;
  rotY: number;
  blockId: 'BLOCK-A' | 'BLOCK-B' | 'BLOCK-C' | 'BLOCK-D' | 'BMCT';
  rowIdx: number;
  bayIdx: number;
  tierIdx: number;
  fillOrder: number;
}

function hashDet(n: number): number {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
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

let cachedReachStackerGeos: {
  redChassis: THREE.BufferGeometry;
  yellowTrim: THREE.BufferGeometry;
  darkTiresCab: THREE.BufferGeometry;
  boomSpreader: THREE.BufferGeometry;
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

  // Boom arm + top-lift container spreader anchored at pivot origin (0, 0.72, -0.35)
  const arm = new THREE.BoxGeometry(0.20, 0.18, 1.48);
  const sprd = new THREE.BoxGeometry(0.50, 0.10, 1.38);
  const boomSpreader = buildMergedGeometry([
    { geo: arm, pos: [0, 0.32, 0.68], rot: [-0.42, 0, 0] },
    { geo: sprd, pos: [0, 0.56, 1.34] },
  ]);
  arm.dispose();
  sprd.dispose();

  cachedReachStackerGeos = { redChassis, yellowTrim, darkTiresCab, boomSpreader };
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

function ContainerBrandBatch({
  brand,
  slots,
  sharedBoxGeo,
}: {
  brand: ContainerBrand;
  slots: ContainerSlot[];
  sharedBoxGeo: THREE.BoxGeometry;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const pbr = useMemo(() => getContainerTextureSet(brand), [brand]);
  const lastKeyRef = useRef('');

  useFrame(() => {
    const inst = meshRef.current;
    if (!inst || slots.length === 0) return;

    const blocks = usePortStore.getState().blocks;
    const a = blocks[0]?.occupied ?? 72;
    const b = blocks[1]?.occupied ?? 84;
    const c = blocks[2]?.occupied ?? 58;
    const d = blocks[3]?.occupied ?? 64;
    const key = `${a}|${b}|${c}|${d}`;
    if (key === lastKeyRef.current) return;
    lastKeyRef.current = key;

    const ratios: Record<ContainerSlot['blockId'], number> = {
      'BLOCK-A': 0.65 + 0.35 * Math.min(1, a / (blocks[0]?.totalCapacity || 120)),
      'BLOCK-B': 0.65 + 0.35 * Math.min(1, b / (blocks[1]?.totalCapacity || 120)),
      'BLOCK-C': 0.65 + 0.35 * Math.min(1, c / (blocks[2]?.totalCapacity || 120)),
      'BLOCK-D': 0.65 + 0.35 * Math.min(1, d / (blocks[3]?.totalCapacity || 120)),
      BMCT: 1.0,
    };

    for (let idx = 0; idx < slots.length; idx++) {
      const s = slots[idx];
      const visible = s.fillOrder <= ratios[s.blockId];
      _occDummy.position.set(s.x, visible ? s.y : -40, s.z);
      _occDummy.rotation.set(0, s.rotY, 0);
      _occDummy.scale.setScalar(visible ? 1 : 0);
      _occDummy.updateMatrix();
      inst.setMatrixAt(idx, _occDummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (!inst.boundingSphere || inst.boundingSphere.radius < 1500) {
      inst.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2500);
    }
  });

  if (slots.length === 0) return null;

  return (
    <instancedMesh
      ref={meshRef}
      geometry={sharedBoxGeo}
      args={[undefined, undefined, slots.length]}
      castShadow
      receiveShadow
      frustumCulled={false}
      onClick={(e) => {
        if (e.instanceId === undefined) return;
        e.stopPropagation();
        const s = slots[e.instanceId];
        if (!s) return;
        const manifest = buildDeterministicContainerManifest({
          id: `YARD-${s.blockId}-${brand}-${s.rowIdx}-${s.bayIdx}-${s.tierIdx}`,
          brand,
          carrierKind: 'yard',
          carrierId: s.blockId,
          locationText: `Stacked in ${s.blockId === 'BMCT' ? 'BMCT Yard' : s.blockId} · Row ${s.rowIdx} · Bay ${s.bayIdx} · Tier ${s.tierIdx}`,
          worldPos: [s.x, s.y, s.z],
          rotY: s.rotY,
        });
        usePortStore.getState().selectContainer(manifest);
      }}
    >
      <meshStandardMaterial
        map={pbr.map}
        bumpMap={pbr.bumpMap}
        bumpScale={0.14}
        roughnessMap={pbr.roughnessMap}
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

  const blvdTex = useMemo(() => getYardBoulevardTexture(), []);
  const crossTex = useMemo(() => getYardCrossAlleyTexture(), []);
  const hatchTex = useMemo(() => getYardIntersectionHatchTexture(), []);
  const slotOutlineTex = useMemo(() => getContainerSlotOutlineTexture(), []);

  // Build dense geometric 6-row container grid (2,600+ instances), 18 RTGs, 8 Reach Stackers, & Utility Islands
  const {
    slotsByBrand,
    groundSlots,
    crossAlleys,
    hatchIntersections,
    runways,
    rtgPositions,
    reachStackers,
    floodlights,
    blockBadges,
    stagedTrailers,
  } = useMemo(() => {
    const byBrand = new Map<ContainerBrand, ContainerSlot[]>();
    ACTIVE_BRANDS.forEach((b) => byBrand.set(b, []));

    const gSlots: { x: number; y: number; z: number; rotY: number }[] = [];
    // 4 multi-row block columns: W1 (-0.35), W2 (+5.25) | Central Blvd (10.6) | E1 (+16.05), E2 (+21.75)
    const blockColumns = [
      { cx: -0.35, halfSpan: 2.08 },
      { cx: 5.25, halfSpan: 2.08 },
      { cx: 16.05, halfSpan: 2.08 },
      { cx: 21.75, halfSpan: 2.08 },
    ];
    // 6 parallel container rows per block (tight 0.50m pitch -> hairline 0.04m seam matching Ref 2 density!)
    const colOffsets = [-1.25, -0.75, -0.25, 0.25, 0.75, 1.25];
    const yardTopY = 0.49;

    // 5 Z-bands cleanly separated by 4 perpendicular cross-alleys (-49.5, -21.0, +17.5, +43.5)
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
      { blockId: 'BLOCK-D', zStart: 74.4, zCount: 5, bayPitch: 1.62, maxTiers: 4, secId: 'SEC-B' },
    ];

    bayBands.forEach((band, bIdx) => {
      blockColumns.forEach((col, cColIdx) => {
        for (let bay = 0; bay < band.zCount; bay++) {
          const z = band.zStart + bay * band.bayPitch;
          colOffsets.forEach((ox, rIdx) => {
            const x = col.cx + ox;
            // Always paint off-white/yellow rectangular bay outline cleanly above slab (zero zoom Z-fighting)
            gSlots.push({ x, y: yardTopY + 0.025, z, rotY: 0 });

            const rnd = hashDet(bIdx * 971 + cColIdx * 239 + bay * 37 + rIdx * 11);
            // Leave ~8% open slots so painted bay lines show naturally inside towering 3-5 tier stacks
            if (rnd < 0.08) return;

            // Dense tall 3..5 tier stacking matching Ref 2 container yard
            const tiers =
              rnd < 0.16
                ? 2
                : rnd < 0.42
                  ? 3
                  : rnd < 0.76
                    ? Math.min(4, band.maxTiers)
                    : band.maxTiers;

            for (let t = 0; t < tiers; t++) {
              const y = yardTopY + 0.17 + t * 0.346;
              const pHash = hashDet(bIdx * 61 + cColIdx * 29 + bay * 13 + rIdx * 17 + t * 41);
              const brand = WEIGHTED_PALETTE[Math.floor(pHash * WEIGHTED_PALETTE.length) % WEIGHTED_PALETTE.length];
              // Top tiers carry higher fillOrder thresholds so deliveries add top containers live
              const fillOrder = t >= tiers - 1 ? 0.65 + (rnd * 0.35) : 0.1;
              byBrand.get(brand)!.push({
                x,
                y,
                z,
                rotY: 0,
                blockId: band.blockId,
                rowIdx: cColIdx * 6 + rIdx + 1,
                bayIdx: bay + 1,
                tierIdx: t + 1,
                fillOrder,
              });
            }
          });
        }
      });
    });

    // Concrete RTG tire runways straddling the outer edges of all 6-row blocks
    const rws: { x: number; z: number; len: number; rotY: number }[] = [];
    blockColumns.forEach((col) => {
      bayBands.forEach((band) => {
        const spanLen = band.zCount * band.bayPitch + 0.6;
        const midZ = band.zStart + (band.zCount - 1) * band.bayPitch * 0.5;
        rws.push({ x: col.cx - col.halfSpan, z: midZ, len: spanLen, rotY: 0 });
        rws.push({ x: col.cx + col.halfSpan, z: midZ, len: spanLen, rotY: 0 });
      });
    });

    // BMCT (PSA 4th Container Terminal) dense yard: 380+ containers, runways & 6 RTGs
    const bmctCx = -78;
    const bmctCz = 149;
    const bmctRot = -0.35;
    const bmctY = 0.68;
    const bc = Math.cos(bmctRot);
    const bs = Math.sin(bmctRot);
    const toBmct = (lx: number, lz: number): [number, number] => [
      bmctCx + lx * bc + lz * bs,
      bmctCz - lx * bs + lz * bc,
    ];

    const bmctRowLxs = [-3.2, 4.2, 11.4];
    const bmctColOffsets = [-0.56, 0, 0.56];
    [-36, 4].forEach((zStart, blkIdx) => {
      bmctRowLxs.forEach((rlx, rIdx) => {
        for (let bay = 0; bay < 20; bay++) {
          const lz = zStart + bay * 1.56;
          bmctColOffsets.forEach((cx, cIdx) => {
            const lx = rlx + cx;
            const [wx, wz] = toBmct(lx, lz);
            gSlots.push({ x: wx, y: bmctY + 0.025, z: wz, rotY: bmctRot });
            const rnd = hashDet(blkIdx * 701 + rIdx * 173 + bay * 29 + cIdx * 11 + 42);
            if (rnd < 0.14) return;
            const tiers = 2 + Math.floor(rnd * 3.1);
            for (let t = 0; t < tiers; t++) {
              const wy = bmctY + 0.17 + t * 0.346;
              const pHash = hashDet(blkIdx * 43 + rIdx * 23 + bay * 9 + cIdx * 17 + t * 31);
              const brand = WEIGHTED_PALETTE[Math.floor(pHash * WEIGHTED_PALETTE.length) % WEIGHTED_PALETTE.length];
              byBrand.get(brand)!.push({
                x: wx,
                y: wy,
                z: wz,
                rotY: bmctRot,
                blockId: 'BMCT',
                rowIdx: rIdx * 3 + cIdx + 1,
                bayIdx: blkIdx * 20 + bay + 1,
                tierIdx: t + 1,
                fillOrder: 0.1,
              });
            }
          });
        }
        const [rx1, rz1] = toBmct(rlx - 1.85, zStart + 15);
        const [rx2, rz2] = toBmct(rlx + 1.85, zStart + 15);
        rws.push({ x: rx1, z: rz1, len: 31, rotY: bmctRot });
        rws.push({ x: rx2, z: rz2, len: 31, rotY: bmctRot });
      });
    });

    // 4 Perpendicular Cross-Alleys + Hatched Intersection Buffers
    const alleys = [
      { z: -49.5, w: 3.1 },
      { z: -21.0, w: 3.1 },
      { z: 17.5, w: 3.5 },
      { z: 43.5, w: 3.3 },
    ];
    const hatches = alleys.map((a) => ({ x: 10.6, z: a.z, w: 4.8, d: a.w + 0.2 }));

    // 12 Main Yard JNPT Royal Blue RTG Cranes spanning 6-row blocks (5 animated!) + 6 BMCT RTGs = 18 RTGs
    const rtgs: {
      x: number;
      y: number;
      z: number;
      rotY: number;
      tx: number;
      halfSpanScale: number;
      animatePatrol: boolean;
      phase: number;
    }[] = [
      // BLOCK-A (North & South bands)
      { x: -0.35, y: 0.48, z: -61.0, rotY: 0, tx: -0.5, halfSpanScale: 1.0, animatePatrol: true, phase: 0.0 },
      { x: 16.05, y: 0.48, z: -59.5, rotY: 0, tx: 0.6, halfSpanScale: 1.0, animatePatrol: false, phase: 0.2 },
      { x: 5.25, y: 0.48, z: -36.0, rotY: 0, tx: 0.3, halfSpanScale: 1.0, animatePatrol: true, phase: 0.35 },
      { x: 21.75, y: 0.48, z: -33.0, rotY: 0, tx: -0.6, halfSpanScale: 1.0, animatePatrol: false, phase: 0.5 },
      // BLOCK-B (Central dense band)
      { x: -0.35, y: 0.48, z: -8.0, rotY: 0, tx: 0.4, halfSpanScale: 1.0, animatePatrol: true, phase: 0.18 },
      { x: 5.25, y: 0.48, z: 4.5, rotY: 0, tx: -0.4, halfSpanScale: 1.0, animatePatrol: false, phase: 0.4 },
      { x: 16.05, y: 0.48, z: -4.0, rotY: 0, tx: 0.5, halfSpanScale: 1.0, animatePatrol: true, phase: 0.68 },
      { x: 21.75, y: 0.48, z: 7.0, rotY: 0, tx: -0.2, halfSpanScale: 1.0, animatePatrol: false, phase: 0.8 },
      // BLOCK-C (South SEC-A)
      { x: 5.25, y: 0.48, z: 29.0, rotY: 0, tx: 0.3, halfSpanScale: 1.0, animatePatrol: false, phase: 0.1 },
      { x: 16.05, y: 0.48, z: 32.0, rotY: 0, tx: -0.5, halfSpanScale: 1.0, animatePatrol: false, phase: 0.25 },
      // BLOCK-D (SEC-B, safely north of Z=71 South Yard Cross-Road)
      { x: -0.35, y: 0.48, z: 58.0, rotY: 0, tx: 0.4, halfSpanScale: 1.0, animatePatrol: true, phase: 0.52 },
      { x: 16.05, y: 0.48, z: 60.5, rotY: 0, tx: -0.3, halfSpanScale: 1.0, animatePatrol: false, phase: 0.74 },
    ];

    const bmctRtgSpecs: [number, number, number][] = [
      [-3.2, -26, 0.25],
      [4.2, -16, -0.35],
      [11.4, -22, 0.15],
      [-3.2, 16, -0.2],
      [4.2, 24, 0.3],
      [11.4, 18, -0.1],
    ];
    bmctRtgSpecs.forEach(([lx, lz, tx], i) => {
      const [wx, wz] = toBmct(lx, lz);
      rtgs.push({
        x: wx,
        y: bmctY,
        z: wz,
        rotY: bmctRot,
        tx,
        halfSpanScale: 0.89,
        animatePatrol: i === 1 || i === 4,
        phase: i * 0.2,
      });
    });

    // 8 Articulated Red & Yellow Reach Stackers positioned cleanly on Central Blvd & Cross-Alleys
    const reachSpecs: { x: number; z: number; rotY: number; animated: boolean; phase: number }[] = [
      { x: 8.85, z: -49.5, rotY: -Math.PI / 2, animated: true, phase: 0.0 },
      { x: 12.35, z: -49.5, rotY: Math.PI / 2, animated: false, phase: 0.2 },
      { x: 8.85, z: -21.0, rotY: -Math.PI / 2, animated: true, phase: 0.35 },
      { x: 12.35, z: -21.0, rotY: Math.PI / 2, animated: false, phase: 0.5 },
      { x: 8.85, z: 17.5, rotY: -Math.PI / 2, animated: true, phase: 0.68 },
      { x: 12.35, z: 17.5, rotY: Math.PI / 2, animated: false, phase: 0.8 },
      { x: 8.85, z: 43.5, rotY: -Math.PI / 2, animated: false, phase: 0.15 },
      { x: 12.35, z: 43.5, rotY: Math.PI / 2, animated: false, phase: 0.45 },
    ];

    // High-mast stadium floodlights strictly inside narrow utility islands (zero piercing stacks)
    const masts: [number, number, number][] = [];
    [-61, -35, -3, 30, 62].forEach((mz) => {
      masts.push([2.45, yardTopY, mz]);   // Utility median between W1 & W2
      masts.push([18.90, yardTopY, mz]);  // Utility median between E1 & E2
      masts.push([-5.2, yardTopY, mz]);   // West perimeter curb
      masts.push([25.2, yardTopY, mz]);   // East service curb
    });
    [-32, 0, 32].forEach((lz) => {
      const [mx1, mz1] = toBmct(-7.5, lz);
      const [mx2, mz2] = toBmct(14.5, lz);
      masts.push([mx1, bmctY, mz1], [mx2, bmctY, mz2]);
    });

    const badges = [
      { id: 'BLOCK-A', sec: 'SEC-A', pos: [10.6, yardTopY + 0.06, -24.5] as [number, number, number], rotY: 0, tex: getBlockSignTexture('BLOCK-A') },
      { id: 'BLOCK-B', sec: 'SEC-A', pos: [10.6, yardTopY + 0.06, 14.0] as [number, number, number], rotY: 0, tex: getBlockSignTexture('BLOCK-B') },
      { id: 'BLOCK-C', sec: 'SEC-A', pos: [10.6, yardTopY + 0.06, 40.2] as [number, number, number], rotY: 0, tex: getBlockSignTexture('BLOCK-C') },
      { id: 'BLOCK-D', sec: 'SEC-B', pos: [10.6, yardTopY + 0.06, 46.8] as [number, number, number], rotY: 0, tex: getBlockSignTexture('BLOCK-D') },
      { id: 'BMCT-YARD', sec: 'BMCT', pos: [toBmct(4.2, -1)[0], bmctY + 0.06, toBmct(4.2, -1)[1]] as [number, number, number], rotY: bmctRot, tex: getBlockSignTexture('BMCT 4TH') },
    ];

    // Bare skeletal chassis trailers & yard tractors staged along cross-alley bays (matching Ref 2)
    const stagedTrailers: [number, number, number][] = [
      [-1.8, 17.5, Math.PI / 2],
      [19.8, 17.5, -Math.PI / 2],
      [-1.8, -21.0, Math.PI / 2],
      [19.8, -49.5, -Math.PI / 2],
      [4.5, 43.5, Math.PI / 2],
      [17.5, 43.5, -Math.PI / 2],
    ];

    return {
      slotsByBrand: byBrand,
      groundSlots: gSlots,
      crossAlleys: alleys,
      hatchIntersections: hatches,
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
  const reachCargoRef = useRef<THREE.InstancedMesh>(null);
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

    // Reach Stacker base chassis instances (static parked base, animated booms below)
    if (reachRedRef.current && reachYellowRef.current && reachDarkRef.current) {
      reachStackers.forEach((rs, i) => {
        dummy.position.set(rs.x, 0.50, rs.z);
        dummy.rotation.set(0, rs.rotY, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        reachRedRef.current!.setMatrixAt(i, dummy.matrix);
        reachYellowRef.current!.setMatrixAt(i, dummy.matrix);
        reachDarkRef.current!.setMatrixAt(i, dummy.matrix);
      });
      [reachRedRef, reachYellowRef, reachDarkRef].forEach((r) => {
        if (r.current) {
          r.current.instanceMatrix.needsUpdate = true;
          r.current.matrixAutoUpdate = false;
        }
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
        dummy.position.set(sx, 0.50 + 0.26, sz);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        stagedFrameRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(sx + Math.sin(rotY) * 1.05, 0.50 + 0.45, sz + Math.cos(rotY) * 1.05);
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

  // Smooth RTG patrol/hoist + 3 Animated Cross-Alley Reach Stackers
  useFrame((state) => {
    const t = state.clock.elapsedTime;

    for (let i = 0; i < rtgPositions.length; i++) {
      const r = rtgPositions[i];
      const patrolZ = r.animatePatrol ? Math.sin(t * 0.14 + r.phase * Math.PI * 2) * 2.6 : 0;
      const trolleyShift = r.animatePatrol ? Math.sin(t * 0.28 + r.phase * 5) * 1.1 : r.tx;
      const hoistDip = r.animatePatrol ? Math.max(0, Math.sin(t * 0.34 + r.phase * 7)) * 0.85 : 0;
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

      if (r.animatePatrol && hoistDip > 0.05) {
        _animObj.position.set(wx + trolleyShift * c, r.y + 2.38 - hoistDip * 0.72, wz - trolleyShift * s);
        _animObj.scale.setScalar(1);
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

    for (let i = 0; i < reachStackers.length; i++) {
      const rs = reachStackers[i];
      const liftPhase = rs.animated ? 0.5 - 0.5 * Math.cos(t * 0.36 + rs.phase * Math.PI * 2) : 0.25;
      const pitch = -liftPhase * 0.28;
      const cs = Math.cos(rs.rotY);
      const sn = Math.sin(rs.rotY);

      // Boom pivot at local [0, 0.72, -0.35]
      _animObj.position.set(rs.x - 0.35 * sn, 0.50 + 0.72, rs.z - 0.35 * cs);
      _animObj.rotation.set(pitch, rs.rotY, 0);
      _animObj.scale.setScalar(1);
      _animObj.updateMatrix();
      reachBoomRef.current?.setMatrixAt(i, _animObj.matrix);

      if (rs.animated) {
        const reachDist = 1.05 + liftPhase * 0.35;
        const cargoY = 0.50 + 1.04 + Math.sin(-pitch) * 0.85;
        _animObj.position.set(rs.x + reachDist * sn, cargoY, rs.z + reachDist * cs);
        _animObj.rotation.set(0, rs.rotY, 0);
        _animObj.scale.setScalar(1);
      } else {
        _animObj.position.set(rs.x, -30, rs.z);
        _animObj.scale.setScalar(0);
      }
      _animObj.updateMatrix();
      reachCargoRef.current?.setMatrixAt(i, _animObj.matrix);
    }

    [blueRtgRef, yellowRtgRef, tireRtgRef, trolleyRtgRef, rtgCargoRef, signRtgRef, reachBoomRef, reachCargoRef].forEach((ref) => {
      if (ref.current) ref.current.instanceMatrix.needsUpdate = true;
    });
  });

  const texCargo = useMemo(() => getContainerTextureSet('tex'), []);
  const mscCargo = useMemo(() => getContainerTextureSet('msc'), []);

  return (
    <group name="Step2-OpenContainerYard">
      {/* Central 2-Lane Yard Boulevard (X=10.6, Z=-72..+85) with painted directional arrows */}
      <mesh
        position={[10.6, 0.534, 6.5]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          onSelectSection('SEC-A');
        }}
      >
        <planeGeometry args={[4.6, 157]} />
        <meshStandardMaterial map={blvdTex} roughness={0.84} polygonOffset polygonOffsetFactor={-4} polygonOffsetUnits={-4} />
      </mesh>

      {/* 4 Perpendicular Cross-Alleys + Hatched Intersection Buffers */}
      {crossAlleys.map((al) => (
        <mesh
          key={`alley-${al.z}`}
          position={[10.5, 0.528, al.z]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        >
          <planeGeometry args={[32.8, al.w]} />
          <meshStandardMaterial map={crossTex} roughness={0.85} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} />
        </mesh>
      ))}
      {hatchIntersections.map((hi) => (
        <mesh
          key={`hatch-${hi.z}`}
          position={[hi.x, 0.542, hi.z]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        >
          <planeGeometry args={[hi.w, hi.d]} />
          <meshStandardMaterial map={hatchTex} roughness={0.84} polygonOffset polygonOffsetFactor={-5} polygonOffsetUnits={-5} />
        </mesh>
      ))}

      {/* Painted Off-White & Safety-Yellow Ground Container Slot Outlines visible at ALL zoom levels */}
      <instancedMesh ref={slotOutlineRef} args={[undefined, undefined, groundSlots.length]} frustumCulled={false}>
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
      <instancedMesh ref={stagedFrameRef} args={[undefined, undefined, stagedTrailers.length]}>
        <boxGeometry args={[0.52, 0.14, 1.72]} />
        <meshStandardMaterial color="#ca8a04" roughness={0.55} />
      </instancedMesh>
      <instancedMesh ref={stagedCabRef} args={[undefined, undefined, stagedTrailers.length]} castShadow>
        <boxGeometry args={[0.62, 0.52, 0.62]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.48} />
      </instancedMesh>

      {/* Yellow/White RTG Tire Runway Strips straddling 6-Row Blocks */}
      <instancedMesh ref={runwayRef} args={[undefined, undefined, runways.length]} receiveShadow frustumCulled={false}>
        <boxGeometry args={[0.44, 0.036, 1]} />
        <meshStandardMaterial color="#facc15" roughness={0.78} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} />
      </instancedMesh>

      {/* 2,600+ Instanced Weathered 3–5 Tier Corrugated ISO Containers (Every container clickable!) */}
      {ACTIVE_BRANDS.map((brand) => (
        <ContainerBrandBatch
          key={brand}
          brand={brand}
          slots={slotsByBrand.get(brand) || []}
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
          castShadow
        >
          <meshStandardMaterial map={texCargo.map} roughness={0.62} />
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
          geometry={reachGeos.boomSpreader}
          args={[undefined, undefined, reachStackers.length]}
          castShadow
        >
          <meshStandardMaterial color="#334155" roughness={0.5} metalness={0.45} />
        </instancedMesh>
        <instancedMesh
          ref={reachCargoRef}
          geometry={rtgGeos.spreaderBox}
          args={[undefined, undefined, reachStackers.length]}
          castShadow
        >
          <meshStandardMaterial map={mscCargo.map} roughness={0.62} />
        </instancedMesh>
      </group>

      {/* High-Mast Floodlights seated strictly on narrow painted utility median islands */}
      <instancedMesh ref={mastIslandRef} args={[undefined, undefined, floodlights.length]}>
        <boxGeometry args={[0.55, 0.12, 1.35]} />
        <meshStandardMaterial map={curbPbr.map} roughness={0.65} />
      </instancedMesh>
      <instancedMesh ref={mastPoleRef} args={[undefined, undefined, floodlights.length]}>
        <cylinderGeometry args={[0.05, 0.09, 4.2, 6]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.6} roughness={0.4} />
      </instancedMesh>
      <instancedMesh ref={mastCrownRef} args={[undefined, undefined, floodlights.length]}>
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
          <planeGeometry args={[4.2, 1.05]} />
          <meshBasicMaterial map={b.tex} transparent polygonOffset polygonOffsetFactor={-6} polygonOffsetUnits={-6} />
        </mesh>
      ))}
    </group>
  );
}
