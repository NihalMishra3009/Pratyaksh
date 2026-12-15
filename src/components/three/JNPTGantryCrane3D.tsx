import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { localToWorldXZ, usePortStore, type CraneEntity } from '../../store/usePortStore';
import { buildMergedGeometry, type GeometryPart } from '../../utils/geoHelpers';
import {
  getContainerTextureSet,
  getJnptCraneSignTexture,
  getSafetyCurbTextures,
  type ContainerBrand,
} from '../../utils/pbrTextures';
import { SmartGLBModel, usePublicAssetAvailable } from './SmartGLBModel';

const JNPT_BLUE = '#15549A';
const BOGIE_ORANGE = '#D95D1E';
const CRANE_CARGO_BRANDS: ContainerBrand[] = ['tex', 'maersk', 'cmacgm', 'msc', 'hapag', 'one'];

export const CRANE_CYCLE_SPEED = 0.085;
export function getCranePhaseOffset(craneCode: string): number {
  const num = parseInt(craneCode.replace('STS-', ''), 10) || 1;
  return (num - 1) * 0.17;
}

function easeCos(p: number): number {
  return 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, p)));
}

// GIS Scale (1 unit = 10m): ASSUMED ~75m STS Crane apex (7.8u tall), 3.4u portal span, 11.5u boom
const CRANE_BASE_Y = 0.48;

let cachedCraneGeos: {
  blueFrame: THREE.BufferGeometry;
  orangeParts: THREE.BufferGeometry;
  darkParts: THREE.BufferGeometry;
  whiteHouse: THREE.BufferGeometry;
  trolleyCab: THREE.BufferGeometry;
  cables: THREE.BufferGeometry;
} | null = null;

function makeBeamPart(start: [number, number, number], end: [number, number, number], radius: number): GeometryPart {
  const s = new THREE.Vector3(...start);
  const e = new THREE.Vector3(...end);
  const dir = new THREE.Vector3().subVectors(e, s);
  const len = dir.length();
  const mid = new THREE.Vector3().addVectors(s, e).multiplyScalar(0.5);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return {
    geo: new THREE.CylinderGeometry(radius, radius, len, 6),
    pos: [mid.x, mid.y, mid.z],
    quat,
  };
}

