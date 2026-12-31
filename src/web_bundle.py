"""Export the trained Python XGBoost + LOBO conformal artifacts to src/data/modelBundle.json.

Ensures the React/TypeScript web application uses the exact same trained
models, splits, cross-validation metrics, and calibrated uncertainty bands
as the Python pipeline (single source of truth).

Usage:
    python -m src.web_bundle
"""

from __future__ import annotations

import json
from pathlib import Path
import tempfile

import joblib
import numpy as np
import pandas as pd

from src.config import (
    BUYER_VISIBLE_FEATURES,
    INACTIVE_SOH_FEATURES,
    MAIN_MODEL_PATH,
    MODEL_COMPARISON_PATH,
    NASA_CLEAN_CSV,
    NASA_FEATURES_CSV,
    RANDOM_SEED,
    UNCERTAINTY_METRICS_PATH,
    UNCERTAINTY_MODEL_PATH,
    WEB_BUNDLE_PATH,
)


def _xgb_tree_to_dict(tree_obj: dict) -> dict:
    """Convert an XGBoost JSON tree object into compact {f, t, l, r} / {leaf} form."""

    def _build(idx: int) -> dict:
        lc = int(tree_obj["left_children"][idx])
        rc = int(tree_obj["right_children"][idx])
        if lc == -1 and rc == -1:
            # For a leaf node XGBoost's JSON stores the final leaf value (learning rate already applied) in
            # `split_conditions`. `base_weights` is the PRE-learning-rate node weight in XGBoost >= 2/3, so using it
            # produced a web model that disagreed with the Python model (documented in AUDIT.md).
            return {"leaf": float(tree_obj["split_conditions"][idx])}
        return {
            "f": int(tree_obj["split_indices"][idx]),
            "t": float(tree_obj["split_conditions"][idx]),
            "l": _build(lc),
            "r": _build(rc),
        }

    return _build(0)


def export_xgb_model_dict(pipeline) -> dict:
    """Extract exact float32-compatible XGBoost trees and base_score from Pipeline."""
    regressor = pipeline.named_steps["regressor"]
    booster = regressor.get_booster()
    with tempfile.NamedTemporaryFile(suffix=".json") as tmp:
        booster.save_model(tmp.name)
        with open(tmp.name, encoding="utf-8") as f:
            raw_model = json.load(f)

    raw_bs = str(raw_model["learner"]["learner_model_param"]["base_score"]).strip("[]")
    base_score = float(raw_bs)
    raw_trees = raw_model["learner"]["gradient_booster"]["model"]["trees"]
    trees = [_xgb_tree_to_dict(t) for t in raw_trees]

    return {
        "features": list(BUYER_VISIBLE_FEATURES),
        "loss": "ls",
        "quantile_alpha": 0.5,
        "base_score": base_score,
        "learning_rate": 1.0,
        "comparator": "lt_f32",
        "trees": trees,
    }


def _eval_exported_tree(node: dict, x: list[float]) -> float:
    while "leaf" not in node:
        f_idx = node["f"]
        node = node["l"] if np.float32(x[f_idx]) < np.float32(node["t"]) else node["r"]
    return float(node["leaf"])


def _verify_parity(pipeline, model_dict: dict, df: pd.DataFrame) -> float:
    X_df = df[BUYER_VISIBLE_FEATURES]
    xgb_preds = np.clip(pipeline.predict(X_df), 0.0, 100.0)
    bs = model_dict["base_score"]
    lr = model_dict["learning_rate"]
    trees = model_dict["trees"]
    js_preds = np.array(
        [
            float(np.clip(bs + lr * sum(_eval_exported_tree(t, row) for t in trees), 0.0, 100.0))
            for row in X_df.to_numpy()
        ]
    )
    max_diff = float(np.max(np.abs(xgb_preds - js_preds)))
    assert max_diff < 1e-3, f"Exported web model diverged from XGBoost by {max_diff:.6f}"
    return max_diff


