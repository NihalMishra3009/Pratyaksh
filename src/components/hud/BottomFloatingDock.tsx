import React from 'react';
import { Clock, Container, Database, Radio, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { usePortStore } from '../../store/usePortStore';
import { OFFICIAL_PORT_LAND_METRICS } from '../../utils/gisProjection';

export const BottomFloatingDock = React.memo(function BottomFloatingDock() {
  const {
    fullView,
    lifecycle,
    eventStream,
    timelineMinutes,
    setTimelineMinutes,
    gisAudit,
    showDataAudit,
    setShowDataAudit,
  } = usePortStore(
    useShallow((s) => ({
      fullView: s.fullView,
      lifecycle: s.lifecycle,
      eventStream: s.eventStream,
      timelineMinutes: s.timelineMinutes,
      setTimelineMinutes: s.setTimelineMinutes,
      gisAudit: s.gisAudit,
      showDataAudit: s.showDataAudit,
      setShowDataAudit: s.setShowDataAudit,
    }))
  );

  return (
    <section
      className={`fixed right-[296px] bottom-2 left-[292px] z-40 hidden rounded-xl border border-white/12 bg-slate-950/82 px-2.5 py-1.5 text-slate-100 shadow-2xl backdrop-blur-md transition-all duration-300 ease-out lg:block ${
        fullView
          ? 'pointer-events-none translate-y-24 opacity-0'
          : 'pointer-events-auto translate-y-0 opacity-100'
      }`}
    >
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
              <div className="font-semibold text-amber-300">Explicitly ASSUMED 3D Heights & Simulated Flows:</div>
              <div className="mt-0.5 text-[9px] text-slate-300">
                <span className="font-bold text-amber-200">ASSUMED:</span> Big STS cranes ~75m (Small ~56m), container stacks 13–16m, Green Hill peak ~85m, Elephanta Island ~50m, building extrusions 8–22m. All ship/truck/train operations are{' '}
                <span className="font-bold text-cyan-200">Simulated Live Operations</span>.
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-12 items-center gap-3">
        <div className="col-span-5 border-r border-white/10 pr-3">
          <div className="mb-1 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[9.5px] font-bold tracking-wider text-cyan-300 uppercase">
              <Container className="h-3 w-3" />
              CONTAINER LIFECYCLE MONITOR
            </span>
            <span className="font-mono-tech text-[8px] text-emerald-300">Simulated Live Operations</span>
          </div>
          <div className="grid grid-cols-5 gap-1 text-center">
            {lifecycle.map((item) => (
              <div key={item.stage} className="rounded-md border border-white/10 bg-slate-800/60 px-1 py-1">
                <div className="font-mono-tech text-[11px] font-bold text-white">{item.count}</div>
                <div className="truncate text-[8px] font-medium text-slate-300">{item.stage}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="col-span-4 border-r border-white/10 pr-3">
          <div className="mb-1 flex items-center gap-1.5 text-[9.5px] font-bold tracking-wider text-emerald-300 uppercase">
            <Radio className="h-3 w-3" />
            LIVE EVENT STREAM
          </div>
          <div className="max-h-[42px] space-y-0.5 overflow-y-auto hud-scroll text-[9px]">
            {eventStream.slice(0, 3).map((ev) => (
              <div key={ev.id} className="flex items-start gap-1.5 leading-tight text-slate-200">
                <span className="shrink-0 font-mono-tech text-[8.5px] text-cyan-300">{ev.time}</span>
                <span className="truncate">{ev.message}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="col-span-3">
          <div className="mb-0.5 flex items-center justify-between text-[9px] font-bold tracking-wider text-amber-200 uppercase">
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3" />
              TIMELINE
            </span>
            <span className="font-mono-tech text-[9px] text-white">
              {timelineMinutes === 0 ? 'T-00:00' : `T+${timelineMinutes}m`}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={30}
            step={5}
            value={timelineMinutes}
            onChange={(e) => setTimelineMinutes(Number(e.target.value))}
            className="h-1.5 w-full cursor-pointer accent-amber-300"
          />
          <div className="mt-1 flex items-center justify-between gap-1 text-[8px]">
            <button
              type="button"
              onClick={() => setShowDataAudit(!showDataAudit)}
              className="inline-flex cursor-pointer items-center gap-1 rounded border border-cyan-400/35 bg-cyan-500/15 px-1.5 py-0.5 font-semibold text-cyan-200 hover:bg-cyan-500/30"
            >
              <Database className="h-2.5 w-2.5" />
              Data Audit ({gisAudit.totalFeatures})
            </button>
            <span className="text-slate-400">© OpenStreetMap contributors</span>
          </div>
        </div>
      </div>
    </section>
  );
});
