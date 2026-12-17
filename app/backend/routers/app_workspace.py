"""Owner-checked workspace API for apps, versions and saved inputs.

Every read and write resolves the caller's owner identity on the server, so a
client can never reach another owner's private data. Public apps stay readable
by anyone; all mutations are restricted to the owner.
"""

import json
import secrets
from typing import Any, Dict, Optional

from core.database import get_db
from dependencies.owner import GUEST_KEY_PATTERN, Owner, resolve_owner, signed_in_owner
from fastapi import APIRouter, Depends, Header, HTTPException, Query
from models.app_input_states import AppInputStates
from models.app_versions import AppVersions
from models.apps import Apps
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

router = APIRouter(prefix="/api/v1/workspace", tags=["workspace"])


class AppWrite(BaseModel):
    title: Optional[str] = Field(default=None, max_length=80)
    tagline: Optional[str] = Field(default=None, max_length=200)
    prompt: Optional[str] = None
    spec: Optional[str] = None
    kind: Optional[str] = None
    version: Optional[int] = None
    favorite: Optional[bool] = None
    is_public: Optional[bool] = None
    model: Optional[str] = None
    instruction: Optional[str] = Field(default=None, max_length=600)


class VersionWrite(BaseModel):
    version: Optional[int] = None
    spec: Optional[str] = None
    instruction: Optional[str] = Field(default=None, max_length=600)


class InputStateWrite(BaseModel):
    expected_revision: Optional[str] = Field(default=None, max_length=64)
    values: Dict[str, Any] = Field(default_factory=dict)
    method: Optional[str] = None


def _make_slug(title: str) -> str:
    ascii_part = "".join(ch if ch.isascii() and ch.isalnum() else "-" for ch in (title or "").lower())
    prefix = "-".join(part for part in ascii_part.split("-") if part) or "app"
    return f"{prefix[:40]}-{secrets.token_hex(3)}"


def _app_payload(app: Apps, owner: Owner) -> Dict[str, Any]:
    """Serialize an app without exposing another owner's key."""
    return {
        "id": app.id,
        "title": app.title,
        "tagline": app.tagline,
        "slug": app.slug,
        "prompt": app.prompt,
        "spec": app.spec,
        "kind": app.kind,
        "version": app.version,
        "favorite": app.favorite,
        "is_public": app.is_public,
        "model": app.model,
        "created_at": app.created_at,
        "updated_at": app.updated_at,
        "is_mine": app.owner_key == owner.owner_key,
    }


def _version_payload(item: AppVersions) -> Dict[str, Any]:
    return {
        "id": item.id,
        "app_id": item.app_id,
        "version": item.version,
        "spec": item.spec,
        "instruction": item.instruction,
        "created_at": item.created_at,
    }


async def _owned_app(db: AsyncSession, app_id: int, owner: Owner) -> Apps:
    result = await db.execute(select(Apps).where(Apps.id == app_id, Apps.owner_key == owner.owner_key))
    app = result.scalar_one_or_none()
    if app is None:
        raise HTTPException(status_code=404, detail="应用不存在或不属于你。")
    return app


async def _readable_app(db: AsyncSession, app_id: int, owner: Owner) -> Apps:
    result = await db.execute(select(Apps).where(Apps.id == app_id))
    app = result.scalar_one_or_none()
    if app is None or (app.owner_key != owner.owner_key and not app.is_public):
        raise HTTPException(status_code=404, detail="应用不存在或未公开。")
    return app


@router.get("/apps")
async def list_apps(
    scope: str = Query("mine", pattern="^(mine|public)$"),
    limit: int = Query(60, ge=1, le=200),
    owner: Owner = Depends(resolve_owner),
    db: AsyncSession = Depends(get_db),
):
    statement = select(Apps)
    statement = statement.where(Apps.is_public.is_(True)) if scope == "public" else statement.where(
        Apps.owner_key == owner.owner_key
    )
    result = await db.execute(statement.order_by(Apps.updated_at.desc()).limit(limit))
    return {"items": [_app_payload(item, owner) for item in result.scalars().all()]}


