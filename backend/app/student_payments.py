"""Student: My Account, Make Payment, Transaction History  +  Accounting: payment verification.

Flow (kapareho ng lumang system):
  student submit  ->  awaiting_proof (walang resibo pa)  ->  awaiting_approval (may resibo na)
  accounting approve ->  paid  (naa-apply sa payment terms, may OR number)
  accounting reject  ->  failed (malaya na ulit ang term para makapag-submit ang student)
"""
import json
import mimetypes
import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path
from urllib.parse import quote

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .deps import require_roles
from .models import User
from .notify import notify_student, peso
from .portal import SEMESTER_LABEL, YEAR_LABEL, num
from .registration import ALLOWED_EXT, MAX_FILE_BYTES, field_error

router = APIRouter(prefix="/api/student", tags=["student-payments"])
accounting_router = APIRouter(prefix="/api/accounting/payments", tags=["payment-verification"])

STORAGE_ROOT = Path(__file__).resolve().parent.parent / "storage"
PROOF_DIR = STORAGE_ROOT / "payments"

OPEN_STATES = ("awaiting_proof", "awaiting_approval")
METHOD_CHANNEL = {"bank_transfer": "bank", "gcash": "gcash"}
METHOD_LABEL = {"bank_transfer": "Bank Transfer", "gcash": "GCash"}
KINDS = {"charge", "payment", "adjustment", "refund"}
STATES = {"pending", "awaiting_proof", "awaiting_approval", "paid", "failed", "cancelled"}

verifiers = require_roles("accounting", "administrator")
student_only = require_roles("student")


# ------------------------------------------------------------------ helpers
def _cents(v) -> int:
    return int((Decimal(str(v or 0)) * 100).to_integral_value())


def _pesos(c: int) -> float:
    return c / 100


def _iso(dt) -> str | None:
    return dt.isoformat() if dt else None


def _me(db: Session, user: User):
    row = db.execute(
        text(
            """SELECT s.id, s.student_number, s.first_name, s.last_name, s.year_level,
                      a.id AS account_id, a.account_number, c.name AS course
               FROM students s
               LEFT JOIN accounts a ON a.student_id = s.id
               LEFT JOIN courses c ON c.id = s.course_id
               WHERE s.user_id = :uid"""
        ),
        {"uid": user.id},
    ).mappings().first()
    if not row or not row["account_id"]:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Student account not found.")
    return row


def _assessment(db: Session, sid: int):
    return db.execute(
        text(
            """SELECT a.id, a.assessment_number, a.total_assessment, a.tuition_fee, a.other_fees,
                      a.discount_name, a.discount_amount, a.fee_breakdown, a.status::text AS status,
                      a.year_level, a.created_at, a.term_id, t.school_year, t.semester
               FROM student_assessments a JOIN academic_terms t ON t.id = a.term_id
               WHERE a.student_id = :sid AND a.status = 'active'
               ORDER BY t.is_current DESC, a.created_at DESC LIMIT 1"""
        ),
        {"sid": sid},
    ).mappings().first()


def _terms(db: Session, aid: int, lock: bool = False):
    sql = """SELECT id, term_name, term_order, percentage, amount, balance, due_date, status::text AS status,
                    remarks, paid_at
             FROM student_payment_terms WHERE assessment_id = :aid ORDER BY term_order"""
    if lock:
        sql += " FOR UPDATE"
    return [dict(r) for r in db.execute(text(sql), {"aid": aid}).mappings().all()]


def _term_out(t: dict) -> dict:
    return {
        "id": t["id"], "term_name": t["term_name"], "term_order": t["term_order"],
        "percentage": num(t["percentage"]), "amount": num(t["amount"]), "balance": num(t["balance"]),
        "due_date": t["due_date"].isoformat() if t["due_date"] else None,
        "status": t["status"], "remarks": t["remarks"], "paid_date": _iso(t["paid_at"]),
    }


