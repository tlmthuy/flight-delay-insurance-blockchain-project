"""One-command regeneration of all ANTs tables and figures from results/raw/."""
from __future__ import annotations

from pathlib import Path
import argparse
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "results" / "raw"
PY = sys.executable


def run(args: list[str]) -> None:
    print(">", " ".join(args))
    subprocess.run([PY, *args], cwd=ROOT, check=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--risk-only", action="store_true")
    args = parser.parse_args()
    if all((RAW / name).exists() for name in ("Q4_train_routes.csv", "Q4_daily_stress.csv")):
        run(["scripts/q4_figures.py"])
    if not args.risk_only:
        # Always draw workflow vector diagram
        run(["scripts/make_figures.py", "workflow"])

        # Real blockchain / EVM raw outputs (T3, T4, T5-01, T6-01)
        if (RAW / "T5-01_gas.csv").exists():
            run(["scripts/aggregate.py", "gas", "results/raw/T5-01_gas.csv", "--gas-price-gwei", "20"])
            run(["scripts/make_figures.py", "gas_b0_b1", "results/raw/T5-01_gas.csv"])
            run(["scripts/make_figures.py", "gas_dots", "results/raw/T5-01_gas.csv"])

        if (RAW / "T3_T4_tests.csv").exists():
            run(["scripts/aggregate.py", "tests", "results/raw/T3_T4_tests.csv"])

        if (RAW / "T6-01_e2e.csv").exists():
            run(["scripts/aggregate.py", "e2e", "results/raw/T6-01_e2e.csv"])
            run(["scripts/make_figures.py", "e2e", "results/raw/T6-01_e2e.csv"])

    # ML / Graph / Pool solvency outputs (generated once Kaggle flights.csv is supplied)
    if (RAW / "T1-01_runs.csv").exists():
        run(["scripts/aggregate.py", "runs", "results/raw/T1-01_runs.csv", "--baseline", "M0_smoothed"])
        run(["scripts/make_figures.py", "runs", "results/raw/T1-01_runs.csv", "--metric", "brier", "--baseline", "M0_smoothed"])
    if (RAW / "T1-01_calibration_bins.csv").exists():
        run(["scripts/make_figures.py", "calibration", "results/raw/T1-01_calibration_bins.csv"])
    if (RAW / "T2-01_ablation.csv").exists():
        run(["scripts/aggregate.py", "runs", "results/raw/T2-01_ablation.csv", "--baseline", "M1_full"])
        run(["scripts/make_figures.py", "runs", "results/raw/T2-01_ablation.csv", "--metric", "brier", "--baseline", "M1_full"])
    if (RAW / "T7-01_pool_solvency.csv").exists():
        run(["scripts/aggregate.py", "pool", "results/raw/T7-01_pool_solvency.csv"])
        run(["scripts/make_figures.py", "pool", "results/raw/T7-01_pool_solvency.csv"])


    if all((RAW / f).exists() for f in ("T1-01_runs.csv", "T2-01_ablation.csv", "T7-01_pool_solvency.csv")):
        run(["scripts/final_tables.py"])


if __name__ == "__main__":
    main()
