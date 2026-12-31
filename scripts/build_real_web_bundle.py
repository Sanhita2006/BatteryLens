"""Single-source-of-truth web bundle builder.

Delegates directly to the canonical Python ML pipeline (`src.data_download`,
`src.data_loader`, `src.features`, `src.baseline_model`, `src.train_soh_model`,
`src.uncertainty`, and `src.web_bundle`) so the Python pipeline and the React
web bundle always produce identical splits, models, metrics, and intervals.

Usage:
    python scripts/build_real_web_bundle.py
"""

from __future__ import annotations

from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from src.baseline_model import train_baseline_model
from src.config import NASA_CLEAN_CSV, NASA_FEATURES_CSV, RAW_NASA_DIR
from src.data_download import download_nasa_dataset
from src.data_loader import load_and_clean_nasa
from src.features import build_features
from src.train_soh_model import train_main_soh_model
from src.uncertainty import train_uncertainty_models
from src.web_bundle import build_web_bundle


def main() -> None:
    mat_files = sorted(RAW_NASA_DIR.glob("B*.mat"))
    if len(mat_files) < 29:
        download_nasa_dataset()

    clean_df = load_and_clean_nasa()
    NASA_CLEAN_CSV.parent.mkdir(parents=True, exist_ok=True)
    clean_df.to_csv(NASA_CLEAN_CSV, index=False)

    build_features()
    train_baseline_model()
    train_main_soh_model()
    train_uncertainty_models()
    build_web_bundle()


if __name__ == "__main__":
    main()
