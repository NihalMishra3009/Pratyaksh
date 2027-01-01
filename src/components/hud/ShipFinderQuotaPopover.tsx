import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Anchor, ChevronDown, Loader2, Radio, RefreshCw, Ship } from 'lucide-react';

const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8000'
).replace(/\/$/, '');

interface ShipFinderUsage {
  vessel_position_used: number;
  vessel_position_limit: number;
  fleet_position_used: number;
  fleet_position_limit: number;
  history_track_used: number;
  history_track_limit: number;
  port_info_calls: number;
  expires_at: string;
  last_synced: string | null;
  last_endpoint: string | null;
  last_status: number | string | null;
  last_latency_ms: number | null;
  used: number;
  limit: number;
  remaining: number;
  fleet_position_wired?: boolean;
  history_track_wired?: boolean;
}

interface ShipFinderStatusResponse {
  key_configured: boolean;
  usage: ShipFinderUsage;
  last_synced: string | null;
  cache: {
    port_info?: unknown;
    vessel_position?: unknown;
  };
}

interface ActionResult {
  endpoint: string;
  httpStatus: number;
  apiStatus: number | string | null;
  latencyMs: number | null;
  syncedAt: string | null;
  preview: unknown;
}

function formatSynced(iso: string | null): string {
  if (!iso) return 'Never';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  } catch {
    return iso;
  }
}

