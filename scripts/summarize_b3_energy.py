"""Validate and summarize the 12 pre-specified T14 electricity pairs."""

import argparse
import csv
import json
import math
from pathlib import Path
import re
from statistics import mean, median


BUILDS = ("B2Multi", "B3")
EXPECTED_PAIRS = 12
LOOPS = 50
POLICIES_PER_LOOP = 30
KG_PER_KWH = 0.6592


def paired_runs(path):
    pairs = {}
    with path.open(newline="", encoding="utf-8-sig") as input_file:
        for row in csv.DictReader(input_file):
            pair = int(row["pair"])
            build = row["build"]
            builds_in_order = BUILDS if pair % 2 else BUILDS[::-1]
            order = int(row["order"])
            if order not in (1, 2) or build != builds_in_order[order - 1]:
                raise ValueError(f"Invalid order for pair {pair}, {build}")
            builds = pairs.setdefault(pair, {})
            if build in builds:
                raise ValueError(f"Duplicate row for pair {pair}, {build}")
            expected_tx = 54 if build == "B2Multi" else 51
            if (int(row["loops"]), int(row["policies"]), int(row["transactions"])) != (
                LOOPS, POLICIES_PER_LOOP * LOOPS, expected_tx * LOOPS
            ):
                raise ValueError(f"Incorrect fixture size for pair {pair}, {build}")
            metrics = {metric: float(row[metric]) for metric in (
                "active_kwh", "idle_kwh", "duration_s", "idle_duration_s", "cpu_kwh",
                "cpu_idle_kwh", "active_reset_ms", "grid_kg_co2_per_kwh",
            )}
            if any(not math.isfinite(value) or value <= 0 for value in metrics.values()):
                raise ValueError(f"Missing or invalid measurement for pair {pair}, {build}")
            if metrics["grid_kg_co2_per_kwh"] != KG_PER_KWH:
                raise ValueError(f"Unexpected grid factor for pair {pair}, {build}")
            scale = metrics["duration_s"] / metrics["idle_duration_s"]
            builds[build] = dict(
                active_wh=1000 * metrics["active_kwh"],
                net_wh=1000 * (metrics["active_kwh"] - scale * metrics["idle_kwh"]),
                net_cpu_wh=1000 * (metrics["cpu_kwh"] - scale * metrics["cpu_idle_kwh"]),
                elapsed_s=metrics["duration_s"], reset_ms=metrics["active_reset_ms"],
                gas_used=int(row["gas_used"]),
            )
    if set(pairs) != set(range(1, EXPECTED_PAIRS + 1)):
        raise ValueError(f"Expected all {EXPECTED_PAIRS} pairs")
    for pair, builds in pairs.items():
        if set(builds) != set(BUILDS):
            raise ValueError(f"Incomplete pair {pair}")
    return pairs


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("tracker_log", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()

    log = args.tracker_log.read_text(encoding="utf-8-sig")
    windows = re.split(r"will be saved to file [^\n]*[\\/](pair-\d+-B(?:2Multi|3)(?:-idle)?)[\\/]emissions\.csv", log)
    measured_windows = windows[1::2]
    expected_windows = {f"pair-{pair}-{build}{suffix}" for pair in range(1, EXPECTED_PAIRS + 1)
                        for build in BUILDS for suffix in ("", "-idle")}
    if len(measured_windows) != len(expected_windows) or set(measured_windows) != expected_windows:
        raise ValueError("Missing or duplicated tracker windows in T14 log")
    for label, window in zip(measured_windows, windows[2::2]):
        if "Delta energy consumed for CPU with windows_emi" not in window:
            raise ValueError(f"No Windows EMI readings in {label}")
    pairs = paired_runs(args.csv)
    averages = {
        build: {metric: mean(row[build][metric] for row in pairs.values())
                for metric in pairs[1][build]}
        for build in BUILDS
    }
    for build in BUILDS:
        averages[build]["net_co2_mg"] = averages[build]["net_wh"] * KG_PER_KWH * 1000
    paired_savings = {pair: row["B2Multi"]["net_wh"] - row["B3"]["net_wh"]
                      for pair, row in pairs.items()}
    deltas = sorted(paired_savings.values())
    positive = sum(delta > 0 for delta in deltas)
    negative = sum(delta < 0 for delta in deltas)
    n = positive + negative
    p_value = min(1.0, 2 * sum(math.comb(n, k) for k in range(min(positive, negative) + 1)) / 2**n)

    # For 12 independent differences the third and tenth order statistics
    # give a 96.14% distribution-free interval for the population median.
    median_ci = [deltas[2], deltas[9]]
    confidence = 1 - 2 * sum(math.comb(EXPECTED_PAIRS, k) for k in range(3)) / 2**EXPECTED_PAIRS
    summary = {
        "pairs": EXPECTED_PAIRS, "policies_per_window": LOOPS * POLICIES_PER_LOOP,
        "wh_and_related_means": averages, "b3_lower": positive, "b3_higher": negative, "ties": len(deltas)-n,
        "p_value_exact_sign_two_sided": p_value, "median_paired_saving_wh": median(deltas),
        "mean_paired_saving_wh": mean(deltas), "median_ci_wh": median_ci,
        "median_ci_confidence": confidence, "paired_saving_wh": paired_savings,
        "grid_kg_co2_per_kwh": KG_PER_KWH, "windows_with_emi": len(measured_windows),
        "gpu_utilization_read_warning": "Failed to retrieve gpu utilization" in log,
    }
    result = json.dumps(summary, indent=2)
    args.output.write_text(result + "\n", encoding="utf-8")
    print(result)


if __name__ == "__main__":
    main()
