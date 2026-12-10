"""Accounting: students, ledger, assessment, cashier payment. Role = accounting_staff.position."""
import csv, io, json, uuid
from datetime import date
from decimal import Decimal, ROUND_HALF_UP

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .db import get_db
from .deps import get_current_user, require_roles
from .models import User
from .portal import num
from .student_payments import TX_COLS, _allocate, _assessment, _cents, _open_payments, _term_out, _terms, _tx_out

router = APIRouter(prefix="/api/accounting", tags=["accounting"])
staff = require_roles("accounting", "administrator")


def position(user: User) -> str:
    return (user.accounting.position or "") if user.accounting else "Administrator"


def only(wanted: str):
    def check(user: User = Depends(staff)) -> User:
        if position(user) != wanted:
            raise HTTPException(403, f"Para sa {wanted} lang ang action na ito.")
        return user
    return check


def payment_guard(request: Request, user: User = Depends(get_current_user)):
    """Makakakita ang lahat ng accounting; Cashier lang ang approve/reject."""
    if request.method == "POST" and position(user) != "Cashier":
        raise HTTPException(403, "Cashier lang ang puwedeng mag-approve o mag-reject.")


@router.get("/me")
def me(user: User = Depends(staff)):
    p = position(user)
    return {"position": p, "can_assess": p == "Accounting Staff", "can_pay": p == "Cashier"}


PAY = """(
   (CAST(:pay AS text) = 'paid' AND a.balance <= 0)
   OR (CAST(:pay AS text) = 'balance' AND a.balance > 0)
   OR (CAST(:pay AS text) = 'overdue' AND EXISTS (SELECT 1 FROM student_payment_terms pt JOIN student_assessments sa ON sa.id = pt.assessment_id
         WHERE sa.student_id = s.id AND sa.status = 'active' AND pt.balance > 0 AND pt.due_date < current_date))
   OR (CAST(:pay AS text) = 'approval' AND EXISTS (SELECT 1 FROM transactions t WHERE t.student_id = s.id
         AND t.kind = 'payment' AND t.status = 'awaiting_approval')))"""
PAY_STATES = {"paid", "balance", "overdue", "approval"}
LIST = """FROM students s JOIN accounts a ON a.student_id = s.id LEFT JOIN courses c ON c.id = s.course_id
 WHERE s.deleted_at IS NULL AND (NOT :bal OR a.balance > 0)
 AND (CAST(:cid AS bigint) IS NULL OR s.course_id = CAST(:cid AS bigint))
 AND (CAST(:yr AS int) IS NULL OR s.year_level = CAST(:yr AS int))
 AND (CAST(:st AS text) IS NULL OR s.status::text = CAST(:st AS text))
 AND (CAST(:pay AS text) IS NULL OR {PAY}) AND (:q = '%%' OR s.student_number ILIKE :q OR (s.last_name || ' ' || s.first_name) ILIKE :q
      OR (s.first_name || ' ' || s.last_name) ILIKE :q)""".replace("{PAY}", PAY)
COLS = """SELECT s.id, s.student_number, s.last_name || ', ' || s.first_name AS name,
 coalesce(c.code,'-') AS course, s.year_level, s.status::text AS status, a.balance"""
STUDENT_STATUS = {"active", "graduated", "dropped", "suspended", "inactive"}


def _filters(q: str, balance_only: bool, course_id: int | None, year_level: int | None, status: str | None, pay: str | None = None) -> dict:
    if status and status not in STUDENT_STATUS:
        raise HTTPException(422, "Invalid status.")
    if year_level is not None and not 1 <= year_level <= 6:
        raise HTTPException(422, "Invalid year level.")
    if pay and pay not in PAY_STATES:
        raise HTTPException(422, "Invalid payment status.")
    return {"q": f"%{q.strip()}%", "bal": balance_only, "cid": course_id, "yr": year_level, "st": status or None, "pay": pay or None}


