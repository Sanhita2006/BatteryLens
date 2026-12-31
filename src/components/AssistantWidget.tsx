import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { Bot, Minus, SendHorizontal, Sparkles, TriangleAlert, X } from "lucide-react";
import type { AssistantState } from "../hooks/useAssistant";
import type { EstimatorState } from "../hooks/useEstimator";
import { OPTIONAL_FEATURES } from "../lib/batteryEngine";
import { PAGE_LABEL, SUGGESTIONS, fallbackFor, type AssistantPage } from "../lib/assistantTopics";

/** Tiny safe renderer: paragraphs, "- " bullets and **bold**. No HTML is ever injected. */
function Rich({ text }: { text: string }) {
  const inline = (s: string): ReactNode[] =>
    s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith("**") && p.endsWith("**") ? <strong key={i} className="font-semibold text-ink">{p.slice(2, -2)}</strong> : <span key={i}>{p}</span>));
  const blocks = text.trim().split(/\n{2,}/);
  return (
    <>
      {blocks.map((b, i) => {
        const lines = b.split("\n");
        if (lines.every((l) => /^\s*[-*•]\s+/.test(l))) {
          return (
            <ul key={i} className="my-1.5 list-disc space-y-1 pl-5">
              {lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*[-*•]\s+/, ""))}</li>)}
            </ul>
          );
        }
        return <p key={i} className="my-1.5 first:mt-0 last:mb-0">{lines.map((l, j) => <span key={j}>{j > 0 && <br />}{inline(l)}</span>)}</p>;
      })}
    </>
  );
}

/** Round to what the page shows, so the assistant quotes the same figures the visitor sees. */
const r1 = (n: number) => Math.round(n * 10) / 10;

function buildContext(page: AssistantPage, s: EstimatorState, signedIn: boolean) {
  if (page !== "estimator") return { page, signedIn };
  const ev = s.evaluation;
  const known = OPTIONAL_FEATURES.filter((f) => s.knownMask[f]).length;
  return {
    page,
    signedIn,
    estimate: {
      presetName: s.presetName || undefined,
      chemistry: s.inputs.chemistry,
      acOn: s.conditions.ac_on,
      vehicle_age_years: s.inputs.vehicle_age_years,
      odometer_km: s.inputs.odometer_km,
      dc_fast_charge_share: s.inputs.dc_fast_charge_share,
      pct_charges_to_100: s.inputs.pct_charges_to_100,
      avg_climate_temp_c: s.inputs.avg_climate_temp_c,
      rated_capacity_kwh: s.inputs.rated_capacity_kwh,
      dashboard_claimed_km: s.inputs.dashboard_claimed_km ?? undefined,
      driving_temp_c: s.conditions.driving_temp_c,
      speed_kmh: s.conditions.speed_kmh,
      sohPointPct: r1(ev.sohPointPct), sohLowPct: r1(ev.sohLowPct), sohHighPct: r1(ev.sohHighPct),
      rangePointKm: Math.round(ev.rangePointKm), rangeLowKm: Math.round(ev.rangeLowKm), rangeHighKm: Math.round(ev.rangeHighKm),
      knownInputs: known, totalInputs: OPTIONAL_FEATURES.length,
      knownMask: s.knownMask,
      topDrivers: ev.shapContributions.slice(0, 4).map((c) => ({ label: c.label, shapPct: c.shapPct })),
    },
  };
}

