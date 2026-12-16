"""Validate a complete B4 campaign and render descriptive comparisons."""

import csv
import json
import math
from pathlib import Path
from statistics import mean
import sys


ROOT = Path(__file__).resolve().parents[1]
SCOPES = {"buy": "Mua", "withdraw": "Rút", "full": "Cả luồng", "operator": "Oracle + xét"}
COUNTS = dict(buy=12000, withdraw=8040, full=20160, operator=120)
METRICS = {
    "gas_used": ("Gas", ",.0f"), "active_cpu_wh": ("Wh CPU gốc", ".6f"),
    "net_cpu_wh": ("Wh CPU sau trừ nền", ".6f"), "active_s": ("Thời gian (giây)", ".3f"),
}


def csv_rows(path):
    with path.open(newline="", encoding="utf-8-sig") as stream:
        return list(csv.DictReader(stream))


def main(output):
    old_t20 = csv_rows(ROOT / "results/raw/T20_b3_energy_matrix.csv")
    old_t19 = csv_rows(ROOT / "results/raw/T19_b3_operator_confirmation.csv")
    hashes = set()
    summary = {}
    lines = [
        "# B4 · So sánh B2 và B3 với đợt đo B4",
        "",
        "Mỗi ô là trung bình một lượt 120 chuyến. B2/B3 dùng dữ liệu T20 cho mua, rút và cả luồng, "
        "và T19 cho oracle + xét. B3 cũ là B3 cơ sở. B4 dùng B3PackedFixed với thứ tự trường Policy "
        "đã đổi. Chênh lệch điện giữa các đợt được trình bày ở mức mô tả.",
        "",
        "| Phạm vi | Chỉ số | B2 cũ | B3 cũ | B4 mới |",
        "| --- | --- | ---: | ---: | ---: |",
    ]
    for scope, label in SCOPES.items():
        b4 = csv_rows(output / f"{scope}.csv")
        if [int(row["run"]) for row in b4] != [1, 2, 3, 4]:
            raise ValueError(f"{scope}: expected four finished runs")
        for row in b4:
            fixture = (row["build"], row["scope"], int(row["flights"]), int(row["policies"]),
                       int(row["eligible_policies"]), int(row["transactions"]))
            if fixture != ("B4", scope, 120, 12000, 8040, COUNTS[scope]):
                raise ValueError(f"Unexpected B4 fixture: {fixture}")
            rates = []
            for side in ("before", "after"):
                seconds = float(row[f"idle_{side}_emi_s"])
                energy = float(row[f"idle_{side}_cpu_wh"])
                if seconds < 19 or energy <= 0:
                    raise ValueError(f"{scope}: invalid baseline")
                rates.append(energy / seconds)
            net = float(row["active_cpu_wh"]) - mean(rates) * float(row["active_emi_s"])
            if not math.isclose(net, float(row["net_cpu_wh"]), abs_tol=1e-12):
                raise ValueError(f"{scope}: net CPU energy does not reconcile")
            if int(row["gas_used"]) != sum(int(row[key] or 0) for key in ("buy_gas", "operator_gas", "withdraw_gas")):
                raise ValueError(f"{scope}: gas totals do not reconcile")
            hashes.add((row["creation_hash"], row["runtime_hash"]))
        old = old_t19 if scope == "operator" else [row for row in old_t20 if row["scope"] == scope]
        datasets = [[row for row in old if row["build"] == build] for build in ("B2Multi", "B3")] + [b4]
        summary[scope] = {}
        for key, (title, style) in METRICS.items():
            values = [mean(float(row[key]) for row in dataset) for dataset in datasets]
            summary[scope][key] = dict(zip(("B2", "B3", "B4"), values))
            cells = " | ".join(format(value, style) for value in values)
            lines.append(f"| {label} | {title} | {cells} |")
    if len(hashes) != 1:
        raise ValueError(f"B4 bytecode hashes changed across runs: {hashes}")
    lines += ["", "## Dữ liệu B4", ""]
    lines += [f"- {label} · [CSV bốn lượt]({scope}.csv) · [Log]({scope}.log)" for scope, label in SCOPES.items()]
    (output / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    report = "\n".join(lines) + "\n"
    (output / "summary.md").write_text(report, encoding="utf-8")
    print(report, end="")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
