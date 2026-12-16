"""Run registered ML, graph ablation, calibration, robustness, and solvency experiments (T1, T2, T7)."""
from __future__ import annotations

import argparse
from datetime import date
import json
from pathlib import Path
import platform
import subprocess
from typing import Dict, List

import numpy as np
import pandas as pd
from sklearn.model_selection import StratifiedShuffleSplit

from .audit_and_split import audit_and_partition, sha256_file
from .m1_artifacts import save_m1_artifacts
from .models import (
    SmoothedCarrierBaseline,
    build_train_route_graph_features,
    compute_ece_and_bins,
    evaluate_probability_predictions,
    make_logistic_pipeline,
)
from .pool_backtest import simulate_pool_solvency

SEEDS = [17, 29, 43, 71, 101]
C_GRID = [0.1, 1.0, 10.0]

FULL_CAT = ["AIRLINE", "ORIGIN_AIRPORT", "DESTINATION_AIRPORT", "MONTH", "DAY_OF_WEEK", "SCHED_DEP_HOUR"]
NO_ROUTE_CAT = ["AIRLINE", "MONTH", "DAY_OF_WEEK", "SCHED_DEP_HOUR"]
BASE_NUM = ["DAY", "SCHEDULED_TIME", "DISTANCE"]
GRAPH_NUM = ["ORIGIN_PAGERANK", "DEST_PAGERANK", "ORIGIN_WEIGHTED_OUT_DEG", "DEST_WEIGHTED_IN_DEG"]


def _git_commit(repo_root: Path) -> str:
    try:
        return subprocess.check_output(["git", "rev-parse", "--short=7", "HEAD"], cwd=repo_root).decode().strip()
    except Exception:
        return "uncommitted"


def _select_model(
    train_df: pd.DataFrame,
    val_df: pd.DataFrame,
    cat_cols: List[str],
    num_cols: List[str],
    seed: int,
):
    best_c = C_GRID[0]
    best_brier = float("inf")
    y_tr = train_df["y"].to_numpy(dtype=int)
    y_val = val_df["y"].to_numpy(dtype=int)
    # Fit the train-only transform once. Reuse the selected fitted model.
    cols = cat_cols + num_cols
    prep = make_logistic_pipeline(cat_cols, num_cols, C_GRID[0], seed).named_steps["prep"]
    x_tr = prep.fit_transform(train_df[cols])
    x_val = prep.transform(val_df[cols])
    for c_val in sorted(C_GRID):
        pipe = make_logistic_pipeline(cat_cols, num_cols, c_value=c_val, seed=seed)
        pipe.steps[0] = ("prep", prep)
        clf = pipe.named_steps["clf"].fit(x_tr, y_tr)
        p_val = clf.predict_proba(x_val)[:, 1]
        print(seed, len(y_tr), len(cols), c_val, clf.n_iter_, flush=True)
        brier = float(np.mean((p_val - y_val) ** 2))
        if brier < best_brier - 1e-12:
            best_brier = brier
            best_c = c_val
            best_pipe = pipe
    return best_c, best_pipe


