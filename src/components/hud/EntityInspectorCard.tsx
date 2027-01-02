import { useEffect, useState } from 'react';
import { Anchor, Box, EyeOff, Flame, Gauge, Navigation, Package, ShieldAlert, Ship, Train, Truck, X } from 'lucide-react';
import {
  localToWorldXZ,
  usePortStore,

  type PipeProductFilter,
} from '../../store/usePortStore';
import { SUBSURFACE_PIPE_PRODUCTS } from '../three/UndergroundPipeXRay';
import {
  tankFarmSim,
  type TankerTaskPreset,
} from '../../simulation/tankFarmSim';
import { getBlockCapacitySnapshot } from '../../simulation/containerLedger';
import { truckAgents } from '../../simulation/truckController';
import { WEATHER_PRESETS } from '../../simulation/weatherConfig';
import {
  buildDeterministicContainerManifest,
  buildVesselContainerManifestList,
} from '../../utils/containerManifest';
import { haversineDistanceNm } from '../../services/shipfinderAdapter';
import { TERMINAL_SPECS } from '../../utils/gisProjection';
import { ALL_BASE_SECTIONS } from '../three/base/jnpaBaseSections';
import { JNPT_MASTER_ZONES } from '../three/LandUseZones3D';
import { EXTRA_SHIPS_INFO, liveVesselPoses } from '../three/step3/Step3Ships';
import { liveTrainLocos, liveTruckTelemetry } from '../three/step3/step3Sync';

export function EntityInspectorCard() {
  const sel = usePortStore((s) => s.selectedEntity);
  if (!sel) return null;
  return <EntityInspectorCardInner sel={sel} />;
}

