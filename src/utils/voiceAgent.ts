import type { WeatherMode } from '../simulation/weatherConfig';
import type { CameraPresetId } from '../store/usePortStore';

export interface TrainStatePayload {
    id: string;
    teu_loaded: number;
    teu_capacity: number;
}

export interface WarehouseStatePayload {
    id: string;
    free_pct: number;
}

export interface PortStatePayload {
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
