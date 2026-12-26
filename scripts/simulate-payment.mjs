// Pakai: WEBHOOK_SECRET=... node scripts/simulate-payment.mjs http://localhost:8787 50123
import { sign } from "../src/security.js";

const [url, amount] = process.argv.slice(2);
const secret = process.env.WEBHOOK_SECRET;
if (!url || !amount || !secret) {
  console.error("Pakai: WEBHOOK_SECRET=... node scripts/simulate-payment.mjs <url> <nominal>");
  process.exit(1);
}
const body = JSON.stringify({ event_id: crypto.randomUUID(), amount: Number(amount) });
const timestamp = String(Math.floor(Date.now() / 1000));
const response = await fetch(new URL("/webhook/payment", url), {
  method: "POST",
  headers: { "content-type": "application/json", "x-timestamp": timestamp, "x-signature": await sign(secret, timestamp, body) },
  body,
});
console.log(response.status, await response.text());
