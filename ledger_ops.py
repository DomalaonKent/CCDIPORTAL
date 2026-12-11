"""Adjustment, refund at void ng resibo (OR).

Lahat ng galaw ay naka-post sa ledger (transactions) at hindi binubura:
  - Adjustment (credit)  : binabawasan ang balance ng student (hal. late scholarship, maling singil). Accounting Staff.
  - Refund (debit)       : ibinalik na pera mula sa isang bayad na (OR). Tumataas ulit ang balance. Cashier.
  - Void                 : kinakansela ang maling OR / adjustment / refund. Nananatili ang row (status 'cancelled',
                           may dahilan at pangalan kung sino) at hindi na kasama sa ledger at reports. Cashier.

Pagkatapos ng bawat galaw, *ni-replay* ang lahat ng natitirang valid na bayad at adjustment sa mga payment term ng assessment
(parehong _allocate ng normal na bayad), kaya laging tama ang balance ng bawat term at ng account, kahit may carry-over.
"""
import json
import uuid
from decimal import Decimal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from .accounting import _student, only
from .db import get_db
from .manage import OVERDUE
from .models import User
from .notify import notify_student, peso
from .paymongo import refund
from .student_payments import _allocate, _assessment, _cents, _terms

router = APIRouter(prefix="/api/accounting", tags=["ledger-ops"])
cashier_only = only("Cashier")
assessor_only = only("Accounting Staff")


def replay(db: Session, aid: int) -> None:
    """Kalkulahin ulit ang mga payment term ng assessment mula sa simula gamit ang mga natitirang valid na bayad."""
    sid = db.execute(text("SELECT student_id FROM student_assessments WHERE id = :a"), {"a": aid}).scalar()
    work = [{**t, "balance": Decimal(t["amount"]), "status": "paid" if _cents(t["amount"]) == 0 else "pending"}
            for t in _terms(db, aid, lock=True)]
    ids = {t["id"] for t in work}
    extra = {t["id"]: {"remarks": None, "cf": None, "ca": None, "paid_at": None} for t in work}

    refunded = {r["pid"]: _cents(r["n"]) for r in db.execute(text("""SELECT (meta->>'refund_of')::bigint AS pid, sum(amount) AS n
        FROM transactions WHERE assessment_id = :a AND kind = 'refund' AND status = 'paid' GROUP BY 1"""), {"a": aid}).mappings()}
    credits = db.execute(text("""SELECT id, amount, meta, coalesce(paid_at, created_at) AS at FROM transactions
        WHERE assessment_id = :a AND status = 'paid' AND kind IN ('payment', 'adjustment')
        ORDER BY coalesce(paid_at, created_at), id"""), {"a": aid}).mappings().all()

    for c in credits:
        eff = _cents(c["amount"]) - refunded.get(c["id"], 0)
        alloc: list = []
        if eff > 0:
            open_ = [t for t in work if _cents(t["balance"]) > 0]
            sel = (c["meta"] or {}).get("selected_term_id")
            if not open_:
                raise ValueError("The remaining payments no longer fit the payment schedule.")
            bal, st, rem, cf, ca, alloc = _allocate(work, sel if sel in ids else open_[0]["id"], eff)
            for t in work:
                i = t["id"]
                t["balance"], t["status"] = Decimal(bal[i]) / 100, st[i]
                if i in rem:
                    extra[i]["remarks"] = rem[i]
                if i in cf:
                    extra[i]["cf"], extra[i]["ca"] = cf[i], Decimal(ca[i]) / 100
            for e in alloc:
                if e["status_after"] == "paid":
                    extra[e["term_id"]]["paid_at"] = c["at"]
        db.execute(text("UPDATE transactions SET meta = meta || CAST(:m AS jsonb) WHERE id = :i"),
                   {"m": json.dumps({"allocation": alloc}), "i": c["id"]})

    for t in work:
        x = extra[t["id"]]
        db.execute(text("""UPDATE student_payment_terms SET balance = :b, status = CAST(:s AS term_status), remarks = :r,
            carryover_from_term_id = CAST(:cf AS bigint), carryover_amount = coalesce(CAST(:ca AS numeric), 0),
            paid_at = CASE WHEN CAST(:s AS text) = 'paid' THEN CAST(:p AS timestamptz) ELSE NULL END WHERE id = :i"""),
                   {"b": t["balance"], "s": t["status"], "r": x["remarks"], "cf": x["cf"], "ca": x["ca"], "p": x["paid_at"], "i": t["id"]})
    db.execute(text("UPDATE accounts SET balance = :b WHERE student_id = :s"),
               {"b": sum((t["balance"] for t in work), Decimal(0)), "s": sid})
    db.execute(text(OVERDUE))


