import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export type ContainerBrand =
  | 'maersk'
  | 'cmacgm'
  | 'tex'
  | 'msc'
  | 'hapag'
  | 'one'
  | 'evergreen'
  | 'reefer'
  | 'orange'
  | 'olive'
  | 'slate'
  | 'cream';

const textureCache = new Map<string, THREE.CanvasTexture>();
const pbrSetCache = new Map<string, PbrTextureSet>();

function configureTexture(
  canvas: HTMLCanvasElement,
  {
    srgb = true,
    repeatX = 1,
    repeatY = 1,
    clamp = false,
    anisotropy = 4,
  }: { srgb?: boolean; repeatX?: number; repeatY?: number; clamp?: boolean; anisotropy?: number } = {}
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (!clamp) {
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

// Deterministic pseudo-random helper so procedural textures look realistic & never flicker
function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Draws the circular JNPA wave-globe emblem cleanly on a 2D canvas.
 */
export function drawJnptWaveGlobe(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  fgColor: string,
  cutColor: string
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = fgColor;
  ctx.fill();

  // Inner circle cutout
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.84, 0, Math.PI * 2);
  ctx.fillStyle = cutColor;
  ctx.fill();

  // Inner solid sphere core with stylized wave cutouts
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.72, 0, Math.PI * 2);
  ctx.clip();

  ctx.fillStyle = fgColor;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

  // Stylized oceanic wave bands cutting across the globe
  ctx.strokeStyle = cutColor;
  ctx.lineCap = 'round';
  const waves = [-0.36, -0.06, 0.24, 0.52];
  waves.forEach((wy, idx) => {
    ctx.beginPath();
    ctx.lineWidth = radius * (idx === 1 ? 0.16 : 0.12);
    const yBase = cy + radius * wy;
    ctx.moveTo(cx - radius * 0.9, yBase + radius * 0.08);
    ctx.bezierCurveTo(
      cx - radius * 0.3,
      yBase - radius * 0.22,
      cx + radius * 0.3,
      yBase + radius * 0.24,
      cx + radius * 0.95,
      yBase - radius * 0.1
    );
    ctx.stroke();
  });
  ctx.restore();

  // Outer meridian ring accent
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.92, -0.35, Math.PI * 1.15);
  ctx.strokeStyle = cutColor;
  ctx.lineWidth = radius * 0.06;
  ctx.stroke();

  ctx.restore();
}

function drawMaerskStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  const points = 7;
  for (let i = 0; i < points * 2; i++) {
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const rad = i % 2 === 0 ? r : r * 0.32;
    const x = cx + Math.cos(angle) * rad;
    const y = cy + Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

const CONTAINER_VARIANTS: Record<
  ContainerBrand,
  { base: string; ribDark: string; ribLight: string; label?: string; textColor?: string; badgeBg?: string }
> = {
  maersk: {
    base: '#C8D6DF',
    ribDark: '#9EB0BD',
    ribLight: '#DCE6EE',
    label: 'MAERSK',
    textColor: '#1E2A38',
    badgeBg: '#3D84B8',
  },
  cmacgm: {
    base: '#183760',
    ribDark: '#0F2544',
    ribLight: '#244B7E',
    label: 'CMA CGM',
    textColor: '#F8FAFC',
  },
  tex: {
    base: '#8D3A2D',
    ribDark: '#69271D',
    ribLight: '#A44A3C',
    label: 'tex',
    textColor: '#F8FAFC',
  },
  msc: {
    base: '#282D35',
    ribDark: '#191D23',
    ribLight: '#383E48',
    label: 'MSC',
    textColor: '#F4C142',
  },
  hapag: {
    base: '#D9641E',
    ribDark: '#A8470F',
    ribLight: '#EB7C38',
    label: 'HAPAG-LLOYD',
    textColor: '#FFFFFF',
  },
  one: {
    base: '#C41C68',
    ribDark: '#92104B',
    ribLight: '#DC3782',
    label: 'ONE',
    textColor: '#FFFFFF',
  },
  evergreen: {
    base: '#1D5E43',
    ribDark: '#113E2B',
    ribLight: '#2A7857',
    label: 'EVERGREEN',
    textColor: '#FFFFFF',
  },
  reefer: {
    base: '#E8EDF2',
    ribDark: '#C2CDD8',
    ribLight: '#F7FAFC',
    label: 'REEFER',
    textColor: '#0284C7',
  },
  orange: {
    base: '#C55A29',
    ribDark: '#9A4018',
    ribLight: '#DA6D3B',
  },
  olive: {
    base: '#5D6947',
    ribDark: '#444E32',
    ribLight: '#707D58',
  },
  slate: {
    base: '#385773',
    ribDark: '#263E55',
    ribLight: '#496D8D',
  },
  cream: {
    base: '#CFC7B3',
    ribDark: '#ACA38E',
    ribLight: '#DFD8C6',
  },
};

let sharedContainerBumpRoughness: { bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } | null = null;

function getSharedContainerBumpRoughness() {
  if (sharedContainerBumpRoughness) return sharedContainerBumpRoughness;
  const w = 1024;
  const h = 512;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext('2d')!;

  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#9E9E9E';
  rCtx.fillRect(0, 0, w, h);

  // Top & bottom frame rails
  bCtx.fillStyle = '#C8C8C8';
  bCtx.fillRect(0, 0, w, 26);
  bCtx.fillRect(0, h - 28, w, 28);
  bCtx.fillRect(0, 0, 28, h);
  bCtx.fillRect(w - 28, 0, 28, h);

  // Vertical trapezoidal steel ribs
  const ribCount = 34;
  const margin = 36;
  const span = w - margin * 2;
  const step = span / ribCount;
  for (let i = 0; i < ribCount; i++) {
    const x = margin + i * step;
    const grad = bCtx.createLinearGradient(x, 0, x + step, 0);
    grad.addColorStop(0.0, '#1C1C1C');
    grad.addColorStop(0.2, '#EEEEEE');
    grad.addColorStop(0.65, '#EEEEEE');
    grad.addColorStop(0.85, '#1C1C1C');
    grad.addColorStop(1.0, '#1C1C1C');
    bCtx.fillStyle = grad;
    bCtx.fillRect(x, 28, step, h - 56);

    rCtx.fillStyle = i % 2 === 0 ? '#A4A4A4' : '#B4B4B4';
    rCtx.fillRect(x, 28, step * 0.7, h - 56);
  }

  // Lower edge grime/rust increases roughness
  const grimeGrad = rCtx.createLinearGradient(0, h * 0.6, 0, h);
  grimeGrad.addColorStop(0, 'rgba(180,180,180,0)');
  grimeGrad.addColorStop(1, 'rgba(235,235,235,0.55)');
  rCtx.fillStyle = grimeGrad;
  rCtx.fillRect(0, h * 0.6, w, h * 0.4);

  sharedContainerBumpRoughness = {
    bumpMap: configureTexture(bumpCanvas, { srgb: false, clamp: true }),
    roughnessMap: configureTexture(roughCanvas, { srgb: false, clamp: true }),
  };
  return sharedContainerBumpRoughness;
}

export function getContainerTextureSet(brand: ContainerBrand): PbrTextureSet {
  const key = `container-${brand}`;
  const cached = pbrSetCache.get(key);
  if (cached) return cached;

  const cfg = CONTAINER_VARIANTS[brand];
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = cfg.base;
  ctx.fillRect(0, 0, w, h);

  // Draw vertical trapezoidal corrugated ribs shading
  const ribCount = 34;
  const margin = 36;
  const span = w - margin * 2;
  const step = span / ribCount;
  for (let i = 0; i < ribCount; i++) {
    const x = margin + i * step;
    const grad = ctx.createLinearGradient(x, 0, x + step, 0);
    grad.addColorStop(0.0, cfg.ribDark);
    grad.addColorStop(0.22, cfg.ribLight);
    grad.addColorStop(0.62, cfg.base);
    grad.addColorStop(0.84, cfg.ribDark);
    grad.addColorStop(1.0, cfg.ribDark);
    ctx.fillStyle = grad;
    ctx.fillRect(x, 26, step, h - 54);
  }

  // Structural corner posts & frame rails
  ctx.fillStyle = cfg.ribDark;
  ctx.fillRect(0, 0, w, 26);
  ctx.fillRect(0, h - 28, w, 28);
  ctx.fillRect(0, 0, 28, h);
  ctx.fillRect(w - 28, 0, 28, h);

  // Corner casting plates
  ctx.fillStyle = 'rgba(20, 24, 30, 0.55)';
  const corners = [
    [4, 4],
    [w - 26, 4],
    [4, h - 26],
    [w - 26, h - 26],
  ];
  corners.forEach(([cx, cy]) => ctx.fillRect(cx, cy, 22, 22));

  // Subtle grime, salt streaks, and lower-edge rust weathering
  const bottomRust = ctx.createLinearGradient(0, h * 0.65, 0, h);
  bottomRust.addColorStop(0, 'rgba(65, 36, 20, 0)');
  bottomRust.addColorStop(1, 'rgba(58, 34, 20, 0.28)');
  ctx.fillStyle = bottomRust;
  ctx.fillRect(0, h * 0.65, w, h * 0.35);

  for (let i = 0; i < 45; i++) {
    const rx = hash2d(i, brand.length) * (w - 80) + 40;
    const ry = 28 + hash2d(i * 3, 7) * (h - 90);
    const rw = 8 + hash2d(i, 19) * 26;
    const rh = 6 + hash2d(i, 29) * 32;
    ctx.fillStyle = `rgba(92, 48, 28, ${0.06 + hash2d(i, 41) * 0.1})`;
    ctx.fillRect(rx, ry, rw, rh);
  }

  // Crisp Shipping Line Branding
  if (cfg.label) {
    if (brand === 'maersk') {
      // Blue square emblem with 7-point star + dark MAERSK typography
      ctx.fillStyle = cfg.badgeBg || '#3D84B8';
      ctx.fillRect(150, 145, 118, 118);
      drawMaerskStar(ctx, 209, 204, 46);
      ctx.fillStyle = cfg.textColor || '#1E2A38';
      ctx.font = '800 92px Inter, Arial, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('MAERSK', 292, 208);
    } else if (brand === 'cmacgm') {
      ctx.fillStyle = '#D62828';
      ctx.fillRect(150, 266, 460, 12);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 88px Inter, Arial, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('CMA CGM', 150, 208);
    } else if (brand === 'tex') {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 112px Inter, Arial, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('tex', 140, 175);
    } else if (brand === 'msc') {
      ctx.fillStyle = '#F4C142';
      ctx.font = '900 105px Inter, Arial, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('MSC', 165, 205);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(165, 266, 230, 8);
    } else if (brand === 'hapag') {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 66px Inter, Arial, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('HAPAG-LLOYD', 140, 205);
      ctx.fillStyle = '#1E3A8A';
      ctx.fillRect(140, 255, 480, 12);
    } else if (brand === 'one') {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 118px Inter, Arial, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('ONE', 175, 205);
    } else if (brand === 'evergreen') {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 72px Inter, Arial, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('EVERGREEN', 145, 205);
    } else if (brand === 'reefer') {
      // Silver refrigeration machinery unit on left end + crisp REEFER stencil
      ctx.fillStyle = '#64748B';
      ctx.fillRect(36, 36, 130, h - 72);
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(54, 70, 94, 110);
      ctx.fillStyle = '#94A3B8';
      ctx.beginPath();
      ctx.arc(101, 275, 42, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0284C7';
      ctx.font = '800 84px Inter, Arial, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('REEFER', 235, 208);
    }
  }

  // Door locking bars on right edge
  ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.fillRect(w - 58, 28, 6, h - 56);
  ctx.fillRect(w - 42, 28, 6, h - 56);

  // Small technical spec stencil at top-right
  ctx.fillStyle = brand === 'maersk' || brand === 'cream' ? 'rgba(20,25,32,0.65)' : 'rgba(255,255,255,0.68)';
  ctx.font = '700 18px monospace';
  ctx.fillText('45G1  MAX.GROSS 32,500 KG', w - 340, 74);

  const { bumpMap, roughnessMap } = getSharedContainerBumpRoughness();
  const set: PbrTextureSet = {
    map: configureTexture(canvas, { srgb: true, clamp: true }),
    bumpMap,
    roughnessMap,
  };
  pbrSetCache.set(key, set);
  return set;
}

export function getQuayConcreteTextures(withYellowLanes = false): PbrTextureSet {
  const key = `quay-concrete-${withYellowLanes ? 'lanes' : 'plain'}`;
  const cached = pbrSetCache.get(key);
  if (cached) return cached;

  const size = 1024;
  const diff = document.createElement('canvas');
  diff.width = size;
  diff.height = size;
  const ctx = diff.getContext('2d')!;

  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bCtx = bump.getContext('2d')!;

  const rough = document.createElement('canvas');
  rough.width = size;
  rough.height = size;
  const rCtx = rough.getContext('2d')!;

  ctx.fillStyle = '#A6A29B';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#C8C8C8';
  rCtx.fillRect(0, 0, size, size);

  // Subtle aggregate grain & slab variation
  for (let i = 0; i < 4800; i++) {
    const x = hash2d(i, 11) * size;
    const y = hash2d(i, 23) * size;
    const r = 1 + hash2d(i, 37) * 3;
    const tone = Math.floor(140 + hash2d(i, 53) * 44);
    ctx.fillStyle = `rgba(${tone},${tone - 3},${tone - 7},0.28)`;
    ctx.fillRect(x, y, r, r);

    const bTone = Math.floor(105 + hash2d(i, 71) * 50);
    bCtx.fillStyle = `rgb(${bTone},${bTone},${bTone})`;
    bCtx.fillRect(x, y, r, r);
  }

  // Expansion slab joints
  const grid = 256;
  ctx.strokeStyle = 'rgba(65, 63, 58, 0.45)';
  ctx.lineWidth = 3;
  bCtx.strokeStyle = '#3A3A3A';
  bCtx.lineWidth = 4;
  for (let p = 0; p <= size; p += grid) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(p, 0);
    bCtx.lineTo(p, size);
    bCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, p);
    bCtx.lineTo(size, p);
    bCtx.stroke();
  }

  // Faint tire scuff tracks & oil stains
  for (let i = 0; i < 6; i++) {
    const tx = 140 + i * 165;
    ctx.fillStyle = 'rgba(42, 42, 42, 0.12)';
    ctx.fillRect(tx, 0, 28, size);
    rCtx.fillStyle = '#A8A8A8';
    rCtx.fillRect(tx, 0, 28, size);
  }

  if (withYellowLanes) {
    // Double yellow painted lane lines + crisp white directional road arrows (matching Ref 1)
    ctx.fillStyle = '#EAB308';
    ctx.fillRect(360, 0, 12, size);
    ctx.fillRect(386, 0, 12, size);
    ctx.fillRect(720, 0, 14, size);

    ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
    [180, 560].forEach((ax) => {
      [220, 740].forEach((ay) => {
        ctx.fillRect(ax - 7, ay, 14, 72);
        ctx.beginPath();
        ctx.moveTo(ax, ay - 32);
        ctx.lineTo(ax - 22, ay + 4);
        ctx.lineTo(ax + 22, ay + 4);
        ctx.closePath();
        ctx.fill();
      });
    });
  }

  const repeat = withYellowLanes ? 6 : 10;
  const set: PbrTextureSet = {
    map: configureTexture(diff, { srgb: true, repeatX: repeat, repeatY: repeat }),
    bumpMap: configureTexture(bump, { srgb: false, repeatX: repeat, repeatY: repeat }),
    roughnessMap: configureTexture(rough, { srgb: false, repeatX: repeat, repeatY: repeat }),
  };
  pbrSetCache.set(key, set);
  return set;
}

