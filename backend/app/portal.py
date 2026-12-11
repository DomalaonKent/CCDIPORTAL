"""Dashboards (admin / accounting / student) at registration approvals."""
from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .deps import require_roles
from .models import StudentRegistration, User
from .notify import email_only, notify_user
from .registration import STATUS_LABEL, STORAGE_DIR

router = APIRouter(prefix="/api", tags=["portal"])

SEMESTER_LABEL = {1: "1st Semester", 2: "2nd Semester", 3: "Summer"}
YEAR_LABEL = {1: "1st Year", 2: "2nd Year", 3: "3rd Year", 4: "4th Year", 5: "5th Year", 6: "6th Year"}
YEAR_NUM = {"1st Year": 1, "2nd Year": 2, "3rd Year": 3, "4th Year": 4}
STATUS_COLOR = {"pending": "yellow", "approved": "green", "rejected": "red", "needs_revision": "orange"}


def num(v) -> float:
    return float(v or 0)


# =====================================================================
# ADMIN DASHBOARD
# =====================================================================
@router.get("/admin/dashboard")
def admin_dashboard(db: Session = Depends(get_db), _: User = Depends(require_roles("administrator"))):
    """Buod para sa admin: accounting staff, bilang ng students, at koleksyon (view only)."""
    r = db.execute(
        text(
            """
            SELECT
              (SELECT count(*) FROM accounting_staff)                                                        AS staff_total,
              (SELECT count(*) FROM accounting_staff a JOIN users u ON u.id = a.user_id WHERE u.is_active)   AS staff_active,
              (SELECT count(*) FROM students WHERE deleted_at IS NULL)                                       AS total_students,
              (SELECT count(*) FROM students WHERE deleted_at IS NULL AND status = 'active')                 AS active_students,
              (SELECT coalesce(sum(total_assessment), 0) FROM student_assessments WHERE status = 'active')   AS total_charges,
              (SELECT coalesce(sum(amount), 0) FROM transactions WHERE kind = 'payment' AND status = 'paid') AS total_payments
            """
        )
    ).mappings().one()
    staff = db.execute(
        text(
            """
            SELECT u.id, a.last_name || ', ' || a.first_name AS name, u.email::text AS email,
                   coalesce(a.position, 'Accounting') AS position, u.is_active, u.last_login_at
            FROM accounting_staff a JOIN users u ON u.id = a.user_id
            ORDER BY u.is_active DESC, a.last_name, a.first_name LIMIT 8
            """
        )
    ).mappings().all()
    charges, paid = num(r["total_charges"]), num(r["total_payments"])
    return {
        "staff_total": r["staff_total"],
        "staff_active": r["staff_active"],
        "staff_inactive": r["staff_total"] - r["staff_active"],
        "total_students": r["total_students"],
        "active_students": r["active_students"],
        "archived_students": r["total_students"] - r["active_students"],
        "total_payments": paid,
        "outstanding": max(charges - paid, 0),
        "staff": [dict(x) for x in staff],
    }


