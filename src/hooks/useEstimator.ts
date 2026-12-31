import React, { useMemo, useState } from "react";
import {
  BuyerInputs,
  DrivingConditions,
  evaluateBatteryLens,
  offlineExtractListing,
  OptionalFeatureKey,
} from "../lib/batteryEngine";
import { buildOnePageBuyerPdfBase64, downloadOnePageBuyerPdf } from "../lib/pdfExport";
import { createSyntheticDashboardDataUrl } from "../lib/syntheticSample";
import { DEFAULT_PRESET, PRESETS } from "../lib/presets";

export interface Narrative {
  buyer_summary: string;
  range_takeaway: string;
  seller_checklist: string[];
}

export interface ExtractedFields {
  vehicle_age_years?: number | null;
  odometer_km?: number | null;
  dc_fast_charge_share?: number | null;
  pct_charges_to_100?: number | null;
  avg_climate_temp_c?: number | null;
  rated_capacity_kwh?: number | null;
  chemistry?: string | null;
  dashboard_claimed_km?: number | null;
  followup_questions?: string[];
}

/**
 * All estimator state + side effects. The logic here is carried over from the original
 * App.tsx unchanged (same endpoints, same fallbacks, same engine calls); it was only
 * moved so the redesigned pages can stay purely presentational.
 */
