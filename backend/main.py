import json
import os
import re
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from groq import Groq

from pydantic import BaseModel, Field

from schemas import BriefRequest, CopilotRequest, PortState
from shipfinder_service import (
    ensure_data_files,
    get_shipfinder_status,
    search_vessels_live,
    sync_port_info,
    sync_vessels_multi,
    sync_vessels_nearby,
    test_vessel_position,
)

load_dotenv()

API_VERSION = "batch-v2"
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "").strip()
GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b").strip()
SHIPFINDER_API_KEY = os.getenv("SHIPFINDER_API_KEY", "").strip()
ensure_data_files()
FRONTEND_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "FRONTEND_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173",
    ).split(",")
    if origin.strip()
]
FRONTEND_ORIGIN_REGEX = os.getenv("FRONTEND_ORIGIN_REGEX", r"https://.*\.(pages|workers)\.dev").strip() or None

groq_client = Groq(api_key=GROQ_API_KEY) if GROQ_API_KEY else None

# Kept static and first in every call so Groq prompt caching kicks in.
SYSTEM_PROMPT = (
    "You are Pratyaksh, an autonomous AI Port Operations voice agent managing "
    "the JNPA 3D digital twin. Strictly scope every answer and action to the "
    "operator's authorized activeSector and scopedSnapshot telemetry. "
    "If activeSector is NOT 'ALL_OPS' and the operator asks about another "
    "sector (for example, a Warehouse officer asking about Dock berths or Rail "
    "rakes), refuse politely, make zero tool calls, and state their authorized "
    "sector scope. For ANY in-scope command that changes port controls, call "
    "apply_port_commands ONCE and include EVERY requested action inside the "
    "actions array. For status-only questions, reply briefly with no tool "
    "call or an empty actions array. Reply in 1 to 2 short, plain spoken "
    "sentences with no markdown, bullets, or emojis."
)

WHISPER_PROMPT = (
    "Pratyaksh JNPA port command: STS-04, STS-03, DOCK-01, DOCK-02, "
    "TRAIN-01, TRAIN-02, TRAIN-03, TRAIN-04, TRAIN-05, WH-01, TEU, ITV, "
    "rail priority, balanced mode, vessel surge, maintenance lock, rebalance."
)

TOOLS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "apply_port_commands",
            "description": (
                "Execute one or more port simulation actions in a single batch. "
                "Include EVERY action requested by the operator inside actions."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "actions": {
                        "type": "array",
                        "description": "Ordered list of ALL simulation actions to execute.",
                        "items": {
                            "type": "object",
                            "properties": {
                                "name": {
                                    "type": "string",
                                    "enum": [
                                        "set_sts04_lock",
                                        "set_dispatch_mode",
                                        "set_vessel_surge",
                                        "dispatch_train",
                                        "rebalance_port",
                                    ],
                                },
                                "locked": {
                                    "type": "boolean",
                                    "description": "For set_sts04_lock: true to lock offline, false to unlock.",
                                },
                                "mode": {
                                    "type": "string",
                                    "enum": ["balanced", "rail_priority"],
                                    "description": "For set_dispatch_mode.",
                                },
                                "active": {
                                    "type": "boolean",
                                    "description": "For set_vessel_surge: true to start surge, false to clear.",
                                },
                                "count": {
                                    "type": "integer",
                                    "minimum": 1,
                                    "maximum": 4,
                                    "description": "For set_vessel_surge: extra ships (default 2).",
                                },
                                "train_id": {
                                    "type": "string",
                                    "enum": [
                                        "TRAIN-01",
                                        "TRAIN-02",
                                        "TRAIN-03",
                                        "TRAIN-04",
                                        "TRAIN-05",
                                    ],
                                    "description": "For dispatch_train.",
                                },
                                "reason": {
                                    "type": "string",
                                    "description": "For rebalance_port: short reason for rebalancing.",
                                },
                            },
                            "required": ["name"],
                        },
                    },
                    "reply": {
                        "type": "string",
                        "description": "1 to 2 short plain spoken sentences confirming all actions taken.",
                    },
                },
                "required": ["actions", "reply"],
            },
        },
    }
]

VALID_TRAINS = {"TRAIN-01", "TRAIN-02", "TRAIN-03", "TRAIN-04", "TRAIN-05"}

