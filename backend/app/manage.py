"""Due dates, cancel assessment, add/edit/drop student, lahat ng transactions."""
import secrets
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from .accounting import only, staff
from .archive import log_status
from .db import get_db
from .models import User
from .security import hash_password

router = APIRouter(prefix="/api/accounting", tags=["manage"])
assessor = only("Accounting Staff")

OVERDUE = """UPDATE student_payment_terms SET status = CASE WHEN due_date < CURRENT_DATE THEN 'overdue'::term_status ELSE 'pending'::term_status END
 WHERE balance > 0 AND status IN ('pending','overdue') AND due_date IS NOT NULL
 AND status <> CASE WHEN due_date < CURRENT_DATE THEN 'overdue'::term_status ELSE 'pending'::term_status END"""


@router.get("/due-dates")
def due_dates(db: Session = Depends(get_db), _: User = Depends(staff)):
    db.execute(text(OVERDUE))
    db.commit()
    return [dict(r) for r in db.execute(text("""SELECT f.name AS term_name, d.due_date FROM fee_settings f
        LEFT JOIN term_due_dates d ON d.term_name = f.name AND d.term_id = (SELECT id FROM academic_terms WHERE is_current)
        WHERE f.category = 'term' AND f.is_active ORDER BY f.sort_order""")).mappings()]


class Due(BaseModel):
    term_name: str
    due_date: date


@router.put("/due-dates")
def set_due(b: Due, db: Session = Depends(get_db), _: User = Depends(assessor)):
    term = db.execute(text("SELECT id FROM academic_terms WHERE is_current")).scalar()
    if not term:
        raise HTTPException(409, "There is no current semester set.")
    p = {"t": term, "n": b.term_name, "d": b.due_date}
    db.execute(text("""INSERT INTO term_due_dates VALUES (:t, :n, :d)
        ON CONFLICT (term_id, term_name) DO UPDATE SET due_date = :d"""), p)
    db.execute(text("""UPDATE student_payment_terms x SET due_date = :d FROM student_assessments a
        WHERE a.id = x.assessment_id AND a.term_id = :t AND a.status = 'active' AND x.term_name = :n"""), p)
    db.execute(text(OVERDUE))
    db.commit()
    return {"ok": True}


@router.post("/students/{sid}/cancel-assessment")
def cancel_assessment(sid: int, db: Session = Depends(get_db), _: User = Depends(assessor)):
    db.execute(text("SELECT id FROM accounts WHERE student_id = :i FOR UPDATE"), {"i": sid})
    aid = db.execute(text("SELECT id FROM student_assessments WHERE student_id=:i AND status='active' ORDER BY created_at DESC LIMIT 1"),
                     {"i": sid}).scalar()
    if not aid:
        raise HTTPException(404, "This student has no active assessment.")
    if db.execute(text("""SELECT 1 FROM transactions WHERE assessment_id=:a AND kind='payment'
            AND status IN ('paid','awaiting_proof','awaiting_approval')"""), {"a": aid}).first():
        raise HTTPException(409, "A payment or pending payment already exists, so this assessment can no longer be cancelled.")
    db.execute(text("UPDATE student_assessments SET status='cancelled' WHERE id=:a"), {"a": aid})
    db.execute(text("UPDATE transactions SET status='cancelled' WHERE assessment_id=:a AND kind='charge'"), {"a": aid})
    db.execute(text("UPDATE accounts SET balance=0 WHERE student_id=:i"), {"i": sid})
    db.commit()
    return {"ok": True}


@router.get("/courses")
def courses(db: Session = Depends(get_db), _: User = Depends(staff)):
    return [dict(r) for r in db.execute(text("SELECT id, code, name FROM courses WHERE is_active ORDER BY name")).mappings()]


class StudentIn(BaseModel):
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(min_length=1, max_length=100)
    email: EmailStr
    course_id: int
    year_level: int = Field(ge=1, le=6)
    status: str = Field("active", pattern="^(active|dropped|inactive|graduated|suspended)$")


@router.get("/students/{sid}/profile")
def profile(sid: int, db: Session = Depends(get_db), _: User = Depends(staff)):
    r = db.execute(text("""SELECT s.first_name, s.last_name, u.email, s.course_id, s.year_level, s.status::text AS status
        FROM students s JOIN users u ON u.id=s.user_id WHERE s.id=:i"""), {"i": sid}).mappings().first()
    if not r:
        raise HTTPException(404, "Student not found.")
    return dict(r)


