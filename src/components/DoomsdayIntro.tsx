import { useCallback, useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "../lib/fx";

/** Module-level on purpose: a refresh replays the intro, in-app navigation (Back from the dashboard) does not. */
export let introPlayed = false;

type Stage = 0 | 1 | 2 | 3 | 4;

/* ---------- fog: low-res canvas of drifting soft blobs, intensity driven by refs ---------- */
function Fog({ level, flood, still }: { level: React.MutableRefObject<number>; flood: React.MutableRefObject<number>; still: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const S = 0.3;
    const resize = () => {
      c.width = Math.max(2, Math.round(innerWidth * S));
      c.height = Math.max(2, Math.round(innerHeight * S));
    };
    resize();
    const spr = document.createElement("canvas");
    spr.width = spr.height = 128;
    const g = spr.getContext("2d")!;
    const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    rg.addColorStop(0, "rgba(40,255,140,0.9)");
    rg.addColorStop(0.45, "rgba(0,170,100,0.35)");
    rg.addColorStop(1, "rgba(0,120,70,0)");
    g.fillStyle = rg;
    g.fillRect(0, 0, 128, 128);
    const blobs = Array.from({ length: 16 }, (_, i) => ({
      x: (i * 0.37) % 1,
      y: (i * 0.61) % 1,
      r: 0.28 + ((i * 0.13) % 0.35),
      sp: 0.02 + ((i * 0.017) % 0.04),
      ph: i * 1.7,
    }));
    let raf = 0;
    const draw = (now: number) => {
      const t = still ? 0 : now / 1000;
      const w = c.width;
      const h = c.height;
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#020604";
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      const a = (0.025 + 0.13 * level.current) * (1 - 0.8 * flood.current);
      for (const b of blobs) {
        const x = (b.x + Math.sin(t * b.sp * 6 + b.ph) * 0.18) * w;
        const y = (b.y + Math.cos(t * b.sp * 5 + b.ph * 1.3) * 0.16) * h;
        const r = b.r * Math.max(w, h) * (0.9 + 0.35 * flood.current);
        ctx.globalAlpha = a;
        ctx.drawImage(spr, x - r, y - r, r * 2, r * 2);
      }
      ctx.globalAlpha = 1;
      if (flood.current > 0.001) {
        ctx.fillStyle = `rgba(47,224,122,${flood.current})`;
        ctx.fillRect(0, 0, w, h);
      }
      if (!still) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [level, flood, still]);
  return <canvas ref={ref} className="dd-fog" aria-hidden="true" />;
}

/* ---------- digital static: tiny noise canvas, ~12 fps, stretched ---------- */
function Static() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    c.width = 160;
    c.height = 90;
    const img = ctx.createImageData(160, 90);
    const id = window.setInterval(() => {
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const v = Math.random() * 255;
        d[i] = 0;
        d[i + 1] = v;
        d[i + 2] = v * 0.5;
        d[i + 3] = Math.random() < 0.5 ? 0 : 90;
      }
      ctx.putImageData(img, 0, 0);
    }, 85);
    return () => window.clearInterval(id);
  }, []);
  return <canvas ref={ref} className="dd-static" aria-hidden="true" />;
}

/* ---------- invented warning seals (spiked glowing ring + symbol) ---------- */
const spikes = (() => {
  const pts: string[] = [];
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const r = i % 2 ? 44 : 52;
    pts.push(`${(60 + Math.cos(a) * r).toFixed(1)},${(60 + Math.sin(a) * r).toFixed(1)}`);
  }
  return pts.join(" ");
})();
function Seal({ kind, className, style }: { kind: "warn" | "battery" | "power" | "bolt"; className: string; style?: React.CSSProperties }) {
  return (
    <svg viewBox="0 0 120 120" className={`dd-seal ${className}`} style={style} aria-hidden="true">
      <polygon points={spikes} fill="rgba(57,255,136,0.18)" stroke="#39ff88" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx="60" cy="60" r="38" fill="rgba(2,10,6,0.85)" stroke="#39ff88" strokeWidth="2" />
      <g fill="none" stroke="#c8ffe0" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
        {kind === "warn" && (
          <>
            <path d="M60 36 L84 80 H36 Z" />
            <path d="M60 52 V66" />
            <path d="M60 73 V73.5" />
          </>
        )}
        {kind === "battery" && (
          <>
            <rect x="34" y="47" width="46" height="26" rx="4" />
            <path d="M85 56 V64" />
            <path d="M41 54 V66" />
          </>
        )}
        {kind === "power" && (
          <>
            <path d="M60 36 V58" />
            <path d="M45 48 A22 22 0 1 0 75 48" />
          </>
        )}
        {kind === "bolt" && <path d="M66 34 L46 64 H60 L54 88 L76 54 H62 Z" fill="#c8ffe0" />}
      </g>
    </svg>
  );
}

