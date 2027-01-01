import React, { useEffect } from 'react';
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

interface DashboardViewProps {
  onReturnHome?: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ onReturnHome }) => {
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
      {/* Full-Viewport 3D Photorealistic JNPA Digital Twin */}
      <div className="absolute inset-0 z-0">
        <PortScene3D />
      </div>

      {/* Zero-Lag Floating Telemetry Overlay */}
      <PortCalloutsOverlay />

      {/* Fixed Translucent Dark-Glass Command HUD (zero edge clipping at 1366x768 & 1440x900) */}
      <TopCommandBar onReturnHome={onReturnHome} />
      <ViewportToolbar />
      <LeftFloatingDock />
      <RightFloatingDock />
      <BottomFloatingDock />
      <EntityInspectorCard />
      <LandUseLegendOverlay />
      <IndiaMapOverlay />
      <CompareModal />
      <ShipHoverTooltip />
      <VoiceCopilot />
    </div>
  );
};

export default DashboardView;
