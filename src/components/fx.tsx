import React, { useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "../lib/fx";

/** True once the element has entered the viewport (once). Always true under reduced motion. */
export function useInView<T extends Element>(threshold = 0.15) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(() => prefersReducedMotion() || typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (seen || !ref.current) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold, rootMargin: "0px 0px -6% 0px" },
    );
    io.observe(ref.current);
    return () => io.disconnect();
  }, [seen, threshold]);
  return [ref, seen] as const;
}

/** Scroll reveal: fades, rises and un-blurs into place. */
export function Reveal({
  children,
  className = "",
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  const [ref, seen] = useInView<HTMLDivElement>(0.08);
  return (
    <div
      ref={ref}
      className={`reveal ${seen ? "in" : ""} ${className}`}
      style={{ transitionDelay: seen ? `${delay}ms` : "0ms" }}
    >
      {children}
    </div>
  );
}

/** Word-by-word headline entrance. Wrap a word in *asterisks* for the italic neon accent. */
export function SplitHeading({ text, className = "" }: { text: string; className?: string }) {
  const words = text.split(" ");
  const plain = text.replace(/\*/g, "");
  return (
    <h1 aria-label={plain} className={className}>
      {words.map((w, i) => {
        const accent = w.startsWith("*") && w.endsWith("*");
        return (
          <React.Fragment key={i}>
            <span className="word-wrap" aria-hidden="true">
              <span className={`word ${accent ? "word-accent" : ""}`} style={{ ["--i" as string]: i }}>
                {accent ? w.slice(1, -1) : w}
              </span>
            </span>{" "}
          </React.Fragment>
        );
      })}
    </h1>
  );
}

/** Counts up when scrolled into view, and tweens smoothly whenever the value changes afterwards. */
export function CountUp({
  value,
  decimals = 0,
  format,
}: {
  value: number;
  decimals?: number;
  format?: (v: number) => string;
}) {
  const [ref, seen] = useInView<HTMLSpanElement>(0.2);
  const reduced = prefersReducedMotion();
  const [shown, setShown] = useState(reduced ? value : 0);
  const from = useRef(reduced ? value : 0);
  const first = useRef(true);

  useEffect(() => {
    if (!seen) return;
    if (reduced) {
      setShown(value);
      return;
    }
    const dur = first.current ? 1100 : 500;
    first.current = false;
    const start = performance.now();
    const f = from.current;
    let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / dur);
      const e = 1 - Math.pow(1 - p, 3);
      const v = p >= 1 ? value : f + (value - f) * e;
      from.current = v;
      setShown(v);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [seen, value, reduced]);

  return <span ref={ref}>{format ? format(shown) : shown.toFixed(decimals)}</span>;
}

/** Infinite ticker. Content is duplicated for a seamless loop; pauses on hover. */
export function Marquee({ items }: { items: string[] }) {
  const row = (k: string) => (
    <ul key={k} className="flex shrink-0 items-center" aria-hidden={k === "b"}>
      {items.map((t) => (
        <li key={t} className="flex items-center gap-8 pr-8 font-display text-xl font-semibold uppercase tracking-[0.06em] text-ink sm:text-2xl">
          {t}
          <span className="h-2 w-2 rotate-45 bg-neon/70" />
        </li>
      ))}
    </ul>
  );
  return (
    <div className="marquee border-y border-line bg-bg-2/60 py-4" aria-label="Model facts">
      <div className="marquee-track">
        {row("a")}
        {row("b")}
      </div>
    </div>
  );
}

/** Fixed cursor layers (spotlight + cursor-lit grid). Purely decorative, never intercept clicks. */
export function FxLayers() {
  return (
    <>
      <div id="fx-grid" className="fx-grid" aria-hidden="true" />
      <div id="fx-spot" className="fx-spot" aria-hidden="true" />
      <div id="fx-tip" className="fx-tip" role="tooltip" />
    </>
  );
}
