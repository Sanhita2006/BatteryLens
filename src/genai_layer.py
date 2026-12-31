"""Stage 8 GenAI Layer (Gemini API — Interface & Explanation Only).

Strict boundary:
- Gemini ONLY extracts buyer-visible listing fields into validated Pydantic JSON,
  generates follow-up questions for missing fields, and writes plain-language
  narratives / seller checklists from precomputed model outputs.
- Gemini NEVER produces or modifies any battery SoH, uncertainty, or range numbers.
- If GEMINI_API_KEY is absent or an API call fails, clean deterministic fallbacks
  ensure the entire app still works seamlessly.

Usage:
    python -m src.genai_layer
"""

from __future__ import annotations

import json
import os
import re
from typing import Literal

from dotenv import load_dotenv
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from src.config import GEMINI_MODEL
from src.predictor import BatteryEvaluation
from src.shrinking_uncertainty import ShrinkingUncertaintyResult

load_dotenv()


class ListingExtraction(BaseModel):
    """Validated buyer-visible EV specs extracted from listing text or photo."""

    vehicle_age_years: float | None = Field(
        default=None, ge=0.0, le=25.0, description="Age of EV in years."
    )
    odometer_km: float | None = Field(
        default=None, ge=0.0, le=800000.0, description="Odometer reading in km."
    )
    dc_fast_charge_share: float | None = Field(
        default=None,
        ge=0.0,
        le=1.0,
        description="Estimated share of DC fast charging from 0.0 to 1.0.",
    )
    pct_charges_to_100: float | None = Field(
        default=None,
        ge=0.0,
        le=1.0,
        description="Frequency charged to 100% from 0.0 to 1.0.",
    )
    avg_climate_temp_c: float | None = Field(
        default=None,
        ge=-30.0,
        le=55.0,
        description="Average climate temperature in Celsius.",
    )
    rated_capacity_kwh: float | None = Field(
        default=None, ge=10.0, le=250.0, description="Rated battery capacity in kWh."
    )
    chemistry: Literal["NCA/LCO", "NMC", "LFP"] | None = Field(
        default=None, description="Battery chemistry if explicitly stated."
    )
    dashboard_claimed_km: float | None = Field(
        default=None,
        ge=0.0,
        le=1200.0,
        description="Range shown on dashboard photo or claimed in listing (km).",
    )
    missing_fields: list[str] = Field(default_factory=list)
    followup_questions: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    used_gemini: bool = Field(default=False)
    note: str = Field(default="")


class BuyerNarrative(BaseModel):
    """Plain-language buyer report and prioritized seller checklist."""

    buyer_summary: str
    range_takeaway: str
    seller_checklist: list[str]
    used_gemini: bool = Field(default=False)
    used_template_fallback: bool = Field(default=False)
    fallback_reason: str = Field(default="")


REQUIRED_FOLLOWUP_TEMPLATES: dict[str, str] = {
    "vehicle_age_years": "What model year was the car first registered (exact vehicle age)?",
    "odometer_km": "What is the current odometer reading in kilometers?",
    "avg_climate_temp_c": "Where was the vehicle primarily driven and parked (average climate temperature)?",
    "pct_charges_to_100": "Did the previous owner typically cap daily charging at 80%, or regularly charge to 100%?",
    "dc_fast_charge_share": "Roughly what share of charging was DC fast charging versus home AC charging?",
    "rated_capacity_kwh": "What is the rated usable battery capacity (kWh) for this trim?",
    "chemistry": "Which battery chemistry does this trim use (NCA/LCO, NMC, or LFP)?",
    "dashboard_claimed_km": "What remaining range (km) does the dashboard display at 100% charge?",
}


def compute_missing_and_followups(extraction: ListingExtraction) -> tuple[list[str], list[str]]:
    """Deterministically identify missing buyer fields and clear follow-up questions."""
    missing: list[str] = []
    questions: list[str] = []
    for field_name, question in REQUIRED_FOLLOWUP_TEMPLATES.items():
        if getattr(extraction, field_name) is None:
            missing.append(field_name)
            questions.append(question)
    return missing, questions