/* ---------- synthesized atmosphere (no audio files, so nothing can fail to load) ----------
   Tries to start immediately. If the browser blocks audible autoplay the context stays suspended
   and the first click / key press / touch starts it. Turning it OFF is remembered for the browser session. */
// The visitor's explicit OFF choice lives for this page load only (the intro plays once per load, so that is the whole
// "session" of the intro). Every fresh load starts with the preference back at ON, and nothing ever overrides an OFF.
let userTurnedOff = false;
const readOff = () => userTurnedOff;
const writeOff = (v: boolean) => {
  userTurnedOff = v;
};

/** starting: first attempt in flight · on: audibly running · blocked: wanted (default ON) but the browser has it suspended · off: visitor turned it off */
type SoundState = "starting" | "on" | "blocked" | "off";

function useSound() {
  const ctxRef = useRef<AudioContext | null>(null);
  const master = useRef<GainNode | null>(null);
  const [state, setState] = useState<SoundState>(() => (readOff() ? "off" : "starting"));
  const dead = useRef(false);

  const teardown = useCallback(() => {
    const c = ctxRef.current;
    ctxRef.current = null;
    const m = master.current;
    master.current = null;
    if (!c) return;
    try {
      m?.gain.setTargetAtTime(0, c.currentTime, 0.15);
    } catch {
      /* ignore */
    }
    window.setTimeout(() => c.close().catch(() => {}), 700);
  }, []);

  const build = useCallback((): AudioContext | null => {
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      const c = new AC();
      const m = c.createGain();
      m.gain.value = 0;
      m.gain.setTargetAtTime(0.32, c.currentTime, 1.6); // slow fade-in, never a sudden start
      m.connect(c.destination);
      // low drone: two detuned sub oscillators + one octave up, through a slowly sweeping low-pass
      const lp = c.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 180;
      lp.connect(m);
      for (const f of [41, 41.7, 82.2]) {
        const o = c.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = f;
        const g = c.createGain();
        g.gain.value = f > 60 ? 0.04 : 0.13;
        o.connect(g).connect(lp);
        o.start();
      }
      const lfo = c.createOscillator();
      lfo.frequency.value = 0.12;
      const lg = c.createGain();
      lg.gain.value = 90;
      lfo.connect(lg).connect(lp.frequency);
      lfo.start();
      // faint air / wind bed
      const len = c.sampleRate * 3;
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const air = c.createBufferSource();
      air.buffer = buf;
      air.loop = true;
      const bp = c.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 420;
      bp.Q.value = 0.7;
      const ag = c.createGain();
      ag.gain.value = 0.018;
      air.connect(bp).connect(ag).connect(m);
      air.start();
      c.onstatechange = () => {
        if (!dead.current && ctxRef.current === c) setState(c.state === "running" ? "on" : "blocked");
      };
      ctxRef.current = c;
      master.current = m;
      return c;
    } catch {
      return null; // audio unsupported or failed: the intro carries on silently
    }
  }, []);

  const start = useCallback(async () => {
    if (dead.current) return;
    const c = ctxRef.current ?? build();
    if (!c) {
      setState("off");
      return;
    }
    try {
      // when autoplay is blocked Chrome leaves this promise pending (it neither resolves nor rejects), so don't wait on it forever
      await Promise.race([c.resume().catch(() => {}), new Promise((r) => window.setTimeout(r, 300))]);
    } catch {
      /* blocked: stays suspended until a user gesture */
    }
    if (!dead.current) setState(c.state === "running" ? "on" : "blocked");
  }, [build]);

  // 1. attempt immediately when the intro mounts (unless the visitor turned sound off earlier this session)
  useEffect(() => {
    dead.current = false;
    if (!readOff()) void start();
    return () => {
      dead.current = true;
      teardown();
    };
  }, [start, teardown]);

  // 2. if the browser blocked it, the first interaction starts it (never after an explicit OFF)
  useEffect(() => {
    if (state !== "blocked" && state !== "starting") return;
    const onGesture = (e: Event) => {
      if (readOff()) return;
      if (e.target instanceof Element && e.target.closest("[data-sound-toggle]")) return; // the toggle handles its own click
      void start();
    };
    // touch only counts as an audio-unlocking activation on touchend / pointerup, so listen to the whole family
    const evs = ["pointerdown", "pointerup", "mousedown", "click", "keydown", "touchstart", "touchend"] as const;
    evs.forEach((n) => window.addEventListener(n, onGesture, { passive: true }));
    return () => evs.forEach((n) => window.removeEventListener(n, onGesture));
  }, [state, start]);

  const toggle = useCallback(() => {
    if (state === "on") {
      writeOff(true);
      teardown();
      setState("off");
    } else {
      writeOff(false);
      void start();
    }
  }, [state, start, teardown]);

  const hit = useCallback((kind: "glitch" | "tick" | "boom" | "surge") => {
    const c = ctxRef.current;
    const m = master.current;
    if (!c || !m || c.state !== "running") return;
    const t = c.currentTime;
    const g = c.createGain();
    g.connect(m);
    if (kind === "tick") {
      const o = c.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(660, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.06, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.connect(g);
      o.start(t);
      o.stop(t + 0.2);
    } else if (kind === "boom") {
      const o = c.createOscillator();
      o.frequency.setValueAtTime(70, t);
      o.frequency.exponentialRampToValueAtTime(30, t + 1.4);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.22, t + 0.25);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
      o.connect(g);
      o.start(t);
      o.stop(t + 1.7);
    } else {
      const len = kind === "surge" ? 1.8 : 0.3;
      const buf = c.createBuffer(1, Math.floor(c.sampleRate * len), c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / d.length) * Math.PI);
      const s = c.createBufferSource();
      s.buffer = buf;
      const bp = c.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(kind === "surge" ? 300 : 1800, t);
      if (kind === "surge") bp.frequency.exponentialRampToValueAtTime(2200, t + len);
      g.gain.value = kind === "surge" ? 0.1 : 0.04;
      s.connect(bp).connect(g);
      s.start(t);
    }
  }, []);

  const stop = useCallback(() => {
    dead.current = true; // nothing may restart audio once the intro is leaving
    teardown();
  }, [teardown]);

  return { state, toggle, hit, stop };
}

