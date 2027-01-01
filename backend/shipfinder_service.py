from __future__ import annotations

import json
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import HTTPException

DATA_DIR = Path(__file__).resolve().parent / "data"
CACHE_FILE = DATA_DIR / "shipfinder_cache.json"
USAGE_FILE = DATA_DIR / "shipfinder_usage.json"

_FILE_LOCK = threading.Lock()

DEFAULT_USAGE: dict[str, Any] = {
    "vessel_position_used": 0,
    "vessel_position_limit": 50,
    "fleet_position_used": 0,
    "fleet_position_limit": 50,
    "history_track_used": 0,
    "history_track_limit": 10,
    "port_info_calls": 0,
    "vessel_search_calls": 0,
    "nearby_calls": 0,
    "expires_at": "2027-01-14",
    "last_synced": None,
    "last_endpoint": None,
    "last_status": None,
    "last_latency_ms": None,
}

DEFAULT_CACHE: dict[str, Any] = {
    "port_info": None,
    "vessel_position": None,
    "vessels_multi": None,
    "vessel_search": {},
    "nearby": None,
}


def ensure_data_files() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if not USAGE_FILE.exists():
        USAGE_FILE.write_text(json.dumps(DEFAULT_USAGE, indent=2) + "\n", encoding="utf-8")
    if not CACHE_FILE.exists():
        CACHE_FILE.write_text(json.dumps(DEFAULT_CACHE, indent=2) + "\n", encoding="utf-8")


def _read_json(path: Path, fallback: dict[str, Any]) -> dict[str, Any]:
    ensure_data_files()
    try:
        parsed = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(parsed, dict):
            return {**fallback, **parsed}
    except Exception:
        pass
    return dict(fallback)


def _write_json(path: Path, payload: dict[str, Any]) -> None:
    ensure_data_files()
    path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _redact_key(text: str, key: str) -> str:
    if key and key in text:
        return text.replace(key, "***")
    return text


def _usage_with_meta(usage: dict[str, Any]) -> dict[str, Any]:
    used = int(usage.get("vessel_position_used", 0))
    limit = int(usage.get("vessel_position_limit", 50))
    return {
        **usage,
        "used": used,
        "limit": limit,
        "remaining": max(0, limit - used),
        "fleet_position_wired": False,
        "history_track_wired": False,
    }


def get_shipfinder_status(api_key: str) -> dict[str, Any]:
    with _FILE_LOCK:
        usage = _read_json(USAGE_FILE, DEFAULT_USAGE)
        cache = _read_json(CACHE_FILE, DEFAULT_CACHE)
    return {
        "key_configured": bool(api_key),
        "usage": _usage_with_meta(usage),
        "last_synced": usage.get("last_synced"),
        "cache": cache,
    }


def _fetch_shipfinder_json(url: str, api_key: str, timeout_sec: float = 12.0) -> tuple[int, dict[str, Any] | list[Any], int]:
    req = urllib.request.Request(
        url,
        headers={
            "Accept": "application/json",
            "User-Agent": "Pratyaksh-JNPA/1.0",
        },
        method="GET",
    )
    start = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
            http_status = resp.status
            raw = resp.read().decode("utf-8", errors="replace")
            latency_ms = int((time.perf_counter() - start) * 1000)
            try:
                data = json.loads(raw)
                if not isinstance(data, (dict, list)):
                    data = {"raw": data}
            except json.JSONDecodeError:
                data = {"raw_text": raw[:500]}
            return http_status, data, latency_ms
    except urllib.error.HTTPError as exc:
        latency_ms = int((time.perf_counter() - start) * 1000)
        raise HTTPException(
            status_code=502,
            detail=f"ShipFinder upstream HTTP {exc.code} after {latency_ms}ms.",
        ) from exc
    except urllib.error.URLError as exc:
        reason = _redact_key(str(exc.reason), api_key)
        raise HTTPException(
            status_code=504,
            detail=f"ShipFinder request timed out or failed: {reason}",
        ) from exc
    except TimeoutError as exc:
        raise HTTPException(
            status_code=504,
            detail="ShipFinder request timed out.",
        ) from exc
    except Exception as exc:
        msg = _redact_key(str(exc), api_key)
        raise HTTPException(
            status_code=502,
            detail=f"ShipFinder request error ({type(exc).__name__}): {msg}",
        ) from exc


