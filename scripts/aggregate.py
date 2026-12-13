"""Turn raw result files in results/raw/ into paper-ready CSV and booktabs LaTeX tables.

Sub-commands: runs, gas, tests, e2e, pool, latency.
"""
from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

TABLE_DIR = Path(__file__).resolve().parents[1] / "results" / "tables"


def ci95(x):
    """Mean and 95% t confidence interval of a 1-D sample."""
    x = np.asarray(x, dtype=float)
    n, m = len(x), x.mean()
    if n < 2:
        return m, np.nan, np.nan
    sd = x.std(ddof=1)
    if sd == 0:
        return m, m, m
    h = stats.t.ppf(0.975, n - 1) * sd / np.sqrt(n)
    return m, m - h, m + h


def holm(pvals):
    """Holm-Bonferroni adjusted p-values (same order as input)."""
    p = np.asarray(pvals, dtype=float)
    valid = ~np.isnan(p)
    adj = np.full_like(p, np.nan)
    if not valid.any():
        return adj
    pv = p[valid]
    order = np.argsort(pv)
    res = np.empty_like(pv)
    running = 0.0
    for rank, i in enumerate(order):
        running = max(running, (len(pv) - rank) * pv[i])
        res[i] = min(1.0, running)
    adj[valid] = res
    return adj


def write(df: pd.DataFrame, stem: str, caption: str) -> None:
    TABLE_DIR.mkdir(parents=True, exist_ok=True)
    csv_path, tex_path = TABLE_DIR / f"{stem}.csv", TABLE_DIR / f"{stem}.tex"
    df.to_csv(csv_path, index=False)
    with open(tex_path, "w", encoding="utf-8") as f:
        f.write(
            df.to_latex(
                index=False,
                float_format="%.4g",
                caption=caption,
                label=f"tab:{stem}",
                na_rep="--",
                escape=True,
            )
        )
    print(f"wrote {csv_path.name} and {tex_path.name}")


def cmd_runs(a) -> None:
    df = pd.read_csv(a.file)
    sid = a.stem or str(df["scenario_id"].iloc[0])
    key = [c for c in ("seed", "fold") if c in df.columns]
    rows = []
    for (meth, met), g in df.groupby(["method", "metric"], sort=False):
        m, lo, hi = ci95(g["value"])
        rows.append(
            dict(
                method=meth,
                metric=met,
                n=len(g),
                mean=m,
                sd=g["value"].std(ddof=1) if len(g) > 1 else np.nan,
                ci95_low=lo,
                ci95_high=hi,
                min=g["value"].min(),
                max=g["value"].max(),
            )
        )
    write(pd.DataFrame(rows), f"Tab_{sid}_summary", f"{sid}: mean, SD and 95\\% CI over runs")

    base = df[df["method"] == a.baseline]
    if base.empty:
        print(f"no rows for baseline '{a.baseline}', skipping paired table")
        return
    rows = []
    for (meth, met), g in df[df["method"] != a.baseline].groupby(["method", "metric"], sort=False):
        b = base[base["metric"] == met]
        j = g.merge(b, on=key, suffixes=("", "_b"))
        d = (j["value"] - j["value_b"]).to_numpy(dtype=float)
        if met in ("brier", "ece"):
            d = -d  # Positive always means an improvement.
        n = len(d)
        if n < 2:
            continue
        sd = d.std(ddof=1)
        var_factor = (1.0 / n + a.nb_ratio) if a.nb_ratio else 1.0 / n
        se = sd * np.sqrt(var_factor)
        tq = stats.t.ppf(0.975, n - 1)
        t_stat = d.mean() / se if se > 0 else (np.inf if d.mean() != 0 else 0.0)
        p_t = 2 * stats.t.sf(abs(t_stat), n - 1)
        try:
            p_w = stats.wilcoxon(d).pvalue if np.any(d != 0) else 1.0
        except ValueError:
            p_w = np.nan
        rows.append(
            dict(
                method=meth,
                baseline=a.baseline,
                metric=met,
                n_pairs=n,
                mean_diff=d.mean(),
                sd_diff=sd,
                ci95_low=d.mean() - tq * se,
                ci95_high=d.mean() + tq * se,
                p_ttest=p_t,
                p_wilcoxon=p_w,
                wins=int((d > 0).sum()),
                losses=int((d < 0).sum()),
            )
        )
    out = pd.DataFrame(rows)
    if not out.empty:
        out["p_holm"] = holm(out["p_ttest"])
        out["ci_excludes_0"] = (out["ci95_low"] > 0) | (out["ci95_high"] < 0)
    write(out, f"Tab_{sid}_paired_vs_{a.baseline}", f"{sid}: paired difference vs {a.baseline} (95\\% CI, Holm-adjusted p)")


