from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import accounting, auth, catalog, manage, office, pdfs, password_reset, portal, registration, student_payments
from .config import settings
from .deps import require_roles

app = FastAPI(title="CCDIPORTAL API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.CORS_ORIGINS.split(",")],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(registration.router)
app.include_router(password_reset.router)
app.include_router(portal.router)
app.include_router(student_payments.router)
app.include_router(student_payments.accounting_router, dependencies=[Depends(accounting.payment_guard)])
app.include_router(accounting.router)
app.include_router(office.router)
app.include_router(catalog.router)
app.include_router(pdfs.router)
app.include_router(manage.router)


# --- Role guard demos (palitan ng totoong routers mamaya) ---
@app.get("/api/admin/ping", dependencies=[Depends(require_roles("administrator"))])
def admin_ping():
    return {"ok": "administrator only"}


@app.get("/api/accounting/ping", dependencies=[Depends(require_roles("administrator", "accounting"))])
def accounting_ping():
    return {"ok": "administrator or accounting"}


@app.get("/api/health")
def health():
    return {"status": "ok"}