const SEQ = {
  s1: 700,
  s2: 3300,
  s3: 5300,
  flood: 9300,
  fade: 11800,
  done: 13000,
};

export default function DoomsdayIntro({ onDone }: { onDone: () => void }) {
  const reduced = prefersReducedMotion();
  const [stage, setStage] = useState<Stage>(0);
  const [count, setCount] = useState(3);
  const [leaving, setLeaving] = useState(false);
  const level = useRef(0.15);
  const flood = useRef(0);
  const finished = useRef(false);
  const timers = useRef<number[]>([]);
  const sound = useSound();
  const hitRef = useRef(sound.hit);
  hitRef.current = sound.hit;
  const stopRef = useRef(sound.stop);
  stopRef.current = sound.stop;

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    timers.current.forEach((t) => window.clearTimeout(t));
    setLeaving(true);
    stopRef.current();
    window.setTimeout(() => {
      introPlayed = true;
      onDone();
    }, 650);
  }, [onDone]);

  // lock page scroll only while the intro is on screen (it always ends, and can be skipped)
  useEffect(() => {
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    const prevRestore = history.scrollRestoration;
    history.scrollRestoration = "manual";
    window.scrollTo(0, 0);
    return () => {
      html.style.overflow = prev;
      history.scrollRestoration = prevRestore;
    };
  }, []);

  useEffect(() => {
    const at = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms));
    const f = reduced ? 0.6 : 1;
    at(SEQ.s1, () => {
      level.current = 0.35;
      setStage(1);
      hitRef.current("glitch");
    });
    at(SEQ.s2, () => {
      level.current = 0.55;
      setStage(2);
      hitRef.current("glitch");
    });
    at(SEQ.s3, () => {
      level.current = 0.8;
      setStage(3);
      setCount(3);
      hitRef.current("boom");
    });
    for (let i = 1; i <= 3; i++) {
      at(SEQ.s3 + i * 1100, () => {
        setCount(3 - i);
        hitRef.current("tick");
      });
    }
    // surge: the fog floods the whole screen, then the tagline lands on it
    at(SEQ.flood, () => {
      setStage(4);
      hitRef.current("surge");
      if (reduced) return;
      const t0 = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / 650);
        flood.current = 0.92 * (1 - Math.pow(1 - k, 3));
        if (k < 1 && !finished.current) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    at(SEQ.fade * f + (reduced ? 0 : 0), () => {
      // drain the flood back to black before handing over to the title screen
      const t0 = performance.now();
      const from = flood.current;
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / 900);
        flood.current = from * (1 - k);
        level.current = 0.8 * (1 - k);
        if (k < 1 && !finished.current) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    at(SEQ.done, finish);
    return () => timers.current.forEach((t) => window.clearTimeout(t));
  }, [finish, reduced]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [finish]);

  return (
    <div className={`dd ${leaving ? "dd-leaving" : ""} ${reduced ? "dd-calm" : ""}`} data-stage={stage} role="dialog" aria-label="BatteryLens intro" aria-modal="false">
      <Fog level={level} flood={flood} still={reduced} />
      {!reduced && <Static />}
      <div className="dd-scan" aria-hidden="true" />
      <div className="dd-vignette" aria-hidden="true" />
      <div className="dd-flicker" aria-hidden="true" />

      <p className="sr-only" aria-live="polite">
        {stage === 1 && "Warning: system collapse detected."}
        {stage === 2 && "Energy reserves critical."}
        {stage === 3 && "BatteryLens system initializing."}
        {stage === 4 && "The future needs power."}
      </p>

      <div className="dd-stage">
        {stage === 1 && (
          <div className="dd-block" key="s1">
            <Seal kind="warn" className="dd-seal-main dd-pop" />
            <p className="dd-kicker">WARNING:</p>
            <h2 className="dd-title dd-glitch" data-text="SYSTEM COLLAPSE DETECTED">SYSTEM COLLAPSE DETECTED</h2>
          </div>
        )}
        {stage === 2 && (
          <div className="dd-block" key="s2">
            <Seal kind="battery" className="dd-seal-main dd-pop" />
            <h2 className="dd-title dd-glitch" data-text="ENERGY RESERVES CRITICAL">ENERGY RESERVES CRITICAL</h2>
            <div className="dd-drain" aria-hidden="true">
              <span />
            </div>
            <p className="dd-kicker dd-kicker-sm">CHARGE 03% · NO RESERVE</p>
          </div>
        )}
        {stage === 3 && (
          <div className="dd-block dd-block-count" key="s3">
            <Seal kind="warn" className="dd-seal-orbit dd-pop" style={{ left: "-6%", top: "-34%" }} />
            <Seal kind="bolt" className="dd-seal-orbit dd-pop" style={{ right: "-4%", top: "-30%", animationDelay: "120ms" }} />
            <Seal kind="power" className="dd-seal-orbit dd-pop" style={{ left: "-2%", bottom: "-38%", animationDelay: "240ms" }} />
            <Seal kind="battery" className="dd-seal-orbit dd-pop" style={{ right: "0%", bottom: "-34%", animationDelay: "360ms" }} />
            <div className="dd-cloud">
              <h2 className="dd-title dd-title-sm dd-glitch" data-text="BATTERYLENS SYSTEM INITIALIZING...">BATTERYLENS SYSTEM INITIALIZING...</h2>
              <p className={`dd-count ${count === 0 ? "dd-count-zero" : ""}`} key={count} aria-hidden="true">
                00:00:0{count}
              </p>
            </div>
          </div>
        )}
        {stage === 4 && (
          <div className="dd-block" key="s4">
            <h2 className="dd-final">THE FUTURE NEEDS POWER.</h2>
          </div>
        )}
      </div>

      <div className="dd-controls">
        <button
          type="button"
          className={`dd-btn ${sound.state === "blocked" ? "dd-btn-hint" : ""}`}
          data-sound-toggle
          onClick={sound.toggle}
          aria-pressed={sound.state === "on"}
          title={sound.state === "blocked" ? "Sound is set to ON, but your browser blocks audio until you interact. Click, tap or press any key anywhere to start it." : undefined}
        >
          {sound.state === "on" ? "SOUND: ON" : sound.state === "off" ? "SOUND: OFF" : sound.state === "blocked" ? (window.matchMedia("(pointer: coarse)").matches ? "SOUND: TAP ANYWHERE" : "SOUND: CLICK ANYWHERE") : "SOUND: …"}
        </button>
        <button type="button" className="dd-btn dd-skip" onClick={finish}>
          SKIP INTRO <span aria-hidden="true">→</span>
        </button>
      </div>
    </div>
  );
}
