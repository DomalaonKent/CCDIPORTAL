-- 011: Panel revisions (CH5 Software)
--  * Scholarships as real records (dati naka-hardcode sa frontend)
--  * Assessment -> scholarship link
--  * Registration: 2x2 photo, scanned white form, accounting verification checklist
-- Run after 010_curriculum_presets.sql.
BEGIN;

CREATE TABLE IF NOT EXISTS scholarships (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code              VARCHAR(40)   NOT NULL UNIQUE,
    name              VARCHAR(120)  NOT NULL,
    sponsor           VARCHAR(120),
    discount_percent  NUMERIC(5,2)  NOT NULL CHECK (discount_percent BETWEEN 0 AND 100),
    requirements      TEXT,
    is_active         BOOLEAN       NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ   NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS scholarships_updated ON scholarships;
CREATE TRIGGER scholarships_updated BEFORE UPDATE ON scholarships
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

INSERT INTO scholarships (code, name, sponsor, discount_percent, requirements) VALUES
 ('ched-full',    'CHED Full Scholar',          'CHED', 100, 'CHED award letter, GWA requirement'),
 ('ched-half',    'CHED Half Scholar',          'CHED',  50, 'CHED award letter'),
 ('ched-partial', 'CHED Partial Scholar',       'CHED',  25, 'CHED award letter'),
 ('ccdi-grant',   'CCDI Institutional Grant',   'CCDI', 100, 'Approved grant form'),
 ('academic',     'Academic Excellence Award',  'CCDI',  50, 'Previous semester GWA of 1.75 or better'),
 ('faculty',      'Faculty / Staff Dependent',  'CCDI', 100, 'Certificate of employment of parent'),
 ('sibling',      'Sibling Discount',           'CCDI',  10, 'Enrolled sibling student number')
ON CONFLICT (code) DO NOTHING;

ALTER TABLE student_assessments ADD COLUMN IF NOT EXISTS scholarship_id BIGINT REFERENCES scholarships (id);
ALTER TABLE student_assessments ADD COLUMN IF NOT EXISTS discount_percent NUMERIC(5,2) NOT NULL DEFAULT 0;

ALTER TABLE student_registrations ADD COLUMN IF NOT EXISTS photo_path      VARCHAR(500);
ALTER TABLE student_registrations ADD COLUMN IF NOT EXISTS white_form_path VARCHAR(500);
ALTER TABLE student_registrations ADD COLUMN IF NOT EXISTS verification    JSONB;
ALTER TABLE student_registrations ADD COLUMN IF NOT EXISTS reviewed_by     BIGINT REFERENCES users (id) ON DELETE SET NULL;

COMMIT;