def _safe_replay(db: Session, aid: int) -> None:
    try:
        replay(db, aid)
    except ValueError as e:
        db.rollback()
        raise HTTPException(409, str(e))


def _reason(b) -> str:
    return b.reason.strip()


class AdjustIn(BaseModel):
    amount: Decimal = Field(gt=0, decimal_places=2)
    reason: str = Field(min_length=5, max_length=200)


@router.post("/students/{sid}/adjustments", status_code=201)
def post_adjustment(sid: int, b: AdjustIn, tasks: BackgroundTasks, db: Session = Depends(get_db), user: User = Depends(assessor_only)):
    s = _student(db, sid, lock=True)
    a = _assessment(db, sid)
    if not a:
        raise HTTPException(409, "This student has no active assessment.")
    owed = sum(_cents(t["balance"]) for t in _terms(db, a["id"]))
    if _cents(b.amount) > owed:
        raise HTTPException(409, f"The adjustment is more than the remaining balance of {peso(owed / 100)}.")
    tid = db.execute(text("""INSERT INTO transactions (account_id, student_id, assessment_id, term_id, kind, category, description,
        amount, status, reference, recorded_by, paid_at, meta)
        VALUES (:ac,:s,:a,:t,'adjustment','adjustment',:d,:m,'paid',:r,:u,now(),CAST(:meta AS jsonb)) RETURNING id"""),
        {"ac": s["account_id"], "s": sid, "a": a["id"], "t": a["term_id"], "d": f"Adjustment: {_reason(b)}"[:255], "m": b.amount,
         "r": f"ADJ-{uuid.uuid4().hex[:12].upper()}", "u": user.id,
         "meta": json.dumps({"reason": _reason(b), "posted_by": user.full_name, "posted_by_id": user.id})}).scalar_one()
    _safe_replay(db, a["id"])
    notify_student(db, sid, "adjustment", "An adjustment was posted to your account",
                   f"The accounting office reduced your balance by {peso(b.amount)}. Reason: {_reason(b)}.",
                   link="/student/account", ref_key=f"adjustment:{tid}", tasks=tasks)
    db.commit()
    return {"id": tid}


class RefundIn(BaseModel):
    payment_id: int
    amount: Decimal = Field(gt=0, decimal_places=2)
    method: str = Field("cash", pattern="^(cash|gcash|bank)$")
    reason: str = Field(min_length=5, max_length=200)


