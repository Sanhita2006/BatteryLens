"""Stage 6: SHAP explanations for the saved XGBoost SoH model.

NOTE: Re-implemented (the module was missing). The website computes its own seeded permutation-sampling SHAP estimate in
TypeScript; this module is the Python reference using the `shap` library (interventional TreeExplainer over the training
background), so the two can be compared. Install `shap` and `matplotlib` (see requirements.txt).

Usage:
    python -m src.explain     # writes the three SHAP PNGs to reports/
"""

from __future__ import annotations

import sys
from dataclasses import dataclass

import numpy as np
import pandas as pd

from src.config import (
    BUYER_VISIBLE_FEATURES,
    SHAP_BEESWARM_PNG,
    SHAP_GLOBAL_PNG,
    SHAP_LOCAL_PNG,
)

PRETTY_FEATURE_NAMES: dict[str, str] = {
    "vehicle_age_years": "Vehicle age (years)",
    "odometer_km": "Odometer (km)",
    "dc_fast_charge_share": "DC fast-charge share",
    "pct_charges_to_100": "100% charge frequency",
    "avg_climate_temp_c": "Average climate temp (°C)",
}


@dataclass(frozen=True)
class LocalShapResult:
    base_value_pct: float
    predicted_soh_pct: float
    contributions: pd.DataFrame  # columns: feature, label, value, shap_pct, abs_shap (sorted by abs_shap desc)


def _explainer(pipeline, background: pd.DataFrame):
    import shap

    pre = pipeline.named_steps["preprocessor"]
    reg = pipeline.named_steps["regressor"]
    bg_t = pre.transform(background[BUYER_VISIBLE_FEATURES])
    return shap.TreeExplainer(reg, data=bg_t, feature_perturbation="interventional"), pre


def compute_local_shap(pipeline, background: pd.DataFrame, row: pd.DataFrame) -> LocalShapResult:
    """Local SHAP for one row (1-row DataFrame with BUYER_VISIBLE_FEATURES). base + sum(shap) = raw model output."""
    explainer, pre = _explainer(pipeline, background)
    x = row[BUYER_VISIBLE_FEATURES]
    xt = pre.transform(x)
    sv = np.asarray(explainer.shap_values(xt, check_additivity=False))[0]
    base = float(np.ravel(explainer.expected_value)[0])
    names = list(BUYER_VISIBLE_FEATURES)  # preprocessor keeps BUYER_VISIBLE_NUMERIC_FEATURES order
    frame = pd.DataFrame(
        {
            "feature": names,
            "label": [PRETTY_FEATURE_NAMES.get(f, f) for f in names],
            "value": [float(x.iloc[0][f]) for f in names],
            "shap_pct": sv.astype(float),
        }
    )
    frame["abs_shap"] = frame["shap_pct"].abs()
    frame = frame.sort_values("abs_shap", ascending=False).reset_index(drop=True)
    predicted = float(np.clip(pipeline.predict(x)[0], 0.0, 100.0))
    return LocalShapResult(base_value_pct=base, predicted_soh_pct=predicted, contributions=frame)


def main() -> int:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    import shap

    from src.predictor import load_artifacts

    try:
        pipeline, _unc, bg = load_artifacts()
    except FileNotFoundError as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        return 1
    explainer, pre = _explainer(pipeline, bg)
    sample = bg[BUYER_VISIBLE_FEATURES].sample(n=min(300, len(bg)), random_state=42)
    xt = pre.transform(sample)
    sv = explainer(xt)
    sv.feature_names = [PRETTY_FEATURE_NAMES.get(f, f) for f in BUYER_VISIBLE_FEATURES]
    for path, kind in ((SHAP_GLOBAL_PNG, "bar"), (SHAP_BEESWARM_PNG, "beeswarm"), (SHAP_LOCAL_PNG, "waterfall")):
        path.parent.mkdir(parents=True, exist_ok=True)
        plt.figure()
        if kind == "bar":
            shap.plots.bar(sv, show=False)
        elif kind == "beeswarm":
            shap.plots.beeswarm(sv, show=False)
        else:
            shap.plots.waterfall(sv[0], show=False)
        plt.tight_layout()
        plt.savefig(path, dpi=120)
        plt.close("all")
        print(f"Wrote {path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
