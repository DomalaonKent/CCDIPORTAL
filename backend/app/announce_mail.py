"""Email para sa announcements ng accounting (hal. "Midterm Exams"): kapag na-publish at active na,
makakatanggap ng email ang bawat student na pasok sa course/year/balance filter, kasabay ng nasa Notifications nila.

- Isang email lang bawat student bawat announcement (announcement_emails ang panlaban sa doble).
- Tinatawag ito ng office.py pagka-publish, at ng reminders.py para sa mga naka-schedule na (start_date) na magsisimula na.
"""
import logging
import re

from sqlalchemy import text

from .db import SessionLocal
from .email_templates import build_email
from .mailer import mail_enabled, send_mail
from .notify import peso

log = logging.getLogger("ccdi.announce")

TODAY = "(now() AT TIME ZONE 'Asia/Manila')::date"

# Kapareho ng filter sa office.notifications (kung ano ang nakikita ng student sa portal niya).
CLAIM = f"""
INSERT INTO announcement_emails (notification_id, user_id)
SELECT n.id, s.user_id
  FROM notifications n
  JOIN students s ON s.deleted_at IS NULL AND s.status = 'active'
  JOIN users u ON u.id = s.user_id AND u.is_active
  JOIN accounts a ON a.student_id = s.id
  LEFT JOIN courses c ON c.id = s.course_id
 WHERE n.status = 'published'
   AND {{scope}}
   AND (n.start_date IS NULL OR n.start_date <= {TODAY}) AND (n.end_date IS NULL OR n.end_date >= {TODAY})
   AND (n.course_filter IS NULL OR c.code = ANY(n.course_filter))
   AND (n.year_level_filter IS NULL OR s.year_level = ANY(n.year_level_filter))
   AND (n.balance_filter = 'any'
        OR (n.balance_filter = 'with_balance' AND a.balance > 0)
        OR (n.balance_filter = 'overdue' AND EXISTS (SELECT 1 FROM student_payment_terms t
             JOIN student_assessments sa ON sa.id = t.assessment_id
             WHERE sa.student_id = s.id AND sa.status = 'active' AND t.balance > 0 AND t.due_date < {TODAY})))
ON CONFLICT DO NOTHING
RETURNING notification_id, user_id
"""

# --- Exam term: kung ang title/mensahe ay tungkol sa Prelim, Pre-finals, Midterm o Finals, personal ang email:
# ilalabas ang mismong balance at due date ng student para sa term na iyon.
_PAY = ("You can pay at the cashier's office or online through the Make Payment page of the portal. "
        "If you have already paid, you may disregard this notice.")
TERMS = [  # (regex sa title/mensahe, pattern ng term_name sa database, eyebrow, subline, label, karaniwang mensahe)
    (r"\bpre[\s-]?finals?\b", "%pre%final%", "PRE-FINALS EXAMINATION", "The Pre-finals examination period is coming up.", "Pre-finals",
     "The Pre-finals examination period is coming up. Please settle your balance at the cashier's office or through the Make Payment "
     "page of the portal before the examination week, so you can take your exams without interruption."),
    (r"\bprelims?\b", "prelim%", "PRELIM EXAMINATION", "The Prelim examination period is coming up.", "Prelim",
     "The Prelim examination period is coming up. Please settle your Prelim payment at the cashier's office or through the Make Payment "
     "page of the portal before the examination week, so you can take your exams without interruption."),
    (r"\bmid[\s-]?terms?\b", "midterm%", "MIDTERM EXAMINATION", "The Midterm examination period is coming up.", "Midterm",
     "The Midterm examination period is coming up. Please settle your Midterm payment at the cashier's office or through the Make Payment "
     "page of the portal before the examination week, so you can take your exams without interruption."),
    (r"\bfinals?\b", "final%", "FINAL EXAMINATION", "The Finals examination period is near.", "Finals",
     "The Finals examination period is near. Please settle your remaining balance at the cashier's office or through the Make Payment "
     "page of the portal before the examination week, so you can take your exams without interruption."),
]


def _term_of(title: str, message: str):
    blob = f"{title} {message}".lower()
    return next((t for t in TERMS if re.search(t[0], blob)), None)


def _term_balance(db, user_id: int, like: str):
    return db.execute(text("""SELECT t.term_name, t.balance, t.due_date FROM student_payment_terms t
         JOIN student_assessments sa ON sa.id = t.assessment_id AND sa.status = 'active'
         JOIN students s ON s.id = sa.student_id
        WHERE s.user_id = :u AND t.term_name ILIKE :p ORDER BY t.due_date NULLS LAST, t.id LIMIT 1"""),
        {"u": user_id, "p": like}).mappings().first()


