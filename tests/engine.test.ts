import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateBatteryLens, MODEL_BUNDLE, OPTIONAL_FEATURES, temperatureDrivetrainFactor, climateHvacPowerKw } from "../src/lib/batteryEngine";
import { PRESETS } from "../src/lib/presets";

const COND = { driving_temp_c: 18, speed_kmh: 90, ac_on: true };
const allKnown = Object.fromEntries(OPTIONAL_FEATURES.map((f) => [f, true])) as Record<(typeof OPTIONAL_FEATURES)[number], boolean>;
const noneKnown = Object.fromEntries(OPTIONAL_FEATURES.map((f) => [f, false])) as typeof allKnown;

test("engine: deterministic (same inputs, identical outputs)", () => {
  const p = Object.values(PRESETS)[0];
  const a = evaluateBatteryLens(p.inputs, p.known, COND);
  const b = evaluateBatteryLens(p.inputs, p.known, COND);
  assert.deepEqual(a.shapContributions, b.shapContributions);
  assert.equal(a.sohPointPct, b.sohPointPct);
  assert.equal(a.rangePointKm, b.rangePointKm);
});

test("engine: intervals are ordered and inside 0..100 for every preset and known/unknown mask", () => {
  for (const p of Object.values(PRESETS)) {
    for (const mask of [p.known, allKnown, noneKnown]) {
      const e = evaluateBatteryLens(p.inputs, mask, COND);
      assert.ok(e.sohLowPct <= e.sohPointPct && e.sohPointPct <= e.sohHighPct, "80% band contains point");
      assert.ok(e.sohLowPct >= 0 && e.sohHighPct <= 100);
      assert.ok(e.rangeLowKm <= e.rangePointKm && e.rangePointKm <= e.rangeHighKm);
      assert.ok(e.rangePointKm > 0);
    }
  }
});

test("engine: fewer known inputs never narrows the band (uncertainty honesty)", () => {
  const p = Object.values(PRESETS)[1];
  const w = (m: typeof allKnown) => { const e = evaluateBatteryLens(p.inputs, m, COND); return e.sohHighPct - e.sohLowPct; };
  assert.ok(w(noneKnown) >= w(allKnown) - 1e-9);
});

test("SHAP: base + sum(contributions) equals the model prediction (efficiency) for every preset", () => {
  for (const [name, p] of Object.entries(PRESETS)) {
    for (const mask of [p.known, allKnown, noneKnown]) {
      const e = evaluateBatteryLens(p.inputs, mask, COND);
      const total = e.shapBasePct + e.shapContributions.reduce((a, c) => a + c.shapPct, 0);
      assert.ok(Math.abs(total - e.sohPointPct) < 1e-6, `${name}: base+sum=${total} vs point=${e.sohPointPct}`);
    }
  }
});

test("range: usable energy and formula match the documented Formula & Assumptions page", () => {
  const p = Object.values(PRESETS)[0];
  const e = evaluateBatteryLens(p.inputs, p.known, COND);
  const usable = p.inputs.rated_capacity_kwh * (e.sohPointPct / 100);
  const cons = 0.115 * temperatureDrivetrainFactor(COND.driving_temp_c) + 0.045 * (COND.speed_kmh / 70) ** 2 + (0.35 + climateHvacPowerKw(COND.driving_temp_c, COND.ac_on)) / Math.max(COND.speed_kmh, 15);
  assert.ok(Math.abs(e.rangePointKm - usable / cons) < 1e-6, `${e.rangePointKm} vs ${usable / cons}`);
});

test("range: colder trips and AC use never increase range", () => {
  const p = Object.values(PRESETS)[0];
  const r = (t: number, ac: boolean) => evaluateBatteryLens(p.inputs, p.known, { driving_temp_c: t, speed_kmh: 90, ac_on: ac }).rangePointKm;
  assert.ok(r(-5, true) < r(21, true));
  assert.ok(r(21, true) <= r(21, false));
});

test("bundle: the shipped model bundle declares its provenance", () => {
  const b = MODEL_BUNDLE as unknown as { source_of_truth: string; point_model: { trees: unknown[] } };
  assert.equal(b.source_of_truth, "python_pipeline_xgboost_lobo");
  assert.equal(b.point_model.trees.length, 100);
});