_FIELD_BOUNDS: dict[str, tuple[float, float, str]] = {
    "vehicle_age_years": (0.0, 25.0, "vehicle age (years)"),
    "odometer_km": (0.0, 800000.0, "odometer (km)"),
    "avg_climate_temp_c": (-30.0, 55.0, "climate temperature (°C)"),
    "rated_capacity_kwh": (10.0, 250.0, "rated capacity (kWh)"),
    "dashboard_claimed_km": (0.0, 1200.0, "dashboard claimed range (km)"),
}


def _to_finite_float(val: object) -> float | None:
    if isinstance(val, bool) or val is None:
        return None
    if isinstance(val, (int, float)):
        f = float(val)
        return f if f == f and abs(f) != float("inf") else None
    if isinstance(val, str):
        cleaned = val.strip().replace(",", "")
        if not cleaned:
            return None
        try:
            f = float(cleaned)
            return f if f == f and abs(f) != float("inf") else None
        except ValueError:
            return None
    return None


def sanitize_listing_fields(
    raw: dict[str, object],
    *,
    used_gemini: bool = False,
    note: str = "",
) -> ListingExtraction:
    """Validate & sanitize listing fields, dropping out-of-range inputs cleanly without crashing."""
    warnings: list[str] = []
    clean_vals: dict[str, object] = {}

    for field_name, (lo, hi, label) in _FIELD_BOUNDS.items():
        val_raw = raw.get(field_name)
        if val_raw is None:
            clean_vals[field_name] = None
            continue
        fval = _to_finite_float(val_raw)
        if fval is None:
            warnings.append(f"Ignored non-numeric {label}.")
            clean_vals[field_name] = None
        elif fval < lo or fval > hi:
            warnings.append(f"Ignored out-of-range {label} ({fval}); expected {lo:g}-{hi:g}.")
            clean_vals[field_name] = None
        else:
            clean_vals[field_name] = fval

    for ratio_field, label in (
        ("dc_fast_charge_share", "DC fast-charge share"),
        ("pct_charges_to_100", "100% charge frequency"),
    ):
        val_raw = raw.get(ratio_field)
        if val_raw is None:
            clean_vals[ratio_field] = None
            continue
        fval = _to_finite_float(val_raw)
        if fval is None:
            warnings.append(f"Ignored non-numeric {label}.")
            clean_vals[ratio_field] = None
            continue
        if 1.0 < fval <= 100.0:
            fval = fval / 100.0
        if fval < 0.0 or fval > 1.0:
            warnings.append(f"Ignored out-of-range {label} ({val_raw}); expected 0.0-1.0.")
            clean_vals[ratio_field] = None
        else:
            clean_vals[ratio_field] = round(fval, 4)

    chem_raw = raw.get("chemistry")
    chem_clean: Literal["NCA/LCO", "NMC", "LFP"] | None = None
    if isinstance(chem_raw, str) and chem_raw.strip():
        up = chem_raw.strip().upper()
        if up == "LFP":
            chem_clean = "LFP"
        elif up == "NMC":
            chem_clean = "NMC"
        elif up in ("NCA/LCO", "NCA", "LCO"):
            chem_clean = "NCA/LCO"
        else:
            warnings.append(f"Ignored unrecognized chemistry '{chem_raw}'.")
    elif chem_raw is not None:
        warnings.append("Ignored invalid battery chemistry.")

    raw_followups = raw.get("followup_questions")
    ext = ListingExtraction(
        vehicle_age_years=clean_vals["vehicle_age_years"],  # type: ignore[arg-type]
        odometer_km=clean_vals["odometer_km"],  # type: ignore[arg-type]
        dc_fast_charge_share=clean_vals["dc_fast_charge_share"],  # type: ignore[arg-type]
        pct_charges_to_100=clean_vals["pct_charges_to_100"],  # type: ignore[arg-type]
        avg_climate_temp_c=clean_vals["avg_climate_temp_c"],  # type: ignore[arg-type]
        rated_capacity_kwh=clean_vals["rated_capacity_kwh"],  # type: ignore[arg-type]
        chemistry=chem_clean,
        dashboard_claimed_km=clean_vals["dashboard_claimed_km"],  # type: ignore[arg-type]
        warnings=warnings,
        used_gemini=used_gemini,
        note=(note + (" " + " ".join(warnings) if warnings else "")).strip(),
    )
    missing, deterministic_followups = compute_missing_and_followups(ext)
    ext.missing_fields = missing
    if (
        isinstance(raw_followups, list)
        and raw_followups
        and not warnings
        and all(isinstance(q, str) and q.strip() for q in raw_followups)
    ):
        ext.followup_questions = [q.strip() for q in raw_followups]  # type: ignore[union-attr]
    else:
        ext.followup_questions = deterministic_followups
    return ext


