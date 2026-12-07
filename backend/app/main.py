from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import auth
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