function getSharedCraneGeos() {
  if (cachedCraneGeos) return cachedCraneGeos;

  const S = 0.24; // true-to-scale 78m crane proportions for 1u=10m
  const legXs = [-6 * S, 6 * S];
  const legZs = [-5.4 * S, 5.4 * S];
  const blueParts: GeometryPart[] = [];

  const legGeo = new THREE.CylinderGeometry(0.14, 0.21, 25 * S, 4);
  legXs.forEach((lx) =>
    legZs.forEach((lz) => blueParts.push({ geo: legGeo, pos: [lx, 13.2 * S, lz], rot: [0, Math.PI / 4, 0] }))
  );

  legXs.forEach((lx) => {
    blueParts.push(makeBeamPart([lx, 12.6 * S, -5.4 * S], [lx, 23 * S, 5.4 * S], 0.055));
    blueParts.push(makeBeamPart([lx, 12.6 * S, 5.4 * S], [lx, 23 * S, -5.4 * S], 0.055));
    blueParts.push(makeBeamPart([lx, 2.2 * S, -5.4 * S], [lx, 11.8 * S, 5.4 * S], 0.04));
    blueParts.push(makeBeamPart([lx, 2.2 * S, 5.4 * S], [lx, 11.8 * S, -5.4 * S], 0.04));
  });

  legZs.forEach((lz) => {
    blueParts.push(makeBeamPart([-6 * S, 12.5 * S, lz], [6 * S, 23.5 * S, lz], 0.065));
    blueParts.push(makeBeamPart([-6 * S, 23.5 * S, lz], [6 * S, 12.5 * S, lz], 0.055));
    blueParts.push(makeBeamPart([-6 * S, 25.2 * S, lz], [-1.5 * S, 38.2 * S, lz * 0.72], 0.07));
    blueParts.push(makeBeamPart([6 * S, 25.2 * S, lz], [-1.5 * S, 38.2 * S, lz * 0.72], 0.07));
  });

  const upperBeam = new THREE.BoxGeometry(13.6 * S, 3.6 * S, 11.9 * S);
  const lowerBeam = new THREE.BoxGeometry(12.8 * S, 2.2 * S, 11.4 * S);
  const boomGirder = new THREE.BoxGeometry(42 * S, 1.35 * S, 0.85 * S);
  const boomTie = new THREE.BoxGeometry(0.5 * S, 0.8 * S, 5.2 * S);
  const apexGeo = new THREE.BoxGeometry(1.4 * S, 1.4 * S, 8.2 * S);
  blueParts.push({ geo: upperBeam, pos: [0, 23.2 * S, 0] });
  blueParts.push({ geo: lowerBeam, pos: [0, 12.5 * S, 0] });
  blueParts.push({ geo: boomGirder, pos: [-7 * S, 25 * S, -2.5 * S] });
  blueParts.push({ geo: boomGirder, pos: [-7 * S, 25 * S, 2.5 * S] });
  [-18, -12, -6, 0, 6, 12, 18].forEach((bx) => blueParts.push({ geo: boomTie, pos: [(-7 + bx) * S, 25.25 * S, 0] }));
  blueParts.push({ geo: apexGeo, pos: [-1.5 * S, 38.4 * S, 0] });

  const blueFrame = buildMergedGeometry(blueParts);
  blueParts.forEach((p) => p.geo.dispose());

  const bogieGeo = new THREE.BoxGeometry(1.42 * S, 0.96 * S, 13.8 * S);
  const tipGeo = new THREE.BoxGeometry(1.4 * S, 1.5 * S, 5.4 * S);
  const orangeParts = buildMergedGeometry([
    { geo: bogieGeo, pos: [-6 * S, 0.78 * S, 0] },
    { geo: bogieGeo, pos: [6 * S, 0.78 * S, 0] },
    { geo: tipGeo, pos: [-27.6 * S, 25.1 * S, 0] },
  ]);
  bogieGeo.dispose();
  tipGeo.dispose();

  const drumGeo = new THREE.CylinderGeometry(1.45 * S, 1.45 * S, 0.7 * S, 12);
  const darkList: GeometryPart[] = [
    { geo: drumGeo, pos: [-6.85 * S, 5.2 * S, 0], rot: [0, 0, Math.PI / 2] },
  ];
  [-3.6 * S, 3.6 * S].forEach((cz) => {
    darkList.push(makeBeamPart([-1.5 * S, 38.4 * S, cz], [-26.5 * S, 25.5 * S, cz * 0.7], 0.025));
    darkList.push(makeBeamPart([-1.5 * S, 38.4 * S, cz], [-15.5 * S, 25.5 * S, cz * 0.7], 0.025));
    darkList.push(makeBeamPart([-1.5 * S, 38.4 * S, cz], [12.5 * S, 25.5 * S, cz * 0.7], 0.025));
  });
  const darkParts = buildMergedGeometry(darkList);
  darkList.forEach((p) => p.geo.dispose());

  const whiteHouse = new THREE.BoxGeometry(6.4 * S, 3.2 * S, 5.8 * S);
  const trGeo = new THREE.BoxGeometry(3.8 * S, 0.9 * S, 5.4 * S);
  const cabGeo = new THREE.BoxGeometry(2.1 * S, 1.75 * S, 1.65 * S);
  const trolleyCab = buildMergedGeometry([
    { geo: trGeo, pos: [0, 0, 0] },
    { geo: cabGeo, pos: [0.4 * S, -1.25 * S, 1.85 * S] },
  ]);
  trGeo.dispose();
  cabGeo.dispose();

  const cGeo = new THREE.CylinderGeometry(0.022, 0.022, 1, 5);
  const cables = buildMergedGeometry([
    { geo: cGeo, pos: [-1.05 * S, 0, -2.25 * S] },
    { geo: cGeo, pos: [1.05 * S, 0, -2.25 * S] },
    { geo: cGeo, pos: [-1.05 * S, 0, 2.25 * S] },
    { geo: cGeo, pos: [1.05 * S, 0, 2.25 * S] },
  ]);
  cGeo.dispose();

  cachedCraneGeos = { blueFrame, orangeParts, darkParts, whiteHouse, trolleyCab, cables };
  return cachedCraneGeos;
}

const _scratchObj = new THREE.Object3D();
const _ledColor = new THREE.Color();

