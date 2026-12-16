# T19 · Kiểm định điện CPU bước báo kết quả và xét

Chốt trước khi đo 30 cặp mới ở ba phiên liên tiếp trên cùng máy Hardhat. Mỗi phiên 10 cặp, 5 cặp mỗi thứ tự, xáo thứ tự bằng seed 19030. Nghỉ thêm 60 giây giữa phiên. Mỗi lượt dùng cùng fixture T18, gồm 120 chuyến, mỗi chuyến 100 policy ở ba ngưỡng 60/120/180 phút và trễ 130 phút. Các bước chuẩn bị, mua, rút và khôi phục snapshot nằm ngoài cửa sổ điện hoạt động. Hai worker chạy trên cùng máy và chỉ một worker xử lý giao dịch mỗi lượt.

Chỉ số chính là Wh CPU package theo Windows EMI sau khi trừ công suất nền trung bình của hai cửa sổ 20 giây trước và sau. Báo riêng thay đổi thực tế theo mốc 0,001 Wh/lượt. Giữ mọi số đo hợp lệ, kể cả số âm sau trừ nền. Lỗi cảm biến, tiến trình, số giao dịch hoặc kiểm tra trạng thái khiến cả cặp cần chạy lại cùng thứ tự. Ghi lỗi vào log. Phiên nào không hoàn thành thì không dùng để thay kết quả đã định trước.

Tính chênh lệch ghép cặp B2 trừ B3. Dùng kiểm định dấu chính xác hai phía, alpha 0,05, bỏ đúng các cặp hòa khỏi phép kiểm định. Báo trung vị và khoảng tin cậy từ thống kê thứ tự với độ phủ ít nhất 95%, giả định các chênh lệch ghép cặp độc lập. Trình bày kết quả theo phiên và kiểm tra chuỗi chênh lệch để báo giới hạn của giả định này. Quy đổi điện sau trừ nền sang CO₂ ước tính bằng 0,6592 kg/kWh. Giữ riêng pilot T18 và phép đo điện toàn luồng T14.

```powershell
python -u scripts/measure_b3_operator_energy.py --output outputs/t19-confirm --pairs 30 --flights 120 --idle-seconds 20 --confirm *> outputs/t19-confirm.log
```

## Nhật ký thực thi

Đợt đo bắt đầu ngày 15/12/2026 và hoàn tất ngày 16/12/2026 theo giờ Việt Nam. Tiến trình ban đầu bị ngắt giữa cặp 26. Giữ 25 cặp đã ghi đủ vào CSV, làm nóng lại cả hai worker và chạy lại cặp 26 theo đúng thứ tự ban đầu. Năm cặp cuối dùng cùng fixture, lịch chạy và cách đo nền. Khoảng gián đoạn này nằm trong phiên 3.

Tiến trình chạy tiếp báo timeout lúc đóng worker B2 sau khi đã ghi và kiểm tra đủ 60 lượt. Bộ phân tích xác nhận đủ 30 cặp, đúng lịch, đúng số giao dịch, gas nhất quán và điện sau trừ nền khớp với số đo gốc. Log lưu cả lần bị ngắt và lần chạy tiếp.

[CSV 60 lượt](../raw/T19_b3_operator_confirmation.csv) · [Tổng hợp](../raw/T19_b3_operator_confirmation_summary.json) · [Log thực thi](T19_b3_operator_run.txt)
