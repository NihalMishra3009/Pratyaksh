import React, { useState } from 'react';
import { Compass, Globe2, MapPin, Navigation, X } from 'lucide-react';
import { usePortStore } from '../../store/usePortStore';

export const IndiaMapOverlay = React.memo(function IndiaMapOverlay() {
  const open = usePortStore((s) => s.indiaMapOpen);
  const setOpen = usePortStore((s) => s.setIndiaMapOpen);
  const flyToPose = usePortStore((s) => s.flyToPose);
  const setCameraPreset = usePortStore((s) => s.setCameraPreset);
  const [zoomStage, setZoomStage] = useState<'india' | 'mumbai'>('india');

  if (!open) return null;

  const handleFlyToJnpa = () => {
    setOpen(false);
    // Start slightly south-west over Elephanta Channel then fly smoothly into North-Up Satellite Top View
    flyToPose({ position: [-80, 420, 80], target: [-15, 0, -15] });
    setTimeout(() => {
      setCameraPreset('top');
    }, 350);
  };

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-md sm:p-4">
      <div className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto hud-scroll rounded-2xl border border-cyan-400/40 bg-slate-900/95 p-3.5 text-slate-100 shadow-2xl sm:p-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
          <div className="flex items-center gap-2">
            <Globe2 className="h-4.5 w-4.5 text-cyan-400" />
            <div>
              <h2 className="text-sm font-bold text-white">
                INDIA EXIM GATEWAY &rarr; MUMBAI HARBOUR &rarr; JNPA (NHAVA SHEVA)
              </h2>
              <p className="font-mono-tech text-[10px] text-cyan-300">
                WGS84 Anchor: 18.9495&deg; N, 72.9485&deg; E &middot; Dedicated Freight Corridor (DFC) Western Spine
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close India map modal"
            className="cursor-pointer rounded-lg p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-5">
          <div className="relative overflow-hidden rounded-xl border border-white/15 bg-slate-950 p-2 md:col-span-3">
            {zoomStage === 'india' ? (
              <svg viewBox="0 0 340 340" className="h-64 w-full">
                {/* Arabian Sea & Bay of Bengal Backdrop */}
                <rect width="340" height="340" fill="#07192c" />

                {/* Clean Simplified India Mainland Vector Outline */}
                <path
                  d="M124,18 L142,14 L158,24 L165,38 L156,48 L168,62 L188,74 L212,86 L236,92 L252,88 L266,76 L282,74 L294,86 L284,100 L292,110 L276,118 L266,106 L252,110 L246,126 L232,124 L236,142 L222,158 L206,174 L184,196 L166,222 L152,254 L142,282 L134,302 L124,288 L112,262 L100,228 L88,192 L82,162 L76,142 L62,148 L48,142 L44,128 L58,122 L52,112 L68,104 L82,92 L92,76 L104,58 L114,40 Z"
                  fill="#193447"
                  stroke="#38bdf8"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />

                {/* Maharashtra State Highlight */}
                <path
                  d="M84,166 L132,160 L152,172 L144,192 L112,208 L90,200 Z"
                  fill="#0f4c6e"
                  stroke="#22d3ee"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                />

                {/* Western DFC Inland Rail Corridor (JNPA -> Gujarat -> Delhi NCR) */}
                <path
                  d="M86,184 Q88,132 132,76"
                  fill="none"
                  stroke="#34d399"
                  strokeWidth="2"
                  strokeDasharray="4 3"
                />
                {/* Leader line + Offset Label for Western DFC Rail */}
                <line
                  x1="121"
                  y1="92"
                  x2="162"
                  y2="78"
                  stroke="#34d399"
                  strokeWidth="1"
                  strokeOpacity="0.8"
                />
                <text x="166" y="81" fill="#34d399" fontSize="9.5" fontWeight="700">
                  Western DFC Rail
                </text>

                {/* West Coast Maritime Corridor */}
                <path
                  d="M22,232 Q52,202 82,185"
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="1.8"
                  strokeDasharray="3 3"
                />

                {/* Pulsing JNPA Beacon */}
                <circle cx="86" cy="184" r="10" fill="#22d3ee" fillOpacity="0.25" />
                <circle cx="86" cy="184" r="4" fill="#22d3ee" />

                {/* Leader line + Offset Label for JNPA · Nhava Sheva (Arabian Sea left/bottom-left) */}
                <line
                  x1="82"
                  y1="184"
                  x2="62"
                  y2="170"
                  stroke="#e2e8f0"
                  strokeWidth="1"
                  strokeOpacity="0.75"
                />
                <text x="12" y="166" fill="#ffffff" fontSize="10" fontWeight="800">
                  JNPA
                </text>
                <text x="12" y="177" fill="#7dd3fc" fontSize="8.5" fontWeight="600">
                  Nhava Sheva
                </text>

                <text x="16" y="324" fill="#cbd5e1" fontSize="9.5" fontWeight="600">
                  Arabian Sea &middot; 50%+ India Containerized Cargo Share
                </text>
              </svg>
            ) : (
              <svg viewBox="0 0 340 340" className="h-64 w-full">
                <rect width="340" height="340" fill="#0b4c70" />
                {/* Mumbai Peninsula */}
                <path d="M25,18 L72,22 L66,180 L48,248 L22,220 Z" fill="#3b4d3b" stroke="#64748b" />
                {/* Elephanta Island */}
                <ellipse cx="146" cy="140" rx="22" ry="26" fill="#43583c" stroke="#86efac" strokeWidth="1" />
                <text x="112" y="178" fill="#bbf7d0" fontSize="9.5" fontWeight="700">
                  Elephanta Island
                </text>
                {/* Nhava Sheva JNPA Mainland + Offshore Piers */}
                <path
                  d="M248,68 L220,145 L206,218 L254,298 L334,298 L334,68 Z"
                  fill="#4f5f47"
                  stroke="#cbd5e1"
                />
                {/* Offshore Piers: GTI / NSICT / NSFT / BMCT */}
                <line x1="226" y1="125" x2="198" y2="178" stroke="#e2e8f0" strokeWidth="7" />
                <line x1="196" y1="188" x2="172" y2="215" stroke="#e2e8f0" strokeWidth="7" />
                <line x1="172" y1="228" x2="146" y2="262" stroke="#cbd5e1" strokeWidth="7" />
                {/* NH-4B & DFC Rail */}
                <path d="M248,280 Q268,210 310,140" fill="none" stroke="#34d399" strokeWidth="2.5" />
                <text x="164" y="118" fill="#38bdf8" fontSize="9.5" fontWeight="800">
                  GTI &middot; NSICT &middot; NSFT &middot; BMCT
                </text>
                <text x="234" y="200" fill="#fbbf24" fontSize="9" fontWeight="700">
                  Green Hill + Tank Farm
                </text>
                <circle cx="204" cy="182" r="7" fill="#22d3ee" fillOpacity="0.3" />
                <circle cx="204" cy="182" r="3" fill="#22d3ee" />
              </svg>
            )}

            <div className="mt-2 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setZoomStage((z) => (z === 'india' ? 'mumbai' : 'india'))}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-slate-800 px-2.5 py-1 text-[10.5px] font-semibold text-cyan-200 transition hover:border-cyan-400/50 hover:bg-slate-700/90"
              >
                <Compass className="h-3.5 w-3.5" />
                {zoomStage === 'india' ? 'Zoom: Mumbai Harbour & Thane Creek' : 'Back: India West Coast View'}
              </button>
              <span className="font-mono-tech text-[9.5px] text-slate-400">3,402.95 ha Master Plan</span>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-2.5 md:col-span-2">
            <div className="space-y-2 rounded-xl border border-white/10 bg-slate-800/60 p-3 text-[11px]">
              <div className="flex items-center gap-1.5 font-bold text-cyan-300">
                <MapPin className="h-3.5 w-3.5" />
                JNPA Geographic Lock
              </div>
              <p className="leading-relaxed text-slate-300">
                Every pier, water-spanning approach bridge, backup yard, highway (NH-4B / SH-54),
                railway spine, storage tank, and Elephanta Island silhouette in the 3D scene is
                projected from WGS84 OpenStreetMap vectors at{' '}
                <span className="font-mono-tech text-white">1 unit = 10m</span>.
              </p>
              <div className="grid grid-cols-2 gap-1.5 pt-1 font-mono-tech text-[9.5px]">
                <div className="rounded bg-slate-900/80 p-1.5">
                  <div className="text-slate-400">Port Area</div>
                  <div className="font-bold text-white">3,402.95 ha</div>
                </div>
                <div className="rounded bg-slate-900/80 p-1.5">
                  <div className="text-slate-400">Docks / Berths</div>
                  <div className="font-bold text-cyan-300">6 (Big &amp; Small)</div>
                </div>
                <div className="rounded bg-slate-900/80 p-1.5">
                  <div className="text-slate-400">Tank Farm</div>
                  <div className="font-bold text-amber-300">60.48 ha (750k MT)</div>
                </div>
                <div className="rounded bg-slate-900/80 p-1.5">
                  <div className="text-slate-400">Mangroves</div>
                  <div className="font-bold text-emerald-300">913.6 ha</div>
                </div>
              </div>
              <div className="pt-0.5 text-[9.5px] text-slate-400">
                Source: OSM / Master Plan baseline
              </div>
            </div>

            <button
              type="button"
              onClick={handleFlyToJnpa}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-cyan-400 px-3 py-2.5 text-xs font-extrabold text-slate-950 shadow-lg transition hover:bg-cyan-300"
            >
              <Navigation className="h-4 w-4" />
              Fly From India &rarr; JNPA Top View
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});
