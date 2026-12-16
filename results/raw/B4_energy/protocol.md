# Phép đo B4

B4 dùng helper `blockchain/test/helpers/compile-b4.js` để biên dịch lại B3PackedFixed với duy nhất thay đổi thứ tự trường trong Policy. Helper đối chiếu bytecode gốc, ABI và kích thước lưu trữ. Worker đối chiếu dữ liệu giao dịch deploy với factory do helper trả về và ghi hash bytecode triển khai, hash bản gốc và hash runtime của hợp đồng đã deploy. Cả ngưỡng nhiều mức và chế độ fixed payout đều bật.

Lượt thử ngắn dùng tám chuyến mỗi phạm vi. Đợt chính có bốn lượt mỗi phạm vi, mỗi lượt 120 chuyến, 100 hợp đồng/chuyến, ba ngưỡng 60/120/180 phút, trễ 130 phút và 67 hợp đồng đủ quyền rút/chuyến. Biên mua, rút và cả luồng theo T20. Biên oracle + xét theo T19. Mỗi lượt có 20 giây nền trước và 20 giây nền sau. Công suất nền là trung bình của hai cửa sổ. Điện CPU lấy từ Windows EMI. Lưu số liệu ngay sau khi kiểm tra receipt, số giao dịch và trạng thái cuối.

Phép đo chạy một worker B4. Đợt T19 và T20 có hai worker, lần lượt đo từng bản. B4 dùng worker mới sau tối đa hai lượt, và sau mỗi lượt cả luồng, để hạn chế áp lực bộ nhớ. Các kết quả điện và thời gian giữa các đợt được so sánh mô tả. B3 cũ trong bảng là bản B3 cơ sở từ T19/T20.

```powershell
python -u scripts/measure_b4_energy.py outputs/b4-energy-smoke --smoke
python -u scripts/measure_b4_energy.py results/raw/B4_energy
python scripts/summarize_b4_energy.py results/raw/B4_energy
```

Lệnh đo cần Python có CodeCarbon và quyền đọc Windows EMI. Đợt chính có thể chạy tiếp từ CSV đã lưu bằng cùng lệnh và cùng thư mục.

## Kết quả thực thi

Lượt thử hoàn tất cả bốn phạm vi với tám chuyến, gồm 800 giao dịch mua, 536 giao dịch rút, 1.344 giao dịch cả luồng và 8 giao dịch oracle + xét. Đợt chính hoàn tất 16/16 lượt, bốn lượt mỗi phạm vi. Log đợt chính ghi 0 lượt lỗi và 0 lượt đo lại. Worker được thay theo lịch nêu trên. Bộ tổng hợp xác nhận 16 lượt có cùng hash mã triển khai và runtime, đúng số giao dịch, tổng gas theo bước và công thức trừ nền.

Hash mã triển khai B4 là `0x151df9b8c2641ae33a41e3df7c00d18efec93f67c339da87ef5a862123046a8a`. Mỗi log theo phạm vi ghi thêm hash B3PackedFixed gốc và hash runtime.

[Bảng kết quả và dữ liệu từng phạm vi](summary.md)
