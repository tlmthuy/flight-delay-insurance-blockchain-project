# T20 · Pilot điện CPU riêng lúc mua, rút và toàn luồng

Mỗi phạm vi có bốn cặp B2 Multi/B3 cơ sở, luân phiên thứ tự B2 trước và B3 trước. Mỗi lượt có 120 chuyến local, 100 policy mỗi chuyến với ngưỡng 60/120/180 phút và kết quả trễ 130 phút. Mỗi chuyến có 67 policy đủ quyền rút. Lượt chỉ rút bắt đầu từ trạng thái đã xét đầy đủ. Lượt toàn luồng chạy liên tục từ lúc mua đến khi rút xong. Chuẩn bị chuyến, ký quote, xác minh cuối lượt và khôi phục snapshot nằm ngoài cửa sổ hoạt động.

Hardhat dùng tài khoản mô phỏng để gửi giao dịch của khách ở cả hai bản. Số đo điện áp dụng cho CPU của máy chạy Hardhat, với quote đã ký sẵn. Không bao gồm thao tác ký bằng ví của khách. Xử lý giao dịch tuần tự. Dùng cùng bộ đếm Windows EMI và cách trừ nền như T19, với 20 giây trước và 20 giây sau từng lượt. Ghi gas từ receipt theo từng bước, thời gian hoạt động, năng lượng CPU và công suất nền. Giữ cả kết quả sau trừ nền âm.

Gas bước oracle và xét trong ma trận lấy từ T19. Gas từng bước trong T20 còn dùng để kiểm tra tổng gas toàn luồng. Bốn cặp mỗi phạm vi dùng để xem mức giảm và độ dao động. Cỡ mẫu kiểm định được quyết định riêng sau pilot.

```powershell
python -u scripts/measure_b3_operator_energy.py --output outputs/t20-repeat --matrix-pilot *> outputs/t20-repeat.log
python scripts/summarize_b3_energy_matrix.py outputs/t20-repeat/energy.csv outputs/t20-summary.json
```

## Nhật ký thực thi

Lượt đầu dừng sau bảy cặp đã lưu đầy đủ, khi Windows báo thiếu bộ nhớ ảo. Giữ nguyên các cặp đã lưu, khởi tạo lại cả hai worker và tiếp tục từ cặp mua thứ tư. Khi chia đợt để giải phóng bộ nhớ, mỗi lần bắt đầu lại đều làm nóng và kiểm tra cả hai build. Tùy chọn `--matrix-resume` chỉ sao chép các cặp hoàn chỉnh theo thứ tự cố định. Các gián đoạn giới hạn khả năng so sánh qua các phiên. Phân tích luôn ghép B2/B3 bên trong cùng cặp.

Lần thử khôi phục đầu tiên gặp lỗi đường dẫn CSV trước khi đo. Sau khi sửa, các đợt tiếp theo hoàn thành đủ 12 cặp. Có worker phải kết thúc cưỡng bức sau khi lưu số đo ở mốc chia đợt. Bộ tổng hợp xác nhận 24 lượt hợp lệ, đúng số giao dịch và điện sau khi trừ nền khớp số đo gốc.
