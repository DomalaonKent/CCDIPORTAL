"""Subjects at Curriculum Presets (para sa assessment: units at lab subjects)."""
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .accounting import only, staff
from .db import get_db
from .models import User

router = APIRouter(prefix="/api/accounting", tags=["catalog"])
assessor = only("Accounting Staff")


def _rows(db: Session, sql: str, **p):
    return [{k: float(v) if isinstance(v, Decimal) else v for k, v in r.items()}
            for r in db.execute(text(sql), p).mappings()]


# ---------------------------------------------------------------- subjects
@router.get("/subjects")
def list_subjects(course_id: int | None = None, year_level: int | None = None, semester: int | None = None,
                  q: str = "", archived: bool = False, db: Session = Depends(get_db), _: User = Depends(staff)):
    return _rows(db, """SELECT s.id, s.course_id, c.code AS course_code, c.name AS course_name, s.code, s.name,
            s.lec_units, s.lab_units, s.year_level, s.semester, s.is_nstp, s.is_active
        FROM subjects s JOIN courses c ON c.id = s.course_id
        WHERE (CAST(:c AS bigint) IS NULL OR s.course_id = :c) AND (CAST(:y AS int) IS NULL OR s.year_level = :y)
          AND (CAST(:m AS int) IS NULL OR s.semester = :m) AND s.is_active = :act
          AND (:q = '' OR s.code ILIKE '%' || :q || '%' OR s.name ILIKE '%' || :q || '%')
        ORDER BY c.name, s.year_level, s.semester, s.code LIMIT 600""",
        c=course_id, y=year_level, m=semester, q=q.strip(), act=not archived)


class SubjectIn(BaseModel):
    course_id: int
    code: str = Field(min_length=2, max_length=30)
    name: str = Field(min_length=2, max_length=200)
    lec_units: Decimal = Field(ge=0, le=20)
    lab_units: Decimal = Field(0, ge=0, le=20)
    year_level: int = Field(ge=1, le=6)
    semester: int = Field(ge=1, le=3)
    is_nstp: bool = False
    is_active: bool = True


def _subject_params(b: SubjectIn) -> dict:
    return {"c": b.course_id, "code": b.code.strip().upper(), "n": b.name.strip(), "lec": b.lec_units, "lab": b.lab_units,
            "y": b.year_level, "s": b.semester, "nstp": b.is_nstp, "act": b.is_active}


@router.post("/subjects", status_code=201)
def create_subject(b: SubjectIn, db: Session = Depends(get_db), _: User = Depends(assessor)):
    try:
        sid = db.execute(text("""INSERT INTO subjects (course_id, code, name, lec_units, lab_units, year_level, semester, is_nstp, is_active)
            VALUES (:c, :code, :n, :lec, :lab, :y, :s, :nstp, :act) RETURNING id"""), _subject_params(b)).scalar_one()
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "This course already has a subject with that code.")
    return {"id": sid}


@router.put("/subjects/{sid}")
def update_subject(sid: int, b: SubjectIn, db: Session = Depends(get_db), _: User = Depends(assessor)):
    try:
        n = db.execute(text("""UPDATE subjects SET course_id=:c, code=:code, name=:n, lec_units=:lec, lab_units=:lab,
            year_level=:y, semester=:s, is_nstp=:nstp, is_active=:act WHERE id=:i"""), {**_subject_params(b), "i": sid}).rowcount
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "This course already has a subject with that code.")
    if not n:
        raise HTTPException(404, "Subject not found.")
    return {"id": sid}


class Active(BaseModel):
    active: bool


@router.post("/subjects/{sid}/active")
def set_subject_active(sid: int, b: Active, db: Session = Depends(get_db), _: User = Depends(assessor)):
    """Archive (active = false) o ibalik. Hindi binubura para hindi masira ang lumang records."""
    n = db.execute(text("UPDATE subjects SET is_active = :a WHERE id = :i"), {"a": b.active, "i": sid}).rowcount
    if not n:
        raise HTTPException(404, "Subject not found.")
    db.commit()
    return {"ok": True}


# ---------------------------------------------------------------- presets
TOTALS = """coalesce(sum(s.lec_units) FILTER (WHERE NOT s.is_nstp), 0) AS lec_units,
 coalesce(sum(s.lec_units) FILTER (WHERE s.is_nstp), 0) AS nstp_units,
 count(*) FILTER (WHERE s.lab_units > 0 AND NOT s.is_nstp) AS lab_subjects,
 count(s.id) AS subject_count"""


@router.get("/presets")
def list_presets(db: Session = Depends(get_db), _: User = Depends(staff)):
    return _rows(db, f"""SELECT p.id, p.course_id, c.code AS course_code, c.name AS course_name, p.year_level, p.semester, p.is_active, {TOTALS}
        FROM curriculum_presets p JOIN courses c ON c.id = p.course_id
        LEFT JOIN subjects s ON s.course_id = p.course_id AND s.year_level = p.year_level AND s.semester = p.semester AND s.is_active
        GROUP BY p.id, c.code, c.name ORDER BY c.name, p.year_level, p.semester""")


class PresetIn(BaseModel):
    course_id: int
    year_level: int = Field(ge=1, le=6)
    semester: int = Field(ge=1, le=3)


@router.post("/presets", status_code=201)
def create_preset(b: PresetIn, db: Session = Depends(get_db), _: User = Depends(assessor)):
    try:
        pid = db.execute(text("INSERT INTO curriculum_presets (course_id, year_level, semester) VALUES (:c, :y, :s) RETURNING id"),
                         {"c": b.course_id, "y": b.year_level, "s": b.semester}).scalar_one()
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That preset already exists, or the course was not found.")
    return {"id": pid}


@router.post("/presets/{pid}/active")
def set_preset_active(pid: int, b: Active, db: Session = Depends(get_db), _: User = Depends(assessor)):
    n = db.execute(text("UPDATE curriculum_presets SET is_active = :a WHERE id = :i"), {"a": b.active, "i": pid}).rowcount
    if not n:
        raise HTTPException(404, "Preset not found.")
    db.commit()
    return {"ok": True}


@router.delete("/presets/{pid}")
def delete_preset(pid: int, db: Session = Depends(get_db), _: User = Depends(assessor)):
    """Preset lang ang binubura. Ang mga subject ay nananatili."""
    db.execute(text("DELETE FROM curriculum_presets WHERE id = :i"), {"i": pid})
    db.commit()
    return {"ok": True}


@router.get("/presets/lookup")
def lookup_preset(course_id: int, year_level: int, semester: int, db: Session = Depends(get_db), _: User = Depends(staff)):
    """Ginagamit sa assessment form para kusang mapunan ang units."""
    s = db.execute(text(f"""SELECT {TOTALS} FROM subjects s
        WHERE s.course_id = :c AND s.year_level = :y AND s.semester = :m AND s.is_active"""),
        {"c": course_id, "y": year_level, "m": semester}).mappings().one()
    if not s["subject_count"]:
        raise HTTPException(404, "No subjects are set up for this course, year level and semester yet.")
    return {k: float(v) if isinstance(v, Decimal) else v for k, v in s.items()}