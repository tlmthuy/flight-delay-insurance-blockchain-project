"""Validate the complete B2/B3A campaign and summarize paired CPU-energy differences."""
import csv
import json
from math import comb
from pathlib import Path
from statistics import mean, median
import sys

SCOPES = {"operator": "Oracle + xét", "withdraw": "Rút", "buy": "Mua", "full": "Cả luồng"}
BUILDS = ("B2Multi", "B3A")
PAIRS = 8
HISTORICAL = Path(__file__).resolve().parents[1] / "results/raw"


def read_runs(root, scope, build):
    with (root / build / f"{scope}.csv").open(newline="", encoding="utf-8-sig") as stream:
        rows = list(csv.DictReader(stream))
    if [int(row["run"]) for row in rows] != list(range(1, PAIRS + 1)):
        raise ValueError(f"{scope}/{build}: expected {PAIRS} complete runs")
    oracle = 1320 if build == "B2Multi" else 120
    counts = dict(operator=oracle, withdraw=8040, buy=12000, full=20040 + oracle)
    for row in rows:
        if (row["build"], row["scope"], row["flights"], row["policies"],
                row["eligible_policies"], int(row["transactions"])) != (build, scope, "120", "12000", "8040", counts[scope]):
            raise ValueError(f"{scope}/{build}: unexpected fixture or receipt count")
        idle_rates = []
        for side in ("before", "after"):
            seconds = float(row[f"idle_{side}_emi_s"])
            energy = float(row[f"idle_{side}_cpu_wh"])
            if seconds < 19 or energy <= 0:
                raise ValueError(f"{scope}/{build}: invalid idle measurement")
            idle_rates.append(energy / seconds)
        net = float(row["active_cpu_wh"]) - mean(idle_rates) * float(row["active_emi_s"])
        if abs(net - float(row["net_cpu_wh"])) > 1e-10:
            raise ValueError(f"{scope}/{build}: net CPU energy does not reconcile")
        if int(row["gas_used"]) != sum(int(row[f"{step}_gas"] or 0) for step in ("operator", "buy", "withdraw")):
            raise ValueError(f"{scope}/{build}: gas does not reconcile")
    return rows


def exact_sign(diffs):
    lower = sum(value > 0 for value in diffs)
    higher = sum(value < 0 for value in diffs)
    n = lower + higher
    p = min(1, 2 * sum(comb(n, k) for k in range(min(lower, higher) + 1)) / 2**n)
    return lower, p


