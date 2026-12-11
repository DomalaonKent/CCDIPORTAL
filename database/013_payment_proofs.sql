-- Resibo ng bayad (para hindi mawala sa Render)
CREATE TABLE IF NOT EXISTS payment_proofs (
    path       VARCHAR(500) PRIMARY KEY,
    content    BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);