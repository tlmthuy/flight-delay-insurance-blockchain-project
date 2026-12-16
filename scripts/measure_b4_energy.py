"""Record four energy scopes for B4 or B3A with a durable CSV row per run."""

import argparse
import csv
from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
from time import sleep

from codecarbon.core.windows_emi import WindowsEMI
from measure_b3_operator_energy import command, window
from measure_evm_carbon import BLOCKCHAIN, ROOT


SCOPES = ("buy", "withdraw", "full", "operator")
TRANSACTIONS = dict(buy=100, withdraw=67, full=168, operator=1)
HASH = re.compile(r"0x[0-9a-f]{64}")


def measured_rows(path, flights, build):
    if not path.exists():
        return []
    with path.open(newline="", encoding="utf-8-sig") as stream:
        rows = list(csv.DictReader(stream))
    for index, row in enumerate(rows, 1):
        if int(row["run"]) != index or int(row["flights"]) != flights or row["build"] != build:
            raise ValueError(f"Unexpected saved row {index} in {path}")
    return rows


def save(path, row):
    new_file = not path.exists()
    with path.open("a", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(row))
        if new_file:
            writer.writeheader()
        writer.writerow(row)
        stream.flush()
        os.fsync(stream.fileno())


def verify_artifact(log_path, build):
    records = [json.loads(line) for line in log_path.read_text(encoding="utf-8").splitlines()
               if line.startswith(f'{{"build":"{build}"')]
    if not records:
        raise RuntimeError(f"Worker did not log {build} artifact verification")
    artifact = records[-1]
    for key in ("creationHash", "runtimeHash"):
        if not HASH.fullmatch(artifact[key]):
            raise RuntimeError(f"Invalid artifact hash: {key}")
    if build in ("B1", "B2", "B2Multi", "B3A"):
        return artifact
    expected = dict(baseline="B3PackedFixed", compilerHelper="test/helpers/compile-b4.js",
                    policySlotsBefore=5, policySlotsAfter=4, multipleThresholds=True, fixedPayout=True)
    if any(artifact.get(key) != value for key, value in expected.items()):
        raise RuntimeError(f"Unexpected B4 artifact configuration: {artifact}")
    if not HASH.fullmatch(artifact["baselineHash"]) or artifact["creationHash"] == artifact["baselineHash"]:
        raise RuntimeError("B4 creation bytecode must differ from B3PackedFixed")
    return artifact


