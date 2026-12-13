"""Financial Reports, Fee Settings, Notifications."""
import csv, io, uuid
from datetime import date
from decimal import Decimal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Response
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import text
from sqlalchemy.orm import Session

from . import announce_mail
from .accounting import only, staff
from .db import get_db
from .deps import get_current_user
from .models import User

router = APIRouter(prefix="/api", tags=["office"])
assessor = only("Accounting Staff")

PAID = """FROM transactions t JOIN students s ON s.id = t.student_id
 WHERE t.kind = 'payment' AND t.status = 'paid'
 AND (coalesce(t.paid_at, t.created_at) AT TIME ZONE 'Asia/Manila')::date BETWEEN :a AND :b"""
DAY = "(coalesce(t.paid_at, t.created_at) AT TIME ZONE 'Asia/Manila')::date"


def _rows(db: Session, sql: str, **p):
    return [{k: float(v) if isinstance(v, Decimal) else v for k, v in r.items()}
            for r in db.execute(text(sql), p).mappings()]


@router.get("/accounting/reports")
def reports(start: date, end: date, db: Session = Depends(get_db), _: User = Depends(staff)):
    from .pdfs import aging, by_cashier, by_course, by_year_level, collectibles, scholars  # iwas circular import
    p = {"a": start, "b": end}
    aging_rows, aging_totals = aging(db)
    col = collectibles(db)
    sch: dict[str, dict] = {}
    for r in scholars(db):
        g = sch.setdefault(r["scholarship"], {"label": r["scholarship"], "n": 0, "amount": 0.0})
        g["n"] += 1
        g["amount"] += float(r["discount_amount"])
    return {
        "by_course": [{k: float(v) if isinstance(v, Decimal) else v for k, v in r.items()} for r in by_course(db, start, end)],
        "collectibles": {"n": len(col), "balance": sum(float(r["balance"]) for r in col),
                         "overdue": sum(float(r["overdue"]) for r in col),
                         "top": [{"student_number": r["student_number"], "name": r["name"], "course": r["course"],
                                  "balance": float(r["balance"]), "overdue": float(r["overdue"]),
                                  "next_due": r["next_due"].isoformat() if r["next_due"] else None}
                                 for r in sorted(col, key=lambda r: (-float(r["overdue"]), -float(r["balance"])))[:10]]},
        "scholars": sorted(sch.values(), key=lambda g: -g["amount"]),
        "by_year_level": [{k: float(v) if isinstance(v, Decimal) else v for k, v in r.items()} for r in by_year_level(db, start, end)],
        "by_cashier": [{**{k: float(v) if isinstance(v, Decimal) else v for k, v in r.items()}, "day": r["day"].isoformat()} for r in by_cashier(db, start, end)],
        "aging": {"buckets": {k: round(v, 2) for k, v in aging_totals.items()}, "students": len(aging_rows),
                  "top": [{"student_number": r["student_number"], "name": r["name"], "course": r["course"],
                           **{k: float(r[k]) for k in ("current", "d30", "d60", "d90", "total")}} for r in aging_rows[:10]]},
        "total": _rows(db, f"SELECT coalesce(sum(t.amount),0) AS amount, count(*) AS n {PAID}", **p)[0],
        "by_channel": _rows(db, f"SELECT coalesce(t.payment_channel,'other') AS label, count(*) AS n, sum(t.amount) AS amount {PAID} GROUP BY 1 ORDER BY 1", **p),
        "by_day": _rows(db, f"SELECT {DAY} AS label, count(*) AS n, sum(t.amount) AS amount {PAID} GROUP BY 1 ORDER BY 1", **p),
        "outstanding": _rows(db, """SELECT coalesce(c.code,'-') AS label, count(*) AS n, sum(a.balance) AS amount
            FROM accounts a JOIN students s ON s.id = a.student_id LEFT JOIN courses c ON c.id = s.course_id
            WHERE a.balance > 0 AND s.deleted_at IS NULL GROUP BY 1 ORDER BY 1"""),
    }


@router.get("/accounting/reports.csv")
def reports_csv(start: date, end: date, db: Session = Depends(get_db), _: User = Depends(staff)):
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["Date", "OR No.", "Student No.", "Name", "Method", "Amount"])
    safe = lambda v: "'" + v if isinstance(v, str) and v[:1] in ("=", "+", "-", "@") else v
    for r in db.execute(text(f"""SELECT {DAY}, t.or_number, s.student_number, s.last_name || ', ' || s.first_name,
            t.payment_channel, t.amount {PAID} ORDER BY 1, t.id"""), {"a": start, "b": end}):
        w.writerow([safe(v) for v in r])
    return Response("\ufeff" + out.getvalue(), media_type="text/csv")


