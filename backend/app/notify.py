"""Abiso para sa mismong user: isang row sa user_notifications (lumalabas sa Student > Notifications)
at, kung may email, isang magandang HTML email (may resibo/detalye) gamit ang send_mail.

Paano gamitin sa isang route:

    notify_student(db, student_id, "payment_approved", "Payment approved", "...", link="/student/transactions", tasks=tasks)
    db.commit()

Ang row ay nasa parehong transaction ng action (kung na-rollback ang action, wala ring abiso).
Ang email ay ipinapadala sa background (BackgroundTasks) para hindi maghintay ang user.
Kapag may ref_key, isang beses lang magagawa ang abiso (panlaban sa doble, hal. sa reminder job).
Ang detalye ng email (resibo, due date, atbp.) ay kusang kinukuha base sa ref_key.
"""
import logging
from dataclasses import dataclass

from fastapi import BackgroundTasks
from sqlalchemy import text
from sqlalchemy.orm import Session

from .db import SessionLocal
from .email_templates import build_email
from .mailer import send_mail

log = logging.getLogger("ccdi.notify")


@dataclass
class Pending:
    """Email na ipapadala pagkatapos ma-commit ang transaction."""
    notification_id: int | None
    to: str
    subject: str
    body: str
    html: str | None = None


def deliver(p: Pending) -> bool:
    """Magpadala ng email at itala sa row kung nagawa. Hindi kailanman nagra-raise."""
    try:
        ok = send_mail(p.to, p.subject, p.body, p.html)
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


# ---------------------------------------------------------------- detalye ng email (resibo, due date)
def _method(v) -> str | None:
    if not v:
        return None
    k = str(v).strip().lower()
    return {"gcash": "GCash", "maya": "Maya", "paymaya": "Maya", "bank_transfer": "Bank Transfer", "bank": "Bank Transfer",
            "cash": "Cash", "online": "Online Payment"}.get(k, k.replace("_", " ").title())


def _payment_rows(db: Session, approved: bool, tx_id: int) -> list[tuple[str, str]]:
    r = db.execute(text("""SELECT t.or_number, t.amount, t.meta, t.payment_channel::text AS channel,
              to_char(t.paid_at AT TIME ZONE 'Asia/Manila', 'Mon DD, YYYY HH12:MI AM') AS paid, a.balance AS remaining
         FROM transactions t LEFT JOIN accounts a ON a.id = t.account_id WHERE t.id = :i"""), {"i": tx_id}).mappings().first()
    if not r:
        return []
    meta = r["meta"] or {}
    terms = ", ".join(e["term_name"] for e in (meta.get("allocation") or []) if e.get("term_name")) or meta.get("selected_term_name")
    ref = meta.get("student_reference") or meta.get("bank_reference")
    if not approved:
        return [("Payment Term", terms), ("Amount", peso(r["amount"])), ("Reference No.", ref)]
    return [("Official Receipt No.", r["or_number"]), ("Amount Paid", peso(r["amount"])), ("Date Paid", r["paid"]),
            ("Payment Term", terms), ("Payment Method", _method(meta.get("method") or r["channel"])), ("Reference No.", ref),
            ("Approved By", meta.get("approved_by")), ("Remaining Balance", peso(r["remaining"]))]


def _term_rows(db: Session, term_id: int) -> list[tuple[str, str]]:
    r = db.execute(text("SELECT term_name, balance, due_date FROM student_payment_terms WHERE id = :i"), {"i": term_id}).mappings().first()
    if not r:
        return []
    due = f"{r['due_date']:%B %d, %Y}" if r["due_date"] else None
    return [("Payment Term", r["term_name"]), ("Amount Due", peso(r["balance"])), ("Due Date", due)]


def _details(db: Session, ref_key: str | None) -> list[tuple[str, str]]:
    """Detalye para sa kahon ng email. Hindi kailanman sisira sa transaction ng action (savepoint)."""
    if not ref_key:
        return []
    typ, _, rest = ref_key.partition(":")
    try:
        with db.begin_nested():
            if typ in ("payment-approved", "payment-rejected"):
                return _payment_rows(db, typ == "payment-approved", int(rest))
            if typ in ("due-soon", "overdue"):
                return _term_rows(db, int(rest.split(":")[0]))
    except Exception:
        log.exception("Could not load email details for %s", ref_key)
    return []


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
        who = db.execute(text("SELECT email, first_name, last_name FROM v_user_directory WHERE user_id = :u"),
                         {"u": user_id}).mappings().first()
        if who and who["email"]:
            name = " ".join(x for x in (who["first_name"], who["last_name"]) if x) or "there"
            body, html = build_email(kind=kind, name=name, message=message, details=_details(db, ref_key), link=link)
            _dispatch(Pending(nid, who["email"], title, body, html), tasks, outbox)
    return True


def notify_student(db: Session, student_id: int, kind: str, title: str, message: str, **kw) -> bool:
    uid = db.execute(text("SELECT user_id FROM students WHERE id = :s"), {"s": student_id}).scalar()
    return notify_user(db, uid, kind, title, message, **kw) if uid else False


def email_only(to: str, first_name: str, subject: str, message: str, tasks: BackgroundTasks | None = None) -> None:
    """Para sa walang account pa (hal. applicant na pina-revise o na-reject ang registration)."""
    body, html = build_email(kind="registration_update", name=first_name or "there", message=message, link="/")
    _dispatch(Pending(None, to, subject, body, html), tasks, None)


def peso(v) -> str:
    return f"₱{float(v or 0):,.2f}"