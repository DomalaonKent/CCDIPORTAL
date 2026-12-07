BEGIN;

CREATE EXTENSION IF NOT EXISTS citext;    -- case-insensitive email
CREATE EXTENSION IF NOT EXISTS pg_trgm;   -- fast name search (ILIKE '%juan%')
CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- only used for seed passwords below

-- ---------------------------------------------------------------------
-- ENUMS
-- ---------------------------------------------------------------------
CREATE TYPE user_role          AS ENUM ('administrator', 'accounting', 'student');
CREATE TYPE student_status     AS ENUM ('active', 'graduated', 'dropped', 'suspended', 'inactive');
CREATE TYPE assessment_status  AS ENUM ('draft', 'active', 'completed', 'cancelled');
CREATE TYPE term_status        AS ENUM ('pending', 'partial', 'paid', 'overdue', 'underpaid', 'processed');
CREATE TYPE txn_kind           AS ENUM ('charge', 'payment', 'adjustment', 'refund');
CREATE TYPE txn_status         AS ENUM ('pending', 'awaiting_proof', 'awaiting_approval', 'paid', 'failed', 'cancelled');
CREATE TYPE admin_type         AS ENUM ('super', 'manager', 'operator');

-- ---------------------------------------------------------------------
-- COMMON: auto-update updated_at
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- =====================================================================
-- 1. IDENTITY  (login only - walang personal info dito)
-- =====================================================================
CREATE TABLE users (
    id                    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email                 CITEXT       NOT NULL UNIQUE,
    password_hash         VARCHAR(255) NOT NULL,
    role                  user_role    NOT NULL,
    is_active             BOOLEAN      NOT NULL DEFAULT TRUE,
    must_change_password  BOOLEAN      NOT NULL DEFAULT FALSE,
    terms_accepted_at     TIMESTAMPTZ,
    email_verified_at     TIMESTAMPTZ,
    last_login_at         TIMESTAMPTZ,
    created_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
    -- needed so the profile tables can prove "this user really has this role"
    CONSTRAINT users_id_role_uk UNIQUE (id, role)
);
CREATE INDEX users_role_idx ON users (role) WHERE is_active;
CREATE TRIGGER users_updated BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2a. ADMINISTRATORS --------------------------------------------------
CREATE TABLE administrators (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id         BIGINT       NOT NULL UNIQUE,
    role            user_role    NOT NULL DEFAULT 'administrator' CHECK (role = 'administrator'),
    last_name       VARCHAR(100) NOT NULL,
    first_name      VARCHAR(100) NOT NULL,
    middle_name     VARCHAR(100),
    suffix          VARCHAR(20),
    phone           VARCHAR(30),
    admin_type      admin_type   NOT NULL DEFAULT 'manager',
    department      VARCHAR(100) NOT NULL DEFAULT 'Administration',
    profile_picture VARCHAR(255),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    FOREIGN KEY (user_id, role) REFERENCES users (id, role) ON DELETE CASCADE
);
CREATE TRIGGER administrators_updated BEFORE UPDATE ON administrators
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2b. ACCOUNTING STAFF ------------------------------------------------
CREATE TABLE accounting_staff (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id         BIGINT       NOT NULL UNIQUE,
    role            user_role    NOT NULL DEFAULT 'accounting' CHECK (role = 'accounting'),
    employee_no     VARCHAR(30)  UNIQUE,
    last_name       VARCHAR(100) NOT NULL,
    first_name      VARCHAR(100) NOT NULL,
    middle_name     VARCHAR(100),
    suffix          VARCHAR(20),
    phone           VARCHAR(30),
    position        VARCHAR(100),
    department      VARCHAR(100) NOT NULL DEFAULT 'Accounting',
    profile_picture VARCHAR(255),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    FOREIGN KEY (user_id, role) REFERENCES users (id, role) ON DELETE CASCADE
);
CREATE TRIGGER accounting_staff_updated BEFORE UPDATE ON accounting_staff
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2c. COURSES (dati free-text sa users.course) ------------------------
CREATE TABLE courses (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code        VARCHAR(20)  NOT NULL UNIQUE,      -- e.g. BSIT
    name        VARCHAR(150) NOT NULL,
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE TRIGGER courses_updated BEFORE UPDATE ON courses
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2d. STUDENTS ---------------------------------------------------------
CREATE TABLE students (
    id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id            BIGINT         NOT NULL UNIQUE,
    role               user_role      NOT NULL DEFAULT 'student' CHECK (role = 'student'),
    student_number     VARCHAR(30)    NOT NULL UNIQUE,      -- official school ID
    last_name          VARCHAR(100)   NOT NULL,
    first_name         VARCHAR(100)   NOT NULL,
    middle_name        VARCHAR(100),
    suffix             VARCHAR(20),
    gender             VARCHAR(20),
    civil_status       VARCHAR(20),
    birthday           DATE,
    phone              VARCHAR(30),
    course_id          BIGINT         REFERENCES courses (id),
    year_level         SMALLINT       CHECK (year_level BETWEEN 1 AND 6),
    is_irregular       BOOLEAN        NOT NULL DEFAULT FALSE,
    status             student_status NOT NULL DEFAULT 'active',
    enrollment_date    DATE,
    address_house_lot  VARCHAR(255),
    address_street     VARCHAR(255),
    address_barangay   VARCHAR(255),
    address_city       VARCHAR(255),
    address_province   VARCHAR(255),
    address_zip        VARCHAR(10),
    profile_picture    VARCHAR(255),
    metadata           JSONB          NOT NULL DEFAULT '{}',
    created_at         TIMESTAMPTZ    NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ    NOT NULL DEFAULT now(),
    deleted_at         TIMESTAMPTZ,                          -- soft delete
    FOREIGN KEY (user_id, role) REFERENCES users (id, role) ON DELETE CASCADE
);
CREATE INDEX students_course_year_idx ON students (course_id, year_level) WHERE deleted_at IS NULL;
CREATE INDEX students_status_idx      ON students (status)                WHERE deleted_at IS NULL;
CREATE INDEX students_name_trgm_idx   ON students
    USING gin ((last_name || ' ' || first_name) gin_trgm_ops);
CREATE TRIGGER students_updated BEFORE UPDATE ON students
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE student_guardians (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id    BIGINT       NOT NULL REFERENCES students (id) ON DELETE CASCADE,
    full_name     VARCHAR(200) NOT NULL,
    relationship  VARCHAR(50),
    phone         VARCHAR(30),
    is_emergency  BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX student_guardians_student_idx ON student_guardians (student_id);

CREATE TABLE academic_terms (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_year  VARCHAR(9)  NOT NULL,                       -- '2026-2027'
    semester     SMALLINT    NOT NULL CHECK (semester IN (1, 2, 3)),  -- 3 = summer
    is_current   BOOLEAN     NOT NULL DEFAULT FALSE,
    UNIQUE (school_year, semester)
);
-- only one current term at a time
CREATE UNIQUE INDEX academic_terms_one_current ON academic_terms (is_current) WHERE is_current;

CREATE TABLE subjects (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    course_id       BIGINT        NOT NULL REFERENCES courses (id),
    code            VARCHAR(30)   NOT NULL,
    name            VARCHAR(200)  NOT NULL,
    lec_units       NUMERIC(4,1)  NOT NULL DEFAULT 0,
    lab_units       NUMERIC(4,1)  NOT NULL DEFAULT 0,
    year_level      SMALLINT      NOT NULL,
    semester        SMALLINT      NOT NULL,
    price_per_unit  NUMERIC(12,2) NOT NULL DEFAULT 0,
    lab_fee         NUMERIC(12,2) NOT NULL DEFAULT 0,
    is_nstp         BOOLEAN       NOT NULL DEFAULT FALSE,
    is_active       BOOLEAN       NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    UNIQUE (course_id, code)
);
CREATE TRIGGER subjects_updated BEFORE UPDATE ON subjects
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE fee_settings (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code        VARCHAR(50)   NOT NULL UNIQUE,
    name        VARCHAR(150)  NOT NULL,
    category    VARCHAR(50)   NOT NULL,
    amount      NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
    sort_order  INT           NOT NULL DEFAULT 0,
    is_active   BOOLEAN       NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE TRIGGER fee_settings_updated BEFORE UPDATE ON fee_settings
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE student_assessments (
    id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    assessment_number  VARCHAR(40)   NOT NULL UNIQUE,
    student_id         BIGINT        NOT NULL REFERENCES students (id),
    term_id            BIGINT        NOT NULL REFERENCES academic_terms (id),
    course_id          BIGINT        REFERENCES courses (id),
    year_level         SMALLINT      NOT NULL,
    tuition_fee        NUMERIC(12,2) NOT NULL DEFAULT 0,
    other_fees         NUMERIC(12,2) NOT NULL DEFAULT 0,
    discount_type      VARCHAR(30),
    discount_name      VARCHAR(100),
    discount_amount    NUMERIC(12,2) NOT NULL DEFAULT 0,
    total_assessment   NUMERIC(12,2) NOT NULL DEFAULT 0,
    fee_breakdown      JSONB         NOT NULL DEFAULT '[]',
    status             assessment_status NOT NULL DEFAULT 'active',
    created_by         BIGINT        REFERENCES users (id) ON DELETE SET NULL,
    created_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ   NOT NULL DEFAULT now()
);
-- one active assessment per student per term
CREATE UNIQUE INDEX assessments_one_active_per_term
    ON student_assessments (student_id, term_id) WHERE status = 'active';
CREATE INDEX assessments_term_idx ON student_assessments (term_id, status);
CREATE TRIGGER student_assessments_updated BEFORE UPDATE ON student_assessments
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE assessment_subjects (
    id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    assessment_id  BIGINT        NOT NULL REFERENCES student_assessments (id) ON DELETE CASCADE,
    subject_id     BIGINT        NOT NULL REFERENCES subjects (id),
    lec_units      NUMERIC(4,1)  NOT NULL DEFAULT 0,
    lab_units      NUMERIC(4,1)  NOT NULL DEFAULT 0,
    amount         NUMERIC(12,2) NOT NULL DEFAULT 0,
    UNIQUE (assessment_id, subject_id)
);

CREATE TABLE student_payment_terms (
    id                      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    assessment_id           BIGINT        NOT NULL REFERENCES student_assessments (id) ON DELETE CASCADE,
    term_name               VARCHAR(50)   NOT NULL,      -- 'Upon Registration', 'Prelim', ...
    term_order              SMALLINT      NOT NULL,
    percentage              NUMERIC(5,2)  NOT NULL CHECK (percentage BETWEEN 0 AND 100),
    amount                  NUMERIC(12,2) NOT NULL,
    balance                 NUMERIC(12,2) NOT NULL DEFAULT 0,
    due_date                DATE,
    status                  term_status   NOT NULL DEFAULT 'pending',
    carryover_from_term_id  BIGINT        REFERENCES student_payment_terms (id),
    carryover_amount        NUMERIC(12,2) NOT NULL DEFAULT 0,
    remarks                 TEXT,
    paid_at                 TIMESTAMPTZ,
    created_at              TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ   NOT NULL DEFAULT now(),
    UNIQUE (assessment_id, term_order)
);
CREATE INDEX payment_terms_due_idx ON student_payment_terms (due_date) WHERE status IN ('pending', 'partial', 'overdue');
CREATE TRIGGER student_payment_terms_updated BEFORE UPDATE ON student_payment_terms
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE accounts (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id      BIGINT        NOT NULL UNIQUE REFERENCES students (id),
    account_number  VARCHAR(30)   NOT NULL UNIQUE,      -- ACC-2026-0001
    balance         NUMERIC(12,2) NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE TRIGGER accounts_updated BEFORE UPDATE ON accounts
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE SEQUENCE account_number_seq START 1;

-- Ledger: every charge / payment / adjustment is a row.
CREATE TABLE transactions (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_id        BIGINT        NOT NULL REFERENCES accounts (id),
    student_id        BIGINT        NOT NULL REFERENCES students (id),
    assessment_id     BIGINT        REFERENCES student_assessments (id),
    term_id           BIGINT        REFERENCES academic_terms (id),
    kind              txn_kind      NOT NULL,
    category          VARCHAR(50),
    description       VARCHAR(255),
    amount            NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
    status            txn_status    NOT NULL DEFAULT 'pending',
    reference         VARCHAR(100),
    or_number         VARCHAR(50),
    payment_channel   VARCHAR(30),
    meta              JSONB         NOT NULL DEFAULT '{}',
    recorded_by       BIGINT        REFERENCES users (id) ON DELETE SET NULL,
    paid_at           TIMESTAMPTZ,
    created_at        TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX txn_student_created_idx ON transactions (student_id, created_at DESC);
CREATE INDEX txn_assessment_idx      ON transactions (assessment_id);
CREATE INDEX txn_status_idx          ON transactions (status) WHERE status <> 'paid';
CREATE UNIQUE INDEX txn_or_number_uk ON transactions (or_number) WHERE or_number IS NOT NULL;
CREATE UNIQUE INDEX txn_reference_uk ON transactions (reference) WHERE reference IS NOT NULL;
CREATE TRIGGER transactions_updated BEFORE UPDATE ON transactions
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE payments (
    id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id       BIGINT        NOT NULL REFERENCES students (id),
    assessment_id    BIGINT        REFERENCES student_assessments (id),
    transaction_id   BIGINT        REFERENCES transactions (id),
    amount           NUMERIC(12,2) NOT NULL CHECK (amount > 0),
    payment_method   VARCHAR(30)   NOT NULL DEFAULT 'cash',
    reference_number VARCHAR(100),
    provider_payload JSONB,                               -- Paymongo webhook data
    status           VARCHAR(20)   NOT NULL DEFAULT 'completed',
    received_by      BIGINT        REFERENCES users (id) ON DELETE SET NULL,
    paid_at          TIMESTAMPTZ,
    created_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX payments_student_idx ON payments (student_id, paid_at DESC);
CREATE TRIGGER payments_updated BEFORE UPDATE ON payments
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- =====================================================================
-- 6. HELPER VIEW: one place to get "who is this user" (name + role)
-- =====================================================================
CREATE VIEW v_user_directory AS
    SELECT u.id AS user_id, u.email, u.role, u.is_active,
           a.last_name, a.first_name, a.middle_name
      FROM users u JOIN administrators a ON a.user_id = u.id
    UNION ALL
    SELECT u.id, u.email, u.role, u.is_active, s.last_name, s.first_name, s.middle_name
      FROM users u JOIN accounting_staff s ON s.user_id = u.id
    UNION ALL
    SELECT u.id, u.email, u.role, u.is_active, st.last_name, st.first_name, st.middle_name
      FROM users u JOIN students st ON st.user_id = u.id;

WITH u AS (
    INSERT INTO users (email, password_hash, role, must_change_password)
    VALUES ('edgar.balasta@ccdi.edu.ph', crypt('ChangeMe123!', gen_salt('bf', 12)), 'administrator', TRUE)
    RETURNING id
)
INSERT INTO administrators (user_id, last_name, first_name, middle_name, admin_type, department)
SELECT id, 'Balasta', 'Edgar', 'C.', 'super', 'Administration' FROM u;

-- Accounting staff (bawat isa may sariling login account)
WITH staff(email, last_name, first_name, middle_name, position) AS (
    VALUES
    ('jeannie.benzon@ccdi.edu.ph', 'Benzon', 'Jeannie', 'P.', 'Cashier'),
    ('virginia.ramos@ccdi.edu.ph', 'Ramos',  'Virginia', NULL, 'Bookkeeper'),
    ('edwin.llamera@ccdi.edu.ph',   'Llamera', 'Edwin',    'F.', 'Accounting Staff')
), u AS (
    INSERT INTO users (email, password_hash, role, must_change_password)
    SELECT email, crypt('ChangeMe123!', gen_salt('bf', 12)), 'accounting', TRUE FROM staff
    RETURNING id, email
)
INSERT INTO accounting_staff (user_id, last_name, first_name, middle_name, position)
SELECT u.id, s.last_name, s.first_name, s.middle_name, s.position
  FROM u JOIN staff s USING (email);

-- Starter course + current term
INSERT INTO courses (code, name) VALUES ('BSIT', 'Bachelor of Science in Information Technology');
INSERT INTO academic_terms (school_year, semester, is_current) VALUES ('2026-2027', 1, TRUE);

COMMIT;