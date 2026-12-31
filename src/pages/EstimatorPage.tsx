import React from "react";
import {
  Activity,
  ArrowUpRight,
  FileText,
  Gauge,
  ImagePlus,
  RotateCcw,
  Sparkles,
  SlidersHorizontal,
  Thermometer,
  Upload,
  Zap,
} from "lucide-react";
import { BuyerInputs, FEATURE_LABELS, MODEL_BUNDLE, OPTIONAL_FEATURES } from "../lib/batteryEngine";
import { DEFAULT_PRESET, PRESETS } from "../lib/presets";
import type { EstimatorState } from "../hooks/useEstimator";
import { Chip, Field, Notice, PageHero, Panel, PanelHeader, SliderField, Switch } from "../components/ui";
import { BatteryGauge, RangeBars, RingGauge, sohTone } from "../components/BatteryViz";
import { CountUp, Marquee, Reveal, useInView } from "../components/fx";
import { PdfButton } from "../components/Shell";
import { GaragePicker, SaveActions, SaveListingButton } from "../components/AccountActions";

/** Render-prop wrapper that tells charts when they have scrolled into view. */
function Seen({ children, className = "" }: { children: (seen: boolean) => React.ReactNode; className?: string }) {
  const [ref, seen] = useInView<HTMLDivElement>(0.15);
  return (
    <div ref={ref} className={className}>
      {children(seen)}
    </div>
  );
}

