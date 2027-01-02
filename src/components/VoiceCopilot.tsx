import {
    useEffect,
    useRef,
    useState,
    type CSSProperties,
    type FormEvent,
} from 'react';
import { usePortStore, type SectorType } from '../store/usePortStore';
import { usePortOpsStore } from '../store/usePortOpsStore';
import {
    buildScopedSnapshot,
    hasRemoteCopilotBackend,
    isBrowserSpeechRecognitionSupported,
    isVoiceMuted,
    resolveEffectiveSector,
    SECTOR_BRIEF_HEADER,
    SECTOR_VOICE_CONFIG,
    sendSectorBrief,
    sendTextCommand,
    sendVoiceCommand,
    setVoiceMuted,
    speakStatus,
    startBrowserSpeechRecognition,
    stopSpeaking,
    type BrowserSpeechRecognitionHandle,
    type CopilotAction,
    type CopilotResponse,
    type PortStatePayload,
} from '../utils/voiceAgent';

interface AgentLogEntry {
    id: string;
    time: string;
    tag: 'AUTO' | 'ALERT' | 'BRIEF' | 'VOICE' | 'RAIL';
    text: string;
}

let logSeq = 0;

function nowStamp(): string {
    return new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
    });
}

function formatSpokenDuration(sec: number): string {
    const safe = Math.max(0, Math.round(sec));
    const mins = Math.floor(safe / 60);
    const rem = safe % 60;
    if (mins === 0) return `${rem} seconds`;
    if (rem === 0) return `${mins} minutes`;
    return `${mins} minutes ${rem} seconds`;
}

function readFreePct(obj: Record<string, unknown>, fallback: number): number {
    if (typeof obj.freePct === 'number' && Number.isFinite(obj.freePct)) {
        return Math.max(0, Math.min(100, Math.round(obj.freePct)));
    }
    if (typeof obj.free_pct === 'number' && Number.isFinite(obj.free_pct)) {
        return Math.max(0, Math.min(100, Math.round(obj.free_pct)));
    }
    const occ = obj.occupancyPct ?? obj.utilizationPct ?? obj.usedPct;
    if (typeof occ === 'number' && Number.isFinite(occ)) {
        return Math.max(0, Math.min(100, Math.round(100 - occ)));
    }
    const cap = Number(obj.capacityTeu ?? obj.capacity ?? 0);
    const used = Number(obj.usedTeu ?? obj.storedTeu ?? obj.used ?? 0);
    if (cap > 0 && Number.isFinite(used)) {
        return Math.max(0, Math.min(100, Math.round(((cap - used) / cap) * 100)));
    }
    return fallback;
}

function buildPortStatePayload(): PortStatePayload {
    const s = usePortStore.getState();
    const raw = s as unknown as Record<string, unknown>;

    const cranes = Array.isArray(raw.cranes)
        ? (raw.cranes as Record<string, unknown>[])
        : [];
    const totalSts = cranes.length > 0 ? cranes.length : 13;
    const activeSts =
        cranes.length > 0
            ? cranes.filter((c) => {
                const st = String(c.status ?? '').toUpperCase();
                return st !== 'MAINTENANCE' && st !== 'LOCKED' && st !== 'OFFLINE';
            }).length
            : s.whatIf.craneC04Maintenance
                ? 10
                : 11;

    const vehicles = Array.isArray(raw.vehicles)
        ? (raw.vehicles as Record<string, unknown>[])
        : Array.isArray(raw.itvs)
            ? (raw.itvs as Record<string, unknown>[])
            : [];
    const totalItvs = vehicles.length > 0 ? vehicles.length : 44;
    const activeItvs =
        vehicles.length > 0
            ? vehicles.filter((v) => String(v.status ?? '').toUpperCase() !== 'OFFLINE').length
            : 44;

    const blocks = Array.isArray(raw.blocks)
        ? (raw.blocks as Record<string, unknown>[])
        : [];
    const openYardFreePct =
        blocks.length > 0
            ? Math.round(
                blocks.reduce((acc, b) => acc + readFreePct(b, 25), 0) / blocks.length
            )
            : 25;

    const effectiveSector = resolveEffectiveSector(s.userRole, s.activeSector);
    const ops = usePortOpsStore.getState();
    const scopedSnapshot: Record<string, unknown> =
        effectiveSector === 'DOCKS'
            ? { berths: ops.berths, quayCranes: ops.quayCranes, incomingVessels: ops.incomingVessels, tugs: ops.tugs, windGustKnots: ops.windGustKnots }
            : effectiveSector === 'TRANSPORT'
                ? { activeTrucksTotal: ops.activeTrucksTotal, northGateLanes: ops.northGateLanes, tasQueueCount: ops.tasQueueCount, gateTurnaroundMin: ops.gateTurnaroundMin, railTracks: ops.railTracks }
                : effectiveSector === 'YARD'
                    ? { yardBlocks: ops.yardBlocks, rtgGroups: ops.rtgGroups, stackingHeights: ops.stackingHeights, reeferTempC: ops.reeferTempC, yardDwellAvgDays: ops.yardDwellAvgDays }
                    : effectiveSector === 'WAREHOUSE'
                        ? { warehouses: ops.warehouses, cfsUtilizationPct: ops.cfsUtilizationPct, putAwayJobsCount: ops.putAwayJobsCount, pendingClearanceCount: ops.pendingClearanceCount, putAwayQueue: ops.putAwayQueue }
                        : { avgTurnaroundHours: ops.avgTurnaroundHours, vesselEfficiencyPct: ops.vesselEfficiencyPct, yardDwellAvgDays: ops.yardDwellAvgDays, railDispatchOnTimePct: ops.railDispatchOnTimePct };

    return {
        role: s.userRole,
        activeSector: effectiveSector,
        scopedSnapshot,
        active_sector: effectiveSector,
        user_role: s.userRole,
        active_ships: s.vessels.length,
        surge_active: s.whatIf.vesselSurge,
        sts04_locked: s.whatIf.craneC04Maintenance,
        dispatch_mode: s.whatIf.railPriority ? 'rail_priority' : 'balanced',
        active_itvs: Math.max(0, activeItvs),
        total_itvs: Math.max(1, totalItvs),
        active_sts: Math.max(0, activeSts),
        total_sts: Math.max(1, totalSts),
        open_yard_free_pct: Math.max(0, Math.min(100, openYardFreePct)),
        avg_turnaround_sec: Math.max(0, Number(s.avgTurnaroundSec) || 0),
        trains: s.trains.map((t) => ({
            id: t.id,
            teu_loaded: Math.max(0, t.loadedCount),
            teu_capacity: Math.max(1, t.totalWagons || 16),
        })),
        warehouses: s.warehouses.map((w) => ({
            id: w.id,
            free_pct: readFreePct(w as unknown as Record<string, unknown>, 50),
        })),
    };
}