def _tx_out(r, detail: bool = False) -> dict:
    meta = r["meta"] or {}
    out = {
        "id": r["id"], "reference": r["reference"] or "-", "or_number": r["or_number"],
        "kind": r["kind"], "category": r["category"], "description": r["description"],
        "amount": num(r["amount"]), "status": r["status"], "payment_channel": r["payment_channel"],
        "term_name": meta.get("selected_term_name"), "selected_term_id": meta.get("selected_term_id"),
        "bank_reference": (meta.get("student_reference") if meta.get("gateway_verified") else meta.get("bank_reference")),
        "gateway_id": meta.get("bank_reference") if meta.get("gateway_verified") else None, "has_proof": bool(meta.get("proof_path")), "gateway_verified": bool(meta.get("gateway_verified")),
        "rejection_reason": meta.get("rejection_reason"),
        "created_at": _iso(r["created_at"]), "paid_at": _iso(r["paid_at"]),
    }
    if detail:
        out["notes"] = meta.get("notes")
        out["declared_paid_date"] = meta.get("declared_paid_date")
        out["allocation"] = meta.get("allocation", [])
        out["approved_by"] = meta.get("approved_by")
    return out


TX_COLS = """t.id, t.reference, t.or_number, t.kind::text AS kind, t.category, t.description, t.amount,
             t.status::text AS status, t.payment_channel, t.meta, t.created_at, t.paid_at"""


async def _save_proof(db: Session, upload: UploadFile, student_id: int) -> tuple[str, str]:
    """Sa database sinasave ang resibo: nabubura ang files sa Render free kapag nag-redeploy o nag-sleep."""
    ext = Path(upload.filename or "").suffix.lower()
    if ext not in ALLOWED_EXT:
        raise field_error("proof", "The proof must be a JPG, PNG or PDF.")
    data = await upload.read()
    if not data:
        raise field_error("proof", "The file is empty.")
    if len(data) > MAX_FILE_BYTES:
        raise field_error("proof", "The file may not be greater than 5MB.")
    path = f"payments/{student_id}/proof-{uuid.uuid4().hex}{ext}"
    db.execute(text("INSERT INTO payment_proofs (path, content) VALUES (:p, :c)"), {"p": path, "c": data})
    return path, upload.filename or Path(path).name


def _proof_file(db: Session, meta: dict) -> Response:
    rel = (meta or {}).get("proof_path")
    if not rel:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No proof of payment uploaded.")
    rel = rel.replace("\\", "/")  # lumang path na galing Windows
    data = db.execute(text("SELECT content FROM payment_proofs WHERE path = :p"), {"p": rel}).scalar()
    if data is None:
        path = (STORAGE_ROOT / rel).resolve()  # mga lumang upload na nasa disk pa
        if PROOF_DIR.resolve() not in path.parents or not path.is_file():
            raise HTTPException(status.HTTP_404_NOT_FOUND, "File not found. Please upload the proof again.")
        data = path.read_bytes()
    name = meta.get("proof_name") or Path(rel).name
    return Response(
        content=bytes(data),
        media_type=mimetypes.guess_type(rel)[0] or "application/octet-stream",
        headers={"Content-Disposition": f"inline; filename*=UTF-8''{quote(name)}"},
    )


def _open_payments(db: Session, sid: int):
    return db.execute(
        text(
            f"""SELECT {TX_COLS} FROM transactions t
                WHERE t.student_id = :sid AND t.kind = 'payment' AND t.status IN ('awaiting_proof', 'awaiting_approval')
                ORDER BY t.created_at DESC, t.id DESC"""
        ),
        {"sid": sid},
    ).mappings().all()


# ================================================================== STUDENT
@router.get("/payment-methods")
def payment_methods(_: User = Depends(student_only)):
    s = settings
    return {
        "methods": [
            {"value": "bank_transfer", "label": "Bank Transfer", "bank_name": s.BANK_NAME,
             "account_name": s.BANK_ACCOUNT_NAME, "account_number": s.BANK_ACCOUNT_NUMBER},
            {"value": "gcash", "label": "GCash", "bank_name": "GCash",
             "account_name": s.GCASH_NAME, "account_number": s.GCASH_NUMBER},
        ]
    }


