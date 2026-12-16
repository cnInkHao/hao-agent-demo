"""Endpoints backing the agent-driven mini-app builder."""

import logging
import time
from collections import defaultdict, deque
from typing import Any, Deque, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from services.atoms_spec import generate_plan, generate_spec

logger = logging.getLogger(__name__)

RATE_LIMIT = 20
RATE_WINDOW_SECONDS = 60
_hits: Dict[str, Deque[float]] = defaultdict(deque)


def rate_limit(request: Request) -> None:
    """Sliding-window limit per client IP so the model endpoints cannot be flooded."""
    forwarded = request.headers.get("x-forwarded-for", "")
    client_ip = forwarded.split(",")[0].strip() or (request.client.host if request.client else "unknown")
    now = time.monotonic()
    window = _hits[client_ip]
    while window and now - window[0] > RATE_WINDOW_SECONDS:
        window.popleft()
    if len(window) >= RATE_LIMIT:
        raise HTTPException(status_code=429, detail="请求过于频繁，请 1 分钟后再试。")
    window.append(now)


router = APIRouter(prefix="/api/v1/atoms", tags=["atoms"], dependencies=[Depends(rate_limit)])


def _model_error_detail(exc: Exception, default: str) -> str:
    """Map provider errors to a readable reason without leaking internals."""
    text = str(exc)
    if "insufficient_ai_balance" in text or "balance is insufficient" in text:
        return "AI 余额不足"
    if "timeout" in text.lower():
        return "模型响应超时"
    return default


class PlanRequest(BaseModel):
    prompt: str = Field(..., min_length=2, max_length=600)


class SpecRequest(BaseModel):
    prompt: str = Field(..., min_length=2, max_length=600)
    plan: Optional[Dict[str, Any]] = None
    base_spec: Optional[Dict[str, Any]] = None
    instruction: Optional[str] = Field(default=None, max_length=600)


@router.post("/plan")
async def create_plan(data: PlanRequest):
    """Turn a one-line request into a short build plan."""
    try:
        return await generate_plan(data.prompt.strip())
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001 - surface a retryable message to the client
        logger.error("Plan generation failed: %s", exc)
        raise HTTPException(status_code=502, detail=_model_error_detail(exc, "规划生成失败，请重试。")) from exc


@router.post("/spec")
async def create_spec(data: SpecRequest):
    """Produce (or patch) a validated, renderable spec."""
    try:
        return await generate_spec(
            prompt=data.prompt.strip(),
            plan=data.plan,
            base_spec=data.base_spec,
            instruction=data.instruction,
        )
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001
        logger.error("Spec generation failed: %s", exc)
        raise HTTPException(status_code=502, detail=_model_error_detail(exc, "规格生成失败，请重试。")) from exc
