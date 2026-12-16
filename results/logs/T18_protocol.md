# T18 · Pilot điện CPU khi oracle ghi kết quả và xét policy

Bốn cặp, mỗi lượt xử lý 120 chuyến riêng, mỗi chuyến 100 policy luân phiên ngưỡng 60/120/180 phút và trễ 130 phút. So B2 Multi cơ sở với B3 cơ sở. Cặp lẻ chạy B2 trước, cặp chẵn chạy B3 trước. Mỗi policy có cùng quyền lợi và nguồn dự trữ. Kiểm tra 67 policy/chuyến đủ quyền rút và 33 đóng.

Deploy, cấp quỹ, đăng ký chuyến, mua, làm nóng và kiểm tra trạng thái nằm ngoài cửa sổ đo. Trong cửa sổ đo, B2 gửi một kết quả và tối đa mười policy mỗi giao dịch xét cho mỗi chuyến. B3 gửi một kết quả và chốt dự trữ ngay trong giao dịch đó. Khôi phục snapshot sau cửa sổ nền cuối để chuẩn bị lượt tiếp theo. Không có khôi phục snapshot, mua hoặc rút trong cửa sổ hoạt động.

Đọc năng lượng CPU package trực tiếp từ Windows EMI ở hai đầu cửa sổ, kiểm tra đúng một kênh và bộ đếm tăng. Dùng cùng worker đang chờ, cửa sổ nền 20 giây trước và sau, rồi lấy trung bình hai công suất nền nhân với độ dài active theo đồng hồ của bộ đếm. Ghi cả điện CPU trước trừ nền và sau trừ nền, thời gian thực thi, số giao dịch và gas. Phạm vi là CPU package của máy chạy Hardhat. Điện RAM, GPU, toàn máy và CO₂ nằm ngoài số đo này.

Pilot mô tả tín hiệu và độ dao động để hoạch định đợt độc lập. Mốc `p < 0,05` sẽ áp dụng cho đợt mới sau khi chốt cỡ mẫu, mức giảm thực tế và giả định về tỷ lệ cặp B3 thấp hơn.

```powershell
python -u scripts/measure_b3_operator_energy.py --output outputs/t18-repeat --pairs 4 --flights 120 --idle-seconds 20 *> outputs/t18-repeat.log
python scripts/summarize_b3_operator_energy.py outputs/t18-repeat/energy.csv outputs/t18-summary.json
```

## Kết quả pilot

B3 thấp hơn ở cả bốn cặp. Điện CPU trung bình sau trừ nền lần lượt là 0,009676 Wh ở B2 và 0,000251 Wh ở B3, với thời gian hoạt động trung bình 10,04 và 0,439 giây. Chênh lệch B2 trừ B3 từng cặp là 0,017500, 0,008330, 0,002503 và 0,009371 Wh. Dùng kết quả này để lên kế hoạch thêm 30 cặp độc lập theo [checklist](../../docs/b3-plan-checklist.md). Phép đo toàn luồng T14 vẫn trả lời câu hỏi riêng về từ mua đến rút.

[CSV 8 lượt](../raw/T18_b3_operator_energy.csv) · [Tổng hợp](../raw/T18_b3_operator_energy_summary.json) · [Log chạy](T18_b3_operator_run.txt)
