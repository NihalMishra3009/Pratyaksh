import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useShallow } from 'zustand/react/shallow';
import { usePortStore } from '../../../store/usePortStore';
import { buildMergedGeometry, type GeometryPart } from '../../../utils/geoHelpers';
import {
  getContainerTextureSet,
  getManagerShirtTexture,
  getSafetyVestTexture,
  getSolarPanelTexture,
  getWarehouseFacadeTextures,
  getWarehouseLabelTexture,
  getWarehouseRoofTextures,
  getWorkTrousersTexture,
  getZebraCrosswalkTexture,
} from '../../../utils/pbrTextures';

export interface Step2WarehouseInfo {
  id: string;
  name: string;
  subtitle: string;
  category: string;
  zoneTag: string;
  totalCapacity: number;
  occupied: number;
  freeSpace: number;
  color: string;
  xCenter: number;
  zCenter: number;
  loadingBays: number;
  backedTrucks: number;
}

export const STEP2_WAREHOUSES: Step2WarehouseInfo[] = [
  {
    id: 'WH-01',
    name: 'Cold Storage Hub',
    subtitle: 'COLD-CHAIN REEFER',
    category: 'Reefer / Cold-Chain',
    zoneTag: 'Zone 4A · Thermal Insulated',
    totalCapacity: 120,
    occupied: 86,
    freeSpace: 34,
    color: '#38bdf8',
    xCenter: 52.0,
    zCenter: -60,
    loadingBays: 5,
    backedTrucks: 2,
  },
  {
    id: 'WH-02',
    name: 'Bonded & Retail 3PL',
    subtitle: 'HIGH-VALUE TECH',
    category: 'High-Value Electronics',
    zoneTag: 'Zone 4A/4B · CCTV Bonded',
    totalCapacity: 100,
    occupied: 68,
    freeSpace: 32,
    color: '#a78bfa',
    xCenter: 52.0,
    zCenter: -32,
    loadingBays: 5,
    backedTrucks: 2,
  },
  {
    id: 'WH-03',
    name: 'CFS Import Warehouse-1',
    subtitle: 'EXPORT / IMPORT CFS',
    category: 'Export / Import Consolidation',
    zoneTag: 'Zone 5 · Bulk Consolidation',
    totalCapacity: 140,
    occupied: 96,
    freeSpace: 44,
    color: '#60a5fa',
    xCenter: 52.0,
    zCenter: -4,
    loadingBays: 5,
    backedTrucks: 2,
  },
  {
    id: 'WH-04',
    name: 'Hazmat & Liquid Annex',
    subtitle: 'HAZMAT / CHEMICAL',
    category: 'Chemical / POL Safety Buffer',
    zoneTag: 'Zone 3/4A · Isolated Bund',
    totalCapacity: 80,
    occupied: 46,
    freeSpace: 34,
    color: '#f59e0b',
    xCenter: 52.0,
    zCenter: 24,
    loadingBays: 5,
    backedTrucks: 2,
  },
  {
    id: 'WH-05',
    name: 'Customs DPD & Scanner',
    subtitle: 'CUSTOMS LCL + SCANNER',
    category: 'General Customs LCL',
    zoneTag: 'Zone 5 · Drive-Through X-Ray',
    totalCapacity: 130,
    occupied: 82,
    freeSpace: 48,
    color: '#2dd4bf',
    xCenter: 52.0,
    zCenter: 52,
    loadingBays: 5,
    backedTrucks: 2,
  },
];

const PAD_TOP_Y = 0.54;

let cachedWh2Geos: {
  walls: THREE.BufferGeometry;
  roof: THREE.BufferGeometry;
  cupolaAndVents: THREE.BufferGeometry;
  blueFascia: THREE.BufferGeometry;
  orangeTrim: THREE.BufferGeometry;
  apronAndGuards: THREE.BufferGeometry;
  darkBays: THREE.BufferGeometry;
  rustContainers: THREE.BufferGeometry;
  navyContainers: THREE.BufferGeometry;
  whiteContainers: THREE.BufferGeometry;
  truckCabsWhite: THREE.BufferGeometry;
  truckCabsRed: THREE.BufferGeometry;
  truckChassis: THREE.BufferGeometry;
  racks: THREE.BufferGeometry;
  bumpers: THREE.BufferGeometry;
} | null = null;

function createGableWallGeo(w: number, wallH: number, apexH: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0);
  shape.lineTo(w / 2, 0);
  shape.lineTo(w / 2, wallH);
  shape.lineTo(0, wallH + apexH);
  shape.lineTo(-w / 2, wallH);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.translate(0, 0, -depth / 2);

  // Normalize UVs smoothly so corrugated siding & upper band wrap across gable ends cleanly
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const totalH = wallH + apexH;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    uv.setXY(i, (px + w / 2) / w, py / totalH);
  }
  uv.needsUpdate = true;
  return geo;
}

