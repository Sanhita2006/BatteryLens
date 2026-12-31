"""Check NASA PCoE .mat files before training. Reads real files only; never creates data.

Usage:  python scripts/check_dataset.py [directory]      (default: data/raw/nasa_pcoe)

Verifies for each B*.mat: a struct named like the file with a `cycle` array; each cycle has type/ambient_temperature/time/data;
discharge cycles carry a scalar `Capacity` (Ah); charge cycles carry Voltage_measured / Current_measured / Time. Prints counts
and the first/last capacity, so you can see the loader will understand your files. Exit code 1 if anything is missing.
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from scipy.io import loadmat

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from src.config import NASA_BATTERY_FILES, RAW_NASA_DIR  # noqa: E402


def check_file(path: Path) -> list[str]:
    problems: list[str] = []
    mat = loadmat(str(path), squeeze_me=True, struct_as_record=False)
    key = path.stem if path.stem in mat else next((k for k in mat if not k.startswith("__")), None)
    if key is None or not hasattr(mat[key], "cycle"):
        return [f"{path.name}: no struct with a `cycle` array"]
    cycles = np.atleast_1d(mat[key].cycle)
    n_dis = n_chg = n_imp = 0
    caps: list[float] = []
    for i, c in enumerate(cycles):
        for f in ("type", "ambient_temperature", "time", "data"):
            if not hasattr(c, f):
                problems.append(f"{path.name}: cycle {i} lacks `{f}`")
                break
        else:
            t = str(c.type).strip().lower()
            if t == "discharge":
                n_dis += 1
                cap = np.atleast_1d(getattr(c.data, "Capacity", np.array([])))
                if cap.size == 0:
                    problems.append(f"{path.name}: discharge cycle {i} has no Capacity")
                else:
                    caps.append(float(cap.ravel()[0]))
            elif t == "charge":
                n_chg += 1
                for f in ("Voltage_measured", "Current_measured", "Time"):
                    if not hasattr(c.data, f):
                        problems.append(f"{path.name}: charge cycle {i} lacks {f}")
                        break
            elif t == "impedance":
                n_imp += 1
            if np.atleast_1d(c.time).size < 6:
                problems.append(f"{path.name}: cycle {i} time is not a 6-element date vector")
    summary = f"{path.name}: {len(cycles)} cycles ({n_chg} charge, {n_dis} discharge, {n_imp} impedance)"
    if caps:
        summary += f"; capacity {caps[0]:.3f} -> {caps[-1]:.3f} Ah"
    print(summary)
    return problems


def main() -> int:
    root = Path(sys.argv[1]) if len(sys.argv) > 1 else RAW_NASA_DIR
    files = sorted(root.glob("B*.mat"))
    if not files:
        print(f"No B*.mat files in {root}.\nDownload the NASA PCoE 'Li-ion Battery Aging Datasets' (https://data.nasa.gov/dataset/li-ion-battery-aging-datasets) "
              f"and place the B*.mat files in {root}.")
        return 1
    expected = set(NASA_BATTERY_FILES)
    missing = sorted(expected - {f.name for f in files})
    problems: list[str] = []
    for f in files:
        try:
            problems += check_file(f)
        except Exception as exc:  # noqa: BLE001 - report any unreadable file
            problems.append(f"{f.name}: cannot be read ({exc})")
    print(f"\n{len(files)} file(s) found; {len(missing)} of the 29 expected files missing" + (f": {', '.join(missing)}" if missing else "."))
    for p in problems:
        print("PROBLEM:", p)
    return 1 if (problems or missing) else 0


if __name__ == "__main__":
    sys.exit(main())
