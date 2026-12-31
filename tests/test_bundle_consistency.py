"""Python evaluation of the SHIPPED browser bundle must equal the TypeScript engine's result (same trees, same float32 comparator).

Checks the browser inference path against an independent implementation. It does NOT validate accuracy, and does not need the NASA data.
"""
import json
import subprocess
import unittest
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parent.parent
BUNDLE = json.loads((REPO / "src" / "data" / "modelBundle.json").read_text())


def tree(node, x):
    while "leaf" not in node:
        node = node["l"] if np.float32(x[node["f"]]) < np.float32(node["t"]) else node["r"]
    return float(node["leaf"])


def predict(x):
    pm = BUNDLE["point_model"]
    return float(np.clip(pm["base_score"] + pm["learning_rate"] * sum(tree(t, x) for t in pm["trees"]), 0, 100))


class BundleConsistency(unittest.TestCase):
    def test_typescript_matches_python_on_presets_and_grid(self):
        script = REPO / "tests" / "_ts_bundle_probe.ts"
        script.write_text(
            'import { evaluateBatteryLens } from "../src/lib/batteryEngine";\nimport { PRESETS } from "../src/lib/presets";\n'
            "const all = {vehicle_age_years:true,odometer_km:true,dc_fast_charge_share:true,pct_charges_to_100:true,avg_climate_temp_c:true};\n"
            "const out:any[]=[];\nconst cond={driving_temp_c:24,speed_kmh:80,ac_on:true};\n"
            "for (const p of Object.values(PRESETS)) { const e=evaluateBatteryLens(p.inputs, all as any, cond); out.push({x:[p.inputs.vehicle_age_years,p.inputs.odometer_km,p.inputs.dc_fast_charge_share,p.inputs.pct_charges_to_100,p.inputs.avg_climate_temp_c], soh:e.sohPointPct}); }\n"
            "for (const a of [0.5,3,8,14]) for (const o of [1000,50000,200000]) for (const t of [4,24,43]) { const inp={...Object.values(PRESETS)[0].inputs, vehicle_age_years:a, odometer_km:o, avg_climate_temp_c:t, dc_fast_charge_share:0.5, pct_charges_to_100:0.5}; const e=evaluateBatteryLens(inp, all as any, cond); out.push({x:[a,o,0.5,0.5,t], soh:e.sohPointPct}); }\n"
            "console.log(JSON.stringify(out));\n"
        )
        try:
            r = subprocess.run(["node", "--import", "tsx", str(script)], cwd=REPO, capture_output=True, text=True, timeout=180)
        finally:
            script.unlink(missing_ok=True)
        self.assertEqual(r.returncode, 0, r.stderr[-800:])
        rows = json.loads(r.stdout.strip().splitlines()[-1])
        self.assertGreaterEqual(len(rows), 30)
        worst = max(abs(predict(row["x"]) - row["soh"]) for row in rows)
        self.assertLess(worst, 1e-9, f"TypeScript and Python disagree by {worst}")

    def test_bundle_metadata(self):
        self.assertEqual(BUNDLE["source_of_truth"], "python_pipeline_xgboost_lobo")
        self.assertEqual(len(BUNDLE["point_model"]["trees"]), 100)
        self.assertEqual(BUNDLE["point_model"]["features"], ["vehicle_age_years", "odometer_km", "dc_fast_charge_share", "pct_charges_to_100", "avg_climate_temp_c"])


if __name__ == "__main__":
    unittest.main()
