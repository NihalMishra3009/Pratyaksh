import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore } from '../../store/usePortStore';
import { WEATHER_PRESETS } from '../../simulation/weatherConfig';
import { NO_OP_RAYCAST } from './sharedAssets';
import { buildMergedGeometry, type GeometryPart } from '../../utils/geoHelpers';
import { buildPolylineRibbonGeometry } from '../../utils/gisProjection';
import {
  getCleanTarmacTextures,
  getLongitudinalCurbTexture,
  getQuayConcreteTextures,
  getRoadArrowTexture,
  getZebraCrosswalkTexture,
} from '../../utils/pbrTextures';
import {
  ARTERIAL_CENTER_X,
  ARTERIAL_CURB_WIDTH,
  ARTERIAL_MEDIAN_WIDTH,
  ARTERIAL_WIDTH,
  buildDashedStripeGeo,
  buildFilletedCornerGeo,
  buildFlatRectGeo,
  ROAD_MARKING_Y,
  sampleSmoothCurve2D,
  SERVICE_LANE_X0,
  SERVICE_LANE_X1,
} from './base/JnpaBaseMap';
import {
  buildTangentArcPath,
  GRAPH_ELEVATION,
  RAIL_CONNECTOR_SPECS,
  RAIL_DATA,
  ROAD_EDGES,
  ROAD_JUNCTIONS,
  ROAD_NODES,
} from '../../simulation/roadGraph';
import {
  BMCT_ROAD_AXES,
  BMCT_ROT_Y,
  BMCT_TOP_Y,
  bmctToWorld,
  BPCL_JETTY_RECT,
} from '../../simulation/bmctLayout';
import { attachCorridorXRayShader } from '../../utils/xrayShader';

function offsetLine2D(pts: [number, number][], offset: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    const rx = -dz / len;
    const rz = dx / len;
    out.push([pts[i][0] + rx * offset, pts[i][1] + rz * offset]);
  }
  return out;
}

