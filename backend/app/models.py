from datetime import date, datetime

from sqlalchemy import BigInteger, Boolean, Date, Enum as PgEnum, ForeignKey, SmallInteger, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(20))  # administrator | accounting | student
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    must_change_password: Mapped[bool] = mapped_column(Boolean, default=False)
    last_login_at: Mapped[datetime | None]

    administrator: Mapped["Administrator | None"] = relationship(back_populates="user", uselist=False)
    accounting: Mapped["AccountingStaff | None"] = relationship(back_populates="user", uselist=False)
    student: Mapped["Student | None"] = relationship(back_populates="user", uselist=False)

    @property
    def profile(self):
        return self.administrator or self.accounting or self.student

    @property
    def full_name(self) -> str:
        p = self.profile
        return f"{p.first_name} {p.last_name}" if p else self.email


class Administrator(Base):
    __tablename__ = "administrators"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), unique=True)
    last_name: Mapped[str] = mapped_column(String(100))
    first_name: Mapped[str] = mapped_column(String(100))
    middle_name: Mapped[str | None] = mapped_column(String(100))
    admin_type: Mapped[str] = mapped_column(String(20))
    department: Mapped[str] = mapped_column(String(100))

    user: Mapped[User] = relationship(back_populates="administrator")


class AccountingStaff(Base):
    __tablename__ = "accounting_staff"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), unique=True)
    last_name: Mapped[str] = mapped_column(String(100))
    first_name: Mapped[str] = mapped_column(String(100))
    middle_name: Mapped[str | None] = mapped_column(String(100))
    position: Mapped[str | None] = mapped_column(String(100))

    user: Mapped[User] = relationship(back_populates="accounting")


class Student(Base):
    __tablename__ = "students"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), unique=True)
    student_number: Mapped[str] = mapped_column(String(30), unique=True)
    last_name: Mapped[str] = mapped_column(String(100))
    first_name: Mapped[str] = mapped_column(String(100))
    middle_name: Mapped[str | None] = mapped_column(String(100))
    course_id: Mapped[int | None] = mapped_column(ForeignKey("courses.id"))
    year_level: Mapped[int | None] = mapped_column(SmallInteger)
    status: Mapped[str] = mapped_column(String(20))
    enrollment_date: Mapped[date | None] = mapped_column(Date)

    user: Mapped[User] = relationship(back_populates="student")


class Course(Base):
    __tablename__ = "courses"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    code: Mapped[str] = mapped_column(String(20), unique=True)
    name: Mapped[str] = mapped_column(String(150))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class StudentRegistration(Base):
    __tablename__ = "student_registrations"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    tracking_token: Mapped[str] = mapped_column(String(20), unique=True)
    last_name: Mapped[str] = mapped_column(String(100))
    first_name: Mapped[str] = mapped_column(String(100))
    middle_name: Mapped[str | None] = mapped_column(String(100))
    suffix: Mapped[str | None] = mapped_column(String(20))
    gender: Mapped[str | None] = mapped_column(String(30))
    birthdate: Mapped[date] = mapped_column(Date)
    civil_status: Mapped[str | None] = mapped_column(String(20))
    contact_number: Mapped[str] = mapped_column(String(20))
    email: Mapped[str] = mapped_column(String(255))
    address_house: Mapped[str | None] = mapped_column(String(255))
    address_street: Mapped[str | None] = mapped_column(String(255))
    address_barangay: Mapped[str] = mapped_column(String(255))
    address_city: Mapped[str] = mapped_column(String(255))
    address_province: Mapped[str] = mapped_column(String(255))
    address_zip: Mapped[str | None] = mapped_column(String(10))
    existing_student_id: Mapped[str | None] = mapped_column(String(50))
    course: Mapped[str] = mapped_column(String(255))
    year_level: Mapped[str] = mapped_column(String(20))
    semester: Mapped[str] = mapped_column(String(20))
    school_year: Mapped[str] = mapped_column(String(9))
    student_type: Mapped[str] = mapped_column(String(20))
    guardian_name: Mapped[str | None] = mapped_column(String(255))
    guardian_contact: Mapped[str | None] = mapped_column(String(20))
    emergency_contact: Mapped[str | None] = mapped_column(String(255))
    valid_id_path: Mapped[str | None] = mapped_column(String(500))
    proof_of_enrollment_path: Mapped[str | None] = mapped_column(String(500))
    photo_path: Mapped[str | None] = mapped_column(String(500))  # 2x2 ID photo
    white_form_path: Mapped[str | None] = mapped_column(String(500))  # scanned white (registration) form
    verification: Mapped[dict | None] = mapped_column(JSONB)
    password_hash: Mapped[str | None] = mapped_column(String(255))
    status: Mapped[str] = mapped_column(
        PgEnum("pending", "approved", "rejected", "needs_revision", name="registration_status", create_type=False),
        server_default="pending",
    )
    submitted_at: Mapped[datetime]
    reviewed_at: Mapped[datetime | None]
    rejection_reason: Mapped[str | None] = mapped_column(Text)
    revision_notes: Mapped[str | None] = mapped_column(Text)