export function getAsphaltRoadTextures(repeatX = 2, repeatY = 12): PbrTextureSet {
  const key = `asphalt-${repeatX}-${repeatY}`;
  const cached = pbrSetCache.get(key);
  if (cached) return cached;

  const size = 1024;
  const diff = document.createElement('canvas');
  diff.width = size;
  diff.height = size;
  const ctx = diff.getContext('2d')!;

  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bCtx = bump.getContext('2d')!;

  const rough = document.createElement('canvas');
  rough.width = size;
  rough.height = size;
  const rCtx = rough.getContext('2d')!;

  ctx.fillStyle = '#3b3f45';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#7E7E7E';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#D0D0D0';
  rCtx.fillRect(0, 0, size, size);

  // Subtle weathered tire wear tracks along both lanes
  ctx.fillStyle = 'rgba(42, 46, 52, 0.34)';
  ctx.fillRect(size * 0.22, 0, size * 0.16, size);
  ctx.fillRect(size * 0.62, 0, size * 0.16, size);

  for (let i = 0; i < 6500; i++) {
    const x = hash2d(i, 5) * size;
    const y = hash2d(i, 9) * size;
    const v = Math.floor(54 + hash2d(i, 17) * 32);
    ctx.fillStyle = `rgb(${v},${v + 3},${v + 7})`;
    ctx.fillRect(x, y, 2, 2);

    const bv = Math.floor(95 + hash2d(i, 31) * 70);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  // Worn wheel tracks
  ctx.fillStyle = 'rgba(44, 48, 54, 0.28)';
  ctx.fillRect(210, 0, 96, size);
  ctx.fillRect(710, 0, 96, size);

  // Crisp highway edge lines & dashed white centerline
  ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.fillRect(28, 0, 14, size);
  ctx.fillRect(size - 42, 0, 14, size);

  for (let y = 32; y < size; y += 170) {
    ctx.fillRect(size / 2 - 8, y, 16, 94);
  }

  const set: PbrTextureSet = {
    map: configureTexture(diff, { srgb: true, repeatX, repeatY }),
    bumpMap: configureTexture(bump, { srgb: false, repeatX, repeatY }),
    roughnessMap: configureTexture(rough, { srgb: false, repeatX, repeatY }),
  };
  pbrSetCache.set(key, set);
  return set;
}

/** Seamless weathered dark-grey tarmac (#3b3f45) with aggregate grain & wheel-track wear (no baked lines) */
export function getCleanTarmacTextures(repeatX = 1, repeatY = 1): PbrTextureSet {
  const key = `clean-tarmac-${repeatX}-${repeatY}`;
  const cached = pbrSetCache.get(key);
  if (cached) return cached;

  const size = 512;
  const diff = document.createElement('canvas');
  diff.width = size;
  diff.height = size;
  const ctx = diff.getContext('2d')!;

  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bCtx = bump.getContext('2d')!;

  const rough = document.createElement('canvas');
  rough.width = size;
  rough.height = size;
  const rCtx = rough.getContext('2d')!;

  ctx.fillStyle = '#3b3f45';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#D2D2D2';
  rCtx.fillRect(0, 0, size, size);

  // Subtle tire-wear longitudinal bands
  ctx.fillStyle = 'rgba(42, 46, 52, 0.22)';
  ctx.fillRect(size * 0.16, 0, size * 0.18, size);
  ctx.fillRect(size * 0.66, 0, size * 0.18, size);

  for (let i = 0; i < 5200; i++) {
    const x = hash2d(i, 7) * size;
    const y = hash2d(i, 13) * size;
    const v = Math.floor(52 + hash2d(i, 23) * 34);
    ctx.fillStyle = `rgba(${v},${v + 3},${v + 7},0.72)`;
    ctx.fillRect(x, y, 2, 2);

    const bv = Math.floor(92 + hash2d(i, 37) * 72);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  const set: PbrTextureSet = {
    map: configureTexture(diff, { srgb: true, repeatX, repeatY }),
    bumpMap: configureTexture(bump, { srgb: false, repeatX, repeatY }),
    roughnessMap: configureTexture(rough, { srgb: false, repeatX, repeatY }),
  };
  pbrSetCache.set(key, set);
  return set;
}

/** Alpha-transparent dashed white lane marking texture (repeats along V) */
export function getDashedLineTexture(): THREE.CanvasTexture {
  const key = 'road-dashed-line-alpha';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 64;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.fillRect(16, 14, 32, 132);

  return configureTexture(c, { srgb: true, repeatX: 1, repeatY: 1 });
}

/** Alpha-transparent directional turn/straight arrow marking */
export function getRoadArrowTexture(kind: 'straight' | 'left' | 'right' | 'chevron'): THREE.CanvasTexture {
  const key = `road-arrow-${kind}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(248, 250, 252, 0.88)';

  if (kind === 'chevron') {
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.88)';
    ctx.lineWidth = 14;
    for (let y = 36; y < h - 20; y += 54) {
      ctx.beginPath();
      ctx.moveTo(16, y + 32);
      ctx.lineTo(w / 2, y);
      ctx.lineTo(w - 16, y + 32);
      ctx.stroke();
    }
  } else if (kind === 'straight') {
    ctx.fillRect(w / 2 - 10, 78, 20, 148);
    ctx.beginPath();
    ctx.moveTo(w / 2, 24);
    ctx.lineTo(w / 2 - 34, 86);
    ctx.lineTo(w / 2 + 34, 86);
    ctx.closePath();
    ctx.fill();
  } else {
    const dir = kind === 'right' ? 1 : -1;
    ctx.fillRect(w / 2 - 10, 118, 20, 110);
    ctx.fillRect(dir > 0 ? w / 2 - 10 : 28, 108, w / 2 - 18, 20);
    ctx.beginPath();
    ctx.moveTo(w / 2 + dir * 48, 118);
    ctx.lineTo(w / 2 + dir * 16, 86);
    ctx.lineTo(w / 2 + dir * 16, 150);
    ctx.closePath();
    ctx.fill();
  }

  return configureTexture(c, { srgb: true, clamp: true });
}

export function getSafetyCurbTextures(repeatX = 24): PbrTextureSet {
  const key = `safety-curb-${repeatX}`;
  const cached = pbrSetCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 128;
  const diff = document.createElement('canvas');
  diff.width = w;
  diff.height = h;
  const ctx = diff.getContext('2d')!;

  const bump = document.createElement('canvas');
  bump.width = w;
  bump.height = h;
  const bCtx = bump.getContext('2d')!;

  const rough = document.createElement('canvas');
  rough.width = w;
  rough.height = h;
  const rCtx = rough.getContext('2d')!;

  const blocks = 4;
  const bw = w / blocks;
  for (let i = 0; i < blocks; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#F4B400' : '#1A1D21';
    ctx.fillRect(i * bw, 0, bw, h);
  }

  // Subtle concrete weathering & chips
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#B8B8B8';
  rCtx.fillRect(0, 0, w, h);
  for (let i = 0; i < 450; i++) {
    const x = hash2d(i, 7) * w;
    const y = hash2d(i, 13) * h;
    ctx.fillStyle = `rgba(90, 86, 78, ${0.12 + hash2d(i, 21) * 0.16})`;
    ctx.fillRect(x, y, 3, 2);
  }

  const set: PbrTextureSet = {
    map: configureTexture(diff, { srgb: true, repeatX, repeatY: 1 }),
    bumpMap: configureTexture(bump, { srgb: false, repeatX, repeatY: 1 }),
    roughnessMap: configureTexture(rough, { srgb: false, repeatX, repeatY: 1 }),
  };
  pbrSetCache.set(key, set);
  return set;
}

/** Longitudinal yellow-and-black curb texture alternating along V for curved road & bridge parapet ribbons */
export function getLongitudinalCurbTexture(): THREE.CanvasTexture {
  const key = 'longitudinal-safety-curb';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 128;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const blocks = 6;
  const bh = h / blocks;
  for (let i = 0; i < blocks; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#F4B400' : '#1E2229';
    ctx.fillRect(0, i * bh, w, bh);
  }
  ctx.fillStyle = 'rgba(70, 68, 60, 0.16)';
  for (let i = 0; i < 240; i++) {
    ctx.fillRect(hash2d(i, 3) * w, hash2d(i, 11) * h, 4, 3);
  }

  return configureTexture(c, { srgb: true, repeatX: 1, repeatY: 2 });
}

export function getWorldCurbTexture(repeatX = 1): THREE.CanvasTexture {
  const key = `world-curb-${repeatX.toFixed(2)}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const half = w / 2;
  ctx.fillStyle = '#F4B400';
  ctx.fillRect(0, 0, half, h);
  ctx.fillStyle = '#1E2229';
  ctx.fillRect(half, 0, half, h);
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.fillRect(0, 0, w, 10);
  ctx.fillRect(0, h - 10, w, 10);

  const tex = configureTexture(canvas, { srgb: true, repeatX, repeatY: 1 });
  textureCache.set(key, tex);
  return tex;
}

export function getHazardBumperTexture(variant: 'itv' | 'jersey' = 'itv'): THREE.CanvasTexture {
  const key = `hazard-${variant}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = variant === 'itv' ? '#F4B400' : '#E2E8F0';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#1A1D21';
  const stripeW = 48;
  for (let x = -h; x < w + h; x += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(x, h);
    ctx.lineTo(x + h, 0);
    ctx.lineTo(x + h + stripeW, 0);
    ctx.lineTo(x + stripeW, h);
    ctx.closePath();
    ctx.fill();
  }

  const tex = configureTexture(canvas, {
    srgb: true,
    clamp: variant === 'itv',
    repeatX: variant === 'jersey' ? 6 : 1,
    repeatY: 1,
  });
  textureCache.set(key, tex);
  return tex;
}

export function getJnptCraneSignTexture(craneCode?: string): THREE.CanvasTexture {
  const key = `jnpt-crane-sign-${craneCode ?? 'main'}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 1024;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // JNPA Royal Cobalt Blue steel plate
  ctx.fillStyle = '#15549A';
  ctx.fillRect(0, 0, w, h);

  // Subtle steel seam lines
  ctx.strokeStyle = 'rgba(9, 32, 62, 0.45)';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  // White circular JNPA wave-globe logo
  drawJnptWaveGlobe(ctx, 320, h / 2, 74, '#FFFFFF', '#15549A');

  // Bold white JNPA text
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 112px Inter, Arial, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('JNPA', 425, h / 2 + 4);

  // Optional individual white STS ID plate on right side (STS-01 .. STS-06)
  if (craneCode) {
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(w - 200, h / 2 - 36, 164, 72);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 3;
    ctx.strokeRect(w - 200, h / 2 - 36, 164, 72);
    ctx.fillStyle = '#0F172A';
    ctx.font = '800 36px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(craneCode, w - 118, h / 2 + 2);
  }

  const tex = configureTexture(canvas, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}

export function getJnptAdminFacadeTexture(): PbrTextureSet {
  const key = 'jnpa-admin-facade-v2';
  const cached = pbrSetCache.get(key);
  if (cached) return cached;

  const w = 1024;
  const h = 512;
  const diff = document.createElement('canvas');
  diff.width = w;
  diff.height = h;
  const ctx = diff.getContext('2d')!;

  const bump = document.createElement('canvas');
  bump.width = w;
  bump.height = h;
  const bCtx = bump.getContext('2d')!;

  const rough = document.createElement('canvas');
  rough.width = w;
  rough.height = h;
  const rCtx = rough.getContext('2d')!;

  // Clean corporate off-white architectural cladding with cobalt accent top band
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#0F4C8C';
  ctx.fillRect(0, 0, w, 42);
  ctx.fillStyle = '#0284C7';
  ctx.fillRect(0, 42, w, 10);

  bCtx.fillStyle = '#888888';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#BDBDBD';
  rCtx.fillRect(0, 0, w, h);

  // Subtle architectural panel seam grid
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 66, w - 36, h - 84);
  bCtx.strokeStyle = '#404040';
  bCtx.lineWidth = 4;
  for (let x = 0; x <= w; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 52);
    ctx.lineTo(x, h);
    ctx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(x, 0);
    bCtx.lineTo(x, h);
    bCtx.stroke();
  }

  // Cobalt-blue circular JNPA wave-globe emblem + bold JNPA + Jawaharlal Nehru Port Authority
  drawJnptWaveGlobe(ctx, 345, 224, 78, '#0F4C8C', '#F1F5F9');

  ctx.fillStyle = '#0F4C8C';
  ctx.font = '900 116px Inter, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('JNPA', 450, 228);

  ctx.fillStyle = '#0F172A';
  ctx.font = '800 44px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Jawaharlal Nehru Port Authority', w / 2, 368);

  ctx.fillStyle = '#475569';
  ctx.font = '700 24px monospace';
  ctx.fillText('ADMINISTRATIVE HEADQUARTERS · NHAVA SHEVA', w / 2, 434);

  const set: PbrTextureSet = {
    map: configureTexture(diff, { srgb: true, clamp: true }),
    bumpMap: configureTexture(bump, { srgb: false, clamp: true }),
    roughnessMap: configureTexture(rough, { srgb: false, clamp: true }),
  };
  pbrSetCache.set(key, set);
  return set;
}

