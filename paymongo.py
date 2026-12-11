"""PayMongo Checkout: GCash / Maya / Card. Dadaan pa rin sa approval ng Cashier."""
import base64
import hashlib
import hmac
import json
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from urllib.error import HTTPError, URLError
from urllib.request import Request as UrlRequest, urlopen

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import User
from .student_payments import _assessment, _cents, _me, _open_payments, _terms, student_only

router = APIRouter(prefix="/api", tags=["paymongo"])
METHODS = ["gcash", "paymaya", "card"]


def _api(method: str, path: str, attrs: dict | None = None) -> dict:
    if not settings.PAYMONGO_SECRET_KEY:
        raise HTTPException(503, "Online payment is not configured yet.")
    req = UrlRequest(
        "https://api.paymongo.com/v1" + path, method=method,
        data=json.dumps({"data": {"attributes": attrs}}).encode() if attrs else None,
        headers={"Authorization": "Basic " + base64.b64encode(f"{settings.PAYMONGO_SECRET_KEY}:".encode()).decode(),
                 "Content-Type": "application/json", "Accept": "application/json", "User-Agent": "CCDIPORTAL"})
    try:
        with urlopen(req, timeout=20) as r:
            return json.load(r)["data"]
    except HTTPError as e:
        body = e.read().decode(errors="ignore")
        print("PayMongo error:", e.code, body)
        try:
            detail = json.loads(body)["errors"][0]["detail"]
        except (ValueError, KeyError, IndexError):
            detail = "Check the backend terminal."
        raise HTTPException(502, f"PayMongo rejected the request. {detail}")
    except URLError:
        raise HTTPException(502, "Cannot reach PayMongo. Please try again.")


def refund(payment_id: str, cents: int, notes: str) -> str:
    """Ibalik ang pera sa student. Ibinabalik ang PayMongo refund id."""
    return _api("POST", "/refunds", {"amount": cents, "payment_id": payment_id, "reason": "others", "notes": notes[:255]})["id"]


def settle(db: Session, session_id: str) -> str:
    """Ipasa sa Cashier ang bayad. Safe tawagin nang paulit-ulit (webhook + pagbalik ng student)."""
    s = _api("GET", f"/checkout_sessions/{session_id}")
    pay = next((p for p in s["attributes"].get("payments") or [] if p["attributes"]["status"] == "paid"), None)
    tx = db.execute(text("""SELECT id, account_id, student_id, assessment_id, amount, status::text AS status, meta
        FROM transactions WHERE meta->>'checkout_session_id' = :s FOR UPDATE"""), {"s": session_id}).mappings().first()
    if not tx:
        return "unknown"
    if tx["status"] == "paid" or not pay:
        return tx["status"]
    if pay["attributes"]["amount"] != _cents(tx["amount"]):
        print("PayMongo amount mismatch:", session_id)
        return tx["status"]

    # Bayad na sa PayMongo, pero ang Cashier pa rin ang mag-a-approve bago mabawas sa balance
    if tx["status"] not in ("pending", "cancelled"):
        return tx["status"]
    source = (pay["attributes"].get("source") or {}).get("type", "paymongo")
    db.execute(text("""UPDATE transactions SET status = 'awaiting_approval', payment_channel = :c,
          meta = meta || CAST(:m AS jsonb) WHERE id = :id"""),
        {"id": tx["id"], "c": {"gcash": "gcash", "paymaya": "maya", "card": "card"}.get(source, "bank"),
         "m": json.dumps({"bank_reference": pay["id"], "method": source, "gateway_verified": True,
                          "declared_paid_date": datetime.now().date().isoformat(), "provider_payload": s})})
    db.commit()
    return "awaiting_approval"


class CheckoutIn(BaseModel):
    amount: Decimal = Field(ge=20, decimal_places=2)
    selected_term_id: int


