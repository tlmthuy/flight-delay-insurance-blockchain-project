# B1/B2 · Xử lý theo lô cho policy cùng chuyến

B2 thêm `settlePolicies(flightId, policyIds)` vào bản ANTs. Một lô nhận 1–10 policy của cùng chuyến đã có kết quả. Mỗi policy vẫn dùng quy tắc và phát event `PolicySettled` như đường xử lý từng đơn. Danh sách lỗi khiến toàn bộ lô hoàn nguyên. Sau khi kiểm tra lại danh sách, caller có thể gửi lại lô hoặc gọi `settlePolicy`. [Policy V1](insurance-policy-v1.md) · [Thiết kế B2](co2-optimization-research.md)

## T11 · Đối chiếu cùng workload cho B0/B1/B2

B0 và B1 dùng cùng source `ca2a92b` với optimizer tắt và bật 200 runs. B2 dùng optimizer 200 runs, xử lý theo lô và thêm kiểm tra thời điểm phát hành báo giá. Cả ba dùng Solidity 0.8.28, Cancun và cùng fixture Hardhat. T11-01 quét 1–10 và 30 policy, ở cả 119 và 120 phút. Có 66 hàng tổng hợp, đối chiếu được với 366 receipt settlement thành công.

Ở 30 policy đủ điều kiện khi trễ 120 phút, B0/B1/B2 dùng lần lượt 1.493.490, 1.456.290 và 555.438 gas để xét, với 30, 30 và 3 giao dịch. Cột phí gas mua và rút trong bảng report lấy từ chính fixture 30 policy. [Gas T11-01](../results/raw/T11-01_three_build_gas.csv) · [Receipt T11-01](../results/raw/T11-01_three_build_receipts.csv)

T11-02 đo điện cho ba build trên cùng workload xét 15.000 policy đủ điều kiện mỗi lượt. Thứ tự nhóm luân phiên B0/B1/B2, B1/B2/B0 và B2/B0/B1. Dùng thời gian cửa sổ active để quy đổi điện idle, rồi trừ nền trước khi quy đổi CO₂. Trình bày điện hoạt động và phần sau trừ nền theo cùng khối lượng policy. [Phương pháp và nguồn tham khảo](energy-reporting-references.md)

| Build | Giao dịch/lượt | Thời gian (s) | Điện hoạt động (Wh) | Điện nền cùng thời lượng (Wh) | Điện sau trừ nền (Wh) | CO₂ quy đổi (mg) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| B0 | 15.000 | 31,84 | 0,1928 | 0,1600 | 0,0329 | 21,66 |
| B1 | 15.000 | 31,65 | 0,1856 | 0,1657 | 0,0199 | 13,14 |
| B2 | 1.500 | 6,72 | 0,0398 | 0,0354 | 0,0044 | 2,89 |

B2 thấp hơn B1 trong cả ba nhóm. Tính trên trung bình từng build, mức giảm là **78,6% điện hoạt động** và **78,0% CO₂ quy đổi sau trừ nền**. B1 thấp hơn B0 về CO₂ quy đổi ở hai trong ba nhóm. Bảng giữ cả ba lượt trên mỗi build. [CSV điện, nền và reset](../results/raw/T11-02_three_build_energy.csv)

Từ gốc repo, dùng một thư mục đầu ra mới cho mỗi lần đo:

```powershell
$run = New-Item -ItemType Directory outputs/t11-replication
$builds = Join-Path $run.FullName 'builds.json'
Push-Location blockchain
try {
    node scripts/benchmark_batch_settlement.js prepare $builds
    if ($LASTEXITCODE) { throw 'Compile failed' }
    node scripts/benchmark_batch_settlement.js gas $builds (Join-Path $run.FullName 'receipts.csv') |
        Set-Content -Encoding utf8 (Join-Path $run.FullName 'gas.csv')
    if ($LASTEXITCODE) { throw 'Gas run failed' }
} finally { Pop-Location }
python scripts/measure_batch_carbon.py --artifacts $builds --output (Join-Path $run.FullName 'energy') --include-b0 --pairs 3 --loops 500
```

## Gas của bước xét bồi thường

