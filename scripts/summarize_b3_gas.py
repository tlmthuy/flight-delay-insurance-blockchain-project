"""Extract T13 gas sums from the Hardhat log and regenerate the report figure."""

import csv
import argparse
import json
from pathlib import Path
from statistics import median

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt


ROOT = Path(__file__).resolve().parents[1]
LOG = ROOT / "results/logs/T13_b2_b3_hardhat.txt"
CSV = ROOT / "results/raw/T13_b2_b3_multi_gas.csv"
FIGURE = ROOT / "report/figures/Fig_T13_b3_gas.pdf"
PAIRS = [("B2Multi", "B3"), ("B2MultiFixed", "B3PackedFixed")]
PHASES = ("buy", "record", "settle", "withdraw")


def extract(log_path, label, scenarios, output_path, builds=None,
            scenario_fields=("policies", "flights", "delay")):
    log = log_path.read_text(encoding="utf-8-sig")
    prefix = label + " "
    lines = [line[len(prefix):] for line in log.splitlines() if line.startswith(prefix)]
    source = csv.DictReader(lines)
    rows = {}
    for raw in source:
        build = raw["build"]
        row = {field: int(value) for field, value in raw.items() if field != "build"}
        key = (build, *(row[field] for field in scenario_fields))
        if key in rows or row["lifecycle"] != sum(row[phase] for phase in PHASES):
            raise ValueError(f"Duplicate or inconsistent {label} row {key}")
        if row["all"] != sum(row[phase] for phase in ("deploy", "funding", "register", "lifecycle")):
            raise ValueError(f"Inconsistent setup-inclusive total {key}")
        rows[key] = row
    builds = builds or [build for pair in PAIRS for build in pair]
    expected = {(build, *scenario) for build in builds for scenario in scenarios}
    if rows.keys() != expected:
        raise ValueError(f"Missing or unexpected {label} rows: {rows.keys() ^ expected}")

    with output_path.open("w", newline="", encoding="utf-8") as output:
        writer = csv.DictWriter(output, source.fieldnames)
        writer.writeheader()
        writer.writerows({"build": key[0], **row} for key, row in rows.items())
    return rows


def summarize_sweep():
    counts = list(range(10, 31))
    rows = extract(ROOT / "results/logs/T15_b3_break_even_hardhat.txt", "T15",
                   {(count, 1, 130) for count in counts},
                   ROOT / "results/raw/T15_b3_break_even_gas.csv")
    summary = {}
    for control, variant in PAIRS:
        savings = {}
        for count in counts:
            baseline = rows[(control, count, 1, 130)]["all"]
            savings[count] = baseline - rows[(variant, count, 1, 130)]["all"]
        first_lower = next((count for count in counts if savings[count] > 0), None)
        sustained_lower = next((count for count in counts
                                if all(savings[remaining] > 0 for remaining in range(count, 31))), None)
        summary[control] = {
            "variant": variant, "first_lower": first_lower, "sustained_lower_through_30": sustained_lower,
            "setup_inclusive_gas_saved_by_count": savings,
        }
    rendered = json.dumps(summary, indent=2) + "\n"
    (ROOT / "results/raw/T15_b3_break_even_summary.json").write_text(rendered, encoding="utf-8")
    print(rendered, end="")


def summarize_operator_gas():
    outcomes = [(1, 59), (1, 130), (1, 180), (2, 0), (3, 0)]
    cases = [(count, 1, kind, delay) for count in (3, 12, 32, 60) for kind, delay in outcomes]
    cases.extend((60, flights, kind, delay) for flights in (6, 12)
                 for kind, delay in [(1, 130), (2, 0)])
    base, variant = PAIRS[0]
    rows = extract(ROOT / "results/logs/T16_b3_operator_gas_hardhat.txt", "T16", cases,
                   ROOT / "results/raw/T16_b3_operator_gas.csv", (base, variant),
                   ("policies", "flights", "kind", "delay"))
    details = []
    for case in cases:
        a, b = (rows[(build, *case)] for build in (base, variant))
        a_op = a["record"] + a["settle"]
        b_op = b["record"] + b["settle"]
        details.append(dict(
            policies=case[0], flights=case[1], kind=case[2], delay=case[3],
            b2_operator_gas=a_op, b3_operator_gas=b_op,
            operator_saving_pct=100 * (a_op - b_op) / a_op,
            lifecycle_saving_pct=100 * (a["lifecycle"] - b["lifecycle"]) / a["lifecycle"],
        ))
    savings = [row["operator_saving_pct"] for row in details]
    summary = dict(
        matched_cases=len(cases), lower_operator_gas=sum(value > 0 for value in savings),
        lower_lifecycle_gas=sum(row["lifecycle_saving_pct"] > 0 for row in details),
        operator_saving_pct_min=min(savings), operator_saving_pct_median=median(savings),
        operator_saving_pct_max=max(savings), cases=details,
    )
    (ROOT / "results/raw/T16_b3_operator_gas_summary.json").write_text(
        json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print({key: value for key, value in summary.items() if key != "cases"})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--break-even", action="store_true", help="Summarize the T15 sweep")
    mode.add_argument("--operator-gas", action="store_true", help="Summarize T16")
    args = parser.parse_args()
    if args.break_even:
        summarize_sweep()
        return
    if args.operator_gas:
        summarize_operator_gas()
        return
    scenarios = {(count, 1, delay) for count in (1, 2, 3, 5, 10, 30, 100) for delay in (59, 130, 180)}
    scenarios.add((30, 10, 130))
    rows = extract(LOG, "T13", scenarios, CSV)

    fig, axes = plt.subplots(1, 2, figsize=(8.5, 2.8), sharey=True, layout="constrained")
    counts = sorted({count for count, flights, _ in scenarios if flights == 1})
    for axis, (baseline, variant), title in zip(axes, PAIRS, ("Base builds", "Optimized builds")):
        for delay, color in [(59, "#427095"), (130, "#087F75"), (180, "#B26835")]:
            savings = []
            for count in counts:
                a = rows[(baseline, count, 1, delay)]["all"]
                b = rows[(variant, count, 1, delay)]["all"]
                savings.append(100 * (a - b) / a)
            axis.plot(range(len(counts)), savings, "o-", color=color, label=f"{delay} min")
        axis.axhline(0, color="#657789", linewidth=0.8)
        axis.set(title=title, xlabel="Policies on one flight", xticks=range(len(counts)), xticklabels=counts)
        axis.spines[["top", "right"]].set_visible(False)
    axes[0].set_ylabel("Gas saved by B3 (%)\nIncluding setup")
    axes[0].legend(frameon=False, fontsize=8, loc="upper left")
    fig.savefig(FIGURE)

    for baseline, variant in PAIRS:
        for count, flights, delay in [(30, 1, 130), (100, 1, 130), (30, 10, 130)]:
            a = rows[(baseline, count, flights, delay)]
            b = rows[(variant, count, flights, delay)]
            print(baseline, variant, count, flights, delay,
                  {name: (a[name], b[name]) for name in ("lifecycle", "all", *PHASES)})


if __name__ == "__main__":
    main()
