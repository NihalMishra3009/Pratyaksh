import React, { useMemo, useState } from 'react';
import { AlertTriangle, Container, Database, Gauge, Pause, Play, Radio, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { usePortStore } from '../../store/usePortStore';
import { OFFICIAL_PORT_LAND_METRICS } from '../../utils/gisProjection';
import {
  getContainersByLifecycleBucket,
  ledgerCategoryToStoreCategory,
  shippingLineToPbrBrand,
  SHIPPING_LINE_LABEL,
  type ContainerEntity,
  type LifecycleBucketId,
} from '../../simulation/containerLedger';
import { IMD_BADGE_STYLES, WEATHER_PRESETS } from '../../simulation/weatherConfig';
import { liveTrainLocos, liveTruckTelemetry } from '../three/step3/step3Sync';
import { liveVesselPoses } from '../three/step3/Step3Ships';

const SPEEDS: (0.5 | 1 | 2 | 4)[] = [0.5, 1, 2, 4];

function describeLocation(c: ContainerEntity): string {
  if (c.location.shipId) return `${c.location.shipId} · Bay ${c.location.bay ?? 1} T${c.location.tier ?? 1}`;
  if (c.location.truckId) return `${c.location.truckId} · On Road`;
  if (c.location.trainId) return `${c.location.trainId} · W#${String((c.location.wagonIndex ?? 0) + 1).padStart(2, '0')}`;
  if (c.location.warehouseId) return `${c.location.warehouseId} · Rack ${c.location.rackSlot ?? 0}`;
  if (c.location.yardBlock) return `${c.location.yardBlock} · R${c.location.yardRow ?? 1} T${c.location.yardTier ?? 1}`;
  if (c.location.craneId) return `Crane ${c.location.craneId}`;
  return c.state.replace(/_/g, ' ');
}

export const BottomFloatingDock = React.memo(function BottomFloatingDock() {
  const {
    fullView,
    mobilePanel,
    setMobilePanel,
    lifecycle,
    lifecycleMovesPerMin,
    eventStream,
    eventFilter,
    setEventFilter,
    simPaused,
    simSpeed,
    toggleSimPause,
    setSimSpeed,
    weatherMode,
    gisAudit,
    showDataAudit,
    setShowDataAudit,
    selectContainer,
    setSelectedEntity,
    flyToPose,
    vessels,
    blocks,
    warehouses,
    docks,
  } = usePortStore(
    useShallow((s) => ({
      fullView: s.fullView,
      mobilePanel: s.mobilePanel,
      setMobilePanel: s.setMobilePanel,
      lifecycle: s.lifecycle,
      lifecycleMovesPerMin: s.lifecycleMovesPerMin,
      eventStream: s.eventStream,
      eventFilter: s.eventFilter,
      setEventFilter: s.setEventFilter,
      simPaused: s.simPaused,
      simSpeed: s.simSpeed,
      toggleSimPause: s.toggleSimPause,
      setSimSpeed: s.setSimSpeed,
      weatherMode: s.weatherMode,
      gisAudit: s.gisAudit,
      showDataAudit: s.showDataAudit,
      setShowDataAudit: s.setShowDataAudit,
      selectContainer: s.selectContainer,
      setSelectedEntity: s.setSelectedEntity,
      flyToPose: s.flyToPose,
      vessels: s.vessels,
      blocks: s.blocks,
      warehouses: s.warehouses,
      docks: s.docks,
    }))
  );

  const [openBucket, setOpenBucket] = useState<LifecycleBucketId | null>(null);
  const wxPreset = WEATHER_PRESETS[weatherMode];
  const showImdRibbon =
    weatherMode === 'COASTAL_FOG' || weatherMode === 'SW_MONSOON' || weatherMode === 'CYCLONE_ALERT';

  const bucketItems = useMemo(() => {
    if (!openBucket) return [];
    return getContainersByLifecycleBucket(openBucket, 36);
  }, [openBucket, lifecycle]);

  const filteredEvents = useMemo(() => {
    if (eventFilter === 'ALL') return eventStream;
    if (eventFilter === 'ALERTS') return eventStream.filter((e) => e.tag === 'ALERT');
    if (eventFilter === 'WEATHER') return eventStream.filter((e) => e.tag === 'WEATHER');
    return eventStream.filter((e) => e.tag !== 'WEATHER' && e.tag !== 'ALERT');
  }, [eventStream, eventFilter]);

  const handleFocusContainer = (c: ContainerEntity) => {
    let wx = 10;
    let wy = 2.0;
    let wz = 0;
    let rotY = 0;
    let carrierKind: 'yard' | 'truck' | 'ship' | 'train' = 'yard';
    let carrierId = 'BLOCK-A';

    if (c.location.truckId) {
      const tr = liveTruckTelemetry.get(c.location.truckId);
      if (tr) {
        wx = tr.x;
        wy = tr.y + 0.5;
        wz = tr.z;
        rotY = tr.rotY;
      }
      carrierKind = 'truck';
      carrierId = c.location.truckId;
    } else if (c.location.shipId) {
      const vp = liveVesselPoses.get(c.location.shipId);
      const sv = vessels.find((v) => v.id === c.location.shipId);
      wx = vp?.x ?? sv?.x ?? -40;
      wz = vp?.z ?? sv?.z ?? 0;
      wy = 2.4;
      carrierKind = 'ship';
      carrierId = c.location.shipId;
    } else if (c.location.trainId) {
      const lp = liveTrainLocos.get(c.location.trainId);
      wx = lp?.x ?? 68;
      wz = lp?.z ?? 18;
      wy = 1.6;
      carrierKind = 'train';
      carrierId = c.location.trainId;
    } else if (c.location.warehouseId) {
      const wh = warehouses.find((w) => w.id === c.location.warehouseId);
      wx = wh?.xCenter ?? 52;
      wz = wh?.zCenter ?? -4;
      wy = 1.6;
      carrierKind = 'yard';
      carrierId = c.location.warehouseId;
    } else if (c.location.yardBlock) {
      const blk = blocks.find((b) => b.id === c.location.yardBlock);
      wx = blk?.xCenter ?? 10;
      wz = blk?.zCenter ?? 0;
      wy = 1.8;
      carrierKind = 'yard';
      carrierId = c.location.yardBlock;
    }

    selectContainer({
      id: c.id,
      isoNumber: c.id,
      brand: shippingLineToPbrBrand(c.shippingLine),
      brandLabel: SHIPPING_LINE_LABEL[c.shippingLine],
      colorHex: c.colorHex,
      sizeType: "40' High-Cube",
      category: ledgerCategoryToStoreCategory(c.category),
      contents: c.cargoDescription,
      grossWeightMt: `${c.weightMT.toFixed(1)} MT`,
      sealId: c.sealId,
      carrierKind,
      carrierId,
      locationText: describeLocation(c),
      worldPos: [wx, wy, wz],
      rotY,
    });
    flyToPose({ position: [wx + 12, wy + 10, wz + 12], target: [wx, wy, wz] });
  };

  const handleFocusEvent = (ev: (typeof eventStream)[number]) => {
    if (!ev.focusKind || !ev.focusId) return;
    if (ev.focusKind === 'dock') {
      const d = docks.find((x) => x.id === ev.focusId);
      if (d) {
        setSelectedEntity({ kind: 'dock', id: d.id });
        flyToPose({ position: [d.x + 18, 20, d.z + 18], target: [d.x, 2, d.z] });
      }
    } else if (ev.focusKind === 'vessel') {
      const v = vessels.find((x) => x.id === ev.focusId);
      setSelectedEntity({ kind: 'vessel', id: ev.focusId });
      if (v) flyToPose(v.cameraPose);
    } else if (ev.focusKind === 'warehouse') {
      const w = warehouses.find((x) => x.id === ev.focusId);
      setSelectedEntity({ kind: 'warehouse', id: ev.focusId });
      if (w) flyToPose({ position: [w.xCenter - 22, 13.5, w.zCenter + 15], target: [w.xCenter - 1, 1.6, w.zCenter] });
    } else if (ev.focusKind === 'rail') {
      setSelectedEntity({ kind: 'rail', id: ev.focusId });
      const lp = liveTrainLocos.get(ev.focusId);
      flyToPose(lp ? { position: [lp.x + 24, lp.y + 16, lp.z + 24], target: [lp.x, 1.5, lp.z] } : { position: [102, 24, 68], target: [70, 2, 14] });
    } else if (ev.focusKind === 'crane') {
      setSelectedEntity({ kind: 'crane', id: ev.focusId });
    }
  };

  const mobileOpen = mobilePanel === 'ops' && !fullView;

  return (
    <section
      className={`fixed right-2 bottom-[62px] left-2 z-40 max-h-[62dvh] overflow-y-auto hud-scroll rounded-xl border border-white/12 bg-slate-950/90 px-2.5 py-2 text-slate-100 shadow-2xl backdrop-blur-md transition-all duration-300 ease-out lg:right-[296px] lg:bottom-2 lg:left-[292px] lg:max-h-none lg:overflow-visible lg:bg-slate-950/84 lg:py-1.5 ${
        fullView
          ? 'pointer-events-none translate-y-24 opacity-0'
          : mobileOpen
            ? 'pointer-events-auto translate-y-0 opacity-100'
            : 'pointer-events-none translate-y-24 opacity-0 lg:pointer-events-auto lg:translate-y-0 lg:opacity-100'
      }`}
    >
      <div className="mb-1.5 flex items-center justify-between border-b border-white/10 pb-1 lg:hidden">
        <span className="text-[10.5px] font-bold tracking-wider text-cyan-200 uppercase">
          Lifecycle, Events & Speed
        </span>
        <button
          type="button"
          onClick={() => setMobilePanel('none')}
          aria-label="Close operations panel"
          className="cursor-pointer rounded p-1 text-slate-300 hover:bg-white/10 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      {/* Compact IMD Alert Ribbon during Coastal Fog, SW Monsoon, or Cyclone */}
      {showImdRibbon && (
        <div className={`mb-1.5 flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1 text-[9.5px] ${IMD_BADGE_STYLES[wxPreset.imdAlert]}`}>
          <span className="flex items-center gap-1.5 truncate font-semibold">
            <AlertTriangle className="h-3 w-3 shrink-0" />
            <span className="truncate">{wxPreset.imdBulletin}</span>
          </span>
          <span className="shrink-0 font-mono-tech text-[8.5px] font-bold">
            {wxPreset.windKnots}kn · {wxPreset.rainMmHr}mm/h · {wxPreset.visibilityKm}km
          </span>
        </div>
      )}

      {/* Interactive Drill-Down Container Feed Popover */}
      {openBucket && (
        <div className="mb-2 rounded-lg border border-cyan-400/40 bg-slate-950/94 p-2 text-[9.5px] shadow-2xl">
          <div className="mb-1.5 flex items-center justify-between border-b border-white/10 pb-1">
            <span className="font-bold text-cyan-300 uppercase">
              Live Container Feed · {lifecycle.find((l) => l.bucket === openBucket)?.stage} ({bucketItems.length} shown)
            </span>
            <button
              type="button"
              onClick={() => setOpenBucket(null)}
              className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          <div className="grid max-h-28 grid-cols-3 gap-1 overflow-y-auto hud-scroll pr-0.5">
            {bucketItems.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => handleFocusContainer(c)}
                className="flex cursor-pointer items-center justify-between gap-1.5 rounded border border-white/10 bg-slate-900/75 px-1.5 py-1 text-left transition hover:border-cyan-400/55 hover:bg-cyan-500/15"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    <span className="inline-block h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: c.colorHex }} />
                    <span className="truncate font-mono-tech text-[9px] font-bold text-white">{c.id}</span>
                  </div>
                  <div className="truncate text-[8px] text-slate-300">{describeLocation(c)}</div>
                </div>
                <span className="shrink-0 font-mono-tech text-[8px] text-cyan-300">{c.weightMT.toFixed(0)}T</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {showDataAudit && (
        <div className="mb-2 rounded-lg border border-cyan-400/40 bg-slate-950/92 p-2.5 text-[9.5px] text-slate-200">
          <div className="mb-1.5 flex items-center justify-between border-b border-white/10 pb-1">
            <span className="font-bold text-cyan-300">
              DATA INTEGRITY AUDIT · OSM GEOJSON ({gisAudit.totalFeatures} features) vs ASSUMED PARAMETERS
            </span>
            <button
              type="button"
              onClick={() => setShowDataAudit(false)}
              className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="font-semibold text-emerald-300">OSM Verified Vectors (`/data/jnpa_osm.geojson`):</div>
              <div className="mt-0.5 font-mono-tech text-[9px] text-slate-300">
                Piers/Bridges: {gisAudit.piers} · Roads: {gisAudit.roads} · Railways: {gisAudit.railways} · Buildings: {gisAudit.buildings} · Storage Tanks: {gisAudit.tanks} · Coastlines/Water: {gisAudit.coastlines + gisAudit.water}
              </div>
              <div className="mt-0.5 text-[9px] text-slate-400">
                Official Port Total: {OFFICIAL_PORT_LAND_METRICS.totalHa} ha · SEZ {OFFICIAL_PORT_LAND_METRICS.sezHa} ha · Mangroves {OFFICIAL_PORT_LAND_METRICS.mangrovesHa} ha.
              </div>
            </div>
            <div>
              <div className="font-semibold text-amber-300">Simulated Flows & Heights:</div>
              <div className="mt-0.5 text-[9px] text-slate-300">
                All container handoffs, berth schedules, rain/wind physics, and 5-track ICD train dispatches are live-computed in the ledger & simulation loop.
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 items-center gap-2.5 lg:grid-cols-12 lg:gap-3">
        <div className="border-b border-white/10 pb-2 lg:col-span-5 lg:border-r lg:border-b-0 lg:pr-3 lg:pb-0">
          <div className="mb-1 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[9.5px] font-bold tracking-wider text-cyan-300 uppercase">
              <Container className="h-3 w-3" />
              CONTAINER LIFECYCLE MONITOR
            </span>
            <span className="font-mono-tech text-[8px] text-emerald-300">
              {lifecycleMovesPerMin} moves/min · Click stage
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1 text-center">
            {lifecycle.map((item) => {
              const active = openBucket === item.bucket;
              return (
                <button
                  key={item.bucket}
                  type="button"
                  onClick={() => setOpenBucket(active ? null : item.bucket)}
                  className={`cursor-pointer rounded-md border px-1 py-1 transition ${
                    active
                      ? 'border-cyan-400 bg-cyan-500/25'
                      : 'border-white/10 bg-slate-800/60 hover:border-cyan-400/45'
                  }`}
                >
                  <div className="font-mono-tech text-[11px] font-bold text-white">{item.count}</div>
                  <div className="truncate text-[7.5px] font-medium text-slate-300">{item.stage}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="border-b border-white/10 pb-2 lg:col-span-4 lg:border-r lg:border-b-0 lg:pr-3 lg:pb-0">
          <div className="mb-1 flex items-center justify-between gap-1">
            <span className="flex items-center gap-1.5 text-[9.5px] font-bold tracking-wider text-emerald-300 uppercase">
              <Radio className="h-3 w-3" />
              LIVE EVENT STREAM
            </span>
            <div className="flex gap-0.5 text-[7.5px] font-bold">
              {(['ALL', 'OPS', 'ALERTS', 'WEATHER'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setEventFilter(f)}
                  className={`cursor-pointer rounded px-1 py-0.5 transition ${
                    eventFilter === f ? 'bg-cyan-500/30 text-cyan-200' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
          <div className="max-h-[42px] space-y-0.5 overflow-y-auto hud-scroll text-[9px]">
            {filteredEvents.slice(0, 4).map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => handleFocusEvent(ev)}
                className={`flex w-full items-start gap-1.5 text-left leading-tight text-slate-200 ${
                  ev.focusId ? 'cursor-pointer hover:text-cyan-200' : 'cursor-default'
                }`}
              >
                <span className="shrink-0 font-mono-tech text-[8.5px] text-cyan-300">{ev.time}</span>
                <span className="truncate">{ev.message}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-3">
          <div className="mb-1 flex items-center justify-between text-[9px] font-bold tracking-wider text-amber-200 uppercase">
            <span className="flex items-center gap-1">
              <Gauge className="h-3 w-3" />
              SIMULATION SPEED
            </span>
            <span className="font-mono-tech text-[9px] text-white">
              {simPaused ? 'PAUSED' : `${simSpeed}× LIVE`}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={toggleSimPause}
              className={`inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-0.5 text-[9px] font-bold transition ${
                simPaused
                  ? 'border-amber-400/60 bg-amber-500/25 text-amber-200'
                  : 'border-emerald-400/45 bg-emerald-500/20 text-emerald-200'
              }`}
            >
              {simPaused ? <Play className="h-2.5 w-2.5" /> : <Pause className="h-2.5 w-2.5" />}
              {simPaused ? 'Resume' : 'Pause'}
            </button>
            {SPEEDS.map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => setSimSpeed(spd)}
                className={`flex-1 cursor-pointer rounded border py-0.5 font-mono-tech text-[9px] font-bold transition ${
                  simSpeed === spd && !simPaused
                    ? 'border-cyan-400 bg-cyan-500/30 text-white'
                    : 'border-white/10 bg-slate-800/70 text-slate-300 hover:border-white/25'
                }`}
              >
                {spd}×
              </button>
            ))}
          </div>
          <div className="mt-1 flex items-center justify-between gap-1 text-[8px]">
            <button
              type="button"
              onClick={() => setShowDataAudit(!showDataAudit)}
              className="inline-flex cursor-pointer items-center gap-1 rounded border border-cyan-400/35 bg-cyan-500/15 px-1.5 py-0.5 font-semibold text-cyan-200 hover:bg-cyan-500/30"
            >
              <Database className="h-2.5 w-2.5" />
              Data Audit ({gisAudit.totalFeatures})
            </button>
            <span className="text-slate-400">© OpenStreetMap</span>
          </div>
        </div>
      </div>
    </section>
  );
});
