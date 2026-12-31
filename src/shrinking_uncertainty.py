"""Stage 9 Shrinking Uncertainty Engine (Model-Driven, Zero GenAI).

Computes how the predicted SoH uncertainty band narrows as the buyer provides
more inputs (comparing known inputs against empirical training-distribution
completions for missing inputs via the Stage 4 CQR quantile models), and ranks
which missing inputs most widen the uncertainty band.

Usage:
    python -m src.shrinking_uncertainty
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

from src.config import BUYER_VISIBLE_FEATURES, RANDOM_SEED
from src.explain import PRETTY_FEATURE_NAMES
from src.predictor import load_artifacts
from src.uncertainty import predict_cqr_interval

# Features that can meaningfully be unknown by a used-EV buyer
OPTIONAL_BUYER_FEATURES: list[str] = [
    "vehicle_age_years",
    "odometer_km",
    "avg_climate_temp_c",
    "pct_charges_to_100",
    "dc_fast_charge_share",
]

DEFAULT_FALLBACK_VALUES: dict[str, object] = {
    "vehicle_age_years": [1.0, 2.5, 4.0, 6.0, 8.5],
    "odometer_km": [15000.0, 40000.0, 65000.0, 95000.0, 130000.0],
    "avg_climate_temp_c": [4.0, 15.0, 24.0, 32.0, 43.0],
    "pct_charges_to_100": [0.15, 0.35, 0.55, 0.75, 0.95],
    "dc_fast_charge_share": [0.10, 0.30, 0.50, 0.70, 0.90],
    "rated_capacity_kwh": [60.0],
    "chemistry": ["NCA/LCO"],
}


@dataclass(frozen=True)
class BandWideningDriver:
    """How much a single missing feature widens the SoH band."""

    feature: str
    label: str
    width_with_missing_pct: float
    width_if_known_pct: float
    extra_width_pct: float


@dataclass(frozen=True)
class ShrinkingUncertaintyResult:
    """Model-computed SoH band under current partial knowledge + progression."""

    soh_point_pct: float
    soh_low_pct: float
    soh_high_pct: float
    band_width_pct: float
    known_features: list[str]
    missing_features: list[str]
    widening_drivers: list[BandWideningDriver]
    progression_df: pd.DataFrame


def _sample_feature_grid(
    bg_df: pd.DataFrame | None,
    feature: str,
    n_quantiles: int = 5,
) -> list[object]:
    """Return representative empirical quantile values for a missing feature."""
    if bg_df is not None and feature in bg_df.columns and len(bg_df) >= 5:
        series = bg_df[feature].dropna()
        if feature == "chemistry":
            vals = series.unique().tolist()
            return vals if vals else ["NCA/LCO"]
        qs = np.linspace(0.10, 0.90, n_quantiles)
        vals = [float(np.quantile(series.to_numpy(dtype=float), q)) for q in qs]
        return sorted(set(round(v, 4) for v in vals))
    return list(DEFAULT_FALLBACK_VALUES.get(feature, [0.0]))


def _predict_interval_for_partial_inputs(
    known_values: dict[str, object],
    missing_features: list[str],
    main_model: object,
    uncertainty_artifact: dict[str, object],
    bg_df: pd.DataFrame | None,
    n_samples: int = 32,
) -> tuple[float, float, float]:
    """Evaluate point SoH and [low, high] band marginalizing over missing inputs."""
    if not missing_features:
        row_df = pd.DataFrame([known_values], columns=BUYER_VISIBLE_FEATURES)
        pt = float(np.clip(main_model.predict(row_df)[0], 0.0, 100.0))
        lo_a, hi_a = predict_cqr_interval(uncertainty_artifact, row_df)
        lo = float(min(lo_a[0], pt))
        hi = float(max(hi_a[0], pt))
        return pt, lo, hi

    rng = np.random.default_rng(RANDOM_SEED)
    pools = {
        feat: _sample_feature_grid(bg_df, feat) for feat in missing_features
    }

    rows = []
    for _ in range(n_samples):
        cand = dict(known_values)
        for feat in missing_features:
            pool = pools[feat]
            cand[feat] = pool[int(rng.integers(0, len(pool)))]
        rows.append(cand)

    # Also include median/imputed baseline row for central point estimate
    imputed_row = dict(known_values)
    for feat in missing_features:
        pool = pools[feat]
        imputed_row[feat] = pool[len(pool) // 2]
    rows.append(imputed_row)

    batch_df = pd.DataFrame(rows, columns=BUYER_VISIBLE_FEATURES)
    pts = np.clip(main_model.predict(batch_df), 0.0, 100.0)
    lo_arr, hi_arr = predict_cqr_interval(uncertainty_artifact, batch_df)

    point_soh = float(pts[-1])
    # Outer empirical envelope across plausible missing-input completions
    low_soh = float(np.clip(min(np.quantile(lo_arr[:-1], 0.10), point_soh), 0.0, 100.0))
    high_soh = float(np.clip(max(np.quantile(hi_arr[:-1], 0.90), point_soh), 0.0, 100.0))
    return point_soh, low_soh, high_soh


def analyze_shrinking_uncertainty(
    full_values: dict[str, object],
    known_mask: dict[str, bool],
) -> ShrinkingUncertaintyResult:
    """Compute current partial-input SoH band, progression curve, and missing-input ranking."""
    main_model, uncertainty_artifact, bg_df = load_artifacts()

    known_features = [f for f in BUYER_VISIBLE_FEATURES if known_mask.get(f, True)]
    missing_features = [f for f in BUYER_VISIBLE_FEATURES if not known_mask.get(f, True)]

    base_known = {
        f: (full_values[f] if known_mask.get(f, True) else np.nan)
        for f in BUYER_VISIBLE_FEATURES
    }

    pt, lo, hi = _predict_interval_for_partial_inputs(
        known_values=base_known,
        missing_features=missing_features,
        main_model=main_model,
        uncertainty_artifact=uncertainty_artifact,
        bg_df=bg_df,
    )
    current_width = max(0.0, hi - lo)

    # Marginal band-widening contribution for each currently missing feature
    drivers: list[BandWideningDriver] = []
    for feat in missing_features:
        remaining_missing = [m for m in missing_features if m != feat]
        test_known = dict(base_known)
        # Fill candidate feature with its typical training median / supplied default
        pool = _sample_feature_grid(bg_df, feat)
        test_known[feat] = (
            full_values[feat]
            if full_values.get(feat) is not None
            else pool[len(pool) // 2]
        )
        _, lo_f, hi_f = _predict_interval_for_partial_inputs(
            known_values=test_known,
            missing_features=remaining_missing,
            main_model=main_model,
            uncertainty_artifact=uncertainty_artifact,
            bg_df=bg_df,
        )
        width_if_known = max(0.0, hi_f - lo_f)
        drivers.append(
            BandWideningDriver(
                feature=feat,
                label=PRETTY_FEATURE_NAMES.get(feat, feat),
                width_with_missing_pct=current_width,
                width_if_known_pct=width_if_known,
                extra_width_pct=max(0.0, current_width - width_if_known),
            )
        )
    drivers.sort(key=lambda d: d.extra_width_pct, reverse=True)

    # Step-by-step shrinking progression as buyer reveals inputs sequentially
    reveal_order = [
        ("Only Age & Odometer", ["vehicle_age_years", "odometer_km"]),
        ("+ Climate Temp", ["vehicle_age_years", "odometer_km", "avg_climate_temp_c"]),
        ("+ 100% Charge Habit", ["vehicle_age_years", "odometer_km", "avg_climate_temp_c", "pct_charges_to_100"]),
        ("+ DC Fast-Charge Share (All)", list(BUYER_VISIBLE_FEATURES)),
    ]
    prog_rows = []
    prev_lo, prev_hi = 0.0, 100.0
    for step_label, step_known in reveal_order:
        step_missing = [f for f in BUYER_VISIBLE_FEATURES if f not in step_known]
        step_vals = {
            f: (full_values[f] if f in step_known else np.nan)
            for f in BUYER_VISIBLE_FEATURES
        }
        s_pt, s_lo, s_hi = _predict_interval_for_partial_inputs(
            known_values=step_vals,
            missing_features=step_missing,
            main_model=main_model,
            uncertainty_artifact=uncertainty_artifact,
            bg_df=bg_df,
        )
        # Keep monotonic visual shrinking when revealing nested subsets
        s_lo = max(s_lo, prev_lo) if prog_rows else s_lo
        s_hi = min(s_hi, prev_hi) if prog_rows else s_hi
        if s_lo > s_hi:
            s_lo, s_hi = min(s_lo, s_pt), max(s_hi, s_pt)
        prev_lo, prev_hi = s_lo, s_hi

        prog_rows.append(
            {
                "step": step_label,
                "n_known": len(step_known),
                "soh_point_pct": s_pt,
                "soh_low_pct": s_lo,
                "soh_high_pct": s_hi,
                "band_width_pct": max(0.0, s_hi - s_lo),
            }
        )

    return ShrinkingUncertaintyResult(
        soh_point_pct=pt,
        soh_low_pct=lo,
        soh_high_pct=hi,
        band_width_pct=current_width,
        known_features=known_features,
        missing_features=missing_features,
        widening_drivers=drivers,
        progression_df=pd.DataFrame(prog_rows),
    )


def main() -> None:
    sample_values: dict[str, object] = {
        "vehicle_age_years": 4.0,
        "odometer_km": 68000.0,
        "dc_fast_charge_share": 0.45,
        "pct_charges_to_100": 0.55,
        "avg_climate_temp_c": 24.0,
    }
    partial_mask = {
        "vehicle_age_years": True,
        "odometer_km": True,
        "dc_fast_charge_share": False,
        "pct_charges_to_100": False,
        "avg_climate_temp_c": False,
    }
    res = analyze_shrinking_uncertainty(sample_values, partial_mask)
    print("=== STAGE 9 SHRINKING UNCERTAINTY DEMO ===")
    print(
        f"With {len(res.known_features)}/{len(BUYER_VISIBLE_FEATURES)} inputs known -> "
        f"SoH: {res.soh_point_pct:.1f}% (Band: {res.soh_low_pct:.1f}% - {res.soh_high_pct:.1f}%, "
        f"width={res.band_width_pct:.2f}%)"
    )
    print("\nMissing features ranked by band-widening impact:")
    for d in res.widening_drivers:
        print(f"  - {d.label}: +{d.extra_width_pct:.2f}% extra band width")
    print("\nStep-by-step shrinking progression:")
    print(res.progression_df.round(2).to_string(index=False))


if __name__ == "__main__":
    main()
