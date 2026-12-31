"""Stage 1: parse NASA PCoE .mat files into one clean per-discharge-cycle table (data/processed/nasa_cycles_clean.csv).

NOTE: Re-implemented (the module was missing from the uploaded project). The NASA structure it reads is the public one:
each file holds a struct named after the battery with a `cycle` array; every cycle has `type` ('charge', 'discharge',
'impedance'), `ambient_temperature`, `time` (6-element date vector) and `data`. Discharge `data.Capacity` is in Ah.

Output columns (one row per valid discharge cycle):
    battery_id, cycle_idx, elapsed_days, ambient_temp_c, capacity_ah, soh_pct,
    prev_charge_max_current_a, prev_charge_cv_ratio

soh_pct = capacity_ah / NASA_RATED_CAPACITY_AH * 100 (2.0 Ah per the NASA README). Rows with missing or non-positive
capacity are dropped and counted. Nothing is simulated or imputed here.

Usage:
    python -m src.data_loader
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timedelta
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.io import loadmat

from src.config import NASA_CLEAN_CSV, NASA_RATED_CAPACITY_AH, RAW_NASA_DIR

CV_VOLTAGE_V = 4.18  # charge time at or above this voltage counts as CV top-off (see Formula & Assumptions page)


def _as_array(x) -> np.ndarray:
    return np.atleast_1d(np.asarray(x, dtype=float)).ravel()


def _cycle_time(vec) -> datetime | None:
    v = _as_array(vec)
    if v.size < 6 or not np.all(np.isfinite(v)):
        return None
    sec = float(v[5])
    try:
        return datetime(int(v[0]), int(v[1]), int(v[2]), int(v[3]), int(v[4])) + timedelta(seconds=sec)
    except ValueError:
        return None


def _charge_stats(data) -> tuple[float, float]:
    """(max charge current in A, fraction of charge time at >= CV_VOLTAGE_V)."""
    cur = np.abs(_as_array(getattr(data, "Current_measured", [])))
    volt = _as_array(getattr(data, "Voltage_measured", []))
    t = _as_array(getattr(data, "Time", []))
    max_i = float(np.nanmax(cur)) if cur.size else float("nan")
    n = min(volt.size, t.size)
    if n < 2:
        return max_i, float("nan")
    dt = np.diff(t[:n])
    total = float(np.sum(dt))
    if total <= 0:
        return max_i, float("nan")
    cv_time = float(np.sum(dt[volt[: n - 1] >= CV_VOLTAGE_V]))
    return max_i, cv_time / total


def load_battery_file(path: Path) -> pd.DataFrame:
    """Parse one B00xx.mat into per-discharge rows (before cleaning)."""
    battery_id = path.stem
    mat = loadmat(str(path), squeeze_me=True, struct_as_record=False)
    if battery_id not in mat:
        keys = [k for k in mat if not k.startswith("__")]
        if len(keys) != 1:
            raise ValueError(f"{path.name}: expected struct '{battery_id}', found {keys}")
        battery_id_key = keys[0]
    else:
        battery_id_key = battery_id
    cycles = np.atleast_1d(mat[battery_id_key].cycle)

    rows: list[dict] = []
    t0: datetime | None = None
    last_charge: tuple[float, float] = (float("nan"), float("nan"))
    discharge_idx = 0
    for cyc in cycles:
        ctype = str(cyc.type).strip().lower()
        when = _cycle_time(cyc.time)
        if t0 is None and when is not None:
            t0 = when
        if ctype == "charge":
            last_charge = _charge_stats(cyc.data)
        elif ctype == "discharge":
            discharge_idx += 1
            cap = _as_array(getattr(cyc.data, "Capacity", []))
            capacity = float(cap[0]) if cap.size else float("nan")
            elapsed = (when - t0).total_seconds() / 86400.0 if (when and t0) else float("nan")
            rows.append(
                {
                    "battery_id": battery_id,
                    "cycle_idx": discharge_idx,
                    "elapsed_days": elapsed,
                    "ambient_temp_c": float(_as_array(cyc.ambient_temperature)[0]),
                    "capacity_ah": capacity,
                    "prev_charge_max_current_a": last_charge[0],
                    "prev_charge_cv_ratio": last_charge[1],
                }
            )
    return pd.DataFrame(rows)


def load_and_clean_nasa(raw_dir: Path = RAW_NASA_DIR) -> pd.DataFrame:
    files = sorted(Path(raw_dir).glob("B*.mat"))
    if not files:
        raise FileNotFoundError(
            f"No NASA .mat files in {raw_dir}. Run `python -m src.data_download` or place the NASA PCoE B*.mat files there."
        )
    frames = [load_battery_file(p) for p in files]
    raw = pd.concat(frames, ignore_index=True)
    valid = raw["capacity_ah"].notna() & (raw["capacity_ah"] > 0)
    clean = raw.loc[valid].copy()
    clean["soh_pct"] = clean["capacity_ah"] / NASA_RATED_CAPACITY_AH * 100.0
    clean = clean[
        [
            "battery_id", "cycle_idx", "elapsed_days", "ambient_temp_c", "capacity_ah", "soh_pct",
            "prev_charge_max_current_a", "prev_charge_cv_ratio",
        ]
    ].sort_values(["battery_id", "cycle_idx"]).reset_index(drop=True)
    clean.attrs["load_stats"] = {"n_batteries": len(files), "raw_discharges": int(len(raw)), "dropped_missing_cap": int((~valid).sum())}
    print(
        f"Loaded {len(files)} batteries, {len(raw)} discharge cycles; dropped {int((~valid).sum())} "
        f"with missing/non-positive capacity; {len(clean)} rows kept."
    )
    return clean


def main() -> int:
    try:
        df = load_and_clean_nasa()
    except FileNotFoundError as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        return 1
    NASA_CLEAN_CSV.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(NASA_CLEAN_CSV, index=False)
    # real counts for src.web_bundle (so dataset statistics are measured, not assumed)
    NASA_CLEAN_CSV.with_name("nasa_load_stats.json").write_text(json.dumps(df.attrs["load_stats"], indent=2), encoding="utf-8")
    print(f"Wrote {NASA_CLEAN_CSV}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