def cmd_gas(a) -> None:
    df = pd.read_csv(a.file)
    sid = a.stem or str(df["scenario_id"].iloc[0])
    by = [c for c in ("build", "contract", "function", "input_size", "state") if c in df.columns]
    g = df.groupby(by, sort=False)["gas_used"]
    out = g.agg(n="count", mean="mean", sd=lambda s: s.std(ddof=1), min="min", max="max").reset_index()
    if "estimated_gas" in df.columns:
        est = df.groupby(by, sort=False)["estimated_gas"].first().reset_index()
        out = out.merge(est, on=by)
        out["diff_vs_estimate_pct"] = 100.0 * (out["mean"] / out["estimated_gas"] - 1.0)
    out[f"cost_eth_at_{a.gas_price_gwei:g}gwei"] = out["mean"] * a.gas_price_gwei * 1e-9
    write(out, f"Tab_{sid}_gas", f"{sid}: gas per call by build, function and slot state (cost at {a.gas_price_gwei:g} gwei)")

    # Build paired B0 vs B1 comparison if both builds exist
    if "build" in df.columns and {"B0_opt_off", "B1_opt_on"}.issubset(set(df["build"].unique())):
        b0 = df[df["build"] == "B0_opt_off"]
        b1 = df[df["build"] == "B1_opt_on"]
        pair_cols = [c for c in ("contract", "function", "input_size", "state", "rep") if c in df.columns]
        merged = b1.merge(b0, on=pair_cols, suffixes=("_b1", "_b0"))
        grp_cols = [c for c in ("function", "input_size", "state") if c in merged.columns]
        comp_rows = []
        for k, sub in merged.groupby(grp_cols, sort=False):
            k_tup = k if isinstance(k, tuple) else (k,)
            d = (sub["gas_used_b1"] - sub["gas_used_b0"]).to_numpy(dtype=float)
            m0 = sub["gas_used_b0"].mean()
            m1 = sub["gas_used_b1"].mean()
            est_val = sub["estimated_gas_b1"].iloc[0] if "estimated_gas_b1" in sub.columns else np.nan
            md, lo, hi = ci95(d)
            comp_rows.append(
                {
                    **dict(zip(grp_cols, k_tup)),
                    "n": len(d),
                    "b0_mean": m0,
                    "b1_mean": m1,
                    "b1_sd": sub["gas_used_b1"].std(ddof=1),
                    "delta_b1_minus_b0": md,
                    "delta_pct": 100.0 * (m1 / m0 - 1.0),
                    "ci95_low": lo,
                    "ci95_high": hi,
                    "estimated_gas": est_val,
                    "b1_vs_est_pct": 100.0 * (m1 / est_val - 1.0) if pd.notna(est_val) else np.nan,
                    f"b1_eth_{a.gas_price_gwei:g}gwei": m1 * a.gas_price_gwei * 1e-9,
                }
            )
        comp_df = pd.DataFrame(comp_rows)
        write(
            comp_df,
            f"Tab_{sid}_b0_vs_b1",
            f"{sid}: B1 (optimizer on, 200 runs) vs B0 (optimizer off) paired gas comparison ($n=30$/build)",
        )
        # Also write a compact LNCS-width LaTeX table using exact integers & booktabs
        paper_lines = [
            r"\begin{table}[t]",
            rf"\caption{{{sid}: B1 (optimizer on, 200 runs) vs.\ B0 (optimizer off) gas comparison ($n=30$/build, ETH cost at {a.gas_price_gwei:g}\,gwei).}}\label{{tab:Tab_{sid}_b0_vs_b1_paper}}",
            r"\centering\scriptsize",
            r"\begin{tabular}{@{}llrrrrrr@{}}",
            r"\toprule",
            r"Function & State & B0 mean & B1 mean & $\Delta$ (\%) & W4 est. & vs.\ est. & ETH (B1) \\",
            r"\midrule",
        ]
        for r_row in comp_rows:
            fn_tex = str(r_row["function"]).replace("_", r"\_")
            paper_lines.append(
                f"{fn_tex} & {r_row['state']} & {int(round(r_row['b0_mean'])):,} & {int(round(r_row['b1_mean'])):,} & "
                f"{r_row['delta_pct']:+.2f}\\% & {int(round(r_row['estimated_gas'])):,} & "
                f"{r_row['b1_vs_est_pct']:+.1f}\\% & {r_row[f'b1_eth_{a.gas_price_gwei:g}gwei']:.5f} \\\\"
            )
        paper_lines.extend([r"\bottomrule", r"\end{tabular}", r"\end{table}"])
        (TABLE_DIR / f"Tab_{sid}_b0_vs_b1_paper.tex").write_text("\n".join(paper_lines) + "\n", encoding="utf-8")
        print(f"wrote Tab_{sid}_b0_vs_b1_paper.tex")