def _regex_fallback_extract(listing_text: str) -> ListingExtraction:
    """Offline fallback parser when GEMINI_API_KEY is missing or Gemini fails."""
    text = listing_text.strip()
    lower = text.lower()

    odo: float | None = None
    odo_match = re.search(r"(-?\d[\d,\.]{1,})\s*km\b", lower)
    if odo_match and not any(
        tok in lower[max(0, odo_match.start() - 18) : odo_match.start()]
        for tok in ("range", "show", "claim")
    ):
        odo = _to_finite_float(odo_match.group(1))

    age: float | None = None
    age_match = re.search(r"(-?\d+(?:\.\d+)?)\s*(?:years?|yrs?)\s*old", lower)
    if age_match:
        age = _to_finite_float(age_match.group(1))
    else:
        yr_match = re.search(r"\b(201[5-9]|202[0-6])\b", lower)
        if yr_match:
            age = max(0.5, float(2026 - int(yr_match.group(1))))

    cap: float | None = None
    cap_match = re.search(r"(-?\d+(?:\.\d+)?)\s*kwh\b", lower)
    if cap_match:
        cap = _to_finite_float(cap_match.group(1))

    dash_km: float | None = None
    range_match = re.search(
        r"(?:range|claims?|shows?|dash(?:board)?)\D{0,18}(-?\d+(?:\.\d+)?)\s*km",
        lower,
    )
    if range_match:
        dash_km = _to_finite_float(range_match.group(1))

    temp_c: float | None = None
    temp_match = re.search(
        r"(-?\d+(?:\.\d+)?)\s*(?:°\s*c|deg\s*c|\bc\b)\s*(?:climate|ambient|weather)?",
        lower,
    )
    if temp_match and any(tok in lower for tok in ("climate", "ambient", "weather", "°c", "deg c", " c ")):
        temp_c = _to_finite_float(temp_match.group(1))

    chem: str | None = None
    if "lfp" in lower:
        chem = "LFP"
    elif "nmc" in lower:
        chem = "NMC"
    elif "nca" in lower or "lco" in lower:
        chem = "NCA/LCO"

    return sanitize_listing_fields(
        {
            "vehicle_age_years": age,
            "odometer_km": odo,
            "avg_climate_temp_c": temp_c,
            "rated_capacity_kwh": cap,
            "chemistry": chem,
            "dashboard_claimed_km": dash_km,
        },
        used_gemini=False,
        note="Parsed with offline regex fallback (Gemini unavailable or no API key).",
    )


def _get_gemini_client() -> genai.Client | None:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key or api_key == "MY_GEMINI_API_KEY":
        return None
    return genai.Client(api_key=api_key)


