import React, { useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  CheckCircle2,
  ClipboardList,
  PanelRightOpen,
  Plus,
  Sliders,
  Sparkles,
  Train,
  Users,
  X,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { usePortStore } from '../../store/usePortStore';
import { usePortOpsStore } from '../../store/usePortOpsStore';
import { getRoleViewConfig } from '../../config/roleViews';

const PANEL_CLS =
  'hud-glass-text rounded-xl border border-[rgba(186,222,250,0.18)] bg-[rgba(6,15,26,0.42)] p-2.5 text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_10px_28px_rgba(2,6,23,0.45)] backdrop-blur-[6px]';

function ActionButton({
  label,
  onClick,
  isGuest,
  tone = 'cyan',
}: {
  label: string;
  onClick: () => void;
  isGuest: boolean;
  tone?: 'cyan' | 'amber' | 'emerald' | 'rose';
}) {
  const toneCls =
    tone === 'amber'
      ? 'border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/30'
      : tone === 'emerald'
        ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/30'
        : tone === 'rose'
          ? 'border-rose-400/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/30'
          : 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/30';

  return (
    <button
      type="button"
      onClick={onClick}
      title={isGuest ? 'Read-only guest preview' : label}
      className={`w-full cursor-pointer rounded-lg border px-2.5 py-1.5 text-left text-[10px] font-bold transition ${
        isGuest ? 'border-white/10 bg-white/5 text-slate-400 opacity-75' : toneCls
      }`}
    >
      {label}
    </button>
  );
}

function WhatIfToggleRow({
  label,
  checked,
  onToggle,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-slate-900/60 px-2 py-1.5 text-left transition hover:border-cyan-400/45 hover:bg-slate-900 disabled:cursor-not-allowed disabled:opacity-55"
    >
      <span className="text-[9.5px] font-medium text-slate-100">{label}</span>
      <span
        className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition ${
          checked ? 'bg-amber-400' : 'bg-slate-600'
        }`}
      >
        <span
          className={`inline-block h-3 w-3 transform rounded-full bg-slate-950 transition ${
            checked ? 'translate-x-3.5' : 'translate-x-0.5'
          }`}
        />
      </span>
    </button>
  );
}

export const RoleRightPanel = React.memo(function RoleRightPanel() {
  const [collapsed, setCollapsed] = useState(false);

  const {
    fullView,
    mobilePanel,
    setMobilePanel,
    userRole,
    whatIf,
    toggleWhatIf,
    spawnArrivingShip,
    setShowCompareModal,
    vesselCount,
  } = usePortStore(
    useShallow((s) => ({
      fullView: s.fullView,
      mobilePanel: s.mobilePanel,
      setMobilePanel: s.setMobilePanel,
      userRole: s.userRole,
      whatIf: s.whatIf,
      toggleWhatIf: s.toggleWhatIf,
      spawnArrivingShip: s.spawnArrivingShip,
      setShowCompareModal: s.setShowCompareModal,
      vesselCount: s.vessels.length,
    }))
  );

  const {
    activeZone,
    isGuest,
    drillDownZone,
    incomingVessels,
    windGustKnots,
    railTracks,
    rtgGroups,
    reeferTempC,
    cfsUtilizationPct,
    pendingClearanceCount,
    putAwayJobsCount,
    putAwayQueue,
    actionLogs,
    approveMooringRequest,
    reassignQuayCranes,
    requestTugAssist,
    issueDepartureClearance,
    clearGateLane2Bypass,
    dispatchTrain02,
    rerouteTruckFleetWh02,
    issueRailClearance,
    triggerBlockReshuffling,
    allocateYardSlotBlockB,
    reassignRtgToBlockA,
    exportYardBayReport,
    approvePutAwaySchedule,
    allocateBayDoor,
    authorizeCustomsSealRelease,
    triggerHazmatVentProtocol,
    approveAllOpsAllocation,
    deployEmergencyTugOrRake,
    interSectorResourceBalance,
    exportMasterOpsAudit,
  } = usePortOpsStore(
    useShallow((s) => ({
      activeZone: s.activeZone,
      isGuest: s.isGuest,
      drillDownZone: s.drillDownZone,
      incomingVessels: s.incomingVessels,
      windGustKnots: s.windGustKnots,
      railTracks: s.railTracks,
      rtgGroups: s.rtgGroups,
      reeferTempC: s.reeferTempC,
      cfsUtilizationPct: s.cfsUtilizationPct,
      pendingClearanceCount: s.pendingClearanceCount,
      putAwayJobsCount: s.putAwayJobsCount,
      putAwayQueue: s.putAwayQueue,
      actionLogs: s.actionLogs,
      approveMooringRequest: s.approveMooringRequest,
      reassignQuayCranes: s.reassignQuayCranes,
      requestTugAssist: s.requestTugAssist,
      issueDepartureClearance: s.issueDepartureClearance,
      clearGateLane2Bypass: s.clearGateLane2Bypass,
      dispatchTrain02: s.dispatchTrain02,
      rerouteTruckFleetWh02: s.rerouteTruckFleetWh02,
      issueRailClearance: s.issueRailClearance,
      triggerBlockReshuffling: s.triggerBlockReshuffling,
      allocateYardSlotBlockB: s.allocateYardSlotBlockB,
      reassignRtgToBlockA: s.reassignRtgToBlockA,
      exportYardBayReport: s.exportYardBayReport,
      approvePutAwaySchedule: s.approvePutAwaySchedule,
      allocateBayDoor: s.allocateBayDoor,
      authorizeCustomsSealRelease: s.authorizeCustomsSealRelease,
      triggerHazmatVentProtocol: s.triggerHazmatVentProtocol,
      approveAllOpsAllocation: s.approveAllOpsAllocation,
      deployEmergencyTugOrRake: s.deployEmergencyTugOrRake,
      interSectorResourceBalance: s.interSectorResourceBalance,
      exportMasterOpsAudit: s.exportMasterOpsAudit,
    }))
  );

  const viewConfig = getRoleViewConfig(activeZone);
  const mobileOpen = mobilePanel === 'storage' && !fullView;

  if (collapsed && !mobileOpen) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        className="pointer-events-auto hidden items-center gap-1.5 rounded-xl border border-white/15 bg-slate-950/85 px-2.5 py-1.5 text-[10px] font-bold text-cyan-200 shadow-lg backdrop-blur-md transition hover:border-cyan-400/50 lg:inline-flex"
      >
        <PanelRightOpen className="h-3.5 w-3.5" />
        <span>Open {viewConfig.shortLabel} Right</span>
      </button>
    );
  }

  return (
    <div
      className={`fixed z-40 flex flex-col gap-2 overflow-y-auto hud-scroll rounded-xl bg-slate-950/90 p-1.5 backdrop-blur-md transition-all duration-300 lg:static lg:z-auto lg:w-full lg:max-h-none lg:overflow-visible lg:rounded-none lg:bg-transparent lg:p-0 lg:backdrop-blur-none ${
        fullView
          ? 'pointer-events-none translate-y-6 opacity-0 lg:pointer-events-none lg:opacity-0'
          : mobileOpen
            ? 'pointer-events-auto right-2 bottom-[62px] left-2 max-h-[64dvh] translate-y-0 opacity-100 sm:left-auto sm:right-3 sm:w-[340px]'
            : 'pointer-events-none right-2 bottom-[62px] left-2 max-h-[64dvh] translate-y-6 opacity-0 lg:pointer-events-auto lg:translate-y-0 lg:opacity-100'
      }`}
    >
      {/* Mobile Close Header */}
      <div className="flex items-center justify-between rounded-xl border border-white/15 bg-slate-950/92 px-3 py-1.5 lg:hidden">
        <span className="text-[10.5px] font-bold tracking-wider text-cyan-200 uppercase">
          {viewConfig.zoneTitle} Actions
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

      {/* PORT GENERAL MANAGER RIGHT */}
      {activeZone === 'manager' && (
        <>
          <div className={PANEL_CLS}>
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-cyan-400" />
                <h2 className="text-[10.5px] font-bold tracking-wider text-cyan-200 uppercase">
                  OFFICER STATIONS ACTIVE
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                aria-label="Minimize right panel"
                className="hidden cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white lg:inline-flex"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-1">
              {[
                { key: 'dock_station' as const, label: 'Dock Ops', officer: 'S. K. Mehta', code: 'JNPA-DS-04' },
                { key: 'transport' as const, label: 'Transport Ops', officer: 'R. Deshmukh', code: 'JNPA-TR-02' },
                { key: 'open_yard' as const, label: 'Open Yard Ops', officer: 'Amit Sharma', code: 'JNPA-OY-07' },
                { key: 'warehouse' as const, label: 'Warehouse Ops', officer: 'V. K. Iyer', code: 'JNPA-WH-11' },
              ].map((st) => (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => drillDownZone(st.key)}
                  className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-slate-900/60 px-2 py-1.5 text-left text-[9.5px] transition hover:border-cyan-400/50 hover:bg-slate-900"
                >
                  <div>
                    <div className="font-bold text-white">{st.label}</div>
                    <div className="text-[8.5px] text-slate-400">
                      {st.officer} · {st.code}
                    </div>
                  </div>
                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[8.5px] font-bold text-emerald-300">
                    Inspect →
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className={PANEL_CLS}>
            <h2 className="mb-1.5 text-[10.5px] font-bold tracking-wider text-amber-200 uppercase">
              CROSS-OPERATIONS DISPATCH &amp; ALERTS
            </h2>
            <div className="max-h-28 space-y-1 overflow-y-auto hud-scroll text-[9.5px]">
              {actionLogs.slice(0, 4).map((l) => (
                <div key={l.id} className="rounded border border-white/10 bg-slate-900/55 px-2 py-1">
                  <span className="font-mono-tech text-[8.5px] text-cyan-300">[{l.time}]</span>{' '}
                  <span className="font-semibold text-white">{l.zoneLabel}:</span>{' '}
                  <span className="text-slate-300">{l.message}</span>
                </div>
              ))}
            </div>
          </div>

          <div className={PANEL_CLS}>
            <h2 className="mb-1.5 text-[10.5px] font-bold tracking-wider text-emerald-200 uppercase">
              EXECUTIVE OVERRIDE ACTIONS
            </h2>
            <div className="space-y-1">
              <ActionButton label="Approve All-Ops Allocation" onClick={approveAllOpsAllocation} isGuest={isGuest} tone="emerald" />
              <ActionButton label="Deploy Emergency Tug/Rake" onClick={deployEmergencyTugOrRake} isGuest={isGuest} tone="amber" />
              <ActionButton label="Inter-Sector Resource Balance" onClick={interSectorResourceBalance} isGuest={isGuest} tone="cyan" />
              <ActionButton label="Export Master Ops Audit" onClick={exportMasterOpsAudit} isGuest={false} tone="cyan" />
            </div>
          </div>

          {(userRole === 'MANAGER' || userRole === 'DOCK_OFFICER') && (
            <div className={PANEL_CLS}>
              <div className="mb-1.5 flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-[10.5px] font-bold tracking-wider text-cyan-200 uppercase">
                  <Sliders className="h-3.5 w-3.5" />
                  WHAT-IF SIMULATION SANDBOX
                </h2>
              </div>
              <div className="space-y-1">
                <WhatIfToggleRow
                  label="Simulate Vessel Surge (+2 ships)"
                  checked={whatIf.vesselSurge}
                  disabled={isGuest}
                  onToggle={() => toggleWhatIf('vesselSurge')}
                />
                <WhatIfToggleRow
                  label="STS-04 Maintenance Lock"
                  checked={whatIf.craneC04Maintenance}
                  disabled={isGuest}
                  onToggle={() => toggleWhatIf('craneC04Maintenance')}
                />
                {userRole === 'MANAGER' && (
                  <WhatIfToggleRow
                    label="Dispatch Mode: Rail Priority"
                    checked={whatIf.railPriority}
                    disabled={isGuest}
                    onToggle={() => toggleWhatIf('railPriority')}
                  />
                )}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={isGuest}
                  onClick={() => {
                    const isBig = vesselCount % 2 === 0;
                    spawnArrivingShip(isBig ? 'BIG' : 'SMALL', isBig ? 'General Dry' : 'General Customs LCL');
                  }}
                  className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-emerald-400/45 bg-emerald-500/20 px-2 py-1 text-[9.5px] font-bold text-emerald-200 transition hover:bg-emerald-500/35 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Plus className="h-3 w-3" />
                  Spawn Ship
                </button>
                <button
                  type="button"
                  onClick={() => setShowCompareModal(true)}
                  className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-cyan-400/45 bg-cyan-500/20 px-2 py-1 text-[9.5px] font-bold text-cyan-200 transition hover:bg-cyan-500/35"
                >
                  <Sparkles className="h-3 w-3" />
                  Compare AI
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* DOCK OFFICER RIGHT */}
      {activeZone === 'dock_station' && (
        <>
          <div className={PANEL_CLS}>
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Anchor className="h-3.5 w-3.5 text-cyan-400" />
                <h2 className="text-[10.5px] font-bold tracking-wider text-cyan-200 uppercase">
                  VESSEL ARRIVAL &amp; MOORING SCHEDULE
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                aria-label="Minimize right panel"
                className="hidden cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white lg:inline-flex"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mb-1 text-[9px] font-bold tracking-wider text-slate-400 uppercase">
              ANCHORED / APPROACHING
            </div>
            <div className="space-y-1.5 text-[9.5px]">
              {incomingVessels.map((v) => (
                <div key={v.id} className="rounded-lg border border-white/10 bg-slate-900/60 p-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">{v.name}</span>
                    <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[8.5px] font-bold text-cyan-200">
                      {v.status}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between text-slate-300">
                    <span>ETA {v.eta}</span>
                    <span>{v.queueLabel}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className={PANEL_CLS}>
            <h2 className="mb-1.5 text-[10.5px] font-bold tracking-wider text-emerald-200 uppercase">
              DOCK ACTIONS &amp; LOGS
            </h2>
            <div className="mb-2 flex items-start gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 p-1.5 text-[9.5px] text-amber-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>Wind-gust alert: QC-03 ({windGustKnots} kn). Monitor speed.</span>
            </div>
            <div className="space-y-1">
              <ActionButton label="Approve Mooring Request" onClick={approveMooringRequest} isGuest={isGuest} tone="emerald" />
              <ActionButton label="Reassign Cranes" onClick={reassignQuayCranes} isGuest={isGuest} tone="cyan" />
              <ActionButton label="Request Tug Assist" onClick={requestTugAssist} isGuest={isGuest} tone="amber" />
              <ActionButton label="Issue Departure Clearance" onClick={issueDepartureClearance} isGuest={isGuest} tone="cyan" />
            </div>
          </div>

          {(userRole === 'MANAGER' || userRole === 'DOCK_OFFICER') && (
            <div className={PANEL_CLS}>
              <div className="mb-1.5 flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-[10.5px] font-bold tracking-wider text-cyan-200 uppercase">
                  <Sliders className="h-3.5 w-3.5" />
                  WHAT-IF DOCK SANDBOX
                </h2>
              </div>
              <div className="space-y-1">
                <WhatIfToggleRow
                  label="Simulate Vessel Surge (+2 ships)"
                  checked={whatIf.vesselSurge}
                  disabled={isGuest}
                  onToggle={() => toggleWhatIf('vesselSurge')}
                />
                <WhatIfToggleRow
                  label="STS-04 Maintenance Lock"
                  checked={whatIf.craneC04Maintenance}
                  disabled={isGuest}
                  onToggle={() => toggleWhatIf('craneC04Maintenance')}
                />
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={isGuest}
                  onClick={() => {
                    const isBig = vesselCount % 2 === 0;
                    spawnArrivingShip(isBig ? 'BIG' : 'SMALL', isBig ? 'General Dry' : 'General Customs LCL');
                  }}
                  className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-emerald-400/45 bg-emerald-500/20 px-2 py-1 text-[9.5px] font-bold text-emerald-200 transition hover:bg-emerald-500/35 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Plus className="h-3 w-3" />
                  Spawn Ship
                </button>
                <button
                  type="button"
                  onClick={() => setShowCompareModal(true)}
                  className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-cyan-400/45 bg-cyan-500/20 px-2 py-1 text-[9.5px] font-bold text-cyan-200 transition hover:bg-cyan-500/35"
                >
                  <Sparkles className="h-3 w-3" />
                  Compare AI
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* TRANSPORT OFFICER RIGHT */}
      {activeZone === 'transport' && (
        <>
          <div className={PANEL_CLS}>
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Train className="h-3.5 w-3.5 text-emerald-400" />
                <h2 className="text-[10.5px] font-bold tracking-wider text-emerald-200 uppercase">
                  ICD RAIL TERMINAL (5 TRACKS)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                aria-label="Minimize right panel"
                className="hidden cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white lg:inline-flex"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-1.5 text-[9.5px]">
              {railTracks.map((tr) => (
                <div key={tr.id} className="rounded-lg border border-white/10 bg-slate-900/60 p-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">{tr.name}</span>
                    <span className="font-mono-tech text-emerald-300">
                      {tr.loadedTeu}/{tr.capacityTeu} TEU
                    </span>
                  </div>
                  <div className="mt-0.5 text-[9px] text-slate-300">{tr.status}</div>
                  {tr.alert && <div className="mt-0.5 text-[8.5px] text-amber-300">{tr.alert}</div>}
                </div>
              ))}
            </div>
          </div>

          <div className={PANEL_CLS}>
            <h2 className="mb-1.5 text-[10.5px] font-bold tracking-wider text-cyan-200 uppercase">
              TRANSPORTATION ACTIONS
            </h2>
            <div className="space-y-1">
              <ActionButton label="Clear Gate Lane 2 Bypass" onClick={clearGateLane2Bypass} isGuest={isGuest} tone="amber" />
              <ActionButton label="Dispatch Train-02" onClick={dispatchTrain02} isGuest={isGuest} tone="emerald" />
              <ActionButton label="Reroute Truck Fleet (WH-02)" onClick={rerouteTruckFleetWh02} isGuest={isGuest} tone="cyan" />
              <ActionButton label="Issue Rail Clearance" onClick={issueRailClearance} isGuest={isGuest} tone="cyan" />
            </div>
          </div>
        </>
      )}

      {/* OPEN YARD OFFICER RIGHT */}
      {activeZone === 'open_yard' && (
        <>
          <div className={PANEL_CLS}>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-[10.5px] font-bold tracking-wider text-cyan-200 uppercase">
                YARD EQUIPMENT &amp; MOVEMENTS
              </h2>
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                aria-label="Minimize right panel"
                className="hidden cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white lg:inline-flex"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-1 text-[9.5px]">
              {rtgGroups.map((g) => (
                <div
                  key={g.id}
                  className="flex items-center justify-between rounded-lg border border-white/10 bg-slate-900/60 px-2 py-1.5"
                >
                  <div>
                    <div className="font-bold text-white">
                      {g.label} · {g.blockName}
                    </div>
                    <div className="text-[8.5px] text-slate-400">{g.statusText}</div>
                  </div>
                  <span className="font-mono-tech font-bold text-cyan-300">
                    {g.onlineCount}/{g.totalCount}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className={PANEL_CLS}>
            <h2 className="mb-1.5 text-[10.5px] font-bold tracking-wider text-amber-200 uppercase">
              YARD CRITICAL ALERTS &amp; ACTIONS
            </h2>
            <div className="mb-2 space-y-1 text-[9px]">
              <div className="rounded border border-rose-400/35 bg-rose-500/15 px-2 py-1 text-rose-200">
                Dwell warning &gt;7 days at Block A-04 (Import high density).
              </div>
              <div className="rounded border border-amber-400/35 bg-amber-500/15 px-2 py-1 text-amber-200">
                Reefer Bay C-12 thermal watch ({reeferTempC.toFixed(1)}°C).
              </div>
            </div>
            <div className="space-y-1">
              <ActionButton label="Trigger Block Re-shuffling" onClick={triggerBlockReshuffling} isGuest={isGuest} tone="amber" />
              <ActionButton label="Allocate Yard Slot (BL-B)" onClick={allocateYardSlotBlockB} isGuest={isGuest} tone="emerald" />
              <ActionButton label="Reassign RTG to Block A" onClick={reassignRtgToBlockA} isGuest={isGuest} tone="cyan" />
              <ActionButton label="Export Yard Bay Report" onClick={exportYardBayReport} isGuest={false} tone="cyan" />
            </div>
          </div>
        </>
      )}

      {/* WAREHOUSE & CFS OFFICER RIGHT */}
      {activeZone === 'warehouse' && (
        <>
          <div className={PANEL_CLS}>
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <ClipboardList className="h-3.5 w-3.5 text-cyan-400" />
                <h2 className="text-[10.5px] font-bold tracking-wider text-cyan-200 uppercase">
                  INBOUND / OUTBOUND CARGO &amp; CFS
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                aria-label="Minimize right panel"
                className="hidden cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white lg:inline-flex"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mb-2 grid grid-cols-3 gap-1 text-center text-[9px]">
              <div className="rounded border border-white/10 bg-slate-900/60 p-1">
                <div className="text-slate-400">CFS Cap</div>
                <div className="font-mono-tech font-bold text-cyan-300">{cfsUtilizationPct}%</div>
              </div>
              <div className="rounded border border-white/10 bg-slate-900/60 p-1">
                <div className="text-slate-400">Put-Away</div>
                <div className="font-mono-tech font-bold text-white">{putAwayJobsCount}</div>
              </div>
              <div className="rounded border border-white/10 bg-slate-900/60 p-1">
                <div className="text-slate-400">Clearance</div>
                <div className="font-mono-tech font-bold text-amber-300">{pendingClearanceCount}</div>
              </div>
            </div>
            <div className="space-y-1 text-[9.5px]">
              {putAwayQueue.map((j) => (
                <div key={j.id} className="rounded-lg border border-white/10 bg-slate-900/60 p-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">{j.id}</span>
                    <span className="flex items-center gap-0.5 text-[8.5px] font-bold text-emerald-300">
                      <CheckCircle2 className="h-2.5 w-2.5" />
                      {j.status}
                    </span>
                  </div>
                  <div className="text-[9px] text-slate-300">
                    {j.cargo} · {j.route}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className={PANEL_CLS}>
            <h2 className="mb-1.5 text-[10.5px] font-bold tracking-wider text-emerald-200 uppercase">
              WAREHOUSE ACTIONS
            </h2>
            <div className="mb-2 flex items-start gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 p-1.5 text-[9.5px] text-amber-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>WH-03 Bay 4 forklift delay alert; 12 export trucks staged.</span>
            </div>
            <div className="space-y-1">
              <ActionButton label="Approve Put-Away Schedule" onClick={approvePutAwaySchedule} isGuest={isGuest} tone="emerald" />
              <ActionButton label="Allocate Bay Door" onClick={allocateBayDoor} isGuest={isGuest} tone="cyan" />
              <ActionButton label="Authorize Customs Seal Release" onClick={authorizeCustomsSealRelease} isGuest={isGuest} tone="cyan" />
              <ActionButton label="Emergency Hazmat Vent Protocol" onClick={triggerHazmatVentProtocol} isGuest={isGuest} tone="rose" />
            </div>
          </div>
        </>
      )}
    </div>
  );
});
