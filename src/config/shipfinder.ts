/**
 * ShipFinder (Elane Global) API Configuration
 *
 * Strictly cache-first: USE_LIVE_SHIPFINDER_API defaults to `false` so app
 * startup, React StrictMode double-mounts, useFrame loops, and page refreshes
 * NEVER spend Starter API calls automatically.
 */

export const USE_LIVE_SHIPFINDER_API = false;

const rawEnv = import.meta.env as Record<string, string | undefined>;

const DEFAULT_BASE_URL = 'https://api.elaneglobal.com/v1';
const DEFAULT_PORT_CODE = 'INNSA'; // Jawaharlal Nehru Port Trust (Nhava Sheva)
const DEFAULT_TRACKED_MMSIS = [
  '419001421',
  '636021845',
  '477912300',
  '419000812',
  '419001205',
  '538009412',
];

function cleanBaseUrl(url?: string): string {
  const trimmed = (url ?? '').trim();
  if (!trimmed) return DEFAULT_BASE_URL;
  return trimmed.replace(/\/+$/, '');
}

function parseMmsis(raw?: string): string[] {
  const list = (raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^\d{7,10}$/.test(s));
  return list.length > 0 ? list : DEFAULT_TRACKED_MMSIS;
}

export const SHIPFINDER_CONFIG = {
  apiKey: (rawEnv.VITE_SHIPFINDER_API_KEY ?? '').trim(),
  get hasApiKey(): boolean {
    return this.apiKey.length > 0;
  },
  baseUrl: cleanBaseUrl(rawEnv.VITE_SHIPFINDER_BASE_URL),
  portCode: (rawEnv.VITE_SHIPFINDER_PORT_CODE ?? DEFAULT_PORT_CODE).trim().toUpperCase() || DEFAULT_PORT_CODE,
  trackedMmsis: parseMmsis(rawEnv.VITE_SHIPFINDER_MMSIS),
  cacheStorageKey: 'portsync.shipfinder.snapshot.v1',
  metaStorageKey: 'portsync.shipfinder.meta.v1',
  /** Guardrail budget displayed in HUD so demo operators track single-call syncs */
  starterCallBudgetHint: 50,
} as const;
