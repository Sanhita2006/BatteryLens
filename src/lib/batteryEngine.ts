import rawBundle from "../data/modelBundle.json";
import { sanitizeExtractedListing, type ChemistryType } from "./genaiGuard";

export interface TreeNode {
  leaf?: number;
  f?: number;
  t?: number;
  l?: TreeNode;
  r?: TreeNode;
}

export interface GbrtModel {
  features: string[];
  loss: string;
  quantile_alpha: number;
  base_score: number;
  learning_rate: number;
  comparator?: "lt_f32" | "lte";
  trees: TreeNode[];
}

export interface UncertaintyTargetEntry {
  target_coverage: number;
  conformal_q_hat_pct: number;
  oof_lobo_cv?: { coverage: number; mean_width_pct: number; median_width_pct?: number };
  raw_quantile_test: { coverage: number; mean_width_pct: number };
  cqr_calibrated_test: { coverage: number; mean_width_pct: number };
}

export interface ModelBundle {
  source_of_truth?: string;
  dataset_stats: {
    n_batteries: number;
    raw_discharges: number;
    dropped_missing_cap: number;
    dropped_outliers: number;
    clean_rows: number;
  };
  comparison: {
    random_seed: number;
    dataset: string;
    split_policy?: string;
    cv_policy?: string;
    n_train_batteries: number;
    n_test_batteries: number;
    n_train_rows: number;
    n_test_rows: number;
    inactive_features_excluded?: Record<string, string>;
    baseline_age_odometer: {
      features: string[];
      lobo_cv?: { mae: number; rmse: number };
      train: { mae: number; rmse: number };
      test: { mae: number; rmse: number };
    };
    main_gbrt: {
      features: string[];
      group_cv_folds: number;
      group_cv: { mae: number; rmse: number };
      all_batteries_lobo_folds?: number;
      all_batteries_lobo_cv?: { mae: number; rmse: number };
      train: { mae: number; rmse: number };
      test: { mae: number; rmse: number };
      per_test_battery: Array<{
        battery_id: string;
        ambient_temp_c: number;
        n_cycles: number;
        mae: number;
        rmse: number;
      }>;
    };
  };
  uncertainty: {
    method: string;
    n_fit_batteries?: number;
    n_cal_batteries?: number;
    n_test_batteries?: number;
    target_coverage: number;
    conformal_q_hat_pct: number;
    oof_lobo_cv?: { coverage: number; mean_width_pct: number };
    raw_quantile_test: { coverage: number; mean_width_pct: number };
    cqr_calibrated_test: { coverage: number; mean_width_pct: number };
    targets?: Record<string, UncertaintyTargetEntry>;
  };
  feature_pools: Record<string, number[]>;
  background_rows: Array<Record<string, number>>;
  point_model: GbrtModel;
  q_low_model?: GbrtModel;
  q_high_model?: GbrtModel;
  conformal_q_hat: number;
  conformal_q_hat_90?: number;
}

export const MODEL_BUNDLE = rawBundle as unknown as ModelBundle;

export type NumericFeatureKey =
  | "vehicle_age_years"
  | "odometer_km"
  | "dc_fast_charge_share"
  | "pct_charges_to_100"
  | "avg_climate_temp_c";

export type OptionalFeatureKey = NumericFeatureKey;

export const FEATURE_ORDER: NumericFeatureKey[] = [
  "vehicle_age_years",
  "odometer_km",
  "dc_fast_charge_share",
  "pct_charges_to_100",
  "avg_climate_temp_c",
];

export const OPTIONAL_FEATURES: OptionalFeatureKey[] = [
  "vehicle_age_years",
  "odometer_km",
  "avg_climate_temp_c",
  "pct_charges_to_100",
  "dc_fast_charge_share",
];

export const FEATURE_LABELS: Record<string, string> = {
  vehicle_age_years: "Vehicle age (years)",
  odometer_km: "Odometer (km)",
  dc_fast_charge_share: "DC fast-charge share",
  pct_charges_to_100: "100% charge frequency",
  avg_climate_temp_c: "Average climate temp (°C)",
  rated_capacity_kwh: "Rated capacity (kWh)",
  chemistry: "Battery chemistry",
};

