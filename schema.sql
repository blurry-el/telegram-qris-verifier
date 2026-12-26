CREATE TABLE IF NOT EXISTS orders (
  id          TEXT PRIMARY KEY,
  chat_id     INTEGER NOT NULL,
  description TEXT NOT NULL,
  amount      INTEGER NOT NULL,
  total       INTEGER NOT NULL,
  status      TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PAID', 'EXPIRED', 'CANCELLED')),
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL,
  paid_at     INTEGER
);

-- Dua tagihan aktif tidak boleh punya total yang sama, karena total adalah kunci pencocokan.
CREATE UNIQUE INDEX IF NOT EXISTS orders_pending_total ON orders (total) WHERE status = 'PENDING';
CREATE INDEX IF NOT EXISTS orders_total_created ON orders (total, created_at);

-- event_id sebagai PRIMARY KEY membuat webhook yang terkirim dua kali hanya diproses sekali.
CREATE TABLE IF NOT EXISTS payments (
  event_id    TEXT PRIMARY KEY,
  amount      INTEGER NOT NULL,
  order_id    TEXT REFERENCES orders (id),
  received_at INTEGER NOT NULL
);
