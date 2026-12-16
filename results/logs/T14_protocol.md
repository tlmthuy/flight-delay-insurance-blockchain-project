# T14 · Điện năng B2/B3 với ba ngưỡng

- Chốt trước khi thu dữ liệu 12 cặp, mỗi lượt 50 vòng, mỗi vòng 30 policy trên một chuyến. Dùng B2 Multi và B3 cơ sở, ngưỡng 60/120/180 phút, oracle báo trễ 130 phút. Hai mươi người đủ điều kiện rút mỗi vòng.
- Cặp lẻ chạy B2 trước. Cặp chẵn chạy B3 trước. Đo từ mua đến hết rút, gồm thao tác hoàn nguyên snapshot giữa các vòng. Ghi thời gian hoàn nguyên riêng. Chạy deploy, cấp quỹ, đăng ký, ký báo giá và vòng làm nóng trước cửa sổ đo. Đo một cửa sổ chờ tương đương thời lượng sau mỗi cửa sổ chạy, giữ worker hoạt động.
- Chỉ số chính là Wh ước tính của CPU, RAM và GPU trên máy chạy Hardhat, sau khi trừ điện nền đã chuẩn hóa theo thời lượng. So sánh hiệu ghép cặp B2 trừ B3 bằng kiểm định dấu hai phía với alpha 0,05. Giữ các hiệu âm và bỏ đúng các cặp hòa khỏi kiểm định. Báo trung bình hai build, trung vị chênh lệch và khoảng tin cậy phi tham số ít nhất 95% theo thống kê thứ tự. Giả định các cặp là các khối độc lập.
- Dùng CodeCarbon 3.3.1 và xác nhận nhật ký CPU dùng Windows EMI. Dừng nếu hệ đo chuyển CPU sang mô hình TDP hoặc ghi thiếu dữ liệu. Phần CPU sau trừ nền, điện hoạt động và thời gian là số mô tả bổ sung. CO₂ quy đổi dùng 0,6592 kg/kWh trên số điện sau trừ nền. Kết quả chỉ mô tả máy thử nghiệm và workload này.
- Chạy đủ số cặp đã định. Dữ liệu kiểm tra cảm biến và pilot một ngưỡng cũ nằm ngoài T14. Ghi lần thử lỗi và nguyên nhân, giữ file lỗi để truy vết.

## Chạy lại

Từ thư mục gốc repo, dùng Python có CodeCarbon 3.3.1 và quyền đọc Windows EMI. Build worker dùng hardhat.b3-offline.config.cjs với optimizer 200 runs và mạng Hardhat local.

```powershell
cd blockchain
npx.cmd hardhat --config hardhat.b3-offline.config.cjs compile
cd ..
python -u scripts/measure_b3_lifecycle_energy.py --output outputs/t14-repeat --pairs 12 --loops 50 --multi-threshold 2>&1 |
    Tee-Object -FilePath outputs/t14-repeat.log
python scripts/summarize_b3_energy.py outputs/t14-repeat/energy.csv outputs/t14-repeat.log outputs/t14-repeat-summary.json
```

Phép đọc kiểm tra trước lượt chạy phát hiện Windows EMI trong sandbox thấy thiết bị nhưng không đọc được kênh. Lệnh chạy ngoài sandbox xác nhận đọc được một kênh và giữ nguyên cấu hình đo đã chốt.

## Lượt chạy hoàn tất

Ngày 15/12/2026, Windows 11, Core i5-13420H, RTX 3050 Laptop GPU, Python 3.13.12, CodeCarbon 3.3.1. Cả 48 cửa sổ active và idle có dữ liệu CPU từ Windows EMI. Log có cảnh báo đọc GPU utilization. [CSV 24 lượt](../raw/T14_b2_b3_energy.csv) · [Log CodeCarbon](T14_codecarbon.txt) · [Thống kê theo cặp](../raw/T14_b2_b3_energy_summary.json)
