import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore } from '../../../store/usePortStore';
import { buildMergedGeometry, type GeometryPart } from '../../../utils/geoHelpers';
import { buildPolylineRibbonGeometry } from '../../../utils/gisProjection';
import {
  getContainerTextureSet,
  getJnptCraneSignTexture,
  getQuayConcreteTextures,
  getSafetyCurbTextures,
  type ContainerBrand,
} from '../../../utils/pbrTextures';
import { getRailTransferCorridor, SHARED_RAIL_WAYPOINTS } from '../base/JnpaBaseMap';
import {
  liveRailTransferBays,
  liveTrackSignals,
  MIN_RMG_SEP_U,
  RAIL_CYCLE_SEC,
  RMG_ZONES,
  TRAIN_LOCO_GAP_U,
  TRAIN_RESTING_U,
  TRAIN_WAGON_STEP_U,
} from '../step3/step3Sync';

const JNPT_BLUE = '#1d64b8';

const RAIL_WAYPOINTS: THREE.Vector3[] = SHARED_RAIL_WAYPOINTS.map(
  ([x, z]) => new THREE.Vector3(x, 0.62, z)
);

const UP = new THREE.Vector3(0, 1, 0);

function getSharedRmgGeos() {
  const halfSpan = 4.10;
  const legZ = 1.08;
  const H = 4.15;

  const legGeo = new THREE.BoxGeometry(0.24, H, 0.24);
  const strutGeo = new THREE.BoxGeometry(0.24, 0.24, legZ * 2 + 0.28);
  // Cantilevered west (-X) over the Concrete Rail Transfer Lane (-6.7m) and east across Tracks 01..04 (+1.6m)
  const beamGeo = new THREE.BoxGeometry(halfSpan * 2 + 4.8, 0.44, 0.28);
  const sillGeo = new THREE.BoxGeometry(0.38, 0.28, legZ * 2 + 0.65);

  const blueParts: GeometryPart[] = [];
  for (const lx of [-halfSpan, halfSpan]) {
    blueParts.push({ geo: strutGeo, pos: [lx, H - 0.14, 0] });
    for (const lz of [-legZ, legZ]) {
      blueParts.push({ geo: legGeo, pos: [lx, H * 0.5 + 0.22, lz] });
    }
  }
  blueParts.push({ geo: beamGeo, pos: [-1.15, H + 0.18, -legZ] });
  blueParts.push({ geo: beamGeo, pos: [-1.15, H + 0.18, legZ] });

  const blueFrame = buildMergedGeometry(blueParts);
  const yellowSills = buildMergedGeometry([
    { geo: sillGeo, pos: [-halfSpan, 0.24, 0] },
    { geo: sillGeo, pos: [halfSpan, 0.24, 0] },
  ]);

  const trBox = new THREE.BoxGeometry(0.85, 0.22, 1.55);
  const spBox = new THREE.BoxGeometry(0.56, 0.12, 1.32);
  const trolleyOnly = buildMergedGeometry([{ geo: trBox, pos: [0, H + 0.1, 0] }]);
  const spreaderOnly = buildMergedGeometry([{ geo: spBox, pos: [0, 0, 0] }]);

  const hc = new THREE.CylinderGeometry(0.02, 0.02, 1, 5);
  const hoistUnit = buildMergedGeometry([
    { geo: hc, pos: [-0.22, -0.5, -0.48] },
    { geo: hc, pos: [0.22, -0.5, -0.48] },
    { geo: hc, pos: [-0.22, -0.5, 0.48] },
    { geo: hc, pos: [0.22, -0.5, 0.48] },
  ]);

  legGeo.dispose();
  strutGeo.dispose();
  beamGeo.dispose();
  sillGeo.dispose();
  trBox.dispose();
  spBox.dispose();
  hc.dispose();

  return { blueFrame, yellowSills, trolleyOnly, spreaderOnly, hoistUnit, trolleyYOffset: H + 0.05 };
}

