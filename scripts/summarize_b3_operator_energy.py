"""Summarize the T18 pilot and calculate exact sign-test planning scenarios."""

import argparse
import csv
import json
from math import comb, isclose
from pathlib import Path
from statistics import mean, median


def sign_plan(probability):
    for n in range(8, 151, 2):
        cut = max((k for k in range(n // 2) if
                   2 * sum(comb(n, j) for j in range(k + 1)) / 2**n <= .05), default=-1)
        power = sum(comb(n, k) * probability**k * (1 - probability)**(n - k)
                    for k in range(n + 1) if k <= cut or k >= n - cut)
        if power >= .8:
            return dict(pairs=n, wins_required=n - cut, power=power)
    raise ValueError("Required sample exceeds the planning range")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("summary", type=Path)
    args = parser.parse_args()
    with args.csv.open(newline="", encoding="utf-8-sig") as stream:
        raw = list(csv.DictReader(stream))
    rows = {(int(r["pair"]), r["build"]): r for r in raw}
    if len(raw) != 8 or set(rows) != {(p, b) for p in range(1, 5) for b in ("B2Multi", "B3")}:
        raise ValueError("Expected four complete B2/B3 pilot pairs")
    for (pair, build), row in rows.items():
        if int(row["order"]) != (1 if (pair % 2 == 1) == (build == "B2Multi") else 2):
            raise ValueError("Unexpected order")
        if (int(row["flights"]), int(row["policies"]), int(row["transactions"])) != (
            120, 12000, 1320 if build == "B2Multi" else 120
        ):
            raise ValueError("Unexpected workload")
        net = float(row["active_cpu_wh"]) - mean((float(row["idle_before_w"]),
                                                   float(row["idle_after_w"]))) * float(row["active_emi_s"]) / 3600
        if not isclose(net, float(row["net_cpu_wh"]), abs_tol=1e-12):
            raise ValueError("Idle-adjusted energy does not match the recorded windows")
    for build in ("B2Multi", "B3"):
        if len({rows[p, build]["gas_used"] for p in range(1, 5)}) != 1:
            raise ValueError(f"{build} gas changed between matched fixtures")
    metrics = ("active_s", "active_emi_s", "active_cpu_wh", "net_cpu_wh", "idle_before_w", "idle_after_w")
    averages = {build: {k: mean(float(rows[p, build][k]) for p in range(1, 5)) for k in metrics}
                for build in ("B2Multi", "B3")}
    differences = {p: float(rows[p, "B2Multi"]["net_cpu_wh"]) - float(rows[p, "B3"]["net_cpu_wh"])
                   for p in range(1, 5)}
    summary = dict(
        b3_lower=sum(x > 0 for x in differences.values()),
        paired_cpu_saving_wh=differences,
        mean_paired_cpu_saving_wh=mean(differences.values()),
        median_paired_cpu_saving_wh=median(differences.values()),
        means=averages,
        sign_test_planning={str(p): sign_plan(p) for p in (.7, .75, .8)},
    )
    result = json.dumps(summary, indent=2) + "\n"
    args.summary.write_text(result, encoding="utf-8")
    print(result)


if __name__ == "__main__":
    main()
