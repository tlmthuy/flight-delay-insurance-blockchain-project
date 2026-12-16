"""Generate the three-build evaluation tables and figures from T11 receipts."""
from __future__ import annotations

import csv
import math
from pathlib import Path
from statistics import mean

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "results/raw"
REPORT = ROOT / "report"
BUILDS = ("B0", "B1", "B2")
COLORS = {"B0": "#536A7A", "B1": "#B96838", "B2": "#007B74"}


def load_rows(name: str) -> list[dict[str, str]]:
    with (RAW / name).open(encoding="utf-8-sig", newline="") as source:
        return list(csv.DictReader(source))


def tex_row(*cells: str) -> str:
    return " & ".join(cells) + r"\\"


def write_tex(name: str, lines: list[str]) -> None:
    (REPORT / name).write_text("\n".join(lines) + "\n", encoding="utf-8")


def save_figure(fig, stem: str) -> None:
    fig.savefig(REPORT / "figures" / f"{stem}.pdf", bbox_inches="tight", pad_inches=0.08)
    plt.close(fig)


def gas_summary() -> None:
    rows = load_rows("T11-01_three_build_gas.csv")
    data = {(r["build"], int(r["policies"]), int(r["delay_minutes"])): r for r in rows}
    assert len(data) == len(rows) == 66

    thirty = [data[build, 30, 120] for build in BUILDS]
    metrics = [
        ("Contract deployment, gas", [float(r["deploy_gas"]) for r in thirty], 0),
        ("Mean purchase, gas", [float(r["mean_purchase_gas"]) for r in thirty], 1),
        ("Settle one eligible policy, gas", [float(data[b, 1, 120]["settlement_gas"]) for b in BUILDS], 0),
        ("Settle two eligible policies, gas", [float(data[b, 2, 120]["settlement_gas"]) for b in BUILDS], 0),
        ("Settle 30 eligible policies, gas", [float(r["settlement_gas"]) for r in thirty], 0),
        ("Transactions for 30 settlements", [float(r["settlement_transactions"]) for r in thirty], 0),
        ("Mean withdrawal, gas", [float(r["mean_withdrawal_gas"]) for r in thirty], 1),
        ("Deploy once and settle 30, gas", [int(r["deploy_gas"]) + int(r["settlement_gas"]) for r in thirty], 0),
    ]
    write_tex("T11_gas.tex", [
        r"\begin{tabular*}{\linewidth}{@{\extracolsep{\fill}}lrrr@{}}",
        r"\toprule", tex_row("Measurement", *BUILDS), r"\midrule",
        *(tex_row(label, *(f"{value:,.{digits}f}" for value in values)) for label, values, digits in metrics),
        r"\bottomrule", r"\end{tabular*}",
    ])

    counts = list(range(1, 11))
    fig, (left, right) = plt.subplots(1, 2, figsize=(8.2, 3.0), layout="constrained")
    for build in BUILDS:
        values = [int(data[build, n, 120]["settlement_gas"]) / 1_000 for n in counts]
        left.plot(counts, values, "o-", color=COLORS[build], linewidth=2, markersize=4, label=build)
    left.set(title="Settlement only · 120-minute delay", ylabel="Gas (thousands)")
    for delay, color in ((119, COLORS["B1"]), (120, COLORS["B2"])):
        def total(build: str, count: int) -> int:
            row = data[build, count, delay]
            return int(row["deploy_gas"]) + int(row["settlement_gas"])

        savings = [(total("B1", n) - total("B2", n)) / 1_000 for n in counts]
        right.plot(counts, savings, "o-", color=color, linewidth=2, markersize=4, label=f"{delay} min")
        first = next(n for n, saving in zip(counts, savings) if saving >= 0)
        right.scatter(first, savings[first - 1], s=62, facecolor="white", edgecolor=color, zorder=3)
    right.axhline(0, color="#172D32", linewidth=0.8)
    right.set(title="Including one deployment · B1 vs. B2", ylabel="Gas saved by B2 (thousands)")
    for axis in (left, right):
        axis.set(xlabel="Policies on one flight", xticks=counts)
        axis.grid(axis="y", linewidth=0.6, alpha=0.35)
        axis.legend(frameon=False, loc="upper left")
    save_figure(fig, "Fig_final_batch_break_even")


