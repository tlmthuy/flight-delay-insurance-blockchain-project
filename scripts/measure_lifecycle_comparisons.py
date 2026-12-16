"""Collect ordered, resumable lifecycle measurements in matched blocks."""
import argparse
import json
from pathlib import Path
import shutil
from datetime import datetime, timezone

from codecarbon.core.windows_emi import WindowsEMI
from measure_single_lifecycle import measure
from summarize_lifecycle_comparisons import BLOCKS, FLIGHTS, artifact_references, read_block, schedule, summarize


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--smoke", action="store_true")
    args = parser.parse_args()
    flights, idle = (1, 2) if args.smoke else (FLIGHTS, 20)
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    orders = schedule()[:1] if args.smoke else schedule()
    plan = output / "schedule.json"
    planned_orders = json.dumps(orders, indent=2) + "\n"
    if plan.exists() and plan.read_text(encoding="utf-8") != planned_orders:
        raise ValueError("Saved schedule differs from the pre-specified order")
    plan.write_text(planned_orders, encoding="utf-8")
    meter = WindowsEMI()
    node = shutil.which("node")
    if not node or len(meter._snapshot()) != 1:
        raise RuntimeError("Node and one Windows EMI CPU channel are required")
    references = artifact_references()
    for index, order in enumerate(orders, 1):
        dest = output / f"block-{index:02}"
        if dest.exists():
            read_block(dest, order, flights, min_idle=idle-1)
            continue
        for attempt in range(1, 3):
            stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%f")
            work = output / f"attempt-{index:02}-{stamp}"
            work.mkdir()
            try:
                for position, build in enumerate(order, 1):
                    print(f"Block {index}/{len(orders)} · position {position}/3 · {build} · attempt {attempt}", flush=True)
                    measure(node, meter, work, build, flights, idle)
                rows = read_block(work, order, flights, min_idle=idle-1)
                for (build, _), row in rows.items():
                    if (row["creation_hash"], row["runtime_hash"]) != references[build]:
                        raise ValueError(f"{build}: artifact differs from the previously measured build")
                work.rename(dest)
                print(f"Completed block {index}/{len(orders)}", flush=True)
                break
            except (OSError, RuntimeError, ValueError) as error:
                (work / "failure.txt").write_text(f"{type(error).__name__}: {error}\n", encoding="utf-8")
                print(f"Block {index} attempt {attempt} failed: {error}", flush=True)
                if attempt == 2:
                    raise
    if not args.smoke:
        assert len(orders) == BLOCKS
        summarize(output)


if __name__ == "__main__":
    main()
