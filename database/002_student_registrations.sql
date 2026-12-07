-- =====================================================================
-- CCDIPORTAL - 002: Student self-registration (pending approval)
-- I-run sa Query Tool ng database na CCDIPORTAL (pagkatapos ng CCDIPORTAL.sql)
-- Walang user account na nagagawa dito. Accounting ang mag-a-approve.
-- =====================================================================
BEGIN;

CREATE TYPE registration_status AS ENUM ('pending', 'approved', 'rejected', 'needs_revision');

CREATE TABLE student_registrations (
    id                        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tracking_token            VARCHAR(20)  NOT NULL UNIQUE,          -- ABCD-EFGH-IJKL
    -- Personal
    last_name                 VARCHAR(100) NOT NULL,
    first_name                VARCHAR(100) NOT NULL,
    middle_name               VARCHAR(100),
    suffix                    VARCHAR(20),
    gender                    VARCHAR(30),
    birthdate                 DATE         NOT NULL,
    civil_status              VARCHAR(20),
    contact_number            VARCHAR(20)  NOT NULL,
    email                     CITEXT       NOT NULL,
    -- Address
    address_house             VARCHAR(255),
    address_street            VARCHAR(255),
    address_barangay          VARCHAR(255) NOT NULL,
    address_city              VARCHAR(255) NOT NULL,
    address_province          VARCHAR(255) NOT NULL,
    address_zip               VARCHAR(10),
    -- Academic
    existing_student_id       VARCHAR(50),
    course                    VARCHAR(255) NOT NULL,
    year_level                VARCHAR(20)  NOT NULL,
    semester                  VARCHAR(20)  NOT NULL,
    school_year               VARCHAR(9)   NOT NULL,
    student_type              VARCHAR(20)  NOT NULL,
    -- Guardian
    guardian_name             VARCHAR(255),
    guardian_contact          VARCHAR(20),
    emergency_contact         VARCHAR(255),
    -- Documents (path sa private storage ng backend)
    valid_id_path             VARCHAR(500),
    proof_of_enrollment_path  VARCHAR(500),
    -- Account (nilalagay sa users table pag na-approve, tapos nilu-null dito)
    password_hash             VARCHAR(255),
    -- Review
    status                    registration_status NOT NULL DEFAULT 'pending',
    submitted_at              TIMESTAMPTZ  NOT NULL DEFAULT now(),
    reviewed_at               TIMESTAMPTZ,
    reviewed_by               BIGINT       REFERENCES users (id) ON DELETE SET NULL,
    rejection_reason          TEXT,
    revision_notes            TEXT,
    created_at                TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at                TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT reg_year_level_chk  CHECK (year_level  IN ('1st Year','2nd Year','3rd Year','4th Year')),
    CONSTRAINT reg_semester_chk    CHECK (semester    IN ('1st Semester','2nd Semester','Summer')),
    CONSTRAINT reg_type_chk        CHECK (student_type IN ('new','old','transferee','returnee','irregular'))
);

-- Isang active (pending / needs_revision) registration lang bawat email
CREATE UNIQUE INDEX reg_one_open_per_email
    ON student_registrations (email) WHERE status IN ('pending', 'needs_revision');
CREATE INDEX reg_status_idx ON student_registrations (status, submitted_at DESC);

CREATE TRIGGER student_registrations_updated BEFORE UPDATE ON student_registrations
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;
