#!/usr/bin/env node
/**
 * One-time manual CLI helper to fetch 1 controlled ShipFinder API call
 * and persist the normalized snapshot into src/data/shipfinderSeed.json.
 *
 * Usage: npm run sync:shipfinder
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const envPath = path.join(root, '.env.local');
const seedPath = path.join(root, 'src/data/shipfinderSeed.json');

function loadEnvLocal(filePath) {
  const env = {};
  if (!fs.existsSync(filePath)) return env;
  const lines = fs.readFileSync(filePath, 'utf-8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    env[k] = v;
  }
  return env;
}

async function main() {
  const envLocal = loadEnvLocal(envPath);
  const apiKey = (process.env.VITE_SHIPFINDER_API_KEY || envLocal.VITE_SHIPFINDER_API_KEY || '').trim();
  const baseUrl = (process.env.VITE_SHIPFINDER_BASE_URL || envLocal.VITE_SHIPFINDER_BASE_URL || 'https://api.elaneglobal.com/v1').replace(/\/+$/, '');
  const portCode = (process.env.VITE_SHIPFINDER_PORT_CODE || envLocal.VITE_SHIPFINDER_PORT_CODE || 'INNSA').trim();
  const mmsis = (process.env.VITE_SHIPFINDER_MMSIS || envLocal.VITE_SHIPFINDER_MMSIS || '419001421,636021845,477912300,419000812,419001205,538009412').trim();

  const existingSeed = JSON.parse(fs.readFileSync(seedPath, 'utf-8'));

  if (!apiKey) {
    console.log('[ShipFinder CLI] No VITE_SHIPFINDER_API_KEY found in .env.local. Keeping cached src/data/shipfinderSeed.json (0 calls used).');
    process.exit(0);
  }

  const url = `${baseUrl}/AIS/VesselPositionMulti?key=${encodeURIComponent(apiKey)}&mmsis=${encodeURIComponent(mmsis)}`;
  console.log(`[ShipFinder CLI] Making 1 controlled call to AIS/VesselPositionMulti for ${portCode}...`);

  try {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }
    const payload = await res.json();
    const list = Array.isArray(payload) ? payload : payload.data || payload.vessels || [];
    if (!Array.isArray(list) || list.length === 0) {
      throw new Error(payload.msg || payload.message || 'Empty response list');
    }

    const byMmsi = new Map((existingSeed.vessels || []).map((v) => [String(v.mmsi), v]));
    const updatedVessels = list.map((item, idx) => {
      const mmsi = String(item.mmsi ?? '');
      const base = byMmsi.get(mmsi) || existingSeed.vessels[idx] || {};
      const length = Number(item.length || base.length || 220);
      const breadth = Number(item.breadth || item.width || base.breadth || 36);
      return {
        ...base,
        mmsi: mmsi || base.mmsi,
        imo: item.imo ? String(item.imo) : base.imo,
        vesselName: String(item.vesselName || item.ship_name || item.name || base.vesselName || `VESSEL ${idx + 1}`).toUpperCase(),
        vesselType: String(item.vesselType || item.ship_type || base.vesselType || 'Container Ship'),
        length: Math.max(85, Math.min(400, length)),
        breadth: Math.max(14, Math.min(62, breadth)),
        lat: Number(item.lat ?? base.lat ?? 18.9485),
        lon: Number(item.lon ?? item.lng ?? base.lon ?? 72.941),
        speed: Math.max(0, Math.min(26, Number(item.speed ?? item.sog ?? base.speed ?? 0))),
        course: Number(item.course ?? item.cog ?? item.heading ?? base.course ?? 0),
        destination: String(item.destination || base.destination || `INNSA · ${portCode}`),
        eta: String(item.eta || base.eta || 'Arriving'),
        navStatus: String(item.navStatus || item.nav_status || base.navStatus || 'Under way using engine'),
        berthTimestamp: item.updateTime || base.berthTimestamp || new Date().toISOString(),
      };
    });

    const nextSeed = {
      ...existingSeed,
      source: 'cache',
      endpoint: 'AIS/VesselPositionMulti',
      portCode,
      fetchedAt: new Date().toISOString(),
      callsUsed: (existingSeed.callsUsed || 0) + 1,
      note: 'Updated via manual 1-call ShipFinder CLI sync.',
      vessels: updatedVessels,
    };

    fs.writeFileSync(seedPath, JSON.stringify(nextSeed, null, 2) + '\n', 'utf-8');
    console.log(`[ShipFinder CLI] Updated src/data/shipfinderSeed.json with ${updatedVessels.length} vessels (1 API call used).`);
  } catch (err) {
    console.warn(`[ShipFinder CLI] Fallback: kept existing src/data/shipfinderSeed.json (${err.message}).`);
  }
}

main();