def energy_summary() -> None:
    rows = load_rows("T11-02_three_build_energy.csv")
    groups = sorted({int(row["pair"]) for row in rows})
    data = {(int(row["pair"]), row["build"]): row for row in rows}
    assert len(rows) == len(data) == len(groups) * len(BUILDS)
    assert len({int(row["policies"]) for row in rows}) == 1

    active: dict[tuple[int, str], float] = {}
    idle: dict[tuple[int, str], float] = {}
    net: dict[tuple[int, str], float] = {}
    co2: dict[tuple[int, str], float] = {}
    for key, row in data.items():
        active[key] = 1_000 * float(row["active_kwh"])
        idle[key] = 1_000 * float(row["idle_kwh"]) * float(row["duration_s"]) / float(row["idle_duration_s"])
        net[key] = 1_000 * float(row["extra_kwh"])
        co2[key] = 1_000 * float(row["extra_co2_g"])
        assert math.isclose(net[key], active[key] - idle[key], abs_tol=1e-9)
        assert math.isclose(co2[key], 1_000 * net[key] * float(row["grid_kg_co2_per_kwh"]), abs_tol=1e-9)

    lines = [
        r"\begin{tabular*}{\linewidth}{@{\extracolsep{\fill}}lrrrrrrr@{}}",
        r"\toprule",
        tex_row("Build", "Tx/run", "Time (s)", "Active Wh", "Idle Wh", "Net Wh", r"mg CO$_2$", "CO$_2$ range (mg)"),
        r"\midrule",
    ]
    for build in BUILDS:
        keys = [(group, build) for group in groups]
        measurements = [co2[key] for key in keys]
        duration = mean(float(data[key]["duration_s"]) for key in keys)
        tx = {int(data[key]["transactions"]) for key in keys}
        assert len(tx) == 1
        lines.append(tex_row(
            build, f"{tx.pop():,}", f"{duration:.2f}", f"{mean(active[key] for key in keys):.4f}",
            f"{mean(idle[key] for key in keys):.4f}", f"{mean(net[key] for key in keys):.4f}",
            f"{mean(measurements):.2f}", f"{min(measurements):.2f} to {max(measurements):.2f}",
        ))
    write_tex("T11_electricity.tex", lines + [r"\bottomrule", r"\end{tabular*}"])
    comparisons = [
        ("active-window electricity", active, "Wh", 4),
        (r"idle-adjusted CO$_2$ estimate", co2, "mg", 2),
    ]
    findings = []
    for label, values, unit, digits in comparisons:
        baseline = mean(values[group, "B1"] for group in groups)
        batch = mean(values[group, "B2"] for group in groups)
        lower = sum(values[group, "B2"] < values[group, "B1"] for group in groups)
        findings.append(
            f"The mean {label} was {baseline:.{digits}f} {unit} for B1 and "
            f"{batch:.{digits}f} {unit} for B2. B2 was lower in {lower} of {len(groups)} groups."
        )
        if baseline > 0 and 0 <= batch < baseline:
            findings.append(rf"The difference is {100 * (baseline - batch) / baseline:.1f}\% of the B1 mean.")
    lower_b1 = sum(co2[group, "B1"] < co2[group, "B0"] for group in groups)
    findings.append(f"B1's idle-adjusted estimate was below B0's in {lower_b1} of {len(groups)} groups.")
    if any(value < 0 for value in net.values()):
        findings.append("Negative residuals are retained because they expose sensitivity to the measured idle baseline.")
    max_reset = max(float(row["active_reset_ms"]) / (10 * float(row["duration_s"])) for row in rows)
    max_control = max(float(row["reset_control_duration_s"]) for row in rows)
    findings.append(rf"Snapshot restoration occupied at most {max_reset:.2f}\% of an active window. "
                    f"The longest reset-only control lasted {max_control:.2f} s.")
    write_tex("T11_findings.tex", findings)

    fig, axes = plt.subplots(1, 2, figsize=(8.2, 3.0), layout="constrained")
    for axis, values, title, unit in (
        (axes[0], active, "Active-window electricity", "Wh per run"),
        (axes[1], co2, "Idle-adjusted emissions estimate", "mg CO₂ per run"),
    ):
        for group in groups:
            series = [values[group, build] for build in BUILDS]
            axis.plot(BUILDS, series, color="#A9B6B6", linewidth=1, zorder=2)
            for build, value in zip(BUILDS, series):
                axis.scatter(build, value, color=COLORS[build], s=34, edgecolor="white", linewidth=0.5, zorder=3)
        for build in BUILDS:
            axis.scatter(build, mean(values[group, build] for group in groups), marker="D", s=43, color="#172D32", zorder=4)
        axis.axhline(0, linewidth=0.7, color="#52676A", alpha=0.75)
        axis.set(title=title, ylabel=unit)
        axis.grid(axis="y", linewidth=0.6, alpha=0.35)
    save_figure(fig, "Fig_final_energy_three_builds")


if __name__ == "__main__":
    plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 8,
                         "axes.spines.top": False, "axes.spines.right": False, "pdf.fonttype": 42})
    gas_summary()
    energy_summary()
