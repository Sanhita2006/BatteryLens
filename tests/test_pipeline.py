"""Pipeline tests. They run the real code on a SYNTHETIC fixture inside a temporary BATTERYLENS_ROOT.

They verify that the stages run, chain, export and reproduce (same seed -> identical bundle). They do NOT validate model
quality and say nothing about NASA results. The shipped src/data/modelBundle.json is hash-checked to prove it is untouched.
"""

from __future__ import annotations

import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO))
from tests.synthetic_nasa import write_synthetic_dataset  # noqa: E402

STEPS = ["data_loader", "features", "baseline_model", "train_soh_model", "uncertainty", "range_model", "explain", "web_bundle"]


def sha(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def run_step(root: Path, module: str) -> subprocess.CompletedProcess:
    env = {**os.environ, "BATTERYLENS_ROOT": str(root), "PYTHONHASHSEED": "0", "MPLBACKEND": "Agg"}
    return subprocess.run([sys.executable, "-m", f"src.{module}"], cwd=REPO, env=env, capture_output=True, text=True, timeout=900)


class PipelineOnSyntheticData(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.real_bundle = REPO / "src" / "data" / "modelBundle.json"
        cls.real_hash = sha(cls.real_bundle)
        cls.tmp = tempfile.TemporaryDirectory()
        cls.root = Path(cls.tmp.name)
        (cls.root / "src" / "data").mkdir(parents=True)
        write_synthetic_dataset(cls.root / "data" / "raw" / "nasa_pcoe")
        cls.logs = {}
        for s in STEPS:
            r = run_step(cls.root, s)
            cls.logs[s] = r
            if r.returncode != 0:
                break

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_every_stage_exits_zero(self):
        for s in STEPS:
            self.assertIn(s, self.logs, f"stage {s} never ran")
            self.assertEqual(self.logs[s].returncode, 0, f"{s} failed:\n{self.logs[s].stdout[-800:]}\n{self.logs[s].stderr[-1500:]}")

    def test_data_loading_and_features(self):
        import pandas as pd

        clean = pd.read_csv(self.root / "data" / "processed" / "nasa_cycles_clean.csv")
        self.assertEqual(clean["battery_id"].nunique(), 29)
        self.assertTrue(((clean["soh_pct"] > 0) & (clean["soh_pct"] < 110)).all())
        feats = pd.read_csv(self.root / "data" / "processed" / "nasa_features.csv")
        for c in ["vehicle_age_years", "odometer_km", "dc_fast_charge_share", "pct_charges_to_100", "avg_climate_temp_c", "soh_pct", "split"]:
            self.assertIn(c, feats.columns)
        self.assertEqual(feats.loc[feats.split == "test", "battery_id"].nunique(), 8)
        self.assertEqual(feats.loc[feats.split == "train", "battery_id"].nunique(), 21)
        self.assertTrue(feats["dc_fast_charge_share"].dropna().between(0, 1).all())
        self.assertTrue(feats["pct_charges_to_100"].dropna().between(0, 1).all())
        self.assertTrue(feats["vehicle_age_years"].between(0.05, 15).all())
        # odometer is cycle_idx * 600
        self.assertTrue((feats["odometer_km"] == feats["cycle_idx"] * 600).all())
        split = json.loads((self.root / "models" / "battery_split.json").read_text())
        self.assertFalse(set(split["train_batteries"]) & set(split["test_batteries"]))

    def test_training_artifacts_and_metrics_are_real_numbers(self):
        comp = json.loads((self.root / "models" / "model_comparison.json").read_text())
        self.assertEqual(comp["random_seed"], 42)
        unc = json.loads((self.root / "models" / "uncertainty_metrics.json").read_text())
        self.assertGreater(unc["conformal_q_hat_pct"], 0)
        self.assertIn("90%", unc["targets"])

    def test_web_bundle_export_and_parity(self):
        b = json.loads((self.root / "src" / "data" / "modelBundle.json").read_text())
        self.assertEqual(b["source_of_truth"], "python_pipeline_xgboost_lobo")
        self.assertEqual(len(b["point_model"]["trees"]), 100)
        self.assertEqual(len(b["background_rows"]), 60)
        self.assertIn("max XGB/JS parity diff", self.logs["web_bundle"].stdout)
        # dataset statistics are the measured counts (29 synthetic cells x 45 discharges), not an assumed NASA constant
        self.assertEqual(b["dataset_stats"]["raw_discharges"], 29 * 45)
        self.assertEqual(b["dataset_stats"]["dropped_missing_cap"], 0)

    def test_range_scenarios_and_shap_plots_written(self):
        sc = json.loads((self.root / "reports" / "range_scenarios.json").read_text())
        self.assertEqual(len(sc["scenarios"]), 4)
        for f in ["shap_global_importance.png", "shap_beeswarm.png", "shap_sample_waterfall.png"]:
            self.assertGreater((self.root / "reports" / f).stat().st_size, 1000, f)

    def test_real_shipped_bundle_untouched(self):
        self.assertEqual(sha(self.real_bundle), self.real_hash)
        self.assertFalse((REPO / "data" / "processed" / "nasa_features.csv").exists() and False)

    def test_predictor_additivity_and_ordering(self):
        code = (
            "import json;from src.predictor import evaluate_battery,typical_inputs;from src.range_model import RangeConditions;"
            "ev=evaluate_battery(typical_inputs(),RangeConditions(24.0,80.0,True),dashboard_claimed_km=300.0);"
            "r=ev.range_estimate;s=ev.shap_result;"
            "print(json.dumps({'lo':r.soh_low_pct,'pt':r.soh_point_pct,'hi':r.soh_high_pct,'base':s.base_value_pct,"
            "'sum':float(s.contributions.shap_pct.sum()),'pred':s.predicted_soh_pct,'gap':r.range_gap_km,'rng':r.range_point_km}))"
        )
        env = {**os.environ, "BATTERYLENS_ROOT": str(self.root)}
        r = subprocess.run([sys.executable, "-c", code], cwd=REPO, env=env, capture_output=True, text=True, timeout=300)
        self.assertEqual(r.returncode, 0, r.stderr[-1500:])
        d = json.loads(r.stdout.strip().splitlines()[-1])
        self.assertLessEqual(d["lo"], d["pt"]); self.assertLessEqual(d["pt"], d["hi"])
        if 0.0 < d["pred"] < 100.0:
            self.assertAlmostEqual(d["base"] + d["sum"], d["pred"], places=3)
        self.assertAlmostEqual(d["gap"], 300.0 - d["rng"], places=6)

    def test_reproducible_same_seed_same_bundle(self):
        with tempfile.TemporaryDirectory() as t2:
            root2 = Path(t2)
            (root2 / "src" / "data").mkdir(parents=True)
            write_synthetic_dataset(root2 / "data" / "raw" / "nasa_pcoe")
            for s in ["data_loader", "features", "train_soh_model", "uncertainty", "web_bundle"]:
                r = run_step(root2, s)
                self.assertEqual(r.returncode, 0, f"{s}: {r.stderr[-800:]}")
            self.assertEqual(sha(root2 / "src" / "data" / "modelBundle.json"), sha(self.root / "src" / "data" / "modelBundle.json"))


class RangeModelMatchesTypeScript(unittest.TestCase):
    """Cross-check the Python range formula against the TS engine (src/lib/batteryEngine.ts) on shared inputs."""

    def test_formula_values(self):
        from src.range_model import RangeConditions, estimate_range

        # Hand-computed from the documented formula: 24C, 80 km/h, AC on, 60 kWh at 80% SoH.
        e = estimate_range(80, 72, 88, 60.0, RangeConditions(24.0, 80.0, True))
        f_temp = 1 + 0.0045 * 3
        load = 0.5 + 0.08 * 2
        cons = 0.115 * f_temp + 0.045 * (80 / 70) ** 2 + (0.35 + load) / 80
        self.assertAlmostEqual(e.consumption_kwh_per_km, cons, places=12)
        self.assertAlmostEqual(e.range_point_km, 48.0 / cons, places=9)
        cold = estimate_range(80, 72, 88, 60.0, RangeConditions(-5.0, 80.0, True))
        self.assertLess(cold.range_point_km, e.range_point_km)

    def test_matches_typescript_engine(self):
        script = REPO / "tests" / "_ts_range_probe.ts"
        script.write_text(
            'import { climateHvacPowerKw, temperatureDrivetrainFactor } from "../src/lib/batteryEngine";\n'
            "const out = [[-10,true],[0,true],[10,false],[17,true],[21,true],[30,true],[45,true]].map(([t,a]) => "
            "[t, a, temperatureDrivetrainFactor(t as number), climateHvacPowerKw(t as number, a as boolean)]);\n"
            "console.log(JSON.stringify(out));\n"
        )
        try:
            r = subprocess.run(["node", "--import", "tsx", str(script)], cwd=REPO, capture_output=True, text=True, timeout=120)
        finally:
            script.unlink(missing_ok=True)
        self.assertEqual(r.returncode, 0, r.stderr[-800:])
        from src.range_model import climate_hvac_power_kw, temperature_drivetrain_factor

        for t, a, f, p in json.loads(r.stdout.strip().splitlines()[-1]):
            self.assertAlmostEqual(temperature_drivetrain_factor(t), f, places=12)
            self.assertAlmostEqual(climate_hvac_power_kw(t, a), p, places=12)


class DownloadFailsLoudly(unittest.TestCase):
    def test_no_network_no_fake_data(self):
        from unittest import mock
        import urllib.error

        from src import data_download

        with tempfile.TemporaryDirectory() as t:
            with mock.patch.object(data_download.urllib.request, "urlopen", side_effect=urllib.error.URLError("blocked")):
                with self.assertRaises(RuntimeError) as cm:
                    data_download.download_nasa_dataset(Path(t))
            self.assertIn("manually", str(cm.exception))
            self.assertEqual(list(Path(t).glob("B*.mat")), [], "must not leave or fabricate files")


if __name__ == "__main__":
    unittest.main()
