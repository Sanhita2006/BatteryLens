export type ChemistryType = "NCA/LCO" | "NMC" | "LFP";

export interface SanitizedListingExtraction {
  vehicle_age_years: number | null;
  odometer_km: number | null;
  dc_fast_charge_share: number | null;
  pct_charges_to_100: number | null;
  avg_climate_temp_c: number | null;
  rated_capacity_kwh: number | null;
  chemistry: ChemistryType | null;
  dashboard_claimed_km: number | null;
  missing_fields: string[];
  followup_questions: string[];
  warnings: string[];
}

export interface NarrativePayload {
  buyer_summary: string;
  range_takeaway: string;
  seller_checklist: string[];
}

export interface BuyerFactsPayload {
  predicted_soh_pct?: number | null;
  soh_uncertainty_band_pct?: number[] | null;
  realistic_range_km?: number | null;
  realistic_range_band_km?: number[] | null;
  dashboard_claimed_km?: number | null;
  range_gap_km?: number | null;
  range_gap_pct?: number | null;
  odometer_km?: number | null;
  driving_conditions?: {
    temp_c?: number | null;
    speed_kmh?: number | null;
    ac_on?: boolean | null;
    consumption_wh_per_km?: number | null;
  } | null;
  top_shap_drivers?: Array<{
    factor?: string;
    label?: string;
    value?: unknown;
    shap_pct?: number;
    soh_impact_pct?: number;
  }> | null;
  missing_inputs_widening_uncertainty?: Array<{
    missing_feature?: string;
    extra_band_width_pct?: number;
  }> | null;
}

export const LISTING_FIELD_BOUNDS = {
  vehicle_age_years: { min: 0.0, max: 25.0, label: "Vehicle age (years)" },
  odometer_km: { min: 0.0, max: 800000.0, label: "Odometer (km)" },
  dc_fast_charge_share: { min: 0.0, max: 1.0, label: "DC fast-charge share" },
  pct_charges_to_100: { min: 0.0, max: 1.0, label: "100% charge frequency" },
  avg_climate_temp_c: { min: -30.0, max: 55.0, label: "Average climate temp (°C)" },
  rated_capacity_kwh: { min: 10.0, max: 250.0, label: "Rated capacity (kWh)" },
  dashboard_claimed_km: { min: 0.0, max: 1200.0, label: "Dashboard claimed range (km)" },
} as const;

export const FOLLOWUP_QUESTION_MAP: Record<string, string> = {
  vehicle_age_years: "What model year was the car first registered (exact vehicle age)?",
  odometer_km: "What is the current odometer reading in kilometers?",
  avg_climate_temp_c: "Where was the vehicle primarily driven and parked (average climate temperature)?",
  pct_charges_to_100: "Did the previous owner typically cap daily charging at 80%, or regularly charge to 100%?",
  dc_fast_charge_share: "Roughly what share of charging was DC fast charging versus home AC charging?",
  rated_capacity_kwh: "What is the rated usable battery capacity (kWh) for this trim?",
  chemistry: "Which battery chemistry does this trim use (NCA/LCO, NMC, or LFP)?",
  dashboard_claimed_km: "What remaining range (km) does the dashboard display at 100% charge?",
};

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === "number") {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val === "string") {
    const cleaned = val.trim().replace(/,/g, "");
    if (!cleaned) return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function sanitizeUnitRatio(
  raw: unknown,
  fieldLabel: string,
  warnings: string[],
): number | null {
  if (raw === null || raw === undefined) return null;
  let num = toFiniteNumber(raw);
  if (num === null) {
    warnings.push(`Ignored non-numeric ${fieldLabel}.`);
    return null;
  }
  if (num > 1.0 && num <= 100.0) {
    num = num / 100.0;
  }
  if (num < 0.0 || num > 1.0) {
    warnings.push(`Ignored out-of-range ${fieldLabel} (${raw}); expected 0.0–1.0.`);
    return null;
  }
  return Number(num.toFixed(4));
}

function sanitizeBoundedNumber(
  raw: unknown,
  min: number,
  max: number,
  fieldLabel: string,
  warnings: string[],
): number | null {
  if (raw === null || raw === undefined) return null;
  const num = toFiniteNumber(raw);
  if (num === null) {
    warnings.push(`Ignored non-numeric ${fieldLabel}.`);
    return null;
  }
  if (num < min || num > max) {
    warnings.push(
      `Ignored out-of-range ${fieldLabel} (${num}); expected ${min}–${max}.`,
    );
    return null;
  }
  return num;
}

export function sanitizeChemistry(raw: unknown, warnings: string[]): ChemistryType | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "string") {
    warnings.push("Ignored invalid battery chemistry.");
    return null;
  }
  const norm = raw.trim().toUpperCase();
  if (!norm) return null;
  if (norm === "LFP") return "LFP";
  if (norm === "NMC") return "NMC";
  if (norm === "NCA/LCO" || norm === "NCA" || norm === "LCO") return "NCA/LCO";
  warnings.push(`Ignored unrecognized chemistry '${raw}'.`);
  return null;
}

