import secrets
import string
import uuid
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Form, HTTPException, UploadFile, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from .db import get_db
from .models import StudentRegistration, User
from .security import hash_password

router = APIRouter(prefix="/api/auth", tags=["registration"])

# Kapareho ng lumang system (RegisteredUserController::COURSES)
COURSES = [
    "Associate in Computer Technology - Networking",
    "BS Computer Science",
    "BS Information Technology",
    "BS Information Systems",
    "BS Engineering Technology - Electronics",
    "BS Engineering Technology - Electrical",
]

STORAGE_DIR = Path(__file__).resolve().parent.parent / "storage" / "registrations"
ALLOWED_EXT = {".jpg", ".jpeg", ".png", ".pdf"}
MAX_FILE_BYTES = 5 * 1024 * 1024

STATUS_LABEL = {
    "pending": "Pending Review",
    "approved": "Approved",
    "rejected": "Rejected",
    "needs_revision": "Needs Revision",
}


def field_error(field: str, message: str) -> HTTPException:
    """422 na may parehong hugis ng FastAPI validation error, para madaling ma-map sa form."""
    return HTTPException(
        status.HTTP_422_UNPROCESSABLE_ENTITY,
        detail=[{"loc": ["body", field], "msg": message, "type": "value_error"}],
    )


class RegisterForm(BaseModel):
    # Personal
    last_name: str = Field(min_length=1, max_length=100)
    first_name: str = Field(min_length=1, max_length=100)
    middle_name: str | None = Field(None, max_length=100)
    suffix: str | None = Field(None, max_length=20)
    gender: Literal["Male", "Female", "Other", "Prefer not to say"] | None = None
    birthdate: date
    civil_status: Literal["Single", "Married", "Widowed", "Separated"] | None = None
    contact_number: str = Field(min_length=1, max_length=20)
    email: str = Field(min_length=3, max_length=255, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    # Address
    address_house: str | None = Field(None, max_length=255)
    address_street: str | None = Field(None, max_length=255)
    address_barangay: str = Field(min_length=1, max_length=255)
    address_city: str = Field(min_length=1, max_length=255)
    address_province: str = Field(min_length=1, max_length=255)
    address_zip: str | None = Field(None, max_length=10)
    # Academic
    existing_student_id: str | None = Field(None, max_length=50)
    course: str = Field(min_length=1, max_length=255)
    year_level: Literal["1st Year", "2nd Year", "3rd Year", "4th Year"]
    semester: Literal["1st Semester", "2nd Semester", "Summer"]
    school_year: str = Field(pattern=r"^\d{4}-\d{4}$")
    student_type: Literal["new", "old", "transferee", "returnee", "irregular"]
    # Guardian
    guardian_name: str | None = Field(None, max_length=255)
    guardian_contact: str | None = Field(None, max_length=20)
    emergency_contact: str | None = Field(None, max_length=255)
    # Account
    password: str = Field(min_length=8, max_length=72)
    password_confirmation: str

    # Blank na input galing sa form = walang laman
    @field_validator("*", mode="before")
    @classmethod
    def blank_to_none(cls, v):
        if isinstance(v, str):
            v = v.strip()
            return v or None
        return v


def _school_years() -> list[str]:
    y = date.today().year
    return [f"{n}-{n + 1}" for n in range(y - 1, y + 2)]


def _new_token() -> str:
    alphabet = string.ascii_uppercase + string.digits
    return "-".join("".join(secrets.choice(alphabet) for _ in range(4)) for _ in range(3))


async def _save_file(upload: UploadFile | None, folder: Path, field: str) -> str | None:
    if upload is None or not upload.filename:
        return None
    ext = Path(upload.filename).suffix.lower()
    if ext not in ALLOWED_EXT:
        raise field_error(field, "The file must be a JPG, PNG or PDF.")
    data = await upload.read()
    if len(data) > MAX_FILE_BYTES:
        raise field_error(field, "The file may not be greater than 5MB.")
    folder.mkdir(parents=True, exist_ok=True)
    name = f"{field}-{uuid.uuid4().hex}{ext}"
    (folder / name).write_bytes(data)
    return str(Path("registrations") / folder.name / name)


@router.get("/registration-options")
def registration_options():
    return {"courses": COURSES, "currentYear": date.today().year, "schoolYears": _school_years()}


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(
    data: Annotated[RegisterForm, Form()],
    valid_id: UploadFile | None = None,
    proof_of_enrollment: UploadFile | None = None,
    db: Session = Depends(get_db),
):
    if data.password != data.password_confirmation:
        raise field_error("password", "The password field confirmation does not match.")
    if data.birthdate >= date.today():
        raise field_error("birthdate", "Birthdate must be in the past.")

    existing = db.scalar(
        select(StudentRegistration).where(
            StudentRegistration.email == data.email,
            StudentRegistration.status.in_(["pending", "needs_revision"]),
        )
    )
    if existing:
        raise field_error(
            "email",
            "A registration with this email is already under review. "
            f"Track your status using token: {existing.tracking_token}",
        )
    if db.scalar(
        select(StudentRegistration.id).where(
            StudentRegistration.email == data.email, StudentRegistration.status == "approved"
        )
    ) or db.scalar(select(User.id).where(User.email == data.email)):
        raise field_error("email", "An account with this email already exists. Please log in instead.")

    reg = StudentRegistration(
        tracking_token=_new_token(),
        password_hash=hash_password(data.password),
        submitted_at=datetime.now(timezone.utc),
        **data.model_dump(exclude={"password", "password_confirmation"}),
    )
    db.add(reg)
    db.flush()  # para magkaroon ng id para sa folder ng files

    try:
        folder = STORAGE_DIR / str(reg.id)
        reg.valid_id_path = await _save_file(valid_id, folder, "valid_id")
        reg.proof_of_enrollment_path = await _save_file(proof_of_enrollment, folder, "proof_of_enrollment")
        db.commit()
    except Exception:
        db.rollback()
        raise

    return {"tracking_token": reg.tracking_token}


@router.get("/registration-status/{token}")
def registration_status(token: str, db: Session = Depends(get_db)):
    reg = db.scalar(select(StudentRegistration).where(StudentRegistration.tracking_token == token.upper()))
    if not reg:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Registration not found.")
    middle = f" {reg.middle_name}" if reg.middle_name else ""
    suffix = f" {reg.suffix}" if reg.suffix else ""
    return {
        "id": reg.id,
        "tracking_token": reg.tracking_token,
        "full_name": f"{reg.first_name}{middle} {reg.last_name}{suffix}",
        "email": reg.email,
        "course": reg.course,
        "year_level": reg.year_level,
        "student_type": reg.student_type,
        "submitted_at": reg.submitted_at.isoformat(),
        "reviewed_at": reg.reviewed_at.isoformat() if reg.reviewed_at else None,
        "status": reg.status,
        "status_label": STATUS_LABEL.get(reg.status, reg.status),
        "rejection_reason": reg.rejection_reason,
        "revision_notes": reg.revision_notes,
    }