# =====================================================================
# ACCOUNTING DASHBOARD
# =====================================================================
@router.get("/accounting/dashboard")
def accounting_dashboard(
    db: Session = Depends(get_db), _: User = Depends(require_roles("accounting", "administrator"))
):
    term = db.execute(text("SELECT id, school_year, semester FROM academic_terms WHERE is_current")).mappings().first()
    term_id = term["id"] if term else None

    s = db.execute(
        text(
            """
            SELECT
              (SELECT count(*) FROM students WHERE deleted_at IS NULL)                          AS total_students,
              (SELECT count(*) FROM students WHERE deleted_at IS NULL AND status = 'active')    AS active_students,
              (SELECT coalesce(sum(total_assessment), 0) FROM student_assessments WHERE status = 'active') AS total_charges,
              (SELECT coalesce(sum(amount), 0) FROM transactions WHERE kind = 'payment' AND status = 'paid') AS total_payments,
              (SELECT count(*) FROM student_registrations WHERE status = 'pending')             AS pending_registrations
            """
        )
    ).mappings().one()
    charges, paid = num(s["total_charges"]), num(s["total_payments"])
    pending = max(charges - paid, 0)

    fee = db.execute(
        text(
            """
            SELECT
              count(*)                                         AS total_assessments,
              coalesce(sum(total_assessment), 0)               AS total_assessment_amount,
              count(*) FILTER (WHERE EXISTS (
                  SELECT 1 FROM student_payment_terms t WHERE t.assessment_id = a.id AND t.balance > 0)) AS pending_assessments_count,
              count(*) FILTER (WHERE a.created_at >= now() - interval '30 days') AS recent_assessments
            FROM student_assessments a
            WHERE a.status = 'active' AND (CAST(:term_id AS bigint) IS NULL OR a.term_id = CAST(:term_id AS bigint))
            """
        ),
        {"term_id": term_id},
    ).mappings().one()
    recent_paid = db.execute(
        text(
            """SELECT coalesce(sum(amount), 0) FROM transactions
               WHERE kind = 'payment' AND status = 'paid' AND coalesce(paid_at, created_at) >= now() - interval '30 days'"""
        )
    ).scalar()

    balances = db.execute(
        text(
            """
            SELECT st.id, st.last_name || ', ' || st.first_name AS name, u.email, a.account_number AS account_id,
                   coalesce(c.code, '-') AS course, st.year_level, a.balance
            FROM accounts a
            JOIN students st ON st.id = a.student_id
            JOIN users u ON u.id = st.user_id
            LEFT JOIN courses c ON c.id = st.course_id
            WHERE a.balance > 0 AND st.deleted_at IS NULL
            ORDER BY a.balance DESC, st.id LIMIT 10
            """
        )
    ).mappings().all()

    payments = db.execute(
        text(
            """
            SELECT t.id, coalesce(t.reference, '-') AS reference, st.last_name || ', ' || st.first_name AS student_name,
                   t.amount, t.status::text AS status, t.paid_at, t.created_at
            FROM transactions t JOIN students st ON st.id = t.student_id
            WHERE t.kind = 'payment' AND t.status = 'paid'
            ORDER BY coalesce(t.paid_at, t.created_at) DESC LIMIT 10
            """
        )
    ).mappings().all()

    attention = db.execute(
        text(
            """
            SELECT
              (SELECT count(*) FROM transactions WHERE kind = 'payment' AND status = 'awaiting_approval') AS payments_to_approve,
              (SELECT count(DISTINCT sa.student_id) FROM student_payment_terms t
                 JOIN student_assessments sa ON sa.id = t.assessment_id
                WHERE sa.status = 'active' AND t.balance > 0 AND t.due_date < CURRENT_DATE) AS overdue_students
            """
        )
    ).mappings().one()

    trends = db.execute(
        text(
            """
            SELECT to_char(date_trunc('month', coalesce(paid_at, created_at)), 'YYYY-MM') AS month,
                   sum(amount) AS total, count(*) AS count
            FROM transactions
            WHERE kind = 'payment' AND status = 'paid'
              AND coalesce(paid_at, created_at) >= date_trunc('month', now()) - interval '5 months'
            GROUP BY 1 ORDER BY 1
            """
        )
    ).mappings().all()

    return {
        "stats": {
            "total_students": s["total_students"],
            "active_students": s["active_students"],
            "total_charges": charges,
            "total_payments": paid,
            "total_pending": pending,
            "collection_rate": round(paid / charges * 100, 2) if charges else 0,
            "pending_registrations": s["pending_registrations"],
        },
        "studentsWithBalance": [
            {**dict(b), "year_level": YEAR_LABEL.get(b["year_level"], "-"), "balance": num(b["balance"])} for b in balances
        ],
        "recentPayments": [
            {**dict(p), "amount": num(p["amount"]),
             "paid_at": p["paid_at"].isoformat() if p["paid_at"] else None,
             "created_at": p["created_at"].isoformat()}
            for p in payments
        ],
        "attention": {"payments_to_approve": attention["payments_to_approve"], "overdue_students": attention["overdue_students"]},
        "paymentTrends": [{"month": t["month"], "total": num(t["total"]), "count": t["count"]} for t in trends],
        "currentTerm": {
            "year": term["school_year"] if term else "-",
            "semester": SEMESTER_LABEL.get(term["semester"], "-") if term else "-",
        },
        "studentFeeStats": {
            "total_assessments": fee["total_assessments"],
            "total_assessment_amount": num(fee["total_assessment_amount"]),
            "pending_assessments_count": fee["pending_assessments_count"],
            "recent_assessments": fee["recent_assessments"],
            "recent_payments_amount": num(recent_paid),
        },
    }


