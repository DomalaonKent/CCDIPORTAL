"""Magandang HTML email ng CCDI Account Portal (logo, kulay ayon sa uri, resibo/detalye, button, footer)
+ plain-text na kapalit para sa mga email app na walang HTML.

Gamitin:
    text, html = build_email(kind="payment_approved", name="Juan Dela Cruz", message="...",
                             details=[("Amount Paid", "₱5,000.00"), ("Official Receipt No.", "OR-2026-000001")],
                             link="/student/transactions")

Kulay ayon sa `kind`:
    berde   = resibo / approved          pula    = due date (malapit na)      mas dark na pula = overdue
    asul    = announcement               orange  = payment hindi na-approve   teal    = registration approved
    violet  = registration update        indigo  = adjustment                 cyan    = refund
    slate   = voided                     amber   = password / account access
"""
from datetime import datetime
from html import escape

from .config import settings

PALETTE = {
    "green":   dict(c="#16a34a", dark="#14532d", tint="#f0fdf4", line="#bbf7d0"),
    "red":     dict(c="#dc2626", dark="#7f1d1d", tint="#fef2f2", line="#fecaca"),
    "crimson": dict(c="#be123c", dark="#881337", tint="#fff1f2", line="#fecdd3"),
    "blue":    dict(c="#2563eb", dark="#1e3a8a", tint="#eff6ff", line="#bfdbfe"),
    "orange":  dict(c="#ea580c", dark="#7c2d12", tint="#fff7ed", line="#fed7aa"),
    "teal":    dict(c="#0d9488", dark="#134e4a", tint="#f0fdfa", line="#99f6e4"),
    "violet":  dict(c="#7c3aed", dark="#4c1d95", tint="#f5f3ff", line="#ddd6fe"),
    "indigo":  dict(c="#4f46e5", dark="#312e81", tint="#eef2ff", line="#c7d2fe"),
    "cyan":    dict(c="#0891b2", dark="#164e63", tint="#ecfeff", line="#a5f3fc"),
    "slate":   dict(c="#475569", dark="#1e293b", tint="#f8fafc", line="#cbd5e1"),
    "amber":   dict(c="#d97706", dark="#78350f", tint="#fffbeb", line="#fde68a"),
}

_DUE_NOTE = ("Please settle your payment on or before the due date to avoid late charges or disruption to your enrollment status. "
             "You can pay online through the Make Payment page of the portal, or at the cashier's office. "
             "If you have already paid, you may disregard this notice.")

