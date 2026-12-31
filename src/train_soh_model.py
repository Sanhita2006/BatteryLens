"""Stage 3 Main SoH Model (Regularized XGBoost) with Leave-One-Battery-Out CV.

Loads the battery-grouped train/test split from Stage 2, trains a strongly
regularized XGBRegressor using strictly the 5 active buyer-visible features
(excluding dead constant inputs rated_capacity_kwh and chemistry), runs
Leave-One-Battery-Out (LOBO) cross-validation grouped by `battery_id`,
compares MAE and RMSE against the Stage 2 Ridge baseline on the exact same
held-out test batteries, and saves the trained model to disk.

Usage:
    python -m src.train_soh_model
"""

from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.metrics import mean_absolute_error, root_mean_squared_error
from sklearn.model_selection import LeaveOneGroupOut
from sklearn.pipeline import Pipeline
from xgboost import XGBRegressor

from src.baseline_model import train_baseline_model
from src.config import (
    BASELINE_METRICS_PATH,
    BASELINE_MODEL_PATH,
    BUYER_VISIBLE_FEATURES,
    BUYER_VISIBLE_NUMERIC_FEATURES,
    GROUP_COL,
    INACTIVE_SOH_FEATURES,
    MAIN_MODEL_PATH,
    MODEL_COMPARISON_PATH,
    NASA_FEATURES_CSV,
    RANDOM_SEED,
    TARGET_COL,
)


def build_xgb_pipeline(random_seed: int = RANDOM_SEED) -> Pipeline:
    """Create preprocessing + strongly regularized XGBoost pipeline."""
    numeric_transformer = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="median")),
        ]
    )

    preprocessor = ColumnTransformer(
        transformers=[
            ("num", numeric_transformer, BUYER_VISIBLE_NUMERIC_FEATURES),
        ],
        verbose_feature_names_out=True,
    )

    # Regularized shallow trees (max_depth=2, high min_child_weight & L1/L2)
    # to eliminate 3.1% vs 8.4% overfitting across small cell populations.
    regressor = XGBRegressor(
        n_estimators=100,
        max_depth=2,
        learning_rate=0.05,
        subsample=0.8,
        colsample_bytree=0.8,
        min_child_weight=15,
        reg_lambda=5.0,
        reg_alpha=1.0,
        objective="reg:squarederror",
        random_state=random_seed,
        n_jobs=-1,
    )

    return Pipeline(
        steps=[
            ("preprocessor", preprocessor),
            ("regressor", regressor),
        ]
    )


def compute_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float]:
    """Return MAE and RMSE in SoH percentage points."""
    return {
        "mae": float(mean_absolute_error(y_true, y_pred)),
        "rmse": float(root_mean_squared_error(y_true, y_pred)),
    }