@router.get("/account")
def my_account(db: Session = Depends(get_db), user: User = Depends(student_only)):
    me = _me(db, user)
    a = _assessment(db, me["id"])
    terms = _terms(db, a["id"]) if a else []
    subjects = []
    if a:
        subjects = [
            {**dict(r), "lec_units": num(r["lec_units"]), "lab_units": num(r["lab_units"]), "total_units": num(r["total_units"]), "amount": num(r["amount"])}
            for r in db.execute(
                text(
                    """SELECT s.code, s.name, x.lec_units, x.lab_units, x.lec_units + x.lab_units AS total_units, x.amount
                       FROM assessment_subjects x JOIN subjects s ON s.id = x.subject_id
                       WHERE x.assessment_id = :aid ORDER BY s.code"""
                ),
                {"aid": a["id"]},
            ).mappings().all()
        ]
    paid = db.execute(
        text(
            """SELECT coalesce(sum(amount), 0) AS total, count(*) AS n FROM transactions
               WHERE student_id = :sid AND kind = 'payment' AND status = 'paid'
                 AND (CAST(:aid AS bigint) IS NULL OR assessment_id = CAST(:aid AS bigint))"""
        ),
        {"sid": me["id"], "aid": a["id"] if a else None},
    ).mappings().first()
    pending = [_tx_out(r) for r in _open_payments(db, me["id"])]
    total_fees = num(a["total_assessment"]) if a else 0
    remaining = sum(num(t["balance"]) for t in terms) if terms else max(total_fees - num(paid["total"]), 0)
    return {
        "student": {
            "id": me["id"], "name": f"{me['first_name']} {me['last_name']}", "student_number": me["student_number"],
            "account_number": me["account_number"], "course": me["course"] or "-",
            "year_level": YEAR_LABEL.get(me["year_level"], "-"),
        },
        "assessment": (
            {
                "id": a["id"], "assessment_number": a["assessment_number"], "status": a["status"],
                "school_year": a["school_year"], "semester": SEMESTER_LABEL.get(a["semester"], str(a["semester"])),
                "year_level": YEAR_LABEL.get(a["year_level"], str(a["year_level"])),
                "tuition_fee": num(a["tuition_fee"]), "other_fees": num(a["other_fees"]),
                "discount_name": a["discount_name"], "discount_amount": num(a["discount_amount"]),
                "total_assessment": total_fees, "fee_breakdown": a["fee_breakdown"] or [],
                "created_at": _iso(a["created_at"]),
            }
            if a else None
        ),
        "paymentTerms": [_term_out(t) for t in terms],
        "subjects": subjects,
        "pendingPayments": pending,
        "stats": {
            "total_assessment": total_fees, "total_paid": num(paid["total"]), "paid_count": paid["n"],
            "remaining_balance": remaining,
            "pending_amount": sum(p["amount"] for p in pending),
        },
    }


