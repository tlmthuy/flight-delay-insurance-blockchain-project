"""Measure matched settlement windows on a fresh Hardhat network."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import shutil
import subprocess
from threading import Thread
from time import sleep

from measure_evm_carbon import BLOCKCHAIN, GRID_KG_CO2_PER_KWH, observe, write_row


def measure(output: Path, artifacts: Path, pair: int, build: str, loops: int, node: str) -> None:
    label = f"pair-{pair}-{build}"
    with (output / f"{label}-node.log").open("w", encoding="utf8") as log, subprocess.Popen(
        [node, "scripts/benchmark_batch_settlement.js", "energy", str(artifacts), build, "30", str(loops)],
        cwd=BLOCKCHAIN, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log, text=True,
    ) as worker:
        try:
            def reply(command: str | None = None) -> str:
                if command:
                    worker.stdin.write(command + "\n")
                    worker.stdin.flush()
                lines = []
                reader = Thread(target=lambda: lines.append(worker.stdout.readline()), daemon=True)
                reader.start()
                reader.join(timeout=240)
                if reader.is_alive() or not lines or not lines[0]:
                    raise RuntimeError(f"Hardhat did not respond. See {log.name}")
                return lines[0].strip()

            if reply() != "READY":
                raise RuntimeError(f"Hardhat setup failed. See {log.name}")

            result = {}
            active = observe(output, label, lambda: result.update(json.loads(reply("GO"))))
            duration = float(active["duration"])
            idle = observe(output, f"{label}-idle", lambda: sleep(duration))
            control_result = {}
            control = observe(output, f"{label}-reset", lambda: control_result.update(json.loads(reply("RESET"))))
            worker.communicate("QUIT\n", timeout=10)
            if worker.returncode:
                raise RuntimeError(f"Hardhat workload failed. See {log.name}")
        finally:
            if worker.poll() is None:
                worker.kill()
    kwh = float(active["energy_consumed"])
    idle_kwh = float(idle["energy_consumed"])
    idle_duration = float(idle["duration"])
    extra_kwh = kwh - idle_kwh * duration / idle_duration
    if (result["policies"] != 30 * loops or result["transactions"] != (3 if build == "B2" else 30) * loops
            or control_result["policies"] or control_result["transactions"]):
        raise RuntimeError("Unexpected policy or transaction count")
    write_row(output / "energy.csv", {
        "pair": pair, "build": build, "loops": loops, "policies": result["policies"],
        "transactions": result["transactions"], "duration_s": duration, "active_reset_ms": result["resetMs"],
        "active_kwh": kwh, "cpu_kwh": active["cpu_energy"], "ram_kwh": active["ram_energy"],
        "gpu_kwh": active["gpu_energy"], "idle_duration_s": idle_duration, "idle_kwh": idle_kwh,
        "extra_kwh": extra_kwh, "grid_kg_co2_per_kwh": GRID_KG_CO2_PER_KWH,
        "extra_co2_g": extra_kwh * GRID_KG_CO2_PER_KWH * 1000,
        "reset_control_duration_s": control["duration"], "reset_control_kwh": control["energy_consumed"],
        "reset_control_ms": control_result["resetMs"],
    })
    print(f"{label}: {duration:.1f}s, {extra_kwh * 1000:.5f} Wh after subtracting idle", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--artifacts", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--pairs", type=int, default=2)
    parser.add_argument("--loops", type=int, default=50)
    parser.add_argument("--include-b0", action="store_true", help="Run rotating B0/B1/B2 groups")
    args = parser.parse_args()
    node = shutil.which("node")
    if args.pairs < 1 or args.loops < 1 or not node or not args.artifacts.is_file():
        parser.error("Use an existing artifact JSON, Node.js and positive pairs and loops.")
    builds = ("B0", "B1", "B2") if args.include_b0 else ("B1", "B2")
    if not set(builds) <= json.loads(args.artifacts.read_text(encoding="utf-8")).keys():
        parser.error("Artifact file is missing a requested build.")
    output = args.output.resolve()
    output.mkdir(parents=True)
    for pair in range(1, args.pairs + 1):
        start = (pair - 1) % len(builds)
        order = builds[start:] + builds[:start]
        for build in order:
            measure(output, args.artifacts.resolve(), pair, build, args.loops, node)


if __name__ == "__main__":
    main()
