"""Abiso para sa mismong user: isang row sa user_notifications (lumalabas sa Student > Notifications)
at, kung may email, isang email gamit ang send_mail.

Paano gamitin sa isang route:

    notify_student(db, student_id, "payment_approved", "Payment approved", "...", link="/student/transactions", tasks=tasks)
    db.commit()

Ang row ay nasa parehong transaction ng action (kung na-rollback ang action, wala ring abiso).
Ang email ay ipinapadala sa background (BackgroundTasks) para hindi maghintay ang user sa SMTP.
Kapag may ref_key, isang beses lang magagawa ang abiso (panlaban sa doble, hal. sa reminder job).
"""
import logging
from dataclasses import dataclass

from fastapi import BackgroundTasks
from sqlalchemy import text
from sqlalchemy.orm import Session

from .config import settings
from .db import SessionLocal
from .mailer import send_mail

log = logging.getLogger("ccdi.notify")


@dataclass
class Pending:
    """Email na ipapadala pagkatapos ma-commit ang transaction."""
    notification_id: int | None
    to: str
    subject: str
    body: str


def _body(first_name: str, message: str, link: str | None) -> str:
    url = f"\n\nOpen the portal: {settings.FRONTEND_URL.rstrip('/')}{link}" if link else ""
    return f"Hello {first_name},\n\n{message}{url}\n\n- CCDI Account Portal"


def deliver(p: Pending) -> bool:
    """Magpadala ng email at itala sa row kung nagawa. Hindi kailanman nagra-raise."""
    try:
        ok = send_mail(p.to, p.subject, p.body)
        if ok and p.notification_id:
            with SessionLocal() as db:
                db.execute(text("UPDATE user_notifications SET emailed = TRUE WHERE id = :i"), {"i": p.notification_id})
                db.commit()
        return ok
    except Exception:
        log.exception("Could not deliver notification email to %s", p.to)
        return False


def _dispatch(p: Pending | None, tasks: BackgroundTasks | None, outbox: list[Pending] | None) -> None:
    if p is None:
        return
    if outbox is not None:
        outbox.append(p)
    elif tasks is not None:
        tasks.add_task(deliver, p)
    else:
        deliver(p)


def notify_user(db: Session, user_id: int, kind: str, title: str, message: str, *, link: str | None = None,
                ref_key: str | None = None, email: bool = True, tasks: BackgroundTasks | None = None,
                outbox: list[Pending] | None = None) -> bool:
    """Gumawa ng abiso para sa user. Ibinabalik ang False kung nagawa na ito dati (parehong ref_key)."""
    nid = db.execute(
        text("""INSERT INTO user_notifications (user_id, kind, title, message, link, ref_key)
                VALUES (:u, :k, :t, :m, :l, :r) ON CONFLICT (ref_key) DO NOTHING RETURNING id"""),
        {"u": user_id, "k": kind, "t": title[:150], "m": message, "l": link, "r": ref_key},
    ).scalar()
    if nid is None:
        return False
    if email:
        who = db.execute(text("SELECT email, coalesce(first_name, 'there') AS first_name FROM v_user_directory WHERE user_id = :u"),
                         {"u": user_id}).mappings().first()
        if who and who["email"]:
            _dispatch(Pending(nid, who["email"], title, _body(who["first_name"], message, link)), tasks, outbox)
    return True


def notify_student(db: Session, student_id: int, kind: str, title: str, message: str, **kw) -> bool:
    uid = db.execute(text("SELECT user_id FROM students WHERE id = :s"), {"s": student_id}).scalar()
    return notify_user(db, uid, kind, title, message, **kw) if uid else False


def email_only(to: str, first_name: str, subject: str, message: str, tasks: BackgroundTasks | None = None) -> None:
    """Para sa walang account pa (hal. applicant na pina-revise o na-reject ang registration)."""
    _dispatch(Pending(None, to, subject, _body(first_name or "there", message, None)), tasks, None)


def peso(v) -> str:
    return f"₱{float(v or 0):,.2f}"