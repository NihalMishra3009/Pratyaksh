import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowLeftRight, ArrowRight, ArrowUp, Menu, X } from 'lucide-react';
import { PratyakshLogo } from './brand/PratyakshLogo';
import { HarborSilhouette } from './brand/HarborSilhouette';
import { useRevealOnScroll } from '../hooks/useRevealOnScroll';

interface LandingPageProps {
  onNavigateSignIn: () => void;
  onLaunchDemo: () => void;
}

type SectionId = 'home' | 'about' | 'features' | 'how-it-works' | 'contact';

const NAV_ITEMS: { id: SectionId; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'about', label: 'About' },
  { id: 'features', label: 'Features' },
  { id: 'how-it-works', label: 'How It Works' },
  { id: 'contact', label: 'Contact' },
];

const OPERATOR_ROLES = [
  {
    role: 'Port Operations Manager',
    desc: 'Shift-wide 6-stage orchestration, AI allocation approval, and voice briefings.',
  },
  {
    role: 'Marine & AIS Officer',
    desc: 'Live INNSA vessel tracking, berth slot assignments (NSIGT, NSICT), and departures.',
  },
  {
    role: 'Yard, Warehouse & Rail Officer',
    desc: 'Yard blocks, WH-01 to WH-05 capacity, fleet trucks, and ICD rail dispatches.',
  },
];

const BLUEPRINT_METRICS = [
  { value: '6', label: 'Docks (Big & Small)' },
  { value: '13', label: 'STS Quay Cranes' },
  { value: '44', label: 'Active Yard Trucks' },
  { value: '8', label: 'Yard & BMCT Blocks' },
  { value: '5', label: 'Warehouses (WH-01–05)' },
  { value: '5', label: 'ICD Rail Tracks' },
];

interface PipelineStage {
  id: string;
  num: string;
  label: string;
  title: string;
  summary: string;
  bullets: string[];
  schematicTag: string;
  schematicRows: { left: string; right: string; pct: number; accent?: boolean }[];
}

const PIPELINE_STAGES: PipelineStage[] = [
  {
    id: 'arrive',
    num: '01',
    label: 'Arrive',
    title: 'Channel Approach & Live AIS Intake',
    summary:
      'Monitors approaching vessels entering the INNSA channel using real ShipFinder AIS metadata paired with local cache-first protection.',
    bullets: [
      'Real INNSA PortInfo & nearby AIS vessel scan within 10 NM',
      'MMSI / IMO lookup with Haversine distance-to-anchor sorting',
      'Quota-safe caching preserves Starter calls across refreshes',
    ],
    schematicTag: 'INNSA · 18.95°N, 72.95°E',
    schematicRows: [
      { left: 'PortInfo · INNSA', right: 'UNMETERED', pct: 100, accent: true },
      { left: 'VesselsNearby · 10 NM', right: 'HAVERSINE NM', pct: 84 },
      { left: 'VesselPosition · MMSI', right: 'CAPPED · CACHED', pct: 62 },
    ],
  },
  {
    id: 'docks',
    num: '02',
    label: 'Docks',
    title: 'Berth Allocation Across 6 Terminal Docks',
    summary:
      'Matches incoming mother and feeder vessels to available Big and Small berths while tracking mooring status and turnaround.',
    bullets: [
      '6 Big & Small berths including NSIGT & NSICT',
      'Vessel berth allocation with size-class validation',
      'Mooring status tracking and controlled harbor departures',
    ],
    schematicTag: 'BERTH MATRIX · 6 DOCKS',
    schematicRows: [
      { left: 'DOCK-01 · NSIGT', right: 'BIG BERTH', pct: 92, accent: true },
      { left: 'DOCK-02 · NSICT', right: 'BIG BERTH', pct: 78 },
      { left: 'DOCK-03 · GTI / BMCT', right: 'FEEDER & MAIN', pct: 68 },
    ],
  },
  {
    id: 'cranes',
    num: '03',
    label: 'Cranes',
    title: '13 STS Quay Cranes in Synchronized Handoff',
    summary:
      'Coordinates ship-to-shore gantry cranes with berthed ships, surfacing maintenance locks and live active/idle utilization.',
    bullets: [
      '13 STS quay cranes synced directly with docked vessels',
      'Live container handoff telemetry from ship bay to ITV',
      'Active/idle utilization and maintenance lock controls (STS-04)',
    ],
    schematicTag: 'QUAY GANTRY · 13 STS',
    schematicRows: [
      { left: 'STS-01 – STS-03', right: 'ACTIVE DISCHARGE', pct: 88, accent: true },
      { left: 'STS-04', right: 'MAINTENANCE LOCK', pct: 24 },
      { left: 'STS-05 – STS-13', right: 'BALANCED OPS', pct: 76 },
    ],
  },
  {
    id: 'yard',
    num: '04',
    label: 'Yard',
    title: '8 Container Blocks & 44 Active Yard Trucks',
    summary:
      'Tracks container stacking density across Yard and BMCT blocks alongside internal transfer vehicle routing.',
    bullets: [
      '8 Yard & BMCT container blocks tracked in real time',
      '44 active internal transfer vehicles (ITVs) on port roads',
      'Open-yard free TEU visibility to prevent stacking bottlenecks',
    ],
    schematicTag: 'YARD & FLEET · 44 ITVs',
    schematicRows: [
      { left: 'Yard Blocks (A–D)', right: 'STACKING', pct: 74, accent: true },
      { left: 'BMCT Blocks', right: 'TRANSFER', pct: 66 },
      { left: 'ITV Road Fleet', right: '44 VEHICLES', pct: 91 },
    ],
  },
  {
    id: 'warehouses',
    num: '05',
    label: 'Warehouses',
    title: '5 Specialized Cargo Hubs (WH-01 to WH-05)',
    summary:
      'Routes containers by cargo class into dedicated cold-chain, electronics, CFS, hazardous, and customs LCL facilities.',
    bullets: [
      'WH-01 Reefer/Cold-Chain & WH-02 High-Value Electronics',
      'WH-03 Export/Import CFS & WH-04 Hazardous/Chemical',
      'WH-05 General Customs LCL with live free-capacity %,',
    ].map((b) => b.replace('%,', '%')),
    schematicTag: 'CARGO HUBS · WH-01–05',
    schematicRows: [
      { left: 'WH-01 · Reefer / Cold', right: 'TEMP CONTROLLED', pct: 82, accent: true },
      { left: 'WH-03 · Export / Import', right: 'CFS STAGING', pct: 70 },
      { left: 'WH-04 · Hazardous', right: 'ISOLATED BAY', pct: 48 },
    ],
  },
  {
    id: 'rail',
    num: '06',
    label: 'Rail',
    title: '5 ICD Rail Tracks & Inland Corridor Dispatch',
    summary:
      'Completes the port-to-hinterland loop with 5 dedicated rail tracks and priority dispatch controls for inland container depots.',
    bullets: [
      '5 ICD rail terminal tracks with live TEU wagon loading',
      'Outbound corridors: TRAIN-01 Dadri ICD, TRAIN-02 Ahmedabad, TRAIN-03 Pune / Nagpur',
      'Rail Priority mode shifts dispatch weight away from road bottlenecks',
    ],
    schematicTag: 'ICD RAIL · 5 TRACKS',
    schematicRows: [
      { left: 'TRAIN-01 · Dadri ICD', right: 'NORTH CORRIDOR', pct: 94, accent: true },
      { left: 'TRAIN-02 · Ahmedabad', right: 'WEST CORRIDOR', pct: 80 },
      { left: 'TRAIN-03 · Pune / Nagpur', right: 'DECCAN LINK', pct: 64 },
    ],
  },
];

