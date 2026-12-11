"""Admin > Users: gumawa ng staff, mag-assign ng position, mag-deactivate / reactivate, mag-reset ng password."""
import secrets

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from .db import get_db
from .deps import require_roles
from .mailer import send_mail
from .config import settings
from .models import User
from .security import hash_password

router = APIRouter(prefix="/api/admin/users", tags=["admin-users"])
admin_only = require_roles("administrator")

POSITIONS = ["Cashier", "Bookkeeper", "Accounting Staff"]
ADMIN_TYPES = ["super", "manager", "operator"]

LIST = """FROM users u
 LEFT JOIN accounting_staff a ON a.user_id = u.id
 LEFT JOIN administrators ad ON ad.user_id = u.id
 LEFT JOIN students s ON s.user_id = u.id
 WHERE (CAST(:role AS text) IS NULL OR u.role::text = CAST(:role AS text))
 AND (CAST(:active AS boolean) IS NULL OR u.is_active = CAST(:active AS boolean))
 AND (:q = '%%' OR u.email::text ILIKE :q
      OR (coalesce(a.first_name, ad.first_name, s.first_name) || ' ' || coalesce(a.last_name, ad.last_name, s.last_name)) ILIKE :q
      OR (coalesce(a.last_name, ad.last_name, s.last_name) || ' ' || coalesce(a.first_name, ad.first_name, s.first_name)) ILIKE :q)"""
COLS = """SELECT u.id, u.email::text AS email, u.role::text AS role, u.is_active, u.last_login_at, u.must_change_password,
 coalesce(a.first_name, ad.first_name, s.first_name) AS first_name, coalesce(a.last_name, ad.last_name, s.last_name) AS last_name,
 coalesce(a.middle_name, ad.middle_name, s.middle_name) AS middle_name,
 CASE u.role::text WHEN 'accounting' THEN a.position WHEN 'administrator' THEN ad.admin_type::text ELSE s.student_number END AS detail"""


def _temp_password() -> str:
    return secrets.token_urlsafe(9)


def _mail_password(to: str, first: str, subject: str, intro: str, password: str) -> None:
    send_mail(to, subject, f"Hello {first},\n\n{intro}\n\nTemporary password: {password}\n\n"
                           f"Log in at {settings.FRONTEND_URL.rstrip('/')}/login. You will be asked to choose a new password right away.\n\n"
                           "- CCDI Account Portal")


def _get(db: Session, uid: int):
    r = db.execute(text(f"{COLS} FROM users u LEFT JOIN accounting_staff a ON a.user_id = u.id "
                        "LEFT JOIN administrators ad ON ad.user_id = u.id LEFT JOIN students s ON s.user_id = u.id WHERE u.id = :i"),
                   {"i": uid}).mappings().first()
    if not r:
        raise HTTPException(404, "User not found.")
    return r


