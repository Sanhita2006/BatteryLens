"""Central configuration for BatteryLens.

Defines deterministic seeds, project directories, verified dataset
sources, buyer-visible feature schemas, and model artifact paths.
"""

import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

# Fixed random seed for reproducibility across all stages
RANDOM_SEED: int = 42

# Project directory paths
# BATTERYLENS_ROOT lets tests and CI run the whole pipeline in a scratch directory without touching the real data/,
# models/, reports/ or the shipped src/data/modelBundle.json.
PROJECT_ROOT: Path = (
    Path(os.environ["BATTERYLENS_ROOT"]).resolve()
    if os.environ.get("BATTERYLENS_ROOT")
    else Path(__file__).resolve().parent.parent
)
DATA_DIR: Path = PROJECT_ROOT / "data"
RAW_NASA_DIR: Path = DATA_DIR / "raw" / "nasa_pcoe"
PROCESSED_DIR: Path = DATA_DIR / "processed"
MODELS_DIR: Path = PROJECT_ROOT / "models"
REPORTS_DIR: Path = PROJECT_ROOT / "reports"

# Processed dataset paths
NASA_CLEAN_CSV: Path = PROCESSED_DIR / "nasa_cycles_clean.csv"
NASA_FEATURES_CSV: Path = PROCESSED_DIR / "nasa_features.csv"

# Saved split and model artifact paths
BATTERY_SPLIT_JSON: Path = MODELS_DIR / "battery_split.json"
BASELINE_MODEL_PATH: Path = MODELS_DIR / "baseline_soh_model.joblib"
BASELINE_METRICS_PATH: Path = MODELS_DIR / "baseline_metrics.json"
MAIN_MODEL_PATH: Path = MODELS_DIR / "main_soh_model.joblib"
MODEL_COMPARISON_PATH: Path = MODELS_DIR / "model_comparison.json"
UNCERTAINTY_MODEL_PATH: Path = MODELS_DIR / "uncertainty_models.joblib"
UNCERTAINTY_METRICS_PATH: Path = MODELS_DIR / "uncertainty_metrics.json"
TARGET_INTERVAL_COVERAGE: float = 0.80
UNCERTAINTY_TARGET_COVERAGES: tuple[float, ...] = (0.80, 0.90)

# Stage 5-6 saved report artifact paths
RANGE_SCENARIOS_PATH: Path = REPORTS_DIR / "range_scenarios.json"
SHAP_GLOBAL_PNG: Path = REPORTS_DIR / "shap_global_importance.png"
SHAP_BEESWARM_PNG: Path = REPORTS_DIR / "shap_beeswarm.png"
SHAP_LOCAL_PNG: Path = REPORTS_DIR / "shap_sample_waterfall.png"
WEB_BUNDLE_PATH: Path = PROJECT_ROOT / "src" / "data" / "modelBundle.json"

# Stage 8-9 GenAI & synthetic demo asset paths
GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "").strip() or "gemini-2.5-flash"
SAMPLE_DASHBOARD_PNG: Path = REPORTS_DIR / "sample_dashboard.png"

# NASA PCoE Li-ion Battery Aging Dataset specifications
# Rated nominal capacity of the NASA 18650 cells is 2.0 Ah per NASA README.txt
NASA_RATED_CAPACITY_AH: float = 2.0
NASA_CHEMISTRY_LABEL: str = "NCA/LCO"
NASA_EQUIV_PACK_KWH: float = 60.0

# Lab-to-EV proxy scaling assumptions (documented in README.md)
# 1 deep 100%-DoD ~1C NASA lab cycle is mapped to 600 km of mixed EV driving
ACCEL_KM_PER_LAB_CYCLE: float = 600.0
# Accelerated lab wall-clock days scaled to calendar EV years
CALENDAR_ACCEL_FACTOR: float = 18.0
# Fallback days per lab cycle if timestamp is missing
FALLBACK_DAYS_PER_CYCLE: float = 0.5

# Buyer-visible model inputs (strictly no lab-only signals; dead constant inputs excluded)
BASELINE_FEATURES: list[str] = [
    "vehicle_age_years",
    "odometer_km",
]

BUYER_VISIBLE_NUMERIC_FEATURES: list[str] = [
    "vehicle_age_years",
    "odometer_km",
    "dc_fast_charge_share",
    "pct_charges_to_100",
    "avg_climate_temp_c",
]

BUYER_VISIBLE_CATEGORICAL_FEATURES: list[str] = []

# Inputs collected for physics range scaling or UI display only (zero SoH model influence)
INACTIVE_SOH_FEATURES: list[str] = [
    "rated_capacity_kwh",
    "chemistry",
]

BUYER_VISIBLE_FEATURES: list[str] = (
    BUYER_VISIBLE_NUMERIC_FEATURES + BUYER_VISIBLE_CATEGORICAL_FEATURES
)

# Held-out test batteries (8 of 29 cells; the other 21 are the training/LOBO set). Taken from the Formula & Assumptions
# page and the shipped bundle's split sizes. The split is by battery, never by cycle.
TEST_BATTERY_IDS: list[str] = [
    "B0007", "B0026", "B0028", "B0029", "B0040", "B0046", "B0047", "B0053",
]

TARGET_COL: str = "soh_pct"
GROUP_COL: str = "battery_id"

# Verified raw GitHub mirror of the original NASA PCoE .mat files
# (Used because official NASA ti.arc.nasa.gov/c/5 and phm-datasets S3 links
# currently return HTTP 404 / 403 Forbidden.)
NASA_MIRROR_BASE_URL: str = (
    "https://raw.githubusercontent.com/MullaAhmed/"
    "Predicting-RUL-for-EV-Battery/main"
)

# 29 NASA PCoE battery .mat files available in the verified mirror,
# spanning room (~24 C), hot (~43 C), and cold (~4 C) ambient chambers.
NASA_BATTERY_FILES: list[str] = [
    "B0005.mat", "B0006.mat", "B0007.mat", "B0018.mat",
    "B0025.mat", "B0026.mat", "B0027.mat", "B0028.mat",
    "B0029.mat", "B0030.mat", "B0031.mat", "B0032.mat",
    "B0033.mat", "B0034.mat", "B0036.mat",
    "B0038.mat", "B0039.mat", "B0040.mat", "B0041.mat",
    "B0045.mat", "B0046.mat", "B0047.mat", "B0048.mat",
    "B0049.mat", "B0051.mat",
    "B0053.mat", "B0054.mat", "B0055.mat", "B0056.mat",
]
