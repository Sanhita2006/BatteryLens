"""Verify saved BatteryLens models and metrics are consistent on disk.

Loads the saved joblib models and JSON artifacts, checks train/calibration/test
battery splits for zero overlap, prints model errors and 80%/90% uncertainty
coverage and widths strictly from saved files, and warns if coverage or band
width crosses practical thresholds.

Usage:
    python check_outputs.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import joblib

from src.config import (
    BASELINE_METRICS_PATH,
    BASELINE_MODEL_PATH,
    BATTERY_SPLIT_JSON,
    MAIN_MODEL_PATH,
    MODEL_COMPARISON_PATH,
    UNCERTAINTY_METRICS_PATH,
    UNCERTAINTY_MODEL_PATH,
)


def _require_files(paths: list[Path]) -> None:
    missing = [p for p in paths if not p.exists()]
    if missing:
        names = ", ".join(str(p) for p in missing)
        print(
            f"[ERROR] Missing saved artifact(s): {names}\n"
            "Run `python run_pipeline.py` first to generate all models and metrics.",
            file=sys.stderr,
        )
        sys.exit(1)


def main() -> None:
    required = [
        BATTERY_SPLIT_JSON,
        BASELINE_MODEL_PATH,
        BASELINE_METRICS_PATH,
        MAIN_MODEL_PATH,
        MODEL_COMPARISON_PATH,
        UNCERTAINTY_MODEL_PATH,
        UNCERTAINTY_METRICS_PATH,
    ]
    _require_files(required)

    # Load saved joblib models to confirm they deserialize cleanly
    _ = joblib.load(BASELINE_MODEL_PATH)
    _ = joblib.load(MAIN_MODEL_PATH)
    _ = joblib.load(UNCERTAINTY_MODEL_PATH)

    with open(BATTERY_SPLIT_JSON, encoding="utf-8") as f:
        split_data = json.load(f)
    with open(BASELINE_METRICS_PATH, encoding="utf-8") as f:
        base_metrics = json.load(f)
    with open(MODEL_COMPARISON_PATH, encoding="utf-8") as f:
        comp = json.load(f)
    with open(UNCERTAINTY_METRICS_PATH, encoding="utf-8") as f:
        unc = json.load(f)

    # 1. Battery counts and strict zero-overlap verification
    train_split_set = set(split_data["train_batteries"])
    test_split_set = set(split_data["test_batteries"])
    fit_set = set(unc.get("fit_batteries", []))
    cal_set = set(unc.get("cal_batteries", []))
    unc_test_set = set(unc.get("test_batteries", []))
    is_lobo_cal = unc.get("method") == "lobo_cv_residual_conformal"

    overlap_train_test = sorted(train_split_set & test_split_set)
    overlap_fit_cal = [] if is_lobo_cal else sorted(fit_set & cal_set)
    overlap_fit_test = sorted(fit_set & unc_test_set)
    overlap_cal_test = sorted(cal_set & unc_test_set)

    print("=== SAVED BATTERY SPLIT CHECK ===")
    if is_lobo_cal:
        print(
            f"Train batteries (21-fold LOBO CV):   {len(train_split_set)}"
        )
    else:
        print(
            f"Train batteries (fit + calibration): {len(train_split_set)} "
            f"[fit={len(fit_set)}, calibration={len(cal_set)}]"
        )
    print(f"Test batteries:                      {len(test_split_set)}")

    has_overlap = any(
        [overlap_train_test, overlap_fit_cal, overlap_fit_test, overlap_cal_test]
    )
    if has_overlap:
        print(
            f"[ERROR] Battery overlap detected! "
            f"train&test={overlap_train_test}, fit&cal={overlap_fit_cal}, "
            f"fit&test={overlap_fit_test}, cal&test={overlap_cal_test}",
            file=sys.stderr,
        )
        sys.exit(1)

    if test_split_set != unc_test_set or (fit_set | cal_set) != train_split_set:
        print(
            "[ERROR] battery_split.json and uncertainty_metrics.json battery sets do not match! "
            "Re-run `python run_pipeline.py`.",
            file=sys.stderr,
        )
        sys.exit(1)

    print("Overlap check: PASS (0 overlapping batteries between train/calibration and test splits)")

    # Cross-check baseline_metrics.json matches model_comparison.json
    comp_base = comp["baseline_age_odometer"]
    comp_main = comp["main_xgboost"]
    if (
        abs(base_metrics["test"]["mae"] - comp_base["test"]["mae"]) > 1e-9
        or abs(base_metrics["test"]["rmse"] - comp_base["test"]["rmse"]) > 1e-9
    ):
        print(
            "[WARNING] baseline_metrics.json differs from model_comparison.json; "
            "re-run `python run_pipeline.py` so all artifacts come from one run."
        )

    # 2. Baseline vs. Main XGBoost test MAE and RMSE
    print("\n=== TEST ACCURACY (HELD-OUT TEST BATTERIES) ===")
    print(
        f"Baseline Ridge (Age + Odometer): "
        f"Test MAE = {comp_base['test']['mae']:.3f}% | "
        f"Test RMSE = {comp_base['test']['rmse']:.3f}%"
    )
    print(
        f"Main XGBoost (7 Buyer Inputs):   "
        f"Test MAE = {comp_main['test']['mae']:.3f}% | "
        f"Test RMSE = {comp_main['test']['rmse']:.3f}%"
    )

    # 3. 80% and 90% uncertainty interval coverage and mean width
    print("\n=== TEST UNCERTAINTY INTERVALS (80% & 90% TARGETS) ===")
    targets = unc.get("targets", {})
    warnings: list[str] = []

    for label in ("80%", "90%"):
        if label not in targets:
            warnings.append(
                f"WARNING: Target '{label}' missing from {UNCERTAINTY_METRICS_PATH}."
            )
            continue

        entry = targets[label]
        target_pct = float(entry["target_coverage"]) * 100.0
        cqr = entry["cqr_calibrated_test"]
        cov_pct = float(cqr["coverage"]) * 100.0
        mean_w = float(cqr["mean_width_pct"])
        q_hat = float(entry["conformal_q_hat_pct"])

        print(
            f"Target {label}: Test Coverage = {cov_pct:.1f}% | "
            f"Mean Width = {mean_w:.2f} percentage points (q_hat = {q_hat:+.2f}%)"
        )

        if abs(cov_pct - target_pct) > 10.0:
            diff_pts = cov_pct - target_pct
            direction = "above" if diff_pts > 0 else "below"
            warnings.append(
                f"WARNING: For the {label} interval, test coverage is {cov_pct:.1f}%, "
                f"which is {abs(diff_pts):.1f} percentage points {direction} the "
                f"{target_pct:.0f}% target (more than 10 points off)."
            )

        if mean_w > 25.0:
            warnings.append(
                f"WARNING: For the {label} interval, mean band width is {mean_w:.2f} "
                "percentage points, which is above 25 percentage points (a very wide "
                "uncertainty band)."
            )

    print("\n=== CONSISTENCY & CALIBRATION WARNINGS ===")
    if warnings:
        for w in warnings:
            print(f"- {w}")
    else:
        print("OK: No calibration coverage (>10 pts off target) or width (>25 pts) warnings.")


if __name__ == "__main__":
    main()
