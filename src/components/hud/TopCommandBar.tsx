import React, { useEffect, useState } from 'react';
import { Activity, Box, ChevronDown, GitCompare, Globe2, Moon, Plus, Ship, Sun } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import {
  CATEGORY_COLORS,
  usePortStore,
  type CargoCategory,
  type ShipSizeClass,
} from '../../store/usePortStore';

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

const LiveClock = React.memo(function LiveClock() {
  const [utcTime, setUtcTime] = useState(() => new Date().toISOString().slice(11, 19));

  useEffect(() => {
    const id = setInterval(() => {
      setUtcTime(new Date().toISOString().slice(11, 19));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="flex items-center gap-1 font-mono-tech text-slate-200">
      <Activity className="h-3.5 w-3.5 text-cyan-400" />
      <span>{utcTime} UTC</span>
    </div>
  );
});

export const TopCommandBar = React.memo(function TopCommandBar() {
  const {
    docks,
    blocks,
    warehouses,
    yardCongestion,
    avgTurnaroundSec,
    railLoadedWagons,
    railTotalWagons,
    nightMode,
    setNightMode,
    spawnArrivingShip,
    setShowCompareModal,
    setIndiaMapOpen,
  } = usePortStore(
    useShallow((s) => ({
      docks: s.docks,
      blocks: s.blocks,
      warehouses: s.warehouses,
      yardCongestion: s.whatIf.yardCongestion,
      avgTurnaroundSec: s.avgTurnaroundSec,
      railLoadedWagons: s.railLoadedWagons,
      railTotalWagons: s.railTotalWagons,
      nightMode: s.nightMode,
      setNightMode: s.setNightMode,
      spawnArrivingShip: s.spawnArrivingShip,
      setShowCompareModal: s.setShowCompareModal,
      setIndiaMapOpen: s.setIndiaMapOpen,
    }))
  );

  const [spawnOpen, setSpawnOpen] = useState(false);
  const [spawnSize, setSpawnSize] = useState<ShipSizeClass>('BIG');
  const [spawnCat, setSpawnCat] = useState<CargoCategory>('Export / Import CFS');

  const yardTotal = blocks.reduce((acc, b) => acc + b.totalCapacity, 0);
  const yardOccupiedRaw = blocks.reduce((acc, b) => acc + b.occupied, 0);
  const congestionAdjust = Math.round(((yardCongestion - 25) / 100) * yardTotal * 0.45);
  const yardOccupied = Math.max(40, Math.min(yardTotal, yardOccupiedRaw + congestionAdjust));
  const yardFree = yardTotal - yardOccupied;
  const yardFreePct = Math.round((yardFree / yardTotal) * 100);

  const whTotal = warehouses.reduce((acc, w) => acc + w.totalCapacity, 0);
  const whOccupied = warehouses.reduce((acc, w) => acc + w.occupied, 0);
  const whFree = whTotal - whOccupied;
  const whFreePct = Math.round((whFree / whTotal) * 100);

  const docksOccupied = docks.filter((d) => d.assignedVesselId !== null).length;
  const bigOcc = docks.filter((d) => d.sizeClass === 'BIG' && d.assignedVesselId).length;
  const smallOcc = docks.filter((d) => d.sizeClass === 'SMALL' && d.assignedVesselId).length;

  return (
    <header className="pointer-events-auto fixed top-2 right-3 left-3 z-50 flex h-[46px] items-center justify-between gap-2 rounded-xl border border-white/12 bg-slate-950/82 px-3 text-slate-100 shadow-2xl backdrop-blur-md">
      <div className="flex shrink-0 items-center gap-2">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-cyan-400/40 bg-cyan-500/20 text-cyan-300 shadow-inner">
          <Box className="h-4.5 w-4.5" />
        </div>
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
          <p className="whitespace-nowrap text-[9px] font-semibold tracking-wider text-slate-300/90 uppercase">
            PREDICTIVE AI/ML DIGITAL TWIN · 18.95°N 72.95°E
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
            <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">Rail (4 Tracks)</div>
            <div className="font-mono-tech font-bold text-emerald-300">
              {railLoadedWagons}/{railTotalWagons} TEU
            </div>
          </div>

          <div className="hidden border-r border-white/10 pr-2.5 2xl:block">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">Avg Turnaround</div>
            <div className="font-mono-tech font-bold text-emerald-300">{formatSeconds(avgTurnaroundSec)}</div>
          </div>

          <LiveClock />
        </div>

        <button
          type="button"
          onClick={() => setNightMode(!nightMode)}
          title="Toggle Coastal Day / Night Operations Mode"
          className={`inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1 text-[10.5px] font-semibold transition xl:px-2.5 ${
            nightMode
              ? 'border-indigo-400/50 bg-indigo-500/25 text-indigo-200 hover:bg-indigo-500/40'
              : 'border-amber-400/40 bg-amber-500/20 text-amber-200 hover:bg-amber-500/35'
          }`}
        >
          {nightMode ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          {nightMode ? '🌙 Night' : '☀️ Day'}
        </button>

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
                    className={`cursor-pointer rounded-md border py-1 text-[10.5px] font-bold transition ${
                      spawnSize === sz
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