function getSharedWh2Geos() {
  if (cachedWh2Geos) return cachedWh2Geos;

  const W = 7.6;
  const L = 16.6;
  const H = 2.42;
  const apexRise = 0.62;
  const slopeAngle = Math.atan2(apexRise, W / 2);
  const slopeWidth = Math.hypot(W / 2 + 0.28, apexRise);

  // 1. Enclosed corrugated perimeter walls + true triangular gable ends
  const wLong = new THREE.BoxGeometry(0.18, H, L);
  const gableEnd = createGableWallGeo(W, H, apexRise, 0.18);
  const walls = buildMergedGeometry([
    { geo: wLong, pos: [W / 2 - 0.09, H / 2, 0] },
    { geo: wLong, pos: [-W / 2 + 0.09, H / 2, 0] },
    { geo: gableEnd, pos: [0, 0, L / 2 - 0.09] },
    { geo: gableEnd, pos: [0, 0, -L / 2 + 0.09] },
  ]);
  wLong.dispose();
  gableEnd.dispose();

  // 2. Pitched standing-seam roof slopes with overhanging eaves
  const rHalf = new THREE.BoxGeometry(slopeWidth, 0.11, L + 0.56);
  const roof = buildMergedGeometry([
    { geo: rHalf, pos: [-(W / 4 + 0.08), H + apexRise * 0.5, 0], rot: [0, 0, slopeAngle] },
    { geo: rHalf, pos: [W / 4 + 0.08, H + apexRise * 0.5, 0], rot: [0, 0, -slopeAngle] },
  ]);
  rHalf.dispose();

  // 3. Raised full-length monitor ridge clerestory cupola + turbo roof exhaust vents
  const cupolaBase = new THREE.BoxGeometry(1.36, 0.28, L - 0.9);
  const cupolaCapHalf = new THREE.BoxGeometry(0.86, 0.08, L - 0.55);
  const ventCowls = new THREE.CylinderGeometry(0.16, 0.2, 0.18, 8);
  const roofParts: GeometryPart[] = [
    { geo: cupolaBase, pos: [0, H + apexRise + 0.12, 0] },
    { geo: cupolaCapHalf, pos: [-0.39, H + apexRise + 0.28, 0], rot: [0, 0, 0.16] },
    { geo: cupolaCapHalf, pos: [0.39, H + apexRise + 0.28, 0], rot: [0, 0, -0.16] },
  ];
  [-5.8, -2.0, 2.0, 5.8].forEach((vz) => {
    roofParts.push(
      { geo: ventCowls, pos: [-1.8, H + apexRise * 0.56, vz] },
      { geo: ventCowls, pos: [1.8, H + apexRise * 0.56, vz] }
    );
  });
  const cupolaAndVents = buildMergedGeometry(roofParts);
  cupolaBase.dispose();
  cupolaCapHalf.dispose();
  ventCowls.dispose();

  // 4. Slate-Blue (#325A7F) Corner Pilasters, Upper Fascia, Overhanging Loading Canopy & Annex Trim
  const cornerPil = new THREE.BoxGeometry(0.32, H + 0.06, 0.34);
  const canopyDeck = new THREE.BoxGeometry(1.48, 0.1, L - 0.6);
  const canopyFascia = new THREE.BoxGeometry(0.08, 0.34, L - 0.55);
  const gableEdgeBeam = new THREE.BoxGeometry(slopeWidth, 0.14, 0.14);
  const annexRoofTrim = new THREE.BoxGeometry(2.68, 0.14, 2.88);
  const blueFascia = buildMergedGeometry([
    { geo: cornerPil, pos: [-W / 2 + 0.08, H / 2, L / 2 - 0.08] },
    { geo: cornerPil, pos: [W / 2 - 0.08, H / 2, L / 2 - 0.08] },
    { geo: cornerPil, pos: [-W / 2 + 0.08, H / 2, -L / 2 + 0.08] },
    { geo: cornerPil, pos: [W / 2 - 0.08, H / 2, -L / 2 + 0.08] },
    { geo: canopyDeck, pos: [-W / 2 - 0.72, 1.66, 0] },
    { geo: canopyFascia, pos: [-W / 2 - 1.44, 1.56, 0] },
    // Gable verge trim beams
    { geo: gableEdgeBeam, pos: [-(W / 4 + 0.08), H + apexRise * 0.5, L / 2 + 0.24], rot: [0, 0, slopeAngle] },
    { geo: gableEdgeBeam, pos: [W / 4 + 0.08, H + apexRise * 0.5, L / 2 + 0.24], rot: [0, 0, -slopeAngle] },
    { geo: gableEdgeBeam, pos: [-(W / 4 + 0.08), H + apexRise * 0.5, -L / 2 - 0.24], rot: [0, 0, slopeAngle] },
    { geo: gableEdgeBeam, pos: [W / 4 + 0.08, H + apexRise * 0.5, -L / 2 - 0.24], rot: [0, 0, -slopeAngle] },
    { geo: annexRoofTrim, pos: [-W / 2 - 4.7, 1.18, L / 2 + 0.4] },
  ]);
  cornerPil.dispose();
  canopyDeck.dispose();
  canopyFascia.dispose();
  gableEdgeBeam.dispose();
  annexRoofTrim.dispose();

  // 5. Crisp Burnt-Orange (#D96B27) Horizontal Cladding Stripe & Canopy Accent Trim
  const orangeSideBand = new THREE.BoxGeometry(0.06, 0.12, L + 0.04);
  const orangeEndBand = new THREE.BoxGeometry(W + 0.08, 0.12, 0.06);
  const orangeCanopyLip = new THREE.BoxGeometry(0.07, 0.09, L - 0.52);
  const orangeTrim = buildMergedGeometry([
    { geo: orangeSideBand, pos: [-W / 2 - 0.01, H - 0.52, 0] },
    { geo: orangeSideBand, pos: [W / 2 + 0.01, H - 0.52, 0] },
    { geo: orangeEndBand, pos: [0, H - 0.52, L / 2 + 0.01] },
    { geo: orangeEndBand, pos: [0, H - 0.52, -L / 2 - 0.01] },
    { geo: orangeCanopyLip, pos: [-W / 2 - 1.46, 1.43, 0] },
  ]);
  orangeSideBand.dispose();
  orangeEndBand.dispose();
  orangeCanopyLip.dispose();

  // 6. Raised Concrete Loading Platform, Inclined Forklift Ramp, Office Annex, Guardhouse & Fence Posts
  const platform = new THREE.BoxGeometry(1.12, 0.40, L - 1.4);
  const ramp = new THREE.BoxGeometry(1.05, 0.18, 1.5);
  const plinth = new THREE.BoxGeometry(W + 0.16, 0.18, L + 0.16);
  const pierCol = new THREE.BoxGeometry(0.24, 1.35, 0.24);
  const annexWalls = new THREE.BoxGeometry(2.5, 1.12, 2.7);
  const guardBooth = new THREE.BoxGeometry(0.85, 0.92, 0.95);
  const fencePost = new THREE.BoxGeometry(0.07, 0.72, 0.07);
  const apronParts: GeometryPart[] = [
    { geo: plinth, pos: [0, 0.09, 0] },
    { geo: platform, pos: [-W / 2 - 0.54, 0.20, 0] },
    { geo: ramp, pos: [-W / 2 - 0.54, 0.12, L / 2 - 0.3], rot: [0.22, 0, 0] },
    { geo: annexWalls, pos: [-W / 2 - 4.7, 0.56, L / 2 + 0.4] },
    { geo: guardBooth, pos: [-W / 2 - 2.9, 0.46, -L / 2 - 0.2] },
  ];
  const bayZs = [-6.0, -3.6, -1.2, 1.2, 3.6, 6.0];
  [-7.2, -4.8, -2.4, 0, 2.4, 4.8, 7.2].forEach((pz) => {
    apronParts.push({ geo: pierCol, pos: [-W / 2 - 0.14, 0.95, pz] });
  });
  // Perimeter fence strictly enclosing the corner office annex island (NEVER blocking loading truck apron!)
  [-6.0, -4.8, -3.6].forEach((fx) => {
    apronParts.push({ geo: fencePost, pos: [-W / 2 + fx, 0.36, L / 2 + 1.95] });
  });
  [L / 2 - 0.9, L / 2 + 0.5, L / 2 + 1.9].forEach((fz) => {
    apronParts.push({ geo: fencePost, pos: [-W / 2 - 6.1, 0.36, fz] });
  });
  const apronAndGuards = buildMergedGeometry(apronParts);
  platform.dispose();
  ramp.dispose();
  plinth.dispose();
  pierCol.dispose();
  annexWalls.dispose();
  guardBooth.dispose();
  fencePost.dispose();

  // 7. 6 Deep Recessed Dock Doors, Clerestory Louver Strip, Black Rubber Seals, & Realistic Truck Windshields/Tires
  const door = new THREE.BoxGeometry(0.16, 1.24, 1.48);
  const dockSeal = new THREE.BoxGeometry(0.14, 1.28, 1.62);
  const louverBar = new THREE.BoxGeometry(1.40, 0.16, L - 1.1);
  const chassisBar = new THREE.BoxGeometry(2.68, 0.11, 0.56);
  const wheelTire = new THREE.CylinderGeometry(0.14, 0.14, 0.11, 10);
  const windshieldGeo = new THREE.BoxGeometry(0.06, 0.21, 0.58);
  const grilleGeo = new THREE.BoxGeometry(0.05, 0.15, 0.48);
  const mirrorGeo = new THREE.BoxGeometry(0.07, 0.16, 0.05);
  const stackGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.55, 6);
  const bayParts: GeometryPart[] = [{ geo: louverBar, pos: [0, H + apexRise + 0.13, 0] }];
  bayZs.forEach((bz) => {
    bayParts.push({ geo: dockSeal, pos: [-W / 2 - 0.04, 0.94, bz] });
    bayParts.push({ geo: door, pos: [-W / 2 - 0.08, 0.92, bz] });
  });
  const backedBayZs = [-6.0, -3.6, 1.2, 3.6, 6.0]; // Keep bay -1.2 clear for visible dock recess & forklifts
  backedBayZs.forEach((bz) => {
    bayParts.push({ geo: chassisBar, pos: [-W / 2 - 2.26, 0.25, bz] });
    // Narrow left/right truck tires tucked cleanly inside wheelbase (NO protruding drum!)
    [-1.48, -1.92, -2.86, -3.44].forEach((wx) => {
      [-0.27, 0.27].forEach((wz) => {
        bayParts.push({
          geo: wheelTire,
          pos: [-W / 2 + wx, 0.14, bz + wz],
          rot: [Math.PI / 2, 0, 0],
        });
      });
    });
    // Windshields, grilles, side mirrors & exhaust stacks facing outward (-X)
    bayParts.push(
      { geo: windshieldGeo, pos: [-W / 2 - 3.74, 0.58, bz] },
      { geo: grilleGeo, pos: [-W / 2 - 3.80, 0.36, bz] },
      { geo: mirrorGeo, pos: [-W / 2 - 3.65, 0.58, bz - 0.36] },
      { geo: mirrorGeo, pos: [-W / 2 - 3.65, 0.58, bz + 0.36] },
      { geo: stackGeo, pos: [-W / 2 - 3.04, 0.72, bz + 0.28] }
    );
  });
  const darkBays = buildMergedGeometry(bayParts);
  door.dispose();
  dockSeal.dispose();
  louverBar.dispose();
  chassisBar.dispose();
  wheelTire.dispose();
  windshieldGeo.dispose();
  grilleGeo.dispose();
  mirrorGeo.dispose();
  stackGeo.dispose();

  // 8. Yellow dock bumpers + tractor front hazard bumpers + corner office bollards (clear of road)
  const bumperGeo = new THREE.BoxGeometry(0.16, 0.20, 1.72);
  const truckBumper = new THREE.BoxGeometry(0.10, 0.14, 0.68);
  const bollardGeo = new THREE.CylinderGeometry(0.06, 0.07, 0.55, 6);
  const bumperParts: GeometryPart[] = bayZs.map((bz) => ({
    geo: bumperGeo,
    pos: [-W / 2 - 1.12, 0.28, bz],
  }));
  backedBayZs.forEach((bz) => {
    bumperParts.push({ geo: truckBumper, pos: [-W / 2 - 3.78, 0.20, bz] });
  });
  [-L / 2 - 0.8, L / 2 + 2.0].forEach((bz) => {
    bumperParts.push({ geo: bollardGeo, pos: [-W / 2 - 3.4, 0.28, bz] });
  });
  const bumpers = buildMergedGeometry(bumperParts);
  bumperGeo.dispose();
  truckBumper.dispose();
  bollardGeo.dispose();

  // 9. Multi-colored Backed 40ft Containers & Staging Boxes (Rust Red, Deep Navy, White Reefer)
  const box40 = new THREE.BoxGeometry(2.05, 0.68, 0.66);
  const rustContainers = buildMergedGeometry([
    { geo: box40, pos: [-W / 2 - 2.08, 0.66, -6.0] },
    { geo: box40, pos: [-W / 2 - 2.08, 0.66, 3.6] },
    { geo: box40, pos: [-W / 2 - 4.7, 0.34, -L / 2 - 1.3], rot: [0, Math.PI / 2, 0] }, // Corner staging box clear of apron
  ]);
  const navyContainers = buildMergedGeometry([
    { geo: box40, pos: [-W / 2 - 2.08, 0.66, -3.6] },
  ]);
  const whiteContainers = buildMergedGeometry([
    { geo: box40, pos: [-W / 2 - 2.08, 0.66, 6.0] },
  ]);
  box40.dispose();

  // 10. Sculpted Tractor Cabs (Sleeper + Nose + Roof Fairing) aligned cleanly over steer axle
  const cabBody = new THREE.BoxGeometry(0.66, 0.52, 0.66);
  const cabNose = new THREE.BoxGeometry(0.16, 0.28, 0.64);
  const cabRoof = new THREE.BoxGeometry(0.56, 0.11, 0.60);
  const addCabAt = (list: GeometryPart[], bz: number) => {
    list.push(
      { geo: cabBody, pos: [-W / 2 - 3.36, 0.48, bz] },
      { geo: cabNose, pos: [-W / 2 - 3.71, 0.36, bz], rot: [0, 0, -0.18] },
      { geo: cabRoof, pos: [-W / 2 - 3.32, 0.78, bz] }
    );
  };
  const whiteCabParts: GeometryPart[] = [];
  addCabAt(whiteCabParts, -6.0);
  addCabAt(whiteCabParts, 3.6);
  addCabAt(whiteCabParts, 6.0);
  const truckCabsWhite = buildMergedGeometry(whiteCabParts);

  const redCabParts: GeometryPart[] = [];
  addCabAt(redCabParts, -3.6);
  addCabAt(redCabParts, 1.2);
  const truckCabsRed = buildMergedGeometry(redCabParts);
  const truckChassis = buildMergedGeometry([{ geo: cabBody, pos: [0, -20, 0] }]);
  cabBody.dispose();
  cabNose.dispose();
  cabRoof.dispose();

  // Interior pallet racks (only rendered when warehouse is clicked in X-Ray mode)
  const upright = new THREE.BoxGeometry(0.82, 1.75, 0.08);
  const beam = new THREE.BoxGeometry(0.84, 0.06, 13.0);
  const rackParts: GeometryPart[] = [];
  [-2.0, 0, 2.0].forEach((ax) => {
    [-6.2, -2.1, 2.1, 6.2].forEach((rz) => rackParts.push({ geo: upright, pos: [ax, 0.9, rz] }));
    rackParts.push({ geo: beam, pos: [ax, 0.95, 0] });
  });
  const racks = buildMergedGeometry(rackParts);
  upright.dispose();
  beam.dispose();

  cachedWh2Geos = {
    walls,
    roof,
    cupolaAndVents,
    blueFascia,
    orangeTrim,
    apronAndGuards,
    darkBays,
    rustContainers,
    navyContainers,
    whiteContainers,
    truckCabsWhite,
    truckCabsRed,
    truckChassis,
    racks,
    bumpers,
  };
  return cachedWh2Geos;
}

