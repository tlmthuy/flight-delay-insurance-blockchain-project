"""Supplementary sensitivity analysis, separate from the registered five seeds."""
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

from risk.src.m1_artifacts import load_m1_artifacts
from risk.src.models import SmoothedCarrierBaseline, evaluate_probability_predictions

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "risk/data/processed"
RAW = ROOT / "results/raw"


def main():
    model, _, _ = load_m1_artifacts(DATA, verify_splits=True)
    train = pd.read_csv(DATA / "train.csv", usecols=["AIRLINE", "y"])
    base = SmoothedCarrierBaseline().fit(train, train.y.to_numpy())
    routes = pd.read_csv(DATA / "train.csv", usecols=["ORIGIN_AIRPORT", "DESTINATION_AIRPORT"])
    edges = routes.value_counts().rename("flights").reset_index()
    edges.to_csv(RAW / "Q4_train_routes.csv", index=False)
    val = pd.read_csv(DATA / "val.csv")
    test = pd.read_csv(DATA / "test.csv")
    # Same September validation as C selection. Never fit on Q4 labels.
    calibration = LogisticRegression().fit(model.decision_function(val)[:, None], val.y)
    y = test.y.to_numpy()
    p0 = base.predict_proba(test)
    p1 = model.predict_proba(test)[:, 1]
    platt = calibration.predict_proba(model.decision_function(test)[:, None])[:, 1]
    metrics, stress, daily = [], [], []
    baseline_loss = (p0 - y) ** 2
    # Resample complete days, with the same bootstrap indices across models.
    day = test.MONTH * 100 + test.DAY
    n = day.nunique()
    draws = np.random.default_rng(17).integers(n, size=(5000, n))
    for name, p in (("M0", p0), ("M1", p1), ("M1_Platt", platt)):
        frame = pd.DataFrame(dict(day=day, expected=p, claims=y,
                                  gain=baseline_loss - (p - y) ** 2, offered=1))
        totals = frame.groupby("day").sum()
        daily.append(totals.assign(model=name).reset_index())
        gains = totals.gain.to_numpy()[draws].sum(axis=1) / totals.offered.to_numpy()[draws].sum(axis=1)
        lo, hi = np.quantile(gains, [0.025, 0.975])
        metrics.append(dict(model=name, mean_p=p.mean(), delta_brier=frame.gain.mean(),
                            day_ci_low=lo, day_ci_high=hi, **evaluate_probability_predictions(y, p)))
        for loading in (0, 0.1, 0.2, 0.3, 0.5):
            # Unconstrained demand, no reserve gate. Negative close is a cash deficit.
            net = 0.01 * ((1 + loading) * totals.expected - totals.claims).to_numpy()
            minima = net[draws].cumsum(axis=1).min(axis=1)
            for capital in (1, 5, 10, 25, 50, 100):
                stress.append(dict(model=name, loading=loading, capital_eth=capital,
                                   deficit_frequency=(minima < -capital).mean(),
                                   actual_min_eth=capital + min(0, net.cumsum().min()),
                                   actual_end_eth=capital + net.sum()))
    pd.DataFrame(metrics).to_csv(RAW / "Q4_calibration_sensitivity.csv", index=False)
    pd.DataFrame(stress).to_csv(RAW / "Q4_daily_stress.csv", index=False)
    pd.concat(daily).to_csv(RAW / "Q4_daily_totals.csv", index=False)
    print(model.named_steps["clf"].C, pd.DataFrame(metrics).to_string(index=False))


if __name__ == "__main__":
    main()