def run_all_ml_experiments(
    flights_csv: Path,
    repo_root: Path,
    crosswalk_csv: Path | None = None,
    train_subsample_frac: float = 0.8,
    m1_only: bool = False,
) -> None:
    """Execute T1-01, T2-01, T7-01, calibration, and pool solvency backtest on real data."""
    processed_dir = repo_root / "risk" / "data" / "processed"
    raw_results_dir = repo_root / "results" / "raw"
    audit, manifest = audit_and_partition(flights_csv, processed_dir, crosswalk_csv=crosswalk_csv)
    train_full = pd.read_csv(processed_dir / "train.csv")
    val_df = pd.read_csv(processed_dir / "val.csv")
    git_commit = _git_commit(repo_root)
    full_c, m1_full_pipe = _select_model(train_full, val_df, FULL_CAT, BASE_NUM, seed=SEEDS[0])
    save_m1_artifacts(processed_dir, m1_full_pipe, train_full, {
        "dataset_sha256": audit["source_sha256"],
        "crosswalk_sha256": audit["crosswalk_sha256"],
        "splits": {name: manifest["splits"][name] for name in ("train", "val")},
        "split_sha256": {name: sha256_file(processed_dir / name) for name in ("train.csv", "val.csv", "test.csv")},
        "training_commit": git_commit,
        "training_seed": SEEDS[0],
        "selected_c": full_c,
    })
    if m1_only:
        print(f"M1 quote artifacts written to {processed_dir}")
        return

    raw_results_dir.mkdir(parents=True, exist_ok=True)
    test_df = pd.read_csv(processed_dir / "test.csv")
    run_date = date.today().isoformat()
    machine = f"{platform.system()}-{platform.machine()}"

    t1_rows: List[Dict] = []
    t2_rows: List[Dict] = []
    t7_rows: List[Dict] = []

    y_test = test_df["y"].to_numpy(dtype=int)

    # Hold one full-data calibration / pool backtest prediction vector from M1_full
    m0_full = SmoothedCarrierBaseline(alpha=100.0).fit(train_full, train_full["y"].to_numpy(dtype=int))
    p_m0_full_test = m0_full.predict_proba(test_df)

    for name in ("AuditReport.json", "split_manifest.json"):
        (raw_results_dir / name).write_bytes((processed_dir / name).read_bytes())
    p_m1_full_test = m1_full_pipe.predict_proba(test_df[FULL_CAT + BASE_NUM])[:, 1]

    # Calibration curves (M0 vs M1)
    _, cal_m0 = compute_ece_and_bins(y_test, p_m0_full_test, n_bins=10)
    cal_m0["method"] = "M0_smoothed"
    _, cal_m1 = compute_ece_and_bins(y_test, p_m1_full_test, n_bins=10)
    cal_m1["method"] = "M1_logreg"
    pd.concat([cal_m0, cal_m1], ignore_index=True).to_csv(raw_results_dir / "T1-01_calibration_bins.csv", index=False)

    # Pool solvency backtest on Oct-Dec flights in the source file order.
    pool_df = simulate_pool_solvency(p_m1_full_test, y_test, initial_capital_eth=5.0, payout_eth=0.01)
    pool_df["scenario_id"] = "T7-01"
    pool_df["git_commit"] = git_commit
    pool_df["run_date"] = run_date
    pool_df.to_csv(raw_results_dir / "T7-01_pool_solvency.csv", index=False)

    # T1-01 & T2-01 paired 5-seed evaluation (stratified 80% Jan-Aug train subsample per seed, identical Sep val & Oct-Dec test)
    for seed in SEEDS:
        print("Training seed", seed, flush=True)
        sss = StratifiedShuffleSplit(n_splits=1, train_size=train_subsample_frac, random_state=seed)
        tr_idx, _ = next(sss.split(train_full, train_full["y"]))
        tr_sub = train_full.iloc[tr_idx].reset_index(drop=True)
        y_tr = tr_sub["y"].to_numpy(dtype=int)

        # M0 baseline (alpha=100)
        m0 = SmoothedCarrierBaseline(alpha=100.0).fit(tr_sub, y_tr)
        p_m0 = m0.predict_proba(test_df)
        met_m0 = evaluate_probability_predictions(y_test, p_m0)
        for k, v in met_m0.items():
            if k in ("brier", "pr_auc", "ece", "f1", "recall"):
                t1_rows.append(
                    dict(
                        scenario_id="T1-01",
                        hypothesis="H1",
                        method="M0_smoothed",
                        config_id="M2-frozen",
                        seed=seed,
                        fold=0,
                        metric=k,
                        value=v,
                        dataset="kaggle-bts-2015",
                        split="temporal-oct-dec",
                        git_commit=git_commit,
                        run_date=run_date,
                        machine=machine,
                    )
                )

        # M1 Logistic Regression (full schedule + route)
        best_c_full, m1 = _select_model(tr_sub, val_df, FULL_CAT, BASE_NUM, seed=seed)
        p_m1 = m1.predict_proba(test_df[FULL_CAT + BASE_NUM])[:, 1]
        met_m1 = evaluate_probability_predictions(y_test, p_m1)
        for k, v in met_m1.items():
            if k in ("brier", "pr_auc", "ece", "f1", "recall"):
                t1_rows.append(
                    dict(
                        scenario_id="T1-01",
                        hypothesis="H1",
                        method="M1_logreg",
                        config_id=f"M2-frozen-C{best_c_full}",
                        seed=seed,
                        fold=0,
                        metric=k,
                        value=v,
                        dataset="kaggle-bts-2015",
                        split="temporal-oct-dec",
                        git_commit=git_commit,
                        run_date=run_date,
                        machine=machine,
                    )
                )
                t2_rows.append(
                    dict(
                        scenario_id="T2-01",
                        hypothesis="H2",
                        method="M1_full",
                        config_id=f"M2-frozen-C{best_c_full}",
                        seed=seed,
                        fold=0,
                        metric=k,
                        value=v,
                        dataset="kaggle-bts-2015",
                        split="temporal-oct-dec",
                        git_commit=git_commit,
                        run_date=run_date,
                        machine=machine,
                    )
                )

        # M1 without route features (T2-01 ablation)
        best_c_nr, m1_nr = _select_model(tr_sub, val_df, NO_ROUTE_CAT, BASE_NUM, seed=seed)
        p_m1_nr = m1_nr.predict_proba(test_df[NO_ROUTE_CAT + BASE_NUM])[:, 1]
        met_nr = evaluate_probability_predictions(y_test, p_m1_nr)
        for k, v in met_nr.items():
            if k in ("brier", "pr_auc", "ece", "f1", "recall"):
                t2_rows.append(
                    dict(
                        scenario_id="T2-01",
                        hypothesis="H2",
                        method="M1_no_route",
                        config_id=f"M2-frozen-C{best_c_nr}",
                        seed=seed,
                        fold=0,
                        metric=k,
                        value=v,
                        dataset="kaggle-bts-2015",
                        split="temporal-oct-dec",
                        git_commit=git_commit,
                        run_date=run_date,
                        machine=machine,
                    )
                )

        # M1 + train-only airport route graph features (M2 research extension ablation)
        tr_g, val_g, test_g = build_train_route_graph_features(tr_sub, [tr_sub, val_df, test_df])
        best_c_g, m1_g = _select_model(tr_g, val_g, FULL_CAT, BASE_NUM + GRAPH_NUM, seed=seed)
        p_m1_g = m1_g.predict_proba(test_g[FULL_CAT + BASE_NUM + GRAPH_NUM])[:, 1]
        met_g = evaluate_probability_predictions(y_test, p_m1_g)
        for k, v in met_g.items():
            if k in ("brier", "pr_auc", "ece", "f1", "recall"):
                t2_rows.append(
                    dict(
                        scenario_id="T2-01",
                        hypothesis="H2",
                        method="M1_with_graph",
                        config_id=f"M2-frozen-C{best_c_g}",
                        seed=seed,
                        fold=0,
                        metric=k,
                        value=v,
                        dataset="kaggle-bts-2015",
                        split="temporal-oct-dec",
                        git_commit=git_commit,
                        run_date=run_date,
                        machine=machine,
                    )
                )

        del tr_g, val_g, test_g

        # M0 alpha sensitivity (10, 100, 1000)
        for alpha in (10.0, 100.0, 1000.0):
            m0_a = SmoothedCarrierBaseline(alpha=alpha).fit(tr_sub, y_tr)
            met_a = evaluate_probability_predictions(y_test, m0_a.predict_proba(test_df))
            for k in ("brier", "pr_auc", "ece"):
                t2_rows.append(
                    dict(
                        scenario_id="T2-01",
                        hypothesis="H1",
                        method=f"M0_alpha_{int(alpha)}",
                        config_id="M2-frozen",
                        seed=seed,
                        fold=0,
                        metric=k,
                        value=met_a[k],
                        dataset="kaggle-bts-2015",
                        split="temporal-oct-dec",
                        git_commit=git_commit,
                        run_date=run_date,
                        machine=machine,
                    )
                )

        pd.DataFrame(t1_rows).to_csv(processed_dir / "t1_progress.csv", index=False)
        pd.DataFrame(t2_rows).to_csv(processed_dir / "t2_progress.csv", index=False)

    # T7-01: Month-by-month temporal shift & numeric airport ID stratification
    for month_val in sorted(test_df["MONTH"].unique()):
        mask = (test_df["MONTH"] == month_val).to_numpy()
        for meth, probs in (("M0_smoothed", p_m0_full_test), ("M1_logreg", p_m1_full_test)):
            met_m = evaluate_probability_predictions(y_test[mask], probs[mask])
            for k in ("brier", "pr_auc", "ece", "prevalence"):
                t7_rows.append(
                    dict(
                        scenario_id="T7-01",
                        hypothesis="H1",
                        method=meth,
                        config_id="M2-frozen",
                        seed=SEEDS[0],
                        fold=int(month_val),
                        metric=k,
                        value=met_m[k],
                        dataset="kaggle-bts-2015",
                        split=f"month-{int(month_val)}",
                        git_commit=git_commit,
                        run_date=run_date,
                        machine=machine,
                    )
                )

    pd.DataFrame(t1_rows).to_csv(raw_results_dir / "T1-01_runs.csv", index=False)
    pd.DataFrame(t2_rows).to_csv(raw_results_dir / "T2-01_ablation.csv", index=False)
    pd.DataFrame(t7_rows).to_csv(raw_results_dir / "T7-01_robustness.csv", index=False)
    print(f"Audit & split manifest: {json.dumps(manifest['splits'], indent=2)}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--flights-csv", type=Path, required=True, help="Path to Kaggle flights.csv")
    parser.add_argument("--crosswalk-csv", type=Path, default=None, help="Optional numeric-to-IATA airport map")
    parser.add_argument("--train-subsample-frac", type=float, default=0.8)
    parser.add_argument("--m1-only", action="store_true", help="Export the M1 quote artifacts without rerunning evaluation")
    args = parser.parse_args()
    repo_root = Path(__file__).resolve().parents[2]
    run_all_ml_experiments(
        flights_csv=args.flights_csv,
        repo_root=repo_root,
        crosswalk_csv=args.crosswalk_csv,
        train_subsample_frac=args.train_subsample_frac,
        m1_only=args.m1_only,
    )


if __name__ == "__main__":
    main()
