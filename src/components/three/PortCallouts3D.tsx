import { useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore } from '../../store/usePortStore';
import { usePortOpsStore } from '../../store/usePortOpsStore';
import { getRoleViewConfig } from '../../config/roleViews';
import { liveTrainLocos } from './step3/step3Sync';

export interface CalloutAnchor {
  id:
    | 'dock01'
    | 'dock02'
    | 'dock03'
    | 'dock04'
    | 'qc01'
    | 'qc02'
    | 'qc03'
    | 'openYard'
    | 'blockA'
    | 'blockB'
    | 'blockC'
    | 'blockD'
    | 'wh01'
    | 'wh02'
    | 'wh03'
    | 'wh04'
    | 'wh05'
    | 'rail'
    | 'gateNorth'
    | 'gateSouth';
  worldPos: [number, number, number];
  maxDist: number;
}

export const CALLOUT_ANCHORS: CalloutAnchor[] = [
  { id: 'dock01', worldPos: [-14, 7.5, -74], maxDist: 680 },
  { id: 'dock02', worldPos: [-68, 7.5, 8], maxDist: 680 },
  { id: 'dock03', worldPos: [-42, 7.5, -36], maxDist: 680 },
  { id: 'dock04', worldPos: [-26, 7.5, -56], maxDist: 680 },
  { id: 'qc01', worldPos: [-18, 12.5, -70], maxDist: 680 },
  { id: 'qc02', worldPos: [-30, 12.5, -50], maxDist: 680 },
  { id: 'qc03', worldPos: [-48, 12.5, -26], maxDist: 680 },
  { id: 'openYard', worldPos: [-2, 6.2, 18], maxDist: 420 },
  { id: 'blockA', worldPos: [-4, 5.4, -18], maxDist: 380 },
  { id: 'blockB', worldPos: [14, 5.4, -14], maxDist: 380 },
  { id: 'blockC', worldPos: [-2, 5.4, 8], maxDist: 380 },
  { id: 'blockD', worldPos: [16, 5.4, 22], maxDist: 380 },
  { id: 'wh01', worldPos: [52, 6.2, -60], maxDist: 420 },
  { id: 'wh02', worldPos: [52, 6.2, -32], maxDist: 420 },
  { id: 'wh03', worldPos: [52, 6.2, -4], maxDist: 420 },
  { id: 'wh04', worldPos: [52, 6.2, 24], maxDist: 420 },
  { id: 'wh05', worldPos: [52, 6.2, 52], maxDist: 420 },
  { id: 'rail', worldPos: [68, 6.0, 22], maxDist: 420 },
  { id: 'gateNorth', worldPos: [44, 6.0, 82], maxDist: 420 },
  { id: 'gateSouth', worldPos: [66, 6.0, 92], maxDist: 420 },
];

const domRefs: Record<string, HTMLElement | null> = {};

export function registerCalloutDom(id: string, el: HTMLElement | null) {
  domRefs[id] = el;
}

const _vec = new THREE.Vector3();
const _anchorVec = new THREE.Vector3();
const _placedX = new Float32Array(28);
const _placedY = new Float32Array(28);
const TRAIN_IDS = ['TRAIN-01', 'TRAIN-02', 'TRAIN-03', 'TRAIN-04', 'TRAIN-05'] as const;

export function PortCallouts3D() {
  const { camera, size } = useThree();
  const anchors = useMemo(() => CALLOUT_ANCHORS, []);

  useFrame(() => {
    let placedCount = 0;

    const isDesktop = size.width >= 1024;
    const minX = isDesktop ? 305 : 14;
    const maxX = isDesktop
      ? Math.max(minX + 120, size.width - 315)
      : Math.max(minX + 60, size.width - 135);
    const minY = isDesktop ? 105 : 95;
    const maxY = isDesktop
      ? Math.max(minY + 120, size.height - 108)
      : Math.max(minY + 80, size.height - 82);
    const badgeW = 148;
    const badgeH = 28;
    const showLabels = usePortStore.getState().layers.labels;
    const activeZone = usePortOpsStore.getState().activeZone;
    const visibleSet = new Set(getRoleViewConfig(activeZone).visiblePins);

    // 1. Live Multi-Track Train Telemetry Badges
    for (let ti = 0; ti < TRAIN_IDS.length; ti++) {
      const tid = TRAIN_IDS[ti];
      const el = domRefs[tid];
      if (!el) continue;

      const pose = liveTrainLocos.get(tid);
      if (!showLabels || !pose || !visibleSet.has(tid)) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        continue;
      }

      _anchorVec.set(pose.x, pose.y + 1.2 + (ti % 2) * 0.9, pose.z);
      const dist = camera.position.distanceTo(_anchorVec);
      if (dist > 340) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        continue;
      }

      _vec.copy(_anchorVec).project(camera);
      if (_vec.z > 1 || _vec.z < -1 || Math.abs(_vec.x) > 1.02 || Math.abs(_vec.y) > 1.02) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        continue;
      }

      const x = (_vec.x * 0.5 + 0.5) * size.width;
      let y = (-_vec.y * 0.5 + 0.5) * size.height - ti * 6;
      if (x < 40 || x > size.width - 40 || y < 54 || y > size.height - 40) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        continue;
      }

      for (let attempt = 0; attempt < 4; attempt++) {
        let collides = false;
        for (let p = 0; p < placedCount; p++) {
          if (Math.abs(x - _placedX[p]) < 165 && Math.abs(y - _placedY[p]) < 26) {
            collides = true;
            break;
          }
        }
        if (!collides) break;
        y -= 28;
      }

      _placedX[placedCount] = x;
      _placedY[placedCount] = y;
      placedCount++;

      const scale = Math.max(0.76, Math.min(1.0, 1.15 - dist / 280));
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%) scale(${scale.toFixed(2)})`;
      el.style.opacity = '1';
      el.style.pointerEvents = 'auto';
    }

    for (let i = 0; i < anchors.length; i++) {
      const anchor = anchors[i];
      const el = domRefs[anchor.id];
      if (!el) continue;

      if (!visibleSet.has(anchor.id)) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        continue;
      }

      _anchorVec.set(anchor.worldPos[0], anchor.worldPos[1], anchor.worldPos[2]);
      if (camera.position.distanceTo(_anchorVec) > anchor.maxDist) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        continue;
      }

      _vec.copy(_anchorVec).project(camera);
      if (_vec.z > 1 || _vec.z < -1 || Math.abs(_vec.x) > 1.02 || Math.abs(_vec.y) > 1.02) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        continue;
      }

      const x = (_vec.x * 0.5 + 0.5) * size.width;
      let y = (-_vec.y * 0.5 + 0.5) * size.height;

      if (x < minX || x > maxX || y < minY || y > maxY) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        continue;
      }

      for (let attempt = 0; attempt < 4; attempt++) {
        let collides = false;
        for (let p = 0; p < placedCount; p++) {
          if (Math.abs(x - _placedX[p]) < badgeW * 1.04 && Math.abs(y - _placedY[p]) < badgeH * 1.3) {
            collides = true;
            break;
          }
        }
        if (!collides) break;
        y -= 32;
      }

      if (y < minY) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        continue;
      }

      _placedX[placedCount] = x;
      _placedY[placedCount] = y;
      placedCount++;

      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      el.style.opacity = '1';
      el.style.pointerEvents = 'auto';
    }
  });

  return null;
}
