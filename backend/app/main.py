import asyncio
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from . import (accounting, archive, auth, catalog, ledger_ops, manage, my_notifications, office, pdfs, password_reset, paymongo,
               portal, registration, reminders, student_payments, users)
from .config import settings
from .db import engine
from .deps import require_roles


def ensure_tables() -> None:
    """Gumagawa ng mga table na kailangan ng code kung wala pa (ligtas i-run ulit)."""
    with engine.begin() as conn:
        conn.execute(text("""CREATE TABLE IF NOT EXISTS payment_proofs (
            path VARCHAR(500) PRIMARY KEY, content BYTEA NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())"""))
        conn.execute(text("""CREATE TABLE IF NOT EXISTS announcement_emails (
            notification_id BIGINT NOT NULL REFERENCES notifications (id) ON DELETE CASCADE,
            user_id         BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            sent_ok         BOOLEAN,
            created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
            PRIMARY KEY (notification_id, user_id))"""))
        conn.execute(text("""CREATE TABLE IF NOT EXISTS password_reset_tokens (
            id         BIGSERIAL PRIMARY KEY,
            user_id    BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            token_hash CHAR(64) NOT NULL UNIQUE,
            expires_at TIMESTAMPTZ NOT NULL,
            used_at    TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now())"""))


@asynccontextmanager
async def lifespan(_: FastAPI):
    ensure_tables()
    # Background job: paalala sa due date (tingnan ang reminders.py). I-off gamit ang REMINDERS_ENABLED=false sa .env
    task = asyncio.create_task(reminders.reminder_loop()) if settings.REMINDERS_ENABLED else None
    try:
        yield
    finally:
        if task:
            task.cancel()


app = FastAPI(title="CCDIPORTAL API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.CORS_ORIGINS.split(",")],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(paymongo.router)
app.include_router(registration.router)
app.include_router(password_reset.router)
app.include_router(portal.router)
app.include_router(my_notifications.router)
app.include_router(student_payments.router)
app.include_router(student_payments.accounting_router, dependencies=[Depends(accounting.payment_guard)])
app.include_router(accounting.router)
app.include_router(office.router)
app.include_router(catalog.router)
app.include_router(pdfs.router)
app.include_router(manage.router)
app.include_router(reminders.router)
app.include_router(ledger_ops.router)
app.include_router(archive.router)
app.include_router(users.router)


# --- Role guard demos (palitan ng totoong routers mamaya) ---
@app.get("/api/admin/ping", dependencies=[Depends(require_roles("administrator"))])
def admin_ping():
    return {"ok": "administrator only"}


@app.get("/api/accounting/ping", dependencies=[Depends(require_roles("administrator", "accounting"))])
def accounting_ping():
    return {"ok": "administrator or accounting"}


@app.get("/api/health")
def health():
    return {"status": "ok"}