function WarehouseInterior({ wh, isXray }: { wh: Step2WarehouseInfo; isXray: boolean }) {
  const geos = useMemo(() => getSharedWh2Geos(), []);
  const vestPbr = useMemo(() => getSafetyVestTexture(), []);
  const shirtTex = useMemo(() => getManagerShirtTexture(), []);
  const trousersTex = useMemo(() => getWorkTrousersTexture(), []);
  const crateMeshRef = useRef<THREE.InstancedMesh>(null);
  const workerGroupRef = useRef<THREE.Group>(null);
  const interiorForkRef = useRef<THREE.Group>(null);

  const interiorSlots = useMemo(() => {
    const slots: { pos: [number, number, number]; threshold: number }[] = [];
    const aisleXs = [-2.0, 0, 2.0];
    const bayZs = [-5.4, -3.2, -1.1, 1.1, 3.2, 5.4];
    const tierYs = [0.46, 1.28];
    let counter = 0;
    const total = aisleXs.length * bayZs.length * tierYs.length;
    aisleXs.forEach((ax) => {
      bayZs.forEach((bz) => {
        tierYs.forEach((ty) => {
          counter++;
          slots.push({ pos: [ax, ty, bz], threshold: counter / total });
        });
      });
    });
    return slots;
  }, []);

  const occRatio = Math.min(1, wh.occupied / wh.totalCapacity);

  useLayoutEffect(() => {
    if (!crateMeshRef.current) return;
    const dummy = new THREE.Object3D();
    interiorSlots.forEach((slot, i) => {
      const visible = slot.threshold <= occRatio;
      dummy.position.set(...slot.pos);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(visible ? 1 : 0);
      dummy.updateMatrix();
      crateMeshRef.current!.setMatrixAt(i, dummy.matrix);
    });
    crateMeshRef.current.instanceMatrix.needsUpdate = true;
    crateMeshRef.current.matrixAutoUpdate = false;
  }, [interiorSlots, occRatio]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (interiorForkRef.current) {
      const u = (t * 0.16) % 1;
      const z = -5.2 + (0.5 - 0.5 * Math.cos(u * Math.PI * 2)) * 10.4;
      interiorForkRef.current.position.set(1.0, 0.08, z);
      interiorForkRef.current.rotation.y = u < 0.5 ? 0 : Math.PI;
    }
    if (workerGroupRef.current) {
      const children = workerGroupRef.current.children;
      if (children[0]) {
        children[0].position.z = -3.0 + Math.sin(t * 0.55) * 2.2;
      }
      if (children[1]) {
        children[1].position.z = 2.8 - Math.sin(t * 0.48) * 2.4;
      }
      if (children[2]) {
        children[2].rotation.y = Math.sin(t * 0.9) * 0.5;
      }
    }
  });

  return (
    <group name={`${wh.id}-OnDemandInterior`}>
      <mesh position={[0, 0.04, 0]}>
        <boxGeometry args={[7.2, 0.08, 15.8]} />
        <meshStandardMaterial color="#64748B" roughness={0.88} />
      </mesh>
      <mesh geometry={geos.racks}>
        <meshStandardMaterial color="#F97316" metalness={0.55} roughness={0.45} />
      </mesh>
      <instancedMesh ref={crateMeshRef} args={[undefined, undefined, interiorSlots.length]}>
        <boxGeometry args={[0.68, 0.5, 1.32]} />
        <meshStandardMaterial color={wh.color} roughness={0.52} metalness={0.2} />
      </instancedMesh>

      {/* Interior Manager & PBR-Textured High-Vis Cargo Workers checking racks inside X-ray */}
      <group ref={workerGroupRef}>
        {[-1.0, 1.0].map((ax, idx) => (
          <group key={ax} position={[ax, 0.08, idx === 0 ? -3.0 : 2.8]}>
            <mesh position={[-0.04, 0.14, 0]}>
              <cylinderGeometry args={[0.032, 0.03, 0.28, 6]} />
              <meshStandardMaterial map={trousersTex} roughness={0.85} />
            </mesh>
            <mesh position={[0.04, 0.14, 0]}>
              <cylinderGeometry args={[0.032, 0.03, 0.28, 6]} />
              <meshStandardMaterial map={trousersTex} roughness={0.85} />
            </mesh>
            <mesh position={[0, 0.36, 0]}>
              <boxGeometry args={[0.18, 0.24, 0.11]} />
              <meshStandardMaterial map={vestPbr.map} bumpMap={vestPbr.bumpMap} bumpScale={0.03} roughnessMap={vestPbr.roughnessMap} roughness={0.58} />
            </mesh>
            <mesh position={[-0.11, 0.35, 0.01]} rotation={[0.14, 0, 0.14]}>
              <cylinderGeometry args={[0.026, 0.024, 0.20, 6]} />
              <meshStandardMaterial map={vestPbr.map} roughness={0.6} />
            </mesh>
            <mesh position={[0.11, 0.35, 0.01]} rotation={[0.14, 0, -0.14]}>
              <cylinderGeometry args={[0.026, 0.024, 0.20, 6]} />
              <meshStandardMaterial map={vestPbr.map} roughness={0.6} />
            </mesh>
            <mesh position={[0, 0.53, 0]}>
              <sphereGeometry args={[0.065, 8, 6]} />
              <meshStandardMaterial color="#FFFFFF" roughness={0.4} />
            </mesh>
            <mesh position={[0, 0.54, 0.055]}>
              <boxGeometry args={[0.11, 0.015, 0.055]} />
              <meshStandardMaterial color="#FFFFFF" />
            </mesh>
          </group>
        ))}
        {/* Interior Warehouse Manager with Uniform Shirt & Tablet */}
        <group position={[-1.0, 0.08, 0.4]}>
          <mesh position={[-0.04, 0.14, 0]}>
            <cylinderGeometry args={[0.032, 0.03, 0.28, 6]} />
            <meshStandardMaterial map={trousersTex} roughness={0.85} />
          </mesh>
          <mesh position={[0.04, 0.14, 0]}>
            <cylinderGeometry args={[0.032, 0.03, 0.28, 6]} />
            <meshStandardMaterial map={trousersTex} roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.36, 0]}>
            <boxGeometry args={[0.18, 0.24, 0.11]} />
            <meshStandardMaterial map={shirtTex} roughness={0.55} />
          </mesh>
          <mesh position={[-0.11, 0.35, 0.01]} rotation={[0.14, 0, 0.14]}>
            <cylinderGeometry args={[0.026, 0.024, 0.20, 6]} />
            <meshStandardMaterial map={shirtTex} roughness={0.55} />
          </mesh>
          <mesh position={[0.11, 0.35, 0.01]} rotation={[0.14, 0, -0.14]}>
            <cylinderGeometry args={[0.026, 0.024, 0.20, 6]} />
            <meshStandardMaterial map={shirtTex} roughness={0.55} />
          </mesh>
          <mesh position={[0, 0.53, 0]}>
            <sphereGeometry args={[0.065, 8, 6]} />
            <meshStandardMaterial color="#FFFFFF" />
          </mesh>
          <mesh position={[0, 0.54, 0.055]}>
            <boxGeometry args={[0.11, 0.015, 0.055]} />
            <meshStandardMaterial color="#FFFFFF" />
          </mesh>
          <mesh position={[0, 0.35, 0.16]} rotation={[-0.25, 0, 0]}>
            <boxGeometry args={[0.12, 0.02, 0.16]} />
            <meshStandardMaterial color="#38BDF8" emissive="#0284C7" emissiveIntensity={0.65} />
          </mesh>
        </group>
      </group>

      {/* Suspended Interior Aisle Markers (A1 / A2 / A3) visible in X-Ray mode */}
      {[-2.0, 0, 2.0].map((ax, aIdx) => (
        <mesh key={`aisle-tag-${aIdx}`} position={[ax, 2.02, -5.8]}>
          <boxGeometry args={[0.62, 0.26, 0.06]} />
          <meshStandardMaterial color="#0F172A" emissive={wh.color} emissiveIntensity={0.45} />
        </mesh>
      ))}

      {/* Interior Orange Aisle Forklift with Cargo Pallet */}
      <group ref={interiorForkRef} position={[1.0, 0.08, 0]}>
        <mesh position={[0, 0.22, -0.05]}>
          <boxGeometry args={[0.42, 0.32, 0.64]} />
          <meshStandardMaterial color="#F97316" roughness={0.45} />
        </mesh>
        <mesh position={[0, 0.56, 0.02]}>
          <boxGeometry args={[0.38, 0.42, 0.42]} />
          <meshStandardMaterial color="#1E293B" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0.28, 0.46]}>
          <boxGeometry args={[0.36, 0.24, 0.36]} />
          <meshStandardMaterial color="#D4A373" roughness={0.82} />
        </mesh>
      </group>

      {isXray && <pointLight position={[0, 1.9, 0]} color="#fef08a" intensity={18} distance={18} decay={1.5} />}

      {[-1.4, 1.4].map((lx, li) => (
        <mesh key={li} position={[lx, 2.22, 0]}>
          <boxGeometry args={[0.16, 0.06, 12.0]} />
          <meshStandardMaterial
            color="#FFFFFF"
            emissive="#FEF08A"
            emissiveIntensity={isXray ? 1.5 : 0.3}
          />
        </mesh>
      ))}
    </group>
  );
}