def extract_listing_with_gemini(
    listing_text: str = "",
    image_bytes: bytes | None = None,
    image_mime_type: str = "image/png",
) -> ListingExtraction:
    """Extract listing text and/or dashboard photo into Pydantic-validated JSON."""
    if not listing_text.strip() and not image_bytes:
        return sanitize_listing_fields(
            {},
            used_gemini=False,
            note="Empty listing input; no fields extracted.",
        )

    client = _get_gemini_client()
    if client is None:
        return _regex_fallback_extract(listing_text)

    system_instruction = (
        "You extract ONLY explicit buyer-visible facts from an EV listing text or "
        "dashboard photo into the requested JSON schema. Leave any unstated field as null. "
        "NEVER guess, calculate, or invent battery State of Health (SoH) or real-world range. "
        "Convert miles to km (1 mile = 1.60934 km) if miles are given, and Fahrenheit to Celsius "
        "if temperature is in F. Only populate dashboard_claimed_km if a dashboard or listing "
        "explicitly states a range number."
    )

    contents: list[object] = []
    if image_bytes:
        contents.append(
            types.Part.from_bytes(data=image_bytes, mime_type=image_mime_type)
        )
    prompt_text = (
        "Extract the EV listing fields into JSON and list helpful follow-up questions "
        "for missing fields.\n\nListing text:\n"
        + (listing_text.strip() or "(No text provided; inspect image only.)")
    )
    contents.append(prompt_text)

    try:
        resp = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                response_mime_type="application/json",
                response_schema=ListingExtraction,
                temperature=0.1,
            ),
        )
        raw_obj = json.loads(resp.text)
        if not isinstance(raw_obj, dict):
            raise ValueError("Gemini extraction JSON must be an object.")
        return sanitize_listing_fields(
            raw_obj,
            used_gemini=True,
            note=f"Extracted and validated via {GEMINI_MODEL}.",
        )
    except Exception as exc:
        fallback = _regex_fallback_extract(listing_text)
        fallback.note = f"Gemini extraction failed ({exc}); used offline fallback."
        return fallback


def _is_non_model_percent_label(text: str, start: int, end: int, val: float) -> bool:
    """Return True for confidence-level labels (80%/90% band) or 80%/100% charge-limit phrases."""
    before = text[max(0, start - 28) : start].lower()
    after = text[end : min(len(text), end + 28)].lower()
    after_trim = after.lstrip()
    if abs(val - 80.0) <= 1e-6 or abs(val - 90.0) <= 1e-6:
        if any(
            after_trim.startswith(tok)
            for tok in ("band", "interval", "confidence", "uncertainty", "coverage", "target")
        ):
            return True
    if any(
        tok in before
        for tok in ("soh is ", "soh of ", "health is ", "health of ", "estimated soh", "predicted soh")
    ) or any(after_trim.startswith(tok) for tok in ("soh", "state of health", "battery health")):
        return False
    if abs(val - 80.0) <= 1e-6 or abs(val - 100.0) <= 1e-6:
        return (
            any(tok in after for tok in ("charg", "soc", "full", "vs 100", "limit"))
            or any(tok in before for tok in ("charg", "to ", "at ", "limit", "80% vs", "below "))
        )
    return False


def extract_percentages_and_kms(text: str) -> tuple[list[float], list[float]]:
    """Extract all percentage (%) and kilometer (km) numeric values from report text."""
    pcts: list[float] = []
    kms: list[float] = []

    # 1. Percentage spans: "75.2%-87.6%", "75.2% - 87.6%", or "75.2-87.6%"
    pct_span_patterns = [
        re.compile(
            r"(\d+(?:\.\d+)?)\s*(?:%|percent\b)\s*(?:[-–—]|to)\s*(\d+(?:\.\d+)?)\s*(?:%|percent\b)",
            re.IGNORECASE,
        ),
        re.compile(
            r"(\d+(?:\.\d+)?)\s*(?:[-–—]|to)\s*(\d+(?:\.\d+)?)\s*(?:%|percent\b)",
            re.IGNORECASE,
        ),
    ]
    consumed_pct_spans: list[tuple[int, int]] = []
    for pat in pct_span_patterns:
        for m in pat.finditer(text):
            if any(s <= m.start() and m.end() <= e for s, e in consumed_pct_spans):
                continue
            consumed_pct_spans.append(m.span())
            pcts.append(float(m.group(1)))
            pcts.append(float(m.group(2)))

    pct_single_pattern = re.compile(r"([+-]?\d+(?:\.\d+)?)\s*(?:%|percent\b)", re.IGNORECASE)
    for m in pct_single_pattern.finditer(text):
        if any(s <= m.start() and m.end() <= e for s, e in consumed_pct_spans):
            continue
        val = float(m.group(1))
        if _is_non_model_percent_label(text, m.start(), m.end(), val):
            continue
        pcts.append(val)

    # 2. Kilometer spans: "210 km - 255 km" or "210-255 km" (excluding "km/h")
    km_span_patterns = [
        re.compile(
            r"(\d[\d,]*(?:\.\d+)?)\s*(?:km\b(?!\s*/\s*h)|kilometers?\b)\s*(?:[-–—]|to)\s*"
            r"(\d[\d,]*(?:\.\d+)?)\s*(?:km\b(?!\s*/\s*h)|kilometers?\b)",
            re.IGNORECASE,
        ),
        re.compile(
            r"(\d[\d,]*(?:\.\d+)?)\s*(?:[-–—]|to)\s*"
            r"(\d[\d,]*(?:\.\d+)?)\s*(?:km\b(?!\s*/\s*h)|kilometers?\b)",
            re.IGNORECASE,
        ),
    ]
    consumed_km_spans: list[tuple[int, int]] = []
    for pat in km_span_patterns:
        for m in pat.finditer(text):
            if any(s <= m.start() and m.end() <= e for s, e in consumed_km_spans):
                continue
            consumed_km_spans.append(m.span())
            kms.append(float(m.group(1).replace(",", "")))
            kms.append(float(m.group(2).replace(",", "")))

    km_single_pattern = re.compile(
        r"([+-]?\d[\d,]*(?:\.\d+)?)\s*(?:km\b(?!\s*/\s*h)|kilometers?\b)",
        re.IGNORECASE,
    )
    for m in km_single_pattern.finditer(text):
        if any(s <= m.start() and m.end() <= e for s, e in consumed_km_spans):
            continue
        kms.append(float(m.group(1).replace(",", "")))

    return pcts, kms


