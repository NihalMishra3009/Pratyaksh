import React, { useState } from 'react';
import { AlertTriangle, Anchor, Check, Cpu, Ship, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import {
  CATEGORY_COLORS,
  getRouteTargetForCategory,
  usePortStore,
  type CameraPresetId,
} from '../../store/usePortStore';
import { WEATHER_PRESETS } from '../../simulation/weatherConfig';

export const LeftFloatingDock = React.memo(function LeftFloatingDock() {
  const {
    fullView,
    vessels,
    docks,
    cranes,
    fleetSummary,
    warehouses,
    blocks,
    railPriority,
    railLoadedWagons,
    weatherMode,
    weatherAffectsOps,
    setCameraPreset,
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
      cranes: s.cranes,
      fleetSummary: s.fleetSummary,
      warehouses: s.warehouses,
      blocks: s.blocks,
      railPriority: s.whatIf.railPriority,
      railLoadedWagons: s.railLoadedWagons,
      weatherMode: s.weatherMode,
      weatherAffectsOps: s.weatherAffectsOps,
      setCameraPreset: s.setCameraPreset,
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
  const freeCompatibleForNext = nextArriving
    ? docks.find((d) => !d.assignedVesselId && (nextArriving.sizeClass === 'SMALL' || d.sizeClass === 'BIG'))
    : null;
  const nextRoute = nextArriving
    ? getRouteTargetForCategory(nextArriving.cargoCategory, warehouses, blocks, railPriority)
    : null;
  const stormHold = weatherAffectsOps && WEATHER_PRESETS[weatherMode].craneHold;

  const pipelineStages: { label: string; stat: string; preset: CameraPresetId; active: boolean }[] = [
    { label: 'Arrive', stat: `${arrivingVessels.length}`, preset: 'free', active: arrivingVessels.length > 0 },
    { label: 'Docks', stat: `${docks.filter((d) => d.assignedVesselId).length}/6`, preset: 'docks', active: true },
    { label: 'Cranes', stat: `${fleetSummary.activeCranes}`, preset: 'underCrane', active: !stormHold },
    { label: 'Rail', stat: `${railLoadedWagons}/80`, preset: 'rail', active: railLoadedWagons > 0 },
    { label: 'WH 1-5', stat: '5 Hubs', preset: 'warehouses', active: true },
    { label: 'Yard', stat: `${blocks.length} Blk`, preset: 'yard', active: true },
  ];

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
          {pipelineStages.map((step) => (
            <button
              key={step.label}
              type="button"
              onClick={() => setCameraPreset(step.preset)}
              className="flex cursor-pointer items-center justify-between gap-1 rounded-md border border-cyan-400/30 bg-cyan-500/15 px-1.5 py-0.5 text-left text-[8.5px] font-semibold text-cyan-100 transition hover:border-cyan-300/60 hover:bg-cyan-500/25"
            >
              <span className="flex items-center gap-1 truncate">
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${step.active ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                <span className="truncate">{step.label}</span>
              </span>
              <span className="font-mono-tech text-[7.5px] text-cyan-300">{step.stat}</span>
            </button>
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
                  {v.dockId && (
                    <div className="mt-1 flex items-center justify-between gap-1 text-[8px]">
                      <div className="flex flex-wrap gap-1">
                        {cranes
                          .filter((cr) => cr.dockId === v.dockId)
                          .map((cr) => {
                            const rawSt = fleetSummary.craneStates[cr.code] ?? cr.status;
                            const st = cr.status === 'MAINTENANCE' ? 'MAINT' : stormHold ? 'STORM HOLD' : rawSt;
                            const isHoist = st === 'HOISTING' || st === 'ACTIVE';
                            const isWait = st === 'WAITING TRUCK';
                            return (
                              <span
                                key={cr.id}
                                className={`rounded border px-1 py-0.5 font-mono-tech font-bold ${
                                  isHoist
                                    ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
                                    : isWait
                                      ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200'
                                      : 'border-amber-400/40 bg-amber-500/20 text-amber-200'
                                }`}
                              >
                                {cr.code} · {st}
                              </span>
                            );
                          })}
                      </div>
                      <span className="shrink-0 font-mono-tech text-slate-300">
                        {fleetSummary.trucksPerDock[v.dockId] ?? 2} Trucks
                      </span>
                    </div>
                  )}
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

          {/* BMCT Deepwater Terminal Stations (BMCT-A & BMCT-B) */}
          {[
            { id: 'BMCT-A', vessel: 'MV BMCT PIONEER', cranes: ['BMCT-STS-01', 'BMCT-STS-02'] },
            { id: 'BMCT-B', vessel: 'MV ARABIAN TITAN', cranes: ['BMCT-STS-03', 'BMCT-STS-04'] },
          ].map((bm) => (
            <div
              key={bm.id}
              className="rounded-lg border border-white/10 bg-slate-800/55 p-1.5"
            >
              <div className="flex items-center justify-between text-[9.5px]">
                <span className="font-bold text-white">{bm.id} · {bm.vessel}</span>
                <span className="font-mono-tech text-[8.5px] text-cyan-300">
                  {fleetSummary.trucksPerDock[bm.id] ?? 4} Trucks
                </span>
              </div>
              <div className="mt-1 flex flex-wrap gap-1 text-[8px]">
                {bm.cranes.map((code) => {
                  const rawSt = fleetSummary.craneStates[code] ?? 'ACTIVE';
                  const st = stormHold ? 'STORM HOLD' : rawSt;
                  return (
                    <span
                      key={code}
                      className={`rounded border px-1 py-0.5 font-mono-tech font-bold ${
                        st === 'HOISTING' || st === 'ACTIVE'
                          ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
                          : st === 'WAITING TRUCK'
                            ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200'
                            : 'border-amber-400/40 bg-amber-500/20 text-amber-200'
                      }`}
                    >
                      {code.replace('BMCT-', '')} · {st}
                    </span>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="shrink-0 rounded-xl border border-amber-400/35 bg-slate-900/82 p-2 text-slate-100 shadow-xl backdrop-blur-md">
        <div className="mb-1 flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-amber-300 uppercase">
            <Cpu className="h-3.5 w-3.5" />
            AI RESOURCE ALLOCATION
          </h2>
          <span
            className={`rounded px-1.5 py-0.5 font-mono-tech text-[8.5px] font-bold ${
              nextArriving && freeCompatibleForNext
                ? 'bg-amber-500/20 text-amber-200'
                : 'bg-emerald-500/20 text-emerald-300'
            }`}
          >
            {nextArriving && freeCompatibleForNext ? 'AUTO-MATCH' : 'ALL DOCKS BALANCED'}
          </span>
        </div>

        {nextArriving && freeCompatibleForNext && nextRoute ? (
          <>
            <p className="rounded-lg border border-amber-400/25 bg-amber-500/10 p-1.5 text-[9.5px] leading-snug text-slate-200">
              Auto-assign {nextArriving.name} ({nextArriving.sizeClass}) → {freeCompatibleForNext.id} & route {nextArriving.cargoCategory} → {nextRoute.label}.
            </p>
            <button
              type="button"
              onClick={approveAiAllocation}
              className="mt-1.5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-[11px] font-bold text-slate-950 shadow transition hover:bg-cyan-100 active:scale-[0.99]"
            >
              <Check className="h-3.5 w-3.5 text-emerald-600" />
              Approve AI Allocation
            </button>
          </>
        ) : (
          <p className="rounded-lg border border-emerald-400/20 bg-emerald-500/10 p-1.5 text-[9.5px] leading-snug text-emerald-100">
            All compatible berths active & fleet dispatched ({fleetSummary.activeTrucks}/{fleetSummary.totalTrucks} ITVs live).
          </p>
        )}

        {approvedAllocations > 0 && (
          <div className="mt-1 text-center font-mono-tech text-[9px] text-emerald-300">
            {approvedAllocations} AI berth allocation{approvedAllocations > 1 ? 's' : ''} applied
          </div>
        )}
      </section>
    </aside>
  );
});