@router.post("/student/checkout")
def create_checkout(b: CheckoutIn, db: Session = Depends(get_db), user: User = Depends(student_only)):
    me = _me(db, user)
    # isara muna ang mga lumang checkout para hindi madoble ang bayad
    old = db.execute(text("""SELECT id, meta->>'checkout_session_id' AS sid FROM transactions
        WHERE student_id = :s AND status = 'pending' AND meta ? 'checkout_session_id'"""), {"s": me["id"]}).mappings().all()
    for o in old:
        if settle(db, o["sid"]) in ("awaiting_approval", "paid"):
            raise HTTPException(409, "Your previous online payment was received and is awaiting cashier approval.")
        _api("POST", f"/checkout_sessions/{o['sid']}/expire")
        db.execute(text("UPDATE transactions SET status = 'cancelled' WHERE id = :i"), {"i": o["id"]})
        db.commit()

    db.execute(text("SELECT id FROM accounts WHERE id = :a FOR UPDATE"), {"a": me["account_id"]})
    a = _assessment(db, me["id"])
    if not a:
        raise HTTPException(409, "No active assessment found.")
    unpaid = [t for t in _terms(db, a["id"]) if _cents(t["balance"]) > 0]
    if not unpaid or b.selected_term_id != unpaid[0]["id"]:
        raise HTTPException(409, "Terms must be paid in order.")
    open_rows = _open_payments(db, me["id"])
    if any((r["meta"] or {}).get("selected_term_id") == b.selected_term_id for r in open_rows):
        raise HTTPException(409, "A payment for this term is already pending.")
    if _cents(b.amount) > sum(_cents(t["balance"]) for t in unpaid) - sum(_cents(r["amount"]) for r in open_rows):
        raise HTTPException(409, "Amount exceeds your payable balance.")

    term = unpaid[0]
    ref = f"PAY-{datetime.now().year}-{me['id']:04d}-{uuid.uuid4().hex[:8].upper()}"
    tx_id = db.execute(text("""INSERT INTO transactions (account_id, student_id, assessment_id, term_id, kind, category,
          description, amount, status, reference, meta)
        VALUES (:ac, :s, :a, :t, 'payment', 'tuition', :d, :m, 'pending', :r, CAST(:meta AS jsonb)) RETURNING id"""),
        {"ac": me["account_id"], "s": me["id"], "a": a["id"], "t": a["term_id"], "d": f"{term['term_name']} payment",
         "m": b.amount, "r": ref, "meta": json.dumps({"selected_term_id": term["id"], "selected_term_name": term["term_name"]})}
    ).scalar_one()
    back = f"{settings.FRONTEND_URL.rstrip('/')}/student/payment?tx={tx_id}&paymongo="
    s = _api("POST", "/checkout_sessions", {
        "line_items": [{"name": f"{term['term_name']} payment", "amount": _cents(b.amount), "currency": "PHP", "quantity": 1}],
        "payment_method_types": METHODS, "reference_number": ref, "description": f"Tuition - {me['student_number']}",
        "success_url": back + "success", "cancel_url": back + "cancel"})
    db.execute(text("UPDATE transactions SET meta = meta || CAST(:m AS jsonb) WHERE id = :i"),
               {"i": tx_id, "m": json.dumps({"checkout_session_id": s["id"]})})
    db.commit()
    return {"checkout_url": s["attributes"]["checkout_url"]}


@router.post("/student/checkout/{tx_id}/{action}")
def finish_checkout(tx_id: int, action: str, db: Session = Depends(get_db), user: User = Depends(student_only)):
    me = _me(db, user)
    sid = db.execute(text("""SELECT meta->>'checkout_session_id' FROM transactions
        WHERE id = :i AND student_id = :s"""), {"i": tx_id, "s": me["id"]}).scalar()
    if not sid or action not in ("verify", "cancel"):
        raise HTTPException(404, "Payment not found.")
    result = settle(db, sid)
    if action == "cancel" and result == "pending":
        _api("POST", f"/checkout_sessions/{sid}/expire")
        db.execute(text("UPDATE transactions SET status = 'cancelled' WHERE id = :i AND status = 'pending'"), {"i": tx_id})
        db.commit()
        result = "cancelled"
    return {"status": result}


@router.post("/paymongo/webhook")
async def webhook(request: Request, db: Session = Depends(get_db)):
    raw = await request.body()
    sig = dict(p.split("=", 1) for p in request.headers.get("paymongo-signature", "").split(",") if "=" in p)
    expected = hmac.new(settings.PAYMONGO_WEBHOOK_SECRET.encode(), sig.get("t", "").encode() + b"." + raw, hashlib.sha256).hexdigest()
    live = settings.PAYMONGO_SECRET_KEY.startswith("sk_live")
    if not settings.PAYMONGO_WEBHOOK_SECRET or not hmac.compare_digest(expected.encode(), sig.get("li" if live else "te", "").encode()):
        raise HTTPException(401, "Invalid signature.")
    event = json.loads(raw)["data"]["attributes"]
    if event.get("type") == "checkout_session.payment.paid":
        settle(db, event["data"]["id"])
    return {"ok": True}