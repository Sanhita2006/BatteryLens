import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "../lib/fx";

/**
 * Scroll-driven opening: a giant BATTERYLENS title is pinned, and scroll progress (not a timer) zooms the camera
 * into the stem of a letter until the screen goes dark, then the existing Welcome page is revealed underneath.
 * Scrolling back up runs the exact same path in reverse. Native scrolling only: no wheel hijacking, nothing is locked.
 *
 * Layout: [ sticky stage: Welcome page (in flow) + title overlay (absolute, 100svh) ] [ spacer 300svh ]
 * The stage stays pinned for the spacer's height, then scrolls away normally so a tall Welcome page is fully reachable.
 */
const SPACER_SVH = 300;
const RANGE = 0.83; // fraction of the pinned scroll distance used by the animation (the rest is a short hold)

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function Title({ lines, leadOrigin }: { lines: string[]; leadOrigin: boolean }) {
  // "LENS" is neon (matches the logo), BATTERY is off-white. The second T is the zoom target (a thick, vertical stem).
  let idx = 0;
  return (
    <>
      {lines.map((line, li) => (
        <span className="title-line" key={li} data-line>
          {line.split("").map((ch, ci) => {
            const i = idx++;
            const neon = i >= 7;
            const origin = leadOrigin && i === 3;
            return (
              <span key={ci} className={`title-ch ${neon ? "title-neon" : ""}`} data-zoom-origin={origin ? "" : undefined}>
                {ch}
              </span>
            );
          })}
        </span>
      ))}
    </>
  );
}

