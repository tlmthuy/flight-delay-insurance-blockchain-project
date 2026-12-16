# Chẩn đoán T14 và thiết kế phép đo B2/B3 tiếp theo

## T14 cho thấy yếu tố nào cần kiểm tra?

| Yếu tố | Dấu hiệu trong 12 cặp |
| --- | --- |
| Vị trí trong cặp | Lượt thứ hai có điện sau trừ nền thấp hơn trong 10/12 cặp. Trung vị B2 trừ B3 là +0,00726 Wh khi B2 chạy trước và −0,01551 Wh khi B3 chạy trước. |
| Điện nền | Công suất nền ước tính dao động từ 17,42 đến 27,41 W. Chênh lệch công suất nền tuyệt đối trung vị trong một cặp là 1,59 W. Trừ nền đổi hướng kết quả ở cặp 4, 6, 10 và 12. |
| Lượt chậm | Cặp 5 chạy B3 trong 94,91 giây và B2 trong 36,93 giây. Chênh thời gian snapshot chỉ 0,131 giây. Mỗi bản dùng cùng số gas với các lượt còn lại của chính nó. Log hiện có thiếu thời gian từng công đoạn và thông tin tiến trình nền để quy chậm cho một nguyên nhân cụ thể. |

Đây là phân tích mô tả trên cùng bộ số liệu. T14 vẫn giữ 12 cặp và p = 1,00 cho điện sau trừ nền. [CSV](../results/raw/T14_b2_b3_energy.csv) · [Log](../results/logs/T14_codecarbon.txt)

## Đề xuất trước khi chạy

1. **Đo độ nhiễu bằng A/A.** Chạy 4–6 cặp B2/B2 trên cùng fixture và cùng số giao dịch, với thời gian khởi động và nghỉ bằng nhau. Đo nền trước và sau mỗi lượt. So chênh lệch theo vị trí trong cặp và so cách trừ nền sau với cách lấy hai cửa sổ nền. Ghi thời gian thực thi, công suất CPU, trạng thái nguồn và mức tải nền. Dùng A/A để chẩn đoán độ lệch và dao động, vì hai lượt dùng cùng build.
2. **Pilot B2/B3 ở bước vận hành.** Giữ cặp cơ sở và điều khoản T13. Mỗi lượt xử lý cùng số chuyến, mỗi chuyến 100 policy, trễ 130 phút. Chuẩn bị policy trước cửa sổ đo và dùng các chuyến độc lập để tránh khôi phục snapshot trong cửa sổ đó. Đo từ giao dịch báo kết quả đến khi toàn bộ policy đã được xét. Dùng thứ tự ngẫu nhiên cân bằng, thời gian làm nóng thống nhất và nền trước/sau. Chọn số chuyến cố định sao cho cửa sổ của bản nhanh hơn vẫn đủ dài trong pilot. Ghi gas, số giao dịch, Wh, thời gian và trạng thái cuối.
3. **Chốt đợt kiểm định độc lập.** Chốt chỉ số điện chính, phạm vi cảm biến, mức giảm nhỏ nhất đáng quan tâm, số cặp và cách xử lý lượt lỗi dựa trên pilot. Sau đó chạy trọn số cặp đã chốt. Báo chênh lệch, khoảng tin cậy và p-value của kiểm định đã định trước. Nếu dùng Windows EMI cho CPU, nêu rõ điện và CO₂ quy đổi chỉ thuộc phạm vi CPU. Số pilot và T14 giữ riêng.

Đối chiếu gas vận hành hiện có ở 100 policy, một chuyến và trễ 130 phút là 1.854.568 gas ở B2 và 65.599 gas ở B3. Thiết kế trên kiểm tra liệu mức giảm bước vận hành có đi cùng mức giảm điện đo được. Chưa có số pilot mới. [Receipt T13](../results/raw/T13_b2_b3_multi_gas.csv)
