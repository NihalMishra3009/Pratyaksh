import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { buildMergedGeometry, type GeometryPart } from '../../../utils/geoHelpers';
import { buildPolylineRibbonGeometry } from '../../../utils/gisProjection';
import {
  getContainerTextureSet,
  getJnptCraneSignTexture,
  getQuayConcreteTextures,
  getSafetyCurbTextures,
} from '../../../utils/pbrTextures';
import { getRailTransferCorridor, SHARED_RAIL_WAYPOINTS } from '../base/JnpaBaseMap';
import { liveRailSignal } from '../step3/step3Sync';

const JNPT_BLUE = '#1d64b8';

const RAIL_WAYPOINTS: THREE.Vector3[] = SHARED_RAIL_WAYPOINTS.map(
  ([x, z]) => new THREE.Vector3(x, 0.62, z)
);

const UP = new THREE.Vector3(0, 1, 0);

function getSharedRmgGeos() {
  const halfSpan = 3.8;
  const legZ = 1.05;
  const H = 3.45;

  const legGeo = new THREE.BoxGeometry(0.24, H, 0.24);
  const strutGeo = new THREE.BoxGeometry(0.24, 0.24, legZ * 2 + 0.28);
  // Cantilevered slightly west (-X) over the Parallel Rail Transfer Lane so RMGs physically reach trucks!
  const beamGeo = new THREE.BoxGeometry(halfSpan * 2 + 4.8, 0.42, 0.26);
  const sillGeo = new THREE.BoxGeometry(0.36, 0.28, legZ * 2 + 0.6);

  const blueParts: GeometryPart[] = [];
  for (const lx of [-halfSpan, halfSpan]) {
    blueParts.push({ geo: strutGeo, pos: [lx, H - 0.14, 0] });
    for (const lz of [-legZ, legZ]) {
      blueParts.push({ geo: legGeo, pos: [lx, H * 0.5 + 0.22, lz] });
    }
  }
  blueParts.push({ geo: beamGeo, pos: [-1.1, H + 0.18, -legZ] });
  blueParts.push({ geo: beamGeo, pos: [-1.1, H + 0.18, legZ] });

  const blueFrame = buildMergedGeometry(blueParts);
  const yellowSills = buildMergedGeometry([
    { geo: sillGeo, pos: [-halfSpan, 0.24, 0] },
    { geo: sillGeo, pos: [halfSpan, 0.24, 0] },
  ]);

  const trBox = new THREE.BoxGeometry(0.8, 0.22, 1.5);
  const spBox = new THREE.BoxGeometry(0.55, 0.12, 1.32);
  const trolley = buildMergedGeometry([
    { geo: trBox, pos: [0, H + 0.1, 0] },
    { geo: spBox, pos: [0, H - 0.72, 0] },
  ]);

  legGeo.dispose();
  strutGeo.dispose();
  beamGeo.dispose();
  sillGeo.dispose();
  trBox.dispose();
  spBox.dispose();

  return { blueFrame, yellowSills, trolley };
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

export function Step2RailCorridor({
  onSelectSection,
}: {
  onSelectSection: (id: string) => void;
}) {
  const concretePbr = useMemo(() => getQuayConcreteTextures(false), []);
  const curbPbr = useMemo(() => getSafetyCurbTextures(24), []);
  const jnptSignTex = useMemo(() => getJnptCraneSignTexture(), []);
  const rmgBoxPbr = useMemo(() => getContainerTextureSet('cmacgm'), []);
  const rmgGeos = useMemo(() => getSharedRmgGeos(), []);
  const catenaryGeo = useMemo(() => getSharedCatenaryGeo(), []);

  const {
    railsGeo,
    catenaryWiresGeo,
    relayCabinetsGeo,
    transferLaneGeo,
    dividerCurbGeo,
    sleeperGeo,
    sleeperTransforms,
    catenaryTransforms,
    fenceTransforms,
    signalTransforms,
    rmgTransforms,
  } = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3(RAIL_WAYPOINTS, false, 'centripetal', 0.35);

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
    const rmgs: { pos: [number, number, number]; rotY: number; phase: number }[] = [];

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

    // 3 RMGs positioned right over the 16-wagon train siding (u = 0.435, 0.468, 0.498)
    [
      { u: 0.435, phase: 0.0 },
      { u: 0.468, phase: 0.33 },
      { u: 0.498, phase: 0.66 },
    ].forEach((cfg) => {
      const f = evalFrame(cfg.u);
      rmgs.push({
        pos: [f.px, 0.62, f.pz],
        rotY: f.rotY,
        phase: cfg.phase,
      });
    });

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
      catenaryWiresGeo: mergedWires,
      relayCabinetsGeo: mergedRelays,
      transferLaneGeo: laneGeo,
      dividerCurbGeo: dividerGeo,
      sleeperGeo: sleeperMerged,
      sleeperTransforms: sleepers,
      catenaryTransforms: catenaries,
      fenceTransforms: fences,
      signalTransforms: signals,
      rmgTransforms: rmgs,
    };
  }, []);

  const sleeperRef = useRef<THREE.InstancedMesh>(null);
  const catenaryRef = useRef<THREE.InstancedMesh>(null);
  const fenceRef = useRef<THREE.InstancedMesh>(null);
  const signalPoleRef = useRef<THREE.InstancedMesh>(null);
  const signalLampRef = useRef<THREE.InstancedMesh>(null);
  const rmgBlueRef = useRef<THREE.InstancedMesh>(null);
  const rmgYellowRef = useRef<THREE.InstancedMesh>(null);
  const rmgTrolleyRef = useRef<THREE.InstancedMesh>(null);
  const rmgCargoRef = useRef<THREE.InstancedMesh>(null);
  const rmgSignRef = useRef<THREE.InstancedMesh>(null);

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

    if (rmgBlueRef.current && rmgYellowRef.current && rmgSignRef.current) {
      rmgTransforms.forEach((rmg, i) => {
        dummy.position.set(...rmg.pos);
        dummy.rotation.set(0, rmg.rotY, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        rmgBlueRef.current!.setMatrixAt(i, dummy.matrix);
        rmgYellowRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(
          rmg.pos[0] + Math.sin(rmg.rotY) * 1.19 - Math.cos(rmg.rotY) * 1.1,
          rmg.pos[1] + 3.63,
          rmg.pos[2] + Math.cos(rmg.rotY) * 1.19 + Math.sin(rmg.rotY) * 1.1
        );
        dummy.updateMatrix();
        rmgSignRef.current!.setMatrixAt(i, dummy.matrix);
      });

      [rmgBlueRef, rmgYellowRef, rmgSignRef].forEach((r) => {
        if (r.current) {
          r.current.instanceMatrix.needsUpdate = true;
          r.current.matrixAutoUpdate = false;
        }
      });
    }
  }, [sleeperTransforms, catenaryTransforms, fenceTransforms, signalTransforms, rmgTransforms]);

  // Animate RMG truck-to-flatcar container transfers & live green dispatch signal LEDs
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const isGreen = liveRailSignal.green;

    if (signalLampRef.current) {
      for (let i = 0; i < signalTransforms.length; i++) {
        _sigCol.set(isGreen ? '#22c55e' : '#ef4444');
        signalLampRef.current.setColorAt(i, _sigCol);
      }
      if (signalLampRef.current.instanceColor) {
        signalLampRef.current.instanceColor.needsUpdate = true;
      }
    }

    for (let i = 0; i < rmgTransforms.length; i++) {
      const rmg = rmgTransforms[i];
      const u = ((t / 12.0) + rmg.phase) % 1;

      // Lateral trolley motion: -5.6 (over Parallel Rail Transfer Lane) <-> 0.0 (over center rail flatcar)
      let tx = 0;
      let hoistY = 0; // relative vertical dip of held container
      let hasBox = false;
      if (u < 0.20) {
        tx = -5.6;
        hoistY = -1.1 * (u / 0.20);
        hasBox = u > 0.14;
      } else if (u < 0.38) {
        tx = -5.6;
        hoistY = -1.1 * (1 - (u - 0.20) / 0.18);
        hasBox = true;
      } else if (u < 0.62) {
        const k = 0.5 - 0.5 * Math.cos(Math.PI * ((u - 0.38) / 0.24));
        tx = -5.6 * (1 - k);
        hoistY = 0;
        hasBox = true;
      } else if (u < 0.80) {
        tx = 0;
        hoistY = -1.3 * ((u - 0.62) / 0.18);
        hasBox = u < 0.76;
      } else {
        const k = 0.5 - 0.5 * Math.cos(Math.PI * ((u - 0.80) / 0.20));
        tx = -5.6 * k;
        hoistY = 0;
        hasBox = false;
      }

      const c = Math.cos(rmg.rotY);
      const s = Math.sin(rmg.rotY);
      const wx = rmg.pos[0] + tx * c;
      const wz = rmg.pos[2] - tx * s;

      _rmgObj.position.set(wx, rmg.pos[1] + hoistY * 0.45, wz);
      _rmgObj.rotation.set(0, rmg.rotY, 0);
      _rmgObj.scale.setScalar(1);
      _rmgObj.updateMatrix();
      rmgTrolleyRef.current?.setMatrixAt(i, _rmgObj.matrix);

      if (hasBox) {
        _rmgObj.position.set(wx, rmg.pos[1] + 2.48 + hoistY, wz);
        _rmgObj.scale.setScalar(1);
      } else {
        _rmgObj.position.set(wx, -20, wz);
        _rmgObj.scale.setScalar(0);
      }
      _rmgObj.updateMatrix();
      rmgCargoRef.current?.setMatrixAt(i, _rmgObj.matrix);
    }

    if (rmgTrolleyRef.current) rmgTrolleyRef.current.instanceMatrix.needsUpdate = true;
    if (rmgCargoRef.current) rmgCargoRef.current.instanceMatrix.needsUpdate = true;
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
        <meshStandardMaterial color="#FFFFFF" emissive="#22c55e" emissiveIntensity={1.6} toneMapped={false} />
      </instancedMesh>

      {/* 3 Animated JNPT Royal Blue RMG Cranes */}
      <instancedMesh
        ref={rmgBlueRef}
        geometry={rmgGeos.blueFrame}
        args={[undefined, undefined, rmgTransforms.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color={JNPT_BLUE} roughness={0.46} metalness={0.35} />
      </instancedMesh>
      <instancedMesh
        ref={rmgYellowRef}
        geometry={rmgGeos.yellowSills}
        args={[undefined, undefined, rmgTransforms.length]}
      >
        <meshStandardMaterial map={curbPbr.map} roughness={0.55} />
      </instancedMesh>
      <instancedMesh
        ref={rmgTrolleyRef}
        geometry={rmgGeos.trolley}
        args={[undefined, undefined, rmgTransforms.length]}
      >
        <meshStandardMaterial color="#F4B400" roughness={0.45} />
      </instancedMesh>
      <instancedMesh ref={rmgCargoRef} args={[undefined, undefined, rmgTransforms.length]} castShadow>
        <boxGeometry args={[0.48, 0.34, 1.24]} />
        <meshStandardMaterial
          map={rmgBoxPbr.map}
          bumpMap={rmgBoxPbr.bumpMap}
          bumpScale={0.14}
          roughnessMap={rmgBoxPbr.roughnessMap}
          roughness={0.62}
        />
      </instancedMesh>
      <instancedMesh ref={rmgSignRef} args={[undefined, undefined, rmgTransforms.length]}>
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
