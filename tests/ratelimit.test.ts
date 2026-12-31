import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { openDatabase } from "../server/db";
import { bindRateLimitStore, clearHits, clientIp, hit, normalizeIp, resetAllLimits } from "../server/security";

test("normalizeIp: IPv4 unchanged, IPv4-mapped collapses, IPv6 reduced to its /64", () => {
  assert.equal(normalizeIp("203.0.113.7"), "203.0.113.7");
  assert.equal(normalizeIp("::ffff:203.0.113.7"), "203.0.113.7");
  const a = normalizeIp("2001:db8:abcd:12:1:2:3:4"), b = normalizeIp("2001:DB8:abcd:12:ffff:eeee:dddd:cccc");
  assert.equal(a, b, "same /64 -> same key");
  assert.notEqual(a, normalizeIp("2001:db8:abcd:13::1"), "different /64 -> different key");
  assert.equal(normalizeIp("2001:db8::1"), normalizeIp("2001:0db8:0000:0000:0:0:0:99"));
  assert.equal(normalizeIp("::1"), "v6:0000:0000:0000:0000::/64");
  assert.equal(normalizeIp(undefined), "unknown");
});

test("clientIp: forwarded headers are ignored unless TRUST_PROXY is set, and a spoofed prefix cannot pick the key", async () => {
  async function ipSeenBy(trust: number | false, xff: string): Promise<string> {
    const app = express();
    app.set("trust proxy", trust);
    app.get("/ip", (req, res) => { res.json({ ip: clientIp(req) }); });
    const srv = await new Promise<import("node:http").Server>((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
    try {
      const r = await fetch(`http://127.0.0.1:${(srv.address() as AddressInfo).port}/ip`, { headers: { "x-forwarded-for": xff } });
      return ((await r.json()) as { ip: string }).ip;
    } finally { srv.close(); }
  }
  assert.equal(await ipSeenBy(false, "9.9.9.9"), "127.0.0.1", "no trust proxy: header ignored");
  assert.equal(await ipSeenBy(1, "9.9.9.9, 198.51.100.4"), "198.51.100.4", "one trusted proxy: the address the proxy appended wins, not the client-supplied prefix");
});

test("rate limits persist across a restart (new connection to the same database file)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bl-rl-"));
  const file = path.join(dir, "rl.db");
  try {
    let db = openDatabase(file);
    bindRateLimitStore(db);
    resetAllLimits();
    for (let i = 0; i < 3; i++) assert.equal(hit("login-ip:1.2.3.4", 3, 60_000).ok, true);
    assert.equal(hit("login-ip:1.2.3.4", 3, 60_000).ok, false);
    bindRateLimitStore(null); db.close();

    db = openDatabase(file); // "restart"
    bindRateLimitStore(db);
    const r = hit("login-ip:1.2.3.4", 3, 60_000);
    assert.equal(r.ok, false, "still blocked after restart");
    assert.ok(r.retryAfter > 0 && r.retryAfter <= 60);
    assert.equal(hit("login-ip:5.6.7.8", 3, 60_000).ok, true, "other keys unaffected");
    bindRateLimitStore(null); db.close();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("rate limits: window expiry resets, prefix clear handles LIKE wildcards literally, memory fallback works", async () => {
  const db = openDatabase(":memory:");
  bindRateLimitStore(db);
  resetAllLimits();
  assert.equal(hit("w", 1, 40).ok, true);
  assert.equal(hit("w", 1, 40).ok, false);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(hit("w", 1, 40).ok, true, "new window");
  hit("login-email:a_b%c@x.io", 1, 60_000); hit("login-email:aXbYc@x.io", 1, 60_000);
  clearHits("login-email:a_b%");
  assert.equal(hit("login-email:a_b%c@x.io", 1, 60_000).ok, true, "cleared");
  assert.equal(hit("login-email:aXbYc@x.io", 1, 60_000).ok, false, "wildcard did not clear a different key");
  bindRateLimitStore(null); db.close();
  resetAllLimits();
  assert.equal(hit("mem", 1, 60_000).ok, true);
  assert.equal(hit("mem", 1, 60_000).ok, false, "in-memory fallback still limits");
});