def _check_upstream_status(raw: dict[str, Any] | list[Any]) -> tuple[int | None, str | None, list[Any]]:
    if isinstance(raw, list):
        return 0, "ok", raw
    api_status = raw.get("status", raw.get("code"))
    msg = raw.get("msg") or raw.get("message")
    if api_status is not None and api_status not in (0, 200):
        raise HTTPException(
            status_code=502,
            detail=f"ShipFinder API error status {api_status}: {msg or 'Unknown upstream error'}",
        )
    rows = raw.get("data")
    if not isinstance(rows, list):
        rows = raw.get("vessels") if isinstance(raw.get("vessels"), list) else []
    return api_status, msg, rows


def _sanitize_port_response(raw: dict[str, Any] | list[Any]) -> dict[str, Any]:
    api_status = raw.get("status") if isinstance(raw, dict) else 0
    msg = raw.get("msg") if isinstance(raw, dict) else "ok"
    items = raw if isinstance(raw, list) else raw.get("data")
    sanitized_ports: list[dict[str, Any]] = []
    if isinstance(items, list):
        for entry in items[:5]:
            if isinstance(entry, dict):
                sanitized_ports.append(
                    {
                        "port_id": entry.get("portId") or entry.get("id") or entry.get("code"),
                        "name": entry.get("name") or entry.get("portName") or entry.get("port_name") or entry.get("enName"),
                        "country": entry.get("country") or entry.get("countryName") or entry.get("countryCode"),
                        "countryCode": entry.get("countryCode") or entry.get("country_code"),
                        "lat": entry.get("lat") or entry.get("latitude"),
                        "lon": entry.get("lon") or entry.get("lng") or entry.get("longitude"),
                        "unlocode": entry.get("unlocode") or entry.get("locode") or entry.get("portCode") or entry.get("port_code"),
                        "timezone": entry.get("timezone"),
                    }
                )
    return {
        "api_status": api_status,
        "msg": msg,
        "count": len(sanitized_ports),
        "ports": sanitized_ports,
    }


def _sanitize_vessel_response(raw: dict[str, Any] | list[Any], mmsi: str) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raw = {"status": 0, "data": raw}
    api_status = raw.get("status")
    if api_status != 0:
        return {
            "api_status": api_status,
            "msg": raw.get("msg", "Non-zero ShipFinder status"),
            "mmsi": mmsi,
            "vessel": None,
        }
    data = raw.get("data")
    record = data[0] if isinstance(data, list) and data else (data if isinstance(data, dict) else {})
    if not isinstance(record, dict):
        record = {}
    vessel = {
        "mmsi": str(record.get("mmsi") or mmsi),
        "name": record.get("shipName") or record.get("ship_name") or record.get("name") or record.get("vesselName"),
        "imo": record.get("imo"),
        "callsign": record.get("callsign") or record.get("call_sign"),
        "vessel_type": record.get("shipType") or record.get("ship_type") or record.get("type"),
        "lat": record.get("lat") or record.get("latitude"),
        "lon": record.get("lon") or record.get("lng") or record.get("longitude"),
        "sog_knots": record.get("sog") or record.get("speed"),
        "cog_deg": record.get("cog") or record.get("course"),
        "heading": record.get("heading"),
        "nav_status": record.get("navStatus") or record.get("navistat") or record.get("status"),
        "dest": record.get("dest") or record.get("destination"),
        "eta": record.get("eta"),
        "last_time": record.get("lastTime") or record.get("last_time") or record.get("updateTime"),
    }
    return {
        "api_status": api_status,
        "msg": raw.get("msg", "ok"),
        "mmsi": mmsi,
        "vessel": vessel,
    }


