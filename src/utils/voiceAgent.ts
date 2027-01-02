import type { WeatherMode } from '../simulation/weatherConfig';
import type { CameraPresetId, OfficerRole, SectorType } from '../store/usePortStore';

export interface TrainStatePayload {
    id: string;
    teu_loaded: number;
    teu_capacity: number;
}

export interface WarehouseStatePayload {
    id: string;
    free_pct: number;
}

export interface SectorVoiceConfig {
    title: string;
    placeholder: string;
    allowedTools: readonly string[];
    scopeLabel: string;
}

export const SECTOR_VOICE_CONFIG: Record<SectorType, SectorVoiceConfig> = {
    ALL_OPS: {
        title: 'PRATYAKSH VOICE AGENT - PORT GM OVERRIDE',
        placeholder: 'Give me full cross-ops status briefing and check dock bottlenecks',
        allowedTools: ['cross_ops_summary', 'read_only_alerts', 'executive_override_with_confirmation'],
        scopeLabel: 'Full Port Command (All Sectors)',
    },
    DOCKS: {
        title: 'PRATYAKSH VOICE AGENT - DOCK OPS',
        placeholder: 'Assign Crane QC-02 to Berth 01 immediately',
        allowedTools: ['berths', 'quay_cranes', 'tugs', 'mooring_departure'],
        scopeLabel: 'Dock Station (Berths, Quay Cranes, Tugs)',
    },
    TRANSPORT: {
        title: 'PRATYAKSH VOICE AGENT - TRANSPORT OPS',
        placeholder: 'Fast-track reefer trucks through Gate 3 to WH-02',
        allowedTools: ['gates', 'tas_queue', 'icd_rail_tracks', 'dispatch'],
        scopeLabel: 'Transport & Rail (Gates, TAS Queue, ICD Rail)',
    },
    YARD: {
        title: 'PRATYAKSH VOICE AGENT - YARD OPS',
        placeholder: 'Show over-dwell containers in Block A and reassign RTG-12',
        allowedTools: ['yard_blocks', 'teu_capacity', 'reefer_bays', 'rtg_cranes'],
        scopeLabel: 'Open Yard (Blocks A–D, BMCT, RTG Cranes)',
    },
    WAREHOUSE: {
        title: 'PRATYAKSH VOICE AGENT - WAREHOUSE OPS',
        placeholder: 'Check capacity in WH-01 and prioritize put-away',
        allowedTools: ['wh_01_to_05', 'bay_doors', 'put_away_queue', 'cfs_customs'],
        scopeLabel: 'Warehouse & CFS (WH-01 to WH-05, Bay Doors, Customs)',
    },
};

export function resolveEffectiveSector(
    userRole: OfficerRole,
    activeSector: SectorType
): SectorType {
    switch (userRole) {
        case 'DOCK_OFFICER':
            return 'DOCKS';
        case 'TRANSPORT_OFFICER':
            return 'TRANSPORT';
        case 'YARD_OFFICER':
            return 'YARD';
        case 'WH_OFFICER':
            return 'WAREHOUSE';
        case 'MANAGER':
        default:
            return activeSector;
    }
}

export interface PortStatePayload {
    role?: OfficerRole;
    activeSector?: SectorType;
    scopedSnapshot?: Record<string, unknown>;
    active_sector?: SectorType;
    user_role?: OfficerRole;
    active_ships: number;
    surge_active: boolean;
    sts04_locked: boolean;
    dispatch_mode: 'balanced' | 'rail_priority';
    active_itvs: number;
    total_itvs: number;
    active_sts: number;
    total_sts: number;
    open_yard_free_pct: number;
    avg_turnaround_sec: number;
    trains: TrainStatePayload[];
    warehouses: WarehouseStatePayload[];
}