export function sanitizeExtractedListing(raw: unknown): SanitizedListingExtraction {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const warnings: string[] = [];

  const vehicle_age_years = sanitizeBoundedNumber(
    src.vehicle_age_years,
    LISTING_FIELD_BOUNDS.vehicle_age_years.min,
    LISTING_FIELD_BOUNDS.vehicle_age_years.max,
    LISTING_FIELD_BOUNDS.vehicle_age_years.label,
    warnings,
  );
  const odometer_km = sanitizeBoundedNumber(
    src.odometer_km,
    LISTING_FIELD_BOUNDS.odometer_km.min,
    LISTING_FIELD_BOUNDS.odometer_km.max,
    LISTING_FIELD_BOUNDS.odometer_km.label,
    warnings,
  );
  const dc_fast_charge_share = sanitizeUnitRatio(
    src.dc_fast_charge_share,
    LISTING_FIELD_BOUNDS.dc_fast_charge_share.label,
    warnings,
  );
  const pct_charges_to_100 = sanitizeUnitRatio(
    src.pct_charges_to_100,
    LISTING_FIELD_BOUNDS.pct_charges_to_100.label,
    warnings,
  );
  const avg_climate_temp_c = sanitizeBoundedNumber(
    src.avg_climate_temp_c,
    LISTING_FIELD_BOUNDS.avg_climate_temp_c.min,
    LISTING_FIELD_BOUNDS.avg_climate_temp_c.max,
    LISTING_FIELD_BOUNDS.avg_climate_temp_c.label,
    warnings,
  );
  const rated_capacity_kwh = sanitizeBoundedNumber(
    src.rated_capacity_kwh,
    LISTING_FIELD_BOUNDS.rated_capacity_kwh.min,
    LISTING_FIELD_BOUNDS.rated_capacity_kwh.max,
    LISTING_FIELD_BOUNDS.rated_capacity_kwh.label,
    warnings,
  );
  const chemistry = sanitizeChemistry(src.chemistry, warnings);
  const dashboard_claimed_km = sanitizeBoundedNumber(
    src.dashboard_claimed_km,
    LISTING_FIELD_BOUNDS.dashboard_claimed_km.min,
    LISTING_FIELD_BOUNDS.dashboard_claimed_km.max,
    LISTING_FIELD_BOUNDS.dashboard_claimed_km.label,
    warnings,
  );

  const sanitizedValues: Record<string, unknown> = {
    vehicle_age_years,
    odometer_km,
    avg_climate_temp_c,
    pct_charges_to_100,
    dc_fast_charge_share,
    rated_capacity_kwh,
    chemistry,
    dashboard_claimed_km,
  };

  const missing_fields: string[] = [];
  const deterministicFollowups: string[] = [];
  for (const [key, q] of Object.entries(FOLLOWUP_QUESTION_MAP)) {
    if (sanitizedValues[key] === null) {
      missing_fields.push(key);
      deterministicFollowups.push(q);
    }
  }

  const rawFollowups = Array.isArray(src.followup_questions)
    ? src.followup_questions
        .filter((q): q is string => typeof q === "string" && q.trim().length > 0)
        .map((q) => q.trim())
    : [];

  return {
    vehicle_age_years,
    odometer_km,
    dc_fast_charge_share,
    pct_charges_to_100,
    avg_climate_temp_c,
    rated_capacity_kwh,
    chemistry,
    dashboard_claimed_km,
    missing_fields,
    followup_questions:
      rawFollowups.length > 0 && warnings.length === 0 ? rawFollowups : deterministicFollowups,
    warnings,
  };
}

