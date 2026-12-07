"""The signed-in user the Next.js server acts for (decision D-32, docs/multi-user.md).

`X-User-Id` / `X-User-Role` are trusted only because InternalTokenMiddleware already proved the request came
from the Next.js server. They are read nowhere else.
"""

import re
from dataclasses import dataclass
from typing import Literal

from app.exception.errors import UnauthorizedError

ROLE_ADMIN = "admin"
ROLE_USER = "user"
_SAFE_USER_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")

Role = Literal["admin", "user"]


@dataclass(frozen=True)
class Caller:
    user_id: str
    role: Role

    @property
    def is_admin(self) -> bool:
        return self.role == ROLE_ADMIN


def caller_from_headers(user_id: str | None, role: str | None) -> Caller:
    """A missing role means the least privilege (`user`). A malformed id or an unknown role is refused."""
    if not user_id or not _SAFE_USER_ID.match(user_id):
        raise UnauthorizedError("A signed-in user is required.")
    if not role:
        return Caller(user_id=user_id, role=ROLE_USER)
    if role == ROLE_ADMIN:
        return Caller(user_id=user_id, role=ROLE_ADMIN)
    if role == ROLE_USER:
        return Caller(user_id=user_id, role=ROLE_USER)
    raise UnauthorizedError("A signed-in user is required.")
