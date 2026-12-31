"""Stage 4 Uncertainty Estimation via Leave-One-Battery-Out (LOBO) CV Residual Conformal.

Replaces the noisy 15-fit / 6-calibration single split (which produced 99.4%/100%
over-coverage and 70-90% wide bands) with Leave-One-Battery-Out cross-validation
residuals across all 21 training batteries (strictly disjoint from the 8 held-out
test batteries). Reports empirical coverage and mean width on held-out test
batteries for both 80% and 90% targets without tuning against the test set.

Usage:
    python -m src.uncertainty
"""

from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.model_selection import LeaveOneGroupOut
from sklearn.pipeline import Pipeline
from xgboost import XGBRegressor
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer

from src.config import (
    BUYER_VISIBLE_FEATURES,
    BUYER_VISIBLE_NUMERIC_FEATURES,
    GROUP_COL,
    MAIN_MODEL_PATH,
    NASA_FEATURES_CSV,
    RANDOM_SEED,
    TARGET_COL,
    TARGET_INTERVAL_COVERAGE,
    UNCERTAINTY_METRICS_PATH,
    UNCERTAINTY_MODEL_PATH,
    UNCERTAINTY_TARGET_COVERAGES,
)
from src.train_soh_model import build_xgb_pipeline


def build_quantile_pipeline(
    quantile_alpha: float,
    random_seed: int = RANDOM_SEED,
) -> Pipeline:
    """Create preprocessing + regularized XGBoost quantile regression pipeline."""
    numeric_transformer = SimpleImputer(strategy="median")
    preprocessor = ColumnTransformer(
        transformers=[("num", numeric_transformer, BUYER_VISIBLE_NUMERIC_FEATURES)],
        verbose_feature_names_out=True,
    )
    regressor = XGBRegressor(
        n_estimators=100,
        max_depth=2,
        learning_rate=0.05,
        subsample=0.8,
        colsample_bytree=0.8,
        min_child_weight=15,
        reg_lambda=5.0,
        reg_alpha=1.0,
        objective="reg:quantileerror",
        quantile_alpha=quantile_alpha,
        random_state=random_seed,
        n_jobs=-1,
    )
    return Pipeline(
        steps=[
            ("preprocessor", preprocessor),
            ("regressor", regressor),
        ]
    )


def compute_interval_metrics(
    y_true: np.ndarray,
    lower: np.ndarray,
    upper: np.ndarray,
) -> dict[str, float]:
    """Compute empirical interval coverage (0..1) and mean/median width (% SoH)."""
    inside = (y_true >= lower) & (y_true <= upper)
    widths = np.maximum(0.0, upper - lower)
    return {
        "coverage": float(np.mean(inside)),
        "mean_width_pct": float(np.mean(widths)),
        "median_width_pct": float(np.median(widths)),
    }


def predict_cqr_interval(
    artifact: dict[str, object],
    X: pd.DataFrame,
) -> tuple[np.ndarray, np.ndarray]:
    """Predict calibrated [lower, upper] SoH (%) interval for input rows."""
    q_hat = float(artifact["conformal_q_hat"])  # type: ignore[arg-type]
    if "point_pipeline" in artifact:
        point_model: Pipeline = artifact["point_pipeline"]  # type: ignore[assignment]
        pts = np.clip(point_model.predict(X), 0.0, 100.0)
        low = np.clip(pts - q_hat, 0.0, 100.0)
        high = np.clip(pts + q_hat, 0.0, 100.0)
        return low, high

    q_low_model: Pipeline = artifact["q_low_pipeline"]  # type: ignore[assignment]
    q_high_model: Pipeline = artifact["q_high_pipeline"]  # type: ignore[assignment]
    raw_low = q_low_model.predict(X)
    raw_high = q_high_model.predict(X)
    ordered_low = np.minimum(raw_low, raw_high)
    ordered_high = np.maximum(raw_low, raw_high)
    return (
        np.clip(ordered_low - q_hat, 0.0, 100.0),
        np.clip(ordered_high + q_hat, 0.0, 100.0),
    )


