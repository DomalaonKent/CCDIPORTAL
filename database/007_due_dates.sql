CREATE TABLE IF NOT EXISTS term_due_dates (
    term_id BIGINT NOT NULL REFERENCES academic_terms (id), term_name VARCHAR(50) NOT NULL, due_date DATE NOT NULL,
    PRIMARY KEY (term_id, term_name)
);
-- Para makuha ng mga BAGONG assessment ang due date na naka-set na
CREATE OR REPLACE FUNCTION fill_due_date() RETURNS trigger AS $$
BEGIN
    IF NEW.due_date IS NULL THEN
        SELECT d.due_date INTO NEW.due_date FROM term_due_dates d JOIN student_assessments a ON a.term_id = d.term_id
         WHERE a.id = NEW.assessment_id AND d.term_name = NEW.term_name;
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS payment_terms_due ON student_payment_terms;
CREATE TRIGGER payment_terms_due BEFORE INSERT ON student_payment_terms FOR EACH ROW EXECUTE FUNCTION fill_due_date();