@router.post("/students/{sid}/refunds", status_code=201)
def post_refund(sid: int, b: RefundIn, tasks: BackgroundTasks, db: Session = Depends(get_db), user: User = Depends(cashier_only)):
    s = _student(db, sid, lock=True)
    a = _assessment(db, sid)
    pay = db.execute(text("""SELECT id, amount, assessment_id, or_number, payment_channel, meta FROM transactions
        WHERE id = :i AND student_id = :s AND kind = 'payment' AND status = 'paid' FOR UPDATE"""), {"i": b.payment_id, "s": sid}).mappings().first()
    if not pay or not a or pay["assessment_id"] != a["id"]:
        raise HTTPException(404, "Choose a paid payment from the student's current assessment.")
    given = db.execute(text("""SELECT coalesce(sum(amount), 0) FROM transactions WHERE kind = 'refund' AND status = 'paid'
        AND (meta->>'refund_of')::bigint = :i"""), {"i": pay["id"]}).scalar()
    left = _cents(pay["amount"]) - _cents(given)
    if _cents(b.amount) > left:
        raise HTTPException(409, f"Only {peso(left / 100)} of this payment can still be refunded.")
    online = bool((pay["meta"] or {}).get("gateway_verified"))  # bayad sa PayMongo: doon din ibabalik
    method = pay["payment_channel"] if online else b.method
    tid = db.execute(text("""INSERT INTO transactions (account_id, student_id, assessment_id, term_id, kind, category, description,
        amount, status, reference, payment_channel, recorded_by, paid_at, meta)
        VALUES (:ac,:s,:a,:t,'refund','refund',:d,:m,'paid',:r,:ch,:u,now(),CAST(:meta AS jsonb)) RETURNING id"""),
        {"ac": s["account_id"], "s": sid, "a": a["id"], "t": a["term_id"], "d": f"Refund of OR {pay['or_number']}: {_reason(b)}"[:255],
         "m": b.amount, "r": f"REF-{uuid.uuid4().hex[:12].upper()}", "ch": method, "u": user.id,
         "meta": json.dumps({"refund_of": pay["id"], "reason": _reason(b), "posted_by": user.full_name, "posted_by_id": user.id})}).scalar_one()
    _safe_replay(db, a["id"])
    notify_student(db, sid, "refund", "A refund was recorded", f"A refund of {peso(b.amount)} from OR {pay['or_number']} was recorded. "
                   f"Reason: {_reason(b)}.", link="/student/transactions", ref_key=f"refund:{tid}", tasks=tasks)
    if online:  # huli ito para ma-rollback ang lahat kapag tumanggi ang PayMongo
        rid = refund(pay["meta"]["bank_reference"], _cents(b.amount), _reason(b))
        db.execute(text("UPDATE transactions SET meta = meta || CAST(:m AS jsonb) WHERE id = :i"),
                   {"i": tid, "m": json.dumps({"paymongo_refund_id": rid})})
    db.commit()
    return {"id": tid}


class VoidIn(BaseModel):
    reason: str = Field(min_length=5, max_length=200)


@router.post("/transactions/{tx_id}/void")
def void_transaction(tx_id: int, b: VoidIn, tasks: BackgroundTasks, db: Session = Depends(get_db), user: User = Depends(cashier_only)):
    """I-void ang maling OR (payment), adjustment o refund. Hindi binubura ang row; nananatili ang OR number para sa audit."""
    tx = db.execute(text("""SELECT id, student_id, assessment_id, kind::text AS kind, status::text AS status, amount, or_number, reference, meta
        FROM transactions WHERE id = :i FOR UPDATE"""), {"i": tx_id}).mappings().first()
    if not tx or tx["kind"] not in ("payment", "adjustment", "refund"):
        raise HTTPException(404, "Transaction not found.")
    if tx["status"] != "paid":
        raise HTTPException(409, "Only a posted entry can be voided.")
    if (tx["meta"] or {}).get("paymongo_refund_id"):
        raise HTTPException(409, "This refund was already sent through PayMongo and cannot be voided.")
    _student(db, tx["student_id"], lock=True)
    a = _assessment(db, tx["student_id"])
    if not a or a["id"] != tx["assessment_id"]:
        raise HTTPException(409, "Only entries of the student's current assessment can be voided.")
    if tx["kind"] == "payment" and db.execute(text("""SELECT 1 FROM transactions WHERE kind = 'refund' AND status = 'paid'
            AND (meta->>'refund_of')::bigint = :i"""), {"i": tx_id}).first():
        raise HTTPException(409, "This payment has a refund. Void the refund first.")
    db.execute(text("""UPDATE transactions SET status = 'cancelled', meta = meta || CAST(:m AS jsonb) WHERE id = :i"""),
               {"i": tx_id, "m": json.dumps({"voided": True, "void_reason": _reason(b), "voided_by": user.full_name, "voided_by_id": user.id,
                                              "voided_at": db.execute(text("SELECT now()::text")).scalar()})})
    db.execute(text("UPDATE payments SET status = 'voided' WHERE transaction_id = :i"), {"i": tx_id})
    _safe_replay(db, a["id"])
    label = {"payment": f"official receipt {tx['or_number']}", "adjustment": f"adjustment {tx['reference']}", "refund": f"refund {tx['reference']}"}[tx["kind"]]
    notify_student(db, tx["student_id"], "payment_voided", "An entry on your account was voided",
                   f"The accounting office voided {label} ({peso(tx['amount'])}). Reason: {_reason(b)}. Your balance was updated.",
                   link="/student/account", ref_key=f"void:{tx_id}", tasks=tasks)
    db.commit()
    return {"ok": True}