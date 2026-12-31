// RFC 6238 TOTP (SHA-1, 6 digits, 30 s) and RFC 4648 base32, implemented with Node's crypto (no extra dependency).
import crypto from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const b32encode = (buf: Buffer): string => {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
};
export const b32decode = (s: string): Buffer => {
  const clean = s.replace(/=+$/, "").replace(/\s+/g, "").toUpperCase();
  let bits = 0, value = 0; const out: number[] = [];
  for (const ch of clean) {
    const i = ALPHABET.indexOf(ch);
    if (i < 0) throw new Error("invalid base32");
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
};

export const generateSecret = (): string => b32encode(crypto.randomBytes(20));
export const STEP_S = 30;
export const stepAt = (ms: number) => Math.floor(ms / 1000 / STEP_S);

export function hotp(secret: Buffer, counter: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac("sha1", secret).update(msg).digest();
  const off = h[h.length - 1] & 15;
  const bin = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return String(bin % 1_000_000).padStart(6, "0");
}
export const totpAt = (secretB32: string, ms = Date.now()): string => hotp(b32decode(secretB32), stepAt(ms));

/**
 * Checks a 6-digit code within +/-1 step of now. Returns the matched step, or null. Only steps strictly greater than
 * `lastUsedStep` are accepted, so a code (even one just observed) cannot be used twice.
 */
export function verifyTotp(secretB32: string, code: string, lastUsedStep: number | null, ms = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const secret = b32decode(secretB32);
  const now = stepAt(ms);
  let matched: number | null = null;
  for (const step of [now - 1, now, now + 1]) {
    const expected = Buffer.from(hotp(secret, step));
    if (crypto.timingSafeEqual(expected, Buffer.from(code)) && (lastUsedStep == null || step > lastUsedStep)) matched = step;
  }
  return matched;
}

export const otpauthUri = (issuer: string, account: string, secretB32: string): string =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secretB32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${STEP_S}`;
