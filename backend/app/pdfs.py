"""Lahat ng PDF export. "PHP" ang gamit dahil walang peso sign ang built-in font."""
import io
from datetime import date, datetime
from xml.sax.saxutils import escape

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import LongTable, PageBreak, Paragraph, SimpleDocTemplate, Spacer, TableStyle
from sqlalchemy import text
from sqlalchemy.orm import Session

from .accounting import PAY, staff
from .db import get_db
from .deps import get_current_user
from .models import User

router = APIRouter(prefix="/api/pdf", tags=["pdf"])
CSS = getSampleStyleSheet()
DAY = "(coalesce(t.paid_at, t.created_at) AT TIME ZONE 'Asia/Manila')::date"
PAID = f"""FROM transactions t JOIN students s ON s.id = t.student_id
 WHERE t.kind = 'payment' AND t.status = 'paid' AND {DAY} BETWEEN :a AND :b"""
NAME = "s.last_name || ', ' || s.first_name"


def money(v) -> str:
    return f"PHP {float(v or 0):,.2f}"


def head(title: str, sub: str = ""):
    return [Paragraph("Computer Communication Development Institute", CSS["Heading3"]),
            Paragraph(escape(title), CSS["Title"]), Paragraph(escape(sub), CSS["Normal"]), Spacer(1, 10)]


def table(header, rows, widths=None):
    t = LongTable([header] + (rows or [["No records"] + [""] * (len(header) - 1)]), colWidths=widths, repeatRows=1, hAlign="LEFT")
    t.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), .4, colors.grey), ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#dbeafe")),
                           ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"), ("FONTSIZE", (0, 0), (-1, -1), 8)]))
    return t


