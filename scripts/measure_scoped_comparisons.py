"""Measure 36 matched groups separately in each of four lifecycle scopes."""
import argparse
from contextlib import ExitStack
import json
from pathlib import Path
import shutil

from codecarbon.core.windows_emi import WindowsEMI
from measure_b4_energy import open_worker, save
from summarize_lifecycle_comparisons import (
    BUILDS, FLIGHTS, SCOPES, artifact_references, read, schedule, summarize, validate_scope,
)

BLOCKS = 36
SEED = 36036
SCOPE_ORDER = ("operator", "buy", "withdraw", "full")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--smoke", action="store_true")
    args = parser.parse_args()
    flights, idle = (1, 2) if args.smoke else (FLIGHTS, 20)
    orders = schedule(BLOCKS, SEED)
    if args.smoke:
        orders = orders[:2]
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    plan = output / "schedule.json"
    planned = json.dumps(dict(flights=flights, idle_seconds=idle, scopes=SCOPE_ORDER, groups=orders), indent=2)
    if plan.exists() and plan.read_text(encoding="utf-8") != planned:
        raise ValueError("Saved schedule differs from the planned measurement")
    plan.write_text(planned, encoding="utf-8")
    meter = WindowsEMI()
    node = shutil.which("node")
    if not node or len(meter._snapshot()) != 1:
        raise RuntimeError("Node and one Windows EMI CPU channel are required")
    references = artifact_references()
    for scope in SCOPE_ORDER:
        directory = output / scope
        directory.mkdir(exist_ok=True)
        for build in BUILDS:
            (directory / build).mkdir(exist_ok=True)
        for start in range(0, len(orders), 6):
            end = min(start + 6, len(orders))
            pending = []
            for block in range(start + 1, end + 1):
                path = directory / f"block-{block:02}.csv"
                if path.exists():
                    validate_scope(read(path), orders[block - 1], scope, flights, idle - 1)
                else:
                    pending.append(block)
            for attempt in (1, 2):
                if not pending:
                    break
                try:
                    with ExitStack() as stack:
                        workers = {build: stack.enter_context(
                            open_worker(directory / build, scope, flights, pending[0], pending[-1], node, build,
                                        scoped_v1=True)) for build in BUILDS}
                        while pending:
                            block = pending[0]
                            order = orders[block - 1]
                            rows = []
                            for position, build in enumerate(order, 1):
                                print(f"{scope} group {block}/{len(orders)} position {position}/3 {build}", flush=True)
                                row = workers[build](meter, block, idle)
                                if (row["creation_hash"], row["runtime_hash"]) != references[build]:
                                    raise ValueError(f"{scope}/{build}: wrong artifact")
                                rows.append(row)
                            validate_scope(rows, order, scope, flights, idle - 1)
                            path = directory / f"block-{block:02}.csv"
                            temporary = path.with_suffix(".tmp")
                            temporary.unlink(missing_ok=True)
                            for row in rows:
                                save(temporary, row)
                            temporary.replace(path)
                            pending.pop(0)
                            print(f"Completed {scope} group {block}/{len(orders)}", flush=True)
                except (OSError, RuntimeError, ValueError) as error:
                    print(f"{scope} attempt {attempt} failed: {error}", flush=True)
                    if pending and attempt == 2:
                        raise
    if not args.smoke:
        summarize(output, scoped_orders=orders)


if __name__ == "__main__":
    main()
