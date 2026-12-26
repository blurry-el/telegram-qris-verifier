import assert from "node:assert/strict";
import { test } from "node:test";
import { crc16, parseTlv, qrPng, toDynamicQris } from "../src/qris.js";
import { SAMPLE_QRIS } from "./helpers.js";

test("crc16 cocok dengan nilai acuan CCITT-FALSE", () => assert.equal(crc16("123456789"), "29B1"));

test("QRIS statis berubah menjadi dinamis dengan nominal terkunci", () => {
  const result = toDynamicQris(SAMPLE_QRIS, 50123);
  const fields = Object.fromEntries(parseTlv(result));
  assert.equal(fields["01"], "12");
  assert.equal(fields["54"], "50123");
  assert.equal(fields["59"], "TOKO CONTOH");
  assert.equal(result.slice(-4), crc16(result.slice(0, -4)));
});

test("QRIS rusak dan nominal tidak wajar ditolak", () => {
  assert.throws(() => toDynamicQris(SAMPLE_QRIS.replace("TOKO", "TOKA"), 50123));
  assert.throws(() => toDynamicQris(SAMPLE_QRIS, 0));
  assert.throws(() => toDynamicQris(SAMPLE_QRIS, 1.5));
});

test("QR dihasilkan sebagai PNG", async () => {
  const bytes = new Uint8Array(await (await qrPng("halo")).arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
});
