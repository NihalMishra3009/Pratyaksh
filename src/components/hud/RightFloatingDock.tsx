import React from 'react';
import { Sliders, Train, Warehouse } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { usePortStore } from '../../store/usePortStore';
import { liveTrainLocos } from '../three/step3/step3Sync';

function ToggleRow({
  label,
  checked,
  onToggle,
  accent = 'cyan',
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
  accent?: 'cyan' | 'amber';
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-slate-800/55 px-2 py-1 text-left transition hover:border-white/20"
    >
      <span className="text-[10px] font-medium text-slate-200">{label}</span>
      <span
        className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition ${
          checked ? (accent === 'amber' ? 'bg-amber-400' : 'bg-cyan-400') : 'bg-slate-600'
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

export const RightFloatingDock = React.memo(function RightFloatingDock() {
  const {
    fullView,
    blocks,
    warehouses,
    trains,
    railLoadedWagons,
    railTotalWagons,
    whatIf,
    selectedEntity,
    setSelectedEntity,
    flyToPose,
    dispatchTrain,
    toggleWhatIf,
  } = usePortStore(
    useShallow((s) => ({
      fullView: s.fullView,
      blocks: s.blocks,
      warehouses: s.warehouses,
      trains: s.trains,
      railLoadedWagons: s.railLoadedWagons,
      railTotalWagons: s.railTotalWagons,
      whatIf: s.whatIf,
      selectedEntity: s.selectedEntity,
      setSelectedEntity: s.setSelectedEntity,
      flyToPose: s.flyToPose,
      dispatchTrain: s.dispatchTrain,
      toggleWhatIf: s.toggleWhatIf,
    }))
  );

  const yardTotal = blocks.reduce((acc, b) => acc + b.totalCapacity, 0);
  const yardOccupied = blocks.reduce((acc, b) => acc + b.occupied, 0);
  const yardReserved = blocks.reduce((acc, b) => acc + (b.reservedInbound ?? 0), 0);
  const yardFree = Math.max(0, yardTotal - yardOccupied - yardReserved);
  const yardFreePct = Math.round((yardFree / Math.max(1, yardTotal)) * 100);
  const yardFullPct = Math.min(100, 100 - yardFreePct);
  const overflowingBlocks = blocks.filter((b) => b.overflowTo);

  return (
    <aside
      className={`fixed top-[58px] right-3 bottom-2 z-40 flex w-[276px] flex-col gap-1.5 overflow-y-auto hud-scroll pl-0.5 transition-all duration-300 ease-out ${
        fullView
          ? 'pointer-events-none translate-x-[310px] opacity-0'
          : 'pointer-events-auto translate-x-0 opacity-100'
      }`}
    >
      <section className="rounded-xl border border-white/15 bg-slate-900/74 p-2 text-slate-100 shadow-xl backdrop-blur-md">
        <div className="mb-1.5 flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-cyan-300 uppercase">
            <Warehouse className="h-3.5 w-3.5" />
            STORAGE FREE SPACE MONITOR
          </h2>
          <span className="font-mono-tech text-[9px] text-emerald-300">LIVE TEU</span>
        </div>

        <div
          onClick={() => setSelectedEntity({ kind: 'block', id: 'BLOCK-B' })}
          className="mb-1.5 cursor-pointer rounded-lg border border-cyan-400/25 bg-cyan-500/10 px-2 py-1.5 transition hover:border-cyan-400/50"
        >
          <div className="flex items-center justify-between text-[10px]">
            <span className="font-bold text-white">Yard & BMCT Blocks ({blocks.length})</span>
            <span className="font-mono-tech font-bold text-cyan-300">
              {yardFree} free ({yardFreePct}%)
            </span>
          </div>
          <div className="mt-0.5 flex items-center justify-between font-mono-tech text-[8.5px] text-slate-300">
            <span>Occ {yardOccupied} · Res {yardReserved} · Max {yardTotal}</span>
            <span>{yardFullPct}% Full</span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-cyan-400 transition-all duration-500"
              style={{ width: `${yardFullPct}%` }}
            />
          </div>
          {overflowingBlocks.length > 0 && (
            <div className="mt-1 font-mono-tech text-[8px] font-semibold text-amber-300">
              Overflow Active: {overflowingBlocks.map((b) => `${b.id}→${b.overflowTo}`).join(', ')}
            </div>
          )}
          <div className="mt-1.5 grid grid-cols-4 gap-1">
            {blocks.map((b) => {
              const eff = b.occupied + (b.reservedInbound ?? 0);
              const pct = Math.min(100, Math.round((eff / Math.max(1, b.totalCapacity)) * 100));
              const bFree = Math.max(0, b.totalCapacity - eff);
              const shortId = b.id.startsWith('BLOCK-')
                ? `BL-${b.id.slice(-1)}`
                : b.id.replace('BMCT-', 'BM-');
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    setSelectedEntity({ kind: 'block', id: b.id });
                    flyToPose({
                      position: [b.xCenter + 16, 18, b.zCenter + 22],
                      target: [b.xCenter, 2, b.zCenter],
                    });
                  }}
                  className="cursor-pointer rounded border border-white/10 bg-slate-900/75 px-1 py-0.5 text-center transition hover:border-cyan-400/60"
                >
                  <div className="truncate text-[7.5px] font-bold text-slate-200">{shortId}</div>
                  <div className="font-mono-tech text-[8px] font-semibold text-cyan-300">{bFree}f</div>
                  <div className="mt-0.5 h-0.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full ${pct >= 85 ? 'bg-amber-400' : 'bg-cyan-400'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1">
          {warehouses.map((wh) => {
            const res = wh.reservedInbound ?? 0;
            const eff = wh.occupied + res;
            const free = Math.max(0, wh.totalCapacity - eff);
            const freePct = Math.round((free / wh.totalCapacity) * 100);
            const occPct = Math.min(100, Math.round((eff / wh.totalCapacity) * 100));
            return (
              <button
                key={wh.id}
                type="button"
                onClick={() => {
                  setSelectedEntity({ kind: 'warehouse', id: wh.id });
                  flyToPose({
                    position: [wh.xCenter - 22, 13.5, wh.zCenter + 15],
                    target: [wh.xCenter - 1.0, 1.6, wh.zCenter],
                  });
                }}
                className="w-full cursor-pointer rounded-lg border border-white/10 bg-slate-800/55 px-2 py-1 text-left transition hover:border-white/25"
              >
                <div className="flex items-center justify-between text-[9.5px] leading-tight">
                  <span className="font-bold text-white">{wh.id}</span>
                  <span className="font-mono-tech font-semibold text-emerald-300">
                    {free} TEU free ({freePct}%)
                  </span>
                </div>
                <div className="flex items-center justify-between text-[8.5px] leading-tight text-slate-300">
                  <span>{wh.overflowTo ? `Overflow → ${wh.overflowTo}` : wh.cargoCategory}</span>
                  <span className="font-mono-tech text-slate-400">
                    {wh.occupied}{res > 0 ? `+${res}r` : ''}/{wh.totalCapacity} ({occPct}%)
                  </span>
                </div>
                <div className="mt-0.5 h-1 w-full overflow-hidden rounded-full bg-slate-900">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${occPct}%`, backgroundColor: occPct >= 85 ? '#f59e0b' : wh.color }}
                  />
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-1.5 rounded-lg border border-emerald-400/25 bg-emerald-500/10 p-1.5">
          <div className="mb-1 flex items-center justify-between text-[10px]">
            <span className="flex items-center gap-1 font-bold text-white">
              <Train className="h-3.5 w-3.5 text-emerald-300" />
              ICD RAIL TERMINAL (5 TRACKS)
            </span>
            <span className="font-mono-tech font-bold text-emerald-300">
              {railLoadedWagons}/{railTotalWagons} TEU
            </span>
          </div>

          <div className="space-y-1">
            {trains.map((tr) => {
              const free = tr.totalWagons - tr.loadedCount;
              const pct = Math.round((tr.loadedCount / tr.totalWagons) * 100);
              const isSel = selectedEntity?.kind === 'rail' && selectedEntity.id === tr.id;
              const barColor =
                tr.status === 'DEPARTING'
                  ? '#10b981'
                  : tr.status === 'TRACK CLEAR'
                    ? '#64748b'
                    : tr.status === 'NEAR FULL'
                      ? '#f59e0b'
                      : '#22d3ee';
              const badgeCls =
                tr.status === 'DEPARTING'
                  ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
                  : tr.status === 'TRACK CLEAR'
                    ? 'border-slate-400/35 bg-slate-700/40 text-slate-300'
                    : tr.status === 'NEAR FULL'
                      ? 'border-amber-400/40 bg-amber-500/20 text-amber-200'
                      : tr.status === 'ARRIVING'
                        ? 'border-cyan-400/40 bg-cyan-500/20 text-cyan-200'
                        : 'border-sky-400/40 bg-sky-500/20 text-sky-200';

              return (
                <div
                  key={tr.id}
                  className={`rounded-md border p-1 transition ${
                    isSel
                      ? 'border-cyan-400/60 bg-cyan-500/20'
                      : 'border-white/10 bg-slate-900/75 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEntity({ kind: 'rail', id: tr.id });
                        const lp = liveTrainLocos.get(tr.id);
                        if (lp) {
                          flyToPose({
                            position: [lp.x + 26, lp.y + 18, lp.z + 28],
                            target: [lp.x - 4, 1.5, lp.z - 12],
                          });
                        } else {
                          flyToPose({ position: [102, 24, 68], target: [70, 2, 14] });
                        }
                      }}
                      className="min-w-0 flex-1 cursor-pointer text-left"
                    >
                      <div className="flex items-center gap-1">
                        <span className="text-[9.5px] font-bold text-white">{tr.id}</span>
                        <span className="truncate text-[8.5px] text-slate-300">· {tr.destination}</span>
                      </div>
                      <div className="flex items-center gap-1.5 font-mono-tech text-[8.5px]">
                        <span className="text-slate-300">
                          {tr.loadedCount}/{tr.totalWagons} TEU
                        </span>
                        <span className="font-bold text-emerald-300">{free} Free</span>
                        <span className={`rounded border px-1 py-0 text-[7.5px] font-bold ${badgeCls}`}>
                          {tr.status}
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={tr.status === 'DEPARTING' || tr.status === 'ARRIVING' || tr.status === 'TRACK CLEAR'}
                      onClick={() => dispatchTrain(tr.id, true)}
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[8.5px] font-bold transition ${
                        tr.status === 'DEPARTING' || tr.status === 'ARRIVING' || tr.status === 'TRACK CLEAR'
                          ? 'cursor-not-allowed bg-slate-800 text-slate-500'
                          : 'cursor-pointer bg-emerald-400 text-slate-950 hover:bg-emerald-300'
                      }`}
                    >
                      Dispatch
                    </button>
                  </div>
                  <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-950">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${pct}%`, backgroundColor: barColor }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-white/15 bg-slate-900/74 p-2 text-slate-100 shadow-xl backdrop-blur-md">
        <div className="mb-1 flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-cyan-300 uppercase">
            <Sliders className="h-3.5 w-3.5" />
            WHAT-IF SIMULATION SANDBOX
          </h2>
        </div>

        <div className="space-y-1">
          <ToggleRow
            label="Simulate Vessel Surge (+2 ships)"
            checked={whatIf.vesselSurge}
            onToggle={() => toggleWhatIf('vesselSurge')}
            accent="amber"
          />
          <ToggleRow
            label="STS-04 Maintenance Lock"
            checked={whatIf.craneC04Maintenance}
            onToggle={() => toggleWhatIf('craneC04Maintenance')}
            accent="amber"
          />
          <ToggleRow
            label="Dispatch Mode: Rail Priority"
            checked={whatIf.railPriority}
            onToggle={() => toggleWhatIf('railPriority')}
          />
        </div>
      </section>
    </aside>
  );
});