def build_allowed_report_numbers(facts_payload: dict[str, object]) -> tuple[list[float], list[float]]:
    """Collect allowed percentage and km values directly from precomputed facts_payload."""
    allowed_pcts: list[float] = []
    allowed_kms: list[float] = []

    if facts_payload.get("predicted_soh_pct") is not None:
        allowed_pcts.append(float(facts_payload["predicted_soh_pct"]))  # type: ignore[arg-type]

    band_pct = facts_payload.get("soh_uncertainty_band_pct")
    if isinstance(band_pct, list) and len(band_pct) == 2:
        lo, hi = float(band_pct[0]), float(band_pct[1])
        allowed_pcts.extend([lo, hi, hi - lo, (hi - lo) / 2.0])

    if facts_payload.get("range_gap_pct") is not None:
        gp = float(facts_payload["range_gap_pct"])  # type: ignore[arg-type]
        allowed_pcts.extend([gp, abs(gp)])

    for key in ("realistic_range_km", "dashboard_claimed_km", "odometer_km"):
        val = facts_payload.get(key)
        if val is not None:
            allowed_kms.append(float(val))  # type: ignore[arg-type]

    if facts_payload.get("range_gap_km") is not None:
        gkm = float(facts_payload["range_gap_km"])  # type: ignore[arg-type]
        allowed_kms.extend([gkm, abs(gkm)])

    band_km = facts_payload.get("realistic_range_band_km")
    if isinstance(band_km, list) and len(band_km) == 2:
        allowed_kms.extend([float(band_km[0]), float(band_km[1])])

    top_drivers = facts_payload.get("top_shap_drivers")
    if isinstance(top_drivers, list):
        for row in top_drivers:
            if not isinstance(row, dict):
                continue
            sv_raw = row.get("shap_pct") if row.get("shap_pct") is not None else row.get("soh_impact_pct")
            if sv_raw is not None:
                sv = float(sv_raw)
                allowed_pcts.extend([sv, abs(sv)])
            label = str(row.get("label") or row.get("factor") or "").lower()
            val = row.get("value")
            if isinstance(val, (int, float)) and not isinstance(val, bool):
                if ("share" in label or "frequency" in label) and 0.0 <= float(val) <= 1.0:
                    allowed_pcts.append(float(val) * 100.0)
                if "odometer" in label and facts_payload.get("odometer_km") is not None:
                    allowed_kms.append(float(val))

    widening = facts_payload.get("missing_inputs_widening_uncertainty")
    if isinstance(widening, list):
        for item in widening:
            if isinstance(item, dict) and item.get("extra_band_width_pct") is not None:
                ew = float(item["extra_band_width_pct"])
                allowed_pcts.extend([ew, abs(ew)])

    return allowed_pcts, allowed_kms


