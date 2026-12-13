"""Compact booktabs tables suitable for the final report."""
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1] / "results"


def export(df, stem, precision):
    path = ROOT / "tables" / stem
    df.to_csv(path.with_suffix(".csv"), index=False)
    df.to_latex(path.with_suffix(".tex"), index=False, escape=True, float_format=precision)


def main():
    t1 = pd.read_csv(ROOT / "raw/T1-01_runs.csv")
    t2 = pd.read_csv(ROOT / "raw/T2-01_ablation.csv")
    selected = t2[t2.method.isin(["M1_no_route", "M1_with_graph"])]
    runs = pd.concat([t1, selected])
    if not runs.groupby(["method", "metric"]).seed.nunique().eq(5).all():
        raise ValueError("Expected five paired seeds for every metric")
    means = runs.pivot_table(index="method", columns="metric", values="value", sort=False)
    means["Gain"] = means.loc["M0_smoothed", "brier"] - means.brier
    compact = means[["brier", "Gain", "ece", "pr_auc"]].reset_index()
    compact.columns = ["Model", "Brier", "Gain", "ECE", "AP"]
    export(compact, "Final_models", "%.7f")
    raw = pd.read_csv(ROOT / "raw/T7-01_pool_solvency.csv")
    pool = raw[["safety_loading", "total_premiums_eth", "total_payouts_eth",
                "loss_ratio", "ending_balance_eth", "n_rejected_low_reserve"]].copy()
    pool.columns = ["Loading", "Fees", "Paid", "LR", "End", "Rejected"]
    export(pool, "Final_pool", "%.4f")


if __name__ == "__main__":
    main()