export type CopilotAction =
    | { name: 'set_sts04_lock'; args: { locked: boolean } }
    | { name: 'set_dispatch_mode'; args: { mode: 'balanced' | 'rail_priority' } }
    | { name: 'set_vessel_surge'; args: { active: boolean; count: number } }
    | {
        name: 'dispatch_train';
        args: {
            train_id: 'TRAIN-01' | 'TRAIN-02' | 'TRAIN-03' | 'TRAIN-04' | 'TRAIN-05';
        };
    }
    | { name: 'rebalance_port'; args: { reason: string } }
    | { name: 'set_night_mode'; args: { night: boolean } }
    | { name: 'set_weather_mode'; args: { mode: WeatherMode } }
    | { name: 'set_sim_paused'; args: { paused: boolean } }
    | { name: 'set_pipe_xray'; args: { active: boolean } }
    | { name: 'set_camera_preset'; args: { preset: CameraPresetId } };

export interface CopilotResponse {
    reply: string;
    actions: CopilotAction[];
    source: 'groq' | 'fallback' | 'whisper' | 'local';
    api_version?: string;
    transcript?: string;
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/$/, '');

export function hasRemoteCopilotBackend(): boolean {
    return API_BASE.length > 0;
}

let voiceMuted = false;

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    // Pre-warm Chrome's voice list so en-IN is available on first utterance.
    window.speechSynthesis.getVoices();
}

export function isVoiceMuted(): boolean {
    return voiceMuted;
}

export function setVoiceMuted(muted: boolean): void {
    voiceMuted = muted;
    if (muted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
    }
}

export function stopSpeaking(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
    }
}

export function speakStatus(text: string): void {
    if (
        voiceMuted ||
        typeof window === 'undefined' ||
        !('speechSynthesis' in window)
    ) {
        return;
    }
    const cleaned = text.trim();
    if (!cleaned) return;

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(cleaned);
    const voices = window.speechSynthesis.getVoices();
    const preferred =
        voices.find((v) => v.lang === 'en-IN') ??
        voices.find((v) => v.lang.startsWith('en-IN')) ??
        voices.find((v) => v.lang.startsWith('en'));

    if (preferred) {
        utterance.voice = preferred;
        utterance.lang = preferred.lang;
    } else {
        utterance.lang = 'en-IN';
    }
    utterance.rate = 1.05;
    window.speechSynthesis.speak(utterance);
}

function summarizeLocalActions(actions: CopilotAction[]): string {
    const phrases: string[] = [];
    for (const action of actions) {
        switch (action.name) {
            case 'set_sts04_lock':
                phrases.push(
                    action.args.locked
                        ? 'locked STS-04 for maintenance'
                        : 'unlocked STS-04 back into service'
                );
                break;
            case 'set_dispatch_mode':
                phrases.push(
                    action.args.mode === 'rail_priority'
                        ? 'switched dispatch to rail priority'
                        : 'restored balanced dispatch mode'
                );
                break;
            case 'set_vessel_surge':
                phrases.push(
                    action.args.active
                        ? `activated vessel surge with ${action.args.count} incoming ships`
                        : 'cleared the vessel surge'
                );
                break;
            case 'dispatch_train':
                phrases.push(`dispatched ${action.args.train_id}`);
                break;
            case 'rebalance_port':
                phrases.push('rebalanced docks, cranes, and fleet assignments');
                break;
            case 'set_night_mode':
                phrases.push(
                    action.args.night
                        ? 'switched operations to night lighting'
                        : 'switched operations to daylight mode'
                );
                break;
            case 'set_weather_mode':
                phrases.push(`set weather to ${action.args.mode.toLowerCase().replace(/_/g, ' ')}`);
                break;
            case 'set_sim_paused':
                phrases.push(action.args.paused ? 'paused the simulation' : 'resumed the simulation');
                break;
            case 'set_pipe_xray':
                phrases.push(
                    action.args.active
                        ? 'enabled subsurface pipeline X-Ray'
                        : 'disabled subsurface pipeline X-Ray'
                );
                break;
            case 'set_camera_preset':
                phrases.push(`focused camera on ${action.args.preset}`);
                break;
        }
    }

    if (phrases.length === 0) {
        return 'Standing by. No port control changes were needed.';
    }
    if (phrases.length === 1) return `Done. I ${phrases[0]}.`;
    if (phrases.length === 2) return `Done. I ${phrases[0]} and ${phrases[1]}.`;
    return `Done. I ${phrases.slice(0, -1).join(', ')}, and ${phrases[phrases.length - 1]}.`;
}

