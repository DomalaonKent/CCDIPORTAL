CREATE TABLE IF NOT EXISTS notifications (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title       VARCHAR(150) NOT NULL,
    message     TEXT         NOT NULL,
    audience    VARCHAR(10)  NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'balance')),
    created_by  BIGINT       REFERENCES users (id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);