export function getJnpaTollFasciaTexture(): THREE.CanvasTexture {
  const key = 'jnpa-toll-fascia-v1';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 1024;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0F4C8C';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#FACC15';
  ctx.fillRect(0, 0, w, 10);
  ctx.fillRect(0, h - 10, w, 10);

  drawJnptWaveGlobe(ctx, 118, h / 2, 54, '#FFFFFF', '#0F4C8C');

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 68px Inter, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('JNPA', 194, h / 2 - 14);

  ctx.fillStyle = '#E0F2FE';
  ctx.font = '700 28px Inter, Arial, sans-serif';
  ctx.fillText('JAWAHARLAL NEHRU PORT AUTHORITY — MAIN GATE', 196, h / 2 + 38);

  const tex = configureTexture(canvas, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}

export function getTollLaneSignTexture(laneNum: string, isOpen: boolean): THREE.CanvasTexture {
  const key = `toll-lane-${laneNum}-${isOpen ? 'open' : 'closed'}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 128;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = isOpen ? '#22C55E' : '#EF4444';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '800 32px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(laneNum, w / 2, 34);

  ctx.fillStyle = isOpen ? '#22C55E' : '#EF4444';
  ctx.font = '900 54px Inter, Arial, sans-serif';
  ctx.fillText(isOpen ? '↓' : '✕', w / 2, 86);

  const tex = configureTexture(canvas, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}

export function getHighwayGantrySignTexture(): THREE.CanvasTexture {
  const key = 'highway-gantry-sign-jnpa-v2';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 1024;
  const h = 384;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0D4E96';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 10;
  ctx.strokeRect(16, 16, w - 32, h - 32);

  // Wave-globe + bold JNPA header
  drawJnptWaveGlobe(ctx, 392, 68, 36, '#FFFFFF', '#0D4E96');
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 62px Inter, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('JNPA', 446, 70);

  ctx.fillStyle = '#FACC15';
  ctx.fillRect(42, 118, w - 84, 4);

  const cols = [
    { label: 'Container Terminals', arrow: '→' },
    { label: 'Rail Terminal', arrow: '↑' },
    { label: 'Warehouses / CFS', arrow: '↑' },
    { label: 'Port Exit', arrow: '←' },
  ];
  cols.forEach((item, idx) => {
    const colX = idx % 2 === 0 ? 52 : 532;
    const rowY = idx < 2 ? 185 : 292;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 34px Inter, Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(item.label, colX, rowY);
    ctx.fillStyle = '#FACC15';
    ctx.font = '900 42px Inter, Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(item.arrow, colX + 440, rowY);
  });

  // Subtle vertical separator between columns
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(w / 2 - 2, 144, 4, h - 182);

  const tex = configureTexture(canvas, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}

export function getShipHullTexture(shipName = 'MV OCEAN TITAN', lineName = 'MSC'): PbrTextureSet {
  const key = `ship-hull-${shipName}-${lineName}`;
  const cached = pbrSetCache.get(key);
  if (cached) return cached;

  const w = 1024;
  const h = 256;
  const diff = document.createElement('canvas');
  diff.width = w;
  diff.height = h;
  const ctx = diff.getContext('2d')!;

  const bump = document.createElement('canvas');
  bump.width = w;
  bump.height = h;
  const bCtx = bump.getContext('2d')!;

  const rough = document.createElement('canvas');
  rough.width = w;
  rough.height = h;
  const rCtx = rough.getContext('2d')!;

  // Upper deep navy-black hull + crisp white waterline stripe + lower red-oxide anti-fouling
  ctx.fillStyle = '#141D28';
  ctx.fillRect(0, 0, w, h * 0.72);
  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(0, h * 0.71, w, 5);
  ctx.fillStyle = '#822720';
  ctx.fillRect(0, h * 0.73, w, h * 0.27);

  // Subtle welded steel plate seams & salt weathering
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#A8A8A8';
  rCtx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 2;
  bCtx.strokeStyle = '#606060';
  bCtx.lineWidth = 2;
  for (let x = 0; x < w; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(x, 0);
    bCtx.lineTo(x, h);
    bCtx.stroke();
  }

  // Bold White Vessel Name near bow/midship + Large Shipping Line Branding
  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'middle';
  ctx.font = '800 32px Inter, Arial, sans-serif';
  ctx.fillText(shipName.toUpperCase(), 62, 62);

  ctx.font = '900 84px Inter, Arial, sans-serif';
  ctx.fillText(lineName.toUpperCase(), 430, 118);

  ctx.fillStyle = '#93C5FD';
  ctx.font = '700 22px Inter, Arial, sans-serif';
  ctx.fillText('JNPA · NHAVA SHEVA', 62, 102);

  // Plimsoll mark midship
  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(760, 165, 11, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(742, 165);
  ctx.lineTo(778, 165);
  ctx.stroke();

  // Bow & Stern Vertical Draft Marks
  ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
  ctx.font = '700 12px monospace';
  [128, 910].forEach((dx) => {
    for (let y = 132; y <= 228; y += 16) {
      ctx.fillRect(dx, y, 16, 4);
    }
    ctx.fillText('14M', dx + 20, 140);
    ctx.fillText('10M', dx + 20, 214);
  });

  const set: PbrTextureSet = {
    map: configureTexture(diff, { srgb: true, clamp: true }),
    bumpMap: configureTexture(bump, { srgb: false, clamp: true }),
    roughnessMap: configureTexture(rough, { srgb: false, clamp: true }),
  };
  pbrSetCache.set(key, set);
  return set;
}

/**
 * Generates a seamless tileable 512x512 isotropic multi-octave tangent-space
 * wave normal map (24 non-directional periodic wavelets across 4 frequency octaves)
 * so aerial views show crisp liquid micro-ripples with zero diagonal stripes.
 */
export function getOceanWaveNormalMap(): THREE.CanvasTexture {
  const key = 'ocean-wave-normal-512-iso-v3';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  // 24 periodic integer wavevectors distributed isotropically across 4 frequency bands
  // Guarantees exact 0..1 seamless tiling with zero dominant diagonal striping
  const TWO_PI = Math.PI * 2;
  const harmonics: [number, number, number, number][] = [
    // Band 1: gentle medium chop (cycles 3..6)
    [3, 1, 0.16, 0.4],
    [-1, 4, 0.15, 1.9],
    [4, -3, 0.14, 3.1],
    [-4, -2, 0.13, 4.7],
    [2, 5, 0.12, 0.9],
    [-5, 2, 0.12, 2.5],
    // Band 2: harbor wind ripples (cycles 7..13)
    [7, 3, 0.085, 1.1],
    [-4, 8, 0.082, 2.8],
    [9, -5, 0.078, 4.2],
    [-8, -6, 0.075, 5.4],
    [5, 11, 0.070, 0.3],
    [-11, 4, 0.068, 3.6],
    // Band 3: dense capillary waves (cycles 15..26)
    [15, 6, 0.046, 2.1],
    [-7, 16, 0.044, 4.9],
    [18, -9, 0.040, 1.4],
    [-14, -13, 0.038, 3.9],
    [9, 21, 0.035, 5.8],
    [-22, 8, 0.033, 0.7],
    // Band 4: fine sparkling micro-ripples (cycles 29..47)
    [29, 11, 0.022, 1.7],
    [-13, 31, 0.020, 4.4],
    [34, -17, 0.018, 2.9],
    [-27, -23, 0.017, 5.1],
    [19, 39, 0.015, 0.6],
    [-41, 15, 0.014, 3.3],
  ];

  // Evaluate analytical derivatives directly for crisp, alias-free normals
  const strength = 0.78;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const b = v * TWO_PI;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const a = u * TWO_PI;

      let dHx = 0;
      let dHy = 0;
      for (let i = 0; i < harmonics.length; i++) {
        const [kx, ky, amp, phase] = harmonics[i];
        const arg = a * kx + b * ky + phase;
        const c = Math.cos(arg) * amp;
        dHx += c * kx;
        dHy += c * ky;
      }

      const dx = -dHx * strength;
      const dy = -dHy * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(((dx * invLen) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((dy * invLen) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((dz * invLen) * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = configureTexture(canvas, { srgb: false, repeatX: 1, repeatY: 1 });
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  textureCache.set(key, tex);
  return tex;
}

export function getWarehouseFacadeTextures(): PbrTextureSet {
  const key = 'warehouse-facade-v2';
  const cached = pbrSetCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 512;
  const diff = document.createElement('canvas');
  diff.width = w;
  diff.height = h;
  const ctx = diff.getContext('2d')!;

  const bump = document.createElement('canvas');
  bump.width = w;
  bump.height = h;
  const bCtx = bump.getContext('2d')!;

  const rough = document.createElement('canvas');
  rough.width = w;
  rough.height = h;
  const rCtx = rough.getContext('2d')!;

  // Warm pale corrugated steel siding matching JNPT CFS warehouses
  ctx.fillStyle = '#DFE3E8';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#B8B8B8';
  rCtx.fillRect(0, 0, w, h);

  // Fine vertical trapezoidal metal cladding ribs
  for (let x = 0; x < w; x += 8) {
    ctx.fillStyle = x % 16 === 0 ? '#D0D6DE' : '#EAECEF';
    ctx.fillRect(x, 0, 4, h);
    bCtx.fillStyle = x % 16 === 0 ? '#5C5C5C' : '#A6A6A6';
    bCtx.fillRect(x, 0, 4, h);
  }

  // Subtle vertical sheet seam joints & concrete plinth splash at base
  ctx.fillStyle = 'rgba(71, 85, 105, 0.14)';
  for (let sx = 64; sx < w; sx += 64) {
    ctx.fillRect(sx, 0, 2, h);
  }
  const baseGrad = ctx.createLinearGradient(0, h * 0.86, 0, h);
  baseGrad.addColorStop(0, 'rgba(100, 110, 120, 0)');
  baseGrad.addColorStop(1, 'rgba(92, 98, 106, 0.28)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, h * 0.86, w, h * 0.14);

  // Upper slate-blue industrial header band + burnt-orange accent stripe under eaves
  ctx.fillStyle = '#325A7F';
  ctx.fillRect(0, 0, w, Math.round(h * 0.21));
  // Subtle rib overlay on blue band
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  for (let x = 0; x < w; x += 16) {
    ctx.fillRect(x, 0, 4, Math.round(h * 0.21));
  }
  ctx.fillStyle = '#D96B27';
  ctx.fillRect(0, Math.round(h * 0.21), w, Math.round(h * 0.04));

  // Small rectangular high louver vents
  for (let vx = 42; vx < w - 32; vx += 84) {
    ctx.fillStyle = '#334155';
    ctx.fillRect(vx, Math.round(h * 0.30), 28, 14);
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(vx, Math.round(h * 0.30), 28, 14);
  }

  const set: PbrTextureSet = {
    map: configureTexture(diff, { srgb: true, repeatX: 2, repeatY: 1 }),
    bumpMap: configureTexture(bump, { srgb: false, repeatX: 2, repeatY: 1 }),
    roughnessMap: configureTexture(rough, { srgb: false, repeatX: 2, repeatY: 1 }),
  };
  pbrSetCache.set(key, set);
  return set;
}

export function getWarehouseRoofTextures(): PbrTextureSet {
  const key = 'warehouse-roof-v1';
  const cached = pbrSetCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 512;
  const diff = document.createElement('canvas');
  diff.width = w;
  diff.height = h;
  const ctx = diff.getContext('2d')!;

  const bump = document.createElement('canvas');
  bump.width = w;
  bump.height = h;
  const bCtx = bump.getContext('2d')!;

  const rough = document.createElement('canvas');
  rough.width = w;
  rough.height = h;
  const rCtx = rough.getContext('2d')!;

  // Warm stone-cream standing-seam metal roofing
  ctx.fillStyle = '#DBD4C7';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#A8A8A8';
  rCtx.fillRect(0, 0, w, h);

  // Standing seam ridges running across slope (X-axis)
  for (let y = 0; y < h; y += 12) {
    ctx.fillStyle = y % 24 === 0 ? '#CEC6B7' : '#E5DFD3';
    ctx.fillRect(0, y, w, 5);
    bCtx.fillStyle = y % 24 === 0 ? '#5E5E5E' : '#A4A4A4';
    bCtx.fillRect(0, y, w, 5);
  }

  // Alternating dark translucent rectangular skylight panels across the slope
  const cols = [68, 210, 352];
  for (let row = 0; row < 6; row++) {
    const sy = 26 + row * 82;
    for (let c = 0; c < cols.length; c++) {
      if ((row + c) % 2 !== 0) continue;
      const sx = cols[c];
      ctx.fillStyle = '#4A545E';
      ctx.fillRect(sx, sy, 92, 42);
      ctx.strokeStyle = '#9BA3AB';
      ctx.lineWidth = 2;
      ctx.strokeRect(sx, sy, 92, 42);
      rCtx.fillStyle = '#3A3A3A';
      rCtx.fillRect(sx, sy, 92, 42);
    }
  }

  // Subtle monsoon patina streaks
  ctx.fillStyle = 'rgba(110, 102, 88, 0.08)';
  for (let i = 0; i < 45; i++) {
    const rx = ((i * 97) % (w - 40)) + 10;
    const ry = (i * 151) % (h - 60);
    ctx.fillRect(rx, ry, 28, 36);
  }

  const set: PbrTextureSet = {
    map: configureTexture(diff, { srgb: true, repeatX: 1, repeatY: 2 }),
    bumpMap: configureTexture(bump, { srgb: false, repeatX: 1, repeatY: 2 }),
    roughnessMap: configureTexture(rough, { srgb: false, repeatX: 1, repeatY: 2 }),
  };
  pbrSetCache.set(key, set);
  return set;
}

export function getRailBallastTextures(): PbrTextureSet {
  const key = 'rail-ballast';
  const cached = pbrSetCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 512;
  const diff = document.createElement('canvas');
  diff.width = w;
  diff.height = h;
  const ctx = diff.getContext('2d')!;

  const bump = document.createElement('canvas');
  bump.width = w;
  bump.height = h;
  const bCtx = bump.getContext('2d')!;

  const rough = document.createElement('canvas');
  rough.width = w;
  rough.height = h;
  const rCtx = rough.getContext('2d')!;

  ctx.fillStyle = '#6A6258';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#EAEAEA';
  rCtx.fillRect(0, 0, w, h);

  // Coarse crushed granite stone ballast aggregate matching Ref 4 railway corridor
  for (let i = 0; i < 7500; i++) {
    const x = hash2d(i, 3) * w;
    const y = hash2d(i, 19) * h;
    const v = Math.floor(72 + hash2d(i, 43) * 58);
    ctx.fillStyle = `rgb(${v + 12},${v + 6},${v - 2})`;
    ctx.fillRect(x, y, 2 + (i % 3), 2 + ((i + 1) % 3));
    const bv = Math.floor(75 + hash2d(i, 61) * 115);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 3, 3);
  }

  const set: PbrTextureSet = {
    map: configureTexture(diff, { srgb: true, repeatX: 2, repeatY: 1 }),
    bumpMap: configureTexture(bump, { srgb: false, repeatX: 2, repeatY: 1 }),
    roughnessMap: configureTexture(rough, { srgb: false, repeatX: 2, repeatY: 1 }),
  };
  pbrSetCache.set(key, set);
  return set;
}

export function getZebraCrosswalkTexture(): THREE.CanvasTexture {
  const key = 'zebra-crosswalk';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
  for (let x = 16; x < w - 16; x += 56) {
    ctx.fillRect(x, 12, 28, h - 24);
  }

  const tex = configureTexture(canvas, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}

export function getLeafyCanopyTexture(): THREE.CanvasTexture {
  const key = 'leafy-canopy-alpha';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Organic layered leaf clusters with jagged silhouette for alphaTest cutout
  for (let i = 0; i < 190; i++) {
    const ang = hash2d(i, 3) * Math.PI * 2;
    const rad = Math.pow(hash2d(i, 11), 0.65) * 102;
    const cx = size / 2 + Math.cos(ang) * rad * 0.95;
    const cy = size / 2 + Math.sin(ang) * rad * 0.88;
    const leafR = 11 + hash2d(i, 23) * 16;
    const g = Math.floor(172 + hash2d(i, 37) * 68);
    ctx.fillStyle = `rgb(${Math.floor(g * 0.78)}, ${g}, ${Math.floor(g * 0.56)})`;
    ctx.beginPath();
    ctx.ellipse(cx, cy, leafR, leafR * 0.72, hash2d(i, 41) * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = configureTexture(canvas, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}

export function getPalmFrondTexture(): THREE.CanvasTexture {
  const key = 'palm-frond-alpha';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Central stem + arched leaflets
  ctx.strokeStyle = '#7ea35a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(12, h / 2);
  ctx.quadraticCurveTo(w * 0.55, h * 0.34, w - 10, h * 0.58);
  ctx.stroke();

  for (let i = 0; i < 24; i++) {
    const t = i / 23;
    const x = 18 + t * (w - 34);
    const y = h / 2 - Math.sin(t * Math.PI) * 28;
    const len = 18 + Math.sin(t * Math.PI) * 52;
    ctx.fillStyle = i % 2 === 0 ? '#7ea859' : '#689347';
    // Upper & lower leaflets
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 12, y - len * 0.7, x + 26, y - len);
    ctx.quadraticCurveTo(x + 10, y - len * 0.4, x + 4, y);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 12, y + len * 0.7, x + 26, y + len);
    ctx.quadraticCurveTo(x + 10, y + len * 0.4, x + 4, y);
    ctx.fill();
  }

  const tex = configureTexture(canvas, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}

export function getWarehouseLabelTexture(id: string, subtitle: string, accentColor: string): THREE.CanvasTexture {
  const key = `wh-fascia-${id}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, 18, h);
  ctx.fillRect(0, h - 8, w, 8);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '900 44px Inter, Arial, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(id, 38, 46);

  ctx.fillStyle = accentColor;
  ctx.font = '700 26px Inter, Arial, sans-serif';
  ctx.fillText(subtitle.toUpperCase(), 38, 92);

  const tex = configureTexture(canvas, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}

export function getTankFarmOperatorSignTexture(): THREE.CanvasTexture {
  const key = 'tank-farm-operators-sign';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 1024;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#F59E0B';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  ctx.fillStyle = '#F59E0B';
  ctx.font = '800 38px Inter, Arial, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('ZONE 3 · JNPA LIQUID TANK FARM (60.48 ha)', 42, 62);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '800 32px Inter, Arial, sans-serif';
  ctx.fillText('IOCL  ·  RELIANCE  ·  IMC  ·  BHARAT SHELL  ·  DEEPAK FERTILIZERS', 42, 148);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 22px monospace';
  ctx.fillText('BUNDED POL CONTAINMENT · FIRE-FOAM RING ACTIVE · 70M NH-4B FRONTAGE', 42, 206);

  const tex = configureTexture(canvas, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}

export function getCustomOfficeFacadeTexture(): THREE.CanvasTexture {
  const key = 'jnpt-custom-office-facade';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#15549A';
  ctx.fillRect(0, 0, w, 58);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 30px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('JNPA CUSTOM HOUSE', w / 2, 30);

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 22px Inter, Arial, sans-serif';
  ctx.fillText('CONTAINERS · TANK FARM CLEARANCE', w / 2, 108);

  ctx.fillStyle = '#0F766E';
  ctx.font = '700 19px monospace';
  ctx.fillText('SCANNER GATE · NH-4B BOULEVARD', w / 2, 152);

  const tex = configureTexture(canvas, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}

export function getZoningBadgeTexture(code: string, title: string, area: string, accent: string): THREE.CanvasTexture {
  const key = `zoning-badge-${code}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 160;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  ctx.fillStyle = accent;
  ctx.fillRect(16, 16, 126, 44);
  ctx.fillStyle = '#0F172A';
  ctx.font = '900 26px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(code, 79, 39);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '700 24px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(area, w - 22, 39);

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.font = '800 30px Inter, Arial, sans-serif';
  ctx.fillText(title, 20, 108);

  const tex = configureTexture(canvas, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}


/**
 * Generates a crisp multi-story residential apartment window & balcony grid texture for JNPT Township.
 */
export function getResidentialFacadeTexture(): THREE.CanvasTexture {
  const key = 'residential-facade-512';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#E8E0D4';
  ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 6;
  const rowH = size / rows;
  const colW = size / cols;

  for (let r = 0; r < rows; r++) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
    ctx.fillRect(0, r * rowH, size, 4);
    for (let c = 0; c < cols; c++) {
      const wx = c * colW + 14;
      const wy = r * rowH + 12;
      ctx.fillStyle = (r + c) % 5 === 0 ? '#1E3A5F' : '#26364A';
      ctx.fillRect(wx, wy, colW - 28, rowH - 26);
      // Balcony ledge
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(wx - 4, wy + rowH - 28, colW - 20, 6);
    }
  }

  const tex = configureTexture(canvas, { srgb: true, repeatX: 1, repeatY: 1 });
  textureCache.set(key, tex);
  return tex;
}

/**
 * Generates a crisp weathered concrete 2-lane Yard Boulevard texture with dashed white divider,
 * solid edge lines, and bidirectional white arrows (matching Ref 2).
 */
export function getYardBoulevardTexture(): THREE.CanvasTexture {
  const key = 'yard-boulevard-512-v2';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 1024;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#3b3f45';
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 4200; i++) {
    const gx = hash2d(i * 1.7, 3.1) * w;
    const gy = hash2d(i * 2.3, 7.9) * h;
    const v = Math.floor(52 + hash2d(i, 11.4) * 28);
    ctx.fillStyle = `rgb(${v},${v + 3},${v + 7})`;
    ctx.fillRect(gx, gy, 2, 2);
  }

  // Subtle tire wear along both lanes
  ctx.fillStyle = 'rgba(42, 46, 52, 0.34)';
  ctx.fillRect(82, 0, 90, h);
  ctx.fillRect(340, 0, 90, h);

  // Crisp solid white edge lines
  ctx.fillStyle = 'rgba(241, 245, 249, 0.90)';
  ctx.fillRect(14, 0, 12, h);
  ctx.fillRect(w - 26, 0, 12, h);

  // Crisp dashed white center divider
  ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
  for (let y = 20; y < h; y += 112) {
    ctx.fillRect(w / 2 - 8, y, 16, 64);
  }

  // Painted directional arrows (Southbound ↓ left lane, Northbound ↑ right lane)
  ctx.fillStyle = 'rgba(241, 245, 249, 0.65)';
  const drawArrow = (cx: number, cy: number, dirY: 1 | -1) => {
    ctx.fillRect(cx - 10, cy - 40, 20, 80);
    ctx.beginPath();
    ctx.moveTo(cx, cy + dirY * 68);
    ctx.lineTo(cx - 30, cy + dirY * 20);
    ctx.lineTo(cx + 30, cy + dirY * 20);
    ctx.closePath();
    ctx.fill();
  };
  [256, 768].forEach((ay) => {
    drawArrow(128, ay, 1);
    drawArrow(384, ay, -1);
  });

  const tex = configureTexture(c, { srgb: true, repeatX: 1, repeatY: 6 });
  textureCache.set(key, tex);
  return tex;
}

/**
 * Generates a perpendicular Yard Cross-Alley asphalt road texture with white edge lines & dashes.
 */
export function getYardCrossAlleyTexture(): THREE.CanvasTexture {
  const key = 'yard-cross-alley-512-v2';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#3b3f45';
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 2400; i++) {
    const gx = hash2d(i * 2.1, 5.3) * w;
    const gy = hash2d(i * 3.7, 1.9) * h;
    const v = Math.floor(52 + hash2d(i, 9.7) * 28);
    ctx.fillStyle = `rgb(${v},${v + 3},${v + 7})`;
    ctx.fillRect(gx, gy, 2, 2);
  }

  ctx.fillStyle = 'rgba(241, 245, 249, 0.88)';
  ctx.fillRect(0, 16, w, 14);
  ctx.fillRect(0, h - 30, w, 14);

  for (let x = 20; x < w; x += 96) {
    ctx.fillRect(x, h / 2 - 6, 52, 12);
  }

  const tex = configureTexture(c, { srgb: true, repeatX: 4, repeatY: 1 });
  textureCache.set(key, tex);
  return tex;
}

/**
 * Generates a seamless dark weathered asphalt intersection texture matching boulevard & cross-alleys.
 */
export function getYardIntersectionHatchTexture(): THREE.CanvasTexture {
  const key = 'yard-intersection-hatch-256-v2';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#3b3f45';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 900; i++) {
    const gx = hash2d(i * 1.9, 4.1) * size;
    const gy = hash2d(i * 2.7, 6.3) * size;
    const v = Math.floor(52 + hash2d(i, 8.2) * 28);
    ctx.fillStyle = `rgb(${v},${v + 3},${v + 7})`;
    ctx.fillRect(gx, gy, 2, 2);
  }

  // Subtle white stop bars on approaches
  ctx.fillStyle = 'rgba(241, 245, 249, 0.72)';
  ctx.fillRect(24, 6, size - 48, 8);
  ctx.fillRect(24, size - 14, size - 48, 8);
  ctx.fillRect(6, 24, 8, size - 48);
  ctx.fillRect(size - 14, 24, 8, size - 48);

  const tex = configureTexture(c, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}

/**
 * Generates a crisp thick off-white & safety-yellow 40ft container ground slot rectangle (alpha-transparent interior).
 */
export function getContainerSlotOutlineTexture(): THREE.CanvasTexture {
  const key = 'container-slot-outline-128';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.94)';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, w - 14, h - 14);

  // Corner twist-lock yellow pad ticks
  ctx.fillStyle = '#FACC15';
  ctx.fillRect(2, 2, 24, 26);
  ctx.fillRect(w - 26, 2, 24, 26);
  ctx.fillRect(2, h - 28, 24, 26);
  ctx.fillRect(w - 26, h - 28, 24, 26);

  const tex = configureTexture(c, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}

/** Crisp ITV/AGV Cab ID Decal Plate */
export function getTruckIdBadgeTexture(truckId: string): THREE.CanvasTexture {
  const key = `truck-id-${truckId}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 256;
  const h = 96;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  ctx.fillStyle = '#FACC15';
  ctx.font = '900 44px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(truckId, w / 2, h / 2 + 2);

  const tex = configureTexture(c, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}

/** PBR High-Vis Safety Vest Texture (Neon Chartreuse/Orange + Silver Reflective Stripes) */
export function getSafetyVestTexture(): PbrTextureSet {
  const key = 'worker-safety-vest';
  const cached = pbrSetCache.get(key);
  if (cached) return cached;

  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#CAEE18';
  ctx.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 6) {
    ctx.fillStyle = y % 12 === 0 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.06)';
    ctx.fillRect(0, y, s, 3);
  }
  // Dual silver reflective stripes + dark zipper seam
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(0, 128, s, 26);
  ctx.fillRect(0, 186, s, 26);
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(s / 2 - 5, 0, 10, s);
  // Orange shoulder accent
  ctx.fillStyle = '#F97316';
  ctx.fillRect(0, 0, s, 34);

  const b = document.createElement('canvas');
  b.width = s;
  b.height = s;
  const bCtx = b.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, s, s);
  bCtx.fillStyle = '#B8B8B8';
  bCtx.fillRect(0, 128, s, 26);
  bCtx.fillRect(0, 186, s, 26);

  const r = document.createElement('canvas');
  r.width = s;
  r.height = s;
  const rCtx = r.getContext('2d')!;
  rCtx.fillStyle = '#D8D8D8';
  rCtx.fillRect(0, 0, s, s);
  rCtx.fillStyle = '#404040';
  rCtx.fillRect(0, 128, s, 26);
  rCtx.fillRect(0, 186, s, 26);

  const out: PbrTextureSet = {
    map: configureTexture(c, { srgb: true }),
    bumpMap: configureTexture(b, { srgb: false }),
    roughnessMap: configureTexture(r, { srgb: false }),
  };
  pbrSetCache.set(key, out);
  return out;
}

/** PBR Crisply Pressed Supervisor/Manager Uniform Shirt */
export function getManagerShirtTexture(): THREE.CanvasTexture {
  const key = 'manager-shirt-256';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#E0F2FE';
  ctx.fillRect(0, 0, s, s);
  // Subtle pinstripe + JNPT blue breast pocket badge + dark tie
  ctx.fillStyle = 'rgba(29, 94, 168, 0.12)';
  for (let x = 0; x < s; x += 16) ctx.fillRect(x, 0, 2, s);
  ctx.fillStyle = '#15549A';
  ctx.fillRect(s / 2 - 8, 12, 16, 150);
  ctx.fillRect(s / 2 + 28, 66, 38, 30);

  const tex = configureTexture(c, { srgb: true });
  textureCache.set(key, tex);
  return tex;
}

/** PBR Dark Industrial Cargo Trousers */
export function getWorkTrousersTexture(): THREE.CanvasTexture {
  const key = 'work-trousers-256';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 120, s, 44); // knee reinforcement
  ctx.fillStyle = '#FACC15';
  ctx.fillRect(0, 198, s, 14); // lower reflective ankle band

  const tex = configureTexture(c, { srgb: true });
  textureCache.set(key, tex);
  return tex;
}

