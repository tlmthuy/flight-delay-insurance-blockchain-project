"""Build and validate the pre-specified comparison report from complete blocks."""
import csv
from itertools import permutations
from math import comb, isclose
from pathlib import Path
from random import Random
from statistics import mean, median
import sys

BUILDS = ("B1", "B2", "B3A")
BLOCKS = 24
FLIGHTS = 12
SEED = 24024
SCOPES = {"buy": "Mua", "operator": "Oracle + xét", "withdraw": "Rút", "full": "Cả luồng"}
COMPARISONS = (("B1", "B2"), ("B2", "B3A"))
STEPS = ("buy", "operator", "withdraw")
MG_PER_WH = 659.2
ROOT = Path(__file__).resolve().parents[1]


def schedule(blocks=BLOCKS, seed=SEED):
    rng = Random(seed)
    orders = []
    for _ in range(blocks // 6):
        session = list(permutations(BUILDS))
        rng.shuffle(session)
        orders.extend(session)
    return orders


def read(path):
    with path.open(newline="", encoding="utf-8-sig") as stream:
        return list(csv.DictReader(stream))


def read_block(path, order, flights, *, min_idle):
    records = read(path / "measurements.csv")
    if [(row["build"], row["scope"]) for row in records] != [
        (build, scope) for build in order for scope in SCOPES
    ]:
        raise ValueError(f"{path}: incomplete lifecycle or incorrect build order")
    results = {}
    for row in records:
        build, scope = row["build"], row["scope"]
        operator = 101 if build == "B1" else 11 if build == "B2" else 1
        counts = dict(buy=100, operator=operator, withdraw=100, full=200 + operator)
        if tuple(int(row[key]) for key in ("flights", "policies", "threshold_minutes", "delay_minutes", "transactions")) != (
                flights, flights * 100, 120, 130, flights * counts[scope]):
            raise ValueError(f"{path}/{build}/{scope}: incorrect fixture or receipt count")
        rates = []
        for side in ("before", "after"):
            secs = float(row[f"idle_{side}_emi_s"])
            wh = float(row[f"idle_{side}_cpu_wh"])
            if secs < min_idle or wh <= 0:
                raise ValueError(f"{path}/{build}/{scope}: invalid baseline")
            rates.append(wh / secs)
        net = float(row["active_cpu_wh"]) - mean(rates) * float(row["active_emi_s"])
        if not isclose(net, float(row["net_cpu_wh"]), abs_tol=1e-10):
            raise ValueError(f"{path}/{build}/{scope}: invalid energy adjustment")
        results[build, scope] = row
    for build in BUILDS:
        for key in ("transactions", "gas_used", "active_cpu_wh", "net_cpu_wh", "active_emi_s"):
            total = sum(float(results[build, step][key]) for step in STEPS)
            if not isclose(total, float(results[build, "full"][key]), abs_tol=1e-9, rel_tol=0):
                raise ValueError(f"{path}/{build}: {key} does not match the full lifecycle")
    return results


def exact_sign(differences):
    lower = sum(d > 0 for d in differences)
    higher = sum(d < 0 for d in differences)
    n = lower + higher
    p = min(1, 2 * sum(comb(n, k) for k in range(min(lower, higher) + 1)) / 2**n)
    return lower, higher, len(differences) - n, p


def artifact_references():
    references = {
        row["build"]: (row["creation_hash"], row["runtime_hash"])
        for row in read(ROOT / "results/raw/T21_b0_b3_single_lifecycle.csv")
        if row["build"] in ("B1", "B2")
    }
    b3a = read(ROOT / "results/raw/B3A_energy/buy.csv")[0]
    references["B3A"] = (b3a["creation_hash"], b3a["runtime_hash"])
    return references



def median_interval(differences):
    ordered = sorted(differences)
    n = len(ordered)
    tail = 0
    accepted_rank = 0
    coverage = 1
    for rank in range(1, n // 2 + 1):
        tail += comb(n, rank - 1)
        candidate_coverage = 1 - 2 * tail / 2**n
        if candidate_coverage < .95:
            break
        accepted_rank, coverage = rank, candidate_coverage
    if not accepted_rank:
        raise ValueError("Too few differences to estimate a finite median interval")
    return ordered[accepted_rank - 1], ordered[-accepted_rank], coverage


def validate_scope(rows, order, scope, flights, min_idle):
    if [(row["build"], row["scope"]) for row in rows] != [(build, scope) for build in order]:
        raise ValueError(f"{scope}: incomplete group or incorrect build order")
    results = {}
    for row in rows:
        build = row["build"]
        operator = {"B1": 101, "B2": 11, "B3A": 1}[build]
        counts = dict(buy=100, operator=operator, withdraw=100, full=200 + operator)
        if (int(row["flights"]), int(row["policies"]), int(row["eligible_policies"]), int(row["transactions"])) != (
                flights, flights * 100, flights * 100, flights * counts[scope]):
            raise ValueError(f"{scope}/{build}: incorrect workload")
        rates = []
        for side in ("before", "after"):
            seconds = float(row[f"idle_{side}_emi_s"])
            wh = float(row[f"idle_{side}_cpu_wh"])
            if seconds < min_idle or wh <= 0:
                raise ValueError(f"{scope}/{build}: invalid baseline")
            rates.append(wh / seconds)
        net = float(row["active_cpu_wh"]) - mean(rates) * float(row["active_emi_s"])
        gas = sum(int(row[f"{step}_gas"] or 0) for step in STEPS)
        if not isclose(net, float(row["net_cpu_wh"]), abs_tol=1e-10) or gas != int(row["gas_used"]) or gas <= 0:
            raise ValueError(f"{scope}/{build}: invalid energy or receipt total")
        results[build, scope] = row
    return results


def summarize(output, *, scoped_orders=None):
    all_rows = []
    blocks = []
    references = artifact_references()
    orders = schedule() if scoped_orders is None else scoped_orders
    for block, order in enumerate(orders, 1):
        if scoped_orders is None:
            records = read_block(output / f"block-{block:02}", order, FLIGHTS, min_idle=19)
        else:
            records = {}
            for scope in SCOPES:
                path = output / scope / f"block-{block:02}.csv"
                records.update(validate_scope(read(path), order, scope, FLIGHTS, 19))
        for (build, _), row in records.items():
            if (row["creation_hash"], row["runtime_hash"]) != references[build]:
                raise ValueError(f"Block {block}: artifact hash changed for {build}")
            all_rows.append(dict(block=block, position=order.index(build) + 1, **row))
        blocks.append(records)
    with (output / "measurements.csv").open("w", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(all_rows[0]))
        writer.writeheader()
        writer.writerows(all_rows)

    tests = {}
    deltas = []
    for scope in SCOPES:
        for control, candidate in COMPARISONS:
            label = (scope, control, candidate)
            values = [float(block[control, scope]["net_cpu_wh"]) - float(block[candidate, scope]["net_cpu_wh"])
                      for block in blocks]
            for number, (block, difference) in enumerate(zip(blocks, values), 1):
                deltas.append(dict(
                    block=number, scope=scope, control=control, candidate=candidate,
                    gas_delta=int(block[candidate, scope]["gas_used"]) - int(block[control, scope]["gas_used"]),
                    cpu_wh_saving=difference, cpu_co2_mg_saving=difference * MG_PER_WH,
                ))
            tests[label] = (*exact_sign(values), median(values), median_interval(values))
    with (output / "paired_differences.csv").open("w", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(deltas[0]))
        writer.writeheader()
        writer.writerows(deltas)

    adjusted = {}
    highest = 0
    for rank, label in enumerate(sorted(tests, key=lambda key: tests[key][3])):
        highest = max(highest, min(1, (len(tests) - rank) * tests[label][3]))
        adjusted[label] = highest

    def averages(scope, build, key):
        return mean(float(block[build, scope][key]) for block in blocks)

    lines = [f"# So sánh B1–B2 và B2–B3a · {len(orders)} nhóm", "",
             f"Mỗi phạm vi có {len(orders)} lượt cho mỗi build. Điện CPU sau trừ nền. "
             "CO₂ chỉ quy đổi từ điện CPU với hệ số 0,6592 kg/kWh.", "",
             "| Phạm vi | Chỉ số | B1 | B2 | B3a |",
             "| --- | --- | ---: | ---: | ---: |"]
    for scope, name in SCOPES.items():
        for key, title, spec, factor in [
                ("gas_used", "Gas", ",.0f", 1), ("net_cpu_wh", "Điện CPU (Wh)", ".6f", 1),
                ("net_cpu_wh", "CO₂ CPU (mg)", ".3f", MG_PER_WH), ("active_s", "Thời gian (s)", ".3f", 1)]:
            values = " | ".join(format(averages(scope, build, key) * factor, spec) for build in BUILDS)
            lines.append(f"| {name} | {title} | {values} |")

    lines += ["", "| Phạm vi | So sánh | Δ gas | Ít điện hơn | Hòa | Trung vị Δ Wh tiết kiệm [khoảng ≥95%] | p thô | p Holm |",
              "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |"]
    for label, (lower, higher, ties, p, saving, (low, high, coverage)) in tests.items():
        scope, control, candidate = label
        gas_delta = averages(scope, candidate, "gas_used") / averages(scope, control, "gas_used") - 1
        lines.append(f"| {SCOPES[scope]} | {control} → {candidate} | {gas_delta:+.2%} | "
                     f"{lower}/{lower+higher} | {ties} | {saving:.6f} [{low:.6f}, {high:.6f}] "
                     f"({coverage:.2%}) | {p:.7g} | {adjusted[label]:.7g} |")
    lines += ["", "P-value của CO₂ trùng điện CPU vì dùng cùng hệ số quy đổi. ∆ gas là chênh lệch theo receipt. Kiểm định dấu và khoảng trung vị giả định các nhóm độc lập.",
              "", f"[CSV {len(all_rows)} dòng](measurements.csv) · [Chênh lệch từng cặp](paired_differences.csv) · [Quy trình](protocol.md)", ""]
    (output / "summary.md").write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    summarize(Path(sys.argv[1]))