@router.post("/apps")
async def create_app(
    data: AppWrite,
    owner: Owner = Depends(resolve_owner),
    db: AsyncSession = Depends(get_db),
):
    app = Apps(
        owner_key=owner.owner_key,
        title=data.title,
        tagline=data.tagline,
        slug=_make_slug(data.title or ""),
        prompt=data.prompt,
        spec=data.spec,
        kind=data.kind,
        version=data.version or 1,
        favorite=bool(data.favorite),
        is_public=True if data.is_public is None else data.is_public,
        model=data.model,
    )
    db.add(app)
    await db.flush()
    db.add(
        AppVersions(
            app_id=app.id,
            version=app.version or 1,
            spec=app.spec,
            instruction=(data.instruction or "首次生成")[:600],
        )
    )
    await db.flush()
    await db.refresh(app)
    result = _app_payload(app, owner)
    await db.commit()
    return result


@router.get("/apps/{app_id}")
async def get_app(
    app_id: int,
    owner: Owner = Depends(resolve_owner),
    db: AsyncSession = Depends(get_db),
):
    return _app_payload(await _readable_app(db, app_id, owner), owner)


@router.put("/apps/{app_id}")
async def update_app(
    app_id: int,
    data: AppWrite,
    owner: Owner = Depends(resolve_owner),
    db: AsyncSession = Depends(get_db),
):
    query = select(Apps).where(Apps.id == app_id, Apps.owner_key == owner.owner_key).with_for_update()
    app = (await db.execute(query)).scalar_one_or_none()
    if app is None:
        raise HTTPException(404, "应用不存在或不属于你。")
    revision = None
    if data.spec is not None or data.version is not None:
        if not data.spec or data.version != (app.version or 1) + 1:
            raise HTTPException(409, "版本已变化，请刷新后重试。")
        revision = AppVersions(app_id=app.id, version=data.version, spec=data.spec,
                               instruction=data.instruction or "更新应用")
        db.add(revision)
    if data.title is not None:
        app.title = data.title
    if data.tagline is not None:
        app.tagline = data.tagline
    if data.prompt is not None:
        app.prompt = data.prompt
    if data.spec is not None:
        app.spec = data.spec
    if data.kind is not None:
        app.kind = data.kind
    if data.version is not None:
        app.version = data.version
    if data.favorite is not None:
        app.favorite = data.favorite
    if data.is_public is not None:
        app.is_public = data.is_public
    if data.model is not None:
        app.model = data.model
    await db.flush()
    await db.refresh(app)
    result = _app_payload(app, owner)
    if revision is not None:
        await db.refresh(revision)
        result["revision"] = _version_payload(revision)
    await db.commit()
    return result


@router.delete("/apps/{app_id}")
async def delete_app(
    app_id: int,
    owner: Owner = Depends(resolve_owner),
    db: AsyncSession = Depends(get_db),
):
    app = await _owned_app(db, app_id, owner)
    await db.execute(delete(AppVersions).where(AppVersions.app_id == app.id))
    await db.execute(delete(AppInputStates).where(AppInputStates.app_id == app.id))
    await db.delete(app)
    await db.commit()
    return {"id": app_id, "deleted": True}


@router.get("/apps/by-slug/{slug}")
async def get_app_by_slug(
    slug: str,
    owner: Owner = Depends(resolve_owner),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(Apps).where(Apps.slug == slug).limit(1))
    app = result.scalar_one_or_none()
    if app is None or (app.owner_key != owner.owner_key and not app.is_public):
        raise HTTPException(status_code=404, detail="应用不存在或未公开。")
    return _app_payload(app, owner)


@router.get("/apps/{app_id}/versions")
async def list_versions(
    app_id: int,
    owner: Owner = Depends(resolve_owner),
    db: AsyncSession = Depends(get_db),
):
    app = await _owned_app(db, app_id, owner)
    result = await db.execute(
        select(AppVersions).where(AppVersions.app_id == app.id).order_by(AppVersions.version.desc()).limit(50)
    )
    return {"items": [_version_payload(item) for item in result.scalars().all()]}


@router.post("/apps/{app_id}/versions")
async def create_version(
    app_id: int,
    data: VersionWrite,
    owner: Owner = Depends(resolve_owner),
    db: AsyncSession = Depends(get_db),
):
    app = await _owned_app(db, app_id, owner)
    # 兼容旧客户端的第二次请求，只确认已提交的历史，禁止独立写入。
    query = select(AppVersions).where(
        AppVersions.app_id == app.id, AppVersions.version == (data.version or app.version)
    ).order_by(AppVersions.id.desc()).limit(1)
    item = (await db.execute(query)).scalar_one_or_none()
    if item is None or (data.spec is not None and item.spec != data.spec):
        raise HTTPException(409, "版本不匹配，请刷新后重试。")
    return _version_payload(item)


