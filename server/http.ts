import type { Express, NextFunction, Request, Response } from "express";
import helmet from "helmet";
import { clientIp, hit } from "./security";

/** Security headers. CSP is enabled in production only: in development Vite injects inline scripts and a websocket. */
export function mountSecurityHeaders(app: Express, isProd: boolean) {
  app.use(
    helmet({
      contentSecurityPolicy: isProd
        ? {
            useDefaults: false,
            directives: {
              "default-src": ["'self'"],
              "script-src": ["'self'"],
              "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
              "font-src": ["'self'", "data:", "https://fonts.gstatic.com"],
              "img-src": ["'self'", "data:", "blob:"],
              "media-src": ["'self'", "data:", "blob:"],
              "connect-src": ["'self'"],
              "worker-src": ["'self'", "blob:"],
              "object-src": ["'none'"],
              "base-uri": ["'self'"],
              "form-action": ["'self'"],
              "frame-ancestors": ["'none'"],
            },
          }
        : false,
      strictTransportSecurity: isProd ? undefined : false,
      crossOriginEmbedderPolicy: false,
    }),
  );
}

/**
 * CORS: the site and API share one origin, so by default no cross-origin access is granted.
 * CORS_ORIGINS="https://a.example,https://b.example" opts specific origins in (without credentials).
 * Any other cross-origin write, and any cross-origin preflight, is refused.
 */
export function mountCors(app: Express) {
  const allowed = new Set((process.env.CORS_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean));
  app.use("/api", (req: Request, res: Response, next: NextFunction) => {
    const origin = req.get("origin");
    if (!origin) return next();
    let sameOrigin = false;
    try {
      sameOrigin = new URL(origin).host === req.get("host");
    } catch {
      res.status(403).json({ error: "Bad origin." });
      return;
    }
    if (sameOrigin) return next();
    if (allowed.has(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Requested-With");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE");
      if (req.method === "OPTIONS") {
        res.status(204).end();
        return;
      }
      return next();
    }
    if (req.method === "GET" || req.method === "HEAD") return next(); // readable only by same-origin pages anyway (no ACAO header)
    res.status(403).json({ error: "Cross-origin request blocked." });
  });
}

/** Per-IP limiter for the public (guest) Gemini routes, which cost money. */
export function limitPublic(name: string, limit: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const r = hit(`${name}:${clientIp(req)}`, limit, windowMs);
    if (!r.ok) {
      res.setHeader("Retry-After", String(r.retryAfter));
      res.status(429).json({ error: "Too many requests. Please wait a moment and try again." });
      return;
    }
    next();
  };
}

/** Error text for the client: configuration problems are explained, everything else stays generic. */
export function publicGeminiError(err: unknown, fallback: string): { status: number; message: string } {
  const m = err instanceof Error ? err.message : "";
  if (m.includes("GEMINI_API_KEY")) return { status: 503, message: "GEMINI_API_KEY is not configured on the server." };
  console.error("[BatteryLens] Gemini route error:", m.slice(0, 200));
  return { status: 500, message: fallback };
}