def verify_narrative_numbers(
    narrative: BuyerNarrative,
    facts_payload: dict[str, object],
    tol_pct: float = 0.55,
    tol_km: float = 1.5,
) -> tuple[bool, list[str]]:
    """Verify every % and km in narrative matches precomputed facts_payload (with rounding)."""
    if (
        not narrative.buyer_summary.strip()
        or not narrative.range_takeaway.strip()
        or not any(item.strip() for item in narrative.seller_checklist)
    ):
        return False, ["narrative missing required non-empty fields"]

    allowed_pcts, allowed_kms = build_allowed_report_numbers(facts_payload)
    full_text = "\n".join(
        [narrative.buyer_summary, narrative.range_takeaway, *narrative.seller_checklist]
    )
    found_pcts, found_kms = extract_percentages_and_kms(full_text)

    mismatches: list[str] = []
    for p in found_pcts:
        if not any(abs(p - a) <= tol_pct for a in allowed_pcts):
            mismatches.append(f"unmatched percentage {p}%")

    for k in found_kms:
        if not any(abs(k - a) <= tol_km for a in allowed_kms):
            mismatches.append(f"unmatched distance {k} km")

    return len(mismatches) == 0, mismatches


def _fallback_buyer_narrative(
    evaluation: BatteryEvaluation,
    shrinking: ShrinkingUncertaintyResult | None,
    reason: str = "Template report used (Gemini API key not configured).",
) -> BuyerNarrative:
    """Deterministic plain-language report & checklist when Gemini is unavailable."""
    est = evaluation.range_estimate
    top_drivers = evaluation.shap_result.contributions.head(3)
    driver_phrases = [
        f"{row['label']} ({row['shap_pct']:+.1f}%)"
        for _, row in top_drivers.iterrows()
    ]

    summary = (
        f"Based on the trained ML model, this vehicle's estimated battery State of Health "
        f"is {est.soh_point_pct:.1f}% (uncertainty band {est.soh_low_pct:.1f}%–{est.soh_high_pct:.1f}%). "
        f"Top model drivers were: {', '.join(driver_phrases)}."
    )

    if est.dashboard_claimed_km is not None and est.range_gap_km is not None:
        range_takeaway = (
            f"Dashboard claims {est.dashboard_claimed_km:.0f} km, while realistic range under "
            f"your selected conditions ({evaluation.conditions.driving_temp_c:.0f}°C, "
            f"{evaluation.conditions.speed_kmh:.0f} km/h, "
            f"AC {'ON' if evaluation.conditions.ac_on else 'OFF'}) is "
            f"{est.range_point_km:.0f} km ({est.range_low_km:.0f}–{est.range_high_km:.0f} km)."
        )
    else:
        range_takeaway = (
            f"Realistic driving range under your selected conditions is "
            f"{est.range_point_km:.0f} km ({est.range_low_km:.0f}–{est.range_high_km:.0f} km) "
            f"at {est.consumption_kwh_per_km * 1000:.0f} Wh/km."
        )

    checklist: list[str] = []
    if shrinking and shrinking.widening_drivers:
        for drv in shrinking.widening_drivers:
            q = REQUIRED_FOLLOWUP_TEMPLATES.get(
                drv.feature, f"Can the seller confirm {drv.label}?"
            )
            checklist.append(
                f"{q} (currently adds ~{drv.extra_width_pct:.1f}% SoH uncertainty)"
            )
    else:
        checklist = [
            "Ask for a recent OBD-II / dealer battery State-of-Health printout or full 100%->10% trip log.",
            "Confirm typical daily charge limit (80% vs 100%) and DC fast-charging frequency.",
            "Ask whether the vehicle was parked outdoors in extreme heat or sub-zero winters.",
        ]

    return BuyerNarrative(
        buyer_summary=summary,
        range_takeaway=range_takeaway,
        seller_checklist=checklist,
        used_gemini=False,
        used_template_fallback=True,
        fallback_reason=reason,
    )