export interface BuyerInputs {
  vehicle_age_years: number;
  odometer_km: number;
  dc_fast_charge_share: number;
  pct_charges_to_100: number;
  avg_climate_temp_c: number;
  rated_capacity_kwh: number;
  chemistry: "NCA/LCO" | "NMC" | "LFP";
  dashboard_claimed_km: number | null;
}

export interface DrivingConditions {
  driving_temp_c: number;
  speed_kmh: number;
  ac_on: boolean;
}

export interface ShapContribution {
  feature: string;
  label: string;
  valueDisplay: string;
  shapPct: number;
  absShap: number;
}

export interface ShrinkingStep {
  step: string;
  nKnown: number;
  sohPointPct: number;
  sohLowPct: number;
  sohHighPct: number;
  bandWidthPct: number;
}

export interface WideningDriver {
  feature: OptionalFeatureKey;
  label: string;
  extraWidthPct: number;
  question: string;
}

export interface FullEvaluation {
  sohPointPct: number;
  sohLowPct: number;
  sohHighPct: number;
  sohLow90Pct: number;
  sohHigh90Pct: number;
  bandWidthPct: number;
  knownCount: number;
  activeFeatureCount: number;
  usableKwhPoint: number;
  consumptionKwhPerKm: number;
  tempFactor: number;
  climateLoadKw: number;
  rangePointKm: number;
  rangeLowKm: number;
  rangeHighKm: number;
  dashboardClaimedKm: number | null;
  rangeGapKm: number | null;
  rangeGapPct: number | null;
  shapBasePct: number;
  shapContributions: ShapContribution[];
  shrinkingProgression: ShrinkingStep[];
  wideningDrivers: WideningDriver[];
  fallbackNarrative: {
    buyer_summary: string;
    range_takeaway: string;
    seller_checklist: string[];
  };
}

export const FOLLOWUP_QUESTIONS: Record<OptionalFeatureKey, string> = {
  vehicle_age_years: "What model year was the car first registered (exact vehicle age)?",
  odometer_km: "What is the current odometer reading in kilometers?",
  avg_climate_temp_c: "Where was the vehicle primarily driven and parked (average climate temperature)?",
  pct_charges_to_100: "Did the previous owner typically cap daily charging at 80%, or regularly charge to 100%?",
  dc_fast_charge_share: "Roughly what share of charging was DC fast charging versus home AC charging?",
};

function evalTree(node: TreeNode, x: number[], comparator: "lt_f32" | "lte" = "lte"): number {
  let curr: TreeNode = node;
  while (curr.leaf === undefined) {
    const fIdx = curr.f ?? 0;
    const thresh = curr.t ?? 0;
    const goLeft =
      comparator === "lt_f32"
        ? Math.fround(x[fIdx]) < Math.fround(thresh)
        : x[fIdx] <= thresh;
    curr = goLeft ? (curr.l as TreeNode) : (curr.r as TreeNode);
  }
  return curr.leaf;
}

function predictGbrtVec(model: GbrtModel, x: number[]): number {
  const comparator = model.comparator ?? "lte";
  let sum = 0;
  for (let i = 0; i < model.trees.length; i++) {
    sum += evalTree(model.trees[i], x, comparator);
  }
  const raw = model.base_score + model.learning_rate * sum;
  return Math.max(0, Math.min(100, raw));
}

function toVec(inputs: Record<NumericFeatureKey, number>): number[] {
  return FEATURE_ORDER.map((k) => inputs[k]);
}