def build_web_bundle(out_path: Path = WEB_BUNDLE_PATH) -> dict:
    """Assemble and save src/data/modelBundle.json strictly from Python pipeline artifacts."""
    for req in (MAIN_MODEL_PATH, MODEL_COMPARISON_PATH, UNCERTAINTY_MODEL_PATH, UNCERTAINTY_METRICS_PATH, NASA_FEATURES_CSV):
        if not req.exists():
            raise FileNotFoundError(f"Missing pipeline artifact: {req}. Run `python run_pipeline.py` first.")

    main_pipeline = joblib.load(MAIN_MODEL_PATH)
    with open(MODEL_COMPARISON_PATH, encoding="utf-8") as f:
        comparison_raw = json.load(f)
    with open(UNCERTAINTY_METRICS_PATH, encoding="utf-8") as f:
        uncertainty_raw = json.load(f)

    feat_df = pd.read_csv(NASA_FEATURES_CSV)
    train_df = feat_df.loc[feat_df["split"] == "train"].copy()

    # Dataset stats (matching Stage 1 clean CSV if present)
    n_batteries = int(feat_df["battery_id"].nunique())
    clean_rows = int(len(feat_df))
    raw_discharges = clean_rows
    dropped_missing = 0
    stats_path = NASA_CLEAN_CSV.with_name("nasa_load_stats.json")
    if NASA_CLEAN_CSV.exists():
        clean_rows = int(len(pd.read_csv(NASA_CLEAN_CSV)))
        if stats_path.exists():
            # measured by src.data_loader on the actual files
            stats = json.loads(stats_path.read_text(encoding="utf-8"))
            raw_discharges = int(stats["raw_discharges"])
            dropped_missing = int(stats["dropped_missing_cap"])
        else:
            # no loader statistics available: report only what is known (no assumed raw counts)
            raw_discharges = clean_rows
            dropped_missing = 0

    point_model_dict = export_xgb_model_dict(main_pipeline)
    max_diff = _verify_parity(main_pipeline, point_model_dict, feat_df)

    # Feature pools from training split for partial-input marginalization
    feature_pools: dict[str, list[float]] = {}
    for feat in BUYER_VISIBLE_FEATURES:
        vals = train_df[feat].to_numpy(dtype=float)
        feature_pools[feat] = [
            round(float(np.quantile(vals, q)), 4) for q in (0.10, 0.30, 0.50, 0.70, 0.90)
        ]

    # Deterministic 60-row background sample from training batteries for Shapley attribution
    bg_sample = train_df.sample(n=min(60, len(train_df)), random_state=RANDOM_SEED)
    background_rows = [
        {feat: round(float(row[feat]), 4) for feat in BUYER_VISIBLE_FEATURES}
        for _, row in bg_sample.iterrows()
    ]

    # Normalize comparison schema for web UI
    main_xgb = comparison_raw["main_xgboost"]
    comparison_web = {
        "random_seed": comparison_raw["random_seed"],
        "dataset": comparison_raw.get("dataset", f"NASA PCoE ({n_batteries} cells)"),
        "split_policy": comparison_raw.get("split_policy", "group_split_by_battery_id"),
        "cv_policy": comparison_raw.get("cv_policy", "leave_one_battery_out"),
        "n_train_batteries": comparison_raw["n_train_batteries"],
        "n_test_batteries": comparison_raw["n_test_batteries"],
        "n_train_rows": comparison_raw["n_train_rows"],
        "n_test_rows": comparison_raw["n_test_rows"],
        "inactive_features_excluded": INACTIVE_SOH_FEATURES,
        "baseline_age_odometer": comparison_raw["baseline_age_odometer"],
        "main_gbrt": main_xgb,
    }

    web_bundle = {
        "source_of_truth": "python_pipeline_xgboost_lobo",
        "dataset_stats": {
            "n_batteries": n_batteries,
            "raw_discharges": raw_discharges,
            "dropped_missing_cap": dropped_missing,
            "dropped_outliers": 0,
            "clean_rows": clean_rows,
        },
        "comparison": comparison_web,
        "uncertainty": uncertainty_raw,
        "feature_pools": feature_pools,
        "background_rows": background_rows,
        "point_model": point_model_dict,
        "conformal_q_hat": float(uncertainty_raw["conformal_q_hat_pct"]),
        "conformal_q_hat_90": float(uncertainty_raw["targets"]["90%"]["conformal_q_hat_pct"]),
    }

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(web_bundle), encoding="utf-8")
    print(
        f"Exported single-source-of-truth web bundle ({out_path.stat().st_size / 1024:.1f} KB, "
        f"max XGB/JS parity diff={max_diff:.6f}) -> {out_path}"
    )
    return web_bundle


def main() -> None:
    build_web_bundle()


if __name__ == "__main__":
    main()
