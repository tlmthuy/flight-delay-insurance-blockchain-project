# B1, B2 và B3a · So sánh 24 nhóm ghép cặp

Đợt thực nghiệm mở rộng. Mỗi nhóm chạy đủ B1, B2 và B3a trên 12 chuyến, 100 policy mỗi chuyến, ngưỡng 120 phút và trễ 130 phút. Tất cả 1.200 policy có quyền rút. Từng nhóm gồm ba lượt mua → oracle báo kết quả và xét → rút. Dùng mỗi hoán vị thứ tự đúng bốn lần, xáo theo seed 24024 trong bốn nhóm thời gian, mỗi nhóm thời gian có đủ sáu thứ tự.

Hardhat local, Cancun. B1 và B2 dùng artifact V1 của T11 với Solidity 0.8.28, optimizer 200 runs. B3a dùng artifact thí nghiệm với Solidity 0.8.26, optimizer 200 runs. B1 xét từng policy, B2 xét theo lô 10 policy và B3a xét dự trữ ngay trong giao dịch oracle. So sánh các build bao gồm chênh lệch thiết kế và bản biên dịch. Kiểm tra hash, gas receipt, số giao dịch, trạng thái đã rút và quỹ cuối lượt. Mỗi lượt hoàn tất lưu bốn dòng. Nếu một lượt lỗi, lưu log riêng và thử lại cả nhóm cùng thứ tự. Khi tiếp tục sau gián đoạn, dùng lại các nhóm đã hoàn tất và đo lại nhóm dang dở.

Đọc điện CPU Windows EMI ở biên giữa các bước. Trừ công suất nền trung bình từ hai cửa sổ 20 giây trước và sau cả luồng. Giữ số Wh âm hợp lệ. Quy đổi CO₂ CPU theo 0,6592 kg/kWh. Giá trị khí thải và p-value của chúng dẫn xuất từ cùng phép đo điện. Tổng gas ghi theo receipt cho từng phạm vi. Gas báo mức chênh lệch, không kiểm định lặp trên cùng fixture.

Chốt kiểm định dấu chính xác hai phía trên chênh lệch Wh CPU sau trừ nền trong 24 nhóm, bỏ các cặp hòa đúng bằng nhau. Báo p thô và Holm trên 8 phép kiểm (hai cặp build × bốn phạm vi), ngưỡng 0,05. Bảng ghi chênh lệch theo nhóm và số lượt có điện thấp hơn. Kiểm tra kỹ thuật trước với một chuyến và 2 giây nền, lưu riêng và loại khỏi phân tích chính.

\`\`\`powershell
$env:PYTHONPATH=(Resolve-Path outputs/review/carbon-deps).Path
python -u scripts/measure_lifecycle_comparisons.py results/raw/B1_B2_B3A_24
\`\`\`

## Kết quả thực thi

Hoàn tất 24/24 nhóm chính thức gồm 72 lượt cả luồng, 288 dòng số đo và 192 chênh lệch theo cặp. Không có nhóm lỗi hoặc đo lại. Chín worker của ba nhóm đầu quá hạn đóng sau khi đã lưu số đo hợp lệ. Đã sửa thao tác đóng worker từ nhóm 4. Bộ tổng hợp kiểm tra hash artifact, thứ tự build, fixture, số receipt và phép trừ nền.

[Bảng kết quả](summary.md) · [Log điều phối](run.log)
