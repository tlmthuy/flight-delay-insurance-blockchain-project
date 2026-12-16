"""Validate T19 and summarize matched CPU electricity and estimated CO2."""

import argparse
import csv
import json
from math import comb, isclose, isfinite
from pathlib import Path
from random import Random
from statistics import correlation, mean, median


BUILDS = ("B2Multi", "B3")
PAIRS = 30
CO2_MG_PER_WH = 659.2


def schedule():
    rng = Random(19030)
    result = []
    for _ in range(3):
        order = [BUILDS] * 5 + [BUILDS[::-1]] * 5
        rng.shuffle(order)
        result.extend(order)
    return result


def read_results(csv_path):
    with csv_path.open(newline="", encoding="utf-8-sig") as stream:
        rows = list(csv.DictReader(stream))
    expected_order = schedule()
    if len(rows) != 2 * PAIRS:
        raise ValueError("Expected 60 valid measurements")
    for index, row in enumerate(rows):
        pair, order = index // 2 + 1, index % 2 + 1
        build = expected_order[pair - 1][order - 1]
        if (int(row["pair"]), int(row["order"]), row["build"], int(row["session"])) != (
            pair, order, build, (pair - 1) // 10 + 1
        ):
            raise ValueError(f"Measurement order differs from schedule in pair {pair}")
        if (int(row["flights"]), int(row["policies"]), int(row["transactions"])) != (
            120, 12000, 1320 if build == "B2Multi" else 120
        ):
            raise ValueError(f"Unexpected workload in pair {pair}")
        for name in ("active_emi_s", "active_cpu_wh", "idle_before_emi_s", "idle_after_emi_s",
                     "idle_before_cpu_wh", "idle_after_cpu_wh"):
            if not isfinite(float(row[name])) or float(row[name]) <= 0:
                raise ValueError(f"Invalid meter reading in pair {pair}")
        idle_rates = [float(row[f"idle_{when}_cpu_wh"]) / float(row[f"idle_{when}_emi_s"])
                      for when in ("before", "after")]
        net = float(row["active_cpu_wh"]) - mean(idle_rates) * float(row["active_emi_s"])
        if not isclose(net, float(row["net_cpu_wh"]), abs_tol=1e-12):
            raise ValueError(f"Net energy does not reconcile in pair {pair}")

    by_pair = {(int(row["pair"]), row["build"]): row for row in rows}
    for build in BUILDS:
        if len({by_pair[p, build]["gas_used"] for p in range(1, PAIRS + 1)}) != 1:
            raise ValueError(f"{build} gas changed between fixtures")
    return by_pair


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("summary", type=Path)
    args = parser.parse_args()
    rows = read_results(args.csv)
    data = [dict(pair=p, session=(p - 1) // 10 + 1,
                 b2_wh=float(rows[p, "B2Multi"]["net_cpu_wh"]), b3_wh=float(rows[p, "B3"]["net_cpu_wh"]))
            for p in range(1, PAIRS + 1)]
    for row in data:
        row["b2_minus_b3_wh"] = row["b2_wh"] - row["b3_wh"]
    measures = [row["b2_minus_b3_wh"] for row in data]
    positives = sum(x > 0 for x in measures)
    negatives = sum(x < 0 for x in measures)
    n = positives + negatives
    p_value = min(1, 2 * sum(comb(n, k) for k in range(min(positives, negatives) + 1)) / 2**n)
    k = max(k for k in range(PAIRS // 2) if
            2 * sum(comb(PAIRS, i) for i in range(k)) / 2**PAIRS <= .05)
    ordered = sorted(measures)
    low, high = ordered[k], ordered[-k - 1]
    coverage = 1 - 2 * sum(comb(PAIRS, i) for i in range(k)) / 2**PAIRS
    means = {}
    for build in BUILDS:
        values = {key: mean(float(rows[p, build][key]) for p in range(1, PAIRS + 1))
                  for key in ("active_cpu_wh", "net_cpu_wh", "active_s", "gas_used")}
        values["net_cpu_co2_mg"] = values["net_cpu_wh"] * CO2_MG_PER_WH
        means[build] = values
    sessions = []
    for session in (1, 2, 3):
        diffs = [row["b2_minus_b3_wh"] for row in data if row["session"] == session]
        sessions.append(dict(session=session, b3_lower=sum(x > 0 for x in diffs), median_saving_wh=median(diffs)))
    order_counts = {}
    for build in BUILDS:
        subset = [row["b2_minus_b3_wh"] for row in data if rows[row["pair"], build]["order"] == "1"]
        order_counts[build] = dict(pairs=len(subset), b3_lower=sum(x > 0 for x in subset))
    # Avoid comparing the end of one session with the start of the next.
    lagged = [(left["b2_minus_b3_wh"], right["b2_minus_b3_wh"]) for left, right in zip(data, data[1:])
              if left["session"] == right["session"]]
    before, after = zip(*lagged)
    lag_one = correlation(before, after) if len(set(before)) > 1 and len(set(after)) > 1 else None
    summary = dict(
        means=means, bounds_wh=[low, high], interval_coverage=coverage,
        bounds_cpu_co2_mg=[low * CO2_MG_PER_WH, high * CO2_MG_PER_WH],
        p_value_exact_sign_two_sided=p_value,
        median_saving_wh=median(measures), median_saving_cpu_co2_mg=median(measures) * CO2_MG_PER_WH,
        b3_lower=positives, b3_higher=negatives, ties=PAIRS - n,
        pairs_above_practical_threshold=sum(x >= .001 for x in measures),
        sessions=sessions, order_counts=order_counts, within_session_lag_one_r=lag_one, pairs=data,
    )
    args.summary.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({key: value for key, value in summary.items() if key != "pairs"}, indent=2))


if __name__ == "__main__":
    main()
