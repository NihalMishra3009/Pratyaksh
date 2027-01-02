import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore } from '../../../store/usePortStore';
import { tankFarmSim, type StorageTankState } from '../../../simulation/tankFarmSim';
import {
  assertTanksInsideZone3,
  auditZone3RailClearance,
  getZone3ContouredPerimeter,
  ZONE3_CROSSING,
} from '../../../simulation/railClearance';
import { WEATHER_PRESETS } from '../../../simulation/weatherConfig';
import { buildMergedGeometry, type GeometryPart } from '../../../utils/geoHelpers';
import { NO_OP_RAYCAST } from '../sharedAssets';
import { getRoadOrBridgeDeckY } from '../base/JnpaBaseMap';
import {
  getApi650TankBumpTexture,
  getApi650TankShellTexture,
  getQuayConcreteTextures,
  getRoadStencilTexture,
  getTankFarmOperatorSignTexture,
  getZone3FacilitySignTexture,
} from '../../../utils/pbrTextures';

const _dummy = new THREE.Object3D();
const _col = new THREE.Color();

// Above-ground jetty pipe trestle strictly between BPCL Jetty [-38, 105] and BPCL_RISE_PIT [-14.5, 92.5]
const MARINE_PIPE_SEGMENTS: { ax: number; ay: number; az: number; bx: number; by: number; bz: number }[] = [
  {
    ax: -38.0,
    ay: 1.05,
    az: 105.0,
    bx: ZONE3_CROSSING.bpclRisePitPos[0],
    by: 1.05,
    bz: ZONE3_CROSSING.bpclRisePitPos[2],
  },
];

function createTankerMeshes(isLpgBullet = false) {
  const cabParts: GeometryPart[] = [];
  const tankParts: GeometryPart[] = [];
  const darkParts: GeometryPart[] = [];
  const rimParts: GeometryPart[] = [];

  const cabMain = new THREE.BoxGeometry(0.68, 0.72, 0.74);
  const cabFairing = new THREE.BoxGeometry(0.62, 0.16, 0.42);
  const bumper = new THREE.BoxGeometry(0.72, 0.14, 0.1);
  cabParts.push(
    { geo: cabMain, pos: [0, 0.56, 1.18] },
    { geo: cabFairing, pos: [0, 0.98, 1.04], rot: [0.22, 0, 0] },
    { geo: bumper, pos: [0, 0.24, 1.56] }
  );

  const r = isLpgBullet ? 0.44 : 0.39;
  const cyl = new THREE.CylinderGeometry(r, r, isLpgBullet ? 2.38 : 2.25, 14);
  const frontDome = new THREE.SphereGeometry(r, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const rearDome = new THREE.SphereGeometry(r, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const catwalk = new THREE.BoxGeometry(0.28, 0.05, 1.95);
  tankParts.push(
    { geo: cyl, pos: [0, 0.68, -0.35], rot: [Math.PI / 2, 0, 0] },
    { geo: frontDome, pos: [0, 0.68, isLpgBullet ? 0.84 : 0.77], rot: [Math.PI / 2, 0, 0] },
    { geo: rearDome, pos: [0, 0.68, isLpgBullet ? -1.54 : -1.47], rot: [-Math.PI / 2, 0, 0] },
    { geo: catwalk, pos: [0, 0.68 + r + 0.02, -0.35] }
  );

  const chassis = new THREE.BoxGeometry(0.56, 0.12, 2.95);
  const windshield = new THREE.BoxGeometry(0.62, 0.28, 0.08);
  const exhaust = new THREE.CylinderGeometry(0.035, 0.04, 0.72, 6);
  const grille = new THREE.BoxGeometry(0.48, 0.24, 0.04);
  const tire = new THREE.CylinderGeometry(0.18, 0.18, 0.12, 10);
  const rim = new THREE.CylinderGeometry(0.11, 0.11, 0.13, 8);
  darkParts.push(
    { geo: chassis, pos: [0, 0.25, 0.05] },
    { geo: windshield, pos: [0, 0.72, 1.54] },
    { geo: grille, pos: [0, 0.42, 1.56] },
    { geo: exhaust, pos: [-0.31, 0.88, 0.82] }
  );
  [-1.22, -0.82, 0.32, 1.24].forEach((wz) => {
    [-0.34, 0.34].forEach((wx) => {
      darkParts.push({ geo: tire, pos: [wx, 0.18, wz], rot: [0, 0, Math.PI / 2] });
      rimParts.push({ geo: rim, pos: [wx, 0.18, wz], rot: [0, 0, Math.PI / 2] });
    });
  });

  const cabGeo = buildMergedGeometry(cabParts);
  const tankGeo = buildMergedGeometry(tankParts);
  const darkGeo = buildMergedGeometry(darkParts);
  const rimGeo = buildMergedGeometry(rimParts);
  [cabMain, cabFairing, bumper, cyl, frontDome, rearDome, catwalk, chassis, windshield, grille, exhaust, tire, rim].forEach(
    (g) => g.dispose()
  );

  return { cabGeo, tankGeo, darkGeo, rimGeo };
}

function TankUnitMesh({
  tk,
  bumpTex,
  onSelectTank,
}: {
  tk: StorageTankState;
  bumpTex: THREE.CanvasTexture;
  onSelectTank: (id: string) => void;
}) {
  const shellTex = useMemo(
    () => getApi650TankShellTexture(tk.bandColor, tk.code, tk.productName.split(' ')[0], tk.shellBase),
    [tk.bandColor, tk.code, tk.productName, tk.shellBase]
  );

  if (tk.shape === 'HORTON_SPHERE') {
    return (
      <mesh
        position={[tk.pos[0], tk.pos[1] + tk.radius + 0.9, tk.pos[2]]}
        castShadow
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          onSelectTank(tk.id);
        }}
      >
        <sphereGeometry args={[tk.radius, 20, 14]} />
        <meshStandardMaterial
          color={tk.shellBase}
          bumpMap={bumpTex}
          bumpScale={0.04}
          roughness={0.36}
          metalness={0.32}
        />
      </mesh>
    );
  }

  return (
    <mesh
      position={[tk.pos[0], tk.pos[1] + tk.height * 0.5, tk.pos[2]]}
      castShadow
      receiveShadow
      onClick={(e) => {
        e.stopPropagation();
        onSelectTank(tk.id);
      }}
    >
      <cylinderGeometry args={[tk.radius, tk.radius, tk.height, 22]} />
      <meshStandardMaterial
        map={shellTex}
        bumpMap={bumpTex}
        bumpScale={0.05}
        roughness={0.4}
        metalness={0.28}
      />
    </mesh>
  );
}

