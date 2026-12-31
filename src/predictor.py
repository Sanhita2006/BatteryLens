"""Load the saved Python artifacts and evaluate one battery (SoH point + calibrated band + range + SHAP).

NOTE: Re-implemented (the module was missing). This is the PYTHON reference path used by the GenAI layer, the shrinking-
uncertainty analysis and the tests. The website does not call it: the website runs the exported tree ensemble in the
browser (src/lib/batteryEngine.ts).
"""

from __future__ import annotations

from dataclasses import dataclass

import joblib
import numpy as np
import pandas as pd

from src.config import (
    BUYER_VISIBLE_FEATURES,
    MAIN_MODEL_PATH,
    NASA_CHEMISTRY_LABEL,
    NASA_EQUIV_PACK_KWH,
    NASA_FEATURES_CSV,
    UNCERTAINTY_MODEL_PATH,
)
from src.explain import LocalShapResult, compute_local_shap
from src.range_model import RangeConditions, RangeEstimate, estimate_range
from src.uncertainty import predict_cqr_interval


@dataclass(frozen=True)
class BatteryEvaluation:
    inputs: dict[str, object]
    conditions: RangeConditions
    range_estimate: RangeEstimate
    shap_result: LocalShapResult


def load_artifacts():
    """Return (main_pipeline, uncertainty_artifact, training_background_df)."""
    for p in (MAIN_MODEL_PATH, UNCERTAINTY_MODEL_PATH, NASA_FEATURES_CSV):
        if not p.exists():
            raise FileNotFoundError(f"Missing pipeline artifact: {p}. Run `python run_pipeline.py` first.")
    main_model = joblib.load(MAIN_MODEL_PATH)
    unc = joblib.load(UNCERTAINTY_MODEL_PATH)
    feats = pd.read_csv(NASA_FEATURES_CSV)
    bg = feats.loc[feats["split"] == "train", BUYER_VISIBLE_FEATURES].reset_index(drop=True)
    return main_model, unc, bg


def typical_inputs() -> dict[str, object]:
    """Median of the training rows (real data), with the 60 kWh reference pack. Not a user vehicle."""
    _m, _u, bg = load_artifacts()
    med = bg.median()
    out: dict[str, object] = {f: float(med[f]) for f in BUYER_VISIBLE_FEATURES}
    out["rated_capacity_kwh"] = NASA_EQUIV_PACK_KWH
    out["chemistry"] = NASA_CHEMISTRY_LABEL
    return out


def evaluate_battery(
    inputs: dict[str, object],
    conditions: RangeConditions,
    dashboard_claimed_km: float | None = None,
    with_shap: bool = True,
) -> BatteryEvaluation:
    main_model, unc, bg = load_artifacts()
    x = pd.DataFrame([{f: inputs.get(f, np.nan) for f in BUYER_VISIBLE_FEATURES}], columns=BUYER_VISIBLE_FEATURES)
    point = float(np.clip(main_model.predict(x)[0], 0.0, 100.0))
    lo_a, hi_a = predict_cqr_interval(unc, x)
    low, high = float(min(lo_a[0], point)), float(max(hi_a[0], point))
    rated = float(inputs.get("rated_capacity_kwh", NASA_EQUIV_PACK_KWH))  # type: ignore[arg-type]
    est = estimate_range(point, low, high, rated, conditions, dashboard_claimed_km)
    if with_shap:
        shap_res = compute_local_shap(main_model, bg, x)
    else:
        shap_res = LocalShapResult(
            base_value_pct=float("nan"), predicted_soh_pct=point,
            contributions=pd.DataFrame(columns=["feature", "label", "value", "shap_pct", "abs_shap"]),
        )
    return BatteryEvaluation(inputs=dict(inputs), conditions=conditions, range_estimate=est, shap_result=shap_res)
