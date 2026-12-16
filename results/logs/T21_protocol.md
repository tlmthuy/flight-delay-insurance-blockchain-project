# Một lượt cả luồng trên B0–B3

Ca chung gồm 120 chuyến, 100 hợp đồng mỗi chuyến, ngưỡng V1 120 phút và chuyến trễ 130 phút. Toàn bộ 12.000 hợp đồng đủ quyền rút. B0 và B1 dùng source V1 từ ca2a92b với optimizer tắt và bật. B2 dùng bản batch V1 của T11. Ba artifact lấy từ outputs/t11-abc/builds.json, biên dịch bằng Solidity 0.8.28. B3 dùng artifact cơ sở, Solidity 0.8.26, Cancun và optimizer 200 runs. Mỗi log ghi hash tạo contract và runtime. B0/B1 xét từng hợp đồng, B2 xét theo lô 10 hợp đồng và B3 xét dự trữ trong giao dịch ghi kết quả.

Mỗi build chỉ chạy một luồng mua, báo kết quả và xét, rồi rút trên cùng trạng thái. Có một lần kiểm tra runner với một chuyến, lưu ở thư mục đầu ra khác. Đợt chính đo Windows EMI trước, sau từng đoạn để lấy điện thô, dùng chung hai cửa sổ nền 20 giây ở đầu và cuối cả luồng. Mỗi đoạn CPU gồm thời gian trao đổi lệnh ở ranh giới, còn thời gian từng đoạn trong CSV lấy đồng hồ worker. Hàng Cả luồng tổng hợp các đoạn liên tiếp. Chuẩn bị hợp đồng, đăng ký chuyến, ký quote, kiểm tra trạng thái và quỹ cuối nằm ngoài cửa sổ chạy. Đây là kết quả mô tả một lượt cho mỗi build.

```powershell
$env:PYTHONPATH=(Resolve-Path outputs/review/carbon-deps).Path
python -u scripts/measure_single_lifecycle.py outputs/b0-b3-single-lifecycle
```

## Kết quả thực thi

Hoàn tất 4/4 lượt chính thức. Mỗi lượt tạo bốn dòng CSV với mã lượt 1. Sau khi lưu CSV hợp lệ, 4 worker quá hạn đóng. Bộ tổng hợp đối chiếu tổng gas, số giao dịch và điện giữa ba đoạn với cả luồng.

[CSV](../raw/T21_b0_b3_single_lifecycle.csv) · [Log](T21_b0_b3_single_lifecycle.txt)
