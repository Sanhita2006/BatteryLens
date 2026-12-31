"""Run the entire BatteryLens ML pipeline end to end with one command.

Executes these stages in order, verifies expected output files after each step,
and prints the final results table strictly from saved JSON metric files:
    1. data_download (skippable with --skip-download)
    2. data_loader
    3. features
    4. baseline_model
    5. train_soh_model
    6. uncertainty
    7. range_model
    8. explain

Usage:
    python run_pipeline.py
    python run_pipeline.py --skip-download
"""

from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

from src.config import (
    BASELINE_METRICS_PATH,
    BASELINE_MODEL_PATH,
    BATTERY_SPLIT_JSON,
    DATA_DIR,
    MAIN_MODEL_PATH,
    MODEL_COMPARISON_PATH,
    NASA_BATTERY_FILES,
    NASA_CLEAN_CSV,
    NASA_FEATURES_CSV,
    PROJECT_ROOT,
    RANGE_SCENARIOS_PATH,
    RAW_NASA_DIR,
    SHAP_BEESWARM_PNG,
    SHAP_GLOBAL_PNG,
    SHAP_LOCAL_PNG,
    UNCERTAINTY_METRICS_PATH,
    UNCERTAINTY_MODEL_PATH,
    WEB_BUNDLE_PATH,
)


def _find_raw_mat_files() -> list[Path]:
    """Return existing NASA .mat files from data/raw/nasa_pcoe/ or data/raw/."""
    files = sorted(RAW_NASA_DIR.glob("B*.mat"))
    if not files:
        files = sorted((DATA_DIR / "raw").glob("B*.mat"))
    return [p for p in files if p.is_file() and p.stat().st_size > 10_000]


def _print_manual_download_instructions() -> None:
    print(
        "\n========================================================================\n"
        "MANUAL NASA PCoE DOWNLOAD INSTRUCTIONS (NO DATA WAS SIMULATED)\n"
        "========================================================================\n"
        "1. Open in your browser:\n"
        "   https://github.com/MullaAhmed/Predicting-RUL-for-EV-Battery\n"
        "2. Download the B*.mat battery files (e.g., B0005.mat ... B0056.mat;\n"
        f"   expected {len(NASA_BATTERY_FILES)} files total).\n"
        "   (Note: Official legacy NASA ti.arc.nasa.gov/c/5 and phm-datasets S3\n"
        "   links currently return HTTP 404/403.)\n"
        "3. Save the .mat files into:\n"
        f"   {DATA_DIR / 'raw'}   (or {RAW_NASA_DIR})\n"
        "4. Resume the pipeline starting from data_loader:\n"
        "   python run_pipeline.py --skip-download\n"
        "   (or run individually: python -m src.data_loader && python -m src.features ...)\n"
        "========================================================================",
        file=sys.stderr,
    )


def _rel(path: Path) -> str:
    try:
        return str(path.relative_to(PROJECT_ROOT))
    except ValueError:
        return str(path)


def _run_module_step(module_name: str) -> int:
    print(f"\n--- Running python -m {module_name} ---")
    completed = subprocess.run(
        [sys.executable, "-m", module_name],
        cwd=str(PROJECT_ROOT),
        check=False,
    )
    return int(completed.returncode)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Run the full BatteryLens ML pipeline and verify all saved outputs."
    )
    parser.add_argument(
        "--skip-download",
        action="store_true",
        help="Skip src.data_download and use existing .mat files in data/raw/.",
    )
    args = parser.parse_args()

    # Step 1: data_download
    if args.skip_download:
        mat_files = _find_raw_mat_files()
        if not mat_files:
            print(
                f"[ERROR] --skip-download requested, but no B*.mat files were found in "
                f"{RAW_NASA_DIR} or {DATA_DIR / 'raw'}.",
                file=sys.stderr,
            )
            _print_manual_download_instructions()
            sys.exit(1)
        print(
            f"OK [data_download skipped]: found {len(mat_files)} existing .mat files in "
            f"{_rel(mat_files[0].parent)}"
        )
    else:
        rc = _run_module_step("src.data_download")
        mat_files = _find_raw_mat_files()
        if rc != 0 or not mat_files:
            print(
                f"\n[ERROR] Step 'data_download' failed (exit code {rc}).",
                file=sys.stderr,
            )
            _print_manual_download_instructions()
            sys.exit(1)
        print(
            f"OK [data_download]: {_rel(mat_files[0].parent)}/*.mat ({len(mat_files)} files)"
        )

    # Steps 2..9 in exact order
    steps: list[tuple[str, list[Path]]] = [
        ("data_loader", [NASA_CLEAN_CSV]),
        ("features", [NASA_FEATURES_CSV, BATTERY_SPLIT_JSON]),
        ("baseline_model", [BASELINE_MODEL_PATH, BASELINE_METRICS_PATH]),
        ("train_soh_model", [MAIN_MODEL_PATH, MODEL_COMPARISON_PATH]),
        ("uncertainty", [UNCERTAINTY_MODEL_PATH, UNCERTAINTY_METRICS_PATH]),
        ("range_model", [RANGE_SCENARIOS_PATH]),
        ("explain", [SHAP_GLOBAL_PNG, SHAP_BEESWARM_PNG, SHAP_LOCAL_PNG]),
        ("web_bundle", [WEB_BUNDLE_PATH]),
    ]

    for step_name, expected_outputs in steps:
        rc = _run_module_step(f"src.{step_name}")
        if rc != 0:
            print(
                f"\n[ERROR] Pipeline stopped: step '{step_name}' failed with exit code {rc}.",
                file=sys.stderr,
            )
            sys.exit(rc)

        missing = [
            p for p in expected_outputs if not p.exists() or p.stat().st_size == 0
        ]
        if missing:
            missing_list = ", ".join(_rel(p) for p in missing)
            print(
                f"\n[ERROR] Step '{step_name}' finished, but expected output file(s) are "
                f"missing or empty: {missing_list}",
                file=sys.stderr,
            )
            sys.exit(1)

        ok_files = ", ".join(_rel(p) for p in expected_outputs)
        print(f"OK [{step_name}]: {ok_files}")

    # Final step: print results table strictly from saved JSON metric files
    print("\n--- Final Saved Metrics (via src.report_metrics) ---")
    rc_report = _run_module_step("src.report_metrics")
    if rc_report != 0:
        print(
            f"\n[ERROR] Failed to print saved metrics via src.report_metrics (exit code {rc_report}).",
            file=sys.stderr,
        )
        sys.exit(rc_report)


if __name__ == "__main__":
    main()