def send(story, name: str) -> Response:
    out = io.BytesIO()
    SimpleDocTemplate(out, pagesize=A4, leftMargin=30, rightMargin=30).build(
        story + [Spacer(1, 14), Paragraph(f"Generated {datetime.now():%b %d, %Y %I:%M %p}", CSS["Italic"])])
    return Response(out.getvalue(), media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{name}.pdf"'})


def q(db: Session, sql: str, **p):
    return db.execute(text(sql), p).mappings().all()


def student(db: Session, user: User, sid: int):
    """Student: sariling record lang. Accounting/admin: kahit sino."""
    if user.role == "student":
        where, p = "s.user_id = :v", user.id
    else:
        where, p = "s.id = :v", sid
    r = q(db, f"""SELECT s.id, s.student_number, {NAME} AS name, coalesce(c.code,'-') AS course, a.balance
        FROM students s JOIN accounts a ON a.student_id = s.id LEFT JOIN courses c ON c.id = s.course_id WHERE {where}""", v=p)
    if not r:
        raise HTTPException(404, "Student not found.")
    return r[0]


def who(s) -> str:
    return f"{s['name']} | {s['student_number']} | {s['course']}"


def assessment_story(db: Session, a, s):
    terms = q(db, "SELECT term_name, amount, balance FROM student_payment_terms WHERE assessment_id=:i ORDER BY term_order", i=a["id"])
    return head("Assessment of Fees", who(s)) + [
        table(["Detail", "Amount"], [["Tuition", money(a["tuition_fee"])], ["Lab and miscellaneous", money(a["other_fees"])],
              ["Discount (naibawas na)", money(a["discount_amount"])], ["TOTAL", money(a["total_assessment"])]], [260, 140]),
        Spacer(1, 12),
        table(["Term", "Amount", "Balance"], [[t["term_name"], money(t["amount"]), money(t["balance"])] for t in terms], [200, 100, 100])]


@router.get("/assessment/{sid}")
def assessment(sid: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    s = student(db, user, sid)
    a = q(db, "SELECT * FROM student_assessments WHERE student_id=:i AND status='active' ORDER BY created_at DESC LIMIT 1", i=s["id"])
    if not a:
        raise HTTPException(404, "No assessment yet.")
    return send(assessment_story(db, a[0], s), f"assessment_{s['student_number']}")


@router.get("/ledger/{sid}")
def ledger(sid: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    s = student(db, user, sid)
    rows = q(db, f"SELECT {DAY} AS d, t.description, coalesce(t.or_number, t.reference) AS ref, t.kind::text AS kind, t.status::text AS st, t.amount "
                 "FROM transactions t WHERE t.student_id=:i ORDER BY t.created_at, t.id", i=s["id"])
    return send(head("Student Ledger", who(s)) + [
        table(["Date", "Description", "OR / Reference", "Type", "Status", "Amount"],
              [[r["d"], (r["description"] or "")[:38], r["ref"], r["kind"], r["st"].replace("_", " "), money(r["amount"])] for r in rows]),
        Spacer(1, 10), Paragraph(f"<b>Current balance: {money(s['balance'])}</b>", CSS["Normal"])], f"ledger_{s['student_number']}")


def receipt_story(r):
    return head("Payment Receipt", f"OR No. {r['or_number']}") + [table(["Detail", ""], [
        ["Date", r["d"]], ["Student", r["name"]], ["Student No.", r["student_number"]], ["For", r["description"]],
        ["Method", r["payment_channel"]], ["Amount paid", money(r["amount"])]], [130, 270])]


RECEIPT = f"SELECT {DAY} AS d, t.or_number, t.description, t.payment_channel, t.amount, s.student_number, s.user_id, {NAME} AS name"


@router.get("/receipt/{tx}")
def receipt(tx: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    r = q(db, f"{RECEIPT} FROM transactions t JOIN students s ON s.id=t.student_id WHERE t.id=:i AND t.kind='payment' AND t.status='paid'", i=tx)
    if not r or (user.role == "student" and r[0]["user_id"] != user.id):
        raise HTTPException(404, "Receipt not found.")
    return send(receipt_story(r[0]), f"receipt_{r[0]['or_number']}")


@router.get("/report")
def report(start: date, end: date, db: Session = Depends(get_db), _: User = Depends(staff)):
    rows = q(db, f"SELECT {DAY} AS d, t.or_number, {NAME} AS name, t.payment_channel, t.amount {PAID} ORDER BY 1, t.id", a=start, b=end)
    return send(head("Collection Report", f"{start} to {end} | {len(rows)} payments | Total {money(sum(r['amount'] for r in rows))}") + [
        table(["Date", "OR No.", "Student", "Method", "Amount"],
              [[r["d"], r["or_number"], r["name"][:34], r["payment_channel"], money(r["amount"])] for r in rows])], f"collections_{start}_{end}")


@router.get("/yearly")
def yearly(year: int = Query(ge=2000, le=2100), db: Session = Depends(get_db), _: User = Depends(staff)):
    rows = q(db, f"SELECT to_char({DAY}, 'MM Month') AS m, count(*) AS n, sum(t.amount) AS amount {PAID} GROUP BY 1 ORDER BY 1",
             a=date(year, 1, 1), b=date(year, 12, 31))
    return send(head("Yearly Collection Report", f"{year} | Total {money(sum(r['amount'] for r in rows))}") + [
        table(["Month", "Payments", "Amount"], [[r["m"][3:].strip(), r["n"], money(r["amount"])] for r in rows], [160, 100, 140])], f"yearly_{year}")


@router.get("/students")
def students(balance_only: bool = False, search: str = Query("", alias="q"), course_id: int | None = None,
             year_level: int | None = None, status: str | None = None, pay: str | None = None, db: Session = Depends(get_db), _: User = Depends(staff)):
    rows = q(db, f"""SELECT s.student_number, {NAME} AS name, coalesce(c.code,'-') AS course, s.year_level, s.status::text AS status, a.balance
        FROM students s JOIN accounts a ON a.student_id=s.id LEFT JOIN courses c ON c.id=s.course_id
        WHERE s.deleted_at IS NULL AND (NOT :bal OR a.balance > 0)
        AND (CAST(:cid AS bigint) IS NULL OR s.course_id = CAST(:cid AS bigint))
        AND (CAST(:yr AS int) IS NULL OR s.year_level = CAST(:yr AS int))
        AND (CAST(:st AS text) IS NULL OR s.status::text = CAST(:st AS text))
        AND (CAST(:pay AS text) IS NULL OR {PAY})
        AND (:q = '%%' OR s.student_number ILIKE :q OR (s.last_name || ' ' || s.first_name) ILIKE :q
             OR (s.first_name || ' ' || s.last_name) ILIKE :q) ORDER BY 2""", bal=balance_only, q=f"%{search.strip()}%",
             cid=course_id, yr=year_level, st=status or None, pay=pay or None)
    title = "Outstanding Balances" if balance_only else "Student List"
    return send(head(title, f"{len(rows)} students | Total balance {money(sum(r['balance'] for r in rows))}") + [
        table(["Student No.", "Name", "Course", "Year", "Status", "Balance"],
              [[r["student_number"], r["name"][:40], r["course"], r["year_level"], r["status"].title(), money(r["balance"])] for r in rows])],
        title.lower().replace(" ", "_"))


def pages(stories, name):
    if not stories:
        raise HTTPException(404, "No records found for your selection (or past the last batch).")
    out = []
    for s in stories:
        out += s + [PageBreak()]
    return send(out[:-1], name)


@router.get("/assessments")
def bulk_assessments(course: str = "", year_level: int = 0, batch: int = Query(1, ge=1),
                     db: Session = Depends(get_db), _: User = Depends(staff)):
    rows = q(db, f"""SELECT x.*, s.student_number, {NAME} AS name, coalesce(c.code,'-') AS course
        FROM student_assessments x JOIN students s ON s.id=x.student_id LEFT JOIN courses c ON c.id=s.course_id
        WHERE x.status='active' AND s.deleted_at IS NULL AND (:c = '' OR c.code ILIKE :c) AND (:y = 0 OR x.year_level = :y)
        ORDER BY s.last_name, s.first_name, x.id LIMIT 300 OFFSET :o""", c=course.strip(), y=year_level, o=(batch - 1) * 300)
    return pages([assessment_story(db, r, r) for r in rows], f"assessments_batch{batch}")


@router.get("/receipts")
def bulk_receipts(start: date, end: date, batch: int = Query(1, ge=1), db: Session = Depends(get_db), _: User = Depends(staff)):
    rows = q(db, f"{RECEIPT} {PAID} ORDER BY 1, t.id LIMIT 500 OFFSET :o", a=start, b=end, o=(batch - 1) * 500)
    return pages([receipt_story(r) for r in rows], f"receipts_{start}_{end}_batch{batch}")