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
    dispatch_mode: "balanced" | "rail_priority";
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
    | { name: "set_sts04_lock"; args: { locked: boolean } }
    | { name: "set_dispatch_mode"; args: { mode: "balanced" | "rail_priority" } }
    | { name: "set_vessel_surge"; args: { active: boolean; count: number } }
    | {
        name: "dispatch_train";
        args: {
            train_id: "TRAIN-01" | "TRAIN-02" | "TRAIN-03" | "TRAIN-04" | "TRAIN-05";
        };
    }
    | { name: "rebalance_port"; args: { reason: string } };

export interface CopilotResponse {
    reply: string;
    actions: CopilotAction[];
    source: "groq" | "fallback" | "whisper";
    api_version?: string;
    transcript?: string;
}

const API_BASE = (
    import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000"
).replace(/\/$/, "");

let voiceMuted = false;

if (typeof window !== "undefined" && "speechSynthesis" in window) {
    // Pre-warm Chrome's voice list so en-IN is available on first utterance.
    window.speechSynthesis.getVoices();
}

export function isVoiceMuted(): boolean {
    return voiceMuted;
}

export function setVoiceMuted(muted: boolean): void {
    voiceMuted = muted;
    if (muted && typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
    }
}

export function stopSpeaking(): void {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
    }
}

export function speakStatus(text: string): void {
    if (
        voiceMuted ||
        typeof window === "undefined" ||
        !("speechSynthesis" in window)
    ) {
        return;
    }
    const cleaned = text.trim();
    if (!cleaned) return;

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(cleaned);
    const voices = window.speechSynthesis.getVoices();
    const preferred =
        voices.find((v) => v.lang === "en-IN") ??
        voices.find((v) => v.lang.startsWith("en-IN")) ??
        voices.find((v) => v.lang.startsWith("en"));

    if (preferred) {
        utterance.voice = preferred;
        utterance.lang = preferred.lang;
    } else {
        utterance.lang = "en-IN";
    }
    utterance.rate = 1.05;
    window.speechSynthesis.speak(utterance);
}

export async function sendTextCommand(
    prompt: string,
    portState: PortStatePayload
): Promise<CopilotResponse> {
    const res = await fetch(`${API_BASE}/api/copilot`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, port_state: portState }),
    });

    if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(`Copilot API error (${res.status}): ${errText}`);
    }
    return (await res.json()) as CopilotResponse;
}

export async function sendVoiceCommand(
    audioBlob: Blob,
    portState: PortStatePayload
): Promise<CopilotResponse> {
    const formData = new FormData();
    const ext = audioBlob.type.includes("mp4")
        ? "mp4"
        : audioBlob.type.includes("ogg")
            ? "ogg"
            : "webm";
    formData.append("audio", audioBlob, `command.${ext}`);
    formData.append("port_state", JSON.stringify(portState));

    const res = await fetch(`${API_BASE}/api/voice-command`, {
        method: "POST",
        body: formData,
    });

    if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(`Voice API error (${res.status}): ${errText}`);
    }
    return (await res.json()) as CopilotResponse;
}