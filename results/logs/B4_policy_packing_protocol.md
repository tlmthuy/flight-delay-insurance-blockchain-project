# B4 · Đổi thứ tự trường của Policy

B4 là biến thể benchmark local của `B3PackedFixed`. Bản thử được biên dịch bằng cùng đầu vào Hardhat với B3, sau khi đổi thứ tự khai báo trong `Policy` để `buyer`, `purchasedAt`, `status` và `storedThreshold` nằm chung một ô. Helper kiểm tra bytecode B3 biên dịch lại trùng artifact đối chứng, ABI của hai bản giống nhau và kích thước `Policy` giảm từ 160 xuống 128 byte. Contract B2 và B3 trong repo vẫn dùng bố trí gốc.

## Cách chạy

Chạy từ `LAB5-BlockChain/blockchain` với Node 24.12.0, Hardhat 2.30.0, solc-js 0.8.26, Cancun, optimizer bật với 200 runs và Hardhat local chain 31337.

```powershell
$env:FORCE_COLOR = '0'
$env:HARDHAT_OPTIMIZER = 'true'
$env:HARDHAT_OPTIMIZER_RUNS = '200'
node node_modules/hardhat/internal/cli/cli.js --config hardhat.b3-offline.config.cjs test test/experimental-b3.test.js --grep 'B4' 2>&1 |
  Tee-Object -FilePath ../results/logs/B4_policy_packing_hardhat.txt
if ($LASTEXITCODE -ne 0) { throw 'B4 benchmark failed' }
Get-Content ../results/logs/B4_policy_packing_hardhat.txt |
  Where-Object { $_ -like 'B4 gas *' } |
  ForEach-Object { $_.Substring(7) } |
  Set-Content -Encoding ascii ../results/raw/B4_policy_packing_gas.csv
```

## Cách đọc

- `B2Fixed` và `B2MultiFixed` là B2 tối ưu dùng mức chi trả cố định, lần lượt cho một ngưỡng và ba ngưỡng thử nghiệm. `B3PackedFixed` là B3 tối ưu có bộ đếm gói và mức chi trả cố định. So B4 với `B3PackedFixed` để đo riêng ảnh hưởng của thứ tự trường.
- Mỗi kịch bản chạy cả ba build từ cùng snapshot, cùng lịch giao dịch, cùng quy tắc chi trả và cùng số lượt rút. `buy` và `withdraw` cộng gas từ receipt của tất cả lượt mua và rút. `lifecycle` cộng mua, báo kết quả, xét và rút. `all` cộng thêm triển khai, cấp vốn và đăng ký chuyến.
- Ca trễ dưới ngưỡng có `withdraw = 0` vì không phát sinh lượt rút. Các kịch bản thử nghiệm chỉ đo gas trên Hardhat local.

## Kết quả

Lệnh lọc `B4` đạt 8 ca, gồm 7 ca đối chiếu nghiệp vụ và 1 benchmark xuất 27 dòng cho 9 kịch bản. Đối chiếu CSV xác nhận tổng gas bằng tổng các bước. Trong toàn bộ kịch bản, so với B3 tối ưu, B4 giảm 21.935 gas trên mỗi lần mua và 2.012 gas trên mỗi lần rút. Chi phí oracle giữ nguyên ở từng cặp đo.

Với 30 hợp đồng cùng chuyến và trễ đúng 120 phút, cả 30 hợp đồng đều rút. Bảng ghi gas tổng của từng bước.

| Build | Mua | Rút | Cả luồng | Cả luồng và thiết lập |
| --- | ---: | ---: | ---: | ---: |
| B2 tối ưu | 5.784.792 | 1.366.980 | 7.672.866 | 10.259.333 |
| B3 tối ưu | 5.901.462 | 1.521.780 | 7.481.262 | 10.251.526 |
| B4 | 5.243.412 | 1.461.420 | 6.762.852 | 9.530.510 |

B4 giảm gas toàn luồng so với B3 tối ưu trong cả 9 kịch bản, từ 7,55% đến 11,08%. So với B2 tối ưu, B4 tăng gas rút từ 6,85% đến 7,69% trong các ca có rút, nhưng giảm gas toàn luồng từ 11,70% đến 15,74%. Nếu tính cả thiết lập, ca một hợp đồng ở 120 phút dùng nhiều gas hơn B2 tối ưu 4,55%.

[Log kiểm thử](B4_policy_packing_hardhat.txt) · [Số đo thô](../raw/B4_policy_packing_gas.csv) · [Helper biên dịch B4](../../blockchain/test/helpers/compile-b4.js) · [Kịch bản benchmark](../../blockchain/test/experimental-b3.test.js)