const XrayWarehouseOverlay = React.memo(function XrayWarehouseOverlay({
  wh,
  isXray,
  warehousePbr,
  roofPbr,
  onSelect,
  onFadeDone,
}: {
  wh: Step2WarehouseInfo;
  isXray: boolean;
  warehousePbr: ReturnType<typeof getWarehouseFacadeTextures>;
  roofPbr: ReturnType<typeof getWarehouseRoofTextures>;
  onSelect: () => void;
  onFadeDone: (id: string) => void;
}) {
  const geos = useMemo(() => getSharedWh2Geos(), []);
  const wallMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const roofMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const cupolaMatRef = useRef<THREE.MeshStandardMaterial>(null);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const targetOpacity = isXray ? 0.16 : 1.0;

    let currentOpacity = 1.0;
    [wallMatRef.current, roofMatRef.current, cupolaMatRef.current].forEach((mat, idx) => {
      if (!mat) return;
      mat.opacity = THREE.MathUtils.damp(mat.opacity, targetOpacity, 6.0, dt);
      mat.transparent = mat.opacity < 0.99;
      mat.depthWrite = mat.opacity >= 0.99;
      if (idx === 0) currentOpacity = mat.opacity;
    });

    if (!isXray && currentOpacity >= 0.99) {
      onFadeDone(wh.id);
    }
  });

  return (
    <group
      position={[wh.xCenter, PAD_TOP_Y, wh.zCenter]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      <WarehouseInterior wh={wh} isXray={isXray} />

      <mesh geometry={geos.walls} castShadow receiveShadow>
        <meshStandardMaterial
          ref={wallMatRef}
          map={warehousePbr.map}
          bumpMap={warehousePbr.bumpMap}
          bumpScale={0.05}
          roughnessMap={warehousePbr.roughnessMap}
          roughness={0.68}
        />
      </mesh>

      <mesh geometry={geos.roof} castShadow receiveShadow>
        <meshStandardMaterial
          ref={roofMatRef}
          map={roofPbr.map}
          bumpMap={roofPbr.bumpMap}
          bumpScale={0.05}
          roughnessMap={roofPbr.roughnessMap}
          roughness={0.58}
          metalness={0.22}
        />
      </mesh>

      <mesh geometry={geos.cupolaAndVents} castShadow>
        <meshStandardMaterial ref={cupolaMatRef} color="#D8D2C5" roughness={0.55} metalness={0.28} />
      </mesh>
    </group>
  );
});

