"""SYNTHETIC stand-in for the NASA PCoE .mat structure, used ONLY to test the pipeline code paths.

These files are generated pseudo-random data with the same container layout as the real NASA files. Any model trained on
them is meaningless and must never be used or reported as NASA results. Tests run them in a temporary BATTERYLENS_ROOT.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
from scipy.io import savemat

from src.config import NASA_BATTERY_FILES

AMBIENT = {"B0005": 24, "B0018": 24, "B0025": 24}


def _struct(**fields):
    dt = np.dtype([(k, "O") for k in fields])
    arr = np.empty((1, 1), dtype=dt)
    for k, v in fields.items():
        arr[0, 0][k] = v
    return arr


def write_synthetic_battery(path: Path, seed: int, n_cycles: int = 45) -> None:
    rng = np.random.default_rng(seed)
    ambient = int(rng.choice([4, 24, 43]))
    fade = rng.uniform(0.004, 0.009)
    cycles = []
    day = 0.0
    for i in range(n_cycles):
        day += rng.uniform(0.3, 1.2)
        t = np.array([2008, 4, 1, 0, 0, 0.0]) + np.array([0, 0, int(day), 0, 0, 0])
        n = 60
        tt = np.linspace(0, 3600, n)
        volt = np.concatenate([np.linspace(3.4, 4.2, n // 2), np.full(n - n // 2, 4.2)])
        cur = np.concatenate([np.full(n // 2, 1.5), np.linspace(1.5, 0.02, n - n // 2)])
        cycles.append(_struct(type="charge", ambient_temperature=float(ambient), time=t,
                              data=_struct(Voltage_measured=volt, Current_measured=cur, Time=tt)))
        cap = max(0.3, 1.85 * (1 - fade * i) + rng.normal(0, 0.01))
        cycles.append(_struct(type="discharge", ambient_temperature=float(ambient), time=t,
                              data=_struct(Capacity=cap, Time=tt, Voltage_measured=volt, Current_measured=-cur)))
    arr = np.empty((1, len(cycles)), dtype=cycles[0].dtype)
    for j, c in enumerate(cycles):
        arr[0, j] = c[0, 0]
    savemat(str(path), {path.stem: _struct(cycle=arr)})


def write_synthetic_dataset(raw_dir: Path) -> list[Path]:
    raw_dir.mkdir(parents=True, exist_ok=True)
    out = []
    for k, name in enumerate(NASA_BATTERY_FILES):
        p = raw_dir / name
        write_synthetic_battery(p, seed=1000 + k)
        out.append(p)
    return out
