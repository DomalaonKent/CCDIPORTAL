"""Lahat ng PDF export. Iisang design: logo header, summary cards, navy tables, footer."""
import io
from datetime import date, datetime
from pathlib import Path
from xml.sax.saxutils import escape
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (CondPageBreak, Image, LongTable, PageBreak, Paragraph, SimpleDocTemplate,
                                Spacer, Table, TableStyle)
from sqlalchemy import text
from sqlalchemy.orm import Session

from .accounting import PAY, ledger_rows, staff
from .db import get_db
from .deps import get_current_user
from .models import User

router = APIRouter(prefix="/api/pdf", tags=["pdf"])
ROOT = Path(__file__).resolve().parents[2]
LOGO = ROOT / "frontend" / "public" / "images" / "ccdilogo.png"
SCHOOL = "COMPUTER COMMUNICATION DEVELOPMENT INSTITUTE"

NAVY, INK, MUTED = colors.HexColor("#1b3a5c"), colors.HexColor("#14213d"), colors.HexColor("#6b7280")
ACCENT, LINE, SOFT = colors.HexColor("#1d3fa0"), colors.HexColor("#e5e7eb"), colors.HexColor("#f8f9fb")
GREEN, RED = colors.HexColor("#047857"), colors.HexColor("#c8102e")


def _fonts() -> tuple[str, str, str]:
    """Font na may peso sign (DejaVu sa Linux, Segoe UI / Arial sa Windows). Helvetica + "PHP " kapag wala."""
    for folder, normal, bold in (("/usr/share/fonts/truetype/dejavu", "DejaVuSans.ttf", "DejaVuSans-Bold.ttf"),
                                 ("C:/Windows/Fonts", "segoeui.ttf", "segoeuib.ttf"),
                                 ("C:/Windows/Fonts", "arial.ttf", "arialbd.ttf")):
        n, b = Path(folder) / normal, Path(folder) / bold
        if not (n.is_file() and b.is_file()):
            continue
        font = TTFont("Doc", str(n))
        if 0x20B1 not in font.face.charToGlyph:
            continue
        pdfmetrics.registerFont(font)
        pdfmetrics.registerFont(TTFont("Doc-Bold", str(b)))
        pdfmetrics.registerFontFamily("Doc", normal="Doc", bold="Doc-Bold", italic="Doc", boldItalic="Doc-Bold")
        return "Doc", "Doc-Bold", "\u20b1"
    return "Helvetica", "Helvetica-Bold", "PHP "


FONT, BOLD, PESO = _fonts()


def style(size=9, bold=False, color=INK, align=0, **kw) -> ParagraphStyle:
    return ParagraphStyle("p", fontName=BOLD if bold else FONT, fontSize=size, leading=size * 1.35,
                          textColor=color, alignment=align, **kw)


SMALL = style(8, color=MUTED)
CENTER = style(8, align=1)
BODY = style(9)
DAY = "(coalesce(t.paid_at, t.created_at) AT TIME ZONE 'Asia/Manila')::date"
PAID = f"""FROM transactions t JOIN students s ON s.id = t.student_id
 WHERE t.kind = 'payment' AND t.status = 'paid' AND {DAY} BETWEEN :a AND :b"""
NAME = "s.last_name || ', ' || s.first_name"


def money(v) -> str:
    return f"{PESO}{float(v or 0):,.2f}"


def fig(v) -> str:
    """Ledger figure: walang currency, naka-align sa Courier."""
    return f"{float(v or 0):,.2f}" if v else ""


ONES = "Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen".split()
TENS = "_ _ Twenty Thirty Forty Fifty Sixty Seventy Eighty Ninety".split()


def _words(n: int) -> str:
    if n < 20:
        return ONES[n]
    if n < 100:
        return TENS[n // 10] + ("-" + ONES[n % 10] if n % 10 else "")
    if n < 1000:
        return ONES[n // 100] + " Hundred" + (" " + _words(n % 100) if n % 100 else "")
    for size, word in ((10**9, "Billion"), (10**6, "Million"), (1000, "Thousand")):
        if n >= size:
            return _words(n // size) + f" {word}" + (" " + _words(n % size) if n % size else "")
    return str(n)


def in_words(v) -> str:
    c = round(float(v or 0) * 100)
    pesos, cents = divmod(c, 100)
    return f"{_words(pesos)} Pesos" + (f" and {cents:02d}/100" if cents else " Only")


def head(title: str, sub: str = "", wide: bool = False):
    """Logo sa kaliwa, pangalan ng school at title sa gitna, kulay-navy na linya."""
    width = 770 if wide else 535
    now = datetime.now(ZoneInfo("Asia/Manila"))
    logo = Image(str(LOGO), width=52, height=48, kind="proportional") if LOGO.is_file() else ""
    mid = [Paragraph(SCHOOL, style(14 if wide else 11.5, True, align=1)), Spacer(1, 2),
           Paragraph(escape(title), style(11, True, ACCENT, 1))]
    if sub:
        mid.append(Paragraph(escape(sub), style(8.5, color=INK, align=1)))
    mid.append(Paragraph(f"Generated {now:%B %d, %Y} at {now:%I:%M %p}", style(7.5, color=MUTED, align=1)))
    t = Table([[logo, mid, ""]], colWidths=[60, width - 120, 60])
    t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("LEFTPADDING", (0, 0), (-1, -1), 0),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 10), ("LINEBELOW", (0, 0), (-1, 0), 2, ACCENT)]))
    return [t, Spacer(1, 14)]


def cards(items, wide: bool = False):
    """Summary boxes: (label, value, hint, kulay)."""
    width = (770 if wide else 535) / len(items)
    size = 14 if wide else 12
    cells = [[Paragraph(label.upper(), style(7, color=MUTED, align=1)), Spacer(1, 3),
              Paragraph(str(value), style(size, True, color or INK, 1)), Paragraph(hint, style(7, color=MUTED, align=1))]
             for label, value, hint, color in items]
    row, widths = [], []
    for i, c in enumerate(cells):
        if i:
            row.append("")
            widths.append(6)
        row.append(c)
        widths.append(width - 6 * (len(cells) - 1) / len(cells))
    t = Table([row], colWidths=widths)
    cmds = [("VALIGN", (0, 0), (-1, -1), "TOP"), ("TOPPADDING", (0, 0), (-1, -1), 8), ("BOTTOMPADDING", (0, 0), (-1, -1), 9)]
    for i in range(0, len(row), 2):
        cmds += [("BOX", (i, 0), (i, 0), .8, LINE), ("BACKGROUND", (i, 0), (i, 0), SOFT)]
    t.setStyle(TableStyle(cmds))
    return [t, Spacer(1, 16)]