function predictCqr(
  vec: number[],
  qHatOverride?: number,
): { point: number; low: number; high: number } {
  const point = predictGbrtVec(MODEL_BUNDLE.point_model, vec);
  const qHat = qHatOverride ?? MODEL_BUNDLE.conformal_q_hat;
  if (qHatOverride === undefined && MODEL_BUNDLE.q_low_model && MODEL_BUNDLE.q_high_model) {
    const rawLo = predictGbrtVec(MODEL_BUNDLE.q_low_model, vec);
    const rawHi = predictGbrtVec(MODEL_BUNDLE.q_high_model, vec);
    const lo = Math.max(0, Math.min(point, Math.min(rawLo, rawHi) - qHat));
    const hi = Math.min(100, Math.max(point, Math.max(rawLo, rawHi) + qHat));
    return { point, low: lo, high: hi };
  }
  const lo = Math.max(0, point - qHat);
  const hi = Math.min(100, point + qHat);
  return { point, low: lo, high: hi };
}

function quantile(arr: number[], q: number): number {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const pos = q * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(sorted.length - 1, lo + 1);
  const frac = pos - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

// Deterministic LCG PRNG so partial-input completions never jitter on re-render
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function predictPartialInterval(
  knownValues: Record<NumericFeatureKey, number>,
  missingFeatures: OptionalFeatureKey[],
  qHatOverride?: number,
): { point: number; low: number; high: number } {
  if (missingFeatures.length === 0) {
    return predictCqr(toVec(knownValues), qHatOverride);
  }

  const pools = MODEL_BUNDLE.feature_pools;
  const imputed = { ...knownValues };
  for (const f of missingFeatures) {
    const pool = pools[f];
    imputed[f] = pool[Math.floor(pool.length / 2)];
  }
  const point = predictGbrtVec(MODEL_BUNDLE.point_model, toVec(imputed));

  const rng = makeRng(42);
  const lows: number[] = [];
  const highs: number[] = [];
  const nSamples = 32;
  for (let s = 0; s < nSamples; s++) {
    const cand = { ...knownValues };
    for (const f of missingFeatures) {
      const pool = pools[f];
      cand[f] = pool[Math.floor(rng() * pool.length)];
    }
    const res = predictCqr(toVec(cand), qHatOverride);
    lows.push(res.low);
    highs.push(res.high);
  }

  const low = Math.max(0, Math.min(point, quantile(lows, 0.1)));
  const high = Math.min(100, Math.max(point, quantile(highs, 0.9)));
  return { point, low, high };
}

// Exact interventional Shapley values over the 5 active features using empirical background
function computeShapValues(
  targetInputs: Record<NumericFeatureKey, number>,
  knownMask: Record<OptionalFeatureKey, boolean>,
): { basePct: number; contributions: ShapContribution[] } {
  const bg = MODEL_BUNDLE.background_rows;
  const pools = MODEL_BUNDLE.feature_pools;
  const effective: Record<NumericFeatureKey, number> = { ...targetInputs };
  for (const f of OPTIONAL_FEATURES) {
    if (!knownMask[f]) {
      const pool = pools[f];
      effective[f] = pool[Math.floor(pool.length / 2)];
    }
  }

  const xTarget = toVec(effective);
  const bgVecs = bg.map((r) => FEATURE_ORDER.map((f) => r[f]));
  const basePct =
    bgVecs.reduce((acc, row) => acc + predictGbrtVec(MODEL_BUNDLE.point_model, row), 0) /
    bgVecs.length;

  // Seeded permutation-sampling Shapley estimate (not an exhaustive enumeration). One permutation is run per
  // background row so that the baseline above (the mean over ALL background rows) is exactly the baseline the
  // sampled contributions are measured against; this keeps base + sum(contributions) == prediction.
  // (Previously nPerms was 24 against a 60-row mean, which left a constant ~1.4-point gap; see AUDIT.md.)
  const d = FEATURE_ORDER.length;
  const rng = makeRng(42);
  const nPerms = bgVecs.length;
  const phis = new Array<number>(d).fill(0);

  for (let p = 0; p < nPerms; p++) {
    const perm = Array.from({ length: d }, (_, idx) => idx);
    for (let i = d - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [perm[i], perm[j]] = [perm[j], perm[i]];
    }

    const bgRow = bgVecs[p % bgVecs.length];
    const work = [...bgRow];
    let prevPred = predictGbrtVec(MODEL_BUNDLE.point_model, work);
    for (const fIdx of perm) {
      work[fIdx] = xTarget[fIdx];
      const nextPred = predictGbrtVec(MODEL_BUNDLE.point_model, work);
      phis[fIdx] += nextPred - prevPred;
      prevPred = nextPred;
    }
  }

  for (let i = 0; i < d; i++) {
    phis[i] /= nPerms;
  }

  const fmtVal = (f: NumericFeatureKey, v: number): string => {
    const isKnown = knownMask[f];
    const suffix = isKnown ? "" : " (imputed)";
    if (f === "odometer_km") return `${Math.round(v).toLocaleString()} km${suffix}`;
    if (f === "vehicle_age_years") return `${v.toFixed(1)} yrs${suffix}`;
    if (f === "avg_climate_temp_c") return `${v.toFixed(0)} °C${suffix}`;
    return `${Math.round(v * 100)}%${suffix}`;
  };

  const contributions: ShapContribution[] = FEATURE_ORDER.map((f, idx) => ({
    feature: f,
    label: FEATURE_LABELS[f],
    valueDisplay: fmtVal(f, effective[f]),
    shapPct: phis[idx],
    absShap: Math.abs(phis[idx]),
  }));

  contributions.sort((a, b) => b.absShap - a.absShap);
  return { basePct, contributions };
}

export function temperatureDrivetrainFactor(tempC: number): number {
  const ref = 21.0;
  if (tempC < ref) {
    const penalty =
      tempC >= 0 ? 0.0135 * (ref - tempC) : 0.0135 * ref + 0.0175 * Math.abs(tempC);
    return Math.min(1.75, 1.0 + penalty);
  }
  return Math.min(1.25, 1.0 + 0.0045 * (tempC - ref));
}

export function climateHvacPowerKw(tempC: number, acOn: boolean): number {
  if (!acOn) return 0;
  if (tempC < 18) return Math.min(3.2, Math.max(0.6, 0.6 + 0.1 * (18 - tempC)));
  if (tempC > 22) return Math.min(2.2, Math.max(0.5, 0.5 + 0.08 * (tempC - 22)));
  return 0.5;
}

export function evaluateBatteryLens(
  inputs: BuyerInputs,
  knownMask: Record<OptionalFeatureKey, boolean>,
  conditions: DrivingConditions,
): FullEvaluation {
  const numInputs: Record<NumericFeatureKey, number> = {
    vehicle_age_years: inputs.vehicle_age_years,
    odometer_km: inputs.odometer_km,
    dc_fast_charge_share: inputs.dc_fast_charge_share,
    pct_charges_to_100: inputs.pct_charges_to_100,
    avg_climate_temp_c: inputs.avg_climate_temp_c,
  };

  const activeFeatureCount = OPTIONAL_FEATURES.length;
  const missing = OPTIONAL_FEATURES.filter((f) => !knownMask[f]);
  const knownCount = activeFeatureCount - missing.length;
  const currentSoh = predictPartialInterval(numInputs, missing);
  const qHat90 = MODEL_BUNDLE.conformal_q_hat_90 ?? MODEL_BUNDLE.conformal_q_hat;
  const currentSoh90 = predictPartialInterval(numInputs, missing, qHat90);
  const currentWidth = Math.max(0, currentSoh.high - currentSoh.low);

  // Marginal band-widening impact per missing input
  const wideningDrivers: WideningDriver[] = missing
    .map((feat) => {
      const rem = missing.filter((m) => m !== feat);
      const resIfKnown = predictPartialInterval(numInputs, rem);
      const wKnown = Math.max(0, resIfKnown.high - resIfKnown.low);
      return {
        feature: feat,
        label: FEATURE_LABELS[feat],
        extraWidthPct: Math.max(0, currentWidth - wKnown),
        question: FOLLOWUP_QUESTIONS[feat],
      };
    })
    .sort((a, b) => b.extraWidthPct - a.extraWidthPct);

  // Shrinking uncertainty progression curve across sequential disclosure
  const revealSpecs: Array<{ label: string; missing: OptionalFeatureKey[] }> = [
    {
      label: "Age & Odometer only",
      missing: ["avg_climate_temp_c", "pct_charges_to_100", "dc_fast_charge_share"],
    },
    {
      label: "+ Climate temp",
      missing: ["pct_charges_to_100", "dc_fast_charge_share"],
    },
    {
      label: "+ 100% charge habit",
      missing: ["dc_fast_charge_share"],
    },
    {
      label: "+ DC fast-charge share",
      missing: [],
    },
  ];

  const shrinkingProgression: ShrinkingStep[] = [];
  let prevLo = 0;
  let prevHi = 100;
  for (const spec of revealSpecs) {
    const r = predictPartialInterval(numInputs, spec.missing);
    let lo = shrinkingProgression.length > 0 ? Math.max(r.low, prevLo) : r.low;
    let hi = shrinkingProgression.length > 0 ? Math.min(r.high, prevHi) : r.high;
    if (lo > hi) {
      lo = Math.min(lo, r.point);
      hi = Math.max(hi, r.point);
    }
    prevLo = lo;
    prevHi = hi;
    shrinkingProgression.push({
      step: spec.label,
      nKnown: activeFeatureCount - spec.missing.length,
      sohPointPct: r.point,
      sohLowPct: lo,
      sohHighPct: hi,
      bandWidthPct: Math.max(0, hi - lo),
    });
  }

  // Stage 5 physics range calculation
  const speed = Math.max(conditions.speed_kmh, 15);
  const tempFactor = temperatureDrivetrainFactor(conditions.driving_temp_c);
  const climateLoadKw = climateHvacPowerKw(conditions.driving_temp_c, conditions.ac_on);
  const consumption =
    0.115 * tempFactor +
    0.045 * Math.pow(speed / 70, 2) +
    (0.35 + climateLoadKw) / speed;

  const usablePoint = inputs.rated_capacity_kwh * (currentSoh.point / 100);
  const usableLow = inputs.rated_capacity_kwh * (currentSoh.low / 100);
  const usableHigh = inputs.rated_capacity_kwh * (currentSoh.high / 100);

  const rangePointKm = usablePoint / consumption;
  const rangeLowKm = usableLow / consumption;
  const rangeHighKm = usableHigh / consumption;

  const dash =
    inputs.dashboard_claimed_km && inputs.dashboard_claimed_km > 0
      ? inputs.dashboard_claimed_km
      : null;
  const rangeGapKm = dash !== null ? dash - rangePointKm : null;
  const rangeGapPct = dash !== null && rangeGapKm !== null ? (rangeGapKm / dash) * 100 : null;

  const shap = computeShapValues(numInputs, knownMask);

  const top3 = shap.contributions
    .filter((c) => c.absShap > 0.01)
    .slice(0, 3)
    .map((c) => `${c.label} (${c.shapPct >= 0 ? "+" : ""}${c.shapPct.toFixed(1)}%)`);

  const buyerSummary =
    `Based on the trained XGBoost battery degradation model (${knownCount}/${activeFeatureCount} active inputs provided), ` +
    `estimated battery State of Health is ${currentSoh.point.toFixed(1)}% with a calibrated 80% uncertainty band ` +
    `of ${currentSoh.low.toFixed(1)}%-${currentSoh.high.toFixed(1)}%. ` +
    (top3.length > 0 ? `Primary model drivers: ${top3.join(", ")}.` : "");

  const rangeTakeaway =
    dash !== null
      ? `Dashboard claims ${dash.toFixed(0)} km, while realistic driving range at ${conditions.driving_temp_c.toFixed(0)}°C, ` +
        `${conditions.speed_kmh.toFixed(0)} km/h, HVAC ${conditions.ac_on ? "ON" : "OFF"} is ${rangePointKm.toFixed(0)} km ` +
        `(${rangeLowKm.toFixed(0)}-${rangeHighKm.toFixed(0)} km band).`
      : `Realistic driving range under your chosen conditions is ${rangePointKm.toFixed(0)} km ` +
        `(${rangeLowKm.toFixed(0)}-${rangeHighKm.toFixed(0)} km band) at ${(consumption * 1000).toFixed(0)} Wh/km.`;

  const sellerChecklist =
    wideningDrivers.length > 0
      ? wideningDrivers.map(
          (d) => `${d.question} (currently adds ~${d.extraWidthPct.toFixed(1)}% SoH band width)`,
        )
      : [
          "Request a dealer or OBD-II State-of-Health certificate to verify cell balance.",
          "Ask for service records showing battery thermal-system coolant inspections.",
          "Perform a 20-minute highway test drive to observe real Wh/km consumption.",
        ];

  return {
    sohPointPct: currentSoh.point,
    sohLowPct: currentSoh.low,
    sohHighPct: currentSoh.high,
    sohLow90Pct: currentSoh90.low,
    sohHigh90Pct: currentSoh90.high,
    bandWidthPct: currentWidth,
    knownCount,
    activeFeatureCount,
    usableKwhPoint: usablePoint,
    consumptionKwhPerKm: consumption,
    tempFactor,
    climateLoadKw,
    rangePointKm,
    rangeLowKm,
    rangeHighKm,
    dashboardClaimedKm: dash,
    rangeGapKm,
    rangeGapPct,
    shapBasePct: shap.basePct,
    shapContributions: shap.contributions,
    shrinkingProgression,
    wideningDrivers,
    fallbackNarrative: {
      buyer_summary: buyerSummary,
      range_takeaway: rangeTakeaway,
      seller_checklist: sellerChecklist,
    },
  };
}

export function offlineExtractListing(text: string): {
  vehicle_age_years: number | null;
  odometer_km: number | null;
  dc_fast_charge_share: number | null;
  pct_charges_to_100: number | null;
  avg_climate_temp_c: number | null;
  rated_capacity_kwh: number | null;
  chemistry: ChemistryType | null;
  dashboard_claimed_km: number | null;
  followup_questions: string[];
  warnings: string[];
} {
  const lower = text.toLowerCase();
  const odoMatch = lower.match(/(-?\d[\d,]{2,})\s*km\b/);
  let odo: number | null = null;
  if (odoMatch) {
    const idx = odoMatch.index ?? 0;
    const prefix = lower.slice(Math.max(0, idx - 18), idx);
    if (!prefix.includes("range") && !prefix.includes("show") && !prefix.includes("claim")) {
      odo = Number(odoMatch[1].replace(/,/g, ""));
    }
  }

  let age: number | null = null;
  const ageMatch = lower.match(/(-?\d+(?:\.\d+)?)\s*(?:years?|yrs?)\s*old/);
  if (ageMatch) {
    age = Number(ageMatch[1]);
  } else {
    const yrMatch = lower.match(/\b(201[5-9]|202[0-6])\b/);
    if (yrMatch) age = Math.max(0.5, 2026 - Number(yrMatch[1]));
  }

  const capMatch = lower.match(/(-?\d+(?:\.\d+)?)\s*kwh\b/);
  const cap = capMatch ? Number(capMatch[1]) : null;

  const rangeMatch = lower.match(/(?:range|claims?|shows?|dash(?:board)?)\D{0,20}(-?\d{1,5})\s*km/);
  const dash = rangeMatch ? Number(rangeMatch[1]) : null;

  const tempMatch = lower.match(/(-?\d+(?:\.\d+)?)\s*(?:°c|deg\s*c|\bc\b)\s*(?:climate|ambient|weather)/);
  const temp = tempMatch ? Number(tempMatch[1]) : null;

  let chem: ChemistryType | null = null;
  if (lower.includes("lfp")) chem = "LFP";
  else if (lower.includes("nmc")) chem = "NMC";
  else if (lower.includes("nca") || lower.includes("lco")) chem = "NCA/LCO";

  return sanitizeExtractedListing({
    vehicle_age_years: age,
    odometer_km: odo,
    dc_fast_charge_share: null,
    pct_charges_to_100: null,
    avg_climate_temp_c: temp,
    rated_capacity_kwh: cap,
    chemistry: chem,
    dashboard_claimed_km: dash,
  });
}
