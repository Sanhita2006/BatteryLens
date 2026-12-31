import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Logo } from "../components/Shell";
import { prefersReducedMotion } from "../lib/fx";

const PHRASES = [
  "Understand EV Battery Health",
  "Predict Real-World Driving Range",
  "Discover Battery Degradation",
  "Make Smarter Used-EV Decisions",
];

/** Typewriter that cycles through phrases. With reduced motion it just swaps the phrase every few seconds. */
function useTypewriter(phrases: string[], enabled = true): string {
  const [text, setText] = useState(prefersReducedMotion() ? phrases[0] : "");
  useEffect(() => {
    if (!enabled) {
      if (!prefersReducedMotion()) setText("");
      return;
    }
    if (prefersReducedMotion()) {
      let i = 0;
      const id = window.setInterval(() => {
        i = (i + 1) % phrases.length;
        setText(phrases[i]);
      }, 3200);
      return () => window.clearInterval(id);
    }
    let i = 0;
    let n = 0;
    let dir: 1 | -1 = 1;
    let timer = 0;
    const tick = () => {
      const full = phrases[i];
      n += dir;
      setText(full.slice(0, n));
      let wait = dir === 1 ? 52 : 24;
      if (dir === 1 && n === full.length) {
        dir = -1;
        wait = 1700;
      } else if (dir === -1 && n === 0) {
        dir = 1;
        i = (i + 1) % phrases.length;
        wait = 380;
      }
      timer = window.setTimeout(tick, wait);
    };
    timer = window.setTimeout(tick, 1100);
    return () => window.clearTimeout(timer);
  }, [phrases, enabled]);
  return text;
}

function Words({ text, start, accent = false }: { text: string; start: number; accent?: boolean }) {
  return (
    <span className="block" aria-hidden="true">
      {text.split(" ").map((w, i) => (
        <span key={i}>
          <span className="word-wrap">
            <span className={`word ${accent ? "word-accent" : ""}`} style={{ ["--i" as string]: start + i }}>
              {w}
            </span>
          </span>{" "}
        </span>
      ))}
    </span>
  );
}

const PARTICLES = Array.from({ length: 22 }, (_, i) => ({
  left: `${(i * 47 + 11) % 100}%`,
  size: 2 + (i % 3),
  dur: 11 + ((i * 7) % 10),
  delay: -((i * 3.7) % 14),
  op: 0.25 + ((i * 13) % 5) * 0.1,
}));

export default function WelcomePage({ onEnter, live = true, autoFocus = true }: { onEnter: () => void; live?: boolean; autoFocus?: boolean }) {
  const phrase = useTypewriter(PHRASES, live);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (autoFocus) btn.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  return (
    <main className="welcome relative flex min-h-screen flex-col overflow-hidden" id="main">
      {/* ambient light: blurred emerald fields, soft rays, drifting grid, a few rising energy particles */}
      <div className="welcome-bg" aria-hidden="true">
        <span className="w-blob w-blob-a" />
        <span className="w-blob w-blob-b" />
        <span className="w-blob w-blob-c" />
        <span className="w-ray w-ray-a" />
        <span className="w-ray w-ray-b" />
        <span className="w-ray w-ray-c" />
        <span className="w-grid" />
        {PARTICLES.map((p, i) => (
          <i key={i} className="w-particle" style={{ left: p.left, width: p.size, height: p.size, opacity: p.op, animationDuration: `${p.dur}s`, animationDelay: `${p.delay}s` }} />
        ))}
        <span className="w-vignette" />
      </div>

      <header className="relative z-10 mx-auto flex w-full max-w-[1440px] items-center justify-between px-4 pt-6 sm:px-6">
        <Logo />
        <span className="eyebrow hidden sm:block">NASA PCoE cell data · XGBoost · Conformal uncertainty</span>
      </header>

      <section className="relative z-10 mx-auto flex w-full max-w-[1100px] flex-1 flex-col items-center justify-center px-4 py-10 text-center sm:px-6">
        <p className="fade-swap eyebrow mb-7 inline-flex items-center gap-2 rounded-full border border-line-strong bg-bg-2/70 px-4 py-2 backdrop-blur" style={{ animationDelay: "100ms" }}>
          <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-neon" />
          AI-POWERED EV BATTERY INTELLIGENCE
        </p>

        <h1 aria-label="Know Your Battery. Trust Your Drive." className="font-display text-[3rem] font-bold uppercase leading-[0.95] tracking-wide text-ink sm:text-7xl lg:text-[5.75rem]">
          <Words text="Know Your Battery." start={0} />
          <Words text="Trust Your Drive." start={3} accent />
        </h1>

        <p className="fade-swap mt-7 flex h-8 items-center justify-center font-mono text-sm tracking-wide text-neon sm:text-lg" style={{ animationDelay: "900ms" }} aria-live="off">
          <span className="mr-2 text-ink-3">&gt;</span>
          <span>{phrase}</span>
          <span className="caret ml-0.5 inline-block h-[1.1em] w-[2px] bg-neon align-middle" aria-hidden="true" />
        </p>

        <p className="fade-swap mt-6 max-w-2xl text-sm leading-relaxed text-ink-2 sm:text-base" style={{ animationDelay: "1100ms" }}>
          An intelligent platform for estimating EV battery State of Health, understanding real-world range, and making confident used-EV buying decisions.
        </p>

        <div className="fade-swap mt-10" style={{ animationDelay: "1300ms" }}>
          <button ref={btn} type="button" onClick={onEnter} data-magnetic className="btn btn-primary group !px-8 !py-4 !text-lg">
            Launch BatteryLens
            <ArrowRight className="h-5 w-5" />
          </button>
        </div>

        <dl className="fade-swap mt-14 grid w-full max-w-2xl grid-cols-3 gap-4 border-t border-line pt-6" style={{ animationDelay: "1500ms" }}>
          {[
            ["29", "NASA PCoE cells"],
            ["2,393", "discharge cycles"],
            ["21-fold", "battery-out CV"],
          ].map(([v, l]) => (
            <div key={l}>
              <dt className="num text-xl font-semibold text-ink sm:text-3xl">{v}</dt>
              <dd className="eyebrow mt-1 !text-[10px] sm:!text-xs">{l}</dd>
            </div>
          ))}
        </dl>
      </section>
    </main>
  );
}
