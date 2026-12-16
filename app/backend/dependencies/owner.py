"""Server-side owner identity for workspace data.

A signed-in visitor owns rows by account id; an anonymous visitor owns rows by
the guest key this browser generated. The owner is always derived here — never
taken from a request body — so a client cannot claim someone else's data.
"""

import re
from typing import Optional

from core.auth import AccessTokenError, decode_access_token
from fastapi import Header, HTTPException, Request

GUEST_KEY_PATTERN = re.compile(r"^ws_[A-Za-z0-9]{6,64}$")


class Owner:
    def __init__(self, owner_key: str, user_id: Optional[str] = None):
        self.owner_key = owner_key
        self.user_id = user_id

    @property
    def is_account(self) -> bool:
        return self.user_id is not None


def resolve_owner(
    request: Request,
    x_guest_key: Optional[str] = Header(default=None, alias="X-Guest-Key"),
) -> Owner:
    """Identify the caller from the bearer token, else from the guest key."""
    authorization = request.headers.get("authorization", "")
    if authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
        try:
            payload = decode_access_token(token)
        except AccessTokenError as exc:
            raise HTTPException(status_code=401, detail="登录状态已失效，请重新登录。") from exc
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=401, detail="登录状态无效，请重新登录。")
        return Owner(f"user_{user_id}", str(user_id))

    if x_guest_key and GUEST_KEY_PATTERN.match(x_guest_key):
        return Owner(x_guest_key)

    raise HTTPException(status_code=401, detail="缺少身份标识，请登录或刷新页面后重试。")


def signed_in_owner(owner: Owner) -> Owner:
    if not owner.is_account:
        raise HTTPException(status_code=403, detail="该操作需要登录账号。")
    return owner
