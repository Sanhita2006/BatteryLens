"""Stage 2: map lab cycles to the five buyer-visible EV features and split by battery.

NOTE: Re-implemented (the module was missing). The mapping follows the Formula & Assumptions page:

    odometer_km           = cycle_idx * ACCEL_KM_PER_LAB_CYCLE (600)
    vehicle_age_years     = clip(elapsed_days * CALENDAR_ACCEL_FACTOR (18) / 365.25, 0.05, 15.0)
    dc_fast_charge_share  = causal expanding mean of previous-charge max current, as a C-rate mapped to [0, 1]
    pct_charges_to_100    = causal expanding mean of the previous charge's fraction of time at >= 4.18 V (CV top-off)
    avg_climate_temp_c    = chamber ambient temperature

"Causal" means a row only uses charges that happened before its discharge. The C-rate to [0, 1] mapping is
ASSUMED here as clip(C_rate / DC_FULL_SCALE_C_RATE, 0, 1) with DC_FULL_SCALE_C_RATE = 1.0 because the exact constant
of the original implementation is not documented. Re-running training with this module will therefore NOT reproduce
the shipped src/data/modelBundle.json bit for bit.

Splits are by battery (config.TEST_BATTERY_IDS are the held-out test cells), never by cycle.

Usage:
    python -m src.features
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

from src.config import (
    ACCEL_KM_PER_LAB_CYCLE,
    BATTERY_SPLIT_JSON,
    CALENDAR_ACCEL_FACTOR,
    FALLBACK_DAYS_PER_CYCLE,
    GROUP_COL,
    NASA_CLEAN_CSV,
    NASA_FEATURES_CSV,
    NASA_RATED_CAPACITY_AH,
    RANDOM_SEED,
    TARGET_COL,
    TEST_BATTERY_IDS,
)

DC_FULL_SCALE_C_RATE = 1.0
AGE_MIN_YEARS, AGE_MAX_YEARS = 0.05, 15.0


def _expanding_causal_mean(s: pd.Series) -> pd.Series:
    return s.expanding(min_periods=1).mean()


def build_features(
    clean_csv: Path = NASA_CLEAN_CSV,
    out_csv: Path = NASA_FEATURES_CSV,
    split_json: Path = BATTERY_SPLIT_JSON,
) -> pd.DataFrame:
    if not Path(clean_csv).exists():
        raise FileNotFoundError(f"{clean_csv} not found. Run `python -m src.data_loader` first.")
    df = pd.read_csv(clean_csv).sort_values([GROUP_COL, "cycle_idx"]).reset_index(drop=True)

    elapsed = df["elapsed_days"].where(df["elapsed_days"].notna(), df["cycle_idx"] * FALLBACK_DAYS_PER_CYCLE)
    out = pd.DataFrame(
        {
            GROUP_COL: df[GROUP_COL],
            "cycle_idx": df["cycle_idx"],
            "odometer_km": df["cycle_idx"] * ACCEL_KM_PER_LAB_CYCLE,
            "vehicle_age_years": (elapsed * CALENDAR_ACCEL_FACTOR / 365.25).clip(AGE_MIN_YEARS, AGE_MAX_YEARS),
            "avg_climate_temp_c": df["ambient_temp_c"],
        }
    )
    c_rate = df["prev_charge_max_current_a"] / NASA_RATED_CAPACITY_AH
    dc = (c_rate / DC_FULL_SCALE_C_RATE).clip(0.0, 1.0)
    out["dc_fast_charge_share"] = dc.groupby(df[GROUP_COL]).transform(_expanding_causal_mean)
    out["pct_charges_to_100"] = (
        df["prev_charge_cv_ratio"].clip(0.0, 1.0).groupby(df[GROUP_COL]).transform(_expanding_causal_mean)
    )
    out[TARGET_COL] = df[TARGET_COL]

    test_ids = set(TEST_BATTERY_IDS)
    out["split"] = np.where(out[GROUP_COL].isin(test_ids), "test", "train")
    out = out[
        [GROUP_COL, "cycle_idx", "split", "vehicle_age_years", "odometer_km", "dc_fast_charge_share",
         "pct_charges_to_100", "avg_climate_temp_c", TARGET_COL]
    ]

    train_b = sorted(out.loc[out["split"] == "train", GROUP_COL].unique())
    test_b = sorted(out.loc[out["split"] == "test", GROUP_COL].unique())
    if not train_b or not test_b:
        raise ValueError(f"Split is empty (train={len(train_b)}, test={len(test_b)} batteries). Is the dataset complete?")
    Path(out_csv).parent.mkdir(parents=True, exist_ok=True)
    out.to_csv(out_csv, index=False)
    Path(split_json).parent.mkdir(parents=True, exist_ok=True)
    Path(split_json).write_text(
        json.dumps(
            {"policy": "group_split_by_battery_id", "random_seed": RANDOM_SEED, "train_batteries": train_b, "test_batteries": test_b},
            indent=2,
        ),
        encoding="utf-8",
    )
    print(f"Features: {len(out)} rows, {len(train_b)} train / {len(test_b)} test batteries -> {out_csv}")
    return out


def main() -> int:
    try:
        build_features()
    except (FileNotFoundError, ValueError) as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