export const ShipFinderQuotaPopover = React.memo(function ShipFinderQuotaPopover() {
  const [open, setOpen] = useState(false);
  const [statusData, setStatusData] = useState<ShipFinderStatusResponse | null>(null);
  const [mmsi, setMmsi] = useState('413149000');
  const [loadingAction, setLoadingAction] = useState<'port' | 'vessel' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<ActionResult | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      const resp = await fetch(`${API_BASE}/api/shipfinder/status`);
      if (!resp.ok) return;
      const json = (await resp.json()) as ShipFinderStatusResponse;
      setStatusData(json);
      if (json.usage && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('shipfinder:usage-updated', { detail: json.usage }));
      }
      setLastResult((prev) => {
        if (prev) return prev;
        const cached = json.cache?.vessel_position || json.cache?.port_info;
        if (!cached) return null;
        const rec = cached as {
          synced_at?: string;
          http_status?: number;
          latency_ms?: number;
          data?: { api_status?: number | string };
        };
        return {
          endpoint: json.usage.last_endpoint || 'Cached',
          httpStatus: rec.http_status ?? 200,
          apiStatus: rec.data?.api_status ?? json.usage.last_status ?? null,
          latencyMs: rec.latency_ms ?? json.usage.last_latency_ms ?? null,
          syncedAt: rec.synced_at ?? json.last_synced ?? null,
          preview: rec.data ?? cached,
        };
      });
    } catch {
      // Backend offline; keep pill subtle without blocking HUD
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
    const onUsageUpdated = (e: Event) => {
      const nextUsage = (e as CustomEvent<ShipFinderUsage>).detail;
      if (nextUsage && typeof nextUsage.vessel_position_used === 'number') {
        setStatusData((prev) => ({
          key_configured: prev?.key_configured ?? true,
          usage: nextUsage,
          last_synced: nextUsage.last_synced ?? prev?.last_synced ?? null,
          cache: prev?.cache ?? {},
        }));
      }
    };
    window.addEventListener('shipfinder:usage-updated', onUsageUpdated);
    return () => window.removeEventListener('shipfinder:usage-updated', onUsageUpdated);
  }, [fetchStatus]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const handleSyncPort = async () => {
    if (loadingAction) return;
    setLoadingAction('port');
    setErrorMsg(null);
    try {
      const resp = await fetch(`${API_BASE}/api/shipfinder/sync-port`, {
        method: 'POST',
      });
      const body = await resp.json();
      if (!resp.ok) {
        throw new Error(body?.detail || `HTTP ${resp.status}`);
      }
      setStatusData((prev) => ({
        key_configured: prev?.key_configured ?? true,
        usage: body.usage,
        last_synced: body.last_synced,
        cache: prev?.cache ?? {},
      }));
      setLastResult({
        endpoint: body.endpoint,
        httpStatus: body.http_status,
        apiStatus: body.api_status,
        latencyMs: body.latency_ms,
        syncedAt: body.last_synced,
        preview: body.data,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Port sync failed');
    } finally {
      setLoadingAction(null);
    }
  };

  const handleTestVessel = async () => {
    if (loadingAction) return;
    const cleaned = mmsi.replace(/\D+/g, '');
    if (!cleaned) {
      setErrorMsg('Enter a numeric MMSI (e.g. 413149000).');
      return;
    }
    setLoadingAction('vessel');
    setErrorMsg(null);
    try {
      const resp = await fetch(`${API_BASE}/api/shipfinder/test-vessel-position`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mmsi: cleaned }),
      });
      const body = await resp.json();
      if (!resp.ok) {
        throw new Error(body?.detail || `HTTP ${resp.status}`);
      }
      setStatusData((prev) => ({
        key_configured: prev?.key_configured ?? true,
        usage: body.usage,
        last_synced: body.last_synced,
        cache: prev?.cache ?? {},
      }));
      setLastResult({
        endpoint: body.endpoint,
        httpStatus: body.http_status,
        apiStatus: body.api_status,
        latencyMs: body.latency_ms,
        syncedAt: body.last_synced,
        preview: body.data,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Vessel position call failed');
      void fetchStatus();
    } finally {
      setLoadingAction(null);
    }
  };

  const usage = statusData?.usage;
  const vpUsed = usage?.vessel_position_used ?? 0;
  const vpLimit = usage?.vessel_position_limit ?? 50;
  const vpRemaining = usage?.remaining ?? Math.max(0, vpLimit - vpUsed);
  const vpPct = Math.min(100, Math.round((vpUsed / Math.max(1, vpLimit)) * 100));

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="ShipFinder AIS API & Local Quota Tracker"
        className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/15 bg-slate-900/80 px-2 py-1 text-[10.5px] font-semibold text-slate-200 transition hover:border-cyan-400/45 hover:bg-slate-800 xl:px-2.5"
      >
        <Radio
          className={`h-3 w-3 ${
            statusData?.key_configured ? 'text-emerald-400' : 'text-amber-400'
          }`}
        />
        <span className="font-mono-tech">
          {statusData ? `SF: ${vpUsed}/${vpLimit}` : 'AIS / SF'}
        </span>
        <ChevronDown className="h-3 w-3 text-slate-400" />
      </button>

      {open && (
        <div className="pointer-events-auto absolute right-0 z-50 mt-1.5 w-[350px] rounded-xl border border-white/20 bg-slate-950/95 p-3 text-slate-100 shadow-2xl backdrop-blur-xl">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <div className="flex items-center gap-1.5 text-[10.5px] font-bold tracking-wider text-cyan-300 uppercase">
              <Anchor className="h-3.5 w-3.5" />
              ShipFinder AIS Panel
            </div>
            <button
              type="button"
              onClick={() => void fetchStatus()}
              title="Refresh local status (0 external calls)"
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <RefreshCw className="h-3 w-3" />
            </button>
          </div>

          {/* Key & Expiry */}
          <div className="mt-2 flex items-center justify-between rounded-lg border border-white/10 bg-slate-900/80 px-2.5 py-1.5 text-[10px]">
            <div>
              <span className="text-slate-400">Key configured: </span>
              <span
                className={`font-bold ${
                  statusData?.key_configured ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                {statusData?.key_configured ? 'Yes' : 'No'}
              </span>
            </div>
            <div className="font-mono-tech text-slate-300">
              Exp: {usage?.expires_at ?? '2027-01-14'}
            </div>
          </div>

          {/* Local Quota Bars */}
          <div className="mt-2.5 space-y-2 rounded-lg border border-white/10 bg-slate-900/60 p-2.5 text-[10px]">
            {/* Vessel Position */}
            <div>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200">
                  Vessel Position: {vpUsed} / {vpLimit}
                </span>
                <span className="font-mono-tech text-cyan-300">
                  {vpRemaining} left
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  style={{ width: `${vpPct}%` }}
                  className="h-full bg-cyan-400 transition-all"
                />
              </div>
            </div>

            {/* Fleet Position */}
            <div className="flex items-center justify-between text-slate-400">
              <span>Fleet Position: 0 / 50</span>
              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] text-slate-400">
                not wired yet
              </span>
            </div>

            {/* History Track */}
            <div className="flex items-center justify-between text-slate-400">
              <span>Vessel History Track: 0 / 10</span>
              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] text-slate-400">
                not wired yet
              </span>
            </div>

            {/* Port Info */}
            <div className="flex items-center justify-between border-t border-white/10 pt-1.5 text-slate-300">
              <span>Port Information: Unmetered</span>
              <span className="font-mono-tech text-emerald-300">
                calls: {usage?.port_info_calls ?? 0}
              </span>
            </div>
          </div>

          <p className="mt-1.5 text-[9.5px] text-slate-400">
            Official quota: open.shipfinder.com → Console → Service Usage
          </p>

          {/* Manual Trigger Buttons */}
          <div className="mt-2.5 space-y-2 border-t border-white/10 pt-2.5">
            <button
              type="button"
              disabled={loadingAction !== null}
              onClick={handleSyncPort}
              className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1.5 text-[10.5px] font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loadingAction === 'port' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Anchor className="h-3.5 w-3.5" />
              )}
              Test Port Info (Unmetered)
            </button>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={mmsi}
                onChange={(e) => setMmsi(e.target.value)}
                placeholder="MMSI (e.g. 413149000)"
                aria-label="Vessel MMSI"
                className="w-28 rounded-lg border border-white/15 bg-slate-900 px-2 py-1.5 font-mono-tech text-[10.5px] text-white outline-none focus:border-cyan-400/60"
              />
              <button
                type="button"
                disabled={loadingAction !== null}
                onClick={handleTestVessel}
                className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-cyan-400/45 bg-cyan-500/20 px-2.5 py-1.5 text-[10.5px] font-semibold text-cyan-200 transition hover:bg-cyan-500/30 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loadingAction === 'vessel' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Ship className="h-3.5 w-3.5" />
                )}
                Call Vessel Position (1 call)
              </button>
            </div>
          </div>

          {/* Error Box */}
          {errorMsg && (
            <div className="mt-2 rounded-lg border border-rose-400/40 bg-rose-500/15 px-2.5 py-1.5 text-[10px] text-rose-200">
              {errorMsg}
            </div>
          )}

          {/* Result Box */}
          {lastResult && (
            <div className="mt-2 rounded-lg border border-white/10 bg-slate-900/90 p-2 text-[10px]">
              <div className="flex flex-wrap items-center justify-between gap-1 border-b border-white/10 pb-1 font-mono-tech text-[9.5px] text-slate-300">
                <span>
                  status:{' '}
                  <strong
                    className={
                      lastResult.apiStatus === 0 ? 'text-emerald-300' : 'text-amber-300'
                    }
                  >
                    {String(lastResult.apiStatus ?? lastResult.httpStatus)}
                  </strong>
                </span>
                <span>
                  {lastResult.latencyMs !== null ? `${lastResult.latencyMs} ms` : '—'}
                </span>
                <span>{formatSynced(lastResult.syncedAt)}</span>
              </div>
              <pre className="mt-1.5 max-h-32 overflow-auto font-mono-tech text-[9.5px] leading-relaxed text-slate-200">
                {JSON.stringify(lastResult.preview, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
});