def train_main_soh_model(
    features_csv: Path = NASA_FEATURES_CSV,
    baseline_model_path: Path = BASELINE_MODEL_PATH,
    baseline_metrics_path: Path = BASELINE_METRICS_PATH,
    main_model_path: Path = MAIN_MODEL_PATH,
    comparison_path: Path = MODEL_COMPARISON_PATH,
) -> dict[str, object]:
    """Train and evaluate XGBoost SoH model using strict battery-group splits + LOBO CV."""
    if not features_csv.exists():
        raise FileNotFoundError(
            f"Features file not found at {features_csv}. "
            "Run `python -m src.features` first."
        )

    df = pd.read_csv(features_csv)
    train_df = df.loc[df["split"] == "train"].copy()
    test_df = df.loc[df["split"] == "test"].copy()

    # Enforce strict group separation by battery_id (never split by cycle)
    train_batteries = set(train_df[GROUP_COL].unique())
    test_batteries = set(test_df[GROUP_COL].unique())
    assert train_batteries.isdisjoint(test_batteries), (
        "Data leakage detected: train and test share battery IDs!"
    )

    # Always refresh baseline metrics so both models reflect identical split & CV protocol
    baseline_metrics = train_baseline_model(
        features_csv=features_csv,
        model_path=baseline_model_path,
        metrics_path=baseline_metrics_path,
    )

    X_train = train_df[BUYER_VISIBLE_FEATURES]
    y_train = train_df[TARGET_COL].to_numpy()
    groups_train = train_df[GROUP_COL].to_numpy()

    X_test = test_df[BUYER_VISIBLE_FEATURES]
    y_test = test_df[TARGET_COL].to_numpy()

    # Leave-One-Battery-Out (LOBO) cross-validation strictly on the 21 training batteries
    logo = LeaveOneGroupOut()
    n_train_folds = int(len(train_batteries))
    oof_train_preds = np.full(shape=len(train_df), fill_value=np.nan, dtype=float)
    for tr_idx, val_idx in logo.split(X_train, y_train, groups=groups_train):
        fold_pipe = build_xgb_pipeline(random_seed=RANDOM_SEED)
        fold_pipe.fit(X_train.iloc[tr_idx], y_train[tr_idx])
        oof_train_preds[val_idx] = np.clip(
            fold_pipe.predict(X_train.iloc[val_idx]), 0.0, 100.0
        )
    train_lobo_cv = compute_metrics(y_train, oof_train_preds)

    # Full-dataset 29-battery Leave-One-Battery-Out CV diagnostic (each cell evaluated out-of-fold)
    X_all = df[BUYER_VISIBLE_FEATURES]
    y_all = df[TARGET_COL].to_numpy()
    groups_all = df[GROUP_COL].to_numpy()
    oof_all_preds = np.full(shape=len(df), fill_value=np.nan, dtype=float)
    for tr_idx, val_idx in logo.split(X_all, y_all, groups=groups_all):
        fold_pipe = build_xgb_pipeline(random_seed=RANDOM_SEED)
        fold_pipe.fit(X_all.iloc[tr_idx], y_all[tr_idx])
        oof_all_preds[val_idx] = np.clip(
            fold_pipe.predict(X_all.iloc[val_idx]), 0.0, 100.0
        )
    all_lobo_cv = compute_metrics(y_all, oof_all_preds)

    # Fit final deployed model strictly on the 21 training batteries
    main_pipeline = build_xgb_pipeline(random_seed=RANDOM_SEED)
    main_pipeline.fit(X_train, y_train)

    train_pred = np.clip(main_pipeline.predict(X_train), 0.0, 100.0)
    test_pred = np.clip(main_pipeline.predict(X_test), 0.0, 100.0)

    main_train_metrics = compute_metrics(y_train, train_pred)
    main_test_metrics = compute_metrics(y_test, test_pred)

    # Per-battery test diagnostics
    test_diag = test_df[[GROUP_COL, "avg_climate_temp_c"]].copy()
    test_diag["y_true"] = y_test
    test_diag["y_pred"] = test_pred
    per_battery_rows = []
    for bid, grp in test_diag.groupby(GROUP_COL):
        m = compute_metrics(grp["y_true"].to_numpy(), grp["y_pred"].to_numpy())
        per_battery_rows.append(
            {
                "battery_id": bid,
                "ambient_temp_c": float(grp["avg_climate_temp_c"].iloc[0]),
                "n_cycles": int(len(grp)),
                "mae": m["mae"],
                "rmse": m["rmse"],
            }
        )

    comparison = {
        "random_seed": RANDOM_SEED,
        "dataset": f"NASA PCoE ({df[GROUP_COL].nunique()} cells)",
        "split_policy": "group_split_by_battery_id",
        "cv_policy": "leave_one_battery_out",
        "n_train_batteries": int(len(train_batteries)),
        "n_test_batteries": int(len(test_batteries)),
        "n_train_rows": int(len(train_df)),
        "n_test_rows": int(len(test_df)),
        "inactive_features_excluded": INACTIVE_SOH_FEATURES,
        "baseline_age_odometer": {
            "features": baseline_metrics["features"],
            "lobo_cv": baseline_metrics.get("lobo_cv"),
            "train": baseline_metrics["train"],
            "test": baseline_metrics["test"],
        },
        "main_xgboost": {
            "features": BUYER_VISIBLE_FEATURES,
            "group_cv_folds": n_train_folds,
            "group_cv": train_lobo_cv,
            "all_batteries_lobo_folds": int(df[GROUP_COL].nunique()),
            "all_batteries_lobo_cv": all_lobo_cv,
            "train": main_train_metrics,
            "test": main_test_metrics,
            "per_test_battery": per_battery_rows,
        },
    }

    main_model_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(main_pipeline, main_model_path)
    with open(comparison_path, "w", encoding="utf-8") as f:
        json.dump(comparison, f, indent=2)

    print("\n=== STAGE 3 MODEL COMPARISON (BATTERY-GROUPED + LEAVE-ONE-BATTERY-OUT CV) ===")
    print(
        f"Train: {len(train_df)} rows ({len(train_batteries)} batteries) | "
        f"Test: {len(test_df)} rows ({len(test_batteries)} batteries)"
    )
    print(f"Active features ({len(BUYER_VISIBLE_FEATURES)}): {BUYER_VISIBLE_FEATURES}")
    print(f"Excluded dead inputs: {INACTIVE_SOH_FEATURES}")
    print("\nModel                             | Train MAE | LOBO CV MAE | Test MAE | Test RMSE")
    print("-" * 86)
    b_tr = baseline_metrics["train"]
    b_cv = baseline_metrics.get("lobo_cv") or {"mae": float("nan")}
    b_te = baseline_metrics["test"]
    print(
        f"Baseline Ridge (Age + Odometer)   | "
        f"{b_tr['mae']:8.3f}% | {b_cv['mae']:10.3f}% | "
        f"{b_te['mae']:7.3f}% | {b_te['rmse']:8.3f}%"
    )
    print(
        f"Main XGBoost (5 Active Inputs)    | "
        f"{main_train_metrics['mae']:8.3f}% | {train_lobo_cv['mae']:10.3f}% | "
        f"{main_test_metrics['mae']:7.3f}% | {main_test_metrics['rmse']:8.3f}%"
    )
    print(
        f"\n{n_train_folds}-Fold Train LOBO CV -> MAE: {train_lobo_cv['mae']:.3f}% | RMSE: {train_lobo_cv['rmse']:.3f}%"
    )
    print(
        f"{df[GROUP_COL].nunique()}-Fold All-Cell LOBO CV -> MAE: {all_lobo_cv['mae']:.3f}% | RMSE: {all_lobo_cv['rmse']:.3f}%"
    )

    print("\nPer-battery test errors (Main XGBoost):")
    print(pd.DataFrame(per_battery_rows).to_string(index=False))
    print(f"\nSaved main model to: {main_model_path}")
    print(f"Saved comparison report to: {comparison_path}")
    return comparison


def main() -> None:
    train_main_soh_model()


if __name__ == "__main__":
    main()
