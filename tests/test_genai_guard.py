"""Unit tests for FIX 4: deterministic numeric guard on Gemini buyer reports.

Run:
    python -m unittest tests/test_genai_guard.py
"""

from __future__ import annotations

import json
import os
import unittest
from types import SimpleNamespace
from unittest.mock import patch

import pandas as pd

from src.explain import LocalShapResult
from src.genai_layer import (
    BuyerNarrative,
    build_facts_payload,
    extract_listing_with_gemini,
    generate_buyer_report,
    verify_narrative_numbers,
)
from src.predictor import BatteryEvaluation
from src.range_model import RangeConditions, RangeEstimate
from src.shrinking_uncertainty import BandWideningDriver, ShrinkingUncertaintyResult


def _sample_evaluation() -> tuple[BatteryEvaluation, ShrinkingUncertaintyResult]:
    cond = RangeConditions(driving_temp_c=15.0, speed_kmh=90.0, ac_on=True)
    est = RangeEstimate(
        soh_point_pct=81.4,
        soh_low_pct=75.2,
        soh_high_pct=87.6,
        usable_kwh_point=48.84,
        consumption_kwh_per_km=0.20,
        temp_penalty_factor=1.08,
        climate_load_kw=0.9,
        range_point_km=244.0,
        range_low_km=226.0,
        range_high_km=263.0,
        dashboard_claimed_km=340.0,
        range_gap_km=96.0,
        range_gap_pct=28.2,
    )
    contrib = pd.DataFrame(
        [
            {
                "feature": "odometer_km",
                "label": "Odometer (km)",
                "value": 68000.0,
                "shap_pct": -5.4,
                "abs_shap": 5.4,
            },
            {
                "feature": "vehicle_age_years",
                "label": "Vehicle age (years)",
                "value": 4.0,
                "shap_pct": -2.1,
                "abs_shap": 2.1,
            },
            {
                "feature": "avg_climate_temp_c",
                "label": "Climate temperature (°C)",
                "value": 24.0,
                "shap_pct": 1.2,
                "abs_shap": 1.2,
            },
        ]
    )
    shap_res = LocalShapResult(
        base_value_pct=87.7,
        predicted_soh_pct=81.4,
        contributions=contrib,
    )
    ev = BatteryEvaluation(
        inputs={
            "vehicle_age_years": 4.0,
            "odometer_km": 68000.0,
            "dc_fast_charge_share": 0.45,
            "pct_charges_to_100": 0.55,
            "avg_climate_temp_c": 24.0,
            "rated_capacity_kwh": 60.0,
            "chemistry": "NCA/LCO",
        },
        conditions=cond,
        range_estimate=est,
        shap_result=shap_res,
    )
    shrinking = ShrinkingUncertaintyResult(
        soh_point_pct=81.4,
        soh_low_pct=75.2,
        soh_high_pct=87.6,
        band_width_pct=12.4,
        known_features=["vehicle_age_years", "odometer_km", "rated_capacity_kwh", "chemistry"],
        missing_features=["dc_fast_charge_share"],
        widening_drivers=[
            BandWideningDriver(
                feature="dc_fast_charge_share",
                label="DC fast-charge share",
                width_with_missing_pct=14.2,
                width_if_known_pct=12.4,
                extra_width_pct=1.8,
            )
        ],
        progression_df=pd.DataFrame(),
    )
    return ev, shrinking


class _FakeModels:
    def __init__(self, response_payload: dict[str, object]) -> None:
        self._payload = response_payload

    def generate_content(self, **kwargs: object) -> object:
        return SimpleNamespace(text=json.dumps(self._payload))


class _FakeClient:
    def __init__(self, response_payload: dict[str, object]) -> None:
        self.models = _FakeModels(response_payload)


