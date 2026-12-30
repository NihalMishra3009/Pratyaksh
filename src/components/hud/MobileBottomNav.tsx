import React from 'react';
import { Activity, Mic, Ship, Warehouse } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { usePortStore } from '../../store/usePortStore';

export const MobileBottomNav = React.memo(function MobileBottomNav() {
  const {
    fullView,
    mobilePanel,
    toggleMobilePanel,
    vesselCount,
    railLoadedWagons,
    railTotalWagons,
    simPaused,
    simSpeed,
  } = usePortStore(
    useShallow((s) => ({
      fullView: s.fullView,
      mobilePanel: s.mobilePanel,
      toggleMobilePanel: s.toggleMobilePanel,
      vesselCount: s.vessels.length,
      railLoadedWagons: s.railLoadedWagons,
      railTotalWagons: s.railTotalWagons,
      simPaused: s.simPaused,
      simSpeed: s.simSpeed,
    }))
  );

  if (fullView) return null;

  const tabs: {
    id: 'ships' | 'storage' | 'ops' | 'voice';
    label: string;
    badge: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'ships',
      label: 'Ships',
      badge: `${vesselCount}`,
      icon: <Ship className="h-3.5 w-3.5" />,
    },
    {
      id: 'storage',
      label: 'Yard',
      badge: `${railLoadedWagons}/${railTotalWagons}`,
      icon: <Warehouse className="h-3.5 w-3.5" />,
    },
    {
      id: 'ops',
      label: 'Ops',
      badge: simPaused ? 'PAUSE' : `${simSpeed}×`,
      icon: <Activity className="h-3.5 w-3.5" />,
    },
    {
      id: 'voice',
      label: 'Voice',
      badge: 'CMD',
      icon: <Mic className="h-3.5 w-3.5" />,
    },
  ];

  return (
    <nav
      aria-label="Mobile terminal panels"
      className="pointer-events-auto fixed right-2 bottom-2 left-2 z-50 grid grid-cols-4 gap-1 rounded-xl border border-white/15 bg-slate-950/90 p-1 text-slate-100 shadow-2xl backdrop-blur-md lg:hidden"
    >
      {tabs.map((t) => {
        const active = mobilePanel === t.id;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => toggleMobilePanel(t.id)}
            className={`flex cursor-pointer touch-manipulation items-center justify-center gap-1 rounded-lg border px-1 py-1.5 text-[10px] font-bold transition sm:px-1.5 ${
              active
                ? 'border-cyan-400/70 bg-cyan-500/25 text-white shadow-inner'
                : 'border-transparent bg-slate-900/50 text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <span className={active ? 'text-cyan-300' : 'text-slate-400'}>{t.icon}</span>
            <span className="truncate">{t.label}</span>
            <span className="hidden font-mono-tech text-[8.5px] text-cyan-300 sm:inline">
              {t.badge}
            </span>
          </button>
        );
      })}
    </nav>
  );
});
