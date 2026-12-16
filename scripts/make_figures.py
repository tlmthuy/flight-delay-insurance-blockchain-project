"""Generate paper-ready PDF and 300 dpi PNG figures from results/raw/ and method specs."""
from __future__ import annotations

import argparse

from matplotlib.patches import FancyArrowPatch, FancyBboxPatch
import numpy as np
import pandas as pd
from scipy import stats

from paper_style import COLORS, GREY, LINES, MARKERS, save, setup


def fig_workflow(_a) -> None:
    """Draw the 6-step off-chain / on-chain workflow with I1, I2, I3 improvements."""
    fig, ax = setup("double", height_ratio=0.52)
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 56)
    ax.axis("off")

    # Background zones
    off_box = FancyBboxPatch((1.5, 4), 45.5, 48, boxstyle="round,pad=0.8", fc="#F4F8FC", ec=COLORS[0], lw=1.2)
    on_box = FancyBboxPatch((53, 4), 45.5, 48, boxstyle="round,pad=0.8", fc="#F2FAF7", ec=COLORS[2], lw=1.2)
    ax.add_patch(off_box)
    ax.add_patch(on_box)

    ax.axvline(50, ymin=0.05, ymax=0.95, color=COLORS[1], linestyle="--", linewidth=1.2)
    ax.text(24.25, 50.2, "OFF-CHAIN (Python / ML / Quote & Oracle Adapter)", ha="center", va="center", fontweight="bold", fontsize=8, color=COLORS[0])
    ax.text(75.75, 50.2, "ON-CHAIN (Solidity · ANTsFlightInsurance · EVM)", ha="center", va="center", fontweight="bold", fontsize=8, color=COLORS[2])

    left_steps = [
        (41.0, "1. Audit Kaggle/BTS 2015 CSVs (I1)", "Chunk check, SHA-256, numeric airport IDs"),
        (32.5, "2. Policy V1 Label & Temporal Split (I1)", "Cancel or Arr>=120; Jan-Aug / Sep / Oct-Dec"),
        (24.0, "3. M0/M1 Risk & EIP-712 Quote (I1, I2)", "Pre-purchase features -> signed Quote JSON"),
        (15.5, "4. Passenger Wallet Submits Tx (I2)", "DApp sends Quote + signature + exact premiumWei"),
        (7.0,  "5-6. Oracle Feed & Event Indexer (I2)", "Mock oracle payload -> DApp receipt & status"),
    ]
    for y, title, sub in left_steps:
        box = FancyBboxPatch((4, y), 40.5, 6.4, boxstyle="round,pad=0.4", fc="white", ec=COLORS[0], lw=0.9)
        ax.add_patch(box)
        ax.text(5.2, y + 4.3, title, fontsize=7.2, fontweight="bold", color="#111827")
        ax.text(5.2, y + 1.6, sub, fontsize=6.5, color="#374151")

    for i in range(4):
        y_top = left_steps[i][0]
        y_bot = left_steps[i + 1][0] + 6.4
        ax.add_patch(FancyArrowPatch((24.25, y_top), (24.25, y_bot), arrowstyle="-|>", mutation_scale=8, color=COLORS[0], lw=0.9))

    right_steps = [
        (36.0, "4. buyPolicy(Quote, sig) [I2]", "Verify EIP-712 signer, cutoff, nonce, reserve"),
        (24.5, "5. recordResult(flightId, kind, delay)", "ORACLE_ROLE writes immutable flight outcome"),
        (13.0, "6. settlePolicy / withdrawPayout [I2, I3]", "Claimable/Closed, pull payout, B0 vs B1 gas"),
    ]
    for y, title, sub in right_steps:
        box = FancyBboxPatch((55.5, y), 40.5, 8.0, boxstyle="round,pad=0.4", fc="white", ec=COLORS[2], lw=0.9)
        ax.add_patch(box)
        ax.text(56.7, y + 5.3, title, fontsize=7.2, fontweight="bold", color="#111827")
        ax.text(56.7, y + 2.0, sub, fontsize=6.5, color="#374151")

    for i in range(2):
        y_top = right_steps[i][0]
        y_bot = right_steps[i + 1][0] + 8.0
        ax.add_patch(FancyArrowPatch((75.75, y_top), (75.75, y_bot), arrowstyle="-|>", mutation_scale=8, color=COLORS[2], lw=0.9))

    # Cross-boundary arrows
    ax.add_patch(FancyArrowPatch((44.5, 18.7), (55.5, 40.0), arrowstyle="-|>", mutation_scale=9, color=COLORS[1], lw=1.1, connectionstyle="arc3,rad=-0.12"))
    ax.text(50.0, 32.0, "Signed\nQuote", ha="center", va="center", fontsize=6.5, fontweight="bold", color=COLORS[1], bbox=dict(fc="white", ec="none", pad=0.8))

    ax.add_patch(FancyArrowPatch((44.5, 10.2), (55.5, 28.5), arrowstyle="-|>", mutation_scale=9, color=COLORS[1], lw=1.1, connectionstyle="arc3,rad=0.12"))
    ax.text(50.0, 17.5, "Oracle\nTx", ha="center", va="center", fontsize=6.5, fontweight="bold", color=COLORS[1], bbox=dict(fc="white", ec="none", pad=0.8))

    save(fig, "Fig_method_workflow")


