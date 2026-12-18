import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore, type PipeProductFilter } from '../../store/usePortStore';
import { tankFarmSim } from '../../simulation/tankFarmSim';
import { ZONE3_CROSSING } from '../../simulation/railClearance';
import { buildMergedGeometry, type GeometryPart } from '../../utils/geoHelpers';
import { NO_OP_RAYCAST } from './sharedAssets';
import { getSezBayHeaderTexture } from '../../utils/pbrTextures';
import { corridorXRayUniforms, syncCorridorXRayMaterialFlags } from '../../utils/xrayShader';

const _dummy = new THREE.Object3D();
const _pA = new THREE.Vector3();
const _pB = new THREE.Vector3();
const _dir = new THREE.Vector3();

export interface PipeProductSpec {
  id: Exclude<PipeProductFilter, 'ALL'>;
  label: string;
  color: string;
  latOffset: number;
  depthOffset: number;
  radius: number;
}

export const SUBSURFACE_PIPE_PRODUCTS: PipeProductSpec[] = [
  { id: 'HSD', label: 'HSD Diesel', color: '#f59e0b', latOffset: -1.14, depthOffset: 0.16, radius: 0.115 },
  { id: 'MS', label: 'MS Petrol (Class A)', color: '#fb923c', latOffset: -0.76, depthOffset: 0.08, radius: 0.115 },
  { id: 'ATF', label: 'ATF Aviation Fuel', color: '#38bdf8', latOffset: -0.38, depthOffset: 0.0, radius: 0.105 },
  { id: 'OIL', label: 'Edible / Base Oil', color: '#34d399', latOffset: 0.0, depthOffset: -0.06, radius: 0.105 },
  { id: 'CHEM', label: 'Liquid Chemical / Solvent', color: '#a78bfa', latOffset: 0.38, depthOffset: -0.14, radius: 0.1 },
  { id: 'LPG', label: 'Pressurized LPG Line', color: '#e0f2fe', latOffset: 0.76, depthOffset: -0.22, radius: 0.11 },
  { id: 'WATER', label: 'Fire / Fresh Water Feeder', color: '#60a5fa', latOffset: 1.2, depthOffset: -0.3, radius: 0.11 },
];

