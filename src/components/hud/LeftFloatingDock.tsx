import React, { useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  Check,
  Compass,
  Cpu,
  Database,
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
  type CameraPresetId,
} from '../../store/usePortStore';
import { WEATHER_PRESETS } from '../../simulation/weatherConfig';

export const LeftFloatingDock = React.memo(function LeftFloatingDock() {
  const {
    fullView,
    mobilePanel,
    setMobilePanel,
    nightMode,
    vessels,
    docks,
    cranes,
    fleetSummary,
    warehouses,
    blocks,
    railPriority,
    railLoadedWagons,
    weatherMode,
    weatherAffectsOps,
    setCameraPreset,
    flyToPose,
    setSelectedEntity,
    selectedEntity,
    assignVesselToDock,
    departVessel,
    approveAiAllocation,
    approvedAllocations,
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
      fullView: s.fullView,
      mobilePanel: s.mobilePanel,
      setMobilePanel: s.setMobilePanel,
      nightMode: s.nightMode,
      vessels: s.vessels,
      docks: s.docks,
      cranes: s.cranes,
      fleetSummary: s.fleetSummary,
      warehouses: s.warehouses,
      blocks: s.blocks,
      railPriority: s.whatIf.railPriority,
      railLoadedWagons: s.railLoadedWagons,
      weatherMode: s.weatherMode,
      weatherAffectsOps: s.weatherAffectsOps,
      setCameraPreset: s.setCameraPreset,
      flyToPose: s.flyToPose,
      setSelectedEntity: s.setSelectedEntity,
      selectedEntity: s.selectedEntity,
      assignVesselToDock: s.assignVesselToDock,
      departVessel: s.departVessel,
      approveAiAllocation: s.approveAiAllocation,
      approvedAllocations: s.approvedAllocations,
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

  const anchorCandidates = vessels.filter((v) => v.mmsi && /^\d{9}$/.test(v.mmsi));
  const effectiveAnchorMmsi =
    anchorCandidates.find((v) => v.mmsi === nearbyAnchorMmsi)?.mmsi ??
    anchorCandidates[0]?.mmsi ??
    '419001421';
  const visibleNearbyVessels = nearbyVessels.filter((n) => n.distanceNm <= nearbyRadiusNm);
  const isSearchActive = searchQuery.trim().length > 0;

  const arrivingVessels = vessels.filter((v) => v.status === 'ARRIVING');
  const nextArriving = arrivingVessels[0];
  const freeCompatibleForNext = nextArriving
    ? docks.find((d) => !d.assignedVesselId && (nextArriving.sizeClass === 'SMALL' || d.sizeClass === 'BIG'))
    : null;
  const nextRoute = nextArriving
    ? getRouteTargetForCategory(nextArriving.cargoCategory, warehouses, blocks, railPriority)
    : null;
  const stormHold = weatherAffectsOps && WEATHER_PRESETS[weatherMode].craneHold;

  const pipelineStages: { label: string; stat: string; preset: CameraPresetId; active: boolean }[] = [
    { label: 'Arrive', stat: `${arrivingVessels.length}`, preset: 'free', active: arrivingVessels.length > 0 },
    { label: 'Docks', stat: `${docks.filter((d) => d.assignedVesselId).length}/6`, preset: 'docks', active: true },
    { label: 'Cranes', stat: `${fleetSummary.activeCranes}`, preset: 'underCrane', active: !stormHold },
    { label: 'Rail', stat: `${railLoadedWagons}/80`, preset: 'rail', active: railLoadedWagons > 0 },
    { label: 'WH 1-5', stat: '5 Hubs', preset: 'warehouses', active: true },
    { label: 'Yard', stat: `${blocks.length} Blk`, preset: 'yard', active: true },
  ];

  const outerPanelCls = nightMode
    ? 'hud-glass-text rounded-xl border border-[rgba(186,222,250,0.16)] bg-[rgba(5,12,22,0.48)] p-2 text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_8px_24px_rgba(2,6,23,0.38)] backdrop-blur-[6px]'
    : 'hud-glass-text rounded-xl border border-[rgba(186,222,250,0.16)] bg-[rgba(6,15,26,0.36)] p-2 text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_8px_24px_rgba(2,6,23,0.28)] backdrop-blur-[6px]';

  const mobileOpen = mobilePanel === 'ships' && !fullView;

  return (
    <aside
      className={`fixed z-40 flex flex-col gap-1.5 overflow-y-auto hud-scroll rounded-xl bg-slate-950/88 p-1.5 backdrop-blur-md transition-all duration-300 ease-out lg:static lg:h-full lg:w-full lg:max-h-none lg:overflow-hidden lg:bg-transparent lg:p-0 lg:backdrop-blur-none ${
        fullView
          ? 'pointer-events-none translate-y-6 opacity-0 lg:translate-y-0 lg:-translate-x-[310px]'
          : mobileOpen
            ? 'pointer-events-auto right-2 bottom-[62px] left-2 max-h-[62dvh] translate-y-0 opacity-100 sm:right-auto sm:left-3 sm:w-[340px]'
            : 'pointer-events-none right-2 bottom-[62px] left-2 max-h-[62dvh] translate-y-6 opacity-0 lg:pointer-events-auto lg:translate-y-0 lg:opacity-100'
      }`}
    >
      <div className="flex items-center justify-between rounded-xl border border-white/15 bg-slate-950/92 px-3 py-1.5 lg:hidden">
        <span className="text-[10.5px] font-bold tracking-wider text-cyan-200 uppercase">
          Pipeline & Vessels ({vessels.length})
        </span>
        <button
          type="button"
          onClick={() => setMobilePanel('none')}
          aria-label="Close ships panel"
          className="cursor-pointer rounded p-1 text-slate-300 hover:bg-white/10 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <section className={`shrink-0 ${outerPanelCls}`}>
        <div className="mb-1 flex items-center justify-between">
          <h2 className="text-[10px] font-bold tracking-wider text-cyan-200 uppercase">
            1. OPERATIONS PIPELINE
          </h2>
          <span className="font-mono-tech text-[9px] font-semibold text-emerald-200">6-STAGE SYNC</span>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {pipelineStages.map((step) => (
            <button
              key={step.label}
              type="button"
              onClick={() => setCameraPreset(step.preset)}
              className="flex cursor-pointer items-center justify-between gap-1 rounded-md border border-[rgba(186,222,250,0.20)] bg-[rgba(8,22,38,0.28)] px-1.5 py-0.5 text-left text-[8.5px] font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition hover:border-cyan-300/60 hover:bg-cyan-500/35"
            >
              <span className="flex items-center gap-1 truncate">
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${step.active ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                <span className="truncate">{step.label}</span>
              </span>
              <span className="font-mono-tech text-[7.5px] font-semibold text-cyan-200">{step.stat}</span>
            </button>
          ))}
        </div>
      </section>

      {validationAlert && (
        <div className="shrink-0 rounded-xl border border-rose-400/50 bg-rose-950/90 p-2 text-[10px] text-rose-100 shadow-xl">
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

      <section className={`flex min-h-0 flex-1 flex-col ${outerPanelCls}`}>
        <div className="mb-1.5 flex shrink-0 items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-white uppercase">
            <Ship className="h-3.5 w-3.5 text-cyan-200" />
            SHIPS & DOCK ASSIGNMENT
          </h2>
          <span className="font-mono-tech text-[9px] font-semibold text-slate-200">{vessels.length} SHIPS</span>
        </div>

        <div className="mb-1.5 shrink-0 rounded-lg border border-[rgba(186,222,250,0.16)] bg-[rgba(8,20,34,0.26)] p-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
          <div className="flex items-center justify-between gap-1.5">
            <span
              className={`min-w-0 truncate inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono-tech text-[7.5px] font-bold uppercase ${shipfinder.mode === 'live'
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
              <div className="font-mono-tech text-[8px] text-slate-200">
                Synced:{' '}
                {shipfinder.lastSyncedAt
                  ? shipfinder.lastSyncedAt.replace('T', ' ').slice(0, 19)
                  : 'Seed'}
                {' · '}
                Left: {Math.max(0, SHIPFINDER_CONFIG.starterCallBudgetHint - shipfinder.callsUsedTotal)}/{SHIPFINDER_CONFIG.starterCallBudgetHint}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                disabled={shipfinder.syncing}
                onClick={() => void syncPortMetadata()}
                title="Refresh INNSA PortInfo via live ShipFinder call (Unmetered)"
                className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-md border border-[rgba(148,197,235,0.25)] bg-slate-900/75 px-1.5 py-1 text-[8px] font-semibold text-slate-100 transition hover:border-cyan-400/50 hover:bg-slate-800/90 hover:text-cyan-200 disabled:cursor-wait disabled:opacity-60"
              >
                {shipfinder.syncing ? 'Calling...' : 'Port Info'}
              </button>
              <button
                type="button"
                disabled={shipfinder.syncing}
                onClick={() => void syncShipFinder()}
                title="Force 1 live AIS/VesselPositionMulti call via backend (counts against 50-call limit)"
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-cyan-300/50 bg-cyan-600/80 px-1.5 py-1 text-[8.5px] font-bold text-white transition hover:bg-cyan-500/90 disabled:cursor-wait disabled:opacity-60"
              >
                <RefreshCw className={`h-2.5 w-2.5 ${shipfinder.syncing ? 'animate-spin' : ''}`} />
                {shipfinder.syncing ? 'Calling...' : 'Sync (1 Call)'}
              </button>
            </div>
          </div>
        </div>

        <div className="mb-1.5 shrink-0 space-y-1">
          <div className="flex items-center gap-1">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-1.5 h-3 w-3 -translate-y-1/2 text-slate-300" />
              <input
                id="vessel-search-input"
                name="vessel-search"
                type="text"
                value={searchQuery}
                onChange={(e) => filterVesselsLocal(e.target.value)}
                placeholder="Search name, MMSI, IMO..."
                aria-label="Search vessels offline"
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
              disabled={!searchQuery.trim() || searchStatus.syncing}
              onClick={() => void searchVesselsLive(searchQuery)}
              title="Force live AIS/VesselSearch call via backend (Unmetered)"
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
                className={`cursor-pointer rounded-md py-0.5 text-[8.5px] font-bold transition ${activeTab === 'active'
                    ? 'bg-cyan-500/35 text-white'
                    : 'text-slate-200 hover:bg-white/5 hover:text-white'
                  }`}
              >
                Docked / Active ({vessels.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('nearby')}
                className={`cursor-pointer rounded-md py-0.5 text-[8.5px] font-bold transition ${activeTab === 'nearby'
                    ? 'bg-cyan-500/35 text-white'
                    : 'text-slate-200 hover:bg-white/5 hover:text-white'
                  }`}
              >
                Nearby ({visibleNearbyVessels.length})
              </button>
            </div>
          )}
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto hud-scroll pr-0.5">
          {isSearchActive ? (
            searchResults.length === 0 ? (
              <div className="rounded-lg border border-[rgba(148,197,235,0.16)] bg-[rgba(10,22,38,0.32)] p-2.5 text-center text-[9px] text-slate-300">
                No cached matches for "{searchQuery.trim()}". Click{' '}
                <span className="font-semibold text-cyan-300">Search Live (1 Call)</span> to query
                ShipFinder.
              </div>
            ) : (
              searchResults.map((item) => {
                const activeMatch = vessels.find((v) => v.mmsi === item.mmsi);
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
                    className={`w-full cursor-pointer rounded-lg border p-1.5 text-left transition ${isSelected
                        ? 'border-cyan-400/70 bg-cyan-500/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]'
                        : 'border-[rgba(186,222,250,0.14)] bg-[rgba(8,20,34,0.26)] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] hover:border-[rgba(186,222,250,0.32)] hover:bg-[rgba(14,32,54,0.42)]'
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
              <div className="space-y-1 rounded-lg border border-[rgba(148,197,235,0.16)] bg-[rgba(10,22,38,0.34)] p-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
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
                    className={`shrink-0 rounded px-1 py-0.5 font-mono-tech text-[7.5px] font-bold uppercase ${nearbyMeta.source === 'live'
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
                      aria-label="Client-side distance filter in nautical miles"
                      value={nearbyRadiusNm}
                      onChange={(e) => setNearbyRadiusNm(Number(e.target.value))}
                      title="Client-side distance filter (ShipFinder API scans a fixed 10 NM radius around anchor MMSI)"
                      className="rounded border border-[rgba(148,197,235,0.20)] bg-slate-950/75 px-1 py-0.5 font-mono-tech text-[8.5px] text-white outline-none"
                    >
                      <option value={5}>≤ 5 NM</option>
                      <option value={15}>≤ 15 NM</option>
                      <option value={30}>≤ 30 NM</option>
                    </select>
                    <span className="font-mono-tech text-[7.5px] text-slate-300" title="ShipFinder 1.3 API scans a fixed 10 NM radius around target MMSI">
                      10 NM API
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={nearbyStatus.syncing}
                    onClick={() => void syncVesselsNearby(nearbyRadiusNm, effectiveAnchorMmsi)}
                    title={`Force live AIS/VesselsNearby call (Unmetered, 10 NM around MMSI ${effectiveAnchorMmsi})`}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-cyan-300/50 bg-cyan-600/80 px-1.5 py-0.5 text-[8px] font-bold text-white transition hover:bg-cyan-500/90 disabled:cursor-wait disabled:opacity-60"
                  >
                    <RefreshCw className={`h-2.5 w-2.5 ${nearbyStatus.syncing ? 'animate-spin' : ''}`} />
                    {nearbyStatus.syncing ? 'Calling...' : 'Scan Nearby'}
                  </button>
                </div>
                <div
                  className={`truncate text-[8px] ${nearbyStatus.error ? 'text-rose-300' : 'text-slate-300'}`}
                  title={nearbyStatus.error || nearbyStatus.message}
                >
                  {nearbyStatus.error ? `Error: ${nearbyStatus.error}` : nearbyStatus.message}
                </div>
              </div>

              {visibleNearbyVessels.map((n) => {
                const isSelected = selectedEntity?.kind === 'nearby' && selectedEntity.mmsi === n.mmsi;
                return (
                  <button
                    key={n.mmsi}
                    type="button"
                    onClick={() => setSelectedEntity({ kind: 'nearby', mmsi: n.mmsi })}
                    className={`w-full cursor-pointer rounded-lg border p-1.5 text-left transition ${isSelected
                        ? 'border-cyan-400/70 bg-cyan-500/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]'
                        : 'border-[rgba(186,222,250,0.14)] bg-[rgba(8,20,34,0.26)] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] hover:border-[rgba(186,222,250,0.32)] hover:bg-[rgba(14,32,54,0.42)]'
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
            vessels.map((v) => {
              const isSelected = selectedEntity?.kind === 'vessel' && selectedEntity.id === v.id;
              const catColor = CATEGORY_COLORS[v.cargoCategory];
              const route = getRouteTargetForCategory(v.cargoCategory, warehouses, blocks, railPriority);
              const selectedDockId =
                dockSelection[v.id] || (v.sizeClass === 'BIG' ? 'DOCK-03' : 'DOCK-06');

              return (
                <div
                  key={v.id}
                  className={`rounded-lg border p-1.5 transition ${isSelected
                      ? 'border-cyan-400/70 bg-cyan-500/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]'
                      : 'border-[rgba(186,222,250,0.14)] bg-[rgba(8,20,34,0.26)] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] hover:border-[rgba(186,222,250,0.32)] hover:bg-[rgba(14,32,54,0.42)]'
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
                        className={`shrink-0 rounded px-1 py-0.5 font-mono-tech text-[8px] font-bold ${v.sizeClass === 'BIG'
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
                        {v.berthLabel} → {route.label}
                      </span>
                      <span className="font-mono-tech font-bold text-white">
                        {v.status === 'BERTHED' ? `${Math.round(v.unloadedPct)}%` : 'QUEUE'}
                      </span>
                    </div>
                    {v.dockId && (
                      <div className="mt-1 flex items-center justify-between gap-1 text-[8px]">
                        <div className="flex flex-wrap gap-1">
                          {cranes
                            .filter((cr) => cr.dockId === v.dockId)
                            .map((cr) => {
                              const rawSt = fleetSummary.craneStates[cr.code] ?? cr.status;
                              const st = cr.status === 'MAINTENANCE' ? 'MAINT' : stormHold ? 'STORM HOLD' : rawSt;
                              const isHoist = st === 'HOISTING' || st === 'ACTIVE';
                              const isWait = st === 'WAITING TRUCK';
                              return (
                                <span
                                  key={cr.id}
                                  className={`rounded border px-1 py-0.5 font-mono-tech font-bold ${isHoist
                                      ? 'border-emerald-400/45 bg-emerald-500/25 text-emerald-100'
                                      : isWait
                                        ? 'border-cyan-400/45 bg-cyan-500/20 text-cyan-100'
                                        : 'border-amber-400/45 bg-amber-500/25 text-amber-100'
                                    }`}
                                >
                                  {cr.code} · {st}
                                </span>
                              );
                            })}
                        </div>
                        <span className="shrink-0 font-mono-tech text-slate-200">
                          {fleetSummary.trucksPerDock[v.dockId] ?? 2} Trucks
                        </span>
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
                        onClick={() => departVessel(v.id)}
                        className="shrink-0 cursor-pointer rounded border border-[rgba(148,197,235,0.25)] bg-slate-900/80 px-1.5 py-0.5 text-[8px] font-semibold text-slate-200 transition hover:border-cyan-400/60 hover:bg-slate-800/90 hover:text-cyan-200"
                      >
                        Depart
                      </button>
                    </div>
                  ) : (
                    <div className="mt-1.5 flex items-center gap-1 border-t border-white/10 pt-1">
                      <select
                        id={`dock-select-${v.id}`}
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
                        onClick={() => assignVesselToDock(v.id, selectedDockId)}
                        className="shrink-0 cursor-pointer rounded bg-cyan-400/90 px-1.5 py-0.5 text-[9px] font-bold text-slate-950 transition [text-shadow:none] hover:bg-cyan-300"
                      >
                        Assign Dock & Cranes
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}

          {/* BMCT Deepwater Terminal Stations (BMCT-A & BMCT-B) */}
          {[
            { id: 'BMCT-A', vessel: 'MV BMCT PIONEER', cranes: ['BMCT-STS-01', 'BMCT-STS-02'] },
            { id: 'BMCT-B', vessel: 'MV ARABIAN TITAN', cranes: ['BMCT-STS-03', 'BMCT-STS-04'] },
          ].map((bm) => (
            <div
              key={bm.id}
              className="rounded-lg border border-[rgba(186,222,250,0.14)] bg-[rgba(8,20,34,0.26)] p-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] transition hover:border-[rgba(186,222,250,0.30)] hover:bg-[rgba(14,32,54,0.40)]"
            >
              <div className="flex items-center justify-between text-[9.5px]">
                <span className="font-bold text-white">{bm.id} · {bm.vessel}</span>
                <span className="font-mono-tech text-[8.5px] text-cyan-300">
                  {fleetSummary.trucksPerDock[bm.id] ?? 4} Trucks
                </span>
              </div>
              <div className="mt-1 flex flex-wrap gap-1 text-[8px]">
                {bm.cranes.map((code) => {
                  const rawSt = fleetSummary.craneStates[code] ?? 'ACTIVE';
                  const st = stormHold ? 'STORM HOLD' : rawSt;
                  return (
                    <span
                      key={code}
                      className={`rounded border px-1 py-0.5 font-mono-tech font-bold ${st === 'HOISTING' || st === 'ACTIVE'
                          ? 'border-emerald-400/45 bg-emerald-500/25 text-emerald-100'
                          : st === 'WAITING TRUCK'
                            ? 'border-cyan-400/45 bg-cyan-500/20 text-cyan-100'
                            : 'border-amber-400/45 bg-amber-500/25 text-amber-100'
                        }`}
                    >
                      {code.replace('BMCT-', '')} · {st}
                    </span>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className={`shrink-0 ${outerPanelCls}`}>
        <div className="mb-1 flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-amber-200 uppercase">
            <Cpu className="h-3.5 w-3.5" />
            AI RESOURCE ALLOCATION
          </h2>
          <span
            className={`rounded px-1.5 py-0.5 font-mono-tech text-[8.5px] font-bold ${nextArriving && freeCompatibleForNext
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
              Auto-assign {nextArriving.name} ({nextArriving.sizeClass}) → {freeCompatibleForNext.id} & route {nextArriving.cargoCategory} → {nextRoute.label}.
            </p>
            <button
              type="button"
              onClick={approveAiAllocation}
              className="mt-1.5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-white/92 px-3 py-1.5 text-[11px] font-bold text-slate-950 shadow transition [text-shadow:none] hover:bg-cyan-50 active:scale-[0.99]"
            >
              <Check className="h-3.5 w-3.5 text-emerald-600" />
              Approve AI Allocation
            </button>
          </>
        ) : (
          <p className="rounded-lg border border-emerald-400/25 bg-[rgba(16,105,68,0.22)] p-1.5 text-[9.5px] leading-snug text-emerald-100">
            All compatible berths active & fleet dispatched ({fleetSummary.activeTrucks}/{fleetSummary.totalTrucks} ITVs live).
          </p>
        )}

        {approvedAllocations > 0 && (
          <div className="mt-1 text-center font-mono-tech text-[9px] text-emerald-300">
            {approvedAllocations} AI berth allocation{approvedAllocations > 1 ? 's' : ''} applied
          </div>
        )}
      </section>
    </aside>
  );
});
