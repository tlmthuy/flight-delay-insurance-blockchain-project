"""Measure CPU package energy at the boundaries of the oracle and settlement workload."""

import argparse
from contextlib import ExitStack
import csv
import json
import os
from pathlib import Path
from random import Random
import shutil
import subprocess
from threading import Thread
from time import perf_counter, sleep

from codecarbon.core.windows_emi import WindowsEMI
from measure_evm_carbon import BLOCKCHAIN, write_row


def command(worker, log, message=None, timeout=120):
    if message is not None:
        worker.stdin.write(message + "\n")
        worker.stdin.flush()
    result = []
    reader = Thread(target=lambda: result.append(worker.stdout.readline()), daemon=True)
    reader.start()
    reader.join(timeout)
    if not result or not result[0]:
        raise RuntimeError(f"Worker failed to respond to {message}. See {log.name}")
    return result[0].strip()


def window(meter, action):
    before = meter._snapshot()
    start = perf_counter()
    result = action()
    elapsed = perf_counter() - start
    after = meter._snapshot()
    if len(before) != 1 or before.keys() != after.keys():
        raise RuntimeError("Expected one stable Windows EMI CPU meter channel")
    key = next(iter(before))
    delta = after[key][0] - before[key][0]
    meter_seconds = (after[key][1] - before[key][1]) / 1e7
    if delta <= 0 or meter_seconds <= 0:
        raise RuntimeError("Windows EMI did not return increasing counters")
    return elapsed, delta / 1e12, meter_seconds, result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--pairs", type=int, default=4)
    parser.add_argument("--flights", type=int, default=120)
    parser.add_argument("--idle-seconds", type=int, default=20)
    parser.add_argument("--confirm", action="store_true",
                        help="Run the locked 30-pair protocol in three balanced sessions")
    parser.add_argument("--resume-from", type=Path,
                        help="Copy completed confirmation pairs from an interrupted run")
    parser.add_argument("--matrix-pilot", action="store_true",
                        help="Measure four B2/B3 pairs each for withdrawal, purchase and full lifecycle")
    parser.add_argument("--matrix-resume", type=Path, help="Use completed matrix pairs from this CSV")
    parser.add_argument("--matrix-limit", type=int, default=12, help="Stop after this many completed matrix pairs")
    args = parser.parse_args()
    node = shutil.which("node")
    if not node or min(args.pairs, args.flights, args.idle_seconds) < 1:
        parser.error("Node.js and positive pair, flight and idle counts are required")
    if args.confirm and (args.pairs, args.flights, args.idle_seconds) != (30, 120, 20):
        parser.error("Confirmation requires 30 pairs, 120 flights and 20-second idle windows")
    if args.matrix_pilot and (args.confirm or (args.pairs, args.flights, args.idle_seconds) != (4, 120, 20)):
        parser.error("The matrix pilot requires four pairs per scope, 120 flights and 20-second idle windows")
    completed = []
    if args.resume_from:
        if not args.confirm:
            parser.error("Resume requires --confirm")
        with args.resume_from.open(newline="", encoding="utf-8-sig") as source:
            completed = list(csv.DictReader(source))
        if len(completed) >= 60 or len(completed) % 2 or any(
            (int(row["pair"]), int(row["order"])) != (index // 2 + 1, index % 2 + 1)
            for index, row in enumerate(completed)
        ):
            parser.error("Resume requires a consecutive prefix of complete pairs")
    matrix_scopes = ("withdraw", "buy", "full")
    if args.matrix_resume:
        if not args.matrix_pilot:
            parser.error("Matrix resume requires --matrix-pilot")
        with args.matrix_resume.open(newline="", encoding="utf-8-sig") as source:
            completed = list(csv.DictReader(source))
        if len(completed) % 2 or any(
            (row["scope"], int(row["pair"]), int(row["order"])) !=
            (matrix_scopes[index // 8], index // 2 % 4 + 1, index % 2 + 1)
            for index, row in enumerate(completed)
        ):
            parser.error("Matrix resume requires a consecutive prefix of complete pairs")
    if args.matrix_pilot and not len(completed) // 2 < args.matrix_limit <= 12:
        parser.error("Matrix limit must exceed completed pairs and be at most 12")
    meter = WindowsEMI()
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=False)
    if completed:
        shutil.copyfile(args.resume_from or args.matrix_resume, output / "energy.csv")
        print(f"Resuming after {len(completed) // 2} completed pairs with fresh workers", flush=True)
    builds = ("B2Multi", "B3")
    env = {**os.environ, "HARDHAT_CONFIG": str(BLOCKCHAIN / "hardhat.b3-offline.config.cjs"),
           "HARDHAT_OPTIMIZER": "true", "HARDHAT_OPTIMIZER_RUNS": "200"}
    with ExitStack() as cleanup:
        workers = {}
        for build in builds:
            log = cleanup.enter_context((output / f"{build}-node.log").open("w", encoding="utf-8"))
            worker = subprocess.Popen(
                [node, "scripts/benchmark_b3_operator_energy.js", build, str(args.flights),
                 "matrix" if args.matrix_pilot else "operator"],
                cwd=BLOCKCHAIN, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log, text=True,
            )
            cleanup.callback(worker.kill)
            print(f"Preparing and warming {build}", flush=True)
            ready = command(worker, log, timeout=1800)
            calibration = ready if args.matrix_pilot else json.loads(ready)
            if args.matrix_pilot and ready != "READY":
                raise RuntimeError(f"{build} did not prepare the matrix fixture")
            print(f"{build} calibration {calibration}", flush=True)
            workers[build] = worker, log
        if args.confirm:
            rng = Random(19030)
            orders = []
            for _ in range(3):
                session = [builds] * 5 + [builds[::-1]] * 5
                rng.shuffle(session)
                orders.extend(session)
            (output / "schedule.json").write_text(json.dumps(orders, indent=2), encoding="utf-8")
        else:
            orders = [builds if pair % 2 else builds[::-1] for pair in range(1, args.pairs + 1)]

        def measure(pair, order, build, phase=None):
                worker, log = workers[build]
                if phase and command(worker, log, f"PREP {phase}") != "READY":
                    raise RuntimeError(f"{build} failed fixture preparation")
                sleep(5)
                before = window(meter, lambda: sleep(args.idle_seconds))
                active = window(meter, lambda: json.loads(
                    command(worker, log, f"GO {phase}" if phase else "GO", timeout=1800 if phase else 120)))
                after = window(meter, lambda: sleep(args.idle_seconds))
                if command(worker, log, f"VERIFY {phase}" if phase else "RESET") != "READY":
                    raise RuntimeError(f"{build} failed outcome verification or restore")
                result = active[3]
                expected = {"operator": args.flights * (11 if build == "B2Multi" else 1),
                            "buy": args.flights * 100, "withdraw": args.flights * 67}
                if phase:
                    steps = set(expected) if phase == "full" else {phase}
                    if set(result) != steps or any(result[step]["transactions"] != expected[step] for step in steps):
                        raise RuntimeError(f"{build} executed an unexpected matrix workload")
                    by_step = result
                    result = dict(transactions=sum(item["transactions"] for item in by_step.values()),
                                  gasUsed=sum(item["gas"] for item in by_step.values()))
                elif result["transactions"] != expected["operator"]:
                    raise RuntimeError(f"{build} executed an unexpected number of transactions")
                pre_w = before[1] / before[2] * 3600
                post_w = after[1] / after[2] * 3600
                net_wh = active[1] - (pre_w + post_w) / 2 * active[2] / 3600
                row = dict(
                    pair=pair, order=order, build=build, flights=args.flights, policies=args.flights * 100,
                    transactions=result["transactions"], gas_used=result["gasUsed"],
                    oracle_ms=result.get("oracleMs", ""), settlement_ms=result.get("settlementMs", ""), active_s=active[0],
                    active_emi_s=active[2], active_cpu_wh=active[1],
                    idle_before_emi_s=before[2], idle_after_emi_s=after[2],
                    idle_before_cpu_wh=before[1], idle_after_cpu_wh=after[1],
                    idle_before_w=pre_w, idle_after_w=post_w, net_cpu_wh=net_wh,
                )
                if args.confirm:
                    row["session"] = (pair - 1) // 10 + 1
                if phase:
                    row["scope"] = phase
                    for step in ("buy", "operator", "withdraw"):
                        row[f"{step}_gas"] = by_step.get(step, {}).get("gas", "")
                        row[f"{step}_ms"] = by_step.get(step, {}).get("ms", "")
                print(f"{phase or 'operator'} pair {pair} position {order} {build}: "
                      f"{active[0]:.2f} s, {net_wh:.6f} net CPU Wh", flush=True)
                return row

        runs = [(phase, pair, order)
                for phase in (matrix_scopes if args.matrix_pilot else (None,))
                for pair, order in enumerate(orders, start=1)]
        remaining = runs[len(completed) // 2:args.matrix_limit if args.matrix_pilot else None]
        for phase, pair, builds_in_order in remaining:
            if args.confirm and (pair - 1) % 10 == 0:
                if pair > 1:
                    sleep(60)
                print(f"Session {(pair - 1) // 10 + 1}", flush=True)
            for attempt in range(1, 4 if args.confirm else 2):
                try:
                    rows = [measure(pair, order, build, phase) for order, build in enumerate(builds_in_order, start=1)]
                except RuntimeError as error:
                    print(f"Pair {pair} attempt {attempt} rejected: {error}", flush=True)
                    if not args.confirm or attempt == 3:
                        raise
                    # A meter failure can occur after GO already changed the fixture.
                    for worker, log in workers.values():
                        if command(worker, log, "REWIND") != "READY":
                            raise RuntimeError("Could not recover the measurement fixture") from error
                else:
                    for row in rows:
                        write_row(output / "energy.csv", row)
                    break
        for worker, _ in workers.values():
            worker.stdin.write("QUIT\n")
            worker.stdin.flush()
            worker.stdin.close()
            try:
                worker.wait(timeout=15)
            except subprocess.TimeoutExpired:
                worker.kill()
                worker.wait()
                print("Worker required termination after all measurements were saved", flush=True)
                continue
            if worker.returncode:
                raise RuntimeError("Worker exited unsuccessfully")


if __name__ == "__main__":
    main()