export function Step2Warehouses({
  selectedWarehouseId,
  onSelectWarehouse,
}: {
  selectedWarehouseId: string | null;
  onSelectWarehouse: (id: string) => void;
}) {
  const storeWarehouses = usePortStore(useShallow((s) => s.warehouses));
  const liveWarehouses = useMemo(
    () =>
      STEP2_WAREHOUSES.map((base) => {
        const sw = storeWarehouses.find((w) => w.id === base.id);
        if (!sw) return base;
        return {
          ...base,
          occupied: sw.occupied,
          totalCapacity: sw.totalCapacity,
          freeSpace: Math.max(0, sw.totalCapacity - sw.occupied),
        };
      }),
    [storeWarehouses]
  );

  const [overlayIds, setOverlayIds] = useState<string[]>([]);

  useEffect(() => {
    if (selectedWarehouseId && !overlayIds.includes(selectedWarehouseId)) {
      setOverlayIds((prev) => [...prev, selectedWarehouseId]);
    }
  }, [selectedWarehouseId, overlayIds]);

  const handleFadeDone = (id: string) => {
    setOverlayIds((prev) => prev.filter((item) => item !== id));
  };

  const geos = useMemo(() => getSharedWh2Geos(), []);
  const warehousePbr = useMemo(() => getWarehouseFacadeTextures(), []);
  const roofPbr = useMemo(() => getWarehouseRoofTextures(), []);
  const rustBoxPbr = useMemo(() => getContainerTextureSet('tex'), []);
  const navyBoxPbr = useMemo(() => getContainerTextureSet('cmacgm'), []);
  const whiteBoxPbr = useMemo(() => getContainerTextureSet('reefer'), []);
  const zebraTex = useMemo(() => getZebraCrosswalkTexture(), []);
  const solarTex = useMemo(() => getSolarPanelTexture(), []);

  const solarArrayRef = useRef<THREE.InstancedMesh>(null);
  const turbineRef = useRef<THREE.InstancedMesh>(null);
  const extPalletRef = useRef<THREE.InstancedMesh>(null);
  const _tSpin = useMemo(() => new THREE.Object3D(), []);

  const scannerPostsGeo = useMemo(() => {
    const post = new THREE.BoxGeometry(0.45, 2.3, 0.45);
    const merged = buildMergedGeometry([
      { geo: post, pos: [0, 1.15, -1.35] },
      { geo: post, pos: [0, 1.15, 1.35] },
    ]);
    post.dispose();
    return merged;
  }, []);

  const fasciaTextures = useMemo(
    () =>
      STEP2_WAREHOUSES.map((wh) =>
        getWarehouseLabelTexture(wh.id, wh.subtitle, wh.color)
      ),
    []
  );

  const wallsRef = useRef<THREE.InstancedMesh>(null);
  const roofRef = useRef<THREE.InstancedMesh>(null);
  const cupolaRef = useRef<THREE.InstancedMesh>(null);
  const blueFasciaRef = useRef<THREE.InstancedMesh>(null);
  const orangeTrimRef = useRef<THREE.InstancedMesh>(null);
  const apronRef = useRef<THREE.InstancedMesh>(null);
  const baysRef = useRef<THREE.InstancedMesh>(null);
  const bumpersRef = useRef<THREE.InstancedMesh>(null);
  const rustBoxRef = useRef<THREE.InstancedMesh>(null);
  const navyBoxRef = useRef<THREE.InstancedMesh>(null);
  const whiteBoxRef = useRef<THREE.InstancedMesh>(null);
  const cabWhiteRef = useRef<THREE.InstancedMesh>(null);
  const cabRedRef = useRef<THREE.InstancedMesh>(null);
  const barBgRef = useRef<THREE.InstancedMesh>(null);
  const barFillRef = useRef<THREE.InstancedMesh>(null);
  const zebraRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    liveWarehouses.forEach((wh, idx) => {
      const hasOverlay = overlayIds.includes(wh.id);

      // Hide instanced walls & roof cleanly when interactive X-Ray overlay owns that shed
      dummy.position.set(wh.xCenter, PAD_TOP_Y, wh.zCenter);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(hasOverlay ? 0 : 1);
      dummy.updateMatrix();
      wallsRef.current?.setMatrixAt(idx, dummy.matrix);
      roofRef.current?.setMatrixAt(idx, dummy.matrix);
      cupolaRef.current?.setMatrixAt(idx, dummy.matrix);

      // Exterior fascia, apron, bays, bumpers & multi-colored docked semi-trucks stay crisp
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      blueFasciaRef.current?.setMatrixAt(idx, dummy.matrix);
      orangeTrimRef.current?.setMatrixAt(idx, dummy.matrix);
      apronRef.current?.setMatrixAt(idx, dummy.matrix);
      baysRef.current?.setMatrixAt(idx, dummy.matrix);
      bumpersRef.current?.setMatrixAt(idx, dummy.matrix);
      rustBoxRef.current?.setMatrixAt(idx, dummy.matrix);
      navyBoxRef.current?.setMatrixAt(idx, dummy.matrix);
      whiteBoxRef.current?.setMatrixAt(idx, dummy.matrix);
      cabWhiteRef.current?.setMatrixAt(idx, dummy.matrix);
      cabRedRef.current?.setMatrixAt(idx, dummy.matrix);

      // Sleek 3D live free-space indicator bar along west fascia eaves
      dummy.position.set(wh.xCenter - 3.96, PAD_TOP_Y + 2.24, wh.zCenter);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      barBgRef.current?.setMatrixAt(idx, dummy.matrix);

      const occRatio = Math.max(0.08, Math.min(1, wh.occupied / wh.totalCapacity));
      const barLen = 6.8 * occRatio;
      dummy.position.set(wh.xCenter - 4.00, PAD_TOP_Y + 2.24, wh.zCenter - (6.8 - barLen) / 2);
      dummy.scale.set(1, 1, occRatio);
      dummy.updateMatrix();
      barFillRef.current?.setMatrixAt(idx, dummy.matrix);
      color.set(wh.color);
      barFillRef.current?.setColorAt(idx, color);

      // Painted zebra crosswalk at each warehouse loading entrance
      dummy.position.set(wh.xCenter - 8.4, PAD_TOP_Y + 0.02, wh.zCenter + 7.4);
      dummy.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      zebraRef.current?.setMatrixAt(idx, dummy.matrix);

      // Rooftop Solar PV Panel Array (mounted cleanly on east & west pitched roof slopes)
      dummy.position.set(wh.xCenter + 1.9, PAD_TOP_Y + 2.79, wh.zCenter);
      dummy.rotation.set(0, 0, -Math.atan2(0.62, 3.8));
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      solarArrayRef.current?.setMatrixAt(idx * 2, dummy.matrix);

      dummy.position.set(wh.xCenter - 1.9, PAD_TOP_Y + 2.79, wh.zCenter);
      dummy.rotation.set(0, 0, Math.atan2(0.62, 3.8));
      dummy.updateMatrix();
      solarArrayRef.current?.setMatrixAt(idx * 2 + 1, dummy.matrix);

      // Exterior staged cargo pallets on elevated dock platform near bay -1.2
      dummy.position.set(wh.xCenter - 4.25, PAD_TOP_Y + 0.52, wh.zCenter - 1.15);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      extPalletRef.current?.setMatrixAt(idx * 2, dummy.matrix);

      dummy.position.set(wh.xCenter - 4.25, PAD_TOP_Y + 0.52, wh.zCenter + 1.95);
      dummy.updateMatrix();
      extPalletRef.current?.setMatrixAt(idx * 2 + 1, dummy.matrix);
    });

    if (solarArrayRef.current) {
      solarArrayRef.current.instanceMatrix.needsUpdate = true;
      solarArrayRef.current.matrixAutoUpdate = false;
    }
    if (extPalletRef.current) {
      extPalletRef.current.instanceMatrix.needsUpdate = true;
      extPalletRef.current.matrixAutoUpdate = false;
    }

    [
      wallsRef,
      roofRef,
      cupolaRef,
      blueFasciaRef,
      orangeTrimRef,
      apronRef,
      baysRef,
      bumpersRef,
      rustBoxRef,
      navyBoxRef,
      whiteBoxRef,
      cabWhiteRef,
      cabRedRef,
      barBgRef,
      barFillRef,
      zebraRef,
    ].forEach((r) => {
      if (r.current) {
        r.current.instanceMatrix.needsUpdate = true;
        r.current.matrixAutoUpdate = false;
      }
    });
    if (barFillRef.current?.instanceColor) {
      barFillRef.current.instanceColor.needsUpdate = true;
    }
  }, [overlayIds, liveWarehouses]);

  const handleInstancedClick = (e: { stopPropagation: () => void; instanceId?: number }) => {
    e.stopPropagation();
    if (e.instanceId !== undefined && STEP2_WAREHOUSES[e.instanceId]) {
      onSelectWarehouse(STEP2_WAREHOUSES[e.instanceId].id);
    }
  };

  useFrame((state) => {
    if (!turbineRef.current) return;
    const t = state.clock.elapsedTime;
    const offsets = [-5.8, -2.0, 2.0, 5.8];
    let idx = 0;
    for (let w = 0; w < STEP2_WAREHOUSES.length; w++) {
      const wh = STEP2_WAREHOUSES[w];
      for (let k = 0; k < offsets.length; k++) {
        _tSpin.position.set(wh.xCenter + 0.1, PAD_TOP_Y + 3.44, wh.zCenter + offsets[k]);
        _tSpin.rotation.set(0, t * 2.2 + w + k, 0);
        _tSpin.scale.setScalar(1);
        _tSpin.updateMatrix();
        turbineRef.current.setMatrixAt(idx++, _tSpin.matrix);
      }
    }
    turbineRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <group name="Step2-Warehouses-WH01-to-WH05">
      <instancedMesh
        ref={wallsRef}
        geometry={geos.walls}
        args={[undefined, undefined, STEP2_WAREHOUSES.length]}
        castShadow
        receiveShadow
        onClick={handleInstancedClick}
      >
        <meshStandardMaterial
          map={warehousePbr.map}
          bumpMap={warehousePbr.bumpMap}
          bumpScale={0.05}
          roughnessMap={warehousePbr.roughnessMap}
          roughness={0.68}
        />
      </instancedMesh>

      <instancedMesh
        ref={roofRef}
        geometry={geos.roof}
        args={[undefined, undefined, STEP2_WAREHOUSES.length]}
        castShadow
        receiveShadow
        onClick={handleInstancedClick}
      >
        <meshStandardMaterial
          map={roofPbr.map}
          bumpMap={roofPbr.bumpMap}
          bumpScale={0.05}
          roughnessMap={roofPbr.roughnessMap}
          roughness={0.58}
          metalness={0.22}
        />
      </instancedMesh>

      <instancedMesh
        ref={cupolaRef}
        geometry={geos.cupolaAndVents}
        args={[undefined, undefined, STEP2_WAREHOUSES.length]}
        castShadow
        onClick={handleInstancedClick}
      >
        <meshStandardMaterial color="#D8D2C5" roughness={0.55} metalness={0.28} />
      </instancedMesh>

      <instancedMesh
        ref={blueFasciaRef}
        geometry={geos.blueFascia}
        args={[undefined, undefined, STEP2_WAREHOUSES.length]}
        castShadow
        onClick={handleInstancedClick}
      >
        <meshStandardMaterial color="#325A7F" roughness={0.48} metalness={0.28} />
      </instancedMesh>

      <instancedMesh
        ref={orangeTrimRef}
        geometry={geos.orangeTrim}
        args={[undefined, undefined, STEP2_WAREHOUSES.length]}
        onClick={handleInstancedClick}
      >
        <meshStandardMaterial color="#D96B27" roughness={0.45} metalness={0.22} />
      </instancedMesh>

      <instancedMesh
        ref={apronRef}
        geometry={geos.apronAndGuards}
        args={[undefined, undefined, STEP2_WAREHOUSES.length]}
        receiveShadow
        onClick={handleInstancedClick}
      >
        <meshStandardMaterial color="#B5B8BD" roughness={0.85} />
      </instancedMesh>

      <instancedMesh
        ref={baysRef}
        geometry={geos.darkBays}
        args={[undefined, undefined, STEP2_WAREHOUSES.length]}
        onClick={handleInstancedClick}
      >
        <meshStandardMaterial color="#1E293B" roughness={0.82} />
      </instancedMesh>

      <instancedMesh
        ref={bumpersRef}
        geometry={geos.bumpers}
        args={[undefined, undefined, STEP2_WAREHOUSES.length]}
      >
        <meshStandardMaterial color="#F59E0B" roughness={0.55} />
      </instancedMesh>

      {/* Multi-Colored Docked 40ft Semi-Trucks & Staging Boxes */}
      <instancedMesh
        ref={rustBoxRef}
        geometry={geos.rustContainers}
        args={[undefined, undefined, STEP2_WAREHOUSES.length]}
        castShadow
        receiveShadow
        onClick={handleInstancedClick}
      >
        <meshStandardMaterial map={rustBoxPbr.map} bumpMap={rustBoxPbr.bumpMap} bumpScale={0.12} roughness={0.62} />
      </instancedMesh>
      <instancedMesh
        ref={navyBoxRef}
        geometry={geos.navyContainers}
        args={[undefined, undefined, STEP2_WAREHOUSES.length]}
        castShadow
        receiveShadow
        onClick={handleInstancedClick}
      >
        <meshStandardMaterial map={navyBoxPbr.map} bumpMap={navyBoxPbr.bumpMap} bumpScale={0.12} roughness={0.62} />
      </instancedMesh>
      <instancedMesh
        ref={whiteBoxRef}
        geometry={geos.whiteContainers}
        args={[undefined, undefined, STEP2_WAREHOUSES.length]}
        castShadow
        receiveShadow
        onClick={handleInstancedClick}
      >
        <meshStandardMaterial map={whiteBoxPbr.map} bumpMap={whiteBoxPbr.bumpMap} bumpScale={0.1} roughness={0.55} />
      </instancedMesh>
      <instancedMesh
        ref={cabWhiteRef}
        geometry={geos.truckCabsWhite}
        args={[undefined, undefined, STEP2_WAREHOUSES.length]}
        castShadow
        onClick={handleInstancedClick}
      >
        <meshStandardMaterial color="#F1F5F9" roughness={0.45} metalness={0.15} />
      </instancedMesh>
      <instancedMesh
        ref={cabRedRef}
        geometry={geos.truckCabsRed}
        args={[undefined, undefined, STEP2_WAREHOUSES.length]}
        castShadow
        onClick={handleInstancedClick}
      >
        <meshStandardMaterial color="#B91C1C" roughness={0.45} metalness={0.2} />
      </instancedMesh>

      <instancedMesh
        ref={barBgRef}
        args={[undefined, undefined, STEP2_WAREHOUSES.length]}
      >
        <boxGeometry args={[0.08, 0.22, 6.8]} />
        <meshBasicMaterial color="#0F172A" />
      </instancedMesh>

      <instancedMesh
        ref={barFillRef}
        args={[undefined, undefined, STEP2_WAREHOUSES.length]}
      >
        <boxGeometry args={[0.1, 0.16, 6.8]} />
        <meshBasicMaterial />
      </instancedMesh>

      <instancedMesh
        ref={zebraRef}
        args={[undefined, undefined, STEP2_WAREHOUSES.length]}
      >
        <planeGeometry args={[2.0, 1.3]} />
        <meshStandardMaterial map={zebraTex} roughness={0.82} />
      </instancedMesh>

      {/* Rooftop Solar PV Panel Arrays + Spinning Ventilator Turbines + Staged Cargo Pallets */}
      <instancedMesh
        ref={solarArrayRef}
        args={[undefined, undefined, STEP2_WAREHOUSES.length * 2]}
        onClick={(e) => {
          if (e.instanceId !== undefined) {
            e.stopPropagation();
            const wh = STEP2_WAREHOUSES[Math.floor(e.instanceId / 2)];
            if (wh) onSelectWarehouse(wh.id);
          }
        }}
      >
        <boxGeometry args={[2.6, 0.06, 12.2]} />
        <meshStandardMaterial map={solarTex} roughness={0.28} metalness={0.55} />
      </instancedMesh>
      <instancedMesh ref={turbineRef} args={[undefined, undefined, STEP2_WAREHOUSES.length * 4]}>
        <cylinderGeometry args={[0.24, 0.28, 0.22, 8]} />
        <meshStandardMaterial color="#CBD5E1" metalness={0.72} roughness={0.32} />
      </instancedMesh>
      <instancedMesh ref={extPalletRef} args={[undefined, undefined, STEP2_WAREHOUSES.length * 2]} castShadow>
        <boxGeometry args={[0.42, 0.28, 0.48]} />
        <meshStandardMaterial color="#D4A373" roughness={0.84} />
      </instancedMesh>

      {/* Painted zebra crosswalks + illuminated fascia signs */}
      {STEP2_WAREHOUSES.map((wh, idx) => (
        <group key={wh.id}>
          <mesh
            position={[wh.xCenter - 4.02, PAD_TOP_Y + 2.74, wh.zCenter]}
            rotation={[0, -Math.PI / 2, 0]}
            onClick={(e) => {
              e.stopPropagation();
              onSelectWarehouse(wh.id);
            }}
          >
            <planeGeometry args={[6.8, 0.92]} />
            <meshStandardMaterial map={fasciaTextures[idx]} roughness={0.4} />
          </mesh>
        </group>
      ))}

      {/* WH-05 Customs Drive-Through Container X-Ray Scanner Arch on south pad apron */}
      <group position={[44.8, PAD_TOP_Y, 60.2]}>
        <mesh geometry={scannerPostsGeo}>
          <meshStandardMaterial color="#15549A" roughness={0.45} />
        </mesh>
        <mesh position={[0, 2.38, 0]}>
          <boxGeometry args={[0.6, 0.42, 3.2]} />
          <meshStandardMaterial color="#E2E8F0" roughness={0.45} />
        </mesh>
      </group>

      {/* On-demand X-Ray Cutaway Interiors (mounted ONLY when clicked / fading back) */}
      {overlayIds.map((id) => {
        const wh = liveWarehouses.find((w) => w.id === id);
        if (!wh) return null;
        return (
          <XrayWarehouseOverlay
            key={wh.id}
            wh={wh}
            isXray={selectedWarehouseId === wh.id}
            warehousePbr={warehousePbr}
            roofPbr={roofPbr}
            onSelect={() => onSelectWarehouse(wh.id)}
            onFadeDone={handleFadeDone}
          />
        );
      })}
    </group>
  );
}