def same_size_rows(results):
    with (HISTORICAL / "T20_b3_energy_matrix.csv").open(newline="", encoding="utf-8-sig") as stream:
        t20 = list(csv.DictReader(stream))
    with (HISTORICAL / "T19_b3_operator_confirmation.csv").open(newline="", encoding="utf-8-sig") as stream:
        t19 = list(csv.DictReader(stream))
    lines = [
        "",
        "## Đối chiếu cùng cỡ mẫu (4 cặp đầu mỗi đợt)",
        "",
        "Chọn theo số thứ tự cặp. Điện CPU sau trừ nền tính bằng Wh. "
        "Mỗi phiên bản được so với B2 trong chính đợt đo của nó.",
        "",
        "| Phạm vi | B2 cũ | B3 | B2 mới | B3A | B3 thấp hơn / p | B3A thấp hơn / p |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for scope in ("buy", "withdraw", "full", "operator"):
        if scope not in results:
            continue
        old = t19 if scope == "operator" else [row for row in t20 if row["scope"] == scope]
        selected = {(row["build"], int(row["pair"])): float(row["net_cpu_wh"]) for row in old}
        old_b2, b3 = ([selected[build, pair] for pair in range(1, 5)] for build in ("B2Multi", "B3"))
        current_b2, b3a = ([float(row["net_cpu_wh"]) for row in rows[:4]] for rows in results[scope][:2])
        old_lower, old_p = exact_sign([a - b for a, b in zip(old_b2, b3)])
        current_lower, current_p = exact_sign([a - b for a, b in zip(current_b2, b3a)])
        values = " | ".join(f"{mean(data):.6f}" for data in (old_b2, b3, current_b2, b3a))
        lines.append(f"| {SCOPES[scope]} | {values} | {old_lower}/4 · {old_p:.6g} | {current_lower}/4 · {current_p:.6g} |")
    lines += ["", "Với bốn cặp, p nhỏ nhất của kiểm định dấu hai phía là 0.125. Bảng đối chiếu dùng để mô tả theo cùng cỡ mẫu.", ""]
    return lines


def summarize(root):
    results = {}
    hashes = {build: set() for build in BUILDS}
    for scope in SCOPES:
        b2, b3a = (read_runs(root, scope, build) for build in BUILDS)
        for build, rows in zip(BUILDS, (b2, b3a)):
            hashes[build].update((row["creation_hash"], row["runtime_hash"]) for row in rows)
        diffs = [float(a["net_cpu_wh"]) - float(b["net_cpu_wh"]) for a, b in zip(b2, b3a)]
        lower, p = exact_sign(diffs)
        results[scope] = (b2, b3a, lower, median(diffs), p)
    if any(len(entries) != 1 for entries in hashes.values()):
        raise ValueError("Artifact hashes changed across runs")
    with (HISTORICAL / "B3A_energy/operator.csv").open(newline="", encoding="utf-8-sig") as stream:
        historical_b3a = next(csv.DictReader(stream))
    if hashes["B3A"] != {(historical_b3a["creation_hash"], historical_b3a["runtime_hash"])}:
        raise ValueError("B3A artifact differs from the previously measured B3A")
    adjusted = {}
    highest = 0
    for rank, scope in enumerate(sorted(results, key=lambda scope: results[scope][-1])):
        highest = max(highest, min(1, (len(results) - rank) * results[scope][-1]))
        adjusted[scope] = highest
    t19 = json.loads((HISTORICAL / "T19_b3_operator_confirmation_summary.json").read_text(encoding="utf-8-sig"))
    t20 = json.loads((HISTORICAL / "T20_b3_energy_matrix_summary.json").read_text(encoding="utf-8-sig"))
    lines = [
        "# B2, B3 và B3A · Gas và điện CPU",
        "",
        "Cột B2 và B3A dùng đợt đo ghép cặp mới. Cột B3 lấy từ T19/T20. "
        "P-value B2/B3 dùng 30 cặp T19 ở Oracle + xét và bốn cặp pilot T20 ở các phạm vi còn lại. "
        "P-value B2/B3A dùng tám cặp của từng phạm vi trong đợt mới.",
        "",
        "| Phạm vi | Chỉ số | B2 | B3 | B3A | p B2/B3 | p B2/B3A | p Holm B2/B3A |",
        "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for scope in ("buy", "withdraw", "full", "operator"):
        b2, b3a, _, _, p = results[scope]
        if scope == "operator":
            previous = t19
            p_previous = t19["p_value_exact_sign_two_sided"]
        else:
            previous = t20[scope]
            diffs = previous["paired_savings_wh"]
            _, p_previous = exact_sign(diffs)
        for key, label, style in (("gas_used", "Gas", ",.0f"), ("net_cpu_wh", "Điện CPU sau trừ nền (Wh)", ".6f")):
            values = (
                mean(float(row[key]) for row in b2),
                previous["means"]["B3"][key],
                mean(float(row[key]) for row in b3a),
            )
            cells = " | ".join(format(value, style) for value in values)
            tests = f"{p_previous:.6g} | {p:.6g} | {adjusted[scope]:.6g}" if key == "net_cpu_wh" else "— | — | —"
            lines.append(f"| {SCOPES[scope]} | {label} | {cells} | {tests} |")
    lines += [
        "",
        "## Chi tiết cặp B2/B3A",
        "",
        "| Phạm vi | Gas B2 | Gas B3A | Wh CPU sau trừ nền B2 | Wh CPU sau trừ nền B3A | B3A thấp hơn | Trung vị B2 − B3A (Wh) | p thô | p Holm |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for scope, (b2, b3a, lower, difference, p) in results.items():
        cells = [f'{mean(int(row["gas_used"]) for row in rows):,.0f}' for rows in (b2, b3a)]
        cells += [f'{mean(float(row["net_cpu_wh"]) for row in rows):.6f}' for rows in (b2, b3a)]
        cells += [f"{lower}/{PAIRS}", f"{difference:.6f}", f"{p:.6g}", f"{adjusted[scope]:.6g}"]
        lines.append(f"| {SCOPES[scope]} | " + " | ".join(cells) + " |")
    lines += ["", "Mỗi ô gas hoặc điện CPU là trung bình 8 lượt. CSV lưu thêm điện CPU gốc và thời gian của từng lượt.", ""]
    for scope, label in SCOPES.items():
        links = [f"[{build} CSV]({build}/{scope}.csv) · [log]({build}/{scope}.log)" for build in BUILDS]
        lines.append(f"- {label} · " + " · ".join(links))
    lines += same_size_rows(results)
    (root / "summary.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


if __name__ == "__main__":
    summarize(Path(sys.argv[1]))
