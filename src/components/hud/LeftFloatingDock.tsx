import React, { useState } from 'react';
import { AlertTriangle, Anchor, Check, Cpu, Ship, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import {
  CATEGORY_COLORS,
  getRouteTargetForCategory,
  usePortStore,
} from '../../store/usePortStore';

const PIPELINE_STEPS = [
  'Arrive',
  'Assign Dock',
  'Assign Cranes',
  'ITV / Rail',
  'Category Route',
  'Store',
];

export const LeftFloatingDock = React.memo(function LeftFloatingDock() {
  const {
    fullView,
    vessels,
    docks,
    warehouses,
    blocks,
    railPriority,
    flyToPose,
    setSelectedEntity,
    selectedEntity,
    assignVesselToDock,
    departVessel,
    approveAiAllocation,
    approvedAllocations,
    validationAlert,
    clearValidationAlert,
  } = usePortStore(
    useShallow((s) => ({
      fullView: s.fullView,
      vessels: s.vessels,
      docks: s.docks,
      warehouses: s.warehouses,
      blocks: s.blocks,
      railPriority: s.whatIf.railPriority,
      flyToPose: s.flyToPose,
      setSelectedEntity: s.setSelectedEntity,
      selectedEntity: s.selectedEntity,
      assignVesselToDock: s.assignVesselToDock,
      departVessel: s.departVessel,
      approveAiAllocation: s.approveAiAllocation,
      approvedAllocations: s.approvedAllocations,
      validationAlert: s.validationAlert,
      clearValidationAlert: s.clearValidationAlert,
    }))
  );

  const [dockSelection, setDockSelection] = useState<Record<string, string>>({});

  const arrivingVessels = vessels.filter((v) => v.status === 'ARRIVING');
  const nextArriving = arrivingVessels[0];
  const nextRoute = nextArriving
    ? getRouteTargetForCategory(nextArriving.cargoCategory, warehouses, blocks, railPriority)
    : null;

  return (
    <aside
      className={`fixed top-[58px] bottom-2 left-3 z-40 flex w-[272px] flex-col gap-2 overflow-hidden rounded-xl transition-all duration-300 ease-out ${
        fullView
          ? 'pointer-events-none -translate-x-[310px] opacity-0'
          : 'pointer-events-auto translate-x-0 opacity-100'
      }`}
    >
      <section className="shrink-0 rounded-xl border border-white/15 bg-slate-900/74 p-2 text-slate-100 shadow-xl backdrop-blur-md">
        <div className="mb-1 flex items-center justify-between">
          <h2 className="text-[10px] font-bold tracking-wider text-cyan-300 uppercase">
            1. OPERATIONS PIPELINE
          </h2>
          <span className="font-mono-tech text-[9px] text-emerald-300">6-STAGE SYNC</span>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {PIPELINE_STEPS.map((step, idx) => (
            <div
              key={step}
              className="flex items-center gap-1 rounded-md border border-cyan-400/30 bg-cyan-500/15 px-1.5 py-0.5 text-[8.5px] font-semibold text-cyan-100"
            >
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                  idx === 5 ? 'animate-pulse bg-emerald-400' : 'bg-cyan-400'
                }`}
              />
              <span className="truncate">{step}</span>
            </div>
          ))}
        </div>
      </section>

      {validationAlert && (
        <div className="shrink-0 rounded-xl border border-rose-400/50 bg-rose-950/90 p-2 text-[10px] text-rose-100 shadow-xl">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
              <span className="font-semibold leading-snug">{validationAlert.message}</span>
            </div>
            <button
              type="button"
              onClick={clearValidationAlert}
              className="cursor-pointer rounded p-0.5 text-rose-300 hover:bg-white/10"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          {validationAlert.suggestedDockId && (
            <div className="mt-1 font-mono-tech text-[9px] text-amber-300">
              Nearest free BIG berth highlighted: {validationAlert.suggestedDockId}
            </div>
          )}
        </div>
      )}

      <section className="flex min-h-0 flex-1 flex-col rounded-xl border border-white/15 bg-slate-900/74 p-2 text-slate-100 shadow-xl backdrop-blur-md">
        <div className="mb-1.5 flex shrink-0 items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-slate-200 uppercase">
            <Ship className="h-3.5 w-3.5 text-cyan-300" />
            SHIPS & DOCK ASSIGNMENT
          </h2>
          <span className="font-mono-tech text-[9px] text-slate-400">{vessels.length} SHIPS</span>
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto hud-scroll pr-0.5">
          {vessels.map((v) => {
            const isSelected = selectedEntity?.kind === 'vessel' && selectedEntity.id === v.id;
            const catColor = CATEGORY_COLORS[v.cargoCategory];
            const route = getRouteTargetForCategory(v.cargoCategory, warehouses, blocks, railPriority);
            const selectedDockId =
              dockSelection[v.id] || (v.sizeClass === 'BIG' ? 'DOCK-03' : 'DOCK-06');

            return (
              <div
                key={v.id}
                className={`rounded-lg border p-1.5 transition ${
                  isSelected
                    ? 'border-cyan-400/60 bg-cyan-500/20'
                    : 'border-white/10 bg-slate-800/55 hover:border-white/25'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    flyToPose(v.cameraPose);
                    setSelectedEntity({ kind: 'vessel', id: v.id });
                  }}
                  className="w-full cursor-pointer text-left"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-[10px] font-bold text-white">{v.name}</span>
                    <span
                      className={`shrink-0 rounded px-1 py-0.5 font-mono-tech text-[8px] font-bold ${
                        v.sizeClass === 'BIG'
                          ? 'border border-sky-400/40 bg-sky-500/20 text-sky-200'
                          : 'border border-teal-400/40 bg-teal-500/20 text-teal-200'
                      }`}
                    >
                      {v.sizeClass}
                    </span>
                  </div>

                  <div className="mt-1 flex items-center justify-between gap-1 text-[9px]">
                    <span
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold"
                      style={{
                        backgroundColor: `${catColor}22`,
                        color: catColor,
                        border: `1px solid ${catColor}55`,
                      }}
                    >
                      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: catColor }} />
                      {v.cargoCategory}
                    </span>
                    <span className="font-mono-tech text-slate-300">{v.teu} TEU</span>
                  </div>

                  <div className="mt-1 flex items-center justify-between text-[9px] text-slate-300">
                    <span className="flex items-center gap-1 truncate">
                      <Anchor className="h-2.5 w-2.5 shrink-0 text-cyan-300" />
                      {v.berthLabel} → {route.label}
                    </span>
                    <span className="font-mono-tech font-bold text-white">
                      {v.status === 'BERTHED' ? `${Math.round(v.unloadedPct)}%` : 'QUEUE'}
                    </span>
                  </div>
                </button>

                {v.status === 'BERTHED' ? (
                  <div className="mt-1 flex items-center gap-1.5">
                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-slate-700">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${v.unloadedPct}%`, backgroundColor: catColor }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => departVessel(v.id)}
                      className="shrink-0 cursor-pointer rounded border border-white/15 bg-slate-900/80 px-1.5 py-0.5 text-[8px] font-semibold text-slate-300 transition hover:border-cyan-400/50 hover:text-cyan-200"
                    >
                      Depart
                    </button>
                  </div>
                ) : (
                  <div className="mt-1.5 flex items-center gap-1 border-t border-white/10 pt-1">
                    <select
                      id={`dock-select-${v.id}`}
                      name={`dock-select-${v.id}`}
                      aria-label={`Select dock for ${v.name}`}
                      value={selectedDockId}
                      onChange={(e) =>
                        setDockSelection((prev) => ({ ...prev, [v.id]: e.target.value }))
                      }
                      className="min-w-0 flex-1 rounded border border-white/15 bg-slate-900 px-1 py-0.5 font-mono-tech text-[9px] text-white outline-none"
                    >
                      {docks.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.id} ({d.sizeClass}){d.assignedVesselId ? ' · Occ' : ' · Free'}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => assignVesselToDock(v.id, selectedDockId)}
                      className="shrink-0 cursor-pointer rounded bg-cyan-500 px-1.5 py-0.5 text-[9px] font-bold text-slate-950 transition hover:bg-cyan-400"
                    >
                      Assign Dock & Cranes
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="shrink-0 rounded-xl border border-amber-400/35 bg-slate-900/82 p-2 text-slate-100 shadow-xl backdrop-blur-md">
        <div className="mb-1 flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-amber-300 uppercase">
            <Cpu className="h-3.5 w-3.5" />
            AI RESOURCE ALLOCATION
          </h2>
          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono-tech text-[8.5px] font-bold text-amber-200">
            AUTO-MATCH
          </span>
        </div>

        <p className="rounded-lg border border-amber-400/25 bg-amber-500/10 p-1.5 text-[9.5px] leading-snug text-slate-200">
          {nextArriving && nextRoute
            ? `Auto-assign ${nextArriving.name} (${nextArriving.sizeClass}) to compatible dock, activate cranes, & route ${nextArriving.cargoCategory} → ${nextRoute.label}.`
            : 'All queued ships berthed! Click to rebalance RTG & ITV corridors (-12s turnaround).'}
        </p>

        <button
          type="button"
          onClick={approveAiAllocation}
          className="mt-1.5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-[11px] font-bold text-slate-950 shadow transition hover:bg-cyan-100 active:scale-[0.99]"
        >
          <Check className="h-3.5 w-3.5 text-emerald-600" />
          Approve AI Allocation
        </button>

        {approvedAllocations > 0 && (
          <div className="mt-1 text-center font-mono-tech text-[9px] text-emerald-300">
            {approvedAllocations} AI dispatch{approvedAllocations > 1 ? 'es' : ''} applied
          </div>
        )}
      </section>
    </aside>
  );
});