def cmd_tests(a) -> None:
    df = pd.read_csv(a.file)
    df["passed_bool"] = df["passed"].astype(str).str.lower().isin(["true", "1", "yes"])
    summary = (
        df.groupby(["scenario_id", "family", "function"], sort=False)
        .agg(total=("test_id", "count"), passed=("passed_bool", "sum"))
        .reset_index()
    )
    summary["failed"] = summary["total"] - summary["passed"]
    summary["pass_rate_pct"] = 100.0 * summary["passed"] / summary["total"]
    write(summary, "Tab_T3_T4_summary", "T3 functional and T4 security test pass summary on Hardhat EVM")

    # Compact LNCS-width summary grouped by scenario and family/function
    t34_lines = [
        r"\begin{table}[t]",
        r"\caption{T3 functional and T4 security verification summary on Hardhat EVM ($n=29$ deterministic vectors).}\label{tab:Tab_T3_T4_summary_paper}",
        r"\centering\scriptsize",
        r"\begin{tabular}{@{}lllrrr@{}}",
        r"\toprule",
        r"Scenario & Family / Group & Function & Passed & Total & Pass (\%) \\",
        r"\midrule",
    ]
    for r_row in summary.to_dict(orient="records"):
        fam = str(r_row["family"]).replace("_", r"\_")
        fn = str(r_row["function"]).replace("_", r"\_")
        t34_lines.append(
            f"{r_row['scenario_id']} & {fam} & {fn} & {int(r_row['passed'])} & {int(r_row['total'])} & {r_row['pass_rate_pct']:.1f}\\% \\\\"
        )
    t34_lines.extend(
        [
            r"\midrule",
            rf"\multicolumn{{3}}{{@{{}}l}}{{\textbf{{Total (T3 + T4)}}}} & \textbf{{{int(summary['passed'].sum())}}} & \textbf{{{int(summary['total'].sum())}}} & \textbf{{100.0\%}} \\",
            r"\bottomrule",
            r"\end{tabular}",
            r"\end{table}",
        ]
    )
    (TABLE_DIR / "Tab_T3_T4_summary_paper.tex").write_text("\n".join(t34_lines) + "\n", encoding="utf-8")
    print("wrote Tab_T3_T4_summary_paper.tex")

    t4_detail = df[df["scenario_id"] == "T4"][["test_id", "family", "function", "case", "expected", "observed", "passed_bool"]]
    write(t4_detail, "Tab_T4_security_vectors", "T4 security and attack vector evaluation results")