def _calibrate_for_target(
    train_df: pd.DataFrame,
    test_df: pd.DataFrame,
    oof_point: np.ndarray,
    full_point_pipeline: Pipeline,
    target_coverage: float,
) -> tuple[dict[str, object], dict[str, object]]:
    """Calibrate symmetric conformal interval using LOBO CV residuals and compare vs raw quantile."""
    X_train = train_df[BUYER_VISIBLE_FEATURES]
    y_train = train_df[TARGET_COL].to_numpy()
    X_test = test_df[BUYER_VISIBLE_FEATURES]
    y_test = test_df[TARGET_COL].to_numpy()

    alpha = 1.0 - target_coverage
    q_low_alpha = alpha / 2.0
    q_high_alpha = 1.0 - (alpha / 2.0)

    # Raw quantile baseline on full train (for side-by-side comparison)
    q_low_pipeline = build_quantile_pipeline(q_low_alpha, random_seed=RANDOM_SEED)
    q_high_pipeline = build_quantile_pipeline(q_high_alpha, random_seed=RANDOM_SEED)
    q_low_pipeline.fit(X_train, y_train)
    q_high_pipeline.fit(X_train, y_train)

    raw_test_lo_all = q_low_pipeline.predict(X_test)
    raw_test_hi_all = q_high_pipeline.predict(X_test)
    raw_test_low = np.clip(np.minimum(raw_test_lo_all, raw_test_hi_all), 0.0, 100.0)
    raw_test_high = np.clip(np.maximum(raw_test_lo_all, raw_test_hi_all), 0.0, 100.0)
    raw_test_metrics = compute_interval_metrics(y_test, raw_test_low, raw_test_high)

    # Conformal calibration from LOBO CV absolute residuals
    cv_residuals = np.abs(y_train - oof_point)
    conformal_q_hat = float(np.quantile(cv_residuals, target_coverage))

    artifact: dict[str, object] = {
        "method": "lobo_cv_residual_conformal",
        "q_low_alpha": q_low_alpha,
        "q_high_alpha": q_high_alpha,
        "target_coverage": target_coverage,
        "conformal_q_hat": conformal_q_hat,
        "point_pipeline": full_point_pipeline,
    }

    oof_lo = np.clip(oof_point - conformal_q_hat, 0.0, 100.0)
    oof_hi = np.clip(oof_point + conformal_q_hat, 0.0, 100.0)
    oof_cal_metrics = compute_interval_metrics(y_train, oof_lo, oof_hi)

    cal_test_low, cal_test_high = predict_cqr_interval(artifact, X_test)
    cal_test_metrics = compute_interval_metrics(y_test, cal_test_low, cal_test_high)

    test_diag = test_df[[GROUP_COL, "avg_climate_temp_c"]].copy()
    test_diag["y_true"] = y_test
    test_diag["cal_low"] = cal_test_low
    test_diag["cal_high"] = cal_test_high
    per_battery_rows = []
    for bid, grp in test_diag.groupby(GROUP_COL):
        m = compute_interval_metrics(
            grp["y_true"].to_numpy(),
            grp["cal_low"].to_numpy(),
            grp["cal_high"].to_numpy(),
        )
        per_battery_rows.append(
            {
                "battery_id": bid,
                "ambient_temp_c": float(grp["avg_climate_temp_c"].iloc[0]),
                "n_cycles": int(len(grp)),
                "coverage": m["coverage"],
                "mean_width_pct": m["mean_width_pct"],
            }
        )

    target_metrics: dict[str, object] = {
        "target_coverage": target_coverage,
        "q_low_alpha": q_low_alpha,
        "q_high_alpha": q_high_alpha,
        "conformal_q_hat_pct": conformal_q_hat,
        "oof_lobo_cv": oof_cal_metrics,
        "raw_quantile_test": raw_test_metrics,
        "cqr_calibrated_test": cal_test_metrics,
        "per_test_battery": per_battery_rows,
    }
    return artifact, target_metrics