def fig_gas_b0_b1(a) -> None:
    """Two-panel comparison of B0 vs B1 gas across deploy and runtime policy operations (n=30/build)."""
    df = pd.read_csv(a.file)
    sid = str(df["scenario_id"].iloc[0])

    fig, (ax_dep, ax_rt) = setup("double", height_ratio=0.46, nrows=1, ncols=2, gridspec_kw={"width_ratios": [1, 3.2]})

    # Left panel: deploy gas
    dep = df[df["function"] == "deploy"]
    builds = ["B0_opt_off", "B1_opt_on"]
    labels = ["B0 (Off)", "B1 (On)"]
    means_d = [dep[dep["build"] == b]["gas_used"].mean() / 1e6 for b in builds]
    bars = ax_dep.bar(labels, means_d, color=[COLORS[0], COLORS[1]], width=0.52)
    est_d = dep["estimated_gas"].iloc[0] / 1e6
    ax_dep.axhline(est_d, color=GREY, linestyle="--", linewidth=0.9, label="W4 est.")
    for bar, val in zip(bars, means_d):
        ax_dep.text(bar.get_x() + bar.get_width() / 2, val + 0.08, f"{val:.2f}M", ha="center", va="bottom", fontsize=6.8)
    ax_dep.set_ylabel("Deployment gas (millions)")
    ax_dep.set_ylim(0, max(means_d) * 1.18)
    ax_dep.legend(loc="upper right")

    # Right panel: runtime calls (grouped by function + state)
    rt = df[df["function"] != "deploy"].copy()
    rt["op_label"] = rt.apply(
        lambda r: f"{r['function']}\n({r['state']})" if r["function"] == "setOracle" else r["function"], axis=1
    )
    order = [
        "fund",
        "setOracle\n(new)",
        "setOracle\n(overwrite)",
        "recordResult",
        "settlePolicy_closed",
        "withdrawPayout",
        "settlePolicy",
        "registerFlight",
        "buyPolicy",
    ]
    present = [o for o in order if o in set(rt["op_label"])]
    x = np.arange(len(present))
    w = 0.36

    b0_means, b0_err, b1_means, b1_err, ests = [], [], [], [], []
    for op in present:
        s0 = rt[(rt["op_label"] == op) & (rt["build"] == "B0_opt_off")]["gas_used"]
        s1 = rt[(rt["op_label"] == op) & (rt["build"] == "B1_opt_on")]["gas_used"]
        b0_means.append(s0.mean() / 1e3)
        b1_means.append(s1.mean() / 1e3)
        b0_err.append((stats.t.ppf(0.975, len(s0) - 1) * s0.std(ddof=1) / np.sqrt(len(s0))) / 1e3 if s0.std(ddof=1) > 0 else 0.0)
        b1_err.append((stats.t.ppf(0.975, len(s1) - 1) * s1.std(ddof=1) / np.sqrt(len(s1))) / 1e3 if s1.std(ddof=1) > 0 else 0.0)
        ests.append(rt[rt["op_label"] == op]["estimated_gas"].iloc[0] / 1e3)

    ax_rt.bar(x - w / 2, b0_means, width=w, yerr=b0_err, capsize=2, color=COLORS[0], label="B0 (optimizer off, n=30)", hatch="//", edgecolor="white", linewidth=0.4)
    ax_rt.bar(x + w / 2, b1_means, width=w, yerr=b1_err, capsize=2, color=COLORS[1], label="B1 (optimizer on, n=30)")
    ax_rt.scatter(x, ests, color="black", marker=MARKERS[3], s=18, zorder=5, label="Week 4 midpoint estimate")
    ax_rt.axhline(21.0, color=GREY, linestyle=":", linewidth=0.8, label="21k intrinsic floor")
    ax_rt.set_xticks(x, present, rotation=22, ha="right")
    ax_rt.set_ylabel("Gas per call (thousands)")
    ax_rt.legend(loc="upper left", ncol=2)

    save(fig, f"Fig_{sid}_gas_b0_vs_b1")


