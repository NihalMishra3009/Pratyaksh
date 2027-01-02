import React, { useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  Check,
  Compass,
  Cpu,
  Database,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Ship,
  X,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { SHIPFINDER_CONFIG } from '../../config/shipfinder';
import {
  CATEGORY_COLORS,
  getRouteTargetForCategory,
  usePortStore,
  type OfficerRole,
} from '../../store/usePortStore';
import { WEATHER_PRESETS } from '../../simulation/weatherConfig';

const PANEL_CLS =
  'hud-glass-text rounded-xl border border-[rgba(186,222,250,0.18)] bg-[rgba(6,15,26,0.42)] p-2.5 text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_10px_28px_rgba(2,6,23,0.45)] backdrop-blur-[6px]';

interface ShipFinderDockPanelProps {
  userRole: OfficerRole;
  isGuest: boolean;
}

export const ShipFinderDockPanel = React.memo(function ShipFinderDockPanel({
  userRole,
  isGuest,
}: ShipFinderDockPanelProps) {
  const {
    vessels,
    docks,
    cranes,
    fleetSummary,
    warehouses,
    blocks,
    railPriority,
    weatherMode,
    weatherAffectsOps,
    flyToPose,
    setSelectedEntity,
    selectedEntity,
    assignVesselToDock,
    departVessel,
    approveAiAllocation,
    approvedAllocations,
    spawnArrivingShip,
    validationAlert,
    clearValidationAlert,
    shipfinder,
    syncShipFinder,
    syncPortMetadata,
    searchQuery,
    searchResults,
    searchStatus,
    nearbyVessels,
    nearbyMeta,
    nearbyRadiusNm,
    nearbyAnchorMmsi,
    nearbyStatus,
    filterVesselsLocal,
    searchVesselsLive,
    setNearbyRadiusNm,
    setNearbyAnchorMmsi,
    syncVesselsNearby,
  } = usePortStore(
    useShallow((s) => ({
      vessels: s.vessels,
      docks: s.docks,
      cranes: s.cranes,
      fleetSummary: s.fleetSummary,
      warehouses: s.warehouses,
      blocks: s.blocks,
      railPriority: s.whatIf.railPriority,
      weatherMode: s.weatherMode,
      weatherAffectsOps: s.weatherAffectsOps,
      flyToPose: s.flyToPose,
      setSelectedEntity: s.setSelectedEntity,
      selectedEntity: s.selectedEntity,
      assignVesselToDock: s.assignVesselToDock,
      departVessel: s.departVessel,
      approveAiAllocation: s.approveAiAllocation,
      approvedAllocations: s.approvedAllocations,
      spawnArrivingShip: s.spawnArrivingShip,
      validationAlert: s.validationAlert,
      clearValidationAlert: s.clearValidationAlert,
      shipfinder: s.shipfinder,
      syncShipFinder: s.syncShipFinder,
      syncPortMetadata: s.syncPortMetadata,
      searchQuery: s.searchQuery,
      searchResults: s.searchResults,
      searchStatus: s.searchStatus,
      nearbyVessels: s.nearbyVessels,
      nearbyMeta: s.nearbyMeta,
      nearbyRadiusNm: s.nearbyRadiusNm,
      nearbyAnchorMmsi: s.nearbyAnchorMmsi,
      nearbyStatus: s.nearbyStatus,
      filterVesselsLocal: s.filterVesselsLocal,
      searchVesselsLive: s.searchVesselsLive,
      setNearbyRadiusNm: s.setNearbyRadiusNm,
      setNearbyAnchorMmsi: s.setNearbyAnchorMmsi,
      syncVesselsNearby: s.syncVesselsNearby,
    }))
  );

  const [dockSelection, setDockSelection] = useState<Record<string, string>>({});
  const [activeTab, setActiveTab] = useState<'active' | 'nearby'>('active');

  if (userRole !== 'MANAGER' && userRole !== 'DOCK_OFFICER') {
    return null;
  }

  const isDockOfficer = userRole === 'DOCK_OFFICER';
  const isSearchActive = searchQuery.trim().length > 0;
  const stormHold = weatherAffectsOps && WEATHER_PRESETS[weatherMode].craneHold;

  // DOCK_OFFICER stays strictly scoped to dock berths & channel approaches
  const scopedVessels = isDockOfficer
    ? vessels.filter((v) => v.dockId !== null || v.status === 'BERTHED' || v.status === 'ARRIVING')
    : vessels;

  const scopedSearchResults = isDockOfficer
    ? searchResults.filter((item) => {
        const activeMatch = vessels.find((v) => v.mmsi === item.mmsi);
        if (activeMatch) {
          return activeMatch.dockId !== null || activeMatch.status === 'BERTHED' || activeMatch.status === 'ARRIVING';
        }
        const nearbyMatch = nearbyVessels.find((n) => n.mmsi === item.mmsi);
        if (nearbyMatch) {
          const dest = (nearbyMatch.destination ?? '').toUpperCase();
          return !dest || dest.includes('INNSA') || dest.includes('JNPT') || dest.includes('MUMBAI');
        }
        const nav = (item.navStatus ?? '').toUpperCase();
        return !nav || nav.includes('MOOR') || nav.includes('ANCHOR') || nav.includes('UNDER WAY');
      })
    : searchResults;

  const anchorCandidates = scopedVessels.filter((v) => v.mmsi && /^\d{9}$/.test(v.mmsi));
  const effectiveAnchorMmsi =
    anchorCandidates.find((v) => v.mmsi === nearbyAnchorMmsi)?.mmsi ??
    anchorCandidates[0]?.mmsi ??
    '419001421';
  const visibleNearbyVessels = nearbyVessels.filter((n) => n.distanceNm <= nearbyRadiusNm);

  const arrivingVessels = scopedVessels.filter((v) => v.status === 'ARRIVING');
  const nextArriving = arrivingVessels[0];
  const freeCompatibleForNext = nextArriving
    ? docks.find(
        (d) =>
          !d.assignedVesselId &&
          (nextArriving.sizeClass === 'SMALL' || d.sizeClass === 'BIG')
      )
    : null;
  const nextRoute = nextArriving
    ? getRouteTargetForCategory(nextArriving.cargoCategory, warehouses, blocks, railPriority)
    : null;

  const handleSpawnShip = () => {
    if (isGuest) return;
    const isBig = vessels.length % 2 === 0;
    spawnArrivingShip(isBig ? 'BIG' : 'SMALL', isBig ? 'General Dry' : 'General Customs LCL');
  };

  return (
    <>
      {validationAlert && (
        <div className="rounded-xl border border-rose-400/50 bg-rose-950/90 p-2 text-[10px] text-rose-100 shadow-xl">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
              <span className="font-semibold leading-snug">{validationAlert.message}</span>
            </div>
            <button
              type="button"
              onClick={clearValidationAlert}
              className="cursor-pointer rounded p-0.5 text-rose-300 hover:bg-white/10"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          {validationAlert.suggestedDockId && (
            <div className="mt-1 font-mono-tech text-[9px] text-amber-300">
              Nearest free BIG berth highlighted: {validationAlert.suggestedDockId}
            </div>
          )}
        </div>
      )}

      {/* ShipFinder AIS & Vessel Assignment */}
      <section className={PANEL_CLS}>
        <div className="mb-1.5 flex items-center justify-between gap-1">
          <h2 className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-cyan-200 uppercase">
            <Ship className="h-3.5 w-3.5 text-cyan-300" />
            {isDockOfficer ? 'VESSEL FINDER · DOCKS' : 'VESSEL FINDER & DOCKS'}
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isGuest}
              onClick={handleSpawnShip}
              title={isGuest ? 'Read-only guest preview' : 'Spawn arriving vessel in Elephanta Channel'}
              className="inline-flex cursor-pointer items-center gap-0.5 rounded border border-emerald-400/45 bg-emerald-500/20 px-1.5 py-0.5 text-[8.5px] font-bold text-emerald-200 transition hover:bg-emerald-500/35 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-2.5 w-2.5" />
              Spawn Ship
            </button>
            <span className="font-mono-tech text-[8.5px] font-semibold text-slate-200">
              {scopedVessels.length}
            </span>
          </div>
        </div>

        {/* ShipFinder Sync Status + Controls */}
        <div className="mb-1.5 rounded-lg border border-[rgba(186,222,250,0.16)] bg-[rgba(8,20,34,0.28)] p-1.5">
          <div className="flex items-center justify-between gap-1.5">
            <span
              className={`inline-flex min-w-0 items-center gap-1 truncate rounded px-1.5 py-0.5 font-mono-tech text-[7.5px] font-bold uppercase ${
                shipfinder.mode === 'live'
                  ? 'border border-emerald-400/40 bg-emerald-500/25 text-emerald-100'
                  : 'border border-cyan-300/40 bg-cyan-500/20 text-cyan-100'
              }`}
            >
              {shipfinder.mode === 'live' ? (
                <Radio className="h-2.5 w-2.5 shrink-0 text-emerald-300" />
              ) : (
                <Database className="h-2.5 w-2.5 shrink-0 text-cyan-200" />
              )}
              <span className="truncate">
                {shipfinder.mode === 'live' ? 'Live AIS Sync' : 'Cached AIS'}
              </span>
            </span>
            <span className="shrink-0 font-mono-tech text-[8px] font-medium text-slate-200">
              {shipfinder.portInfo.unlocode} · {shipfinder.portInfo.countryCode} · {shipfinder.callsUsedSession}c
            </span>
          </div>

          <div className="mt-1 flex items-center justify-between gap-1.5">
            <div className="min-w-0 text-[8.5px] leading-tight text-slate-100">
              <div
                className={`truncate font-medium ${shipfinder.lastError ? 'text-rose-300' : ''}`}
                title={shipfinder.lastError || shipfinder.statusMessage}
              >
                {shipfinder.lastError ? `Error: ${shipfinder.lastError}` : shipfinder.statusMessage}
              </div>
              <div className="font-mono-tech text-[8px] text-slate-300">
                Synced:{' '}
                {shipfinder.lastSyncedAt
                  ? shipfinder.lastSyncedAt.replace('T', ' ').slice(0, 19)
                  : 'Seed'}
                {' · '}
                Left: {Math.max(0, SHIPFINDER_CONFIG.starterCallBudgetHint - shipfinder.callsUsedTotal)}/
                {SHIPFINDER_CONFIG.starterCallBudgetHint}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                disabled={shipfinder.syncing || isGuest}
                onClick={() => void syncPortMetadata()}
                title="Refresh INNSA PortInfo via live ShipFinder call"
                className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-md border border-[rgba(148,197,235,0.25)] bg-slate-900/75 px-1.5 py-1 text-[8px] font-semibold text-slate-100 transition hover:border-cyan-400/50 hover:text-cyan-200 disabled:cursor-not-allowed disabled:opacity-55"
              >
                {shipfinder.syncing ? '...' : 'Port Info'}
              </button>
              <button
                type="button"
                disabled={shipfinder.syncing || isGuest}
                onClick={() => void syncShipFinder()}
                title="Force 1 live AIS/VesselPositionMulti call"
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-cyan-300/50 bg-cyan-600/80 px-1.5 py-1 text-[8.5px] font-bold text-white transition hover:bg-cyan-500/90 disabled:cursor-not-allowed disabled:opacity-55"
              >
                <RefreshCw className={`h-2.5 w-2.5 ${shipfinder.syncing ? 'animate-spin' : ''}`} />
                {shipfinder.syncing ? 'Syncing...' : 'Sync (1 Call)'}
              </button>
            </div>
          </div>
        </div>

        {/* MMSI / IMO / Name Search */}
        <div className="mb-1.5 space-y-1">
          <div className="flex items-center gap-1">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-1.5 h-3 w-3 -translate-y-1/2 text-slate-300" />
              <input
                id="role-vessel-search-input"
                name="vessel-search"
                type="text"
                value={searchQuery}
                onChange={(e) => filterVesselsLocal(e.target.value)}
                placeholder="Search name, MMSI, IMO..."
                aria-label="Search vessels by MMSI, IMO, or name"
                className="w-full rounded-md border border-[rgba(186,222,250,0.16)] bg-[rgba(8,20,34,0.32)] py-1 pr-5 pl-5.5 text-[9px] text-white placeholder:text-slate-300/75 focus:border-cyan-400/65 focus:bg-[rgba(8,22,38,0.48)] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => filterVesselsLocal('')}
                  aria-label="Clear vessel search"
                  className="absolute top-1/2 right-1 -translate-y-1/2 cursor-pointer rounded p-0.5 text-slate-300 hover:text-white"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              disabled={!searchQuery.trim() || searchStatus.syncing || isGuest}
              onClick={() => void searchVesselsLive(searchQuery)}
              title="Query live AIS/VesselSearch"
              className="shrink-0 cursor-pointer rounded-md border border-cyan-300/50 bg-cyan-600/80 px-1.5 py-1 text-[8px] font-bold text-white transition hover:bg-cyan-500/90 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {searchStatus.syncing ? 'Calling...' : 'Search Live'}
            </button>
          </div>

          {isSearchActive && (
            <div className="flex items-center justify-between rounded border border-cyan-400/30 bg-[rgba(8,38,56,0.42)] px-1.5 py-0.5 text-[8px] text-cyan-100">
              <span className="truncate" title={searchStatus.message}>
                {searchStatus.message}
              </span>
              {searchStatus.fromCache && (
                <span className="ml-1 shrink-0 font-mono-tech text-[7.5px] text-emerald-300">
                  CACHED
                </span>
              )}
            </div>
          )}

          {!isSearchActive && (
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-[rgba(186,222,250,0.14)] bg-[rgba(8,20,34,0.26)] p-0.5">
              <button
                type="button"
                onClick={() => setActiveTab('active')}
                className={`cursor-pointer rounded-md py-0.5 text-[8.5px] font-bold transition ${
                  activeTab === 'active'
                    ? 'bg-cyan-500/35 text-white'
                    : 'text-slate-200 hover:bg-white/5 hover:text-white'
                }`}
              >
                Docked / Active ({scopedVessels.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('nearby')}
                className={`cursor-pointer rounded-md py-0.5 text-[8.5px] font-bold transition ${
                  activeTab === 'nearby'
                    ? 'bg-cyan-500/35 text-white'
                    : 'text-slate-200 hover:bg-white/5 hover:text-white'
                }`}
              >
                Nearby ({visibleNearbyVessels.length})
              </button>
            </div>
          )}
        </div>

        {/* Scrollable Vessel / Search / Nearby List */}
        <div className="max-h-[250px] space-y-1.5 overflow-y-auto hud-scroll pr-0.5">
          {isSearchActive ? (
            scopedSearchResults.length === 0 ? (
              <div className="rounded-lg border border-[rgba(148,197,235,0.16)] bg-[rgba(10,22,38,0.32)] p-2.5 text-center text-[9px] text-slate-300">
                No {isDockOfficer ? 'dock-scoped ' : ''}matches for &quot;{searchQuery.trim()}&quot;. Click{' '}
                <span className="font-semibold text-cyan-300">Search Live</span> to query ShipFinder.
              </div>
            ) : (
              scopedSearchResults.map((item) => {
                const activeMatch = scopedVessels.find((v) => v.mmsi === item.mmsi);
                const isSelected =
                  (selectedEntity?.kind === 'search' && selectedEntity.mmsi === item.mmsi) ||
                  (activeMatch && selectedEntity?.kind === 'vessel' && selectedEntity.id === activeMatch.id);
                return (
                  <button
                    key={item.mmsi}
                    type="button"
                    onClick={() => {
                      if (activeMatch) {
                        flyToPose(activeMatch.cameraPose);
                        setSelectedEntity({ kind: 'vessel', id: activeMatch.id });
                      } else {
                        setSelectedEntity({ kind: 'search', mmsi: item.mmsi });
                      }
                    }}
                    className={`w-full cursor-pointer rounded-lg border p-1.5 text-left transition ${
                      isSelected
                        ? 'border-cyan-400/70 bg-cyan-500/25'
                        : 'border-[rgba(186,222,250,0.14)] bg-[rgba(8,20,34,0.26)] hover:border-[rgba(186,222,250,0.32)] hover:bg-[rgba(14,32,54,0.42)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-[10px] font-bold text-white">{item.name}</span>
                      <span className="shrink-0 rounded border border-white/20 bg-slate-900/70 px-1 py-0.5 font-mono-tech text-[7.5px] font-bold text-cyan-200">
                        {item.flagCode || 'UN'}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between font-mono-tech text-[8px] text-slate-300">
                      <span>MMSI {item.mmsi}</span>
                      <span>
                        {item.sogKnots.toFixed(1)} kn · {item.navStatus}
                      </span>
                    </div>
                  </button>
                );
              })
            )
          ) : activeTab === 'nearby' ? (
            <>
              <div className="space-y-1 rounded-lg border border-[rgba(148,197,235,0.16)] bg-[rgba(10,22,38,0.34)] p-1.5">
                <div className="flex items-center justify-between gap-1">
                  <div className="flex min-w-0 flex-1 items-center gap-1">
                    <span className="shrink-0 text-[8px] font-semibold text-slate-300 uppercase">
                      Anchor:
                    </span>
                    <select
                      aria-label="Anchor vessel MMSI for 10 NM nearby scan"
                      value={effectiveAnchorMmsi}
                      onChange={(e) => setNearbyAnchorMmsi(e.target.value)}
                      className="min-w-0 flex-1 rounded border border-[rgba(148,197,235,0.20)] bg-slate-950/75 px-1 py-0.5 font-mono-tech text-[8px] text-white outline-none"
                    >
                      {anchorCandidates.length > 0 ? (
                        anchorCandidates.map((v) => (
                          <option key={v.id} value={v.mmsi}>
                            {v.name} ({v.mmsi})
                          </option>
                        ))
                      ) : (
                        <option value="419001421">Default (419001421)</option>
                      )}
                    </select>
                  </div>
                  <span
                    className={`shrink-0 rounded px-1 py-0.5 font-mono-tech text-[7.5px] font-bold uppercase ${
                      nearbyMeta.source === 'live'
                        ? 'border border-emerald-400/40 bg-emerald-500/25 text-emerald-200'
                        : 'border border-cyan-400/35 bg-cyan-500/20 text-cyan-100'
                    }`}
                  >
                    {nearbyMeta.source === 'live' ? 'Live' : 'Cached'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1">
                    <Compass className="h-3 w-3 text-cyan-300" />
                    <select
                      aria-label="Distance filter in nautical miles"
                      value={nearbyRadiusNm}
                      onChange={(e) => setNearbyRadiusNm(Number(e.target.value))}
                      className="rounded border border-[rgba(148,197,235,0.20)] bg-slate-950/75 px-1 py-0.5 font-mono-tech text-[8.5px] text-white outline-none"
                    >
                      <option value={5}>≤ 5 NM</option>
                      <option value={15}>≤ 15 NM</option>
                      <option value={30}>≤ 30 NM</option>
                    </select>
                    <span className="font-mono-tech text-[7.5px] text-slate-300">10 NM API</span>
                  </div>
                  <button
                    type="button"
                    disabled={nearbyStatus.syncing || isGuest}
                    onClick={() => void syncVesselsNearby(nearbyRadiusNm, effectiveAnchorMmsi)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-cyan-300/50 bg-cyan-600/80 px-1.5 py-0.5 text-[8px] font-bold text-white transition hover:bg-cyan-500/90 disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    <RefreshCw className={`h-2.5 w-2.5 ${nearbyStatus.syncing ? 'animate-spin' : ''}`} />
                    {nearbyStatus.syncing ? 'Calling...' : 'Scan Nearby'}
                  </button>
                </div>
              </div>

              {visibleNearbyVessels.map((n) => {
                const isSelected = selectedEntity?.kind === 'nearby' && selectedEntity.mmsi === n.mmsi;
                return (
                  <button
                    key={n.mmsi}
                    type="button"
                    onClick={() => setSelectedEntity({ kind: 'nearby', mmsi: n.mmsi })}
                    className={`w-full cursor-pointer rounded-lg border p-1.5 text-left transition ${
                      isSelected
                        ? 'border-cyan-400/70 bg-cyan-500/25'
                        : 'border-[rgba(186,222,250,0.14)] bg-[rgba(8,20,34,0.26)] hover:border-[rgba(186,222,250,0.32)] hover:bg-[rgba(14,32,54,0.42)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-[10px] font-bold text-white">{n.name}</span>
                      <span className="shrink-0 rounded border border-sky-400/40 bg-sky-500/20 px-1 py-0.5 font-mono-tech text-[8px] font-bold text-sky-100">
                        {n.distanceNm.toFixed(1)} NM
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between font-mono-tech text-[8px] text-slate-300">
                      <span>
                        [{n.flagCode}] MMSI {n.mmsi}
                      </span>
                      <span>{n.sogKnots.toFixed(1)} kn</span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-[8.5px] text-slate-200">
                      <span className="truncate">{n.vesselType}</span>
                      <span className="shrink-0 text-cyan-300">{n.navStatus}</span>
                    </div>
                  </button>
                );
              })}
            </>
          ) : (
            scopedVessels.map((v) => {
              const isSelected = selectedEntity?.kind === 'vessel' && selectedEntity.id === v.id;
              const catColor = CATEGORY_COLORS[v.cargoCategory];
              const route = getRouteTargetForCategory(v.cargoCategory, warehouses, blocks, railPriority);
              const selectedDockId =
                dockSelection[v.id] || (v.sizeClass === 'BIG' ? 'DOCK-03' : 'DOCK-06');

              return (
                <div
                  key={v.id}
                  className={`rounded-lg border p-1.5 transition ${
                    isSelected
                      ? 'border-cyan-400/70 bg-cyan-500/25'
                      : 'border-[rgba(186,222,250,0.14)] bg-[rgba(8,20,34,0.26)] hover:border-[rgba(186,222,250,0.32)] hover:bg-[rgba(14,32,54,0.42)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      flyToPose(v.cameraPose);
                      setSelectedEntity({ kind: 'vessel', id: v.id });
                    }}
                    className="w-full cursor-pointer text-left"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-[10px] font-bold text-white">{v.name}</span>
                      <span
                        className={`shrink-0 rounded px-1 py-0.5 font-mono-tech text-[8px] font-bold ${
                          v.sizeClass === 'BIG'
                            ? 'border border-sky-400/45 bg-sky-500/25 text-sky-100'
                            : 'border border-teal-400/45 bg-teal-500/25 text-teal-100'
                        }`}
                      >
                        {v.sizeClass}
                      </span>
                    </div>

                    {v.mmsi && (
                      <div className="mt-0.5 flex items-center justify-between font-mono-tech text-[8px] text-slate-200">
                        <span>
                          {v.flagCode ? `[${v.flagCode}] ` : ''}
                          MMSI {v.mmsi}
                        </span>
                        <span>
                          {v.lengthM ? `${v.lengthM}m` : ''}
                          {v.eta ? ` · ${v.eta}` : ''}
                        </span>
                      </div>
                    )}

                    <div className="mt-1 flex items-center justify-between gap-1 text-[9px]">
                      <span
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold"
                        style={{
                          backgroundColor: `${catColor}28`,
                          color: catColor,
                          border: `1px solid ${catColor}66`,
                        }}
                      >
                        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: catColor }} />
                        {v.cargoCategory}
                      </span>
                      <span className="font-mono-tech font-medium text-slate-100">{v.teu} TEU</span>
                    </div>

                    <div className="mt-1 flex items-center justify-between text-[9px] text-slate-100">
                      <span className="flex items-center gap-1 truncate">
                        <Anchor className="h-2.5 w-2.5 shrink-0 text-cyan-200" />
                        {isDockOfficer ? `${v.berthLabel} · ${v.dockId ?? 'Channel'}` : `${v.berthLabel} → ${route.label}`}
                      </span>
                      <span className="font-mono-tech font-bold text-white">
                        {v.status === 'BERTHED' ? `${Math.round(v.unloadedPct)}%` : 'QUEUE'}
                      </span>
                    </div>

                    {v.dockId && (
                      <div className="mt-1 flex flex-wrap gap-1 text-[8px]">
                        {cranes
                          .filter((cr) => cr.dockId === v.dockId)
                          .map((cr) => {
                            const rawSt = fleetSummary.craneStates[cr.code] ?? cr.status;
                            const st = cr.status === 'MAINTENANCE' ? 'MAINT' : stormHold ? 'STORM HOLD' : rawSt;
                            return (
                              <span
                                key={cr.id}
                                className="rounded border border-cyan-400/35 bg-cyan-500/15 px-1 py-0.5 font-mono-tech font-bold text-cyan-100"
                              >
                                {cr.code} · {st}
                              </span>
                            );
                          })}
                      </div>
                    )}
                  </button>

                  {v.status === 'BERTHED' ? (
                    <div className="mt-1 flex items-center gap-1.5">
                      <div className="h-1 flex-1 overflow-hidden rounded-full bg-slate-800/75">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${v.unloadedPct}%`, backgroundColor: catColor }}
                        />
                      </div>
                      <button
                        type="button"
                        disabled={isGuest}
                        onClick={() => departVessel(v.id)}
                        className="shrink-0 cursor-pointer rounded border border-[rgba(148,197,235,0.25)] bg-slate-900/80 px-1.5 py-0.5 text-[8px] font-semibold text-slate-200 transition hover:border-cyan-400/60 hover:text-cyan-200 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Depart
                      </button>
                    </div>
                  ) : (
                    <div className="mt-1.5 flex items-center gap-1 border-t border-white/10 pt-1">
                      <select
                        id={`role-dock-select-${v.id}`}
                        name={`dock-select-${v.id}`}
                        aria-label={`Select dock for ${v.name}`}
                        value={selectedDockId}
                        onChange={(e) =>
                          setDockSelection((prev) => ({ ...prev, [v.id]: e.target.value }))
                        }
                        className="min-w-0 flex-1 rounded border border-[rgba(148,197,235,0.20)] bg-slate-950/75 px-1 py-0.5 font-mono-tech text-[9px] text-white outline-none"
                      >
                        {docks.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.id} ({d.sizeClass}){d.assignedVesselId ? ' · Occ' : ' · Free'}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={isGuest}
                        onClick={() => assignVesselToDock(v.id, selectedDockId)}
                        className="shrink-0 cursor-pointer rounded bg-cyan-400/90 px-1.5 py-0.5 text-[9px] font-bold text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Assign Dock
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* AI Resource Allocation */}
      <section className={PANEL_CLS}>
        <div className="mb-1 flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-amber-200 uppercase">
            <Cpu className="h-3.5 w-3.5" />
            AI RESOURCE ALLOCATION
          </h2>
          <span
            className={`rounded px-1.5 py-0.5 font-mono-tech text-[8px] font-bold ${
              nextArriving && freeCompatibleForNext
                ? 'bg-amber-500/25 text-amber-100'
                : 'bg-emerald-500/25 text-emerald-200'
            }`}
          >
            {nextArriving && freeCompatibleForNext ? 'AUTO-MATCH' : 'ALL DOCKS BALANCED'}
          </span>
        </div>

        {nextArriving && freeCompatibleForNext && nextRoute ? (
          <>
            <p className="rounded-lg border border-amber-300/25 bg-[rgba(120,68,12,0.24)] p-1.5 text-[9.5px] leading-snug text-slate-100">
              {isDockOfficer
                ? `Auto-assign ${nextArriving.name} (${nextArriving.sizeClass}) → ${freeCompatibleForNext.id} & mobilize berth STS cranes.`
                : `Auto-assign ${nextArriving.name} (${nextArriving.sizeClass}) → ${freeCompatibleForNext.id} & route ${nextArriving.cargoCategory} → ${nextRoute.label}.`}
            </p>
            <button
              type="button"
              disabled={isGuest}
              onClick={approveAiAllocation}
              className="mt-1.5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-white/92 px-3 py-1.5 text-[10.5px] font-bold text-slate-950 shadow transition hover:bg-cyan-50 disabled:cursor-not-allowed disabled:opacity-55"
            >
              <Check className="h-3.5 w-3.5 text-emerald-600" />
              Approve AI Allocation
            </button>
          </>
        ) : (
          <div className="space-y-1.5">
            <p className="rounded-lg border border-emerald-400/25 bg-[rgba(16,105,68,0.22)] p-1.5 text-[9.5px] leading-snug text-emerald-100">
              All compatible berths balanced & cranes synchronized ({fleetSummary.activeCranes}/{fleetSummary.totalCranes} STS active).
            </p>
            <button
              type="button"
              disabled={isGuest}
              onClick={approveAiAllocation}
              className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-emerald-400/45 bg-emerald-500/20 px-2.5 py-1 text-[10px] font-bold text-emerald-100 transition hover:bg-emerald-500/35 disabled:cursor-not-allowed disabled:opacity-55"
            >
              <Check className="h-3 w-3 text-emerald-300" />
              Approve AI Allocation
            </button>
          </div>
        )}

        {approvedAllocations > 0 && (
          <div className="mt-1 text-center font-mono-tech text-[8.5px] text-emerald-300">
            {approvedAllocations} AI berth allocation{approvedAllocations > 1 ? 's' : ''} applied
          </div>
        )}
      </section>
    </>
  );
});