export function useEstimator() {
  const initialPreset = PRESETS[DEFAULT_PRESET];
  const [presetName, setPresetName] = useState<string>(DEFAULT_PRESET);
  const [inputs, setInputsRaw] = useState<BuyerInputs>(initialPreset.inputs);
  const [knownMask, setKnownMaskRaw] = useState<Record<OptionalFeatureKey, boolean>>(
    initialPreset.known,
  );
  const [conditions, setConditionsRaw] = useState<DrivingConditions>({
    driving_temp_c: 18,
    speed_kmh: 90,
    ac_on: true,
  });

  const [importOpen, setImportOpen] = useState(false);
  const [listingText, setListingText] = useState(
    "2021 EV Hatchback for sale, 74,500 km, 62 kWh battery. Dashboard shows 342 km at 100%, driven in 26 C climate.",
  );
  const [photoDataUrl, setPhotoDataUrl] = useState<string>("");
  const [photoBase64, setPhotoBase64] = useState<string>("");
  const [photoMime, setPhotoMime] = useState<string>("image/png");
  const [extracting, setExtracting] = useState(false);
  const [extractNotice, setExtractNotice] = useState<string>("");
  const [followups, setFollowups] = useState<string[]>([]);

  const [geminiNarrative, setGeminiNarrative] = useState<Narrative | null>(null);
  /** "gemini" only when Gemini text passed the numeric guard; guard fallbacks are template text. */
  const [narrativeSource, setNarrativeSource] = useState<"gemini" | "template">("template");
  const [narrativeLoading, setNarrativeLoading] = useState(false);
  const [narrativeNotice, setNarrativeNotice] = useState("");

  const evaluation = useMemo(
    () => evaluateBatteryLens(inputs, knownMask, conditions),
    [inputs, knownMask, conditions],
  );

  const activeNarrative: Narrative = geminiNarrative ?? evaluation.fallbackNarrative;

  // Any manual change invalidates a previously refined Gemini narrative (original behaviour).
  const setInputs = (next: BuyerInputs) => {
    setPresetName("");
    setInputsRaw(next);
    setGeminiNarrative(null);
  };
  const setKnownMask = (next: Record<OptionalFeatureKey, boolean>) => {
    setPresetName("");
    setKnownMaskRaw(next);
    setGeminiNarrative(null);
  };
  const setConditions = (next: DrivingConditions) => {
    setConditionsRaw(next);
    setGeminiNarrative(null);
  };

  const applyPreset = (name: string) => {
    const p = PRESETS[name];
    if (!p) return;
    setPresetName(name);
    setInputsRaw(p.inputs);
    setKnownMaskRaw(p.known);
    setGeminiNarrative(null);
  };

  const handleLoadSyntheticPhoto = () => {
    const sample = createSyntheticDashboardDataUrl();
    setPhotoDataUrl(sample.dataUrl);
    setPhotoBase64(sample.base64);
    setPhotoMime(sample.mimeType);
    setExtractNotice("Loaded locally generated synthetic dashboard image.");
  };

  const handleUploadPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      setPhotoDataUrl(result);
      setPhotoBase64(result.split(",")[1] || "");
      setPhotoMime(file.type || "image/png");
      setExtractNotice(`Loaded ${file.name}.`);
    };
    reader.readAsDataURL(file);
  };

  const applyExtractedFields = (ext: ExtractedFields) => {
    setInputsRaw((prev) => ({
      vehicle_age_years: ext.vehicle_age_years ?? prev.vehicle_age_years,
      odometer_km: ext.odometer_km ?? prev.odometer_km,
      dc_fast_charge_share: ext.dc_fast_charge_share ?? prev.dc_fast_charge_share,
      pct_charges_to_100: ext.pct_charges_to_100 ?? prev.pct_charges_to_100,
      avg_climate_temp_c: ext.avg_climate_temp_c ?? prev.avg_climate_temp_c,
      rated_capacity_kwh: ext.rated_capacity_kwh ?? prev.rated_capacity_kwh,
      chemistry:
        ext.chemistry === "NMC" || ext.chemistry === "LFP" || ext.chemistry === "NCA/LCO"
          ? ext.chemistry
          : prev.chemistry,
      dashboard_claimed_km:
        ext.dashboard_claimed_km !== undefined
          ? ext.dashboard_claimed_km
          : prev.dashboard_claimed_km,
    }));

    setKnownMaskRaw({
      vehicle_age_years: ext.vehicle_age_years != null,
      odometer_km: ext.odometer_km != null,
      avg_climate_temp_c: ext.avg_climate_temp_c != null,
      pct_charges_to_100: ext.pct_charges_to_100 != null,
      dc_fast_charge_share: ext.dc_fast_charge_share != null,
    });
    setFollowups(Array.isArray(ext.followup_questions) ? ext.followup_questions : []);
    setGeminiNarrative(null);
  };

  const handleExtractListing = async () => {
    setExtracting(true);
    setExtractNotice("");
    try {
      const resp = await fetch("/api/extract-listing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listingText,
          imageBase64: photoBase64 || undefined,
          mimeType: photoMime,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        const offline = offlineExtractListing(listingText);
        applyExtractedFields(offline);
        setExtractNotice(
          `${data.error || "Gemini unavailable"} Applied offline text extraction fallback.`,
        );
      } else {
        applyExtractedFields(data.extracted);
        const warnText =
          Array.isArray(data.extracted?.warnings) && data.extracted.warnings.length > 0
            ? ` (${data.extracted.warnings.join(" ")})`
            : "";
        setExtractNotice(`Extracted validated JSON fields via ${data.model}.${warnText}`);
      }
    } catch {
      const offline = offlineExtractListing(listingText);
      applyExtractedFields(offline);
      setExtractNotice("Network error reaching Gemini endpoint. Applied offline fallback.");
    } finally {
      setExtracting(false);
    }
  };

  const handleGenerateGeminiReport = async () => {
    setNarrativeLoading(true);
    setNarrativeNotice("");
    try {
      const facts = {
        predicted_soh_pct: Number(evaluation.sohPointPct.toFixed(1)),
        soh_uncertainty_band_pct: [
          Number(evaluation.sohLowPct.toFixed(1)),
          Number(evaluation.sohHighPct.toFixed(1)),
        ],
        realistic_range_km: Math.round(evaluation.rangePointKm),
        realistic_range_band_km: [
          Math.round(evaluation.rangeLowKm),
          Math.round(evaluation.rangeHighKm),
        ],
        dashboard_claimed_km: evaluation.dashboardClaimedKm
          ? Math.round(evaluation.dashboardClaimedKm)
          : null,
        range_gap_km:
          evaluation.rangeGapKm !== null ? Math.round(evaluation.rangeGapKm) : null,
        range_gap_pct:
          evaluation.rangeGapPct !== null ? Number(evaluation.rangeGapPct.toFixed(1)) : null,
        odometer_km: knownMask.odometer_km ? Math.round(inputs.odometer_km) : null,
        driving_conditions: {
          temp_c: conditions.driving_temp_c,
          speed_kmh: conditions.speed_kmh,
          ac_on: conditions.ac_on,
          consumption_wh_per_km: Math.round(evaluation.consumptionKwhPerKm * 1000),
        },
        top_shap_drivers: evaluation.shapContributions.slice(0, 5).map((c) => ({
          factor: c.label,
          label: c.label,
          value: c.valueDisplay,
          shap_pct: Number(c.shapPct.toFixed(2)),
          soh_impact_pct: Number(c.shapPct.toFixed(2)),
        })),
        missing_inputs_widening_uncertainty: evaluation.wideningDrivers.map((d) => ({
          missing_feature: d.label,
          extra_band_width_pct: Number(d.extraWidthPct.toFixed(2)),
        })),
      };

      const resp = await fetch("/api/buyer-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ facts }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setNarrativeNotice(
          `${data.error || "Gemini unavailable"} Showing deterministic model summary.`,
        );
      } else {
        setGeminiNarrative(data.narrative);
        setNarrativeSource(data.used_fallback ? "template" : "gemini");
        if (data.used_fallback) {
          setNarrativeNotice(
            data.fallback_reason ||
              "Gemini output failed numeric guard; showing deterministic model summary.",
          );
        } else {
          setNarrativeNotice(`Buyer narrative refined via ${data.model} using exact model numbers.`);
        }
      }
    } catch {
      setNarrativeNotice("Could not reach Gemini endpoint; showing deterministic model summary.");
    } finally {
      setNarrativeLoading(false);
    }
  };

  const handleDownloadPdf = () => {
    downloadOnePageBuyerPdf(inputs, knownMask, conditions, evaluation, activeNarrative);
  };

  // Same report as handleDownloadPdf, returned as base64 so it can be stored in the user's account.
  const getPdfBase64 = () => buildOnePageBuyerPdfBase64(inputs, knownMask, conditions, evaluation, activeNarrative);

  return {
    getPdfBase64,
    presetName,
    inputs,
    setInputs,
    knownMask,
    setKnownMask,
    conditions,
    setConditions,
    importOpen,
    setImportOpen,
    listingText,
    setListingText,
    photoDataUrl,
    extracting,
    extractNotice,
    followups,
    geminiNarrative,
    narrativeSource,
    narrativeLoading,
    narrativeNotice,
    evaluation,
    activeNarrative,
    applyPreset,
    handleLoadSyntheticPhoto,
    handleUploadPhoto,
    handleExtractListing,
    handleGenerateGeminiReport,
    handleDownloadPdf,
  };
}

export type EstimatorState = ReturnType<typeof useEstimator>;