/** Photovoltaic Solar Array Grid Texture for Warehouse Rooftops */
export function getSolarPanelTexture(): THREE.CanvasTexture {
  const key = 'warehouse-solar-256';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0F2A4D';
  ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, s - 4, s - 4);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
  ctx.lineWidth = 2;
  for (let i = 1; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo((s / 6) * i, 0);
    ctx.lineTo((s / 6) * i, s);
    ctx.stroke();
  }
  for (let j = 1; j < 4; j++) {
    ctx.beginPath();
    ctx.moveTo(0, (s / 4) * j);
    ctx.lineTo(s, (s / 4) * j);
    ctx.stroke();
  }

  const tex = configureTexture(c, { srgb: true, repeatX: 3, repeatY: 6 });
  textureCache.set(key, tex);
  return tex;
}

/** Crisp Indian Railways Locomotive Cab Numberplate & Train ID Texture */
export function getLocoNumberplateTexture(
  locoNumber: string,
  trainId: string,
  accentColor = '#FACC15'
): THREE.CanvasTexture {
  const key = `loco-plate-${trainId}-${locoNumber}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 256;
  const h = 96;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 5;
  ctx.strokeRect(3, 3, w - 6, h - 6);

  ctx.fillStyle = accentColor;
  ctx.font = '900 32px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(locoNumber, w / 2, 34);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '800 20px Inter, Arial, sans-serif';
  ctx.fillText(trainId, w / 2, 70);

  const tex = configureTexture(c, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}

/** Realistic coastal soil, gravel embankment & dry scrub PBR texture set */
export function getCoastalTerrainTextures(variant: 'mainland' | 'mangrove' = 'mainland'): PbrTextureSet {
  const key = `coastal-terrain-${variant}-v2`;
  const cached = pbrSetCache.get(key);
  if (cached) return cached;

  const s = 512;
  const colC = document.createElement('canvas');
  colC.width = s;
  colC.height = s;
  const ctx = colC.getContext('2d')!;

  const bumpC = document.createElement('canvas');
  bumpC.width = s;
  bumpC.height = s;
  const bCtx = bumpC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = s;
  roughC.height = s;
  const rCtx = roughC.getContext('2d')!;

  ctx.fillStyle = variant === 'mainland' ? '#5c6352' : '#353d2e';
  ctx.fillRect(0, 0, s, s);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, s, s);
  rCtx.fillStyle = variant === 'mainland' ? '#e8e8e8' : '#dcdcdc';
  rCtx.fillRect(0, 0, s, s);

  // Subtle organic earth/gravel/mudflat mottling (wrapped across tile seams)
  const blotchCount = variant === 'mangrove' ? 620 : 420;
  for (let i = 0; i < blotchCount; i++) {
    const x = hash2d(i * 1.3, 4.7) * s;
    const y = hash2d(i * 2.9, 8.1) * s;
    const rad = 8 + hash2d(i * 5.1, 2.3) * (variant === 'mangrove' ? 38 : 34);
    const tone = hash2d(i * 3.7, 9.2);
    let rStyle: string | null = null;
    if (variant === 'mainland') {
      ctx.fillStyle =
        tone > 0.62
          ? 'rgba(112, 108, 92, 0.22)'
          : tone > 0.3
            ? 'rgba(78, 86, 66, 0.24)'
            : 'rgba(128, 122, 104, 0.16)';
    } else {
      if (tone > 0.72) {
        ctx.fillStyle = 'rgba(70, 88, 55, 0.32)'; // olive moss
      } else if (tone > 0.45) {
        ctx.fillStyle = 'rgba(61, 57, 44, 0.34)'; // damp coastal humus
      } else if (tone > 0.2) {
        ctx.fillStyle = 'rgba(38, 43, 34, 0.36)'; // wet tidal dark earth
        rStyle = 'rgba(155, 155, 155, 0.32)';
      } else {
        ctx.fillStyle = 'rgba(92, 86, 69, 0.26)'; // sandy silt patch
      }
    }

    for (const ox of [-s, 0, s]) {
      for (const oy of [-s, 0, s]) {
        if (x + ox + rad < 0 || x + ox - rad > s || y + oy + rad < 0 || y + oy - rad > s) continue;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        ctx.fill();
        if (rStyle) {
          rCtx.fillStyle = rStyle;
          rCtx.beginPath();
          rCtx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
          rCtx.fill();
        }
      }
    }
  }

  // Fine gravel & soil micro-grain
  for (let i = 0; i < 3800; i++) {
    const x = hash2d(i * 7.1, 1.9) * s;
    const y = hash2d(i * 4.3, 6.4) * s;
    const sz = 1 + hash2d(i, 3.2) * 2.2;
    const v = Math.floor((variant === 'mangrove' ? 75 : 105) + hash2d(i * 2.1, 5.5) * 60);
    ctx.fillStyle = `rgba(${v}, ${v - 4}, ${v - 10}, 0.20)`;
    ctx.fillRect(x, y, sz, sz);
    const bv = Math.floor(100 + hash2d(i * 3.3, 7.7) * 56);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, sz, sz);
  }

  const rep = variant === 'mangrove' ? 0.075 : 0.045;
  const set: PbrTextureSet = {
    map: configureTexture(colC, { srgb: true, repeatX: rep, repeatY: rep }),
    bumpMap: configureTexture(bumpC, { srgb: false, repeatX: rep, repeatY: rep }),
    roughnessMap: configureTexture(roughC, { srgb: false, repeatX: rep, repeatY: rep }),
  };
  pbrSetCache.set(key, set);
  return set;
}

/** API-650 bolted/welded steel tank shell texture with hazard band & JNPA Zone 3 stencil */
export function getApi650TankShellTexture(
  bandColor: string,
  tankCode: string,
  productLabel: string,
  shellBase = '#f1f5f9'
): THREE.CanvasTexture {
  const key = `api650-shell-${tankCode}-${bandColor}-${shellBase}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = shellBase;
  ctx.fillRect(0, 0, w, h);

  // Horizontal API-650 shell courses (7 courses) & staggered vertical plate welds
  const courses = 7;
  const ch = h / courses;
  for (let c = 0; c < courses; c++) {
    const y0 = c * ch;
    const tone = c % 2 === 0 ? 'rgba(15, 23, 42, 0.028)' : 'rgba(255, 255, 255, 0.08)';
    ctx.fillStyle = tone;
    ctx.fillRect(0, y0, w, ch);
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, y0);
    ctx.lineTo(w, y0);
    ctx.stroke();

    const offset = (c % 2) * 84;
    for (let x = offset; x < w; x += 168) {
      ctx.strokeStyle = 'rgba(71, 85, 105, 0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y0);
      ctx.lineTo(x, y0 + ch);
      ctx.stroke();
    }
  }

  // Upper & mid color-coded hazard band
  ctx.fillStyle = bandColor;
  ctx.fillRect(0, 78, w, 46);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
  ctx.fillRect(0, 124, w, 6);

  // Dual front/back tank stencils around cylinder circumference
  [256, 768].forEach((cx) => {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(cx - 118, 178, 236, 132);
    ctx.strokeStyle = bandColor;
    ctx.lineWidth = 6;
    ctx.strokeRect(cx - 118, 178, 236, 132);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 44px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tankCode, cx, 224);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 22px monospace';
    ctx.fillText(productLabel.toUpperCase(), cx, 276);
  });

  const tex = configureTexture(canvas, { srgb: true });
  textureCache.set(key, tex);
  return tex;
}

