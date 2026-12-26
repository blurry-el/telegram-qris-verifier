const DAY = 86_400_000;
const MAX_CODE = 299;
export const MIN_AMOUNT = 1_000;
export const MAX_AMOUNT = 10_000_000;

const randomInt = (max) => crypto.getRandomValues(new Uint32Array(1))[0] % max;

function newId() {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return "TRX-" + Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join("");
}

/**
 * Membuat tagihan dengan kode unik Rp1 sampai Rp299.
 * Total yang dipakai dalam 24 jam terakhir dihindari, supaya pembayaran telat
 * tidak tercatat ke tagihan orang lain.
 */
export async function createOrder(db, { chatId, amount, description, expireMinutes, now = Date.now() }) {
  const recent = await db
    .prepare("SELECT total FROM orders WHERE total BETWEEN ? AND ? AND (status = 'PENDING' OR created_at > ?)")
    .bind(amount + 1, amount + MAX_CODE, now - DAY)
    .all();
  const used = new Set(recent.results.map((row) => row.total));
  const free = Array.from({ length: MAX_CODE }, (_, i) => amount + i + 1).filter((total) => !used.has(total));

  while (free.length) {
    const [total] = free.splice(randomInt(free.length), 1);
    const order = { id: newId(), chat_id: chatId, description, amount, total, status: "PENDING", created_at: now, expires_at: now + expireMinutes * 60_000 };
    const result = await db
      .prepare("INSERT OR IGNORE INTO orders (id, chat_id, description, amount, total, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(order.id, chatId, description, amount, total, now, order.expires_at)
      .run();
    if (result.meta.changes) return order; // 0 berarti totalnya baru saja dipakai tagihan lain
  }
  return null;
}

export function getOrder(db, id, chatId) {
  return db.prepare("SELECT * FROM orders WHERE id = ? AND chat_id = ?").bind(id, chatId).first();
}

export async function cancelOrder(db, id, chatId) {
  const result = await db.prepare("UPDATE orders SET status = 'CANCELLED' WHERE id = ? AND chat_id = ? AND status = 'PENDING'").bind(id, chatId).run();
  return result.meta.changes === 1;
}

/** Mencatat pembayaran dan melunasi tagihan dalam satu transaksi database. */
export async function settlePayment(db, { eventId, amount, now = Date.now() }) {
  const [inserted] = await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO payments (event_id, amount, order_id, received_at)
         VALUES (?1, ?2, (SELECT id FROM orders WHERE total = ?2 AND status = 'PENDING' AND expires_at > ?3), ?3)`,
      )
      .bind(eventId, amount, now),
    db
      .prepare("UPDATE orders SET status = 'PAID', paid_at = ?2 WHERE status = 'PENDING' AND id = (SELECT order_id FROM payments WHERE event_id = ?1)")
      .bind(eventId, now),
  ]);
  if (!inserted.meta.changes) return { result: "duplicate" };
  const order = await db.prepare("SELECT o.* FROM payments p JOIN orders o ON o.id = p.order_id WHERE p.event_id = ?").bind(eventId).first();
  return order ? { result: "paid", order } : { result: "unmatched" };
}

export async function expireOrders(db, now = Date.now()) {
  const { results } = await db.prepare("UPDATE orders SET status = 'EXPIRED' WHERE status = 'PENDING' AND expires_at <= ? RETURNING id, chat_id").bind(now).all();
  return results;
}