/**
 * Pure frontend deterministic command parser so Voice & Text Copilot
 * operates seamlessly offline / without a Python backend.
 */
export function runLocalCopilot(
    prompt: string,
    state: PortStatePayload
): CopilotResponse {
    const text = prompt.toLowerCase().trim();
    const role: OfficerRole = state.role ?? state.user_role ?? 'MANAGER';
    const effectiveSector = resolveEffectiveSector(
        role,
        state.activeSector ?? state.active_sector ?? 'ALL_OPS'
    );

    if (effectiveSector !== 'ALL_OPS') {
        const asksDock = /\b(berth|mooring|tug|sts[\s-]?04|quay crane|qc-\d|vessel surge)\b/.test(text);
        const asksTransport = /\b(train[\s-]?0?[1-5]|rail|rake|gate\s*\d|tas queue)\b/.test(text);
        const asksYard = /\b(block\s*[a-d]|rtg|dwell|stacking|open yard)\b/.test(text);
        const asksWarehouse = /\b(wh-?0?[1-5]|warehouse|put-away|put away|cfs|customs seal|bay door)\b/.test(text);

        const outOfScope =
            (effectiveSector === 'DOCKS' && (asksTransport || asksYard || asksWarehouse)) ||
            (effectiveSector === 'TRANSPORT' && (asksDock || asksYard || asksWarehouse)) ||
            (effectiveSector === 'YARD' && (asksDock || asksTransport || asksWarehouse)) ||
            (effectiveSector === 'WAREHOUSE' && (asksDock || asksTransport || asksYard));

        if (outOfScope) {
            return {
                reply: `Access restricted. Your authorized scope is ${SECTOR_VOICE_CONFIG[effectiveSector].scopeLabel}. Please switch or contact the Port General Manager for cross-sector commands.`,
                actions: [],
                source: 'local',
                api_version: 'frontend-v1',
            };
        }
    }

    const actions: CopilotAction[] = [];

    if (
        /\b(unlock sts|restore sts|sts-04 on|sts 04 on|release lock|crane online|unlock crane)\b/.test(text)
    ) {
        actions.push({ name: 'set_sts04_lock', args: { locked: false } });
    } else if (
        /(sts[\s-]?04|maintenance|crane lock|crane down|crane outage|lock crane)/.test(text)
    ) {
        actions.push({ name: 'set_sts04_lock', args: { locked: true } });
    }

    if (
        /(balanced|normal mode|rail off|disable rail|stop rail|road priority)/.test(text)
    ) {
        actions.push({ name: 'set_dispatch_mode', args: { mode: 'balanced' } });
    } else if (
        text.includes('rail') &&
        /(priority|mode|switch|shift|enable|activate)/.test(text)
    ) {
        actions.push({ name: 'set_dispatch_mode', args: { mode: 'rail_priority' } });
    }

    if (
        /(stop surge|clear surge|disable surge|surge off|remove surge|cancel surge)/.test(text)
    ) {
        actions.push({ name: 'set_vessel_surge', args: { active: false, count: 2 } });
    } else if (
        /(surge|ships arrived|extra ship|spawn ship|late ship|add ship)/.test(text)
    ) {
        const m = /\b([1-4])\s+(?:more\s+|extra\s+|new\s+|late\s+)?ships?\b/.exec(text);
        const count = m ? Number.parseInt(m[1], 10) : 2;
        actions.push({ name: 'set_vessel_surge', args: { active: true, count } });
    }

    const trainMatch = /\btrain[\s-]*0?([1-5])\b/.exec(text);
    if (
        trainMatch &&
        /(dispatch|send|depart|clear|launch)/.test(text)
    ) {
        actions.push({
            name: 'dispatch_train',
            args: {
                train_id: `TRAIN-0${trainMatch[1]}` as
                    | 'TRAIN-01'
                    | 'TRAIN-02'
                    | 'TRAIN-03'
                    | 'TRAIN-04'
                    | 'TRAIN-05',
            },
        });
    } else if (
        /\b(dispatch|send|depart)\s+(?:a\s+|the\s+|next\s+)?train\b/.test(text)
    ) {
        const fullest = [...state.trains].sort((a, b) => b.teu_loaded - a.teu_loaded)[0];
        if (fullest && /^TRAIN-0[1-5]$/.test(fullest.id)) {
            actions.push({
                name: 'dispatch_train',
                args: {
                    train_id: fullest.id as
                        | 'TRAIN-01'
                        | 'TRAIN-02'
                        | 'TRAIN-03'
                        | 'TRAIN-04'
                        | 'TRAIN-05',
                },
            });
        }
    }

    if (/(rebalance|optimize|allocate|auto assign)/.test(text)) {
        actions.push({ name: 'rebalance_port', args: { reason: prompt.slice(0, 80) } });
    }

    if (/\b(night mode|night ops|switch to night|turn on night|dark mode)\b/.test(text)) {
        actions.push({ name: 'set_night_mode', args: { night: true } });
    } else if (/\b(day mode|daylight|switch to day|morning)\b/.test(text)) {
        actions.push({ name: 'set_night_mode', args: { night: false } });
    }

    if (/\b(cyclone|storm alert)\b/.test(text)) {
        actions.push({ name: 'set_weather_mode', args: { mode: 'CYCLONE_ALERT' } });
    } else if (/\b(monsoon|heavy rain|rain)\b/.test(text)) {
        actions.push({ name: 'set_weather_mode', args: { mode: 'SW_MONSOON' } });
    } else if (/\b(squall|thunder)\b/.test(text)) {
        actions.push({ name: 'set_weather_mode', args: { mode: 'POST_MONSOON_SQUALL' } });
    } else if (/\b(fog|mist|visibility)\b/.test(text)) {
        actions.push({ name: 'set_weather_mode', args: { mode: 'COASTAL_FOG' } });
    } else if (/\b(haze|summer)\b/.test(text)) {
        actions.push({ name: 'set_weather_mode', args: { mode: 'SUMMER_HAZE' } });
    } else if (/\b(clear weather|clear sky|clear winter|sunny)\b/.test(text)) {
        actions.push({ name: 'set_weather_mode', args: { mode: 'CLEAR_WINTER' } });
    }

    if (/\b(pause sim|pause simulation|freeze)\b/.test(text)) {
        actions.push({ name: 'set_sim_paused', args: { paused: true } });
    } else if (/\b(resume sim|resume simulation|unpause|play sim)\b/.test(text)) {
        actions.push({ name: 'set_sim_paused', args: { paused: false } });
    }

    if (/\b(x-ray|xray|pipeline)\b/.test(text)) {
        const off = /\b(off|hide|disable|close)\b/.test(text);
        actions.push({ name: 'set_pipe_xray', args: { active: !off } });
    }

    if (/\b(top view|satellite view)\b/.test(text)) {
        actions.push({ name: 'set_camera_preset', args: { preset: 'top' } });
    } else if (/\b(aerial|overview|3d view)\b/.test(text)) {
        actions.push({ name: 'set_camera_preset', args: { preset: 'free' } });
    } else if (/\b(open yard|focus yard|show yard)\b/.test(text)) {
        actions.push({ name: 'set_camera_preset', args: { preset: 'yard' } });
    } else if (/\b(focus rail|show rail|rail terminal)\b/.test(text)) {
        actions.push({ name: 'set_camera_preset', args: { preset: 'rail' } });
    } else if (/\b(focus warehouses|show warehouses)\b/.test(text)) {
        actions.push({ name: 'set_camera_preset', args: { preset: 'warehouses' } });
    } else if (/\b(focus berths|focus docks|berth close)\b/.test(text)) {
        actions.push({ name: 'set_camera_preset', args: { preset: 'docks' } });
    }

    if (actions.length > 0) {
        return {
            reply: summarizeLocalActions(actions),
            actions,
            source: 'local',
            api_version: 'frontend-v1',
        };
    }

    const railLoaded = state.trains.reduce((acc, t) => acc + t.teu_loaded, 0);
    const railCap = state.trains.reduce((acc, t) => acc + t.teu_capacity, 0) || 80;
    const lockNote = state.sts04_locked ? 'STS-04 is locked' : 'all scheduled cranes are active';
    return {
        reply:
            `Currently tracking ${state.active_ships} ships with ${lockNote}, ` +
            `${railLoaded} of ${railCap} rail TEU loaded, and ` +
            `${Math.round(state.open_yard_free_pct)} percent open yard free.`,
        actions: [],
        source: 'local',
        api_version: 'frontend-v1',
    };
}

