"""Student Archive (graduated / dropped / inactive) at kasaysayan ng pagbabago ng status.

Mahalaga ito para sa collectibles: ang dropped o graduated na may balance pa ay nananatiling nasa listahan
(may balance), at makikita rito kung kailan at bakit nagbago ang status niya.
"""
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from .accounting import STUDENT_STATUS, position, staff
from .db import get_db
from .models import User
from .portal import num

router = APIRouter(prefix="/api/accounting", tags=["archive"])
ARCHIVED = ("graduated", "dropped", "inactive")


def log_status(db: Session, sid: int, old: str | None, new: str, reason: str | None, user_id: int | None) -> None:
    db.execute(text("""INSERT INTO student_status_log (student_id, old_status, new_status, reason, changed_by)
        VALUES (:s, :o, :n, :r, :u)"""), {"s": sid, "o": old, "n": new, "r": (reason or "").strip() or None, "u": user_id})


def status_editor(user: User = Depends(staff)) -> User:
    if position(user) != "Accounting Staff":
        raise HTTPException(403, "Only the Accounting Staff can change a student's status.")
    return user


@router.get("/archive")
def archive(q: str = "", status: str | None = None, course_id: int | None = None, balance_only: bool = False,
            page: int = Query(1, ge=1), db: Session = Depends(get_db), _: User = Depends(staff)):
    if status and status not in ARCHIVED:
        raise HTTPException(422, "Invalid status.")
    p = {"q": f"%{q.strip()}%", "st": status or None, "cid": course_id, "bal": balance_only, "off": (page - 1) * 20}
    frm = """FROM students s JOIN accounts a ON a.student_id = s.id LEFT JOIN courses c ON c.id = s.course_id
      LEFT JOIN LATERAL (SELECT l.changed_at, l.reason FROM student_status_log l WHERE l.student_id = s.id
                         ORDER BY l.changed_at DESC, l.id DESC LIMIT 1) lg ON TRUE
      WHERE s.deleted_at IS NULL AND s.status::text IN ('graduated', 'dropped', 'inactive')
      AND (CAST(:st AS text) IS NULL OR s.status::text = CAST(:st AS text))
      AND (CAST(:cid AS bigint) IS NULL OR s.course_id = CAST(:cid AS bigint))
      AND (NOT :bal OR a.balance > 0)
      AND (:q = '%%' OR s.student_number ILIKE :q OR (s.last_name || ' ' || s.first_name) ILIKE :q OR (s.first_name || ' ' || s.last_name) ILIKE :q)"""
    t = db.execute(text(f"SELECT count(*) AS n, coalesce(sum(a.balance), 0) AS bal, count(*) FILTER (WHERE a.balance > 0) AS owing {frm}"), p).mappings().one()
    rows = db.execute(text(f"""SELECT s.id, s.student_number, s.last_name || ', ' || s.first_name AS name, coalesce(c.code, '-') AS course,
        s.year_level, s.status::text AS status, a.balance, lg.changed_at, lg.reason {frm}
        ORDER BY (a.balance > 0) DESC, s.last_name, s.first_name, s.id LIMIT 20 OFFSET :off"""), p).mappings().all()
    return {"items": [{**r, "balance": num(r["balance"]), "changed_at": r["changed_at"].isoformat() if r["changed_at"] else None} for r in rows],
            "total": t["n"], "total_balance": num(t["bal"]), "owing": t["owing"], "page": page, "pages": max(1, -(-t["n"] // 20)),
            "counts": {r["status"]: r["n"] for r in db.execute(text("""SELECT status::text AS status, count(*) AS n FROM students
                WHERE deleted_at IS NULL AND status::text IN ('graduated','dropped','inactive') GROUP BY 1""")).mappings()}}


@router.get("/archive/{sid}/log")
def status_log(sid: int, db: Session = Depends(get_db), _: User = Depends(staff)):
    if not db.execute(text("SELECT 1 FROM students WHERE id = :i"), {"i": sid}).first():
        raise HTTPException(404, "Student not found.")
    rows = db.execute(text("""SELECT l.id, l.old_status, l.new_status, l.reason, l.changed_at,
        (SELECT d.first_name || ' ' || d.last_name FROM v_user_directory d WHERE d.user_id = l.changed_by) AS changed_by
        FROM student_status_log l WHERE l.student_id = :i ORDER BY l.changed_at DESC, l.id DESC"""), {"i": sid}).mappings().all()
    return [{**r, "changed_at": r["changed_at"].isoformat()} for r in rows]


class StatusIn(BaseModel):
    status: str
    reason: str = Field(min_length=3, max_length=500)


@router.post("/students/{sid}/status")
def change_status(sid: int, b: StatusIn, db: Session = Depends(get_db), user: User = Depends(status_editor)):
    if b.status not in STUDENT_STATUS:
        raise HTTPException(422, "Invalid status.")
    old = db.execute(text("SELECT status::text FROM students WHERE id = :i AND deleted_at IS NULL FOR UPDATE"), {"i": sid}).scalar()
    if old is None:
        raise HTTPException(404, "Student not found.")
    if old == b.status:
        raise HTTPException(409, "The student already has this status.")
    db.execute(text("UPDATE students SET status = CAST(:s AS student_status) WHERE id = :i"), {"s": b.status, "i": sid})
    log_status(db, sid, old, b.status, b.reason, user.id)
    db.commit()
    return {"ok": True}