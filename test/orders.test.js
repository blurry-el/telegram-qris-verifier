import assert from "node:assert/strict";
import { test } from "node:test";
import { cancelOrder, createOrder, expireOrders, getOrder, settlePayment } from "../src/orders.js";
import { fakeD1 } from "./helpers.js";

const base = { chatId: 1, amount: 50_000, description: "Kaos", expireMinutes: 30 };

test("setiap tagihan aktif punya total berbeda, sampai kode unik habis", async () => {
  const db = fakeD1();
  const totals = new Set();
  for (let i = 0; i < 299; i++) totals.add((await createOrder(db, base)).total);
  assert.equal(totals.size, 299);
  assert.equal(await createOrder(db, base), null);
});

test("pembayaran melunasi tagihan yang cocok, sekali saja", async () => {
  const db = fakeD1();
  const order = await createOrder(db, base);
  assert.equal((await settlePayment(db, { eventId: "a", amount: order.total })).order.id, order.id);
  assert.equal((await settlePayment(db, { eventId: "a", amount: order.total })).result, "duplicate");
  assert.equal((await settlePayment(db, { eventId: "b", amount: order.total })).result, "unmatched");
  assert.equal((await getOrder(db, order.id, 1)).status, "PAID");
});

test("pembayaran telat tidak melunasi tagihan, dan totalnya tidak langsung dipakai lagi", async () => {
  const db = fakeD1();
  const now = Date.now();
  const order = await createOrder(db, { ...base, now });
  const later = now + 31 * 60_000;
  assert.equal((await settlePayment(db, { eventId: "c", amount: order.total, now: later })).result, "unmatched");
  assert.equal((await expireOrders(db, later)).length, 1);
  for (let i = 0; i < 298; i++) assert.notEqual((await createOrder(db, { ...base, now: later })).total, order.total);
});

test("tagihan hanya bisa dilihat dan dibatalkan oleh pembuatnya", async () => {
  const db = fakeD1();
  const order = await createOrder(db, base);
  assert.equal(await getOrder(db, order.id, 2), null);
  assert.equal(await cancelOrder(db, order.id, 2), false);
  assert.equal(await cancelOrder(db, order.id, 1), true);
});
