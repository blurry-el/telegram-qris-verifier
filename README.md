# Telegram QRIS Verifier

Bot Telegram yang membuat tagihan QRIS dan memverifikasi pembayarannya secara otomatis. Pengguna membayar, webhook masuk, lalu status tagihan langsung berubah menjadi lunas di chat. Berguna untuk bot verifikasi untuk Channel atau Grup berbayar.

`Cloudflare Workers · D1 (SQLite) · Telegram Bot API · QRIS · Webhook HMAC · Cron Triggers · Vanilla JS`

## Fitur

- **QRIS dinamis.** QRIS statis diubah menjadi QR dengan nominal terkunci, lengkap dengan checksum CRC16.
- **Verifikasi otomatis.** Setiap tagihan mendapat kode unik Rp1 sampai Rp299, sehingga pembayaran bisa dicocokkan dari nominalnya.
- **Webhook aman.** Ditandatangani HMAC-SHA256 dengan batas waktu 5 menit.
- **Tidak diproses dua kali.** Webhook yang terkirim ulang dikenali dari `event_id`.
- **Kedaluwarsa otomatis** lewat cron setiap menit.
- **Pembayaran tanpa tagihan** diteruskan ke admin, tidak ditebak.

## Alur

```mermaid
sequenceDiagram
    actor U as Pengguna
    participant B as Bot (Worker)
    participant D as D1
    participant P as Sumber pembayaran
    U->>B: /buat 50000 Kaos hitam
    B->>D: Simpan tagihan + kode unik
    B-->>U: QRIS Rp50.123
    U->>P: Bayar QRIS
    P->>B: POST /webhook/payment (HMAC)
    B->>D: Cocokkan nominal, tandai lunas
    B-->>U: Pembayaran terverifikasi
```

## Perintah bot

| Perintah | Fungsi |
| --- | --- |
| `/buat 50000 Kaos hitam` | Membuat tagihan dan QRIS |
| `/status TRX-XXXXXXXX` | Melihat status tagihan |

## Menjalankan

Kebutuhan: Node.js 22.13 atau lebih baru, akun Cloudflare, dan token bot dari [@BotFather](https://t.me/BotFather).

```bash
npm install
npm test

npx wrangler d1 create telegram-qris-verifier   # salin database_id ke wrangler.toml
npm run db:remote

npx wrangler secret put BOT_TOKEN
npx wrangler secret put TELEGRAM_SECRET
npx wrangler secret put WEBHOOK_SECRET
npx wrangler secret put QRIS_STATIC

npm run deploy
```

Ganti `ADMIN_ID` di `wrangler.toml` dengan ID Telegram admin. Setelah itu daftarkan webhook bot:

```bash
curl "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" \
  -d "url=https://<worker>.workers.dev/webhook/telegram" \
  -d "secret_token=<TELEGRAM_SECRET>"
```

## Webhook pembayaran

`POST /webhook/payment`

| Header | Isi |
| --- | --- |
| `X-Timestamp` | Waktu Unix dalam detik |
| `X-Signature` | `HMAC-SHA256(WEBHOOK_SECRET, "<timestamp>.<body>")` dalam hex |

```json
{ "event_id": "evt_001", "amount": 50123 }
```

| Respons | Arti |
| --- | --- |
| `{"result":"paid"}` | Cocok, tagihan lunas |
| `{"result":"duplicate"}` | `event_id` sudah pernah diproses |
| `{"result":"unmatched"}` | Tidak ada tagihan aktif dengan nominal itu |
| `401` | Tanda tangan salah atau kedaluwarsa |

Payment gateway punya format webhook masing-masing, jadi buat adaptor kecil yang mengubahnya ke format di atas. Untuk mencoba tanpa pembayaran sungguhan:

```bash
WEBHOOK_SECRET=... node scripts/simulate-payment.mjs http://localhost:8787 50123
```

## Struktur

```
src/index.js      Rute webhook dan cron
src/bot.js        Perintah dan tombol Telegram
src/orders.js     Tagihan, kode unik, pelunasan
src/qris.js       QRIS dinamis, CRC16, gambar PNG
src/security.js   HMAC dan perbandingan waktu-konstan
src/telegram.js   Klien Telegram Bot API
schema.sql        Struktur database
test/             Tes otomatis dengan QRIS fiktif
```

## Batasan

- Bot ini hanya memverifikasi pembayaran. Tidak ada penahanan dana, refund, atau pencairan.
- Pencocokan bergantung pada nominal yang persis, jadi pembayaran dengan nominal berbeda masuk ke admin.
- Pastikan penggunaan QRIS sesuai aturan penyedia QRIS-mu.

## Lisensi

[MIT](LICENSE)
