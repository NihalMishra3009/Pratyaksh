import React, { useEffect, useLayoutEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { VoiceCopilot } from './VoiceCopilot';
import { PortScene3D } from './three/PortScene3D';
import { TopCommandBar } from './hud/TopCommandBar';
import { ViewportToolbar } from './hud/ViewportToolbar';
import { RoleLeftPanel } from './hud/RoleLeftPanel';
import { RoleRightPanel } from './hud/RoleRightPanel';
import { BottomFloatingDock } from './hud/BottomFloatingDock';
import { MobileBottomNav } from './hud/MobileBottomNav';
import { EntityInspectorCard } from './hud/EntityInspectorCard';
import { LandUseLegendOverlay } from './hud/LandUseLegendOverlay';
import { IndiaMapOverlay } from './hud/IndiaMapOverlay';
import { CompareModal } from './hud/CompareModal';
import { PortCalloutsOverlay } from './hud/PortCalloutsOverlay';
import { ShipHoverTooltip } from './hud/ShipHoverTooltip';
import { usePortStore } from '../store/usePortStore';
import { usePortOpsStore } from '../store/usePortOpsStore';
import { getStoredSession } from '../utils/session';
import type { RoleKey } from '../utils/authRoles';

interface DashboardViewProps {
  onReturnHome?: () => void;
  onSignOut?: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onReturnHome,
  onSignOut,
}) => {
  const fullView = usePortStore(useShallow((s) => s.fullView));
  const { syncSessionRole, toast, dismissToast } = usePortOpsStore(
    useShallow((s) => ({
      syncSessionRole: s.syncSessionRole,
      toast: s.toast,
      dismissToast: s.dismissToast,
    }))
  );

  useEffect(() => {
    document.documentElement.classList.add('dashboard-locked');
    document.body.classList.add('dashboard-locked');
    return () => {
      document.documentElement.classList.remove('dashboard-locked');
      document.body.classList.remove('dashboard-locked');
    };
  }, []);

  useLayoutEffect(() => {
    const session = getStoredSession();
    const roleKey: RoleKey =
      session && session.role !== 'guest' ? session.role : 'manager';
    const isGuest = !session || session.isGuest || session.role === 'guest';
    syncSessionRole(roleKey, isGuest);
  }, [syncSessionRole]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => dismissToast(), 3600);
    return () => clearTimeout(id);
  }, [toast, dismissToast]);

  return (
    <div className="fixed inset-0 h-dvh w-screen overflow-hidden bg-slate-950 text-slate-100">
      {/* Persistent Full-Viewport 3D Photorealistic JNPA Digital Twin */}
      <div className="absolute inset-0 z-0" style={{ touchAction: 'none' }}>
        <PortScene3D />
      </div>

      {/* Zero-Lag Role-Filtered Telemetry Overlay */}
      <PortCalloutsOverlay />

      {/* Deterministic Non-Overlapping HUD Shell */}
      <div className="pointer-events-none relative z-40 flex h-full w-full flex-col gap-1.5 p-2 pb-14 lg:pb-2">
        {/* Top Command Bar */}
        <TopCommandBar onReturnHome={onReturnHome} onSignOut={onSignOut} />

        {/* Middle Row: Left Rail | Center 3D Viewport + Toolbar | Right Rail */}
        <div className="flex min-h-0 flex-1 gap-2">
          {/* Left Rail */}
          <div
            className={`w-0 shrink-0 min-h-0 transition-all duration-300 ease-out lg:w-[295px] xl:w-[315px] ${
              fullView
                ? 'pointer-events-none opacity-0'
                : 'pointer-events-auto opacity-100'
            }`}
          >
            <RoleLeftPanel />
          </div>

          {/* Center Open 3D Viewport + Compact Floating Controls */}
          <div className="relative flex min-w-0 flex-1 flex-col items-center">
            <ViewportToolbar />
          </div>

          {/* Right Rail: Scrollable Zone Cards + Docked Voice Agent */}
          <aside
            className={`flex w-0 shrink-0 flex-col gap-1.5 min-h-0 transition-all duration-300 ease-out lg:w-[300px] xl:w-[320px] ${
              fullView
                ? 'pointer-events-none opacity-0'
                : 'pointer-events-auto opacity-100'
            }`}
          >
            <div className="min-h-0 flex-1 overflow-y-auto hud-scroll pr-0.5">
              <RoleRightPanel />
            </div>
            <div className="hidden shrink-0 lg:block">
              <VoiceCopilot docked />
            </div>
          </aside>
        </div>

        {/* Bottom Status Bar */}
        <BottomFloatingDock />
      </div>

      {/* Mobile Bottom Nav */}
      <MobileBottomNav />

      {/* Non-blocking Action Confirmation Toast */}
      {toast && (
        <div className="pointer-events-auto fixed bottom-16 left-1/2 z-[60] -translate-x-1/2 lg:bottom-20">
          <div
            className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-[11px] font-semibold shadow-2xl backdrop-blur-md ${
              toast.tone === 'warning'
                ? 'border-amber-400/50 bg-slate-950/92 text-amber-200'
                : toast.tone === 'info'
                  ? 'border-cyan-400/50 bg-slate-950/92 text-cyan-200'
                  : 'border-emerald-400/50 bg-slate-950/92 text-emerald-200'
            }`}
          >
            <span>{toast.message}</span>
            <button
              type="button"
              onClick={dismissToast}
              className="cursor-pointer text-[10px] text-slate-400 hover:text-white"
            >
              ×
            </button>
          </div>
        </div>
      )}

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