export async function sendTextCommand(
    prompt: string,
    portState: PortStatePayload
): Promise<CopilotResponse> {
    if (!hasRemoteCopilotBackend()) {
        return runLocalCopilot(prompt, portState);
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 5000);

    try {
        const res = await fetch(`${API_BASE}/api/copilot`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt, port_state: portState }),
            signal: controller.signal,
        });

        if (!res.ok) {
            return runLocalCopilot(prompt, portState);
        }
        return (await res.json()) as CopilotResponse;
    } catch {
        return runLocalCopilot(prompt, portState);
    } finally {
        window.clearTimeout(timeoutId);
    }
}

export async function sendVoiceCommand(
    audioBlob: Blob,
    portState: PortStatePayload
): Promise<CopilotResponse> {
    if (!hasRemoteCopilotBackend()) {
        throw new Error('No remote Whisper backend configured.');
    }

    const formData = new FormData();
    const ext = audioBlob.type.includes('mp4')
        ? 'mp4'
        : audioBlob.type.includes('ogg')
            ? 'ogg'
            : 'webm';
    formData.append('audio', audioBlob, `command.${ext}`);
    formData.append('port_state', JSON.stringify(portState));

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 9000);

    try {
        const res = await fetch(`${API_BASE}/api/voice-command`, {
            method: 'POST',
            body: formData,
            signal: controller.signal,
        });

        if (!res.ok) {
            const errText = await res.text().catch(() => '');
            throw new Error(`Voice API error (${res.status}): ${errText}`);
        }
        return (await res.json()) as CopilotResponse;
    } finally {
        window.clearTimeout(timeoutId);
    }
}