def _email_free(db: Session, email: str, sid: int = 0):
    if db.execute(text("""SELECT 1 FROM users u WHERE u.email=:e AND NOT EXISTS
            (SELECT 1 FROM students s WHERE s.user_id=u.id AND s.id=:i)"""), {"e": email, "i": sid}).first():
        raise HTTPException(409, "An account with this email already exists.")


@router.post("/students", status_code=201)
def add_student(b: StudentIn, db: Session = Depends(get_db), user: User = Depends(assessor)):
    _email_free(db, b.email)
    year = date.today().year
    db.execute(text("SELECT pg_advisory_xact_lock(7001)"))  # iwas dobleng student number
    n = db.execute(text(r"SELECT coalesce(max(substring(student_number FROM '-(\d+)$')::int),0)+1 FROM students WHERE student_number LIKE :p"),
                   {"p": f"{year}-%"}).scalar()
    password = secrets.token_urlsafe(9)
    uid = db.execute(text("INSERT INTO users (email, password_hash, role, must_change_password) VALUES (:e,:h,'student',TRUE) RETURNING id"),
                     {"e": b.email, "h": hash_password(password)}).scalar()
    sid = db.execute(text("""INSERT INTO students (user_id, student_number, first_name, last_name, course_id, year_level, enrollment_date)
        VALUES (:u,:n,:f,:l,:c,:y,CURRENT_DATE) RETURNING id"""),
        {"u": uid, "n": f"{year}-{n:04d}", "f": b.first_name, "l": b.last_name, "c": b.course_id, "y": b.year_level}).scalar()
    db.execute(text("INSERT INTO accounts (student_id, account_number) VALUES (:s,:a)"), {"s": sid, "a": f"ACC-{year}-{sid:04d}"})
    log_status(db, sid, None, "active", "Student added", user.id)
    db.commit()
    return {"id": sid, "password": password}


@router.put("/students/{sid}")
def edit_student(sid: int, b: StudentIn, db: Session = Depends(get_db), user: User = Depends(assessor)):
    _email_free(db, b.email, sid)
    old = db.execute(text("SELECT status::text FROM students WHERE id = :i FOR UPDATE"), {"i": sid}).scalar()
    uid = db.execute(text("""UPDATE students SET first_name=:f, last_name=:l, course_id=:c, year_level=:y,
        status=CAST(:st AS student_status) WHERE id=:i RETURNING user_id"""),
        {"f": b.first_name, "l": b.last_name, "c": b.course_id, "y": b.year_level, "st": b.status, "i": sid}).scalar()
    if not uid:
        raise HTTPException(404, "Student not found.")
    db.execute(text("UPDATE users SET email=:e WHERE id=:u"), {"e": b.email, "u": uid})
    if old != b.status:  # may history ang bawat pagbabago ng status
        log_status(db, sid, old, b.status, "Changed in Edit student", user.id)
    db.commit()
    return {"id": sid}


@router.get("/transactions")
def transactions(start: date, end: date, q: str = "", kind: str = "", page: int = Query(1, ge=1),
                 db: Session = Depends(get_db), _: User = Depends(staff)):
    w = """FROM transactions t JOIN students s ON s.id=t.student_id
        WHERE (t.created_at AT TIME ZONE 'Asia/Manila')::date BETWEEN :a AND :b AND (:k = '' OR t.kind::text = :k)
        AND (s.student_number ILIKE :q OR s.last_name ILIKE :q OR coalesce(t.or_number, t.reference, '') ILIKE :q)"""
    p = {"a": start, "b": end, "k": kind, "q": f"%{q.strip()}%", "o": (page - 1) * 25}
    n = db.execute(text(f"SELECT count(*) {w}"), p).scalar()
    rows = db.execute(text(f"""SELECT t.id, t.created_at, s.last_name || ', ' || s.first_name AS name, t.kind::text AS kind,
        coalesce(t.or_number, t.reference) AS ref, t.amount::float AS amount, t.status::text AS status
        {w} ORDER BY t.created_at DESC, t.id DESC LIMIT 25 OFFSET :o"""), p).mappings()
    return {"items": [dict(r) for r in rows], "total": n, "page": page, "pages": max(1, -(-n // 25))}