const HOW_IT_WORKS_STEPS = [
  {
    tag: '01 · INGEST',
    title: 'ShipFinder AIS Layer',
    body: 'Pulls real INNSA port metadata, vessel lookups, and nearby ships on demand directly through FastAPI (backend/.env).',
  },
  {
    tag: '02 · CACHE & GUARD',
    title: 'FastAPI Proxy & Disk Store',
    body: 'Persists responses in shipfinder_cache.json and call counts in shipfinder_usage.json. Startup stays cache-first; explicit manual clicks pass force=true.',
  },
  {
    tag: '03 · ORCHESTRATE',
    title: 'Persistent 3D Digital Twin',
    body: 'Merges updated vessel metadata in-place without unmounting <Canvas>, losing WebGL context, or resetting container lifecycle counters.',
  },
  {
    tag: '04 · ASSIST & ACT',
    title: 'Groq Copilot & Voice Ops',
    body: 'Synthesizes berth status into shift briefings, recommends allocations, and supports voice-triggered workflows with operator approval.',
  },
];

const Reveal: React.FC<{
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
}> = ({ children, className = '', delayMs = 0 }) => {
  const { ref, visible } = useRevealOnScroll();
  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delayMs}ms` }}
      className={`transition-all duration-500 ease-out ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-5'
      } ${className}`}
    >
      {children}
    </div>
  );
};

export const LandingPage: React.FC<LandingPageProps> = ({
  onNavigateSignIn,
  onLaunchDemo,
}) => {
  const [scrolled, setScrolled] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [scrollPct, setScrollPct] = useState(0);
  const [activeSection, setActiveSection] = useState<SectionId>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [activeStageIdx, setActiveStageIdx] = useState(0);

  // Scroll percentage & scrolled threshold
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 60);
      setShowBackToTop(y > 500);
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const pct = docHeight > 0 ? Math.min(100, Math.max(0, (y / docHeight) * 100)) : 0;
      setScrollPct(pct);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Scroll-spy across all 5 sequential sections
  useEffect(() => {
    const ids: SectionId[] = ['home', 'about', 'features', 'how-it-works', 'contact'];
    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);

    if (elements.length === 0 || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visibleEntries = entries.filter((e) => e.isIntersecting);
        if (visibleEntries.length === 0) return;
        visibleEntries.sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        const topId = visibleEntries[0].target.id as SectionId;
        if (ids.includes(topId)) {
          setActiveSection(topId);
        }
      },
      {
        rootMargin: '-25% 0px -45% 0px',
        threshold: [0.1, 0.35, 0.6],
      }
    );

    for (const el of elements) {
      observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  // Support deep hash links like /#features when arriving from /sign-in
  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, '') as SectionId;
    if (hash && hash !== 'home') {
      const el = document.getElementById(hash);
      if (el) {
        setTimeout(() => {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 60);
      }
    }
  }, []);

  const scrollToSection = (id: SectionId) => {
    setMobileMenuOpen(false);
    setActiveSection(id);
    window.history.replaceState(null, '', id === 'home' ? '/' : `#${id}`);
    if (id === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const overDarkSection =
    scrolled && (activeSection === 'how-it-works' || activeSection === 'contact');
  const activeStage = PIPELINE_STAGES[activeStageIdx];

  return (
    <div
      className="min-h-screen w-full overflow-x-clip bg-[#F7F4EC] text-[#0E1117] selection:bg-[#F25A1C]/20"
      style={{ fontFamily: "'Plus Jakarta Sans', 'Inter', sans-serif" }}
    >
      {/* FIXED / STICKY TOP NAVBAR */}
      <header
        className={`z-30 h-[78px] transition-colors duration-200 ${
          overDarkSection
            ? 'fixed top-0 inset-x-0 bg-[#0E1117]/92 backdrop-blur-md border-b border-[#242C3A]'
            : scrolled
              ? 'fixed top-0 inset-x-0 bg-[#F7F4EC]/94 backdrop-blur-md border-b border-[#E3DED4]'
              : 'absolute top-0 inset-x-0 bg-transparent'
        }`}
      >
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between px-6 md:px-10 lg:px-14">
          <PratyakshLogo
            size="md"
            tone={overDarkSection ? 'light' : 'dark'}
            onClick={() => scrollToSection('home')}
          />

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-8 lg:gap-10 text-[15px] whitespace-nowrap"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className={`relative cursor-pointer pb-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F25A1C] rounded ${
                    isActive
                      ? 'font-semibold text-[#F25A1C]'
                      : overDarkSection
                        ? 'font-medium text-slate-200 hover:text-[#F25A1C]'
                        : 'font-medium text-[#11151C] hover:text-[#F25A1C]'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span className="absolute right-0 bottom-0 left-0 h-[2px] bg-[#F25A1C]" />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="hidden md:flex items-center gap-3">
            <button
              type="button"
              onClick={onNavigateSignIn}
              className={`cursor-pointer h-[40px] px-5 rounded-full text-[14px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F25A1C] ${
                overDarkSection
                  ? 'border border-white/25 bg-white/5 text-white hover:bg-white/15'
                  : scrolled
                    ? 'border border-[#11151C]/25 bg-white/75 text-[#11151C] hover:bg-white'
                    : 'border border-white/75 bg-slate-900/20 backdrop-blur-[6px] text-white hover:bg-slate-900/35'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={onLaunchDemo}
              className="cursor-pointer h-[40px] px-5 rounded-full bg-[#F25A1C] hover:bg-[#DC4E14] text-white text-[14px] font-semibold shadow-[0_6px_18px_-6px_rgba(242,90,28,0.55)] whitespace-nowrap transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F25A1C] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F7F4EC]"
            >
              Launch Demo &rarr;
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            className={`md:hidden cursor-pointer rounded-lg p-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F25A1C] ${
              overDarkSection
                ? 'border border-white/20 bg-white/10 text-white'
                : 'border border-[#11151C]/25 bg-white/80 text-[#0E1117] backdrop-blur-sm'
            }`}
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {/* Whisper-thin 2px #F25A1C scroll progress bar */}
        {scrolled && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 bottom-0 left-0 h-[2px] bg-transparent"
          >
            <div
              style={{ width: `${scrollPct}%` }}
              className="h-full bg-[#F25A1C] transition-[width] duration-75"
            />
          </div>
        )}

        {/* Mobile Menu Drawer */}
        {mobileMenuOpen && (
          <div
            className={`md:hidden border-b px-6 py-4 space-y-3 backdrop-blur-md ${
              overDarkSection
                ? 'border-[#242C3A] bg-[#0E1117]/95 text-white'
                : 'border-[#E3DED4] bg-[#F7F4EC]/95 text-[#11151C]'
            }`}
          >
            <div className="flex flex-col gap-2 text-sm font-medium">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className={`text-left py-1.5 ${
                    activeSection === item.id ? 'text-[#F25A1C] font-semibold' : ''
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2.5 pt-2 border-t border-current/10">
              <button
                type="button"
                onClick={onNavigateSignIn}
                className="flex-1 rounded-full border border-[#11151C]/25 bg-white py-2 text-sm font-medium text-[#0E1117]"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={onLaunchDemo}
                className="flex-1 rounded-full bg-[#F25A1C] py-2 text-sm font-semibold text-white"
              >
                Launch Demo &rarr;
              </button>
            </div>
          </div>
        )}
      </header>

      {/* ================================================================
          SECTION 0: #home (LOCKED 100vh HERO)
         ================================================================ */}
      <section
        id="home"
        className="relative w-full h-screen min-h-[680px] max-h-[1080px] overflow-hidden bg-[#F7F4EC]"
      >
        {/* Layer 1 (z-0): Real Aerial Sunset Port Photo */}
        <div
          aria-hidden="true"
          className="absolute inset-0 z-0"
          style={{
            background:
              'radial-gradient(circle at 58% 42%, rgba(251, 178, 96, 0.85) 0%, rgba(242, 90, 28, 0.42) 28%, rgba(46, 68, 99, 0.90) 68%, #102036 100%)',
          }}
        >
          {!heroImgFailed && (
            <img
              src="/assets/hero-port.png"
              alt=""
              aria-hidden="true"
              onError={() => setHeroImgFailed(true)}
              className="absolute inset-0 h-full w-full object-cover"
              style={{
                objectPosition: '62% 48%',
                transform: 'scale(1.10)',
                transformOrigin: 'top left',
              }}
            />
          )}
        </div>

        {/* Layer 2 (z-[1]): Seamless Left-to-Right Ivory Fade Mask */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1] hidden md:block"
          style={{
            background:
              'linear-gradient(90deg, #F7F4EC 0%, #F7F4EC 27%, rgba(247, 244, 236, 0.94) 37%, rgba(247, 244, 236, 0.68) 47%, rgba(247, 244, 236, 0.25) 58%, rgba(247, 244, 236, 0.0) 70%)',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1] md:hidden"
          style={{
            background:
              'linear-gradient(180deg, rgba(247, 244, 236, 0.94) 0%, rgba(247, 244, 236, 0.88) 62%, rgba(247, 244, 236, 0.45) 100%)',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1] hidden md:block"
          style={{
            background:
              'linear-gradient(180deg, rgba(247,244,236,0.55) 0%, rgba(247,244,236,0) 22%)',
            WebkitMaskImage: 'linear-gradient(90deg, black 0%, black 42%, transparent 56%)',
            maskImage: 'linear-gradient(90deg, black 0%, black 42%, transparent 56%)',
          }}
        />

        {/* Layer 3 (z-[2]): Bottom-Left Harbor Skyline Silhouette */}
        <HarborSilhouette className="absolute bottom-0 left-0 z-[2] w-[38vw] min-w-[320px] max-w-[540px] h-auto opacity-[0.65]" />

        {/* Hero Left Content Column (z-10) */}
        <div className="relative z-10 h-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-14 flex items-center">
          <div className="max-w-[590px] pt-[38px]">
            <div className="flex flex-wrap items-center gap-3 mb-5">
              <span className="bg-[#0E1117] px-3.5 py-1.5 rounded-full inline-flex items-center gap-2">
                <span className="w-[7px] h-[7px] rounded-full bg-[#F25A1C]" />
                <span className="text-[11px] font-semibold tracking-[0.09em] text-white uppercase whitespace-nowrap">
                  HYBRID AIS ENVIRONMENT
                </span>
              </span>
              <span className="w-8 h-px bg-[#9AA1AB]" />
              <span className="text-[11.5px] font-medium tracking-[0.14em] text-[#4C5460] uppercase whitespace-nowrap">
                JNPA &middot; INNSA &middot; 2027
              </span>
            </div>

            <h1 className="font-extrabold text-[#0B101A] tracking-[-0.038em] leading-[0.94] text-[clamp(3.1rem,6.3vw,5.5rem)]">
              PRATYAKSH
            </h1>

            <h2 className="mt-2.5 text-[clamp(1.65rem,2.75vw,2.55rem)] font-medium tracking-[-0.022em] leading-[1.15] text-[#11151C]">
              Orchestrating Every Vessel<span className="text-[#F25A1C]">.</span>
            </h2>

            <p className="mt-5 text-[16px] md:text-[17px] leading-[1.58] text-[#4B5360] font-normal max-w-[460px]">
              Every ship triggers hundreds of port moves.
              <br />
              PRATYAKSH brings berths, cranes, and AI together.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={onNavigateSignIn}
                className="cursor-pointer h-[52px] px-7 rounded-[14px] bg-[#F25A1C] hover:bg-[#DC4E14] text-white text-[13px] font-semibold tracking-[0.045em] uppercase inline-flex items-center gap-2 shadow-[0_10px_24px_-10px_rgba(242,90,28,0.65)] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F25A1C] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F7F4EC]"
              >
                ENTER PRATYAKSH &rarr;
              </button>

              <button
                type="button"
                onClick={() => scrollToSection('how-it-works')}
                className="cursor-pointer h-[52px] px-6 rounded-[14px] border border-[#2C323B]/45 bg-[#F7F4EC]/75 backdrop-blur-[4px] hover:bg-white text-[#11151C] text-[13px] font-semibold tracking-[0.045em] uppercase inline-flex items-center gap-2.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F25A1C]"
              >
                <svg viewBox="0 0 12 14" className="h-3 w-3 fill-[#F25A1C]" aria-hidden="true">
                  <path d="M1 1.5L11 7L1 12.5V1.5Z" />
                </svg>
                SEE HOW IT WORKS
              </button>
            </div>

            <div className="mt-12 flex items-center gap-3.5">
              <span className="w-7 h-[2px] bg-[#F25A1C] rounded-full" />
              <span className="text-[11px] font-medium tracking-[0.19em] text-[#4E5560] uppercase">
                A SMARTER MARITIME TOMORROW
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================
          CHAPTER 1: #about (Warm Ivory #F7F4EC)
         ================================================================ */}
      <section
        id="about"
        className="relative bg-[#F7F4EC] border-t border-[#E3DED4] py-24 lg:py-32 scroll-mt-[78px]"
      >
        <div className="mx-auto max-w-[1280px] px-6 md:px-10 lg:px-14">
          {/* Eyebrow */}
          <Reveal className="mb-10 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span
                className="text-sm font-bold text-[#F25A1C]"
                style={{ fontFamily: "'Space Grotesk', 'JetBrains Mono', monospace" }}
              >
                01
              </span>
              <span className="h-px w-8 bg-[#C9C3B8]" />
              <span className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-[#0E1117]">
                ABOUT PRATYAKSH
              </span>
            </div>
            <span className="font-mono text-[11px] tracking-[0.08em] text-[#565D67]">
              JNPA &middot; INNSA &middot; 18.95&deg;N, 72.95&deg;E
            </span>
          </Reveal>

          {/* Asymmetric 2-Column Editorial Split */}
          <div className="grid lg:grid-cols-12 gap-12 lg:gap-16 items-start">
            {/* Left Column */}
            <Reveal className="lg:col-span-6 space-y-6">
              <h2 className="text-[clamp(2.2rem,4vw,3.4rem)] font-extrabold tracking-[-0.03em] leading-[1.05] text-[#0B101A]">
                Built for Real Port Decisions, Not Static Maps
                <span className="text-[#F25A1C]">.</span>
              </h2>

              <div className="space-y-4 text-[16px] leading-[1.7] text-[#4C5460]">
                <p>
                  Modern container terminals juggle approaching vessels, berth windows, quay
                  cranes, yard stacks, cold-chain warehouses, and ICD rail schedules
                  simultaneously&mdash;often across disconnected tools and spreadsheets.
                </p>
                <p>
                  <strong className="font-semibold text-[#0E1117]">PRATYAKSH</strong> unifies
                  Jawaharlal Nehru Port Authority (<span className="font-mono text-[14px]">INNSA</span>)
                  operations inside a single AI-native 3D command twin: live ShipFinder AIS vessel
                  intelligence paired with an interactive berth-to-rail simulation and Groq-powered
                  operations copilot.
                </p>
              </div>

              {/* Built For 3 Authorized Operator Roles */}
              <div className="pt-4">
                <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#565D67] mb-3">
                  Authorized Operator Roles
                </div>
                <div className="divide-y divide-[#E3DED4] border-y border-[#E3DED4]">
                  {OPERATOR_ROLES.map((item) => (
                    <div key={item.role} className="py-3.5 flex items-start gap-3">
                      <span className="mt-1.5 h-2 w-2 rounded-full bg-[#F25A1C] shrink-0" />
                      <div>
                        <div className="text-[14px] font-bold text-[#0E1117]">{item.role}</div>
                        <p className="text-[13.5px] leading-relaxed text-[#565D67]">{item.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </Reveal>

            {/* Right Column: Architectural Blueprint Specs Card */}
            <Reveal delayMs={120} className="lg:col-span-6">
              <div className="bg-white border border-[#DCD7CD] rounded-[16px] overflow-hidden shadow-[0_18px_45px_-22px_rgba(20,16,10,0.12)]">
                {/* Subtle hairline graph-paper header */}
                <div
                  className="px-7 py-5 border-b border-[#E6E1D7] flex flex-wrap items-center justify-between gap-2"
                  style={{
                    backgroundImage:
                      'linear-gradient(to right, rgba(220,215,205,0.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(220,215,205,0.35) 1px, transparent 1px)',
                    backgroundSize: '20px 20px',
                    backgroundColor: '#FAF8F3',
                  }}
                >
                  <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#0E1117]">
                    INNSA DIGITAL TWIN SCALE
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCD7CD] bg-white px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#0E1117]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#F25A1C]" />
                    HYBRID ARCHITECTURE
                  </span>
                </div>

                <div className="p-7 lg:p-8">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-7">
                    {BLUEPRINT_METRICS.map((m) => (
                      <div key={m.label}>
                        <div
                          className="text-[34px] font-bold tracking-[-0.03em] leading-none text-[#0E1117] tabular-nums"
                          style={{ fontFamily: "'Space Grotesk', sans-serif" }}
                        >
                          {m.value}
                        </div>
                        <div className="mt-2 text-[12px] font-medium text-[#565D67] leading-snug">
                          {m.label}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Honesty & Transparency Strip */}
                  <div className="border-t border-[#E6E1D7] mt-7 pt-5 grid sm:grid-cols-2 gap-3">
                    <div className="rounded-[10px] border border-[#E3DED4] bg-[#F7F4EC] px-3.5 py-2.5 flex items-start gap-2.5">
                      <span className="mt-1.5 h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                      <div className="text-[12px] leading-snug">
                        <span className="font-bold text-[#0E1117] uppercase tracking-wider text-[10px] block">
                          LIVE DATA
                        </span>
                        <span className="text-[#4C5460]">
                          ShipFinder AIS (INNSA Port &amp; Vessels)
                        </span>
                      </div>
                    </div>

                    <div className="rounded-[10px] border border-[#E3DED4] bg-[#F7F4EC] px-3.5 py-2.5 flex items-start gap-2.5">
                      <span className="mt-1.5 h-2 w-2 rounded-full bg-[#F25A1C] shrink-0" />
                      <div className="text-[12px] leading-snug">
                        <span className="font-bold text-[#0E1117] uppercase tracking-wider text-[10px] block">
                          SIMULATED OPS
                        </span>
                        <span className="text-[#4C5460]">
                          3D Berth, Crane, Yard &amp; Rail Physics
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* ================================================================
          CHAPTER 2: #features (Warm Parchment #F2EDE2)
         ================================================================ */}
      <section
        id="features"
        className="relative bg-[#F2EDE2] border-t border-[#E0DACD] py-24 lg:py-32 scroll-mt-[78px]"
      >
        <div className="mx-auto max-w-[1280px] px-6 md:px-10 lg:px-14">
          {/* Header Row */}
          <Reveal className="flex flex-wrap items-end justify-between gap-4 mb-10">
            <div>
              <div className="text-[11.5px] font-bold uppercase tracking-[0.14em] text-[#F25A1C]">
                02 / PLATFORM FEATURES
              </div>
              <h2 className="mt-2.5 text-[clamp(2rem,3.6vw,3rem)] font-extrabold tracking-[-0.03em] leading-[1.08] text-[#0B101A] max-w-2xl">
                From Channel Approach to ICD Rail, Fully Synced.
              </h2>
            </div>
            <p className="text-[14.5px] text-[#4C5460] max-w-xs">
              Explore every operational layer powering PRATYAKSH.
            </p>
          </Reveal>

          {/* Component A: Interactive 6-Stage Pipeline Explorer */}
          <Reveal>
            <div className="bg-white border border-[#DCD7CD] rounded-[16px] p-2 flex flex-wrap items-center gap-1.5">
              {PIPELINE_STAGES.map((stage, idx) => {
                const isActive = idx === activeStageIdx;
                return (
                  <React.Fragment key={stage.id}>
                    <button
                      type="button"
                      onClick={() => setActiveStageIdx(idx)}
                      className={`cursor-pointer flex-1 min-w-[110px] rounded-[11px] px-3.5 py-2.5 text-left transition-colors flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F25A1C] ${
                        isActive
                          ? 'bg-[#0E1117] text-white'
                          : 'bg-transparent text-[#4C5460] hover:bg-[#F7F4EC] hover:text-[#0E1117]'
                      }`}
                    >
                      <span
                        className={`font-mono text-[11px] font-bold ${
                          isActive ? 'text-[#F25A1C]' : 'text-[#8C887E]'
                        }`}
                      >
                        {stage.num}
                      </span>
                      <span className="text-[13px] font-semibold">{stage.label}</span>
                    </button>
                    {idx < PIPELINE_STAGES.length - 1 && (
                      <ArrowRight
                        className="hidden lg:block h-3.5 w-3.5 text-[#BDB7AA] shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            {/* Detail Panel */}
            <div
              key={activeStage.id}
              className="bg-white border border-[#DCD7CD] rounded-[16px] p-7 lg:p-9 mt-4 grid md:grid-cols-12 gap-8 items-center"
            >
              <div className="md:col-span-7 space-y-4">
                <div className="inline-flex items-center gap-2 rounded-full bg-[#F7F4EC] border border-[#E3DED4] px-3 py-1">
                  <span className="font-mono text-[11px] font-bold text-[#F25A1C]">
                    STAGE {activeStage.num}
                  </span>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#0E1117]">
                    {activeStage.label}
                  </span>
                </div>

                <h3 className="text-2xl font-bold tracking-[-0.02em] text-[#0E1117]">
                  {activeStage.title}
                </h3>

                <p className="text-[15px] leading-relaxed text-[#4C5460]">
                  {activeStage.summary}
                </p>

                <ul className="space-y-2 pt-1">
                  {activeStage.bullets.map((b) => (
                    <li key={b} className="flex items-start gap-2.5 text-[13.5px] text-[#0E1117]">
                      <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[#F25A1C] shrink-0" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Editorial Schematic Micro-Card */}
              <div className="md:col-span-5">
                <div className="rounded-[14px] border border-[#E3DED4] bg-[#F7F4EC] p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-[#E3DED4] pb-2.5">
                    <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#0E1117]">
                      {activeStage.schematicTag}
                    </span>
                    <span className="h-2 w-2 rounded-full bg-[#F25A1C]" />
                  </div>

                  <div className="space-y-3">
                    {activeStage.schematicRows.map((row) => (
                      <div key={row.left} className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11.5px]">
                          <span className="font-semibold text-[#0E1117]">{row.left}</span>
                          <span className="font-mono text-[10px] font-semibold text-[#565D67]">
                            {row.right}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[#E3DED4] overflow-hidden">
                          <div
                            style={{ width: `${row.pct}%` }}
                            className={`h-full rounded-full ${
                              row.accent ? 'bg-[#F25A1C]' : 'bg-[#0E1117]'
                            }`}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </Reveal>

          {/* Component B: Asymmetric 4-Card Editorial Bento Grid */}
          <div className="mt-10 grid md:grid-cols-12 gap-5">
            {/* 1. Large Signature Card (Dark) */}
            <Reveal className="md:col-span-7 bg-[#0E1117] text-white rounded-[18px] p-8 border border-[#1E2430] flex flex-col justify-between">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#F25A1C]">
                  QUOTA-SAFE HYBRID AIS
                </span>
                <h3 className="mt-2.5 text-2xl font-bold tracking-[-0.02em] text-white">
                  Live ShipFinder Integration Without Quota Waste.
                </h3>
                <p className="mt-3 text-[14.5px] leading-relaxed text-[#9AA3B2]">
                  Separates unmetered discovery calls from capped Starter endpoints while keeping{' '}
                  <code className="font-mono text-[12.5px] text-slate-200">SHIPFINDER_API_KEY</code>{' '}
                  strictly server-side inside{' '}
                  <code className="font-mono text-[12.5px] text-slate-200">backend/.env</code>.
                </p>
              </div>

              <div className="mt-6 rounded-[12px] border border-[#242C3A] bg-[#141923] divide-y divide-[#242C3A]">
                <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                  <span className="text-slate-200 font-medium">
                    Port Info &middot; Vessels Nearby &middot; Vessel Search
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    UNMETERED
                  </span>
                </div>
                <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                  <span className="text-slate-200 font-medium">
                    Vessel Position (50) &middot; Fleet Position (50) &middot; History Track (10)
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F25A1C]/40 bg-[#F25A1C]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#FF9B77]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#F25A1C]" />
                    CAPPED + CACHED
                  </span>
                </div>
              </div>
            </Reveal>

            {/* 2. Groq Copilot & Voice Agent Card */}
            <Reveal
              delayMs={80}
              className="md:col-span-5 bg-white rounded-[18px] p-8 border border-[#DCD7CD] flex flex-col justify-between"
            >
              <div>
                {/* Minimal Orange Waveform SVG */}
                <svg viewBox="0 0 84 28" className="h-7 w-20" fill="none" aria-hidden="true">
                  {[6, 14, 24, 18, 26, 12, 20, 9, 15, 7].map((h, i) => (
                    <rect
                      key={i}
                      x={i * 8 + 2}
                      y={(28 - h) / 2}
                      width="3.5"
                      height={h}
                      rx="1.75"
                      fill="#F25A1C"
                      opacity={i % 2 === 0 ? 1 : 0.65}
                    />
                  ))}
                </svg>

                <h3 className="mt-4 text-xl font-bold tracking-[-0.02em] text-[#0E1117]">
                  Groq Copilot &amp; Voice Agent
                </h3>
                <p className="mt-2.5 text-[14px] leading-relaxed text-[#4C5460]">
                  Hands-free operations intelligence for port shift leads with human-in-the-loop
                  approvals before critical dock changes.
                </p>
              </div>

              <div className="mt-6 flex flex-wrap gap-2">
                {['Auto-Manage', 'Live Briefing', 'Mic Commands', 'Approve AI Allocation'].map(
                  (chip) => (
                    <span
                      key={chip}
                      className="rounded-full border border-[#E3DED4] bg-[#F7F4EC] px-3 py-1 text-[11.5px] font-semibold text-[#0E1117]"
                    >
                      {chip}
                    </span>
                  )
                )}
              </div>
            </Reveal>

            {/* 3. Specialized Storage & ICD Rail Routing */}
            <Reveal
              delayMs={120}
              className="md:col-span-6 bg-white rounded-[18px] p-8 border border-[#DCD7CD]"
            >
              <h3 className="text-xl font-bold tracking-[-0.02em] text-[#0E1117]">
                Specialized Storage &amp; ICD Rail Routing
              </h3>
              <p className="mt-2 text-[14px] leading-relaxed text-[#4C5460]">
                Cargo-aware routing across five specialized warehouses and outbound inland rail
                corridors.
              </p>

              <div className="mt-5 flex flex-wrap gap-2">
                {[
                  'WH-01 Reefer',
                  'WH-02 Electronics',
                  'WH-03 CFS',
                  'WH-04 Hazardous',
                  'WH-05 Customs LCL',
                ].map((wh) => (
                  <span
                    key={wh}
                    className="rounded-md border border-[#E3DED4] bg-[#F7F4EC] px-2.5 py-1 font-mono text-[11px] font-medium text-[#0E1117]"
                  >
                    {wh}
                  </span>
                ))}
              </div>

              <div className="mt-4 pt-4 border-t border-[#E6E1D7] flex flex-wrap items-center gap-2 text-[12px] text-[#565D67]">
                <span className="font-semibold text-[#0E1117]">Rail Corridors:</span>
                {['Dadri ICD', 'Ahmedabad', 'Pune / Nagpur'].map((corr) => (
                  <span
                    key={corr}
                    className="rounded-full bg-[#0E1117] px-2.5 py-0.5 text-[11px] font-medium text-white"
                  >
                    {corr}
                  </span>
                ))}
              </div>
            </Reveal>

            {/* 4. What-If Scenario Comparison */}
            <Reveal
              delayMs={160}
              className="md:col-span-6 bg-white rounded-[18px] p-8 border border-[#DCD7CD] border-t-2 border-t-[#F25A1C]"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xl font-bold tracking-[-0.02em] text-[#0E1117]">
                  What-If Scenario Comparison
                </h3>
                <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#F25A1C]">
                  Simulation Comparison
                </span>
              </div>
              <p className="mt-2 text-[14px] leading-relaxed text-[#4C5460]">
                Built-in Manual vs AI comparison workflow helping operators evaluate berth
                congestion and allocation choices before acting&mdash;without disrupting live dock
                operations.
              </p>

              <div className="mt-5 grid grid-cols-2 gap-3 rounded-[12px] border border-[#E3DED4] bg-[#F7F4EC] p-4">
                <div>
                  <div className="text-[11px] font-semibold text-[#565D67]">Manual Dispatch</div>
                  <div className="mt-2 h-2 w-full rounded-full bg-[#E3DED4] overflow-hidden">
                    <div className="h-full w-[62%] rounded-full bg-[#0E1117]" />
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-[#0E1117]">AI-Assisted</div>
                  <div className="mt-2 h-2 w-full rounded-full bg-[#E3DED4] overflow-hidden">
                    <div className="h-full w-[88%] rounded-full bg-[#F25A1C]" />
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* ================================================================
          CHAPTER 3: #how-it-works (Deep Maritime Ink #0E1117)
         ================================================================ */}
      <section
        id="how-it-works"
        className="relative bg-[#0E1117] text-white py-24 lg:py-32 scroll-mt-[78px]"
      >
        {/* Ultra-subtle thin #F25A1C gradient horizon hairline */}
        <div
          aria-hidden="true"
          className="absolute top-0 right-0 left-0 h-[1px]"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(242,90,28,0.65) 50%, transparent 100%)',
          }}
        />

        <div className="mx-auto max-w-[1280px] px-6 md:px-10 lg:px-14">
          <Reveal className="max-w-3xl">
            <div className="text-[11.5px] font-bold uppercase tracking-[0.14em] text-[#F25A1C]">
              03 / HOW IT WORKS
            </div>
            <h2 className="mt-2.5 text-[clamp(2rem,3.8vw,3.1rem)] font-extrabold tracking-[-0.03em] leading-[1.06] text-white">
              From Raw AIS Ping to 3D Port Command.
            </h2>
            <p className="mt-3 text-[15.5px] leading-relaxed text-[#9AA3B2]">
              Engineered with cache-first proxy safety, persistent WebGL rendering, and zero-key
              frontend exposure.
            </p>
          </Reveal>

          {/* 4-Step Horizontal Architecture Strip */}
          <div className="relative mt-14 grid md:grid-cols-4 gap-6">
            {/* Subtle horizontal connector line behind desktop cards */}
            <div
              aria-hidden="true"
              className="hidden md:block absolute top-11 right-8 left-8 h-px border-t border-dashed border-[#2A3344] z-0"
            />

            {HOW_IT_WORKS_STEPS.map((step, idx) => (
              <Reveal
                key={step.tag}
                delayMs={idx * 70}
                className="relative z-10 bg-[#141923] border border-[#242C3A] hover:border-[#F25A1C]/60 rounded-[16px] p-6 transition-colors"
              >
                <span className="inline-block rounded-full bg-[#0E1117] border border-[#2A3344] px-3 py-1 font-mono text-[10.5px] font-bold tracking-wider text-[#F25A1C]">
                  {step.tag}
                </span>
                <h3 className="mt-4 text-[16px] font-bold text-white">{step.title}</h3>
                <p className="mt-2 text-[13.5px] leading-relaxed text-[#9AA3B2]">{step.body}</p>
              </Reveal>
            ))}
          </div>

          {/* Crisp Horizontal System Flow Diagram */}
          <Reveal
            delayMs={140}
            className="mt-10 bg-[#0B0F16] border border-[#1E2633] rounded-[16px] p-6 lg:p-8"
          >
            <div className="flex flex-col md:flex-row items-center justify-between gap-4">
              {[
                {
                  title: 'ShipFinder AIS',
                  sub: 'INNSA · Unmetered + Capped',
                },
                {
                  title: 'FastAPI Proxy + Cache',
                  sub: 'Server-Side .env · Safe Quota',
                },
                {
                  title: 'React + Three.js Twin',
                  sub: 'Persistent Canvas · Live HUD',
                },
                {
                  title: 'Groq Copilot & Voice',
                  sub: 'Auto-Manage · Briefing',
                },
              ].map((node, idx, arr) => (
                <React.Fragment key={node.title}>
                  <div className="w-full md:w-auto flex-1 rounded-[12px] border border-[#242C3A] bg-[#141923] px-4 py-3.5 text-center">
                    <div className="text-[13px] font-bold text-white">{node.title}</div>
                    <div className="mt-1 font-mono text-[10.5px] text-[#9AA3B2]">{node.sub}</div>
                  </div>
                  {idx < arr.length - 1 && (
                    <div className="shrink-0 text-[#F25A1C]">
                      <ArrowDown className="h-4 w-4 md:hidden" aria-hidden="true" />
                      {idx === arr.length - 2 ? (
                        <ArrowLeftRight className="hidden md:block h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ArrowRight className="hidden md:block h-4 w-4" aria-hidden="true" />
                      )}
                    </div>
                  )}
                </React.Fragment>
              ))}
            </div>
          </Reveal>

          {/* Engineering Reliability Strip */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3 text-[12px]">
            {[
              { text: 'Zero API Keys in Browser Bundles', dot: 'bg-emerald-400' },
              { text: 'HMR-Isolated JSON Cache (No Reload Flicker)', dot: 'bg-[#F25A1C]' },
              { text: 'Lazy-Loaded 3D Engine (Fast Landing Startup)', dot: 'bg-emerald-400' },
            ].map((pill) => (
              <span
                key={pill.text}
                className="inline-flex items-center gap-2 bg-[#141923] border border-[#263041] rounded-full px-4 py-2 text-[#CBD2DC]"
              >
                <span className={`h-1.5 w-1.5 rounded-full ${pill.dot}`} />
                {pill.text}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* ================================================================
          FINAL CTA & #contact FOOTER (bg-[#0B0F16])
         ================================================================ */}
      <footer
        id="contact"
        className="bg-[#0B0F16] border-t border-[#1E2532] py-20 lg:py-24 text-white scroll-mt-[78px]"
      >
        <div className="mx-auto max-w-[1280px] px-6 md:px-10 lg:px-14">
          <Reveal className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
            <div className="max-w-xl">
              <h2 className="text-[clamp(2rem,3.6vw,3rem)] font-bold tracking-[-0.025em] leading-[1.1] text-white">
                Ready to enter the control room?
              </h2>
              <p className="mt-3 text-[15px] leading-relaxed text-[#9AA3B2]">
                Sign in with an authorized operator role or jump straight into the live JNPA digital
                twin as a Judge / Guest.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3.5 shrink-0">
              <button
                type="button"
                onClick={onNavigateSignIn}
                className="cursor-pointer rounded-[14px] bg-[#F25A1C] hover:bg-[#DC4E14] px-7 py-3.5 text-[13px] font-semibold uppercase tracking-[0.04em] text-white transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F25A1C]"
              >
                SIGN IN TO CONSOLE &rarr;
              </button>
              <button
                type="button"
                onClick={onLaunchDemo}
                className="cursor-pointer rounded-[14px] border border-white/25 hover:border-white/50 px-7 py-3.5 text-[13px] font-semibold uppercase tracking-[0.04em] text-white transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F25A1C]"
              >
                LAUNCH JUDGE DEMO &rarr;
              </button>
            </div>
          </Reveal>

          {/* Minimal Footer Row */}
          <div className="mt-16 pt-8 border-t border-[#1A212E] flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div>
              <PratyakshLogo size="sm" tone="light" onClick={() => scrollToSection('home')} />
              <p className="mt-2 text-xs text-[#9AA3B2]">
                JNPA &middot; INNSA &middot; 18.95&deg;N, 72.95&deg;E &middot; Jawaharlal Nehru Port
                Authority Digital Twin
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-6 text-[13px] font-medium text-[#9AA3B2]">
              {NAV_ITEMS.filter((item) => item.id !== 'contact').map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className="cursor-pointer hover:text-white transition-colors"
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="text-xs text-[#6E7787]">
              Provisioned Operations Access
            </div>
          </div>
        </div>
      </footer>

      {/* Minimal Floating Back-to-Top Button (appears after scrolling > 500px) */}
      {showBackToTop && (
        <button
          type="button"
          onClick={() => scrollToSection('home')}
          aria-label="Back to top"
          title="Back to top"
          className="fixed right-6 bottom-6 z-40 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-[#0E1117] text-white shadow-lg transition hover:bg-[#F25A1C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F25A1C]"
        >
          <ArrowUp className="h-4 w-4" />
        </button>
      )}
    </div>
  );
};