function getSharedCatenaryGeo(): THREE.BufferGeometry {
  const halfW = 5.15;
  const H = 2.75;
  const colPost = new THREE.BoxGeometry(0.08, H, 0.08);
  const colBrace = new THREE.BoxGeometry(0.04, 0.34, 0.28);
  const topChord = new THREE.BoxGeometry(halfW * 2 + 0.5, 0.07, 0.12);
  const botChord = new THREE.BoxGeometry(halfW * 2 + 0.3, 0.06, 0.10);
  const diagStrut = new THREE.BoxGeometry(0.04, 0.44, 0.04);
  const dropper = new THREE.BoxGeometry(0.035, 0.38, 0.035);

  const parts: GeometryPart[] = [
    // Twin lattice vertical steel columns with inner/outer flange chords
    { geo: colPost, pos: [-halfW, H * 0.5, -0.10] },
    { geo: colPost, pos: [-halfW, H * 0.5, 0.10] },
    { geo: colPost, pos: [halfW, H * 0.5, -0.10] },
    { geo: colPost, pos: [halfW, H * 0.5, 0.10] },
    { geo: topChord, pos: [0, H, 0] },
    { geo: botChord, pos: [0, H - 0.38, 0] },
  ];
  for (let y = 0.45; y < H - 0.2; y += 0.55) {
    parts.push(
      { geo: colBrace, pos: [-halfW, y, 0], rot: [0.55, 0, 0] },
      { geo: colBrace, pos: [halfW, y, 0], rot: [-0.55, 0, 0] }
    );
  }
  for (let x = -4.6; x <= 4.6; x += 0.92) {
    parts.push({ geo: dropper, pos: [x, H - 0.19, 0] });
    if (x < 4.5) {
      parts.push({ geo: diagStrut, pos: [x + 0.46, H - 0.19, 0], rot: [0, 0, 0.85] });
    }
  }
  const merged = buildMergedGeometry(parts);
  colPost.dispose();
  colBrace.dispose();
  topChord.dispose();
  botChord.dispose();
  diagStrut.dispose();
  dropper.dispose();
  return merged;
}

const _rmgObj = new THREE.Object3D();
const _sigCol = new THREE.Color();
const _rmgBoxCol = new THREE.Color();
const _rmgP = new THREE.Vector3();
const _rmgT = new THREE.Vector3();
const _rmgR = new THREE.Vector3();

const RMG_CONTAINER_COLORS: Record<ContainerBrand, string> = {
  maersk: '#dbeafe',
  cmacgm: '#1d4ed8',
  msc: '#1e293b',
  tex: '#b91c1c',
  hapag: '#ea580c',
  one: '#be185d',
  evergreen: '#15803d',
  reefer: '#f8fafc',
  orange: '#f59e0b',
  olive: '#4d7c0f',
  slate: '#475569',
  cream: '#fef3c7',
};
const RMG_CYCLE_BRANDS: ContainerBrand[] = [
  'tex',
  'cmacgm',
  'maersk',
  'hapag',
  'msc',
  'reefer',
  'evergreen',
  'one',
];

interface RmgJobState {
  status: 'IDLE' | 'EXECUTING';
  progress: number;
  bridgeU: number;
  desiredU: number;
  truckPickU: number;
  wagonTargetU: number;
  trainId: string | null;
  trackOffset: number;
  wagonIdx: number;
  brand: ContainerBrand;
  liftedFromTruck: boolean;
  deployed: boolean;
}

