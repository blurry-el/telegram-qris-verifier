import { MAX_AMOUNT, MIN_AMOUNT, cancelOrder, createOrder, getOrder } from "./orders.js";
import { qrPng, toDynamicQris } from "./qris.js";
import { escapeHtml } from "./telegram.js";

export const rupiah = (n) => "Rp" + String(n).replace(/\B(?=(\d{3})+$)/g, ".");

const STATUS = {
  PENDING: "Menunggu pembayaran",
  PAID: "Lunas, sudah terverifikasi",
  EXPIRED: "Kedaluwarsa",
  CANCELLED: "Dibatalkan",
};

const HELP = [
  "<b>Verifikasi pembayaran QRIS</b>",
  "",
  "/buat 50000 Kaos hitam: membuat tagihan",
  "/status TRX-XXXXXXXX: melihat status tagihan",
].join("\n");

export function parseCreate(text) {
  const match = /^\/buat(?:@\w+)?\s+(\d{1,3}(?:\.\d{3})+|\d+)(?:\s+([\s\S]+))?$/.exec(text.trim());
  if (!match) return null;
  return { amount: Number(match[1].replaceAll(".", "")), description: (match[2] || "Tagihan").trim().slice(0, 100) };
}

const describe = (order) =>
  `<b>${order.id}</b>\n${escapeHtml(order.description)}\nTotal: <b>${rupiah(order.total)}</b>\nStatus: ${STATUS[order.status]}`;

async function handleCreate(env, telegram, chatId, text) {
  const input = parseCreate(text);
  if (!input) return telegram.sendMessage(chatId, "Tulis seperti ini: <code>/buat 50000 Kaos hitam</code>");
  if (input.amount < MIN_AMOUNT || input.amount > MAX_AMOUNT) return telegram.sendMessage(chatId, `Nominal harus ${rupiah(MIN_AMOUNT)} sampai ${rupiah(MAX_AMOUNT)}.`);

  const expireMinutes = Number(env.EXPIRE_MINUTES) || 30;
  const order = await createOrder(env.DB, { chatId, ...input, expireMinutes });
  if (!order) return telegram.sendMessage(chatId, "Nominal ini sedang ramai dipakai. Coba lagi nanti.");

  const caption = `${describe(order)}\n\nBayar <b>persis ${rupiah(order.total)}</b> dalam ${expireMinutes} menit. Status berubah otomatis setelah pembayaran masuk.`;
  return telegram.sendPhoto(chatId, await qrPng(toDynamicQris(env.QRIS_STATIC, order.total)), caption, [
    [{ text: "Cek status", callback_data: `status:${order.id}` }],
    [{ text: "Batalkan", callback_data: `cancel:${order.id}` }],
  ]);
}

async function showStatus(env, telegram, chatId, id) {
  const order = await getOrder(env.DB, id, chatId);
  return telegram.sendMessage(chatId, order ? describe(order) : "Tagihan tidak ditemukan.");
}

export async function handleUpdate(env, telegram, update) {
  const query = update.callback_query;
  if (query?.message) {
    const [action, id] = String(query.data).split(":");
    await telegram.call("answerCallbackQuery", { callback_query_id: query.id });
    if (action === "cancel") {
      const cancelled = await cancelOrder(env.DB, id, query.message.chat.id);
      if (cancelled) return telegram.sendMessage(query.message.chat.id, `${id} dibatalkan. Jangan bayar QRIS-nya lagi.`);
    }
    return showStatus(env, telegram, query.message.chat.id, id);
  }

  const message = update.message;
  if (!message?.text || message.chat.type !== "private") return;
  const [command, argument] = message.text.trim().split(/\s+/);
  if (command === "/buat") return handleCreate(env, telegram, message.chat.id, message.text);
  if (command === "/status") return showStatus(env, telegram, message.chat.id, (argument || "").toUpperCase());
  return telegram.sendMessage(message.chat.id, HELP);
}
