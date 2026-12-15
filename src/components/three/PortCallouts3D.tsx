import { useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

export interface CalloutAnchor {
  id: 'dock01' | 'dock02' | 'openYard' | 'wh01' | 'wh02' | 'rail';
  worldPos: [number, number, number];
  maxDist: number;
}

export const CALLOUT_ANCHORS: CalloutAnchor[] = [
  { id: 'dock01', worldPos: [-14, 7.5, -74], maxDist: 420 },
  { id: 'dock02', worldPos: [-68, 7.5, 8], maxDist: 420 },
  { id: 'openYard', worldPos: [-2, 5.5, 18], maxDist: 420 },
  { id: 'wh01', worldPos: [48, 5.0, 42], maxDist: 380 },
  { id: 'wh02', worldPos: [48, 5.0, 14], maxDist: 360 },
  { id: 'rail', worldPos: [64, 5.5, 38], maxDist: 420 },
];

const domRefs: Record<string, HTMLElement | null> = {};

export function registerCalloutDom(id: string, el: HTMLElement | null) {
  domRefs[id] = el;
}

const _vec = new THREE.Vector3();
const _anchorVec = new THREE.Vector3();
const _placedX = new Float32Array(CALLOUT_ANCHORS.length);
const _placedY = new Float32Array(CALLOUT_ANCHORS.length);

export function PortCallouts3D() {
  const { camera, size } = useThree();
  const anchors = useMemo(() => CALLOUT_ANCHORS, []);

  useFrame(() => {
    let placedCount = 0;

    const minX = 305;
    const maxX = Math.max(minX + 120, size.width - 315);
    const minY = 128;
    const maxY = Math.max(minY + 120, size.height - 108);
    const badgeW = 148;
    const badgeH = 28;

    for (let i = 0; i < anchors.length; i++) {
      const anchor = anchors[i];
      const el = domRefs[anchor.id];
      if (!el) continue;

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
