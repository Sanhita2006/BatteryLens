import bundle from "../src/data/modelBundle.json" with { type: "json" };
import { PRESETS } from "../src/lib/presets";

/**
 * Ground truth handed to the assistant. Everything here is either copied from the project's own sources
 * (model bundle numbers, presets, the formulas shown on the Formula & Assumptions page) or describes the UI
 * as it exists. The assistant is told to rely on this and to say so when something is not covered.
 */

type Metrics = { mae: number; rmse: number };
const b = bundle as unknown as {
  dataset_stats: { n_batteries: number; clean_rows: number; dropped_missing_cap: number };
  comparison: {
    n_train_batteries: number; n_test_batteries: number; n_train_rows: number; n_test_rows: number;
    baseline_age_odometer: { test: Metrics; train: Metrics; lobo_cv?: Metrics };
    main_gbrt: { test: Metrics; train: Metrics; group_cv: Metrics; group_cv_folds: number; all_batteries_lobo_cv: Metrics; all_batteries_lobo_folds: number };
  };
  uncertainty: { targets?: Record<string, { target_coverage: number; conformal_q_hat_pct: number; cqr_calibrated_test: { coverage: number }; raw_quantile_test: { coverage: number } }> };
};

const f1 = (n: number) => n.toFixed(2);

function validationFacts(): string {
  const c = b.comparison;
  const m = c.main_gbrt;
  const lines = [
    `Dataset: NASA PCoE lithium-ion 18650 cells, ${b.dataset_stats.n_batteries} batteries, ${b.dataset_stats.clean_rows} cleaned discharge cycles (${b.dataset_stats.dropped_missing_cap} rows dropped for missing capacity).`,
    `Split: grouped by battery (${c.n_train_batteries} train batteries / ${c.n_test_batteries} held-out test batteries; ${c.n_train_rows} train rows, ${c.n_test_rows} test rows), so no battery appears in both.`,
    `Main model (regularized XGBoost, 5 inputs): train MAE ${f1(m.train.mae)}%, held-out test MAE ${f1(m.test.mae)}% (RMSE ${f1(m.test.rmse)}%), ${m.group_cv_folds}-fold Leave-One-Battery-Out CV MAE ${f1(m.group_cv.mae)}% (RMSE ${f1(m.group_cv.rmse)}%), full ${m.all_batteries_lobo_folds}-battery LOBO CV MAE ${f1(m.all_batteries_lobo_cv.mae)}%. MAE = mean absolute error in SoH percentage points.`,
    `Baseline (Ridge on age and odometer only): train MAE ${f1(c.baseline_age_odometer.train.mae)}%, test MAE ${f1(c.baseline_age_odometer.test.mae)}%${c.baseline_age_odometer.lobo_cv ? `, LOBO CV MAE ${f1(c.baseline_age_odometer.lobo_cv.mae)}%` : ""}.`,
  ];
  for (const [label, t] of Object.entries(b.uncertainty.targets ?? {})) {
    lines.push(`Conformal ${label} interval: half-width correction ±${f1(t.conformal_q_hat_pct)} SoH points from leave-one-battery-out residuals; coverage on held-out test batteries ${(t.cqr_calibrated_test.coverage * 100).toFixed(1)}% (raw quantile model alone: ${(t.raw_quantile_test.coverage * 100).toFixed(1)}%), target ${(t.target_coverage * 100).toFixed(0)}%.`);
  }
  return lines.join("\n");
}

function presetFacts(): string {
  return Object.entries(PRESETS)
    .map(([name, p]) => `- "${name}" (${p.tag}: ${p.blurb}): age ${p.inputs.vehicle_age_years} yr, ${p.inputs.odometer_km} km, DC fast-charge share ${Math.round(p.inputs.dc_fast_charge_share * 100)}%, charged to 100% ${Math.round(p.inputs.pct_charges_to_100 * 100)}% of the time, climate ${p.inputs.avg_climate_temp_c}°C, ${p.inputs.rated_capacity_kwh} kWh, dashboard claim ${p.inputs.dashboard_claimed_km} km.`)
    .join("\n");
}

export const PAGE_GUIDES: Record<string, string> = {
  estimator: `PAGE: Battery Estimator (the main dashboard, route #/estimator).
Sections top to bottom: three vehicle preset cards (click one to load its inputs); "Listing photo or text import" (paste a listing or upload a dashboard photo, then "Extract fields into form"; Gemini or an offline parser fills the form); Inputs (vehicle age, odometer, rated capacity kWh, battery chemistry, dashboard claimed range); "Known seller information" (switches saying which of the 5 model inputs the seller actually told you; unknown ones are imputed and widen the uncertainty); "What-if conditions & charging habits" (sliders: home climate temp, DC fast-charge share, charged-to-100% frequency, trip ambient temp, average driving speed, plus a cabin AC/heating switch); results: SoH gauge and interval, "Dashboard claim vs. realistic range" (the range reality gap), "Shrinking uncertainty as inputs become known", the Explainability / SHAP panel, and "Buyer report & seller checklist" with "Refine with Gemini" and the PDF report button.`,
  validation: `PAGE: Model Validation (route #/validation).
Sections: headline stats (train batteries, held-out test batteries, test MAE, LOBO CV MAE); "Baseline Ridge vs. regularized XGBoost" (bars and a table of train / CV / test MAE and RMSE; lower is better); "Conformal coverage (80% & 90%)" (how often the true SoH fell inside the interval, raw vs calibrated, with a target tick); "Held-out test battery breakdown" (error per test battery).`,
  methodology: `PAGE: Formula & Assumptions (route #/methodology).
Sections: "Active SoH inputs" table mapping each buyer-visible input to the NASA lab signal it was derived from; the real-world range formula; "Calculation assumptions"; and the important limitation box (models trained on lab cells, not validated on real EVs).`,
  welcome: `PAGE: Welcome page (landing). It introduces BatteryLens; the LAUNCH BATTERYLENS button opens the dashboard.`,
  account: `PAGE: the optional account area (profile, EV garage, battery history, reports, saved listings). Signing in is optional; guests can use every tool.`,
  auth: `PAGE: a sign-in / sign-up page. Accounts are optional.`,
};