@router.get("/apps/{app_id}/inputs")
async def get_input_state(
    app_id: int,
    owner: Owner = Depends(resolve_owner),
    db: AsyncSession = Depends(get_db),
):
    app = await _readable_app(db, app_id, owner)
    result = await db.execute(
        select(AppInputStates)
        .where(AppInputStates.app_id == app.id, AppInputStates.owner_key == owner.owner_key)
        .order_by(AppInputStates.updated_at.desc())
        .limit(1)
    )
    item = result.scalar_one_or_none()
    if item is None:
        return {"item": None}
    return {
        "item": {
            "id": item.id,
            "values": item.input_values or "{}",
            "method": item.method,
            "updated_at": item.updated_at,
        }
    }


@router.put("/apps/{app_id}/inputs")
async def save_input_state(
    app_id: int,
    data: InputStateWrite,
    owner: Owner = Depends(resolve_owner),
    db: AsyncSession = Depends(get_db),
):
    app = await _readable_app(db, app_id, owner)
    # 首次保存还没有进度行，先锁定应用，再读取该用户的最新进度。
    await db.execute(select(Apps.id).where(Apps.id == app.id).with_for_update())
    result = await db.execute(
        select(AppInputStates)
        .where(AppInputStates.app_id == app.id, AppInputStates.owner_key == owner.owner_key)
        .order_by(AppInputStates.updated_at.desc())
        .limit(1)
    )
    item = result.scalar_one_or_none()
    values = data.values
    revision = None
    if data.method == 'react' or (item and item.method == 'react'):
        current = 'empty' if item is None else json.loads(item.input_values or '{}').get('revision', 'legacy')
        if data.method != 'react' or data.expected_revision != current:
            raise HTTPException(409, '进度已变化，请重新加载云端进度。')
        revision = secrets.token_hex(16)
        values = {**values, 'revision': revision}
    payload = json.dumps(values, ensure_ascii=False, allow_nan=False)
    if len(payload.encode()) > 512000:
        raise HTTPException(413, '应用进度超出 500 KB')
    if item is None:
        item = AppInputStates(app_id=app.id, owner_key=owner.owner_key, input_values=payload, method=data.method)
        db.add(item)
    else:
        item.input_values = payload
        item.method = data.method
    await db.commit()
    await db.refresh(item)
    return {"id": item.id, "method": item.method, "revision": revision}


@router.post("/apps/{app_id}/remix")
async def remix_app(
    app_id: int,
    owner: Owner = Depends(resolve_owner),
    db: AsyncSession = Depends(get_db),
):
    source = await _readable_app(db, app_id, owner)
    copy = Apps(
        owner_key=owner.owner_key,
        title=source.title,
        tagline=source.tagline,
        slug=_make_slug(source.title or ""),
        prompt=source.prompt,
        spec=source.spec,
        kind=source.kind,
        version=1,
        favorite=False,
        is_public=False,
        model=source.model,
    )
    db.add(copy)
    await db.flush()
    db.add(
        AppVersions(
            app_id=copy.id,
            version=1,
            spec=copy.spec,
            instruction=f"从广场复制「{source.title or '应用'}」"[:600],
        )
    )
    await db.flush()
    await db.refresh(copy)
    result = _app_payload(copy, owner)
    await db.commit()
    return result


@router.post("/claim")
async def claim_guest_data(
    owner: Owner = Depends(resolve_owner),
    x_guest_key: Optional[str] = Header(default=None, alias="X-Guest-Key"),
    db: AsyncSession = Depends(get_db),
):
    """Move rows created in this browser's guest workspace into the account."""
    account = signed_in_owner(owner)
    if not x_guest_key or not GUEST_KEY_PATTERN.match(x_guest_key) or x_guest_key == account.owner_key:
        return {"claimed": 0}

    apps = await db.execute(select(Apps).where(Apps.owner_key == x_guest_key))
    rows = list(apps.scalars().all())
    for row in rows:
        row.owner_key = account.owner_key
    states = await db.execute(select(AppInputStates).where(AppInputStates.owner_key == x_guest_key))
    for state in states.scalars().all():
        state.owner_key = account.owner_key
    await db.commit()
    return {"claimed": len(rows)}
