import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDeterministicFallbackNarrative,
  sanitizeExtractedListing,
  verifyNarrativeNumbers,
  type BuyerFactsPayload,
} from "../src/lib/genaiGuard";
import { evaluateBatteryLens, offlineExtractListing } from "../src/lib/batteryEngine";

function buildRealModelFacts(): {
  facts: BuyerFactsPayload;
  soh: number;
  sohLow: number;
  sohHigh: number;
  rangeKm: number;
  rangeLow: number;
  rangeHigh: number;
} {
  const ev = evaluateBatteryLens(
    {
      vehicle_age_years: 4.0,
      odometer_km: 65000,
      dc_fast_charge_share: 0.35,
      pct_charges_to_100: 0.45,
      avg_climate_temp_c: 24,
      rated_capacity_kwh: 60,
      chemistry: "NCA/LCO",
      dashboard_claimed_km: 340,
    },
    {
      vehicle_age_years: true,
      odometer_km: true,
      avg_climate_temp_c: true,
      pct_charges_to_100: true,
      dc_fast_charge_share: true,
    },
    { driving_temp_c: 18, speed_kmh: 90, ac_on: true },
  );

  const facts: BuyerFactsPayload = {
    predicted_soh_pct: Number(ev.sohPointPct.toFixed(1)),
    soh_uncertainty_band_pct: [
      Number(ev.sohLowPct.toFixed(1)),
      Number(ev.sohHighPct.toFixed(1)),
    ],
    realistic_range_km: Math.round(ev.rangePointKm),
    realistic_range_band_km: [
      Math.round(ev.rangeLowKm),
      Math.round(ev.rangeHighKm),
    ],
    dashboard_claimed_km: 340,
    range_gap_km: ev.rangeGapKm !== null ? Math.round(ev.rangeGapKm) : null,
    range_gap_pct: ev.rangeGapPct !== null ? Number(ev.rangeGapPct.toFixed(1)) : null,
    odometer_km: 65000,
    driving_conditions: {
      temp_c: 18,
      speed_kmh: 90,
      ac_on: true,
      consumption_wh_per_km: Math.round(ev.consumptionKwhPerKm * 1000),
    },
    top_shap_drivers: ev.shapContributions.map((c) => ({
      factor: c.label,
      label: c.label,
      value: c.valueDisplay,
      shap_pct: Number(c.shapPct.toFixed(2)),
      soh_impact_pct: Number(c.shapPct.toFixed(2)),
    })),
    missing_inputs_widening_uncertainty: [],
  };

  return {
    facts,
    soh: facts.predicted_soh_pct!,
    sohLow: facts.soh_uncertainty_band_pct![0],
    sohHigh: facts.soh_uncertainty_band_pct![1],
    rangeKm: facts.realistic_range_km!,
    rangeLow: facts.realistic_range_band_km![0],
    rangeHigh: facts.realistic_range_band_km![1],
  };
}

test("valid Gemini narrative matching model outputs passes numeric guard", () => {
  const { facts, soh, sohLow, sohHigh, rangeKm, rangeLow, rangeHigh } = buildRealModelFacts();
  const narrative = {
    buyer_summary: `Estimated SoH is ${soh.toFixed(1)}% (80% band ${sohLow.toFixed(1)}%-${sohHigh.toFixed(1)}%) at 65,000 km.`,
    range_takeaway: `Dashboard claims 340 km vs ${rangeKm} km realistic range (${rangeLow}-${rangeHigh} km).`,
    seller_checklist: ["Ask whether daily charging was capped below 100% SOC."],
  };

  const check = verifyNarrativeNumbers(narrative, facts);
  assert.equal(check.ok, true, `Expected valid narrative to pass, got: ${check.mismatches.join(", ")}`);
});

test("hallucinated SoH, range, and invented missing odometer are rejected and replaced by deterministic fallback", () => {
  const { facts, soh, rangeKm } = buildRealModelFacts();
  const factsNoOdo: BuyerFactsPayload = {
    ...facts,
    odometer_km: null,
    dashboard_claimed_km: null,
    range_gap_km: null,
    range_gap_pct: null,
    top_shap_drivers: [
      { label: "Odometer (km)", value: "31,800 km (imputed)", shap_pct: -2.1 },
    ],
  };

  const hallucinated = {
    buyer_summary: "Battery SoH is 95.8% (92.0%-99.0%) after 65,000 km.",
    range_takeaway: "Dashboard claims 340 km, while realistic range is 410 km.",
    seller_checklist: ["Ask for service receipts."],
  };

  const check = verifyNarrativeNumbers(hallucinated, factsNoOdo);
  assert.equal(check.ok, false);
  assert.ok(check.mismatches.some((m) => m.includes("95.8%")));
  assert.ok(check.mismatches.some((m) => m.includes("410")));
  assert.ok(check.mismatches.some((m) => m.includes("340")));

  const fallback = buildDeterministicFallbackNarrative(factsNoOdo);
  assert.ok(fallback.buyer_summary.includes(`${soh.toFixed(1)}%`));
  assert.ok(fallback.range_takeaway.includes(`${rangeKm} km`));
  assert.equal(verifyNarrativeNumbers(fallback, factsNoOdo).ok, true);
});

test("out-of-range and missing listing inputs sanitize cleanly without crashing", () => {
  const sanitized = sanitizeExtractedListing({
    vehicle_age_years: -2,
    odometer_km: 999999,
    dc_fast_charge_share: 40, // 40% -> 0.4
    pct_charges_to_100: 150,   // invalid -> null
    avg_climate_temp_c: -80,
    rated_capacity_kwh: 5,
    chemistry: "SolidState",
    dashboard_claimed_km: 2500,
    predicted_soh_pct: 99,
  });

  assert.equal(sanitized.vehicle_age_years, null);
  assert.equal(sanitized.odometer_km, null);
  assert.equal(sanitized.dc_fast_charge_share, 0.4);
  assert.equal(sanitized.pct_charges_to_100, null);
  assert.equal(sanitized.avg_climate_temp_c, null);
  assert.equal(sanitized.rated_capacity_kwh, null);
  assert.equal(sanitized.chemistry, null);
  assert.equal(sanitized.dashboard_claimed_km, null);
  assert.ok(sanitized.warnings.length >= 6);
  assert.ok(sanitized.missing_fields.includes("odometer_km"));
  assert.ok(sanitized.followup_questions.length >= 5);

  const offlineExtreme = offlineExtractListing(
    "200 years old EV, 999,999 km, 5 kWh pack, dashboard shows 2500 km range",
  );
  assert.equal(offlineExtreme.vehicle_age_years, null);
  assert.equal(offlineExtreme.odometer_km, null);
  assert.equal(offlineExtreme.rated_capacity_kwh, null);
  assert.equal(offlineExtreme.dashboard_claimed_km, null);
  assert.ok(offlineExtreme.warnings.length >= 4);

  const emptyOffline = offlineExtractListing("");
  assert.equal(emptyOffline.odometer_km, null);
  assert.ok(emptyOffline.followup_questions.length >= 5);
});
