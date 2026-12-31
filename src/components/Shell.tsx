import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, Download, Menu, X } from "lucide-react";
import { AccountMenu, MobileAccountLinks } from "./AccountMenu";

export type ActiveTab = "estimator" | "validation" | "methodology";
/** Optional account pages. They are routes like the dashboard pages but have no entry in the nav pill. */
export type AccountRoute = "login" | "signup" | "forgot" | "reset" | "verify" | "account";
export type Route = ActiveTab | AccountRoute;

export const NAV: Array<{ id: ActiveTab; label: string }> = [
  { id: "estimator", label: "Battery Estimator" },
  { id: "validation", label: "Model Validation" },
  { id: "methodology", label: "Formula & Assumptions" },
];

export function Logo() {
  return (
    <span className="group flex items-center gap-2.5">
      <svg viewBox="0 0 32 32" className="h-7 w-7 transition-transform duration-500 group-hover:rotate-[-8deg] group-hover:scale-110" aria-hidden="true">
        <rect x="5" y="10" width="19" height="12" rx="2" fill="none" stroke="#39FF88" strokeWidth="2" />
        <rect x="25.5" y="14" width="2.5" height="4" rx="1" fill="#39FF88" />
        <rect x="8" y="13" width="9" height="6" fill="#39FF88" className="transition-all duration-500 group-hover:[width:13px]" />
      </svg>
      <span className="font-display text-2xl font-bold leading-none tracking-[0.08em] text-ink">
        BATTERY<span className="text-neon">LENS</span>
      </span>
    </span>
  );
}

/** PDF action with its own busy -> done feedback (the export itself is synchronous and unchanged). */
export function PdfButton({ onPdf, className = "" }: { onPdf: () => void; className?: string }) {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const run = () => {
    if (state !== "idle") return;
    setState("busy");
    window.setTimeout(() => {
      onPdf();
      setState("done");
      window.setTimeout(() => setState("idle"), 1800);
    }, 650);
  };
  return (
    <button type="button" onClick={run} disabled={state === "busy"} data-magnetic className={`btn btn-primary ${className}`}>
      {state === "busy" ? <span className="spinner" /> : state === "done" ? <Check className="h-4 w-4" /> : <Download className="h-4 w-4" />}
      {state === "busy" ? "Building…" : state === "done" ? "Saved" : "PDF report"}
    </button>
  );
}

