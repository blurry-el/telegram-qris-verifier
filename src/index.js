import { handleUpdate, rupiah } from "./bot.js";
import { expireOrders, settlePayment } from "./orders.js";
import { safeEqual, verifySignature } from "./security.js";
import { Telegram, escapeHtml } from "./telegram.js";

const json = (data, status = 200) => Response.json(data, { status });

async function handlePayment(request, env, telegram) {
  const body = await request.text();
  const valid = await verifySignature({
    secret: env.WEBHOOK_SECRET,
    timestamp: request.headers.get("x-timestamp"),
    signature: request.headers.get("x-signature"),
    body,
  });
  if (!valid) return json({ error: "invalid_signature" }, 401);

  let event;
  try {
    event = JSON.parse(body);
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const eventId = event?.event_id;
  const amount = event?.amount;
  if (typeof eventId !== "string" || !eventId || eventId.length > 100 || !Number.isSafeInteger(amount) || amount <= 0) return json({ error: "invalid_payload" }, 422);

  const { result, order } = await settlePayment(env.DB, { eventId, amount });
  if (result === "paid") await telegram.sendMessage(order.chat_id, `Pembayaran <b>${rupiah(order.total)}</b> untuk <b>${order.id}</b> sudah terverifikasi.`);
  if (result === "unmatched") await telegram.sendMessage(env.ADMIN_ID, `Pembayaran ${rupiah(amount)} masuk, tetapi tidak cocok dengan tagihan mana pun.\nEvent: <code>${escapeHtml(eventId)}</code>`);
  return json({ result });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const telegram = new Telegram(env.BOT_TOKEN);

    if (request.method === "POST" && pathname === "/webhook/telegram") {
      const secret = request.headers.get("x-telegram-bot-api-secret-token");
      if (!env.TELEGRAM_SECRET || !(await safeEqual(env.TELEGRAM_SECRET, secret))) return json({ error: "forbidden" }, 403);
      try {
        await handleUpdate(env, telegram, await request.json());
      } catch (error) {
        console.error(error); // tetap balas 200 supaya Telegram tidak mengirim ulang tanpa henti
      }
      return json({ ok: true });
    }
    if (request.method === "POST" && pathname === "/webhook/payment") return handlePayment(request, env, telegram);
    if (request.method === "GET" && pathname === "/health") return json({ ok: true });
    return json({ error: "not_found" }, 404);
  },

  async scheduled(_event, env) {
    const telegram = new Telegram(env.BOT_TOKEN);
    for (const order of await expireOrders(env.DB)) await telegram.sendMessage(order.chat_id, `Tagihan <b>${order.id}</b> kedaluwarsa. Jangan bayar QRIS-nya lagi.`);
  },
};
