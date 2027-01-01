import React, { useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { VoiceCopilot } from './VoiceCopilot';
import { PortScene3D } from './three/PortScene3D';
import { TopCommandBar } from './hud/TopCommandBar';
import { ViewportToolbar } from './hud/ViewportToolbar';
import { LeftFloatingDock } from './hud/LeftFloatingDock';
import { RightFloatingDock } from './hud/RightFloatingDock';
import { BottomFloatingDock } from './hud/BottomFloatingDock';
import { EntityInspectorCard } from './hud/EntityInspectorCard';
import { LandUseLegendOverlay } from './hud/LandUseLegendOverlay';
import { IndiaMapOverlay } from './hud/IndiaMapOverlay';
import { CompareModal } from './hud/CompareModal';
import { PortCalloutsOverlay } from './hud/PortCalloutsOverlay';
import { ShipHoverTooltip } from './hud/ShipHoverTooltip';
import { usePortStore } from '../store/usePortStore';

interface DashboardViewProps {
  onReturnHome?: () => void;
  onSignOut?: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onReturnHome,
  onSignOut,
}) => {
  const fullView = usePortStore(useShallow((s) => s.fullView));

  useEffect(() => {
    document.documentElement.classList.add('dashboard-locked');
    document.body.classList.add('dashboard-locked');
    return () => {
      document.documentElement.classList.remove('dashboard-locked');
      document.body.classList.remove('dashboard-locked');
    };
  }, []);

  return (
    <div className="fixed inset-0 h-screen w-screen overflow-hidden bg-slate-950 text-slate-100">
      {/* Persistent Full-Viewport 3D Photorealistic JNPA Digital Twin */}
      <div className="absolute inset-0 z-0">
        <PortScene3D />
      </div>

      {/* Zero-Lag Floating Telemetry Overlay */}
      <PortCalloutsOverlay />

      {/* Deterministic Non-Overlapping HUD Shell */}
      <div className="pointer-events-none relative z-40 flex h-full w-full flex-col gap-1.5 p-2">
        {/* Top Command Bar */}
        <TopCommandBar onReturnHome={onReturnHome} onSignOut={onSignOut} />

        {/* Middle Row: Left Rail | Center 3D Viewport + Toolbar | Right Rail */}
        <div className="flex min-h-0 flex-1 gap-2">
          {/* Left Rail */}
          <div
            className={`w-[264px] xl:w-[282px] shrink-0 min-h-0 transition-all duration-300 ease-out ${
              fullView
                ? 'pointer-events-none -translate-x-[310px] opacity-0'
                : 'pointer-events-auto translate-x-0 opacity-100'
            }`}
          >
            <LeftFloatingDock />
          </div>

          {/* Center Open 3D Viewport + Merged Top Floating Controls */}
          <div className="relative flex min-w-0 flex-1 flex-col items-center">
            <ViewportToolbar />
          </div>

          {/* Right Rail: Scrollable Storage/Rail Monitor + Docked Voice Agent */}
          <aside
            className={`flex w-[276px] xl:w-[296px] shrink-0 flex-col gap-1.5 min-h-0 transition-all duration-300 ease-out ${
              fullView
                ? 'pointer-events-none translate-x-[320px] opacity-0'
                : 'pointer-events-auto translate-x-0 opacity-100'
            }`}
          >
            <div className="min-h-0 flex-1 overflow-y-auto hud-scroll pr-0.5">
              <RightFloatingDock />
            </div>
            <div className="shrink-0">
              <VoiceCopilot docked />
            </div>
          </aside>
        </div>

        {/* Bottom Status Bar (Full Width, Zero Overlap) */}
        <BottomFloatingDock />
      </div>

      {/* Auxiliary Modals & Tooltips */}
      <EntityInspectorCard />
      <LandUseLegendOverlay />
      <IndiaMapOverlay />
      <CompareModal />
      <ShipHoverTooltip />
    </div>
  );
};

export default DashboardView;