function tryInvokeRebalance(): boolean {
    usePortStore.getState().approveAiAllocation();
    return true;
}

function executeActions(actions: CopilotAction[]): string[] {
    const executed: string[] = [];

    for (const action of actions) {
        const store = usePortStore.getState();

        switch (action.name) {
            case 'set_sts04_lock': {
                if (store.whatIf.craneC04Maintenance !== action.args.locked) {
                    store.toggleWhatIf('craneC04Maintenance');
                }
                executed.push(action.args.locked ? 'STS-04 Locked' : 'STS-04 Unlocked');
                break;
            }

            case 'set_dispatch_mode': {
                const wantRail = action.args.mode === 'rail_priority';
                if (store.whatIf.railPriority !== wantRail) {
                    store.toggleWhatIf('railPriority');
                }
                executed.push(wantRail ? 'Rail Priority ON' : 'Balanced Mode');
                break;
            }

            case 'set_vessel_surge': {
                if (action.args.active) {
                    if (!store.whatIf.vesselSurge) {
                        store.toggleWhatIf('vesselSurge');
                        const extra = Math.max(0, (action.args.count ?? 2) - 2);
                        for (let i = 0; i < extra; i++) {
                            store.spawnArrivingShip(
                                i % 2 === 0 ? 'BIG' : 'SMALL',
                                i % 2 === 0 ? 'General Dry' : 'General Customs LCL'
                            );
                        }
                        executed.push(`Surge ON (+${Math.max(2, action.args.count ?? 2)} ships)`);
                    } else {
                        executed.push('Surge Already ON');
                    }
                } else {
                    if (store.whatIf.vesselSurge) {
                        store.toggleWhatIf('vesselSurge');
                    }
                    executed.push('Surge OFF');
                }
                break;
            }

            case 'dispatch_train': {
                store.dispatchTrain(action.args.train_id, true);
                executed.push(`Dispatched ${action.args.train_id}`);
                break;
            }

            case 'rebalance_port': {
                const ok = tryInvokeRebalance();
                executed.push(ok ? 'Port Rebalanced' : 'Rebalance');
                break;
            }

            case 'set_night_mode': {
                store.setNightMode(action.args.night);
                executed.push(action.args.night ? 'Night Mode' : 'Day Mode');
                break;
            }

            case 'set_weather_mode': {
                store.setWeatherMode(action.args.mode);
                executed.push(`Weather: ${action.args.mode.replace(/_/g, ' ')}`);
                break;
            }

            case 'set_sim_paused': {
                if (store.simPaused !== action.args.paused) {
                    store.toggleSimPause();
                }
                executed.push(action.args.paused ? 'Sim Paused' : 'Sim Resumed');
                break;
            }

            case 'set_pipe_xray': {
                store.setPipeXRayActive(action.args.active);
                executed.push(action.args.active ? 'X-Ray ON' : 'X-Ray OFF');
                break;
            }

            case 'set_camera_preset': {
                store.setCameraPreset(action.args.preset);
                executed.push(`Cam: ${action.args.preset}`);
                break;
            }
        }
    }

    return executed;
}

const WATCH_INTERVAL_MS = 3500;
const COOLDOWN_MS = {
    craneLock: 45_000,
    surge: 50_000,
    capacity: 60_000,
    dispatch: 15_000,
};

