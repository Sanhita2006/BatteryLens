import { AlertTriangle } from "lucide-react";
import { PageHero, Panel, PanelHeader, TableShell, th } from "../components/ui";
import { Reveal } from "../components/fx";

const MAPPING: Array<[string, string, string]> = [
  ["odometer_km", "discharge_cycle_idx", "cycle_idx * 600 km (1 deep 100%-DoD ~1C lab cycle ≈ 600 km mixed EV driving)"],
  ["vehicle_age_years", "elapsed_days", "clip(elapsed_days * 18 / 365.25, 0.05, 15.0) scaling accelerated test weeks to calendar EV years"],
  ["dc_fast_charge_share", "prev_charge_max_current_a", "Causal per-battery expanding mean of charge C-rate mapped to [0, 1]"],
  ["pct_charges_to_100", "prev_charge_cv_ratio", "Causal per-battery fraction of charge time spent at ≥ 4.18 V CV top-off"],
  ["avg_climate_temp_c", "ambient_temp_c", "Direct chamber ambient temperature (4°C, 24°C, 43°C)"],
];

const FORMULA: Array<[string, string, string]> = [
  ["usable_kwh", "rated_capacity_kwh * (predicted_soh_pct / 100)", "Rated capacity scaled by the model's predicted State of Health."],
  [
    "consumption_kwh_per_km",
    "0.115 * f_temp(T) + 0.045 * (speed / 70)^2 + (0.35 + p_climate_kw(T, ac_on)) / max(speed, 15)",
    "Temperature-adjusted drivetrain term, a speed-squared term, and a fixed plus HVAC load spread over speed.",
  ],
  ["real_world_range_km", "usable_kwh / consumption_kwh_per_km", "Usable energy divided by consumption. The SoH band is pushed through the same formula to give the range band."],
];

export default function MethodologyPage() {
  return (
    <main id="main">
      <PageHero eyebrow="03 / Formula & Assumptions" title="Lab-to-buyer proxy *mapping* & range formula">
        The SoH XGBoost model uses strictly the 5 active buyer-visible EV features below and excludes lab-only signals (EIS impedance, discharge voltage
        curves) as well as dead constants (<span className="num text-ink">rated_capacity_kwh</span>, used only for range scaling, and{" "}
        <span className="num text-ink">chemistry</span>, constant NCA/LCO across NASA cells).
      </PageHero>

      <div className="mx-auto max-w-[1440px] space-y-6 px-4 pb-14 pt-10 sm:px-6">
        <Reveal>
          <Panel ticks className="p-5 sm:p-6">
            <PanelHeader eyebrow="Feature mapping" title="Active SoH inputs" />
            <TableShell>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line">
                    <th className={th}>Active SoH input</th>
                    <th className={th}>NASA lab source</th>
                    <th className={th}>Mapping formula & assumption</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-[13px]">
                  {MAPPING.map(([f, src, formula]) => (
                    <tr key={f} className="group transition-colors hover:bg-neon/[0.04]">
                      <td className="num whitespace-nowrap px-3 py-3 font-semibold text-neon">
                        <span className="inline-flex items-center gap-2">
                          <span className="h-px w-2 bg-neon/50 transition-all duration-300 group-hover:w-5 group-hover:bg-neon" />
                          {f}
                        </span>
                      </td>
                      <td className="num whitespace-nowrap px-3 py-3 text-ink-2 transition-colors group-hover:text-ink">{src}</td>
                      <td className="px-3 py-3 leading-snug text-ink">{formula}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableShell>
          </Panel>
        </Reveal>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
          <Reveal>
            <Panel className="h-full p-5">
              <PanelHeader eyebrow="Range physics" title="Real-world range formula" />
              <div className="hover-dim num space-y-2 rounded-[4px] border border-line bg-bg-2 p-3 text-[13px] leading-relaxed text-ink">
                {FORMULA.map(([name, expr, why]) => (
                  <div key={name} className="hd-row rounded-[3px] p-2 transition-colors hover:bg-neon/[0.05]" tabIndex={0}>
                    <p>
                      <span className="text-neon">{name}</span> = {expr}
                    </p>
                    <div className="hd-detail">
                      <div>
                        <p className="pt-1.5 font-sans text-xs text-ink-3">{why}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-xs leading-relaxed text-ink-3">
                The ML model only predicts SoH. Range is produced by this deterministic formula, and the SoH uncertainty band is carried through the same
                formula to give the range band. Hover a line for a plain-language reading.
              </p>
            </Panel>
          </Reveal>

          <Reveal delay={80}>
            <Panel className="h-full p-5">
              <PanelHeader eyebrow="Constraints" title="Calculation assumptions" />
              <ul className="space-y-3 text-sm leading-snug text-ink">
                {[
                  "Rated capacity scales SoH% into usable kWh only; it is not an ML input.",
                  "Chemistry is constant (NCA/LCO) in the training data, so it cannot affect SoH.",
                  "Missing inputs are imputed and widen the uncertainty band instead of being guessed silently.",
                  "Fixed random seed 42; buyer-visible inputs only.",
                ].map((t) => (
                  <li key={t} className="group flex gap-3 rounded-[3px] p-1.5 -m-1.5 transition-colors hover:bg-neon/[0.05]">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rotate-45 bg-neon transition-transform duration-300 group-hover:rotate-[225deg] group-hover:scale-125" />
                    {t}
                  </li>
                ))}
              </ul>
            </Panel>
          </Reveal>
        </div>

        <Reveal>
          <div className="flex items-start gap-3 rounded-[4px] border border-warn/40 bg-warn/[0.06] p-4 transition-colors hover:border-warn/70">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
            <p className="text-sm leading-relaxed text-ink">
              <span className="font-semibold text-warn">Important limitation: </span>
              All BatteryLens models are trained on public laboratory battery-aging datasets (NASA PCoE 18650 cells) and are not validated on real electric vehicles.
            </p>
          </div>
        </Reveal>
      </div>
    </main>
  );
}