/** Shared horizontal & vertical weld-seam bump map for Zone 3 industrial storage tanks */
export function getApi650TankBumpTexture(): THREE.CanvasTexture {
  const key = 'api650-tank-bump';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, w, h);
  const ch = h / 7;
  for (let c = 0; c < 7; c++) {
    ctx.fillStyle = '#a8a8a8';
    ctx.fillRect(0, c * ch, w, 3);
    const offset = (c % 2) * 42;
    for (let x = offset; x < w; x += 84) {
      ctx.fillRect(x, c * ch, 2, ch);
    }
  }

  const tex = configureTexture(canvas, { srgb: false });
  textureCache.set(key, tex);
  return tex;
}

/** Crisp signage texture for Zone 3 Pump House, Fire Station, PESO Gatehouse, Custody Skid & Gantry */
export function getZone3FacilitySignTexture(
  title: string,
  subtitle: string,
  accentColor: string
): THREE.CanvasTexture {
  const key = `zone3-sign-${title}-${subtitle}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 768;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, w, 14);
  ctx.fillRect(0, h - 10, w, 10);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 34px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title.toUpperCase(), w / 2, 74);

  ctx.fillStyle = accentColor;
  ctx.font = '700 24px monospace';
  ctx.fillText(subtitle.toUpperCase(), w / 2, 132);

  const tex = configureTexture(canvas, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}

/** Flat asphalt road stencil for 'HAZMAT' or '15' speed markings */
export function getRoadStencilTexture(label: 'HAZMAT' | '15'): THREE.CanvasTexture {
  const key = `road-stencil-${label}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = label === 'HAZMAT' ? '#f59e0b' : '#f8fafc';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, w - 20, h - 20);
  ctx.fillStyle = label === 'HAZMAT' ? '#facc15' : '#f8fafc';
  ctx.font = label === 'HAZMAT' ? '900 44px Inter, Arial, sans-serif' : '900 66px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, w / 2, h / 2 + 2);

  const tex = configureTexture(canvas, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}


