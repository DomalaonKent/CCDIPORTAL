"""Automatic na paalala sa due date (kapalit ng PaymentReminder / CheckOverduePayments ng lumang system).

- Malapit na ang due date  : REMINDER_DAYS_BEFORE araw bago (at sa mismong araw) -> isang abiso bawat term at due date.
- Lagpas na sa due date    : isang abiso agad, tapos uulit kada REMINDER_OVERDUE_REPEAT_DAYS araw.
- Bawat abiso = row sa Student > Notifications + email. Hindi nagdodoble (ref_key).
- Tumatakbo sa background tuwing REMINDER_INTERVAL_MINUTES (nagpapadala lang mula REMINDER_HOUR, oras sa Manila),
  at puwede ring i-run nang manu-mano: POST /api/accounting/reminders/run  o  `python -m app.reminders` sa backend folder.
"""
import asyncio
import logging
from datetime import date

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from . import announce_mail
from .accounting import staff
from .config import settings
from .db import SessionLocal, get_db
from .manage import OVERDUE
from .models import User
from .notify import Pending, deliver, notify_user, peso

log = logging.getLogger("ccdi.reminders")
router = APIRouter(prefix="/api/accounting", tags=["reminders"])

LOCK_KEY = 7002

DUE = """SELECT t.id AS term_id, t.term_name, t.balance, t.due_date, s.id AS student_id, s.user_id
 FROM student_payment_terms t
 JOIN student_assessments sa ON sa.id = t.assessment_id AND sa.status = 'active'
 JOIN students s ON s.id = sa.student_id AND s.deleted_at IS NULL AND s.status = 'active'
 JOIN users u ON u.id = s.user_id AND u.is_active
 WHERE t.balance > 0 AND t.due_date IS NOT NULL AND t.due_date <= CAST(:limit AS date)
 ORDER BY t.due_date, t.id"""


def _when(days: int, due: date) -> str:
    if days == 0:
        return "today"
    if days == 1:
        return "tomorrow"
    return f"in {days} days ({due:%b %d, %Y})"


def run(db: Session, force: bool = False) -> dict:
    """Gumawa ng mga abiso. force=True: huwag pansinin ang REMINDER_HOUR (para sa manual na pindot)."""
    # Iisang transaction ang buong takbo; hawak ng advisory lock hanggang commit kaya hindi magsasabay ang dalawang worker.
    if not db.execute(text("SELECT pg_try_advisory_xact_lock(:k)"), {"k": LOCK_KEY}).scalar():
        return {"skipped": "another run is in progress", "due_soon": 0, "overdue": 0}
    now = db.execute(text("SELECT (now() AT TIME ZONE 'Asia/Manila')::date AS d, extract(hour FROM now() AT TIME ZONE 'Asia/Manila')::int AS h")).mappings().one()
    today: date = now["d"]
    if not force and now["h"] < settings.REMINDER_HOUR:
        db.rollback()
        return {"skipped": f"waiting for {settings.REMINDER_HOUR}:00", "due_soon": 0, "overdue": 0}

    db.execute(text(OVERDUE))  # i-update ang status ng mga term na lampas na (pending -> overdue)
    limit = db.execute(text("SELECT CAST(:t AS date) + :n"), {"t": today, "n": settings.REMINDER_DAYS_BEFORE}).scalar()
    outbox: list[Pending] = []
    soon = late = 0
    repeat = max(1, settings.REMINDER_OVERDUE_REPEAT_DAYS)
    for r in db.execute(text(DUE), {"limit": limit}).mappings().all():
        due: date = r["due_date"]
        if due >= today:
            days = (due - today).days
            made = notify_user(
                db, r["user_id"], "payment_due_soon", f"{r['term_name']} payment is due {_when(days, due)}",
                f"Your {r['term_name']} payment of {peso(r['balance'])} is due {_when(days, due)}. "
                "Please pay on or before the due date to avoid being marked overdue.",
                link="/student/payment", ref_key=f"due-soon:{r['term_id']}:{due.isoformat()}", outbox=outbox)
            soon += made
        else:
            over = (today - due).days
            made = notify_user(
                db, r["user_id"], "payment_overdue", f"{r['term_name']} payment is overdue",
                f"Your {r['term_name']} payment of {peso(r['balance'])} was due on {due:%b %d, %Y} "
                f"({over} day{'s' if over != 1 else ''} ago). Please settle it as soon as possible, "
                "or visit the accounting office if you already paid.",
                link="/student/payment", ref_key=f"overdue:{r['term_id']}:{due.isoformat()}:{over // repeat}", outbox=outbox)
            late += made
    db.commit()  # dito mare-release ang lock
    for p in outbox:  # email pagkatapos ng commit
        deliver(p)
    return {"due_soon": soon, "overdue": late, "emails_attempted": len(outbox)}


def run_job(force: bool = False) -> dict:
    with SessionLocal() as db:
        return run(db, force)


@router.post("/reminders/run")
def run_now(db: Session = Depends(get_db), _: User = Depends(staff)):
    """Manual na pindot: magpadala ng paalala ngayon (hindi dodoblehin ang mga naipadala na)."""
    return run(db, force=True)


async def reminder_loop() -> None:
    """Background loop na sinisimulan ng main.py kapag REMINDERS_ENABLED."""
    await asyncio.sleep(20)  # hayaan munang mag-boot ang app
    while True:
        try:
            res = await asyncio.to_thread(run_job)
            await asyncio.to_thread(announce_mail.sweep)  # email ng mga naka-schedule na announcement na nagsimula na
            if res.get("due_soon") or res.get("overdue"):
                log.info("Reminders sent: %s", res)
        except asyncio.CancelledError:
            raise
        except Exception:
            log.exception("Reminder job failed")
        await asyncio.sleep(max(1, settings.REMINDER_INTERVAL_MINUTES) * 60)


if __name__ == "__main__":  # python -m app.reminders
    print(run_job(force=True))