export function Step2TankFarm() {
  const nightMode = usePortStore((s) => s.nightMode);
  const setSelectedEntity = usePortStore((s) => s.setSelectedEntity);
  const setPipeXRayActive = usePortStore((s) => s.setPipeXRayActive);
  const flyToPose = usePortStore((s) => s.flyToPose);
  const addZone3SafetyEvent = usePortStore((s) => s.addZone3SafetyEvent);

  const concretePbr = useMemo(() => getQuayConcreteTextures(false), []);
  const tankBumpTex = useMemo(() => getApi650TankBumpTexture(), []);
  const operatorSignTex = useMemo(() => getTankFarmOperatorSignTexture(), []);
  const noSmokingSignTex = useMemo(
    () => getZone3FacilitySignTexture('JNPA ZONE 3 · NO SMOKING / FLAMMABLE', 'PESO CLASS A/B · MAX SPEED 15 KM/H', '#ef4444'),
    []
  );
  const pumpSignTex = useMemo(
    () => getZone3FacilitySignTexture('JNPA ZONE 3 · PUMP HOUSE', 'CARGO P-01..03 · FIRE-WATER & AFFF FOAM', '#38bdf8'),
    []
  );
  const fireSignTex = useMemo(
    () => getZone3FacilitySignTexture('FIRE & HAZMAT STATION · DIAL 101 / JNPA', 'FOAM TENDER STANDBY · AFFF DELUGE', '#ef4444'),
    []
  );
  const customsSignTex = useMemo(
    () => getZone3FacilitySignTexture('JNPA ZONE 3 · CONTROL & PESO SAFETY OFFICE', 'PESO CLASS A/B · TANKER CLEARANCE', '#22d3ee'),
    []
  );
  const boosterSignTex = useMemo(
    () => getZone3FacilitySignTexture('JNPA Z3 · WATER & FIRE BOOSTER SKID', '3× BOOSTER PUMPS · DELUGE & RING-MAIN 8.2 BAR', '#38bdf8'),
    []
  );
  const gateSignTex = useMemo(
    () => getZone3FacilitySignTexture('WEIGHBRIDGE WB-01 / 02', 'PESO CHECK · GROUNDING REQUIRED', '#f59e0b'),
    []
  );
  const meterSignTex = useMemo(
    () => getZone3FacilitySignTexture('CUSTODY METER SKID', 'CUSTOMS SEALED · BPCL INBOUND', '#10b981'),
    []
  );
  const gantrySignTex = useMemo(
    () => getZone3FacilitySignTexture('3-BAY TANKER LOADING GANTRY', 'ONE-WAY LOOP · INTERLOCK ACTIVE', '#facc15'),
    []
  );
  const hazmatTex = useMemo(() => getRoadStencilTexture('HAZMAT'), []);
  const speed15Tex = useMemo(() => getRoadStencilTexture('15'), []);

  // Batched static concrete dykes, pipe rack steel, tank roofs/rings/stairs, Pump House, 3 roadside stations & safety posts
  const {
    dykeConcreteGeo,
    pipeSilverGeo,
    pipeRedGeo,
    rackSteelGeo,
    yellowHardwareGeo,
    darkHardwareGeo,
    redFireHardwareGeo,
    gantryTrussGeo,
    substationPadGeo,
    tankConeRoofGeo,
    facilityGlassGeo,
    fencePosts,
    ohtBeaconPositions,
  } = useMemo(() => {
    const dykeParts: GeometryPart[] = [];
    const silverParts: GeometryPart[] = [];
    const redPipeParts: GeometryPart[] = [];
    const steelParts: GeometryPart[] = [];
    const yellowParts: GeometryPart[] = [];
    const darkParts: GeometryPart[] = [];
    const redFireParts: GeometryPart[] = [];
    const gantryParts: GeometryPart[] = [];
    const subParts: GeometryPart[] = [];
    const whiteRoofParts: GeometryPart[] = [];
    const glassParts: GeometryPart[] = [];

    // Helper for concrete containment bund wall rectangle
    const addBundRect = (x0: number, z0: number, x1: number, z1: number, midSplitZ?: number) => {
      const w = x1 - x0;
      const d = z1 - z0;
      const wx = new THREE.BoxGeometry(w + 0.36, 0.72, 0.36);
      const wz = new THREE.BoxGeometry(0.36, 0.72, d);
      dykeParts.push(
        { geo: wx, pos: [(x0 + x1) * 0.5, 0.88, z0] },
        { geo: wx, pos: [(x0 + x1) * 0.5, 0.88, z1] },
        { geo: wz, pos: [x0, 0.88, (z0 + z1) * 0.5] },
        { geo: wz, pos: [x1, 0.88, (z0 + z1) * 0.5] }
      );
      if (midSplitZ !== undefined) {
        dykeParts.push({ geo: wx, pos: [(x0 + x1) * 0.5, 0.88, midSplitZ] });
      }
      // Crossover access stairs on south bund
      const st = new THREE.BoxGeometry(1.1, 0.78, 1.0);
      steelParts.push({ geo: st, pos: [(x0 + x1) * 0.5, 0.9, z1] });
      wx.dispose();
      wz.dispose();
      st.dispose();
    };

    const addSegBox = (
      arr: GeometryPart[],
      ax: number,
      az: number,
      bx: number,
      bz: number,
      thickness: number,
      height: number,
      yCenter: number
    ) => {
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.05) return;
      const yaw = -Math.atan2(bz - az, bx - ax);
      const seg = new THREE.BoxGeometry(len + thickness * 0.6, height, thickness);
      arr.push({ geo: seg, pos: [(ax + bx) * 0.5, yCenter, (az + bz) * 0.5], rot: [0, yaw, 0] });
      seg.dispose();
    };

    // Contoured Dyke A (strictly clear behind curved Zone 3 rail perimeter), shifted Dyke B & Dyke C
    const dykeAPoly: [number, number][] = [
      [89.0, -38.0],
      [89.0, -47.0],
      [93.2, -56.2],
      [107.0, -56.2],
      [107.0, -38.0],
    ];
    for (let i = 0; i < dykeAPoly.length; i++) {
      const [ax, az] = dykeAPoly[i];
      const [bx, bz] = dykeAPoly[(i + 1) % dykeAPoly.length];
      addSegBox(dykeParts, ax, az, bx, bz, 0.36, 0.72, 0.88);
    }
    addSegBox(dykeParts, 89.0, -47.6, 107.0, -47.6, 0.32, 0.68, 0.86);
    const stairA = new THREE.BoxGeometry(1.1, 0.78, 1.0);
    steelParts.push({ geo: stairA, pos: [98.0, 0.9, -38.0] });
    stairA.dispose();

    // Enforce mandatory 8-point rim containment against contoured Zone 3 fence & rail clearance before building dykes/pipes
    assertTanksInsideZone3(tankFarmSim.tanks);

    addBundRect(110.2, -66.8, 133.8, -33.8, -50.8);
    addBundRect(140.2, -66.5, 149.2, -35.5);

    // Support Building Concrete Pads + Rounded/Widened Driveways + Detailed Booster Skid, Control & PESO Office, Fire Station & Foam Tender
    const padA = new THREE.BoxGeometry(5.6, 0.16, 7.2);
    const padB = new THREE.BoxGeometry(3.8, 0.16, 4.2);
    const padGate = new THREE.BoxGeometry(3.4, 0.16, 3.0);
    const padFire = new THREE.BoxGeometry(7.2, 0.16, 5.4);
    const driveFire = new THREE.BoxGeometry(6.8, 0.12, 5.4);
    const padCust = new THREE.BoxGeometry(7.6, 0.16, 4.4);
    const driveCust = new THREE.BoxGeometry(8.2, 0.12, 5.8);
    const padSub = new THREE.BoxGeometry(9.6, 0.18, 5.4);
    const driveSub = new THREE.BoxGeometry(8.8, 0.12, 5.2);
    const drivePump = new THREE.BoxGeometry(11.0, 0.12, 4.2);
    const padOht = new THREE.BoxGeometry(3.8, 0.16, 3.8);
    dykeParts.push(
      { geo: padA, pos: [86.5, 0.54, -30.5] },
      { geo: padB, pos: [104.2, 0.54, -60.8] },
      { geo: padGate, pos: [104.8, 0.54, -19.8] },
      { geo: padOht, pos: [97.8, 0.54, -31.8] },
      { geo: padFire, pos: [84.5, 0.54, 2.0] },
      { geo: driveFire, pos: [90.2, 0.545, 2.0] },
      { geo: padCust, pos: [105.0, 0.54, -4.5] },
      { geo: driveCust, pos: [105.0, 0.545, -8.5] },
      { geo: drivePump, pos: [92.8, 0.545, -26.8] },
      { geo: padSub, pos: [117.0, 0.55, -5.0] },
      { geo: driveSub, pos: [117.0, 0.545, -9.0] }
    );

    // Booster Pump Skid Hardware at [117.0, 0.56, -5.0] (replaces 3 flat grey transformer boxes!)
    const skidBase = new THREE.BoxGeometry(1.75, 0.18, 2.45);
    const pumpMotor = new THREE.CylinderGeometry(0.32, 0.34, 0.95, 10);
    const pumpCasing = new THREE.CylinderGeometry(0.38, 0.38, 0.42, 10);
    const headerPipe = new THREE.CylinderGeometry(0.11, 0.11, 6.8, 8);
    const riserPipe = new THREE.CylinderGeometry(0.08, 0.08, 1.35, 8);
    const handWheel = new THREE.TorusGeometry(0.16, 0.03, 6, 12);
    const ctrlCab = new THREE.BoxGeometry(1.1, 1.45, 0.52);
    const railPost = new THREE.CylinderGeometry(0.035, 0.035, 0.95, 6);
    const railTopH = new THREE.BoxGeometry(8.8, 0.05, 0.05);
    const railTopV = new THREE.BoxGeometry(0.05, 0.05, 4.6);
    [-2.5, 0, 2.5].forEach((tx, idx) => {
      steelParts.push({ geo: skidBase, pos: [117.0 + tx, 0.72, -5.0] });
      if (idx === 2) {
        redFireParts.push(
          { geo: pumpMotor, pos: [117.0 + tx, 1.14, -4.55], rot: [Math.PI / 2, 0, 0] },
          { geo: pumpCasing, pos: [117.0 + tx, 1.14, -5.35], rot: [Math.PI / 2, 0, 0] }
        );
      } else {
        gantryParts.push(
          { geo: pumpMotor, pos: [117.0 + tx, 1.14, -4.55], rot: [Math.PI / 2, 0, 0] },
          { geo: pumpCasing, pos: [117.0 + tx, 1.14, -5.35], rot: [Math.PI / 2, 0, 0] }
        );
      }
      silverParts.push({ geo: riserPipe, pos: [117.0 + tx, 1.85, -5.35] });
      redFireParts.push({ geo: handWheel, pos: [117.0 + tx, 1.85, -5.05] });
    });
    silverParts.push({ geo: headerPipe, pos: [117.0, 2.48, -5.35], rot: [0, 0, Math.PI / 2] });
    darkParts.push({ geo: ctrlCab, pos: [120.8, 1.38, -6.5] });
    for (let rx = -4.3; rx <= 4.35; rx += 2.15) {
      yellowParts.push(
        { geo: railPost, pos: [117.0 + rx, 1.12, -2.7] },
        { geo: railPost, pos: [117.0 + rx, 1.12, -7.2] }
      );
    }
    yellowParts.push(
      { geo: railTopH, pos: [117.0, 1.56, -2.7] },
      { geo: railTopV, pos: [112.7, 1.56, -4.95] },
      { geo: railTopV, pos: [121.3, 1.56, -4.95] }
    );
    [skidBase, pumpMotor, pumpCasing, headerPipe, riserPipe, handWheel, ctrlCab, railPost, railTopH, railTopV].forEach((g) => g.dispose());

    // Control & PESO Safety Office architectural trim, louvers, portico & paved parking stall stripes ([105.0, 0.56, -4.5])
    const ofcRibGlass = new THREE.BoxGeometry(5.6, 0.58, 3.44);
    const ofcLouver = new THREE.BoxGeometry(6.0, 0.08, 3.68);
    const ofcMull = new THREE.BoxGeometry(0.08, 0.64, 3.5);
    const ofcCanopy = new THREE.BoxGeometry(2.8, 0.14, 1.4);
    const ofcHvac = new THREE.BoxGeometry(1.1, 0.48, 0.85);
    const ofcSolar = new THREE.BoxGeometry(2.6, 0.06, 1.4);
    const stallLine = new THREE.BoxGeometry(0.08, 0.02, 2.3);
    glassParts.push({ geo: ofcRibGlass, pos: [105.0, 1.88, -4.5] });
    subParts.push(
      { geo: ofcLouver, pos: [105.0, 2.22, -4.5] },
      { geo: ofcCanopy, pos: [105.0, 2.08, -6.8] }
    );
    for (let mx = -2.2; mx <= 2.25; mx += 1.45) {
      darkParts.push({ geo: ofcMull, pos: [105.0 + mx, 1.88, -4.5] });
    }
    darkParts.push(
      { geo: ofcHvac, pos: [103.6, 2.86, -4.2] },
      { geo: ofcSolar, pos: [106.2, 2.74, -4.3], rot: [-0.22, 0, 0] }
    );
    [101.4, 103.8, 106.2, 108.6].forEach((sx) => {
      whiteRoofParts.push({ geo: stallLine, pos: [sx, 0.615, -8.5] });
    });
    // PESO Gatehouse glowing window ring ([104.8, 1.91, -19.8])
    const gateGlass = new THREE.BoxGeometry(2.64, 0.72, 2.24);
    glassParts.push({ geo: gateGlass, pos: [104.8, 1.91, -19.8] });
    // Fire Station watchroom window + external foam drums + hydrant + parked Red Foam Tender ([89.0, 0.56, 1.1])
    const fireWatchGlass = new THREE.BoxGeometry(2.4, 0.48, 4.04);
    const foamDrum = new THREE.CylinderGeometry(0.24, 0.24, 0.65, 8);
    const fTruckCab = new THREE.BoxGeometry(0.76, 0.78, 0.78);
    const fTruckBody = new THREE.BoxGeometry(0.84, 0.86, 1.85);
    const fTruckTurret = new THREE.CylinderGeometry(0.08, 0.11, 0.45, 8);
    const fTruckTire = new THREE.CylinderGeometry(0.19, 0.19, 0.14, 10);
    glassParts.push({ geo: fireWatchGlass, pos: [84.5, 2.15, 2.0] });
    [0.0, 0.55].forEach((dz) => yellowParts.push({ geo: foamDrum, pos: [87.4, 0.94, 4.1 + dz] }));
    redFireParts.push(
      { geo: fTruckCab, pos: [89.0, 1.14, 2.15] },
      { geo: fTruckBody, pos: [89.0, 1.18, 0.75] },
      { geo: fTruckTurret, pos: [89.0, 1.72, 1.35], rot: [0.35, 0, 0] }
    );
    [0.25, 1.25, 2.15].forEach((wz) => {
      [-0.4, 0.4].forEach((wx) => {
        darkParts.push({ geo: fTruckTire, pos: [89.0 + wx, 0.76, wz], rot: [0, 0, Math.PI / 2] });
      });
    });
    [ofcRibGlass, ofcLouver, ofcMull, ofcCanopy, ofcHvac, ofcSolar, stallLine, gateGlass, fireWatchGlass, foamDrum, fTruckCab, fTruckBody, fTruckTurret, fTruckTire].forEach(
      (g) => g.dispose()
    );

    // Parking wheel stops & yellow safety bollards along building aprons
    const wsBox = new THREE.BoxGeometry(1.3, 0.12, 0.18);
    [
      [88.6, 0.62, 0.3],
      [88.6, 0.62, 3.7],
      [102.6, 0.62, -7.2],
      [105.0, 0.62, -7.2],
      [107.4, 0.62, -7.2],
      [115.2, 0.62, -8.2],
      [118.8, 0.62, -8.2],
    ].forEach(([wx, wy, wz]) => yellowParts.push({ geo: wsBox, pos: [wx, wy, wz] }));
    wsBox.dispose();
    padA.dispose();
    padB.dispose();
    padGate.dispose();
    padFire.dispose();
    driveFire.dispose();
    padCust.dispose();
    driveCust.dispose();
    padSub.dispose();
    driveSub.dispose();
    drivePump.dispose();
    padOht.dispose();

    // OWS Sump Pit concrete rim + grated steel deck + weighbridge decks
    const owsRim = new THREE.BoxGeometry(3.8, 0.25, 2.8);
    const owsGrate = new THREE.BoxGeometry(3.2, 0.08, 2.2);
    const wbDeck = new THREE.BoxGeometry(2.6, 0.08, 4.2);
    dykeParts.push({ geo: owsRim, pos: [137.0, 0.58, -31.2] });
    steelParts.push({ geo: owsGrate, pos: [137.0, 0.72, -31.2] });
    darkParts.push(
      { geo: wbDeck, pos: [110.0, 0.57, -19.5] },
      { geo: wbDeck, pos: [139.0, 0.57, -19.5] }
    );
    owsRim.dispose();
    owsGrate.dispose();
    wbDeck.dispose();

    // Overhead OHT-01 Water Tower shifted inward to [97.8, 0.56, -31.8]
    const legGeo = new THREE.CylinderGeometry(0.14, 0.18, 6.2, 8);
    const tankBow = new THREE.CylinderGeometry(2.1, 1.65, 2.0, 16);
    const tankCap = new THREE.ConeGeometry(2.15, 0.65, 16);
    [
      [-1.1, -1.1],
      [1.1, -1.1],
      [-1.1, 1.1],
      [1.1, 1.1],
    ].forEach(([lx, lz]) => {
      steelParts.push({ geo: legGeo, pos: [97.8 + lx, 3.66, -31.8 + lz] });
    });
    dykeParts.push(
      { geo: tankBow, pos: [97.8, 7.6, -31.8] },
      { geo: tankCap, pos: [97.8, 8.9, -31.8] }
    );
    legGeo.dispose();
    tankBow.dispose();
    tankCap.dispose();

    // Contoured concrete retaining coping curb mirroring the curved rail clearance boundary
    const outerCopingRing = getZone3ContouredPerimeter(0.25);
    for (let i = 0; i < outerCopingRing.length - 1; i++) {
      const [ax, az] = outerCopingRing[i];
      const [bx, bz] = outerCopingRing[i + 1];
      if (ax < 151.5 && (az < -18.0 || bz < -18.0)) {
        addSegBox(dykeParts, ax, az, bx, bz, 0.36, 0.34, 0.62);
      }
    }

    // Coastal-Only Pipe Sleeper + Zone 3 Custody Meter <-> Drop Pit <-> Elevated Internal Pipe Rack (ZERO track/road overhead bridges!)
    const up = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const tmpEuler = new THREE.Euler();

    const addSegmentPipe = (
      ax: number,
      ay: number,
      az: number,
      bx: number,
      by: number,
      bz: number,
      includeRed = true
    ) => {
      const dx = bx - ax;
      const dy = by - ay;
      const dz = bz - az;
      const len = Math.hypot(dx, dy, dz);
      if (len < 0.05) return;
      dir.set(dx, dy, dz).normalize();
      quat.setFromUnitVectors(up, dir);
      tmpEuler.setFromQuaternion(quat);

      const p1 = new THREE.CylinderGeometry(0.115, 0.115, len, 8);
      const mx = (ax + bx) * 0.5;
      const my = (ay + by) * 0.5;
      const mz = (az + bz) * 0.5;
      silverParts.push({ geo: p1, pos: [mx, my, mz], rot: [tmpEuler.x, tmpEuler.y, tmpEuler.z] });
      p1.dispose();
      if (includeRed) {
        const p2 = new THREE.CylinderGeometry(0.095, 0.095, len, 8);
        redPipeParts.push({ geo: p2, pos: [mx + 0.3, my, mz + 0.25], rot: [tmpEuler.x, tmpEuler.y, tmpEuler.z] });
        p2.dispose();
      }
    };

    MARINE_PIPE_SEGMENTS.forEach((seg) => addSegmentPipe(seg.ax, seg.ay, seg.az, seg.bx, seg.by, seg.bz, true));
    // Connect ZONE3_DROP_PIT [102.0, -63.4] -> Custody Meter Skid [104.2, -60.8] -> Pipe Rack [104.2, -50.8] -> Pump House [86.5, -30.5]
    addSegmentPipe(ZONE3_CROSSING.dropPitPos[0], 1.15, ZONE3_CROSSING.dropPitPos[2], 104.2, 1.35, -60.8, true);
    addSegmentPipe(104.2, 1.35, -60.8, 104.2, 2.55, -50.8, true);
    addSegmentPipe(92.0, 2.55, -50.8, 86.5, 1.65, -30.5, false);

    // Zone 3 Internal Pipe Rack Bents at Z = -50.8 (X=92..141) + Continuous Headers + Clear Corridor Cross Header (X=136.5)
    const zRackCol = new THREE.BoxGeometry(0.15, 2.2, 0.15);
    const zRackBeam = new THREE.BoxGeometry(0.16, 0.16, 1.2);
    [92, 102, 112, 122, 132, 141].forEach((rx) => {
      steelParts.push(
        { geo: zRackCol, pos: [rx, 1.62, -51.35] },
        { geo: zRackCol, pos: [rx, 1.62, -50.25] },
        { geo: zRackBeam, pos: [rx, 2.42, -50.8] }
      );
    });
    const rackHeaderSilver = new THREE.CylinderGeometry(0.11, 0.11, 52.5, 8);
    const rackHeaderRed = new THREE.CylinderGeometry(0.095, 0.095, 52.5, 8);
    silverParts.push(
      { geo: rackHeaderSilver, pos: [118.2, 2.58, -51.05], rot: [0, 0, Math.PI / 2] },
      { geo: rackHeaderSilver, pos: [118.2, 2.58, -50.55], rot: [0, 0, Math.PI / 2] }
    );
    redPipeParts.push({ geo: rackHeaderRed, pos: [118.2, 2.56, -50.8], rot: [0, 0, Math.PI / 2] });
    rackHeaderSilver.dispose();
    rackHeaderRed.dispose();

    // Dynamically tie every validated tank coordinate straight into the Zone 3 overhead internal header manifold
    tankFarmSim.tanks.forEach((tk) => {
      const tx = tk.pos[0];
      const tz = tk.pos[2];
      const headerZ = tk.dykeId === 'DYKE-A' ? -47.6 : -50.8;
      if (tk.dykeId === 'DYKE-C') {
        addSegmentPipe(tx, 1.45, tz, 136.6, 2.55, tz, false);
      } else {
        addSegmentPipe(tx, 1.45, tz, tx, 2.55, headerZ, tk.bandColor === '#dc2626');
      }
    });

    addSegmentPipe(92.0, 2.55, -47.6, 104.2, 2.55, -47.6, true);
    addSegmentPipe(104.2, 2.55, -47.6, 104.2, 2.55, -50.8, true);

    // Cross header strictly in open corridor X=136.6 between Dyke B (133.8) & Dyke C (140.2) -> clear Z=-29.5 feeder to Loading Gantry (zero tank intersections!)
    addSegmentPipe(136.6, 2.55, -50.8, 136.6, 2.55, -29.5, true);
    addSegmentPipe(136.6, 2.55, -29.5, 124.5, 2.55, -29.5, false);
    addSegmentPipe(124.5, 2.55, -29.5, 124.5, 3.25, -25.8, false);

    // Continuous Closed Red Fire-Water Ring Main strictly following contoured perimeter (inset = 1.75m)
    const ringPoly = getZone3ContouredPerimeter(1.75);
    for (let i = 0; i < ringPoly.length; i++) {
      const [ax, az] = ringPoly[i];
      const [bx, bz] = ringPoly[(i + 1) % ringPoly.length];
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (len > 0.1) {
        dir.set(dx, 0, dz).normalize();
        quat.setFromUnitVectors(up, dir);
        tmpEuler.setFromQuaternion(quat);
        const rp = new THREE.CylinderGeometry(0.1, 0.1, len + 0.12, 8);
        redPipeParts.push({ geo: rp, pos: [(ax + bx) * 0.5, 0.86, (az + bz) * 0.5], rot: [tmpEuler.x, tmpEuler.y, tmpEuler.z] });
        rp.dispose();
      }
    }
    zRackCol.dispose();
    zRackBeam.dispose();

    // 3-Bay Loading Gantry Steel Truss Canopy at Z=-24.5, X=114..135
    const gCol = new THREE.BoxGeometry(0.26, 3.6, 0.26);
    const gRoof = new THREE.BoxGeometry(20.5, 0.32, 3.6);
    const gBeam = new THREE.BoxGeometry(20.0, 0.18, 0.18);
    [114.8, 121.2, 127.8, 134.2].forEach((gx) => {
      gantryParts.push(
        { geo: gCol, pos: [gx, 2.34, -26.0] },
        { geo: gCol, pos: [gx, 2.34, -23.0] }
      );
    });
    gantryParts.push(
      { geo: gRoof, pos: [124.5, 4.25, -24.5] },
      { geo: gBeam, pos: [124.5, 3.65, -25.8] }
    );
    gCol.dispose();
    gRoof.dispose();
    gBeam.dispose();

    // Yellow safety bollards, AFFF foam skid tank & fire hydrants / monitors strictly inside ring main
    const bolGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.72, 6);
    const afffTank = new THREE.CylinderGeometry(0.55, 0.55, 1.9, 10);
    const monStand = new THREE.CylinderGeometry(0.11, 0.14, 1.05, 8);
    const monNozzle = new THREE.BoxGeometry(0.28, 0.22, 0.45);
    [
      [107.6, -16.8],
      [112.4, -16.8],
      [136.6, -16.8],
      [141.4, -16.8],
      [88.8, -30.5],
      [103.5, -21.2],
    ].forEach(([bx, bz]) => {
      yellowParts.push({ geo: bolGeo, pos: [bx, 0.9, bz] });
    });
    yellowParts.push({ geo: afffTank, pos: [87.6, 1.15, -32.4], rot: [0, 0, Math.PI / 2] });
    [
      [94.2, -57.2],
      [115.0, -70.0],
      [149.2, -69.5],
      [86.5, -27.2],
      [137.0, -28.2],
      [149.2, -28.2],
    ].forEach(([fx, fz]) => {
      redFireParts.push(
        { geo: monStand, pos: [fx, 1.05, fz] },
        { geo: monNozzle, pos: [fx, 1.62, fz] }
      );
    });
    bolGeo.dispose();
    afffTank.dispose();
    monStand.dispose();
    monNozzle.dispose();

    // Contoured Perimeter Security Fence Posts (derived directly from safe rail clearance boundary, gapped at tanker gates X=110 & X=139!)
    const fPosts: [number, number][] = [];
    const fencePoly = getZone3ContouredPerimeter(0.75);
    for (let i = 0; i < fencePoly.length; i++) {
      const [ax, az] = fencePoly[i];
      const [bx, bz] = fencePoly[(i + 1) % fencePoly.length];
      const segLen = Math.hypot(bx - ax, bz - az);
      const count = Math.max(1, Math.round(segLen / 3.4));
      for (let k = 0; k < count; k++) {
        const t = k / count;
        const fx = THREE.MathUtils.lerp(ax, bx, t);
        const fz = THREE.MathUtils.lerp(az, bz, t);
        if (fz > -19.5 && (Math.abs(fx - 110) <= 2.4 || Math.abs(fx - 139) <= 2.4)) continue;
        fPosts.push([fx, fz]);
      }
    }

    // Batch ALL Tank Roofs, Safety Rings, Stairways, Gauge Boards, Horton Legs & Pump House Columns (~75 draw calls saved!)
    tankFarmSim.tanks.forEach((tk) => {
      const [tx, ty, tz] = tk.pos;
      if (tk.shape === 'HORTON_SPHERE') {
        const eqBand = new THREE.TorusGeometry(tk.radius + 0.03, 0.09, 6, 22);
        const catRing = new THREE.TorusGeometry(tk.radius + 0.26, 0.05, 6, 20);
        const hLeg = new THREE.CylinderGeometry(0.12, 0.14, tk.radius + 0.9, 6);
        const dRing = new THREE.TorusGeometry(0.72, 0.05, 5, 14);
        const fVent = new THREE.CylinderGeometry(0.11, 0.14, 0.6, 6);
        redFireParts.push(
          { geo: eqBand, pos: [tx, ty + tk.radius + 0.9, tz], rot: [Math.PI / 2, 0, 0] },
          { geo: dRing, pos: [tx, ty + tk.radius * 2 + 1.05, tz], rot: [Math.PI / 2, 0, 0] }
        );
        yellowParts.push({ geo: catRing, pos: [tx, ty + tk.radius + 0.9, tz], rot: [Math.PI / 2, 0, 0] });
        silverParts.push({ geo: fVent, pos: [tx, ty + tk.radius * 2 + 1.15, tz] });
        for (let l = 0; l < 8; l++) {
          const ang = (l / 8) * Math.PI * 2;
          steelParts.push({
            geo: hLeg,
            pos: [tx + Math.cos(ang) * tk.radius * 0.88, ty + (tk.radius + 0.9) * 0.5, tz + Math.sin(ang) * tk.radius * 0.88],
          });
        }
        [eqBand, catRing, hLeg, dRing, fVent].forEach((g) => g.dispose());
      } else {
        if (tk.shape === 'FLOATING_ROOF') {
          const fDeck = new THREE.CylinderGeometry(tk.radius * 0.94, tk.radius * 0.94, 0.16, 18);
          const fLadder = new THREE.BoxGeometry(1.15, 0.06, 0.24);
          steelParts.push(
            { geo: fDeck, pos: [tx, ty + tk.height - 0.12, tz] },
            { geo: fLadder, pos: [tx + tk.radius * 0.28, ty + tk.height + 0.02, tz] }
          );
          fDeck.dispose();
          fLadder.dispose();
        } else {
          const cRoof = new THREE.ConeGeometry(tk.radius * 1.02, 0.5, 20);
          const gVent = new THREE.CylinderGeometry(0.14, 0.18, 0.18, 8);
          whiteRoofParts.push({ geo: cRoof, pos: [tx, ty + tk.height + 0.24, tz] });
          steelParts.push({ geo: gVent, pos: [tx, ty + tk.height + 0.54, tz] });
          cRoof.dispose();
          gVent.dispose();
        }
        const yRing = new THREE.TorusGeometry(tk.radius * 0.96, 0.045, 5, 20);
        const rRing = new THREE.TorusGeometry(tk.radius + 0.06, 0.04, 5, 20);
        const stair = new THREE.BoxGeometry(0.22, tk.height * 0.9, 0.16);
        const gaugeBoard = new THREE.BoxGeometry(0.2, tk.height * 0.82, 0.05);
        yellowParts.push({ geo: yRing, pos: [tx, ty + tk.height + 0.08, tz], rot: [Math.PI / 2, 0, 0] });
        redFireParts.push({ geo: rRing, pos: [tx, ty + tk.height - 0.24, tz], rot: [Math.PI / 2, 0, 0] });
        steelParts.push({ geo: stair, pos: [tx + tk.radius + 0.24, ty + tk.height * 0.46, tz], rot: [0, 0, -0.18] });
        darkParts.push({ geo: gaugeBoard, pos: [tx, ty + tk.height * 0.48, tz + tk.radius + 0.09] });
        [yRing, rRing, stair, gaugeBoard].forEach((g) => g.dispose());
      }
    });

    // Pump House Shelter Columns, Exhaust & Pumps batched ([86.5, 0.56, -30.5])
    const phCol = new THREE.BoxGeometry(0.18, 2.7, 0.18);
    const phPump = new THREE.BoxGeometry(1.45, 0.65, 0.52);
    const phExh = new THREE.CylinderGeometry(0.09, 0.11, 2.2, 8);
    [
      [-1.5, -2.5],
      [1.5, -2.5],
      [-1.5, 2.5],
      [1.5, 2.5],
    ].forEach(([px, pz]) => steelParts.push({ geo: phCol, pos: [86.5 + px, 1.91, -30.5 + pz] }));
    [-2.0, -1.2, -0.4, 0.4, 1.2, 2.0].forEach((pz, idx) => {
      const tgt = idx < 3 ? gantryParts : idx === 4 ? redFireParts : idx === 5 ? yellowParts : subParts;
      tgt.push({ geo: phPump, pos: [86.5, 1.01, -30.5 + pz] });
    });
    darkParts.push({ geo: phExh, pos: [86.9, 3.16, -28.4] });
    // Signboard support legs + bezel frame ([98.0, 0.56, -21.2])
    const sbLeg = new THREE.CylinderGeometry(0.09, 0.09, 1.65, 6);
    const sbFrame = new THREE.BoxGeometry(8.35, 2.15, 0.14);
    steelParts.push(
      { geo: sbLeg, pos: [94.8, 1.38, -21.2] },
      { geo: sbLeg, pos: [101.2, 1.38, -21.2] },
      { geo: sbFrame, pos: [98.0, 2.21, -21.2] }
    );
    [phCol, phPump, phExh, sbLeg, sbFrame].forEach((g) => g.dispose());

    // 3 Lightning protection masts inside contoured Zone 3 bounds with aviation obstruction beacons
    const mastPole = new THREE.CylinderGeometry(0.08, 0.14, 10.5, 6);
    const mastPts: [number, number, number][] = [
      [108.5, 0.56, -69.5],
      [135.5, 0.56, -69.5],
      [149.4, 0.56, -34.0],
    ];
    mastPts.forEach(([mx, my, mz]) => {
      steelParts.push({ geo: mastPole, pos: [mx, my + 5.25, mz] });
    });
    mastPole.dispose();

    // Automated Zone 3 vs 5-track Rail Clearance Startup Audit (Dev Console Only)
    auditZone3RailClearance([
      ...tankFarmSim.tanks.map((t) => ({ label: `Tank ${t.code}`, x: t.pos[0], z: t.pos[2], margin: t.radius + 1.5 })),
      { label: 'Pump House', x: 86.5, z: -30.5, margin: 3.4 },
      { label: 'OHT-01 Tower', x: 97.8, z: -31.8, margin: 2.2 },
      { label: 'Custody Meter Skid', x: 104.2, z: -60.8, margin: 2.0 },
      { label: 'ZONE3_DROP_PIT', x: ZONE3_CROSSING.dropPitPos[0], z: ZONE3_CROSSING.dropPitPos[2], margin: 1.8 },
      ...fPosts.map(([x, z], idx) => ({ label: `FencePost-${idx}`, x, z, margin: 0.2 })),
    ]);

    const mDyke = buildMergedGeometry(dykeParts);
    const mSil = buildMergedGeometry(silverParts);
    const mRedP = buildMergedGeometry(redPipeParts);
    const mSteel = buildMergedGeometry(steelParts);
    const mYel = buildMergedGeometry(yellowParts);
    const mDark = buildMergedGeometry(darkParts);
    const mRedF = buildMergedGeometry(redFireParts);
    const mGan = buildMergedGeometry(gantryParts);
    const mSub = buildMergedGeometry(subParts);
    const mWhiteRoof = buildMergedGeometry(whiteRoofParts);
    const mGlass = buildMergedGeometry(glassParts);
    [dykeParts, silverParts, redPipeParts, steelParts, yellowParts, darkParts, redFireParts, gantryParts, subParts, whiteRoofParts, glassParts].forEach(
      (arr) => arr.forEach((p) => p.geo.dispose())
    );

    return {
      dykeConcreteGeo: mDyke,
      pipeSilverGeo: mSil,
      pipeRedGeo: mRedP,
      rackSteelGeo: mSteel,
      yellowHardwareGeo: mYel,
      darkHardwareGeo: mDark,
      redFireHardwareGeo: mRedF,
      gantryTrussGeo: mGan,
      substationPadGeo: mSub,
      tankConeRoofGeo: mWhiteRoof,
      facilityGlassGeo: mGlass,
      fencePosts: fPosts,
      ohtBeaconPositions: [
        [97.8, 9.75, -31.8] as [number, number, number],
        [84.5, 3.12, 2.0] as [number, number, number],
        ...mastPts.map(([mx, my, mz]) => [mx, my + 10.65, mz] as [number, number, number]),
      ],
    };
  }, []);

  const tankerGeos = useMemo(() => createTankerMeshes(false), []);
  const tankerLpgGeos = useMemo(() => createTankerMeshes(true), []);

  // Refs for animated meshes
  const fenceRef = useRef<THREE.InstancedMesh>(null);
  const beaconInstRef = useRef<THREE.InstancedMesh>(null);
  const sightFloatRef = useRef<THREE.InstancedMesh>(null);
  const pipePulseRef = useRef<THREE.InstancedMesh>(null);
  const delugeSprayRef = useRef<THREE.InstancedMesh>(null);
  const windSockRef = useRef<THREE.Group>(null);
  const armRefs = useRef<(THREE.Group | null)[]>([null, null, null]);
  const groundLedRefs = useRef<(THREE.Mesh | null)[]>([null, null, null]);
  const tankerGroupRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const tankerSignalRefs = useRef<
    {
      leftL?: THREE.Mesh | null;
      leftR?: THREE.Mesh | null;
      brake?: THREE.Mesh | null;
      head?: THREE.Mesh | null;
    }[]
  >([{}, {}, {}, {}]);
  const beaconMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const facilityGlassMatRef = useRef<THREE.MeshStandardMaterial>(null);

  const tanksList = useMemo(() => tankFarmSim.tanks, []);
  const cylindricalTanks = useMemo(() => tanksList.filter((t) => t.shape !== 'HORTON_SPHERE'), [tanksList]);

  useLayoutEffect(() => {
    if (fenceRef.current) {
      fencePosts.forEach(([fx, fz], i) => {
        _dummy.position.set(fx, 1.15, fz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        fenceRef.current!.setMatrixAt(i, _dummy.matrix);
      });
      fenceRef.current.instanceMatrix.needsUpdate = true;
      fenceRef.current.matrixAutoUpdate = false;
    }
    if (beaconInstRef.current) {
      ohtBeaconPositions.forEach(([bx, by, bz], i) => {
        _dummy.position.set(bx, by, bz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        beaconInstRef.current!.setMatrixAt(i, _dummy.matrix);
      });
      beaconInstRef.current.instanceMatrix.needsUpdate = true;
      beaconInstRef.current.matrixAutoUpdate = false;
    }
  }, [fencePosts, ohtBeaconPositions]);

  const simTimerRef = useRef(0);

  useFrame((state, rawDelta) => {
    const { simPaused, simSpeed, weatherMode: wxMode, weatherAffectsOps: wxOps, nightMode: isNight } =
      usePortStore.getState();
    const dt = simPaused ? 0 : Math.min(rawDelta, 0.05) * simSpeed;
    simTimerRef.current += dt;

    // Step Zone 3 simulation cleanly inside main frame budget
    tankFarmSim.step(dt, wxMode, wxOps, isNight, (msg, tankId) => {
      addZone3SafetyEvent(msg, 'tank', tankId);
    });

    // 1. Update sight-gauge floats on cylindrical tanks
    if (sightFloatRef.current) {
      for (let i = 0; i < cylindricalTanks.length; i++) {
        const tk = cylindricalTanks[i];
        const fillH = Math.max(0.15, (tk.levelPct / 100) * (tk.height * 0.78));
        _dummy.position.set(tk.pos[0], tk.pos[1] + 0.25 + fillH, tk.pos[2] + tk.radius + 0.14);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        sightFloatRef.current.setMatrixAt(i, _dummy.matrix);

        if (tk.alarmLevel === 'HHH_CUTOFF_95' || !tk.movOpen) _col.set('#ef4444');
        else if (tk.alarmLevel === 'HH_90' || tk.alarmLevel === 'H_85') _col.set('#f59e0b');
        else _col.set('#22c55e');
        sightFloatRef.current.setColorAt(i, _col);
      }
      sightFloatRef.current.instanceMatrix.needsUpdate = true;
      if (sightFloatRef.current.instanceColor) sightFloatRef.current.instanceColor.needsUpdate = true;
    }

    // 2. Animated pipe flow pulses along BPCL Marine -> Meter Skid -> Dyke B rack
    if (pipePulseRef.current) {
      const flowOn = tankFarmSim.bpclConnected && tankFarmSim.meterFlowKLHr > 0 && !tankFarmSim.esdActive;
      const pulseSpeed = flowOn ? 0.26 : 0;
      const tNow = simTimerRef.current * pulseSpeed;
      for (let i = 0; i < 16; i++) {
        if (!flowOn) {
          _dummy.position.set(0, -40, 0);
          _dummy.scale.setScalar(0.001);
          _dummy.updateMatrix();
          pipePulseRef.current.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        const segIdx = i % MARINE_PIPE_SEGMENTS.length;
        const seg = MARINE_PIPE_SEGMENTS[segIdx];
        const frac = (tNow + i * 0.29) % 1;
        _dummy.position.set(
          THREE.MathUtils.lerp(seg.ax, seg.bx, frac),
          THREE.MathUtils.lerp(seg.ay, seg.by, frac),
          THREE.MathUtils.lerp(seg.az, seg.bz, frac)
        );
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        pipePulseRef.current.setMatrixAt(i, _dummy.matrix);
      }
      pipePulseRef.current.instanceMatrix.needsUpdate = true;
    }

    // 3. Fire-Water Deluge water spray arcs across dykes when active
    if (delugeSprayRef.current) {
      const active = tankFarmSim.delugeActive;
      const centers: [number, number, number][] = [
        [114.2, 4.4, -61.5],
        [121.6, 4.4, -61.5],
        [129.0, 4.4, -61.5],
        [144.6, 6.2, -59.5],
        [144.6, 6.2, -42.5],
      ];
      for (let i = 0; i < 30; i++) {
        if (!active) {
          _dummy.position.set(0, -40, 0);
          _dummy.scale.setScalar(0.001);
          _dummy.updateMatrix();
          delugeSprayRef.current.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        const c = centers[i % centers.length];
        const ang = ((i * 1.15) + simTimerRef.current * 4.0) % (Math.PI * 2);
        const r = 1.2 + ((i * 0.37 + simTimerRef.current * 3.5) % 2.4);
        _dummy.position.set(c[0] + Math.cos(ang) * r, c[1] - (r - 1.2) * 0.9, c[2] + Math.sin(ang) * r);
        _dummy.rotation.set(0, -ang, 0.4);
        _dummy.scale.set(0.18, 0.42, 0.18);
        _dummy.updateMatrix();
        delugeSprayRef.current.setMatrixAt(i, _dummy.matrix);
      }
      delugeSprayRef.current.instanceMatrix.needsUpdate = true;
    }

    // 4. Wind Sock rotation & flutter synced cleanly to WEATHER_PRESETS
    if (windSockRef.current) {
      const wx = WEATHER_PRESETS[wxMode];
      const windRad = THREE.MathUtils.degToRad(wx.windDirDeg);
      const flutter = Math.sin(state.clock.elapsedTime * (2.5 + wx.windKnots * 0.25)) * 0.08;
      windSockRef.current.rotation.y = windRad + flutter;
      windSockRef.current.rotation.z = THREE.MathUtils.clamp(wx.windKnots / 42, 0.18, 0.85) - 0.85;
    }

    // 5. Gantry loading arms & grounding clamp LEDs
    for (let b = 0; b < tankFarmSim.gantryBays.length; b++) {
      const gb = tankFarmSim.gantryBays[b];
      const grp = armRefs.current[b];
      if (grp) {
        grp.rotation.x = THREE.MathUtils.lerp(-0.45, 0.32, gb.armAngle);
      }
      const led = groundLedRefs.current[b];
      if (led) {
        const mat = led.material as THREE.MeshBasicMaterial;
        mat.color.set(gb.grounded ? '#22c55e' : '#ef4444');
      }
    }

    // 6. Road Tanker Lorries (TL-01..04) poses, slope-locked wheel height & tangent pitch + signal states
    const blinkPhase = Math.floor(state.clock.elapsedTime * 3.2) % 2 === 0;
    const slopeEps = 0.9;
    for (let i = 0; i < tankFarmSim.tankers.length; i++) {
      const tl = tankFarmSim.tankers[i];
      const grp = tankerGroupRefs.current[i];
      if (grp) {
        const yC = getRoadOrBridgeDeckY(tl.x, tl.z);
        const yAhead = getRoadOrBridgeDeckY(tl.x + tl.dirX * slopeEps, tl.z + tl.dirZ * slopeEps);
        const yBehind = getRoadOrBridgeDeckY(tl.x - tl.dirX * slopeEps, tl.z - tl.dirZ * slopeEps);
        const pitch = -Math.atan((yAhead - yBehind) / (2 * slopeEps));
        const wheelSeatY = Math.max(yC, 0.5 * (yAhead + yBehind));
        grp.position.set(tl.x, wheelSeatY + 0.002, tl.z);
        grp.rotation.order = 'YXZ';
        grp.rotation.set(pitch, tl.yaw, 0);
      }
      const sRefs = tankerSignalRefs.current[i];
      if (sRefs.leftL) sRefs.leftL.visible = blinkPhase && (tl.signal.leftTurn || tl.signal.hazardBlink);
      if (sRefs.leftR) sRefs.leftR.visible = blinkPhase && (tl.signal.rightTurn || tl.signal.hazardBlink);
      if (sRefs.brake) sRefs.brake.visible = tl.signal.brakeLight;
      if (sRefs.head) sRefs.head.visible = tl.headlightsOn;
    }

    // 7. Aviation beacon blink & Night/Low-Vis Window Emissive Glow
    const wx = WEATHER_PRESETS[wxMode];
    const lit = isNight || (wxOps && wx.lowVisibilityLights);
    if (facilityGlassMatRef.current) {
      facilityGlassMatRef.current.emissiveIntensity = lit ? 0.92 : 0.0;
    }
    if (beaconMatRef.current) {
      const pulse = tankFarmSim.esdActive || tankFarmSim.delugeActive
        ? (Math.sin(state.clock.elapsedTime * 9.0) > 0 ? 3.0 : 0.35)
        : Math.sin(state.clock.elapsedTime * 4.2) > 0.25 ? 2.2 : 0.25;
      beaconMatRef.current.emissiveIntensity = pulse;
    }
  });

  return (
    <group name="Step2-Zone3-TankFarm-Upgraded">
      {/* Containment Dykes, Bunds, OHT-01 & Building Concrete Pads */}
      <mesh
        geometry={dykeConcreteGeo}
        castShadow
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          setSelectedEntity({ kind: 'tankFarm', id: 'ZONE-3' });
        }}
      >
        <meshStandardMaterial
          map={concretePbr.map}
          bumpMap={concretePbr.bumpMap}
          bumpScale={0.03}
          color="#cbd5e1"
          roughness={0.82}
        />
      </mesh>

      {/* Elevated & Ring-Main Process Piping (Click any pipe to activate Blue Subsurface X-Ray Scan!) */}
      <mesh
        geometry={pipeSilverGeo}
        onClick={(e) => {
          e.stopPropagation();
          setPipeXRayActive(true);
          flyToPose({ position: [108, 22, -44], target: [86, -1.5, -69] });
        }}
      >
        <meshStandardMaterial color="#cbd5e1" metalness={0.78} roughness={0.28} />
      </mesh>
      <mesh
        geometry={pipeRedGeo}
        onClick={(e) => {
          e.stopPropagation();
          setPipeXRayActive(true);
          flyToPose({ position: [108, 22, -44], target: [86, -1.5, -69] });
        }}
      >
        <meshStandardMaterial color="#dc2626" metalness={0.35} roughness={0.44} />
      </mesh>
      <mesh geometry={rackSteelGeo} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#475569" metalness={0.58} roughness={0.45} />
      </mesh>
      <mesh geometry={yellowHardwareGeo} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#facc15" roughness={0.44} metalness={0.28} />
      </mesh>
      <mesh geometry={darkHardwareGeo} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#1e293b" roughness={0.62} metalness={0.45} />
      </mesh>
      <mesh geometry={redFireHardwareGeo} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#dc2626" roughness={0.42} />
      </mesh>
      <mesh geometry={gantryTrussGeo} castShadow raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#1e3a8a" metalness={0.52} roughness={0.38} />
      </mesh>
      <mesh geometry={substationPadGeo} receiveShadow raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#64748b" metalness={0.4} roughness={0.58} />
      </mesh>
      <mesh geometry={tankConeRoofGeo} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial color="#f8fafc" roughness={0.42} metalness={0.25} />
      </mesh>
      <mesh geometry={facilityGlassGeo} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial
          ref={facilityGlassMatRef}
          color="#1e3a5f"
          emissive="#fde68a"
          emissiveIntensity={0}
          roughness={0.18}
          metalness={0.68}
        />
      </mesh>

      {/* Zone 3 Perimeter Security Fence Posts */}
      <instancedMesh ref={fenceRef} args={[undefined, undefined, fencePosts.length]} raycast={NO_OP_RAYCAST}>
        <cylinderGeometry args={[0.045, 0.045, 1.15, 6]} />
        <meshStandardMaterial color="#475569" metalness={0.6} roughness={0.45} />
      </instancedMesh>

      {/* 12 Interactive API-650 / Floating Roof / Horton Sphere Storage Tanks */}
      {tanksList.map((tk) => (
        <TankUnitMesh
          key={tk.id}
          tk={tk}
          bumpTex={tankBumpTex}
          onSelectTank={(id) => {
            setSelectedEntity({ kind: 'tank', id });
          }}
        />
      ))}

      {/* Live Sight-Gauge Float Markers (Instanced) */}
      <instancedMesh ref={sightFloatRef} args={[undefined, undefined, cylindricalTanks.length]} raycast={NO_OP_RAYCAST}>
        <boxGeometry args={[0.26, 0.16, 0.12]} />
        <meshBasicMaterial />
      </instancedMesh>

      {/* Repositioned Fire & Hazmat Station (X=84.5, Z=2.0 — strictly west of road curb) */}
      <group
        position={[84.5, 0.56, 2.0]}
        onClick={(e) => {
          e.stopPropagation();
          setSelectedEntity({ kind: 'tankFarm', id: 'ZONE-3' });
        }}
      >
        <mesh position={[0, 1.1, 0]} castShadow receiveShadow>
          <boxGeometry args={[5.4, 2.2, 4.0]} />
          <meshStandardMaterial color="#f1f5f9" roughness={0.62} />
        </mesh>
        <mesh position={[0, 2.3, 0]} raycast={NO_OP_RAYCAST}>
          <boxGeometry args={[5.7, 0.24, 4.3]} />
          <meshStandardMaterial color="#dc2626" roughness={0.48} />
        </mesh>
        <mesh position={[2.72, 0.95, -0.95]} raycast={NO_OP_RAYCAST}>
          <boxGeometry args={[0.08, 1.75, 1.35]} />
          <meshStandardMaterial color="#b91c1c" roughness={0.5} />
        </mesh>
        <mesh position={[2.72, 0.95, 0.95]} raycast={NO_OP_RAYCAST}>
          <boxGeometry args={[0.08, 1.75, 1.35]} />
          <meshStandardMaterial color="#b91c1c" roughness={0.5} />
        </mesh>
        <mesh position={[2.74, 2.55, 0]} rotation={[0, Math.PI / 2, 0]} raycast={NO_OP_RAYCAST}>
          <planeGeometry args={[3.8, 0.85]} />
          <meshStandardMaterial map={fireSignTex} roughness={0.35} />
        </mesh>
      </group>

      {/* Water & Fire Booster Pump Skid Signage (X=117.0, Z=-5.0) */}
      <mesh
        position={[117.0, 2.75, -7.25]}
        rotation={[0, Math.PI, 0]}
        onClick={(e) => {
          e.stopPropagation();
          setSelectedEntity({ kind: 'tankFarm', id: 'ZONE-3' });
        }}
      >
        <planeGeometry args={[5.4, 1.05]} />
        <meshStandardMaterial map={boosterSignTex} roughness={0.35} />
      </mesh>

      {/* Control & PESO Safety Office (X=105.0, Z=-4.5) */}
      <group
        position={[105.0, 0.56, -4.5]}
        onClick={(e) => {
          e.stopPropagation();
          setSelectedEntity({ kind: 'tankFarm', id: 'ZONE-3' });
        }}
      >
        <mesh position={[0, 1.15, 0]} castShadow receiveShadow>
          <boxGeometry args={[5.5, 2.3, 3.35]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.62} />
        </mesh>
        <mesh position={[0, 2.38, 0]} raycast={NO_OP_RAYCAST}>
          <boxGeometry args={[5.9, 0.22, 3.65]} />
          <meshStandardMaterial color="#1d4ed8" roughness={0.48} />
        </mesh>
        <mesh position={[0, 1.35, -1.72]} rotation={[0, Math.PI, 0]} raycast={NO_OP_RAYCAST}>
          <planeGeometry args={[5.2, 1.05]} />
          <meshStandardMaterial map={customsSignTex} roughness={0.35} />
        </mesh>
      </group>

      {/* Fire-Water, Jockey & AFFF Foam Pump House Signboard (X=86.5, Z=-30.5) */}
      <group
        position={[86.5, 0.56, -30.5]}
        onClick={(e) => {
          e.stopPropagation();
          setSelectedEntity({ kind: 'tankFarm', id: 'ZONE-3' });
        }}
      >
        <mesh position={[0, 2.78, 0]} castShadow raycast={NO_OP_RAYCAST}>
          <boxGeometry args={[4.4, 0.24, 6.2]} />
          <meshStandardMaterial color="#0284c7" roughness={0.45} metalness={0.28} />
        </mesh>
        <mesh position={[2.22, 2.35, 0]} rotation={[0, Math.PI / 2, 0]} raycast={NO_OP_RAYCAST}>
          <planeGeometry args={[5.2, 1.1]} />
          <meshStandardMaterial map={pumpSignTex} roughness={0.35} />
        </mesh>
      </group>

      {/* PESO / Customs Gatehouse Booth & Weighbridge Signage (X=104.8, Z=-19.8) */}
      <group
        position={[104.8, 0.56, -19.8]}
        onClick={(e) => {
          e.stopPropagation();
          setSelectedEntity({ kind: 'tankFarm', id: 'ZONE-3' });
        }}
      >
        <mesh position={[0, 1.1, 0]} castShadow>
          <boxGeometry args={[2.6, 2.2, 2.2]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.55} />
        </mesh>
        <mesh position={[0, 2.3, 0]} raycast={NO_OP_RAYCAST}>
          <boxGeometry args={[2.9, 0.2, 2.5]} />
          <meshStandardMaterial color="#0f766e" roughness={0.45} />
        </mesh>
        <mesh position={[0, 2.85, 1.12]} raycast={NO_OP_RAYCAST}>
          <planeGeometry args={[2.8, 0.72]} />
          <meshStandardMaterial map={gateSignTex} roughness={0.35} />
        </mesh>
      </group>

      {/* Relocated Custody Transfer Meter Skid strictly inside Zone 3 contoured boundary (X=104.2, Z=-60.8) */}
      <group
        position={[104.2, 0.56, -60.8]}
        onClick={(e) => {
          e.stopPropagation();
          setPipeXRayActive(true);
          flyToPose({ position: [108, 22, -44], target: [86, -1.5, -69] });
        }}
      >
        <mesh position={[0, 0.58, 0]}>
          <boxGeometry args={[3.0, 0.9, 3.4]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.55} roughness={0.38} />
        </mesh>
        <mesh position={[-1.55, 1.85, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[3.3, 0.85]} />
          <meshStandardMaterial map={meterSignTex} roughness={0.35} />
        </mesh>
      </group>

      {/* 3-Bay Loading Gantry Fascia Sign, Night Canopy Lights, Animated Arms & Grounding LEDs */}
      <group position={[124.5, 0.56, -24.5]}>
        <mesh
          position={[0, 4.1, 1.85]}
          onClick={(e) => {
            e.stopPropagation();
            setSelectedEntity({ kind: 'tankFarm', id: 'ZONE-3' });
          }}
        >
          <planeGeometry args={[18.5, 1.15]} />
          <meshStandardMaterial
            map={gantrySignTex}
            emissive="#ffffff"
            emissiveMap={gantrySignTex}
            emissiveIntensity={nightMode ? 0.55 : 0.08}
            roughness={0.35}
          />
        </mesh>
        {[117.5, 124.5, 131.5].map((bx, idx) => (
          <group key={idx} position={[bx - 124.5, 0, 0]}>
            {/* Animated Loading Arm */}
            <group
              ref={(el) => {
                armRefs.current[idx] = el;
              }}
              position={[0, 3.4, -1.25]}
            >
              <mesh position={[0, 0, 0.72]} raycast={NO_OP_RAYCAST}>
                <boxGeometry args={[0.14, 0.14, 1.45]} />
                <meshStandardMaterial color="#f59e0b" metalness={0.45} roughness={0.35} />
              </mesh>
              <mesh position={[0, -0.55, 1.38]} raycast={NO_OP_RAYCAST}>
                <cylinderGeometry args={[0.05, 0.05, 1.1, 6]} />
                <meshStandardMaterial color="#cbd5e1" metalness={0.75} roughness={0.25} />
              </mesh>
            </group>
            {/* Grounding Interlock Pedestal LED */}
            <mesh position={[1.55, 0.55, -1.55]} raycast={NO_OP_RAYCAST}>
              <boxGeometry args={[0.24, 1.0, 0.24]} />
              <meshStandardMaterial color="#334155" roughness={0.5} />
            </mesh>
            <mesh
              ref={(el) => {
                groundLedRefs.current[idx] = el;
              }}
              position={[1.55, 1.12, -1.55]}
              raycast={NO_OP_RAYCAST}
            >
              <sphereGeometry args={[0.11, 8, 8]} />
              <meshBasicMaterial color="#ef4444" />
            </mesh>
          </group>
        ))}
      </group>

      {/* Main Double-Sided Zone 3 Roadside Signboard on steel legs (X=98.0, Z=-21.2) */}
      <group position={[98.0, 0.56, -21.2]}>
        <mesh
          position={[0, 1.65, 0.085]}
          onClick={(e) => {
            e.stopPropagation();
            setSelectedEntity({ kind: 'tankFarm', id: 'ZONE-3' });
          }}
        >
          <planeGeometry args={[8.1, 1.95]} />
          <meshStandardMaterial map={operatorSignTex} roughness={0.35} />
        </mesh>
        <mesh
          position={[0, 1.65, -0.085]}
          rotation={[0, Math.PI, 0]}
          onClick={(e) => {
            e.stopPropagation();
            setSelectedEntity({ kind: 'tankFarm', id: 'ZONE-3' });
          }}
        >
          <planeGeometry args={[8.1, 1.95]} />
          <meshStandardMaterial map={noSmokingSignTex} roughness={0.35} />
        </mesh>
      </group>

      {/* Road Surface Stencils: 'HAZMAT' & '15' */}
      {[
        { pos: [110.0, 0.566, -15.4] as [number, number, number], tex: hazmatTex },
        { pos: [139.0, 0.566, -15.4] as [number, number, number], tex: speed15Tex },
      ].map((st, idx) => (
        <mesh key={idx} position={st.pos} rotation={[-Math.PI / 2, 0, 0]} raycast={NO_OP_RAYCAST}>
          <planeGeometry args={[2.2, 1.1]} />
          <meshBasicMaterial map={st.tex} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-4} />
        </mesh>
      ))}

      {/* Live Wind Sock Mast beside Gatehouse */}
      <group position={[101.2, 0.56, -18.5]} raycast={NO_OP_RAYCAST}>
        <mesh position={[0, 2.2, 0]}>
          <cylinderGeometry args={[0.05, 0.08, 4.4, 6]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.45} />
        </mesh>
        <group ref={windSockRef} position={[0, 4.3, 0]}>
          <mesh position={[0, 0, 0.65]} rotation={[Math.PI / 2, 0, 0]}>
            <coneGeometry args={[0.24, 1.25, 10, 1, true]} />
            <meshStandardMaterial color="#f97316" side={THREE.DoubleSide} roughness={0.5} />
          </mesh>
        </group>
      </group>

      {/* Aviation Red Obstruction Beacons on OHT-01, Fire Station & 3 Lightning Masts (Batched!) */}
      <instancedMesh ref={beaconInstRef} args={[undefined, undefined, ohtBeaconPositions.length]} raycast={NO_OP_RAYCAST}>
        <sphereGeometry args={[0.16, 8, 8]} />
        <meshStandardMaterial
          ref={beaconMatRef}
          color="#dc2626"
          emissive="#ef4444"
          emissiveIntensity={1.6}
        />
      </instancedMesh>

      {/* Instanced Pipeline Flow Pulses & Deluge Mist */}
      <instancedMesh ref={pipePulseRef} args={[undefined, undefined, 16]} raycast={NO_OP_RAYCAST}>
        <sphereGeometry args={[0.2, 8, 8]} />
        <meshBasicMaterial color="#38bdf8" />
      </instancedMesh>
      <instancedMesh ref={delugeSprayRef} args={[undefined, undefined, 30]} raycast={NO_OP_RAYCAST}>
        <coneGeometry args={[0.9, 1.6, 8]} />
        <meshBasicMaterial color="#bae6fd" transparent opacity={0.52} depthWrite={false} />
      </instancedMesh>

      {/* 4 Interactive Multi-Livery Road Tanker Lorries (TL-01 Water, TL-02 POL, TL-03 Oil, TL-04 Pressurized LPG Bullet) */}
      {tankFarmSim.tankers.map((tl, idx) => {
        const isLpg = tl.tankerKind === 'LPG';
        const isWater = tl.tankerKind === 'WATER';
        const isOil = tl.tankerKind === 'OIL';
        const geos = isLpg ? tankerLpgGeos : tankerGeos;
        const cabColor = isWater ? '#0284c7' : isOil ? '#047857' : isLpg ? '#be123c' : '#ea580c';
        const barrelColor = isLpg ? '#f8fafc' : isWater ? '#bae6fd' : '#e2e8f0';
        const barrelMetal = isLpg || isWater ? 0.28 : 0.82;
        return (
          <group
            key={tl.id}
            ref={(el) => {
              tankerGroupRefs.current[idx] = el;
            }}
            position={[tl.x, tl.y, tl.z]}
            rotation={[0, tl.yaw, 0]}
            onClick={(e) => {
              e.stopPropagation();
              setSelectedEntity({ kind: 'tanker', id: tl.id });
            }}
          >
            <mesh geometry={geos.cabGeo} castShadow>
              <meshStandardMaterial color={cabColor} roughness={0.4} metalness={0.22} />
            </mesh>
            <mesh geometry={geos.tankGeo} castShadow>
              <meshStandardMaterial color={barrelColor} roughness={0.26} metalness={barrelMetal} />
            </mesh>
            {/* Hazard / product color band around tanker barrel */}
            <mesh position={[0, 0.68, -0.35]} rotation={[Math.PI / 2, 0, 0]} raycast={NO_OP_RAYCAST}>
              <cylinderGeometry args={[isLpg ? 0.452 : 0.402, isLpg ? 0.452 : 0.402, 0.44, 14]} />
              <meshStandardMaterial color={tl.bandColor} roughness={0.35} />
            </mesh>
            <mesh geometry={geos.darkGeo} raycast={NO_OP_RAYCAST}>
              <meshStandardMaterial color="#1c1f24" roughness={0.88} />
            </mesh>
            <mesh geometry={geos.rimGeo} raycast={NO_OP_RAYCAST}>
              <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.22} />
            </mesh>

          {/* Left/Right Blinkers, Brake Lights & Day-Mode Strictly Gated Headlights */}
          <mesh
            ref={(el) => {
              tankerSignalRefs.current[idx].leftL = el;
            }}
            position={[-0.36, 0.36, 1.56]}
            visible={false}
            raycast={NO_OP_RAYCAST}
          >
            <boxGeometry args={[0.09, 0.08, 0.06]} />
            <meshBasicMaterial color="#f59e0b" />
          </mesh>
          <mesh
            ref={(el) => {
              tankerSignalRefs.current[idx].leftR = el;
            }}
            position={[0.36, 0.36, 1.56]}
            visible={false}
            raycast={NO_OP_RAYCAST}
          >
            <boxGeometry args={[0.09, 0.08, 0.06]} />
            <meshBasicMaterial color="#f59e0b" />
          </mesh>
          <mesh
            ref={(el) => {
              tankerSignalRefs.current[idx].brake = el;
            }}
            position={[0, 0.28, -1.52]}
            visible={false}
            raycast={NO_OP_RAYCAST}
          >
            <boxGeometry args={[0.62, 0.08, 0.05]} />
            <meshBasicMaterial color="#ef4444" />
          </mesh>
          <mesh
            ref={(el) => {
              tankerSignalRefs.current[idx].head = el;
            }}
            position={[0, 0.34, 1.58]}
            visible={false}
            raycast={NO_OP_RAYCAST}
          >
            <boxGeometry args={[0.56, 0.09, 0.05]} />
            <meshBasicMaterial color="#fef08a" />
          </mesh>
        </group>
        );
      })}
    </group>
  );
}
