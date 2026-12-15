import { EyeOff, Navigation, Truck, X } from 'lucide-react';
import { getRouteTargetForCategory, localToWorldXZ, usePortStore } from '../../store/usePortStore';
import { TERMINAL_SPECS } from '../../utils/gisProjection';
import { ALL_BASE_SECTIONS } from '../three/base/jnpaBaseSections';
import { JNPT_MASTER_ZONES } from '../three/LandUseZones3D';
import { EXTRA_SHIPS_INFO, liveVesselPoses } from '../three/step3/Step3Ships';

export function EntityInspectorCard() {
  const sel = usePortStore((s) => s.selectedEntity);
  if (!sel) return null;
  return <EntityInspectorCardInner sel={sel} />;
}

function EntityInspectorCardInner({ sel }: { sel: NonNullable<ReturnType<typeof usePortStore.getState>['selectedEntity']> }) {
  const state = usePortStore();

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

  if (sel.kind === 'vessel') {
    const v = state.vessels.find((item) => item.id === sel.id);
    if (v) {
      const route = getRouteTargetForCategory(v.cargoCategory, state.warehouses, state.blocks, state.whatIf.railPriority);
      title = v.name;
      subtitle = `${v.sizeClass} · ${v.berthLabel}`;
      details = [
        { label: 'Cargo Category', value: v.cargoCategory },
        { label: 'Route Target', value: route.label },
        { label: 'Volume / Unloaded', value: `${v.teu} TEU · ${Math.round(v.unloadedPct)}%` },
        { label: 'Status', value: v.status },
      ];
      flyPose = v.cameraPose;
    } else {
      const ex = EXTRA_SHIPS_INFO[sel.id];
      if (!ex) return null;
      title = ex.name;
      subtitle = `${ex.sizeClass} · ${ex.berthLabel}`;
      details = [
        { label: 'Cargo Category', value: ex.cargoCategory },
        { label: 'Vessel ID', value: sel.id },
        { label: 'Volume / Progress', value: `${ex.teu} TEU · ${ex.unloadedPct}%` },
        { label: 'Status', value: ex.status },
      ];
      const pose = liveVesselPoses.get(sel.id);
      if (pose) {
        flyPose = { position: [pose.x + 18, 12, pose.z + 18], target: [pose.x, 1.5, pose.z] };
      }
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
  } else if (sel.kind === 'vehicle') {
    const v = state.vehicles.find((item) => item.id === sel.id);
    if (!v) return null;
    title = `Tractor ${v.id} (#${v.cabNumber})`;
    subtitle = `${v.status} · ${v.assignedCrane} → ${v.destination}`;
    details = [
      { label: 'Driver', value: v.driver },
      { label: 'Cargo Category', value: v.cargoCategory },
      { label: 'Fuel Level', value: `${v.fuelPct}%` },
      { label: 'Box Brand', value: v.cargoBrand.toUpperCase() },
    ];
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
  } else if (sel.kind === 'rail') {
    title = 'JNPT Multi-Track ICD Rail Terminal';
    subtitle = 'WAG-9 Electric Rake · 25kV OHE · 3 RMGs';
    details = [
      { label: 'Wagons Loaded', value: `${state.railLoadedWagons}/${state.railTotalWagons} TEU` },
      { label: 'Active Track', value: 'Siding 03 · 1,676mm' },
      { label: 'Dispatches', value: `${state.trainDispatchCount} Rakes` },
      { label: 'Corridor', value: state.whatIf.railPriority ? 'DFC Express' : 'Panvel Mainline' },
    ];
    flyPose = { position: [102, 24, 68], target: [70, 2, 14] };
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
      {sel.kind === 'rail' && (
        <div className="mt-1.5 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => state.loadRailWagon()}
            className="cursor-pointer rounded-lg border border-white/15 bg-slate-800/80 px-2 py-1 text-[10px] font-semibold text-slate-200 transition hover:bg-slate-700"
          >
            + Load Wagon
          </button>
          <button
            type="button"
            onClick={() => state.dispatchTrain()}
            className="cursor-pointer rounded-lg bg-emerald-400 px-2 py-1 text-[10px] font-bold text-slate-950 transition hover:bg-emerald-300"
          >
            🚂 Dispatch Rake
          </button>
        </div>
      )}
    </div>
  );
}