export function VoiceCopilot({ docked = false }: { docked?: boolean }) {
    const nightMode = usePortStore((s) => s.nightMode);
    const fullView = usePortStore((s) => s.fullView);
    const mobilePanel = usePortStore((s) => s.mobilePanel);
    const setMobilePanel = usePortStore((s) => s.setMobilePanel);
    const activeSector = usePortStore((s) => s.activeSector);
    const userRole = usePortStore((s) => s.userRole);
    const effectiveSector = resolveEffectiveSector(userRole, activeSector);
    const reeferTempC = usePortOpsStore((s) => s.reeferTempC);
    const actionLogs = usePortOpsStore((s) => s.actionLogs);
    const sectorVoice = SECTOR_VOICE_CONFIG[effectiveSector];
    const sectorToZoneMap: Record<SectorType, string> = {
        ALL_OPS: 'manager',
        DOCKS: 'dock_station',
        YARD: 'open_yard',
        TRANSPORT: 'transport',
        WAREHOUSE: 'warehouse',
    };
    const zoneOpsLogs = actionLogs
        .filter((l) =>
            effectiveSector === 'ALL_OPS' && userRole === 'MANAGER'
                ? true
                : l.zone === sectorToZoneMap[effectiveSector]
        )
        .slice(0, 3);
    const [textInput, setTextInput] = useState('');
    const [showTextFallback, setShowTextFallback] = useState(false);
    const [isMinimized, setIsMinimized] = useState(true);
    const [isRecording, setIsRecording] = useState(false);
    const [isBusy, setIsBusy] = useState(false);
    const [muted, setMuted] = useState(() => isVoiceMuted());
    const [autoManage, setAutoManage] = useState(false);
    const [autoAct, setAutoAct] = useState(true);
    const [isDesktopLayout, setIsDesktopLayout] = useState(() =>
        typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
    );
    const [lastTranscript, setLastTranscript] = useState('');
    const [lastReply, setLastReply] = useState(
        'Tap Auto-Manage for autonomous ops, Briefing for voice-over, or Speak for voice commands.'
    );
    const [lastBadges, setLastBadges] = useState<string[]>([]);
    const [lastSource, setLastSource] = useState('');
    const [agentLog, setAgentLog] = useState<AgentLogEntry[]>([]);
    const [errorMsg, setErrorMsg] = useState('');
    const scopeKey = `${effectiveSector}:${userRole}`;
    const [prevScopeKey, setPrevScopeKey] = useState(scopeKey);
    if (prevScopeKey !== scopeKey) {
        setPrevScopeKey(scopeKey);
        setLastTranscript('');
        setErrorMsg('');
        setLastBadges([]);
        setTextInput('');
        setAgentLog([]);
    }

    const recorderRef = useRef<MediaRecorder | null>(null);
    const speechRef = useRef<BrowserSpeechRecognitionHandle | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const chunksRef = useRef<Blob[]>([]);

    // Watchdog state refs (kept out of render cycle to avoid spam/re-triggers)
    const cooldownsRef = useRef<Record<string, number>>({});
    const lastDispatchCountRef = useRef<number>(usePortStore.getState().trainDispatchCount);
    const wasCraneLockedRef = useRef<boolean>(false);
    const wasSurgeActiveRef = useRef<boolean>(false);
    const nearFullAlertedRef = useRef<Set<string>>(new Set());
    const autoActRef = useRef<boolean>(autoAct);
    const autoManageRef = useRef<boolean>(autoManage);

    useEffect(() => {
        autoActRef.current = autoAct;
    }, [autoAct]);

    useEffect(() => {
        return () => {
            stopSpeaking();
            if (recorderRef.current && recorderRef.current.state !== 'inactive') {
                try {
                    recorderRef.current.stop();
                } catch {
                    // ignore
                }
            }
            streamRef.current?.getTracks().forEach((t) => t.stop());
        };
    }, []);

    useEffect(() => {
        autoManageRef.current = autoManage;
    }, [autoManage]);

    useEffect(() => {
        const onResize = () => setIsDesktopLayout(window.innerWidth >= 1024);
        window.addEventListener('resize', onResize);
        return () => {
            window.removeEventListener('resize', onResize);
            if (recorderRef.current && recorderRef.current.state !== 'inactive') {
                recorderRef.current.stop();
            }
            speechRef.current?.stop();
            streamRef.current?.getTracks().forEach((t) => t.stop());
            stopSpeaking();
        };
    }, []);

    const pushLog = (tag: AgentLogEntry['tag'], text: string) => {
        const entry: AgentLogEntry = {
            id: `AG-${Date.now()}-${++logSeq}`,
            time: nowStamp(),
            tag,
            text,
        };
        setAgentLog((prev) => [entry, ...prev].slice(0, 4));
    };

    const evaluatePort = (fromEnable = false): boolean => {
        const now = Date.now();
        const s = usePortStore.getState();
        const payload = buildPortStatePayload();
        const act = autoActRef.current;

        const canFire = (key: string, ms: number) =>
            fromEnable || now - (cooldownsRef.current[key] ?? 0) >= ms;

        // Reset edge flags when issues clear so future toggles alert immediately.
        if (!s.whatIf.craneC04Maintenance && wasCraneLockedRef.current) {
            cooldownsRef.current.craneLock = 0;
        }
        wasCraneLockedRef.current = s.whatIf.craneC04Maintenance;

        if (!s.whatIf.vesselSurge && wasSurgeActiveRef.current) {
            cooldownsRef.current.surge = 0;
        }
        wasSurgeActiveRef.current = s.whatIf.vesselSurge;

        // 1. STS-04 maintenance lock detected
        if (s.whatIf.craneC04Maintenance && canFire('craneLock', COOLDOWN_MS.craneLock)) {
            cooldownsRef.current.craneLock = now;
            const badges: string[] = [];
            let message: string;

            if (act && !s.whatIf.railPriority) {
                s.toggleWhatIf('railPriority');
                badges.push('Auto: Rail Priority ON');
                if (tryInvokeRebalance()) badges.push('Auto: Rebalanced');
                message =
                    'Alert. STS-04 went offline. Automatically switched dispatch to rail priority to absorb the crane outage.';
                pushLog('AUTO', 'STS-04 locked -> Enabled Rail Priority');
            } else if (act && tryInvokeRebalance()) {
                badges.push('Auto: Rebalanced');
                message =
                    'Alert. STS-04 is offline for maintenance. Rebalancing crane and truck assignments now.';
                pushLog('AUTO', 'STS-04 locked -> Rebalanced fleet');
            } else {
                message = s.whatIf.railPriority
                    ? 'Alert. STS-04 is locked offline. Rail priority is already active to compensate.'
                    : 'Alert. STS-04 is locked offline. Recommend enabling rail priority.';
                pushLog('ALERT', 'STS-04 outage detected');
            }

            setLastReply(message);
            setLastBadges(badges);
            setLastSource('AGENT');
            speakStatus(message);
            return true;
        }

        // 2. Vessel surge or turnaround spike
        const highTurnaround = payload.avg_turnaround_sec >= 380;
        if ((s.whatIf.vesselSurge || highTurnaround) && canFire('surge', COOLDOWN_MS.surge)) {
            cooldownsRef.current.surge = now;
            const badges: string[] = [];
            const dur = formatSpokenDuration(payload.avg_turnaround_sec);
            let message: string;

            if (act && !s.whatIf.railPriority) {
                s.toggleWhatIf('railPriority');
                badges.push('Auto: Rail Priority ON');
                if (tryInvokeRebalance()) badges.push('Auto: Rebalanced');
                message = `Traffic spike detected with ${payload.active_ships} ships and ${dur} turnaround. Activating rail priority automatically.`;
                pushLog('AUTO', `Congestion (${dur}) -> Enabled Rail Priority`);
            } else {
                message = s.whatIf.railPriority
                    ? `Monitoring ${payload.active_ships} ships during traffic spike. Turnaround is ${dur} on rail priority.`
                    : `Traffic spike detected. Turnaround reached ${dur}. Recommend switching to rail priority.`;
                pushLog('ALERT', `Turnaround spike: ${dur}`);
            }

            setLastReply(message);
            setLastBadges(badges);
            setLastSource('AGENT');
            speakStatus(message);
            return true;
        }

        // 3. New train auto-departure completed
        if (s.trainDispatchCount > lastDispatchCountRef.current) {
            const delta = s.trainDispatchCount - lastDispatchCountRef.current;
            lastDispatchCountRef.current = s.trainDispatchCount;
            if (canFire('dispatch', COOLDOWN_MS.dispatch)) {
                cooldownsRef.current.dispatch = now;
                const message =
                    delta === 1
                        ? `Rail rake departed to the DFC mainline. Total departures: ${s.trainDispatchCount}.`
                        : `${delta} rail rakes departed to the DFC mainline. Total departures: ${s.trainDispatchCount}.`;
                setLastReply(message);
                setLastBadges([`DFC Dispatch #${s.trainDispatchCount}`]);
                setLastSource('AGENT');
                pushLog('RAIL', message);
                speakStatus(message);
                return true;
            }
        }

        // 4. Train approaching full capacity
        for (const tr of s.trains) {
            const cap = tr.totalWagons || 16;
            const status = String(tr.status ?? '').toUpperCase();
            if (tr.loadedCount < cap - 2) {
                nearFullAlertedRef.current.delete(tr.id);
                continue;
            }
            if (
                tr.loadedCount >= cap - 2 &&
                tr.loadedCount < cap &&
                status !== 'DEPARTING' &&
                !nearFullAlertedRef.current.has(tr.id)
            ) {
                nearFullAlertedRef.current.add(tr.id);
                const message = `${tr.id} is nearly full at ${tr.loadedCount} of ${cap} TEU. Standing by for automatic dispatch.`;
                setLastReply(message);
                setLastBadges([`${tr.id} Near Full`]);
                setLastSource('AGENT');
                pushLog('RAIL', `${tr.id} at ${tr.loadedCount}/${cap} TEU`);
                speakStatus(message);
                return true;
            }
        }

        // 5. Yard / warehouse storage pressure
        const tightWh = [...payload.warehouses].sort((a, b) => a.free_pct - b.free_pct)[0];
        const yardLow = payload.open_yard_free_pct <= 18;
        const whLow = Boolean(tightWh && tightWh.free_pct <= 15);
        if ((yardLow || whLow) && canFire('capacity', COOLDOWN_MS.capacity)) {
            cooldownsRef.current.capacity = now;
            const bottleneck = whLow && tightWh
                ? `${tightWh.id} at ${tightWh.free_pct} percent free`
                : `open yard at ${payload.open_yard_free_pct} percent free`;
            const badges: string[] = [];
            let message: string;

            if (act && !s.whatIf.railPriority) {
                s.toggleWhatIf('railPriority');
                badges.push('Auto: Rail Priority ON');
                message = `Capacity warning. ${bottleneck}. Shifting outbound load to rail priority automatically.`;
                pushLog('AUTO', `Low space (${bottleneck}) -> Rail Priority ON`);
            } else {
                message = `Capacity warning. ${bottleneck}. Recommend accelerating rail dispatch.`;
                pushLog('ALERT', `Low space: ${bottleneck}`);
            }

            setLastReply(message);
            setLastBadges(badges);
            setLastSource('AGENT');
            speakStatus(message);
            return true;
        }

        return false;
    };

    useEffect(() => {
        if (!autoManage) return;
        const id = window.setInterval(() => {
            if (autoManageRef.current) {
                evaluatePort(false);
            }
        }, WATCH_INTERVAL_MS);
        return () => window.clearInterval(id);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [autoManage]);

    const toggleAutoManage = () => {
        const next = !autoManage;
        setAutoManage(next);
        autoManageRef.current = next;

        if (next) {
            lastDispatchCountRef.current = usePortStore.getState().trainDispatchCount;
            const fired = evaluatePort(true);
            if (!fired) {
                const msg = autoActRef.current
                    ? 'Auto-manage enabled in Auto-Act mode. Monitoring cranes, surges, yard space, and rail dispatches.'
                    : 'Auto-manage enabled in Advise mode. I will speak alerts without changing switches.';
                setLastReply(msg);
                setLastBadges([autoActRef.current ? 'Watching (Auto-Act)' : 'Watching (Advise)']);
                setLastSource('AGENT');
                pushLog('AUTO', autoActRef.current ? 'Watchdog ON (Auto-Act)' : 'Watchdog ON (Advise)');
                speakStatus(msg);
            }
        } else {
            stopSpeaking();
            setLastReply('Auto-manage paused. Voice commands and Briefing remain ready.');
            setLastBadges(['Watchdog Paused']);
            pushLog('AUTO', 'Watchdog paused');
        }
    };

    const handleBriefing = async () => {
        const briefTitle = SECTOR_BRIEF_HEADER[effectiveSector];
        const snapshot = buildScopedSnapshot(effectiveSector, usePortOpsStore.getState());
        setIsBusy(true);
        setLastTranscript('');
        setErrorMsg('');
        try {
            const res = await sendSectorBrief(
                userRole,
                effectiveSector,
                snapshot,
                buildPortStatePayload()
            );
            setLastReply(res.reply);
            setLastBadges([briefTitle]);
            setLastSource(res.source.toUpperCase());
            pushLog('BRIEF', `${briefTitle}: ${res.reply.slice(0, 48)}`);
            speakStatus(res.reply);
        } finally {
            setIsBusy(false);
        }
    };

    const handleResponse = (res: CopilotResponse, fallbackPrompt?: string) => {
        const badges = executeActions(res.actions ?? []);
        setLastTranscript(res.transcript ?? fallbackPrompt ?? '');
        setLastReply(res.reply);
        setLastBadges(badges);
        setLastSource(res.source.toUpperCase());
        setErrorMsg('');
        pushLog('VOICE', badges.length ? badges.join(', ') : res.reply.slice(0, 56));
        speakStatus(res.reply);
    };

    const handleTextSubmit = async (e: FormEvent) => {
        e.preventDefault();
        const prompt = textInput.trim();
        if (!prompt || isBusy) return;

        setIsBusy(true);
        setErrorMsg('');
        setTextInput('');

        try {
            const res = await sendTextCommand(prompt, buildPortStatePayload());
            handleResponse(res, prompt);
        } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : 'Request failed');
        } finally {
            setIsBusy(false);
        }
    };

    const stopRecording = () => {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
            recorderRef.current.stop();
        }
        if (speechRef.current) {
            speechRef.current.stop();
            speechRef.current = null;
        }
        setIsRecording(false);
    };

    const startRecording = async () => {
        if (isBusy) return;

        // Pure-frontend path: use Web Speech API directly when no Whisper backend is configured
        if (!hasRemoteCopilotBackend()) {
            if (!isBrowserSpeechRecognitionSupported()) {
                setShowTextFallback(true);
                setErrorMsg('Browser speech recognition unavailable here — use Type below.');
                return;
            }
            setErrorMsg('');
            stopSpeaking();
            setIsRecording(true);
            speechRef.current = startBrowserSpeechRecognition({
                onTranscript: async (transcript) => {
                    speechRef.current = null;
                    setIsRecording(false);
                    setIsBusy(true);
                    try {
                        const res = await sendTextCommand(transcript, buildPortStatePayload());
                        handleResponse(res, transcript);
                    } finally {
                        setIsBusy(false);
                    }
                },
                onError: (msg) => {
                    speechRef.current = null;
                    setIsRecording(false);
                    setErrorMsg(msg);
                },
                onEnd: () => {
                    speechRef.current = null;
                    setIsRecording(false);
                },
            });
            return;
        }

        if (
            typeof MediaRecorder === 'undefined' ||
            !navigator.mediaDevices?.getUserMedia
        ) {
            setShowTextFallback(true);
            setErrorMsg('Microphone recording is not supported in this browser — use Type below.');
            return;
        }

        try {
            setErrorMsg('');
            stopSpeaking();
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            streamRef.current = stream;

            const mimeType = [
                'audio/webm;codecs=opus',
                'audio/webm',
                'audio/ogg;codecs=opus',
                'audio/mp4',
            ].find((t) => MediaRecorder.isTypeSupported(t));

            const recorder = mimeType
                ? new MediaRecorder(stream, { mimeType })
                : new MediaRecorder(stream);

            chunksRef.current = [];
            recorder.ondataavailable = (ev) => {
                if (ev.data.size > 0) chunksRef.current.push(ev.data);
            };

            recorder.onstop = async () => {
                stream.getTracks().forEach((t) => t.stop());
                streamRef.current = null;

                const blobType = recorder.mimeType || mimeType || 'audio/webm';
                const audioBlob = new Blob(chunksRef.current, { type: blobType });
                chunksRef.current = [];

                if (audioBlob.size < 400) {
                    setErrorMsg('Recording was too short. Try again.');
                    return;
                }

                setIsBusy(true);
                try {
                    const res = await sendVoiceCommand(audioBlob, buildPortStatePayload());
                    handleResponse(res);
                } catch (err) {
                    setShowTextFallback(true);
                    setErrorMsg(
                        err instanceof Error
                            ? `${err.message} — Type commands work offline.`
                            : 'Voice backend unreachable — Type commands work offline.'
                    );
                } finally {
                    setIsBusy(false);
                }
            };

            recorderRef.current = recorder;
            recorder.start();
            setIsRecording(true);
        } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : 'Microphone permission denied');
            setIsRecording(false);
        }
    };

    const toggleMic = () => {
        if (isRecording) stopRecording();
        else void startRecording();
    };

    const toggleMute = () => {
        const next = !muted;
        setMuted(next);
        setVoiceMuted(next);
    };

    const glassFill = nightMode ? 'rgba(5, 12, 22, 0.48)' : 'rgba(6, 15, 26, 0.36)';
    const pillGlassFill = nightMode ? 'rgba(5, 12, 22, 0.50)' : 'rgba(6, 15, 26, 0.38)';

    if (!isDesktopLayout) {
        if (fullView || mobilePanel !== 'voice') {
            return null;
        }
    } else if (isMinimized) {
        return (
            <button
                type="button"
                onClick={() => setIsMinimized(false)}
                style={{
                    ...styles.pill,
                    ...(docked
                        ? { position: 'relative', right: 'auto', bottom: 'auto', width: '100%', justifyContent: 'center' }
                        : {}),
                    backgroundColor: pillGlassFill,
                }}
                title="Expand Pratyaksh Voice Agent"
            >
                <span
                    style={{
                        ...styles.dot,
                        backgroundColor: isRecording ? '#f43f5e' : autoManage ? '#34d399' : '#38bdf8',
                    }}
                />
                <span>VOICE AGENT · {effectiveSector}</span>
                {effectiveSector === 'YARD' && (
                    <span style={styles.pillBadge}>{reeferTempC.toFixed(1)}°C</span>
                )}
                {autoManage && <span style={styles.pillBadge}>AUTO</span>}
            </button>
        );
    }

    const expandedPositionStyle: CSSProperties =
        isDesktopLayout
            ? fullView
                ? { right: 12, bottom: 12 }
                : { right: 296, bottom: 102 }
            : {
                left: 8,
                right: 8,
                bottom: 62,
                width: 'auto',
                maxWidth: 420,
                marginLeft: 'auto',
                maxHeight: 'calc(100dvh - 180px)',
                overflowY: 'auto',
            };

    return (
        <div
            style={{
                ...styles.container,
                ...(docked
                    ? { position: 'relative', right: 'auto', bottom: 'auto', width: '100%', maxWidth: '100%', padding: 10 }
                    : expandedPositionStyle),
                backgroundColor: glassFill,
            }}
        >
            <div style={styles.header}>
                <div style={styles.titleRow}>
                    <span
                        style={{
                            ...styles.dot,
                            backgroundColor: isRecording
                                ? '#f43f5e'
                                : isBusy
                                    ? '#f59e0b'
                                    : autoManage
                                        ? '#34d399'
                                        : '#38bdf8',
                        }}
                    />
                    <span style={styles.title}>{sectorVoice.title}</span>
                    {effectiveSector === 'YARD' && (
                        <span style={styles.sourceTag}>{reeferTempC.toFixed(1)}°C</span>
                    )}
                    {lastSource && <span style={styles.sourceTag}>{lastSource}</span>}
                </div>
                <div style={styles.headerActions}>
                    <button
                        type="button"
                        onClick={toggleMute}
                        style={{
                            ...styles.miniBtn,
                            borderColor: muted ? '#64748b' : '#0ea5e9',
                            color: muted ? '#94a3b8' : '#e0f2fe',
                        }}
                        title={muted ? 'Unmute voice-over' : 'Mute voice-over'}
                    >
                        {muted ? 'Muted' : 'Audio'}
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            if (isDesktopLayout) setIsMinimized(true);
                            else setMobilePanel('none');
                        }}
                        style={styles.miniBtn}
                        title="Minimize (watchdog keeps running)"
                    >
                        _
                    </button>
                </div>
            </div>

            {/* Autonomous mode row */}
            <div style={styles.modeRow}>
                <button
                    type="button"
                    onClick={toggleAutoManage}
                    style={{
                        ...styles.autoBtn,
                        backgroundColor: autoManage
                            ? 'rgba(16, 185, 129, 0.26)'
                            : 'rgba(8, 20, 34, 0.28)',
                        borderColor: autoManage ? '#34d399' : 'rgba(186, 222, 250, 0.16)',
                        color: autoManage ? '#6ee7b7' : '#e2e8f0',
                    }}
                >
                    {autoManage ? 'Auto-Manage: ON' : 'Auto-Manage: OFF'}
                </button>
                <button
                    type="button"
                    onClick={() => setAutoAct((prev) => !prev)}
                    style={{
                        ...styles.subModeBtn,
                        borderColor: autoAct ? 'rgba(56, 189, 248, 0.5)' : 'rgba(245, 158, 11, 0.5)',
                        color: autoAct ? '#bae6fd' : '#fde68a',
                    }}
                    title="Auto-Act flips controls automatically; Advise only speaks warnings"
                >
                    {autoAct ? 'Auto-Act' : 'Advise Only'}
                </button>
            </div>

            {/* Voice caption & feedback */}
            <div style={styles.captionBox}>
                {lastTranscript && (
                    <div style={styles.transcript}>
                        <span style={styles.label}>CMD:</span> {lastTranscript}
                    </div>
                )}
                <div style={styles.reply}>
                    {isRecording
                        ? `Listening... "${sectorVoice.placeholder}"`
                        : isBusy
                            ? 'Processing command...'
                            : `${lastReply} · Try: "${sectorVoice.placeholder}"`}
                </div>
                {lastBadges.length > 0 && (
                    <div style={styles.badgeRow}>
                        {lastBadges.map((b, i) => (
                            <span key={`${b}-${i}`} style={styles.badge}>
                                {b}
                            </span>
                        ))}
                    </div>
                )}
                {errorMsg && <div style={styles.error}>{errorMsg}</div>}
            </div>

            {/* Compact autonomous & zone decision feed */}
            {(agentLog.length > 0 || zoneOpsLogs.length > 0) && (
                <div style={styles.logBox}>
                    {zoneOpsLogs.map((item) => (
                        <div key={item.id} style={styles.logLine}>
                            <span style={styles.logTime}>{item.time}</span>
                            <span
                                style={{
                                    ...styles.logTag,
                                    color:
                                        item.severity === 'warning'
                                            ? '#fcd34d'
                                            : item.severity === 'success'
                                                ? '#6ee7b7'
                                                : '#38bdf8',
                                }}
                            >
                                [{item.zoneLabel.toUpperCase()}]
                            </span>
                            <span style={styles.logText}>{item.message}</span>
                        </div>
                    ))}
                    {agentLog.map((item) => (
                        <div key={item.id} style={styles.logLine}>
                            <span style={styles.logTime}>{item.time}</span>
                            <span
                                style={{
                                    ...styles.logTag,
                                    color:
                                        item.tag === 'AUTO'
                                            ? '#6ee7b7'
                                            : item.tag === 'ALERT'
                                                ? '#fda4af'
                                                : item.tag === 'RAIL'
                                                    ? '#fcd34d'
                                                    : '#7dd3fc',
                                }}
                            >
                                {item.tag}
                            </span>
                            <span style={styles.logText}>{item.text}</span>
                        </div>
                    ))}
                </div>
            )}

            {/* Primary voice-first controls */}
            <div style={styles.controls}>
                <button
                    type="button"
                    onClick={toggleMic}
                    disabled={isBusy}
                    style={{
                        ...styles.micBtn,
                        backgroundColor: isRecording ? 'rgba(225, 29, 72, 0.90)' : 'rgba(2, 132, 199, 0.88)',
                        opacity: isBusy ? 0.6 : 1,
                    }}
                >
                    {isRecording ? 'Stop Mic' : 'Speak'}
                </button>
                <button
                    type="button"
                    onClick={() => void handleBriefing()}
                    disabled={isBusy || isRecording}
                    style={styles.briefBtn}
                    title={`Speak ${SECTOR_BRIEF_HEADER[effectiveSector]}`}
                >
                    Briefing
                </button>
                <button
                    type="button"
                    onClick={() => setShowTextFallback((v) => !v)}
                    style={{
                        ...styles.typeToggleBtn,
                        borderColor: showTextFallback
                            ? 'rgba(56, 189, 248, 0.7)'
                            : 'rgba(148, 197, 235, 0.24)',
                        color: showTextFallback ? '#e0f2fe' : '#cbd5e1',
                    }}
                    title="Show/hide text command fallback"
                >
                    Type
                </button>
            </div>

            {/* Collapsed text fallback for noisy demo halls */}
            {showTextFallback && (
                <form onSubmit={handleTextSubmit} style={styles.fallbackForm}>
                    <input
                        id="voice-agent-command"
                        name="voice-agent-command"
                        type="text"
                        value={textInput}
                        onChange={(e) => setTextInput(e.target.value)}
                        placeholder={sectorVoice.placeholder}
                        disabled={isBusy || isRecording}
                        style={styles.input}
                    />
                    <button
                        type="submit"
                        disabled={isBusy || isRecording || !textInput.trim()}
                        style={{
                            ...styles.sendBtn,
                            opacity: isBusy || isRecording || !textInput.trim() ? 0.5 : 1,
                        }}
                    >
                        Go
                    </button>
                </form>
            )}
        </div>
    );
}