@router.get("/transactions")
def my_transactions(
    kind: str | None = None,
    status_: str | None = Query(None, alias="status"),
    q: str | None = Query(None, max_length=100),
    page: int = Query(1, ge=1),
    page_size: int = Query(15, ge=5, le=50),
    db: Session = Depends(get_db),
    user: User = Depends(student_only),
):
    me = _me(db, user)
    where, params = ["t.student_id = :sid"], {"sid": me["id"]}
    if kind:
        if kind not in KINDS:
            raise HTTPException(422, "Invalid type.")
        where.append("t.kind = CAST(:kind AS txn_kind)")
        params["kind"] = kind
    if status_:
        if status_ not in STATES:
            raise HTTPException(422, "Invalid status.")
        where.append("t.status = CAST(:st AS txn_status)")
        params["st"] = status_
    if q and q.strip():
        where.append("(t.reference ILIKE :q OR t.or_number ILIKE :q OR t.description ILIKE :q OR t.meta->>'bank_reference' ILIKE :q OR t.meta->>'student_reference' ILIKE :q)")
        params["q"] = f"%{q.strip()}%"
    w = " AND ".join(where)
    total = db.execute(text(f"SELECT count(*) FROM transactions t WHERE {w}"), params).scalar() or 0
    rows = db.execute(
        text(f"SELECT {TX_COLS} FROM transactions t WHERE {w} ORDER BY t.created_at DESC, t.id DESC LIMIT :lim OFFSET :off"),
        {**params, "lim": page_size, "off": (page - 1) * page_size},
    ).mappings().all()
    s = db.execute(
        text(
            """SELECT
                 coalesce(sum(amount) FILTER (WHERE kind = 'payment' AND status = 'paid'), 0)  AS paid,
                 coalesce(sum(amount) FILTER (WHERE kind = 'payment' AND status IN ('awaiting_proof', 'awaiting_approval')), 0) AS pending,
                 count(*) FILTER (WHERE kind = 'payment' AND status = 'failed') AS failed,
                 count(*) AS n
               FROM transactions WHERE student_id = :sid"""
        ),
        {"sid": me["id"]},
    ).mappings().first()
    return {
        "items": [_tx_out(r) for r in rows],
        "total": total, "page": page, "pages": max(1, -(-total // page_size)),
        "summary": {"total_paid": num(s["paid"]), "pending_amount": num(s["pending"]), "failed_count": s["failed"], "count": s["n"]},
    }


def _own_tx(db: Session, me, tx_id: int, lock: bool = False):
    r = db.execute(
        text(f"SELECT {TX_COLS} FROM transactions t WHERE t.id = :id AND t.student_id = :sid" + (" FOR UPDATE OF t" if lock else "")),
        {"id": tx_id, "sid": me["id"]},
    ).mappings().first()
    if not r:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Transaction not found.")
    return r


@router.get("/transactions/{tx_id}")
def my_transaction(tx_id: int, db: Session = Depends(get_db), user: User = Depends(student_only)):
    me = _me(db, user)
    r = _own_tx(db, me, tx_id)
    out = _tx_out(r, detail=True)
    out["student"] = {"name": f"{me['first_name']} {me['last_name']}", "student_number": me["student_number"], "course": me["course"] or "-"}
    return out


@router.post("/payments", status_code=201)
async def submit_payment(
    amount: Decimal = Form(...),
    selected_term_id: int = Form(...),
    payment_method: str = Form("bank_transfer"),
    reference_number: str = Form(""),
    paid_at: date | None = Form(None),
    notes: str = Form(""),
    proof: UploadFile | None = File(None),
    db: Session = Depends(get_db),
    user: User = Depends(student_only),
):
    me = _me(db, user)
    if payment_method not in METHOD_CHANNEL:
        raise field_error("payment_method", "Please select a valid payment method.")
    ref = reference_number.strip()
    if not ref:
        raise field_error("reference_number", "Please enter your payment reference number.")
    if len(ref) > 100:
        raise field_error("reference_number", "The reference number is too long.")
    if amount != amount.quantize(Decimal("0.01")) or amount <= 0:
        raise field_error("amount", "Please enter a valid amount (up to 2 decimal places).")
    declared = paid_at or date.today()
    if declared > date.today():
        raise field_error("paid_at", "The payment date cannot be in the future.")

    # i-lock ang account para hindi mag-double submit kapag sabay ang request
    db.execute(text("SELECT id FROM accounts WHERE id = :a FOR UPDATE"), {"a": me["account_id"]})
    a = _assessment(db, me["id"])
    if not a:
        raise HTTPException(status.HTTP_409_CONFLICT, "No active assessment found. Please contact the accounting office.")
    terms = _terms(db, a["id"])
    outstanding = sum(_cents(t["balance"]) for t in terms)
    if outstanding <= 0:
        raise HTTPException(status.HTTP_409_CONFLICT, "Your account has no outstanding balance.")
    open_rows = _open_payments(db, me["id"])
    pending_c = sum(_cents(r["amount"]) for r in open_rows)
    effective = max(0, outstanding - pending_c)
    if effective <= 0:
        raise HTTPException(status.HTTP_409_CONFLICT, "Your full outstanding balance is already awaiting approval.")

    unpaid = [t for t in terms if _cents(t["balance"]) > 0]
    term = next((t for t in terms if t["id"] == selected_term_id), None)
    if not term or _cents(term["balance"]) <= 0:
        raise field_error("selected_term_id", "Please select a term with an outstanding balance.")
    if term["id"] != unpaid[0]["id"]:
        raise field_error("selected_term_id", f"Terms must be paid in order. Pay {unpaid[0]['term_name']} first.")
    if any((r["meta"] or {}).get("selected_term_id") == term["id"] for r in open_rows):
        raise field_error("selected_term_id", f"A payment for {term['term_name']} is already pending.")
    if _cents(amount) > effective:
        raise field_error("amount", f"Amount exceeds your payable balance of ₱{_pesos(effective):,.2f}.")

    dup = db.execute(
        text(
            """SELECT 1 FROM transactions WHERE (lower(meta->>'bank_reference') = lower(:r) OR lower(meta->>'student_reference') = lower(:r))
               AND status NOT IN ('failed', 'cancelled') LIMIT 1"""
        ),
        {"r": ref},
    ).first()
    if dup:
        raise field_error("reference_number", "This reference number was already submitted.")

    proof_path = proof_name = None
    if proof is not None and proof.filename:
        proof_path, proof_name = await _save_proof(db, proof, me["id"])

    meta = {
        "selected_term_id": term["id"], "selected_term_name": term["term_name"], "bank_reference": ref,
        "notes": notes.strip()[:255] or None, "declared_paid_date": declared.isoformat(),
        "method": payment_method, "proof_path": proof_path, "proof_name": proof_name,
    }
    try:
        tx_id = db.execute(
            text(
                """INSERT INTO transactions (account_id, student_id, assessment_id, term_id, kind, category, description,
                                             amount, status, reference, payment_channel, meta)
                   VALUES (:acc, :sid, :aid, :tid, 'payment', 'tuition', :d, :amt, CAST(:st AS txn_status), :ref, :ch, CAST(:meta AS jsonb))
                   RETURNING id"""
            ),
            {
                "acc": me["account_id"], "sid": me["id"], "aid": a["id"], "tid": a["term_id"],
                "d": f"{term['term_name']} payment", "amt": amount,
                "st": "awaiting_approval" if proof_path else "awaiting_proof",
                "ref": f"PAY-{date.today().year}-{me['id']:04d}-{uuid.uuid4().hex[:8].upper()}",
                "ch": METHOD_CHANNEL[payment_method], "meta": json.dumps(meta),
            },
        ).scalar_one()
        db.commit()
    except Exception:
        db.rollback()
        if proof_path:
            (STORAGE_ROOT / proof_path).unlink(missing_ok=True)
        raise
    return {"id": tx_id, "status": "awaiting_approval" if proof_path else "awaiting_proof"}


@router.post("/payments/{tx_id}/proof")
async def upload_proof(
    tx_id: int,
    proof: UploadFile = File(...),
    reference_number: str = Form(""),
    db: Session = Depends(get_db),
    user: User = Depends(student_only),
):
    me = _me(db, user)
    r = _own_tx(db, me, tx_id, lock=True)
    if r["kind"] != "payment" or r["status"] != "awaiting_proof":
        raise HTTPException(status.HTTP_409_CONFLICT, "This payment is not waiting for a proof of payment.")
    extra: dict = {}
    if (r["meta"] or {}).get("gateway_verified"):
        # Bayad online: kailangan pa rin ng reference no. + resibo ng student para ma-verify ng accounting
        ref = reference_number.strip()
        if not ref:
            raise field_error("reference_number", "Please enter the reference number from your payment receipt.")
        if len(ref) > 100:
            raise field_error("reference_number", "The reference number is too long.")
        dup = db.execute(
            text(
                """SELECT 1 FROM transactions WHERE id <> :id AND status NOT IN ('failed', 'cancelled')
                   AND (lower(meta->>'student_reference') = lower(:r) OR lower(meta->>'bank_reference') = lower(:r)) LIMIT 1"""
            ),
            {"id": tx_id, "r": ref},
        ).first()
        if dup:
            raise field_error("reference_number", "This reference number was already submitted.")
        extra["student_reference"] = ref
    path, name = await _save_proof(db, proof, me["id"])
    db.execute(
        text(
            """UPDATE transactions SET status = 'awaiting_approval',
                      meta = meta || CAST(:m AS jsonb) WHERE id = :id"""
        ),
        {"id": tx_id, "m": json.dumps({**extra, "proof_path": path, "proof_name": name, "proof_uploaded_at": datetime.now(timezone.utc).isoformat()})},
    )
    db.commit()
    return {"id": tx_id, "status": "awaiting_approval"}


@router.delete("/payments/{tx_id}")
def cancel_payment(tx_id: int, db: Session = Depends(get_db), user: User = Depends(student_only)):
    me = _me(db, user)
    r = _own_tx(db, me, tx_id, lock=True)
    if r["kind"] != "payment" or r["status"] != "awaiting_proof":
        raise HTTPException(status.HTTP_409_CONFLICT, "Only a payment without proof can be cancelled.")
    if (r["meta"] or {}).get("gateway_verified"):
        raise HTTPException(status.HTTP_409_CONFLICT, "This payment was already received online. Please upload your proof instead.")
    db.execute(text("UPDATE transactions SET status = 'cancelled' WHERE id = :id"), {"id": tx_id})
    db.commit()
    return {"id": tx_id, "status": "cancelled"}


@router.get("/payments/{tx_id}/proof")
def my_proof(tx_id: int, db: Session = Depends(get_db), user: User = Depends(student_only)):
    return _proof_file(db, _own_tx(db, _me(db, user), tx_id)["meta"])


# ============================================================ ACCOUNTING
def _allocate(terms: list[dict], start_id: int, amount_cents: int):
    """Sequential allocation + close-and-carry (kapareho ng allocatePaymentAcrossTerms ng lumang system).
    Lahat ng computation ay integer cents."""
    order = sorted(terms, key=lambda t: t["term_order"])
    start = next((t for t in order if t["id"] == start_id), None)
    if not start:
        raise ValueError("The selected payment term no longer exists.")
    bal = {t["id"]: _cents(t["balance"]) for t in order}
    st = {t["id"]: t["status"] for t in order}
    remarks, carry_from, carry_amt = {}, {}, {}
    eligible = [t for t in order if bal[t["id"]] > 0 and (t["id"] == start_id or t["term_order"] > start["term_order"])]
    if sum(bal[t["id"]] for t in eligible) < amount_cents:
        raise ValueError("The amount is greater than the remaining balance of the terms.")

    ledger, remaining = [], amount_cents
    for t in eligible:
        if remaining <= 0:
            break
        before = bal[t["id"]]
        applied = min(remaining, before)
        after = before - applied
        bal[t["id"]] = after
        st[t["id"]] = "paid" if after == 0 else "partial"
        ledger.append({
            "term_id": t["id"], "term_name": t["term_name"], "term_order": t["term_order"],
            "applied": _pesos(applied), "balance_before": _pesos(before), "balance_after": _pesos(after),
            "status_after": st[t["id"]], "carried_forward": 0, "carried_to_term": None,
        })
        remaining -= applied

    for e in ledger:
        if e["status_after"] != "partial":
            continue
        carry = _cents(e["balance_after"])
        nxt = next((t for t in order if t["term_order"] > e["term_order"] and bal[t["id"]] > 0), None)
        if nxt:  # may susunod na term: ilipat ang natira, isara ang term na ito
            bal[nxt["id"]] += carry
            remarks[nxt["id"]] = f"Carry-over of ₱{_pesos(carry):,.2f} from {e['term_name']}"
            carry_from[nxt["id"]], carry_amt[nxt["id"]] = e["term_id"], carry
            bal[e["term_id"]], st[e["term_id"]] = 0, "processed"
            e.update(status_after="processed", balance_after=0, carried_forward=_pesos(carry), carried_to_term=nxt["term_name"])
        else:  # huling term: hindi isinasara, natitira ang balance
            st[e["term_id"]] = "underpaid"
            e["status_after"] = "underpaid"
    return bal, st, remarks, carry_from, carry_amt, ledger


class RejectIn(BaseModel):
    reason: str = Field(min_length=3, max_length=500)


@accounting_router.get("")
def list_payments(
    status_: str = Query("awaiting_approval", alias="status"),
    q: str | None = Query(None, max_length=100),
    page: int = Query(1, ge=1),
    page_size: int = Query(15, ge=5, le=50),
    db: Session = Depends(get_db),
    _: User = Depends(verifiers),
):
    where, params = ["t.kind = 'payment'"], {}
    if status_ != "all":
        if status_ not in STATES:
            raise HTTPException(422, "Invalid status.")
        where.append("t.status = CAST(:st AS txn_status)")
        params["st"] = status_
    if q and q.strip():
        where.append("(t.reference ILIKE :q OR t.meta->>'bank_reference' ILIKE :q OR t.meta->>'student_reference' ILIKE :q OR s.student_number ILIKE :q OR s.last_name ILIKE :q OR s.first_name ILIKE :q)")
        params["q"] = f"%{q.strip()}%"
    w = " AND ".join(where)
    frm = "FROM transactions t JOIN students s ON s.id = t.student_id LEFT JOIN courses c ON c.id = s.course_id"
    total = db.execute(text(f"SELECT count(*) {frm} WHERE {w}"), params).scalar() or 0
    rows = db.execute(
        text(
            f"""SELECT {TX_COLS}, s.student_number, s.first_name || ' ' || s.last_name AS student_name, c.code AS course
                {frm} WHERE {w} ORDER BY t.created_at ASC, t.id ASC LIMIT :lim OFFSET :off"""
        ),
        {**params, "lim": page_size, "off": (page - 1) * page_size},
    ).mappings().all()
    counts = {r["status"]: r["n"] for r in db.execute(
        text("SELECT status::text AS status, count(*) AS n FROM transactions WHERE kind = 'payment' GROUP BY 1")).mappings().all()}
    return {
        "items": [{**_tx_out(r, detail=True), "student_number": r["student_number"], "student_name": r["student_name"], "course": r["course"]} for r in rows],
        "total": total, "page": page, "pages": max(1, -(-total // page_size)), "counts": counts,
    }


@accounting_router.get("/{tx_id}/proof")
def payment_proof(tx_id: int, db: Session = Depends(get_db), _: User = Depends(verifiers)):
    meta = db.execute(text("SELECT meta FROM transactions WHERE id = :id AND kind = 'payment'"), {"id": tx_id}).scalar()
    if meta is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Payment not found.")
    return _proof_file(db, meta)


def _lock_open_payment(db: Session, tx_id: int):
    r = db.execute(
        text("""SELECT id, account_id, student_id, assessment_id, amount, status::text AS status, meta
                FROM transactions WHERE id = :id AND kind = 'payment' FOR UPDATE"""),
        {"id": tx_id},
    ).mappings().first()
    if not r:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Payment not found.")
    if r["status"] != "awaiting_approval":
        raise HTTPException(status.HTTP_409_CONFLICT, "This payment is no longer awaiting approval.")
    return r


def cashier(db: Session = Depends(get_db), user: User = Depends(verifiers)) -> User:
    p = db.execute(text("SELECT position FROM accounting_staff WHERE user_id = :u"), {"u": user.id}).scalar()
    if user.role == "accounting" and (p or "").lower() in ("bookkeeper", "accounting staff"):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the Cashier can approve or reject payments.")
    return user


@accounting_router.post("/{tx_id}/approve")
def approve_payment(tx_id: int, tasks: BackgroundTasks, db: Session = Depends(get_db), user: User = Depends(cashier)):
    tx = _lock_open_payment(db, tx_id)
    meta = tx["meta"] or {}
    if not meta.get("proof_path"):  # bawal i-approve kapag walang proof of payment (pati online)
        raise HTTPException(status.HTTP_409_CONFLICT, "This payment has no proof of payment, so it cannot be approved.")
    terms = _terms(db, tx["assessment_id"], lock=True)
    try:
        bal, st, remarks, carry_from, carry_amt, ledger = _allocate(terms, meta.get("selected_term_id"), _cents(tx["amount"]))
    except ValueError as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e))

    for t in terms:
        i = t["id"]
        if bal[i] == _cents(t["balance"]) and st[i] == t["status"] and i not in remarks:
            continue
        db.execute(
            text(
                """UPDATE student_payment_terms SET balance = :b, status = CAST(:s AS term_status),
                          paid_at = CASE WHEN CAST(:s AS text) = 'paid' THEN now() ELSE paid_at END,
                          remarks = coalesce(:rem, remarks),
                          carryover_from_term_id = coalesce(:cf, carryover_from_term_id),
                          carryover_amount = coalesce(:ca, carryover_amount)
                   WHERE id = :id"""
            ),
            {"b": Decimal(bal[i]) / 100, "s": st[i], "rem": remarks.get(i), "cf": carry_from.get(i),
             "ca": Decimal(carry_amt[i]) / 100 if i in carry_amt else None, "id": i},
        )

    year = datetime.now(timezone.utc).year
    meta_add = {"allocation": ledger, "approved_by": user.full_name, "approved_at": datetime.now(timezone.utc).isoformat()}
    db.execute(
        text(
            """UPDATE transactions SET status = 'paid', paid_at = now(), or_number = :orn, recorded_by = :uid,
                      meta = meta || CAST(:m AS jsonb) WHERE id = :id"""
        ),
        {"id": tx_id, "uid": user.id, "orn": f"OR-{year}-{tx_id:06d}", "m": json.dumps(meta_add)},
    )
    db.execute(text("UPDATE accounts SET balance = greatest(balance - :a, 0) WHERE id = :acc"), {"a": tx["amount"], "acc": tx["account_id"]})
    db.execute(
        text(
            """INSERT INTO payments (student_id, assessment_id, transaction_id, amount, payment_method, reference_number,
                                    status, received_by, paid_at, provider_payload)
               VALUES (:sid, :aid, :tid, :amt, :pm, :ref, 'completed', :uid, now(), CAST(:pp AS jsonb))"""
        ),
        {"sid": tx["student_id"], "aid": tx["assessment_id"], "tid": tx_id, "amt": tx["amount"],
         "pm": meta.get("method", "bank_transfer"), "ref": meta.get("student_reference") or meta.get("bank_reference"), "uid": user.id,
         "pp": json.dumps(meta["provider_payload"]) if meta.get("provider_payload") else None},
    )
    left = sum(_cents(t["balance"]) for t in terms) - _cents(tx["amount"])  # natitira pagkatapos ng bayad na ito
    notify_student(
        db, tx["student_id"], "payment_approved", "Your payment was approved",
        f"We received and approved your payment of {peso(tx['amount'])} (official receipt OR-{year}-{tx_id:06d}). "
        + (f"Your remaining balance is {peso(max(left, 0) / 100)}." if left > 0 else "Your account is fully paid. Thank you!"),
        link="/student/transactions", ref_key=f"payment-approved:{tx_id}", tasks=tasks)
    db.commit()
    return {"id": tx_id, "status": "paid", "allocation": ledger}


@accounting_router.post("/{tx_id}/reject")
def reject_payment(tx_id: int, body: RejectIn, tasks: BackgroundTasks, db: Session = Depends(get_db), user: User = Depends(cashier)):
    tx = _lock_open_payment(db, tx_id)
    db.execute(
        text("UPDATE transactions SET status = 'failed', recorded_by = :uid, meta = meta || CAST(:m AS jsonb) WHERE id = :id"),
        {"id": tx_id, "uid": user.id, "m": json.dumps({"rejection_reason": body.reason.strip(), "rejected_by": user.full_name})},
    )
    notify_student(
        db, tx["student_id"], "payment_rejected", "Your payment was not approved",
        f"We could not approve your payment of {peso(tx['amount'])}. Reason: {body.reason.strip()}. "
        "You can submit a new payment from the Make Payment page.",
        link="/student/payment", ref_key=f"payment-rejected:{tx_id}", tasks=tasks)
    meta = tx["meta"] or {}
    if meta.get("gateway_verified"):  # natanggap na ang pera: ibalik nang buo bago i-commit ang reject
        from .paymongo import refund  # dito para iwas circular import
        rid = refund(meta["bank_reference"], _cents(tx["amount"]), body.reason.strip())
        db.execute(text("UPDATE transactions SET meta = meta || CAST(:m AS jsonb) WHERE id = :id"),
                   {"id": tx_id, "m": json.dumps({"paymongo_refund_id": rid})})
    db.commit()
    return {"id": tx_id, "status": "failed"}