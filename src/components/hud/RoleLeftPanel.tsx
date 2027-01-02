import React, { useState } from 'react';
import {
  Anchor,
  ChevronDown,
  ChevronRight,
  Container,
  Cpu,
  Layers,
  PanelLeftOpen,
  ShieldCheck,
  Ship,
  Truck,
  Warehouse,
  X,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { usePortStore, type SectorType } from '../../store/usePortStore';
import { usePortOpsStore } from '../../store/usePortOpsStore';
import { getRoleViewConfig } from '../../config/roleViews';
import { ShipFinderDockPanel } from './ShipFinderDockPanel';

const SECTOR_TABS: { id: SectorType; label: string; shortTag: string }[] = [
  { id: 'ALL_OPS', label: 'ALL OPS (OVERVIEW)', shortTag: 'GM' },
  { id: 'DOCKS', label: '1. DOCKS & BERTHS', shortTag: 'DOCK' },
  { id: 'YARD', label: '2. OPEN YARD', shortTag: 'YARD' },
  { id: 'TRANSPORT', label: '3. TRANSPORT & RAIL', shortTag: 'RAIL' },
  { id: 'WAREHOUSE', label: '4. WAREHOUSES & CFS', shortTag: 'WH' },
];

const PANEL_CLS =
  'hud-glass-text rounded-xl border border-[rgba(186,222,250,0.18)] bg-[rgba(6,15,26,0.42)] p-2.5 text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_10px_28px_rgba(2,6,23,0.45)] backdrop-blur-[6px]';

export const RoleLeftPanel = React.memo(function RoleLeftPanel() {
  const [collapsed, setCollapsed] = useState(false);
  const [showExtraBerths, setShowExtraBerths] = useState(false);
  const [northOpen, setNorthOpen] = useState(true);
  const [southOpen, setSouthOpen] = useState(false);

  const { fullView, mobilePanel, setMobilePanel, activeSector, userRole } = usePortStore(
    useShallow((s) => ({
      fullView: s.fullView,
      mobilePanel: s.mobilePanel,
      setMobilePanel: s.setMobilePanel,
      activeSector: s.activeSector,
      userRole: s.userRole,
    }))
  );

  const {
    activeZone,
    isGuest,
    drillDownZone,
    selectSector,
    berths,
    quayCranes,
    yardBlocks,
    yardTotalCapacityTeu,
    yardDwellAvgDays,
    stackingHeights,
    activeTrucksTotal,
    truckSplits,
    gateTurnaroundMin,
    tasQueueCount,
    northGateLanes,
    southGateStatus,
    southGateRatePerHr,
    warehouses,
    avgTurnaroundHours,
    vesselEfficiencyPct,
    railDispatchOnTimePct,
    railTracks,
  } = usePortOpsStore(
    useShallow((s) => ({
      activeZone: s.activeZone,
      isGuest: s.isGuest,
      drillDownZone: s.drillDownZone,
      selectSector: s.selectSector,
      berths: s.berths,
      quayCranes: s.quayCranes,
      yardBlocks: s.yardBlocks,
      yardTotalCapacityTeu: s.yardTotalCapacityTeu,
      yardDwellAvgDays: s.yardDwellAvgDays,
      stackingHeights: s.stackingHeights,
      activeTrucksTotal: s.activeTrucksTotal,
      truckSplits: s.truckSplits,
      gateTurnaroundMin: s.gateTurnaroundMin,
      tasQueueCount: s.tasQueueCount,
      northGateLanes: s.northGateLanes,
      southGateStatus: s.southGateStatus,
      southGateRatePerHr: s.southGateRatePerHr,
      warehouses: s.warehouses,
      avgTurnaroundHours: s.avgTurnaroundHours,
      vesselEfficiencyPct: s.vesselEfficiencyPct,
      railDispatchOnTimePct: s.railDispatchOnTimePct,
      railTracks: s.railTracks,
    }))
  );

  const viewConfig = getRoleViewConfig(activeZone);
  const mobileOpen = mobilePanel === 'ships' && !fullView;

  if (collapsed && !mobileOpen) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        className="pointer-events-auto hidden items-center gap-1.5 rounded-xl border border-white/15 bg-slate-950/85 px-2.5 py-1.5 text-[10px] font-bold text-cyan-200 shadow-lg backdrop-blur-md transition hover:border-cyan-400/50 lg:inline-flex"
      >
        <PanelLeftOpen className="h-3.5 w-3.5" />
        <span>Open {viewConfig.shortLabel} Left</span>
      </button>
    );
  }

  const activeBerthsCount = berths.filter((b) => b.status !== 'FREE').length;
  const yardUsed = yardBlocks.reduce((a, b) => a + b.usedTeu, 0);
  const yardOccPct = Math.round((yardUsed / Math.max(1, yardTotalCapacityTeu)) * 100);
  const railOccupied = railTracks.filter((r) => r.occupied).length;
  const whAvgPct = Math.round(
    warehouses.reduce((a, w) => a + w.utilizationPct, 0) / Math.max(1, warehouses.length)
  );

  return (
    <aside
      className={`fixed z-40 flex flex-col gap-2 overflow-y-auto hud-scroll rounded-xl bg-slate-950/90 p-1.5 backdrop-blur-md transition-all duration-300 lg:static lg:z-auto lg:h-full lg:w-full lg:rounded-none lg:bg-transparent lg:p-0 lg:backdrop-blur-none ${
        fullView
          ? 'pointer-events-none translate-y-6 opacity-0 lg:pointer-events-none lg:opacity-0'
          : mobileOpen
            ? 'pointer-events-auto right-2 bottom-[62px] left-2 max-h-[64dvh] translate-y-0 opacity-100 sm:right-auto sm:w-[330px]'
            : 'pointer-events-none right-2 bottom-[62px] left-2 max-h-[64dvh] translate-y-6 opacity-0 lg:pointer-events-auto lg:translate-y-0 lg:opacity-100'
      }`}
    >
      {/* Mobile Close Header */}
      <div className="flex items-center justify-between rounded-xl border border-white/15 bg-slate-950/92 px-3 py-1.5 lg:hidden">
        <span className="text-[10.5px] font-bold tracking-wider text-cyan-200 uppercase">
          {viewConfig.zoneTitle}
        </span>
        <button
          type="button"
          onClick={() => setMobilePanel('none')}
          aria-label="Close panel"
          className="cursor-pointer rounded p-1 text-slate-300 hover:bg-white/10 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Dynamic Sector Switcher (Full access for MANAGER, locked for single-sector Officers) */}
      <div className={PANEL_CLS}>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[9.5px] font-bold tracking-wider text-cyan-300 uppercase">
            {userRole === 'MANAGER' ? 'Sector Switcher' : 'Assigned Sector (Locked)'}
          </span>
          <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 font-mono-tech text-[8.5px] font-bold text-cyan-200">
            {activeSector}
          </span>
        </div>
        {userRole === 'MANAGER' ? (
          <div className="space-y-1">
            {SECTOR_TABS.map((tab) => {
              const isActive = activeSector === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => selectSector(tab.id)}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-lg border px-2 py-1.5 text-left text-[9.5px] font-bold transition-all duration-200 ${
                    isActive
                      ? 'border-cyan-400/75 bg-cyan-500/18 text-white shadow-[0_0_16px_rgba(34,211,238,0.22)] backdrop-blur-md'
                      : 'border-white/10 bg-slate-900/55 text-slate-300 hover:border-cyan-400/35 hover:bg-slate-900/80 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <span
                      className={`h-2 w-1 rounded-full transition-colors ${
                        isActive ? 'bg-cyan-400' : 'bg-slate-600'
                      }`}
                    />
                    <span className="truncate">{tab.label}</span>
                  </span>
                  <span
                    className={`rounded px-1 py-0.5 font-mono-tech text-[8px] ${
                      isActive ? 'bg-cyan-400/25 text-cyan-200' : 'bg-white/5 text-slate-400'
                    }`}
                  >
                    {tab.shortTag}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex items-center justify-between rounded-lg border border-cyan-400/60 bg-cyan-500/15 px-2.5 py-1.5 text-[9.5px] font-bold text-cyan-100">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-1 rounded-full bg-cyan-400" />
              {SECTOR_TABS.find((t) => t.id === activeSector)?.label ?? activeSector}
            </span>
            <span className="rounded bg-cyan-400/20 px-1.5 py-0.5 font-mono-tech text-[8px] text-cyan-200">
              LOCKED
            </span>
          </div>
        )}
      </div>

      {/* PORT GENERAL MANAGER VIEW */}
      {activeZone === 'manager' && (
        <>
          <div className={PANEL_CLS}>
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Cpu className="h-3.5 w-3.5 text-cyan-400" />
                <h2 className="text-[10.5px] font-bold tracking-wider text-cyan-200 uppercase">
                  PORT-WIDE OPERATIONS PIPELINE
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                aria-label="Minimize left panel"
                className="hidden cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white lg:inline-flex"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-1.5">
              {[
                {
                  zone: 'dock_station' as const,
                  title: 'Dock Ops',
                  metric: `${activeBerthsCount}/${berths.length} Berths Active`,
                  sub: '1 Tug Swap Delay (Berth 03)',
                  icon: <Anchor className="h-3.5 w-3.5 text-cyan-300" />,
                },
                {
                  zone: 'transport' as const,
                  title: 'Transport Ops',
                  metric: `${activeTrucksTotal} Trucks · ${railOccupied}/${railTracks.length} Rail`,
                  sub: `Gate Turnaround ${gateTurnaroundMin} min`,
                  icon: <Truck className="h-3.5 w-3.5 text-emerald-300" />,
                },
                {
                  zone: 'open_yard' as const,
                  title: 'Open Yard Ops',
                  metric: `${yardOccPct}% Occupied`,
                  sub: `Dwell ${yardDwellAvgDays}d · Block A High`,
                  icon: <Container className="h-3.5 w-3.5 text-amber-300" />,
                },
                {
                  zone: 'warehouse' as const,
                  title: 'Warehouse Ops',
                  metric: `${warehouses.length}/5 Active · ${whAvgPct}%`,
                  sub: 'WH-03 CFS at 91% Density',
                  icon: <Warehouse className="h-3.5 w-3.5 text-sky-300" />,
                },
              ].map((card) => (
                <button
                  key={card.zone}
                  type="button"
                  onClick={() => drillDownZone(card.zone)}
                  className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-slate-900/65 px-2.5 py-2 text-left transition hover:border-cyan-400/50 hover:bg-slate-900"
                >
                  <div className="flex items-start gap-2">
                    <span className="mt-0.5">{card.icon}</span>
                    <div>
                      <div className="text-[11px] font-bold text-white">{card.title}</div>
                      <div className="font-mono-tech text-[10px] font-semibold text-cyan-300">
                        {card.metric}
                      </div>
                      <div className="text-[9.5px] text-slate-400">{card.sub}</div>
                    </div>
                  </div>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                </button>
              ))}
            </div>
          </div>

          <div className={PANEL_CLS}>
            <div className="mb-2 flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              <h2 className="text-[10.5px] font-bold tracking-wider text-emerald-200 uppercase">
                EXECUTIVE KPIS &amp; TURNAROUND
              </h2>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[10px]">
              <div className="rounded-lg border border-white/10 bg-slate-900/60 p-2">
                <div className="text-[9px] text-slate-400 uppercase">Avg Turnaround</div>
                <div className="font-mono-tech text-[13px] font-bold text-emerald-300">
                  {avgTurnaroundHours}h
                </div>
                <div className="text-[9px] text-slate-400">Target &lt; 6.0h</div>
              </div>
              <div className="rounded-lg border border-white/10 bg-slate-900/60 p-2">
                <div className="text-[9px] text-slate-400 uppercase">Vessel Efficiency</div>
                <div className="font-mono-tech text-[13px] font-bold text-cyan-300">
                  {vesselEfficiencyPct}%
                </div>
                <div className="text-[9px] text-slate-400">STS Sync Nominal</div>
              </div>
              <div className="rounded-lg border border-white/10 bg-slate-900/60 p-2">
                <div className="text-[9px] text-slate-400 uppercase">Yard Dwell Avg</div>
                <div className="font-mono-tech text-[13px] font-bold text-amber-300">
                  {yardDwellAvgDays} days
                </div>
                <div className="text-[9px] text-slate-400">Block A Watch</div>
              </div>
              <div className="rounded-lg border border-white/10 bg-slate-900/60 p-2">
                <div className="text-[9px] text-slate-400 uppercase">Rail Dispatch</div>
                <div className="font-mono-tech text-[13px] font-bold text-emerald-300">
                  {railDispatchOnTimePct}%
                </div>
                <div className="text-[9px] text-slate-400">On-Time ICD</div>
              </div>
            </div>
          </div>

          {(userRole === 'MANAGER' || userRole === 'DOCK_OFFICER') && (
            <ShipFinderDockPanel userRole={userRole} isGuest={isGuest} />
          )}
        </>
      )}

      {/* DOCK STATION OFFICER VIEW */}
      {activeZone === 'dock_station' && (
        <>
          <div className={PANEL_CLS}>
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Ship className="h-3.5 w-3.5 text-cyan-400" />
                <h2 className="text-[10.5px] font-bold tracking-wider text-cyan-200 uppercase">
                  BERTH &amp; QUAY CRANE MONITORING
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                aria-label="Minimize left panel"
                className="hidden cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white lg:inline-flex"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-1.5">
              {berths.slice(0, showExtraBerths ? 6 : 4).map((b) => (
                <div
                  key={b.id}
                  className="rounded-lg border border-white/10 bg-slate-900/65 p-2 text-[10px]"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">
                      {b.label} {b.vesselName ? `· ${b.vesselName}` : ''}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[8.5px] font-bold uppercase ${
                        b.status === 'DELAYED'
                          ? 'bg-amber-500/20 text-amber-300'
                          : b.status === 'OCCUPIED'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-cyan-500/20 text-cyan-300'
                      }`}
                    >
                      {b.status}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[9.5px] text-slate-300">
                    {b.cargoType ? `${b.cargoType} · ` : ''}
                    {b.cranes.length > 0 ? b.cranes.join(', ') : 'No cranes assigned'}
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[9.5px] text-slate-300">
                    <span>{b.progressLabel}</span>
                    <span className="font-mono-tech text-slate-200">{b.etaOrEtd}</span>
                  </div>
                  {b.status !== 'FREE' && (
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800/80">
                      <div
                        className={`h-full rounded-full transition-all ${
                          b.status === 'DELAYED' ? 'bg-amber-400' : 'bg-cyan-400'
                        }`}
                        style={{ width: `${b.progressPct}%` }}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowExtraBerths((v) => !v)}
              className="mt-2 w-full cursor-pointer rounded-lg border border-white/10 bg-white/5 py-1 text-[9.5px] font-semibold text-cyan-200 hover:bg-white/10"
            >
              {showExtraBerths ? 'Hide Berths 05–08' : 'Show Berths 05–08'}
            </button>
          </div>

          <div className={PANEL_CLS}>
            <h2 className="mb-2 text-[10.5px] font-bold tracking-wider text-sky-200 uppercase">
              QUAY CRANE (QC) DISPATCH
            </h2>
            <div className="grid grid-cols-2 gap-1.5 text-[9.5px]">
              {quayCranes.map((qc) => (
                <div
                  key={qc.id}
                  className="flex items-center justify-between rounded-lg border border-white/10 bg-slate-900/60 px-2 py-1.5"
                >
                  <div>
                    <div className="font-bold text-white">{qc.id}</div>
                    <div className="text-[8.5px] text-slate-400">{qc.berthId ?? 'Pool'}</div>
                  </div>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[8.5px] font-bold ${
                      qc.status === 'Operational'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : qc.status === 'Maintenance'
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-slate-600/30 text-slate-300'
                    }`}
                  >
                    {qc.status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {(userRole === 'MANAGER' || userRole === 'DOCK_OFFICER') && (
            <ShipFinderDockPanel userRole={userRole} isGuest={isGuest} />
          )}
        </>
      )}

      {/* TRANSPORT & GATE OFFICER VIEW */}
      {activeZone === 'transport' && (
        <>
          <div className={PANEL_CLS}>
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Truck className="h-3.5 w-3.5 text-cyan-400" />
                <h2 className="text-[10.5px] font-bold tracking-wider text-cyan-200 uppercase">
                  GATE &amp; TRUCK MANAGEMENT
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                aria-label="Minimize left panel"
                className="hidden cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white lg:inline-flex"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setNorthOpen((v) => !v)}
              className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-slate-900/70 px-2 py-1.5 text-[10px] font-bold text-white"
            >
              <span>Gate Complex North (Gate 1–4)</span>
              {northOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            </button>
            {northOpen && (
              <div className="mt-1.5 space-y-1">
                {northGateLanes.map((l) => (
                  <div
                    key={l.id}
                    className="flex items-center justify-between rounded-md border border-white/10 bg-slate-900/50 px-2 py-1 text-[9.5px]"
                  >
                    <span className="text-slate-200">{l.name}</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono-tech text-slate-300">{l.ratePerHr}/hr</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[8.5px] font-bold ${
                          l.status === 'Congested'
                            ? 'bg-rose-500/20 text-rose-300'
                            : l.status === 'Relieving'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {l.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setSouthOpen((v) => !v)}
              className="mt-2 flex w-full cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-slate-900/70 px-2 py-1.5 text-[10px] font-bold text-white"
            >
              <span>Gate Complex South (Gate 5–8)</span>
              {southOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            </button>
            {southOpen && (
              <div className="mt-1.5 rounded-md border border-white/10 bg-slate-900/50 px-2 py-1.5 text-[9.5px] text-emerald-300">
                Status: {southGateStatus} · {southGateRatePerHr}/hr combined flow
              </div>
            )}
          </div>

          <div className={PANEL_CLS}>
            <h2 className="mb-2 text-[10.5px] font-bold tracking-wider text-emerald-200 uppercase">
              TRUCK DISPATCH &amp; APPOINTMENTS (TAS)
            </h2>
            <div className="grid grid-cols-2 gap-1.5 text-[9.5px]">
              <div className="rounded-lg border border-white/10 bg-slate-900/60 p-1.5">
                <div className="text-slate-400">Yard → Dock</div>
                <div className="font-mono-tech text-[12px] font-bold text-white">
                  {truckSplits.yardToDock}
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-slate-900/60 p-1.5">
                <div className="text-slate-400">Gate → WH</div>
                <div className="font-mono-tech text-[12px] font-bold text-cyan-300">
                  {truckSplits.gateToWh}
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-slate-900/60 p-1.5">
                <div className="text-slate-400">Dock → ICD</div>
                <div className="font-mono-tech text-[12px] font-bold text-emerald-300">
                  {truckSplits.dockToIcd}
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-slate-900/60 p-1.5">
                <div className="text-slate-400">TAS Staging A</div>
                <div className="font-mono-tech text-[12px] font-bold text-amber-300">
                  {tasQueueCount} waiting
                </div>
              </div>
            </div>
            <div className="mt-2">
              <div className="mb-1 flex items-center justify-between text-[9.5px]">
                <span className="text-slate-300">Gate Turnaround</span>
                <span className="font-mono-tech font-bold text-emerald-300">
                  {gateTurnaroundMin} min (Optimal)
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-emerald-400 transition-all"
                  style={{ width: `${Math.min(100, Math.round((gateTurnaroundMin / 45) * 100))}%` }}
                />
              </div>
            </div>
          </div>
        </>
      )}

      {/* OPEN YARD OFFICER VIEW */}
      {activeZone === 'open_yard' && (
        <>
          <div className={PANEL_CLS}>
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Container className="h-3.5 w-3.5 text-cyan-400" />
                <h2 className="text-[10.5px] font-bold tracking-wider text-cyan-200 uppercase">
                  YARD BLOCK UTILIZATION
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                aria-label="Minimize left panel"
                className="hidden cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white lg:inline-flex"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-2">
              {yardBlocks.map((b) => (
                <div key={b.id} className="text-[9.5px]">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">{b.name}</span>
                    <span className="font-mono-tech text-cyan-300">
                      {b.utilizationPct}% · {b.usedTeu.toLocaleString()} TEU
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all ${
                        b.utilizationPct >= 85
                          ? 'bg-rose-400'
                          : b.utilizationPct >= 75
                            ? 'bg-amber-400'
                            : 'bg-cyan-400'
                      }`}
                      style={{ width: `${b.utilizationPct}%` }}
                    />
                  </div>
                  <div className="mt-0.5 text-[8.5px] text-slate-400">{b.tag}</div>
                </div>
              ))}
            </div>
          </div>

          <div className={PANEL_CLS}>
            <div className="mb-2 flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-amber-400" />
              <h2 className="text-[10.5px] font-bold tracking-wider text-amber-200 uppercase">
                STACKING HEIGHT HEATMAP
              </h2>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[9.5px]">
              {stackingHeights.map((h) => (
                <div
                  key={h.level}
                  className="rounded-lg border border-white/10 bg-slate-900/60 p-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1 font-bold text-white">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: h.color }}
                      />
                      {h.level}
                    </span>
                    <span className="font-mono-tech text-slate-300">{h.pct}%</span>
                  </div>
                  <div className="mt-0.5 font-mono-tech text-[9px] text-slate-400">
                    {h.teu.toLocaleString()} TEU
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* WAREHOUSE & CFS OFFICER VIEW */}
      {activeZone === 'warehouse' && (
        <div className={PANEL_CLS}>
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Warehouse className="h-3.5 w-3.5 text-cyan-400" />
              <h2 className="text-[10.5px] font-bold tracking-wider text-cyan-200 uppercase">
                WAREHOUSE &amp; CFS STATUS
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              aria-label="Minimize left panel"
              className="hidden cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white lg:inline-flex"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-2">
            {warehouses.map((w) => (
              <div
                key={w.id}
                className="rounded-lg border border-white/10 bg-slate-900/65 p-2 text-[9.5px]"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white">{w.name}</span>
                  <span className="font-mono-tech font-bold text-cyan-300">
                    {w.utilizationPct}%
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all ${
                      w.utilizationPct >= 88
                        ? 'bg-rose-400'
                        : w.utilizationPct >= 78
                          ? 'bg-amber-400'
                          : 'bg-emerald-400'
                    }`}
                    style={{ width: `${w.utilizationPct}%` }}
                  />
                </div>
                <div className="mt-1 flex items-center justify-between text-[8.5px] text-slate-400">
                  <span>{w.statusNote}</span>
                  <span className="font-mono-tech text-slate-300">
                    Bays {w.baysOccupied}/{w.baysTotal}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
});