export function buildFlatLaneRibbonGeometry(
  pts: [number, number, number][],
  width = 0.14
): THREE.BufferGeometry | null {
  if (pts.length < 2) return null;
  const hw = width * 0.5;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dz = next[2] - prev[2];
    const len = Math.hypot(dx, dz) || 1;
    const rx = -dz / len;
    const rz = dx / len;
    const [x, y, z] = pts[i];
    positions.push(x + rx * hw, y, z + rz * hw);
    positions.push(x - rx * hw, y, z - rz * hw);
    if (i < pts.length - 1) {
      const b = i * 2;
      indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function RoadGraphMesh({
  onSelectSection,
}: {
  onSelectSection: (id: string) => void;
}) {
  const cleanTarmacPbr = useMemo(() => getCleanTarmacTextures(1, 1), []);
  const concretePbr = useMemo(() => getQuayConcreteTextures(false), []);
  const longCurbTex = useMemo(() => getLongitudinalCurbTexture(), []);
  const zebraTex = useMemo(() => getZebraCrosswalkTexture(), []);
  const arrowStraightTex = useMemo(() => getRoadArrowTexture('straight'), []);
  const arrowLeftTex = useMemo(() => getRoadArrowTexture('left'), []);
  const arrowRightTex = useMemo(() => getRoadArrowTexture('right'), []);
  const chevronTex = useMemo(() => getRoadArrowTexture('chevron'), []);

  const {
    tarmacGeo,
    concreteServiceGeo,
    curbsGeo,
    mediansGeo,
    markingsGeo,
    zebraPositions,
    roadArrowMarks,
  } = useMemo(() => {
    const ROAD_BOT = 0.46;
    const surfaceY = GRAPH_ELEVATION.ROAD_SURFACE_Y;
    const apronY = GRAPH_ELEVATION.CONCRETE_APRON_Y;
    const hwLeft = ARTERIAL_CENTER_X - ARTERIAL_WIDTH * 0.5;
    const hwRight = ARTERIAL_CENTER_X + ARTERIAL_WIDTH * 0.5;

    const tarmacParts: GeometryPart[] = [];
    const serviceParts: GeometryPart[] = [];
    const curbParts: GeometryPart[] = [];
    const medianParts: GeometryPart[] = [];
    const markParts: GeometryPart[] = [];

    // 1. Generate continuous tarmac spans directly from ROAD_EDGES
    // (Skip edges built below with unified tangent-arc ribbons / rotated BMCT fillets so ZERO 90-degree box stubs appear!)
    const CURVED_ELSEWHERE_PREFIXES = ['E_TOLL_', 'E_NH4B_', 'E_SH54_', 'E_TOWN_', 'E_BMCT_'];
    for (const edge of ROAD_EDGES) {
      if (edge.kind === 'BRIDGE' || edge.kind === 'RAIL_TRANSFER') continue;
      if (CURVED_ELSEWHERE_PREFIXES.some((p) => edge.id.startsWith(p))) continue;
      const a = ROAD_NODES[edge.from];
      const b = ROAD_NODES[edge.to];
      if (!a || !b) continue;

      const pts: [number, number][] = edge.waypoints
        ? sampleSmoothCurve2D(edge.waypoints, 48, 0.32)
        : [[a.x, a.z], [b.x, b.z]];

      if (edge.kind === 'BMCT_ROAD') {
        const isBpcl = edge.from === 'BPCL_ENTRY' || edge.to === 'BPCL_ENTRY';
        const deckTop = isBpcl ? BPCL_JETTY_RECT.yTop + 0.015 : BMCT_TOP_Y + 0.016;
        const deckBot = isBpcl ? BPCL_JETTY_RECT.yTop - 0.04 : BMCT_TOP_Y - 0.04;
        const g = buildPolylineRibbonGeometry(pts, edge.width, deckBot, deckTop);
        if (g) tarmacParts.push({ geo: g, pos: [0, 0, 0] });
        continue;
      }

      if (edge.kind === 'SERVICE_CONCRETE') {
        const g = buildPolylineRibbonGeometry(pts, edge.width, ROAD_BOT, apronY);
        if (g) serviceParts.push({ geo: g, pos: [0, 0, 0] });
        continue;
      }

      const g = buildPolylineRibbonGeometry(pts, edge.width, ROAD_BOT, surfaceY);
      if (g) tarmacParts.push({ geo: g, pos: [0, 0, 0] });
    }

    // Generalized rotated circular corner fillet patch (THREE.Shape absarc, 24+ segments per corner)
    const buildRotatedCornerFillet = (
      cx: number,
      cz: number,
      ax: number,
      az: number,
      bx: number,
      bz: number,
      r: number,
      topY: number
    ) => {
      const steps = 28;
      // Tangent corner triangle swept with circular arc concave curve filling junction throat
      const shape = new THREE.Shape();
      shape.moveTo(cx, -cz);
      shape.lineTo(cx + ax * r, -(cz + az * r));
      const arcCx = cx + (ax + bx) * r;
      const arcCz = cz + (az + bz) * r;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const angA = Math.atan2(-(cz + az * r - arcCz), cx + ax * r - arcCx);
        const angB = Math.atan2(-(cz + bz * r - arcCz), cx + bx * r - arcCx);
        let dAng = angB - angA;
        while (dAng > Math.PI) dAng -= Math.PI * 2;
        while (dAng < -Math.PI) dAng += Math.PI * 2;
        const ang = angA + dAng * t;
        shape.lineTo(arcCx + Math.cos(ang) * r, -arcCz + Math.sin(ang) * r);
      }
      shape.closePath();
      const geo = new THREE.ShapeGeometry(shape);
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, topY, 0);
      return geo;
    };

    // BMCT Smooth Tangent-Curved Outer Loop, Rounded Interior T-Junctions, Cross-Road & Causeway Y-Fork (ZERO box stubs!)
    const spLx = BMCT_ROAD_AXES.centralSpineLx;
    const perLx = BMCT_ROAD_AXES.eastPerimeterLx;
    const qLx = BMCT_ROAD_AXES.quaysideApronLx;
    const nLz = BMCT_ROAD_AXES.northPerimeterLz;
    const sLz = BMCT_ROAD_AXES.southPerimeterLz;
    const crossLz = BMCT_ROAD_AXES.crossAlleyLz;
    const crossW = BMCT_ROAD_AXES.crossAlleyWidth;
    const bmctTop = BMCT_TOP_Y + 0.018;
    const bmctMarkY = BMCT_TOP_Y + 0.025;
    const bmctBot = BMCT_TOP_Y - 0.03;

    const bmctNorthLoop = buildTangentArcPath(
      [bmctToWorld(perLx, 0.0), bmctToWorld(perLx, nLz), bmctToWorld(spLx, nLz), bmctToWorld(qLx, nLz), bmctToWorld(qLx, 0.0)],
      [8.5, 8.5, 8.5, 8.5, 8.5],
      0.42
    );
    const bmctSouthLoop = buildTangentArcPath(
      [bmctToWorld(qLx, 0.0), bmctToWorld(qLx, sLz), bmctToWorld(spLx, sLz), bmctToWorld(perLx, sLz), bmctToWorld(perLx, 0.0)],
      [8.5, 8.5, 8.5, 8.5, 8.5],
      0.42
    );

    // Central Spine & Transverse Cross-Road continuous straight spans cleanly trimmed to inner edge axes
    const bmctSpineRibbon = buildPolylineRibbonGeometry(
      [bmctToWorld(spLx, nLz), bmctToWorld(spLx, sLz)],
      BMCT_ROAD_AXES.centralSpineWidth,
      bmctBot,
      bmctTop
    );
    if (bmctSpineRibbon) tarmacParts.push({ geo: bmctSpineRibbon, pos: [0, 0, 0] });

    const bmctCrossRibbon = buildPolylineRibbonGeometry(
      [bmctToWorld(qLx, crossLz), bmctToWorld(perLx, crossLz)],
      crossW,
      bmctBot,
      bmctTop
    );
    if (bmctCrossRibbon) tarmacParts.push({ geo: bmctCrossRibbon, pos: [0, 0, 0] });

    // Rotated unit vectors in BMCT local space (+lx = c,-s; +lz = s,c)
    const bC = Math.cos(BMCT_ROT_Y);
    const bS = Math.sin(BMCT_ROT_Y);
    const uX: [number, number] = [bC, -bS];
    const uZ: [number, number] = [bS, bC];

    const addBmctFillet = (lx: number, lz: number, dirX: -1 | 1, dirZ: -1 | 1, r: number) => {
      const [wx, wz] = bmctToWorld(lx, lz);
      tarmacParts.push({
        geo: buildRotatedCornerFillet(wx, wz, uX[0] * dirX, uX[1] * dirX, uZ[0] * dirZ, uZ[1] * dirZ, r, bmctTop),
        pos: [0, 0, 0],
      });
    };

    const spHW = BMCT_ROAD_AXES.centralSpineWidth * 0.5;
    const perHW = BMCT_ROAD_AXES.perimeterLoopWidth * 0.5;
    const qHW = BMCT_ROAD_AXES.quaysideApronWidth * 0.5;
    const crHW = crossW * 0.5;
    // NW & NE fillets at Central Spine x North Loop, SW & SE fillets at Central Spine x South Loop
    addBmctFillet(spLx - spHW, nLz + perHW, -1, 1, 3.8);
    addBmctFillet(spLx + spHW, nLz + perHW, 1, 1, 3.8);
    addBmctFillet(spLx - spHW, sLz - perHW, -1, -1, 3.8);
    addBmctFillet(spLx + spHW, sLz - perHW, 1, -1, 3.8);
    // 4 inner corners at Center 4-Way Intersection (Central Spine x Transverse Cross-Road)
    addBmctFillet(spLx - spHW, crossLz - crHW, -1, -1, 3.2);
    addBmctFillet(spLx + spHW, crossLz - crHW, 1, -1, 3.2);
    addBmctFillet(spLx - spHW, crossLz + crHW, -1, 1, 3.2);
    addBmctFillet(spLx + spHW, crossLz + crHW, 1, 1, 3.2);
    // Quay x Cross-Road (2 east corners) & East Loop x Cross-Road (2 west corners) -> 4 rounded corners on every island!
    addBmctFillet(qLx + qHW, crossLz - crHW, 1, -1, 3.2);
    addBmctFillet(qLx + qHW, crossLz + crHW, 1, 1, 3.2);
    addBmctFillet(perLx - perHW, crossLz - crHW, -1, -1, 3.2);
    addBmctFillet(perLx - perHW, crossLz + crHW, -1, 1, 3.2);

    [bmctNorthLoop.pts, bmctSouthLoop.pts].forEach((loopPts) => {
      const g = buildPolylineRibbonGeometry(loopPts, BMCT_ROAD_AXES.perimeterLoopWidth, bmctBot, bmctTop);
      if (g) tarmacParts.push({ geo: g, pos: [0, 0, 0] });
      const dashG = buildDashedStripeGeo(loopPts, 0.12, bmctMarkY, 1.4, 1.6);
      if (dashG) markParts.push({ geo: dashG, pos: [0, 0, 0] });
      // Continuous yellow-black outer safety curb hugging shared loop curve vertices (no overhang stubs!)
      const outerCurb = buildPolylineRibbonGeometry(offsetLine2D(loopPts, -BMCT_ROAD_AXES.perimeterLoopWidth * 0.5 - 0.12), 0.24, BMCT_TOP_Y - 0.02, BMCT_TOP_Y + 0.06);
      if (outerCurb) curbParts.push({ geo: outerCurb, pos: [0, 0, 0] });
    });
    // Quayside STS Apron smoothly joining North & South quay arcs
    const bmctQuayApron = buildPolylineRibbonGeometry(
      [bmctToWorld(qLx, nLz + 5.0), bmctToWorld(qLx, sLz - 5.0)],
      BMCT_ROAD_AXES.quaysideApronWidth,
      bmctBot,
      bmctTop
    );
    if (bmctQuayApron) tarmacParts.push({ geo: bmctQuayApron, pos: [0, 0, 0] });

    // BMCT Bridge Entry Throat: Flush Tangent Y/T-Fork Deck Polygon (replaces protruding rectangular plazaGeo box!)
    const entryWorld = bmctToWorld(BMCT_ROAD_AXES.entryPlazaLx, BMCT_ROAD_AXES.entryPlazaLz);
    const ySplit = BMCT_ROAD_AXES.causewayMainlandSplit;
    const causewayBridgeArc = buildTangentArcPath([entryWorld, [-56.0, 130.5], ySplit], [9.5, 9.5, 9.5], 0.45);
    const causewayEastLeg = buildTangentArcPath([ySplit, [-31.0, 121.0], [-20.5, 120.0]], [9.5, 9.5, 9.5], 0.45);
    const feederYFlare = buildTangentArcPath([ySplit, [-45.4, 117.6], [-46.5, 112.0], [-46.5, 105.0]], [8.5, 8.5, 8.5, 8.5], 0.45);

    const cyG = buildPolylineRibbonGeometry(causewayBridgeArc.pts, 4.4, ROAD_BOT, 0.665);
    if (cyG) tarmacParts.push({ geo: cyG, pos: [0, 0, 0] });
    const ceG = buildPolylineRibbonGeometry(causewayEastLeg.pts, 4.6, ROAD_BOT, 0.665);
    if (ceG) tarmacParts.push({ geo: ceG, pos: [0, 0, 0] });
    const fyG = buildPolylineRibbonGeometry(feederYFlare.pts, 3.4, ROAD_BOT, 0.665);
    if (fyG) tarmacParts.push({ geo: fyG, pos: [0, 0, 0] });

    // Rounded T-junction fillets where BMCT Causeway meets East Perimeter at (entryPlazaLx, entryPlazaLz)
    addBmctFillet(perLx + perHW, BMCT_ROAD_AXES.entryPlazaLz - 2.3, 1, -1, 4.2);
    addBmctFillet(perLx + perHW, BMCT_ROAD_AXES.entryPlazaLz + 2.3, 1, 1, 4.2);
    // Clean single non-self-intersecting Y-fork throat deck polygon at ySplit & BPCL gore chevron
    const yForkShape = new THREE.Shape();
    yForkShape.moveTo(-45.5, -124.2);
    yForkShape.lineTo(-37.8, -123.6);
    yForkShape.lineTo(-38.5, -118.2);
    yForkShape.lineTo(-47.8, -117.8);
    yForkShape.closePath();
    const yForkGeo = new THREE.ShapeGeometry(yForkShape);
    yForkGeo.rotateX(-Math.PI / 2);
    yForkGeo.translate(0, 0.665, 0);
    tarmacParts.push({ geo: yForkGeo, pos: [0, 0, 0] });

    // Causeway & Feeder dashes (trimmed cleanly outside the Y-fork throat!) + BMCT Central Spine & Cross dashes (omitted inside intersections!)
    const bmctCausewayDash = buildDashedStripeGeo(causewayBridgeArc.pts.slice(3, -3), 0.14, 0.675, 1.4, 1.6);
    if (bmctCausewayDash) markParts.push({ geo: bmctCausewayDash, pos: [0, 0, 0] });

    const bmctSpineDashN = buildDashedStripeGeo(
      [bmctToWorld(spLx, nLz + perHW + 2.2), bmctToWorld(spLx, crossLz - crHW - 2.0)],
      0.14,
      bmctMarkY,
      1.4,
      1.6
    );
    const bmctSpineDashS = buildDashedStripeGeo(
      [bmctToWorld(spLx, crossLz + crHW + 2.0), bmctToWorld(spLx, sLz - perHW - 2.2)],
      0.14,
      bmctMarkY,
      1.4,
      1.6
    );
    const bmctCrossDashW = buildDashedStripeGeo(
      [bmctToWorld(qLx + qHW + 2.0, crossLz), bmctToWorld(spLx - spHW - 2.0, crossLz)],
      0.12,
      bmctMarkY,
      1.2,
      1.4
    );
    const bmctCrossDashE = buildDashedStripeGeo(
      [bmctToWorld(spLx + spHW + 2.0, crossLz), bmctToWorld(perLx - perHW - 2.0, crossLz)],
      0.12,
      bmctMarkY,
      1.2,
      1.4
    );
    [bmctSpineDashN, bmctSpineDashS, bmctCrossDashW, bmctCrossDashE].forEach((dg) => {
      if (dg) markParts.push({ geo: dg, pos: [0, 0, 0] });
    });

    // White stop bars framing BMCT Center 4-Way & Causeway T-junction
    [
      [bmctToWorld(spLx, crossLz - crHW - 1.6), bmctToWorld(spLx + spHW * 0.85, crossLz - crHW - 1.6)],
      [bmctToWorld(spLx - spHW * 0.85, crossLz + crHW + 1.6), bmctToWorld(spLx, crossLz + crHW + 1.6)],
      [bmctToWorld(spLx + spHW + 1.6, crossLz - crHW * 0.85), bmctToWorld(spLx + spHW + 1.6, crossLz)],
      [bmctToWorld(spLx - spHW - 1.6, crossLz), bmctToWorld(spLx - spHW - 1.6, crossLz + crHW * 0.85)],
    ].forEach(([pA, pB]) => {
      const sb = buildPolylineRibbonGeometry([pA, pB], 0.22, bmctMarkY - 0.002, bmctMarkY);
      if (sb) markParts.push({ geo: sb, pos: [0, 0, 0] });
    });

    const feederDash = buildDashedStripeGeo(feederYFlare.pts.slice(4), 0.12, 0.675, 1.1, 1.2);
    if (feederDash) markParts.push({ geo: feederDash, pos: [0, 0, 0] });

    // GTI Bridge Approach Smooth Curved Throat & Dashes
    const gtiApproachCurve = sampleSmoothCurve2D([[-4.2, 71.0], [-27.0, 70.6], [-39.0, 69.2]], 36, 0.35);
    const gtiDash = buildDashedStripeGeo(gtiApproachCurve, 0.13, 0.675, 0.95, 0.8);
    if (gtiDash) markParts.push({ geo: gtiDash, pos: [0, 0, 0] });

    // Smooth tangent-arc curves for Toll Merge -> NH-4B & SH-54 & South Perimeter curve
    const tollArc = buildTangentArcPath(
      [
        [ARTERIAL_CENTER_X, 94.0],
        [ARTERIAL_CENTER_X, 96.5],
        [45.0, 114.0],
        [125.0, 178.0],
        [280.0, 265.0],
        [780.0, 540.0],
      ],
      [14.0, 14.0, 22.0, 22.0, 22.0, 22.0],
      0.8
    );
    const rTollCurve = buildPolylineRibbonGeometry(tollArc.pts, 7.6, ROAD_BOT, surfaceY);
    if (rTollCurve) tarmacParts.push({ geo: rTollCurve, pos: [0, 0, 0] });

    // Symmetrical Flared Toll Plaza Apron centered at (38.8, 105.0) aligned strictly to (ART_96 -> TOLL_PLAZA)
    const tollCx = 38.8;
    const tollCz = 105.0;
    const tDx = 45.0 - ARTERIAL_CENTER_X;
    const tDz = 114.0 - 96.0;
    const tLen = Math.hypot(tDx, tDz);
    const tUx = tDx / tLen;
    const tUz = tDz / tLen;
    const tRx = -tUz;
    const tRz = tUx;
    const flareSamples: { s: number; hw: number }[] = [
      { s: -9.8, hw: 3.8 },
      { s: -6.8, hw: 4.8 },
      { s: -4.2, hw: 5.7 },
      { s: 0.0, hw: 5.7 },
      { s: 4.2, hw: 5.7 },
      { s: 6.8, hw: 4.8 },
      { s: 9.8, hw: 3.8 },
    ];
    {
      const pos: number[] = [];
      const uvs: number[] = [];
      const idx: number[] = [];
      for (let k = 0; k < flareSamples.length; k++) {
        const fs = flareSamples[k];
        const px = tollCx + tUx * fs.s;
        const pz = tollCz + tUz * fs.s;
        const lx = px - tRx * fs.hw;
        const lz = pz - tRz * fs.hw;
        const rx = px + tRx * fs.hw;
        const rz = pz + tRz * fs.hw;
        const uVal = (fs.s + 10) * 0.25;
        // Top quad vertices (2 per cross-section)
        pos.push(lx, surfaceY, lz, rx, surfaceY, rz);
        uvs.push(0, uVal, 1, uVal);
        if (k < flareSamples.length - 1) {
          const b = k * 2;
          idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        }
      }
      const flareG = new THREE.BufferGeometry();
      flareG.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      flareG.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      flareG.setIndex(idx);
      flareG.computeVertexNormals();
      tarmacParts.push({ geo: flareG, pos: [0, 0, 0] });
    }

    // Foreground Entrance Road (SH-54) + Sloped Concrete/Gravel Shoulders + Rounded T-Junction Apron
    const sh54Arc = buildTangentArcPath(
      [
        [45.0, 114.0],
        [40.0, 168.0],
        [32.0, 260.0],
      ],
      [18.0, 22.0, 22.0],
      0.85
    );
    const rSh54Shoulder = buildPolylineRibbonGeometry(sh54Arc.pts, 6.5, ROAD_BOT, surfaceY - 0.032);
    if (rSh54Shoulder) serviceParts.push({ geo: rSh54Shoulder, pos: [0, 0, 0] });
    const rSh54 = buildPolylineRibbonGeometry(sh54Arc.pts, 4.8, ROAD_BOT, surfaceY);
    if (rSh54) tarmacParts.push({ geo: rSh54, pos: [0, 0, 0] });

    // Smooth rounded T-junction apron fillets where SH-54 meets Toll Highway / NH-4B at (45.0, 114.0)
    // (Continuous full tangent turns — zero sliced ribbon ears or protruding corners!)
    const tJuncWestTurn = buildTangentArcPath(
      [
        [tollCx, tollCz],
        [45.0, 114.0],
        [40.0, 168.0],
      ],
      [11.0, 11.0, 11.0],
      0.5
    );
    const tJuncEastTurn = buildTangentArcPath(
      [
        [40.0, 168.0],
        [45.0, 114.0],
        [125.0, 178.0],
      ],
      [11.0, 11.0, 11.0],
      0.5
    );
    const rTJW = buildPolylineRibbonGeometry(tJuncWestTurn.pts, 4.8, ROAD_BOT, surfaceY);
    if (rTJW) tarmacParts.push({ geo: rTJW, pos: [0, 0, 0] });
    const rTJE = buildPolylineRibbonGeometry(tJuncEastTurn.pts, 4.8, ROAD_BOT, surfaceY);
    if (rTJE) tarmacParts.push({ geo: rTJE, pos: [0, 0, 0] });

    // NW coastal corner tangent arc ([-4.2, -55] -> [-4.2, -72] -> [10.6, -72])
    const nwArc = buildTangentArcPath(
      [
        [-4.2, -55.0],
        [-4.2, -72.0],
        [10.6, -72.0],
      ],
      [5.5, 5.5, 5.5],
      1.0
    );
    const rNwArc = buildPolylineRibbonGeometry(nwArc.pts, 3.8, ROAD_BOT, surfaceY);
    if (rNwArc) tarmacParts.push({ geo: rNwArc, pos: [0, 0, 0] });

    // SW Perimeter smooth tangent-arc curve ([10.6, 96] -> [-4.2, 96] -> [-20.5, 120])
    const swPts = sampleSmoothCurve2D(
      [
        [10.6, 96.0],
        [1.5, 96.0],
        [-6.0, 101.0],
        [-13.5, 112.5],
        [-20.5, 120.0],
      ],
      72,
      0.32
    );
    const rSwArc = buildPolylineRibbonGeometry(swPts, 4.8, ROAD_BOT, surfaceY);
    if (rSwArc) tarmacParts.push({ geo: rSwArc, pos: [0, 0, 0] });

    // Township connected streets (smoothly curved loop branching from SH-54 -> East Connector -> NH-4B T-junction, clear of NH-4B)
    const townNorthLoop = buildTangentArcPath(
      [
        [38.7, 182.0],
        [56.0, 182.0],
        [96.0, 182.0],
        [112.0, 193.0],
        [108.0, 208.0],
        [56.0, 208.0],
        [36.5, 208.0],
      ],
      [6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5],
      0.45
    );
    const townNH4bSpur = buildTangentArcPath(
      [
        [112.0, 193.0],
        [112.0, 167.6],
      ],
      [7.5, 7.5],
      0.5
    );
    [townNorthLoop.pts, townNH4bSpur.pts].forEach((tPts) => {
      const g = buildPolylineRibbonGeometry(tPts, 3.4, ROAD_BOT, surfaceY);
      if (g) tarmacParts.push({ geo: g, pos: [0, 0, 0] });
    });

    // 2. Exact Flush Intersection Boxes + Curved Corner Fillets at ROAD_JUNCTIONS
    for (const jn of ROAD_JUNCTIONS) {
      tarmacParts.push({
        geo: buildFlatRectGeo(jn.x - jn.halfW, jn.z - jn.halfD, jn.x + jn.halfW, jn.z + jn.halfD, surfaceY),
        pos: [0, 0, 0],
      });
      if (jn.z > -72 && jn.z < 96) {
        tarmacParts.push(
          { geo: buildFilletedCornerGeo(hwLeft, jn.z - jn.halfD, -1, 0, 0, -1, jn.filletRadius, surfaceY), pos: [0, 0, 0] },
          { geo: buildFilletedCornerGeo(hwLeft, jn.z + jn.halfD, -1, 0, 0, 1, jn.filletRadius, surfaceY), pos: [0, 0, 0] }
        );
      }
    }
    // Corner fillets for North/South perimeter & Open Yard Central Ave (X=10.6)
    tarmacParts.push(
      { geo: buildFilletedCornerGeo(8.3, -70.1, -1, 0, 0, 1, 1.8, surfaceY), pos: [0, 0, 0] },
      { geo: buildFilletedCornerGeo(12.9, -70.1, 1, 0, 0, 1, 1.8, surfaceY), pos: [0, 0, 0] },
      { geo: buildFilletedCornerGeo(8.3, 93.6, -1, 0, 0, -1, 2.25, surfaceY), pos: [0, 0, 0] },
      { geo: buildFilletedCornerGeo(12.9, 93.6, 1, 0, 0, -1, 2.25, surfaceY), pos: [0, 0, 0] },
      { geo: buildFilletedCornerGeo(hwLeft, -70.1, -1, 0, 0, 1, 2.25, surfaceY), pos: [0, 0, 0] },
      { geo: buildFilletedCornerGeo(hwLeft, 93.6, -1, 0, 0, -1, 2.25, surfaceY), pos: [0, 0, 0] },
      { geo: buildFilletedCornerGeo(hwLeft, 98.4, -1, 0, 0, 1, 2.25, surfaceY), pos: [0, 0, 0] }
    );

    // Coastal cross-alley corner fillets
    [
      { z: -49.5, w: 3.2 },
      { z: -21.0, w: 3.2 },
      { z: 17.5, w: 3.6 },
      { z: 43.5, w: 3.4 },
      { z: 71.0, w: 3.6 },
    ].forEach(({ z, w }) => {
      const hw = w * 0.5;
      tarmacParts.push(
        { geo: buildFilletedCornerGeo(-2.3, z - hw, 1, 0, 0, -1, 1.4, surfaceY), pos: [0, 0, 0] },
        { geo: buildFilletedCornerGeo(-2.3, z + hw, 1, 0, 0, 1, 1.4, surfaceY), pos: [0, 0, 0] }
      );
    });

    // 3. Dedicated Concrete Service Lane + Flared Warehouse Turn-In / Turn-Out Aprons (WH-01..05)
    // Aprons tucked strictly in front of each warehouse (zc +- 8.2) so all 5 gap rail connectors stay 100% clear!
    serviceParts.push({
      geo: buildFlatRectGeo(SERVICE_LANE_X0, -73.9, SERVICE_LANE_X1, 97.5, apronY),
      pos: [0, 0, 0],
    });
    [-60, -32, -4, 24, 52].forEach((zc) => {
      serviceParts.push(
        { geo: buildFlatRectGeo(SERVICE_LANE_X1, zc - 8.2, 45.2, zc + 8.2, apronY), pos: [0, 0, 0] },
        { geo: buildFilletedCornerGeo(SERVICE_LANE_X1, zc - 8.2, 0, -1, 1, 0, 1.25, apronY), pos: [0, 0, 0] },
        { geo: buildFilletedCornerGeo(SERVICE_LANE_X1, zc + 8.2, 0, 1, 1, 0, 1.25, apronY), pos: [0, 0, 0] }
      );
    });
    // Merge pockets across eastern highway curb into service lane (including ART_10 between WH-03 & WH-04)
    [
      [-73.9, -70.1],
      [-51.3, -47.7],
      [-22.8, -19.2],
      [8.2, 11.8],
      [15.7, 19.3],
      [41.7, 45.3],
      [69.2, 72.8],
      [93.6, 98.4],
    ].forEach(([z0, z1]) => {
      tarmacParts.push(
        { geo: buildFlatRectGeo(hwRight - 0.1, z0, SERVICE_LANE_X0 + 0.35, z1, surfaceY), pos: [0, 0, 0] },
        { geo: buildFilletedCornerGeo(hwRight, z0, 1, 0, 0, -1, 1.4, surfaceY), pos: [0, 0, 0] },
        { geo: buildFilletedCornerGeo(hwRight, z1, 1, 0, 0, 1, 1.4, surfaceY), pos: [0, 0, 0] }
      );
    });

    // 4. Outer Concrete Curbs (0.6m -> 0.30u) & Raised Yellow-Black Center Medians (1.6m -> 0.80u), gapped strictly at EVERY junction
    const addCurbSpan = (pts: [number, number][], w = ARTERIAL_CURB_WIDTH) => {
      const g = buildPolylineRibbonGeometry(pts, w, 0.48, 0.625);
      if (g) curbParts.push({ geo: g, pos: [0, 0, 0] });
    };
    [
      [-69.0, -58.2],
      [-47.2, -24.2],
      [-17.8, 14.2],
      [20.8, 41.4],
      [45.6, 67.8],
      [74.2, 92.8],
    ].forEach(([z0, z1]) => {
      addCurbSpan([[-6.05, z0], [-6.05, z1]], 0.24);
      addCurbSpan([[-2.35, z0], [-2.35, z1]], 0.24);
    });

    const arterialSpans: [number, number][] = [
      [-67.8, -53.4],
      [-45.6, -24.9],
      [-17.1, 6.4],
      [13.4, 14.1],
      [21.6, 39.5],
      [47.5, 66.9],
      [75.1, 91.3],
    ];
    arterialSpans.forEach(([z0, z1]) => {
      addCurbSpan([[hwLeft - ARTERIAL_CURB_WIDTH * 0.5, z0], [hwLeft - ARTERIAL_CURB_WIDTH * 0.5, z1]]);
      addCurbSpan([[hwRight + ARTERIAL_CURB_WIDTH * 0.5, z0], [hwRight + ARTERIAL_CURB_WIDTH * 0.5, z1]]);
    });

    // Raised medians along Arterial spans, Toll Plaza split, & NH-4B (broken cleanly across (45,114) T-junction!)
    const medianSpans: [number, number][][] = [
      [[ARTERIAL_CENTER_X, -69.8], [ARTERIAL_CENTER_X, -51.5]],
      [[ARTERIAL_CENTER_X, -47.5], [ARTERIAL_CENTER_X, -23.0]],
      [[ARTERIAL_CENTER_X, -19.0], [ARTERIAL_CENTER_X, 8.0]],
      [[ARTERIAL_CENTER_X, 12.0], [ARTERIAL_CENTER_X, 15.5]],
      [[ARTERIAL_CENTER_X, 19.8], [ARTERIAL_CENTER_X, 41.3]],
      [[ARTERIAL_CENTER_X, 45.7], [ARTERIAL_CENTER_X, 68.7]],
      [[ARTERIAL_CENTER_X, 73.3], [ARTERIAL_CENTER_X, 93.2]],
      // Approach median north of T-junction ending smoothly at (42.5, 110.4) before (45, 114)
      [
        [tollCx - tUx * 3.8, tollCz - tUz * 3.8],
        [tollCx + tUx * 6.5, tollCz + tUz * 6.5],
      ],
      // NH-4B median resuming smoothly at (48.4, 116.7) past the T-junction mouth
      sampleSmoothCurve2D(
        [
          [48.4, 116.7],
          [72.0, 136.0],
          [125.0, 178.0],
          [260.0, 252.0],
        ],
        64,
        0.32
      ),
    ];
    medianSpans.forEach((pts) => {
      const mg = buildPolylineRibbonGeometry(pts, ARTERIAL_MEDIAN_WIDTH, 0.50, 0.67);
      if (mg) medianParts.push({ geo: mg, pos: [0, 0, 0] });
    });

    // Rounded yellow-black semicircular bullnose caps at the (45,114) split median ends
    const bullCap = new THREE.CylinderGeometry(ARTERIAL_MEDIAN_WIDTH * 0.5, ARTERIAL_MEDIAN_WIDTH * 0.5, 0.17, 16);
    [
      [tollCx - tUx * 3.8, tollCz - tUz * 3.8],
      [tollCx + tUx * 6.5, tollCz + tUz * 6.5],
      [48.4, 116.7],
    ].forEach(([bx, bz]) => {
      medianParts.push({ geo: bullCap, pos: [bx, 0.585, bz] });
    });
    bullCap.dispose();

    // South perimeter, Toll Plaza outer flared curbs, T-junction rounded fillets & NH-4B + SH-54 curbs
    addCurbSpan(offsetLine2D(swPts.slice(12, 62), 2.52), 0.26);
    addCurbSpan(offsetLine2D(swPts.slice(12, 62), -2.52), 0.26);
    addCurbSpan([[15.2, 93.45], [25.8, 93.45]], 0.26);
    addCurbSpan([[15.2, 98.55], [25.8, 98.55]], 0.26);

    // Flared outer curbs framing BOTH sides of Toll Plaza cleanly connected to (45,114) T-junction & NH-4B
    const tollLeftCurbPts: [number, number][] = flareSamples.map((fs) => [
      tollCx + tUx * fs.s - tRx * (fs.hw + 0.14),
      tollCz + tUz * fs.s - tRz * (fs.hw + 0.14),
    ]);
    const tollRightCurbPts: [number, number][] = flareSamples.map((fs) => [
      tollCx + tUx * fs.s + tRx * (fs.hw + 0.14),
      tollCz + tUz * fs.s + tRz * (fs.hw + 0.14),
    ]);
    addCurbSpan(tollLeftCurbPts, 0.28);
    addCurbSpan(tollRightCurbPts, 0.28);

    // Continuous Admin-side / NH-4B North outer curb seamlessly joined from tollLeftCurbPts[-1]
    const nh4bNorthCurb = buildTangentArcPath(
      [
        tollLeftCurbPts[tollLeftCurbPts.length - 1],
        [49.8, 113.2],
        [74.0, 132.4],
        [127.0, 174.4],
        [260.0, 248.4],
      ],
      [14.0, 16.0, 22.0, 22.0, 22.0],
      0.55
    );
    addCurbSpan(nh4bNorthCurb.pts, 0.28);

    // Smooth tangent circular curb fillets rounding West & East corners of the (45,114) T-junction (zero zigzag spikes!)
    const westTJuncCurb = buildTangentArcPath(
      [
        tollRightCurbPts[tollRightCurbPts.length - 1],
        [41.4, 118.2],
        [39.8, 136.0],
        [37.5, 168.0],
        [29.5, 260.0],
      ],
      [10.0, 12.0, 18.0, 22.0, 22.0],
      0.55
    );
    addCurbSpan(westTJuncCurb.pts, 0.28);

    const eastTJuncCurb = buildTangentArcPath(
      [
        [34.5, 260.0],
        [42.5, 168.0],
        [46.2, 124.2],
        [51.4, 122.4],
        [72.0, 138.8],
        [125.0, 181.2],
        [260.0, 255.2],
      ],
      [22.0, 18.0, 9.0, 12.0, 18.0, 22.0, 22.0],
      0.55
    );
    addCurbSpan(eastTJuncCurb.pts, 0.28);

    // 5. Road Markings Layer (y = ROAD_MARKING_Y, NEVER inside intersection boxes!)
    const addStripe = (pts: [number, number][], w = 0.14) => {
      const g = buildPolylineRibbonGeometry(pts, w, ROAD_MARKING_Y - 0.002, ROAD_MARKING_Y);
      if (g) markParts.push({ geo: g, pos: [0, 0, 0] });
    };
    const addDashed = (pts: [number, number][], w = 0.14, dash = 1.0, gap = 0.85) => {
      const g = buildDashedStripeGeo(pts, w, ROAD_MARKING_Y, dash, gap);
      if (g) markParts.push({ geo: g, pos: [0, 0, 0] });
    };

    // Township street yellow-black outer & inner curbs (trimmed strictly clear of SH-54 and NH-4B mouths)
    const townTrim = townNorthLoop.pts.filter(([px]) => px >= 41.8);
    if (townTrim.length >= 2) {
      addCurbSpan(offsetLine2D(townTrim, 1.84), 0.22);
      addCurbSpan(offsetLine2D(townTrim, -1.84), 0.22);
      addStripe(offsetLine2D(townTrim, 1.5), 0.11);
      addStripe(offsetLine2D(townTrim, -1.5), 0.11);
      addDashed(townTrim, 0.12, 0.9, 0.75);
    }
    const townSpurTrim = townNH4bSpur.pts.filter(([, pz]) => pz >= 171.8 && pz <= 190.0);
    if (townSpurTrim.length >= 2) {
      addCurbSpan(offsetLine2D(townSpurTrim, 1.84), 0.22);
      addCurbSpan(offsetLine2D(townSpurTrim, -1.84), 0.22);
      addDashed(townSpurTrim, 0.12, 0.9, 0.75);
      // Stop bar entering NH-4B at (112, 171.8)
      addStripe([[112.0, 172.0], [113.6, 172.0]], 0.22);
    }
    // Stop bars on Township exits onto SH-54
    addStripe([[41.8, 180.4], [41.8, 182.0]], 0.22);
    addStripe([[39.8, 206.4], [39.8, 208.0]], 0.22);

    const artMarkSpans: [number, number][] = [
      [-69.8, -51.5],
      [-47.5, -23.0],
      [-19.0, 8.0],
      [12.0, 15.5],
      [19.8, 41.3],
      [45.7, 68.7],
      [73.3, 93.2],
    ];
    artMarkSpans.forEach(([z0, z1]) => {
      addStripe([[hwLeft + 0.25, z0], [hwLeft + 0.25, z1]], 0.13);
      addStripe([[hwRight - 0.25, z0], [hwRight - 0.25, z1]], 0.13);
      addDashed([[30.15, z0 + 0.4], [30.15, z1 - 0.4]], 0.13, 1.1, 0.9);
      addDashed([[35.05, z0 + 0.4], [35.05, z1 - 0.4]], 0.13, 1.1, 0.9);
      addStripe([[hwLeft + 0.3, z0 + 0.2], [ARTERIAL_CENTER_X - 0.5, z0 + 0.2]], 0.24);
      addStripe([[ARTERIAL_CENTER_X + 0.5, z1 - 0.2], [hwRight - 0.3, z1 - 0.2]], 0.24);
    });

    // Open Yard Central Ave & Cross-Alleys dashes + stop bars (strictly outside intersections)
    const blvdSpans: [number, number][] = [
      [-69.8, -51.4],
      [-47.6, -22.9],
      [-19.1, 15.4],
      [19.6, 41.5],
      [45.5, 68.9],
      [73.1, 93.3],
    ];
    blvdSpans.forEach(([z0, z1]) => {
      addStripe([[8.45, z0], [8.45, z1]], 0.12);
      addStripe([[12.75, z0], [12.75, z1]], 0.12);
      addDashed([[10.6, z0 + 0.3], [10.6, z1 - 0.3]], 0.13, 0.95, 0.8);
      markParts.push(
        { geo: buildFlatRectGeo(8.5, z0, 10.5, z0 + 0.22, ROAD_MARKING_Y), pos: [0, 0, 0] },
        { geo: buildFlatRectGeo(10.7, z1 - 0.22, 12.7, z1, ROAD_MARKING_Y), pos: [0, 0, 0] }
      );
    });

    [
      { z: -49.5, w: 3.2 },
      { z: -21.0, w: 3.2 },
      { z: 17.5, w: 3.6 },
      { z: 43.5, w: 3.4 },
      { z: 71.0, w: 3.6 },
    ].forEach(({ z, w }) => {
      addDashed([[-2.0, z], [8.0, z]], 0.12, 0.85, 0.75);
      addDashed([[13.2, z], [26.8, z]], 0.12, 0.85, 0.75);
      addStripe([[27.3, z], [27.3, z + w * 0.44]], 0.24);
      addStripe([[-1.9, z - w * 0.44], [-1.9, z]], 0.24);
    });

    addDashed([[1.8, -72.0], [8.0, -72.0]], 0.13, 0.95, 0.8);
    addDashed([[13.2, -72.0], [27.2, -72.0]], 0.13, 0.95, 0.8);
    addDashed([[13.4, 96.0], [27.2, 96.0]], 0.14, 1.05, 0.85);
    addDashed(swPts.slice(6), 0.14, 1.05, 0.85);
    addStripe([[27.3, 96.0], [27.3, 98.2]], 0.24);

    [
      [-69.0, -58.2],
      [-47.2, -24.2],
      [-17.8, 14.2],
      [20.8, 41.4],
      [45.6, 67.8],
      [74.2, 92.8],
    ].forEach(([z0, z1]) => {
      addDashed([[-4.2, z0], [-4.2, z1]], 0.12, 0.9, 0.8);
    });

    // NH-4B lane markings strictly OUTSIDE (45,114) & (112,167.6) T-junction boxes
    const nh4bEastMarkPts = tollArc.pts.filter(([px, pz]) => px > 50.5 && pz > 118.2);
    const nh4bSegA = nh4bEastMarkPts.filter(([px]) => px < 108.5);
    const nh4bSegB = nh4bEastMarkPts.filter(([px]) => px > 115.5);
    [nh4bSegA, nh4bSegB].forEach((seg) => {
      if (seg.length < 2) return;
      addDashed(offsetLine2D(seg, 1.9), 0.13, 1.2, 0.95);
      addDashed(offsetLine2D(seg, -1.9), 0.13, 1.2, 0.95);
      addStripe(offsetLine2D(seg, 3.55), 0.13);
      addStripe(offsetLine2D(seg, -3.55), 0.13);
    });

    // Toll Plaza 4-lane dividers, stop bars & clean outer edges centered on (38.8, 105.0)
    [-3.05, 3.05].forEach((lx) => {
      addDashed(
        [
          [tollCx - tUx * 6.5 + tRx * lx, tollCz - tUz * 6.5 + tRz * lx],
          [tollCx - tUx * 2.2 + tRx * lx, tollCz - tUz * 2.2 + tRz * lx],
        ],
        0.13,
        0.8,
        0.65
      );
      addDashed(
        [
          [tollCx + tUx * 2.2 + tRx * lx, tollCz + tUz * 2.2 + tRz * lx],
          [tollCx + tUx * 6.5 + tRx * lx, tollCz + tUz * 6.5 + tRz * lx],
        ],
        0.13,
        0.8,
        0.65
      );
    });
    // Toll Plaza stop bars before booths & outer white edges
    [-2.0, 2.0].forEach((sz) => {
      addStripe(
        [
          [tollCx + tUx * sz - tRx * 5.2, tollCz + tUz * sz - tRz * 5.2],
          [tollCx + tUx * sz - tRx * 0.6, tollCz + tUz * sz - tRz * 0.6],
        ],
        0.22
      );
      addStripe(
        [
          [tollCx + tUx * sz + tRx * 0.6, tollCz + tUz * sz + tRz * 0.6],
          [tollCx + tUx * sz + tRx * 5.2, tollCz + tUz * sz + tRz * 5.2],
        ],
        0.22
      );
    });

    // Foreground Entrance Road (SH-54): solid white outer edge lines, concentric dashed white centerline, & T-junction stop bar on EAST entering lane!
    const sh54ClearPts = sh54Arc.pts.filter(([, pz]) => pz >= 122.4);
    if (sh54ClearPts.length >= 2) {
      addStripe(offsetLine2D(sh54ClearPts, 2.15), 0.13);
      addStripe(offsetLine2D(sh54ClearPts, -2.15), 0.13);
      addDashed(sh54ClearPts, 0.14, 1.15, 0.9);
      // Northbound T-junction stop bar strictly across the EAST (entering) half-lane (-sbRx points East!)
      const sb0 = sh54ClearPts[0];
      const sb1 = sh54ClearPts[1];
      const sbLen = Math.hypot(sb1[0] - sb0[0], sb1[1] - sb0[1]) || 1;
      const sbRx = -(sb1[1] - sb0[1]) / sbLen;
      const sbRz = (sb1[0] - sb0[0]) / sbLen;
      addStripe([[sb0[0] - sbRx * 0.1, sb0[1] - sbRz * 0.1], [sb0[0] - sbRx * 2.1, sb0[1] - sbRz * 2.1]], 0.28);
    }

    // Properly scaled zebras: [x, y, z, rotY, widthScaleX] (zero overhang past curbs, split across highway medians!)
    const zebras: [number, number, number, number, number][] = [
      [10.6, ROAD_MARKING_Y, -69.2, 0, 0.86],
      [10.6, ROAD_MARKING_Y, 92.8, 0, 0.86],
      // Arterial twin-carriageway zebras cleanly straddling each 3.4u carriageway on either side of center median
      [30.35, ROAD_MARKING_Y, -69.2, 0, 0.78],
      [34.85, ROAD_MARKING_Y, -69.2, 0, 0.78],
      [30.35, ROAD_MARKING_Y, -46.6, 0, 0.78],
      [34.85, ROAD_MARKING_Y, -46.6, 0, 0.78],
      [30.35, ROAD_MARKING_Y, -18.2, 0, 0.78],
      [34.85, ROAD_MARKING_Y, -18.2, 0, 0.78],
      [30.35, ROAD_MARKING_Y, 7.2, 0, 0.78],
      [34.85, ROAD_MARKING_Y, 7.2, 0, 0.78],
      [30.35, ROAD_MARKING_Y, 14.8, 0, 0.78],
      [34.85, ROAD_MARKING_Y, 14.8, 0, 0.78],
      [30.35, ROAD_MARKING_Y, 40.8, 0, 0.78],
      [34.85, ROAD_MARKING_Y, 40.8, 0, 0.78],
      [30.35, ROAD_MARKING_Y, 68.0, 0, 0.78],
      [34.85, ROAD_MARKING_Y, 68.0, 0, 0.78],
      [30.35, ROAD_MARKING_Y, 92.6, 0, 0.78],
      [34.85, ROAD_MARKING_Y, 92.6, 0, 0.78],
      // Cross-alley zebras scaled to 3.0u (0.68 * 4.4) so zero stripes overlap curbs/grass
      [26.8, ROAD_MARKING_Y, -49.5, Math.PI / 2, 0.64],
      [26.8, ROAD_MARKING_Y, -21.0, Math.PI / 2, 0.64],
      [26.8, ROAD_MARKING_Y, 17.5, Math.PI / 2, 0.72],
      [26.8, ROAD_MARKING_Y, 43.5, Math.PI / 2, 0.68],
      [26.8, ROAD_MARKING_Y, 71.0, Math.PI / 2, 0.72],
      // Service-lane entry zebras for all 5 WH-to-Rail Connector throats
      [43.4, ROAD_MARKING_Y, -49.5, Math.PI / 2, 0.68],
      [43.4, ROAD_MARKING_Y, -21.0, Math.PI / 2, 0.68],
      [43.4, ROAD_MARKING_Y, 10.0, Math.PI / 2, 0.68],
      [43.4, ROAD_MARKING_Y, 43.5, Math.PI / 2, 0.68],
      [43.4, ROAD_MARKING_Y, 71.0, Math.PI / 2, 0.68],
      // Toll Gateway staff zebra crossings outside barrier zone (north of Toll Canopy) & SH-54 T-junction crossing
      [tollCx - tUx * 4.8 - tRx * 2.7, ROAD_MARKING_Y, tollCz - tUz * 4.8 - tRz * 2.7, Math.atan2(tUx, tUz), 0.96],
      [tollCx - tUx * 4.8 + tRx * 2.7, ROAD_MARKING_Y, tollCz - tUz * 4.8 + tRz * 2.7, Math.atan2(tUx, tUz), 0.96],
      [44.2, ROAD_MARKING_Y, 121.0, 0, 0.92],
      // Township T-junction pedestrian crossings
      [41.0, ROAD_MARKING_Y, 182.0, Math.PI / 2, 0.68],
      [39.0, ROAD_MARKING_Y, 208.0, Math.PI / 2, 0.68],
    ];

    const arrows: {
      pos: [number, number, number];
      rotY: number;
      size: [number, number];
      kind: 'straight' | 'left' | 'right' | 'chevron';
    }[] = [
      { pos: [30.15, ROAD_MARKING_Y, -56], rotY: Math.PI, size: [1.1, 2.2], kind: 'straight' },
      { pos: [30.15, ROAD_MARKING_Y, -28], rotY: Math.PI, size: [1.1, 2.2], kind: 'straight' },
      { pos: [30.15, ROAD_MARKING_Y, 2], rotY: Math.PI, size: [1.1, 2.2], kind: 'straight' },
      { pos: [30.15, ROAD_MARKING_Y, 58], rotY: Math.PI, size: [1.1, 2.2], kind: 'straight' },
      { pos: [35.05, ROAD_MARKING_Y, -56], rotY: 0, size: [1.1, 2.2], kind: 'straight' },
      { pos: [35.05, ROAD_MARKING_Y, -28], rotY: 0, size: [1.1, 2.2], kind: 'straight' },
      { pos: [35.05, ROAD_MARKING_Y, 2], rotY: 0, size: [1.1, 2.2], kind: 'straight' },
      { pos: [35.05, ROAD_MARKING_Y, 58], rotY: 0, size: [1.1, 2.2], kind: 'straight' },
      { pos: [9.5, ROAD_MARKING_Y, -58], rotY: Math.PI, size: [0.9, 1.8], kind: 'straight' },
      { pos: [11.7, ROAD_MARKING_Y, -58], rotY: 0, size: [0.9, 1.8], kind: 'straight' },
      { pos: [9.5, ROAD_MARKING_Y, 0], rotY: Math.PI, size: [0.9, 1.8], kind: 'straight' },
      { pos: [11.7, ROAD_MARKING_Y, 0], rotY: 0, size: [0.9, 1.8], kind: 'straight' },
      { pos: [9.5, ROAD_MARKING_Y, 84], rotY: Math.PI, size: [0.9, 1.8], kind: 'straight' },
      { pos: [11.7, ROAD_MARKING_Y, 84], rotY: 0, size: [0.9, 1.8], kind: 'straight' },
      { pos: [25.2, ROAD_MARKING_Y, -49.5], rotY: -Math.PI / 2, size: [1.0, 2.0], kind: 'left' },
      { pos: [25.2, ROAD_MARKING_Y, -21.0], rotY: -Math.PI / 2, size: [1.0, 2.0], kind: 'right' },
      { pos: [25.2, ROAD_MARKING_Y, 17.5], rotY: -Math.PI / 2, size: [1.0, 2.0], kind: 'straight' },
      { pos: [25.2, ROAD_MARKING_Y, 43.5], rotY: -Math.PI / 2, size: [1.0, 2.0], kind: 'right' },
      { pos: [25.2, ROAD_MARKING_Y, 71.0], rotY: -Math.PI / 2, size: [1.0, 2.0], kind: 'right' },
      // Directional arrows centered along all 5 WH-to-Rail Connector Corridors
      { pos: [53.5, ROAD_MARKING_Y, -45.8], rotY: Math.PI / 2, size: [0.95, 1.85], kind: 'straight' },
      { pos: [53.0, ROAD_MARKING_Y, -18.0], rotY: Math.PI / 2, size: [0.95, 1.85], kind: 'straight' },
      { pos: [51.5, ROAD_MARKING_Y, 10.0], rotY: Math.PI / 2, size: [0.95, 1.85], kind: 'straight' },
      { pos: [53.5, ROAD_MARKING_Y, 38.2], rotY: Math.PI / 2, size: [0.95, 1.85], kind: 'straight' },
      { pos: [52.0, ROAD_MARKING_Y, 71.0], rotY: Math.PI / 2, size: [0.95, 1.85], kind: 'straight' },
      // Crisp painted chevron gore splitter cleanly inside the BMCT bridge Y-fork mouth
      { pos: [-43.2, 0.675, 121.0], rotY: -0.18, size: [1.3, 2.5], kind: 'chevron' },
      // Toll lane approach directional arrows & SH-54 T-junction turn arrows (oversized skewed chevrons removed)
      { pos: [tollCx - tUx * 3.2 + tRx * 1.61, ROAD_MARKING_Y, tollCz - tUz * 3.2 + tRz * 1.61], rotY: Math.atan2(tUx, tUz), size: [0.95, 1.9], kind: 'straight' },
      { pos: [tollCx - tUx * 3.2 - tRx * 1.61, ROAD_MARKING_Y, tollCz - tUz * 3.2 - tRz * 1.61], rotY: Math.atan2(tUx, tUz) + Math.PI, size: [0.95, 1.9], kind: 'straight' },
      { pos: [45.0, ROAD_MARKING_Y, 125.0], rotY: 0, size: [0.9, 1.8], kind: 'left' },
      { pos: [45.3, ROAD_MARKING_Y, 127.8], rotY: 0, size: [0.9, 1.8], kind: 'right' },
      { pos: [44.2, ROAD_MARKING_Y, 134.0], rotY: 0, size: [1.0, 2.0], kind: 'straight' },
      // Zone 3 Perimeter Access & One-Way Drive-Through Tanker Gantry Loop directional arrows
      { pos: [96.6, ROAD_MARKING_Y, 44.0], rotY: 0.06, size: [0.9, 1.8], kind: 'straight' },
      { pos: [92.1, ROAD_MARKING_Y, 14.0], rotY: Math.PI, size: [0.9, 1.8], kind: 'straight' },
      { pos: [104.0, ROAD_MARKING_Y, -12.1], rotY: -Math.PI / 2, size: [0.9, 1.8], kind: 'straight' },
      { pos: [124.5, ROAD_MARKING_Y, -12.1], rotY: -Math.PI / 2, size: [0.9, 1.8], kind: 'straight' },
      { pos: [124.5, ROAD_MARKING_Y, -14.9], rotY: Math.PI / 2, size: [0.9, 1.8], kind: 'straight' },
      { pos: [110.0, ROAD_MARKING_Y, -17.2], rotY: Math.PI, size: [0.85, 1.7], kind: 'straight' },
      { pos: [124.5, ROAD_MARKING_Y, -24.5], rotY: -Math.PI / 2, size: [0.85, 1.7], kind: 'straight' },
      { pos: [139.0, ROAD_MARKING_Y, -17.2], rotY: 0, size: [0.85, 1.7], kind: 'straight' },
      // Zone 5 SEZ Perimeter Loop, Customs Forecourt Turn-In & Central Transfer Spine arrows
      { pos: [158.0, ROAD_MARKING_Y, -13.9], rotY: -Math.PI / 2, size: [0.9, 1.8], kind: 'straight' },
      { pos: [176.0, ROAD_MARKING_Y, -13.9], rotY: -Math.PI / 2, size: [0.9, 1.8], kind: 'straight' },
      { pos: [182.8, ROAD_MARKING_Y, -16.1], rotY: Math.PI / 2, size: [0.85, 1.7], kind: 'right' },
      { pos: [192.2, ROAD_MARKING_Y, -16.1], rotY: -Math.PI / 2, size: [0.85, 1.7], kind: 'left' },
      { pos: [213.1, ROAD_MARKING_Y, -38.5], rotY: Math.PI, size: [0.9, 1.8], kind: 'straight' },
      { pos: [187.5, ROAD_MARKING_Y, -63.1], rotY: Math.PI / 2, size: [0.9, 1.8], kind: 'straight' },
      { pos: [188.45, ROAD_MARKING_Y, -21.5], rotY: 0, size: [0.82, 1.65], kind: 'left' },
      { pos: [188.45, ROAD_MARKING_Y, -38.5], rotY: 0, size: [0.85, 1.7], kind: 'straight' },
      { pos: [186.55, ROAD_MARKING_Y, -38.5], rotY: Math.PI, size: [0.85, 1.7], kind: 'straight' },
      { pos: [186.55, ROAD_MARKING_Y, -55.5], rotY: Math.PI, size: [0.82, 1.65], kind: 'right' },
    ];

    // 5b. 5 Engineered Curved Warehouse-to-Rail Connectors + Parallel Rail Transfer Lane
    // Seamless single-elevation tarmac (y=ROAD_SURFACE_Y), gapped junction markings, & tangential N1/N5 sweeps
    const railPts = RAIL_DATA.allPts;
    const railTxTarmac = buildPolylineRibbonGeometry(railPts, 3.6, ROAD_BOT, surfaceY);
    if (railTxTarmac) tarmacParts.push({ geo: railTxTarmac, pos: [0, 0, 0] });

    // Continuous East curb & white edge stripe along the railway ballast fence
    addCurbSpan(offsetLine2D(railPts, 1.92), 0.26);
    addStripe(offsetLine2D(railPts, 1.62), 0.11);

    // West curb, West white edge line & dashed center divider split cleanly strictly BETWEEN the 5 T-junctions
    // (Indices along 55-pt railPts: N5=0, N4=13, N3=27, N2=40, N1=54)
    const railClearSpans: [number, number][] = [
      [3, 10],
      [16, 24],
      [30, 37],
      [43, 51],
    ];
    railClearSpans.forEach(([i0, i1]) => {
      const sub = railPts.slice(i0, i1 + 1);
      addCurbSpan(offsetLine2D(sub, -1.92), 0.26);
      addStripe(offsetLine2D(sub, -1.62), 0.11);
      addDashed(sub, 0.13, 1.0, 0.85);
    });

    RAIL_CONNECTOR_SPECS.forEach((spec) => {
      // Build full continuous tarmac starting flush from Arterial East Edge (hwRight = 37.1) across Service Lane to Rail Transfer
      const fullPts: [number, number][] = [[hwRight - 0.1, spec.rawPts[0][1]], ...spec.rawPts.slice(1)];
      const fullRadii = [spec.curveRadius, ...spec.radii.slice(1)];

      // Outer corner connectors (RAIL_CONN_5 & RAIL_CONN_1) sweep tangentially right along the curved Rail Transfer end!
      if (spec.id === 'RAIL_CONN_5') {
        fullPts.push(railPts[1], railPts[2], railPts[3]);
        fullRadii.push(6.0, 6.0, 6.0);
      } else if (spec.id === 'RAIL_CONN_1') {
        fullPts.push(railPts[railPts.length - 2], railPts[railPts.length - 3], railPts[railPts.length - 4]);
        fullRadii.push(7.5, 7.5, 7.5);
      }

      const smooth = buildTangentArcPath(fullPts, fullRadii, 0.45);
      const roadG = buildPolylineRibbonGeometry(smooth.pts, spec.width, ROAD_BOT, surfaceY);
      if (roadG) tarmacParts.push({ geo: roadG, pos: [0, 0, 0] });

      // For middle T-junctions (N4, N3, N2), flare corner fillets into Rail Transfer Lane so T-junctions merge smoothly
      // For middle T-junctions (N4, N3, N2), flare purely with tangent circular fillets (no rectangular cap slab!)
      const joinPt = spec.rawPts[spec.rawPts.length - 1];
      if (spec.id === 'RAIL_CONN_2' || spec.id === 'RAIL_CONN_3' || spec.id === 'RAIL_CONN_4') {
        tarmacParts.push(
          { geo: buildFilletedCornerGeo(joinPt[0] - 1.8, joinPt[1] - 1.8, -1, 0, 0, -1, 1.6, surfaceY), pos: [0, 0, 0] },
          { geo: buildFilletedCornerGeo(joinPt[0] - 1.8, joinPt[1] + 1.8, -1, 0, 0, 1, 1.6, surfaceY), pos: [0, 0, 0] }
        );
      }

      // Trim curbs & road markings cleanly east of Service Lane (X >= 43.2):
      // Outer corner loops (RAIL_CONN_1 & RAIL_CONN_5) wrap smoothly all the way into railClearSpans; middle T-junctions stop cleanly before railTx
      const isCornerLoop = spec.id === 'RAIL_CONN_1' || spec.id === 'RAIL_CONN_5';
      const corridorOnly = isCornerLoop
        ? smooth.pts.filter(([px]) => px >= SERVICE_LANE_X1 + 0.15)
        : smooth.pts.filter(([px]) => px >= SERVICE_LANE_X1 + 0.15 && px <= joinPt[0] - 2.15);
      if (corridorOnly.length >= 2) {
        if (isCornerLoop) {
          // Outer curb + stripe follow smoothly around corner; inner curb stops cleanly before railTx west edge
          const innerTrim = corridorOnly.filter(([px]) => px <= joinPt[0] - 2.2);
          if (spec.id === 'RAIL_CONN_5') {
            addCurbSpan(offsetLine2D(corridorOnly, -(spec.width * 0.5 + 0.14)), 0.26);
            addStripe(offsetLine2D(corridorOnly, -(spec.width * 0.5 - 0.18)), 0.11);
            if (innerTrim.length >= 2) {
              addCurbSpan(offsetLine2D(innerTrim, spec.width * 0.5 + 0.14), 0.26);
              addStripe(offsetLine2D(innerTrim, spec.width * 0.5 - 0.18), 0.11);
            }
          } else {
            addCurbSpan(offsetLine2D(corridorOnly, spec.width * 0.5 + 0.14), 0.26);
            addStripe(offsetLine2D(corridorOnly, spec.width * 0.5 - 0.18), 0.11);
            if (innerTrim.length >= 2) {
              addCurbSpan(offsetLine2D(innerTrim, -(spec.width * 0.5 + 0.14)), 0.26);
              addStripe(offsetLine2D(innerTrim, -(spec.width * 0.5 - 0.18)), 0.11);
            }
          }
          addDashed(corridorOnly, 0.13, 0.95, 0.8);
        } else {
          addCurbSpan(offsetLine2D(corridorOnly, spec.width * 0.5 + 0.14), 0.26);
          addCurbSpan(offsetLine2D(corridorOnly, -(spec.width * 0.5 + 0.14)), 0.26);
          addStripe(offsetLine2D(corridorOnly, spec.width * 0.5 - 0.18), 0.11);
          addStripe(offsetLine2D(corridorOnly, -(spec.width * 0.5 - 0.18)), 0.11);
          addDashed(corridorOnly, 0.13, 0.95, 0.8);

          const b0 = corridorOnly[corridorOnly.length - 1];
          const b1 = corridorOnly[corridorOnly.length - 2];
          const lenB = Math.hypot(b0[0] - b1[0], b0[1] - b1[1]) || 1;
          addStripe([[b0[0], b0[1]], [b0[0] - (-(b0[1] - b1[1]) / lenB) * 1.5, b0[1] - ((b0[0] - b1[0]) / lenB) * 1.5]], 0.24);
        }

        // White stop bar leaving Service Lane onto connector
        const a0 = corridorOnly[0];
        const a1 = corridorOnly[1];
        const lenA = Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) || 1;
        addStripe([[a0[0], a0[1]], [a0[0] + (-(a1[1] - a0[1]) / lenA) * 1.5, a0[1] + ((a1[0] - a0[0]) / lenA) * 1.5]], 0.24);
      }
    });

    // 5c. Smooth Wide Tangent Arc ROB East Ramp (91.5,66.5) -> Zone 3 Elbow -> Tank Farm Road -> SEZ Loop
    const eastRoadArc = buildTangentArcPath(
      [
        [91.2, 66.5],
        [99.2, 66.5],
        [95.5, 34.0],
        [93.5, 6.0],
        [93.5, -13.5],
        [110.0, -13.5],
        [139.0, -13.5],
        [164.0, -15.0],
      ],
      [9.5, 9.5, 8.0, 6.9, 6.9, 6.9, 6.9, 6.9],
      0.35
    );
    const eastRoadTarmac = buildPolylineRibbonGeometry(eastRoadArc.pts, 5.6, ROAD_BOT, surfaceY);
    if (eastRoadTarmac) tarmacParts.push({ geo: eastRoadTarmac, pos: [0, 0, 0] });

    // Split helper so driveway/junction gaps never bridge curb/stripe lines diagonally
    const splitEastSpan = (pts: [number, number][], pred: (p: [number, number]) => boolean): [number, number][][] => {
      const spans: [number, number][][] = [];
      let cur: [number, number][] = [];
      for (const pt of pts) {
        if (pred(pt)) {
          cur.push(pt);
        } else {
          if (cur.length >= 2) spans.push(cur);
          cur = [];
        }
      }
      if (cur.length >= 2) spans.push(cur);
      return spans;
    };

    // Outer/Right-side continuous curb + white edge line along ROB_EAST -> Elbow -> Tank Farm -> SEZ
    const isEastOuterHillGapFree = ([px, pz]: [number, number]) => !(px < 96.5 && pz >= 31.8 && pz <= 36.4);
    splitEastSpan(offsetLine2D(eastRoadArc.pts, 2.94), isEastOuterHillGapFree).forEach((seg) => addCurbSpan(seg, 0.26));
    splitEastSpan(offsetLine2D(eastRoadArc.pts, 2.55), isEastOuterHillGapFree).forEach((seg) => addStripe(seg, 0.12));

    const isEastGapFree = ([px, pz]: [number, number]) => {
      if (pz < -10.0 && px >= 107.2 && px <= 112.8) return false;
      if (pz < -10.0 && px >= 136.2 && px <= 141.8) return false;
      if (px >= 161.2) return false;
      return true;
    };
    const isEastInnerCurbGapFree = ([px, pz]: [number, number]) => {
      if (!isEastGapFree([px, pz])) return false;
      // Clear Fire Station driveway west curb (X=90.5, Z=-0.4..4.4) & Control Office / Booster Skid driveways south curb
      if (px < 93.0 && pz >= -0.4 && pz <= 4.4) return false;
      if (pz > -12.0 && pz < -9.5 && ((px >= 100.8 && px <= 109.2) || (px >= 112.2 && px <= 121.8))) return false;
      return true;
    };
    const westNorthCurb = offsetLine2D(eastRoadArc.pts, -2.94);
    const westNorthEdge = offsetLine2D(eastRoadArc.pts, -2.55);
    splitEastSpan(westNorthCurb, isEastInnerCurbGapFree).forEach((seg) => addCurbSpan(seg, 0.26));
    splitEastSpan(westNorthEdge, isEastInnerCurbGapFree).forEach((seg) => addStripe(seg, 0.12));
    splitEastSpan(eastRoadArc.pts, isEastGapFree).forEach((seg) => addDashed(seg, 0.14, 1.4, 1.6));

    // Curved asphalt fillets for Hill Track T-junction (98.4, 34.0) & Fire Station / Control Office / Booster Skid driveways
    tarmacParts.push(
      { geo: buildFilletedCornerGeo(98.4, 31.8, 1, 0, 0, -1, 1.5, surfaceY), pos: [0, 0, 0] },
      { geo: buildFilletedCornerGeo(98.4, 36.2, 1, 0, 0, 1, 1.5, surfaceY), pos: [0, 0, 0] },
      { geo: buildFilletedCornerGeo(90.6, -0.4, -1, 0, 0, -1, 1.5, surfaceY), pos: [0, 0, 0] },
      { geo: buildFilletedCornerGeo(90.6, 4.4, -1, 0, 0, 1, 1.5, surfaceY), pos: [0, 0, 0] },
      { geo: buildFilletedCornerGeo(100.9, -10.7, -1, 0, 0, 1, 1.5, surfaceY), pos: [0, 0, 0] },
      { geo: buildFilletedCornerGeo(109.1, -10.7, 1, 0, 0, 1, 1.5, surfaceY), pos: [0, 0, 0] },
      { geo: buildFilletedCornerGeo(112.3, -10.7, -1, 0, 0, 1, 1.5, surfaceY), pos: [0, 0, 0] },
      { geo: buildFilletedCornerGeo(121.7, -10.7, 1, 0, 0, 1, 1.5, surfaceY), pos: [0, 0, 0] }
    );
    // Flush concrete driveway aprons linking isolated Fire Station, Control & PESO Office & Booster Skid to curbs
    serviceParts.push(
      { geo: buildFlatRectGeo(86.8, -0.4, 91.4, 4.4, apronY), pos: [0, 0, 0] },
      { geo: buildFlatRectGeo(100.8, -11.2, 109.2, -5.8, apronY), pos: [0, 0, 0] },
      { geo: buildFlatRectGeo(112.2, -11.2, 121.8, -6.2, apronY), pos: [0, 0, 0] }
    );

    // Curved asphalt fillets & white stop bars + crosswalks at Zone 3 Entry (X=110) and Exit (X=139)
    [110.0, 139.0].forEach((gx) => {
      tarmacParts.push(
        { geo: buildFilletedCornerGeo(gx - 2.1, -16.3, -1, 0, 0, -1, 1.5, surfaceY), pos: [0, 0, 0] },
        { geo: buildFilletedCornerGeo(gx + 2.1, -16.3, 1, 0, 0, -1, 1.5, surfaceY), pos: [0, 0, 0] }
      );
      zebras.push([gx, ROAD_MARKING_Y, -16.8, 0, 0.9]);
    });
    // Weighbridge & Perimeter stop bars
    addStripe([[110.0, -17.6], [111.9, -17.6]], 0.24);
    addStripe([[137.1, -17.6], [139.0, -17.6]], 0.24);
    addStripe([[106.5, -13.5], [106.5, -10.9]], 0.24);
    addStripe([[142.5, -16.1], [142.5, -13.5]], 0.24);

    // One-way Drive-Through Tanker Gantry Loop (X=110..139, Z=-13.5..-24.5, width 4.2 = 8.5m class)
    const tankLoopArc = buildTangentArcPath(
      [
        [110.0, -13.5],
        [110.0, -19.5],
        [110.0, -24.5],
        [139.0, -24.5],
        [139.0, -19.5],
        [139.0, -13.5],
      ],
      [4.5, 4.5, 4.5, 4.5, 4.5, 4.5],
      0.42
    );
    const tankLoopTarmac = buildPolylineRibbonGeometry(tankLoopArc.pts, 4.2, ROAD_BOT, surfaceY);
    if (tankLoopTarmac) tarmacParts.push({ geo: tankLoopTarmac, pos: [0, 0, 0] });
    const tankLoopClear = tankLoopArc.pts.filter(([, pz]) => pz <= -17.0);
    if (tankLoopClear.length >= 2) {
      addCurbSpan(offsetLine2D(tankLoopClear, 2.24), 0.22);
      addCurbSpan(offsetLine2D(tankLoopClear, -2.24), 0.22);
      addStripe(offsetLine2D(tankLoopClear, 1.92), 0.11);
      addStripe(offsetLine2D(tankLoopClear, -1.92), 0.11);
      addDashed(tankLoopClear, 0.12, 1.1, 1.2);
    }

    // ZONE 5 SEZ Smooth Curved Perimeter Loop (width = 4.6, R = 7.0 = 14m class) + Central Transfer Spine (X=187.5)
    const sezLoopArc = buildTangentArcPath(
      [
        [164.0, -15.0],
        [212.0, -15.0],
        [212.0, -62.0],
        [164.0, -62.0],
        [164.0, -15.0],
      ],
      [7.0, 7.0, 7.0, 7.0, 7.0],
      0.42
    );
    const sezTarmac = buildPolylineRibbonGeometry(sezLoopArc.pts, 4.6, ROAD_BOT, surfaceY);
    if (sezTarmac) tarmacParts.push({ geo: sezTarmac, pos: [0, 0, 0] });

    // Central SEZ Transfer Spine (X=187.5, Z=-62..-15, width=3.8) + Customs Forecourt turn-in apron
    const sezSpineTarmac = buildPolylineRibbonGeometry(
      [
        [187.5, -15.0],
        [187.5, -62.0],
      ],
      3.8,
      ROAD_BOT,
      surfaceY
    );
    if (sezSpineTarmac) tarmacParts.push({ geo: sezSpineTarmac, pos: [0, 0, 0] });
    const customsApronTarmac = buildPolylineRibbonGeometry(
      [
        [173.8, -16.8],
        [173.8, -20.2],
      ],
      6.4,
      ROAD_BOT,
      surfaceY
    );
    if (customsApronTarmac) tarmacParts.push({ geo: customsApronTarmac, pos: [0, 0, 0] });
    tarmacParts.push(
      { geo: buildFilletedCornerGeo(185.6, -17.3, -1, 0, 0, -1, 2.2, surfaceY), pos: [0, 0, 0] },
      { geo: buildFilletedCornerGeo(189.4, -17.3, 1, 0, 0, -1, 2.2, surfaceY), pos: [0, 0, 0] },
      { geo: buildFilletedCornerGeo(185.6, -59.7, -1, 0, 0, 1, 2.2, surfaceY), pos: [0, 0, 0] },
      { geo: buildFilletedCornerGeo(189.4, -59.7, 1, 0, 0, 1, 2.2, surfaceY), pos: [0, 0, 0] },
      { geo: buildFilletedCornerGeo(170.6, -17.3, -1, 0, 0, -1, 1.8, surfaceY), pos: [0, 0, 0] },
      { geo: buildFilletedCornerGeo(177.0, -17.3, 1, 0, 0, -1, 1.8, surfaceY), pos: [0, 0, 0] }
    );

    // Clear entire rounded T-junction fillet mouth (±4.15m) + Emergency Exit & Customs Forecourt mouth
    const isSezSpineGapFree = ([px, pz]: [number, number]) => {
      if (Math.hypot(px - 164.0, pz + 15.0) <= 3.6) return false;
      if (Math.abs(px - 187.5) <= 4.15 && (pz > -20.5 || pz < -56.5)) return false;
      if (px >= 168.7 && px <= 178.9 && pz > -20.5) return false;
      return true;
    };
    const isSezOuterGapFree = ([px, pz]: [number, number]) => {
      if (Math.hypot(px - 164.0, pz + 15.0) <= 3.6) return false;
      // Clear North Emergency Exit gate throat at X=187.5, Z=-64.3
      if (Math.abs(px - 187.5) <= 3.2 && pz < -62.5) return false;
      return true;
    };
    const isSezCenterDashGapFree = ([px, pz]: [number, number]) => {
      if (Math.hypot(px - 164.0, pz + 15.0) <= 3.6) return false;
      if (Math.abs(px - 187.5) <= 3.9 && (pz > -20.5 || pz < -56.5)) return false;
      return true;
    };
    // Along clockwise SEZ loop (164,-15)->(212,-15)->(212,-62)->(164,-62): +offset points OUTSIDE, -offset points INSIDE
    splitEastSpan(offsetLine2D(sezLoopArc.pts, 2.44), isSezOuterGapFree).forEach((seg) => addCurbSpan(seg, 0.24));
    splitEastSpan(offsetLine2D(sezLoopArc.pts, -2.44), isSezSpineGapFree).forEach((seg) => addCurbSpan(seg, 0.24));
    splitEastSpan(offsetLine2D(sezLoopArc.pts, 2.08), isSezOuterGapFree).forEach((seg) => addStripe(seg, 0.11));
    splitEastSpan(offsetLine2D(sezLoopArc.pts, -2.08), isSezSpineGapFree).forEach((seg) => addStripe(seg, 0.11));
    splitEastSpan(sezLoopArc.pts, isSezCenterDashGapFree).forEach((seg) => addDashed(seg, 0.13, 1.2, 1.2));

    // Transfer Spine stripes, dashes & T-junction stop bars + crosswalks (trimmed strictly outside T-junction mouths)
    const spineClear: [number, number][] = [
      [187.5, -57.2],
      [187.5, -19.8],
    ];
    addStripe(offsetLine2D(spineClear, 1.65), 0.11);
    addStripe(offsetLine2D(spineClear, -1.65), 0.11);
    addDashed(spineClear, 0.12, 1.0, 1.0);
    addStripe([[187.5, -19.8], [189.25, -19.8]], 0.22);
    addStripe([[185.75, -57.2], [187.5, -57.2]], 0.22);
    addStripe([[160.2, -15.0], [160.2, -12.6]], 0.24);
    zebras.push(
      [156.5, ROAD_MARKING_Y, -15.0, Math.PI / 2, 0.92],
      [187.5, ROAD_MARKING_Y, -18.7, 0, 0.8],
      [187.5, ROAD_MARKING_Y, -58.3, 0, 0.8]
    );

    const tarmacMerged = buildMergedGeometry(tarmacParts);
    tarmacParts.forEach((p) => p.geo.dispose());
    const serviceMerged = buildMergedGeometry(serviceParts);
    serviceParts.forEach((p) => p.geo.dispose());
    const curbsMerged = buildMergedGeometry(curbParts);
    curbParts.forEach((p) => p.geo.dispose());
    const mediansMerged = buildMergedGeometry(medianParts);
    medianParts.forEach((p) => p.geo.dispose());
    const marksMerged = buildMergedGeometry(markParts);
    markParts.forEach((p) => p.geo.dispose());

    return {
      tarmacGeo: tarmacMerged,
      concreteServiceGeo: serviceMerged,
      curbsGeo: curbsMerged,
      mediansGeo: mediansMerged,
      markingsGeo: marksMerged,
      zebraPositions: zebras,
      roadArrowMarks: arrows,
    };
  }, []);

  const zebraRef = useRef<THREE.InstancedMesh>(null);
  const arrowStraightRef = useRef<THREE.InstancedMesh>(null);
  const arrowLeftRef = useRef<THREE.InstancedMesh>(null);
  const arrowRightRef = useRef<THREE.InstancedMesh>(null);
  const arrowChevronRef = useRef<THREE.InstancedMesh>(null);

  const arrowGroups = useMemo(
    () => ({
      straight: roadArrowMarks.filter((m) => m.kind === 'straight'),
      left: roadArrowMarks.filter((m) => m.kind === 'left'),
      right: roadArrowMarks.filter((m) => m.kind === 'right'),
      chevron: roadArrowMarks.filter((m) => m.kind === 'chevron'),
    }),
    [roadArrowMarks]
  );

  const tarmacMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const serviceMatRef = useRef<THREE.MeshStandardMaterial>(null);
  useLayoutEffect(() => {
    if (tarmacMatRef.current) attachCorridorXRayShader(tarmacMatRef.current, 'surface');
    if (serviceMatRef.current) attachCorridorXRayShader(serviceMatRef.current, 'surface');
  }, []);
  const wetnessRef = useRef(0);
  const roadColorScratch = useMemo(
    () => ({
      dryTarmac: new THREE.Color('#ffffff'),
      wetTarmac: new THREE.Color('#8a94a0'),
      drySvc: new THREE.Color('#b2ada5'),
      wetSvc: new THREE.Color('#7c8288'),
    }),
    []
  );

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const { weatherMode } = usePortStore.getState();
    const targetWet = WEATHER_PRESETS[weatherMode].wetRoadFactor;
    wetnessRef.current = THREE.MathUtils.damp(wetnessRef.current, targetWet, 2.5, dt);
    const w = wetnessRef.current;

    if (tarmacMatRef.current) {
      tarmacMatRef.current.roughness = 0.86 * (1 - w) + 0.22 * w;
      tarmacMatRef.current.metalness = 0.02 + 0.18 * w;
      tarmacMatRef.current.color.copy(roadColorScratch.dryTarmac).lerp(roadColorScratch.wetTarmac, w);
    }
    if (serviceMatRef.current) {
      serviceMatRef.current.roughness = 0.85 * (1 - w) + 0.28 * w;
      serviceMatRef.current.metalness = 0.02 + 0.14 * w;
      serviceMatRef.current.color.copy(roadColorScratch.drySvc).lerp(roadColorScratch.wetSvc, w);
    }
  });
  useLayoutEffect(() => {
    if (!zebraRef.current) return;
    const dummy = new THREE.Object3D();
    zebraPositions.forEach((p, i) => {
      dummy.position.set(p[0], p[1], p[2]);
      dummy.rotation.set(-Math.PI / 2, 0, p[3]);
      dummy.scale.set(p[4], 1, 1);
      dummy.updateMatrix();
      zebraRef.current!.setMatrixAt(i, dummy.matrix);
    });
    zebraRef.current.instanceMatrix.needsUpdate = true;
    zebraRef.current.matrixAutoUpdate = false;
  }, [zebraPositions]);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const bindBatch = (
      mesh: THREE.InstancedMesh | null,
      items: typeof roadArrowMarks
    ) => {
      if (!mesh || items.length === 0) return;
      items.forEach((mk, i) => {
        dummy.position.set(mk.pos[0], mk.pos[1], mk.pos[2]);
        dummy.rotation.set(-Math.PI / 2, 0, mk.rotY);
        dummy.scale.set(mk.size[0], mk.size[1], 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.matrixAutoUpdate = false;
    };
    bindBatch(arrowStraightRef.current, arrowGroups.straight);
    bindBatch(arrowLeftRef.current, arrowGroups.left);
    bindBatch(arrowRightRef.current, arrowGroups.right);
    bindBatch(arrowChevronRef.current, arrowGroups.chevron);
  }, [arrowGroups]);

  return (
    <group name="Unified-RoadGraph-Network">
      <mesh
        geometry={tarmacGeo}
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          onSelectSection('SEC-D');
        }}
      >
        <meshStandardMaterial
          ref={tarmacMatRef}
          map={cleanTarmacPbr.map}
          bumpMap={cleanTarmacPbr.bumpMap}
          bumpScale={0.025}
          roughness={0.86}
          polygonOffset
          polygonOffsetFactor={-2}
          polygonOffsetUnits={-2}
        />
      </mesh>

      <mesh
        geometry={concreteServiceGeo}
        receiveShadow
        raycast={NO_OP_RAYCAST}
      >
        <meshStandardMaterial
          ref={serviceMatRef}
          map={concretePbr.map}
          bumpMap={concretePbr.bumpMap}
          bumpScale={0.025}
          color="#b2ada5"
          roughness={0.85}
          polygonOffset
          polygonOffsetFactor={-1}
          polygonOffsetUnits={-1}
        />
      </mesh>

      <mesh geometry={curbsGeo} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial map={longCurbTex} roughness={0.62} />
      </mesh>
      <mesh geometry={mediansGeo} receiveShadow raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial map={longCurbTex} roughness={0.62} />
      </mesh>

      <mesh geometry={markingsGeo} raycast={NO_OP_RAYCAST}>
        <meshStandardMaterial
          color="#f8fafc"
          roughness={0.72}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-4}
          polygonOffsetUnits={-4}
        />
      </mesh>

      <instancedMesh ref={zebraRef} args={[undefined, undefined, zebraPositions.length]} raycast={NO_OP_RAYCAST}>
        <planeGeometry args={[4.4, 1.5]} />
        <meshStandardMaterial
          map={zebraTex}
          transparent
          roughness={0.82}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-4}
          polygonOffsetUnits={-4}
        />
      </instancedMesh>

      {[
        { ref: arrowStraightRef, list: arrowGroups.straight, tex: arrowStraightTex, key: 'straight' },
        { ref: arrowLeftRef, list: arrowGroups.left, tex: arrowLeftTex, key: 'left' },
        { ref: arrowRightRef, list: arrowGroups.right, tex: arrowRightTex, key: 'right' },
        { ref: arrowChevronRef, list: arrowGroups.chevron, tex: chevronTex, key: 'chevron' },
      ].map(
        (b) =>
          b.list.length > 0 && (
            <instancedMesh
              key={`rg-arr-batch-${b.key}`}
              ref={b.ref}
              args={[undefined, undefined, b.list.length]}
              raycast={NO_OP_RAYCAST}
            >
              <planeGeometry args={[1, 1]} />
              <meshStandardMaterial
                map={b.tex}
                transparent
                roughness={0.76}
                depthWrite={false}
                polygonOffset
                polygonOffsetFactor={-4}
                polygonOffsetUnits={-4}
              />
            </instancedMesh>
          )
      )}
    </group>
  );
}
