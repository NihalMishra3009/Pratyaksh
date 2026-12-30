import React from 'react';
import { Sliders, Train, Warehouse, X } from 'lucide-react';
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
      className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-[rgba(186,222,250,0.14)] bg-[rgba(8,20,34,0.26)] px-2 py-1 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] transition hover:border-[rgba(186,222,250,0.30)] hover:bg-[rgba(14,32,54,0.42)]"
    >
      <span className="text-[10px] font-medium text-slate-100">{label}</span>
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
    mobilePanel,
    setMobilePanel,
    nightMode,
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
      mobilePanel: s.mobilePanel,
      setMobilePanel: s.setMobilePanel,
      nightMode: s.nightMode,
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

  const outerPanelCls = nightMode
    ? 'hud-glass-text rounded-xl border border-[rgba(186,222,250,0.16)] bg-[rgba(5,12,22,0.48)] p-2 text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_8px_24px_rgba(2,6,23,0.38)] backdrop-blur-[6px]'
    : 'hud-glass-text rounded-xl border border-[rgba(186,222,250,0.16)] bg-[rgba(6,15,26,0.36)] p-2 text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_8px_24px_rgba(2,6,23,0.28)] backdrop-blur-[6px]';

  const mobileOpen = mobilePanel === 'storage' && !fullView;

  return (
    <aside
      className={`fixed z-40 flex flex-col gap-1.5 overflow-y-auto hud-scroll rounded-xl bg-slate-950/88 p-1.5 backdrop-blur-md transition-all duration-300 ease-out lg:top-[58px] lg:right-3 lg:bottom-[48px] lg:left-auto lg:max-h-none lg:w-[276px] lg:rounded-none lg:bg-transparent lg:p-0 lg:pl-0.5 lg:backdrop-blur-none ${
        fullView
          ? 'pointer-events-none translate-y-6 opacity-0 lg:translate-y-0 lg:translate-x-[310px]'
          : mobileOpen
            ? 'pointer-events-auto right-2 bottom-[62px] left-2 max-h-[62dvh] translate-y-0 opacity-100 sm:left-auto sm:right-3 sm:w-[340px]'
            : 'pointer-events-none right-2 bottom-[62px] left-2 max-h-[62dvh] translate-y-6 opacity-0 lg:pointer-events-auto lg:translate-y-0 lg:opacity-100'
      }`}
    >
      <div className="flex items-center justify-between rounded-xl border border-white/15 bg-slate-950/92 px-3 py-1.5 lg:hidden">
        <span className="text-[10.5px] font-bold tracking-wider text-cyan-200 uppercase">
          Storage, Rail & Sandbox
        </span>
        <button
          type="button"
          onClick={() => setMobilePanel('none')}
          aria-label="Close storage panel"
          className="cursor-pointer rounded p-1 text-slate-300 hover:bg-white/10 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <section className={outerPanelCls}>
        <div className="mb-1.5 flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-cyan-200 uppercase">
            <Warehouse className="h-3.5 w-3.5" />
            STORAGE FREE SPACE MONITOR
          </h2>
          <span className="font-mono-tech text-[9px] font-semibold text-emerald-200">LIVE TEU</span>
        </div>

        <div
          onClick={() => setSelectedEntity({ kind: 'block', id: 'BLOCK-B' })}
          className="mb-1.5 cursor-pointer rounded-lg border border-[rgba(186,222,250,0.16)] bg-[rgba(8,20,34,0.28)] px-2 py-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition hover:border-cyan-300/50 hover:bg-[rgba(14,32,54,0.42)]"
        >
          <div className="flex items-center justify-between text-[10px]">
            <span className="font-bold text-white">Yard & BMCT Blocks ({blocks.length})</span>
            <span className="font-mono-tech font-bold text-cyan-200">
              {yardFree} free ({yardFreePct}%)
            </span>
          </div>
          <div className="mt-0.5 flex items-center justify-between font-mono-tech text-[8.5px] text-slate-100">
            <span>Occ {yardOccupied} · Res {yardReserved} · Max {yardTotal}</span>
            <span>{yardFullPct}% Full</span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-900/75">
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
                  className="cursor-pointer rounded border border-[rgba(186,222,250,0.14)] bg-[rgba(8,20,34,0.26)] px-1 py-0.5 text-center transition hover:border-cyan-400/60 hover:bg-[rgba(14,32,54,0.46)]"
                >
                  <div className="truncate text-[7.5px] font-bold text-slate-100">{shortId}</div>
                  <div className="font-mono-tech text-[8px] font-semibold text-cyan-300">{bFree}f</div>
                  <div className="mt-0.5 h-0.5 w-full overflow-hidden rounded-full bg-slate-900/75">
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
                className="w-full cursor-pointer rounded-lg border border-[rgba(186,222,250,0.14)] bg-[rgba(8,20,34,0.26)] px-2 py-1 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] transition hover:border-[rgba(186,222,250,0.32)] hover:bg-[rgba(14,32,54,0.42)]"
              >
                <div className="flex items-center justify-between text-[9.5px] leading-tight">
                  <span className="font-bold text-white">{wh.id}</span>
                  <span className="font-mono-tech font-semibold text-emerald-200">
                    {free} TEU free ({freePct}%)
                  </span>
                </div>
                <div className="flex items-center justify-between text-[8.5px] leading-tight text-slate-100">
                  <span>{wh.overflowTo ? `Overflow → ${wh.overflowTo}` : wh.cargoCategory}</span>
                  <span className="font-mono-tech text-slate-200">
                    {wh.occupied}{res > 0 ? `+${res}r` : ''}/{wh.totalCapacity} ({occPct}%)
                  </span>
                </div>
                <div className="mt-0.5 h-1 w-full overflow-hidden rounded-full bg-slate-900/75">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${occPct}%`, backgroundColor: occPct >= 85 ? '#f59e0b' : wh.color }}
                  />
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-1.5 rounded-lg border border-emerald-400/20 bg-[rgba(8,22,30,0.26)] p-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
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
                  ? 'border-emerald-400/45 bg-emerald-500/25 text-emerald-100'
                  : tr.status === 'TRACK CLEAR'
                    ? 'border-slate-400/35 bg-slate-700/45 text-slate-200'
                    : tr.status === 'NEAR FULL'
                      ? 'border-amber-400/45 bg-amber-500/25 text-amber-100'
                      : tr.status === 'ARRIVING'
                        ? 'border-cyan-400/45 bg-cyan-500/25 text-cyan-100'
                        : 'border-sky-400/45 bg-sky-500/25 text-sky-100';

              return (
                <div
                  key={tr.id}
                  className={`rounded-md border p-1 transition ${
                    isSel
                      ? 'border-cyan-400/70 bg-cyan-500/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]'
                      : 'border-[rgba(186,222,250,0.14)] bg-[rgba(8,20,34,0.26)] hover:border-[rgba(186,222,250,0.32)] hover:bg-[rgba(14,32,54,0.42)]'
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
                        <span className="truncate text-[8.5px] text-slate-200">· {tr.destination}</span>
                      </div>
                      <div className="flex items-center gap-1.5 font-mono-tech text-[8.5px]">
                        <span className="text-slate-200">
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
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[8.5px] font-bold transition [text-shadow:none] ${
                        tr.status === 'DEPARTING' || tr.status === 'ARRIVING' || tr.status === 'TRACK CLEAR'
                          ? 'cursor-not-allowed bg-slate-800/75 text-slate-400'
                          : 'cursor-pointer bg-emerald-400/90 text-slate-950 hover:bg-emerald-300'
                      }`}
                    >
                      Dispatch
                    </button>
                  </div>
                  <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-900/75">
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

      <section className={outerPanelCls}>
        <div className="mb-1 flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-cyan-200 uppercase">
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
