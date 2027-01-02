from typing import Any, Literal
from pydantic import BaseModel, Field


class TrainState(BaseModel):
    id: str = Field(..., examples=["TRAIN-01"])
    teu_loaded: int = Field(..., ge=0)
    teu_capacity: int = Field(16, gt=0)


class WarehouseState(BaseModel):
    id: str = Field(..., examples=["WH-01"])
    free_pct: float = Field(..., ge=0, le=100)


class PortState(BaseModel):
    active_ships: int = Field(6, ge=0)
    surge_active: bool = False
    sts04_locked: bool = False
    dispatch_mode: Literal["balanced", "rail_priority"] = "balanced"
    active_itvs: int = Field(44, ge=0)
    total_itvs: int = Field(44, gt=0)
    active_sts: int = Field(11, ge=0)
    total_sts: int = Field(13, gt=0)
    open_yard_free_pct: float = Field(25.0, ge=0, le=100)
    avg_turnaround_sec: float = Field(357.0, ge=0)
    trains: list[TrainState] = Field(default_factory=list)
    warehouses: list[WarehouseState] = Field(default_factory=list)
    role: str = "MANAGER"
    activeSector: str = "ALL_OPS"
    scopedSnapshot: dict[str, Any] = Field(default_factory=dict)


class CopilotRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=500)
    port_state: PortState
    role: str = "MANAGER"
    sector: str | None = None
    mode: Literal["COMMAND", "BRIEF_ONLY"] = "COMMAND"
    snapshot: dict[str, Any] = Field(default_factory=dict)


class BriefRequest(BaseModel):
    role: str = "MANAGER"
    sector: str = "ALL_OPS"
    mode: Literal["BRIEF_ONLY"] = "BRIEF_ONLY"
    snapshot: dict[str, Any] = Field(default_factory=dict)
    port_state: PortState | None = None