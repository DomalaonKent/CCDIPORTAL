-- Notifications v2: draft/published, schedule (start/end date), at filters (course, year level, balance).
-- I-run isang beses sa Query Tool (ligtas i-run ulit). Hindi masisira ang mga dating notification:
-- lahat ng luma ay magiging "published", at ang audience = 'balance' ay magiging balance_filter = 'with_balance'.
ALTER TABLE notifications
    ADD COLUMN IF NOT EXISTS type              TEXT        NOT NULL DEFAULT 'general'   CHECK (type IN ('general', 'payment_due')),
    ADD COLUMN IF NOT EXISTS status            TEXT        NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published')),
    ADD COLUMN IF NOT EXISTS balance_filter    TEXT        NOT NULL DEFAULT 'any'       CHECK (balance_filter IN ('any', 'with_balance', 'overdue')),
    ADD COLUMN IF NOT EXISTS course_filter     TEXT[],
    ADD COLUMN IF NOT EXISTS year_level_filter SMALLINT[],
    ADD COLUMN IF NOT EXISTS start_date        DATE,
    ADD COLUMN IF NOT EXISTS end_date          DATE,
    ADD COLUMN IF NOT EXISTS updated_at        TIMESTAMPTZ NOT NULL DEFAULT now();

UPDATE notifications SET balance_filter = 'with_balance' WHERE audience = 'balance' AND balance_filter = 'any';

-- Mula ngayon, ang bagong notification ay draft muna hanggang i-publish.
ALTER TABLE notifications ALTER COLUMN status SET DEFAULT 'draft';
CREATE INDEX IF NOT EXISTS notifications_status_idx ON notifications (status, start_date, end_date);