@contextmanager
def open_worker(output, scope, flights, start, stop, node, build, *, scoped_v1=False):
    mode = "operator" if scope == "operator" else "matrix"
    counts = {**TRANSACTIONS, "operator": 11} if build == "B2Multi" else TRANSACTIONS
    eligible = 67
    extra_args = []
    if scoped_v1:
        mode = "scoped-v1"
        eligible = 100
        counts = dict(buy=100, withdraw=100, operator={"B1": 101, "B2": 11, "B3A": 1}[build])
        extra_args = [str(ROOT / "outputs/t11-abc/builds.json"), scope]
    log_path = output / f"{scope}.log"
    env = {**os.environ, "HARDHAT_CONFIG": str(BLOCKCHAIN / "hardhat.b3-offline.config.cjs"),
           "HARDHAT_OPTIMIZER": "true", "HARDHAT_OPTIMIZER_RUNS": "200"}
    with log_path.open("a", encoding="utf-8") as log:
        print(f"Starting worker for {scope} runs {start}–{stop}, {flights} flights", file=log, flush=True)
        with subprocess.Popen([node, "scripts/benchmark_b3_operator_energy.js", build, str(flights), mode, *extra_args],
                              cwd=BLOCKCHAIN, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                              stderr=log, text=True) as worker:
            try:
                ready = command(worker, log, timeout=1800)
                artifact = verify_artifact(log_path, build)
                if mode != "operator" and ready != "READY":
                    raise RuntimeError("Matrix fixture did not initialize")
                if mode == "operator" and json.loads(ready)["transactions"] != flights * counts["operator"]:
                    raise RuntimeError("Unexpected oracle warmup transaction count")
                print(f"{scope}: verified {build} {artifact['creationHash']}", flush=True)
                def measure(meter, run, idle_seconds):
                    prep = "PREP" if scoped_v1 else f"PREP {scope}"
                    if mode != "operator" and command(worker, log, prep) != "READY":
                        raise RuntimeError("Could not restore the starting fixture")
                    sleep(5)
                    before = window(meter, lambda: sleep(idle_seconds))
                    go = "GO" if scoped_v1 or mode == "operator" else f"GO {scope}"
                    elapsed, active, meter_seconds, result = window(
                        meter, lambda: json.loads(command(worker, log, go, timeout=1800)))
                    after = window(meter, lambda: sleep(idle_seconds))
                    verify = "VERIFY" if scoped_v1 else "RESET" if mode == "operator" else f"VERIFY {scope}"
                    if command(worker, log, verify) != "READY":
                        raise RuntimeError("Final-state verification failed")
                    if mode == "operator":
                        result = {"operator": dict(gas=result["gasUsed"], transactions=result["transactions"],
                                                    ms=result["oracleMs"] + result["settlementMs"])}
                    expected_steps = {"buy", "operator", "withdraw"} if scope == "full" else {scope}
                    transactions = sum(step["transactions"] for step in result.values())
                    if set(result) != expected_steps or any(
                        step["transactions"] != flights * counts[name] or step["gas"] <= 0
                        for name, step in result.items()
                    ):
                        raise RuntimeError(f"Unexpected receipt totals: {result}")
                    pre_w, post_w = (entry[1] / entry[2] * 3600 for entry in (before, after))
                    gas = sum(step["gas"] for step in result.values())
                    net = active - (pre_w + post_w) / 2 * meter_seconds / 3600
                    row = dict(build=build, scope=scope, run=run, flights=flights, policies=flights * 100,
                               eligible_policies=flights * eligible, transactions=transactions, gas_used=gas,
                               active_s=elapsed, active_emi_s=meter_seconds, active_cpu_wh=active,
                               idle_before_emi_s=before[2], idle_after_emi_s=after[2],
                               idle_before_cpu_wh=before[1], idle_after_cpu_wh=after[1],
                               idle_before_w=pre_w, idle_after_w=post_w, net_cpu_wh=net,
                               buy_gas=result.get("buy", {}).get("gas", ""),
                               operator_gas=result.get("operator", {}).get("gas", ""),
                               withdraw_gas=result.get("withdraw", {}).get("gas", ""),
                               creation_hash=artifact["creationHash"], runtime_hash=artifact["runtimeHash"])
                    if scoped_v1:
                        return row
                    save(output / f"{scope}.csv", row)
                    message = f"{scope} {run}: {transactions} transactions, {gas} gas, {elapsed:.3f} s, {net:.8f} net CPU Wh"
                    print(message, file=log, flush=True)
                    print(message, flush=True)

                yield measure
                worker.stdin.write("QUIT\n")
                worker.stdin.flush()
                worker.stdin.close()
                try:
                    worker.wait(timeout=20)
                except subprocess.TimeoutExpired:
                    print("Worker shut down forcibly after saving all completed runs", file=log, flush=True)
            except Exception as error:
                print(f"Attempt failed: {error}", file=log, flush=True)
                raise
            finally:
                if worker.poll() is None:
                    worker.kill()
                    worker.wait()


def measure_batch(meter, output, scope, flights, start, stop, node, build, idle_seconds=20):
    with open_worker(output, scope, flights, start, stop, node, build) as measure:
        for run in range(start, stop + 1):
            measure(meter, run, idle_seconds)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--smoke", action="store_true")
    parser.add_argument("--build", choices=("B4", "B3A"), default="B4")
    args = parser.parse_args()
    flights, repetitions = (8, 1) if args.smoke else (120, 4)
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    meter = WindowsEMI()
    node = shutil.which("node")
    if not node:
        parser.error("Node.js is required")
    for scope in SCOPES:
        completed = len(measured_rows(output / f"{scope}.csv", flights, args.build))
        while completed < repetitions:
            start = completed + 1
            stop = min(repetitions, completed + (1 if scope == "full" else 2))
            for attempt in range(1, 3):
                try:
                    measure_batch(meter, output, scope, flights, start, stop, node, args.build)
                    break
                except (OSError, RuntimeError) as error:
                    start = len(measured_rows(output / f"{scope}.csv", flights, args.build)) + 1
                    print(f"{scope}: worker attempt {attempt} failed, next unfinished run {start}: {error}", flush=True)
                    if start > stop:
                        break
                    if attempt == 2:
                        raise
            completed = len(measured_rows(output / f"{scope}.csv", flights, args.build))


if __name__ == "__main__":
    main()
