import React, { useEffect, useState } from 'react';
import { Activity, Box, ChevronDown, CloudRain, GitCompare, Globe2, Moon, Plus, Ship, Sun } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { ShipFinderQuotaPopover } from './ShipFinderQuotaPopover';
import {
  CATEGORY_COLORS,
  usePortStore,
  type CargoCategory,
  type ShipSizeClass,
} from '../../store/usePortStore';
import {
  IMD_BADGE_STYLES,
  WEATHER_MODE_ORDER,
  WEATHER_PRESETS,
} from '../../simulation/weatherConfig';
import { getStoredSession } from '../../utils/session';

const CATEGORIES: CargoCategory[] = [
  'General Dry',
  'Reefer / Cold-Chain',
  'High-Value Electronics',
  'Export / Import CFS',
  'Hazardous / Chemical',
  'General Customs LCL',
  'Inland Rail Express',
];

function formatSeconds(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s.toString().padStart(2, '0')}s`;
}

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
    <div className="flex items-center gap-1 font-mono-tech text-slate-200" title="India Standard Time (UTC+5:30)">
      <Activity className="h-3.5 w-3.5 text-cyan-400" />
      <span>{istTime} IST</span>
    </div>
  );
});

export const TopCommandBar = React.memo(function TopCommandBar({
  onReturnHome,
}: {
  onReturnHome?: () => void;
}) {
  const activeSession = getStoredSession();
  const {
    docks,
    blocks,
    warehouses,
    avgTurnaroundSec,
    railLoadedWagons,
    railTotalWagons,
    fleetSummary,
    nightMode,
    setNightMode,
    weatherMode,
    setWeatherMode,
    weatherAffectsOps,
    setWeatherAffectsOps,
    spawnArrivingShip,
    setShowCompareModal,
    setIndiaMapOpen,
    portInfo,
    shipfinderMode,
  } = usePortStore(
    useShallow((s) => ({
      docks: s.docks,
      blocks: s.blocks,
      warehouses: s.warehouses,
      avgTurnaroundSec: s.avgTurnaroundSec,
      railLoadedWagons: s.railLoadedWagons,
      railTotalWagons: s.railTotalWagons,
      fleetSummary: s.fleetSummary,
      nightMode: s.nightMode,
      setNightMode: s.setNightMode,
      weatherMode: s.weatherMode,
      setWeatherMode: s.setWeatherMode,
      weatherAffectsOps: s.weatherAffectsOps,
      setWeatherAffectsOps: s.setWeatherAffectsOps,
      spawnArrivingShip: s.spawnArrivingShip,
      setShowCompareModal: s.setShowCompareModal,
      setIndiaMapOpen: s.setIndiaMapOpen,
      portInfo: s.shipfinder.portInfo,
      shipfinderMode: s.shipfinder.mode,
    }))
  );

  const [spawnOpen, setSpawnOpen] = useState(false);
  const [weatherOpen, setWeatherOpen] = useState(false);
  const [spawnSize, setSpawnSize] = useState<ShipSizeClass>('BIG');
  const [spawnCat, setSpawnCat] = useState<CargoCategory>('Export / Import CFS');

  const curWeather = WEATHER_PRESETS[weatherMode];
  const imdDotCls =
    curWeather.imdAlert === 'RED'
      ? 'bg-rose-500 animate-pulse'
      : curWeather.imdAlert === 'ORANGE'
        ? 'bg-orange-400'
        : curWeather.imdAlert === 'YELLOW'
          ? 'bg-amber-400'
          : 'bg-emerald-400';

  const yardTotal = blocks.reduce((acc, b) => acc + b.totalCapacity, 0);
  const yardOccupied = blocks.reduce((acc, b) => acc + b.occupied + (b.reservedInbound ?? 0), 0);
  const yardFree = Math.max(0, yardTotal - yardOccupied);
  const yardFreePct = Math.round((yardFree / Math.max(1, yardTotal)) * 100);

  const whTotal = warehouses.reduce((acc, w) => acc + w.totalCapacity, 0);
  const whOccupied = warehouses.reduce((acc, w) => acc + w.occupied + (w.reservedInbound ?? 0), 0);
  const whFree = Math.max(0, whTotal - whOccupied);
  const whFreePct = Math.round((whFree / Math.max(1, whTotal)) * 100);

  const docksOccupied = docks.filter((d) => d.assignedVesselId !== null).length;
  const bigOcc = docks.filter((d) => d.sizeClass === 'BIG' && d.assignedVesselId).length;
  const smallOcc = docks.filter((d) => d.sizeClass === 'SMALL' && d.assignedVesselId).length;

  return (
    <header className="pointer-events-auto fixed top-2 right-3 left-3 z-50 flex h-[46px] items-center justify-between gap-2 rounded-xl border border-white/12 bg-slate-950/82 px-3 text-slate-100 shadow-2xl backdrop-blur-md">
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={onReturnHome}
          title={
            activeSession
              ? `Role: ${activeSession.role} (${activeSession.email}) · Return to Home`
              : 'Return to Home'
          }
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-cyan-400/40 bg-cyan-500/20 text-cyan-300 shadow-inner transition hover:border-cyan-300/70 hover:bg-cyan-500/30"
        >
          <Box className="h-4.5 w-4.5" />
        </button>
        <div className="leading-tight">
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <span className="text-sm font-extrabold tracking-wide text-white">PRATYAKSH</span>
            <span className="rounded border border-cyan-400/30 bg-cyan-500/20 px-1.5 py-0.5 font-mono-tech text-[10px] font-bold text-cyan-300">
              AI/ML
            </span>
            <span className="hidden items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[9.5px] font-semibold text-emerald-300 sm:inline-flex">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
              <span className="hidden 2xl:inline">Simulated Live Ops</span>
              <span className="2xl:hidden">Live Ops</span>
            </span>
          </div>
          <p
            className="whitespace-nowrap text-[9px] font-semibold tracking-wider text-slate-300/90 uppercase"
            title={`${portInfo.portName} · UN/LOCODE ${portInfo.unlocode} · ${portInfo.country} · ${shipfinderMode === 'live' ? 'Live ShipFinder Sync' : 'Cached ShipFinder Snapshot'
              }${portInfo.timezone ? ` · ${portInfo.timezone}` : ''}`}
          >
            JNPA GIS DIGITAL TWIN · {portInfo.lat.toFixed(2)}°N{' '}
            {portInfo.lon.toFixed(2)}°E
            <span className="hidden 2xl:inline">
              {' '}· {portInfo.unlocode} · {portInfo.country} ({portInfo.countryCode}) · {portInfo.portName}
            </span>

          </p>
        </div>
      </div>

      <div className="flex shrink-0 flex-nowrap items-center gap-1.5 text-[11px] xl:gap-2">
        <div className="hidden items-center gap-2 whitespace-nowrap lg:flex xl:gap-2.5">
          <div className="border-r border-white/10 pr-2 xl:pr-2.5">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">Docks (Big/Small)</div>
            <div className="font-mono-tech font-bold text-white">
              {docksOccupied}/{docks.length}{' '}
              <span className="text-[10px] font-normal text-cyan-300">({bigOcc}B/{smallOcc}S)</span>
            </div>
          </div>

          <div className="border-r border-white/10 pr-2 xl:pr-2.5">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">Open Yard Free</div>
            <div className="font-mono-tech font-bold text-cyan-300">
              {yardFree} TEU <span className="text-[10px] text-slate-400">({yardFreePct}%)</span>
            </div>
          </div>

          <div className="border-r border-white/10 pr-2 xl:pr-2.5">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">Warehouses Free</div>
            <div className="font-mono-tech font-bold text-sky-300">
              {whFree} TEU <span className="text-[10px] text-slate-400">({whFreePct}%)</span>
            </div>
          </div>

          <div className="border-r border-white/10 pr-2 xl:pr-2.5">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">Rail (5 Tracks)</div>
            <div className="font-mono-tech font-bold text-emerald-300">
              {railLoadedWagons}/{railTotalWagons} TEU
            </div>
          </div>

          <div className="border-r border-white/10 pr-2 xl:pr-2.5">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">Trucks / Cranes</div>
            <div className="font-mono-tech font-bold text-cyan-200">
              Active: {fleetSummary.activeTrucks}/{fleetSummary.totalTrucks} · Idle: {fleetSummary.idleTrucks}{' '}
              <span className="text-emerald-300">({fleetSummary.activeCranes}/{fleetSummary.totalCranes} STS)</span>
            </div>
          </div>

          <div className="hidden border-r border-white/10 pr-2.5 2xl:block">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">Avg Turnaround</div>
            <div className="font-mono-tech font-bold text-emerald-300">{formatSeconds(avgTurnaroundSec)}</div>
          </div>

          <LiveClock />
        </div>

        <ShipFinderQuotaPopover />

        <button
          type="button"
          onClick={() => setNightMode(!nightMode)}
          title="Toggle Coastal Day / Night Operations Mode"
          className={`inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1 text-[10.5px] font-semibold transition xl:px-2.5 ${nightMode
              ? 'border-indigo-400/50 bg-indigo-500/25 text-indigo-200 hover:bg-indigo-500/40'
              : 'border-amber-400/40 bg-amber-500/20 text-amber-200 hover:bg-amber-500/35'
            }`}
        >
          {nightMode ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          {nightMode ? 'Night' : 'Day'}
        </button>

        {/* Indian / Konkan Seasonal Weather Selector */}
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => {
              setWeatherOpen((v) => !v);
              setSpawnOpen(false);
            }}
            title="Select India / JNPA Seasonal Weather Preset"
            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/20 bg-slate-800/80 px-2 py-1 text-[10.5px] font-semibold text-slate-100 transition hover:border-cyan-400/45 hover:bg-slate-800 xl:px-2.5"
          >
            <span className={`h-2 w-2 shrink-0 rounded-full ${imdDotCls}`} />
            <span>{curWeather.icon} {curWeather.shortLabel}</span>
            <ChevronDown className="h-3 w-3 text-slate-400" />
          </button>

          {weatherOpen && (
            <div className="pointer-events-auto absolute right-0 z-50 mt-1.5 w-80 rounded-xl border border-white/20 bg-slate-900/95 p-2.5 text-slate-100 shadow-2xl backdrop-blur-xl">
              <div className="mb-2 flex items-center justify-between border-b border-white/10 pb-1.5">
                <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-cyan-300 uppercase">
                  <CloudRain className="h-3.5 w-3.5" />
                  JNPA / Konkan Weather Presets
                </div>
                <span className={`rounded border px-1.5 py-0.5 font-mono-tech text-[8.5px] font-bold ${IMD_BADGE_STYLES[curWeather.imdAlert]}`}>
                  IMD {curWeather.imdAlert}
                </span>
              </div>

              <div className="space-y-1">
                {WEATHER_MODE_ORDER.map((modeId) => {
                  const p = WEATHER_PRESETS[modeId];
                  const active = weatherMode === modeId;
                  return (
                    <button
                      key={modeId}
                      type="button"
                      onClick={() => {
                        setWeatherMode(modeId);
                        setWeatherOpen(false);
                      }}
                      className={`w-full cursor-pointer rounded-lg border px-2 py-1.5 text-left transition ${active
                          ? 'border-cyan-400/60 bg-cyan-500/20'
                          : 'border-white/10 bg-slate-800/55 hover:border-white/25'
                        }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[10px]">
                        <span className="font-bold text-white">
                          {p.icon} {p.label}
                        </span>
                        <span className={`rounded border px-1 py-0 font-mono-tech text-[8px] font-bold ${IMD_BADGE_STYLES[p.imdAlert]}`}>
                          {p.imdAlert}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between font-mono-tech text-[8.5px] text-slate-300">
                        <span>{p.season}</span>
                        <span>
                          {p.tempC}°C · {p.humidityPct}% · {p.windKnots}kn · {p.rainMmHr}mm/h · {p.visibilityKm}km
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-2 border-t border-white/10 pt-2">
                <button
                  type="button"
                  onClick={() => setWeatherAffectsOps(!weatherAffectsOps)}
                  className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-slate-800/70 px-2.5 py-1.5 text-left text-[10px] hover:border-white/25"
                >
                  <div>
                    <div className="font-semibold text-white">Weather Affects Port Ops</div>
                    <div className="text-[8.5px] text-slate-400">Monsoon slowdown & cyclone crane hold</div>
                  </div>
                  <span
                    className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition ${weatherAffectsOps ? 'bg-cyan-400' : 'bg-slate-600'
                      }`}
                  >
                    <span
                      className={`inline-block h-3 w-3 transform rounded-full bg-slate-950 transition ${weatherAffectsOps ? 'translate-x-3.5' : 'translate-x-0.5'
                        }`}
                    />
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setIndiaMapOpen(true)}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-sky-400/40 bg-sky-500/20 px-2 py-1 text-[10.5px] font-semibold text-sky-200 transition hover:bg-sky-500/35 xl:px-2.5"
        >
          <Globe2 className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">🇮🇳 India Map</span>
          <span className="xl:hidden">🇮🇳 India</span>
        </button>

        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setSpawnOpen((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-2 py-1 text-[10.5px] font-semibold text-emerald-200 transition hover:bg-emerald-500/35 xl:px-2.5"
          >
            <Plus className="h-3.5 w-3.5" />
            Spawn Ship
            <ChevronDown className="h-3 w-3" />
          </button>

          {spawnOpen && (
            <div className="absolute right-0 mt-1.5 w-64 rounded-xl border border-white/20 bg-slate-900/95 p-3 text-slate-100 shadow-2xl">
              <div className="mb-2 flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-emerald-300 uppercase">
                <Ship className="h-3.5 w-3.5" />
                Spawn Arriving Vessel
              </div>

              <div className="mb-2 grid grid-cols-2 gap-1.5">
                {(['BIG', 'SMALL'] as ShipSizeClass[]).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setSpawnSize(sz)}
                    className={`cursor-pointer rounded-md border py-1 text-[10.5px] font-bold transition ${spawnSize === sz
                        ? 'border-cyan-400 bg-cyan-500/25 text-white'
                        : 'border-white/10 bg-slate-800/70 text-slate-300'
                      }`}
                  >
                    {sz} ({sz === 'BIG' ? 'Mother' : 'Feeder'})
                  </button>
                ))}
              </div>

              <label
                htmlFor="spawn-cargo-category"
                className="mb-1 block text-[9.5px] font-semibold text-slate-400 uppercase"
              >
                Cargo Category
              </label>
              <select
                id="spawn-cargo-category"
                name="spawn-cargo-category"
                value={spawnCat}
                onChange={(e) => setSpawnCat(e.target.value as CargoCategory)}
                className="mb-2.5 w-full rounded-lg border border-white/15 bg-slate-800 px-2 py-1.5 text-[11px] text-white outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  spawnArrivingShip(spawnSize, spawnCat);
                  setSpawnOpen(false);
                }}
                className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-emerald-400 px-3 py-1.5 text-[11px] font-bold text-slate-950 transition hover:bg-emerald-300"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: CATEGORY_COLORS[spawnCat] }}
                />
                Add to Harbor Queue
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setShowCompareModal(true)}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-cyan-400/40 bg-cyan-500/20 px-2 py-1 text-[10.5px] font-semibold text-cyan-200 transition hover:bg-cyan-500/35 xl:px-2.5"
        >
          <GitCompare className="h-3.5 w-3.5" />
          Compare: Manual vs AI
        </button>
      </div>
    </header>
  );
});
