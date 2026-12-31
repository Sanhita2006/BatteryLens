import React from "react";
import { MODEL_BUNDLE } from "../lib/batteryEngine";
import { Chip, PageHero, Panel, PanelHeader, TableShell, th, thR } from "../components/ui";
import { Reveal, useInView } from "../components/fx";

const c = MODEL_BUNDLE.comparison;

function Seen({ children, className = "" }: { children: (seen: boolean) => React.ReactNode; className?: string }) {
  const [ref, seen] = useInView<HTMLDivElement>(0.15);
  return (
    <div ref={ref} className={className}>
      {children(seen)}
    </div>
  );
}

function MaeBar({ label, value, max, accent, seen, delay }: { label: string; value: number; max: number; accent?: boolean; seen: boolean; delay: number }) {
  return (
    <div className="hd-row" tabIndex={0} data-tip={`${label}: ${value.toFixed(3)}% mean abs. error (lower is better)`}>
      <div className="mb-1 flex justify-between text-xs">
        <span className="text-ink-2">{label}</span>
        <span className={`num font-semibold ${accent ? "text-neon" : "text-ink"}`}>{value.toFixed(3)}%</span>
      </div>
      <div className="h-2.5 rounded-[2px] bg-bg-2">
        <div
          className={`bar-grow bar-hover h-2.5 origin-left rounded-[2px] ${accent ? "bg-neon" : "bg-ink-3"}`}
          style={{ width: seen ? `${Math.min(100, (value / max) * 100)}%` : "0%", ["--d" as string]: `${delay}ms` }}
        />
      </div>
    </div>
  );
}

