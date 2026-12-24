import { createCipheriv, createHash, pbkdf2Sync } from "node:crypto";
import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { Aes, argon2id, blake2b, Blowfish, pbkdf2Sha1, sha1, sha256 } from "./odfcrypto";
import { crc32, inflate } from "./odfzip";

const hex = (b: Uint8Array): string => Buffer.from(b).toString("hex");
const bytes = (s: string): Uint8Array => new Uint8Array(Buffer.from(s, "hex"));
const text = (s: string): Uint8Array => new TextEncoder().encode(s);
const run = (n: number, seed = 7): Uint8Array => {
  let x = seed;
  return Uint8Array.from({ length: n }, () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) >>> 24);
};

describe("hashes and keys", () => {
  it("SHA-1 and SHA-256 agree with node for every length around a block", () => {
    for (let n = 0; n < 200; n++) {
      const m = run(n, n);
      expect(hex(sha1(m))).toBe(createHash("sha1").update(m).digest("hex"));
      expect(hex(sha256(m))).toBe(createHash("sha256").update(m).digest("hex"));
    }
  });
  it("BLAKE2b: RFC 7693, appendix A, and several blocks", () => {
    expect(hex(blake2b(text("abc"), 64))).toBe("ba80a53f981c4d0d6a2797b69f12f6e94c212f14685ac4b74b12bb6fdbffa2d17d87c5392aab792dc252d5de4533cc9518d38aa8dbf1925ab92386edd4009923");
    for (const n of [0, 1, 127, 128, 129, 1028]) expect(hex(blake2b(run(n), 64))).toBe(createHash("blake2b512").update(run(n)).digest("hex"));
  });
  it("PBKDF2 agrees with node", () => {
    for (const [p, s, r, n] of [["password", "salt", 4096, 20], ["x".repeat(70), "salt".repeat(9), 100, 32], ["", "s", 1, 16]] as const) {
      expect(hex(pbkdf2Sha1(text(p), text(s), r, n))).toBe(pbkdf2Sync(p, s, r, n, "sha1").toString("hex"));
    }
  });
  it("Argon2id: RFC 9106, 5.3", () => {
    const r = argon2id(new Uint8Array(32).fill(1), new Uint8Array(16).fill(2), { passes: 3, kibibytes: 32, lanes: 4, length: 32, secret: new Uint8Array(8).fill(3), extra: new Uint8Array(12).fill(4) });
    expect(hex(r)).toBe("0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659");
  });
});

describe("ciphers", () => {
  it("AES-CBC agrees with node for all key sizes", () => {
    for (const size of [16, 24, 32]) {
      const key = run(size, 3), iv = run(16, 4), plain = run(1600, 5);
      const c = createCipheriv(`aes-${size * 8}-cbc`, key, iv).setAutoPadding(false);
      expect(hex(new Aes(key).decryptCbc(new Uint8Array(Buffer.concat([c.update(plain), c.final()])), iv))).toBe(hex(plain));
    }
  });
  it("AES-GCM agrees with node and refuses a changed byte", () => {
    for (const n of [0, 1, 15, 16, 17, 1000]) {
      const key = run(32, 6), iv = run(12, 7), plain = run(n, 8);
      const c = createCipheriv("aes-256-gcm", key, iv);
      const data = new Uint8Array(Buffer.concat([c.update(plain), c.final()]));
      const tag = new Uint8Array(c.getAuthTag());
      expect(hex(new Aes(key).openGcm(data, iv, tag)!)).toBe(hex(plain));
      tag[3]! ^= 1;
      expect(new Aes(key).openGcm(data, iv, tag)).toBeNull();
    }
  });
  it("Blowfish: Eric Young's vectors", () => {
    const one = (key: string, a: number, b: number) => {
      const x = Int32Array.of(a, b);
      new Blowfish(bytes(key)).encrypt(x);
      return [...x].map((v) => (v >>> 0).toString(16));
    };
    expect(one("0000000000000000", 0, 0)).toEqual(["4ef99745", "6198dd78"]);
    expect(one("0123456789abcdef", 0x11111111, 0x11111111)).toEqual(["61f9c380", "2281b096"]);
  });
});

describe("inflate", () => {
  const mixed = Uint8Array.from(run(200_000), (v, i) => (i % 3 === 0 ? v : (i / 100) & 255));
  it("reads what zlib writes, at every level and for every kind of block", () => {
    for (const d of [mixed, run(5000), new Uint8Array(100_000), text("a"), new Uint8Array(0)]) for (const level of [0, 1, 6, 9]) for (const strategy of [0, 4]) {
      const o = inflate(new Uint8Array(deflateRawSync(d, { level, strategy })), 0, 1e6);
      expect(o.complete).toBe(true);
      expect(Buffer.compare(o.bytes, d)).toBe(0);
    }
  });
  it("keeps what came before the damage", () => {
    const p = new Uint8Array(deflateRawSync(mixed));
    const o = inflate(p.subarray(0, p.length >> 1), mixed.length, 1e6);
    expect(o.complete).toBe(false);
    expect(o.bytes.length).toBeGreaterThan(50_000);
    expect(Buffer.compare(o.bytes, mixed.subarray(0, o.bytes.length))).toBe(0);
  });
  it("stops at the limit", () => {
    const o = inflate(new Uint8Array(deflateRawSync(new Uint8Array(5e6))), 0, 1e6);
    expect(o.complete).toBe(false);
    expect(o.bytes.length).toBeLessThanOrEqual(1e6);
  });
  it("CRC-32 check value", () => {
    expect(crc32(text("123456789"))).toBe(0xcbf43926);
  });
});
