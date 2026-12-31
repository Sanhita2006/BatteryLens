"""Stage 2 Baseline SoH Model using only vehicle age and odometer.

Trains a deterministic Ridge regression pipeline on the battery-grouped
train split and evaluates MAE and RMSE on both train and test splits.

Usage:
    python -m src.baseline_model
"""

from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, root_mean_squared_error
from sklearn.model_selection import LeaveOneGroupOut
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from src.config import (
    BASELINE_FEATURES,
    BASELINE_METRICS_PATH,
    BASELINE_MODEL_PATH,
    GROUP_COL,
    NASA_FEATURES_CSV,
    RANDOM_SEED,
    TARGET_COL,
)


def evaluate_predictions(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float]:
    """Compute MAE and RMSE in SoH percentage points."""
    return {
        "mae": float(mean_absolute_error(y_true, y_pred)),
        "rmse": float(root_mean_squared_error(y_true, y_pred)),
    }


def _build_baseline_pipeline() -> Pipeline:
    return Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
            ("regressor", Ridge(alpha=1.0, random_state=RANDOM_SEED)),
        ]
    )


def train_baseline_model(
    features_csv: Path = NASA_FEATURES_CSV,
    model_path: Path = BASELINE_MODEL_PATH,
    metrics_path: Path = BASELINE_METRICS_PATH,
) -> dict[str, object]:
    """Fit baseline age+odometer Ridge model, evaluate, and save artifacts."""
    if not features_csv.exists():
        raise FileNotFoundError(
            f"Features file not found at {features_csv}. "
            "Run `python -m src.features` first."
        )

    df = pd.read_csv(features_csv)
    train_df = df.loc[df["split"] == "train"].copy()
    test_df = df.loc[df["split"] == "test"].copy()

    X_train = train_df[BASELINE_FEATURES]
    y_train = train_df[TARGET_COL].to_numpy()
    groups_train = train_df[GROUP_COL].to_numpy()
    X_test = test_df[BASELINE_FEATURES]
    y_test = test_df[TARGET_COL].to_numpy()

    # Leave-One-Battery-Out CV across training batteries
    logo = LeaveOneGroupOut()
    oof_preds = np.full(shape=len(train_df), fill_value=np.nan, dtype=float)
    for tr_idx, val_idx in logo.split(X_train, y_train, groups=groups_train):
        fold_pipe = _build_baseline_pipeline()
        fold_pipe.fit(X_train.iloc[tr_idx], y_train[tr_idx])
        oof_preds[val_idx] = fold_pipe.predict(X_train.iloc[val_idx])
    lobo_cv_metrics = evaluate_predictions(y_train, oof_preds)

    pipeline = _build_baseline_pipeline()
    pipeline.fit(X_train, y_train)

    train_pred = pipeline.predict(X_train)
    test_pred = pipeline.predict(X_test)

    train_metrics = evaluate_predictions(y_train, train_pred)
    test_metrics = evaluate_predictions(y_test, test_pred)

    reg: Ridge = pipeline.named_steps["regressor"]
    metrics_payload = {
        "model_name": "baseline_ridge_age_odometer",
        "features": BASELINE_FEATURES,
        "random_seed": RANDOM_SEED,
        "n_train_rows": int(len(train_df)),
        "n_test_rows": int(len(test_df)),
        "n_train_batteries": int(train_df["battery_id"].nunique()),
        "n_test_batteries": int(test_df["battery_id"].nunique()),
        "intercept": float(reg.intercept_),
        "standardized_coefficients": {
            feat: float(coef)
            for feat, coef in zip(BASELINE_FEATURES, reg.coef_)
        },
        "lobo_cv": lobo_cv_metrics,
        "train": train_metrics,
        "test": test_metrics,
    }

    model_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(pipeline, model_path)
    with open(metrics_path, "w", encoding="utf-8") as f:
        json.dump(metrics_payload, f, indent=2)

    print("=== STAGE 2 BASELINE MODEL (AGE + ODOMETER ONLY) ===")
    print(f"Features: {BASELINE_FEATURES}")
    print(
        f"Train rows: {len(train_df)} ({train_df['battery_id'].nunique()} batteries) | "
        f"Test rows: {len(test_df)} ({test_df['battery_id'].nunique()} batteries)"
    )
    print(
        f"Train MAE: {train_metrics['mae']:.3f}% | Train RMSE: {train_metrics['rmse']:.3f}%"
    )
    print(
        f"LOBO  MAE: {lobo_cv_metrics['mae']:.3f}% | LOBO  RMSE: {lobo_cv_metrics['rmse']:.3f}%"
    )
    print(
        f"Test  MAE: {test_metrics['mae']:.3f}% | Test  RMSE: {test_metrics['rmse']:.3f}%"
    )
    print(f"Intercept: {reg.intercept_:.3f}%")
    print(
        "Standardized coefficients: "
        + ", ".join(
            f"{feat}={coef:.3f}" for feat, coef in zip(BASELINE_FEATURES, reg.coef_)
        )
    )
    print(f"Saved baseline model to: {model_path}")
    print(f"Saved baseline metrics to: {metrics_path}")
    return metrics_payload


def main() -> None:
    train_baseline_model()


if __name__ == "__main__":
    main()
