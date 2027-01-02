import React from 'react';
import { useShallow } from 'zustand/react/shallow';
import { usePortStore } from '../../store/usePortStore';
import { usePortOpsStore } from '../../store/usePortOpsStore';
import { registerCalloutDom } from '../three/PortCallouts3D';

export const PortCalloutsOverlay = React.memo(function PortCalloutsOverlay() {
  const {
    fullView,
    mobilePanel,
    showCallouts,
    showLabels,
    setSelectedEntity,
  } = usePortStore(
    useShallow((s) => ({
      fullView: s.fullView,
      mobilePanel: s.mobilePanel,
      showCallouts: s.layers.callouts,
      showLabels: s.layers.labels,
      setSelectedEntity: s.setSelectedEntity,
    }))
  );

  const {
    berths,
    quayCranes,
    yardBlocks,
    yardTotalCapacityTeu,
    warehouses,
    railTracks,
    northGateLanes,
    southGateRatePerHr,
  } = usePortOpsStore(
    useShallow((s) => ({
      berths: s.berths,
      quayCranes: s.quayCranes,
      yardBlocks: s.yardBlocks,
      yardTotalCapacityTeu: s.yardTotalCapacityTeu,
      warehouses: s.warehouses,
      railTracks: s.railTracks,
      northGateLanes: s.northGateLanes,
      southGateRatePerHr: s.southGateRatePerHr,
    }))
  );

  const yardUsed = yardBlocks.reduce((acc, b) => acc + b.usedTeu, 0);
  const yardFreePct = Math.max(0, Math.round(((yardTotalCapacityTeu - yardUsed) / Math.max(1, yardTotalCapacityTeu)) * 100));
  const railOccupiedCount = railTracks.filter((t) => t.occupied).length;
  const hidden = fullView || mobilePanel !== 'none' || (!showCallouts && !showLabels);

  const b1 = berths[0];
  const b2 = berths[1];
  const b3 = berths[2];
  const b4 = berths[3];

  const whColors = ['bg-sky-400', 'bg-violet-400', 'bg-blue-400', 'bg-amber-400', 'bg-teal-400'];

  return (
    <div
      className={`pointer-events-none fixed inset-0 z-10 overflow-hidden transition-opacity duration-200 ${
        hidden ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* Multi-Track Train Telemetry Badges */}
      {railTracks.slice(0, 4).map((tr) => {
        const free = Math.max(0, tr.capacityTeu - tr.loadedTeu);
        const dotColor =
          tr.status === 'Ready for Departure'
            ? 'bg-emerald-500'
            : tr.status === 'Loading'
              ? 'bg-sky-500'
              : tr.status === 'Arrived Inbound'
                ? 'bg-amber-400'
                : 'bg-cyan-400';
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
              {tr.loadedTeu}/{tr.capacityTeu} TEU · {free} FREE
            </span>
          </button>
        );
      })}

      {/* Berths 01–04 */}
      {[
        { refId: 'dock01', dockId: 'DOCK-01', berth: b1, dot: 'bg-emerald-500' },
        { refId: 'dock02', dockId: 'DOCK-02', berth: b2, dot: 'bg-sky-500' },
        { refId: 'dock03', dockId: 'DOCK-03', berth: b3, dot: 'bg-amber-500' },
        { refId: 'dock04', dockId: 'DOCK-04', berth: b4, dot: 'bg-cyan-500' },
      ].map(({ refId, dockId, berth, dot }) => (
        <button
          key={refId}
          type="button"
          ref={(el) => registerCalloutDom(refId, el)}
          onClick={() => setSelectedEntity({ kind: 'dock', id: dockId })}
          style={{ opacity: 0, willChange: 'transform, opacity' }}
          className="absolute top-0 left-0 cursor-pointer whitespace-nowrap rounded-lg border border-white/70 bg-white/92 px-2 py-0.5 text-[10px] font-bold text-slate-900 shadow-lg hover:bg-white"
        >
          <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${dot}`} />
          {berth.label.toUpperCase()} - {berth.vesselName ? `${berth.vesselName} (${berth.progressPct}%)` : '0%'}
        </button>
      ))}

      {/* Quay Cranes QC-01..QC-03 */}
      {quayCranes.slice(0, 3).map((qc) => (
        <button
          key={qc.id}
          type="button"
          ref={(el) => registerCalloutDom(qc.id.toLowerCase().replace('-', ''), el)}
          style={{ opacity: 0, willChange: 'transform, opacity' }}
          className="absolute top-0 left-0 cursor-pointer whitespace-nowrap rounded-lg border border-cyan-400/50 bg-slate-950/90 px-2 py-0.5 text-[10px] font-bold text-cyan-200 shadow-lg"
        >
          <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-cyan-400" />
          {qc.id} - {qc.utilizationPct}%
        </button>
      ))}

      {/* Open Yard & Blocks A-D */}
      <button
        type="button"
        ref={(el) => registerCalloutDom('openYard', el)}
        onClick={() => setSelectedEntity({ kind: 'block', id: 'BLOCK-B' })}
        style={{ opacity: 0, willChange: 'transform, opacity' }}
        className="absolute top-0 left-0 cursor-pointer whitespace-nowrap rounded-lg border border-white/70 bg-white/92 px-2 py-0.5 text-[10px] font-bold text-slate-900 shadow-lg hover:bg-white"
      >
        <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-cyan-500" />
        OPEN YARD · <span className="font-mono-tech font-bold">{yardFreePct}% FREE</span>
      </button>

      {[
        { refId: 'blockA', block: yardBlocks[0], dot: 'bg-rose-500' },
        { refId: 'blockB', block: yardBlocks[1], dot: 'bg-emerald-500' },
        { refId: 'blockC', block: yardBlocks[2], dot: 'bg-sky-500' },
        { refId: 'blockD', block: yardBlocks[3], dot: 'bg-amber-500' },
      ].map(({ refId, block, dot }) => (
        <button
          key={refId}
          type="button"
          ref={(el) => registerCalloutDom(refId, el)}
          onClick={() => setSelectedEntity({ kind: 'block', id: block.id })}
          style={{ opacity: 0, willChange: 'transform, opacity' }}
          className="absolute top-0 left-0 cursor-pointer whitespace-nowrap rounded-lg border border-white/70 bg-white/92 px-2 py-0.5 text-[10px] font-bold text-slate-900 shadow-lg hover:bg-white"
        >
          <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${dot}`} />
          {block.name.split(' ')[0]} {block.name.split(' ')[1]} · {block.utilizationPct}%
        </button>
      ))}

      {/* Unique WH-01 to WH-05 Pins */}
      {warehouses.map((wh, idx) => (
        <button
          key={wh.id}
          type="button"
          ref={(el) => registerCalloutDom(wh.id.toLowerCase().replace('-', ''), el)}
          onClick={() => setSelectedEntity({ kind: 'warehouse', id: wh.id })}
          style={{ opacity: 0, willChange: 'transform, opacity' }}
          className="absolute top-0 left-0 cursor-pointer whitespace-nowrap rounded-lg border border-white/70 bg-white/92 px-2 py-0.5 text-[10px] font-bold text-slate-900 shadow-lg hover:bg-white"
        >
          <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${whColors[idx] ?? 'bg-sky-400'}`} />
          {wh.id} · <span className="font-mono-tech font-bold">{wh.utilizationPct}% USED</span>
        </button>
      ))}

      {/* Rail & Gate Pins */}
      <button
        type="button"
        ref={(el) => registerCalloutDom('rail', el)}
        onClick={() => setSelectedEntity({ kind: 'rail', id: 'RAIL-01' })}
        style={{ opacity: 0, willChange: 'transform, opacity' }}
        className="absolute top-0 left-0 cursor-pointer whitespace-nowrap rounded-lg border border-white/70 bg-white/92 px-2 py-0.5 text-[10px] font-bold text-slate-900 shadow-lg hover:bg-white"
      >
        <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-emerald-500" />
        ICD RAIL · <span className="font-mono-tech font-bold">{railOccupiedCount}/5 TRACKS</span>
      </button>

      <button
        type="button"
        ref={(el) => registerCalloutDom('gateNorth', el)}
        style={{ opacity: 0, willChange: 'transform, opacity' }}
        className="absolute top-0 left-0 cursor-pointer whitespace-nowrap rounded-lg border border-white/70 bg-white/92 px-2 py-0.5 text-[10px] font-bold text-slate-900 shadow-lg"
      >
        <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-amber-500" />
        NORTH GATE · {northGateLanes.reduce((a, l) => a + l.ratePerHr, 0)}/hr
      </button>

      <button
        type="button"
        ref={(el) => registerCalloutDom('gateSouth', el)}
        style={{ opacity: 0, willChange: 'transform, opacity' }}
        className="absolute top-0 left-0 cursor-pointer whitespace-nowrap rounded-lg border border-white/70 bg-white/92 px-2 py-0.5 text-[10px] font-bold text-slate-900 shadow-lg"
      >
        <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-emerald-500" />
        SOUTH GATE · {southGateRatePerHr}/hr
      </button>
    </div>
  );
});