@router.get("")
def list_users(q: str = "", role: str | None = None, active: bool | None = None, page: int = Query(1, ge=1),
               db: Session = Depends(get_db), _: User = Depends(admin_only)):
    if role and role not in ("administrator", "accounting", "student"):
        raise HTTPException(422, "Invalid role.")
    p = {"q": f"%{q.strip()}%", "role": role or None, "active": active}
    total = db.execute(text(f"SELECT count(*) {LIST}"), p).scalar()
    rows = db.execute(text(f"{COLS} {LIST} ORDER BY u.role::text, coalesce(a.last_name, ad.last_name, s.last_name), u.id LIMIT 25 OFFSET :o"),
                      {**p, "o": (page - 1) * 25}).mappings().all()
    counts = {r["role"]: r["n"] for r in db.execute(text("SELECT role::text AS role, count(*) AS n FROM users GROUP BY 1")).mappings()}
    return {"items": [dict(r) for r in rows], "total": total, "page": page, "pages": max(1, -(-total // 25)),
            "counts": counts, "positions": POSITIONS, "admin_types": ADMIN_TYPES}


class StaffIn(BaseModel):
    email: EmailStr
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(min_length=1, max_length=100)
    middle_name: str | None = Field(None, max_length=100)
    role: str = Field("accounting", pattern="^accounting$")  # accounting staff lang ang ginagawa ng admin
    position: str | None = None      # Cashier | Bookkeeper | Accounting Staff (accounting lang)
    admin_type: str = "manager"      # administrator lang


def _check(b: StaffIn) -> None:
    if b.role == "accounting" and b.position not in POSITIONS:
        raise HTTPException(422, f"Choose a position: {', '.join(POSITIONS)}.")
    if b.role == "administrator" and b.admin_type not in ADMIN_TYPES:
        raise HTTPException(422, "Invalid administrator type.")


@router.post("", status_code=201)
def create_user(b: StaffIn, tasks: BackgroundTasks, db: Session = Depends(get_db), _: User = Depends(admin_only)):
    _check(b)
    email = str(b.email).strip()
    if db.execute(text("SELECT 1 FROM users WHERE email = :e"), {"e": email}).first():
        raise HTTPException(409, "An account with this email already exists.")
    password = _temp_password()
    uid = db.execute(text("""INSERT INTO users (email, password_hash, role, must_change_password)
        VALUES (:e, :h, CAST(:r AS user_role), TRUE) RETURNING id"""), {"e": email, "h": hash_password(password), "r": b.role}).scalar()
    if b.role == "accounting":
        db.execute(text("""INSERT INTO accounting_staff (user_id, last_name, first_name, middle_name, position)
            VALUES (:u,:l,:f,:m,:p)"""), {"u": uid, "l": b.last_name.strip(), "f": b.first_name.strip(), "m": b.middle_name, "p": b.position})
    else:
        db.execute(text("""INSERT INTO administrators (user_id, last_name, first_name, middle_name, admin_type)
            VALUES (:u,:l,:f,:m,CAST(:t AS admin_type))"""), {"u": uid, "l": b.last_name.strip(), "f": b.first_name.strip(), "m": b.middle_name, "t": b.admin_type})
    db.commit()
    tasks.add_task(_mail_password, email, b.first_name.strip(), "Your CCDI Portal account",
                   f"An account was created for you ({'Accounting - ' + (b.position or '') if b.role == 'accounting' else 'Administrator'}).", password)
    return {"id": uid, "password": password}


@router.put("/{uid}")
def update_user(uid: int, b: StaffIn, db: Session = Depends(get_db), me: User = Depends(admin_only)):
    """Palitan ang pangalan, email at position (o admin type). Hindi puwedeng baguhin ang role."""
    u = _get(db, uid)
    if u["role"] == "student":
        raise HTTPException(409, "Students are edited from Student Accounts.")
    if u["role"] != b.role:
        raise HTTPException(409, "The role of an account cannot be changed. Create a new account instead.")
    _check(b)
    email = str(b.email).strip()
    if db.execute(text("SELECT 1 FROM users WHERE email = :e AND id <> :i"), {"e": email, "i": uid}).first():
        raise HTTPException(409, "An account with this email already exists.")
    db.execute(text("UPDATE users SET email = :e WHERE id = :i"), {"e": email, "i": uid})
    if b.role == "accounting":
        db.execute(text("UPDATE accounting_staff SET first_name=:f, last_name=:l, middle_name=:m, position=:p WHERE user_id=:i"),
                   {"f": b.first_name.strip(), "l": b.last_name.strip(), "m": b.middle_name, "p": b.position, "i": uid})
    else:
        db.execute(text("UPDATE administrators SET first_name=:f, last_name=:l, middle_name=:m, admin_type=CAST(:t AS admin_type) WHERE user_id=:i"),
                   {"f": b.first_name.strip(), "l": b.last_name.strip(), "m": b.middle_name, "t": b.admin_type, "i": uid})
    db.commit()
    return {"ok": True}


class ActiveIn(BaseModel):
    is_active: bool


@router.post("/{uid}/active")
def set_active(uid: int, b: ActiveIn, db: Session = Depends(get_db), me: User = Depends(admin_only)):
    u = _get(db, uid)
    if not b.is_active:
        if uid == me.id:
            raise HTTPException(409, "You cannot deactivate your own account.")
        if u["role"] == "administrator" and u["is_active"]:
            others = db.execute(text("SELECT count(*) FROM users WHERE role = 'administrator' AND is_active AND id <> :i"), {"i": uid}).scalar()
            if not others:
                raise HTTPException(409, "This is the last active administrator. Add another administrator first.")
    db.execute(text("UPDATE users SET is_active = :a WHERE id = :i"), {"a": b.is_active, "i": uid})
    db.commit()
    return {"ok": True}


@router.post("/{uid}/reset-password")
def reset_password(uid: int, tasks: BackgroundTasks, db: Session = Depends(get_db), _: User = Depends(admin_only)):
    """Gumawa ng pansamantalang password (ipinapakita isang beses at ine-email). Papalitan ito ng user sa unang login."""
    u = _get(db, uid)
    password = _temp_password()
    db.execute(text("UPDATE users SET password_hash = :h, must_change_password = TRUE WHERE id = :i"), {"h": hash_password(password), "i": uid})
    if db.execute(text("SELECT to_regclass('password_reset_tokens')")).scalar():  # patayin ang lumang reset link
        db.execute(text("DELETE FROM password_reset_tokens WHERE user_id = :i"), {"i": uid})
    db.commit()
    tasks.add_task(_mail_password, u["email"], u["first_name"] or "there", "Your CCDI Portal password was reset",
                   "An administrator reset your password.", password)
    return {"password": password, "email": u["email"]}