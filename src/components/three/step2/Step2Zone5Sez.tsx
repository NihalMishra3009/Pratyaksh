import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore } from '../../../store/usePortStore';
import { WEATHER_PRESETS } from '../../../simulation/weatherConfig';
import { SEZ_EXPORT_BLOCK_SPECS } from '../../../simulation/containerLedger';
import { truckAgents } from '../../../simulation/truckController';
import {
  buildMergedGeometry,
  createGroundedTrunkGeo,
  createVolumetricCanopyGeo,
  type GeometryPart,
} from '../../../utils/geoHelpers';
import { NO_OP_RAYCAST } from '../sharedAssets';
import { attachWindSwayShader } from '../../../utils/windShader';
import {
  getContainerSlotOutlineTexture,
  getFoliageCanopyPbrTextures,
  getGroveGroundShadowTexture,
  getQuayConcreteTextures,
  getSezBayHeaderTexture,
  getSolarPanelTexture,
  getTreeBarkPbrTextures,
  getWarehouseFacadeTextures,
  getWarehouseRoofTextures,
  getZone5SezSignTexture,
} from '../../../utils/pbrTextures';

const _dummy = new THREE.Object3D();
const _col = new THREE.Color();

function buildCurvedPalmTrunkGeo(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.14, 1.1, 0.08),
    new THREE.Vector3(0.32, 2.25, 0.14),
    new THREE.Vector3(0.42, 3.15, 0.18),
  ];
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 6, 0.09, 6, false);
}

function buildPalmFrondsCrownGeo(): THREE.BufferGeometry {
  const parts: GeometryPart[] = [];
  const frondGeo = new THREE.BoxGeometry(0.24, 0.04, 1.25);
  for (let i = 0; i < 7; i++) {
    const ang = (i / 7) * Math.PI * 2;
    const g = frondGeo.clone();
    g.translate(0, 0, 0.62);
    g.rotateX(0.34);
    g.rotateY(ang);
    parts.push({ geo: g, pos: [0.42, 3.15, 0.18] });
  }
  frondGeo.dispose();
  const merged = buildMergedGeometry(parts);
  parts.forEach((p) => p.geo.dispose());
  return merged;
}

function buildForkliftParts(): { orangeGeo: THREE.BufferGeometry; darkGeo: THREE.BufferGeometry } {
  const body = new THREE.BoxGeometry(0.44, 0.34, 0.68);
  const cwt = new THREE.BoxGeometry(0.46, 0.38, 0.22);
  const orangeGeo = buildMergedGeometry([
    { geo: body, pos: [0, 0.25, -0.02] },
    { geo: cwt, pos: [0, 0.29, -0.34] },
  ]);
  body.dispose();
  cwt.dispose();

  const ropsPost = new THREE.BoxGeometry(0.035, 0.42, 0.035);
  const ropsRoof = new THREE.BoxGeometry(0.4, 0.035, 0.42);
  const mast = new THREE.BoxGeometry(0.045, 0.72, 0.05);
  const fork = new THREE.BoxGeometry(0.05, 0.03, 0.44);
  const wheel = new THREE.CylinderGeometry(0.11, 0.11, 0.09, 8);
  const darkGeo = buildMergedGeometry([
    { geo: ropsPost, pos: [-0.18, 0.62, 0.15] },
    { geo: ropsPost, pos: [0.18, 0.62, 0.15] },
    { geo: ropsPost, pos: [-0.18, 0.62, -0.21] },
    { geo: ropsPost, pos: [0.18, 0.62, -0.21] },
    { geo: ropsRoof, pos: [0, 0.83, -0.03] },
    { geo: mast, pos: [-0.12, 0.42, 0.36] },
    { geo: mast, pos: [0.12, 0.42, 0.36] },
    { geo: fork, pos: [-0.1, 0.08, 0.58] },
    { geo: fork, pos: [0.1, 0.08, 0.58] },
    { geo: wheel, pos: [-0.22, 0.11, 0.22], rot: [0, 0, Math.PI / 2] },
    { geo: wheel, pos: [0.22, 0.11, 0.22], rot: [0, 0, Math.PI / 2] },
    { geo: wheel, pos: [-0.2, 0.1, -0.24], rot: [0, 0, Math.PI / 2] },
    { geo: wheel, pos: [0.2, 0.1, -0.24], rot: [0, 0, Math.PI / 2] },
  ]);
  ropsPost.dispose();
  ropsRoof.dispose();
  mast.dispose();
  fork.dispose();
  wheel.dispose();
  return { orangeGeo, darkGeo };
}

function buildParkedCarGeo(): { bodyGeo: THREE.BufferGeometry; trimGeo: THREE.BufferGeometry } {
  const lower = new THREE.BoxGeometry(0.68, 0.26, 1.48);
  const cabin = new THREE.BoxGeometry(0.58, 0.24, 0.82);
  const bodyGeo = buildMergedGeometry([
    { geo: lower, pos: [0, 0.2, 0] },
    { geo: cabin, pos: [0, 0.42, -0.06] },
  ]);
  lower.dispose();
  cabin.dispose();

  const wheel = new THREE.CylinderGeometry(0.11, 0.11, 0.08, 8);
  const trimGeo = buildMergedGeometry([
    { geo: wheel, pos: [-0.34, 0.11, 0.46], rot: [0, 0, Math.PI / 2] },
    { geo: wheel, pos: [0.34, 0.11, 0.46], rot: [0, 0, Math.PI / 2] },
    { geo: wheel, pos: [-0.34, 0.11, -0.46], rot: [0, 0, Math.PI / 2] },
    { geo: wheel, pos: [0.34, 0.11, -0.46], rot: [0, 0, Math.PI / 2] },
  ]);
  wheel.dispose();
  return { bodyGeo, trimGeo };
}

