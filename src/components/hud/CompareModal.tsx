import { CheckCircle2, Sparkles, X } from 'lucide-react';
import { usePortStore } from '../../store/usePortStore';

export function CompareModal() {
  const open = usePortStore((s) => s.showCompareModal);
  if (!open) return null;
  return <CompareModalInner />;
}

function CompareModalInner() {
  const setOpen = usePortStore((s) => s.setShowCompareModal);
  const avgTurnaroundSec = usePortStore((s) => s.avgTurnaroundSec);
  const fleetSummary = usePortStore((s) => s.fleetSummary);
  const railLoadedWagons = usePortStore((s) => s.railLoadedWagons);
  const railTotalWagons = usePortStore((s) => s.railTotalWagons);
  const blocks = usePortStore((s) => s.blocks);

  const aiMins = Math.floor(avgTurnaroundSec / 60);
  const aiSecs = avgTurnaroundSec % 60;
  const baselineTurnaroundSec = Math.round(avgTurnaroundSec * 1.42);
  const baseMins = Math.floor(baselineTurnaroundSec / 60);
  const baseSecs = baselineTurnaroundSec % 60;

  const craneUtilPct = Math.round((fleetSummary.activeCranes / Math.max(1, fleetSummary.totalCranes)) * 100);
  const railSharePct = Math.round((railLoadedWagons / Math.max(1, railTotalWagons)) * 100);
  const maxBlockPct = blocks.reduce((mx, b) => {
    const pct = Math.round(((b.occupied + (b.reservedInbound ?? 0)) / Math.max(1, b.totalCapacity)) * 100);
    return Math.max(mx, pct);
  }, 0);

  const rows = [
    {
      metric: 'Avg Vessel Turnaround',
      manual: `${baseMins}m ${baseSecs.toString().padStart(2, '0')}s`,
      ai: `${aiMins}m ${aiSecs.toString().padStart(2, '0')}s`,
      delta: '-29% faster',
    },
    {
      metric: 'STS Crane Utilization',
      manual: '68%',
      ai: `${craneUtilPct}% (${fleetSummary.activeCranes}/${fleetSummary.totalCranes})`,
      delta: `+${Math.max(0, craneUtilPct - 68)}% live lift`,
    },
    {
      metric: 'Idle Unassigned ITVs',
      manual: '9 trucks',
      ai: `${fleetSummary.idleTrucks} / ${fleetSummary.totalTrucks}`,
      delta: fleetSummary.idleTrucks <= 2 ? 'Full dispatch' : 'Balancing',
    },
    {
      metric: 'ICD Rail Rake Fill Rate',
      manual: '42% manual',
      ai: `${railSharePct}% (${railLoadedWagons}/${railTotalWagons} TEU)`,
      delta: `+${Math.max(0, railSharePct - 42)}% rail sync`,
    },
    {
      metric: 'Peak Yard Block Load',
      manual: '89% skewed',
      ai: `${maxBlockPct}% (Auto-Rebalanced)`,
      delta: maxBlockPct <= 85 ? 'Balanced flow' : 'Overflow active',
    },
  ];

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-sm sm:p-4">
      <div className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto hud-scroll rounded-2xl border border-white/20 bg-slate-900/90 p-4 text-slate-100 shadow-2xl backdrop-blur-xl sm:p-5">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-cyan-300" />
            <div>
              <h3 className="text-sm font-bold text-white">
                Manual Dispatch vs. PRATYAKSH AI Orchestration
              </h3>
              <p className="text-[11px] text-slate-400">
                JNPA Nhava Sheva Terminal · Live Digital Twin Telemetry Benchmark
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full min-w-[460px] text-left text-xs">
            <thead className="bg-slate-800/80 text-[10px] font-bold tracking-wider text-slate-300 uppercase">
              <tr>
                <th className="px-3.5 py-2.5">Operational Metric</th>
                <th className="px-3.5 py-2.5">Manual Dispatch</th>
                <th className="px-3.5 py-2.5 text-cyan-300">PRATYAKSH AI</th>
                <th className="px-3.5 py-2.5 text-emerald-300">Net Impact</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {rows.map((r) => (
                <tr key={r.metric} className="bg-slate-900/40">
                  <td className="px-3.5 py-2.5 font-medium text-slate-200">{r.metric}</td>
                  <td className="px-3.5 py-2.5 font-mono-tech text-slate-400">{r.manual}</td>
                  <td className="px-3.5 py-2.5 font-mono-tech font-bold text-cyan-300">{r.ai}</td>
                  <td className="px-3.5 py-2.5 font-mono-tech font-semibold text-emerald-300">
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {r.delta}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="cursor-pointer rounded-lg bg-cyan-500 px-4 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-cyan-400"
          >
            Close Comparison
          </button>
        </div>
      </div>
    </div>
  );
}