def sync_port_info(api_key: str, keywords: str = "INNSA", force: bool = True) -> dict[str, Any]:
    if not force:
        with _FILE_LOCK:
            cache = _read_json(CACHE_FILE, DEFAULT_CACHE)
            usage = _read_json(USAGE_FILE, DEFAULT_USAGE)
        cached = cache.get("port_info")
        if isinstance(cached, dict) and cached.get("data"):
            return {
                "ok": True,
                "source": "cached",
                "endpoint": "Voyage/PortInfo",
                "http_status": cached.get("http_status", 200),
                "api_status": cached["data"].get("api_status", 0),
                "latency_ms": 0,
                "last_synced": cached.get("synced_at"),
                "data": cached["data"],
                "usage": _usage_with_meta(usage),
            }

    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="SHIPFINDER_API_KEY is not configured in backend/.env.",
        )

    kw = (keywords or "nhava").strip() or "nhava"
    params = urllib.parse.urlencode({"key": api_key, "keywords": kw, "max": 5})
    url = f"https://api.elaneglobal.com/v1/Voyage/PortInfo?{params}"

    http_status, raw_data, latency_ms = _fetch_shipfinder_json(url, api_key)
    api_status, _msg, _rows = _check_upstream_status(raw_data)
    sanitized = _sanitize_port_response(raw_data)
    synced_at = _now_iso()

    with _FILE_LOCK:
        usage = _read_json(USAGE_FILE, DEFAULT_USAGE)
        usage["port_info_calls"] = int(usage.get("port_info_calls", 0)) + 1
        usage["last_synced"] = synced_at
        usage["last_endpoint"] = "Voyage/PortInfo"
        usage["last_status"] = api_status if api_status is not None else http_status
        usage["last_latency_ms"] = latency_ms
        _write_json(USAGE_FILE, usage)

        cache = _read_json(CACHE_FILE, DEFAULT_CACHE)
        cache["port_info"] = {
            "synced_at": synced_at,
            "http_status": http_status,
            "latency_ms": latency_ms,
            "data": sanitized,
        }
        _write_json(CACHE_FILE, cache)

    return {
        "ok": True,
        "source": "live",
        "endpoint": "Voyage/PortInfo",
        "http_status": http_status,
        "api_status": sanitized.get("api_status"),
        "latency_ms": latency_ms,
        "last_synced": synced_at,
        "data": sanitized,
        "usage": _usage_with_meta(usage),
    }


def sync_vessels_multi(api_key: str, mmsis: list[str], force: bool = True) -> dict[str, Any]:
    cleaned_mmsis = [re.sub(r"\D+", "", str(m)) for m in mmsis if re.sub(r"\D+", "", str(m))]
    if not cleaned_mmsis:
        raise HTTPException(status_code=400, detail="At least one valid numeric MMSI is required.")

    if not force:
        with _FILE_LOCK:
            cache = _read_json(CACHE_FILE, DEFAULT_CACHE)
            usage = _read_json(USAGE_FILE, DEFAULT_USAGE)
        cached = cache.get("vessels_multi")
        if isinstance(cached, dict) and cached.get("rows"):
            return {
                "ok": True,
                "source": "cached",
                "endpoint": "AIS/VesselPositionMulti",
                "http_status": cached.get("http_status", 200),
                "api_status": 0,
                "latency_ms": 0,
                "last_synced": cached.get("synced_at"),
                "rows": cached["rows"],
                "usage": _usage_with_meta(usage),
            }

    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="SHIPFINDER_API_KEY is not configured in backend/.env.",
        )

    # Metered Starter endpoint: increment vessel_position_used right when external HTTP request is sent
    with _FILE_LOCK:
        usage = _read_json(USAGE_FILE, DEFAULT_USAGE)
        usage["vessel_position_used"] = int(usage.get("vessel_position_used", 0)) + 1
        usage["last_endpoint"] = "AIS/VesselPositionMulti"
        _write_json(USAGE_FILE, usage)

    params = urllib.parse.urlencode({"key": api_key, "mmsis": ",".join(cleaned_mmsis)})
    url = f"https://api.elaneglobal.com/v1/AIS/VesselPositionMulti?{params}"

    http_status, raw_data, latency_ms = _fetch_shipfinder_json(url, api_key)
    api_status, _msg, rows = _check_upstream_status(raw_data)
    if not rows:
        raise HTTPException(status_code=502, detail="ShipFinder VesselPositionMulti returned 0 vessel records.")

    synced_at = _now_iso()
    with _FILE_LOCK:
        usage = _read_json(USAGE_FILE, DEFAULT_USAGE)
        usage["last_synced"] = synced_at
        usage["last_endpoint"] = "AIS/VesselPositionMulti"
        usage["last_status"] = api_status if api_status is not None else http_status
        usage["last_latency_ms"] = latency_ms
        _write_json(USAGE_FILE, usage)

        cache = _read_json(CACHE_FILE, DEFAULT_CACHE)
        cache["vessels_multi"] = {
            "synced_at": synced_at,
            "http_status": http_status,
            "latency_ms": latency_ms,
            "rows": rows,
        }
        _write_json(CACHE_FILE, cache)

    return {
        "ok": True,
        "source": "live",
        "endpoint": "AIS/VesselPositionMulti",
        "http_status": http_status,
        "api_status": api_status,
        "latency_ms": latency_ms,
        "last_synced": synced_at,
        "rows": rows,
        "usage": _usage_with_meta(usage),
    }