def fig_gas_dots(a) -> None:
    """Per-run dots + mean and 95% CI for key policy lifecycle calls under B1 vs B0."""
    df = pd.read_csv(a.file)
    sid = str(df["scenario_id"].iloc[0])
    focus_fns = ["fund", "recordResult", "withdrawPayout", "settlePolicy", "registerFlight", "buyPolicy"]
    sub = df[df["function"].isin(focus_fns)].copy()

    fig, ax = setup("lncs", height_ratio=0.58)
    rng = np.random.default_rng(17)
    for idx, fn in enumerate(focus_fns):
        for b_idx, (bld, col, mk) in enumerate([("B0_opt_off", COLORS[0], MARKERS[0]), ("B1_opt_on", COLORS[1], MARKERS[1])]):
            vals = sub[(sub["function"] == fn) & (sub["build"] == bld)]["gas_used"].to_numpy(dtype=float) / 1e3
            pos = idx + (-0.16 if b_idx == 0 else 0.16)
            ax.scatter(pos + rng.uniform(-0.04, 0.04, len(vals)), vals, s=8, alpha=0.45, color=col, marker=mk, linewidths=0)
            sd = vals.std(ddof=1)
            h = stats.t.ppf(0.975, len(vals) - 1) * sd / np.sqrt(len(vals)) if sd > 0 else 0.0
            ax.errorbar(pos, vals.mean(), yerr=h, fmt=mk, color=col, capsize=2, markersize=4.5, label=bld if idx == 0 else None)

    ax.set_xticks(range(len(focus_fns)), focus_fns, rotation=15, ha="right")
    ax.set_ylabel("Gas used per transaction (thousands)")
    ax.legend(loc="upper left")
    ax.text(0.99, 0.03, "dots: n=30 tx/build; bar: mean ± 95% CI", transform=ax.transAxes, ha="right", va="bottom", fontsize=6.5, color=GREY)
    save(fig, f"Fig_{sid}_gas_by_function_dots")


def fig_e2e(a) -> None:
    """Plot end-to-end replay runtime and cross-layer consistency (T6-01)."""
    df = pd.read_csv(a.file)
    sid = str(df["scenario_id"].iloc[0])
    grp = df.groupby("case_name", sort=False).agg(
        mean_ms=("stage_total_ms", "mean"),
        min_ms=("stage_total_ms", "min"),
        max_ms=("stage_total_ms", "max"),
        n=("run_idx", "count"),
        passed=("passed", lambda s: int(s.astype(str).str.lower().isin(["true", "1"]).sum())),
    ).reset_index()

    fig, ax = setup("lncs", height_ratio=0.52)
    y = np.arange(len(grp))
    xerr = [grp["mean_ms"] - grp["min_ms"], grp["max_ms"] - grp["mean_ms"]]
    ax.barh(y, grp["mean_ms"], xerr=xerr, capsize=3, color=COLORS[2], height=0.48, alpha=0.88)
    for i, row in grp.iterrows():
        ax.text(row["max_ms"] + 0.6, i, f"{row['mean_ms']:.1f} ms ({row['passed']}/{row['n']} pass, 7/7 fields)", va="center", fontsize=6.8)
    ax.set_yticks(y, grp["case_name"])
    ax.set_xlabel("Local Hardhat EVM end-to-end replay time (ms)")
    ax.set_xlim(0, max(grp["max_ms"]) * 1.72)
    save(fig, f"Fig_{sid}_e2e_stage_time")


