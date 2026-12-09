-- 010: Curriculum Presets = isang (course, year level, semester). Ang mga subject ay galing sa `subjects` table.
-- Ligtas i-run ulit.
CREATE TABLE IF NOT EXISTS curriculum_presets (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    course_id   BIGINT      NOT NULL REFERENCES courses (id),
    year_level  SMALLINT    NOT NULL CHECK (year_level BETWEEN 1 AND 6),
    semester    SMALLINT    NOT NULL CHECK (semester BETWEEN 1 AND 3),
    is_active   BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (course_id, year_level, semester)
);

DROP TRIGGER IF EXISTS curriculum_presets_updated ON curriculum_presets;
CREATE TRIGGER curriculum_presets_updated BEFORE UPDATE ON curriculum_presets
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Gumawa agad ng preset para sa bawat course/year/sem na may subjects na.
INSERT INTO curriculum_presets (course_id, year_level, semester)
SELECT DISTINCT course_id, year_level, semester FROM subjects
ON CONFLICT DO NOTHING;