def search_vessels_live(api_key: str, keywords: str, max_results: int = 5, force: bool = True) -> dict[str, Any]:
    kw = (keywords or "").strip()
    if not kw:
        raise HTTPException(status_code=400, detail="Search keywords are required.")
    norm_key = kw.lower()

    if not force:
        with _FILE_LOCK:
            cache = _read_json(CACHE_FILE, DEFAULT_CACHE)
            usage = _read_json(USAGE_FILE, DEFAULT_USAGE)
        search_map = cache.get("vessel_search") or {}
        if isinstance(search_map, dict) and norm_key in search_map:
            cached = search_map[norm_key]
            return {
                "ok": True,
                "source": "cached",
                "endpoint": "AIS/VesselSearch",
                "http_status": 200,
                "api_status": 0,
                "latency_ms": 0,
                "last_synced": cached.get("synced_at"),
                "rows": cached.get("rows", []),
                "usage": _usage_with_meta(usage),
            }

    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="SHIPFINDER_API_KEY is not configured in backend/.env.",
        )

    params = urllib.parse.urlencode({"key": api_key, "keywords": kw, "max": max(1, min(20, max_results))})
    url = f"https://api.elaneglobal.com/v1/AIS/VesselSearch?{params}"

    http_status, raw_data, latency_ms = _fetch_shipfinder_json(url, api_key)
    api_status, _msg, rows = _check_upstream_status(raw_data)
    synced_at = _now_iso()

    with _FILE_LOCK:
        usage = _read_json(USAGE_FILE, DEFAULT_USAGE)
        usage["vessel_search_calls"] = int(usage.get("vessel_search_calls", 0)) + 1
        usage["last_synced"] = synced_at
        usage["last_endpoint"] = "AIS/VesselSearch"
        usage["last_status"] = api_status if api_status is not None else http_status
        usage["last_latency_ms"] = latency_ms
        _write_json(USAGE_FILE, usage)

        cache = _read_json(CACHE_FILE, DEFAULT_CACHE)
        search_map = cache.get("vessel_search") if isinstance(cache.get("vessel_search"), dict) else {}
        search_map[norm_key] = {
            "synced_at": synced_at,
            "http_status": http_status,
            "latency_ms": latency_ms,
            "rows": rows,
        }
        cache["vessel_search"] = search_map
        _write_json(CACHE_FILE, cache)

    return {
        "ok": True,
        "source": "live",
        "endpoint": "AIS/VesselSearch",
        "http_status": http_status,
        "api_status": api_status,
        "latency_ms": latency_ms,
        "last_synced": synced_at,
        "rows": rows,
        "usage": _usage_with_meta(usage),
    }