/** Neutral pale-tinted leafy cutout texture so InstancedMesh.setColorAt yields crisp vibrant Konkan greens */
export function getLeafyCanopyBrightTexture(): THREE.CanvasTexture {
  const key = 'leafy-canopy-bright-alpha';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  for (let i = 0; i < 210; i++) {
    const ang = hash2d(i, 3) * Math.PI * 2;
    const rad = Math.pow(hash2d(i, 11), 0.62) * 104;
    const cx = size / 2 + Math.cos(ang) * rad * 0.94;
    const cy = size / 2 + Math.sin(ang) * rad * 0.88;
    const leafR = 11 + hash2d(i, 23) * 16;
    const l = Math.floor(210 + hash2d(i, 37) * 44);
    ctx.fillStyle = `rgb(${Math.floor(l * 0.92)}, ${l}, ${Math.floor(l * 0.86)})`;
    ctx.beginPath();
    ctx.ellipse(cx, cy, leafR, leafR * 0.72, hash2d(i, 41) * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = configureTexture(canvas, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}

/** Pale neutral palm frond cutout texture for rich tinted coconut & coastal palms */
export function getPalmFrondBrightTexture(): THREE.CanvasTexture {
  const key = 'palm-frond-bright-alpha';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = '#d9ecd2';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(12, h / 2);
  ctx.quadraticCurveTo(w * 0.55, h * 0.34, w - 10, h * 0.58);
  ctx.stroke();

  for (let i = 0; i < 24; i++) {
    const t = i / 23;
    const x = 18 + t * (w - 34);
    const y = h / 2 - Math.sin(t * Math.PI) * 28;
    const len = 18 + Math.sin(t * Math.PI) * 54;
    ctx.fillStyle = i % 2 === 0 ? '#ecf7e6' : '#d5ebd0';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 12, y - len * 0.7, x + 26, y - len);
    ctx.quadraticCurveTo(x + 10, y - len * 0.4, x + 4, y);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 12, y + len * 0.7, x + 26, y + len);
    ctx.quadraticCurveTo(x + 10, y + len * 0.4, x + 4, y);
    ctx.fill();
  }

  const tex = configureTexture(canvas, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}

/** Crisp high-resolution 1024x1024 Konkan grass, dry earth & basalt soil PBR set for vertex-color splatting */
export function getGreenHillEarthTextures(): PbrTextureSet {
  const key = 'green-hill-earth-pbr-1024';
  const cached = pbrSetCache.get(key);
  if (cached) return cached;

  const s = 1024;
  const colC = document.createElement('canvas');
  colC.width = s;
  colC.height = s;
  const ctx = colC.getContext('2d')!;

  const bumpC = document.createElement('canvas');
  bumpC.width = s;
  bumpC.height = s;
  const bCtx = bumpC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = s;
  roughC.height = s;
  const rCtx = roughC.getContext('2d')!;

  ctx.fillStyle = '#dcded7';
  ctx.fillRect(0, 0, s, s);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, s, s);
  rCtx.fillStyle = '#ebebeb';
  rCtx.fillRect(0, 0, s, s);

  // Broad organic earth/turf patches & dry straw mottling
  for (let i = 0; i < 1600; i++) {
    const x = hash2d(i * 1.9, 3.1) * s;
    const y = hash2d(i * 3.7, 7.2) * s;
    const rad = 10 + hash2d(i * 2.3, 5.4) * 34;
    const tone = hash2d(i, 9.1);
    ctx.fillStyle =
      tone > 0.55
        ? 'rgba(244, 246, 232, 0.28)'
        : tone > 0.25
          ? 'rgba(176, 174, 154, 0.25)'
          : 'rgba(132, 134, 118, 0.24)';
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  // Fine Konkan grass blades, basalt pebble grit & soil pores
  for (let i = 0; i < 14000; i++) {
    const x = hash2d(i * 5.7, 1.3) * s;
    const y = hash2d(i * 8.1, 4.9) * s;
    const w = 1 + hash2d(i, 6.2) * 2.4;
    const h = 2 + hash2d(i, 4.1) * 4.5;
    const bv = Math.floor(72 + hash2d(i * 2.9, 3.7) * 110);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, w, h);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(84,82,70,0.22)';
    ctx.fillRect(x, y, w, h);
  }

  const set: PbrTextureSet = {
    map: configureTexture(colC, { srgb: true, repeatX: 0.055, repeatY: 0.055 }),
    bumpMap: configureTexture(bumpC, { srgb: false, repeatX: 0.055, repeatY: 0.055 }),
    roughnessMap: configureTexture(roughC, { srgb: false, repeatX: 0.055, repeatY: 0.055 }),
  };
  pbrSetCache.set(key, set);
  return set;
}

/** Wet tidal intertidal silt / mudflat PBR texture set for Zone 8 Nhava Creek */
export function getWetMudflatTextures(): PbrTextureSet {
  const key = 'wet-mudflat-pbr';
  const cached = pbrSetCache.get(key);
  if (cached) return cached;

  const s = 512;
  const colC = document.createElement('canvas');
  colC.width = s;
  colC.height = s;
  const ctx = colC.getContext('2d')!;

  const bumpC = document.createElement('canvas');
  bumpC.width = s;
  bumpC.height = s;
  const bCtx = bumpC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = s;
  roughC.height = s;
  const rCtx = roughC.getContext('2d')!;

  ctx.fillStyle = '#4e483c';
  ctx.fillRect(0, 0, s, s);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, s, s);
  rCtx.fillStyle = '#525252'; // glossy wet mud puddles
  rCtx.fillRect(0, 0, s, s);

  for (let i = 0; i < 360; i++) {
    const x = hash2d(i * 2.1, 4.4) * s;
    const y = hash2d(i * 3.9, 6.2) * s;
    const rw = 16 + hash2d(i, 8.3) * 46;
    const rh = 6 + hash2d(i, 1.9) * 16;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(64, 72, 52, 0.34)' : 'rgba(94, 84, 68, 0.28)';
    ctx.beginPath();
    ctx.ellipse(x, y, rw, rh, 0.15, 0, Math.PI * 2);
    ctx.fill();

    rCtx.fillStyle = i % 2 === 0 ? 'rgb(48,48,48)' : 'rgb(112,112,112)';
    rCtx.beginPath();
    rCtx.ellipse(x, y, rw * 0.85, rh * 0.85, 0.15, 0, Math.PI * 2);
    rCtx.fill();
  }

  const set: PbrTextureSet = {
    map: configureTexture(colC, { srgb: true, repeatX: 0.04, repeatY: 0.04 }),
    bumpMap: configureTexture(bumpC, { srgb: false, repeatX: 0.04, repeatY: 0.04 }),
    roughnessMap: configureTexture(roughC, { srgb: false, repeatX: 0.04, repeatY: 0.04 }),
  };
  pbrSetCache.set(key, set);
  return set;
}

