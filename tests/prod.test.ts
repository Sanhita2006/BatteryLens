import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { configIssues, linkBase } from "../server/prod";

test("configIssues: production with nothing set reports the blocking problems; a full config has no errors", () => {
  const bare = configIssues({ NODE_ENV: "production" } as NodeJS.ProcessEnv);
  const codes = (l: ReturnType<typeof configIssues>, lvl: string) => l.filter((i) => i.level === lvl).map((i) => i.code);
  assert.deepEqual(codes(bare, "error").sort(), ["app_url", "smtp"]);
  const full = configIssues({ NODE_ENV: "production", APP_URL: "https://b.example.com", TRUST_PROXY: "1", SMTP_HOST: "smtp.example.com", SMTP_USER: "u", SMTP_PASS: "p", SMTP_FROM: "B <n@example.com>", GEMINI_API_KEY: "k".repeat(30), DATABASE_PATH: "/d/a.db", REPORTS_DIR: "/d/r", APP_SECRET: "s".repeat(40) } as NodeJS.ProcessEnv);
  assert.deepEqual(codes(full, "error"), []); assert.deepEqual(codes(full, "warn"), []);
  assert.ok(codes(configIssues({ NODE_ENV: "production", APP_URL: "https://x.io", SMTP_HOST: "h", SMTP_USER: "u" } as NodeJS.ProcessEnv), "error").includes("smtp_auth"));
  assert.ok(codes(configIssues({ NODE_ENV: "production", COOKIE_SECURE: "false", CORS_ORIGINS: "*" } as NodeJS.ProcessEnv), "error").includes("cookie_secure"));
  assert.ok(codes(configIssues({ NODE_ENV: "production", GEMINI_API_KEY: "your_gemini_api_key_here" } as NodeJS.ProcessEnv), "warn").includes("gemini"), "placeholder key is not a key");
});

test("linkBase: never uses the request Host in production; requires https APP_URL", () => {
  const saved = { ...process.env };
  const req = { protocol: "http", get: () => "evil.example" } as never;
  try {
    process.env.NODE_ENV = "production"; delete process.env.APP_URL;
    assert.equal(linkBase(req), null);
    process.env.APP_URL = "http://plain.example"; assert.equal(linkBase(req), null);
    process.env.APP_URL = "https://ok.example/path/"; assert.equal(linkBase(req), "https://ok.example");
    process.env.NODE_ENV = "development"; delete process.env.APP_URL;
    assert.equal(linkBase(req), "http://evil.example", "dev only");
  } finally { process.env = saved; }
});

const PORT = 4300 + Math.floor(Math.random() * 300);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bl-proxy-"));
let child: ChildProcess;
before(async () => {
  const env = { ...process.env, NODE_ENV: "production", PORT: String(PORT), TRUST_PROXY: "1", APP_URL: "https://batterylens.example.test", DATABASE_PATH: path.join(tmp, "db"), REPORTS_DIR: path.join(tmp, "r") } as Record<string, string>;
  child = spawn(process.execPath, ["--import", "tsx", "server.ts"], { cwd: path.resolve(import.meta.dirname, ".."), env, stdio: "ignore" });
  for (let i = 0; i < 80; i++) { try { await fetch(`http://127.0.0.1:${PORT}/api/health`); return; } catch { await new Promise((r) => setTimeout(r, 250)); } }
  throw new Error("server did not start");
});
after(() => { child?.kill("SIGTERM"); fs.rmSync(tmp, { recursive: true, force: true }); });

test("behind a TLS proxy: plain http is redirected to the APP_URL host over https; forwarded https passes; health stays open for probes", async () => {
  const base = `http://127.0.0.1:${PORT}`;
  const r = await fetch(base + "/some/page?x=1", { redirect: "manual" });
  assert.equal(r.status, 308);
  assert.equal(r.headers.get("location"), "https://batterylens.example.test/some/page?x=1", "redirect target comes from APP_URL, not the Host header");
  const evil = await fetch(base + "/", { redirect: "manual", headers: { host: "evil.example" } });
  assert.equal(evil.headers.get("location"), "https://batterylens.example.test/");
  assert.equal((await fetch(base + "/api/health", { redirect: "manual" })).status, 200);
  const ok = await fetch(base + "/api/health", { headers: { "x-forwarded-proto": "https" } });
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get("strict-transport-security") || "", /max-age=/);
  const post = await fetch(base + "/api/auth/login", { method: "POST", redirect: "manual", headers: { "content-type": "application/json", "x-requested-with": "BatteryLens", "x-forwarded-proto": "https" }, body: "{}" });
  assert.notEqual(post.status, 308);
});