function isNonModelPercentLabel(text: string, start: number, end: number, val: number): boolean {
  const before = text.slice(Math.max(0, start - 28), start).toLowerCase();
  const after = text.slice(end, Math.min(text.length, end + 28)).toLowerCase();
  const afterTrim = after.trimStart();
  if (Math.abs(val - 80.0) <= 1e-6 || Math.abs(val - 90.0) <= 1e-6) {
    if (
      ["band", "interval", "confidence", "uncertainty", "coverage", "target"].some((tok) =>
        afterTrim.startsWith(tok),
      )
    ) {
      return true;
    }
  }
  if (
    ["soh is ", "soh of ", "health is ", "health of ", "estimated soh", "predicted soh"].some(
      (tok) => before.includes(tok),
    ) ||
    ["soh", "state of health", "battery health"].some((tok) => afterTrim.startsWith(tok))
  ) {
    return false;
  }
  if (Math.abs(val - 80.0) <= 1e-6 || Math.abs(val - 100.0) <= 1e-6) {
    return (
      ["charg", "soc", "full", "vs 100", "limit"].some((tok) => after.includes(tok)) ||
      ["charg", "to ", "at ", "limit", "80% vs", "below "].some((tok) => before.includes(tok))
    );
  }
  return false;
}

export function extractPercentagesAndKms(text: string): { pcts: number[]; kms: number[] } {
  const pcts: number[] = [];
  const kms: number[] = [];

  const consumedPctSpans: Array<[number, number]> = [];
  const pctSpanPatterns = [
    /(\d+(?:\.\d+)?)\s*(?:%|percent\b)\s*(?:[-–—]|to)\s*(\d+(?:\.\d+)?)\s*(?:%|percent\b)/gi,
    /(\d+(?:\.\d+)?)\s*(?:[-–—]|to)\s*(\d+(?:\.\d+)?)\s*(?:%|percent\b)/gi,
  ];
  for (const pat of pctSpanPatterns) {
    let m: RegExpExecArray | null;
    while ((m = pat.exec(text)) !== null) {
      const start = m.index;
      const end = m.index + m[0].length;
      if (consumedPctSpans.some(([s, e]) => s <= start && end <= e)) continue;
      consumedPctSpans.push([start, end]);
      pcts.push(Number(m[1]), Number(m[2]));
    }
  }

  const pctSingle = /([+-]?\d+(?:\.\d+)?)\s*(?:%|percent\b)/gi;
  let mPct: RegExpExecArray | null;
  while ((mPct = pctSingle.exec(text)) !== null) {
    const start = mPct.index;
    const end = mPct.index + mPct[0].length;
    if (consumedPctSpans.some(([s, e]) => s <= start && end <= e)) continue;
    const val = Number(mPct[1]);
    if (isNonModelPercentLabel(text, start, end, val)) continue;
    pcts.push(val);
  }

  const consumedKmSpans: Array<[number, number]> = [];
  const kmSpanPatterns = [
    /(\d[\d,]*(?:\.\d+)?)\s*(?:km\b(?!\s*\/\s*h)|kilometers?\b)\s*(?:[-–—]|to)\s*(\d[\d,]*(?:\.\d+)?)\s*(?:km\b(?!\s*\/\s*h)|kilometers?\b)/gi,
    /(\d[\d,]*(?:\.\d+)?)\s*(?:[-–—]|to)\s*(\d[\d,]*(?:\.\d+)?)\s*(?:km\b(?!\s*\/\s*h)|kilometers?\b)/gi,
  ];
  for (const pat of kmSpanPatterns) {
    let m: RegExpExecArray | null;
    while ((m = pat.exec(text)) !== null) {
      const start = m.index;
      const end = m.index + m[0].length;
      if (consumedKmSpans.some(([s, e]) => s <= start && end <= e)) continue;
      consumedKmSpans.push([start, end]);
      kms.push(Number(m[1].replace(/,/g, "")), Number(m[2].replace(/,/g, "")));
    }
  }

  const kmSingle = /([+-]?\d[\d,]*(?:\.\d+)?)\s*(?:km\b(?!\s*\/\s*h)|kilometers?\b)/gi;
  let mKm: RegExpExecArray | null;
  while ((mKm = kmSingle.exec(text)) !== null) {
    const start = mKm.index;
    const end = mKm.index + mKm[0].length;
    if (consumedKmSpans.some(([s, e]) => s <= start && end <= e)) continue;
    kms.push(Number(mKm[1].replace(/,/g, "")));
  }

  return { pcts, kms };
}

