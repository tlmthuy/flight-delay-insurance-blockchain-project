"""Measure paired local electricity for a matched B2/B3 lifecycle workload."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
from threading import Thread
from time import sleep

from measure_evm_carbon import BLOCKCHAIN, GRID_KG_CO2_PER_KWH, observe, write_row


def measure(output: Path, node: str, pair: int, order: int, build: str, loops: int,
            idle_before_s: int = 0) -> None:
    label = f"pair-{pair}-{build}" if not idle_before_s else f"pair-{pair}-order-{order}-{build}"
    env = {
        **os.environ,
        "HARDHAT_CONFIG": str(BLOCKCHAIN / "hardhat.b3-offline.config.cjs"),
        "HARDHAT_OPTIMIZER": "true",
        "HARDHAT_OPTIMIZER_RUNS": "200",
    }
    with (output / f"{label}-node.log").open("w", encoding="utf-8") as log, subprocess.Popen(
        [node, "scripts/benchmark_b3_lifecycle_energy.js", build, str(loops)],
        cwd=BLOCKCHAIN, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log, text=True,
    ) as worker:
        try:
            def reply(command: str | None = None) -> str:
                if command is not None:
                    worker.stdin.write(command + "\n")
                    worker.stdin.flush()
                lines: list[str] = []
                reader = Thread(target=lambda: lines.append(worker.stdout.readline()), daemon=True)
                reader.start()
                reader.join(timeout=240)
                if reader.is_alive() or not lines or not lines[0]:
                    raise RuntimeError(f"Hardhat did not respond. See {log.name}")
                return lines[0].strip()

            if reply() != "READY":
                raise RuntimeError(f"Hardhat setup failed. See {log.name}")
            before = None
            if idle_before_s:
                before = observe(output, f"{label}-before", lambda: sleep(idle_before_s))
            print(f"{label}: measuring active and matched idle", flush=True)
            result: dict = {}
            active = observe(output, label, lambda: result.update(json.loads(reply("GO"))))
            duration = float(active["duration"])
            idle = observe(output, f"{label}-idle", lambda: sleep(duration))
            worker.communicate("QUIT\n", timeout=10)
            if worker.returncode:
                raise RuntimeError(f"Hardhat workload failed. See {log.name}")
        finally:
            if worker.poll() is None:
                worker.kill()

    transactions_per_loop = {"B2Fixed": 64, "B3PackedFixed": 61, "B2Multi": 54, "B3": 51}
    expected_transactions = transactions_per_loop[build] * loops
    if result["policies"] != 30 * loops or result["transactions"] != expected_transactions:
        raise RuntimeError(f"{label}: unexpected policy or transaction count")

    active_kwh = float(active["energy_consumed"])
    idle_kwh = float(idle["energy_consumed"])
    idle_duration = float(idle["duration"])
    extra_kwh = active_kwh - idle_kwh * duration / idle_duration
    row = {
        "pair": pair, "order": order, "build": build, "loops": loops,
        "policies": result["policies"], "transactions": result["transactions"],
        "gas_used": result["gasUsed"], "duration_s": duration, "active_reset_ms": result["resetMs"],
        "active_kwh": active_kwh, "cpu_kwh": active["cpu_energy"],
        "ram_kwh": active["ram_energy"], "gpu_kwh": active["gpu_energy"],
        "idle_duration_s": idle_duration, "idle_kwh": idle_kwh, "extra_kwh": extra_kwh,
        "grid_kg_co2_per_kwh": GRID_KG_CO2_PER_KWH,
        "extra_co2_g": extra_kwh * GRID_KG_CO2_PER_KWH * 1000,
        "cpu_idle_kwh": idle["cpu_energy"],
    }
    if before:
        row.update(
            idle_before_s=before["duration"],
            idle_before_kwh=before["energy_consumed"],
            cpu_idle_before_kwh=before["cpu_energy"],
            cpu_util_before_pct=before["cpu_utilization_percent"],
            cpu_util_active_pct=active["cpu_utilization_percent"],
            cpu_util_after_pct=idle["cpu_utilization_percent"],
            buy_ms=result["buyMs"],
            operator_ms=result["operatorMs"],
            withdraw_ms=result["withdrawMs"],
        )
    write_row(output / "energy.csv", row)
    print(f"{label}: {duration:.1f} s, {active_kwh * 1000:.5f} Wh active, {extra_kwh * 1000:.5f} Wh net", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--pairs", type=int, default=4)
    parser.add_argument("--loops", type=int, default=40)
    parser.add_argument("--multi-threshold", action="store_true",
                        help="Compare base builds at 60/120/180 minutes with a 130-minute arrival delay")
    parser.add_argument("--b2-control", action="store_true",
                        help="Run B2 twice per pair using T14 terms and an extra 30-second idle window")
    args = parser.parse_args()
    node = shutil.which("node")
    if args.pairs < 1 or args.loops < 1 or node is None:
        parser.error("Node.js and positive pair and loop counts are required")
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=False)
    baseline = ("B2Multi", "B3") if args.multi_threshold else ("B2Fixed", "B3PackedFixed")
    if args.b2_control:
        baseline = ("B2Multi", "B2Multi")
    for pair in range(1, args.pairs + 1):
        builds = baseline if pair % 2 else baseline[::-1]
        for order, build in enumerate(builds, start=1):
            measure(output, node, pair, order, build, args.loops, 30 if args.b2_control else 0)


if __name__ == "__main__":
    main()
