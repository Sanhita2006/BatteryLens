// Encryption at rest for TOTP secrets and keyed hashing for recovery codes. Both use keys derived from APP_SECRET, which is
// never stored in the database: a stolen database alone does not reveal MFA secrets or allow guessing recovery codes.
import crypto from "node:crypto";

function key(purpose: string): Buffer {
  const s = process.env.APP_SECRET || "";
  if (s.length < 32) throw new Error("APP_SECRET (32+ characters) is required for two-factor authentication.");
  return Buffer.from(crypto.hkdfSync("sha256", s, "batterylens", purpose, 32));
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key("mfa-secret-v1"), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), ct.toString("base64url")].join(".");
}
export function decryptSecret(blob: string): string {
  const [v, iv, tag, ct] = blob.split(".");
  if (v !== "v1" || !iv || !tag || !ct) throw new Error("bad secret format");
  const d = crypto.createDecipheriv("aes-256-gcm", key("mfa-secret-v1"), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
}

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L
export function newRecoveryCodes(n = 10): string[] {
  return Array.from({ length: n }, () => {
    const raw = Array.from(crypto.randomBytes(12), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).slice(0, 10).join("");
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
}
export const normalizeRecoveryCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const hashRecoveryCode = (c: string) => crypto.createHmac("sha256", key("recovery-v1")).update(normalizeRecoveryCode(c)).digest("hex");
