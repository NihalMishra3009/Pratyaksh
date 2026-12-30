import React, { useState } from 'react';
import { ChevronDown, Gauge, Layers, Map as MapIcon, Maximize2, Minimize2, Tag } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { CAMERA_PRESETS, usePortStore, type CameraPresetId } from '../../store/usePortStore';
import { registerPerfDom } from '../../utils/perfMonitor';

const MAIN_PRESETS: CameraPresetId[] = ['top', 'free', 'underCrane', 'docks', 'yard', 'warehouses', 'rail'];

export const ViewportToolbar = React.memo(function ViewportToolbar() {
  const {
    cameraPreset,
    setCameraPreset,
    fullView,
    setFullView,
    showPerfPill,
    setShowPerfPill,
    layers,
    toggleLayer,
    pipeXRayActive,
    setPipeXRayActive,
  } = usePortStore(
    useShallow((s) => ({
      cameraPreset: s.cameraPreset,
      setCameraPreset: s.setCameraPreset,
      fullView: s.fullView,
      setFullView: s.setFullView,
      showPerfPill: s.showPerfPill,
      setShowPerfPill: s.setShowPerfPill,
      layers: s.layers,
      toggleLayer: s.toggleLayer,
      pipeXRayActive: s.pipeXRayActive,
      setPipeXRayActive: s.setPipeXRayActive,
    }))
  );

  const [layersOpen, setLayersOpen] = useState(false);

  const layerItems: { key: keyof typeof layers; label: string }[] = [
    { key: 'docks', label: 'Ships & Docks' },
    { key: 'cranes', label: 'STS Cranes' },
    { key: 'vehicles', label: 'ITV & Bikes' },
    { key: 'yardBlocks', label: 'Yard Stacks' },
    { key: 'warehouses', label: 'Warehouses (5)' },
    { key: 'rail', label: 'Rail & Trains' },
    { key: 'roads', label: 'Roads' },
    { key: 'nature', label: 'Trees, Hill & Mangroves' },
    { key: 'weather', label: 'Weather FX' },
    { key: 'truckIds', label: 'Truck IDs' },
  ];

  return (
    <div
      className={`pointer-events-none fixed top-[50px] z-50 flex flex-col items-center gap-1 transition-all duration-300 ease-out sm:top-[56px] ${
        fullView ? 'right-2 left-2 sm:right-3 sm:left-3' : 'right-2 left-2 sm:right-3 sm:left-3 lg:right-[296px] lg:left-[292px]'
      }`}
    >
      {/* Row 1: Toggles & Live Telemetry */}
      <div className="pointer-events-auto relative flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto no-scrollbar rounded-xl border border-white/12 bg-slate-950/82 px-1.5 py-0.5 shadow-lg backdrop-blur-md sm:flex-wrap sm:justify-center sm:overflow-visible sm:px-2 sm:py-1">
        <button
          type="button"
          onClick={() => setFullView(!fullView)}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2 py-0.5 text-[10px] font-semibold transition ${
            fullView ? 'bg-cyan-500 text-slate-950 shadow' : 'text-slate-200 hover:bg-white/10'
          }`}
        >
          {fullView ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
          {fullView ? 'Exit Full' : 'Full View'}
        </button>

        <div className="h-3.5 w-px shrink-0 bg-white/15" />

        <button
          type="button"
          onClick={() => toggleLayer('zoningMap')}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2 py-0.5 text-[10px] font-semibold transition ${
            layers.zoningMap
              ? 'border border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
              : 'text-slate-300 hover:bg-white/10'
          }`}
        >
          <MapIcon className="h-3 w-3" />
          Zones 1–8
        </button>

        <div className="h-3.5 w-px shrink-0 bg-white/15" />

        <button
          type="button"
          onClick={() => toggleLayer('labels')}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2 py-0.5 text-[10px] font-semibold transition ${
            layers.labels ? 'bg-cyan-500/15 text-cyan-300' : 'text-slate-400 hover:bg-white/10'
          }`}
        >
          <Tag className="h-3 w-3" />
          Labels
        </button>

        <div className="h-3.5 w-px shrink-0 bg-white/15" />

        <button
          type="button"
          onClick={() => setLayersOpen((v) => !v)}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-1.5 py-0.5 text-[10px] font-semibold text-slate-300 transition hover:bg-white/10"
        >
          <Layers className="h-3 w-3 text-cyan-300" />
          Layers
          <ChevronDown className="h-3 w-3" />
        </button>

        <div className="h-3.5 w-px shrink-0 bg-white/15" />

        <button
          type="button"
          onClick={() => setShowPerfPill(!showPerfPill)}
          title="Toggle Live FPS & Draw Call Telemetry"
          className={`inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2 py-0.5 font-mono-tech text-[10px] font-semibold transition ${
            showPerfPill ? 'bg-emerald-500/15 text-emerald-300' : 'text-slate-400 hover:bg-white/10'
          }`}
        >
          <Gauge className="h-3 w-3" />
          <span ref={(el) => registerPerfDom(el)} className={showPerfPill ? 'inline whitespace-nowrap' : 'hidden'}>
            60 FPS · -- draws
          </span>
        </button>

        {layersOpen && (
          <div className="fixed top-[84px] right-2 z-50 flex max-w-[calc(100vw-16px)] flex-wrap gap-1 rounded-xl border border-white/15 bg-slate-900/95 p-2 shadow-2xl backdrop-blur-md sm:absolute sm:top-full sm:right-0 sm:mt-1.5 sm:w-64">
            {layerItems.map((item) => {
              const checked = layers[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => toggleLayer(item.key)}
                  className={`cursor-pointer whitespace-nowrap rounded-md px-2 py-1 text-[9.5px] font-semibold transition ${
                    checked
                      ? 'border border-cyan-400/40 bg-cyan-500/20 text-cyan-200'
                      : 'border border-white/10 bg-slate-800/70 text-slate-400'
                  }`}
                >
                  {checked ? '✓ ' : ''}
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setPipeXRayActive(!pipeXRayActive)}
              className={`cursor-pointer whitespace-nowrap rounded-md px-2 py-1 text-[9.5px] font-semibold transition ${
                pipeXRayActive
                  ? 'border border-sky-400/70 bg-sky-500/25 text-sky-200'
                  : 'border border-white/10 bg-slate-800/70 text-slate-300 hover:bg-white/10'
              }`}
            >
              {pipeXRayActive ? '✓ ' : ''}
              Pipe X-Ray
            </button>
          </div>
        )}
      </div>

      {/* Row 2: Camera Presets */}
      <div className="pointer-events-auto flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto no-scrollbar rounded-xl border border-white/12 bg-slate-950/82 px-1.5 py-0.5 shadow-lg backdrop-blur-md sm:flex-wrap sm:justify-center sm:px-2 sm:py-1">
        {MAIN_PRESETS.map((id) => {
          const active = cameraPreset === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setCameraPreset(id)}
              className={`cursor-pointer whitespace-nowrap rounded-lg px-2 py-0.5 text-[10px] font-semibold transition ${
                active ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-200 hover:bg-white/10'
              }`}
            >
              {CAMERA_PRESETS[id].label}
            </button>
          );
        })}
      </div>
    </div>
  );
});
