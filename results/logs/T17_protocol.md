# T17 · Đối chứng điện B2/B2

Mục tiêu là kiểm tra độ lệch theo vị trí và độ nhạy với điện nền. B2 Multi chạy hai lần trong mỗi cặp, cùng ca 30 policy trên một chuyến, ngưỡng 60/120/180 phút và chuyến trễ 130 phút như T14. Mỗi lượt chạy 40 vòng, gồm 1.200 policy và 2.160 giao dịch. Làm mới worker và chạy một vòng làm nóng giống nhau cho hai vị trí.

Đo nền trước 30 giây và đo nền sau theo thời lượng cửa sổ hoạt động, với worker vẫn chờ. So cách cũ chỉ lấy công suất nền sau với cách dùng trung bình công suất nền trước và sau. Áp dụng mỗi mức công suất nền cho thời lượng hoạt động. Ghi thời gian mua, oracle và xét, rút, khôi phục snapshot cùng mức sử dụng CPU. Số lượng công việc được kiểm tra bằng số policy, giao dịch và gas có sẵn từ receipt.

Chạy cố định bốn cặp. Báo chênh lệch lượt một trừ lượt hai, độ lệch tuyệt đối và số lần đổi hướng khi đổi cách trừ nền. Bốn cặp phục vụ chẩn đoán độ nhiễu. T17 chưa kiểm định hiệu ứng B3 hoặc CO₂.

```powershell
python -u scripts/measure_b3_lifecycle_energy.py --output outputs/t17-repeat --pairs 4 --loops 40 --b2-control *> outputs/t17-repeat.log
python scripts/summarize_b2_control.py outputs/t17-repeat/energy.csv outputs/t17-repeat.log outputs/t17-repeat-summary.json
```

Dùng Python có CodeCarbon 3.3.1 và quyền đọc Windows EMI. Dùng cấu hình Hardhat offline như T14.

## Kết quả

Cả 24 cửa sổ có mẫu CPU qua Windows EMI. GPU có cảnh báo đọc mức sử dụng. Lượt thứ hai dùng ít điện hơn ở 3/4 cặp nếu trừ nền sau và 2/4 cặp nếu dùng nền trước/sau. Cặp 2 đổi hướng. Chênh lệch tuyệt đối trung vị giữa hai lượt là 0,03188 Wh với nền sau, 0,01766 Wh với nền trước/sau và 0,01302 Wh khi xét riêng CPU với nền trước/sau. Độ đổi công suất nền trước/sau tuyệt đối trung vị là 1,16 W.

Cặp 2 chênh 10,14 giây ở cửa sổ hoạt động, trong đó mua và rút chiếm khoảng 9,80 giây theo thời gian đo trong worker. Cặp 3 chênh 6,36 giây, còn tổng chênh của mua và rút khoảng 6,41 giây. Các số đo này xác định công đoạn có thời gian dao động, còn nguyên nhân từ hệ điều hành hoặc tải nền chưa được xác lập.

[CSV](../raw/T17_b2_control_energy.csv) · [Tổng hợp](../raw/T17_b2_control_summary.json) · [Log](T17_codecarbon.txt)
