import { VoiceCopilot } from './components/VoiceCopilot';
import { PortScene3D } from './components/three/PortScene3D';
import { TopCommandBar } from './components/hud/TopCommandBar';
import { ViewportToolbar } from './components/hud/ViewportToolbar';
import { LeftFloatingDock } from './components/hud/LeftFloatingDock';
import { RightFloatingDock } from './components/hud/RightFloatingDock';
import { BottomFloatingDock } from './components/hud/BottomFloatingDock';
import { EntityInspectorCard } from './components/hud/EntityInspectorCard';
import { LandUseLegendOverlay } from './components/hud/LandUseLegendOverlay';
import { IndiaMapOverlay } from './components/hud/IndiaMapOverlay';
import { CompareModal } from './components/hud/CompareModal';
import { PortCalloutsOverlay } from './components/hud/PortCalloutsOverlay';
import { ShipHoverTooltip } from './components/hud/ShipHoverTooltip';

export function App() {
  return (
    <div className="relative h-screen w-screen overflow-hidden bg-slate-950 text-slate-100">
      {/* Full-Viewport 3D Photorealistic JNPA Digital Twin */}
      <div className="absolute inset-0 z-0">
        <PortScene3D />
      </div>

      {/* Zero-Lag Floating Telemetry Overlay */}
      <PortCalloutsOverlay />

      {/* Fixed Translucent Dark-Glass Command HUD (zero edge clipping at 1366x768 & 1440x900) */}
      <TopCommandBar />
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
}

export default App;