const styles: Record<string, CSSProperties> = {
    pill: {
        position: 'fixed',
        right: 12,
        bottom: 8,
        zIndex: 60,
        display: 'flex',
        alignItems: 'center',
        gap: 7,
        padding: '7px 12px',
        borderRadius: 999,
        border: '1px solid rgba(186, 222, 250, 0.20)',
        backgroundColor: 'rgba(6, 15, 26, 0.38)',
        backdropFilter: 'blur(6px)',
        color: '#e0f2fe',
        fontSize: 11,
        fontWeight: 700,
        letterSpacing: '0.05em',
        cursor: 'pointer',
        boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 8px 24px rgba(2, 6, 23, 0.32)',
        textShadow: '0 1px 3px rgba(0, 0, 0, 0.85)',
    },
    pillBadge: {
        fontSize: 9,
        padding: '1px 5px',
        borderRadius: 4,
        backgroundColor: 'rgba(16, 185, 129, 0.28)',
        color: '#6ee7b7',
        border: '1px solid rgba(16, 185, 129, 0.45)',
    },
    container: {
        position: 'fixed',
        right: 16,
        bottom: 16,
        width: 344,
        maxWidth: 'calc(100vw - 32px)',
        zIndex: 60,
        backgroundColor: 'rgba(6, 15, 26, 0.36)',
        backdropFilter: 'blur(6px)',
        border: '1px solid rgba(186, 222, 250, 0.16)',
        borderRadius: 12,
        padding: 12,
        color: '#f1f5f9',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 10px 28px rgba(2, 6, 23, 0.34)',
        textShadow: '0 1px 3px rgba(0, 0, 0, 0.85)',
    },
    header: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 8,
    },
    headerActions: {
        display: 'flex',
        gap: 5,
        alignItems: 'center',
    },
    titleRow: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
    },
    dot: {
        width: 8,
        height: 8,
        borderRadius: '50%',
    },
    title: {
        fontSize: 11,
        fontWeight: 700,
        letterSpacing: '0.06em',
        color: '#7dd3fc',
    },
    sourceTag: {
        fontSize: 9,
        fontWeight: 700,
        padding: '1px 5px',
        borderRadius: 4,
        backgroundColor: 'rgba(16, 185, 129, 0.22)',
        color: '#6ee7b7',
        border: '1px solid rgba(16, 185, 129, 0.45)',
    },
    miniBtn: {
        fontSize: 10,
        fontWeight: 600,
        padding: '2px 7px',
        borderRadius: 6,
        border: '1px solid rgba(148, 197, 235, 0.24)',
        backgroundColor: 'rgba(10, 22, 38, 0.38)',
        color: '#e2e8f0',
        cursor: 'pointer',
    },
    modeRow: {
        display: 'flex',
        gap: 6,
        marginBottom: 8,
    },
    autoBtn: {
        flex: 1,
        fontSize: 11,
        fontWeight: 700,
        padding: '6px 10px',
        borderRadius: 8,
        border: '1px solid',
        cursor: 'pointer',
    },
    subModeBtn: {
        fontSize: 10,
        fontWeight: 700,
        padding: '6px 9px',
        borderRadius: 8,
        border: '1px solid',
        backgroundColor: 'rgba(10, 22, 38, 0.36)',
        cursor: 'pointer',
    },
    captionBox: {
        backgroundColor: 'rgba(8, 20, 34, 0.26)',
        border: '1px solid rgba(186, 222, 250, 0.14)',
        boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.06)',
        borderRadius: 8,
        padding: '8px 10px',
        marginBottom: 8,
        fontSize: 12,
        lineHeight: 1.4,
    },
    transcript: {
        color: '#cbd5e1',
        fontSize: 11,
        marginBottom: 4,
    },
    label: {
        color: '#38bdf8',
        fontWeight: 700,
    },
    reply: {
        color: '#f8fafc',
    },
    badgeRow: {
        display: 'flex',
        flexWrap: 'wrap',
        gap: 4,
        marginTop: 6,
    },
    badge: {
        fontSize: 10,
        fontWeight: 600,
        padding: '2px 6px',
        borderRadius: 4,
        backgroundColor: 'rgba(14, 165, 233, 0.22)',
        color: '#e0f2fe',
        border: '1px solid rgba(56, 189, 248, 0.4)',
    },
    error: {
        marginTop: 6,
        fontSize: 11,
        color: '#fda4af',
    },
    logBox: {
        backgroundColor: 'rgba(8, 20, 34, 0.24)',
        border: '1px solid rgba(186, 222, 250, 0.14)',
        borderRadius: 8,
        padding: '6px 8px',
        marginBottom: 8,
        display: 'flex',
        flexDirection: 'column',
        gap: 3,
    },
    logLine: {
        display: 'flex',
        alignItems: 'center',
        gap: 5,
        fontSize: 10,
        lineHeight: 1.3,
        overflow: 'hidden',
    },
    logTime: {
        color: '#cbd5e1',
        fontVariantNumeric: 'tabular-nums',
        flexShrink: 0,
    },
    logTag: {
        fontWeight: 700,
        flexShrink: 0,
        width: 36,
    },
    logText: {
        color: '#e2e8f0',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    controls: {
        display: 'flex',
        gap: 6,
        alignItems: 'center',
    },
    micBtn: {
        flex: 1,
        padding: '8px 12px',
        borderRadius: 8,
        border: '1px solid rgba(125, 211, 252, 0.45)',
        color: '#ffffff',
        fontWeight: 700,
        fontSize: 12,
        cursor: 'pointer',
    },
    briefBtn: {
        flex: 1,
        padding: '8px 10px',
        borderRadius: 8,
        border: '1px solid rgba(56, 189, 248, 0.55)',
        backgroundColor: 'rgba(2, 132, 199, 0.42)',
        color: '#f0f9ff',
        fontWeight: 700,
        fontSize: 12,
        cursor: 'pointer',
    },
    typeToggleBtn: {
        padding: '8px 9px',
        borderRadius: 8,
        border: '1px solid',
        backgroundColor: 'rgba(10, 22, 38, 0.42)',
        fontWeight: 600,
        fontSize: 11,
        cursor: 'pointer',
    },
    fallbackForm: {
        display: 'flex',
        gap: 6,
        marginTop: 7,
    },
    input: {
        flex: 1,
        minWidth: 0,
        padding: '7px 9px',
        borderRadius: 8,
        border: '1px solid rgba(148, 197, 235, 0.24)',
        backgroundColor: 'rgba(10, 22, 38, 0.44)',
        color: '#f8fafc',
        fontSize: 12,
        outline: 'none',
    },
    sendBtn: {
        padding: '7px 10px',
        borderRadius: 8,
        border: '1px solid rgba(56, 189, 248, 0.55)',
        backgroundColor: 'rgba(2, 132, 199, 0.78)',
        color: '#ffffff',
        fontWeight: 600,
        fontSize: 12,
        cursor: 'pointer',
    },
};