def section(title: str):
    t = Table([[Paragraph(escape(title), style(9.5, True))]], colWidths=["100%"])
    t.setStyle(TableStyle([("LINEBEFORE", (0, 0), (0, 0), 3, ACCENT), ("LEFTPADDING", (0, 0), (-1, -1), 8)]))
    return [CondPageBreak(80), t, Spacer(1, 6)]


def table(header, rows, widths=None, right=(), total: bool = False, empty: str = "No records found.", figures=()):
    """Navy header, manipis na linya, wrap ang mahabang text. total=True: huling row ay naka-highlight."""
    def cell(v, i, kind):
        align = 2 if i in right else 0
        if kind == "head":
            return Paragraph(escape(str(v)), style(7.5, True, colors.white, align))
        s = style(7.8, kind == "total", INK, align)
        if i in figures:   # ledger font (monospace) para sa mga account figure
            s.fontName = "Courier-Bold" if kind == "total" else "Courier"
        return Paragraph(escape("" if v is None else str(v)), s)

    data = [[cell(h, i, "head") for i, h in enumerate(header)]]
    for n, r in enumerate(rows):
        kind = "total" if total and n == len(rows) - 1 else "body"
        data.append([cell(v, i, kind) for i, v in enumerate(r)])
    if not rows:
        data.append([Paragraph(escape(empty), style(8.5, color=MUTED, align=1))] + [""] * (len(header) - 1))
    t = LongTable(data, colWidths=widths, repeatRows=1)
    cmds = [("BACKGROUND", (0, 0), (-1, 0), NAVY), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("TOPPADDING", (0, 0), (-1, -1), 4.5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ("LINEBELOW", (0, 1), (-1, -1), .5, LINE)]
    if not rows:
        cmds.append(("SPAN", (0, 1), (-1, 1)))
    elif total:
        cmds += [("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#eef2f7")), ("LINEABOVE", (0, -1), (-1, -1), 1.2, NAVY)]
    t.setStyle(TableStyle(cmds))
    return t


def details(pairs, widths):
    """Label/value grid para sa mga slip at per-student na dokumento."""
    rows = [[Paragraph(escape(str(v)), style(8, color=MUTED) if i % 2 == 0 else style(9, True)) for i, v in enumerate(r)]
            for r in pairs]
    t = Table(rows, colWidths=widths)
    t.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), .8, LINE), ("BACKGROUND", (0, 0), (-1, -1), SOFT),
                           ("VALIGN", (0, 0), (-1, -1), "TOP"), ("TOPPADDING", (0, 0), (-1, -1), 4),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 4)]))
    return t


def send(story, name: str, inline: bool = False, wide: bool = False, label: str = "") -> Response:
    out = io.BytesIO()
    size = landscape(A4) if wide else A4
    label = label or name.replace("_", " ").replace("-", " ").title()
    printed = f"{datetime.now(ZoneInfo('Asia/Manila')):%Y-%m-%d %H:%M}"

    def footer(c, doc):
        c.saveState()
        c.setStrokeColor(LINE)
        c.line(36, 32, size[0] - 36, 32)
        c.setFont(FONT, 7)
        c.setFillColor(MUTED)
        c.drawString(36, 21, f"Computer Communication Development Institute  \u2022  {label}")
        c.drawRightString(size[0] - 36, 21, f"Printed: {printed}   Page {doc.page}")
        c.restoreState()

    doc = SimpleDocTemplate(out, pagesize=size, leftMargin=36, rightMargin=36, topMargin=30, bottomMargin=44, title=label)
    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return Response(out.getvalue(), media_type="application/pdf",
                    headers={"Content-Disposition": f'{"inline" if inline else "attachment"}; filename="{name}.pdf"'})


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
    subs = q(db, """SELECT x.lec_units, x.lab_units, x.amount, j.code, j.name, j.is_nstp FROM assessment_subjects x
        JOIN subjects j ON j.id = x.subject_id WHERE x.assessment_id = :i ORDER BY j.code""", i=a["id"])
    term = q(db, "SELECT school_year, semester FROM academic_terms WHERE id=:i", i=a["term_id"])[0]
    lec = sum(float(r["lec_units"]) for r in subs)
    lab = sum(float(r["lab_units"]) for r in subs)
    disc_label = "Tuition fee discount"
    if a.get("discount_name"):
        pct = float(a.get("discount_percent") or 0)
        disc_label += f" - {a['discount_name']}" + (f" ({pct:g}%)" if pct else "")
    total = float(a["total_assessment"])
    balance = sum(float(t["balance"]) for t in terms)
    story = head("Assessment of Fees", f"S.Y. {term['school_year']} \u2022 {SEM.get(term['semester'], term['semester'])}") + [
        details([["Student name", s["name"], "Student No.", s["student_number"]],
                 ["Course", s["course"], "Year level", a.get("year_level") or "-"]], [80, 220, 80, 155]), Spacer(1, 10)]
    story += cards([("Total units", f"{lec + lab:g}", f"{lec:g} lecture, {lab:g} lab", None),
                    ("Total assessment", money(total), "for this term", None),
                    ("Paid / applied", money(total - balance), "so far", GREEN),
                    ("Balance", money(balance), "remaining", RED)])
    if subs:
        rows = [[r["code"], r["name"] + (" (NSTP)" if r["is_nstp"] else ""), f"{float(r['lec_units']):g}",
                 f"{float(r['lab_units']):g}", f"{float(r['lec_units']) + float(r['lab_units']):g}", money(r["amount"])] for r in subs]
        rows.append(["", "TOTAL UNITS", f"{lec:g}", f"{lab:g}", f"{lec + lab:g}", money(sum(float(r["amount"]) for r in subs))])
        story += section("Subjects and units") + [
            table(["Code", "Subject", "Lec", "Lab", "Total", "Amount"], rows, [65, 230, 40, 40, 45, 115], right=(2, 3, 4, 5), total=True),
            Spacer(1, 14)]
    fees = [["Tuition before discount", money(float(a["tuition_fee"]) + float(a["discount_amount"]))],
            [disc_label, "- " + money(a["discount_amount"])], ["Net tuition", money(a["tuition_fee"])],
            ["Lab and miscellaneous", money(a["other_fees"])], ["TOTAL ASSESSMENT", money(total)]]
    story += section("Fee summary") + [table(["Detail", "Amount"], fees, [380, 155], right=(1,), total=True), Spacer(1, 14)]
    story += section("Payment schedule") + [
        table(["Term", "Amount", "Balance"], [[t["term_name"], money(t["amount"]), money(t["balance"])] for t in terms],
              [295, 120, 120], right=(1, 2)),
        Table([[_sign("", "Accounting"), _sign(s["name"], "Student")]], colWidths=[267, 267])]
    return story


