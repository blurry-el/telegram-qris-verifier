import { encode } from "uqr";

/** CRC16-CCITT (0xFFFF), checksum yang dipakai standar EMVCo pada QRIS. */
export function crc16(text) {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(text)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Memecah teks QRIS menjadi daftar [tag, nilai]. */
export function parseTlv(text) {
  const fields = [];
  for (let i = 0; i < text.length; ) {
    const tag = text.slice(i, i + 2);
    const length = Number(text.slice(i + 2, i + 4));
    const value = text.slice(i + 4, i + 4 + length);
    if (!/^\d{2}$/.test(tag) || !Number.isInteger(length) || value.length !== length) throw new Error("Format QRIS tidak valid");
    fields.push([tag, value]);
    i += 4 + length;
  }
  return fields;
}

const field = (tag, value) => tag + String(value.length).padStart(2, "0") + value;

/** Mengubah QRIS statis menjadi dinamis, dengan nominal yang sudah terkunci. */
export function toDynamicQris(staticQris, amount) {
  const source = staticQris.trim();
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("Nominal tidak valid");
  if (crc16(source.slice(0, -4)) !== source.slice(-4).toUpperCase()) throw new Error("Checksum QRIS tidak cocok");

  const fields = new Map(parseTlv(source));
  fields.set("01", "12"); // 11 = statis, 12 = dinamis
  fields.set("54", String(amount));
  for (const tag of ["55", "56", "57", "63"]) fields.delete(tag); // tip dan checksum lama

  const body = [...fields].sort(([a], [b]) => a.localeCompare(b)).map(([tag, value]) => field(tag, value)).join("") + "6304";
  return body + crc16(body);
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});

function pngChunk(type, data) {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  chunk.set(new TextEncoder().encode(type), 4);
  chunk.set(data, 8);
  let crc = 0xffffffff;
  for (const byte of chunk.subarray(4, 8 + data.length)) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  view.setUint32(8 + data.length, (crc ^ 0xffffffff) >>> 0);
  return chunk;
}

/** Menggambar QR sebagai PNG 1-bit tanpa pustaka gambar. */
export async function qrPng(text, scale = 10) {
  const { data, size } = encode(text, { ecc: "M", border: 4 });
  const width = size * scale;
  const stride = Math.ceil(width / 8) + 1;
  const raw = new Uint8Array(stride * width).fill(0xff);
  for (let y = 0; y < width; y++) {
    raw[y * stride] = 0; // filter: none
    const row = data[Math.floor(y / scale)];
    for (let x = 0; x < width; x++) if (row[Math.floor(x / scale)]) raw[y * stride + 1 + (x >> 3)] &= ~(0x80 >> (x & 7));
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, width);
  header[8] = 1; // 1 bit per piksel, skala abu-abu

  const deflated = new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate"));
  const body = new Uint8Array(await new Response(deflated).arrayBuffer());
  const signature = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  return new Blob([signature, pngChunk("IHDR", header), pngChunk("IDAT", body), pngChunk("IEND", new Uint8Array())], { type: "image/png" });
}
