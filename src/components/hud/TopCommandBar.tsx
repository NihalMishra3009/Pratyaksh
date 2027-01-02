import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Bell,
  ChevronDown,
  CloudRain,
  LogOut,
  Moon,
  Plus,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { HelmIcon } from '../brand/PratyakshLogo';
import { usePortStore } from '../../store/usePortStore';
import { usePortOpsStore } from '../../store/usePortOpsStore';
import {
  IMD_BADGE_STYLES,
  WEATHER_MODE_ORDER,
  WEATHER_PRESETS,
} from '../../simulation/weatherConfig';
import { getRoleViewConfig } from '../../config/roleViews';
import { getRoleDefinition } from '../../utils/authRoles';
import { clearSession, getStoredSession } from '../../utils/session';
import { stopSpeaking } from '../../utils/voiceAgent';

function getIstClockString(): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date());
  } catch {
    return new Date(Date.now() + 19800000).toISOString().slice(11, 19);
  }
}

const LiveClock = React.memo(function LiveClock() {
  const [istTime, setIstTime] = useState(() => getIstClockString());

  useEffect(() => {
    const id = setInterval(() => {
      setIstTime(getIstClockString());
    }, 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div
      className="hidden items-center gap-1 font-mono-tech text-[10px] text-slate-300 xl:flex"
      title="India Standard Time (UTC+5:30)"
    >
      <Activity className="h-3 w-3 text-cyan-400" />
      <span>{istTime} IST</span>
    </div>
  );
});

interface KpiItem {
  label: string;
  value: string;
  sub?: string;
  tone?: string;
}

export const TopCommandBar = React.memo(function TopCommandBar({
  onReturnHome,
  onSignOut,
}: {
  onReturnHome?: () => void;
  onSignOut?: () => void;
}) {
  const activeSession = getStoredSession();
  const [notifOpen, setNotifOpen] = useState(false);
  const [weatherOpen, setWeatherOpen] = useState(false);

  const {
    nightMode,
    setNightMode,
    weatherMode,
    setWeatherMode,
    weatherAffectsOps,
    setWeatherAffectsOps,
    userRole,
    vesselCount,
    spawnArrivingShip,
    setShowCompareModal,
  } = usePortStore(
    useShallow((s) => ({
      nightMode: s.nightMode,
      setNightMode: s.setNightMode,
      weatherMode: s.weatherMode,
      setWeatherMode: s.setWeatherMode,
      weatherAffectsOps: s.weatherAffectsOps,
      setWeatherAffectsOps: s.setWeatherAffectsOps,
      userRole: s.userRole,
      vesselCount: s.vessels.length,
      spawnArrivingShip: s.spawnArrivingShip,
      setShowCompareModal: s.setShowCompareModal,
    }))
  );
  const activeWeather = WEATHER_PRESETS[weatherMode];

  const {
    sessionRole,
    activeZone,
    isGuest,
    returnToGmOverview,
    berths,
    quayCranes,
    inboundTotalCount,
    tugs,
    windGustKnots,
    yardBlocks,
    yardTotalCapacityTeu,
    yardDwellAvgDays,
    rtgGroups,
    reeferTempC,
    activeTrucksTotal,
    gateInPerHr,
    gateOutPerHr,
    gateTurnaroundMin,
    tasQueueCount,
    railTracks,
    warehouses,
    cfsUtilizationPct,
    pendingClearanceCount,
    putAwayJobsCount,
    avgTurnaroundHours,
    actionLogs,
  } = usePortOpsStore(
    useShallow((s) => ({
      sessionRole: s.sessionRole,
      activeZone: s.activeZone,
      isGuest: s.isGuest,
      returnToGmOverview: s.returnToGmOverview,
      berths: s.berths,
      quayCranes: s.quayCranes,
      inboundTotalCount: s.inboundTotalCount,
      tugs: s.tugs,
      windGustKnots: s.windGustKnots,
      yardBlocks: s.yardBlocks,
      yardTotalCapacityTeu: s.yardTotalCapacityTeu,
      yardDwellAvgDays: s.yardDwellAvgDays,
      rtgGroups: s.rtgGroups,
      reeferTempC: s.reeferTempC,
      activeTrucksTotal: s.activeTrucksTotal,
      gateInPerHr: s.gateInPerHr,
      gateOutPerHr: s.gateOutPerHr,
      gateTurnaroundMin: s.gateTurnaroundMin,
      tasQueueCount: s.tasQueueCount,
      railTracks: s.railTracks,
      warehouses: s.warehouses,
      cfsUtilizationPct: s.cfsUtilizationPct,
      pendingClearanceCount: s.pendingClearanceCount,
      putAwayJobsCount: s.putAwayJobsCount,
      avgTurnaroundHours: s.avgTurnaroundHours,
      actionLogs: s.actionLogs,
    }))
  );

  const roleDef = getRoleDefinition(sessionRole);
  const viewConfig = getRoleViewConfig(activeZone);
  const canUseDockWhatIf =
    (userRole === 'MANAGER' || userRole === 'DOCK_OFFICER') &&
    (activeZone === 'manager' || activeZone === 'dock_station');
  const officerName = activeSession?.officerName ?? roleDef.officerName;
  const officialId = activeSession?.officialId ?? roleDef.officialId;
  const initials = officerName
    .split(/\s+/)
    .filter((w) => /^[A-Za-z]/.test(w))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

  const zoneAlerts = useMemo(
    () =>
      actionLogs.filter((l) =>
        activeZone === 'manager' ? true : l.zone === activeZone
      ),
    [actionLogs, activeZone]
  );

  const kpis: KpiItem[] = useMemo(() => {
    const activeBerths = berths.filter((b) => b.status !== 'FREE').length;
    const totalBerths = berths.length;
    const operationalCranes = quayCranes.filter((q) => q.status === 'Operational').length;
    const craneUtPct = Math.round(
      quayCranes.reduce((acc, q) => acc + q.utilizationPct, 0) /
        Math.max(1, quayCranes.filter((q) => q.status === 'Operational').length)
    );
    const activeTugs = tugs.filter((t) => t.status === 'Active').length;
    const yardUsed = yardBlocks.reduce((acc, b) => acc + b.usedTeu, 0);
    const yardFree = Math.max(0, yardTotalCapacityTeu - yardUsed);
    const yardOccPct = Math.round((yardUsed / Math.max(1, yardTotalCapacityTeu)) * 100);
    const rtgOnline = rtgGroups.reduce((acc, g) => acc + g.onlineCount, 0);
    const rtgTotal = rtgGroups.reduce((acc, g) => acc + g.totalCount, 0);
    const railOccupied = railTracks.filter((r) => r.occupied).length;
    const whDoorsUsed = warehouses.reduce((acc, w) => acc + w.baysOccupied, 0);
    const whDoorsTotal = warehouses.reduce((acc, w) => acc + w.baysTotal, 0);
    const whAvgPct = Math.round(
      warehouses.reduce((acc, w) => acc + w.utilizationPct, 0) / Math.max(1, warehouses.length)
    );

    switch (activeZone) {
      case 'dock_station':
        return [
          { label: 'Active Berths', value: `${activeBerths}/${totalBerths}`, tone: 'text-white' },
          { label: 'Quay Cranes UT', value: `${craneUtPct}%`, sub: `${operationalCranes}/${quayCranes.length} Online`, tone: 'text-cyan-300' },
          { label: 'Incoming Vessels', value: `${inboundTotalCount}`, sub: 'Queued', tone: 'text-sky-300' },
          { label: 'Tugs Active', value: `${activeTugs}/${tugs.length}`, tone: 'text-emerald-300' },
          { label: 'Wind Gust', value: `${windGustKnots} kn`, sub: 'QC-03 Watch', tone: 'text-amber-300' },
        ];
      case 'transport':
        return [
          { label: 'Active Trucks', value: `${activeTrucksTotal}`, tone: 'text-white' },
          { label: 'Gate In', value: `${gateInPerHr}/hr`, tone: 'text-cyan-300' },
          { label: 'Gate Out', value: `${gateOutPerHr}/hr`, tone: 'text-sky-300' },
          { label: 'Turnaround', value: `${gateTurnaroundMin} min`, sub: 'Optimal', tone: 'text-emerald-300' },
          { label: 'TAS Queue', value: `${tasQueueCount}`, sub: 'Staging A', tone: 'text-amber-300' },
          { label: 'ICD Rail', value: `${railOccupied}/${railTracks.length}`, tone: 'text-emerald-300' },
        ];
      case 'open_yard':
        return [
          { label: 'Yard Occupancy', value: `${yardOccPct}%`, tone: 'text-white' },
          { label: 'Used / Cap', value: `${yardUsed.toLocaleString()}/${yardTotalCapacityTeu.toLocaleString()}`, sub: 'TEU', tone: 'text-cyan-300' },
          { label: 'Free Slots', value: `${yardFree.toLocaleString()}`, sub: 'TEU', tone: 'text-emerald-300' },
          { label: 'RTG Online', value: `${rtgOnline}/${rtgTotal}`, tone: 'text-sky-300' },
          { label: 'Avg Dwell', value: `${yardDwellAvgDays} d`, tone: 'text-amber-300' },
          { label: 'Reefer Temp', value: `${reeferTempC.toFixed(1)}°C`, tone: 'text-cyan-200' },
        ];
      case 'warehouse':
        return [
          { label: 'Warehouses', value: `${warehouses.length}/5`, sub: `${whAvgPct}% Avg`, tone: 'text-white' },
          { label: 'CFS Cap', value: `${cfsUtilizationPct}%`, tone: 'text-cyan-300' },
          { label: 'Dock Doors', value: `${whDoorsUsed}/${whDoorsTotal}`, tone: 'text-emerald-300' },
          { label: 'Put-Away Jobs', value: `${putAwayJobsCount}`, tone: 'text-sky-300' },
          { label: 'Pending Clearance', value: `${pendingClearanceCount}`, tone: 'text-amber-300' },
        ];
      case 'manager':
      default:
        return [
          { label: 'Active Berths', value: `${activeBerths}/${totalBerths}`, tone: 'text-white' },
          { label: 'Yard Occ', value: `${yardOccPct}%`, sub: `${yardFree.toLocaleString()} Free`, tone: 'text-cyan-300' },
          { label: 'Active Trucks', value: `${activeTrucksTotal}`, tone: 'text-sky-300' },
          { label: 'ICD Rail', value: `${railOccupied}/${railTracks.length}`, tone: 'text-emerald-300' },
          { label: 'Warehouses', value: `${warehouses.length}/5`, sub: `${whAvgPct}%`, tone: 'text-cyan-200' },
          { label: 'Avg Turnaround', value: `${avgTurnaroundHours}h`, tone: 'text-emerald-300' },
        ];
    }
  }, [
    activeZone,
    berths,
    quayCranes,
    inboundTotalCount,
    tugs,
    windGustKnots,
    yardBlocks,
    yardTotalCapacityTeu,
    yardDwellAvgDays,
    rtgGroups,
    reeferTempC,
    activeTrucksTotal,
    gateInPerHr,
    gateOutPerHr,
    gateTurnaroundMin,
    tasQueueCount,
    railTracks,
    warehouses,
    cfsUtilizationPct,
    pendingClearanceCount,
    putAwayJobsCount,
    avgTurnaroundHours,
  ]);

  return (
    <header className="pointer-events-auto relative z-50 flex w-full shrink-0 flex-col gap-1 rounded-xl border border-white/12 bg-slate-950/88 px-2.5 py-1.5 text-slate-100 shadow-2xl backdrop-blur-md">
      {/* Row 1: Brand + Role Pill + Official ID | Notifications + Officer Profile + Sign Out */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              stopSpeaking();
              onReturnHome?.();
            }}
            title="Return to Landing Page"
            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#F25A1C]/40 bg-[#F25A1C]/10 transition hover:border-[#F25A1C]/80 hover:bg-[#F25A1C]/20"
          >
            <HelmIcon className="h-5 w-5" />
          </button>

          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span className="text-[13px] font-extrabold tracking-wide text-white">PRATYAKSH</span>
            <span className="rounded-full border border-[#F25A1C]/45 bg-[#F25A1C]/15 px-2 py-0.5 text-[9.5px] font-bold tracking-wider text-[#FF9B6B] uppercase">
              {viewConfig.badge}
            </span>
            {isGuest && (
              <span className="rounded-full border border-amber-400/45 bg-amber-500/15 px-2 py-0.5 text-[9.5px] font-bold tracking-wider text-amber-200 uppercase">
                Guest Preview
              </span>
            )}
            <span className="hidden text-[10px] font-medium text-slate-400 md:inline">
              {officialId} · {roleDef.shiftLine}
            </span>

            {sessionRole === 'manager' && activeZone !== 'manager' && (
              <button
                type="button"
                onClick={returnToGmOverview}
                className="ml-1 inline-flex cursor-pointer items-center gap-1 rounded-full border border-cyan-400/50 bg-cyan-500/20 px-2.5 py-0.5 text-[10px] font-bold text-cyan-200 transition hover:bg-cyan-500/35"
              >
                <ArrowLeft className="h-3 w-3" />
                Back to GM Overview
              </button>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <LiveClock />

          {/* Notification Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              aria-label="Zone Notifications"
              className="relative inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 transition hover:border-cyan-400/50 hover:text-white"
            >
              <Bell className="h-3.5 w-3.5" />
              {zoneAlerts.length > 0 && (
                <span className="absolute -top-1 -right-1 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[#F25A1C] px-1 text-[8.5px] font-bold text-white">
                  {Math.min(9, zoneAlerts.length)}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute top-full right-0 z-50 mt-1.5 w-72 rounded-xl border border-white/15 bg-slate-950/95 p-2.5 shadow-2xl backdrop-blur-md">
                <div className="mb-1.5 flex items-center justify-between border-b border-white/10 pb-1">
                  <span className="text-[10px] font-bold tracking-wider text-cyan-300 uppercase">
                    {viewConfig.zoneTitle} Alerts
                  </span>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="cursor-pointer text-[10px] text-slate-400 hover:text-white"
                  >
                    Close
                  </button>
                </div>
                <div className="max-h-48 space-y-1.5 overflow-y-auto hud-scroll">
                  {zoneAlerts.slice(0, 5).map((log) => (
                    <div key={log.id} className="rounded-lg border border-white/10 bg-slate-900/70 p-1.5 text-[10px]">
                      <div className="flex items-center justify-between text-[9px] text-slate-400">
                        <span className="font-semibold text-cyan-300">{log.zoneLabel}</span>
                        <span className="font-mono-tech">{log.time}</span>
                      </div>
                      <p className="mt-0.5 text-slate-200">{log.message}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Officer Profile */}
          <div className="hidden items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2 py-0.5 sm:flex">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#F25A1C]/25 text-[9.5px] font-bold text-[#FF9B6B]">
              {initials || 'OP'}
            </span>
            <span className="max-w-[170px] truncate text-[10px] font-semibold text-slate-200">
              {officerName}
            </span>
          </div>

          {/* Sign Out */}
          <button
            type="button"
            onClick={() => {
              stopSpeaking();
              clearSession();
              onSignOut?.();
            }}
            aria-label="Sign Out"
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2 py-1 text-[10px] font-semibold text-slate-200 transition hover:border-[#F25A1C]/70 hover:bg-[#F25A1C]/15 hover:text-[#F25A1C]"
          >
            <LogOut className="h-3 w-3" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Row 2: Role-Filtered KPI Strip + Day/Night & Sim: Live Ops */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
          {kpis.map((k, idx) => (
            <div
              key={k.label}
              className={`flex items-baseline gap-1.5 ${
                idx < kpis.length - 1 ? 'border-r border-white/10 pr-3' : ''
              }`}
            >
              <span className="text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                {k.label}
              </span>
              <span className={`font-mono-tech text-[11px] font-bold ${k.tone ?? 'text-white'}`}>
                {k.value}
              </span>
              {k.sub && (
                <span className="hidden font-mono-tech text-[9.5px] text-slate-400 md:inline">
                  ({k.sub})
                </span>
              )}
            </div>
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {canUseDockWhatIf && (
            <>
              <button
                type="button"
                disabled={isGuest}
                onClick={() => {
                  const isBig = vesselCount % 2 === 0;
                  spawnArrivingShip(isBig ? 'BIG' : 'SMALL', isBig ? 'General Dry' : 'General Customs LCL');
                }}
                title={isGuest ? 'Read-only guest preview' : 'Spawn arriving vessel in Elephanta Channel'}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-400/45 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-200 transition hover:bg-emerald-500/35 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus className="h-3 w-3" />
                <span>Spawn Ship</span>
              </button>
              <button
                type="button"
                onClick={() => setShowCompareModal(true)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-cyan-400/45 bg-cyan-500/20 px-2 py-0.5 text-[10px] font-bold text-cyan-200 transition hover:bg-cyan-500/35"
              >
                <Sparkles className="h-3 w-3" />
                <span className="hidden sm:inline">Compare: Manual vs AI</span>
                <span className="sm:hidden">Compare</span>
              </button>
            </>
          )}
          {/* Weather Mode Selector (All Roles) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setWeatherOpen((v) => !v)}
              title={activeWeather.imdBulletin}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-semibold transition ${IMD_BADGE_STYLES[activeWeather.imdAlert]}`}
            >
              <CloudRain className="h-3 w-3 shrink-0" />
              <span>{activeWeather.shortLabel}</span>
              <span className="hidden font-mono-tech text-[9px] opacity-85 sm:inline">
                {activeWeather.windKnots}kn
              </span>
              <ChevronDown className="h-2.5 w-2.5 opacity-80" />
            </button>

            {weatherOpen && (
              <div className="absolute top-full right-0 z-50 mt-1.5 w-72 rounded-xl border border-white/15 bg-slate-950/95 p-2 shadow-2xl backdrop-blur-md">
                <div className="mb-1.5 flex items-center justify-between border-b border-white/10 pb-1">
                  <span className="text-[10px] font-bold tracking-wider text-cyan-300 uppercase">
                    IMD Weather Conditions
                  </span>
                  <button
                    type="button"
                    onClick={() => setWeatherAffectsOps(!weatherAffectsOps)}
                    className={`cursor-pointer rounded border px-1.5 py-0.5 text-[8.5px] font-bold transition ${
                      weatherAffectsOps
                        ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                        : 'border-white/15 bg-white/5 text-slate-300'
                    }`}
                  >
                    Ops Impact: {weatherAffectsOps ? 'ON' : 'Visual'}
                  </button>
                </div>
                <div className="space-y-1">
                  {WEATHER_MODE_ORDER.map((mode) => {
                    const p = WEATHER_PRESETS[mode];
                    const selected = weatherMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          setWeatherMode(mode);
                          setWeatherOpen(false);
                        }}
                        className={`flex w-full cursor-pointer items-center justify-between rounded-lg border px-2 py-1 text-left transition ${
                          selected
                            ? 'border-cyan-400/65 bg-cyan-500/20 text-white'
                            : 'border-white/10 bg-slate-900/65 text-slate-200 hover:border-cyan-400/35 hover:bg-slate-900'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[10px] font-bold">
                            <span>{p.icon}</span>
                            <span className="truncate">{p.label}</span>
                          </div>
                          <div className="text-[8.5px] text-slate-400">
                            {p.windKnots} kn · {p.rainMmHr} mm/h · Vis {p.visibilityKm} km
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded border px-1 py-0.5 font-mono-tech text-[7.5px] font-bold ${IMD_BADGE_STYLES[p.imdAlert]}`}
                        >
                          {p.shortLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setNightMode(!nightMode)}
            aria-label={nightMode ? 'Switch to Day Mode' : 'Switch to Night Mode'}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-semibold transition ${
              nightMode
                ? 'border-indigo-400/50 bg-indigo-500/25 text-indigo-200 hover:bg-indigo-500/40'
                : 'border-amber-400/40 bg-amber-500/20 text-amber-200 hover:bg-amber-500/35'
            }`}
          >
            {nightMode ? <Moon className="h-3 w-3" /> : <Sun className="h-3 w-3" />}
            <span>{nightMode ? 'Night' : 'Day'}</span>
          </button>

          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[9.5px] font-semibold text-emerald-300">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
            Sim: Live Ops
          </span>
        </div>
      </div>
    </header>
  );
});