Biên dịch B1 từ source ở `ca2a92b` và B2 từ nhánh hiện tại, cùng Solidity 0.8.28, Cancun và optimizer 200 runs. Mỗi hàng là một lượt gas trên Hardhat in-process. Mỗi chuyến có đủ số ví riêng được nêu, một kết quả oracle và cùng điều khoản/quỹ. Benchmark đối chiếu event theo ID, trạng thái, chủ policy, quỹ, reserve và số tiền ghi có. Ca trễ 120 phút còn xác minh ví mua rút đủ tiền. Bảng chỉ tính **bước xét bồi thường**. Phần mua, ghi oracle và rút thuộc setup hoặc kiểm chứng nghiệp vụ.

| Trễ đến | Policy/chuyến | Giao dịch B1 → B2 | Gas B1 → B2 | Mức đổi |
| ---: | ---: | ---: | ---: | ---: |
| 119 phút | 1 | 1 → 1 | 38.024 → 39.395 | +3,61% |
| 119 phút | 10 | 10 → 1 | 423.440 → 166.466 | −60,69% |
| 119 phút | 30 | 30 → 3 | 1.279.920 → 508.998 | −60,23% |
| 120 phút | 1 | 1 → 1 | 60.433 → 61.793 | +2,25% |
| 120 phút | 10 | 10 → 1 | 493.630 → 193.346 | −60,83% |
| 120 phút | 30 | 30 → 3 | 1.456.290 → 555.438 | −61,86% |

Gas deploy tăng từ 2.411.320 lên 2.487.838 (+3,17%). B2 tiết kiệm gas ở lô 10 trong hai ca đã đo. Ngưỡng nhỏ nhất để tiết kiệm và điểm hòa vốn khi tính cả deploy cần thêm kịch bản. [Receipt benchmark B1/B2](../results/raw/T9-01_batch_settlement_gas.csv)

### T10-01 · Quét quy mô lô sau review

Chạy lại dải 1–10 và ca 30 policy, trên fixture khôi phục về cùng điểm trước deploy cho từng cặp. B2 tiết kiệm gas settlement từ **2 policy/chuyến** ở cả 119 và 120 phút. Với 2 policy, gas giảm **33,81%** (119 phút) và **29,62%** (120 phút). Ca 30 policy ở 120 phút vẫn giảm **61,86%**.

Sau bổ sung kiểm tra giờ hiệu lực báo giá, gas deploy chênh **89.076** giữa B2 hiện tại và B1 lịch sử. Lấy điểm hòa vốn bằng cách chia chênh deploy cho phần gas settlement tiết kiệm mỗi chuyến rồi làm tròn lên. Nếu mỗi chuyến có 2 policy, cần **4 chuyến** ở ca 119 phút hoặc **3 chuyến** ở ca 120 phút. Nếu chỉ có một chuyến để bù deploy, cần **5 policy** ở ca 119 phút hoặc **4 policy** ở ca 120 phút. Phạm vi tính gồm một lần deploy và settlement. [Bảng quét quy mô](../results/raw/T10-01_batch_size_gas.csv) · [Receipt từng giao dịch](../results/raw/T10-01_batch_size_receipts.csv)

## Điện năng và CO₂ của workload local

Chạy trên cùng máy Windows 11, Intel i5-13420H và RTX 3050 Laptop từng dùng cho T8. Mỗi lượt lặp 1.000 lần một workload có 30 policy đủ điều kiện, tương đương 30.000 lần xét policy. B1 gửi 30.000 giao dịch và B2 gửi 3.000. Đổi thứ tự B1/B2 ở cặp thứ hai. CodeCarbon 3.3.1 đo phần cứng trong chế độ `machine`, gồm CPU qua Windows EMI, GPU qua NVML và RAM theo mô hình. Log ghi cảnh báo khi NVML đọc mức sử dụng GPU ở một số mẫu. Lượt thử cấu hình 60 vòng chỉ kéo dài 1–3 giây nên dùng để kiểm tra runner và chọn số vòng trước hai cặp dưới đây. [Phương pháp T8 và hệ số quy đổi](co2-benchmark.md)

| Cặp | Build | Thời gian (s) | Điện hoạt động (Wh) | Điện sau trừ nền (Wh) | CO₂ sau trừ nền (mg) |
| ---: | --- | ---: | ---: | ---: | ---: |
| 1 | B1 | 46,23 | 0,26031 | 0,04729 | 31,17 |
| 1 | B2 | 10,32 | 0,05744 | 0,00763 | 5,03 |
| 2 | B2 | 11,68 | 0,06386 | 0,00516 | 3,40 |
| 2 | B1 | 43,09 | 0,23595 | 0,03401 | 22,42 |

