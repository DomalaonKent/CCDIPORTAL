"""Email para sa announcements ng accounting (hal. "Midterm Exams"): kapag na-publish at active na,
makakatanggap ng email ang bawat student na pasok sa course/year/balance filter, kasabay ng nasa Notifications nila.

- Isang email lang bawat student bawat announcement (announcement_emails ang panlaban sa doble).
- Tinatawag ito ng office.py pagka-publish, at ng reminders.py para sa mga naka-schedule na (start_date) na magsisimula na.
"""
import logging

from sqlalchemy import text

from .db import SessionLocal
from .email_templates import build_email
from .mailer import mail_enabled, send_mail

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
                name = " ".join(x for x in (u.first_name, u.last_name) if x) or "there"
                details = [("From", f"{n.start_date:%B %d, %Y}" if n.start_date else None),
                           ("Until", f"{n.end_date:%B %d, %Y}" if n.end_date else None)]
                due = n.type == "payment_due"  # payment reminder = pula, general announcement = asul
                body, html = build_email(kind="payment_due_soon" if due else "announcement", name=name, message=n.message,
                                         details=details, headline=n.title, link="/student/payment" if due else "/student/notifications")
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