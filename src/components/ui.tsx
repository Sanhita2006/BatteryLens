import React from "react";
import { CountUp, SplitHeading } from "./fx";

export function Panel({
  children,
  className = "",
  ticks = false,
  raised = false,
  lift = false,
  tilt = false,
  glow = true,
}: {
  children: React.ReactNode;
  className?: string;
  ticks?: boolean;
  raised?: boolean;
  lift?: boolean;
  tilt?: boolean;
  glow?: boolean;
}) {
  return (
    <section
      data-glow={glow ? "" : undefined}
      data-tilt={tilt ? "" : undefined}
      className={`panel ${ticks ? "panel-ticks" : ""} ${raised ? "panel-raised" : ""} ${lift ? "lift" : ""} ${tilt ? "tilt" : ""} ${className}`}
    >
      {children}
    </section>
  );
}

export function PanelHeader({
  icon,
  title,
  eyebrow,
  right,
}: {
  icon?: React.ReactNode;
  title: string;
  eyebrow?: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-start gap-3">
        {icon && <span className="mt-0.5 text-neon">{icon}</span>}
        <div>
          {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
          <h2 className="panel-title">{title}</h2>
        </div>
      </div>
      {right}
    </div>
  );
}

/** Page hero: animated headline, light beams + orbit that drift with the cursor, optional stat row. */
export function PageHero({
  eyebrow,
  title,
  children,
  stats,
}: {
  eyebrow: string;
  title: string;
  children?: React.ReactNode;
  stats?: Array<{ label: string; value: number; decimals?: number; suffix?: string }>;
}) {
  return (
    <header className="hero">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <span className="beam hidden sm:block" data-parallax data-depth="26" style={{ left: "52%" }} />
        <span className="beam" data-parallax data-depth="40" style={{ left: "70%", width: 90 }} />
        <span className="beam hidden md:block" data-parallax data-depth="16" style={{ left: "86%", width: 200, opacity: 0.7 }} />
        {/* Anchor: fixed box centred vertically. No parallax is applied to it, and
            it is positioned with `top`, not a transform, so nothing can offset it. */}
        <div className="orbit-anchor absolute -right-24 hidden h-[360px] w-[360px] md:block lg:right-6" style={{ top: "calc(50% - 180px)" }}>
        <svg viewBox="0 0 320 320" className="h-full w-full">
          <circle cx="160" cy="160" r="150" fill="none" stroke="#2c4034" strokeWidth="1" strokeDasharray="2 6" />
          <circle cx="160" cy="160" r="108" fill="none" stroke="#1f2d25" strokeWidth="1" />
          <circle cx="160" cy="160" r="64" fill="none" stroke="#2c4034" strokeWidth="1" strokeDasharray="1 4" />
          <g className="orbit">
            <circle cx="160" cy="10" r="4" fill="#39ff88" />
            <circle cx="268" cy="160" r="3" fill="#00d68f" />
          </g>
          <g className="orbit-rev">
            <circle cx="52" cy="160" r="3.5" fill="#39ff88" opacity="0.8" />
            <circle cx="160" cy="224" r="2.5" fill="#e8f5ec" opacity="0.7" />
          </g>
          <rect x="136" y="148" width="40" height="24" rx="3" fill="none" stroke="#39ff88" strokeWidth="1.6" opacity="0.8" />
          <rect x="177" y="154" width="4" height="12" rx="1" fill="#39ff88" opacity="0.8" />
          <rect className="batt-fill" x="140" y="152" width="20" height="16" fill="#39ff88" opacity="0.55" />
        </svg>
        </div>
      </div>

      <div className="relative mx-auto max-w-[1440px] px-4 pb-10 pt-12 sm:px-6 sm:pb-12 sm:pt-16">
        <p className="eyebrow mb-4 flex items-center gap-2">
          <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-neon" />
          {eyebrow}
        </p>
        <SplitHeading
          text={title}
          className="max-w-[18ch] font-display text-[2.6rem] font-bold uppercase leading-[0.95] tracking-wide text-ink sm:max-w-[22ch] sm:text-6xl lg:text-7xl"
        />
        {children && (
          <p className="fade-swap mt-5 max-w-3xl text-sm leading-relaxed text-ink-2 sm:text-base" style={{ animationDelay: "500ms" }}>
            {children}
          </p>
        )}
        {stats && (
          <dl className="fade-swap mt-8 flex flex-wrap gap-x-10 gap-y-5" style={{ animationDelay: "700ms" }}>
            {stats.map((s) => (
              <div key={s.label} className="group">
                <dd className="num text-3xl font-semibold text-ink transition-colors group-hover:text-neon sm:text-4xl">
                  <CountUp value={s.value} decimals={s.decimals ?? 0} format={(v) => v.toLocaleString(undefined, { minimumFractionDigits: s.decimals ?? 0, maximumFractionDigits: s.decimals ?? 0 })} />
                  {s.suffix && <span className="ml-0.5 text-lg text-neon-2">{s.suffix}</span>}
                </dd>
                <dt className="eyebrow mt-1 !text-ink-3">{s.label}</dt>
              </div>
            ))}
          </dl>
        )}
      </div>
    </header>
  );
}

export function Chip({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: "neutral" | "neon" | "warn" | "danger";
}) {
  const tones = {
    neutral: "border-line-strong text-ink-2",
    neon: "border-neon/40 text-neon bg-neon/5",
    warn: "border-warn/40 text-warn bg-warn/5",
    danger: "border-danger/40 text-danger bg-danger/5",
  } as const;
  return (
    <span className={`num inline-flex items-center gap-1.5 whitespace-nowrap rounded-[3px] border px-2 py-1 text-[11px] transition-colors ${tones[tone]}`}>
      {children}
    </span>
  );
}

export function Field({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: React.ReactNode;
  hint?: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="field">
      <label htmlFor={htmlFor} className="mb-1 block text-xs font-medium text-ink-2">
        {label}
      </label>
      <div className="field-wrap">{children}</div>
      {hint && <p className="mt-1 text-[11px] leading-snug text-ink-3">{hint}</p>}
    </div>
  );
}

export function SliderField({
  label,
  valueLabel,
  min,
  max,
  step,
  value,
  onChange,
  id,
}: {
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
  id: string;
}) {
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <div className="field group">
      <div className="flex items-baseline justify-between text-xs">
        <label htmlFor={id} className="font-medium text-ink-2 transition-colors group-hover:text-ink">
          {label}
        </label>
        <span key={valueLabel} className="num fade-swap font-semibold text-ink">
          {valueLabel}
        </span>
      </div>
      <input
        id={id}
        type="range"
        className="slider mt-1"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ ["--fill" as string]: `${fill}%` }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-5 w-9 shrink-0 rounded-full border transition-all duration-300 hover:shadow-[0_0_0_4px_rgba(57,255,136,0.1)] ${
        checked ? "border-neon bg-neon/25" : "border-line-strong bg-bg-2"
      }`}
    >
      <span
        className={`absolute top-0.5 h-3.5 w-3.5 rounded-full transition-all duration-300 [transition-timing-function:cubic-bezier(.3,1.5,.5,1)] ${
          checked ? "left-[18px] bg-neon" : "left-0.5 bg-ink-3"
        }`}
      />
    </button>
  );
}

export function Notice({
  children,
  tone = "neon",
  title,
}: {
  children: React.ReactNode;
  tone?: "neon" | "warn";
  title?: string;
}) {
  const t = tone === "warn" ? "border-warn/35 bg-warn/[0.06] text-ink" : "border-neon/30 bg-neon/[0.05] text-ink";
  const c = tone === "warn" ? "text-warn" : "text-neon";
  return (
    <div className={`rounded-[4px] border px-4 py-3 text-sm leading-relaxed ${t}`} role="status">
      {title && <span className={`mr-1 font-semibold ${c}`}>{title}</span>}
      {children}
    </div>
  );
}

export function TableShell({ children }: { children: React.ReactNode }) {
  return <div className="overflow-x-auto">{children}</div>;
}

export const th =
  "py-2.5 px-3 text-left font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-ink-3 whitespace-nowrap";
export const thR = th + " !text-right";