function InstancedProceduralCranes({ cranes }: { cranes: CraneEntity[] }) {
  const setSelectedEntity = usePortStore((s) => s.setSelectedEntity);
  const geos = useMemo(() => getSharedCraneGeos(), []);
  const upperSignTex = useMemo(() => getJnptCraneSignTexture(), []);
  const curbPbr = useMemo(() => getSafetyCurbTextures(4), []);
  const cargoPbr = useMemo(() => getContainerTextureSet(CRANE_CARGO_BRANDS[0]), []);

  const blueRef = useRef<THREE.InstancedMesh>(null);
  const orangeRef = useRef<THREE.InstancedMesh>(null);
  const darkRef = useRef<THREE.InstancedMesh>(null);
  const whiteRef = useRef<THREE.InstancedMesh>(null);
  const signFrontRef = useRef<THREE.InstancedMesh>(null);
  const signBackRef = useRef<THREE.InstancedMesh>(null);

  const trolleyRef = useRef<THREE.InstancedMesh>(null);
  const cablesRef = useRef<THREE.InstancedMesh>(null);
  const spreaderRef = useRef<THREE.InstancedMesh>(null);
  const boxRef = useRef<THREE.InstancedMesh>(null);
  const ledRef = useRef<THREE.InstancedMesh>(null);

  const count = cranes.length;
  const S = 0.24;

  useEffect(() => {
    const dummy = new THREE.Object3D();
    cranes.forEach((crane, i) => {
      const sc = crane.sizeClass === 'SMALL' ? 0.76 : 1.0;

      dummy.position.set(crane.x, CRANE_BASE_Y, crane.z);
      dummy.rotation.set(0, crane.rotY, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      blueRef.current?.setMatrixAt(i, dummy.matrix);
      orangeRef.current?.setMatrixAt(i, dummy.matrix);
      darkRef.current?.setMatrixAt(i, dummy.matrix);

      const [wx, wz] = localToWorldXZ(crane.x, crane.z, crane.rotY, 4.5 * S * sc, 0);
      dummy.position.set(wx, CRANE_BASE_Y + 27.2 * S * sc, wz);
      dummy.updateMatrix();
      whiteRef.current?.setMatrixAt(i, dummy.matrix);

      const [sfx, sfz] = localToWorldXZ(crane.x, crane.z, crane.rotY, 0, 5.98 * S * sc);
      dummy.position.set(sfx, CRANE_BASE_Y + 23.2 * S * sc, sfz);
      dummy.rotation.set(0, crane.rotY, 0);
      dummy.updateMatrix();
      signFrontRef.current?.setMatrixAt(i, dummy.matrix);

      const [sbx, sbz] = localToWorldXZ(crane.x, crane.z, crane.rotY, 0, -5.98 * S * sc);
      dummy.position.set(sbx, CRANE_BASE_Y + 23.2 * S * sc, sbz);
      dummy.rotation.set(0, crane.rotY + Math.PI, 0);
      dummy.updateMatrix();
      signBackRef.current?.setMatrixAt(i, dummy.matrix);
    });

    [blueRef, orangeRef, darkRef, whiteRef, signFrontRef, signBackRef].forEach((r) => {
      if (r.current) {
        r.current.instanceMatrix.needsUpdate = true;
        r.current.matrixAutoUpdate = false;
      }
    });
  }, [cranes]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const latestCranes = usePortStore.getState().cranes;

    for (let i = 0; i < latestCranes.length; i++) {
      const crane = latestCranes[i];
      const sc = crane.sizeClass === 'SMALL' ? 0.76 : 1.0;
      const isMaint = crane.status === 'MAINTENANCE';
      const isStandby = crane.status === 'STANDBY';
      const isReverseUpload = crane.code === 'STS-03';
      const phaseOffset = getCranePhaseOffset(crane.code);

      let trolleyLocalX = -17.5 * S;
      let dropDist = 6.2 * S;
      let carrying = false;
      let lockGreen = false;
      let swayZ = 0;

      if (isMaint || isStandby) {
        trolleyLocalX = -1.5 * S;
        dropDist = 7.5 * S;
      } else {
        const cycle = ((t * CRANE_CYCLE_SPEED + phaseOffset) % 1 + 1) % 1;
        if (!isReverseUpload) {
          if (cycle < 0.14) {
            trolleyLocalX = -17.5 * S;
            dropDist = (6.2 + easeCos(cycle / 0.14) * 7.6) * S;
          } else if (cycle < 0.22) {
            trolleyLocalX = -17.5 * S;
            dropDist = 13.8 * S;
            carrying = cycle > 0.18;
            lockGreen = true;
          } else if (cycle < 0.36) {
            trolleyLocalX = -17.5 * S;
            dropDist = (13.8 - easeCos((cycle - 0.22) / 0.14) * 8.3) * S;
            carrying = true;
          } else if (cycle < 0.54) {
            const p = easeCos((cycle - 0.36) / 0.18);
            trolleyLocalX = (-17.5 + p * 17.5) * S;
            dropDist = 5.5 * S;
            carrying = true;
            swayZ = Math.sin(p * Math.PI) * 0.025;
          } else if (cycle < 0.68) {
            trolleyLocalX = 0;
            dropDist = (5.5 + easeCos((cycle - 0.54) / 0.14) * 15.4) * S;
            carrying = cycle < 0.65;
            lockGreen = cycle >= 0.62;
          } else if (cycle < 0.80) {
            trolleyLocalX = 0;
            dropDist = (20.9 - easeCos((cycle - 0.68) / 0.12) * 14.7) * S;
          } else {
            trolleyLocalX = -easeCos((cycle - 0.80) / 0.20) * 17.5 * S;
            dropDist = 6.2 * S;
          }
        } else {
          if (cycle < 0.32) {
            trolleyLocalX = 0;
            dropDist = 6.2 * S;
          } else if (cycle < 0.46) {
            trolleyLocalX = 0;
            dropDist = (6.2 + easeCos((cycle - 0.32) / 0.14) * 14.7) * S;
          } else if (cycle < 0.54) {
            trolleyLocalX = 0;
            dropDist = 20.9 * S;
            carrying = cycle > 0.50;
            lockGreen = true;
          } else if (cycle < 0.66) {
            trolleyLocalX = 0;
            dropDist = (20.9 - easeCos((cycle - 0.54) / 0.12) * 15.4) * S;
            carrying = true;
          } else if (cycle < 0.80) {
            const p = easeCos((cycle - 0.66) / 0.14);
            trolleyLocalX = -p * 17.5 * S;
            dropDist = 5.5 * S;
            carrying = true;
            swayZ = Math.sin(p * Math.PI) * -0.025;
          } else if (cycle < 0.92) {
            const p = (cycle - 0.80) / 0.12;
            trolleyLocalX = -17.5 * S;
            dropDist = (5.5 + Math.sin(p * Math.PI) * 8.3) * S;
            carrying = p < 0.5;
          } else {
            trolleyLocalX = (-17.5 + easeCos((cycle - 0.92) / 0.08) * 17.5) * S;
            dropDist = 6.2 * S;
          }
        }
      }

      const [worldTX, worldTZ] = localToWorldXZ(crane.x, crane.z, crane.rotY, trolleyLocalX * sc, 0);
      const worldTY = CRANE_BASE_Y + 24.4 * S * sc;

      _scratchObj.position.set(worldTX, worldTY, worldTZ);
      _scratchObj.rotation.set(0, crane.rotY, 0);
      _scratchObj.scale.setScalar(sc);
      _scratchObj.updateMatrix();
      trolleyRef.current?.setMatrixAt(i, _scratchObj.matrix);

      _scratchObj.position.set(worldTX, worldTY - (dropDist * sc) / 2, worldTZ);
      _scratchObj.rotation.set(0, crane.rotY, swayZ);
      _scratchObj.scale.set(sc, dropDist * sc, sc);
      _scratchObj.updateMatrix();
      cablesRef.current?.setMatrixAt(i, _scratchObj.matrix);

      const spY = worldTY - dropDist * sc;
      _scratchObj.position.set(worldTX, spY, worldTZ);
      _scratchObj.rotation.set(0, crane.rotY, swayZ);
      _scratchObj.scale.setScalar(sc);
      _scratchObj.updateMatrix();
      spreaderRef.current?.setMatrixAt(i, _scratchObj.matrix);

      _scratchObj.position.set(worldTX, spY + 0.12 * sc, worldTZ);
      _scratchObj.rotation.set(0, crane.rotY, 0);
      _scratchObj.scale.setScalar(sc);
      _scratchObj.updateMatrix();
      ledRef.current?.setMatrixAt(i, _scratchObj.matrix);
      _ledColor.set(isMaint ? '#F59E0B' : lockGreen ? '#22C55E' : '#38BDF8');
      ledRef.current?.setColorAt(i, _ledColor);

      _scratchObj.position.set(worldTX, spY - 0.28 * sc, worldTZ);
      _scratchObj.rotation.set(0, crane.rotY, swayZ);
      _scratchObj.scale.setScalar(carrying ? sc : 0);
      _scratchObj.updateMatrix();
      boxRef.current?.setMatrixAt(i, _scratchObj.matrix);
    }

    if (trolleyRef.current) trolleyRef.current.instanceMatrix.needsUpdate = true;
    if (cablesRef.current) cablesRef.current.instanceMatrix.needsUpdate = true;
    if (spreaderRef.current) spreaderRef.current.instanceMatrix.needsUpdate = true;
    if (boxRef.current) boxRef.current.instanceMatrix.needsUpdate = true;
    if (ledRef.current) {
      ledRef.current.instanceMatrix.needsUpdate = true;
      if (ledRef.current.instanceColor) ledRef.current.instanceColor.needsUpdate = true;
    }
  });

  const handleClick = (e: { stopPropagation: () => void; instanceId?: number }) => {
    e.stopPropagation();
    if (e.instanceId !== undefined && cranes[e.instanceId]) {
      setSelectedEntity({ kind: 'crane', id: cranes[e.instanceId].id });
    }
  };

  return (
    <group>
      <instancedMesh ref={blueRef} geometry={geos.blueFrame} args={[undefined, undefined, count]} castShadow receiveShadow onClick={handleClick}>
        <meshStandardMaterial color={JNPT_BLUE} roughness={0.44} metalness={0.55} />
      </instancedMesh>
      <instancedMesh ref={orangeRef} geometry={geos.orangeParts} args={[undefined, undefined, count]} castShadow receiveShadow onClick={handleClick}>
        <meshStandardMaterial color={BOGIE_ORANGE} roughness={0.48} metalness={0.45} />
      </instancedMesh>
      <instancedMesh ref={darkRef} geometry={geos.darkParts} args={[undefined, undefined, count]} onClick={handleClick}>
        <meshStandardMaterial color="#1E293B" roughness={0.55} metalness={0.7} />
      </instancedMesh>
      <instancedMesh ref={whiteRef} geometry={geos.whiteHouse} args={[undefined, undefined, count]} castShadow onClick={handleClick}>
        <meshStandardMaterial color="#E5E9F0" roughness={0.5} metalness={0.2} />
      </instancedMesh>
      <instancedMesh ref={signFrontRef} args={[undefined, undefined, count]}>
        <planeGeometry args={[12.8 * S, 3.2 * S]} />
        <meshStandardMaterial map={upperSignTex} roughness={0.38} />
      </instancedMesh>
      <instancedMesh ref={signBackRef} args={[undefined, undefined, count]}>
        <planeGeometry args={[12.8 * S, 3.2 * S]} />
        <meshStandardMaterial map={upperSignTex} roughness={0.38} />
      </instancedMesh>

      <instancedMesh ref={trolleyRef} geometry={geos.trolleyCab} args={[undefined, undefined, count]} castShadow>
        <meshStandardMaterial color="#F4B400" roughness={0.45} metalness={0.45} />
      </instancedMesh>
      <instancedMesh ref={cablesRef} geometry={geos.cables} args={[undefined, undefined, count]}>
        <meshStandardMaterial color="#1E293B" metalness={0.85} roughness={0.3} />
      </instancedMesh>
      <instancedMesh ref={spreaderRef} args={[undefined, undefined, count]} castShadow>
        <boxGeometry args={[0.62, 0.16, 1.52]} />
        <meshStandardMaterial map={curbPbr.map} roughness={0.45} metalness={0.45} />
      </instancedMesh>
      <instancedMesh ref={ledRef} args={[undefined, undefined, count]}>
        <sphereGeometry args={[0.09, 8, 8]} />
        <meshStandardMaterial color="#FFFFFF" emissive="#22C55E" emissiveIntensity={1.8} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={boxRef} args={[undefined, undefined, count]} castShadow receiveShadow>
        <boxGeometry args={[0.56, 0.42, 1.38]} />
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

export function JNPTGantryCrane3D() {
  const cranes = usePortStore((s) => s.cranes);
  const showCranes = usePortStore((s) => s.layers.cranes);
  const setSelectedEntity = usePortStore((s) => s.setSelectedEntity);
  const hasGlb = usePublicAssetAvailable('/assets/models/sts_crane.glb');

  if (!showCranes) return null;

  return (
    <group name="Zone3-GISAlignedSTSCranes">
      {hasGlb ? (
        cranes.map((crane) => {
          const isCompact = crane.sizeClass === 'SMALL';
          return (
            <group
              key={crane.id}
              position={[crane.x, CRANE_BASE_Y, crane.z]}
              rotation={[0, crane.rotY, 0]}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedEntity({ kind: 'crane', id: crane.id });
              }}
            >
              <SmartGLBModel
                fileName="sts_crane.glb"
                targetSize={isCompact ? [8.0, 7.2, 2.4] : [10.0, 9.4, 3.2]}
                fallback={null}
              />
            </group>
          );
        })
      ) : (
        <InstancedProceduralCranes cranes={cranes} />
      )}
    </group>
  );
}