export function Step2RailCorridor({
  onSelectSection,
}: {
  onSelectSection: (id: string) => void;
}) {
  const concretePbr = useMemo(() => getQuayConcreteTextures(false), []);
  const curbPbr = useMemo(() => getSafetyCurbTextures(24), []);
  const jnptSignTex = useMemo(() => getJnptCraneSignTexture(), []);
  const rmgBoxPbr = useMemo(() => getContainerTextureSet('reefer'), []);
  const rmgGeos = useMemo(() => getSharedRmgGeos(), []);
  const catenaryGeo = useMemo(() => getSharedCatenaryGeo(), []);

  const railCurve = useMemo(
    () => new THREE.CatmullRomCurve3(RAIL_WAYPOINTS, false, 'centripetal', 0.35),
    []
  );

  const {
    railsGeo,
    rmgTrackRailsGeo,
    catenaryWiresGeo,
    relayCabinetsGeo,
    transferLaneGeo,
    dividerCurbGeo,
    sleeperGeo,
    sleeperTransforms,
    catenaryTransforms,
    fenceTransforms,
    signalTransforms,
    stopBoards,
    rmgInitialSeeds,
  } = useMemo(() => {
    const curve = railCurve;

    const sampleOffsetPoints = (
      uMin: number,
      uMax: number,
      steps: number,
      rightOffset: number
    ): [number, number][] => {
      const pts: [number, number][] = [];
      const p = new THREE.Vector3();
      const t = new THREE.Vector3();
      const r = new THREE.Vector3();
      for (let i = 0; i <= steps; i++) {
        const u = uMin + (uMax - uMin) * (i / steps);
        curve.getPointAt(u, p);
        curve.getTangentAt(u, t).normalize();
        r.crossVectors(UP, t).normalize();
        if (r.x < 0) r.negate();
        pts.push([p.x + r.x * rightOffset, p.z + r.z * rightOffset]);
      }
      return pts;
    };

    const trackOffsets = [-3.2, -1.6, 0, 1.6, 3.2];
    const railParts: GeometryPart[] = [];
    trackOffsets.forEach((off) => {
      [-0.24, 0.24].forEach((gauge) => {
        const pts = sampleOffsetPoints(0.01, 0.99, 260, off + gauge);
        const g = buildPolylineRibbonGeometry(pts, 0.08, 0.62, 0.70);
        if (g) railParts.push({ geo: g, pos: [0, 0, 0] });
      });
    });

    const switchPairs: [number, number, number, number][] = [
      [0.415, -3.2, 0.432, -1.6],
      [0.432, -1.6, 0.448, 0.0],
      [0.495, 0.0, 0.512, 1.6],
      [0.512, 1.6, 0.528, 3.2],
    ];
    switchPairs.forEach(([uA, offA, uB, offB]) => {
      const pts: [number, number][] = [];
      for (let s = 0; s <= 6; s++) {
        const k = s / 6;
        const sm = k * k * (3 - 2 * k);
        const uk = uA + (uB - uA) * k;
        const ok = offA + (offB - offA) * sm;
        pts.push(sampleOffsetPoints(uk, uk, 1, ok)[0]);
      }
      [-0.22, 0.22].forEach((dg) => {
        const offsetPts: [number, number][] = pts.map(([px, pz]) => [px + dg, pz]);
        const g = buildPolylineRibbonGeometry(offsetPts, 0.07, 0.62, 0.70);
        if (g) railParts.push({ geo: g, pos: [0, 0, 0] });
      });
    });

    const mergedRails = buildMergedGeometry(railParts);
    railParts.forEach((p) => p.geo.dispose());

    // Longitudinal 25kV OHE contact + messenger wires above all 5 tracks
    const wireParts: GeometryPart[] = [];
    trackOffsets.forEach((off) => {
      const wPts = sampleOffsetPoints(0.06, 0.94, 140, off);
      const wg = buildPolylineRibbonGeometry(wPts, 0.03, 2.86, 2.90);
      if (wg) wireParts.push({ geo: wg, pos: [0, 0, 0] });
    });
    const mergedWires = buildMergedGeometry(wireParts);
    wireParts.forEach((p) => p.geo.dispose());

    // Steel crane gantry runway beams spanning u = 0.456..0.496 along ±4.10m
    const rmgRailParts: GeometryPart[] = [];
    [-4.10, 4.10].forEach((off) => {
      const rp = sampleOffsetPoints(0.455, 0.498, 48, off);
      const rg = buildPolylineRibbonGeometry(rp, 0.24, 0.56, 0.66);
      if (rg) rmgRailParts.push({ geo: rg, pos: [0, 0, 0] });
    });
    const mergedRmgRails = buildMergedGeometry(rmgRailParts);
    rmgRailParts.forEach((p) => p.geo.dispose());

    const transferPts = getRailTransferCorridor().pts;
    const laneGeo = buildPolylineRibbonGeometry(transferPts, 2.9, 0.44, 0.518);

    const curbPts = sampleOffsetPoints(0.385, 0.535, 48, -4.9);
    const dividerGeo = buildPolylineRibbonGeometry(curbPts, 0.36, 0.42, 0.72);

    const singleTie = new THREE.BoxGeometry(0.95, 0.06, 0.24);
    const tieParts = trackOffsets.map((off) => ({
      geo: singleTie,
      pos: [off, 0.63, 0] as [number, number, number],
    }));
    const sleeperMerged = buildMergedGeometry(tieParts);
    singleTie.dispose();

    const sleepers: { pos: [number, number, number]; rotY: number }[] = [];
    const catenaries: { pos: [number, number, number]; rotY: number }[] = [];
    const fences: { pos: [number, number, number]; rotY: number }[] = [];
    const signals: { pos: [number, number, number]; rotY: number; greenDefault: boolean }[] = [];

    const p = new THREE.Vector3();
    const t = new THREE.Vector3();
    const r = new THREE.Vector3();

    const evalFrame = (u: number) => {
      curve.getPointAt(u, p);
      curve.getTangentAt(u, t).normalize();
      r.crossVectors(UP, t).normalize();
      if (r.x < 0) r.negate();
      const rotY = Math.atan2(r.z, r.x);
      return { px: p.x, pz: p.z, rx: r.x, rz: r.z, rotY: -rotY };
    };

    for (let i = 0; i <= 320; i++) {
      const u = 0.06 + (0.94 - 0.06) * (i / 320);
      const f = evalFrame(u);
      sleepers.push({ pos: [f.px, 0, f.pz], rotY: f.rotY });
    }

    for (let i = 0; i <= 34; i++) {
      const u = 0.06 + (0.94 - 0.06) * (i / 34);
      const f = evalFrame(u);
      catenaries.push({ pos: [f.px, 0.56, f.pz], rotY: f.rotY });
    }

    for (let i = 0; i <= 36; i++) {
      const u = 0.39 + (0.53 - 0.39) * (i / 36);
      const f = evalFrame(u);
      fences.push({
        pos: [f.px - f.rx * 4.9, 0.72, f.pz - f.rz * 4.9],
        rotY: f.rotY,
      });
    }

    [0.39, 0.43, 0.47, 0.505, 0.55].forEach((u, idx) => {
      const f = evalFrame(u);
      const side = idx % 2 === 0 ? -4.35 : 4.35;
      signals.push({
        pos: [f.px + f.rx * side, 0.62, f.pz + f.rz * side],
        rotY: f.rotY,
        greenDefault: idx === 0,
      });
    });

    const rmgs: { initU: number; phase: number }[] = RMG_ZONES.map((z) => ({
      initU: z.bayU,
      phase: z.phase,
    }));

    // Yellow Stop-Board Markers beside Tracks 01-04 at TRAIN_RESTING_U + 0.003
    const fStop = evalFrame(TRAIN_RESTING_U + 0.0024);
    const stopMarkers: { pos: [number, number, number]; rotY: number }[] = [-3.2, -1.6, 0.0, 1.6].map(
      (off) => ({
        pos: [fStop.px + fStop.rx * (off + 0.52), 0.84, fStop.pz + fStop.rz * (off + 0.52)],
        rotY: fStop.rotY,
      })
    );

    // Trackside concrete signal/relay junction cabinets matching Ref 4 corridor
    const cabBox = new THREE.BoxGeometry(0.42, 0.62, 0.34);
    const relayParts: GeometryPart[] = [];
    [0.37, 0.44, 0.52, 0.58].forEach((u, idx) => {
      const f = evalFrame(u);
      const side = idx % 2 === 0 ? -4.55 : 4.55;
      relayParts.push({
        geo: cabBox,
        pos: [f.px + f.rx * side, 0.93, f.pz + f.rz * side],
        rot: [0, f.rotY, 0],
      });
    });
    const mergedRelays = buildMergedGeometry(relayParts);
    cabBox.dispose();

    return {
      railsGeo: mergedRails,
      rmgTrackRailsGeo: mergedRmgRails,
      catenaryWiresGeo: mergedWires,
      relayCabinetsGeo: mergedRelays,
      transferLaneGeo: laneGeo,
      dividerCurbGeo: dividerGeo,
      sleeperGeo: sleeperMerged,
      sleeperTransforms: sleepers,
      catenaryTransforms: catenaries,
      fenceTransforms: fences,
      signalTransforms: signals,
      stopBoards: stopMarkers,
      rmgInitialSeeds: rmgs,
    };
  }, [railCurve]);

  const sleeperRef = useRef<THREE.InstancedMesh>(null);
  const catenaryRef = useRef<THREE.InstancedMesh>(null);
  const fenceRef = useRef<THREE.InstancedMesh>(null);
  const signalPoleRef = useRef<THREE.InstancedMesh>(null);
  const signalLampRef = useRef<THREE.InstancedMesh>(null);
  const rmgBlueRef = useRef<THREE.InstancedMesh>(null);
  const rmgYellowRef = useRef<THREE.InstancedMesh>(null);
  const rmgTrolleyRef = useRef<THREE.InstancedMesh>(null);
  const rmgHoistRef = useRef<THREE.InstancedMesh>(null);
  const rmgSpreaderRef = useRef<THREE.InstancedMesh>(null);
  const rmgLedRef = useRef<THREE.InstancedMesh>(null);
  const rmgCargoRef = useRef<THREE.InstancedMesh>(null);
  const rmgStagedCargoRef = useRef<THREE.InstancedMesh>(null);
  const rmgSignRef = useRef<THREE.InstancedMesh>(null);

  const rmgJobsRef = useRef<RmgJobState[]>(
    rmgInitialSeeds.map((seed, i) => ({
      status: 'IDLE',
      progress: 0,
      bridgeU: seed.initU,
      desiredU: seed.initU,
      truckPickU: seed.initU,
      wagonTargetU: seed.initU,
      trainId: null,
      trackOffset: 0,
      wagonIdx: 0,
      brand: RMG_CYCLE_BRANDS[i % RMG_CYCLE_BRANDS.length],
      liftedFromTruck: false,
      deployed: false,
    }))
  );

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();

    if (sleeperRef.current) {
      sleeperTransforms.forEach((s, i) => {
        dummy.position.set(...s.pos);
        dummy.rotation.set(0, s.rotY, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        sleeperRef.current!.setMatrixAt(i, dummy.matrix);
      });
      sleeperRef.current.instanceMatrix.needsUpdate = true;
      sleeperRef.current.matrixAutoUpdate = false;
    }

    if (catenaryRef.current) {
      catenaryTransforms.forEach((c, i) => {
        dummy.position.set(...c.pos);
        dummy.rotation.set(0, c.rotY, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        catenaryRef.current!.setMatrixAt(i, dummy.matrix);
      });
      catenaryRef.current.instanceMatrix.needsUpdate = true;
      catenaryRef.current.matrixAutoUpdate = false;
    }

    if (fenceRef.current) {
      fenceTransforms.forEach((fn, i) => {
        dummy.position.set(fn.pos[0], fn.pos[1] + 0.45, fn.pos[2]);
        dummy.rotation.set(0, fn.rotY, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        fenceRef.current!.setMatrixAt(i, dummy.matrix);
      });
      fenceRef.current.instanceMatrix.needsUpdate = true;
      fenceRef.current.matrixAutoUpdate = false;
    }

    if (signalPoleRef.current && signalLampRef.current) {
      signalTransforms.forEach((sig, i) => {
        dummy.position.set(sig.pos[0], sig.pos[1] + 1.0, sig.pos[2]);
        dummy.rotation.set(0, sig.rotY, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        signalPoleRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(sig.pos[0], sig.pos[1] + 1.95, sig.pos[2]);
        dummy.updateMatrix();
        signalLampRef.current!.setMatrixAt(i, dummy.matrix);
        _sigCol.set(sig.greenDefault ? '#22c55e' : '#ef4444');
        signalLampRef.current!.setColorAt(i, _sigCol);
      });
      signalPoleRef.current.instanceMatrix.needsUpdate = true;
      signalPoleRef.current.matrixAutoUpdate = false;
      signalLampRef.current.instanceMatrix.needsUpdate = true;
      if (signalLampRef.current.instanceColor) signalLampRef.current.instanceColor.needsUpdate = true;
      signalLampRef.current.matrixAutoUpdate = false;
    }
  }, [sleeperTransforms, catenaryTransforms, fenceTransforms, signalTransforms]);

  // 6 Non-Overlapping Zone RMG Gantry Cranes: Lift ONLY from waiting ITV trucks -> Deploy flush onto Flatcars
  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const store = usePortStore.getState();

    if (signalLampRef.current) {
      for (let i = 0; i < signalTransforms.length; i++) {
        const trackSignal = liveTrackSignals[i % 4];
        _sigCol.set(trackSignal ? '#22c55e' : '#f59e0b');
        signalLampRef.current.setColorAt(i, _sigCol);
      }
      if (signalLampRef.current.instanceColor) {
        signalLampRef.current.instanceColor.needsUpdate = true;
      }
    }

    const activeJobs = rmgJobsRef.current;

    // Pass 1: Update RMG state machines & zone-bounded target longitudinal positions
    for (let i = 0; i < activeJobs.length; i++) {
      const zone = RMG_ZONES[i];
      const job = activeJobs[i];
      const bay = liveRailTransferBays[i];

      if (job.status === 'IDLE') {
        job.desiredU = zone.bayU;
        if (bay && bay.readyForPickup && !bay.pickedUp) {
          // Find next empty flatcar owned by this RMG zone across loading/near-full trains
          for (let offset = 0; offset < store.trains.length; offset++) {
            const tr = store.trains[(i + offset) % store.trains.length];
            if (tr.status !== 'LOADING' && tr.status !== 'NEAR FULL') continue;
            const slotIdx = zone.wagonIndices.find((wIdx) => {
              const slot = tr.wagons[wIdx];
              if (!slot || slot.container !== null) return false;
              return !activeJobs.some(
                (other, oIdx) =>
                  oIdx !== i && other.status === 'EXECUTING' && other.trainId === tr.id && other.wagonIdx === wIdx
              );
            });
            if (slotIdx !== undefined) {
              job.trainId = tr.id;
              job.trackOffset = tr.trackOffset;
              job.wagonIdx = slotIdx;
              job.truckPickU = THREE.MathUtils.clamp(bay.pickupU, zone.zoneMinU, zone.zoneMaxU);
              job.wagonTargetU = THREE.MathUtils.clamp(
                TRAIN_RESTING_U - TRAIN_LOCO_GAP_U - (slotIdx + 1) * TRAIN_WAGON_STEP_U,
                zone.zoneMinU,
                zone.zoneMaxU
              );
              job.brand = bay.brand;
              job.status = 'EXECUTING';
              job.progress = 0;
              job.liftedFromTruck = false;
              job.deployed = false;
              break;
            }
          }
        }
      }

      if (job.status === 'EXECUTING') {
        job.progress += dt / RAIL_CYCLE_SEC;
        if (job.progress >= 1.0) {
          job.status = 'IDLE';
          job.progress = 0;
          job.trainId = null;
          job.desiredU = zone.bayU;
        } else {
          job.desiredU = job.progress < 0.28 ? job.truckPickU : job.wagonTargetU;
        }
      }

      job.desiredU = THREE.MathUtils.clamp(job.desiredU, zone.zoneMinU, zone.zoneMaxU);
      job.bridgeU = THREE.MathUtils.damp(job.bridgeU, job.desiredU, 3.6, dt);
    }

    // Pass 2: Enforce hard inter-crane anti-collision separation across the corridor
    for (let i = 1; i < activeJobs.length; i++) {
      if (activeJobs[i].bridgeU < activeJobs[i - 1].bridgeU + MIN_RMG_SEP_U) {
        activeJobs[i].bridgeU = activeJobs[i - 1].bridgeU + MIN_RMG_SEP_U;
      }
    }
    for (let i = activeJobs.length - 2; i >= 0; i--) {
      if (activeJobs[i].bridgeU > activeJobs[i + 1].bridgeU - MIN_RMG_SEP_U) {
        activeJobs[i].bridgeU = activeJobs[i + 1].bridgeU - MIN_RMG_SEP_U;
      }
    }

    // Pass 3: Render cranes, spreader, hoist cables & physical truck-to-flatcar container handoffs
    for (let i = 0; i < activeJobs.length; i++) {
      const job = activeJobs[i];
      const bay = liveRailTransferBays[i];
      const u = job.progress;

      railCurve.getPointAt(Math.max(0.05, Math.min(0.95, job.bridgeU)), _rmgP);
      railCurve.getTangentAt(Math.max(0.05, Math.min(0.95, job.bridgeU)), _rmgT).normalize();
      _rmgR.crossVectors(UP, _rmgT).normalize();
      if (_rmgR.x < 0) _rmgR.negate();
      const rmgRotY = -Math.atan2(_rmgR.z, _rmgR.x);
      const baseX = _rmgP.x;
      const baseY = 0.62;
      const baseZ = _rmgP.z;
      const cs = Math.cos(rmgRotY);
      const sn = Math.sin(rmgRotY);

      _rmgObj.position.set(baseX, baseY, baseZ);
      _rmgObj.rotation.set(0, rmgRotY, 0);
      _rmgObj.scale.setScalar(1);
      _rmgObj.updateMatrix();
      rmgBlueRef.current?.setMatrixAt(i, _rmgObj.matrix);
      rmgYellowRef.current?.setMatrixAt(i, _rmgObj.matrix);

      _rmgObj.position.set(
        baseX + sn * 1.22 - cs * 1.15,
        baseY + 4.33,
        baseZ + cs * 1.22 + sn * 1.15
      );
      _rmgObj.updateMatrix();
      rmgSignRef.current?.setMatrixAt(i, _rmgObj.matrix);

      const targetTx = job.trainId ? job.trackOffset : -3.2;
      let tx = -6.7;
      let spreaderOffset = 3.55;
      let hasBox = false;
      let clampLed = false;

      if (job.status === 'IDLE' || !job.trainId) {
        tx = -6.7;
        spreaderOffset = 3.55;
        hasBox = false;
      } else if (u < 0.17) {
        const k = 0.5 - 0.5 * Math.cos(Math.PI * (u / 0.17));
        tx = -6.7;
        spreaderOffset = 3.55 - k * 2.75; // lowers flush onto waiting ITV truck container top
        hasBox = false;
      } else if (u < 0.24) {
        tx = -6.7;
        spreaderOffset = 0.80;
        clampLed = true;
        if (u >= 0.20 && !job.liftedFromTruck) {
          job.liftedFromTruck = true;
          if (bay) bay.pickedUp = true; // releases truck container directly onto RMG spreader!
        }
        hasBox = job.liftedFromTruck;
      } else if (u < 0.41) {
        const k = 0.5 - 0.5 * Math.cos(Math.PI * ((u - 0.24) / 0.17));
        tx = -6.7;
        spreaderOffset = 0.80 + k * 2.79;
        hasBox = true;
      } else if (u < 0.65) {
        const k = 0.5 - 0.5 * Math.cos(Math.PI * ((u - 0.41) / 0.24));
        tx = -6.7 + (targetTx - -6.7) * k;
        spreaderOffset = 3.59;
        hasBox = true;
      } else if (u < 0.84) {
        const downK = u < 0.74 ? (u - 0.65) / 0.09 : 1 - (u - 0.74) / 0.10;
        tx = targetTx;
        spreaderOffset = 3.59 - Math.max(0, Math.min(1, downK)) * 2.15;
        hasBox = u < 0.75;
        clampLed = u >= 0.72 && u <= 0.77;

        if (u >= 0.75 && !job.deployed && job.trainId) {
          job.deployed = true;
          store.deployRailContainer(job.trainId, job.wagonIdx, job.brand, Date.now() + i);
        }
      } else {
        const k = 0.5 - 0.5 * Math.cos(Math.PI * ((u - 0.84) / 0.16));
        tx = targetTx + (-6.7 - targetTx) * k;
        spreaderOffset = 3.59;
        hasBox = false;
      }

      const wx = baseX + tx * cs;
      const wz = baseZ - tx * sn;
      const trolleyWorldY = baseY + rmgGeos.trolleyYOffset;
      const spreaderWorldY = baseY + spreaderOffset;

      _rmgObj.position.set(wx, baseY, wz);
      _rmgObj.rotation.set(0, rmgRotY, 0);
      _rmgObj.scale.setScalar(1);
      _rmgObj.updateMatrix();
      rmgTrolleyRef.current?.setMatrixAt(i, _rmgObj.matrix);

      const cableLen = Math.max(0.2, trolleyWorldY - spreaderWorldY);
      _rmgObj.position.set(wx, trolleyWorldY, wz);
      _rmgObj.rotation.set(0, rmgRotY, 0);
      _rmgObj.scale.set(1, cableLen, 1);
      _rmgObj.updateMatrix();
      rmgHoistRef.current?.setMatrixAt(i, _rmgObj.matrix);

      _rmgObj.position.set(wx, spreaderWorldY, wz);
      _rmgObj.rotation.set(0, rmgRotY, 0);
      _rmgObj.scale.setScalar(1);
      _rmgObj.updateMatrix();
      rmgSpreaderRef.current?.setMatrixAt(i, _rmgObj.matrix);

      _rmgObj.position.set(wx, spreaderWorldY + 0.14, wz);
      _rmgObj.scale.setScalar(1);
      _rmgObj.updateMatrix();
      rmgLedRef.current?.setMatrixAt(i, _rmgObj.matrix);
      _sigCol.set(clampLed ? '#22c55e' : hasBox ? '#38bdf8' : '#facc15');
      rmgLedRef.current?.setColorAt(i, _sigCol);

      _rmgBoxCol.set(RMG_CONTAINER_COLORS[job.brand] || '#f8fafc');
      if (hasBox) {
        _rmgObj.position.set(wx, spreaderWorldY - 0.24, wz);
        _rmgObj.rotation.set(0, rmgRotY, 0);
        _rmgObj.scale.setScalar(1);
        rmgCargoRef.current?.setColorAt(i, _rmgBoxCol);
      } else {
        _rmgObj.position.set(wx, -30, wz);
        _rmgObj.scale.setScalar(0);
      }
      _rmgObj.updateMatrix();
      rmgCargoRef.current?.setMatrixAt(i, _rmgObj.matrix);

      // Keep ghost staged slots permanently hidden — all RMG pickups lift directly off ITV truck trailers
      _rmgObj.position.set(baseX, -30, baseZ);
      _rmgObj.scale.setScalar(0);
      _rmgObj.updateMatrix();
      rmgStagedCargoRef.current?.setMatrixAt(i, _rmgObj.matrix);
    }

    [rmgBlueRef, rmgYellowRef, rmgSignRef, rmgTrolleyRef, rmgHoistRef, rmgSpreaderRef, rmgLedRef, rmgCargoRef, rmgStagedCargoRef].forEach(
      (r) => {
        if (r.current) {
          r.current.instanceMatrix.needsUpdate = true;
          if (!r.current.boundingSphere || r.current.boundingSphere.radius < 1500) {
            r.current.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2500);
          }
        }
      }
    );
    if (rmgLedRef.current?.instanceColor) rmgLedRef.current.instanceColor.needsUpdate = true;
    if (rmgCargoRef.current?.instanceColor) rmgCargoRef.current.instanceColor.needsUpdate = true;
    if (rmgStagedCargoRef.current?.instanceColor) rmgStagedCargoRef.current.instanceColor.needsUpdate = true;
  });

  return (
    <group
      name="Step2-ICD-Rail-Corridor"
      onClick={(e) => {
        e.stopPropagation();
        onSelectSection('SEC-C');
      }}
    >
      {railsGeo && (
        <mesh geometry={railsGeo}>
          <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.28} />
        </mesh>
      )}
      {rmgTrackRailsGeo && (
        <mesh geometry={rmgTrackRailsGeo}>
          <meshStandardMaterial color="#94a3b8" metalness={0.78} roughness={0.36} />
        </mesh>
      )}
      {/* Track Stop-Board Markers */}
      {stopBoards.map((sb, idx) => (
        <mesh key={`stop-${idx}`} position={sb.pos} rotation={[0, sb.rotY, 0]}>
          <boxGeometry args={[0.14, 0.44, 0.28]} />
          <meshStandardMaterial color="#FACC15" emissive="#CA8A04" emissiveIntensity={0.4} roughness={0.45} />
        </mesh>
      ))}
      {catenaryWiresGeo && (
        <mesh geometry={catenaryWiresGeo}>
          <meshStandardMaterial color="#94a3b8" metalness={0.75} roughness={0.35} />
        </mesh>
      )}
      {relayCabinetsGeo && (
        <mesh geometry={relayCabinetsGeo} castShadow>
          <meshStandardMaterial color="#cbd5e1" roughness={0.72} />
        </mesh>
      )}

      <instancedMesh
        ref={sleeperRef}
        geometry={sleeperGeo}
        args={[undefined, undefined, sleeperTransforms.length]}
        receiveShadow
      >
        <meshStandardMaterial color="#57534e" roughness={0.92} />
      </instancedMesh>

      <instancedMesh
        ref={catenaryRef}
        geometry={catenaryGeo}
        args={[undefined, undefined, catenaryTransforms.length]}
      >
        <meshStandardMaterial color="#94a3b8" metalness={0.68} roughness={0.38} />
      </instancedMesh>

      <instancedMesh
        ref={signalPoleRef}
        args={[undefined, undefined, signalTransforms.length]}
      >
        <cylinderGeometry args={[0.05, 0.07, 2.0, 6]} />
        <meshStandardMaterial color="#334155" roughness={0.5} />
      </instancedMesh>
      <instancedMesh
        ref={signalLampRef}
        args={[undefined, undefined, signalTransforms.length]}
      >
        <boxGeometry args={[0.18, 0.26, 0.18]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>

      {/* 6 Active JNPT Royal Blue RMG Cranes */}
      <instancedMesh
        ref={rmgBlueRef}
        geometry={rmgGeos.blueFrame}
        args={[undefined, undefined, rmgInitialSeeds.length]}
        castShadow
        receiveShadow
        frustumCulled={false}
      >
        <meshStandardMaterial color={JNPT_BLUE} roughness={0.46} metalness={0.35} />
      </instancedMesh>
      <instancedMesh
        ref={rmgYellowRef}
        geometry={rmgGeos.yellowSills}
        args={[undefined, undefined, rmgInitialSeeds.length]}
        frustumCulled={false}
      >
        <meshStandardMaterial map={curbPbr.map} roughness={0.55} />
      </instancedMesh>
      <instancedMesh
        ref={rmgTrolleyRef}
        geometry={rmgGeos.trolleyOnly}
        args={[undefined, undefined, rmgInitialSeeds.length]}
        frustumCulled={false}
      >
        <meshStandardMaterial color="#F4B400" roughness={0.45} />
      </instancedMesh>
      <instancedMesh
        ref={rmgHoistRef}
        geometry={rmgGeos.hoistUnit}
        args={[undefined, undefined, rmgInitialSeeds.length]}
        frustumCulled={false}
      >
        <meshStandardMaterial color="#94A3B8" metalness={0.8} roughness={0.3} />
      </instancedMesh>
      <instancedMesh
        ref={rmgSpreaderRef}
        geometry={rmgGeos.spreaderOnly}
        args={[undefined, undefined, rmgInitialSeeds.length]}
        frustumCulled={false}
      >
        <meshStandardMaterial map={curbPbr.map} roughness={0.5} />
      </instancedMesh>
      <instancedMesh ref={rmgLedRef} args={[undefined, undefined, rmgInitialSeeds.length]} frustumCulled={false}>
        <sphereGeometry args={[0.10, 6, 6]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={rmgCargoRef} args={[undefined, undefined, rmgInitialSeeds.length]} castShadow frustumCulled={false}>
        <boxGeometry args={[0.48, 0.34, 1.24]} />
        <meshStandardMaterial
          map={rmgBoxPbr.map}
          bumpMap={rmgBoxPbr.bumpMap}
          bumpScale={0.14}
          roughnessMap={rmgBoxPbr.roughnessMap}
          roughness={0.62}
        />
      </instancedMesh>
      <instancedMesh ref={rmgStagedCargoRef} args={[undefined, undefined, rmgInitialSeeds.length]} castShadow frustumCulled={false}>
        <boxGeometry args={[0.48, 0.34, 1.24]} />
        <meshStandardMaterial
          map={rmgBoxPbr.map}
          bumpMap={rmgBoxPbr.bumpMap}
          bumpScale={0.14}
          roughnessMap={rmgBoxPbr.roughnessMap}
          roughness={0.62}
        />
      </instancedMesh>
      <instancedMesh ref={rmgSignRef} args={[undefined, undefined, rmgInitialSeeds.length]} frustumCulled={false}>
        <planeGeometry args={[6.4, 0.36]} />
        <meshStandardMaterial map={jnptSignTex} roughness={0.35} />
      </instancedMesh>

      {transferLaneGeo && (
        <mesh geometry={transferLaneGeo} receiveShadow>
          <meshStandardMaterial map={concretePbr.map} color="#b4aea6" roughness={0.82} />
        </mesh>
      )}
      {dividerCurbGeo && (
        <mesh geometry={dividerCurbGeo} receiveShadow>
          <meshStandardMaterial map={curbPbr.map} roughness={0.62} />
        </mesh>
      )}
      <instancedMesh ref={fenceRef} args={[undefined, undefined, fenceTransforms.length]}>
        <cylinderGeometry args={[0.04, 0.04, 0.9, 5]} />
        <meshStandardMaterial color="#64748b" metalness={0.55} roughness={0.45} />
      </instancedMesh>
    </group>
  );
}
