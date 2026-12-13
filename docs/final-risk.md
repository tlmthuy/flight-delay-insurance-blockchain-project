# ANTs • Kết quả Final của Nguyên • 13/12/2026

## Tóm tắt cho báo cáo và slide

1. Đã ánh xạ đủ 486.165 dòng tháng 10 trước khi chia tập. [Data Card](../risk/data/audit.md) ghi nguồn, mã băm, nhãn và số dòng. Tỷ lệ chi trả tăng từ 1,675% tháng 10 lên 2,547% tháng 11 và 4,221% tháng 12.
2. T1 cho thấy xác suất theo hãng M0 tốt hơn hồi quy logistic M1 về Brier và ECE. M1 cải thiện average precision (AP), nhưng xếp hạng tốt hơn chưa đủ để định phí chính xác.
3. T2 cho thấy graph giảm Brier của M1 ở cả năm seed, trung bình 0,0000653. M1 bỏ hai mã sân bay có Brier thấp hơn biến thể graph, nhưng ECE cao hơn. Không có biến thể M1 nào vượt M0 về Brier.
4. T7 ghi nhận 0 lần từ chối ở cả năm mức λ trong quý IV. M1 toàn tập dự báo 5,188%, cao hơn tỷ lệ thực tế 2,811%. Phí cao giúp quỹ dư tiền, đồng thời đặt vấn đề về chi phí của người mua.
5. Trong mô phỏng bổ sung với vốn 5 ETH, nhận mọi hợp đồng, tăng λ từ 0 lên 50% làm tỷ lệ đường đi có ngày âm giảm từ 17,68% xuống 6,18% với M1. Không suy ra mức λ an toàn chung từ một quý.

## T1 và T2 • So sánh chính

| Mô hình | Brier ↓ | ΔBrier so với M0 ↑ | ECE ↓ | AP ↑ |
|---|---:|---:|---:|---:|
| M0 theo hãng, α = 100 | 0,0274198 | 0 | 0,0119963 | 0,0371953 |
| M1 logistic | 0,0283256 | −0,0009057 | 0,0236738 | 0,0414136 |
| M1 bỏ mã sân bay | 0,0281845 | −0,0007647 | 0,0242170 | 0,0381037 |
| M1 thêm graph | 0,0282602 | −0,0008404 | 0,0229589 | 0,0414566 |

Mỗi seed 17, 29, 43, 71, 101 lấy 80% tập tháng 1–8 có phân tầng. Cùng một mẫu cho các phương pháp trong một seed. Chọn C trên tháng 9 bằng Brier trong {0,1; 1; 10}. Đánh giá trên cùng 1.433.367 chuyến quý IV. ECE dùng 10 khoảng đều. Cột pr_auc lưu average precision. Trong bảng paired, Brier và ECE dùng nền trừ mô hình, các chỉ số còn lại dùng mô hình trừ nền. Nền T2 là M1_full. Các mẫu train chồng lấn và chung test, nên khoảng tin cậy theo seed chỉ mô tả biến động khi lấy mẫu train. Wilcoxon hai phía cho so sánh graph với M1 có p = 0,0625.

Đồ thị có hướng lấy số chuyến làm trọng số cạnh. Graph toàn tập train có 322 nút và 4.605 cạnh, ATL đứng đầu PageRank. Trong T2, mỗi seed tự dựng lại graph từ mẫu train để tính PageRank hai đầu, bậc ra có trọng số tại nơi đi và bậc vào tại nơi đến.

## T7 • Dự trữ và hiệu chỉnh

T7 và đường hiệu chỉnh dùng M1 huấn luyện trên toàn bộ tháng 1–8, C = 0,1. Vốn ban đầu 5 ETH, chi trả cố định 0,01 ETH, theo thứ tự file với từng lô 200 chuyến cùng hiệu lực. Chỉ nhận khi đủ dự trữ sau khi thu phí. Mô phỏng giả định tất cả chuyến đều được chào bán, không có gas, chi phí vận hành, lựa chọn bất lợi hoặc độ trễ oracle. Đây là giả định về số hợp đồng đồng thời.

| λ | Thu phí (ETH) | Chi (ETH) | Chi / phí | Số dư cuối (ETH) |
|---:|---:|---:|---:|---:|
| 0% | 743,60 | 402,89 | 54,18% | 345,71 |
| 10% | 817,96 | 402,89 | 49,26% | 420,07 |
| 20% | 892,32 | 402,89 | 45,15% | 494,43 |
| 30% | 966,68 | 402,89 | 41,68% | 568,79 |
| 50% | 1.115,40 | 402,89 | 36,12% | 717,51 |

**Phân tích bổ sung sau khi xem T7.** Platt fit trên tháng 9 (cũng là tháng chọn C) kéo dự báo xuống 1,606%. Brier còn 0,027353, chênh so với M0 toàn tập +0,000067. Khoảng bootstrap 95% theo ngày [−0,000298 đến +0,000388] chứa 0. Platt thu quá ít phí trong quý IV dù Brier giảm.

Stress test lấy lại 92 ngày có hoàn lại 5.000 lần, seed 17, giữ nguyên nhóm chuyến trong từng ngày. Vốn thử 1, 5, 10, 25, 50, 100 ETH. Thu phí và chi trong cùng ngày, không từ chối hợp đồng. Đếm tỷ lệ đường đi có ít nhất một lần âm cuối ngày. Ví dụ ở λ = 20% và vốn 5 ETH, M1 có 9,08% và M1 sau Platt có 99,90%. Lấy mẫu độc lập theo ngày không bảo toàn các chuỗi bão nhiều ngày. Kết quả này đo thiếu hụt tiền trong kịch bản giả định, khác với tỷ lệ từ chối của T7.

## Bàn giao

- Thùy dùng [bảng mô hình](../results/tables/Final_models.tex) và [bảng quỹ](../results/tables/Final_pool.tex) với booktabs. Gain là ΔBrier so với M0. LR là tỷ lệ chi/phí. Hình PDF cho LaTeX và PNG cho slide ở [results/figures](../results/figures).
- Quốc Anh dùng [quy trình ký và demo](local-policy-demo.md) với quote M1 phí thuần. Theo ghi nhận của Nguyên, lượt thử khám phá qua script trên Hardhat 31337 dùng AA-0100-JFK-LAX-2026-12-20, p = 0,0528783144238740, λ = 20%, phí 634539773086488 wei. Snapshot lượt thử đã hoàn nguyên và repo chưa lưu receipt. Khi quay bản Policy V1, ký lại với λ = 0, lưu tx hash và kiểm tra MetaMask, reload và đổi ví. Lịch là fixture, xác suất do mô hình 2015 suy ra và kết quả chuyến do oracle demo gửi.
- [Lệnh tái tạo](../README.md) và [manifest](../results/RESULTS_MANIFEST.csv). Giữ nguyên mốc v1.0-report cho Tuần 5.
