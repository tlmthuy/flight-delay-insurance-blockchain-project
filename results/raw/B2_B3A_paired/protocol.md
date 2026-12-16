# B2 và B3A · Đo ghép cặp

Chốt trước 8 cặp cho mỗi phạm vi. Thứ tự cặp lẻ là B2 rồi B3A, cặp chẵn đảo lại. Hai worker giữ snapshot riêng của B2 và B3A, chỉ một worker thực thi trong từng lượt. Khôi phục snapshot trước khi đo. Ghi CSV ngay khi kiểm tra trạng thái cuối xong. Oracle dùng một nhóm tám cặp. Các phạm vi còn lại khởi tạo lại worker sau mỗi hai cặp để giới hạn bộ nhớ. Có một lượt chạy thử với 8 chuyến trước đợt chính. Số đo thử dùng cửa sổ nền 2 giây và được lưu riêng.

Đợt chính dùng 120 chuyến, 100 hợp đồng mỗi chuyến, ba ngưỡng 60/120/180 phút và trễ 130 phút, với 67 hợp đồng đủ điều kiện rút mỗi chuyến. Cửa sổ mua, rút và cả luồng theo T20. Cửa sổ oracle + xét theo T19. Dùng Windows EMI và đo nền 20 giây trước, 20 giây sau. Theo dõi gas, số giao dịch, Wh CPU gốc, Wh CPU sau trừ nền, thời gian và hash artifact mỗi lượt.

Chỉ số kiểm định là Wh CPU sau trừ nền. Kiểm định dấu chính xác hai phía trên chênh lệch B2 trừ B3A, loại cặp hòa khỏi kiểm định. Báo p thô và p hiệu chỉnh Holm cho bốn phạm vi, ngưỡng 0,05. Báo thêm chênh lệch trung vị mỗi cặp. Đợt đo này có cỡ mẫu nhỏ nên sẽ khó phát hiện hiệu ứng khi kết quả giữa các cặp đổi chiều. Gas đọc từ receipt và báo theo cấu hình đã chạy.

```powershell
$env:PYTHONPATH=(Resolve-Path outputs/review/carbon-deps).Path
python -u scripts/measure_b2_b3a_pairs.py outputs/b2-b3a-smoke --smoke
python -u scripts/measure_b2_b3a_pairs.py results/raw/B2_B3A_paired
python scripts/summarize_b2_b3a_pairs.py results/raw/B2_B3A_paired
```

Đã dừng lần khởi động worker riêng khi chưa đủ cặp đầu. Log và CSV của lượt kiểm tra đó ở thư mục outputs, không dùng trong phép kiểm định. Đợt chính khởi động lại với lịch cặp ban đầu và worker dùng lại snapshot.

Theo yêu cầu, sau khi hoàn thành tám cặp Rút, đợt đo chạy Cả luồng trước Mua. Các cặp đã hoàn thành được giữ nguyên.


## Kết quả thực thi

Hoàn tất 32/32 cặp chính thức, 64 lượt hợp lệ, tám cặp mỗi phạm vi. Bộ tổng hợp kiểm tra số giao dịch, tổng gas theo bước, cửa sổ nền, điện sau trừ nền và hash artifact. Bytecode B3A trùng với đợt đo B3A trước đó. Log ghi 12 lần worker quá thời gian thoát sau khi đã lưu lượt và 0 lần đo lỗi trong chiến dịch chính thức. Lần chuyển thứ tự sau Rút giữ đủ 16 cặp đã lưu trước đó.

[Bảng B2/B3/B3A và từng CSV](summary.md) · [Log điều phối](run.log)