/** 1024x256 upright Eco-Reserve entrance signboard for Zone 2 Green Zone Hill */
export function getZone2EcoReserveSignTexture(): THREE.CanvasTexture {
  const key = 'zone2-eco-reserve-sign';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 1024;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f2419';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#22c55e';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  ctx.fillStyle = '#22c55e';
  ctx.fillRect(24, 24, 18, h - 48);

  ctx.fillStyle = '#4ade80';
  ctx.font = '900 44px Inter, Arial, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('ZONE 2 · GREEN ZONE HILL & FOOTHILLS', 68, 86);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 32px Inter, Arial, sans-serif';
  ctx.fillText('JNPA Eco-Buffer · VTS & Mangrove Reserve', 68, 166);

  const tex = configureTexture(canvas, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}

/** Upright CRZ-IA Mangrove Conservation Boardwalk Sign */
export function getMangroveBufferSignTexture(): THREE.CanvasTexture {
  const key = 'zone8-mangrove-boardwalk-sign';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 768;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0d2b22';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, w - 12, h - 12);

  ctx.fillStyle = '#34d399';
  ctx.font = '900 30px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('JNPA MANGROVE CONSERVATION BUFFER · CRZ-IA', w / 2, 68);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 22px monospace';
  ctx.fillText('NHAVA CREEK RHIZOPHORA SANCTUARY · ZONE 8 (913.6 ha)', w / 2, 128);

  const tex = configureTexture(canvas, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}

/** High-resolution fascia sign for JNPA SEZ Gate 05 & CFS-01 / CFS-02 / EDI Customs Office */
export function getZone5SezSignTexture(title: string, subtitle: string, accent = '#ec4899'): THREE.CanvasTexture {
  const key = `zone5-sez-${title}-${subtitle}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 1024;
  const h = 224;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, w, 16);
  ctx.fillRect(0, h - 12, w, 12);

  drawJnptWaveGlobe(ctx, 108, h / 2, 54, '#FFFFFF', '#0f172a');

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 44px Inter, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(title.toUpperCase(), 188, 82);

  ctx.fillStyle = accent;
  ctx.font = '700 28px monospace';
  ctx.fillText(subtitle.toUpperCase(), 188, 148);

  const tex = configureTexture(canvas, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}

/** High-resolution 1024x256 fascia sign for JNPA · VTS & MET STATION */
export function getVtsStationSignTexture(): THREE.CanvasTexture {
  const key = 'vts-station-fascia-1024';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 1024;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f2342';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(0, 0, w, 16);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(0, h - 14, w, 14);

  drawJnptWaveGlobe(ctx, 118, h / 2, 62, '#FFFFFF', '#0f2342');

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 50px Inter, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('JNPA · VTS & MET STATION', 206, 94);

  ctx.fillStyle = '#93c5fd';
  ctx.font = '700 32px Inter, Arial, sans-serif';
  ctx.fillText('Vessel Traffic Service · Nhava Sheva', 206, 168);

  const tex = configureTexture(canvas, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}

/** Crisp Perimeter Gate Warning Plaque for Zone 2 Hilltop VTS Gate */
export function getVtsGateSignTexture(): THREE.CanvasTexture {
  const key = 'vts-gate-restricted-sign';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 768;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  ctx.fillStyle = '#facc15';
  ctx.font = '900 32px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('RESTRICTED AREA · JNPA VTS & MET STATION', w / 2, 72);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 22px monospace';
  ctx.fillText('COASTAL RADAR & PORT METEOROLOGY · AUTHORIZED PERSONNEL', w / 2, 130);

  const tex = configureTexture(canvas, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}

/** Crisp Flat Concrete Header Strip for SEZ-E1..E4, EV Charging & Emergency Exit Pads */
export function getSezBayHeaderTexture(code: string, subtitle: string, accent = '#22d3ee'): THREE.CanvasTexture {
  const key = `sez-bay-header-${code}-${subtitle}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const w = 768;
  const h = 144;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 22, h);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 42px Inter, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(code.toUpperCase(), 48, 52);

  ctx.fillStyle = accent;
  ctx.font = '700 26px monospace';
  ctx.fillText(subtitle.toUpperCase(), 48, 104);

  const tex = configureTexture(canvas, { srgb: true, clamp: true });
  textureCache.set(key, tex);
  return tex;
}

// Periodic seamless 2D value noise helper on [0, period)
function seamlessNoise2(x: number, y: number, period: number, seed = 0): number {
  const ix0 = ((Math.floor(x) % period) + period) % period;
  const iy0 = ((Math.floor(y) % period) + period) % period;
  const ix1 = (ix0 + 1) % period;
  const iy1 = (iy0 + 1) % period;
  const fx = x - Math.floor(x);
  const fy = y - Math.floor(y);
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2d(ix0 + seed * 13.7, iy0 + seed * 7.3);
  const b = hash2d(ix1 + seed * 13.7, iy0 + seed * 7.3);
  const c = hash2d(ix0 + seed * 13.7, iy1 + seed * 7.3);
  const d = hash2d(ix1 + seed * 13.7, iy1 + seed * 7.3);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function seamlessFbm(nx: number, ny: number, basePeriod: number, octaves = 3, seed = 0): number {
  let sum = 0;
  let amp = 0.55;
  let norm = 0;
  let p = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += seamlessNoise2(nx * p, ny * p, p, seed + o * 19.3) * amp;
    norm += amp;
    p *= 2;
    amp *= 0.5;
  }
  return sum / Math.max(norm, 1e-6);
}

/** Seamless 512x512 Sahyadri basalt/strata + clean rock ledge PBR set for distant hills & ridges */
export function getSahyadriMountainTextures(): PbrTextureSet {
  const key = 'sahyadri-mountain-pbr-512-v3';
  const cached = pbrSetCache.get(key);
  if (cached) return cached;

  const s = 512;
  const colC = document.createElement('canvas');
  colC.width = s;
  colC.height = s;
  const ctx = colC.getContext('2d')!;

  const bumpC = document.createElement('canvas');
  bumpC.width = s;
  bumpC.height = s;
  const bCtx = bumpC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = s;
  roughC.height = s;
  const rCtx = roughC.getContext('2d')!;

  const colImg = ctx.createImageData(s, s);
  const bumpImg = bCtx.createImageData(s, s);
  const roughImg = rCtx.createImageData(s, s);

  for (let py = 0; py < s; py++) {
    const ny = py / s;
    for (let px = 0; px < s; px++) {
      const nx = px / s;
      const macro = seamlessFbm(nx, ny, 5, 3, 2.1);
      const midCrag = seamlessFbm(nx + 0.17, ny + 0.43, 12, 2, 7.9);
      const screeN = seamlessNoise2(nx * 24, ny * 24, 24, 19.3);
      const cragRidge = 1.0 - Math.abs(screeN * 2.0 - 1.0);

      // Clean Deccan trap horizontal basalt bedding + restrained vertical jointing (zero sandy speckle)
      const strataPos = ny * 7.0 + (macro - 0.5) * 0.65 + (midCrag - 0.5) * 0.14;
      const bedFrac = strataPos - Math.floor(strataPos);
      const ledgeGroove = bedFrac < 0.13 ? 1.0 - bedFrac / 0.13 : 0.0;
      const ledgeLip = bedFrac >= 0.13 && bedFrac < 0.34 ? 1.0 - (bedFrac - 0.13) / 0.21 : 0.0;

      const vJointNoise = seamlessNoise2((nx + (macro - 0.5) * 0.05) * 16, ny * 6, 16, 13.1);
      const vCrack = Math.pow(1.0 - Math.abs(vJointNoise * 2.0 - 1.0), 3.2);

      // Calm neutral slate-grey albedo (166..238) with zero warm sandy/khaki tint
      const baseLum =
        198 +
        (macro - 0.5) * 22 +
        (midCrag - 0.5) * 16 +
        (cragRidge - 0.5) * 8 +
        ledgeLip * 16 -
        ledgeGroove * 24 -
        vCrack * 14;
      const lum = Math.min(242, Math.max(164, Math.round(baseLum)));
      const r = lum;
      const g = lum;
      const b = Math.min(244, lum + 2);

      // Cleaner horizontal rock-ledge relief without grainy high-frequency static
      const bumpVal =
        128 +
        (midCrag - 0.5) * 34 +
        (cragRidge - 0.5) * 16 +
        ledgeLip * 38 -
        ledgeGroove * 52 -
        vCrack * 32;
      const bv = Math.min(228, Math.max(64, Math.round(bumpVal)));

      // Matte high roughness: 0.89..0.98 (227..250)
      const roughVal = 236 + ledgeGroove * 10 + vCrack * 8 - ledgeLip * 8;
      const rv = Math.min(250, Math.max(227, Math.round(roughVal)));

      const idx = (py * s + px) * 4;
      colImg.data[idx] = r;
      colImg.data[idx + 1] = g;
      colImg.data[idx + 2] = b;
      colImg.data[idx + 3] = 255;

      bumpImg.data[idx] = bv;
      bumpImg.data[idx + 1] = bv;
      bumpImg.data[idx + 2] = bv;
      bumpImg.data[idx + 3] = 255;

      roughImg.data[idx] = rv;
      roughImg.data[idx + 1] = rv;
      roughImg.data[idx + 2] = rv;
      roughImg.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(colImg, 0, 0);
  bCtx.putImageData(bumpImg, 0, 0);
  rCtx.putImageData(roughImg, 0, 0);

  const set: PbrTextureSet = {
    map: configureTexture(colC, { srgb: true, anisotropy: 8 }),
    bumpMap: configureTexture(bumpC, { srgb: false, anisotropy: 8 }),
    roughnessMap: configureTexture(roughC, { srgb: false, anisotropy: 8 }),
  };
  pbrSetCache.set(key, set);
  return set;
}

/**
 * Seamless 256x256 mottled leaf-cluster PBR set using high-value neutral light-grey luminance (~0.72..1.0)
 * so multiplying by instanced foliage hues + vertex AO produces rich natural coastal greens without black crush.
 */
export function getFoliageCanopyPbrTextures(): PbrTextureSet {
  const key = 'foliage-canopy-pbr-256';
  const cached = pbrSetCache.get(key);
  if (cached) return cached;

  const s = 256;
  const colC = document.createElement('canvas');
  colC.width = s;
  colC.height = s;
  const ctx = colC.getContext('2d')!;

  const bumpC = document.createElement('canvas');
  bumpC.width = s;
  bumpC.height = s;
  const bCtx = bumpC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = s;
  roughC.height = s;
  const rCtx = roughC.getContext('2d')!;

  ctx.fillStyle = '#cfcfcf';
  ctx.fillRect(0, 0, s, s);
  bCtx.fillStyle = '#787878';
  bCtx.fillRect(0, 0, s, s);
  rCtx.fillStyle = '#e2e2e2'; // ~0.89 base matte roughness
  rCtx.fillRect(0, 0, s, s);

  // Tile-wrapped overlapping crisp leaf-clump ellipses (neutral high luminance 182..254)
  for (let i = 0; i < 620; i++) {
    const cx = hash2d(i * 1.7, 3.1) * s;
    const cy = hash2d(i * 2.9, 6.7) * s;
    const rx = 5.5 + hash2d(i, 9.4) * 10.5;
    const ry = rx * (0.62 + hash2d(i, 12.8) * 0.34);
    const ang = hash2d(i, 15.2) * Math.PI;
    const t = hash2d(i, 21.6);

    const lum = Math.round(184 + t * 70);
    const cr = Math.min(255, lum - 2);
    const cg = Math.min(255, lum + 1);
    const cb = Math.min(255, lum - 4);
    const bv = Math.round(92 + t * 136);
    const rv = Math.round(210 + (1.0 - t) * 32); // 0.82..0.95 matte foliage roughness

    for (const ox of [-s, 0, s]) {
      for (const oy of [-s, 0, s]) {
        if (cx + ox + rx < 0 || cx + ox - rx > s || cy + oy + ry < 0 || cy + oy - ry > s) continue;
        ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, 0.72)`;
        ctx.beginPath();
        ctx.ellipse(cx + ox, cy + oy, rx, ry, ang, 0, Math.PI * 2);
        ctx.fill();

        bCtx.fillStyle = `rgba(${bv}, ${bv}, ${bv}, 0.78)`;
        bCtx.beginPath();
        bCtx.ellipse(cx + ox, cy + oy, rx * 0.92, ry * 0.92, ang, 0, Math.PI * 2);
        bCtx.fill();

        rCtx.fillStyle = `rgba(${rv}, ${rv}, ${rv}, 0.65)`;
        rCtx.beginPath();
        rCtx.ellipse(cx + ox, cy + oy, rx, ry, ang, 0, Math.PI * 2);
        rCtx.fill();
      }
    }
  }

  const set: PbrTextureSet = {
    map: configureTexture(colC, { srgb: true, anisotropy: 8 }),
    bumpMap: configureTexture(bumpC, { srgb: false, anisotropy: 8 }),
    roughnessMap: configureTexture(roughC, { srgb: false, anisotropy: 8 }),
  };
  pbrSetCache.set(key, set);
  return set;
}

/** Seamless 128x256 vertical fibrous grey-brown tree bark PBR set */
export function getTreeBarkPbrTextures(): PbrTextureSet {
  const key = 'tree-bark-pbr-128x256';
  const cached = pbrSetCache.get(key);
  if (cached) return cached;

  const w = 128;
  const h = 256;
  const colC = document.createElement('canvas');
  colC.width = w;
  colC.height = h;
  const ctx = colC.getContext('2d')!;

  const bumpC = document.createElement('canvas');
  bumpC.width = w;
  bumpC.height = h;
  const bCtx = bumpC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = w;
  roughC.height = h;
  const rCtx = roughC.getContext('2d')!;

  const colImg = ctx.createImageData(w, h);
  const bumpImg = bCtx.createImageData(w, h);
  const roughImg = rCtx.createImageData(w, h);

  for (let py = 0; py < h; py++) {
    const ny = py / h;
    for (let px = 0; px < w; px++) {
      const nx = px / w;
      // Vertically stretched bark ridges & fissures (high freq X, lower freq Y)
      const warp = seamlessNoise2(nx * 8, ny * 8, 8, 4.1) * 0.08;
      const ridge = seamlessNoise2((nx + warp) * 28, ny * 6, 28, 9.3);
      const fiber = seamlessNoise2((nx + warp) * 44, ny * 16, 44, 15.7);
      const fissure = Math.pow(ridge, 1.35) * 0.7 + fiber * 0.3;

      // Muted grey-brown bark (kept moderately bright so trunk tint never crushes)
      const base = 112 + fissure * 68;
      const r = Math.min(255, Math.round(base * 1.06));
      const g = Math.min(255, Math.round(base * 0.96));
      const b = Math.min(255, Math.round(base * 0.84));

      const bv = Math.min(245, Math.max(35, Math.round(48 + fissure * 185)));
      const rv = Math.min(248, Math.max(235, Math.round(235 + (1.0 - fissure) * 12))); // 0.92..0.97

      const idx = (py * w + px) * 4;
      colImg.data[idx] = r;
      colImg.data[idx + 1] = g;
      colImg.data[idx + 2] = b;
      colImg.data[idx + 3] = 255;

      bumpImg.data[idx] = bv;
      bumpImg.data[idx + 1] = bv;
      bumpImg.data[idx + 2] = bv;
      bumpImg.data[idx + 3] = 255;

      roughImg.data[idx] = rv;
      roughImg.data[idx + 1] = rv;
      roughImg.data[idx + 2] = rv;
      roughImg.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(colImg, 0, 0);
  bCtx.putImageData(bumpImg, 0, 0);
  rCtx.putImageData(roughImg, 0, 0);

  const set: PbrTextureSet = {
    map: configureTexture(colC, { srgb: true, anisotropy: 8 }),
    bumpMap: configureTexture(bumpC, { srgb: false, anisotropy: 8 }),
    roughnessMap: configureTexture(roughC, { srgb: false, anisotropy: 8 }),
  };
  pbrSetCache.set(key, set);
  return set;
}

/** Seamless 512x512 mottled coastal grass, moss, leaf-litter & soil PBR set for right-side terrain & pads */
export function getRightGroundEarthTextures(): PbrTextureSet {
  const key = 'right-ground-earth-pbr-512';
  const cached = pbrSetCache.get(key);
  if (cached) return cached;

  const s = 512;
  const colC = document.createElement('canvas');
  colC.width = s;
  colC.height = s;
  const ctx = colC.getContext('2d')!;

  const bumpC = document.createElement('canvas');
  bumpC.width = s;
  bumpC.height = s;
  const bCtx = bumpC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = s;
  roughC.height = s;
  const rCtx = roughC.getContext('2d')!;

  ctx.fillStyle = '#737d5e';
  ctx.fillRect(0, 0, s, s);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, s, s);
  rCtx.fillStyle = '#f2f2f2'; // 0.95 matte ground
  rCtx.fillRect(0, 0, s, s);

  // Tile-wrapped organic patches of muted Konkan turf, moss, dry straw & dark earth
  for (let i = 0; i < 680; i++) {
    const cx = hash2d(i * 1.4, 5.2) * s;
    const cy = hash2d(i * 3.1, 8.6) * s;
    const rad = 10 + hash2d(i * 2.7, 1.9) * 34;
    const tone = hash2d(i * 4.3, 7.1);

    let fillCol: string;
    let roughShade: number;
    if (tone > 0.72) {
      fillCol = 'rgba(138, 146, 108, 0.28)'; // sunlit dry coastal grass
      roughShade = 244;
    } else if (tone > 0.44) {
      fillCol = 'rgba(92, 114, 70, 0.30)'; // muted coastal moss/turf
      roughShade = 240;
    } else if (tone > 0.18) {
      fillCol = 'rgba(110, 102, 82, 0.28)'; // warm brown soil patch
      roughShade = 248;
    } else {
      fillCol = 'rgba(72, 78, 56, 0.32)'; // deeper damp earth / litter
      roughShade = 236;
    }

    for (const ox of [-s, 0, s]) {
      for (const oy of [-s, 0, s]) {
        if (cx + ox + rad < 0 || cx + ox - rad > s || cy + oy + rad < 0 || cy + oy - rad > s) continue;
        ctx.fillStyle = fillCol;
        ctx.beginPath();
        ctx.arc(cx + ox, cy + oy, rad, 0, Math.PI * 2);
        ctx.fill();

        rCtx.fillStyle = `rgba(${roughShade}, ${roughShade}, ${roughShade}, 0.4)`;
        rCtx.beginPath();
        rCtx.arc(cx + ox, cy + oy, rad, 0, Math.PI * 2);
        rCtx.fill();
      }
    }
  }

  // Fine grass-blade & mineral soil micro-speckles (wrapped seamlessly)
  for (let i = 0; i < 6500; i++) {
    const x = hash2d(i * 5.9, 2.3) * s;
    const y = hash2d(i * 7.3, 4.1) * s;
    const sz = 1 + hash2d(i, 9.7) * 2.2;
    const light = i % 3 === 0;
    ctx.fillStyle = light ? 'rgba(164, 172, 132, 0.20)' : 'rgba(64, 68, 48, 0.22)';
    ctx.fillRect(x, y, sz, sz * 1.4);
    const bv = Math.floor(88 + hash2d(i * 2.3, 6.9) * 82);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, sz, sz);
  }

  const set: PbrTextureSet = {
    map: configureTexture(colC, { srgb: true, repeatX: 0.052, repeatY: 0.052, anisotropy: 8 }),
    bumpMap: configureTexture(bumpC, { srgb: false, repeatX: 0.052, repeatY: 0.052, anisotropy: 8 }),
    roughnessMap: configureTexture(roughC, { srgb: false, repeatX: 0.052, repeatY: 0.052, anisotropy: 8 }),
  };
  pbrSetCache.set(key, set);
  return set;
}

/** Soft 128x128 organic dappled humus / canopy contact grounding decal for tree groves */
export function getGroveGroundShadowTexture(): THREE.CanvasTexture {
  const key = 'grove-ground-shadow-128';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, s, s);

  const grad = ctx.createRadialGradient(s * 0.5, s * 0.5, s * 0.06, s * 0.5, s * 0.5, s * 0.48);
  grad.addColorStop(0.0, 'rgba(34, 38, 24, 0.48)');
  grad.addColorStop(0.55, 'rgba(46, 48, 32, 0.26)');
  grad.addColorStop(1.0, 'rgba(46, 48, 32, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, s, s);

  // Subtle dappled leaf-litter specks inside core
  for (let i = 0; i < 42; i++) {
    const a = hash2d(i, 2.7) * Math.PI * 2;
    const r = Math.sqrt(hash2d(i, 5.1)) * s * 0.36;
    const px = s * 0.5 + Math.cos(a) * r;
    const py = s * 0.5 + Math.sin(a) * r;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(62, 54, 36, 0.22)' : 'rgba(26, 34, 20, 0.22)';
    ctx.beginPath();
    ctx.arc(px, py, 3 + hash2d(i, 8.9) * 5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = configureTexture(c, { srgb: true, clamp: true, anisotropy: 4 });
  textureCache.set(key, tex);
  return tex;
}
