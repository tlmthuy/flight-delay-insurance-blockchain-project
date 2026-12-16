"""Estimate the operational electricity and CO₂ of the local T5 workload."""
from __future__ import annotations

import argparse
import csv
import os
from pathlib import Path
import shutil
import subprocess
from time import sleep
from typing import Callable

from codecarbon import OfflineEmissionsTracker

ROOT = Path(__file__).resolve().parents[1]
BLOCKCHAIN = ROOT / "blockchain"
HARDHAT = BLOCKCHAIN / "node_modules/hardhat/internal/cli/cli.js"
GRID_KG_CO2_PER_KWH = 0.6592  # Vietnam, 2023, Cục Biến đổi khí hậu 1726/BĐKH-PTCBT.


def observe(directory: Path, label: str, action: Callable[[], None]) -> dict[str, str]:
    sample = directory / label
    sample.mkdir()
    tracker = OfflineEmissionsTracker(
        country_iso_code="VNM", tracking_mode="machine", measure_power_secs=1,
        output_dir=str(sample), output_file="emissions.csv", project_name=label,
    )
    tracker.start()
    try:
        action()
    finally:
        tracker.stop()
    with (sample / "emissions.csv").open(newline="", encoding="utf-8") as stream:
        return next(csv.DictReader(stream))


def run(node: str, env: dict[str, str], commands: list[str], log: Path) -> None:
    with log.open("w", encoding="utf-8") as stream:
        subprocess.run([node, str(HARDHAT), *commands], cwd=BLOCKCHAIN, env=env,
                       stdout=stream, stderr=subprocess.STDOUT, check=True)


def write_row(path: Path, row: dict) -> None:
    exists = path.exists()
    with path.open("a", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(row))
        if not exists:
            writer.writeheader()
        writer.writerow(row)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--pairs", type=int, default=3)
    parser.add_argument("--batches", type=int, default=3)
    args = parser.parse_args()
    if args.pairs < 1 or args.batches < 1:
        parser.error("Pairs and batches must be positive")
    output = args.output.resolve()
    node = shutil.which("node")
    if not node or not HARDHAT.is_file():
        parser.error("Install Node.js and the blockchain dependencies first")
    output.mkdir(parents=True)

    configs = {
        name: {**os.environ, "HARDHAT_OPTIMIZER": str(enabled).lower(), "HARDHAT_OPTIMIZER_RUNS": "200",
               "BENCHMARK_BUILD_DIR": str(output / name), "BENCHMARK_MODE": f"gas-{name.lower()}"}
        for name, enabled in (("B0", False), ("B1", True))
    }
    for name, config in configs.items():
        run(node, config, ["compile"], output / f"{name}-compile.log")
    sleep(5)

    for pair in range(1, args.pairs + 1):
        order = ("B0", "B1") if pair % 2 else ("B1", "B0")
        for position, name in enumerate(order, start=1):
            label = f"pair-{pair}-{name}"

            def workload() -> None:
                for batch in range(1, args.batches + 1):
                    folder = output / label / f"batch-{batch}"
                    folder.mkdir()
                    env = {**configs[name], "BENCHMARK_RAW_DIR": str(folder)}
                    run(node, env, ["run", "--no-compile", "scripts/run_experiments.js",
                                    "--network", "hardhat"], folder / "workload.log")

            active = observe(output, label, workload)
            duration = float(active["duration"])
            idle = observe(output, f"{label}-idle", lambda: sleep(duration))
            idle_duration = float(idle["duration"])
            kwh = float(active["energy_consumed"])
            idle_kwh = float(idle["energy_consumed"])
            extra_kwh = kwh - (idle_kwh / idle_duration) * duration
            gas_rows = []
            for batch in range(1, args.batches + 1):
                with (output / label / f"batch-{batch}/T5-01_gas.csv").open(newline="", encoding="utf-8") as stream:
                    rows = list(csv.DictReader(stream))
                if len(rows) != 300:
                    raise ValueError(f"{label} batch {batch} returned {len(rows)} gas receipts, expected 300")
                gas_rows.extend(rows)
            write_row(output / "energy.csv", {
                "pair": pair, "order": position, "build": name, "batches": args.batches,
                "policies": 60 * args.batches, "tracked_receipts": len(gas_rows),
                "tracked_gas": sum(int(row["gas_used"]) for row in gas_rows),
                "duration_s": duration, "idle_duration_s": idle_duration, "energy_kwh": kwh,
                "cpu_energy_kwh": active["cpu_energy"], "ram_energy_kwh": active["ram_energy"],
                "gpu_energy_kwh": active["gpu_energy"], "idle_energy_kwh": idle_kwh,
                "extra_energy_kwh": extra_kwh, "grid_kg_co2_per_kwh": GRID_KG_CO2_PER_KWH,
                "gross_co2_g": kwh * GRID_KG_CO2_PER_KWH * 1000,
                "extra_co2_g": extra_kwh * GRID_KG_CO2_PER_KWH * 1000,
            })
            print(f"{label}: {duration:.1f}s, {kwh:.8f} kWh, baseline-adjusted {extra_kwh:.8f} kWh", flush=True)


if __name__ == "__main__":
    main()