@router.get("/assessment/{sid}")
def assessment(sid: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    s = student(db, user, sid)
    a = q(db, "SELECT * FROM student_assessments WHERE student_id=:i AND status='active' ORDER BY created_at DESC LIMIT 1", i=s["id"])
    if not a:
        raise HTTPException(404, "No assessment yet.")
    return send(assessment_story(db, a[0], s), f"assessment_{s['student_number']}", label="Assessment of Fees")


SEM = {1: "1st Semester", 2: "2nd Semester", 3: "Summer"}


@router.get("/ledger/{sid}")
def ledger(sid: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Student ledger in accounting format: Debit / Credit / Running Balance, figures in a ledger (monospace) font."""
    s = student(db, user, sid)
    rows = ledger_rows(db, s["id"])
    dr = sum(r["debit"] for r in rows)
    cr = sum(r["credit"] for r in rows)
    body = [[r["date"], r["particulars"] or "", r["ref"] or "", fig(r["debit"]), fig(r["credit"]), f"{r['balance']:,.2f}"] for r in rows]
    if rows:
        body.append(["", "TOTALS", "", f"{dr:,.2f}", f"{cr:,.2f}", f"{dr - cr:,.2f}"])
    story = head("Student Ledger") + [
        details([["Student name", s["name"], "Student No.", s["student_number"]], ["Course", s["course"], "", ""]],
                [80, 220, 80, 155]), Spacer(1, 10)]
    story += cards([("Total charges", money(dr), "debit", None), ("Total paid", money(cr), "credit", GREEN),
                    ("Account balance", money(s["balance"]), "as of today", RED)])
    story += section("Account entries") + [
        table(["Date", "Particulars", "OR / Reference", "Debit", "Credit", "Balance"], body, [60, 150, 109, 72, 72, 72],
              right=(3, 4, 5), figures=(3, 4, 5), total=bool(rows)),
        Spacer(1, 8), Paragraph("Posted entries only. Online payments still awaiting verification are not yet in the ledger.", SMALL)]
    return send(story, f"ledger_{s['student_number']}", label="Student Ledger")


METHOD = {"cash": "Cash", "gcash": "GCash", "bank": "Bank Transfer", "maya": "Maya", "card": "Card"}


def _sign(name: str, role: str):
    return [Spacer(1, 34), Paragraph("_" * 34, CENTER), Paragraph(f"<b>{escape(name or '')}</b>", CENTER),
            Paragraph(f"Signature over printed name<br/>{role}", CENTER)]


def receipt_story(r):
    """Acknowledgement Receipt na may pirma ng Cashier at ng nagbayad."""
    meta = r.get("meta") or {}
    alloc = meta.get("allocation") or []
    info = details([["AR No.", f"AR-{r['d'].year}-{r['id']:06d}", "Date", r["d"]],
                    ["OR No.", r["or_number"] or "-", "Method", METHOD.get(r["payment_channel"], r["payment_channel"] or "-")],
                    ["Received from", r["name"], "Student No.", r["student_number"]],
                    ["Course", r.get("course") or "-", "Reference", meta.get("bank_reference") or r.get("reference") or "-"]],
                   [80, 205, 75, 175])
    amt = Table([[Paragraph("AMOUNT RECEIVED", style(8, color=MUTED)), Paragraph(money(r["amount"]), style(18, True, GREEN))],
                 [Paragraph("In words", style(8, color=MUTED)), Paragraph(in_words(r["amount"]), style(9, True))]],
                colWidths=[120, 415])
    amt.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 1.2, NAVY), ("LINEBELOW", (0, 0), (-1, 0), .5, LINE),
                             ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("TOPPADDING", (0, 0), (-1, -1), 7),
                             ("BOTTOMPADDING", (0, 0), (-1, -1), 7)]))
    story = head("Acknowledgement Receipt", "This acknowledges receipt of the payment below.") + [
        info, Spacer(1, 10), amt, Spacer(1, 10),
        Paragraph(f"<b>Payment for:</b> {escape(r['description'] or 'Tuition')}", BODY)]
    if alloc:
        story += [Spacer(1, 8), table(["Applied to term", "Amount applied", "Remaining"],
                  [[e["term_name"], money(e["applied"]), money(e["balance_after"])] for e in alloc], [295, 120, 120], right=(1, 2))]
    signs = Table([[_sign(meta.get("approved_by") or r.get("cashier") or "", "Cashier / Received by"),
                    _sign(r["name"], "Student / Payor")]], colWidths=[267, 267])
    return story + [Spacer(1, 6), signs, Spacer(1, 10),
                    Paragraph("Keep this acknowledgement receipt. It is valid with the cashier's signature.", SMALL)]


RECEIPT = f"""SELECT t.id, {DAY} AS d, t.or_number, t.reference, t.description, t.payment_channel, t.amount, t.meta,
 s.student_number, s.user_id, {NAME} AS name,
 (SELECT c.code FROM courses c WHERE c.id = s.course_id) AS course,
 (SELECT d.first_name || ' ' || d.last_name FROM v_user_directory d WHERE d.user_id = t.recorded_by) AS cashier"""


@router.get("/receipt/{tx}")
def receipt(tx: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    r = q(db, f"{RECEIPT} FROM transactions t JOIN students s ON s.id=t.student_id WHERE t.id=:i AND t.kind='payment' AND t.status='paid'", i=tx)
    if not r or (user.role == "student" and r[0]["user_id"] != user.id):
        raise HTTPException(404, "Receipt not found.")
    return send(receipt_story(r[0]), f"receipt_{r[0]['or_number'] or tx}", inline=True, label="Acknowledgement Receipt")


def term_accounts(db: Session, school_year: str = "", semester: int = 0):
    """Pinakabagong term na may assessment (o ang hiniling), at ang account status ng bawat student."""
    term = q(db, """SELECT t.id, t.school_year, t.semester FROM academic_terms t
        WHERE EXISTS (SELECT 1 FROM student_assessments x WHERE x.term_id = t.id AND x.status <> 'cancelled')
        AND (:y = '' OR t.school_year = :y) AND (:s = 0 OR t.semester = :s)
        ORDER BY t.school_year DESC, t.semester DESC LIMIT 1""", y=school_year, s=semester)
    if not term:
        return None, []
    rows = q(db, f"""SELECT a.account_number, {NAME} AS name, coalesce(c.name, '-') AS course, x.total_assessment AS total,
        coalesce((SELECT sum(pt.balance) FROM student_payment_terms pt WHERE pt.assessment_id = x.id), 0) AS balance
        FROM student_assessments x JOIN students s ON s.id = x.student_id JOIN accounts a ON a.student_id = s.id
        LEFT JOIN courses c ON c.id = x.course_id
        WHERE x.term_id = :t AND x.status <> 'cancelled' AND s.deleted_at IS NULL ORDER BY s.last_name, s.first_name""",
             t=term[0]["id"])
    return term[0], rows


@router.get("/report")
def report(start: date, end: date, school_year: str = "", semester: int = 0,
           db: Session = Depends(get_db), _: User = Depends(staff)):
    term, accts = term_accounts(db, school_year, semester)
    label = f"{term['school_year']} \u2022 {SEM.get(term['semester'])}" if term else "No assessments yet"
    total = sum(float(r["total"]) for r in accts)
    due = sum(float(r["balance"]) for r in accts)
    pays = q(db, f"SELECT {DAY} AS d, t.or_number, {NAME} AS name, t.payment_channel, t.amount {PAID} ORDER BY 1, t.id",
             a=start, b=end)
    got = sum(float(r["amount"]) for r in pays)
    story = head(f"Financial Report \u2014 {label}", wide=True)
    story += cards([("Total assessments", len(accts), "students assessed", None),
                    ("Total assessment amount", money(total), f"{(total - due) / total * 100 if total else 0:.0f}% collected", None),
                    ("Total paid", money(total - due), "collected so far", GREEN),
                    ("Outstanding", money(due), "remaining balance", RED)], wide=True)
    story += section(f"Student Account Status \u2014 {label}") + [
        table(["Account ID", "Student name", "Course", "Total assessment", "Outstanding balance", "Status"],
              [[r["account_number"], r["name"], r["course"], money(r["total"]), money(r["balance"]),
                "Fully paid" if r["balance"] <= 0 else ("Partial" if r["balance"] < r["total"] else "Unpaid")] for r in accts],
              [95, 160, 235, 100, 110, 70], right=(3, 4), empty="No students assessed yet."), Spacer(1, 16)]
    body = [[r["d"], r["or_number"], r["name"], METHOD.get(r["payment_channel"], r["payment_channel"]), money(r["amount"])] for r in pays]
    if body:
        body.append(["", "", "TOTAL", "", money(got)])
    story += section(f"Collections from {start} to {end}") + [
        table(["Date", "OR No.", "Student", "Method", "Amount"], body, [90, 130, 300, 120, 130], right=(4,),
              total=bool(body), empty="No payments in this period.")]
    return send(story, f"financial_report_{start}_{end}", wide=True, label=f"Financial Report \u2022 {label}")


@router.get("/yearly")
def yearly(year: int = Query(ge=2000, le=2100), db: Session = Depends(get_db), _: User = Depends(staff)):
    p = {"a": date(year, 1, 1), "b": date(year, 12, 31)}
    months = {r["m"]: r for r in q(db, f"""SELECT CAST(extract(month FROM {DAY}) AS int) AS m, count(*) AS n, sum(t.amount) AS amount,
        coalesce(sum(t.amount) FILTER (WHERE t.payment_channel = 'cash'), 0) AS cash,
        coalesce(sum(t.amount) FILTER (WHERE t.payment_channel = 'gcash'), 0) AS gcash,
        coalesce(sum(t.amount) FILTER (WHERE t.payment_channel = 'bank'), 0) AS bank,
        coalesce(sum(t.amount) FILTER (WHERE t.payment_channel = 'maya'), 0) AS maya,
        coalesce(sum(t.amount) FILTER (WHERE t.payment_channel = 'card'), 0) AS card {PAID} GROUP BY 1""", **p)}
    got = sum(float(r["amount"]) for r in months.values())
    n = sum(r["n"] for r in months.values())
    courses = by_course(db, p["a"], p["b"])
    owed = sum(float(r["collectible"]) for r in courses)
    best = max(months.values(), key=lambda r: r["amount"], default=None)
    story = head(f"Full Year Report \u2014 {year}", f"January 1 to December 31, {year}", wide=True)
    story += cards([("Total collected", money(got), f"{n} payment(s)", GREEN),
                    ("Average per payment", money(got / n if n else 0), "this year", None),
                    ("Highest month", date(year, best["m"], 1).strftime("%B") if best else "-",
                     money(best["amount"]) if best else "no payments yet", None),
                    ("Outstanding", money(owed), "all students, as of today", RED)], wide=True)
    rows = []
    for m in range(1, 13):
        r = months.get(m) or {"n": 0, "cash": 0, "gcash": 0, "maya": 0, "card": 0, "bank": 0, "amount": 0}
        rows.append([date(year, m, 1).strftime("%B"), r["n"], money(r["cash"]), money(r["gcash"]), money(r["maya"]), money(r["card"]), money(r["bank"]), money(r["amount"])])
    rows.append(["TOTAL", n] + [money(sum(float(r[k]) for r in months.values())) for k in ("cash", "gcash", "maya", "card", "bank")] + [money(got)])
    story += section("Monthly collections") + [
        table(["Month", "Payments", "Cash", "GCash", "Maya", "Card", "Bank transfer", "Total"], rows, [110, 70, 100, 100, 95, 95, 100, 100],
              right=(1, 2, 3, 4, 5, 6, 7), total=True), PageBreak()]
    body = [[r["course"], r["students"], r["payments"], money(r["collected"]), money(r["collectible"]), money(r["discounts"])] for r in courses]
    if body:
        body.append(["TOTAL", sum(r["students"] for r in courses), sum(r["payments"] for r in courses),
                     money(sum(float(r["collected"]) for r in courses)), money(owed),
                     money(sum(float(r["discounts"]) for r in courses))])
    story += section("Summary by course") + [
        table(["Course", "Students", "Payments", "Collected", "Collectible", "Scholarship discounts"], body,
              [170, 80, 80, 150, 145, 145], right=(1, 2, 3, 4, 5), total=bool(body))]
    return send(story, f"yearly_{year}", wide=True, label=f"Full Year Report \u2022 {year}")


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
    due = sum(float(r["balance"]) for r in rows)
    story = head(title, wide=True) + cards([("Students", len(rows), "in this list", None),
        ("With balance", sum(1 for r in rows if r["balance"] > 0), "students", None),
        ("Total balance", money(due), "remaining", RED)], wide=True)
    story.append(table(["Student No.", "Name", "Course", "Year", "Status", "Balance"],
        [[r["student_number"], r["name"], r["course"], r["year_level"] or "-", r["status"].title(), money(r["balance"])] for r in rows],
        [110, 300, 100, 50, 90, 120], right=(5,)))
    return send(story, title.lower().replace(" ", "_"), wide=True, label=title)


def pages(stories, name, label):
    if not stories:
        raise HTTPException(404, "No records found for your selection (or past the last batch).")
    out = []
    for s in stories:
        out += s + [PageBreak()]
    return send(out[:-1], name, label=label)


@router.get("/assessments")
def bulk_assessments(course: str = "", year_level: int = 0, batch: int = Query(1, ge=1),
                     db: Session = Depends(get_db), _: User = Depends(staff)):
    rows = q(db, f"""SELECT x.*, s.student_number, {NAME} AS name, coalesce(c.code,'-') AS course
        FROM student_assessments x JOIN students s ON s.id=x.student_id LEFT JOIN courses c ON c.id=s.course_id
        WHERE x.status='active' AND s.deleted_at IS NULL AND (:c = '' OR c.code ILIKE :c) AND (:y = 0 OR x.year_level = :y)
        ORDER BY s.last_name, s.first_name, x.id LIMIT 300 OFFSET :o""", c=course.strip(), y=year_level, o=(batch - 1) * 300)
    return pages([assessment_story(db, r, r) for r in rows], f"assessments_batch{batch}", "Assessment of Fees")


@router.get("/receipts")
def bulk_receipts(start: date, end: date, batch: int = Query(1, ge=1), db: Session = Depends(get_db), _: User = Depends(staff)):
    """Listahan ng lahat ng bayad sa period (ang bawat AR ay nasa /receipt/{id})."""
    rows = q(db, f"""SELECT t.or_number, t.reference, {NAME} AS name, t.payment_channel, t.amount, t.description, t.meta,
        {DAY} AS d, t.status::text AS status, (SELECT a.account_number FROM accounts a WHERE a.student_id = s.id) AS account
        {PAID} ORDER BY d, t.id LIMIT 500 OFFSET :o""", a=start, b=end, o=(batch - 1) * 500)
    body = []
    for i, r in enumerate(rows, (batch - 1) * 500 + 1):
        alloc = (r["meta"] or {}).get("allocation") or []
        term = ", ".join(e["term_name"] for e in alloc) or (r["description"] or "-")
        body.append([i, r["or_number"] or r["reference"], r["name"], r["account"], term,
                     METHOD.get(r["payment_channel"], r["payment_channel"] or "-"), money(r["amount"]), r["d"], r["status"].title()])
    if body:
        body.append(["", "", "", "", "", "Grand Total", money(sum(float(r["amount"]) for r in rows)), "", ""])
    title = f"Payment Receipts \u2014 {start} to {end}"
    story = head(title, f"{len(rows)} transaction(s)" + (f" \u2022 batch {batch}" if batch > 1 else ""), wide=True)
    story.append(table(["#", "Reference", "Student", "Account ID", "Term", "Method", "Amount", "Date", "Status"], body,
                       [32, 105, 135, 90, 125, 78, 90, 70, 45], right=(6,), total=bool(body), empty="No payments in this period."))
    return send(story, f"receipts_{start}_{end}_batch{batch}", wide=True, label=f"Payment Receipts \u2022 {start} to {end}")


# ------------------------------------------------------------------ required reports
TODAY = "(now() AT TIME ZONE 'Asia/Manila')::date"
COLLECTIBLE = f"""SELECT s.student_number, {NAME} AS name, coalesce(c.code,'-') AS course, s.year_level,
   coalesce(x.total_assessment, 0) AS assessed,
   coalesce((SELECT sum(t.amount) FROM transactions t WHERE t.assessment_id = x.id AND t.kind='payment' AND t.status='paid'), 0) AS paid,
   a.balance,
   coalesce((SELECT sum(pt.balance) FROM student_payment_terms pt WHERE pt.assessment_id = x.id AND pt.balance > 0
             AND pt.due_date < {TODAY}), 0) AS overdue,
   (SELECT min(pt.due_date) FROM student_payment_terms pt WHERE pt.assessment_id = x.id AND pt.balance > 0
             AND (pt.due_date IS NULL OR pt.due_date >= {TODAY})) AS next_due
 FROM students s JOIN accounts a ON a.student_id = s.id LEFT JOIN courses c ON c.id = s.course_id
 LEFT JOIN student_assessments x ON x.student_id = s.id AND x.status = 'active'
 WHERE s.deleted_at IS NULL AND a.balance > 0 AND (:c = '' OR c.code ILIKE :c) AND (:y = 0 OR s.year_level = :y)"""


def collectibles(db: Session, course: str = "", year_level: int = 0):
    return q(db, f"{COLLECTIBLE} ORDER BY c.code NULLS LAST, s.year_level, s.last_name, s.first_name", c=course.strip(), y=year_level)


@router.get("/collectibles")
def collectibles_pdf(course: str = "", year_level: int = 0, db: Session = Depends(get_db), _: User = Depends(staff)):
    """Collectibles: lahat ng may balance, may hiwalay na overdue at susunod na due date."""
    rows = collectibles(db, course, year_level)
    tb, to = sum(float(r["balance"]) for r in rows), sum(float(r["overdue"]) for r in rows)
    body = [[r["student_number"], r["name"], r["course"], r["year_level"] or "-", money(r["assessed"]), money(r["paid"]),
             money(r["balance"]), money(r["overdue"]) if r["overdue"] else "-", r["next_due"] or "-"] for r in rows]
    if rows:
        body.append(["", "TOTAL", "", "", money(sum(float(r["assessed"]) for r in rows)), money(sum(float(r["paid"]) for r in rows)),
                     money(tb), money(to), ""])
    scope = (course.upper() or "All courses") + (f", year {year_level}" if year_level else "")
    story = head("Collectibles Report", scope, wide=True) + cards([("Students", len(rows), "with a balance", None),
        ("Total collectible", money(tb), "as of today", None), ("Overdue", money(to), "past due date", RED)], wide=True)
    story.append(table(["Student No.", "Name", "Course", "Yr", "Assessed", "Paid", "Balance", "Overdue", "Next due"], body,
                       [75, 175, 60, 30, 95, 90, 95, 85, 65], right=(4, 5, 6, 7), total=bool(body)))
    return send(story, "collectibles", wide=True, label="Collectibles Report")


BY_COURSE = f"""SELECT coalesce(c.code, '-') AS course,
   (SELECT count(*) FROM students s2 WHERE s2.course_id IS NOT DISTINCT FROM c.id AND s2.deleted_at IS NULL) AS students,
   coalesce((SELECT sum(t.amount) FROM transactions t JOIN students s3 ON s3.id = t.student_id
      WHERE s3.course_id IS NOT DISTINCT FROM c.id AND t.kind='payment' AND t.status='paid' AND {DAY} BETWEEN :a AND :b), 0) AS collected,
   coalesce((SELECT count(*) FROM transactions t JOIN students s3 ON s3.id = t.student_id
      WHERE s3.course_id IS NOT DISTINCT FROM c.id AND t.kind='payment' AND t.status='paid' AND {DAY} BETWEEN :a AND :b), 0) AS payments,
   coalesce((SELECT sum(a.balance) FROM accounts a JOIN students s4 ON s4.id = a.student_id
      WHERE s4.course_id IS NOT DISTINCT FROM c.id AND s4.deleted_at IS NULL), 0) AS collectible,
   coalesce((SELECT sum(x.discount_amount) FROM student_assessments x JOIN students s5 ON s5.id = x.student_id
      WHERE s5.course_id IS NOT DISTINCT FROM c.id AND x.status = 'active'), 0) AS discounts
 FROM courses c WHERE c.is_active"""


def by_course(db: Session, start: date, end: date):
    return q(db, f"{BY_COURSE} ORDER BY c.code", a=start, b=end)


@router.get("/by-course")
def by_course_pdf(start: date, end: date, db: Session = Depends(get_db), _: User = Depends(staff)):
    rows = by_course(db, start, end)
    got, owed = sum(float(r["collected"]) for r in rows), sum(float(r["collectible"]) for r in rows)
    disc = sum(float(r["discounts"]) for r in rows)
    body = [[r["course"], r["students"], r["payments"], money(r["collected"]), money(r["collectible"]), money(r["discounts"])] for r in rows]
    if rows:
        body.append(["TOTAL", sum(r["students"] for r in rows), sum(r["payments"] for r in rows), money(got), money(owed), money(disc)])
    story = head("Report by Course", f"Collections from {start} to {end}; collectibles and discounts as of today", wide=True)
    story += cards([("Collected", money(got), "in this period", GREEN), ("Collectible", money(owed), "as of today", RED),
                    ("Scholarship discounts", money(disc), "active assessments", None)], wide=True)
    story.append(table(["Course", "Students", "Payments", "Collected", "Collectible", "Scholarship discounts"], body,
                       [170, 80, 80, 150, 145, 145], right=(1, 2, 3, 4, 5), total=bool(body)))
    return send(story, f"by_course_{start}_{end}", wide=True, label="Report by Course")


def scholars(db: Session):
    return q(db, f"""SELECT coalesce(x.discount_name, 'Custom') AS scholarship, s.student_number, {NAME} AS name,
        coalesce(c.code,'-') AS course, x.discount_percent, x.discount_amount, t.school_year, t.semester
        FROM student_assessments x JOIN students s ON s.id = x.student_id JOIN academic_terms t ON t.id = x.term_id
        LEFT JOIN courses c ON c.id = s.course_id
        WHERE x.status = 'active' AND x.discount_amount > 0 ORDER BY 1, s.last_name, s.first_name""")


@router.get("/scholars")
def scholars_pdf(db: Session = Depends(get_db), _: User = Depends(staff)):
    rows = scholars(db)
    total = sum(float(r["discount_amount"]) for r in rows)
    body = [[r["scholarship"], r["student_number"], r["name"], r["course"], f"{float(r['discount_percent'] or 0):g}%",
             money(r["discount_amount"])] for r in rows]
    if rows:
        body.append(["TOTAL", "", f"{len(rows)} scholar(s)", "", "", money(total)])
    story = head("Scholarship Report", "Active assessments with a tuition fee discount", wide=True)
    story += cards([("Scholars", len(rows), "students", None), ("Total discount", money(total), "tuition fee discounts", GREEN)], wide=True)
    story.append(table(["Scholarship", "Student No.", "Name", "Course", "%", "Discount"], body,
                       [210, 100, 220, 90, 50, 100], right=(4, 5), total=bool(body)))
    return send(story, "scholars", wide=True, label="Scholarship Report")


# ------------------------------------------------------------------ cashier / year level / aging
CASH_DAY = """SELECT {DAY} AS day, coalesce(d.first_name || ' ' || d.last_name, 'Unknown') AS cashier,
   count(*) FILTER (WHERE t.kind = 'payment') AS n,
   coalesce(sum(t.amount) FILTER (WHERE t.kind = 'payment' AND t.payment_channel = 'cash'), 0) AS cash,
   coalesce(sum(t.amount) FILTER (WHERE t.kind = 'payment' AND t.payment_channel = 'gcash'), 0) AS gcash,
   coalesce(sum(t.amount) FILTER (WHERE t.kind = 'payment' AND t.payment_channel = 'bank'), 0) AS bank,
   coalesce(sum(t.amount) FILTER (WHERE t.kind = 'payment' AND t.payment_channel = 'maya'), 0) AS maya,
   coalesce(sum(t.amount) FILTER (WHERE t.kind = 'payment' AND t.payment_channel = 'card'), 0) AS card,
   coalesce(sum(t.amount) FILTER (WHERE t.kind = 'payment'), 0) AS total,
   coalesce(sum(t.amount) FILTER (WHERE t.kind = 'refund'), 0) AS refunds
 FROM transactions t LEFT JOIN v_user_directory d ON d.user_id = t.recorded_by
 WHERE t.kind IN ('payment', 'refund') AND t.status = 'paid' AND {DAY} BETWEEN :a AND :b
 GROUP BY 1, 2 ORDER BY 1, 2""".replace("{DAY}", DAY)


def by_cashier(db: Session, start: date, end: date):
    """Daily cash report: bawat araw at bawat cashier, hati-hati ayon sa paraan ng bayad, bawas ang refund. Hindi kasama ang void."""
    return [{**r, "net": r["total"] - r["refunds"]} for r in q(db, CASH_DAY, a=start, b=end)]


@router.get("/by-cashier")
def by_cashier_pdf(start: date, end: date, db: Session = Depends(get_db), _: User = Depends(staff)):
    rows = by_cashier(db, start, end)
    tot = {k: sum(float(r[k]) for r in rows) for k in ("cash", "gcash", "maya", "card", "bank", "total", "refunds", "net")}
    body = [[r["day"], r["cashier"], r["n"], money(r["cash"]), money(r["gcash"]), money(r["maya"]), money(r["card"]), money(r["bank"]), money(r["refunds"]) if r["refunds"] else "-",
             money(r["net"])] for r in rows]
    if rows:
        body.append(["TOTAL", "", sum(r["n"] for r in rows), money(tot["cash"]), money(tot["gcash"]), money(tot["maya"]), money(tot["card"]), money(tot["bank"]), money(tot["refunds"]), money(tot["net"])])
    story = head("Collection per Cashier (Daily Cash Report)", f"{start} to {end}; voided receipts are not included", wide=True)
    story += cards([("Net collected", money(tot["net"]), "after refunds", GREEN), ("Cash on hand", money(tot["cash"]), "cash payments", None),
                    ("Refunds", money(tot["refunds"]), "returned to students", RED)], wide=True)
    story.append(table(["Date", "Cashier", "Receipts", "Cash", "GCash", "Maya", "Card", "Bank", "Refunds", "Net"], body,
                       [65, 120, 55, 80, 80, 75, 75, 80, 70, 90], right=(2, 3, 4, 5, 6, 7, 8, 9), total=bool(body)))
    return send(story, f"by_cashier_{start}_{end}", wide=True, label="Collection per Cashier")


BY_YEAR = f"""SELECT y.lvl AS year_level,
   (SELECT count(*) FROM students s2 WHERE s2.year_level = y.lvl AND s2.deleted_at IS NULL) AS students,
   coalesce((SELECT count(*) FROM transactions t JOIN students s3 ON s3.id = t.student_id
      WHERE s3.year_level = y.lvl AND t.kind = 'payment' AND t.status = 'paid' AND {DAY} BETWEEN :a AND :b), 0) AS payments,
   coalesce((SELECT sum(t.amount) FROM transactions t JOIN students s3 ON s3.id = t.student_id
      WHERE s3.year_level = y.lvl AND t.kind = 'payment' AND t.status = 'paid' AND {DAY} BETWEEN :a AND :b), 0) AS collected,
   coalesce((SELECT sum(a.balance) FROM accounts a JOIN students s4 ON s4.id = a.student_id
      WHERE s4.year_level = y.lvl AND s4.deleted_at IS NULL), 0) AS collectible
 FROM generate_series(1, 6) AS y(lvl)"""


def by_year_level(db: Session, start: date, end: date):
    return [r for r in q(db, f"{BY_YEAR} ORDER BY y.lvl", a=start, b=end) if r["students"]]


@router.get("/by-year-level")
def by_year_level_pdf(start: date, end: date, db: Session = Depends(get_db), _: User = Depends(staff)):
    rows = by_year_level(db, start, end)
    got, owed = sum(float(r["collected"]) for r in rows), sum(float(r["collectible"]) for r in rows)
    body = [[f"Year {r['year_level']}", r["students"], r["payments"], money(r["collected"]), money(r["collectible"])] for r in rows]
    if rows:
        body.append(["TOTAL", sum(r["students"] for r in rows), sum(r["payments"] for r in rows), money(got), money(owed)])
    story = head("Report by Year Level", f"Collections from {start} to {end}; collectibles as of today", wide=True)
    story += cards([("Collected", money(got), "in this period", GREEN), ("Collectible", money(owed), "as of today", RED)], wide=True)
    story.append(table(["Year level", "Students", "Payments", "Collected", "Collectible"], body, [170, 100, 100, 200, 200], right=(1, 2, 3, 4), total=bool(body)))
    return send(story, f"by_year_level_{start}_{end}", wide=True, label="Report by Year Level")


AGING = """SELECT s.student_number, s.last_name || ', ' || s.first_name AS name, coalesce(c.code, '-') AS course,
   coalesce(sum(pt.balance) FILTER (WHERE pt.due_date IS NULL OR pt.due_date > {T}), 0) AS current,
   coalesce(sum(pt.balance) FILTER (WHERE pt.due_date <= {T} AND {T} - pt.due_date <= 30), 0) AS d30,
   coalesce(sum(pt.balance) FILTER (WHERE {T} - pt.due_date BETWEEN 31 AND 60), 0) AS d60,
   coalesce(sum(pt.balance) FILTER (WHERE {T} - pt.due_date > 60), 0) AS d90,
   sum(pt.balance) AS total
 FROM student_payment_terms pt JOIN student_assessments sa ON sa.id = pt.assessment_id AND sa.status = 'active'
 JOIN students s ON s.id = sa.student_id AND s.deleted_at IS NULL LEFT JOIN courses c ON c.id = s.course_id
 WHERE pt.balance > 0 GROUP BY s.id, c.code
 ORDER BY coalesce(sum(pt.balance) FILTER (WHERE {T} - pt.due_date > 60), 0) DESC, sum(pt.balance) DESC, s.last_name""".replace("{T}", "(now() AT TIME ZONE 'Asia/Manila')::date")


def aging(db: Session):
    """Aging ng receivables ayon sa dami ng araw na lampas sa due date: 0-30, 31-60, higit 60. May 'Not yet due' din."""
    rows = q(db, AGING)
    keys = ("current", "d30", "d60", "d90", "total")
    return rows, {k: sum(float(r[k]) for r in rows) for k in keys}


@router.get("/aging")
def aging_pdf(db: Session = Depends(get_db), _: User = Depends(staff)):
    rows, t = aging(db)
    body = [[r["student_number"], r["name"], r["course"], money(r["current"]) if r["current"] else "-", money(r["d30"]) if r["d30"] else "-",
             money(r["d60"]) if r["d60"] else "-", money(r["d90"]) if r["d90"] else "-", money(r["total"])] for r in rows]
    if rows:
        body.append(["", "TOTAL", "", money(t["current"]), money(t["d30"]), money(t["d60"]), money(t["d90"]), money(t["total"])])
    story = head("Aging of Receivables", "Unpaid payment terms by days past the due date, as of today", wide=True)
    story += cards([("Not yet due", money(t["current"]), "", None), ("0-30 days", money(t["d30"]), "overdue", None),
                    ("31-60 days", money(t["d60"]), "overdue", RED), ("Over 60 days", money(t["d90"]), "overdue", RED)], wide=True)
    story.append(table(["Student No.", "Name", "Course", "Not yet due", "0-30 days", "31-60 days", "Over 60", "Total"], body,
                       [75, 170, 55, 95, 95, 95, 95, 100], right=(3, 4, 5, 6, 7), total=bool(body)))
    return send(story, "aging", wide=True, label="Aging of Receivables")


# ------------------------------------------------------------------ account approval slip
REG_ROOT = __import__("pathlib").Path(__file__).resolve().parent.parent / "storage"


@router.get("/registration/{reg_id}")
def approval_slip(reg_id: int, db: Session = Depends(get_db), _: User = Depends(staff)):
    """Account approval slip: photo, details, verification checklist, pirma ng Accounting."""
    r = q(db, """SELECT r.*, (SELECT d.first_name || ' ' || d.last_name FROM v_user_directory d WHERE d.user_id = r.reviewed_by) AS reviewer,
        (SELECT s.student_number FROM students s WHERE s.metadata->>'registration_id' = CAST(r.id AS text) LIMIT 1) AS student_number
        FROM student_registrations r WHERE r.id = :i""", i=reg_id)
    if not r:
        raise HTTPException(404, "Registration not found.")
    r = r[0]
    if r["status"] != "approved":
        raise HTTPException(409, "The approval slip is available after the account is approved.")
    v = r["verification"] or {}
    photo = ""
    if r["photo_path"] and r["photo_path"].lower().endswith((".jpg", ".jpeg", ".png")):
        path = (REG_ROOT / r["photo_path"]).resolve()
        if path.is_file() and (REG_ROOT / "registrations").resolve() in path.parents:
            photo = Image(str(path), width=96, height=96)
    name = " ".join(x for x in (r["first_name"], r["middle_name"], r["last_name"], r["suffix"]) if x)
    info = details([["Student No.", r["student_number"] or "-"], ["Name", name], ["Course", r["course"]],
                    ["Year / Semester", f"{r['year_level']}, {r['semester']}, S.Y. {r['school_year']}"],
                    ["Student type", r["student_type"].title()], ["Email", r["email"]], ["Contact", r["contact_number"]]],
                   [90, 335])
    top = Table([[photo or Paragraph("No photo", CENTER), info]], colWidths=[110, 425])
    top.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0)]))
    checks = v.get("checks") or {}
    labels = {"identity_verified": "Identity checked against valid ID", "photo_matches": "2x2 photo matches the applicant",
              "white_form_verified": "Scanned white form checked and signed", "documents_complete": "All required documents complete"}
    rows = [[lbl, "Verified" if checks.get(k) else "Not verified"] for k, lbl in labels.items()]
    when = (v.get("verified_at") or "")[:10]
    story = head("Student Account Approval Slip", f"Registration {r['tracking_token']}") + [top, Spacer(1, 14)]
    story += section("Accounting verification") + [
        table(["Check", "Result"], rows, [415, 120]), Spacer(1, 8),
        Paragraph(f"<b>Remarks:</b> {escape(v.get('remarks') or '-')}", BODY),
        Table([[_sign(v.get("verified_by") or r["reviewer"] or "", f"Accounting - Verified and approved {when}"),
                _sign(name, "Student")]], colWidths=[267, 267])]
    return send(story, f"approval_{r['tracking_token']}", inline=True, label="Account Approval Slip")