def sync_vessels_nearby(api_key: str, raw_mmsi: str, force: bool = True) -> dict[str, Any]:
    mmsi = re.sub(r"\D+", "", str(raw_mmsi or ""))
    if not mmsi:
        raise HTTPException(status_code=400, detail="A valid numeric anchor MMSI is required.")

    if not force:
        with _FILE_LOCK:
            cache = _read_json(CACHE_FILE, DEFAULT_CACHE)
            usage = _read_json(USAGE_FILE, DEFAULT_USAGE)
        cached = cache.get("nearby")
        if isinstance(cached, dict) and cached.get("mmsi") == mmsi and cached.get("rows"):
            return {
                "ok": True,
                "source": "cached",
                "endpoint": "AIS/VesselsNearby",
                "http_status": cached.get("http_status", 200),
                "api_status": 0,
                "latency_ms": 0,
                "last_synced": cached.get("synced_at"),
                "mmsi": mmsi,
                "rows": cached["rows"],
                "usage": _usage_with_meta(usage),
            }

    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="SHIPFINDER_API_KEY is not configured in backend/.env.",
        )

    params = urllib.parse.urlencode({"key": api_key, "mmsi": mmsi})
    url = f"https://api.elaneglobal.com/v1/AIS/VesselsNearby?{params}"

    http_status, raw_data, latency_ms = _fetch_shipfinder_json(url, api_key)
    api_status, _msg, rows = _check_upstream_status(raw_data)
    if not rows:
        raise HTTPException(status_code=502, detail=f"No vessels returned within 10 NM of MMSI {mmsi}.")

    synced_at = _now_iso()
    with _FILE_LOCK:
        usage = _read_json(USAGE_FILE, DEFAULT_USAGE)
        usage["nearby_calls"] = int(usage.get("nearby_calls", 0)) + 1
        usage["last_synced"] = synced_at
        usage["last_endpoint"] = "AIS/VesselsNearby"
        usage["last_status"] = api_status if api_status is not None else http_status
        usage["last_latency_ms"] = latency_ms
        _write_json(USAGE_FILE, usage)

        cache = _read_json(CACHE_FILE, DEFAULT_CACHE)
        cache["nearby"] = {
            "mmsi": mmsi,
            "synced_at": synced_at,
            "http_status": http_status,
            "latency_ms": latency_ms,
            "rows": rows,
        }
        _write_json(CACHE_FILE, cache)

    return {
        "ok": True,
        "source": "live",
        "endpoint": "AIS/VesselsNearby",
        "http_status": http_status,
        "api_status": api_status,
        "latency_ms": latency_ms,
        "last_synced": synced_at,
        "mmsi": mmsi,
        "rows": rows,
        "usage": _usage_with_meta(usage),
    }


def test_vessel_position(api_key: str, raw_mmsi: str) -> dict[str, Any]:
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="SHIPFINDER_API_KEY is not configured in backend/.env.",
        )

    mmsi = re.sub(r"\D+", "", str(raw_mmsi or ""))
    if not mmsi:
        raise HTTPException(
            status_code=400,
            detail="A valid numeric MMSI is required (e.g. 413149000).",
        )

    # Increment counter right when the external HTTP request is sent
    with _FILE_LOCK:
        usage = _read_json(USAGE_FILE, DEFAULT_USAGE)
        usage["vessel_position_used"] = int(usage.get("vessel_position_used", 0)) + 1
        usage["last_endpoint"] = "AIS/VesselPositionSingle"
        _write_json(USAGE_FILE, usage)

    params = urllib.parse.urlencode({"key": api_key, "mmsi": mmsi})
    url = f"https://api.elaneglobal.com/v1/AIS/VesselPositionSingle?{params}"

    http_status, raw_data, latency_ms = _fetch_shipfinder_json(url, api_key)
    sanitized = _sanitize_vessel_response(raw_data, mmsi)
    synced_at = _now_iso()

    with _FILE_LOCK:
        usage = _read_json(USAGE_FILE, DEFAULT_USAGE)
        usage["last_synced"] = synced_at
        usage["last_endpoint"] = "AIS/VesselPositionSingle"
        usage["last_status"] = sanitized.get("api_status") if sanitized.get("api_status") is not None else http_status
        usage["last_latency_ms"] = latency_ms
        _write_json(USAGE_FILE, usage)

        cache = _read_json(CACHE_FILE, DEFAULT_CACHE)
        cache["vessel_position"] = {
            "synced_at": synced_at,
            "http_status": http_status,
            "latency_ms": latency_ms,
            "data": sanitized,
        }
        _write_json(CACHE_FILE, cache)

    return {
        "ok": sanitized.get("api_status") == 0,
        "source": "live",
        "endpoint": "AIS/VesselPositionSingle",
        "http_status": http_status,
        "api_status": sanitized.get("api_status"),
        "latency_ms": latency_ms,
        "last_synced": synced_at,
        "data": sanitized,
        "usage": _usage_with_meta(usage),
    }