# kind -> hitsura at laman. highlight = pangalan ng detalye na ilalabas nang malaki; sub = (detalye, unahang salita) sa ilalim nito.
STYLES: dict[str, dict] = {
    "payment_approved": dict(color="green", icon="&#10003;", eyebrow="OFFICIAL RECEIPT", headline="Payment Approved",
                             subline="Your payment was received and verified by the Cashier.", box="Receipt details",
                             highlight="Amount Paid", sub=("Date Paid", "Paid on"), button="View Receipt", link="/student/transactions",
                             note="Keep this email as your copy of the receipt. You can also open it anytime in your Transaction History.",
                             dashboard=True),
    "payment_rejected": dict(color="orange", icon="&#10005;", eyebrow="PAYMENT UPDATE", headline="Payment Not Approved",
                             subline="We could not verify this payment.", box="Payment details", highlight="Amount", sub=None,
                             button="Submit a New Payment", link="/student/payment", note=None, dashboard=True),
    "payment_due_soon": dict(color="red", icon="!", eyebrow="PAYMENT REMINDER", headline="Payment Due Soon",
                             subline="Please settle your balance on or before the due date.", box="Payment due",
                             highlight="Amount Due", sub=("Due Date", "Due on"), button="View Payment Details",
                             link="/student/payment", note=_DUE_NOTE, dashboard=True),
    "payment_overdue": dict(color="crimson", icon="!", eyebrow="OVERDUE NOTICE", headline="Payment Overdue",
                            subline="This payment is already past its due date.", box="Payment due",
                            highlight="Amount Due", sub=("Due Date", "Was due on"), button="Pay Now", link="/student/payment",
                            note=("Please settle your balance as soon as possible to avoid further penalties or disruption to your "
                                  "enrollment status. You can pay online through the Make Payment page of the portal, or at the "
                                  "cashier's office. If you have already paid, you may disregard this notice."), dashboard=True),
    "announcement": dict(color="blue", icon="&#128226;", emoji=True, eyebrow="ANNOUNCEMENT", headline="New Announcement",
                         subline="", box="Details", highlight=None, sub=None,
                         button="Open Notifications", link="/student/notifications", note=None, dashboard=True),
    "registration_approved": dict(color="teal", icon="&#9733;", eyebrow="WELCOME TO CCDI", headline="Registration Approved",
                                  subline="Your student account is ready.", box="Account details", highlight=None, sub=None,
                                  button="Log in to the Portal", link="/login", note=None, dashboard=False),
    "registration_update": dict(color="violet", icon="&#128221;", emoji=True, eyebrow="REGISTRATION", headline="Registration Update",
                                subline="There is an update about your registration.", box="Details", highlight=None, sub=None,
                                button="Open the Portal", link="/", note=None, dashboard=False),
    "adjustment": dict(color="indigo", icon="&#177;", eyebrow="ACCOUNT NOTICE", headline="Account Adjustment",
                       subline="A change was posted to your account.", box="Details", highlight=None, sub=None,
                       button="View My Account", link="/student/account", note=None, dashboard=True),
    "refund": dict(color="cyan", icon="&#8617;", eyebrow="REFUND", headline="Refund Recorded",
                   subline="A refund was recorded on your account.", box="Details", highlight=None, sub=None,
                   button="View Transaction History", link="/student/transactions", note=None, dashboard=True),
    "payment_voided": dict(color="slate", icon="&#128683;", emoji=True, eyebrow="ACCOUNT NOTICE", headline="Entry Voided",
                           subline="An entry on your account was voided.", box="Details", highlight=None, sub=None,
                           button="View Transaction History", link="/student/transactions", note=None, dashboard=True),
    "password_reset": dict(color="amber", icon="&#128274;", emoji=True, eyebrow="SECURITY", headline="Reset Your Password",
                           subline="Use the button below to choose a new password.", box="Details", highlight=None, sub=None,
                           button="Reset My Password", link="/login",
                           note=("If you did not request this, you can safely ignore this email. "
                                 "Your password will not change until you create a new one."), dashboard=False),
    "account_access": dict(color="amber", icon="&#128274;", emoji=True, eyebrow="ACCOUNT ACCESS", headline="Your Account Access",
                           subline="Use the temporary password below to log in.", box="Login details", highlight=None, sub=None,
                           button="Log in to the Portal", link="/login",
                           note=("You will be asked to choose a new password right after you log in. "
                                 "For your security, never share this password with anyone."), dashboard=False),
}
DEFAULT = dict(color="blue", icon="&#128276;", emoji=True, eyebrow="NOTIFICATION", headline="New Notification", subline="", box="Details",
               highlight=None, sub=None, button="Open the Portal", link="/student/notifications", note=None, dashboard=True)


def _url(path: str | None) -> str:
    if path and path.startswith(("http://", "https://")):
        return path
    base = settings.FRONTEND_URL.rstrip("/")
    return base + (path if path and path.startswith("/") else "/" + (path or ""))


def _logo_url() -> str:
    return settings.EMAIL_LOGO_URL or f"{settings.FRONTEND_URL.rstrip('/')}/images/ccdilogo.png"


def _paragraphs(text: str, color: str = "#374151", size: int = 15) -> str:
    out = []
    for block in escape((text or "").strip()).split("\n\n"):
        out.append(f'<p style="margin:0 0 14px;font-size:{size}px;line-height:1.65;color:{color}">{block.replace(chr(10), "<br>")}</p>')
    return "".join(out)


