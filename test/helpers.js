import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { crc16 } from "../src/qris.js";

/** Tiruan D1 di atas node:sqlite, supaya tes berjalan tanpa internet. */
export function fakeD1() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  const prepare = (sql) => {
    const make = (args) => ({
      bind: (...values) => make(values),
      all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
      first: async () => sqlite.prepare(sql).get(...args) ?? null,
      run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } }),
    });
    return make([]);
  };
  const batch = async (statements) => {
    sqlite.exec("BEGIN");
    try {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      sqlite.exec("ROLLBACK");
      throw error;
    }
  };
  return { prepare, batch };
}

const field = (tag, value) => tag + String(value.length).padStart(2, "0") + value;
const body =
  field("00", "01") + field("01", "11") + field("26", field("00", "ID.CONTOH.WWW") + field("01", "000000000000000")) + field("52", "5999") +
  field("53", "360") + field("58", "ID") + field("59", "TOKO CONTOH") + field("60", "SURABAYA") + "6304";

/** QRIS fiktif, tidak terhubung ke merchant mana pun. */
export const SAMPLE_QRIS = body + crc16(body);
