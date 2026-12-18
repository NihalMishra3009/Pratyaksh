import * as THREE from 'three';

export const JNPA_ORIGIN = {
  lat0: 18.9495,
  lon0: 72.9485,
} as const;

export const WORLD_SCALE = 0.1; // 1 Three.js unit = 10 real-world meters
const COS_LAT0 = Math.cos((JNPA_ORIGIN.lat0 * Math.PI) / 180);

/** Project WGS84 [lon, lat] to local Three.js [x, z] where 1 unit = 10m (North = -Z, East = +X) */
export function projectLonLat(lon: number, lat: number): [number, number] {
  const metersX = (lon - JNPA_ORIGIN.lon0) * COS_LAT0 * 111320;
  const metersZ = -(lat - JNPA_ORIGIN.lat0) * 110540;
  return [metersX * WORLD_SCALE, metersZ * WORLD_SCALE];
}

export interface GisAuditSummary {
  loaded: boolean;
  error: string | null;
  totalFeatures: number;
  piers: number;
  roads: number;
  railways: number;
  buildings: number;
  tanks: number;
  coastlines: number;
  water: number;
  landuse: number;
  natural: number;
}

export interface GisLineFeature {
  id: string;
  name: string;
  kind: string;
  widthUnits: number;
  points: [number, number][];
}

export interface GisPolyFeature {
  id: string;
  name: string;
  kind: string;
  ring: [number, number][];
  cx: number;
  cz: number;
  areaSqM: number;
}

export interface GisTankFeature {
  id: string;
  cx: number;
  cz: number;
  radius: number;
}

export interface GisDataset {
  audit: GisAuditSummary;
  elephantaPolygon: [number, number][];
  mainlandCoastPolygon: [number, number][];
  pierPolys: GisPolyFeature[];
  pierLines: GisLineFeature[];
  roads: GisLineFeature[];
  railways: GisLineFeature[];
  buildings: GisPolyFeature[];
  tanks: GisTankFeature[];
  waterPolys: GisPolyFeature[];
  mangrovePolys: GisPolyFeature[];
  woodPolys: GisPolyFeature[];
  landusePolys: GisPolyFeature[];
}

export const TERMINAL_SPECS = [
  {
    id: 'NSIGT',
    name: 'NSIGT (DP World Gateway)',
    quayM: 330,
    draftM: 15.0,
    capacityTeu: '0.8M TEU/yr',
    yardHa: 27.0,
    pos: [-16, 4, -56] as [number, number, number],
    rotY: -0.43,
    dockId: 'DOCK-01',
    verified: 'OSM Pier + Official Spec',
  },
  {
    id: 'NSICT',
    name: 'NSICT (DP World Terminal)',
    quayM: 600,
    draftM: 15.0,
    capacityTeu: '1.2M TEU/yr',
    yardHa: 25.88,
    pos: [2, 4, -98] as [number, number, number],
    rotY: -0.43,
    dockId: 'DOCK-01',
    verified: 'OSM Pier + Official Spec',
  },
  {
    id: 'GTI',
    name: 'GTI (APM Terminals Mumbai)',
    quayM: 712,
    draftM: 15.0,
    capacityTeu: '1.8M TEU/yr',
    yardHa: 61.87,
    pos: [22, 4, -142] as [number, number, number],
    rotY: -0.43,
    dockId: 'DOCK-03',
    verified: 'OSM Pier + Official Spec',
  },
  {
    id: 'NSFT',
    name: 'NSFT / JNPCT (+445m SWB)',
    quayM: 680,
    draftM: 15.0,
    capacityTeu: '1.8M TEU/yr',
    yardHa: 54.74,
    pos: [-68, 4, 8] as [number, number, number],
    rotY: -0.69,
    dockId: 'DOCK-02',
    verified: 'OSM Pier + Official Spec',
  },
  {
    id: 'BPCL',
    name: 'BPCL Liquid Cargo & Passenger Jetty',
    quayM: 390,
    draftM: 13.5,
    capacityTeu: '5.5 MMTPA POL',
    yardHa: 12.4,
    pos: [-82, 4, 74] as [number, number, number],
    rotY: -0.72,
    dockId: 'DOCK-06',
    verified: 'OSM Jetty + Official Spec',
  },
  {
    id: 'BMCT',
    name: 'BMCT (PSA 4th Container Terminal)',
    quayM: 2000,
    draftM: 16.5,
    capacityTeu: '4.8M TEU/yr',
    yardHa: 200.0,
    pos: [-130, 4, 120] as [number, number, number],
    rotY: -0.72,
    dockId: 'DOCK-03',
    verified: 'OSM Pier + Official Spec (24 STS / 72 RTG)',
  },
];