app = FastAPI(title="Pratyaksh AI Port Copilot API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=FRONTEND_ORIGINS,
    allow_origin_regex=FRONTEND_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _sanitize_action(name: str, raw_args: dict[str, Any]) -> dict[str, Any] | None:
    if name == "set_sts04_lock":
        return {"name": name, "args": {"locked": bool(raw_args.get("locked", True))}}

    if name == "set_dispatch_mode":
        mode = str(raw_args.get("mode", "")).strip()
        if mode in {"balanced", "rail_priority"}:
            return {"name": name, "args": {"mode": mode}}
        return None

    if name == "set_vessel_surge":
        active = bool(raw_args.get("active", True))
        try:
            count = int(raw_args.get("count", 2))
        except (TypeError, ValueError):
            count = 2
        count = max(1, min(4, count))
        return {"name": name, "args": {"active": active, "count": count}}

    if name == "dispatch_train":
        train_id = str(raw_args.get("train_id", "")).upper().strip()
        if train_id in VALID_TRAINS:
            return {"name": name, "args": {"train_id": train_id}}
        return None

    if name == "rebalance_port":
        reason = str(raw_args.get("reason", "Operator request")).strip()[:120]
        return {"name": name, "args": {"reason": reason}}

    return None


def _summarize_actions(actions: list[dict[str, Any]]) -> str:
    phrases: list[str] = []
    for action in actions:
        name = action["name"]
        args = action["args"]
        if name == "set_sts04_lock":
            phrases.append(
                "locked STS-04 for maintenance"
                if args["locked"]
                else "unlocked STS-04 back into service"
            )
        elif name == "set_dispatch_mode":
            phrases.append(
                "switched dispatch to rail priority"
                if args["mode"] == "rail_priority"
                else "restored balanced dispatch mode"
            )
        elif name == "set_vessel_surge":
            phrases.append(
                f"activated vessel surge with {args['count']} incoming ships"
                if args["active"]
                else "cleared the vessel surge"
            )
        elif name == "dispatch_train":
            phrases.append(f"dispatched {args['train_id']}")
        elif name == "rebalance_port":
            phrases.append("rebalanced docks, cranes, and fleet assignments")

    if not phrases:
        return "Standing by. No port control changes were needed."
    if len(phrases) == 1:
        joined = phrases[0]
    elif len(phrases) == 2:
        joined = f"{phrases[0]} and {phrases[1]}"
    else:
        joined = f"{', '.join(phrases[:-1])}, and {phrases[-1]}"
    return f"Done. I {joined}."


def _keyword_fallback(prompt: str, state: PortState) -> dict[str, Any]:
    text = prompt.lower().strip()
    actions: list[dict[str, Any]] = []

    if any(k in text for k in ("unlock sts", "restore sts", "sts-04 on", "sts 04 on", "release lock", "crane online")):
        actions.append({"name": "set_sts04_lock", "args": {"locked": False}})
    elif any(k in text for k in ("sts-04", "sts 04", "maintenance", "crane lock", "crane down", "crane outage", "lock crane")):
        actions.append({"name": "set_sts04_lock", "args": {"locked": True}})

    if any(k in text for k in ("balanced", "normal mode", "rail off", "disable rail", "stop rail", "road priority")):
        actions.append({"name": "set_dispatch_mode", "args": {"mode": "balanced"}})
    elif "rail" in text and ("priority" in text or "mode" in text or "switch" in text or "shift" in text):
        actions.append({"name": "set_dispatch_mode", "args": {"mode": "rail_priority"}})

    if any(k in text for k in ("stop surge", "clear surge", "disable surge", "surge off", "remove surge", "cancel surge")):
        actions.append({"name": "set_vessel_surge", "args": {"active": False, "count": 2}})
    elif any(k in text for k in ("surge", "ships arrived", "extra ship", "spawn ship", "late ship", "add ship")):
        m = re.search(r"\b([1-4])\s+(?:more\s+|extra\s+|new\s+|late\s+)?ships?\b", text)
        count = int(m.group(1)) if m else 2
        actions.append({"name": "set_vessel_surge", "args": {"active": True, "count": count}})

    train_match = re.search(r"\btrain[\s\-]*0?([1-5])\b", text)
    if train_match and any(k in text for k in ("dispatch", "send", "depart", "clear", "launch")):
        actions.append(
            {"name": "dispatch_train", "args": {"train_id": f"TRAIN-0{train_match.group(1)}"}}
        )

    if any(k in text for k in ("rebalance", "optimize", "balance")):
        actions.append({"name": "rebalance_port", "args": {"reason": prompt[:80]}})

    if actions:
        return {
            "reply": f"Offline backup active. {_summarize_actions(actions)}",
            "actions": actions,
            "source": "fallback",
            "api_version": API_VERSION,
        }

    rail_loaded = sum(t.teu_loaded for t in state.trains)
    rail_cap = sum(t.teu_capacity for t in state.trains) or 80
    lock_note = "STS-04 is locked" if state.sts04_locked else "all scheduled cranes are active"
    return {
        "reply": (
            f"Currently tracking {state.active_ships} ships with {lock_note}, "
            f"{rail_loaded} of {rail_cap} rail TEU loaded, and "
            f"{state.open_yard_free_pct:.0f} percent open yard free."
        ),
        "actions": [],
        "source": "fallback",
        "api_version": API_VERSION,
    }


ROLE_SECTOR_MAP = {
    "MANAGER": "ALL_OPS",
    "DOCK_OFFICER": "DOCKS",
    "YARD_OFFICER": "YARD",
    "TRANSPORT_OFFICER": "TRANSPORT",
    "WH_OFFICER": "WAREHOUSE",
}


def resolve_scoped_sector(role: str, requested_sector: str | None) -> str:
    norm_role = (role or "MANAGER").upper().strip()
    if norm_role == "MANAGER":
        return (requested_sector or "ALL_OPS").upper().strip()
    return ROLE_SECTOR_MAP.get(norm_role, "ALL_OPS")


def _run_copilot(
    prompt: str,
    state: PortState,
    mode: str = "COMMAND",
    role_override: str | None = None,
    sector_override: str | None = None,
    snapshot_override: dict[str, Any] | None = None,
) -> dict[str, Any]:
    effective_role = (role_override or state.role or "MANAGER").upper().strip()
    scoped_sector = resolve_scoped_sector(effective_role, sector_override or state.activeSector)
    scoped_data = snapshot_override if snapshot_override else (state.scopedSnapshot or state.model_dump())

    if not groq_client:
        return _keyword_fallback(prompt, state)

    brief_instruction = (
        "MODE: BRIEF_ONLY. Deliver a concise 1-2 sentence operational briefing strictly for "
        f"{scoped_sector}. Never mention, compare, or summarize any other sector, and make ZERO tool calls."
        if mode == "BRIEF_ONLY"
        else f"MODE: COMMAND. Answer ONLY using {scoped_sector} telemetry; refuse out-of-scope sector queries."
    )

    try:
        completion = groq_client.chat.completions.create(
            model=GROQ_MODEL,
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {
                    "role": "user",
                    "content": (
                        f"{brief_instruction}\n"
                        f"Authorized role: {effective_role} | scopedSector: {scoped_sector}\n"
                        f"Scoped telemetry JSON: {json.dumps(scoped_data)}\n"
                        f"Operator command: {prompt}"
                    ),
                },
            ],
            tools=[] if mode == "BRIEF_ONLY" else TOOLS,
            tool_choice="none" if mode == "BRIEF_ONLY" else "auto",
            reasoning_effort="low",
            temperature=0.2,
        )

        msg = completion.choices[0].message
        print(f"[Copilot {API_VERSION}] raw content={msg.content!r} tool_calls={msg.tool_calls!r}")

        actions: list[dict[str, Any]] = []
        reply = (msg.content or "").strip()

        for tc in msg.tool_calls or []:
            try:
                parsed_args = json.loads(tc.function.arguments or "{}")
            except json.JSONDecodeError:
                parsed_args = {}

            if tc.function.name == "apply_port_commands":
                raw_actions = parsed_args.get("actions", [])
                if isinstance(raw_actions, list):
                    for item in raw_actions:
                        if isinstance(item, dict):
                            sanitized = _sanitize_action(
                                str(item.get("name", "")).strip(), item
                            )
                            if sanitized:
                                actions.append(sanitized)
                tool_reply = str(parsed_args.get("reply", "")).strip()
                if tool_reply and not reply:
                    reply = tool_reply
            else:
                sanitized = _sanitize_action(tc.function.name, parsed_args)
                if sanitized:
                    actions.append(sanitized)

        if not reply:
            reply = _summarize_actions(actions)

        return {
            "reply": reply,
            "actions": actions,
            "source": "groq",
            "api_version": API_VERSION,
        }

    except Exception as exc:
        print(f"[Copilot {API_VERSION}] Groq error, falling back to keywords: {exc}")
        return _keyword_fallback(prompt, state)