export default function AssistantWidget({ chat, page, estimator, signedIn }: { chat: AssistantState; page: AssistantPage; estimator: EstimatorState; signedIn: boolean }) {
  const { open, setOpen, messages, loading, send, minimize, close, started, saved } = chat;
  const [draft, setDraft] = useState("");
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const suggestions = SUGGESTIONS[page];

  // Keep the newest message in view.
  useLayoutEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, loading, open]);

  useEffect(() => {
    if (open) window.setTimeout(() => input.current?.focus({ preventScroll: true }), 60);
    else if (wasOpen.current) launcher.current?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);

  const ask = (text: string) => {
    if (!text.trim() || loading) return;
    void send(text, buildContext(page, estimator, signedIn));
    setDraft("");
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    ask(draft);
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      ask(draft);
    }
  };

  const lastErr = useMemo(() => [...messages].reverse().find((m) => m.kind === "error"), [messages]);

  return (
    <div className="pointer-events-none fixed bottom-0 right-0 z-[60] p-4 pb-[max(16px,env(safe-area-inset-bottom,0px))] pr-[max(16px,env(safe-area-inset-right,0px))] sm:p-6" data-testid="assistant-root">
      {open && (
        <section
          role="dialog"
          aria-label="BatteryLens AI assistant"
          data-testid="assistant-panel"
          onKeyDown={(e) => e.key === "Escape" && minimize()}
          className="pointer-events-auto mb-3 ml-auto flex h-[min(620px,calc(100dvh-110px))] w-[min(400px,calc(100vw-32px))] flex-col overflow-hidden rounded-[6px] border border-neon/30 bg-bg-2/95 shadow-[0_20px_60px_-10px_rgba(0,0,0,0.8),0_0_40px_-12px_rgba(57,255,136,0.35)] backdrop-blur-md motion-safe:animate-[assistant-in_.28s_cubic-bezier(.2,.8,.2,1)]"
        >
          <style>{`@keyframes assistant-in{from{opacity:0;transform:translateY(14px) scale(.97)}to{opacity:1;transform:none}}@keyframes assistant-dot{0%,80%,100%{opacity:.25;transform:translateY(0)}40%{opacity:1;transform:translateY(-3px)}}`}</style>
          <header className="flex items-center gap-3 border-b border-line bg-bg/70 px-4 py-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neon/15 text-neon ring-1 ring-neon/40"><Bot className="h-5 w-5" /></span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-base font-bold uppercase leading-none tracking-[0.12em] text-ink">BatteryLens <span className="text-neon">AI</span></p>
              <p className="mt-1 truncate text-[11px] text-ink-3">EV Battery Intelligence Assistant</p>
            </div>
            <button type="button" onClick={minimize} aria-label="Minimize assistant" data-testid="assistant-minimize" className="rounded-[3px] p-1.5 text-ink-2 transition-colors hover:bg-neon/10 hover:text-neon"><Minus className="h-4 w-4" /></button>
            <button type="button" onClick={close} aria-label="Close assistant and clear the conversation" data-testid="assistant-close" className="rounded-[3px] p-1.5 text-ink-2 transition-colors hover:bg-danger/10 hover:text-danger"><X className="h-4 w-4" /></button>
          </header>

          <p className="border-b border-line bg-neon/[0.04] px-4 py-1.5 text-[11px] text-ink-2" data-testid="assistant-context">
            <span className="text-ink-3">Helping with:</span> <span className="font-medium text-neon">{PAGE_LABEL[page]}</span>
          </p>

          <div ref={log} role="log" aria-live="polite" aria-relevant="additions" className="flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4 text-[13.5px] leading-relaxed" data-testid="assistant-log">
            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  data-testid={m.role === "user" ? "msg-user" : m.kind === "error" ? "msg-error" : "msg-ai"}
                  className={`max-w-[88%] rounded-[6px] px-3.5 py-2.5 ${
                    m.role === "user"
                      ? "bg-neon text-black"
                      : m.kind === "error"
                        ? "border border-danger/40 bg-danger/[0.07] text-ink"
                        : "border border-line bg-bg text-ink-2"
                  }`}
                >
                  {m.kind === "error" && <TriangleAlert className="mb-1 h-4 w-4 text-danger" aria-hidden="true" />}
                  {m.role === "assistant" ? <Rich text={m.content} /> : <p className="whitespace-pre-wrap break-words">{m.content}</p>}
                </div>
              </div>
            ))}

            {lastErr && messages[messages.length - 1] === lastErr && !loading && (() => {
              const topics = fallbackFor(lastErr.failedQuestion ?? "");
              return (
                <div className="rounded-[6px] border border-line bg-bg px-3.5 py-3 text-xs text-ink-2" data-testid="assistant-fallback">
                  <p className="eyebrow mb-1.5 !text-ink-3">Built-in help (fixed notes, not AI)</p>
                  {topics.length ? topics.map((t) => <p key={t.title} className="mt-1.5"><span className="font-semibold text-ink">{t.title}.</span> {t.text}</p>) : <p>No built-in note matches that question. You can still read the Formula & Assumptions and Model Validation pages.</p>}
                </div>
              );
            })()}

            {loading && (
              <div className="flex justify-start" data-testid="assistant-typing" aria-label="BatteryLens AI is typing">
                <div className="flex items-center gap-1.5 rounded-[6px] border border-line bg-bg px-3.5 py-3">
                  {[0, 1, 2].map((i) => <span key={i} className="h-1.5 w-1.5 rounded-full bg-neon motion-safe:animate-[assistant-dot_1.1s_infinite]" style={{ animationDelay: `${i * 160}ms` }} />)}
                  <span className="sr-only">Typing…</span>
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-line bg-bg/70 px-3 pb-3 pt-2.5">
            {saved && <p className="mb-1.5 text-[11px] text-ink-3" data-testid="assistant-saved-note">This chat is saved to your account. You can delete it in My Profile.</p>}
            <div className={`-mx-1 mb-2 flex gap-1.5 overflow-x-auto px-1 pb-1 ${started ? "" : "flex-wrap overflow-visible"}`} data-testid="assistant-suggestions" aria-label="Suggested questions">
              {suggestions.map((q) => (
                <button key={q} type="button" disabled={loading} onClick={() => ask(q)} className="shrink-0 rounded-full border border-neon/30 bg-neon/[0.05] px-3 py-1.5 text-left text-[12px] leading-tight text-neon transition-colors hover:border-neon hover:bg-neon/15 disabled:opacity-50">
                  {q}
                </button>
              ))}
            </div>
            <form onSubmit={submit} className="flex items-end gap-2">
              <label htmlFor="assistant-input" className="sr-only">Ask BatteryLens AI</label>
              <textarea
                id="assistant-input"
                ref={input}
                rows={1}
                value={draft}
                maxLength={600}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={onKey}
                placeholder="Ask about battery health, range, results…"
                className="max-h-28 min-h-[40px] flex-1 resize-none rounded-[4px] border border-line-strong bg-bg px-3 py-2.5 text-[13.5px] text-ink outline-none transition-colors placeholder:text-ink-3 focus:border-neon"
              />
              <button type="submit" disabled={loading || !draft.trim()} aria-label="Send message" data-testid="assistant-send" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[4px] bg-neon text-black transition-all hover:shadow-[0_0_18px_rgba(57,255,136,0.5)] disabled:cursor-not-allowed disabled:opacity-40">
                <SendHorizontal className="h-4 w-4" />
              </button>
            </form>
            <p className="mt-2 text-center text-[10.5px] leading-snug text-ink-3">AI can make mistakes. Estimates are educational, not a certified battery inspection.</p>
          </div>
        </section>
      )}

      {!open && (
        <button
          ref={launcher}
          type="button"
          onClick={() => setOpen(true)}
          aria-label={started ? "Reopen BatteryLens AI assistant" : "Open BatteryLens AI assistant"}
          aria-expanded={false}
          data-testid="assistant-launcher"
          title="Ask BatteryLens AI"
          className="pointer-events-auto relative ml-auto flex h-14 w-14 items-center justify-center rounded-full bg-neon text-black shadow-[0_8px_30px_-6px_rgba(57,255,136,0.6)] transition-transform duration-300 hover:scale-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-neon"
        >
          <span aria-hidden="true" className="absolute inset-0 rounded-full bg-neon/40 motion-safe:animate-ping [animation-duration:2.8s]" />
          <Sparkles className="relative h-6 w-6" />
          {started && <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 h-3.5 w-3.5 rounded-full border-2 border-bg bg-white" />}
        </button>
      )}
    </div>
  );
}
