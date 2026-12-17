import { useEffect, useState } from 'react';
import { Anchor, Box, EyeOff, Navigation, Package, Ship, Train, Truck, X } from 'lucide-react';
import { localToWorldXZ, usePortStore } from '../../store/usePortStore';
import {
  buildDeterministicContainerManifest,
  buildVesselContainerManifestList,
} from '../../utils/containerManifest';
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

  useEffect(() => {
    if (sel.kind !== 'vehicle' && sel.kind !== 'vessel') return;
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
      <div className="pointer-events-auto fixed top-[122px] left-[292px] z-30 w-80 rounded-xl border border-cyan-400/50 bg-slate-950/90 p-3 text-slate-100 shadow-2xl backdrop-blur-md">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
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
      <div className="pointer-events-auto fixed top-[122px] left-[292px] z-30 w-80 rounded-xl border border-cyan-400/50 bg-slate-950/90 p-3 text-slate-100 shadow-2xl backdrop-blur-md">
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
          {v && v.status === 'BERTHED' && (
            <button
              type="button"
              onClick={() => state.departVessel(v.id)}
              className="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-amber-400/45 bg-amber-500/25 px-2 py-1 text-[10px] font-bold text-amber-200 transition hover:bg-amber-500/40"
            >
              <Anchor className="h-3 w-3" />
              Depart to Ocean
            </button>
          )}
          {v && v.status === 'ARRIVING' && freeCompatibleDock && (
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
      <div className="pointer-events-auto fixed top-[122px] left-[292px] z-30 w-80 rounded-xl border border-slate-700/50 bg-slate-950/85 p-3 text-slate-100 shadow-2xl backdrop-blur-md">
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
            <div className="text-[8px] uppercase text-slate-400">Live Route (Origin → Destination)</div>
            <div className="text-[10px] font-semibold text-cyan-200">
              {live?.originLabel ?? v?.assignedCrane} → {live?.destination ?? v?.destination}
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
                state.selectContainer(
                  buildDeterministicContainerManifest({
                    id: live.containerId,
                    brand: live.brand,
                    category: live.category,
                    carrierKind: 'truck',
                    carrierId: truckId,
                    locationText: `Carried by ${truckId} → ${live.destination}`,
                    worldPos: [live.x, live.y + 0.51, live.z],
                    rotY: live.rotY,
                  })
                )
              }
              className="mt-1 flex w-full cursor-pointer items-center justify-between rounded bg-slate-900/70 px-2 py-1 text-left transition hover:bg-cyan-500/20"
            >
              <span className="font-mono-tech text-[10.5px] font-bold text-white">{live.containerIso}</span>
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
      <div className="pointer-events-auto fixed top-[122px] left-[292px] z-30 w-80 rounded-xl border border-emerald-400/50 bg-slate-950/90 p-3 text-slate-100 shadow-2xl backdrop-blur-md">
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
            disabled={tr.status === 'DEPARTING' || tr.status === 'ARRIVING'}
            onClick={() => state.dispatchTrain(tr.id)}
            className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold transition ${
              tr.status === 'DEPARTING' || tr.status === 'ARRIVING'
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
      <div className="pointer-events-auto fixed top-[122px] left-[292px] z-30 w-80 rounded-xl border border-cyan-400/50 bg-slate-950/88 p-3 text-slate-100 shadow-2xl backdrop-blur-md">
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

  let title = '';
  let subtitle = '';
  let details: { label: string; value: string }[] = [];
  let flyPose: { position: [number, number, number]; target: [number, number, number] } | null = null;

  if (sel.kind === 'dock') {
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
    const free = b.totalCapacity - b.occupied;
    title = `Open Yard · ${b.name}`;
    subtitle = `${b.role} · ${b.rtgCount} RTG Cranes`;
    details = [
      { label: 'Free Space', value: `${free} TEU` },
      { label: 'Occupied', value: `${b.occupied}/${b.totalCapacity} TEU` },
      { label: 'RTG Units', value: `${b.rtgCount} Active` },
      { label: 'Congestion', value: `+${state.whatIf.yardCongestion}%` },
    ];
    flyPose = { position: [b.xCenter + 12, 14, b.zCenter + 22], target: [b.xCenter, 2, b.zCenter] };
  } else if (sel.kind === 'zone') {
    const z = JNPT_MASTER_ZONES.find((item) => item.code === sel.id);
    if (!z) return null;
    title = `${z.code} — ${z.title}`;
    subtitle = 'JNPA Comprehensive Master Plan (3,402.95 ha)';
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

  return (
    <div className="pointer-events-auto fixed top-[122px] left-[292px] z-30 w-68 rounded-xl border border-cyan-400/40 bg-slate-950/88 p-3 text-slate-100 shadow-2xl backdrop-blur-md">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-xs font-bold text-white">{title}</div>
          <div className="text-[10px] font-medium text-cyan-300">{subtitle}</div>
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
            <div className="truncate font-mono-tech text-[10px] font-semibold text-white">{d.value}</div>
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