@router.get("/accounting/fees")
def fees(db: Session = Depends(get_db), _: User = Depends(staff)):
    return _rows(db, "SELECT id, name, category, amount FROM fee_settings WHERE is_active ORDER BY sort_order, id")


class Fee(BaseModel):
    id: int
    amount: Decimal = Field(ge=0, le=1_000_000, decimal_places=2)


@router.put("/accounting/fees")
def save_fees(items: list[Fee], db: Session = Depends(get_db), _: User = Depends(assessor)):
    for f in items:
        db.execute(text("UPDATE fee_settings SET amount = :m WHERE id = :i"), {"m": f.amount, "i": f.id})
    pcts = db.execute(text("SELECT amount FROM fee_settings WHERE category = 'term' AND is_active ORDER BY sort_order, id")).scalars().all()
    if sum(pcts[1:]) != 100:  # ang una (Upon Registration) ay misc fees, hindi percentage
        db.rollback()
        raise HTTPException(409, f"Prelim to Final must add up to 100%. Currently: {sum(pcts[1:])}%.")
    db.commit()
    return {"ok": True}


class NewFee(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    amount: Decimal = Field(ge=0, le=1_000_000, decimal_places=2)


@router.post("/accounting/fees", status_code=201)
def add_fee(b: NewFee, db: Session = Depends(get_db), _: User = Depends(assessor)):
    db.execute(text("INSERT INTO fee_settings (code, name, category, amount, sort_order) VALUES (:c, :n, 'other', :m, 25)"),
               {"c": f"fee_{uuid.uuid4().hex[:10]}", "n": b.name.strip(), "m": b.amount})
    db.commit()
    return {"ok": True}


@router.delete("/accounting/fees/{fid}")
def remove_fee(fid: int, db: Session = Depends(get_db), _: User = Depends(assessor)):
    db.execute(text("UPDATE fee_settings SET is_active = FALSE WHERE id = :i AND category IN ('miscellaneous','other')"), {"i": fid})
    db.commit()
    return {"ok": True}


TODAY = "(now() AT TIME ZONE 'Asia/Manila')::date"
NOTE_COLS = """n.id, n.title, n.message, n.type, n.status, n.balance_filter, n.course_filter, n.year_level_filter,
 n.start_date, n.end_date, n.created_at, n.updated_at"""
# draft = hindi pa nakikita ng students | scheduled = hindi pa start | expired = lampas na sa end date
STATE = f"""CASE WHEN n.status = 'draft' THEN 'draft'
 WHEN n.start_date > {TODAY} THEN 'scheduled'
 WHEN n.end_date < {TODAY} THEN 'expired' ELSE 'active' END"""


@router.get("/notifications")
def notifications(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Para sa students: ang mga naka-publish, nasa tamang petsa, at para sa course/year/balance nila."""
    if user.role != "student":
        return _rows(db, f"""SELECT n.id, n.title, n.message, n.audience, n.type, n.created_at FROM notifications n
            WHERE n.status = 'published' ORDER BY n.created_at DESC LIMIT 50""")
    return _rows(db, f"""SELECT n.id, n.title, n.message, n.audience, n.type, n.start_date, n.end_date, n.created_at
        FROM notifications n
        JOIN students s ON s.user_id = :u JOIN accounts a ON a.student_id = s.id
        LEFT JOIN courses c ON c.id = s.course_id
        WHERE n.status = 'published'
          AND (n.start_date IS NULL OR n.start_date <= {TODAY}) AND (n.end_date IS NULL OR n.end_date >= {TODAY})
          AND (n.course_filter IS NULL OR c.code = ANY(n.course_filter))
          AND (n.year_level_filter IS NULL OR s.year_level = ANY(n.year_level_filter))
          AND (n.balance_filter = 'any'
               OR (n.balance_filter = 'with_balance' AND a.balance > 0)
               OR (n.balance_filter = 'overdue' AND EXISTS (SELECT 1 FROM student_payment_terms t
                    JOIN student_assessments sa ON sa.id = t.assessment_id
                    WHERE sa.student_id = s.id AND sa.status = 'active' AND t.balance > 0 AND t.due_date < {TODAY})))
        ORDER BY n.created_at DESC LIMIT 50""", u=user.id)


@router.get("/accounting/notifications")
def staff_notifications(db: Session = Depends(get_db), _: User = Depends(staff)):
    rows = _rows(db, f"SELECT {NOTE_COLS}, {STATE} AS state FROM notifications n ORDER BY n.created_at DESC, n.id DESC LIMIT 300")
    counts = {k: sum(1 for r in rows if r["state"] == k) for k in ("active", "scheduled", "draft", "expired")}
    counts["all"] = len(rows)
    counts["payment_due"] = sum(1 for r in rows if r["type"] == "payment_due")
    return {"items": rows, "counts": counts}


class NoticeIn(BaseModel):
    title: str = Field(min_length=3, max_length=150)
    message: str = Field(min_length=3, max_length=2000)
    type: str = Field("general", pattern="^(general|payment_due)$")
    balance_filter: str = Field("any", pattern="^(any|with_balance|overdue)$")
    course_filter: list[str] | None = None
    year_level_filter: list[int] | None = None
    start_date: date | None = None
    end_date: date | None = None
    publish: bool = False

    @field_validator("title")
    @classmethod
    def _exam_title(cls, v):
        return announce_mail.exam_title(v)

    @field_validator("year_level_filter")
    @classmethod
    def _years(cls, v):
        if v and any(y < 1 or y > 6 for y in v):
            raise ValueError("Year level must be from 1 to 6.")
        return v or None

    @field_validator("course_filter")
    @classmethod
    def _courses(cls, v):
        return [c.strip() for c in v if c.strip()] or None if v else None

    @model_validator(mode="after")
    def _dates(self):
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValueError("The end date must be on or after the start date.")
        return self


def _note_params(b: NoticeIn, user: User) -> dict:
    return {"t": b.title.strip(), "m": b.message.strip(), "ty": b.type, "bf": b.balance_filter,
            "cf": b.course_filter, "yf": b.year_level_filter, "sd": b.start_date, "ed": b.end_date,
            "st": "published" if b.publish else "draft", "au": "all" if b.balance_filter == "any" else "balance", "u": user.id}


@router.post("/accounting/notifications", status_code=201)
def create_notice(b: NoticeIn, tasks: BackgroundTasks, db: Session = Depends(get_db), user: User = Depends(staff)):
    nid = db.execute(text("""INSERT INTO notifications (title, message, type, balance_filter, course_filter, year_level_filter,
        start_date, end_date, status, audience, created_by)
        VALUES (:t, :m, :ty, :bf, CAST(:cf AS text[]), CAST(:yf AS smallint[]), :sd, :ed, :st, :au, :u) RETURNING id"""),
        _note_params(b, user)).scalar_one()
    db.commit()
    if b.publish:
        tasks.add_task(announce_mail.send_for, nid)  # email sa mga student na pasok sa filter
    return {"id": nid}


@router.put("/accounting/notifications/{nid}")
def update_notice(nid: int, b: NoticeIn, tasks: BackgroundTasks, db: Session = Depends(get_db), user: User = Depends(staff)):
    n = db.execute(text("""UPDATE notifications SET title=:t, message=:m, type=:ty, balance_filter=:bf,
        course_filter=CAST(:cf AS text[]), year_level_filter=CAST(:yf AS smallint[]), start_date=:sd, end_date=:ed,
        status=:st, audience=:au, updated_at=now() WHERE id=:i"""), {**_note_params(b, user), "i": nid}).rowcount
    if not n:
        raise HTTPException(404, "Notification not found.")
    db.commit()
    if b.publish:
        tasks.add_task(announce_mail.send_for, nid)
    return {"id": nid}


class Publish(BaseModel):
    published: bool


@router.post("/accounting/notifications/{nid}/publish")
def publish_notice(nid: int, b: Publish, tasks: BackgroundTasks, db: Session = Depends(get_db), _: User = Depends(staff)):
    n = db.execute(text("UPDATE notifications SET status=:s, updated_at=now() WHERE id=:i"),
                   {"s": "published" if b.published else "draft", "i": nid}).rowcount
    if not n:
        raise HTTPException(404, "Notification not found.")
    db.commit()
    if b.published:
        tasks.add_task(announce_mail.send_for, nid)
    return {"ok": True}


@router.delete("/accounting/notifications/{nid}")
def delete_notice(nid: int, db: Session = Depends(get_db), _: User = Depends(staff)):
    db.execute(text("DELETE FROM notifications WHERE id = :i"), {"i": nid})
    db.commit()
    return {"ok": True}