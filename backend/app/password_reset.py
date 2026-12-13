import hashlib
import re
import secrets
import time
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import BigInteger, CHAR, DateTime, ForeignKey, delete, func, select, text
from sqlalchemy.orm import Mapped, Session, mapped_column

from .config import settings
from .db import Base, get_db
from .email_templates import build_email
from .mailer import send_mail
from .models import User
from .security import hash_password

router = APIRouter(prefix="/api/auth", tags=["password-reset"])

GENERIC_MESSAGE = "If an account with that email exists, a password reset link has been sent."
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    token_hash: Mapped[str] = mapped_column(CHAR(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


# --- simpleng rate limit: 3 request bawat email+IP kada 15 minuto -------------------
_HITS: dict[str, list[float]] = {}
MAX_REQUESTS, WINDOW = 3, 15 * 60


def _limit(request: Request, email: str) -> None:
    ip = request.client.host if request.client else "?"
    key = f"{email.lower()}|{ip}"
    now = time.time()
    hits = [t for t in _HITS.get(key, []) if now - t < WINDOW]
    if len(hits) >= MAX_REQUESTS:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many requests. Please try again later.")
    hits.append(now)
    _HITS[key] = hits


class ForgotIn(BaseModel):
    email: str = Field(min_length=3, max_length=255)


class ResetIn(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    token: str = Field(min_length=10, max_length=200)
    password: str = Field(min_length=8, max_length=72)
    password_confirmation: str


def _field_error(field: str, message: str) -> HTTPException:
    return HTTPException(
        status.HTTP_422_UNPROCESSABLE_ENTITY,
        detail=[{"loc": ["body", field], "msg": message, "type": "value_error"}],
    )


@router.post("/forgot-password")
def forgot_password(body: ForgotIn, request: Request, tasks: BackgroundTasks, db: Session = Depends(get_db)):
    email = body.email.strip()
    if not EMAIL_RE.match(email):
        raise _field_error("email", "Enter a valid email address.")
    _limit(request, email)

    user = db.scalar(select(User).where(User.email == email))
    if user and user.is_active:
        # isang aktibong link lang bawat user
        db.execute(delete(PasswordResetToken).where(PasswordResetToken.user_id == user.id))
        token = secrets.token_urlsafe(32)
        db.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=_hash(token),
                expires_at=datetime.now(timezone.utc) + timedelta(minutes=settings.RESET_TOKEN_MINUTES),
            )
        )
        db.commit()

        link = f"{settings.FRONTEND_URL.rstrip('/')}/reset-password?token={token}&email={user.email}"
        who = db.execute(text("SELECT first_name, last_name FROM v_user_directory WHERE user_id = :u"), {"u": user.id}).mappings().first()
        name = " ".join(x for x in ((who or {}).get("first_name"), (who or {}).get("last_name")) if x) or "there"
        body_text, body_html = build_email(
            kind="password_reset", name=name, link=link, button="Reset My Password",
            message="We received a request to reset the password of your CCDI Portal account. "
                    "Click the button below to choose a new password.",
            details=[("Link valid for", f"{settings.RESET_TOKEN_MINUTES} minutes")])
        tasks.add_task(send_mail, user.email, "Reset your CCDI Portal password", body_text, body_html)

    # Pareho palagi ang sagot, para hindi mahulaan kung may account ang email
    return {"message": GENERIC_MESSAGE}


@router.post("/reset-password")
def reset_password(body: ResetIn, db: Session = Depends(get_db)):
    if body.password != body.password_confirmation:
        raise _field_error("password_confirmation", "The password confirmation does not match.")

    invalid = HTTPException(status.HTTP_400_BAD_REQUEST, "This password reset link is invalid or has expired.")
    user = db.scalar(select(User).where(User.email == body.email.strip()))
    if not user or not user.is_active:
        raise invalid

    rec = db.scalar(
        select(PasswordResetToken).where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.token_hash == _hash(body.token),
            PasswordResetToken.used_at.is_(None),
            PasswordResetToken.expires_at > datetime.now(timezone.utc),
        )
    )
    if not rec:
        raise invalid

    user.password_hash = hash_password(body.password)
    user.must_change_password = False
    db.execute(delete(PasswordResetToken).where(PasswordResetToken.user_id == user.id))
    db.commit()
    return {"ok": True}