export function buildAllowedReportNumbers(facts: BuyerFactsPayload): {
  allowedPcts: number[];
  allowedKms: number[];
} {
  const allowedPcts: number[] = [];
  const allowedKms: number[] = [];

  if (typeof facts.predicted_soh_pct === "number" && Number.isFinite(facts.predicted_soh_pct)) {
    allowedPcts.push(facts.predicted_soh_pct);
  }
  if (
    Array.isArray(facts.soh_uncertainty_band_pct) &&
    facts.soh_uncertainty_band_pct.length === 2
  ) {
    const lo = Number(facts.soh_uncertainty_band_pct[0]);
    const hi = Number(facts.soh_uncertainty_band_pct[1]);
    if (Number.isFinite(lo) && Number.isFinite(hi)) {
      allowedPcts.push(lo, hi, hi - lo, (hi - lo) / 2.0);
    }
  }
  if (typeof facts.range_gap_pct === "number" && Number.isFinite(facts.range_gap_pct)) {
    allowedPcts.push(facts.range_gap_pct, Math.abs(facts.range_gap_pct));
  }

  for (const val of [facts.realistic_range_km, facts.dashboard_claimed_km, facts.odometer_km]) {
    if (typeof val === "number" && Number.isFinite(val)) {
      allowedKms.push(val);
    }
  }
  if (typeof facts.range_gap_km === "number" && Number.isFinite(facts.range_gap_km)) {
    allowedKms.push(facts.range_gap_km, Math.abs(facts.range_gap_km));
  }
  if (
    Array.isArray(facts.realistic_range_band_km) &&
    facts.realistic_range_band_km.length === 2
  ) {
    const lo = Number(facts.realistic_range_band_km[0]);
    const hi = Number(facts.realistic_range_band_km[1]);
    if (Number.isFinite(lo) && Number.isFinite(hi)) {
      allowedKms.push(lo, hi);
    }
  }

  if (Array.isArray(facts.top_shap_drivers)) {
    for (const row of facts.top_shap_drivers) {
      if (!row || typeof row !== "object") continue;
      const sv =
        typeof row.shap_pct === "number"
          ? row.shap_pct
          : typeof row.soh_impact_pct === "number"
            ? row.soh_impact_pct
            : null;
      if (sv !== null && Number.isFinite(sv)) {
        allowedPcts.push(sv, Math.abs(sv));
      }
      const label = String(row.label ?? row.factor ?? "").toLowerCase();
      if (typeof row.value === "number" && Number.isFinite(row.value)) {
        if ((label.includes("share") || label.includes("frequency")) && row.value >= 0 && row.value <= 1) {
          allowedPcts.push(row.value * 100);
        }
        if (label.includes("odometer") && facts.odometer_km !== null) {
          allowedKms.push(row.value);
        }
      } else if (typeof row.value === "string") {
        const pctMatch = row.value.match(/(\d+(?:\.\d+)?)\s*%/);
        if (pctMatch) allowedPcts.push(Number(pctMatch[1]));
        const kmMatch = row.value.match(/(\d[\d,]*(?:\.\d+)?)\s*km\b/i);
        if (kmMatch && !row.value.toLowerCase().includes("imputed")) {
          allowedKms.push(Number(kmMatch[1].replace(/,/g, "")));
        }
      }
    }
  }

  if (Array.isArray(facts.missing_inputs_widening_uncertainty)) {
    for (const item of facts.missing_inputs_widening_uncertainty) {
      if (!item || typeof item !== "object") continue;
      if (
        typeof item.extra_band_width_pct === "number" &&
        Number.isFinite(item.extra_band_width_pct)
      ) {
        allowedPcts.push(item.extra_band_width_pct, Math.abs(item.extra_band_width_pct));
      }
    }
  }

  return { allowedPcts, allowedKms };
}