export function Step2Zone5Sez() {
  const nightMode = usePortStore((s) => s.nightMode);
  const showLabels = usePortStore((s) => s.layers.labels);
  const showZoning = usePortStore((s) => s.layers.zoningMap);
  const setSelectedEntity = usePortStore((s) => s.setSelectedEntity);
  const flyToPose = usePortStore((s) => s.flyToPose);

  const foliagePbr = useMemo(() => getFoliageCanopyPbrTextures(), []);
  const barkPbr = useMemo(() => getTreeBarkPbrTextures(), []);
  const groveShadowTex = useMemo(() => getGroveGroundShadowTexture(), []);
  const concretePbr = useMemo(() => getQuayConcreteTextures(false), []);
  const yardPbr = useMemo(() => getQuayConcreteTextures(true), []);
  const sidingPbr = useMemo(() => getWarehouseFacadeTextures(), []);
  const roofPbr = useMemo(() => getWarehouseRoofTextures(), []);
  const solarTex = useMemo(() => getSolarPanelTexture(), []);
  const slotOutlineTex = useMemo(() => getContainerSlotOutlineTexture(), []);

  const cfs1SignTex = useMemo(
    () => getZone5SezSignTexture('JNPA SEZ · CFS-01', 'EXPORT CONSOLIDATION · BAY 1–5', '#ec4899'),
    []
  );
  const cfs2SignTex = useMemo(
    () => getZone5SezSignTexture('JNPA SEZ · CFS-02', 'BONDED SEZ EXPORTS · VALUE ADDED', '#38bdf8'),
    []
  );
  const customsSignTex = useMemo(
    () => getZone5SezSignTexture('JNPA SEZ · CUSTOMS & EDI OFFICE', 'DOCUMENTATION · WEIGHBRIDGE CONTROL', '#60a5fa'),
    []
  );
  const gate05SignTex = useMemo(
    () => getZone5SezSignTexture('JNPA SEZ — GATE 05', 'AUTHORIZED EXPORT / CFS TRAFFIC ONLY', '#22c55e'),
    []
  );
  const emergencySignTex = useMemo(
    () => getSezBayHeaderTexture('EMERGENCY EXIT · GATE 05N', 'FIRE & CRASH RESPONSE ACCESS ONLY', '#ef4444'),
    []
  );
  const evBaySignTex = useMemo(
    () => getSezBayHeaderTexture('JNPA GREEN SEZ · EV CHARGING', '4 SOLAR FAST-CHARGE BAYS · 150 KW', '#22c55e'),
    []
  );
  const blkHeaders = useMemo(
    () => [
      { z: -52.5, tex: getSezBayHeaderTexture('SEZ-E1 · EXPORT DRY', 'BAYS 01–06 · CFS STUFFED', '#22d3ee') },
      { z: -43.5, tex: getSezBayHeaderTexture('SEZ-E2 · EXPORT MIX', 'BAYS 01–06 · BONDED SEZ', '#38bdf8') },
      { z: -34.5, tex: getSezBayHeaderTexture('SEZ-E3 · REEFER PLUG', 'BAYS 01–06 · 440V SHORE RACK', '#10b981') },
      { z: -25.5, tex: getSezBayHeaderTexture('SEZ-E4 · BONDED EXP', 'BAYS 01–06 · PRE-GATE RELEASE', '#f59e0b') },
    ],
    []
  );

  const {
    shedWallsGeo,
    shedDadoGeo,
    shedRoofGeo,
    canopyDeckGeo,
    solarGeo,
    glassGeo,
    hardwareDarkGeo,
    yellowHardwareGeo,
    greenHardwareGeo,
    redHardwareGeo,
    gateStructureGeo,
    boundaryWallGeo,
    highMastLampGeo,
    canopyLampGeo,
    fencePosts,
    miyawakiTrees,
    palmTrees,
    shrubSpots,
    groundSlots,
    palletSpots,
    parkedCars,
    parkedBikes,
    rsRedGeo,
    rsYellowGeo,
    rsDarkGeo,
    rsBoomGeo,
    rsSpreaderGeo,
    forkliftGeos,
    carGeos,
    crownGeo,
    shrubGeo,
    treeTrunkGeo,
    groveShadowGeo,
    palmTrunkGeo,
    palmCrownGeo,
  } = useMemo(() => {
    const walls: GeometryPart[] = [];
    const dados: GeometryPart[] = [];
    const roofs: GeometryPart[] = [];
    const canopies: GeometryPart[] = [];
    const solars: GeometryPart[] = [];
    const glass: GeometryPart[] = [];
    const darks: GeometryPart[] = [];
    const yellows: GeometryPart[] = [];
    const greens: GeometryPart[] = [];
    const reds: GeometryPart[] = [];
    const gates: GeometryPart[] = [];
    const bWalls: GeometryPart[] = [];
    const highMastLamps: GeometryPart[] = [];
    const canopyLamps: GeometryPart[] = [];

    // 1. Solid Detailed CFS Sheds (CFS-01 & CFS-02) with solid non-perforated canopy + tie rods + raised solar frames + whirlybirds
    const addIndustrialShed = (cx: number, cz: number, w: number, h: number, d: number, bays: number) => {
      const mainBox = new THREE.BoxGeometry(w, h, d);
      const dadoBox = new THREE.BoxGeometry(w + 0.08, 0.72, d + 0.08);
      const roofSlopeA = new THREE.BoxGeometry(w * 0.54, 0.14, d + 0.7);
      const roofSlopeB = new THREE.BoxGeometry(w * 0.54, 0.14, d + 0.7);
      const ridgeCap = new THREE.BoxGeometry(0.45, 0.16, d + 0.72);
      const canopySolid = new THREE.BoxGeometry(2.2, 0.12, d - 0.3);
      const canopyTrim = new THREE.BoxGeometry(0.14, 0.22, d - 0.28);
      const tieRod = new THREE.CylinderGeometry(0.025, 0.025, 1.9, 6);
      const canopyLight = new THREE.BoxGeometry(0.18, 0.04, 0.9);
      const solarFrame = new THREE.BoxGeometry(2.3, 0.06, d * 0.74);
      const solarPanel = new THREE.BoxGeometry(2.22, 0.05, d * 0.7);
      const ventDrum = new THREE.CylinderGeometry(0.22, 0.26, 0.36, 10);
      const shutter = new THREE.BoxGeometry(0.08, 1.5, 1.15);
      const bumper = new THREE.BoxGeometry(0.16, 0.24, 0.18);
      const bollard = new THREE.CylinderGeometry(0.07, 0.07, 0.72, 6);

      walls.push({ geo: mainBox, pos: [cx, 0.56 + h * 0.5, cz] });
      dados.push(
        { geo: dadoBox, pos: [cx, 0.56 + 0.36, cz] },
        { geo: canopyTrim, pos: [cx + w * 0.5 + 2.15, 0.56 + h * 0.72, cz] }
      );
      roofs.push(
        { geo: roofSlopeA, pos: [cx - w * 0.26, 0.56 + h + 0.22, cz], rot: [0, 0, 0.12] },
        { geo: roofSlopeB, pos: [cx + w * 0.26, 0.56 + h + 0.22, cz], rot: [0, 0, -0.12] },
        { geo: ridgeCap, pos: [cx, 0.56 + h + 0.52, cz] }
      );
      // Solid single-sheet corrugated light-grey front loading canopy (zero polka-dot skylight artifacts)
      canopies.push({ geo: canopySolid, pos: [cx + w * 0.5 + 1.05, 0.56 + h * 0.72, cz] });

      // Standoff solar PV arrays raised cleanly +0.18m above corrugated roof slope
      darks.push(
        { geo: solarFrame, pos: [cx - w * 0.24, 0.56 + h + 0.38, cz], rot: [0, 0, 0.12] },
        { geo: solarFrame, pos: [cx + w * 0.24, 0.56 + h + 0.38, cz], rot: [0, 0, -0.12] }
      );
      solars.push(
        { geo: solarPanel, pos: [cx - w * 0.24, 0.56 + h + 0.43, cz], rot: [0, 0, 0.12] },
        { geo: solarPanel, pos: [cx + w * 0.24, 0.56 + h + 0.43, cz], rot: [0, 0, -0.12] }
      );

      // Tie rods + under-canopy Night LED fixtures + spun roof whirlybird turbines
      [-d * 0.32, 0, d * 0.32].forEach((tz) => {
        darks.push(
          { geo: tieRod, pos: [cx + w * 0.5 + 0.85, 0.56 + h * 0.85, cz + tz], rot: [0, 0, -0.95] },
          { geo: ventDrum, pos: [cx + 0.35, 0.56 + h + 0.58, cz + tz] }
        );
        canopyLamps.push({ geo: canopyLight, pos: [cx + w * 0.5 + 1.15, 0.56 + h * 0.69, cz + tz] });
      });

      for (let b = 0; b < bays; b++) {
        const bz = cz - d * 0.4 + (b / Math.max(1, bays - 1)) * d * 0.8;
        darks.push({ geo: shutter, pos: [cx + w * 0.5 + 0.04, 0.56 + 0.78, bz] });
        yellows.push(
          { geo: bumper, pos: [cx + w * 0.5 + 0.1, 0.56 + 0.2, bz - 0.62] },
          { geo: bumper, pos: [cx + w * 0.5 + 0.1, 0.56 + 0.2, bz + 0.62] },
          { geo: bollard, pos: [cx + w * 0.5 + 2.25, 0.92, bz] }
        );
      }

      mainBox.dispose();
      dadoBox.dispose();
      roofSlopeA.dispose();
      roofSlopeB.dispose();
      ridgeCap.dispose();
      canopySolid.dispose();
      canopyTrim.dispose();
      tieRod.dispose();
      canopyLight.dispose();
      solarFrame.dispose();
      solarPanel.dispose();
      ventDrum.dispose();
      shutter.dispose();
      bumper.dispose();
      bollard.dispose();
    };

    // Shifted slightly west (cx = 175.0) to give generous loading apron clearance before Central Spine (X=185.6)
    addIndustrialShed(175.0, -50.2, 11.4, 2.85, 8.8, 5);
    addIndustrialShed(175.0, -35.8, 11.4, 2.7, 8.4, 5);

    // 2. Utility & Fire-Hydrant Corridor between CFS-01 & CFS-02 (Z = -43.0)
    const hydrantBox = new THREE.BoxGeometry(0.42, 0.76, 0.36);
    const hydrantPipe = new THREE.CylinderGeometry(0.11, 0.13, 0.52, 8);
    const elecCab = new THREE.BoxGeometry(1.1, 1.35, 0.65);
    const utilBollard = new THREE.CylinderGeometry(0.065, 0.065, 0.72, 6);
    reds.push(
      { geo: hydrantBox, pos: [181.6, 0.94, -43.0] },
      { geo: hydrantPipe, pos: [182.2, 0.82, -43.0] }
    );
    darks.push({ geo: elecCab, pos: [173.4, 1.24, -43.0] });
    for (let bx = 172.0; bx <= 182.5; bx += 2.6) {
      yellows.push({ geo: utilBollard, pos: [bx, 0.92, -42.1] }, { geo: utilBollard, pos: [bx, 0.92, -43.9] });
    }
    hydrantBox.dispose();
    hydrantPipe.dispose();
    elecCab.dispose();
    utilBollard.dispose();

    // 3. Contemporary 2-Story JNPA SEZ Customs & EDI Office ([175.8, -24.0])
    const ofcW = 9.4;
    const ofcD = 4.6;
    const ofcX = 175.8;
    const ofcZ = -24.0;
    const ofcWall = new THREE.BoxGeometry(ofcW, 3.25, ofcD);
    const ofcPlinth = new THREE.BoxGeometry(ofcW + 0.16, 0.38, ofcD + 0.16);
    const ofcBand = new THREE.BoxGeometry(ofcW + 0.18, 0.24, ofcD + 0.18);
    const ofcParapet = new THREE.BoxGeometry(ofcW + 0.22, 0.28, ofcD + 0.22);
    const ofcGlass = new THREE.BoxGeometry(ofcW + 0.04, 0.68, ofcD + 0.04);
    const ofcMullion = new THREE.BoxGeometry(0.08, 0.72, ofcD + 0.1);
    const ofcLouver = new THREE.BoxGeometry(ofcW + 0.18, 0.07, ofcD + 0.22);
    const ofcPortico = new THREE.BoxGeometry(3.2, 0.16, 1.65);
    const ofcStep = new THREE.BoxGeometry(3.0, 0.12, 0.7);
    const ofcPorticoCol = new THREE.CylinderGeometry(0.07, 0.07, 1.45, 8);
    const ofcHvac = new THREE.BoxGeometry(1.3, 0.58, 0.95);
    const ofcTank = new THREE.CylinderGeometry(0.45, 0.45, 0.85, 10);
    const ofcSolar = new THREE.BoxGeometry(3.8, 0.06, 1.6);

    walls.push({ geo: ofcWall, pos: [ofcX, 0.56 + 1.62, ofcZ] });
    dados.push(
      { geo: ofcPlinth, pos: [ofcX, 0.56 + 0.19, ofcZ] },
      { geo: ofcBand, pos: [ofcX, 0.56 + 1.62, ofcZ] },
      { geo: ofcParapet, pos: [ofcX, 0.56 + 3.36, ofcZ] },
      { geo: ofcLouver, pos: [ofcX, 0.56 + 1.32, ofcZ] },
      { geo: ofcLouver, pos: [ofcX, 0.56 + 2.68, ofcZ] }
    );
    glass.push(
      { geo: ofcGlass, pos: [ofcX, 0.56 + 0.92, ofcZ] },
      { geo: ofcGlass, pos: [ofcX, 0.56 + 2.28, ofcZ] }
    );
    for (let mx = -3.8; mx <= 3.81; mx += 1.9) {
      darks.push(
        { geo: ofcMullion, pos: [ofcX + mx, 0.56 + 0.92, ofcZ] },
        { geo: ofcMullion, pos: [ofcX + mx, 0.56 + 2.28, ofcZ] }
      );
    }
    canopies.push({ geo: ofcPortico, pos: [ofcX, 0.56 + 1.48, ofcZ + ofcD * 0.5 + 0.82] });
    roofs.push({ geo: ofcStep, pos: [ofcX, 0.62, ofcZ + ofcD * 0.5 + 0.35] });
    darks.push(
      { geo: ofcPorticoCol, pos: [ofcX - 1.35, 1.28, ofcZ + ofcD * 0.5 + 1.48] },
      { geo: ofcPorticoCol, pos: [ofcX + 1.35, 1.28, ofcZ + ofcD * 0.5 + 1.48] },
      { geo: ofcHvac, pos: [ofcX - 2.6, 0.56 + 3.58, ofcZ - 0.6] },
      { geo: ofcHvac, pos: [ofcX - 1.0, 0.56 + 3.58, ofcZ - 0.6] }
    );
    roofs.push({ geo: ofcTank, pos: [ofcX + 3.4, 0.56 + 3.68, ofcZ + 1.1] });
    solars.push({ geo: ofcSolar, pos: [ofcX + 1.6, 0.56 + 3.52, ofcZ - 0.7], rot: [-0.2, 0, 0] });

    ofcWall.dispose();
    ofcPlinth.dispose();
    ofcBand.dispose();
    ofcParapet.dispose();
    ofcGlass.dispose();
    ofcMullion.dispose();
    ofcLouver.dispose();
    ofcPortico.dispose();
    ofcStep.dispose();
    ofcPorticoCol.dispose();
    ofcHvac.dispose();
    ofcTank.dispose();
    ofcSolar.dispose();

    // 4. JNPA GREEN SEZ · EV CHARGING BAY (X = 168.4, Z = -23.5)
    const evCanopyCol = new THREE.BoxGeometry(0.14, 2.35, 0.14);
    const evCanopyRoof = new THREE.BoxGeometry(2.6, 0.1, 4.4);
    const evSolar = new THREE.BoxGeometry(2.45, 0.05, 4.1);
    const evPedestal = new THREE.BoxGeometry(0.28, 1.05, 0.24);
    const evBollard = new THREE.CylinderGeometry(0.05, 0.05, 0.55, 6);
    darks.push(
      { geo: evCanopyCol, pos: [168.4, 1.72, -25.1] },
      { geo: evCanopyCol, pos: [168.4, 1.72, -21.9] }
    );
    canopies.push({ geo: evCanopyRoof, pos: [168.4, 2.9, -23.5], rot: [0, 0, 0.08] });
    solars.push({ geo: evSolar, pos: [168.4, 2.98, -23.5], rot: [0, 0, 0.08] });
    greens.push(
      { geo: evPedestal, pos: [167.4, 1.08, -24.7] },
      { geo: evPedestal, pos: [167.4, 1.08, -22.3] }
    );
    yellows.push(
      { geo: evBollard, pos: [167.7, 0.84, -25.3] },
      { geo: evBollard, pos: [167.7, 0.84, -21.7] }
    );
    evCanopyCol.dispose();
    evCanopyRoof.dispose();
    evSolar.dispose();
    evPedestal.dispose();
    evBollard.dispose();

    // 5. Reefer Power Rack along SEZ-E3 North Edge + 4 High-Mast LED Flood Poles in East Yard
    const reeferRackBeam = new THREE.BoxGeometry(8.6, 0.12, 0.18);
    const reeferRackCol = new THREE.BoxGeometry(0.1, 0.95, 0.12);
    const reeferPlugBox = new THREE.BoxGeometry(0.3, 0.28, 0.18);
    darks.push({ geo: reeferRackBeam, pos: [197.25, 1.42, -32.7] });
    for (let px = 193.2; px <= 201.3; px += 2.0) {
      darks.push({ geo: reeferRackCol, pos: [px, 1.02, -32.7] });
      greens.push({ geo: reeferPlugBox, pos: [px, 1.24, -32.72] });
    }
    reeferRackBeam.dispose();
    reeferRackCol.dispose();
    reeferPlugBox.dispose();

    const mastPole = new THREE.CylinderGeometry(0.08, 0.16, 8.2, 8);
    const mastRing = new THREE.CylinderGeometry(0.55, 0.55, 0.12, 10);
    const mastLed = new THREE.BoxGeometry(0.28, 0.14, 0.18);
    [
      [207.2, -55.0],
      [207.2, -43.5],
      [207.2, -32.0],
      [207.2, -20.5],
    ].forEach(([mx, mz]) => {
      darks.push({ geo: mastPole, pos: [mx, 4.66, mz] }, { geo: mastRing, pos: [mx, 8.75, mz] });
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2;
        highMastLamps.push({
          geo: mastLed,
          pos: [mx + Math.cos(a) * 0.52, 8.68, mz + Math.sin(a) * 0.52],
          rot: [0, a, 0],
        });
      }
    });
    mastPole.dispose();
    mastRing.dispose();
    mastLed.dispose();

    // 6. Perpendicular JNPA SEZ — GATE 05 Canopy ([158.0, -15.0]) & Emergency Exit Gate ([187.5, -64.4])
    const island = new THREE.BoxGeometry(2.5, 0.24, 0.62);
    const gateCol = new THREE.BoxGeometry(0.26, 3.3, 0.26);
    const gateCanopy = new THREE.BoxGeometry(2.8, 0.36, 7.6);
    const gateBooth = new THREE.BoxGeometry(1.9, 1.9, 1.2);
    const gateBoothGlass = new THREE.BoxGeometry(1.94, 0.62, 1.24);
    const wbPlate = new THREE.BoxGeometry(4.2, 0.05, 2.8);
    gates.push(
      { geo: island, pos: [158.0, 0.67, -18.5] },
      { geo: island, pos: [158.0, 0.67, -11.5] },
      { geo: gateCol, pos: [158.0, 2.25, -18.5] },
      { geo: gateCol, pos: [158.0, 2.25, -11.5] },
      { geo: gateCanopy, pos: [158.0, 4.02, -15.0] }
    );
    walls.push({ geo: gateBooth, pos: [158.0, 1.55, -18.5] });
    glass.push({ geo: gateBoothGlass, pos: [158.0, 1.92, -18.5] });
    darks.push({ geo: wbPlate, pos: [158.0, 0.562, -15.0] });

    // North Emergency Exit Portal ([187.5, -64.4])
    const emPost = new THREE.BoxGeometry(0.24, 2.8, 0.24);
    const emLint = new THREE.BoxGeometry(6.2, 0.38, 0.32);
    const emBar = new THREE.BoxGeometry(5.6, 0.14, 0.1);
    reds.push(
      { geo: emPost, pos: [184.5, 1.96, -64.4] },
      { geo: emPost, pos: [190.5, 1.96, -64.4] },
      { geo: emLint, pos: [187.5, 3.45, -64.4] }
    );
    yellows.push({ geo: emBar, pos: [187.5, 1.25, -64.4] });
    island.dispose();
    gateCol.dispose();
    gateCanopy.dispose();
    gateBooth.dispose();
    gateBoothGlass.dispose();
    wbPlate.dispose();
    emPost.dispose();
    emLint.dispose();
    emBar.dispose();

    // 7. Complete 4-Sided Perimeter Concrete Toe-Wall + Wire Fence Bands (with exact road gate openings)
    const toeWestA = new THREE.BoxGeometry(0.24, 0.32, 49.0);
    const toeNorthW = new THREE.BoxGeometry(29.0, 0.32, 0.24);
    const toeNorthE = new THREE.BoxGeometry(27.0, 0.32, 0.24);
    const toeEast = new THREE.BoxGeometry(0.24, 0.32, 57.0);
    const toeSouth = new THREE.BoxGeometry(56.0, 0.32, 0.24);
    bWalls.push(
      { geo: toeWestA, pos: [155.5, 0.72, -43.0] },
      { geo: toeNorthW, pos: [170.0, 0.72, -67.5] },
      { geo: toeNorthE, pos: [204.0, 0.72, -67.5] },
      { geo: toeEast, pos: [217.5, 0.72, -39.0] },
      { geo: toeSouth, pos: [189.5, 0.72, -10.5] }
    );
    toeWestA.dispose();
    toeNorthW.dispose();
    toeNorthE.dispose();
    toeEast.dispose();
    toeSouth.dispose();

    const fPosts: [number, number][] = [];
    for (let z = -66; z <= -20; z += 3.8) fPosts.push([155.5, z]);
    for (let z = -66; z <= -12; z += 3.8) fPosts.push([217.5, z]);
    for (let x = 158; x <= 183; x += 3.8) fPosts.push([x, -67.5]);
    for (let x = 192; x <= 216; x += 3.8) fPosts.push([x, -67.5]);
    for (let x = 162; x <= 216; x += 4.2) fPosts.push([x, -10.5]);

    // Dense Multi-Tier Miyawaki Belt + Coconut Palms + Shrubs (varied 0.68x-1.46x scale + tilt)
    const mTrees: Array<{ x: number; z: number; s: number; rot: number; tiltX: number; tiltZ: number; c: number }> = [];
    let mtIdx = 0;
    const addSezTree = (x: number, z: number, cSeed: number) => {
      mtIdx++;
      const sHash = Math.abs(Math.sin(mtIdx * 12.9898 + z * 78.233)) % 1;
      const tHashA = (Math.abs(Math.sin(mtIdx * 45.164)) % 1) - 0.5;
      const tHashB = (Math.abs(Math.sin(mtIdx * 93.989)) % 1) - 0.5;
      mTrees.push({
        x,
        z,
        s: 0.68 + sHash * 0.72,
        rot: z * 1.1 + x * 0.4,
        tiltX: tHashA * 0.12,
        tiltZ: tHashB * 0.12,
        c: cSeed,
      });
    };
    for (let z = -65.5; z <= -20.5; z += 2.35) {
      addSezTree(156.6, z, 0);
      addSezTree(158.1, z + 0.9, 1);
    }
    for (let x = 160.0; x <= 214.0; x += 3.4) {
      if (Math.abs(x - 187.5) > 4.2) addSezTree(x, -66.0, 2);
    }
    for (let z = -63.0; z <= -13.5; z += 4.0) {
      addSezTree(215.9, z, 1);
    }

    const palms: Array<{ x: number; z: number; rot: number; s: number }> = [
      { x: 162.8, z: -19.2, rot: 0.4, s: 0.92 },
      { x: 163.2, z: -26.5, rot: 2.1, s: 0.95 },
      { x: 163.0, z: -64.5, rot: 1.2, s: 0.9 },
      { x: 214.8, z: -19.0, rot: 3.8, s: 0.94 },
      { x: 214.8, z: -38.5, rot: 0.9, s: 0.96 },
      { x: 214.8, z: -58.5, rot: 2.7, s: 0.9 },
      { x: 164.5, z: -11.8, rot: 1.6, s: 0.88 },
      { x: 205.5, z: -11.8, rot: 4.1, s: 0.9 },
    ];

    const shrubs: Array<{ x: number; z: number; s: number; flower: boolean }> = [];
    for (let z = -64; z <= -21; z += 2.6) {
      shrubs.push({ x: 157.3, z, s: 0.8, flower: Math.abs(Math.round(z)) % 3 === 0 });
    }
    for (let x = 169.5; x <= 182.2; x += 1.8) {
      shrubs.push({ x, z: -20.9, s: 0.55, flower: Math.round(x) % 2 === 0 });
    }
    shrubs.push(
      { x: 170.2, z: -24.2, s: 0.55, flower: true },
      { x: 181.2, z: -24.2, s: 0.55, flower: true }
    );

    // 96 Crisp Ground Slot Outlines matching exact 1.28(X) x 0.52(Z) SEZ-E1..E4 container positions
    const gSlots: { x: number; y: number; z: number }[] = [];
    SEZ_EXPORT_BLOCK_SPECS.forEach((spec) => {
      for (let bay = 0; bay < spec.bayCount; bay++) {
        for (let r = 0; r < spec.rowOffsetsZ.length; r++) {
          gSlots.push({
            x: spec.xStart + bay * spec.xPitch,
            y: 0.562,
            z: spec.zCenter + spec.rowOffsetsZ[r],
          });
        }
      }
    });

    // Staged wooden cargo pallets along CFS-01/CFS-02 aprons
    const pSpots: [number, number][] = [
      [182.4, -53.8],
      [182.4, -46.8],
      [182.4, -39.2],
      [182.4, -32.2],
      [180.0, -43.0],
      [176.2, -43.0],
    ];

    // Parked employee cars (Customs Forecourt & EV Charging Bay) + commuter bikes
    const pCars: Array<{ x: number; z: number; rotY: number; color: string }> = [
      { x: 170.2, z: -19.2, rotY: 0, color: '#e2e8f0' },
      { x: 171.6, z: -19.2, rotY: 0, color: '#334155' },
      { x: 179.4, z: -19.2, rotY: 0, color: '#dc2626' },
      { x: 180.8, z: -19.2, rotY: 0, color: '#2563eb' },
      { x: 168.4, z: -24.4, rotY: Math.PI / 2, color: '#10b981' },
      { x: 168.4, z: -22.6, rotY: Math.PI / 2, color: '#38bdf8' },
    ];
    const pBikes: [number, number][] = [
      [182.2, -19.6],
      [182.7, -19.6],
      [183.2, -19.6],
      [183.7, -19.6],
      [184.2, -19.6],
    ];

    // Upgraded Articulated Reach Stacker RS-SEZ-01 matching Step2YardAndRtgs quality
    const rsBody = new THREE.BoxGeometry(0.62, 0.42, 1.18);
    const rsCwt = new THREE.BoxGeometry(0.64, 0.48, 0.38);
    const rsRedGeo = buildMergedGeometry([
      { geo: rsBody, pos: [0, 0.34, -0.05] },
      { geo: rsCwt, pos: [0, 0.4, -0.58] },
    ]);
    rsBody.dispose();
    rsCwt.dispose();

    const rsStripe = new THREE.BoxGeometry(0.66, 0.12, 1.24);
    const rsFender = new THREE.BoxGeometry(0.76, 0.12, 0.42);
    const rsBoomBase = new THREE.BoxGeometry(0.24, 0.28, 0.62);
    const rsYellowGeo = buildMergedGeometry([
      { geo: rsStripe, pos: [0, 0.24, -0.08] },
      { geo: rsFender, pos: [0, 0.34, 0.42] },
      { geo: rsBoomBase, pos: [0, 0.68, -0.35], rot: [0.42, 0, 0] },
    ]);
    rsStripe.dispose();
    rsFender.dispose();
    rsBoomBase.dispose();

    const rsFTire = new THREE.CylinderGeometry(0.24, 0.24, 0.16, 12);
    const rsRTire = new THREE.CylinderGeometry(0.18, 0.18, 0.13, 10);
    const rsCab = new THREE.BoxGeometry(0.42, 0.38, 0.44);
    const rsDarkGeo = buildMergedGeometry([
      { geo: rsFTire, pos: [-0.34, 0.24, 0.42], rot: [0, 0, Math.PI / 2] },
      { geo: rsFTire, pos: [0.34, 0.24, 0.42], rot: [0, 0, Math.PI / 2] },
      { geo: rsRTire, pos: [-0.3, 0.18, -0.52], rot: [0, 0, Math.PI / 2] },
      { geo: rsRTire, pos: [0.3, 0.18, -0.52], rot: [0, 0, Math.PI / 2] },
      { geo: rsCab, pos: [0, 0.72, 0.14] },
    ]);
    rsFTire.dispose();
    rsRTire.dispose();
    rsCab.dispose();

    const rsArm = new THREE.BoxGeometry(0.2, 0.18, 1.48);
    const rsBoomGeo = buildMergedGeometry([{ geo: rsArm, pos: [0, 0.32, 0.68], rot: [-0.42, 0, 0] }]);
    rsArm.dispose();

    const rsSprd = new THREE.BoxGeometry(0.5, 0.1, 1.38);
    const rsTwist = new THREE.BoxGeometry(0.58, 0.08, 0.22);
    const rsSpreaderGeo = buildMergedGeometry([
      { geo: rsSprd, pos: [0, 0, 0] },
      { geo: rsTwist, pos: [0, -0.05, -0.54] },
      { geo: rsTwist, pos: [0, -0.05, 0.54] },
    ]);
    rsSprd.dispose();
    rsTwist.dispose();

    const mWalls = buildMergedGeometry(walls);
    const mDado = buildMergedGeometry(dados);
    const mRoofs = buildMergedGeometry(roofs);
    const mCanopies = buildMergedGeometry(canopies);
    const mSolars = buildMergedGeometry(solars);
    const mGlass = buildMergedGeometry(glass);
    const mDarks = buildMergedGeometry(darks);
    const mYellows = buildMergedGeometry(yellows);
    const mGreens = buildMergedGeometry(greens);
    const mReds = buildMergedGeometry(reds);
    const mGates = buildMergedGeometry(gates);
    const mBWalls = buildMergedGeometry(bWalls);
    const mHighMastLamps = buildMergedGeometry(highMastLamps);
    const mCanopyLamps = buildMergedGeometry(canopyLamps);
    [walls, dados, roofs, canopies, solars, glass, darks, yellows, greens, reds, gates, bWalls, highMastLamps, canopyLamps].forEach(
      (arr) => arr.forEach((p) => p.geo.dispose())
    );

    return {
      shedWallsGeo: mWalls,
      shedDadoGeo: mDado,
      shedRoofGeo: mRoofs,
      canopyDeckGeo: mCanopies,
      solarGeo: mSolars,
      glassGeo: mGlass,
      hardwareDarkGeo: mDarks,
      yellowHardwareGeo: mYellows,
      greenHardwareGeo: mGreens,
      redHardwareGeo: mReds,
      gateStructureGeo: mGates,
      boundaryWallGeo: mBWalls,
      highMastLampGeo: mHighMastLamps,
      canopyLampGeo: mCanopyLamps,
      fencePosts: fPosts,
      miyawakiTrees: mTrees,
      palmTrees: palms,
      shrubSpots: shrubs,
      groundSlots: gSlots,
      palletSpots: pSpots,
      parkedCars: pCars,
      parkedBikes: pBikes,
      rsRedGeo,
      rsYellowGeo,
      rsDarkGeo,
      rsBoomGeo,
      rsSpreaderGeo,
      forkliftGeos: buildForkliftParts(),
      carGeos: buildParkedCarGeo(),
      crownGeo: createVolumetricCanopyGeo('banyan'),
      shrubGeo: createVolumetricCanopyGeo('shrub'),
      treeTrunkGeo: createGroundedTrunkGeo(0.08, 0.14, 1.65),
      groveShadowGeo: (() => {
        const g = new THREE.PlaneGeometry(2.4, 2.4);
        g.rotateX(-Math.PI / 2);
        return g;
      })(),
      palmTrunkGeo: buildCurvedPalmTrunkGeo(),
      palmCrownGeo: buildPalmFrondsCrownGeo(),
    };
  }, []);

  const fenceRef = useRef<THREE.InstancedMesh>(null);
  const treeCanopyRef = useRef<THREE.InstancedMesh>(null);
  const treeTrunkRef = useRef<THREE.InstancedMesh>(null);
  const groveShadowRef = useRef<THREE.InstancedMesh>(null);
  const palmTrunkRef = useRef<THREE.InstancedMesh>(null);
  const palmCrownRef = useRef<THREE.InstancedMesh>(null);
  const shrubRef = useRef<THREE.InstancedMesh>(null);
  const slotRef = useRef<THREE.InstancedMesh>(null);
  const palletRef = useRef<THREE.InstancedMesh>(null);
  const carBodyRef = useRef<THREE.InstancedMesh>(null);
  const carTrimRef = useRef<THREE.InstancedMesh>(null);
  const bikeRef = useRef<THREE.InstancedMesh>(null);
  const forkliftBodyRef = useRef<THREE.InstancedMesh>(null);
  const forkliftDarkRef = useRef<THREE.InstancedMesh>(null);
  const rsGroupRef = useRef<THREE.Group>(null);
  const rsBoomGroupRef = useRef<THREE.Group>(null);
  const rsSpreaderRef = useRef<THREE.Mesh>(null);
  const boomArmNRef = useRef<THREE.Group>(null);
  const boomArmSRef = useRef<THREE.Group>(null);
  const glassMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const yardLampMatRef = useRef<THREE.MeshStandardMaterial>(null);

  useLayoutEffect(() => {
    if (fenceRef.current) {
      fencePosts.forEach(([fx, fz], i) => {
        _dummy.position.set(fx, 1.32, fz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        fenceRef.current!.setMatrixAt(i, _dummy.matrix);
      });
      fenceRef.current.instanceMatrix.needsUpdate = true;
      fenceRef.current.matrixAutoUpdate = false;
    }

    const palette = ['#2e5d34', '#3d6f3a', '#4e7d41', '#607b42', '#366236'];
    if (treeCanopyRef.current && treeTrunkRef.current) {
      miyawakiTrees.forEach((t, i) => {
        _dummy.position.set(t.x, 0.50, t.z);
        _dummy.rotation.set(t.tiltX, t.rot, t.tiltZ);
        _dummy.scale.set(t.s * 0.92, t.s, t.s * 0.92);
        _dummy.updateMatrix();
        treeCanopyRef.current!.setMatrixAt(i, _dummy.matrix);
        treeTrunkRef.current!.setMatrixAt(i, _dummy.matrix);
        _col.set(palette[(i + t.c) % palette.length]);
        treeCanopyRef.current!.setColorAt(i, _col);
      });
      treeCanopyRef.current.instanceMatrix.needsUpdate = true;
      if (treeCanopyRef.current.instanceColor) treeCanopyRef.current.instanceColor.needsUpdate = true;
      treeCanopyRef.current.matrixAutoUpdate = false;
      treeTrunkRef.current.instanceMatrix.needsUpdate = true;
      treeTrunkRef.current.matrixAutoUpdate = false;
    }

    if (groveShadowRef.current) {
      miyawakiTrees.forEach((t, i) => {
        _dummy.position.set(t.x, 0.562, t.z);
        _dummy.rotation.set(0, t.rot, 0);
        _dummy.scale.set(t.s, 1, t.s);
        _dummy.updateMatrix();
        groveShadowRef.current!.setMatrixAt(i, _dummy.matrix);
      });
      groveShadowRef.current.instanceMatrix.needsUpdate = true;
      groveShadowRef.current.matrixAutoUpdate = false;
    }

    if (palmTrunkRef.current && palmCrownRef.current) {
      palmTrees.forEach((p, i) => {
        _dummy.position.set(p.x, 0.56, p.z);
        _dummy.rotation.set(0, p.rot, 0);
        _dummy.scale.setScalar(p.s);
        _dummy.updateMatrix();
        palmTrunkRef.current!.setMatrixAt(i, _dummy.matrix);
        palmCrownRef.current!.setMatrixAt(i, _dummy.matrix);
      });
      palmTrunkRef.current.instanceMatrix.needsUpdate = true;
      palmTrunkRef.current.matrixAutoUpdate = false;
      palmCrownRef.current.instanceMatrix.needsUpdate = true;
      palmCrownRef.current.matrixAutoUpdate = false;
    }

    if (shrubRef.current) {
      shrubSpots.forEach((s, i) => {
        _dummy.position.set(s.x, 0.50, s.z);
        _dummy.rotation.set(0, i * 1.1, 0);
        _dummy.scale.set(s.s * 0.85, s.s * 0.72, s.s * 0.85);
        _dummy.updateMatrix();
        shrubRef.current!.setMatrixAt(i, _dummy.matrix);
        _col.set(s.flower ? '#d9488f' : '#3d743a');
        shrubRef.current!.setColorAt(i, _col);
      });
      shrubRef.current.instanceMatrix.needsUpdate = true;
      if (shrubRef.current.instanceColor) shrubRef.current.instanceColor.needsUpdate = true;
      shrubRef.current.matrixAutoUpdate = false;
    }

    if (slotRef.current) {
      groundSlots.forEach((s, i) => {
        _dummy.position.set(s.x, s.y, s.z);
        _dummy.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        slotRef.current!.setMatrixAt(i, _dummy.matrix);
      });
      slotRef.current.instanceMatrix.needsUpdate = true;
      slotRef.current.matrixAutoUpdate = false;
    }

    if (palletRef.current) {
      palletSpots.forEach(([px, pz], i) => {
        _dummy.position.set(px, 0.76, pz);
        _dummy.rotation.set(0, (i % 2) * 0.12, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        palletRef.current!.setMatrixAt(i, _dummy.matrix);
      });
      palletRef.current.instanceMatrix.needsUpdate = true;
      palletRef.current.matrixAutoUpdate = false;
    }

    if (carBodyRef.current && carTrimRef.current) {
      parkedCars.forEach((c, i) => {
        _dummy.position.set(c.x, 0.56, c.z);
        _dummy.rotation.set(0, c.rotY, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        carBodyRef.current!.setMatrixAt(i, _dummy.matrix);
        carTrimRef.current!.setMatrixAt(i, _dummy.matrix);
        _col.set(c.color);
        carBodyRef.current!.setColorAt(i, _col);
      });
      carBodyRef.current.instanceMatrix.needsUpdate = true;
      if (carBodyRef.current.instanceColor) carBodyRef.current.instanceColor.needsUpdate = true;
      carBodyRef.current.matrixAutoUpdate = false;
      carTrimRef.current.instanceMatrix.needsUpdate = true;
      carTrimRef.current.matrixAutoUpdate = false;
    }

    if (bikeRef.current) {
      parkedBikes.forEach(([bx, bz], i) => {
        _dummy.position.set(bx, 0.72, bz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        bikeRef.current!.setMatrixAt(i, _dummy.matrix);
      });
      bikeRef.current.instanceMatrix.needsUpdate = true;
      bikeRef.current.matrixAutoUpdate = false;
    }
  }, [fencePosts, miyawakiTrees, palmTrees, shrubSpots, groundSlots, palletSpots, parkedCars, parkedBikes]);

  const rsStateRef = useRef({ z: -55.0, dir: 1, dwell: 1.5 });
  const simTimeRef = useRef(0);
  const boomAngleRef = useRef(0);

  const windUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uWind: { value: 0.25 },
      uDir: { value: new THREE.Vector2(0.85, 0.52) },
    }),
    []
  );

  const { treeCanopyMat, palmCrownMat, shrubMat } = useMemo(() => {
    const canopyMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: foliagePbr.map,
      bumpMap: foliagePbr.bumpMap,
      bumpScale: 0.045,
      roughnessMap: foliagePbr.roughnessMap,
      vertexColors: true,
      roughness: 0.9,
      metalness: 0,
      side: THREE.FrontSide,
    });
    attachWindSwayShader(canopyMat, windUniforms, 0.085, 1.05, 1.65, 'z5_tree');

    const pCrownMat = new THREE.MeshStandardMaterial({ color: '#3c8d40', roughness: 0.78 });
    attachWindSwayShader(pCrownMat, windUniforms, 0.12, 2.7, 1.25, 'z5_palm');

    const sMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: foliagePbr.map,
      bumpMap: foliagePbr.bumpMap,
      bumpScale: 0.035,
      roughnessMap: foliagePbr.roughnessMap,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0,
      side: THREE.FrontSide,
    });
    attachWindSwayShader(sMat, windUniforms, 0.045, 0.1, 0.9, 'z5_shrub');

    return { treeCanopyMat: canopyMat, palmCrownMat: pCrownMat, shrubMat: sMat };
  }, [foliagePbr, windUniforms]);

  useEffect(() => {
    return () => {
      shedWallsGeo.dispose();
      shedDadoGeo.dispose();
      shedRoofGeo.dispose();
      canopyDeckGeo.dispose();
      solarGeo.dispose();
      glassGeo.dispose();
      hardwareDarkGeo.dispose();
      yellowHardwareGeo.dispose();
      greenHardwareGeo.dispose();
      redHardwareGeo.dispose();
      gateStructureGeo.dispose();
      boundaryWallGeo.dispose();
      highMastLampGeo.dispose();
      canopyLampGeo.dispose();
      rsRedGeo.dispose();
      rsYellowGeo.dispose();
      rsDarkGeo.dispose();
      rsBoomGeo.dispose();
      rsSpreaderGeo.dispose();
      forkliftGeos.orangeGeo.dispose();
      forkliftGeos.darkGeo.dispose();
      carGeos.bodyGeo.dispose();
      carGeos.trimGeo.dispose();
      crownGeo.dispose();
      shrubGeo.dispose();
      treeTrunkGeo.dispose();
      groveShadowGeo.dispose();
      palmTrunkGeo.dispose();
      palmCrownGeo.dispose();
      treeCanopyMat.dispose();
      palmCrownMat.dispose();
      shrubMat.dispose();
    };
  }, [
    shedWallsGeo,
    shedDadoGeo,
    shedRoofGeo,
    canopyDeckGeo,
    solarGeo,
    glassGeo,
    hardwareDarkGeo,
    yellowHardwareGeo,
    greenHardwareGeo,
    redHardwareGeo,
    gateStructureGeo,
    boundaryWallGeo,
    highMastLampGeo,
    canopyLampGeo,
    rsRedGeo,
    rsYellowGeo,
    rsDarkGeo,
    rsBoomGeo,
    rsSpreaderGeo,
    forkliftGeos,
    carGeos,
    crownGeo,
    shrubGeo,
    treeTrunkGeo,
    groveShadowGeo,
    palmTrunkGeo,
    palmCrownGeo,
    treeCanopyMat,
    palmCrownMat,
    shrubMat,
  ]);

  useFrame((_, rawDelta) => {
    const { simPaused, simSpeed, nightMode: isNight, weatherMode: wxMode, weatherAffectsOps: wxOps } =
      usePortStore.getState();
    const dt = simPaused ? 0 : Math.min(rawDelta, 0.05) * simSpeed;
    simTimeRef.current += dt;
    const wx = WEATHER_PRESETS[wxMode];

    // 1. Animate 3 detailed CFS Export Forklifts shuttling cleanly in loading apron (X=183.0)
    if (forkliftBodyRef.current && forkliftDarkRef.current) {
      const bases: [number, number][] = [
        [183.2, -52.2],
        [183.2, -47.8],
        [183.2, -35.8],
      ];
      for (let i = 0; i < 3; i++) {
        const cyc = Math.sin(simTimeRef.current * 1.25 + i * 2.1);
        _dummy.position.set(bases[i][0] + cyc * 1.15, 0.56, bases[i][1]);
        _dummy.rotation.set(0, cyc >= 0 ? Math.PI * 0.5 : -Math.PI * 0.5, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        forkliftBodyRef.current.setMatrixAt(i, _dummy.matrix);
        forkliftDarkRef.current.setMatrixAt(i, _dummy.matrix);
      }
      forkliftBodyRef.current.instanceMatrix.needsUpdate = true;
      forkliftDarkRef.current.instanceMatrix.needsUpdate = true;
    }

    // 2. Animate Dedicated Zone 5 Reach Stacker (RS-SEZ-01) strictly along East Yard Apron (X=191.2, outside spine!)
    if (rsGroupRef.current && dt > 0) {
      const rs = rsStateRef.current;
      if (rs.dwell > 0) {
        rs.dwell -= dt;
      } else {
        rs.z += rs.dir * 3.0 * dt;
        if (rs.z >= -24.5) {
          rs.z = -24.5;
          rs.dir = -1;
          rs.dwell = 2.4;
        } else if (rs.z <= -55.0) {
          rs.z = -55.0;
          rs.dir = 1;
          rs.dwell = 2.4;
        }
      }
      rsGroupRef.current.position.set(191.2, 0.555, rs.z);
      rsGroupRef.current.rotation.y = rs.dwell > 0 ? Math.PI * 0.5 : rs.dir > 0 ? 0 : Math.PI;
      if (rsBoomGroupRef.current && rsSpreaderRef.current) {
        const boomPitch = rs.dwell > 0 ? -0.18 - Math.sin(rs.dwell * 1.6) * 0.14 : -0.12;
        rsBoomGroupRef.current.rotation.x = boomPitch;
        rsSpreaderRef.current.rotation.x = -boomPitch;
      }
    }

    // 3. Auto-lift JNPA SEZ Gate 05 Boom Barriers whenever any ITV truck nears (158, -15)
    let truckNearGate = false;
    for (let k = 0; k < truckAgents.length; k++) {
      const tk = truckAgents[k];
      if (Math.hypot(tk.x - 158.0, tk.z + 15.0) < 9.5) {
        truckNearGate = true;
        break;
      }
    }
    const targetAng = truckNearGate ? 1.15 : 0;
    boomAngleRef.current += (targetAng - boomAngleRef.current) * Math.min(1, rawDelta * 5.0);
    if (boomArmNRef.current) boomArmNRef.current.rotation.z = boomAngleRef.current;
    if (boomArmSRef.current) boomArmSRef.current.rotation.z = -boomAngleRef.current;

    // 4. Night / Low-Visibility Window & High-Mast Illumination
    const lit = isNight || (wxOps && wx.lowVisibilityLights);
    if (glassMatRef.current) {
      glassMatRef.current.emissiveIntensity = lit ? 0.85 : 0.0;
    }
    if (yardLampMatRef.current) {
      yardLampMatRef.current.emissiveIntensity = lit ? 1.35 : 0.0;
    }

    // 5. Horizontal-Only Wind Sway Uniforms (X/Z canopy sway, zero Y lifting)
    windUniforms.uTime.value = simTimeRef.current;
    windUniforms.uWind.value = Math.min(1.15, Math.max(0.08, wx.windKnots / 26));
  });

  const handleSelectZone5 = (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    setSelectedEntity({ kind: 'zone', id: 'ZONE 5' });
  };

  return (
    <group name="Step2-Zone5-SEZ-Rebuilt">
      {/* Weathered East Export Stack Wing Concrete Pad (X=190.2..209.0, Z=-59.0..-18.0) */}
      <mesh
        position={[199.6, 0.542, -38.5]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        onClick={handleSelectZone5}
      >
        <planeGeometry args={[18.8, 41.0]} />
        <meshStandardMaterial
          map={yardPbr.map}
          bumpMap={yardPbr.bumpMap}
          bumpScale={0.025}
          color="#949894"
          roughness={0.86}
        />
      </mesh>

      {/* CFS Loading, Customs & EV Forecourt Concrete Pad (X=166.6..185.3, Z=-59.0..-17.6) */}
      <mesh
        position={[175.95, 0.544, -38.3]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        onClick={handleSelectZone5}
      >
        <planeGeometry args={[18.7, 41.4]} />
        <meshStandardMaterial
          map={concretePbr.map}
          bumpMap={concretePbr.bumpMap}
          bumpScale={0.02}
          color="#b2afa8"
          roughness={0.84}
        />
      </mesh>

      {/* 96 Crisp Aligned Container Ground Slot Outlines (1.34 X x 0.56 Z) */}
      <instancedMesh ref={slotRef} args={[undefined, undefined, groundSlots.length]} raycast={NO_OP_RAYCAST}>
        <planeGeometry args={[0.56, 1.34]} />
        <meshBasicMaterial map={slotOutlineTex} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-4} />
      </instancedMesh>

      {/* Flat Upright Ground Header Strips for SEZ-E1..E4 & EV Charging */}
      {blkHeaders.map((b, i) => (
        <mesh
          key={i}
          position={[197.25, 0.565, b.z - 1.92]}
          rotation={[-Math.PI / 2, 0, 0]}
          onClick={handleSelectZone5}
        >
          <planeGeometry args={[6.4, 0.78]} />
          <meshBasicMaterial map={b.tex} polygonOffset polygonOffsetFactor={-4} />
        </mesh>
      ))}
      <mesh
        position={[168.4, 0.565, -26.5]}
        rotation={[-Math.PI / 2, 0, 0]}
        onClick={handleSelectZone5}
      >
        <planeGeometry args={[4.4, 0.72]} />
        <meshBasicMaterial map={evBaySignTex} polygonOffset polygonOffsetFactor={-4} />
      </mesh>

      {/* Batched Architecture, Roofs, Solid Canopies, Solar PV & Hardware */}
      <mesh geometry={shedWallsGeo} castShadow receiveShadow onClick={handleSelectZone5}>
        <meshStandardMaterial map={sidingPbr.map} bumpMap={sidingPbr.bumpMap} roughness={0.62} />
      </mesh>
      <mesh geometry={shedDadoGeo} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#154682" roughness={0.55} />
      </mesh>
      <mesh geometry={shedRoofGeo} castShadow receiveShadow raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial map={roofPbr.map} bumpMap={roofPbr.bumpMap} metalness={0.38} roughness={0.44} />
      </mesh>
      <mesh geometry={canopyDeckGeo} castShadow receiveShadow raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial map={roofPbr.map} color="#cbd5e1" metalness={0.42} roughness={0.48} />
      </mesh>
      <mesh geometry={solarGeo} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial map={solarTex} metalness={0.68} roughness={0.22} />
      </mesh>
      <mesh geometry={glassGeo} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial
          ref={glassMatRef}
          color="#1e3a5f"
          emissive="#fde68a"
          emissiveIntensity={nightMode ? 0.85 : 0}
          roughness={0.18}
          metalness={0.65}
        />
      </mesh>
      <mesh geometry={hardwareDarkGeo} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#1e293b" roughness={0.58} metalness={0.42} />
      </mesh>
      <mesh geometry={yellowHardwareGeo} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#facc15" roughness={0.45} />
      </mesh>
      <mesh geometry={greenHardwareGeo} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#16a34a" roughness={0.42} />
      </mesh>
      <mesh geometry={redHardwareGeo} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#dc2626" roughness={0.44} />
      </mesh>
      <mesh geometry={gateStructureGeo} castShadow onClick={handleSelectZone5}>
        <meshStandardMaterial color="#1e3a8a" metalness={0.48} roughness={0.38} />
      </mesh>
      <mesh geometry={boundaryWallGeo} receiveShadow raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#94a3b8" roughness={0.85} />
      </mesh>
      <mesh geometry={highMastLampGeo} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial
          ref={yardLampMatRef}
          color="#cbd5e1"
          emissive="#fef08a"
          emissiveIntensity={nightMode ? 1.35 : 0}
          roughness={0.3}
        />
      </mesh>
      <mesh geometry={canopyLampGeo} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial
          color="#e2e8f0"
          emissive="#fde68a"
          emissiveIntensity={nightMode ? 1.1 : 0}
          roughness={0.3}
        />
      </mesh>

      {/* Readable Architectural Fascia & Gate Signage */}
      <mesh position={[182.9, 2.75, -50.2]} rotation={[0, Math.PI / 2, 0]} onClick={handleSelectZone5}>
        <planeGeometry args={[7.2, 1.3]} />
        <meshStandardMaterial map={cfs1SignTex} roughness={0.35} />
      </mesh>
      <mesh position={[182.9, 2.65, -35.8]} rotation={[0, Math.PI / 2, 0]} onClick={handleSelectZone5}>
        <planeGeometry args={[7.0, 1.26]} />
        <meshStandardMaterial map={cfs2SignTex} roughness={0.35} />
      </mesh>
      <mesh position={[175.8, 3.05, -21.65]} onClick={handleSelectZone5}>
        <planeGeometry args={[8.2, 1.15]} />
        <meshStandardMaterial map={customsSignTex} roughness={0.35} />
      </mesh>
      <mesh position={[187.5, 3.45, -64.6]} rotation={[0, Math.PI, 0]} onClick={handleSelectZone5}>
        <planeGeometry args={[5.4, 0.85]} />
        <meshStandardMaterial map={emergencySignTex} roughness={0.35} />
      </mesh>
      <mesh
        position={[156.55, 3.85, -15.0]}
        rotation={[0, -Math.PI / 2, 0]}
        onClick={(e) => {
          e.stopPropagation();
          setSelectedEntity({ kind: 'zone', id: 'ZONE 5' });
          flyToPose({ position: [152, 16, -2], target: [186, 1.5, -38] });
        }}
      >
        <planeGeometry args={[6.8, 1.35]} />
        <meshStandardMaterial
          map={gate05SignTex}
          emissive="#ffffff"
          emissiveMap={gate05SignTex}
          emissiveIntensity={nightMode ? 0.55 : 0.06}
          roughness={0.35}
        />
      </mesh>
      {(showLabels || showZoning) && (
        <mesh position={[158.0, 5.15, -15.0]} rotation={[0, -Math.PI / 2, 0]} onClick={handleSelectZone5}>
          <planeGeometry args={[4.4, 0.9]} />
          <meshBasicMaterial map={gate05SignTex} transparent opacity={0.92} />
        </mesh>
      )}

      {/* Dual Motorized Gate 05 Boom Barriers */}
      <group ref={boomArmNRef} position={[158.0, 1.15, -17.6]} raycast={NO_OP_RAYCAST}>
        <mesh position={[0, 0, 1.25]}>
          <boxGeometry args={[0.08, 0.08, 2.5]} />
          <meshStandardMaterial color="#dc2626" roughness={0.4} />
        </mesh>
      </group>
      <group ref={boomArmSRef} position={[158.0, 1.15, -12.4]} raycast={NO_OP_RAYCAST}>
        <mesh position={[0, 0, -1.25]}>
          <boxGeometry args={[0.08, 0.08, 2.5]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.4} />
        </mesh>
      </group>

      {/* 4-Sided Perimeter Security Fence Posts */}
      <instancedMesh ref={fenceRef} args={[undefined, undefined, fencePosts.length]} raycast={NO_OP_RAYCAST}>
        <cylinderGeometry args={[0.045, 0.045, 1.5, 5]} />
        <meshStandardMaterial color="#64748b" metalness={0.5} />
      </instancedMesh>

      {/* Dense Multi-Lobe Miyawaki Green Belt + Perimeter Coconut Palms + Shrubs */}
      <instancedMesh
        ref={groveShadowRef}
        args={[groveShadowGeo, undefined, miyawakiTrees.length]}
        raycast={NO_OP_RAYCAST}
      >
        <meshStandardMaterial
          map={groveShadowTex}
          transparent
          opacity={0.72}
          depthWrite={false}
          roughness={1}
          metalness={0}
          polygonOffset
          polygonOffsetFactor={-2}
        />
      </instancedMesh>
      <instancedMesh
        ref={treeTrunkRef}
        args={[treeTrunkGeo, undefined, miyawakiTrees.length]}
        raycast={NO_OP_RAYCAST}
      >
        <meshStandardMaterial
          map={barkPbr.map}
          bumpMap={barkPbr.bumpMap}
          bumpScale={0.06}
          roughnessMap={barkPbr.roughnessMap}
          color="#d2c7b8"
          roughness={0.94}
        />
      </instancedMesh>
      <instancedMesh
        ref={treeCanopyRef}
        args={[crownGeo, treeCanopyMat, miyawakiTrees.length]}
        raycast={NO_OP_RAYCAST}
      />
      <instancedMesh
        ref={palmTrunkRef}
        args={[palmTrunkGeo, undefined, palmTrees.length]}
        raycast={NO_OP_RAYCAST}
      >
        <meshStandardMaterial color="#6e5641" roughness={0.9} />
      </instancedMesh>
      <instancedMesh
        ref={palmCrownRef}
        args={[palmCrownGeo, palmCrownMat, palmTrees.length]}
        raycast={NO_OP_RAYCAST}
      />
      <instancedMesh
        ref={shrubRef}
        args={[shrubGeo, shrubMat, shrubSpots.length]}
        raycast={NO_OP_RAYCAST}
      />

      {/* Staged Pallets & Customs Employee Cars + Bikes */}
      <instancedMesh ref={palletRef} args={[undefined, undefined, palletSpots.length]} raycast={NO_OP_RAYCAST}>
        <boxGeometry args={[0.72, 0.42, 0.72]} />
        <meshStandardMaterial color="#b4834b" roughness={0.88} />
      </instancedMesh>
      <instancedMesh
        ref={carBodyRef}
        args={[carGeos.bodyGeo, undefined, parkedCars.length]}
        raycast={NO_OP_RAYCAST}
      >
        <meshStandardMaterial color="#ffffff" roughness={0.38} metalness={0.45} />
      </instancedMesh>
      <instancedMesh
        ref={carTrimRef}
        args={[carGeos.trimGeo, undefined, parkedCars.length]}
        raycast={NO_OP_RAYCAST}
      >
        <meshStandardMaterial color="#1e293b" roughness={0.82} />
      </instancedMesh>
      <instancedMesh ref={bikeRef} args={[undefined, undefined, parkedBikes.length]} raycast={NO_OP_RAYCAST}>
        <boxGeometry args={[0.24, 0.34, 0.68]} />
        <meshStandardMaterial color="#334155" roughness={0.5} metalness={0.4} />
      </instancedMesh>

      {/* 3 Detailed Counterbalanced CFS Forklifts with ROPS Cage & Forks */}
      <instancedMesh ref={forkliftBodyRef} args={[forkliftGeos.orangeGeo, undefined, 3]} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#f97316" roughness={0.45} />
      </instancedMesh>
      <instancedMesh ref={forkliftDarkRef} args={[forkliftGeos.darkGeo, undefined, 3]} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#1e293b" roughness={0.72} metalness={0.35} />
      </instancedMesh>

      {/* Upgraded Articulated Zone 5 Reach Stacker (RS-SEZ-01) Operating Strictly in East Yard Apron */}
      <group ref={rsGroupRef} position={[191.2, 0.555, -55.0]} onClick={handleSelectZone5}>
        <mesh geometry={rsRedGeo} castShadow>
          <meshStandardMaterial color="#dc2626" roughness={0.42} />
        </mesh>
        <mesh geometry={rsYellowGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#facc15" roughness={0.42} />
        </mesh>
        <mesh geometry={rsDarkGeo} raycast={NO_OP_RAYCAST}>
          <meshStandardMaterial color="#1e293b" roughness={0.85} />
        </mesh>
        <group ref={rsBoomGroupRef} position={[0, 0.78, -0.32]} raycast={NO_OP_RAYCAST}>
          <mesh geometry={rsBoomGeo}>
            <meshStandardMaterial color="#facc15" roughness={0.45} />
          </mesh>
          <mesh ref={rsSpreaderRef} geometry={rsSpreaderGeo} position={[0, 0.62, 1.32]}>
            <meshStandardMaterial color="#dc2626" roughness={0.45} />
          </mesh>
        </group>
      </group>
    </group>
  );
}
