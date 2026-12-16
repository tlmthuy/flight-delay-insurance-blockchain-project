"""Summarize the pre-specified T12 energy replication."""
from __future__ import annotations

import argparse
import csv
import json
import math
from pathlib import Path
from statistics import mean

BUILDS = ("B0", "B1", "B2")


def read_groups(path: Path) -> dict[tuple[int, str], dict[str, str]]:
    with path.open(encoding="utf-8-sig", newline="") as source:
        rows = list(csv.DictReader(source))
    expected_order = [
        (group, build)
        for group in range(1, 13)
        for build in BUILDS[(group - 1) % 3:] + BUILDS[:(group - 1) % 3]
    ]
    keys = [(int(row["pair"]), row["build"]) for row in rows]
    if keys != expected_order:
        raise ValueError("Expected all 36 observations in the pre-specified rotation.")
    for row in rows:
        active = float(row["active_kwh"])
        idle = float(row["idle_kwh"]) * float(row["duration_s"]) / float(row["idle_duration_s"])
        extra = float(row["extra_kwh"])
        expected_tx = 1500 if row["build"] == "B2" else 15000
        if (int(row["policies"]) != 15000 or int(row["transactions"]) != expected_tx
                or not math.isclose(extra, active - idle, abs_tol=1e-12)
                or not math.isclose(float(row["extra_co2_g"]), extra * 659.2, abs_tol=1e-10)):
            raise ValueError(f"Invalid workload or energy calculation for group {row['pair']} {row['build']}.")
    return dict(zip(keys, rows))


def summarize(path: Path) -> dict:
    groups = read_groups(path)
    readings = {
        build: [groups[group, build] for group in range(1, 13)]
        for build in BUILDS
    }
    net = {build: [1000 * float(row["extra_kwh"]) for row in rows]
           for build, rows in readings.items()}
    differences = [b1 - b2 for b1, b2 in zip(net["B1"], net["B2"])]
    positive = sum(d > 0 for d in differences)
    negative = sum(d < 0 for d in differences)
    n = positive + negative
    p_value = min(1.0, 2 * sum(math.comb(n, k) for k in range(min(positive, negative) + 1)) / 2**n)
    return {
        "groups": 12,
        "policies_per_run": 15000,
        "primary": {
            "comparison": "B2 vs B1 idle-adjusted electricity",
            "b2_lower": positive,
            "b2_higher": negative,
            "ties": 12 - n,
            "p_value_exact_two_sided": p_value,
            "mean_paired_saving_wh": mean(differences),
            "paired_savings_wh": differences,
        },
        "secondary_b1_lower_than_b0": sum(b1 < b0 for b0, b1 in zip(net["B0"], net["B1"])),
        "builds": {
            build: {
                "mean_duration_s": mean(float(row["duration_s"]) for row in rows),
                "mean_active_wh": mean(1000 * float(row["active_kwh"]) for row in rows),
                "mean_net_wh": mean(net[build]),
                "net_wh_range": [min(net[build]), max(net[build])],
                "mean_estimated_co2_mg": mean(net[build]) * 659.2,
            }
            for build, rows in readings.items()
        },
    }


def write_figure(path: Path, result: dict) -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    values = result["primary"]["paired_savings_wh"]
    figure, axis = plt.subplots(figsize=(7, 2.8), layout="constrained")
    axis.axhline(0, color="#34474B", linewidth=0.8)
    axis.scatter(range(1, len(values) + 1), values, color="#007B74", zorder=3)
    axis.axhline(mean(values), color="#B96838", linewidth=1.3, linestyle="--", label="Mean paired saving")
    axis.set(xlabel="Measurement group", ylabel="B1 − B2 idle-adjusted electricity (Wh)",
             xticks=range(1, len(values) + 1))
    axis.grid(axis="y", alpha=0.25)
    axis.legend(frameon=False)
    figure.savefig(path, bbox_inches="tight")
    plt.close(figure)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("readings", type=Path)
    parser.add_argument("--figure", type=Path)
    args = parser.parse_args()
    result = summarize(args.readings)
    if args.figure:
        write_figure(args.figure, result)
    print(json.dumps(result, indent=2))
