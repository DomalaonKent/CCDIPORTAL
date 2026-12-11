-- =====================================================================
-- CCDIPORTAL - 012: per-student notifications + student status log
-- I-run sa Query Tool ng database na CCDIPORTAL. Ligtas i-run ulit (IF NOT EXISTS).
--
--  1. user_notifications : abiso para sa MISMONG user (registration approved, payment approved/rejected,
--                          due soon / overdue, adjustment, refund...). Lumalabas sa Student > Notifications.
--  2. student_status_log : kasaysayan ng pagbabago ng status ng student (dropped, graduated, atbp.).
-- =====================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS user_notifications (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id     BIGINT       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    kind        VARCHAR(40)  NOT NULL,          -- payment_approved, payment_rejected, payment_due_soon, payment_overdue, ...
    title       VARCHAR(150) NOT NULL,
    message     TEXT         NOT NULL,
    link        VARCHAR(255),                   -- hal. /student/payment
    -- Panlaban sa doble: iisang row lang bawat ref_key (hal. "due-soon:12:2026-12-15"). NULL = walang limit.
    ref_key     VARCHAR(120) UNIQUE,
    emailed     BOOLEAN      NOT NULL DEFAULT FALSE,
    read_at     TIMESTAMPTZ,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_notifications_user_idx   ON user_notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS user_notifications_unread_idx ON user_notifications (user_id) WHERE read_at IS NULL;

CREATE TABLE IF NOT EXISTS student_status_log (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id  BIGINT       NOT NULL REFERENCES students (id) ON DELETE CASCADE,
    old_status  VARCHAR(20),                    -- NULL = unang record
    new_status  VARCHAR(20)  NOT NULL,
    reason      VARCHAR(500),
    changed_by  BIGINT       REFERENCES users (id) ON DELETE SET NULL,
    changed_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS student_status_log_student_idx ON student_status_log (student_id, changed_at DESC);

-- Unang entry ng mga kasalukuyang student, para may simula ang history nila.
INSERT INTO student_status_log (student_id, old_status, new_status, reason, changed_at)
SELECT s.id, NULL, s.status::text, 'Existing record', s.created_at
  FROM students s
 WHERE NOT EXISTS (SELECT 1 FROM student_status_log l WHERE l.student_id = s.id);

COMMIT;