def _build(db, u, n):
    """Gawin ang (text, html) ng email para sa isang student at isang announcement."""
    name = " ".join(x for x in (u.first_name, u.last_name) if x) or "there"
    details = [("Valid from", f"{n.start_date:%B %d, %Y}" if n.start_date else None),
               ("Valid until", f"{n.end_date:%B %d, %Y}" if n.end_date else None)]
    due = n.type == "payment_due"  # payment reminder = pula, general announcement = asul
    kw: dict = {}
    message = n.message.strip()
    term = _term_of(n.title, n.message)
    if term:
        _, like, eyebrow, subline, label, standard = term
        kw.update(eyebrow=eyebrow, subline=subline, note=_PAY)
        # Kung maikli o test text lang ang isinulat ni accounting, ilagay muna ang karaniwang mensahe para laging may tunay na laman.
        if len(message) < 120 and standard[:40].lower() not in message.lower():
            message = f"{standard}\n\n{message}"
        try:
            row = _term_balance(db, u.user_id, like)
        except Exception:  # hindi dapat pigilan ang email kahit pumalya ang pagkuha ng balance
            db.rollback()
            log.exception("Could not load term balance for user %s", u.user_id)
            row = None
        if row and (row["balance"] or 0) > 0:
            kw.update(big=(f"Your {row['term_name']} balance", peso(row["balance"])),
                      big_sub=f"Due on {row['due_date']:%B %d, %Y}" if row["due_date"] else None)
        elif row:
            details.insert(0, (f"Your {row['term_name']} payment", "Paid - thank you!"))
    return build_email(kind="payment_due_soon" if due else "announcement", name=name, message=message, details=details,
                       headline=n.title, box="Schedule", link="/student/payment" if due else "/student/notifications", **kw)


BY_ID = "n.id = :nid"
# Mga naka-schedule na nagsimula ngayon o kahapon (para hindi ma-email ang lahat ng luma pagka-deploy).
SWEEP = f"n.start_date BETWEEN {TODAY} - 1 AND {TODAY}"


def _run(scope: str, nid: int | None) -> dict:
    if not mail_enabled():
        return {"skipped": "email is not configured", "sent": 0, "failed": 0}
    with SessionLocal() as db:
        # Kunin muna ang karapatang mag-email (claim) at i-commit agad, para hindi magdoble kahit sabay ang dalawang takbo.
        claimed = db.execute(text(CLAIM.replace("{scope}", scope)), {"nid": nid}).all()
        db.commit()
        if not claimed:
            return {"sent": 0, "failed": 0}
        ids = [c.notification_id for c in claimed]
        notes = {r.id: r for r in db.execute(
            text("SELECT id, title, message, type, start_date, end_date FROM notifications WHERE id = ANY(:i)"), {"i": ids}).all()}
        users = {r.user_id: r for r in db.execute(
            text("SELECT user_id, email, first_name, last_name FROM v_user_directory WHERE user_id = ANY(:u)"),
            {"u": [c.user_id for c in claimed]}).all()}
        sent = failed = 0
        for c in claimed:
            u, n = users.get(c.user_id), notes.get(c.notification_id)
            ok = False
            if u and u.email and n:
                body, html = _build(db, u, n)
                ok = send_mail(u.email, n.title, body, html)
            sent += ok
            failed += not ok
            db.execute(text("UPDATE announcement_emails SET sent_ok = :ok WHERE notification_id = :n AND user_id = :u"),
                       {"ok": bool(ok), "n": c.notification_id, "u": c.user_id})
            db.commit()
        return {"sent": sent, "failed": failed}


def send_for(nid: int) -> dict:
    """Tawagin pagka-publish ng isang announcement (ligtas i-run ulit: walang doble)."""
    try:
        res = _run(BY_ID, nid)
        log.info("Announcement %s emails: %s", nid, res)
        return res
    except Exception:
        log.exception("Announcement emails failed for %s", nid)
        return {"sent": 0, "failed": 0}


def sweep() -> dict:
    """Para sa mga naka-schedule na announcement na nagsimula na (tinatawag ng reminder loop)."""
    try:
        return _run(SWEEP, None)
    except Exception:
        log.exception("Announcement sweep failed")
        return {"sent": 0, "failed": 0}