export function verifyNarrativeNumbers(
  narrative: unknown,
  facts: BuyerFactsPayload,
  tolPct = 0.55,
  tolKm = 1.5,
): { ok: boolean; mismatches: string[] } {
  if (!narrative || typeof narrative !== "object") {
    return { ok: false, mismatches: ["narrative payload is not an object"] };
  }
  const obj = narrative as Record<string, unknown>;
  const buyerSummary = typeof obj.buyer_summary === "string" ? obj.buyer_summary.trim() : "";
  const rangeTakeaway = typeof obj.range_takeaway === "string" ? obj.range_takeaway.trim() : "";
  const sellerChecklist = Array.isArray(obj.seller_checklist)
    ? obj.seller_checklist.filter((s): s is string => typeof s === "string" && s.trim().length > 0)
    : [];

  if (!buyerSummary || !rangeTakeaway || sellerChecklist.length === 0) {
    return { ok: false, mismatches: ["narrative missing required non-empty fields"] };
  }

  const { allowedPcts, allowedKms } = buildAllowedReportNumbers(facts);
  const fullText = [buyerSummary, rangeTakeaway, ...sellerChecklist].join("\n");
  const { pcts, kms } = extractPercentagesAndKms(fullText);

  const mismatches: string[] = [];
  for (const p of pcts) {
    if (!allowedPcts.some((a) => Math.abs(p - a) <= tolPct)) {
      mismatches.push(`unmatched percentage ${p}%`);
    }
  }
  for (const k of kms) {
    if (!allowedKms.some((a) => Math.abs(k - a) <= tolKm)) {
      mismatches.push(`unmatched distance ${k} km`);
    }
  }

  return { ok: mismatches.length === 0, mismatches };
}

export function buildDeterministicFallbackNarrative(
  facts: BuyerFactsPayload,
): NarrativePayload {
  const soh = typeof facts.predicted_soh_pct === "number" ? facts.predicted_soh_pct.toFixed(1) : "N/A";
  const sohBand =
    Array.isArray(facts.soh_uncertainty_band_pct) && facts.soh_uncertainty_band_pct.length === 2
      ? `${Number(facts.soh_uncertainty_band_pct[0]).toFixed(1)}%–${Number(facts.soh_uncertainty_band_pct[1]).toFixed(1)}%`
      : "N/A";
  const drivers = (facts.top_shap_drivers ?? [])
    .slice(0, 3)
    .map((d) => {
      const lbl = d.label ?? d.factor ?? "Factor";
      const impact = d.shap_pct ?? d.soh_impact_pct ?? 0;
      return `${lbl} (${impact >= 0 ? "+" : ""}${Number(impact).toFixed(1)}%)`;
    });

  const buyer_summary =
    `Based on the trained ML model, estimated battery State of Health is ${soh}% ` +
    `(calibrated uncertainty band ${sohBand}).` +
    (drivers.length > 0 ? ` Primary model drivers: ${drivers.join(", ")}.` : "");

  const rangePt =
    typeof facts.realistic_range_km === "number" ? Math.round(facts.realistic_range_km) : 0;
  const rangeLo =
    Array.isArray(facts.realistic_range_band_km) && facts.realistic_range_band_km.length === 2
      ? Math.round(Number(facts.realistic_range_band_km[0]))
      : rangePt;
  const rangeHi =
    Array.isArray(facts.realistic_range_band_km) && facts.realistic_range_band_km.length === 2
      ? Math.round(Number(facts.realistic_range_band_km[1]))
      : rangePt;
  const cond = facts.driving_conditions;
  const condPhrase = cond
    ? `${cond.temp_c ?? 18}°C, ${cond.speed_kmh ?? 90} km/h, HVAC ${cond.ac_on ? "ON" : "OFF"}`
    : "your selected conditions";

  const range_takeaway =
    typeof facts.dashboard_claimed_km === "number"
      ? `Dashboard claims ${Math.round(facts.dashboard_claimed_km)} km, while realistic range at ${condPhrase} is ${rangePt} km (${rangeLo}–${rangeHi} km).`
      : `Realistic driving range at ${condPhrase} is ${rangePt} km (${rangeLo}–${rangeHi} km)` +
        (cond?.consumption_wh_per_km ? ` at ${Math.round(cond.consumption_wh_per_km)} Wh/km.` : ".");

  const widening = facts.missing_inputs_widening_uncertainty ?? [];
  const seller_checklist =
    widening.length > 0
      ? widening.map(
          (w) =>
            `Ask the seller to confirm ${w.missing_feature ?? "missing battery history"}` +
            (typeof w.extra_band_width_pct === "number"
              ? ` (currently adds ~${w.extra_band_width_pct.toFixed(1)}% SoH band width)`
              : ""),
        )
      : [
          "Request a dealer or OBD-II State-of-Health certificate to verify cell balance.",
          "Confirm daily charge limit habits (80% vs 100%) and DC fast-charging frequency.",
          "Perform a 20-minute highway test drive to observe real Wh/km consumption.",
        ];

  return {
    buyer_summary,
    range_takeaway,
    seller_checklist,
  };
}
