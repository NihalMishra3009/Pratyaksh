import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  CATEGORY_COLORS,
  localToWorldXZ,
  usePortStore,
  type CargoCategory,
  type VehicleEntity,
} from '../../store/usePortStore';
import { buildMergedGeometry } from '../../utils/geoHelpers';
import {
  getContainerTextureSet,
  getHazardBumperTexture,
} from '../../utils/pbrTextures';
import { CRANE_CYCLE_SPEED, getCranePhaseOffset } from './JNPTGantryCrane3D';
import { SmartGLBModel, usePublicAssetAvailable } from './SmartGLBModel';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

let cachedItvGeos: {
  cabWhite: THREE.BufferGeometry;
  darkChassis: THREE.BufferGeometry;
  bumper: THREE.BufferGeometry;
} | null = null;

function getSharedItvGeos() {
  if (cachedItvGeos) return cachedItvGeos;
  const S = 0.25;
  const cab = new THREE.BoxGeometry(2.08 * S, 1.95 * S, 2.05 * S);
  const cabWhite = buildMergedGeometry([{ geo: cab, pos: [0, 1.85 * S, 3.45 * S] }]);
  cab.dispose();

  const ch = new THREE.BoxGeometry(1.95 * S, 0.35 * S, 3.6 * S);
  const tr = new THREE.BoxGeometry(1.95 * S, 0.24 * S, 6.8 * S);
  const ws = new THREE.BoxGeometry(1.88 * S, 0.92 * S, 0.1 * S);
  const wh = new THREE.CylinderGeometry(0.38 * S, 0.38 * S, 0.28 * S, 8);
  const parts = [
    { geo: ch, pos: [0, 0.55 * S, 2.9 * S] as [number, number, number] },
    { geo: tr, pos: [0, 0.72 * S, -1.55 * S] as [number, number, number] },
    { geo: ws, pos: [0, 2.22 * S, 4.46 * S] as [number, number, number] },
  ];
  const wheelCoords: [number, number][] = [
    [-1.02, 4.0],
    [1.02, 4.0],
    [-1.02, 1.9],
    [1.02, 1.9],
    [-1.02, -3.5],
    [1.02, -3.5],
    [-1.02, -4.4],
    [1.02, -4.4],
  ];
  wheelCoords.forEach(([wx, wz]) => {
    parts.push({ geo: wh, pos: [wx * S, 0.38 * S, wz * S], rot: [0, 0, Math.PI / 2] } as never);
  });
  const darkChassis = buildMergedGeometry(parts);
  ch.dispose();
  tr.dispose();
  ws.dispose();
  wh.dispose();

  const bmp = new THREE.BoxGeometry(2.16 * S, 0.38 * S, 0.22 * S);
  const bumper = buildMergedGeometry([{ geo: bmp, pos: [0, 0.46 * S, 4.54 * S] }]);
  bmp.dispose();

  cachedItvGeos = { cabWhite, darkChassis, bumper };
  return cachedItvGeos;
}

const _posVec = new THREE.Vector3();
const _lookVec = new THREE.Vector3();
const _dirVec = new THREE.Vector3();
const _targetQuat = new THREE.Quaternion();
const _lookMat = new THREE.Matrix4();
const _upVec = new THREE.Vector3(0, 1, 0);
const _obj = new THREE.Object3D();

interface TruckRouteConfig {
  arrivalCurve: THREE.CatmullRomCurve3;
  departCurve: THREE.CatmullRomCurve3;
  cranePos: [number, number];
  craneLook: [number, number];
  isReverse: boolean;
  phaseOffset: number;
}