@app.get("/")
def root():
    return {
        "service": "pratyaksh-copilot-api",
        "status": "ok",
        "api_version": API_VERSION,
        "health": "/api/health",
    }


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "model": GROQ_MODEL,
        "groq_configured": groq_client is not None,
        "allowed_origins": FRONTEND_ORIGINS,
        "api_version": API_VERSION,
    }


@app.post("/api/state-check")
def state_check(state: PortState):
    rail_loaded = sum(t.teu_loaded for t in state.trains)
    rail_capacity = sum(t.teu_capacity for t in state.trains)
    return {
        "accepted": True,
        "active_ships": state.active_ships,
        "sts04_locked": state.sts04_locked,
        "dispatch_mode": state.dispatch_mode,
        "rail_summary": f"{rail_loaded}/{rail_capacity} TEU",
    }


@app.post("/api/copilot")
def copilot(req: CopilotRequest):
    return _run_copilot(
        req.prompt,
        req.port_state,
        mode=req.mode,
        role_override=req.role,
        sector_override=req.sector,
        snapshot_override=req.snapshot,
    )


@app.post("/api/brief")
def sector_brief(req: BriefRequest):
    state = req.port_state or PortState()
    return _run_copilot(
        f"Deliver concise {resolve_scoped_sector(req.role, req.sector)} operational briefing.",
        state,
        mode="BRIEF_ONLY",
        role_override=req.role,
        sector_override=req.sector,
        snapshot_override=req.snapshot,
    )


