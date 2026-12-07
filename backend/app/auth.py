import time
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Form, HTTPException, Request, status
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .db import get_db
from .deps import get_current_user
from .models import User
from .security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])

REMEMBER_MINUTES = 60 * 24 * 7  # 7 days kapag naka-check ang "Remember me"

# Role na pinili sa login page -> role sa database
ROLE_MAP = {"admin": "administrator", "accounting": "accounting", "student": "student"}
ROLE_LABEL = {"admin": "Admin", "accounting": "Accounting", "student": "Student"}

# --- simpleng rate limit: 5 palpak na login bawat email+IP kada 60 segundo -------------
_FAILS: dict[str, list[float]] = {}
MAX_ATTEMPTS, WINDOW = 5, 60


def _key(request: Request, email: str) -> str:
    ip = request.client.host if request.client else "?"
    return f"{email.lower()}|{ip}"


def _check_limit(key: str) -> None:
    now = time.time()
    hits = [t for t in _FAILS.get(key, []) if now - t < WINDOW]
    _FAILS[key] = hits
    if len(hits) >= MAX_ATTEMPTS:
        wait = int(WINDOW - (now - hits[0])) + 1
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"Too many login attempts. Please try again in {wait} seconds.",
        )


def _fail(key: str, message: str) -> None:
    _FAILS.setdefault(key, []).append(time.time())
    raise HTTPException(status.HTTP_401_UNAUTHORIZED, message)


def user_out(u: User) -> dict:
    return {
        "id": u.id,
        "email": u.email,
        "role": u.role,
        "name": u.full_name,
        "must_change_password": u.must_change_password,
    }


@router.post("/login")
def login(
    request: Request,
    form: OAuth2PasswordRequestForm = Depends(),
    role: str | None = Form(None),  # admin | accounting | student (galing sa role selection)
    remember: bool = Form(False),
    db: Session = Depends(get_db),
):
    # form.username = email
    key = _key(request, form.username)
    _check_limit(key)

    user = db.scalar(select(User).where(User.email == form.username))
    if not user or not verify_password(form.password, user.password_hash):
        _fail(key, "These credentials do not match our records.")

    if role is not None:
        if role not in ROLE_MAP:
            _fail(key, "Please select a role before logging in.")
        if user.role != ROLE_MAP[role]:
            _fail(
                key,
                f"Invalid {ROLE_LABEL[role]} credentials. Please check your role selection "
                "or use the correct login portal.",
            )

    if not user.is_active:
        _fail(key, "Your account has been deactivated. Please contact the administrator.")

    _FAILS.pop(key, None)
    user.last_login_at = datetime.now(timezone.utc)
    db.commit()
    return {
        "access_token": create_access_token(user.id, user.role, REMEMBER_MINUTES if remember else None),
        "token_type": "bearer",
        "user": user_out(user),
    }


@router.get("/me")
def me(user: User = Depends(get_current_user)):
    return user_out(user)


class ChangePasswordIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=72)


@router.post("/change-password")
def change_password(
    body: ChangePasswordIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Current password is incorrect")
    if body.new_password == body.current_password:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "New password must be different")
    user.password_hash = hash_password(body.new_password)
    user.must_change_password = False
    db.commit()
    return {"ok": True}