function InstancedITVFleet({
  vehicles,
  curves,
}: {
  vehicles: VehicleEntity[];
  curves: TruckRouteConfig[];
}) {
  const setSelectedEntity = usePortStore((s) => s.setSelectedEntity);
  const geos = useMemo(() => getSharedItvGeos(), []);
  const hazardTex = useMemo(() => getHazardBumperTexture('itv'), []);
  const cargoPbr = useMemo(() => getContainerTextureSet('tex'), []);

  const cabRef = useRef<THREE.InstancedMesh>(null);
  const chassisRef = useRef<THREE.InstancedMesh>(null);
  const bumperRef = useRef<THREE.InstancedMesh>(null);
  const cargoRef = useRef<THREE.InstancedMesh>(null);

  const smoothQuats = useRef<THREE.Quaternion[]>([]);
  if (smoothQuats.current.length !== vehicles.length) {
    smoothQuats.current = vehicles.map(() => new THREE.Quaternion());
  }

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;

    for (let i = 0; i < vehicles.length; i++) {
      const cfg = curves[i];
      if (!cfg) continue;

      const cycle = ((t * CRANE_CYCLE_SPEED + cfg.phaseOffset) % 1 + 1) % 1;
      let hasContainer = false;

      if (!cfg.isReverse) {
        if (cycle < 0.42) {
          const u = smoothstep(0, 1, cycle / 0.42);
          cfg.arrivalCurve.getPointAt(u, _posVec);
          cfg.arrivalCurve.getPointAt(Math.min(1, u + 0.01), _lookVec);
          hasContainer = false;
        } else if (cycle < 0.70) {
          _posVec.set(cfg.cranePos[0], 0.48, cfg.cranePos[1]);
          _lookVec.set(cfg.craneLook[0], 0.48, cfg.craneLook[1]);
          hasContainer = cycle >= 0.65;
        } else {
          const u = smoothstep(0, 1, (cycle - 0.70) / 0.30);
          cfg.departCurve.getPointAt(u, _posVec);
          cfg.departCurve.getPointAt(Math.min(1, u + 0.01), _lookVec);
          hasContainer = u < 0.92;
        }
      } else {
        if (cycle < 0.32) {
          const u = smoothstep(0, 1, cycle / 0.32);
          cfg.arrivalCurve.getPointAt(u, _posVec);
          cfg.arrivalCurve.getPointAt(Math.min(1, u + 0.01), _lookVec);
          hasContainer = u > 0.08;
        } else if (cycle < 0.60) {
          _posVec.set(cfg.cranePos[0], 0.48, cfg.cranePos[1]);
          _lookVec.set(cfg.craneLook[0], 0.48, cfg.craneLook[1]);
          hasContainer = cycle < 0.50;
        } else {
          const u = smoothstep(0, 1, (cycle - 0.60) / 0.40);
          cfg.departCurve.getPointAt(u, _posVec);
          cfg.departCurve.getPointAt(Math.min(1, u + 0.01), _lookVec);
          hasContainer = false;
        }
      }

      if (_posVec.distanceToSquared(_lookVec) > 0.0001) {
        _lookMat.lookAt(_lookVec, _posVec, _upVec);
        _targetQuat.setFromRotationMatrix(_lookMat);
        smoothQuats.current[i].slerp(_targetQuat, Math.min(1, dt * 8));
      }

      _obj.position.copy(_posVec);
      _obj.quaternion.copy(smoothQuats.current[i]);
      _obj.scale.setScalar(1);
      _obj.updateMatrix();

      cabRef.current?.setMatrixAt(i, _obj.matrix);
      chassisRef.current?.setMatrixAt(i, _obj.matrix);
      bumperRef.current?.setMatrixAt(i, _obj.matrix);

      // Cargo container sits flush at local (0, 0.42, -0.39)
      _dirVec.set(0, 0.42, -0.39).applyQuaternion(_obj.quaternion).add(_obj.position);
      _obj.position.copy(_dirVec);
      _obj.scale.setScalar(hasContainer ? 1 : 0);
      _obj.updateMatrix();
      cargoRef.current?.setMatrixAt(i, _obj.matrix);
    }

    if (cabRef.current) cabRef.current.instanceMatrix.needsUpdate = true;
    if (chassisRef.current) chassisRef.current.instanceMatrix.needsUpdate = true;
    if (bumperRef.current) bumperRef.current.instanceMatrix.needsUpdate = true;
    if (cargoRef.current) cargoRef.current.instanceMatrix.needsUpdate = true;
  });

  const handleClick = (e: { stopPropagation: () => void; instanceId?: number }) => {
    e.stopPropagation();
    if (e.instanceId !== undefined && vehicles[e.instanceId]) {
      setSelectedEntity({ kind: 'vehicle', id: vehicles[e.instanceId].id });
    }
  };

  return (
    <group>
      <instancedMesh ref={cabRef} geometry={geos.cabWhite} args={[undefined, undefined, vehicles.length]} castShadow receiveShadow onClick={handleClick}>
        <meshStandardMaterial color="#F1F5F9" roughness={0.38} metalness={0.18} />
      </instancedMesh>
      <instancedMesh ref={chassisRef} geometry={geos.darkChassis} args={[undefined, undefined, vehicles.length]} castShadow onClick={handleClick}>
        <meshStandardMaterial color="#1E293B" roughness={0.65} metalness={0.45} />
      </instancedMesh>
      <instancedMesh ref={bumperRef} geometry={geos.bumper} args={[undefined, undefined, vehicles.length]} onClick={handleClick}>
        <meshStandardMaterial map={hazardTex} roughness={0.48} />
      </instancedMesh>
      <instancedMesh ref={cargoRef} args={[undefined, undefined, vehicles.length]} castShadow receiveShadow onClick={handleClick}>
        <boxGeometry args={[0.52, 0.40, 1.38]} />
        <meshStandardMaterial
          map={cargoPbr.map}
          bumpMap={cargoPbr.bumpMap}
          bumpScale={0.14}
          roughnessMap={cargoPbr.roughnessMap}
          roughness={0.6}
          metalness={0.25}
        />
      </instancedMesh>
    </group>
  );
}