# =====================================================================
# STUDENT DASHBOARD
# =====================================================================
@router.get("/student/dashboard")
def student_dashboard(db: Session = Depends(get_db), user: User = Depends(require_roles("student"))):
    st = db.execute(
        text("SELECT s.id, a.id AS account_id, coalesce(a.balance, 0) AS balance FROM students s LEFT JOIN accounts a ON a.student_id = s.id WHERE s.user_id = :uid"),
        {"uid": user.id},
    ).mappings().first()
    if not st:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Student profile not found.")

    assessment = db.execute(
        text(
            """SELECT a.id, a.assessment_number, a.total_assessment, a.status::text AS status, a.created_at
               FROM student_assessments a JOIN academic_terms t ON t.id = a.term_id
               WHERE a.student_id = :sid AND a.status = 'active'
               ORDER BY t.is_current DESC, a.created_at DESC LIMIT 1"""
        ),
        {"sid": st["id"]},
    ).mappings().first()

    terms = []
    if assessment:
        terms = db.execute(
            text(
                """SELECT id, term_name, term_order, percentage, amount, balance, due_date, status::text AS status,
                          remarks, paid_at AS paid_date
                   FROM student_payment_terms WHERE assessment_id = :aid ORDER BY term_order"""
            ),
            {"aid": assessment["id"]},
        ).mappings().all()

    txns = db.execute(
        text(
            """SELECT id, coalesce(reference, '-') AS reference, or_number, payment_channel, kind::text AS type,
                      kind::text AS kind, amount, status::text AS status, created_at
               FROM transactions WHERE student_id = :sid ORDER BY created_at DESC, id DESC LIMIT 10"""
        ),
        {"sid": st["id"]},
    ).mappings().all()

    total_paid = db.execute(
        text(
            """SELECT coalesce(sum(amount), 0) FROM transactions
               WHERE student_id = :sid AND kind = 'payment' AND status = 'paid'
                 AND (CAST(:aid AS bigint) IS NULL OR assessment_id = CAST(:aid AS bigint))"""
        ),
        {"sid": st["id"], "aid": assessment["id"] if assessment else None},
    ).scalar()

    terms_out = [
        {**dict(t), "percentage": num(t["percentage"]), "amount": num(t["amount"]), "balance": num(t["balance"]),
         "due_date": t["due_date"].isoformat() if t["due_date"] else None,
         "paid_date": t["paid_date"].isoformat() if t["paid_date"] else None}
        for t in terms
    ]
    total_fees = num(assessment["total_assessment"]) if assessment else 0
    remaining = sum(t["balance"] for t in terms_out) if terms_out else max(total_fees - num(total_paid), 0)
    return {
        "account": {"balance": num(st["balance"])},
        "latestAssessment": (
            {**dict(assessment), "total_assessment": total_fees, "created_at": assessment["created_at"].isoformat()}
            if assessment else None
        ),
        "paymentTerms": terms_out,
        "recentTransactions": [{**dict(t), "amount": num(t["amount"]), "created_at": t["created_at"].isoformat()} for t in txns],
        "stats": {
            "total_fees": total_fees,
            "total_paid": num(total_paid),
            "remaining_balance": remaining,
            "pending_charges_count": sum(1 for t in terms_out if t["balance"] > 0),
        },
    }


# =====================================================================
# REGISTRATION APPROVALS  (accounting lang)
# =====================================================================
approvers = require_roles("accounting")


def _reg_list_row(r) -> dict:
    return {
        "id": r["id"],
        "tracking_token": r["tracking_token"],
        "full_name": r["full_name"],
        "email": r["email"],
        "contact_number": r["contact_number"],
        "course": r["course"],
        "year_level": r["year_level"],
        "student_type": r["student_type"],
        "status": r["status"],
        "status_label": STATUS_LABEL.get(r["status"], r["status"]),
        "status_color": STATUS_COLOR.get(r["status"], "gray"),
        "submitted_at": r["submitted_at"].isoformat(),
        "reviewer_name": r["reviewer_name"],
    }


