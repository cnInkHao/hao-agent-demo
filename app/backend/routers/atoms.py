"""Endpoints backing the agent-driven mini-app builder."""

import logging
from typing import Any, Dict, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from services.atoms_spec import generate_plan, generate_spec

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/atoms", tags=["atoms"])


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
        raise HTTPException(status_code=502, detail="规划生成失败，请重试。") from exc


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
        raise HTTPException(status_code=502, detail="规格生成失败，请重试。") from exc