export default function EstimatorPage({ s }: { s: EstimatorState }) {
  const { inputs, setInputs, knownMask, setKnownMask, conditions, setConditions, evaluation } = s;
  const tone = sohTone(evaluation.sohPointPct);
  const gap = evaluation.rangeGapKm;
  const shortfall = gap !== null && gap > 0;
  const ds = MODEL_BUNDLE.dataset_stats;
  const folds = MODEL_BUNDLE.comparison.main_gbrt.group_cv_folds;

  return (
    <main id="main">
      <PageHero
        eyebrow="01 / Battery Estimator"
        title="Used-EV *battery* health & real-world range"
        stats={[
          { label: "NASA PCoE cells", value: ds.n_batteries },
          { label: "Cleaned discharge cycles", value: ds.clean_rows },
          { label: "Leave-one-battery-out folds", value: folds },
          { label: "Buyer-visible inputs", value: OPTIONAL_FEATURES.length },
        ]}
      >
        Trained on {ds.n_batteries} NASA PCoE cells · {ds.clean_rows.toLocaleString()} cleaned discharge cycles ·
        Leave-One-Battery-Out conformal uncertainty.
      </PageHero>

      <Marquee
        items={[
          `${ds.n_batteries} NASA PCoE cells`,
          `${ds.clean_rows.toLocaleString()} cleaned discharge cycles`,
          "XGBoost SoH model",
          `${folds}-fold leave-one-battery-out CV`,
          "Conformal 80% and 90% bands",
          "Shapley attribution",
          `${OPTIONAL_FEATURES.length} buyer-visible inputs`,
          "Fixed seed 42",
        ]}
      />

      <div className="mx-auto max-w-[1440px] px-4 pb-14 pt-10 sm:px-6">
        {/* Vehicle preset selector */}
        <Reveal className="mb-8">
          <div role="group" aria-label="Vehicle presets">
            <p className="eyebrow mb-3">Vehicle preset</p>
            <div className="stagger grid grid-cols-1 gap-4 md:grid-cols-3">
              {Object.entries(PRESETS).map(([name, p], i) => {
                const active = s.presetName === name;
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => s.applyPreset(name)}
                    aria-pressed={active}
                    data-glow
                    data-tilt
                    className={`panel tilt hd-row group p-5 text-left ${active ? "!border-neon bg-raised" : ""}`}
                  >
                    <div className="pz flex items-center justify-between">
                      <span className="eyebrow">
                        {String(i + 1).padStart(2, "0")} / {p.tag}
                      </span>
                      <span
                        className={`flex h-7 w-7 items-center justify-center rounded-[3px] border transition-all duration-300 ${
                          active
                            ? "border-neon bg-neon text-black"
                            : "border-line-strong text-ink-2 group-hover:border-neon group-hover:bg-neon/10 group-hover:text-neon"
                        }`}
                      >
                        <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                      </span>
                    </div>
                    <p className="pz pz-deep mt-3 font-display text-xl font-semibold leading-tight tracking-wide text-ink transition-colors group-hover:text-neon">
                      {name}
                    </p>
                    <p className="mt-1 text-xs text-ink-2">{p.blurb}</p>
                    {/* revealed on hover: the preset's actual input snapshot */}
                    <div className="hd-detail">
                      <div>
                        <p className="num mt-3 border-t border-line pt-3 text-[11px] text-ink-3">
                          {p.inputs.vehicle_age_years} yr · {p.inputs.odometer_km.toLocaleString()} km · {p.inputs.rated_capacity_kwh} kWh ·{" "}
                          {Math.round(p.inputs.dc_fast_charge_share * 100)}% DC
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </Reveal>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[380px_1fr]">
          {/* ============ LEFT: inputs ============ */}
          <aside className="space-y-6">
            <GaragePicker s={s} />
            <Reveal>
              <Panel className="p-5">
                <button
                  type="button"
                  onClick={() => s.setImportOpen(!s.importOpen)}
                  aria-expanded={s.importOpen}
                  className="group flex w-full items-center justify-between text-left"
                >
                  <span className="flex items-center gap-3 text-neon">
                    <FileText className="h-4 w-4 transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110" />
                    <span className="panel-title !text-ink">Listing photo or text import</span>
                  </span>
                  <span className="num text-[11px] uppercase tracking-widest text-neon-2">{s.importOpen ? "Hide" : "Open"}</span>
                </button>

                <div className={`expand ${s.importOpen ? "open" : ""}`}>
                  <div>
                    <div className="space-y-3 border-t border-line pt-4 mt-4">
                      <label htmlFor="listing-text" className="sr-only">
                        Listing description
                      </label>
                      <div className="field-wrap">
                        <textarea
                          id="listing-text"
                          rows={4}
                          value={s.listingText}
                          onChange={(e) => s.setListingText(e.target.value)}
                          placeholder="Paste listing description..."
                          className="field-input"
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <label className="btn btn-ghost cursor-pointer !py-1.5 !text-[13px]">
                          <Upload className="h-3.5 w-3.5" />
                          Upload photo
                          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={s.handleUploadPhoto} className="sr-only" />
                        </label>
                        <button type="button" onClick={s.handleLoadSyntheticPhoto} className="btn btn-ghost !py-1.5 !text-[13px]">
                          <ImagePlus className="h-3.5 w-3.5" />
                          Synthetic sample
                        </button>
                      </div>

                      {s.photoDataUrl && (
                        <img src={s.photoDataUrl} alt="EV dashboard sample" className="fade-swap w-full rounded-[4px] border border-line object-cover" />
                      )}

                      <button type="button" disabled={s.extracting} onClick={s.handleExtractListing} className="btn btn-primary w-full">
                        {s.extracting && <span className="spinner" />}
                        {s.extracting ? "Extracting..." : "Extract fields into form"}
                      </button>

                      <SaveListingButton s={s} />

                      {s.extractNotice && <p key={s.extractNotice} className="fade-swap text-xs leading-relaxed text-ink-2">{s.extractNotice}</p>}

                      {s.followups.length > 0 && (
                        <div className="border-t border-line pt-3">
                          <p className="eyebrow mb-2">Follow-ups for missing fields</p>
                          <ul className="space-y-1.5 text-xs text-ink-2">
                            {s.followups.slice(0, 4).map((q) => (
                              <li key={q} className="flex gap-2">
                                <span className="text-neon">›</span>
                                {q}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </Panel>
            </Reveal>

            <Reveal delay={80}>
              <Panel className="p-5">
                <PanelHeader
                  eyebrow="Inputs"
                  title="Vehicle specifications"
                  right={
                    <button
                      type="button"
                      onClick={() => s.applyPreset(DEFAULT_PRESET)}
                      className="group num inline-flex items-center gap-1.5 text-[11px] uppercase tracking-widest text-ink-2 transition-colors hover:text-neon"
                    >
                      <RotateCcw className="h-3 w-3 transition-transform duration-500 group-hover:-rotate-180" />
                      Reset
                    </button>
                  }
                />
                <div className="space-y-4">
                  <Field label="Vehicle age (years)" htmlFor="age">
                    <input id="age" type="number" min={0.1} max={20} step={0.5} value={inputs.vehicle_age_years}
                      onChange={(e) => setInputs({ ...inputs, vehicle_age_years: Number(e.target.value) || 0.5 })} className="field-input" />
                  </Field>
                  <Field label="Odometer (km)" htmlFor="odo">
                    <input id="odo" type="number" min={0} max={500000} step={1000} value={inputs.odometer_km}
                      onChange={(e) => setInputs({ ...inputs, odometer_km: Number(e.target.value) || 0 })} className="field-input" />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Capacity (kWh)" htmlFor="cap" hint="Range scaling only · inactive in SoH ML">
                      <input id="cap" type="number" min={15} max={200} step={1} value={inputs.rated_capacity_kwh}
                        onChange={(e) => setInputs({ ...inputs, rated_capacity_kwh: Math.max(15, Number(e.target.value) || 60) })} className="field-input" />
                    </Field>
                    <Field label={<>Chemistry <span className="text-ink-3">(inactive)</span></>} htmlFor="chem" hint="Excluded from SoH model (NCA/LCO lab data)">
                      <select id="chem" value={inputs.chemistry}
                        onChange={(e) => setInputs({ ...inputs, chemistry: e.target.value as BuyerInputs["chemistry"] })} className="field-input">
                        <option value="NCA/LCO">NCA/LCO</option>
                        <option value="NMC">NMC</option>
                        <option value="LFP">LFP</option>
                      </select>
                    </Field>
                  </div>
                  <Field label="Dashboard-claimed range (km, blank if unknown)" htmlFor="dash">
                    <input id="dash" type="number" min={0} max={1000} step={5} value={inputs.dashboard_claimed_km ?? ""}
                      onChange={(e) => { const raw = e.target.value; setInputs({ ...inputs, dashboard_claimed_km: raw === "" ? null : Number(raw) }); }} className="field-input" />
                  </Field>
                </div>
              </Panel>
            </Reveal>

            <Reveal delay={120}>
              <Panel className="p-5">
                <PanelHeader eyebrow="Uncertainty" title="Known seller information" />
                <p className="-mt-2 mb-3 text-xs leading-relaxed text-ink-2">Switch off unknown items to see how missing history widens the SoH band.</p>
                <ul className="space-y-1">
                  {OPTIONAL_FEATURES.map((feat) => (
                    <li key={feat} className="flex items-center justify-between gap-3 rounded-[4px] px-2 py-2 transition-all duration-300 hover:bg-bg-2 hover:pl-3">
                      <span className="text-[13px] font-medium text-ink">{FEATURE_LABELS[feat]}</span>
                      <Switch label={`${FEATURE_LABELS[feat]} is known`} checked={knownMask[feat]} onChange={(v) => setKnownMask({ ...knownMask, [feat]: v })} />
                    </li>
                  ))}
                </ul>
              </Panel>
            </Reveal>
          </aside>

          {/* ============ RIGHT: results ============ */}
          <div className="min-w-0 space-y-6">
            <Reveal>
              <Panel ticks className="p-5 sm:p-7">
                <div className="grid grid-cols-1 items-center gap-8 md:grid-cols-[250px_1fr]">
                  <RingGauge soh={evaluation.sohPointPct} low={evaluation.sohLowPct} high={evaluation.sohHighPct} />
                  <div>
                    <p className="eyebrow">Estimated battery SoH</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Chip tone={tone.label === "Healthy" ? "neon" : tone.label === "Aging" ? "warn" : "danger"}>{tone.label}</Chip>
                      <Chip>{evaluation.knownCount}/{evaluation.activeFeatureCount} inputs known</Chip>
                    </div>
                    <p className="num mt-3 text-xs text-ink-2">80% band {evaluation.sohLowPct.toFixed(1)}%–{evaluation.sohHighPct.toFixed(1)}%</p>
                    <p className="num mt-0.5 mb-6 text-[11px] text-ink-3">90% band {evaluation.sohLow90Pct.toFixed(1)}%–{evaluation.sohHigh90Pct.toFixed(1)}%</p>
                    <BatteryGauge soh={evaluation.sohPointPct} low={evaluation.sohLowPct} high={evaluation.sohHighPct} />
                  </div>
                </div>
              </Panel>
            </Reveal>

            <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Reveal delay={0}>
                <Panel className="group h-full p-4" lift tilt>
                  <p className="eyebrow flex items-center gap-1.5"><Gauge className="h-3.5 w-3.5 transition-transform duration-500 group-hover:rotate-45" /> Realistic range</p>
                  <p className="pz pz-deep num mt-2 text-3xl font-semibold text-neon">
                    <CountUp value={evaluation.rangePointKm} decimals={0} />
                    <span className="ml-1 text-sm text-ink-3">km</span>
                  </p>
                  <p className="num mt-1 text-xs text-ink-2">Band {evaluation.rangeLowKm.toFixed(0)}–{evaluation.rangeHighKm.toFixed(0)} km</p>
                </Panel>
              </Reveal>
              <Reveal delay={90}>
                <Panel className="group h-full p-4" lift tilt>
                  <p className="eyebrow flex items-center gap-1.5"><Zap className="h-3.5 w-3.5 transition-transform duration-300 group-hover:scale-125 group-hover:text-neon" /> Adjusted consumption</p>
                  <p className="pz pz-deep num mt-2 text-3xl font-semibold text-ink">
                    <CountUp value={evaluation.consumptionKwhPerKm * 1000} decimals={0} />
                    <span className="ml-1 text-sm text-ink-3">Wh/km</span>
                  </p>
                  <p className="num mt-1 text-xs text-ink-2">Usable energy {evaluation.usableKwhPoint.toFixed(1)} kWh</p>
                </Panel>
              </Reveal>
              <Reveal delay={180}>
                <Panel className="group h-full p-4" lift tilt>
                  <p className="eyebrow flex items-center gap-1.5"><Activity className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-1" /> Range reality gap</p>
                  <p className={`num mt-2 text-3xl font-semibold ${gap === null ? "text-ink-2" : shortfall ? "text-warn" : "text-neon"}`}>
                    {gap !== null ? (
                      <>
                        {gap >= 0 ? "-" : "+"}
                        <CountUp value={Math.abs(gap)} decimals={0} />
                        <span className="ml-1 text-sm text-ink-3">km</span>
                      </>
                    ) : (
                      "N/A"
                    )}
                  </p>
                  <p className="num mt-1 text-xs text-ink-2">
                    {evaluation.dashboardClaimedKm !== null && evaluation.rangeGapPct !== null
                      ? `Claimed ${evaluation.dashboardClaimedKm.toFixed(0)} km (${evaluation.rangeGapPct >= 0 ? "-" : "+"}${Math.abs(evaluation.rangeGapPct).toFixed(1)}%)`
                      : "Enter dashboard km in form"}
                  </p>
                </Panel>
              </Reveal>
            </section>

            {evaluation.dashboardClaimedKm !== null && gap !== null && (
              <Reveal>
                <Notice tone={shortfall ? "warn" : "neon"} title={shortfall ? "Range shortfall warning:" : "Realistic match:"}>
                  Dashboard claims <span className="num font-semibold">{evaluation.dashboardClaimedKm.toFixed(0)} km</span>, realistic is{" "}
                  <span className="num font-semibold">{evaluation.rangePointKm.toFixed(0)} km</span> (
                  <span className="num">{evaluation.rangeLowKm.toFixed(0)}–{evaluation.rangeHighKm.toFixed(0)} km</span>) at {conditions.driving_temp_c}°C,{" "}
                  {conditions.speed_kmh} km/h, HVAC {conditions.ac_on ? "ON" : "OFF"}.
                </Notice>
              </Reveal>
            )}

            <Reveal>
              <Panel className="p-5">
                <PanelHeader icon={<SlidersHorizontal className="h-4 w-4" />} eyebrow="Controls" title="What-if conditions & charging habits" />
                <div className="grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-3">
                  <SliderField id="s-home" label="Home climate temp" valueLabel={`${inputs.avg_climate_temp_c}°C`} min={-5} max={45} step={1} value={inputs.avg_climate_temp_c} onChange={(v) => setInputs({ ...inputs, avg_climate_temp_c: v })} />
                  <SliderField id="s-dc" label="DC fast-charge share" valueLabel={`${Math.round(inputs.dc_fast_charge_share * 100)}%`} min={0} max={1} step={0.05} value={inputs.dc_fast_charge_share} onChange={(v) => setInputs({ ...inputs, dc_fast_charge_share: v })} />
                  <SliderField id="s-100" label="Charged to 100% freq" valueLabel={`${Math.round(inputs.pct_charges_to_100 * 100)}%`} min={0} max={1} step={0.05} value={inputs.pct_charges_to_100} onChange={(v) => setInputs({ ...inputs, pct_charges_to_100: v })} />
                  <SliderField id="s-trip" label="Trip ambient temp" valueLabel={`${conditions.driving_temp_c}°C`} min={-15} max={45} step={1} value={conditions.driving_temp_c} onChange={(v) => setConditions({ ...conditions, driving_temp_c: v })} />
                  <SliderField id="s-speed" label="Average driving speed" valueLabel={`${conditions.speed_kmh} km/h`} min={25} max={135} step={5} value={conditions.speed_kmh} onChange={(v) => setConditions({ ...conditions, speed_kmh: v })} />
                  <div className="group flex items-center justify-between gap-3 rounded-[4px] border border-line bg-bg-2 px-3 py-2 transition-colors hover:border-neon/40">
                    <span className="flex items-center gap-2 text-xs font-medium text-ink-2">
                      <Thermometer className="h-3.5 w-3.5 text-neon-2 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:scale-110" />
                      Cabin AC / heating
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="num text-[11px] text-ink-2">{conditions.ac_on ? `+${evaluation.climateLoadKw.toFixed(1)} kW` : "OFF"}</span>
                      <Switch label="Cabin AC or heating" checked={conditions.ac_on} onChange={(v) => setConditions({ ...conditions, ac_on: v })} />
                    </div>
                  </div>
                </div>
              </Panel>
            </Reveal>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
              <div className="space-y-6">
                <Reveal>
                  <Panel className="p-5">
                    <PanelHeader eyebrow="Range" title="Dashboard claim vs. realistic range" />
                    <RangeBars claimedKm={evaluation.dashboardClaimedKm} pointKm={evaluation.rangePointKm} lowKm={evaluation.rangeLowKm} highKm={evaluation.rangeHighKm} />
                  </Panel>
                </Reveal>

                <Reveal delay={80}>
                  <Panel className="p-5">
                    <PanelHeader eyebrow="Uncertainty" title="Shrinking uncertainty as inputs become known" />
                    <p className="-mt-2 mb-4 text-xs text-ink-2">Computed directly from the trained CQR model over missing-input distributions.</p>
                    <Seen>
                      {(seen) => (
                        <div className="hover-dim space-y-4">
                          {evaluation.shrinkingProgression.map((step, i) => (
                            <div key={step.step} className="hd-row" tabIndex={0} data-tip={`${step.step}: ${step.sohPointPct.toFixed(1)}% (${step.sohLowPct.toFixed(1)}–${step.sohHighPct.toFixed(1)}%), ${step.nKnown}/${evaluation.activeFeatureCount} inputs known`}>
                              <div className="mb-1.5 flex flex-wrap justify-between gap-x-3 text-xs">
                                <span className="font-medium text-ink">{step.step}</span>
                                <span className="num text-ink-2">
                                  {step.sohLowPct.toFixed(1)}%–{step.sohHighPct.toFixed(1)}% · width {step.bandWidthPct.toFixed(1)}%
                                </span>
                              </div>
                              <div className="relative h-3.5 w-full rounded-[2px] bg-bg-2">
                                <div
                                  className="bar-grow absolute top-0 h-3.5 rounded-[2px] bg-neon-2/70"
                                  style={{ left: `${Math.max(0, step.sohLowPct)}%`, width: seen ? `${Math.max(2, step.sohHighPct - step.sohLowPct)}%` : "0%", ["--d" as string]: `${i * 120}ms` }}
                                />
                                <div className="bar-grow absolute -top-0.5 h-[18px] w-0.5 bg-ink" style={{ left: `${step.sohPointPct}%`, opacity: seen ? 1 : 0, ["--d" as string]: `${i * 120 + 300}ms` }} />
                              </div>
                              <div className="hd-detail">
                                <div>
                                  <p className="num pt-1.5 text-[11px] text-ink-3">Point estimate {step.sohPointPct.toFixed(1)}% with {step.nKnown}/{evaluation.activeFeatureCount} inputs known.</p>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </Seen>
                  </Panel>
                </Reveal>
              </div>

              <Reveal delay={60}>
                <Panel className="h-full p-5">
                  <PanelHeader
                    eyebrow="Explainability"
                    title="What drove this SoH estimate"
                    right={<span className="num text-xs text-ink-2">Base {evaluation.shapBasePct.toFixed(1)}% → {evaluation.sohPointPct.toFixed(1)}%</span>}
                  />
                  <p className="-mt-2 mb-4 text-xs text-ink-3">Shapley attribution, percentage points of SoH</p>
                  <Seen>
                    {(seen) => {
                      const maxAbs = Math.max(1.0, ...evaluation.shapContributions.map((c) => c.absShap));
                      return (
                        <div className="hover-dim space-y-4">
                          {evaluation.shapContributions.map((c, i) => {
                            const w = Math.min(48, (c.absShap / maxAbs) * 48);
                            const isPos = c.shapPct >= 0;
                            return (
                              <div key={c.feature} className="hd-row" tabIndex={0} data-tip={`${c.label} (${c.valueDisplay}): ${isPos ? "+" : ""}${c.shapPct.toFixed(2)} pts SoH vs ${evaluation.shapBasePct.toFixed(1)}% baseline`}>
                                <div className="mb-1.5 flex items-baseline justify-between gap-3 text-xs">
                                  <span className="font-medium text-ink">
                                    {c.label} <span className="num text-ink-3">({c.valueDisplay})</span>
                                  </span>
                                  <span className={`num shrink-0 font-semibold ${isPos ? "text-neon" : "text-danger"}`}>
                                    {isPos ? "+" : ""}{c.shapPct.toFixed(2)}%
                                  </span>
                                </div>
                                <div className="relative h-3 w-full rounded-[2px] bg-bg-2">
                                  <div className="absolute left-1/2 top-[-2px] h-4 w-px bg-line-strong" />
                                  <div
                                    className={`bar-grow absolute top-0 h-3 rounded-[2px] ${isPos ? "bg-neon" : "bg-danger"}`}
                                    style={{ left: isPos ? "50%" : `${50 - (seen ? w : 0)}%`, width: `${seen ? w : 0}%`, ["--d" as string]: `${i * 110}ms` }}
                                  />
                                </div>
                                <div className="hd-detail">
                                  <div>
                                    <p className="num pt-1.5 text-[11px] text-ink-3">
                                      Moves SoH {isPos ? "up" : "down"} by {c.absShap.toFixed(2)} points versus the {evaluation.shapBasePct.toFixed(1)}% baseline.
                                    </p>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    }}
                  </Seen>
                  <p className="mt-5 border-t border-line pt-3 text-xs leading-relaxed text-ink-3">
                    Excluded dead inputs (0.00% SoH ML impact): <span className="font-medium text-ink-2">Rated capacity</span> (used only to scale
                    SoH% into usable kWh for range) and <span className="font-medium text-ink-2">Battery chemistry</span> (constant NCA/LCO in NASA PCoE dataset).
                  </p>
                </Panel>
              </Reveal>
            </div>

            <Reveal>
              <Panel ticks className="p-5 sm:p-6">
                <PanelHeader
                  icon={<Sparkles className="h-4 w-4" />}
                  eyebrow="AI buyer summary"
                  title="Buyer report & seller checklist"
                  right={
                    <div className="flex flex-wrap gap-2">
                      <button type="button" disabled={s.narrativeLoading} onClick={s.handleGenerateGeminiReport} className="btn btn-ghost">
                        {s.narrativeLoading && <span className="spinner" />}
                        {s.narrativeLoading ? "Refining..." : "Refine with Gemini"}
                      </button>
                      <PdfButton onPdf={s.handleDownloadPdf} />
                    </div>
                  }
                />

                <SaveActions s={s} />

                {s.narrativeNotice && (
                  <p key={s.narrativeNotice} className="fade-swap mb-4 rounded-[4px] border border-line bg-bg-2 px-3 py-2 text-xs text-ink-2">{s.narrativeNotice}</p>
                )}

                {s.narrativeLoading ? (
                  <div className="space-y-3" aria-busy="true" aria-label="Generating buyer summary">
                    {[92, 100, 78, 96, 60].map((w, i) => (
                      <div key={i} className="shimmer h-4 rounded-[2px]" style={{ width: `${w}%` }} />
                    ))}
                  </div>
                ) : (
                  <div key={s.activeNarrative.buyer_summary} className="fade-swap grid grid-cols-1 gap-8 md:grid-cols-2">
                    <div className="space-y-3 text-sm leading-relaxed text-ink">
                      <p>{s.activeNarrative.buyer_summary}</p>
                      <p className="text-ink-2">{s.activeNarrative.range_takeaway}</p>
                    </div>
                    <div>
                      <p className="eyebrow mb-3">Questions to ask the seller</p>
                      <ol className="space-y-3 text-sm text-ink">
                        {s.activeNarrative.seller_checklist.map((item, idx) => (
                          <li key={idx} className="group flex gap-3 rounded-[4px] p-1.5 -m-1.5 transition-colors hover:bg-neon/[0.05]">
                            <span className="num flex h-5 w-5 shrink-0 items-center justify-center rounded-[3px] border border-neon/40 text-[11px] text-neon transition-all duration-300 group-hover:bg-neon group-hover:text-black">{idx + 1}</span>
                            <span className="leading-snug">{item}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>
                )}
              </Panel>
            </Reveal>
          </div>
        </div>
      </div>
    </main>
  );
}
