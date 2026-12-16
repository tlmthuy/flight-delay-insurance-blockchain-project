# T13 · Gas B2/B3 với cùng ba ngưỡng

Chạy local ngày 15/12/2026. Hardhat 2.30.0, Node 24.12.0, solc-js 0.8.26+commit.8a97fa7a, EVM Cancun, optimizer 200 runs, chain ID 31337. Mã thử nghiệm nằm trong working tree dựa trên commit `0ea8d2e`.

## Chạy lại

```powershell
cd blockchain
$env:FORCE_COLOR = '0'
$env:HARDHAT_OPTIMIZER = 'true'
$env:HARDHAT_OPTIMIZER_RUNS = '200'
npx.cmd hardhat --config hardhat.b3-offline.config.cjs test 2>&1 |
    Tee-Object -FilePath '<đường-dẫn-log-mới>.txt'
```

Để tái tạo bảng và biểu đồ từ log đã lưu, chạy `python scripts/summarize_b3_gas.py` từ thư mục gốc repo. Script kiểm tra đủ build, kịch bản và tổng gas các bước trước khi xuất kết quả.

## Phạm vi

- B2 Multi xét từng policy bằng đường đơn hoặc theo lô tối đa 10. B3 đọc tổng dự trữ đã lưu theo chuyến và ngưỡng, chốt vốn trong giao dịch oracle. Cả hai dùng cùng báo giá ký, quyền lợi cố định 0,01 test ETH và cùng quy tắc xử lý kết quả.
- Cặp cơ sở lưu payout trên policy ở cả hai bản. Cặp tối ưu suy ra payout từ hằng số ở cả hai bản và dùng bộ đếm gói ở B3. Phần chênh của cặp tối ưu phản ánh cả thiết kế chốt và packing.
- Đo 1, 2, 3, 5, 10, 30 và 100 policy trên một chuyến ở 59, 130 và 180 phút. Gán ngưỡng theo vòng 60/120/180. Hai ca nhỏ nhất chỉ có một hoặc hai nhóm. Thêm một ca 30 policy chia đều 10 chuyến trễ 130 phút. Cả bốn build bắt đầu từ snapshot chung ở từng kịch bản. Người mua đủ điều kiện đều rút.
- Đọc gas từ receipt. Gas người mua bằng mua cộng rút. Gas vận hành bằng báo kết quả cộng xét. Tổng lifecycle cộng bốn bước. Tổng có setup cộng thêm deploy, cấp quỹ và đăng ký chuyến. Thao tác ký quote, cấp tiền test cho ví và khôi phục snapshot phục vụ fixture.
- T13 đo gas, trạng thái nghiệp vụ và dự trữ. Pilot điện B2/B3 trước đó chạy điều khoản một ngưỡng và có bốn cặp. Nghiên cứu điện và CO₂ cho các ca ba ngưỡng còn mở.

**Bằng chứng.** [Log 54 test đạt](T13_b2_b3_hardhat.txt) · [CSV 88 dòng](../raw/T13_b2_b3_multi_gas.csv) · [Các ca kiểm thử](../../blockchain/test/experimental-b3.test.js)
