"""Validate and summarize T20's matched energy pilot."""

import argparse
import csv
import json
from math import isclose
from pathlib import Path
from statistics import mean, median


def summarize(path):
    with path.open(newline="", encoding="utf-8-sig") as stream:
        rows = list(csv.DictReader(stream))
    builds = ("B2Multi", "B3")
    scopes = ("withdraw", "buy", "full")
    expected = [(scope, pair, order, build)
                for scope in scopes for pair in range(1, 5)
                for order, build in enumerate(builds if pair % 2 else builds[::-1], 1)]
    if [(r["scope"], int(r["pair"]), int(r["order"]), r["build"]) for r in rows] != expected:
        raise ValueError("Expected all 12 pilot pairs in balanced order")
    by_key = {}
    for row in rows:
        scope, build = row["scope"], row["build"]
        per_flight = {"buy": 100, "withdraw": 67, "full": 167 + (11 if build == "B2Multi" else 1)}
        if (int(row["flights"]), int(row["policies"]), int(row["transactions"])) != (
            120, 12000, 120 * per_flight[scope],
        ):
            raise ValueError("Unexpected fixture size")
        idle_power = []
        for when in ("before", "after"):
            duration = float(row[f"idle_{when}_emi_s"])
            idle_power.append(float(row[f"idle_{when}_cpu_wh"]) / duration)
            if duration < 19:
                raise ValueError("Incomplete idle window")
        net = float(row["active_cpu_wh"]) - float(row["active_emi_s"]) * mean(idle_power)
        if not isclose(net, float(row["net_cpu_wh"]), abs_tol=1e-12):
            raise ValueError("CPU energy and idle subtraction disagree")
        if int(row["gas_used"]) != sum(int(row[f"{step}_gas"] or 0) for step in ("buy", "operator", "withdraw")):
            raise ValueError("Gas does not reconcile")
        by_key[scope, int(row["pair"]), build] = row

    report = {}
    for scope in scopes:
        means = {}
        for build in builds:
            subset = [by_key[scope, pair, build] for pair in range(1, 5)]
            means[build] = {key: mean(float(r[key]) for r in subset)
                            for key in ("gas_used", "net_cpu_wh", "active_s")}
            means[build]["gas_range"] = [min(int(r["gas_used"]) for r in subset),
                                         max(int(r["gas_used"]) for r in subset)]
        differences = [float(by_key[scope, pair, "B2Multi"]["net_cpu_wh"]) -
                       float(by_key[scope, pair, "B3"]["net_cpu_wh"]) for pair in range(1, 5)]
        report[scope] = dict(means=means, paired_savings_wh=differences,
                             b3_lower=sum(x > 0 for x in differences), median_saving_wh=median(differences))
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("summary", type=Path)
    args = parser.parse_args()
    result = json.dumps(summarize(args.csv), indent=2) + "\n"
    args.summary.write_text(result, encoding="utf-8")
    print(result, end="")


if __name__ == "__main__":
    main()