def build_email(*, kind: str, name: str, message: str, details: list[tuple[str, str]] | None = None,
                link: str | None = None, button: str | None = None, headline: str | None = None,
                subline: str | None = None, note: str | None = None, eyebrow: str | None = None, box: str | None = None,
                big: tuple[str, str] | None = None, big_sub: str | None = None) -> tuple[str, str]:
    """Ibinabalik ang (plain_text, html).
    big/big_sub = malaking halaga sa gitna (hal. ("Your Midterm Balance", "₱5,625.00"), "Due on November 11, 2026").
    Kung walang ibinigay, kukunin ito sa `details` ayon sa uri (hal. Amount Paid sa resibo)."""
    s = STYLES.get(kind, DEFAULT)
    p = PALETTE[s["color"]]
    c, dark, tint, line = p["c"], p["dark"], p["tint"], p["line"]
    head = headline or s["headline"]
    eyebrow_text = eyebrow or s["eyebrow"]
    box_title = box or s["box"]
    sub_line = s["subline"] if subline is None else subline
    note = s["note"] if note is None else note
    label = button or s["button"]
    url = _url(link or s["link"])

    rows = [(k, str(v)) for k, v in (details or []) if v not in (None, "")]
    given_big = big is not None
    if s["highlight"] and not given_big:
        for i, (k, v) in enumerate(rows):
            if k == s["highlight"]:
                big = (k, v)
                rows.pop(i)
                break
    if big and s["sub"] and not given_big:
        for i, (k, v) in enumerate(rows):
            if k == s["sub"][0]:
                big_sub = f'{s["sub"][1]} {v}'
                rows.pop(i)
                break

    # ------------------------------------------------ plain text
    t = [f"Hello {name},", "", head.upper(), "", message.strip(), ""]
    if big:
        t += [f"{big[0]}: {big[1]}" + (f" ({big_sub})" if big_sub else "")]
    t += [f"{k}: {v}" for k, v in rows]
    if big or rows:
        t.append("")
    if note:
        t += [note, ""]
    t += [f"{label}: {url}", "", "- CCDI Account Portal"]
    text = "\n".join(t)

    # ------------------------------------------------ HTML
    if s.get("emoji"):  # emoji = puting bilog na may kulay na gilid
        inner = (f'width="62" height="62" align="center" valign="middle" style="width:62px;height:62px;background:#ffffff;border:3px solid {c};'
                 f'border-radius:34px;font-size:28px;line-height:62px;text-align:center;font-family:Arial,Helvetica,sans-serif"')
    else:  # simbolo = solidong kulay na bilog
        inner = (f'width="62" height="62" align="center" valign="middle" style="width:62px;height:62px;background:{c};border-radius:31px;'
                 f'color:#ffffff;font-size:30px;font-weight:bold;line-height:62px;text-align:center;font-family:Arial,Helvetica,sans-serif"')
    hero_icon = (
        f'<table role="presentation" align="center" cellpadding="0" cellspacing="0"><tr><td style="background:{tint};border-radius:50px;padding:9px">'
        f'<table role="presentation" cellpadding="0" cellspacing="0"><tr><td {inner}>{s["icon"]}</td></tr></table></td></tr></table>')

    big_html = ""
    if big:
        big_html = (
            f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 20px;background:{tint};'
            f'border:1px solid {line};border-radius:14px"><tr><td align="center" style="padding:22px 16px">'
            f'<div style="font-size:12px;letter-spacing:1.6px;font-weight:bold;color:{dark}">{escape(big[0].upper())}</div>'
            f'<div style="font-size:38px;line-height:1.2;font-weight:bold;color:{c};margin-top:6px">{escape(big[1])}</div>'
            + (f'<div style="font-size:13px;color:{dark};margin-top:6px">{escape(big_sub)}</div>' if big_sub else "")
            + '</td></tr></table>')

    card_html = ""
    if rows:
        body_rows = "".join(
            f'<tr><td style="padding:11px 0;border-top:1px dashed #d1d5db;font-size:13px;color:#6b7280;vertical-align:top">{escape(k)}</td>'
            f'<td align="right" style="padding:11px 0 11px 16px;border-top:1px dashed #d1d5db;font-size:14px;font-weight:bold;color:#111827;'
            f'vertical-align:top">{escape(v)}</td></tr>' for k, v in rows)
        card_html = (
            f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border:1px solid #e5e7eb;border-radius:14px">'
            f'<tr><td style="padding:16px 22px 0"><span style="display:inline-block;width:8px;height:8px;background:{c};border-radius:4px"></span>'
            f'<span style="font-size:12px;letter-spacing:1.4px;font-weight:bold;color:#374151;margin-left:8px">{escape(box_title.upper())}</span></td></tr>'
            f'<tr><td style="padding:8px 22px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">{body_rows}</table></td></tr></table>')

    note_html = ""
    if note:
        note_html = (
            f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;background:{tint};border-radius:10px">'
            f'<tr><td width="5" style="width:5px;background:{c};border-radius:10px 0 0 10px;font-size:0;line-height:0">&nbsp;</td>'
            f'<td style="padding:14px 18px;font-size:13px;line-height:1.65;color:{dark}">{escape(note)}</td></tr></table>')

    dash_html = (f'<div style="font-size:13px;line-height:1.6;color:#6b7280;text-align:center;margin-top:20px">Or <a href="{escape(_url("/student"))}" '
                 f'style="color:{c};font-weight:bold">open your dashboard</a> to review your account.</div>') if s["dashboard"] else ""

    year = datetime.now().year
    preheader = escape((sub_line or message).strip()[:110])
    html = f"""<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{escape(head)}</title></head>
<body style="margin:0;padding:0;background:#eef1f6">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">{preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef1f6"><tr><td align="center" style="padding:28px 12px;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;background:#ffffff;border-radius:16px">
<tr><td style="background:{c};height:6px;line-height:6px;font-size:0;border-radius:16px 16px 0 0">&nbsp;</td></tr>
<tr><td align="center" style="padding:26px 32px 4px">
<table role="presentation" align="center" cellpadding="0" cellspacing="0"><tr>
<td valign="middle" style="padding-right:12px"><img src="{escape(_logo_url())}" width="56" alt="CCDI" style="display:block;border:0;height:auto"></td>
<td valign="middle" align="left"><div style="font-size:19px;font-weight:bold;color:#0a2357">CCDI Account Portal</div>
<div style="font-size:12px;color:#6b7280;margin-top:2px">Computer Communication Development Institute</div></td></tr></table>
</td></tr>
<tr><td align="center" style="padding:26px 40px 6px">
{hero_icon}
<div style="font-size:11px;letter-spacing:2px;font-weight:bold;color:{c};margin-top:18px">{escape(eyebrow_text)}</div>
<div style="font-size:28px;line-height:1.25;font-weight:bold;color:#111827;margin-top:6px">{escape(head)}</div>
{f'<div style="font-size:14px;line-height:1.5;color:#6b7280;margin-top:8px">{escape(sub_line)}</div>' if sub_line else ""}
</td></tr>
<tr><td style="padding:24px 40px 8px">
<p style="margin:0 0 14px;font-size:15px;color:#111827">Hello, <b>{escape(name)}</b>.</p>
{_paragraphs(message)}
{big_html}{card_html}{note_html}
<table role="presentation" align="center" cellpadding="0" cellspacing="0"><tr><td align="center" style="background:{c};border-radius:999px">
<a href="{escape(url)}" style="display:inline-block;padding:15px 36px;font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none">{escape(label)}</a>
</td></tr></table>
{dash_html}
</td></tr>
<tr><td style="padding:30px 0 0;font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td align="center" style="background:#0a2357;border-radius:0 0 16px 16px;padding:24px 32px">
<div style="font-size:14px;font-weight:bold;color:#ffffff">CCDI Account Portal</div>
<div style="font-size:12px;color:#c7d2fe;margin-top:4px">Computer Communication Development Institute</div>
<div style="font-size:11px;line-height:1.6;color:#93a4d1;margin-top:12px">This is an automated message. Please do not reply to this email.<br>&copy; {year} CCDI. All rights reserved.</div>
</td></tr>
</table></td></tr></table></body></html>"""
    return text, html