export default function Opening({ children }: { children: (live: boolean) => ReactNode }) {
  const reduced = prefersReducedMotion();
  const [live, setLive] = useState(reduced);
  const [portrait, setPortrait] = useState(() => window.innerWidth / window.innerHeight < 0.85);
  const overlay = useRef<HTMLDivElement>(null);
  const zoom = useRef<HTMLDivElement>(null);
  const block = useRef<HTMLDivElement>(null);
  const amb = useRef<HTMLDivElement>(null);
  const hint = useRef<HTMLButtonElement>(null);
  const spacer = useRef<HTMLDivElement>(null);
  const geo = useRef({ lnS: Math.log(60), ox: 0, oy: 0 });
  const apply = useRef<(p: number) => void>(() => {});

  const lines = portrait ? ["BATTERY", "LENS"] : ["BATTERYLENS"];

  // Fit the title to the viewport width, stretch it vertically for presence, and locate the zoom target.
  const measure = () => {
    const el = block.current;
    const z = zoom.current;
    if (!el || !z) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const port = vw / vh < 0.85;
    if (port !== portrait) {
      setPortrait(port);
      return; // re-measure after the lines re-render
    }
    const prev = z.style.transform;
    z.style.transform = "none";
    el.style.setProperty("--fs", "100px");
    el.style.setProperty("--sy", "1");
    el.style.setProperty("--gap", "0px");
    let widest = 1;
    el.querySelectorAll<HTMLElement>("[data-line]").forEach((l) => (widest = Math.max(widest, l.scrollWidth)));
    const fs = (100 * 0.94 * vw) / widest;
    const n = lines.length;
    const cap = 0.72 * fs;
    const target = (port ? 0.5 : 0.56) * vh;
    const sy = clamp(target / n / cap, 1, 2.6);
    const gap = port ? fs * 0.08 : 0;
    el.style.setProperty("--fs", `${fs}px`);
    el.style.setProperty("--sy", `${sy}`);
    el.style.setProperty("--gap", `${gap + 0.8 * fs * (sy - 1) * 0.5}px`);
    const t = el.querySelector<HTMLElement>("[data-zoom-origin]");
    if (t) {
      const r = t.getBoundingClientRect();
      geo.current.ox = r.left + r.width / 2;
      geo.current.oy = r.top + r.height / 2;
      // zoom far enough that the letter's stem (about 14% of its box) covers the viewport width with margin
      geo.current.lnS = Math.log(clamp((1.6 * vw) / (0.14 * r.width), 30, 260));
    }
    z.style.transform = prev;
    apply.current(lastP.current);
  };
  const lastP = useRef(0);

  useLayoutEffect(() => {
    measure();
    const ro = () => measure();
    window.addEventListener("resize", ro);
    document.fonts?.ready.then(measure);
    return () => window.removeEventListener("resize", ro);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portrait]);

  useEffect(() => {
    if (reduced) return;
    let target = 0;
    let cur = -1;
    let raf = 0;
    let isLive = false;
    let lastT = 0;

    apply.current = (p: number) => {
      lastP.current = p;
      const z = zoom.current;
      const o = overlay.current;
      if (!z || !o) return;
      const { lnS, ox, oy } = geo.current;
      const pz = clamp(p / 0.82);
      const s = Math.exp(lnS * pz);
      z.style.transformOrigin = `${ox}px ${oy}px`;
      z.style.transform = `scale(${s.toFixed(4)})`;
      z.style.setProperty("--t1", smooth(0.42, 0.68, pz).toFixed(3));
      z.style.setProperty("--t2", smooth(0.68, 0.88, pz).toFixed(3));
      o.style.opacity = String(1 - smooth(0.84, 1, p));
      o.style.visibility = p >= 1 ? "hidden" : "visible";
      if (amb.current) amb.current.style.transform = `scale(${(1 + 0.35 * p).toFixed(3)})`;
      if (hint.current) hint.current.style.opacity = String(1 - smooth(0, 0.08, p));
      const l = p > 0.86;
      if (l !== isLive) {
        isLive = l;
        setLive(l);
      }
    };

    const range = () => Math.max(1, (spacer.current?.offsetHeight ?? window.innerHeight * 3) * RANGE);
    const tick = (now: number) => {
      raf = 0;
      const dt = Math.min(100, now - (lastT || now - 16));
      lastT = now;
      cur += (target - cur) * (1 - Math.exp(-dt / 85)); // time-based easing: same feel at any frame rate
      if (Math.abs(target - cur) < 0.0005) cur = target;
      apply.current(cur);
      if (cur !== target) raf = requestAnimationFrame(tick);
    };
    const onScroll = () => {
      target = clamp(window.scrollY / range());
      if (!raf) {
        lastT = 0;
        raf = requestAnimationFrame(tick);
      }
    };
    target = clamp(window.scrollY / range());
    cur = target; // refresh / back: resume exactly where the scroll position is
    apply.current(cur);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [reduced]);

  const titleBlock = (
    <div ref={block} className="title-block" aria-hidden="true">
      <Title lines={lines} leadOrigin={!reduced} />
    </div>
  );

  if (reduced) {
    // No pinning, no zoom: the title screen is a normal section above the Welcome page.
    return (
      <>
        <section className="opening-static" aria-label="BatteryLens">
          <div className="welcome-bg" aria-hidden="true">
            <span className="w-blob w-blob-a" />
            <span className="w-grid" />
            <span className="w-vignette" />
          </div>
          <p className="sr-only">BatteryLens</p>
          <div className="title-zoom">{titleBlock}</div>
        </section>
        {children(true)}
      </>
    );
  }

  return (
    <div className="opening">
      <div className="opening-stage">
        <div className="welcome-gate" data-on={live ? "true" : "false"} inert={!live}>
          {children(live)}
        </div>
        <div ref={overlay} className="opening-overlay">
          <div ref={amb} className="welcome-bg" aria-hidden="true">
            <span className="w-blob w-blob-a" />
            <span className="w-blob w-blob-b" />
            <span className="w-ray w-ray-a" />
            <span className="w-ray w-ray-b" />
            <span className="w-grid" />
            <span className="w-vignette" />
          </div>
          <p className="sr-only">BatteryLens: EV battery health and buyer intelligence</p>
          <p className="opening-tag eyebrow" aria-hidden="true">EV battery health &amp; buyer intelligence</p>
          <div ref={zoom} className="title-zoom">
            {titleBlock}
          </div>
          <button
            ref={hint}
            type="button"
            className="opening-hint"
            onClick={() => window.scrollTo({ top: (spacer.current?.offsetHeight ?? 0) * RANGE, behavior: "smooth" })}
            aria-label="Scroll down to enter BatteryLens"
          >
            <span className="eyebrow">Scroll</span>
            <span className="opening-hint-line" />
          </button>
        </div>
      </div>
      <div ref={spacer} className="opening-spacer" style={{ height: `${SPACER_SVH}svh` }} aria-hidden="true" />
    </div>
  );
}
