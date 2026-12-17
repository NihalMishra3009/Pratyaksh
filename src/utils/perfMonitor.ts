export interface PerfSnapshot {
  fps: number;
  drawCalls: number;
  triangles: number;
}

declare global {
  interface Window {
    __PRATYAKSH_PERF__?: PerfSnapshot;
  }
}

let perfDomEl: HTMLElement | null = null;
let waterReflectedThisFrame = false;

export function setWaterReflectedThisFrame(v: boolean) {
  waterReflectedThisFrame = v;
}

export function getWaterReflectedThisFrame(): boolean {
  return waterReflectedThisFrame;
}

export function registerPerfDom(el: HTMLElement | null) {
  perfDomEl = el;
}

export function publishPerfSnapshot(snapshot: PerfSnapshot) {
  window.__PRATYAKSH_PERF__ = snapshot;
  if (perfDomEl) {
    const trisK = (snapshot.triangles / 1000).toFixed(1);
    perfDomEl.textContent = `${snapshot.fps} FPS · ${snapshot.drawCalls} draws · ${trisK}k tris`;
  }
}