@app.post("/api/voice-command")
async def voice_command(
    audio: UploadFile = File(...),
    port_state: str = Form(...),
):
    try:
        state_obj = PortState.model_validate(json.loads(port_state))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid port_state JSON: {exc}")

    audio_bytes = await audio.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Empty audio upload.")

    if not groq_client:
        raise HTTPException(
            status_code=503,
            detail="GROQ_API_KEY is not configured for Whisper transcription.",
        )

    try:
        transcription = groq_client.audio.transcriptions.create(
            file=(audio.filename or "command.webm", audio_bytes),
            model="whisper-large-v3-turbo",
            prompt=WHISPER_PROMPT,
            language="en",
        )
        transcript = (transcription.text or "").strip()
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Whisper transcription failed: {exc}")

    if not transcript:
        return {
            "transcript": "",
            "reply": "I did not catch that command. Please try again.",
            "actions": [],
            "source": "whisper",
            "api_version": API_VERSION,
        }

    result = _run_copilot(transcript, state_obj)
    return {"transcript": transcript, **result}


class VesselPositionTestRequest(BaseModel):
    mmsi: str = Field("413149000", min_length=1, max_length=20)


class VesselsMultiSyncRequest(BaseModel):
    mmsis: list[str] = Field(..., min_length=1, max_length=25)


class VesselSearchRequest(BaseModel):
    keywords: str = Field(..., min_length=1, max_length=80)
    max: int = Field(5, ge=1, le=20)


class VesselsNearbyRequest(BaseModel):
    mmsi: str = Field("419001421", min_length=1, max_length=20)


@app.get("/api/shipfinder/status")
def shipfinder_status():
    return get_shipfinder_status(SHIPFINDER_API_KEY)


@app.post("/api/shipfinder/sync-port")
def shipfinder_sync_port(force: bool = True, keywords: str = "INNSA"):
    return sync_port_info(SHIPFINDER_API_KEY, keywords=keywords, force=force)


@app.post("/api/shipfinder/sync-vessels")
def shipfinder_sync_vessels(req: VesselsMultiSyncRequest, force: bool = True):
    return sync_vessels_multi(SHIPFINDER_API_KEY, req.mmsis, force=force)


@app.post("/api/shipfinder/search")
def shipfinder_search(req: VesselSearchRequest, force: bool = True):
    return search_vessels_live(SHIPFINDER_API_KEY, req.keywords, req.max, force=force)


@app.post("/api/shipfinder/nearby")
def shipfinder_nearby(req: VesselsNearbyRequest, force: bool = True):
    return sync_vessels_nearby(SHIPFINDER_API_KEY, req.mmsi, force=force)


@app.post("/api/shipfinder/test-vessel-position")
def shipfinder_test_vessel_position(req: VesselPositionTestRequest):
    return test_vessel_position(SHIPFINDER_API_KEY, req.mmsi)