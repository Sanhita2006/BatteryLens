"""Print a Markdown summary table strictly from saved Stage 3-4 metric JSONs.

Usage:
    python -m src.report_metrics
"""

from __future__ import annotations

import json

from src.config import MODEL_COMPARISON_PATH, UNCERTAINTY_METRICS_PATH


def main() -> None:
    if not MODEL_COMPARISON_PATH.exists() or not UNCERTAINTY_METRICS_PATH.exists():
        raise FileNotFoundError(
            "Missing metric files. Run Stages 3 and 4 (`python -m src.train_soh_model` "
            "and `python -m src.uncertainty`) first."
        )

    with open(MODEL_COMPARISON_PATH, encoding="utf-8") as f:
        comp = json.load(f)
    with open(UNCERTAINTY_METRICS_PATH, encoding="utf-8") as f:
        unc = json.load(f)

    base = comp["baseline_age_odometer"]
    xgb = comp["main_xgboost"]

    print("### Real Local Results (Battery-Grouped Test Split)\n")
    print(
        f"Train batteries: {comp['n_train_batteries']} ({comp['n_train_rows']} cycles) | "
        f"Test batteries: {comp['n_test_batteries']} ({comp['n_test_rows']} cycles)\n"
    )
    print("| Model | Train MAE (%) | Train RMSE (%) | Test MAE (%) | Test RMSE (%) |")
    print("|---|---:|---:|---:|---:|")
    print(
        f"| Baseline Ridge (Age + Odometer) | {base['train']['mae']:.3f} | "
        f"{base['train']['rmse']:.3f} | {base['test']['mae']:.3f} | {base['test']['rmse']:.3f} |"
    )
    print(
        f"| Main XGBoost (5 Active Inputs) | {xgb['train']['mae']:.3f} | "
        f"{xgb['train']['rmse']:.3f} | {xgb['test']['mae']:.3f} | {xgb['test']['rmse']:.3f} |"
    )

    if xgb.get("group_cv") is not None:
        cv = xgb["group_cv"]
        print(
            f"\nMain XGBoost {xgb.get('group_cv_folds', 21)}-Fold Leave-One-Battery-Out CV: "
            f"MAE = {cv['mae']:.3f}%, RMSE = {cv['rmse']:.3f}%"
        )
    if xgb.get("all_batteries_lobo_cv") is not None:
        all_cv = xgb["all_batteries_lobo_cv"]
        print(
            f"Main XGBoost {xgb.get('all_batteries_lobo_folds', 29)}-Battery Full LOBO CV: "
            f"MAE = {all_cv['mae']:.3f}%, RMSE = {all_cv['rmse']:.3f}%"
        )

    targets = unc.get("targets")
    if isinstance(targets, dict) and targets:
        cal_label = (
            f"{unc.get('n_cal_batteries', '?')}-Fold LOBO CV"
            if unc.get("method") == "lobo_cv_residual_conformal"
            else f"{unc.get('n_fit_batteries', '?')} fit / {unc.get('n_cal_batteries', '?')} cal"
        )
        print(
            f"\nUncertainty Calibration ({cal_label}) | Held-out test: {unc.get('n_test_batteries', '?')} batteries.\n"
        )
        print(
            "| Target | Method | q_hat (% SoH) | Test Coverage | Mean Width (% SoH) |"
        )
        print("|---|---|---:|---:|---:|")
        for label, entry in targets.items():
            raw_q = entry["raw_quantile_test"]
            cqr = entry["cqr_calibrated_test"]
            q_lo = int(round(entry["q_low_alpha"] * 100))
            q_hi = int(round(entry["q_high_alpha"] * 100))
            print(
                f"| {label} | Raw Quantile (q{q_lo:02d}-q{q_hi:02d}) | — | "
                f"{raw_q['coverage']*100:.1f}% | {raw_q['mean_width_pct']:.2f}% |"
            )
            print(
                f"| {label} | LOBO CV Residual Conformal | "
                f"+/-{entry['conformal_q_hat_pct']:.2f}% | "
                f"{cqr['coverage']*100:.1f}% | {cqr['mean_width_pct']:.2f}% |"
            )
    else:
        raw_q = unc["raw_quantile_test"]
        cqr = unc["cqr_calibrated_test"]
        print("\n| Uncertainty Method | Target Coverage | Test Coverage | Mean Width (% SoH) |")
        print("|---|---:|---:|---:|")
        print(
            f"| Raw Quantile | {unc['target_coverage']*100:.1f}% | "
            f"{raw_q['coverage']*100:.1f}% | {raw_q['mean_width_pct']:.2f}% |"
        )
        print(
            f"| CQR Calibrated (q_hat={unc['conformal_q_hat_pct']:+.2f}%) | "
            f"{unc['target_coverage']*100:.1f}% | {cqr['coverage']*100:.1f}% | "
            f"{cqr['mean_width_pct']:.2f}% |"
        )


if __name__ == "__main__":
    main()