@router.get("/students/filters")
def student_filters(db: Session = Depends(get_db), _: User = Depends(staff)):
    """Laman ng mga dropdown sa Student Accounts (course, year level, status)."""
    courses = db.execute(text("SELECT id, code, name FROM courses WHERE is_active ORDER BY name")).mappings().all()
    return {"courses": [dict(c) for c in courses], "year_levels": [1, 2, 3, 4], "statuses": sorted(STUDENT_STATUS)}


@router.get("/students")
def students(q: str = "", balance_only: bool = False, course_id: int | None = None, year_level: int | None = None,
             status: str | None = None, pay: str | None = None, page: int = Query(1, ge=1),
             db: Session = Depends(get_db), _: User = Depends(staff)):
    p = {**_filters(q, balance_only, course_id, year_level, status, pay), "off": (page - 1) * 20}
    t = db.execute(text(f"SELECT count(*) AS n, coalesce(sum(a.balance),0) AS total {LIST}"), p).mappings().one()
    order = "a.balance DESC, s.id" if balance_only else "s.last_name, s.first_name, s.id"
    rows = db.execute(text(f"{COLS} {LIST} ORDER BY {order} LIMIT 20 OFFSET :off"), p).mappings().all()
    return {"items": [{**r, "balance": num(r["balance"])} for r in rows], "total": t["n"],
            "total_balance": num(t["total"]), "page": page, "pages": max(1, -(-t["n"] // 20))}


@router.get("/students.csv")
def students_csv(q: str = "", balance_only: bool = False, course_id: int | None = None, year_level: int | None = None,
                 status: str | None = None, pay: str | None = None, db: Session = Depends(get_db), _: User = Depends(staff)):
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["Student No.", "Name", "Course", "Year", "Status", "Balance"])
    safe = lambda v: "'" + v if isinstance(v, str) and v[:1] in "=+-@" and len(v) > 1 else v  # iwas Excel formula
    for r in db.execute(text(f"{COLS} {LIST} ORDER BY s.last_name, s.first_name"),
                        _filters(q, balance_only, course_id, year_level, status, pay)).mappings():
        w.writerow([safe(r[k]) for k in ("student_number", "name", "course", "year_level", "status", "balance")])
    return Response("\ufeff" + out.getvalue(), media_type="text/csv")


def _student(db: Session, sid: int, lock: bool = False):
    r = db.execute(text(f"""{COLS}, s.course_id, a.id AS account_id, a.account_number FROM students s
        JOIN accounts a ON a.student_id = s.id LEFT JOIN courses c ON c.id = s.course_id
        WHERE s.id = :i AND s.deleted_at IS NULL {"FOR UPDATE OF a" if lock else ""}"""), {"i": sid}).mappings().first()
    if not r:
        raise HTTPException(404, "Student not found.")
    return r


@router.get("/students/{sid}")
def ledger(sid: int, db: Session = Depends(get_db), _: User = Depends(staff)):
    s = _student(db, sid)
    a = _assessment(db, sid)
    tx = db.execute(text(f"SELECT {TX_COLS} FROM transactions t WHERE t.student_id = :i ORDER BY t.created_at DESC, t.id DESC"),
                    {"i": sid}).mappings().all()
    return {"student": {**s, "balance": num(s["balance"])},
            "assessment": {"number": a["assessment_number"], "school_year": a["school_year"], "semester": a["semester"],
                           "total": num(a["total_assessment"])} if a else None,
            "terms": [_term_out(t) for t in _terms(db, a["id"])] if a else [],
            "transactions": [_tx_out(r) for r in tx]}


class AssessIn(BaseModel):
    school_year: str = Field(pattern=r"^\d{4}-\d{4}$")
    semester: int = Field(ge=1, le=3)
    year_level: int = Field(ge=1, le=6)
    subject_ids: list[int] = Field(default_factory=list, max_length=40)  # picked subjects (preferred)
    lec_units: Decimal = Field(0, ge=0, le=50)  # manual fallback when no subjects are picked
    lab_subjects: int = Field(0, ge=0, le=20)
    nstp_units: Decimal = Field(0, ge=0, le=10)
    discount_percent: Decimal = Field(0, ge=0, le=100)
    discount_name: str = Field("", max_length=100)
    save: bool = False  # False = preview only


def _round(c: Decimal) -> int:
    return int(c.quantize(Decimal(1), ROUND_HALF_UP))


def _picked(db: Session, ids: list[int]):
    ids = sorted(set(ids))
    if not ids:
        return []
    rows = db.execute(text("""SELECT id, code, name, lec_units, lab_units, is_nstp FROM subjects
        WHERE id = ANY(CAST(:ids AS bigint[])) AND is_active ORDER BY id"""), {"ids": ids}).mappings().all()
    if len(rows) != len(ids):
        raise HTTPException(400, "One or more selected subjects are no longer available.")
    return rows


def _compute(db: Session, b: AssessIn):
    """Same rules as the old system (AssessmentService::compute):
    tuition = (billable lec + NSTP units) x rate. Discount % applies to all lec units incl. NSTP,
    except 100% = every non-NSTP lec unit waived and NSTP billed in full.
    Lab = lab subjects x lab fee, plus the entrepreneurship fee once if there is any lab subject.
    Lab and miscellaneous fees are never discounted. All math in whole cents."""
    fees = db.execute(text("SELECT code, name, category, amount FROM fee_settings WHERE is_active ORDER BY sort_order")).mappings().all()
    rate = {f["code"]: _cents(f["amount"]) for f in fees}
    terms = [f for f in fees if f["category"] == "term"]
    if "tuition_per_unit" not in rate or len(terms) < 2:
        raise HTTPException(409, "Fee settings are missing. Run database/005_fee_settings.sql.")
    unit = rate["tuition_per_unit"]

    subs = _picked(db, b.subject_ids)
    if subs:
        lec = sum((s["lec_units"] for s in subs if not s["is_nstp"]), Decimal(0))
        nstp = sum((s["lec_units"] for s in subs if s["is_nstp"]), Decimal(0))
        labs = sum(1 for s in subs if not s["is_nstp"] and s["lab_units"] > 0)
    else:
        lec, nstp, labs = b.lec_units, b.nstp_units, b.lab_subjects

    raw = _round((lec + nstp) * unit)
    disc = _round(lec * unit) if b.discount_percent == 100 else _round(raw * b.discount_percent / 100)
    tuition = raw - disc
    lab_fee = labs * rate.get("lab_fee_per_subject", 0)
    entrep = rate.get("entrepreneurship_fee", 0) if labs else 0
    lab = lab_fee + entrep
    misc_items = [f for f in fees if f["category"] in ("miscellaneous", "other")]
    misc = sum(_cents(f["amount"]) for f in misc_items)
    base, used, plan = tuition + lab, 0, []
    for i, t in enumerate(terms):
        if i == 0:
            amt = misc
        elif i == len(terms) - 1:
            amt = base - used
        else:
            amt = _round(base * t["amount"] / 100)
            used += amt
        plan.append({"term_name": t["name"], "percentage": float(t["amount"]), "amount": amt / 100})

    lab_each = rate.get("lab_fee_per_subject", 0)
    lines = [{"id": s["id"], "code": s["code"], "name": s["name"], "lec_units": float(s["lec_units"]),
              "lab_units": float(s["lab_units"]), "is_nstp": s["is_nstp"],
              "tuition": _round(s["lec_units"] * unit) / 100,
              "lab": (lab_each / 100) if (s["lab_units"] > 0 and not s["is_nstp"]) else 0} for s in subs]
    return {"raw_tuition": raw / 100, "tuition": tuition / 100, "discount": disc / 100,
            "lab_fee": lab_fee / 100, "entrepreneurship_fee": entrep / 100, "lab": lab / 100, "misc": misc / 100,
            "total": (base + misc) / 100, "terms": plan,
            "units": {"lec": float(lec), "nstp": float(nstp), "lab_subjects": labs},
            "subjects": lines,
            "breakdown": [{"name": f["name"], "amount": float(f["amount"])} for f in misc_items]}


@router.post("/students/{sid}/assessment")
def assess(sid: int, b: AssessIn, db: Session = Depends(get_db), user: User = Depends(only("Accounting Staff"))):
    s = _student(db, sid, lock=True)
    c = _compute(db, b)
    if not b.save:
        return c
    if s["balance"] > 0:
        raise HTTPException(409, f"This student still owes ₱{s['balance']:,.2f}. The balance must be paid before a new assessment is created.")
    term = db.execute(text("""INSERT INTO academic_terms (school_year, semester) VALUES (:y, :s)
        ON CONFLICT (school_year, semester) DO UPDATE SET school_year = EXCLUDED.school_year RETURNING id"""),
        {"y": b.school_year, "s": b.semester}).scalar_one()
    if db.execute(text("SELECT 1 FROM student_assessments WHERE student_id=:i AND term_id=:t AND status <> 'cancelled'"),
                  {"i": sid, "t": term}).first():
        raise HTTPException(409, "This student already has an assessment for this semester.")
    db.execute(text("UPDATE student_assessments SET status='completed' WHERE student_id=:i AND status='active'"), {"i": sid})
    dtype = "full" if b.discount_percent == 100 else ("percentage" if b.discount_percent > 0 else None)
    aid = db.execute(text("""INSERT INTO student_assessments (assessment_number, student_id, term_id, course_id, year_level,
        tuition_fee, other_fees, discount_type, discount_name, discount_amount, total_assessment, fee_breakdown, created_by)
        VALUES (:n,:i,:t,:c,:yl,:tf,:of,:dt,:dn,:da,:tot,CAST(:fb AS jsonb),:u) RETURNING id"""),
        {"n": f"ASM-{date.today().year}-{uuid.uuid4().hex[:8].upper()}", "i": sid, "t": term, "c": s["course_id"],
         "yl": b.year_level, "tf": c["tuition"], "of": round(c["lab"] + c["misc"], 2), "dt": dtype,
         "dn": b.discount_name or None, "da": c["discount"], "tot": c["total"],
         "fb": json.dumps(c["breakdown"]), "u": user.id}).scalar_one()
    for l in c["subjects"]:
        db.execute(text("""INSERT INTO assessment_subjects (assessment_id, subject_id, lec_units, lab_units, amount)
            VALUES (:a,:s,:lu,:bu,:m)"""),
            {"a": aid, "s": l["id"], "lu": l["lec_units"], "bu": l["lab_units"], "m": round(l["tuition"] + l["lab"], 2)})
    for n, t in enumerate(c["terms"], 1):
        db.execute(text("""INSERT INTO student_payment_terms (assessment_id, term_name, term_order, percentage, amount, balance, status)
            VALUES (:a,:n,:o,:p,:m,:m,CAST(:s AS term_status))"""),
            {"a": aid, "n": t["term_name"], "o": n, "p": t["percentage"], "m": t["amount"], "s": "pending" if t["amount"] else "paid"})
    db.execute(text("""INSERT INTO transactions (account_id, student_id, assessment_id, term_id, kind, category, description,
        amount, status, reference, recorded_by) VALUES (:ac,:i,:a,:t,'charge','assessment','Assessment',:m,'paid',:r,:u)"""),
        {"ac": s["account_id"], "i": sid, "a": aid, "t": term, "m": c["total"], "r": f"ASMT-{uuid.uuid4().hex[:10].upper()}", "u": user.id})
    db.execute(text("UPDATE accounts SET balance=:m WHERE id=:ac"), {"m": c["total"], "ac": s["account_id"]})
    db.execute(text("UPDATE students SET year_level=:y WHERE id=:i"), {"y": b.year_level, "i": sid})
    db.commit()
    return {**c, "assessment_id": aid}


# ------------------------------------------------------------ assessments page
@router.get("/assessments")
def assessments(q: str = "", status: str = "", page: int = Query(1, ge=1),
                db: Session = Depends(get_db), _: User = Depends(staff)):
    p = {"q": f"%{q.strip()}%", "st": status, "off": (page - 1) * 20}
    frm = """FROM student_assessments a JOIN students s ON s.id = a.student_id
        JOIN academic_terms t ON t.id = a.term_id LEFT JOIN courses c ON c.id = a.course_id
        WHERE (:q = '%%' OR s.student_number ILIKE :q OR a.assessment_number ILIKE :q
               OR (s.last_name || ' ' || s.first_name) ILIKE :q OR (s.first_name || ' ' || s.last_name) ILIKE :q)
        AND (:st = '' OR CAST(a.status AS text) = :st)"""
    total = db.execute(text(f"SELECT count(*) {frm}"), p).scalar_one()
    rows = db.execute(text(f"""SELECT a.id, a.assessment_number AS number, s.id AS student_id, s.student_number,
        s.last_name || ', ' || s.first_name AS student, coalesce(c.code, '-') AS course, a.year_level,
        t.school_year, t.semester, a.discount_name, a.discount_amount, a.total_assessment AS total,
        CAST(a.status AS text) AS status, a.created_at {frm}
        ORDER BY a.created_at DESC, a.id DESC LIMIT 20 OFFSET :off"""), p).mappings().all()
    return {"items": [{**r, "discount_amount": num(r["discount_amount"]), "total": num(r["total"])} for r in rows],
            "total": total, "page": page, "pages": max(1, -(-total // 20))}


@router.get("/assessments/options")
def assessment_options(db: Session = Depends(get_db), _: User = Depends(staff)):
    """Live rates from Fee Settings, for the New Assessment page."""
    fees = db.execute(text("SELECT code, name, category, amount FROM fee_settings WHERE is_active ORDER BY sort_order")).mappings().all()
    rate = {f["code"]: float(f["amount"]) for f in fees}
    misc = [{"name": f["name"], "amount": float(f["amount"])} for f in fees if f["category"] in ("miscellaneous", "other")]
    return {"tuition_per_unit": rate.get("tuition_per_unit", 0), "lab_fee_per_subject": rate.get("lab_fee_per_subject", 0),
            "entrepreneurship_fee": rate.get("entrepreneurship_fee", 0), "misc_items": misc,
            "misc_total": round(sum(m["amount"] for m in misc), 2)}


@router.get("/assessments/student-search")
def assessment_student_search(q: str = "", db: Session = Depends(get_db), _: User = Depends(staff)):
    if len(q.strip()) < 2:
        return []
    rows = db.execute(text("""SELECT s.id, s.student_number, s.last_name || ', ' || s.first_name AS name, s.course_id,
        coalesce(c.code, '-') AS course, s.year_level, a.balance
        FROM students s JOIN accounts a ON a.student_id = s.id LEFT JOIN courses c ON c.id = s.course_id
        WHERE s.deleted_at IS NULL AND (s.student_number ILIKE :q OR (s.last_name || ' ' || s.first_name) ILIKE :q
              OR (s.first_name || ' ' || s.last_name) ILIKE :q)
        ORDER BY s.last_name, s.first_name LIMIT 8"""), {"q": f"%{q.strip()}%"}).mappings().all()
    return [{**r, "balance": num(r["balance"])} for r in rows]


@router.get("/assessments/curriculum")
def assessment_curriculum(course_id: int, year_level: int = Query(ge=1, le=6), semester: int = Query(ge=1, le=3),
                          db: Session = Depends(get_db), _: User = Depends(staff)):
    """Subjects of one curriculum preset (course, year level, semester) for the assessment form."""
    rows = db.execute(text("""SELECT id, code, name, lec_units, lab_units, is_nstp FROM subjects
        WHERE course_id = :c AND year_level = :y AND semester = :s AND is_active ORDER BY id"""),
        {"c": course_id, "y": year_level, "s": semester}).mappings().all()
    return [{**r, "lec_units": float(r["lec_units"]), "lab_units": float(r["lab_units"])} for r in rows]


class PayIn(BaseModel):
    amount: Decimal = Field(gt=0, decimal_places=2)
    or_number: str = Field(min_length=1, max_length=50)
    method: str = Field("cash", pattern="^(cash|gcash|bank)$")


@router.post("/students/{sid}/payments", status_code=201)
def cashier_payment(sid: int, b: PayIn, db: Session = Depends(get_db), user: User = Depends(only("Cashier"))):
    s = _student(db, sid, lock=True)
    a = _assessment(db, sid)
    if not a:
        raise HTTPException(409, "Wala pang assessment ang student.")
    terms = _terms(db, a["id"], lock=True)
    unpaid = [t for t in terms if t["balance"] > 0]
    pending = sum(_cents(r["amount"]) for r in _open_payments(db, sid))
    if not unpaid or _cents(b.amount) > sum(_cents(t["balance"]) for t in unpaid) - pending:
        raise HTTPException(409, "Sobra sa puwedeng bayaran (tingnan kung may online payment na naghihintay ng approval).")
    bal, st, remarks, cf, ca, rows = _allocate(terms, unpaid[0]["id"], _cents(b.amount))
    for t in terms:
        i = t["id"]
        db.execute(text("""UPDATE student_payment_terms SET balance=:b, status=CAST(:s AS term_status),
            paid_at=CASE WHEN CAST(:s AS text)='paid' THEN coalesce(paid_at, now()) ELSE paid_at END,
            remarks=coalesce(:r,remarks), carryover_from_term_id=coalesce(:cf,carryover_from_term_id),
            carryover_amount=coalesce(:ca,carryover_amount) WHERE id=:i"""),
            {"b": Decimal(bal[i]) / 100, "s": st[i], "r": remarks.get(i), "cf": cf.get(i),
             "ca": Decimal(ca.get(i, 0)) / 100 if i in ca else None, "i": i})
    try:
        tid = db.execute(text("""INSERT INTO transactions (account_id, student_id, assessment_id, term_id, kind, category,
            description, amount, status, reference, or_number, payment_channel, recorded_by, paid_at, meta)
            VALUES (:ac,:i,:a,:t,'payment','tuition',:d,:m,'paid',:ref,:orn,:ch,:u,now(),CAST(:meta AS jsonb)) RETURNING id"""),
            {"ac": s["account_id"], "i": sid, "a": a["id"], "t": a["term_id"], "d": f"{unpaid[0]['term_name']} payment",
             "m": b.amount, "ref": f"PAY-{uuid.uuid4().hex[:12].upper()}", "orn": b.or_number.strip(), "ch": b.method, "u": user.id,
             "meta": json.dumps({"allocation": rows, "approved_by": user.full_name})}).scalar_one()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Nagamit na ang OR number na ito.")
    db.execute(text("""INSERT INTO payments (student_id, assessment_id, transaction_id, amount, payment_method,
        reference_number, received_by, paid_at) VALUES (:i,:a,:t,:m,:pm,:r,:u,now())"""),
        {"i": sid, "a": a["id"], "t": tid, "m": b.amount, "pm": "bank_transfer" if b.method == "bank" else b.method, "r": b.or_number.strip(), "u": user.id})
    db.execute(text("UPDATE accounts SET balance=greatest(balance-:m,0) WHERE id=:ac"), {"m": b.amount, "ac": s["account_id"]})
    db.commit()
    return {"id": tid}