export function buildKnowledge(): string {
  return `
=== WHAT BATTERYLENS IS ===
BatteryLens is a used-EV battery State-of-Health (SoH) and real-world range estimator for buyers. A user enters things a buyer can see (vehicle age, odometer, climate, charging habits, rated capacity, dashboard claimed range) and gets an estimated SoH with an uncertainty interval, a realistic range with a band, an explanation of what drove the SoH estimate, and a printable one-page PDF buyer report. It is an educational estimator, NOT a certified battery inspection or diagnostic.

=== THE MODEL (facts) ===
- Only the SoH is predicted by machine learning: a regularized XGBoost / gradient-boosted tree regressor.
- It uses exactly 5 buyer-visible inputs: vehicle_age_years, odometer_km, dc_fast_charge_share (0-1), pct_charges_to_100 (0-1), avg_climate_temp_c.
- rated_capacity_kwh is NOT a model input (it only scales SoH into usable kWh for range). Chemistry is NOT a model input (constant NCA/LCO in the training data, so it cannot affect SoH).
- Training data is public laboratory data (NASA PCoE 18650 cells), mapped to EV-like proxies: odometer ≈ discharge cycles x 600 km; vehicle age = elapsed test days scaled to calendar years; DC fast-charge share from charge current; 100%-charge frequency from time spent in the constant-voltage top-off; climate from the chamber ambient temperature (4, 24 and 43 °C).
- IMPORTANT LIMITATION: models are trained on laboratory cells and are NOT validated on real electric vehicles. Treat results as a guide for questions to ask, not a verdict.
- Random seed 42; no lab-only signals (EIS impedance, voltage curves) are used.

=== RANGE FORMULA (deterministic physics, not ML) ===
usable_kwh = rated_capacity_kwh x (predicted_soh_pct / 100)
consumption_kwh_per_km = 0.115 x f_temp(T) + 0.045 x (speed/70)^2 + (0.35 + p_climate_kw(T, ac_on)) / max(speed, 15)
real_world_range_km = usable_kwh / consumption_kwh_per_km
The SoH interval is pushed through the same formula to get the range band. Trip temperature, speed and AC/heating change consumption, so range changes even when SoH does not.

=== KEY TERMS (explain these simply) ===
- State of Health (SoH): the battery's current usable capacity as a percentage of what it had when new. 80% SoH means it stores roughly 80% as much energy as new.
- Degradation: the gradual loss of capacity from age, charge cycles, heat, frequent fast charging and often sitting at 100%.
- Range Reality Gap: the difference between the dashboard/claimed range and the realistic range BatteryLens estimates for the chosen trip conditions and SoH.
- Uncertainty interval: a band that should contain the true SoH most of the time (80% and 90% levels). It widens when the seller has not told you some inputs.
- Conformal calibration: a method that adjusts the raw band using errors measured on batteries the model never saw, so the stated coverage is more honest.
- SHAP: a way to split a single prediction into contributions per input. Positive pushes SoH up, negative pushes it down, relative to a baseline average. They explain this model's estimate, not physical causes.
- LOBO CV: leave-one-battery-out cross validation, where each battery is held out in turn and predicted by a model that never saw it.
- MAE / RMSE: average error size in SoH percentage points; RMSE punishes large misses more.
- DC fast-charge share: fraction of charging done on fast DC chargers. More fast charging tends to stress the cell.
- Charged to 100% frequency: how often the car is charged to full; staying at high state of charge accelerates ageing.

=== MODEL VALIDATION NUMBERS (from the project's model bundle) ===
${validationFacts()}

=== VEHICLE PRESETS (the three cards on the estimator) ===
${presetFacts()}

=== PDF REPORT ===
The "PDF report" button (header and Buyer report panel) downloads a one-page A4 PDF with the inputs, SoH and range with intervals, the dashboard-claim comparison, a plain-language summary and a seller checklist. "Refine with Gemini" rewrites the wording only; numbers always come from the model, and a guard falls back to a template if the wording changes them. Signed-in users can also save the PDF to My Reports.

=== ACCOUNTS (optional) ===
Everything works without an account. Signed-in users get a garage (saved vehicles that prefill the form), saved analyses, saved PDFs and saved listings.
`.trim();
}