interface SpeechRecognitionAlternativeLike {
    transcript: string;
}

interface SpeechRecognitionResultLike {
    0: SpeechRecognitionAlternativeLike;
    isFinal: boolean;
}

interface SpeechRecognitionEventLike {
    results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
    error: string;
}

export interface BrowserSpeechRecognitionHandle {
    stop: () => void;
}

interface SpeechRecognitionCtor {
    new (): {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        continuous: boolean;
        onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
        onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
    };
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
    if (typeof window === 'undefined') return null;
    const win = window as unknown as {
        SpeechRecognition?: SpeechRecognitionCtor;
        webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isBrowserSpeechRecognitionSupported(): boolean {
    return getSpeechRecognitionCtor() !== null;
}

export function startBrowserSpeechRecognition(handlers: {
    onTranscript: (transcript: string) => void;
    onError: (message: string) => void;
    onEnd: () => void;
}): BrowserSpeechRecognitionHandle | null {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return null;

    const rec = new Ctor();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.continuous = false;

    let emitted = false;
    rec.onresult = (ev) => {
        const lastIdx = ev.results.length - 1;
        const transcript = lastIdx >= 0 ? ev.results[lastIdx]?.[0]?.transcript?.trim() : '';
        if (transcript && !emitted) {
            emitted = true;
            handlers.onTranscript(transcript);
        }
    };
    rec.onerror = (ev) => {
        const code = ev.error;
        const friendly =
            code === 'not-allowed' || code === 'service-not-allowed'
                ? 'Microphone permission denied.'
                : code === 'no-speech'
                    ? 'No speech detected. Try again or use Type.'
                    : `Speech recognition error (${code}).`;
        handlers.onError(friendly);
    };
    rec.onend = () => {
        handlers.onEnd();
    };

    rec.start();
    return {
        stop: () => {
            try {
                rec.stop();
            } catch {
                // Ignore if already stopped
            }
        },
    };
}

export const SECTOR_BRIEF_HEADER: Record<SectorType, string> = {
    ALL_OPS: 'PORT GM BRIEF',
    DOCKS: 'DOCK BRIEF',
    YARD: 'YARD BRIEF',
    TRANSPORT: 'TRANSPORT BRIEF',
    WAREHOUSE: 'WAREHOUSE BRIEF',
};

export interface ScopedOpsInput {
    berths: { id: string; label: string; vesselName: string | null; status: string; progressPct: number }[];
    quayCranes: { id: string; status: string; utilizationPct: number }[];
    incomingVessels: { name: string; eta: string; status: string }[];
    inboundTotalCount: number;
    tugs: { id: string; status: string }[];
    windGustKnots: number;
    yardBlocks: { id: string; name: string; utilizationPct: number; usedTeu: number; tag: string }[];
    yardTotalCapacityTeu: number;
    yardDwellAvgDays: number;
    rtgGroups: { label: string; onlineCount: number; totalCount: number }[];
    stackingHeights: { level: string; pct: number }[];
    reeferTempC: number;
    activeTrucksTotal: number;
    gateInPerHr: number;
    gateOutPerHr: number;
    gateTurnaroundMin: number;
    tasQueueCount: number;
    northGateLanes: { name: string; status: string; ratePerHr: number }[];
    railTracks: { id: string; name: string; status: string; occupied: boolean; loadedTeu: number; capacityTeu: number }[];
    warehouses: { id: string; name: string; utilizationPct: number; baysOccupied: number; baysTotal: number }[];
    cfsUtilizationPct: number;
    putAwayJobsCount: number;
    pendingClearanceCount: number;
    avgTurnaroundHours: number;
    vesselEfficiencyPct: number;
    railDispatchOnTimePct: number;
    actionLogs: { zone: string; time: string; message: string }[];
}

export function buildScopedSnapshot(
    scopedSector: SectorType,
    ops: ScopedOpsInput
): Record<string, unknown> {
    switch (scopedSector) {
        case 'DOCKS':
            return {
                sector: 'DOCKS',
                berths: ops.berths,
                quayCranes: ops.quayCranes,
                incomingVessels: ops.incomingVessels,
                inboundTotalCount: ops.inboundTotalCount,
                tugs: ops.tugs,
                windGustKnots: ops.windGustKnots,
                logs: ops.actionLogs.filter((l) => l.zone === 'dock_station').slice(0, 5),
            };
        case 'YARD':
            return {
                sector: 'YARD',
                yardBlocks: ops.yardBlocks,
                yardTotalCapacityTeu: ops.yardTotalCapacityTeu,
                yardDwellAvgDays: ops.yardDwellAvgDays,
                rtgGroups: ops.rtgGroups,
                stackingHeights: ops.stackingHeights,
                reeferTempC: ops.reeferTempC,
                logs: ops.actionLogs.filter((l) => l.zone === 'open_yard').slice(0, 5),
            };
        case 'TRANSPORT':
            return {
                sector: 'TRANSPORT',
                activeTrucksTotal: ops.activeTrucksTotal,
                gateInPerHr: ops.gateInPerHr,
                gateOutPerHr: ops.gateOutPerHr,
                gateTurnaroundMin: ops.gateTurnaroundMin,
                tasQueueCount: ops.tasQueueCount,
                northGateLanes: ops.northGateLanes,
                railTracks: ops.railTracks,
                logs: ops.actionLogs.filter((l) => l.zone === 'transport').slice(0, 5),
            };
        case 'WAREHOUSE':
            return {
                sector: 'WAREHOUSE',
                warehouses: ops.warehouses,
                cfsUtilizationPct: ops.cfsUtilizationPct,
                putAwayJobsCount: ops.putAwayJobsCount,
                pendingClearanceCount: ops.pendingClearanceCount,
                logs: ops.actionLogs.filter((l) => l.zone === 'warehouse').slice(0, 5),
            };
        case 'ALL_OPS':
        default:
            return {
                sector: 'ALL_OPS',
                activeBerths: ops.berths.filter((b) => b.status !== 'FREE').length,
                totalBerths: ops.berths.length,
                yardTotalCapacityTeu: ops.yardTotalCapacityTeu,
                yardUsedTeu: ops.yardBlocks.reduce((a, b) => a + b.usedTeu, 0),
                activeTrucksTotal: ops.activeTrucksTotal,
                railOccupiedTracks: ops.railTracks.filter((r) => r.occupied).length,
                warehousesCount: ops.warehouses.length,
                avgTurnaroundHours: ops.avgTurnaroundHours,
                vesselEfficiencyPct: ops.vesselEfficiencyPct,
                railDispatchOnTimePct: ops.railDispatchOnTimePct,
                logs: ops.actionLogs.slice(0, 5),
            };
    }
}

export function buildSectorBriefText(
    scopedSector: SectorType,
    snapshot: Record<string, unknown>
): string {
    switch (scopedSector) {
        case 'YARD': {
            const blocks = (snapshot.yardBlocks as ScopedOpsInput['yardBlocks']) ?? [];
            const cap = Number(snapshot.yardTotalCapacityTeu ?? 24180);
            const used = blocks.reduce((a, b) => a + b.usedTeu, 0);
            const free = Math.max(0, cap - used);
            const occPct = Math.round((used / Math.max(1, cap)) * 100);
            const rtgs = (snapshot.rtgGroups as ScopedOpsInput['rtgGroups']) ?? [];
            const rtgOn = rtgs.reduce((a, g) => a + g.onlineCount, 0);
            const rtgTot = rtgs.reduce((a, g) => a + g.totalCount, 0);
            const temp = Number(snapshot.reeferTempC ?? 4.1).toFixed(1);
            const dwell = Number(snapshot.yardDwellAvgDays ?? 3.2);
            const topBlock = [...blocks].sort((a, b) => b.utilizationPct - a.utilizationPct)[0];
            return (
                `Yard brief. Open yard occupancy is ${occPct} percent with ${free.toLocaleString()} TEU free. ` +
                `${topBlock ? `${topBlock.name} leads at ${topBlock.utilizationPct} percent. ` : ''}` +
                `${rtgOn} of ${rtgTot} RTGs are online, average dwell is ${dwell} days, and reefer bays hold at ${temp} degrees Celsius.`
            );
        }
        case 'DOCKS': {
            const berths = (snapshot.berths as ScopedOpsInput['berths']) ?? [];
            const activeB = berths.filter((b) => b.status !== 'FREE').length;
            const cranes = (snapshot.quayCranes as ScopedOpsInput['quayCranes']) ?? [];
            const onCranes = cranes.filter((c) => c.status === 'Operational').length;
            const tugs = (snapshot.tugs as ScopedOpsInput['tugs']) ?? [];
            const onTugs = tugs.filter((t) => t.status === 'Active').length;
            const inbound = Number(snapshot.inboundTotalCount ?? 0);
            const wind = Number(snapshot.windGustKnots ?? 18);
            return (
                `Dock brief. ${activeB} of ${berths.length} berths are active with ${onCranes} of ${cranes.length} quay cranes operational. ` +
                `${onTugs} of ${tugs.length} tugs are active, ${inbound} vessels inbound, and wind gusts are ${wind} knots.`
            );
        }
        case 'TRANSPORT': {
            const trucks = Number(snapshot.activeTrucksTotal ?? 342);
            const gateIn = Number(snapshot.gateInPerHr ?? 48);
            const gateOut = Number(snapshot.gateOutPerHr ?? 42);
            const turn = Number(snapshot.gateTurnaroundMin ?? 22);
            const tas = Number(snapshot.tasQueueCount ?? 42);
            const rails = (snapshot.railTracks as ScopedOpsInput['railTracks']) ?? [];
            const occRails = rails.filter((r) => r.occupied).length;
            return (
                `Transport brief. ${trucks} trucks are active with ${gateIn} gate-ins and ${gateOut} gate-outs per hour. ` +
                `Gate turnaround is ${turn} minutes, ${tas} trucks are in TAS staging, and ${occRails} of ${rails.length} ICD tracks are occupied.`
            );
        }
        case 'WAREHOUSE': {
            const whs = (snapshot.warehouses as ScopedOpsInput['warehouses']) ?? [];
            const doorsUsed = whs.reduce((a, w) => a + w.baysOccupied, 0);
            const doorsTot = whs.reduce((a, w) => a + w.baysTotal, 0);
            const putAway = Number(snapshot.putAwayJobsCount ?? 42);
            const pending = Number(snapshot.pendingClearanceCount ?? 14);
            const topWh = [...whs].sort((a, b) => b.utilizationPct - a.utilizationPct)[0];
            return (
                `Warehouse brief. All ${whs.length} hubs are active with ${doorsUsed} of ${doorsTot} bay doors occupied. ` +
                `${topWh ? `${topWh.id} is at ${topWh.utilizationPct} percent utilization. ` : ''}` +
                `${putAway} put-away jobs are queued and ${pending} lots await customs clearance.`
            );
        }
        case 'ALL_OPS':
        default: {
            const activeB = Number(snapshot.activeBerths ?? 4);
            const totalB = Number(snapshot.totalBerths ?? 6);
            const trucks = Number(snapshot.activeTrucksTotal ?? 342);
            const rails = Number(snapshot.railOccupiedTracks ?? 4);
            const turn = Number(snapshot.avgTurnaroundHours ?? 5.7);
            return (
                `Port GM brief. ${activeB} of ${totalB} berths are active, ${trucks} trucks are moving, ` +
                `${rails} of 5 ICD tracks are occupied, and port turnaround averages ${turn} hours.`
            );
        }
    }
}

export async function sendSectorBrief(
    role: OfficerRole,
    scopedSector: SectorType,
    snapshot: Record<string, unknown>,
    portState: PortStatePayload
): Promise<CopilotResponse> {
    const localReply = buildSectorBriefText(scopedSector, snapshot);
    if (!hasRemoteCopilotBackend()) {
        return {
            reply: localReply,
            actions: [],
            source: 'local',
            api_version: 'frontend-v1',
        };
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 5000);
    try {
        const res = await fetch(`${API_BASE}/api/brief`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                role,
                sector: scopedSector,
                mode: 'BRIEF_ONLY',
                snapshot,
                port_state: portState,
            }),
            signal: controller.signal,
        });
        if (!res.ok) {
            return { reply: localReply, actions: [], source: 'local', api_version: 'frontend-v1' };
        }
        return (await res.json()) as CopilotResponse;
    } catch {
        return { reply: localReply, actions: [], source: 'local', api_version: 'frontend-v1' };
    } finally {
        window.clearTimeout(timeoutId);
    }
}

export function verifyRoleBriefIsolation(ops: ScopedOpsInput): boolean {
    const roles: OfficerRole[] = ['MANAGER', 'DOCK_OFFICER', 'YARD_OFFICER', 'TRANSPORT_OFFICER', 'WH_OFFICER'];
    for (const r of roles) {
        const sec = resolveEffectiveSector(r, 'ALL_OPS');
        const snap = buildScopedSnapshot(sec, ops);
        const text = buildSectorBriefText(sec, snap).toLowerCase();
        if (r === 'YARD_OFFICER') {
            if (/\b(berth|dock|ship|vessel|qc-|rail|train|gate|warehouse|wh-)\b/.test(text)) {
                return false;
            }
        }
    }
    return true;
}
