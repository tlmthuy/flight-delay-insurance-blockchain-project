# B1–B2 và B2–B3a · 36 nhóm đo riêng mỗi phạm vi

Đợt mở rộng có 36 nhóm ghép cặp cho mỗi phạm vi, tổng 144 nhóm và 432 lượt. Mỗi nhóm gồm B1, B2 và B3a. Mỗi phiên sáu nhóm dùng đủ sáu thứ tự chạy, seed 36036. Giữ fixture của đợt 24 nhóm để đối chiếu phương pháp đo. Mỗi lượt có 12 chuyến × 100 policy, ngưỡng 120 phút, trễ 130 phút và đủ 1.200 policy được rút. B1 và B2 dùng artifact T11, B3a dùng artifact đã đo trước đó. Giữ nguyên chênh lệch compiler của các build này.

Mua bắt đầu trước khi có policy. Oracle + xét bắt đầu sau khi đã mua hết policy. Rút bắt đầu sau khi đã xét hết policy. Cả luồng đo liên tục từ Mua đến hết Rút. Tất cả dùng snapshot riêng của build ở trạng thái bắt đầu phạm vi. Chuẩn bị, khôi phục snapshot, đọc trạng thái và kiểm tra quỹ nằm ngoài cửa sổ đo. Windows EMI đo nền 20 giây ngay trước và sau mỗi lượt. Điện ròng lấy điện CPU gốc trừ công suất nền trung bình nhân với thời lượng EMI của lượt. Các giá trị ròng âm hợp lệ được giữ. Cửa sổ Cả luồng độc lập với ba cửa sổ đo riêng nên không dùng tổng điện ba phạm vi để thay số Cả luồng.

Mỗi nhóm được xác minh rồi lưu nguyên tử thành một CSV. Nếu lỗi giữa nhóm, đo lại nhóm theo thứ tự đã chốt. Hai nhóm một chuyến trong kiểm tra kỹ thuật dùng nền 2 giây và lưu ngoài dữ liệu chính.

Dùng kiểm định dấu chính xác hai phía cho điện CPU ròng của B1–B2 và B2–B3a, loại số chênh hòa đúng bằng nhau. Báo trung vị chênh lệch ghép cặp, khoảng tin cậy theo thống kê thứ tự, p thô và p Holm trên tám phép kiểm. Quy đổi CO₂ CPU bằng 0,6592 kg/kWh, với cùng p-value của điện. Báo gas theo receipt và phần trăm thay đổi. Các lượt đo lặp trên cùng fixture dùng để kiểm định điện. Số liệu nằm trong đợt mở rộng của B3a.

\`\`\`powershell
$env:PYTHONPATH=(Resolve-Path 'outputs/review/carbon-deps').Path
python -u scripts/measure_scoped_comparisons.py results/raw/B1_B2_B3A_scoped_36
\`\`\`

## Kết quả thực thi

Đã hoàn tất 144/144 nhóm, 36 nhóm mỗi phạm vi. Bộ tổng hợp đối chiếu 432 lượt đo và 288 chênh lệch ghép cặp, gồm thứ tự build, hash artifact, số receipt, tổng gas và phép trừ nền. Các lần hết dung lượng xảy ra khi lưu nhóm Mua 33 và các nhóm Rút 14, 31. Phiên chạy sau đó gián đoạn ở nhóm Cả luồng 10. Runner dùng lại các nhóm đã lưu hoàn chỉnh và chạy lại từng nhóm còn dang dở theo thứ tự ban đầu.

[Bảng kết quả](summary.md) · [Log điều phối](run.log)