function EntityInspectorCardInner({ sel }: { sel: NonNullable<ReturnType<typeof usePortStore.getState>['selectedEntity']> }) {
  const state = usePortStore();
  const [, setLivePulse] = useState(0);
  const cardLeftClass = state.fullView
    ? 'left-2 right-2 sm:right-auto sm:left-3'
    : 'left-2 right-2 sm:right-auto sm:left-3 lg:left-[292px]';
  const cardBoxClass =
    'box-border w-auto sm:w-80 max-w-[calc(100vw-16px)] sm:max-w-[320px] max-h-[calc(100dvh-188px)] overflow-y-auto hud-scroll';

  useEffect(() => {
    if (
      sel.kind !== 'vehicle' &&
      sel.kind !== 'vessel' &&
      sel.kind !== 'tankFarm' &&
      sel.kind !== 'tank' &&
      sel.kind !== 'tanker' &&
      sel.kind !== 'pipeXRay' &&
      sel.kind !== 'zone'
    ) {
      return;
    }
    const id = setInterval(() => setLivePulse((n) => (n + 1) % 1000), 400);
    return () => clearInterval(id);
  }, [sel.kind]);

  // Individual ISO Container Manifest Card (Yard, ITV Truck, Freight Train, or Ship Deck)
  if (sel.kind === 'container' && state.selectedContainer) {
    const c = state.selectedContainer;
    const liveTruck = c.carrierKind === 'truck' ? liveTruckTelemetry.get(c.carrierId) : null;
    const focusX = liveTruck ? liveTruck.x : c.worldPos?.[0] ?? 10;
    const focusY = liveTruck ? liveTruck.y + 0.6 : c.worldPos?.[1] ?? 1.5;
    const focusZ = liveTruck ? liveTruck.z : c.worldPos?.[2] ?? 0;

    return (
      <div className={`pointer-events-auto fixed top-[116px] sm:top-[122px] ${cardLeftClass} z-30 ${cardBoxClass} rounded-xl border border-cyan-400/50 bg-slate-950/90 p-3 text-slate-100 shadow-2xl backdrop-blur-md`}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              {c.colorHex && (
                <span
                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm border border-white/30"
                  style={{ backgroundColor: c.colorHex }}
                />
              )}
              <Package className="h-3.5 w-3.5 text-cyan-300" />
              <span className="font-mono-tech text-xs font-extrabold tracking-wide text-white">{c.isoNumber}</span>
            </div>
            <div className="mt-0.5 text-[10px] font-medium text-cyan-300">
              {c.brandLabel} · {c.sizeType}
            </div>
          </div>
          <button
            type="button"
            onClick={() => state.setSelectedEntity(null)}
            className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-2.5 rounded-lg border border-cyan-400/25 bg-cyan-500/10 px-2.5 py-1.5">
          <div className="text-[8.5px] font-semibold uppercase tracking-wider text-cyan-300">Cargo Contents</div>
          <div className="mt-0.5 text-[11px] font-bold text-white">{c.contents}</div>
          <div className="mt-0.5 text-[9.5px] text-slate-300">{c.category}</div>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <div className="rounded-md border border-white/10 bg-slate-800/70 px-2 py-1">
            <div className="text-[8px] uppercase text-slate-400">Gross Weight</div>
            <div className="font-mono-tech text-[10.5px] font-bold text-white">{c.grossWeightMt}</div>
          </div>
          <div className="rounded-md border border-white/10 bg-slate-800/70 px-2 py-1">
            <div className="text-[8px] uppercase text-slate-400">Customs Seal ID</div>
            <div className="font-mono-tech text-[10.5px] font-bold text-emerald-300">{c.sealId}</div>
          </div>
        </div>

        <div className="mt-2 rounded-md border border-white/10 bg-slate-800/60 px-2 py-1.5">
          <div className="text-[8px] uppercase text-slate-400">Current Location / Carrier</div>
          <div className="mt-0.5 text-[10px] font-semibold text-white">{c.locationText}</div>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() =>
              state.flyToPose({
                position: [focusX + 8.5, focusY + 6.5, focusZ + 8.5],
                target: [focusX, focusY, focusZ],
              })
            }
            className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/20 px-2 py-1 text-[10px] font-semibold text-cyan-200 transition hover:bg-cyan-500/35"
          >
            <Navigation className="h-3 w-3" />
            Focus Box
          </button>
          <button
            type="button"
            onClick={() => {
              if (c.carrierKind === 'truck') {
                state.setSelectedEntity({ kind: 'vehicle', id: c.carrierId });
              } else if (c.carrierKind === 'ship') {
                state.setSelectedEntity({ kind: 'vessel', id: c.carrierId });
              } else if (c.carrierKind === 'train') {
                state.setSelectedEntity({ kind: 'rail', id: c.carrierId || 'TRAIN-01' });
              } else if (c.carrierId === 'BMCT') {
                state.setSelectedEntity({ kind: 'terminal', id: 'BMCT' });
              } else {
                state.setSelectedEntity({ kind: 'block', id: c.carrierId });
              }
            }}
            className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-white/15 bg-slate-800/80 px-2 py-1 text-[10px] font-semibold text-slate-200 transition hover:bg-slate-700"
          >
            <Box className="h-3 w-3" />
            Inspect Carrier
          </button>
        </div>
      </div>
    );
  }

  // Enhanced Vessel & Cargo Manifest Card with Import/Export Progress & Clickable Container List
  if (sel.kind === 'vessel') {
    const v = state.vessels.find((item) => item.id === sel.id);
    const ex = !v ? EXTRA_SHIPS_INFO[sel.id] : null;
    if (!v && !ex) return null;

    const shipName = v?.name ?? ex!.name;
    const sizeClass = v?.sizeClass ?? ex!.sizeClass;
    const cargoCategory = (v?.cargoCategory ?? ex!.cargoCategory) as Parameters<typeof buildVesselContainerManifestList>[2];
    const berthLabel = v?.berthLabel ?? ex!.berthLabel;
    const teu = v?.teu ?? ex!.teu;
    const unloadPct = Math.round(v?.unloadedPct ?? ex!.unloadedPct);
    const exportPct = Math.round(v?.exportLoadedPct ?? Math.min(100, unloadPct + 8));
    const status = v?.status ?? ex!.status;
    const imo = v?.imo ?? (sel.id === 'BMCT-V1' ? 'IMO 9882104' : sel.id === 'BMCT-V2' ? 'IMO 9819220' : 'IMO 9743118');
    const flag = v?.flag ?? 'India';
    const livePose = liveVesselPoses.get(sel.id);
    const camPose = livePose
      ? { position: [livePose.x + 18, 12, livePose.z + 18] as [number, number, number], target: [livePose.x, 1.5, livePose.z] as [number, number, number] }
      : v?.cameraPose ?? null;

    const manifestList = buildVesselContainerManifestList(sel.id, sizeClass, cargoCategory);
    const freeCompatibleDock =
      v && v.status === 'ARRIVING'
        ? state.docks.find((d) => !d.assignedVesselId && (v.sizeClass === 'SMALL' || d.sizeClass === 'BIG'))
        : null;

    return (
      <div className={`pointer-events-auto fixed top-[116px] sm:top-[122px] ${cardLeftClass} z-30 ${cardBoxClass} rounded-xl border border-cyan-400/50 bg-slate-950/90 p-3 text-slate-100 shadow-2xl backdrop-blur-md`}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <Ship className="h-3.5 w-3.5 text-cyan-300" />
              <span className="text-xs font-bold text-white">{shipName}</span>
            </div>
            <div className="mt-0.5 font-mono-tech text-[9.5px] font-medium text-cyan-300">
              {imo} · Flag: {flag} · {sizeClass}
            </div>
          </div>
          <button
            type="button"
            onClick={() => state.setSelectedEntity(null)}
            className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <div className="rounded-md border border-white/10 bg-slate-800/70 px-2 py-1">
            <div className="text-[8px] uppercase text-slate-400">Assigned Dock / Zone</div>
            <div className="truncate font-mono-tech text-[10px] font-bold text-white">{berthLabel}</div>
          </div>
          <div className="rounded-md border border-white/10 bg-slate-800/70 px-2 py-1">
            <div className="text-[8px] uppercase text-slate-400">Status / Volume</div>
            <div className="font-mono-tech text-[10px] font-bold text-emerald-300">
              {status} · {teu} TEU
            </div>
          </div>
        </div>

        {/* Dual Import Unload & Export Fill Progress Bars */}
        <div className="mt-2 space-y-1.5 rounded-lg border border-white/10 bg-slate-900/75 p-2">
          <div>
            <div className="flex justify-between text-[9px]">
              <span className="text-slate-300">Import Unload</span>
              <span className="font-mono-tech font-bold text-cyan-300">
                {Math.round((teu * unloadPct) / 100)} / {teu} TEU ({unloadPct}%)
              </span>
            </div>
            <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div className="h-full rounded-full bg-cyan-400 transition-all duration-300" style={{ width: `${unloadPct}%` }} />
            </div>
          </div>
          <div>
            <div className="flex justify-between text-[9px]">
              <span className="text-slate-300">Export Load Fill</span>
              <span className="font-mono-tech font-bold text-emerald-300">{exportPct}%</span>
            </div>
            <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div className="h-full rounded-full bg-emerald-400 transition-all duration-300" style={{ width: `${exportPct}%` }} />
            </div>
          </div>
        </div>

        {/* Scrollable Carrying Containers Manifest (Click any container!) */}
        <div className="mt-2">
          <div className="mb-1 flex items-center justify-between text-[9px] font-bold uppercase text-slate-300">
            <span>Carrying Containers ({manifestList.length})</span>
            <span className="text-[8.5px] text-cyan-300">Click to inspect</span>
          </div>
          <div className="max-h-32 space-y-1 overflow-y-auto hud-scroll pr-1">
            {manifestList.map((mc) => (
              <button
                key={mc.id}
                type="button"
                onClick={() =>
                  state.selectContainer({
                    ...mc,
                    worldPos: livePose ? [livePose.x, 2.6, livePose.z] : [0, 2, 0],
                    rotY: livePose?.rotY ?? 0,
                  })
                }
                className="flex w-full cursor-pointer items-center justify-between rounded border border-white/10 bg-slate-800/60 px-2 py-1 text-left transition hover:border-cyan-400/50 hover:bg-cyan-500/15"
              >
                <div>
                  <div className="font-mono-tech text-[9.5px] font-bold text-white">{mc.isoNumber}</div>
                  <div className="text-[8.5px] text-slate-400">{mc.contents}</div>
                </div>
                <span className="font-mono-tech text-[8.5px] text-cyan-300">{mc.locationText.split('·')[0]}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="mt-2 flex gap-1.5">
          {camPose && (
            <button
              type="button"
              onClick={() => state.flyToPose(camPose)}
              className="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/20 px-2 py-1 text-[10px] font-semibold text-cyan-200 transition hover:bg-cyan-500/35"
            >
              <Navigation className="h-3 w-3" />
              Focus Ship
            </button>
          )}
          {v && v.status === 'BERTHED' && (state.userRole === 'MANAGER' || state.userRole === 'DOCK_OFFICER') && (
            <button
              type="button"
              onClick={() => state.departVessel(v.id)}
              className="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-amber-400/45 bg-amber-500/25 px-2 py-1 text-[10px] font-bold text-amber-200 transition hover:bg-amber-500/40"
            >
              <Anchor className="h-3 w-3" />
              Depart to Ocean
            </button>
          )}
          {v && v.status === 'ARRIVING' && freeCompatibleDock && (state.userRole === 'MANAGER' || state.userRole === 'DOCK_OFFICER') && (
            <button
              type="button"
              onClick={() => state.assignVesselToDock(v.id, freeCompatibleDock.id)}
              className="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg bg-emerald-400 px-2 py-1 text-[10px] font-bold text-slate-950 transition hover:bg-emerald-300"
            >
              Assign {freeCompatibleDock.id}
            </button>
          )}
        </div>
      </div>
    );
  }

  // Enhanced Live ITV Truck Inspector Card (works for ALL 18 fleet/BMCT/shuttle trucks)
  if (sel.kind === 'vehicle') {
    const v = state.vehicles.find((item) => item.id === sel.id);
    const live = liveTruckTelemetry.get(sel.id);
    if (!v && !live) return null;
    const isLoaded = live?.isLoaded ?? false;
    const truckId = v?.id ?? live?.truckId ?? sel.id;
    const statusBadge = live?.statusBadge ?? 'IN TRANSIT';
    const badgeColor =
      statusBadge === 'IN TRANSIT'
        ? 'border-cyan-400/40 bg-cyan-500/20 text-cyan-200'
        : statusBadge === 'LOADING' || statusBadge === 'UNLOADING'
          ? 'border-amber-400/40 bg-amber-500/20 text-amber-200'
          : statusBadge === 'YIELDING'
            ? 'border-rose-400/40 bg-rose-500/20 text-rose-200'
            : 'border-slate-500/40 bg-slate-700/40 text-slate-300';

    return (
      <div className={`pointer-events-auto fixed top-[116px] sm:top-[122px] ${cardLeftClass} z-30 ${cardBoxClass} rounded-xl border border-slate-700/50 bg-slate-950/85 p-3 text-slate-100 shadow-2xl backdrop-blur-md`}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <Truck className="h-3.5 w-3.5 text-cyan-300" />
              <span className="text-xs font-bold text-white">{truckId}</span>
              <span className={`rounded border px-1.5 py-0.5 font-mono-tech text-[8.5px] font-bold ${badgeColor}`}>
                {statusBadge}
              </span>
            </div>
            <div className="mt-0.5 text-[10px] font-medium text-cyan-300">
              {v ? (v.coDriver === 'Auto-Assist' ? 'AGV Autonomous Assist' : `Driver: ${v.driver}`) : `Cab #${live?.cabNumber ?? ''}`} · {live?.craneCode ?? v?.assignedCrane}
            </div>
          </div>
          <button
            type="button"
            onClick={() => state.setSelectedEntity(null)}
            className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <div className="rounded-md border border-white/10 bg-slate-800/70 px-2 py-1">
            <div className="text-[8px] uppercase text-slate-400">Live Speed</div>
            <div className="font-mono-tech text-[10.5px] font-bold tabular-nums text-emerald-300">
              {live?.speedKmh ?? 0} km/h
            </div>
          </div>
          <div className="rounded-md border border-white/10 bg-slate-800/70 px-2 py-1">
            <div className="text-[8px] uppercase text-slate-400">Vessel / Terminal</div>
            <div className="truncate text-[9.5px] font-semibold text-white">{live?.vesselName ?? 'Port Fleet'}</div>
          </div>
          <div className="col-span-2 rounded-md border border-white/10 bg-slate-800/70 px-2 py-1">
            <div className="text-[8px] uppercase text-slate-400">Duty Assignment & Road Edge</div>
            <div className="text-[10px] font-semibold text-cyan-200">
              {live?.dutyLabel ?? `${live?.originLabel ?? v?.assignedCrane} → ${live?.destination ?? v?.destination}`}
            </div>
            <div className="mt-0.5 font-mono-tech text-[8.5px] text-slate-300">
              Edge: {live?.currentEdgeId ?? 'E_ART_1'} · Phase: {live?.phaseLabel ?? statusBadge}
            </div>
          </div>
        </div>

        {/* Clickable Carrying Container & Cargo Details */}
        <div className="mt-2 rounded-lg border border-cyan-400/30 bg-cyan-500/12 p-2">
          <div className="flex items-center justify-between text-[8.5px] font-semibold uppercase text-cyan-300">
            <span>Container & Cargo</span>
            {live && <span className="text-slate-300">{live.category}</span>}
          </div>
          {isLoaded && live ? (
            <button
              type="button"
              onClick={() =>
                state.selectContainer({
                  ...buildDeterministicContainerManifest({
                    id: live.containerId,
                    brand: live.brand,
                    category: live.category,
                    carrierKind: 'truck',
                    carrierId: truckId,
                    locationText: `Carried by ${truckId} (${live.dutyLabel ?? ''}) → ${live.destination}`,
                    worldPos: [live.x, live.y + 0.51, live.z],
                    rotY: live.rotY,
                  }),
                  isoNumber: live.containerIso,
                  colorHex: live.colorHex,
                })
              }
              className="mt-1 flex w-full cursor-pointer items-center justify-between rounded bg-slate-900/70 px-2 py-1 text-left transition hover:bg-cyan-500/20"
            >
              <span className="flex items-center gap-1.5 font-mono-tech text-[10.5px] font-bold text-white">
                {live.colorHex && (
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-sm border border-white/30"
                    style={{ backgroundColor: live.colorHex }}
                  />
                )}
                {live.containerIso}
              </span>
              <span className="text-[9px] font-semibold text-cyan-300">Inspect →</span>
            </button>
          ) : (
            <div className="mt-0.5 font-mono-tech text-[10px] text-slate-400">Empty Return (Skeletal Chassis)</div>
          )}
        </div>

        {live && (
          <button
            type="button"
            onClick={() =>
              state.flyToPose({
                position: [live.x + 11, live.y + 8, live.z + 11],
                target: [live.x, live.y + 0.5, live.z],
              })
            }
            className="mt-2 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/20 px-2.5 py-1 text-[10.5px] font-semibold text-cyan-200 transition hover:bg-cyan-500/35 active:scale-[0.98]"
          >
            <Navigation className="h-3 w-3" />
            Focus Camera on Truck
          </button>
        )}
      </div>
    );
  }

  // Ship-Style Train & Rake Manifest Card with Live Space & Scrollable Wagon #01..#16 Carrying Containers
  if (sel.kind === 'rail') {
    const tr =
      state.trains.find((item) => item.id === sel.id) ||
      state.trains[0];
    if (!tr) return null;

    const freeSlots = tr.totalWagons - tr.loadedCount;
    const occPct = Math.round((tr.loadedCount / tr.totalWagons) * 100);
    const totalWeightMt = tr.wagons
      .reduce((acc, w) => {
        if (!w.container) return acc;
        return acc + (parseFloat(w.container.grossWeightMt) || 24.0);
      }, 0)
      .toFixed(1);

    const lp = liveTrainLocos.get(tr.id);
    const camPose = lp
      ? {
        position: [lp.x + 26, lp.y + 18, lp.z + 28] as [number, number, number],
        target: [lp.x - 4, 1.5, lp.z - 12] as [number, number, number],
      }
      : { position: [102, 24, 68] as [number, number, number], target: [70, 2, 14] as [number, number, number] };

    return (
      <div className={`pointer-events-auto fixed top-[116px] sm:top-[122px] ${cardLeftClass} z-30 ${cardBoxClass} rounded-xl border border-emerald-400/50 bg-slate-950/90 p-3 text-slate-100 shadow-2xl backdrop-blur-md`}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <Train className="h-3.5 w-3.5 text-emerald-300" />
              <span className="text-xs font-bold text-white">
                {tr.id} · {tr.corridorCode} ({tr.destination})
              </span>
            </div>
            <div className="mt-0.5 font-mono-tech text-[9.5px] font-medium text-emerald-300">
              Track 0{tr.trackNumber} · {tr.locoClass} · 25kV OHE
            </div>
          </div>
          <button
            type="button"
            onClick={() => state.setSelectedEntity(null)}
            className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <div className="rounded-md border border-white/10 bg-slate-800/70 px-2 py-1">
            <div className="text-[8px] uppercase text-slate-400">Occupied / Free</div>
            <div className="font-mono-tech text-[10px] font-bold text-white">
              {tr.loadedCount} / {tr.totalWagons} TEU · <span className="text-emerald-300">{freeSlots} Free</span>
            </div>
          </div>
          <div className="rounded-md border border-white/10 bg-slate-800/70 px-2 py-1">
            <div className="text-[8px] uppercase text-slate-400">Cargo Weight / Status</div>
            <div className="font-mono-tech text-[10px] font-bold text-cyan-300">
              {totalWeightMt} MT · {tr.status}
            </div>
          </div>
        </div>

        {/* Live Rake Load Progress Bar */}
        <div className="mt-2 rounded-lg border border-white/10 bg-slate-900/75 p-2">
          <div className="flex justify-between text-[9px]">
            <span className="text-slate-300">Active RMG Rake Deployment</span>
            <span className="font-mono-tech font-bold text-emerald-300">{occPct}% Loaded</span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-400 transition-all duration-300"
              style={{ width: `${occPct}%` }}
            />
          </div>
        </div>

        {/* Scrollable Wagon #01..#16 Carrying Containers */}
        <div className="mt-2">
          <div className="mb-1 flex items-center justify-between text-[9px] font-bold uppercase text-slate-300">
            <span>Wagon Rake Manifest (#01–#16)</span>
            <span className="text-[8.5px] text-emerald-300">Click box to inspect</span>
          </div>
          <div className="max-h-36 space-y-1 overflow-y-auto hud-scroll pr-1">
            {tr.wagons.map((slot) =>
              slot.container ? (
                <button
                  key={slot.wagonIndex}
                  type="button"
                  onClick={() =>
                    state.selectContainer({
                      ...slot.container!,
                      worldPos: lp ? [lp.x, 1.2, lp.z - 6] : [68, 1.2, 18],
                      rotY: lp?.rotY ?? 0,
                    })
                  }
                  className="flex w-full cursor-pointer items-center justify-between rounded border border-white/10 bg-slate-800/65 px-2 py-1 text-left transition hover:border-emerald-400/50 hover:bg-emerald-500/15"
                >
                  <div className="min-w-0 pr-2">
                    <div className="flex items-center gap-1.5 font-mono-tech text-[9.5px] font-bold text-white">
                      <span>{slot.container.isoNumber}</span>
                      <span className="text-[8px] font-semibold text-cyan-300">{slot.container.brand.toUpperCase()}</span>
                    </div>
                    <div className="truncate text-[8.5px] text-slate-400">
                      {slot.container.contents} · {slot.container.grossWeightMt}
                    </div>
                  </div>
                  <span className="shrink-0 font-mono-tech text-[8.5px] font-bold text-emerald-300">
                    #{String(slot.wagonIndex).padStart(2, '0')}
                  </span>
                </button>
              ) : (
                <div
                  key={slot.wagonIndex}
                  className="flex items-center justify-between rounded border border-dashed border-white/10 bg-slate-900/50 px-2 py-1 text-[8.5px] text-slate-500"
                >
                  <span>[Empty Wagon Slot — Awaiting Crane]</span>
                  <span className="font-mono-tech">#{String(slot.wagonIndex).padStart(2, '0')}</span>
                </div>
              )
            )}
          </div>
        </div>

        <div className="mt-2 flex gap-1.5">
          <button
            type="button"
            onClick={() => state.flyToPose(camPose)}
            className="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/20 px-2 py-1 text-[10px] font-semibold text-cyan-200 transition hover:bg-cyan-500/35"
          >
            <Navigation className="h-3 w-3" />
            Focus Train
          </button>
          <button
            type="button"
            disabled={tr.status === 'DEPARTING' || tr.status === 'ARRIVING' || tr.status === 'TRACK CLEAR'}
            onClick={() => state.dispatchTrain(tr.id, true)}
            className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold transition ${tr.status === 'DEPARTING' || tr.status === 'ARRIVING' || tr.status === 'TRACK CLEAR'
              ? 'cursor-not-allowed bg-slate-800 text-slate-500'
              : 'cursor-pointer bg-emerald-400 text-slate-950 hover:bg-emerald-300'
              }`}
          >
            🚂 Dispatch Train Now
          </button>
        </div>
      </div>
    );
  }

  // Enhanced Warehouse Interior Capacity & X-Ray Panel
  if (sel.kind === 'warehouse') {
    const w = state.warehouses.find((item) => item.id === sel.id);
    if (!w) return null;

    const free = w.totalCapacity - w.occupied;
    const occPct = Math.round((w.occupied / w.totalCapacity) * 100);
    const enRouteTrucks = state.vehicles.filter((v) => v.destination === w.id || v.cargoCategory === w.cargoCategory);

    // 24-cell slot heatmap reflecting exact occupancy ratio
    const totalCells = 24;
    const filledCells = Math.round((w.occupied / w.totalCapacity) * totalCells);

    return (
      <div className={`pointer-events-auto fixed top-[116px] sm:top-[122px] ${cardLeftClass} z-30 ${cardBoxClass} rounded-xl border border-cyan-400/50 bg-slate-950/88 p-3 text-slate-100 shadow-2xl backdrop-blur-md`}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: w.color }} />
              <span className="text-xs font-bold text-white">{w.name}</span>
            </div>
            <div className="mt-0.5 text-[10px] font-medium text-cyan-300">
              X-RAY CUTAWAY ACTIVE · {w.cargoCategory}
            </div>
          </div>
          <button
            type="button"
            onClick={() => state.setSelectedEntity(null)}
            className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Exact Occupied / Free / Total TEU */}
        <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-center">
          <div className="rounded-md border border-white/10 bg-slate-800/70 px-1.5 py-1">
            <div className="text-[8px] uppercase text-slate-400">Occupied</div>
            <div className="font-mono-tech text-[11px] font-bold text-white">{w.occupied} TEU</div>
          </div>
          <div className="rounded-md border border-emerald-400/30 bg-emerald-500/15 px-1.5 py-1">
            <div className="text-[8px] uppercase text-emerald-300">Free Space</div>
            <div className="font-mono-tech text-[11px] font-bold text-emerald-300">{free} TEU</div>
          </div>
          <div className="rounded-md border border-white/10 bg-slate-800/70 px-1.5 py-1">
            <div className="text-[8px] uppercase text-slate-400">Total Cap</div>
            <div className="font-mono-tech text-[11px] font-bold text-slate-200">{w.totalCapacity} TEU</div>
          </div>
        </div>

        {/* Interior Rack Slot-Grid Heat Map */}
        <div className="mt-2.5 rounded-lg border border-white/10 bg-slate-950/60 p-2">
          <div className="mb-1.5 flex items-center justify-between text-[9px] font-bold uppercase text-slate-300">
            <span>Interior Rack Slot Map</span>
            <span className="font-mono-tech text-cyan-300">{occPct}% Full</span>
          </div>
          <div className="grid grid-cols-8 gap-1">
            {Array.from({ length: totalCells }, (_, i) => {
              const isFilled = i < filledCells;
              return (
                <div
                  key={i}
                  className="h-2.5 rounded-sm transition-all"
                  style={{
                    backgroundColor: isFilled ? w.color : 'rgba(51, 65, 85, 0.55)',
                    opacity: isFilled ? 0.9 : 0.45,
                  }}
                />
              );
            })}
          </div>
        </div>

        {/* Loading Bay Doors & En-Route Trucks */}
        <div className="mt-2 flex items-center justify-between rounded-md border border-white/10 bg-slate-800/50 px-2 py-1.5 text-[9.5px]">
          <span className="text-slate-300">Active Loading Bays:</span>
          <span className="font-mono-tech font-bold text-white">5/5 Open (2 Semi-Trucks Docked)</span>
        </div>

        <div className="mt-1.5 rounded-md border border-white/10 bg-slate-800/50 px-2 py-1.5 text-[9.5px]">
          <div className="mb-1 flex items-center gap-1 font-semibold text-slate-300">
            <Truck className="h-3 w-3 text-cyan-300" />
            En-Route Fleet ({enRouteTrucks.length}):
          </div>
          <div className="flex flex-wrap gap-1">
            {enRouteTrucks.length > 0 ? (
              enRouteTrucks.map((t) => (
                <span
                  key={t.id}
                  className="rounded border border-cyan-400/30 bg-cyan-500/15 px-1.5 py-0.5 font-mono-tech text-[9px] text-cyan-200"
                >
                  {t.id} ({t.driver})
                </span>
              ))
            ) : (
              <span className="text-slate-400">Standby dispatch queue</span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => state.setSelectedEntity(null)}
          className="mt-2.5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/20 px-2.5 py-1.5 text-[10.5px] font-bold text-amber-200 transition hover:bg-amber-500/35"
        >
          <EyeOff className="h-3.5 w-3.5" />
          Close X-Ray View
        </button>
      </div>
    );
  }

  if (sel.kind === 'tankFarm') {
    const snap = tankFarmSim.getSnapshot();
    return (
      <div className={`pointer-events-auto fixed top-[116px] sm:top-[122px] ${cardLeftClass} z-30 ${cardBoxClass} rounded-xl border border-amber-400/50 bg-slate-950/92 p-3 text-slate-100 shadow-2xl backdrop-blur-md sm:w-[340px] sm:max-w-[340px]`}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-white">
              <Gauge className="h-3.5 w-3.5 text-amber-400" />
              JNPA Zone 3 · Liquid Bulk & Utility Terminal
            </div>
            <div className="mt-0.5 text-[10px] font-medium text-amber-300">
              {snap.esdActive ? 'ESD-1 SHUTDOWN ACTIVE' : snap.delugeActive ? 'FIRE-WATER DELUGE ACTIVE' : snap.stormHold ? 'CYCLONE STORM HOLD' : 'NORMAL SCADA LIVE OPS'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => state.setSelectedEntity(null)}
            className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-1.5">
          <div className="rounded border border-white/10 bg-slate-900/80 px-2 py-1">
            <div className="text-[8.5px] uppercase text-slate-400">Inventory</div>
            <div className="font-mono-tech text-[10.5px] font-bold text-cyan-300">
              {snap.totalLevelKL.toLocaleString()} / {snap.totalCapacityKL.toLocaleString()} kL ({snap.overallFillPct}%)
            </div>
          </div>
          <div className="rounded border border-white/10 bg-slate-900/80 px-2 py-1">
            <div className="text-[8.5px] uppercase text-slate-400">BPCL Custody Meter</div>
            <div className="font-mono-tech text-[10.5px] font-bold text-emerald-300">
              {snap.bpclConnected ? `${snap.meterFlowKLHr} kL/hr LIVE` : 'Standby'} · {snap.meteredTotalKL.toLocaleString()} kL
            </div>
          </div>
          <div className="rounded border border-white/10 bg-slate-900/80 px-2 py-1">
            <div className="text-[8.5px] uppercase text-slate-400">Fire Ring & OWS Sump</div>
            <div className="font-mono-tech text-[10.5px] font-bold text-rose-300">
              {snap.ringMainBar} bar · OWS {snap.dykeWaterPct}% {snap.owsActive ? '(ON)' : ''}
            </div>
          </div>
          <div className="rounded border border-white/10 bg-slate-900/80 px-2 py-1">
            <div className="text-[8.5px] uppercase text-slate-400">Weighbridge WB-01/02</div>
            <div className="truncate font-mono-tech text-[9.5px] font-semibold text-amber-200">{snap.weighbridgeActiveText}</div>
          </div>
        </div>

        <div className="mt-2.5 text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">
          3-Bay Loading Gantry (One-Way Loop)
        </div>
        <div className="mt-1 grid grid-cols-3 gap-1">
          {snap.gantryBays.map((b) => (
            <div key={b.bayId} className="rounded border border-white/10 bg-slate-900/70 px-1.5 py-1 text-[9.5px]">
              <div className="font-bold text-white">BAY-0{b.bayId}</div>
              <div className="text-cyan-300">{b.occupiedByTankerId ?? 'Open'}</div>
              <div className={b.grounded ? 'text-emerald-400' : 'text-slate-400'}>
                {b.grounded ? 'GROUNDED · FLOW' : 'Unplugged'}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-2.5 text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">
          Pump House Skids (Click to Toggle)
        </div>
        <div className="mt-1 grid grid-cols-2 gap-1">
          {snap.pumps.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => state.toggleTankPump(p.id)}
              className={`cursor-pointer rounded border px-1.5 py-1 text-left text-[9.5px] transition ${p.running
                ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                : 'border-white/10 bg-slate-900/70 text-slate-400 hover:bg-white/10'
                }`}
            >
              <div className="flex items-center justify-between font-bold">
                <span>{p.code}</span>
                <span>{p.running ? 'ON' : 'OFF'}</span>
              </div>
              <div className="font-mono-tech text-[8.5px]">
                {p.pressureBar.toFixed(1)} bar · {p.flowM3Hr} m3/h
              </div>
            </button>
          ))}
        </div>

        <div className="mt-2.5 text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">
          Storage Tanks (Inspect Individual Tank)
        </div>
        <div className="mt-1 flex flex-wrap gap-1">
          {snap.tanks.map((tk) => (
            <button
              key={tk.id}
              type="button"
              onClick={() => state.setSelectedEntity({ kind: 'tank', id: tk.id })}
              className="cursor-pointer rounded border border-white/15 bg-slate-800/80 px-1.5 py-0.5 font-mono-tech text-[9.5px] text-white hover:border-amber-400/60"
            >
              {tk.code} · {tk.levelPct.toFixed(0)}%
            </button>
          ))}
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => state.triggerTankFarmDeluge()}
            className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-sky-400/50 bg-sky-500/20 px-2 py-1.5 text-[10px] font-bold text-sky-200 hover:bg-sky-500/35"
          >
            <Flame className="h-3 w-3" />
            Test Fire Deluge
          </button>
          <button
            type="button"
            onClick={() => state.toggleTankFarmEsd()}
            className={`flex cursor-pointer items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[10px] font-bold ${snap.esdActive
              ? 'border-emerald-400/60 bg-emerald-500/25 text-emerald-100'
              : 'border-rose-400/60 bg-rose-500/25 text-rose-100 hover:bg-rose-500/40'
              }`}
          >
            <ShieldAlert className="h-3 w-3" />
            {snap.esdActive ? 'Reset ESD-1' : 'Trigger ESD-1'}
          </button>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => state.setPipeXRayActive(!state.pipeXRayActive)}
            className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-sky-400/60 bg-sky-500/20 px-2 py-1 text-[10px] font-bold text-sky-200 transition hover:bg-sky-500/35"
          >
            {state.pipeXRayActive ? 'Exit Blue X-Ray' : 'Blue X-Ray Scan'}
          </button>
          <button
            type="button"
            onClick={() => state.flyToPose({ position: [122, 34, -2], target: [116, 1.5, -46] })}
            className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/20 px-2 py-1 text-[10px] font-semibold text-cyan-200 transition hover:bg-cyan-500/35"
          >
            <Navigation className="h-3 w-3" />
            Focus Zone 3
          </button>
        </div>

        <div className="mt-2.5 text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">
          Tanker Fleet Dispatch (4 Active)
        </div>
        <div className="mt-1 space-y-1">
          {snap.tankers.map((tl) => (
            <button
              key={tl.id}
              type="button"
              onClick={() => state.setSelectedEntity({ kind: 'tanker', id: tl.id })}
              className="flex w-full cursor-pointer items-center justify-between rounded border border-white/10 bg-slate-900/75 px-2 py-1 text-left text-[9.5px] transition hover:border-orange-400/50"
            >
              <div>
                <div className="font-bold text-white">
                  {tl.id} · {tl.tankerKind} ({tl.assignedTankId})
                </div>
                <div className="text-[8.5px] text-slate-400">{tl.destinationLabel}</div>
              </div>
              <div className="text-right font-mono-tech">
                <div className={tl.heldByOperator ? 'text-rose-400' : 'text-cyan-300'}>
                  {tl.heldByOperator ? 'HELD' : tl.phase.replace(/_/g, ' ')}
                </div>
                <div className="text-[8.5px] text-amber-300">{tl.loadedKL.toFixed(0)} / {tl.targetKL} kL</div>
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (sel.kind === 'pipeXRay') {
    const snap = tankFarmSim.getSnapshot();
    const p1 = snap.pumps.find((p) => p.id === 'P-01');
    const t1 = snap.tanks.find((t) => t.id === 'T-01');
    const filterTabs: PipeProductFilter[] = ['ALL', ...SUBSURFACE_PIPE_PRODUCTS.map((p) => p.id)];
    const anyPolOpen = snap.tanks.some((t) => (t.id === 'T-01' || t.id === 'T-02' || t.id === 'T-03') && t.movOpen);

    return (
      <div className={`pointer-events-auto fixed top-[116px] sm:top-[122px] ${cardLeftClass} z-30 ${cardBoxClass} rounded-xl border border-sky-400/60 bg-slate-950/94 p-3 text-slate-100 shadow-2xl backdrop-blur-md`}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full bg-sky-400 shadow-[0_0_8px_#38bdf8]" />
              <span className="text-xs font-bold leading-snug text-white">JNPA – BPCL Subsurface Corridor</span>
            </div>
            <div className="mt-1 flex items-center gap-1.5">
              <span className="rounded bg-sky-500/25 px-1.5 py-0.5 text-[9px] font-extrabold tracking-wider text-sky-300">
                ACTIVE BLUE SCAN
              </span>
              <button
                type="button"
                onClick={() => state.setPipeXRayActive(false)}
                className="cursor-pointer rounded border border-amber-400/40 bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-200 hover:bg-amber-500/35"
              >
                Exit X-Ray
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => state.setPipeXRayActive(false)}
            className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-2.5 flex flex-wrap gap-1">
          {filterTabs.map((tab) => {
            const active = state.pipeXRayFilter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => state.setPipeXRayFilter(tab)}
                className={`cursor-pointer rounded px-1.5 py-0.5 font-mono-tech text-[9px] font-bold transition ${active
                  ? 'border border-sky-400/80 bg-sky-500/30 text-sky-100'
                  : 'border border-white/10 bg-slate-800/75 text-slate-400 hover:text-white'
                  }`}
              >
                {tab}
              </button>
            );
          })}
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-1.5">
          <div className="rounded border border-white/10 bg-slate-900/80 px-2 py-1">
            <div className="text-[8.5px] uppercase text-slate-400">Burial Depth</div>
            <div className="font-mono-tech text-[10px] font-bold text-sky-300">-2.8m below rail level</div>
          </div>
          <div className="rounded border border-white/10 bg-slate-900/80 px-2 py-1">
            <div className="text-[8.5px] uppercase text-slate-400">Sleeve Type</div>
            <div className="font-mono-tech text-[9.5px] font-bold text-white">HDD Steel Cased / RCC</div>
          </div>
          <div className="rounded border border-white/10 bg-slate-900/80 px-2 py-1">
            <div className="text-[8.5px] uppercase text-slate-400">Crossing</div>
            <div className="font-mono-tech text-[9.5px] font-bold text-cyan-200">5 ICD Tracks + Outer Road</div>
          </div>
          <div className="rounded border border-white/10 bg-slate-900/80 px-2 py-1">
            <div className="text-[8.5px] uppercase text-slate-400">Flow Rate</div>
            <div className="font-mono-tech text-[10px] font-bold text-emerald-300">
              {snap.bpclConnected && !snap.esdActive ? `${snap.meterFlowKLHr} kL/hr` : '0 kL/hr (Idle)'}
            </div>
          </div>
          <div className="rounded border border-white/10 bg-slate-900/80 px-2 py-1">
            <div className="text-[8.5px] uppercase text-slate-400">Pressure / Temp</div>
            <div className="font-mono-tech text-[10px] font-bold text-white">
              {(p1?.pressureBar ?? 0.4).toFixed(1)} bar · {(t1?.tempC ?? 28.0).toFixed(1)} °C
            </div>
          </div>
          <div className="rounded border border-white/10 bg-slate-900/80 px-2 py-1">
            <div className="text-[8.5px] uppercase text-slate-400">Leak Sensor</div>
            <div className={`font-mono-tech text-[10px] font-bold ${snap.esdActive ? 'text-rose-300' : 'text-emerald-300'}`}>
              {snap.esdActive ? 'ISOLATED ESD' : 'INTEGRITY OK'}
            </div>
          </div>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => {
              state.toggleTankMov('T-01');
              state.toggleTankMov('T-02');
              state.toggleTankMov('T-03');
            }}
            className="cursor-pointer rounded-lg border border-amber-400/50 bg-amber-500/20 px-2 py-1.5 text-[9.5px] font-bold text-amber-200 hover:bg-amber-500/35"
          >
            {anyPolOpen ? 'Close Crossing MOV' : 'Open Crossing MOV'}
          </button>
          <button
            type="button"
            onClick={() => state.flyToPose({ position: [108, 22, -44], target: [86, -1.5, -69] })}
            className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-sky-400/50 bg-sky-500/25 px-2 py-1.5 text-[9.5px] font-bold text-sky-100 hover:bg-sky-500/40"
          >
            <Navigation className="h-3 w-3" />
            Focus Culvert
          </button>
        </div>
      </div>
    );
  }

  if (sel.kind === 'tank') {
    const tk = tankFarmSim.getTankById(sel.id);
    if (!tk) return null;
    const barColor =
      tk.alarmLevel === 'HHH_CUTOFF_95'
        ? 'bg-rose-500'
        : tk.alarmLevel === 'HH_90' || tk.alarmLevel === 'H_85'
          ? 'bg-amber-400'
          : 'bg-emerald-400';

    return (
      <div className={`pointer-events-auto fixed top-[116px] sm:top-[122px] ${cardLeftClass} z-30 ${cardBoxClass} rounded-xl border border-amber-400/50 bg-slate-950/92 p-3 text-slate-100 shadow-2xl backdrop-blur-md`}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-white">
              Tank {tk.code} · {tk.productName}
            </div>
            <div className="mt-0.5 text-[10px] font-medium text-amber-300">
              {tk.operatorCompany} · {tk.dykeId} · {tk.shape.replace('_', ' ')}
            </div>
          </div>
          <button
            type="button"
            onClick={() => state.setSelectedEntity(null)}
            className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-2.5">
          <div className="flex justify-between text-[10px] font-semibold">
            <span>Fill Level ({tk.alarmLevel})</span>
            <span className="font-mono-tech text-cyan-300">
              {Math.round(tk.levelKL).toLocaleString()} / {tk.capacityKL.toLocaleString()} kL ({tk.levelPct.toFixed(1)}%)
            </span>
          </div>
          <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div className={`h-full transition-all ${barColor}`} style={{ width: `${Math.min(100, tk.levelPct)}%` }} />
          </div>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-1.5">
          <div className="rounded border border-white/10 bg-slate-900/75 px-2 py-1">
            <div className="text-[8.5px] uppercase text-slate-400">MOV Manifold Valve</div>
            <div className={`font-mono-tech text-[10px] font-bold ${tk.movOpen ? 'text-emerald-300' : 'text-rose-300'}`}>
              {tk.movOpen ? 'OPEN' : 'CLOSED'}
            </div>
          </div>
          <div className="rounded border border-white/10 bg-slate-900/75 px-2 py-1">
            <div className="text-[8.5px] uppercase text-slate-400">Customs Regime</div>
            <div className="font-mono-tech text-[10px] font-bold text-cyan-200">{tk.customsStatus}</div>
          </div>
          <div className="rounded border border-white/10 bg-slate-900/75 px-2 py-1">
            <div className="text-[8.5px] uppercase text-slate-400">Temp / Pressure</div>
            <div className="font-mono-tech text-[10px] font-bold text-white">
              {tk.tempC.toFixed(1)} C · {tk.pressureBar.toFixed(2)} bar
            </div>
          </div>
          <div className="rounded border border-white/10 bg-slate-900/75 px-2 py-1">
            <div className="text-[8.5px] uppercase text-slate-400">Live Flow</div>
            <div className="font-mono-tech text-[10px] font-bold text-amber-200">
              {tk.flowRateKLHr === 0 ? tk.transferState : `${tk.flowRateKLHr > 0 ? '+' : ''}${tk.flowRateKLHr} kL/hr`}
            </div>
          </div>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => state.toggleTankMov(tk.id)}
            className="cursor-pointer rounded-lg border border-cyan-400/50 bg-cyan-500/20 px-2 py-1.5 text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/35"
          >
            {tk.movOpen ? 'Close MOV Valve' : 'Open MOV Valve'}
          </button>
          {tk.customsStatus !== 'UTILITY_RESERVE' ? (
            <button
              type="button"
              onClick={() => state.toggleTankCustoms(tk.id)}
              className="cursor-pointer rounded-lg border border-amber-400/50 bg-amber-500/20 px-2 py-1.5 text-[10px] font-bold text-amber-200 hover:bg-amber-500/35"
            >
              Toggle Customs
            </button>
          ) : (
            <button
              type="button"
              onClick={() => state.setSelectedEntity({ kind: 'tankFarm', id: 'ZONE-3' })}
              className="cursor-pointer rounded-lg border border-slate-400/40 bg-slate-700/40 px-2 py-1.5 text-[10px] font-bold text-slate-200"
            >
              Zone 3 SCADA
            </button>
          )}
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => state.setPipeXRayActive(!state.pipeXRayActive)}
            className="cursor-pointer rounded-lg border border-sky-400/60 bg-sky-500/20 px-2 py-1 text-[10px] font-bold text-sky-200 transition hover:bg-sky-500/35"
          >
            {state.pipeXRayActive ? 'Exit X-Ray' : 'Blue X-Ray Scan'}
          </button>
          <button
            type="button"
            onClick={() =>
              state.flyToPose({
                position: [tk.pos[0] + 12, 11, tk.pos[2] + 14],
                target: [tk.pos[0], tk.pos[1] + tk.height * 0.5, tk.pos[2]],
              })
            }
            className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/20 px-2 py-1 text-[10px] font-semibold text-cyan-200 transition hover:bg-cyan-500/35"
          >
            <Navigation className="h-3 w-3" />
            Focus Tank
          </button>
        </div>
      </div>
    );
  }

  if (sel.kind === 'tanker') {
    const tl = tankFarmSim.getTankerById(sel.id);
    if (!tl) return null;
    return (
      <div className={`pointer-events-auto fixed top-[116px] sm:top-[122px] ${cardLeftClass} z-30 ${cardBoxClass} rounded-xl border border-orange-400/50 bg-slate-950/92 p-3 text-slate-100 shadow-2xl backdrop-blur-md`}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-white">
              <Truck className="h-3.5 w-3.5 text-orange-400" />
              {tl.id} · {tl.regNumber}
            </div>
            <div className="mt-0.5 text-[10px] font-medium text-orange-300">
              {tl.operator} · {tl.productLabel} ({tl.assignedTankId})
            </div>
          </div>
          <button
            type="button"
            onClick={() => state.setSelectedEntity(null)}
            className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-1.5">
          <div className="rounded border border-white/10 bg-slate-900/75 px-2 py-1">
            <div className="text-[8.5px] uppercase text-slate-400">Duty Phase</div>
            <div className="font-mono-tech text-[9.5px] font-bold text-cyan-300">{tl.phase}</div>
          </div>
          <div className="rounded border border-white/10 bg-slate-900/75 px-2 py-1">
            <div className="text-[8.5px] uppercase text-slate-400">Gantry Bay & Earth</div>
            <div className={`font-mono-tech text-[10px] font-bold ${tl.grounded ? 'text-emerald-300' : 'text-amber-200'}`}>
              BAY-0{tl.assignedBay} · {tl.grounded ? 'GROUNDED' : 'CLEAR'}
            </div>
          </div>
          <div className="rounded border border-white/10 bg-slate-900/75 px-2 py-1">
            <div className="text-[8.5px] uppercase text-slate-400">Volume Loaded</div>
            <div className="font-mono-tech text-[10px] font-bold text-white">
              {tl.loadedKL.toFixed(1)} / {tl.targetKL} kL
            </div>
          </div>
          <div className="rounded border border-white/10 bg-slate-900/75 px-2 py-1">
            <div className="text-[8.5px] uppercase text-slate-400">Weighbridge (MT)</div>
            <div className="font-mono-tech text-[10px] font-bold text-white">
              Tare {tl.tareMT} · Gross {tl.grossMT.toFixed(1)}
            </div>
          </div>
          <div className="rounded border border-white/10 bg-slate-900/75 px-2 py-1">
            <div className="text-[8.5px] uppercase text-slate-400">Destination</div>
            <div className="truncate font-mono-tech text-[9.5px] font-bold text-emerald-300">{tl.destinationLabel}</div>
          </div>
          <div className="rounded border border-white/10 bg-slate-900/75 px-2 py-1">
            <div className="text-[8.5px] uppercase text-slate-400">Dispatch Status</div>
            <div className={`font-mono-tech text-[9.5px] font-bold ${tl.heldByOperator ? 'text-rose-400' : 'text-sky-300'}`}>
              {tl.heldByOperator ? 'OPERATOR HOLD' : `${tl.speed.toFixed(1)} m/s LIVE`}
            </div>
          </div>
        </div>

        <div className="mt-2.5 text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">
          Allocate Task / Reassign Route
        </div>
        <div className="mt-1 grid grid-cols-2 gap-1">
          {(
            [
              { id: 'WATER_BUNKER', label: 'Water Bunker (W-02)' },
              { id: 'POL_NH4B', label: 'POL → NH-4B (T-01)' },
              { id: 'OIL_ZONE5', label: 'Oil → Zone 5 (T-05)' },
              { id: 'LPG_NH4B', label: 'LPG → NH-4B (S-01)' },
            ] as { id: TankerTaskPreset; label: string }[]
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => tankFarmSim.allocateTankerTask(tl.id, opt.id)}
              className="cursor-pointer rounded border border-white/15 bg-slate-900/80 px-1.5 py-1 text-left text-[9.5px] font-medium text-slate-200 transition hover:border-amber-400/60 hover:bg-slate-800"
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => tankFarmSim.toggleTankerHold(tl.id)}
            className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[10.5px] font-semibold transition ${tl.heldByOperator
              ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/35'
              : 'border-amber-400/50 bg-amber-500/20 text-amber-200 hover:bg-amber-500/35'
              }`}
          >
            {tl.heldByOperator ? 'Resume Tanker' : 'Hold Tanker'}
          </button>
          <button
            type="button"
            onClick={() =>
              state.flyToPose({
                position: [tl.x + 8, 6.5, tl.z + 8],
                target: [tl.x, tl.y + 0.7, tl.z],
              })
            }
            className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/20 px-2.5 py-1 text-[10.5px] font-semibold text-cyan-200 transition hover:bg-cyan-500/35"
          >
            <Navigation className="h-3 w-3" />
            Track Lorry
          </button>
        </div>
      </div>
    );
  }

  let title = '';
  let subtitle = '';
  let details: { label: string; value: string }[] = [];
  let flyPose: { position: [number, number, number]; target: [number, number, number] } | null = null;




  if (sel.kind === 'nearby' || sel.kind === 'search') {
    const portInfo = state.shipfinder.portInfo;
    const nearbyMatch = state.nearbyVessels.find((n) => n.mmsi === sel.mmsi);
    const searchMatch =
      state.searchResults.find((r) => r.mmsi === sel.mmsi) ??
      Object.values(state.vesselSearchCache)
        .flat()
        .find((r) => r.mmsi === sel.mmsi);
    const target = nearbyMatch ?? searchMatch;
    if (!target) return null;

    const distanceNm =
      nearbyMatch?.distanceNm ??
      haversineDistanceNm(portInfo.lat, portInfo.lon, target.lat, target.lon);
    const flagDisplay = target.flag
      ? `${target.flagCode ?? ''} · ${target.flag}`.replace(/^ · /, '')
      : target.flagCode || 'Unknown';
    const anchorLabel =
      sel.kind === 'nearby' && state.nearbyMeta.anchorMmsi
        ? `Anchor ${state.nearbyMeta.anchorMmsi}`
        : portInfo.unlocode;

    title = target.name;
    subtitle = `${target.vesselType} · ${sel.kind === 'nearby' ? 'Nearby (10 NM)' : 'Search Result'}`;
    details = [
      { label: 'Flag State', value: flagDisplay },
      {
        label: 'MMSI / IMO',
        value: target.imo ? `${target.mmsi} · IMO ${target.imo}` : target.mmsi,
      },
      { label: 'Call Sign', value: target.callSign || 'N/A' },
      { label: `Dist (${anchorLabel})`, value: `${distanceNm.toFixed(1)} NM` },
      { label: 'Lat / Lon', value: `${target.lat.toFixed(4)}, ${target.lon.toFixed(4)}` },
      {
        label: 'AIS SOG / COG',
        value: `${target.sogKnots.toFixed(1)} kn · ${Math.round(target.cogDeg)}°`,
      },
      { label: 'Nav Status', value: target.navStatus },
      {
        label: 'Latest AIS',
        value: target.lastAisTime ? target.lastAisTime.replace('T', ' ').slice(0, 19) : 'Cached',
      },
    ];
    if (nearbyMatch?.loaM && nearbyMatch?.beamM) {
      details.push({
        label: 'LOA × Beam',
        value: nearbyMatch.draftM
          ? `${nearbyMatch.loaM}m × ${nearbyMatch.beamM}m · ${nearbyMatch.draftM}m`
          : `${nearbyMatch.loaM}m × ${nearbyMatch.beamM}m`,
      });
    }
    if (nearbyMatch?.destination || nearbyMatch?.destCode) {
      const destVal = [nearbyMatch.destination, nearbyMatch.destCode].filter(Boolean).join(' · ');
      details.push({ label: 'Destination', value: destVal });
    }
  } else if (sel.kind === 'dock') {

    const d = state.docks.find((item) => item.id === sel.id);
    if (!d) return null;
    const assigned = state.vessels.find((v) => v.id === d.assignedVesselId);
    title = d.name;
    subtitle = `Class: ${d.sizeClass} (${d.sizeClass === 'BIG' ? 'Accepts BIG/SMALL' : 'SMALL ONLY'})`;
    details = [
      { label: 'Assigned Ship', value: assigned ? assigned.name : 'Available' },
      { label: 'Cargo Route', value: assigned ? assigned.cargoCategory : 'Standby' },
      { label: 'STS Cranes', value: `${d.craneIds.length} Assigned` },
      { label: 'Berth Length', value: `${d.length}m` },
    ];
    const [cx, cz] = localToWorldXZ(d.x, d.z, d.rotY, 22, 16);
    flyPose = { position: [cx, 24, cz], target: [d.x, 2, d.z] };
  } else if (sel.kind === 'terminal') {
    const t = TERMINAL_SPECS.find((item) => item.id === sel.id);
    if (t) {
      title = `${t.id} — ${t.name}`;
      subtitle = t.verified;
      details = [
        { label: 'Quay Length', value: `${t.quayM} m` },
        { label: 'Max Draft', value: `${t.draftM} m` },
        { label: 'Capacity', value: t.capacityTeu },
        { label: 'Backup Yard', value: `${t.yardHa} ha` },
      ];
    } else {
      const sec = ALL_BASE_SECTIONS.find((s) => s.id === sel.id);
      if (!sec) return null;
      title = sec.name;
      subtitle = `${sec.code} · ${sec.kind.toUpperCase()}`;
      details = [
        { label: 'Metrics', value: sec.metrics },
        { label: 'Zone Summary', value: sec.description },
      ];
    }
  } else if (sel.kind === 'crane') {
    const c = state.cranes.find((item) => item.id === sel.id);
    if (!c) return null;
    title = `Crane ${c.code}`;
    subtitle = `${c.dockId} (${c.sizeClass}) · ${c.status}`;
    details = [
      { label: 'Operator', value: c.operator },
      { label: 'Shift Manager', value: c.shiftManager },
      { label: 'Health / Moves', value: `${c.healthPct}% · ${c.movesPerHr}/hr` },
      { label: 'Linked Fleet', value: c.assignedVehicleId },
    ];
    flyPose = { position: [c.x + 14, 14, c.z + 14], target: [c.x, 4, c.z] };
  } else if (sel.kind === 'block') {
    const b = state.blocks.find((item) => item.id === sel.id);
    if (!b) return null;
    const res = b.reservedInbound ?? 0;
    const free = Math.max(0, b.totalCapacity - b.occupied - res);
    const pctFull = Math.min(100, Math.round(((b.occupied + res) / Math.max(1, b.totalCapacity)) * 100));
    title = `Yard · ${b.name}`;
    subtitle = `${b.role} · ${b.rtgCount} RTG Cranes (${pctFull}% Full)`;
    details = [
      { label: 'Occ / Max TEU', value: `${b.occupied} / ${b.totalCapacity} TEU` },
      { label: 'Reserved / Free', value: `${res} Res · ${free} Free` },
      { label: 'Stack Balance', value: b.balanceLabel ?? 'Balanced' },
      { label: 'Tier Spread', value: b.tierSpread ?? 'T2–T4' },
      { label: 'Overflow Routing', value: b.overflowTo ? `Active → ${b.overflowTo}` : pctFull >= 85 ? 'At Threshold (>=85%)' : 'Nominal (<85%)' },
      { label: 'RTG / Load %', value: `${b.rtgCount} RTGs · ${pctFull}%` },
    ];
    flyPose = { position: [b.xCenter + 14, 16, b.zCenter + 22], target: [b.xCenter, 2, b.zCenter] };
  } else if (sel.kind === 'zone') {
    const z = JNPT_MASTER_ZONES.find((item) => item.code === sel.id);
    if (!z) return null;
    title = `${z.code} — ${z.title}`;
    subtitle = 'JNPA Comprehensive Master Plan (3,402.95 ha)';

    if (z.code === 'ZONE 2') {
      const wx = WEATHER_PRESETS[state.weatherMode];
      const vegState =
        state.weatherMode === 'SUMMER_HAZE'
          ? 'Summer Scrub / Dry Ridge'
          : wx.rainIntensity > 0.2
            ? 'Lush Monsoon Emerald'
            : 'Dry Konkan Winter Olive';
      const pondLevel =
        wx.rainIntensity > 0.4 ? '86% (Active Runoff)' : state.weatherMode === 'SUMMER_HAZE' ? '34%' : '52%';
      const vtsState = state.weatherAffectsOps && state.weatherMode === 'CYCLONE_ALERT' ? 'WIND STANDBY' : 'ACTIVE';
      const vtsSolarFactor = state.nightMode
        ? 0
        : state.weatherMode === 'CLEAR_WINTER' || state.weatherMode === 'SUMMER_HAZE'
          ? 0.94
          : Math.max(0.18, 0.85 - wx.rainIntensity * 0.65 - (state.weatherMode === 'COASTAL_FOG' ? 0.35 : 0));
      const vtsSolarKw = Math.round(64 * vtsSolarFactor);
      details = [
        { label: 'Official Area', value: z.area },
        { label: 'Canopy Cover %', value: '78% · Multi-Tier Konkan' },
        { label: 'Vegetation State', value: vegState },
        { label: 'VTS Radar & Wind', value: `${vtsState} · ${wx.windDirDeg}° / ${wx.windKnots} kt` },
        { label: 'VTS Solar PV', value: `${vtsSolarKw} kW · Roof + MET Cage` },
        { label: 'Retention Pond', value: `${pondLevel} · ZONE 8 Buffer` },
      ];
      flyPose = { position: [120, 26, 98], target: [142, 4, 52] };
    } else if (z.code === 'ZONE 5') {
      const sezIds = ['SEZ-E1', 'SEZ-E2', 'SEZ-E3', 'SEZ-E4'] as const;
      let occ = 0;
      let res = 0;
      let maxCap = 0;
      sezIds.forEach((sid) => {
        const snap = getBlockCapacitySnapshot(sid);
        occ += snap.occupiedTEU;
        res += snap.reservedInboundTEU;
        maxCap += snap.maxCapacityTEU;
      });
      const free = Math.max(0, maxCap - occ - res);
      const pct = Math.min(100, Math.round(((occ + res) / Math.max(1, maxCap)) * 100));
      let sezTrucks = 0;
      for (let i = 0; i < truckAgents.length; i++) {
        const tk = truckAgents[i];
        if (tk.sourceBayId.startsWith('SEZ-') || tk.destBayId.startsWith('SEZ-') || tk.currNodeId.startsWith('SEZ_')) {
          sezTrucks++;
        }
      }
      const wx = WEATHER_PRESETS[state.weatherMode];
      const solarFactor = state.nightMode
        ? 0
        : state.weatherMode === 'CLEAR_WINTER' || state.weatherMode === 'SUMMER_HAZE'
          ? 0.94
          : Math.max(0.18, 0.85 - wx.rainIntensity * 0.65 - (state.weatherMode === 'COASTAL_FOG' ? 0.35 : 0));
      const solarKw = Math.round(480 * solarFactor);
      details = [
        { label: 'Official Area', value: z.area },
        { label: 'Export Stock (E1–E4)', value: `${occ} Occ · ${res} Res · ${free} Free/${maxCap} (${pct}%)` },
        { label: 'CFS-01 & CFS-02', value: '10 Active Bays · 3 Forklifts' },
        { label: 'Serving ITV Fleet', value: `${sezTrucks} Active Trucks (44/44 Pool)` },
        { label: 'EV Charging & Yard', value: '4 Solar Slots (150 kW) · RS-SEZ-01' },
        { label: 'Gate 05 / Solar', value: `ACTIVE · ${solarKw} kW Rooftop PV` },
      ];
      flyPose = { position: [152, 26, -6], target: [188, 2, -40] };
    } else if (z.code === 'ZONE 8') {
      const stormHide = state.weatherAffectsOps && (state.weatherMode === 'SW_MONSOON' || state.weatherMode === 'CYCLONE_ALERT');
      details = [
        { label: 'Official Area', value: `${z.area} · CRZ-IA` },
        { label: 'Habitat Reserve', value: 'Rhizophora Prop-Root & Mudflats' },
        { label: 'Tidal Creek State', value: stormHide ? 'Monsoon High Surge' : 'Intertidal Estuarine' },
        { label: 'Coastal Wildlife', value: stormHide ? '8 Egrets (Storm Shelter)' : '8 Coastal Egrets Gliding' },
      ];
      flyPose = { position: [42, 22, -62], target: [26, 1.5, -96] };
    } else {
      details = [
        { label: 'Official Area', value: z.area },
        { label: 'Zone Color Code', value: z.color.toUpperCase() },
        { label: 'Coordinates', value: `${z.center[0]}E, ${z.center[1]}S` },
        { label: 'Footprint', value: `${z.size[0] * 10}m × ${z.size[1] * 10}m` },
      ];
      flyPose = {
        position: [z.center[0] + 48, 42, z.center[1] + 56],
        target: [z.center[0], 2, z.center[1]],
      };
    }
  }

  return (
    <div className={`pointer-events-auto fixed top-[116px] sm:top-[122px] ${cardLeftClass} z-30 ${cardBoxClass} rounded-xl border border-cyan-400/40 bg-slate-950/92 p-3 text-slate-100 shadow-2xl backdrop-blur-md`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="break-words text-xs font-bold leading-snug text-white">{title}</div>
          <div className="mt-0.5 break-words text-[10px] font-medium text-cyan-300">{subtitle}</div>
        </div>
        <button
          type="button"
          onClick={() => state.setSelectedEntity(null)}
          className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-1.5">
        {details.map((d) => (
          <div key={d.label} className="rounded-md border border-white/10 bg-slate-800/60 px-2 py-1">
            <div className="text-[8.5px] uppercase text-slate-400">{d.label}</div>
            <div className="break-words font-mono-tech text-[10px] font-semibold leading-snug text-white">{d.value}</div>
          </div>
        ))}
      </div>

      {flyPose && (
        <button
          type="button"
          onClick={() => state.flyToPose(flyPose!)}
          className="mt-2 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/20 px-2.5 py-1 text-[10.5px] font-semibold text-cyan-200 transition hover:bg-cyan-500/35"
        >
          <Navigation className="h-3 w-3" />
          Focus Camera
        </button>
      )}
    </div>
  );
}