export const OFFICIAL_PORT_LAND_METRICS = {
  totalHa: 3402.95,
  sezHa: 277.38,
  greenHillHa: 233.3,
  tankFarmHa: 60.48,
  tankFarmMt: 750000,
  mangrovesHa: 913.6,
  icdRailHa: 123.7,
};

let cachedPromise: Promise<GisDataset> | null = null;

function centroidAndArea(pts: [number, number][]): { cx: number; cz: number; areaSqM: number } {
  let cx = 0;
  let cz = 0;
  let area2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i];
    const [x2, z2] = pts[(i + 1) % pts.length];
    cx += x1;
    cz += z1;
    area2 += x1 * z2 - x2 * z1;
  }
  const n = Math.max(1, pts.length);
  // 1 unit^2 = 100 m^2
  return { cx: cx / n, cz: cz / n, areaSqM: Math.abs(area2 * 0.5) * 100 };
}

/** Build a Three.js ExtrudeGeometry on the XZ plane from world [x, z] ring */
export function buildPolygonExtrudeGeometry(
  ring: [number, number][],
  depth = 1.0,
  bevel = false
): THREE.ExtrudeGeometry | null {
  if (ring.length < 3) return null;
  const shape = new THREE.Shape();
  // Because geo.rotateX(-PI/2) maps shape (X, Y) -> world (X, 0, -Y)
  shape.moveTo(ring[0][0], -ring[0][1]);
  for (let i = 1; i < ring.length; i++) {
    shape.lineTo(ring[i][0], -ring[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel,
    bevelThickness: bevel ? 0.08 : 0,
    bevelSize: bevel ? 0.08 : 0,
    bevelSegments: 1,
    curveSegments: 1,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/** Build a continuous flat/raised ribbon mesh along a polyline [x, z] */
export function buildPolylineRibbonGeometry(
  pts: [number, number][],
  width: number,
  yBottom: number,
  yTop: number
): THREE.BufferGeometry | null {
  if (pts.length < 2) return null;
  const halfW = width * 0.5;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  let accLen = 0;
  for (let i = 0; i < pts.length; i++) {
    const [cx, cz] = pts[i];
    if (i > 0) {
      accLen += Math.hypot(cx - pts[i - 1][0], cz - pts[i - 1][1]);
    }
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dz = next[1] - prev[1];
    const dLen = Math.hypot(dx, dz) || 1;
    dx /= dLen;
    dz /= dLen;
    // Perpendicular vector in XZ
    const px = -dz * halfW;
    const pz = dx * halfW;

    positions.push(cx - px, yTop, cz - pz, cx + px, yTop, cz + pz);
    uvs.push(0, accLen / Math.max(0.5, width), 1, accLen / Math.max(0.5, width));

    if (i < pts.length - 1) {
      const b = i * 2;
      indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }

  // Optional side skirts if thick
  if (yTop - yBottom > 0.05) {
    const baseOffset = pts.length * 2;
    for (let i = 0; i < pts.length; i++) {
      const [cx, cz] = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      let dx = next[0] - prev[0];
      let dz = next[1] - prev[1];
      const dLen = Math.hypot(dx, dz) || 1;
      dx /= dLen;
      dz /= dLen;
      const px = -dz * halfW;
      const pz = dx * halfW;
      positions.push(cx - px, yBottom, cz - pz, cx + px, yBottom, cz + pz);
      uvs.push(0, i * 0.5, 1, i * 0.5);
      if (i < pts.length - 1) {
        const t = i * 2;
        const bo = baseOffset + i * 2;
        indices.push(t, t + 2, bo, t + 2, bo + 2, bo);
        indices.push(t + 1, bo + 1, t + 3, t + 3, bo + 1, bo + 3);
      }
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function stitchMainlandCoast(coastLines: { id: string; pts: [number, number][] }[]): [number, number][] {
  // Stitch OSM coastline ways that run North-to-South across Nhava Sheva (558719443 -> 751008965 -> 589773950)
  const orderedIds = ['way/558719443', 'way/751008965', 'way/589773950'];
  const stitched: [number, number][] = [];

  for (const id of orderedIds) {
    const seg = coastLines.find((c) => c.id === id);
    if (!seg) continue;
    for (const pt of seg.pts) {
      if (pt[0] < -420 || pt[0] > 900 || pt[1] < -520 || pt[1] > 620) continue;
      const prev = stitched[stitched.length - 1];
      if (!prev || Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) > 0.25) {
        stitched.push(pt);
      }
    }
  }

  if (stitched.length >= 4) {
    // Close coastline cleanly eastward across mainland hinterland to +1100
    stitched.push([1100, 620], [1100, -520]);
    return stitched;
  }

  // Fallback only if GeoJSON failed to supply ways
  return [
    [1100, -520],
    [34, -120],
    [-26, 163],
    [122, 620],
    [1100, 620],
  ];
}

export function loadJnpaGisDataset(): Promise<GisDataset> {
  if (cachedPromise) return cachedPromise;

  cachedPromise = (async () => {
    try {
      const res = await fetch('/data/jnpa_osm.geojson');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const fc = await res.json();
      const features = Array.isArray(fc?.features) ? fc.features : [];

      const coastLines: { id: string; name: string; pts: [number, number][] }[] = [];
      let elephantaPolygon: [number, number][] = [];
      const pierPolys: GisPolyFeature[] = [];
      const pierLines: GisLineFeature[] = [];
      const roads: GisLineFeature[] = [];
      const railways: GisLineFeature[] = [];
      const buildings: GisPolyFeature[] = [];
      const tanks: GisTankFeature[] = [];
      const waterPolys: GisPolyFeature[] = [];
      const mangrovePolys: GisPolyFeature[] = [];
      const woodPolys: GisPolyFeature[] = [];
      const landusePolys: GisPolyFeature[] = [];

      let waterCount = 0;
      let landuseCount = 0;
      let naturalCount = 0;

      for (const f of features) {
        const p = f.properties || {};
        const g = f.geometry;
        if (!g || !g.coordinates) continue;

        const rawRing = g.type === 'Polygon' ? g.coordinates[0] : g.coordinates;
        if (!Array.isArray(rawRing) || rawRing.length < 2) continue;

        const pts: [number, number][] = rawRing.map(([lon, lat]: [number, number]) => projectLonLat(lon, lat));

        // Skip features far outside 8 km region (keep world tight & high precision)
        const sample = pts[0];
        if (Math.abs(sample[0]) > 750 || Math.abs(sample[1]) > 750) {
          if (p.natural !== 'coastline') continue;
        }

        if (p.natural === 'coastline') {
          naturalCount++;
          if (p.name === 'Elephanta Island' || (g.type === 'Polygon' && sample[0] < -50)) {
            elephantaPolygon = pts;
          } else {
            coastLines.push({ id: f.id || '', name: p.name || '', pts });
          }
          continue;
        }

        if (p.natural) naturalCount++;
        if (p.natural === 'water' || p.waterway) waterCount++;
        if (p.landuse) landuseCount++;

        if (p.man_made === 'storage_tank' && g.type === 'Polygon') {
          const { cx, cz, areaSqM } = centroidAndArea(pts);
          const radius = Math.max(0.7, Math.sqrt(areaSqM / Math.PI) * WORLD_SCALE);
          tanks.push({ id: f.id || `tank-${tanks.length}`, cx, cz, radius });
          continue;
        }

        if (p.man_made === 'pier' || p.man_made === 'bridge' || p.man_made === 'breakwater') {
          if (g.type === 'Polygon') {
            const { cx, cz, areaSqM } = centroidAndArea(pts);
            pierPolys.push({ id: f.id || '', name: p.name || 'JNPA Pier', kind: p.man_made, ring: pts, cx, cz, areaSqM });
          } else {
            pierLines.push({ id: f.id || '', name: p.name || 'Jetty Approach', kind: p.man_made, widthUnits: 1.4, points: pts });
          }
          continue;
        }

        if (p.railway === 'rail') {
          railways.push({ id: f.id || '', name: p.name || 'JNPA ICD Rail', kind: 'rail', widthUnits: 1.1, points: pts });
          continue;
        }

        if (p.highway) {
          const hw = String(p.highway);
          if (hw === 'footway' || hw === 'path' || hw === 'steps' || hw === 'cycleway') continue;
          const widthUnits =
            hw === 'motorway' || hw === 'trunk'
              ? 1.8
              : hw === 'primary'
                ? 1.45
                : hw === 'secondary'
                  ? 1.15
                  : hw === 'tertiary'
                    ? 0.9
                    : 0.68;
          roads.push({ id: f.id || '', name: p.name || hw, kind: hw, widthUnits, points: pts });
          continue;
        }

        if (p.building && g.type === 'Polygon') {
          const { cx, cz, areaSqM } = centroidAndArea(pts);
          buildings.push({ id: f.id || '', name: p.name || '', kind: String(p.building), ring: pts, cx, cz, areaSqM });
          continue;
        }

        if (g.type === 'Polygon') {
          const { cx, cz, areaSqM } = centroidAndArea(pts);
          const poly: GisPolyFeature = { id: f.id || '', name: p.name || '', kind: p.natural || p.landuse || '', ring: pts, cx, cz, areaSqM };
          if (p.natural === 'water') waterPolys.push(poly);
          else if (p.natural === 'wetland') mangrovePolys.push(poly);
          else if (p.natural === 'wood' || p.landuse === 'forest' || p.landuse === 'grass') woodPolys.push(poly);
          else if (p.landuse) landusePolys.push(poly);
        }
      }

      const mainlandCoastPolygon = stitchMainlandCoast(coastLines);

      return {
        audit: {
          loaded: true,
          error: null,
          totalFeatures: features.length,
          piers: pierPolys.length + pierLines.length,
          roads: roads.length,
          railways: railways.length,
          buildings: buildings.length,
          tanks: tanks.length,
          coastlines: coastLines.length + (elephantaPolygon.length > 0 ? 1 : 0),
          water: waterCount,
          landuse: landuseCount,
          natural: naturalCount,
        },
        elephantaPolygon,
        mainlandCoastPolygon,
        pierPolys,
        pierLines,
        roads,
        railways,
        buildings,
        tanks,
        waterPolys,
        mangrovePolys,
        woodPolys,
        landusePolys,
      };
    } catch (err) {
      return {
        audit: {
          loaded: false,
          error: err instanceof Error ? err.message : 'Failed loading jnpa_osm.geojson',
          totalFeatures: 0,
          piers: 0,
          roads: 0,
          railways: 0,
          buildings: 0,
          tanks: 0,
          coastlines: 0,
          water: 0,
          landuse: 0,
          natural: 0,
        },
        elephantaPolygon: [],
        mainlandCoastPolygon: [],
        pierPolys: [],
        pierLines: [],
        roads: [],
        railways: [],
        buildings: [],
        tanks: [],
        waterPolys: [],
        mangrovePolys: [],
        woodPolys: [],
        landusePolys: [],
      };
    }
  })();

  return cachedPromise;
}
