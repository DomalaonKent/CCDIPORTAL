"""Financial Reports, Fee Settings, Notifications."""
import csv, io, uuid
from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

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
    p = {"a": start, "b": end}
    return {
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
        raise HTTPException(409, f"Dapat 100% ang total ng Prelim hanggang Final. Ngayon: {sum(pcts[1:])}%.")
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


@router.get("/notifications")
def notifications(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    where = ""
    if user.role == "student":
        where = """WHERE audience = 'all' OR EXISTS (SELECT 1 FROM students s JOIN accounts a ON a.student_id = s.id
                   WHERE s.user_id = :u AND a.balance > 0)"""
    return _rows(db, f"SELECT id, title, message, audience, created_at FROM notifications {where} ORDER BY created_at DESC LIMIT 50", u=user.id)


class Notice(BaseModel):
    title: str = Field(min_length=3, max_length=150)
    message: str = Field(min_length=3, max_length=2000)
    audience: str = Field(pattern="^(all|balance)$")


@router.post("/notifications", status_code=201)
def post_notice(b: Notice, db: Session = Depends(get_db), user: User = Depends(staff)):
    db.execute(text("INSERT INTO notifications (title, message, audience, created_by) VALUES (:t, :m, :a, :u)"),
               {"t": b.title.strip(), "m": b.message.strip(), "a": b.audience, "u": user.id})
    db.commit()
    return {"ok": True}


@router.delete("/notifications/{nid}")
def delete_notice(nid: int, db: Session = Depends(get_db), _: User = Depends(staff)):
    db.execute(text("DELETE FROM notifications WHERE id = :i"), {"i": nid})
    db.commit()
    return {"ok": True}