import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { parseCreate } from "../src/bot.js";
import worker from "../src/index.js";
import { sign } from "../src/security.js";
import { SAMPLE_QRIS, fakeD1 } from "./helpers.js";

let env, sent;
beforeEach(() => {
  env = { DB: fakeD1(), BOT_TOKEN: "tes", TELEGRAM_SECRET: "rahasia-telegram", WEBHOOK_SECRET: "rahasia-webhook", QRIS_STATIC: SAMPLE_QRIS, ADMIN_ID: "99", EXPIRE_MINUTES: "30" };
  sent = [];
  globalThis.fetch = async (url, init) => {
    const payload = init.body instanceof FormData ? Object.fromEntries(init.body) : JSON.parse(init.body);
    sent.push({ method: String(url).split("/").pop(), ...payload });
    return Response.json({ ok: true, result: {} });
  };
});

const post = (path, body, headers) => worker.fetch(new Request("https://bot.test" + path, { method: "POST", body, headers }), env);
const chat = (text, secret = "rahasia-telegram") => post("/webhook/telegram", JSON.stringify({ message: { text, chat: { id: 7, type: "private" } } }), { "x-telegram-bot-api-secret-token": secret });
async function pay(event, { secret = "rahasia-webhook", age = 0 } = {}) {
  const body = JSON.stringify(event);
  const timestamp = String(Math.floor(Date.now() / 1000) - age);
  return post("/webhook/payment", body, { "x-timestamp": timestamp, "x-signature": await sign(secret, timestamp, body) });
}

test("alur lengkap: buat tagihan, bayar, notifikasi lunas", async () => {
  await chat("/buat 50.000 Kaos <hitam>");
  assert.equal(sent[0].method, "sendPhoto");
  assert.match(sent[0].caption, /Kaos &lt;hitam&gt;/);
  const total = Number(/persis Rp([\d.]+)/.exec(sent[0].caption)[1].replaceAll(".", ""));
  const response = await pay({ event_id: "evt-1", amount: total });
  assert.deepEqual(await response.json(), { result: "paid" });
  assert.equal(sent[1].chat_id, 7);
  assert.match(sent[1].text, /sudah terverifikasi/);
});

test("tanda tangan salah, kedaluwarsa, atau kosong ditolak", async () => {
  assert.equal((await pay({ event_id: "x", amount: 1 }, { secret: "salah" })).status, 401);
  assert.equal((await pay({ event_id: "x", amount: 1 }, { age: 600 })).status, 401);
  assert.equal((await post("/webhook/payment", "{}")).status, 401);
});

test("isi webhook yang tidak wajar ditolak", async () => {
  for (const event of [null, {}, { event_id: "x", amount: "50000" }, { event_id: "x", amount: -1 }]) assert.equal((await pay(event)).status, 422);
});

test("pembayaran tanpa tagihan diteruskan ke admin", async () => {
  await pay({ event_id: "evt-2", amount: 77_777 });
  assert.equal(sent[0].chat_id, "99");
});

test("webhook Telegram tanpa secret yang benar ditolak", async () => {
  assert.equal((await chat("/start", "salah")).status, 403);
  assert.equal(sent.length, 0);
});

test("perintah /buat dibaca dengan benar", () => {
  assert.deepEqual(parseCreate("/buat 1.250.000 Kursi kayu"), { amount: 1_250_000, description: "Kursi kayu" });
  assert.equal(parseCreate("/buat 50.00"), null);
  assert.equal(parseCreate("/buat abc"), null);
});