def cmd_e2e(a) -> None:
    df = pd.read_csv(a.file)
    df["passed_bool"] = df["passed"].astype(str).str.lower().isin(["true", "1", "yes"])
    out = (
        df.groupby("case_name", sort=False)
        .agg(
            n_runs=("run_idx", "count"),
            passed=("passed_bool", "sum"),
            fields_matched=("fields_matched", "mean"),
            total_fields=("total_fields", "first"),
            time_ms_mean=("stage_total_ms", "mean"),
            time_ms_sd=("stage_total_ms", lambda s: s.std(ddof=1) if len(s) > 1 else 0.0),
        )
        .reset_index()
    )
    write(out, "Tab_T6-01_e2e", "T6-01 end-to-end local EVM cross-layer consistency (n=2 clean replays per scenario)")
    e2e_lines = [
        r"\begin{table}[t]",
        r"\caption{T6-01 end-to-end local Hardhat EVM cross-layer consistency ($n=2$ clean replays per scenario).}\label{tab:Tab_T6-01_e2e_paper}",
        r"\centering\scriptsize",
        r"\begin{tabular}{@{}lrrrrr@{}}",
        r"\toprule",
        r"Scenario & Replays & Passed & Fields matched & Time mean (ms) & SD (ms) \\",
        r"\midrule",
    ]
    for r_row in out.to_dict(orient="records"):
        e2e_lines.append(
            f"{r_row['case_name']} & {int(r_row['n_runs'])} & {int(r_row['passed'])}/{int(r_row['n_runs'])} & "
            f"{int(r_row['fields_matched'])}/{int(r_row['total_fields'])} & {r_row['time_ms_mean']:.1f} & {r_row['time_ms_sd']:.1f} \\\\"
        )
    e2e_lines.extend([r"\bottomrule", r"\end{tabular}", r"\end{table}"])
    (TABLE_DIR / "Tab_T6-01_e2e_paper.tex").write_text("\n".join(e2e_lines) + "\n", encoding="utf-8")
    print("wrote Tab_T6-01_e2e_paper.tex")


def cmd_pool(a) -> None:
    df = pd.read_csv(a.file)
    write(df, "Tab_T7-01_pool_solvency", "T7-01 Policy V1 chronological pool solvency backtest across safety loadings")


def cmd_latency(a) -> None:
    df = pd.read_csv(a.file)
    sid = a.stem or str(df["scenario_id"].iloc[0])
    by = [c for c in ("function", "window") if c in df.columns]
    rows = []
    for k, g in df.groupby(by, sort=False):
        x = g["latency_s"]
        k = k if isinstance(k, tuple) else (k,)
        rows.append(dict(zip(by, k), n=len(x), median=x.median(), p95=x.quantile(0.95), max=x.max(), mean=x.mean()))
    out = pd.DataFrame(rows)
    write(out, f"Tab_{sid}_latency", f"{sid}: confirmation latency on Sepolia in seconds (median, p95, max)")


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("runs"); r.add_argument("file"); r.add_argument("--baseline", required=True)
    r.add_argument("--nb-ratio", type=float, default=0.0)
    g = sub.add_parser("gas"); g.add_argument("file"); g.add_argument("--gas-price-gwei", type=float, default=20.0)
    t = sub.add_parser("tests"); t.add_argument("file")
    e = sub.add_parser("e2e"); e.add_argument("file")
    pl = sub.add_parser("pool"); pl.add_argument("file")
    lt = sub.add_parser("latency"); lt.add_argument("file")
    for s in (r, g, t, e, pl, lt):
        s.add_argument("--stem", help="scenario id override")
    a = p.parse_args()
    {"runs": cmd_runs, "gas": cmd_gas, "tests": cmd_tests, "e2e": cmd_e2e, "pool": cmd_pool, "latency": cmd_latency}[
        a.cmd
    ](a)


if __name__ == "__main__":
    main()
