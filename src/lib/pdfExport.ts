import { jsPDF } from "jspdf";
import {
  BuyerInputs,
  DrivingConditions,
  FullEvaluation,
  FEATURE_LABELS,
  OPTIONAL_FEATURES,
  OptionalFeatureKey,
} from "./batteryEngine";

type PdfNarrative = {
  buyer_summary: string;
  range_takeaway: string;
  seller_checklist: string[];
};

/** Builds the one-page report document. The drawing code below is unchanged; it only no longer saves by itself. */
export function buildOnePageBuyerPdf(
  inputs: BuyerInputs,
  knownMask: Record<OptionalFeatureKey, boolean>,
  conditions: DrivingConditions,
  evaluation: FullEvaluation,
  narrative: PdfNarrative,
): jsPDF {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  // Header
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 24, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text("BatteryLens - Used-EV Battery & Range Report", 12, 11);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`Generated ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`, 198, 11, {
    align: "right",
  });

  // KPI Boxes
  const kpis = [
    {
      title: "ESTIMATED SoH",
      val: `${evaluation.sohPointPct.toFixed(1)}%`,
      sub: `Band: ${evaluation.sohLowPct.toFixed(1)}% - ${evaluation.sohHighPct.toFixed(1)}%`,
    },
    {
      title: "REALISTIC RANGE",
      val: `${evaluation.rangePointKm.toFixed(0)} km`,
      sub: `Band: ${evaluation.rangeLowKm.toFixed(0)} - ${evaluation.rangeHighKm.toFixed(0)} km`,
    },
    {
      title: "DASHBOARD CLAIM",
      val: evaluation.dashboardClaimedKm ? `${evaluation.dashboardClaimedKm.toFixed(0)} km` : "N/A",
      sub:
        evaluation.rangeGapKm !== null
          ? `Gap: ${evaluation.rangeGapKm >= 0 ? "+" : ""}${evaluation.rangeGapKm.toFixed(0)} km`
          : "Not provided",
    },
    {
      title: "CONSUMPTION",
      val: `${(evaluation.consumptionKwhPerKm * 1000).toFixed(0)} Wh/km`,
      sub: `Usable: ${evaluation.usableKwhPoint.toFixed(1)} kWh`,
    },
  ];

  kpis.forEach((k, idx) => {
    const x = 12 + idx * 47;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.rect(x, 30, 44, 22, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(k.title, x + 2.5, 35.5);
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text(k.val, x + 2.5, 43);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(k.sub, x + 2.5, 49);
  });

  // Left Column: Buyer Inputs & Conditions
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text("Vehicle Inputs & Driving Conditions", 12, 62);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  const inputLines = [
    `Age: ${inputs.vehicle_age_years.toFixed(1)} yrs (${knownMask.vehicle_age_years ? "known" : "imputed"})`,
    `Odometer: ${Math.round(inputs.odometer_km).toLocaleString()} km (${knownMask.odometer_km ? "known" : "imputed"})`,
    `Home Climate: ${inputs.avg_climate_temp_c.toFixed(0)} C (${knownMask.avg_climate_temp_c ? "known" : "imputed"})`,
    `100% Charge Freq: ${Math.round(inputs.pct_charges_to_100 * 100)}% (${knownMask.pct_charges_to_100 ? "known" : "imputed"})`,
    `DC Fast Charge Share: ${Math.round(inputs.dc_fast_charge_share * 100)}% (${knownMask.dc_fast_charge_share ? "known" : "imputed"})`,
    `Rated Capacity: ${inputs.rated_capacity_kwh.toFixed(0)} kWh (range scaling only)`,
    `Chemistry: ${inputs.chemistry} (inactive in SoH ML · NCA/LCO dataset)`,
    `Test Conditions: ${conditions.driving_temp_c.toFixed(0)} C, ${conditions.speed_kmh.toFixed(0)} km/h, HVAC ${conditions.ac_on ? "ON" : "OFF"}`,
  ];
  doc.text(inputLines, 12, 68, { lineHeightFactor: 1.45 });

  // Right Column: Top SHAP Drivers
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text("Top Model Drivers (5 Active ML Inputs)", 110, 62);

  let yBar = 68;
  const maxAbs = Math.max(1, ...evaluation.shapContributions.map((c) => c.absShap));
  evaluation.shapContributions.slice(0, 5).forEach((c) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    const shortLbl = FEATURE_LABELS[c.feature] || c.label;
    doc.text(`${shortLbl}`, 110, yBar + 3);
    doc.text(`${c.shapPct >= 0 ? "+" : ""}${c.shapPct.toFixed(2)}%`, 198, yBar + 3, {
      align: "right",
    });

    // Bar track
    doc.setFillColor(241, 245, 249);
    doc.rect(110, yBar + 4.5, 88, 2.5, "F");
    const barW = Math.min(44, (c.absShap / maxAbs) * 44);
    if (c.shapPct >= 0) {
      doc.setFillColor(22, 163, 74);
      doc.rect(154, yBar + 4.5, barW, 2.5, "F");
    } else {
      doc.setFillColor(220, 38, 38);
      doc.rect(154 - barW, yBar + 4.5, barW, 2.5, "F");
    }
    yBar += 9.5;
  });

  // Buyer Summary & Range Takeaway
  let yCurr = 132;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text("Plain-Language Buyer Summary", 12, yCurr);
  yCurr += 6;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  const summaryLines = doc.splitTextToSize(
    `${narrative.buyer_summary}\n\n${narrative.range_takeaway}`,
    186,
  );
  doc.text(summaryLines, 12, yCurr, { lineHeightFactor: 1.4 });
  yCurr += summaryLines.length * 4.8 + 8;

  // Seller Checklist
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text("Prioritized Questions to Ask the Seller", 12, yCurr);
  yCurr += 6;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(30, 41, 59);
  narrative.seller_checklist.slice(0, 5).forEach((item, i) => {
    const lines = doc.splitTextToSize(`${i + 1}. ${item}`, 186);
    doc.text(lines, 12, yCurr, { lineHeightFactor: 1.38 });
    yCurr += lines.length * 4.5 + 2;
  });

  // Footer Disclaimer
  doc.setDrawColor(203, 213, 225);
  doc.line(12, 274, 198, 274);
  doc.setFont("helvetica", "italic");
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  const disc = doc.splitTextToSize(
    "Disclaimer: BatteryLens ML models are trained on public laboratory battery-aging datasets (NASA PCoE) " +
      "mapped to buyer-visible EV proxies and are not validated on real vehicles. All numbers are produced " +
      "strictly by the trained ML model and physics range formula.",
    186,
  );
  doc.text(disc, 12, 279);

  return doc;
}

export function downloadOnePageBuyerPdf(
  inputs: BuyerInputs,
  knownMask: Record<OptionalFeatureKey, boolean>,
  conditions: DrivingConditions,
  evaluation: FullEvaluation,
  narrative: PdfNarrative,
): void {
  buildOnePageBuyerPdf(inputs, knownMask, conditions, evaluation, narrative).save("batterylens_buyer_report.pdf");
}

/** Same report as base64 (no data: prefix), used to save a copy to the signed-in user's account. */
export function buildOnePageBuyerPdfBase64(
  inputs: BuyerInputs,
  knownMask: Record<OptionalFeatureKey, boolean>,
  conditions: DrivingConditions,
  evaluation: FullEvaluation,
  narrative: PdfNarrative,
): string {
  const uri = buildOnePageBuyerPdf(inputs, knownMask, conditions, evaluation, narrative).output("datauristring");
  return uri.slice(uri.indexOf("base64,") + 7);
}