CO₂ quy đổi sau trừ nền trung bình là **26,80 → 4,21 mg** mỗi lượt 30.000 lần xét policy, tương đương **0,893 → 0,140 µg/policy**. Mức giảm trung bình quan sát là **84,27%** trong hai cặp. Đây là kết quả thăm dò trên một máy, đo bước settlement và hoàn nguyên fixture. Scope này không bao gồm các bước mua, oracle, rút hoặc hoạt động của mạng Ethereum công cộng. [CSV điện năng và CO₂](../results/raw/T9-02_batch_settlement_energy.csv)

### T10-02 · Đo lại với cùng worker trong lượt nền

Chạy bốn cặp luân phiên thứ tự, mỗi lượt có cùng 30.000 lần xét policy. Worker đã khởi tạo giữ nguyên và chờ lệnh khi đo nền. Theo dõi bằng CodeCarbon 3.3.1 trên cùng máy Windows 11 và cùng hệ số quy đổi. Cảnh báo NVML khi đọc mức sử dụng GPU vẫn xuất hiện ở một số mẫu.

| Cặp | CO₂ sau trừ nền B1 (mg) | CO₂ sau trừ nền B2 (mg) | Mức giảm |
| ---: | ---: | ---: | ---: |
| 1 | 31,99 | 2,81 | 91,23% |
| 2 | 36,66 | 7,12 | 80,58% |
| 3 | 34,55 | 6,04 | 82,51% |
| 4 | 9,50 | 5,38 | 43,43% |
| Trung bình | 28,18 | 5,34 | 81,06% |

Mức giảm ở hàng trung bình là hiệu giữa hai trung bình chia cho trung bình B1. Cả bốn cặp cùng chiều, với độ lớn từ **43,43% đến 91,23%**. Trong workload, hoàn nguyên snapshot chiếm **0,48–0,52% thời lượng B1** và **2,36–2,87% thời lượng B2**. Cửa sổ chỉ restore snapshot sạch kéo dài dưới 0,22 giây, ngắn hơn chu kỳ lấy mẫu 1 giây. Dùng tỷ lệ thời gian để mô tả phần overhead quan sát được. Số CO₂ vẫn bao gồm overhead của fixture và chỉ áp dụng cho bước xét bồi thường trên máy thử. [CSV điện năng, nền và restore](../results/raw/T10-02_batch_energy_matched_idle.csv)

## Chạy lại

Từ gốc repo Windows PowerShell, sau khi cài dependencies blockchain:

```powershell
$output = New-Item -ItemType Directory -Force outputs/batch-b2
$builds = Join-Path $output.FullName 'builds.json'
$env:BENCHMARK_BUILD_DIR = Join-Path $output.FullName 'build'
Push-Location blockchain
try {
    node scripts/benchmark_batch_settlement.js prepare $builds
    if ($LASTEXITCODE -ne 0) { throw 'Compile failed' }
    npx.cmd hardhat test --no-compile
    if ($LASTEXITCODE -ne 0) { throw 'Tests failed' }
    node scripts/benchmark_batch_settlement.js gas $builds (Join-Path $output.FullName 'receipts.csv') |
        Set-Content -Encoding utf8 (Join-Path $output.FullName 'gas.csv')
    if ($LASTEXITCODE -ne 0) { throw 'Gas benchmark failed' }
} finally { Pop-Location }

python -m pip install codecarbon==3.3.1
python scripts/measure_batch_carbon.py --artifacts $builds --output outputs/batch-b2/energy-run --pairs 4 --loops 1000
```

Đo điện cho ca 30 policy trễ 120 phút. Chuẩn bị và chạy thử node trước cửa sổ đo, sau đó lặp settlement trên snapshot có cùng dữ liệu. Mỗi vòng gồm settlement và hoàn nguyên snapshot. Runner hiện giữ cùng worker hoạt động nhưng chờ lệnh trong cửa sổ idle. Nó cũng ghi thời gian restore ngay trong workload và đo cửa sổ chỉ restore snapshot sạch. Đối chứng này ước lượng chi phí của thao tác restore đơn thuần, vì restore sau giao dịch có thể tốn công khác. CO₂ quy đổi dùng hệ số 0,6592 kg CO₂/kWh. [Phương pháp đo và hệ số](co2-benchmark.md)
