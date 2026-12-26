const encoder = new TextEncoder();
const MAX_AGE_SECONDS = 300;

async function hmac(secret, message) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
}

/** Perbandingan waktu-konstan, supaya isi rahasia tidak bocor lewat lama respons. */
export async function safeEqual(a, b) {
  const [x, y] = await Promise.all([a, b].map((v) => crypto.subtle.digest("SHA-256", encoder.encode(String(v)))));
  const p = new Uint8Array(x);
  const q = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < p.length; i++) diff |= p[i] ^ q[i];
  return diff === 0;
}

/** Tanda tangan = HMAC-SHA256(secret, "<timestamp>.<body>") dalam hex. */
export async function sign(secret, timestamp, body) {
  return [...(await hmac(secret, `${timestamp}.${body}`))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function verifySignature({ secret, timestamp, signature, body, now = Date.now() }) {
  if (!secret || !signature || !/^\d{10}$/.test(timestamp || "")) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > MAX_AGE_SECONDS) return false; // tolak kiriman ulang yang sudah lama
  return safeEqual(await sign(secret, timestamp, body), signature.toLowerCase());
}
