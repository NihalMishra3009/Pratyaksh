import React from 'react';
import { Ship } from 'lucide-react';
import { usePortStore } from '../../store/usePortStore';
import { getShipProgress } from '../../simulation/containerLedger';
import { EXTRA_SHIPS_INFO, liveVesselPoses } from '../three/step3/Step3Ships';

export const ShipHoverTooltip = React.memo(function ShipHoverTooltip() {
  const hovered = usePortStore((s) => s.hoveredShip);
  const vessels = usePortStore((s) => s.vessels);

  if (!hovered) return null;

  const storeShip = vessels.find((v) => v.id === hovered.shipId);
  const extra = EXTRA_SHIPS_INFO[hovered.shipId];
  if (!storeShip && !extra) return null;

  const prog = getShipProgress(hovered.shipId);
  const pose = liveVesselPoses.get(hovered.shipId);

  const name = storeShip?.name ?? extra!.name;
  const sizeClass = storeShip?.sizeClass ?? extra!.sizeClass;
  const berthLabel = storeShip?.berthLabel ?? extra!.berthLabel;
  const cargoCategory = storeShip?.cargoCategory ?? extra!.cargoCategory;

  let statusLabel = 'UNLOADING';
  let statusTone = 'bg-cyan-500/20 text-cyan-300 border-cyan-400/40';
  if (storeShip?.status === 'DEPARTING' || pose?.navState === 'DEPARTING' || pose?.navState === 'UNDOCKING') {
    statusLabel = prog.isFull ? 'FULL — DEPARTING' : 'SAILING TO OCEAN';
    statusTone = 'bg-amber-500/25 text-amber-300 border-amber-400/40';
  } else if (storeShip?.status === 'ARRIVING' || pose?.navState === 'APPROACHING' || pose?.navState === 'ALIGNING') {
    statusLabel = 'APPROACHING';
    statusTone = 'bg-sky-500/20 text-sky-300 border-sky-400/40';
  } else if (prog.isFull) {
    statusLabel = 'FULL — DEPARTING';
    statusTone = 'bg-rose-500/25 text-rose-300 border-rose-400/40';
  } else if (prog.exportLoaded > 0 && (storeShip?.dockId === 'DOCK-03' || storeShip?.dockId === 'DOCK-02')) {
    statusLabel = 'LOADING';
    statusTone = 'bg-emerald-500/25 text-emerald-300 border-emerald-400/40';
  }

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  const left = Math.min(vw - 290, Math.max(12, hovered.x + 18));
  const top = Math.min(vh - 165, Math.max(12, hovered.y - 16));

  return (
    <div
      style={{ left, top }}
      className="pointer-events-none fixed z-50 hidden w-[272px] rounded-xl border border-cyan-400/35 bg-slate-950/92 p-3 text-slate-100 shadow-2xl backdrop-blur-md md:block"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Ship className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
          <span className="text-[11px] font-bold tracking-wide text-white">{name}</span>
        </div>
        <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-bold text-cyan-200">{sizeClass}</span>
      </div>

      <div className="mt-1 flex items-center justify-between text-[9.5px] text-slate-300">
        <span>{berthLabel}</span>
        <span className={`rounded border px-1.5 py-0.2 text-[8.5px] font-bold tracking-wider ${statusTone}`}>
          {statusLabel}
        </span>
      </div>

      <div className="mt-2.5">
        <div className="mb-1 flex items-center justify-between text-[10px]">
          <span className="font-semibold text-slate-300">Deck Capacity</span>
          <span className="font-mono-tech font-bold text-white">
            {prog.currentOnDeck} / {prog.maxDeckTEU} TEU ({prog.capacityPct}%)
          </span>
        </div>

        {/* Interactive-style shaded capacity slider bar 0% -> 100% */}
        <div className="relative h-2.5 w-full overflow-hidden rounded-full border border-white/15 bg-slate-900">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${prog.capacityPct}%`,
              background: 'linear-gradient(90deg, #10b981 0%, #06b6d4 45%, #f59e0b 78%, #ef4444 100%)',
            }}
          />
          <div
            className="absolute top-1/2 h-3 w-1.5 -translate-y-1/2 rounded-sm bg-white shadow"
            style={{ left: `calc(${Math.max(2, Math.min(98, prog.capacityPct))}% - 3px)` }}
          />
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-1.5 text-[9px] text-slate-400">
        <span>{cargoCategory}</span>
        <span className="font-mono-tech text-slate-300">
          Imp left: {prog.remainingImport} · Exp: {prog.exportLoaded}/{prog.exportTarget}
        </span>
      </div>
    </div>
  );
});
