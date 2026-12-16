"""Compare the two positions of the B2/B2 electricity control."""

import argparse
import csv
import json
import re
from pathlib import Path
from statistics import mean, median


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("tracker_log", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()

    text = args.tracker_log.read_text(encoding="utf-8-sig")
    windows = re.split(
        r"will be saved to file [^\n]*[\\/](pair-\d+-order-\d+-B2Multi(?:-before|-idle)?)[\\/]emissions\.csv",
        text,
    )
    expected = {f"pair-{pair}-order-{order}-B2Multi{suffix}"
                for pair in range(1, 5) for order in (1, 2) for suffix in ("", "-before", "-idle")}
    if len(windows[1::2]) != len(expected) or set(windows[1::2]) != expected:
        raise ValueError("Expected all 24 labelled measurement windows")
    for label, block in zip(windows[1::2], windows[2::2]):
        if "Delta energy consumed for CPU with windows_emi" not in block:
            raise ValueError(f"Missing EMI readings in {label}")

    with args.csv.open(newline="", encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))
    if len(rows) != 8 or {(int(r["pair"]), int(r["order"])) for r in rows} != {
        (p, o) for p in range(1, 5) for o in (1, 2)
    }:
        raise ValueError("Expected four complete B2/B2 pairs")
    workloads = {(r["build"], r["loops"], r["policies"], r["transactions"], r["gas_used"]) for r in rows}
    if len(workloads) != 1 or next(iter(workloads))[:4] != ("B2Multi", "40", "1200", "2160"):
        raise ValueError("Workloads differ or do not match the protocol")

    def metrics(row):
        v = {name: float(row[name]) for name in (
            "duration_s", "active_kwh", "idle_before_s", "idle_before_kwh", "idle_duration_s",
            "idle_kwh", "cpu_kwh", "cpu_idle_before_kwh", "cpu_idle_kwh",
            "buy_ms", "operator_ms", "withdraw_ms", "active_reset_ms",
        )}
        pre = v["idle_before_kwh"] / v["idle_before_s"]
        post = v["idle_kwh"] / v["idle_duration_s"]
        cpu_pre = v["cpu_idle_before_kwh"] / v["idle_before_s"]
        cpu_post = v["cpu_idle_kwh"] / v["idle_duration_s"]
        return dict(
            active_wh=1000 * v["active_kwh"],
            post_only_net_wh=1000 * (v["active_kwh"] - post * v["duration_s"]),
            pre_post_net_wh=1000 * (v["active_kwh"] - mean((pre, post)) * v["duration_s"]),
            cpu_pre_post_net_wh=1000 * (v["cpu_kwh"] - mean((cpu_pre, cpu_post)) * v["duration_s"]),
            before_w=pre * 3_600_000, after_w=post * 3_600_000,
            duration_s=v["duration_s"], buy_ms=v["buy_ms"], operator_ms=v["operator_ms"],
            withdraw_ms=v["withdraw_ms"], reset_ms=v["active_reset_ms"],
        )

    normalized = {(int(r["pair"]), int(r["order"])): metrics(r) for r in rows}
    pairs = []
    for p in range(1, 5):
        a, b = normalized[p, 1], normalized[p, 2]
        pairs.append({"pair": p, "first": a, "second": b,
                      "first_minus_second": {key: a[key] - b[key] for key in a}})
    comparisons = {}
    for metric in ("active_wh", "post_only_net_wh", "pre_post_net_wh", "cpu_pre_post_net_wh", "duration_s"):
        values = [p["first_minus_second"][metric] for p in pairs]
        comparisons[metric] = dict(second_lower=sum(x > 0 for x in values),
                                   median_first_minus_second=median(values),
                                   median_absolute_difference=median(map(abs, values)))
    flips = [p["pair"] for p in pairs if
             p["first_minus_second"]["post_only_net_wh"] * p["first_minus_second"]["pre_post_net_wh"] < 0]
    summary = dict(pairs=pairs, comparisons=comparisons, baseline_method_direction_flips=flips,
                   median_absolute_idle_drift_w=median(abs(row["before_w"] - row["after_w"])
                                                        for row in normalized.values()),
                   emi_windows=len(expected), gpu_utilization_warning="Failed to retrieve gpu utilization" in text)
    args.output.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({key: val for key, val in summary.items() if key != "pairs"}, indent=2))


if __name__ == "__main__":
    main()