export function UndergroundPipeXRay() {
  const setPipeXRayActive = usePortStore((s) => s.setPipeXRayActive);
  const flyToPose = usePortStore((s) => s.flyToPose);
  const pipeXRayFilter = usePortStore((s) => s.pipeXRayFilter);
  const pipeXRayActive = usePortStore((s) => s.pipeXRayActive);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && usePortStore.getState().pipeXRayActive) {
        usePortStore.getState().setPipeXRayActive(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const depthBadgeTex = useMemo(
    () => getSezBayHeaderTexture('SUBSURFACE X-RAY · DEPTH -2.8m', '5 TRACKS + VERGE CLEAR · HDD STEEL CASED CULVERT', '#38bdf8'),
    []
  );

  // Build flush rectangular surface valve chambers (ZONE3_DROP_PIT, IVC-01, BPCL_RISE_PIT), ROW posts, narrow culvert & 7 solid buried pipes
  const {
    surfacePitConcreteGeo,
    surfacePitSteelGeo,
    surfaceYellowGeo,
    rowPostCoords,
    culvertShellGeo,
    culvertWireGeo,
    steelSleeveGeo,
    depthTicksGeo,
    pipeGeos,
    pipeCurves,
  } = useMemo(() => {
    const [dx, , dz] = ZONE3_CROSSING.dropPitPos;
    const [vx, , vz] = ZONE3_CROSSING.ivc01Pos;
    const [wx, , wz] = ZONE3_CROSSING.westCornerPos;
    const [bx, , bz] = ZONE3_CROSSING.bpclRisePitPos;
    const depthY = ZONE3_CROSSING.culvertDepthY;

    const pitConc: GeometryPart[] = [];
    const pitSteel: GeometryPart[] = [];
    const pitYel: GeometryPart[] = [];

    const addRectValveChamber = (cx: number, cz: number, w: number, d: number, yaw: number, withRisers: boolean) => {
      const curb = new THREE.BoxGeometry(w, 0.3, d);
      const grate = new THREE.BoxGeometry(w - 0.42, 0.06, d - 0.42);
      const dome = new THREE.CylinderGeometry(0.12, 0.14, 0.48, 8);
      const wheel = new THREE.TorusGeometry(0.13, 0.028, 5, 10);
      const bol = new THREE.CylinderGeometry(0.055, 0.055, 0.62, 6);
      pitConc.push({ geo: curb, pos: [cx, 0.54, cz], rot: [0, yaw, 0] });
      pitSteel.push({ geo: grate, pos: [cx, 0.7, cz], rot: [0, yaw, 0] });
      if (withRisers) {
        pitSteel.push(
          { geo: dome, pos: [cx - 0.38, 0.96, cz - 0.22] },
          { geo: dome, pos: [cx + 0.38, 0.96, cz + 0.22] }
        );
        pitYel.push(
          { geo: wheel, pos: [cx - 0.38, 1.24, cz - 0.22], rot: [Math.PI / 2, 0, 0] },
          { geo: wheel, pos: [cx + 0.38, 1.24, cz + 0.22], rot: [Math.PI / 2, 0, 0] }
        );
      }
      pitYel.push(
        { geo: bol, pos: [cx - w * 0.54, 0.85, cz - d * 0.54] },
        { geo: bol, pos: [cx + w * 0.54, 0.85, cz - d * 0.54] },
        { geo: bol, pos: [cx - w * 0.54, 0.85, cz + d * 0.54] },
        { geo: bol, pos: [cx + w * 0.54, 0.85, cz + d * 0.54] }
      );
      curb.dispose();
      grate.dispose();
      dome.dispose();
      wheel.dispose();
      bol.dispose();
    };

    const crossYaw = -Math.atan2(vz - dz, vx - dx);
    // ZONE3_DROP_PIT beside Meter Skid, compact 3.5m x 3.5m rectangular IVC-01, and BPCL_RISE_PIT beside jetty rack
    addRectValveChamber(dx, dz, 3.6, 2.8, crossYaw, true);
    addRectValveChamber(vx, vz, 3.5, 3.5, crossYaw, false);
    addRectValveChamber(bx, bz, 3.4, 2.6, 0.48, true);

    // Vertical drop/rise manifolds cleanly anchored into chambers
    const riser = new THREE.CylinderGeometry(0.1, 0.1, 1.65, 8);
    [-0.85, -0.42, 0, 0.42, 0.85].forEach((off) => {
      pitSteel.push({ geo: riser, pos: [dx + off * 0.65, 0.18, dz + off * 0.45] });
      pitSteel.push({ geo: riser, pos: [bx + off * 0.4, 0.18, bz + off * 0.5] });
    });
    riser.dispose();

    // Subtle yellow concrete Indian pipeline ROW marker posts strictly OUTSIDE tracks, roads & crosswalks
    const markers: [number, number][] = [
      [100.2, -62.2],
      [96.6, -65.4],
      [78.5, -73.4],
      [62.0, -75.6],
      [48.0, -75.6],
      [18.0, -75.6],
      [-8.5, -74.0],
      [-8.5, -20.0],
      [-8.5, 34.0],
      [-8.5, 80.0],
      [-12.8, 90.8],
    ];

    // Narrow 4.4m-wide subsurface RCC Box Culvert, HDD steel casing sleeves & vertical depth ticks (-1m, -2m, -3m)
    const culvParts: GeometryPart[] = [];
    const sleeveParts: GeometryPart[] = [];
    const tickParts: GeometryPart[] = [];
    const up = new THREE.Vector3(0, 1, 0);
    const vDir = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const eul = new THREE.Euler();

    const addCulvertSpan = (ax: number, az: number, bx2: number, bz2: number, width: number, addSleeve: boolean) => {
      const len = Math.hypot(bx2 - ax, bz2 - az);
      const yaw = -Math.atan2(bz2 - az, bx2 - ax);
      const mx = (ax + bx2) * 0.5;
      const mz = (az + bz2) * 0.5;
      const box = new THREE.BoxGeometry(len, 1.35, width);
      culvParts.push({ geo: box, pos: [mx, depthY - 0.12, mz], rot: [0, yaw, 0] });
      box.dispose();

      // Depth ticks (-1m, -2m, -3m) along culvert side walls at quarter points
      const tickGeo = new THREE.BoxGeometry(0.18, 0.04, 0.08);
      const rx = -Math.sin(yaw);
      const rz = -Math.cos(yaw);
      [-0.25, 0, 0.25].forEach((f) => {
        [-1.0, -2.0, -3.0].forEach((dy) => {
          tickParts.push({
            geo: tickGeo,
            pos: [mx + Math.cos(yaw) * len * f + rx * (width * 0.52), dy, mz - Math.sin(yaw) * len * f + rz * (width * 0.52)],
            rot: [0, yaw, 0],
          });
        });
      });
      tickGeo.dispose();

      if (addSleeve) {
        vDir.set(bx2 - ax, 0, bz2 - az).normalize();
        quat.setFromUnitVectors(up, vDir);
        eul.setFromQuaternion(quat);
        const cyl = new THREE.CylinderGeometry(1.12, 1.12, len * 0.72, 12, 1, true);
        sleeveParts.push({ geo: cyl, pos: [mx, depthY - 0.1, mz], rot: [eul.x, eul.y, eul.z] });
        cyl.dispose();

        const collar = new THREE.TorusGeometry(1.15, 0.04, 6, 14);
        [-0.3, -0.1, 0.1, 0.3].forEach((f) => {
          sleeveParts.push({
            geo: collar,
            pos: [mx + vDir.x * len * f, depthY - 0.1, mz + vDir.z * len * f],
            rot: [0, yaw + Math.PI / 2, 0],
          });
        });
        collar.dispose();
      }
    };

    addCulvertSpan(dx, dz, vx, vz, 3.3, true);
    addCulvertSpan(vx, vz, wx, wz, 2.9, false);
    addCulvertSpan(wx, wz, -7.4, 82.0, 2.9, false);
    addCulvertSpan(-7.4, 82.0, bx, bz, 3.1, true);

    const culvShell = buildMergedGeometry(culvParts);
    const culvWire = new THREE.EdgesGeometry(culvShell, 28);
    const steelSleeve = buildMergedGeometry(sleeveParts);
    const depthTicks = buildMergedGeometry(tickParts);
    [culvParts, sleeveParts, tickParts].forEach((arr) => arr.forEach((p) => p.geo.dispose()));

    // 7 Solid Bright Color-Coded Cylindrical Underground Pipes strictly spaced apart inside culvert
    const dir1X = vx - dx;
    const dir1Z = vz - dz;
    const len1 = Math.hypot(dir1X, dir1Z) || 1;
    const rx1 = -dir1Z / len1;
    const rz1 = dir1X / len1;

    const pGeos: THREE.BufferGeometry[] = [];
    const pCurves: THREE.CatmullRomCurve3[] = [];
    SUBSURFACE_PIPE_PRODUCTS.forEach((spec) => {
      const py = depthY + spec.depthOffset;
      const off = spec.latOffset;
      const curve = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(dx + rx1 * off * 0.55, 0.85, dz + rz1 * off * 0.55),
          new THREE.Vector3(dx + rx1 * off * 0.72, -0.25, dz + rz1 * off * 0.72),
          new THREE.Vector3(dx + (vx - dx) * 0.14 + rx1 * off, py, dz + (vz - dz) * 0.14 + rz1 * off),
          new THREE.Vector3(vx + rx1 * off * 0.85, py, vz + rz1 * off * 0.85),
          new THREE.Vector3(wx - off * 0.5, py, wz - off * 0.5),
          new THREE.Vector3(-7.4 - off * 0.72, py, 82.0),
          new THREE.Vector3(bx + (7.4 - off * 0.6) * 0.12, -0.25, bz - 1.2 + off * 0.45),
          new THREE.Vector3(bx, 0.85, bz + off * 0.45),
        ],
        false,
        'catmullrom',
        0.16
      );
      pCurves.push(curve);
      pGeos.push(new THREE.TubeGeometry(curve, 110, spec.radius, 8, false));
    });

    const sConc = buildMergedGeometry(pitConc);
    const sSteel = buildMergedGeometry(pitSteel);
    const sYel = buildMergedGeometry(pitYel);
    pitConc.forEach((p) => p.geo.dispose());
    pitSteel.forEach((p) => p.geo.dispose());
    pitYel.forEach((p) => p.geo.dispose());

    return {
      surfacePitConcreteGeo: sConc,
      surfacePitSteelGeo: sSteel,
      surfaceYellowGeo: sYel,
      rowPostCoords: markers,
      culvertShellGeo: culvShell,
      culvertWireGeo: culvWire,
      steelSleeveGeo: steelSleeve,
      depthTicksGeo: depthTicks,
      pipeGeos: pGeos,
      pipeCurves: pCurves,
    };
  }, []);

  const rowPostRef = useRef<THREE.InstancedMesh>(null);
  const pulseChevronRef = useRef<THREE.InstancedMesh>(null);
  const xrayGroupRef = useRef<THREE.Group>(null);
  const scanBarRef = useRef<THREE.Mesh>(null);
  const scanMatRef = useRef<THREE.MeshBasicMaterial>(null);

  useLayoutEffect(() => {
    if (rowPostRef.current) {
      rowPostCoords.forEach(([mx, mz], i) => {
        _dummy.position.set(mx, 0.78, mz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        rowPostRef.current!.setMatrixAt(i, _dummy.matrix);
      });
      rowPostRef.current.instanceMatrix.needsUpdate = true;
      rowPostRef.current.matrixAutoUpdate = false;
    }
  }, [rowPostCoords]);

  const pulseProgressRef = useRef(0);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const store = usePortStore.getState();
    const targetMix = store.pipeXRayActive ? 1.0 : 0.0;
    const prevMix = corridorXRayUniforms.uXRayMix.value;
    const nextMix = THREE.MathUtils.damp(prevMix, targetMix, 7.2, dt);
    corridorXRayUniforms.uXRayMix.value = Math.abs(nextMix - targetMix) < 0.002 ? targetMix : nextMix;
    corridorXRayUniforms.uScanTime.value = state.clock.elapsedTime;
    syncCorridorXRayMaterialFlags(corridorXRayUniforms.uXRayMix.value);

    const visibleNow = store.pipeXRayActive || corridorXRayUniforms.uXRayMix.value > 0.01;
    if (xrayGroupRef.current) {
      xrayGroupRef.current.visible = visibleNow;
    }
    if (!visibleNow) return;

    if (scanBarRef.current) {
      const scanT = 0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 1.15);
      const [dx, , dz] = ZONE3_CROSSING.dropPitPos;
      const [vx, , vz] = ZONE3_CROSSING.ivc01Pos;
      scanBarRef.current.position.set(
        THREE.MathUtils.lerp(dx, vx, scanT),
        -0.95,
        THREE.MathUtils.lerp(dz, vz, scanT)
      );
      scanBarRef.current.rotation.y = -Math.atan2(vz - dz, vx - dx) + Math.PI / 2;
    }
    if (scanMatRef.current) {
      scanMatRef.current.opacity = 0.22 * corridorXRayUniforms.uXRayMix.value;
    }

    if (pulseChevronRef.current) {
      const simDt = store.simPaused ? 0 : dt * store.simSpeed;
      const flowActive =
        tankFarmSim.bpclConnected &&
        tankFarmSim.meterFlowKLHr > 0 &&
        !tankFarmSim.esdActive &&
        !tankFarmSim.stormHold;
      if (flowActive) {
        pulseProgressRef.current = (pulseProgressRef.current + simDt * 0.1) % 1;
      }

      for (let i = 0; i < 35; i++) {
        const pipeIdx = i % pipeCurves.length;
        const spec = SUBSURFACE_PIPE_PRODUCTS[pipeIdx];
        const filterOff = store.pipeXRayFilter !== 'ALL' && store.pipeXRayFilter !== spec.id;
        if (filterOff || !flowActive) {
          _dummy.position.set(0, -40, 0);
          _dummy.scale.setScalar(0.001);
          _dummy.updateMatrix();
          pulseChevronRef.current.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        const curve = pipeCurves[pipeIdx];
        const slotOnPipe = Math.floor(i / pipeCurves.length);
        const u = (pulseProgressRef.current + slotOnPipe * 0.2 + pipeIdx * 0.06) % 1;
        curve.getPointAt(u, _pA);
        curve.getPointAt(Math.min(0.999, u + 0.01), _pB);
        _dir.subVectors(_pB, _pA).normalize();
        _dummy.position.copy(_pA);
        _dummy.lookAt(_pA.x + _dir.x, _pA.y + _dir.y, _pA.z + _dir.z);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        pulseChevronRef.current.setMatrixAt(i, _dummy.matrix);
      }
      pulseChevronRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  const handleOpenXRay = (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    setPipeXRayActive(true);
    flyToPose({ position: [108, 22, -44], target: [86, -1.5, -69] });
  };

  return (
    <group name="Zone3-BPCL-Subsurface-XRay-Corridor">
      {/* Always-Visible Compact Surface Valve Chambers (ZONE3_DROP_PIT, IVC-01, BPCL_RISE_PIT) & ROW Posts */}
      <mesh geometry={surfacePitConcreteGeo} receiveShadow onClick={handleOpenXRay}>
        <meshStandardMaterial color="#94a3b8" roughness={0.84} />
      </mesh>
      <mesh geometry={surfacePitSteelGeo} onClick={handleOpenXRay}>
        <meshStandardMaterial color="#cbd5e1" metalness={0.72} roughness={0.32} />
      </mesh>
      <mesh geometry={surfaceYellowGeo} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#facc15" roughness={0.44} />
      </mesh>
      <instancedMesh ref={rowPostRef} args={[undefined, undefined, rowPostCoords.length]} onClick={handleOpenXRay}>
        <boxGeometry args={[0.13, 0.52, 0.13]} />
        <meshStandardMaterial color="#facc15" roughness={0.45} />
      </instancedMesh>

      {/* Subtle Invisible Clickable Hitboxes strictly over ZONE3_DROP_PIT <-> IVC-01 crossing & chambers */}
      <mesh
        position={[90.2, 0.72, -69.5]}
        rotation={[0, -Math.atan2(ZONE3_CROSSING.ivc01Pos[2] - ZONE3_CROSSING.dropPitPos[2], ZONE3_CROSSING.ivc01Pos[0] - ZONE3_CROSSING.dropPitPos[0]), 0]}
        onClick={handleOpenXRay}
      >
        <boxGeometry args={[28, 1.0, 4.8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Subsurface Blue Holographic X-Ray Scan Cutaway (Strictly visible=false when Pipe X-Ray OFF) */}
      <group ref={xrayGroupRef} visible={false}>
        <mesh geometry={culvertShellGeo} renderOrder={2} raycast={NO_OP_RAYCAST}>
          <meshBasicMaterial
            color="#0c4a6e"
            transparent
            opacity={0.11}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
        <lineSegments geometry={culvertWireGeo} renderOrder={3} raycast={NO_OP_RAYCAST}>
          <lineBasicMaterial color="#38bdf8" transparent opacity={0.72} depthWrite={false} />
        </lineSegments>
        <mesh geometry={steelSleeveGeo} renderOrder={4} raycast={NO_OP_RAYCAST}>
          <meshBasicMaterial
            color="#7dd3fc"
            wireframe
            transparent
            opacity={0.28}
            depthWrite={false}
          />
        </mesh>
        <mesh geometry={depthTicksGeo} renderOrder={5} raycast={NO_OP_RAYCAST}>
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.85} depthWrite={false} />
        </mesh>

        {/* 7 Crisp Solid Bright Color-Coded Underground Pipes (Higher renderOrder so surface cutaway never washes them out) */}
        {SUBSURFACE_PIPE_PRODUCTS.map((spec, idx) => {
          const isSelected = pipeXRayFilter === 'ALL' || pipeXRayFilter === spec.id;
          return (
            <mesh key={spec.id} geometry={pipeGeos[idx]} renderOrder={15} onClick={handleOpenXRay}>
              <meshStandardMaterial
                color={spec.color}
                emissive={spec.color}
                emissiveIntensity={isSelected ? 1.45 : 0.15}
                transparent={!isSelected}
                opacity={isSelected ? 1.0 : 0.25}
                depthWrite={isSelected}
                roughness={0.26}
                metalness={0.62}
              />
            </mesh>
          );
        })}

        {/* Animated Underground Flow-Pulse Chevrons strictly along buried pipes */}
        <instancedMesh ref={pulseChevronRef} args={[undefined, undefined, 35]} renderOrder={16} raycast={NO_OP_RAYCAST}>
          <coneGeometry args={[0.18, 0.44, 8]} />
          <meshBasicMaterial color="#ffffff" toneMapped={false} />
        </instancedMesh>

        {/* Subtle Blue Holographic Trench Scanner Bar + Floating Depth Label */}
        <mesh ref={scanBarRef} renderOrder={6} raycast={NO_OP_RAYCAST}>
          <planeGeometry args={[5.4, 3.6]} />
          <meshBasicMaterial
            ref={scanMatRef}
            color="#38bdf8"
            transparent
            opacity={0.22}
            side={THREE.DoubleSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
        {pipeXRayActive && (
          <mesh position={[90.2, 3.5, -69.5]} rotation={[-0.25, 0, 0]} renderOrder={18} onClick={handleOpenXRay}>
            <planeGeometry args={[11.8, 2.2]} />
            <meshBasicMaterial map={depthBadgeTex} transparent opacity={0.94} />
          </mesh>
        )}
      </group>
    </group>
  );
}
