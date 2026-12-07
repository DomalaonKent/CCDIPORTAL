import logging
import smtplib
import ssl
from email.message import EmailMessage

from .config import settings

log = logging.getLogger("ccdi.mail")


def send_mail(to: str, subject: str, body: str) -> bool:
    """Magpadala ng email. Kapag walang SMTP_HOST sa .env (dev mode), ipi-print lang sa terminal."""
    if not settings.SMTP_HOST:
        print(f"\n===== [DEV MAIL] =====\nTo: {to}\nSubject: {subject}\n\n{body}\n======================\n", flush=True)
        return False

    msg = EmailMessage()
    msg["From"] = settings.SMTP_FROM or settings.SMTP_USER
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(body)
    try:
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
    except Exception:
        log.exception("Failed to send email to %s", to)
        print(f"\n[MAIL FAILED] To: {to}\nSubject: {subject}\n\n{body}\n", flush=True)
        return False