def train_uncertainty_models(
    features_csv: Path = NASA_FEATURES_CSV,
    model_path: Path = UNCERTAINTY_MODEL_PATH,
    metrics_path: Path = UNCERTAINTY_METRICS_PATH,
    primary_target_coverage: float = TARGET_INTERVAL_COVERAGE,
    target_coverages: tuple[float, ...] = UNCERTAINTY_TARGET_COVERAGES,
) -> dict[str, object]:
    """Calibrate 80% and 90% conformal intervals using 21-fold LOBO CV residuals."""
    if not features_csv.exists():
        raise FileNotFoundError(
            f"Features file not found at {features_csv}. "
            "Run `python -m src.features` first."
        )

    df = pd.read_csv(features_csv)
    train_df = df.loc[df["split"] == "train"].copy()
    test_df = df.loc[df["split"] == "test"].copy()

    train_batteries = sorted(train_df[GROUP_COL].unique().tolist())
    test_batteries = sorted(test_df[GROUP_COL].unique().tolist())
    assert set(train_batteries).isdisjoint(set(test_batteries)), (
        "Data leakage detected: train and test share battery IDs!"
    )

    X_train = train_df[BUYER_VISIBLE_FEATURES]
    y_train = train_df[TARGET_COL].to_numpy()
    groups_train = train_df[GROUP_COL].to_numpy()

    # Compute out-of-fold predictions via Leave-One-Battery-Out CV on training batteries
    logo = LeaveOneGroupOut()
    oof_point = np.full(shape=len(train_df), fill_value=np.nan, dtype=float)
    for tr_idx, val_idx in logo.split(X_train, y_train, groups=groups_train):
        fold_pipe = build_xgb_pipeline(random_seed=RANDOM_SEED)
        fold_pipe.fit(X_train.iloc[tr_idx], y_train[tr_idx])
        oof_point[val_idx] = np.clip(
            fold_pipe.predict(X_train.iloc[val_idx]), 0.0, 100.0
        )

    if MAIN_MODEL_PATH.exists():
        full_point_pipeline = joblib.load(MAIN_MODEL_PATH)
    else:
        full_point_pipeline = build_xgb_pipeline(random_seed=RANDOM_SEED)
        full_point_pipeline.fit(X_train, y_train)

    targets_summary: dict[str, dict[str, object]] = {}
    primary_artifact: dict[str, object] | None = None
    primary_metrics: dict[str, object] | None = None

    print("=== STAGE 4 UNCERTAINTY ESTIMATION (LOBO CV RESIDUAL CONFORMAL) ===")
    print(
        f"Calibration pool (21-fold LOBO CV): {len(train_batteries)} batteries ({len(train_df)} rows)"
    )
    print(
        f"Held-out test batteries:            {len(test_batteries)} batteries ({len(test_df)} rows)"
    )

    for cov in target_coverages:
        artifact, t_metrics = _calibrate_for_target(
            train_df=train_df,
            test_df=test_df,
            oof_point=oof_point,
            full_point_pipeline=full_point_pipeline,
            target_coverage=float(cov),
        )
        key = f"{int(round(cov * 100))}%"
        targets_summary[key] = t_metrics
        if abs(cov - primary_target_coverage) < 1e-6:
            primary_artifact = artifact
            primary_metrics = t_metrics

        raw_m = t_metrics["raw_quantile_test"]
        cal_m = t_metrics["cqr_calibrated_test"]
        oof_m = t_metrics["oof_lobo_cv"]
        print(f"\nTarget {key} (LOBO CV Residual Conformal):")
        print(
            f"  Calibrated half-width (q_hat): +/-{t_metrics['conformal_q_hat_pct']:.3f}% SoH"
        )
        print(
            f"  LOBO OOF (21 cells) -> Coverage: {oof_m['coverage']*100:.1f}% | "
            f"Mean Width: {oof_m['mean_width_pct']:.2f}% SoH"
        )
        print(
            f"  Raw Quantile Test   -> Coverage: {raw_m['coverage']*100:.1f}% | "
            f"Mean Width: {raw_m['mean_width_pct']:.2f}% SoH"
        )
        print(
            f"  Calibrated Test     -> Coverage: {cal_m['coverage']*100:.1f}% | "
            f"Mean Width: {cal_m['mean_width_pct']:.2f}% SoH"
        )

    if primary_artifact is None or primary_metrics is None:
        primary_artifact, primary_metrics = _calibrate_for_target(
            train_df=train_df,
            test_df=test_df,
            oof_point=oof_point,
            full_point_pipeline=full_point_pipeline,
            target_coverage=primary_target_coverage,
        )

    primary_artifact["targets_q_hat"] = {
        k: float(v["conformal_q_hat_pct"]) for k, v in targets_summary.items()
    }

    metrics_payload: dict[str, object] = {
        "method": "lobo_cv_residual_conformal",
        "random_seed": RANDOM_SEED,
        "fit_batteries": train_batteries,
        "cal_batteries": train_batteries,
        "test_batteries": test_batteries,
        "n_fit_batteries": len(train_batteries),
        "n_cal_batteries": len(train_batteries),
        "n_test_batteries": len(test_batteries),
        "n_fit_rows": int(len(train_df)),
        "n_cal_rows": int(len(train_df)),
        "n_test_rows": int(len(test_df)),
        "target_coverage": primary_metrics["target_coverage"],
        "q_low_alpha": primary_metrics["q_low_alpha"],
        "q_high_alpha": primary_metrics["q_high_alpha"],
        "conformal_q_hat_pct": primary_metrics["conformal_q_hat_pct"],
        "oof_lobo_cv": primary_metrics["oof_lobo_cv"],
        "raw_quantile_test": primary_metrics["raw_quantile_test"],
        "cqr_calibrated_test": primary_metrics["cqr_calibrated_test"],
        "per_test_battery": primary_metrics["per_test_battery"],
        "targets": targets_summary,
    }

    model_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(primary_artifact, model_path)
    with open(metrics_path, "w", encoding="utf-8") as f:
        json.dump(metrics_payload, f, indent=2)

    print("\nPer-battery calibrated test coverage (80% primary model):")
    diag_df = pd.DataFrame(primary_metrics["per_test_battery"])
    diag_df["coverage_pct"] = (diag_df["coverage"] * 100.0).round(1)
    print(
        diag_df[
            ["battery_id", "ambient_temp_c", "n_cycles", "coverage_pct", "mean_width_pct"]
        ].to_string(index=False)
    )
    print(f"\nSaved uncertainty models to: {model_path}")
    print(f"Saved uncertainty metrics to: {metrics_path}")
    return metrics_payload


def main() -> None:
    train_uncertainty_models()


if __name__ == "__main__":
    main()
