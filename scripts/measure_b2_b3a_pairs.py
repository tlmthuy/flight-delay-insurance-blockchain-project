"""Measure alternating, matched B2/B3A CPU-energy pairs using Windows EMI."""
import argparse
from contextlib import ExitStack
from datetime import datetime, timezone
from pathlib import Path
import shutil

from codecarbon.core.windows_emi import WindowsEMI
from measure_b4_energy import measured_rows, open_worker, save

BUILDS = ("B2Multi", "B3A")
SCOPES = ("operator", "withdraw", "full", "buy")
PAIRS = 8


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--smoke", action="store_true")
    args = parser.parse_args()
    flights, pairs = (8, 1) if args.smoke else (120, PAIRS)
    output = args.output.resolve()
    meter = WindowsEMI()
    if len(meter._snapshot()) != 1:
        raise RuntimeError("Expected one Windows EMI CPU channel")
    node = shutil.which("node")
    if not node:
        parser.error("Node.js is required")
    for build in BUILDS:
        (output / build).mkdir(parents=True, exist_ok=True)
    for scope in SCOPES:
        next_pair = recover_incomplete_pair(output, scope, flights)
        while next_pair <= pairs:
            batch_size = 8 if scope == "operator" else 2
            end_pair = min(pairs, next_pair + batch_size - 1)
            for attempt in range(1, 3):
                try:
                    with ExitStack() as workers:
                        measure = {
                            build: workers.enter_context(open_worker(output / build, scope, flights,
                                                                      next_pair, end_pair, node, build))
                            for build in BUILDS
                        }
                        for pair in range(next_pair, end_pair + 1):
                            order = BUILDS if pair % 2 else BUILDS[::-1]
                            for position, build in enumerate(order, 1):
                                print(f"{scope} pair {pair}/{pairs}, position {position}, {build}", flush=True)
                                measure[build](meter, pair, 2 if args.smoke else 20)
                except (OSError, RuntimeError) as error:
                    print(f"{scope} attempt {attempt} failed: {error}", flush=True)
                    next_pair = recover_incomplete_pair(output, scope, flights)
                    if next_pair > end_pair:
                        break
                    if attempt == 2:
                        raise
                else:
                    next_pair = end_pair + 1
                    break


def recover_incomplete_pair(output, scope, flights):
    paths = {build: output / build / f"{scope}.csv" for build in BUILDS}
    completed = {build: measured_rows(path, flights, build) for build, path in paths.items()}
    first_incomplete = min(map(len, completed.values())) + 1
    for build, rows in completed.items():
        if len(rows) < first_incomplete:
            continue
        if len(rows) != first_incomplete:
            raise RuntimeError(f"{scope}: saved builds differ by more than one run")
        path = paths[build]
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%f")
        backup = path.with_name(f"{scope}-interrupted-{stamp}.bak")
        shutil.copyfile(path, backup)
        replacement = path.with_suffix(".tmp")
        if replacement.exists():
            replacement.unlink()
        for row in rows[:-1]:
            save(replacement, row)
        if rows[:-1]:
            replacement.replace(path)
        else:
            path.unlink()
        print(f"{scope} pair {first_incomplete}: archived incomplete pair in {backup.name}", flush=True)
    return first_incomplete


if __name__ == "__main__":
    main()
