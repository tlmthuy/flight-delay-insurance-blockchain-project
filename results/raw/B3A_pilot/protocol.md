# B3A · Một giao dịch mua cho mỗi khách

B3A giữ cách lưu `Policy` và cách xét theo tổng dự trữ của `B3PackedFixed`. Mỗi người mua tự gửi giao dịch, trả phí và cập nhật dự trữ ngay. Khi mua, B3A dùng hệ số cố định cho ba bộ đếm 60/120/180 phút để giảm phép tính xác định vị trí bộ đếm. Khi bộ đếm đầy, phần vượt vẫn cập nhật vào ô dự trữ riêng. Cách ghi nhận kết quả và rút tiền dùng logic của B3 tối ưu.

So gas với B2 tối ưu và B3 tối ưu trên cùng fixture. Phép đo điện riêng của B3A dùng 120 chuyến, mỗi chuyến 100 hợp đồng và 67 lượt rút, tương ứng ca trễ 130 phút. Đo bốn lượt cho mỗi phạm vi mua, oracle và xét, rút, cả luồng. Mỗi lượt dùng Windows EMI với 20 giây nền trước và sau. Ghép vào bảng B2/B3/B4 ở mức mô tả vì các bản được đo trong các đợt khác nhau.

```powershell
$env:PYTHONPATH=(Resolve-Path outputs/review/carbon-deps).Path
python -u scripts/measure_b4_energy.py results/raw/B3A_energy --build B3A
```

[Mã B3A](../../../blockchain/contracts/experimental/ANTsFlightInsuranceGasVariants.sol) · [Biên đo B4](../B4_energy/protocol.md)

## Kết quả

Đã xác nhận đủ 16 lượt B3A, bốn lượt mỗi phạm vi, với cùng hash mã triển khai và runtime. Đối chiếu đủ số giao dịch, tổng gas và phép trừ điện nền. Log ghi bảy lần worker quá thời hạn thoát sau khi đã lưu toàn bộ lượt của nó. Các lượt đó đã qua kiểm tra trạng thái và không cần chạy lại. [Bảng chung B2/B3/B4/B3A](../B3A_energy/summary.md) · [Pilot gas đối chứng](gas.csv)
