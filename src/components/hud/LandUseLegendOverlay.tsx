import React from 'react';
import { Map, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { usePortStore } from '../../store/usePortStore';
import { JNPT_MASTER_ZONES } from '../three/LandUseZones3D';

export const LandUseLegendOverlay = React.memo(function LandUseLegendOverlay() {
  const { showZoning, fullView, toggleLayer, flyToPose, setSelectedEntity } = usePortStore(
    useShallow((s) => ({
      showZoning: s.layers.zoningMap,
      fullView: s.fullView,
      toggleLayer: s.toggleLayer,
      flyToPose: s.flyToPose,
      setSelectedEntity: s.setSelectedEntity,
    }))
  );

  if (!showZoning || fullView) return null;

  return (
    <div className="pointer-events-auto fixed top-[116px] right-2 left-2 z-30 max-h-[calc(100dvh-195px)] w-auto overflow-y-auto hud-scroll rounded-xl border border-cyan-400/40 bg-slate-950/90 p-2.5 text-slate-100 shadow-2xl backdrop-blur-md sm:top-[122px] sm:right-3 sm:left-auto sm:w-64 lg:right-[296px]">
      <div className="mb-2 flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[9.5px] font-bold tracking-wider text-cyan-300 uppercase">
            <Map className="h-3.5 w-3.5 shrink-0" />
            <span>JNPA MASTER PLAN (ZONES 1–8)</span>
          </div>
          <div className="truncate font-mono-tech text-[9px] text-slate-400">Official Total Area: 3,402.95 ha</div>
        </div>
        <button
          type="button"
          onClick={() => toggleLayer('zoningMap')}
          className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="space-y-1">
        {JNPT_MASTER_ZONES.map((z) => (
          <button
            key={z.code}
            type="button"
            onClick={() => {
              setSelectedEntity({ kind: 'zone', id: z.code });
              flyToPose({
                position: [z.center[0] + 48, 42, z.center[1] + 56],
                target: [z.center[0], 2, z.center[1]],
              });
            }}
            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-white/10 bg-slate-800/60 px-2 py-1 text-left transition hover:border-white/25"
          >
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: z.color }} />
              <div className="min-w-0">
                <div className="truncate text-[9.5px] font-bold text-white">{z.code}</div>
                <div className="truncate text-[8.5px] text-slate-300">{z.title}</div>
              </div>
            </div>
            <span className="shrink-0 font-mono-tech text-[9px] font-semibold text-cyan-300">{z.area}</span>
          </button>
        ))}
      </div>
    </div>
  );
});
