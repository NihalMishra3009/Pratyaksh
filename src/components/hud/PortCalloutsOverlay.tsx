import React from 'react';
import { useShallow } from 'zustand/react/shallow';
import { usePortStore } from '../../store/usePortStore';
import { registerCalloutDom } from '../three/PortCallouts3D';

export const PortCalloutsOverlay = React.memo(function PortCalloutsOverlay() {
  const {
    fullView,
    mobilePanel,
    showCallouts,
    showLabels,
    trains,
    vessels,
    blocks,
    warehouses,
    yardCongestion,
    railLoadedWagons,
    railTotalWagons,
    setSelectedEntity,
  } = usePortStore(
    useShallow((s) => ({
      fullView: s.fullView,
      mobilePanel: s.mobilePanel,
      showCallouts: s.layers.callouts,
      showLabels: s.layers.labels,
      trains: s.trains,
      vessels: s.vessels,
      blocks: s.blocks,
      warehouses: s.warehouses,
      yardCongestion: s.whatIf.yardCongestion,
      railLoadedWagons: s.railLoadedWagons,
      railTotalWagons: s.railTotalWagons,
      setSelectedEntity: s.setSelectedEntity,
    }))
  );

  const yardTotal = blocks.reduce((acc, b) => acc + b.totalCapacity, 0);
  const yardOccupiedRaw = blocks.reduce((acc, b) => acc + b.occupied, 0);
  const congestionAdjust = Math.round(((yardCongestion - 25) / 100) * yardTotal * 0.45);
  const yardOccupied = Math.max(40, Math.min(yardTotal, yardOccupiedRaw + congestionAdjust));
  const yardFreePct = Math.round(((yardTotal - yardOccupied) / yardTotal) * 100);

  const hidden = fullView || mobilePanel !== 'none' || (!showCallouts && !showLabels);
  const v1 = vessels.find((v) => v.dockId === 'DOCK-01');
  const v2 = vessels.find((v) => v.dockId === 'DOCK-02');
  const wh1 = warehouses.find((w) => w.id === 'WH-01')!;
  const wh2 = warehouses.find((w) => w.id === 'WH-02')!;

  const wh1FreePct = Math.round(((wh1.totalCapacity - wh1.occupied) / wh1.totalCapacity) * 100);
  const wh2FreePct = Math.round(((wh2.totalCapacity - wh2.occupied) / wh2.totalCapacity) * 100);

  return (
    <div
      className={`pointer-events-none fixed inset-0 z-10 overflow-hidden transition-opacity duration-200 ${
        hidden ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* 4 Multi-Track Train Telemetry Badges (Toggleable via Labels) */}
      {trains.map((tr) => {
        const free = tr.totalWagons - tr.loadedCount;
        const dotColor =
          tr.status === 'DEPARTING'
            ? 'bg-emerald-500'
            : tr.status === 'NEAR FULL'
              ? 'bg-amber-400'
              : tr.status === 'ARRIVING'
                ? 'bg-cyan-400'
                : 'bg-sky-500';
        return (
          <button
            key={tr.id}
            type="button"
            ref={(el) => registerCalloutDom(tr.id, el)}
            onClick={() => setSelectedEntity({ kind: 'rail', id: tr.id })}
            style={{ opacity: 0, willChange: 'transform, opacity' }}
            className="absolute top-0 left-0 cursor-pointer whitespace-nowrap rounded-lg border border-white/75 bg-white/92 px-2 py-0.5 text-[10px] font-bold text-slate-900 shadow-lg hover:bg-white"
          >
            <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${dotColor}`} />
            {tr.id} ·{' '}
            <span className="font-mono-tech">
              {tr.loadedCount}/{tr.totalWagons} TEU · {free} FREE
            </span>
          </button>
        );
      })}

      <button
        type="button"
        ref={(el) => registerCalloutDom('dock01', el)}
        onClick={() => setSelectedEntity({ kind: 'dock', id: 'DOCK-01' })}
        style={{ opacity: 0, willChange: 'transform, opacity' }}
        className="absolute top-0 left-0 cursor-pointer whitespace-nowrap rounded-lg border border-white/65 bg-white/92 px-2.5 py-1 text-[10.5px] font-semibold text-slate-900 shadow-lg hover:bg-white"
      >
        <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-emerald-500" />
        DOCK-01 · {v1 ? `${Math.round(v1.unloadedPct)}%` : 'FREE'}
      </button>

      <button
        type="button"
        ref={(el) => registerCalloutDom('dock02', el)}
        onClick={() => setSelectedEntity({ kind: 'dock', id: 'DOCK-02' })}
        style={{ opacity: 0, willChange: 'transform, opacity' }}
        className="absolute top-0 left-0 cursor-pointer whitespace-nowrap rounded-lg border border-white/65 bg-white/92 px-2.5 py-1 text-[10.5px] font-semibold text-slate-900 shadow-lg hover:bg-white"
      >
        <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-sky-500" />
        DOCK-02 · {v2 ? `${Math.round(v2.unloadedPct)}%` : 'FREE'}
      </button>

      <button
        type="button"
        ref={(el) => registerCalloutDom('openYard', el)}
        onClick={() => setSelectedEntity({ kind: 'block', id: 'BLOCK-B' })}
        style={{ opacity: 0, willChange: 'transform, opacity' }}
        className="absolute top-0 left-0 cursor-pointer whitespace-nowrap rounded-lg border border-white/65 bg-white/92 px-2.5 py-1 text-[10.5px] font-semibold text-slate-900 shadow-lg hover:bg-white"
      >
        <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-cyan-500" />
        OPEN YARD · <span className="font-mono-tech font-bold">{yardFreePct}% FREE</span>
      </button>

      <button
        type="button"
        ref={(el) => registerCalloutDom('wh01', el)}
        onClick={() => setSelectedEntity({ kind: 'warehouse', id: 'WH-01' })}
        style={{ opacity: 0, willChange: 'transform, opacity' }}
        className="absolute top-0 left-0 cursor-pointer whitespace-nowrap rounded-lg border border-white/65 bg-white/92 px-2.5 py-1 text-[10.5px] font-semibold text-slate-900 shadow-lg hover:bg-white"
      >
        <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-sky-400" />
        WH-01 · <span className="font-mono-tech font-bold">{wh1FreePct}% FREE</span>
      </button>

      <button
        type="button"
        ref={(el) => registerCalloutDom('wh02', el)}
        onClick={() => setSelectedEntity({ kind: 'warehouse', id: 'WH-02' })}
        style={{ opacity: 0, willChange: 'transform, opacity' }}
        className="absolute top-0 left-0 cursor-pointer whitespace-nowrap rounded-lg border border-white/65 bg-white/92 px-2.5 py-1 text-[10.5px] font-semibold text-slate-900 shadow-lg hover:bg-white"
      >
        <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-violet-400" />
        WH-02 · <span className="font-mono-tech font-bold">{wh2FreePct}% FREE</span>
      </button>

      <button
        type="button"
        ref={(el) => registerCalloutDom('rail', el)}
        onClick={() => setSelectedEntity({ kind: 'rail', id: 'RAIL-01' })}
        style={{ opacity: 0, willChange: 'transform, opacity' }}
        className="absolute top-0 left-0 cursor-pointer whitespace-nowrap rounded-lg border border-white/65 bg-white/92 px-2.5 py-1 text-[10.5px] font-semibold text-slate-900 shadow-lg hover:bg-white"
      >
        <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-emerald-500" />
        RAIL · <span className="font-mono-tech font-bold">{railLoadedWagons}/{railTotalWagons}</span>
      </button>
    </div>
  );
});
