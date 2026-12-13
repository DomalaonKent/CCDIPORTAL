import json
import logging
import smtplib
import ssl
import urllib.error
import urllib.request
from email.message import EmailMessage
from email.utils import parseaddr

from .config import settings

log = logging.getLogger("ccdi.mail")


def mail_enabled() -> bool:
    """May naka-set na paraan ng pagpapadala (Google Apps Script, Brevo API, o SMTP)?"""
    return bool(settings.GAS_MAIL_URL or settings.BREVO_API_KEY or settings.SMTP_HOST)


def _send_gas(to: str, subject: str, body: str, html: str | None = None) -> bool:
    """Google Apps Script web app: ang Gmail ng may-ari ng script ang magpapadala (port 443, gumagana sa Render free)."""
    payload = {"secret": settings.GAS_MAIL_SECRET, "to": to, "subject": subject, "body": body, "html": html, "name": settings.MAIL_FROM_NAME}
    req = urllib.request.Request(
        settings.GAS_MAIL_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={"content-type": "application/json"},
        method="POST",
    )
    # Sumasagot ang Apps Script ng redirect; sinusundan ito ng urllib (nagagawa na ang pagpapadala sa unang request).
    with urllib.request.urlopen(req, timeout=30) as r:
        data = json.loads(r.read().decode("utf-8", "ignore") or "{}")
    if not data.get("ok"):
        log.error("Apps Script mail rejected email to %s: %s", to, data.get("error"))
    return bool(data.get("ok"))


def _send_brevo(to: str, subject: str, body: str, html: str | None = None) -> bool:
    """HTTP API ng Brevo. Port 443 ito, kaya hindi nahaharang ng Render free."""
    from_name, from_email = parseaddr(settings.SMTP_FROM or settings.SMTP_USER)
    payload = {
        "sender": {"name": from_name or settings.MAIL_FROM_NAME, "email": from_email},
        "to": [{"email": to}],
        "subject": subject,
        "textContent": body,
    }
    if html:
        payload["htmlContent"] = html
    req = urllib.request.Request(
        "https://api.brevo.com/v3/smtp/email",
        data=json.dumps(payload).encode("utf-8"),
        headers={"api-key": settings.BREVO_API_KEY, "accept": "application/json", "content-type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return 200 <= r.status < 300
    except urllib.error.HTTPError as e:
        log.error("Brevo rejected email to %s: %s %s", to, e.code, e.read().decode("utf-8", "ignore")[:300])
        return False


def _send_smtp(to: str, subject: str, body: str, html: str | None = None) -> bool:
    msg = EmailMessage()
    msg["From"] = settings.SMTP_FROM or settings.SMTP_USER
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(body)
    if html:
        msg.add_alternative(html, subtype="html")
    if settings.SMTP_PORT == 465:
        with smtplib.SMTP_SSL(settings.SMTP_HOST, 465, timeout=15, context=ssl.create_default_context()) as s:
            if settings.SMTP_USER:
                s.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            s.send_message(msg)
    else:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as s:
            s.starttls(context=ssl.create_default_context())
            if settings.SMTP_USER:
                s.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            s.send_message(msg)
    return True


def send_mail(to: str, subject: str, body: str, html: str | None = None) -> bool:
    """Magpadala ng email. Google Apps Script kung may GAS_MAIL_URL, tapos Brevo API (BREVO_API_KEY), tapos SMTP.
    Kapag lahat ay walang laman (dev mode), ipi-print lang sa terminal."""
    if not mail_enabled():
        print(f"\n===== [DEV MAIL] =====\nTo: {to}\nSubject: {subject}\n\n{body}\n======================\n", flush=True)
        return False
    try:
        if settings.GAS_MAIL_URL:
            return _send_gas(to, subject, body, html)
        return _send_brevo(to, subject, body, html) if settings.BREVO_API_KEY else _send_smtp(to, subject, body, html)
    except Exception:
        log.exception("Failed to send email to %s", to)
        return False