def build_facts_payload(
    evaluation: BatteryEvaluation,
    shrinking: ShrinkingUncertaintyResult | None = None,
) -> dict[str, object]:
    """Assemble the strictly deterministic precomputed facts payload for reporting."""
    est = evaluation.range_estimate
    shap_rows = evaluation.shap_result.contributions[
        ["label", "value", "shap_pct"]
    ].to_dict(orient="records")

    widening_payload = (
        [
            {
                "missing_feature": d.label,
                "extra_band_width_pct": round(d.extra_width_pct, 2),
            }
            for d in shrinking.widening_drivers
        ]
        if shrinking
        else []
    )

    odo_raw = evaluation.inputs.get("odometer_km")
    odometer_val = (
        round(float(odo_raw), 0)
        if isinstance(odo_raw, (int, float)) and odo_raw == odo_raw
        else None
    )

    return {
        "predicted_soh_pct": round(est.soh_point_pct, 1),
        "soh_uncertainty_band_pct": [
            round(est.soh_low_pct, 1),
            round(est.soh_high_pct, 1),
        ],
        "realistic_range_km": round(est.range_point_km, 0),
        "realistic_range_band_km": [
            round(est.range_low_km, 0),
            round(est.range_high_km, 0),
        ],
        "dashboard_claimed_km": (
            round(est.dashboard_claimed_km, 0)
            if est.dashboard_claimed_km is not None
            else None
        ),
        "range_gap_km": (
            round(est.range_gap_km, 0) if est.range_gap_km is not None else None
        ),
        "range_gap_pct": (
            round(est.range_gap_pct, 1) if est.range_gap_pct is not None else None
        ),
        "odometer_km": odometer_val,
        "driving_conditions": {
            "temp_c": evaluation.conditions.driving_temp_c,
            "speed_kmh": evaluation.conditions.speed_kmh,
            "ac_on": evaluation.conditions.ac_on,
            "consumption_wh_per_km": round(est.consumption_kwh_per_km * 1000, 0),
        },
        "top_shap_drivers": shap_rows[:5],
        "missing_inputs_widening_uncertainty": widening_payload,
    }


def generate_buyer_report(
    evaluation: BatteryEvaluation,
    shrinking: ShrinkingUncertaintyResult | None = None,
) -> BuyerNarrative:
    """Write a plain-language buyer report & seller checklist from model outputs."""
    client = _get_gemini_client()
    if client is None:
        return _fallback_buyer_narrative(
            evaluation,
            shrinking,
            reason="Template report used (no GEMINI_API_KEY configured).",
        )

    facts_payload = build_facts_payload(evaluation, shrinking)

    system_instruction = (
        "You are an objective used-EV buyer advisor. Summarize ONLY the supplied JSON "
        "numbers computed by BatteryLens's trained ML model and range formula. "
        "NEVER invent, adjust, or hallucinate any battery percentage, kWh, or km number. "
        "In seller_checklist, prioritize questions targeting the missing inputs with the "
        "largest extra_band_width_pct."
    )

    try:
        resp = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=[
                "Write a clear, plain-language buyer report and 3-5 prioritized seller questions "
                "based strictly on these computed facts:\n"
                + json.dumps(facts_payload, indent=2)
            ],
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                response_mime_type="application/json",
                response_schema=BuyerNarrative,
                temperature=0.2,
            ),
        )
        narrative = BuyerNarrative.model_validate_json(resp.text)
        ok, mismatches = verify_narrative_numbers(narrative, facts_payload)
        if not ok:
            return _fallback_buyer_narrative(
                evaluation,
                shrinking,
                reason=(
                    "Template report used (Gemini output failed numeric guard: "
                    + "; ".join(mismatches)
                    + ")."
                ),
            )
        narrative.used_gemini = True
        narrative.used_template_fallback = False
        narrative.fallback_reason = ""
        return narrative
    except Exception as exc:
        return _fallback_buyer_narrative(
            evaluation,
            shrinking,
            reason=f"Template report used (Gemini error: {exc}).",
        )


def main() -> None:
    sample_text = (
        "2021 EV Hatchback for sale, 74,500 km, 62 kWh battery. "
        "Dashboard shows 342 km range at full charge. Driven mostly in 26 C climate."
    )
    res = extract_listing_with_gemini(listing_text=sample_text)
    print("=== STAGE 8 EXTRACTION TEST ===")
    print(res.model_dump_json(indent=2))


if __name__ == "__main__":
    main()