class TestGenaiNumericGuard(unittest.TestCase):
    def setUp(self) -> None:
        self._prev_key = os.environ.pop("GEMINI_API_KEY", None)

    def tearDown(self) -> None:
        if self._prev_key is not None:
            os.environ["GEMINI_API_KEY"] = self._prev_key

    def test_offline_without_api_key_uses_fallback(self) -> None:
        ev, shrinking = _sample_evaluation()
        ext = extract_listing_with_gemini("2021 EV, 74,500 km, 62 kWh, dashboard shows 342 km")
        self.assertFalse(ext.used_gemini)
        self.assertEqual(ext.odometer_km, 74500.0)
        self.assertEqual(ext.dashboard_claimed_km, 342.0)

        rep = generate_buyer_report(ev, shrinking)
        self.assertFalse(rep.used_gemini)
        self.assertTrue(rep.used_template_fallback)
        self.assertIn("81.4%", rep.buyer_summary)

    def test_passing_narrative_matches_facts(self) -> None:
        ev, shrinking = _sample_evaluation()
        facts = build_facts_payload(ev, shrinking)

        valid_payload = {
            "buyer_summary": (
                "The trained model estimates 81% SoH (band 75.2%-87.6%), "
                "driven by Odometer (68,000 km, -5.4%) and Vehicle age (-2.1%)."
            ),
            "range_takeaway": (
                "Dashboard claims 340 km, while realistic range at 90 km/h is "
                "244 km (band 226-263 km), a 96 km gap."
            ),
            "seller_checklist": [
                "Ask for DC fast-charge share (adds 1.8% SoH uncertainty).",
                "Confirm whether the car was regularly charged to 100%.",
            ],
        }
        narrative = BuyerNarrative(**valid_payload)
        ok, mismatches = verify_narrative_numbers(narrative, facts)
        self.assertTrue(ok, f"Expected valid numbers to pass, got mismatches: {mismatches}")

        with patch("src.genai_layer._get_gemini_client", return_value=_FakeClient(valid_payload)):
            result = generate_buyer_report(ev, shrinking)

        self.assertTrue(result.used_gemini)
        self.assertFalse(result.used_template_fallback)
        self.assertIn("244 km", result.range_takeaway)

    def test_failing_hallucinated_numbers_triggers_template_fallback(self) -> None:
        ev, shrinking = _sample_evaluation()
        facts = build_facts_payload(ev, shrinking)

        bad_payload = {
            "buyer_summary": (
                "Battery health is 94.5% (band 91.0%-98.0%), which is near-new."
            ),
            "range_takeaway": (
                "Realistic range is 390 km even in winter highway driving."
            ),
            "seller_checklist": [
                "Ask about DC fast charging.",
            ],
        }
        bad_narrative = BuyerNarrative(**bad_payload)
        ok, mismatches = verify_narrative_numbers(bad_narrative, facts)
        self.assertFalse(ok)
        self.assertGreaterEqual(len(mismatches), 3)

        with patch("src.genai_layer._get_gemini_client", return_value=_FakeClient(bad_payload)):
            result = generate_buyer_report(ev, shrinking)

        self.assertFalse(result.used_gemini)
        self.assertTrue(result.used_template_fallback)
        self.assertIn("failed numeric guard", result.fallback_reason)
        # Ensure hallucinated numbers were discarded and deterministic model values remain
        self.assertNotIn("94.5%", result.buyer_summary)
        self.assertNotIn("390 km", result.range_takeaway)
        self.assertIn("81.4%", result.buyer_summary)
        self.assertIn("244 km", result.range_takeaway)

    def test_empty_and_missing_inputs_do_not_crash_and_block_invented_kms(self) -> None:
        empty_ext = extract_listing_with_gemini("")
        self.assertIsNone(empty_ext.vehicle_age_years)
        self.assertIsNone(empty_ext.odometer_km)
        self.assertEqual(len(empty_ext.missing_fields), 8)
        self.assertGreaterEqual(len(empty_ext.followup_questions), 5)

        # Missing dashboard_claimed_km and odometer_km in facts
        ev, shrinking = _sample_evaluation()
        ev_missing_dict = dict(ev.inputs)
        ev_missing_dict["odometer_km"] = float("nan")
        est_no_dash = ev.range_estimate.__class__(
            soh_point_pct=ev.range_estimate.soh_point_pct,
            soh_low_pct=ev.range_estimate.soh_low_pct,
            soh_high_pct=ev.range_estimate.soh_high_pct,
            usable_kwh_point=ev.range_estimate.usable_kwh_point,
            consumption_kwh_per_km=ev.range_estimate.consumption_kwh_per_km,
            temp_penalty_factor=ev.range_estimate.temp_penalty_factor,
            climate_load_kw=ev.range_estimate.climate_load_kw,
            range_point_km=ev.range_estimate.range_point_km,
            range_low_km=ev.range_estimate.range_low_km,
            range_high_km=ev.range_estimate.range_high_km,
            dashboard_claimed_km=None,
            range_gap_km=None,
            range_gap_pct=None,
        )
        ev_missing = BatteryEvaluation(
            inputs=ev_missing_dict,
            conditions=ev.conditions,
            range_estimate=est_no_dash,
            shap_result=ev.shap_result,
        )
        facts = build_facts_payload(ev_missing, shrinking)
        self.assertIsNone(facts["odometer_km"])
        self.assertIsNone(facts["dashboard_claimed_km"])

        # Gemini tries to invent a 68,000 km odometer or 340 km dashboard claim when missing
        invented = {
            "buyer_summary": "Estimated SoH is 81.4% (75.2%-87.6%) with 68,000 km driven.",
            "range_takeaway": "Dashboard claims 340 km vs 244 km realistic range.",
            "seller_checklist": ["Verify odometer history."],
        }
        ok, mismatches = verify_narrative_numbers(BuyerNarrative(**invented), facts)
        self.assertFalse(ok)
        self.assertTrue(any("68000" in m for m in mismatches))
        self.assertTrue(any("340" in m for m in mismatches))

    def test_out_of_range_inputs_sanitized_in_offline_and_gemini_extraction(self) -> None:
        # Offline regex with absurd/negative out-of-range numbers must not crash
        extreme_text = (
            "200 years old EV, 999,999 km odometer, 5 kWh battery, "
            "dashboard range 2500 km, -80 C climate, SolidState chemistry."
        )
        ext = extract_listing_with_gemini(extreme_text)
        self.assertIsNone(ext.vehicle_age_years)
        self.assertIsNone(ext.odometer_km)
        self.assertIsNone(ext.rated_capacity_kwh)
        self.assertIsNone(ext.dashboard_claimed_km)
        self.assertIsNone(ext.avg_climate_temp_c)
        self.assertIsNone(ext.chemistry)
        self.assertGreaterEqual(len(ext.warnings), 4)

        # Mocked Gemini returning out-of-range + percent-encoded ratio + extra SoH key
        bad_gemini_ext = {
            "vehicle_age_years": -3,
            "odometer_km": 1200000,
            "dc_fast_charge_share": 45,  # 45% -> normalized to 0.45
            "pct_charges_to_100": 150,   # invalid >100% -> dropped
            "avg_climate_temp_c": 95,
            "rated_capacity_kwh": 62,
            "chemistry": "lfp",
            "dashboard_claimed_km": -50,
            "predicted_soh_pct": 98.0,   # forbidden hallucination key ignored
            "followup_questions": [],
        }
        with patch("src.genai_layer._get_gemini_client", return_value=_FakeClient(bad_gemini_ext)):
            sanitized = extract_listing_with_gemini("sample listing")

        self.assertTrue(sanitized.used_gemini)
        self.assertIsNone(sanitized.vehicle_age_years)
        self.assertIsNone(sanitized.odometer_km)
        self.assertAlmostEqual(sanitized.dc_fast_charge_share or 0.0, 0.45, places=3)
        self.assertIsNone(sanitized.pct_charges_to_100)
        self.assertIsNone(sanitized.avg_climate_temp_c)
        self.assertEqual(sanitized.rated_capacity_kwh, 62.0)
        self.assertEqual(sanitized.chemistry, "LFP")
        self.assertIsNone(sanitized.dashboard_claimed_km)
        self.assertGreaterEqual(len(sanitized.warnings), 4)

    def test_100_percent_charge_habit_vs_fake_100_percent_soh(self) -> None:
        ev, shrinking = _sample_evaluation()
        facts = build_facts_payload(ev, shrinking)

        habit_ok = BuyerNarrative(
            buyer_summary="Estimated SoH is 81.4% (75.2%-87.6%).",
            range_takeaway="Realistic range is 244 km (226-263 km).",
            seller_checklist=["Ask if the owner regularly charged to 100% SOC."],
        )
        ok, mismatches = verify_narrative_numbers(habit_ok, facts)
        self.assertTrue(ok, f"Unexpected mismatches: {mismatches}")

        fake_soh = BuyerNarrative(
            buyer_summary="Battery SoH is 100% (like brand new).",
            range_takeaway="Realistic range is 244 km.",
            seller_checklist=["Ask for service records."],
        )
        ok_bad, mismatches_bad = verify_narrative_numbers(fake_soh, facts)
        self.assertFalse(ok_bad)
        self.assertTrue(any("100.0%" in m for m in mismatches_bad))


if __name__ == "__main__":
    unittest.main()