interface RouteSplineDef {
  category: CargoCategory;
  color: string;
  curve: THREE.CatmullRomCurve3;
}

export function PortFleet3D() {
  const vehicles = usePortStore((s) => s.vehicles);
  const cranes = usePortStore((s) => s.cranes);
  const docks = usePortStore((s) => s.docks);
  const showVehicles = usePortStore((s) => s.layers.vehicles);
  const showSplines = usePortStore((s) => s.layers.splines);
  const setSelectedEntity = usePortStore((s) => s.setSelectedEntity);
  const hasTruckGlb = usePublicAssetAvailable('/assets/models/itv_truck.glb');

  const workerVestRef = useRef<THREE.InstancedMesh>(null);
  const workerHeadRef = useRef<THREE.InstancedMesh>(null);

  const workers = useMemo(
    () => [
      { pos: [-11, 0.48, -72] as [number, number, number] },
      { pos: [-66, 0.48, 10] as [number, number, number] },
      { pos: [-26, 0.48, -36] as [number, number, number] },
      { pos: [-2, 0.12, 24] as [number, number, number] },
      { pos: [41, 0.12, 42] as [number, number, number] },
      { pos: [55, 0.12, 46] as [number, number, number] },
    ],
    []
  );

  useEffect(() => {
    const dummy = new THREE.Object3D();
    if (workerVestRef.current && workerHeadRef.current) {
      workers.forEach((w, i) => {
        dummy.position.set(w.pos[0], w.pos[1] + 0.22, w.pos[2]);
        dummy.updateMatrix();
        workerVestRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(w.pos[0], w.pos[1] + 0.42, w.pos[2]);
        dummy.updateMatrix();
        workerHeadRef.current!.setMatrixAt(i, dummy.matrix);
      });
      workerVestRef.current.instanceMatrix.needsUpdate = true;
      workerHeadRef.current.instanceMatrix.needsUpdate = true;
      workerVestRef.current.matrixAutoUpdate = false;
      workerHeadRef.current.matrixAutoUpdate = false;
    }
  }, [workers]);

  // Glowing category-colored ground logistics splines crossing the white concrete bridges onto mainland yards/warehouses/rail
  const routeDefs: RouteSplineDef[] = useMemo(
    () => [
      {
        category: 'General Dry',
        color: CATEGORY_COLORS['General Dry'],
        curve: new THREE.CatmullRomCurve3([
          new THREE.Vector3(-14, 0.55, -74),
          new THREE.Vector3(10, 0.45, -64),
          new THREE.Vector3(12, 0.14, -22),
          new THREE.Vector3(-6, 0.14, 18),
        ]),
      },
      {
        category: 'Reefer / Cold-Chain',
        color: CATEGORY_COLORS['Reefer / Cold-Chain'],
        curve: new THREE.CatmullRomCurve3([
          new THREE.Vector3(-68, 0.55, 8),
          new THREE.Vector3(-32, 0.45, 34),
          new THREE.Vector3(18, 0.14, 42),
          new THREE.Vector3(42, 0.14, 42),
        ]),
      },
      {
        category: 'High-Value Electronics',
        color: CATEGORY_COLORS['High-Value Electronics'],
        curve: new THREE.CatmullRomCurve3([
          new THREE.Vector3(12, 0.55, -130),
          new THREE.Vector3(24, 0.45, -96),
          new THREE.Vector3(32, 0.14, -40),
          new THREE.Vector3(42, 0.14, 14),
        ]),
      },
      {
        category: 'Export / Import CFS',
        color: CATEGORY_COLORS['Export / Import CFS'],
        curve: new THREE.CatmullRomCurve3([
          new THREE.Vector3(-16, 0.14, 18),
          new THREE.Vector3(24, 0.14, 8),
          new THREE.Vector3(42, 0.14, -14),
        ]),
      },
      {
        category: 'Hazardous / Chemical',
        color: CATEGORY_COLORS['Hazardous / Chemical'],
        curve: new THREE.CatmullRomCurve3([
          new THREE.Vector3(-29, 0.55, -39),
          new THREE.Vector3(-8, 0.45, -28),
          new THREE.Vector3(28, 0.14, -42),
          new THREE.Vector3(42, 0.14, -42),
        ]),
      },
      {
        category: 'General Customs LCL',
        color: CATEGORY_COLORS['General Customs LCL'],
        curve: new THREE.CatmullRomCurve3([
          new THREE.Vector3(-49, 0.55, -13),
          new THREE.Vector3(-26, 0.45, 8),
          new THREE.Vector3(26, 0.14, -68),
          new THREE.Vector3(42, 0.14, -70),
        ]),
      },
      {
        category: 'Inland Rail Express',
        color: CATEGORY_COLORS['Inland Rail Express'],
        curve: new THREE.CatmullRomCurve3([
          new THREE.Vector3(-14, 0.55, -74),
          new THREE.Vector3(10, 0.45, -64),
          new THREE.Vector3(28, 0.14, 34),
          new THREE.Vector3(56, 0.14, 42),
          new THREE.Vector3(74, 0.14, 18),
        ]),
      },
    ],
    []
  );

  const splineRefs = useRef<THREE.MeshStandardMaterial[]>([]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const storeState = usePortStore.getState();
    const isFlashing = Date.now() < storeState.highlightFlashUntil;
    const railPriority = storeState.whatIf.railPriority;
    const activeHighlight = storeState.activeCategoryHighlight;

    for (let idx = 0; idx < routeDefs.length; idx++) {
      const mat = splineRefs.current[idx];
      if (!mat) continue;
      const def = routeDefs[idx];
      const isRail = railPriority && def.category === 'Inland Rail Express';
      const isSelected = def.category === activeHighlight || isRail || idx < 4;
      const pulse = 0.5 + 0.5 * Math.sin(t * (isSelected ? 4.8 : 2.0) + idx);

      mat.emissiveIntensity =
        isFlashing && def.category === activeHighlight
          ? 2.6 + pulse * 1.0
          : isSelected
            ? 1.55 + pulse * 0.75
            : 0.55;
      mat.opacity = isSelected ? 0.85 : 0.28;
    }
  });

  const vehicleCurves: TruckRouteConfig[] = useMemo(() => {
    const destLookup: Record<string, [number, number]> = {
      'BLOCK-B': [-6, 18],
      'WH-01': [41, 42],
      'WH-02': [41, 14],
      'WH-03': [41, -14],
      'WH-04': [41, -42],
      'WH-05': [41, -70],
      RAIL: [56, 42],
    };
    return vehicles.map((v) => {
      const crane = cranes.find((c) => c.code === v.assignedCrane) || cranes[0];
      const dock = docks.find((d) => d.id === crane.dockId) || docks[0];
      const destPos = destLookup[v.destination] || [-6, 18];

      // Wait spot directly under crane portal, heading along quay
      const cranePos: [number, number] = [crane.x, crane.z];
      const craneLook = localToWorldXZ(crane.x, crane.z, crane.rotY, 0, 5);
      const bridgeMid: [number, number] = [(crane.x + dock.bridgeExit[0]) * 0.5, (crane.z + dock.bridgeExit[1]) * 0.5];

      const departCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(cranePos[0], 0.48, cranePos[1]),
        new THREE.Vector3(bridgeMid[0], 0.5, bridgeMid[1]),
        new THREE.Vector3(dock.bridgeExit[0], 0.14, dock.bridgeExit[1]),
        new THREE.Vector3(24, 0.08, (dock.bridgeExit[1] + destPos[1]) * 0.5),
        new THREE.Vector3(destPos[0], 0.08, destPos[1]),
      ]);
      const arrivalCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(destPos[0], 0.08, destPos[1]),
        new THREE.Vector3(20, 0.08, destPos[1]),
        new THREE.Vector3(dock.bridgeExit[0], 0.14, dock.bridgeExit[1]),
        new THREE.Vector3(bridgeMid[0], 0.5, bridgeMid[1]),
        new THREE.Vector3(cranePos[0], 0.48, cranePos[1]),
      ]);

      return {
        arrivalCurve,
        departCurve,
        cranePos,
        craneLook,
        isReverse: v.assignedCrane === 'STS-03',
        phaseOffset: getCranePhaseOffset(v.assignedCrane),
      };
    });
  }, [vehicles, cranes, docks]);

  return (
    <group name="Zone4-GISBridgeFleetAndSplines">
      <instancedMesh ref={workerVestRef} args={[undefined, undefined, workers.length]}>
        <boxGeometry args={[0.16, 0.24, 0.12]} />
        <meshStandardMaterial color="#C8F724" roughness={0.55} />
      </instancedMesh>
      <instancedMesh ref={workerHeadRef} args={[undefined, undefined, workers.length]}>
        <sphereGeometry args={[0.07, 8, 8]} />
        <meshStandardMaterial color="#F8FAFC" roughness={0.35} />
      </instancedMesh>

      {showVehicles &&
        (hasTruckGlb ? (
          vehicles.map((v, idx) => (
            <group
              key={v.id}
              position={[vehicleCurves[idx].cranePos[0], 0.48, vehicleCurves[idx].cranePos[1]]}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedEntity({ kind: 'vehicle', id: v.id });
              }}
            >
              <SmartGLBModel fileName="itv_truck.glb" targetSize={[0.55, 0.75, 2.5]} fallback={null} />
            </group>
          ))
        ) : (
          <InstancedITVFleet vehicles={vehicles} curves={vehicleCurves} />
        ))}

      {showSplines &&
        routeDefs.map((def, idx) => (
          <mesh key={def.category}>
            <tubeGeometry args={[def.curve, 36, 0.14, 6, false]} />
            <meshStandardMaterial
              ref={(el) => {
                if (el) splineRefs.current[idx] = el;
              }}
              color={def.color}
              emissive={def.color}
              emissiveIntensity={1.6}
              toneMapped={false}
              transparent
              opacity={0.7}
              roughness={0.2}
            />
          </mesh>
        ))}
    </group>
  );
}
