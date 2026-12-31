"""Stage 5: physics range model. Mirrors the TypeScript formula in src/lib/batteryEngine.ts exactly.

NOTE: Re-implemented (the module was missing); cross-checked against the TypeScript engine in tests/test_pipeline.py.

    usable_kwh  = rated_capacity_kwh * soh / 100
    consumption = 0.115 * f_temp(T) + 0.045 * (speed / 70)^2 + (0.35 + p_climate_kw(T, ac_on)) / max(speed, 15)
    range_km    = usable_kwh / consumption     (the SoH band is pushed through the same formula)

Usage:
    python -m src.range_model     # writes reports/range_scenarios.json from the saved model
"""

from __future__ import annotations

import json
import sys
from dataclasses import asdict, dataclass

from src.config import RANGE_SCENARIOS_PATH


@dataclass(frozen=True)
class RangeConditions:
    driving_temp_c: float
    speed_kmh: float
    ac_on: bool


@dataclass(frozen=True)
class RangeEstimate:
    soh_point_pct: float
    soh_low_pct: float
    soh_high_pct: float
    usable_kwh_point: float
    consumption_kwh_per_km: float
    temp_penalty_factor: float
    climate_load_kw: float
    range_point_km: float
    range_low_km: float
    range_high_km: float
    dashboard_claimed_km: float | None
    range_gap_km: float | None
    range_gap_pct: float | None


def temperature_drivetrain_factor(temp_c: float) -> float:
    ref = 21.0
    if temp_c < ref:
        penalty = 0.0135 * (ref - temp_c) if temp_c >= 0 else 0.0135 * ref + 0.0175 * abs(temp_c)
        return min(1.75, 1.0 + penalty)
    return min(1.25, 1.0 + 0.0045 * (temp_c - ref))


def climate_hvac_power_kw(temp_c: float, ac_on: bool) -> float:
    if not ac_on:
        return 0.0
    if temp_c < 18:
        return min(3.2, max(0.6, 0.6 + 0.1 * (18 - temp_c)))
    if temp_c > 22:
        return min(2.2, max(0.5, 0.5 + 0.08 * (temp_c - 22)))
    return 0.5


def estimate_range(
    soh_point_pct: float,
    soh_low_pct: float,
    soh_high_pct: float,
    rated_capacity_kwh: float,
    conditions: RangeConditions,
    dashboard_claimed_km: float | None = None,
) -> RangeEstimate:
    speed = max(conditions.speed_kmh, 15.0)
    factor = temperature_drivetrain_factor(conditions.driving_temp_c)
    load = climate_hvac_power_kw(conditions.driving_temp_c, conditions.ac_on)
    consumption = 0.115 * factor + 0.045 * (speed / 70.0) ** 2 + (0.35 + load) / speed
    usable = rated_capacity_kwh * soh_point_pct / 100.0
    point = usable / consumption
    low = rated_capacity_kwh * soh_low_pct / 100.0 / consumption
    high = rated_capacity_kwh * soh_high_pct / 100.0 / consumption
    dash = dashboard_claimed_km if dashboard_claimed_km and dashboard_claimed_km > 0 else None
    gap = dash - point if dash is not None else None
    return RangeEstimate(
        soh_point_pct=soh_point_pct, soh_low_pct=soh_low_pct, soh_high_pct=soh_high_pct,
        usable_kwh_point=usable, consumption_kwh_per_km=consumption, temp_penalty_factor=factor,
        climate_load_kw=load, range_point_km=point, range_low_km=low, range_high_km=high,
        dashboard_claimed_km=dash, range_gap_km=gap, range_gap_pct=(gap / dash * 100.0) if dash is not None else None,
    )


def main() -> int:
    from src.predictor import evaluate_battery, load_artifacts, typical_inputs

    try:
        load_artifacts()
    except FileNotFoundError as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        return 1
    inputs = typical_inputs()
    scenarios = []
    for temp, speed, ac in [(24, 70, False), (24, 110, True), (4, 90, True), (35, 90, True)]:
        cond = RangeConditions(float(temp), float(speed), ac)
        ev = evaluate_battery(inputs, cond, with_shap=False)
        scenarios.append({"conditions": asdict(cond), "range_estimate": asdict(ev.range_estimate)})
    payload = {
        "note": "Scenarios use the saved model's prediction for the MEDIAN TRAINING ROW of the pipeline's feature table (a real "
                "data row, not a user vehicle), with a 60 kWh reference pack.",
        "inputs": inputs,
        "scenarios": scenarios,
    }
    RANGE_SCENARIOS_PATH.parent.mkdir(parents=True, exist_ok=True)
    RANGE_SCENARIOS_PATH.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"Wrote {RANGE_SCENARIOS_PATH}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
