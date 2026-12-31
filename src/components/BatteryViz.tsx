import React, { useEffect, useState } from "react";
import { CountUp, useInView } from "./fx";

/** SoH tier colour: healthy / aging / degraded. Semantic, shared across visuals. */
export function sohTone(soh: number): { hex: string; label: string } {
  if (soh >= 80) return { hex: "#39FF88", label: "Healthy" };
  if (soh >= 60) return { hex: "#FFB020", label: "Aging" };
  return { hex: "#FF5C5C", label: "Degraded" };
}

/**
 * Automotive 270-degree ring gauge. The arc fills when scrolled into view and tweens on every
 * input change. Value, band and ticks are rendered straight from the evaluation values.
 */
export function RingGauge({ soh, low, high }: { soh: number; low: number; high: number }) {
  const [ref, seen] = useInView<HTMLDivElement>(0.2);
  const tone = sohTone(soh);
  const v = seen ? soh : 0;
  const ARC = 0.75; // 270 degrees
  const ticks = Array.from({ length: 28 }, (_, i) => i);
  return (
    <div
      ref={ref}
      className="relative mx-auto aspect-square w-full max-w-[250px]"
      role="img"
      aria-label={`Battery state of health ${soh.toFixed(1)} percent`}
    >
      <svg viewBox="0 0 200 200" className="h-full w-full">
        <g transform="rotate(135 100 100)">
          {ticks.map((i) => {
            const a = (i / 27) * 270;
            const on = (i / 27) * 100 <= v;
            return (
              <line
                key={i}
                x1="100"
                y1="9"
                x2="100"
                y2={i % 9 === 0 ? 17 : 14}
                stroke={on ? tone.hex : "#2c4034"}
                strokeWidth={i % 9 === 0 ? 2 : 1}
                transform={`rotate(${a} 100 100)`}
                style={{ transition: `stroke 0.4s ease ${i * 14}ms` }}
              />
            );
          })}
          <circle cx="100" cy="100" r="76" fill="none" stroke="#151f19" strokeWidth="10" pathLength={100} strokeDasharray={`${ARC * 100} 100`} strokeLinecap="round" />
          {/* calibrated band */}
          <circle
            cx="100" cy="100" r="76" fill="none" stroke={tone.hex} strokeOpacity="0.28" strokeWidth="14"
            pathLength={100}
            strokeDasharray={`0 ${seen ? low * ARC : 0} ${seen ? (high - low) * ARC : 0} 200`}
            style={{ transition: "stroke-dasharray 1.1s cubic-bezier(.2,.7,.2,1)" }}
          />
          {/* value */}
          <circle
            cx="100" cy="100" r="76" fill="none" stroke={tone.hex} strokeWidth="10" strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${v * ARC} 200`}
            style={{ transition: "stroke-dasharray 1.1s cubic-bezier(.2,.7,.2,1), stroke 0.4s ease", filter: `drop-shadow(0 0 6px ${tone.hex}55)` }}
          />
        </g>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="eyebrow !text-ink-3">SoH</span>
        <span className="num text-5xl font-semibold leading-none sm:text-6xl" style={{ color: tone.hex }}>
          <CountUp value={soh} decimals={1} />
          <span className="text-xl text-ink-3">%</span>
        </span>
        <span className="num mt-1 text-[10px] uppercase tracking-widest text-ink-3">
          {low.toFixed(0)}–{high.toFixed(0)}% band
        </span>
      </div>
    </div>
  );
}

/**
 * Segmented battery pack. Cells charge up one after another, a light sweep runs across the
 * filled cells, and hovering a cell reads out the SoH range it represents.
 */
export function BatteryGauge({ soh, low, high }: { soh: number; low: number; high: number }) {
  const SEG = 20;
  const [ref, seen] = useInView<HTMLDivElement>(0.2);
  const [hover, setHover] = useState<number | null>(null);
  const tone = sohTone(soh);
  const filled = seen ? Math.round((soh / 100) * SEG) : 0;
  const loIdx = Math.floor((low / 100) * SEG);
  const hiIdx = Math.ceil((high / 100) * SEG);
  useEffect(() => setHover(null), [soh]);

  return (
    <div ref={ref}>
      <div
        role="img"
        aria-label={`Battery state of health ${soh.toFixed(1)} percent, band ${low.toFixed(1)} to ${high.toFixed(1)} percent`}
        onMouseLeave={() => setHover(null)}
      >
        <div className="flex items-stretch gap-1">
          <div className="relative flex h-16 flex-1 gap-[3px] overflow-hidden rounded-[4px] border-2 border-line-strong p-[5px] transition-colors hover:border-neon/60 sm:h-20">
            {Array.from({ length: SEG }, (_, i) => {
              const on = i < filled;
              const inBand = i >= loIdx && i < hiIdx;
              const active = hover === i;
              return (
                <div
                  key={i}
                  onMouseEnter={() => setHover(i)}
                  data-tip={`Cell ${i + 1} · ${on ? "charged" : inBand ? "inside uncertainty band" : "lost capacity"} · ${(i * 100) / SEG}–${((i + 1) * 100) / SEG}% of rated`}
                  className="flex-1 rounded-[1px] transition-all duration-500"
                  style={{
                    transitionDelay: seen ? `${i * 38}ms` : "0ms",
                    background: on ? tone.hex : inBand ? `${tone.hex}2e` : "#0f1612",
                    opacity: on ? (active ? 1 : 0.55 + 0.45 * (i / SEG)) : 1,
                    transform: active ? "scaleY(1.08)" : "none",
                    outline: inBand && !on ? `1px dashed ${tone.hex}66` : undefined,
                    outlineOffset: -1,
                  }}
                />
              );
            })}
            <span
              aria-hidden="true"
              className="sweep pointer-events-none absolute inset-y-0 left-0 w-1/3"
              style={{ background: "linear-gradient(90deg, transparent, rgba(255,255,255,.22), transparent)" }}
            />
          </div>
          <div className="my-5 w-1.5 rounded-r-sm bg-line-strong sm:my-6" />
        </div>
        <div className="relative mr-2 mt-2 h-4">
          <div className="absolute inset-x-0 top-1.5 h-px bg-line-strong" />
          <div
            className="absolute top-0.5 h-2 border-x border-b border-t-0 border-ink-2 transition-all duration-700"
            style={{ left: `${low}%`, width: `${Math.max(0.8, high - low)}%` }}
          />
        </div>
        <div className="num mt-1 flex h-4 justify-between text-[10px] text-ink-3">
          <span>0%</span>
          <span className="text-neon-2">
            {hover !== null ? `Cell ${hover + 1} · ${(hover * 100) / SEG}–${((hover + 1) * 100) / SEG}% of rated capacity` : "hover a cell"}
          </span>
          <span>100%</span>
        </div>
      </div>
    </div>
  );
}

/** Horizontal range-vs-claim comparison. Bars grow in on scroll; the conformal band sits on the realistic bar. */
export function RangeBars({
  claimedKm,
  pointKm,
  lowKm,
  highKm,
}: {
  claimedKm: number | null;
  pointKm: number;
  lowKm: number;
  highKm: number;
}) {
  const [ref, seen] = useInView<HTMLDivElement>(0.2);
  const maxKm = Math.max(claimedKm ?? 0, highKm, 100);
  const pct = (v: number) => (seen ? Math.min(100, Math.max(0, (v / maxKm) * 100)) : 0);
  return (
    <div ref={ref} className="space-y-5">
      {claimedKm !== null && (
        <div className="group">
          <div className="mb-1.5 flex justify-between text-xs">
            <span className="font-medium text-ink-2">Dashboard claimed</span>
            <span className="num font-semibold text-ink">{claimedKm.toFixed(0)} km</span>
          </div>
          <div className="h-5 w-full rounded-[3px] bg-bg-2">
            <div data-tip={`Dashboard claim: ${claimedKm.toFixed(0)} km`} className="bar-grow bar-hover h-5 rounded-[3px] bg-ink-3 origin-left" style={{ width: `${pct(claimedKm)}%` }} />
          </div>
        </div>
      )}
      <div className="group">
        <div className="mb-1.5 flex flex-wrap justify-between gap-x-3 text-xs">
          <span className="font-medium text-ink-2">Realistic estimate (calibrated band)</span>
          <span className="num font-semibold text-neon">
            {pointKm.toFixed(0)} km ({lowKm.toFixed(0)}–{highKm.toFixed(0)})
          </span>
        </div>
        <div className="relative h-5 w-full rounded-[3px] bg-bg-2">
          <div data-tip={`Realistic: ${pointKm.toFixed(0)} km (${lowKm.toFixed(0)}–${highKm.toFixed(0)} km band)`} className="bar-grow bar-hover h-5 rounded-[3px] bg-neon-2/80" style={{ width: `${pct(pointKm)}%`, ["--d" as string]: "150ms" }} />
          <div
            className="bar-grow absolute top-1/2 h-1.5 -translate-y-1/2 rounded-[1px] bg-ink"
            style={{ left: `${pct(lowKm)}%`, width: `${Math.max(seen ? 1 : 0, pct(highKm) - pct(lowKm))}%`, ["--d" as string]: "350ms" }}
          />
        </div>
        <p className="mt-1.5 text-[11px] text-ink-3">White bar = calibrated range band.</p>
      </div>
    </div>
  );
}