@router.get("/registrations")
def list_registrations(
    status_filter: str = Query("pending", alias="status"),
    search: str | None = None,
    page: int = Query(1, ge=1),
    per_page: int = Query(15, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(approvers),
):
    params = {
        "status": status_filter, "all": status_filter == "all",
        "search": f"%{search.strip()}%" if search and search.strip() else None,
        "limit": per_page, "offset": (page - 1) * per_page,
    }
    where = """(CAST(:all AS boolean) OR r.status::text = CAST(:status AS text))
               AND (CAST(:search AS text) IS NULL OR (r.last_name || ' ' || r.first_name) ILIKE CAST(:search AS text)
                    OR r.email ILIKE CAST(:search AS text) OR r.tracking_token ILIKE CAST(:search AS text))"""
    total = db.execute(text(f"SELECT count(*) FROM student_registrations r WHERE {where}"), params).scalar()
    rows = db.execute(
        text(
            f"""
            SELECT r.id, r.tracking_token,
                   r.first_name || coalesce(' ' || r.middle_name, '') || ' ' || r.last_name || coalesce(' ' || r.suffix, '') AS full_name,
                   r.email, r.contact_number, r.course, r.year_level, r.student_type, r.status::text AS status,
                   r.submitted_at,
                   (SELECT d.first_name || ' ' || d.last_name FROM v_user_directory d WHERE d.user_id = r.reviewed_by) AS reviewer_name
            FROM student_registrations r WHERE {where}
            ORDER BY r.submitted_at DESC, r.id DESC LIMIT :limit OFFSET :offset
            """
        ),
        params,
    ).mappings().all()
    counts = {k: 0 for k in ("pending", "needs_revision", "approved", "rejected")}
    for k, c in db.execute(text("SELECT status::text, count(*) FROM student_registrations GROUP BY 1")).all():
        counts[k] = c
    counts["all"] = sum(counts.values())
    return {"data": [_reg_list_row(r) for r in rows], "total": total, "page": page, "per_page": per_page, "counts": counts}


def _get_reg(db: Session, reg_id: int) -> StudentRegistration:
    reg = db.get(StudentRegistration, reg_id)
    if not reg:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Registration not found.")
    return reg


@router.get("/registrations/{reg_id}")
def registration_detail(reg_id: int, db: Session = Depends(get_db), _: User = Depends(approvers)):
    r = _get_reg(db, reg_id)
    reviewer = db.execute(
        text("SELECT first_name || ' ' || last_name FROM v_user_directory WHERE user_id = (SELECT reviewed_by FROM student_registrations WHERE id = :i)"),
        {"i": reg_id},
    ).scalar()
    return {
        "id": r.id, "tracking_token": r.tracking_token,
        "last_name": r.last_name, "first_name": r.first_name, "middle_name": r.middle_name, "suffix": r.suffix,
        "gender": r.gender, "birthdate": r.birthdate.isoformat(), "civil_status": r.civil_status,
        "contact_number": r.contact_number, "email": r.email,
        "address_house": r.address_house, "address_street": r.address_street, "address_barangay": r.address_barangay,
        "address_city": r.address_city, "address_province": r.address_province, "address_zip": r.address_zip,
        "existing_student_id": r.existing_student_id, "course": r.course, "year_level": r.year_level,
        "semester": r.semester, "school_year": r.school_year, "student_type": r.student_type,
        "guardian_name": r.guardian_name, "guardian_contact": r.guardian_contact, "emergency_contact": r.emergency_contact,
        "has_valid_id": bool(r.valid_id_path), "has_proof_of_enrollment": bool(r.proof_of_enrollment_path),
        "has_photo": bool(r.photo_path), "has_white_form": bool(r.white_form_path), "verification": r.verification,
        "status": r.status, "status_label": STATUS_LABEL.get(r.status, r.status),
        "status_color": STATUS_COLOR.get(r.status, "gray"),
        "submitted_at": r.submitted_at.isoformat(),
        "reviewed_at": r.reviewed_at.isoformat() if r.reviewed_at else None,
        "reviewer_name": reviewer, "rejection_reason": r.rejection_reason, "revision_notes": r.revision_notes,
    }


@router.get("/registrations/{reg_id}/document/{doc_type}")
def registration_document(reg_id: int, doc_type: str, db: Session = Depends(get_db), _: User = Depends(approvers)):
    r = _get_reg(db, reg_id)
    rel = {"valid_id": r.valid_id_path, "proof_of_enrollment": r.proof_of_enrollment_path,
           "photo": r.photo_path, "white_form": r.white_form_path}.get(doc_type)
    if not rel:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found.")
    path = (STORAGE_DIR.parent / rel).resolve()
    if STORAGE_DIR.resolve() not in path.parents or not path.is_file():  # iwas path traversal
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found.")
    return FileResponse(path)


def _ensure_open(reg: StudentRegistration, allowed=("pending", "needs_revision")) -> None:
    if reg.status not in allowed:
        raise HTTPException(status.HTTP_409_CONFLICT, f"This registration is already {STATUS_LABEL.get(reg.status, reg.status).lower()}.")


class VerifyChecks(BaseModel):
    identity_verified: bool = False
    photo_matches: bool = False
    white_form_verified: bool = False
    documents_complete: bool = False


class ApproveIn(BaseModel):
    checks: VerifyChecks
    remarks: str = Field("", max_length=1000)


@router.post("/registrations/{reg_id}/approve")
def approve_registration(reg_id: int, body: ApproveIn, tasks: BackgroundTasks, db: Session = Depends(get_db),
                         reviewer: User = Depends(require_roles("accounting"))):
    """Panel: Accounting ang nag-a-approve ng account, matapos i-verify ang photo at mga dokumento."""
    reg = _get_reg(db, reg_id)
    _ensure_open(reg)
    if not reg.photo_path or not reg.white_form_path:
        raise HTTPException(status.HTTP_409_CONFLICT, "The photo and the scanned white form are required. Request a revision first.")
    missing = [k for k, v in body.checks.model_dump().items() if not v]
    if missing:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Complete every verification check before approving.")
    verification = {"checks": body.checks.model_dump(), "remarks": body.remarks.strip() or None,
                    "verified_by": reviewer.full_name, "verified_by_id": reviewer.id,
                    "verified_at": datetime.now(timezone.utc).isoformat()}
    if not reg.password_hash:
        raise HTTPException(status.HTTP_409_CONFLICT, "This registration has no password on file.")
    if db.execute(text("SELECT 1 FROM users WHERE email = :e"), {"e": reg.email}).first():
        raise HTTPException(status.HTTP_409_CONFLICT, "A user account with this email already exists.")

    year = datetime.now(timezone.utc).year
    number = db.execute(
        text(
            """SELECT coalesce(max(substring(student_number FROM '-(\\d+)$')::int), 0) + 1
               FROM students WHERE student_number LIKE :p"""
        ),
        {"p": f"{year}-%"},
    ).scalar()
    student_number = f"{year}-{number:04d}"

    user_id = db.execute(
        text(
            """INSERT INTO users (email, password_hash, role, must_change_password)
               VALUES (:e, :h, 'student', FALSE) RETURNING id"""
        ),
        {"e": reg.email, "h": reg.password_hash},
    ).scalar()
    course_id = db.execute(text("SELECT id FROM courses WHERE name = :n"), {"n": reg.course}).scalar()
    student_id = db.execute(
        text(
            """INSERT INTO students (user_id, student_number, last_name, first_name, middle_name, suffix, gender,
                   civil_status, birthday, phone, course_id, year_level, is_irregular, status, enrollment_date,
                   address_house_lot, address_street, address_barangay, address_city, address_province, address_zip, metadata,
                   profile_picture)
               VALUES (:uid, :num, :ln, :fn, :mn, :sx, :g, :cs, :bd, :ph, :cid, :yl, :irr, 'active', CURRENT_DATE,
                   :ah, :ast, :ab, :ac, :ap, :az, CAST(:meta AS jsonb), :pic)
               RETURNING id"""
        ),
        {
            "uid": user_id, "num": student_number, "ln": reg.last_name, "fn": reg.first_name, "mn": reg.middle_name,
            "sx": reg.suffix, "g": reg.gender, "cs": reg.civil_status, "bd": reg.birthdate, "ph": reg.contact_number,
            "cid": course_id, "yl": YEAR_NUM.get(reg.year_level), "irr": reg.student_type == "irregular",
            "ah": reg.address_house, "ast": reg.address_street, "ab": reg.address_barangay, "ac": reg.address_city,
            "ap": reg.address_province, "az": reg.address_zip, "pic": reg.photo_path,
            "meta": __import__("json").dumps({
                "registration_id": reg.id, "student_type": reg.student_type, "course_text": reg.course,
                "existing_student_id": reg.existing_student_id, "emergency_contact": reg.emergency_contact,
                "semester": reg.semester, "school_year": reg.school_year,
                "documents": {"photo": reg.photo_path, "white_form": reg.white_form_path,
                              "valid_id": reg.valid_id_path, "proof_of_enrollment": reg.proof_of_enrollment_path},
                "verification": verification,
            }),
        },
    ).scalar()
    if reg.guardian_name:
        db.execute(
            text("INSERT INTO student_guardians (student_id, full_name, phone) VALUES (:s, :n, :p)"),
            {"s": student_id, "n": reg.guardian_name, "p": reg.guardian_contact},
        )
    db.execute(
        text("INSERT INTO accounts (student_id, account_number) VALUES (:s, :a)"),
        {"s": student_id, "a": f"ACC-{year}-{student_id:04d}"},
    )

    reg.status = "approved"
    reg.verification = verification
    reg.reviewed_at = datetime.now(timezone.utc)
    db.execute(text("UPDATE student_registrations SET reviewed_by = :r, password_hash = NULL WHERE id = :i"),
               {"r": reviewer.id, "i": reg.id})
    db.execute(text("""INSERT INTO student_status_log (student_id, old_status, new_status, reason, changed_by)
        VALUES (:s, NULL, 'active', 'Registration approved', :r)"""), {"s": student_id, "r": reviewer.id})
    # Abiso sa student: lalabas sa Notifications niya pagka-login, at may email din.
    notify_user(db, user_id, "registration_approved", "Your registration was approved",
                f"Welcome to CCDI! Your student account is ready. Your student number is {student_number}. "
                "Log in with the email and password you used when you registered. "
                "The accounting office will bill you once your assessment is ready.",
                link="/student", ref_key=f"registration-approved:{reg.id}", tasks=tasks)
    db.commit()
    return {"ok": True, "student_number": student_number, "email": reg.email}


def _status_url(reg: StudentRegistration) -> str:
    return f"{settings.FRONTEND_URL.rstrip('/')}/registration/status/{reg.tracking_token}"


class RejectIn(BaseModel):
    reason: str = Field(min_length=5, max_length=2000)


class RevisionIn(BaseModel):
    notes: str = Field(min_length=5, max_length=2000)


@router.post("/registrations/{reg_id}/reject")
def reject_registration(reg_id: int, body: RejectIn, tasks: BackgroundTasks, db: Session = Depends(get_db),
                        reviewer: User = Depends(approvers)):
    reg = _get_reg(db, reg_id)
    _ensure_open(reg)
    reg.status = "rejected"
    reg.rejection_reason = body.reason.strip()
    reg.reviewed_at = datetime.now(timezone.utc)
    db.execute(text("UPDATE student_registrations SET reviewed_by = :r, password_hash = NULL WHERE id = :i"),
               {"r": reviewer.id, "i": reg.id})
    db.commit()
    # Wala pang account ang applicant, kaya email lang ang paraan para malaman niya.
    email_only(reg.email, reg.first_name, "Your CCDI registration was not approved",
               f"We reviewed your registration (tracking number {reg.tracking_token}) and could not approve it.\n\n"
               f"Reason: {reg.rejection_reason}\n\n"
               f"You can check the status here: {_status_url(reg)}\n"
               "If you think this is a mistake, please visit the accounting office.", tasks)
    return {"ok": True}


@router.post("/registrations/{reg_id}/request-revision")
def request_revision(reg_id: int, body: RevisionIn, tasks: BackgroundTasks, db: Session = Depends(get_db),
                     reviewer: User = Depends(approvers)):
    reg = _get_reg(db, reg_id)
    _ensure_open(reg, allowed=("pending",))
    reg.status = "needs_revision"
    reg.revision_notes = body.notes.strip()
    reg.reviewed_at = datetime.now(timezone.utc)
    db.execute(text("UPDATE student_registrations SET reviewed_by = :r WHERE id = :i"), {"r": reviewer.id, "i": reg.id})
    db.commit()
    email_only(reg.email, reg.first_name, "Your CCDI registration needs a revision",
               f"The accounting office reviewed your registration (tracking number {reg.tracking_token}) and needs you to fix something.\n\n"
               f"What to fix: {reg.revision_notes}\n\n"
               f"Open this link, then upload the corrected documents: {_status_url(reg)}", tasks)
    return {"ok": True}