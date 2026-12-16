"""Measure each build once end-to-end and sample Windows EMI at stage boundaries."""
import argparse
import csv
import json
import os
from pathlib import Path
import shutil
import subprocess
from time import perf_counter, sleep

from codecarbon.core.windows_emi import WindowsEMI
from measure_b3_operator_energy import command, window
from measure_b4_energy import save
from measure_evm_carbon import BLOCKCHAIN, ROOT

BUILDS = ("B0", "B1", "B2", "B3")
STAGES = ("buy", "operator", "withdraw")
FLIGHTS = 120
POLICIES_PER_FLIGHT = 100
LABELS = dict(buy="Mua", operator="Oracle + xét", withdraw="Rút", full="Cả luồng")


def raw_energy(start, end):
    if len(start) != 1 or start.keys() != end.keys():
        raise RuntimeError("Expected one stable Windows EMI CPU meter channel")
    key = next(iter(start))
    delta_wh = (end[key][0] - start[key][0]) / 1e12
    seconds = (end[key][1] - start[key][1]) / 1e7
    if delta_wh < 0 or seconds <= 0:
        raise RuntimeError("Invalid Windows EMI counter interval")
    return delta_wh, seconds


def measure(node, meter, output, build, flights, idle_seconds):
    env = {**os.environ, "HARDHAT_CONFIG": str(BLOCKCHAIN / "hardhat.b3-offline.config.cjs"),
           "HARDHAT_OPTIMIZER": "true", "HARDHAT_OPTIMIZER_RUNS": "200"}
    log_path = output / f"{build}.log"
    args = [node, "scripts/benchmark_b3_operator_energy.js", build, str(flights), "single-lifecycle",
            str(ROOT / "outputs/t11-abc/builds.json")]
    counts = dict(buy=100, operator={"B0": 101, "B1": 101, "B2": 11}.get(build, 1), withdraw=100)
    with log_path.open("x", encoding="utf-8") as log:
        with subprocess.Popen(args, cwd=BLOCKCHAIN, env=env, stdin=subprocess.PIPE,
                              stdout=subprocess.PIPE, stderr=log, text=True) as worker:
            try:
                if command(worker, log, timeout=1800) != "READY":
                    raise RuntimeError(f"{build}: fixture failed to initialize")
                sleep(5)
                before = window(meter, lambda: sleep(idle_seconds))
                start_time = perf_counter()
                start = meter._snapshot()
                previous = start
                points = {}
                for stage in STAGES:
                    result = json.loads(command(worker, log, f"GO {stage}", timeout=1800))[stage]
                    end = meter._snapshot()
                    wh, seconds = raw_energy(previous, end)
                    previous = end
                    if result["transactions"] != flights * counts[stage] or result["gas"] <= 0:
                        raise RuntimeError(f"{build}/{stage}: invalid transaction receipts")
                    points[stage] = (result["transactions"], result["gas"], result["ms"] / 1000, wh, seconds)
                    print(f"{build}/{stage}: {result['transactions']} receipts, {result['gas']} gas, "
                          f"{wh:.9f} gross CPU Wh", file=log, flush=True)
                active_time = perf_counter() - start_time
                after = window(meter, lambda: sleep(idle_seconds))
                if command(worker, log, "VERIFY", timeout=1800) != "READY":
                    raise RuntimeError(f"{build}: final payout or balance check failed")
                records = [json.loads(line) for line in log_path.read_text(encoding="utf-8").splitlines()
                           if line.startswith(f'{{"build":"{build}"')]
                if len(records) != 1 or any(len(records[0].get(k, "")) != 66 for k in ("creationHash", "runtimeHash")):
                    raise RuntimeError(f"{build}: expected one artifact identity")
                wh, seconds = raw_energy(start, previous)
                points["full"] = (sum(item[0] for item in points.values()), sum(item[1] for item in points.values()),
                                  active_time, wh, seconds)
                idle_rate = (before[1] / before[2] + after[1] / after[2]) / 2
                for scope, (transactions, gas, runtime, wh, seconds) in points.items():
                    save(output / "measurements.csv", dict(
                        build=build, run=1, scope=scope, flights=flights, policies=flights * POLICIES_PER_FLIGHT,
                        threshold_minutes=120, delay_minutes=130, transactions=transactions, gas_used=gas,
                        active_s=runtime, active_emi_s=seconds, active_cpu_wh=wh, net_cpu_wh=wh-idle_rate*seconds,
                        idle_before_emi_s=before[2], idle_before_cpu_wh=before[1],
                        idle_after_emi_s=after[2], idle_after_cpu_wh=after[1],
                        creation_hash=records[0]["creationHash"], runtime_hash=records[0]["runtimeHash"],
                    ))
                print(f"{build}: verified and saved one complete lifecycle", flush=True)
                worker.stdin.write("QUIT\n")
                worker.stdin.flush()
                try:
                    worker.wait(timeout=15)
                except subprocess.TimeoutExpired:
                    print("Worker shutdown timed out after CSV was saved", file=log, flush=True)
            finally:
                if worker.poll() is None:
                    worker.kill()
                    worker.wait()


def summarize(output):
    with (output / "measurements.csv").open(newline="", encoding="utf-8-sig") as stream:
        rows = {(row["build"], row["scope"]): row for row in csv.DictReader(stream)}
    for build in BUILDS:
        assert all(rows[build, scope]["run"] == "1" for scope in LABELS)
        for key in ("transactions", "gas_used", "active_cpu_wh", "net_cpu_wh"):
            error = abs(sum(float(rows[build, scope][key]) for scope in STAGES) - float(rows[build, "full"][key]))
            assert error < 1e-9, (build, key, error)
    lines = ["# Đo một lượt cả luồng", "",
             "Mỗi build chạy một lifecycle với 120 chuyến, 100 policy/chuyến, ngưỡng 120 phút, trễ 130 phút. "
             "Mỗi hàng là giá trị của một lượt. Điện CPU sau trừ nền dùng chung nền trước và sau cả luồng.", "",
             "| Phạm vi | Chỉ số | B0 | B1 | B2 | B3 |",
             "| --- | --- | ---: | ---: | ---: | ---: |"]
    for scope, label in LABELS.items():
        for key, title, spec in (("gas_used", "Gas", ",.0f"), ("net_cpu_wh", "Điện CPU sau trừ nền (Wh)", ".6f"),
                                 ("active_s", "Thời gian (s)", ".3f")):
            cells = " | ".join(format(float(rows[build, scope][key]), spec) for build in BUILDS)
            lines.append(f"| {label} | {title} | {cells} |")
    lines += ["", "[CSV](measurements.csv) · [Quy trình](protocol.md)", ""]
    (output / "summary.md").write_text("\n".join(lines), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--smoke", action="store_true")
    args = parser.parse_args()
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    meter = WindowsEMI()
    node = shutil.which("node")
    assert node and len(meter._snapshot()) == 1
    for build in BUILDS:
        if (output / "measurements.csv").exists():
            with (output / "measurements.csv").open(newline="", encoding="utf-8-sig") as stream:
                scopes = {row["scope"] for row in csv.DictReader(stream) if row["build"] == build}
            if scopes == set(LABELS):
                continue
            if scopes:
                raise RuntimeError(f"{build}: saved lifecycle is incomplete")
        print(f"Preparing {build}", flush=True)
        measure(node, meter, output, build, 1 if args.smoke else FLIGHTS, 2 if args.smoke else 20)
    if not args.smoke:
        summarize(output)


if __name__ == "__main__":
    main()
