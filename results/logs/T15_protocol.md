# T15 · Mốc hòa vốn gas B2/B3

Đo trên Hardhat local, Solidity 0.8.26, Cancun, optimizer 200 runs, chain ID 31337. Dùng fixture T13 cho một chuyến trễ 130 phút và tuần hoàn ngưỡng 60/120/180 phút. Tất cả người đủ điều kiện đều rút. Quét mọi số nguyên từ 11 đến 29 policy và chạy lại hai mốc 10, 30 trong cùng lượt để đối chiếu.

- Cặp cơ sở gồm B2 Multi và B3. Cặp tối ưu gồm B2 Multi Fixed và B3 Packed Fixed.
- Tổng setup-inclusive gồm deploy, cấp quỹ, đăng ký chuyến, mua, báo kết quả, xét và rút. Mỗi fixture có một lượt deploy và một chuyến.
- Mốc đầu tiên là số policy nhỏ nhất trong dải đo mà tổng gas B3 thấp hơn B2. Mốc duy trì yêu cầu B3 thấp hơn tại mọi số policy còn lại đến 30. Mốc phụ thuộc điều khoản, lịch rút, cấu hình và cách tính setup.

```powershell
cd blockchain
$env:FORCE_COLOR='0'
$env:HARDHAT_OPTIMIZER='true'
$env:HARDHAT_OPTIMIZER_RUNS='200'
npx.cmd hardhat --config hardhat.b3-offline.config.cjs test test/experimental-b3.test.js --grep 'sweeps setup-inclusive' 2>&1 |
    Tee-Object -FilePath ../results/logs/T15_b3_break_even_hardhat.txt
cd ..
python scripts/summarize_b3_gas.py --break-even
```

[Log Hardhat](T15_b3_break_even_hardhat.txt) · [CSV 84 dòng](../raw/T15_b3_break_even_gas.csv) · [Mốc từng cặp](../raw/T15_b3_break_even_summary.json)