export default function ValidationPage() {
  const base = c.baseline_age_odometer;
  const main = c.main_gbrt;
  const maxMae = Math.max(base.train.mae, base.test.mae, base.lobo_cv?.mae ?? 0, main.train.mae, main.test.mae, main.group_cv.mae);
  const maxBatt = Math.max(...main.per_test_battery.map((r) => r.mae));
  const targets =
    MODEL_BUNDLE.uncertainty.targets ??
    ({
      "80%": {
        target_coverage: MODEL_BUNDLE.uncertainty.target_coverage,
        conformal_q_hat_pct: MODEL_BUNDLE.uncertainty.conformal_q_hat_pct,
        oof_lobo_cv: MODEL_BUNDLE.uncertainty.oof_lobo_cv,
        raw_quantile_test: MODEL_BUNDLE.uncertainty.raw_quantile_test,
        cqr_calibrated_test: MODEL_BUNDLE.uncertainty.cqr_calibrated_test,
      },
    } as NonNullable<typeof MODEL_BUNDLE.uncertainty.targets>);

  return (
    <main id="main">
      <PageHero
        eyebrow="02 / Model Validation"
        title="Empirical *validation*"
        stats={[
          { label: "Train batteries", value: c.n_train_batteries },
          { label: "Held-out test batteries", value: c.n_test_batteries },
          { label: "Test MAE", value: main.test.mae, decimals: 2, suffix: "%" },
          { label: `${main.group_cv_folds}-fold LOBO CV MAE`, value: main.group_cv.mae, decimals: 2, suffix: "%" },
        ]}
      >
        Battery-grouped split plus Leave-One-Battery-Out CV. Dataset: {MODEL_BUNDLE.dataset_stats.n_batteries} NASA PCoE batteries ·{" "}
        {MODEL_BUNDLE.dataset_stats.clean_rows.toLocaleString()} cleaned cycles ({MODEL_BUNDLE.dataset_stats.dropped_missing_cap} missing-capacity
        rows removed) · {c.n_train_rows} train cycles · {c.n_test_rows} held-out cycles on unseen batteries.
      </PageHero>

      <div className="mx-auto max-w-[1440px] space-y-6 px-4 pb-14 pt-10 sm:px-6">
        <Reveal>
          <Panel ticks className="p-5 sm:p-6">
            <PanelHeader eyebrow="Model comparison" title="Baseline Ridge vs. regularized XGBoost" />
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
              <Seen>
                {(seen) => (
                  <div className="hover-dim space-y-6">
                    <div className="space-y-3">
                      <p className="text-xs font-semibold text-ink-2">Baseline Ridge (age + odometer)</p>
                      <MaeBar label="Train MAE" value={base.train.mae} max={maxMae} seen={seen} delay={0} />
                      {base.lobo_cv && <MaeBar label="LOBO CV MAE" value={base.lobo_cv.mae} max={maxMae} seen={seen} delay={100} />}
                      <MaeBar label="Test MAE" value={base.test.mae} max={maxMae} seen={seen} delay={200} />
                    </div>
                    <div className="space-y-3">
                      <p className="text-xs font-semibold text-neon">Main XGBoost (5 active inputs)</p>
                      <MaeBar label="Train MAE" value={main.train.mae} max={maxMae} accent seen={seen} delay={300} />
                      <MaeBar label={`${main.group_cv_folds}-fold LOBO CV MAE`} value={main.group_cv.mae} max={maxMae} accent seen={seen} delay={400} />
                      <MaeBar label="Test MAE" value={main.test.mae} max={maxMae} accent seen={seen} delay={500} />
                    </div>
                  </div>
                )}
              </Seen>

              <TableShell>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line">
                      <th className={th}>Model</th>
                      <th className={thR}>Train MAE</th>
                      <th className={thR}>{main.group_cv_folds}-fold LOBO MAE</th>
                      <th className={thR}>Test MAE</th>
                      <th className={thR}>Test RMSE</th>
                    </tr>
                  </thead>
                  <tbody className="num divide-y divide-line text-[13px]">
                    <tr className="transition-colors hover:bg-bg-2">
                      <td className="px-3 py-3 font-sans text-ink">Baseline Ridge (Age + Odometer only)</td>
                      <td className="px-3 py-3 text-right">{base.train.mae.toFixed(3)}</td>
                      <td className="px-3 py-3 text-right">{base.lobo_cv ? base.lobo_cv.mae.toFixed(3) : "—"}</td>
                      <td className="px-3 py-3 text-right">{base.test.mae.toFixed(3)}</td>
                      <td className="px-3 py-3 text-right">{base.test.rmse.toFixed(3)}</td>
                    </tr>
                    <tr className="bg-neon/[0.04] transition-colors hover:bg-neon/[0.08]">
                      <td className="px-3 py-3 font-sans font-semibold text-neon">Main XGBoost (5 Active Inputs · Zero Battery Overlap)</td>
                      <td className="px-3 py-3 text-right">{main.train.mae.toFixed(3)}</td>
                      <td className="px-3 py-3 text-right font-semibold text-neon">{main.group_cv.mae.toFixed(3)}</td>
                      <td className="px-3 py-3 text-right font-semibold text-neon">{main.test.mae.toFixed(3)}</td>
                      <td className="px-3 py-3 text-right font-semibold text-neon">{main.test.rmse.toFixed(3)}</td>
                    </tr>
                  </tbody>
                </table>
                <p className="num mt-4 text-xs leading-relaxed text-ink-2">
                  {main.group_cv_folds}-Fold Train LOBO CV MAE: {main.group_cv.mae.toFixed(3)}% (RMSE {main.group_cv.rmse.toFixed(3)}%)
                  {main.all_batteries_lobo_cv && (
                    <>
                      {" · "}
                      {main.all_batteries_lobo_folds}-Battery Full LOBO CV MAE: {main.all_batteries_lobo_cv.mae.toFixed(3)}% (RMSE {main.all_batteries_lobo_cv.rmse.toFixed(3)}%)
                    </>
                  )}
                </p>
              </TableShell>
            </div>
          </Panel>
        </Reveal>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <Reveal>
            <Panel className="h-full p-5">
              <PanelHeader eyebrow="Uncertainty calibration" title="Conformal coverage (80% & 90%)" />
              <Seen className="mb-6">
                {(seen) => (
                  <div className="hover-dim space-y-5">
                    {Object.entries(targets).map(([label, t]) => (
                      <div key={label} className="hd-row" tabIndex={0} data-tip={`${label} target: calibrated ${(t.cqr_calibrated_test.coverage * 100).toFixed(1)}% vs raw ${(t.raw_quantile_test.coverage * 100).toFixed(1)}% (goal ${(t.target_coverage * 100).toFixed(0)}%)`}>
                        <p className="mb-2 flex justify-between text-xs">
                          <span className="font-medium text-ink">{label} target</span>
                          <span className="num text-ink-3">calibrated {(t.cqr_calibrated_test.coverage * 100).toFixed(1)}% · raw {(t.raw_quantile_test.coverage * 100).toFixed(1)}%</span>
                        </p>
                        <div className="relative h-4 rounded-[2px] bg-bg-2">
                          <div className="bar-grow absolute top-0 h-1.5 rounded-[1px] bg-warn/80" style={{ width: seen ? `${t.raw_quantile_test.coverage * 100}%` : "0%" }} />
                          <div className="bar-grow absolute bottom-0 h-2 rounded-[1px] bg-neon" style={{ width: seen ? `${t.cqr_calibrated_test.coverage * 100}%` : "0%", ["--d" as string]: "200ms" }} />
                          <div className="absolute -top-1 h-6 w-px bg-ink" style={{ left: `${t.target_coverage * 100}%` }} title={`Target ${label}`} />
                        </div>
                        <div className="hd-detail">
                          <div>
                            <p className="num pt-1.5 text-[11px] text-ink-3">White tick = target coverage. Amber = raw quantile model, green = conformal-calibrated.</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Seen>
              <TableShell>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line">
                      <th className={th}>Target</th>
                      <th className={th}>Method</th>
                      <th className={thR}>LOBO CV cov</th>
                      <th className={thR}>Test cov</th>
                      <th className={thR}>Mean width</th>
                    </tr>
                  </thead>
                  <tbody className="num divide-y divide-line text-xs">
                    {Object.entries(targets).map(([label, t]) => (
                      <React.Fragment key={label}>
                        <tr className="transition-colors hover:bg-bg-2">
                          <td className="px-3 py-2.5 font-semibold text-ink">{label}</td>
                          <td className="px-3 py-2.5 font-sans text-ink-2">Raw quantile</td>
                          <td className="px-3 py-2.5 text-right text-ink-3">—</td>
                          <td className="px-3 py-2.5 text-right text-warn">{(t.raw_quantile_test.coverage * 100).toFixed(1)}%</td>
                          <td className="px-3 py-2.5 text-right">{t.raw_quantile_test.mean_width_pct.toFixed(2)}%</td>
                        </tr>
                        <tr className="bg-neon/[0.04] transition-colors hover:bg-neon/[0.08]">
                          <td className="px-3 py-2.5 font-semibold text-neon">{label}</td>
                          <td className="px-3 py-2.5 font-sans font-semibold text-neon">LOBO residual (±{t.conformal_q_hat_pct.toFixed(2)}%)</td>
                          <td className="px-3 py-2.5 text-right">{t.oof_lobo_cv ? `${(t.oof_lobo_cv.coverage * 100).toFixed(1)}%` : "—"}</td>
                          <td className="px-3 py-2.5 text-right font-semibold text-neon">{(t.cqr_calibrated_test.coverage * 100).toFixed(1)}%</td>
                          <td className="px-3 py-2.5 text-right font-semibold text-neon">{t.cqr_calibrated_test.mean_width_pct.toFixed(2)}%</td>
                        </tr>
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </TableShell>
              <p className="mt-4 text-xs leading-relaxed text-ink-3">
                Calibrated on 21-fold Leave-One-Battery-Out CV residuals (disjoint from the 8 held-out test batteries), replacing single-split CQR over-coverage (99.4%–100%).
              </p>
            </Panel>
          </Reveal>

          <Reveal delay={80}>
            <Panel className="h-full p-5">
              <PanelHeader eyebrow="Battery-level validation" title="Held-out test battery breakdown" />
              <TableShell>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line">
                      <th className={th}>Battery ID</th>
                      <th className={thR}>Ambient</th>
                      <th className={thR}>Cycles</th>
                      <th className={thR}>MAE (%)</th>
                      <th className={thR}>RMSE (%)</th>
                    </tr>
                  </thead>
                  <tbody className="num divide-y divide-line text-xs">
                    {main.per_test_battery.map((row) => (
                      <tr key={row.battery_id} className="group transition-colors hover:bg-bg-2">
                        <td className="px-3 py-2.5 font-semibold text-ink">
                          <span className="inline-flex items-center gap-2">
                            <span className="h-3 w-0.5 bg-line-strong transition-all duration-300 group-hover:h-4 group-hover:bg-neon" />
                            {row.battery_id}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right">{row.ambient_temp_c}°C</td>
                        <td className="px-3 py-2.5 text-right">{row.n_cycles}</td>
                        <td className="px-3 py-2.5 text-right">
                          <span className="inline-flex items-center justify-end gap-2">
                            <span className="hidden h-1 w-14 overflow-hidden rounded-full bg-bg sm:block">
                              <span
                                className={`block h-full origin-left scale-x-0 rounded-full transition-transform duration-500 group-hover:scale-x-100 ${row.mae > 8 ? "bg-warn" : "bg-neon"}`}
                                style={{ width: `${(row.mae / maxBatt) * 100}%` }}
                              />
                            </span>
                            <Chip tone={row.mae > 8 ? "warn" : "neon"}>{row.mae.toFixed(2)}</Chip>
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right">{row.rmse.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableShell>
              <p className="mt-4 text-xs text-ink-3">Hover a row to compare its MAE against the worst held-out battery.</p>
            </Panel>
          </Reveal>
        </div>
      </div>
    </main>
  );
}
