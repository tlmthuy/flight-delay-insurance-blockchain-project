"""Models (M0 smoothed carrier rate, M1 Logistic Regression, Graph ablation) and metrics."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

import networkx as nx
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss, f1_score, recall_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from .policy_v1 import assert_no_leakage_columns


@dataclass
class SmoothedCarrierBaseline:
    """M0: empirical event rate per carrier smoothed toward global train prevalence."""

    alpha: float = 100.0
    global_rate_: float = 0.0
    carrier_rates_: Optional[Dict[str, float]] = None

    def fit(self, df: pd.DataFrame, y: np.ndarray) -> "SmoothedCarrierBaseline":
        y_arr = np.asarray(y, dtype=float)
        self.global_rate_ = float(y_arr.mean())
        tmp = pd.DataFrame({"AIRLINE": df["AIRLINE"].astype(str), "y": y_arr})
        grp = tmp.groupby("AIRLINE")["y"].agg(["sum", "count"])
        self.carrier_rates_ = {
            str(carrier): float((row["sum"] + self.alpha * self.global_rate_) / (row["count"] + self.alpha))
            for carrier, row in grp.iterrows()
        }
        return self

    def predict_proba(self, df: pd.DataFrame) -> np.ndarray:
        if self.carrier_rates_ is None:
            raise RuntimeError("SmoothedCarrierBaseline is not fitted")
        probs = (
            df["AIRLINE"]
            .astype(str)
            .map(self.carrier_rates_)
            .fillna(self.global_rate_)
            .to_numpy(dtype=float)
        )
        return np.clip(probs, 0.0, 1.0)


def build_train_route_graph_features(
    train_df: pd.DataFrame,
    target_dfs: List[pd.DataFrame],
) -> List[pd.DataFrame]:
    """Build directed airport->airport route graph strictly from Jan-Aug training rows.

    Computes PageRank, weighted out-degree (origin), and weighted in-degree (destination)
    with zero access to validation or test labels/counts.
    """
    edge_counts = (
        train_df.groupby(["ORIGIN_AIRPORT", "DESTINATION_AIRPORT"], as_index=False)
        .size()
        .rename(columns={"size": "weight"})
    )
    g = nx.DiGraph()
    for row in edge_counts.itertuples(index=False):
        g.add_edge(str(row.ORIGIN_AIRPORT), str(row.DESTINATION_AIRPORT), weight=float(row.weight))

    pr = nx.pagerank(g, weight="weight") if g.number_of_nodes() > 0 else {}
    out_deg = dict(g.out_degree(weight="weight"))
    in_deg = dict(g.in_degree(weight="weight"))

    pr_fallback = float(np.median(list(pr.values()))) if pr else 0.0
    out_fallback = float(np.median(list(out_deg.values()))) if out_deg else 0.0
    in_fallback = float(np.median(list(in_deg.values()))) if in_deg else 0.0

    enriched = []
    for df in target_dfs:
        out = df.copy()
        orig = out["ORIGIN_AIRPORT"].astype(str)
        dest = out["DESTINATION_AIRPORT"].astype(str)
        out["ORIGIN_PAGERANK"] = orig.map(pr).fillna(pr_fallback).astype(float)
        out["DEST_PAGERANK"] = dest.map(pr).fillna(pr_fallback).astype(float)
        out["ORIGIN_WEIGHTED_OUT_DEG"] = orig.map(out_deg).fillna(out_fallback).astype(float)
        out["DEST_WEIGHTED_IN_DEG"] = dest.map(in_deg).fillna(in_fallback).astype(float)
        enriched.append(out)
    return enriched


def make_logistic_pipeline(
    categorical_cols: List[str],
    numeric_cols: List[str],
    c_value: float = 1.0,
    seed: int = 17,
) -> Pipeline:
    """Create train-only preprocessing + L2 Logistic Regression pipeline."""
    assert_no_leakage_columns(categorical_cols + numeric_cols)
    pre = ColumnTransformer(
        transformers=[
            (
                "cat",
                OneHotEncoder(handle_unknown="ignore", dtype=np.float64),
                categorical_cols,
            ),
            (
                "num",
                Pipeline([("imputer", SimpleImputer(strategy="median")), ("scaler", StandardScaler())]),
                numeric_cols,
            ),
        ],
        remainder="drop",
    )
    clf = LogisticRegression(
        C=float(c_value),
        solver="lbfgs",
        max_iter=1000,
        class_weight=None,
        random_state=int(seed),
    )
    return Pipeline([("prep", pre), ("clf", clf)])


def compute_ece_and_bins(
    y_true: np.ndarray,
    y_prob: np.ndarray,
    n_bins: int = 10,
) -> Tuple[float, pd.DataFrame]:
    """Compute Expected Calibration Error (ECE) and per-bin calibration table."""
    y_t = np.asarray(y_true, dtype=float)
    y_p = np.clip(np.asarray(y_prob, dtype=float), 0.0, 1.0)
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    rows = []
    n_total = len(y_t)
    for b in range(n_bins):
        lo, hi = edges[b], edges[b + 1]
        if b < n_bins - 1:
            mask = (y_p >= lo) & (y_p < hi)
        else:
            mask = (y_p >= lo) & (y_p <= hi)
        cnt = int(mask.sum())
        if cnt > 0:
            mean_pred = float(y_p[mask].mean())
            frac_pos = float(y_t[mask].mean())
            ece += (cnt / n_total) * abs(frac_pos - mean_pred)
        else:
            mean_pred = np.nan
            frac_pos = np.nan
        rows.append(
            {
                "bin": b + 1,
                "bin_low": round(float(lo), 4),
                "bin_high": round(float(hi), 4),
                "count": cnt,
                "mean_predicted_prob": mean_pred,
                "empirical_event_rate": frac_pos,
            }
        )
    return float(ece), pd.DataFrame(rows)


def evaluate_probability_predictions(
    y_true: np.ndarray,
    y_prob: np.ndarray,
    threshold: float = 0.5,
) -> Dict[str, float]:
    """Compute Brier (primary), PR-AUC, ECE, F1, Recall, and prevalence."""
    y_t = np.asarray(y_true, dtype=int)
    y_p = np.clip(np.asarray(y_prob, dtype=float), 0.0, 1.0)
    y_hat = (y_p >= threshold).astype(int)
    ece, _ = compute_ece_and_bins(y_t, y_p, n_bins=10)
    return {
        "brier": float(brier_score_loss(y_t, y_p)),
        "pr_auc": float(average_precision_score(y_t, y_p)) if y_t.sum() > 0 else 0.0,
        "ece": float(ece),
        "f1": float(f1_score(y_t, y_hat, zero_division=0)),
        "recall": float(recall_score(y_t, y_hat, zero_division=0)),
        "prevalence": float(y_t.mean()),
    }