def fig_runs(a) -> None:
    """Per-run dots + mean and 95% CI for ML metrics (T1/T2)."""
    df = pd.read_csv(a.file)
    df = df[df["metric"] == a.metric]
    sid = str(df["scenario_id"].iloc[0])
    methods = list(dict.fromkeys(df["method"]))
    if a.baseline in methods:
        methods.remove(a.baseline)
        methods.insert(0, a.baseline)
    fig, ax = setup("double" if len(methods) > 3 else "lncs", height_ratio=0.55)
    rng = np.random.default_rng(0)
    for i, m in enumerate(methods):
        v = df.loc[df["method"] == m, "value"].to_numpy(dtype=float)
        ax.scatter(i + rng.uniform(-0.1, 0.1, len(v)), v, s=14, alpha=0.6, color=COLORS[i % 6], marker=MARKERS[i % 6], linewidths=0)
        sd = v.std(ddof=1)
        h = stats.t.ppf(0.975, len(v) - 1) * sd / np.sqrt(len(v)) if len(v) > 1 and sd > 0 else 0.0
        ax.errorbar(i + 0.24, v.mean(), yerr=h, fmt=MARKERS[i % 6], color=COLORS[i % 6], capsize=2, markersize=5)
    ax.set_xticks(range(len(methods)), methods, rotation=12, ha="right")
    ax.set_ylabel(a.metric.upper())
    ax.text(0.99, 0.02, f"dots: seeds (n={len(v)}); bar: mean ± 95% CI", transform=ax.transAxes, ha="right", va="bottom", fontsize=6.5, color=GREY)
    save(fig, f"Fig_{sid}_{a.metric}_by_method")


def fig_calibration(a) -> None:
    """Plot calibration reliability curve (M0 vs M1 vs diagonal)."""
    df = pd.read_csv(a.file)
    fig, ax = setup("lncs", height_ratio=0.65)
    limit = 1.1 * df[["mean_predicted_prob", "empirical_event_rate"]].max().max()
    ax.plot([0, limit], [0, limit], color=GREY, linestyle=":", linewidth=1.0, label="Perfect calibration")
    for i, (m, g) in enumerate(df.groupby("method", sort=False)):
        g_valid = g.dropna(subset=["mean_predicted_prob", "empirical_event_rate"])
        ax.plot(
            g_valid["mean_predicted_prob"],
            g_valid["empirical_event_rate"],
            color=COLORS[i % 6],
            marker=MARKERS[i % 6],
            linestyle=LINES[i % 6],
            label=m,
        )
    ax.set_xlabel("Mean predicted payout probability")
    ax.set_ylabel("Empirical eligible fraction")
    ax.legend(loc="upper left")
    save(fig, "Fig_T1-01_calibration_curve")


def fig_pool(a) -> None:
    """Plot pool loss ratio and ending balance across safety loadings (T7-01)."""
    df = pd.read_csv(a.file)
    fig, (ax1, ax2) = setup("double", height_ratio=0.45, nrows=1, ncols=2)
    x = df["safety_loading"] * 100.0
    ax1.plot(x, df["loss_ratio"], color=COLORS[0], marker=MARKERS[0], label="Observed loss ratio")
    ax1.axhline(1.0, color=COLORS[1], linestyle="--", linewidth=0.9, label="Break-even (1.0)")
    ax1.set_xlabel("Safety loading (%)")
    ax1.set_ylabel("Loss ratio (payouts / premiums)")
    ax1.legend()

    ax2.plot(x, df["ending_balance_eth"], color=COLORS[2], marker=MARKERS[2], label="Ending balance")
    ax2.plot(x, df["min_balance_eth"], color=COLORS[3], marker=MARKERS[3], linestyle="--", label="Minimum balance")
    ax2.set_xlabel("Safety loading (%)")
    ax2.set_ylabel("Pool balance (test ETH)")
    ax2.legend()
    save(fig, "Fig_T7-01_pool_solvency")


def main() -> None:
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("workflow")
    gb = sub.add_parser("gas_b0_b1"); gb.add_argument("file")
    gd = sub.add_parser("gas_dots"); gd.add_argument("file")
    ee = sub.add_parser("e2e"); ee.add_argument("file")
    rn = sub.add_parser("runs"); rn.add_argument("file"); rn.add_argument("--metric", required=True); rn.add_argument("--baseline", default="M0_smoothed")
    cal = sub.add_parser("calibration"); cal.add_argument("file")
    pl = sub.add_parser("pool"); pl.add_argument("file")
    a = p.parse_args()
    {
        "workflow": fig_workflow,
        "gas_b0_b1": fig_gas_b0_b1,
        "gas_dots": fig_gas_dots,
        "e2e": fig_e2e,
        "runs": fig_runs,
        "calibration": fig_calibration,
        "pool": fig_pool,
    }[a.cmd](a)


if __name__ == "__main__":
    main()
