import * as THREE from 'three';

interface PathSample {
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  cumLen: number;
}

/**
 * Exact piecewise-linear + tight quadratic/circular corner-fillet 3D path (on road Y plane).
 * Eliminates Catmull-Rom overshoot so trucks and cars never bow sideways into container stacks,
 * buildings, or railway ballast. Supports identical `getPointAt` / `getTangentAt` API to Three.js curves.
 */
export class PiecewiseFilletPath {
  private readonly samples: PathSample[] = [];
  public readonly totalLength: number;
  public readonly waypoints2D: [number, number][];

  constructor(
    waypoints: ([number, number] | [number, number, number])[],
    closed = true,
    filletRadius = 1.45,
    defaultY = 0.56
  ) {
    const pts3: [number, number, number][] = waypoints.map((p) =>
      p.length === 3 ? [p[0], p[1], p[2]] : [p[0], defaultY, p[1]]
    );
    const cleaned: [number, number, number][] = [];
    for (const p of pts3) {
      const prev = cleaned[cleaned.length - 1];
      if (!prev || Math.hypot(p[0] - prev[0], p[2] - prev[2]) > 0.12) {
        cleaned.push(p);
      }
    }
    if (closed && cleaned.length > 2) {
      const first = cleaned[0];
      const last = cleaned[cleaned.length - 1];
      if (Math.hypot(first[0] - last[0], first[2] - last[2]) < 0.12) {
        cleaned.pop();
      }
    }

    const poly: [number, number, number][] = [];
    const n = cleaned.length;

    if (n < 2) {
      this.totalLength = 1;
      this.waypoints2D = [];
      const fallback = cleaned[0] ?? [0, defaultY, 0];
      this.samples.push({
        x: fallback[0],
        y: fallback[1],
        z: fallback[2],
        tx: 0,
        tz: 1,
        cumLen: 0,
      });
      return;
    }

    const startIdx = closed ? 0 : 1;
    const endIdx = closed ? n : n - 1;
    if (!closed) poly.push(cleaned[0]);

    for (let i = startIdx; i < endIdx; i++) {
      const pPrev = cleaned[(i - 1 + n) % n];
      const pCurr = cleaned[i];
      const pNext = cleaned[(i + 1) % n];

      const dx1 = pPrev[0] - pCurr[0];
      const dz1 = pPrev[2] - pCurr[2];
      const dx2 = pNext[0] - pCurr[0];
      const dz2 = pNext[2] - pCurr[2];
      const len1 = Math.hypot(dx1, dz1);
      const len2 = Math.hypot(dx2, dz2);

      if (len1 < 0.25 || len2 < 0.25) {
        poly.push(pCurr);
        continue;
      }

      const ux1 = dx1 / len1;
      const uz1 = dz1 / len1;
      const ux2 = dx2 / len2;
      const uz2 = dz2 / len2;
      const dot = ux1 * ux2 + uz1 * uz2;

      // Nearly colinear or U-turn: keep sharp midpoint without outward bow
      if (dot < -0.96 || dot > 0.96) {
        poly.push(pCurr);
        continue;
      }

      const r = Math.min(filletRadius, len1 * 0.36, len2 * 0.36);
      const ax = pCurr[0] + ux1 * r;
      const ay = pCurr[1];
      const az = pCurr[2] + uz1 * r;
      const bx = pCurr[0] + ux2 * r;
      const by = pCurr[1];
      const bz = pCurr[2] + uz2 * r;

      const arcSteps = 6;
      for (let s = 0; s <= arcSteps; s++) {
        const t = s / arcSteps;
        const it = 1 - t;
        poly.push([
          it * it * ax + 2 * it * t * pCurr[0] + t * t * bx,
          it * ay + t * by,
          it * it * az + 2 * it * t * pCurr[2] + t * t * bz,
        ]);
      }
    }

    if (!closed) {
      poly.push(cleaned[n - 1]);
    } else if (poly.length > 0) {
      poly.push(poly[0]);
    }

    this.waypoints2D = poly.map(([x, , z]) => [x, z]);

    // Subdivide straight spans uniformly every ~1.2 units for fast linear arc-length interpolation
    let cum = 0;
    for (let i = 0; i < poly.length - 1; i++) {
      const a = poly[i];
      const b = poly[i + 1];
      const segLen = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (segLen < 1e-4) continue;
      const tx = (b[0] - a[0]) / segLen;
      const tz = (b[2] - a[2]) / segLen;
      const sub = Math.max(1, Math.ceil(segLen / 1.4));
      for (let j = 0; j < sub; j++) {
        const f = j / sub;
        this.samples.push({
          x: a[0] + (b[0] - a[0]) * f,
          y: a[1] + (b[1] - a[1]) * f,
          z: a[2] + (b[2] - a[2]) * f,
          tx,
          tz,
          cumLen: cum + segLen * f,
        });
      }
      cum += segLen;
    }
    const lastPt = poly[poly.length - 1];
    const prevSample = this.samples[this.samples.length - 1];
    this.samples.push({
      x: lastPt[0],
      y: lastPt[1],
      z: lastPt[2],
      tx: prevSample ? prevSample.tx : 0,
      tz: prevSample ? prevSample.tz : 1,
      cumLen: cum,
    });
    this.totalLength = Math.max(0.001, cum);
  }

  public sampleAt(u: number, outPos: THREE.Vector3, outTan?: THREE.Vector3): void {
    const uc = ((u % 1) + 1) % 1;
    const targetDist = uc * this.totalLength;
    const arr = this.samples;
    if (arr.length <= 1) {
      const s = arr[0];
      outPos.set(s.x, s.y, s.z);
      if (outTan) outTan.set(s.tx, 0, s.tz);
      return;
    }

    let lo = 0;
    let hi = arr.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (arr[mid].cumLen <= targetDist) lo = mid;
      else hi = mid;
    }

    const a = arr[lo];
    const b = arr[hi];
    const span = Math.max(1e-5, b.cumLen - a.cumLen);
    const f = Math.max(0, Math.min(1, (targetDist - a.cumLen) / span));
    outPos.set(
      a.x + (b.x - a.x) * f,
      a.y + (b.y - a.y) * f,
      a.z + (b.z - a.z) * f
    );
    if (outTan) {
      const tx = a.tx + (b.tx - a.tx) * f;
      const tz = a.tz + (b.tz - a.tz) * f;
      const len = Math.hypot(tx, tz) || 1;
      outTan.set(tx / len, 0, tz / len);
    }
  }

  public getPointAt(u: number, outPos = new THREE.Vector3()): THREE.Vector3 {
    this.sampleAt(u, outPos);
    return outPos;
  }

  public getTangentAt(u: number, outTan = new THREE.Vector3()): THREE.Vector3 {
    const tmp = _scratchTmpPos;
    this.sampleAt(u, tmp, outTan);
    return outTan;
  }

  public getPoints(count = 64): THREE.Vector3[] {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= count; i++) {
      pts.push(this.getPointAt(i / count, new THREE.Vector3()));
    }
    return pts;
  }
}

const _scratchTmpPos = new THREE.Vector3();

/** Helper returning clean 2D piecewise-filleted polyline coordinates for road ribbon builders */
export function buildFilletedPolyline2D(
  raw: [number, number][],
  closed = false,
  radius = 1.45
): [number, number][] {
  return new PiecewiseFilletPath(raw, closed, radius, 0.52).waypoints2D;
}
