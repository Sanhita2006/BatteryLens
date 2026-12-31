import "./server/env";
import { appUrl, configIssues } from "./server/prod";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import { openDatabase, finishStorageMigration } from "./server/db";
import { localStorageDriver } from "./server/storage";
import { limitPublic, mountCors, mountSecurityHeaders, publicGeminiError } from "./server/http";
import pkg from "./package.json" with { type: "json" };
import { mountAccountApi } from "./server/accountApi";
import { mountAssistantApi } from "./server/assistant";
import {
  buildDeterministicFallbackNarrative,
  sanitizeExtractedListing,
  verifyNarrativeNumbers,
  type BuyerFactsPayload,
} from "./src/lib/genaiGuard";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
// Original model id preserved as the default; override with GEMINI_SERVER_MODEL in .env.local
const MODEL_NAME = (process.env.GEMINI_SERVER_MODEL || "").trim() || "gemini-4-hydrogen";

/** The key, or "" when unset or still a placeholder copied from an example file. */
const PLACEHOLDER_KEYS = new Set(["MY_GEMINI_API_KEY", "your_gemini_api_key_here"]);
function geminiKey(): string {
  const k = (process.env.GEMINI_API_KEY || "").trim();
  return PLACEHOLDER_KEYS.has(k) ? "" : k;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = geminiKey();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in environment secrets.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  if (process.env.TRUST_PROXY) app.set("trust proxy", /^\d+$/.test(process.env.TRUST_PROXY) ? Number(process.env.TRUST_PROXY) : process.env.TRUST_PROXY);
  const isProd = process.env.NODE_ENV === "production";
  if (isProd) {
    for (const i of configIssues()) if (i.level !== "ok") console.warn(`[BatteryLens config ${i.level}] ${i.message}`);
    // Behind a TLS-terminating proxy (TRUST_PROXY set) plain-http requests are redirected to https. /api/health stays reachable over http for probes.
    if (process.env.TRUST_PROXY) {
      app.use((req, res, next) => {
        if (req.secure || req.path === "/api/health") return next();
        const host = appUrl() ? new URL(appUrl()!).host : req.get("host");
        res.redirect(308, `https://${host}${req.originalUrl}`);
      });
    }
  }
  mountSecurityHeaders(app, isProd);
  mountCors(app);
  // Only the photo-upload route needs a large body; everything else is capped at 1 MB.
  app.use("/api/extract-listing", express.json({ limit: "10mb" }));
  app.use(express.json({ limit: "1mb" }));

  const db = openDatabase();
  const storage = localStorageDriver();
  const legacy = finishStorageMigration(db, storage);
  if (legacy.moved || legacy.failed) console.log(`[BatteryLens] moved ${legacy.moved} legacy report(s) to file storage (${legacy.failed} failed)`);

  // Liveness/readiness. Reports component status only; never returns secrets or paths.
  app.get("/api/health", (_req, res) => {
    let dbOk = false;
    try {
      dbOk = (db.prepare("SELECT 1 AS ok").get() as { ok: number }).ok === 1;
    } catch {
      dbOk = false;
    }
    const st = storage.check();
    const ok = dbOk && st.ok;
    res.setHeader("Cache-Control", "no-store");
    res.status(ok ? 200 : 503).json({
      status: ok ? "ok" : "degraded",
      version: pkg.version,
      uptimeSeconds: Math.round(process.uptime()),
      database: { ok: dbOk },
      fileStorage: { ok: st.ok },
      gemini: { configured: !!geminiKey() },
    });
  });

  // Extract buyer-visible EV listing fields from text and/or dashboard photo
  app.post("/api/extract-listing", limitPublic("extract", 20, 10 * 60_000), async (req, res) => {
    try {
      const listingText = typeof req.body?.listingText === "string" ? req.body.listingText : "";
      const imageBase64 = typeof req.body?.imageBase64 === "string" ? req.body.imageBase64 : "";
      const mimeType = typeof req.body?.mimeType === "string" ? req.body.mimeType : "image/png";

      if (!listingText.trim() && !imageBase64) {
        res.status(400).json({ error: "Provide listing text or a dashboard photo." });
        return;
      }

      const ai = getGeminiClient();

      const inputBlocks: Array<Record<string, unknown>> = [];
      if (imageBase64) {
        inputBlocks.push({
          type: "image",
          mime_type: mimeType,
          data: imageBase64,
        });
      }
      inputBlocks.push({
        type: "text",
        text:
          "Extract ONLY explicit buyer-visible EV facts into the JSON schema. Leave unstated fields null. " +
          "Convert miles to km (1 mile = 1.60934 km) and Fahrenheit to Celsius if needed. " +
          "List concise follow-up questions for missing fields.\n\nListing text:\n" +
          (listingText.trim() || "(No text provided; inspect image only.)"),
      });

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: inputBlocks as never,
        system_instruction:
          "You extract ONLY explicit buyer-visible EV fields from listing text or dashboard photos. " +
          "NEVER invent, estimate, or output battery State of Health (SoH) or real-world driving range. " +
          "Leave any unmentioned attribute as null.",
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              vehicle_age_years: { type: ["number", "null"] },
              odometer_km: { type: ["number", "null"] },
              dc_fast_charge_share: { type: ["number", "null"] },
              pct_charges_to_100: { type: ["number", "null"] },
              avg_climate_temp_c: { type: ["number", "null"] },
              rated_capacity_kwh: { type: ["number", "null"] },
              chemistry: { type: ["string", "null"] },
              dashboard_claimed_km: { type: ["number", "null"] },
              followup_questions: {
                type: "array",
                items: { type: "string" },
              },
            },
            required: [
              "vehicle_age_years",
              "odometer_km",
              "dc_fast_charge_share",
              "pct_charges_to_100",
              "avg_climate_temp_c",
              "rated_capacity_kwh",
              "chemistry",
              "dashboard_claimed_km",
              "followup_questions",
            ],
          },
        },
      });

      const rawText = interaction.output_text?.trim() || "{}";
      const parsed = JSON.parse(rawText);
      const sanitized = sanitizeExtractedListing(parsed);
      res.json({ extracted: sanitized, model: MODEL_NAME });
    } catch (err) {
      const { status, message } = publicGeminiError(err, "Failed to extract listing via Gemini.");
      res.status(status).json({ error: message });
    }
  });

  // Plain-language buyer report & seller checklist strictly from precomputed numbers
  app.post("/api/buyer-report", limitPublic("report", 30, 10 * 60_000), async (req, res) => {
    try {
      const facts = req.body?.facts;
      if (!facts || typeof facts !== "object") {
        res.status(400).json({ error: "Missing computed model facts payload." });
        return;
      }

      const ai = getGeminiClient();

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input:
          "Write a clear, plain-language used-EV buyer summary, a range reality takeaway, and 3-5 " +
          "prioritized questions for the seller based strictly on these computed model numbers:\n" +
          JSON.stringify(facts, null, 2),
        system_instruction:
          "You are an objective used-EV buyer advisor. Cite ONLY the provided numbers computed by " +
          "BatteryLens's trained ML model and physics range formula. NEVER invent, alter, or " +
          "recalculate any SoH%, kWh, or km number. Prioritize seller questions targeting the missing " +
          "inputs with the largest extra_band_width_pct.",
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              buyer_summary: { type: "string" },
              range_takeaway: { type: "string" },
              seller_checklist: {
                type: "array",
                items: { type: "string" },
              },
            },
            required: ["buyer_summary", "range_takeaway", "seller_checklist"],
          },
        },
      });

      const rawText = interaction.output_text?.trim() || "{}";
      const parsed = JSON.parse(rawText);
      const check = verifyNarrativeNumbers(parsed, facts as BuyerFactsPayload);
      if (!check.ok) {
        const fallback = buildDeterministicFallbackNarrative(facts as BuyerFactsPayload);
        res.json({
          narrative: fallback,
          model: MODEL_NAME,
          used_fallback: true,
          fallback_reason: `Template report used (Gemini output failed numeric guard: ${check.mismatches.join("; ")}).`,
        });
        return;
      }
      res.json({ narrative: parsed, model: MODEL_NAME, used_fallback: false });
    } catch (err) {
      const { status, message } = publicGeminiError(err, "Failed to generate buyer report.");
      res.status(status).json({ error: message });
    }
  });

  // Floating AI assistant (reuses the same server-side Gemini client; the key never reaches the browser).
  // Optional accounts: login, garage, history, reports, saved listings (see README). Guests never touch these routes.
  // Mounted first only to obtain the session resolver; the assistant is registered before its router so /api/assistant is not shadowed.
  const holder: { sessionUser?: Parameters<typeof mountAssistantApi>[1]["persist"] extends infer P ? (P extends { sessionUser: infer F } ? F : never) : never } = {};
  mountAssistantApi(app, { getClient: getGeminiClient as never, model: MODEL_NAME, persist: { db, sessionUser: (rq, rs) => holder.sessionUser?.(rq, rs) ?? null } });
  holder.sessionUser = mountAccountApi(app, db, storage).sessionUser;

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      const indexHtml = path.join(distDir, "index.html");
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send("Build output not found.");
      }
    });
  }

  // Last-resort handler: always JSON, never a stack trace (body-parser errors such as malformed JSON become 400/413).
  app.use((err: { status?: number; type?: string }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) return next(err);
    const status = err?.status && err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error("[BatteryLens] unhandled error:", err);
    res.status(status).json({ error: status === 413 ? "Request body is too large." : status === 500 ? "Internal server error." : "Invalid request." });
  });

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`BatteryLens server listening on http://0.0.0.0:${PORT}`);
  });
  const stop = () => {
    server.close(() => {
      try { db.close(); } catch { /* already closed */ }
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}

startServer();