export function Header({
  active,
  onNavigate,
  onPdf,
}: {
  active: Route;
  /** A route id, or an account path such as "account/garage". */
  onNavigate: (t: string) => void;
  onPdf: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [hover, setHover] = useState<ActiveTab | null>(null);
  const btns = useRef<Record<string, HTMLButtonElement | null>>({});
  const [pos, setPos] = useState<Record<string, { left: number; width: number }>>({});

  const go = (t: string) => {
    onNavigate(t);
    setOpen(false);
  };

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  // Measure link positions so the indicators can slide between them.
  useLayoutEffect(() => {
    const measure = () => {
      const next: Record<string, { left: number; width: number }> = {};
      for (const n of NAV) {
        const el = btns.current[n.id];
        if (el) next[n.id] = { left: el.offsetLeft, width: el.offsetWidth };
      }
      setPos(next);
    };
    measure();
    window.addEventListener("resize", measure);
    document.fonts?.ready.then(measure).catch(() => {});
    return () => window.removeEventListener("resize", measure);
  }, []);

  const a = pos[active];
  const h = hover ? pos[hover] : undefined;

  return (
    <header
      className={`sticky top-0 z-40 transition-[background-color,border-color,backdrop-filter] duration-500 ${
        scrolled ? "border-b border-line bg-bg/80 backdrop-blur-md" : "border-b border-transparent"
      }`}
    >
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:bg-neon focus:px-3 focus:py-1 focus:text-black">
        Skip to content
      </a>
      <div className="mx-auto grid max-w-[1440px] grid-cols-[1fr_auto] items-center gap-4 px-4 py-3 sm:px-6 md:grid-cols-[1fr_auto_1fr]">
        <button type="button" onClick={() => go("estimator")} aria-label="BatteryLens home" className="justify-self-start">
          <Logo />
        </button>

        <nav className="navpill hidden md:flex" aria-label="Primary" data-glow onMouseLeave={() => setHover(null)}>
          {a && (
            <span aria-hidden="true" className="nav-ind nav-ind-active" style={{ left: a.left, width: a.width }} />
          )}
          {h && hover !== active && (
            <span aria-hidden="true" className="nav-ind nav-ind-hover" style={{ left: h.left, width: h.width }} />
          )}
          {NAV.map((n) => (
            <button
              key={n.id}
              ref={(el) => {
                btns.current[n.id] = el;
              }}
              type="button"
              onClick={() => go(n.id)}
              onMouseEnter={() => setHover(n.id)}
              onFocus={() => setHover(n.id)}
              onBlur={() => setHover(null)}
              aria-current={active === n.id ? "page" : undefined}
              className="nav-link"
            >
              {n.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 justify-self-end">
          <AccountMenu onGo={go} className="hidden sm:inline-flex" />
          <PdfButton onPdf={onPdf} className="hidden sm:inline-flex" />
          <button
            type="button"
            className="btn btn-ghost !px-2.5 md:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>
      <div className="hazard" />

      <div className={`expand md:hidden ${open ? "open" : ""}`}>
        <div>
          <nav className="border-b border-line bg-bg-2/95 px-4 py-3 backdrop-blur-md" aria-label="Mobile" aria-hidden={!open}>
            {NAV.map((n, i) => (
              <button
                key={n.id}
                type="button"
                tabIndex={open ? 0 : -1}
                onClick={() => go(n.id)}
                aria-current={active === n.id ? "page" : undefined}
                style={{ transitionDelay: open ? `${i * 60}ms` : "0ms" }}
                className={`flex w-full items-center justify-between border-l-2 px-3 py-3 text-left font-display text-lg font-semibold uppercase tracking-wider transition-all duration-500 ${
                  open ? "translate-x-0 opacity-100" : "-translate-x-3 opacity-0"
                } ${active === n.id ? "border-neon text-neon" : "border-transparent text-ink-2 hover:border-neon/50 hover:text-ink"}`}
              >
                {n.label}
              </button>
            ))}
            <PdfButton onPdf={() => { onPdf(); setOpen(false); }} className="mt-3 w-full" />
            <MobileAccountLinks onGo={go} />
          </nav>
        </div>
      </div>
    </header>
  );
}

export function Footer({ onNavigate }: { onNavigate: (t: string) => void }) {
  return (
    <footer className="relative mt-8 overflow-hidden border-t border-line bg-bg-2/80">
      <div className="hazard" />
      <div className="mx-auto max-w-[1440px] px-4 pt-14 sm:px-6">
        <div className="grid gap-10 md:grid-cols-[1.6fr_1fr]">
          <div>
            <p className="eyebrow mb-4">Inspect before you buy</p>
            <h2 className="max-w-[16ch] font-display text-4xl font-bold uppercase leading-[0.95] text-ink sm:text-6xl">
              Know the <em className="text-neon">battery</em> behind the badge.
            </h2>
            <button type="button" data-magnetic onClick={() => { onNavigate("estimator"); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="btn btn-ghost group mt-7 !px-5 !py-3">
              Open the estimator
              <ArrowUpRight className="h-4 w-4 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </button>
          </div>
          <ul className="space-y-1 border-line md:border-l md:pl-10">
            {NAV.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => { onNavigate(n.id); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                  className="foot-link group flex w-full items-center gap-3 py-2 text-left font-mono text-xs uppercase tracking-[0.16em] text-ink-2 transition-colors hover:text-neon"
                >
                  <span className="h-px w-4 bg-line-strong transition-all duration-300 group-hover:w-8 group-hover:bg-neon" />
                  <span className="transition-transform duration-300 group-hover:translate-x-1">{n.label} //</span>
                  <ArrowUpRight className="h-3.5 w-3.5 -translate-x-2 opacity-0 transition-all duration-300 group-hover:translate-x-0 group-hover:opacity-100" />
                </button>
              </li>
            ))}
            <li className="pt-4 text-xs leading-relaxed text-ink-3">
              Trained on NASA PCoE laboratory cell aging data. Not validated on real EVs. Fixed seed 42, buyer-visible inputs only.
            </li>
          </ul>
        </div>
      </div>
      <div className="mt-12 select-none overflow-hidden px-4 sm:px-6" aria-hidden="true">
        <div className="wordmark wordmark-sweep mx-auto max-w-[1440px] pb-2 text-center" data-wordmark>
          BATTERYLENS
        </div>
      </div>
    </footer>
  );
}
